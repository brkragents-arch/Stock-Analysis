import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2 } from 'lucide-react';
import { StockAnalysisReport } from '../types';
import { fmtInr } from './Badge';

interface Props {
  activeReport: StockAnalysisReport | null;
}

export const RiskCalculatorView: React.FC<Props> = ({ activeReport }) => {
  const [capital, setCapital] = useState(100000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [isIntraday, setIsIntraday] = useState(false);
  const [entry, setEntry] = useState<number>(activeReport?.quote.price ?? 1000);
  const [stopLoss, setStopLoss] = useState<number>(activeReport?.activeStrategy.riskPlan.stopLoss ?? 960);
  const [target1, setTarget1] = useState<number>(activeReport?.activeStrategy.riskPlan.target1 ?? 1080);
  const [target2, setTarget2] = useState<number>(activeReport?.activeStrategy.riskPlan.target2 ?? 1140);

  const prefillFromReport = () => {
    if (!activeReport?.quote.price) return;
    const rp = activeReport.activeStrategy.riskPlan;
    setEntry(activeReport.quote.price);
    if (rp.stopLoss) setStopLoss(rp.stopLoss);
    if (rp.target1) setTarget1(rp.target1);
    if (rp.target2) setTarget2(rp.target2);
    if (rp.direction === 'SHORT') setDirection('SHORT');
    else setDirection('LONG');
  };

  const calc = useMemo(() => {
    const maxRisk = capital * (riskPct / 100);
    const validStop = direction === 'LONG' ? stopLoss < entry : stopLoss > entry;
    const riskPerShare = validStop ? Math.abs(entry - stopLoss) : 0;
    const reward1 = direction === 'LONG' ? target1 - entry : entry - target1;
    const reward2 = direction === 'LONG' ? target2 - entry : entry - target2;

    const rr1 = riskPerShare > 0 && reward1 > 0 ? reward1 / riskPerShare : 0;
    const rr2 = riskPerShare > 0 && reward2 > 0 ? reward2 / riskPerShare : 0;

    let qty = riskPerShare > 0 ? Math.floor(maxRisk / riskPerShare) : 0;
    const maxAffordable = entry > 0 ? Math.floor(capital / entry) : 0;
    const capped = qty > maxAffordable;
    if (capped) qty = maxAffordable;

    const exposure = qty * entry;
    const exposurePct = capital > 0 ? (exposure / capital) * 100 : 0;
    const turnover = exposure * 2;
    const stt = isIntraday ? turnover * 0.00025 : turnover * 0.001;
    const brokerage = Math.min(40, turnover * 0.0003);
    const estCharges = stt + brokerage + turnover * 0.000035 + (brokerage + turnover * 0.000035) * 0.18;

    return {
      maxRisk,
      validStop,
      riskPerShare,
      rr1,
      rr2,
      qty,
      capped,
      exposure,
      exposurePct,
      estCharges,
      netProfitT1: qty * reward1 - estCharges,
      netProfitT2: qty * reward2 - estCharges,
      maxNetLoss: qty * riskPerShare + estCharges,
    };
  }, [capital, riskPct, direction, isIntraday, entry, stopLoss, target1, target2]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Calculator className="h-4 w-4 text-emerald-400" />
            NSE Risk / Reward &amp; Position Sizing Calculator
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Formula: <span className="font-mono text-slate-300">Quantity = Max Monetary Risk / |Entry − Stop-Loss|</span> (Default 1% capital risk)
          </p>
        </div>
        {activeReport && (
          <button
            onClick={prefillFromReport}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
          >
            Pre-fill from {activeReport.meta.symbol} ({fmtInr(activeReport.quote.price)})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Inputs */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-400">Trading Capital (₹)</span>
              <input
                type="number"
                value={capital}
                onChange={(e) => setCapital(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Risk per Trade (%)</span>
              <input
                type="number"
                step={0.25}
                min={0.25}
                max={5}
                value={riskPct}
                onChange={(e) => setRiskPct(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <span className="text-slate-400">Direction</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['LONG', 'SHORT'] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setDirection(d)}
                    className={`rounded-lg border py-2 font-semibold cursor-pointer ${
                      direction === d
                        ? d === 'LONG'
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                          : 'border-red-500/60 bg-red-500/20 text-red-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-slate-400">Product Type</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setIsIntraday(false)}
                  className={`rounded-lg border py-2 font-medium cursor-pointer ${
                    !isIntraday ? 'border-sky-500/60 bg-sky-500/15 text-sky-200' : 'border-slate-800 bg-slate-950 text-slate-400'
                  }`}
                >
                  Delivery
                </button>
                <button
                  onClick={() => setIsIntraday(true)}
                  className={`rounded-lg border py-2 font-medium cursor-pointer ${
                    isIntraday ? 'border-sky-500/60 bg-sky-500/15 text-sky-200' : 'border-slate-800 bg-slate-950 text-slate-400'
                  }`}
                >
                  Intraday
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-400">Entry Price (₹)</span>
              <input
                type="number"
                step={0.5}
                value={entry}
                onChange={(e) => setEntry(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Stop-Loss (₹)</span>
              <input
                type="number"
                step={0.5}
                value={stopLoss}
                onChange={(e) => setStopLoss(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-red-300"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-slate-400">Target 1 (₹)</span>
              <input
                type="number"
                step={0.5}
                value={target1}
                onChange={(e) => setTarget1(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-emerald-300"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Target 2 (₹)</span>
              <input
                type="number"
                step={0.5}
                value={target2}
                onChange={(e) => setTarget2(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-emerald-300"
              />
            </label>
          </div>
        </div>

        {/* Output Summary */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
          {!calc.validStop ? (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Invalid Stop-Loss: For {direction} trades, Stop-Loss must be {direction === 'LONG' ? 'below' : 'above'} Entry Price.
              </span>
            </div>
          ) : calc.rr1 < 1.5 ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Unattractive Risk/Reward (1 : {calc.rr1.toFixed(2)}). Disciplined trading requires at least 1 : 1.5 before entering.
              </span>
            </div>
          ) : (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Disciplined Risk/Reward verified (1 : {calc.rr1.toFixed(2)} to T1, 1 : {calc.rr2.toFixed(2)} to T2).
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Suggested Quantity</div>
              <div className="mt-1 font-mono text-xl font-bold text-white">{calc.qty} shares</div>
              {calc.capped && <div className="text-[10px] text-amber-400">Capped by available capital</div>}
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Max Monetary Risk</div>
              <div className="mt-1 font-mono text-xl font-bold text-red-400">{fmtInr(calc.maxRisk, 0)}</div>
              <div className="text-[10px] text-slate-500">Risk/sh: {fmtInr(calc.riskPerShare)}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Capital Exposure</div>
              <div className="mt-1 font-mono text-xl font-bold text-sky-300">{fmtInr(calc.exposure, 0)}</div>
              <div className="text-[10px] text-slate-500">{calc.exposurePct.toFixed(1)}% of capital</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Net Profit at Target 1</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-400">{fmtInr(calc.netProfitT1, 0)}</div>
              <div className="text-[10px] text-slate-500">R:R = 1 : {calc.rr1.toFixed(2)}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Net Profit at Target 2</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-400">{fmtInr(calc.netProfitT2, 0)}</div>
              <div className="text-[10px] text-slate-500">R:R = 1 : {calc.rr2.toFixed(2)}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Est. NSE Taxes &amp; Brokerage</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-200">{fmtInr(calc.estCharges)}</div>
              <div className="text-[10px] text-slate-500">Incl. STT, Exch, SEBI, GST</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
