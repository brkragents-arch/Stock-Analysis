import React, { useEffect, useState } from 'react';
import { GitCompare, Plus, X } from 'lucide-react';
import { api } from '../api';
import { StockAnalysisReport, TradingStrategy } from '../types';
import { fmtInr, fmtPct, RecommendationBadge, RiskBadge } from './Badge';

interface Props {
  initialSymbols: string[];
  strategy: TradingStrategy;
  onSelectStock: (symbol: string) => void;
}

export const CompareView: React.FC<Props> = ({ initialSymbols, strategy, onSelectStock }) => {
  const [symbols, setSymbols] = useState<string[]>(initialSymbols.length ? initialSymbols : ['RELIANCE', 'TCS', 'HDFCBANK']);
  const [input, setInput] = useState('');
  const [reports, setReports] = useState<StockAnalysisReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSymbols.length > 0) {
      setSymbols((prev) => Array.from(new Set([...initialSymbols, ...prev])).slice(0, 5));
    }
  }, [initialSymbols]);

  useEffect(() => {
    if (symbols.length === 0) {
      setReports([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .compareStocks(symbols, strategy)
      .then((res) => {
        if (!cancelled) setReports(res.reports);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbols, strategy]);

  const addSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim().toUpperCase().replace(/\.NS$/i, '');
    if (!clean || symbols.includes(clean) || symbols.length >= 5) return;
    setSymbols([...symbols, clean]);
    setInput('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-violet-400" />
            NSE Multi-Stock Comparison (up to 5 stocks)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare Technicals, Fundamentals, Valuation, AI Score, and Risk/Reward side-by-side.
          </p>
        </div>
        <form onSubmit={addSymbol} className="flex items-center gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Add NSE symbol (e.g. INFY)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500"
          />
          <button
            type="submit"
            disabled={symbols.length >= 5}
            className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </form>
      </div>

      <div className="flex flex-wrap gap-2">
        {symbols.map((sym) => (
          <span
            key={sym}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-200"
          >
            {sym}
            <button
              onClick={() => setSymbols(symbols.filter((s) => s !== sym))}
              className="text-slate-400 hover:text-red-400 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>

      {error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-300">{error}</div>}

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Comparing live NSE stock metrics...</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Metric</th>
                {reports.map((r) => (
                  <th key={r.meta.symbol} className="px-4 py-3">
                    <button
                      onClick={() => onSelectStock(r.meta.symbol)}
                      className="text-left hover:text-emerald-400 cursor-pointer"
                    >
                      <div className="font-bold text-white text-sm">{r.meta.symbol}</div>
                      <div className="text-[11px] font-normal text-slate-400">{r.meta.sector}</div>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {[
                { label: 'LTP (1D %)', render: (r: StockAnalysisReport) => `${fmtInr(r.quote.price)} (${fmtPct(r.quote.changePercent)})` },
                { label: '52-Week Low / High', render: (r: StockAnalysisReport) => `${fmtInr(r.quote.fiftyTwoWeekLow)} – ${fmtInr(r.quote.fiftyTwoWeekHigh)}` },
                { label: 'Recommendation', render: (r: StockAnalysisReport) => <RecommendationBadge rec={r.activeStrategy.recommendation} size="sm" /> },
                { label: 'AI Score', render: (r: StockAnalysisReport) => `${r.activeStrategy.aiScore} / 100` },
                { label: 'Confidence', render: (r: StockAnalysisReport) => `${r.activeStrategy.confidenceScore}%` },
                { label: 'Technical Score (30%)', render: (r: StockAnalysisReport) => `${r.activeStrategy.scoreBreakdown.technical}/100` },
                { label: 'Fundamental Score (25%)', render: (r: StockAnalysisReport) => `${r.activeStrategy.scoreBreakdown.fundamental}/100` },
                { label: 'Valuation Score (15%)', render: (r: StockAnalysisReport) => `${r.activeStrategy.scoreBreakdown.valuation}/100` },
                { label: 'RSI (14)', render: (r: StockAnalysisReport) => `${r.technical.momentum.rsi14 ?? 'N/A'}` },
                { label: 'Market Trend', render: (r: StockAnalysisReport) => r.technical.trend.overallTrend },
                { label: 'P/E Ratio (vs Sector)', render: (r: StockAnalysisReport) => `${r.fundamental.peRatio ?? 'N/A'}x (vs ${r.fundamental.sectorAveragePe ?? 'N/A'}x)` },
                { label: 'ROE', render: (r: StockAnalysisReport) => r.fundamental.roe !== null ? `${r.fundamental.roe}%` : 'N/A' },
                { label: 'Debt / Equity', render: (r: StockAnalysisReport) => r.fundamental.debtToEquity !== null ? `${r.fundamental.debtToEquity}x` : 'N/A' },
                { label: 'Risk Category', render: (r: StockAnalysisReport) => <RiskBadge risk={r.activeStrategy.riskPlan.riskCategory} /> },
                { label: 'Stop-Loss / Target 1', render: (r: StockAnalysisReport) => `${fmtInr(r.activeStrategy.riskPlan.stopLoss)} / ${fmtInr(r.activeStrategy.riskPlan.target1)}` },
                { label: 'Risk / Reward', render: (r: StockAnalysisReport) => r.activeStrategy.riskPlan.riskRewardRatio ? `1 : ${r.activeStrategy.riskPlan.riskRewardRatio}` : 'N/A' },
              ].map((row) => (
                <tr key={row.label} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 font-sans font-medium text-slate-400">{row.label}</td>
                  {reports.map((r) => (
                    <td key={r.meta.symbol} className="px-4 py-2.5 text-slate-100">
                      {row.render(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
