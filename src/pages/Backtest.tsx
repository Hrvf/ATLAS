import { useState } from "react";
import { LineChartSvg, PALETTE } from "../components/Sparkline";
import { Change, Empty, ErrorBox, NumField, Panel, PctField, Select, Stat } from "../components/ui";
import { fmtMoney, fmtNum, fmtPct } from "../core/format";
import { useRoute } from "../core/router";
import { getHistory, UNIVERSE } from "../data/service";
import type { BacktestResult, MonteCarloResult, StrategyId, StrategyParams } from "../fin/backtest";
import { compute } from "../workers/client";
import { downloadText } from "../storage/backup";

const STRATS: { v: StrategyId; l: string; d: string }[] = [
  { v: "buyhold", l: "Buy & Hold", d: "Achat à l'ouverture suivant la première clôture, conservation." },
  { v: "smaCross", l: "Croisement de moyennes", d: "Investi quand la moyenne courte > moyenne longue." },
  { v: "rsi", l: "RSI (retour à la moyenne)", d: "Achat quand RSI < seuil bas, vente quand RSI > seuil haut." },
  { v: "macd", l: "MACD", d: "Investi quand l'histogramme MACD est positif." },
  { v: "momentum", l: "Momentum (time-series)", d: "Investi quand le cours > cours d'il y a N séances." },
  { v: "dca", l: "Dollar Cost Averaging", d: "Apport mensuel investi à l'ouverture suivante." },
  { v: "rebalance", l: "Rééquilibrage multi-actifs", d: "Allocation cible (équipondérée par défaut) rééquilibrée périodiquement." },
];

export default function Backtest() {
  const route = useRoute();
  const [symbols, setSymbols] = useState<string[]>([route.query.get("s") ?? "^GSPC"]);
  const [strategy, setStrategy] = useState<StrategyId>("smaCross");
  const [p, setP] = useState<StrategyParams>({ fast: 50, slow: 200, rsiPeriod: 14, rsiLow: 30, rsiHigh: 70, lookback: 126, dcaAmount: 500, rebalanceEvery: "Q" });
  const [capital, setCapital] = useState(10000);
  const [feeBps, setFee] = useState(10);
  const [slip, setSlip] = useState(5);
  const [start, setStart] = useState("2016-01-01");
  const [res, setRes] = useState<BacktestResult | null>(null);
  const [mc, setMc] = useState<MonteCarloResult | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [rf, setRf] = useState(0.02);

  const run = async () => {
    setBusy(true);
    setErr("");
    setRes(null);
    setMc(null);
    try {
      const hs = await Promise.all(symbols.map(async (s) => ({ symbol: s, bars: (await getHistory(s)).bars.filter((b) => b.time >= start) })));
      const cfg = { strategy, params: p, initialCapital: capital, feeBps, slippageBps: slip, riskFreeAnnual: rf };
      const r = strategy === "rebalance" ? await compute<BacktestResult>({ kind: "rebalance", series: hs, cfg }) : await compute<BacktestResult>({ kind: "single", symbol: hs[0].symbol, bars: hs[0].bars, cfg });
      setRes(r);
      const rets = r.equity.slice(1).map((v, i) => v / r.equity[i] - 1).filter((x, i) => r.contributions[i + 1] === r.contributions[i] && Number.isFinite(x));
      if (rets.length > 100) setMc(await compute<MonteCarloResult>({ kind: "montecarlo", returns: rets, horizon: 252, sims: 2000, start: r.equity[r.equity.length - 1] }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const multi = strategy === "rebalance";
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Backtesting & analyse quantitative</h1>
          <div className="sub">Données quotidiennes ajustées. Signal à la clôture, exécution à l'ouverture suivante (pas de look-ahead). Frais et slippage inclus. Performances passées ≠ performances futures.</div>
        </div>
      </div>
      <div className="grid grid-2">
        <Panel title="Configuration">
          <div className="form-grid">
            <Select label="Stratégie" value={strategy} onChange={(v) => { setStrategy(v); if (v === "rebalance" && symbols.length < 2) setSymbols(["SPY", "AGG", "GLD"]); }} options={STRATS.map((s) => ({ v: s.v, l: s.l }))} />
            {!multi && (
              <label className="lbl"><span>Actif</span>
                <select className="field" value={symbols[0]} onChange={(e) => setSymbols([e.target.value])}>{UNIVERSE.map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}</select>
              </label>
            )}
            <label className="lbl"><span>Début</span><input className="field" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <NumField label="Capital initial" value={capital} onChange={setCapital} />
            <NumField label="Frais (pb / ordre)" value={feeBps} onChange={setFee} />
            <NumField label="Slippage (pb)" value={slip} onChange={setSlip} />
            <PctField label="Taux sans risque (Sharpe)" value={rf} onChange={setRf} />
            {strategy === "smaCross" && (<><NumField label="Moyenne courte" value={p.fast as number} onChange={(v) => setP({ ...p, fast: Math.max(2, Math.round(v)) })} /><NumField label="Moyenne longue" value={p.slow as number} onChange={(v) => setP({ ...p, slow: Math.max(3, Math.round(v)) })} /><label className="check small"><input type="checkbox" checked={!!p.useEma} onChange={(e) => setP({ ...p, useEma: e.target.checked })} /> EMA</label></>)}
            {strategy === "rsi" && (<><NumField label="Période RSI" value={p.rsiPeriod as number} onChange={(v) => setP({ ...p, rsiPeriod: Math.max(2, Math.round(v)) })} /><NumField label="Seuil bas" value={p.rsiLow as number} onChange={(v) => setP({ ...p, rsiLow: v })} /><NumField label="Seuil haut" value={p.rsiHigh as number} onChange={(v) => setP({ ...p, rsiHigh: v })} /></>)}
            {strategy === "momentum" && <NumField label="Lookback (séances)" value={p.lookback as number} onChange={(v) => setP({ ...p, lookback: Math.max(5, Math.round(v)) })} />}
            {strategy === "dca" && <NumField label="Apport mensuel" value={p.dcaAmount as number} onChange={(v) => setP({ ...p, dcaAmount: Math.max(0, v) })} />}
            {multi && <Select label="Rééquilibrage" value={p.rebalanceEvery as "M"} onChange={(v) => setP({ ...p, rebalanceEvery: v })} options={[{ v: "M", l: "Mensuel" }, { v: "Q", l: "Trimestriel" }, { v: "Y", l: "Annuel" }]} />}
          </div>
          {multi && (
            <div className="col" style={{ marginTop: 10 }}>
              <span className="small muted">Actifs (équipondérés) :</span>
              <div className="row">{symbols.map((s) => <button key={s} className="chip on" onClick={() => symbols.length > 1 && setSymbols(symbols.filter((x) => x !== s))}>{s} ✕</button>)}</div>
              <select className="field" value="" onChange={(e) => e.target.value && !symbols.includes(e.target.value) && setSymbols([...symbols, e.target.value])} aria-label="Ajouter"><option value="">+ Ajouter un actif</option>{UNIVERSE.map((i) => <option key={i.s} value={i.s}>{i.s} — {i.n}</option>)}</select>
            </div>
          )}
          <p className="small muted">{STRATS.find((s) => s.v === strategy)?.d}</p>
          <button className="btn primary" onClick={run} disabled={busy}>{busy ? "Calcul en cours…" : "Lancer le backtest"}</button>
        </Panel>
        <Panel title="Biais & limites">
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            <li><b>Biais de survie</b> : l'univers ATLAS contient les entreprises existant aujourd'hui ; les sociétés disparues/radiées ne sont pas testées. Les résultats sur actions individuelles sont donc optimistes.</li>
            <li><b>Look-ahead</b> : évité (décision à la clôture t, exécution à l'ouverture t+1). Les indicateurs n'utilisent que des données ≤ t.</li>
            <li><b>Cours ajustés</b> : dividendes réinvestis via l'ajustement Yahoo ; fiscalité non modélisée.</li>
            <li><b>Sur-optimisation</b> : tester de nombreux paramètres sur la même période produit des résultats trop beaux. Gardez une période hors échantillon (changez la date de début).</li>
            <li>Indices non investissables directement : utilisez de préférence un ETF (SPY, QQQ, CW8.PA…).</li>
          </ul>
        </Panel>
      </div>
      {err && <ErrorBox error={err} />}
      {res && (
        <>
          <Panel title="Résultats" right={<button className="btn sm" onClick={() => downloadText("atlas-backtest.json", JSON.stringify({ config: { strategy, p, symbols, start, capital, feeBps, slip }, metrics: res.metrics, trades: res.trades }, null, 1))}>Export JSON</button>}>
            <div className="stat-grid">
              <Stat k="Rendement total (TWR)" v={<Change value={res.metrics.totalReturn} />} />
              <Stat k="Rendement annualisé" v={<Change value={res.metrics.annualizedReturn} />} />
              <Stat k="Référence (buy & hold)" v={<Change value={res.metrics.benchmarkTotalReturn} />} />
              <Stat k="Volatilité" v={fmtPct(res.metrics.volatility, 1, false)} />
              <Stat k="Perte maximale" v={fmtPct(res.metrics.maxDrawdown, 1)} className="down" />
              <Stat k="Sharpe" v={fmtNum(res.metrics.sharpe, 2)} />
              <Stat k="Transactions" v={res.metrics.trades} />
              <Stat k="Taux de réussite" v={res.metrics.winRate != null ? fmtPct(res.metrics.winRate, 0, false) : "—"} />
              <Stat k="Frais totaux" v={fmtMoney(res.metrics.fees, "USD")} />
              <Stat k="Exposition" v={fmtPct(res.metrics.exposure, 0, false)} />
              <Stat k="Capital final" v={fmtNum(res.equity[res.equity.length - 1], 0)} />
              <Stat k="Période" v={<span className="small">{res.dates[0]} → {res.dates[res.dates.length - 1]}</span>} />
            </div>
            {res.warnings.map((w) => <div key={w} className="tiny faint" style={{ marginTop: 6 }}>{w}</div>)}
            <div style={{ marginTop: 10 }}>
              <LineChartSvg series={[{ name: "Stratégie", color: PALETTE[0], points: res.dates.map((d, i) => ({ t: d, v: res.equity[i] })) }, { name: "Référence", color: PALETTE[1], dashed: true, points: res.dates.map((d, i) => ({ t: d, v: res.benchmark[i] })) }, ...(strategy === "dca" ? [{ name: "Apports", color: PALETTE[7], dashed: true, points: res.dates.map((d, i) => ({ t: d, v: res.contributions[i] })) }] : [])]} yFormat={(v) => fmtNum(v, 0)} height={260} />
              <div className="legend"><span style={{ color: PALETTE[0] }}>■ Stratégie</span><span style={{ color: PALETTE[1] }}>■ Référence</span>{strategy === "dca" && <span style={{ color: PALETTE[7] }}>■ Apports cumulés</span>}</div>
            </div>
          </Panel>
          {mc && (
            <Panel title="Simulation Monte-Carlo (bootstrap par blocs des rendements de la stratégie, 1 an, 2 000 trajectoires)">
              <LineChartSvg series={mc.percentiles.map((x, i) => ({ name: `P${x.p * 100}`, color: [PALETTE[4], PALETTE[5], PALETTE[0], PALETTE[5], PALETTE[2]][i], dashed: x.p !== 0.5, points: x.path.map((v, t) => ({ t: String(t).padStart(3, "0"), v })) }))} yFormat={(v) => fmtNum(v, 0)} />
              <div className="stat-grid" style={{ marginTop: 8 }}>
                {mc.percentiles.map((x) => <Stat key={x.p} k={`Percentile ${x.p * 100}`} v={fmtNum(x.path[x.path.length - 1], 0)} />)}
                <Stat k="Probabilité de perte à 1 an" v={fmtPct(mc.probLoss, 0, false)} />
              </div>
              <div className="tiny faint" style={{ marginTop: 6 }}>Hypothèse : le futur ressemble au passé échantillonné. Ne capture pas les ruptures de régime.</div>
            </Panel>
          )}
          <Panel title={`Transactions (${res.trades.length})`}>
            {res.trades.length ? (
              <div className="table-wrap" style={{ maxHeight: 360, overflowY: "auto" }}>
                <table className="t"><thead><tr><th>Date</th><th>Actif</th><th>Sens</th><th className="num">Quantité</th><th className="num">Prix</th><th className="num">Frais</th></tr></thead>
                  <tbody>{res.trades.slice(-300).reverse().map((t, i) => <tr key={i}><td className="mono small">{t.date}</td><td className="mono">{t.symbol}</td><td className={t.side === "BUY" ? "up" : "down"}>{t.side === "BUY" ? "Achat" : "Vente"}</td><td className="num">{fmtNum(t.quantity, 4)}</td><td className="num">{fmtNum(t.price, 2)}</td><td className="num">{fmtNum(t.fee, 2)}</td></tr>)}</tbody>
                </table>
              </div>
            ) : <Empty>Aucune transaction.</Empty>}
          </Panel>
        </>
      )}
    </div>
  );
}
