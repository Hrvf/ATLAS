/** Terminal chrome: scrolling quote tape and session clock. Shows only published values. */
import { useEffect, useState } from "react";
import { fmtPct, fmtPrice } from "../core/format";
import { assetHref, href } from "../core/router";
import { useMarket, type MarketRow } from "../data/useMarket";

const ORDER = ["index", "rate", "commodity", "fx", "crypto"];

const short = (r: MarketRow) => (r.inst.n.length > 14 ? r.inst.s.replace(/^\^/, "").replace(/=X$|-USD$|=F$/, "") : r.inst.n);

export function TickerTape() {
  const m = useMarket();
  const rows = (m.data?.rows ?? []).filter((r) => r.inst.dash && r.last != null).sort((a, b) => ORDER.indexOf(a.inst.c) - ORDER.indexOf(b.inst.c));
  if (!rows.length) {
    return (
      <div className="tape">
        <div className="tape-static">
          {m.data?.locked ? (
            <a href={href("settings")}>COURS VERROUILLÉS — saisir la phrase de passe dans Réglages</a>
          ) : m.loading ? (
            <span>CHARGEMENT DES COURS…</span>
          ) : (
            <span>AUCUN COURS PUBLIÉ</span>
          )}
        </div>
      </div>
    );
  }
  const demo = rows.some((r) => r.status === "demo");
  const tag = demo ? "DÉMO" : rows.every((r) => r.status === "eod") ? "CLÔTURE" : "DIFFÉRÉ";
  const items = rows.map((r) => (
    <a key={r.inst.s} href={assetHref(r.inst.s)} className="tape-item" tabIndex={-1}>
      <b>{short(r)}</b> {fmtPrice(r.last)} <span className={r.changePct == null ? "" : r.changePct >= 0 ? "up" : "down"}>{fmtPct(r.changePct)}</span>
    </a>
  ));
  return (
    <div className="tape" aria-label="Bandeau des cours">
      <span className={`tape-tag ${demo ? "demo" : ""}`}>{tag}</span>
      <div className="tape-viewport">
        <div className="tape-track" style={{ animationDuration: `${Math.max(30, rows.length * 4)}s` }}>
          {items}
          <span aria-hidden="true" className="tape-dup">{items}</span>
        </div>
      </div>
    </div>
  );
}

export function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const paris = now.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const ny = now.toLocaleTimeString("fr-FR", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });
  return (
    <span className="clock-line">
      PAR {paris} · NY {ny}
    </span>
  );
}
