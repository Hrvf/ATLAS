/**
 * Paper trading simulator — no real order is EVER sent anywhere.
 * Orders are matched against the daily bars available AFTER the order date
 * (end-of-day data → fills are simulated at the next session, with gap handling).
 */
import type { Bar } from "./indicators";

export type OrderType = "MARKET" | "LIMIT" | "STOP" | "TAKE_PROFIT";
export type Side = "BUY" | "SELL";

export interface PaperOrder {
  id: string;
  symbol: string;
  side: Side;
  type: OrderType;
  quantity: number;
  limitPrice?: number; // LIMIT
  triggerPrice?: number; // STOP / TAKE_PROFIT
  createdAt: string; // YYYY-MM-DD (date of the data the user saw)
  status: "PENDING" | "FILLED" | "CANCELLED" | "REJECTED";
  fill?: { date: string; price: number; fee: number; realized?: number };
  note?: string;
  reason?: string;
}

export interface PaperAccount {
  id: string;
  name: string;
  currency: string;
  initialCash: number;
  cash: number;
  feeBps: number;
  minFee: number;
  slippageBps: number;
  positions: Record<string, { quantity: number; avgPrice: number }>;
  orders: PaperOrder[];
  realized: number;
  journal: { date: string; text: string }[];
}

export function newAccount(id: string, name: string, initialCash: number, currency = "EUR", feeBps = 10, slippageBps = 5, minFee = 0): PaperAccount {
  return { id, name, currency, initialCash, cash: initialCash, feeBps, minFee, slippageBps, positions: {}, orders: [], realized: 0, journal: [] };
}

/** Decide whether / at which price an order fills on `bar`. Returns null if not triggered. */
export function matchOrder(o: PaperOrder, bar: Bar): number | null {
  switch (o.type) {
    case "MARKET":
      return bar.open > 0 ? bar.open : bar.close;
    case "LIMIT": {
      const l = o.limitPrice as number;
      if (o.side === "BUY") return bar.low <= l ? Math.min(bar.open, l) : null;
      return bar.high >= l ? Math.max(bar.open, l) : null;
    }
    case "STOP": {
      const t = o.triggerPrice as number;
      if (o.side === "SELL") return bar.low <= t ? Math.min(bar.open, t) : null; // gap down fills at open
      return bar.high >= t ? Math.max(bar.open, t) : null;
    }
    case "TAKE_PROFIT": {
      const t = o.triggerPrice as number;
      if (o.side === "SELL") return bar.high >= t ? Math.max(bar.open, t) : null;
      return bar.low <= t ? Math.min(bar.open, t) : null;
    }
  }
}

/** Process pending orders against the price history of each symbol. Pure: returns a new account. */
export function processOrders(acc: PaperAccount, history: (symbol: string) => Bar[] | undefined): PaperAccount {
  const a: PaperAccount = structuredClone(acc);
  const slip = a.slippageBps / 1e4;
  for (const o of a.orders) {
    if (o.status !== "PENDING") continue;
    const bars = history(o.symbol);
    if (!bars) continue;
    for (const bar of bars) {
      if (bar.time <= o.createdAt) continue;
      const raw = matchOrder(o, bar);
      if (raw == null) continue;
      const price = o.side === "BUY" ? raw * (1 + slip) : raw * (1 - slip);
      const notional = price * o.quantity;
      const fee = Math.max(a.minFee, (notional * a.feeBps) / 1e4);
      let realized: number | undefined;
      if (o.side === "BUY") {
        if (notional + fee > a.cash + 1e-9) {
          o.status = "REJECTED";
          o.reason = `Liquidités insuffisantes le ${bar.time}`;
          break;
        }
        const p = a.positions[o.symbol] ?? { quantity: 0, avgPrice: 0 };
        p.avgPrice = (p.avgPrice * p.quantity + notional + fee) / (p.quantity + o.quantity);
        p.quantity += o.quantity;
        a.positions[o.symbol] = p;
        a.cash -= notional + fee;
      } else {
        const p = a.positions[o.symbol];
        if (!p || p.quantity + 1e-9 < o.quantity) {
          o.status = "REJECTED";
          o.reason = "Vente à découvert non autorisée";
          break;
        }
        realized = notional - fee - p.avgPrice * o.quantity;
        a.realized += realized;
        p.quantity -= o.quantity;
        if (p.quantity < 1e-9) delete a.positions[o.symbol];
        a.cash += notional - fee;
      }
      o.status = "FILLED";
      o.fill = realized === undefined ? { date: bar.time, price, fee } : { date: bar.time, price, fee, realized };
      break;
    }
  }
  return a;
}

export function accountValue(a: PaperAccount, lastPrice: (s: string) => number | null) {
  let invested = 0;
  let missing = 0;
  for (const [s, p] of Object.entries(a.positions)) {
    const px = lastPrice(s);
    if (px == null) missing++;
    else invested += px * p.quantity;
  }
  const total = a.cash + invested;
  return { invested, total, missing, pnl: total - a.initialCash, pnlPct: total / a.initialCash - 1 };
}
