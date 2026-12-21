/**
 * Providers called directly from the browser (CORS-enabled, personal use, nothing redistributed).
 *  - CoinGecko public API (no key; attribution required)          → crypto
 *  - Frankfurter (ECB reference rates, no key)                     → FX
 *  - Twelve Data (user's OWN free key, stored on device only)      → stocks/ETF/indices fallback
 *  - GDELT DOC 2.0 (no key)                                       → news headlines + links
 *  - World Bank API v2 (no key, CC BY 4.0)                        → macro fallback
 */
import type { Bar } from "../../fin/indicators";
import type { History, MacroSeries, NewsItem, Quote } from "../types";
import { ProviderError, getJson, rateLimit } from "./http";

const now = () => new Date().toISOString();

// ---------- CoinGecko ----------
export async function coingeckoQuotes(ids: string[]): Promise<Record<string, Quote>> {
  rateLimit("CoinGecko", 20);
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids.map(encodeURIComponent).join(",")}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_last_updated_at=true`;
  const j = await getJson<Record<string, { usd: number; usd_24h_change?: number; usd_24h_vol?: number; last_updated_at?: number }>>(url, "CoinGecko");
  const out: Record<string, Quote> = {};
  for (const [id, v] of Object.entries(j)) {
    if (typeof v?.usd !== "number") continue;
    const t = v.last_updated_at ? new Date(v.last_updated_at * 1000).toISOString() : now();
    const pct = v.usd_24h_change ?? null;
    out[id] = {
      symbol: id,
      price: v.usd,
      changePct: pct != null ? pct / 100 : null,
      prevClose: pct != null ? v.usd / (1 + pct / 100) : null,
      change: pct != null ? v.usd - v.usd / (1 + pct / 100) : null,
      volume: v.usd_24h_vol ?? null,
      time: t,
      meta: { provider: "CoinGecko", source: "Agrégat multi-exchanges CoinGecko", sourceUrl: "https://www.coingecko.com", retrievedAt: now(), publishedAt: t, currency: "USD", frequency: "irregular", status: "delayed", license: "CoinGecko API terms — attribution" },
    };
  }
  return out;
}

export async function coingeckoHistory(id: string, days: number | "max" = 365): Promise<History> {
  rateLimit("CoinGecko", 20);
  const j = await getJson<{ prices: [number, number][]; total_volumes: [number, number][] }>(
    `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}&interval=daily`,
    "CoinGecko",
  );
  if (!Array.isArray(j.prices) || !j.prices.length) throw new ProviderError("CoinGecko : historique vide", "CoinGecko", "format");
  const vol = new Map(j.total_volumes.map(([t, v]) => [new Date(t).toISOString().slice(0, 10), v]));
  const byDay = new Map<string, number>();
  for (const [t, p] of j.prices) byDay.set(new Date(t).toISOString().slice(0, 10), p);
  // CoinGecko gives one price per day (no OHLC on this endpoint) → close-only bars, flagged.
  const bars: Bar[] = [...byDay.entries()].map(([d, p]) => ({ time: d, open: p, high: p, low: p, close: p, volume: vol.get(d) ?? null }));
  return { symbol: id, bars, adjusted: false, meta: { provider: "CoinGecko", retrievedAt: now(), frequency: "daily", status: "historical", currency: "USD", license: "CoinGecko API terms — attribution", publishedAt: bars[bars.length - 1]?.time } };
}

// ---------- Frankfurter (ECB) ----------
export async function frankfurterLatest(base = "EUR"): Promise<{ date: string; rates: Record<string, number> }> {
  return getJson(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`, "Frankfurter");
}

export async function frankfurterSeries(from: string, to: string, startIso: string): Promise<{ time: string; value: number }[]> {
  const j = await getJson<{ rates: Record<string, Record<string, number>> }>(
    `https://api.frankfurter.dev/v1/${startIso}..?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`,
    "Frankfurter",
  );
  return Object.entries(j.rates)
    .map(([d, r]) => ({ time: d, value: r[to] }))
    .filter((p) => typeof p.value === "number")
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** Rate to convert 1 unit of `from` into `to` at (or before) `date`. */
export async function frankfurterRate(from: string, to: string, date?: string): Promise<{ rate: number; date: string }> {
  if (from === to) return { rate: 1, date: date ?? now().slice(0, 10) };
  const j = await getJson<{ date: string; rates: Record<string, number> }>(
    `https://api.frankfurter.dev/v1/${date ?? "latest"}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`,
    "Frankfurter",
  );
  const r = j.rates?.[to];
  if (typeof r !== "number") throw new ProviderError(`Frankfurter : taux ${from}/${to} indisponible`, "Frankfurter", "notfound");
  return { rate: r, date: j.date };
}

// ---------- Twelve Data (user key) ----------
export async function twelveDataHistory(symbol: string, apiKey: string, outputsize = 1500): Promise<History> {
  rateLimit("Twelve Data", 8);
  const j = await getJson<{ status?: string; message?: string; code?: number; meta?: { currency?: string; exchange?: string }; values?: { datetime: string; open: string; high: string; low: string; close: string; volume?: string }[] }>(
    `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day&outputsize=${outputsize}&apikey=${encodeURIComponent(apiKey)}`,
    "Twelve Data",
  );
  if (j.status === "error") throw new ProviderError(`Twelve Data : ${j.message ?? "erreur"}`, "Twelve Data", j.code === 429 ? "quota" : j.code === 401 ? "auth" : "notfound");
  const bars: Bar[] = (j.values ?? [])
    .map((v) => ({ time: v.datetime.slice(0, 10), open: +v.open, high: +v.high, low: +v.low, close: +v.close, volume: v.volume != null ? +v.volume : null }))
    .filter((b) => Number.isFinite(b.close))
    .reverse();
  return {
    symbol,
    bars,
    adjusted: false,
    meta: { provider: "Twelve Data (clé personnelle)", retrievedAt: now(), exchange: j.meta?.exchange, currency: j.meta?.currency, frequency: "daily", status: "eod", publishedAt: bars[bars.length - 1]?.time, license: "Twelve Data terms — usage personnel" },
  };
}

/** Map our Yahoo-style ids to Twelve Data symbols where they differ. */
export function toTwelveDataSymbol(s: string): string | null {
  if (s.startsWith("^") || s.endsWith("=F") || s.endsWith("=X")) return null; // indices/futures not on the free plan
  const m = s.match(/^(.+)\.(PA|DE|AS|SW|L|T|HK|MI)$/);
  if (m) {
    const ex: Record<string, string> = { PA: "XPAR", DE: "XETR", AS: "XAMS", SW: "XSWX", L: "XLON", T: "XJPX", HK: "XHKG", MI: "XMIL" };
    return `${m[1]}:${ex[m[2]]}`;
  }
  return s.replace("-", ".");
}

// ---------- GDELT ----------
export async function gdeltNews(query: string, max = 25): Promise<NewsItem[]> {
  rateLimit("GDELT", 10);
  const j = await getJson<{ articles?: { url: string; title: string; seendate: string; domain: string; sourcecountry?: string }[] }>(
    `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(`${query} sourcelang:french`)}&mode=artlist&format=json&maxrecords=${max}&sort=datedesc&timespan=7d`,
    "GDELT",
  );
  return (j.articles ?? []).map((a) => ({
    title: a.title,
    url: a.url,
    source: a.domain,
    published: a.seendate ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}T${a.seendate.slice(9, 11)}:${a.seendate.slice(11, 13)}:00Z` : null,
    topic: "entreprise",
    country: a.sourcecountry,
    lang: "fr",
  }));
}

// ---------- World Bank ----------
export async function worldBankSeries(indicator: string, country: string, label: string, unit: string): Promise<MacroSeries> {
  const j = await getJson<[unknown, { date: string; value: number | null }[] | null]>(
    `https://api.worldbank.org/v2/country/${encodeURIComponent(country)}/indicator/${encodeURIComponent(indicator)}?format=json&per_page=80`,
    "Banque mondiale",
  );
  const rows = (j?.[1] ?? []).filter((r) => r.value != null).map((r) => ({ t: r.date, v: r.value as number }));
  rows.sort((a, b) => a.t.localeCompare(b.t));
  return {
    id: `WB:${indicator}:${country}`,
    label,
    country,
    unit,
    frequency: "annual",
    provider: "Banque mondiale (navigateur)",
    source: "World Bank — World Development Indicators",
    sourceUrl: `https://data.worldbank.org/indicator/${indicator}?locations=${country}`,
    license: "CC BY 4.0",
    points: rows,
    retrievedAt: now(),
    status: "historical",
  };
}
