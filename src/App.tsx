import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { CommandPalette } from "./components/CommandPalette";
import { Clock, TickerTape } from "./components/Terminal";
import { Icon } from "./components/Icon";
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

interface NavItem {
  to: string;
  code: string; // terminal function code
  label: string;
  icon: string;
  color: string;
}

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Marchés",
    items: [
      { to: "", code: "HOME", label: "Cockpit", icon: "cockpit", color: "#FF9F0A" },
      { to: "markets", code: "MKT", label: "Marchés", icon: "markets", color: "#30D158" },
      { to: "screener", code: "EQS", label: "Screener", icon: "screener", color: "#0A84FF" },
      { to: "news", code: "NEWS", label: "Actualités & agenda", icon: "news", color: "#FF453A" },
      { to: "macro", code: "MACRO", label: "Macroéconomie", icon: "macro", color: "#64D2FF" },
    ],
  },
  {
    group: "Analyse",
    items: [
      { to: "valuation", code: "DCF", label: "Valorisation", icon: "valuation", color: "#30D158" },
      { to: "backtest", code: "BT", label: "Backtesting", icon: "backtest", color: "#5E5CE6" },
      { to: "ai", code: "AI", label: "ATLAS Intelligence", icon: "ai", color: "#BF5AF2" },
    ],
  },
  {
    group: "Personnel",
    items: [
      { to: "portfolio", code: "PORT", label: "Portefeuille", icon: "portfolio", color: "#0A84FF" },
      { to: "paper", code: "PAPER", label: "Paper trading", icon: "paper", color: "#FF9F0A" },
      { to: "alerts", code: "ALRT", label: "Watchlists & alertes", icon: "alerts", color: "#FF375F" },
    ],
  },
  {
    group: "Apprendre",
    items: [
      { to: "academy", code: "ACAD", label: "Academy", icon: "academy", color: "#FFD60A" },
      { to: "calc", code: "CALC", label: "Calculatrices", icon: "calc", color: "#8E8E93" },
    ],
  },
  {
    group: "Système",
    items: [
      { to: "sources", code: "SRC", label: "Sources & données", icon: "sources", color: "#40C8E0" },
      { to: "settings", code: "SET", label: "Réglages", icon: "settings", color: "#8E8E93" },
    ],
  },
];

const TAB_ROOTS = ["", "news", "markets", "portfolio", "more"];
const TAB_PATHS = ["", "news", "markets", "portfolio", "asset"];
const TITLES: Record<string, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.to, i.label])));
const CODES: Record<string, string> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.to, i.code])));
CODES.more = "MENU";
CODES.asset = "DES";
TITLES.more = "Fonctions";
TITLES.news = "Actualités";
TITLES.asset = "Actif";

/** iOS Settings-style grouped list of every section not in the tab bar. */
function More() {
  return (
    <div className="page">
      <div className="page-head">
        <h1>Fonctions</h1>
        <div className="sub">Tapez aussi le code dans la ligne de commande (ex. DCF, MACRO, AAPL).</div>
      </div>
      {NAV.map((g) => {
        const items = g.items.filter((i) => !TAB_PATHS.includes(i.to));
        if (!items.length) return null;
        return (
          <section key={g.group} className="ios-section">
            <div className="ios-section-title">{g.group}</div>
            <div className="ios-list">
              {items.map((i) => (
                <a key={i.to} className="ios-row" href={href(i.to)}>
                  <span className="fn-code">{i.code}</span>
                  <span className="lbl-main">{i.label}</span>
                  <Icon name="chev" size={14} stroke={2.4} className="chev" />
                </a>
              ))}
            </div>
          </section>
        );
      })}
      <p className="ios-foot">
        ATLAS Terminal — données gratuites, souvent différées. Outil d'étude personnel : aucune recommandation d'investissement, aucun ordre réel.
      </p>
    </div>
  );
}

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

export function App() {
  const route = useRoute();
  const settings = useSettings();
  const [palette, setPalette] = useState(false);
  const [scrolled, setScrolled] = useState(false);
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

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 28);
    h();
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, [route]);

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
    case "more":
      content = <More />;
      break;
    default:
      content = (
        <div className="empty">
          Page introuvable. <a href={href("")}>Retour au cockpit</a>
        </div>
      );
  }

  const active = (to: string) => (to === "" ? p === "" : p === to.split("?")[0]);

  const isRoot = TAB_ROOTS.includes(p);
  const title = p === "asset" ? (route.params[0] ?? "Actif") : (TITLES[p] ?? "ATLAS");
  const back = () => (history.length > 1 ? history.back() : navigate("more"));
  const tabs: { to: string; label: string; icon: string }[] = [
    { to: "", label: "HOME", icon: "cockpit" },
    { to: "news", label: "NEWS", icon: "news" },
    { to: "markets", label: "MKT", icon: "markets" },
    { to: "portfolio", label: "PORT", icon: "portfolio" },
  ];
  const moreActive = p === "more" || !TAB_PATHS.includes(p);

  return (
    <div className="app">
      <header className={`navbar ${scrolled ? "scrolled" : ""}`}>
        <div className="navbar-inner">
          {isRoot ? (
            <a className="wordmark" href={href("")} aria-label="ATLAS — accueil">
              ATLAS
            </a>
          ) : (
            <button className="nav-btn" onClick={back} aria-label="Retour">
              <Icon name="back" size={20} stroke={2.4} />
            </button>
          )}
          <button className="cmdline" onClick={() => setPalette(true)} aria-label="Recherche universelle et commandes (⌘K)">
            <span className="prompt">{CODES[p] ?? "›"}</span>
            <span className="ph">Ticker ou fonction…</span>
            <span className="go">GO</span>
          </button>
        </div>
        <TickerTape />
      </header>

      <div className="statusbar" aria-hidden="true">
        <span className="accent">{CODES[p] ?? "—"}</span>
        <span className="ellipsis">{title.toUpperCase()}</span>
        <Clock />
      </div>

      <main className="main">
        {settings.demo && (
          <div className="banner demo" style={{ marginBottom: 14 }} role="status">
            MODE DÉMO — toutes les valeurs affichées sont SIMULÉES. Désactivez-le dans <a href={href("settings")}>Réglages</a>.
          </div>
        )}
        <Page>{content}</Page>
      </main>

      <nav className="tabbar" aria-label="Navigation">
        <div className="tabbar-inner">
          {tabs.map((t) => (
            <a key={t.to} href={href(t.to)} className={`tab ${active(t.to) ? "active" : ""}`} aria-current={active(t.to) ? "page" : undefined}>
              <Icon name={t.icon} size={22} stroke={1.7} />
              {t.label}
            </a>
          ))}
          <a href={href("more")} className={`tab ${moreActive ? "active" : ""}`}>
            <Icon name="more" size={22} stroke={2.6} />
            MENU
          </a>
        </div>
      </nav>

      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
