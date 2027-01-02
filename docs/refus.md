# Module Refus

## Auge par auge (APPLI-18) — `modules/refus_page.js`, `refus_page.css`, `apps-script/RefusAuges.gs`
Accueil « Refus » : 7 gros boutons (Vaches nord, Vaches sud, Prépas → Box 2 / Box 3, Hangar génisses, Maguelo, Plémy, Godet), chacun avec
son état. Dessous : « Noté aujourd'hui » (Corriger ; Kevin : photos, « sans photo », Vu), grattage, nettoyage du lundi, réglages de Kevin.

**Une auge, 5 étapes qui se déplient** : photos avant de repousser (2 côtés) ; « Dans combien d'heures cette auge sera vide ? » ; les kilos
(« C'est juste » ou « Corriger » ; consommation inconnue : à écrire) ; « Ça chauffe ? » Non / Une partie / Tout (jeté : fumière de la
métha) ; photos après. Sans photo : une raison, sinon on ne peut pas enregistrer.
**Godet** : photo de l'intérieur ; d'où il vient ; combien de godets ; kilos (jamais pesé : à écrire). Si des refus jetés sont déjà notés
le même jour du même côté : « C'est le même tas ? » Oui : le godet remplace, rien n'est compté deux fois.

**Ce qui part** : `refus.passage` (une saisie), puis `refus.passage_photo` (une par photo), numéros fixes, file du socle. Le serveur écrit
l'onglet `Refus_auges` (le détail), puis :
- vaches : les heures et le jeté à l'auge (`Auge_evenements`) ; quand nord ET sud du jour sont là, UNE ligne `VL_BREHAND` dans `Refus` ;
- box 2 / box 3 : une ligne `PREPA` (somme des dernières saisies du jour) ; autres auges : la ligne de leur lot ;
- godet : un « jeté » en kg.
La dernière saisie d'une auge compte ; une correction annule l'ancienne (rien n'est effacé). S'il n'y a pas assez pour tenir jusqu'à la
prochaine distribution, Kevin seul est prévenu, une fois par auge et par jour.

**Gardé sur le téléphone** : un brouillon par auge, personne et jour (`arvorik_refus_auges_<qui>`, photos coffre `ra:<qui>:<auge>:<place>`) ;
celui d'un autre jour n'est jamais envoyé, la page le dit. Les brouillons 0.7.x sont repris. Serveur pas encore à jour : tout attend.
Un téléphone resté en 0.7.3 marche toujours (`refus.enregistrer`, `auge.*`) et ses saisies cochent les mêmes boutons.
Anciens liens : `params.bloc` = `auge` (Vaches nord), `auge_jete` (Godet), `auge_lundi` (nettoyage).

**Les chapitres suivants décrivent l'écran d'avant (secours) et les règles, toujours valables.**

# Écran d'avant (v0.5.9)

## v0.6.1 (Kevin, 20/12/2026)
- Après les refus des VL, sous le planning des mélangeuses : bouton **« Avant la mélangeuse › »** : ouvre la page du même nom dans la
  mélangeuse (vaches, heure, jusqu'à quand, nombre de mélangeuses, heures de ration, refus visés, prépa ; voir docs/melangeuse.md).
  Le socle l'ouvre avec `ctx.aller('melangeuse', {page: 'avant', t})` (une seule fois par toucher).

## Nouveau en v0.5.9 (Kevin, 10 et 12/12/2026)
- Deux questions séparées : **4. « Ça chauffe ? »** et **5. « C'est surtout de la paille ? »** (colonne `paille` ; `mangeable` est aussi gardé).
  L'une ou l'autre = « Jette tout » (lame orange pour les VL et la prépa).
- Message au chauffeur : **« Vaches laitières : il reste de la ration jusqu'à 10 h 51. »** (plus de « ne charge pas avant ») ; l'heure de la mélangeuse vient
  du planning des mélangeuses.
- Après les refus des VL : **tableau de décision** (kg MS/VL : nutritionniste, Kevin, réel 5 jours, aujourd'hui, conseil d'après les refus), **± heures**
  (« Garder ce réglage » → `refus.ajuster`) et **planning des mélangeuses de la semaine**, recalculé tout seul (voir docs/melangeuse.md).
- Consommation des VL (heures ↔ kg) : appétit mesuré entre les refus (`mel_vlConsoHeure_`).

## Nouveau en v0.5.3 (demande de Kevin du 07/12/2026)
- Question 2 : **« Il reste pour combien de temps de ration ? »** en boutons (0 h à 6 h ou +, ± 15 min). L'appli répond
  « OK, il reste 2 h de ration : ça fait ≈ 500 kg brut. C'est bien ça ? » → **Oui** ou **À modifier** (les kg se corrigent,
  les heures suivent). Consommation du lot inconnue : le salarié écrit les kg.
- Nouvelle question 3 : **« Les refus sont encore mangeables ? »** Oui / Non.
- Question 4 : **« Ça chauffe, ou c'est surtout de la paille ? »**. Oui, ou refus plus mangeables → consigne **« Jette tout »** :
  jeter tous les refus directement ; lots de Bréhand : **les vider au hangar à paille (pour les rations de Bréhand)** ; lots du
  réglage `refus.lots_jeter` (défaut `GEN_PLEMY`) : les jeter. Message au chauffeur : « Prépare maintenant ». La fin des refus
  enregistrée (ajustement de la ration) reste celle des heures déclarées. La base garde la consigne avec la raison.


## Nouveau en v0.5
- Même personne aux refus et à la mélangeuse (ex. Kevin le mardi 08/12, planning) : **pas de message à soi-même** ; la consigne pour la mélangeuse s'affiche
  (« Pour toi : c'est toi qui charges la mélangeuse aujourd'hui ») et la mélangeuse la lit dans la base (bandeau « ne charge pas avant »).
  Prénoms comparés sans accents, sans « h », lettres doublées simples (règle du socle).
- Test démo à heure fixe (mardi 08/12, 6 h 40, Paris) : il ne dépend plus de l'heure où on le lance.

Aucun prix dans ce module. Aucune donnée de la ferme dans le code : les vraies valeurs sont dans les réglages de la base.
Les photos vont dans le Drive de la ferme, jamais sur GitHub.

## Ce que fait le module

Le matin, avant la mélangeuse, le salarié passe les lots un par un :

- VL (`VL_BREHAND`)
- Prépa vêlage (`PREPA`)
- Maguelo taries (`TAR_MAGUELO`)
- Génisses hangar (`GEN_HANGAR`)
- Génisses Plémy (`GEN_PLEMY`)

Pour chaque lot, 4 questions (maquette Refus_questions) :

1. **Deux photos de l'auge** (R6), côté entrée et côté fond, avec `ctx.photoEtape` (presque obligatoire). Sans photo, le salarié choisit une raison. Kevin voit cette raison. Galerie « À quoi ça ressemble le plus ? » : catégorie `refus_auge`. Une image peut remplir la question 3 (`reponse: {chauffe: 'oui'}`).
2. **Combien reste-t-il dans l'auge ? (kg brut)**. Une estimation suffit. Boutons −100 / +100.
   L'appli affiche tout de suite une seule phrase (R2) : **« Il reste 3 h de ration (≈ 750 kg brut). »**
   Plus de « presque rien » ni de « beaucoup ».
3. **Une partie chauffe ou est très pailleuse ?** Oui / Non.
4. **Auge grattée ce matin ?** Oui / Non.

### Heures de ration

- Heures de ration = kg brut restants ÷ consommation horaire du lot.
- Consommation horaire = **ration du jour ÷ 24**. La base la calcule à partir du plan de la mélangeuse (`mel_rationJourParLot_`), sinon à partir du dernier jour de `Consommations_jour`.
- Kevin peut imposer la consommation d'un lot : réglage `refus.conso_kg_h_<lot>` (kg brut par heure, ex. `refus.conso_kg_h_vl_brehand`).
- Affichage arrondi au quart d'heure : « 0 h 45 », « 1 h », « 2 h 30 ».

## Les consignes (R1, R5) – textes exacts de Kevin

| Ration qui reste | Consigne au salarié |
|---|---|
| moins de 1 h (« vide », R1) | Nettoie toute la longueur de l'auge. Jette tous les refus mauvais (chauds ou très pailleux). Repousse ce qui est bon sur le dernier cornadis. |
| de 1 h à moins de 2 h | Jette le mauvais. Repousse le bon sur les deux derniers cornadis. |
| 2 h ou plus | Laisse les refus. Repousse pour que les vaches continuent à manger. Jette seulement les zones très pailleuses ou qui chauffent. |

- Les seuils sont réglables : `refus.vide_h` (1) et `refus.seuil2_h` (2).
- Génisses et taries : rien d'imposé, on note seulement (réglage `refus.lots_regles`). L'écran affiche « Conseil ».

### Message au chauffeur du jour (R7)

- Fin des refus = maintenant + heures de ration.
- « Ne charge pas avant » = fin des refus − (temps de chargement + temps de mélange de la tournée).
  Ces temps sont les **médianes des temps réels**, sans les 10 % les plus hauts et les plus bas (R3, voir docs/melangeuse.md).
- Si ce moment est déjà passé : « Prépare maintenant ».
- Le message part au chauffeur du jour lu dans le planning de Kevin (ou choisi dans l'appli). Sans chauffeur connu : au rôle « chauffeur » du socle.
- Lots qui envoient un message : réglage `refus.lots_message` (VL et prépa).

### Ration qui s'ajuste toute seule (R13)

L'heure de fin des refus VL part dans la base. La mélangeuse compare cette heure à « L'auge sera vide vers » de la feuille et corrige les cibles toute seule (`melangeuse.ajuster_refus = oui`). L'écran de consigne VL le dit au salarié.

### Grattage (R4)

- VL et prépa vêlage : **2 fois par semaine** (réglage `refus.grattage_par_semaine`).
- Au plus 4 jours entre deux grattages : rappel orange au 3e jour, consigne « gratte l'auge aujourd'hui » au 4e jour.
- L'écran montre aussi le nombre de grattages des 7 derniers jours (« 1 sur 2 »).
- Le grattage est noté dans trois cas : réponse « Oui » à la question 4 ; « C'est fait » sur une consigne de grattage ; bouton « Grattée ».

## Onglets de l'écran

- **Refus** : les questions, puis la consigne (maquette Refus_consigne).
- **Grattage** : dernier grattage de chaque lot, nombre sur 7 jours, bouton « Grattée ».
- **Règles** (Kevin) : le tableau des 3 consignes, la consommation retenue de chaque lot, les temps de chargement + mélange et leur source, les rôles du jour lus dans le planning, le matin en cours avec les photos.

## Réglages (ctx.reglage, modifiables par Kevin)

| Clé | Défaut | Origine |
|---|---|---|
| `refus.vide_h` | 1 | R1 |
| `refus.seuil2_h` | 2 | R5 |
| `refus.conso_kg_h_<lot>` | vide (= ration du jour ÷ 24) | R2 |
| `refus.temps_avant_distribution_min` | 30 | secours si la base n'a aucun temps de référence |
| `refus.grattage_par_semaine` | 2 | R4 |
| `refus.grattage_lots` | `VL_BREHAND,PREPA` | R4 |
| `refus.lots_regles` | `VL_BREHAND,PREPA` | R5 : lots avec consigne imposée |
| `refus.lots_message` | `VL_BREHAND,PREPA` | lots qui envoient le message au chauffeur |
| `refus.photos` | `presque` | R6 : `presque` / `oui` / `non` |
| `refus.lots` | les 5 lots | lots proposés le matin |

Les clés de réglage sont en minuscules (règle du socle).

## Onglets écrits dans la base de la ferme (apps-script/Refus.gs)

**Refus** : une ligne par lot et par passage. Colonnes :

- `horodatage`, `date`, `heure`, `prenom`, `id`, `code_lot`, `lot` ;
- `kg_restant`, `conso_kg_h`, `reste_min`, `heure_fin`, `chauffe`, `cas` (1, 2 ou 3), `consigne`, `consigne_imposee` ;
- `message_chauffeur`, `type_message` (`maintenant` / `pas_avant`), `ne_pas_charger_avant`, `gratte` ;
- `photo_entree`, `photo_fond` (identifiants Drive), `raison_sans_photo`, `exemple_choisi`, `consigne_faite_a`.

Un onglet « Refus » de la v0.3 garde ses anciennes colonnes ; les nouvelles s'ajoutent à droite. L'onglet « Refus » de la v0.2 (kg par lot) est renommé « Refus v0.2 (kg) ». Rien n'est effacé.

**Grattage** : colonnes `horodatage`, `date`, `heure`, `prenom`, `code_lot`, `lot`, `source`, `id_refus`.

**Photos** : Drive « Arvorik – photos appli / Refus ». L'identifiant du dossier est gardé dans la propriété de script `REFUS_DOSSIER`.

Une saisie renvoyée deux fois par la file hors réseau n'est écrite qu'une fois (même `id`).

## Actions (Apps Script)

- `refus.jour` → `mod_refus_jour_` : lots, grattages (`jours`, `sur7`), `consoH`, `tempsRef`, `chauffeur`, `chauffeurSource`, `roles`, `rolesSource`.
- `refus.enregistrer` → `mod_refus_enregistrer_`
- `refus.fait` → `mod_refus_fait_`
- `refus.grattage` → `mod_refus_grattage_`
- `refus.photo` → `mod_refus_photo_` (Kevin, ou droit `refus_photos`)

Pour la mélangeuse : `refus_duJour_(tz)` donne le dernier refus du jour de chaque lot (avec `fin`).

## Besoins du socle

Voir `docs/demandes_socle_v04.md`.

## Tests

- `node --check modules/refus.js`
- `node tests/alim_regles.test.js` : heures de ration, 3 consignes exactes, bornes 1 h et 2 h, message au chauffeur, grattage 2 fois par semaine, aucun identifiant dans le code.
- `node tests/alim_gs.test.js` : Refus.gs dans un faux Google (feuille fictive) : kg, heures, consommation, grattage sur 7 jours, renvoi ignoré, droits sur les photos.
- `python3 tests/alim_demo.py <dossier>` : parcours dans Chrome sans écran (390 × 844), captures, échoue s'il y a une erreur dans la console.

## v0.5.5 (décisions de Kevin du 07/12/2026)
- **Maguelo taries** : refus à jeter (réglage `refus.lots_jeter`, défaut `GEN_PLEMY,TAR_MAGUELO`).
- Refus **plus mangeables sans chauffer** : on jette **seulement la partie abîmée** et on repousse le reste (consigne orange
  « Jette la partie abîmée ») ; l'heure de la mélangeuse reste celle des heures de ration. Ça chauffe ou surtout de la paille :
  toujours « Jette tout ».
