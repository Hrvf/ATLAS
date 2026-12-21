import { useMemo, useState } from "react";
import { DataBadge, Empty, ErrorBox, Loading, Panel, Seg } from "../components/ui";
import { ago } from "../core/format";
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
          <div className="sub">Titres, sources et liens uniquement — l'article se lit chez l'éditeur. Aucune actualité n'est générée.</div>
        </div>
      </div>
      <Seg value={tab} onChange={(v) => navigate(v === "news" ? "news" : "news?tab=calendar")} options={[{ v: "news", l: "Actualités" }, { v: "calendar", l: "Calendrier" }]} />
      {tab === "news" ? <NewsList initialQ={route.query.get("q") ?? ""} /> : <Calendar />}
    </div>
  );
}

/** "Aujourd'hui", "Hier" or a long French date, for day section headers. */
function dayLabel(iso: string | null): string {
  if (!iso) return "Date inconnue";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date inconnue";
  const key = (x: Date) => x.toLocaleDateString("fr-FR");
  const now = new Date();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (key(d) === key(now)) return "Aujourd'hui";
  if (key(d) === key(y)) return "Hier";
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}

function groupByDay(items: NewsItem[]): [string, NewsItem[]][] {
  const sorted = [...items].sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  const m = new Map<string, NewsItem[]>();
  for (const n of sorted) {
    const k = dayLabel(n.published);
    m.set(k, [...(m.get(k) ?? []), n]);
  }
  return [...m.entries()];
}

const PAGE = 40;

const isFrench = (n: NewsItem) => n.lang === "fr";

/** Opens the original article through Google Translate (machine translation, done by Google, not by ATLAS). */
const translateUrl = (url: string) => `https://translate.google.com/translate?sl=auto&tl=fr&u=${encodeURIComponent(url)}`;

function NewsList({ initialQ }: { initialQ: string }) {
  const news = useAsync(getNews, []);
  const [q, setQ] = useState(initialQ);
  const [topic, setTopic] = useState("all");
  const [source, setSource] = useState("all");
  const [lang, setLang] = useState<"fr" | "all">("fr");
  const [shown, setShown] = useState(PAGE);
  const [live, setLive] = useState<{ q: string; items: NewsItem[] } | null>(null);
  const [liveErr, setLiveErr] = useState("");
  const [busy, setBusy] = useState(false);
  const allItems = news.data?.value.items ?? [];
  const frCount = allItems.filter(isFrench).length;
  const items = lang === "fr" ? allItems.filter(isFrench) : allItems;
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
      <input
        className="field search"
        type="search"
        enterKeyHint="search"
        aria-label="Rechercher dans les actualités"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setShown(PAGE);
        }}
        onKeyDown={(e) => e.key === "Enter" && searchLive()}
        placeholder="Rechercher : inflation, NVDA, BCE…"
      />
      {q.trim() && (
        <button className="btn sm" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={searchLive}>
          {busy ? "Recherche…" : `Chercher « ${q.trim()} » dans la presse francophone (GDELT, 7 j)`}
        </button>
      )}
      <Seg label="Langue" value={lang} onChange={(v) => { setLang(v); setTopic("all"); setSource("all"); setShown(PAGE); }} options={[{ v: "fr", l: `En français (${frCount})` }, { v: "all", l: `Toutes (${allItems.length})` }]} />
      {topics.length > 1 && (
        <div className="hscroll" role="group" aria-label="Thèmes">
          {["all", ...topics].map((t) => (
            <button key={t} className={`chip ${topic === t ? "on" : ""}`} onClick={() => { setTopic(t); setShown(PAGE); }}>
              {t === "all" ? "Tout" : t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      )}
      {sources.length > 1 && (
        <select className="field" aria-label="Source" value={source} onChange={(e) => { setSource(e.target.value); setShown(PAGE); }}>
          <option value="all">Toutes les sources ({sources.length})</option>
          {sources.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      )}

      {liveErr && <ErrorBox error={liveErr} />}
      {live && (
        <section className="ios-section">
          <div className="ios-section-title row between" style={{ flexWrap: "nowrap" }}>
            <span>Web · « {live.q} » · {live.items.length}</span>
            <button className="btn ghost sm" onClick={() => setLive(null)}>Fermer</button>
          </div>
          <NewsRows items={live.items} />
          <div className="ios-foot">Résultats GDELT (sources francophones du monde entier, qualité variable). Vérifiez toujours l'information à la source.</div>
        </section>
      )}

      {news.loading ? <Loading /> : news.error ? <ErrorBox error={news.error} /> : lang === "fr" && allItems.length > 0 && !frCount ? (
        <Empty>Aucun titre en français dans le flux publié actuellement : les sources francophones arrivent au prochain passage du workflow « Data refresh ». En attendant, choisissez « Toutes » (chaque titre anglais a un lien « Traduire »).</Empty>
      ) : !items.length ? (
        <Empty>Aucun flux publié pour l'instant (le workflow « Data » crée data/p/news.json). La recherche web ci-dessus fonctionne directement depuis l'appareil.</Empty>
      ) : !filtered.length ? (
        <Empty>Aucun titre ne correspond. Essayez la recherche web.</Empty>
      ) : (
        <>
          <div className="row between" style={{ padding: "0 4px" }}>
            <span className="tiny faint">{filtered.length} titres · mis à jour {ago(news.data?.value.generatedAt ?? null)}</span>
            {news.data && <DataBadge status={news.data.stale ? "stale" : "delayed"} date={news.data.value.generatedAt} provider="RSS institutionnels + GDELT" />}
          </div>
          {groupByDay(filtered.slice(0, shown)).map(([day, list]) => (
            <section key={day} className="ios-section">
              <div className="ios-section-title">{day}</div>
              <NewsRows items={list} />
            </section>
          ))}
          {filtered.length > shown && (
            <button className="btn" onClick={() => setShown(shown + PAGE)}>Afficher plus ({filtered.length - shown})</button>
          )}
        </>
      )}
    </>
  );
}

function NewsRows({ items }: { items: NewsItem[] }) {
  if (!items.length) return <Empty>Aucun résultat.</Empty>;
  return (
    <div className="news-list">
      {items.map((n, i) => (
        <article key={n.url + i} className="news-row">
          <a className="news-link" href={n.url} target="_blank" rel="noopener noreferrer nofollow">
            <div className="news-meta">
              <span className="news-time">{n.published ? new Date(n.published).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "--:--"}</span>
              <span className="news-src">{n.source.toUpperCase()}</span>
              <span>{n.published ? ago(n.published) : "date inconnue"}</span>
            </div>
            <div className="news-title">{n.title}</div>
          </a>
          <div className="news-tags">
            {!isFrench(n) && (
              <a className="badge delayed" href={translateUrl(n.url)} target="_blank" rel="noopener noreferrer nofollow" title="Ouvre l'article traduit automatiquement par Google Traduction">
                EN · Traduire en français
              </a>
            )}
            <span className="badge">{n.topic.charAt(0).toUpperCase() + n.topic.slice(1)}</span>
            {n.country && <span className="badge">{n.country}</span>}
            {n.tickers?.map((t) => <a key={t} className="badge calc" href={assetHref(t)}>{t}</a>)}
          </div>
        </article>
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
          <section key={d} className="ios-section">
            <div className="ios-section-title">{dayLabel(d + "T12:00:00")}</div>
            <div className="news-list">
              {evs.map((e, i) => (
                <div key={i} className="news-row">
                  <div className="news-meta">
                    <span className="news-src">{KIND_LABEL[e.kind]}</span>
                    <span>{[e.time, e.country, e.source].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="news-title">
                    {e.symbol ? <a href={assetHref(e.symbol)}>{e.title}</a> : e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a> : e.title}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}
