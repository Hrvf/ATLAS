import { Empty, Loading, Panel } from "../components/ui";
import { ago, fmtDate } from "../core/format";
import { useAsync } from "../core/hooks";
import { useSettings } from "../core/settings";
import { PROVIDERS } from "../data/registry";
import { loadManifest } from "../data/service";

const STATUS: Record<string, { cls: string; l: string }> = {
  ok: { cls: "eod", l: "OK" },
  stale: { cls: "stale", l: "Ancien (dernière version valide conservée)" },
  error: { cls: "unavailable", l: "Erreur" },
  skipped: { cls: "unavailable", l: "Non publié" },
};

export default function Sources() {
  const s = useSettings();
  const m = useAsync(() => loadManifest().catch(() => null), []);
  const man = m.data?.value;
  const entries = man ? Object.entries(man.datasets).sort((a, b) => a[0].localeCompare(b[0])) : [];
  return (
    <div className="page">
      <div className="page-head"><div><h1>Sources & état des données</h1><div className="sub">Transparence totale : d'où vient chaque donnée, quand elle a été récupérée, sous quelle licence, et ce qui manque.</div></div></div>
      {s.demo && <div className="banner warn">Mode DÉMO actif : les données affichées dans l'application sont simulées. Le tableau ci-dessous décrit les données réelles publiées.</div>}
      <Panel title="Jeux de données publiés par le pipeline" right={man ? <span className="tiny faint">Généré {fmtDate(man.generatedAt, true)} ({ago(man.generatedAt)})</span> : undefined} flush>
        {m.loading ? <Loading /> : !man ? (
          <Empty>Aucun manifeste publié : le workflow GitHub « Data » n'a pas encore tourné (ou l'appareil est hors ligne sans cache). Voir le README, section « Mise en route ».</Empty>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>Jeu de données</th><th>Statut</th><th>Fournisseur</th><th>Licence</th><th>Récupéré</th><th className="num">Éléments</th><th>Accès</th></tr></thead>
              <tbody>
                {entries.map(([k, e]) => (
                  <tr key={k}>
                    <td className="mono small">{k}</td>
                    <td><span className={`badge ${STATUS[e.status]?.cls ?? ""}`}>{STATUS[e.status]?.l ?? e.status}</span>{e.message && <div className="tiny faint">{e.message.slice(0, 160)}</div>}</td>
                    <td className="small">{e.provider}</td>
                    <td className="small">{e.license}</td>
                    <td className="small mono">{e.retrievedAt ? fmtDate(e.retrievedAt, true) : "—"}</td>
                    <td className="num">{e.count ?? "—"}</td>
                    <td className="small">{e.restricted ? (s.hasDataKey ? "Chiffré — déverrouillé" : "Chiffré — verrouillé") : "Public"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Statuts de fraîcheur affichés dans ATLAS">
        <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
          <span className="badge realtime">Temps réel</span><span className="badge delayed">Différé</span><span className="badge eod">Clôture</span><span className="badge historical">Historique</span><span className="badge stale">Ancien</span><span className="badge unavailable">Indisponible</span><span className="badge demo">DÉMO</span>
        </div>
        <p className="small muted">Une donnée « Ancien » est la dernière version valide conservée quand une source échoue ; sa date réelle est toujours affichée. ATLAS n'interpole ni ne fabrique de données manquantes.</p>
      </Panel>
      <Panel title="Registre des fournisseurs" flush>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th>Fournisseur</th><th>Utilisation</th><th>Couverture</th><th>Quota</th><th>Fréquence</th><th>Clé</th><th>Stockage / redistribution</th><th>Risques</th></tr></thead>
            <tbody>
              {PROVIDERS.map((p) => (
                <tr key={p.id}>
                  <td className="small"><a href={p.url} target="_blank" rel="noopener noreferrer">{p.name}</a></td>
                  <td className="small">{p.used}</td>
                  <td className="small">{p.coverage}</td>
                  <td className="small">{p.quota}</td>
                  <td className="small">{p.frequency}</td>
                  <td className="small">{p.key}</td>
                  <td className="small">{p.storage}</td>
                  <td className="small">{p.risk}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Attributions">
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li>Graphiques : TradingView Lightweight Charts™ — Copyright (c) 2025 TradingView, Inc. — Apache License 2.0 — <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">tradingview.com</a></li>
          <li>Données crypto : <a href="https://www.coingecko.com/" target="_blank" rel="noopener noreferrer">Data provided by CoinGecko</a></li>
          <li>Taux de change : Banque centrale européenne, via Frankfurter</li>
          <li>Macroéconomie : FRED®, Federal Reserve Bank of St. Louis ; OCDE ; BCE ; Banque mondiale (CC BY 4.0)</li>
          <li>États financiers US : U.S. Securities and Exchange Commission (EDGAR)</li>
          <li>Actualités : GDELT Project ; flux officiels Fed, BCE, BRI, SEC, FMI</li>
        </ul>
      </Panel>
    </div>
  );
}
