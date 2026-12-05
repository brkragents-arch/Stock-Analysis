import React, { useState } from 'react';
import { AlertCircle, FlaskConical, Play } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api';
import { BacktestResult } from '../types';
import { fmtInr, fmtPct } from './Badge';

interface Props {
  defaultSymbol: string;
}

export const BacktestView: React.FC<Props> = ({ defaultSymbol }) => {
  const [symbol, setSymbol] = useState(defaultSymbol || 'RELIANCE');
  const [periodYears, setPeriodYears] = useState(2);
  const [initialCapital, setInitialCapital] = useState(100000);
  const [riskPerTradePct, setRiskPerTradePct] = useState(1.0);
  const [slippagePct, setSlippagePct] = useState(0.1);
  const [brokerageAndTaxesPct, setBrokerageAndTaxesPct] = useState(0.15);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.runBacktest({
        symbol,
        periodYears,
        initialCapital,
        riskPerTradePct,
        slippagePct,
        brokerageAndTaxesPct,
      });
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'Backtest failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-sky-400" />
          Walk-Forward NSE Strategy Backtester (vs NIFTY 50 Benchmark)
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Executes bar-t close signals on bar-t+1 open with realistic Indian brokerage, STT, and slippage — zero look-ahead bias.
        </p>

        <form onSubmit={handleRun} className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7 text-xs">
          <label className="space-y-1">
            <span className="text-slate-400">NSE Symbol</span>
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Period (Years)</span>
            <select
              value={periodYears}
              onChange={(e) => setPeriodYears(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              <option value={1}>1 Year</option>
              <option value={2}>2 Years</option>
              <option value={3}>3 Years</option>
              <option value={5}>5 Years</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Capital (₹)</span>
            <input
              type="number"
              value={initialCapital}
              onChange={(e) => setInitialCapital(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Risk / Trade (%)</span>
            <input
              type="number"
              step={0.25}
              value={riskPerTradePct}
              onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Slippage (%)</span>
            <input
              type="number"
              step={0.05}
              value={slippagePct}
              onChange={(e) => setSlippagePct(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Brokerage+STT (%)</span>
            <input
              type="number"
              step={0.05}
              value={brokerageAndTaxesPct}
              onChange={(e) => setBrokerageAndTaxesPct(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
            />
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 font-semibold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? 'Running...' : 'Run Backtest'}
            </button>
          </div>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <>
          {/* Metrics Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {[
              ['Total Return', fmtPct(result.totalReturnPct), result.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'],
              ['NIFTY 50 Return', fmtPct(result.niftyBenchmarkReturnPct), 'text-sky-300'],
              ['Win Rate', `${result.winRatePct}%`, 'text-white'],
              ['Total Trades', `${result.totalTrades} (${result.winningTrades}W/${result.losingTrades}L)`, 'text-slate-200'],
              ['Profit Factor', result.profitFactor !== null ? `${result.profitFactor}` : 'N/A', 'text-white'],
              ['Max Drawdown', `-${result.maxDrawdownPct}%`, 'text-red-400'],
              ['Sharpe Ratio', result.sharpeRatio !== null ? `${result.sharpeRatio}` : 'N/A', 'text-white'],
              ['Final Equity', fmtInr(result.finalCapital, 0), 'text-emerald-300'],
            ].map(([label, val, cls]) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
                <div className={`mt-1 font-mono text-sm font-bold ${cls}`}>{val}</div>
              </div>
            ))}
          </div>

          {/* Equity Curve Chart */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h3 className="text-sm font-semibold text-white mb-3">
              Equity Curve: {result.symbol} Strategy vs NIFTY 50 Benchmark
            </h3>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={result.equityCurve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 10 }} minTickGap={30} />
                  <YAxis domain={['auto', 'auto']} tick={{ fill: '#94a3b8', fontSize: 11 }} width={70} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }}
                    formatter={(val: any) => fmtInr(typeof val === 'number' ? val : Number(val), 0)}
                  />
                  <Legend />
                  <Line type="monotone" dataKey="strategyEquity" stroke="#10b981" strokeWidth={2} dot={false} name={`${result.symbol} Strategy`} isAnimationActive={false} />
                  <Line type="monotone" dataKey="niftyNormalized" stroke="#38bdf8" strokeWidth={1.6} dot={false} name="NIFTY 50 Benchmark" isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              {result.assumptions.executionModel} · {result.assumptions.biasDisclaimer}
            </p>
          </div>

          {/* Trade Log */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
            <div className="border-b border-slate-800 px-4 py-3 text-xs font-semibold text-slate-200">
              Simulated Trade Log (Avg Profit: {fmtInr(result.avgProfitPerTrade)} · Avg Loss: {fmtInr(result.avgLossPerTrade)})
            </div>
            <table className="w-full text-left text-xs font-mono">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 font-sans">
                <tr>
                  <th className="px-4 py-2.5">Entry Date</th>
                  <th className="px-3 py-2.5">Exit Date</th>
                  <th className="px-3 py-2.5 text-right">Entry</th>
                  <th className="px-3 py-2.5 text-right">Exit</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Costs</th>
                  <th className="px-3 py-2.5 text-right">Net P&amp;L</th>
                  <th className="px-3 py-2.5">Exit Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {result.trades.map((t, i) => (
                  <tr key={i} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2 text-slate-300">{t.entryDate}</td>
                    <td className="px-3 py-2 text-slate-300">{t.exitDate}</td>
                    <td className="px-3 py-2 text-right text-slate-200">{fmtInr(t.entryPrice)}</td>
                    <td className="px-3 py-2 text-right text-slate-200">{fmtInr(t.exitPrice)}</td>
                    <td className="px-3 py-2 text-right text-slate-300">{t.quantity}</td>
                    <td className="px-3 py-2 text-right text-slate-400">{fmtInr(t.costs)}</td>
                    <td className={`px-3 py-2 text-right font-bold ${t.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {fmtInr(t.netPnl)} ({fmtPct(t.returnPct)})
                    </td>
                    <td className="px-3 py-2 font-sans text-slate-300">{t.exitReason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
