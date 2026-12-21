import { useMemo, useState } from "react";
import { DataBadge, Empty, ErrorBox, Loading, Panel, Seg } from "../components/ui";
import { ago, fmtDate } from "../core/format";
import { useAsync } from "../core/hooks";
import { assetHref, navigate, useRoute } from "../core/router";
import { gdeltNews } from "../data/providers/browser";
import { getCalendar, getNews, loadSummary } from "../data/service";
import type { CalendarEvent, NewsItem } from "../data/types";

const KIND_LABEL: Record<CalendarEvent["kind"], string> = { macro: "Macro", earnings: "Résultats", "central-bank": "Banque centrale", dividend: "Dividende", other: "Autre" };

export default function News() {
  const route = useRoute();
  const tab = route.query.get("tab") === "calendar" ? "calendar" : "news";
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tab === "news" ? "Actualités" : "Calendrier"}</h1>
          <div className="sub">Titres, dates, sources et liens uniquement — les articles sont lus sur le site de l'éditeur. Aucune actualité n'est générée.</div>
        </div>
      </div>
      <Seg value={tab} onChange={(v) => navigate(v === "news" ? "news" : "news?tab=calendar")} options={[{ v: "news", l: "Actualités" }, { v: "calendar", l: "Calendrier" }]} />
      {tab === "news" ? <NewsList initialQ={route.query.get("q") ?? ""} /> : <Calendar />}
    </div>
  );
}

function NewsList({ initialQ }: { initialQ: string }) {
  const news = useAsync(getNews, []);
  const [q, setQ] = useState(initialQ);
  const [topic, setTopic] = useState("all");
  const [source, setSource] = useState("all");
  const [live, setLive] = useState<{ q: string; items: NewsItem[] } | null>(null);
  const [liveErr, setLiveErr] = useState("");
  const [busy, setBusy] = useState(false);
  const items = news.data?.value.items ?? [];
  const topics = useMemo(() => [...new Set(items.map((i) => i.topic))].sort(), [items]);
  const sources = useMemo(() => [...new Set(items.map((i) => i.source))].sort(), [items]);
  const nq = q.trim().toLowerCase();
  const filtered = items.filter((i) => (topic === "all" || i.topic === topic) && (source === "all" || i.source === source) && (!nq || i.title.toLowerCase().includes(nq) || i.tickers?.some((t) => t.toLowerCase() === nq)));

  const searchLive = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setLiveErr("");
    try {
      setLive({ q, items: await gdeltNews(q.trim(), 40) });
    } catch (e) {
      setLiveErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Panel title="Filtres" right={news.data ? <DataBadge status={news.data.stale ? "stale" : "delayed"} date={news.data.value.generatedAt} provider="RSS institutionnels + GDELT" /> : undefined}>
        <div className="form-grid">
          <label className="lbl"><span>Recherche (titre ou ticker)</span><input className="field" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && searchLive()} placeholder="ex. inflation, NVDA, BCE" /></label>
          <label className="lbl"><span>Thème</span><select className="field" value={topic} onChange={(e) => setTopic(e.target.value)}><option value="all">Tous</option>{topics.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="lbl"><span>Source</span><select className="field" value={source} onChange={(e) => setSource(e.target.value)}><option value="all">Toutes</option>{sources.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
        <button className="btn sm" style={{ marginTop: 8 }} disabled={!q.trim() || busy} onClick={searchLive}>{busy ? "Recherche…" : "Rechercher sur le web (GDELT, 7 jours)"}</button>
      </Panel>
      {liveErr && <ErrorBox error={liveErr} />}
      {live && (
        <Panel title={`GDELT — « ${live.q} » (${live.items.length})`} right={<DataBadge status="delayed" provider="GDELT Project" />}>
          <NewsRows items={live.items} />
          <div className="tiny faint">GDELT indexe des articles du monde entier ; la qualité des sources varie. Vérifiez toujours l'information à la source.</div>
        </Panel>
      )}
      {news.loading ? <Loading /> : news.error ? <ErrorBox error={news.error} /> : !items.length ? (
        <Empty>Aucun flux publié pour l'instant (le workflow « Data » crée data/p/news.json). La recherche GDELT ci-dessus fonctionne directement depuis l'appareil.</Empty>
      ) : (
        <Panel title={`Flux (${filtered.length})`}>
          <NewsRows items={filtered.slice(0, 200)} />
        </Panel>
      )}
    </>
  );
}

function NewsRows({ items }: { items: NewsItem[] }) {
  if (!items.length) return <Empty>Aucun résultat.</Empty>;
  return (
    <div className="col" style={{ gap: 0 }}>
      {items.map((n, i) => (
        <div key={n.url + i} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
          <a href={n.url} target="_blank" rel="noopener noreferrer nofollow">{n.title}</a>
          <div className="tiny faint">
            {n.source} · {n.published ? `${fmtDate(n.published, true)} (${ago(n.published)})` : "date inconnue"} · {n.topic}
            {n.tickers?.map((t) => <a key={t} href={assetHref(t)} style={{ marginLeft: 6 }}>{t}</a>)}
          </div>
        </div>
      ))}
    </div>
  );
}

function Calendar() {
  const cal = useAsync(getCalendar, []);
  const sum = useAsync(loadSummary, []);
  const [kind, setKind] = useState<"all" | CalendarEvent["kind"]>("all");
  const [past, setPast] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const events = useMemo(() => {
    const ev: CalendarEvent[] = [...(cal.data?.value.events ?? [])];
    const entries = sum.data?.value.entries ?? {};
    for (const e of Object.values(entries)) {
      if (e.status === "demo") continue;
      if (e.earningsDate && !ev.some((x) => x.kind === "earnings" && x.symbol === e.s)) ev.push({ date: e.earningsDate.slice(0, 10), title: `Résultats ${e.s}`, kind: "earnings", symbol: e.s, source: "Yahoo Finance (expérimental)" });
      if (e.exDividendDate) ev.push({ date: e.exDividendDate.slice(0, 10), title: `Détachement dividende ${e.s}`, kind: "dividend", symbol: e.s, source: "Yahoo Finance (expérimental)" });
    }
    return ev.filter((e) => (kind === "all" || e.kind === kind) && (past ? e.date < today : e.date >= today)).sort((a, b) => (past ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  }, [cal.data, sum.data, kind, past, today]);
  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const e of events.slice(0, 300)) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return [...m.entries()];
  }, [events]);
  return (
    <>
      <Panel title="Filtres" right={cal.data ? <DataBadge status={cal.data.stale ? "stale" : "historical"} date={cal.data.value.generatedAt} provider="FRED releases / Yahoo" /> : undefined}>
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          <Seg value={kind} onChange={setKind} options={[{ v: "all", l: "Tout" }, { v: "macro", l: "Macro" }, { v: "earnings", l: "Résultats" }, { v: "dividend", l: "Dividendes" }, { v: "central-bank", l: "Banques centrales" }]} />
          <label className="check small"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> Événements passés</label>
        </div>
        <div className="tiny faint" style={{ marginTop: 6 }}>Le calendrier macro provient de l'API FRED releases (clé gratuite optionnelle côté GitHub). Heures non garanties : vérifiez sur le site de l'institution. Les dates de résultats Yahoo sont des estimations susceptibles de changer.</div>
      </Panel>
      {cal.loading || sum.loading ? <Loading /> : !byDay.length ? (
        <Empty>Aucun événement disponible. Les événements apparaissent après l'exécution du workflow « Data » (et, pour les résultats d'entreprises, après le déverrouillage des données sous licence).</Empty>
      ) : (
        byDay.map(([d, evs]) => (
          <Panel key={d} title={fmtDate(d)}>
            {evs.map((e, i) => (
              <div key={i} className="row between" style={{ padding: "5px 0", borderBottom: "1px solid var(--border)" }}>
                <span>
                  <span className="badge">{KIND_LABEL[e.kind]}</span>{" "}
                  {e.symbol ? <a href={assetHref(e.symbol)}>{e.title}</a> : e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a> : e.title}
                </span>
                <span className="tiny faint">{e.time ?? ""} {e.country ?? ""} · {e.source}</span>
              </div>
            ))}
          </Panel>
        ))
      )}
    </>
  );
}
