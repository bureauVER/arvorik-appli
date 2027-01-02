# Socle de l'appli Arvorik – v0.5

Le socle = `index.html`, `app.js`, `integres.js`, `style.css`, `sw.js`, `config.js`, `apps-script/Api.gs`
(+ v0.5 : modules du socle `journee`, `consignes`, `equipe` et leurs fichiers `apps-script/Journee.gs`, `Consignes.gs`, `Equipe.gs`).
Les modules ne touchent pas ces fichiers. Ils ajoutent `modules/<nom>.js` (+ `.css`), `apps-script/<Nom>.gs`, `docs/<nom>.md`.

Règles qui ne changent pas : aucun prix côté ferme ; aucun mot de passe, clé ou lien personnel dans un fichier ;
photos et images santé jamais sur GitHub (servies par l'API, Drive).


## 0. Nouveau en v0.5 (décisions de Kevin du 06/12, 19 h 30)

### Style A (proche de Lely Horizon)
- Fond gris clair, cartes blanches, rouge `#C8102E` (marque, boutons principaux `.btn.p`, onglet courant).
- **Barre rouge du bas** (téléphone, 0.7.4) : Menu (`#bMenu`, pastille `#ptMenu`) · Refus (`#bBas2`) · gros **« + »** rond (`#bPlus`) ·
  Bovins (`#bBas4`, « Bovins à consulter ») · Assistant (micro). Sans le droit : « Ma journée » à la place de Refus, « Messages (N) » à la
  place de Bovins.
- **Messages non lus** : pastille sur « Menu » et sur la ligne « Messages » du menu (ou « Messages (N) » en bas quand ce bouton y est).
- **Menu à gauche** (`#menu`, tiroir) : **Mélangeuse, Refus, Ration** en gros tout en haut (ceux que la personne voit), puis
  « Accueil » (les KPI), Ma journée, Consignes, Équipe, les écrans par groupe (Alimentation, Veaux, Santé, Autres écrans, Partie Kevin),
  Messages, Administration, Cette appli. Ma journée et Messages y sont aussi sur téléphone. Aucun écran deux fois.
  Santé : « Bovins à consulter » puis « Bouses » ; « Matière sèche » dans Alimentation.
- **Écrans rangés** (`RANGES` dans app.js) : Auge 6 h, Refus jetés, Nettoyage → dans Refus (l'ancien lien ouvre `m/refus` avec
  `params.bloc` et `params.t`) ; La semaine, Distribué, Bilan → boutons en haut de Ration ; Préparer (pour Kevin seul) et Prépa →
  dans Mélangeuse. Les responsables gardent « Préparer » dans leur menu. « Prépa vêlage » n'a pas de ligne de menu : « + » › Autres.
  Hôte fermé à la personne (ou page Refus absente) : l'écran reste seul dans le menu. Droits et alertes : inchangés.
- **Boutons en haut** (44 px, à la ligne) : Ration (Ration, La semaine, Distribué, Bilan), Veaux et Santé (leur groupe). Mélangeuse :
  rien. Préparer et Prépa : un seul bouton « ‹ Contrôle » (Kevin ; revient à la page « Contrôle » de la Mélangeuse) ou
  « ‹ Mélangeuse » (les autres, sur Prépa).
- **Droits liés** (`DROIT_DE` dans app.js) : « Bouses » et « Matière sèche » se servent des actions de la mélangeuse : sans le droit
  « Mélangeuse », on ne les voit pas. Une case « Bouses » ou « Matière sèche » décochée cache cet écran seul.

  | Écran | Vu si |
  |---|---|
  | Bouses, Matière sèche | droit sur Mélangeuse ET case de l'écran non décochée |
  | « + » › Vache à signaler | « Bovins à consulter » ET Santé |
  | Barre : Refus / Bovins | Refus / « Bovins à consulter » (sinon Ma journée / Messages) |

- **Anciens liens** : `#pesee` (et les autres noms remplacés par un module, liste `remplace`) ouvrent l'écran qui les a remplacés.
- **Accueil = les KPI seuls** : pas de tuiles d'écrans pour qui voit `kpi` (le nutritionniste, sans KPI, garde les siennes).
  La carte « Préparer » est en haut de l'écran Préparer. « Ta mélangeuse est prête » : réglage `accueil.carte_prete` (non).
- **Ordinateur (≥ 1024 px)** : menu fixe à gauche, pas de barre du bas, « Nouvelle saisie » et « Assistant » en haut ; tuiles en grille.
- **Listes à bord coloré** (classes communes) : `.li` + `.li-rouge` (urgent), `.li-orange` (en retard), `.li-jaune` (à faire),
  `.li-vert` (fait), `.li-bleu` (en cours) ; étiquettes `.etiq(.rouge .orange .jaune .vert .bleu)` ; `.compteur` (faits / total) ;
  `.tableau` (tableau qui défile sur téléphone) ; `.grille.deux|.trois` (colonnes sur ordinateur). Boutons ≥ 44 px (52 px pour agir).
- Les écrans v0.2 restent accessibles par leur adresse (`#alim`, `#veaux`, `#sante`, `#plus`, `#m/<module>`).

### « + » : nouvelle saisie (selon le rôle)
- 0.7.4 : **cinq gros boutons**, dans cet ordre (`PRINCIPALES` dans app.js), seulement ceux que la personne peut ouvrir : Bouses,
  Matière sèche, Vache à signaler (ouvre « Bovins à consulter » avec le formulaire de signalement, `params.signaler`), Inventaire
  (`stocks`, `{onglet: 'inventaire'}`), Consigne avec photo (`{nouveau: 1}`). Le reste derrière **« Autres »** (sans doublon avec les
  gros), puis « Prépa vêlage (box 2 et 3) ». Aucun des cinq : la liste entière tout de suite.
- Le socle liste les saisies des modules **visibles** par la personne : propriété de module `saisies` = tableau ou fonction `(ctx) →`
  `[{titre, sous, params, icone, roles}]` ; toucher une saisie = `ctx.aller(module, {...params, saisie: 1})`.
- Module sans `saisies` : une entrée par défaut pour `refus`, `melangeuse`, `sante` (`{nouveau: 1}`), `veaux`, `stocks`, `gnr` (`{onglet: 'plein'}`),
  `pharmacie`. `saisies: []` = aucune.

### Micro → assistant
- Le clic appelle **directement** `ARVORIK.assistant.ouvrir(ctx)` (sinon `ARVORIK.modules.assistant.ouvrir`) : geste de la personne,
  sinon le navigateur refuse le micro. Pas d'assistant chargé : bandeau « Assistant pas encore installé. » (pas d'erreur).
- Micro caché aux nutritionnistes et à ceux pour qui Kevin a décoché le module `assistant`.

### « Ma journée » = l'accueil (module `journee`, `accueil: true`)
- Tâches de la personne (`journee.jour`, Journee.gs) : **postes** du planning de Kevin (`roles_planning.json`, lu par Melangeuse.gs ;
  changement de chauffeur fait dans l'appli pris en compte), **tâches de chaque poste** (réglage `journee.postes`), **tâches récurrentes**
  (réglage `journee.recurrentes`, reprises des tâches v0.2), **reportées d'hier** (orange), **consignes reçues**. Compteur « faits / total ».
- Un poste que personne ne tient aujourd'hui (ou planning illisible) : ses tâches deviennent des tâches « équipe » (tout le monde les voit,
  n'importe qui les coche) : rien ne se perd.
- Tâche `auto: true` (refus, mélangeuse) : cochée toute seule quand la tuile du module dit `ok`.
- Avec la page Refus, « Auge 6 h » et « Refus de tous les lots » ne font qu'une tâche « Refus » à l'écran (« Fait » coche les deux).
- **Alertes** : alertes de la base (onglet Alertes + `mod_<module>_alertes_(u, {})` des fichiers .gs, tableau ou `{alertes: […]}`)
  + **`alertes(ctx)` de chaque module visible** sur le téléphone (avec le ctx du module ; Promise, peut échouer : ignorée).
  Forme acceptée : `{id, niveau | couleur, texte | titre, sous, lien, messageEnvoye}` ; niveaux `rouge|orange|jaune|bleu|vert`
  (aussi `urgent`, `retard`, `attention`, `a_faire`, `en_cours`, `info`, `b|w|i|o`). Module sans `alertes()` : sa tuile « alerte » devient une ligne orange.
  `lien` = `module?cle=valeur&cle2=…` : **tous** les paramètres arrivent dans `ctx.params`.
- **Rouge = message, orange/jaune = liste seulement.** Une alerte rouge d'un module sans `messageEnvoye: true` part une fois à la base
  (`socle.alerte`, dédoublonnée par id sur tous les téléphones) : message aux responsables et à Kevin dans leurs heures de travail.
- **Mes heures de travail** (dans Ma journée, ou réglage JSON `journee.heures_travail`, défaut 05:30-20:00) : un message automatique
  hors des heures d'une personne reste invisible jusqu'au début de ses heures (colonne « Visible dès » de l'onglet Messages).
  Les messages envoyés par un module (`ctx.messages.envoyer`) sont automatiques (`heures: false` pour l'empêcher) ; ceux écrits dans
  l'écran Messages partent tout de suite.
- **Soir** (`journeeSoir`, vers 20 h 30) : chaque tâche pas faite → reportée au lendemain (orange « reportée d'hier ») ET message aux
  responsables (Xavier) ; les consignes pas faites restent (orange) et sont signalées. Personnes hors semaine de test ignorées.
- **Matin** (`journeeResumeMatin`, vers 7 h 30, pour le réglage `journee.resume_pour` = « Xavier ; Kevin ») : message dans l'appli
  (rouge dedans, orange non) + **BROUILLON** de mail (`GmailApp.createDraft`), **jamais d'envoi**. Le brouillon est dans la boîte Gmail du
  compte qui a posé les déclencheurs (celui qui lance `journeeInstallerDeclencheurs`), adressé à Xavier / Kevin (onglet Personnes).
- `journeeInstallerDeclencheurs()` : **à lancer une fois par Kevin** depuis l'éditeur Apps Script (réglages `journee.heure_resume`, `journee.heure_soir`).
- Pour Assistant.gs : `journee_tachesPour_(u, jour)` → `[{prenom, texte, fait, reportee, etat, module, poste}]`.

### Consignes (module `consignes`, tout le monde)
- Photo (facultative) + message **écrit ou dicté** (`ctx.dicter`, Web Speech API ; sans elle, on écrit) + personne + jour ; « urgent » = rouge + message.
- Pour : un prénom, `tous`, `salarie` (salariés et chauffeurs), `chauffeur` (le chauffeur du jour). La consigne arrive dans Ma journée ce jour-là ;
  pas faite → elle reste (orange) ; l'auteur suit « Données par moi » ; Xavier et Kevin voient « Toutes ».
- Action `consignes.creer {pour | a, texte, jour, photo?, urgent?, source?}` (file hors réseau, anti-doublon) ; `consignes.liste`, `.fait`, `.annuler`, `.photo`.
- Ouvrir pré-rempli : `ctx.aller('consignes', {nouveau: 1, pour, texte, jour})`.

### Équipe (module `equipe`, Xavier et Kevin, pensé ordinateur)
- Qui fait quoi aujourd'hui (planning), avancement de chacun, retards, tâches de l'équipe, alertes ; **À valider**.
- Module visible pour Kevin et les **responsables** : propriété de module `responsables: true` (+ case cochée par Kevin pour quelqu'un d'autre).

### Responsables (chef d'équipe)
- Réglage `equipe.responsables` (défaut « Xavier ») et/ou rôle **`responsable`** dans Personnes (= un salarié pour les écrans).
- `ctx.utilisateur.responsable` (vrai aussi pour Kevin) ; `ctx.utilisateur.role` peut valoir `responsable` ; `estResponsableApi_(u)`,
  `responsableSeulApi_(u)`, `responsablesApi_()` côté .gs.

### File « À valider » (générique)
- Un module met une saisie à valider en ajoutant à son écriture `_a_valider: "résumé"` (et `_a_valider_lien: "module?cle=valeur"`) :
  si l'auteur n'est ni Kevin ni un responsable, la base l'ajoute à l'onglet « À valider » (réponse : `aValider: id`).
  Ou côté .gs : `aValiderApi_(u, {module, resume, lien, ref})`.
- Xavier (ou Kevin) valide ou refuse (avec quelques mots → message à l'auteur) dans Équipe › À valider ; la base appelle
  `mod_<module>_valide_(u, {id, ref, module, action, resume, prenom}, "valide" | "refuse", remarque)` si le module l'a.

### Alertes côté .gs
- `alerteApi_({niveau, pour, texte, lien, module, id})` : rouge → message à chaque destinataire (dans ses heures) ; orange/jaune → liste
  (Ma journée, Équipe, résumé). `pour` : prénom, `responsables`, `kevin`, `tous`, un rôle, ou « a ; b ». Même id encore ouvert : rien.

### Semaine de test
- Réglage `acces.semaine_test` (défaut « Kevin ; Xavier ») : seules ces personnes ouvrent l'appli (Kevin toujours). « non » ou « tous » = ouvert.
  Les autres : écran « Semaine de test » (téléphone gardé, pas de reconnexion), pas de code mail envoyé ; leurs saisies hors réseau restent
  sur le téléphone. En démo, la règle ne joue que si le réglage est posé dans la démo.

### Base pas encore à jour (appli v0.5, API v0.4)
- Une action inconnue de la base (« Action inconnue ») n'est **pas une panne** : l'écran montre la carte
  « Cette partie attend la mise à jour du serveur (vX.Y.Z : la version est lue dans config.js). En attendant : … » (jamais « Cet écran a un problème », pas d'erreur console) ;
  l'action n'est plus redemandée avant le prochain démarrage ; une saisie en file pour cette action reste sur le téléphone.
- Pour les modules : `ctx.actionAbsente(e)`, `ctx.carteMajServeur(texteEnAttendant)`, `ctx.versionServeur()` ; propriété de module
  `enAttendant: "…"` (texte de la carte si `rendre` échoue pour cette raison).
- Ma journée en attente : tâches calculées sur le téléphone avec le planning déjà lu par la base v0.4 (`ctx.rolesDuJour()`), coches des
  tâches v0.2 envoyées par l'action `tache`, les autres gardées sur le téléphone ; alertes des modules qui marchent.
  Consignes en attente : envoyées en message. Équipe en attente : qui fait quoi.
- **Attention aux noms d'actions** : `jour`, `pesee`, `temps`, `question6h`, `validation`, `refus`, `tache` sont des actions v0.2 (jamais préfixées) :
  appeler `ctx.api('<module>.jour')` en entier.

## 0 bis. v0.4 (décisions de Kevin du 06/12, 14 h)

### Connexion par un code donné par Kevin (v0.6.7)
- Administration › Personnes › « Faire entrer <prénom> » → `socle.code_entree {prenom}` (Kevin seul) → un code à 6 chiffres, montré à Kevin
  seulement (jamais en file, jamais gardé sur son téléphone). La personne le tape sur l'écran « Connexion » → `auth.code {code, appareil}` →
  le même jeton d'appareil qu'avec le mail. Le mail et l'ancien lien restent, en secours, dessous.
- 15 minutes, une seule fois, un seul code en cours (un nouveau remplace l'ancien), 5 faux au total puis annulé. Gardé haché avec un sel dans
  `AUTH_CODES` ; jamais au journal. Jamais pour le compte de Kevin. Le refus est le même dans tous les cas et ne donne aucun prénom.
- iPhone : l'écran dit « 1. Ajoute l'icône. 2. Ouvre-la. 3. Tape le code. » (la mémoire de Safari n'est sans doute pas celle de l'icône).
- Serveur d'avant la 0.6.7 : « Le serveur n'est pas encore à jour, préviens Kevin » ; le mail marche.
- « Retirer » un téléphone efface aussi les chiffres gardés par les modules ; les saisies en attente restent.
- Carte « Ta mélangeuse est prête » : à l'ouverture, au retour au premier plan (si elle a été écartée : après 10 min d'absence) et après les refus des vaches laitières, le socle appelle `await pret(ctx)` du module mélangeuse
  et n'affiche la carte que si `pour` est la personne connectée (voir `docs/melangeuse.md`).

### Connexion par code reçu par mail
- Première ouverture : écran « Connexion ». La personne tape SON adresse mail → `auth.demander {mail, appareil}` → la base
  (MailApp, gratuit) envoie un code à 6 chiffres, valable 15 min. Elle le tape → `auth.confirmer {mail, code, appareil}` →
  jeton d'appareil `ap_…` gardé sur le téléphone seulement (`localStorage.arvorik_jeton`), envoyé ensuite dans `_cle`.
- Seules les adresses de l'onglet **Personnes** de la base (Prénom | Rôle | Adresse mail | Actif | Remarque), personne active.
  Adresses jamais dans le dépôt : l'onglet est rempli dans la base (Administration › Personnes, ou à la main).
- 5 codes faux → blocage 15 min ; 3 codes envoyés au plus par quart d'heure ; un code ne sert qu'une fois.
- Codes et jetons gardés **hachés** (SHA-256) dans les propriétés `AUTH_CODES` et `API_APPAREILS` (jamais en clair, jamais dans un onglet).
- Kevin voit les téléphones de chacun (Administration › Personnes) et les **retire** (`socle.appareil_retirer`) : la personne
  doit se reconnecter. Une personne coupée (Actif = non) ne passe plus, ni par jeton ni par ancien lien.
- **Ancien lien personnel** (`?cle=`) : encore accepté pendant la transition ; réglage `acces.ancien_lien = non` pour le couper.
- Une réponse `{ok:false, reconnecter:true}` (jeton retiré, ancien lien coupé) ramène le téléphone à l'écran de connexion.
- « Mathéo » = « Matteo », « Élise » = « Elise » : une personne est reconnue sans accents, sans « h », lettres doublées simples
  (ancien lien « Matteo » + onglet « Mathéo » = la même personne ; l'orthographe de l'onglet fait foi).

### Historique complet (« qui a fait quoi, qui a regardé quoi »)
- Onglet **Journal appli** : Horodatage | Prénom | Action | Détail | Rôle | Appareil | Module | Type | Objet | Photo.
- UNE ligne par appel à l'API, **lectures comprises**, refus compris (« REFUSÉ : … »), connexions comprises (type `connexion`).
  Les `journalApi_(u, action, détail)` des modules pendant l'appel vont dans la colonne Détail de cette même ligne.
- `socle.vu {module|ecran, onglet}` : envoyé par le socle à chaque écran ouvert (sans attendre ; rien hors réseau).
- Seule exception : la relève automatique des messages (`socle.messages` avec `_auto: true`, toutes les minutes).
- Jamais effacé ni modifié : ajouts seulement. `journalArchiver()` (déclencheur posé par `journalInstallerDeclencheur()`,
  le 2 du mois vers 3 h) range les mois FINIS dans un classeur « Arvorik – Historique AAAA-MM » quand l'onglet dépasse
  `journal.archive_lignes` (20 000) ; copie vérifiée avant de retirer les lignes ; liste dans l'onglet « Historique archives ».
- Administration › **Historique** (Kevin seul, `socle.historique`) : filtres personne, module, du/au, type (consultations,
  saisies, connexions), rôle ; « Plus ancien » ; lit aussi les archives.

### Autres ajouts
- `ctx.rolesDuJour()` : rôles du jour lus dans le planning de Kevin (`socle.demarrer › rolesDuJour`, si `Melangeuse.gs` est là), ou `null`.
- Messages « au chauffeur » : `mel_chauffeurDuJour_()` (choix du jour → planning → veille) avant le réglage `messages.chauffeur_du_jour`.
- `reglageEcrireApi_(cle, valeur)` (fichiers .gs) : écrit un réglage depuis le serveur (objet → JSON, 45 000 caractères).
- `mod_kevin_jeton_` (Api.gs, Kevin seul) : clé de la Partie Kevin lue dans la propriété `PK_JETON_KEVIN`.
- Déclaration d'un réglage : `defautTexte` (ex. « vide = base santé ») s'affiche à la place de « par défaut : ».
- Manifeste `apps-script/appsscript.json` : Sheets, Drive, `script.external_request` (UrlFetchApp : planning, Partie Kevin),
  `script.scriptapp` (déclencheurs), `script.send_mail` (codes de connexion), `script.container.ui`.

## 1. Déclarer un module

```js
window.ARVORIK = window.ARVORIK || {modules: {}};
ARVORIK.modules = ARVORIK.modules || {};
ARVORIK.modules.gnr = {
  titre: 'GNR',                     // onglet, tuile par défaut
  icone: '<svg …>',                 // 24×24, stroke="currentColor"
  groupe: 'plus',                   // 'alim' | 'veaux' | 'sante' | 'plus' | 'kevin'
  roles: ['salarie', 'chauffeur', 'kevin'],   // qui le voit par défaut (Kevin coche ensuite)
  remplace: ['pesee'],              // facultatif : écrans intégrés v0.2 que ce module remplace
  css: true,                        // facultatif : charger modules/gnr.css (ou « gnr+css » dans config.js)
  reglages: {tolerance: {defaut: 2, titre: 'Écart toléré (%)'}},   // facultatif : montrés à Kevin dans Administration
  tuile(ctx) { return {titre, sous, etat: 'a_faire' | 'ok' | 'alerte', badge}; },   // ou null ; peut être async
  rendre(el, ctx) { … },            // peut être async ; el = une <section> neuve à chaque ouverture
  demo: {'<action>': (donnees, ctx) => reponse},  // mode démo ; clé « action » ou « gnr.action »
  // v0.5 (facultatifs)
  saisies: [{titre, sous, params}],   // ou (ctx) => […] : entrées du bouton « + »
  alertes(ctx) { return [{id, niveau, texte, lien}]; },   // pour Ma journée (peut être async)
  responsables: true,               // visible par Kevin et les responsables seulement (Équipe)
  accueil: true,                    // affiché comme accueil (journee) : ni tuile ni entrée de menu
  enAttendant: 'texte'              // carte « attend la mise à jour du serveur » si une action manque
};
```

- Ajouter le nom dans `config.js › modules` (dans l'ordre des tuiles de l'accueil). `« nom+css »` charge aussi la CSS.
- Un fichier peut déclarer plusieurs modules (ex. `kevin.js` déclare `kevin` et `nutritionniste`).
- Un module absent (fichier pas encore livré) n'empêche rien : l'écran intégré v0.2 du même nom reste.
- `rendre` qui plante : l'écran affiche « Cet écran a un problème », les autres marchent.
- Rôles sans `roles` : salarie, chauffeur, kevin (pas les nutritionnistes).

### Qui voit quoi

| Rôle | Voit |
|---|---|
| `kevin` | tout, toujours ; Administration ; Partie Kevin (menu et Plus ; v0.6.1 : plus de bouton dans l'en-tête, qui n'affiche que « Arvorik ») |
| `salarie`, `chauffeur` | les modules dont `roles` contient son rôle, sauf si Kevin décoche ; **jamais** le groupe `kevin`, même coché |
| `nutritionniste` | seulement les modules dont `roles` contient `nutritionniste` ; pour le groupe `kevin` : seulement si Kevin l'a **coché** pour lui |

Côté Apps Script, le module peut déclarer `function mod_<nom>_roles_() { return ['salarie','kevin']; }` pour que l'API applique
les mêmes rôles par défaut (sinon : salarie, chauffeur, kevin). Une case cochée/décochée par Kevin passe toujours avant.

### Module ouvert seulement à certaines personnes : `ouvertPour(ctx)` (v0.6.0)
Un module peut se fermer pour une personne, **Kevin compris**. Deux endroits, même règle :
- **Téléphone** : propriété `ouvertPour(c)` du module. `c` donne `c.utilisateur` (`prenom`, `role`, `responsable`), `c.prenom`, `c.role`,
  `c.reglage(cle, defaut)` et `c.demo`. Elle rend vrai ou faux. `voit()` la lit **avant** « Kevin voit tout » : si elle rend faux,
  le module est caché (tuile, menu, lien). Une erreur dedans = fermé (prudence). Elle sert aussi pour la personne regardée dans Administration › Droits.
- **Serveur** : fonction `mod_<nom>_ouvert_(u)` dans le `.gs`. Si elle rend `false`, l'API refuse les actions du module pour cette personne,
  Kevin compris. Elle est lue **avant** les droits cochés et les rôles. Une erreur = fermé.
- Les deux doivent donner la même réponse. Exemple : la santé v6 (`sante.v6.ouvert_pour` : `Kevin ; Xavier`, `tous` ou `non` pour revenir en arrière).
- Un module qui ne déclare rien reste comme avant.

## 2. Le contexte `ctx`

| Membre | Rôle |
|---|---|
| `ctx.module` | nom du module |
| `ctx.demo` | `true` en mode démo |
| `ctx.version` | version de l'appli |
| `ctx.utilisateur` | `{prenom, role, droits}` ; `droits` = noms des modules visibles |
| `ctx.params` | paramètres passés par `ctx.aller(nom, params)` ou un lien de message (`gnr?onglet=plein`) |
| `ctx.redessin` | v0.6.7 : vrai quand l'écran déjà ouvert est redessiné avec des chiffres neufs (« Actualiser ») : garder ce que la personne regardait |
| `ctx.api(action, donnees)` | Promise. `action` sans point → préfixée par le module (`'plein'` → `'gnr.plein'`). Les actions v0.2 (`jour`, `pesee`, `temps`, `question6h`, `validation`, `refus`, `tache`) passent telles quelles. |
| écriture | `donnees._ecriture = true` : envoyée tout de suite ; sans réseau (ou si d'autres saisies attendent), gardée dans IndexedDB et renvoyée au retour du réseau. Réponse alors : `{ok:true, enAttente:true, _id}`. Chaque écriture porte un `_id` unique : l'API ne la refait pas si elle arrive deux fois. `_file: true` = toujours passer par la file (photos). |
| `ctx.esc(s)`, `ctx.fr(n, d)`, `ctx.num(s)` | échapper le HTML ; nombre à la française ; lire « 12,5 » → 12.5 (null sinon) |
| `ctx.heure(date?)` | « 07:42 » |
| `ctx.aujourdhui` | texte `AAAA-MM-JJ` (date du téléphone) |
| `ctx.bandeau(msg, niveau)` | message en haut ; niveau `b` (rouge, défaut), `w`, `o` (vert, s'efface), `i` |
| `ctx.aller(nom, params)` | ouvre un module (ou `accueil`, `alim`, `veaux`, `sante`, `plus`, `messages`, `kevin`) |
| `ctx.photo(input?)` | Promise `{base64, type:'image/jpeg', largeur, hauteur, dataUrl}` ; côté le plus long ≤ 1600 px. Sans argument : ouvre l'appareil photo. Accepte un `<input type=file>`, son évènement `change`, ou un `File`. `null` si annulé. |
| `ctx.reduirePhoto(photo, largeur)` | v0.6.7 : la même photo moins large (JPEG), pour partir vite ; déjà assez petite ou illisible : rendue telle quelle |
| `ctx.photoEtape(el, opts)` | composant standard (voir §3). Promise `{photo, raison, choixExemple, chiffreLu}` |
| `ctx.photo` : `dataUrl` | aperçu lisible mais **non énumérable** : il ne part ni dans l'API ni dans la file (seul `base64` part). |
| `ctx.images(categorie)` | Promise `[{id, titre, url, source, categorie, valeur, reponse, legende, licence}]` : images de comparaison (onglet Images, Drive), après la table de correspondance (§3 bis). `valeur` = réponse proposée (colonne Valeur) ; `reponse` = objet à remplir (ex. `{bouses: 'liquides'}`). Gardées sur le téléphone pour le hors réseau (pas de prix). |
| `ctx.lireChiffre(photo)` | Promise `{texte, nombre, confiance}` (+ `erreur`) : Tesseract.js chargé à la demande depuis cdn.jsdelivr.net ; `nombre: null` si rien lu (le salarié tape le chiffre). Ne rejette jamais. |
| `ctx.reglage(cle, defaut)` | valeur choisie par Kevin, sinon `defaut`. Converti selon le type du défaut (nombre, oui/non, liste « a ; b », objet JSON). Clé sans point → préfixée (`'tolerance'` → `'gnr.tolerance'`). |
| `ctx.reglageEcrire(cle, valeur)` | Kevin seulement (sinon erreur). Même règle de préfixe. |
| `ctx.messages.envoyer({a, texte, lien, heures})` | `a` = prénom, `kevin`, `chauffeur` (le chauffeur du jour s'il est choisi), `salarie` (salariés et chauffeurs), `tous`. `lien` = `module` ou `module?cle=valeur`. Hors réseau : gardé. |
| `ctx.messages.nonLus()` | nombre de messages non lus |
| `ctx.personnes()` | `[{prenom, role}]` des personnes actives (listes de chauffeurs, etc.) |
| `ctx.enLigne()`, `ctx.enAttente()` | réseau ? nombre de saisies en attente |
| `ctx.voit(nom)` | l'utilisateur voit-il ce module ? |
| `ctx.utilisateur.responsable` | v0.5 : responsable d'équipe (réglage `equipe.responsables`, rôle `responsable`) ; vrai pour Kevin |
| `ctx.alertesModules()` | v0.5 : Promise des alertes de tous les modules visibles (`alertes(ctx)`), niveaux normalisés, rouges d'abord |
| `ctx.tuileModule(nom)` | v0.5 : Promise de la tuile d'un autre module visible (ou null) |
| `ctx.saisies()` | v0.5 : Promise des saisies du bouton « + » pour la personne |
| `ctx.niveau(n)` | v0.5 : `rouge|orange|jaune|bleu|vert` à partir de n'importe quel nom de niveau |
| `ctx.dicteePossible()`, `ctx.dicter({surPartiel, arret, lang})` | v0.5 : dictée (Web Speech API) ; Promise du texte ; rejette si pas possible ou micro refusé |
| `ctx.ordinateur()` | v0.5 : écran ≥ 1024 px |
| `ctx.responsables()` | v0.5 : prénoms du réglage `equipe.responsables` |
| `ctx.actionAbsente(e)`, `ctx.carteMajServeur(t)`, `ctx.versionServeur()` | v0.5 : base encore v0.4 (voir §0) |

Évènements du document : `arvorik:tuile` `{module}` (émis par un module dont la `tuile()` synchrone a de nouvelles données : le socle redessine sa tuile), `arvorik:envoye` `{action, _id, reponse}` quand une saisie en attente est partie,
`arvorik:refuse` `{action, _id, erreur}` quand l'API l'a refusée (le bandeau prévient aussi).
v0.6.3 : une saisie refusée n'est plus supprimée. Elle reste dans la file avec `refus: {message, quand}`, ne bloque pas les autres, et s'affiche « À corriger » dans
« Cette appli » (« Réessayer », « Je laisse tomber » avec confirmation) et dans le bandeau. `arvorik:reessai` et `arvorik:abandon` `{action, _id}` suivent ces deux boutons.
Un module peut donner le texte de sa saisie : `decrireSaisie(action, donnees)`. `ctx.saisiesGardees()` : ce qui est encore sur le téléphone. `ctx.coffre.ecrire/lire/effacer(cle)` :
petit coffre IndexedDB du module. Si le téléphone ne peut rien garder (mémoire pleine), `ctx.api` lève une erreur au lieu de dire « gardé ».
`ctx.photoEtape` : `surChange` reçoit `lecture` (`en_cours`, `lu`, `pas_lu`, `non`) dès la photo prise ; options `photoInitiale` et `dejaLue` pour remontrer une photo gardée.

## 3. `ctx.photoEtape(el, opts)` : photo presque obligatoire

```js
const r = await ctx.photoEtape(zone, {
  cle: 'temperature', titre: 'Température', aide: "Photo de l'écran du thermomètre",
  exemples: 'temperature',      // catégorie de l'onglet Images : galerie « À quoi ça ressemble le plus ? »
  lireChiffre: true, libelleChiffre: 'Température', unite: '°C', chiffreObligatoire: false,
  obligatoire: 'presque',       // 'presque' | 'oui' | 'non' ; absent = réglage photos.mode (proposé : presque)
  ref: '4521',                  // n° de vache, de tracteur… (noté avec la photo)
  envoyer: true,                // false = le module envoie lui-même la photo
  surChoix: ex => {},           // facultatif : appelé quand le salarié touche une image
  categories: ['cmt_negatif', {id: 'cmt_2plus', titre: '++'}],   // facultatif : galerie par sous-catégorie
  raisons: ['Appareil en panne', 'Urgence', 'Autre'],              // facultatif : remplace le réglage photos.raisons
  surChange: etat => {},        // facultatif : appelé à chaque changement (photo, raison, image, chiffre), même forme que r
  attendu: 2450                 // facultatif : chiffre attendu ; le lecteur ne le reçoit pas, la comparaison se fait après ; une lecture 10 fois trop grande ou trop petite est écartée
});
// r = {photo: {base64, type, largeur, hauteur, id (+ dataUrl non énumérable)} | null,
//      raison: 'Animal dangereux' | 'Autre : …' | null,
//      choixExemple: {id, titre, categorie, valeur, reponse} | null,
//      chiffreLu: {nombre (retenu), lu (machine), texte (tout le texte lu), confiance, corrige} | null}
```

- `envoyer: false` (tous les modules v0.3) : le module range lui-même la photo avec sa propre action (son dossier Drive).
  Le socle n'envoie alors que la **trace** de l'étape (`photos.enregistrer` avec `photoModule: true`, sans base64) :
  Kevin voit toutes les étapes et les raisons dans Administration › Photos, sans photo en double.
- Avec `categories` : une case par image de chaque sous-catégorie (ou une case titrée si la sous-catégorie n'a pas encore d'image),
  puis les autres images de `exemples`. Toucher une case donne `choixExemple.categorie` = la sous-catégorie.

### 3 bis. Table de correspondance des images

Les modules demandent leurs catégories à leur nom ; le catalogue réel (onglet Images, rempli par `apps-script/Images.gs`
depuis les sous-dossiers Drive, liste : `logiciel/images/images_categories.json`) a ses propres catégories.
`IMAGES_CORRESP` (dans `app.js`) relie les deux : catégorie demandée → catégories du catalogue, avec un filtre facultatif
sur la colonne Valeur (`cmt_2plus` = `cmt` dont la valeur est « ++ ») ou sur le titre (`temperature` = `lecteurs` « thermomètre »),
et la réponse à remplir (`bouses` → `reponse.bouses` = liquides / normales / dures pour la mélangeuse).
Une image rangée directement sous le nom demandé est toujours prise aussi. Catégories encore sans image dans le catalogue :
`refus_auge`, `ecran_pesee`, `ecran_balance`, `stocks_jauges`, `stocks_front_silo`, `bons_livraison`, `gnr_*`, `veaux_*` (photos de la ferme à prendre).

- Gros bouton « Prendre la photo ». Pour continuer sans photo : choisir une raison (réglage `photos.raisons`) ; « Autre » demande quelques mots.
- Avec `lireChiffre` : le chiffre lu remplit la case, le salarié confirme ou corrige.
- La photo (ou la raison) part toute seule dans la file : action `photos.enregistrer`, avec l'`id` renvoyé dans `r.photo.id`.
  Le module garde cet `id` dans sa propre ligne pour retrouver la photo (onglet Photos, colonne Id). Pas besoin de renvoyer le base64.
- Kevin voit les étapes sans photo et leur raison dans Administration › Photos.

## 4. API Apps Script

- Tout passe en POST (texte JSON) : `{_cle, cle, action, ...donnees}`. `_cle` = clé personnelle ; `cle` est aussi envoyé pour l'API v0.2,
  sauf si le module a son propre champ `cle` (il lui est alors laissé). GET `?action=jour&cle=…` marche encore.
- `action = "<module>.<action>"` → `mod_<module>_<action>_(u, p)`. `u = {prenom, role, droits}` ; `p` = données (sans la clé).
  Retourner un objet (un tableau est rangé dans `donnees`). Lever une `Error("phrase courte")` pour refuser : le salarié la lit.
- Écritures (`p._ecriture`) : verrou de script (15 s) ; `p._id` déjà reçu dans les 6 h → `{ok:true, doublon:true}` sans rien refaire.
- v0.6.7 : `p._qui` = prénom de l'auteur, mis par le socle du téléphone. Différent de la personne connectée : refusé, rien n'est écrit. Absent (téléphone d'avant la 0.6.7) : accepté comme avant.
- v0.6.7 : un texte reçu reste un texte dans la feuille : protégé à l'entrée (`textesRecusApi_`), rendu tel quel à la sortie (`textesRendusApi_`) ; nombres signés, signes seuls (« ++ ») et photos pas touchés. Toute écriture d'un texte dans une feuille, dans tous les `.gs`, passe aussi par `.map(caseApi_)` (une ligne), `casesApi_(lignes)` (plusieurs) ou `caseApi_(v)` (une case) : nombres et dates pas touchés. Contrôlé par `tests/formule_gs_test.js` : une écriture nouvelle sans cela le met au rouge.
- v0.6.7 : au journal, une action mal écrite est notée « action illisible », et un code d'entrée n'y est jamais.
- v0.6.7 : `API_APPAREILS` écrit seulement par `ecrireAppareilsApi_`, sous verrou ; Kevin prévenu à 70 % de la taille permise.
- Si le verrou est pris : « Une opération est en cours, réessaie dans un instant. » → l'appli garde la saisie et réessaie.
- Outils pour les fichiers des modules :
  - `ongletApi_(nom, entetes)` : crée l'onglet s'il manque ;
  - `reglageApi_(cle, defaut)` : réglage de Kevin ;
  - `photoApi_(u, {base64, type}, module, nom)` → id du fichier Drive (dossier du réglage `photos.dossier`, sous-dossier « module AAAA-MM ») ;
  - `messageApi_(de, a, texte, lien, module)` : message automatique (ex. au chauffeur) ;
  - `journalApi_(u, action, detail)` ; `verrouApi_(fn)` ; `kevinSeulApi_(u)`.
  - v0.5 : `alerteApi_(o)`, `aValiderApi_(u, o)`, `estResponsableApi_(u)`, `responsableSeulApi_(u)`, `responsablesApi_()`,
    `messageApi_(de, a, texte, lien, module, {heures: true})`, `dansHeuresTravailApi_(prenom, date)`, `accesSemaineTestApi_(prenom, role)`.
- Rôle `nutritionniste` : chaque appel (sauf la relève des messages) est noté dans « Journal appli » (qui, quoi, heure à la seconde).

### Actions du socle

| Action | Qui | Fait |
|---|---|---|
| `socle.demarrer` | tous | `{utilisateur, droits, reglages, personnes, messages}` |
| `socle.messages` | tous | `{liste, nonLus}` (40 derniers) |
| `socle.personnes_simple` | tous | prénoms et rôles actifs |
| `messages.envoyer` / `messages.lu` | tous (nutritionniste : à Kevin seulement) | onglet Messages |
| `messages.chauffeur` | kevin, salarie, chauffeur | choisit le chauffeur du jour |
| `photos.enregistrer` | tous | photo dans Drive + ligne dans Photos (ou raison sans photo) |
| `images.liste` | tous | images d'une catégorie |
| `socle.personnes`, `socle.personne_ecrire`, `socle.lien` | Kevin | personnes, rôles, couper/activer, créer et afficher un lien personnel |
| `socle.droits`, `socle.droit_ecrire` | Kevin | onglet Droits |
| `socle.reglages`, `socle.reglage_ecrire` | Kevin | onglet Reglages (refuse une valeur qui ressemble à un prix) |
| `auth.demander`, `auth.confirmer` | sans clé | v0.4 : code par mail, puis jeton d'appareil |
| `auth.code` | sans clé | v0.6.7 : code donné par Kevin, puis jeton d'appareil |
| `socle.code_entree` | Kevin | v0.6.7 : fait un code pour une personne `{code, prenom, minutes}` |
| `socle.urgents` | Kevin, responsables | v0.6.7 : messages urgents de 14 jours, dans `donnees` : `[{id, quand, texte, a, luPar, pasLu, sansAppli}]` |
| `socle.appareils`, `socle.appareil_retirer` | Kevin | v0.4 : téléphones connectés, retrait |
| `socle.historique` | Kevin | v0.4 : historique filtré (personne, module, dates, type, rôle) |
| `socle.vu` | tous | v0.4 : écran ouvert (une ligne d'historique) |
| `socle.photos` | Kevin | 200 dernières lignes de Photos |
| `socle.journal` | Kevin | Journal appli (filtre `nutritionnistes`) |
| `socle.alerte` | qui voit le module | v0.5 : alerte rouge d'un module du téléphone → onglet Alertes + message (une fois par id) |
| `journee.jour`, `.fait`, `.heures`, `.alerte_vue` | salariés, responsables, chauffeurs, Kevin | v0.5 : Ma journée |
| `consignes.creer`, `.liste`, `.fait`, `.annuler`, `.photo` | idem | v0.5 : consignes |
| `equipe.jour`, `.a_valider`, `.valider` | Kevin, responsables | v0.5 : Équipe, file « À valider » |

## 5. Onglets créés dans la base de la ferme

| Onglet | Colonnes |
|---|---|
| Droits | `Module` puis une colonne par prénom ; cellule `oui` / `non` / vide (= par défaut) |
| Reglages | Clé · Valeur · Description · Module · Modifié par · Modifié le |
| Messages | Id · Horodatage · De · À · Texte · Lien · Lu par · Module |
| Photos | Id · Horodatage · Prénom · Module · Étape · Référence · Fichier Drive · Raison sans photo · Exemple choisi · Chiffre lu · Chiffre retenu |
| Images | Id · Catégorie · Titre · Fichier Drive (id ou lien Drive, ou lien https d'une image libre) · Source · Actif (`non…` = retirée) · Licence · Valeur · Légende · Type · bloque_accord_editeur (colonnes lues par leur nom ; remplies par `imagesImporter()` d'`apps-script/Images.gs`, voir `logiciel/outils/images_vers_drive.md`) |
| Journal appli | Horodatage · Prénom · Action · Détail · Rôle (colonne Rôle ajoutée) |
| Messages (v0.5) | + colonne 9 « Visible dès » (messages automatiques hors des heures de travail) |
| Ma journée | Horodatage · Jour · Prénom (ou `poste:…`, `équipe`) · Tâche · Titre · Événement (`fait`, `annule`, `reportee`) · Par · Détail |
| Consignes | Id · Horodatage · De · Pour · Jour · Texte · Photo · Urgent · Statut · Fait par · Fait le · Remarque |
| Alertes | Id · Horodatage · Niveau · Pour · Texte · Lien · Module · Statut · Vu par · Vu le |
| À valider | Id · Horodatage · Prénom · Module · Action · Objet · Résumé · Lien · Statut · Décidé par · Décidé le · Remarque · Réf |

Les clés personnelles restent dans les propriétés du script (`API_CLES`), jamais dans un onglet.
Images : préparer des JPEG d'environ 800 px (≤ 300 Ko, réglage `images.taille_max_ko`) ; au-delà, l'API envoie la miniature de Drive.
Sources : PLM et Bovin malade en usage interne avec la source citée ; images libres (Wikimedia…) ; nos photos validées par Kevin.

## 6. Réglages du socle (valeurs « (proposé) » du formulaire)

| Clé | Défaut | Sens |
|---|---|---|
| `photos.mode` | `presque` | photo à chaque étape : presque obligatoire (raison sinon), `oui`, `non` |
| `photos.raisons` | Appareil en panne ; Animal dangereux ; Urgence ; Autre | raisons proposées |
| `photos.lire_chiffre` | oui | lecture automatique des chiffres |
| `photos.dossier` | Arvorik – photos appli | dossier Drive des photos |
| `images.taille_max_ko` | 300 | taille max envoyée telle quelle |
| `images.bovin_malade_autorise` | non | images du livre « Le bovin malade » (`bloque_accord_editeur = oui`) servies seulement à « oui » (accord écrit de l'éditeur) |
| `messages.chauffeur_du_jour` | vide (= tous les chauffeurs) | reçoit les messages « au chauffeur » |
| `acces.semaine_test` | Kevin ; Xavier | v0.5 : qui ouvre l'appli pendant la semaine de test (« non » = tout le monde) |
| `accueil.carte_prete` | non | montrer la carte « Ta mélangeuse est prête » au chauffeur |
| `equipe.responsables` | Xavier | v0.5 : responsables d'équipe (Équipe, À valider, tâches reportées) |
| `journee.postes`, `journee.recurrentes` | vide (= proposés) | v0.5 : tâches des postes du planning, tâches récurrentes (JSON) |
| `journee.heures_travail` | vide (= 05:30-20:00) | v0.5 : heures de travail par personne (JSON) |
| `journee.resume_pour`, `journee.heure_resume`, `journee.heure_soir` | Xavier ; Kevin · 07:30 · 20:30 | v0.5 : résumé du matin, report du soir |

Réglage JSON (commence par `{` ou `[`) : plus coupé à 1 000 caractères (45 000), et refusé s'il n'est pas du JSON valable.

Kevin les change dans Administration › Réglages (vide = défaut). Les réglages déclarés par les modules apparaissent aussi.

## 7. Écrans intégrés (v0.2)

`integres.js` garde seulement : Tableau (Alimentation, Kevin), Vaches à voir (Santé), « Mes tâches du jour » (accueil) et la démo des actions v0.2 `jour` et `tache`.
Les écrans v0.2 Refus, Pesée, 6 h et Valider sont **retirés** (v0.3 intégrée) : les modules `refus` et `melangeuse` les remplacent (`melangeuse.remplace = ['pesee', 'question6h', 'validation']`).
Un écran intégré disparaît quand un module du même nom existe (`refus`), quand un module le liste dans `remplace`,
ou (pour `pesee`) quand le module `melangeuse` est installé.

## 8. Hors réseau, cache, versions

- File d'attente : IndexedDB `arvorik` › `file` (secours : localStorage). Renvoi : au retour du réseau, toutes les 30 s, à l'ouverture.
  Indicateur « x en attente d'envoi » dans le bandeau ; liste et bouton « Renvoyer maintenant » dans Plus › Cette appli.
  Les saisies v0.2 restées sur le téléphone sont reprises.
- Démarrage sans réseau : le profil (prénom, rôle, droits, réglages ; aucun chiffre) est gardé dans localStorage.
- Service worker : cache `arvorik-v<version>` des seuls fichiers de l'appli (même origine, sans paramètre, pas de JSON).
  Jamais l'API, jamais la Partie Kevin, jamais Drive ni un CDN. Les modules de config.js sont mis en cache un par un.
- **À chaque mise en ligne : changer `version` dans config.js ET `VERSION` dans sw.js.** Le téléphone affiche « Nouvelle version installée ».

## 9. Mode démo

- `apiUrl` vide, ou `?demo=1` / `?demo=<Prénom>` dans l'adresse : rien n'est envoyé.
- Personnes de démo : Kevin (kevin), Xavier, Alexis, Kerian, Elise, Baptiste (salarie), Matteo (chauffeur), Vitalac (nutritionniste).
  Changer de personne : Plus › Cette appli. L'état de démo (droits, réglages, messages) est gardé le temps de l'onglet.
- Les actions des modules répondent par leur bloc `demo` ; les actions du socle et v0.2 ont leur propre démo.
- Pages de test : `?modules=a,b` et `?dossier=tests/modules/` (démo seulement). Page : `tests/socle.html`.

## 10. Déployer

1. **API** (base de la ferme, compte de la base) : Extensions › Apps Script › remplacer le fichier « Api » par `apps-script/Api.gs`,
   ajouter les fichiers `apps-script/<Nom>.gs` des modules › Enregistrer › Déployer › Gérer les déploiements › modifier › **Nouvelle version**
   (l'adresse /exec ne change pas). Autoriser Drive la première fois (photos). Les onglets se créent seuls au premier usage.
2. Les anciens comptes `admin` deviennent `kevin` automatiquement. Kevin ajoute les personnes (rôle, lien) dans Administration › Personnes.
3. **Appli** : vérifier `config.js` (`apiUrl`, `version`, `modules`), `VERSION` de sw.js, puis publier la branche sur GitHub Pages.
   Tant que l'API n'est pas en v0.3, l'appli se replie sur les écrans v0.2 (action `jour`).
4. Tester : `node --check` ; `node tests/test_api_gs.js` ; `node tests/images_gs_test.js` ; `python3 tests/test_socle.py` ; `python3 tests/test_api_reelle.py` ;
   `python3 tests/parcours_demo.py <captures>` (parcours complet de l'appli intégrée, 390 × 844) ; `python3 tests/photo_socle_playwright.py <captures>`.
5. Paquet de déploiement (ordre des fichiers .gs, propriétés de script, guide « mise en ligne ») : `logiciel/deploiement/` (hors dépôt).
6. **v0.5** : ajouter `Journee.gs`, `Consignes.gs`, `Equipe.gs` (avec Api.gs v0.5 et Melangeuse.gs) ; manifeste : scope `https://mail.google.com/`
   (GmailApp, brouillons seulement) ; Kevin lance une fois `journeeInstallerDeclencheurs()` (résumé 7 h 30, soir 20 h 30) et autorise Gmail.
   L'appli v0.5 peut être publiée avant : voir « Base pas encore à jour ». Tests v0.5 : `node tests/journee_gs_test.js`,
   `python3 tests/repli_v04_playwright.py` (faux serveur v0.4 : `node tests/faux_serveur_api.js v04`).

7. **v0.5.1** : ajouter `Rapports.gs` (Nouvelle version), puis Kevin lance une fois `rapportsInstallerDeclencheur()` : relevé toutes les 10 min
   (comptes rendus du PC → écran Rapports et alertes de Ma journée ; export santé relu dès son arrivée : **remplace le déclencheur de 7 h**
   de `santeHorizonQuotidien`). Voir `docs/rapports.md`.

## 11. Ce qui reste

- v0.5 : à valider par Kevin : tâches de chaque poste et heures « avant » (`journee.postes`, aucune heure limite par défaut), heures de travail par
  défaut (05:30-20:00), heure du report du soir (20:30). Les brouillons du matin sont dans la boîte du compte qui pose les déclencheurs.
  Pas de notification « push » (téléphone verrouillé) : l'appli prévient quand elle est ouverte (bandeau, badge).

- Lecture des chiffres : Tesseract (anglais, chiffres seulement) lit mal les afficheurs 7 segments ; à essayer sur une vraie photo de pesée et de thermomètre.
  Pas testé ici avec la vraie bibliothèque (cdn.jsdelivr.net bloqué dans l'environnement de test : remplacé par un faux lecteur).
- Remplir l'onglet Images : `apps-script/Images.gs` › `imagesImporter()` (guide : `logiciel/outils/images_vers_drive.md`).
- Photos des salariés devenues exemples (après validation de Kevin) : à faire (copier la ligne dans Images).
- Journal des nutritionnistes : ici seulement leurs passages dans l'appli de la ferme ; la Partie Kevin a son propre journal.
