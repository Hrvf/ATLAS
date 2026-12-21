import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Icon, Logo } from "./components/Icon";
import { Loading } from "./components/ui";
import { registerToast } from "./core/hooks";
import { href, navigate, useRoute } from "./core/router";
import { useSettings } from "./core/settings";
import { Dashboard } from "./pages/Dashboard";

const Markets = lazy(() => import("./pages/Markets"));
const Asset = lazy(() => import("./pages/Asset"));
const Screener = lazy(() => import("./pages/Screener"));
const Valuation = lazy(() => import("./pages/Valuation"));
const Portfolio = lazy(() => import("./pages/Portfolio"));
const Paper = lazy(() => import("./pages/Paper"));
const Backtest = lazy(() => import("./pages/Backtest"));
const Macro = lazy(() => import("./pages/Macro"));
const News = lazy(() => import("./pages/News"));
const Intelligence = lazy(() => import("./pages/Intelligence"));
const Academy = lazy(() => import("./pages/Academy"));
const Calculators = lazy(() => import("./pages/Calculators"));
const Alerts = lazy(() => import("./pages/Alerts"));
const Settings = lazy(() => import("./pages/Settings"));
const Sources = lazy(() => import("./pages/Sources"));

const NAV: { group: string; items: { to: string; label: string; icon: string; code: string }[] }[] = [
  {
    group: "Marchés",
    items: [
      { to: "", label: "Cockpit", icon: "cockpit", code: "HOME" },
      { to: "markets", label: "Marchés", icon: "markets", code: "MKT" },
      { to: "screener", label: "Screener", icon: "screener", code: "EQS" },
      { to: "news", label: "Actualités & agenda", icon: "news", code: "NEWS" },
      { to: "macro", label: "Macroéconomie", icon: "macro", code: "MACRO" },
    ],
  },
  {
    group: "Analyse",
    items: [
      { to: "valuation", label: "Valorisation", icon: "valuation", code: "DCF" },
      { to: "backtest", label: "Backtesting", icon: "backtest", code: "BT" },
      { to: "ai", label: "ATLAS Intelligence", icon: "ai", code: "AI" },
    ],
  },
  {
    group: "Personnel",
    items: [
      { to: "portfolio", label: "Portefeuille", icon: "portfolio", code: "PORT" },
      { to: "paper", label: "Paper trading", icon: "paper", code: "PAPER" },
      { to: "alerts", label: "Watchlists & alertes", icon: "alerts", code: "ALRT" },
    ],
  },
  {
    group: "Apprendre",
    items: [
      { to: "academy", label: "Academy", icon: "academy", code: "ACAD" },
      { to: "calc", label: "Calculatrices", icon: "calc", code: "CALC" },
    ],
  },
  {
    group: "Système",
    items: [
      { to: "sources", label: "Sources & données", icon: "sources", code: "SRC" },
      { to: "settings", label: "Réglages", icon: "settings", code: "SET" },
    ],
  },
];

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

export function App() {
  const route = useRoute();
  const settings = useSettings();
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const [toastMsg, setToast] = useState<string | null>(null);
  registerToast(setToast);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const typing = /input|textarea|select/i.test((e.target as HTMLElement)?.tagName ?? "");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => setMore(false), [route]);

  const p = route.path;
  let content: ReactNode;
  switch (p) {
    case "":
      content = <Dashboard />;
      break;
    case "markets":
      content = <Markets />;
      break;
    case "asset":
      content = <Asset symbol={route.params[0] ?? "^GSPC"} />;
      break;
    case "screener":
      content = <Screener />;
      break;
    case "valuation":
      content = <Valuation symbol={route.params[0]} />;
      break;
    case "portfolio":
      content = <Portfolio />;
      break;
    case "paper":
      content = <Paper />;
      break;
    case "backtest":
      content = <Backtest />;
      break;
    case "macro":
      content = <Macro />;
      break;
    case "news":
      content = <News />;
      break;
    case "ai":
      content = <Intelligence />;
      break;
    case "academy":
      content = <Academy />;
      break;
    case "calc":
      content = <Calculators />;
      break;
    case "alerts":
      content = <Alerts />;
      break;
    case "settings":
      content = <Settings />;
      break;
    case "sources":
      content = <Sources />;
      break;
    default:
      content = (
        <div className="empty">
          Page introuvable. <a href={href("")}>Retour au cockpit</a>
        </div>
      );
  }

  const active = (to: string) => (to === "" ? p === "" : p === to.split("?")[0]);

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Navigation principale">
        <a className="brand" href={href("")}>
          <Logo size={30} />
          <div>
            <div className="brand-name">ATLAS</div>
            <div className="brand-sub">Terminal</div>
          </div>
        </a>
        <button className="btn" style={{ justifyContent: "flex-start", margin: "0 0 6px" }} onClick={() => setPalette(true)}>
          <Icon name="search" size={16} /> Rechercher <span className="kbd" style={{ marginLeft: "auto" }}>⌘K</span>
        </button>
        {NAV.map((g) => (
          <div key={g.group}>
            <div className="nav-group">{g.group}</div>
            {g.items.map((it) => (
              <a key={it.to} href={href(it.to)} className={`nav-item ${active(it.to) ? "active" : ""}`} aria-current={active(it.to) ? "page" : undefined}>
                <Icon name={it.icon} size={18} />
                {it.label}
                <span className="code">{it.code}</span>
              </a>
            ))}
          </div>
        ))}
        <div style={{ marginTop: "auto", padding: "16px 10px 0" }} className="tiny faint">
          Données gratuites, souvent différées. Aucune recommandation d'investissement.
        </div>
      </nav>

      <main className="main">
        {settings.demo && (
          <div className="banner demo" style={{ marginBottom: 12 }} role="status">
            MODE DEMO — toutes les valeurs affichées sont SIMULÉES. Désactivez-le dans <a href={href("settings")}>Réglages</a>.
          </div>
        )}
        <Page>{content}</Page>
      </main>

      <nav className="tabbar" aria-label="Navigation">
        {[
          { to: "", label: "Cockpit", icon: "cockpit" },
          { to: "markets", label: "Marchés", icon: "markets" },
        ].map((t) => (
          <a key={t.to} href={href(t.to)} className={`tab ${active(t.to) ? "active" : ""}`}>
            <Icon name={t.icon} size={22} />
            {t.label}
          </a>
        ))}
        <button className="tab" onClick={() => setPalette(true)} aria-label="Recherche universelle">
          <Icon name="search" size={22} />
          Recherche
        </button>
        <a href={href("portfolio")} className={`tab ${active("portfolio") ? "active" : ""}`}>
          <Icon name="portfolio" size={22} />
          Portefeuille
        </a>
        <button className={`tab ${more ? "active" : ""}`} onClick={() => setMore((m) => !m)} aria-expanded={more}>
          <Icon name="more" size={22} />
          Plus
        </button>
      </nav>

      {more && (
        <div className="overlay" style={{ alignItems: "flex-end", paddingBottom: "calc(var(--tabbar-h) + var(--sab) + 8px)" }} onClick={() => setMore(false)}>
          <div className="palette" onClick={(e) => e.stopPropagation()} style={{ padding: 10 }}>
            <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
              {NAV.flatMap((g) => g.items)
                .filter((i) => !["", "markets", "portfolio"].includes(i.to))
                .map((i) => (
                  <button key={i.to} className="tile" style={{ minHeight: 76, alignItems: "center", justifyContent: "center", textAlign: "center" }} onClick={() => navigate(i.to)}>
                    <Icon name={i.icon} size={22} />
                    <span className="small">{i.label}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
