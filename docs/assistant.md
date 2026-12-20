# Module Assistant – le bouton micro (v0.5)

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

## Reste à faire, points à valider (à reporter dans le Doc bilan)
- **Pas testé sur un vrai téléphone** ni avec la vraie reconnaissance vocale (imitée dans les tests). Chrome Android : la reconnaissance
  passe par le service gratuit de Google et demande du réseau ; iPhone : Safari, dictée activée. Sans elle : champ texte.
- **Kevin** : une saisie à la voix sans photo vaut-elle raison (« Saisie à la voix (assistant) : pas de photo ») ? (GNR G2, Refus R6 : photos presque obligatoires.)
- **Kevin** : « refus moins d'une heure » compté 30 min (moitié), « plus de 2 h » compté 2 h : d'accord ?
- Vaches à revoir : dépend du suivi après soin de la Santé v0.5 (crochet `sante_aRevoir_`) ; en attendant, animaux signalés le jour même.
- Consignes : dépend du module Consignes du socle v0.5 ; en attendant, un message.
- Socle : bouton micro, `config.js`, crochet « Ma journée » : voir `docs/demandes_socle_v05_assistant.md`.
- Phrases pas comprises : à relire par Kevin (Plus › Assistant) pour ajouter des règles.
