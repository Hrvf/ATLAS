/**
 * Universal search + terminal-style command palette (⌘K / Ctrl-K / "/").
 * Searches instruments (ticker, name, root ticker across exchanges), modules, countries,
 * glossary terms, and offers news / filings searches.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { navigate } from "../core/router";
import { UNIVERSE } from "../data/service";
import { GLOSSARY } from "../modules/academy/glossary";

export interface Command {
  code: string;
  label: string;
  to: string;
  keywords?: string;
}

export const COMMANDS: Command[] = [
  { code: "HOME", label: "Cockpit — tableau de bord", to: "", keywords: "dashboard accueil cockpit" },
  { code: "MKT", label: "Marchés — indices, heatmap", to: "markets", keywords: "marchés heatmap indices" },
  { code: "FX", label: "Devises", to: "markets?c=fx", keywords: "forex change devises" },
  { code: "CRYPTO", label: "Cryptomonnaies", to: "markets?c=crypto", keywords: "bitcoin ethereum" },
  { code: "CMDTY", label: "Matières premières", to: "markets?c=commodity", keywords: "or pétrole gaz commodities" },
  { code: "RATES", label: "Taux obligataires", to: "markets?c=rate", keywords: "obligations yields taux" },
  { code: "PORT", label: "Portefeuille personnel", to: "portfolio", keywords: "portfolio positions transactions" },
  { code: "PAPER", label: "Paper trading", to: "paper", keywords: "simulation ordres" },
  { code: "DCF", label: "Laboratoire de valorisation", to: "valuation", keywords: "valorisation dcf wacc ddm multiples" },
  { code: "SCREENER", label: "Screener actions & ETF", to: "screener", keywords: "filtre scan eqs" },
  { code: "BT", label: "Backtesting & Monte-Carlo", to: "backtest", keywords: "backtest stratégie quant" },
  { code: "MACRO", label: "Économie mondiale", to: "macro", keywords: "pib inflation chômage ecst" },
  { code: "ECO", label: "Calendrier économique", to: "news?tab=calendar", keywords: "calendrier agenda publications" },
  { code: "NEWS", label: "Actualités", to: "news", keywords: "news top" },
  { code: "AI", label: "ATLAS Intelligence — dossiers d'analyse", to: "ai", keywords: "ia claude chatgpt rapport" },
  { code: "ACAD", label: "ATLAS Academy", to: "academy", keywords: "cours formation glossaire quiz" },
  { code: "CALC", label: "Calculatrices financières", to: "calc", keywords: "van tri capm duration emprunt" },
  { code: "ALRT", label: "Watchlists & alertes", to: "alerts", keywords: "alertes favoris watchlist" },
  { code: "SRC", label: "Sources & état des données", to: "sources", keywords: "fraîcheur fournisseurs licences" },
  { code: "SET", label: "Réglages", to: "settings", keywords: "paramètres clés sauvegarde" },
];

interface Result {
  key: string;
  code: string;
  label: string;
  hint?: string;
  to: string;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function search(q: string): Result[] {
  const raw = q.trim();
  if (!raw) return COMMANDS.slice(0, 10).map((c) => ({ key: c.code, code: c.code, label: c.label, to: c.to }));
  const n = norm(raw);
  const up = raw.toUpperCase();
  const out: Result[] = [];
  const cmd = COMMANDS.filter((c) => c.code === up || c.code.startsWith(up) || norm(c.label).includes(n) || (c.keywords && norm(c.keywords).includes(n)));
  // instruments: exact ticker, root ticker (MC → MC.PA), name contains
  const scored = UNIVERSE.map((i) => {
    const root = i.s.split(".")[0].replace(/^\^/, "");
    let score = 0;
    if (i.s.toUpperCase() === up) score = 100;
    else if (root.toUpperCase() === up) score = 90;
    else if (i.s.toUpperCase().startsWith(up)) score = 70;
    else if (norm(i.n).startsWith(n)) score = 60;
    else if (norm(i.n).includes(n)) score = 40;
    return { i, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
  if (cmd.find((c) => c.code === up)) out.push(...cmd.filter((c) => c.code === up).map((c) => ({ key: c.code, code: c.code, label: c.label, to: c.to })));
  for (const { i } of scored) out.push({ key: i.s, code: i.s, label: i.n, hint: `${i.x} · ${i.cur}`, to: `asset/${encodeURIComponent(i.s)}` });
  for (const c of cmd) if (!out.find((o) => o.key === c.code)) out.push({ key: c.code, code: c.code, label: c.label, to: c.to });
  const countries: Record<string, string> = { france: "FR", "zone euro": "EA", "etats-unis": "US", usa: "US", "royaume-uni": "GB", allemagne: "DE", chine: "CN", japon: "JP", inde: "IN", canada: "CA", suisse: "CH", italie: "IT", espagne: "ES", bresil: "BR" };
  for (const [name, code] of Object.entries(countries)) if (name.startsWith(n) && n.length >= 3) out.push({ key: `c:${code}`, code: code, label: `Macroéconomie — ${name}`, to: `macro?country=${code}` });
  const macroWords = ["pib", "inflation", "chomage", "taux directeur", "courbe des taux", "dette publique", "balance commerciale", "masse monetaire", "production industrielle"];
  for (const w of macroWords) if (w.startsWith(n) && n.length >= 3) out.push({ key: `m:${w}`, code: "MACRO", label: `Indicateur : ${w}`, to: `macro?q=${encodeURIComponent(w)}` });
  for (const g of GLOSSARY.filter((g) => n.length >= 3 && (norm(g.fr).includes(n) || norm(g.en).includes(n))).slice(0, 4)) out.push({ key: `g:${g.fr}`, code: "DEF", label: `${g.fr} / ${g.en}`, hint: "Glossaire", to: `academy?term=${encodeURIComponent(g.fr)}` });
  if (raw.length >= 2) {
    out.push({ key: "news", code: "NEWS", label: `Actualités : « ${raw} »`, to: `news?q=${encodeURIComponent(raw)}` });
    out.push({ key: "filings", code: "10-K", label: `Rapports financiers SEC : « ${raw} »`, to: `ext:https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(raw)}` });
  }
  return out.slice(0, 24);
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => search(q), [q]);
  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
      setTimeout(() => input.current?.focus(), 30);
    }
  }, [open]);
  useEffect(() => setSel(0), [q]);
  if (!open) return null;
  const go = (r: Result) => {
    onClose();
    if (r.to.startsWith("ext:")) window.open(`https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(q)}`, "_blank", "noopener");
    else navigate(r.to);
  };
  return (
    <div className="overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Recherche universelle">
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          placeholder="Ticker, entreprise, commande (AAPL, MC, PORT, DCF…)"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(results.length - 1, s + 1)));
            if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
            if (e.key === "Enter" && results[sel]) go(results[sel]);
          }}
          aria-label="Rechercher"
        />
        <div className="results" role="listbox">
          {results.map((r, i) => (
            <div key={r.key} role="option" aria-selected={i === sel} className={`item ${i === sel ? "sel" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => go(r)}>
              <span className="code">{r.code}</span>
              <span className="ellipsis" style={{ flex: 1 }}>
                {r.label}
              </span>
              {r.hint && <span className="faint small nowrap">{r.hint}</span>}
            </div>
          ))}
          {!results.length && <div className="item faint">Aucun résultat dans l'univers couvert ({UNIVERSE.length} instruments).</div>}
        </div>
        <div className="row small faint" style={{ padding: "8px 14px", borderTop: "1px solid var(--border)" }}>
          <span className="kbd">↑↓</span> naviguer <span className="kbd">⏎</span> ouvrir <span className="kbd">esc</span> fermer
          <span style={{ marginLeft: "auto" }}>{UNIVERSE.length} instruments couverts</span>
        </div>
      </div>
    </div>
  );
}
