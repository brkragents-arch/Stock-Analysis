import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Filter, RefreshCw, Search } from 'lucide-react';
import { MarketCapCategory, RecommendationType, RiskCategory, ScannerEntry, ScannerResponse, TradingStrategy } from '../types';
import { fmtInr, fmtPct, RecommendationBadge, RiskBadge } from './Badge';

interface Props {
  data: ScannerResponse | null;
  loading: boolean;
  strategy: TradingStrategy;
  onStrategyChange: (s: TradingStrategy) => void;
  onRefresh: () => void;
  onSelectStock: (symbol: string) => void;
}

type CategoryKey =
  | 'all'
  | 'topBuy'
  | 'topSell'
  | 'breakout'
  | 'momentum'
  | 'fundamentallyStrong'
  | 'undervalued'
  | 'nearKeyLevels';

const CATEGORY_TABS: Array<{ key: CategoryKey; label: string }> = [
  { key: 'topBuy', label: 'Top 10 BUY' },
  { key: 'topSell', label: 'Top 10 SELL / REDUCE' },
  { key: 'breakout', label: 'Breakout' },
  { key: 'momentum', label: 'Momentum' },
  { key: 'fundamentallyStrong', label: 'Fundamentally Strong' },
  { key: 'undervalued', label: 'Undervalued' },
  { key: 'nearKeyLevels', label: 'Near S/R Levels' },
  { key: 'all', label: 'All Scanned NSE' },
];

export const ScannerView: React.FC<Props> = ({
  data,
  loading,
  strategy,
  onStrategyChange,
  onRefresh,
  onSelectStock,
}) => {
  const [cat, setCat] = useState<CategoryKey>('topBuy');
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [capFilter, setCapFilter] = useState<'ALL' | MarketCapCategory>('ALL');
  const [recFilter, setRecFilter] = useState<'ALL' | RecommendationType>('ALL');
  const [riskFilter, setRiskFilter] = useState<'ALL' | RiskCategory>('ALL');
  const [minScore, setMinScore] = useState(0);
  const [sortKey, setSortKey] = useState<'symbol' | 'price' | 'aiScore' | 'recommendation' | 'riskCategory' | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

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

  const toggleSort = (key: 'symbol' | 'price' | 'aiScore' | 'recommendation' | 'riskCategory') => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'symbol' || key === 'riskCategory' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (active: boolean) => {
    if (!active) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-emerald-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-emerald-400" />
    );
  };

  const sectors = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.allStocks.map((s) => s.sector))).sort();
  }, [data]);

  const activeCriteria = useMemo(() => {
    if (!data) return '';
    if (cat === 'all') return `All ${data.analyzedCount} liquid NSE stocks ranked by weighted AI Score`;
    return data.categories[cat].criteria;
  }, [data, cat]);

  const filteredRows: ScannerEntry[] = useMemo(() => {
    if (!data) return [];
    const base = cat === 'all' ? data.allStocks : data.categories[cat].items;
    const filtered = base.filter((s) => {
      if (search && !`${s.symbol} ${s.name}`.toLowerCase().includes(search.toLowerCase())) return false;
      if (sectorFilter !== 'ALL' && s.sector !== sectorFilter) return false;
      if (capFilter !== 'ALL' && s.marketCapCategory !== capFilter) return false;
      if (recFilter !== 'ALL' && s.recommendation !== recFilter) return false;
      if (riskFilter !== 'ALL' && s.riskCategory !== riskFilter) return false;
      if (s.aiScore < minScore) return false;
      return true;
    });
    if (!sortKey) return filtered;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'symbol') {
        const cmp = a.symbol.localeCompare(b.symbol);
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortKey === 'recommendation') {
        const va = SIGNAL_RANK[a.recommendation] ?? 0;
        const vb = SIGNAL_RANK[b.recommendation] ?? 0;
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      if (sortKey === 'riskCategory') {
        const va = RISK_RANK[a.riskCategory] ?? 99;
        const vb = RISK_RANK[b.riskCategory] ?? 99;
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      const va = a[sortKey] ?? -Infinity;
      const vb = b[sortKey] ?? -Infinity;
      return sortDir === 'asc' ? va - vb : vb - va;
    });
  }, [data, cat, search, sectorFilter, capFilter, recFilter, riskFilter, minScore, sortKey, sortDir]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h2 className="text-base font-bold text-white">NSE AI Stock Scanner &amp; Opportunity Screener</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {data
              ? `Scanned ${data.analyzedCount}/${data.universeCount} liquid NSE stocks · Lists are never artificially padded when fewer stocks qualify.`
              : 'Click Run Scanner to screen liquid NSE stocks across 7 quantitative categories.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={strategy}
            onChange={(e) => onStrategyChange(e.target.value as TradingStrategy)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="intraday">Intraday Strategy</option>
            <option value="swing">Swing Strategy (2–20d)</option>
            <option value="long_term">Long-Term (1–5+ yrs)</option>
          </select>
          <button
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Scanning NSE...' : 'Run Scanner'}
          </button>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_TABS.map((t) => {
          const count = data
            ? t.key === 'all'
              ? data.allStocks.length
              : data.categories[t.key].items.length
            : null;
          return (
            <button
              key={t.key}
              onClick={() => setCat(t.key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                cat === t.key
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              {t.label} {count !== null && <span className="ml-1 font-mono opacity-75">({count})</span>}
            </button>
          );
        })}
      </div>

      {/* Global Filters (Section 12) */}
      <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-800 bg-slate-900/50 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter NSE symbol..."
            className="w-full rounded-lg border border-slate-800 bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500"
          />
        </div>
        <select
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="ALL">All Sectors</option>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={capFilter}
          onChange={(e) => setCapFilter(e.target.value as any)}
          className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="ALL">All Market Caps</option>
          <option value="Large Cap">Large Cap</option>
          <option value="Mid Cap">Mid Cap</option>
          <option value="Small Cap">Small Cap</option>
        </select>
        <select
          value={recFilter}
          onChange={(e) => setRecFilter(e.target.value as any)}
          className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="ALL">All Signals</option>
          <option value="STRONG BUY">STRONG BUY</option>
          <option value="BUY">BUY</option>
          <option value="HOLD / WAIT">HOLD / WAIT</option>
          <option value="SELL / REDUCE">SELL / REDUCE</option>
          <option value="STRONG SELL">STRONG SELL</option>
          <option value="NO TRADE">NO TRADE</option>
        </select>
        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value as any)}
          className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
        >
          <option value="ALL">All Risk Levels</option>
          <option value="Low">Low Risk</option>
          <option value="Moderate">Moderate Risk</option>
          <option value="High">High Risk</option>
          <option value="Very High">Very High Risk</option>
        </select>
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-300">
          <Filter className="h-3.5 w-3.5 text-slate-500 shrink-0" />
          <span className="whitespace-nowrap">AI ≥ {minScore}</span>
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={minScore}
            onChange={(e) => setMinScore(Number(e.target.value))}
            className="w-full accent-emerald-500"
          />
        </div>
      </div>

      {/* Disclosed Screening Criteria */}
      {activeCriteria && (
        <div className="text-xs text-slate-400 px-1">
          <span className="font-semibold text-slate-300">Screening Criteria:</span> {activeCriteria}
        </div>
      )}

      {/* Results Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-x-auto">
        {loading && !data ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Scanning 40 liquid NSE stocks (fetching quotes, historical OHLCV, fundamentals, and news)... This takes ~15–25s on first load, then caches.
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No stocks match the current screening criteria &amp; filters. (We do not force artificial recommendations.)
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('symbol')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Symbol / Sector</span>
                    {renderSortIcon(sortKey === 'symbol')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('price')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer ml-auto"
                  >
                    <span>LTP</span>
                    {renderSortIcon(sortKey === 'price')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">1D %</th>
                <th className="px-3 py-3 text-right">52W Low / High</th>
                <th className="px-3 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => toggleSort('aiScore')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer mx-auto"
                  >
                    <span>AI Score</span>
                    {renderSortIcon(sortKey === 'aiScore')}
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('recommendation')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Signal</span>
                    {renderSortIcon(sortKey === 'recommendation')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">RSI(14)</th>
                <th className="px-3 py-3 text-right">P/E</th>
                <th className="px-3 py-3 text-right">RVOL</th>
                <th className="px-3 py-3">Setup / Status</th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('riskCategory')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <span>Risk</span>
                    {renderSortIcon(sortKey === 'riskCategory')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">SL / T1</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredRows.map((row) => (
                <tr
                  key={row.symbol}
                  onClick={() => onSelectStock(row.symbol)}
                  className="cursor-pointer transition hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3">
                    <div className="font-bold text-white">{row.symbol}</div>
                    <div className="text-[11px] text-slate-400">
                      {row.sector} · {row.marketCapCategory}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-slate-100">{fmtInr(row.price)}</td>
                  <td
                    className={`px-3 py-3 text-right font-mono font-semibold ${
                      row.changePercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {fmtPct(row.changePercent)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-[11px]">
                    <div className="text-red-400">L: {fmtInr(row.fiftyTwoWeekLow)}</div>
                    <div className="text-emerald-400">H: {fmtInr(row.fiftyTwoWeekHigh)}</div>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <span className="inline-block rounded bg-slate-800 px-2 py-0.5 font-mono font-bold text-white">
                      {row.aiScore}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <RecommendationBadge rec={row.recommendation} size="sm" />
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-300">{row.rsi14 ?? 'N/A'}</td>
                  <td className="px-3 py-3 text-right font-mono text-slate-300">
                    {row.peRatio !== null ? `${row.peRatio}x` : 'N/A'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-300">
                    {row.relativeVolume !== null ? `${row.relativeVolume}x` : 'N/A'}
                  </td>
                  <td className="px-3 py-3 text-slate-300">{row.breakoutStatus}</td>
                  <td className="px-3 py-3">
                    <RiskBadge risk={row.riskCategory} />
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-[11px]">
                    <div className="text-red-400">SL: {fmtInr(row.stopLoss)}</div>
                    <div className="text-emerald-400">T1: {fmtInr(row.target1)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
