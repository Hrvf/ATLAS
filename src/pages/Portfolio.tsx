import { useEffect, useMemo, useState } from "react";
import { LineChartSvg, PALETTE } from "../components/Sparkline";
import { Change, Empty, ErrorBox, Loading, NumField, Panel, Seg, Select, Stat, TextField } from "../components/ui";
import { fmtBig, fmtDate, fmtMoney, fmtNum, fmtPct, todayIso } from "../core/format";
import { toast, useAsync } from "../core/hooks";
import { assetHref } from "../core/router";
import { useSettings } from "../core/settings";
import { instrument, UNIVERSE } from "../data/service";
import { useMarket } from "../data/useMarket";
import { allocationBy, concentration, mwr, stressTest, validateTransaction, type Transaction, type TxType } from "../fin/portfolio";
import { alignByDate, annualizedReturn, annualizedVolatility, beta, calmar, correlation, drawdowns, equityFromReturns, expectedShortfall, historicalVaR, parametricVaR, sharpe, simpleReturns, sortino } from "../fin/stats";
import { csvToTransactions, downloadText, exportAll, transactionsToCsv } from "../storage/backup";
import { uid } from "../storage/db";
import { computeAnalytics, currentValuation, deletePortfolio, deleteTransaction, fxRate, loadPortfolios, loadTransactions, savePortfolio, saveTransaction, type PortfolioAnalytics } from "../modules/portfolioData";

const TYPES: { v: TxType; l: string }[] = [
  { v: "BUY", l: "Achat" },
  { v: "SELL", l: "Vente" },
  { v: "DIVIDEND", l: "Dividende" },
  { v: "FEE", l: "Frais" },
  { v: "DEPOSIT", l: "Dépôt" },
  { v: "WITHDRAWAL", l: "Retrait" },
  { v: "SPLIT", l: "Split / regroupement" },
];

export default function PortfolioPage() {
  const settings = useSettings();
  const m = useMarket();
  const [n, setN] = useState(0);
  const pf = useAsync(loadPortfolios, [n]);
  const [pid, setPid] = useState<string>("");
  const portfolio = pf.data?.find((p) => p.id === pid) ?? pf.data?.[0];
  const txs = useAsync(() => (portfolio ? loadTransactions(portfolio.id) : Promise.resolve([])), [portfolio?.id, n]);
  const [tab, setTab] = useState<"positions" | "transactions" | "performance" | "allocation">("positions");
  const base = portfolio?.baseCurrency ?? settings.baseCurrency;
  const lastPrice = (s: string) => {
    const r = m.data?.bySymbol.get(s);
    return r?.last != null && r.date ? { price: r.last, date: r.date } : null;
  };
  const val = useAsync(() => currentValuation(txs.data ?? [], base, lastPrice), [txs.data, m.data, base]);
  const [ana, setAna] = useState<PortfolioAnalytics | null>(null);
  const [anaErr, setAnaErr] = useState<string>("");
  const [anaLoading, setAnaLoading] = useState(false);
  useEffect(() => setAna(null), [portfolio?.id, n]);
  const refresh = () => setN((x) => x + 1);

  const runAnalytics = async () => {
    if (!txs.data?.length || !portfolio) return;
    setAnaLoading(true);
    setAnaErr("");
    try {
      setAna(await computeAnalytics(txs.data, base, portfolio.benchmark ?? settings.defaultBenchmark));
    } catch (e) {
      setAnaErr((e as Error).message);
    } finally {
      setAnaLoading(false);
    }
  };

  if (pf.loading && !pf.data) return <Loading />;
  if (pf.error) return <ErrorBox error={`Stockage local indisponible (navigation privée ?) : ${pf.error.message}`} />;
  const v = val.data?.v;
  const st = val.data?.st;
  const rowsEnriched = (v?.rows ?? []).map((r) => ({ ...r, inst: instrument(r.symbol), info: m.data?.bySymbol.get(r.symbol)?.info }));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Portefeuille</h1>
          <div className="sub">Données stockées uniquement sur cet appareil (IndexedDB). Jamais publiées.</div>
        </div>
        <div className="row">
          <select className="field" style={{ maxWidth: 220 }} value={portfolio?.id} onChange={(e) => setPid(e.target.value)} aria-label="Portefeuille">
            {pf.data?.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.baseCurrency})</option>)}
          </select>
          <button className="btn sm" onClick={async () => { const name = prompt("Nom du portefeuille :"); if (!name) return; const cur = (prompt("Devise de référence (ISO, ex. EUR, USD) :", "EUR") ?? "EUR").toUpperCase().slice(0, 3); const p = { id: uid(), name: name.slice(0, 60), baseCurrency: /^[A-Z]{3}$/.test(cur) ? cur : "EUR", benchmark: "^GSPC", createdAt: new Date().toISOString() }; await savePortfolio(p); setPid(p.id); refresh(); }}>+ Portefeuille</button>
        </div>
      </div>

      {v && (
        <div className="stat-grid">
          <Stat k="Valeur totale" v={fmtMoney(v.totalBase, base)} />
          <Stat k="Titres" v={fmtMoney(v.investedBase, base)} />
          <Stat k="Liquidités" v={fmtMoney(v.cashBase, base)} />
          <Stat k="Prix de revient" v={fmtMoney(rowsEnriched.reduce((s, r) => s + r.costBase, 0), base)} />
          <Stat k="+/- values latentes" v={fmtMoney(rowsEnriched.reduce((s, r) => s + (r.unrealizedBase ?? 0), 0), base)} className={rowsEnriched.reduce((s, r) => s + (r.unrealizedBase ?? 0), 0) >= 0 ? "up" : "down"} />
          <Stat k="+/- values réalisées" v={fmtMoney(st?.realizedBase, base)} />
          <Stat k="Dividendes nets" v={fmtMoney(st?.dividendsBase, base)} />
          <Stat k="Frais cumulés" v={fmtMoney(st?.feesBase, base)} />
          <Stat k="Var. du jour (titres)" v={<Change value={(() => { let a = 0, b = 0; for (const r of rowsEnriched) { const mr = m.data?.bySymbol.get(r.symbol); if (r.valueBase != null && mr?.changePct != null) { a += r.valueBase; b += r.valueBase / (1 + mr.changePct); } } return b ? a / b - 1 : null; })()} />} />
        </div>
      )}
      {v && v.missingPrices > 0 && <div className="banner warn small">{v.missingPrices} position(s) sans cours ou sans taux de change : exclues de la valeur totale.</div>}
      {st?.errors.map((e) => <div key={e} className="banner err small">{e}</div>)}
      {st && st.implicitDeposits > 0 && <div className="banner small">Achats non couverts par des dépôts enregistrés : {fmtMoney(st.implicitDeposits, base)} considérés comme apports (flux externes) pour le calcul des rendements.</div>}

      <Seg value={tab} onChange={setTab} options={[{ v: "positions", l: "Positions" }, { v: "transactions", l: "Transactions" }, { v: "performance", l: "Performance & risque" }, { v: "allocation", l: "Allocation" }]} />

      {tab === "positions" && (
        <Panel flush title="Positions">
          {rowsEnriched.length ? (
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th className="first">Titre</th><th className="num">Quantité</th><th className="num">Cours</th><th className="num">Valeur ({base})</th><th className="num">PRU</th><th className="num">+/- latente</th><th className="num">Poids</th><th>Cours du</th></tr></thead>
                <tbody>
                  {rowsEnriched.map((r) => (
                    <tr key={r.symbol} className="click" onClick={() => (location.hash = assetHref(r.symbol))}>
                      <td className="first"><div className="mono small accent">{r.symbol}</div><div className="small ellipsis" style={{ maxWidth: 160 }}>{r.inst?.n ?? ""}</div></td>
                      <td className="num">{fmtNum(r.quantity, 4)}</td>
                      <td className="num">{fmtNum(r.price, 2)} <span className="tiny faint">{r.currency}</span></td>
                      <td className="num">{fmtNum(r.valueBase, 2)}</td>
                      <td className="num">{fmtNum(st?.positions.get(r.symbol)?.avgCostLocal, 2)}</td>
                      <td className="num"><span className={r.unrealizedBase != null ? (r.unrealizedBase >= 0 ? "up" : "down") : ""}>{fmtNum(r.unrealizedBase, 2)}</span> <Change value={r.unrealizedPct} digits={1} /></td>
                      <td className="num">{fmtPct(r.weight, 1, false)}</td>
                      <td className="tiny faint">{r.priceDate ? fmtDate(r.priceDate) : "indisponible"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div style={{ padding: 14 }}><Empty>Aucune position. Ajoutez une transaction (onglet Transactions) ou importez un CSV.</Empty></div>}
        </Panel>
      )}

      {tab === "transactions" && portfolio && (
        <>
          <TxForm portfolioId={portfolio.id} base={base} onSaved={refresh} />
          <Panel title={`Historique (${txs.data?.length ?? 0})`} right={
            <div className="row">
              <button className="btn sm" onClick={() => downloadText(`atlas-${portfolio.name}-transactions.csv`, transactionsToCsv(txs.data ?? []), "text/csv")}>Export CSV</button>
              <label className="btn sm">Import CSV<input type="file" accept=".csv,text/csv" hidden onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; const { txs: list, errors } = csvToTransactions(await file.text(), portfolio.id, uid); for (const t of list) { if (validateTransaction(t).length === 0) await saveTransaction(t); } toast(`${list.length} transaction(s) importée(s)${errors.length ? `, ${errors.length} erreur(s)` : ""}`); refresh(); }} /></label>
              <button className="btn sm" onClick={async () => downloadText(`atlas-backup-${todayIso()}.json`, JSON.stringify(await exportAll(), null, 1))}>Sauvegarde JSON</button>
            </div>
          }>
            {txs.data?.length ? (
              <div className="table-wrap">
                <table className="t">
                  <thead><tr><th>Date</th><th>Type</th><th>Titre</th><th className="num">Qté</th><th className="num">Prix</th><th className="num">Montant</th><th className="num">Frais</th><th>Devise</th><th className="num">FX→{base}</th><th /></tr></thead>
                  <tbody>
                    {[...txs.data].sort((a, b) => b.date.localeCompare(a.date)).map((t) => (
                      <tr key={t.id}>
                        <td className="mono small">{t.date}</td>
                        <td>{TYPES.find((x) => x.v === t.type)?.l}</td>
                        <td className="mono">{t.symbol ?? ""}</td>
                        <td className="num">{fmtNum(t.quantity, 4)}</td>
                        <td className="num">{fmtNum(t.price, 2)}</td>
                        <td className="num">{fmtNum(t.amount, 2)}</td>
                        <td className="num">{fmtNum(t.fees ?? 0, 2)}</td>
                        <td>{t.currency}</td>
                        <td className="num">{fmtNum(t.fxToBase, 4)}</td>
                        <td><button className="btn sm ghost danger" onClick={async () => { if (confirm("Supprimer cette transaction ?")) { await deleteTransaction(t.id); refresh(); } }} aria-label="Supprimer">✕</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty>Aucune transaction.</Empty>}
            <div className="tiny faint" style={{ marginTop: 8 }}>Format CSV : id,portfolioId,date,type,symbol,quantity,price,amount,fees,currency,fxToBase,note. Méthode du prix de revient unitaire moyen pondéré (PRU/PMP).</div>
          </Panel>
          <div className="row">
            <button className="btn sm danger" onClick={async () => { if (confirm(`Supprimer le portefeuille « ${portfolio.name} » et toutes ses transactions ?`)) { await deletePortfolio(portfolio.id); setPid(""); refresh(); } }}>Supprimer ce portefeuille</button>
          </div>
        </>
      )}

      {tab === "performance" && (
        <Panel title="Performance & risque" right={<button className="btn sm primary" onClick={runAnalytics} disabled={anaLoading || !txs.data?.length}>{anaLoading ? "Calcul…" : ana ? "Recalculer" : "Calculer"}</button>}>
          {anaErr && <ErrorBox error={anaErr} />}
          {!ana && !anaLoading && <Empty>Le calcul charge l'historique de chaque titre et des devises (BCE) puis reconstitue la valeur quotidienne du portefeuille.</Empty>}
          {ana && <Analytics ana={ana} base={base} rf={settings.riskFree} st={st} total={v?.totalBase ?? 0} rows={rowsEnriched} benchmark={portfolio?.benchmark ?? "^GSPC"} />}
        </Panel>
      )}

      {tab === "allocation" && (
        <div className="grid grid-2">
          {[
            { t: "Par actif", k: (r: (typeof rowsEnriched)[number]) => r.symbol },
            { t: "Par classe d'actifs", k: (r: (typeof rowsEnriched)[number]) => r.inst?.c ?? "autre" },
            { t: "Par secteur", k: (r: (typeof rowsEnriched)[number]) => String(r.info?.sector ?? r.inst?.sec ?? "Inconnu") },
            { t: "Par pays", k: (r: (typeof rowsEnriched)[number]) => r.inst?.co ?? "Inconnu" },
            { t: "Par devise (exposition)", k: (r: (typeof rowsEnriched)[number]) => (r.currency === "GBp" ? "GBP" : r.currency) },
          ].map((g) => {
            const a = allocationBy(rowsEnriched, g.k);
            return (
              <Panel key={g.t} title={g.t}>
                {a.length ? a.map((x, i) => (
                  <div key={x.key} className="col" style={{ gap: 2, marginBottom: 6 }}>
                    <div className="row between small"><span>{x.key}</span><span className="num">{fmtPct(x.weight, 1, false)} · {fmtBig(x.value)}</span></div>
                    <div style={{ height: 6, background: "var(--surface-3)", borderRadius: 3 }}><div style={{ width: `${x.weight * 100}%`, height: "100%", background: PALETTE[i % PALETTE.length], borderRadius: 3 }} /></div>
                  </div>
                )) : <Empty>—</Empty>}
              </Panel>
            );
          })}
          <Panel title="Concentration">
            {(() => {
              const c = concentration(rowsEnriched.map((r) => r.valueBase ?? 0));
              return <div className="stat-grid"><Stat k="Indice HHI" v={fmtNum(c.hhi, 3)} hint="Σ poids² — 1 = une seule ligne" /><Stat k="Nb effectif de lignes" v={fmtNum(c.effectiveN, 1)} /><Stat k="Première ligne" v={fmtPct(c.top, 1, false)} /></div>;
            })()}
          </Panel>
        </div>
      )}
    </div>
  );
}

function TxForm({ portfolioId, base, onSaved }: { portfolioId: string; base: string; onSaved: () => void }) {
  const [t, setT] = useState<Partial<Transaction>>({ type: "BUY", date: todayIso(), currency: base, fxToBase: 1, fees: 0 });
  const [errs, setErrs] = useState<string[]>([]);
  const upd = (p: Partial<Transaction>) => setT((x) => ({ ...x, ...p }));
  const needsSymbol = ["BUY", "SELL", "DIVIDEND", "SPLIT"].includes(t.type as string);
  const needsQty = ["BUY", "SELL", "SPLIT"].includes(t.type as string);
  const needsAmount = ["DIVIDEND", "FEE", "DEPOSIT", "WITHDRAWAL"].includes(t.type as string);
  return (
    <Panel title="Nouvelle transaction">
      <div className="form-grid">
        <Select label="Type" value={t.type as TxType} onChange={(v) => upd({ type: v })} options={TYPES} />
        <TextField label="Date" type="date" value={t.date ?? ""} onChange={(v) => upd({ date: v })} />
        {needsSymbol && (
          <label className="lbl"><span>Symbole</span>
            <input className="field" list="atlas-symbols" value={t.symbol ?? ""} onChange={(e) => { const s = e.target.value.toUpperCase(); const inst = instrument(s); upd({ symbol: s, currency: inst?.cur ?? t.currency }); }} autoCapitalize="characters" />
            <datalist id="atlas-symbols">{UNIVERSE.map((i) => <option key={i.s} value={i.s}>{i.n}</option>)}</datalist>
          </label>
        )}
        {needsQty && <NumField label={t.type === "SPLIT" ? "Ratio (ex. 4 pour 4:1)" : "Quantité"} value={t.quantity ?? NaN} onChange={(v) => upd({ quantity: v })} />}
        {(t.type === "BUY" || t.type === "SELL") && <NumField label="Prix unitaire" value={t.price ?? NaN} onChange={(v) => upd({ price: v })} />}
        {needsAmount && <NumField label="Montant" value={t.amount ?? NaN} onChange={(v) => upd({ amount: v })} />}
        {t.type !== "SPLIT" && <NumField label="Frais / retenue" value={t.fees ?? 0} onChange={(v) => upd({ fees: v })} />}
        <TextField label="Devise (ISO)" value={t.currency ?? ""} onChange={(v) => upd({ currency: v.slice(0, 3) })} />
        <label className="lbl"><span>1 {t.currency} = x {base}</span>
          <div className="row" style={{ flexWrap: "nowrap", gap: 4 }}>
            <input className="field num" inputMode="decimal" value={Number.isFinite(t.fxToBase) ? t.fxToBase : ""} onChange={(e) => upd({ fxToBase: Number(e.target.value) })} />
            <button className="btn sm" onClick={async () => { try { upd({ fxToBase: await fxRate(t.currency ?? base, base, t.date) }); } catch (e) { toast((e as Error).message); } }} title="Taux de référence BCE à la date">BCE</button>
          </div>
        </label>
        <TextField label="Note" value={t.note ?? ""} onChange={(v) => upd({ note: v.slice(0, 200) })} />
      </div>
      {errs.length > 0 && <ErrorBox error={errs.join(" ")} />}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={async () => {
          const tx = { ...t, currency: (t.currency === "GBP" || t.currency === "GBp" ? t.currency : (t.currency ?? "").toUpperCase()) } as Transaction;
          const e = validateTransaction(tx);
          setErrs(e);
          if (e.length) return;
          await saveTransaction({ ...tx, id: uid(), portfolioId, symbol: needsSymbol ? tx.symbol : undefined });
          toast("Transaction enregistrée");
          setT({ type: t.type, date: t.date, currency: t.currency, fxToBase: t.fxToBase, fees: 0 });
          onSaved();
        }}>Enregistrer</button>
        <span className="tiny faint">Pour les titres de Londres cotés en pence, utilisez la devise « GBp ».</span>
      </div>
    </Panel>
  );
}

function Analytics({ ana, base, rf, st, total, rows, benchmark }: { ana: PortfolioAnalytics; base: string; rf: number; st: ReturnType<typeof import("../fin/portfolio").replay> | undefined; total: number; rows: { symbol: string; valueBase: number | null; info?: Record<string, unknown> }[]; benchmark: string }) {
  const r = ana.returns.map((x) => x.r);
  const metrics = useMemo(() => {
    if (r.length < 20) return null;
    const eq = equityFromReturns(r);
    const al = alignByDate(ana.returns.map((x) => ({ time: x.date, value: x.r })), ana.benchmarkReturns.map((x) => ({ time: x.date, value: x.r })));
    return {
      twr: eq[eq.length - 1] - 1,
      ann: annualizedReturn(r),
      vol: annualizedVolatility(r),
      sharpe: sharpe(r, rf),
      sortino: sortino(r, rf),
      calmar: calmar(r),
      mdd: drawdowns(eq).maxDrawdown,
      beta: beta(al.a, al.b),
      corr: correlation(al.a, al.b),
      var95: historicalVaR(r, 0.95),
      var99: historicalVaR(r, 0.99),
      pvar: parametricVaR(r, 0.95),
      es: expectedShortfall(r, 0.95),
      benchTotal: ana.benchmark.length > 1 ? ana.benchmark[ana.benchmark.length - 1].value / ana.benchmark[0].value - 1 : null,
    };
  }, [ana, rf]); // eslint-disable-line react-hooks/exhaustive-deps
  const mw = st && ana.nav.length ? mwr(st, total, ana.nav[ana.nav.length - 1].date) : NaN;
  const twrCurve = (() => {
    const pts = [{ t: ana.nav[0]?.date ?? "", v: 0 }];
    let acc = 1;
    for (const x of ana.returns) {
      acc *= 1 + x.r;
      pts.push({ t: x.date, v: (acc - 1) * 100 });
    }
    return pts;
  })();
  const b0 = ana.benchmark[0]?.value;
  const benchCurve = ana.benchmark.map((p) => ({ t: p.date, v: (p.value / b0 - 1) * 100 }));
  const syms = [...ana.histories.keys()].slice(0, 8);
  const corrM = syms.map((a) => syms.map((b) => {
    const ha = ana.histories.get(a) ?? [];
    const hb = ana.histories.get(b) ?? [];
    const al = alignByDate(ha.slice(-253).map((x) => ({ time: x.time, value: x.close })), hb.slice(-253).map((x) => ({ time: x.time, value: x.close })));
    return al.a.length > 30 ? correlation(simpleReturns(al.a), simpleReturns(al.b)) : NaN;
  }));
  const betas = rows.map((x) => ({ ...x, beta: typeof x.info?.beta === "number" ? (x.info.beta as number) : null }));
  return (
    <div className="col">
      {ana.missing.length > 0 && <div className="banner warn small">Données manquantes : {ana.missing.join(", ")} — les jours sans cours complet sont exclus.</div>}
      {!metrics ? <Empty>Historique trop court (moins de 20 jours valorisés).</Empty> : (
        <>
          <div className="stat-grid">
            <Stat k="Rendement pondéré temps (TWR)" v={<Change value={metrics.twr} />} />
            <Stat k="TWR annualisé" v={<Change value={metrics.ann} />} />
            <Stat k="Rendement pondéré flux (XIRR)" v={<Change value={mw} />} hint="Rendement annualisé vécu par l'investisseur" />
            <Stat k={`Benchmark (${benchmark})`} v={<Change value={metrics.benchTotal} />} />
            <Stat k="Volatilité annualisée" v={fmtPct(metrics.vol, 1, false)} />
            <Stat k="Sharpe" v={fmtNum(metrics.sharpe, 2)} hint={`Taux sans risque ${fmtPct(rf, 1, false)} (Réglages)`} />
            <Stat k="Sortino" v={fmtNum(metrics.sortino, 2)} />
            <Stat k="Calmar" v={fmtNum(metrics.calmar, 2)} />
            <Stat k="Perte maximale" v={fmtPct(metrics.mdd, 1)} className="down" />
            <Stat k="Bêta vs benchmark" v={fmtNum(metrics.beta, 2)} />
            <Stat k="Corrélation benchmark" v={fmtNum(metrics.corr, 2)} />
            <Stat k="VaR 95 % 1 j (hist.)" v={`${fmtPct(metrics.var95, 2, false)} · ${fmtMoney(metrics.var95 * total, base, 0)}`} />
            <Stat k="VaR 99 % 1 j (hist.)" v={fmtPct(metrics.var99, 2, false)} />
            <Stat k="VaR 95 % paramétrique" v={fmtPct(metrics.pvar, 2, false)} />
            <Stat k="Expected Shortfall 95 %" v={fmtPct(metrics.es, 2, false)} />
          </div>
          <div>
            <LineChartSvg series={[{ name: "Portefeuille (TWR)", color: PALETTE[0], points: twrCurve }, { name: benchmark, color: PALETTE[1], points: benchCurve, dashed: true }]} yFormat={(x) => `${x.toFixed(0)}%`} />
            <div className="legend"><span style={{ color: PALETTE[0] }}>■ Portefeuille (TWR, %)</span><span style={{ color: PALETTE[1] }}>■ {benchmark} (prix, %)</span></div>
          </div>
          <h3>Stress tests (approche bêta, choc instantané)</h3>
          <div className="table-wrap"><table className="t">
            <thead><tr><th>Scénario</th><th className="num">Impact estimé ({base})</th><th className="num">% portefeuille</th></tr></thead>
            <tbody>
              {[{ l: "Krach actions −20 %", s: -0.2 }, { l: "Correction −10 %", s: -0.1 }, { l: "Scénario 2008 (−37 % S&P 500 sur l'année)", s: -0.37 }, { l: "Covid mars 2020 (−34 % pic à creux)", s: -0.34 }, { l: "Rebond +10 %", s: 0.1 }].map((x) => {
                const imp = stressTest(betas, x.s);
                return <tr key={x.l}><td>{x.l}</td><td className="num">{fmtNum(imp, 0)}</td><td className="num"><Change value={total ? imp / total : null} /></td></tr>;
              })}
            </tbody>
          </table></div>
          <div className="tiny faint">Bêta des titres : Yahoo (1 par défaut si indisponible). Les liquidités ne sont pas choquées. Approximation linéaire au premier ordre.</div>
          {syms.length > 1 && (
            <>
              <h3>Corrélations (rendements quotidiens, 1 an)</h3>
              <div className="table-wrap">
                <table className="t">
                  <thead><tr><th />{syms.map((s) => <th key={s} className="num">{s}</th>)}</tr></thead>
                  <tbody>{syms.map((a, i) => <tr key={a}><td className="mono">{a}</td>{corrM[i].map((c, j) => <td key={j} className="num" style={{ background: Number.isFinite(c) ? `rgba(${c > 0 ? "255,158,50" : "124,183,255"},${Math.abs(c) * 0.35})` : undefined }}>{fmtNum(c, 2)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
