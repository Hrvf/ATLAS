import { useEffect, useMemo, useState } from "react";
import { Empty, ErrorBox, NumField, Panel, PctField, Seg, Stat } from "../components/ui";
import { fmtBig, fmtMoney, fmtNum, fmtPct, fmtX } from "../core/format";
import { useAsync } from "../core/hooks";
import { navigate } from "../core/router";
import { getFundamentals, instrument, UNIVERSE } from "../data/service";
import { useMarket } from "../data/useMarket";
import { derived } from "../fin/statements";
import { capm, wacc as waccFn } from "../fin/tvm";
import { dcfFcfe, dcfFcff, dcfSensitivity, ddmTwoStage, gordon, multiplesValuation, reverseDcf, scenarios, sumOfTheParts, validateDcf, type DcfAssumptions, type DcfResult } from "../fin/valuation";
import { downloadText } from "../storage/backup";

const DEFAULT: DcfAssumptions = { baseRevenue: 1000, years: 5, revenueGrowth: 0.05, ebitMargin: 0.15, taxRate: 0.25, daPctRevenue: 0.04, capexPctRevenue: 0.05, nwcPctRevenue: 0.1, wacc: 0.09, terminalGrowth: 0.02, netDebt: 0, sharesOutstanding: 100, midYear: false };

export default function Valuation({ symbol }: { symbol?: string }) {
  const [sym, setSym] = useState(symbol ?? "");
  const inst = sym ? instrument(sym) : undefined;
  const m = useMarket();
  const f = useAsync(() => (sym ? getFundamentals(sym) : Promise.resolve(null)), [sym]);
  const row = sym ? m.data?.bySymbol.get(sym) : undefined;
  const price = row?.last ?? null;
  const [method, setMethod] = useState<"dcf" | "fcfe" | "ddm" | "multiples" | "sotp">("dcf");
  const [a, setA] = useState<DcfAssumptions>(DEFAULT);
  const [w, setW] = useState({ rf: 0.04, beta: 1, erp: 0.055, kd: 0.05, useCapm: true });
  const [source, setSource] = useState("Hypothèses manuelles");

  // Prefill from the latest published fundamentals (each value can be overridden)
  useEffect(() => {
    if (!f.data || !f.data.years.length) return;
    const ys = f.data.years.slice(-3);
    const y = ys[ys.length - 1];
    const d = derived(y);
    const rev = y.revenue ?? null;
    if (!rev) return;
    const avg = (fn: (x: (typeof ys)[number]) => number | null) => {
      const v = ys.map(fn).filter((x): x is number => x != null && Number.isFinite(x));
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    };
    const growth = ys.length >= 2 && ys[0].revenue ? ((y.revenue as number) / (ys[0].revenue as number)) ** (1 / (ys.length - 1)) - 1 : 0.04;
    const shares = (row?.info?.sharesOutstanding as number) ?? y.sharesDiluted ?? null;
    setA((p) => ({
      ...p,
      baseRevenue: rev,
      revenueGrowth: Math.max(-0.1, Math.min(0.3, growth)),
      ebitMargin: avg((x) => (x.operatingIncome != null && x.revenue ? x.operatingIncome / x.revenue : null)) ?? p.ebitMargin as number,
      taxRate: d.taxRate.value ?? 0.25,
      daPctRevenue: avg((x) => (x.da != null && x.revenue ? x.da / x.revenue : null)) ?? p.daPctRevenue,
      capexPctRevenue: avg((x) => (x.capex != null && x.revenue ? x.capex / x.revenue : null)) ?? p.capexPctRevenue,
      nwcPctRevenue: d.operatingWC.value != null ? d.operatingWC.value / rev : p.nwcPctRevenue,
      baseNwc: d.operatingWC.value ?? undefined,
      netDebt: d.netDebt.value ?? 0,
      sharesOutstanding: shares ?? p.sharesOutstanding,
    }));
    if (row?.info?.beta) setW((p) => ({ ...p, beta: Number(row.info?.beta) }));
    setSource(`${f.data.source} — FY${y.fy} (moyennes 3 ans pour les marges)`);
  }, [f.data, row]);

  const marketCap = price != null ? price * a.sharesOutstanding : null;
  const ke = capm(w.rf, w.beta, w.rf + w.erp);
  const computedWacc = marketCap ? waccFn({ equityValue: marketCap, debtValue: Math.max(0, a.netDebt), costOfEquity: ke, costOfDebt: w.kd, taxRate: a.taxRate }) : NaN;
  const eff = { ...a, wacc: w.useCapm && Number.isFinite(computedWacc) ? computedWacc : a.wacc };
  const errors = validateDcf(eff);
  const res: DcfResult | null = useMemo(() => {
    try {
      return errors.length ? null : dcfFcff(eff);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(eff)]);
  const waccs = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => eff.wacc + d);
  const gs = [-0.01, -0.005, 0, 0.005, 0.01].map((d) => eff.terminalGrowth + d);
  const grid = useMemo(() => (res ? dcfSensitivity(eff, waccs, gs) : []), [res]); // eslint-disable-line react-hooks/exhaustive-deps
  const sc = useMemo(() => (res ? scenarios(eff, { pessimiste: { growth: -0.03, margin: -0.03, wacc: 0.01 }, central: { growth: 0, margin: 0, wacc: 0 }, optimiste: { growth: 0.03, margin: 0.02, wacc: -0.005 } }) : {}), [res]); // eslint-disable-line react-hooks/exhaustive-deps
  const implied = useMemo(() => (res && price ? reverseDcf(eff, price) : null), [res, price]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof DcfAssumptions) => (v: number) => setA({ ...a, [k]: v });
  const cur = inst?.cur ?? "";

  const exportMd = () => {
    if (!res) return;
    const md = [
      `# Valorisation DCF (FCFF) — ${inst?.n ?? sym}`,
      `_Estimation dépendante des hypothèses ; ce n'est pas une recommandation._ Généré le ${new Date().toISOString().slice(0, 10)} par ATLAS Terminal.`,
      `\nSource des données de base : ${source}\n`,
      `| Hypothèse | Valeur |\n|---|---|`,
      `| CA de base | ${fmtBig(a.baseRevenue)} ${cur} |`,
      `| Croissance | ${fmtPct(a.revenueGrowth as number, 1, false)} |`,
      `| Marge EBIT | ${fmtPct(a.ebitMargin as number, 1, false)} |`,
      `| Impôt | ${fmtPct(a.taxRate, 1, false)} |`,
      `| D&A / CAPEX / BFR (% CA) | ${fmtPct(a.daPctRevenue, 1, false)} / ${fmtPct(a.capexPctRevenue, 1, false)} / ${fmtPct(a.nwcPctRevenue, 1, false)} |`,
      `| WACC | ${fmtPct(eff.wacc, 2, false)} |`,
      `| Croissance terminale | ${fmtPct(a.terminalGrowth, 2, false)} |`,
      `\n| Année | CA | EBIT | FCFF | VA |\n|---|---|---|---|---|`,
      ...res.rows.map((r) => `| ${r.year} | ${fmtBig(r.revenue)} | ${fmtBig(r.ebit)} | ${fmtBig(r.fcff)} | ${fmtBig(r.pv)} |`),
      `\n- Valeur d'entreprise : ${fmtBig(res.enterpriseValue)} ${cur}`,
      `- Valeur terminale actualisée : ${fmtBig(res.pvTerminal)} (${fmtPct(res.terminalShare, 0, false)} de la VE)`,
      `- Valeur des fonds propres : ${fmtBig(res.equityValue)} ${cur}`,
      `- **Valeur par action : ${fmtNum(res.perShare, 2)} ${cur}** (cours : ${fmtNum(price, 2)})`,
      implied != null ? `- DCF inversé : le cours implique une croissance annuelle du CA de ${fmtPct(implied, 1, false)}` : "",
      ...res.warnings.map((x) => `- ⚠️ ${x}`),
    ].join("\n");
    downloadText(`valorisation-${sym || "modele"}.md`, md, "text/markdown");
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Laboratoire de valorisation</h1>
          <div className="sub">Résultats = estimations entièrement dépendantes des hypothèses. Aucune recommandation automatique.</div>
        </div>
        <div className="row">
          <select className="field" style={{ maxWidth: 280 }} value={sym} onChange={(e) => (setSym(e.target.value), navigate(`valuation/${encodeURIComponent(e.target.value)}`))} aria-label="Société">
            <option value="">— Modèle libre —</option>
            {UNIVERSE.filter((i) => i.c === "equity").map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}
          </select>
          <button className="btn sm" onClick={exportMd} disabled={!res}>Export Markdown</button>
          <button className="btn sm" onClick={() => window.print()}>Imprimer / PDF</button>
        </div>
      </div>
      {sym && !f.loading && !f.data && <div className="banner warn small">États financiers indisponibles pour {sym} : saisissez les hypothèses manuellement.</div>}
      <div className="small muted">Base : {source}{price != null && <> · cours {fmtNum(price, 2)} {cur} ({row?.date})</>}</div>
      <Seg value={method} onChange={setMethod} options={[{ v: "dcf", l: "DCF (FCFF)" }, { v: "fcfe", l: "FCFE" }, { v: "ddm", l: "DDM / Gordon" }, { v: "multiples", l: "Multiples" }, { v: "sotp", l: "Somme des parties" }]} />

      {method === "dcf" && (
        <div className="grid grid-2">
          <Panel title="Hypothèses d'exploitation">
            <div className="form-grid">
              <NumField label="CA de base" suffix={cur} value={a.baseRevenue} onChange={set("baseRevenue")} />
              <NumField label="Horizon (années)" value={a.years} onChange={(v) => set("years")(Math.max(1, Math.min(10, Math.round(v))))} min={1} max={10} />
              <PctField label="Croissance annuelle du CA" value={a.revenueGrowth as number} onChange={set("revenueGrowth")} />
              <PctField label="Marge EBIT" value={a.ebitMargin as number} onChange={set("ebitMargin")} />
              <PctField label="Taux d'impôt" value={a.taxRate} onChange={set("taxRate")} />
              <PctField label="D&A (% CA)" value={a.daPctRevenue} onChange={set("daPctRevenue")} />
              <PctField label="CAPEX (% CA)" value={a.capexPctRevenue} onChange={set("capexPctRevenue")} />
              <PctField label="BFR (% CA)" value={a.nwcPctRevenue} onChange={set("nwcPctRevenue")} />
              <PctField label="Croissance terminale g" value={a.terminalGrowth} onChange={set("terminalGrowth")} />
              <NumField label="Dette nette" suffix={cur} value={a.netDebt} onChange={set("netDebt")} />
              <NumField label="Nombre d'actions" value={a.sharesOutstanding} onChange={set("sharesOutstanding")} />
            </div>
            <label className="check small"><input type="checkbox" checked={!!a.midYear} onChange={(e) => setA({ ...a, midYear: e.target.checked })} /> Convention mi-année</label>
          </Panel>
          <Panel title="Coût du capital (WACC)">
            <label className="check small"><input type="checkbox" checked={w.useCapm} onChange={(e) => setW({ ...w, useCapm: e.target.checked })} /> Calculer le WACC (MEDAF + structure de marché)</label>
            {w.useCapm ? (
              <>
                <div className="form-grid">
                  <PctField label="Taux sans risque" value={w.rf} onChange={(v) => setW({ ...w, rf: v })} />
                  <NumField label="Bêta" value={w.beta} onChange={(v) => setW({ ...w, beta: v })} />
                  <PctField label="Prime de risque marché" value={w.erp} onChange={(v) => setW({ ...w, erp: v })} />
                  <PctField label="Coût de la dette (avant IS)" value={w.kd} onChange={(v) => setW({ ...w, kd: v })} />
                </div>
                <div className="stat-grid" style={{ marginTop: 8 }}>
                  <Stat k="Coût des FP (MEDAF)" v={fmtPct(ke, 2, false)} />
                  <Stat k="Poids FP" v={marketCap ? fmtPct(marketCap / (marketCap + Math.max(0, a.netDebt)), 1, false) : "—"} />
                  <Stat k="WACC" v={fmtPct(computedWacc, 2, false)} className="accent" />
                </div>
                {!marketCap && <div className="tiny faint">Cours indisponible : WACC non calculable, saisissez-le manuellement.</div>}
                <div className="tiny faint" style={{ marginTop: 6 }}>Taux sans risque : voir le rendement 10 ans dans le module Macro. Dette nette utilisée comme proxy de la dette en valeur de marché.</div>
              </>
            ) : (
              <div className="form-grid"><PctField label="WACC" value={a.wacc} onChange={set("wacc")} /></div>
            )}
          </Panel>
          {errors.length > 0 && <div className="span-2"><ErrorBox error={errors.join(" ")} /></div>}
          {res && (
            <>
              <Panel title="Résultat" className="span-2">
                <div className="stat-grid">
                  <Stat k="Valeur d'entreprise" v={fmtBig(res.enterpriseValue, cur)} />
                  <Stat k="VA des flux explicites" v={fmtBig(res.sumPv)} />
                  <Stat k="VA valeur terminale" v={`${fmtBig(res.pvTerminal)} (${fmtPct(res.terminalShare, 0, false)})`} />
                  <Stat k="Valeur des fonds propres" v={fmtBig(res.equityValue, cur)} />
                  <Stat k="Valeur par action" v={fmtMoney(res.perShare, cur.length === 3 ? cur : "EUR")} className="accent" />
                  <Stat k="Cours actuel" v={price != null ? fmtNum(price, 2) : "—"} />
                  <Stat k="Écart vs cours" v={price ? fmtPct(res.perShare / price - 1, 1) : "—"} className={price ? (res.perShare > price ? "up" : "down") : ""} />
                  <Stat k="VE/EBITDA terminal implicite" v={fmtX(res.impliedExitEvEbitda)} />
                  <Stat k="Croissance implicite (DCF inversé)" v={implied != null ? fmtPct(implied, 1, false) : "—"} hint="Croissance constante du CA qui justifie le cours actuel, toutes autres hypothèses égales" />
                </div>
                {res.warnings.map((x) => <div key={x} className="banner warn small" style={{ marginTop: 8 }}>{x}</div>)}
              </Panel>
              <Panel title="Prévisions" className="span-2">
                <div className="table-wrap">
                  <table className="t">
                    <thead><tr><th>Année</th><th className="num">CA</th><th className="num">EBIT</th><th className="num">NOPAT</th><th className="num">+ D&A</th><th className="num">− CAPEX</th><th className="num">− ΔBFR</th><th className="num">FCFF</th><th className="num">Actualisation</th><th className="num">VA</th></tr></thead>
                    <tbody>{res.rows.map((r) => <tr key={r.year}><td>A+{r.year}</td><td className="num">{fmtBig(r.revenue)}</td><td className="num">{fmtBig(r.ebit)}</td><td className="num">{fmtBig(r.nopat)}</td><td className="num">{fmtBig(r.da)}</td><td className="num">{fmtBig(r.capex)}</td><td className="num">{fmtBig(r.deltaNwc)}</td><td className="num">{fmtBig(r.fcff)}</td><td className="num">{fmtNum(r.discountFactor, 4)}</td><td className="num">{fmtBig(r.pv)}</td></tr>)}</tbody>
                  </table>
                </div>
              </Panel>
              <Panel title="Sensibilité — valeur par action (WACC × g)">
                <div className="table-wrap">
                  <table className="t">
                    <thead><tr><th>WACC \ g</th>{gs.map((g) => <th key={g} className="num">{fmtPct(g, 1, false)}</th>)}</tr></thead>
                    <tbody>{grid.map((rowv, i) => <tr key={i}><td className="mono">{fmtPct(waccs[i], 1, false)}</td>{rowv.map((v, j) => <td key={j} className={`num ${price && v != null ? (v > price ? "up" : "down") : ""}`} style={i === 2 && j === 2 ? { outline: "1px solid var(--accent)" } : undefined}>{v == null ? "n/d" : fmtNum(v, 1)}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              </Panel>
              <Panel title="Scénarios">
                <div className="table-wrap"><table className="t">
                  <thead><tr><th>Scénario</th><th>Δ croissance / marge / WACC</th><th className="num">Valeur / action</th></tr></thead>
                  <tbody>
                    {Object.entries(sc).map(([k, v]) => (
                      <tr key={k}><td>{k}</td><td className="small faint">{k === "pessimiste" ? "−3 pts / −3 pts / +1 pt" : k === "optimiste" ? "+3 pts / +2 pts / −0,5 pt" : "base"}</td><td className="num">{typeof v === "string" ? v : fmtNum(v.perShare, 2)}</td></tr>
                    ))}
                  </tbody>
                </table></div>
              </Panel>
            </>
          )}
        </div>
      )}
      {method === "fcfe" && <FcfeLab defaultFcfe={f.data ? (derived(f.data.years[f.data.years.length - 1]).fcf.value ?? 0) : 0} shares={a.sharesOutstanding} ke={ke} price={price} />}
      {method === "ddm" && <DdmLab ke={ke} price={price} dps={(row?.info?.trailingAnnualDividendRate as number) ?? 0} />}
      {method === "multiples" && <MultiplesLab sym={sym} f={f.data} shares={a.sharesOutstanding} netDebt={a.netDebt} price={price} />}
      {method === "sotp" && <SotpLab netDebt={a.netDebt} shares={a.sharesOutstanding} price={price} />}
    </div>
  );
}

function FcfeLab({ defaultFcfe, shares, ke: ke0, price }: { defaultFcfe: number; shares: number; ke: number; price: number | null }) {
  const [p, setP] = useState({ fcfe: defaultFcfe || 100, g: 0.05, years: 5, ke: ke0, gt: 0.02, shares });
  let out: ReturnType<typeof dcfFcfe> | null = null;
  let err = "";
  try {
    out = dcfFcfe(p.fcfe, p.g, p.years, p.ke, p.gt, p.shares);
  } catch (e) {
    err = (e as Error).message;
  }
  return (
    <Panel title="FCFE — flux disponibles pour l'actionnaire, actualisés au coût des fonds propres">
      <div className="form-grid">
        <NumField label="FCFE de base" value={p.fcfe} onChange={(v) => setP({ ...p, fcfe: v })} />
        <PctField label="Croissance" value={p.g} onChange={(v) => setP({ ...p, g: v })} />
        <NumField label="Années" value={p.years} onChange={(v) => setP({ ...p, years: Math.max(1, Math.min(10, Math.round(v))) })} />
        <PctField label="Coût des fonds propres" value={p.ke} onChange={(v) => setP({ ...p, ke: v })} />
        <PctField label="Croissance terminale" value={p.gt} onChange={(v) => setP({ ...p, gt: v })} />
        <NumField label="Actions" value={p.shares} onChange={(v) => setP({ ...p, shares: v })} />
      </div>
      {err ? <ErrorBox error={err} /> : out && (
        <div className="stat-grid" style={{ marginTop: 10 }}>
          <Stat k="Valeur des FP" v={fmtBig(out.equityValue)} />
          <Stat k="Valeur terminale" v={fmtBig(out.terminalValue)} />
          <Stat k="Valeur / action" v={fmtNum(out.perShare, 2)} className="accent" />
          <Stat k="Écart vs cours" v={price ? fmtPct(out.perShare / price - 1, 1) : "—"} />
        </div>
      )}
      <div className="tiny faint" style={{ marginTop: 6 }}>FCFE de base pré-rempli avec le FCF (CFO − CAPEX) du dernier exercice publié ; ajustez des emprunts nets si nécessaire.</div>
    </Panel>
  );
}

function DdmLab({ ke, price, dps }: { ke: number; price: number | null; dps: number }) {
  const [p, setP] = useState({ d0: dps || 1, r: ke, g: 0.03, gHigh: 0.06, years: 5 });
  const safe = (fn: () => number) => {
    try {
      return fn();
    } catch {
      return NaN;
    }
  };
  const g1 = safe(() => gordon(p.d0, p.r, p.g));
  const g2 = safe(() => ddmTwoStage(p.d0, p.r, p.gHigh, p.years, p.g));
  return (
    <Panel title="Modèle d'actualisation des dividendes">
      <div className="form-grid">
        <NumField label="Dividende actuel D0" value={p.d0} onChange={(v) => setP({ ...p, d0: v })} />
        <PctField label="Rentabilité exigée r" value={p.r} onChange={(v) => setP({ ...p, r: v })} />
        <PctField label="Croissance perpétuelle g" value={p.g} onChange={(v) => setP({ ...p, g: v })} />
        <PctField label="Croissance phase 1" value={p.gHigh} onChange={(v) => setP({ ...p, gHigh: v })} />
        <NumField label="Durée phase 1 (ans)" value={p.years} onChange={(v) => setP({ ...p, years: Math.max(1, Math.round(v)) })} />
      </div>
      {p.g >= p.r && <ErrorBox error="g doit être strictement inférieur à r." />}
      <div className="stat-grid" style={{ marginTop: 10 }}>
        <Stat k="Gordon-Shapiro" v={fmtNum(g1, 2)} className="accent" hint="P0 = D0(1+g)/(r−g)" />
        <Stat k="DDM deux phases" v={fmtNum(g2, 2)} />
        <Stat k="Cours" v={fmtNum(price, 2)} />
      </div>
      <div className="tiny faint" style={{ marginTop: 6 }}>D0 pré-rempli avec le dividende des 12 derniers mois (Yahoo) quand il est disponible.</div>
    </Panel>
  );
}

function MultiplesLab({ sym, f, shares, netDebt, price }: { sym: string; f: Awaited<ReturnType<typeof getFundamentals>> | undefined; shares: number; netDebt: number; price: number | null }) {
  const m = useMarket();
  const inst = instrument(sym);
  const y = f?.years[f.years.length - 1];
  const d = y ? derived(y) : null;
  const peers = UNIVERSE.filter((i) => i.c === "equity" && i.s !== sym && (!inst?.sec || i.sec === inst.sec));
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => setSel(peers.slice(0, 6).map((p) => p.s)), [sym]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = (s: string) => m.data?.bySymbol.get(s)?.info ?? {};
  const rows = [
    { k: "EV/EBITDA", metric: d?.ebitda.value ?? null, kind: "ev" as const, peer: (s: string) => info(s).enterpriseToEbitda as number },
    { k: "PER", metric: y?.netIncome ?? null, kind: "equity" as const, peer: (s: string) => info(s).trailingPE as number },
    { k: "Price-to-Book", metric: y?.equity ?? null, kind: "equity" as const, peer: (s: string) => info(s).priceToBook as number },
    { k: "EV/CA", metric: y?.revenue ?? null, kind: "ev" as const, peer: (s: string) => info(s).enterpriseToRevenue as number },
  ];
  if (!sym) return <Empty>Choisissez une société pour la comparer à ses pairs.</Empty>;
  return (
    <Panel title="Valorisation par multiples comparables (médiane des pairs)">
      <div className="row" style={{ marginBottom: 8 }}>
        {peers.slice(0, 20).map((p) => <button key={p.s} className={`chip ${sel.includes(p.s) ? "on" : ""}`} onClick={() => setSel(sel.includes(p.s) ? sel.filter((x) => x !== p.s) : [...sel, p.s])}>{p.s}</button>)}
      </div>
      <div className="table-wrap"><table className="t">
        <thead><tr><th>Multiple</th><th className="num">Agrégat société</th><th className="num">Médiane pairs</th><th className="num">Pairs</th><th className="num">Valeur / action</th><th className="num">vs cours</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const v = r.metric != null ? multiplesValuation(r.metric, sel.map((s) => ({ name: s, multiple: r.peer(s) ?? null })), r.kind, netDebt, shares) : null;
            return <tr key={r.k}><td>{r.k}</td><td className="num">{fmtBig(r.metric)}</td><td className="num">{fmtX(v?.medianMultiple)}</td><td className="num">{v?.peersUsed ?? 0}</td><td className="num accent">{fmtNum(v?.perShare, 2)}</td><td className="num">{v && price ? fmtPct(v.perShare / price - 1, 1) : "—"}</td></tr>;
          })}
        </tbody>
      </table></div>
      <div className="tiny faint" style={{ marginTop: 6 }}>Multiples des pairs : Yahoo (non officiel), devises éventuellement différentes (les multiples sont sans unité). Agrégats de la société : dernier exercice publié.</div>
    </Panel>
  );
}

function SotpLab({ netDebt, shares, price }: { netDebt: number; shares: number; price: number | null }) {
  const [segs, setSegs] = useState([{ name: "Activité A", metric: 500, multiple: 10 }, { name: "Activité B", metric: 200, multiple: 7 }]);
  const [disc, setDisc] = useState(0.1);
  const [nd, setNd] = useState(netDebt);
  const [sh, setSh] = useState(shares);
  const r = sumOfTheParts(segs, nd, sh, disc);
  return (
    <Panel title="Somme des parties (EBITDA × multiple par segment)">
      {segs.map((s, i) => (
        <div key={i} className="form-grid" style={{ marginBottom: 6 }}>
          <label className="lbl"><span>Segment</span><input className="field" value={s.name} onChange={(e) => setSegs(segs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></label>
          <NumField label="EBITDA segment" value={s.metric} onChange={(v) => setSegs(segs.map((x, j) => (j === i ? { ...x, metric: v } : x)))} />
          <NumField label="Multiple VE/EBITDA" value={s.multiple} onChange={(v) => setSegs(segs.map((x, j) => (j === i ? { ...x, multiple: v } : x)))} />
        </div>
      ))}
      <div className="row"><button className="btn sm" onClick={() => setSegs([...segs, { name: `Activité ${String.fromCharCode(65 + segs.length)}`, metric: 0, multiple: 8 }])}>+ Segment</button>{segs.length > 1 && <button className="btn sm" onClick={() => setSegs(segs.slice(0, -1))}>− Segment</button>}</div>
      <div className="form-grid" style={{ marginTop: 8 }}>
        <PctField label="Décote de holding" value={disc} onChange={setDisc} />
        <NumField label="Dette nette" value={nd} onChange={setNd} />
        <NumField label="Actions" value={sh} onChange={setSh} />
      </div>
      <div className="stat-grid" style={{ marginTop: 10 }}>
        <Stat k="Valeur brute" v={fmtBig(r.grossValue)} />
        <Stat k="VE après décote" v={fmtBig(r.enterpriseValue)} />
        <Stat k="Fonds propres" v={fmtBig(r.equityValue)} />
        <Stat k="Valeur / action" v={fmtNum(r.perShare, 2)} className="accent" />
        <Stat k="vs cours" v={price ? fmtPct(r.perShare / price - 1, 1) : "—"} />
      </div>
      <div className="tiny faint" style={{ marginTop: 6 }}>Les données sectorielles (segments) ne sont pas fournies par les sources gratuites : saisissez-les depuis la note « information sectorielle » du rapport annuel.</div>
    </Panel>
  );
}
