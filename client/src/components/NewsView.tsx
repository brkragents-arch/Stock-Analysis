import React, { useEffect, useState } from 'react';
import { ExternalLink, Newspaper, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { StockAnalysisReport } from '../types';

interface Props {
  activeSymbol: string | null;
}

export const NewsView: React.FC<Props> = ({ activeSymbol }) => {
  const [scope, setScope] = useState<'market' | 'stock'>('market');
  const [data, setData] = useState<{ scope: string; sentiment: StockAnalysisReport['sentiment']; fetchedAt: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (targetScope: 'market' | 'stock') => {
    setLoading(true);
    try {
      const res = await api.getNews(targetScope === 'stock' && activeSymbol ? activeSymbol : undefined);
      setData(res);
    } catch {
      // non-fatal
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(scope);
  }, [scope, activeSymbol]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-amber-400" />
            NSE Market News, Corporate Announcements &amp; Sentiment
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {data ? data.sentiment.summary : 'Fetching verified financial RSS & Yahoo Finance feeds...'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setScope('market')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
              scope === 'market'
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-800 bg-slate-950 text-slate-400'
            }`}
          >
            NSE Market Feed
          </button>
          {activeSymbol && (
            <button
              onClick={() => setScope('stock')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                scope === 'stock'
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-800 bg-slate-950 text-slate-400'
              }`}
            >
              {activeSymbol} News
            </button>
          )}
          <button
            onClick={() => load(scope)}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {loading && !data ? (
          <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
            Loading live NSE headlines...
          </div>
        ) : !data || data.sentiment.articles.length === 0 ? (
          <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
            No recent verified headlines available.
          </div>
        ) : (
          data.sentiment.articles.map((art, i) => (
            <a
              key={i}
              href={art.link}
              target="_blank"
              rel="noreferrer"
              className="group rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-slate-700 hover:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 font-semibold ${
                      art.sentiment === 'Bullish'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : art.sentiment === 'Bearish'
                        ? 'bg-red-500/15 text-red-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {art.sentiment}
                  </span>
                  <span className="rounded bg-slate-800/80 px-2 py-0.5 text-slate-300">{art.category}</span>
                  {art.isSpeculative && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">Speculative</span>
                  )}
                </div>
                <ExternalLink className="h-3.5 w-3.5 text-slate-500 group-hover:text-emerald-400" />
              </div>
              <h3 className="mt-2 text-sm font-medium text-slate-100 group-hover:text-emerald-300 leading-snug">
                {art.title}
              </h3>
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                <span>{art.publisher}</span>
                <span>{new Date(art.publishedAt).toLocaleString('en-IN')}</span>
              </div>
            </a>
          ))
        )}
      </div>
    </div>
  );
};
