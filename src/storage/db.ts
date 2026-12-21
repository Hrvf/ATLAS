/**
 * Minimal promise wrapper over IndexedDB. All personal data lives here, on the device only.
 */
export const DB_NAME = "atlas-terminal";
export const DB_VERSION = 1;

export const STORES = ["kv", "portfolios", "transactions", "watchlists", "alerts", "notes", "paper", "cache"] as const;
export type StoreName = (typeof STORES)[number];

/** Stores that hold personal data and are included in backups. `cache` is excluded. */
export const PERSONAL_STORES: StoreName[] = ["portfolios", "transactions", "watchlists", "alerts", "notes", "paper", "kv"];

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) {
        if (!db.objectStoreNames.contains(s)) {
          const store = db.createObjectStore(s, s === "kv" || s === "cache" ? undefined : { keyPath: "id" });
          if (s === "transactions") store.createIndex("portfolioId", "portfolioId");
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** For tests only. */
export function resetDbConnection() {
  dbPromise = null;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        const r = fn(s);
        let result: T;
        if (r) r.onsuccess = () => (result = r.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const kvGet = <T>(key: string) => tx<T | undefined>("kv", "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
export const kvSet = (key: string, value: unknown) => tx("kv", "readwrite", (s) => s.put(value, key)).then(() => undefined);
export const kvDel = (key: string) => tx("kv", "readwrite", (s) => s.delete(key)).then(() => undefined);

export const getAll = <T>(store: StoreName) => tx<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>);
export const getOne = <T>(store: StoreName, id: string) => tx<T | undefined>(store, "readonly", (s) => s.get(id) as IDBRequest<T | undefined>);
export const put = <T extends { id: string }>(store: StoreName, value: T) => tx(store, "readwrite", (s) => s.put(value)).then(() => value);
export const remove = (store: StoreName, id: string) => tx(store, "readwrite", (s) => s.delete(id)).then(() => undefined);
export const clearStore = (store: StoreName) => tx(store, "readwrite", (s) => s.clear()).then(() => undefined);

export async function getAllKv(): Promise<Record<string, unknown>> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const out: Record<string, unknown> = {};
    const t = db.transaction("kv", "readonly");
    const req = t.objectStore("kv").openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) {
        out[String(c.key)] = c.value;
        c.continue();
      }
    };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
  });
}

export interface CacheEntry<T> {
  value: T;
  storedAt: number;
}

export async function cacheGet<T>(key: string): Promise<CacheEntry<T> | undefined> {
  return tx<CacheEntry<T> | undefined>("cache", "readonly", (s) => s.get(key) as IDBRequest<CacheEntry<T> | undefined>);
}

export async function cacheSet<T>(key: string, value: T) {
  await tx("cache", "readwrite", (s) => s.put({ value, storedAt: Date.now() }, key));
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
