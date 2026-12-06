import Parser from 'rss-parser';
import { Candle, QuoteSnapshot } from '../types/market.js';
import { appCache } from '../utils/cache.js';

const rssParser = new Parser({ timeout: 8000 });

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json,text/html,*/*',
};

// Map internal index/macro symbols to Google Finance slugs
const GOOGLE_FINANCE_SLUGS: Record<string, string> = {
  '^NSEI': 'NIFTY_50:INDEXNSE',
  '^NSEBANK': 'NIFTY_BANK:INDEXNSE',
  '^INDIAVIX': 'INDIA_VIX:INDEXNSE',
  '^CNXIT': 'NIFTY_IT:INDEXNSE',
  '^CNXPHARMA': 'NIFTY_PHARMA:INDEXNSE',
  '^CNXAUTO': 'NIFTY_AUTO:INDEXNSE',
  '^CNXFMCG': 'NIFTY_FMCG:INDEXNSE',
  '^CNXENERGY': 'NIFTY_ENERGY:INDEXNSE',
  '^CNXINFRA': 'NIFTY_INFRA:INDEXNSE',
  '^CNXMETAL': 'NIFTY_METAL:INDEXNSE',
  '^CNXREALTY': 'NIFTY_REALTY:INDEXNSE',
  'INR=X': 'USD-INR',
  'BZ=F': 'BZW00:NYMEX',
};

export interface RawNewsArticle {
  title: string;
  link: string;
  publisher: string;
  publishedAt: string;
}

export interface RawFundamentals {
  source: 'Screener.in';
  marketCapCr: number | null;
  peRatio: number | null;
  bookValue: number | null;
  dividendYield: number | null;
  roce: number | null;
  roe: number | null;
  salesCagr3Y: number | null;
  salesGrowthTtm: number | null;
  profitCagr3Y: number | null;
  profitGrowthTtm: number | null;
  operatingMargin: number | null;
  debtToEquity: number | null;
  promoterHoldingPct: number | null;
  fiiHoldingPct: number | null;
  diiHoldingPct: number | null;
}

export interface SearchSuggestion {
  symbol: string;
  name: string;
  sector: string;
  marketCapCategory: string;
}

export interface MoneycontrolEnrichment {
  source: 'Moneycontrol.com';
  scId: string;
  price: number | null;
  sector: string | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  industryPe: number | null;
  peConsolidated: number | null;
  pbConsolidated: number | null;
  epsConsolidated: number | null;
  marketCapCr: number | null;
  deliveryVolumePct: number | null;
  avgDeliveryPct5D: number | null;
  avgDeliveryPct20D: number | null;
  avgVolume20D: number | null;
}

/**
 * Pluggable Market Data Adapter interface.
 * Default implementation uses Google Finance + Groww.in + Screener.in + Moneycontrol.com.
 * Implement this interface to connect Zerodha Kite, Upstox, or Angel One broker feeds.
 */
export interface MarketDataAdapter {
  readonly providerName: string;
  readonly isDelayed: boolean;
  readonly delayNotice: string;
  getQuote(symbolOrYahoo: string): Promise<QuoteSnapshot | null>;
  getBatchQuotes(symbols: string[]): Promise<Map<string, QuoteSnapshot>>;
  getHistoricalCandles(
    symbolOrYahoo: string,
    rangeDays: number,
    interval?: '1d' | '1wk' | '15m' | '5m' | '30m'
  ): Promise<Candle[]>;
  getFundamentals(symbolOrYahoo: string): Promise<RawFundamentals | null>;
  getMoneycontrolData(symbolOrYahoo: string): Promise<MoneycontrolEnrichment | null>;
  searchStocks(query: string): Promise<SearchSuggestion[]>;
  getNews(symbol: string, companyName: string): Promise<RawNewsArticle[]>;
  getMarketNews(): Promise<RawNewsArticle[]>;
}

function safeNum(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[,%₹\s]/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function round2(val: number | null): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  return Math.round(val * 100) / 100;
}

function toIsoTime(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val.toISOString();
  if (typeof val === 'number') {
    const ms = val > 1e12 ? val : val * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (typeof val === 'string') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function isIndexOrMacro(sym: string): boolean {
  return sym.startsWith('^') || sym.includes('=') || sym in GOOGLE_FINANCE_SLUGS;
}

function cleanNseSymbol(sym: string): string {
  return sym.replace(/\.NS$/i, '').toUpperCase();
}

function parseScreenerHtml(html: string): RawFundamentals {
  const topBlock = html.match(/id="top-ratios"[\s\S]*?<\/ul>/i)?.[0] || '';
  const ratioMap = new Map<string, number | null>();

  const liMatches = topBlock.matchAll(/<li[\s\S]*?<\/li>/gi);
  for (const liMatch of liMatches) {
    const li = liMatch[0];
    const nameMatch = li.match(/<span class="name">([\s\S]*?)<\/span>/i);
    const numMatches = [...li.matchAll(/<span class="number">([\s\S]*?)<\/span>/gi)];
    if (nameMatch && numMatches.length > 0) {
      const name = nameMatch[1].replace(/<[^>]+>/g, '').trim().toLowerCase();
      const val = safeNum(numMatches[0][1].replace(/<[^>]+>/g, ''));
      ratioMap.set(name, val);
    }
  }

  const extractGrowth = (sectionTitle: string, rowLabel: string): number | null => {
    const secRe = new RegExp(`${sectionTitle}[\\s\\S]*?<\\/table>`, 'i');
    const sec = html.match(secRe)?.[0];
    if (!sec) return null;
    const rowRe = new RegExp(`${rowLabel}:<\\/td>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`, 'i');
    const m = sec.match(rowRe);
    return m ? safeNum(m[1].replace(/<[^>]+>/g, '')) : null;
  };

  const extractLatestRowNumber = (rowName: string): number | null => {
    const re = new RegExp(`<td[^>]*>[^<]*${rowName}[^<]*<\\/td>([\\s\\S]*?)<\\/tr>`, 'i');
    const m = html.match(re);
    if (!m) return null;
    const tds = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)]
      .map((x) => safeNum(x[1].replace(/<[^>]+>/g, '')))
      .filter((n): n is number => n !== null);
    return tds.length > 0 ? tds[tds.length - 1] : null;
  };

  const borrowings = extractLatestRowNumber('Borrowings');
  const equityCapital = extractLatestRowNumber('Equity Capital');
  const reserves = extractLatestRowNumber('Reserves');
  let debtToEquity: number | null = null;
  if (borrowings !== null && equityCapital !== null && reserves !== null) {
    const netWorth = equityCapital + reserves;
    if (netWorth > 0) {
      debtToEquity = Math.round((borrowings / netWorth) * 100) / 100;
    }
  }

  return {
    source: 'Screener.in',
    marketCapCr: ratioMap.get('market cap') ?? null,
    peRatio: ratioMap.get('stock p/e') ?? null,
    bookValue: ratioMap.get('book value') ?? null,
    dividendYield: ratioMap.get('dividend yield') ?? null,
    roce: ratioMap.get('roce') ?? null,
    roe: ratioMap.get('roe') ?? null,
    salesCagr3Y: extractGrowth('Compounded Sales Growth', '3 Years'),
    salesGrowthTtm: extractGrowth('Compounded Sales Growth', 'TTM'),
    profitCagr3Y: extractGrowth('Compounded Profit Growth', '3 Years'),
    profitGrowthTtm: extractGrowth('Compounded Profit Growth', 'TTM'),
    operatingMargin: extractLatestRowNumber('OPM %'),
    debtToEquity,
    promoterHoldingPct: extractLatestRowNumber('Promoters'),
    fiiHoldingPct: extractLatestRowNumber('FIIs'),
    diiHoldingPct: extractLatestRowNumber('DIIs'),
  };
}

/**
 * Parses Google Finance SSR JSON payload (`AF_initDataCallback`) for live NSE equities & indices.
 * Format: ["SYMBOL","EXCHANGE"],"Company Name",0,"INR",[price,change,changePct,...],null,prevClose,...,[unixTs]
 */
function parseGoogleFinanceHtml(html: string, slug: string): {
  name: string | null;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  previousClose: number | null;
  marketTime: string | null;
  currency: string;
} | null {
  const [ticker, exchange] = slug.split(':');

  // Pattern 1: Structured SSR JSON array for equity / index
  if (ticker && exchange) {
    const escapedTicker = ticker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedEx = exchange.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(
      `\\["${escapedTicker}","${escapedEx}"\\],"([^"]+)",\\d+,"([A-Z]+|)",\\[([\\d.-]+),([\\d.-]+),([\\d.-]+)[^\\]]*\\],[^,]*,([\\d.-]+|null)`,
      'i'
    );
    const m = html.match(re);
    if (m) {
      const price = safeNum(m[3]);
      const change = safeNum(m[4]);
      const changePercent = safeNum(m[5]);
      const previousClose = safeNum(m[6]);
      // Extract nearest timestamp array `[17xxxxxxxx]`
      const slice = html.slice(m.index || 0, (m.index || 0) + 450);
      const tsMatch = slice.match(/\[(\d{10})\]/);
      return {
        name: m[1] || ticker,
        price: round2(price),
        change: round2(change),
        changePercent: round2(changePercent),
        previousClose: round2(previousClose),
        marketTime: tsMatch ? toIsoTime(Number(tsMatch[1])) : null,
        currency: m[2] || 'INR',
      };
    }
  }

  // Pattern 2: Currency pair (e.g. USD-INR -> ["USD","INR"]) or fallback
  if (slug.includes('-')) {
    const [base, quoteCur] = slug.split('-');
    const re = new RegExp(
      `\\["${base}","${quoteCur}"\\][^\\[]*\\[([\\d.-]+),([\\d.-]+),([\\d.-]+)`,
      'i'
    );
    const m = html.match(re);
    if (m) {
      const price = safeNum(m[1]);
      const change = safeNum(m[2]);
      const changePercent = safeNum(m[3]);
      return {
        name: `${base} / ${quoteCur}`,
        price: round2(price),
        change: round2(change),
        changePercent: round2(changePercent),
        previousClose: price !== null && change !== null ? round2(price - change) : null,
        marketTime: new Date().toISOString(),
        currency: quoteCur,
      };
    }
  }

  return null;
}

export class TriSourceIndianMarketAdapter implements MarketDataAdapter {
  readonly providerName = 'Google Finance + Groww.in + Screener.in + Moneycontrol.com';
  readonly isDelayed = false;
  readonly delayNotice =
    'Powered by Google Finance (Indices & Macro), Groww.in (NSE OHLCV & Charts), Screener.in (Fundamentals), and Moneycontrol.com (NSE Delivery %, Industry P/E & Market News).';

  private quoteTtl = Number(process.env.QUOTE_CACHE_TTL_SEC || 60);

  /**
   * Fetch live NSE equity quote from Groww.in
   */
  private async fetchGrowwQuote(nseSymbol: string): Promise<QuoteSnapshot | null> {
    try {
      const url = `https://groww.in/v1/api/stocks_data/v1/accord_points/exchange/NSE/segment/CASH/latest_prices_ohlc/${encodeURIComponent(
        nseSymbol
      )}`;
      const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(7000) });
      if (!res.ok) return null;
      const d: any = await res.json();
      const price = safeNum(d.ltp) ?? safeNum(d.close);
      if (price === null) return null;

      return {
        symbol: nseSymbol,
        yahooSymbol: `${nseSymbol}.NS`,
        name: nseSymbol,
        price: round2(price),
        previousClose: round2(safeNum(d.close)),
        open: round2(safeNum(d.open)),
        dayHigh: round2(safeNum(d.high)),
        dayLow: round2(safeNum(d.low)),
        change: round2(safeNum(d.dayChange)),
        changePercent: round2(safeNum(d.dayChangePerc)),
        volume: safeNum(d.volume),
        avgVolume3M: null,
        marketCap: null,
        fiftyTwoWeekHigh: round2(safeNum(d.yearHighPrice)),
        fiftyTwoWeekLow: round2(safeNum(d.yearLowPrice)),
        peRatio: null,
        pbRatio: null,
        eps: null,
        marketState: null,
        marketTime: toIsoTime(d.lastTradeTime ?? d.tsInMillis),
        currency: 'INR',
      };
    } catch {
      return null;
    }
  }

  /**
   * Fetch live quote from Google Finance (for NSE indices, macro, and equity fallback/cross-check)
   */
  private async fetchGoogleFinanceQuote(symbolOrYahoo: string): Promise<QuoteSnapshot | null> {
    try {
      const slug = GOOGLE_FINANCE_SLUGS[symbolOrYahoo] || `${cleanNseSymbol(symbolOrYahoo)}:NSE`;
      const url = `https://www.google.com/finance/quote/${encodeURIComponent(slug)}`;
      const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const html = await res.text();
      const parsed = parseGoogleFinanceHtml(html, slug);
      if (!parsed || parsed.price === null) return null;

      return {
        symbol: cleanNseSymbol(symbolOrYahoo),
        yahooSymbol: symbolOrYahoo,
        name: parsed.name || cleanNseSymbol(symbolOrYahoo),
        price: parsed.price,
        previousClose: parsed.previousClose,
        open: null,
        dayHigh: null,
        dayLow: null,
        change: parsed.change,
        changePercent: parsed.changePercent,
        volume: null,
        avgVolume3M: null,
        marketCap: null,
        fiftyTwoWeekHigh: null,
        fiftyTwoWeekLow: null,
        peRatio: null,
        pbRatio: null,
        eps: null,
        marketState: null,
        marketTime: parsed.marketTime,
        currency: parsed.currency,
      };
    } catch {
      return null;
    }
  }

  /**
   * Fetch historical OHLCV candles from Groww.in for NSE equities
   */
  private async fetchGrowwCandles(
    nseSymbol: string,
    rangeDays: number,
    interval: '1d' | '1wk' | '15m' | '5m' | '30m'
  ): Promise<Candle[]> {
    try {
      let url: string;
      if (interval === '5m' || interval === '15m' || interval === '30m') {
        const mins = interval === '5m' ? 5 : interval === '30m' ? 30 : 15;
        url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/${encodeURIComponent(
          nseSymbol
        )}/weekly?intervalInMinutes=${mins}`;
      } else {
        const rangeSlug = rangeDays <= 380 ? '1y' : rangeDays <= 1150 ? '3y' : '5y';
        url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/${encodeURIComponent(
          nseSymbol
        )}/${rangeSlug}?intervalInDays=1`;
      }

      const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(9000) });
      if (!res.ok) return [];
      const json: any = await res.json();
      const rawCandles: any[] = json?.candles || [];
      if (!Array.isArray(rawCandles) || rawCandles.length === 0) return [];

      return rawCandles
        .filter((c) => Array.isArray(c) && c.length >= 5 && typeof c[4] === 'number' && Number.isFinite(c[4]))
        .map((c) => ({
          date: new Date((c[0] > 1e12 ? c[0] : c[0] * 1000)).toISOString(),
          open: c[1],
          high: c[2],
          low: c[3],
          close: c[4],
          volume: typeof c[5] === 'number' && Number.isFinite(c[5]) ? c[5] : 0,
          adjClose: c[4],
        }));
    } catch {
      return [];
    }
  }

  /**
   * Fallback historical chart fetcher for Index benchmarks (^NSEI, ^CNXIT, etc.) where Groww Cash API does not serve index history
   */
  private async fetchIndexHistoryFallback(symbol: string, rangeDays: number): Promise<Candle[]> {
    try {
      const range = rangeDays <= 45 ? '3mo' : rangeDays <= 180 ? '6mo' : rangeDays <= 380 ? '1y' : rangeDays <= 750 ? '2y' : '5y';
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
      const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(8000) });
      if (!res.ok) return [];
      const json: any = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result?.timestamp || !result?.indicators?.quote?.[0]) return [];
      const ts: number[] = result.timestamp;
      const q = result.indicators.quote[0];
      const out: Candle[] = [];
      for (let i = 0; i < ts.length; i++) {
        if (typeof q.close?.[i] !== 'number' || !Number.isFinite(q.close[i])) continue;
        out.push({
          date: new Date(ts[i] * 1000).toISOString(),
          open: q.open?.[i] ?? q.close[i],
          high: q.high?.[i] ?? q.close[i],
          low: q.low?.[i] ?? q.close[i],
          close: q.close[i],
          volume: typeof q.volume?.[i] === 'number' ? q.volume[i] : 0,
          adjClose: q.close[i],
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  async getQuote(symbolOrYahoo: string): Promise<QuoteSnapshot | null> {
    const cacheKey = `quote:${symbolOrYahoo}`;
    const cached = appCache.get<QuoteSnapshot>(cacheKey);
    if (cached) return cached;

    let snapshot: QuoteSnapshot | null = null;

    if (isIndexOrMacro(symbolOrYahoo)) {
      // Indices & Macro: Primary = Google Finance
      snapshot = await this.fetchGoogleFinanceQuote(symbolOrYahoo);
      if (!snapshot) {
        // Fallback for Brent Crude / any unparsed index
        const hist = await this.fetchIndexHistoryFallback(symbolOrYahoo, 10);
        if (hist.length >= 2) {
          const last = hist[hist.length - 1];
          const prev = hist[hist.length - 2];
          const chg = round2(last.close - prev.close);
          const chgPct = prev.close > 0 && chg !== null ? round2((chg / prev.close) * 100) : null;
          snapshot = {
            symbol: symbolOrYahoo,
            yahooSymbol: symbolOrYahoo,
            name: symbolOrYahoo,
            price: round2(last.close),
            previousClose: round2(prev.close),
            open: round2(last.open),
            dayHigh: round2(last.high),
            dayLow: round2(last.low),
            change: chg,
            changePercent: chgPct,
            volume: last.volume,
            avgVolume3M: null,
            marketCap: null,
            fiftyTwoWeekHigh: null,
            fiftyTwoWeekLow: null,
            peRatio: null,
            pbRatio: null,
            eps: null,
            marketState: null,
            marketTime: last.date,
            currency: symbolOrYahoo === 'BZ=F' ? 'USD' : 'INR',
          };
        }
      }
    } else {
      // NSE Equities: Primary = Groww.in (full OHLCV + 52W high/low), Fallback = Google Finance -> Moneycontrol.com
      const nseSym = cleanNseSymbol(symbolOrYahoo);
      snapshot = await this.fetchGrowwQuote(nseSym);
      if (!snapshot) {
        snapshot = await this.fetchGoogleFinanceQuote(symbolOrYahoo);
      }
      if (!snapshot) {
        const mc = await this.getMoneycontrolData(nseSym);
        if (mc && mc.price !== null) {
          snapshot = {
            symbol: nseSym,
            yahooSymbol: `${nseSym}.NS`,
            name: nseSym,
            price: mc.price,
            previousClose: null,
            open: null,
            dayHigh: null,
            dayLow: null,
            change: null,
            changePercent: null,
            volume: null,
            avgVolume3M: mc.avgVolume20D,
            marketCap: mc.marketCapCr ? mc.marketCapCr * 1e7 : null,
            fiftyTwoWeekHigh: mc.fiftyTwoWeekHigh,
            fiftyTwoWeekLow: mc.fiftyTwoWeekLow,
            peRatio: mc.peConsolidated,
            pbRatio: mc.pbConsolidated,
            eps: mc.epsConsolidated,
            marketState: null,
            marketTime: new Date().toISOString(),
            currency: 'INR',
          };
        }
      }
    }

    if (snapshot) {
      appCache.set(cacheKey, snapshot, this.quoteTtl);
    }
    return snapshot;
  }

  async getBatchQuotes(symbols: string[]): Promise<Map<string, QuoteSnapshot>> {
    const result = new Map<string, QuoteSnapshot>();
    const missing: string[] = [];

    for (const sym of symbols) {
      const cached = appCache.get<QuoteSnapshot>(`quote:${sym}`);
      if (cached) result.set(sym, cached);
      else missing.push(sym);
    }

    const batchSize = 10;
    for (let i = 0; i < missing.length; i += batchSize) {
      const batch = missing.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (sym) => {
          const q = await this.getQuote(sym);
          if (q) result.set(sym, q);
        })
      );
    }
    return result;
  }

  async getHistoricalCandles(
    symbolOrYahoo: string,
    rangeDays: number,
    interval: '1d' | '1wk' | '15m' | '5m' | '30m' = '1d'
  ): Promise<Candle[]> {
    const cacheKey = `candles:${symbolOrYahoo}:${rangeDays}:${interval}`;
    const cached = appCache.get<Candle[]>(cacheKey);
    if (cached) return cached;

    let candles: Candle[] = [];
    if (isIndexOrMacro(symbolOrYahoo)) {
      candles = await this.fetchIndexHistoryFallback(symbolOrYahoo, rangeDays);
    } else {
      const nseSym = cleanNseSymbol(symbolOrYahoo);
      // Primary: Groww.in NSE charting service
      candles = await this.fetchGrowwCandles(nseSym, rangeDays, interval);
      // If multi-year daily backtest (e.g. 2-5Y) returned weekly bars from Groww 5y, supplement with full daily candles if < 260
      if (candles.length < 30 && interval === '1d') {
        candles = await this.fetchIndexHistoryFallback(`${nseSym}.NS`, rangeDays);
      }
    }

    const ttl = interval === '1d' || interval === '1wk' ? 300 : 60;
    if (candles.length > 0) {
      appCache.set(cacheKey, candles, ttl);
    }
    return candles;
  }

  async getFundamentals(symbolOrYahoo: string): Promise<RawFundamentals | null> {
    const cleanSymbol = cleanNseSymbol(symbolOrYahoo);
    const cacheKey = `fundamentals:${cleanSymbol}`;
    const cached = appCache.get<RawFundamentals>(cacheKey);
    if (cached) return cached;

    // Primary: Screener.in
    const urls = [
      `https://www.screener.in/company/${encodeURIComponent(cleanSymbol)}/consolidated/`,
      `https://www.screener.in/company/${encodeURIComponent(cleanSymbol)}/`,
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(9000) });
        if (!res.ok) continue;
        const html = await res.text();
        if (!html.includes('top-ratios')) continue;
        const parsed = parseScreenerHtml(html);
        if (parsed.marketCapCr === null && parsed.peRatio === null && url.includes('/consolidated/')) {
          continue;
        }
        appCache.set(cacheKey, parsed, 1800);
        return parsed;
      } catch {
        // try standalone
      }
    }
    return null;
  }

  async getMoneycontrolData(symbolOrYahoo: string): Promise<MoneycontrolEnrichment | null> {
    const cleanSym = cleanNseSymbol(symbolOrYahoo);
    const cacheKey = `mc_data:${cleanSym}`;
    const cached = appCache.get<MoneycontrolEnrichment>(cacheKey);
    if (cached) return cached;

    try {
      // 1. Resolve Moneycontrol sc_id (cached 24h)
      let scId = appCache.get<string>(`mc_scid:${cleanSym}`);
      if (!scId) {
        const sugUrl = `https://www.moneycontrol.com/mccode/common/autosuggestion_solr.php?classic=true&query=${encodeURIComponent(
          cleanSym
        )}&type=1&format=json`;
        const sugRes = await fetch(sugUrl, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(5000) });
        if (sugRes.ok) {
          const list: any[] = await sugRes.json();
          if (Array.isArray(list)) {
            // Prefer exact NSE symbol match inside pdt_dis_nm (e.g. "INE002A01018, RELIANCE, 500325")
            const exact =
              list.find((item) =>
                String(item?.pdt_dis_nm || '')
                  .toUpperCase()
                  .includes(`, ${cleanSym},`)
              ) || list[0];
            if (exact?.sc_id) {
              scId = String(exact.sc_id);
              appCache.set(`mc_scid:${cleanSym}`, scId, 86400);
            }
          }
        }
      }

      if (!scId) return null;

      // 2. Fetch live NSE equitycash feed from Moneycontrol Price API
      const priceUrl = `https://priceapi.moneycontrol.com/pricefeed/nse/equitycash/${encodeURIComponent(scId)}`;
      const priceRes = await fetch(priceUrl, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(6000) });
      if (!priceRes.ok) return null;
      const json: any = await priceRes.json();
      const d = json?.data;
      if (!d) return null;

      // Verify NSE symbol matches to avoid wrong-company collisions
      if (d.NSEID && String(d.NSEID).toUpperCase() !== cleanSym) {
        return null;
      }

      const vol = safeNum(d.VOL);
      const qtyDel = safeNum(d.QtyDeliverable);
      const latestDelPct =
        vol && vol > 0 && qtyDel && qtyDel > 0
          ? round2((qtyDel / vol) * 100)
          : round2(safeNum(d.AvgDelVolPer_3day) ?? safeNum(d.AvgDelVolPer_5day));

      const enrichment: MoneycontrolEnrichment = {
        source: 'Moneycontrol.com',
        scId,
        price: round2(safeNum(d.pricecurrent)),
        sector: (d.main_sector || d.SC_SUBSEC || null) ? String(d.main_sector || d.SC_SUBSEC).trim() : null,
        fiftyTwoWeekHigh: round2(safeNum(d['52H'])),
        fiftyTwoWeekLow: round2(safeNum(d['52L'])),
        industryPe: round2(safeNum(d.IND_PE)),
        peConsolidated: round2(safeNum(d.PECONS) ?? safeNum(d.PE)),
        pbConsolidated: round2(safeNum(d.PBCONS) ?? safeNum(d.PB)),
        epsConsolidated: round2(safeNum(d.CEPS)),
        marketCapCr: round2(safeNum(d.MKTCAP)),
        deliveryVolumePct: latestDelPct,
        avgDeliveryPct5D: round2(safeNum(d.AvgDelVolPer_5day)),
        avgDeliveryPct20D: round2(safeNum(d.AvgDelVolPer_20day)),
        avgVolume20D: safeNum(d.DVolAvg20),
      };

      appCache.set(cacheKey, enrichment, 300);
      return enrichment;
    } catch {
      return null;
    }
  }

  async searchStocks(query: string): Promise<SearchSuggestion[]> {
    const cacheKey = `search:${query.toLowerCase()}`;
    const cached = appCache.get<SearchSuggestion[]>(cacheKey);
    if (cached) return cached;

    const results: SearchSuggestion[] = [];
    const seen = new Set<string>();

    // 1. Primary: Screener.in Company Search API
    try {
      const url = `https://www.screener.in/api/company/search/?q=${encodeURIComponent(query)}`;
      const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const list: any[] = await res.json();
        if (Array.isArray(list)) {
          for (const item of list) {
            const m = String(item?.url || '').match(/\/company\/([^/]+)\//i);
            const sym = m ? m[1].trim().toUpperCase() : '';
            // Skip numeric BSE-only scrip codes so only valid NSE tickers appear
            if (!sym || /^\d+$/.test(sym) || seen.has(sym)) continue;
            seen.add(sym);
            results.push({
              symbol: sym,
              name: String(item.name || sym).trim(),
              sector: 'NSE Equity',
              marketCapCategory: 'Screener.in',
            });
          }
        }
      }
    } catch {
      // fallback to Groww below
    }

    // 2. Supplement with Moneycontrol.com Autosuggestion API
    try {
      const mcUrl = `https://www.moneycontrol.com/mccode/common/autosuggestion_solr.php?classic=true&query=${encodeURIComponent(
        query
      )}&type=1&format=json`;
      const mcRes = await fetch(mcUrl, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(5000) });
      if (mcRes.ok) {
        const mcList: any[] = await mcRes.json();
        if (Array.isArray(mcList)) {
          for (const item of mcList) {
            const disp = String(item?.pdt_dis_nm || '');
            // Format: "Company Name&nbsp;<span>INE..., SYMBOL, 500325</span>"
            const parts = disp.match(/<span>[^,]+,\s*([A-Z0-9&-]+)\s*,/i);
            const sym = parts ? parts[1].trim().toUpperCase() : '';
            if (!sym || /^\d+$/.test(sym) || seen.has(sym)) continue;
            seen.add(sym);
            results.push({
              symbol: sym,
              name: String(item.stock_name || item.name || sym).trim(),
              sector: 'NSE Equity',
              marketCapCategory: 'Moneycontrol',
            });
          }
        }
      }
    } catch {
      // non-fatal
    }

    // 3. Fallback / supplement: Groww.in NSE Stock Search API
    if (results.length < 5) {
      try {
        const url = `https://groww.in/v1/api/search/v1/entity?q=${encodeURIComponent(
          query
        )}&page=0&size=8&entity_type=stocks`;
        const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const json: any = await res.json();
          for (const item of json?.content || []) {
            const sym = String(item?.nse_scrip_code || '').trim().toUpperCase();
            if (!sym || seen.has(sym)) continue;
            seen.add(sym);
            results.push({
              symbol: sym,
              name: item.title || item.company_short_name || sym,
              sector: item.fo_enabled ? 'NSE F&O' : 'NSE Equity',
              marketCapCategory: 'Groww NSE',
            });
          }
        }
      } catch {
        // non-fatal
      }
    }

    const sliced = results.slice(0, 12);
    if (sliced.length > 0) {
      appCache.set(cacheKey, sliced, 120);
    }
    return sliced;
  }

  async getNews(symbol: string, companyName: string): Promise<RawNewsArticle[]> {
    const cacheKey = `news:${symbol}`;
    const cached = appCache.get<RawNewsArticle[]>(cacheKey);
    if (cached) return cached;

    const articles: RawNewsArticle[] = [];
    try {
      const query = encodeURIComponent(`${companyName} OR ${symbol} NSE stock India`);
      const feedUrl = `https://news.google.com/rss/search?q=${query}&hl=en-IN&gl=IN&ceid=IN:en`;
      const feed = await rssParser.parseURL(feedUrl);
      for (const item of (feed.items || []).slice(0, 10)) {
        if (!item.title) continue;
        articles.push({
          title: item.title,
          link: item.link || '',
          publisher: item.creator || (item as any).source?._ || 'Google News India',
          publishedAt: toIsoTime(item.pubDate || item.isoDate) || new Date().toISOString(),
        });
      }
    } catch {
      // non-fatal
    }

    const seen = new Set<string>();
    const unique = articles
      .filter((a) => {
        const key = a.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 10);

    appCache.set(cacheKey, unique, 300);
    return unique;
  }

  async getMarketNews(): Promise<RawNewsArticle[]> {
    const cacheKey = 'news:nse_market_general';
    const cached = appCache.get<RawNewsArticle[]>(cacheKey);
    if (cached) return cached;

    const feeds = [
      {
        name: 'Moneycontrol Market Reports',
        url: 'https://www.moneycontrol.com/rss/marketreports.xml',
      },
      {
        name: 'Moneycontrol Buzzing Stocks',
        url: 'https://www.moneycontrol.com/rss/buzzingstocks.xml',
      },
      {
        name: 'Economic Times Markets',
        url: 'https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms',
      },
      {
        name: 'Google News NSE Market',
        url: 'https://news.google.com/rss/search?q=NIFTY+OR+NSE+India+stock+market+SEBI+RBI&hl=en-IN&gl=IN&ceid=IN:en',
      },
    ];

    const articles: RawNewsArticle[] = [];
    await Promise.all(
      feeds.map(async (f) => {
        try {
          const parsed = await rssParser.parseURL(f.url);
          for (const item of (parsed.items || []).slice(0, 10)) {
            if (!item.title) continue;
            articles.push({
              title: item.title,
              link: item.link || '',
              publisher: f.name,
              publishedAt: toIsoTime(item.pubDate || item.isoDate) || new Date().toISOString(),
            });
          }
        } catch {
          // non-fatal
        }
      })
    );

    const seen = new Set<string>();
    const unique = articles
      .filter((a) => {
        const key = a.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 20);

    appCache.set(cacheKey, unique, 300);
    return unique;
  }
}

export function createMarketDataAdapter(): MarketDataAdapter {
  const provider = (process.env.MARKET_DATA_PROVIDER || 'tri_source').toLowerCase();
  if (provider !== 'tri_source' && provider !== 'yahoo') {
    console.warn(
      `[MarketDataAdapter] Provider "${provider}" selected, but broker credentials are not configured. Using Google Finance + Groww.in + Screener.in.`
    );
  }
  return new TriSourceIndianMarketAdapter();
}

export const marketDataAdapter = createMarketDataAdapter();
