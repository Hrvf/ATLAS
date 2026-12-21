# ATLAS Terminal — Personal Financial Intelligence System

Terminal financier personnel, gratuit (0 €/mois), installable sur iPhone et iPad (PWA), hébergé sur GitHub Pages et alimenté par GitHub Actions. Inspiré par l'ergonomie des terminaux professionnels — **sans en copier le code, les logos ni les données**.

> Outil d'information et d'apprentissage. Ce n'est pas un conseil en investissement. ATLAS n'envoie **jamais** d'ordre réel.

## Ce que contient ATLAS

| Module | Contenu |
|---|---|
| Cockpit | Indices, taux, matières premières, devises, crypto, VIX, sparklines, heatmap, plus fortes hausses/baisses, actualités, agenda, horloges des places, statut des marchés, watchlist, widgets réordonnables/masquables |
| Recherche universelle | Palette de commandes (⌘K ou `/`) : tickers (AAPL, NVDA…), noms (MC → LVMH), commandes (PORT, MACRO, DCF, NEWS, SCREENER, FX, ECO…), pays, glossaire |
| Fiche actif | Graphique Lightweight Charts™ (bougies/ligne/aire, volumes, log, timeframes J/S/M, 20+ indicateurs, tracés : tendances, niveaux, notes, mesure), comparaison, performances, risques, pairs, fondamentaux, actualités |
| Fondamentaux | Compte de résultat, bilan, flux sur 5+ ans (SEC EDGAR pour les sociétés US) ; ratios avec formule et mention « déclaré / calculé » |
| Valuation Lab | DCF FCFF, FCFE, DDM/Gordon, multiples, EV/EBITDA, PER, P/B, somme des parties, DCF inversé, sensibilité, scénarios, contrôles de cohérence |
| Screener | Filtres + presets Value, Growth, Quality, Dividende, Momentum, Low Vol, GARP, faible endettement ; univers couvert affiché |
| Portefeuille | Transactions (achats, ventes, dividendes, frais, dépôts, retraits, splits, multi-devises, multi-portefeuilles), PRU, TWR, MWR (XIRR), allocations, expositions devises, concentration, benchmark, volatilité, Sharpe, Sortino, Calmar, drawdown, bêta, corrélations, VaR, Expected Shortfall, stress tests ; import/export CSV & JSON, sauvegarde chiffrée |
| Paper trading | Ordres marché/limite/stop/take-profit, frais, slippage, journal, statistiques — simulation uniquement |
| Backtesting | Croisement de moyennes, RSI, MACD, momentum, buy & hold, DCA, rééquilibrage multi-actifs équipondéré ; frais, slippage, sans look-ahead ; Monte-Carlo (Web Worker) |
| Macro | Croissance, inflation, chômage, taux directeurs, courbes des taux US/zone euro, dette, balances, M2/M3 ; comparaisons internationales (Banque mondiale) |
| Actualités & calendrier | Flux officiels (Fed, BCE, BRI, SEC, FMI) + GDELT : titres, dates, sources, liens ; calendrier macro, résultats, dividendes |
| ATLAS Intelligence | Dossier factuel et sourcé + demande d'analyse professionnelle → « Préparer une analyse Claude / ChatGPT », copier, Markdown, JSON, PDF imprimable |
| ATLAS Academy | Cours, dictionnaire FR/EN, quiz, exercices sur de vraies données |
| Calculatrices | Intérêts simples/composés, VA/VF, VAN/TRI, WACC, MEDAF, rentabilité, seuil, emprunt, obligation (prix/rendement/duration/convexité), inflation, devises, DCA, objectif d'épargne, simulation de capital, DCF |
| Alertes & watchlists | Prix, variation, résultats, indicateurs macro ; évaluées à l'ouverture |
| Sources | État de chaque jeu de données, dates, licences, registre des fournisseurs |

## Mise en route depuis un iPhone ou un iPad (sans ordinateur)

Tout se fait dans Safari sur github.com.

1. **Dépôt** : le dépôt doit être **public** (GitHub Pages gratuit l'exige pour un compte personnel gratuit). Il ne contient que du code et des données publiables ; vos données personnelles restent sur l'appareil.
2. **Pages** : *Settings → Pages → Build and deployment → Source : GitHub Actions*.
3. **Secret de chiffrement** (recommandé) : *Settings → Secrets and variables → Actions → New repository secret*
   - Nom : `ATLAS_DATA_KEY`
   - Valeur : une longue phrase secrète (≥ 5 mots aléatoires). Notez-la dans votre gestionnaire de mots de passe : elle servira à déverrouiller les cours sur vos appareils.
   - Sans ce secret, les cours Yahoo (licence restrictive) **ne sont pas publiés du tout** ; le reste fonctionne.
4. **Variable SEC** (pour les états financiers US) : *Secrets and variables → Actions → onglet Variables → New repository variable*
   - Nom : `SEC_USER_AGENT` — Valeur : `ATLAS-Terminal votre-adresse@exemple.com` (la SEC exige un contact ; cette valeur n'est envoyée qu'à sec.gov et n'est publiée nulle part).
5. **Recommandé** : secret `FRED_API_KEY` (clé gratuite, sans carte bancaire : compte sur fredaccount.stlouisfed.org → *API Keys*). Sans elle, FRED refuse les requêtes venant des serveurs GitHub (constaté au premier lancement) : pas de séries macro US, de courbe des taux US ni de calendrier macro.
6. **Premières données** : *Actions → Data refresh → Run workflow*. Le workflow publie les données dans la branche `data` puis déploie le site. Ensuite il tourne automatiquement (après la clôture US, le matin et à midi).
7. **Installer l'app** : ouvrez `https://<votre-pseudo>.github.io/<nom-du-dépôt>/` dans Safari → Partager → *Sur l'écran d'accueil*.
8. **Déverrouiller les cours** : dans ATLAS → Réglages → saisissez la phrase `ATLAS_DATA_KEY`. À faire une fois par appareil (iPhone et iPad).
9. **Sauvegardes** : Réglages → *Exporter chiffré* → enregistrez dans Fichiers/iCloud Drive. Pour transférer vers l'iPad : exportez sur l'iPhone, importez sur l'iPad.

Sans aucune configuration, le **mode DÉMO** (données simulées, signalées partout) permet de découvrir l'interface.

## Architecture en bref

```
GitHub Actions (cron) ──► scripts/pipeline (Python) ──► branche `data`
   yfinance (chiffré AES-256-GCM)         r/*.bin  (chiffré, licence restrictive)
   SEC EDGAR, FRED, BCE, Banque mondiale  p/*.json (clair, licences ouvertes)
   RSS officiels, GDELT                   manifest.json (dates, statuts, licences)
                         │
GitHub Pages ◄── build Vite (React + TypeScript) + data/  ──► PWA (service worker)
                         │
iPhone / iPad : IndexedDB (portefeuilles, transactions, alertes, réglages, clé dérivée)
                + API publiques CORS en direct : CoinGecko, Frankfurter (BCE), Banque mondiale, GDELT, Twelve Data (clé perso)
```

Détails : [ARCHITECTURE.md](ARCHITECTURE.md) · Données : [DATA_PROVIDERS.md](DATA_PROVIDERS.md) · Audit des projets : [SOURCES.md](SOURCES.md) · Licences : [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) · Sécurité : [SECURITY.md](SECURITY.md) · Limites : [LIMITATIONS.md](LIMITATIONS.md) · Formules : [docs/FORMULAS.md](docs/FORMULAS.md) · Maintenance : [docs/MAINTENANCE.md](docs/MAINTENANCE.md)

## Développement

```bash
npm ci
npm run dev          # serveur local
npm run typecheck && npm test && npm run build
npm run test:e2e     # Playwright, viewports iPhone/iPad, mode DÉMO (après build)
npm run check:secrets
python -m pytest tests/python   # pipeline (pip install -r scripts/pipeline/requirements.txt)
```

## Coût

0 €. Aucun service payant, aucune carte bancaire, aucun serveur permanent. GitHub Actions est gratuit et illimité pour les dépôts publics ; GitHub Pages est gratuit. Les abonnements Claude/ChatGPT ne sont pas utilisés comme API : ATLAS Intelligence prépare le dossier que vous collez vous-même.

## Licence

Code : MIT (voir [LICENSE](LICENSE)). Les données gardent leurs licences propres (voir [DATA_PROVIDERS.md](DATA_PROVIDERS.md)). Graphiques : TradingView Lightweight Charts™, Apache-2.0, © TradingView, Inc.
