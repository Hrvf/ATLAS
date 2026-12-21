/**
 * HTTP helper with timeout, quota-aware errors and last-good-value cache (IndexedDB).
 * When the network fails, the last cached value is returned with `stale: true`
 * so the UI can show its date instead of inventing data.
 */
import { cacheGet, cacheSet } from "../../storage/db";

export class ProviderError extends Error {
  constructor(
    message: string,
    public provider: string,
    public kind: "network" | "quota" | "auth" | "notfound" | "format" | "cors" = "network",
  ) {
    super(message);
  }
}

export interface Cached<T> {
  value: T;
  fetchedAt: string;
  stale: boolean;
  error?: string;
}

const memo = new Map<string, { at: number; v: Cached<unknown> }>();
const inflight = new Map<string, Promise<Cached<unknown>>>();

export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 12000): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

/**
 * Fetch through a cache. `ttlMs` = how long a cached value is considered fresh.
 * On failure, falls back to any cached value (stale) or rethrows.
 */
export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<Cached<T>> {
  const m = memo.get(key);
  if (m && Date.now() - m.at < ttlMs) return m.v as Cached<T>;
  const running = inflight.get(key);
  if (running) return running as Promise<Cached<T>>;
  const p = (async () => {
    let persisted: { value: T; storedAt: number } | undefined;
    try {
      persisted = await cacheGet<T>(key);
    } catch {
      /* IndexedDB unavailable (private mode) */
    }
    if (persisted && Date.now() - persisted.storedAt < ttlMs) {
      const v = { value: persisted.value, fetchedAt: new Date(persisted.storedAt).toISOString(), stale: false };
      memo.set(key, { at: persisted.storedAt, v });
      return v;
    }
    try {
      const value = await loader();
      const v = { value, fetchedAt: new Date().toISOString(), stale: false };
      memo.set(key, { at: Date.now(), v });
      cacheSet(key, value).catch(() => undefined);
      return v;
    } catch (e) {
      if (persisted) return { value: persisted.value, fetchedAt: new Date(persisted.storedAt).toISOString(), stale: true, error: (e as Error).message };
      throw e;
    }
  })();
  inflight.set(key, p);
  try {
    return await p;
  } finally {
    inflight.delete(key);
  }
}

export async function getJson<T>(url: string, provider: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetchWithTimeout(url, init);
  } catch (e) {
    throw new ProviderError(`${provider} injoignable (${(e as Error).name === "AbortError" ? "délai dépassé" : "réseau/CORS"})`, provider, "network");
  }
  if (res.status === 429) throw new ProviderError(`${provider} : quota atteint (HTTP 429)`, provider, "quota");
  if (res.status === 401 || res.status === 403) throw new ProviderError(`${provider} : clé API refusée (HTTP ${res.status})`, provider, "auth");
  if (res.status === 404) throw new ProviderError(`${provider} : ressource introuvable`, provider, "notfound");
  if (!res.ok) throw new ProviderError(`${provider} : HTTP ${res.status}`, provider, "network");
  try {
    return (await res.json()) as T;
  } catch {
    throw new ProviderError(`${provider} : réponse illisible`, provider, "format");
  }
}

/** Simple client-side rate limiter (token bucket per provider) to stay inside free quotas. */
const buckets = new Map<string, number[]>();
export function rateLimit(provider: string, maxPerMinute: number) {
  const now = Date.now();
  const arr = (buckets.get(provider) ?? []).filter((t) => now - t < 60000);
  if (arr.length >= maxPerMinute) throw new ProviderError(`${provider} : limite locale de ${maxPerMinute} requêtes/minute atteinte, réessayez dans un instant`, provider, "quota");
  arr.push(now);
  buckets.set(provider, arr);
}
