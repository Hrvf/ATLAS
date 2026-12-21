/**
 * Screener over the covered universe only (see the "univers couvert" banner in the UI).
 * A missing metric never passes a filter that constrains it.
 */
export interface ScreenRow {
  symbol: string;
  name: string;
  cls: string;
  country?: string;
  sector?: string;
  industry?: string;
  currency?: string;
  marketCap?: number | null;
  pe?: number | null;
  forwardPe?: number | null;
  evEbitda?: number | null;
  pb?: number | null;
  revenueGrowth?: number | null;
  earningsGrowth?: number | null;
  roe?: number | null;
  roic?: number | null;
  grossMargin?: number | null;
  operatingMargin?: number | null;
  netMargin?: number | null;
  debtToEquity?: number | null; // ratio (not %)
  dividendYield?: number | null;
  volatility1y?: number | null;
  perf1m?: number | null;
  perf6m?: number | null;
  perf1y?: number | null;
  momentum12_1?: number | null;
  avgDollarVolume?: number | null;
}

export type NumericKey = Exclude<{ [K in keyof ScreenRow]-?: ScreenRow[K] extends number | null | undefined ? K : never }[keyof ScreenRow], undefined>;

export interface RangeFilter {
  key: NumericKey;
  min?: number;
  max?: number;
}

export interface ScreenQuery {
  country?: string[];
  sector?: string[];
  cls?: string[];
  ranges: RangeFilter[];
  sortBy?: NumericKey;
  sortDir?: "asc" | "desc";
}

export function screen(rows: ScreenRow[], q: ScreenQuery): ScreenRow[] {
  const out = rows.filter((r) => {
    if (q.country?.length && !q.country.includes(r.country ?? "")) return false;
    if (q.sector?.length && !q.sector.includes(r.sector ?? "")) return false;
    if (q.cls?.length && !q.cls.includes(r.cls)) return false;
    for (const f of q.ranges) {
      const v = r[f.key];
      if (f.min == null && f.max == null) continue;
      if (v == null || !Number.isFinite(v)) return false;
      if (f.min != null && v < f.min) return false;
      if (f.max != null && v > f.max) return false;
    }
    return true;
  });
  if (q.sortBy) {
    const k = q.sortBy;
    const dir = q.sortDir === "asc" ? 1 : -1;
    out.sort((a, b) => {
      const x = a[k];
      const y = b[k];
      if (x == null) return 1;
      if (y == null) return -1;
      return (x - y) * dir;
    });
  }
  return out;
}

export interface Preset {
  id: string;
  label: string;
  description: string;
  query: ScreenQuery;
}

export const PRESETS: Preset[] = [
  { id: "value", label: "Value", description: "PER < 15, P/B < 2, EV/EBITDA < 10", query: { cls: ["equity"], ranges: [{ key: "pe", min: 0, max: 15 }, { key: "pb", max: 2 }, { key: "evEbitda", min: 0, max: 10 }], sortBy: "pe", sortDir: "asc" } },
  { id: "growth", label: "Growth", description: "Croissance CA > 15 %, croissance BPA > 15 %", query: { cls: ["equity"], ranges: [{ key: "revenueGrowth", min: 0.15 }, { key: "earningsGrowth", min: 0.15 }], sortBy: "revenueGrowth" } },
  { id: "quality", label: "Quality", description: "ROE > 15 %, marge opérationnelle > 15 %, D/E < 1", query: { cls: ["equity"], ranges: [{ key: "roe", min: 0.15 }, { key: "operatingMargin", min: 0.15 }, { key: "debtToEquity", max: 1 }], sortBy: "roe" } },
  { id: "dividend", label: "Dividend", description: "Rendement > 3 %", query: { cls: ["equity"], ranges: [{ key: "dividendYield", min: 0.03 }], sortBy: "dividendYield" } },
  { id: "momentum", label: "Momentum", description: "Momentum 12-1 mois > 10 %, perf. 6 mois > 0", query: { ranges: [{ key: "momentum12_1", min: 0.1 }, { key: "perf6m", min: 0 }], sortBy: "momentum12_1" } },
  { id: "lowvol", label: "Low Volatility", description: "Volatilité 1 an < 20 %", query: { ranges: [{ key: "volatility1y", max: 0.2 }], sortBy: "volatility1y", sortDir: "asc" } },
  { id: "garp", label: "GARP", description: "Croissance BPA > 10 %, PER < 25", query: { cls: ["equity"], ranges: [{ key: "earningsGrowth", min: 0.1 }, { key: "pe", min: 0, max: 25 }], sortBy: "earningsGrowth" } },
  { id: "lowdebt", label: "Faible endettement", description: "Debt/Equity < 0,3", query: { cls: ["equity"], ranges: [{ key: "debtToEquity", max: 0.3 }], sortBy: "debtToEquity", sortDir: "asc" } },
];

/** 12-1 momentum: return from t−252 to t−21 trading days. */
export function momentum12m1(closes: number[]): number | null {
  if (closes.length < 253) return null;
  const a = closes[closes.length - 253];
  const b = closes[closes.length - 22];
  return a > 0 ? b / a - 1 : null;
}
