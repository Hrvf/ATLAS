import { useEffect, useState } from "react";
import { Change, Empty, ErrorBox, Loading, NumField, Panel, Select, Stat, TextField } from "../components/ui";
import { fmtDate, fmtMoney, fmtNum, fmtPct } from "../core/format";
import { toast } from "../core/hooks";
import { getHistory, instrument, UNIVERSE } from "../data/service";
import type { Bar } from "../fin/indicators";
import { accountValue, newAccount, processOrders, type OrderType, type PaperAccount, type PaperOrder, type Side } from "../fin/paper";
import { getAll, put, remove, uid } from "../storage/db";

export default function Paper() {
  const [accounts, setAccounts] = useState<PaperAccount[] | null>(null);
  const [id, setId] = useState("");
  const [hist, setHist] = useState<Map<string, Bar[]>>(new Map());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const acc = accounts?.find((a) => a.id === id) ?? accounts?.[0];

  const reload = async () => {
    try {
      let list = await getAll<PaperAccount>("paper");
      if (!list.length) {
        const a = newAccount(uid(), "Compte simulé", 100000, "USD");
        await put("paper", a);
        list = [a];
      }
      setAccounts(list);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  useEffect(() => void reload(), []);

  /** Load histories for symbols involved and match pending orders. */
  const sync = async (a: PaperAccount) => {
    setBusy(true);
    const syms = [...new Set([...a.orders.map((o) => o.symbol), ...Object.keys(a.positions)])];
    const m = new Map(hist);
    await Promise.all(syms.filter((s) => !m.has(s)).map(async (s) => { try { m.set(s, (await getHistory(s)).bars); } catch { /* unavailable */ } }));
    setHist(m);
    const next = processOrders(a, (s) => m.get(s));
    if (JSON.stringify(next.orders) !== JSON.stringify(a.orders)) {
      await put("paper", next);
      const filled = next.orders.filter((o, i) => o.status !== a.orders[i].status);
      if (filled.length) toast(`${filled.length} ordre(s) mis à jour`);
      setAccounts((list) => list?.map((x) => (x.id === next.id ? next : x)) ?? null);
    }
    setBusy(false);
  };
  useEffect(() => {
    if (acc) void sync(acc);
  }, [acc?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <ErrorBox error={err} />;
  if (!accounts || !acc) return <Loading />;
  const last = (s: string) => {
    const b = hist.get(s);
    return b?.length ? b[b.length - 1].close : null;
  };
  const val = accountValue(acc, last);
  const sells = acc.orders.filter((o) => o.status === "FILLED" && o.side === "SELL" && o.fill?.realized != null);
  const wins = sells.filter((o) => (o.fill?.realized ?? 0) > 0).length;
  const save = async (a: PaperAccount) => {
    await put("paper", a);
    setAccounts((list) => list?.map((x) => (x.id === a.id ? a : x)) ?? null);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Paper trading</h1>
          <div className="sub">Simulation sans argent réel. Aucun ordre n'est jamais transmis à un courtier. Exécution simulée sur les cours quotidiens disponibles à la séance suivante.</div>
        </div>
        <div className="row">
          <select className="field" style={{ maxWidth: 200 }} value={acc.id} onChange={(e) => setId(e.target.value)} aria-label="Compte">
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <button className="btn sm" onClick={async () => { const name = prompt("Nom du compte simulé :"); const cap = Number(prompt("Capital virtuel :", "100000")); if (!name || !(cap > 0)) return; const a = newAccount(uid(), name.slice(0, 50), cap, "USD"); await put("paper", a); await reload(); setId(a.id); }}>+ Compte</button>
          <button className="btn sm" onClick={() => sync(acc)} disabled={busy}>{busy ? "Synchro…" : "Exécuter les ordres"}</button>
        </div>
      </div>
      <div className="stat-grid">
        <Stat k="Valeur du compte" v={fmtMoney(val.total, acc.currency)} />
        <Stat k="Liquidités" v={fmtMoney(acc.cash, acc.currency)} />
        <Stat k="Positions" v={fmtMoney(val.invested, acc.currency)} />
        <Stat k="P&L total" v={<Change value={val.pnlPct} />} />
        <Stat k="P&L réalisé" v={fmtMoney(acc.realized, acc.currency)} />
        <Stat k="Ordres exécutés" v={acc.orders.filter((o) => o.status === "FILLED").length} />
        <Stat k="Taux de réussite (ventes)" v={sells.length ? fmtPct(wins / sells.length, 0, false) : "—"} />
        <Stat k="Frais payés" v={fmtMoney(acc.orders.reduce((s, o) => s + (o.fill?.fee ?? 0), 0), acc.currency)} />
      </div>
      {val.missing > 0 && <div className="banner warn small">{val.missing} position(s) sans cours disponible : non valorisées.</div>}
      <div className="banner small">Simplification : compte en {acc.currency}, sans conversion de devises — les titres non-USD sont comptés en devise locale. Frais {acc.feeBps} pb, slippage {acc.slippageBps} pb, frais minimum {acc.minFee}.</div>

      <div className="grid grid-2">
        <OrderForm acc={acc} onSubmit={async (o) => { await save({ ...acc, orders: [...acc.orders, o] }); toast("Ordre simulé enregistré"); }} />
        <Panel title="Paramètres du compte">
          <div className="form-grid">
            <NumField label="Frais (points de base)" value={acc.feeBps} onChange={(v) => save({ ...acc, feeBps: Math.max(0, v) })} />
            <NumField label="Frais minimum" value={acc.minFee} onChange={(v) => save({ ...acc, minFee: Math.max(0, v) })} />
            <NumField label="Slippage (pb)" value={acc.slippageBps} onChange={(v) => save({ ...acc, slippageBps: Math.max(0, v) })} />
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn sm danger" onClick={async () => { if (confirm("Réinitialiser ce compte (positions, ordres, journal) ?")) await save(newAccount(acc.id, acc.name, acc.initialCash, acc.currency, acc.feeBps, acc.slippageBps, acc.minFee)); }}>Réinitialiser</button>
            <button className="btn sm danger" onClick={async () => { if (accounts.length > 1 && confirm("Supprimer ce compte ?")) { await remove("paper", acc.id); setId(""); await reload(); } }}>Supprimer</button>
          </div>
        </Panel>
      </div>

      <Panel title="Positions">
        {Object.keys(acc.positions).length ? (
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Titre</th><th className="num">Quantité</th><th className="num">PRU</th><th className="num">Dernier</th><th className="num">+/-</th></tr></thead>
            <tbody>
              {Object.entries(acc.positions).map(([s, p]) => {
                const l = last(s);
                return <tr key={s}><td className="mono">{s}</td><td className="num">{fmtNum(p.quantity, 4)}</td><td className="num">{fmtNum(p.avgPrice, 2)}</td><td className="num">{fmtNum(l, 2)}</td><td className="num"><Change value={l != null ? l / p.avgPrice - 1 : null} /></td></tr>;
              })}
            </tbody>
          </table></div>
        ) : <Empty>Aucune position simulée.</Empty>}
      </Panel>

      <Panel title="Ordres">
        {acc.orders.length ? (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Créé (données du)</th><th>Titre</th><th>Sens</th><th>Type</th><th className="num">Qté</th><th className="num">Limite/Déclench.</th><th>Statut</th><th>Exécution</th><th /></tr></thead>
              <tbody>
                {[...acc.orders].reverse().map((o) => (
                  <tr key={o.id}>
                    <td className="mono small">{o.createdAt}</td>
                    <td className="mono">{o.symbol}</td>
                    <td className={o.side === "BUY" ? "up" : "down"}>{o.side === "BUY" ? "Achat" : "Vente"}</td>
                    <td>{{ MARKET: "Marché", LIMIT: "Limite", STOP: "Stop", TAKE_PROFIT: "Take-profit" }[o.type]}</td>
                    <td className="num">{fmtNum(o.quantity, 4)}</td>
                    <td className="num">{fmtNum(o.limitPrice ?? o.triggerPrice, 2)}</td>
                    <td>{{ PENDING: "En attente", FILLED: "Exécuté", CANCELLED: "Annulé", REJECTED: "Rejeté" }[o.status]}{o.reason ? <span className="tiny faint"> — {o.reason}</span> : null}</td>
                    <td className="small">{o.fill ? `${fmtDate(o.fill.date)} @ ${fmtNum(o.fill.price, 2)}${o.fill.realized != null ? ` (${o.fill.realized >= 0 ? "+" : ""}${fmtNum(o.fill.realized, 2)})` : ""}` : "—"}</td>
                    <td>{o.status === "PENDING" && <button className="btn sm ghost" onClick={() => save({ ...acc, orders: acc.orders.map((x) => (x.id === o.id ? { ...x, status: "CANCELLED" } : x)) })}>Annuler</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Aucun ordre.</Empty>}
      </Panel>

      <Journal acc={acc} onSave={save} />
    </div>
  );
}

function OrderForm({ acc, onSubmit }: { acc: PaperAccount; onSubmit: (o: PaperOrder) => void }) {
  const [o, setO] = useState<{ symbol: string; side: Side; type: OrderType; quantity: number; price: number }>({ symbol: "AAPL", side: "BUY", type: "MARKET", quantity: 10, price: NaN });
  const [ref, setRef] = useState<{ date: string; close: number } | null>(null);
  const [e, setE] = useState("");
  useEffect(() => {
    setRef(null);
    if (!instrument(o.symbol)) return;
    getHistory(o.symbol).then((h) => { const b = h.bars[h.bars.length - 1]; setRef(b ? { date: b.time, close: b.close } : null); }).catch(() => setRef(null));
  }, [o.symbol]);
  return (
    <Panel title="Passer un ordre simulé">
      <div className="form-grid">
        <label className="lbl"><span>Titre</span><input className="field" list="paper-syms" value={o.symbol} onChange={(ev) => setO({ ...o, symbol: ev.target.value.toUpperCase() })} /><datalist id="paper-syms">{UNIVERSE.map((i) => <option key={i.s} value={i.s}>{i.n}</option>)}</datalist></label>
        <Select label="Sens" value={o.side} onChange={(v) => setO({ ...o, side: v })} options={[{ v: "BUY", l: "Achat" }, { v: "SELL", l: "Vente" }]} />
        <Select label="Type" value={o.type} onChange={(v) => setO({ ...o, type: v })} options={[{ v: "MARKET", l: "Au marché" }, { v: "LIMIT", l: "Limite" }, { v: "STOP", l: "Stop-loss" }, { v: "TAKE_PROFIT", l: "Take-profit" }]} />
        <NumField label="Quantité" value={o.quantity} onChange={(v) => setO({ ...o, quantity: v })} />
        {o.type !== "MARKET" && <NumField label={o.type === "LIMIT" ? "Prix limite" : "Prix de déclenchement"} value={o.price} onChange={(v) => setO({ ...o, price: v })} />}
        <TextField label="Dernier cours connu" value={ref ? `${fmtNum(ref.close, 2)} (${ref.date})` : "indisponible"} onChange={() => undefined} />
      </div>
      {e && <ErrorBox error={e} />}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" disabled={!ref} onClick={() => {
          if (!(o.quantity > 0)) return setE("Quantité invalide.");
          if (o.type !== "MARKET" && !(o.price > 0)) return setE("Prix invalide.");
          if (!ref) return setE("Aucun cours disponible pour ce titre.");
          setE("");
          onSubmit({ id: uid(), symbol: o.symbol, side: o.side, type: o.type, quantity: o.quantity, limitPrice: o.type === "LIMIT" ? o.price : undefined, triggerPrice: o.type === "STOP" || o.type === "TAKE_PROFIT" ? o.price : undefined, createdAt: ref.date, status: "PENDING" });
        }}>Valider (simulation)</button>
        <span className="tiny faint">L'ordre sera rapproché des cours postérieurs au {ref?.date ?? "—"} (compte {acc.currency}).</span>
      </div>
    </Panel>
  );
}

function Journal({ acc, onSave }: { acc: PaperAccount; onSave: (a: PaperAccount) => void }) {
  const [text, setText] = useState("");
  return (
    <Panel title="Journal de trading">
      <textarea className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="Thèse, signaux, émotions, leçons…" style={{ fontFamily: "var(--font)" }} />
      <div className="row" style={{ margin: "8px 0" }}><button className="btn sm" disabled={!text.trim()} onClick={() => { onSave({ ...acc, journal: [{ date: new Date().toISOString(), text: text.slice(0, 4000) }, ...acc.journal] }); setText(""); }}>Ajouter</button></div>
      {acc.journal.map((j, i) => <div key={i} style={{ borderTop: "1px solid var(--border)", padding: "8px 0" }}><div className="tiny faint">{fmtDate(j.date, true)}</div><div className="small" style={{ whiteSpace: "pre-wrap" }}>{j.text}</div></div>)}
    </Panel>
  );
}
