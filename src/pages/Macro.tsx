import { useMemo, useState } from "react";
import { LineChartSvg, PALETTE } from "../components/Sparkline";
import { DataBadge, Empty, ErrorBox, Loading, Panel, Seg } from "../components/ui";
import { fmtDate, fmtNum } from "../core/format";
import { useAsync } from "../core/hooks";
import { navigate, useRoute } from "../core/router";
import { worldBankSeries } from "../data/providers/browser";
import { getMacro } from "../data/service";
import type { MacroSeries } from "../data/types";

const COUNTRIES: Record<string, string> = { US: "États-Unis", EA: "Zone euro", FR: "France", DE: "Allemagne", IT: "Italie", ES: "Espagne", GB: "Royaume-Uni", CH: "Suisse", JP: "Japon", CN: "Chine", IN: "Inde", CA: "Canada", BR: "Brésil" };
const WB_IND = [
  { v: "NY.GDP.MKTP.KD.ZG", l: "Croissance du PIB réel", u: "%" },
  { v: "FP.CPI.TOTL.ZG", l: "Inflation (IPC)", u: "%" },
  { v: "SL.UEM.TOTL.ZS", l: "Chômage (OIT)", u: "%" },
  { v: "GC.DOD.TOTL.GD.ZS", l: "Dette publique centrale", u: "% PIB" },
  { v: "BN.CAB.XOKA.GD.ZS", l: "Solde courant", u: "% PIB" },
  { v: "NY.GDP.MKTP.CD", l: "PIB (USD courants)", u: "USD" },
];
const WB_ISO3: Record<string, string> = { US: "USA", EA: "EMU", FR: "FRA", DE: "DEU", IT: "ITA", ES: "ESP", GB: "GBR", CH: "CHE", JP: "JPN", CN: "CHN", IN: "IND", CA: "CAN", BR: "BRA" };

const POLICY = [
  { bank: "Réserve fédérale (Fed)", id: "FRED:DFEDTARU", country: "US" },
  { bank: "BCE — facilité de dépôt", id: "ECB:FM/D.U2.EUR.4F.KR.DFR.LEV", country: "EA" },
  { bank: "BCE — refinancement", id: "ECB:FM/D.U2.EUR.4F.KR.MRR_FR.LEV", country: "EA" },
  { bank: "Royaume-Uni — taux au jour le jour (OCDE)", id: "FRED:IRSTCI01GBM156N", country: "GB" },
  { bank: "Japon — taux au jour le jour (OCDE)", id: "FRED:IRSTCI01JPM156N", country: "JP" },
  { bank: "Canada — taux au jour le jour (OCDE)", id: "FRED:IRSTCI01CAM156N", country: "CA" },
  { bank: "Suisse — taux au jour le jour (OCDE)", id: "FRED:IRSTCI01CHM156N", country: "CH" },
];

const last = (s?: MacroSeries) => (s && s.points.length ? s.points[s.points.length - 1] : null);
const prevOf = (s: MacroSeries) => (s.points.length > 1 ? s.points[s.points.length - 2] : null);
const fmtV = (v: number, unit: string) => (unit === "USD" || unit === "M USD" ? fmtNum(v / (unit === "USD" ? 1e9 : 1e3), 1) + " Md USD" : fmtNum(v, 2) + (unit.startsWith("%") ? " " + unit : " " + unit));

export default function Macro() {
  const route = useRoute();
  const tab = (route.query.get("tab") as "overview" | "rates" | "compare") ?? "overview";
  const country = route.query.get("country") ?? "US";
  const macro = useAsync(getMacro, []);
  const series = macro.data?.value.series ?? [];
  const byId = useMemo(() => new Map(series.map((s) => [s.id, s])), [series]);
  const [sel, setSel] = useState<string | null>(null);
  const [range, setRange] = useState<"5" | "10" | "30">("10");

  const countrySeries = series.filter((s) => s.country === country);
  const selected = sel ? byId.get(sel) : countrySeries[0];
  const go = (q: Record<string, string>) => navigate(`macro?${new URLSearchParams({ tab, country, ...q })}`);
  const cutoff = `${new Date().getFullYear() - Number(range)}`;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Macroéconomie</h1>
          <div className="sub">Sources officielles : FRED (séries publiques US & OCDE), BCE Data Portal, Banque mondiale. Chaque série affiche sa source, sa licence et sa date.</div>
        </div>
        {macro.data && <DataBadge status={macro.data.stale ? "stale" : "historical"} date={macro.data.value.generatedAt} provider="Pipeline ATLAS" />}
      </div>
      <Seg value={tab} onChange={(v) => go({ tab: v })} options={[{ v: "overview", l: "Pays" }, { v: "rates", l: "Taux & banques centrales" }, { v: "compare", l: "Comparer" }]} />
      {macro.loading && <Loading />}
      {tab !== "compare" && !macro.loading && !series.length && (
        <Empty>
          Aucune série macro publiée pour l'instant. Le fichier <span className="mono">data/p/macro.json</span> est créé par le workflow GitHub « Data ». Lancez-le depuis l'onglet Actions (voir README). L'onglet « Comparer » fonctionne sans pipeline (Banque mondiale, en direct).
        </Empty>
      )}
      {tab === "overview" && series.length > 0 && (
        <>
          <div className="chips" style={{ margin: "10px 0" }}>
            {Object.entries(COUNTRIES).filter(([c]) => series.some((s) => s.country === c)).map(([c, n]) => (
              <button key={c} className={`chip ${c === country ? "on" : ""}`} onClick={() => { setSel(null); go({ country: c }); }}>{n}</button>
            ))}
          </div>
          <Panel title={`Indicateurs — ${COUNTRIES[country] ?? country}`} flush>
            <div className="table-wrap">
              <table className="t">
                <thead><tr><th>Indicateur</th><th className="num">Dernier</th><th className="num">Précédent</th><th>Date</th><th>Source</th></tr></thead>
                <tbody>
                  {countrySeries.map((s) => {
                    const l = last(s);
                    const p = prevOf(s);
                    return (
                      <tr key={s.id} className={`click ${selected?.id === s.id ? "sel" : ""}`} onClick={() => setSel(s.id)}>
                        <td>{s.label} {s.status === "stale" && <span className="badge stale">ancien</span>}</td>
                        <td className="num">{l ? fmtV(l.v, s.unit) : "—"}</td>
                        <td className="num muted">{p ? fmtV(p.v, s.unit) : "—"}</td>
                        <td className="mono small">{l?.t ?? "—"}</td>
                        <td className="small muted">{s.provider}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          {selected && (
            <Panel title={selected.label} right={<Seg value={range} onChange={setRange} options={[{ v: "5", l: "5A" }, { v: "10", l: "10A" }, { v: "30", l: "30A" }]} />}>
              <LineChartSvg series={[{ name: selected.label, color: PALETTE[0], points: selected.points.filter((p) => p.t >= cutoff) }]} yFormat={(v) => fmtNum(v, 1)} />
              <div className="tiny faint" style={{ marginTop: 6 }}>
                Source : <a href={selected.sourceUrl} target="_blank" rel="noopener noreferrer">{selected.source}</a> · Licence : {selected.license} · Unité : {selected.unit} · Fréquence : {selected.frequency} · Récupéré {fmtDate(selected.retrievedAt, true)}
              </div>
            </Panel>
          )}
        </>
      )}
      {tab === "rates" && series.length > 0 && <Rates byId={byId} curves={macro.data?.value.curves ?? []} />}
      {tab === "compare" && <Compare />}
    </div>
  );
}

function Rates({ byId, curves }: { byId: Map<string, MacroSeries>; curves: NonNullable<Awaited<ReturnType<typeof getMacro>>>["value"]["curves"] }) {
  const spreads = ["FR", "IT", "GB", "JP"].map((c) => {
    const s = byId.get(`FRED:IRLTLT01${c}M156N`);
    const de = byId.get("FRED:IRLTLT01DEM156N");
    const a = last(s);
    const b = last(de);
    return { c, v: a && b && a.t === b.t ? (a.v - b.v) * 100 : null, t: a?.t };
  });
  return (
    <>
      <Panel title="Tableau de bord des banques centrales" flush>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Banque / taux</th><th className="num">Niveau</th><th className="num">Il y a 1 an</th><th>Date</th></tr></thead>
            <tbody>
              {POLICY.map((p) => {
                const s = byId.get(p.id);
                const l = last(s);
                const ya = s && l ? [...s.points].reverse().find((x) => x.t <= `${Number(l.t.slice(0, 4)) - 1}${l.t.slice(4)}`) : null;
                return (
                  <tr key={p.id}>
                    <td>{p.bank}</td>
                    <td className="num">{l ? `${fmtNum(l.v, 2)} %` : "—"}</td>
                    <td className="num muted">{ya ? `${fmtNum(ya.v, 2)} %` : "—"}</td>
                    <td className="mono small">{l?.t ?? "indisponible"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="tiny faint" style={{ padding: "8px 12px" }}>Les taux OCDE « au jour le jour » sont des moyennes mensuelles de marché, proches mais distincts du taux directeur officiel. Le calendrier des réunions n'est pas publié en données ouvertes réutilisables : consultez les sites des banques centrales.</div>
      </Panel>
      <div className="grid grid-2">
        {(curves ?? []).map((c) => (
          <Panel key={c.id} title={c.label}>
            <CurveChart points={c.points} />
            <div className="tiny faint">Source : {c.source} · Licence : {c.license} · Dernière date : {c.points[0]?.latest.t}</div>
          </Panel>
        ))}
        {!curves?.length && <Empty>Courbes des taux indisponibles (pipeline non exécuté).</Empty>}
      </div>
      <Panel title="Écarts de taux 10 ans vs Allemagne (pb, données OCDE mensuelles)">
        <div className="stat-grid">
          {spreads.map((s) => (
            <div key={s.c} className="stat"><div className="k">{COUNTRIES[s.c]}</div><div className="v">{s.v != null ? `${fmtNum(s.v, 0)} pb` : "—"}</div><div className="tiny faint">{s.t}</div></div>
          ))}
        </div>
      </Panel>
    </>
  );
}

function CurveChart({ points }: { points: { tenor: string; latest: { t: string; v: number }; yearAgo: { t: string; v: number } | null }[] }) {
  const W = 600;
  const H = 200;
  const vals = points.flatMap((p) => [p.latest.v, p.yearAgo?.v ?? p.latest.v]);
  const min = Math.min(...vals, 0);
  const max = Math.max(...vals) * 1.1;
  const x = (i: number) => 40 + (i / Math.max(1, points.length - 1)) * (W - 60);
  const y = (v: number) => 10 + (1 - (v - min) / (max - min || 1)) * (H - 40);
  const path = (k: "latest" | "yearAgo") => points.map((p, i) => (p[k] ? `${i ? "L" : "M"}${x(i)},${y(p[k]!.v)}` : "")).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Courbe des taux">
      {[min, (min + max) / 2, max].map((t) => (
        <g key={t}><line x1={40} x2={W - 10} y1={y(t)} y2={y(t)} stroke="var(--border)" /><text x={34} y={y(t) + 4} fontSize={11} textAnchor="end" fill="var(--text-3)" fontFamily="var(--mono)">{t.toFixed(1)}</text></g>
      ))}
      <path d={path("yearAgo")} stroke={PALETTE[7]} strokeDasharray="5 4" fill="none" strokeWidth={1.5} />
      <path d={path("latest")} stroke={PALETTE[0]} fill="none" strokeWidth={2} />
      {points.map((p, i) => (
        <g key={p.tenor}>
          <circle cx={x(i)} cy={y(p.latest.v)} r={3} fill={PALETTE[0]} />
          <text x={x(i)} y={H - 8} fontSize={11} textAnchor="middle" fill="var(--text-3)">{p.tenor}</text>
        </g>
      ))}
      <text x={W - 10} y={14} fontSize={11} textAnchor="end" fill={PALETTE[0]}>— actuelle</text>
      <text x={W - 10} y={28} fontSize={11} textAnchor="end" fill={PALETTE[7]}>- - il y a 1 an</text>
    </svg>
  );
}

function Compare() {
  const [ind, setInd] = useState(WB_IND[0].v);
  const [countries, setCountries] = useState<string[]>(["FR", "DE", "US", "EA"]);
  const meta = WB_IND.find((w) => w.v === ind)!;
  const data = useAsync(() => Promise.all(countries.map((c) => worldBankSeries(ind, WB_ISO3[c], meta.l, meta.u).then((s) => ({ ...s, country: c })))), [ind, countries.join()]);
  return (
    <>
      <Panel title="Comparaison internationale — Banque mondiale (WDI, CC BY 4.0, annuel)">
        <label className="lbl"><span>Indicateur</span>
          <select className="field" value={ind} onChange={(e) => setInd(e.target.value)}>{WB_IND.map((w) => <option key={w.v} value={w.v}>{w.l}</option>)}</select>
        </label>
        <div className="chips" style={{ marginTop: 8 }}>
          {Object.entries(COUNTRIES).map(([c, n]) => (
            <button key={c} className={`chip ${countries.includes(c) ? "on" : ""}`} onClick={() => setCountries(countries.includes(c) ? countries.filter((x) => x !== c) : [...countries, c].slice(-6))}>{n}</button>
          ))}
        </div>
      </Panel>
      {data.loading && <Loading />}
      {data.error && <ErrorBox error={`${data.error.message} — la Banque mondiale est interrogée directement depuis votre appareil ; vérifiez la connexion.`} />}
      {data.data && (
        <Panel title={meta.l}>
          <LineChartSvg series={data.data.map((s, i) => ({ name: COUNTRIES[s.country], color: PALETTE[i % PALETTE.length], points: s.points.filter((p) => p.t >= "1995") }))} yFormat={(v) => (meta.u === "USD" ? fmtNum(v / 1e12, 1) + " T" : fmtNum(v, 1))} />
          <div className="legend">{data.data.map((s, i) => <span key={s.country} style={{ color: PALETTE[i % PALETTE.length] }}>■ {COUNTRIES[s.country]} {last(s) ? `(${last(s)!.t} : ${fmtV(last(s)!.v, meta.u)})` : "(n.d.)"}</span>)}</div>
          <div className="tiny faint">Source : Banque mondiale, World Development Indicators — données annuelles, publiées avec retard (souvent 1 à 2 ans).</div>
        </Panel>
      )}
    </>
  );
}
