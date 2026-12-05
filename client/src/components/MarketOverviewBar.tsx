import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Clock,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { IndexSnapshot, MarketEnvironment } from '../types';
import { fmtPct, RegimeBadge } from './Badge';

interface Props {
  data: MarketEnvironment | null;
  loading: boolean;
  onRefresh: () => void;
}

const IndexCard: React.FC<{ item: IndexSnapshot; prefix?: string }> = ({ item, prefix = '' }) => {
  const isUp = (item.changePercent ?? 0) >= 0;
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 transition hover:border-slate-700">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-400">{item.name}</span>
        <span
          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
            item.trend === 'Bullish'
              ? 'bg-emerald-500/15 text-emerald-300'
              : item.trend === 'Bearish'
              ? 'bg-red-500/15 text-red-300'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          {item.trend}
        </span>
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-2">
        <span className="font-mono text-lg font-bold text-slate-100">
          {item.price !== null
            ? `${prefix}${item.price.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
            : 'N/A'}
        </span>
        {item.changePercent !== null && (
          <span
            className={`inline-flex items-center font-mono text-xs font-semibold ${
              isUp ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {isUp ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {fmtPct(item.changePercent)}
          </span>
        )}
      </div>
      {(item.sma20 || item.sma50) && (
        <div className="mt-1.5 flex gap-3 text-[11px] text-slate-500 font-mono">
          <span>SMA20: {item.sma20?.toLocaleString('en-IN') ?? '—'}</span>
          <span>SMA50: {item.sma50?.toLocaleString('en-IN') ?? '—'}</span>
        </div>
      )}
    </div>
  );
};

export const MarketOverviewBar: React.FC<Props> = ({ data, loading, onRefresh }) => {
  if (loading && !data) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
        Loading live NSE Market Environment (NIFTY 50, BANK NIFTY, India VIX, Sector Rotation)...
      </div>
    );
  }

  if (!data) return null;

  const sectorChartData = data.sectors
    .filter((s) => s.changePercent1D !== null)
    .map((s) => ({
      sector: s.sector,
      change1D: s.changePercent1D ?? 0,
      rs1M: s.relativeStrengthVsNifty ?? 0,
      trend: s.trend,
    }))
    .sort((a, b) => b.change1D - a.change1D);

  return (
    <div className="space-y-4">
      {/* Regime Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900/95 to-slate-900/80 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <Activity className="h-4 w-4 text-emerald-400" />
            <span className="text-sm font-semibold text-slate-200">NSE Market Environment</span>
            <RegimeBadge regime={data.regime} />
            <span className="font-mono text-xs text-slate-400">Regime Score: {data.regimeScore}/100</span>
          </div>
          <p className="text-xs text-slate-400">{data.regimeSummary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {data.session && (
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                data.session.isMarketOpen
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
              }`}
              title={data.session.analysisModeNote}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{data.session.label}</span>
            </div>
          )}
          <button
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {data.session && !data.session.isMarketOpen && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200 flex items-center justify-between gap-2">
          <span>
            <strong className="text-indigo-100">Off-Hours / EOD Analysis Active:</strong> {data.session.analysisModeNote}
          </span>
          <span className="font-mono text-[11px] text-indigo-300 shrink-0">{data.session.istTime}</span>
        </div>
      )}

      {/* Macro & Index Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <IndexCard item={data.nifty50} />
        <IndexCard item={data.bankNifty} />
        <IndexCard item={data.indiaVix} />
        <IndexCard item={data.usdInr} prefix="₹" />
        <IndexCard item={data.brentCrude} prefix="$" />
        {/* Breadth card */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">NSE Universe Breadth</span>
            <Globe className="h-3.5 w-3.5 text-slate-500" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono text-lg font-bold text-slate-100">
              {data.breadth.ratio !== null ? `${data.breadth.ratio}x` : 'N/A'}
            </span>
            <span className="font-mono text-xs text-slate-400">
              <span className="text-emerald-400">{data.breadth.advances}A</span> /{' '}
              <span className="text-red-400">{data.breadth.declines}D</span>
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800 flex">
            <div
              className="bg-emerald-500 h-full"
              style={{
                width: `${
                  data.breadth.universeSampled > 0
                    ? (data.breadth.advances / data.breadth.universeSampled) * 100
                    : 50
                }%`,
              }}
            />
            <div
              className="bg-red-500 h-full"
              style={{
                width: `${
                  data.breadth.universeSampled > 0
                    ? (data.breadth.declines / data.breadth.universeSampled) * 100
                    : 50
                }%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Sector Performance & Macro Notes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-200">NSE Sectoral Performance (1D % Change)</h3>
            </div>
            <span className="text-[11px] text-slate-400">Relative strength vs NIFTY 50 in tooltip</span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sectorChartData} margin={{ top: 5, right: 12, left: -12, bottom: 5 }}>
                <XAxis dataKey="sector" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value: any, name: any) => {
                    const num = typeof value === 'number' ? value : Number(value || 0);
                    return [
                      `${num > 0 ? '+' : ''}${num.toFixed(2)}%`,
                      name === 'change1D' ? '1D Change' : '1M RS vs NIFTY',
                    ];
                  }}
                />
                <Bar dataKey="change1D" radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={42}>
                  {sectorChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.change1D >= 0 ? '#10b981' : '#ef4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-200 mb-2.5 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              Macro & Institutional Context
            </h3>
            <ul className="space-y-2 text-xs text-slate-300">
              {data.macroNotes.map((note, idx) => (
                <li key={idx} className="flex gap-2 leading-relaxed">
                  <span className="text-emerald-400">•</span>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-800 text-[11px] text-slate-500">
            Source: {data.provenance.source}
          </div>
        </div>
      </div>
    </div>
  );
};
