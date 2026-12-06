# Module « Partie Kevin » et écran « Nutritionniste » (v0.5)

## Nouveau en v0.5 : pilotage (ordinateur)
- Sélecteur de site **Toute la ferme / Bréhand / Plessala** toujours proposé ; calculs séparés = lignes `site` de `MCA_mois` et de `Cout_lot_jour` (Claude Arvorik les calcule).
  Coût par lot : Plessala = lots dont le site ou le nom contient « Plessala » ; Bréhand = les autres (Plémy, Maguelo compris). Site sans ligne : « pas encore de chiffres ».
- **MCA prix payé** (`mca_reelle_eur_1000l`) et **MCA prix de base constant** (`mca_prix_constant_eur_1000l`) **côte à côte**, écart dû au prix du lait, **coût alimentaire €/1 000 L**,
  tableau mois par mois (payé, base, écart, coût alimentaire) et courbe 12 mois.
- **Stocks et commandes à passer** : carte remplie par `ARVORIK.modules.stocks.alertes(ctx)` (base de la ferme, quantités seulement, jamais de prix).
  Les chiffres d'argent restent lus seulement par l'API Partie Kevin. Rien n'est ajouté dans `apps-script-kevin/Code.gs`.
- À faire par Claude Arvorik dans le Sheet de chiffres : lignes `site = Bréhand` et `site = Plessala` (en plus de `Ferme`) dans `MCA_mois`, lots de Plessala dans `Cout_lot_jour`.

## Nouveau en v0.4 (réponses de Kevin du 06/12)
- **K1** nutritionnistes : **rations + analyses + lait**, jamais de MCA, de prix ni de coût, **même si une case est cochée**.
  L'API ne donne aux nutritionnistes que `rations` (onglet `Rations`, quantités sans prix), `analyses` et `lait` (MCA_mois réduit aux colonnes sans euro, rangé sous `lait`) ;
  `cout_lot`, `cout_propositions` et `prix` sont réservés à Kevin ; puis un filtre (`sansArgent_`) retire de toute réponse à un nutritionniste
  les champs dont le nom parle d'argent (eur, prix, coût, MCA, marge, montant, HT, TTC, TVA, facture) et les textes qui contiennent un montant.
  L'écran refait le même filtre. Vérifié par `tests/kevin_api.test.js` (nutritionniste avec toutes les cases cochées et un Sheet piégé) et `tests/kevin_module_test.js`.
- **K2** MCA : **toute la ferme** (site « Ferme ») montrée d'abord ; réglage `kevin.mca_site`.
- **K3** alertes des **30 derniers jours** (une alerte sans date n'est pas montrée) ; réglage `kevin.alertes_jours` (1 à 365).
- **K4** clés dans les **propriétés du script**, jamais dans un fichier : `PK_CLE_KEVIN`, `PK_CLE_CLAUDE` (Claude Arvorik), `PK_CLE_FERME` (fonction `creerCles`), en plus des jetons de l'onglet Acces.
  Le lien du tableau de bord privé n'est plus dans le code : propriété `PK_TABLEAU_URL` (renvoyée à Kevin seulement).
  Côté téléphone de Kevin : si aucun jeton n'est gardé, le module le demande à la base (`kevin.jeton`, demande au socle) avant d'afficher l'écran « colle ton jeton ».
- **GNR (G4)** : `gnr_reception_ajouter` (Claude Arvorik, Kevin) écrit une réception de gasoil **avec le prix** dans le Sheet stable
  « Partie Kevin – Saisies » (onglet `Gnr_receptions`) ; `gnr_receptions` la relit (Kevin, Claude : tout ; base ferme : litres seulement).

Fichiers : `modules/kevin.js`, `modules/kevin.css`, `apps-script-kevin/Code.gs` (+ `appsscript.json`).
Tests : `tests/kevin.html`, `tests/kevin_playwright.py`, `tests/kevin_api.test.js`.
Installation par Kevin : `docs/deploiement_partie_kevin.md`.

## Ce que fait le module

Deux écrans dans `modules/kevin.js` :

| Module | Rôle | Groupe | Contenu |
|---|---|---|---|
| `kevin` | kevin seulement | `kevin` | MCA du dernier mois (tuiles + écart au mois d'avant), courbe 12 mois (réelle et prix du lait constant), coût par lot, coût des propositions des nutritionnistes, alertes, journal des consultations, lien vers le tableau de bord privé. |
| `nutritionniste` | nutritionniste | `kevin` | Seulement ce que Kevin a coché parmi rations, analyses, lait (jamais MCA, prix, coût) + « Ton journal ». |

Règles tenues :
- Les chiffres viennent de l'API Partie Kevin (`kevinApiUrl` dans `config.js`), **à chaque affichage**.
- Rien n'est gardé : ni IndexedDB, ni localStorage, ni sessionStorage, ni cache du service worker.
  L'appel se fait avec `cache: 'no-store'` et `credentials: 'omit'`, en POST (le jeton n'est pas dans l'adresse).
- Quand l'appli passe en arrière-plan (`visibilitychange`, `pagehide`), les chiffres sont effacés de l'écran. Au retour, ils sont relus.
- Seul le **jeton personnel** est gardé sur le téléphone (clé `arvorik_jeton_partie_kevin`), comme le lien personnel de l'appli. Bouton « Oublier mon jeton ».
- Jeton refusé (coupé par Kevin) : il est oublié et l'écran redemande un jeton.
- Mode démo (`kevinApiUrl` vide) : chiffres **inventés**, bandeau « EXEMPLE – chiffres inventés ».
- Aucun chiffre sur la tuile d'accueil.

## L'API Partie Kevin (`apps-script-kevin/Code.gs`)

Projet Apps Script **séparé**, sur le compte arvorik.bzh. Jamais dans la base de la ferme.
Le code ne contient aucune donnée, aucun prix, aucun jeton, aucun identifiant de fichier.

### Les fichiers lus

- **Chiffres** : le Google Sheet le plus récent du dossier, nommé `AAAA-MM-JJ – Partie Kevin – vN`.
  Le plus récent = la date du nom, puis le plus grand `vN`, puis la dernière modification.
  Les noms hors modèle (« (copie) »…), la corbeille et les fichiers .xlsx sont ignorés.
- **Accès et journal** : le Sheet stable `Partie Kevin – Accès et journal`, même dossier. Créé par `installer`.
- Le dossier : propriété du script `DOSSIER_ID`, trouvée par `installer` (ou écrite à la main).

### Onglets du Sheet de chiffres (colonnes de `partie_kevin_v1`)

| Onglet | Colonnes |
|---|---|
| Prix_aliments | code_ferme, mois, prix_eur_t_brut_ht, source (+ fournisseur, produit_facture…) |
| MCA_mois | mois, site, mca_reelle_eur_1000L, mca_prix_constant_eur_1000L, mca_eur_vl_jour, cout_alim_eur_1000L, lait_livre_L, nb_vl_moyen, source |
| Cout_lot_jour | date, site, lot, cout_eur_ht_animal_jour, cout_eur_ht_lot_jour, source (+ animaux, complet) |
| Cout_propositions | id_proposition, cout_eur_ht_animal_jour, source (+ lot, cout_ration_actuelle_eur_ht_animal_jour, ecart_eur_ht_animal_jour, complet) |
| Choix_traitements | protocole, etape, produit_retenu, produit_secours, raison_sans_montant, valide_veto, date |
| Alertes | date, type, texte (+ niveau : info, attention, urgent) |
| Rations (v0.4) | date, code_lot (ou lot), code_ferme, aliment, kg_brut_animal_j, kg_ms_animal_j (+ libres) ; toute colonne d'argent est ignorée |
| Analyses (facultatif) | toutes colonnes ; lu si l'onglet existe |

Sheet stable **« Partie Kevin – Saisies »** (créé à la première saisie, id dans la propriété `SAISIES_ID`), onglet `Gnr_receptions` :
`id | date | produit | fournisseur | numero_bon | numero_facture | litres_livres | prix_eur_1000l_ht | montant_eur_ht | source | saisi_par | date_maj | statut | remarque`
(statut « à compléter » tant que litres ou prix manquent).

Les en-têtes sont lus par leur nom (minuscules, sans accent). Les anciens noms du format v1 du 05/12
(`code_lot`, `cout_eur_ht_animal_j`, `vl_traites_moy`, `date_heure`…) sont acceptés.
L'API renvoie les noms en minuscules (`mca_reelle_eur_1000l`, `lait_livre_l`…).

### Onglet « Acces » (Sheet stable)

`prenom | role | jeton | actif | date_fin | rations | mca | analyses | lait | prix | note`

- `role` : `kevin` (tout), `nutritionniste` (ce qui est coché, sans argent), `ferme` (choix des traitements, litres GNR), `claude` (réceptions GNR ; de préférence par la propriété `PK_CLE_CLAUDE`).
- Cases pour un nutritionniste : `rations` = onglet Rations (quantités) ; `lait` = MCA_mois réduit à mois, site, lait_livre_l, nb_vl_moyen (sans euro) ; `analyses` = onglet Analyses. Les cases `mca` et `prix` ne sont plus jamais ouvertes à un nutritionniste (K1).
- Lignes créées au départ : Kevin (actif), Vitalac et Le Gouessant (inactifs, rien de coché), Base ferme (actif).
- Couper un accès : `actif = non` ou une `date_fin` passée. Effet immédiat.

### Onglet « Journal » (Sheet stable)

`date_heure | qui | role | action | filtre | nb_lignes | resultat | sheet_lu`
Chaque appel, accepté ou refusé, à la seconde (heure de Paris). Le jeton n'est jamais noté.
Au plus 30 refus de jetons inconnus notés par tranche de 10 minutes.

### Actions

Appel : `POST` texte JSON `{action, jeton, ...}` (ou `GET ?action=…&jeton=…`). Réponse JSON `{ok, action, version, lu_le, cache:"no-store", qui, sheet_lu, ...}` ou `{ok:false, code, erreur}`.

| Action | Qui | Renvoie |
|---|---|---|
| `moi` | tous | prénom, rôle, droits |
| `resume` | kevin, nutritionniste | tout l'écran en un appel. Kevin : `mca`, `cout_lot`, `propositions`, `rations`, `analyses`, `alertes` (`alertes_jours`), `journal`, `liens`. Nutritionniste : `rations`, `analyses`, `lait`, `mon_journal` |
| `mca` | Kevin (tout) ; nutri avec lait (colonnes sans euro) | `depuis` (AAAA-MM), `site` ; renvoie `site_defaut: "Ferme"` (K2) |
| `cout_lot` | Kevin | `date` (AAAA-MM-JJ) ; sinon dernier jour connu |
| `cout_propositions` | Kevin | `id` ; sinon les 30 plus récentes |
| `prix` | Kevin | `code_ferme` ; sinon dernier prix de chaque code |
| `rations` | Kevin ; nutri avec rations | `date` ; sinon dernier jour connu ; jamais de prix |
| `analyses` | analyses | 50 plus récentes |
| `alertes` | Kevin | 30 derniers jours (`jours` ou `alertes_jours`, ou `depuis`) |
| `gnr_receptions` | kevin, claude, ferme | réceptions de gasoil ; ferme : id, date, produit, fournisseur, numero_bon, litres_livres, statut, source |
| `gnr_reception_ajouter` | kevin, claude | `date`, `produit`, `fournisseur`, `numero_bon`, `numero_facture`, `litres_livres`, `prix_eur_1000l_ht`, `montant_eur_ht`, `source`, `remarque` ; même id ou même date + bon + facture = mise à jour (cases vides gardées) |
| `journal` | Kevin | lignes + compte par personne sur 30 jours |
| `mon_journal` | kevin, nutritionniste | ses propres consultations |
| `choix_traitements` | kevin, **ferme** | voir ci-dessous |

En-têtes HTTP : Apps Script ne permet pas d'en écrire. La réponse est servie par Google sans cache ;
l'appli ajoute `cache: 'no-store'`. L'API n'utilise pas CacheService : chaque appel relit le Sheet.

## Pour l'agent santé : action `choix_traitements` avec le jeton de la base ferme

But : la base de la ferme connaît les produits retenus par protocole, **sans aucun montant**.

- Jeton : propriété `PK_CLE_FERME` de la Partie Kevin (ou ligne `Base ferme` de l'onglet Acces). Claude Arvorik la copie dans les **propriétés du script de la base ferme** : `PK_JETON_FERME`, et l'adresse `/exec` dans `PK_API_URL` (K4). Jamais dans le code.
- Ce jeton sert aussi au module GNR de la base (`gnr_receptions` : litres seulement).
- Ce jeton ne permet **que** `choix_traitements`, `gnr_receptions` (litres) et `moi`. Tout le reste est refusé (`code: "droit"`).
- Réponse : seulement les lignes `valide_veto = oui`, seulement 7 colonnes. Toute colonne en plus de l'onglet (même un prix) n'est jamais envoyée. Un texte qui ressemble à un montant (€, prix, coût, HT…) est remplacé par « (texte retiré : il contenait un montant) ».

```json
{"ok":true,"action":"choix_traitements","filtre":"valide_veto = oui","sheet_lu":"2026-12-06 – Partie Kevin – v1",
 "lignes":[{"protocole":"TS01","etape":"1. …","produit_retenu":"…","produit_secours":"…",
            "raison_sans_montant":"…","valide_veto":"oui","date":"2026-12-06"}],"nb_lignes":1}
```

Appel depuis l'Apps Script de la base ferme (GET, serveur à serveur) :

```js
function choixTraitementsValides_() {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty("PK_API_URL"), jeton = props.getProperty("PK_JETON_FERME");
  if (!url || !jeton) return null;   // pas réglé : garder le « retenu » de la fiche TS
  var r = UrlFetchApp.fetch(url + "?action=choix_traitements&jeton=" + encodeURIComponent(jeton),
                            {muteHttpExceptions: true, followRedirects: true});
  var j = JSON.parse(r.getContentText());
  return j.ok ? j.lignes : null;
}
```

Ces lignes n'ont aucun montant : la base ferme peut les garder (c'est la seule donnée de la Partie Kevin qu'elle a le droit de garder).
Le téléphone d'un salarié n'appelle jamais l'API Partie Kevin.

## Réglages

- `config.js` : `kevinApiUrl` (vide = démo).
- Tableau de bord privé : propriété `PK_TABLEAU_URL` du script de la Partie Kevin (plus dans le code).
- Réglages de l'appli : `kevin.mca_site` (Ferme), `kevin.alertes_jours` (30).

## Besoins du socle

1. Charger `modules/kevin.js` et `modules/kevin.css`. Le fichier enregistre **deux** modules : `ARVORIK.modules.kevin` et `ARVORIK.modules.nutritionniste`. Le socle doit parcourir `ARVORIK.modules` après chargement (ou lister `kevin` dans `modules/index.js` et prendre aussi `nutritionniste`).
2. Appeler `rendre(el, ctx)` **à chaque affichage** de l'écran : c'est ce qui relit les chiffres.
3. Rôle `kevin` = l'ancien `admin` de la v0.2.
4. Onglet du groupe `kevin` : « Partie Kevin » pour Kevin, « Chiffres » pour un nutritionniste.
5. Service worker : ne jamais mettre en cache une réponse d'une autre origine (déjà le cas en v0.2) ; ne pas mettre `kevinApiUrl` dans une file hors ligne.
6. Si une Content-Security-Policy est ajoutée : `connect-src` doit permettre `https://script.google.com` et `https://script.googleusercontent.com`.
7. Le module utilise `ctx.esc` et `ctx.fr` s'ils existent (sinon les siens). Il n'utilise pas `ctx.api`.

## Ce qui reste

- Déploiement par Kevin (guide) puis `kevinApiUrl` dans `config.js`.
- Onglet `Analyses` à créer dans le Sheet de chiffres si Kevin veut montrer les analyses.
- Alertes : marquer « lue ».
- Onglet `Rations` à remplir par Claude Arvorik dans le Sheet de chiffres (quantités du jour par lot, sans prix).
- Socle : action `kevin.jeton` (voir `docs/demandes_socle_v04_gnr.md`).
- Côté base ferme : `choixTraitementsValides_()` à brancher par l'agent santé.
