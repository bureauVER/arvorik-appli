# Module Repro (et écran Veaux) – appli Arvorik v0.4

Aucun prix. Phrases courtes : Kevin lit sur téléphone.

## Nouveau en v0.4 (réponses de Kevin du 06/12)
- **RP1** nouvelle stabulation **400 places au printemps 2028** : réglage `nouvelle_stabu_mois` = `2028-04` (Kevin peut le changer).
- **RP2** vaches « Ne pas inséminer » : elles **sortent quand elles font moins de 25 L/j** (réglage `npi_lait_seuil`). Avec le lait du jour (colonne facultative de l'export « Vaches – état repro » : « Lait moyen 7 j (L) », « Lait du jour (L) »…, lue par `Repro.gs` dans `lait`) : sortie = jour où le lait passe sous le seuil, avec une baisse de 8 % par mois (réglage `baisse_lait_pct`, proposé) ; déjà sous le seuil : sortie dans la semaine. Sans lait connu : sortie étalée sur 60 j (comme avant). Liste « Ne pas inséminer » (vache, lait, sortie estimée) dans le Prévisionnel. En démo, le lait est **inventé** (marqué).
- **RP3** vaches des **Trois Villages** : la source sera le logiciel de Plessala (nom à confirmer) ; en attendant, **Kevin écrit l'effectif** (carte « Vaches des Trois Villages » du Prévisionnel → réglages `plessala_autres` + `plessala_autres_date`). Rappel si jamais saisi ou saisi il y a plus d'un mois.
- **RP4** vaches au-delà des places : **comptées « en trop », pas vendues** dans le calcul (elles restent et vêlent) ; le texte de l'alerte le dit.

## Ce que fait le module

**Repro** (`modules/repro.js`, `modules/repro.css`, `apps-script/Repro.gs`), pour Kevin (rôle `kevin` / `admin` ; Kevin peut l'ouvrir à Xavier) :

- **Prévisionnel** sur 36 mois, mois par mois : vaches à la traite à **Bréhand** et à **Plessala**, vaches « en trop » (plus que les places), taries (1re phase, Maguelo), prépa vêlage, vêlages, réformes. Graphe en barres (touche une barre = détail du mois) + tableau.
- **Vêlages** : les 13 prochains mois. Sûr = gestation confirmée dans Horizon. Probable = inséminée, pas confirmée (avec la chance en %). Estimé = animal vide aujourd'hui, ou 2e vêlage.
- **Indicateurs** : IVV, IVIA1, réussite en IA1 (vaches, génisses), réussite toutes IA, TG21, TS21, part de semence sexée, réussite sexée / conventionnelle, âge au 1er vêlage, âge à la 1re IA. 12 derniers mois et 12 mois d'avant.
- **Réglages** : toutes les hypothèses, modifiables par Kevin (bouton « Essayer » = sur le téléphone seulement ; « Enregistrer pour tout le monde » si le socle fournit `ctx.reglageEcrire`).
- **Alertes** : vaches en trop, mois avec moins de 8 vêlages, génisses en retard d'IA, inséminées depuis plus de 60 j sans gestation confirmée, exports Horizon de plus de 7 jours.

**Veaux** (`modules/veaux.js`, `modules/veaux.css`, `apps-script/Veaux.gs`), pour les salariés et Kevin, version simple :

- **Nouvelle naissance** : mère (liste des vêlages attendus), date, heure, sexe, vivant ou mort-né ; boucle posée + n° ; **pesée à la bascule** ; **Brix du colostrum** (bon si ≥ 22 %, sinon « prévenir Kevin » et message à Kevin) ; **colostrum bu** (litres, heure, façon). Repère « 4 L dans les 2 h » affiché comme *conseil – à valider par Kevin*.
- **Photos presque obligatoires** (boucle, écran de la bascule, réfractomètre) avec lecture du chiffre : `ctx.photoEtape(... {obligatoire: 'presque', lireChiffre: true, exemples: 'veaux_boucle' | 'veaux_bascule' | 'veaux_brix'})`. Le chiffre lu remplit la case si elle est vide ; le salarié corrige. Sans photo : une raison est obligatoire et enregistrée.
- **Buvée** du matin et du soir : tous ont bu ? sinon les n° des veaux. Photo facultative.
- Liste : vêlages attendus (J-5 à J+10), naissances des 14 derniers jours.
- **Lait des veaux** : pas encore (en attente des explications de Kevin sur le rapport Horizon « Liste des dernières traites »).

## Données

Dossier Drive **08_Reproduction_renouvellement** (cherché par son nom ; sinon propriété du script `REPRO_DOSSIER_ID`). Pour chaque export, `Repro.gs` prend le **plus récent par son titre** (date « AAAA-MM-JJ » au début, puis « – vN », puis date de modification). Google Sheets ou CSV.

| Clé | Titre cherché | Colonnes utilisées |
|---|---|---|
| vaches | « Vaches – état repro » | N° animal, N° national, dates de naissance et d'arrivée, Site, Lot, Rang, Dernier vêlage, État de production, État repro, Dernière IA, Gestante, Vêlage prévu, Ne pas inséminer |
| genisses | « Génisses et veaux – état repro » | idem (femelles seulement) |
| ia | « Inséminations sur 24 mois » | Date, N° d'identification, Catégorie, Rang de lactation, Jours de lactation, Rang de l'IA, Taureau, Type |
| velages | « Historique des vêlages » | Date, Événement, N° d'identification, Rang, Veaux femelles |
| sorties | « Sorties détaillées » | Date, N° d'identification, Catégorie, Type de sortie, Sexe (pas le motif) |
| effectifs | « Effectifs par catégorie et troupeau, jour par jour » | dernière ligne seulement (contrôle) |

Les deux « état repro » viennent de l'inventaire Horizon (Bréhand seulement). Les vaches d'Arvorik passées à **Plessala** ne sont pas dans l'inventaire : elles sont **retrouvées dans l'historique** (vêlage ou IA dans les 450 derniers jours, pas de sortie, pas dans l'inventaire) – 20 au 05/12 (Horizon en compte 22 en lait).

L'API renvoie un objet compact (`colsAnimaux`, `animaux`, `velages`, `ia`, `sorties`, `effectifs`, `sources`, `dateInventaire`, `dateExport`), mis en cache 6 h (morceaux de 90 ko). Le téléphone garde le dernier objet reçu (localStorage `arvorik_repro_donnees`, pas de prix) pour marcher sans réseau.

**Onglets créés par Veaux.gs** dans la base de construction :
- « Veaux – naissances » : Horodatage, Date, Heure, Prénom, Mère, Sexe, Veau (vivant / mort-né), Boucle posée, N° de boucle, Poids bascule (kg), Brix colostrum (%), Colostrum bu (L), Heure colostrum, Façon, Photo boucle, Photo bascule, Photo Brix (lien Drive ou « sans photo : raison »), Chiffres lus sur les photos, Remarque.
- « Veaux – buvées » : Horodatage, Date, Moment, Prénom, Tous ont bu, Veaux qui n'ont pas bu, Photo, Remarque.
- Photos : dossier Drive « Arvorik – photos veaux ».

## Formules

Notations : *auj* = jour du calcul ; *G* = durée de gestation ; période = 12 mois (365 j).

**Semence sexée** : nom du taureau qui finit par « espace + X » (`/\sX$/`, règle de Kevin). « 95 - OREX » n'est pas sexée. Implant d'embryon = « embryon ». Pas de taureau = inconnu.

**Durée de gestation G** = médiane de (vêlage − IA fécondante), l'IA fécondante étant la dernière IA 260 à 300 j avant le vêlage. Observé : 277 j.

**Conception** d'un vêlage = IA fécondante si trouvée, sinon vêlage − G. Gestation en cours (Horizon « Gestante ») = dernière IA si elle colle au vêlage prévu (± 30 j), sinon vêlage prévu − G.

**IVV** = moyenne de (vêlage − vêlage précédent) pour les vêlages de la période, 2e veau et plus. Écarts < 300 j ou > 1 000 j écartés (trous de Horizon, 2021 incomplet).

**IVIA1** = moyenne des jours de lactation le jour de la 1re IA après le vêlage (vaches, rang de l'IA = 1).

**Résultat d'une IA** (seulement si elle a plus de 45 j) :
- réussie : elle est l'IA fécondante d'un vêlage, ou de la gestation en cours ;
- ratée : une autre IA 4 à 250 j après, ou un vêlage plus de 250 j après, ou l'animal est « non gestante » à l'inventaire ;
- inconnue (pas comptée) : animal vendu ou à Plessala sans suite connue, inséminée non confirmée.

**Réussite** = réussies ÷ (réussies + ratées). IA1 = rang de l'IA 1. Fenêtre : IA du [auj − 365 − 45 ; auj − 45].

**TG21** (vaches) : la fenêtre est coupée en cycles de 21 j. Une vache compte dans un cycle si elle est présente tout le cycle, a vêlé depuis plus de 50 j (attente réglable), n'est pas gestante au début du cycle, et n'a pas « ne pas inséminer » (sauf jusqu'à 21 j après sa dernière IA). TG21 = conceptions dans le cycle ÷ vaches comptées. **TS21** = vaches inséminées dans le cycle ÷ vaches comptées (TG21 ≈ TS21 × réussite).

**Âge au 1er vêlage** = médiane (vêlage de rang 1 − naissance), animaux encore présents. **Âge à la 1re IA** = idem avec la 1re IA des génisses.

« 12 mois d'avant » : les IA ne sont connues que depuis le 05/12/2024 (export de 24 mois) ; réussite, TG21 et TS21 y sont incomplets (signalé à l'écran).

Valeurs au 06/12/2026 (exports du 05/12) : IVV 392 j (165 vêlages), IVIA1 66 j, réussite IA1 vaches 35 %, génisses 57 %, toutes IA vaches 36 %, TG21 11 %, TS21 33 %, semence sexée 3 % des IA, âge au 1er vêlage 24,6 mois, âge à la 1re IA 14,7 mois. IVV et IVIA1 vérifiés par un calcul Python séparé.

### Prévisionnel

Chaque animal suit un **parcours** : en lait → tarie (vêlage − 60 j) → prépa (vêlage − 14 j) → vêlage → en lait, etc. Quand un vêlage n'est pas connu, l'animal est découpé en plusieurs **branches pondérées** (la somme des poids = 1) :

- **Gestante** (Horizon) : vêlage prévu de Horizon (sûr).
- **Inséminée, non confirmée** (IA de moins de G − 10 j) : branche « probable » de poids *p* (réussite observée : 36 % vaches, 53 % génisses) avec vêlage = IA + G ; le reste (1 − *p*) comme une vache vide revue 21 j après l'IA.
- **Vache vide** : la date de conception est tirée de la **loi observée** « jours entre vêlage et IA fécondante » (2 dernières années, médiane 98 j), en ne gardant que les valeurs plus grandes que les jours déjà passés depuis son vêlage ; 6 branches (quantiles). S'il reste moins de 5 valeurs : loi géométrique avec le TG21 (cycles de 21 j). Puis vêlage = conception + G.
- **Génisse vide** : même méthode avec la loi observée de l'âge à la conception (1er vêlage médian 24,5 mois).
- **Après un vêlage prévu** : vêlage suivant tous les *I* jours, *I* = moyenne des jours vêlage → conception + G (388 j).
- **« Ne pas inséminer »** = réforme décidée : sortie quand le lait passe sous 25 L/j (RP2) ; lait inconnu : sortie étalée sur les 60 jours qui viennent (3 dates).
- **Réforme au hasard** : probabilité de rester = exp(−h × jours), h = −ln(1 − 30 %)/365. La 1re année, on retire du taux la part déjà décidée (« ne pas inséminer » ÷ vaches), pour ne pas compter deux fois.
- **Génisses** : pertes et ventes h_g = −ln(1 − 4 %)/365 (observé : génisses et veaux femelles sortis sur 12 mois).
- **Veaux femelles** : à chaque vêlage, 41 femelles gardées pour 100 vêlages (observé sur 2 ans : veaux femelles enregistrés). Celles qui peuvent vêler avant la fin des 36 mois sont ajoutées (groupées par mois de naissance).

**Moyenne du mois** : pour chaque jour, on additionne le poids des branches dans chaque état (en lait, tarie, prépa) ; puis moyenne sur les jours du mois. Vêlages et réformes = sommes sur le mois.

**Répartition** : les vaches suivies à Bréhand (y compris Maguelo, Plémy, génisses) vont à Bréhand jusqu'à 210 places ; le reste va à Plessala avec les vaches d'Arvorik déjà là-bas et les vaches des Trois Villages (réglage, 0 par défaut), jusqu'à 110 places ; au-delà : « en trop » (comptées, pas vendues dans le calcul : RP4). À partir du mois de la nouvelle stabulation (avril 2028 : printemps 2028, RP1), Bréhand a 400 places et les vaches de Plessala sont rapatriées.

Contrôle au départ : 211 vaches en lait à Bréhand (Horizon : 213 le 05/12), 17 vaches d'Arvorik en lait retrouvées à Plessala (Horizon : 22).

## Réglages (`ctx.reglage('repro.<clé>', défaut)`, vide = observé)

| Clé | Défaut | Source |
|---|---|---|
| tarissement_j | 60 | Kevin |
| prepa_j | 14 | Kevin (environ 2 semaines) |
| reforme_pct | 30 | Kevin (environ 30 %) |
| npi_lait_seuil | 25 L/j | Kevin (RP2) |
| baisse_lait_pct | 8 % par mois | proposé |
| npi_delai_j | 60 (lait inconnu) | proposé |
| attente_j | 50 | proposé (TG21) |
| jours_ouverts_j | observé (98) | |
| gestation_j | observé (277) | |
| reussite_vache_pct / reussite_genisse_pct | observé (36 / 53) | |
| age_velage1_mois | observé (24,5) | |
| femelles_par_velage_pct | observé (41) | |
| perte_genisses_pct | observé (4) | |
| cap_brehand / cap_plessala | 210 / 110 | Kevin |
| plessala_autres / plessala_autres_date | 0 / vide | saisie de Kevin (RP3) |
| nouvelle_stabu_mois / cap_nouvelle | 2028-04 / 400 | Kevin (printemps 2028, RP1) |
| delai_resultat_j | 45 | proposé |
| periode_mois / horizon_mois | 12 / 36 | proposé / Kevin |

Veaux : `veaux.brix_seuil` (22), `veaux.colostrum_litres` (4), `veaux.colostrum_heures` (2).

## Tests

- `node --check` sur `modules/repro.js`, `modules/veaux.js` (et les .gs copiés en .js).
- `node tests/repro_calcul_test.js` : 26 tests du calcul sur les exports anonymisés (IVV et IVIA1 identiques au calcul Python, places jamais dépassées, effet des réglages, RP1 à RP4).
- `node tests/repro_gs_test.js <dossier des CSV>` : `Repro.gs` avec de faux services Apps Script et les vrais CSV ; vérifie qu'il produit exactement le même objet que `tests/repro_demo_fabriquer.py`, et le cache.
- `python3 tests/repro_playwright.py [captures]` : Chromium headless 390 × 844 sur `tests/repro.html` (RP1 à RP4 compris) (socle simulé, mode démo) : 4 onglets, 36 barres, essai de réglage, naissance refusée puis acceptée, buvée, module caché aux salariés, aucune erreur console.
- Démo : `modules/repro_demo.json` = exports du 05/12/2026 **anonymisés** (numéros remplacés par des numéros qui n'existent pas dans le troupeau, pas de noms, pas d'intervenants, pas de motifs de sortie). Refaire : `python3 -I tests/repro_demo_fabriquer.py <dossier CSV> modules/repro_demo.json --anonyme`.

## Besoins du socle

1. Charger `modules/veaux.js` et `modules/veaux.css` : ajouter `'veaux'` dans `modules/index.js` (le module Veaux remplace l'écran Veaux de la v0.2, groupe `veaux`).
2. `ctx.api('repro.donnees')` → action `repro.donnees` → `mod_repro_donnees_`. En démo, le module fournit `demo['donnees']` et `demo['repro.donnees']` (les deux formes). Idem `veaux.liste`, `veaux.naissance`, `veaux.buvee`. Les réponses de démo peuvent être des Promise (la démo Repro lit `modules/repro_demo.json` à côté du script).
3. `modules/repro_demo.json` : à mettre en cache par le service worker seulement en mode démo (250 ko, 44 ko compressé).
4. Écriture d'un réglage par Kevin : `ctx.reglageEcrire(cle, valeur)` (sinon l'onglet Réglages ne fait que des essais).
5. Facultatif : `ctx.aujourdhui` (« AAAA-MM-JJ ») pour forcer le jour du calcul ; en démo, le module prend le lendemain de l'export.
6. `ctx.photoEtape` : le module Veaux a un repli simple si elle manque. Catégories d'images de comparaison à prévoir : `veaux_boucle`, `veaux_bascule`, `veaux_brix`, `veaux_refus`.
7. Photos dans la file hors réseau : une naissance peut porter 3 photos (≈ 3 × 300 ko en base64) ; prévoir la place (IndexedDB plutôt que localStorage).
8. Apps Script : `Repro.gs` et `Veaux.gs` utilisent `ongletApi_` et `journalApi_` d'`Api.gs`. Le compte qui exécute l'API doit pouvoir lire le dossier 08 (fichiers de villeesrenault et d'arvorik.bzh).

## Ce qui reste

- Lait des veaux (rapport « Liste des dernières traites ») : attente des explications de Kevin.
- Vaches des Trois Villages : brancher le logiciel de Plessala (Kevin tape ses codes le 07/12 ; nom exact à confirmer) ; d'ici là, saisie à la main.
- Lait du jour par vache : ajouter la colonne « Lait moyen 7 j (L) » à l'export « Vaches – état repro » (PC des robots) pour dater les sorties des « ne pas inséminer ».
- Plessala : 20 vaches retrouvées sur 22 ; un inventaire Horizon « Tout afficher » quotidien rendrait l'état exact.
- Objectifs (IVV, IVIA1, IA1, TG21, âge au 1er vêlage) : à fixer par Kevin, puis colorer les indicateurs.
- RP4 sans réponse de Kevin : proposition gardée (vaches « en trop » comptées, pas vendues).
