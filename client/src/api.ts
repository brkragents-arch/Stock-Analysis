import {
  BacktestResult,
  MarketEnvironment,
  ScannerResponse,
  StockAnalysisReport,
  TradingStrategy,
} from './types';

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

export const api = {
  getUniverse: () => fetchJson<{ count: number; stocks: StockSuggestion[] }>('/api/universe'),
  searchStocks: (q: string) =>
    fetchJson<{ results: StockSuggestion[] }>(`/api/search?q=${encodeURIComponent(q)}`),
  getMarketOverview: () => fetchJson<MarketEnvironment>('/api/market-overview'),
  analyzeStock: (symbol: string, strategy: TradingStrategy, capital = 100000, risk = 1) =>
    fetchJson<StockAnalysisReport>(
      `/api/analyze/${encodeURIComponent(symbol)}?strategy=${strategy}&capital=${capital}&risk=${risk}`
    ),
  compareStocks: (symbols: string[], strategy: TradingStrategy) =>
    fetchJson<{ strategy: TradingStrategy; count: number; reports: StockAnalysisReport[] }>(
      `/api/compare?symbols=${encodeURIComponent(symbols.join(','))}&strategy=${strategy}`
    ),
  runScanner: (strategy: TradingStrategy) =>
    fetchJson<ScannerResponse>(`/api/scanner?strategy=${strategy}`),
  runBacktest: (payload: {
    symbol: string;
    periodYears: number;
    initialCapital: number;
    riskPerTradePct: number;
    slippagePct: number;
    brokerageAndTaxesPct: number;
  }) =>
    fetchJson<BacktestResult>('/api/backtest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getNews: (symbol?: string) =>
    fetchJson<{ scope: string; sentiment: StockAnalysisReport['sentiment']; fetchedAt: string }>(
      symbol ? `/api/news?symbol=${encodeURIComponent(symbol)}` : '/api/news'
    ),
  getWatchlist: (strategy: TradingStrategy = 'swing') =>
    fetchJson<{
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
    }>(`/api/watchlist?strategy=${strategy}`),
  addWatchlist: (symbol: string) =>
    fetchJson('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol }),
    }),
  removeWatchlist: (symbol: string) =>
    fetchJson(`/api/watchlist/${encodeURIComponent(symbol)}`, { method: 'DELETE' }),
  getPortfolio: () =>
    fetchJson<{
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
    }>('/api/portfolio'),
  addHolding: (payload: { symbol: string; quantity: number; avgBuyPrice: number; buyDate?: string; notes?: string }) =>
    fetchJson('/api/portfolio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  removeHolding: (id: string) => fetchJson(`/api/portfolio/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getPortfolioAnalysis: (strategy: TradingStrategy = 'long_term') =>
    fetchJson<any>(`/api/portfolio/analysis?strategy=${strategy}`),
  getHistory: () =>
    fetchJson<{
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
    }>('/api/recommendations-history'),
  logRecommendation: (payload: {
    symbol: string;
    strategy: TradingStrategy;
    recommendation: string;
    aiScore: number;
    recordedPrice: number;
    stopLoss: number | null;
    target1: number | null;
  }) =>
    fetchJson('/api/recommendations-history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  removeHistory: (id: string) =>
    fetchJson(`/api/recommendations-history/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
