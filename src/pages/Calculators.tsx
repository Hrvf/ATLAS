import { useState, type ReactNode } from "react";
import { LineChartSvg, PALETTE } from "../components/Sparkline";
import { DataBadge, ErrorBox, Loading, NumField, Panel, PctField, Stat } from "../components/ui";
import { fmtNum, fmtPct } from "../core/format";
import { useAsync } from "../core/hooks";
import { href, navigate, useRoute } from "../core/router";
import { frankfurterRate } from "../data/providers/browser";
import { getHistory, UNIVERSE } from "../data/service";
import {
  amortizationSchedule, bondDuration, bondPrice, bondYield, breakEven, capm, dollarCostAveraging, futureValue, irr, loanPayment,
  npv, presentValue, realRate, realValue, savingsGoalContribution, simpleInterest, wacc,
} from "../fin/tvm";

const CALCS: { id: string; label: string }[] = [
  { id: "interest", label: "Intérêts simples & composés" },
  { id: "tvm", label: "Valeur actuelle / future" },
  { id: "npv", label: "VAN & TRI" },
  { id: "wacc", label: "WACC" },
  { id: "capm", label: "MEDAF (CAPM)" },
  { id: "roi", label: "Rentabilité d'un investissement" },
  { id: "breakeven", label: "Seuil de rentabilité" },
  { id: "loan", label: "Emprunt & amortissement" },
  { id: "bond", label: "Obligation : prix, rendement, duration, convexité" },
  { id: "inflation", label: "Inflation & taux réel" },
  { id: "fx", label: "Conversion de devises (BCE)" },
  { id: "dca", label: "DCA sur données réelles" },
  { id: "goal", label: "Objectif d'épargne" },
  { id: "sim", label: "Simulation de capital" },
  { id: "dcf", label: "DCF express" },
];

const Res = ({ children }: { children: ReactNode }) => <div className="stat-grid" style={{ marginTop: 10 }}>{children}</div>;
const F = ({ children }: { children: ReactNode }) => <div className="formula" style={{ marginTop: 8 }}>{children}</div>;

export default function Calculators() {
  const route = useRoute();
  const c = route.query.get("c") ?? "interest";
  const cur = CALCS.find((x) => x.id === c) ?? CALCS[0];
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Calculatrices financières</h1>
          <div className="sub">Taux saisis en %. Toutes les formules sont documentées dans docs/FORMULAS.md et testées unitairement.</div>
        </div>
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {CALCS.map((x) => <button key={x.id} className={`chip ${x.id === cur.id ? "on" : ""}`} onClick={() => navigate(`calc?c=${x.id}`)}>{x.label}</button>)}
      </div>
      <Panel title={cur.label}>{BODY[cur.id]?.()}</Panel>
    </div>
  );
}

const BODY: Record<string, () => ReactNode> = {
  interest: () => <Interest />,
  tvm: () => <Tvm />,
  npv: () => <Npv />,
  wacc: () => <Wacc />,
  capm: () => <Capm />,
  roi: () => <Roi />,
  breakeven: () => <BreakEvenCalc />,
  loan: () => <Loan />,
  bond: () => <Bond />,
  inflation: () => <Inflation />,
  fx: () => <Fx />,
  dca: () => <Dca />,
  goal: () => <Goal />,
  sim: () => <Sim />,
  dcf: () => <DcfExpress />,
};

function Interest() {
  const [p, setP] = useState(10000);
  const [r, setR] = useState(0.04);
  const [y, setY] = useState(10);
  const [m, setM] = useState(12);
  const fv = futureValue(p, r, y, m);
  return (
    <>
      <div className="form-grid"><NumField label="Capital" value={p} onChange={setP} /><PctField label="Taux annuel" value={r} onChange={setR} /><NumField label="Durée (années)" value={y} onChange={setY} /><NumField label="Capitalisations / an" value={m} onChange={setM} /></div>
      <Res><Stat k="Intérêts simples" v={fmtNum(simpleInterest(p, r, y), 2)} /><Stat k="Valeur finale (composés)" v={fmtNum(fv, 2)} /><Stat k="Intérêts composés" v={fmtNum(fv - p, 2)} /><Stat k="Taux annuel effectif" v={fmtPct((1 + r / m) ** m - 1, 3, false)} /></Res>
      <F>Simple : I = C·r·n · Composé : VF = C·(1 + r/m)^(m·n)</F>
    </>
  );
}

function Tvm() {
  const [pv, setPv] = useState(1000);
  const [fv, setFv] = useState(2000);
  const [r, setR] = useState(0.05);
  const [y, setY] = useState(10);
  const [pmt, setPmt] = useState(0);
  return (
    <>
      <div className="form-grid"><NumField label="Valeur actuelle (VA)" value={pv} onChange={setPv} /><NumField label="Versement annuel (fin de période)" value={pmt} onChange={setPmt} /><NumField label="Valeur future cible (VF)" value={fv} onChange={setFv} /><PctField label="Taux annuel" value={r} onChange={setR} /><NumField label="Années" value={y} onChange={setY} /></div>
      <Res><Stat k="VF de la VA + versements" v={fmtNum(futureValue(pv, r, y, 1, pmt), 2)} /><Stat k="VA de la VF cible" v={fmtNum(presentValue(fv, r, y), 2)} /><Stat k="Taux nécessaire VA → VF" v={pv > 0 && fv > 0 && y > 0 ? fmtPct((fv / pv) ** (1 / y) - 1, 2, false) : "—"} /></Res>
      <F>VF = VA(1+r)^n + PMT·[((1+r)^n − 1)/r] · VA = VF/(1+r)^n</F>
    </>
  );
}

function parseFlows(s: string) {
  return s.split(/[;\s\n]+/).map((x) => Number(x.replace(",", "."))).filter((x) => Number.isFinite(x));
}

function Npv() {
  const [flows, setFlows] = useState("-1000; 300; 400; 400; 300");
  const [r, setR] = useState(0.08);
  const cf = parseFlows(flows);
  const v = npv(r, cf);
  const t = irr(cf);
  let cum = 0;
  const payback = cf.findIndex((x) => (cum += x) >= 0);
  return (
    <>
      <label className="lbl"><span>Flux (t = 0, 1, 2… séparés par « ; »)</span><input className="field" value={flows} onChange={(e) => setFlows(e.target.value)} inputMode="text" /></label>
      <div className="form-grid" style={{ marginTop: 8 }}><PctField label="Taux d'actualisation" value={r} onChange={setR} /></div>
      <Res><Stat k="VAN" v={<span className={v >= 0 ? "up" : "down"}>{fmtNum(v, 2)}</span>} /><Stat k="TRI" v={Number.isFinite(t) ? fmtPct(t, 2, false) : "Pas de TRI unique"} /><Stat k="Délai de récupération (non actualisé)" v={payback >= 0 ? `${payback} période(s)` : "Jamais"} /><Stat k="Indice de profitabilité" v={cf[0] < 0 ? fmtNum((v - cf[0]) / -cf[0], 2) : "—"} /></Res>
      <F>VAN = Σ CFₜ / (1 + r)^t · TRI : VAN(TRI) = 0</F>
    </>
  );
}

function Wacc() {
  const [e, setE] = useState(800);
  const [d, setD] = useState(200);
  const [ke, setKe] = useState(0.09);
  const [kd, setKd] = useState(0.045);
  const [t, setT] = useState(0.25);
  return (
    <>
      <div className="form-grid"><NumField label="Valeur des fonds propres (E)" value={e} onChange={setE} /><NumField label="Valeur de la dette (D)" value={d} onChange={setD} /><PctField label="Coût des fonds propres kE" value={ke} onChange={setKe} /><PctField label="Coût de la dette avant impôt kD" value={kd} onChange={setKd} /><PctField label="Taux d'impôt" value={t} onChange={setT} /></div>
      <Res><Stat k="WACC" v={fmtPct(wacc({ equityValue: e, debtValue: d, costOfEquity: ke, costOfDebt: kd, taxRate: t }), 2, false)} /><Stat k="Poids fonds propres" v={fmtPct(e / (e + d), 1, false)} /><Stat k="Coût de la dette après impôt" v={fmtPct(kd * (1 - t), 2, false)} /></Res>
      <F>WACC = E/(D+E)·kE + D/(D+E)·kD·(1 − t)</F>
      <p className="small muted">kE peut être estimé avec le <a href={href("calc?c=capm")}>MEDAF</a>. Le <a href={href("valuation")}>Valuation Lab</a> pré-remplit ces valeurs à partir des données de l'entreprise.</p>
    </>
  );
}

function Capm() {
  const [rf, setRf] = useState(0.035);
  const [b, setB] = useState(1.1);
  const [rm, setRm] = useState(0.08);
  return (
    <>
      <div className="form-grid"><PctField label="Taux sans risque" value={rf} onChange={setRf} /><NumField label="Bêta" value={b} onChange={setB} /><PctField label="Rendement attendu du marché" value={rm} onChange={setRm} /></div>
      <Res><Stat k="Rendement exigé" v={fmtPct(capm(rf, b, rm), 2, false)} /><Stat k="Prime de risque du marché" v={fmtPct(rm - rf, 2, false)} /></Res>
      <F>E(R) = Rf + β·(E(Rm) − Rf)</F>
      <p className="small muted">Le taux sans risque peut être lu dans <a href={href("macro?tab=rates")}>Macro → Taux</a> ; le bêta 1 an est calculé sur chaque fiche actif.</p>
    </>
  );
}

function Roi() {
  const [buy, setBuy] = useState(1000);
  const [sell, setSell] = useState(1350);
  const [inc, setInc] = useState(40);
  const [y, setY] = useState(3);
  const tot = (sell + inc) / buy - 1;
  return (
    <>
      <div className="form-grid"><NumField label="Montant investi" value={buy} onChange={setBuy} /><NumField label="Valeur finale" value={sell} onChange={setSell} /><NumField label="Revenus perçus (dividendes…)" value={inc} onChange={setInc} /><NumField label="Durée (années)" value={y} onChange={setY} /></div>
      <Res><Stat k="Rendement total" v={<span className={tot >= 0 ? "up" : "down"}>{fmtPct(tot, 2)}</span>} /><Stat k="Rendement annualisé (TCAM)" v={fmtPct((1 + tot) ** (1 / y) - 1, 2)} /><Stat k="Gain" v={fmtNum(sell + inc - buy, 2)} /></Res>
      <F>TCAM = (Valeur finale / Valeur initiale)^(1/n) − 1</F>
    </>
  );
}

function BreakEvenCalc() {
  const [fc, setFc] = useState(50000);
  const [p, setP] = useState(25);
  const [vc, setVc] = useState(15);
  const be = breakEven(fc, p, vc);
  return (
    <>
      <div className="form-grid"><NumField label="Coûts fixes" value={fc} onChange={setFc} /><NumField label="Prix de vente unitaire" value={p} onChange={setP} /><NumField label="Coût variable unitaire" value={vc} onChange={setVc} /></div>
      <Res><Stat k="Seuil (unités)" v={Number.isFinite(be.units) ? fmtNum(Math.ceil(be.units), 0) : "Marge ≤ 0"} /><Stat k="Seuil (CA)" v={fmtNum(be.revenue, 0)} /><Stat k="Taux de marge sur coût variable" v={fmtPct((p - vc) / p, 1, false)} /></Res>
      <F>Seuil = Coûts fixes / (Prix − Coût variable unitaire)</F>
    </>
  );
}

function Loan() {
  const [k, setK] = useState(200000);
  const [r, setR] = useState(0.035);
  const [y, setY] = useState(20);
  const [ins, setIns] = useState(0.003);
  const rows = Number.isFinite(k) && y > 0 && y <= 50 ? amortizationSchedule(k, r, y) : [];
  const pmt = loanPayment(k, r, y);
  const insM = (k * ins) / 12;
  const yearly = rows.filter((x) => x.period % 12 === 0);
  return (
    <>
      <div className="form-grid"><NumField label="Montant emprunté" value={k} onChange={setK} /><PctField label="Taux nominal annuel" value={r} onChange={setR} /><NumField label="Durée (années)" value={y} onChange={setY} /><PctField label="Assurance (annuelle, sur capital initial)" value={ins} onChange={setIns} /></div>
      <Res><Stat k="Mensualité hors assurance" v={fmtNum(pmt, 2)} /><Stat k="Mensualité avec assurance" v={fmtNum(pmt + insM, 2)} /><Stat k="Coût total des intérêts" v={fmtNum(pmt * y * 12 - k, 0)} /><Stat k="Coût de l'assurance" v={fmtNum(insM * y * 12, 0)} /></Res>
      <F>Mensualité = K·i / (1 − (1 + i)^−n), i = taux/12</F>
      {yearly.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 10, maxHeight: 300, overflowY: "auto" }}>
          <table className="t"><thead><tr><th>Année</th><th className="num">Intérêts payés</th><th className="num">Capital remboursé</th><th className="num">Capital restant</th></tr></thead>
            <tbody>{yearly.map((row) => { const yr = row.period / 12; const ys = rows.slice((yr - 1) * 12, yr * 12); return <tr key={yr}><td>{yr}</td><td className="num">{fmtNum(ys.reduce((a, x) => a + x.interest, 0), 0)}</td><td className="num">{fmtNum(ys.reduce((a, x) => a + x.principal, 0), 0)}</td><td className="num">{fmtNum(row.balance, 0)}</td></tr>; })}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Bond() {
  const [face, setFace] = useState(100);
  const [c, setC] = useState(0.03);
  const [ytm, setYtm] = useState(0.035);
  const [y, setY] = useState(7);
  const [freq, setFreq] = useState(1);
  const [price, setPrice] = useState(97);
  const p = bondPrice(face, c, ytm, y, freq);
  const d = bondDuration(face, c, ytm, y, freq);
  const impliedY = bondYield(price, face, c, y, freq);
  const dy = 0.01;
  return (
    <>
      <div className="form-grid"><NumField label="Nominal" value={face} onChange={setFace} /><PctField label="Coupon annuel" value={c} onChange={setC} /><PctField label="Rendement actuariel (YTM)" value={ytm} onChange={setYtm} /><NumField label="Maturité (années)" value={y} onChange={setY} /><NumField label="Coupons par an" value={freq} onChange={(v) => setFreq(Math.max(1, Math.min(12, Math.round(v))))} /><NumField label="Prix observé (pour le rendement)" value={price} onChange={setPrice} /></div>
      <Res>
        <Stat k="Prix théorique" v={fmtNum(p, 3)} />
        <Stat k="Duration de Macaulay" v={`${fmtNum(d.macaulay, 3)} ans`} />
        <Stat k="Duration modifiée" v={fmtNum(d.modified, 3)} />
        <Stat k="Convexité" v={fmtNum(d.convexity, 2)} />
        <Stat k="Δ prix si taux +1 pt (approx.)" v={fmtPct(-d.modified * dy + 0.5 * d.convexity * dy * dy, 2)} />
        <Stat k="Δ prix exact si +1 pt" v={fmtPct(bondPrice(face, c, ytm + dy, y, freq) / p - 1, 2)} />
        <Stat k="Rendement implicite du prix observé" v={Number.isFinite(impliedY) ? fmtPct(impliedY, 3, false) : "—"} />
      </Res>
      <F>P = Σ C/(1+y)^t + N/(1+y)^n · ΔP/P ≈ −D_mod·Δy + ½·Convexité·Δy²</F>
      <p className="small muted">Calcul à date de coupon (sans coupon couru).</p>
    </>
  );
}

function Inflation() {
  const [amt, setAmt] = useState(10000);
  const [inf, setInf] = useState(0.025);
  const [y, setY] = useState(10);
  const [nom, setNom] = useState(0.04);
  return (
    <>
      <div className="form-grid"><NumField label="Montant" value={amt} onChange={setAmt} /><PctField label="Inflation annuelle" value={inf} onChange={setInf} /><NumField label="Années" value={y} onChange={setY} /><PctField label="Rendement nominal" value={nom} onChange={setNom} /></div>
      <Res><Stat k="Pouvoir d'achat futur" v={fmtNum(realValue(amt, inf, y), 2)} /><Stat k="Perte de pouvoir d'achat" v={fmtPct(realValue(1, inf, y) - 1, 1)} /><Stat k="Taux réel (Fisher)" v={fmtPct(realRate(nom, inf), 2)} /><Stat k="Prix équivalent futur" v={fmtNum(amt * (1 + inf) ** y, 2)} /></Res>
      <F>Taux réel = (1 + nominal)/(1 + inflation) − 1</F>
      <p className="small muted">L'inflation observée est disponible dans <a href={href("macro")}>Macro</a>.</p>
    </>
  );
}

const CURS = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD", "AUD", "CNY", "SEK", "NOK", "DKK", "PLN", "HKD", "SGD", "KRW", "INR", "BRL", "MXN", "ZAR", "TRY"];
function Fx() {
  const [amt, setAmt] = useState(100);
  const [from, setFrom] = useState("EUR");
  const [to, setTo] = useState("USD");
  const [date, setDate] = useState("");
  const r = useAsync(() => frankfurterRate(from, to, date || undefined), [from, to, date]);
  return (
    <>
      <div className="form-grid">
        <NumField label="Montant" value={amt} onChange={setAmt} />
        <label className="lbl"><span>De</span><select className="field" value={from} onChange={(e) => setFrom(e.target.value)}>{CURS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="lbl"><span>Vers</span><select className="field" value={to} onChange={(e) => setTo(e.target.value)}>{CURS.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="lbl"><span>Date (vide = dernier fixing)</span><input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={new Date().toISOString().slice(0, 10)} /></label>
      </div>
      {r.loading ? <Loading /> : r.error ? <ErrorBox error={`${r.error.message} — le taux BCE est récupéré en direct via Frankfurter.`} /> : r.data && (
        <>
          <Res><Stat k={`${fmtNum(amt, 2)} ${from} =`} v={`${fmtNum(amt * r.data.rate, 2)} ${to}`} /><Stat k="Taux" v={fmtNum(r.data.rate, 5)} /><Stat k="Taux inverse" v={fmtNum(1 / r.data.rate, 5)} /></Res>
          <div style={{ marginTop: 6 }}><DataBadge status="eod" date={r.data.date} provider="BCE via Frankfurter" /></div>
          <p className="tiny faint">Taux de référence BCE (publiés vers 16 h CET les jours ouvrés) : indicatifs, différents des taux bancaires.</p>
        </>
      )}
    </>
  );
}

function Dca() {
  const [sym, setSym] = useState("CW8.PA");
  const [amt, setAmt] = useState(200);
  const [start, setStart] = useState("2016-01-01");
  const [fee, setFee] = useState(1);
  const h = useAsync(() => getHistory(sym), [sym]);
  let rows: ReturnType<typeof dollarCostAveraging> = [];
  if (h.data) {
    const monthly = new Map<string, { time: string; value: number }>();
    for (const b of h.data.bars) if (b.time >= start && !monthly.has(b.time.slice(0, 7))) monthly.set(b.time.slice(0, 7), { time: b.time, value: b.open || b.close });
    rows = dollarCostAveraging([...monthly.values()], amt, fee);
  }
  const last = rows[rows.length - 1];
  const lastPrice = h.data?.bars[h.data.bars.length - 1]?.close;
  const finalValue = last && lastPrice ? last.units * lastPrice : null;
  return (
    <>
      <div className="form-grid">
        <label className="lbl"><span>Actif</span><select className="field" value={sym} onChange={(e) => setSym(e.target.value)}>{UNIVERSE.map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}</select></label>
        <NumField label="Montant mensuel" value={amt} onChange={setAmt} />
        <NumField label="Frais par achat" value={fee} onChange={setFee} />
        <label className="lbl"><span>Début</span><input className="field" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      </div>
      {h.loading ? <Loading /> : h.error ? <ErrorBox error={h.error} /> : last && finalValue != null ? (
        <>
          <Res><Stat k="Total investi" v={fmtNum(last.invested, 0)} /><Stat k="Valeur actuelle" v={fmtNum(finalValue, 0)} /><Stat k="Plus/moins-value" v={<span className={finalValue >= last.invested ? "up" : "down"}>{fmtPct(finalValue / last.invested - 1, 1)}</span>} /><Stat k="Prix de revient moyen" v={fmtNum((last.invested - fee * rows.length) / last.units, 2)} /><Stat k="Nombre d'achats" v={rows.length} /></Res>
          <LineChartSvg series={[{ name: "Valeur", color: PALETTE[0], points: rows.map((r) => ({ t: r.date, v: r.value })) }, { name: "Investi", color: PALETTE[7], dashed: true, points: rows.map((r) => ({ t: r.date, v: r.invested })) }]} yFormat={(v) => fmtNum(v, 0)} />
          <div style={{ marginTop: 6 }}><DataBadge status={h.data!.meta.status} date={h.data!.bars[h.data!.bars.length - 1]?.time} provider={h.data!.meta.provider} /></div>
          <p className="tiny faint">Achat au premier cours d'ouverture disponible de chaque mois. Cours ajustés des dividendes : la valeur suppose les dividendes réinvestis.</p>
        </>
      ) : <p className="small muted">Pas de données sur la période.</p>}
    </>
  );
}

function Goal() {
  const [target, setTarget] = useState(50000);
  const [cur, setCur] = useState(5000);
  const [r, setR] = useState(0.05);
  const [y, setY] = useState(10);
  const m = savingsGoalContribution(target, cur, r, y);
  return (
    <>
      <div className="form-grid"><NumField label="Objectif" value={target} onChange={setTarget} /><NumField label="Épargne actuelle" value={cur} onChange={setCur} /><PctField label="Rendement annuel espéré" value={r} onChange={setR} /><NumField label="Horizon (années)" value={y} onChange={setY} /></div>
      <Res><Stat k="Versement mensuel nécessaire" v={fmtNum(m, 2)} /><Stat k="Total versé" v={fmtNum(cur + m * y * 12, 0)} /><Stat k="Gains estimés" v={fmtNum(target - cur - m * y * 12, 0)} /></Res>
      <F>PMT = (Objectif − VA·(1+i)^n)·i / ((1+i)^n − 1)</F>
    </>
  );
}

function Sim() {
  const [start, setStart] = useState(5000);
  const [monthly, setMonthly] = useState(300);
  const [y, setY] = useState(25);
  const [rates, setRates] = useState({ low: 0.02, mid: 0.05, high: 0.08 });
  const [inf, setInf] = useState(0.02);
  const series = (["low", "mid", "high"] as const).map((k, i) => ({
    name: k,
    color: [PALETTE[4], PALETTE[0], PALETTE[2]][i],
    points: Array.from({ length: y + 1 }, (_, t) => ({ t: String(new Date().getFullYear() + t), v: futureValue(start, rates[k], t, 12, monthly) / (1 + inf) ** t })),
  }));
  return (
    <>
      <div className="form-grid"><NumField label="Capital de départ" value={start} onChange={setStart} /><NumField label="Versement mensuel" value={monthly} onChange={setMonthly} /><NumField label="Horizon (années)" value={y} onChange={(v) => setY(Math.max(1, Math.min(60, Math.round(v))))} /><PctField label="Scénario prudent" value={rates.low} onChange={(v) => setRates({ ...rates, low: v })} /><PctField label="Scénario central" value={rates.mid} onChange={(v) => setRates({ ...rates, mid: v })} /><PctField label="Scénario dynamique" value={rates.high} onChange={(v) => setRates({ ...rates, high: v })} /><PctField label="Inflation (valeurs en euros d'aujourd'hui)" value={inf} onChange={setInf} /></div>
      <Res>{series.map((s, i) => <Stat key={s.name} k={["Prudent", "Central", "Dynamique"][i]} v={fmtNum(s.points[s.points.length - 1].v, 0)} />)}<Stat k="Total versé (nominal)" v={fmtNum(start + monthly * 12 * y, 0)} /></Res>
      <LineChartSvg series={series} yFormat={(v) => fmtNum(v, 0)} />
      <p className="tiny faint">Rendements constants hypothétiques, exprimés en pouvoir d'achat actuel. Les marchés réels fluctuent : voir la simulation Monte-Carlo du module Backtest.</p>
    </>
  );
}

function DcfExpress() {
  const [fcf, setFcf] = useState(100);
  const [g, setG] = useState(0.06);
  const [n, setN] = useState(5);
  const [w, setW] = useState(0.085);
  const [tg, setTg] = useState(0.02);
  const [nd, setNd] = useState(200);
  const [sh, setSh] = useState(50);
  const flows = Array.from({ length: n }, (_, i) => fcf * (1 + g) ** (i + 1));
  const pv = flows.reduce((a, f, i) => a + f / (1 + w) ** (i + 1), 0);
  const tv = tg < w ? (flows[n - 1] * (1 + tg)) / (w - tg) : NaN;
  const pvTv = tv / (1 + w) ** n;
  const ev = pv + pvTv;
  return (
    <>
      <div className="form-grid"><NumField label="FCFF de l'année 0" value={fcf} onChange={setFcf} /><PctField label="Croissance annuelle" value={g} onChange={setG} /><NumField label="Années de projection" value={n} onChange={(v) => setN(Math.max(1, Math.min(20, Math.round(v))))} /><PctField label="WACC" value={w} onChange={setW} /><PctField label="Croissance perpétuelle" value={tg} onChange={setTg} /><NumField label="Dette nette" value={nd} onChange={setNd} /><NumField label="Nombre d'actions" value={sh} onChange={setSh} /></div>
      {tg >= w ? <ErrorBox error="La croissance perpétuelle doit être inférieure au WACC." /> : (
        <Res><Stat k="Valeur d'entreprise" v={fmtNum(ev, 1)} /><Stat k="dont valeur terminale" v={fmtPct(pvTv / ev, 0, false)} /><Stat k="Valeur des fonds propres" v={fmtNum(ev - nd, 1)} /><Stat k="Valeur par action (estimation)" v={fmtNum((ev - nd) / sh, 2)} /></Res>
      )}
      <F>VE = Σ FCFFₜ/(1+WACC)^t + [FCFFₙ(1+g)/(WACC − g)]/(1+WACC)^n</F>
      <p className="small muted">Pour un DCF complet pré-rempli avec les données réelles, la sensibilité et les scénarios : <a href={href("valuation")}>Valuation Lab</a>.</p>
    </>
  );
}
