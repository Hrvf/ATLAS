import { useMemo, useState } from "react";
import { Empty, Loading, Panel, Seg } from "../components/ui";
import { fmtBig, fmtNum } from "../core/format";
import { useAsync, useLocalState } from "../core/hooks";
import { href, navigate, useRoute } from "../core/router";
import { getFundamentals, UNIVERSE } from "../data/service";
import { GLOSSARY } from "../modules/academy/glossary";
import { LESSONS, QUIZ } from "../modules/academy/lessons";
import { derived } from "../fin/statements";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Academy() {
  const route = useRoute();
  const term = route.query.get("term");
  const tab = (route.query.get("tab") as "glossary" | "lessons" | "quiz" | "practice") ?? (term ? "glossary" : "lessons");
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>ATLAS Academy</h1>
          <div className="sub">Cours synthétiques, dictionnaire FR/EN, quiz et exercices sur de vraies données. Chaque notion renvoie au module où elle est appliquée.</div>
        </div>
      </div>
      <Seg value={tab} onChange={(v) => navigate(`academy?tab=${v}`)} options={[{ v: "lessons", l: "Cours" }, { v: "glossary", l: "Dictionnaire" }, { v: "quiz", l: "Quiz" }, { v: "practice", l: "Exercices" }]} />
      <div style={{ marginTop: 12 }}>
        {tab === "glossary" && <Glossary initial={term ?? ""} />}
        {tab === "lessons" && <Lessons />}
        {tab === "quiz" && <Quiz />}
        {tab === "practice" && <Practice />}
      </div>
    </div>
  );
}

function Glossary({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [domain, setDomain] = useState("all");
  const domains = [...new Set(GLOSSARY.map((g) => g.domain))];
  const list = GLOSSARY.filter((g) => (domain === "all" || g.domain === domain) && (!q || norm(`${g.fr} ${g.en} ${g.def}`).includes(norm(q)))).sort((a, b) => a.fr.localeCompare(b.fr, "fr"));
  return (
    <>
      <div className="form-grid">
        <label className="lbl"><span>Rechercher (français ou anglais)</span><input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex. WACC, marge, duration" /></label>
        <label className="lbl"><span>Domaine</span><select className="field" value={domain} onChange={(e) => setDomain(e.target.value)}><option value="all">Tous</option>{domains.map((d) => <option key={d}>{d}</option>)}</select></label>
      </div>
      <div className="tiny faint" style={{ margin: "6px 0" }}>{list.length} notion(s)</div>
      {list.map((g) => (
        <Panel key={g.fr} title={<span>{g.fr} <span className="muted small">/ {g.en}</span></span>} right={<span className="badge">{g.domain}</span>}>
          <div className="small">{g.def}</div>
          {g.formula && <div className="formula" style={{ marginTop: 6 }}>{g.formula}</div>}
          {g.link && <a className="small" href={href(g.link)}>Appliquer dans ATLAS →</a>}
        </Panel>
      ))}
      {!list.length && <Empty>Aucune notion trouvée.</Empty>}
    </>
  );
}

function Lessons() {
  const [done, setDone] = useLocalState<string[]>("academy:done", []);
  return (
    <>
      <div className="tiny faint" style={{ marginBottom: 8 }}>Progression : {done.length}/{LESSONS.length} cours marqués comme lus (stockée sur cet appareil).</div>
      <div className="grid grid-2">
        {LESSONS.map((l) => (
          <Panel key={l.id} title={l.title} right={<span className="badge">{l.level}</span>}>
            <div className="tiny faint">{l.domain}</div>
            <ul className="small" style={{ paddingLeft: 18, margin: "6px 0" }}>{l.points.map((p) => <li key={p}>{p}</li>)}</ul>
            <div className="row between">
              {l.tryIt ? <a className="small" href={href(l.tryIt.to)}>{l.tryIt.label} →</a> : <span />}
              <label className="check small"><input type="checkbox" checked={done.includes(l.id)} onChange={(e) => setDone(e.target.checked ? [...done, l.id] : done.filter((x) => x !== l.id))} /> Lu</label>
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}

function Quiz() {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useLocalState<{ ok: number; n: number }>("academy:score", { ok: 0, n: 0 });
  const q = QUIZ[i % QUIZ.length];
  const answer = (k: number) => {
    if (picked != null) return;
    setPicked(k);
    setScore({ ok: score.ok + (k === q.answer ? 1 : 0), n: score.n + 1 });
  };
  return (
    <Panel title={`Question ${(i % QUIZ.length) + 1}/${QUIZ.length} — ${q.domain}`} right={<span className="small muted">Score : {score.ok}/{score.n}</span>}>
      <p>{q.q}</p>
      <div className="col">
        {q.choices.map((c, k) => (
          <button key={c} className={`btn ${picked == null ? "" : k === q.answer ? "primary" : k === picked ? "danger" : ""}`} style={{ justifyContent: "flex-start", textAlign: "left" }} onClick={() => answer(k)}>{c}</button>
        ))}
      </div>
      {picked != null && (
        <>
          <div className={`banner ${picked === q.answer ? "" : "warn"}`} style={{ marginTop: 10 }}>{picked === q.answer ? "Bonne réponse. " : "Pas tout à fait. "}{q.why}</div>
          <button className="btn" style={{ marginTop: 8 }} onClick={() => { setPicked(null); setI(i + 1); }}>Question suivante</button>
        </>
      )}
      <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setScore({ ok: 0, n: 0 })}>Réinitialiser le score</button>
    </Panel>
  );
}

type Ex = { id: string; label: string; formula: string; compute: (d: ReturnType<typeof getInputs>) => number | null; unit: "pct" | "x" };
const getInputs = (y: NonNullable<Awaited<ReturnType<typeof getFundamentals>>>["years"][number]) => ({ y, d: derived(y) });
const EXERCISES: Ex[] = [
  { id: "netMargin", label: "Marge nette", formula: "Résultat net / Chiffre d'affaires", compute: ({ y }) => (y.netIncome != null && y.revenue ? y.netIncome / y.revenue : null), unit: "pct" },
  { id: "opMargin", label: "Marge opérationnelle", formula: "EBIT / Chiffre d'affaires", compute: ({ y, d }) => (d.ebit.value != null && y.revenue ? d.ebit.value / y.revenue : null), unit: "pct" },
  { id: "fcfMargin", label: "Marge de free cash-flow", formula: "(CFO − Capex) / Chiffre d'affaires", compute: ({ y, d }) => (d.fcf.value != null && y.revenue ? d.fcf.value / y.revenue : null), unit: "pct" },
  { id: "current", label: "Current ratio", formula: "Actif courant / Passif courant", compute: ({ y }) => (y.currentAssets != null && y.currentLiabilities ? y.currentAssets / y.currentLiabilities : null), unit: "x" },
  { id: "roe", label: "ROE (sur capitaux propres de fin d'exercice)", formula: "Résultat net / Capitaux propres", compute: ({ y }) => (y.netIncome != null && y.equity ? y.netIncome / y.equity : null), unit: "pct" },
];

function Practice() {
  const eligible = useMemo(() => UNIVERSE.filter((i) => i.sec_edgar), []);
  const [sym, setSym] = useState(eligible[0]?.s ?? "AAPL");
  const [exId, setExId] = useState(EXERCISES[0].id);
  const [guess, setGuess] = useState("");
  const [shown, setShown] = useState(false);
  const f = useAsync(() => getFundamentals(sym), [sym]);
  const y = f.data?.years[f.data.years.length - 1];
  const ex = EXERCISES.find((e) => e.id === exId)!;
  const truth = y ? ex.compute(getInputs(y)) : null;
  const g = Number(guess.replace(",", "."));
  const guessVal = ex.unit === "pct" ? g / 100 : g;
  const close = truth != null && guess !== "" && Number.isFinite(g) && Math.abs(guessVal - truth) <= Math.max(0.005, Math.abs(truth) * 0.03);
  const next = () => {
    setSym(eligible[Math.floor(Math.random() * eligible.length)].s);
    setExId(EXERCISES[Math.floor(Math.random() * EXERCISES.length)].id);
    setGuess("");
    setShown(false);
  };
  return (
    <Panel title="Exercice sur données réelles" right={<button className="btn sm" onClick={next}>Autre exercice</button>}>
      <div className="form-grid">
        <label className="lbl"><span>Entreprise (SEC EDGAR)</span><select className="field" value={sym} onChange={(e) => { setSym(e.target.value); setShown(false); setGuess(""); }}>{eligible.map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}</select></label>
        <label className="lbl"><span>Ratio à calculer</span><select className="field" value={exId} onChange={(e) => { setExId(e.target.value); setShown(false); setGuess(""); }}>{EXERCISES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select></label>
      </div>
      {f.loading ? <Loading /> : !y ? (
        <Empty>États financiers indisponibles pour cet instrument (le workflow « Data » doit avoir publié les fichiers SEC). En mode DÉMO, les chiffres sont simulés.</Empty>
      ) : (
        <>
          <p className="small">Calculez la <b>{ex.label}</b> de {sym} pour l'exercice FY{y.fy}. Formule : <span className="formula">{ex.formula}</span></p>
          <div className="stat-grid">
            <div className="stat"><div className="k">Chiffre d'affaires</div><div className="v">{fmtBig(y.revenue)}</div></div>
            <div className="stat"><div className="k">EBIT</div><div className="v">{fmtBig(derived(y).ebit.value)}</div></div>
            <div className="stat"><div className="k">Résultat net</div><div className="v">{fmtBig(y.netIncome)}</div></div>
            <div className="stat"><div className="k">CFO</div><div className="v">{fmtBig(y.cfo)}</div></div>
            <div className="stat"><div className="k">Capex</div><div className="v">{fmtBig(y.capex)}</div></div>
            <div className="stat"><div className="k">Actif courant</div><div className="v">{fmtBig(y.currentAssets)}</div></div>
            <div className="stat"><div className="k">Passif courant</div><div className="v">{fmtBig(y.currentLiabilities)}</div></div>
            <div className="stat"><div className="k">Capitaux propres</div><div className="v">{fmtBig(y.equity)}</div></div>
          </div>
          <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: "wrap" }}>
            <input className="field" style={{ maxWidth: 180 }} inputMode="decimal" value={guess} onChange={(e) => setGuess(e.target.value)} placeholder={ex.unit === "pct" ? "Votre réponse en %" : "Votre réponse (x)"} aria-label="Votre réponse" />
            <button className="btn primary" onClick={() => setShown(true)} disabled={!guess}>Vérifier</button>
            <button className="btn ghost" onClick={() => setShown(true)}>Voir la solution</button>
          </div>
          {shown && (
            <div className={`banner ${close ? "" : "warn"}`} style={{ marginTop: 10 }}>
              {truth == null ? "Donnée insuffisante pour ce ratio sur cet exercice." : `${guess ? (close ? "Correct ! " : "À revoir. ") : ""}Solution : ${ex.unit === "pct" ? fmtNum(truth * 100, 2) + " %" : fmtNum(truth, 2) + "x"} (source : ${f.data?.source}, FY${y.fy}).`}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
