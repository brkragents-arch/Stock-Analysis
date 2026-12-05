import React, { useEffect, useRef, useState } from 'react';
import { api, StockSuggestion } from '../api';

interface Props {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
}

let cachedUniverse: StockSuggestion[] | null = null;

export const StockAutocompleteInput: React.FC<Props> = ({
  value,
  onChange,
  placeholder = 'NSE Symbol (e.g. TCS)',
  className = '',
}) => {
  const [universe, setUniverse] = useState<StockSuggestion[]>(cachedUniverse || []);
  const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (cachedUniverse) return;
    api
      .getUniverse()
      .then((res) => {
        cachedUniverse = res.stocks;
        setUniverse(res.stocks);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const q = value.trim();
    if (!q) {
      setSuggestions(universe.slice(0, 8));
      setActiveIdx(-1);
      setLoading(false);
      return;
    }

    const lower = q.toLowerCase();
    const local = universe
      .filter(
        (s) =>
          s.symbol.toLowerCase().includes(lower) ||
          s.name.toLowerCase().includes(lower) ||
          s.sector.toLowerCase().includes(lower)
      )
      .slice(0, 8);
    setSuggestions(local);
    setActiveIdx(0);

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .searchStocks(q)
        .then((res) => {
          if (!cancelled && Array.isArray(res.results) && res.results.length > 0) {
            setSuggestions(res.results);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, universe]);

  const selectItem = (sym: string) => {
    onChange(sym);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIdx >= 0 && suggestions[activeIdx]) {
      e.preventDefault();
      selectItem(suggestions[activeIdx].symbol);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <input
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value.toUpperCase());
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
      />
      {open && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 min-w-[260px] overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
            <span>{value.trim() ? 'NSE Suggestions' : 'Popular NSE Stocks'}</span>
            {loading && <span className="text-emerald-400">Searching...</span>}
          </div>
          <ul className="max-h-60 overflow-y-auto divide-y divide-slate-800/70">
            {suggestions.map((item, idx) => (
              <li key={item.symbol}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectItem(item.symbol);
                  }}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition cursor-pointer ${
                    idx === activeIdx ? 'bg-slate-800' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-white">{item.symbol}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {item.sector}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-slate-400 mt-0.5">{item.name}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
