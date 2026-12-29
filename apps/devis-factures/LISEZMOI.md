# Devis et factures

Application de devis et de factures pour artisans et petites entreprises en France. Elle s'utilise sur téléphone et sur ordinateur, dans Claude ou en ouvrant `index.html` dans un navigateur.

## Ce qu'elle fait

- **Devis** : lignes, parties, options, remises, plusieurs taux de TVA, catalogue de prix, modèles par métier, aperçu en direct, signature au doigt, avenants.
- **Photo d'un devis écrit à la main** : Claude lit la photo, un PDF ou quelques phrases et prépare les lignes. La personne vérifie. Un prix absent reste vide, et des prix écrits TTC peuvent être passés en HT.
- **Factures** : complète, acompte, situations d'avancement, solde, avoir, retenue de garantie, autoliquidation, franchise de TVA.
- **Suivi** : paiements, retards, relances prêtes à envoyer par WhatsApp ou courriel, liste des choses à faire.
- **Fichiers** : PDF avec données Factur-X, journal des ventes et livre des recettes pour Excel, archive de tous les PDF, sauvegarde complète.
- **Plusieurs entreprises** dans la même application, chacune avec ses clients, ses numéros et ses couleurs.

## Où vont les données

| Ouverture | Enregistrement |
| --- | --- |
| Dans Claude | Base de données de l'artefact, la même sur tous les appareils du compte |
| Fichier ouvert dans un navigateur | Ce navigateur seulement ; l'application le signale |

Remettre une sauvegarde ajoute et remplace des fiches. Elle ne touche ni aux factures émises ni aux numéros déjà donnés.

Une photo envoyée à la lecture part chez Claude et n'est pas gardée par l'application. Aucun autre service n'est appelé.

Dans Claude, la page déclare ces capacités :

```json
{
  "db": { "rules": [{ "path": "", "read": "admin", "write": "admin" }] },
  "downloads": {},
  "sample": { "images": true },
  "ui": { "claims": "all" }
}
```

## Règles de calcul

- Montants en centimes entiers. Le total d'une ligne est arrondi au centime.
- TVA calculée une fois par taux, sur la base du taux, comme le demande la norme EN 16931.
- Remise globale partagée entre les taux, au centime près.
- La somme HT de l'acompte, des situations et du solde est toujours égale au devis. Le TTC peut différer de quelques centimes, parce que chaque facture arrondit sa propre TVA.
- La retenue de garantie baisse le net à payer, jamais la TVA.
- Le numéro est donné au moment de valider, à un seul appareil à la fois. Une facture émise ne se modifie plus : elle se corrige par un avoir.

## Mentions légales : ce qui a été vérifié

Relevé fait en décembre 2026, par recherche en ligne. Les pages officielles n'ont pas toutes pu être ouvertes : fais relire tes premiers documents par un comptable.

| Sujet | Règle suivie | Source |
| --- | --- | --- |
| Franchise de TVA | « art. 293 B du CGI » jusqu'au 31/12/2026, puis « art. L. 233-3 du CIBS » | [BOFiP](https://bofip.impots.gouv.fr/bofip/14901-PGP.html/identifiant=BOI-RES-TVA-000253-20261007) |
| Mentions d'une facture | Identités, SIREN du client professionnel, nature de l'opération, pénalités, 40 € | [economie.gouv.fr](https://www.economie.gouv.fr/entreprises/gerer-son-entreprise-au-quotidien/gerer-sa-comptabilite-et-ses-demarches/mentions-obligatoires-dune-facture-tout-savoir) |
| Déchets sur un devis de travaux | Quantité, tri, point de collecte, coût | [Article L541-21-2-3](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000041570415), [article D541-45-1](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000042879507) |
| TVA à taux réduit | Le client certifie que les conditions sont remplies | [BOFiP](https://bofip.impots.gouv.fr/bofip/14834-PGP.html/identifiant=BOI-LETTRE-000280-20260909) |
| Vente hors établissement | 14 jours de rétractation, aucun paiement avant 7 jours | [DGCCRF](https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/petits-professionnels-vous-avez-14-jours-pour-vous-retracter-en-cas-de-contrat-conclu-hors-etablissement) |
| Facture électronique | Réception depuis le 01/09/2026, émission au 01/09/2027 pour les petites entreprises | [Légifiscal](https://www.legifiscal.fr/reperes-fiscaux/facturation-electronique-calendrier-obligations.html) |

## Limites

- L'application **n'est pas une plateforme agréée**. À partir du 1er septembre 2027, une petite entreprise assujettie à la TVA devra transmettre ses factures entre professionnels par une plateforme agréée. Les PDF contiennent déjà les données Factur-X (profil EN 16931) que ces plateformes lisent.
- Elle **n'a pas d'attestation de logiciel de caisse** et ne prétend pas en avoir une. Ce point compte surtout pour les ventes à des particuliers avec TVA.
- Le texte d'attestation pour la TVA réduite est une rédaction simple, à comparer au modèle de l'administration.
- La signature au doigt est une signature simple, sans vérification d'identité.
- Elle est prévue pour quelques milliers de documents.

## Organisation

- `js/outils.js`, `calcul.js`, `documents.js`, `numerotation.js`, `mentions.js` : règles, sans accès à la page.
- `js/mise-en-page.js` place chaque élément sur la feuille ; `rendu-svg.js` et `rendu-pdf.js` dessinent la même mise en page à l'écran et dans le PDF.
- `js/facturx.js` écrit le fichier XML joint au PDF.
- `js/stockage.js` enregistre, `actions.js` change les données, `ecran-*.js` affichent.
- `style.css` porte tout l'aspect : les couleurs du thème clair et du thème sombre sont au début du fichier.
- `lib/` et `polices/` : bibliothèques et polices, avec leurs licences. Geist sert à l'interface, Barlow aux documents et aux PDF.

## Tests

```bash
ECC_TEST_ONLY=apps/devis-factures node tests/run-all.js
```
