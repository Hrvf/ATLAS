import { useRef, useState } from "react";
import { Panel, PctField } from "../components/ui";
import { toast, useAsync } from "../core/hooks";
import { href } from "../core/router";
import { updateSettings, useSettings } from "../core/settings";
import { decryptBackup, encryptBackup } from "../data/crypto";
import { loadManifest, lockData, unlockData, UNIVERSE } from "../data/service";
import { downloadText, exportAll, importAll } from "../storage/backup";
import { clearStore, PERSONAL_STORES } from "../storage/db";

const BASES = ["EUR", "USD", "GBP", "CHF", "JPY", "CAD"];

export default function SettingsPage() {
  const s = useSettings();
  const manifest = useAsync(() => loadManifest().catch(() => null), []);
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [tdKey, setTdKey] = useState("");
  const [bkPass, setBkPass] = useState("");
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const fileRef = useRef<HTMLInputElement>(null);
  const hasEncrypted = !!manifest.data?.value?.keyinfo;
  const persisted = useAsync(async () => (navigator.storage?.persisted ? navigator.storage.persisted() : null), []);

  const unlock = async () => {
    setBusy(true);
    try {
      const ok = await unlockData(pass);
      if (ok) {
        await updateSettings({ hasDataKey: true });
        setPass("");
        toast("Données déverrouillées sur cet appareil.");
      } else toast("Phrase secrète incorrecte.");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const doExport = async (encrypted: boolean) => {
    const data = JSON.stringify(await exportAll());
    const date = new Date().toISOString().slice(0, 10);
    if (encrypted) {
      if (bkPass.length < 10) return toast("Phrase de sauvegarde : 10 caractères minimum.");
      downloadText(`atlas-backup-${date}.atlasenc.json`, await encryptBackup(bkPass, data));
    } else downloadText(`atlas-backup-${date}.json`, data);
    toast("Sauvegarde exportée (fichier téléchargé).");
  };

  const doImport = async (f: File) => {
    try {
      if (f.size > 50 * 1024 * 1024) throw new Error("Fichier trop volumineux.");
      let text = await f.text();
      const obj = JSON.parse(text);
      if (obj?.format === "atlas-backup-encrypted") {
        if (!bkPass) throw new Error("Ce fichier est chiffré : saisissez d'abord la phrase de sauvegarde.");
        text = await decryptBackup(bkPass, text);
      }
      const n = await importAll(JSON.parse(text), mode);
      toast(`${n} enregistrement(s) importé(s). Rechargement…`);
      setTimeout(() => location.reload(), 900);
    } catch (e) {
      toast(`Import impossible : ${(e as Error).message}`);
    }
  };

  const wipe = async () => {
    if (!confirm("Effacer TOUTES vos données personnelles de cet appareil (portefeuilles, transactions, alertes, paper trading, réglages) ? Exportez une sauvegarde avant.")) return;
    if (prompt("Tapez EFFACER pour confirmer") !== "EFFACER") return;
    for (const st of [...PERSONAL_STORES, "cache" as const]) await clearStore(st);
    localStorage.clear();
    location.reload();
  };

  return (
    <div className="page">
      <div className="page-head"><div><h1>Réglages</h1><div className="sub">Tout est stocké localement sur cet appareil (IndexedDB). Rien n'est envoyé à un serveur ATLAS — il n'y en a pas.</div></div></div>

      <div className="grid grid-2">
        <Panel title="Mode de données">
          <label className="check"><input type="checkbox" checked={s.demo} onChange={(e) => updateSettings({ demo: e.target.checked })} /> Mode DÉMO (données simulées, clairement signalées)</label>
          <p className="small muted">Le mode DÉMO sert à découvrir l'interface sans données publiées. Les cours, courbes et états financiers y sont <b>fictifs</b> et marqués « DÉMO » partout ; ils ne doivent jamais servir à une décision.</p>
        </Panel>
        <Panel title="Préférences">
          <div className="form-grid">
            <label className="lbl"><span>Devise de référence</span><select className="field" value={s.baseCurrency} onChange={(e) => updateSettings({ baseCurrency: e.target.value })}>{BASES.map((b) => <option key={b}>{b}</option>)}</select></label>
            <PctField label="Taux sans risque (Sharpe, Sortino)" value={s.riskFree} onChange={(v) => Number.isFinite(v) && updateSettings({ riskFree: v })} />
            <label className="lbl"><span>Indice de référence</span><select className="field" value={s.defaultBenchmark} onChange={(e) => updateSettings({ defaultBenchmark: e.target.value })}>{UNIVERSE.filter((i) => i.c === "index" || i.c === "etf").map((i) => <option key={i.s} value={i.s}>{i.n}</option>)}</select></label>
          </div>
        </Panel>
      </div>

      <Panel title="Données de marché sous licence (bundle chiffré)">
        <p className="small">Les cours Yahoo Finance ne peuvent pas être republiés en clair. Le workflow GitHub les chiffre (AES-256-GCM) avec votre phrase secrète <span className="mono">ATLAS_DATA_KEY</span> ; seul un appareil qui connaît cette phrase peut les lire.</p>
        {s.hasDataKey ? (
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <span className="badge eod">Déverrouillé sur cet appareil</span>
            <button className="btn sm" onClick={async () => { await lockData(); await updateSettings({ hasDataKey: false }); toast("Clé supprimée de cet appareil."); }}>Verrouiller (oublier la clé)</button>
          </div>
        ) : hasEncrypted ? (
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input className="field" type="password" style={{ maxWidth: 280 }} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Phrase secrète ATLAS_DATA_KEY" autoComplete="current-password" aria-label="Phrase secrète" />
            <button className="btn primary" disabled={!pass || busy} onClick={unlock}>{busy ? "Vérification…" : "Déverrouiller"}</button>
          </div>
        ) : (
          <p className="small muted">Aucun bundle chiffré publié pour l'instant. Suivez le README : créer le secret <span className="mono">ATLAS_DATA_KEY</span> puis lancer le workflow « Data ».</p>
        )}
        <p className="tiny faint">La clé dérivée (PBKDF2, 210 000 itérations) est stockée non exportable dans IndexedDB ; la phrase elle-même n'est jamais enregistrée.</p>
      </Panel>

      <Panel title="Clé API personnelle (facultative)">
        <p className="small">Twelve Data (offre gratuite, 800 requêtes/jour) complète l'historique des actifs absents du bundle. Créez votre clé sur twelvedata.com. Elle est stockée uniquement sur cet appareil et n'est envoyée qu'à api.twelvedata.com.</p>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <input className="field" type="password" style={{ maxWidth: 280 }} value={tdKey} onChange={(e) => setTdKey(e.target.value.trim())} placeholder={s.apiKeys.twelvedata ? "•••••• (enregistrée)" : "Clé Twelve Data"} aria-label="Clé Twelve Data" autoComplete="off" />
          <button className="btn" disabled={!/^[A-Za-z0-9]{16,64}$/.test(tdKey)} onClick={async () => { await updateSettings({ apiKeys: { ...s.apiKeys, twelvedata: tdKey } }); setTdKey(""); toast("Clé enregistrée sur l'appareil."); }}>Enregistrer</button>
          {s.apiKeys.twelvedata && <button className="btn ghost" onClick={() => updateSettings({ apiKeys: { ...s.apiKeys, twelvedata: undefined } })}>Supprimer</button>}
        </div>
        <p className="tiny faint">Une clé stockée dans le navigateur reste lisible par quelqu'un qui a accès à votre appareil déverrouillé. N'utilisez que des clés gratuites, sans moyen de paiement associé.</p>
      </Panel>

      <Panel title="Sauvegarde & restauration">
        <p className="small">Exporte portefeuilles, transactions, watchlists, alertes, paper trading et réglages (sans clés). Enregistrez le fichier dans Fichiers / iCloud Drive.</p>
        <div className="form-grid">
          <label className="lbl"><span>Phrase de sauvegarde (pour chiffrer / déchiffrer)</span><input className="field" type="password" value={bkPass} onChange={(e) => setBkPass(e.target.value)} autoComplete="new-password" /></label>
          <label className="lbl"><span>Mode d'import</span><select className="field" value={mode} onChange={(e) => setMode(e.target.value as "merge")}><option value="merge">Fusionner</option><option value="replace">Remplacer</option></select></label>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <button className="btn primary" onClick={() => doExport(true)}>Exporter chiffré</button>
          <button className="btn" onClick={() => doExport(false)}>Exporter en clair (JSON)</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Importer…</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
        </div>
        <p className="tiny faint">Safari peut effacer les données d'un site non utilisé pendant 7 jours s'il n'est pas installé sur l'écran d'accueil. Installez ATLAS et exportez régulièrement. Stockage persistant : {persisted.data == null ? "inconnu" : persisted.data ? "accordé" : "non accordé"}.</p>
        {persisted.data === false && <button className="btn sm" onClick={async () => toast((await navigator.storage.persist()) ? "Stockage persistant accordé." : "Refusé par le navigateur.")}>Demander le stockage persistant</button>}
      </Panel>

      <div className="grid grid-2">
        <Panel title="À propos">
          <p className="small">ATLAS Terminal — terminal financier personnel, open source (MIT). Graphiques : TradingView Lightweight Charts™ (Apache-2.0). <a href={href("sources")}>Sources, licences et état des données</a>.</p>
          <p className="tiny faint">Outil d'information et d'apprentissage. Ne constitue pas un conseil en investissement. N'envoie jamais d'ordre réel.</p>
        </Panel>
        <Panel title="Zone de danger">
          <button className="btn danger" onClick={wipe}>Effacer toutes mes données locales</button>
        </Panel>
      </div>
    </div>
  );
}
