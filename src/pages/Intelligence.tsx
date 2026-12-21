import { useState } from "react";
import { Empty, ErrorBox, Panel, Seg } from "../components/ui";
import { toast, useAsync } from "../core/hooks";
import { useRoute } from "../core/router";
import { useSettings } from "../core/settings";
import { gdeltNews } from "../data/providers/browser";
import { getFundamentals, getHistory, instrument, UNIVERSE } from "../data/service";
import { useMarket } from "../data/useMarket";
import { buildPrompt, companyDossier, portfolioDossier, type Dossier, type Focus } from "../modules/dossier";
import { currentValuation, loadPortfolios, loadTransactions } from "../modules/portfolioData";
import { downloadText } from "../storage/backup";
import { riskFlags } from "./Asset";

// Above this size the prompt is not put in the URL (browsers/servers truncate long URLs): copy + open instead.
const URL_LIMIT = 6000;

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function Intelligence() {
  const route = useRoute();
  const settings = useSettings();
  const m = useMarket();
  const [kind, setKind] = useState<"company" | "portfolio">(route.query.get("portfolio") ? "portfolio" : "company");
  const [symbol, setSymbol] = useState(route.query.get("s") ?? "AAPL");
  const [focus, setFocus] = useState<Focus>("complete");
  const [notes, setNotes] = useState("");
  const [withNews, setWithNews] = useState(true);
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pfs = useAsync(loadPortfolios, []);
  const [pid, setPid] = useState("");

  const generate = async () => {
    setBusy(true);
    setErr("");
    setDossier(null);
    try {
      if (kind === "company") {
        const inst = instrument(symbol);
        if (!inst) throw new Error("Instrument inconnu de l'univers ATLAS.");
        const [h, bench, f, news] = await Promise.all([
          getHistory(symbol).catch(() => null),
          getHistory("^GSPC").catch(() => null),
          getFundamentals(symbol).catch(() => null),
          withNews && !settings.demo ? gdeltNews(`"${inst.n.replace(/["()]/g, "")}"`, 10).catch(() => []) : Promise.resolve([]),
        ]);
        const flags = h && h.bars.length > 60 ? riskFlags(h, bench ?? undefined, f) : [];
        setDossier(companyDossier({ inst, summary: m.data?.bySymbol.get(symbol)?.entry, history: h, benchmark: bench, fundamentals: f, flags, news, userNotes: notes }));
      } else {
        const p = pfs.data?.find((x) => x.id === pid) ?? pfs.data?.[0];
        if (!p) throw new Error("Aucun portefeuille.");
        const txs = await loadTransactions(p.id);
        if (!txs.length) throw new Error("Ce portefeuille ne contient aucune transaction.");
        const { v } = await currentValuation(txs, p.baseCurrency, (s) => {
          const r = m.data?.bySymbol.get(s);
          return r?.last != null && r.date ? { price: r.last, date: r.date } : null;
        });
        setDossier(
          portfolioDossier({
            name: p.name,
            base: p.baseCurrency,
            totals: { value: v.totalBase, cash: v.cashBase, invested: v.investedBase },
            positions: v.rows.map((r) => ({ symbol: r.symbol, name: instrument(r.symbol)?.n ?? r.symbol, quantity: r.quantity, value: r.valueBase, weight: r.weight, pnlPct: r.unrealizedPct, sector: instrument(r.symbol)?.sec, country: instrument(r.symbol)?.co, currency: r.currency })),
          }),
        );
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const prompt = dossier ? buildPrompt(dossier, focus) : "";
  const openAI = async (target: "claude" | "chatgpt") => {
    const ok = await copy(prompt);
    const base = target === "claude" ? "https://claude.ai/new" : "https://chatgpt.com/";
    const url = prompt.length <= URL_LIMIT ? `${base}?q=${encodeURIComponent(prompt)}` : base;
    toast(prompt.length <= URL_LIMIT ? "Ouverture avec la demande pré-remplie (copiée aussi dans le presse-papiers)." : ok ? "Dossier copié : collez-le dans la conversation qui s'ouvre." : "Copie impossible : utilisez « Copier le dossier ».");
    window.open(url, "_blank", "noopener,noreferrer");
  };
  const fileBase = dossier ? `atlas-dossier-${dossier.title.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}-${dossier.generatedAt.slice(0, 10)}` : "";

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>ATLAS Intelligence</h1>
          <div className="sub">Prépare un dossier factuel et sourcé, puis une demande d'analyse professionnelle à coller dans Claude ou ChatGPT avec votre abonnement. Aucune IA n'est appelée par ATLAS, aucune clé API n'est nécessaire, aucune donnée n'est envoyée sans action de votre part.</div>
        </div>
      </div>
      <div className="grid grid-2 no-print">
        <Panel title="Sujet">
          <Seg value={kind} onChange={setKind} options={[{ v: "company", l: "Entreprise / actif" }, { v: "portfolio", l: "Portefeuille" }]} />
          <div className="form-grid" style={{ marginTop: 10 }}>
            {kind === "company" ? (
              <label className="lbl"><span>Actif</span>
                <select className="field" value={symbol} onChange={(e) => setSymbol(e.target.value)}>{UNIVERSE.map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}</select>
              </label>
            ) : (
              <label className="lbl"><span>Portefeuille</span>
                <select className="field" value={pid} onChange={(e) => setPid(e.target.value)}>{(pfs.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              </label>
            )}
            <label className="lbl"><span>Angle d'analyse</span>
              <select className="field" value={focus} onChange={(e) => setFocus(e.target.value as Focus)}>
                <option value="complete">Analyse complète</option>
                <option value="valuation">Valorisation</option>
                <option value="risk">Risques</option>
                <option value="beginner">Pédagogique (débutant)</option>
              </select>
            </label>
          </div>
          <label className="lbl" style={{ marginTop: 8 }}><span>Vos hypothèses / questions (facultatif)</span>
            <textarea className="field" rows={3} value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 4000))} placeholder="ex. Je pense que la marge peut revenir à 20 % ; quel impact sur la valorisation ?" />
          </label>
          {kind === "company" && <label className="check small"><input type="checkbox" checked={withNews} onChange={(e) => setWithNews(e.target.checked)} /> Inclure les titres d'actualité récents (GDELT)</label>}
          <button className="btn primary" style={{ marginTop: 10 }} onClick={generate} disabled={busy}>{busy ? "Préparation…" : "Générer le dossier"}</button>
        </Panel>
        <Panel title="Comment ça marche">
          <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
            <li>ATLAS rassemble uniquement les données réellement disponibles (cours, états financiers, ratios calculés, risques, actualités) avec leurs sources et dates.</li>
            <li>Les données manquantes sont listées : l'IA est priée de ne rien inventer.</li>
            <li>« Préparer une analyse Claude/ChatGPT » copie la demande et ouvre le service ; si elle est courte, elle est pré-remplie.</li>
            <li>Les abonnements Claude/ChatGPT ne fournissent pas de crédits API : c'est pourquoi l'analyse se fait dans leur application, gratuitement pour ATLAS.</li>
          </ol>
          <div className="tiny faint" style={{ marginTop: 8 }}>Confidentialité : un dossier de portefeuille contient vos positions. Il ne quitte l'appareil que si vous le copiez ou l'exportez.</div>
        </Panel>
      </div>
      {err && <ErrorBox error={err} />}
      {dossier ? (
        <>
          <Panel title="Actions" className="no-print">
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
              <button className="btn primary" onClick={() => openAI("claude")}>Préparer une analyse Claude</button>
              <button className="btn primary" onClick={() => openAI("chatgpt")}>Préparer une analyse ChatGPT</button>
              <button className="btn" onClick={async () => toast((await copy(prompt)) ? "Dossier + demande copiés." : "Copie refusée par le navigateur.")}>Copier le dossier</button>
              <button className="btn" onClick={() => downloadText(`${fileBase}.md`, prompt, "text/markdown")}>Exporter Markdown</button>
              <button className="btn" onClick={() => downloadText(`${fileBase}.json`, JSON.stringify({ ...dossier, prompt }, null, 1))}>Exporter JSON</button>
              <button className="btn" onClick={() => window.print()}>Exporter PDF imprimable</button>
            </div>
            <div className="tiny faint" style={{ marginTop: 6 }}>{prompt.length.toLocaleString("fr-FR")} caractères · {dossier.missing.length} donnée(s) manquante(s) signalée(s).</div>
          </Panel>
          <Panel title={dossier.title}>
            <pre className="dossier">{dossier.markdown}</pre>
          </Panel>
          <Panel title="Demande d'analyse (aperçu)" className="no-print">
            <pre className="dossier" style={{ maxHeight: 240, overflow: "auto" }}>{prompt.split("=== DOSSIER ATLAS ===")[0]}</pre>
          </Panel>
        </>
      ) : !busy && <Empty>Choisissez un sujet puis « Générer le dossier ».</Empty>}
    </div>
  );
}
