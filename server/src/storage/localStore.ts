import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HistoricalRecommendationRecord, PortfolioHolding } from '../types/market.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

export interface LocalStoreData {
  watchlist: string[];
  portfolio: PortfolioHolding[];
  recommendationHistory: HistoricalRecommendationRecord[];
}

const DEFAULT_STORE: LocalStoreData = {
  watchlist: ['RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'LT', 'SUNPHARMA'],
  portfolio: [],
  recommendationHistory: [],
};

function ensureStore(): LocalStoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      fs.writeFileSync(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2), 'utf-8');
      return { ...DEFAULT_STORE };
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return {
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [...DEFAULT_STORE.watchlist],
      portfolio: Array.isArray(parsed.portfolio) ? parsed.portfolio : [],
      recommendationHistory: Array.isArray(parsed.recommendationHistory) ? parsed.recommendationHistory : [],
    };
  } catch {
    return { ...DEFAULT_STORE };
  }
}

function saveStore(data: LocalStoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

export const localStore = {
  getWatchlist(): string[] {
    return ensureStore().watchlist;
  },
  addToWatchlist(symbol: string): string[] {
    const clean = symbol.trim().toUpperCase().replace(/\.NS$/i, '');
    const store = ensureStore();
    if (clean && !store.watchlist.includes(clean)) {
      store.watchlist.unshift(clean);
      saveStore(store);
    }
    return store.watchlist;
  },
  removeFromWatchlist(symbol: string): string[] {
    const clean = symbol.trim().toUpperCase().replace(/\.NS$/i, '');
    const store = ensureStore();
    store.watchlist = store.watchlist.filter((s) => s !== clean);
    saveStore(store);
    return store.watchlist;
  },

  getPortfolio(): PortfolioHolding[] {
    return ensureStore().portfolio;
  },
  addHolding(holding: Omit<PortfolioHolding, 'id' | 'addedAt' | 'buyDate'> & { buyDate?: string }): PortfolioHolding[] {
    const store = ensureStore();
    const today = new Date().toISOString().slice(0, 10);
    const record: PortfolioHolding = {
      id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      symbol: holding.symbol.trim().toUpperCase().replace(/\.NS$/i, ''),
      quantity: holding.quantity,
      avgBuyPrice: holding.avgBuyPrice,
      buyDate: holding.buyDate && /^\d{4}-\d{2}-\d{2}$/.test(holding.buyDate) ? holding.buyDate : today,
      notes: holding.notes,
      addedAt: new Date().toISOString(),
    };
    store.portfolio.unshift(record);
    saveStore(store);
    return store.portfolio;
  },
  removeHolding(id: string): PortfolioHolding[] {
    const store = ensureStore();
    store.portfolio = store.portfolio.filter((h) => h.id !== id);
    saveStore(store);
    return store.portfolio;
  },

  getRecommendationHistory(): HistoricalRecommendationRecord[] {
    return ensureStore().recommendationHistory;
  },
  logRecommendation(
    rec: Omit<HistoricalRecommendationRecord, 'id' | 'recordedAt'>
  ): HistoricalRecommendationRecord[] {
    const store = ensureStore();
    const record: HistoricalRecommendationRecord = {
      ...rec,
      id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      recordedAt: new Date().toISOString(),
    };
    store.recommendationHistory.unshift(record);
    store.recommendationHistory = store.recommendationHistory.slice(0, 200);
    saveStore(store);
    return store.recommendationHistory;
  },
  removeRecommendation(id: string): HistoricalRecommendationRecord[] {
    const store = ensureStore();
    store.recommendationHistory = store.recommendationHistory.filter((r) => r.id !== id);
    saveStore(store);
    return store.recommendationHistory;
  },
};
