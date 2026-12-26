# Module Veaux (v0.5) – niches, plan lacté, taxi à lait, veaux malades (+ lait des veaux v0.4)

Copie de l'onglet **« Niches »** de l'Excel « Veaux & cuve » (demande de Kevin du 06/12/2026, point 6). L'Excel est lu **une fois**,
en lecture seule, par l'import Apps Script ; ensuite tout se fait dans l'appli. Aucun prix, aucun identifiant de fichier dans le code
(propriété de script `VEAUX_EXCEL_FICHIER`). Démo : veaux, niches et consignes **inventés** (n° à 5 chiffres 991xx).

Fichiers : `modules/veaux.js` (+ `.css`), `apps-script/Veaux.gs`, tests `tests/veaux_niches_test.js`, `tests/veaux_niches_gs_test.js`,
`tests/veaux_playwright.py`, `tests/veaux_lait_gs_test.js` (v0.4).

## Santé 1 « l'appli ne trompe plus » (25/12/2026)
- **SD-4** : « Veau malade » → « Fiche suivie » : le nom de la fiche et la consigne « passe par Diagnostic… » ; plus aucun chiffre ni produit
  de l'ancienne base (interrupteur `MASQUER_ANCIENNES_DOSES`).
- **SD-11** : bandeau « Veaux pas à jour depuis le JJ/MM » après 3 jours sans fiche modifiée (`majLe`, renvoyé par `veaux.niches`).
- **SD-12** : « N'ont pas bu ce matin : … » en tête, avec les n° (`buvees[].pasBu`) ; une buvée notée sans réseau garde son jour.
- **SD-13** : sans réseau, « aujourd'hui » = le jour du téléphone ; une saisie en attente reste à l'écran.
- **SD-15** : réhydratant daté du jour où on le note, jamais du début du traitement ; même maximum en tout que le bouton « Réhydratant ».
- **Signe grave** : même phrase et mêmes mots que pour les vaches (`ARVORIK.signeGrave`), dès le signe touché ou écrit, avant la photo et sans réseau ;
  un signe touché reste en tête de la fiche jusqu'à « mieux » ou la fin.
- Tests : `tests/sante1_veaux_*`.

## Écran (groupe Veaux, onglets en haut)

- **Niches** (nouveau, par défaut) :
  1. **Plan lacté** en haut (tableau J1 → J100) ; Kevin : « Modifier le plan lacté ».
  2. **Taxi à lait** du jour : gros totaux **matin** et **soir**, détail PLE + additifs / lait entier + PLE / lait appentis ;
     colostrum compté à part ; grammes d'additifs si Kevin a réglé les g/L.
  3. **À faire** : alertes (mêmes que « Ma journée »), bord rouge / orange / jaune / bleu.
  4. **Allée des niches, d'ouest (n° 1) en est** : une ligne par niche (un veau par niche), repères (silo, fumière) en séparateurs,
     cases à plusieurs veaux (box, appentis) avec leurs litres, « à placer » à la fin. Par veau : n° de niche, n° du veau, **J** (jours de vie),
     sexe · race · **couleur de robe**, lait du jour, étiquettes (malade, à revoir, traitement, réhydratant x/3, vaccin à faire…).
     Niche libre : toucher pour mettre un veau. **Vue tableau** (par défaut sur ordinateur ≥ 900 px) : toutes les colonnes de l'Excel.
  5. Kevin et Xavier : **Consignes de soins écrites dans l'Excel**, « À VALIDER PAR LE VÉTÉRINAIRE ».
- **Fiche d'un veau** (toucher la ligne) : place, sexe, race, robe, naissance, mère, lait du jour ; gros boutons : **Veau malade**,
  Revoir (mieux / pareil / pire), Réhydratant, Fin du traitement, Vaccin / écornage / sevrage, 1re buvée, Modifier la fiche / changer de niche,
  Sortir le veau ; cartes Malade, Vaccins et soins (avec « Fait »), 1re buvée, **Historique complet** (photos : qui, quand).
- **Naissances** et **Lait tank 2** : écrans v0.4 inchangés (naissance, buvées matin / soir, lait tank 2 + M4Use, égout).

## Jours de vie, plan lacté, taxi

- **Jours de vie** = (date du jour − date de naissance) + 1, comme l'Excel (J1 = jour de la naissance). Dates en jours UTC (heure d'été sans effet).
- **Plan lacté** (réglage `veaux.plan_lacte`, JSON, écrit par `veaux.plan_ecrire`, Kevin seul) ; valeurs de départ = la demande :

| Jours | Lait (litres **par buvée**) | Type |
|---|---|---|
| J1 | 4 L de colostrum, Brix > 22 | colostrum (à part) |
| J2 | 3 L de colostrum de 1re ou 2e traite | colostrum |
| J3 | 3 L de colostrum, Brix > 15, au seau à tétine | colostrum |
| J3 à J20 | 3 L matin et soir | PLE + additifs |
| J21 à J27 | 3,5 L matin et soir | PLE + additifs |
| J28 à J35 | 4 L matin et soir | lait entier + PLE |
| J36 à J50 | 5 L matin et soir | lait entier + PLE |
| J51 à J65 | 6 L le matin uniquement | lait appentis |
| J66 à J75 | appentis + 4 L le matin | lait appentis |
| J76 à J99 | appentis + 2 L le matin | lait appentis |
| J100 | sevrée | — |

  La **1re ligne** qui contient le jour compte (J3 = colostrum, avant « J3 à J20 »). L'éditeur signale trous et recouvrements.
  Types : `colostrum`, `ple`, `entier`, `appentis`, `sevre` ; moments : `matin_soir`, `matin`, `soir`, `jour` (hors taxi), `aucun`.
- **Décalage** (champ du veau, Kevin ou Xavier) : l'Excel ajoute « +2 », « +6 »… aux jours de vie des veaux d'une case pour nourrir
  le lot ensemble ; l'appli garde ce décalage (lu dans la formule à l'import) et affiche « plan calé sur J… ».
- **Taxi à lait** (mêmes formules que l'Excel) : matin = PLE + additifs + lait entier + PLE + lait appentis ; soir = PLE + additifs
  + lait entier + PLE. Colostrum, sevrés, sortis : pas au taxi. Vérifié (hors dépôt) sur l'onglet Niches du 06/12 : avec le plan de l'Excel,
  mêmes totaux matin et soir que l'Excel ; avec le plan de la demande, les veaux à J3 passent au colostrum (totaux un peu plus bas).
- **Réhydratant** : 3 jours au plus (refusé au-delà, côté téléphone et côté serveur). Dans l'Excel, « X » dans Réhydratant met le lait à 0 :
  c'est une consigne de soin, donc rangée « à valider par le vétérinaire » (`rehydratant_sans_lait`) ; tant qu'elle n'est pas validée, le lait compte.

## Vaccins, écornage, sevrage (calendrier du plan, réglable par Kevin)

Repères écrits dans l'Excel « Niches » (**à confirmer par le vétérinaire**), en jours de vie réels :
Rispoval dès la naissance (à faire J1–J3, en retard après), écornage J10–J20 (« sans corne » = pas d'écornage), Bovigrip J15–J30,
rappel Bovigrip 1 mois après le 1er (prévenu 3 j avant, en retard 3 j après), sevrage au début de la ligne « sevré » du plan (J100),
Baycox 2 jours après le sevrage. La dose écrite dans l'en-tête de l'Excel n'est pas reprise.
Une cellule « fait » sans date compte comme faite (le rappel ne peut alors pas être calculé).

## Veau malade

- **Photo obligatoire** (`ctx.photoEtape`, `obligatoire: 'oui'`, galerie `veau_diarrhee`) : pas d'enregistrement sans photo, refusé aussi par le serveur.
  La photo va dans Drive (« Arvorik – photos veaux ») ; l'historique garde **qui l'a prise** (prénom de la personne connectée) et **quand** (heure de la photo sur le téléphone).
- Signes, observations, **fiche suivie** : liste des fiches **validées** de la base santé (`sante.base`, population veau) avec leurs étapes et produits
  (moteur du module Santé, choix validés par le vétérinaire) ; sans fiche validée : « appelle Kevin », jamais de médicament inventé.
  Bouton « Consigne guidée (module Santé) » (`ctx.aller('sante', {numero, nouveau: 1})`).
  **v0.6.0** : bouton « Diagnostic v6 » à côté, **seulement si la santé v6 est ouverte pour la personne** (`ARVORIK.sante6.ouvertPour(ctx)`,
  réglage `sante.v6.ouvert_pour`) : `ctx.aller('sante', {diag6: {numero, cat: 'veau', source: 'veaux'}})`. Sinon le bouton n'existe pas.
- **Traitement en cours** (début, fin ; fin obligatoire si une fiche est choisie), réhydratant 1 à 3 jours, « à revoir le » (demain par défaut).
- Suivi : mieux / pareil / pire + photo presque obligatoire ; **« pire » = message à Xavier** (à Kevin si c'est Xavier) et alerte rouge.
- Fin du traitement (guéri ou pas) : la fiche est remise à zéro, **tout reste dans l'historique** (onglet « Veaux – historique », ajouts seulement).

## Consignes de soins de l'Excel (diarrhée, Parofor, Parfor, propylène, réhydratant)

L'import range les textes du haut de l'onglet qui parlent de diarrhée, Parofor, Parfor, propylène ou réhydratant dans le réglage
`veaux.consignes_excel`, statut **« à valider »**. Le serveur ne les envoie **qu'à Kevin et aux responsables** (Xavier) tant qu'elles ne sont pas validées ;
les salariés ne les voient pas du tout. Quand le vétérinaire a validé, Kevin touche « Validée par le vétérinaire » (date) → `veaux.consigne_valider` ;
la consigne s'affiche alors dans le formulaire « Veau malade » et la carte Malade, avec la date de validation. Kevin peut aussi la marquer « pas une consigne ».

## Alertes pour « Ma journée »

`ARVORIK.modules.veaux.alertes(ctx)` → Promise de
`[{id, module: 'veaux', niveau: 'urgent' | 'retard' | 'a_faire' | 'en_cours', couleur: 'rouge' | 'orange' | 'jaune' | 'bleu', titre, texte, lien, animaux}]`,
triées rouge → bleu. `id` stable pour la journée (ex. `veaux-revoir-99143-2026-12-06`). `lien` = `veaux?veau=N` (un veau) ou `veaux`.
- rouge : veau « pire » au dernier contrôle ; orange : veau à revoir en retard, vaccin / écornage / sevrage / Baycox en retard ;
  jaune : veau à revoir aujourd'hui, vaccin… à faire (regroupés par soin : « Bovigrip à faire : 3 veaux ») ; bleu : veaux en traitement.
- Données gardées 2 minutes (`veaux.niches`) ; en cas d'erreur : `[]`. La tuile de l'accueil donne les veaux présents, le taxi matin / soir et le nombre d'alertes.

## Droits

Salariés (rôle `salarie`) et Kevin, comme avant (`mod_veaux_roles_`). Salariés : tout noter (veaux, soins, malade, suivi).
**Responsables** (réglage `veaux.responsables`, défaut « Xavier ») et Kevin : voient les consignes à valider, règlent le décalage du plan.
**Kevin seul** : plan lacté, validation des consignes (pour le vétérinaire), allée.

## Base (onglets créés au premier enregistrement)

- « Veaux – allée » : Ordre · Type (niche | case | repere) · Nom · Remarque.
- « Veaux – fiche » (colonnes lues par leur nom) : N° veau · Emplacement · Date de naissance · Sexe · Race · Couleur de robe · Mère · Décalage ·
  Attention · 1re buvée (initiales, Brix, litres, vacciné) · Rispoval · Écornage · Remarque écornage · Bovigrip · Rappel · Baycox · Sevrage · Statut
  (présent | sevré | sorti) · Malade depuis · Signes · Fiche suivie · Traitement début / fin · Réhydratant début / fin · À revoir le · Dernier suivi ·
  Remarque · Créé / Modifié par, le.
- « Veaux – historique » : Horodatage · Date · Prénom · N° veau · Emplacement · Évènement · Détail · Photo · Photo prise par · Photo prise le · Id.
- Une **naissance** notée avec un n° de boucle crée aussi la fiche du veau, « à placer » (jamais bloquant).

Actions : `veaux.niches`, `veaux.veau` {numero} (fiche + historique), `veaux.veau_ecrire` {numero, ancien?, champs}, `veaux.soin`
{numero, type: rispoval | ecornage | bovigrip | rappel | baycox | sevrage | sortie, date, remarque, sansCorne, liberer, motif},
`veaux.malade`, `veaux.suivi`, `veaux.traitement_fin`, `veaux.rehydratant`, `veaux.plan_ecrire`, `veaux.consigne_valider`, `veaux.allee_ecrire`.
Toutes les écritures passent par la file hors réseau (`_ecriture`) ; l'écran se met à jour tout de suite (même règles côté téléphone).

## Import initial des niches (Kevin, une fois)

1. Propriétés de script de la base : `VEAUX_EXCEL_FICHIER` = id du classeur « Veaux & cuve » ; `VEAUX_EXCEL_ONGLET` (défaut « Niches »).
   Le compte de la base doit pouvoir **lire** ce classeur.
2. Éditeur Apps Script › exécuter `veauxImporterNiches()` ; lire le rapport (journal d'exécution, et « Journal appli »).
3. Refus si les onglets ont déjà des lignes ; `veauxImporterNichesRemplacer()` garde d'abord une **copie datée** des deux onglets.

Ce que fait l'import : en-tête repéré par « Numéro », « Veau », « Date de naissance » (colonnes par leur nom) ; n° de niche → niche ;
SILO, FUMIERE… → repères ; BOX 1… → case, avec les veaux en dessous jusqu'à la ligne vide ; plusieurs veaux sans nom de case → case
« Sans nom k » (à renommer) ; un veau seul sans place → « à placer » ; deux veaux sur la même niche → « n bis » ; dates « le 23/11/2026 »,
« fait le 06/11 » (année devinée, jamais dans le futur ; année fausse signalée), « sans corne » ; décalage lu dans la formule des jours de vie ;
couleurs de la légende (jaune = à surveiller, magenta = apprend à boire, rouge = traitement → rapport) ; 1re buvée « initiales + Brix + litrage
+ vacciné » (lu si possible, texte gardé) ; notes (historique maladie, traitements en cours, réhydratant, colonne sans titre) → historique
« import Excel » ; veaux de plus de `veaux.age_max_import` (120) jours ou « sevrée » écartés ; arrêt après 15 lignes vides.
Le plan lacté n'est pas importé (valeurs de la demande). Rien n'est écrit dans l'Excel.

## Ce qui reste / à trancher (voir le rapport de l'agent)

- J3 : la demande dit colostrum > 15 Brix ; l'Excel ne donne plus de colostrum à J3 depuis le 22/12/2025. Plan de départ = demande ;
  Kevin supprime la ligne J3 colostrum s'il veut l'Excel.
- « Vacciné ou pas » (1re buvée) : la mère ou le veau ? Champ neutre « vacciné : oui / non ».
- Calendrier des vaccins et consignes de l'Excel : à faire valider par le vétérinaire ; aucune fiche santé « veau » validée dans la base actuelle ?
- Photo obligatoire sans exception : téléphone en panne = appeler Kevin.

## Lait des veaux (v0.4, inchangé)

Le **lait des veaux** lu chaque jour dans Horizon (réponse L1 de Kevin, 06/12/2026). Volumes seulement, jamais de prix.

### Chaîne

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

### Parseur tolérant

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

### Jours coupés

Un export glissant coupe souvent son premier et son dernier jour : ils sont marqués « Jour complet = non ». À l'import suivant,
une date n'est remplacée que si le nouveau fichier a **au moins autant de traites** : un jour coupé n'écrase jamais un jour complet.
Relancer l'import sans nouveau fichier ne change rien.

### Tests (lait)

- `node tests/veaux_lait_gs_test.js` : 2 faux exports (`tests/donnees/horizon_dernieres_traites_FAUX_*.csv`, données inventées) :
  colonnes repérées, sommes par destination, jours coupés, fusion, import complet (faux Drive et faux onglet), action `veaux.lait`.
- `python3 tests/sante_v04_playwright.py` : carte « Lait des veaux » en 390 × 844 (Kevin et salarié).
