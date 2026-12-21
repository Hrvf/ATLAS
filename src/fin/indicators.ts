/**
 * Technical indicators computed from real historical bars.
 * Every function returns an array aligned with its input: positions where the
 * indicator is not yet defined (warm-up period) hold `null` — never a fabricated value.
 *
 * Conventions follow the original definitions (Wilder for RSI/ATR/ADX, Appel for MACD,
 * Lane for the stochastic, Hosoda for Ichimoku). References are documented in docs/FORMULAS.md.
 */
export type Num = number | null;

export interface Bar {
  time: string; // ISO date (YYYY-MM-DD) or ISO datetime
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | null;
}

export function sma(values: number[], period: number): Num[] {
  assertPeriod(period);
  const out: Num[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** EMA seeded with the SMA of the first `period` values (TA-Lib convention). */
export function ema(values: number[], period: number): Num[] {
  assertPeriod(period);
  const out: Num[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Wilder smoothing (RMA), seeded with the simple mean of the first `period` values. */
export function wilder(values: number[], period: number): Num[] {
  assertPeriod(period);
  const out: Num[] = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = (prev * (period - 1) + values[i]) / period;
    out[i] = prev;
  }
  return out;
}

/** RSI (Wilder, 1978). */
export function rsi(closes: number[], period = 14): Num[] {
  const out: Num[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgG = gain / period;
  let avgL = loss / period;
  out[period] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgG = (avgG * (period - 1) + Math.max(d, 0)) / period;
    avgL = (avgL * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
  }
  return out;
}

export interface MacdResult {
  macd: Num[];
  signal: Num[];
  histogram: Num[];
}

export function macd(closes: number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult {
  const ef = ema(closes, fast);
  const es = ema(closes, slow);
  const line: Num[] = closes.map((_, i) => (ef[i] != null && es[i] != null ? (ef[i] as number) - (es[i] as number) : null));
  const start = line.findIndex((v) => v != null);
  const signal: Num[] = new Array(closes.length).fill(null);
  if (start >= 0) {
    const sig = ema(line.slice(start) as number[], signalPeriod);
    sig.forEach((v, j) => (signal[start + j] = v));
  }
  const histogram = line.map((v, i) => (v != null && signal[i] != null ? v - (signal[i] as number) : null));
  return { macd: line, signal, histogram };
}

export interface BandsResult {
  upper: Num[];
  middle: Num[];
  lower: Num[];
}

/** Bollinger bands using the population standard deviation (Bollinger's definition). */
export function bollinger(closes: number[], period = 20, mult = 2): BandsResult {
  const mid = sma(closes, period);
  const upper: Num[] = new Array(closes.length).fill(null);
  const lower: Num[] = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const m = mid[i] as number;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (closes[j] - m) ** 2;
    const sd = Math.sqrt(v / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { upper, middle: mid, lower };
}

export function trueRange(bars: Bar[]): number[] {
  return bars.map((b, i) =>
    i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close)),
  );
}

/** ATR (Wilder). The first TR (no previous close) is excluded from the seed, as in TA-Lib. */
export function atr(bars: Bar[], period = 14): Num[] {
  const out: Num[] = new Array(bars.length).fill(null);
  if (bars.length <= period) return out;
  const tr = trueRange(bars).slice(1);
  const w = wilder(tr, period);
  w.forEach((v, i) => (out[i + 1] = v));
  return out;
}

export interface AdxResult {
  adx: Num[];
  plusDI: Num[];
  minusDI: Num[];
}

/** ADX / DMI (Wilder, 1978). */
export function adx(bars: Bar[], period = 14): AdxResult {
  const n = bars.length;
  const plusDI: Num[] = new Array(n).fill(null);
  const minusDI: Num[] = new Array(n).fill(null);
  const adxOut: Num[] = new Array(n).fill(null);
  if (n <= 2 * period) return { adx: adxOut, plusDI, minusDI };
  const tr: number[] = [];
  const pdm: number[] = [];
  const mdm: number[] = [];
  for (let i = 1; i < n; i++) {
    const up = bars[i].high - bars[i - 1].high;
    const down = bars[i - 1].low - bars[i].low;
    pdm.push(up > down && up > 0 ? up : 0);
    mdm.push(down > up && down > 0 ? down : 0);
    tr.push(Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - bars[i - 1].close), Math.abs(bars[i].low - bars[i - 1].close)));
  }
  // Wilder running sums
  let sTR = tr.slice(0, period).reduce((a, b) => a + b, 0);
  let sP = pdm.slice(0, period).reduce((a, b) => a + b, 0);
  let sM = mdm.slice(0, period).reduce((a, b) => a + b, 0);
  const dx: number[] = [];
  for (let k = period - 1; k < tr.length; k++) {
    if (k > period - 1) {
      sTR = sTR - sTR / period + tr[k];
      sP = sP - sP / period + pdm[k];
      sM = sM - sM / period + mdm[k];
    }
    const pdi = sTR === 0 ? 0 : (100 * sP) / sTR;
    const mdi = sTR === 0 ? 0 : (100 * sM) / sTR;
    plusDI[k + 1] = pdi;
    minusDI[k + 1] = mdi;
    dx.push(pdi + mdi === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / (pdi + mdi));
  }
  const a = wilder(dx, period);
  a.forEach((v, j) => {
    if (v != null) adxOut[j + period] = v;
  });
  return { adx: adxOut, plusDI, minusDI };
}

export interface StochResult {
  k: Num[];
  d: Num[];
}

/** Slow stochastic: %K smoothed by `smoothK`, %D = SMA(%K, dPeriod). */
export function stochastic(bars: Bar[], kPeriod = 14, smoothK = 3, dPeriod = 3): StochResult {
  const n = bars.length;
  const raw: Num[] = new Array(n).fill(null);
  for (let i = kPeriod - 1; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      hh = Math.max(hh, bars[j].high);
      ll = Math.min(ll, bars[j].low);
    }
    raw[i] = hh === ll ? 50 : (100 * (bars[i].close - ll)) / (hh - ll);
  }
  const k = smoothNullable(raw, smoothK);
  const d = smoothNullable(k, dPeriod);
  return { k, d };
}

function smoothNullable(values: Num[], period: number): Num[] {
  const start = values.findIndex((v) => v != null);
  const out: Num[] = new Array(values.length).fill(null);
  if (start < 0) return out;
  const s = sma(values.slice(start) as number[], period);
  s.forEach((v, j) => (out[start + j] = v));
  return out;
}

/**
 * VWAP. On daily bars this is a cumulative (anchored) VWAP from the first bar,
 * using the typical price. Returns all-null if volume is unavailable.
 */
export function vwap(bars: Bar[]): Num[] {
  if (!bars.length || bars.some((b) => b.volume == null)) return new Array(bars.length).fill(null);
  let pv = 0;
  let vol = 0;
  return bars.map((b) => {
    const tp = (b.high + b.low + b.close) / 3;
    pv += tp * (b.volume as number);
    vol += b.volume as number;
    return vol === 0 ? null : pv / vol;
  });
}

export function obv(bars: Bar[]): Num[] {
  if (!bars.length || bars.some((b) => b.volume == null)) return new Array(bars.length).fill(null);
  let acc = 0;
  return bars.map((b, i) => {
    if (i > 0) {
      if (b.close > bars[i - 1].close) acc += b.volume as number;
      else if (b.close < bars[i - 1].close) acc -= b.volume as number;
    }
    return acc;
  });
}

/** Rate of change in percent. */
export function roc(closes: number[], period = 12): Num[] {
  return closes.map((c, i) => (i >= period && closes[i - period] !== 0 ? (100 * (c - closes[i - period])) / closes[i - period] : null));
}

export function momentum(closes: number[], period = 10): Num[] {
  return closes.map((c, i) => (i >= period ? c - closes[i - period] : null));
}

export interface IchimokuResult {
  tenkan: Num[];
  kijun: Num[];
  /** Senkou spans are returned at the index they are computed; the chart shifts them forward by `displacement`. */
  senkouA: Num[];
  senkouB: Num[];
  chikou: Num[];
  displacement: number;
}

export function ichimoku(bars: Bar[], conv = 9, base = 26, spanB = 52, displacement = 26): IchimokuResult {
  const mid = (p: number) =>
    bars.map((_, i) => {
      if (i < p - 1) return null;
      let hh = -Infinity;
      let ll = Infinity;
      for (let j = i - p + 1; j <= i; j++) {
        hh = Math.max(hh, bars[j].high);
        ll = Math.min(ll, bars[j].low);
      }
      return (hh + ll) / 2;
    });
  const tenkan = mid(conv);
  const kijun = mid(base);
  const senkouA = tenkan.map((t, i) => (t != null && kijun[i] != null ? (t + (kijun[i] as number)) / 2 : null));
  const senkouB = mid(spanB);
  // Chikou: today's close plotted `displacement` periods back → value at i is close[i + displacement].
  const chikou = bars.map((_, i) => (i + displacement < bars.length ? bars[i + displacement].close : null));
  return { tenkan, kijun, senkouA, senkouB, chikou, displacement };
}

export interface FibLevel {
  ratio: number;
  price: number;
}

/** Fibonacci retracement levels between a swing high and a swing low. */
export function fibonacciLevels(high: number, low: number, trendUp = true): FibLevel[] {
  const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const range = high - low;
  return ratios.map((r) => ({ ratio: r, price: trendUp ? high - range * r : low + range * r }));
}

function assertPeriod(p: number) {
  if (!Number.isInteger(p) || p < 1) throw new RangeError(`Invalid period: ${p}`);
}
