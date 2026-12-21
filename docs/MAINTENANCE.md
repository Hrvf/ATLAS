# Guide de maintenance (depuis iPhone/iPad)

## Routine

| Fréquence | Action |
|---|---|
| Après chaque lancement manuel / en cas de doute | Ouvrir ATLAS → **Sources & données** : chaque jeu de données affiche statut et date |
| Mensuelle | GitHub → **Actions → Data refresh** : vérifier que les exécutions sont vertes |
| Mensuelle | ATLAS → Réglages → **Exporter chiffré** (sauvegarde dans Fichiers/iCloud) |
| Tous les 60 jours sans commit | GitHub désactive les crons : *Actions → Data refresh → Enable workflow* |

## Diagnostiquer

| Symptôme | Cause probable | Action |
|---|---|---|
| « Aucun jeu de données publié » | Workflow jamais lancé | Actions → Data refresh → Run workflow |
| Cours « verrouillés » | Clé non saisie sur l'appareil | Réglages → phrase `ATLAS_DATA_KEY` |
| `market` en erreur dans Sources | Yahoo a changé ou limite les runners | Relancer plus tard ; si persistant, mettre à jour `yfinance` dans `scripts/pipeline/requirements.txt` (éditer le fichier sur github.com) |
| `sec` « skipped » | Variable `SEC_USER_AGENT` absente | Settings → Variables |
| Données « ancien » | Une source a échoué ; la dernière valeur valide est gardée | Rien à faire si temporaire |
| L'app n'affiche pas la nouvelle version | Cache du service worker | Fermer/rouvrir l'app ; un message « Nouvelle version » propose de recharger |
| Crypto/FX indisponibles | API publique saturée (429) ou hors ligne | Réessayer ; la dernière valeur reste affichée avec sa date |

## Modifier l'univers

Éditer `config/universe.json` sur github.com (crayon ✏️). Champs : `s` ticker Yahoo, `n` nom, `c` classe (`index|equity|etf|crypto|fx|commodity|rate`), `x` place, `cur` devise, `co` pays ISO, `sec` secteur, `sec_edgar: true` pour une société US (fondamentaux SEC), `cg` identifiant CoinGecko pour une crypto, `dash: true` pour l'afficher dans le cockpit. Le commit sur `main` lance CI et déploiement ; lancez ensuite *Data refresh*.

## Changer la phrase de chiffrement

1. Modifier le secret `ATLAS_DATA_KEY`.
2. Lancer *Data refresh* (nouveau sel, toutes les données rechiffrées).
3. Sur chaque appareil : Réglages → Verrouiller puis saisir la nouvelle phrase.

## Mises à jour du code

- Les PR passent par `ci.yml` (secrets, types, tests, build, audit). Ne fusionner que si la CI est verte.
- `npm audit` signale une vulnérabilité → mettre à jour la dépendance dans `package.json` via PR.
- Lightweight Charts : conserver le logo d'attribution et la mention TradingView.

## Coûts

Rien à payer. Si GitHub annonce un jour une limite sur les dépôts publics, réduire la fréquence des crons dans `.github/workflows/data.yml`.
