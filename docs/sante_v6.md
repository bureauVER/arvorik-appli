# Santé v6 – contrat technique (v0.6.0)

Demande de Kevin du 20/12/2026 : la partie santé devient un assistant complet à partir de l'encyclopédie santé v6 :
diagnostic individuel par les arbres, diagnostic collectif par les fiches « troupeau », traitement clair (dose au poids, points
d'injection, délais en date et heure), contrôles de sécurité bloquants, pharmacie, partie réservée à la direction.

Ce document est le **contrat** entre les fichiers : formes des données, noms des fonctions, actions de l'API, réglages, onglets.
Il ne contient **aucune donnée de la ferme** (ni produit, ni dose, ni seuil, ni prix) : elles sont dans le « paquet santé v6 »,
hors dépôt, servi par l'API. Les exemples ci-dessous sont inventés. Constantes : `sante6/contrat.js` (`S6.C`). Paquet inventé au
format exact, pour les tests et la démo : `tests/donnees/sante6_paquet_FAUX.json`.

## 1. Règles tenues
1. Rien d'inventé : une dose, un délai, un seuil qui n'est pas dans une ligne vérifiée ne s'affiche pas (« [À COMPLÉTER] » + consigne d'appel).
2. Aucun prix. Le vétérinaire n'est jamais nommé : la formule d'appel vient du paquet (`formule_appel`, `appel_direct`).
3. Délais d'attente : jamais moins que la notice ; hors notice, au moins 1,5 fois la notice ; ordonnance plus longue → l'ordonnance ;
   ordonnance plus courte → le minimum légal, en citant les deux. Le calcul est fait par l'outil de construction du paquet.
4. Les salariés reçoivent un paquet filtré par le serveur ; la direction (Kevin + réglage `sante.v6.direction`) reçoit tout.
5. Les règles en attente (QK-01 à QK-10) sont des réglages : aucune n'est écrite en dur.
6. L'ancien écran (v0.5) reste, derrière le réglage `sante.v6.ouvert_pour` : mise en ligne en deux temps et retour arrière.

## 2. Fichiers
| Fichier | Rôle |
|---|---|
| `sante6/contrat.js` | constantes `S6.C`, outils purs `S6.outils` |
| `sante6/moteur.js` | `S6.moteur` : joue un arbre case par case (aucun appel serveur) |
| `sante6/horizon.js` | `S6.horizon` : animal à partir de la liste Horizon, réponses proposées (« Le robot dit… »), piste |
| `sante6/doses.js` | `S6.doses` : prescription (dose au poids, points, plan), dates de fin des délais |
| `sante6/controles.js` | `S6.controles` : règles de sécurité déclaratives, questions de sécurité |
| `sante6/paquet.js` | `S6.paquet` : chargement (IndexedDB), réglages QK appliqués, filtre par rôle, produit retiré → remplaçant |
| `sante6/demo.js` | `S6.DEMO_PAQUET` (généré depuis le paquet FAUX) |
| `modules/sante6.js` (+ css) | écrans : arbre, mesures, sécurité, carte, blocage, fiche de soin, à continuer ; `ARVORIK.sante6` |
| `modules/troupeau.js` (+ css) | écran « Santé du troupeau » (orange et rouge seulement) |
| `modules/sante_direction.js` (+ css) | « Santé · à régler » : cartes à compléter, saisies à corriger, règles en attente, relecture, registre |
| `apps-script/Sante6Noyau.gs` | **généré** par `outils/sante6_noyau_gs.js` : contrat + moteur + doses + contrôles + `paquet.preparer/filtrer`, à l'identique |
| `apps-script/Sante6.gs` | paquet, animal, trace, validation, administrations, registre, alertes |
| `apps-script/Sante6Troupeau.gs` | déclencheurs des fiches troupeau |
| `apps-script/Sante6Direction.gs` | partie direction, photos d'ordonnance |
| `outils/sante6_paquet.js` | construit et contrôle le paquet à partir des sources (hors dépôt) |

Le noyau (`contrat`, `moteur`, `horizon`, `doses`, `controles`, et les fonctions pures de `paquet`) est du **JS pur** : pas de DOM,
pas d'`import`, la date courante est toujours donnée en argument. Il tourne dans le navigateur, dans Node (tests) et dans Apps
Script (V8). Même code des deux côtés : le serveur refait le calcul avant d'enregistrer.

Le module reste `sante`. Quand la v6 est ouverte pour la personne, `modules/sante.js › rendre / tuile / alertes` passent la main à
`ARVORIK.sante6`. Les actions s'appellent `sante.v6_…` (droits du module `sante`, démo par `ARVORIK.modules.sante.demo`).

## 3. Le paquet (`format: "arvorik-sante6-1"`)
Un fichier JSON dans Drive ; son identifiant est la propriété de script `SANTE6_PAQUET_FICHIER`. Servi par `sante.v6_paquet {version}`
(`{inchange: true}` si le téléphone a déjà la version), gardé côté serveur dans `CacheService` par morceaux de 90 000 caractères, et
côté téléphone dans IndexedDB (`arvorik_sante6 › paquet`).
```
{ format, version, source, formule_appel, appel_direct: [..],
  arbres: {id: Arbre}, cartes: {code: Carte}, produits: {id: Produit}, regles: [Regle], declencheurs: [Declencheur],
  preremplissage: {idCase: Prerempli}, reglages: [ReglageQK], direction: {a_completer, annexe_e, questions, ordonnances, relecture} }
```
- **Arbre** `{id, type: "A"|"T", titre, pour, quand, encadre, depart, cases: {id: Case}}`.
- **Case** `{id, n, t, texte, sorties: [{r, vers}], cartes: [..], arbres: [..], cases_cibles: [..], appel: null|"formule"|"direct", urgent, photo, photos: [], mesures?: [..]}` ;
  `t` : `observation | question | action | urgence | protocole | renvoi | fin` ; `r: ""` = suite sans question ; `vers` = id de case, ou id d'arbre (→ sa case `depart`).
- **Carte** `{code, nom, appareil, statut: "complet"|"a_completer"|"appel_seul", ordonnance: {statut, date, texte}, qui: [..], qui_texte, lignes: [Ligne], consignes: [..], texte: {dose_et_consigne, rythme_duree, delai_lait, delai_viande, interdits}, controles: [{j, texte}], bandeaux: [..], page_pdf, photos: []}`.
- **Ligne** (une par produit et par condition) `{id, produit, produit_nom, choix: 1|2, condition: {texte, si: [Fait]}, categorie, voie, mode, ml_par_kg, ml_par_kg_max, dose_fixe, unite, max_par_point_ml, nb, nb_max, intervalle_h, duree_j, duree_j_max, rythme_texte, delai: {lait: Delai, viande: Delai, depart}, qui: [..], qui_texte, a_completer, verifie_pdf, texte_source, page_pdf, exemple: {poids_kg, dose}|null, variantes: [..]}` ;
  `mode` : `par_poids | fixe | par_quartier | par_onglon | texte` (`texte` = on montre `texte_source`, aucun chiffre calculé).
- **Delai** `{h, type, notice_h, minimum_h, ordonnance_h, texte, cite}` ; `type` : `notice | hors_notice | ordonnance | sans_objet | interdit | a_completer` ; `h` = délai retenu, en heures.
- **Produit** `{id, nom, statut: "garde"|"retire", classes: [..], remplace_par, remplace_texte, stock_restant_texte, famille, rang, conditionnement: {texte, unite, contenance, unite_contenance}, stock_minimum: {texte, quantite}, delai_lait_notice, delai_viande_notice, ordonnance: {statut, texte}, antibiotique, noms_horizon: [..], photos: []}`.
- **Prerempli** `{donnee, op, valeur?, oui, non?, dit}` : la réponse proposée quand une donnée connue répond à la case (seuil écrit dans la case seulement).
- **ReglageQK** `{id, cle, titre, en_vigueur, texte_en_vigueur, options: [{code, libelle, effets: [{cible: "ligne"|"carte"|"regle"|"case"|"produit", id, champs}]}]}`.
- **Filtre salarié** (serveur) : pas de bloc `direction`, pas de `bandeaux` ; ligne réservée → produit et « réservé à … » sans dose
  (sauf réglage `sante.v6.dose_reservee_visible`) ; ligne `verifie_pdf: false` → servie comme `a_completer`.

## 4. Animal, état, contexte
```
Animal  = {numero, nom, categorie: "vache"|"genisse"|"veau", sexe, age_j, lactation, jours_lactation, tarie, gestante, gestation_j,
           poids_kg, poids_source: "horizon"|"pese"|"estime"|null, au_robot, propylene_robot, lot, cellules, quartier_alerte, quartiers,
           alertes_robot: [..], mesures, normale, source}
Etat    = {couchee, sur_sternum, avale, deshydrate, faible, a_jeun, diarrhee_depuis_h, temperature_rectale, temperature_vaginale, bhb, choc, …}
EnCours = [{produit, classes: [..], quantite, unite, quand, soin, source: "appli"|"horizon"}]
Contexte = {animal, etat, en_cours, maintenant, utilisateur: {prenom, role, direction, forme: {injection, intramammaire, voie_orale}}, reglages, reponses_securite}
Fait    = {fait: "animal.gestation_j", op, valeur}     // op : = != < <= > >= vrai faux dans connu inconnu
```
Une valeur `null` = **inconnue** : une condition qui en dépend n'est ni vraie ni fausse, l'appli pose la question.
`S6.outils.fait(contexte, chemin)`, `S6.outils.condition(contexte, fait)`, `S6.outils.conditions(contexte, [faits])`.
La liste Horizon (`santeApi_`, action `jour`) passe par vache un bloc facultatif `v6` : `{poids_kg, poids_date, gestante, gestation_j,
tarie, lot, au_robot, propylene_robot, cellules, quartiers, activite, alertes_robot, mammites_lactation, derniere_mammite}`.

## 5. Moteur d'arbre – `S6.moteur`
```
demarrer(paquet, {arbre, animal, mode: "A"|"T", alerte?}) → Session
courant(paquet, session) → {arbre, case, propose: {r, dit}|null, peutRevenir, profondeur}
repondre(paquet, session, {r, src, v?}) → Session       choisir(paquet, session, cible) → Session       revenir(paquet, session) → Session
fin(paquet, session) → null | {type: "carte"|"fin"|"appel"|"renvoi_T", cartes: [..], case, appel, suite}
verifier(paquet) → [erreurs]
```
**Session** `{id, v, paquet, debut, maj, mode, animal: {numero, categorie}, pile: [arbres], case, etapes: [Etape], mesures: {}, cartes: [], statut: "en_cours"|"fini"|"abandonne"}`.
**Etape** (la trace « id de case → réponse ») `{case, r, src, v, t, annule?}` ; `src` : `salarie | horizon_confirme | horizon_corrige | mesure | auto`.
Un diagnostic individuel commence toujours par l'arbre d'entrée (`S6.C.ARBRE_ENTREE`). Rien n'est effacé de la trace : un retour arrière marque l'étape `annule`.
`S6.horizon.animal(ligneListe, extra?) → Animal` ; `S6.horizon.propose(paquet, idCase, contexte) → {r, dit}|null` ; `S6.horizon.piste(paquet, animal) → {arbre, titre, dit: [..]}|null`.

## 6. Doses et délais – `S6.doses`
```
prescrire(paquet, codeCarte, contexte, options?) → Prescription      // options : {choix, lignes, debut}
delais(prescription, administrations, maintenant) → {lait: Fin, viande: Fin}
planifier(lignePrescrite, debutISO) → [{n, prevu}]
quantiteStock(lignePrescrite, produit) → {quantite, unite, texte} | null
```
**Prescription** `{carte, paquet, animal, poids_kg, poids_source, calcule_le, complet, manque: [..], lignes: [LignePrescrite], consignes: [..], fin: {lait: Fin, viande: Fin}}`.
**LignePrescrite** `{ligne, produit, produit_nom, choix, voie, etat: "ok"|"texte"|"a_completer"|"reserve"|"hors_condition", dose_ml, dose_ml_max, dose_texte, unite, quantite, points: {n, ml_par_point, max_ml, texte}, administrations: [{n, prevu}], rythme_texte, nb, intervalle_h, qui, qui_texte, detail, texte_source, page_pdf}`.
**Fin** `{h, ligne, prevue, texte, type, cite}`.
Règles : dose = mL/kg × poids ; arrondi au 0,5 mL à partir de 5 mL, au 0,05 mL en dessous (le PDF écrit « 1,25 mL pour 50 kg » ; `S6.outils.arrondi`, réglage `sante.v6.arrondi_ml`), jamais au-dessus d'un plafond écrit (`dose_max_ml`) ;
points = `ceil(dose / max_par_point_ml)`, volumes égaux ; poids inconnu → `manque: ["poids"]`, aucune dose ; fin de délai = dernière
administration + `h`, arrondie à l'heure pleine suivante ; pour la carte, la fin la plus tardive ; `interdit` → « jamais » ;
`a_completer` → pas de date. Chaque `exemple` d'une ligne doit être retrouvé à l'identique (test).
Champs de ligne facultatifs (ajout du 20/12, lus par `S6.doses`, écrits par l'outil du paquet) : `dose_max_ml` (plafond écrit, ex. Baycox 24 mL ;
`dose_max` accepté en repli), `debut_h` (décalage du début de la ligne, ex. « J2 et J3 » = 24), `plan_h` (heures de chaque administration
depuis le début de la ligne quand le rythme n'est pas régulier, ex. `[0, 12, 24, 48, 72, 96]` pour 2 injections le 1er jour puis 1 par jour), `delai.lait.depart` /
`delai.viande.depart` = `"velage"` (tarissement : délai compté depuis le vêlage ; `options.velage` de `prescrire`).

## 7. Contrôles de sécurité – `S6.controles`
```
questions(paquet, prescription, contexte) → [{fait, question, type: "oui_non"|"nombre"|"choix", options?, regle, propose?}]
evaluer(paquet, prescription, contexte) → Verdict
Verdict = {ok, bloquants: [{regle, ligne, produit, message, texte_regle, appel, levee}], avertissements: [..], rappels: [..], ajuste: [{ligne, dose_ml, raison}], a_demander: [faits]}
```
**Regle** (donnée du paquet) `{id, texte, source, type, niveau, quand: {produits, classes, voies, cartes}, si: [Fait], demander: [{fait, question, type}], avec?: {classes, fenetre_h, meme_jour}, plafond?: {classe, max_ml_jour, si_robot_ml, reglage}, levee: null|"direction", message, appel, reglage}` ;
`type` : `interdit | association | plafond | reserve | ordonnance | fenetre | rappel | calcul` ; `niveau` : `bloquant | avertissement | rappel`.
L'évaluateur est générique : aucun nom de produit dans le code. `ok` est faux tant qu'il reste un bloquant non levé ou un fait à demander.
Un blocage affiche toujours : pourquoi (texte de la règle) et la consigne d'appel.

## 8. API
| Action | Qui | Entrée → sortie |
|---|---|---|
| `sante.v6_paquet` | v6 ouverte | `{version}` → `{paquet, version, role}` ou `{inchange: true, version}` |
| `sante.v6_animal` | v6 ouverte | `{numero, categorie?}` → `{trouve, animal, en_cours, soins, session?}` |
| `sante.v6_trace` (écriture) | v6 ouverte | `{session}` → `{enregistre}` |
| `sante.v6_valider` (écriture) | v6 ouverte | `FicheSoin` → `{enregistre, id, bloquants, ecarts, controles, fin}` |
| `sante.v6_administration` (écriture) | v6 ouverte | `{id, soin, ligne, n, fait_le, quantite, unite, quartiers?, saisi_horizon, marque, remarque?}` → `{enregistre, fin, reste, stock?}` |
| `sante.v6_arreter` (écriture) | direction, auteur | `{soin, raison}` → `{enregistre}` |
| `sante.v6_en_cours` | v6 ouverte | → `{a_faire, lait_jete, viande, recents}` |
| `sante.v6_registre` | direction | `{du, au, animal?}` → `{lignes}` |
| `sante.v6_alertes` | v6 ouverte | → `{alertes}` (forme des alertes du socle) |
| `troupeau.etat` | v6 ouverte | → `{calcule_le, passage, alertes: [AlerteT], fiches, sans_donnee?}` |
| `troupeau.suivi` (écriture) | v6 ouverte | `{alerte, fiche, session, fin}` → `{enregistre}` |
| `troupeau.alertes` | v6 ouverte | → `{alertes}` |
| `sante_direction.etat` | direction | → `{a_completer, annexe_e, reglages_qk, relecture, ordonnances}` (+ `questions`, `seuils_manquants`, `resume`, `ouverture_salaries_possible`) |
| `sante_direction.ordonnance` (écriture, file) | direction | `{id, carte?, question?, photo, remarque}` → `{enregistre, fichier}` |
| `sante_direction.corrige`, `.relu` (écritures) | direction / Kevin | `{ligne, corrige, remarque}` / `{carte, relu}` → `{enregistre}` |
| `sante_direction.choisir` (écriture) | Kevin | `{qk, code}` (écrit `sante.v6.qkNN` ; code vide = règle en vigueur) ou `{declencheur, orange?, rouge?, choix?}` (écrit `troupeau.seuils`) → `{enregistre}` |
| `pharmacie.v6_synchroniser` (écriture) | valideur | → `{ajoutes, modifies, retires}` |

**FicheSoin** `{id, diagnostic, animal, carte, paquet, prescription, verdict, reponses_securite, valide_le, valide_par, appel, hors_reseau, fuseau_min}`.
Le serveur recharge le paquet, refait `prescrire` et `evaluer` avec ses propres données (traitements en cours), compare, puis enregistre.
En ligne, un blocage trouvé par le serveur refuse la validation ; pour une validation venue de la file hors réseau, elle est enregistrée
et une alerte rouge part à la direction.
Fonctions entre fichiers serveur (toujours testées par `typeof … === "function"`) : `sante6Ouvert_(u)`, `sante6Direction_(u)`,
`sante6Paquet_()`, `sante6PaquetPour_(u)`, `sante6Animal_(numero)`, `sante6Soins_(jours)`, `sante6Administrations_(jours)`,
`sante6TroupeauVeille_()`, `pharmaSortieSoin_(u, {ref, produit_id, produit_nom, quantite, unite, date, animal, soin})`,
`pharmaV6Synchroniser_(produits)`, `sante6Installer()` (à lancer une fois dans l'éditeur).

## 9. Onglets (créés au premier usage)
| Onglet | Colonnes |
|---|---|
| `Sante6_traces` | Horodatage · Id diagnostic · Prénom · Animal · Catégorie · Mode · Statut · Arbres · Dernière case · Fin · Cartes · Nb étapes · Paquet · Étapes (JSON) · Mesures (JSON) |
| `Sante6_soins` | Id soin · Créé le · Prénom · Animal · Catégorie · Carte · Id diagnostic · Poids kg · Source du poids · Statut · Fin lait · Fin viande · Délais définitifs · Paquet · Hors réseau · Écarts serveur · Prescription (JSON) · Sécurité (JSON) · Administrations (JSON) |
| `Sante6_registre` | Horodatage · Date · Heure · Animal · Catégorie · Carte · Motif · Produit (id) · Médicament · Quantité · Unité · Voie · Quartier ou patte · Ordonnance · Fin lait · Fin viande · Fait par · Saisi dans Horizon · Animal marqué · Id soin · N° · Remarque |
| `Sante6_ordonnances` | Id · Horodatage · Prénom · Carte · Question · Fichier (id) · Remarque · Statut |
| `Sante6_troupeau` | Horodatage · Jour · Passage · Id alerte · Déclencheur · Fiche · Niveau · Valeur · Détail · Suivi par · Suivi le · Id diagnostic |
| `Sante6_corrections` | Ligne · Corrigé · Par · Le · Remarque |

Le registre reçoit **une ligne par administration faite** (ajouts seulement). Un soin v6 est aussi écrit dans `Sante_soins` (v0.5) :
« À revoir », les contrôles Mieux / Pareil / Pire, la vérification du lendemain dans l'export Horizon et l'efficacité continuent de marcher.
Chaque administration notée sort la quantité du stock (`pharmaSortieSoin_`, référence `soin:<id>:<ligne>:<n>`) ; la ligne correspondante de
l'export Horizon n'est pas comptée une 2e fois ; sous le stock minimum, une alerte part (réglage `sante.v6.alerte_stock_pour`).

## 10. Déclencheurs des fiches troupeau
**Declencheur** `{id, fiche, titre, mesure, fenetre_j, op, orange, rouge, passages: [..], texte_source, page_pdf, etat: "actif"|"sans_seuil"|"sans_donnee"|"manuel"}`.
**AlerteT** `{id, declencheur, fiche, niveau, titre, detail, valeur, depuis, suivi}`.
Une mesure = une fonction du registre `S6T_MESURES[cle](donnees) → {valeur, n, detail} | null` (`null` = donnée absente : pas d'alerte).
Un déclencheur sans seuil écrit ne s'allume jamais tout seul : il devient une question à Kevin (réglage `troupeau.seuils`).
`sante6TroupeauVeille_()` est appelée par le relevé de 10 min de `Rapports.gs` et ne recalcule que si les données ont changé.
L'écran ne montre que l'orange et le rouge, avec la fiche à suivre.

## 11. Réglages
| Clé | Défaut | Sens |
|---|---|---|
| `sante.v6.ouvert_pour` | Kevin ; Xavier | prénoms, `tous`, ou `non` (retour à l'écran v0.5 pour tout le monde) |
| `sante.v6.direction` | Xavier | voient tout et font les gestes réservés, en plus de Kevin |
| `sante.v6.formes` | vide | JSON `{geste: [prénoms]}` pour `injection`, `intramammaire`, `voie_orale` |
| `sante.v6.dose_reservee_visible` | non | dose des gestes réservés montrée aux salariés |
| `sante.v6.arrondi_ml` | 0,5 | pas d'arrondi des doses de 5 mL et plus |
| `sante.v6.poids_age_max_j` | 60 | âge maximal d'un poids Horizon |
| `sante.v6.poids_defaut` | vide | poids proposés à l'écran « poids estimé » (JSON) |
| `sante.v6.propylene_max_ml` | vide (= paquet) | plafond de la règle de type `plafond` |
| `sante.v6.qk01` … `sante.v6.qk10` | vide (= règle en vigueur) | option choisie pour chaque règle en attente |
| `sante.v6.alerte_stock_pour` | Xavier | destinataires de l'alerte sous le stock minimum (décision de Kevin du 20/12 : Xavier seulement) |
| `sante.v6.reprise_h` | 24 | durée de vie d'un diagnostic interrompu |
| `sante.v6.prerempli` | sauter | `sauter` (décision de Kevin du 20/12 : donnée du robot de moins de 24 h → case sautée et notée dans la trace), `confirmer` (une touche) ou `calendrier` |
| `sante.v6.mastigram_pour` | Xavier | prénoms qui font le test Mastigram+ (`tous`, `non`) ; les autres ont la question « test possible ? » répondue d'office « Non » (arbre sans test). Décision de Kevin du 20/12 (QK-09) ; Kevin n'est pas ajouté d'office |
| `sante.v6.securite_robot` | confirmer | questions de sécurité (`S6.controles`) : `confirmer` = une donnée du robot peut **bloquer** seule, jamais **débloquer** seule (réponse proposée, une touche) ; `sauter` = la donnée du robot compte dans les deux sens. Réponse de Kevin du 20/12 : inséminée = gestante possible, donc `confirmer`. |
| `troupeau.passages` | 05:00 ; 13:00 ; 17:00 | heures des passages |
| `troupeau.seuils` | vide | seuils cochés par Kevin pour les déclencheurs sans seuil écrit (JSON) |

Propriétés de script : `SANTE6_PAQUET_FICHIER` (obligatoire), `SANTE6_ORDONNANCES_DOSSIER`.
Rappel : les réglages sont envoyés à tous les téléphones ; aucune donnée réservée à la direction ne va dans un réglage.

## 12. Téléphone : stockage, hors réseau, démo
- IndexedDB `arvorik_sante6 › paquet` : `{prenom, version, role, recu, paquet}` ; localStorage `arvorik_s6_session_<numero>` (reprise) et
  `arvorik_s6_soins` (soins pas encore confirmés par le serveur). Tout est effacé à la déconnexion.
- Sans réseau : arbre, carte, contrôles et validation marchent (la validation attend dans la file du socle). Sans paquet reçu une
  première fois : écran « il faut du réseau une première fois » + la consigne d'appel.
- Paramètres d'ouverture : `ctx.aller('sante', {diag6: {numero, cat, source, signaleId?}})`, `{fiche, alerte?}`, `{carte, numero}`, `{soin6}`.
- Démo : `S6.DEMO_PAQUET` (inventé) ; les actions `v6_*` sont ajoutées à `ARVORIK.modules.sante.demo`.

## 13. Tests
- Santé 1 (25/12/2026) : `node tests/sante1_v6_*_test.js`, `node tests/sante1_alertes_troupeau_test.js`, `python3 tests/sante1_v6_playwright.py`,
  `python3 tests/sante1_bout_en_bout_playwright.py` (salarié : aucun chemin ne montre l'ancienne base).
- `node tests/sante6_moteur_test.js`, `sante6_doses_test.js`, `sante6_controles_test.js`, `sante6_paquet_test.js`, `sante6_gs_test.js`,
  `sante6_troupeau_gs_test.js`, `sante6_direction_test.js`, `pharmacie6_gs_test.js`, `sante6_noms_test.js`, `sante6_cas_test.js`.
- `python3 tests/sante6_playwright.py [captures]`, `python3 tests/sante6_troupeau_playwright.py [captures]` (390 × 844, démo).
- Les tests sur les vraies données lisent `ARVORIK_V6_DIR` (dossier hors dépôt) et se sautent s'il manque. Le dépôt ne contient que des
  données inventées marquées « FAUX » ou « démo ».

## 14. Déployer
1. Construire le paquet (`node outils/sante6_paquet.js --sources … --donnees … --sortie …`), le déposer dans Drive, poser `SANTE6_PAQUET_FICHIER`.
2. Apps Script : ajouter `Sante6Noyau`, `Sante6`, `Sante6Troupeau`, `Sante6Direction` ; remplacer les fichiers modifiés ; lancer une fois
   `sante6Installer()` ; Déployer › Gérer les déploiements › **Nouvelle version**.
3. Appli : `version` de `config.js` et `VERSION` de `sw.js` à 0.6.0, publier.
4. Temps 1 : `sante.v6.ouvert_pour` = Kevin ; Xavier. Temps 2, après l'accord écrit de Kevin : `tous`. Retour arrière : `non`.

## 15. Ajouts du 20/12 (demandes des lots, décisions de Kevin) – ils complètent les § 3 à 11

**Décisions de Kevin (DECISIONS_KEVIN.md) qui touchent le contrat**
- G1 : `sante.v6.prerempli = sauter`. Une case dont le robot connaît la réponse (donnée de moins de 24 h) est sautée et tracée
  `src: "robot"` (`S6.C.SRC.ROBOT`) avec `v`, `dit`, `donnee_le`, `origine`. Jamais pour l'urgence (A-0 case 2), « plusieurs
  animaux ? », les températures (pré-remplissage `usage: "jamais"`), ni dans le sens qui débloque (`robot_seul: ["Oui"]`).
- Sécurité : `sante.v6.securite_robot = confirmer`. **Inséminée = gestante possible** : `S6.horizon.animal` rend alors
  `gestante: true`, `gestation_confirmee: false`, `gestation_j` = jours depuis l'insémination ; les interdits de gestation
  jouent. `gestante: false` venu du robot n'est jamais pris seul par une règle de sécurité.
- G3 : « qui » = colonne du PDF corrigée par Kevin (`qui_pdf` garde le PDF, `qui_source`, `decision_kevin`). **Aucune injection en
  veine par un salarié** : ligne à plusieurs voies → `voies: ["IV","IM","SC"]`, `voies_salarie: ["IM","SC"]` ; voie IV seule →
  réservée. Exception écrite par Kevin pour une 1re injection urgente : en veine par Kevin ou Xavier ; **s'ils sont absents, le salarié
  la fait en IM** (ligne du paquet, pas du code). La sonde reste à Kevin ou Xavier.
- G4 : `sante.v6.alerte_stock_pour = Xavier`.

**§ 3 Paquet – forme compacte.** Le fichier servi omet les valeurs par défaut des cases et des lignes (`cartes: []`,
`arbres: []`, `cases_cibles: []`, `appel: null`, `urgent: false`, `photo: false`, `photos: []`, champs de dose `null`…).
`S6.paquet.preparer(paquet, reglages)` (ou `S6.paquet.completer`) remet la forme entière : **tout code lit un paquet préparé**,
jamais le fichier brut. `filtrer` rend la forme compacte (prête à envoyer). `regles` = S-01 à S-12, leurs morceaux (`S-05b`,
champ `groupe` : l'écran affiche « S-05 »), les interdits des fiches (`I-P0xx`, `C-…`) et `K-IV`.
Champs ajoutés — **Ligne** : `pages_pdf: [..]`, `source_dose` (`"fiche produit"`, `"décision de Kevin du 20/12"`), `arrondi: "bas"`
(produit à marge étroite), `voies`, `voies_salarie`, `voie_texte`, `qui_pdf`, `qui_source`, `qui_pourquoi`, `kevin_seul`, `masquee`, `debut_h`,
`plan_h`, `dose_max_ml`, `delai.<sens>.depart: "velage"`, `delai.<sens>.non_autorise` (cascade : 168 h de lait, 672 h de viande).
**Carte** : `qui_pdf`, `decision_kevin`. **Option QK** : `effet` (`en_vigueur | calcule | a_venir`), `lettre`.
**Relecture** (direction) : `dose_fiche_produit`. **Prerempli** (forme étendue) : `si`, `si_non`, `cas`, `tous` / `un` / `accord`,
`confirmer`, `robot_seul`, `usage: "jamais" | "piste"`, `origine`, `genre`, `seuil_ecrit`, `definition`.
**Case** : une sortie peut avoir `n: null` (sortie S sans numéro affiché) ; `mesures` peut contenir `bhb`.

**§ 4 Animal** : en plus `donnees_le` (heure de la donnée du robot = `genere` de la liste santé), `gestation_confirmee`,
`mammites_lactation`, `rumination_baisse_pct`. Faits `etat.` ajoutés par les règles : `debout_avale`, `infection`,
`vaccin_aujourdhui`, `diuretique_aujourdhui`, `propylene_aujourdhui_ml`, `vele_moins_2_mois`, `vendu_63j`,
`donne_aujourdhui.<P-xxx>`. `etat.debout_avale`, `sur_sternum`, `avale` ne sont **jamais** pré-remplis : toujours demandés.

**§ 5 Moteur** – `courant(paquet, session, contexte?)` rend en plus `options` (`genre`: reponse, suite, renvoi, fiche_T, reprise ;
`action`: repondre, choisir, ouvrir ; `titre`), `fin`, `indice` (« Le robot dit… », sans répondre), `rang {n, sur}`, `mesures`,
`derniere`. **Session** : `depart`, `reprises`, `fiches_T`, `prerempli`, `donnees`, `donnees_le`, `mesures_le`, `dernieres`, `alerte`.
**Etape** : `src` peut valoir `robot` ; en plus `vers`, `cible`, `ouvre`, `reprises`, `cartes`, `vus`, `mesures`,
`mesures_manquantes`, `dit`, `donnee_le`, `origine`. **fin** : `arbres`, `feuilles`. Fonctions en plus : `recalculer`, `robot(session)`
(ce que le robot a répondu). Une case à plusieurs suites montre la carte (ou la fiche T) **et** « Continuer » (`fin().suite`).
« Puis : T-11a » reprend la fiche déjà ouverte là où elle s'était arrêtée. L'écran exige les deux températures (le moteur note
seulement `mesures_manquantes`).

**§ 6 Doses** – arrondi : 0,5 mL à partir de 5 mL, **0,05 mL en dessous** ; `arrondi: "bas"` arrondit vers le bas. Sans maximum
par point écrit : `points.n = null` (pas de « 1 point » inventé). Fourchette (`ml_par_kg` + `ml_par_kg_max`) : « de … à … mL »,
`quantite: null` (notée au geste). **LignePrescrite** en plus : `voies`, `voies_permises`, `voie_texte`, `condition`, `raison`,
`attend`, `reserve`, `plan_inconnu`, `delai`, `points_max`. **Prescription** en plus : `options` (rejouées par le serveur),
`avertissements` (`lignes_a_choisir`, `lignes_meme_produit`, `plafond`, `reglage`), `anomalies`, `erreur`, `nom`, `statut_carte`,
`debut`, `velage`, `formule_appel`. **Fin** en plus : `definitive`, `au_moins` (date connue quand un produit reste à compléter :
`prevue` est alors `null` ; les listes « lait jeté » lisent `prevue || au_moins`), `non_datees`, `lignes_a_completer` ; `h: 0` →
« aucun délai ». Notice 0 → au moins 1 j **seulement au-delà de la notice** (S-03).

**§ 7 Contrôles** – **Regle**, champs facultatifs : `groupe`, `si_levee`, `message_direction`, `message_refus`,
`message_alternative`, `message_sans_chiffre`, `avertir_direction`, `reponse_obligatoire`, `sauf`, `statuts_ok`,
`avec.produits / faits / faits_quand`, `plafond.fait_robot / fait_au_robot / fait_deja`, `demander[].confirmer`, `texte_source`,
`page`, `page_source`. **Verdict** : bloquant avec `regle` (affichée), `regle_id`, `produit_nom`, `appel_texte` (formule exacte) ;
`avertissements[].levee`. Contrôles de base sans donnée : `PRODUIT` (inconnu ou retiré, remplaçant dit), `A_COMPLETER`, `QUI`,
`CARTE`, `PRESCRIPTION`. La ligne prescrite peut porter `voie_choisie` (IV choisie par un salarié → bloqué). La direction ne lève
que `levee: "direction"` ; un interdit reste bloqué pour tous.

**§ 8 API** – `sante.v6_paquet` répond `paquet_version` (l'API écrase `version` par la sienne) : le téléphone compare
`paquet_version`. Un **refus** du serveur (soin bloqué, IV par un salarié…) = réponse `ok: false` + `erreur` (+ `donnees:
{bloquants, ecarts}` quand `Api.gs` les passe) : l'écran l'affiche comme un blocage, ce n'est pas une panne.
`sante.v6_administration` accepte `voie` (facultatif, écrite au registre). `FicheSoin.options` (facultatif) = options de
`prescrire`. `AdminPrevue` : en plus `carte_nom`, `quantite`, `unite`, `quartiers`, `voies` ; « lait jeté » : `fin_texte`.
`sante.v6_trace` répond `{enregistre, robot: n}`. Écritures : `_cree` et `_envoi` (facultatifs) datent la création et l'envoi.
`troupeau.suivi` accepte l'id ou la Session, et `fin` en texte ou `{type}`.

**§ 10 Déclencheurs** – ids avec un **D majuscule**, comme les données : `T-7.1/D1`. Le « rouge 5 sur 7 j » du paquet FAUX est
une **forme d'exemple**, pas une donnée : « 5 cas en 7 jours » n'est pas un seuil du PDF (T-7.1/D2 est `sans_seuil` tant que Kevin
n'a pas répondu). Un déclencheur qui a un seuil écrit reste `actif` (`op_orange`, `op_rouge`, `origine_seuil`).
`troupeau.seuils` (réglage, JSON) : `{"<id>": {"orange"?: n, "rouge"?: n, "jours"?: n, "choix"?: "<code>"}}` ; une entrée sans
`orange` ni `rouge` = pas de seuil. `jours` = « en combien de jours » pour les déclencheurs qui comptent des cas.
Le cache de la liste santé garde la clé `sante_v03` avec `format: "v06"` (une réponse ancienne n'est pas reprise) ; passer à
`sante_v06` demande de changer `Api.gs` et `tests/sante_gs_test.js` ensemble.

**Décisions de Kevin du 20/12 après-midi (noyau)** – **Ligne** `poids_notice_min_kg` (dose fixe pour toute vache, mode `fixe`) : la
dose ne change pas ; poids connu **sous** ce poids → délais hors notice (1,5 × la notice, notice 0 → 1 j), sans alerte (`LignePrescrite.hors_notice_poids`,
`Delai.hors_notice_poids`) ; poids inconnu → la notice. Piqûres : `points.texte` = « 4 piqûres de 5 mL ». **Prerempli** `usage: "regle"`
`{reglage, non, dit}` : réponse d'office selon la personne (`S6.horizon.regle`, `S6.C.pour`), `demarrer(…, {utilisateur, reglages})`, Session
`personne`, `regles`, Etape `src: "regle"` (`S6.C.SRC.REGLE`) + `reglage`, `courant().regle` (seule cette réponse est permise) ; seuil choisi par Kevin :
`seuil_kevin` + `source`. **Animal** `rumination_pct_normale`, `ingestion_pct_normale` (24 h en % de la normale J-14 à J-7). **Règles** `S-04b`
(aimant : même règle que le bolus), champ `decision_kevin` ; S-05 compté sur `fenetre_h: 24` glissantes (sans `meme_jour`).

**Écran v0.5 gardé** – `modules/sante.js` expose `alertesV05(ctx)` et `rendreV05(el, ctx)` : `modules/sante6.js` les appelle quand
la v6 est fermée pour la personne (même écran qu'en v0.5.12). À la déconnexion, `app.js` appelle `ARVORIK.sante6.paquet.effacer()`.

**Écrans (`modules/sante6.js`)** – mode démo : la v6 reste fermée tant que le réglage `sante.v6.ouvert_pour` n'est pas posé dans la
démo, ou sans `&v6=1` (= Kevin ; Xavier), `&v6=tous` ou `&v6=<prénom>` dans l'adresse (les écrans v0.5 de la démo restent tels quels).
`ARVORIK.sante6.ecran` : outils d'écran partagés avec `integres.js` (« Bovins à consulter »). Les réglages `sante.v6.*` sont ajoutés
à ceux du module `sante` (Administration › Réglages). « Arrêter ce traitement » (direction) : écran de l'appli, raisons proposées
dans `RAISONS_ARRET` (à valider par Kevin) + « Autre » en texte ou dictée. Une case à deux suites montre un bouton principal
« Continuer le diagnostic de <n°> » et, en dessous, le renvoi de groupe avec son titre (jamais deux boutons au même texte).
Carte ouverte sans animal (`{carte}` seul, relecture de Kevin) : la catégorie est celle des lignes de la carte quand elle est unique.
Tests à l'écran avec le paquet réel : `tests/sante6_cas_playwright.py` (les 10 cas de la mission, `ARVORIK_V6_DIR`).

**Décisions de Kevin du 20/12 après-midi (relecture des doses, QK, seuils)** – toutes sont des DONNÉES du paquet (fichiers hors dépôt
`corrections_paquet_*.json`, `declencheurs_T.json`), jamais du code. Champs et réglages ajoutés :
- **Ligne** : `poids_notice_min_kg` (dose fixe pour toute vache : sous ce poids connu, la dose dépasse la notice et `S6.doses`
  applique de lui-même les délais hors notice, sans question ; la prescription le note dans `hors_notice_poids`) ; `dose_texte`
  (mode `texte` : ce texte est montré à la place du texte du PDF, qui reste dans `texte_source`) ; `source_dose` vaut aussi
  « décision de Kevin du 20/12 » ; `nb_max`, `duree_j_max` (2e administration possible).
- **Condition d'une ligne** : fait `reglage_pour.<clé d'un réglage de prénoms>` (`S6.outils.fait` → `S6.C.pour`) : vrai si la personne
  est dans la liste du réglage, faux sinon, inconnu sans prénom. Ex. les lignes d'une carte qui demandent un test réservé.
- **Case** : `cartes` peut être porté par une case `action` qui cite une carte par son code (le moteur la montre sur la case, avec
  « Continuer ») ; correction du paquet `{case, champs: {cartes}, preuve}`.
- **Prerempli** : `usage: "regle"` + `reglage` + `non` + `dit` : réponse d'office selon la PERSONNE (`S6.horizon.regle`) ; l'étape de
  trace porte `src: "regle"` (`S6.C.SRC.REGLE`). `seuil_kevin` + `source` : seuil choisi par Kevin pour une case sans seuil écrit.
- **Animal** : `rumination_pct_normale`, `ingestion_pct_normale` (pour cent de la normale, médiane J-14 à J-7).
- **Regle** : `decision_kevin` ; `S-04b` (même groupe que S-04) ; les associations d'anti-inflammatoires comptent sur 24 h glissantes.
- **ReglageQK** : `decide: {le, source, texte}` (règle tranchée par Kevin : montrée « décidé », plus comptée « à choisir » par
  `sante_direction.etat`) ; **Bandeau** : `texte_avant` ; **Declencheur** : `decision_kevin`, `origine_seuil`, `fenetre_j`
  (« en combien de jours »), `op_orange`, `op_rouge` ; état `manuel` = jamais d'alerte automatique.
- **Réglage** `sante.v6.mastigram_pour` (défaut `Xavier`) : qui fait le test de lait ; les autres suivent l'arbre sans test.
- **Mesures du troupeau** ajoutées : `uree_tank` (écart sur `fenetre_j` jours, lue dans les KPI jours), `troubles_en_serie` (nombre de
  fiches T différentes en alerte sur `fenetre_j` jours, d'après l'onglet `Sante6_troupeau`), `eau_compteur` (manuel).
- **Tests** : l'oracle des 10 cas garde le PDF ; `outils/sante6_oracle.js` applique la surcouche hors dépôt
  `cas_decisions_kevin_*.json` (chaque changement cite la décision et la valeur du PDF remplacée, vérifiée) ; tout le reste reste
  comparé au PDF.

## 16. v0.6.1 – lot b : cartes « attention santé » courtes, trois boutons, vache qui s'aggrave
Demande de Kevin du 20/12 (« Note globale partie 3 » § 4 b et c, décisions de 17 h). Fichier serveur : `apps-script/SanteAttention.gs`.
Écran : `integres.js` (« Bovins à consulter »). Tests : `node tests/attention_gs_test.js`, `python3 tests/attention_playwright.py`.

**Bloc `attention`** (une vache de la liste santé, calculé par `santeAttentionCalculer_(out, L)` dans `santeApi_`, gardé en cache avec la liste) :
`{v, calcule_le, ligne, maladie, quartier: "AVG"|…|null, quartier_txt, gravite: "grave"|"legere"|null, grave_si: [..], cause: null|{type:
"retard_robot"|"fraiche", heures|jours, texte}, fraiche: null|{jours, ingestion_pct, bhb, retard_h}, retard_h, raison}`.
- `ligne` : « Suspicion mammite · arrière gauche · grave » ; retard au robot (≥ 12 h, hors fraîche) : « Chute de lait due au retard au robot
  (19 h). La ramener. » ; fraîche (≤ 14 j) : « Fraîche vêlée (6 j) · ingestion à 64 % des fraîches saines · BHB à faire (J4 à J8) ».
- Grave : lait des 24 h ≤ 50 % de la normale, T° du lait ≥ normale + 1 °C, rumination ≤ 65 % de la normale (« effondrée » : seuil de l'arbre de tri tiré de l'historique Horizon, Kevin 20/12 à 21 h), signalée
  couchée ou abattue, note classée grave. Pas de gravité pour une fraîche (pas de normale) ni pour un retard au robot (chute expliquée).
- Quartier : plus forte hausse sur `v6.quartiers.XX.conductivite_normale` si le PC l'écrit ; sinon le plus haut des quatre ; sinon le seul en
  alerte ; sinon celui écrit dans l'alerte (« Conductivité AvG »).

**Par personne** : `jourApi_` passe la liste par `santeAttentionPour_(liste, u)` (la liste en cache n'est jamais modifiée). En plus dans
`attention` : `etat: "liste"|"vue"|"aggrave"|"grave_note"|"sortie"|"en_attente"`, `aggrave: {raisons, depuis: {quand, prenom}}`,
`temperatures_obligatoires`, `diagnostic_obligatoire`, `note_possible`, `derniere_note`, `temperatures`, `notes` (trace complète : Kevin et
`sante.v6.direction` seulement). Les vaches `vue` et `sortie` passent dans `sante.attention_vues: [{numero, etat, derniere, notes}]` (+
`hors_liste` pour la direction : notes des 3 derniers jours d'une vache qui n'est plus dans la liste).
« S'aggrave » (liste plus récente que celle de la note, comparée à l'instantané pris à la note) : lait < 70 % de la normale ou −20 % depuis
la note ; rumination < 50 % ; T° du lait ≥ 39,5 °C ; conductivité d'un quartier en hausse ; nouvelle alerte du robot ; pas venue au robot
depuis ≥ 12 h. Une fraîche n'est pas comparée à sa normale.

**Notes** (contrat avec le lot e, `assistant.note`) : après chaque réponse de l'action (`out.note_id`), `Api.gs` appelle
`santeAttentionNote_(u, p, reponse)` → une ligne dans l'onglet `Sante_attention` (Horodatage · Fait le (téléphone) · Animal · Prénom · Motif · Source · Texte dicté · Texte propre ·
Catégorie · Statut · Id note · Date de départ · Actions · Message · Liste du · Instantané (JSON)). Une note relue plus tard (passage du matin, lot e)
doit être rappelée par le lot e avec le même `note_id` : la dernière ligne donne statut, catégorie, réécriture ; la première garde heure,
salarié, texte dicté et instantané (un 2e appel pour la même réponse ne double rien).

**Champ `assistant` du lot e** (`vache.assistant = {reformee, depart, alertes_coupees, diagnostic_obligatoire, depuis, note}`, posé par
`santeApi_` → `assistantEtatListe_`) : il fait foi quand il est là. `alertes_coupees` → la vache sort de la liste (« sortie ») ;
alertes plus coupées (réforme annulée) → elle revient ; réformée qui s'aggrave (mêmes règles) → elle revient, températures d'abord ; `diagnostic_obligatoire` (note grave, même `en_attente`) →
températures d'abord tant qu'aucune n'est notée après `depuis`, puis diagnostic obligatoire jusqu'au diagnostic fini. Le téléphone
l'applique aussi seul si le bloc `attention` n'a pas d'`etat`. Les messages de 13 h (`santeRevoirPrevenir_`, Sante.gs) sautent les
vaches `assistant.alertes_coupees`. Réponse `doublon: true` : « Cette note est déjà partie. » ; `delai_viande.fin` = date, « jamais »
(viande interdite) ou « à compléter » (pas de date inventée).

**Action** `vaches_voir.temperatures` (écriture, file) : `{animal, temperature_rectale, temperature_vaginale, raison: "aggrave"|"grave"}` →
`{enregistre}` ; les deux obligatoires, 35 à 43 °C ; termine la « vue avec une note ». Le téléphone ouvre ensuite le diagnostic complet avec
les températures pré-remplies (`diag6.temperatures` → `D.temps0` dans `modules/sante6.js` ; v0.5 : `diag.reponses` {T_RECT, T_VAG}).

**Alerte** : `santeAttentionPrevenir_(etat)` (relevé de 10 min, `Rapports.gs`) : « URGENT : vache qui se dégrade. … » aux salariés, une fois par liste.

**Réglages** (Administration › Réglages, module `vaches_voir` ; mêmes clés et défauts au serveur `ATTENTION_REGLAGES` et au téléphone
`REGLAGES_ATTENTION`) : `sante.attention.grave_lait_pct` (50), `grave_temp_lait_c` (1), `grave_rumination_pct` (65), `retard_robot_h` (12),
`fraiche_j` (14), `fraiche_bhb` (« 4-8 ; 14-21 »), `aggrave_lait_pct` (70), `aggrave_lait_baisse_pct` (20), `aggrave_rumination_pct` (50),
`aggrave_temp_lait_c` (39,5), `aggrave_robot_h` (12), `aggrave_conductivite_pct` (10 : +10 % sur un quartier depuis la note ;
v0.6.1, Kevin le 20/12 à 21 h 40). Une vache déjà sous `aggrave_lait_pct` au moment de la note ne revient que si son lait
baisse encore (`aggrave_lait_baisse_pct` depuis la note) ou si une autre règle se déclenche.

**Ce que le PC des robots peut écrire en plus** (bloc `v6` de `liste_vaches.json`, tous facultatifs) : `heures_sans_robot` (ou
`derniere_traite` « AAAA-MM-JJTHH:mm ») ; `quartiers.XX.conductivite_normale` (médiane J-14 à J-7) ; `ingestion_pct_fraiches` (ingestion
des 24 h en % de la médiane des fraîches saines au même stade). Sans eux : retard lu dans « Pas venue au robot depuis 19 h », quartier le
plus haut, « règles des fraîches » sans chiffre.

## 17. Santé 1 « l'appli ne trompe plus » (25/12/2026)
- **SD-1, veine** : jamais proposée à un salarié, quel que soit le paquet : écran, calcul, filtre du paquet, validation et « C'est fait »
  au serveur. Sans autre voie permise : « En veine : pas par un salarié. » et la consigne d'appel.
  - 26/12 : une seule règle, `S6.C.estVeine` (« I.V. », « i.v. lente », « IVL », « intra-veineuse », « jugulaire », « perfusion »…). Un salarié n'a que
    des voies **connues** (`S6.C.codeVoie`) ; voie inconnue, ou texte qui dit la veine alors que le code ne la dit pas : « Voie pas claire sur la
    carte : appelle Xavier ou Kevin. ». `voie: autre` sans texte = aucune voie écrite : la ligne reste ouverte, sans voie affichée.
- **SD-2, carte incomplète** : ni dose, ni rythme, ni délai, dans le paquet du salarié comme à l'écran : « Carte incomplète : pas de dose.
  Appelle… ». Les lignes complètes de la même carte restent. Kevin et Xavier lisent « Appelle le vétérinaire. ».
  - Règle forte (`P.chiffree`) : toute phrase libre avec un nombre (même en lettres), une unité, un rythme, une durée, un délai ou une piqûre
    est retirée ; la carte le dit (« Des consignes de cette carte ne sont pas montrées… »). D'un interdit, le début sans chiffre reste.
    L'ancienne base suit la même règle (bloc `MASQUE`) : `tests/sante1_regle_forte_test.js` joue les mêmes phrases sur les deux filtres.
  - Jamais « aucun délai » sur une carte incomplète : « Délai : carte incomplète, demande à Xavier. ».
  - Réponses du serveur à un salarié (« Je valide », refus, « Fait », arrêt, « À continuer aujourd'hui », soins d'un animal) : rien d'une ligne
    incomplète ou réservée, sauf la DATE de fin du lait et de la viande (il doit savoir quel lait jeter).
  - **26/12, après le 2e contrôle** (remplace ce qui précède pour un SALARIÉ ; Kevin et Xavier : rien ne change). Test : `tests/sante1_v6_b1b2_test.js`.
    - Le **statut de la carte** compte autant que les lignes : ni « complet » ni « appel_seul » = toutes ses lignes sont incomplètes
      (`S6.C.ligneIncomplete`, même règle dans le filtre, le calcul et le serveur). « Sans objet » n'est plus servi non plus (= aucun délai).
    - Carte incomplète : **aucune phrase libre** (`S6.paquet.phrases`). Exception : s'il reste une ligne complète à faire, ses interdictions
      (« interdit… », « jamais… », « ne pas… »), coupées à « ( » ou « : ». Ligne incomplète : ni condition écrite (`condition.si` reste), ni voie.
    - Les effets d'une règle en attente (QK) sur une ligne masquée ou une carte incomplète ne partent plus au téléphone.
    - Serveur : une ligne incomplète envoyée ouverte par un vieux téléphone est refusée (hors réseau : gardée, avec alerte).
  - **26/12, après le 3e contrôle** : complet = **écrit et vérifiable** ; tout le reste est incomplet (test : `tests/sante1_v6_e1e6_test.js`).
    - Statut de carte absent, nul ou vide = carte incomplète.
    - `S6.C.trous(ligne)` : produit, dose, voie ou délai vide, absent, illisible ou « à compléter » = ligne incomplète pour un salarié, même pas marquée.
      « À compléter » dans le texte de la carte : levé seulement si une décision de Kevin est écrite sur la ligne (`decision_kevin`).
    - Voies, **liste fermée de ce qui est permis** : à côté d'un code (« IM »), le texte de la voie ne peut que redire une voie du code. Autre voie
      ou mot inconnu (« 1V », « E.V. », « dans le sang ») : ligne fermée, « appelle Xavier ou Kevin ».
    - **Exception écrite (direction, 26/12)** : une phrase qui INTERDIT ou RÉSERVE la veine (« jamais en veine », « en veine : Kevin ou Xavier », « le
      vétérinaire seulement ») n'est pas une proposition : elle reste affichée au salarié (ex. : carte M-02A). `S6.C.proposeVeine` fait la différence.
  - `S6.paquet.FILTRE` entre dans la version servie : **à augmenter à chaque changement du filtre**, les téléphones redemandent le paquet.
- **SD-14, « Fait » touché deux fois** : `S6.doses.tropTot`, même règle au téléphone et au serveur : une prise d'un autre jour, ou un
  2e toucher moins de 2 minutes après la prise d'avant, n'est pas noté (« Trop tôt : … »). Une prise oubliée se rattrape.
- **SD-8, alertes de troupeau** (`Sante6Troupeau.gs`) : **on ne répète pas la même alerte sur les mêmes faits ; tout fait nouveau parle, même en
  pause** (chiffres des robots pas renouvelés). Fait nouveau : un animal de plus ou différent, une fiche de plus, un taux ou un total qui monte.
  Rouge = ligne et URGENT ; orange = ligne. Une rouge éteinte est oubliée : si elle revient, elle reparle. Rien de nouveau : rappel URGENT au
  3e jour de données nouvelles ; en pause, une ligne orange par jour pour Kevin, à partir de midi. L'écran dit « mêmes chiffres que le JJ/MM ».
  **Un seul message URGENT par relevé** (Kevin, 26/12) : il cite chaque alerte à dire, les vaches nouvelles d'abord (`s6tTextesUrgent_`, 490 signes au
  plus). S'il manque de place : « +4 autres » sur les vaches déjà dites, puis sur les nouvelles ; un 2e message seulement si les titres ne tiennent pas.
  Réglages en tête du fichier : `S6T_URGENT_RAPPEL_JOURS`, `S6T_PAUSE_LIGNE_DES`. Mémoire : propriété `S6T_ROUGES`.
- **Anciens écrans ouverts depuis la v6** (« Contrôles à revoir », « Photos ») : `params.v05` = 1, ou `'serveur'` si la v6 n'est pas encore
  sur le serveur. Dans le premier cas, « Ouvrir Diagnostic » et « Refaire un passage » mènent au Diagnostic v6.
- `Sante6.gs` et `Sante6Noyau.gs` se remplacent **ensemble** (le premier appelle `tropTot`, qui est dans le second) : `Sante6Noyau.gs` d'abord.

## Format 2 (encyclopédie v7)

#### Le paquet format 2 (`format: "arvorik-sante6-2"`)
Comme le format 1 (`docs/sante_v6.md` § 3), plus, sur chaque carte, `besoins[]`. Un besoin = un rôle (antibiotique, anti-inflammatoire…) : **un seul produit sort par besoin**.
- **besoin** : `id`, `titre`, `choix[]`, `si_rien {type: "appeler"|"sans", texte}`, et facultatifs `exige` (id d'un autre besoin de la carte, ex. `antibiotique`), `exige_texte`, `demande {fait, question}`.
- **choix** : `id` (`CODE/besoin/n`), `rang`, `rang_kevin` (nombre ou null), `source` (`stock`|`v6`), `produit`, `produit_nom`, `usage` (`notice`|`ordonnance`|`appeler`), `suivi_stock`, `condition {texte, si[], question?}`, `lignes[]` (ids ; vide si `appeler`), `appel_texte`, `pourquoi`, `decision_kevin`, `note_direction`, `ordonnance_statut?`, et facultatifs `demande {fait, question}`, `appeler_avant {texte}`.
- **ligne** : les champs du format 1, plus `besoin`, `choix_id`, et facultatifs `quartiers_tous: true` (tarissement : toujours les 4 quartiers), `exception_s03`, `mention`, `note_dose`. Dans `delai.lait` : facultatifs `et: [{depart: "velage", h}, {depart: "derniere_administration", h}]` et `regle: "la_plus_tardive"`, `et_derive: true`.
- **produit** : plus `statut: "a_finir"`, `conservation {apres_ouverture_j, texte}`, `stock {base_id, suppose_present, meme_unite}`, `ordonnance.statut: "declaree"`.
- Une ligne qui n'est citée par aucun choix est « hors besoin ».
- `demande`, `appeler_avant`, `quartiers_tous`, `et_derive` sont posés par l'outil `outils/sante7_paquet.js` (mission D), à partir des textes de la v7.

#### `S6.choix.choisir(paquet, code, contexte, stock, options)` → Resultat (fichier `sante6/choix.js`, pur ; mission A)
`stock` = objet STOCK ci-dessous, ou `null` (jamais reçu). `options` = `{passe: [{produit, raison: "pas_trouve"|"perime"}], force: {<id besoin>: <id choix>}, exclues: [id ligne], debut, velage, quartiers, onglons}`.
```
Resultat = {v7: true, besoins: [Besoin], lignes: [ids retenus, hors besoin compris], a_demander: [faits], questions: [Question],
            bloque: null | {besoin, texte}, sans_dose: [{ligne, produit_nom}], faits: {"etat.antibiotique_prevu": true|false}}
Besoin   = {id, titre, etat: "retenu"|"question"|"attente"|"appeler_avant"|"appeler"|"sans", retenu: id choix|null, produit, produit_nom, pourquoi,
            lignes: [ids], ecartes: [{choix, produit, produit_nom, code, raison}], autres: [{choix, produit, produit_nom, texte}],
            alertes: [{code, niveau: "orange"|"info", texte}], appel: null|{texte, cite: [textes]}}
code d'un écarté : sans_dose | categorie | condition | pas_trouve | zero | introuvable | perime | ouvert_vieux | regle | incomplet
code d'une alerte : jamais_compte | cure_courte | cure_inconnue | ouvert_vieux | ouverture_inconnue | ordonnance_non_vue
```
Carte sans `besoins` (format 1, ou liste vide) : rend `{v7: false}` et rien ne change par rapport à aujourd'hui.

`S6.choix.verifier(paquet, code, prescription, contexte, stock)` → `[{code, ligne, produit, message}]` : ce qui est interdit dans une prescription déjà faite. Codes : `DEUX_CHOIX` (deux produits pour un besoin), `EXIGE` (anti-inflammatoire sans l'antibiotique demandé), `CONDITION` (condition de la ligne ou du choix fausse), `PERIME`, `PLUSIEURS_LIGNES` (deux lignes « au choix » du même produit), `APPELER_AVANT`. Stock à 0 : **pas** interdit.
`S6.choix.choixDeLigne(paquet, idLigne)` → `{carte, besoin, choix}` ou `null`.

`S6.doses.prescrire(paquet, code, contexte, options)` appelle `choisir` toute seule quand la carte a des `besoins` (options en plus : `stock`, `passe`, `force`, `exclues`). La prescription rendue porte `choix_v7` = le Resultat. Personne ne peut donc obtenir deux antibiotiques, même en oubliant d'appeler `choisir`. Option interne `brut: true` : calcul des seules lignes de `options.lignes`, sans choix (même si la liste est vide).

#### STOCK (fabriqué par le serveur, lu par `choisir` ; mêmes champs partout)
```
{calcule_le: ISO, paquet: version, produits: {"P-xxx": {base_id, nom, stock: nombre|null, unite, contenance: nombre|null, unite_contenance,
   suppose_present: bool, perime_le: "AAAA-MM-JJ"|null, stock_perime: nombre (0 si rien), ouvert_le: "AAAA-MM-JJ"|null,
   introuvable: null|{le, par}, non_converti: [{quantite, unite}]}}}
```
`stock: null` = jamais compté. Produit absent de la liste = jamais compté. `perime_le` = la date la plus proche parmi les flacons encore bons ; si tout est périmé, la dernière date, et `stock_perime` = tout le stock.

#### Les actions de l'API (mission B ; noms dans `S6.C.ACTIONS`, mission A)
| Clé | Action | Entrée → réponse |
|---|---|---|
| `STOCK` | `sante.v6_stock` | `{}` → `{stock: STOCK, listes: null | {recompter: [{produit, base_id, nom, raisons: [textes]}], commander: [{produit, base_id, nom, stock, unite, cartes: [codes], commandee_le: ""|date}]}}` ; `listes` seulement pour la direction et les valideurs |
| `DATE_PRODUIT` | `sante.v6_date_produit` | `{_ecriture: true, _id, id, produit: "P-xxx", type: "peremption"|"illisible"|"pas_trouve"|"ouverture"|"fini", date: "AAAA-MM-JJ"|"", soin?, animal?, carte?, fait_le}` → `{enregistre: true, deja?, perime: bool, previens: [prénoms], produit: entrée STOCK à jour}` |
| `VELAGE` | `sante.v6_velage` | `{_ecriture: true, _id, soin, date: "AAAA-MM-JJ"}` → `{enregistre: true, fin: {lait, viande}}`. **Troisième action, ajoutée par le chef 3** : sans elle, le délai du Cepravin ne peut pas être calculé au vrai vêlage quand Horizon ne le dit pas |

`sante.v6_en_cours` rend en plus `attend_velage: [{animal, soin, carte, produit_nom, traite_le, texte}]`. La fiche envoyée à `sante.v6_valider` porte en plus `etat` (les faits `etat.*` connus du téléphone) et `options` = `prescription.options`.

Onglet neuf de la base `Pharmacie_dates` (on ajoute, on n'efface jamais), colonnes dans cet ordre : `Horodatage`, `Id produit` (id de la base, PHxxx), `Type` (`péremption`, `illisible`, `pas trouvé`, `ouverture`, `fini`), `Date`, `Prénom`, `Id soin`, `Réf` (l'`id` de l'envoi, contre les doublons), `Remarque`.

#### Fin du lait au vrai vêlage (P1)
`S6.doses.delais(prescription, administrations, maintenant)` lit `prescription.velage` (ISO, vide tant qu'elle n'a pas vêlé). Ligne avec `delai.lait.et` et sans vêlage connu : `fin.lait = {h: null, type, prevue: null, au_moins: null, attend: "velage", plancher: ISO (traitement + le délai compté depuis le traitement), texte: le texte de la ligne, definitive: false}`. Vêlage connu : `prevue` = la plus tardive des deux dates.

#### Précisions posées par le noyau (mission A)
- `choixDeLigne` rend `{carte: code, besoin: objet du paquet, choix: objet du paquet}`.
- `Resultat.questions` : `{fait, question, type, options?, unite?, regle, ligne?, besoin, choix?}`. Les réponses se mettent dans `contexte.reponses_securite` (y compris `ligne.<id choix>` et les faits d'une `demande`) : le téléphone doit les envoyer au serveur pour qu'il refasse le même choix.
- `S6.C.FAITS_APPEL` (`etat.mammite_tres_legere`) : si un choix du besoin en dépend, la question est posée avant tout ; « non » → besoin `appeler`, aucun produit (pas même le choix v6) ; sans réponse → aucune dose.
- Antibiotique en `appeler` ou `appeler_avant`, personne hors direction : `bloque` rempli, les autres besoins passent `attente` sans ligne (les lignes hors besoin restent). Antibiotique en `question` : un autre besoin déjà décidé attend aussi (ses questions, elles, restent posées).
- Un `perime_le` du STOCK déjà passé à `contexte.maintenant` (stock gardé longtemps au téléphone) écarte le produit (`perime`).
- `ordonnance_non_vue` : alerte pour la direction seulement.
- `evaluer` d'une prescription v7 : ses `choix_v7.questions` sont redemandées ; rien à donner et un besoin en `appeler` → bloquant `V7_APPEL`.
- `P.choix_v7` absent : la carte n'a pas de `besoins`. `prescrire` rend des `options` sans `lignes` ni `stock` : le serveur rappelle `prescrire` avec `options.stock`.
- Tests : `tests/donnees/sante7_paquet_FAUX.json` (inventé) ; sa clé `_stock` est le STOCK de démonstration (`S6.DEMO_STOCK`), retirée de `S6.DEMO_PAQUET_7`.
