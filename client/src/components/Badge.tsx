import React from 'react';
import { MarketRegime, RecommendationType, RiskCategory } from '../types';

/**
 * Strictly follows Master Prompt Section 12 color specification:
 * Green = BUY, Red = SELL, Amber = HOLD, Grey = NO TRADE
 */
export const RecommendationBadge: React.FC<{ rec: RecommendationType; size?: 'sm' | 'md' | 'lg' }> = ({
  rec,
  size = 'md',
}) => {
  const styles: Record<RecommendationType, string> = {
    'STRONG BUY': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
    BUY: 'bg-green-500/20 text-green-300 border-green-500/50',
    'HOLD / WAIT': 'bg-amber-500/20 text-amber-300 border-amber-500/50',
    'SELL / REDUCE': 'bg-red-500/20 text-red-300 border-red-500/50',
    'STRONG SELL': 'bg-rose-600/25 text-rose-300 border-rose-500/60',
    'NO TRADE': 'bg-slate-600/25 text-slate-300 border-slate-500/50',
  };

  const sizeClass =
    size === 'lg'
      ? 'px-3.5 py-1.5 text-sm font-bold tracking-wide'
      : size === 'sm'
      ? 'px-2 py-0.5 text-[11px] font-semibold'
      : 'px-2.5 py-1 text-xs font-semibold';

  return (
    <span className={`inline-flex items-center rounded-md border ${styles[rec] || styles['NO TRADE']} ${sizeClass}`}>
      {rec}
    </span>
  );
};

export const RegimeBadge: React.FC<{ regime: MarketRegime }> = ({ regime }) => {
  const styles: Record<MarketRegime, string> = {
    'Strong Bullish': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    'Moderately Bullish': 'bg-green-500/15 text-green-300 border-green-500/35',
    Sideways: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    'Moderately Bearish': 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    'Strong Bearish': 'bg-red-500/20 text-red-300 border-red-500/40',
  };

  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${styles[regime]}`}>
      {regime}
    </span>
  );
};

export const RiskBadge: React.FC<{ risk: RiskCategory }> = ({ risk }) => {
  const styles: Record<RiskCategory, string> = {
    Low: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    Moderate: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    High: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    'Very High': 'bg-red-500/15 text-red-300 border-red-500/30',
  };
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${styles[risk]}`}>
      {risk} Risk
    </span>
  );
};

export function fmtInr(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}
