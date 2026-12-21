/**
 * DEMO mode generator. Produces SYNTHETIC series, deterministic per symbol, ONLY when the
 * user explicitly enables DEMO mode. Every object is flagged `status: "demo"` and the UI
 * shows a persistent orange "DEMO — données simulées" banner. Never mixed with real data.
 */
import { mulberry32 } from "../../fin/backtest";
import type { Bar } from "../../fin/indicators";
import type { History, Instrument, SummaryEntry } from "../types";
import type { Fundamentals } from "../../fin/statements";

const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

const startPrice = (i: Instrument) =>
  ({ index: 5000, equity: 150, etf: 90, crypto: 30000, fx: 1.1, commodity: 70, rate: 4 })[i.c] * (0.5 + (Math.abs(hash(i.s)) % 100) / 100);

export function demoHistory(inst: Instrument, days = 1300): History {
  const rnd = mulberry32(Math.abs(hash(inst.s)));
  const vol = { index: 0.011, equity: 0.018, etf: 0.01, crypto: 0.035, fx: 0.005, commodity: 0.02, rate: 0.02 }[inst.c];
  const bars: Bar[] = [];
  let p = startPrice(inst);
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const d = new Date(end.getTime() - days * 1.45 * 86400000);
  while (d <= end) {
    const dow = d.getUTCDay();
    if (inst.c === "crypto" || (dow !== 0 && dow !== 6)) {
      const g = (rnd() + rnd() + rnd() - 1.5) * 2 * vol + 0.0003;
      const o = p * (1 + (rnd() - 0.5) * vol * 0.3);
      p = Math.max(0.01, p * (1 + g));
      const hi = Math.max(o, p) * (1 + rnd() * vol * 0.6);
      const lo = Math.min(o, p) * (1 - rnd() * vol * 0.6);
      bars.push({ time: d.toISOString().slice(0, 10), open: o, high: hi, low: lo, close: p, volume: Math.round(1e6 * (0.5 + rnd())) });
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return {
    symbol: inst.s,
    bars: bars.slice(-days),
    adjusted: false,
    meta: { provider: "DEMO", retrievedAt: new Date().toISOString(), status: "demo", frequency: "daily", currency: inst.cur },
  };
}

export function demoSummary(inst: Instrument): SummaryEntry {
  const h = demoHistory(inst, 300);
  const c = h.bars.map((b) => b.close);
  const last = c[c.length - 1];
  const at = (n: number) => (c.length > n ? last / c[c.length - 1 - n] - 1 : null);
  return {
    s: inst.s,
    last,
    prev: c[c.length - 2],
    date: h.bars[h.bars.length - 1].time,
    spark: c.slice(-30),
    perf: { "1w": at(5), "1m": at(21), "3m": at(63), "6m": at(126), "1y": at(252) },
    hi52: Math.max(...c.slice(-252)),
    lo52: Math.min(...c.slice(-252)),
    status: "demo",
  };
}

export function demoFundamentals(inst: Instrument): Fundamentals {
  const rnd = mulberry32(Math.abs(hash(inst.s)) + 1);
  let rev = 10e9 * (0.5 + rnd() * 5);
  const years = [];
  for (let fy = new Date().getFullYear() - 6; fy < new Date().getFullYear(); fy++) {
    rev *= 1 + (rnd() - 0.3) * 0.2;
    const ebit = rev * (0.1 + rnd() * 0.15);
    years.push({
      fy,
      periodEnd: `${fy}-12-31`,
      currency: inst.cur,
      revenue: rev,
      costOfRevenue: rev * 0.55,
      operatingIncome: ebit,
      da: rev * 0.04,
      interestExpense: rev * 0.01,
      pretaxIncome: ebit - rev * 0.01,
      incomeTax: (ebit - rev * 0.01) * 0.24,
      netIncome: (ebit - rev * 0.01) * 0.76,
      sharesDiluted: 1e9,
      epsDiluted: ((ebit - rev * 0.01) * 0.76) / 1e9,
      totalAssets: rev * 1.4,
      totalLiabilities: rev * 0.8,
      equity: rev * 0.6,
      cash: rev * 0.1,
      inventory: rev * 0.08,
      receivables: rev * 0.12,
      payables: rev * 0.1,
      currentAssets: rev * 0.45,
      currentLiabilities: rev * 0.3,
      totalDebt: rev * 0.35,
      cfo: ebit * 1.1,
      cfi: -rev * 0.06,
      cff: -rev * 0.04,
      capex: rev * 0.05,
      dividendsPaid: ebit * 0.25,
      buybacks: ebit * 0.1,
    });
  }
  return { symbol: inst.s, name: inst.n, source: "DEMO — états financiers simulés", retrievedAt: new Date().toISOString(), years };
}
