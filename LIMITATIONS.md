# Limites connues (honnêtes)

## Ce qui a été vérifié — et ce qui ne l'a pas été

| Élément | État |
|---|---|
| Calculs financiers (indicateurs, ratios, TVM, obligations, DCF, portefeuille, backtest, paper) | **Testés** : 54 tests unitaires avec valeurs de référence (RSI StockCharts, XIRR Excel, échéancier d'emprunt, duration…) |
| Stockage, sauvegardes, CSV, alertes, dossiers IA | **Testés** : 9 tests unitaires (IndexedDB simulé) |
| Pipeline Python (normalisation SEC, flux RSS, sécurité XML, chiffrement, conservation des anciennes valeurs) | **Testé** hors ligne : 9 tests pytest, dont l'interopérabilité chiffrement Python → WebCrypto |
| Application complète | **Testée** en build de production avec Playwright/Chromium en émulation iPhone 15 Pro et iPad Pro 11 : 23 écrans, absence de débordement horizontal, palette de commandes, backtest en Web Worker, calculatrice, rechargement hors ligne par le service worker — 110/110 vérifications, en **mode DÉMO** |
| **Appels réels** aux fournisseurs (Yahoo, SEC, FRED, BCE, Banque mondiale, CoinGecko, Frankfurter, GDELT, Twelve Data) | **Non testés** : l'environnement de développement n'avait pas accès à ces domaines. Le premier lancement du workflow « Data » est le vrai test ; la page Sources affiche le statut de chaque jeu de données |
| **Vrai iPhone / iPad, Safari iOS** | **Non testé** : seule une émulation Chromium a été possible (moteur différent de WebKit). À vérifier : installation sur l'écran d'accueil, safe areas, notifications, `DecompressionStream` (iOS ≥ 16.4) |

## Données

- **Cours de clôture (J-1)**, pas de temps réel pour les actions : la mise à jour se fait une fois par jour ouvré via GitHub Actions. Seules les crypto sont quasi temps réel (CoinGecko).
- Les crons GitHub sont « au mieux » : ils peuvent être retardés ou sautés ; ils sont **désactivés après 60 jours sans activité** sur le dépôt (réactivation en un clic dans Actions).
- Yahoo via yfinance est **non officiel** : peut cesser de fonctionner ; marqué « expérimental ».
- Fondamentaux hors US : uniquement via Yahoo (expérimental, hebdomadaire) ; ceux des sociétés US viennent de la SEC.
- Univers limité à ~150 instruments (`config/universe.json`) ; le screener n'opère que sur cet univers (affiché).
- **Jours fériés** non modélisés dans le statut « ouvert/fermé » des places.
- **Calendrier des réunions des banques centrales** : non disponible en données ouvertes réutilisables ; non affiché.
- Dates de résultats : estimations Yahoo, susceptibles de changer.
- Pas de données de consensus d'analystes, d'options, d'order book, de transactions d'initiés (sources gratuites licites insuffisantes).
- Macro : données publiées avec retard et révisées ; Banque mondiale annuelle avec 1-2 ans de décalage.

## Fonctionnalités

- **Alertes** : une web-app iOS ne s'exécute pas en arrière-plan → alertes évaluées à l'ouverture/actualisation ; notifications locales uniquement si la PWA est installée (iOS ≥ 16.4) et autorisée. Pas de push serveur (il faudrait un serveur).
- **Backtests** : biais du survivant (univers actuel) ; cours ajustés (dividendes réinvestis) ; pas de fiscalité ; pas de vente à découvert ni de levier ; données quotidiennes uniquement.
- **Paper trading** : exécution simulée sur barres quotidiennes (pas d'intrajournalier) ; jamais d'ordre réel.
- **Portefeuille** : méthode du coût moyen pondéré (PRU) ; pas de fiscalité française (PFU, PEA) calculée ; les actifs hors univers ATLAS n'ont pas de cours automatique.
- **ATLAS Intelligence** : pas d'IA intégrée (une IA intégrée exigerait une clé API payante ou un serveur). Le dossier est préparé puis collé dans Claude/ChatGPT par l'utilisateur. Les liens « ?q= » de pré-remplissage peuvent évoluer côté éditeurs : le dossier est toujours aussi copié dans le presse-papiers.
- **Graphiques** : les tracés sont enregistrés par appareil (pas de synchronisation iPhone ↔ iPad hors sauvegarde).
- **Synchronisation** iPhone ↔ iPad : manuelle (export/import), sans cloud.
- **ROIC** : affiché dans la fiche et les ratios, mais non filtrable dans le screener (donnée de marché trop partielle).
- Widgets du cockpit : réordonnables et masquables, pas de redimensionnement libre.

## Juridique

ATLAS n'est pas un conseiller en investissement. Les estimations (DCF, multiples, Monte-Carlo) sont des modèles dépendant d'hypothèses ; elles sont présentées comme telles.
