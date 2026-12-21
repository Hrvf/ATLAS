# Changelog

## 0.1.0 — 2026-12-21

Première version fonctionnelle.

- **Audit** des projets de référence (licences, maintenance, compatibilité statique) et registre des fournisseurs de données.
- **Application PWA** React 19 + TypeScript + Vite : design OLED, barre d'onglets iPhone, barre latérale iPad, palette de commandes ⌘K, mode hors ligne, icône et écran de lancement originaux.
- **Modules** : cockpit, marchés, fiche actif avec graphique technique (20+ indicateurs, tracés), fondamentaux & ratios, Valuation Lab (DCF, FCFE, DDM, multiples, SOTP, DCF inversé, sensibilité, scénarios), screener à presets, portefeuille (TWR, MWR, risques, stress tests, CSV/JSON, sauvegarde chiffrée), paper trading, backtesting (Web Worker, Monte-Carlo), macro (courbes des taux, banques centrales, comparaisons Banque mondiale), actualités & calendrier, ATLAS Intelligence, Academy, 15 calculatrices, alertes & watchlists, réglages, sources.
- **Pipeline GitHub Actions** : yfinance (chiffré AES-256-GCM), SEC EDGAR, FRED, BCE, Banque mondiale, RSS officiels, GDELT ; conservation de la dernière valeur valide ; branche `data` orpheline ; déploiement Pages.
- **Tests** : 63 tests unitaires TypeScript, 9 tests pytest, test de bout en bout Playwright (110 vérifications, émulation iPhone/iPad, mode DÉMO).
