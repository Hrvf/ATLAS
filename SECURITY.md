# Sécurité et confidentialité

## Modèle de menace

| Actif | Menace | Mesure |
|---|---|---|
| Transactions, portefeuilles, alertes | Publication accidentelle sur GitHub | Stockés **uniquement** dans IndexedDB ; aucun code n'envoie ces données ; `.gitignore` ; le dépôt ne contient aucune donnée personnelle |
| Sauvegardes | Lecture par un tiers (iCloud partagé, AirDrop) | Export chiffré : PBKDF2-SHA256 310 000 itérations + AES-256-GCM |
| Phrase `ATLAS_DATA_KEY` | Fuite dans le dépôt ou les logs | Secret GitHub ; jamais écrite dans les fichiers ; le workflow vérifie que la valeur n'apparaît dans aucun fichier publié ; côté appareil seule une clé dérivée non exportable est conservée |
| Clé `FRED_API_KEY` et contact SEC | Fuite dans les messages d'erreur publiés ou envoi à des tiers | Clés masquées (`***`) dans tous les messages du manifeste ; le garde-fou du workflow refuse la publication si une clé apparaît ; l'adresse de contact n'est envoyée qu'aux hôtes sec.gov |
| Données Yahoo (licence restrictive) | Redistribution | Publiées chiffrées ou pas du tout |
| Clé Twelve Data de l'utilisateur | Exposition | Stockée sur l'appareil, envoyée uniquement à api.twelvedata.com, exclue des sauvegardes ; aucune clé dans le dépôt |
| Application | Injection de script (XSS) via flux RSS, noms, CSV | React échappe tout le texte ; aucun `dangerouslySetInnerHTML` ; CSP stricte `script-src 'self'` ; liens externes `rel="noopener noreferrer"` ; parsing XML via `defusedxml` côté pipeline |
| Export CSV | Injection de formules dans Excel/Numbers | Cellules commençant par `= + - @` préfixées d'une apostrophe |
| Import de sauvegarde | Fichier malveillant | Validation de structure (format, version, magasins autorisés, identifiants) ; taille limitée à 50 Mo ; clés sensibles jamais importées |
| Dépendances | Paquets vulnérables | 3 dépendances de production ; `npm audit` en CI ; versions verrouillées (`package-lock.json`) |
| Secrets dans le code | Commit d'une clé | `npm run check:secrets` (CI) recherche clés AWS, GitHub, Google, OpenAI, Anthropic, Groq, Hugging Face, clés privées PEM, `apikey=` littéraux et secrets du pipeline codés en dur |

## Politique de sécurité du contenu

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;
font-src 'self'; connect-src 'self' https://api.coingecko.com https://api.frankfurter.dev
https://api.twelvedata.com https://api.gdeltproject.org https://api.worldbank.org;
worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'
+ <meta name="referrer" content="no-referrer">
```
(`index.html`, balise meta : GitHub Pages ne permet pas d'en-têtes personnalisés ; `frame-ancestors` n'est donc pas applicable.) `style-src 'unsafe-inline'` est requis par les styles en ligne de React et du moteur de graphiques ; aucun script en ligne n'est autorisé.

## Risques résiduels (documentés)

- Un appareil déverrouillé donne accès aux données locales et à la clé Twelve Data : utilisez le code de verrouillage iOS.
- Safari peut purger le stockage d'un site non installé inutilisé 7 jours : installez la PWA et exportez des sauvegardes.
- Le dépôt étant public, la **structure** de l'univers suivi (`config/universe.json`) est visible ; elle ne contient rien de personnel. Ne mettez pas vos positions dans ce fichier.
- Le contenu des actualités provient de tiers : ATLAS n'affiche que titres et liens ; vérifiez les sources.
- ATLAS Intelligence : un dossier de portefeuille contient vos positions ; il ne quitte l'appareil que si vous le copiez/exportez vers un service d'IA dont vous acceptez les conditions.

## Signaler une vulnérabilité

Ouvrez une issue privée (*Security → Report a vulnerability*) sur le dépôt.
