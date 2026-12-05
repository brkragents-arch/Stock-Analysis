export type TradingStrategy = 'intraday' | 'swing' | 'long_term';

export type RecommendationType =
  | 'STRONG BUY'
  | 'BUY'
  | 'HOLD / WAIT'
  | 'SELL / REDUCE'
  | 'STRONG SELL'
  | 'NO TRADE';

export type MarketRegime =
  | 'Strong Bullish'
  | 'Moderately Bullish'
  | 'Sideways'
  | 'Moderately Bearish'
  | 'Strong Bearish';

export type RiskCategory = 'Low' | 'Moderate' | 'High' | 'Very High';
export type MarketCapCategory = 'Large Cap' | 'Mid Cap' | 'Small Cap';

export interface DataProvenance {
  source: string;
  provider: string;
  isDelayed: boolean;
  delayNotice: string;
  fetchedAt: string;
  marketTimestamp: string | null;
  missingMetrics: string[];
  corporateActionNote: string;
}

export interface IndexSnapshot {
  symbol: string;
  name: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  sma20: number | null;
  sma50: number | null;
  trend: 'Bullish' | 'Bearish' | 'Neutral' | 'Unavailable';
  marketTime: string | null;
}

export interface SectorPerformance {
  sector: string;
  indexSymbol: string;
  price: number | null;
  changePercent1D: number | null;
  changePercent1M: number | null;
  relativeStrengthVsNifty: number | null;
  trend: 'Outperforming' | 'Inline' | 'Underperforming' | 'Unavailable';
}

export interface NseSessionInfo {
  status: 'OPEN' | 'PRE_OPEN' | 'AFTER_HOURS' | 'WEEKEND';
  isMarketOpen: boolean;
  label: string;
  analysisModeNote: string;
  istTime: string;
}

export interface MarketEnvironment {
  session?: NseSessionInfo;
  regime: MarketRegime;
  regimeScore: number;
  regimeSummary: string;
  nifty50: IndexSnapshot;
  bankNifty: IndexSnapshot;
  indiaVix: IndexSnapshot;
  usdInr: IndexSnapshot;
  brentCrude: IndexSnapshot;
  breadth: {
    advances: number;
    declines: number;
    unchanged: number;
    ratio: number | null;
    universeSampled: number;
  };
  sectors: SectorPerformance[];
  macroNotes: string[];
  provenance: DataProvenance;
}

export interface StockAnalysisReport {
  session?: NseSessionInfo;
  meta: {
    symbol: string;
    yahooSymbol: string;
    name: string;
    sector: string;
    indexMembership: string[];
    marketCapCategory: MarketCapCategory;
    isFnO: boolean;
  };
  quote: {
    symbol: string;
    name: string;
    price: number | null;
    previousClose: number | null;
    open: number | null;
    dayHigh: number | null;
    dayLow: number | null;
    change: number | null;
    changePercent: number | null;
    volume: number | null;
    avgVolume3M: number | null;
    marketCap: number | null;
    fiftyTwoWeekHigh: number | null;
    fiftyTwoWeekLow: number | null;
    peRatio: number | null;
    pbRatio: number | null;
    eps: number | null;
    marketState: string | null;
    marketTime: string | null;
  };
  marketEnvironmentRegime: MarketRegime;
  technical: {
    trend: {
      sma20: number | null;
      sma50: number | null;
      sma100: number | null;
      sma200: number | null;
      ema9: number | null;
      ema20: number | null;
      ema50: number | null;
      ema200: number | null;
      supertrend: { value: number | null; direction: string };
      adx: { adx: number | null; plusDI: number | null; minusDI: number | null; trendStrength: string };
      structure: string;
      overallTrend: string;
    };
    momentum: {
      rsi14: number | null;
      rsiSignal: string;
      macd: { macdLine: number | null; signalLine: number | null; histogram: number | null; crossover: string };
      stochastic: { k: number | null; d: number | null };
      roc12: number | null;
    };
    volume: {
      vwap: number | null;
      obv: number | null;
      obvTrend: string;
      relativeVolume: number | null;
      deliveryVolumePct: number | null;
      deliveryVolumeNote: string;
      adLineTrend: string;
      volumeTrendLabel: string;
    };
    priceAction: {
      support1: number | null;
      support2: number | null;
      resistance1: number | null;
      resistance2: number | null;
      breakoutStatus: string;
      candlestickPatterns: string[];
      gapAnalysis: { type: string; percent: number };
      fibonacci: {
        swingHigh: number | null;
        swingLow: number | null;
        fib382: number | null;
        fib500: number | null;
        fib618: number | null;
      };
      atr14: number | null;
      atrPercent: number | null;
    };
    bullishSignals: string[];
    bearishSignals: string[];
    neutralSignals: string[];
    score: number;
    chartSeries: Array<{
      date: string;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
      ema20: number | null;
      ema50: number | null;
      sma200: number | null;
      vwap: number | null;
      rsi14: number | null;
      macd: number | null;
      macdSignal: number | null;
    }>;
  };
  fundamental: {
    classification: string;
    revenueGrowthYoY: number | null;
    revenueCagr3Y: number | null;
    netProfitGrowthYoY: number | null;
    epsGrowth: number | null;
    peRatio: number | null;
    sectorAveragePe: number | null;
    pbRatio: number | null;
    pegRatio: number | null;
    roe: number | null;
    roce: number | null;
    ebitdaMargin: number | null;
    operatingMargin: number | null;
    debtToEquity: number | null;
    freeCashFlow: number | null;
    operatingCashFlow: number | null;
    interestCoverage: number | null;
    promoterHoldingPct: number | null;
    institutionalHoldingPct: number | null;
    promoterPledgePct: number | null;
    quarterlyRevenueGrowth: number | null;
    quarterlyEarningsGrowth: number | null;
    dividendYield: number | null;
    marketCapCr: number | null;
    fundamentalScore: number;
    valuationScore: number;
    strengths: string[];
    concerns: string[];
    missingFields: string[];
  };
  sentiment: {
    score: number;
    label: string;
    bullishCount: number;
    bearishCount: number;
    neutralCount: number;
    articles: NewsItem[];
    summary: string;
  };
  activeStrategy: StrategyEvaluation;
  strategies: Record<TradingStrategy, StrategyEvaluation>;
  provenance: DataProvenance;
}

export interface StrategyEvaluation {
  strategy: TradingStrategy;
  timeframeLabel: string;
  holdingPeriod: string;
  recommendation: RecommendationType;
  aiScore: number;
  confidenceScore: number;
  scoreBreakdown: {
    technical: number;
    fundamental: number;
    valuation: number;
    sentiment: number;
    risk: number;
  };
  sellContext: string | null;
  riskPlan: {
    capital: number;
    riskPercent: number;
    maxMonetaryRisk: number;
    direction: 'LONG' | 'SHORT' | 'NONE';
    entryPrice: number | null;
    entryRange: string;
    stopLoss: number | null;
    target1: number | null;
    target2: number | null;
    riskPerShare: number | null;
    rewardToTarget1: number | null;
    riskRewardRatio: number | null;
    atr14: number | null;
    atrPercent: number | null;
    suggestedQuantity: number;
    maxCapitalExposure: number;
    estimatedCharges: number;
    riskCategory: RiskCategory;
    riskScore: number;
    isAttractiveRR: boolean;
    notes: string[];
  };
  conclusion: {
    summary: string;
    bullishFactors: string[];
    bearishFactors: string[];
    majorRisks: string[];
    bestEntryConditions: string[];
    exitConditions: string[];
    invalidationConditions: string[];
  };
}

export interface NewsItem {
  title: string;
  link: string;
  publisher: string;
  publishedAt: string;
  sentiment: 'Bullish' | 'Bearish' | 'Neutral';
  sentimentScore: number;
  category: string;
  isSpeculative: boolean;
}

export interface ScannerEntry {
  symbol: string;
  name: string;
  sector: string;
  marketCapCategory: MarketCapCategory;
  price: number;
  changePercent: number;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  aiScore: number;
  recommendation: RecommendationType;
  confidenceScore: number;
  riskCategory: RiskCategory;
  rsi14: number | null;
  peRatio: number | null;
  roe: number | null;
  relativeVolume: number | null;
  breakoutStatus: string;
  fundamentalClass: string;
  riskRewardRatio: number | null;
  entryRange: string;
  stopLoss: number | null;
  target1: number | null;
  strategy: TradingStrategy;
  holdingPeriod: string;
  reason: string;
}

export interface ScannerResponse {
  generatedAt: string;
  universeCount: number;
  analyzedCount: number;
  strategy: TradingStrategy;
  categories: {
    topBuy: { criteria: string; items: ScannerEntry[] };
    topSell: { criteria: string; items: ScannerEntry[] };
    breakout: { criteria: string; items: ScannerEntry[] };
    momentum: { criteria: string; items: ScannerEntry[] };
    fundamentallyStrong: { criteria: string; items: ScannerEntry[] };
    undervalued: { criteria: string; items: ScannerEntry[] };
    nearKeyLevels: { criteria: string; items: ScannerEntry[] };
  };
  allStocks: ScannerEntry[];
  provenance: DataProvenance;
}

export interface BacktestResult {
  symbol: string;
  periodYears: number;
  initialCapital: number;
  finalCapital: number;
  totalReturnPct: number;
  niftyBenchmarkReturnPct: number | null;
  alphaVsNiftyPct: number | null;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  avgProfitPerTrade: number;
  avgLossPerTrade: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  sharpeRatio: number | null;
  assumptions: {
    slippagePct: number;
    brokerageAndTaxesPct: number;
    riskPerTradePct: number;
    executionModel: string;
    biasDisclaimer: string;
  };
  equityCurve: Array<{
    date: string;
    strategyEquity: number;
    niftyNormalized: number | null;
  }>;
  trades: Array<{
    entryDate: string;
    exitDate: string;
    entryPrice: number;
    exitPrice: number;
    quantity: number;
    grossPnl: number;
    costs: number;
    netPnl: number;
    returnPct: number;
    exitReason: string;
  }>;
  provenance: DataProvenance;
}
