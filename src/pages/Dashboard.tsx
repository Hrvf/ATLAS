import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Heatmap, QuoteTile, DataNotice } from "../components/market";
import { Icon } from "../components/Icon";
import { Change, DataBadge, Empty, Loading, Panel } from "../components/ui";
import { ago, fmtDate, fmtPrice } from "../core/format";
import { useAsync, useLocalState, useNow } from "../core/hooks";
import { assetHref, href } from "../core/router";
import { EXCHANGES, sessionState } from "../data/markets";
import { getCalendar, getNews } from "../data/service";
import { useMarket } from "../data/useMarket";
import { checkAlertsAndNotify, evaluateAlerts, loadAlerts, loadWatchlists, type Triggered } from "../modules/alerts";

type WidgetId = "indices" | "rates" | "commodities" | "fx" | "crypto" | "clocks" | "movers" | "heatmap" | "news" | "calendar" | "watchlist";
const ALL: { id: WidgetId; label: string }[] = [
  { id: "watchlist", label: "Watchlist" },
  { id: "indices", label: "Indices" },
  { id: "clocks", label: "Places boursières" },
  { id: "rates", label: "Taux & volatilité" },
  { id: "commodities", label: "Matières premières" },
  { id: "fx", label: "Devises" },
  { id: "crypto", label: "Crypto" },
  { id: "movers", label: "Plus fortes variations" },
  { id: "heatmap", label: "Heatmap actions" },
  { id: "news", label: "Actualités" },
  { id: "calendar", label: "Agenda" },
];

export function Dashboard() {
  const m = useMarket();
  const now = useNow(30000);
  const [order, setOrder] = useLocalState<WidgetId[]>("dash:order", ALL.map((w) => w.id));
  const [hidden, setHidden] = useLocalState<WidgetId[]>("dash:hidden", []);
  const [edit, setEdit] = useState(false);
  const news = useAsync(getNews, []);
  const cal = useAsync(getCalendar, []);
  const wl = useAsync(loadWatchlists, []);
  const [alerts, setAlerts] = useState<Triggered[]>([]);

  useEffect(() => {
    if (!m.data) return;
    loadAlerts().then((a) => {
      const t = evaluateAlerts(a, m.data as NonNullable<typeof m.data>);
      setAlerts(t);
      checkAlertsAndNotify(t);
    });
  }, [m.data]);

  const rows = m.data?.rows ?? [];
  const byClass = (c: string) => rows.filter((r) => r.inst.c === c && r.inst.dash);
  const equities = useMemo(() => rows.filter((r) => r.inst.c === "equity" && r.changePct != null), [rows]);
  const movers = useMemo(() => [...equities].sort((a, b) => (b.changePct as number) - (a.changePct as number)), [equities]);
  const ids = [...order, ...ALL.map((w) => w.id).filter((id) => !order.includes(id))];

  const tiles = (list: typeof rows) => (list.length ? <div className="grid grid-tiles">{list.map((r) => <QuoteTile key={r.inst.s} r={r} />)}</div> : <Empty>Aucune donnée.</Empty>);

  const widgets: Record<WidgetId, ReactNode> = {
    indices: <Panel title="Indices" right={<a href={href("markets")} className="small">Tout voir</a>}>{tiles(byClass("index").filter((r) => r.inst.s !== "^VIX"))}</Panel>,
    rates: <Panel title="Taux & volatilité">{tiles([...byClass("rate"), ...rows.filter((r) => r.inst.s === "^VIX")])}</Panel>,
    commodities: <Panel title="Matières premières">{tiles(byClass("commodity"))}</Panel>,
    fx: <Panel title="Devises">{tiles(byClass("fx"))}</Panel>,
    crypto: <Panel title="Crypto">{tiles(byClass("crypto"))}</Panel>,
    clocks: (
      <Panel title="Places boursières" right={<span className="tiny faint">Horaires réguliers · jours fériés non gérés</span>}>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 6 }}>
          {EXCHANGES.map((ex) => {
            const s = sessionState(ex, now);
            const color = s.state === "open" ? "var(--up)" : s.state === "lunch" ? "var(--warn)" : "var(--text-3)";
            return (
              <div key={ex.id} className="clock">
                <span className="small muted">{ex.city}</span>
                <span className="num" style={{ fontSize: 18 }}>{s.local}</span>
                <span className="tiny" style={{ color }}>● {{ open: "Ouvert", closed: "Fermé", lunch: "Pause", weekend: "Week-end" }[s.state]} <span className="faint">{ex.open}–{ex.close}</span></span>
              </div>
            );
          })}
        </div>
      </Panel>
    ),
    movers: (
      <Panel title="Plus fortes variations (univers couvert)">
        {movers.length ? (
          <div className="grid grid-2">
            {[movers.slice(0, 6), movers.slice(-6).reverse()].map((list, k) => (
              <div key={k}>
                <div className="tiny faint" style={{ marginBottom: 4 }}>{k ? "Baisses" : "Hausses"}</div>
                <div className="table-wrap"><table className="t">
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.inst.s} className="click" onClick={() => (location.hash = assetHref(r.inst.s))}>
                        <td className="mono">{r.inst.s}</td>
                        <td className="ellipsis" style={{ maxWidth: 120 }}>{r.inst.n}</td>
                        <td className="num">{fmtPrice(r.last)}</td>
                        <td className="num"><Change value={r.changePct} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </div>
            ))}
          </div>
        ) : (
          <Empty>Variations indisponibles.</Empty>
        )}
      </Panel>
    ),
    heatmap: <Panel title="Heatmap — actions couvertes (variation de la dernière séance)"><Heatmap rows={equities} /></Panel>,
    news: (
      <Panel title="Actualités" right={news.data ? <DataBadge status={news.data.stale ? "stale" : "delayed"} date={news.data.value.generatedAt} provider="RSS institutionnels + GDELT" /> : undefined}>
        {news.loading ? <Loading /> : news.data?.value.items.length ? (
          <div className="col" style={{ gap: 2 }}>
            {news.data.value.items.slice(0, 8).map((n) => (
              <a key={n.url} href={n.url} target="_blank" rel="noopener noreferrer" className="row" style={{ flexWrap: "nowrap", padding: "6px 0", borderBottom: "1px solid var(--border)", color: "var(--text)" }}>
                <span className="tiny faint nowrap" style={{ width: 64 }}>{ago(n.published)}</span>
                <span className="ellipsis small" style={{ flex: 1 }}>{n.title}</span>
                <span className="tiny faint nowrap">{n.source}</span>
              </a>
            ))}
            <a href={href("news")} className="small" style={{ marginTop: 6 }}>Toutes les actualités</a>
          </div>
        ) : <Empty>Flux d'actualités non encore publié par le workflow de données.</Empty>}
      </Panel>
    ),
    calendar: (
      <Panel title="Agenda" right={<a href={href("news?tab=calendar")} className="small">Calendrier</a>}>
        {(() => {
          const earnings = rows.filter((r) => r.entry?.earningsDate && (r.entry.earningsDate as string) >= now.toISOString().slice(0, 10)).map((r) => ({ date: r.entry?.earningsDate as string, title: `Résultats ${r.inst.n}`, kind: "earnings" }));
          const ev = [...(cal.data?.value.events ?? []), ...earnings].filter((e) => e.date >= now.toISOString().slice(0, 10)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
          return ev.length ? (
            <div className="table-wrap"><table className="t"><tbody>{ev.map((e, i) => <tr key={i}><td className="mono small">{fmtDate(e.date)}</td><td className="small">{e.title}</td><td className="tiny faint">{e.kind === "earnings" ? "Résultats" : "Macro"}</td></tr>)}</tbody></table></div>
          ) : <Empty>Aucun événement à venir disponible (calendrier FRED ou dates de résultats non publiés).</Empty>;
        })()}
      </Panel>
    ),
    watchlist: (
      <Panel title={wl.data?.[0]?.name ?? "Watchlist"} right={<a href={href("alerts")} className="small">Gérer</a>}>
        {wl.data?.[0]?.symbols.length ? tiles(wl.data[0].symbols.map((s) => m.data?.bySymbol.get(s)).filter((x): x is NonNullable<typeof x> => !!x)) : <Empty>Watchlist vide — ajoutez des favoris depuis une fiche d'actif (★).</Empty>}
      </Panel>
    ),
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Cockpit</h1>
          <div className="sub">
            {now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            {m.data?.summaryAt && <> · cours mis à jour {ago(m.data.summaryAt)}</>}
          </div>
        </div>
        <div className="row">
          <button className="btn sm" onClick={() => m.reload()} aria-label="Actualiser"><Icon name="refresh" size={16} /> Actualiser</button>
          <button className={`btn sm ${edit ? "primary" : ""}`} onClick={() => setEdit(!edit)}>{edit ? "Terminer" : "Personnaliser"}</button>
        </div>
      </div>
      {m.data && <DataNotice m={m.data} />}
      {alerts.length > 0 && (
        <div className="banner warn small">
          <b>Alertes déclenchées :</b> {alerts.map((a) => a.message).join(" · ")} — <a href={href("alerts")}>gérer</a>
        </div>
      )}
      {m.error && <div className="banner err small">{m.error.message}</div>}
      {edit && (
        <Panel title="Widgets (ordre et visibilité)">
          <div className="col">
            {ids.map((id, i) => (
              <div key={id} className="row between" style={{ borderBottom: "1px solid var(--border)", paddingBottom: 4 }}>
                <label className="check"><input type="checkbox" checked={!hidden.includes(id)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== id) : [...hidden, id])} /> {ALL.find((w) => w.id === id)?.label}</label>
                <div className="row">
                  <button className="btn sm" disabled={i === 0} onClick={() => { const o = [...ids]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; setOrder(o); }} aria-label="Monter">↑</button>
                  <button className="btn sm" disabled={i === ids.length - 1} onClick={() => { const o = [...ids]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; setOrder(o); }} aria-label="Descendre">↓</button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {m.loading && !m.data ? <Loading label="Chargement des marchés…" /> : (
        <div className="grid grid-2">
          {ids.filter((id) => !hidden.includes(id)).map((id) => (
            <div key={id} className={["indices", "heatmap", "movers", "clocks", "watchlist"].includes(id) ? "span-2" : ""}>{widgets[id]}</div>
          ))}
        </div>
      )}
    </div>
  );
}
