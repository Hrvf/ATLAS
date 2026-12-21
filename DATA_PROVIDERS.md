# Registre des fournisseurs de données

Principes :
1. **Aucune donnée n'est inventée.** Une donnée absente est affichée « indisponible » ; une donnée ancienne garde sa vraie date et le statut « ancien ».
2. **Aucune clé privée dans le navigateur public ni dans le dépôt.** Les clés éventuelles sont des secrets GitHub (Actions) ou des clés personnelles gratuites saisies par l'utilisateur et stockées sur son appareil.
3. **Pas de redistribution de données sous licence restrictive.** Les données Yahoo sont publiées **chiffrées** (AES-256-GCM) et ne sont lisibles qu'avec la phrase secrète du propriétaire ; sans secret configuré, elles ne sont pas publiées.
4. Les widgets TradingView **ne sont pas** utilisés comme source de données.

Version interactive dans l'application : page **Sources & données** (`src/data/registry.ts`).

## Fournisseurs utilisés

| Fournisseur | Où | Couverture | Offre gratuite / quota | Fréquence ATLAS | Clé | CORS | Stockage & redistribution | Restrictions géo | Coûts cachés / risques |
|---|---|---|---|---|---|---|---|---|---|
| **Yahoo Finance (yfinance)** | Actions | ~150 instruments : indices, actions US/EU/UK/CH/Asie, ETF, FX, matières premières, taux US ; quotidien ajusté 10 ans ; infos descriptives ; dates de résultats | Gratuit, non officiel, quota non documenté | 1×/jour ouvré (22:17 UTC) ; fondamentaux hors US le lundi | Non | Non | Usage personnel ; **chiffré** (`data/r/*.bin`) | Aucune connue depuis les runners GitHub (US) | Peut casser sans préavis (changements Yahoo, limitation d'IP des runners) ; marqué « expérimental » |
| **SEC EDGAR companyfacts** | Actions | États financiers annuels (10-K) des ~70 sociétés US de l'univers | Gratuit, officiel ; 10 req/s ; User-Agent avec contact | 1×/jour ouvré | Non (variable `SEC_USER_AGENT`) | Non | Domaine public → clair (`data/p/fundamentals/`) | — | Concepts XBRL hétérogènes ; ATLAS signale les champs manquants |
| **FRED** (API officielle avec `FRED_API_KEY`, sinon graph CSV) | Actions | ~25 séries : PIB, CPI, core PCE, chômage, Fed funds, Treasuries, pente 2-10, M2, production industrielle, dette/PIB, balance commerciale, taux 10 ans & courts OCDE | Gratuit ; le graph CSV sans clé est **refusé (403) depuis les serveurs GitHub** (constaté le 21/12/2026) → clé gratuite recommandée | 1×/jour (06:41 UTC) | `FRED_API_KEY` (secret) recommandé | Non | Séries du **gouvernement US** (domaine public) et **OCDE** (CC BY 4.0) uniquement ; les séries sous copyright tiers sont exclues | — | — |
| **FRED API (releases)** | Actions | Calendrier des publications macro US | Clé gratuite | 1×/jour | `FRED_API_KEY` (secret, optionnel) | Non | Dates et titres seulement | — | Sans clé : pas de calendrier macro |
| **BCE Data Portal** | Actions | HICP zone euro/FR/DE, taux BCE, chômage, M3, courbe AAA (Svensson) | Gratuit | 1×/jour | Non | — | Réutilisation autorisée avec mention | — | — |
| **Banque mondiale WDI** | Actions + navigateur | 7 indicateurs × 13 pays (pipeline) ; tout pays en direct (Comparer) | Gratuit | Annuel | Non | Oui | CC BY 4.0 | — | Retard de publication 1-2 ans |
| **Frankfurter (taux BCE)** | Navigateur | ~30 devises, historique depuis 1999 | Gratuit, sans quota documenté | Cache 6 h | Non | Oui | Données BCE, mention | — | Service bénévole |
| **CoinGecko public** | Navigateur | BTC, ETH (cours, 24 h, historique) | Gratuit sans clé, ~5-30 req/min | Cache 1 min | Non | Oui | Affichage personnel avec attribution | — | Erreurs 429 en cas de charge (cache + dernière valeur) |
| **Twelve Data** | Navigateur | Historique quotidien d'actions/ETF/FX absents du bundle | Basic gratuit : 800 req/jour, 8/min | À la demande | **Clé personnelle** saisie sur l'appareil | Oui | Usage personnel | Couverture européenne partielle en gratuit | Clé visible sur l'appareil déverrouillé ; aucune carte bancaire requise |
| **RSS presse française** (Les Echos, Le Monde, Le Figaro, franceinfo) | Actions | Titres économie & marchés en français | Gratuit | 3×/jour | Non | Non | **Titres, dates, liens** seulement (flux publiés par les éditeurs pour la syndication) | — | Articles parfois réservés aux abonnés chez l'éditeur |
| **RSS officiels** (Fed, BCE, BRI, SEC, FMI) | Actions | Communiqués, discours (en anglais ; lien « Traduire » via Google Traduction) | Gratuit | 3×/jour | Non | Non | **Titres, dates, liens** seulement | — | Formats variables |
| **GDELT DOC 2.0** | Actions + navigateur | Index mondial d'articles, filtré sur les sources francophones (`sourcelang:french`) | Gratuit | 3×/jour + recherche à la demande | Non | Oui | Métadonnées seulement | — | Qualité des sources variable |

## Fournisseurs étudiés et non retenus

| Fournisseur | Raison |
|---|---|
| Alpha Vantage | 25 requêtes/jour en gratuit ; redistribution interdite ; clé exposée si utilisée depuis un site public |
| Financial Modeling Prep, Finnhub, Polygon, EOD Historical Data, Tiingo | Offres gratuites limitées, conditions interdisant la republication ; utilisables seulement avec une clé personnelle côté appareil (extension possible) |
| Stooq | Téléchargements CSV sans CORS ; conditions peu claires pour la republication |
| Widgets TradingView | Pas une API de données ; extraction interdite |
| Investing.com, Bloomberg, Reuters/LSEG, FactSet, Morningstar | Données propriétaires/payantes ; scraping interdit |
| Articles de presse payants | Jamais reproduits : titre + lien uniquement |

## Statuts affichés

| Statut | Signification |
|---|---|
| Temps réel | Donnée de moins de quelques minutes (crypto uniquement) |
| Différé | Donnée intrajournalière différée |
| Clôture | Dernier cours de clôture publié |
| Historique | Série historique (macro, fondamentaux) |
| Ancien | La source a échoué : dernière valeur valide conservée avec sa date réelle |
| Indisponible | Aucune donnée |
| DÉMO | Donnée simulée (mode DÉMO uniquement, jamais mélangée aux données réelles) |

## Fuseaux, jours fériés, splits, dividendes, devises

- Les dates de cours sont les dates de séance de la place (fournies par Yahoo). Les horaires d'ouverture sont calculés dans le fuseau de chaque place (`src/data/markets.ts`) ; **les jours fériés ne sont pas modélisés** (voir LIMITATIONS).
- Les historiques Yahoo sont **ajustés** des splits et dividendes (`auto_adjust`) ; les transactions de portefeuille gèrent explicitement les splits.
- Les actions de Londres cotent en pence (GBp) : converties en GBP ×0,01.
- Conversions de devises : taux de référence BCE (Frankfurter), à la date de la transaction quand elle est connue.
