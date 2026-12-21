/** Glue between the portfolio engine (pure) and the data layer (prices, FX). */
import { getAll, getOne, put, remove, uid } from "../storage/db";
import { getHistory, instrument } from "../data/service";
import { frankfurterRate, frankfurterSeries } from "../data/providers/browser";
import { cached } from "../data/providers/http";
import type { Bar } from "../fin/indicators";
import { navSeries, replay, twrReturns, valuePositions, type FxLookup, type Portfolio, type PriceLookup, type Transaction } from "../fin/portfolio";

export const loadPortfolios = async (): Promise<Portfolio[]> => {
  const all = await getAll<Portfolio>("portfolios");
  if (!all.length) {
    const p: Portfolio = { id: uid(), name: "Mon portefeuille", baseCurrency: "EUR", benchmark: "^GSPC", createdAt: new Date().toISOString() };
    await put("portfolios", p);
    return [p];
  }
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};
export const savePortfolio = (p: Portfolio) => put("portfolios", p);
export async function deletePortfolio(id: string) {
  for (const t of await loadTransactions(id)) await remove("transactions", t.id);
  await remove("portfolios", id);
}
export const loadTransactions = async (portfolioId: string) => (await getAll<Transaction>("transactions")).filter((t) => t.portfolioId === portfolioId);
export const saveTransaction = (t: Transaction) => put("transactions", t);
export const deleteTransaction = (id: string) => remove("transactions", id);
export const getPortfolio = (id: string) => getOne<Portfolio>("portfolios", id);

/** Quotes in GBp (pence) are converted to GBP. */
export function normCurrency(cur: string): { cur: string; factor: number } {
  return cur === "GBp" || cur === "GBX" ? { cur: "GBP", factor: 0.01 } : { cur, factor: 1 };
}

/** Latest FX rate 1 `from` = x `to` (ECB reference rates via Frankfurter). */
export async function fxRate(from: string, to: string, date?: string): Promise<number> {
  const a = normCurrency(from);
  if (a.cur === to) return a.factor;
  const r = await cached(`fx:${a.cur}:${to}:${date ?? "latest"}`, date ? 30 * 86400000 : 3600000, () => frankfurterRate(a.cur, to, date));
  return r.value.rate * a.factor;
}

function lastAtOrBefore<T extends { time: string }>(arr: T[], date: string): T | null {
  let lo = 0;
  let hi = arr.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].time <= date) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans >= 0 ? arr[ans] : null;
}

export interface PortfolioAnalytics {
  nav: { date: string; value: number; flow: number }[];
  returns: { date: string; r: number }[];
  benchmark: { date: string; value: number }[];
  benchmarkReturns: { date: string; r: number }[];
  histories: Map<string, Bar[]>;
  missing: string[];
  firstDate: string;
}

/** Load histories & FX, then compute the daily NAV (heavy: run on demand). */
export async function computeAnalytics(txs: Transaction[], base: string, benchmark: string): Promise<PortfolioAnalytics> {
  const symbols = [...new Set(txs.filter((t) => t.symbol).map((t) => t.symbol as string))];
  const firstDate = txs.map((t) => t.date).sort()[0];
  const histories = new Map<string, Bar[]>();
  const missing: string[] = [];
  await Promise.all(
    symbols.map(async (s) => {
      try {
        histories.set(s, (await getHistory(s)).bars);
      } catch {
        missing.push(s);
      }
    }),
  );
  const currencies = [...new Set(symbols.map((s) => normCurrency(instrument(s)?.cur ?? txs.find((t) => t.symbol === s)?.currency ?? base).cur))].filter((c) => c !== base);
  const fxSeries = new Map<string, { time: string; value: number }[]>();
  await Promise.all(
    currencies.map(async (c) => {
      try {
        const r = await cached(`fxs:${c}:${base}:${firstDate}`, 6 * 3600000, () => frankfurterSeries(c, base, firstDate));
        fxSeries.set(c, r.value);
      } catch {
        missing.push(`FX ${c}/${base}`);
      }
    }),
  );
  const price: PriceLookup = (s, d) => {
    const h = histories.get(s);
    if (!h) return null;
    const b = lastAtOrBefore(h, d ?? "9999");
    return b ? { price: b.close, date: b.time } : null;
  };
  const fx: FxLookup = (c, d) => {
    const n = normCurrency(c);
    if (n.cur === base) return n.factor;
    const s = fxSeries.get(n.cur);
    const p = s ? lastAtOrBefore(s, d ?? "9999") : null;
    return p ? p.value * n.factor : null;
  };
  let benchBars: Bar[] = [];
  try {
    benchBars = (await getHistory(benchmark)).bars;
  } catch {
    missing.push(`benchmark ${benchmark}`);
  }
  const dateSource = benchBars.length ? benchBars : (histories.values().next().value ?? []);
  const dates = dateSource.map((b) => b.time).filter((d) => d >= firstDate);
  // Positions denominated in their instrument currency: rebuild a lookup keyed by tx currency
  const nav = navSeries(txs, dates, price, fx);
  const returns = twrReturns(nav);
  const bench = benchBars.filter((b) => b.time >= (nav[0]?.date ?? firstDate)).map((b) => ({ date: b.time, value: b.close }));
  const benchmarkReturns = bench.slice(1).map((p, i) => ({ date: p.date, r: p.value / bench[i].value - 1 }));
  return { nav, returns, benchmark: bench, benchmarkReturns, histories, missing, firstDate };
}

/** Current valuation with latest prices (summary) and latest FX. */
export async function currentValuation(txs: Transaction[], base: string, lastPrice: (s: string) => { price: number; date: string } | null) {
  const st = replay(txs);
  const curs = [...new Set([...st.positions.values()].map((p) => p.currency))];
  const rates = new Map<string, number | null>();
  await Promise.all(
    curs.map(async (c) => {
      try {
        rates.set(c, await fxRate(c, base));
      } catch {
        rates.set(c, null);
      }
    }),
  );
  return { st, v: valuePositions(st, lastPrice, (c) => (normCurrency(c).cur === base ? normCurrency(c).factor : (rates.get(c) ?? null))) };
}
