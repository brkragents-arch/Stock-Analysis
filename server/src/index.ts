import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { marketDataAdapter } from './adapters/marketDataAdapter.js';
import { findUniverseStock, NSE_UNIVERSE } from './data/nseUniverse.js';
import { runBacktest } from './engines/backtestEngine.js';
import { analyzeStock } from './engines/decisionEngine.js';
import { getMarketEnvironment } from './engines/marketEnvironmentEngine.js';
import { runStockScanner } from './engines/scannerEngine.js';
import { computeSentimentAnalysis } from './engines/sentimentEngine.js';
import { localStore } from './storage/localStore.js';
import { TradingStrategy } from './types/market.js';

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json());

function parseStrategy(val: unknown): TradingStrategy {
  if (val === 'intraday' || val === 'swing' || val === 'long_term') return val;
  return 'swing';
}

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    provider: marketDataAdapter.providerName,
    isDelayed: marketDataAdapter.isDelayed,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/universe', (_req, res) => {
  res.json({
    count: NSE_UNIVERSE.length,
    stocks: NSE_UNIVERSE,
  });
});

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.json({
      results: NSE_UNIVERSE.slice(0, 10).map((s) => ({
        symbol: s.symbol,
        name: s.name,
        sector: s.sector,
        marketCapCategory: s.marketCapCategory,
      })),
    });
    return;
  }

  const lower = q.toLowerCase();
  const localMatches = NSE_UNIVERSE.filter(
    (s) =>
      s.symbol.toLowerCase().includes(lower) ||
      s.name.toLowerCase().includes(lower) ||
      s.sector.toLowerCase().includes(lower)
  ).map((s) => ({
    symbol: s.symbol,
    name: s.name,
    sector: s.sector,
    marketCapCategory: s.marketCapCategory,
  }));

  // Query Groww.in live NSE stock search for any NSE stock outside the core 40 universe
  const remoteMatches = await marketDataAdapter.searchStocks(q);

  // Deduplicate keeping local curated matches first
  const seen = new Set<string>();
  const combined = [...localMatches, ...remoteMatches]
    .filter((item) => {
      if (seen.has(item.symbol)) return false;
      seen.add(item.symbol);
      return true;
    })
    .slice(0, 12);

  res.json({ results: combined });
});

app.get('/api/market-overview', async (_req, res) => {
  try {
    const env = await getMarketEnvironment();
    res.json(env);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch market environment' });
  }
});

app.get('/api/analyze/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol;
    const strategy = parseStrategy(req.query.strategy);
    const capital = Number(req.query.capital) || 100000;
    const riskPercent = Number(req.query.risk) || 1.0;

    const report = await analyzeStock(symbol, { strategy, capital, riskPercent });
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to analyze stock' });
  }
});

app.get('/api/compare', async (req, res) => {
  try {
    const raw = String(req.query.symbols || 'RELIANCE,TCS,HDFCBANK');
    const symbols = raw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 5);
    const strategy = parseStrategy(req.query.strategy);

    const reports = await Promise.all(
      symbols.map((sym) => analyzeStock(sym, { strategy, capital: 100000, riskPercent: 1 }))
    );
    res.json({ strategy, count: reports.length, reports });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to compare stocks' });
  }
});

app.get('/api/scanner', async (req, res) => {
  try {
    const strategy = parseStrategy(req.query.strategy);
    const data = await runStockScanner(strategy);
    res.json(data);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to run NSE scanner' });
  }
});

app.post('/api/backtest', async (req, res) => {
  try {
    const { symbol, periodYears, initialCapital, riskPerTradePct, slippagePct, brokerageAndTaxesPct } = req.body || {};
    if (!symbol || typeof symbol !== 'string') {
      res.status(400).json({ error: 'NSE symbol is required' });
      return;
    }
    const result = await runBacktest({
      symbol,
      periodYears: Number(periodYears) || 2,
      initialCapital: Number(initialCapital) || 100000,
      riskPerTradePct: Number(riskPerTradePct) || 1.0,
      slippagePct: slippagePct !== undefined ? Number(slippagePct) : 0.1,
      brokerageAndTaxesPct: brokerageAndTaxesPct !== undefined ? Number(brokerageAndTaxesPct) : 0.15,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Backtest failed' });
  }
});

app.get('/api/news', async (req, res) => {
  try {
    const symbol = typeof req.query.symbol === 'string' && req.query.symbol.trim() ? req.query.symbol.trim() : null;
    if (symbol) {
      const meta = findUniverseStock(symbol);
      const raw = await marketDataAdapter.getNews(meta.symbol, meta.name);
      res.json({
        scope: meta.symbol,
        sentiment: computeSentimentAnalysis(raw),
        fetchedAt: new Date().toISOString(),
      });
    } else {
      const raw = await marketDataAdapter.getMarketNews();
      res.json({
        scope: 'NSE Market',
        sentiment: computeSentimentAnalysis(raw),
        fetchedAt: new Date().toISOString(),
      });
    }
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load news' });
  }
});

// Watchlist endpoints
app.get('/api/watchlist', async (req, res) => {
  try {
    const strategy = parseStrategy(req.query.strategy || 'swing');
    const symbols = localStore.getWatchlist();

    const settled = await Promise.allSettled(
      symbols.map((sym) => analyzeStock(sym, { strategy, capital: 100000, riskPercent: 1 }))
    );

    const items = symbols.map((sym, idx) => {
      const meta = findUniverseStock(sym);
      const outcome = settled[idx];
      if (outcome.status === 'fulfilled' && outcome.value) {
        const rep = outcome.value;
        const evalStrat = rep.strategies[strategy] || rep.activeStrategy;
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
          aiScore: evalStrat.aiScore,
          recommendation: evalStrat.recommendation,
          riskCategory: evalStrat.riskPlan.riskCategory,
          stopLoss: evalStrat.riskPlan.stopLoss,
          target1: evalStrat.riskPlan.target1,
          marketTime: rep.quote.marketTime,
        };
      }
      return {
        symbol: sym,
        name: meta.name,
        sector: meta.sector,
        marketCapCategory: meta.marketCapCategory,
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

    res.json({ strategy, items, fetchedAt: new Date().toISOString() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch watchlist' });
  }
});

app.post('/api/watchlist', (req, res) => {
  const symbol = String(req.body?.symbol || '').trim();
  if (!symbol) {
    res.status(400).json({ error: 'Symbol is required' });
    return;
  }
  const list = localStore.addToWatchlist(symbol);
  res.json({ watchlist: list });
});

app.delete('/api/watchlist/:symbol', (req, res) => {
  const list = localStore.removeFromWatchlist(req.params.symbol);
  res.json({ watchlist: list });
});

// Portfolio endpoints
app.get('/api/portfolio', async (_req, res) => {
  try {
    const holdings = localStore.getPortfolio();
    const uniqueSymbols = Array.from(new Set(holdings.map((h) => h.symbol)));
    const [quotesMap, mcEntries] = await Promise.all([
      marketDataAdapter.getBatchQuotes(uniqueSymbols.map((s) => `${s}.NS`)),
      Promise.all(uniqueSymbols.map(async (s) => [s, await marketDataAdapter.getMoneycontrolData(s)] as const)),
    ]);
    const mcMap = new Map(mcEntries);

    let totalInvested = 0;
    let totalCurrentValue = 0;

    const enriched = holdings.map((h) => {
      const q = quotesMap.get(`${h.symbol}.NS`);
      const mc = mcMap.get(h.symbol);
      const meta = findUniverseStock(h.symbol);

      const sector = meta.sector !== 'Other' ? meta.sector : mc?.sector || 'Other';
      const mcapCr = mc?.marketCapCr ?? null;
      const marketCapCategory =
        meta.indexMembership.length > 0
          ? meta.marketCapCategory
          : mcapCr !== null
          ? mcapCr >= 20000
            ? 'Large Cap'
            : mcapCr >= 5000
            ? 'Mid Cap'
            : 'Small Cap'
          : meta.marketCapCategory;

      const currentPrice = q?.price ?? mc?.price ?? null;
      const invested = h.quantity * h.avgBuyPrice;
      const currentValue = currentPrice !== null ? h.quantity * currentPrice : null;
      const pnl = currentValue !== null ? currentValue - invested : null;
      const pnlPct = pnl !== null && invested > 0 ? (pnl / invested) * 100 : null;

      totalInvested += invested;
      totalCurrentValue += currentValue ?? invested;

      return {
        ...h,
        name: q?.name || meta.name,
        sector,
        marketCapCategory,
        currentPrice,
        invested: Math.round(invested * 100) / 100,
        currentValue: currentValue !== null ? Math.round(currentValue * 100) / 100 : null,
        pnl: pnl !== null ? Math.round(pnl * 100) / 100 : null,
        pnlPct: pnlPct !== null ? Math.round(pnlPct * 100) / 100 : null,
      };
    });

    const totalPnl = totalCurrentValue - totalInvested;
    const totalPnlPct = totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0;

    res.json({
      holdings: enriched,
      summary: {
        totalInvested: Math.round(totalInvested * 100) / 100,
        totalCurrentValue: Math.round(totalCurrentValue * 100) / 100,
        totalPnl: Math.round(totalPnl * 100) / 100,
        totalPnlPct: Math.round(totalPnlPct * 100) / 100,
      },
      fetchedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch portfolio' });
  }
});

app.post('/api/portfolio', (req, res) => {
  const { symbol, quantity, avgBuyPrice, buyDate, notes } = req.body || {};
  if (!symbol || !(Number(quantity) > 0) || !(Number(avgBuyPrice) > 0)) {
    res.status(400).json({ error: 'Valid symbol, quantity > 0, and avgBuyPrice > 0 are required' });
    return;
  }
  const holdings = localStore.addHolding({
    symbol: String(symbol),
    quantity: Number(quantity),
    avgBuyPrice: Number(avgBuyPrice),
    buyDate: buyDate ? String(buyDate) : undefined,
    notes: notes ? String(notes) : undefined,
  });
  res.json({ holdings });
});

app.delete('/api/portfolio/:id', (req, res) => {
  const holdings = localStore.removeHolding(req.params.id);
  res.json({ holdings });
});

app.get('/api/portfolio/analysis', async (req, res) => {
  try {
    const strategy = parseStrategy(req.query.strategy || 'long_term');
    const holdings = localStore.getPortfolio();

    if (holdings.length === 0) {
      res.json({
        empty: true,
        strategy,
        message: 'Add at least one NSE stock to your portfolio to run AI Portfolio Analysis.',
        generatedAt: new Date().toISOString(),
      });
      return;
    }

    // Deduplicate symbols for analysis calls
    const uniqueSymbols = Array.from(new Set(holdings.map((h) => h.symbol)));
    const reportsArr = await Promise.all(
      uniqueSymbols.map((sym) => analyzeStock(sym, { strategy, capital: 100000, riskPercent: 1 }))
    );
    const reportMap = new Map(reportsArr.map((r) => [r.meta.symbol, r]));

    const nowMs = Date.now();
    let totalInvested = 0;
    let totalCurrentValue = 0;

    const analyzedHoldings = holdings.map((h) => {
      const rep = reportMap.get(h.symbol);
      const evalStrat = rep ? rep.strategies[strategy] || rep.activeStrategy : null;
      const currentPrice = rep?.quote.price ?? null;
      const invested = h.quantity * h.avgBuyPrice;
      const currentValue = currentPrice !== null ? h.quantity * currentPrice : invested;
      const pnl = currentPrice !== null ? currentValue - invested : 0;
      const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;

      totalInvested += invested;
      totalCurrentValue += currentValue;

      const refDateStr = h.buyDate || h.addedAt.slice(0, 10);
      const buyMs = new Date(`${refDateStr}T00:00:00`).getTime();
      const holdingDays = Number.isFinite(buyMs) ? Math.max(0, Math.floor((nowMs - buyMs) / (1000 * 60 * 60 * 24))) : 0;
      const taxBucket = holdingDays >= 365 ? 'LTCG (≥1Y)' : 'STCG (<1Y)';

      const rec = evalStrat?.recommendation ?? 'NO TRADE';
      let actionAdvice = 'Monitor position with trailing stop-loss.';
      if (rec === 'STRONG SELL' || rec === 'SELL / REDUCE') {
        actionAdvice = 'Bearish AI signal — consider trimming/exiting or tightening stop-loss.';
      } else if (rec === 'STRONG BUY' || rec === 'BUY') {
        actionAdvice =
          pnlPct < -5
            ? 'Constructive AI setup — potential averaging opportunity if fundamentals hold.'
            : 'Constructive trend — hold and trail stop-loss to protect gains.';
      } else if (rec === 'HOLD / WAIT') {
        actionAdvice = 'Neutral setup — hold existing position; avoid adding fresh capital until breakout.';
      }

      return {
        id: h.id,
        symbol: h.symbol,
        name: rep?.meta.name || h.symbol,
        sector: rep?.meta.sector || 'Other',
        marketCapCategory: rep?.meta.marketCapCategory || 'Mid Cap',
        quantity: h.quantity,
        avgBuyPrice: h.avgBuyPrice,
        buyDate: refDateStr,
        holdingDays,
        taxBucket,
        currentPrice,
        invested: Math.round(invested * 100) / 100,
        currentValue: Math.round(currentValue * 100) / 100,
        pnl: Math.round(pnl * 100) / 100,
        pnlPct: Math.round(pnlPct * 100) / 100,
        weightPct: 0, // filled below
        aiScore: evalStrat?.aiScore ?? 50,
        recommendation: rec,
        riskCategory: evalStrat?.riskPlan.riskCategory ?? 'Moderate',
        fundamentalClass: rep?.fundamental.classification ?? 'Insufficient data',
        stopLoss: evalStrat?.riskPlan.stopLoss ?? null,
        target1: evalStrat?.riskPlan.target1 ?? null,
        scoreBreakdown: evalStrat?.scoreBreakdown ?? {
          technical: 50,
          fundamental: 50,
          valuation: 50,
          sentiment: 50,
          risk: 50,
        },
        actionAdvice,
      };
    });

    // Compute weights, weighted scores, sector & market-cap allocations
    const sectorMap = new Map<string, number>();
    const capMap = new Map<string, number>();
    let weightedAi = 0;
    let weightedTech = 0;
    let weightedFund = 0;
    let weightedVal = 0;
    let weightedRisk = 0;
    let hhi = 0; // Herfindahl-Hirschman Index for concentration

    for (const item of analyzedHoldings) {
      const weight = totalCurrentValue > 0 ? item.currentValue / totalCurrentValue : 0;
      item.weightPct = Math.round(weight * 10000) / 100;
      weightedAi += weight * item.aiScore;
      weightedTech += weight * item.scoreBreakdown.technical;
      weightedFund += weight * item.scoreBreakdown.fundamental;
      weightedVal += weight * item.scoreBreakdown.valuation;
      weightedRisk += weight * item.scoreBreakdown.risk;
      hhi += weight * weight;

      sectorMap.set(item.sector, (sectorMap.get(item.sector) || 0) + item.currentValue);
      capMap.set(item.marketCapCategory, (capMap.get(item.marketCapCategory) || 0) + item.currentValue);
    }

    const sectorAllocation = Array.from(sectorMap.entries())
      .map(([sector, value]) => ({
        sector,
        value: Math.round(value * 100) / 100,
        weightPct: totalCurrentValue > 0 ? Math.round((value / totalCurrentValue) * 10000) / 100 : 0,
      }))
      .sort((a, b) => b.weightPct - a.weightPct);

    const marketCapAllocation = Array.from(capMap.entries())
      .map(([category, value]) => ({
        category,
        value: Math.round(value * 100) / 100,
        weightPct: totalCurrentValue > 0 ? Math.round((value / totalCurrentValue) * 10000) / 100 : 0,
      }))
      .sort((a, b) => b.weightPct - a.weightPct);

    const topHolding = [...analyzedHoldings].sort((a, b) => b.weightPct - a.weightPct)[0];
    const topSector = sectorAllocation[0];
    const bestPerformer = [...analyzedHoldings].sort((a, b) => b.pnlPct - a.pnlPct)[0];
    const worstPerformer = [...analyzedHoldings].sort((a, b) => a.pnlPct - b.pnlPct)[0];

    const warnings: string[] = [];
    const insights: string[] = [];

    if (analyzedHoldings.length < 4) {
      warnings.push(
        `Low diversification (${analyzedHoldings.length} holding${analyzedHoldings.length > 1 ? 's' : ''}) — consider spreading capital across 6–12 uncorrelated NSE stocks.`
      );
    }
    if (topHolding && topHolding.weightPct > 25) {
      warnings.push(
        `Single-stock concentration: ${topHolding.symbol} is ${topHolding.weightPct}% of your portfolio (guideline ≤ 25%).`
      );
    }
    if (topSector && topSector.weightPct > 35) {
      warnings.push(
        `Sector concentration: ${topSector.sector} accounts for ${topSector.weightPct}% of portfolio value (guideline ≤ 35%).`
      );
    }

    const sellAlerts = analyzedHoldings.filter(
      (h) => h.recommendation === 'SELL / REDUCE' || h.recommendation === 'STRONG SELL'
    );
    if (sellAlerts.length > 0) {
      warnings.push(
        `Bearish AI signals detected on ${sellAlerts.map((s) => s.symbol).join(', ')} — review exit/stop-loss discipline.`
      );
    }

    const buyCount = analyzedHoldings.filter(
      (h) => h.recommendation === 'BUY' || h.recommendation === 'STRONG BUY'
    ).length;
    const holdCount = analyzedHoldings.filter((h) => h.recommendation === 'HOLD / WAIT').length;
    const ltcgCount = analyzedHoldings.filter((h) => h.holdingDays >= 365).length;

    if (buyCount > 0) {
      insights.push(`${buyCount} of ${analyzedHoldings.length} holdings currently carry constructive BUY / STRONG BUY AI scores.`);
    }
    if (bestPerformer) {
      insights.push(`Top performer: ${bestPerformer.symbol} (${bestPerformer.pnlPct >= 0 ? '+' : ''}${bestPerformer.pnlPct}%).`);
    }
    if (worstPerformer && worstPerformer.symbol !== bestPerformer?.symbol) {
      insights.push(`Lagging position: ${worstPerformer.symbol} (${worstPerformer.pnlPct >= 0 ? '+' : ''}${worstPerformer.pnlPct}%).`);
    }
    insights.push(
      `Tax horizon split: ${ltcgCount} LTCG (≥1 yr) vs ${analyzedHoldings.length - ltcgCount} STCG (<1 yr) holdings based on Buy Date.`
    );

    const diversificationGrade =
      hhi <= 0.18 && analyzedHoldings.length >= 5
        ? 'Well Diversified'
        : hhi <= 0.35 && analyzedHoldings.length >= 3
        ? 'Moderately Diversified'
        : 'High Concentration Risk';

    const healthScore = Math.round(weightedAi);
    const totalPnl = totalCurrentValue - totalInvested;
    const totalPnlPct = totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0;

    res.json({
      empty: false,
      strategy,
      generatedAt: new Date().toISOString(),
      summary: {
        totalInvested: Math.round(totalInvested * 100) / 100,
        totalCurrentValue: Math.round(totalCurrentValue * 100) / 100,
        totalPnl: Math.round(totalPnl * 100) / 100,
        totalPnlPct: Math.round(totalPnlPct * 100) / 100,
        healthScore,
        diversificationGrade,
        signalCounts: { buy: buyCount, hold: holdCount, sell: sellAlerts.length },
        weightedBreakdown: {
          technical: Math.round(weightedTech),
          fundamental: Math.round(weightedFund),
          valuation: Math.round(weightedVal),
          risk: Math.round(weightedRisk),
        },
      },
      sectorAllocation,
      marketCapAllocation,
      warnings,
      insights,
      holdings: analyzedHoldings.sort((a, b) => b.weightPct - a.weightPct),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to run portfolio analysis' });
  }
});

// Historical Recommendation Performance tracking
app.get('/api/recommendations-history', async (_req, res) => {
  try {
    const records = localStore.getRecommendationHistory();
    const quotesMap = await marketDataAdapter.getBatchQuotes(records.map((r) => `${r.symbol}.NS`));

    const enriched = records.map((r) => {
      const currentPrice = quotesMap.get(`${r.symbol}.NS`)?.price ?? null;
      const returnPct =
        currentPrice !== null && r.recordedPrice > 0
          ? Math.round(((currentPrice - r.recordedPrice) / r.recordedPrice) * 10000) / 100
          : null;
      return { ...r, currentPrice, returnPct };
    });

    res.json({ records: enriched, fetchedAt: new Date().toISOString() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch recommendation history' });
  }
});

app.post('/api/recommendations-history', (req, res) => {
  const { symbol, strategy, recommendation, aiScore, recordedPrice, stopLoss, target1 } = req.body || {};
  if (!symbol || !recommendation || !(Number(recordedPrice) > 0)) {
    res.status(400).json({ error: 'symbol, recommendation, and recordedPrice are required' });
    return;
  }
  const records = localStore.logRecommendation({
    symbol: String(symbol).toUpperCase(),
    strategy: parseStrategy(strategy),
    recommendation,
    aiScore: Number(aiScore) || 0,
    recordedPrice: Number(recordedPrice),
    stopLoss: stopLoss !== null && stopLoss !== undefined ? Number(stopLoss) : null,
    target1: target1 !== null && target1 !== undefined ? Number(target1) : null,
  });
  res.json({ records });
});

app.delete('/api/recommendations-history/:id', (req, res) => {
  const records = localStore.removeRecommendation(req.params.id);
  res.json({ records });
});

// Serve built React frontend in production (unified single-service deploy)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`[NSE Pulse AI Server] Listening on http://localhost:${PORT}`);
  console.log(`[Market Data Provider] ${marketDataAdapter.providerName}`);
});
