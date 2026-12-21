import { useMemo, useState } from "react";
import { DataNotice, Heatmap } from "../components/market";
import { Sparkline } from "../components/Sparkline";
import { Change, DataBadge, Loading, Seg } from "../components/ui";
import { fmtPrice } from "../core/format";
import { assetHref, useRoute } from "../core/router";
import { useMarket, type MarketRow } from "../data/useMarket";

const CLASSES = [
  { v: "index", l: "Indices" },
  { v: "equity", l: "Actions" },
  { v: "etf", l: "ETF" },
  { v: "rate", l: "Taux" },
  { v: "commodity", l: "Mat. premières" },
  { v: "fx", l: "Devises" },
  { v: "crypto", l: "Crypto" },
] as const;

type SortKey = "name" | "chg" | "1m" | "ytd" | "1y";

export default function Markets() {
  const route = useRoute();
  const m = useMarket();
  const [cls, setCls] = useState<string>(route.query.get("c") ?? "index");
  const [view, setView] = useState<"table" | "heat" | "sector">("table");
  const [sort, setSort] = useState<SortKey>("name");
  const rows = useMemo(() => {
    const list = (m.data?.rows ?? []).filter((r) => r.inst.c === cls);
    const val = (r: MarketRow) => (sort === "chg" ? r.changePct : sort === "name" ? null : (r.perf[sort] ?? null));
    if (sort === "name") return list;
    return [...list].sort((a, b) => (val(b) ?? -Infinity) - (val(a) ?? -Infinity));
  }, [m.data, cls, sort]);
  const sectors = useMemo(() => {
    const map = new Map<string, MarketRow[]>();
    for (const r of rows) map.set(r.inst.sec ?? "Autre", [...(map.get(r.inst.sec ?? "Autre") ?? []), r]);
    return [...map.entries()].map(([s, list]) => ({ s, list, avg: list.filter((x) => x.changePct != null).reduce((a, x, _, arr) => a + (x.changePct as number) / arr.length, 0) })).sort((a, b) => b.avg - a.avg);
  }, [rows]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Marchés</h1>
          <div className="sub">Univers couvert : {m.data?.rows.length ?? "…"} instruments. Cours de clôture (J-1 ou jour même selon l'heure de la dernière collecte), crypto en différé.</div>
        </div>
      </div>
      {m.data && <DataNotice m={m.data} />}
      <div className="row between">
        <Seg label="Classe d'actifs" value={cls} onChange={setCls} options={CLASSES.map((c) => ({ v: c.v, l: c.l }))} />
        {cls === "equity" && <Seg value={view} onChange={setView} options={[{ v: "table", l: "Tableau" }, { v: "heat", l: "Heatmap" }, { v: "sector", l: "Secteurs" }]} />}
      </div>
      {m.loading && !m.data ? (
        <Loading />
      ) : view === "heat" && cls === "equity" ? (
        <section className="panel"><Heatmap rows={rows} /></section>
      ) : view === "sector" && cls === "equity" ? (
        <div className="col">
          {sectors.map((g) => (
            <section key={g.s} className="panel">
              <div className="panel-head"><h3>{g.s}</h3><span className="small">moyenne <Change value={g.avg} /></span></div>
              <Heatmap rows={g.list} />
            </section>
          ))}
        </div>
      ) : (
        <section className="panel flush">
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th className="first" onClick={() => setSort("name")} style={{ cursor: "pointer" }}>Instrument</th>
                  <th className="num">Dernier</th>
                  <th className="num" onClick={() => setSort("chg")} style={{ cursor: "pointer" }}>Var. {sort === "chg" ? "▼" : ""}</th>
                  <th className="num" onClick={() => setSort("1m")} style={{ cursor: "pointer" }}>1 mois {sort === "1m" ? "▼" : ""}</th>
                  <th className="num" onClick={() => setSort("ytd")} style={{ cursor: "pointer" }}>YTD {sort === "ytd" ? "▼" : ""}</th>
                  <th className="num" onClick={() => setSort("1y")} style={{ cursor: "pointer" }}>1 an {sort === "1y" ? "▼" : ""}</th>
                  <th style={{ width: 110 }}>30 j</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.inst.s} className="click" onClick={() => (location.hash = assetHref(r.inst.s))}>
                    <td className="first">
                      <div className="mono small accent">{r.inst.s}</div>
                      <div className="small ellipsis" style={{ maxWidth: 200 }}>{r.inst.n}</div>
                    </td>
                    <td className="num">{fmtPrice(r.last)} <span className="tiny faint">{r.inst.unit ?? r.inst.cur}</span></td>
                    <td className="num"><Change value={r.changePct} /></td>
                    <td className="num"><Change value={r.perf["1m"]} /></td>
                    <td className="num"><Change value={r.perf.ytd} /></td>
                    <td className="num"><Change value={r.perf["1y"]} /></td>
                    <td style={{ width: 110, minWidth: 90 }}><Sparkline data={r.spark} height={24} /></td>
                    <td><DataBadge status={r.status} date={r.date} provider={r.provider} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
