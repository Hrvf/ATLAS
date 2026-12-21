/**
 * Backtesting engine (daily bars).
 * Anti look-ahead rule: a signal computed with data up to the close of day t is executed
 * at the OPEN of day t+1 (fallback: close of t+1 when no open is available).
 * Fees and slippage are charged on every fill. Results are in-sample and must not be read as forecasts.
 */
import { ema, macd, rsi, sma, type Bar } from "./indicators";
import { annualizedReturn, annualizedVolatility, drawdowns, sharpe, totalReturn } from "./stats";

export type StrategyId = "buyhold" | "smaCross" | "rsi" | "macd" | "momentum" | "dca" | "rebalance";

export interface StrategyParams {
  fast?: number;
  slow?: number;
  rsiPeriod?: number;
  rsiLow?: number;
  rsiHigh?: number;
  lookback?: number;
  dcaAmount?: number;
  rebalanceEvery?: "M" | "Q" | "Y";
  weights?: number[];
  useEma?: boolean;
}

export interface BacktestConfig {
  strategy: StrategyId;
  params: StrategyParams;
  initialCapital: number;
  feeBps: number; // per fill, on traded notional
  slippageBps: number;
  riskFreeAnnual?: number;
}

export interface Trade {
  date: string;
  symbol: string;
  side: "BUY" | "SELL";
  quantity: number;
  price: number;
  fee: number;
}

export interface BacktestResult {
  dates: string[];
  equity: number[];
  benchmark: number[];
  contributions: number[]; // cumulated external cash (DCA)
  trades: Trade[];
  metrics: {
    totalReturn: number;
    annualizedReturn: number;
    volatility: number;
    maxDrawdown: number;
    sharpe: number;
    trades: number;
    winRate: number | null;
    fees: number;
    exposure: number; // share of days invested
    benchmarkTotalReturn: number;
  };
  warnings: string[];
}

/** Single-asset signal: desired exposure in [0, 1] computed with data up to and including index i. */
export function targetExposure(strategy: StrategyId, bars: Bar[], p: StrategyParams): (number | null)[] {
  const c = bars.map((b) => b.close);
  switch (strategy) {
    case "buyhold":
    case "dca":
      return c.map(() => 1);
    case "smaCross": {
      const f = (p.useEma ? ema : sma)(c, p.fast ?? 50);
      const s = (p.useEma ? ema : sma)(c, p.slow ?? 200);
      return c.map((_, i) => (f[i] == null || s[i] == null ? null : (f[i] as number) > (s[i] as number) ? 1 : 0));
    }
    case "rsi": {
      const r = rsi(c, p.rsiPeriod ?? 14);
      let state = 0;
      return c.map((_, i) => {
        if (r[i] == null) return null;
        if ((r[i] as number) < (p.rsiLow ?? 30)) state = 1;
        else if ((r[i] as number) > (p.rsiHigh ?? 70)) state = 0;
        return state;
      });
    }
    case "macd": {
      const m = macd(c);
      return c.map((_, i) => (m.histogram[i] == null ? null : (m.histogram[i] as number) > 0 ? 1 : 0));
    }
    case "momentum": {
      const lb = p.lookback ?? 126;
      return c.map((x, i) => (i < lb ? null : x > c[i - lb] ? 1 : 0));
    }
    default:
      return c.map(() => null);
  }
}

const execPrice = (b: Bar) => (Number.isFinite(b.open) && b.open > 0 ? b.open : b.close);

export function runSingleAsset(symbol: string, bars: Bar[], cfg: BacktestConfig): BacktestResult {
  const warnings: string[] = [];
  if (bars.length < 30) throw new RangeError("Historique insuffisant (< 30 séances).");
  const target = targetExposure(cfg.strategy, bars, cfg.params);
  const fee = cfg.feeBps / 1e4;
  const slip = cfg.slippageBps / 1e4;
  let cash = cfg.initialCapital;
  let qty = 0;
  let contributed = cfg.initialCapital;
  const trades: Trade[] = [];
  const equity: number[] = [];
  const contributions: number[] = [];
  let fees = 0;
  let invested = 0;
  let entryCost = 0;
  const closedPnl: number[] = [];
  let lastMonth = bars[0].time.slice(0, 7);

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    // 1) execute yesterday's decision at today's open
    if (i > 0) {
      const desired = cfg.strategy === "dca" ? 1 : target[i - 1];
      if (cfg.strategy === "dca") {
        const m = b.time.slice(0, 7);
        if (m !== lastMonth) {
          cash += cfg.params.dcaAmount ?? 100;
          contributed += cfg.params.dcaAmount ?? 100;
          lastMonth = m;
        }
      }
      const px = execPrice(b);
      if (desired === 1 && cash > 1e-6) {
        const fillPx = px * (1 + slip);
        const q = cash / (fillPx * (1 + fee));
        const f = q * fillPx * fee;
        trades.push({ date: b.time, symbol, side: "BUY", quantity: q, price: fillPx, fee: f });
        entryCost += q * fillPx + f;
        fees += f;
        qty += q;
        cash = 0;
      } else if (desired === 0 && qty > 0) {
        const fillPx = px * (1 - slip);
        const gross = qty * fillPx;
        const f = gross * fee;
        trades.push({ date: b.time, symbol, side: "SELL", quantity: qty, price: fillPx, fee: f });
        closedPnl.push(gross - f - entryCost);
        entryCost = 0;
        fees += f;
        cash += gross - f;
        qty = 0;
      }
    }
    if (qty > 0) invested++;
    equity.push(cash + qty * b.close);
    contributions.push(contributed);
  }
  const bench = bars.map((b) => (cfg.initialCapital * b.close) / bars[0].close);
  if (cfg.strategy === "dca") warnings.push("DCA : la performance est calculée en rendement pondéré dans le temps (flux neutralisés).");
  return finalize(bars.map((b) => b.time), equity, bench, contributions, trades, fees, invested / bars.length, closedPnl, cfg, warnings);
}

/** Multi-asset periodic rebalancing on dates common to all series. */
export function runRebalance(series: { symbol: string; bars: Bar[] }[], cfg: BacktestConfig): BacktestResult {
  const n = series.length;
  if (n < 1) throw new RangeError("Aucun actif.");
  const w = cfg.params.weights && cfg.params.weights.length === n ? cfg.params.weights : new Array(n).fill(1 / n);
  const sw = w.reduce((a, b) => a + b, 0);
  const weights = w.map((x) => x / sw);
  const maps = series.map((s) => new Map(s.bars.map((b) => [b.time, b])));
  const dates = series[0].bars.map((b) => b.time).filter((d) => maps.every((m) => m.has(d)));
  if (dates.length < 30) throw new RangeError("Pas assez de dates communes entre les actifs.");
  const fee = cfg.feeBps / 1e4;
  const slip = cfg.slippageBps / 1e4;
  const qty = new Array(n).fill(0);
  let cash = cfg.initialCapital;
  let fees = 0;
  const trades: Trade[] = [];
  const equity: number[] = [];
  const period = cfg.params.rebalanceEvery ?? "Q";
  const key = (d: string) => (period === "M" ? d.slice(0, 7) : period === "Y" ? d.slice(0, 4) : `${d.slice(0, 4)}Q${Math.floor((+d.slice(5, 7) - 1) / 3)}`);
  let lastKey = "";
  let pending = true; // first rebalance at the open following the first close
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    const bars = maps.map((m) => m.get(d) as Bar);
    if (i > 0 && pending) {
      const px = bars.map(execPrice);
      const value = cash + qty.reduce((s, q, k) => s + q * px[k], 0);
      for (let k = 0; k < n; k++) {
        const targetQ = (value * weights[k]) / px[k];
        const dq = targetQ - qty[k];
        if (Math.abs(dq * px[k]) < 1e-6) continue;
        const fillPx = dq > 0 ? px[k] * (1 + slip) : px[k] * (1 - slip);
        const f = Math.abs(dq * fillPx) * fee;
        cash -= dq * fillPx + f;
        fees += f;
        qty[k] = targetQ;
        trades.push({ date: d, symbol: series[k].symbol, side: dq > 0 ? "BUY" : "SELL", quantity: Math.abs(dq), price: fillPx, fee: f });
      }
      pending = false;
    }
    equity.push(cash + qty.reduce((s, q, k) => s + q * bars[k].close, 0));
    const kk = key(d);
    if (kk !== lastKey) {
      if (lastKey !== "") pending = true;
      lastKey = kk;
    }
  }
  const first = maps.map((m) => (m.get(dates[0]) as Bar).close);
  const bench = dates.map((d) => cfg.initialCapital * weights.reduce((s, wk, k) => s + (wk * (maps[k].get(d) as Bar).close) / first[k], 0));
  return finalize(dates, equity, bench, dates.map(() => cfg.initialCapital), trades, fees, 1, [], cfg, ["Référence : même allocation sans rééquilibrage ni frais (buy & hold pondéré)."]);
}

function finalize(
  dates: string[],
  equity: number[],
  bench: number[],
  contributions: number[],
  trades: Trade[],
  fees: number,
  exposure: number,
  closedPnl: number[],
  cfg: BacktestConfig,
  warnings: string[],
): BacktestResult {
  // TWR-style returns neutralising contributions
  const rets: number[] = [];
  for (let i = 1; i < equity.length; i++) {
    const flow = contributions[i] - contributions[i - 1];
    const base = equity[i - 1] + flow;
    if (base > 0) rets.push(equity[i] / base - 1);
  }
  const bRets = bench.slice(1).map((v, i) => v / bench[i] - 1);
  const twrEquity = [1];
  for (const r of rets) twrEquity.push(twrEquity[twrEquity.length - 1] * (1 + r));
  return {
    dates,
    equity,
    benchmark: bench,
    contributions,
    trades,
    metrics: {
      totalReturn: totalReturn(rets),
      annualizedReturn: annualizedReturn(rets),
      volatility: annualizedVolatility(rets),
      maxDrawdown: drawdowns(twrEquity).maxDrawdown,
      sharpe: sharpe(rets, cfg.riskFreeAnnual ?? 0),
      trades: trades.length,
      winRate: closedPnl.length ? closedPnl.filter((x) => x > 0).length / closedPnl.length : null,
      fees,
      exposure,
      benchmarkTotalReturn: totalReturn(bRets),
    },
    warnings,
  };
}

/** Deterministic PRNG for reproducible simulations. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MonteCarloResult {
  horizon: number;
  percentiles: { p: number; path: number[] }[]; // value paths of the percentile at each step
  finalDistribution: number[];
  probLoss: number;
}

/** Stationary block bootstrap of historical returns (preserves some autocorrelation / fat tails). */
export function monteCarlo(returns: number[], horizon: number, sims = 2000, start = 1, blockSize = 5, seed = 42): MonteCarloResult {
  if (returns.length < blockSize * 4) throw new RangeError("Historique de rendements insuffisant pour la simulation.");
  const rnd = mulberry32(seed);
  const paths: Float64Array[] = [];
  for (let s = 0; s < sims; s++) {
    const p = new Float64Array(horizon + 1);
    p[0] = start;
    let t = 1;
    while (t <= horizon) {
      const j = Math.floor(rnd() * (returns.length - blockSize));
      for (let k = 0; k < blockSize && t <= horizon; k++, t++) p[t] = p[t - 1] * (1 + returns[j + k]);
    }
    paths.push(p);
  }
  const ps = [0.05, 0.25, 0.5, 0.75, 0.95];
  const percentiles = ps.map((p) => ({ p, path: [] as number[] }));
  const col = new Float64Array(sims);
  for (let t = 0; t <= horizon; t++) {
    for (let s = 0; s < sims; s++) col[s] = paths[s][t];
    const sorted = Array.from(col).sort((a, b) => a - b);
    ps.forEach((p, k) => percentiles[k].path.push(sorted[Math.min(sims - 1, Math.floor(p * sims))]));
  }
  const finals = paths.map((p) => p[horizon]);
  return { horizon, percentiles, finalDistribution: finals, probLoss: finals.filter((v) => v < start).length / sims };
}
