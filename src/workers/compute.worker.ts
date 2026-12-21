/// <reference lib="webworker" />
/** Heavy computations off the UI thread (backtests, Monte-Carlo). */
import { monteCarlo, runRebalance, runSingleAsset, type BacktestConfig } from "../fin/backtest";
import type { Bar } from "../fin/indicators";

export type WorkerRequest =
  | { id: number; kind: "single"; symbol: string; bars: Bar[]; cfg: BacktestConfig }
  | { id: number; kind: "rebalance"; series: { symbol: string; bars: Bar[] }[]; cfg: BacktestConfig }
  | { id: number; kind: "montecarlo"; returns: number[]; horizon: number; sims: number; start: number };

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const req = e.data;
  try {
    let result: unknown;
    if (req.kind === "single") result = runSingleAsset(req.symbol, req.bars, req.cfg);
    else if (req.kind === "rebalance") result = runRebalance(req.series, req.cfg);
    else result = monteCarlo(req.returns, req.horizon, req.sims, req.start);
    (self as unknown as Worker).postMessage({ id: req.id, ok: true, result });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: req.id, ok: false, error: (err as Error).message });
  }
};
