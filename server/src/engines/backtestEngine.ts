import { marketDataAdapter } from '../adapters/marketDataAdapter.js';
import { findUniverseStock, MACRO_INDICES } from '../data/nseUniverse.js';
import { BacktestResult, BacktestTrade } from '../types/market.js';
import { calcATR, calcEMA, calcMACD, calcRSI } from './technicalEngine.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Walk-forward historical backtester on real NSE OHLCV data.
 * Strictly prevents look-ahead bias: signals are computed using bar `t` close ONLY,
 * and orders execute at bar `t+1` open with realistic slippage + NSE transaction costs.
 */
export async function runBacktest(params: {
  symbol: string;
  periodYears?: number;
  initialCapital?: number;
  riskPerTradePct?: number;
  slippagePct?: number;
  brokerageAndTaxesPct?: number;
}): Promise<BacktestResult> {
  const meta = findUniverseStock(params.symbol);
  const periodYears = Math.min(5, Math.max(1, params.periodYears ?? 2));
  const initialCapital = params.initialCapital && params.initialCapital > 0 ? params.initialCapital : 100000;
  const riskPerTradePct = params.riskPerTradePct && params.riskPerTradePct > 0 ? params.riskPerTradePct : 1.0;
  const slippagePct = params.slippagePct ?? 0.1; // 0.10% slippage per side
  const brokerageAndTaxesPct = params.brokerageAndTaxesPct ?? 0.15; // ~0.15% round-trip NSE delivery STT+charges

  const rangeDays = Math.round(periodYears * 365) + 120; // Extra warmup bars for EMA50/ATR
  const [candles, niftyCandles] = await Promise.all([
    marketDataAdapter.getHistoricalCandles(meta.yahooSymbol, rangeDays, '1d'),
    marketDataAdapter.getHistoricalCandles(MACRO_INDICES.nifty50.symbol, rangeDays, '1d'),
  ]);

  if (candles.length < 80) {
    throw new Error(`Insufficient historical NSE data for ${meta.symbol} (${candles.length} bars) to run backtest.`);
  }

  const closes = candles.map((c) => c.close);
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const rsi14 = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const atr14 = calcATR(candles, 14);

  // Map NIFTY close by date for benchmark alignment
  const niftyByDate = new Map<string, number>();
  for (const nc of niftyCandles) {
    niftyByDate.set(nc.date.slice(0, 10), nc.close);
  }

  const startIdx = 55; // Warmup complete
  const startDateStr = candles[startIdx].date.slice(0, 10);
  const niftyStart = niftyByDate.get(startDateStr) ?? (niftyCandles.length ? niftyCandles[0].close : null);

  let cash = initialCapital;
  let position: {
    entryDate: string;
    entryPrice: number;
    quantity: number;
    stopLoss: number;
    target: number;
    entryCosts: number;
  } | null = null;

  const trades: BacktestTrade[] = [];
  const equityCurve: BacktestResult['equityCurve'] = [];
  const dailyReturns: number[] = [];
  let prevEquity = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdownPct = 0;

  for (let i = startIdx; i < candles.length - 1; i++) {
    const bar = candles[i];
    const nextBar = candles[i + 1];
    const dateStr = bar.date.slice(0, 10);

    // 1. Check stop-loss / target / signal exit on active position
    if (position) {
      let exitPrice: number | null = null;
      let exitReason: BacktestTrade['exitReason'] | null = null;

      if (bar.low <= position.stopLoss) {
        exitPrice = position.stopLoss * (1 - slippagePct / 100);
        exitReason = 'Stop-Loss Hit';
      } else if (bar.high >= position.target) {
        exitPrice = position.target * (1 - slippagePct / 100);
        exitReason = 'Target Hit';
      } else if (
        ema20[i] !== null &&
        ema50[i] !== null &&
        bar.close < (ema20[i] as number) &&
        (rsi14[i] ?? 50) < 44
      ) {
        // Signal exit executes at next bar open (no look-ahead)
        exitPrice = nextBar.open * (1 - slippagePct / 100);
        exitReason = 'Signal Exit';
      }

      if (exitPrice !== null && exitReason !== null) {
        const exitValue = exitPrice * position.quantity;
        const exitCosts = exitValue * (brokerageAndTaxesPct / 200);
        const totalCosts = position.entryCosts + exitCosts;
        const grossPnl = (exitPrice - position.entryPrice) * position.quantity;
        const netPnl = grossPnl - totalCosts;

        cash += exitValue - exitCosts;

        trades.push({
          entryDate: position.entryDate,
          exitDate: exitReason === 'Signal Exit' ? nextBar.date.slice(0, 10) : dateStr,
          entryPrice: round2(position.entryPrice),
          exitPrice: round2(exitPrice),
          quantity: position.quantity,
          grossPnl: round2(grossPnl),
          costs: round2(totalCosts),
          netPnl: round2(netPnl),
          returnPct: round2((netPnl / (position.entryPrice * position.quantity)) * 100),
          exitReason,
        });
        position = null;
      }
    } else {
      // 2. Entry rule (Swing trend + momentum confirmation at bar `i`, execute at `i+1` open)
      const e20 = ema20[i];
      const e50 = ema50[i];
      const r = rsi14[i];
      const m = macd.macdLine[i];
      const s = macd.signalLine[i];
      const a = atr14[i];

      if (
        e20 !== null &&
        e50 !== null &&
        r !== null &&
        m !== null &&
        s !== null &&
        a !== null &&
        bar.close > e20 &&
        e20 > e50 &&
        r >= 52 &&
        r <= 70 &&
        m > s
      ) {
        const entryExec = nextBar.open * (1 + slippagePct / 100);
        const stopLoss = entryExec - a * 1.6;
        const target = entryExec + a * 3.0;
        const riskPerShare = entryExec - stopLoss;

        if (riskPerShare > 0) {
          const maxRisk = cash * (riskPerTradePct / 100);
          let qty = Math.floor(maxRisk / riskPerShare);
          const maxAffordable = Math.floor((cash * 0.95) / entryExec);
          qty = Math.min(qty, maxAffordable);

          if (qty > 0) {
            const entryValue = qty * entryExec;
            const entryCosts = entryValue * (brokerageAndTaxesPct / 200);
            cash -= entryValue + entryCosts;
            position = {
              entryDate: nextBar.date.slice(0, 10),
              entryPrice: entryExec,
              quantity: qty,
              stopLoss,
              target,
              entryCosts,
            };
          }
        }
      }
    }

    // Track daily mark-to-market equity
    const mtmEquity = cash + (position ? position.quantity * bar.close : 0);
    if (prevEquity > 0) {
      dailyReturns.push((mtmEquity - prevEquity) / prevEquity);
    }
    prevEquity = mtmEquity;
    if (mtmEquity > peakEquity) peakEquity = mtmEquity;
    const dd = peakEquity > 0 ? ((peakEquity - mtmEquity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;

    const niftyPrice = niftyByDate.get(dateStr) ?? null;
    const niftyNorm =
      niftyPrice !== null && niftyStart !== null && niftyStart > 0
        ? round2((niftyPrice / niftyStart) * initialCapital)
        : null;

    equityCurve.push({
      date: dateStr,
      strategyEquity: round2(mtmEquity),
      niftyNormalized: niftyNorm,
    });
  }

  // Close any open position at end of period
  if (position) {
    const lastBar = candles[candles.length - 1];
    const exitPrice = lastBar.close * (1 - slippagePct / 100);
    const exitValue = exitPrice * position.quantity;
    const exitCosts = exitValue * (brokerageAndTaxesPct / 200);
    const totalCosts = position.entryCosts + exitCosts;
    const grossPnl = (exitPrice - position.entryPrice) * position.quantity;
    const netPnl = grossPnl - totalCosts;
    cash += exitValue - exitCosts;

    trades.push({
      entryDate: position.entryDate,
      exitDate: lastBar.date.slice(0, 10),
      entryPrice: round2(position.entryPrice),
      exitPrice: round2(exitPrice),
      quantity: position.quantity,
      grossPnl: round2(grossPnl),
      costs: round2(totalCosts),
      netPnl: round2(netPnl),
      returnPct: round2((netPnl / (position.entryPrice * position.quantity)) * 100),
      exitReason: 'End of Period',
    });
  }

  const finalCapital = round2(cash);
  const totalReturnPct = round2(((finalCapital - initialCapital) / initialCapital) * 100);

  const lastNiftyEq = [...equityCurve].reverse().find((p) => p.niftyNormalized !== null)?.niftyNormalized ?? null;
  const niftyBenchmarkReturnPct =
    lastNiftyEq !== null ? round2(((lastNiftyEq - initialCapital) / initialCapital) * 100) : null;
  const alphaVsNiftyPct =
    niftyBenchmarkReturnPct !== null ? round2(totalReturnPct - niftyBenchmarkReturnPct) : null;

  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl <= 0);
  const winRatePct = trades.length > 0 ? round2((wins.length / trades.length) * 100) : 0;

  const grossProfit = wins.reduce((a, t) => a + t.netPnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.netPnl, 0));
  const avgProfitPerTrade = wins.length > 0 ? round2(grossProfit / wins.length) : 0;
  const avgLossPerTrade = losses.length > 0 ? round2(grossLoss / losses.length) : 0;
  const profitFactor = grossLoss > 0 ? round2(grossProfit / grossLoss) : grossProfit > 0 ? 99.9 : null;

  // Annualized Sharpe Ratio (assuming 6% Indian risk-free rate)
  let sharpeRatio: number | null = null;
  if (dailyReturns.length > 20) {
    const rfDaily = 0.06 / 252;
    const excess = dailyReturns.map((r) => r - rfDaily);
    const mean = excess.reduce((a, b) => a + b, 0) / excess.length;
    const variance = excess.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / excess.length;
    const std = Math.sqrt(variance);
    if (std > 0) {
      sharpeRatio = round2((mean / std) * Math.sqrt(252));
    }
  }

  return {
    symbol: meta.symbol,
    periodYears,
    initialCapital,
    finalCapital,
    totalReturnPct,
    niftyBenchmarkReturnPct,
    alphaVsNiftyPct,
    totalTrades: trades.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRatePct,
    avgProfitPerTrade,
    avgLossPerTrade,
    profitFactor,
    maxDrawdownPct: round2(maxDrawdownPct),
    sharpeRatio,
    assumptions: {
      slippagePct,
      brokerageAndTaxesPct,
      riskPerTradePct,
      executionModel: 'Next-session Open execution on Bar-t Close signals (Zero look-ahead bias)',
      biasDisclaimer:
        'Single-stock historical simulation. Past performance does not guarantee future returns; live execution faces liquidity & gap risks.',
    },
    equityCurve,
    trades,
    provenance: {
      source: 'Yahoo Finance Historical Daily OHLCV (NSE .NS & ^NSEI)',
      provider: marketDataAdapter.providerName,
      isDelayed: marketDataAdapter.isDelayed,
      delayNotice: marketDataAdapter.delayNotice,
      fetchedAt: new Date().toISOString(),
      marketTimestamp: candles[candles.length - 1]?.date ?? null,
      missingMetrics: [],
      corporateActionNote: 'Adjusted historical prices used.',
    },
  };
}
