import { useAsync } from "../core/hooks";
import { liveCrypto, loadManifest, loadSummary, quoteFromSummary, UNIVERSE } from "./service";
import type { DataStatus, Instrument, Quote, Summary } from "./types";

export interface MarketRow {
  inst: Instrument;
  last: number | null;
  changePct: number | null;
  date: string | null;
  status: DataStatus;
  provider: string;
  spark: number[];
  perf: Summary["entries"][string]["perf"];
  info?: Record<string, string | number | null>;
  entry?: Summary["entries"][string];
}

export interface MarketState {
  rows: MarketRow[];
  bySymbol: Map<string, MarketRow>;
  summaryAt: string | null;
  stale: boolean;
  locked: boolean; // restricted bundle exists but no key on device
  noData: boolean; // no bundle published yet
}

export async function loadMarket(): Promise<MarketState> {
  const [summary, crypto, manifest] = await Promise.all([loadSummary(), liveCrypto(), loadManifest().catch(() => null)]);
  const live: Record<string, Quote> = crypto ?? {};
  const rows: MarketRow[] = UNIVERSE.map((inst) => {
    const e = summary?.value.entries[inst.s];
    const q = quoteFromSummary(e, live[inst.s]);
    return {
      inst,
      last: q?.last ?? null,
      changePct: q?.changePct ?? null,
      date: q?.date ?? null,
      status: q ? (summary?.stale && !live[inst.s] ? "stale" : q.status) : "unavailable",
      provider: q?.provider ?? "—",
      spark: e?.spark ?? [],
      perf: e?.perf ?? {},
      info: e?.info,
      entry: e,
    };
  });
  const hasRestricted = !!manifest?.value?.datasets?.market && manifest.value.datasets.market.status !== "error";
  return {
    rows,
    bySymbol: new Map(rows.map((r) => [r.inst.s, r])),
    summaryAt: summary?.value.generatedAt ?? null,
    stale: !!summary?.stale,
    locked: !summary && hasRestricted,
    noData: !summary && !hasRestricted,
  };
}

export function useMarket() {
  return useAsync(loadMarket, []);
}
