import { updateSettings } from "../core/settings";
import { fmtPct, fmtPrice } from "../core/format";
import { assetHref, href } from "../core/router";
import type { MarketRow, MarketState } from "../data/useMarket";
import { Sparkline } from "./Sparkline";
import { DataBadge } from "./ui";

/** Apple Stocks-style row: name / symbol + data status, sparkline, price and change pill. */
export function QuoteRow({ r, value }: { r: MarketRow; value?: number | null }) {
  const v = value === undefined ? r.changePct : value;
  const cls = v == null ? "" : v >= 0 ? "up" : "down";
  return (
    <a className="qrow" href={assetHref(r.inst.s)} aria-label={`${r.inst.n} ${fmtPrice(r.last)} ${fmtPct(r.changePct)}`}>
      <div style={{ minWidth: 0 }}>
        <div className="sym ellipsis">{r.inst.n}</div>
        <div className="nm">
          <span>{r.inst.s}</span>
          <DataBadge status={r.status} date={r.date} provider={r.provider} />
        </div>
      </div>
      <Sparkline data={r.spark} height={30} />
      <div className="rt">
        <span className="px">{r.last == null ? "—" : fmtPrice(r.last)}</span>
        <span className={`pill ${cls}`}>{v == null ? "—" : fmtPct(v)}</span>
      </div>
    </a>
  );
}

/** Grouped list of quote rows (inside a flush Panel or on its own). */
export function QuoteList({ rows, value }: { rows: MarketRow[]; value?: (r: MarketRow) => number | null | undefined }) {
  return (
    <div className="qlist">
      {rows.map((r) => (
        <QuoteRow key={r.inst.s} r={r} value={value ? (value(r) ?? null) : undefined} />
      ))}
    </div>
  );
}

export function DataNotice({ m }: { m: MarketState }) {
  if (m.locked)
    return (
      <div className="banner warn small">
        Les cours de marché sont publiés chiffrés (licence restrictive). <a href={href("settings")}>Saisissez votre phrase de passe</a> pour les déverrouiller sur cet appareil. Crypto et devises restent disponibles via des API publiques.
      </div>
    );
  if (m.noData)
    return (
      <div className="banner warn small">
        Aucun jeu de données de marché n'est encore publié (le workflow GitHub « Data refresh » n'a pas tourné ou le secret <code>ATLAS_DATA_KEY</code> est absent). Seules les sources navigateur (crypto, devises) sont actives. Voir <a href={href("sources")}>Sources & données</a>.{" "}
        <button className="btn sm" onClick={() => updateSettings({ demo: true })}>Découvrir en mode DÉMO (données simulées)</button>
      </div>
    );
  if (m.stale) return <div className="banner warn small">Hors ligne ou source en échec : dernières valeurs enregistrées affichées (voir la date de chaque cotation).</div>;
  return null;
}

/** Colour for a daily change in the heatmap. */
export function heatColor(x: number | null) {
  if (x == null) return "#2C2C2E";
  const k = Math.max(-1, Math.min(1, x / 0.03));
  return k >= 0 ? `rgba(48,209,88,${0.18 + 0.62 * k})` : `rgba(255,69,58,${0.18 + 0.62 * -k})`;
}

export function Heatmap({ rows }: { rows: MarketRow[] }) {
  const list = rows.filter((r) => r.changePct != null);
  if (!list.length) return <div className="empty">Pas de variations disponibles.</div>;
  return (
    <div className="heat">
      {list.map((r) => (
        <a key={r.inst.s} className="cell" href={assetHref(r.inst.s)} style={{ background: heatColor(r.changePct) }} title={`${r.inst.n} ${fmtPct(r.changePct)}`}>
          <b>{r.inst.s.replace(/\.(PA|DE|AS|SW|L|T|HK)$/, "")}</b>
          <span>{fmtPct(r.changePct, 1)}</span>
        </a>
      ))}
    </div>
  );
}
