import { marketDataAdapter } from '../adapters/marketDataAdapter.js';
import { NSE_UNIVERSE, SECTOR_MEDIAN_PE } from '../data/nseUniverse.js';
import { ScannerEntry, ScannerResponse, TradingStrategy } from '../types/market.js';
import { appCache } from '../utils/cache.js';
import { analyzeStock } from './decisionEngine.js';

function deduplicate(items: ScannerEntry[]): ScannerEntry[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.symbol)) return false;
    seen.add(item.symbol);
    return true;
  });
}

export async function runStockScanner(strategy: TradingStrategy = 'swing'): Promise<ScannerResponse> {
  const cacheKey = `scanner:${strategy}:v1`;
  const cached = appCache.get<ScannerResponse>(cacheKey);
  if (cached) return cached;

  // Batch-warm quotes first so individual analyses hit quote cache fast
  await marketDataAdapter.getBatchQuotes(NSE_UNIVERSE.map((s) => s.yahooSymbol));

  // Analyze in controlled concurrency batches of 6 to be gentle on public Yahoo endpoints
  const results: ScannerEntry[] = [];
  const batchSize = 6;

  for (let i = 0; i < NSE_UNIVERSE.length; i += batchSize) {
    const batch = NSE_UNIVERSE.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      batch.map(async (item) => {
        const report = await analyzeStock(item.symbol, { strategy, capital: 100000, riskPercent: 1 });
        if (report.quote.price === null) return null;

        const evalRes = report.activeStrategy;
        const entry: ScannerEntry = {
          symbol: report.meta.symbol,
          name: report.meta.name,
          sector: report.meta.sector,
          marketCapCategory: report.meta.marketCapCategory,
          price: report.quote.price,
          changePercent: report.quote.changePercent ?? 0,
          fiftyTwoWeekHigh: report.quote.fiftyTwoWeekHigh,
          fiftyTwoWeekLow: report.quote.fiftyTwoWeekLow,
          aiScore: evalRes.aiScore,
          recommendation: evalRes.recommendation,
          confidenceScore: evalRes.confidenceScore,
          riskCategory: evalRes.riskPlan.riskCategory,
          rsi14: report.technical.momentum.rsi14,
          peRatio: report.fundamental.peRatio,
          roe: report.fundamental.roe,
          relativeVolume: report.technical.volume.relativeVolume,
          breakoutStatus: report.technical.priceAction.breakoutStatus,
          fundamentalClass: report.fundamental.classification,
          riskRewardRatio: evalRes.riskPlan.riskRewardRatio,
          entryRange: evalRes.riskPlan.entryRange,
          stopLoss: evalRes.riskPlan.stopLoss,
          target1: evalRes.riskPlan.target1,
          strategy,
          holdingPeriod: evalRes.holdingPeriod,
          reason: evalRes.conclusion.summary,
        };
        return entry;
      })
    );

    for (const s of settled) {
      if (s.status === 'fulfilled' && s.value) {
        results.push(s.value);
      }
    }
  }

  // Strictly apply screening criteria — never pad lists if fewer stocks qualify!
  const topBuy = deduplicate(
    results
      .filter((r) => r.recommendation === 'STRONG BUY' || r.recommendation === 'BUY')
      .sort((a, b) => b.aiScore - a.aiScore)
  ).slice(0, 10);

  const topSell = deduplicate(
    results
      .filter((r) => r.recommendation === 'SELL / REDUCE' || r.recommendation === 'STRONG SELL')
      .sort((a, b) => a.aiScore - b.aiScore)
  ).slice(0, 10);

  const breakout = deduplicate(
    results
      .filter(
        (r) =>
          r.breakoutStatus === 'Bullish Breakout' ||
          (r.breakoutStatus === 'Near Resistance' && (r.relativeVolume ?? 0) >= 1.2)
      )
      .sort((a, b) => (b.relativeVolume ?? 0) - (a.relativeVolume ?? 0))
  ).slice(0, 10);

  const momentum = deduplicate(
    results
      .filter((r) => r.rsi14 !== null && r.rsi14 >= 58 && r.rsi14 <= 78 && r.aiScore >= 58)
      .sort((a, b) => (b.rsi14 ?? 0) - (a.rsi14 ?? 0))
  ).slice(0, 10);

  const fundamentallyStrong = deduplicate(
    results
      .filter((r) => r.fundamentalClass === 'Strong fundamentals')
      .sort((a, b) => (b.roe ?? 0) - (a.roe ?? 0))
  ).slice(0, 10);

  const undervalued = deduplicate(
    results
      .filter((r) => {
        const med = SECTOR_MEDIAN_PE[r.sector] ?? 25;
        return r.peRatio !== null && r.peRatio > 0 && r.peRatio <= med * 0.85 && r.fundamentalClass !== 'Weak fundamentals';
      })
      .sort((a, b) => (a.peRatio ?? 999) - (b.peRatio ?? 999))
  ).slice(0, 10);

  const nearKeyLevels = deduplicate(
    results
      .filter((r) => r.breakoutStatus === 'Near Support' || r.breakoutStatus === 'Near Resistance')
      .sort((a, b) => b.aiScore - a.aiScore)
  ).slice(0, 10);

  const response: ScannerResponse = {
    generatedAt: new Date().toISOString(),
    universeCount: NSE_UNIVERSE.length,
    analyzedCount: results.length,
    strategy,
    categories: {
      topBuy: {
        criteria: 'AI Score ≥ 65 (BUY / STRONG BUY) ranked by weighted AI score',
        items: topBuy,
      },
      topSell: {
        criteria: 'AI Score ≤ 44 (SELL / REDUCE / STRONG SELL) ranked lowest score first',
        items: topSell,
      },
      breakout: {
        criteria: '20-day resistance breakout OR near resistance with Relative Volume ≥ 1.2x',
        items: breakout,
      },
      momentum: {
        criteria: 'RSI(14) between 58–78 with AI Score ≥ 58',
        items: momentum,
      },
      fundamentallyStrong: {
        criteria: 'Classified "Strong fundamentals" (Score ≥ 74) ranked by ROE',
        items: fundamentallyStrong,
      },
      undervalued: {
        criteria: 'Positive P/E ≤ 85% of Sector Median P/E and not Weak fundamentals',
        items: undervalued,
      },
      nearKeyLevels: {
        criteria: 'Within 2% of 20-day swing support or resistance',
        items: nearKeyLevels,
      },
    },
    allStocks: results.sort((a, b) => b.aiScore - a.aiScore),
    provenance: {
      source: 'Google Finance + Groww.in (NSE) + Screener.in + RSS News',
      provider: marketDataAdapter.providerName,
      isDelayed: marketDataAdapter.isDelayed,
      delayNotice: marketDataAdapter.delayNotice,
      fetchedAt: new Date().toISOString(),
      marketTimestamp: new Date().toISOString(),
      missingMetrics: ['Delivery Volume %', 'Promoter Pledge %'],
      corporateActionNote: 'Only liquid NSE equities from NIFTY 50 / Next 50 / Midcap / Smallcap universe included.',
    },
  };

  const ttl = Number(process.env.SCANNER_CACHE_TTL_SEC || 300);
  appCache.set(cacheKey, response, ttl);
  return response;
}
