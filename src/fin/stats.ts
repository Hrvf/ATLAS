/**
 * Performance & risk statistics on periodic simple returns.
 * `periodsPerYear` defaults to 252 trading days. Formulas: docs/FORMULAS.md.
 */
export const TRADING_DAYS = 252;

export function simpleReturns(prices: number[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    if (prices[i - 1] > 0) r.push(prices[i] / prices[i - 1] - 1);
  }
  return r;
}

export function logReturns(prices: number[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < prices.length; i++) if (prices[i - 1] > 0 && prices[i] > 0) r.push(Math.log(prices[i] / prices[i - 1]));
  return r;
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
}

/** Sample standard deviation (n − 1). */
export function stdev(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

export function totalReturn(returns: number[]): number {
  return returns.reduce((acc, r) => acc * (1 + r), 1) - 1;
}

/** Geometric annualised return (CAGR) from periodic returns. */
export function annualizedReturn(returns: number[], periodsPerYear = TRADING_DAYS): number {
  if (!returns.length) return NaN;
  const g = 1 + totalReturn(returns);
  if (g <= 0) return -1;
  return g ** (periodsPerYear / returns.length) - 1;
}

export function cagr(startValue: number, endValue: number, years: number): number {
  if (startValue <= 0 || years <= 0) return NaN;
  return (endValue / startValue) ** (1 / years) - 1;
}

export function annualizedVolatility(returns: number[], periodsPerYear = TRADING_DAYS): number {
  return stdev(returns) * Math.sqrt(periodsPerYear);
}

/** Sharpe ratio: annualised mean excess return / annualised volatility (arithmetic, Sharpe 1994). */
export function sharpe(returns: number[], riskFreeAnnual = 0, periodsPerYear = TRADING_DAYS): number {
  const rfP = (1 + riskFreeAnnual) ** (1 / periodsPerYear) - 1;
  const ex = returns.map((r) => r - rfP);
  const sd = stdev(ex);
  return sd === 0 || Number.isNaN(sd) ? NaN : (mean(ex) / sd) * Math.sqrt(periodsPerYear);
}

/** Sortino ratio with downside deviation relative to the target (default risk-free). */
export function sortino(returns: number[], riskFreeAnnual = 0, periodsPerYear = TRADING_DAYS): number {
  const rfP = (1 + riskFreeAnnual) ** (1 / periodsPerYear) - 1;
  const ex = returns.map((r) => r - rfP);
  const dd = Math.sqrt(ex.reduce((a, r) => a + Math.min(r, 0) ** 2, 0) / ex.length);
  return dd === 0 ? NaN : (mean(ex) / dd) * Math.sqrt(periodsPerYear);
}

export interface DrawdownResult {
  maxDrawdown: number; // negative number, e.g. -0.34
  peakIndex: number;
  troughIndex: number;
  series: number[]; // drawdown at each point of the equity curve
}

export function drawdowns(equity: number[]): DrawdownResult {
  let peak = -Infinity;
  let peakIdx = 0;
  let maxDd = 0;
  let res = { peakIndex: 0, troughIndex: 0 };
  const series = equity.map((v, i) => {
    if (v > peak) {
      peak = v;
      peakIdx = i;
    }
    const dd = peak > 0 ? v / peak - 1 : 0;
    if (dd < maxDd) {
      maxDd = dd;
      res = { peakIndex: peakIdx, troughIndex: i };
    }
    return dd;
  });
  return { maxDrawdown: maxDd, ...res, series };
}

export function equityFromReturns(returns: number[], start = 1): number[] {
  const eq = [start];
  for (const r of returns) eq.push(eq[eq.length - 1] * (1 + r));
  return eq;
}

export function calmar(returns: number[], periodsPerYear = TRADING_DAYS): number {
  const mdd = drawdowns(equityFromReturns(returns)).maxDrawdown;
  return mdd === 0 ? NaN : annualizedReturn(returns, periodsPerYear) / Math.abs(mdd);
}

export function covariance(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return NaN;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let s = 0;
  for (let i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb);
  return s / (n - 1);
}

export function correlation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  return covariance(a, b) / (stdev(a.slice(0, n)) * stdev(b.slice(0, n)));
}

export function beta(asset: number[], benchmark: number[]): number {
  const n = Math.min(asset.length, benchmark.length);
  const v = covariance(benchmark.slice(0, n), benchmark.slice(0, n));
  return v === 0 ? NaN : covariance(asset.slice(0, n), benchmark.slice(0, n)) / v;
}

export function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Historical VaR (positive loss number) at confidence `level` (e.g. 0.95). */
export function historicalVaR(returns: number[], level = 0.95): number {
  return -quantile(returns, 1 - level);
}

/** Expected Shortfall / CVaR: mean loss beyond the VaR threshold (positive number). */
export function expectedShortfall(returns: number[], level = 0.95): number {
  const t = quantile(returns, 1 - level);
  const tail = returns.filter((r) => r <= t);
  return tail.length ? -mean(tail) : NaN;
}

/** Parametric (Gaussian) VaR. */
export function parametricVaR(returns: number[], level = 0.95): number {
  return -(mean(returns) + normInv(1 - level) * stdev(returns));
}

/** Inverse standard normal CDF (Acklam's rational approximation, |err| < 1.15e-9). */
export function normInv(p: number): number {
  if (p <= 0 || p >= 1) throw new RangeError("p must be in (0,1)");
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) return -normInv(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export function normCdf(x: number): number {
  // Abramowitz-Stegun 7.1.26 via erf
  const t = 1 / (1 + 0.3275911 * Math.abs(x / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-((x / Math.SQRT2) ** 2));
  return 0.5 * (1 + Math.sign(x) * y);
}

/** Align two date-keyed price series on common dates. */
export function alignByDate(a: { time: string; value: number }[], b: { time: string; value: number }[]) {
  const mb = new Map(b.map((p) => [p.time, p.value]));
  const dates: string[] = [];
  const va: number[] = [];
  const vb: number[] = [];
  for (const p of a) {
    const x = mb.get(p.time);
    if (x != null) {
      dates.push(p.time);
      va.push(p.value);
      vb.push(x);
    }
  }
  return { dates, a: va, b: vb };
}

export function performanceOver(points: { time: string; value: number }[], fromIso: string): number | null {
  if (!points.length) return null;
  const last = points[points.length - 1].value;
  const base = [...points].reverse().find((p) => p.time <= fromIso);
  if (!base || base.value === 0) return null;
  return last / base.value - 1;
}
