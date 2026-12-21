import { useState } from "react";
import { computeRatios, derived, growth, lineCagr, type FiscalYear, type Fundamentals as F } from "../fin/statements";
import { fmtBig, fmtNum, fmtPct, fmtX } from "../core/format";
import { CalcBadge, Change, Seg } from "./ui";
import { LineChartSvg, PALETTE } from "./Sparkline";

type Line = { key: keyof FiscalYear | string; label: string; calc?: (y: FiscalYear) => { value: number | null; calculated: boolean; formula?: string } };

const IS: Line[] = [
  { key: "revenue", label: "Chiffre d'affaires" },
  { key: "costOfRevenue", label: "Coût des ventes" },
  { key: "grossProfit", label: "Marge brute", calc: (y) => derived(y).grossProfit },
  { key: "ebitda", label: "EBITDA", calc: (y) => derived(y).ebitda },
  { key: "ebit", label: "EBIT", calc: (y) => derived(y).ebit },
  { key: "operatingIncome", label: "Résultat opérationnel" },
  { key: "interestExpense", label: "Charges d'intérêts" },
  { key: "pretaxIncome", label: "Résultat avant impôt" },
  { key: "incomeTax", label: "Impôt" },
  { key: "netIncome", label: "Résultat net" },
  { key: "epsDiluted", label: "BPA dilué" },
  { key: "sharesDiluted", label: "Actions diluées (moy.)" },
];
const BS: Line[] = [
  { key: "totalAssets", label: "Total actif" },
  { key: "totalLiabilities", label: "Total passif (dettes)" },
  { key: "equity", label: "Capitaux propres" },
  { key: "cash", label: "Trésorerie" },
  { key: "inventory", label: "Stocks" },
  { key: "receivables", label: "Créances clients" },
  { key: "payables", label: "Dettes fournisseurs" },
  { key: "currentAssets", label: "Actif courant" },
  { key: "currentLiabilities", label: "Passif courant" },
  { key: "totalDebt", label: "Dette financière" },
  { key: "netDebt", label: "Dette nette", calc: (y) => derived(y).netDebt },
  { key: "wc", label: "Fonds de roulement", calc: (y) => derived(y).workingCapital },
  { key: "owc", label: "BFR d'exploitation", calc: (y) => derived(y).operatingWC },
];
const CF: Line[] = [
  { key: "cfo", label: "Flux opérationnels (CFO)" },
  { key: "cfi", label: "Flux d'investissement" },
  { key: "cff", label: "Flux de financement" },
  { key: "capex", label: "CAPEX" },
  { key: "fcf", label: "Free cash-flow", calc: (y) => derived(y).fcf },
  { key: "dividendsPaid", label: "Dividendes versés" },
  { key: "buybacks", label: "Rachats d'actions" },
];

function valueOf(y: FiscalYear, l: Line) {
  if (l.calc) return l.calc(y);
  const v = y[l.key as keyof FiscalYear];
  return { value: typeof v === "number" ? v : null, calculated: false };
}

export function StatementTable({ f, lines, currency }: { f: F; lines: Line[]; currency: string }) {
  const years = f.years.slice(-8);
  return (
    <div className="table-wrap">
      <table className="t">
        <thead>
          <tr>
            <th className="first">{currency}</th>
            {years.map((y) => (
              <th key={y.fy} className="num" title={`Clôture ${y.periodEnd}`}>
                FY{y.fy}
              </th>
            ))}
            <th className="num">Var. 1 an</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const vals = years.map((y) => valueOf(y, l));
            const last = vals[vals.length - 1]?.value;
            const prev = vals[vals.length - 2]?.value;
            return (
              <tr key={String(l.key)}>
                <td className="first">
                  {l.label} {vals.some((v) => v.calculated) && <CalcBadge formula={vals.find((v) => v.formula)?.formula} />}
                </td>
                {vals.map((v, i) => (
                  <td key={i} className="num">
                    {l.key === "epsDiluted" ? fmtNum(v.value, 2) : fmtBig(v.value)}
                  </td>
                ))}
                <td className="num">
                  <Change value={growth(last, prev)} digits={1} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function RatiosTable({ f, marketCap, price }: { f: F; marketCap?: number | null; price?: number | null }) {
  const years = f.years.slice(-6);
  // Market-based ratios only for the latest year (current price); historical years show fundamentals-only ratios.
  const rows = years.map((y, i) => computeRatios(y, years[i - 1], i === years.length - 1 ? { marketCap: marketCap ?? null, price: price ?? null } : {}));
  const defs = rows[rows.length - 1] ?? [];
  const groups = [...new Set(defs.map((d) => d.group))];
  const fmt = (v: number | null, t: string) => (t === "pct" ? fmtPct(v, 1, false) : t === "days" ? (v == null ? "—" : `${fmtNum(v, 0)} j`) : fmtX(v, 2));
  return (
    <div className="table-wrap">
      <table className="t">
        <thead>
          <tr>
            <th className="first">Ratio (calculé)</th>
            {years.map((y) => (
              <th key={y.fy} className="num">
                FY{y.fy}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.flatMap((g) => [
            <tr key={g}>
              <td className="first tiny faint" colSpan={years.length + 1} style={{ textTransform: "uppercase", letterSpacing: ".06em" }}>
                {g}
              </td>
            </tr>,
            ...defs
              .filter((d) => d.group === g)
              .map((d) => (
                <tr key={d.key}>
                  <td className="first" title={d.formula}>
                    {d.label} <span className="tiny faint">{d.formula}</span>
                  </td>
                  {rows.map((r, i) => (
                    <td key={i} className="num">
                      {fmt(r.find((x) => x.key === d.key)?.value ?? null, d.format)}
                    </td>
                  ))}
                </tr>
              )),
          ])}
        </tbody>
      </table>
      <div className="tiny faint" style={{ padding: 8 }}>
        Ratios de marché (PER, VE/EBITDA, P/B, P/S, P/FCF, rendement) calculés uniquement pour le dernier exercice avec la capitalisation actuelle. WACC : voir le laboratoire de valorisation. Formules : docs/FORMULAS.md.
      </div>
    </div>
  );
}

export function FundamentalsView({ f, marketCap, price }: { f: F; marketCap?: number | null; price?: number | null }) {
  const [tab, setTab] = useState<"is" | "bs" | "cf" | "ratios" | "trends">("is");
  const cur = f.years[f.years.length - 1]?.currency ?? "";
  const trend = (k: keyof FiscalYear, name: string, color: string) => ({ name, color, points: f.years.filter((y) => typeof y[k] === "number").map((y) => ({ t: String(y.fy), v: (y[k] as number) / 1e9 })) });
  return (
    <div className="col">
      <div className="row between">
        <Seg value={tab} onChange={setTab} options={[{ v: "is", l: "Compte de résultat" }, { v: "bs", l: "Bilan" }, { v: "cf", l: "Flux" }, { v: "ratios", l: "Ratios" }, { v: "trends", l: "Tendances" }]} />
        <span className="tiny faint">
          Source : {f.sourceUrl ? <a href={f.sourceUrl} target="_blank" rel="noopener noreferrer">{f.source}</a> : f.source} · récupéré le {f.retrievedAt.slice(0, 10)}
        </span>
      </div>
      {tab === "is" && <StatementTable f={f} lines={IS} currency={cur} />}
      {tab === "bs" && <StatementTable f={f} lines={BS} currency={cur} />}
      {tab === "cf" && <StatementTable f={f} lines={CF} currency={cur} />}
      {tab === "ratios" && <RatiosTable f={f} marketCap={marketCap} price={price} />}
      {tab === "trends" && (
        <div className="col">
          <div className="small muted">
            En milliards {cur}. TCAM CA : {fmtPct(lineCagr(f.years, "revenue"), 1)} · TCAM résultat net : {fmtPct(lineCagr(f.years, "netIncome"), 1)}
          </div>
          <LineChartSvg series={[trend("revenue", "CA", PALETTE[0]), trend("netIncome", "Résultat net", PALETTE[2]), trend("cfo", "CFO", PALETTE[1])]} />
          <div className="legend">
            <span style={{ color: PALETTE[0] }}>■ CA</span>
            <span style={{ color: PALETTE[2] }}>■ Résultat net</span>
            <span style={{ color: PALETTE[1] }}>■ CFO</span>
          </div>
        </div>
      )}
      <div className="tiny faint">
        Les valeurs sans badge sont publiées par la source ; <CalcBadge /> = calculé par ATLAS. Une case « — » signifie que la ligne n'est pas publiée sous une balise standard : elle n'est jamais estimée.
      </div>
    </div>
  );
}
