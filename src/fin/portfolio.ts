/**
 * Portfolio accounting engine (weighted-average cost / PRU-PMP method).
 * All personal data stays on the device (IndexedDB). Nothing here touches the network.
 */
import { xirr, type DatedCashflow } from "./tvm";

export type TxType = "BUY" | "SELL" | "DIVIDEND" | "FEE" | "DEPOSIT" | "WITHDRAWAL" | "SPLIT";

export interface Transaction {
  id: string;
  portfolioId: string;
  date: string; // YYYY-MM-DD
  type: TxType;
  symbol?: string; // required for BUY / SELL / DIVIDEND / SPLIT
  quantity?: number; // shares (BUY/SELL); split ratio for SPLIT (e.g. 4 for 4-for-1)
  price?: number; // in `currency`
  amount?: number; // cash amount for DIVIDEND / FEE / DEPOSIT / WITHDRAWAL (in `currency`)
  fees?: number; // in `currency`
  currency: string;
  fxToBase: number; // 1 unit of `currency` = fxToBase units of base currency, at the transaction date
  note?: string;
}

export interface Portfolio {
  id: string;
  name: string;
  baseCurrency: string;
  benchmark?: string;
  createdAt: string;
}

export interface Position {
  symbol: string;
  currency: string;
  quantity: number;
  avgCostLocal: number; // per share, local currency, including buy fees
  costBase: number; // total cost in base currency (historical FX)
  realizedBase: number;
  dividendsBase: number;
}

export interface PortfolioState {
  positions: Map<string, Position>;
  cashBase: number;
  realizedBase: number;
  dividendsBase: number;
  feesBase: number;
  externalFlows: DatedCashflow[]; // + = money put in by investor (base ccy)
  implicitDeposits: number;
  errors: string[];
}

export function validateTransaction(t: Partial<Transaction>): string[] {
  const e: string[] = [];
  if (!t.date || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) e.push("Date invalide (AAAA-MM-JJ).");
  if (!t.type) e.push("Type manquant.");
  if (!t.currency || !/^[A-Z]{3}$/.test(t.currency)) e.push("Devise ISO invalide.");
  if (!(Number(t.fxToBase) > 0)) e.push("Taux de change vers la devise de base invalide.");
  if (t.type === "BUY" || t.type === "SELL") {
    if (!t.symbol) e.push("Symbole requis.");
    if (!(Number(t.quantity) > 0)) e.push("Quantité positive requise.");
    if (!(Number(t.price) >= 0)) e.push("Prix invalide.");
  }
  if (t.type === "SPLIT" && !(Number(t.quantity) > 0)) e.push("Ratio de split invalide.");
  if ((t.type === "DIVIDEND" || t.type === "FEE" || t.type === "DEPOSIT" || t.type === "WITHDRAWAL") && !(Number(t.amount) >= 0)) e.push("Montant invalide.");
  if (t.fees != null && Number(t.fees) < 0) e.push("Frais négatifs.");
  return e;
}

export function sortTx(txs: Transaction[]): Transaction[] {
  const order: Record<TxType, number> = { DEPOSIT: 0, SPLIT: 1, BUY: 2, SELL: 3, DIVIDEND: 4, FEE: 5, WITHDRAWAL: 6 };
  return [...txs].sort((a, b) => a.date.localeCompare(b.date) || order[a.type] - order[b.type]);
}

/** Replay transactions up to (and including) `asOf`. */
export function replay(txs: Transaction[], asOf = "9999-12-31"): PortfolioState {
  const st: PortfolioState = { positions: new Map(), cashBase: 0, realizedBase: 0, dividendsBase: 0, feesBase: 0, externalFlows: [], implicitDeposits: 0, errors: [] };
  const spendCash = (amountBase: number, date: string) => {
    st.cashBase -= amountBase;
    if (st.cashBase < -1e-9) {
      // Buy not funded by a recorded deposit → treat the shortfall as an implicit deposit.
      const shortfall = -st.cashBase;
      st.implicitDeposits += shortfall;
      st.externalFlows.push({ date, amount: shortfall });
      st.cashBase = 0;
    }
  };
  for (const t of sortTx(txs)) {
    if (t.date > asOf) break;
    const fx = t.fxToBase;
    const fees = t.fees ?? 0;
    switch (t.type) {
      case "DEPOSIT":
        st.cashBase += (t.amount ?? 0) * fx;
        st.externalFlows.push({ date: t.date, amount: (t.amount ?? 0) * fx });
        break;
      case "WITHDRAWAL":
        st.cashBase -= (t.amount ?? 0) * fx;
        st.externalFlows.push({ date: t.date, amount: -(t.amount ?? 0) * fx });
        break;
      case "FEE":
        st.feesBase += (t.amount ?? 0) * fx;
        spendCash((t.amount ?? 0) * fx, t.date);
        break;
      case "BUY": {
        const q = t.quantity as number;
        const costLocal = q * (t.price as number) + fees;
        const p = st.positions.get(t.symbol as string) ?? { symbol: t.symbol as string, currency: t.currency, quantity: 0, avgCostLocal: 0, costBase: 0, realizedBase: 0, dividendsBase: 0 };
        p.avgCostLocal = (p.avgCostLocal * p.quantity + costLocal) / (p.quantity + q);
        p.quantity += q;
        p.costBase += costLocal * fx;
        st.positions.set(p.symbol, p);
        st.feesBase += fees * fx;
        spendCash(costLocal * fx, t.date);
        break;
      }
      case "SELL": {
        const p = st.positions.get(t.symbol as string);
        const q = t.quantity as number;
        if (!p || p.quantity + 1e-9 < q) {
          st.errors.push(`${t.date} : vente de ${q} ${t.symbol} supérieure à la position détenue.`);
          break;
        }
        const proceedsLocal = q * (t.price as number) - fees;
        const costShareBase = (p.costBase / p.quantity) * q;
        const realized = proceedsLocal * fx - costShareBase;
        p.realizedBase += realized;
        st.realizedBase += realized;
        p.costBase -= costShareBase;
        p.quantity -= q;
        st.cashBase += proceedsLocal * fx;
        st.feesBase += fees * fx;
        if (p.quantity < 1e-9) st.positions.delete(p.symbol);
        break;
      }
      case "DIVIDEND": {
        const net = ((t.amount ?? 0) - fees) * fx;
        st.cashBase += net;
        st.dividendsBase += net;
        const p = t.symbol ? st.positions.get(t.symbol) : undefined;
        if (p) p.dividendsBase += net;
        break;
      }
      case "SPLIT": {
        const p = st.positions.get(t.symbol as string);
        const ratio = t.quantity as number;
        if (p) {
          p.quantity *= ratio;
          p.avgCostLocal /= ratio;
        }
        break;
      }
    }
  }
  return st;
}

export interface Valued {
  symbol: string;
  quantity: number;
  price: number | null;
  priceDate: string | null;
  currency: string;
  valueBase: number | null;
  costBase: number;
  unrealizedBase: number | null;
  unrealizedPct: number | null;
  weight: number | null;
}

export type PriceLookup = (symbol: string, date?: string) => { price: number; date: string } | null;
export type FxLookup = (currency: string, date?: string) => number | null; // 1 ccy = x base

export function valuePositions(st: PortfolioState, price: PriceLookup, fx: FxLookup, date?: string) {
  const rows: Valued[] = [];
  let invested = 0;
  let missing = 0;
  for (const p of st.positions.values()) {
    const q = price(p.symbol, date);
    const rate = fx(p.currency, date);
    const valueBase = q && rate != null ? q.price * p.quantity * rate : null;
    if (valueBase == null) missing++;
    else invested += valueBase;
    rows.push({
      symbol: p.symbol,
      quantity: p.quantity,
      price: q?.price ?? null,
      priceDate: q?.date ?? null,
      currency: p.currency,
      valueBase,
      costBase: p.costBase,
      unrealizedBase: valueBase != null ? valueBase - p.costBase : null,
      unrealizedPct: valueBase != null && p.costBase > 0 ? valueBase / p.costBase - 1 : null,
      weight: null,
    });
  }
  const total = invested + st.cashBase;
  for (const r of rows) r.weight = r.valueBase != null && total > 0 ? r.valueBase / total : null;
  return { rows, investedBase: invested, cashBase: st.cashBase, totalBase: total, missingPrices: missing };
}

export interface NavPoint {
  date: string;
  value: number;
  flow: number; // external flow on that date (base)
}

/** Daily NAV series over `dates` (must be sorted), used for TWR and risk metrics. */
export function navSeries(txs: Transaction[], dates: string[], price: PriceLookup, fx: FxLookup): NavPoint[] {
  const out: NavPoint[] = [];
  let prevFlows = 0;
  for (const d of dates) {
    const st = replay(txs, d);
    const v = valuePositions(st, price, fx, d);
    if (v.missingPrices > 0) continue;
    const cum = st.externalFlows.reduce((s, f) => s + f.amount, 0);
    out.push({ date: d, value: v.totalBase, flow: cum - prevFlows });
    prevFlows = cum;
  }
  return out;
}

/** Time-weighted return: flows assumed at start of day → r_t = V_t / (V_{t−1} + F_t) − 1. */
export function twrReturns(nav: NavPoint[]): { date: string; r: number }[] {
  const out: { date: string; r: number }[] = [];
  for (let i = 1; i < nav.length; i++) {
    const base = nav[i - 1].value + nav[i].flow;
    if (base > 0) out.push({ date: nav[i].date, r: nav[i].value / base - 1 });
  }
  return out;
}

export function twr(nav: NavPoint[]): number {
  return twrReturns(nav).reduce((a, x) => a * (1 + x.r), 1) - 1;
}

/** Money-weighted return (XIRR) — investor perspective: contributions negative, final value positive. */
export function mwr(st: PortfolioState, finalValue: number, asOf: string): number {
  const flows = st.externalFlows.map((f) => ({ date: f.date, amount: -f.amount }));
  flows.push({ date: asOf, amount: finalValue });
  return xirr(flows);
}

export function allocationBy<T extends { valueBase: number | null }>(rows: T[], key: (r: T) => string): { key: string; value: number; weight: number }[] {
  const m = new Map<string, number>();
  let tot = 0;
  for (const r of rows) {
    if (r.valueBase == null) continue;
    const k = key(r) || "Inconnu";
    m.set(k, (m.get(k) ?? 0) + r.valueBase);
    tot += r.valueBase;
  }
  return [...m.entries()].map(([k, v]) => ({ key: k, value: v, weight: tot ? v / tot : 0 })).sort((a, b) => b.value - a.value);
}

/** Herfindahl-Hirschman concentration index on weights (0–1) and effective number of positions. */
export function concentration(weights: number[]) {
  const w = weights.filter((x) => x > 0);
  const s = w.reduce((a, b) => a + b, 0);
  const hhi = w.reduce((a, b) => a + (b / s) ** 2, 0);
  return { hhi, effectiveN: hhi > 0 ? 1 / hhi : 0, top: Math.max(0, ...w.map((x) => x / s)) };
}

export function stressTest(rows: { symbol: string; valueBase: number | null; beta?: number | null }[], marketShock: number) {
  return rows.reduce((s, r) => s + (r.valueBase ?? 0) * (r.beta ?? 1) * marketShock, 0);
}
