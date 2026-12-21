/**
 * ATLAS Intelligence — builds a factual, sourced analysis dossier (Markdown + JSON)
 * and a professional prompt to paste into an AI assistant chosen by the user.
 * Only data actually available is included; missing data is listed explicitly, never invented.
 */
import type { History, Instrument, SummaryEntry } from "../data/types";
import type { Fundamentals } from "../fin/statements";
import { computeRatios, derived, growth } from "../fin/statements";
import { alignByDate, annualizedVolatility, beta, drawdowns, performanceOver, simpleReturns, sharpe } from "../fin/stats";

export type Focus = "complete" | "valuation" | "risk" | "beginner";

export interface CompanyInput {
  inst: Instrument | { s: string; n: string; c: string; cur: string; x?: string };
  summary?: SummaryEntry;
  history?: History | null;
  benchmark?: History | null;
  fundamentals?: Fundamentals | null;
  flags?: { level: string; text: string }[];
  news?: { title: string; url: string; source: string; published: string | null }[];
  userNotes?: string;
  generatedAt?: string;
}

export interface Dossier {
  kind: "company" | "portfolio";
  title: string;
  generatedAt: string;
  data: Record<string, unknown>;
  missing: string[];
  sources: { name: string; detail: string; date: string | null }[];
  markdown: string;
}

const pct = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? "n.d." : `${(x * 100).toFixed(d)} %`);
const num = (x: number | null | undefined, d = 2) => (x == null || !Number.isFinite(x) ? "n.d." : x.toLocaleString("fr-FR", { maximumFractionDigits: d }));
const big = (x: number | null | undefined) => {
  if (x == null || !Number.isFinite(x)) return "n.d.";
  const a = Math.abs(x);
  return a >= 1e9 ? `${(x / 1e9).toFixed(2)} Md` : a >= 1e6 ? `${(x / 1e6).toFixed(1)} M` : num(x, 0);
};

export function companyDossier(i: CompanyInput): Dossier {
  const now = i.generatedAt ?? new Date().toISOString();
  const missing: string[] = [];
  const sources: Dossier["sources"] = [];
  const md: string[] = [];
  const data: Record<string, unknown> = { symbol: i.inst.s, name: i.inst.n, currency: i.inst.cur, exchange: i.inst.x ?? null };
  md.push(`# Dossier d'analyse — ${i.inst.n} (${i.inst.s})`, "", `Généré par ATLAS Terminal le ${now.slice(0, 16).replace("T", " ")} UTC. Données factuelles uniquement ; les éléments manquants sont signalés.`, "");
  md.push("## 1. Identification", "", `| Champ | Valeur |`, `|---|---|`, `| Ticker | ${i.inst.s} |`, `| Nom | ${i.inst.n} |`, `| Classe | ${i.inst.c} |`, `| Devise de cotation | ${i.inst.cur} |`, `| Place | ${i.inst.x ?? "n.d."} |`);
  const info = i.summary?.info ?? {};
  for (const [k, l] of [["sector", "Secteur"], ["industry", "Industrie"], ["country", "Pays"]] as const) if (info[k]) md.push(`| ${l} | ${info[k]} |`);
  md.push("");

  // ---- Market data
  const h = i.history;
  if (h && h.bars.length > 20) {
    const closes = h.bars.map((b) => b.close);
    const pts = h.bars.map((b) => ({ time: b.time, value: b.close }));
    const lastBar = h.bars[h.bars.length - 1];
    const d = (y: number) => new Date(Date.parse(lastBar.time) - y * 365.25 * 864e5).toISOString().slice(0, 10);
    const r1 = simpleReturns(closes.slice(-253));
    const mk = {
      lastClose: lastBar.close,
      lastDate: lastBar.time,
      perf1m: performanceOver(pts, new Date(Date.parse(lastBar.time) - 30 * 864e5).toISOString().slice(0, 10)),
      perfYtd: performanceOver(pts, `${Number(lastBar.time.slice(0, 4)) - 1}-12-31`),
      perf1y: performanceOver(pts, d(1)),
      perf3y: performanceOver(pts, d(3)),
      perf5y: performanceOver(pts, d(5)),
      vol1y: annualizedVolatility(r1),
      sharpe1y: sharpe(r1, 0.02),
      maxDrawdown3y: drawdowns(closes.slice(-756)).maxDrawdown,
      high52: Math.max(...closes.slice(-252)),
      low52: Math.min(...closes.slice(-252)),
      beta1y: null as number | null,
    };
    if (i.benchmark?.bars.length) {
      const al = alignByDate(pts, i.benchmark.bars.map((b) => ({ time: b.time, value: b.close })));
      const b = beta(simpleReturns(al.a.slice(-253)), simpleReturns(al.b.slice(-253)));
      mk.beta1y = Number.isFinite(b) ? b : null;
    }
    data.market = mk;
    sources.push({ name: h.meta.provider, detail: `Cours quotidiens ${h.adjusted ? "ajustés (splits/dividendes)" : "non ajustés"}${h.meta.experimental ? " — API non officielle, expérimentale" : ""}`, date: lastBar.time });
    md.push("## 2. Marché et performance", "", `Dernière clôture : **${num(mk.lastClose)} ${i.inst.cur}** (${mk.lastDate}, statut : ${h.meta.status}).`, "");
    md.push("| Indicateur | Valeur |", "|---|---|", `| Performance 1 mois | ${pct(mk.perf1m)} |`, `| Performance YTD | ${pct(mk.perfYtd)} |`, `| Performance 1 an | ${pct(mk.perf1y)} |`, `| Performance 3 ans | ${pct(mk.perf3y)} |`, `| Performance 5 ans | ${pct(mk.perf5y)} |`, `| Volatilité annualisée 1 an | ${pct(mk.vol1y)} |`, `| Sharpe 1 an (rf 2 %) | ${num(mk.sharpe1y)} |`, `| Perte maximale 3 ans | ${pct(mk.maxDrawdown3y)} |`, `| Plus haut / plus bas 52 sem. | ${num(mk.high52)} / ${num(mk.low52)} |`, `| Bêta 1 an vs S&P 500 | ${num(mk.beta1y)} |`, "");
    if (h.meta.status === "demo") missing.push("ATTENTION : cours en mode DÉMO (simulés) — ne pas analyser comme des données réelles.");
  } else {
    missing.push("Historique de cours indisponible.");
    md.push("## 2. Marché et performance", "", "_Historique de cours indisponible._", "");
  }

  // ---- Fundamentals
  const f = i.fundamentals;
  if (f && f.years.length) {
    const ys = f.years.slice(-5);
    const lastY = ys[ys.length - 1];
    const prevY = ys.length > 1 ? ys[ys.length - 2] : undefined;
    const lines: [string, (y: (typeof ys)[number]) => number | null | undefined][] = [
      ["Chiffre d'affaires", (y) => y.revenue],
      ["Résultat brut", (y) => derived(y).grossProfit.value],
      ["EBIT", (y) => derived(y).ebit.value],
      ["EBITDA", (y) => derived(y).ebitda.value],
      ["Résultat net", (y) => y.netIncome],
      ["BPA dilué", (y) => y.epsDiluted],
      ["Flux de trésorerie opérationnel", (y) => y.cfo],
      ["Capex", (y) => y.capex],
      ["Free cash-flow", (y) => derived(y).fcf.value],
      ["Trésorerie", (y) => y.cash],
      ["Dette financière", (y) => y.totalDebt],
      ["Dette nette", (y) => derived(y).netDebt.value],
      ["Capitaux propres", (y) => y.equity],
    ];
    md.push("## 3. États financiers (exercices fiscaux)", "", `Source : ${f.source}${f.sourceUrl ? ` (${f.sourceUrl})` : ""}, récupéré le ${f.retrievedAt.slice(0, 10)}. Montants en devise de reporting.`, "");
    md.push(`| Ligne | ${ys.map((y) => `FY${y.fy}`).join(" | ")} |`, `|---|${ys.map(() => "---:").join("|")}|`);
    for (const [l, g] of lines) md.push(`| ${l} | ${ys.map((y) => (l === "BPA dilué" ? num(g(y)) : big(g(y)))).join(" | ")} |`);
    md.push("");
    md.push(`Croissance du CA (dernière année) : ${pct(growth(lastY.revenue, prevY?.revenue))}. Croissance du résultat net : ${pct(growth(lastY.netIncome, prevY?.netIncome))}.`, "");
    const price = (data.market as { lastClose?: number } | undefined)?.lastClose ?? i.summary?.last ?? null;
    const sameCur = !info.financialCurrency || info.financialCurrency === i.inst.cur;
    const ratios = computeRatios(lastY, prevY, sameCur ? { price, marketCap: typeof info.marketCap === "number" ? info.marketCap : null } : {});
    data.fundamentals = { source: f.source, retrievedAt: f.retrievedAt, years: ys };
    data.ratios = Object.fromEntries(ratios.map((r) => [r.key, r.value]));
    md.push(`## 4. Ratios (FY${lastY.fy}, calculés par ATLAS)`, "", "| Ratio | Valeur | Formule |", "|---|---:|---|");
    for (const r of ratios) md.push(`| ${r.label} | ${r.value == null ? "n.d." : r.format === "pct" ? pct(r.value) : r.format === "days" ? `${num(r.value, 0)} j` : `${num(r.value, 1)}x`} | ${r.formula} |`);
    if (!sameCur) md.push("", "_Les multiples de marché ne sont pas calculés : devise de reporting différente de la devise de cotation._");
    md.push("");
    sources.push({ name: f.source, detail: "États financiers annuels", date: f.retrievedAt.slice(0, 10) });
  } else {
    missing.push("États financiers indisponibles pour cet instrument (couverture ATLAS : SEC EDGAR pour les sociétés US ; Yahoo expérimental pour les autres si déverrouillé).");
    md.push("## 3. États financiers", "", "_Non disponibles dans ATLAS pour cet instrument._", "");
  }

  // ---- Consensus-free descriptive info (from Yahoo, when present)
  const extra = ["trailingPE", "forwardPE", "priceToBook", "dividendYieldCalc", "beta", "marketCap", "employees"].filter((k) => info[k] != null);
  if (extra.length) {
    md.push("## 5. Données descriptives complémentaires (Yahoo, expérimental)", "", ...extra.map((k) => `- ${k} : ${typeof info[k] === "number" ? num(info[k] as number) : info[k]}`), "");
    data.info = Object.fromEntries(extra.map((k) => [k, info[k]]));
  }

  if (i.flags?.length) {
    md.push("## 6. Signaux de risque détectés automatiquement", "", ...i.flags.map((f) => `- [${f.level}] ${f.text}`), "");
    data.riskFlags = i.flags;
  }
  if (i.news?.length) {
    md.push("## 7. Actualités récentes (titres et liens uniquement)", "", ...i.news.slice(0, 10).map((n) => `- ${n.published?.slice(0, 10) ?? "s.d."} — [${n.title.replace(/[[\]]/g, "")}](${n.url}) (${n.source})`), "");
    data.news = i.news.slice(0, 10);
  } else missing.push("Aucune actualité récente chargée.");
  if (i.userNotes?.trim()) {
    md.push("## 8. Hypothèses et notes de l'utilisateur", "", i.userNotes.trim(), "");
    data.userNotes = i.userNotes.trim();
  }
  md.push("## Données manquantes / limites", "", ...(missing.length ? missing.map((m) => `- ${m}`) : ["- Aucune signalée."]), "");
  md.push("## Sources", "", ...sources.map((s) => `- ${s.name} — ${s.detail} (date : ${s.date ?? "n.d."})`), "");
  return { kind: "company", title: `${i.inst.n} (${i.inst.s})`, generatedAt: now, data, missing, sources, markdown: md.join("\n") };
}

export interface PortfolioInput {
  name: string;
  base: string;
  positions: { symbol: string; name: string; quantity: number; value: number | null; weight: number | null; pnlPct: number | null; sector?: string; country?: string; currency: string }[];
  totals: { value: number; cash: number; invested: number };
  metrics?: Record<string, number | null>;
  generatedAt?: string;
}

export function portfolioDossier(p: PortfolioInput): Dossier {
  const now = p.generatedAt ?? new Date().toISOString();
  const md: string[] = [`# Dossier d'analyse — portefeuille « ${p.name} »`, "", `Généré par ATLAS Terminal le ${now.slice(0, 16).replace("T", " ")} UTC. Devise de référence : ${p.base}. Données stockées uniquement sur l'appareil de l'utilisateur.`, ""];
  md.push("## 1. Synthèse", "", `- Valeur totale : ${num(p.totals.value)} ${p.base}`, `- Liquidités : ${num(p.totals.cash)} ${p.base}`, `- Montant net investi : ${num(p.totals.invested)} ${p.base}`, "");
  md.push("## 2. Positions", "", "| Actif | Quantité | Valeur | Poids | +/- latente | Secteur | Pays | Devise |", "|---|---:|---:|---:|---:|---|---|---|");
  for (const x of p.positions) md.push(`| ${x.name} (${x.symbol}) | ${num(x.quantity, 4)} | ${num(x.value)} | ${pct(x.weight)} | ${pct(x.pnlPct)} | ${x.sector ?? "n.d."} | ${x.country ?? "n.d."} | ${x.currency} |`);
  md.push("");
  if (p.metrics) md.push("## 3. Indicateurs de risque et de performance", "", ...Object.entries(p.metrics).map(([k, v]) => `- ${k} : ${v == null ? "n.d." : num(v, 4)}`), "");
  const missing = p.positions.filter((x) => x.value == null).map((x) => `Cours indisponible pour ${x.symbol}`);
  md.push("## Données manquantes / limites", "", ...(missing.length ? missing.map((m) => `- ${m}`) : ["- Aucune signalée."]), "");
  return { kind: "portfolio", title: `Portefeuille ${p.name}`, generatedAt: now, data: { ...p }, missing, sources: [{ name: "ATLAS (saisie utilisateur + cours ATLAS)", detail: "Transactions locales", date: now.slice(0, 10) }], markdown: md.join("\n") };
}

const FOCUS: Record<Focus, string> = {
  complete: "une analyse fondamentale complète",
  valuation: "une analyse centrée sur la valorisation (DCF, multiples, scénarios)",
  risk: "une analyse centrée sur les risques (financiers, opérationnels, de marché, réglementaires)",
  beginner: "une analyse pédagogique accessible à un étudiant, en expliquant chaque notion",
};

export function buildPrompt(d: Dossier, focus: Focus = "complete"): string {
  const company = d.kind === "company";
  return [
    `Tu es un analyste financier senior (niveau CFA). Réalise ${FOCUS[focus]} ${company ? "de l'entreprise" : "du portefeuille"} décrit(e) dans le dossier ci-dessous, préparé par mon terminal personnel ATLAS.`,
    "",
    "Règles impératives :",
    "1. Appuie-toi d'abord sur les données du dossier ; cite la ligne ou la source utilisée pour chaque chiffre.",
    "2. Distingue clairement : FAITS (issus du dossier), ESTIMATIONS (tes calculs) et HYPOTHÈSES (tes suppositions).",
    "3. N'invente aucun chiffre. Si une donnée manque, dis-le et indique comment l'obtenir (rapport annuel, site investisseurs…).",
    "4. Si tu utilises des connaissances extérieures au dossier, signale-le et précise qu'elles peuvent être obsolètes.",
    "5. Ce n'est pas un conseil en investissement personnalisé : présente des scénarios et des points de vigilance, pas d'ordre d'achat/vente.",
    "",
    "Structure attendue :",
    ...(company
      ? [
          "- Résumé exécutif (5 lignes maximum)",
          "- Modèle économique et avantages concurrentiels (5 forces de Porter)",
          "- Analyse SWOT et PESTEL synthétiques",
          "- Analyse des états financiers : croissance, marges, cash-flow, bilan, rentabilité (ROE/ROIC)",
          "- Valorisation : multiples vs historique/pairs, DCF simplifié avec hypothèses explicites, scénarios pessimiste/central/optimiste",
          "- Risques principaux et signaux à surveiller (catalyseurs, prochaines publications)",
          "- Questions ouvertes à approfondir et données manquantes",
        ]
      : [
          "- Résumé exécutif",
          "- Diversification : concentration, secteurs, pays, devises",
          "- Risque : volatilité, pertes maximales, corrélations, scénarios de stress",
          "- Cohérence avec un horizon long terme d'étudiant (questions à se poser)",
          "- Pistes d'amélioration présentées comme options pédagogiques, sans recommandation personnalisée",
        ]),
    "",
    "Réponds en français, avec des tableaux quand c'est utile.",
    "",
    "=== DOSSIER ATLAS ===",
    d.markdown,
  ].join("\n");
}
