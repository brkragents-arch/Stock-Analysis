import { MoneycontrolEnrichment, RawFundamentals } from '../adapters/marketDataAdapter.js';
import { SECTOR_MEDIAN_PE } from '../data/nseUniverse.js';
import { FundamentalAnalysis, FundamentalClass, QuoteSnapshot } from '../types/market.js';

function round2(v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return Math.round(v * 100) / 100;
}

export function computeFundamentalAnalysis(
  raw: RawFundamentals | null,
  quote: QuoteSnapshot | null,
  sector: string,
  mc?: MoneycontrolEnrichment | null
): FundamentalAnalysis {
  const isFinancialSector = sector === 'Banking' || sector === 'Financial Services';

  const peRatio = round2(raw?.peRatio ?? mc?.peConsolidated ?? quote?.peRatio ?? null);
  const pbRatio =
    raw?.bookValue && raw.bookValue > 0 && quote?.price
      ? round2(quote.price / raw.bookValue)
      : round2(mc?.pbConsolidated ?? quote?.pbRatio ?? null);

  const roe = round2(raw?.roe ?? null);
  const roce = round2(raw?.roce ?? null);
  const operatingMargin = round2(raw?.operatingMargin ?? null);
  const ebitdaMargin = operatingMargin; // Screener OPM % closely tracks EBITDA/Operating margin for non-financials
  const debtToEquity = isFinancialSector ? null : round2(raw?.debtToEquity ?? null);
  const revenueGrowthYoY = round2(raw?.salesGrowthTtm ?? null);
  const revenueCagr3Y = round2(raw?.salesCagr3Y ?? null);
  const netProfitGrowthYoY = round2(raw?.profitGrowthTtm ?? null);
  const epsGrowth = round2(raw?.profitCagr3Y ?? raw?.profitGrowthTtm ?? null);
  const pegRatio =
    peRatio !== null && peRatio > 0 && epsGrowth !== null && epsGrowth > 1
      ? round2(peRatio / epsGrowth)
      : null;

  const dividendYield = round2(raw?.dividendYield ?? null);
  const marketCapCr = round2(raw?.marketCapCr ?? mc?.marketCapCr ?? null);
  const promoterHoldingPct = round2(raw?.promoterHoldingPct ?? null);
  const institutionalHoldingPct =
    raw?.fiiHoldingPct !== null || raw?.diiHoldingPct !== null
      ? round2((raw?.fiiHoldingPct ?? 0) + (raw?.diiHoldingPct ?? 0))
      : null;

  const freeCashFlow: number | null = null;
  const operatingCashFlow: number | null = null;
  const interestCoverage: number | null = null;
  const promoterPledgePct: number | null = null;

  const sectorAveragePe =
    mc?.industryPe && mc.industryPe > 0 ? mc.industryPe : (SECTOR_MEDIAN_PE[sector] ?? 25.0);

  const missingFields: string[] = [];
  if (peRatio === null) missingFields.push('P/E Ratio');
  if (roe === null) missingFields.push('ROE');
  if (roce === null) missingFields.push('ROCE');
  missingFields.push('Promoter Pledge % (check NSE/SEBI shareholding filing)');
  if (!isFinancialSector) {
    missingFields.push('Free Cash Flow & Interest Coverage (check full annual report)');
  }

  const strengths: string[] = [];
  const concerns: string[] = [];

  // Fundamental Quality Score (0–100)
  let availableMetrics = 0;
  let fundScore = 50;

  if (roe !== null) {
    availableMetrics++;
    if (roe >= 18) {
      fundScore += 12;
      strengths.push(`Strong Return on Equity (ROE: ${roe}%)`);
    } else if (roe >= 12) {
      fundScore += 6;
      strengths.push(`Healthy ROE (${roe}%)`);
    } else if (roe < 8) {
      fundScore -= 12;
      concerns.push(`Low ROE (${roe}%) indicates weak capital efficiency`);
    }
  }

  if (roce !== null) {
    availableMetrics++;
    if (roce >= 18) {
      fundScore += 10;
      strengths.push(`High Return on Capital Employed (ROCE: ${roce}%)`);
    } else if (roce >= 12) {
      fundScore += 5;
    } else if (roce < 8) {
      fundScore -= 8;
      concerns.push(`Subdued ROCE (${roce}%)`);
    }
  }

  const revGrowth = revenueCagr3Y ?? revenueGrowthYoY;
  if (revGrowth !== null) {
    availableMetrics++;
    if (revGrowth >= 15) {
      fundScore += 12;
      strengths.push(`Strong revenue growth (${revGrowth}%)`);
    } else if (revGrowth >= 8) {
      fundScore += 6;
      strengths.push(`Steady revenue expansion (${revGrowth}%)`);
    } else if (revGrowth < 0) {
      fundScore -= 12;
      concerns.push(`Contracting revenue (${revGrowth}%)`);
    }
  }

  const profitGrowth = netProfitGrowthYoY ?? epsGrowth;
  if (profitGrowth !== null) {
    availableMetrics++;
    if (profitGrowth >= 15) {
      fundScore += 10;
      strengths.push(`Strong profit growth (${profitGrowth}%)`);
    } else if (profitGrowth >= 5) {
      fundScore += 5;
    } else if (profitGrowth < -10) {
      fundScore -= 10;
      concerns.push(`Declining profitability (${profitGrowth}%)`);
    }
  }

  if (operatingMargin !== null) {
    availableMetrics++;
    if (operatingMargin >= 20) {
      fundScore += 6;
      strengths.push(`Healthy operating margin (${operatingMargin}%)`);
    } else if (operatingMargin < 8) {
      fundScore -= 6;
      concerns.push(`Thin operating margin (${operatingMargin}%)`);
    }
  }

  if (!isFinancialSector && debtToEquity !== null) {
    availableMetrics++;
    if (debtToEquity <= 0.4) {
      fundScore += 8;
      strengths.push(`Low leverage balance sheet (Debt/Equity: ${debtToEquity}x)`);
    } else if (debtToEquity > 1.2) {
      fundScore -= 12;
      concerns.push(`Elevated balance sheet leverage (Debt/Equity: ${debtToEquity}x)`);
    }
  }

  if (promoterHoldingPct !== null) {
    if (promoterHoldingPct >= 50) {
      fundScore += 4;
      strengths.push(`Strong promoter holding (${promoterHoldingPct}%)`);
    } else if (promoterHoldingPct < 20 && promoterHoldingPct > 0) {
      concerns.push(`Low promoter stake (${promoterHoldingPct}%)`);
    }
  }

  fundScore = Math.max(0, Math.min(100, Math.round(fundScore)));

  // Valuation Score (0–100)
  let valScore = 50;
  if (peRatio !== null && peRatio > 0) {
    const ratio = peRatio / sectorAveragePe;
    if (ratio <= 0.75) {
      valScore += 22;
      strengths.push(`Attractive valuation: P/E ${peRatio}x vs ${sector} median ~${sectorAveragePe}x`);
    } else if (ratio <= 1.05) {
      valScore += 10;
      strengths.push(`Fairly valued vs ${sector} sector (P/E ${peRatio}x vs ~${sectorAveragePe}x)`);
    } else if (ratio <= 1.35) {
      valScore -= 6;
      concerns.push(`Mild valuation premium (P/E ${peRatio}x vs sector ~${sectorAveragePe}x)`);
    } else {
      valScore -= 18;
      concerns.push(`Expensive valuation (P/E ${peRatio}x vs sector ~${sectorAveragePe}x)`);
    }
  } else if (peRatio !== null && peRatio <= 0) {
    valScore -= 20;
    concerns.push('Negative earnings (loss-making)');
  }

  if (pbRatio !== null && pbRatio > 0) {
    if (isFinancialSector) {
      if (pbRatio <= 2.2) valScore += 12;
      else if (pbRatio > 4.5) valScore -= 10;
    } else {
      if (pbRatio <= 3.0) valScore += 8;
      else if (pbRatio > 10.0) valScore -= 8;
    }
  }

  if (pegRatio !== null && pegRatio > 0) {
    if (pegRatio <= 1.2) {
      valScore += 10;
      strengths.push(`Attractive PEG ratio (${pegRatio})`);
    } else if (pegRatio > 2.5) {
      valScore -= 8;
      concerns.push(`Elevated PEG ratio (${pegRatio})`);
    }
  }

  valScore = Math.max(0, Math.min(100, Math.round(valScore)));

  let classification: FundamentalClass = 'Average fundamentals';
  if (availableMetrics < 2) {
    classification = 'Insufficient data';
  } else if (fundScore >= 74) {
    classification = 'Strong fundamentals';
  } else if (fundScore >= 60) {
    classification = 'Improving fundamentals';
  } else if (fundScore >= 42) {
    classification = 'Average fundamentals';
  } else {
    classification = 'Weak fundamentals';
  }

  return {
    classification,
    revenueGrowthYoY,
    revenueCagr3Y,
    netProfitGrowthYoY,
    epsGrowth,
    peRatio,
    sectorAveragePe,
    pbRatio,
    pegRatio,
    roe,
    roce,
    ebitdaMargin,
    operatingMargin,
    debtToEquity,
    freeCashFlow,
    operatingCashFlow,
    interestCoverage,
    promoterHoldingPct,
    institutionalHoldingPct,
    promoterPledgePct,
    quarterlyRevenueGrowth: revenueGrowthYoY,
    quarterlyEarningsGrowth: netProfitGrowthYoY,
    dividendYield,
    marketCapCr,
    fundamentalScore: fundScore,
    valuationScore: valScore,
    strengths,
    concerns,
    missingFields,
  };
}
