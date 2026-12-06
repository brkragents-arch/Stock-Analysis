import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Briefcase,
  Calculator,
  FlaskConical,
  GitCompare,
  LineChart,
  Moon,
  Newspaper,
  Radar,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { api, StockSuggestion } from './api';
import { BacktestView } from './components/BacktestView';
import { CompareView } from './components/CompareView';
import { MarketOverviewBar } from './components/MarketOverviewBar';
import { NewsView } from './components/NewsView';
import { PortfolioWatchlistView } from './components/PortfolioWatchlistView';
import { RiskCalculatorView } from './components/RiskCalculatorView';
import { ScannerView } from './components/ScannerView';
import { StockAnalysisView } from './components/StockAnalysisView';
import { MarketEnvironment, ScannerResponse, StockAnalysisReport, TradingStrategy } from './types';

type NavTab = 'overview' | 'analysis' | 'scanner' | 'compare' | 'risk' | 'portfolio' | 'backtest' | 'news';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [strategy, setStrategy] = useState<TradingStrategy>('swing');
  const [searchInput, setSearchInput] = useState('');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('RELIANCE');

  // Recent searches (persisted in localStorage, max 5 shown as quick pills)
  const DEFAULT_RECENT = ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'SBIN'];
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('nse_pulse_recent_searches');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.slice(0, 5);
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_RECENT;
  });

  // Theme state (Dark / Light mode persisted in localStorage)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('nse_pulse_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  // Search autocomplete state
  const [universe, setUniverse] = useState<StockSuggestion[]>([]);
  const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
    try {
      localStorage.setItem('nse_pulse_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    api
      .getUniverse()
      .then((res) => {
        setUniverse(res.stocks);
        setSuggestions(res.stocks.slice(0, 8));
      })
      .catch(() => {});
  }, []);

  // Click outside to close suggestion dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Instant local filter + debounced live NSE autocomplete
  useEffect(() => {
    const q = searchInput.trim();
    if (!q) {
      setSuggestions(universe.slice(0, 8));
      setActiveSuggestionIdx(-1);
      setSearchingRemote(false);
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
    setActiveSuggestionIdx(0);

    let cancelled = false;
    setSearchingRemote(true);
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
          if (!cancelled) setSearchingRemote(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput, universe]);

  // Shared live state
  const [marketEnv, setMarketEnv] = useState<MarketEnvironment | null>(null);
  const [marketLoading, setMarketLoading] = useState(false);

  const [report, setReport] = useState<StockAnalysisReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const [scannerData, setScannerData] = useState<ScannerResponse | null>(null);
  const [scannerLoading, setScannerLoading] = useState(false);

  const [compareSymbols, setCompareSymbols] = useState<string[]>(['RELIANCE', 'TCS', 'HDFCBANK']);

  const fetchMarket = async () => {
    setMarketLoading(true);
    try {
      const env = await api.getMarketOverview();
      setMarketEnv(env);
    } catch {
      // handled in view
    } finally {
      setMarketLoading(false);
    }
  };

  const fetchAnalysis = async (sym: string, strat: TradingStrategy) => {
    setReportLoading(true);
    setReportError(null);
    try {
      const res = await api.analyzeStock(sym, strat);
      setReport(res);
    } catch (err: any) {
      setReportError(err?.message || `Failed to analyze ${sym}`);
    } finally {
      setReportLoading(false);
    }
  };

  const fetchScanner = async (strat: TradingStrategy) => {
    setScannerLoading(true);
    try {
      const res = await api.runScanner(strat);
      setScannerData(res);
    } catch {
      // handled gracefully
    } finally {
      setScannerLoading(false);
    }
  };

  useEffect(() => {
    fetchMarket();
    fetchAnalysis(selectedSymbol, strategy);
  }, []);

  const handleSelectStock = (sym: string) => {
    const clean = sym.trim().toUpperCase().replace(/\.NS$/i, '');
    if (!clean) return;
    setSelectedSymbol(clean);
    setRecentSearches((prev) => {
      const updated = [clean, ...prev.filter((s) => s !== clean)].slice(0, 5);
      try {
        localStorage.setItem('nse_pulse_recent_searches', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
    setActiveTab('analysis');
    fetchAnalysis(clean, strategy);
  };

  const handleStrategyChange = (newStrat: TradingStrategy) => {
    setStrategy(newStrat);
    if (selectedSymbol) {
      fetchAnalysis(selectedSymbol, newStrat);
    }
    if (scannerData) {
      fetchScanner(newStrat);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (showSuggestions && activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]) {
      handleSelectStock(suggestions[activeSuggestionIdx].symbol);
      setSearchInput('');
      setShowSuggestions(false);
      return;
    }
    if (!searchInput.trim()) return;
    handleSelectStock(searchInput);
    setSearchInput('');
    setShowSuggestions(false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Market Overview', icon: <Activity className="h-4 w-4" /> },
    { id: 'analysis', label: 'AI Stock Report', icon: <LineChart className="h-4 w-4" /> },
    { id: 'scanner', label: 'NSE Scanner', icon: <Radar className="h-4 w-4" /> },
    { id: 'compare', label: 'Compare', icon: <GitCompare className="h-4 w-4" /> },
    { id: 'risk', label: 'Risk Calculator', icon: <Calculator className="h-4 w-4" /> },
    { id: 'portfolio', label: 'Portfolio & Watchlist', icon: <Briefcase className="h-4 w-4" /> },
    { id: 'backtest', label: 'Backtest Lab', icon: <FlaskConical className="h-4 w-4" /> },
    { id: 'news', label: 'News & Sentiment', icon: <Newspaper className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-sky-600 font-bold text-slate-950 shadow-lg shadow-emerald-500/20">
              AI
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white">Stock Pulse AI</h1>
              <p className="text-[11px] text-slate-400">BUY / SELL / HOLD Decision System</p>
            </div>
          </div>

          {/* Search Any NSE Ticker with Live Autocomplete Suggestions */}
          <div ref={searchBoxRef} className="relative flex-1 max-w-md">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  value={searchInput}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search NSE symbol or company (RELIANCE, TCS, ZOMATO)..."
                  autoComplete="off"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
              >
                Analyze
              </button>
            </form>

            {showSuggestions && (
              <div className="absolute left-0 right-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  <span>{searchInput.trim() ? 'NSE Matching Stocks' : 'Popular NSE Stocks'}</span>
                  {searchingRemote && <span className="text-emerald-400">Searching NSE...</span>}
                </div>
                {suggestions.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-slate-400">
                    Press Enter to analyze &ldquo;{searchInput.trim().toUpperCase()}&rdquo; directly on NSE.
                  </div>
                ) : (
                  <ul className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
                    {suggestions.map((item, idx) => (
                      <li key={item.symbol}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectStock(item.symbol);
                            setSearchInput('');
                            setShowSuggestions(false);
                          }}
                          onMouseEnter={() => setActiveSuggestionIdx(idx)}
                          className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition cursor-pointer ${
                            idx === activeSuggestionIdx ? 'bg-slate-800' : 'hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-white">{item.symbol}</span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                {item.sector}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-slate-400 mt-0.5">{item.name}</div>
                          </div>
                          <span className="shrink-0 text-[10px] font-medium text-slate-500">
                            {item.marketCapCategory}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right Controls: Recent Search Pills + Light/Dark Mode Toggle */}
          <div className="flex items-center gap-2">
            <div className="hidden xl:flex items-center gap-1.5" title="Recent searches">
              {recentSearches.map((sym) => (
                <button
                  key={sym}
                  onClick={() => handleSelectStock(sym)}
                  className={`rounded-md border px-2 py-1 font-mono text-[11px] transition cursor-pointer ${
                    selectedSymbol === sym && activeTab === 'analysis'
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  {sym}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-indigo-400" />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Module Navigation Bar */}
        <div className="border-t border-slate-900 bg-slate-950/70">
          <div className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-4 py-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'scanner' && !scannerData && !scannerLoading) {
                    fetchScanner(strategy);
                  }
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 space-y-5">
        {activeTab === 'overview' && (
          <div className="space-y-5">
            <MarketOverviewBar data={marketEnv} loading={marketLoading} onRefresh={fetchMarket} />
            <div className="pt-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-200">Featured Deep Analysis — {selectedSymbol}</h2>
                <button
                  onClick={() => setActiveTab('analysis')}
                  className="text-xs font-medium text-emerald-400 hover:underline cursor-pointer"
                >
                  Open Full Report &amp; Charts →
                </button>
              </div>
              <StockAnalysisView
                report={report}
                loading={reportLoading}
                error={reportError}
                strategy={strategy}
                onStrategyChange={handleStrategyChange}
                onAddWatchlist={(sym) => api.addWatchlist(sym)}
                onLogHistory={(rep) =>
                  api.logRecommendation({
                    symbol: rep.meta.symbol,
                    strategy,
                    recommendation: rep.strategies[strategy].recommendation,
                    aiScore: rep.strategies[strategy].aiScore,
                    recordedPrice: rep.quote.price ?? 0,
                    stopLoss: rep.strategies[strategy].riskPlan.stopLoss,
                    target1: rep.strategies[strategy].riskPlan.target1,
                  })
                }
                onCompare={(sym) => {
                  setCompareSymbols((prev) => Array.from(new Set([sym, ...prev])).slice(0, 5));
                  setActiveTab('compare');
                }}
              />
            </div>
          </div>
        )}

        {activeTab === 'analysis' && (
          <StockAnalysisView
            report={report}
            loading={reportLoading}
            error={reportError}
            strategy={strategy}
            onStrategyChange={handleStrategyChange}
            onAddWatchlist={(sym) => api.addWatchlist(sym)}
            onLogHistory={(rep) =>
              api.logRecommendation({
                symbol: rep.meta.symbol,
                strategy,
                recommendation: rep.strategies[strategy].recommendation,
                aiScore: rep.strategies[strategy].aiScore,
                recordedPrice: rep.quote.price ?? 0,
                stopLoss: rep.strategies[strategy].riskPlan.stopLoss,
                target1: rep.strategies[strategy].riskPlan.target1,
              })
            }
            onCompare={(sym) => {
              setCompareSymbols((prev) => Array.from(new Set([sym, ...prev])).slice(0, 5));
              setActiveTab('compare');
            }}
          />
        )}

        {activeTab === 'scanner' && (
          <ScannerView
            data={scannerData}
            loading={scannerLoading}
            strategy={strategy}
            onStrategyChange={handleStrategyChange}
            onRefresh={() => fetchScanner(strategy)}
            onSelectStock={handleSelectStock}
          />
        )}

        {activeTab === 'compare' && (
          <CompareView initialSymbols={compareSymbols} strategy={strategy} onSelectStock={handleSelectStock} />
        )}

        {activeTab === 'risk' && <RiskCalculatorView activeReport={report} />}

        {activeTab === 'portfolio' && <PortfolioWatchlistView onSelectStock={handleSelectStock} />}

        {activeTab === 'backtest' && <BacktestView defaultSymbol={selectedSymbol} />}

        {activeTab === 'news' && <NewsView activeSymbol={selectedSymbol} />}
      </main>

      {/* Research & Risk Disclaimer Footer (Section 13 & 15) */}
      <footer className="border-t border-slate-900 bg-slate-950/90 py-3 px-4">
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>
              Research &amp; decision-support tool only — not a SEBI-registered investment adviser or automated order execution system.
            </span>
          </div>
          <span>Data: Google Finance · Groww.in (NSE OHLCV) · Screener.in (Fundamentals) · Moneycontrol.com (Delivery %, Industry P/E &amp; News).</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
