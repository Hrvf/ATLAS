import { useMemo, useState } from "react";
import { DataNotice } from "../components/market";
import { Change, Empty, Loading, Panel } from "../components/ui";
import { fmtBig, fmtPct, fmtX } from "../core/format";
import { useLocalState } from "../core/hooks";
import { assetHref } from "../core/router";
import { downloadText } from "../storage/backup";
import { useMarket, type MarketRow } from "../data/useMarket";
import { PRESETS, screen, type NumericKey, type RangeFilter, type ScreenQuery, type ScreenRow } from "../fin/screener";

const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

export function toScreenRow(r: MarketRow): ScreenRow {
  const i = r.info ?? {};
  return {
    symbol: r.inst.s,
    name: r.inst.n,
    cls: r.inst.c,
    country: r.inst.co,
    sector: (i.sector as string) ?? r.inst.sec,
    industry: i.industry as string,
    currency: r.inst.cur,
    marketCap: n(i.marketCap),
    pe: n(i.trailingPE),
    forwardPe: n(i.forwardPE),
    evEbitda: n(i.enterpriseToEbitda),
    pb: n(i.priceToBook),
    revenueGrowth: n(i.revenueGrowth),
    earningsGrowth: n(i.earningsGrowth),
    roe: n(i.returnOnEquity),
    grossMargin: n(i.grossMargins),
    operatingMargin: n(i.operatingMargins),
    netMargin: n(i.profitMargins),
    debtToEquity: n(i.debtToEquity),
    dividendYield: n(i.dividendYieldCalc),
    volatility1y: n(r.entry?.vol1y),
    perf1m: n(r.perf["1m"]),
    perf6m: n(r.perf["6m"]),
    perf1y: n(r.perf["1y"]),
    momentum12_1: n((r.entry as { mom12_1?: number } | undefined)?.mom12_1),
    avgDollarVolume: r.entry?.avgVol && r.last ? r.entry.avgVol * r.last : null,
  };
}

const FIELDS: { key: NumericKey; label: string; pct?: boolean }[] = [
  { key: "marketCap", label: "Capitalisation (devise locale)" },
  { key: "pe", label: "PER" },
  { key: "forwardPe", label: "PER prévisionnel" },
  { key: "evEbitda", label: "VE/EBITDA" },
  { key: "pb", label: "Price-to-Book" },
  { key: "revenueGrowth", label: "Croissance CA (g.a.)", pct: true },
  { key: "earningsGrowth", label: "Croissance résultat (g.a.)", pct: true },
  { key: "roe", label: "ROE", pct: true },
  { key: "grossMargin", label: "Marge brute", pct: true },
  { key: "operatingMargin", label: "Marge opérationnelle", pct: true },
  { key: "netMargin", label: "Marge nette", pct: true },
  { key: "debtToEquity", label: "Dette / capitaux propres" },
  { key: "dividendYield", label: "Rendement du dividende", pct: true },
  { key: "volatility1y", label: "Volatilité 1 an", pct: true },
  { key: "momentum12_1", label: "Momentum 12-1 mois", pct: true },
  { key: "perf6m", label: "Performance 6 mois", pct: true },
  { key: "perf1y", label: "Performance 1 an", pct: true },
  { key: "avgDollarVolume", label: "Liquidité (volume moyen × cours)" },
];

export default function Screener() {
  const m = useMarket();
  const [q, setQ] = useLocalState<ScreenQuery>("screener:q", { cls: ["equity"], ranges: [], sortBy: "marketCap", sortDir: "desc" });
  const [preset, setPreset] = useState<string | null>(null);
  const all = useMemo(() => (m.data?.rows ?? []).filter((r) => r.inst.c === "equity" || r.inst.c === "etf").map(toScreenRow), [m.data]);
  const res = useMemo(() => screen(all, q), [all, q]);
  const countries = [...new Set(all.map((r) => r.country).filter(Boolean))] as string[];
  const sectors = [...new Set(all.map((r) => r.sector).filter(Boolean))].sort() as string[];
  const setRange = (key: NumericKey, part: "min" | "max", raw: string, pct?: boolean) => {
    const v = raw === "" ? undefined : Number(raw) / (pct ? 100 : 1);
    const ranges: RangeFilter[] = q.ranges.filter((r) => r.key !== key);
    const cur = q.ranges.find((r) => r.key === key) ?? { key };
    const next = { ...cur, [part]: v };
    if (next.min != null || next.max != null) ranges.push(next);
    setQ({ ...q, ranges });
    setPreset(null);
  };
  const toggle = (arr: string[] | undefined, v: string) => ((arr ?? []).includes(v) ? (arr ?? []).filter((x) => x !== v) : [...(arr ?? []), v]);
  const coverage = all.filter((r) => r.pe != null || r.roe != null).length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Screener</h1>
          <div className="sub">
            Univers réellement couvert : {all.length} actions & ETF ({coverage} avec ratios). Ce n'est PAS un scan de tout le marché. Ratios : Yahoo (non officiel), rafraîchis à chaque collecte.
          </div>
        </div>
        <button className="btn sm" disabled={!res.length} onClick={() => downloadText("atlas-screener.csv", ["symbol,name,country,sector,marketCap,pe,evEbitda,roe,operatingMargin,dividendYield,perf1y", ...res.map((r) => [r.symbol, `"${r.name}"`, r.country, `"${r.sector ?? ""}"`, r.marketCap, r.pe, r.evEbitda, r.roe, r.operatingMargin, r.dividendYield, r.perf1y].join(","))].join("\n"), "text/csv")}>
          Export CSV
        </button>
      </div>
      {m.data && <DataNotice m={m.data} />}
      <Panel title="Stratégies prédéfinies">
        <div className="row">
          {PRESETS.map((p) => (
            <button key={p.id} className={`chip ${preset === p.id ? "on" : ""}`} title={p.description} onClick={() => (setQ({ ...p.query, country: q.country, sector: q.sector }), setPreset(p.id))}>
              {p.label}
            </button>
          ))}
          <button className="chip" onClick={() => (setQ({ cls: ["equity"], ranges: [], sortBy: "marketCap", sortDir: "desc" }), setPreset(null))}>Réinitialiser</button>
        </div>
        {preset && <div className="small muted" style={{ marginTop: 6 }}>{PRESETS.find((p) => p.id === preset)?.description}</div>}
      </Panel>
      <details className="panel">
        <summary style={{ cursor: "pointer" }}><h3 style={{ display: "inline" }}>Filtres ({q.ranges.length + (q.country?.length ?? 0) + (q.sector?.length ?? 0)})</h3></summary>
        <div className="col" style={{ marginTop: 10 }}>
          <div className="row">
            <span className="small muted">Classe :</span>
            {["equity", "etf"].map((c) => <button key={c} className={`chip ${q.cls?.includes(c) ? "on" : ""}`} onClick={() => setQ({ ...q, cls: toggle(q.cls, c) })}>{c === "equity" ? "Actions" : "ETF"}</button>)}
          </div>
          <div className="row"><span className="small muted">Pays :</span>{countries.map((c) => <button key={c} className={`chip ${q.country?.includes(c) ? "on" : ""}`} onClick={() => setQ({ ...q, country: toggle(q.country, c) })}>{c}</button>)}</div>
          <div className="row"><span className="small muted">Secteur :</span>{sectors.map((c) => <button key={c} className={`chip ${q.sector?.includes(c) ? "on" : ""}`} onClick={() => setQ({ ...q, sector: toggle(q.sector, c) })}>{c}</button>)}</div>
          <div className="form-grid">
            {FIELDS.map((f) => {
              const r = q.ranges.find((x) => x.key === f.key);
              const show = (v?: number) => (v == null ? "" : String(f.pct ? +(v * 100).toFixed(4) : v));
              return (
                <div key={f.key} className="lbl">
                  <span>{f.label}{f.pct ? " (%)" : ""}</span>
                  <div className="row" style={{ flexWrap: "nowrap", gap: 4 }}>
                    <input className="field num" inputMode="decimal" placeholder="min" value={show(r?.min)} onChange={(e) => setRange(f.key, "min", e.target.value, f.pct)} aria-label={`${f.label} minimum`} />
                    <input className="field num" inputMode="decimal" placeholder="max" value={show(r?.max)} onChange={(e) => setRange(f.key, "max", e.target.value, f.pct)} aria-label={`${f.label} maximum`} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="tiny faint">Une valeur manquante ne passe jamais un filtre qui la contraint. ROIC non disponible dans le screener (calculé sur la fiche des sociétés SEC).</div>
        </div>
      </details>
      <section className="panel flush">
        <div className="panel-head"><h3>{res.length} résultat(s)</h3>
          <select className="field" style={{ maxWidth: 240, minHeight: 32 }} value={`${q.sortBy}:${q.sortDir}`} onChange={(e) => { const [k, d] = e.target.value.split(":"); setQ({ ...q, sortBy: k as NumericKey, sortDir: d as "asc" | "desc" }); }} aria-label="Tri">
            {FIELDS.flatMap((f) => [<option key={`${f.key}d`} value={`${f.key}:desc`}>{f.label} ↓</option>, <option key={`${f.key}a`} value={`${f.key}:asc`}>{f.label} ↑</option>])}
          </select>
        </div>
        {m.loading && !m.data ? <Loading /> : res.length ? (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th className="first">Société</th><th>Pays</th><th>Secteur</th><th className="num">Cap.</th><th className="num">PER</th><th className="num">VE/EBITDA</th><th className="num">ROE</th><th className="num">Marge op.</th><th className="num">D/E</th><th className="num">Rdt div.</th><th className="num">Vol. 1 an</th><th className="num">1 an</th></tr></thead>
              <tbody>
                {res.map((r) => (
                  <tr key={r.symbol} className="click" onClick={() => (location.hash = assetHref(r.symbol))}>
                    <td className="first"><div className="mono small accent">{r.symbol}</div><div className="small ellipsis" style={{ maxWidth: 170 }}>{r.name}</div></td>
                    <td>{r.country}</td>
                    <td className="small ellipsis" style={{ maxWidth: 140 }}>{r.sector ?? "—"}</td>
                    <td className="num">{fmtBig(r.marketCap)}</td>
                    <td className="num">{fmtX(r.pe)}</td>
                    <td className="num">{fmtX(r.evEbitda)}</td>
                    <td className="num">{fmtPct(r.roe, 1, false)}</td>
                    <td className="num">{fmtPct(r.operatingMargin, 1, false)}</td>
                    <td className="num">{fmtX(r.debtToEquity, 2)}</td>
                    <td className="num">{fmtPct(r.dividendYield, 2, false)}</td>
                    <td className="num">{fmtPct(r.volatility1y, 1, false)}</td>
                    <td className="num"><Change value={r.perf1y} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Aucun titre ne satisfait ces critères dans l'univers couvert.</Empty>}
      </section>
    </div>
  );
}
