import { marketDataAdapter } from '../adapters/marketDataAdapter.js';
import { MACRO_INDICES, NSE_UNIVERSE, SECTORAL_INDICES } from '../data/nseUniverse.js';
import { IndexSnapshot, MarketEnvironment, MarketRegime, SectorPerformance } from '../types/market.js';
import { appCache } from '../utils/cache.js';
import { getNseSessionInfo } from '../utils/nseSession.js';
import { calcSMA } from './technicalEngine.js';

function round2(n: number | null): number | null {
  if (n === null || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

async function buildIndexSnapshot(symbol: string, name: string): Promise<IndexSnapshot> {
  const [quote, candles] = await Promise.all([
    marketDataAdapter.getQuote(symbol),
    marketDataAdapter.getHistoricalCandles(symbol, 110, '1d'),
  ]);

  let sma20: number | null = null;
  let sma50: number | null = null;
  if (candles.length >= 20) {
    const closes = candles.map((c) => c.close);
    const s20 = calcSMA(closes, 20);
    const s50 = calcSMA(closes, 50);
    sma20 = round2(s20[s20.length - 1]);
    sma50 = round2(s50[s50.length - 1]);
  }

  const price = quote?.price ?? (candles.length ? candles[candles.length - 1].close : null);
  let trend: IndexSnapshot['trend'] = 'Unavailable';
  if (price !== null && sma20 !== null && sma50 !== null) {
    if (price > sma20 && sma20 >= sma50) trend = 'Bullish';
    else if (price < sma20 && sma20 <= sma50) trend = 'Bearish';
    else trend = 'Neutral';
  } else if (quote?.changePercent !== null && quote?.changePercent !== undefined) {
    trend = quote.changePercent > 0.3 ? 'Bullish' : quote.changePercent < -0.3 ? 'Bearish' : 'Neutral';
  }

  return {
    symbol,
    name,
    price: round2(price),
    change: round2(quote?.change ?? null),
    changePercent: round2(quote?.changePercent ?? null),
    dayHigh: round2(quote?.dayHigh ?? null),
    dayLow: round2(quote?.dayLow ?? null),
    sma20,
    sma50,
    trend,
    marketTime: quote?.marketTime ?? null,
  };
}

export async function getMarketEnvironment(): Promise<MarketEnvironment> {
  const cacheKey = 'market_environment_v1';
  const cached = appCache.get<MarketEnvironment>(cacheKey);
  if (cached) return cached;

  const [nifty50, bankNifty, indiaVix, usdInr, brentCrude, niftyCandles] = await Promise.all([
    buildIndexSnapshot(MACRO_INDICES.nifty50.symbol, MACRO_INDICES.nifty50.name),
    buildIndexSnapshot(MACRO_INDICES.bankNifty.symbol, MACRO_INDICES.bankNifty.name),
    buildIndexSnapshot(MACRO_INDICES.indiaVix.symbol, MACRO_INDICES.indiaVix.name),
    buildIndexSnapshot(MACRO_INDICES.usdInr.symbol, MACRO_INDICES.usdInr.name),
    buildIndexSnapshot(MACRO_INDICES.brentCrude.symbol, MACRO_INDICES.brentCrude.name),
    marketDataAdapter.getHistoricalCandles(MACRO_INDICES.nifty50.symbol, 45, '1d'),
  ]);

  const nifty1MReturn =
    niftyCandles.length >= 21
      ? ((niftyCandles[niftyCandles.length - 1].close - niftyCandles[niftyCandles.length - 21].close) /
          niftyCandles[niftyCandles.length - 21].close) *
        100
      : null;

  // Breadth across tracked NSE liquid universe
  const universeQuotes = await marketDataAdapter.getBatchQuotes(NSE_UNIVERSE.map((s) => s.yahooSymbol));
  let advances = 0;
  let declines = 0;
  let unchanged = 0;
  for (const q of universeQuotes.values()) {
    if (q.changePercent === null) continue;
    if (q.changePercent > 0.05) advances++;
    else if (q.changePercent < -0.05) declines++;
    else unchanged++;
  }
  const breadthRatio = declines > 0 ? round2(advances / declines) : advances > 0 ? advances : null;

  // Sectoral indices performance & relative strength vs NIFTY 50
  const sectorQuotes = await marketDataAdapter.getBatchQuotes(SECTORAL_INDICES.map((s) => s.symbol));
  const sectors: SectorPerformance[] = await Promise.all(
    SECTORAL_INDICES.map(async (sec) => {
      const q = sectorQuotes.get(sec.symbol);
      const hist = await marketDataAdapter.getHistoricalCandles(sec.symbol, 45, '1d');
      const ret1M =
        hist.length >= 21
          ? round2(
              ((hist[hist.length - 1].close - hist[hist.length - 21].close) / hist[hist.length - 21].close) * 100
            )
          : null;
      const rs = ret1M !== null && nifty1MReturn !== null ? round2(ret1M - nifty1MReturn) : null;
      const trend: SectorPerformance['trend'] =
        rs === null ? 'Unavailable' : rs > 1.2 ? 'Outperforming' : rs < -1.2 ? 'Underperforming' : 'Inline';

      return {
        sector: sec.sector,
        indexSymbol: sec.symbol,
        price: round2(q?.price ?? null),
        changePercent1D: round2(q?.changePercent ?? null),
        changePercent1M: ret1M,
        relativeStrengthVsNifty: rs,
        trend,
      };
    })
  );

  // Determine overall market regime score (0–100)
  let regimeScore = 50;
  const macroNotes: string[] = [];

  if (nifty50.trend === 'Bullish') {
    regimeScore += 16;
    macroNotes.push('NIFTY 50 is trading in a bullish structure above SMA20 & SMA50.');
  } else if (nifty50.trend === 'Bearish') {
    regimeScore -= 16;
    macroNotes.push('NIFTY 50 is below key moving averages (bearish pressure).');
  } else {
    macroNotes.push('NIFTY 50 is consolidating near short/medium-term moving averages.');
  }

  if (bankNifty.trend === 'Bullish') regimeScore += 10;
  else if (bankNifty.trend === 'Bearish') regimeScore -= 10;

  if (indiaVix.price !== null) {
    if (indiaVix.price <= 14) {
      regimeScore += 8;
      macroNotes.push(`India VIX is calm at ${indiaVix.price} (favorable for trend continuation).`);
    } else if (indiaVix.price >= 20) {
      regimeScore -= 10;
      macroNotes.push(`India VIX is elevated at ${indiaVix.price} — tighten position sizing and stops.`);
    } else {
      macroNotes.push(`India VIX at ${indiaVix.price} indicates normal market volatility.`);
    }
  }

  if (breadthRatio !== null) {
    if (breadthRatio >= 1.5) {
      regimeScore += 10;
      macroNotes.push(`Strong market breadth (${advances} advances vs ${declines} declines in tracked NSE universe).`);
    } else if (breadthRatio <= 0.65) {
      regimeScore -= 10;
      macroNotes.push(`Weak market breadth (${advances} advances vs ${declines} declines).`);
    }
  }

  if (brentCrude.changePercent !== null && brentCrude.changePercent > 2.5) {
    macroNotes.push(`Brent Crude surged ${brentCrude.changePercent}% — watch inflation-sensitive sectors (OMCs, Paints, Aviation).`);
  }
  if (usdInr.price !== null) {
    macroNotes.push(`USD/INR trading at ₹${usdInr.price} (impacts IT/Pharma export margins & FII flows).`);
  }
  macroNotes.push('Note: Official daily FII/DII cash provisional figures and RBI policy calendar are published EOD on NSE/RBI.');

  regimeScore = Math.max(0, Math.min(100, Math.round(regimeScore)));

  const regime: MarketRegime =
    regimeScore >= 75
      ? 'Strong Bullish'
      : regimeScore >= 60
      ? 'Moderately Bullish'
      : regimeScore >= 42
      ? 'Sideways'
      : regimeScore >= 26
      ? 'Moderately Bearish'
      : 'Strong Bearish';

  const regimeSummary =
    regime === 'Strong Bullish' || regime === 'Moderately Bullish'
      ? 'Favorable backdrop for long breakout and swing setups in outperforming sectors.'
      : regime === 'Sideways'
      ? 'Range-bound tape — prioritize stock-specific strength, tight risk/reward, and avoid chasing breakouts.'
      : 'Defensive posture advised — prioritize capital preservation, strict stop-losses, and reduce aggressive long exposure.';

  const missingMetrics: string[] = [
    'Daily FII/DII net cash flows (available EOD from NSE India)',
  ];
  if (indiaVix.price === null) missingMetrics.push('India VIX');

  const session = getNseSessionInfo();
  const env: MarketEnvironment = {
    session,
    regime,
    regimeScore,
    regimeSummary,
    nifty50,
    bankNifty,
    indiaVix,
    usdInr,
    brentCrude,
    breadth: {
      advances,
      declines,
      unchanged,
      ratio: breadthRatio,
      universeSampled: universeQuotes.size,
    },
    sectors,
    macroNotes,
    provenance: {
      source: 'Google Finance (NSE Indices & Macro) + Groww.in (NSE Breadth)',
      provider: marketDataAdapter.providerName,
      isDelayed: marketDataAdapter.isDelayed,
      delayNotice: marketDataAdapter.delayNotice,
      fetchedAt: new Date().toISOString(),
      marketTimestamp: nifty50.marketTime,
      missingMetrics,
      corporateActionNote: 'Index quotes sourced from Google Finance; equity breadth from Groww.in.',
    },
  };

  appCache.set(cacheKey, env, 120);
  return env;
}
