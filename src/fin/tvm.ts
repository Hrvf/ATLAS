/**
 * Time value of money, fixed income and everyday finance calculators.
 * Rates are decimals (0.05 = 5 %). Formulas documented in docs/FORMULAS.md.
 */

export const simpleInterest = (principal: number, rate: number, years: number) => principal * rate * years;

/** Future value with compounding `m` times per year and optional periodic contribution at period end. */
export function futureValue(pv: number, rate: number, years: number, m = 1, contribution = 0): number {
  const n = years * m;
  const i = rate / m;
  if (i === 0) return pv + contribution * n;
  return pv * (1 + i) ** n + contribution * (((1 + i) ** n - 1) / i);
}

export function presentValue(fv: number, rate: number, years: number, m = 1): number {
  return fv / (1 + rate / m) ** (years * m);
}

/** NPV where cashflows[0] occurs today (t = 0). */
export function npv(rate: number, cashflows: number[]): number {
  return cashflows.reduce((acc, cf, t) => acc + cf / (1 + rate) ** t, 0);
}

/** IRR via Newton with bisection fallback. Returns NaN when no sign change exists. */
export function irr(cashflows: number[], guess = 0.1): number {
  const hasPos = cashflows.some((c) => c > 0);
  const hasNeg = cashflows.some((c) => c < 0);
  if (!hasPos || !hasNeg) return NaN;
  const f = (r: number) => npv(r, cashflows);
  const df = (r: number) => cashflows.reduce((acc, cf, t) => acc - (t * cf) / (1 + r) ** (t + 1), 0);
  let r = guess;
  for (let k = 0; k < 100; k++) {
    const y = f(r);
    const d = df(r);
    if (Math.abs(y) < 1e-10) return r;
    if (d === 0 || !Number.isFinite(d)) break;
    const nr = r - y / d;
    if (!Number.isFinite(nr) || nr <= -0.9999) break;
    if (Math.abs(nr - r) < 1e-12) return nr;
    r = nr;
  }
  return bisect(f, -0.9999, 10);
}

export interface DatedCashflow {
  date: string; // ISO date
  amount: number;
}

const DAY = 86400000;
const yearFrac = (d0: string, d: string) => (Date.parse(d) - Date.parse(d0)) / DAY / 365;

export function xnpv(rate: number, flows: DatedCashflow[]): number {
  const d0 = flows[0].date;
  return flows.reduce((a, f) => a + f.amount / (1 + rate) ** yearFrac(d0, f.date), 0);
}

/** XIRR (money-weighted return with actual/365 day count). */
export function xirr(flows: DatedCashflow[]): number {
  if (flows.length < 2) return NaN;
  const sorted = [...flows].sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.some((f) => f.amount > 0) || !sorted.some((f) => f.amount < 0)) return NaN;
  return bisect((r) => xnpv(r, sorted), -0.9999, 100);
}

function bisect(f: (r: number) => number, lo: number, hi: number): number {
  let flo = f(lo);
  const fhi = f(hi);
  if (Number.isNaN(flo) || Number.isNaN(fhi) || flo * fhi > 0) {
    // scan for a bracket
    let prev = lo;
    let fprev = flo;
    for (let x = lo + 0.01; x <= hi; x += 0.01) {
      const fx = f(x);
      if (fprev * fx <= 0) {
        lo = prev;
        hi = x;
        flo = fprev;
        break;
      }
      prev = x;
      fprev = fx;
      if (x + 0.01 > hi) return NaN;
    }
  }
  for (let k = 0; k < 300; k++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.abs(fm) < 1e-10 || hi - lo < 1e-12) return mid;
    if (flo * fm < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

/** Constant payment of an amortising loan. */
export function loanPayment(principal: number, annualRate: number, years: number, m = 12): number {
  const n = years * m;
  const i = annualRate / m;
  if (i === 0) return principal / n;
  return (principal * i) / (1 - (1 + i) ** -n);
}

export interface AmortRow {
  period: number;
  payment: number;
  interest: number;
  principal: number;
  balance: number;
}

export function amortizationSchedule(principal: number, annualRate: number, years: number, m = 12): AmortRow[] {
  const pmt = loanPayment(principal, annualRate, years, m);
  const rows: AmortRow[] = [];
  let bal = principal;
  for (let p = 1; p <= years * m; p++) {
    const interest = bal * (annualRate / m);
    const princ = pmt - interest;
    bal = Math.max(0, bal - princ);
    rows.push({ period: p, payment: pmt, interest, principal: princ, balance: bal });
  }
  return rows;
}

/** Price of a plain fixed-coupon bond per 100 face, `freq` coupons per year, on a coupon date. */
export function bondPrice(face: number, couponRate: number, ytm: number, years: number, freq = 1): number {
  const n = Math.round(years * freq);
  const c = (face * couponRate) / freq;
  const y = ytm / freq;
  let p = 0;
  for (let t = 1; t <= n; t++) p += c / (1 + y) ** t;
  return p + face / (1 + y) ** n;
}

export function bondYield(price: number, face: number, couponRate: number, years: number, freq = 1): number {
  return bisect((y) => bondPrice(face, couponRate, y, years, freq) - price, -0.5, 2);
}

export interface DurationResult {
  macaulay: number; // years
  modified: number;
  convexity: number; // years²
}

export function bondDuration(face: number, couponRate: number, ytm: number, years: number, freq = 1): DurationResult {
  const n = Math.round(years * freq);
  const c = (face * couponRate) / freq;
  const y = ytm / freq;
  const price = bondPrice(face, couponRate, ytm, years, freq);
  let mac = 0;
  let conv = 0;
  for (let t = 1; t <= n; t++) {
    const cf = t === n ? c + face : c;
    const pv = cf / (1 + y) ** t;
    mac += t * pv;
    conv += t * (t + 1) * pv;
  }
  mac = mac / price / freq;
  const convexity = conv / (price * (1 + y) ** 2) / (freq * freq);
  return { macaulay: mac, modified: mac / (1 + y), convexity };
}

/** CAPM expected return. */
export const capm = (rf: number, betaV: number, marketReturn: number) => rf + betaV * (marketReturn - rf);

export interface WaccInput {
  equityValue: number;
  debtValue: number;
  costOfEquity: number;
  costOfDebt: number; // pre-tax
  taxRate: number;
}

export function wacc({ equityValue, debtValue, costOfEquity, costOfDebt, taxRate }: WaccInput): number {
  const v = equityValue + debtValue;
  if (v <= 0) return NaN;
  return (equityValue / v) * costOfEquity + (debtValue / v) * costOfDebt * (1 - taxRate);
}

export interface BreakEven {
  units: number;
  revenue: number;
}

export function breakEven(fixedCosts: number, pricePerUnit: number, variableCostPerUnit: number): BreakEven {
  const margin = pricePerUnit - variableCostPerUnit;
  if (margin <= 0) return { units: NaN, revenue: NaN };
  const units = fixedCosts / margin;
  return { units, revenue: units * pricePerUnit };
}

/** Real value of an amount after `years` of constant inflation. */
export const realValue = (amount: number, inflation: number, years: number) => amount / (1 + inflation) ** years;

/** Fisher equation: exact real rate. */
export const realRate = (nominal: number, inflation: number) => (1 + nominal) / (1 + inflation) - 1;

/** Monthly contribution needed to reach a target. */
export function savingsGoalContribution(target: number, current: number, annualRate: number, years: number, m = 12): number {
  const n = years * m;
  const i = annualRate / m;
  const fvCurrent = current * (1 + i) ** n;
  const remaining = target - fvCurrent;
  if (remaining <= 0) return 0;
  return i === 0 ? remaining / n : (remaining * i) / ((1 + i) ** n - 1);
}

export interface DcaRow {
  date: string;
  price: number;
  invested: number;
  units: number;
  value: number;
}

/** Dollar-cost averaging over real price points: invest `amount` at each provided price. */
export function dollarCostAveraging(points: { time: string; value: number }[], amount: number, fee = 0): DcaRow[] {
  let units = 0;
  let invested = 0;
  return points.map((p) => {
    invested += amount;
    units += Math.max(0, amount - fee) / p.value;
    return { date: p.time, price: p.value, invested, units, value: units * p.value };
  });
}
