# Module Santé (v0.4)

**v0.4 (réponses de Kevin du 06/12/2026)** : les choix de la ferme ne sont plus écrits dans le code. Ils sont lus dans la
base santé **v3** (`base_sante_v3.json`, hors dépôt, bloc `reglages`) ; un réglage de Kevin (`sante.<chemin>`) passe avant.

| Réponse | Ce que fait l'appli | Lu dans |
|---|---|---|
| SA1 | message automatique à Kevin **seulement pour le rouge** (plus de message pour l'orange) | `reglages.messages.auto_niveaux` |
| SA3 | Alexis n'a pas accès au module (écran et API `sante.base`) | `reglages.acces.exclus` |
| SA4 | photo de la **vache entière** presque obligatoire (étapes DEBOUT, BOITE, SG05_APPUI, et nouvelle étape VACHE_ENTIERE sur SG06, SG20, SG22) ; jamais rendue facultative | `reglages.photos.etapes` (`toujours: true`) |
| QK01-02 | drench : produit et volume d'eau lus dans la base (dose = étiquette) ; réservé aux salariés formés : liste vide → seul Kevin, l'appli dit aux autres « Pas toi… appelle Kevin » | `soins_simples.SS03` (`autorises`, `autorises_reglage`), `reglages.drench.autorises` |
| QK04-05 | seuils BHB : ceux des chemins de la base ; la question BHB n'apparaît que si « Elle mange ? » = moins ou rien | question `BHB` avec `si` |
| QK06 | fiche « couchée après vêlage » inchangée ; variante « calcium par le salarié si personne ne répond en 15 min » **inactive**, montrée à Kevin seul (« pas en service ») | `chemins[].variantes` (`active: false`) |
| QK07, QK14, QK15 | calcium au vêlage, produits de soin en stock, qui appelle le véto pour un avortement : textes de la base (aucun produit ni dose dans ce dépôt) | `soins_simples`, `stock_ferme`, chemins |
| QK08 | ordre d'appel Kevin → Xavier → clinique de l'Arguenon après 10 min | `reglages.appel` |
| QK10 | pas de question Mastigram+ : elle vaut « pas de kit » → conduite sans test ; réactivable | question `SG08_MASTI` avec `actif_si` / `valeur_si_inactif`, `reglages.mastigram.disponible` |
| QK13 | oblets retirés de TS06 (« à confirmer avec le véto ») | `protocoles_valides.TS06` |
| I1 | images du « Bovin malade » montrées seulement si `images.bovin_malade_autorise` = oui (posé au déploiement) | réglage du socle |

Nouveaux champs de la base compris par le module : `question.si` (conditions, même format que les chemins),
`question.actif_si` + `valeur_si_inactif`, `soin.autorises` / `autorises_reglage` / `reserve`, `chemin.variantes[]`
(`active`, `statut`, `consigne`, `a_valider_par`), `reglages.*`. Journal des changements : `logiciel/sante/base_sante_v3_changements.md`.

Le salarié signale un animal malade et reçoit une consigne. Parcours (maquettes Sante_signe, Sante_questions, Sante_consigne) :

1. **L'animal et le signe** : numéro (fiche lue par l'API : nom, lactation, jours de vêlage), vache / génisse / veau, un bouton de signe (boutons de la base). « Veau malade » et « Autre signe » ouvrent une liste. « Couchée / se lève mal » passe à « Couchée après vêlage » si elle a vêlé depuis 3 jours ou moins.
2. **Les vérifications** : les questions du signe. Les réponses connues par Horizon sont pré-remplies (on peut les corriger). Les questions déjà posées ne reviennent pas quand une fiche renvoie vers une autre.
3. **La consigne** : le niveau d'urgence (URGENT, DANS L'HEURE, À SOIGNER, SURVEILLER), qui appeler, ce qu'il faut faire dans l'ordre, les soins simples, le traitement, le recontrôle, les points « à savoir ». Le bouton « C'est fait » est enregistré.

Le bouton **« Appeler Kevin »** est en haut de chaque écran.

## Photos presque obligatoires (demande de Kevin du 06/12)

Chaque étape d'observation affiche un bloc photo (`ctx.photoEtape`) avec la galerie « À quoi ça ressemble le plus ? » (`ctx.images`). Toucher une image remplit la réponse, que le salarié peut corriger. Pour passer sans photo, il faut une raison : appareil en panne, animal dangereux, urgence ou autre. Kevin voit la raison.

| Question (clé de la base) | Galerie | Lecture du chiffre |
|---|---|---|
| TEMP, TEMPV (température) | temperature | oui (écran du thermomètre) |
| BHB | bhb | oui (écran du lecteur) |
| CMT | cmt | oui (palette : « + », « ++ »…), à confirmer |
| BOUSE, SG09_GRAVE (bouses) | bouses | non |
| SV01_SANG (diarrhée du veau) | veau_diarrhee | non |
| SV01_OEIL (déshydratation du veau) | veau_oeil | non |
| SG13_ASPECT (fouille vaginale, écoulement) | ecoulement_vaginal | non |
| MAMELLE, SG08_GRADE (mamelle, premiers jets) | mamelle_lait | non |
| SG08_MASTI (Mastigram+) | mastigram | non |
| SG18_GROS (œdème) | oedeme | non |
| BOITE, SG05_APPUI (boiterie) | boiterie | non |
| SG05_PIED (pied levé) | pied | non |
| DEBOUT (état général) | etat_general | non |
| SG21_ASPECT, SG17_TYPE, SV03_CHAUD, SG24_QUOI | oeil, plaie, veau_nombril, matrice | non |
| PHOTO (photo générale d'un signe) | selon le signe (ex. SG20 → etat_corporel) | non |

- **Chiffre lu** : il remplit la case. Le salarié doit le confirmer (« Oui, c'est ça ») ou le corriger avant de continuer. Un chiffre hors des limites (ex. 30 à 44 °C) est signalé.
- **Pas de doublon** : une même galerie n'est demandée qu'une fois par passage (les fois suivantes, la photo est facultative). La question « Photo » générale ne s'affiche pas si le signe a déjà une étape photo.
- **Catégories d'images** : la liste est dans `docs/images_categories.json`. Chaque catégorie a un groupe, un titre, ce que la photo doit montrer, et `remplit` (les réponses données quand on la touche). Le même contenu est dans `modules/sante.js` (constante `IMAGES`) ; `tests/sante_test.js` vérifie que les deux sont identiques et que chaque réponse existe dans la base v2. L'agent IMAGES remplit ces catégories ; les images sont servies par l'API, jamais sur GitHub.

## Urgence et appels

- **Message automatique** : seulement pour les niveaux de `reglages.messages.auto_niveaux` (base v3 : le rouge, SA1). Dès qu'une fiche donne ce niveau, même au milieu d'un renvoi, un message part tout de suite à Kevin (`ctx.messages.envoyer({a:'kevin'})`). Pour l'orange, le salarié prévient lui-même (ordre d'appel affiché).
- **Ordre d'appel** : celui de la base (`reglages.appel.ordre`, QK08 : Kevin, puis Xavier, puis la clinique vétérinaire de l'Arguenon si personne n'a répondu au bout de `delai_clinique_min` = 10 min). Les boutons « Kevin a répondu » et « Xavier a répondu » sont enregistrés. Les numéros sont des réglages : rien n'est écrit dans le code. Sans numéro réglé, l'appli dit d'appeler avec le téléphone.

## Traitements (antibiotiques, anti-inflammatoires)

- Fiche TS citée par le chemin. Pour chaque étape, l'appli cherche dans **Choix_traitements** (Partie Kevin) la ligne du même protocole et de la même étape avec `valide_veto = oui` :
  - **Proposition 1** = `produit_retenu` ;
  - **Proposition 2 (si pas en stock)** = `produit_secours` ;
  - **Pour toutes** = les produits « tous » de la fiche.
- Sans ligne validée, l'appli affiche le produit **« retenu » de la fiche TS**. Si la fiche n'a pas de produit retenu, elle dit « demande à Kevin lequel prendre ».
- **Dose** : celle de la fiche validée par le vétérinaire. Si le produit n'est pas dans la fiche, l'appli écrit « celle de l'étiquette ». Elle n'invente jamais de dose. Elle affiche aussi le lait à séparer (délai lait et viande de la pharmacie de la base).
- Les lignes `valide_veto = non` ne sont jamais montrées aux salariés. Kevin les voit en petit (« en attente du vétérinaire »).
- Soins simples (eau, isolement, drench, calcium, propylène glycol…) : affichés comme dans la base, avec « Conseil de Claude, à valider par Kevin » et la dose de la base, sinon celle de l'étiquette.
- Protocoles PR (ex. PR05 entérites, PR17 Mastigram+) : affichés tels quels, par sections.

## Actions de l'API (apps-script/Sante.gs)

| Action | Rôle | Réponse |
|---|---|---|
| `sante.base` {version} | Lit `base_sante_v3.json` dans Drive (propriété `SANTE_BASE_FICHIER`). Allège le fichier pour le téléphone et retire toute phrase sur l'argent. Envoie aussi `reglages` et `stock_ferme`. Refuse les prénoms exclus (SA3). | `{base, version}` ou `{inchange:true}` si le téléphone a déjà cette version |
| `sante.choix` | Ouvre le plus récent classeur « Partie Kevin – vN » du dossier (propriété `SANTE_PK_DOSSIER`) et lit **uniquement l'onglet Choix_traitements**, colonnes connues seulement. Salariés : lignes `valide_veto = oui`, sans la raison. Cache 10 min. | `{source, lignes}` |
| `sante.animal` {numero} | Fiche de l'animal (fichier `SANTE_ANIMAUX_FICHIER` si réglé, sinon liste santé de 5 h 30) | `{trouve, animal}` |
| `sante.passage` | Une ligne dans **Sante_passages** (une ligne de plus à chaque correction, avec la même id et la révision suivante) | `{enregistre}` |
| `sante.photo` {id, cle, animal, base64} | Photo dans Drive (dossier `SANTE_PHOTOS_DOSSIER`, sinon « Arvorik – photos santé » est créé) et une ligne dans **Sante_photos** | `{enregistre, fichier}` |
| `sante.suivi` {id, evenement} | « fait », appels, « X a répondu » dans **Sante_suivi** | `{enregistre}` |
| `sante.jour` | Passages du jour (Kevin : tous, avec liens photos ; salarié : les siens) | `{passages}` |

**Onglet Sante_passages** : Horodatage, Date, Heure (téléphone), Prénom, Id passage, Révision, Animal, Nom, Catégorie, Signes, Fiches suivies, Chemin, Le plus probable, Niveau, Urgence, Réponses, Sources des réponses (horizon / salarié / image / photo), Pas mesuré, Photos prises, Sans photo (raison), Image choisie, Chiffres lus sur photo (vérifié ou non), Consigne donnée, Traitement affiché, Message à Kevin, Version de la base, Réponses (JSON).

**Onglet Sante_photos** : Horodatage, Id passage, Prénom, Animal, Étape, Image choisie, Fichier, Lien.

**Onglet Sante_suivi** : Horodatage, Heure (téléphone), Prénom, Id passage, Animal, Événement.

**Propriétés du script** (à régler une fois par Kevin, jamais dans le code) : `SANTE_BASE_FICHIER`, `SANTE_PK_DOSSIER`, et en option `SANTE_PHOTOS_DOSSIER` et `SANTE_ANIMAUX_FICHIER`.

## Réglages (ctx.reglage, modifiables par Kevin)

| Clé | Défaut | Rôle |
|---|---|---|
Vide = valeur de la base santé v3 (bloc `reglages`). Ces clés sont déclarées par le module (Administration › Réglages).

| `sante.photos.obligatoire` | base : `presque` | `presque` (raison obligatoire pour passer sans photo), `oui` ou `non` ; sinon l'étape de la base, sinon `photos.mode` du socle |
| `sante.lecture_chiffre` | `true` | lecture automatique du chiffre (température, BHB, CMT) |
| `sante.raisons_sans_photo` | appareil en panne, animal dangereux, urgence, autre : … | raisons proposées pour passer sans photo |
| `sante.etapes_photo` | toutes les clés du tableau ci-dessus | étapes où la photo est demandée |
| `sante.appel.ordre` | base : Kevin ; Xavier ; Clinique vétérinaire de l'Arguenon | ordre d'appel |
| `sante.appel.delai_clinique_min` | base : 10 | minutes avant d'appeler la clinique |
| `sante.tel.kevin`, `sante.tel.xavier`, `sante.tel.clinique` | vide | numéros (le 1er mot du nom, en minuscules sans accent) |
| `sante.messages.auto_niveaux` | base : rouge | niveaux qui envoient un message automatique à Kevin |
| `sante.acces.exclus` | base : Alexis | prénoms sans accès au module (SA3) |
| `sante.drench.autorises` | base : vide | prénoms des salariés formés au drench (QK02) ; vide = Kevin seul |
| `sante.mastigram.disponible` | base : non | `oui` quand les kits et l'incubateur sont là : la question du test revient |
| `images.bovin_malade_autorise` (socle) | non → **oui au déploiement** | images du « Bovin malade » (accord écrit reçu, I1) |

## Hors réseau

- La base santé reste sur le téléphone (localStorage `arvorik_sante_base`). Ce n'est pas un prix. Seule la version change, et l'API ne renvoie la base que si elle a changé.
- Les choix validés par le véto sont aussi gardés sur le téléphone (`arvorik_sante_choix`), sans la colonne « raison ».
- Les écritures partent avec `_ecriture: true` : c'est la file d'attente du socle qui les gère.
- Sans base (première ouverture sans réseau), le module affiche seulement « Appelle Kevin ».

## Mode démo

Le bloc `demo` répond aux actions `sante.*` (et sans préfixe). Il contient :

- la **structure** de 3 signes (SG04 Température, SG08 Mammite, SG15 Fraîche vêlée / cétose) avec des textes **inventés** (« Démo : consigne d'exemple ») ;
- les fiches TS01, TS05 et PR17 réduites à leurs étapes, avec des produits inventés (« Produit A (démo) »…) et « dose de démonstration » ;
- des choix de traitement d'exemple (mêmes produits inventés).
- Aucun texte, produit, dose ni source de la vraie base santé : le dépôt est public, la vraie base est servie par l'API.
- 5 animaux inventés (numéros qui n'existent pas dans le troupeau).

Un bandeau dit « Démo : extrait de 3 signes, pas une consigne réelle ». La vraie base (et la mention « brouillon à valider par Kevin ») ne vient que de l'API.

## Tests

- `node --check modules/sante.js tests/*.js`
- `node tests/sante_test.js` : contrat, aucun mot de prix ni numéro de téléphone dans le code, moteur sur l'extrait (seuils, renvois, `entre`, choix multiple), traitements (choix validé, secours, « pour toutes », produit non validé caché, pas de dose inventée), catégories d'images.
- `node tests/sante_test.js <base_sante_v2.json> <Choix_traitements.csv>` : les mêmes contrôles sur la vraie base, donnée à la main et jamais copiée dans le dépôt.
- `tests/sante.html` : le module seul en démo, avec `tests/sante_socle_stub.js` (une imitation du ctx). Paramètres : `?role=kevin`, `?local=1` (bloc photo du module), `?chiffre=41,2`, `?tel=1`.
- `node tests/sante_test.js <base_sante_v3.json> <Choix_traitements.csv>` : en plus, les réponses de Kevin dans la vraie base v3 (SA1, SA3, SA4, QK01-QK15).
- `python3 tests/sante_v04_playwright.py [dossier]` : téléphone 390 × 844, 8 parcours v0.4 (BHB conditionnel, drench réservé, mammite sans Mastigram, rouge + ordre d'appel, variante vue par Kevin seul, Alexis, images du Bovin malade, lait des veaux). Paramètres ajoutés au stub : `&reg={json}` (réglages de Kevin), `&bm=1`.
- `python3 tests/sante_playwright.py [dossier]` : Chrome sans écran, 4 parcours (mammite avec galerie et choix validé véto ; 41,2 °C lu sur photo → rouge → message à Kevin ; bloc photo du module avec vraie photo et raison ; écran Kevin). Le test échoue s'il y a une erreur dans la console.

## Besoins du socle

1. `ctx.api('sante.xxx', d)` appelle `mod_sante_xxx_(u, p)`. En démo, il appelle `module.demo['sante.xxx']` (la clé sans préfixe existe aussi). Les réponses peuvent être des objets simples.
2. **`ctx.photoEtape(el, opts)`** : le module passe aussi :
   - `opts.categories` : la liste des catégories du groupe `opts.exemples` ;
   - `opts.raisons` : les raisons « sans photo » du réglage ;
   - `opts.surChange(etat)` : à appeler à chaque changement (photo refaite, autre image touchée), avec le même objet que la Promise.

   `choixExemple` doit contenir **`categorie`** (l'id de la catégorie) pour que le module sache quelle réponse remplir. Si `ctx.photoEtape` manque, le module affiche son propre bloc : prise de photo avec `ctx.photo`, raisons, galerie avec `ctx.images`, lecture avec `ctx.lireChiffre`.
3. `ctx.images(categorie)` reçoit un id de catégorie (pas un groupe) et renvoie `[{id, titre, url, source}]`.
4. `ctx.lireChiffre(photo)` renvoie `{texte, nombre, confiance}`. Pour le CMT, `texte` peut contenir « + », « ++ », « +++ » ou « négatif ».
5. File hors réseau : les photos (base64, jusqu'à quelques centaines de ko chacune) passent par `sante.photo`. Le localStorage risque d'être trop petit : il vaut mieux une file en IndexedDB.
6. `ctx.params` (facultatif) : `ctx.aller('sante', {numero:'3550'})` ouvre le module avec le numéro rempli ; `{nouveau:true}` recommence un passage.
7. Rôle de Kevin : `role` vaut `kevin` (v0.3) ou `admin` (v0.2) ; les deux sont acceptés.
8. `ctx.reglage(cle, defaut)` est synchrone. Les valeurs de liste peuvent être un tableau ou un texte séparé par des virgules.
9. Le service worker ne doit pas mettre en cache les réponses de `sante.choix` côté Kevin (elles contiennent la raison du choix).

## Reste à faire

- Rappel des recontrôles (« L'appli te le rappelle à 8 h ») : il faut une tâche du socle ou de l'API.
- Fichier des animaux (`SANTE_ANIMAUX_FICHIER`) à produire depuis l'inventaire Horizon du matin : génisses, veaux, gestation. Pour l'instant seules les vaches de la liste de 5 h 30 sont trouvées.
- Questions auto « 2e mammite de la lactation » et « facteur de prudence » : aujourd'hui elles sont demandées au salarié, faute de donnée Horizon.
- QK06 : faire valider par Yannick la variante « calcium après 15 min » puis passer `active: true` dans la base. QK03 : schéma du propylène glycol. QK11, QK12 : propositions au véto.
- QK02 : Kevin donne les prénoms formés au drench (réglage `sante.drench.autorises`).
- Base santé v3 encore **brouillon à valider par Kevin** (cahier des charges v2, § 6) : le module affiche un bandeau tant que `meta.statut` contient « brouillon ».
- Accès de l'Apps Script de la base (compte villeesrenault) au dossier de la Partie Kevin (compte arvorik.bzh) : dépend du transfert de propriété (question A2 du formulaire).
