import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  History,
  PieChart as PieChartIcon,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { api } from '../api';
import { RecommendationType, RiskCategory, TradingStrategy } from '../types';
import { fmtInr, fmtPct, RecommendationBadge, RiskBadge } from './Badge';
import { StockAutocompleteInput } from './StockAutocompleteInput';

const SECTOR_COLORS = ['#10b981', '#38bdf8', '#a855f7', '#f59e0b', '#ef4444', '#14b8a6', '#ec4899', '#6366f1'];

const ScreenerLink: React.FC<{ symbol: string }> = ({ symbol }) => (
  <a
    href={`https://www.screener.in/company/${encodeURIComponent(symbol)}/consolidated/`}
    target="_blank"
    rel="noreferrer"
    onClick={(e) => e.stopPropagation()}
    title={`Open ${symbol} on Screener.in`}
    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-sans text-[10px] font-medium text-sky-300 hover:border-sky-500/60 hover:text-sky-200 transition"
  >
    Screener <ExternalLink className="h-2.5 w-2.5" />
  </a>
);

interface Props {
  onSelectStock: (symbol: string) => void;
}

export const PortfolioWatchlistView: React.FC<Props> = ({ onSelectStock }) => {
  const [tab, setTab] = useState<'watchlist' | 'portfolio' | 'history'>('watchlist');

  // Watchlist state
  const [watchlist, setWatchlist] = useState<any[]>([]);
  const [watchInput, setWatchInput] = useState('');
  const [watchStrategy, setWatchStrategy] = useState<TradingStrategy>('swing');
  const [watchLoading, setWatchLoading] = useState(false);
  const [watchSortKey, setWatchSortKey] = useState<'symbol' | 'price' | 'aiScore' | 'recommendation' | 'riskCategory' | null>(null);
  const [watchSortDir, setWatchSortDir] = useState<'asc' | 'desc'>('desc');

  const SIGNAL_RANK: Record<string, number> = {
    'STRONG BUY': 5,
    BUY: 4,
    'HOLD / WAIT': 3,
    'SELL / REDUCE': 2,
    'STRONG SELL': 1,
    'NO TRADE': 0,
  };

  const RISK_RANK: Record<string, number> = {
    Low: 1,
    Moderate: 2,
    High: 3,
    'Very High': 4,
  };

  const toggleWatchSort = (key: 'symbol' | 'price' | 'aiScore' | 'recommendation' | 'riskCategory') => {
    if (watchSortKey === key) {
      setWatchSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setWatchSortKey(key);
      setWatchSortDir(key === 'symbol' || key === 'riskCategory' ? 'asc' : 'desc');
    }
  };

  const sortedWatchlist = useMemo(() => {
    if (!watchSortKey) return watchlist;
    const copy = [...watchlist];
    copy.sort((a, b) => {
      if (watchSortKey === 'symbol') {
        const cmp = String(a.symbol || '').localeCompare(String(b.symbol || ''));
        return watchSortDir === 'asc' ? cmp : -cmp;
      }
      if (watchSortKey === 'recommendation') {
        const va = SIGNAL_RANK[a.recommendation] ?? 0;
        const vb = SIGNAL_RANK[b.recommendation] ?? 0;
        return watchSortDir === 'asc' ? va - vb : vb - va;
      }
      if (watchSortKey === 'riskCategory') {
        const va = RISK_RANK[a.riskCategory] ?? 99;
        const vb = RISK_RANK[b.riskCategory] ?? 99;
        return watchSortDir === 'asc' ? va - vb : vb - va;
      }
      const va = typeof a[watchSortKey] === 'number' ? a[watchSortKey] : -Infinity;
      const vb = typeof b[watchSortKey] === 'number' ? b[watchSortKey] : -Infinity;
      return watchSortDir === 'asc' ? va - vb : vb - va;
    });
    return copy;
  }, [watchlist, watchSortKey, watchSortDir]);

  const renderSortIcon = (active: boolean, dir: 'asc' | 'desc') => {
    if (!active) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return dir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-emerald-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-emerald-400" />
    );
  };

  // Portfolio state
  const [portfolio, setPortfolio] = useState<any>({ holdings: [], summary: { totalInvested: 0, totalCurrentValue: 0, totalPnl: 0, totalPnlPct: 0 } });
  const [pSymbol, setPSymbol] = useState('');
  const [pQty, setPQty] = useState('');
  const [pPrice, setPPrice] = useState('');
  const [pBuyDate, setPBuyDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Portfolio AI Analysis state
  const [analysisStrategy, setAnalysisStrategy] = useState<TradingStrategy>('long_term');
  const [analysis, setAnalysis] = useState<any | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // History state
  const [history, setHistory] = useState<any[]>([]);

  const loadAll = async (wStrat: TradingStrategy = watchStrategy) => {
    setWatchLoading(true);
    try {
      const [w, p, h] = await Promise.all([api.getWatchlist(wStrat), api.getPortfolio(), api.getHistory()]);
      setWatchlist(w.items);
      setPortfolio(p);
      setHistory(h.records);
    } catch {
      // handled gracefully
    } finally {
      setWatchLoading(false);
    }
  };

  useEffect(() => {
    loadAll(watchStrategy);
  }, []);

  const handleAddWatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!watchInput.trim()) return;
    await api.addWatchlist(watchInput.trim());
    setWatchInput('');
    loadAll();
  };

  const runPortfolioAnalysis = async (strat: TradingStrategy = analysisStrategy) => {
    setAnalysisLoading(true);
    setAnalysisError(null);
    try {
      const res = await api.getPortfolioAnalysis(strat);
      setAnalysis(res);
    } catch (err: any) {
      setAnalysisError(err?.message || 'Portfolio analysis failed');
    } finally {
      setAnalysisLoading(false);
    }
  };

  const handleAddHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pSymbol.trim() || !(Number(pQty) > 0) || !(Number(pPrice) > 0)) return;
    await api.addHolding({
      symbol: pSymbol.trim(),
      quantity: Number(pQty),
      avgBuyPrice: Number(pPrice),
      buyDate: pBuyDate || undefined,
    });
    setPSymbol('');
    setPQty('');
    setPPrice('');
    setPBuyDate(new Date().toISOString().slice(0, 10));
    await loadAll();
    if (analysis) runPortfolioAnalysis(analysisStrategy);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex gap-2">
          <button
            onClick={() => setTab('watchlist')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'watchlist'
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-800 bg-slate-950 text-slate-400'
            }`}
          >
            <Star className="h-3.5 w-3.5" /> Watchlist ({watchlist.length})
          </button>
          <button
            onClick={() => setTab('portfolio')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'portfolio'
                ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                : 'border-slate-800 bg-slate-950 text-slate-400'
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" /> Portfolio ({portfolio.holdings.length})
          </button>
          <button
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'history'
                ? 'border-violet-500/50 bg-violet-500/15 text-violet-200'
                : 'border-slate-800 bg-slate-950 text-slate-400'
            }`}
          >
            <History className="h-3.5 w-3.5" /> Signal History ({history.length})
          </button>
        </div>
      </div>

      {/* WATCHLIST TAB */}
      {tab === 'watchlist' && (
        <div className="space-y-3">
          <form onSubmit={handleAddWatch} className="flex flex-wrap items-center gap-2">
            <StockAutocompleteInput
              value={watchInput}
              onChange={setWatchInput}
              placeholder="Add any NSE symbol (e.g. TATAMOTORS, HAL, ZOMATO)..."
              className="flex-1 min-w-[240px] max-w-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add to Watchlist
            </button>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs text-slate-400">Signal Strategy:</span>
              <select
                value={watchStrategy}
                onChange={(e) => {
                  const s = e.target.value as TradingStrategy;
                  setWatchStrategy(s);
                  loadAll(s);
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
              >
                <option value="swing">Swing (2–20d)</option>
                <option value="long_term">Long-Term (1–5+ yrs)</option>
                <option value="intraday">Intraday</option>
              </select>
            </div>
          </form>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
            {watchLoading && watchlist.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Loading watchlist quotes &amp; live AI BUY / SELL / HOLD scores...
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleWatchSort('symbol')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Symbol</span>
                        {renderSortIcon(watchSortKey === 'symbol', watchSortDir)}
                      </button>
                    </th>
                    <th className="px-3 py-3">Sector</th>
                    <th className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleWatchSort('price')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer ml-auto"
                      >
                        <span>LTP</span>
                        {renderSortIcon(watchSortKey === 'price', watchSortDir)}
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right">1D Change</th>
                    <th className="px-3 py-3 text-right">200 DMA</th>
                    <th className="px-3 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleWatchSort('aiScore')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer mx-auto"
                      >
                        <span>AI Score</span>
                        {renderSortIcon(watchSortKey === 'aiScore', watchSortDir)}
                      </button>
                    </th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleWatchSort('recommendation')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Signal</span>
                        {renderSortIcon(watchSortKey === 'recommendation', watchSortDir)}
                      </button>
                    </th>
                    <th className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => toggleWatchSort('riskCategory')}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <span>Risk</span>
                        {renderSortIcon(watchSortKey === 'riskCategory', watchSortDir)}
                      </button>
                    </th>
                    <th className="px-3 py-3 text-right">SL / Target 1</th>
                    <th className="px-3 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {sortedWatchlist.map((w) => (
                    <tr key={w.symbol} className="hover:bg-slate-800/30">
                      <td onClick={() => onSelectStock(w.symbol)} className="px-4 py-3 cursor-pointer">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white hover:text-emerald-400">{w.symbol}</span>
                          <ScreenerLink symbol={w.symbol} />
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {w.sector} · {w.marketCapCategory || 'NSE'}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-400">{w.sector}</td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-white">{fmtInr(w.price)}</td>
                      <td
                        className={`px-3 py-3 text-right font-mono font-semibold ${
                          (w.changePercent ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {fmtPct(w.changePercent)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono">
                        <div className="text-slate-200">{fmtInr(w.dma200)}</div>
                        {w.price !== null && w.dma200 !== null && w.dma200 > 0 && (
                          <div
                            className={`text-[10px] font-semibold ${
                              w.price >= w.dma200 ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {fmtPct(((w.price - w.dma200) / w.dma200) * 100)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="inline-block rounded bg-slate-800 px-2 py-0.5 font-mono font-bold text-white">
                          {w.aiScore !== null && w.aiScore !== undefined ? `${w.aiScore}/100` : 'N/A'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <RecommendationBadge rec={(w.recommendation || 'NO TRADE') as RecommendationType} size="sm" />
                      </td>
                      <td className="px-3 py-3">
                        <RiskBadge risk={(w.riskCategory || 'Moderate') as RiskCategory} />
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[11px]">
                        <div className="text-red-400">SL: {fmtInr(w.stopLoss)}</div>
                        <div className="text-emerald-400">T1: {fmtInr(w.target1)}</div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          onClick={async () => {
                            await api.removeWatchlist(w.symbol);
                            loadAll(watchStrategy);
                          }}
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* PORTFOLIO TAB */}
      {tab === 'portfolio' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-xs text-slate-400">Total Invested</div>
              <div className="mt-1 font-mono text-xl font-bold text-white">{fmtInr(portfolio.summary.totalInvested)}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-xs text-slate-400">Current Value</div>
              <div className="mt-1 font-mono text-xl font-bold text-sky-300">{fmtInr(portfolio.summary.totalCurrentValue)}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-xs text-slate-400">Total Unrealized P&amp;L</div>
              <div
                className={`mt-1 font-mono text-xl font-bold ${
                  portfolio.summary.totalPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {fmtInr(portfolio.summary.totalPnl)} ({fmtPct(portfolio.summary.totalPnlPct)})
              </div>
            </div>
          </div>

          <form onSubmit={handleAddHolding} className="flex flex-wrap items-center gap-2">
            <StockAutocompleteInput
              value={pSymbol}
              onChange={setPSymbol}
              placeholder="NSE Symbol (e.g. TCS)"
              className="w-52"
            />
            <input
              type="number"
              value={pQty}
              onChange={(e) => setPQty(e.target.value)}
              placeholder="Qty"
              className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
            />
            <input
              type="number"
              step="0.05"
              value={pPrice}
              onChange={(e) => setPPrice(e.target.value)}
              placeholder="Avg Buy Price (₹)"
              className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
            />
            <input
              type="date"
              value={pBuyDate}
              onChange={(e) => setPBuyDate(e.target.value)}
              aria-label="Purchase Date"
              title="Purchase Date"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Holding
            </button>

            <div className="ml-auto flex items-center gap-2">
              <select
                value={analysisStrategy}
                onChange={(e) => {
                  const s = e.target.value as TradingStrategy;
                  setAnalysisStrategy(s);
                  if (analysis && !analysis.empty) runPortfolioAnalysis(s);
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
              >
                <option value="long_term">Long-Term Horizon</option>
                <option value="swing">Swing Horizon</option>
              </select>
              <button
                type="button"
                disabled={analysisLoading || portfolio.holdings.length === 0}
                onClick={() => runPortfolioAnalysis(analysisStrategy)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {analysisLoading ? 'Analyzing Portfolio...' : 'Analyze Portfolio'}
              </button>
            </div>
          </form>

          {analysisError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-300">
              {analysisError}
            </div>
          )}

          {/* AI PORTFOLIO ANALYSIS PANEL */}
          {analysis && !analysis.empty && (
            <div className="space-y-4 rounded-xl border border-emerald-500/30 bg-slate-900/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    AI Portfolio Analysis ({analysis.strategy === 'long_term' ? 'Long-Term' : 'Swing'} Lens)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Value-weighted AI health score, sector/cap diversification, Indian STCG/LTCG tax horizon, and per-holding action alerts.
                  </p>
                </div>
                <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-semibold text-slate-200">
                  {analysis.summary.diversificationGrade}
                </span>
              </div>

              {/* Health Score & Weighted Breakdown */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Portfolio AI Health</div>
                  <div className="mt-1 font-mono text-xl font-bold text-emerald-400">
                    {analysis.summary.healthScore}/100
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Signals (B / H / S)</div>
                  <div className="mt-1 font-mono text-sm font-bold">
                    <span className="text-emerald-400">{analysis.summary.signalCounts.buy}B</span> ·{' '}
                    <span className="text-amber-400">{analysis.summary.signalCounts.hold}H</span> ·{' '}
                    <span className="text-red-400">{analysis.summary.signalCounts.sell}S</span>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Wtd Technical</div>
                  <div className="mt-1 font-mono text-base font-bold text-sky-400">
                    {analysis.summary.weightedBreakdown.technical}/100
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Wtd Fundamental</div>
                  <div className="mt-1 font-mono text-base font-bold text-emerald-400">
                    {analysis.summary.weightedBreakdown.fundamental}/100
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Wtd Valuation</div>
                  <div className="mt-1 font-mono text-base font-bold text-violet-400">
                    {analysis.summary.weightedBreakdown.valuation}/100
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">Wtd Risk Score</div>
                  <div className="mt-1 font-mono text-base font-bold text-slate-200">
                    {analysis.summary.weightedBreakdown.risk}/100
                  </div>
                </div>
              </div>

              {/* Sector Donut + Warnings & Insights */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
                  <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5 mb-2">
                    <PieChartIcon className="h-3.5 w-3.5 text-sky-400" /> Sector &amp; Market-Cap Allocation
                  </h4>
                  <div className="grid grid-cols-2 items-center gap-2">
                    <div className="h-44 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={analysis.sectorAllocation}
                            dataKey="weightPct"
                            nameKey="sector"
                            innerRadius={38}
                            outerRadius={66}
                            paddingAngle={2}
                            isAnimationActive={false}
                          >
                            {analysis.sectorAllocation.map((_: any, i: number) => (
                              <Cell key={i} fill={SECTOR_COLORS[i % SECTOR_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val: any) => `${val}%`} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-1.5 text-[11px]">
                      {analysis.sectorAllocation.map((s: any, i: number) => (
                        <div key={s.sector} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-slate-300 truncate">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: SECTOR_COLORS[i % SECTOR_COLORS.length] }}
                            />
                            {s.sector}
                          </span>
                          <span className="font-mono font-semibold text-slate-200">{s.weightPct}%</span>
                        </div>
                      ))}
                      <div className="pt-2 mt-2 border-t border-slate-800 space-y-1">
                        {analysis.marketCapAllocation.map((m: any) => (
                          <div key={m.category} className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{m.category}</span>
                            <span className="font-mono">{m.weightPct}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5">
                    <h4 className="text-xs font-semibold text-amber-300 flex items-center gap-1.5 mb-2">
                      <AlertTriangle className="h-3.5 w-3.5" /> Concentration &amp; Risk Alerts
                    </h4>
                    {analysis.warnings.length === 0 ? (
                      <p className="text-xs text-slate-300">No major concentration or bearish signal alerts detected.</p>
                    ) : (
                      <ul className="space-y-1.5 text-xs text-slate-200">
                        {analysis.warnings.map((w: string, i: number) => (
                          <li key={i} className="flex gap-1.5">
                            <span className="text-amber-400">!</span>
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                    <h4 className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5 mb-2">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Portfolio Insights
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-200">
                      {analysis.insights.map((ins: string, i: number) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="text-emerald-400">•</span>
                          <span>{ins}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Per-Holding AI Signals & Rebalancing Table */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/40 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Holding / Weight</th>
                      <th className="px-3 py-2.5">Tax Horizon</th>
                      <th className="px-3 py-2.5 text-right">P&amp;L %</th>
                      <th className="px-3 py-2.5 text-center">AI Score</th>
                      <th className="px-3 py-2.5">Signal / Risk</th>
                      <th className="px-3 py-2.5 text-right">SL / T1</th>
                      <th className="px-3 py-2.5">Portfolio Action Advice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {analysis.holdings.map((h: any) => (
                      <tr key={h.id} className="hover:bg-slate-800/30">
                        <td onClick={() => onSelectStock(h.symbol)} className="px-3 py-2.5 cursor-pointer">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white hover:text-emerald-400">
                              {h.symbol} <span className="font-mono text-[11px] text-sky-400">({h.weightPct}%)</span>
                            </span>
                            <ScreenerLink symbol={h.symbol} />
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {h.sector} · {h.marketCapCategory || 'NSE'} · {h.fundamentalClass}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">
                          <div>{h.holdingDays}d held</div>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">{h.taxBucket}</span>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono font-bold ${
                            h.pnlPct >= 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {fmtPct(h.pnlPct)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-bold text-white">{h.aiScore}</td>
                        <td className="px-3 py-2.5 space-y-1">
                          <div>
                            <RecommendationBadge rec={h.recommendation as RecommendationType} size="sm" />
                          </div>
                          <div>
                            <RiskBadge risk={h.riskCategory as RiskCategory} />
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[11px]">
                          <div className="text-red-400">SL: {fmtInr(h.stopLoss)}</div>
                          <div className="text-emerald-400">T1: {fmtInr(h.target1)}</div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-300 max-w-xs">{h.actionAdvice}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
            {portfolio.holdings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No holdings added yet. Add your NSE equity positions above to monitor live P&amp;L.
              </div>
            ) : (
              <table className="w-full text-left text-xs font-mono">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400 font-sans">
                  <tr>
                    <th className="px-4 py-3">Symbol</th>
                    <th className="px-3 py-3">Buy Date</th>
                    <th className="px-3 py-3 text-right">Qty</th>
                    <th className="px-3 py-3 text-right">Avg Buy</th>
                    <th className="px-3 py-3 text-right">LTP</th>
                    <th className="px-3 py-3 text-right">Current Value</th>
                    <th className="px-3 py-3 text-right">P&amp;L</th>
                    <th className="px-3 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {portfolio.holdings.map((h: any) => (
                    <tr key={h.id} className="hover:bg-slate-800/30">
                      <td
                        onClick={() => onSelectStock(h.symbol)}
                        className="px-4 py-3 font-sans cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white hover:text-emerald-400">{h.symbol}</span>
                          <ScreenerLink symbol={h.symbol} />
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {h.sector} · {h.marketCapCategory || 'NSE'}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-300">
                        {h.buyDate
                          ? new Date(`${h.buyDate}T00:00:00`).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : new Date(h.addedAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-200">{h.quantity}</td>
                      <td className="px-3 py-3 text-right text-slate-300">{fmtInr(h.avgBuyPrice)}</td>
                      <td className="px-3 py-3 text-right text-white">{fmtInr(h.currentPrice)}</td>
                      <td className="px-3 py-3 text-right text-slate-100">{fmtInr(h.currentValue)}</td>
                      <td
                        className={`px-3 py-3 text-right font-bold ${
                          (h.pnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {fmtInr(h.pnl)} ({fmtPct(h.pnlPct)})
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          onClick={async () => {
                            await api.removeHolding(h.id);
                            loadAll();
                          }}
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* HISTORICAL RECOMMENDATIONS TAB */}
      {tab === 'history' && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
          {history.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No logged recommendations yet. Open any stock in the Analysis view and click &ldquo;Log Signal&rdquo; to track real forward performance.
            </div>
          ) : (
            <table className="w-full text-left text-xs font-mono">
              <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400 font-sans">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-3 py-3">Symbol / Strategy</th>
                  <th className="px-3 py-3">Signal</th>
                  <th className="px-3 py-3 text-right">Logged Price</th>
                  <th className="px-3 py-3 text-right">Live Price</th>
                  <th className="px-3 py-3 text-right">Live Return</th>
                  <th className="px-3 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {history.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3 text-slate-400">{new Date(r.recordedAt).toLocaleDateString('en-IN')}</td>
                    <td onClick={() => onSelectStock(r.symbol)} className="px-3 py-3 font-sans cursor-pointer">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white hover:text-emerald-400">{r.symbol}</span>
                        <span className="text-[11px] text-slate-400">({r.strategy})</span>
                        <ScreenerLink symbol={r.symbol} />
                      </div>
                    </td>
                    <td className="px-3 py-3 font-sans">
                      <RecommendationBadge rec={r.recommendation as RecommendationType} size="sm" />
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">{fmtInr(r.recordedPrice)}</td>
                    <td className="px-3 py-3 text-right text-white">{fmtInr(r.currentPrice)}</td>
                    <td
                      className={`px-3 py-3 text-right font-bold ${
                        (r.returnPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {fmtPct(r.returnPct)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        onClick={async () => {
                          await api.removeHistory(r.id);
                          loadAll();
                        }}
                        className="text-slate-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
