# Architecture

## Contraintes

Gratuit, statique, sans serveur permanent, utilisable uniquement depuis iPhone/iPad, données personnelles sur l'appareil, aucune clé privée exposée, respect des licences de données.

## Vue d'ensemble

```
                 ┌─────────────────────────── GitHub ────────────────────────────┐
                 │                                                               │
 cron / manuel ─►│ .github/workflows/data.yml                                    │
                 │   scripts/pipeline/run.py                                     │
                 │     market.py  (yfinance)      → r/summary.bin, r/hist/*.bin  │  chiffré AES-256-GCM
                 │     sec.py     (SEC EDGAR)     → p/fundamentals/*.json        │  clair (domaine public)
                 │     macro.py   (FRED/BCE/WB)   → p/macro.json                 │  clair (licences ouvertes)
                 │     news.py    (RSS/GDELT/FRED)→ p/news.json, p/calendar.json │  titres + liens
                 │   manifest.json (dates, statuts, licences, keyinfo)           │
                 │   → force-push d'un commit orphelin sur la branche `data`     │  (pas de croissance d'historique)
                 │   → appelle deploy.yml                                        │
                 │                                                               │
 push main ─────►│ .github/workflows/deploy.yml : npm ci, build Vite,            │
                 │   copie de la branche `data` dans dist/data → GitHub Pages    │
                 │ .github/workflows/ci.yml : secrets, types, tests, build, audit│
                 └───────────────────────────────────────────────────────────────┘
                                         │ HTTPS
                 ┌─────────── iPhone / iPad (Safari, PWA) ───────────┐
                 │ React 19 + TypeScript, routeur par hash           │
                 │ service worker : coquille en cache, data réseau   │
                 │   d'abord puis cache (hors ligne)                  │
                 │ IndexedDB : portefeuilles, transactions, alertes, │
                 │   watchlists, paper, réglages, clé dérivée,       │
                 │   cache des réponses (dernière valeur valide)     │
                 │ Web Worker : backtests, Monte-Carlo               │
                 │ API CORS directes : CoinGecko, Frankfurter,       │
                 │   Banque mondiale, GDELT, Twelve Data (clé perso) │
                 └───────────────────────────────────────────────────┘
```

## Arborescence

| Dossier | Rôle |
|---|---|
| `src/fin/` | Bibliothèque de calcul pure et testée : indicateurs, statistiques, valeur temps, états financiers & ratios, valorisation, portefeuille, backtest, paper trading, screener |
| `src/data/` | Types, service de données (chaîne de repli), fournisseurs navigateur, chiffrement, registre, places boursières |
| `src/storage/` | IndexedDB, sauvegarde/restauration, CSV |
| `src/modules/` | Logique métier des écrans : portefeuille, alertes, dossiers IA, Academy |
| `src/components/`, `src/charts/` | Composants UI, palette de commandes, graphique Lightweight Charts |
| `src/pages/` | Écrans (chargés à la demande) |
| `src/workers/` | Calculs lourds hors du fil principal |
| `scripts/pipeline/` | Collecte, nettoyage, validation, chiffrement (Python) |
| `config/universe.json` | Univers couvert (≈150 instruments) — à modifier pour ajouter des actifs |
| `tests/` | Unitaires (Vitest), pipeline (pytest), bout en bout (Playwright) |

## Chaîne de repli des données (`src/data/service.ts`)

1. Mode DÉMO explicite → générateur déterministe marqué « DÉMO » (jamais mélangé aux vraies données).
2. Bundle publié par le pipeline (`data/`), déchiffré localement si sous licence restrictive.
3. Fournisseurs navigateur (CoinGecko, Frankfurter, Twelve Data si clé).
4. Dernière valeur valide en IndexedDB → statut « ancien » avec sa date.
5. Sinon « indisponible ».

## Chiffrement des données sous licence

- Pipeline : `PBKDF2-SHA256(ATLAS_DATA_KEY, sel aléatoire, 210 000 itérations)` → clé AES-256 ; chaque fichier = `IV(12 o) ‖ AES-GCM(gzip(JSON))`.
- `manifest.json` publie `keyinfo = {sel, itérations, check}` où `check` = chiffrement de « ATLAS-OK » : l'app vérifie la phrase sans la stocker.
- L'app dérive une `CryptoKey` **non exportable** conservée dans IndexedDB.
- Test d'interopérabilité Python → WebCrypto : `tests/python/test_pipeline.py`.

## Qualité des données (pipeline)

Validation des barres (OHLC cohérents, prix > 0, dates croissantes, variations journalières > 35 % (60 % pour la crypto) signalées dans le manifeste), séries vides refusées, ancienne version conservée en cas d'échec (statut `stale`), `manifest.json` récapitulatif. Le workflow refuse de publier si un fichier clair apparaît sous `r/` ou si le secret fuit dans les données.

## Déploiement

Le workflow Data pousse la branche `data` avec `[skip ci]` et appelle ensuite `deploy.yml` par `workflow_call` (les pushes faits avec `GITHUB_TOKEN` ne déclenchent pas d'autres workflows : pas de boucle). Les pushes sur `main` redéploient en réutilisant la dernière branche `data`.

## Pourquoi ces choix

- **Hash router** : GitHub Pages ne gère pas les réécritures d'URL.
- **Lightweight Charts** : 45 ko gzip, tactile, performant, Apache-2.0.
- **Pas de backend** : 0 € et rien à maintenir ; les sources sans CORS passent par Actions.
- **IndexedDB** plutôt que localStorage : volume, transactions, `CryptoKey` stockable.
