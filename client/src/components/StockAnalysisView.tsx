import React, { useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  GitCompare,
  History,
  Info,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StockAnalysisReport, TradingStrategy } from '../types';
import { fmtInr, fmtPct, RecommendationBadge, RiskBadge } from './Badge';

interface Props {
  report: StockAnalysisReport | null;
  loading: boolean;
  error: string | null;
  strategy: TradingStrategy;
  onStrategyChange: (s: TradingStrategy) => void;
  onAddWatchlist: (symbol: string) => void;
  onLogHistory: (report: StockAnalysisReport) => void;
  onCompare: (symbol: string) => void;
}

export const StockAnalysisView: React.FC<Props> = ({
  report,
  loading,
  error,
  strategy,
  onStrategyChange,
  onAddWatchlist,
  onLogHistory,
  onCompare,
}) => {
  const [subTab, setSubTab] = useState<'report' | 'charts' | 'fundamentals'>('report');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-10 text-center">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
        <p className="mt-3 text-sm text-slate-300">
          Fetching live NSE OHLCV, financial statements, technical indicators, and news sentiment...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-6 text-sm text-red-300 flex items-center gap-3">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
        Search any NSE symbol above (e.g. RELIANCE, TCS, HDFCBANK, HAL) or click a stock from the Scanner.
      </div>
    );
  }

  const evalStrat = report.strategies[strategy] || report.activeStrategy;
  const { technical, fundamental, quote, meta } = report;
  const isUp = (quote.changePercent ?? 0) >= 0;

  const triggerMsg = (msg: string) => {
    setActionMsg(msg);
    setTimeout(() => setActionMsg(null), 2500);
  };

  const pctFrom52WHigh =
    quote.price && quote.fiftyTwoWeekHigh && quote.fiftyTwoWeekHigh > 0
      ? ((quote.price - quote.fiftyTwoWeekHigh) / quote.fiftyTwoWeekHigh) * 100
      : null;
  const pctFrom52WLow =
    quote.price && quote.fiftyTwoWeekLow && quote.fiftyTwoWeekLow > 0
      ? ((quote.price - quote.fiftyTwoWeekLow) / quote.fiftyTwoWeekLow) * 100
      : null;
  const range52WPos =
    quote.price !== null &&
    quote.fiftyTwoWeekLow !== null &&
    quote.fiftyTwoWeekHigh !== null &&
    quote.fiftyTwoWeekHigh > quote.fiftyTwoWeekLow
      ? Math.max(
          0,
          Math.min(100, ((quote.price - quote.fiftyTwoWeekLow) / (quote.fiftyTwoWeekHigh - quote.fiftyTwoWeekLow)) * 100)
        )
      : null;

  // Exact Section 11 Stock Analysis Report table + 52-Week High & Low
  const reportRows: Array<[string, string]> = [
    ['Company name', meta.name],
    ['NSE symbol', `${meta.symbol} (${meta.sector} · ${meta.marketCapCategory})`],
    ['Current market price', `${fmtInr(quote.price)} (${fmtPct(quote.changePercent)})`],
    [
      '52-Week High / Low',
      `High: ${fmtInr(quote.fiftyTwoWeekHigh)} (${fmtPct(pctFrom52WHigh)}) · Low: ${fmtInr(
        quote.fiftyTwoWeekLow
      )} (${fmtPct(pctFrom52WLow)})`,
    ],
    [
      'Data timestamp',
      quote.marketTime
        ? `${new Date(quote.marketTime).toLocaleString('en-IN')} (${
            report.session && !report.session.isMarketOpen ? 'Latest NSE Close · EOD' : 'Delayed ~15m'
          })`
        : `${new Date(report.provenance.fetchedAt).toLocaleString('en-IN')}`,
    ],
    ['Market trend', `${technical.trend.overallTrend} · Broad NSE: ${report.marketEnvironmentRegime}`],
    ['RSI', technical.momentum.rsi14 !== null ? `${technical.momentum.rsi14} (${technical.momentum.rsiSignal})` : 'N/A'],
    [
      'MACD',
      technical.momentum.macd.macdLine !== null
        ? `${technical.momentum.macd.macdLine} / Sig ${technical.momentum.macd.signalLine} (${technical.momentum.macd.crossover})`
        : 'N/A',
    ],
    [
      'EMA 20 / 50 / 200',
      `${fmtInr(technical.trend.ema20)} / ${fmtInr(technical.trend.ema50)} / ${fmtInr(technical.trend.ema200)}`,
    ],
    [
      'Volume trend',
      `${technical.volume.volumeTrendLabel} · OBV: ${technical.volume.obvTrend}${
        technical.volume.deliveryVolumePct !== null ? ` · Delivery: ${technical.volume.deliveryVolumePct}%` : ''
      }`,
    ],
    ['Support', `S1: ${fmtInr(technical.priceAction.support1)} · S2: ${fmtInr(technical.priceAction.support2)}`],
    ['Resistance', `R1: ${fmtInr(technical.priceAction.resistance1)} · R2: ${fmtInr(technical.priceAction.resistance2)}`],
    [
      'P/E',
      fundamental.peRatio !== null
        ? `${fundamental.peRatio}x (Sector Avg ~${fundamental.sectorAveragePe ?? 'N/A'}x)`
        : 'N/A',
    ],
    [
      'ROE / ROCE',
      `ROE: ${fundamental.roe !== null ? `${fundamental.roe}%` : 'N/A'} · ROCE: ${
        fundamental.roce !== null ? `${fundamental.roce}%` : 'Unavailable (Public feed)'
      }`,
    ],
    [
      'Revenue growth',
      fundamental.revenueCagr3Y !== null
        ? `3Y CAGR: ${fundamental.revenueCagr3Y}% · YoY: ${fmtPct(fundamental.revenueGrowthYoY)}`
        : fmtPct(fundamental.revenueGrowthYoY),
    ],
    [
      'Debt-to-equity',
      fundamental.debtToEquity !== null ? `${fundamental.debtToEquity}x` : 'N/A / Financial Sector',
    ],
    ['AI score', `${evalStrat.aiScore} / 100`],
    ['Recommendation', evalStrat.recommendation],
    ['Confidence score', `${evalStrat.confidenceScore}%`],
    ['Entry range', evalStrat.riskPlan.entryRange],
    ['Target 1', fmtInr(evalStrat.riskPlan.target1)],
    ['Target 2', fmtInr(evalStrat.riskPlan.target2)],
    ['Stop-loss', fmtInr(evalStrat.riskPlan.stopLoss)],
    [
      'Risk/reward ratio',
      evalStrat.riskPlan.riskRewardRatio !== null ? `1 : ${evalStrat.riskPlan.riskRewardRatio}` : 'N/A',
    ],
    ['Suggested holding period', evalStrat.holdingPeriod],
  ];

  const scoreBars = [
    { label: 'Technical (30%)', val: evalStrat.scoreBreakdown.technical, color: 'bg-sky-500' },
    { label: 'Fundamental (25%)', val: evalStrat.scoreBreakdown.fundamental, color: 'bg-emerald-500' },
    { label: 'Valuation (15%)', val: evalStrat.scoreBreakdown.valuation, color: 'bg-violet-500' },
    { label: 'Sentiment (15%)', val: evalStrat.scoreBreakdown.sentiment, color: 'bg-amber-500' },
    { label: 'Risk Profile (15%)', val: evalStrat.scoreBreakdown.risk, color: 'bg-teal-500' },
  ];

  return (
    <div className="space-y-4">
      {/* Stock Header Banner */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-white">{meta.symbol}</h2>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{meta.sector}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-400">{meta.marketCapCategory}</span>
              {meta.isFnO && (
                <span className="rounded bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[11px] text-indigo-300">
                  NSE F&amp;O
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-400">{meta.name}</p>
            <div className="mt-3 flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-3xl font-bold text-white">{fmtInr(quote.price)}</span>
              <span className={`font-mono text-sm font-semibold ${isUp ? 'text-emerald-400' : 'text-red-400'}`}>
                {quote.change !== null ? `${quote.change > 0 ? '+' : ''}${quote.change.toFixed(2)}` : ''} (
                {fmtPct(quote.changePercent)})
              </span>
            </div>

            {/* 52-Week High / Low Visual Range Bar */}
            {(quote.fiftyTwoWeekLow !== null || quote.fiftyTwoWeekHigh !== null) && (
              <div className="mt-3 max-w-sm rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-slate-400">
                    52W Low: <strong className="text-red-400">{fmtInr(quote.fiftyTwoWeekLow)}</strong>
                  </span>
                  <span className="text-slate-400">
                    52W High: <strong className="text-emerald-400">{fmtInr(quote.fiftyTwoWeekHigh)}</strong>
                  </span>
                </div>
                <div className="relative mt-1.5 h-1.5 w-full rounded-full bg-slate-800">
                  {range52WPos !== null && (
                    <>
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500"
                        style={{ width: `${range52WPos}%` }}
                      />
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-3 rounded-full border-2 border-white bg-sky-400 shadow"
                        style={{ left: `${range52WPos}%` }}
                        title={`Current Price: ${fmtInr(quote.price)} (${range52WPos.toFixed(0)}% of 52W range)`}
                      />
                    </>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-slate-500">
                  <span>{fmtPct(pctFrom52WLow)} vs Low</span>
                  <span>{fmtPct(pctFrom52WHigh)} vs High</span>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col items-end gap-2.5">
            <div className="flex items-center gap-2.5">
              <RecommendationBadge rec={evalStrat.recommendation} size="lg" />
              <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-center">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">AI Score</div>
                <div className="font-mono text-lg font-bold text-white">{evalStrat.aiScore}/100</div>
              </div>
              <RiskBadge risk={evalStrat.riskPlan.riskCategory} />
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  onAddWatchlist(meta.symbol);
                  triggerMsg(`Added ${meta.symbol} to Watchlist`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-emerald-400" /> Watchlist
              </button>
              <button
                onClick={() => {
                  onLogHistory(report);
                  triggerMsg(`Logged ${meta.symbol} (${evalStrat.recommendation}) to Performance History`);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <History className="h-3.5 w-3.5 text-sky-400" /> Log Signal
              </button>
              <button
                onClick={() => onCompare(meta.symbol)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <GitCompare className="h-3.5 w-3.5 text-violet-400" /> Compare
              </button>
              <a
                href={`https://www.screener.in/company/${encodeURIComponent(meta.symbol)}/consolidated/`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-sky-300 hover:bg-slate-700"
              >
                Screener.in <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            {actionMsg && <span className="text-xs text-emerald-400">{actionMsg}</span>}
          </div>
        </div>

        {/* Independent Strategy Switcher (Section 7) */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Strategy Engine:</span>
            {(
              [
                ['intraday', 'Intraday (15m/VWAP)'],
                ['swing', 'Swing (2–20 Days)'],
                ['long_term', 'Long-Term (1–5+ Yrs)'],
              ] as Array<[TradingStrategy, string]>
            ).map(([key, label]) => {
              const s = report.strategies[key];
              const active = strategy === key;
              return (
                <button
                  key={key}
                  onClick={() => onStrategyChange(key)}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[11px] opacity-80">({s.aiScore})</span>
                </button>
              );
            })}
          </div>

          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
            {(
              [
                ['report', 'Full Report & Conclusion'],
                ['charts', 'Technical Charts'],
                ['fundamentals', 'Fundamentals'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setSubTab(k)}
                className={`rounded-md px-3 py-1.5 font-medium transition cursor-pointer ${
                  subTab === k ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Weighted Score Breakdown Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {scoreBars.map((b) => (
          <div key={b.label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">{b.label}</span>
              <span className="font-mono font-bold text-slate-100">{b.val}</span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div className={`h-full ${b.color}`} style={{ width: `${b.val}%` }} />
            </div>
          </div>
        ))}
      </div>

      {/* SELL Context Notice (Section 8 requirement) */}
      {evalStrat.sellContext && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-200 flex items-start gap-2.5">
          <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">SELL / Short-Selling Clarification: </span>
            {evalStrat.sellContext}
          </div>
        </div>
      )}

      {/* SUB-TAB 1: SECTION 11 REPORT + INVESTMENT CONCLUSION */}
      {subTab === 'report' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* 24-row Stock Analysis Report Table */}
          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
            <div className="border-b border-slate-800 px-4 py-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Stock Analysis Report ({evalStrat.timeframeLabel})</h3>
              <span className="text-[11px] text-slate-400">Position size based on ₹1L capital · 1% risk</span>
            </div>
            <div className="divide-y divide-slate-800/70">
              {reportRows.map(([param, val]) => (
                <div key={param} className="grid grid-cols-12 px-4 py-2 text-xs hover:bg-slate-800/30">
                  <div className="col-span-5 font-medium text-slate-400">{param}</div>
                  <div className="col-span-7 font-mono text-slate-100">
                    {param === 'Recommendation' ? (
                      <RecommendationBadge rec={evalStrat.recommendation} size="sm" />
                    ) : (
                      val
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Investment Conclusion & Risk Sizing */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white">Investment Conclusion</h3>
              <p className="text-xs leading-relaxed text-slate-300">{evalStrat.conclusion.summary}</p>

              <div>
                <h4 className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5 mb-1.5">
                  <TrendingUp className="h-3.5 w-3.5" /> Key Bullish Factors
                </h4>
                <ul className="space-y-1 text-xs text-slate-300">
                  {evalStrat.conclusion.bullishFactors.map((f, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-emerald-400">+</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-red-400 flex items-center gap-1.5 mb-1.5">
                  <TrendingDown className="h-3.5 w-3.5" /> Key Bearish Factors
                </h4>
                <ul className="space-y-1 text-xs text-slate-300">
                  {evalStrat.conclusion.bearishFactors.map((f, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-red-400">−</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-amber-400 flex items-center gap-1.5 mb-1.5">
                  <ShieldAlert className="h-3.5 w-3.5" /> Major Risks &amp; Invalidation
                </h4>
                <ul className="space-y-1 text-xs text-slate-300">
                  {[...evalStrat.conclusion.majorRisks, ...evalStrat.conclusion.invalidationConditions].map((f, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-amber-400">!</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 gap-2 border-t border-slate-800 pt-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                    Best Entry Conditions
                  </span>
                  {evalStrat.conclusion.bestEntryConditions.map((c, i) => (
                    <p key={i} className="text-xs text-slate-300 mt-0.5">
                      • {c}
                    </p>
                  ))}
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Exit Conditions
                  </span>
                  {evalStrat.conclusion.exitConditions.map((c, i) => (
                    <p key={i} className="text-xs text-slate-300 mt-0.5">
                      • {c}
                    </p>
                  ))}
                </div>
              </div>
            </div>

            {/* Position Sizing Snapshot */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-sm font-semibold text-white mb-2.5 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Default Risk Plan (₹1,00,000 · 1% Risk)
              </h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-slate-950/70 p-2.5 border border-slate-800">
                  <div className="text-slate-400">Suggested Qty</div>
                  <div className="font-mono text-base font-bold text-white">{evalStrat.riskPlan.suggestedQuantity} sh</div>
                </div>
                <div className="rounded-lg bg-slate-950/70 p-2.5 border border-slate-800">
                  <div className="text-slate-400">Capital Exposure</div>
                  <div className="font-mono text-base font-bold text-white">
                    {fmtInr(evalStrat.riskPlan.maxCapitalExposure, 0)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 p-2.5 border border-slate-800">
                  <div className="text-slate-400">ATR(14) Volatility</div>
                  <div className="font-mono text-sm font-semibold text-slate-200">
                    {fmtInr(evalStrat.riskPlan.atr14)} ({evalStrat.riskPlan.atrPercent ?? 'N/A'}%)
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 p-2.5 border border-slate-800">
                  <div className="text-slate-400">Est. NSE Charges</div>
                  <div className="font-mono text-sm font-semibold text-slate-200">
                    {fmtInr(evalStrat.riskPlan.estimatedCharges)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: TECHNICAL CHARTS */}
      {subTab === 'charts' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Price Action with EMA 20 / EMA 50 / SMA 200 &amp; Key S/R Levels
              </h3>
              <div className="flex flex-wrap gap-3 text-[11px] font-mono">
                <span className="text-sky-400">— Close</span>
                <span className="text-emerald-400">— EMA20</span>
                <span className="text-amber-400">— EMA50</span>
                <span className="text-purple-400">— SMA200</span>
              </div>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={technical.chartSeries} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 10 }} minTickGap={25} />
                  <YAxis domain={['auto', 'auto']} tick={{ fill: '#94a3b8', fontSize: 11 }} width={65} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Line type="monotone" dataKey="close" stroke="#38bdf8" dot={false} strokeWidth={2} name="Close" isAnimationActive={false} />
                  <Line type="monotone" dataKey="ema20" stroke="#10b981" dot={false} strokeWidth={1.4} name="EMA20" isAnimationActive={false} />
                  <Line type="monotone" dataKey="ema50" stroke="#f59e0b" dot={false} strokeWidth={1.4} name="EMA50" isAnimationActive={false} />
                  <Line type="monotone" dataKey="sma200" stroke="#a855f7" dot={false} strokeWidth={1.4} name="SMA200" isAnimationActive={false} />
                  {technical.priceAction.resistance1 && (
                    <ReferenceLine
                      y={technical.priceAction.resistance1}
                      stroke="#ef4444"
                      strokeDasharray="4 4"
                      label={{ value: `R1 ₹${technical.priceAction.resistance1}`, fill: '#f87171', fontSize: 10, position: 'insideTopRight' }}
                    />
                  )}
                  {technical.priceAction.support1 && (
                    <ReferenceLine
                      y={technical.priceAction.support1}
                      stroke="#22c55e"
                      strokeDasharray="4 4"
                      label={{ value: `S1 ₹${technical.priceAction.support1}`, fill: '#4ade80', fontSize: 10, position: 'insideBottomRight' }}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
            {/* Dedicated Volume Pane */}
            <div className="mt-3 pt-3 border-t border-slate-800/80">
              <div className="mb-1 text-[11px] font-medium text-slate-400">
                Volume — {technical.volume.volumeTrendLabel} · OBV: {technical.volume.obvTrend}
              </div>
              <div className="h-24 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={technical.chartSeries} margin={{ top: 2, right: 16, left: 0, bottom: 0 }}>
                    <XAxis dataKey="date" hide />
                    <YAxis hide />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '11px' }}
                    />
                    <Bar dataKey="volume" fill="#475569" name="Volume" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* RSI Chart */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h4 className="text-xs font-semibold text-slate-300 mb-2">
                RSI (14) — Current: <span className="font-mono text-white">{technical.momentum.rsi14 ?? 'N/A'}</span>
              </h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={technical.chartSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 10 }} minTickGap={30} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 10 }} width={35} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                    <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="3 3" />
                    <ReferenceLine y={30} stroke="#22c55e" strokeDasharray="3 3" />
                    <Line type="monotone" dataKey="rsi14" stroke="#38bdf8" dot={false} strokeWidth={1.8} name="RSI(14)" isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* MACD Chart */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h4 className="text-xs font-semibold text-slate-300 mb-2">
                MACD (12, 26, 9) — <span className="font-mono text-white">{technical.momentum.macd.crossover}</span>
              </h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={technical.chartSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 10 }} minTickGap={30} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} width={42} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                    <ReferenceLine y={0} stroke="#475569" />
                    <Line type="monotone" dataKey="macd" stroke="#10b981" dot={false} strokeWidth={1.7} name="MACD" isAnimationActive={false} />
                    <Line type="monotone" dataKey="macdSignal" stroke="#f59e0b" dot={false} strokeWidth={1.5} name="Signal" isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Indicator Details Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
              <div className="text-slate-400">Supertrend (10, 3)</div>
              <div className="font-mono font-semibold text-white">
                {technical.trend.supertrend.direction} ({fmtInr(technical.trend.supertrend.value)})
              </div>
              <div className="text-slate-500">Structure: {technical.trend.structure}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
              <div className="text-slate-400">ADX (14) &amp; DI</div>
              <div className="font-mono font-semibold text-white">
                ADX: {technical.trend.adx.adx ?? 'N/A'} ({technical.trend.adx.trendStrength})
              </div>
              <div className="text-slate-500 font-mono">
                +DI: {technical.trend.adx.plusDI ?? '—'} · -DI: {technical.trend.adx.minusDI ?? '—'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
              <div className="text-slate-400">Fibonacci (60D Swing)</div>
              <div className="font-mono text-slate-200">38.2%: {fmtInr(technical.priceAction.fibonacci.fib382)}</div>
              <div className="font-mono text-slate-200">50.0%: {fmtInr(technical.priceAction.fibonacci.fib500)}</div>
              <div className="font-mono text-slate-200">61.8%: {fmtInr(technical.priceAction.fibonacci.fib618)}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-1">
              <div className="text-slate-400">Candlesticks &amp; Gap</div>
              <div className="font-semibold text-slate-200">
                {technical.priceAction.candlestickPatterns.length
                  ? technical.priceAction.candlestickPatterns.join(', ')
                  : 'No major reversal candle'}
              </div>
              <div className="text-slate-500">
                Gap: {technical.priceAction.gapAnalysis.type} ({fmtPct(technical.priceAction.gapAnalysis.percent)})
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: FUNDAMENTAL DASHBOARD */}
      {subTab === 'fundamentals' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">Fundamental Classification</div>
              <div className="text-lg font-bold text-white mt-0.5">{fundamental.classification}</div>
            </div>
            <div className="flex gap-4 font-mono text-xs">
              <div className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2">
                <div className="text-slate-400">Fundamental Score</div>
                <div className="text-base font-bold text-emerald-400">{fundamental.fundamentalScore}/100</div>
              </div>
              <div className="rounded-lg bg-slate-950 border border-slate-800 px-3 py-2">
                <div className="text-slate-400">Valuation Score</div>
                <div className="text-base font-bold text-violet-400">{fundamental.valuationScore}/100</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[
              ['52-Week High', `${fmtInr(quote.fiftyTwoWeekHigh)} (${fmtPct(pctFrom52WHigh)})`],
              ['52-Week Low', `${fmtInr(quote.fiftyTwoWeekLow)} (${fmtPct(pctFrom52WLow)})`],
              ['Market Cap', fundamental.marketCapCr ? `₹${fundamental.marketCapCr.toLocaleString('en-IN')} Cr` : 'N/A'],
              ['P/E Ratio', fundamental.peRatio !== null ? `${fundamental.peRatio}x` : 'N/A'],
              ['Sector Median P/E', fundamental.sectorAveragePe ? `~${fundamental.sectorAveragePe}x` : 'N/A'],
              ['Price / Book (P/B)', fundamental.pbRatio !== null ? `${fundamental.pbRatio}x` : 'N/A'],
              ['PEG Ratio', fundamental.pegRatio !== null ? `${fundamental.pegRatio}` : 'N/A'],
              ['ROE', fundamental.roe !== null ? `${fundamental.roe}%` : 'N/A'],
              ['Operating Margin', fundamental.operatingMargin !== null ? `${fundamental.operatingMargin}%` : 'N/A'],
              ['EBITDA Margin', fundamental.ebitdaMargin !== null ? `${fundamental.ebitdaMargin}%` : 'N/A'],
              ['3Y Revenue CAGR', fmtPct(fundamental.revenueCagr3Y)],
              ['Net Profit Growth YoY', fmtPct(fundamental.netProfitGrowthYoY)],
              ['Debt-to-Equity', fundamental.debtToEquity !== null ? `${fundamental.debtToEquity}x` : 'N/A'],
              ['Interest Coverage', fundamental.interestCoverage !== null ? `${fundamental.interestCoverage}x` : 'N/A'],
              [
                'Free Cash Flow',
                fundamental.freeCashFlow !== null ? `₹${(fundamental.freeCashFlow / 1e7).toFixed(0)} Cr` : 'N/A',
              ],
              [
                'Operating Cash Flow',
                fundamental.operatingCashFlow !== null
                  ? `₹${(fundamental.operatingCashFlow / 1e7).toFixed(0)} Cr`
                  : 'N/A',
              ],
              [
                'Insider / Promoter %',
                fundamental.promoterHoldingPct !== null ? `${fundamental.promoterHoldingPct}%` : 'N/A',
              ],
              [
                'Institutional Holding %',
                fundamental.institutionalHoldingPct !== null ? `${fundamental.institutionalHoldingPct}%` : 'N/A',
              ],
            ].map(([label, val]) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
                <div className="text-[11px] text-slate-400">{label}</div>
                <div className="mt-1 font-mono text-sm font-semibold text-slate-100">{val}</div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5 text-xs text-slate-400 flex items-start gap-2">
            <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-300">Data Transparency &amp; Missing Metrics: </span>
              {report.provenance.missingMetrics.join(' · ')}. {report.provenance.corporateActionNote}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
