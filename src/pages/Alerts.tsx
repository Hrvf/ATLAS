import { useState } from "react";
import { Sparkline } from "../components/Sparkline";
import { Change, Empty, Loading, NumField, Panel } from "../components/ui";
import { fmtDate, fmtPrice } from "../core/format";
import { toast, useAsync } from "../core/hooks";
import { assetHref } from "../core/router";
import { getMacro, UNIVERSE } from "../data/service";
import { useMarket } from "../data/useMarket";
import {
  checkAlertsAndNotify, deleteAlert, deleteWatchlist, describe, evaluateAlerts, loadAlerts, loadWatchlists, newWatchlist, saveAlert, saveWatchlist,
  type Alert, type AlertKind,
} from "../modules/alerts";
import { uid } from "../storage/db";

const KINDS: { v: AlertKind; l: string; unit: string }[] = [
  { v: "priceAbove", l: "Cours au-dessus de", unit: "prix" },
  { v: "priceBelow", l: "Cours en dessous de", unit: "prix" },
  { v: "dayChangeAbove", l: "Variation du jour > +", unit: "%" },
  { v: "dayChangeBelow", l: "Variation du jour < −", unit: "%" },
  { v: "earningsWithin", l: "Résultats dans moins de", unit: "jours" },
  { v: "macroAbove", l: "Indicateur macro au-dessus de", unit: "valeur" },
  { v: "macroBelow", l: "Indicateur macro en dessous de", unit: "valeur" },
];

export default function Alerts() {
  const m = useMarket();
  const [n, setN] = useState(0);
  const wls = useAsync(loadWatchlists, [n]);
  const alerts = useAsync(loadAlerts, [n]);
  const macro = useAsync(getMacro, []);
  const refresh = () => setN((x) => x + 1);
  const [wlName, setWlName] = useState("");
  const [addSym, setAddSym] = useState<Record<string, string>>({});
  const [form, setForm] = useState<{ kind: AlertKind; symbol: string; seriesId: string; threshold: number; note: string }>({ kind: "priceAbove", symbol: "AAPL", seriesId: "", threshold: 0, note: "" });
  const isMacro = form.kind === "macroAbove" || form.kind === "macroBelow";
  const triggered = m.data && alerts.data ? evaluateAlerts(alerts.data, m.data, macro.data?.value.series ?? []) : [];
  const perm = "Notification" in window ? Notification.permission : "unsupported";

  const create = async () => {
    if (!Number.isFinite(form.threshold)) return toast("Seuil invalide.");
    if (isMacro && !form.seriesId) return toast("Choisissez un indicateur.");
    const a: Alert = { id: uid(), kind: form.kind, threshold: form.threshold, active: true, createdAt: new Date().toISOString(), note: form.note.slice(0, 200) || undefined, ...(isMacro ? { seriesId: form.seriesId } : { symbol: form.symbol }) };
    await saveAlert(a);
    toast("Alerte créée.");
    refresh();
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Watchlists & alertes</h1>
          <div className="sub">Les alertes sont évaluées à l'ouverture d'ATLAS et à chaque actualisation des données (pas de serveur : iOS ne permet pas d'exécution en arrière-plan pour une web-app). Tout est stocké sur cet appareil.</div>
        </div>
      </div>

      <Panel title="Notifications">
        {perm === "unsupported" ? (
          <p className="small muted">Notifications non disponibles dans ce navigateur. Sur iPhone/iPad, installez ATLAS sur l'écran d'accueil (Partager → Sur l'écran d'accueil, iOS 16.4 ou plus) pour les activer.</p>
        ) : perm === "granted" ? (
          <p className="small">Notifications locales autorisées : une notification s'affiche quand une alerte se déclenche pendant l'utilisation d'ATLAS.</p>
        ) : (
          <button className="btn" onClick={async () => toast((await Notification.requestPermission()) === "granted" ? "Notifications autorisées." : "Notifications refusées.")}>Autoriser les notifications locales</button>
        )}
      </Panel>

      <Panel title={`Alertes déclenchées maintenant (${triggered.length})`} right={triggered.length ? <button className="btn sm" onClick={() => checkAlertsAndNotify(triggered).then(refresh)}>Marquer comme vues</button> : undefined}>
        {m.loading ? <Loading /> : triggered.length ? triggered.map((t) => <div key={t.alert.id} className="banner warn" style={{ marginBottom: 6 }}>{t.message}</div>) : <p className="small muted">Aucune alerte déclenchée avec les dernières données disponibles.</p>}
      </Panel>

      <div className="grid grid-2">
        <Panel title="Nouvelle alerte">
          <div className="form-grid">
            <label className="lbl"><span>Type</span><select className="field" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as AlertKind })}>{KINDS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}</select></label>
            {isMacro ? (
              <label className="lbl"><span>Indicateur</span>
                <select className="field" value={form.seriesId} onChange={(e) => setForm({ ...form, seriesId: e.target.value })}>
                  <option value="">—</option>
                  {(macro.data?.value.series ?? []).map((s) => <option key={s.id} value={s.id}>{s.country} — {s.label}</option>)}
                </select>
              </label>
            ) : (
              <label className="lbl"><span>Actif</span><select className="field" value={form.symbol} onChange={(e) => setForm({ ...form, symbol: e.target.value })}>{UNIVERSE.map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}</select></label>
            )}
            <NumField label={`Seuil (${KINDS.find((k) => k.v === form.kind)?.unit})`} value={form.threshold} onChange={(v) => setForm({ ...form, threshold: v })} />
            <label className="lbl"><span>Note</span><input className="field" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={200} /></label>
          </div>
          {!isMacro && m.data?.bySymbol.get(form.symbol)?.last != null && <div className="tiny faint" style={{ marginTop: 6 }}>Dernier cours connu : {fmtPrice(m.data.bySymbol.get(form.symbol)!.last)} ({m.data.bySymbol.get(form.symbol)!.date})</div>}
          <button className="btn primary" style={{ marginTop: 10 }} onClick={create}>Créer l'alerte</button>
        </Panel>
        <Panel title={`Mes alertes (${alerts.data?.length ?? 0})`}>
          {alerts.data?.length ? alerts.data.map((a) => (
            <div key={a.id} className="row between" style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
              <span className="small">
                <label className="check"><input type="checkbox" checked={a.active} onChange={async (e) => { await saveAlert({ ...a, active: e.target.checked }); refresh(); }} /> {describe(a)}</label>
                {a.note && <span className="faint"> — {a.note}</span>}
                {a.lastTriggered && <div className="tiny faint">Dernier déclenchement : {fmtDate(a.lastTriggered, true)}</div>}
              </span>
              <button className="btn ghost sm" aria-label="Supprimer" onClick={async () => { await deleteAlert(a.id); refresh(); }}>✕</button>
            </div>
          )) : <Empty>Aucune alerte.</Empty>}
        </Panel>
      </div>

      <Panel title="Watchlists">
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input className="field" style={{ maxWidth: 240 }} value={wlName} onChange={(e) => setWlName(e.target.value)} placeholder="Nom de la nouvelle liste" maxLength={60} aria-label="Nom de la liste" />
          <button className="btn" disabled={!wlName.trim()} onClick={async () => { await saveWatchlist(newWatchlist(wlName.trim())); setWlName(""); refresh(); }}>Créer</button>
        </div>
      </Panel>
      {wls.loading ? <Loading /> : (wls.data ?? []).map((w) => (
        <Panel key={w.id} title={w.name} right={w.id !== "default" ? <button className="btn ghost sm" onClick={async () => { if (confirm(`Supprimer la liste « ${w.name} » ?`)) { await deleteWatchlist(w.id); refresh(); } }}>Supprimer</button> : undefined} flush>
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Actif</th><th className="num">Cours</th><th className="num">Jour</th><th className="num">1 an</th><th>30 j</th><th /></tr></thead>
              <tbody>
                {w.symbols.map((s) => {
                  const r = m.data?.bySymbol.get(s);
                  return (
                    <tr key={s}>
                      <td><a href={assetHref(s)}>{s}</a> <span className="tiny faint">{r?.inst.n}</span></td>
                      <td className="num">{fmtPrice(r?.last)}</td>
                      <td className="num"><Change value={r?.changePct} /></td>
                      <td className="num"><Change value={r?.perf?.["1y"]} /></td>
                      <td style={{ width: 90 }}><Sparkline data={r?.spark ?? []} width={90} height={24} /></td>
                      <td className="right"><button className="btn ghost sm" aria-label={`Retirer ${s}`} onClick={async () => { await saveWatchlist({ ...w, symbols: w.symbols.filter((x) => x !== s) }); refresh(); }}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ padding: 10, gap: 8 }}>
            <select className="field" value={addSym[w.id] ?? ""} onChange={(e) => setAddSym({ ...addSym, [w.id]: e.target.value })} aria-label="Ajouter un actif"><option value="">+ Ajouter un actif</option>{UNIVERSE.filter((i) => !w.symbols.includes(i.s)).map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}</select>
            <button className="btn sm" disabled={!addSym[w.id]} onClick={async () => { await saveWatchlist({ ...w, symbols: [...w.symbols, addSym[w.id]] }); setAddSym({ ...addSym, [w.id]: "" }); refresh(); }}>Ajouter</button>
          </div>
        </Panel>
      ))}
    </div>
  );
}
