# Module Assistant – le bouton micro (v0.5) et les notes comprises par Claude (v0.6.1)

Le micro à droite de la barre rouge du bas. On parle (ou on écrit), l'assistant **répond** ou **prépare une saisie**.
**Rien n'est enregistré sans confirmation** (« Enregistrer » / « Envoyer », ou « oui » à la voix).

- **Sans IA externe, sans service payant, sans clé** : des règles écrites dans `modules/assistant.js`.
- **Écoute** : la reconnaissance vocale du navigateur (Web Speech API, `fr-FR`). Si le téléphone ne l'a pas (ou micro refusé,
  ou pas de réseau sur Android) : un champ texte, toujours là.
- **Voix** : quand la question a été dite, la réponse est lue par la synthèse vocale du téléphone (rien si la question est écrite).
- **Jamais de prix ni de MCA**, pour personne : l'assistant n'a **aucun** accès à la Partie Kevin (pas d'appel, pas de lien).
  Garde-fou en plus : toute ligne qui parle d'argent (€, prix, coût, MCA, marge, tarif, facture…) est masquée, côté téléphone et côté serveur.
- Mêmes droits que les écrans : un salarié qui ne voit pas les stocks (ou la santé) ne les a pas par l'assistant. Pas pour les nutritionnistes.

Fichiers : `modules/assistant.js` (+ `.css`), `apps-script/Assistant.gs`, `tests/assistant_test.js`, `tests/assistant_gs_test.js`,
`tests/assistant_playwright.py`. Demandes au socle : `docs/demandes_socle_v05_assistant.md`.

## Ouvrir l'assistant

- **Téléphone** : `ARVORIK.assistant.ouvrir(ctx)` appelé par le bouton micro du socle (panneau par-dessus l'écran ; le micro écoute tout de suite).
  `ctx` = le contexte du socle (`ctxPour('assistant')` de préférence ; sans `ctx`, l'assistant prend `ARVORIK.socle.ctx('assistant')`).
- **Ordinateur** : module `assistant` (groupe Plus, pas de tuile) : la même conversation dans la page ; pour Kevin, la liste des
  **phrases pas comprises** (pour améliorer les règles).
- `ARVORIK.assistant.traiter(phrase)` : pour les tests ; `ARVORIK.assistant.parseur` : le parseur.

## Ce que l'assistant comprend

| Intention | Exemples | Ce qu'il fait |
|---|---|---|
| Plein GNR | « plein de 186 litres sur le 6R1 », « 6 R 1 186 L compteur 1 762,7 index 107 347 », « j'ai mis 50 litres dans le télescopique » | carte à confirmer → `gnr.plein` |
| Refus | « refus moins d'une heure », « refus des VL deux heures et demie, ça chauffe pas », « refus génisses 300 kilos » | carte à confirmer → `refus.enregistrer` (+ message au chauffeur, comme l'écran Refus) |
| Consigne | « dis à Mathéo que la barrière case 3 est cassée », « préviens tout le monde que… », « rappelle à Xavier de… », « consigne pour Élise : … demain » | carte à confirmer → `consignes.creer` (sinon message) |
| Stocks | « combien de jours de stock ? », « il reste combien de soja ? », « qu'est-ce qu'il faut commander ? », « stock du silo huit » | jours restants, date de rupture, « commander avant le » (rouge urgent, orange à commander) |
| Planning | « qui fait la mélangeuse aujourd'hui ? », « qui est de traite ce soir ? », « je fais quoi demain ? », « que fait Élise ? », « qui fait quoi ? » | rôles du planning (`roles_planning.json`) |
| Protocole | « quel protocole pour une mammite ? », « fiche pour la fièvre de lait », « que faire pour un veau qui a la diarrhée ? » | **nom** de la fiche validée (ex. « Fiche TS01 « Mammite clinique » ») + bouton Santé. Jamais de produit ni de dose. Fiche non validée : « à valider par le vétérinaire ». Pas de fiche : soin guidé, appeler Kevin, sinon Xavier |
| À revoir | « quelles vaches à revoir ? », « veaux à surveiller », « vaches malades » | animaux à revoir, rouge d'abord |
| Prix, MCA | « prix du soja ? », « la MCA ? », « combien coûte… » | refus poli (« réservés à Kevin ») |
| Aide | « aide », « qu'est-ce que tu sais faire ? » | exemples |

Pendant une saisie : dire ce qui manque (« 1762 », « index 107 347 », « les VL », « Plémy », « à Xavier »), corriger
(« non, 1765 heures »), confirmer (« oui », « c'est bon », « enregistre »), annuler (« annule », « laisse tomber »).
Pour un refus, « oui » / « non » répondent à « ça chauffe ? ». Une question au milieu d'une saisie est répondue, la saisie reste.
« oui » alors qu'il manque un chiffre n'enregistre rien. Plusieurs phrases entendues (alternatives du navigateur) : celle
où il manque le moins.

### Nombres, unités, prénoms (parseur, `P` dans `modules/assistant.js`)
- Nombres en lettres : « cent quatre-vingt-six », « quatre-vingt-dix-sept », « soixante et onze », « mille sept cent soixante-deux
  virgule sept », « trente-huit virgule cinq », chiffres dictés un par un (« un zéro sept trois quatre sept » = 107347).
- Chiffres : « 1 762,7 », « 1762.7 », « 107 347 » (espace des milliers ; pas après une lettre : « 6R1 186 » reste 186).
- Unités : litres / L, heures / h, « 1 h 30 », « 1h30 », « deux heures et demie », « trois quarts d'heure », « une demi-heure »,
  minutes, kg / kilos, tonnes ; « moins de », « plus de », « entre … et … » ; « vide », « plus rien ».
- Machines : codes du carnet (lus dans `gnr.donnees`, sinon la liste par défaut du module GNR) ; « 6R1 » = « 6 R 1 » = « six R un »
  = « 6 air 1 » ; codes en chiffres (155, 542…) seulement après « le / du / sur le… » ; mots des désignations (« la mélangeuse »
  = TAT, « Puma » = CVX) ; un mot de plusieurs machines (« télescopique », « John Deere », « 6R250 ») → l'assistant demande laquelle.
- Lots : VL, prépa, taries / Maguelo, génisses hangar, génisses Plémy ; « génisses » seul → hangar ou Plémy demandé.
- Prénoms : règle du socle (sans accents, sans « h », lettres doublées simples) : Mathéo = Matteo, Élise = Elise, Kérian = Kerian ;
  une lettre près si un seul prénom correspond. « tout le monde », « le chauffeur », « les salariés ». Prénom inconnu : demandé.
- Jours : aujourd'hui, demain, après-demain, hier, lundi… (prochain).

## Saisies (toujours confirmées)

### Plein GNR → `gnr.plein`
Mêmes champs que l'écran Plein (`docs/gnr.md`). Obligatoires : machine, litres, heures (sauf « Autre »), index TOTAL cuve après.
La carte reprend les contrôles du module GNR (`_calc.analyser` : réservoir dépassé = bloqué ; heures plus petites, gros saut,
index pas plus grand = « Je confirme » à cocher ; alertes pour Kevin affichées). Le serveur refait ses contrôles.
Date du jour (ou « hier »), plein complet coché (sauf « pas complet »), AdBlue, travail (« pour le paillage » = PAI).
Remarque : « Dicté à l'assistant : « la phrase » ». La personne connectée est enregistrée (Gnr.gs).
**Photos** : 2 boutons facultatifs (pompe, heures) ; sans photo, la raison « Saisie à la voix (assistant) : pas de photo » est notée.

### Refus → `refus.enregistrer`
Lot demandé s'il manque. « Ça chauffe ? » obligatoire (comme l'écran), « auge grattée ? » facultatif (lots grattés).
La décision est celle du module Refus (`ARVORIK.modules.refus.decider`, mêmes seuils et textes exacts de Kevin, consommation du lot
lue dans `refus.jour` ou le réglage `refus.conso_kg_h_<lot>`). Ce qui reste :
- dit en kg → tel quel ; dit en heures → kg = heures × consommation du lot ;
- **« moins d'une heure » → on compte la moitié (30 min)** ; « plus de 2 h » → 2 h ; « entre 1 et 2 h » → 1 h 30 ;
- les kg estimés sont affichés et **modifiables** avant d'enregistrer.
Message au chauffeur du jour comme l'écran Refus (pas de message si c'est soi-même). Photos facultatives (entrée, fond), sinon la même raison.

### Consigne → `consignes.creer {a, texte, jour, source: 'assistant'}`
Si le module Consignes du socle v0.5 est chargé (`ARVORIK.modules.consignes`). Sinon (ou si l'action n'existe pas encore) :
`ctx.messages.envoyer({a, texte})` (« Pour demain : … » si le jour n'est pas aujourd'hui). Texte repris tel qu'il a été dit
(« que la barrière… » → « La barrière case 3 est cassée. »). Pas de photo par l'assistant (à ajouter dans l'écran Consignes).

## API Apps Script (`apps-script/Assistant.gs`)

| Action | Qui | Fait |
|---|---|---|
| `assistant.contexte {quoi, jour}` | salarié, chauffeur, Kevin | `quoi` = `stocks` \| `planning` \| `protocoles` \| `revoir` \| `tout`. Chaque partie vérifie le droit du module (`droitModuleApi_`) et l'exclusion santé (`santeExclu_`) ; une partie en panne n'empêche pas les autres (`{refuse: "…"}`). Tout champ ou texte d'argent est retiré. |
| `assistant.noter {phrase, intention}` | idem | phrase **pas comprise** → onglet « Assistant phrases » (Horodatage, Prénom, Rôle, Phrase, Intention). Jamais en démo ni hors réseau. Réglage `assistant.noter_phrases` (oui). |
| `assistant.phrases {pasComprises}` | Kevin | 100 dernières lignes |

Sources lues (si les fichiers .gs existent) : planning du jour `mel_chauffeurInfo_`, d'un autre jour `mel_planningRoles_` (Melangeuse.gs) ;
stocks `stocksEtat_` (Stocks.gs : nom, jours restants, rupture, commander avant, niveau ; silos, cellules, silos couloirs) ;
fiches `SANTE_BASE_FICHIER` (Sante.gs : **id, titre, statut** des `protocoles_valides` et `protocoles_pr`, **id, nom** des signes ;
mis en cache 1 h par version du fichier) ; à revoir : crochet `sante_aRevoir_(u)` (ou action `sante.a_revoir`) de la Santé v0.5,
sinon animaux signalés aujourd'hui (`mod_sante_jour_`, niveaux rouge / orange / jaune), sinon liste santé du matin (`santeApi_`).
Tâches de « Ma journée » : crochet `journee_tachesPour_(u, jour)` du socle v0.5 (facultatif).

Les **saisies ne passent pas par Assistant.gs** : le téléphone appelle `gnr.plein`, `refus.enregistrer`, `consignes.creer` /
`messages.envoyer`, avec `_ecriture` (file hors réseau, anti-doublon). Chaque appel est dans le Journal appli (socle).

Sans `Assistant.gs` déployé, le téléphone se débrouille : `stocks.etat`, rôles du jour du socle (`ctx.rolesDuJour()` ou `refus.jour`),
base santé gardée par le module Santé (`arvorik_sante_base`) ou `sante.base`, `sante.jour`. Planning du lendemain : seulement avec Assistant.gs.
Hors réseau : stocks gardés par le module Stocks, rôles du jour, fiches gardées (« Pas de réseau : réponse avec ce que le téléphone a gardé. »).

## Mode démo
Bloc `demo` : `assistant.contexte` prend les démos des modules Stocks, Santé (base de 3 signes) et un planning inventé
(Matteo mélangeuse, Kevin refus…) ; 3 animaux à revoir aux numéros inventés (9001, 9017, 9102). Les saisies vont dans les démos de GNR,
Refus et des messages : rien n'est enregistré.

## Tests
- `node --check modules/assistant.js` ; `node --check` d'`apps-script/Assistant.gs` (copié en .js).
- `node tests/assistant_test.js` : **46 phrases de la ferme** (nombres en lettres et en chiffres, « virgule », unités, prénoms),
  dialogues (compléter, corriger, « oui » refusé s'il manque un chiffre, annuler, question au milieu), réponses (stocks, planning,
  fiches avec la base santé de démo, à revoir), garde-fou prix, mêmes consignes que le module Refus (cas 1 / 2 / 3).
- `node tests/assistant_gs_test.js` : Assistant.gs avec le **vrai Api.gs, Sante.gs, Gnr.gs, Refus.gs** (faux services Google) :
  droits (stocks décochés, santé fermée), nutritionniste refusé, aucun prix, noms des fiches sans dose, planning du lendemain,
  source en panne, phrases sans formule, Kevin seul ; **plein et refus dictés enregistrés par les vraies actions** (contrôle du réservoir, pas de doublon).
- `python3 tests/assistant_playwright.py <captures>` : démo 390 × 844, reconnaissance vocale imitée (alternatives) : plein GNR complété à la voix
  puis « oui », refus avec lot demandé, consigne Mathéo = Matteo, questions, prix refusé, chauffeur sans santé, nutritionniste, page ordinateur, 0 erreur console, aucun €.

## Notes et vocaux compris par Claude (v0.6.1, serveur : `apps-script/Assistant.gs`, 2e partie)

Sur chaque carte « attention santé », les boutons **[Note ou vocal]** et **[Autre]** de l'écran (lot b) envoient la note au
serveur ; **Claude (`claude-haiku-5-5`) la lit par l'API d'Anthropic**, le serveur vérifie sa réponse puis l'applique.
L'écran n'appelle jamais l'API d'Anthropic ; ce fichier ne dessine aucun écran.

### Contrat `assistant.note` (écriture, passe par la file hors réseau)
- **Envoi** : `{animal: "6643", motif: "note" | "autre", texte: "…", source: "texte" | "vocal", _cree, _envoi}` (+ `_ecriture`,
  `_id` du socle). L'auteur vient de la session. Droit : **l'écran Santé** (onglet Droits, rôles du module santé) et pas exclu
  de la santé (`sante.acces.exclus`) ; nutritionnistes refusés. Sans numéro ou note vide : `ok: false` + erreur claire.
- **Réponse** : `{ok: true, statut: "compris" | "en_attente", note_id, texte_propre, categorie: "reforme_depart" | "deja_vue" |
  "cause_expliquee" | "a_surveiller" | "grave" | null, date_depart: "AAAA-MM-JJ" | null, actions: [...], prevenir: ["Kevin","Xavier"],
  message, delai_viande: null | {fin: "AAAA-MM-JJ HH:mm", bloque_depart: true}}` (et `version` du socle).
  - `delai_viande` n'est rempli que s'il **bloque** le départ. `fin` vaut aussi `"jamais"` (produit interdit en viande) ou
    `"à compléter"` (délai pas connu) : bloqué par prudence. Pas de date de départ dite : bloqué si le délai court encore.
  - `en_attente` : `message` = « Note gardée. Claude la relira. » ; `categorie: null`, sauf **signe grave dans la note** (voir
    plus bas) : `categorie: "grave"`, `actions: ["prevenir"]`, et le message ajoute « C'est peut-être grave : fais le diagnostic
    maintenant (T° rectale et vaginale). Kevin et Xavier sont prévenus. »
  - Renvoi de la file avec le même `_id` : le socle répond `{ok: true, doublon: true}` (6 h) ; après, la même réponse est relue
    dans l'onglet. Le salarié n'est **jamais bloqué**.
- **Messages** au salarié : réforme « C'est noté : 6643 réformée, départ lundi 21/12. Alertes coupées. » (+ « Délai viande
  jusqu'au 24/12 à 18 h 00 : le départ est bloqué. », + « Traitement du 12/12 : délai viande à vérifier avant le départ. » pour un
  soin v0.5 ou un traitement Horizon de moins de 60 jours, réglage `assistant.traitements_jours`, sans délai calculé) ; grave « C'est grave : fais le diagnostic
  maintenant (T° rectale et vaginale). Kevin et Xavier sont prévenus. » ; « C'est noté : déjà vue. », « … cause expliquée. »,
  « … à surveiller. Si elle va moins bien, fais le diagnostic. ».

### Ce que fait le serveur
1. La note est écrite **tout de suite telle quelle** dans « Assistant notes » (statut « en attente »), avant l'appel.
2. **Un seul appel** `POST https://api.anthropic.com/v1/messages` (`UrlFetchApp`, `muteHttpExceptions`, en-têtes `x-api-key`,
   `anthropic-version: 2023-06-01`, `content-type: application/json`), `max_tokens` 1000 (le modèle réfléchit d'abord : à 100,
   réponse vide). Claude reçoit **seulement** : aujourd'hui (date du geste), le texte, le bouton, et la vache de la liste du matin
   (numéro, lot, jours de lait, gestante, jours de gestation, alertes du robot et raisons de la liste). Ni prénom, ni nom de vache,
   ni prix. Prompt système en français : réécrire sans rien ajouter, classer, date de départ (une date écrite passe avant tout ; « ce lundi »
   dit un lundi = aujourd'hui ; « lundi » seul = le prochain lundi après aujourd'hui), actions, jamais de produit, de dose, de délai ni de diagnostic, réponse en JSON strict.
3. Lecture : seuls les blocs `text` comptent (la réflexion est ignorée) ; JSON strict (des ``` autour sont tolérés).
4. **Vérification** (tout ce qui n'est pas valide → `en_attente`, raison notée) : catégorie connue, actions connues, texte réécrit
   non vide, date valide, pas passée, à moins d'un an, et du bon jour quand la note dit un seul jour de la semaine (« lundi »).
   **La date dite dans la note est calculée par le script** (`assistantDateDite_`, à partir du jour du geste) et remplace celle de
   Claude : 1. date écrite (« 21 décembre », « le 21/12 », « lundi 21 »), sans année = la prochaine, aujourd'hui compris ;
   2. « aujourd'hui », « ce matin », « ce soir », « ce lundi », « demain », « après-demain » ; 3. « lundi » seul = le prochain après
   aujourd'hui (« lundi prochain » aussi). Seule compte une date liée au départ (« elle part… », « camion… », « réforme lundi »).
   **Mieux vaut en attente qu'une date fausse enregistrée en silence** (direction, 24/12/2026) : la date du modèle n'est jamais prise
   toute seule. Note **en attente**, raison dans la colonne « Raison », quelle que soit la réponse du modèle : négation (« part pas
   lundi »), choix (« lundi ou mardi »), report (« devait partir »), décalage (« en huit », « dans dix jours »), passé (« partie
   hier »), « avant / après / vers / d'ici / au plus tard », « peut-être », « si… », repères qui se contredisent (« demain samedi »
   dit un jeudi). De même si le modèle donne une date alors que la note n'en dit aucune, ou une pas liée au départ.
   Date du modèle remplacée : « date lue dans la note : … (le modèle disait …) », la note reste « compris » ; « lundi 22 décembre »
   un mardi : la date écrite gagne, doute noté. **Date écrite sans année à plus de 60 jours** (« 12 décembre » dit le 21/12 ;
   `ASSISTANT_DEPART_JOURS_MAX`) : en attente ; année écrite : respectée (à moins d'un an, comme toute date).
   `assistant.decider` : la date de la personne n'est pas changée.
   Enfin, la réécriture n'**ajoute** ni chiffre (les nombres dits en lettres comptent), ni produit, dose, unité, délai, soin ou nom de
   maladie absents de la note (`ASSISTANT_AJOUTS`).
5. **Actions par catégorie** (une action connue mais pas permise est retirée) : `reforme_depart` → toujours `arreter_diagnostic`,
   `couper_alertes`, `prevenir` ; `grave` → `prevenir` seulement (jamais d'alertes coupées) ; `deja_vue`, `cause_expliquee`,
   `a_surveiller` → `arreter_diagnostic` au plus (pas de message).
6. **Sécurité** : couchée, chaude, fièvre, ne mange plus, abattue, ne se relève pas, ne boit plus, respire mal… dans la note
   (`ASSISTANT_GRAVE_RE`) → **grave**, même si Claude a dit autre chose, et même si Claude n'a pas répondu.
7. **Appliquer** : réforme → ligne dans l'onglet **« Réformes »** (Animal, Date de départ, Noté le, Par, Id note, Note, Fin du délai
   viande, Départ bloqué, Statut) ; `arreter_diagnostic` → le diagnostic v6 en cours de la vache reçoit une ligne « abandonne »
   dans `Sante6_traces` (il ne se reprend plus) ; `prevenir` → message **écrit au nom du salarié** à Kevin et à la direction
   (réglage `sante.v6.direction`, défaut Xavier ; jamais à l'auteur) ; grave : « URGENT : 9017 – note de Léa : « … ».
   Diagnostic obligatoire (T° rectale et vaginale). » ; délai viande : `Sante6_soins` (colonne Fin viande) et `Sante6_registre`.
8. **Pannes** : pas de clé, pas de réseau, 4xx (clé refusée, crédit du mois épuisé), 429 (quota), 5xx, 529 (surchargé) →
   `en_attente`. Ensuite une **pause sans appel** (clé refusée ou crédit : 30 min ; quota : 10 min ; panne, réseau : 2 min) : les
   notes sont gardées sans faire attendre le salarié. Jamais de nouvelle tentative automatique. Réglage `assistant.api` = non :
   aucun appel (tout est gardé pour le passage du matin).
9. **La clé** : propriété du script `ANTHROPIC_API_KEY`, lue au moment de l'appel. Jamais dans le code, un onglet, le journal,
   une réponse, un message d'erreur (une clé renvoyée par l'API est masquée `***`), ni sur GitHub.

### État des vaches dans la liste santé (pour les cartes du lot b)
`santeApi_` (Api.gs) ajoute à chaque vache concernée un champ **`assistant`** (jamais gardé dans le cache de la liste) :
`{reformee, depart: "AAAA-MM-JJ" | null, alertes_coupees, diagnostic_obligatoire, depuis: "JJ/MM HH:mm" | null,
note: {id, quand, par, categorie, statut: "compris" | "en_attente", texte} | null}`.
- `alertes_coupees` : vache réformée, sans date de retour (décision de Kevin du 20/12 à 21 h) : elle ne revient dans les cartes QUE
  si elle s'aggrave (règles « s'aggrave » de `SanteAttention.gs`, comparées à l'instantané pris à la note). Kevin annule une réforme
  avec `assistant.decider` (autre catégorie).
- `diagnostic_obligatoire` : note « grave » (même en attente), JUSQU'À CE QUE le diagnostic soit fait (plus de limite de 7 jours) :
  tant qu'aucun diagnostic n'est fini
  (`Sante6_traces` « fini », soin v6, passage ou soin v0.5) après la note. L'écran impose alors T° rectale ET vaginale.
- `note` : la dernière note de moins de 36 h. État gardé 2 min, effacé à chaque note.

### Kevin et Xavier
| Action | Fait |
|---|---|
| `assistant.notes {en_attente?, animal?}` | la trace : 200 dernières notes (heure, salarié, animal, texte dicté, réécriture, catégorie, statut, raison, jetons, relue par) + nombre en attente |
| `assistant.relire {note_id?, max?}` (écriture) | relit les notes en attente **une fois chacune** (10 au plus, 20 depuis l'éditeur), s'arrête à la **première panne** |
| `assistant.decider {note_id, categorie, date_depart?, texte_propre?, actions?}` (écriture) | décision écrite par une personne (ou le passage du matin), mêmes vérifications sauf « rien d'ajouté » ; une réforme changée en autre chose est annulée |
| `assistant.cout` | mois, appels, échecs, jetons d'entrée et de sortie, **dollars**, tarif, clé présente (oui/non, jamais la clé), pause, notes en attente, 12 mois d'avant. Pour « Cette appli ». |

Éditeur Apps Script : `assistantNotesEnAttente()` (liste lisible), `assistantRelire()` (relecture, comme ci-dessus).

### Coût
Jetons d'entrée et de sortie de chaque appel (`usage` de la réponse, réflexion comprise) → propriété du script `ASSISTANT_USAGE`
(13 mois). Dollars au tarif du moment de l'appel : **tarif public d'Anthropic** pour Haiku 5.5 (0,10 $ par million de jetons en
entrée, 0,50 $ en sortie jusqu'à 100 000 jetons par demande ; au-delà 0,50 $ et 2,50 $ ; lu le 20/12/2026 sur
platform.claude.com/docs/en/about-claude/pricing) ou réglage **`assistant.tarif`** (« entrée ; sortie » en $ par million de
jetons). Une note ≈ 1 000 jetons : moins d'un millième de dollar. Le crédit vient de l'abonnement de Kevin : l'appli ne propose
jamais d'ajouter des fonds.

### Onglets (créés au premier usage)
- **Assistant notes** : Id note | Horodatage (heure du geste) | Reçue le | Prénom | Animal | Motif | Source | Texte dicté |
  Réécriture | Catégorie | Date de départ | Actions | Statut (`en attente` / `compris` / `relue`) | Raison | Jetons entrée |
  Jetons sortie | Relue par | Relue le | Réponse (JSON). Une ligne par note, mise à jour sur place.
- **Réformes** : voir plus haut (la dernière ligne d'un animal fait foi ; Statut `réformée` / `annulée`).

### Passage du matin (PC des robots)
1. Lire les notes **en attente** : onglet « Assistant notes », statut « en attente » (ou `assistant.notes {en_attente: true}`, ou
   `assistantNotesEnAttente()` dans l'éditeur). La colonne Raison dit pourquoi (panne, crédit, réponse refusée…).
2. Pour chacune : soit **relancer Claude une fois** (`assistantRelire()` / `assistant.relire`) si la panne est finie (voir
   `assistant.cout` → `pause`), soit **décider soi-même** avec `assistant.decider` (catégorie, date de départ, texte propre).
   Jamais de produit, de dose ni de délai dans la décision.
3. Une note « grave » en attente a déjà mis la vache en diagnostic obligatoire et prévenu Kevin et Xavier : vérifier qu'un
   diagnostic a été fait ; la relire ne renvoie pas de 2e message.
4. Dire à Kevin combien de notes restent en attente et pourquoi.

### Déployer
Copier **`Api.gs` et `Assistant.gs` ensemble** (Api.gs : entrée `ACTIONS_PARTICULIERES_API` — droit Santé, pas de verrou
pendant l'appel à Claude — et le champ `assistant` de la liste santé). La propriété `ANTHROPIC_API_KEY` est déjà posée (essai du
20/12, 16 h 52). Ne pas toucher à `appsscript.json` (l'appel sortant marche déjà). Aucune autorisation de plus.

### Tests
`node tests/assistant_api_gs_test.js` : faux `UrlFetchApp` (aucun appel réseau, fausse clé) ; requête (adresse, en-têtes,
modèle, `max_tokens`, entrée limitée à la note et à la vache), réponse correcte avec réflexion avant le texte, JSON invalide,
401, 429, 529, 400 crédit, 500, pas de réseau, pas de clé, `assistant.api = non` → en attente ; « 6643 réforme elle part lundi » →
réforme, lundi suivant, alertes coupées, diagnostic arrêté, Kevin et Xavier prévenus ; « couchée, ne mange plus » → grave (même si
Claude dit autre chose, même sans Claude) ; délai viande bloquant, non bloquant, « jamais », traitement v0.5 à vérifier ;
réécritures refusées (dose, diagnostic, chiffre ajoutés, mauvais jour, date passée ou impossible, catégorie ou action
inconnue) ; dates dictées, avec « aujourd'hui » fixé au lundi 21/12/2026 (« ce lundi 21 décembre » → 21/12 même si Claude dit 28/12 ; sans année, plus de 60 jours → en attente ; négation, flou, report, passé → en attente ; démo du téléphone : version courte de la règle) ; droits ; renvoi de la file ; état dans la liste santé ; relecture (une fois, arrêt à la 1re panne, pas de 2e
message) ; décision de Kevin ; coût du mois ; **la clé dans aucune réponse, aucun onglet, aucun journal, aucun cache, aucune
sortie console**.

## Reste à faire, points à valider (à reporter dans le Doc bilan)
- **Pas testé sur un vrai téléphone** ni avec la vraie reconnaissance vocale (imitée dans les tests). Chrome Android : la reconnaissance
  passe par le service gratuit de Google et demande du réseau ; iPhone : Safari, dictée activée. Sans elle : champ texte.
- **Kevin** : une saisie à la voix sans photo vaut-elle raison (« Saisie à la voix (assistant) : pas de photo ») ? (GNR G2, Refus R6 : photos presque obligatoires.)
- **Kevin** : « refus moins d'une heure » compté 30 min (moitié), « plus de 2 h » compté 2 h : d'accord ?
- Vaches à revoir : dépend du suivi après soin de la Santé v0.5 (crochet `sante_aRevoir_`) ; en attendant, animaux signalés le jour même.
- Consignes : dépend du module Consignes du socle v0.5 ; en attendant, un message.
- Socle : bouton micro, `config.js`, crochet « Ma journée » : voir `docs/demandes_socle_v05_assistant.md`.
- Phrases pas comprises : à relire par Kevin (Plus › Assistant) pour ajouter des règles.
