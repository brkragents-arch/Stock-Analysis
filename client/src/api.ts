import {
  BacktestResult,
  MarketEnvironment,
  ScannerResponse,
  StockAnalysisReport,
  TradingStrategy,
} from './types';

const IS_STATIC_MODE = import.meta.env.VITE_STATIC_MODE === 'true';
const STATIC_BASE = `${import.meta.env.BASE_URL}static-api`;

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface StockSuggestion {
  symbol: string;
  name: string;
  sector: string;
  marketCapCategory: string;
}

// LocalStorage helpers for GitHub Pages static mode
const LS_WATCHLIST = 'nse_pulse_watchlist_v1';
const LS_PORTFOLIO = 'nse_pulse_portfolio_v1';
const LS_HISTORY = 'nse_pulse_history_v1';
const DEFAULT_WATCHLIST = ['RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'LT', 'SUNPHARMA'];

function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLS<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

async function searchMoneycontrolLive(query: string): Promise<StockSuggestion[]> {
  try {
    const url = `https://www.moneycontrol.com/mccode/common/autosuggestion_solr.php?classic=true&query=${encodeURIComponent(
      query
    )}&type=1&format=json`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const list: any[] = await res.json();
    if (!Array.isArray(list)) return [];
    const out: StockSuggestion[] = [];
    const seen = new Set<string>();
    for (const item of list) {
      const disp = String(item?.pdt_dis_nm || '');
      const m = disp.match(/<span>[^,]+,\s*([A-Z0-9&-]+)\s*,/i);
      const sym = m ? m[1].trim().toUpperCase() : '';
      if (!sym || /^\d+$/.test(sym) || seen.has(sym)) continue;
      seen.add(sym);
      out.push({
        symbol: sym,
        name: String(item.stock_name || item.name || sym).trim(),
        sector: 'NSE Equity',
        marketCapCategory: 'Moneycontrol',
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchMoneycontrolLiveReport(symbol: string, strategy: TradingStrategy): Promise<StockAnalysisReport | null> {
  const clean = symbol.trim().toUpperCase().replace(/\.NS$/i, '');
  try {
    const sugUrl = `https://www.moneycontrol.com/mccode/common/autosuggestion_solr.php?classic=true&query=${encodeURIComponent(
      clean
    )}&type=1&format=json`;
    const sugRes = await fetch(sugUrl);
    if (!sugRes.ok) return null;
    const list: any[] = await sugRes.json();
    if (!Array.isArray(list) || list.length === 0) return null;
    const exact =
      list.find((item) => String(item?.pdt_dis_nm || '').toUpperCase().includes(`, ${clean},`)) || list[0];
    if (!exact?.sc_id) return null;

    const pRes = await fetch(`https://priceapi.moneycontrol.com/pricefeed/nse/equitycash/${encodeURIComponent(exact.sc_id)}`);
    if (!pRes.ok) return null;
    const json: any = await pRes.json();
    const d = json?.data;
    if (!d) return null;

    const num = (v: any): number | null => {
      const n = Number(v);
      return Number.isFinite(n) && v !== '' && v !== null && v !== undefined ? Math.round(n * 100) / 100 : null;
    };

    const price = num(d.pricecurrent);
    if (price === null) return null;
    const prevClose = num(d.priceprevclose);
    const change = num(d.pricechange);
    const changePct = num(d.pricepercentchange);
    const high52 = num(d['52H']);
    const low52 = num(d['52L']);
    const pe = num(d.PECONS) ?? num(d.PE);
    const indPe = num(d.IND_PE);
    const pb = num(d.PBCONS) ?? num(d.PB);
    const mcapCr = num(d.MKTCAP);
    const vol = num(d.VOL);
    const qtyDel = num(d.QtyDeliverable);
    const delPct = vol && vol > 0 && qtyDel && qtyDel > 0 ? Math.round((qtyDel / vol) * 10000) / 100 : num(d.AvgDelVolPer_5day);
    const ret1M = num(d.cl1mPerChange);
    const ret1Y = num(d.cl1yPerChange);
    const sector = String(d.main_sector || d.SC_SUBSEC || 'NSE Equity').trim();
    const capCategory = mcapCr !== null ? (mcapCr >= 20000 ? 'Large Cap' : mcapCr >= 5000 ? 'Mid Cap' : 'Small Cap') : 'Mid Cap';

    // Score from live Moneycontrol momentum, 52W position, valuation vs Industry P/E & delivery %
    let techScore = 50;
    if (ret1M !== null) techScore += ret1M > 5 ? 15 : ret1M > 0 ? 7 : ret1M < -8 ? -15 : -6;
    if (ret1Y !== null) techScore += ret1Y > 20 ? 12 : ret1Y > 0 ? 5 : -10;
    if (delPct !== null && delPct >= 55 && (changePct ?? 0) >= 0) techScore += 6;
    techScore = Math.max(10, Math.min(95, Math.round(techScore)));

    let valScore = 55;
    if (pe !== null && indPe !== null && pe > 0 && indPe > 0) {
      const ratio = pe / indPe;
      valScore = ratio <= 0.8 ? 80 : ratio <= 1.1 ? 65 : ratio <= 1.4 ? 48 : 32;
    }

    const fundScore = pe !== null && pe > 0 ? 60 : 40;
    const sentScore = 50;
    const riskScore = capCategory === 'Large Cap' ? 75 : capCategory === 'Mid Cap' ? 62 : 48;
    const aiScore = Math.round(techScore * 0.3 + fundScore * 0.25 + valScore * 0.15 + sentScore * 0.15 + riskScore * 0.15);
    const rec =
      aiScore >= 80
        ? 'STRONG BUY'
        : aiScore >= 65
        ? 'BUY'
        : aiScore >= 45
        ? 'HOLD / WAIT'
        : aiScore >= 30
        ? 'SELL / REDUCE'
        : 'STRONG SELL';

    const sl = Math.round(price * 0.94 * 100) / 100;
    const t1 = Math.round(price * 1.11 * 100) / 100;
    const t2 = Math.round(price * 1.2 * 100) / 100;

    const evalObj: StockAnalysisReport['activeStrategy'] = {
      strategy,
      timeframeLabel:
        strategy === 'intraday'
          ? 'Intraday (Moneycontrol Live)'
          : strategy === 'long_term'
          ? 'Long-Term (Moneycontrol Live)'
          : 'Swing Trading (Moneycontrol Live)',
      holdingPeriod: strategy === 'intraday' ? 'Same session' : strategy === 'long_term' ? '1 – 5+ years' : '2 – 20 trading days',
      recommendation: rec,
      aiScore,
      confidenceScore: 68,
      scoreBreakdown: { technical: techScore, fundamental: fundScore, valuation: valScore, sentiment: sentScore, risk: riskScore },
      sellContext: rec === 'SELL / REDUCE' || rec === 'STRONG SELL' ? 'Exit / reduce signal for existing holdings.' : null,
      riskPlan: {
        capital: 100000,
        riskPercent: 1,
        maxMonetaryRisk: 1000,
        direction: aiScore >= 60 ? 'LONG' : aiScore <= 42 ? 'SHORT' : 'NONE',
        entryPrice: price,
        entryRange: `₹${(price * 0.995).toFixed(2)} – ₹${(price * 1.005).toFixed(2)}`,
        stopLoss: sl,
        target1: t1,
        target2: t2,
        riskPerShare: Math.round((price - sl) * 100) / 100,
        rewardToTarget1: Math.round((t1 - price) * 100) / 100,
        riskRewardRatio: 1.83,
        atr14: null,
        atrPercent: null,
        suggestedQuantity: Math.floor(1000 / Math.max(1, price - sl)),
        maxCapitalExposure: Math.round(Math.floor(1000 / Math.max(1, price - sl)) * price),
        estimatedCharges: 45,
        riskCategory: capCategory === 'Large Cap' ? 'Low' : capCategory === 'Mid Cap' ? 'Moderate' : 'High',
        riskScore,
        isAttractiveRR: true,
        notes: ['Live quote, Delivery %, 52W High/Low, and Industry P/E fetched directly from Moneycontrol.com.'],
      },
      conclusion: {
        summary: `${clean} live Moneycontrol.com snapshot at ₹${price.toFixed(2)} (${changePct ?? 0}%). AI Score: ${aiScore}/100 (${rec}).`,
        bullishFactors: [
          ...(ret1Y !== null && ret1Y > 0 ? [`1-Year return of +${ret1Y}%`] : []),
          ...(delPct !== null ? [`NSE Delivery Volume: ${delPct}% (Moneycontrol)`] : []),
          ...(pe !== null && indPe !== null && pe < indPe ? [`P/E (${pe}x) below Industry P/E (${indPe}x)`] : []),
        ],
        bearishFactors: [
          ...(ret1M !== null && ret1M < 0 ? [`1-Month momentum negative (${ret1M}%)`] : []),
          ...(pe !== null && indPe !== null && pe > indPe * 1.25 ? [`Trading at premium P/E (${pe}x vs Industry ${indPe}x)`] : []),
        ],
        majorRisks: ['Full OHLCV indicator series (EMA/RSI/MACD charts) available on bundled 40 NIFTY leaders or local Node server.'],
        bestEntryConditions: [`Monitor price acceptance near ₹${price.toFixed(2)} with volume confirmation.`],
        exitConditions: [`Stop-loss reference at ₹${sl}, Target 1 at ₹${t1}.`],
        invalidationConditions: [`Close below ₹${sl} invalidates bullish bias.`],
      },
    };

    return {
      meta: {
        symbol: clean,
        yahooSymbol: `${clean}.NS`,
        name: String(d.SC_FULLNM || exact.stock_name || clean),
        sector,
        indexMembership: [],
        marketCapCategory: capCategory,
        isFnO: false,
      },
      quote: {
        symbol: clean,
        name: String(d.SC_FULLNM || exact.stock_name || clean),
        price,
        previousClose: prevClose,
        open: num(d.OPN),
        dayHigh: num(d.HP),
        dayLow: num(d.LP),
        change,
        changePercent: changePct,
        volume: vol,
        avgVolume3M: num(d.DVolAvg20),
        marketCap: mcapCr ? mcapCr * 1e7 : null,
        fiftyTwoWeekHigh: high52,
        fiftyTwoWeekLow: low52,
        peRatio: pe,
        pbRatio: pb,
        eps: num(d.CEPS),
        marketState: null,
        marketTime: d.lastupd || new Date().toISOString(),
      },
      marketEnvironmentRegime: 'Sideways',
      technical: {
        trend: {
          sma20: null, sma50: null, sma100: null, sma200: null, ema9: null, ema20: null, ema50: null, ema200: null,
          supertrend: { value: null, direction: 'Unavailable' },
          adx: { adx: null, plusDI: null, minusDI: null, trendStrength: 'Unavailable' },
          structure: 'Insufficient data',
          overallTrend: ret1M !== null ? (ret1M > 4 ? 'Uptrend' : ret1M < -4 ? 'Downtrend' : 'Sideways') : 'Unavailable',
        },
        momentum: {
          rsi14: null, rsiSignal: 'Unavailable',
          macd: { macdLine: null, signalLine: null, histogram: null, crossover: 'Unavailable' },
          stochastic: { k: null, d: null }, roc12: ret1M,
        },
        volume: {
          vwap: null, obv: null, obvTrend: 'Unavailable', relativeVolume: null,
          deliveryVolumePct: delPct,
          deliveryVolumeNote: delPct !== null ? `Moneycontrol NSE Delivery: ${delPct}%` : 'Unavailable',
          adLineTrend: 'Unavailable',
          volumeTrendLabel: vol ? `Vol: ${vol.toLocaleString('en-IN')}` : 'Unavailable',
        },
        priceAction: {
          support1: low52, support2: null, resistance1: high52, resistance2: null,
          breakoutStatus: 'Range Bound', candlestickPatterns: [], gapAnalysis: { type: 'No Gap', percent: 0 },
          fibonacci: { swingHigh: high52, swingLow: low52, fib382: null, fib500: null, fib618: null },
          atr14: null, atrPercent: null,
        },
        bullishSignals: [], bearishSignals: [], neutralSignals: [], score: techScore, chartSeries: [],
      },
      fundamental: {
        classification: pe && pe > 0 ? 'Average fundamentals' : 'Insufficient data',
        revenueGrowthYoY: null, revenueCagr3Y: null, netProfitGrowthYoY: null, epsGrowth: null,
        peRatio: pe, sectorAveragePe: indPe, pbRatio: pb, pegRatio: null, roe: null, roce: null,
        ebitdaMargin: null, operatingMargin: null, debtToEquity: null, freeCashFlow: null, operatingCashFlow: null,
        interestCoverage: null, promoterHoldingPct: null, institutionalHoldingPct: null, promoterPledgePct: null,
        quarterlyRevenueGrowth: null, quarterlyEarningsGrowth: null, dividendYield: num(d.DIVPR),
        marketCapCr: mcapCr, fundamentalScore: fundScore, valuationScore: valScore,
        strengths: [], concerns: [], missingFields: ['Full OHLCV chart & Screener ratios (run local server for complete statements)'],
      },
      sentiment: { score: 50, label: 'Neutral', bullishCount: 0, bearishCount: 0, neutralCount: 0, articles: [], summary: 'Live Moneycontrol.com quote loaded directly in browser.' },
      activeStrategy: evalObj,
      strategies: { intraday: evalObj, swing: evalObj, long_term: evalObj },
      provenance: {
        source: 'Moneycontrol.com (Live Browser Feed)',
        provider: 'Moneycontrol.com Direct API',
        isDelayed: false,
        delayNotice: 'Fetched live in browser from Moneycontrol.com NSE equitycash feed.',
        fetchedAt: new Date().toISOString(),
        marketTimestamp: d.lastupd || new Date().toISOString(),
        missingMetrics: ['OHLCV Indicator Charts (use local backend for full technical charts on non-bundled stocks)'],
        corporateActionNote: 'Live quote, 52W High/Low, Industry P/E & Delivery % from Moneycontrol.com.',
      },
    };
  } catch {
    return null;
  }
}

async function fetchStaticStock(symbol: string, strategy: TradingStrategy): Promise<StockAnalysisReport> {
  const clean = symbol.trim().toUpperCase().replace(/\.NS$/i, '');
  try {
    const report = await fetchJson<StockAnalysisReport>(`${STATIC_BASE}/stocks/${encodeURIComponent(clean)}.json`);
    return {
      ...report,
      activeStrategy: report.strategies[strategy] || report.activeStrategy,
    };
  } catch {
    // Live Moneycontrol.com browser fallback for ANY NSE stock outside the 40 bundled leaders!
    const liveMc = await fetchMoneycontrolLiveReport(clean, strategy);
    if (liveMc) return liveMc;
    throw new Error(`Could not load "${clean}" from bundled snapshot or Moneycontrol.com.`);
  }
}

function runClientSideBacktest(
  report: StockAnalysisReport,
  payload: {
    symbol: string;
    periodYears: number;
    initialCapital: number;
    riskPerTradePct: number;
    slippagePct: number;
    brokerageAndTaxesPct: number;
  }
): BacktestResult {
  const series = report.technical.chartSeries || [];
  if (series.length < 30) {
    throw new Error(`Insufficient chart history for ${report.meta.symbol} in static snapshot.`);
  }

  const initialCapital = payload.initialCapital || 100000;
  const riskPct = payload.riskPerTradePct || 1;
  const slippage = payload.slippagePct ?? 0.1;
  const costsPct = payload.brokerageAndTaxesPct ?? 0.15;

  let cash = initialCapital;
  let pos: { entryDate: string; entryPrice: number; qty: number; sl: number; t1: number; entryCost: number } | null = null;
  const trades: BacktestResult['trades'] = [];
  const equityCurve: BacktestResult['equityCurve'] = [];
  let peak = initialCapital;
  let maxDD = 0;

  for (let i = 1; i < series.length - 1; i++) {
    const bar = series[i];
    const next = series[i + 1];
    if (pos) {
      let exitPrice: number | null = null;
      let reason: string | null = null;
      if (bar.low <= pos.sl) {
        exitPrice = pos.sl * (1 - slippage / 100);
        reason = 'Stop-Loss Hit';
      } else if (bar.high >= pos.t1) {
        exitPrice = pos.t1 * (1 - slippage / 100);
        reason = 'Target Hit';
      } else if (bar.ema20 && bar.close < bar.ema20 && (bar.rsi14 ?? 50) < 44) {
        exitPrice = next.open * (1 - slippage / 100);
        reason = 'Signal Exit';
      }

      if (exitPrice !== null && reason) {
        const exitVal = exitPrice * pos.qty;
        const exitCost = exitVal * (costsPct / 200);
        const totalCost = pos.entryCost + exitCost;
        const gross = (exitPrice - pos.entryPrice) * pos.qty;
        const net = gross - totalCost;
        cash += exitVal - exitCost;
        trades.push({
          entryDate: pos.entryDate,
          exitDate: bar.date,
          entryPrice: Math.round(pos.entryPrice * 100) / 100,
          exitPrice: Math.round(exitPrice * 100) / 100,
          quantity: pos.qty,
          grossPnl: Math.round(gross * 100) / 100,
          costs: Math.round(totalCost * 100) / 100,
          netPnl: Math.round(net * 100) / 100,
          returnPct: Math.round((net / (pos.entryPrice * pos.qty)) * 10000) / 100,
          exitReason: reason,
        });
        pos = null;
      }
    } else if (
      bar.ema20 &&
      bar.ema50 &&
      bar.close > bar.ema20 &&
      bar.ema20 > bar.ema50 &&
      (bar.rsi14 ?? 50) >= 52 &&
      (bar.rsi14 ?? 50) <= 70
    ) {
      const entry = next.open * (1 + slippage / 100);
      const sl = entry * 0.96;
      const t1 = entry * 1.07;
      const riskPerShare = entry - sl;
      const qty = Math.min(Math.floor((cash * (riskPct / 100)) / riskPerShare), Math.floor((cash * 0.95) / entry));
      if (qty > 0) {
        const val = qty * entry;
        const cost = val * (costsPct / 200);
        cash -= val + cost;
        pos = { entryDate: next.date, entryPrice: entry, qty, sl, t1, entryCost: cost };
      }
    }

    const eq = cash + (pos ? pos.qty * bar.close : 0);
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxDD) maxDD = dd;
    equityCurve.push({ date: bar.date, strategyEquity: Math.round(eq * 100) / 100, niftyNormalized: null });
  }

  if (pos) {
    const last = series[series.length - 1];
    const exitPrice = last.close * (1 - slippage / 100);
    const val = exitPrice * pos.qty;
    const cost = val * (costsPct / 200);
    const gross = (exitPrice - pos.entryPrice) * pos.qty;
    const net = gross - (pos.entryCost + cost);
    cash += val - cost;
    trades.push({
      entryDate: pos.entryDate,
      exitDate: last.date,
      entryPrice: Math.round(pos.entryPrice * 100) / 100,
      exitPrice: Math.round(exitPrice * 100) / 100,
      quantity: pos.qty,
      grossPnl: Math.round(gross * 100) / 100,
      costs: Math.round((pos.entryCost + cost) * 100) / 100,
      netPnl: Math.round(net * 100) / 100,
      returnPct: Math.round((net / (pos.entryPrice * pos.qty)) * 10000) / 100,
      exitReason: 'End of Period',
    });
  }

  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl <= 0);
  const gp = wins.reduce((a, t) => a + t.netPnl, 0);
  const gl = Math.abs(losses.reduce((a, t) => a + t.netPnl, 0));

  return {
    symbol: report.meta.symbol,
    periodYears: 1,
    initialCapital,
    finalCapital: Math.round(cash * 100) / 100,
    totalReturnPct: Math.round(((cash - initialCapital) / initialCapital) * 10000) / 100,
    niftyBenchmarkReturnPct: null,
    alphaVsNiftyPct: null,
    totalTrades: trades.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRatePct: trades.length ? Math.round((wins.length / trades.length) * 10000) / 100 : 0,
    avgProfitPerTrade: wins.length ? Math.round((gp / wins.length) * 100) / 100 : 0,
    avgLossPerTrade: losses.length ? Math.round((gl / losses.length) * 100) / 100 : 0,
    profitFactor: gl > 0 ? Math.round((gp / gl) * 100) / 100 : gp > 0 ? 99.9 : null,
    maxDrawdownPct: Math.round(maxDD * 100) / 100,
    sharpeRatio: null,
    assumptions: {
      slippagePct: slippage,
      brokerageAndTaxesPct: costsPct,
      riskPerTradePct: riskPct,
      executionModel: 'Client-side walk-forward simulation on 120-session NSE snapshot (Zero look-ahead bias)',
      biasDisclaimer: 'GitHub Pages static-mode simulation over recent 120 sessions. Run locally for full 5-year NIFTY benchmark backtests.',
    },
    equityCurve,
    trades,
    provenance: report.provenance,
  };
}

export const api = {
  getUniverse: async () => {
    if (IS_STATIC_MODE) {
      return fetchJson<{ count: number; stocks: StockSuggestion[] }>(`${STATIC_BASE}/universe.json`);
    }
    return fetchJson<{ count: number; stocks: StockSuggestion[] }>('/api/universe');
  },

  searchStocks: async (q: string) => {
    if (IS_STATIC_MODE) {
      const [uni, mcLive] = await Promise.all([
        fetchJson<{ count: number; stocks: StockSuggestion[] }>(`${STATIC_BASE}/universe.json`).catch(() => ({
          count: 0,
          stocks: [],
        })),
        q.trim() ? searchMoneycontrolLive(q.trim()) : Promise.resolve([]),
      ]);
      const lower = q.trim().toLowerCase();
      const local = lower
        ? uni.stocks.filter(
            (s) =>
              s.symbol.toLowerCase().includes(lower) ||
              s.name.toLowerCase().includes(lower) ||
              s.sector.toLowerCase().includes(lower)
          )
        : uni.stocks.slice(0, 10);
      const seen = new Set<string>();
      const results = [...local, ...mcLive]
        .filter((item) => {
          if (seen.has(item.symbol)) return false;
          seen.add(item.symbol);
          return true;
        })
        .slice(0, 12);
      return { results };
    }
    return fetchJson<{ results: StockSuggestion[] }>(`/api/search?q=${encodeURIComponent(q)}`);
  },

  getMarketOverview: async () => {
    if (IS_STATIC_MODE) {
      return fetchJson<MarketEnvironment>(`${STATIC_BASE}/market-overview.json`);
    }
    return fetchJson<MarketEnvironment>('/api/market-overview');
  },

  analyzeStock: async (symbol: string, strategy: TradingStrategy, capital = 100000, risk = 1) => {
    if (IS_STATIC_MODE) {
      return fetchStaticStock(symbol, strategy);
    }
    return fetchJson<StockAnalysisReport>(
      `/api/analyze/${encodeURIComponent(symbol)}?strategy=${strategy}&capital=${capital}&risk=${risk}`
    );
  },

  compareStocks: async (symbols: string[], strategy: TradingStrategy) => {
    if (IS_STATIC_MODE) {
      const settled = await Promise.allSettled(symbols.map((s) => fetchStaticStock(s, strategy)));
      const reports = settled
        .filter((x): x is PromiseFulfilledResult<StockAnalysisReport> => x.status === 'fulfilled')
        .map((x) => x.value);
      return { strategy, count: reports.length, reports };
    }
    return fetchJson<{ strategy: TradingStrategy; count: number; reports: StockAnalysisReport[] }>(
      `/api/compare?symbols=${encodeURIComponent(symbols.join(','))}&strategy=${strategy}`
    );
  },

  runScanner: async (strategy: TradingStrategy) => {
    if (IS_STATIC_MODE) {
      return fetchJson<ScannerResponse>(`${STATIC_BASE}/scanner-${strategy}.json`);
    }
    return fetchJson<ScannerResponse>(`/api/scanner?strategy=${strategy}`);
  },

  runBacktest: async (payload: {
    symbol: string;
    periodYears: number;
    initialCapital: number;
    riskPerTradePct: number;
    slippagePct: number;
    brokerageAndTaxesPct: number;
  }) => {
    if (IS_STATIC_MODE) {
      const report = await fetchStaticStock(payload.symbol, 'swing');
      return runClientSideBacktest(report, payload);
    }
    return fetchJson<BacktestResult>('/api/backtest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getNews: async (symbol?: string) => {
    if (IS_STATIC_MODE) {
      if (symbol) {
        try {
          const rep = await fetchStaticStock(symbol, 'swing');
          return { scope: rep.meta.symbol, sentiment: rep.sentiment, fetchedAt: rep.provenance.fetchedAt };
        } catch {
          // fallback to general market news
        }
      }
      return fetchJson<{ scope: string; sentiment: StockAnalysisReport['sentiment']; fetchedAt: string }>(
        `${STATIC_BASE}/news.json`
      );
    }
    return fetchJson<{ scope: string; sentiment: StockAnalysisReport['sentiment']; fetchedAt: string }>(
      symbol ? `/api/news?symbol=${encodeURIComponent(symbol)}` : '/api/news'
    );
  },

  getWatchlist: async (strategy: TradingStrategy = 'swing') => {
    if (IS_STATIC_MODE) {
      const symbols = readLS<string[]>(LS_WATCHLIST, DEFAULT_WATCHLIST);
      const settled = await Promise.allSettled(symbols.map((s) => fetchStaticStock(s, strategy)));
      const items = symbols.map((sym, idx) => {
        const out = settled[idx];
        if (out.status === 'fulfilled') {
          const rep = out.value;
          const ev = rep.strategies[strategy] || rep.activeStrategy;
          return {
            symbol: rep.meta.symbol,
            name: rep.meta.name,
            sector: rep.meta.sector,
            marketCapCategory: rep.meta.marketCapCategory,
            price: rep.quote.price,
            change: rep.quote.change,
            changePercent: rep.quote.changePercent,
            volume: rep.quote.volume,
            dma200: rep.technical.trend.sma200,
            fiftyTwoWeekHigh: rep.quote.fiftyTwoWeekHigh,
            fiftyTwoWeekLow: rep.quote.fiftyTwoWeekLow,
            aiScore: ev.aiScore,
            recommendation: ev.recommendation,
            riskCategory: ev.riskPlan.riskCategory,
            stopLoss: ev.riskPlan.stopLoss,
            target1: ev.riskPlan.target1,
            marketTime: rep.quote.marketTime,
          };
        }
        return {
          symbol: sym,
          name: sym,
          sector: 'NSE',
          marketCapCategory: 'NSE',
          price: null,
          change: null,
          changePercent: null,
          volume: null,
          dma200: null,
          fiftyTwoWeekHigh: null,
          fiftyTwoWeekLow: null,
          aiScore: null,
          recommendation: 'NO TRADE',
          riskCategory: 'Moderate',
          stopLoss: null,
          target1: null,
          marketTime: null,
        };
      });
      return { strategy, items, fetchedAt: new Date().toISOString() };
    }
    return fetchJson<{
      strategy: TradingStrategy;
      items: Array<{
        symbol: string;
        name: string;
        sector: string;
        marketCapCategory?: string;
        price: number | null;
        change: number | null;
        changePercent: number | null;
        volume: number | null;
        dma200: number | null;
        fiftyTwoWeekHigh: number | null;
        fiftyTwoWeekLow: number | null;
        aiScore: number | null;
        recommendation: string;
        riskCategory: string;
        stopLoss: number | null;
        target1: number | null;
        marketTime: string | null;
      }>;
      fetchedAt: string;
    }>(`/api/watchlist?strategy=${strategy}`);
  },

  addWatchlist: async (symbol: string) => {
    if (IS_STATIC_MODE) {
      const clean = symbol.trim().toUpperCase().replace(/\.NS$/i, '');
      const list = readLS<string[]>(LS_WATCHLIST, DEFAULT_WATCHLIST);
      if (clean && !list.includes(clean)) {
        const updated = [clean, ...list];
        writeLS(LS_WATCHLIST, updated);
        return { watchlist: updated };
      }
      return { watchlist: list };
    }
    return fetchJson('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol }),
    });
  },

  removeWatchlist: async (symbol: string) => {
    if (IS_STATIC_MODE) {
      const clean = symbol.trim().toUpperCase().replace(/\.NS$/i, '');
      const updated = readLS<string[]>(LS_WATCHLIST, DEFAULT_WATCHLIST).filter((s) => s !== clean);
      writeLS(LS_WATCHLIST, updated);
      return { watchlist: updated };
    }
    return fetchJson(`/api/watchlist/${encodeURIComponent(symbol)}`, { method: 'DELETE' });
  },

  getPortfolio: async () => {
    if (IS_STATIC_MODE) {
      const holdings = readLS<any[]>(LS_PORTFOLIO, []);
      const settled = await Promise.allSettled(holdings.map((h) => fetchStaticStock(h.symbol, 'long_term')));
      let totalInvested = 0;
      let totalCurrentValue = 0;
      const enriched = holdings.map((h, idx) => {
        const rep = settled[idx].status === 'fulfilled' ? settled[idx].value : null;
        const currentPrice = rep?.quote.price ?? null;
        const invested = h.quantity * h.avgBuyPrice;
        const currentValue = currentPrice !== null ? h.quantity * currentPrice : null;
        const pnl = currentValue !== null ? currentValue - invested : null;
        const pnlPct = pnl !== null && invested > 0 ? (pnl / invested) * 100 : null;
        totalInvested += invested;
        totalCurrentValue += currentValue ?? invested;
        return {
          ...h,
          name: rep?.meta.name || h.symbol,
          sector: rep?.meta.sector || 'NSE',
          marketCapCategory: rep?.meta.marketCapCategory || 'NSE',
          currentPrice,
          invested: Math.round(invested * 100) / 100,
          currentValue: currentValue !== null ? Math.round(currentValue * 100) / 100 : null,
          pnl: pnl !== null ? Math.round(pnl * 100) / 100 : null,
          pnlPct: pnlPct !== null ? Math.round(pnlPct * 100) / 100 : null,
        };
      });
      const totalPnl = totalCurrentValue - totalInvested;
      const totalPnlPct = totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0;
      return {
        holdings: enriched,
        summary: {
          totalInvested: Math.round(totalInvested * 100) / 100,
          totalCurrentValue: Math.round(totalCurrentValue * 100) / 100,
          totalPnl: Math.round(totalPnl * 100) / 100,
          totalPnlPct: Math.round(totalPnlPct * 100) / 100,
        },
        fetchedAt: new Date().toISOString(),
      };
    }
    return fetchJson<{
      holdings: Array<{
        id: string;
        symbol: string;
        name: string;
        sector: string;
        marketCapCategory?: string;
        quantity: number;
        avgBuyPrice: number;
        currentPrice: number | null;
        invested: number;
        currentValue: number | null;
        pnl: number | null;
        pnlPct: number | null;
        buyDate?: string;
        addedAt: string;
      }>;
      summary: {
        totalInvested: number;
        totalCurrentValue: number;
        totalPnl: number;
        totalPnlPct: number;
      };
      fetchedAt: string;
    }>('/api/portfolio');
  },

  addHolding: async (payload: { symbol: string; quantity: number; avgBuyPrice: number; buyDate?: string; notes?: string }) => {
    if (IS_STATIC_MODE) {
      const holdings = readLS<any[]>(LS_PORTFOLIO, []);
      const record = {
        id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        symbol: payload.symbol.trim().toUpperCase().replace(/\.NS$/i, ''),
        quantity: payload.quantity,
        avgBuyPrice: payload.avgBuyPrice,
        buyDate: payload.buyDate || new Date().toISOString().slice(0, 10),
        addedAt: new Date().toISOString(),
      };
      const updated = [record, ...holdings];
      writeLS(LS_PORTFOLIO, updated);
      return { holdings: updated };
    }
    return fetchJson('/api/portfolio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  removeHolding: async (id: string) => {
    if (IS_STATIC_MODE) {
      const updated = readLS<any[]>(LS_PORTFOLIO, []).filter((h) => h.id !== id);
      writeLS(LS_PORTFOLIO, updated);
      return { holdings: updated };
    }
    return fetchJson(`/api/portfolio/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  getPortfolioAnalysis: async (strategy: TradingStrategy = 'long_term') => {
    if (IS_STATIC_MODE) {
      const holdings = readLS<any[]>(LS_PORTFOLIO, []);
      if (holdings.length === 0) {
        return { empty: true, strategy, message: 'Add at least one stock to analyze your portfolio.' };
      }
      const settled = await Promise.allSettled(holdings.map((h) => fetchStaticStock(h.symbol, strategy)));
      const nowMs = Date.now();
      let totalInvested = 0;
      let totalCurrentValue = 0;

      const analyzed = holdings.map((h, idx) => {
        const rep = settled[idx].status === 'fulfilled' ? settled[idx].value : null;
        const ev = rep ? rep.strategies[strategy] || rep.activeStrategy : null;
        const price = rep?.quote.price ?? null;
        const invested = h.quantity * h.avgBuyPrice;
        const currentValue = price !== null ? h.quantity * price : invested;
        const pnl = price !== null ? currentValue - invested : 0;
        const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;
        totalInvested += invested;
        totalCurrentValue += currentValue;
        const buyDate = h.buyDate || h.addedAt.slice(0, 10);
        const days = Math.max(0, Math.floor((nowMs - new Date(`${buyDate}T00:00:00`).getTime()) / 86400000));
        const rec = ev?.recommendation ?? 'NO TRADE';
        return {
          ...h,
          sector: rep?.meta.sector || 'NSE',
          marketCapCategory: rep?.meta.marketCapCategory || 'Mid Cap',
          holdingDays: days,
          taxBucket: days >= 365 ? 'LTCG (≥1Y)' : 'STCG (<1Y)',
          currentPrice: price,
          invested,
          currentValue,
          pnl,
          pnlPct: Math.round(pnlPct * 100) / 100,
          weightPct: 0,
          aiScore: ev?.aiScore ?? 50,
          recommendation: rec,
          riskCategory: ev?.riskPlan.riskCategory ?? 'Moderate',
          fundamentalClass: rep?.fundamental.classification ?? 'Insufficient data',
          stopLoss: ev?.riskPlan.stopLoss ?? null,
          target1: ev?.riskPlan.target1 ?? null,
          scoreBreakdown: ev?.scoreBreakdown ?? { technical: 50, fundamental: 50, valuation: 50, sentiment: 50, risk: 50 },
          actionAdvice:
            rec === 'SELL / REDUCE' || rec === 'STRONG SELL'
              ? 'Bearish AI signal — review exit or tighten stop-loss.'
              : rec === 'BUY' || rec === 'STRONG BUY'
              ? 'Constructive setup — hold and trail stop-loss.'
              : 'Neutral — hold position and await clearer breakout.',
        };
      });

      const sectorMap = new Map<string, number>();
      const capMap = new Map<string, number>();
      let wAi = 0, wTech = 0, wFund = 0, wVal = 0, wRisk = 0, hhi = 0;
      for (const item of analyzed) {
        const w = totalCurrentValue > 0 ? item.currentValue / totalCurrentValue : 0;
        item.weightPct = Math.round(w * 10000) / 100;
        wAi += w * item.aiScore;
        wTech += w * item.scoreBreakdown.technical;
        wFund += w * item.scoreBreakdown.fundamental;
        wVal += w * item.scoreBreakdown.valuation;
        wRisk += w * item.scoreBreakdown.risk;
        hhi += w * w;
        sectorMap.set(item.sector, (sectorMap.get(item.sector) || 0) + item.currentValue);
        capMap.set(item.marketCapCategory, (capMap.get(item.marketCapCategory) || 0) + item.currentValue);
      }

      const sectorAllocation = Array.from(sectorMap.entries())
        .map(([sector, value]) => ({ sector, value, weightPct: Math.round((value / totalCurrentValue) * 10000) / 100 }))
        .sort((a, b) => b.weightPct - a.weightPct);
      const marketCapAllocation = Array.from(capMap.entries())
        .map(([category, value]) => ({ category, value, weightPct: Math.round((value / totalCurrentValue) * 10000) / 100 }))
        .sort((a, b) => b.weightPct - a.weightPct);

      const buy = analyzed.filter((x) => x.recommendation === 'BUY' || x.recommendation === 'STRONG BUY').length;
      const hold = analyzed.filter((x) => x.recommendation === 'HOLD / WAIT').length;
      const sell = analyzed.filter((x) => x.recommendation === 'SELL / REDUCE' || x.recommendation === 'STRONG SELL').length;

      return {
        empty: false,
        strategy,
        generatedAt: new Date().toISOString(),
        summary: {
          totalInvested,
          totalCurrentValue,
          totalPnl: totalCurrentValue - totalInvested,
          totalPnlPct: totalInvested > 0 ? Math.round(((totalCurrentValue - totalInvested) / totalInvested) * 10000) / 100 : 0,
          healthScore: Math.round(wAi),
          diversificationGrade: hhi <= 0.18 && analyzed.length >= 5 ? 'Well Diversified' : hhi <= 0.35 && analyzed.length >= 3 ? 'Moderately Diversified' : 'High Concentration Risk',
          signalCounts: { buy, hold, sell },
          weightedBreakdown: { technical: Math.round(wTech), fundamental: Math.round(wFund), valuation: Math.round(wVal), risk: Math.round(wRisk) },
        },
        sectorAllocation,
        marketCapAllocation,
        warnings: analyzed.length < 4 ? [`Low diversification (${analyzed.length} holdings) — consider 6–12 uncorrelated stocks.`] : [],
        insights: [`${buy} of ${analyzed.length} holdings carry constructive BUY / STRONG BUY AI scores.`],
        holdings: analyzed.sort((a, b) => b.weightPct - a.weightPct),
      };
    }
    return fetchJson<any>(`/api/portfolio/analysis?strategy=${strategy}`);
  },

  getHistory: async () => {
    if (IS_STATIC_MODE) {
      const records = readLS<any[]>(LS_HISTORY, []);
      return { records, fetchedAt: new Date().toISOString() };
    }
    return fetchJson<{
      records: Array<{
        id: string;
        symbol: string;
        strategy: TradingStrategy;
        recommendation: string;
        aiScore: number;
        recordedPrice: number;
        currentPrice: number | null;
        returnPct: number | null;
        stopLoss: number | null;
        target1: number | null;
        recordedAt: string;
      }>;
      fetchedAt: string;
    }>('/api/recommendations-history');
  },

  logRecommendation: async (payload: {
    symbol: string;
    strategy: TradingStrategy;
    recommendation: string;
    aiScore: number;
    recordedPrice: number;
    stopLoss: number | null;
    target1: number | null;
  }) => {
    if (IS_STATIC_MODE) {
      const records = readLS<any[]>(LS_HISTORY, []);
      const rec = { ...payload, id: `r_${Date.now()}`, recordedAt: new Date().toISOString(), currentPrice: payload.recordedPrice, returnPct: 0 };
      const updated = [rec, ...records].slice(0, 200);
      writeLS(LS_HISTORY, updated);
      return { records: updated };
    }
    return fetchJson('/api/recommendations-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  removeHistory: async (id: string) => {
    if (IS_STATIC_MODE) {
      const updated = readLS<any[]>(LS_HISTORY, []).filter((r) => r.id !== id);
      writeLS(LS_HISTORY, updated);
      return { records: updated };
    }
    return fetchJson(`/api/recommendations-history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
