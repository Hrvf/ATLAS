/**
 * App settings (device-local). Reactive store compatible with useSyncExternalStore.
 */
import { useSyncExternalStore } from "react";
import { kvGet, kvSet } from "../storage/db";

export interface Settings {
  demo: boolean;
  baseCurrency: string;
  apiKeys: { twelvedata?: string };
  hasDataKey: boolean;
  riskFree: number; // annual, for Sharpe
  defaultBenchmark: string;
  onboarded: boolean;
}

const DEFAULTS: Settings = { demo: false, baseCurrency: "EUR", apiKeys: {}, hasDataKey: false, riskFree: 0.02, defaultBenchmark: "^GSPC", onboarded: false };

let state: Settings = { ...DEFAULTS };
const listeners = new Set<() => void>();
let loaded = false;

export async function loadSettings() {
  if (loaded) return state;
  try {
    const s = await kvGet<Partial<Settings>>("settings");
    const keys = await kvGet<Settings["apiKeys"]>("apiKeys");
    const dk = await kvGet<CryptoKey>("dataKey");
    state = { ...DEFAULTS, ...(s ?? {}), apiKeys: keys ?? {}, hasDataKey: !!dk };
  } catch {
    /* private browsing: keep defaults in memory */
  }
  loaded = true;
  emit();
  return state;
}

function emit() {
  for (const l of listeners) l();
}

export function getSettings() {
  return state;
}

export async function updateSettings(patch: Partial<Settings>) {
  state = { ...state, ...patch };
  emit();
  const { apiKeys, hasDataKey: _h, ...rest } = state;
  try {
    await kvSet("settings", rest);
    if (patch.apiKeys) await kvSet("apiKeys", apiKeys);
  } catch {
    /* ignore */
  }
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}
