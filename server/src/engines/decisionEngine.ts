import { marketDataAdapter } from '../adapters/marketDataAdapter.js';
import { findUniverseStock } from '../data/nseUniverse.js';
import {
  FundamentalAnalysis,
  MarketRegime,
  QuoteSnapshot,
  RecommendationType,
  RiskCategory,
  RiskManagementPlan,
  SentimentAnalysis,
  StockAnalysisReport,
  StockUniverseItem,
  StrategyEvaluation,
  TechnicalAnalysis,
  TradingStrategy,
} from '../types/market.js';
import { appCache } from '../utils/cache.js';
import { getNseSessionInfo, NseSessionInfo } from '../utils/nseSession.js';
import { computeFundamentalAnalysis } from './fundamentalEngine.js';
import { getMarketEnvironment } from './marketEnvironmentEngine.js';
import { computeSentimentAnalysis } from './sentimentEngine.js';
import { computeTechnicalAnalysis } from './technicalEngine.js';

function round2(n: number | null): number | null {
  if (n === null || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

function estimateNseCharges(turnover: number, isIntraday: boolean): number {
  // Realistic Indian NSE cost estimate: brokerage (flat/0.03%) + STT + exchange txn + SEBI + 18% GST
  if (turnover <= 0) return 0;
  const stt = isIntraday ? turnover * 0.00025 : turnover * 0.001; // 0.025% sell intraday, 0.1% delivery
  const brokerage = Math.min(40, turnover * 0.0003);
  const exchangeAndSebi = turnover * 0.000035;
  const gst = (brokerage + exchangeAndSebi) * 0.18;
  return round2(stt + brokerage + exchangeAndSebi + gst) ?? 0;
}

export function buildRiskPlan(params: {
  price: number | null;
  technical: TechnicalAnalysis;
  strategy: TradingStrategy;
  direction: 'LONG' | 'SHORT' | 'NONE';
  capital: number;
  riskPercent: number;
  isFnO: boolean;
  debtToEquity: number | null;
}): RiskManagementPlan {
  const { price, technical, strategy, direction, capital, riskPercent, isFnO, debtToEquity } = params;
  const maxMonetaryRisk = round2(capital * (riskPercent / 100)) ?? 0;
  const atr = technical.priceAction.atr14;
  const atrPct = technical.priceAction.atrPercent;

  // Risk score (0-100, higher = lower risk / better risk-adjusted profile)
  let riskScore = 70;
  const notes: string[] = [];

  if (atrPct !== null) {
    if (atrPct <= 1.8) riskScore += 12;
    else if (atrPct <= 3.0) riskScore += 4;
    else if (atrPct <= 4.5) {
      riskScore -= 10;
      notes.push(`Elevated volatility (ATR ${atrPct}% of price) — reduce position size.`);
    } else {
      riskScore -= 22;
      notes.push(`High volatility (ATR ${atrPct}% of price) — wide stops required.`);
    }
  } else {
    riskScore -= 15;
    notes.push('ATR unavailable; volatility could not be quantified.');
  }

  if (debtToEquity !== null && debtToEquity > 1.5) {
    riskScore -= 10;
    notes.push(`Higher balance-sheet leverage (D/E ${debtToEquity}x) increases downside tail risk.`);
  }

  if (!isFnO && direction === 'SHORT' && strategy !== 'intraday') {
    notes.push('Short selling overnight is NOT permitted for non-F&O cash equities on NSE.');
  }

  riskScore = Math.max(10, Math.min(95, Math.round(riskScore)));

  const riskCategory: RiskCategory =
    riskScore >= 75 ? 'Low' : riskScore >= 55 ? 'Moderate' : riskScore >= 38 ? 'High' : 'Very High';

  if (price === null || price <= 0 || atr === null || atr <= 0 || direction === 'NONE') {
    return {
      capital,
      riskPercent,
      maxMonetaryRisk,
      direction: 'NONE',
      entryPrice: price,
      entryRange: price ? `₹${price.toFixed(2)}` : 'Unavailable',
      stopLoss: null,
      target1: null,
      target2: null,
      riskPerShare: null,
      rewardToTarget1: null,
      riskRewardRatio: null,
      atr14: atr,
      atrPercent: atrPct,
      suggestedQuantity: 0,
      maxCapitalExposure: 0,
      estimatedCharges: 0,
      riskCategory,
      riskScore,
      isAttractiveRR: false,
      notes: notes.length ? notes : ['No active trade direction — capital preserved in cash.'],
    };
  }

  // Strategy-specific ATR multiples
  const slMult = strategy === 'intraday' ? 1.0 : strategy === 'swing' ? 1.6 : 2.5;
  const t1Mult = strategy === 'intraday' ? 1.8 : strategy === 'swing' ? 3.0 : 5.0;
  const t2Mult = strategy === 'intraday' ? 2.8 : strategy === 'swing' ? 4.8 : 8.5;

  let stopLoss: number;
  let target1: number;
  let target2: number;

  if (direction === 'LONG') {
    const atrStop = price - atr * slMult;
    const sup = technical.priceAction.support1;
    // Align stop near support if within reasonable ATR range, always strictly below entry
    stopLoss = sup && sup < price && price - sup <= atr * (slMult * 1.4) ? sup * 0.995 : atrStop;
    stopLoss = Math.min(stopLoss, price * 0.985);
    target1 = price + atr * t1Mult;
    target2 = price + atr * t2Mult;
  } else {
    const atrStop = price + atr * slMult;
    const res = technical.priceAction.resistance1;
    stopLoss = res && res > price && res - price <= atr * (slMult * 1.4) ? res * 1.005 : atrStop;
    stopLoss = Math.max(stopLoss, price * 1.015);
    target1 = Math.max(0.05, price - atr * t1Mult);
    target2 = Math.max(0.05, price - atr * t2Mult);
  }

  stopLoss = round2(stopLoss)!;
  target1 = round2(target1)!;
  target2 = round2(target2)!;

  const riskPerShare = round2(Math.abs(price - stopLoss))!;
  const rewardToTarget1 = round2(Math.abs(target1 - price))!;
  const riskRewardRatio = riskPerShare > 0 ? round2(rewardToTarget1 / riskPerShare) : null;
  const isAttractiveRR = riskRewardRatio !== null && riskRewardRatio >= 1.5;

  // Position sizing formula: Quantity = Max acceptable monetary risk / |Entry - StopLoss|
  let suggestedQuantity = riskPerShare > 0 ? Math.floor(maxMonetaryRisk / riskPerShare) : 0;
  // Cap exposure to max 25% of total capital per single stock for concentration safety
  const maxAllowedCapital = capital * 0.25;
  if (suggestedQuantity * price > maxAllowedCapital) {
    suggestedQuantity = Math.floor(maxAllowedCapital / price);
    notes.push('Position capped at 25% max single-stock capital allocation.');
  }

  const maxCapitalExposure = round2(suggestedQuantity * price) ?? 0;
  const estimatedCharges = estimateNseCharges(maxCapitalExposure * 2, strategy === 'intraday');

  const band = atr * 0.25;
  const entryRange = `₹${Math.max(0.05, price - band).toFixed(2)} – ₹${(price + band).toFixed(2)}`;

  if (!isAttractiveRR) {
    notes.push(`Risk/Reward (${riskRewardRatio ?? 'N/A'}:1) is below 1.5:1 minimum threshold.`);
    riskScore = Math.max(10, riskScore - 15);
  }

  return {
    capital,
    riskPercent,
    maxMonetaryRisk,
    direction,
    entryPrice: round2(price),
    entryRange,
    stopLoss,
    target1,
    target2,
    riskPerShare,
    rewardToTarget1,
    riskRewardRatio,
    atr14: atr,
    atrPercent: atrPct,
    suggestedQuantity,
    maxCapitalExposure,
    estimatedCharges,
    riskCategory,
    riskScore,
    isAttractiveRR,
    notes,
  };
}

function evaluateSingleStrategy(params: {
  meta: StockUniverseItem;
  quote: QuoteSnapshot;
  regime: MarketRegime;
  session: NseSessionInfo;
  technical: TechnicalAnalysis;
  fundamental: FundamentalAnalysis;
  sentiment: SentimentAnalysis;
  strategy: TradingStrategy;
  capital: number;
  riskPercent: number;
  hasSufficientData: boolean;
}): StrategyEvaluation {
  const {
    meta,
    quote,
    regime,
    session,
    technical,
    fundamental,
    sentiment,
    strategy,
    capital,
    riskPercent,
    hasSufficientData,
  } = params;

  // Adjust technical score slightly for strategy focus & macro regime
  let techScore = technical.score;
  let fundScore = fundamental.fundamentalScore;
  let valScore = fundamental.valuationScore;
  let sentScore = sentiment.score;

  // Strategy-specific refinements (keep Intraday, Swing, Long-Term distinct!)
  if (strategy === 'intraday') {
    // Intraday emphasizes VWAP, RVOL, and short-term momentum
    if (technical.volume.vwap && quote.price) {
      techScore += quote.price > technical.volume.vwap ? 5 : -5;
    }
    if (technical.volume.relativeVolume && technical.volume.relativeVolume >= 1.5) {
      techScore += (quote.changePercent ?? 0) >= 0 ? 6 : -6;
    }
  } else if (strategy === 'long_term') {
    // Long-term emphasizes EMA200 & business quality
    if (technical.trend.ema200 && quote.price) {
      techScore += quote.price > technical.trend.ema200 ? 4 : -4;
    }
  }

  // Macro environment adjustment
  const regimeAdj =
    regime === 'Strong Bullish'
      ? 4
      : regime === 'Moderately Bullish'
      ? 2
      : regime === 'Moderately Bearish'
      ? -4
      : regime === 'Strong Bearish'
      ? -8
      : 0;

  techScore = Math.max(0, Math.min(100, Math.round(techScore + regimeAdj)));

  // Preliminary direction to compute risk plan
  const preliminaryScore = techScore * 0.3 + fundScore * 0.25 + valScore * 0.15 + sentScore * 0.15 + 65 * 0.15;
  const prelimDirection: 'LONG' | 'SHORT' | 'NONE' =
    preliminaryScore >= 60 ? 'LONG' : preliminaryScore <= 42 ? 'SHORT' : 'NONE';

  const riskPlan = buildRiskPlan({
    price: quote.price,
    technical,
    strategy,
    direction: prelimDirection,
    capital,
    riskPercent,
    isFnO: meta.isFnO,
    debtToEquity: fundamental.debtToEquity,
  });

  // Exact Master Prompt Section 8 Weights:
  // Technical 30% | Fundamental 25% | Valuation 15% | Market Sentiment 15% | Risk Assessment 15%
  const weightedScore = Math.round(
    techScore * 0.3 + fundScore * 0.25 + valScore * 0.15 + sentScore * 0.15 + riskPlan.riskScore * 0.15
  );

  // Check for insufficient / contradictory data -> NO TRADE
  let recommendation: RecommendationType;
  let sellContext: string | null = null;

  const isContradictoryLongTerm =
    strategy === 'long_term' && fundamental.classification === 'Insufficient data';

  if (!hasSufficientData || quote.price === null || isContradictoryLongTerm) {
    recommendation = 'NO TRADE';
  } else if (weightedScore >= 80) {
    recommendation = riskPlan.isAttractiveRR ? 'STRONG BUY' : 'BUY';
  } else if (weightedScore >= 65) {
    recommendation = 'BUY';
  } else if (weightedScore >= 45) {
    recommendation = 'HOLD / WAIT';
  } else if (weightedScore >= 30) {
    recommendation = 'SELL / REDUCE';
  } else {
    recommendation = 'STRONG SELL';
  }

  // Distinguish SELL exit vs short-selling opportunity (Section 8)
  if (recommendation === 'SELL / REDUCE' || recommendation === 'STRONG SELL') {
    if (strategy === 'intraday') {
      sellContext =
        'Exit signal for existing positions. Intraday short-selling (MIS) is permitted on liquid NSE equities subject to broker margin & strict stop-loss.';
    } else if (meta.isFnO) {
      sellContext =
        'Primary action: Exit / reduce existing holdings. Positional shorting is ONLY available via NSE F&O derivatives (Futures/Options), not cash equity delivery.';
    } else {
      sellContext =
        'Exit / reduce signal for existing holdings ONLY. Positional short-selling is NOT permitted on non-F&O NSE cash equities.';
    }
  }

  // Confidence score based on signal agreement & data completeness
  const signalSpread = Math.abs(techScore - fundScore);
  let confidence = 82 - Math.round(signalSpread * 0.35);
  if (sentiment.label === 'Insufficient data') confidence -= 8;
  if (fundamental.classification === 'Insufficient data') confidence -= 18;
  if (!hasSufficientData) confidence = 25;
  confidence = Math.max(20, Math.min(95, confidence));

  const timeframeLabel =
    strategy === 'intraday'
      ? session.isMarketOpen
        ? 'Intraday (5m / 15m / 30m)'
        : 'Intraday Prep — Next Session (Last 15m / EOD Basis)'
      : strategy === 'swing'
      ? 'Swing Trading (Daily / Weekly)'
      : 'Long-Term Investment (Weekly / Monthly)';

  const holdingPeriod =
    strategy === 'intraday'
      ? session.isMarketOpen
        ? 'Same trading session (Square-off before 3:15 PM IST)'
        : 'Next NSE trading session (Confirm after 9:15 AM IST opening range; square-off before 3:15 PM IST)'
      : strategy === 'swing'
      ? '2 – 20 trading days'
      : '1 – 5+ years';

  // Assemble transparent conclusion
  const bullishFactors = [
    ...technical.bullishSignals.slice(0, 3),
    ...fundamental.strengths.slice(0, 3),
    ...(sentiment.score >= 58 ? [sentiment.summary] : []),
  ];

  const bearishFactors = [
    ...technical.bearishSignals.slice(0, 3),
    ...fundamental.concerns.slice(0, 3),
    ...(sentiment.score <= 42 ? [sentiment.summary] : []),
  ];

  const majorRisks: string[] = [...riskPlan.notes];
  if (regime === 'Moderately Bearish' || regime === 'Strong Bearish') {
    majorRisks.push(`Broader NSE market regime is ${regime} — elevated systematic beta risk.`);
  }
  if (fundamental.missingFields.length > 0) {
    majorRisks.push(`Unavailable public metrics: ${fundamental.missingFields.slice(0, 3).join(', ')}.`);
  }

  const bestEntryConditions: string[] = [];
  if (!session.isMarketOpen) {
    bestEntryConditions.push(
      `NSE is currently closed (${session.label}) — levels are based on the latest NSE close; validate after 9:15 AM IST opening range / gap check.`
    );
  }
  if (recommendation === 'STRONG BUY' || recommendation === 'BUY') {
    bestEntryConditions.push(`Accumulate within ${riskPlan.entryRange} with volume confirmation.`);
    if (technical.volume.vwap) {
      bestEntryConditions.push(`Prefer sustained price acceptance above VWAP (₹${technical.volume.vwap}).`);
    }
  } else if (recommendation === 'HOLD / WAIT') {
    if (technical.priceAction.resistance1) {
      bestEntryConditions.push(
        `Wait for decisive daily close above resistance ₹${technical.priceAction.resistance1} with >1.3x volume.`
      );
    }
    if (technical.priceAction.support1) {
      bestEntryConditions.push(
        `Alternatively, watch for bullish reversal near support ₹${technical.priceAction.support1}.`
      );
    }
  } else {
    bestEntryConditions.push('Avoid fresh long entries until trend structure and momentum turn constructive.');
  }

  const exitConditions: string[] = [];
  if (riskPlan.stopLoss) {
    exitConditions.push(`Strict stop-loss at ₹${riskPlan.stopLoss} (protects 1% capital rule).`);
  }
  if (riskPlan.target1 && riskPlan.target2) {
    exitConditions.push(`Book partial profits at Target 1 (₹${riskPlan.target1}) and trail stop for Target 2 (₹${riskPlan.target2}).`);
  } else {
    exitConditions.push('Review position if daily close breaches EMA20 or fundamental thesis weakens.');
  }

  const invalidationConditions: string[] = [
    riskPlan.stopLoss
      ? `Close below stop-loss ₹${riskPlan.stopLoss} invalidates bullish setup.`
      : 'Break below nearest swing support invalidates neutral/bullish bias.',
    'Sudden adverse regulatory action, earnings miss, or NIFTY 50 regime shift to Strong Bearish.',
  ];

  const summary =
    recommendation === 'NO TRADE'
      ? `NO TRADE on ${meta.symbol}: Insufficient or incomplete data to generate a disciplined ${strategy.replace('_', ' ')} decision.`
      : `${meta.symbol} scores ${weightedScore}/100 (${recommendation}) for ${timeframeLabel}. Technicals (${techScore}/100) and fundamentals (${fundamental.classification}, ${fundScore}/100) evaluated in a ${regime} NSE market environment.`;

  return {
    strategy,
    timeframeLabel,
    holdingPeriod,
    recommendation,
    aiScore: weightedScore,
    confidenceScore: confidence,
    scoreBreakdown: {
      technical: techScore,
      fundamental: fundScore,
      valuation: valScore,
      sentiment: sentScore,
      risk: riskPlan.riskScore,
    },
    sellContext,
    riskPlan,
    conclusion: {
      summary,
      bullishFactors: bullishFactors.length ? bullishFactors : ['No strong bullish catalysts currently detected.'],
      bearishFactors: bearishFactors.length ? bearishFactors : ['No major bearish flags detected from available feeds.'],
      majorRisks: majorRisks.length ? majorRisks : ['Standard equity market and liquidity risk.'],
      bestEntryConditions,
      exitConditions,
      invalidationConditions,
    },
  };
}

export async function analyzeStock(
  rawSymbol: string,
  options?: {
    strategy?: TradingStrategy;
    capital?: number;
    riskPercent?: number;
  }
): Promise<StockAnalysisReport> {
  const meta = findUniverseStock(rawSymbol);
  const strategy: TradingStrategy = options?.strategy || 'swing';
  const capital = options?.capital && options.capital > 0 ? options.capital : 100000;
  const riskPercent = options?.riskPercent && options.riskPercent > 0 ? options.riskPercent : 1.0;

  const cacheKey = `analysis:${meta.symbol}:${strategy}:${capital}:${riskPercent}`;
  const cached = appCache.get<StockAnalysisReport>(cacheKey);
  if (cached) return cached;

  const session = getNseSessionInfo();

  const [quote, dailyCandles, intradayCandles, rawFundamentals, mcData, rawNews, marketEnv] = await Promise.all([
    marketDataAdapter.getQuote(meta.yahooSymbol),
    marketDataAdapter.getHistoricalCandles(meta.yahooSymbol, 420, '1d'),
    // Fetch 30 days of 15m candles so after-hours / weekend / holiday prep always has full session history
    marketDataAdapter.getHistoricalCandles(meta.yahooSymbol, 30, '15m'),
    marketDataAdapter.getFundamentals(meta.yahooSymbol),
    marketDataAdapter.getMoneycontrolData(meta.symbol),
    marketDataAdapter.getNews(meta.symbol, meta.name),
    getMarketEnvironment(),
  ]);

  const lastDaily = dailyCandles.length ? dailyCandles[dailyCandles.length - 1] : null;
  const prevDaily = dailyCandles.length > 1 ? dailyCandles[dailyCandles.length - 2] : null;
  const fallbackPrice = lastDaily?.close ?? null;
  const fallbackPrevClose = prevDaily?.close ?? null;
  const fallbackChange =
    fallbackPrice !== null && fallbackPrevClose !== null ? round2(fallbackPrice - fallbackPrevClose) : null;
  const fallbackChangePct =
    fallbackChange !== null && fallbackPrevClose && fallbackPrevClose > 0
      ? round2((fallbackChange / fallbackPrevClose) * 100)
      : null;

  // Guaranteed 52-Week High / Low from last ~252 trading sessions if quote/MC omits them
  const candles52W = dailyCandles.slice(-252);
  const candle52WHigh = candles52W.length ? round2(Math.max(...candles52W.map((c) => c.high))) : null;
  const candle52WLow = candles52W.length ? round2(Math.min(...candles52W.map((c) => c.low))) : null;
  const resolved52WHigh = quote?.fiftyTwoWeekHigh ?? mcData?.fiftyTwoWeekHigh ?? candle52WHigh;
  const resolved52WLow = quote?.fiftyTwoWeekLow ?? mcData?.fiftyTwoWeekLow ?? candle52WLow;

  const effectiveQuote: QuoteSnapshot = quote
    ? {
        ...quote,
        price: quote.price ?? fallbackPrice,
        previousClose: quote.previousClose ?? fallbackPrevClose,
        change: quote.change ?? fallbackChange,
        changePercent: quote.changePercent ?? fallbackChangePct,
        fiftyTwoWeekHigh: resolved52WHigh,
        fiftyTwoWeekLow: resolved52WLow,
        marketState: quote.marketState || (session.isMarketOpen ? 'REGULAR' : 'CLOSED'),
        marketTime: quote.marketTime ?? lastDaily?.date ?? null,
      }
    : {
        symbol: meta.symbol,
        yahooSymbol: meta.yahooSymbol,
        name: meta.name,
        price: fallbackPrice,
        previousClose: fallbackPrevClose,
        open: lastDaily?.open ?? null,
        dayHigh: lastDaily?.high ?? null,
        dayLow: lastDaily?.low ?? null,
        change: fallbackChange,
        changePercent: fallbackChangePct,
        volume: lastDaily?.volume ?? null,
        avgVolume3M: null,
        marketCap: null,
        fiftyTwoWeekHigh: resolved52WHigh,
        fiftyTwoWeekLow: resolved52WLow,
        peRatio: null,
        pbRatio: null,
        eps: null,
        marketState: session.isMarketOpen ? 'REGULAR' : 'CLOSED',
        marketTime: lastDaily?.date ?? null,
        currency: 'INR',
      };

  if (effectiveQuote.name && meta.name === meta.symbol) {
    meta.name = effectiveQuote.name;
  }

  // Enrich sector & SEBI market-cap category for stocks outside the curated 40-stock NIFTY list
  if (meta.sector === 'Other' && mcData?.sector) {
    meta.sector = mcData.sector;
  }
  const mcapCr = rawFundamentals?.marketCapCr ?? mcData?.marketCapCr ?? null;
  if (mcapCr !== null && meta.indexMembership.length === 0) {
    meta.marketCapCategory = mcapCr >= 20000 ? 'Large Cap' : mcapCr >= 5000 ? 'Mid Cap' : 'Small Cap';
  }

  const dailyTechnical = computeTechnicalAnalysis(dailyCandles);
  const hasIntradayBars = intradayCandles.length >= 30;
  const intradayTechnical = hasIntradayBars ? computeTechnicalAnalysis(intradayCandles) : dailyTechnical;

  // Enrich technical volume with real NSE Delivery Volume % from Moneycontrol.com
  if (mcData?.deliveryVolumePct !== null && mcData?.deliveryVolumePct !== undefined) {
    const delPct = mcData.deliveryVolumePct;
    const avg20 = mcData.avgDeliveryPct20D;
    const delNote = `Moneycontrol NSE Delivery: ${delPct}%${avg20 ? ` (20D Avg: ${avg20}%)` : ''}`;
    for (const tech of [dailyTechnical, intradayTechnical]) {
      tech.volume.deliveryVolumePct = delPct;
      tech.volume.deliveryVolumeNote = delNote;
    }
    if (delPct >= 55 && (effectiveQuote.changePercent ?? 0) >= 0) {
      dailyTechnical.bullishSignals.push(`High institutional delivery conviction (${delPct}% delivery via Moneycontrol)`);
    }
  }

  const fundamental = computeFundamentalAnalysis(rawFundamentals, effectiveQuote, meta.sector, mcData);
  const sentiment = computeSentimentAnalysis(rawNews);

  const hasSufficientDaily = dailyCandles.length >= 30 && effectiveQuote.price !== null;
  // Never block intraday analysis outside trading hours: fall back to last completed EOD/15m bars
  const hasSufficientIntraday = (hasIntradayBars || hasSufficientDaily) && effectiveQuote.price !== null;

  const strategies: Record<TradingStrategy, StrategyEvaluation> = {
    intraday: evaluateSingleStrategy({
      meta,
      quote: effectiveQuote,
      regime: marketEnv.regime,
      session,
      technical: intradayTechnical,
      fundamental,
      sentiment,
      strategy: 'intraday',
      capital,
      riskPercent,
      hasSufficientData: hasSufficientIntraday,
    }),
    swing: evaluateSingleStrategy({
      meta,
      quote: effectiveQuote,
      regime: marketEnv.regime,
      session,
      technical: dailyTechnical,
      fundamental,
      sentiment,
      strategy: 'swing',
      capital,
      riskPercent,
      hasSufficientData: hasSufficientDaily,
    }),
    long_term: evaluateSingleStrategy({
      meta,
      quote: effectiveQuote,
      regime: marketEnv.regime,
      session,
      technical: dailyTechnical,
      fundamental,
      sentiment,
      strategy: 'long_term',
      capital,
      riskPercent,
      hasSufficientData: hasSufficientDaily,
    }),
  };

  const missingMetrics = [...fundamental.missingFields];
  if (dailyTechnical.volume.deliveryVolumePct === null) {
    missingMetrics.push('Delivery Volume % (unavailable for this symbol)');
  }
  if (!hasIntradayBars) missingMetrics.push('Intraday 15m candles (fell back to daily EOD bars)');

  const report: StockAnalysisReport = {
    session,
    meta,
    quote: effectiveQuote,
    marketEnvironmentRegime: marketEnv.regime,
    technical: strategy === 'intraday' && hasIntradayBars ? intradayTechnical : dailyTechnical,
    fundamental,
    sentiment,
    activeStrategy: strategies[strategy],
    strategies,
    provenance: {
      source: 'Google Finance + Groww.in + Screener.in + Moneycontrol.com',
      provider: marketDataAdapter.providerName,
      isDelayed: marketDataAdapter.isDelayed,
      delayNotice: session.isMarketOpen ? marketDataAdapter.delayNotice : session.analysisModeNote,
      fetchedAt: new Date().toISOString(),
      marketTimestamp: effectiveQuote.marketTime,
      missingMetrics,
      corporateActionNote:
        'NSE OHLCV from Groww.in; Fundamentals from Screener.in; Delivery % & Industry P/E from Moneycontrol.com; Indices from Google Finance.',
    },
  };

  const ttl = Number(process.env.ANALYSIS_CACHE_TTL_SEC || 180);
  appCache.set(cacheKey, report, ttl);
  return report;
}
