# Stock Pulse AI — AI-Powered NSE Stock Market Analyst & Decision System

An end-to-end National Stock Exchange of India (NSE) stock research, technical/fundamental analysis, opportunity scanner, risk management, and walk-forward backtesting platform.

## Architecture
- **Backend (`server/`)**: Node.js + Express + TypeScript
  - **Pluggable Market Data Adapter** (`server/src/adapters/marketDataAdapter.ts`): Defaults to free public NSE (`.NS`) quotes, intraday/daily OHLCV, financial statements, and live RSS/Yahoo Finance news. Structured behind `MarketDataAdapter` so Zerodha Kite, Upstox, or Angel One can be plugged in later.
  - **Technical Analysis Engine** (`server/src/engines/technicalEngine.ts`): SMA 20/50/100/200, EMA 9/20/50/200, Supertrend, ADX/DI, HH/HL structure, RSI(14), MACD(12,26,9), Stochastic, ROC, VWAP, OBV, RVOL, Accumulation/Distribution, Support/Resistance, Breakout/Breakdown, Candlestick patterns, Gap analysis, Fibonacci retracement, ATR(14).
  - **Fundamental Analysis Engine** (`server/src/engines/fundamentalEngine.ts`): Revenue/Profit growth, P/E vs Sector Median, P/B, PEG, ROE, Operating/EBITDA margins, Debt/Equity, Cash Flows, Interest Coverage, Shareholding, and transparent disclosure of unavailable public metrics.
  - **AI Decision Engine** (`server/src/engines/decisionEngine.ts`): Independent evaluation for **Intraday**, **Swing (2–20d)**, and **Long-Term (1–5+ yrs)** using weighted scoring (Technical 30%, Fundamental 25%, Valuation 15%, Sentiment 15%, Risk 15%), `NO TRADE` safeguard, SELL vs Short-Selling distinction, and ATR-aligned Risk Management (`Quantity = MaxRisk / |Entry - StopLoss|`).
  - **Stock Scanner** (`server/src/engines/scannerEngine.ts`): 7 quantitative screening categories across 40 liquid NSE leaders (NIFTY 50, NIFTY NEXT 50, Midcap/Smallcap).
  - **Walk-Forward Backtester** (`server/src/engines/backtestEngine.ts`): Real historical NSE backtests vs NIFTY 50 (`^NSEI`) with zero look-ahead bias (bar-t close signal -> bar-t+1 open execution), slippage, and Indian STT/brokerage costs.
- **Frontend (`client/`)**: React + Vite + TypeScript + Tailwind CSS + Recharts

## Running Locally

```powershell
# Start both backend (http://localhost:4000) and frontend (http://localhost:5173)
npm.cmd run dev
```

## Disclaimer
This application is a research and decision-support tool only — not a SEBI-registered investment adviser or automated order execution system. Public Yahoo Finance NSE feeds are delayed ~15 minutes during market hours.
