import { Candle, TechnicalAnalysis } from '../types/market.js';

function round2(n: number | null): number | null {
  if (n === null || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

export function calcSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function calcEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calcRSI(closes: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calcMACD(closes: number[]) {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine: Array<number | null> = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? (ema12[i] as number) - (ema26[i] as number) : null
  );

  const validMacd: number[] = [];
  const validIndices: number[] = [];
  macdLine.forEach((v, i) => {
    if (v !== null) {
      validMacd.push(v);
      validIndices.push(i);
    }
  });

  const signalCompact = calcEMA(validMacd, 9);
  const signalLine: Array<number | null> = new Array(closes.length).fill(null);
  const histogram: Array<number | null> = new Array(closes.length).fill(null);

  signalCompact.forEach((sig, idx) => {
    const origIdx = validIndices[idx];
    signalLine[origIdx] = sig;
    if (sig !== null && macdLine[origIdx] !== null) {
      histogram[origIdx] = (macdLine[origIdx] as number) - sig;
    }
  });

  return { macdLine, signalLine, histogram };
}

export function calcATR(candles: Candle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;

  const tr: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose)));
  }

  let atr = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  out[period] = atr;
  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }
  return out;
}

function calcSupertrend(candles: Candle[], period = 10, multiplier = 3) {
  const atrArr = calcATR(candles, period);
  if (candles.length <= period + 2) {
    return { value: null, direction: 'Unavailable' as const };
  }

  let finalUpper = 0;
  let finalLower = 0;
  let direction: 'Bullish' | 'Bearish' = 'Bullish';

  for (let i = period; i < candles.length; i++) {
    const atr = atrArr[i];
    if (atr === null) continue;
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (i === period) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      direction = candles[i].close >= hl2 ? 'Bullish' : 'Bearish';
      continue;
    }

    const prevClose = candles[i - 1].close;
    finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
    finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

    if (direction === 'Bullish' && candles[i].close < finalLower) {
      direction = 'Bearish';
    } else if (direction === 'Bearish' && candles[i].close > finalUpper) {
      direction = 'Bullish';
    }
  }

  return {
    value: round2(direction === 'Bullish' ? finalLower : finalUpper),
    direction,
  };
}

function calcADX(candles: Candle[], period = 14) {
  if (candles.length < period * 2 + 2) {
    return { adx: null, plusDI: null, minusDI: null, trendStrength: 'Unavailable' };
  }

  const plusDM: number[] = [0];
  const minusDM: number[] = [0];
  const tr: number[] = [candles[0].high - candles[0].low];

  for (let i = 1; i < candles.length; i++) {
    const upMove = candles[i].high - candles[i - 1].high;
    const downMove = candles[i - 1].low - candles[i].low;
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(
      Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - candles[i - 1].close),
        Math.abs(candles[i].low - candles[i - 1].close)
      )
    );
  }

  let smoothTR = tr.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let smoothPlusDM = plusDM.slice(1, period + 1).reduce((a, b) => a + b, 0);
  let smoothMinusDM = minusDM.slice(1, period + 1).reduce((a, b) => a + b, 0);

  const dxList: number[] = [];
  let lastPlusDI = 0;
  let lastMinusDI = 0;

  for (let i = period + 1; i < candles.length; i++) {
    smoothTR = smoothTR - smoothTR / period + tr[i];
    smoothPlusDM = smoothPlusDM - smoothPlusDM / period + plusDM[i];
    smoothMinusDM = smoothMinusDM - smoothMinusDM / period + minusDM[i];

    const pdi = smoothTR > 0 ? (100 * smoothPlusDM) / smoothTR : 0;
    const mdi = smoothTR > 0 ? (100 * smoothMinusDM) / smoothTR : 0;
    const dx = pdi + mdi > 0 ? (100 * Math.abs(pdi - mdi)) / (pdi + mdi) : 0;
    dxList.push(dx);
    lastPlusDI = pdi;
    lastMinusDI = mdi;
  }

  if (dxList.length < period) {
    return { adx: null, plusDI: round2(lastPlusDI), minusDI: round2(lastMinusDI), trendStrength: 'Unavailable' };
  }

  let adx = dxList.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxList.length; i++) {
    adx = (adx * (period - 1) + dxList[i]) / period;
  }

  const trendStrength =
    adx >= 40 ? 'Very Strong Trend' : adx >= 25 ? 'Strong Trend' : adx >= 18 ? 'Developing Trend' : 'Weak / Range-bound';

  return {
    adx: round2(adx),
    plusDI: round2(lastPlusDI),
    minusDI: round2(lastMinusDI),
    trendStrength,
  };
}

function calcStochastic(candles: Candle[], kPeriod = 14, dPeriod = 3) {
  if (candles.length < kPeriod + dPeriod) return { k: null, d: null };
  const kValues: number[] = [];
  for (let i = kPeriod - 1; i < candles.length; i++) {
    const slice = candles.slice(i - kPeriod + 1, i + 1);
    const highest = Math.max(...slice.map((c) => c.high));
    const lowest = Math.min(...slice.map((c) => c.low));
    const k = highest === lowest ? 50 : ((candles[i].close - lowest) / (highest - lowest)) * 100;
    kValues.push(k);
  }
  const latestK = kValues[kValues.length - 1];
  const latestD = kValues.slice(-dPeriod).reduce((a, b) => a + b, 0) / dPeriod;
  return { k: round2(latestK), d: round2(latestD) };
}

function calcRollingVWAP(candles: Candle[], lookback = 20): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - lookback + 1);
    let pv = 0;
    let vol = 0;
    for (let j = start; j <= i; j++) {
      const typical = (candles[j].high + candles[j].low + candles[j].close) / 3;
      pv += typical * candles[j].volume;
      vol += candles[j].volume;
    }
    out[i] = vol > 0 ? pv / vol : null;
  }
  return out;
}

function detectCandlestickPatterns(candles: Candle[]): string[] {
  const patterns: string[] = [];
  if (candles.length < 2) return patterns;

  const curr = candles[candles.length - 1];
  const prev = candles[candles.length - 2];

  const body = Math.abs(curr.close - curr.open);
  const range = curr.high - curr.low || 0.0001;
  const upperWick = curr.high - Math.max(curr.open, curr.close);
  const lowerWick = Math.min(curr.open, curr.close) - curr.low;

  if (body / range < 0.1) patterns.push('Doji (Indecision)');
  if (lowerWick > body * 2 && upperWick < body * 0.5 && curr.close > curr.open) {
    patterns.push('Bullish Hammer');
  }
  if (upperWick > body * 2 && lowerWick < body * 0.5 && curr.close < curr.open) {
    patterns.push('Shooting Star (Bearish Rejection)');
  }
  if (
    prev.close < prev.open &&
    curr.close > curr.open &&
    curr.open <= prev.close &&
    curr.close >= prev.open
  ) {
    patterns.push('Bullish Engulfing');
  }
  if (
    prev.close > prev.open &&
    curr.close < curr.open &&
    curr.open >= prev.close &&
    curr.close <= prev.open
  ) {
    patterns.push('Bearish Engulfing');
  }
  return patterns;
}

function detectMarketStructure(candles: Candle[]) {
  if (candles.length < 40) return 'Insufficient data' as const;
  const recent = candles.slice(-40);
  const firstHalf = recent.slice(0, 20);
  const secondHalf = recent.slice(20);
  const high1 = Math.max(...firstHalf.map((c) => c.high));
  const low1 = Math.min(...firstHalf.map((c) => c.low));
  const high2 = Math.max(...secondHalf.map((c) => c.high));
  const low2 = Math.min(...secondHalf.map((c) => c.low));

  if (high2 > high1 * 1.005 && low2 > low1 * 1.005) return 'Higher Highs / Higher Lows' as const;
  if (high2 < high1 * 0.995 && low2 < low1 * 0.995) return 'Lower Highs / Lower Lows' as const;
  return 'Consolidation / Mixed' as const;
}

export function computeTechnicalAnalysis(candles: Candle[]): TechnicalAnalysis {
  if (candles.length < 30) {
    return {
      trend: {
        sma20: null,
        sma50: null,
        sma100: null,
        sma200: null,
        ema9: null,
        ema20: null,
        ema50: null,
        ema200: null,
        supertrend: { value: null, direction: 'Unavailable' },
        adx: { adx: null, plusDI: null, minusDI: null, trendStrength: 'Unavailable' },
        structure: 'Insufficient data',
        overallTrend: 'Unavailable',
      },
      momentum: {
        rsi14: null,
        rsiSignal: 'Unavailable',
        macd: { macdLine: null, signalLine: null, histogram: null, crossover: 'Unavailable' },
        stochastic: { k: null, d: null },
        roc12: null,
      },
      volume: {
        vwap: null,
        obv: null,
        obvTrend: 'Unavailable',
        relativeVolume: null,
        deliveryVolumePct: null,
        deliveryVolumeNote: 'Unavailable on free public feed (requires NSE Bhavcopy / Broker API)',
        adLineTrend: 'Unavailable',
        volumeTrendLabel: 'Insufficient data',
      },
      priceAction: {
        support1: null,
        support2: null,
        resistance1: null,
        resistance2: null,
        breakoutStatus: 'Unavailable',
        candlestickPatterns: [],
        gapAnalysis: { type: 'No Gap', percent: 0 },
        fibonacci: { swingHigh: null, swingLow: null, fib382: null, fib500: null, fib618: null },
        atr14: null,
        atrPercent: null,
      },
      bullishSignals: [],
      bearishSignals: [],
      neutralSignals: ['Insufficient historical OHLCV data (<30 sessions) for reliable technical scoring.'],
      score: 50,
      chartSeries: [],
    };
  }

  const closes = candles.map((c) => c.close);
  const lastIdx = candles.length - 1;
  const last = candles[lastIdx];
  const prev = candles[lastIdx - 1];

  const sma20Arr = calcSMA(closes, 20);
  const sma50Arr = calcSMA(closes, 50);
  const sma100Arr = calcSMA(closes, 100);
  const sma200Arr = calcSMA(closes, 200);
  const ema9Arr = calcEMA(closes, 9);
  const ema20Arr = calcEMA(closes, 20);
  const ema50Arr = calcEMA(closes, 50);
  const ema200Arr = calcEMA(closes, 200);
  const rsiArr = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const atrArr = calcATR(candles, 14);
  const vwapArr = calcRollingVWAP(candles, 20);
  const supertrend = calcSupertrend(candles, 10, 3);
  const adx = calcADX(candles, 14);
  const stochastic = calcStochastic(candles, 14, 3);
  const structure = detectMarketStructure(candles);

  const sma20 = round2(sma20Arr[lastIdx]);
  const sma50 = round2(sma50Arr[lastIdx]);
  const sma100 = round2(sma100Arr[lastIdx]);
  const sma200 = round2(sma200Arr[lastIdx]);
  const ema9 = round2(ema9Arr[lastIdx]);
  const ema20 = round2(ema20Arr[lastIdx]);
  const ema50 = round2(ema50Arr[lastIdx]);
  const ema200 = round2(ema200Arr[lastIdx]);
  const rsi14 = round2(rsiArr[lastIdx]);
  const atr14 = round2(atrArr[lastIdx]);
  const atrPercent = atr14 !== null && last.close > 0 ? round2((atr14 / last.close) * 100) : null;
  const vwap = round2(vwapArr[lastIdx]);

  // ROC 12
  const roc12 =
    candles.length > 12 && closes[lastIdx - 12] > 0
      ? round2(((last.close - closes[lastIdx - 12]) / closes[lastIdx - 12]) * 100)
      : null;

  // OBV & A/D Line
  let obv = 0;
  const obvSeries: number[] = [0];
  let adLine = 0;
  const adSeries: number[] = [0];
  for (let i = 1; i < candles.length; i++) {
    if (candles[i].close > candles[i - 1].close) obv += candles[i].volume;
    else if (candles[i].close < candles[i - 1].close) obv -= candles[i].volume;
    obvSeries.push(obv);

    const c = candles[i];
    const hl = c.high - c.low;
    const mfm = hl > 0 ? ((c.close - c.low) - (c.high - c.close)) / hl : 0;
    adLine += mfm * c.volume;
    adSeries.push(adLine);
  }

  const obv20Ago = obvSeries[Math.max(0, obvSeries.length - 20)];
  const obvTrend = obv > obv20Ago * 1.02 ? 'Rising' : obv < obv20Ago * 0.98 ? 'Falling' : 'Flat';
  const ad20Ago = adSeries[Math.max(0, adSeries.length - 20)];
  const adLineTrend = adLine > ad20Ago ? 'Accumulation' : adLine < ad20Ago ? 'Distribution' : 'Neutral';

  // Relative Volume (latest vs 20-day avg)
  const volSlice = candles.slice(-21, -1).map((c) => c.volume);
  const avgVol20 = volSlice.length > 0 ? volSlice.reduce((a, b) => a + b, 0) / volSlice.length : 0;
  const relativeVolume = avgVol20 > 0 ? round2(last.volume / avgVol20) : null;

  // Support & Resistance (20-day and 60-day swings)
  const recent20 = candles.slice(-21, -1);
  const recent60 = candles.slice(-61, -1);
  const support1 = round2(Math.min(...recent20.map((c) => c.low)));
  const resistance1 = round2(Math.max(...recent20.map((c) => c.high)));
  const support2 = round2(Math.min(...recent60.map((c) => c.low)));
  const resistance2 = round2(Math.max(...recent60.map((c) => c.high)));

  // Fibonacci on 60-session swing
  const swingHigh = round2(Math.max(...candles.slice(-60).map((c) => c.high)));
  const swingLow = round2(Math.min(...candles.slice(-60).map((c) => c.low)));
  const fibRange = swingHigh !== null && swingLow !== null ? swingHigh - swingLow : 0;
  const fibonacci = {
    swingHigh,
    swingLow,
    fib382: swingHigh !== null ? round2(swingHigh - fibRange * 0.382) : null,
    fib500: swingHigh !== null ? round2(swingHigh - fibRange * 0.5) : null,
    fib618: swingHigh !== null ? round2(swingHigh - fibRange * 0.618) : null,
  };

  // Breakout / Breakdown status
  let breakoutStatus: TechnicalAnalysis['priceAction']['breakoutStatus'] = 'Range Bound';
  if (resistance1 !== null && last.close > resistance1) {
    breakoutStatus = 'Bullish Breakout';
  } else if (support1 !== null && last.close < support1) {
    breakoutStatus = 'Bearish Breakdown';
  } else if (resistance1 !== null && (resistance1 - last.close) / last.close <= 0.02) {
    breakoutStatus = 'Near Resistance';
  } else if (support1 !== null && (last.close - support1) / last.close <= 0.02) {
    breakoutStatus = 'Near Support';
  }

  // Gap analysis
  const gapPct = prev.close > 0 ? ((last.open - prev.close) / prev.close) * 100 : 0;
  const gapAnalysis = {
    type: gapPct >= 1 ? ('Gap Up' as const) : gapPct <= -1 ? ('Gap Down' as const) : ('No Gap' as const),
    percent: round2(gapPct) || 0,
  };

  // MACD crossover
  const mCurr = macd.macdLine[lastIdx];
  const sCurr = macd.signalLine[lastIdx];
  const mPrev = macd.macdLine[lastIdx - 1];
  const sPrev = macd.signalLine[lastIdx - 1];
  let macdCross: TechnicalAnalysis['momentum']['macd']['crossover'] = 'Unavailable';
  if (mCurr !== null && sCurr !== null && mPrev !== null && sPrev !== null) {
    if (mPrev <= sPrev && mCurr > sCurr) macdCross = 'Bullish Crossover';
    else if (mPrev >= sPrev && mCurr < sCurr) macdCross = 'Bearish Crossover';
    else if (mCurr > sCurr) macdCross = 'Bullish';
    else macdCross = 'Bearish';
  }

  const rsiSignal: TechnicalAnalysis['momentum']['rsiSignal'] =
    rsi14 === null
      ? 'Unavailable'
      : rsi14 >= 70
      ? 'Overbought'
      : rsi14 >= 55
      ? 'Bullish'
      : rsi14 >= 45
      ? 'Neutral'
      : rsi14 >= 30
      ? 'Bearish'
      : 'Oversold';

  // Multi-indicator technical scoring (0–100) — never relying on a single indicator
  let score = 50;
  const bullishSignals: string[] = [];
  const bearishSignals: string[] = [];
  const neutralSignals: string[] = [];

  // 1. Moving Average alignment (up to ±18)
  if (ema20 !== null && ema50 !== null) {
    if (last.close > ema20 && ema20 > ema50) {
      score += 10;
      bullishSignals.push(`Price (₹${last.close.toFixed(2)}) trading above EMA20 (₹${ema20}) and EMA50 (₹${ema50})`);
    } else if (last.close < ema20 && ema20 < ema50) {
      score -= 10;
      bearishSignals.push(`Price below EMA20 (₹${ema20}) and EMA50 (₹${ema50}) — bearish alignment`);
    } else {
      neutralSignals.push(`Price consolidating near EMA20 (₹${ema20}) / EMA50 (₹${ema50})`);
    }
  }
  if (ema200 !== null) {
    if (last.close > ema200) {
      score += 8;
      bullishSignals.push(`Above long-term EMA200 (₹${ema200})`);
    } else {
      score -= 8;
      bearishSignals.push(`Below long-term EMA200 (₹${ema200})`);
    }
  }

  // 2. Supertrend & Structure (±10)
  if (supertrend.direction === 'Bullish') {
    score += 6;
    bullishSignals.push(`Supertrend bullish support at ₹${supertrend.value}`);
  } else if (supertrend.direction === 'Bearish') {
    score -= 6;
    bearishSignals.push(`Supertrend bearish resistance at ₹${supertrend.value}`);
  }

  if (structure === 'Higher Highs / Higher Lows') {
    score += 4;
    bullishSignals.push('Price structure forming Higher Highs & Higher Lows');
  } else if (structure === 'Lower Highs / Lower Lows') {
    score -= 4;
    bearishSignals.push('Price structure forming Lower Highs & Lower Lows');
  }

  // 3. Momentum: RSI & MACD (±12)
  if (rsi14 !== null) {
    if (rsi14 >= 55 && rsi14 <= 68) {
      score += 6;
      bullishSignals.push(`RSI(14) at ${rsi14} shows healthy bullish momentum without extreme overbought risk`);
    } else if (rsi14 > 74) {
      score -= 3;
      neutralSignals.push(`RSI(14) at ${rsi14} is overbought — watch for pullback before fresh entry`);
    } else if (rsi14 < 30) {
      score -= 2;
      neutralSignals.push(`RSI(14) at ${rsi14} is oversold — potential mean-reversion bounce, awaiting confirmation`);
    } else if (rsi14 < 45) {
      score -= 6;
      bearishSignals.push(`RSI(14) at ${rsi14} reflects weak/bearish momentum`);
    }
  }

  if (macdCross === 'Bullish Crossover') {
    score += 8;
    bullishSignals.push('Fresh MACD bullish crossover above signal line');
  } else if (macdCross === 'Bullish') {
    score += 4;
    bullishSignals.push('MACD positive above signal line');
  } else if (macdCross === 'Bearish Crossover') {
    score -= 8;
    bearishSignals.push('Fresh MACD bearish crossover below signal line');
  } else if (macdCross === 'Bearish') {
    score -= 4;
    bearishSignals.push('MACD trading below signal line');
  }

  // 4. Volume & VWAP confirmation (±10)
  if (vwap !== null) {
    if (last.close > vwap) {
      score += 3;
      bullishSignals.push(`Trading above 20-session VWAP (₹${vwap})`);
    } else {
      score -= 3;
      bearishSignals.push(`Trading below 20-session VWAP (₹${vwap})`);
    }
  }
  if (relativeVolume !== null && relativeVolume >= 1.4) {
    if (last.close >= prev.close) {
      score += 5;
      bullishSignals.push(`Strong volume expansion (${relativeVolume}x 20-day avg) on up-move`);
    } else {
      score -= 5;
      bearishSignals.push(`Heavy volume distribution (${relativeVolume}x 20-day avg) on down-move`);
    }
  }
  if (obvTrend === 'Rising' && adLineTrend === 'Accumulation') {
    score += 3;
    bullishSignals.push('OBV and Accumulation/Distribution confirm institutional buying');
  } else if (obvTrend === 'Falling' && adLineTrend === 'Distribution') {
    score -= 3;
    bearishSignals.push('OBV and Accumulation/Distribution indicate distribution');
  }

  // 5. Breakout / Breakdown (±6)
  if (breakoutStatus === 'Bullish Breakout') {
    score += 6;
    bullishSignals.push(`20-day resistance breakout above ₹${resistance1}`);
  } else if (breakoutStatus === 'Bearish Breakdown') {
    score -= 6;
    bearishSignals.push(`20-day support breakdown below ₹${support1}`);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  const overallTrend: TechnicalAnalysis['trend']['overallTrend'] =
    score >= 72
      ? 'Strong Uptrend'
      : score >= 58
      ? 'Uptrend'
      : score >= 42
      ? 'Sideways'
      : score >= 28
      ? 'Downtrend'
      : 'Strong Downtrend';

  const volumeTrendLabel =
    relativeVolume === null
      ? 'Unavailable'
      : relativeVolume >= 1.5
      ? `High Expansion (${relativeVolume}x avg)`
      : relativeVolume >= 1.1
      ? `Above Average (${relativeVolume}x avg)`
      : relativeVolume >= 0.8
      ? `Normal (${relativeVolume}x avg)`
      : `Low / Drying Up (${relativeVolume}x avg)`;

  // Build chart series (last 120 sessions for interactive UI)
  const startChart = Math.max(0, candles.length - 120);
  const chartSeries = candles.slice(startChart).map((c, offset) => {
    const idx = startChart + offset;
    return {
      date: c.date.slice(0, 10),
      open: round2(c.open)!,
      high: round2(c.high)!,
      low: round2(c.low)!,
      close: round2(c.close)!,
      volume: c.volume,
      ema20: round2(ema20Arr[idx]),
      ema50: round2(ema50Arr[idx]),
      sma200: round2(sma200Arr[idx]),
      vwap: round2(vwapArr[idx]),
      rsi14: round2(rsiArr[idx]),
      macd: round2(macd.macdLine[idx]),
      macdSignal: round2(macd.signalLine[idx]),
    };
  });

  return {
    trend: {
      sma20,
      sma50,
      sma100,
      sma200,
      ema9,
      ema20,
      ema50,
      ema200,
      supertrend,
      adx,
      structure,
      overallTrend,
    },
    momentum: {
      rsi14,
      rsiSignal,
      macd: {
        macdLine: round2(mCurr),
        signalLine: round2(sCurr),
        histogram: round2(macd.histogram[lastIdx]),
        crossover: macdCross,
      },
      stochastic,
      roc12,
    },
    volume: {
      vwap,
      obv: Math.round(obv),
      obvTrend,
      relativeVolume,
      deliveryVolumePct: null,
      deliveryVolumeNote: 'Unavailable via Yahoo Finance (connect NSE Bhavcopy / Broker API for delivery %)',
      adLineTrend,
      volumeTrendLabel,
    },
    priceAction: {
      support1,
      support2,
      resistance1,
      resistance2,
      breakoutStatus,
      candlestickPatterns: detectCandlestickPatterns(candles),
      gapAnalysis,
      fibonacci,
      atr14,
      atrPercent,
    },
    bullishSignals,
    bearishSignals,
    neutralSignals,
    score,
    chartSeries,
  };
}
