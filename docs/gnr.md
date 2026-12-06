# Module GNR – carnet des pleins (v0.4)

Reprend le **carnet papier « Carnet de suivi GNR »** de la Ferme d'Arvorik (carnet n°1 du 18/10/2026).
Même vert, mêmes titres, même ordre des colonnes. **Une ligne = un plein.**
**Le carnet papier reste à la cuve (G7)** : on note sur le carnet ET dans l'appli. Aucun message « arrêt du papier ».

## Nouveau en v0.4 (réponses de Kevin du 06/12)
- **G2** 2 photos presque obligatoires : compteur de la pompe (grand compteur + index TOTAL) et compteur d'heures. Sans photo : une raison.
- **G3** chiffres lus sur les photos : ils remplissent les cases (vides, ou encore remplies par une lecture précédente) ; « Lu sur la photo : 158. Vérifie et corrige si besoin. » Ce que le salarié corrige est gardé (colonne `chiffres_corriges`).
- **G4** plus d'écran de réception (ni salarié, ni Kevin) : **Claude Arvorik** saisit les réceptions dans la Partie Kevin, avec le prix, depuis les factures myKinexo (action `gnr_reception_ajouter` de l'API Partie Kevin). Kevin voit dans l'onglet « Réceptions à la cuve » les **litres seulement**, relus à chaque ouverture (action `gnr_receptions`, jeton de la base dans la propriété de script `PK_JETON_FERME`). Rien n'est gardé dans la base.
- **G1 (06/12, 14 h)** : le choix « Chauffeur » disparaît de l'écran Plein. La personne connectée (code mail ou ancien lien) est enregistrée toute seule : `Gnr.gs` met le code du carnet qui correspond à son prénom (alias compris, « Mathéo » = « Matteo »), sinon son prénom ; ce que le téléphone envoie est ignoré. Kevin corrige après coup (fiche du plein › « Corriger la ligne » : la liste des chauffeurs y reste).
- **G5** chauffeurs, machines, codes travaux **et carnets** (index TOTAL de départ) réglables par Kevin ; import de `gnr_reglages_initiaux.csv` (hors dépôt). Chauffeurs ajoutés : BS (Bérenger), BC (Baptiste). Les noms de famille, immatriculations, heures et index de départ ne sont pas dans le code.
- **G6** alertes : écart index cuve / pleins, plein oublié, L/h anormal ; le **serveur** envoie le message à Kevin quand le plein arrive (une seule fois, même hors réseau). Seuils dans Administration › Réglages (`gnr.gnr_*`), lus aussi par le serveur.
- **G7** le carnet papier reste.

Fichiers : `modules/gnr.js`, `modules/gnr.css`, `apps-script/Gnr.gs`, `tests/gnr.html` (démo). Les CSV de reprise du carnet n°1 (données de la ferme) ne sont **pas** dans le dépôt public : ils sont gardés hors dépôt (`logiciel/hors_depot/gnr_reprise_carnet1.csv`, `gnr_reprise_receptions_carnet1.csv`), avec les immatriculations des machines (`gnr_machines_immatriculations.csv`, à saisir par Kevin dans Réglages).

**Aucun prix, aucun montant** : ni dans l'écran, ni dans la base de la ferme, ni dans le cache du téléphone. Le prix du GNR vient de la facture, dans la Partie Kevin.

## Écrans (onglets du module)

| Onglet | Qui | Contenu |
|---|---|---|
| Journal des pleins | tous | Tableau du carnet : Date, Chauffeur, Machine (code), Heures compteur, Litres GNR (grand cpt), Plein complet, AdBlue (L), Index TOTAL cuve après, Travail AVANT, Travail APRÈS. « TOTAL PAGE » en bas. Légende chauffeurs / machines / codes travaux. Gros bouton « + Noter un plein ». `!` rouge = alerte, `?` orange = case vide ou « à vérifier ». Toucher une ligne = la fiche du plein (Kevin : corriger, annuler). |
| Le carnet | tous | La couverture : carnet n°, du / au, index début, LA RÈGLE (avec le dessin du compteur de la pompe), chauffeurs, parc machines (immat., réservoirs GNR / AdBlue, heures début, heures du dernier plein). |
| Réceptions à la cuve | Kevin | **Lecture seule** : Date, Produit GNR / AdB, Fournisseur, N° bon, Litres livrés, origine de la saisie. Saisies par Claude Arvorik dans la Partie Kevin. Pas de prix ni montant. |
| Contrôle | Kevin | A = index cuve fin − index cuve début ; B = total des litres notés ; écart A − B (« si important : plein non noté, fuite, vol ? »). Par carnet, par mois, ou dates au choix. Tableau par machine (pleins, litres, heures, L/h de plein à plein). Liste des alertes. |
| Réglages | Kevin | Listes chauffeurs / machines / codes travaux / carnets modifiables. Import des réglages de départ (CSV). Seuils (lecture). Reprise d'un carnet papier (coller un CSV). |

### Saisie d'un plein (même ordre que le carnet)
1. Date (aujourd'hui par défaut) ; 2. Chauffeur (code, par défaut la personne connectée : « Matteo » = MG) ;
3. Machine : gros boutons 6R1 … TAT + « Autre » (écrire laquelle) ; sous le choix : désignation, immatriculation, réservoir GNR / AdBlue ;
4. Heures compteur (« à noter AVANT de remplir ») + **photo du compteur d'heures** ; rappel du dernier plein de la machine ;
5. Rappel « remets le GRAND compteur à 0 » ; Litres GNR + **photo du compteur de la pompe** (grand compteur + index TOTAL sur la même photo) ;
6. Plein complet (case, cochée par défaut) ; 7. AdBlue (L) ou case « plein d'AdBlue ✓ » (grisé si la machine n'a pas d'AdBlue) ;
8. Index TOTAL cuve après (rappel du dernier index et de l'index attendu) ; 9-10. Travail AVANT / APRÈS (codes ; APRÈS = AVANT par défaut) ; remarque.

Les chiffres lus sur les photos (via `ctx.photoEtape(..., {lireChiffre:true})`) remplissent les cases vides, en orange avec « Lu sur la photo : vérifie et corrige si besoin ». La photo de la pompe donne les 2 chiffres : le groupe de 6-7 chiffres = index TOTAL, le groupe de 1-4 chiffres = litres (fonction `lirePompe`).

### Contrôles à la saisie
- **Bloquant** : litres > réservoir de la machine (« Un plein ne peut pas dépasser le réservoir ») ; AdBlue > réservoir AdBlue ; case obligatoire vide (date, machine, litres, heures sauf « Autre », index) ; photo ni prise ni excusée (si réglage photos ≠ « non »).
- **À confirmer** (case « Je confirme, c'est bien ça ») : heures plus petites que le dernier plein de la machine ; saut de plus de 300 h ; index pas plus grand que le dernier noté.
- **Alertes** (enregistrées, message à Kevin via `ctx.messages.envoyer`) :
  - *Plein oublié* : (index − index précédent) − litres notés > tolérance (5 L) ; les pleins notés sans index entre les deux sont comptés.
  - *Écart de cuve* : litres notés − (index − index précédent) > tolérance.
  - *Consommation anormale* : L/h de plein complet à plein complet (litres / heures depuis le plein précédent, en ajoutant les pleins sans heures entre les deux) à plus de 40 % de la moyenne de la machine (au moins 2 mesures avant) ; ou moins d'1 h pour plus de 30 L.
- Le serveur refait les contrôles bloquants et recalcule les alertes (colonne `alertes`), il ne fait pas confiance au téléphone.

## Onglets de la base de construction

**Gnr_pleins** : id, horodatage, date (texte AAAA-MM-JJ), chauffeur, saisi_par, machine, machine_autre, heures, litres_gnr, plein_complet (oui/non), adblue_l, adblue_plein (oui), index_cuve_apres, travail_avant, travail_apres, remarque, photo_pompe (id Drive), photo_heures (id Drive), raison_sans_photo_pompe, raison_sans_photo_heures, lu_pompe, lu_heures, choix_exemple, confirme (ce que le salarié a confirmé), alertes, statut (ok / alerte / à vérifier / annulé), source (appli / carnet papier), modifie (date + qui a corrigé).

+ `chiffres_corriges` (v0.4, à la fin : « litres lu 158 → 159 »).

**Gnr_receptions** : n'est plus écrit (v0.4). S'il existe (v0.3), ses lignes sont encore montrées à Kevin (« base (v0.3) »).

**Gnr_machines** (les 4 listes, colonne `liste`) : liste (chauffeur / machine / travail / carnet), code, libelle (prénom, désignation ou travail), nom, immat, reservoir_gnr, reservoir_adblue, heures_debut, alias (autre écriture du prénom), actif (oui/non), note, du, au, index_debut (v0.4, ajoutées à la fin d'un vieil onglet). Rempli tout seul au premier appel (sans heures ni index : à importer).

Photos : Drive, dossier « Arvorik – Photos GNR » (id gardé dans la propriété de script `GNR_DOSSIER_PHOTOS`). Jamais sur GitHub.

## Actions de l'API (`apps-script/Gnr.gs`)
| Action | Qui | Fait |
|---|---|---|
| `gnr.donnees` | tous sauf nutritionnistes | listes + carnets + tous les pleins (+ réceptions relues dans la Partie Kevin, litres seulement, si Kevin ; `receptionsEtat` si la Partie Kevin n'est pas branchée) |
| `gnr.plein` | tous sauf nutritionnistes | ajoute un plein (photos -> Drive, contrôles, alertes, message à Kevin si alerte). Même `id` renvoyé 2 fois = pas de doublon (file hors réseau). |
| `gnr.plein_modifier` | Kevin | corrige une ligne ou change son statut (annulé / ok / à vérifier), trace dans `modifie` |
| `gnr.reception` | personne | refusée : « saisies par Claude Arvorik dans la Partie Kevin » |
| `gnr.listes` | Kevin | remplace les listes chauffeurs / machines / travaux / carnets |
| `gnr.controle` | Kevin | A, B, écart sur une période (du, au) |
| `gnr.reprise` | Kevin | ajoute des pleins d'un carnet papier (sans doublon par id) |

## Réglages (`ctx.reglage`) – valeur « (proposé) » du formulaire de Kevin
| Clé | Défaut | Sens |
|---|---|---|
| gnr_photos | `presque` | G2 : 2 photos presque obligatoires (pompe + heures). `oui` / `non` possibles |
| gnr_lecture_auto | `true` | G3 : chiffres lus sur la photo, le salarié corrige |
| gnr_alertes | `toutes` | G6 : écart cuve + plein oublié + conso anormale. `ecart` = sans la conso ; `aucune` |
| gnr_tolerance_index | 5 | litres d'écart toléré entre l'index et le plein |
| gnr_seuil_conso | 40 | % d'écart toléré sur les L/h |
| gnr_saut_heures | 300 | heures au-delà desquelles on fait confirmer le compteur |
| gnr_ecart_important | 50 | litres : écart A − B en rouge au contrôle |
| gnr_carnets | `[]` | carnets papier, seulement si l'onglet Gnr_machines n'a pas de ligne « carnet » |

Les seuils sont déclarés par le module (`reglages`) : ils apparaissent dans Administration › Réglages sous `gnr.gnr_*`. Le serveur lit les mêmes clés (`reglageApi_`).

## Reprise du carnet n°1 (18/10 → 06/11/2026) – fichiers hors dépôt
- `logiciel/hors_depot/gnr_reglages_initiaux.csv` : colonnes `liste;code;libelle;nom;immat;reservoir_gnr;reservoir_adblue;heures_debut;alias;actif;note;du;au;index_debut`. Chauffeurs, machines (immatriculations, heures au début du carnet), codes travaux, carnet n°1 et son index de départ. → Réglages › « Importer les réglages de départ » › « Enregistrer les listes ».
- `logiciel/hors_depot/gnr_import_carnet1.csv` : colonnes `type;n;page;date;chauffeur;chauffeur_ecrit;machine;machine_autre;machine_ecrit;heures;litres_gnr;plein_complet;adblue_l;adblue_plein;index_cuve_apres;travail_avant;travail_apres;travail_ecrit;statut;a_verifier;remarque;produit;fournisseur;numero_bon;litres_livres`. 42 lignes `plein` (16 « à vérifier », raison dans `a_verifier`) → Réglages › « Reprendre un carnet papier ». 3 lignes `reception` **sans prix** : ignorées par l'appli, à reprendre par Claude Arvorik dans la Partie Kevin avec le prix.
- Corrections de Kevin appliquées : PN → NP ; BS = Bérenger ; BC ajouté ; « AN » laissé tel quel, à vérifier ; JCB TM420S → « Autre (démo) » ; 6R1 1 762,7 h (26/10) et CVX 7 840,8 h (04/11) : « compteur à vérifier » (tâche : relever les compteurs).
- Démo (`modules/gnr.js`, `tests/gnr_test.js`) : carnet **inventé** de 42 pleins, index de départ fictif 100 000.

## Besoins du socle
- `modules/index.js` : ajouter `'gnr'` ; `sw.js` : garder `modules/gnr.js` et `modules/gnr.css` hors réseau.
- Actions `gnr.<action>` routées vers `mod_gnr_<action>_(u, p)`. Le bloc `demo` répond aux 2 écritures : `'gnr.donnees'` et `'donnees'`.
- Écriture mise en file hors réseau : renvoyer `{ok:true, enFile:true}` (le module lit aussi `horsLigne`, `file`, `queued`). La file doit accepter 2 photos en base64 (≈ 2 × 300 ko) ; le serveur ignore un `id` déjà reçu.
- `ctx.photoEtape` : le module l'appelle une fois par photo et ajoute son bouton « Refaire ». Catégories d'images de comparaison demandées : `gnr_compteur_pompe`, `gnr_compteur_heures` (photos de référence à mettre dans Drive). Pour la pompe, `chiffreLu.texte` doit contenir tout le texte lu (les 2 nombres), pas seulement `nombre`.
- Écran Administration → Réglages : les clés `gnr.gnr_*` (déclarées par `reglages` du module).
- Propriétés du script de la base : `PK_API_URL` et `PK_JETON_FERME` (voir `docs/demandes_socle_v04_gnr.md`).
- Tuile : groupe `plus` ; pour Kevin, état `alerte` s'il y a des alertes sur 7 jours (lu dans le cache local, sans prix).
- Le module lit `ctx.utilisateur.role === 'kevin'` (ou droit `admin`) pour les onglets Kevin ; le serveur vérifie aussi.

## Tests
- `node --check modules/gnr.js` et `apps-script/Gnr.gs` (copié en .js).
- `node tests/gnr_test.js [gnr_import_carnet1.csv]` : calculs (alertes, contrôle A/B, lecture pompe, réservoir), import CSV, aucun index réel, pas de « arrêt du papier ».
- `node tests/gnr_gs_test.js` : Gnr.gs avec de faux services : réceptions relues sans prix, refus de `gnr.reception`, carnets, message à Kevin, réglage `gnr_alertes`, vieil onglet complété.
- `python3 tests/gnr_playwright.py <captures>` : démo 390 × 844 (plein lu puis corrigé, plein trop gros refusé, contrôle, réceptions en lecture seule, import des réglages, vue salarié) ; 0 erreur console.

## Reste à faire
- Tester avec l'API réelle (copie de la base) et la vraie Partie Kevin.
- Photos de référence des compteurs (galerie « À quoi ça ressemble le plus ? »).
- Kevin : vérifier les 16 lignes « à vérifier » et le code « AN » ; relever les compteurs 6R1 et CVX.
- G1 : colonnes à ajouter / enlever sur l'écran « Plein » : Kevin ne les a pas encore dites.
