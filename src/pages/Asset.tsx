import { useMemo, useState } from "react";
import { PriceChart } from "../charts/PriceChart";
import { FundamentalsView } from "../components/Fundamentals";
import { Icon } from "../components/Icon";
import { PALETTE } from "../components/Sparkline";
import { Change, DataBadge, Empty, ErrorBox, Loading, Panel, Seg, Stat } from "../components/ui";
import { ago, fmtBig, fmtDate, fmtNum, fmtPct, fmtPrice, fmtX } from "../core/format";
import { toast, useAsync } from "../core/hooks";
import { assetHref, href, useRoute } from "../core/router";
import { getFundamentals, getHistory, instrument, UNIVERSE } from "../data/service";
import { gdeltNews } from "../data/providers/browser";
import { cached } from "../data/providers/http";
import { useMarket } from "../data/useMarket";
import type { History } from "../data/types";
import { annualizedVolatility, beta, drawdowns, simpleReturns, alignByDate, historicalVaR } from "../fin/stats";
import { derived } from "../fin/statements";
import { toggleFavorite } from "../modules/alerts";

export function riskFlags(h: History, bench: History | undefined, fund: Awaited<ReturnType<typeof getFundamentals>>) {
  const flags: { level: "élevé" | "modéré" | "info"; text: string }[] = [];
  const closes = h.bars.map((b) => b.close);
  const r = simpleReturns(closes.slice(-253));
  const vol = annualizedVolatility(r);
  if (vol > 0.45) flags.push({ level: "élevé", text: `Volatilité annualisée élevée : ${fmtPct(vol, 0, false)}` });
  else if (vol > 0.3) flags.push({ level: "modéré", text: `Volatilité annualisée : ${fmtPct(vol, 0, false)}` });
  const dd = drawdowns(closes.slice(-756)).maxDrawdown;
  if (dd < -0.4) flags.push({ level: "élevé", text: `Perte maximale sur 3 ans : ${fmtPct(dd, 0)}` });
  const cur = closes[closes.length - 1];
  const hi = Math.max(...closes.slice(-252));
  if (cur / hi - 1 < -0.25) flags.push({ level: "modéré", text: `Cours ${fmtPct(cur / hi - 1, 0)} sous le plus haut 52 semaines` });
  if (bench) {
    const al = alignByDate(
      h.bars.map((b) => ({ time: b.time, value: b.close })),
      bench.bars.map((b) => ({ time: b.time, value: b.close })),
    );
    const b = beta(simpleReturns(al.a.slice(-253)), simpleReturns(al.b.slice(-253)));
    if (Number.isFinite(b) && b > 1.4) flags.push({ level: "modéré", text: `Bêta 1 an vs S&P 500 : ${fmtNum(b, 2)} (forte sensibilité au marché)` });
  }
  const y = fund?.years[fund.years.length - 1];
  if (y) {
    const d = derived(y);
    if (d.netDebt.value != null && d.ebitda.value && d.ebitda.value > 0 && d.netDebt.value / d.ebitda.value > 3) flags.push({ level: "élevé", text: `Levier : dette nette / EBITDA = ${fmtX(d.netDebt.value / d.ebitda.value)} (FY${y.fy})` });
    if (d.fcf.value != null && d.fcf.value < 0) flags.push({ level: "modéré", text: `Free cash-flow négatif en FY${y.fy}` });
    if (d.ebit.value != null && y.interestExpense && d.ebit.value / y.interestExpense < 3) flags.push({ level: "élevé", text: `Couverture des intérêts faible : ${fmtX(d.ebit.value / y.interestExpense)}` });
    if (y.netIncome != null && y.netIncome < 0) flags.push({ level: "élevé", text: `Résultat net négatif en FY${y.fy}` });
    if (y.currentAssets && y.currentLiabilities && y.currentAssets / y.currentLiabilities < 1) flags.push({ level: "modéré", text: `Current ratio < 1 (${fmtNum(y.currentAssets / y.currentLiabilities, 2)})` });
  }
  if (h.meta.experimental) flags.push({ level: "info", text: "Cours issus d'une API non officielle (expérimentale) : à recouper avant toute décision." });
  return flags;
}

export default function Asset({ symbol }: { symbol: string }) {
  const route = useRoute();
  const inst = instrument(symbol);
  const [tab, setTab] = useState<"overview" | "fundamentals" | "news" | "compare">((route.query.get("tab") as "fundamentals") ?? "overview");
  const m = useMarket();
  const h = useAsync(() => getHistory(symbol), [symbol]);
  const bench = useAsync(() => (symbol === "^GSPC" ? Promise.resolve(undefined) : getHistory("^GSPC").catch(() => undefined)), [symbol]);
  const fund = useAsync(() => (inst && (inst.c === "equity" || inst.c === "etf") ? getFundamentals(symbol) : Promise.resolve(null)), [symbol]);
  const news = useAsync(() => (tab === "news" ? cached(`gdelt:${symbol}`, 30 * 60000, () => gdeltNews(`"${(inst?.n ?? symbol).replace(/\s*\(.*\)/, "")}"`, 30)).then((r) => r.value) : Promise.resolve([])), [symbol, tab]);
  const [compareWith, setCompareWith] = useState<string[]>([]);
  const cmp = useAsync(() => Promise.all(compareWith.map((s) => getHistory(s).then((x) => ({ symbol: s, bars: x.bars })).catch(() => null))), [compareWith.join(",")]);
  const row = m.data?.bySymbol.get(symbol);
  const info = row?.info ?? {};
  const bars = h.data?.bars ?? [];
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  const live = row?.status === "delayed" ? row : null;
  const price = live?.last ?? last?.close ?? row?.last ?? null;
  const chg = live?.changePct ?? (last && prev ? last.close / prev.close - 1 : row?.changePct ?? null);

  const stats = useMemo(() => {
    if (bars.length < 2) return null;
    const closes = bars.map((b) => b.close);
    const y = bars.slice(-252);
    const perf = (n: number) => (closes.length > n ? closes[closes.length - 1] / closes[closes.length - 1 - n] - 1 : null);
    const ytdBase = [...bars].reverse().find((b) => b.time < `${last.time.slice(0, 4)}-01-01`);
    const r = simpleReturns(closes.slice(-253));
    return {
      hi52: Math.max(...y.map((b) => b.high)),
      lo52: Math.min(...y.map((b) => b.low)),
      vol: annualizedVolatility(r),
      var95: historicalVaR(r, 0.95),
      avgVol: y.filter((b) => b.volume).reduce((a, b, _, arr) => a + (b.volume as number) / arr.length, 0) || null,
      perf: { "1S": perf(5), "1M": perf(21), "3M": perf(63), "6M": perf(126), YTD: ytdBase ? closes[closes.length - 1] / ytdBase.close - 1 : null, "1A": perf(252), "3A": perf(756), "5A": perf(1260) },
    };
  }, [bars, last]);

  const peers = useMemo(() => {
    if (!inst?.sec) return [];
    return UNIVERSE.filter((i) => i.c === inst.c && i.sec === inst.sec && i.s !== symbol)
      .map((i) => ({ i, cap: Number(m.data?.bySymbol.get(i.s)?.info?.marketCap ?? 0) }))
      .sort((a, b) => b.cap - a.cap)
      .slice(0, 8);
  }, [inst, symbol, m.data]);

  const flags = h.data ? riskFlags(h.data, bench.data, fund.data ?? null) : [];

  return (
    <div className="page">
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 6 }}>
            <span className="mono accent">{symbol}</span>
            <span className="faint small">
              {inst?.x ?? "—"} · {inst?.cur ?? "—"} · {inst?.co ?? "—"}
              {inst?.sec ? ` · ${inst.sec}` : ""}
            </span>
          </div>
          <h1 className="ellipsis">{inst?.n ?? symbol}</h1>
          <div className="row" style={{ alignItems: "baseline" }}>
            <span className="num" style={{ fontSize: 28, fontWeight: 600 }}>{fmtPrice(price)}</span>
            <span className="faint small">{inst?.unit ?? inst?.cur}</span>
            <Change value={chg} />
            {h.data && <DataBadge status={live ? "delayed" : h.data.meta.status} date={live?.date ?? last?.time} provider={live?.provider ?? h.data.meta.provider} />}
            {h.data?.adjusted && <span className="badge" title="Historique ajusté des splits et dividendes">AJUSTÉ</span>}
          </div>
        </div>
        <div className="row">
          <button className="btn sm" onClick={async () => toast((await toggleFavorite(symbol)) ? "Ajouté aux favoris" : "Retiré des favoris")} aria-label="Favori">
            <Icon name="star" size={16} /> Favori
          </button>
          {(inst?.c === "equity" || inst?.c === "etf") && <a className="btn sm" href={href(`valuation/${encodeURIComponent(symbol)}`)}>Valoriser</a>}
          <a className="btn sm" href={href(`ai?s=${encodeURIComponent(symbol)}`)}>Dossier IA</a>
          <a className="btn sm" href={href(`backtest?s=${encodeURIComponent(symbol)}`)}>Backtest</a>
        </div>
      </div>
      {!inst && <div className="banner warn small">Instrument hors de l'univers couvert : seules les sources navigateur (clé Twelve Data personnelle) peuvent fournir des données.</div>}

      <Seg value={tab} onChange={setTab} options={[{ v: "overview", l: "Aperçu" }, { v: "fundamentals", l: "Fondamentaux" }, { v: "news", l: "Actualités" }, { v: "compare", l: "Comparer" }]} />

      {tab === "overview" && (
        <>
          <Panel>{h.loading ? <Loading label="Chargement de l'historique…" /> : h.error ? <ErrorBox error={h.error} /> : <PriceChart bars={bars} symbol={symbol} storageKey={symbol} />}</Panel>
          <div className="grid grid-2">
            <Panel title="Statistiques">
              {stats ? (
                <div className="stat-grid">
                  <Stat k="Plus haut 52 sem." v={fmtPrice(stats.hi52)} />
                  <Stat k="Plus bas 52 sem." v={fmtPrice(stats.lo52)} />
                  <Stat k="Volume (dernier)" v={fmtBig(last?.volume)} />
                  <Stat k="Volume moyen 1 an" v={fmtBig(stats.avgVol)} />
                  <Stat k="Volatilité 1 an" v={fmtPct(stats.vol, 1, false)} hint="Écart-type annualisé des rendements quotidiens" />
                  <Stat k="VaR 95 % 1 j" v={fmtPct(stats.var95, 2, false)} hint="VaR historique sur 1 an" />
                  <Stat k="Capitalisation" v={fmtBig(info.marketCap as number, inst?.cur)} />
                  <Stat k="PER (Yahoo)" v={fmtX(info.trailingPE as number)} />
                  <Stat k="PER prévisionnel" v={fmtX(info.forwardPE as number)} />
                  <Stat k="Bêta (Yahoo)" v={fmtNum(info.beta as number, 2)} />
                  <Stat k="Rendement div." v={fmtPct(info.dividendYieldCalc as number, 2, false)} hint="Dividende annuel des 12 derniers mois / cours (calculé)" />
                  <Stat k="Prochains résultats" v={row?.entry?.earningsDate ? fmtDate(row.entry.earningsDate) : "—"} />
                </div>
              ) : (
                <Empty>Statistiques indisponibles.</Empty>
              )}
            </Panel>
            <Panel title="Performances">
              {stats ? (
                <div className="stat-grid">
                  {Object.entries(stats.perf).map(([k, v]) => (
                    <Stat key={k} k={k} v={<Change value={v} />} />
                  ))}
                </div>
              ) : (
                <Empty>—</Empty>
              )}
              <div className="tiny faint" style={{ marginTop: 8 }}>
                {h.data?.adjusted ? "Performances sur cours ajustés (dividendes réinvestis, splits)." : "Performances sur cours non ajustés."}
              </div>
            </Panel>
            <Panel title="Profil">
              {info.summary ? <p className="small" style={{ marginTop: 0 }}>{String(info.summary)}…</p> : <p className="small muted">Description indisponible.</p>}
              <div className="stat-grid">
                <Stat k="Secteur" v={<span className="small">{String(info.sector ?? inst?.sec ?? "—")}</span>} />
                <Stat k="Industrie" v={<span className="small">{String(info.industry ?? "—")}</span>} />
                <Stat k="Pays" v={<span className="small">{String(info.country ?? inst?.co ?? "—")}</span>} />
                <Stat k="Effectifs" v={fmtBig(info.fullTimeEmployees as number)} />
              </div>
              {info.website && (
                <a className="small" href={String(info.website)} target="_blank" rel="noopener noreferrer">
                  Site investisseurs / entreprise ↗
                </a>
              )}
            </Panel>
            <Panel title="Risques identifiés (automatique)">
              {flags.length ? (
                <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                  {flags.map((f, i) => (
                    <li key={i}>
                      <b className={f.level === "élevé" ? "down" : f.level === "modéré" ? "accent" : "muted"}>{f.level}</b> — {f.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>Aucun signal quantitatif notable sur les données disponibles.</Empty>
              )}
              <div className="tiny faint" style={{ marginTop: 6 }}>Signaux calculés sur les cours et états financiers disponibles. Ne couvre pas les risques qualitatifs (juridiques, ESG…) : voir le rapport annuel.</div>
            </Panel>
          </div>
          {peers.length > 0 && (
            <Panel title={`Concurrents (même secteur, univers couvert)`}>
              <div className="table-wrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Ticker</th>
                      <th>Nom</th>
                      <th className="num">Cap.</th>
                      <th className="num">PER</th>
                      <th className="num">Marge op.</th>
                      <th className="num">1 an</th>
                    </tr>
                  </thead>
                  <tbody>
                    {peers.map(({ i }) => {
                      const r = m.data?.bySymbol.get(i.s);
                      return (
                        <tr key={i.s} className="click" onClick={() => (location.hash = assetHref(i.s))}>
                          <td className="mono accent">{i.s}</td>
                          <td>{i.n}</td>
                          <td className="num">{fmtBig(r?.info?.marketCap as number)}</td>
                          <td className="num">{fmtX(r?.info?.trailingPE as number)}</td>
                          <td className="num">{fmtPct(r?.info?.operatingMargins as number, 1, false)}</td>
                          <td className="num"><Change value={r?.perf["1y"]} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}

      {tab === "fundamentals" && (
        <Panel>
          {fund.loading ? <Loading /> : fund.data ? <FundamentalsView f={fund.data} marketCap={(info.marketCap as number) ?? null} price={price} /> : (
            <Empty>
              États financiers indisponibles pour {symbol}. Couverture : sociétés américaines déposant des 10-K à la SEC (domaine public) ; autres sociétés via le jeu chiffré Yahoo (non officiel), rafraîchi le lundi. Rapports officiels : site investisseurs de l'entreprise.
            </Empty>
          )}
        </Panel>
      )}

      {tab === "news" && (
        <Panel title="Actualités associées" right={<span className="tiny faint">GDELT · 7 derniers jours · liens vers les articles originaux</span>}>
          {news.loading ? <Loading /> : news.error ? <ErrorBox error={news.error} /> : news.data?.length ? (
            <div className="col" style={{ gap: 0 }}>
              {news.data.map((n) => (
                <a key={n.url} href={n.url} target="_blank" rel="noopener noreferrer" style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", color: "var(--text)" }}>
                  <div className="small">{n.title}</div>
                  <div className="tiny faint">{n.source} · {ago(n.published)}</div>
                </a>
              ))}
            </div>
          ) : <Empty>Aucune actualité trouvée.</Empty>}
        </Panel>
      )}

      {tab === "compare" && (
        <Panel title="Comparaison (base 0 %)">
          <div className="row" style={{ marginBottom: 8 }}>
            <select className="field" style={{ maxWidth: 320 }} value="" onChange={(e) => e.target.value && compareWith.length < 5 && setCompareWith([...compareWith, e.target.value])} aria-label="Ajouter un actif">
              <option value="">+ Ajouter un actif…</option>
              {UNIVERSE.filter((i) => i.s !== symbol && !compareWith.includes(i.s)).map((i) => (
                <option key={i.s} value={i.s}>{i.s} — {i.n}</option>
              ))}
            </select>
            {compareWith.map((s, k) => (
              <button key={s} className="chip on" style={{ borderColor: PALETTE[(k + 1) % PALETTE.length], color: PALETTE[(k + 1) % PALETTE.length] }} onClick={() => setCompareWith(compareWith.filter((x) => x !== s))}>
                {s} ✕
              </button>
            ))}
          </div>
          {h.data && (
            <PriceChart
              bars={bars}
              symbol={symbol}
              compare={(cmp.data ?? []).filter((x): x is NonNullable<typeof x> => !!x).map((c, k) => ({ ...c, color: PALETTE[(k + 1) % PALETTE.length] }))}
            />
          )}
          {!compareWith.length && <div className="tiny faint">Ajoutez jusqu'à 5 actifs : l'échelle passe en pourcentage depuis le début de la fenêtre visible.</div>}
        </Panel>
      )}
    </div>
  );
}
