# Module Veaux (v0.4) – lait des veaux

Le module Veaux (naissances, colostrum, buvées) est décrit avec Repro dans `docs/repro.md`. Cette page décrit
l'ajout v0.4 : le **lait des veaux** lu chaque jour dans Horizon (réponse L1 de Kevin, 06/12/2026). Volumes seulement, jamais de prix.

## Chaîne

1. **PC des robots** : chaque jour, export Horizon « Liste des dernières traites », filtre 0 à 7 jours (0 à 14 si l'ouverture
   est rapide), en CSV, déposé dans le dossier Drive « Horizon – Liste des dernières traites »
   (consigne : `logiciel/deploiement/consigne_export_horizon_lait_veaux.md`, hors dépôt).
2. **Apps Script de la base** (`apps-script/Veaux.gs`) : `veauxLaitImporter()` (déclencheur quotidien vers 10 h, installé une fois
   par `veauxLaitInstallerDeclencheur()`) lit les fichiers du dossier, du plus ancien au plus récent, puis les range dans le
   sous-dossier « importés » (rien n'est effacé).
3. Pour chaque **date**, il somme les litres par **destination** : tank 1, tank 2 (veaux), M4Use, égout (lait jeté), autre.
4. Onglet **« Veaux – lait (Horizon) »** : Date · Tank 1 · Tank 2 (veaux) · M4Use · Égout (lait jeté) · Autre ·
   Lait aux veaux (tank 2 + M4Use) · Total · Nb de traites · Unité · Jour complet · Destinations non reconnues · Fichier · Importé le.
5. Action **`veaux.lait`** {jours} (14 par défaut, 60 au plus) → `{jours:[{date, tank1, tank2, m4use, egout, autre, veaux, total, traites, unite, complet, inconnues}]}`.
   L'écran Veaux affiche les 7 derniers jours (Veaux, Jeté, Tank 1). Kevin voit en plus les destinations pas reconnues.

## Parseur tolérant

- Colonnes repérées **par leur nom**, dans n'importe quel ordre : date de la traite (« Date de traite », « Date et heure »,
  « Date »… ; une colonne qui ne contient que l'heure est écartée en regardant les données ; dates de vêlage, IA… ignorées),
  quantité de lait (« Production lait », « Lait (kg) », « Quantité »… ; jamais « Lait moyen », débit, durée, taux, quartiers)
  et destination (« Destination du lait », « Destination », « Vanne »…).
- En-tête cherché dans les 15 premières lignes (lignes de titre et de filtre au-dessus acceptées) ; ligne « Total » ignorée.
- Séparateur `;`, `,` ou tabulation ; guillemets ; BOM ; UTF-16 ou Windows-1252 (export Windows) ; nombres « 1 234,5 ».
- Dates jj/mm/aaaa [hh:mm], aaaa-mm-jj[Thh:mm] ou date de Sheets. Fichier Google Sheets lu tel quel ; Excel : seulement si le
  service avancé Drive est activé (sinon message : « exporter en CSV »).
- Destination : tank 1, tank 2, M4Use, égout / drain / jeté. Un texte inconnu n'est **pas deviné** : il va dans « Autre » et
  apparaît dans « Destinations non reconnues ». Kevin le range avec le réglage `veaux.lait_destinations`
  (JSON, ex. `{"Seau veau": "m4use"}`).
- Unité lue dans l'en-tête (L ou kg) et notée telle quelle : aucune conversion inventée.

## Jours coupés

Un export glissant coupe souvent son premier et son dernier jour : ils sont marqués « Jour complet = non ». À l'import suivant,
une date n'est remplacée que si le nouveau fichier a **au moins autant de traites** : un jour coupé n'écrase jamais un jour complet.
Relancer l'import sans nouveau fichier ne change rien.

## Tests

- `node tests/veaux_lait_gs_test.js` : 2 faux exports (`tests/donnees/horizon_dernieres_traites_FAUX_*.csv`, données inventées) :
  colonnes repérées, sommes par destination, jours coupés, fusion, import complet (faux Drive et faux onglet), action `veaux.lait`.
- `python3 tests/sante_v04_playwright.py` : carte « Lait des veaux » en 390 × 844 (Kevin et salarié).
