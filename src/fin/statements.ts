/**
 * Standardised annual financial statements and ratio engine.
 * Published values come from the data provider (SEC XBRL or other); every derived
 * value is flagged `calculated` so the UI can distinguish it from reported data.
 */
export interface FiscalYear {
  fy: number;
  periodEnd: string;
  currency: string;
  // income statement
  revenue?: number | null;
  costOfRevenue?: number | null;
  grossProfit?: number | null;
  operatingIncome?: number | null;
  ebit?: number | null;
  ebitda?: number | null;
  da?: number | null;
  interestExpense?: number | null;
  pretaxIncome?: number | null;
  incomeTax?: number | null;
  netIncome?: number | null;
  epsDiluted?: number | null;
  sharesDiluted?: number | null;
  // balance sheet
  totalAssets?: number | null;
  totalLiabilities?: number | null;
  equity?: number | null;
  cash?: number | null;
  inventory?: number | null;
  receivables?: number | null;
  payables?: number | null;
  currentAssets?: number | null;
  currentLiabilities?: number | null;
  totalDebt?: number | null;
  // cash flow
  cfo?: number | null;
  cfi?: number | null;
  cff?: number | null;
  capex?: number | null; // positive outflow
  dividendsPaid?: number | null; // positive outflow
  buybacks?: number | null; // positive outflow
}

export interface Fundamentals {
  symbol: string;
  name?: string;
  source: string; // e.g. "SEC EDGAR XBRL companyfacts"
  sourceUrl?: string;
  retrievedAt: string;
  years: FiscalYear[]; // ascending by fy
}

export interface DerivedValue {
  value: number | null;
  calculated: boolean;
  formula?: string;
}

const n = (x: number | null | undefined): number | null => (x == null || !Number.isFinite(x) ? null : x);
const div = (a: number | null, b: number | null): number | null => (a == null || b == null || b === 0 ? null : a / b);
const sub = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);
const add = (a: number | null, b: number | null) => (a == null || b == null ? null : a + b);

/** Fill derivable lines (flagged as calculated). */
export function derived(y: FiscalYear) {
  const reportedGross = n(y.grossProfit);
  const grossProfit: DerivedValue =
    reportedGross != null ? { value: reportedGross, calculated: false } : { value: sub(n(y.revenue), n(y.costOfRevenue)), calculated: true, formula: "Revenue − Cost of revenue" };
  const ebit: DerivedValue = n(y.ebit) != null ? { value: n(y.ebit), calculated: false } : { value: n(y.operatingIncome), calculated: true, formula: "EBIT ≈ Operating income" };
  const ebitda: DerivedValue =
    n(y.ebitda) != null ? { value: n(y.ebitda), calculated: false } : { value: add(ebit.value, n(y.da)), calculated: true, formula: "EBIT + D&A" };
  const fcf: DerivedValue = { value: n(y.capex) != null ? sub(n(y.cfo), n(y.capex)) : null, calculated: true, formula: "CFO − CAPEX" };
  const netDebt: DerivedValue = { value: sub(n(y.totalDebt), n(y.cash)), calculated: true, formula: "Total debt − Cash" };
  const workingCapital: DerivedValue = { value: sub(n(y.currentAssets), n(y.currentLiabilities)), calculated: true, formula: "Current assets − Current liabilities" };
  const operatingWC: DerivedValue = {
    value: n(y.receivables) != null && n(y.inventory) != null && n(y.payables) != null ? (y.receivables as number) + (y.inventory as number) - (y.payables as number) : null,
    calculated: true,
    formula: "Receivables + Inventory − Payables (BFR d'exploitation)",
  };
  const taxRate: DerivedValue = { value: clampTax(div(n(y.incomeTax), n(y.pretaxIncome))), calculated: true, formula: "Income tax / Pre-tax income" };
  return { grossProfit, ebit, ebitda, fcf, netDebt, workingCapital, operatingWC, taxRate };
}

function clampTax(t: number | null) {
  return t == null || t < 0 || t > 0.6 ? null : t;
}

export interface MarketInputs {
  price?: number | null;
  sharesOutstanding?: number | null;
  marketCap?: number | null;
}

export interface RatioDef {
  key: string;
  label: string;
  group: "Valorisation" | "Rentabilité" | "Liquidité" | "Solvabilité" | "Marges" | "Dividendes" | "Efficacité";
  formula: string;
  value: number | null;
  format: "x" | "pct" | "days";
}

/** Compute ratios for one fiscal year (with previous year for averages / growth when provided). */
export function computeRatios(y: FiscalYear, prev?: FiscalYear, mkt: MarketInputs = {}): RatioDef[] {
  const d = derived(y);
  const shares = n(mkt.sharesOutstanding) ?? n(y.sharesDiluted);
  const mcap = n(mkt.marketCap) ?? (n(mkt.price) != null && shares != null ? (mkt.price as number) * shares : null);
  const ev = mcap != null && d.netDebt.value != null ? mcap + d.netDebt.value : null;
  const avg = (k: keyof FiscalYear) => {
    const a = n(y[k] as number);
    const b = prev ? n(prev[k] as number) : null;
    return a != null && b != null ? (a + b) / 2 : a;
  };
  const tax = d.taxRate.value ?? 0.25;
  const nopat = d.ebit.value != null ? d.ebit.value * (1 - tax) : null;
  const investedCapital = n(y.equity) != null && d.netDebt.value != null ? (y.equity as number) + d.netDebt.value : null;
  const cogs = n(y.costOfRevenue);
  const dso = div(n(y.receivables), n(y.revenue));
  const dio = div(n(y.inventory), cogs);
  const dpo = div(n(y.payables), cogs);
  const ccc = dso != null && dio != null && dpo != null ? (dso + dio - dpo) * 365 : null;
  const quickAssets = n(y.currentAssets) != null && n(y.inventory) != null ? (y.currentAssets as number) - (y.inventory as number) : null;
  const r = (key: string, label: string, group: RatioDef["group"], formula: string, value: number | null, format: RatioDef["format"] = "x"): RatioDef => ({
    key,
    label,
    group,
    formula,
    value: value != null && Number.isFinite(value) ? value : null,
    format,
  });
  return [
    r("pe", "PER", "Valorisation", "Capitalisation / Résultat net", n(y.netIncome) != null && (y.netIncome as number) > 0 ? div(mcap, n(y.netIncome)) : null),
    r("evEbitda", "EV/EBITDA", "Valorisation", "(Capitalisation + Dette nette) / EBITDA", div(ev, d.ebitda.value)),
    r("evEbit", "EV/EBIT", "Valorisation", "(Capitalisation + Dette nette) / EBIT", div(ev, d.ebit.value)),
    r("pb", "Price-to-Book", "Valorisation", "Capitalisation / Capitaux propres", div(mcap, n(y.equity))),
    r("ps", "Price-to-Sales", "Valorisation", "Capitalisation / Chiffre d'affaires", div(mcap, n(y.revenue))),
    r("pfcf", "Price-to-FCF", "Valorisation", "Capitalisation / (CFO − CAPEX)", d.fcf.value != null && d.fcf.value > 0 ? div(mcap, d.fcf.value) : null),
    r("roe", "ROE", "Rentabilité", "Résultat net / Capitaux propres moyens", div(n(y.netIncome), avg("equity")), "pct"),
    r("roa", "ROA", "Rentabilité", "Résultat net / Actif total moyen", div(n(y.netIncome), avg("totalAssets")), "pct"),
    r("roic", "ROIC", "Rentabilité", "EBIT × (1 − t) / (Capitaux propres + Dette nette)", div(nopat, investedCapital), "pct"),
    r("grossMargin", "Marge brute", "Marges", "Marge brute / CA", div(d.grossProfit.value, n(y.revenue)), "pct"),
    r("opMargin", "Marge opérationnelle", "Marges", "Résultat opérationnel / CA", div(n(y.operatingIncome) ?? d.ebit.value, n(y.revenue)), "pct"),
    r("netMargin", "Marge nette", "Marges", "Résultat net / CA", div(n(y.netIncome), n(y.revenue)), "pct"),
    r("ebitdaMargin", "Marge d'EBITDA", "Marges", "EBITDA / CA", div(d.ebitda.value, n(y.revenue)), "pct"),
    r("current", "Current ratio", "Liquidité", "Actif courant / Passif courant", div(n(y.currentAssets), n(y.currentLiabilities))),
    r("quick", "Quick ratio", "Liquidité", "(Actif courant − Stocks) / Passif courant", div(quickAssets, n(y.currentLiabilities))),
    r("de", "Debt-to-Equity", "Solvabilité", "Dette financière / Capitaux propres", div(n(y.totalDebt), n(y.equity))),
    r("ndEbitda", "Dette nette / EBITDA", "Solvabilité", "(Dette − Trésorerie) / EBITDA", div(d.netDebt.value, d.ebitda.value)),
    r("coverage", "Couverture des intérêts", "Solvabilité", "EBIT / Charges d'intérêts", div(d.ebit.value, n(y.interestExpense))),
    r("divYield", "Rendement du dividende", "Dividendes", "Dividendes versés / Capitalisation", div(n(y.dividendsPaid), mcap), "pct"),
    r("payout", "Taux de distribution", "Dividendes", "Dividendes versés / Résultat net", n(y.netIncome) != null && (y.netIncome as number) > 0 ? div(n(y.dividendsPaid), n(y.netIncome)) : null, "pct"),
    r("assetTurnover", "Rotation de l'actif", "Efficacité", "CA / Actif total moyen", div(n(y.revenue), avg("totalAssets"))),
    r("ccc", "Cycle de conversion de trésorerie", "Efficacité", "DSO + DIO − DPO (jours, base 365)", ccc, "days"),
  ];
}

export function growth(curr: number | null | undefined, prev: number | null | undefined): number | null {
  if (curr == null || prev == null || prev === 0) return null;
  return (curr - prev) / Math.abs(prev);
}

/** CAGR between first and last available values of a line. */
export function lineCagr(years: FiscalYear[], key: keyof FiscalYear): number | null {
  const pts = years.filter((y) => typeof y[key] === "number" && (y[key] as number) > 0);
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const span = b.fy - a.fy;
  return span > 0 ? ((b[key] as number) / (a[key] as number)) ** (1 / span) - 1 : null;
}
