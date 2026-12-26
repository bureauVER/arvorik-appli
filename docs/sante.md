# Module Santé (v0.5.5)

> **v0.6.0 : voir `docs/sante_v6.md`.** La santé v6 (arbres de l'encyclopédie v6, fiches « troupeau », dose au poids, contrôles de
> sécurité, pharmacie, partie direction) se pose À CÔTÉ de tout ce qui suit. Elle s'ouvre par le réglage `sante.v6.ouvert_pour`
> (Kevin ; Xavier d'abord, puis `tous`) ; `non` ramène l'écran décrit ci-dessous, inchangé. Le vétérinaire n'est jamais nommé :
> « à valider par le vétérinaire », appel « Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone ».

## Santé 1 « l'appli ne trompe plus » (25/12/2026)
- **SD-3, ancienne santé sans dose** : l'ancienne base n'affiche plus ni dose, ni rythme, ni délai, ni produit (consigne, « À saisir dans
  Horizon », diagnostic guidé, aide des questions, appel). À la place : « Pour le traitement : passe par Diagnostic (cartes validées) ou
  appelle … ». Signalement, photos et contrôles « mieux, pareil, pire » restent. Interrupteur `MASQUER_ANCIENNES_DOSES`
  (`modules/sante.js` et `modules/veaux.js`). **Les passages plus bas qui parlent de dose ou de produit affichés décrivent l'interrupteur à `false`.**
- **Base servie vidée** (`sante.base`, `sante.choix`) : le serveur n'envoie plus, à personne, les doses, rythmes, délais, produits et étapes de
  fiche de l'ancienne base (`SANTE_MASQUER_ANCIENNE`, `masqueBase_`) ; la version servie change (`SANTE_VERSION_MASQUE`) et la copie gardée sur le
  téléphone est vidée à l'ouverture. Phrases libres : même règle forte que les cartes v6 (`docs/sante_v6.md` § 17). Le bloc `MASQUE` est le même
  dans `Sante.gs` et `modules/sante.js`. Les jours de contrôle « mieux, pareil, pire » sont gardés. La pharmacie ne propose plus ces noms.
- **SD-5** : « Déjà traitée le JJ/MM (noté dans Horizon) » en tête de la carte d'une vache.
- **SD-7** : date et heure de la liste en haut ; orange dès qu'elle n'est pas d'aujourd'hui ; « Le mot du PC » affiché.
- **SD-9** : liste illisible ou absente = « Liste pas reçue. On ne sait pas. » en orange, jamais du vert ; ce qui ne charge pas est nommé.
- **SD-10** : « Signe grave. Appelle Xavier ou Kevin maintenant. » tout de suite, même sans réseau : note, remarque de « + Signaler un
  bovin » (et bouton « Couchée »), remarque d'un contrôle. Mots lus dans le téléphone : copie exacte de ceux d'`Assistant.gs`
  (`ARVORIK.signeGrave`, dans `integres.js`). La réponse du serveur à une note partie plus tard s'affiche à la prochaine ouverture.
- Tests : `tests/sante1_veaux_sd3_playwright.py`, `tests/sante1_liste_*`, `tests/sante1_bout_en_bout_playwright.py`.

## Nouveau en v0.6.1 (lot b, décisions de Kevin du 20/12/2026) : cartes d'attention courtes, trois boutons
- « Bovins à consulter » : une ligne par vache, calculée par le serveur (`SanteAttention.gs`) : « Suspicion mammite · arrière gauche ·
  grave » (v6 ouverte ; l'écran v0.5 garde son contenu). Sur chaque vache : **[Diagnostic] [Note ou vocal] [Autre]** (v6 ouverte ou non).
- Note ou vocal / Autre : texte ou dictée → `assistant.note` (Claude lit, réécrit et classe) ; jamais bloquant (« Note gardée. Claude la
  relira. ») ; hors réseau : la file. Une vache vue avec une note sort de la liste ; si elle s'aggrave au passage suivant, elle revient sans
  note rapide : températures rectale ET vaginale, puis diagnostic complet. Vache grave : diagnostic obligatoire (la note reste possible).
- Kevin et Xavier voient la trace des notes (texte dicté, réécriture, salarié, heure). Détails : `docs/sante_v6.md` § 16.

## Nouveau en v0.5.5 (décisions de Kevin du 07/12/2026) : passages de 13 h et 17 h, contrôle court
- Le PC des robots fait **un seul passage à 5 h** (exports + santé), puis des **passages santé à 13 h et 17 h** (consignes sur le
  PC : `Consignes_passages_5h_13h_17h_v1.md`). Normale de chaque vache = **médiane de J-14 à J-7**, recalculée chaque matin.
- À 13 h / 17 h, une vache **vue ce matin** n'est revue (champ `revoir` de la liste) que si : lait de la dernière traite < 70 %
  de sa normale ou −20 % depuis le matin ; rumination des 4 dernières heures < 50 % de sa normale ou encore en baisse ; T° du
  lait ≥ 39,5 °C, conductivité en hausse ou nouvelle alerte du robot ; pas venue au robot depuis 12 h.
- La base passe `passage`, `vueMatin` et `revoir` {heure, raisons, aFaire} au téléphone (`santeApi_`, Api.gs). **« Vue le matin »
  (réponse de Kevin) = examinée dans l'appli aujourd'hui avant la liste** (diagnostic, soin, contrôle ou bovin signalé vu :
  `santeExamineesDuJour_`) ; une vache de la liste du matin que personne n'a examinée et qui va moins bien remonte en premier,
  mais pour un diagnostic complet (pas de contrôle court). Le relevé de
  10 min (Rapports.gs → `santeRevoirPrevenir_`) envoie **un message aux salariés (Xavier compris)** à chaque nouvelle liste
  de 13 h / 17 h qui a des vaches à revoir.
- « Bovins à consulter » : ces vaches passent en premier, avec **Contrôle court** (on ne refait pas le matin : ce qui n'a pas
  été fait, puis marche, température rectale, appétit ; ≥ 39,5 °C, ne marche pas bien ou ne mange pas → « creuse plus » et
  diagnostic complet) et **« Penses-tu que c'était nécessaire de la revoir ? »** (si non : pourquoi, écrit ou dicté).
  Action `sante.revisite` (écriture) → onglet « Sante_revisites ».

## Nouveau en v0.5.3 (demande de Kevin du 07/12/2026) : « Bovins à consulter » et diagnostic guidé de Claude

- **Bovins à consulter** (`integres.js`, nom interne `vaches_voir`, marqué `premier` : en tête du groupe Santé) réunit :
  1. les vaches de la liste Horizon (passage santé, `santeApi_` d'`Api.gs`), chacune avec le **premier diagnostic de Claude**
     (`arbres.js` › `prediagnostic`) : maladies probables dans l'ordre, la raison, et ce qu'a donné l'historique de la ferme
     (ex. « conductivité + lait en baisse = mammite 36 fois sur 36 traitements suivis ») ;
  2. les bovins **signalés** par un salarié (« + Signaler un bovin » : numéro, vache / génisse / veau, ce qui inquiète ;
     « Diagnostic maintenant » ou « Pour plus tard » → `sante.signaler`, onglet `Sante_signales`, visibles 3 jours, `sante.signale_vu`) ;
  3. les **soins dont le contrôle est dû** (`sante.a_revoir`), **sauf** si Horizon montre que la vache s'est rétablie
     (`arbres.retablie`, choix de Kevin) : plus dans le rapport « Attentions Santé » du jour (plus d'alerte du robot, ni conductivité
     ni T° du lait), lait des dernières 24 h ≥ 90 % de sa normale, rumination ≥ 90 % de sa normale, T° du lait pas à +1 °C.
     La normale = champ `normale` de la liste (passage santé), sinon la médiane des jours mesurés avant le début du soin ; sans normale
     ni chiffres : le contrôle reste à faire. Les contrôles sautés sont listés à part (« Contrôler quand même ») ;
  4. les **veaux notés malades** (module Veaux) : à revoir aujourd'hui, en retard ou « pire » dans la liste ; les autres repliés.
- Toucher un bovin (sauf veau et contrôle) ouvre le **diagnostic guidé** du module Santé (`params.diag`) :
  température **rectale ET vaginale** (obligatoires) ; « elle mange ? » ; puis un **tri rapide** limité aux maladies possibles
  (premiers jets si mammite possible, « elle boite ? », bouses, écoulement / délivrance en début de lactation, « couchée ? » dans les
  3 jours après vêlage, test cétose) et les questions de la maladie trouvée (CMT, où elle boite, flancs creux, dos voûté, oreilles froides).
  Conclusion (`arbres.conclure`) : la branche des arbres, le traitement qui a le mieux réussi à la ferme (produits, jamais de dose,
  « peu de cas » sous 5 cas évaluables), **« à valider par le vétérinaire »**, puis **« Suivre la fiche … »** : la fiche de soin validée
  de la base santé s'ouvre avec les réponses reprises (température, appétit, bouses, debout, oreilles froides, jours de lactation).
  Le soin enregistré garde `diagnostic_claude`. Fièvre = 39,5 °C ou plus (seuil de Kevin du 06/12/2026).
- Fiches ouvertes : mammite SG08, métrite SG13, fièvre SG04, corps étranger / indigestion SG02, diarrhée SG09, boiterie SG05,
  cétose SG15, fièvre de lait SG07 (si la base ne les a pas : écran « Qu'est-ce qui ne va pas ? » avec le numéro).
- `Api.gs` (liste santé) transmet en plus : `categorie`, `suspicions`, `mesures` (5 jours + 24 h), `normale`, `traitement`
  (maladie, début, fin), `courbes`, et `suivi` (vaches surveillées hors rapport). Cache `sante_v03`.
- Si la liste Horizon a plus de 30 h : bandeau « le passage santé du matin n'a pas tourné depuis ».


## Nouveau en v0.5 (demande de Kevin du 06/12/2026, 19 h 30)

Principe tenu : l'appli **ne remplace pas Horizon** et ne fait rien ressaisir de ce qui y est. Elle guide le soin, puis
demande de **saisir le traitement dans Horizon** ; le lendemain elle **relit l'export Horizon** (lecture seule) pour vérifier.
Les choix de la base santé (v3) et les fiches TS validées par le vétérinaire sont gardés tels quels (moteur, consignes,
traitements, doses : rien n'a changé). Tout ce qui est nouveau et pas encore validé est marqué **« à valider par le vétérinaire »**.

### Écran « Qu'est-ce qui ne va pas ? » (étape 1)
- N° de l'animal (fiche lue comme en v0.4), **vache / génisse / veau** (vache par défaut, ou la catégorie trouvée).
- Les **problèmes** (signes de la base) sont classés par **gravité** : urgence, risque de complication, risque de mortalité
  (notes 0 à 3), en trois groupes à bord coloré :
  **rouge = appelle tout de suite** (ordre d'appel de la base : Kevin → Xavier → clinique ; numéros = réglages `sante.tel.*`),
  **orange = à soigner aujourd'hui**, **jaune = à surveiller**. Un problème rouge affiche tout de suite le bloc d'appel.
- L'ordre est une **proposition de Claude, « à valider par le vétérinaire »** (table `GRAVITE_PROPOSEE` de `modules/sante.js`).
  Une table `gravite` dans la base santé (`{"valide_par": "le vétérinaire", "date": …, "problemes": {"SG04": {"u":2,"c":2,"m":2,"couleur":"orange"}}}`)
  passe avant et enlève la mention ; un réglage de Kevin `sante.gravite` (JSON `{"SG05":"rouge"}`) passe avant tout.
- La couleur de la liste ne remplace pas le niveau de la fiche : après les vérifications, la fiche peut monter au rouge
  (message automatique à Kevin comme en v0.4).
- « Se lève mal / reste couchée » d'une vache vêlée depuis 3 jours ou moins ouvre « Couchée après vêlage » (note de la base).

### Soin guidé pas à pas (étapes 1 à 5)
1. Animal et problème · 2. **Observations** (questions de la fiche, photo presque obligatoire, galerie « À quoi ça ressemble
   le plus ? », lecture du chiffre : inchangés) · 3. **Hypothèse la plus probable** (chemin de la fiche) · 4. **Soin** (consigne,
   soins simples, fiche protocole TS validée avec le produit choisi par le véto) · 5. **« Saisis le traitement dans Horizon »**.
- « C'est fait » enregistre le **soin** (`sante.soin`, onglet `Sante_soins`) et ouvre l'étape 5 : « Qu'as-tu donné ? »
  (produits de la fiche validée et des soins simples, « Aucun médicament », « Un autre produit » avec rappel de la règle),
  puis le récapitulatif **à saisir dans Horizon** (date, n° vache, maladie, produit, dose de la fiche, délai d'attente lait)
  et le bouton **« C'est saisi dans Horizon »**.
- Les **contrôles prévus** sont affichés (J1, J3…), et les photos prises peuvent être **proposées pour la galerie**.
- **Le lendemain** (déclencheur `santeHorizonQuotidien`, vers 7 h ; v0.5.1 : dès que l'export du jour arrive, par le relevé de `Rapports.gs`, voir `docs/rapports.md`) : l'API relit l'export « Traitements saisis » et cherche
  chaque soin avec médicament (même n°, date du soin −1 à +2 jours, même produit, nom long accepté) ; s'il manque,
  **un message groupé aux valideurs** (Xavier). Si l'export du jour n'est pas encore là, rien n'est signalé (pas de fausse alerte).

### Export Horizon « Traitements saisis » (lecture seule)
- Dossier Drive « Horizon – Traitements saisis » : propriété de script `SANTE_HORIZON_TRAITEMENTS_DOSSIER` (sinon cherché par son nom).
  Un CSV par matin, « AAAA-MM-JJ – Traitements saisis (Horizon) – vN.csv », 7 jours glissants. **Pour chaque jour, seule la plus
  grande version vN est lue.** Les exports se recouvrent : chaque ligne a une référence (date | n° | produit | dose + rang dans le
  fichier) ; une ligne vue dans deux exports n'est comptée qu'une fois, deux applications identiques le même jour restent deux.
- Format réel (06/12/2026) : UTF-8 avec BOM, virgules, en-têtes `Date d'application | N° vache | Maladie | Produit | Catégorie de produit |
  Dose | Unité | Quartier ou patte | Délai d'attente lait (fin de séparation du lait) | Délai d'attente viande (fin) | Application faite (x) |
  Fait par | Plan de traitement | Début du plan | Remarque | Source`. Dose « 5.00 » + Unité (« cc », « Injection/Tube », « Pilules ») → « 5 cc ».
  **Seules les lignes « Application faite » = x comptent** (une application planifiée, pas cochée, est ignorée). Les délais sont des
  dates de fin → « jusqu'au 11/12/2026 ». N° vache = n° de travail.
- **Lecture tolérante** (si Horizon change ses intitulés) : chaque colonne reçoit une note par champ (date, n° vache, maladie, produit,
  dose, unité, délai lait, application faite) ; « Nom vache », « Catégorie de produit », « Délai viande », « Début du plan » ne sont pas
  pris à la place ; séparateur `;`, `,` ou tabulation ; lignes de titre avant l'en-tête ; dates `AAAA-MM-JJ`, `JJ/MM/AAAA`, `JJ/MM/AA`,
  avec heure ; UTF-8, UTF-16 ou Windows-1252. Fichier sans date / n° / produit : signalé, pas lu. Excel : demander le CSV.
- Lignes relues gardées dans l'onglet `Horizon_traitements` (pour la vérification et la pharmacie).

### Suivi après soin
- **Jours de contrôle** : `suivi_jours` de la fiche TS (quand le vétérinaire les aura validés) > `suivi_jours` du chemin > texte du recontrôle
  de la fiche (« Dans 2 jours » → J2, « Demain » / « Dans 12 h » → J1, « Matin et soir pendant 3 jours » → J1 à J3, « Bilan de la
  semaine » → J7, « bilan 21 jours après la fin du traitement » → J21 + `sante.suivi.duree_traitement_j`) > réglage
  `sante.suivi.jours_defaut` (« 1 ; 3 »). Les jours lus dans le texte ou par défaut sont affichés « à valider par le vétérinaire ».
  Niveau vert sans recontrôle : pas de contrôle.
- Onglet **À revoir** : contrôles dus (orange = en retard, jaune = aujourd'hui), puis les soins des 3 dernières semaines
  (rouge pire, orange pas mieux, bleu en cours, vert guéri). **« Mieux / Pareil / Pire » + photo** (presque obligatoire, galerie
  du problème) + remarque. **Pire = message aux valideurs** (Xavier) tout de suite ; « pareil » au dernier contrôle = message aussi.
  Après « pire » : « Refaire un passage santé » pour la même vache. Le valideur note sa **décision** (vétérinaire, continuer, clore).
- Onglet **Photos** : toutes les photos d'un animal dans le temps (passages et contrôles), miniatures servies par l'API.
- Photos **proposées pour la galerie de référence** (étape 5 ou contrôle) → onglet **À valider** du valideur : il choisit la
  catégorie et valide (ligne ajoutée à l'onglet `Images`, source « Photo de la ferme, validée par … ») ou refuse.

### Efficacité des protocoles (ordinateur) et rapport pour le vétérinaire
- Onglet **Efficacité** (valideur, Kevin) : par fiche TS (ou « Sans fiche · problème »), puis par étape et produit donné :
  cas, contrôlés, **« mieux » au 1er contrôle** (et %), pareil, pire (au moins une fois), **rechutes** (nouveau soin du même animal
  pour la même fiche dans `sante.rechute_jours` = 30 jours, règle **à valider par le vétérinaire**), sans contrôle.
- **Rapport mensuel pour le vétérinaire** : bouton (ou déclencheur `santeRapportMensuelAuto`, le 1er du mois vers 6 h, pour le mois fini) →
  lignes dans l'onglet `Sante_rapport_mensuel` + fichier CSV « AAAA-MM – Rapport santé pour le vétérinaire – vN.csv » dans
  « Arvorik – rapports santé » (propriété `SANTE_RAPPORTS_DOSSIER`). Refaire = **nouvelle version** (v2…), rien n'est écrasé.
  **Aucun mail n'est envoyé** : message dans l'appli à Kevin et aux valideurs, Kevin transmet.

### Droits
| Qui | Peut |
|---|---|
| Salariés | soin guidé, observations, photos, contrôles « mieux / pareil / pire », photos d'un animal, proposer une photo |
| Valideurs (réglage `sante.valideurs`, par défaut Xavier ; rôle `chef` ou `responsable` aussi) | en plus : décider après « pire », valider les photos, Horizon, efficacité, rapport, pharmacie (commande, inventaire, produits) |
| Kevin | tout, + les coûts (pharmacie, via la Partie Kevin) |

Le serveur vérifie les mêmes droits (`santeValideur_`). Un salarié ne change pas le soin noté par un autre.

### Alertes pour « Ma journée » : `ARVORIK.modules.sante.alertes(ctx)`
Promise d'un tableau `[{id, module: 'sante', niveau, titre, sous, lien, messageEnvoye?}]` (`niveau` : rouge, orange, jaune, bleu, vert),
lu par `sante.alertes` ; hors réseau : la dernière liste gardée sur le téléphone.
- tous : vache à revoir aujourd'hui (jaune) ou en retard (orange) ; « Saisir le traitement de … dans Horizon » (jaune, pour celui qui a soigné) ;
- valideurs et Kevin (et celui qui a soigné, pour ses soins) : **PIRE au contrôle (rouge)**, soin urgent (niveau rouge, moins de 24 h, sans décision : rouge),
  pas mieux au dernier contrôle (orange), **soin pas trouvé dans l'export Horizon (rouge : sans saisie Horizon, le robot ne sépare pas le lait)**,
  photos proposées (jaune). `messageEnvoye: true` = le message aux valideurs est déjà parti (pas de 2e notification).

### Pour l'assistant et les autres .gs : `sante_aRevoir_(u)`
Liste `[{animal, type, motif, niveau, quand, fiche, soin, j}]` des vaches à revoir aujourd'hui, **sans dose ni prix**, droits de `u` respectés
(salarié : les contrôles et ses propres soins ; valideur et Kevin : tout ; prénom exclu ou module décoché : liste vide). `type` = `contrôle`
(mieux / pareil / pire à faire : jaune aujourd'hui, orange en retard), `soin en cours` (pire, pas mieux, soin urgent), `horizon`
(à saisir : jaune ; pas trouvé dans l'export : rouge). L'action `sante.a_revoir` renvoie aussi cette liste (`liste`), et la démo aussi.
Les alertes de « Ma journée » sont faites à partir de la même liste.
- `lien` = `sante?onglet=revoir&soin=<id>`, `sante?onglet=horizon`, `sante?onglet=valider` (ouvre le bon écran).

### Nouvelles actions de l'API (apps-script/Sante.gs)
| Action | Qui | Fait |
|---|---|---|
| `sante.soin` | tous (le sien), valideur | crée ou met à jour le soin (`Sante_soins`, une ligne par soin, mise à jour sur place) : problème, hypothèse, fiche, produits proposés, produit donné, dose, délai lait, contrôles prévus, « saisi dans Horizon » |
| `sante.a_revoir` | tous | contrôles dus + soins des 3 dernières semaines |
| `sante.controle` | tous | « mieux / pareil / pire » + photo (Drive + `Sante_photos`) → `Sante_controles` ; pire = message aux valideurs |
| `sante.decision` | valideur | décision et statut du soin |
| `sante.horizon` | valideur | soins à vérifier + lignes relues ; `{lancer:true}` = relire l'export maintenant |
| `sante.efficacite` | valideur | tableau d'efficacité (`{mois}` ou `{du, au}`) |
| `sante.rapport` | valideur | rapport du mois (onglet + CSV, nouvelle version) |
| `sante.photos_animal` | tous | photos d'un animal (miniatures ; lien Drive pour le valideur) |
| `sante.proposer`, `sante.propositions`, `sante.proposition_decider` | tous / valideur / valideur | galerie de référence |
| `sante.alertes` | tous | alertes de « Ma journée » |
| `santeHorizonQuotidien()` | déclencheur | relit l'export, vérifie les soins d'hier, décompte la pharmacie |
| `santeRapportMensuelAuto()` | déclencheur | rapport du mois fini |
| `santeInstallerDeclencheurs()` | Kevin, une fois | pose les deux déclencheurs (7 h chaque jour, le 1er du mois à 6 h) |

Depuis la v0.6.2, le téléphone n'appelle plus `sante.choix` ; l'action reste sur le serveur pour les téléphones pas encore à jour.
Elle passe d'abord par l'**API Partie Kevin** (`choix_traitements`, jeton « ferme ») si `PK_API_URL` et `PK_JETON_FERME` sont réglés,
sinon il lit le classeur comme en v0.4.

Nouveaux onglets : `Sante_soins`, `Sante_controles`, `Sante_propositions`, `Sante_rapport_mensuel`, `Horizon_traitements`
(+ colonne « Id fichier » dans `Sante_photos`). Nouvelles propriétés : `SANTE_HORIZON_TRAITEMENTS_DOSSIER`, `SANTE_RAPPORTS_DOSSIER` (facultatif).
Nouveaux réglages : `sante.valideurs`, `sante.gravite`, `sante.suivi.jours_defaut`, `sante.suivi.duree_traitement_j`, `sante.rechute_jours`,
`sante.horizon_jours_lus` (8).

### Tests v0.5
- `node tests/sante_test.js` (277) : en plus, gravité (ordre, réglage, table validée), jours de contrôle, valideurs, suivi et alertes en démo.
- `node tests/sante_gs_test.js` (102) : serveur (faux Google) : lecture de l'export (format réel et autres), fusion, une version par jour,
  vérification + message, contrôles, pire, décision, galerie, efficacité, rechutes, rapport v1/v2, pharmacie, droits.
- `python3 tests/sante_v05_playwright.py [dossier]` : 390 × 844 (et 1280 pour l'efficacité) : écran par gravité, soin jusqu'à Horizon,
  contrôle « pire », valideur, photos, rapport, pharmacie, coûts de Kevin. Les tests v0.3 et v0.4 sont adaptés au nouvel écran.
- Données de test inventées : `tests/donnees/horizon_traitements_saisis_FORMAT_REEL_FAUX.csv` (format exact) et `…_FAUX.csv` (autre format).

---

## v0.4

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
| QK08 | ordre d'appel Kevin → Xavier → clinique vétérinaire après 10 min | `reglages.appel` |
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
- **Ordre d'appel** : celui de la base (`reglages.appel.ordre`, QK08 : Kevin, puis Xavier, puis la clinique vétérinaire si personne n'a répondu au bout de `delai_clinique_min` = 10 min). Les boutons « Kevin a répondu » et « Xavier a répondu » sont enregistrés. Les numéros sont des réglages : rien n'est écrit dans le code. Sans numéro réglé, l'appli dit d'appeler avec le téléphone.

## Traitements (antibiotiques, anti-inflammatoires)

- Fiche TS citée par le chemin. Depuis la v0.6.2, l'appli ne lit plus **Choix_traitements** (Partie Kevin). Pour chaque étape :
  - **Proposition 1** = le produit **« retenu » de la fiche TS**, sinon le seul produit proposé par l'étape ;
  - **Pour toutes** = les produits « tous » de la fiche.
- Si l'étape a plusieurs produits et aucun « retenu », l'appli dit « demande à Kevin lequel prendre ».
- **Dose** : celle de la fiche validée par le vétérinaire. Si le produit n'est pas dans la fiche, l'appli écrit « celle de l'étiquette ». Elle n'invente jamais de dose. Elle affiche aussi le lait à séparer (délai lait et viande de la pharmacie de la base).
- Soins simples (eau, isolement, drench, calcium, propylène glycol…) : affichés comme dans la base, avec « Conseil de Claude, à valider par Kevin » et la dose de la base, sinon celle de l'étiquette.
- Protocoles PR (ex. PR05 entérites, PR17 Mastigram+) : affichés tels quels, par sections.

## Actions de l'API (apps-script/Sante.gs)

| Action | Rôle | Réponse |
|---|---|---|
| `sante.base` {version} | Lit `base_sante_v3.json` dans Drive (propriété `SANTE_BASE_FICHIER`). Allège le fichier pour le téléphone et retire toute phrase sur l'argent. Envoie aussi `reglages` et `stock_ferme`. Refuse les prénoms exclus (SA3). | `{base, version}` ou `{inchange:true}` si le téléphone a déjà cette version |
| `sante.choix` | **Plus appelée par le téléphone depuis la v0.6.2** (gardée pour les téléphones pas encore à jour). Ouvre le plus récent classeur « Partie Kevin – vN » du dossier (propriété `SANTE_PK_DOSSIER`) et lit **uniquement l'onglet Choix_traitements**, colonnes connues seulement. Salariés : lignes `valide_veto = oui`, sans la raison. Cache 10 min. | `{source, lignes}` |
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
| `sante.appel.ordre` | base : Kevin ; Xavier ; Clinique vétérinaire | ordre d'appel |
| `sante.appel.delai_clinique_min` | base : 10 | minutes avant d'appeler la clinique |
| `sante.tel.kevin`, `sante.tel.xavier`, `sante.tel.clinique` | vide | numéros (le 1er mot du nom, en minuscules sans accent) |
| `sante.messages.auto_niveaux` | base : rouge | niveaux qui envoient un message automatique à Kevin |
| `sante.acces.exclus` | base : Alexis | prénoms sans accès au module (SA3) |
| `sante.drench.autorises` | base : vide | prénoms des salariés formés au drench (QK02) ; vide = Kevin seul |
| `sante.mastigram.disponible` | base : non | `oui` quand les kits et l'incubateur sont là : la question du test revient |
| `images.bovin_malade_autorise` (socle) | non → **oui au déploiement** | images du « Bovin malade » (accord écrit reçu, I1) |

## Hors réseau

- La base santé reste sur le téléphone (localStorage `arvorik_sante_base`). Ce n'est pas un prix. Seule la version change, et l'API ne renvoie la base que si elle a changé.
- Depuis la v0.6.2, aucun choix du véto n'est gardé sur le téléphone : l'ancienne clé `arvorik_sante_choix` et la dernière réponse de `sante.choix` sont effacées à l'ouverture.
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
9. Le téléphone n'appelle plus `sante.choix` (v0.6.2) et n'en garde aucune réponse ; le service worker ne met jamais en cache une réponse de l'API.

## Reste à faire

- v0.5 : **faire valider par le vétérinaire** l'ordre de gravité (`GRAVITE_PROPOSEE`), les jours de contrôle par fiche (`suivi_jours` à ajouter
  aux fiches TS de la base), la règle de rechute (30 jours) ; puis mettre la table `gravite` validée dans la base santé.
- v0.5 : vérifier la lecture sur le vrai export du jour (le format est connu, le test utilise un faux fichier au même format).
- v0.5 : les catégories de la galerie pour les contrôles reprennent celles du problème (ex. mamelle) ; pas encore de catégorie « contrôle ».

- Rappel des recontrôles (« L'appli te le rappelle à 8 h ») : il faut une tâche du socle ou de l'API.
- Fichier des animaux (`SANTE_ANIMAUX_FICHIER`) à produire depuis l'inventaire Horizon du matin : génisses, veaux, gestation. Pour l'instant seules les vaches de la liste de 5 h 30 sont trouvées.
- Questions auto « 2e mammite de la lactation » et « facteur de prudence » : aujourd'hui elles sont demandées au salarié, faute de donnée Horizon.
- QK06 : faire valider par le vétérinaire la variante « calcium après 15 min » puis passer `active: true` dans la base. QK03 : schéma du propylène glycol. QK11, QK12 : propositions au véto.
- QK02 : Kevin donne les prénoms formés au drench (réglage `sante.drench.autorises`).
- Base santé v3 encore **brouillon à valider par Kevin** (cahier des charges v2, § 6) : le module affiche un bandeau tant que `meta.statut` contient « brouillon ».
- Accès de l'Apps Script de la base (compte villeesrenault) au dossier de la Partie Kevin (compte arvorik.bzh) : dépend du transfert de propriété (question A2 du formulaire).
