/**
 * Data service: one entry point per dataset, with an explicit fallback chain.
 *
 *   DEMO mode (explicit opt-in)  →  synthetic data, flagged everywhere
 *   otherwise:
 *     1. Static bundle built by GitHub Actions (./data/…; restricted datasets encrypted)
 *     2. Browser providers (CoinGecko, Frankfurter, Twelve Data with the user's own key)
 *     3. Last good value from the IndexedDB cache (flagged stale, with its date)
 *     4. "Indisponible" — never a fabricated value
 */
import universeJson from "../../config/universe.json";
import type { Fundamentals } from "../fin/statements";
import { getSettings } from "../core/settings";
import { kvGet, kvSet } from "../storage/db";
import { decryptJson, deriveKey, verifyKey } from "./crypto";
import { cached, fetchWithTimeout, ProviderError, type Cached } from "./providers/http";
import { coingeckoHistory, coingeckoQuotes, frankfurterSeries, toTwelveDataSymbol, twelveDataHistory } from "./providers/browser";
import { demoFundamentals, demoHistory, demoSummary } from "./providers/demo";
import type { CalendarEvent, History, Instrument, Manifest, MacroSeries, NewsItem, Quote, Summary, SummaryEntry } from "./types";

export const UNIVERSE: Instrument[] = (universeJson as { instruments: Instrument[] }).instruments;
const BY_SYMBOL = new Map(UNIVERSE.map((i) => [i.s, i]));
export const instrument = (s: string) => BY_SYMBOL.get(s);

export const fileId = (s: string) => s.replace(/[^A-Za-z0-9.-]/g, "_");
const DATA_BASE = "./data/";
const MIN = 60000;

let keyPromise: Promise<CryptoKey | undefined> | null = null;
export function getDataKey(): Promise<CryptoKey | undefined> {
  if (!keyPromise) keyPromise = kvGet<CryptoKey>("dataKey").catch(() => undefined);
  return keyPromise;
}

/** Derive & store the restricted-bundle key. Returns false if the passphrase does not match. */
export async function unlockData(passphrase: string): Promise<boolean> {
  const m = await loadManifest();
  if (!m.value?.keyinfo) throw new Error("Aucun jeu de données chiffré n'est publié pour l'instant (workflow de données non exécuté ou secret ATLAS_DATA_KEY absent).");
  const key = await deriveKey(passphrase, m.value.keyinfo.salt, m.value.keyinfo.iterations);
  if (!(await verifyKey(key, m.value.keyinfo.check))) return false;
  await kvSet("dataKey", key);
  keyPromise = Promise.resolve(key);
  return true;
}

export async function lockData() {
  await kvSet("dataKey", undefined);
  keyPromise = Promise.resolve(undefined);
}

async function fetchPublicJson<T>(path: string): Promise<T> {
  const res = await fetchWithTimeout(DATA_BASE + path, { cache: "no-cache" });
  if (!res.ok) throw new ProviderError(`Jeu de données absent : ${path}`, "ATLAS data", "notfound");
  return (await res.json()) as T;
}

async function fetchRestricted<T>(path: string): Promise<T> {
  const key = await getDataKey();
  if (!key) throw new ProviderError("Données de marché verrouillées : saisissez la phrase de passe dans Réglages.", "ATLAS data", "auth");
  const res = await fetchWithTimeout(DATA_BASE + path, { cache: "no-cache" });
  if (!res.ok) throw new ProviderError(`Jeu de données absent : ${path}`, "ATLAS data", "notfound");
  return decryptJson<T>(key, await res.arrayBuffer());
}

export async function loadManifest(): Promise<Cached<Manifest | null>> {
  // "Not published yet" is never cached, so the app notices the first data run immediately.
  try {
    return await cached("manifest", 5 * MIN, () => fetchPublicJson<Manifest>("manifest.json"));
  } catch (e) {
    if ((e as ProviderError).kind === "notfound") return { value: null, fetchedAt: new Date().toISOString(), stale: false };
    throw e;
  }
}

// ---------------- Market summary (quotes, sparklines, performance, info) ----------------
export async function loadSummary(): Promise<Cached<Summary> | null> {
  if (getSettings().demo) {
    const entries: Record<string, SummaryEntry> = {};
    for (const i of UNIVERSE) entries[i.s] = demoSummary(i);
    return { value: { generatedAt: new Date().toISOString(), provider: "DEMO", experimental: false, entries }, fetchedAt: new Date().toISOString(), stale: false };
  }
  try {
    return await cached("summary", 15 * MIN, () => fetchRestricted<Summary>("r/summary.bin"));
  } catch {
    return null;
  }
}

export async function liveCrypto(): Promise<Record<string, Quote> | null> {
  if (getSettings().demo) return null;
  const ids = UNIVERSE.filter((i) => i.cg).map((i) => i.cg as string);
  try {
    const r = await cached("cg:quotes", 2 * MIN, () => coingeckoQuotes(ids));
    const out: Record<string, Quote> = {};
    for (const i of UNIVERSE) if (i.cg && r.value[i.cg]) out[i.s] = { ...r.value[i.cg], symbol: i.s, meta: { ...r.value[i.cg].meta, status: r.stale ? "stale" : "delayed" } };
    return out;
  } catch {
    return null;
  }
}

// ---------------- Historical bars ----------------
export async function getHistory(symbol: string): Promise<History> {
  const inst = instrument(symbol) ?? ({ s: symbol, n: symbol, c: "equity", x: "?", cur: "?", co: "?" } as Instrument);
  if (getSettings().demo) return demoHistory(inst);
  const errors: string[] = [];
  try {
    const r = await cached(`hist:${symbol}`, 60 * MIN, () => fetchRestricted<History>(`r/hist/${fileId(symbol)}.bin`));
    return r.stale ? { ...r.value, meta: { ...r.value.meta, status: "stale" } } : r.value;
  } catch (e) {
    errors.push((e as Error).message);
  }
  if (inst.cg) {
    try {
      return (await cached(`cg:hist:${inst.cg}`, 60 * MIN, () => coingeckoHistory(inst.cg as string, 365))).value;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  if (inst.c === "fx" && inst.pair) {
    try {
      const [a, b] = inst.pair.split("/");
      const start = new Date(Date.now() - 5 * 365 * 86400000).toISOString().slice(0, 10);
      const r = await cached(`fx:hist:${inst.pair}`, 6 * 60 * MIN, () => frankfurterSeries(a, b, start));
      return {
        symbol,
        adjusted: false,
        bars: r.value.map((p) => ({ time: p.time, open: p.value, high: p.value, low: p.value, close: p.value, volume: null })),
        meta: { provider: "Frankfurter", source: "BCE — taux de référence (≈16h CET)", retrievedAt: r.fetchedAt, frequency: "daily", status: r.stale ? "stale" : "eod", license: "Données BCE, réutilisation autorisée avec mention de la source" },
      };
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  const key = getSettings().apiKeys.twelvedata;
  const tdSym = toTwelveDataSymbol(symbol);
  if (key && tdSym) {
    try {
      return (await cached(`td:hist:${tdSym}`, 6 * 60 * MIN, () => twelveDataHistory(tdSym, key))).value;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  throw new ProviderError(`Historique indisponible pour ${symbol}. ${errors.join(" · ")}`, "ATLAS", "notfound");
}

// ---------------- Fundamentals ----------------
export async function getFundamentals(symbol: string): Promise<Fundamentals | null> {
  const inst = instrument(symbol);
  if (getSettings().demo && inst) return demoFundamentals(inst);
  try {
    return (await cached(`fund:${symbol}`, 12 * 60 * MIN, () => fetchPublicJson<Fundamentals>(`p/fundamentals/${fileId(symbol)}.json`))).value;
  } catch {
    /* not a SEC filer, try restricted bundle */
  }
  try {
    return (await cached(`rfund:${symbol}`, 12 * 60 * MIN, () => fetchRestricted<Fundamentals>(`r/fund/${fileId(symbol)}.bin`))).value;
  } catch {
    return null;
  }
}

// ---------------- Macro / news / calendar ----------------
export interface CurvePoint {
  tenor: string;
  latest: { t: string; v: number };
  yearAgo: { t: string; v: number } | null;
}
export interface YieldCurve {
  id: string;
  label: string;
  source: string;
  license: string;
  points: CurvePoint[];
}
export interface MacroBundle {
  generatedAt: string;
  series: MacroSeries[];
  curves?: YieldCurve[];
}

export async function getMacro(): Promise<Cached<MacroBundle> | null> {
  try {
    return await cached("macro", 60 * MIN, () => fetchPublicJson<MacroBundle>("p/macro.json"));
  } catch {
    return null;
  }
}

export async function getNews(): Promise<Cached<{ generatedAt: string; items: NewsItem[] }> | null> {
  try {
    return await cached("news", 15 * MIN, () => fetchPublicJson<{ generatedAt: string; items: NewsItem[] }>("p/news.json"));
  } catch {
    return null;
  }
}

export async function getCalendar(): Promise<Cached<{ generatedAt: string; events: CalendarEvent[] }> | null> {
  try {
    return await cached("calendar", 60 * MIN, () => fetchPublicJson<{ generatedAt: string; events: CalendarEvent[] }>("p/calendar.json"));
  } catch {
    return null;
  }
}

/** Quote for an instrument, derived from the best available source. */
export function quoteFromSummary(e: SummaryEntry | undefined, live?: Quote) {
  if (live) return { last: live.price, changePct: live.changePct ?? null, date: live.time, status: live.meta.status, provider: live.meta.provider };
  if (!e || e.last == null) return null;
  return {
    last: e.last,
    changePct: e.prev ? e.last / e.prev - 1 : null,
    date: e.date,
    status: e.status === "demo" ? ("demo" as const) : ("eod" as const),
    provider: e.status === "demo" ? "DEMO" : "Yahoo Finance via yfinance (expérimental)",
  };
}
