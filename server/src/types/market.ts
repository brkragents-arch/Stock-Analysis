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

export type FundamentalClass =
  | 'Strong fundamentals'
  | 'Improving fundamentals'
  | 'Average fundamentals'
  | 'Weak fundamentals'
  | 'Insufficient data';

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

export interface Candle {
  date: string; // ISO string
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  adjClose?: number;
}

export interface StockUniverseItem {
  symbol: string; // e.g., RELIANCE
  yahooSymbol: string; // e.g., RELIANCE.NS
  name: string;
  sector: string;
  indexMembership: ('NIFTY 50' | 'NIFTY NEXT 50' | 'NIFTY MIDCAP 100' | 'NIFTY SMALLCAP 100')[];
  marketCapCategory: MarketCapCategory;
  isFnO: boolean; // Eligible for F&O shorting; cash-only stocks cannot be carried short overnight
}

export interface QuoteSnapshot {
  symbol: string;
  yahooSymbol: string;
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
  currency: string;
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
  session: NseSessionInfo;
  regime: MarketRegime;
  regimeScore: number; // 0-100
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

export interface TechnicalAnalysis {
  trend: {
    sma20: number | null;
    sma50: number | null;
    sma100: number | null;
    sma200: number | null;
    ema9: number | null;
    ema20: number | null;
    ema50: number | null;
    ema200: number | null;
    supertrend: { value: number | null; direction: 'Bullish' | 'Bearish' | 'Unavailable' };
    adx: { adx: number | null; plusDI: number | null; minusDI: number | null; trendStrength: string };
    structure: 'Higher Highs / Higher Lows' | 'Lower Highs / Lower Lows' | 'Consolidation / Mixed' | 'Insufficient data';
    overallTrend: 'Strong Uptrend' | 'Uptrend' | 'Sideways' | 'Downtrend' | 'Strong Downtrend' | 'Unavailable';
  };
  momentum: {
    rsi14: number | null;
    rsiSignal: 'Overbought' | 'Bullish' | 'Neutral' | 'Bearish' | 'Oversold' | 'Unavailable';
    macd: {
      macdLine: number | null;
      signalLine: number | null;
      histogram: number | null;
      crossover: 'Bullish Crossover' | 'Bearish Crossover' | 'Bullish' | 'Bearish' | 'Unavailable';
    };
    stochastic: { k: number | null; d: number | null };
    roc12: number | null;
  };
  volume: {
    vwap: number | null;
    obv: number | null;
    obvTrend: 'Rising' | 'Falling' | 'Flat' | 'Unavailable';
    relativeVolume: number | null;
    deliveryVolumePct: number | null; // Null when unavailable from public feed
    deliveryVolumeNote: string;
    adLineTrend: 'Accumulation' | 'Distribution' | 'Neutral' | 'Unavailable';
    volumeTrendLabel: string;
  };
  priceAction: {
    support1: number | null;
    support2: number | null;
    resistance1: number | null;
    resistance2: number | null;
    breakoutStatus: 'Bullish Breakout' | 'Bearish Breakdown' | 'Near Resistance' | 'Near Support' | 'Range Bound' | 'Unavailable';
    candlestickPatterns: string[];
    gapAnalysis: { type: 'Gap Up' | 'Gap Down' | 'No Gap'; percent: number };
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
  score: number; // 0-100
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
}

export interface FundamentalAnalysis {
  classification: FundamentalClass;
  revenueGrowthYoY: number | null; // %
  revenueCagr3Y: number | null; // %
  netProfitGrowthYoY: number | null; // %
  epsGrowth: number | null; // %
  peRatio: number | null;
  sectorAveragePe: number | null;
  pbRatio: number | null;
  pegRatio: number | null;
  roe: number | null; // %
  roce: number | null; // %
  ebitdaMargin: number | null; // %
  operatingMargin: number | null; // %
  debtToEquity: number | null;
  freeCashFlow: number | null; // INR
  operatingCashFlow: number | null; // INR
  interestCoverage: number | null;
  promoterHoldingPct: number | null; // Insider % proxy from Yahoo
  institutionalHoldingPct: number | null;
  promoterPledgePct: number | null; // Explicitly null if unavailable
  quarterlyRevenueGrowth: number | null;
  quarterlyEarningsGrowth: number | null;
  dividendYield: number | null;
  marketCapCr: number | null;
  fundamentalScore: number; // 0-100
  valuationScore: number; // 0-100
  strengths: string[];
  concerns: string[];
  missingFields: string[];
}

export interface NewsItem {
  title: string;
  link: string;
  publisher: string;
  publishedAt: string;
  sentiment: 'Bullish' | 'Bearish' | 'Neutral';
  sentimentScore: number; // -1 to +1
  category:
    | 'Quarterly Results'
    | 'Order / Expansion'
    | 'M&A / Corporate Action'
    | 'Regulatory / Governance'
    | 'Brokerage / Institutional'
    | 'General Market';
  isSpeculative: boolean;
}

export interface SentimentAnalysis {
  score: number; // 0-100
  label: 'Bullish' | 'Moderately Bullish' | 'Neutral' | 'Moderately Bearish' | 'Bearish' | 'Insufficient data';
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  articles: NewsItem[];
  summary: string;
}

export interface RiskManagementPlan {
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
  estimatedCharges: number; // Brokerage + STT + Exchange + GST estimate
  riskCategory: RiskCategory;
  riskScore: number; // 0-100 (higher = safer / better risk-adjusted)
  isAttractiveRR: boolean;
  notes: string[];
}

export interface StrategyEvaluation {
  strategy: TradingStrategy;
  timeframeLabel: string;
  holdingPeriod: string;
  recommendation: RecommendationType;
  aiScore: number;
  confidenceScore: number;
  scoreBreakdown: {
    technical: number; // weighted 30%
    fundamental: number; // weighted 25%
    valuation: number; // weighted 15%
    sentiment: number; // weighted 15%
    risk: number; // weighted 15%
  };
  sellContext: string | null; // Distinguishes exit holding vs short selling
  riskPlan: RiskManagementPlan;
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

export interface StockAnalysisReport {
  session: NseSessionInfo;
  meta: StockUniverseItem;
  quote: QuoteSnapshot;
  marketEnvironmentRegime: MarketRegime;
  technical: TechnicalAnalysis;
  fundamental: FundamentalAnalysis;
  sentiment: SentimentAnalysis;
  activeStrategy: StrategyEvaluation;
  strategies: Record<TradingStrategy, StrategyEvaluation>;
  provenance: DataProvenance;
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
  fundamentalClass: FundamentalClass;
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

export interface BacktestTrade {
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  grossPnl: number;
  costs: number;
  netPnl: number;
  returnPct: number;
  exitReason: 'Target Hit' | 'Stop-Loss Hit' | 'Signal Exit' | 'End of Period';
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
  trades: BacktestTrade[];
  provenance: DataProvenance;
}

export interface PortfolioHolding {
  id: string;
  symbol: string;
  quantity: number;
  avgBuyPrice: number;
  buyDate: string; // YYYY-MM-DD purchase date
  addedAt: string;
  notes?: string;
}

export interface HistoricalRecommendationRecord {
  id: string;
  symbol: string;
  strategy: TradingStrategy;
  recommendation: RecommendationType;
  aiScore: number;
  recordedPrice: number;
  stopLoss: number | null;
  target1: number | null;
  recordedAt: string;
}
