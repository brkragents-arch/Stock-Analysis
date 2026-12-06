import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marketDataAdapter } from '../adapters/marketDataAdapter.js';
import { NSE_UNIVERSE } from '../data/nseUniverse.js';
import { analyzeStock } from '../engines/decisionEngine.js';
import { getMarketEnvironment } from '../engines/marketEnvironmentEngine.js';
import { runStockScanner } from '../engines/scannerEngine.js';
import { computeSentimentAnalysis } from '../engines/sentimentEngine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../../client/public/static-api');
const STOCKS_DIR = path.join(OUT_DIR, 'stocks');

function writeJson(filePath: string, data: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data), 'utf-8');
}

async function main() {
  console.log('[Static API Generator] Starting NSE data snapshot (Google Finance + Groww.in + Screener.in + Moneycontrol.com)...');
  fs.mkdirSync(STOCKS_DIR, { recursive: true });

  // 1. Universe
  writeJson(path.join(OUT_DIR, 'universe.json'), {
    count: NSE_UNIVERSE.length,
    stocks: NSE_UNIVERSE.map((s) => ({
      symbol: s.symbol,
      name: s.name,
      sector: s.sector,
      marketCapCategory: s.marketCapCategory,
    })),
  });

  // 2. Market Overview
  console.log('[Static API Generator] Fetching Market Environment...');
  const marketEnv = await getMarketEnvironment();
  writeJson(path.join(OUT_DIR, 'market-overview.json'), marketEnv);

  // 3. Market News
  console.log('[Static API Generator] Fetching NSE Market News...');
  const rawMarketNews = await marketDataAdapter.getMarketNews();
  writeJson(path.join(OUT_DIR, 'news.json'), {
    scope: 'NSE Market',
    sentiment: computeSentimentAnalysis(rawMarketNews),
    fetchedAt: new Date().toISOString(),
  });

  // 4. Analyze all 40 NSE Universe stocks (saves full reports including all 3 strategies!)
  console.log(`[Static API Generator] Analyzing ${NSE_UNIVERSE.length} NSE stocks...`);
  const batchSize = 5;
  let successCount = 0;
  for (let i = 0; i < NSE_UNIVERSE.length; i += batchSize) {
    const batch = NSE_UNIVERSE.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (item) => {
        try {
          const report = await analyzeStock(item.symbol, { strategy: 'swing', capital: 100000, riskPercent: 1 });
          writeJson(path.join(STOCKS_DIR, `${item.symbol}.json`), report);
          successCount++;
        } catch (err: any) {
          console.warn(`[Static API Generator] Skipped ${item.symbol}: ${err?.message || err}`);
        }
      })
    );
  }
  console.log(`[Static API Generator] Saved ${successCount}/${NSE_UNIVERSE.length} stock reports.`);

  // 5. Scanners (hits warm in-memory cache from step 4 -> instant!)
  for (const strat of ['swing', 'long_term', 'intraday'] as const) {
    console.log(`[Static API Generator] Building ${strat} scanner...`);
    const scanner = await runStockScanner(strat);
    writeJson(path.join(OUT_DIR, `scanner-${strat}.json`), scanner);
  }

  console.log('[Static API Generator] Done! Snapshot written to client/public/static-api/');
}

main().catch((err) => {
  console.error('[Static API Generator] Fatal error:', err);
  process.exit(1);
});
