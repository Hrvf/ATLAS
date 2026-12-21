# Changelog

## 0.3.0 — 2026-12-21

Retour à l'esprit **terminal de marché professionnel**, sur une coque iOS.

- Ligne de commande permanente en haut (code de la fonction courante, curseur, touche GO) qui ouvre la recherche universelle.
- Bandeau défilant des cours publiés (indices, taux, matières premières, devises, crypto) avec étiquette de statut (CLÔTURE, DIFFÉRÉ, DÉMO) ; message explicite si les cours sont verrouillés ou absents.
- Ligne d'état : code et nom de l'écran, heure de Paris et de New York.
- Codes de fonction partout : barre du bas HOME · NEWS · MKT · PORT · MENU, rangée de touches de fonction sur le cockpit, menu « Fonctions » (EQS, DCF, MACRO, BT, AI…).
- Moniteurs de cotations denses à colonnes (instrument, 30 j, dernier, variation) en police à chasse fixe, variations en texte coloré ; statut abrégé (CLÔT jj/mm, DIFF, RT, DÉMO) avec légende.
- Panneaux à en-têtes ambrés en majuscules, bordures fines, boutons et contrôles plus compacts ; fil d'actualités façon dépêches (heure, source, titre).

## 0.2.0 — 2026-12-21

Nouvelle interface **mobile uniquement**, style iOS haut de gamme.

- Une seule mise en page pour tous les appareils : colonne unique (largeur iPhone, centrée sur iPad), plus de barre latérale.
- Grands titres, barre de navigation translucide (flou) avec bouton « Retour » et recherche, barre d'onglets floutée.
- **Onglet Actualités** dans la barre du bas (Cockpit, Actualités, Marchés, Portefeuille, Plus) ; la recherche passe dans la loupe en haut à droite. Page refaite : champ de recherche iOS, thèmes en pastilles défilantes, filtre de source, titres groupés par jour (Aujourd'hui, Hier…), source et heure, chargement progressif ; calendrier au même format.
- **Actualités en français** : flux RSS de la presse économique française (Les Echos, Le Monde, Le Figaro, franceinfo) et GDELT limité aux sources francophones ; affichage « En français » par défaut. Les communiqués officiels en anglais (Fed, BCE, SEC…) restent accessibles via « Toutes », avec un lien « Traduire en français » (Google Traduction, ouvert à la demande).
- Onglet « Plus » devenu une page en listes groupées façon Réglages iOS (icônes colorées).
- Cotations en lignes façon app Bourse : nom, symbole, statut de la donnée, mini-courbe, cours et pastille de variation (cockpit, marchés, plus fortes variations). Le tri des marchés (jour, 1 mois, YTD, 1 an) change la pastille.
- Couleurs système Apple (vert #30D158, rouge #FF453A, orange #FF9F0A), fond noir pur, cartes #1C1C1E, séparateurs fins, chiffres tabulaires en SF Pro, contrôles segmentés, boutons capsule, champs iOS.
- Inchangé : badges de statut des données, mode DÉMO signalé partout, aucune donnée inventée.

## 0.1.0 — 2026-12-21

Première version fonctionnelle.

- **Audit** des projets de référence (licences, maintenance, compatibilité statique) et registre des fournisseurs de données.
- **Application PWA** React 19 + TypeScript + Vite : design OLED, barre d'onglets iPhone, barre latérale iPad (remplacée en 0.2.0), palette de commandes ⌘K, mode hors ligne, icône et écran de lancement originaux.
- **Modules** : cockpit, marchés, fiche actif avec graphique technique (20+ indicateurs, tracés), fondamentaux & ratios, Valuation Lab (DCF, FCFE, DDM, multiples, SOTP, DCF inversé, sensibilité, scénarios), screener à presets, portefeuille (TWR, MWR, risques, stress tests, CSV/JSON, sauvegarde chiffrée), paper trading, backtesting (Web Worker, Monte-Carlo), macro (courbes des taux, banques centrales, comparaisons Banque mondiale), actualités & calendrier, ATLAS Intelligence, Academy, 15 calculatrices, alertes & watchlists, réglages, sources.
- **Pipeline GitHub Actions** : yfinance (chiffré AES-256-GCM), SEC EDGAR, FRED, BCE, Banque mondiale, RSS officiels, GDELT ; conservation de la dernière valeur valide ; branche `data` orpheline ; déploiement Pages.
- **Tests** : 63 tests unitaires TypeScript, 9 tests pytest, test de bout en bout Playwright (110 vérifications, émulation iPhone/iPad, mode DÉMO).
