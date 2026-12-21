import { useMemo, useState } from "react";
import { DataNotice, Heatmap, QuoteList } from "../components/market";
import { Change, Loading, Seg } from "../components/ui";
import { useRoute } from "../core/router";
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
        <div className="col" style={{ gap: 10 }}>
          <Seg label="Trier par" value={sort} onChange={setSort} options={[{ v: "name", l: "Nom" }, { v: "chg", l: "Jour" }, { v: "1m", l: "1 mois" }, { v: "ytd", l: "YTD" }, { v: "1y", l: "1 an" }]} />
          <QuoteList rows={rows} label={{ name: "Var. %", chg: "Var. %", "1m": "1 mois", ytd: "YTD", "1y": "1 an" }[sort]} value={sort === "name" || sort === "chg" ? undefined : (r) => r.perf[sort] ?? null} />
          <p className="tiny faint" style={{ margin: "0 4px" }}>
            Dernière colonne : variation {sort === "1m" ? "sur 1 mois" : sort === "ytd" ? "depuis le 1er janvier" : sort === "1y" ? "sur 1 an" : "de la dernière séance"}. Statut : CLÔT = clôture du jj/mm, DIFF = différé, RT = temps réel, HIST = historique, ANCIEN = dernière valeur connue, N/D = indisponible, DÉMO = simulé. Touchez une ligne pour la fiche complète.
          </p>
        </div>
      )}
    </div>
  );
}
