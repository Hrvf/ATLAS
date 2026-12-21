/**
 * Watchlists & alerts (device-local). A static PWA cannot run in the background on iOS,
 * so alerts are evaluated when the app is opened / refreshed (documented in LIMITATIONS.md).
 */
import { getAll, put, remove, uid } from "../storage/db";
import type { MarketState } from "../data/useMarket";
import type { MacroSeries } from "../data/types";

export interface Watchlist {
  id: string;
  name: string;
  symbols: string[];
  createdAt: string;
}

export type AlertKind = "priceAbove" | "priceBelow" | "dayChangeAbove" | "dayChangeBelow" | "earningsWithin" | "macroAbove" | "macroBelow";

export interface Alert {
  id: string;
  kind: AlertKind;
  symbol?: string;
  seriesId?: string;
  threshold: number;
  active: boolean;
  note?: string;
  createdAt: string;
  lastTriggered?: string;
}

export interface Triggered {
  alert: Alert;
  message: string;
  value: number | string;
}

export const DEFAULT_WATCHLIST: Watchlist = { id: "default", name: "Favoris", symbols: ["^GSPC", "^FCHI", "BTC-USD", "EURUSD=X", "AAPL", "MC.PA"], createdAt: "" };

export async function loadWatchlists(): Promise<Watchlist[]> {
  try {
    const all = await getAll<Watchlist>("watchlists");
    if (!all.length) {
      const d = { ...DEFAULT_WATCHLIST, createdAt: new Date().toISOString() };
      await put("watchlists", d);
      return [d];
    }
    return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [DEFAULT_WATCHLIST];
  }
}

export const saveWatchlist = (w: Watchlist) => put("watchlists", w);
export const deleteWatchlist = (id: string) => remove("watchlists", id);
export const newWatchlist = (name: string): Watchlist => ({ id: uid(), name, symbols: [], createdAt: new Date().toISOString() });

export async function toggleFavorite(symbol: string): Promise<boolean> {
  const lists = await loadWatchlists();
  const fav = lists.find((l) => l.id === "default") ?? { ...DEFAULT_WATCHLIST, symbols: [] };
  const has = fav.symbols.includes(symbol);
  fav.symbols = has ? fav.symbols.filter((s) => s !== symbol) : [...fav.symbols, symbol];
  await saveWatchlist(fav);
  return !has;
}

export const loadAlerts = () => getAll<Alert>("alerts").catch(() => [] as Alert[]);
export const saveAlert = (a: Alert) => put("alerts", a);
export const deleteAlert = (id: string) => remove("alerts", id);

export function describe(a: Alert): string {
  const t = a.threshold;
  switch (a.kind) {
    case "priceAbove":
      return `${a.symbol} au-dessus de ${t}`;
    case "priceBelow":
      return `${a.symbol} en dessous de ${t}`;
    case "dayChangeAbove":
      return `${a.symbol} variation du jour > +${t} %`;
    case "dayChangeBelow":
      return `${a.symbol} variation du jour < −${Math.abs(t)} %`;
    case "earningsWithin":
      return `${a.symbol} publie ses résultats dans ≤ ${t} jours`;
    case "macroAbove":
      return `${a.seriesId} au-dessus de ${t}`;
    case "macroBelow":
      return `${a.seriesId} en dessous de ${t}`;
  }
}

/** Pure evaluation — unit tested. */
export function evaluateAlerts(alerts: Alert[], m: Pick<MarketState, "bySymbol">, macro: MacroSeries[] = [], today = new Date()): Triggered[] {
  const out: Triggered[] = [];
  for (const a of alerts) {
    if (!a.active) continue;
    const r = a.symbol ? m.bySymbol.get(a.symbol) : undefined;
    if (a.kind === "priceAbove" && r?.last != null && r.last > a.threshold) out.push({ alert: a, value: r.last, message: `${r.inst.n} cote ${r.last.toFixed(2)} (> ${a.threshold}) — donnée du ${r.date}` });
    if (a.kind === "priceBelow" && r?.last != null && r.last < a.threshold) out.push({ alert: a, value: r.last, message: `${r.inst.n} cote ${r.last.toFixed(2)} (< ${a.threshold}) — donnée du ${r.date}` });
    if (a.kind === "dayChangeAbove" && r?.changePct != null && r.changePct * 100 > a.threshold) out.push({ alert: a, value: r.changePct, message: `${r.inst.n} : ${(r.changePct * 100).toFixed(2)} % sur la dernière séance` });
    if (a.kind === "dayChangeBelow" && r?.changePct != null && r.changePct * 100 < -Math.abs(a.threshold)) out.push({ alert: a, value: r.changePct, message: `${r.inst.n} : ${(r.changePct * 100).toFixed(2)} % sur la dernière séance` });
    if (a.kind === "earningsWithin" && r?.entry?.earningsDate) {
      const days = (Date.parse(r.entry.earningsDate) - today.getTime()) / 86400000;
      if (days >= -1 && days <= a.threshold) out.push({ alert: a, value: r.entry.earningsDate, message: `${r.inst.n} publie ses résultats le ${r.entry.earningsDate}` });
    }
    if ((a.kind === "macroAbove" || a.kind === "macroBelow") && a.seriesId) {
      const s = macro.find((x) => x.id === a.seriesId);
      const last = s?.points[s.points.length - 1];
      if (last && (a.kind === "macroAbove" ? last.v > a.threshold : last.v < a.threshold)) out.push({ alert: a, value: last.v, message: `${s?.label} (${s?.country}) = ${last.v} ${s?.unit} au ${last.t}` });
    }
  }
  return out;
}

export async function checkAlertsAndNotify(triggered: Triggered[]) {
  if (!triggered.length) return;
  for (const t of triggered) await saveAlert({ ...t.alert, lastTriggered: new Date().toISOString() });
  // Local notification only if the user granted permission (iOS ≥ 16.4, app installed on the Home Screen).
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      const body = triggered.map((t) => t.message).join("\n");
      if (reg) await reg.showNotification("ATLAS — alertes", { body, icon: "./icons/icon-192.png", tag: "atlas-alerts" });
      else new Notification("ATLAS — alertes", { body });
    } catch {
      /* ignore */
    }
  }
}
