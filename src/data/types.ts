/** Shared data model. Every dataset carries provenance metadata (section 24 of the spec). */
import type { Bar } from "../fin/indicators";

export type AssetClass = "index" | "equity" | "etf" | "crypto" | "fx" | "commodity" | "rate";

export interface Instrument {
  s: string; // provider symbol (Yahoo-style), also the app id
  n: string; // name
  c: AssetClass;
  x: string; // exchange / venue
  cur: string; // quote currency
  co: string; // ISO country or "—"
  sec?: string; // sector
  dash?: boolean;
  cg?: string; // CoinGecko id
  pair?: string;
  unit?: string;
  sec_edgar?: boolean;
}

/** How fresh a value is, shown by <DataBadge/>. */
export type DataStatus = "realtime" | "delayed" | "eod" | "historical" | "stale" | "unavailable" | "demo";

export interface DataMeta {
  provider: string; // who we fetched from
  source?: string; // original source (exchange, statistical office…)
  sourceUrl?: string;
  symbol?: string;
  exchange?: string;
  currency?: string;
  unit?: string;
  publishedAt?: string | null; // as-of date of the value
  retrievedAt: string; // when we fetched it
  frequency?: "tick" | "1min" | "daily" | "weekly" | "monthly" | "quarterly" | "annual" | "irregular";
  status: DataStatus;
  experimental?: boolean; // unofficial API
  license?: string;
}

export interface Quote {
  symbol: string;
  price: number;
  prevClose?: number | null;
  change?: number | null;
  changePct?: number | null;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  volume?: number | null;
  time: string; // as-of
  meta: DataMeta;
}

export interface History {
  symbol: string;
  bars: Bar[];
  meta: DataMeta;
  adjusted: boolean; // split/dividend adjusted?
}

export interface SummaryEntry {
  s: string;
  last: number | null;
  prev: number | null;
  date: string | null;
  spark: number[]; // last ~30 closes
  perf: Partial<Record<"1w" | "1m" | "3m" | "6m" | "ytd" | "1y" | "3y" | "5y", number | null>>;
  hi52?: number | null;
  lo52?: number | null;
  vol1y?: number | null;
  avgVol?: number | null;
  info?: Record<string, string | number | null>;
  earningsDate?: string | null;
  exDividendDate?: string | null;
  status?: string;
}

export interface Summary {
  generatedAt: string;
  provider: string;
  experimental: boolean;
  entries: Record<string, SummaryEntry>;
}

export interface MacroSeries {
  id: string;
  label: string;
  country: string;
  unit: string;
  frequency: DataMeta["frequency"];
  provider: string;
  source: string;
  sourceUrl: string;
  license: string;
  points: { t: string; v: number }[];
  retrievedAt: string;
  status: DataStatus;
}

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  published: string | null;
  topic: string;
  tickers?: string[];
  country?: string;
  /** Language of the headline ("fr" or "en"); absent in older data = English. */
  lang?: string;
}

export interface CalendarEvent {
  date: string;
  time?: string | null;
  title: string;
  kind: "macro" | "earnings" | "central-bank" | "dividend" | "other";
  country?: string;
  symbol?: string;
  source: string;
  url?: string;
}

export interface ManifestEntry {
  path: string;
  restricted: boolean;
  provider: string;
  license: string;
  retrievedAt: string | null;
  status: "ok" | "stale" | "error" | "skipped";
  message?: string;
  count?: number;
}

export interface Manifest {
  generatedAt: string;
  schema: number;
  keyinfo?: { salt: string; iterations: number; check: string };
  datasets: Record<string, ManifestEntry>;
}
