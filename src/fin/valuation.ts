/**
 * Valuation lab. All outputs are estimates that depend entirely on the assumptions.
 * Validation rules reject mathematically invalid inputs (e.g. g ≥ discount rate).
 */

export interface DcfAssumptions {
  baseRevenue: number;
  years: number; // 5–10
  revenueGrowth: number[] | number; // per-year or constant
  ebitMargin: number[] | number;
  taxRate: number;
  daPctRevenue: number;
  capexPctRevenue: number;
  nwcPctRevenue: number; // NWC level as % of revenue; ΔNWC drives cash flow
  baseNwc?: number; // optional observed NWC; default = nwcPct × baseRevenue
  wacc: number;
  terminalGrowth: number;
  netDebt: number;
  sharesOutstanding: number;
  minorities?: number;
  midYear?: boolean;
}

export interface DcfYearRow {
  year: number;
  revenue: number;
  ebit: number;
  nopat: number;
  da: number;
  capex: number;
  deltaNwc: number;
  fcff: number;
  discountFactor: number;
  pv: number;
}

export interface DcfResult {
  rows: DcfYearRow[];
  sumPv: number;
  terminalValue: number;
  pvTerminal: number;
  enterpriseValue: number;
  equityValue: number;
  perShare: number;
  terminalShare: number; // share of EV coming from TV
  impliedExitEvEbitda: number | null;
  warnings: string[];
}

const at = (v: number[] | number, i: number) => (Array.isArray(v) ? (v[i] ?? v[v.length - 1]) : v);

export function validateDcf(a: DcfAssumptions): string[] {
  const errors: string[] = [];
  if (!(a.baseRevenue > 0)) errors.push("Le chiffre d'affaires de base doit être positif.");
  if (!(a.years >= 1 && a.years <= 15)) errors.push("L'horizon doit être compris entre 1 et 15 ans.");
  if (!(a.wacc > 0 && a.wacc < 0.5)) errors.push("Le WACC doit être compris entre 0 % et 50 %.");
  if (a.terminalGrowth >= a.wacc) errors.push("La croissance terminale doit être strictement inférieure au WACC (sinon la valeur terminale est infinie).");
  if (a.terminalGrowth > 0.05) errors.push("Croissance terminale > 5 % : supérieure à la croissance nominale de long terme de la plupart des économies.");
  if (!(a.taxRate >= 0 && a.taxRate < 1)) errors.push("Le taux d'impôt doit être compris entre 0 et 100 %.");
  if (!(a.sharesOutstanding > 0)) errors.push("Le nombre d'actions doit être positif.");
  return errors;
}

export function dcfFcff(a: DcfAssumptions): DcfResult {
  const errors = validateDcf(a);
  if (errors.length) throw new RangeError(errors.join(" "));
  const warnings: string[] = [];
  const rows: DcfYearRow[] = [];
  let revenue = a.baseRevenue;
  let prevNwc = a.baseNwc ?? a.nwcPctRevenue * a.baseRevenue;
  for (let i = 0; i < a.years; i++) {
    revenue *= 1 + at(a.revenueGrowth, i);
    const ebit = revenue * at(a.ebitMargin, i);
    const nopat = ebit * (1 - a.taxRate);
    const da = revenue * a.daPctRevenue;
    const capex = revenue * a.capexPctRevenue;
    const nwc = revenue * a.nwcPctRevenue;
    const deltaNwc = nwc - prevNwc;
    prevNwc = nwc;
    const fcff = nopat + da - capex - deltaNwc;
    const t = a.midYear ? i + 0.5 : i + 1;
    const discountFactor = 1 / (1 + a.wacc) ** t;
    rows.push({ year: i + 1, revenue, ebit, nopat, da, capex, deltaNwc, fcff, discountFactor, pv: fcff * discountFactor });
  }
  const last = rows[rows.length - 1];
  const terminalValue = (last.fcff * (1 + a.terminalGrowth)) / (a.wacc - a.terminalGrowth);
  const pvTerminal = terminalValue / (1 + a.wacc) ** a.years;
  const sumPv = rows.reduce((s, r) => s + r.pv, 0);
  const enterpriseValue = sumPv + pvTerminal;
  const equityValue = enterpriseValue - a.netDebt - (a.minorities ?? 0);
  const terminalShare = pvTerminal / enterpriseValue;
  if (terminalShare > 0.8) warnings.push(`La valeur terminale représente ${(terminalShare * 100).toFixed(0)} % de la valeur d'entreprise : résultat très sensible au WACC et à g.`);
  if (last.fcff < 0) warnings.push("Le FCFF de la dernière année est négatif : la valeur terminale est négative.");
  if (a.capexPctRevenue < a.daPctRevenue * 0.8 && a.terminalGrowth > 0) warnings.push("CAPEX nettement inférieur aux amortissements avec une croissance positive : hypothèse incohérente à long terme.");
  const lastEbitda = last.ebit + last.da;
  return {
    rows,
    sumPv,
    terminalValue,
    pvTerminal,
    enterpriseValue,
    equityValue,
    perShare: equityValue / a.sharesOutstanding,
    terminalShare,
    impliedExitEvEbitda: lastEbitda > 0 ? terminalValue / lastEbitda : null,
    warnings,
  };
}

/** Two-way sensitivity grid of value per share: rows = WACC, columns = terminal growth. */
export function dcfSensitivity(a: DcfAssumptions, waccs: number[], growths: number[]): (number | null)[][] {
  return waccs.map((w) =>
    growths.map((g) => {
      if (g >= w) return null;
      try {
        return dcfFcff({ ...a, wacc: w, terminalGrowth: g }).perShare;
      } catch {
        return null;
      }
    }),
  );
}

/** Solve for the constant revenue growth that justifies the current price (reverse DCF). */
export function reverseDcf(a: DcfAssumptions, targetPrice: number): number | null {
  const f = (g: number) => dcfFcff({ ...a, revenueGrowth: g }).perShare - targetPrice;
  let lo = -0.5;
  let hi = 1.0;
  let flo = f(lo);
  const fhi = f(hi);
  if (flo * fhi > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.abs(fm) < 1e-8) return mid;
    if (flo * fm < 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

/** FCFE model: discount equity cash flows at the cost of equity. */
export function dcfFcfe(baseFcfe: number, growth: number[] | number, years: number, costOfEquity: number, terminalGrowth: number, shares: number) {
  if (terminalGrowth >= costOfEquity) throw new RangeError("La croissance terminale doit être inférieure au coût des fonds propres.");
  let f = baseFcfe;
  let sum = 0;
  const flows: number[] = [];
  for (let i = 0; i < years; i++) {
    f *= 1 + at(growth, i);
    flows.push(f);
    sum += f / (1 + costOfEquity) ** (i + 1);
  }
  const tv = (f * (1 + terminalGrowth)) / (costOfEquity - terminalGrowth);
  const equity = sum + tv / (1 + costOfEquity) ** years;
  return { flows, terminalValue: tv, equityValue: equity, perShare: equity / shares };
}

/** Gordon growth model: P0 = D1 / (r − g), with D1 = D0 × (1 + g). */
export function gordon(d0: number, r: number, g: number): number {
  if (g >= r) throw new RangeError("g doit être inférieur à r.");
  return (d0 * (1 + g)) / (r - g);
}

/** Two-stage dividend discount model. */
export function ddmTwoStage(d0: number, r: number, gHigh: number, years: number, gTerminal: number): number {
  if (gTerminal >= r) throw new RangeError("g terminal doit être inférieur à r.");
  let d = d0;
  let pv = 0;
  for (let t = 1; t <= years; t++) {
    d *= 1 + gHigh;
    pv += d / (1 + r) ** t;
  }
  const tv = (d * (1 + gTerminal)) / (r - gTerminal);
  return pv + tv / (1 + r) ** years;
}

export interface Peer {
  name: string;
  multiple: number | null;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Relative valuation from the peer median multiple. `kind` tells how to bridge to equity. */
export function multiplesValuation(metric: number, peers: Peer[], kind: "ev" | "equity", netDebt: number, shares: number) {
  const valid = peers.map((p) => p.multiple).filter((m): m is number => m != null && Number.isFinite(m) && m > 0);
  const med = median(valid);
  if (med == null) return null;
  const value = metric * med;
  const equity = kind === "ev" ? value - netDebt : value;
  return { medianMultiple: med, peersUsed: valid.length, impliedEquity: equity, perShare: equity / shares };
}

export interface SotpSegment {
  name: string;
  metric: number;
  multiple: number;
}

export function sumOfTheParts(segments: SotpSegment[], netDebt: number, shares: number, holdingDiscount = 0) {
  const gross = segments.reduce((s, x) => s + x.metric * x.multiple, 0);
  const ev = gross * (1 - holdingDiscount);
  const equity = ev - netDebt;
  return { grossValue: gross, enterpriseValue: ev, equityValue: equity, perShare: equity / shares };
}

export type ScenarioName = "pessimiste" | "central" | "optimiste";

export function scenarios(base: DcfAssumptions, deltas: Record<ScenarioName, { growth: number; margin: number; wacc: number }>) {
  const out: Record<string, DcfResult | string> = {};
  for (const [name, d] of Object.entries(deltas)) {
    const g = Array.isArray(base.revenueGrowth) ? base.revenueGrowth.map((x) => x + d.growth) : base.revenueGrowth + d.growth;
    const m = Array.isArray(base.ebitMargin) ? base.ebitMargin.map((x) => x + d.margin) : base.ebitMargin + d.margin;
    try {
      out[name] = dcfFcff({ ...base, revenueGrowth: g, ebitMargin: m, wacc: base.wacc + d.wacc });
    } catch (e) {
      out[name] = (e as Error).message;
    }
  }
  return out;
}
