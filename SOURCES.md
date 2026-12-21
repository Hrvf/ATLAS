# Audit des projets de référence (phase 1)

Audit réalisé le 21/12/2026 par clonage partiel des dépôts publics (`git clone --filter=blob:none`) et lecture des fichiers de licence, de l'historique et des dépendances. L'API GitHub n'était pas accessible depuis l'environnement de développement : les étoiles/issues n'ont pas été relevées.

**Règle appliquée : aucun code n'a été copié depuis ces projets.** Les formules financières sont des définitions publiques réimplémentées en TypeScript et testées (voir [docs/FORMULAS.md](docs/FORMULAS.md)). Seules des dépendances npm sous licence permissive sont embarquées (voir [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)).

## Dépôt cité en priorité : feremabraz/bloomberg-terminal

| Critère | Constat |
|---|---|
| Disponibilité | Public, dernier commit `d53714e` (05/03/2026) |
| Licence | Le README indique MIT mais **aucun fichier LICENSE** n'est présent : statut juridique incertain → aucune réutilisation de code |
| Stack | Next.js 15 (serveur), Upstash Redis, OpenAI, Alpha Vantage via routes serveur |
| Données | **Simulées** : `marketData` codé en dur, mises à jour aléatoires, `generateRandomSparkline` — incompatible avec l'exigence « ne jamais inventer un cours » |
| Compatibilité statique | Non (routes API serveur, clés côté serveur, Redis) |
| Coûts cachés | Redis, OpenAI et Alpha Vantage nécessitent des comptes/clés ; OpenAI est payant |
| Réutilisé | Uniquement des **idées d'ergonomie** : sections de marché, sparklines, raccourcis clavier, watchlist. Le nom, l'apparence et la marque Bloomberg ne sont pas reproduits |

## Autres projets

| Projet | Licence | Dernier commit | Maintenance | Compatible statique | Utilisation dans ATLAS | Restrictions |
|---|---|---|---|---|---|---|
| OpenBB | Apache-2.0 | 29/11/2026 | Active | Non (Python/serveur) | Inspiration du catalogue de fournisseurs et du concept « provider » | Données soumises aux licences des fournisseurs |
| ghostfolio | **AGPL-3.0** | 21/12/2026 | Active | Non (NestJS + PostgreSQL) | Idées de fonctionnalités portefeuille uniquement | Copie de code → obligation AGPL : **non copié** |
| Portfolio Performance | **EPL-1.0** | 21/12/2026 | Active | Non (Java desktop) | Méthodologie TWR/IRR comme référence conceptuelle | Copyleft faible : **non copié** |
| lightweight-charts | Apache-2.0 (+ NOTICE) | 18/12/2026 (v5.4.0) | Active | **Oui** | **Dépendance** : moteur de graphiques | Attribution TradingView obligatoire (logo d'attribution conservé + mention) |
| ECharts | Apache-2.0 | Active | Active | Oui | Non retenu (poids ~1 Mo) ; SVG maison pour les petits graphiques | — |
| Chart.js | MIT | Active | Active | Oui | Non retenu (redondant) | — |
| FinRobot | Apache-2.0 | Active | Active | Non (agents LLM, clés API) | Concept de dossier d'analyse structuré | Nécessite API LLM payante |
| FinGPT | MIT | Active | Active | Non (modèles) | Non utilisé | Ressources GPU |
| FinRL | MIT | Active | Active | Non | Non utilisé | — |
| quantstats | Apache-2.0 | 02/11/2026 | Active | Non (Python) | Liste de métriques de référence (Sharpe, Sortino, Calmar, VaR, ES) — réimplémentées | — |
| backtrader | **GPL-3.0** | 19/04/2023 | **Abandonné** | Non | Non utilisé | GPL |
| vectorbt | Apache-2.0 **+ Commons Clause** | Active | Active | Non | Non utilisé | Interdiction de vendre : non libre au sens OSI |
| backtesting.py | **AGPL-3.0** | Active | Active | Non | Non utilisé (règle d'exécution à l'ouverture suivante définie indépendamment) | AGPL |
| pyfolio | Apache-2.0 | 15/07/2020 | **Abandonné** | Non | Non utilisé | — |
| technicalindicators (JS) | MIT | 15/03/2020 | **Non maintenu** | Oui | Non utilisé (indicateurs réécrits et testés) | — |
| TA-Lib | BSD | 21/12/2026 | Active | Non (C) | Valeurs de référence pour les tests (RSI Wilder) | — |
| ta (Python) | MIT | 18/03/2026 | Modérée | Non | Non utilisé | — |
| yfinance | Apache-2.0 | 17/12/2026 | Active | Non (Python) | **Utilisé dans GitHub Actions** (expérimental) | API Yahoo **non officielle** ; données Yahoo soumises à leurs conditions → publiées **chiffrées** |
| sec-edgar | Apache-2.0 | 09/12/2025 | Modérée | Non | Non utilisé (appel direct à l'API officielle companyfacts) | — |
| yahooquery | MIT | 15/05/2025 | Modérée | Non | Non utilisé (doublon de yfinance) | Mêmes réserves Yahoo |
| akshare | MIT | 21/12/2026 | Active | Non | Non utilisé (marchés chinois, sources scrapées) | Conditions des sites sources |

## Vulnérabilités et dépendances

- `npm audit --omit=dev` : **0 vulnérabilité** au 21/12/2026 (3 dépendances de production : react, react-dom, lightweight-charts).
- Python (Actions uniquement) : versions épinglées par majeure dans `scripts/pipeline/requirements.txt` ; `defusedxml` pour parser les flux RSS (protection XXE / « billion laughs »).
- CI : `npm audit` exécuté à chaque PR.

## Conclusion de l'audit

Aucun projet existant ne remplit les contraintes « statique + gratuit + données réelles et licites + iPhone ». ATLAS est donc une base neuve : React/Vite/TypeScript, Lightweight Charts pour les graphiques, calculs financiers réimplémentés et testés, pipeline Python sur GitHub Actions pour les sources qui ne supportent pas CORS ou exigent un User-Agent.
