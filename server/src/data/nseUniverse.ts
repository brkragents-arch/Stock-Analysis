import { StockUniverseItem } from '../types/market.js';

export const MACRO_INDICES = {
  nifty50: { symbol: '^NSEI', name: 'NIFTY 50' },
  bankNifty: { symbol: '^NSEBANK', name: 'BANK NIFTY' },
  indiaVix: { symbol: '^INDIAVIX', name: 'India VIX' },
  usdInr: { symbol: 'INR=X', name: 'USD / INR' },
  brentCrude: { symbol: 'BZ=F', name: 'Brent Crude (USD)' },
};

export const SECTORAL_INDICES: Array<{ sector: string; symbol: string }> = [
  { sector: 'Banking', symbol: '^NSEBANK' },
  { sector: 'IT', symbol: '^CNXIT' },
  { sector: 'Pharma', symbol: '^CNXPHARMA' },
  { sector: 'Auto', symbol: '^CNXAUTO' },
  { sector: 'FMCG', symbol: '^CNXFMCG' },
  { sector: 'Energy', symbol: '^CNXENERGY' },
  { sector: 'Infrastructure', symbol: '^CNXINFRA' },
  { sector: 'Metals', symbol: '^CNXMETAL' },
  { sector: 'Realty', symbol: '^CNXREALTY' },
];

// Reference Indian sector median P/E benchmarks (used for relative valuation context)
export const SECTOR_MEDIAN_PE: Record<string, number> = {
  Banking: 16.5,
  'Financial Services': 21.0,
  IT: 28.0,
  Pharma: 32.0,
  Auto: 24.0,
  FMCG: 46.0,
  Energy: 15.0,
  Infrastructure: 26.0,
  Metals: 16.0,
  Realty: 38.0,
  Telecom: 35.0,
  Consumer: 48.0,
  Chemicals: 30.0,
  'Capital Goods': 36.0,
  Healthcare: 36.0,
};

// Liquid, high-quality NSE universe spanning NIFTY 50, NIFTY NEXT 50, Midcap 100 & Smallcap 100
// Users can also analyze ANY arbitrary NSE ticker (SYMBOL.NS) on demand!
export const NSE_UNIVERSE: StockUniverseItem[] = [
  // NIFTY 50 Core Leaders
  { symbol: 'RELIANCE', yahooSymbol: 'RELIANCE.NS', name: 'Reliance Industries Ltd', sector: 'Energy', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'TCS', yahooSymbol: 'TCS.NS', name: 'Tata Consultancy Services Ltd', sector: 'IT', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'HDFCBANK', yahooSymbol: 'HDFCBANK.NS', name: 'HDFC Bank Ltd', sector: 'Banking', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'ICICIBANK', yahooSymbol: 'ICICIBANK.NS', name: 'ICICI Bank Ltd', sector: 'Banking', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'INFY', yahooSymbol: 'INFY.NS', name: 'Infosys Ltd', sector: 'IT', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'SBIN', yahooSymbol: 'SBIN.NS', name: 'State Bank of India', sector: 'Banking', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'BHARTIARTL', yahooSymbol: 'BHARTIARTL.NS', name: 'Bharti Airtel Ltd', sector: 'Telecom', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'ITC', yahooSymbol: 'ITC.NS', name: 'ITC Ltd', sector: 'FMCG', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'LT', yahooSymbol: 'LT.NS', name: 'Larsen & Toubro Ltd', sector: 'Infrastructure', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'HINDUNILVR', yahooSymbol: 'HINDUNILVR.NS', name: 'Hindustan Unilever Ltd', sector: 'FMCG', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'AXISBANK', yahooSymbol: 'AXISBANK.NS', name: 'Axis Bank Ltd', sector: 'Banking', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'KOTAKBANK', yahooSymbol: 'KOTAKBANK.NS', name: 'Kotak Mahindra Bank Ltd', sector: 'Banking', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'BAJFINANCE', yahooSymbol: 'BAJFINANCE.NS', name: 'Bajaj Finance Ltd', sector: 'Financial Services', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'MARUTI', yahooSymbol: 'MARUTI.NS', name: 'Maruti Suzuki India Ltd', sector: 'Auto', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'M&M', yahooSymbol: 'M&M.NS', name: 'Mahindra & Mahindra Ltd', sector: 'Auto', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'TATAMOTORS', yahooSymbol: 'TATAMOTORS.NS', name: 'Tata Motors Ltd', sector: 'Auto', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'SUNPHARMA', yahooSymbol: 'SUNPHARMA.NS', name: 'Sun Pharmaceutical Industries Ltd', sector: 'Pharma', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'DRREDDY', yahooSymbol: 'DRREDDY.NS', name: 'Dr. Reddy\'s Laboratories Ltd', sector: 'Pharma', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'CIPLA', yahooSymbol: 'CIPLA.NS', name: 'Cipla Ltd', sector: 'Pharma', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'HCLTECH', yahooSymbol: 'HCLTECH.NS', name: 'HCL Technologies Ltd', sector: 'IT', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'WIPRO', yahooSymbol: 'WIPRO.NS', name: 'Wipro Ltd', sector: 'IT', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'TATASTEEL', yahooSymbol: 'TATASTEEL.NS', name: 'Tata Steel Ltd', sector: 'Metals', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'HINDALCO', yahooSymbol: 'HINDALCO.NS', name: 'Hindalco Industries Ltd', sector: 'Metals', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'NTPC', yahooSymbol: 'NTPC.NS', name: 'NTPC Ltd', sector: 'Energy', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'ONGC', yahooSymbol: 'ONGC.NS', name: 'Oil & Natural Gas Corporation Ltd', sector: 'Energy', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'POWERGRID', yahooSymbol: 'POWERGRID.NS', name: 'Power Grid Corporation of India Ltd', sector: 'Energy', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'TITAN', yahooSymbol: 'TITAN.NS', name: 'Titan Company Ltd', sector: 'Consumer', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'ULTRACEMCO', yahooSymbol: 'ULTRACEMCO.NS', name: 'UltraTech Cement Ltd', sector: 'Infrastructure', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'ADANIPORTS', yahooSymbol: 'ADANIPORTS.NS', name: 'Adani Ports and SEZ Ltd', sector: 'Infrastructure', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'COALINDIA', yahooSymbol: 'COALINDIA.NS', name: 'Coal India Ltd', sector: 'Energy', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  // NIFTY NEXT 50
  { symbol: 'DLF', yahooSymbol: 'DLF.NS', name: 'DLF Ltd', sector: 'Realty', indexMembership: ['NIFTY NEXT 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'HAL', yahooSymbol: 'HAL.NS', name: 'Hindustan Aeronautics Ltd', sector: 'Capital Goods', indexMembership: ['NIFTY NEXT 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'BEL', yahooSymbol: 'BEL.NS', name: 'Bharat Electronics Ltd', sector: 'Capital Goods', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'TRENT', yahooSymbol: 'TRENT.NS', name: 'Trent Ltd', sector: 'Consumer', indexMembership: ['NIFTY 50'], marketCapCategory: 'Large Cap', isFnO: true },
  { symbol: 'GODREJPROP', yahooSymbol: 'GODREJPROP.NS', name: 'Godrej Properties Ltd', sector: 'Realty', indexMembership: ['NIFTY NEXT 50'], marketCapCategory: 'Mid Cap', isFnO: true },
  // NIFTY MIDCAP 100 & SMALLCAP 100 Liquid Leaders
  { symbol: 'PERSISTENT', yahooSymbol: 'PERSISTENT.NS', name: 'Persistent Systems Ltd', sector: 'IT', indexMembership: ['NIFTY MIDCAP 100'], marketCapCategory: 'Mid Cap', isFnO: true },
  { symbol: 'DIXON', yahooSymbol: 'DIXON.NS', name: 'Dixon Technologies (India) Ltd', sector: 'Capital Goods', indexMembership: ['NIFTY MIDCAP 100'], marketCapCategory: 'Mid Cap', isFnO: true },
  { symbol: 'FEDERALBNK', yahooSymbol: 'FEDERALBNK.NS', name: 'The Federal Bank Ltd', sector: 'Banking', indexMembership: ['NIFTY MIDCAP 100'], marketCapCategory: 'Mid Cap', isFnO: true },
  { symbol: 'KPITTECH', yahooSymbol: 'KPITTECH.NS', name: 'KPIT Technologies Ltd', sector: 'IT', indexMembership: ['NIFTY MIDCAP 100'], marketCapCategory: 'Mid Cap', isFnO: true },
  { symbol: 'CDSL', yahooSymbol: 'CDSL.NS', name: 'Central Depository Services (India) Ltd', sector: 'Financial Services', indexMembership: ['NIFTY SMALLCAP 100'], marketCapCategory: 'Small Cap', isFnO: true },
];

export function findUniverseStock(symbol: string): StockUniverseItem {
  const clean = symbol.trim().toUpperCase().replace(/\.NS$/i, '');
  const found = NSE_UNIVERSE.find((s) => s.symbol === clean);
  if (found) return found;

  return {
    symbol: clean,
    yahooSymbol: `${clean}.NS`,
    name: clean,
    sector: 'Other',
    indexMembership: [],
    marketCapCategory: 'Mid Cap',
    isFnO: false,
  };
}
