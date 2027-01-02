# Module Mélangeuse (v0.7.0)

## 0.7.4 – 4 gros boutons et « Contrôle » (téléphone seul, le serveur ne change pas)

**Ce que voit chacun.** À l'ouverture : les boutons **VL 1, VL 2, Prémix, Plémy** (**VL** seul s'il n'y a qu'une mélangeuse des vaches). Plus d'onglets. Un toucher : on charge, le premier aliment est à l'écran. **Kevin seul** a en dessous « Contrôle » : Préparer, Avant la mélangeuse, Commande, Détail de la ration, Valider la ration (tout ce qui existait avant). Un chargement en cours s'ouvre tout seul en grand, sauf si on l'a réduit.

**Les boutons.** `.mg-b4[data-b4][data-etat]` ; `data-b4` = identifiant de la tournée du plan (`VL`, `VL1`, `VL2`, `PREMIX`, `PLEMY`…) ; `data-etat` = `a_faire`, `en_cours` (sur ce téléphone), `commencee` (ailleurs), `faite`, `rien`.

**Quand on demande avant de charger** (`#mg-question`, `#mg-q-oui`, `#mg-q-non`) : déjà faite (Prémix, Plémy : « elle sera comptée en plus » ; vaches faites : « demande à Kevin », pas de « Oui »), commencée ailleurs, ration refusée par Kevin. Un autre chargement en cours : « Finis-le d'abord » (`#mg-encours`, `#mg-yretourner`).

**En haut du chargement.** « ‹ Retour » (`#mg-retour`) tant que rien n'est noté : le chargement est oublié, rien n'est envoyé. Ensuite « Réduire » (`#mg-reduire`). Fini : « Retour aux mélangeuses » (`#mg-suiv`).

**Pages.** La section porte `data-page` : `boutons`, `chargement` (tout le monde) ; `controle`, `avant`, `commande`, `detail`, `valider` (Kevin seulement). Ouvrir une page : `ctx.aller('melangeuse', {page, t, tournee?})`, `page` = `controle`, `avant`, `commande`, `detail`, `valider` ou `charger` ; `t` est un jeton : la demande n'est suivie qu'une fois. Quelqu'un d'autre que Kevin arrive sur les boutons. `page: 'bouses'` ou `'ms'` renvoie vers les modules `bouses` et `matiere`. Lignes de « Contrôle » : `#mg-controle` puis `[data-c=preparer|avant|commande|detail|valider]` ; retour : `#mg-retour-page`. La page `detail` garde les anciens noms (`.mg-puces`, `#mg-go`, `#mg-10t`, `#mg-avant`, `#mg-moi`, `#mg-ordre`).

**Un chargement commencé avec la 0.7.3** est repris tel quel (même clé `arvorik_mel_v03`, mêmes envois).

## Chargement : consignes et écarts acceptés (décisions de Kevin du 01/01/2027)

Ces règles **remplacent** « 2 % ou 10 kg », « 3 % », le plafond de 10 500 kg et « Appelle Kevin » cités plus bas dans l'historique.

- **Sous chaque aliment et ses kilos**, la consigne encadrée (« Programme 1 · mélanger ON », « Programme 2 · mélanger ON », « Mélanger OFF »), puis « Bon de … à … kg » (minéral : « Pas plus de X kg », X = cible + 2 %). Rien pour la paille des génisses, les minéraux en sac, ZeoBooster, kaolin.
- **Écarts acceptés sans message** (en moins / en trop) : foin broyé 15 / 25 kg ; orge-farine 20 / 20 ; minéral 20 kg / 2 % ; Dual Soy 20 / 20 ; herbe 100 / 100 ; maïs 150 / 150. Jamais plus de 20 % de la cible. Kevin les change dans Réglages (`melangeuse.consignes_chargement`) ; copiés au début du chargement (`ch.regles`). Les règles sont dans `calculs/moteur/chargement.js`. Aliment sans règle : l'ancienne tolérance.
- **En dessous** : « Il manque X kg : complète » (Je complète / Je continue). **Au-dessus**, premier aliment ou minéral : « Retire X kg » (J'ai retiré / Je garde) ; sinon « C'est bon » / « Corriger ».
- Toucher un autre aliment pendant une question : le poids est noté sur l'aliment en cours et l'autre s'ouvre, en un toucher ; si ce poids convient seulement à l'aliment touché, la photo le suit.
- **Après** : le reste est recalculé (10 000 kg au plus ; **11 000 kg** seulement après une erreur de chargement). Aucun écran ne s'ouvre tout seul : avis en haut, « Compléter », « Voir le calcul ».

> **v0.6.4 (25/12/2026, décision de Kevin)** : le plafond après un aliment trop chargé passe de 11 000 à **10 500 kg** (`melangeuse.vl_max_ajuste_kg`, défaut du code et réglage de la base). Les proportions sont gardées, le reste monte ; un écart dans la tolérance (la plus grande de : le % de l'aliment, 10 kg ; ± 5 % pour les additifs) est seulement noté ; les autres aliments ne descendent jamais sous le plan de départ ; si un vrai trop ne tient pas sous 10 500 kg : « Appelle Kevin ». Une pesée se corrige ou s'annule jusqu'à « Terminé » (`melangeuse.corriger`, qui ajoute une ligne). Les mentions « 11 000 » plus bas décrivent l'état d'avant la v0.6.4.

## v0.6.7 – la photo va plus vite et se trompe moins (téléphone)
- **1 toucher par aliment** (la photo) au lieu de 2. Le poids sûr se garde tout seul (Kevin, 26/12 : « il se garde seul, je peux corriger »). Il est d'abord
  peint à l'écran, puis gardé ; il reste affiché en gros, avec « Corriger », jusqu'à la photo suivante (`ch.vu`). Écran éteint : il attend d'être vu.
- **Le lecteur (`lecture7.js`) ne connaît plus le poids prévu** : `lireAfficheur7(image, {pas, fine})`. On compare après. Il relit l'écran de près sur la photo
  entière. Signe moins, point, virgule, ou bord gauche de l'écran collé au nombre : « pas lu ». De près un autre nombre : confiance 60 au plus.
- **Règle des 4 cas** (`choisirLecture(lu, prevu, l2, prec)`, seule source, testée à part et utilisée par le banc) :

| Cas | Quand | L'écran |
|---|---|---|
| A | confiance 80 ou plus, à moins de 25 % du prévu (10 kg au moins) | montré et gardé |
| B | lu, mais moins sûr ou loin du prévu | « Je vérifie… », 2e lecteur (8 s au plus) ; même chiffre : montré et gardé |
| C | pas lu, ou les deux pas d'accord | aucun chiffre, reprendre la photo ; au 2e échec, taper (photo gardée, « tapé ») |
| D | cas B sans 2e lecteur (réseau, 8 s passées, serveur vieux, sans clé, crédit atteint) | reprendre ; 2 photos pareilles : montré, « Regarde bien la balance », « C'est bon » à toucher |

  S'il en manque trop (hors tolérance), « Je complète / Je continue » reste demandé avant de garder. Photo déjà prise et aliment changé : le même chiffre est
  comparé au poids prévu du bon aliment.
- **Serveur** : `melangeuse.lire {photo}` → `{nombre | null, complet, negatif, plafond?, raison?}` : la photo seule, jamais le poids prévu.
  `melangeuse.controler {id}` → `{relues, desaccords: [{ordre, retenu, relu}], restent?}` : demandé une fois quand tout est chargé et parti (pendant le mélange) ;
  redemandé, 3 fois au plus, si le réseau a coupé ou si `restent` > 0. Désaccord : ligne orange « Orge : 235 noté, la photo semble dire 285. Regarde. » avec
  « Corriger » ; après « Terminé » : « Déjà envoyé, préviens Kevin ». Aucun poids n'est changé tout seul.
- `melangeuse.pesee` et `melangeuse.corriger` portent 3 champs de plus : `confiance`, `cas` (A à D), `luTel` (lu par le téléphone, même pas montré).
  Un serveur qui ne les connaît pas les ignore.
- **Réglages** : `melangeuse.garde_auto` (`non` = « C'est bon » revient), `melangeuse.lecteur2` (`non` = ni 2e lecture, ni contrôle).
- **« J'ai déjà chargé des aliments sans photo »** (Kevin, 26/12) : une photo, un texte (ou un vocal, relu avant d'envoyer), et on touche les aliments déjà
  dedans. L'appli compte les **kilos prévus**, une ligne par aliment (`melangeuse.pesee`, `marque` = « déclaré », `raison` = le texte), comme si l'aliment avait
  été pesé au poids prévu : mêmes règles des 10 000 / 10 500 kg, « Corriger » et « Annuler » jusqu'à « Terminé ». La photo part par `photos.enregistrer`
  (`cle` = `declare_<tournée>`, `ref` = id du chargement), Kevin a un seul message. Tout déclaré : la mélangeuse est « déclarée », jamais « pesée ».
- Tests : `node tests/lecture_v066_test.js`, `node tests/lecture7_test.js`, `python3 tests/lecture_v066_playwright.py`, banc `tests/banc_photos/banc.py`.

### Prises pour les autres fichiers (contrat ; sans eux, rien ne change à l'écran)
| Prise | Forme | Effet |
|---|---|---|
| `A.commande` | `{rendre(el, ctx, plan), visible(ctx)?}` | depuis la 0.7.4, page `commande`, ouverte depuis « Contrôle » (ligne `[data-c=commande]`) : ce n'est plus un onglet et Kevin n'y arrive plus tout seul. La page reste réservée à Kevin, quoi que dise `visible`. `rendre` est rappelé à chaque dessin de la page ; `el` est un bloc neuf et vide à chaque fois |
| `A.prepaBox` | `{rendre(el, ctx, plan)}` | bloc sur la page « Avant la mélangeuse », sous la prépa |
| `A.melPont.demarrer(t, facteur, note)` | → `true` / `false` | ouvre « Je charge » avec la tournée `t`. `false` : chargement déjà en cours, écran de la mélangeuse pas ouvert, ou tournée commencée ailleurs : la question s'affiche sur les boutons |
| `A.melPont.poserPlan(P)` | → plan affiché | remplace le plan par la réponse du serveur, avec les mélangeuses finies sur ce téléphone. Ne redessine pas |
| `A.melPont.tourneeVL(P, t, totalKg, prepaKg, titre)`, `.avantCalcul(e)`, `.prochaineVL(P)` | fonctions de calcul, inchangées | `prochaineVL` : la prochaine mélangeuse des vaches pas faite, ou `null` |
| `A.demoMel` | `{action: d => réponse}` | actions du mode démo (`commander`, `declarer`, `pluie`…), ajoutées avant ou après `melangeuse.js` ; elles passent devant celles du module. Celles du module : `A.modules.melangeuse.demoBase` |

`A` = `window.ARVORIK`. Les prises sont lues au moment de dessiner : l'ordre des fichiers dans `index.html` ne compte pas. Une prise qui lève une erreur affiche
« Cette partie ne s'ouvre pas » et ne casse pas le reste. Dans une réponse d'action de démo, ne pas oublier le plan (`A.modules.melangeuse.demoBase.plan()`).

## v0.6.7 – la carte « Ta mélangeuse est prête » ne trompe plus
- **« Commencer » redemande le plan** (`_frais`), 5 s au plus. Pareil (même mélangeuse, mêmes aliments, total à 1 % près) : ça démarre, avec les kilos du plan
  neuf. Changé : la page s'ouvre et le dit, rien ne démarre. Pas de réponse : départ sur le plan gardé, « Plan de 7 h 10, pas à jour » ; si la réponse arrive
  après, différente, avant la première photo : retour à la page.
- **2e mélangeuse** (`VL2`…) : « Ta 2e mélangeuse : prévue à 18 h 00 », « Voir », jamais de départ en un toucher avant l'heure.
- **Deux téléphones** : `melangeuse.plan` rend `commencees` = `{tournee: {id, par, heure, pasFinie?}}`, chauffeur du jour choisi ou pas. La page le dit avant de charger ; « Je charge quand même » démarre (jamais bloquant). Après un départ, le plan est relu sans faire attendre.
- **Déjà commencée** : `prete.commencee = {id, par, heure}` (pesées d'aujourd'hui, pas finie, dernière de moins de 45 min) : « Léa a commencé cette mélangeuse
  à 7 h 12. », sur la carte et sur la page. Sur le téléphone qui charge : pas de carte.

## v0.6.6 – « Ta mélangeuse est prête » et « La semaine »
- `melangeuse.plan` rend aussi `prete` : `{pour, tournee, sure, cause}` ou `null` : la prochaine mélangeuse des vaches laitières pas faite, pour le
  chauffeur du jour. `sure: false` = « provisoire » ; `cause` = `refus` (VL pas notés) ou `validation` (Kevin n'a pas encore validé), `null` sinon ; la carte dit la vraie raison. `null` : rien à charger, chauffeur
  inconnu, ration pas calculée, ou Kevin demande d'attendre.
- Module : `await pret(ctx, {depuis})` → `null`, ou `{pour, tournee, titre, sure, cause, alerte, aJour, heure, suite, aliments: [{nom, kg}], total, ouvrir()}`.
  Demande toujours un plan neuf (`_frais`), 8 s au plus ; sinon, ou sans réseau, le plan gardé s'il est d'aujourd'hui, avec `aJour: false` (« pas à jour ») ;
  la carte se corrige seule si la réponse vient après (`suite`). `alerte` = analyses de matière sèche pas lues. `null` si un chargement est en cours sur ce téléphone.
  Le socle la redemande au retour au premier plan et après les refus des vaches laitières. `ouvrir()` ouvre ce chargement ;
  carte sûre : il commence tout de suite (« Je charge »), par la même fonction que « Préparer la mélangeuse » (`preparer`). La page reste ouverte
  si la carte est provisoire, si le plan n'est plus sûr ou n'a pas pu être lu, si la page attend une réponse, ou si l'ajustement ne s'enregistre pas.
- `melangeuse.semaine {du, au}` (Kevin et responsables, 31 jours au plus, lecture seule) → `{jours: [{date, chargements: [{tournee, etiquette, par,
  heure, total, tapes}]}], compte}`. Étiquettes : pesée, déclarée, reprise, à vérifier.
- v0.6.7 : `chargements[].id`, `declare: [{ordre, aliment, kg, n}]` (aliments déclarés, pas pesés) et `corriges`. Kevin corrige après « Terminé » : `melangeuse.corriger {apresFin: true, id, ordre, n, net}` → une ligne de plus dans Chargements (origine « après fin »), l'écart en plus ou en moins dans Consommations_jour. Kevin seul.
- v0.6.7 : un poids lu n'est gardé tout seul que **vu** (écran visible) et **dans la tolérance**. Au-delà : « C'est bon » ou « Corriger » d'abord.
- Écran « La semaine » (`modules/semaine.js`) : ces mélangeuses et les messages urgents (`socle.urgents`, voir `docs/socle.md`). Relu sans réseau.
- Tests : `tests/semaine_gs_test.js`, `tests/semaine_playwright.py`, `tests/entree_prete_playwright.py` (de bout en bout, avec l'entrée par code).

## v0.6.1 (20/12/2026, Kevin) – mélangeuse de 10 t et page « Avant la mélangeuse »
- **10 000 kg au plus** par mélangeuse dans tous les calculs (planning de la semaine, calcul « jour » de la v0.5.6, ± heures, page « Avant »,
  arrondis compris) : réglage déclaré `melangeuse.vl_max_kg` (défaut **10 000**, avant 10 500). **Jusqu'à 11 000 kg seulement après une erreur
  de chargement** (un aliment trop chargé : les aliments suivants augmentent, recalcul en direct) : réglage `melangeuse.vl_max_ajuste_kg`
  (défaut 11 000), porté par la tournée (`plafondMax`). Le calcul « jour » ne monte plus à 11 000 kg pour partager les mélangeuses.
  Fonction serveur `mel_vlCaps_()`. Si la base a encore `melangeuse.vl_max_kg = 10500` écrit dans ses réglages, le changer (Administration › Réglages).
- **Page « Avant la mélangeuse »** (depuis la 0.7.4 : dans « Contrôle », pour Kevin ; avant, c'était un onglet du module). Tout est déjà rempli d'après le planning ; tout se change à la main (gros champs, pavé numérique, boutons − / +) :
  nombre de vaches (Horizon), heure de distribution estimée, nombre de mélangeuses (1 ou 2), heures de ration (VL, sans la prépa),
  jusqu'à quand la ration tiendra (aujourd'hui / demain / après-demain + heure), refus visés (%), part des prépas vêlage (nombre de vaches).
  **Chaque changement recalcule le reste tout de suite, sur le téléphone** (`avantCalcul`, sans attendre le serveur) :
  C = appétit (kg brut/VL/h) × vaches × (1 + refus visés) ; à l'auge à la distribution = ration à l'auge (refus) − C × temps ;
  heures de ration = kg VL ÷ C ; la ration tient jusqu'à = distribution + (à l'auge + kg VL) ÷ C ; part prépa = vaches × kg de ration VL × jours,
  sur la 1re mélangeuse. Ce qui a été tapé en dernier (heures OU jusqu'à quand) est gardé, le reste suit. Avertissements : trop pour 1 mélangeuse
  (il manque X kg, la ration tiendrait seulement jusqu'à …), la 1re ne tient pas jusqu'au soir, distribution avant `melangeuse.vl_heure_min` (07:30).
  Les chiffres tapés restent si le plan est rechargé. « Remettre le calcul de l'appli » efface tout.
- **La base garde le choix** : « Préparer la mélangeuse · X kg » (ou « Mélangeuse de 10 t ») depuis la page envoie `melangeuse.vljour`
  `{avant, vaches, margePct, prepaVaches, heures, jusqua, nb, mel1|mel2, mel2Quand}` (seulement si la page a été changée ; file hors réseau)
  → onglet `VL_jour` (nouvelles colonnes `vaches`, `marge_pct`, `prepa_vaches`, `heures_ration`, `jusqua`, `mel2_quand`, `dix_num`) ;
  le planning du jour les reprend (`mel_vlCalculSemaine_`) : vaches et refus visés du jour (l'appétit reste mesuré avec le nombre d'Horizon),
  vaches en prépa, et **kg imposés** au planificateur (`kgFixes` = mélangeuses de la page, prépa comprise) ; avec des kg imposés, un manque
  n'est pas « rattrapé » : il est dit (« l'auge sera vide vers … »). Les ± heures et les heures de la page : le dernier geste compte.
  Le reste de la semaine se recalcule. Même résultat que le téléphone (testé).
- **« Mélangeuse de 10 t »** (écran du chargement, à côté de « Préparer la mélangeuse », et page « Avant ») : lance tout de suite une mélangeuse
  de 10 000 kg (même chemin que « Préparer la mélangeuse » ; mêmes aliments et même ordre que la mélangeuse prévue ; part de la prépa gardée).
  L'appli recalcule et dit **s'il faut une 2e mélangeuse** (téléphone tout de suite, puis le planning du serveur : `vl.deuxieme`) ;
  si oui, elle propose **« À la suite »** ou **« À l'heure que je choisis »** (champ d'heure, n'importe quand dans la journée ; décision
  de Kevin du 20/12 à 21 h : plus d'heure fixe le soir, le réglage `melangeuse.vl_heure_soir` n'existe plus) ; **Kevin choisit** (Kevin ou
  un responsable ; un salarié voit « Kevin choisit ») ; le choix est gardé (`VL_jour.mel2_quand` = `matin` (à la suite) ou `soir`
  (= à l'heure choisie), `VL_jour.mel2_heure`, `nb`) et repris par le planning : 2e mélangeuse 45 min après la 1re, ou à l'heure choisie
  (2e distribution le même jour dans le planificateur, option `soir`). Sans heure, rien n'est envoyé. Une heure choisie qui ne vient pas
  après la 1re mélangeuse (+ 45 min) vaut « à la suite ». Sans choix, une fois la 1re faite, la 2e est proposée à la suite.
  La mélangeuse de 10 t est notée `dix_num` (n° de la mélangeuse du jour) : tant qu'elle n'est pas comptée, le planning la compte à 10 000 kg.
- Carte « Ration VL d'aujourd'hui » : quand le planning prévoit une 2e mélangeuse aujourd'hui, même question (à la suite / à l'heure que je choisis).
- Rien ne change pour les autres lots (génisses, Plémy, prémix) : la limite ne concerne que les mélangeuses VL calculées par l'appli.
- Tests : `node tests/melangeuse_avant_test.js` (limite 10 000 / 11 000, planificateur, recalculs de la page, téléphone = serveur, 2e mélangeuse
  matin / soir, 10 t, calcul « jour ») ; `python3 tests/melangeuse_avant_playwright.py` (téléphone 390 × 844).

## v0.6.3 – la pesée ne trompe plus, rien ne se perd (téléphone seulement)

- **Nouvelle photo = ancien chiffre vidé tout de suite** (lu ou tapé). Pendant la lecture : « Je lis la photo… » et rien d'autre. Photo illisible :
  « Je n'arrive pas à lire. Reprends la photo. », case vide, rien à confirmer ; 2e photo illisible de suite : on tape le poids, la photo est gardée.
- **Marque du poids** : « lu » (lu sur la photo et confirmé), « tapé » (photo gardée), « tapé, sans photo » (seulement après avoir touché « Prendre la photo »,
  avec une raison). Elle s'affiche dans la liste et part dans `exemple` → colonne `exemple_choisi` (« poids lu », « poids tapé », « poids tapé, sans photo »),
  que le serveur garde déjà ; sans photo, `raison_sans_photo` = « tapé, sans photo : <raison> ».
- **Pesée en cours gardée** : `ch.sais` (localStorage) pour l'état, coffre du module (`ctx.coffre`, IndexedDB) pour la photo, dès la photo prise. Stop, Réduire,
  rechargement : tout revient ; une lecture coupée repart.
- **Pesée et fin** passent d'abord par la file du téléphone (`_file: true`) : l'aliment suivant ne vient qu'une fois la pesée gardée. États affichés :
  « Gardé sur le téléphone », « Parti », « À corriger » (refus du serveur, voir `docs/socle.md`).
- **Mélangeuse de 10 t** : confirmation avant tout envoi. « Annuler la 10 t » tant que rien n'est pesé ni photographié : `melangeuse.vljour` reçoit les réglages
  d'avant (« auto » = choix effacé), seulement ceux que la 10 t a changés. Aucune action nouvelle côté serveur.
- Tests : `tests/pesee_v063_playwright.py` ; `tests/melangeuse_avant_test.js` (4 bis et 4 ter : annulation et marque avec le vrai `Melangeuse.gs`).

## v0.5.12 (19/12/2026) – lecture de la photo de l'écran de pesée
- `lecture7.js` (racine de l'appli, gardé dans le téléphone) lit l'afficheur LCD à 7 segments de la balance « Farm Scale » :
  écran trouvé (zone claire, ou grand trou plus sombre du boîtier en plein jour), seuil d'Otsu sur le canal rouge (chiffres gris ou bleus),
  ligne remise à plat, italique redressé, grille à pas fixe calée à droite, 7 segments, vote entre les essais.
- La pesée appelle `ctx.photoEtape(…, {lireChiffre: true, afficheur: '7seg', pas, attendu})` ; `pas` = `melangeuse.pas_balance_kg` (5 :
  les unités sont 0 ou 5). La photo de la balance MS utilise aussi `afficheur: '7seg'` (pas de 1) avec Tesseract en secours.
- « J'ai lu X kg » affiche « (pas sûr : regarde bien l'écran) » quand la confiance est sous 60 %.
- Banc d'essai (hors dépôt, photos de Kevin du 09 au 15/12) : 24/24 justes, 0 faux ; 192/192 sur les variantes (rotation ±9°,
  plus loin, plus sombre, plus clair, flou, perspective, JPEG très compressé) ; ≈ 0,3 s par photo sur ordinateur.

## v0.5.10 (13/12/2026) – planning plus juste
- Appétit de secours `melangeuse.vl_appetit_kg_ms` = 22,1 kg MS/VL (mesuré du 12/12 9 h 50 au refus du 13/12 10 h 49 ; Kevin).
- `melangeuse.vl_heures_exception` (08:30) : heure de distribution permise seulement si le planning est impossible sans elle (avertissement « Exception »).
- `melangeuse.vl_reste_max_h` (14) : vieille ration à l'auge au plus N h au moment de distribuer, sur les 7 jours comptés.
  Exemples du 13/12 (496 kg/h) : 8 ou 14 h → 9 mélangeuses du lundi au dimanche, 4 h → 10, 1 h → 11.
- Essais dans l'ordre : heures normales → + exception → en mangeant la marge des refus là où il le faut (« Ration juste ») → sans limite de vieille ration.
- Auge vide tolérée seulement avant la 1re distribution possible (heures d'exception comprises).

## Nouveau en v0.5.9 – planning des mélangeuses VL sur la semaine (décisions de Kevin des 10 et 12/12/2026)
Réglage `melangeuse.vl_planning` : `semaine` (défaut) ; `jour` = calcul de la v0.5.6 (ci-dessous).
- **Règles** : mélangeuses chargées entre 9 h et 11 h, distribution entre 8 h 30 et 11 h 30 (heures proposées : `melangeuse.vl_heures_1`
  = `09:30,10:30,11:30` les jours à 1 mélangeuse, `melangeuse.vl_heures_2` = `09:30,10:30` les jours à 2 : la 2e juste après la 1re,
  `melangeuse.vl_ecart_2e_min` = 45) ; lundi, mercredi, vendredi (Plémy + prémix génisses, `melangeuse.jours_premix` = `1,3,5`) :
  une seule mélangeuse VL ; `melangeuse.vl_max_kg` (10 500 en v0.5.9 ; **10 000 depuis la v0.6.1**) par mélangeuse ; ≈ 3 % de refus (`melangeuse.vl_marge_refus_pct`).
- **Le moins de mélangeuses possible sur 7 jours**, puis le moins de vieille ration à l'auge (fonction pure `mel_planifier_`, testée dans
  `tests/melangeuse_planning_test.js`). La ration à l'auge est comptée en heures ; un jour à 1 mélangeuse utilise la réserve laissée par un jour à 2.
- **Appétit** (`mel_vlAppetit_`) mesuré entre deux refus VL : kg distribués ÷ (heures entre les refus − ration qui restait au 1er + ration qui reste
  au 2e) ; refus jetés = auge à 0. Secours : réglage `melangeuse.vl_appetit_kg_ms` (kg MS mangés par VL et par jour ; 23,7 le 12/12, bilan nutrition),
  puis distribué sur 3 jours (seulement entre 85 et 130 % de la ration de base), puis ration de base à 100 %. Kevin peut forcer un % (`pct_force`).
- **Ration à l'auge maintenant** (`mel_vlStockMaintenant_`) : dernier refus VL + ce qui a été distribué depuis − ce qui a été mangé.
  Distributions lues dans l'appli (`Chargements`, lignes « fin », `debut_distribution`) et dans l'ancienne feuille (`Historique rations`).
  Sans refus noté depuis 36 h : auge vide juste avant la 1re distribution des 30 dernières heures, puis distribué − mangé (estimation).
- **Auge déjà vide** avant la 1re distribution possible (ex. refus « plus rien » à 7 h) : on ne peut plus rien y faire, le planning de la semaine reste au minimum
  et affiche « Auge vide vers HH:MM, prochaine distribution prévue à HH:MM ». Une fois une mélangeuse faite, pas de 2e après 12 h (fin des heures + 30 min ; v0.5.10),
  sauf si Kevin demande 2 mélangeuses (`nb_melangeuses`).
- **Diagnostic** : fonction `melDiagnosticPlanning` dans l'éditeur Apps Script (lecture seule, résultat dans le journal d'exécution).
- **Prépa vêlage** (`mel_vlPrepa_`) : vaches en prépa (Horizon : colonnes du réglage `melangeuse.prepa_colonnes` ; sinon `melangeuse.prepa_vaches` ;
  sinon l'onglet « Prepa » de la feuille) × `melangeuse.prepa_kg_ms_vache` (10 kg MS de ration VL, Vitalac) ÷ % MS de la ration × `melangeuse.prepa_jours` (2),
  sur la 1re mélangeuse, tous les 2 jours. La tournée porte `autreLot` ; à la distribution, le chauffeur dit combien il en garde.
- **Chaque matin** : les refus VL (heures, photos) recalculent tout le planning, sans validation. `refus.enregistrer` (lot VL) renvoie `vl`.
- **± heures** (−1 h, +1 h, +2 h) : `melangeuse.vljour {ajustH}` (colonne `ajust_h` de `VL_jour`) ou `refus.ajuster` ; aperçu en direct sur le téléphone,
  enregistré avec « Préparer la mélangeuse ».
- **Tableau de décision** (`mel_vlTableau_`, kg MS / VL) : nutritionniste (onglet `Rations_nutritionniste` de la base : date, nutritionniste, lot, code, aliment,
  kg_ms_vl ; secours : colonne « VITALAC CONSEILLE » de Ration_100), choix de Kevin (Ration_100), réel des 5 derniers jours (Consommations_jour + ancienne feuille,
  sans doublon), prévu aujourd'hui (mélangeuses du jour), **conseil d'après les refus** (`mel_vlConseils_` : tri de la fibre, chauffe, bouses + rumination, écart au réel).
- **Remplacements** (`melangeuse.vl_remplacements`, JSON `{"A011": {"code": "A133", "aliment": "Foin broyé en big"}}`) : une ligne de Ration_100 comptée comme un autre aliment
  (le 12/12, le foin broyé est encore sur la ligne « Paille de blé »). **Alias** de l'ancienne feuille (`aliments.alias`, défaut `{"foin": {"code": "A133", "aliment": "Foin broyé en big", "ms": 88}}`).
- **Écran** (téléphone et ordinateur ≥ 1024 px, plus détaillé) : carte « Ration VL d'aujourd'hui », tableau de décision, ± heures, planning de 8 jours
  (« Reste » = ration encore à l'auge avant la distribution ; P = jour de Plémy), « Comment c'est calculé ». Bouton **« Préparer la mélangeuse »**.
- **Chargement** : temps de mélange **3 min** au minimum (`melangeuse.temps_melange_min`) ; photo de la pesée : **« J'ai lu 2 915 kg »** → ✅ C'est bon / ✏️ Non, je tape ;
  **⏸️ Stop** (mélangeuse éteinte) puis **▶️🚜 Je rallume et je continue ma ration** : chrono arrêté, pause notée à part (`pause_min`) ;
  distribution en 2 temps : **🚜 Je commence la distribution** puis **✅ J'ai fini de distribuer** (`debut_distribution`, `duree_distribution_min`) ;
  part gardée pour un autre lot (`autre_lot`, `autre_lot_kg`) → Consommations_jour (VL et PREPA, `joursLots`).
- Bandeau des refus : **« Il reste de la ration jusqu'à 10 h 51 »** (plus de « attends, ne charge pas avant »), avec l'heure de distribution du planning.
- Tests : `node tests/melangeuse_planning_test.js`, `node tests/melangeuse_semaine_gs_test.js`, `python3 tests/melangeuse_semaine_playwright.py`.

## Nouveau en v0.5.6 – ration VL calculée par l'appli, recalculée en direct (décisions de Kevin du 07/12)
Réglage `melangeuse.vl_calcul` : `appli` (défaut côté base) ou `feuille` (ancien fonctionnement : cibles de `Pesee_VL`).
- **Ration de base** = `Ration_100` de la feuille (kg brut / VL à 100 %). Kevin ne valide plus chaque jour : seulement quand il change la ration
  (dans la feuille). Plus de bandeau « valider avant 8 h 30 » pour la VL (`validation.etat = auto`).
- **% du jour** (même calcul que l'onglet « Réglage vache » de l'ancienne feuille) :
  vitesse = kg distribués hier ÷ vaches d'hier ÷ heures entre la 1re distribution d'hier (ou l'auge vide d'hier, si elle était plus tard) et
  l'**auge vide d'aujourd'hui** (heure donnée par les refus VL notés dans l'appli) ;
  besoin = vitesse × vaches du jour (Horizon, sinon feuille) × heures à couvrir (de l'auge vide, ou de la distribution si les refus sont jetés,
  jusqu'à la 1re distribution de demain) × (1 + marge de refus `melangeuse.vl_marge_refus_pct`, 3 %).
  Sans refus notés : ration provisoire (vitesse d'hier sur 24 h), recalculée dès que les refus arrivent (la page se recharge toute seule toutes les 2 min hors chargement).
  Hors de 85–130 % : avertissement ; borné à 60–150 % ; Kevin peut forcer le % (réglage du jour).
- **Distribution d'hier** : journées VL de l'appli (`Chargements`, lignes « fin », nouvelle colonne `animaux`) et de l'ancienne feuille (onglet `Historique` :
  kg brut/VL × bovins, colonne « Distribution » = 1re mélangeuse) ; même jour dans les deux = on additionne (une mélangeuse dans chaque).
  Corrigeable dans l'appli (« Hier : % vraiment distribué », « heure de la 1re distribution »).
- **Rythme** : le jour du prémix génisses + Plémy revient tous les N jours (N = « Ration à distribuer pour » de « Réglages génisses ») à partir du dernier
  prémix connu (appli ou `Historique rations` de la feuille ; secours : réglage `melangeuse.premix_ref` = AAAA-MM-JJ).
  Jour prémix : 1 seule mélangeuse VL, au plus `melangeuse.vl_max_kg`. Autres jours : 2 mélangeuses si le besoin dépasse ce plafond ;
  la veille d'un jour prémix, on charge en plus ce qui manquera le lendemain (« avance pour demain »).
  Partage : moitié-moitié, mélangeuse 1 au moins jusqu'à l'heure de la mélangeuse 2, chaque mélangeuse sous le plafond (`melangeuse.vl_max_kg` au plus depuis la v0.6.1 ;
  avant, `melangeuse.vl_max_ajuste_kg`).
- **Mélangeuse 2 = besoin du jour − ce que la mélangeuse 1 a vraiment chargé**, aliment par aliment, qu'elle ait été faite dans l'appli ou dans l'ancienne
  feuille (`Historique rations`, lot « Vaches laitières »). Un chargement de l'appli pas terminé n'est compté qu'après 45 min sans pesée (oubli de « fini »).
- **Heures** (onglet `VL_jour` de la base, action `melangeuse.vljour`) : distribution de la mélangeuse 1, de la mélangeuse 2, 1re distribution de demain,
  nombre de mélangeuses (automatique ou 1 / 2 / 3), % forcé (Kevin seul), corrections d'hier. « auto » remet le calcul. Défauts : réglages
  `melangeuse.vl_heure_mel1`, `melangeuse.vl_heure_mel2`, `melangeuse.vl_heure_demain`.
- **Ordre de chargement** : bouton « Changer l'ordre » (flèches ↑ ↓), gardé dans l'onglet `Ordre_chargement` (action `melangeuse.ordre`) et repris les fois suivantes ;
  ordre de base : paille, minéral, mélange céréales, herbe, correcteur, maïs Plémy, maïs.
- **Recalcul en direct pendant le chargement** : un aliment chargé au-delà de sa tolérance (trop) → les aliments RESTANTS augmentent dans la même proportion
  (ration équilibrée) ; le total ne dépasse pas `plafondMax` (réglage `melangeuse.vl_max_ajuste_kg`, 11 000 kg par défaut : le seul cas au-dessus de 10 000 kg),
  puis il est gardé. Trop peu : message « ajoute environ … » (inchangé).
  Pendant un chargement, la tournée est figée sur le téléphone (un recalcul ne la change pas).
- Sortie de `melangeuse.plan` : `vl` (tout le calcul, affiché dans la carte « Ration VL du jour ») et tournées `VL` / `VL1`, `VL2`… avec `calcul: "appli"`,
  `faitAilleurs` pour une mélangeuse déjà faite. Prémix et Plémy : toujours lus dans la feuille.
- La feuille mélangeuse reste en **lecture seule** (lus en plus : `Historique`, `Historique rations`). Tests : `node tests/melangeuse_vl_gs_test.js`,
  `python3 tests/melangeuse_vl_playwright.py`.

## Nouveau en v0.5
- **Prêt pour mardi 08/12** (Kevin fait les refus ET la mélangeuse) : chauffeur et rôles lus dans `roles_planning.json` ; formats acceptés : `{jours: {date: {role: [prénoms]}}}`,
  `{jours: [{date, …}]}`, dates à la racine, `[{date, …}]`, rôles sous `roles`, noms de rôle avec accents (« Mélangeuse »), prénoms en texte (« A et B », « A, B ») ou objets `{prenom}`.
  Kevin chauffeur voit « Tu n'as pas encore validé la ration » + bouton « Valider la ration ».
- **Ration du jour calculée** (`mel_rationDuJour_`, Kevin seulement dans `melangeuse.plan › rationJour`) : feuille, puis
  1. effectif VL d'Horizon (export du jour, 3 jours au plus ; colonne réglage `melangeuse.effectif_colonne`, défaut « Bréhand – Vache en lait ») : cibles VL × Horizon ÷ feuille ;
  2. MS récentes : la dernière MS de l'appli (pesée d'un salarié ou saisie de Kevin) plus récente que l'analyse de la feuille, de moins de 14 jours (`melangeuse.ms_valide_jours`)
     et différente d'au moins 0,5 point : mêmes kg de MS, kg brut × MS feuille ÷ MS nouvelle (écart > 5 points : « à vérifier ») ;
  3. refus : la ration VL s'ajuste au chargement (R13, inchangé).
  Rien n'est écrit dans la feuille mélangeuse (lecture seule).
- **Valider** : si la ration calculée change quelque chose, deux boutons « Valider la ration calculée » / « Valider la feuille ». Calculée validée → `plan_json.choix = calculee` :
  c'est elle que le chauffeur charge ce jour-là (et la « ration de la veille » du lendemain). Seul Kevin valide.
- **`mel_rationValidee_()`** : dernière ration validée par lot (animaux, kg brut/jour par code) → module Stocks (jours restants).
- **Écran « Ration »** (module `ration`, déclaré dans `modules/melangeuse.js`, ordinateur) : rôle `kevin` ; un nutritionniste seulement si Kevin coche « ration » pour lui (Administration › Droits).
  - Ration du jour (Kevin) : effectif feuille / Horizon, changements, MS des fourrages avec « Nouvelle MS (%) » → recalcul, ration de base par VL (kg brut feuille / calculé), validation.
  - Propositions : nutritionniste (ou Kevin) propose des kg de MS par animal et par jour pour un lot ; comparaison avec la ration actuelle (VL : Ration_100 ; autres lots : tournées du jour).
    Un nutritionniste ne voit que les siennes. Commentaire avec un prix refusé. **Seul Kevin** accepte / refuse / « à revoir » (message à l'auteur).
    Acceptée = à reporter par Kevin dans la feuille mélangeuse. Identifiant `P-AAAAMMJJ-XX-NN` (même n° que `Cout_propositions` de la Partie Kevin : le coût n'est montré qu'à Kevin, dans sa partie).
  - Actions : `ration.etat`, `ration.ms` (Kevin), `ration.proposer` (Kevin, nutritionniste), `ration.decider` (Kevin) ; onglet `Propositions_ration`
    (horodatage, id, date, prenom, role, lot, statut, ration_json, commentaire, decide_par, decide_le, decision_commentaire). `MS_fourrages` gagne une colonne `source`.

Aucun prix dans ce module. Aucune donnée de la ferme dans le code, les docs ou les tests (démo et tests : valeurs fictives).
Les vraies valeurs vont dans les réglages de la base et dans les propriétés du script.

La ration est lue dans la feuille mélangeuse en service (identifiant dans la propriété de script `MEL_SHEET_ID`, jamais dans le code), en **lecture seule** : `SpreadsheetApp.openById(...)` puis `getValues()` / `getDisplayValues()` seulement. Le test `tests/alim_gs.test.js` le vérifie : toute écriture lève une erreur.

## Décisions de Kevin appliquées (06/12)

| Réf. | Décision | Dans l'appli |
|---|---|---|
| R3 | Temps de chargement et de mélange de référence = médiane des temps réels sans les extrêmes (10 % haut et bas) | `alim_medianeTronquee_` + `mel_tempsReference_` (voir plus bas) |
| R7 | Chauffeur du jour = planning de Kevin | adaptateur en lecture seule (voir « Planning ») ; repli sur le choix manuel |
| R8 | Validation au plus tard 8 h 30, sinon ration de la veille ajustée aux refus | `melangeuse.heure_limite = 08:30` ; ration de la veille + ajustement aux refus |
| R9 | Tolérance ±5 % pour les petits ingrédients (minéral, additifs) | `melangeuse.tolerance_petits_pct = 5` ; petit = cible < 100 kg, additif d'un lot, ou code listé |
| R11 | Temps de mélange imposé : 5 min | compte à rebours, bouton bloqué jusqu'à la fin |
| R12 | L'écran de pesée affiche le NET : tare à chaque ingrédient | `melangeuse.lecture = net` ; « Fais la tare (zéro), puis charge : l'écran doit afficher X kg net » |
| R13 | Si les refus VL finissent à une autre heure, la ration s'ajuste toute seule | `melangeuse.ajuster_refus = oui` |
| R14 | Bouses notées le matin par le salarié des vaches ; à défaut le chauffeur | onglet Bouses (qui doit le faire) + rappel au chauffeur avant de charger |

## Ce que fait le module (maquette Melangeuse)

### Chargement (le chauffeur)

- Une puce par tournée : VL (une par mélangeuse si la ration en demande plusieurs), prémix génisses et taries, génisses gestantes.
- **Chauffeur du jour** et d'où il vient : « (planning) », « (choisi aujourd'hui) » ou « (comme hier) ». Bouton « C'est moi ». Kevin peut choisir n'importe qui.
- **Bandeau de validation** : validée ; en attente (avant 8 h 30) ; « pas de validation avant 8 h 30 : ration de la veille, ajustée aux refus » ; ou « attends le feu vert » si Kevin règle `attendre`.
- **Bandeau des refus** : « Attends : ne charge pas avant 10 h 00 » ou « Prépare maintenant », avec qui l'a saisi et à quelle heure.
- **Bouses pas encore notées** : rappel au chauffeur, avec le nom du salarié des vaches du planning, et un bouton « Noter les bouses » (R14).
- **Ration ajustée aux refus (VL)** : facteur = heures à couvrir d'après les refus ÷ heures à couvrir de la feuille. Appliqué tout seul (R13), et noté (`facteur_refus`, `note_refus`).
- **Chrono**, « Habituel : chargement X min · mélange Y min » (médianes).
- **Plan de chargement** dans l'ordre imposé : `#`, aliment, cible kg, pesé kg.
- **Ingrédient en cours** :
  - « Fais la tare (zéro), puis charge : l'écran doit afficher X kg net » (R12) ;
  - photo de l'écran de pesée (`ctx.photoEtape`, `lireChiffre: true`, `exemples: 'ecran_pesee'`, presque obligatoire) ; le chiffre lu remplit la case et reste corrigeable ;
  - écart à la cible : voir « consignes et écarts acceptés » en haut ;
  - « Pas chargé (0 kg) », avec confirmation.
- **Temps de mélange** imposé (5 min) : compte à rebours, bouton bloqué jusqu'à la fin.
- **Distribution** : étapes à cocher, puis « Distribution finie » → écriture des consommations.
- **Hors réseau** : le chargement en cours est gardé sur le téléphone (`localStorage`, `arvorik_mel_v03`, sans prix).

### Bouses (3 niveaux)

- En haut : « À noter par <salarié des vaches> (salarié des vaches). S'il ne l'a pas encore fait, le chauffeur de la mélangeuse le fait. »
- Photo presque obligatoire, galerie `bouses` ; l'image choisie remplit la réponse (`choixExemple.reponse.bouses`).
- Liquides / Normales / Dures, pour les VL ou la prépa.

### MS

- Jours de MS : réglage `melangeuse.ms_jours` (le responsable d'élevage les cale avec le planning, au moins 1 fois par semaine, R10).
- Pesées en grammes : récipient vide, avec le frais, avec le sec ; MS calculée, écart avec la MS en vigueur (rouge au-delà de 3 points).

### Valider (Kevin, au plus tard 8 h 30)

- Proposition du jour (règles de Kevin : bouses + rumination), effectif, % du jour, ration de base, kg à charger par tournée.
- Valider / Modifier / Refuser, avec un commentaire. La validation garde une photo du plan (`plan_json`) : c'est la « ration de la veille » du lendemain.

## Temps de référence (R3)

- **Fonction réutilisable** `alim_medianeTronquee_(valeurs, pct)` (Melangeuse.gs) : retire `pct` (0,10) des valeurs en haut et en bas (arrondi à l'entier inférieur), puis prend la médiane. Les vides et les textes sont ignorés.
- `mel_tempsReference_()` → `{VL: {chargement, melange, n, source}, PREMIX: …, PLEMY: …}` :
  1. médiane tronquée de l'historique de la base (onglet Chargements, lignes `fin`, `duree_chargement_min` et `duree_melange_min`, 60 derniers jours) dès qu'il y a au moins 8 mesures ;
  2. sinon les réglages `melangeuse.ref_chargement_<tournée>_min` et `melangeuse.ref_melange_<tournée>_min` (valeurs tirées de l'ancienne feuille mélangeuse, mises dans la base par Claude Arvorik ; fichier de travail hors dépôt) ;
  3. sinon 20 min de chargement et le temps de mélange imposé.
- Chargement = du début du chargement au dernier aliment. Mélange = du dernier aliment à « Mélange fini ».
- Réglages : `melangeuse.ref_jours` (60), `melangeuse.ref_min_mesures` (8), `melangeuse.ref_pct_retire` (10).
- Ces temps servent aux refus (« ne charge pas avant ») et s'affichent au chauffeur.

## Planning de Kevin : chauffeur et rôles du jour (R7)

L'appli planning hebdomadaire de Kevin est une page web statique. Elle reste telle quelle : **l'appli ferme ne fait que la lire** (GET), jamais d'écriture.

- **v0.4.1 (choix de Kevin, 06/12)** : source préférée = fichier Drive **`roles_planning.json`** (format ci-dessous), réécrit par la conversation du planning hebdomadaire à chaque modification, dans le dossier « Planning hebdomadaire ». La base le lit avec DriveApp : aucune requête vers le site du planning. Ordre : propriété `PLANNING_FICHIER` (identifiant Drive) → fichier trouvé par son nom (le plus récent) → `PLANNING_URL`.
- Propriété de script **`PLANNING_URL`** (secours, jamais dans le code) = adresse de la page du planning, ou d'un fichier `roles.json` (format ci-dessous).
- `mel_planningRoles_(date)` lit la page (cache 10 min) et renvoie `{roles: {melangeuse: [...], refus: [...], vaches: [...]}, source}`.
- **Page HTML actuelle** : la page contient déjà, sur une ligne chacune, les constantes JavaScript `J14` (les 14 dates à partir du lundi), `TACHES` (familles de tâches : `{k, jours: [{d, qui, t}]}`) et `USAGES` (engins : `{e, d, qui, t, f}`). L'adaptateur en tire les rôles du jour :
  - réglage `planning.roles` (JSON) : pour chaque rôle, les familles, les mots du texte et les engins qui le désignent. Défaut :
    `{"melangeuse": {"familles": ["melangeuse"], "mots": ["melangeuse"]}, "refus": {"familles": ["refus"], "mots": ["refus"]}, "vaches": {"familles": ["vaches", "traite", "astreinte"], "mots": ["traite"]}}` ;
  - prénoms : rapprochés de ceux de l'appli sans les accents, ou par le réglage `planning.alias` (JSON `{"Nom dans le planning": "Prénom dans l'appli"}`).
- **Ordre pour le chauffeur** : choix fait aujourd'hui dans l'appli (échange de dernière minute) → planning → dernier choix (« comme hier »).
- **Repli** : sans `PLANNING_URL`, si la page ne répond pas ou n'est pas reconnue, l'appli garde le choix manuel. L'erreur est rendue dans `planningErreur` (vue de Kevin).
- **Messages au chauffeur** : les refus envoient le message directement au prénom du chauffeur du jour. En plus, `mel_planningSynchro()` peut être lancée par un déclencheur horaire (chaque matin vers 5 h) : elle recopie le chauffeur du planning dans le réglage du socle `messages.chauffeur_du_jour`.
- Première exécution : Google demande l'autorisation « se connecter à un service externe » (UrlFetchApp).

### Format `roles.json` (à ajouter à l'appli planning si on veut une source plus sûre que la page)

```json
{"version": 1,
 "jours": {
   "2026-12-08": {"melangeuse": ["Prénom"], "refus": ["Prénom"], "vaches": ["Prénom", "Prénom"]},
   "2026-12-09": {"melangeuse": ["Prénom"]}
 }}
```

- Une entrée par date (AAAA-MM-JJ), un tableau de prénoms par rôle (le premier = le principal). Un prénom seul (texte) est accepté.
- **À ajouter dans l'appli planning** (par la conversation qui la tient, pas ici) : dans `planning_web.py`, au moment de construire `index.html`, écrire aussi `roles.json` à côté, à partir des tâches de la semaine (`toutes_taches` + `analyse`) : date = `LUNDI + n° du jour` ; rôle `melangeuse` = famille `melangeuse` ; rôles `refus` et `vaches` = deux nouvelles familles `refus` et `vaches` à poser dans `TAGS` (aujourd'hui, ces tâches n'ont pas de famille dédiée : l'adaptateur les reconnaît aux mots du texte). Mettre `roles.json` dans le même zip que `index.html` au déploiement. Puis régler `PLANNING_URL` sur `<adresse du planning>/roles.json`.

## Lecture de la feuille mélangeuse (Melangeuse.gs, en cache 2 min)

| Onglet | Ce qui est lu |
|---|---|
| Réglage vache | Vaches à la traite, auge vide vers, distribution, demain à, heures à couvrir, % retenu, bouses, rumination. Heures lues en texte affiché. |
| Ration_100 | Aliment, % MS, kg MS et kg brut, code (colonne K) |
| Pesee_VL | Blocs « MELANGEUSE n sur N » : cible = **CIBLE NET** (colonne B) de chaque mélangeuse ; secours : « Prévu total (technique) » (K) ÷ nombre de mélangeuses |
| Réglages génisses | Jours, lots (bovins, kg MS, prémix du lot, code), composition, additifs par lot, ordre de la tournée |
| Réglage Plémy | Génisses, jours couverts, aliments et « kg à charger » |
| Analyse MS | MS en vigueur, date, alerte, code |

v0.4 corrige la lecture de `Pesee_VL` : la colonne K est le total de la journée, pas celui d'une mélangeuse. Avec 2 mélangeuses, la v0.3 comptait la journée deux fois.

Codes ferme : colonne Code de la feuille. Secours : réglage `melangeuse.codes_secours` (JSON `{"nom de l'aliment en minuscules": "A123"}`). Personnes proposées : celles du socle (onglet Personnes).

## Onglets écrits dans la base de la ferme

**Chargements** : une ligne `type = aliment` par pesée, une ligne `type = fin` par tournée. Colonnes :

- `horodatage`, `date`, `heure`, `type`, `id_chargement` (`<id>#<ordre>` ou `<id>#fin`), `tournee`, `chauffeur`, `ordre` ;
- `code_ferme`, `aliment`, `code_lot`, `cible_kg`, `lu_photo_kg`, `saisi_kg`, `lecture` (net / total), `pese_net_kg` ;
- `ecart_pct`, `tolerance_pct`, `hors_tolerance`, `corrige`, `photo`, `raison_sans_photo`, `exemple_choisi` ;
- `ration` (validée / veille / pas encore validée) ;
- `debut`, `fin_chargement`, `fin_distribution`, `duree_chargement_min`, **`duree_melange_min`** (v0.4), `duree_totale_min`, `facteur_refus`, `note_refus`, `etapes`.

**Consommations_jour** (format de la Partie Kevin, sans prix) : `date`, `code_lot`, `lot`, `code_ferme`, `aliment`, `kg_brut_charge`, `jours_couverts`, `kg_brut_jour`, `ms_pct`, `kg_ms_jour`, `animaux`, `kg_brut_animal_j`, `id_chargement`, `tournee`, `source`, `date_maj`.

**Autres onglets** : Plans validés, Chauffeur du jour, Bouses, MS_fourrages (colonnes inchangées depuis la v0.3).

**Photos** : Drive « Arvorik – photos appli / Mélangeuse ». Une pesée ou une fin renvoyée deux fois n'est écrite qu'une fois.

## Réglages

| Clé | Défaut | Origine |
|---|---|---|
| `melangeuse.heure_limite` | `08:30` | R8 |
| `melangeuse.sans_validation` | `veille` | R8 ; autre valeur : `attendre` |
| `melangeuse.temps_melange_min` | 5 | R11 |
| `melangeuse.consignes_chargement` | vide (défauts du code) | Kevin, 01/01/2027 : consignes et écarts acceptés par aliment |
| `melangeuse.lecture` | `net` | R12 ; `total` si la pesée affiche le cumul |
| `melangeuse.tolerance_pct` | 2 | proposé |
| `melangeuse.tolerance_petits_pct` | 5 | R9 |
| `melangeuse.petits_kg` | 100 | petit ingrédient = cible sous 100 kg |
| `melangeuse.petits_codes` | vide | codes toujours « petits » |
| `melangeuse.ajuster_refus` | `oui` | R13 ; `proposer` ou `non` |
| `melangeuse.ms_jours` | `1,4` | R10 (0 = dimanche) |
| `melangeuse.photos` | `presque` | `presque` / `oui` / `non` |
| `melangeuse.ref_chargement_<tournée>_min`, `melangeuse.ref_melange_<tournée>_min` | vide | R3, valeurs de départ (tournée en minuscules : `vl`, `premix`, `plemy`) |
| `melangeuse.ref_jours`, `melangeuse.ref_min_mesures`, `melangeuse.ref_pct_retire` | 60, 8, 10 | R3 |
| `melangeuse.codes_secours` | `{}` | codes ferme de secours |
| `planning.roles`, `planning.alias` | voir plus haut | R7 |
| `melangeuse.vl_max_kg` | 10 000 | v0.6.1 : kg au plus par mélangeuse VL dans tous les calculs (avant 10 500) |
| `melangeuse.vl_max_ajuste_kg` | 11 000 | v0.6.1 : seulement après une erreur de chargement (aliment trop chargé) |
| `melangeuse.vl_heure_min` | `07:30` | v0.6.1 : 1re distribution au plus tôt (avertissement de la page « Avant la mélangeuse ») |

Propriétés de script : `MEL_SHEET_ID` (obligatoire), `PLANNING_URL` (planning), `MEL_DOSSIER` (créée seule).

## Actions (Apps Script)

`melangeuse.plan`, `melangeuse.valider` (Kevin), `melangeuse.chauffeur`, `melangeuse.pesee`, `melangeuse.fin`, `melangeuse.bouses`, `melangeuse.ms` → `mod_melangeuse_<action>_(u, p)`.
`plan` renvoie aussi `chauffeurSource`, `roles`, `rolesSource`, `tempsRef`.

Fonctions pour les autres fichiers : `mel_chauffeurDuJour_()`, `mel_chauffeurInfo_()`, `mel_tempsReference_()`, `mel_rationJourParLot_()`, `alim_medianeTronquee_()`, `mel_planningRoles_()`, `mel_planningSynchro()` (déclencheur).

## Besoins du socle

Voir `docs/demandes_socle_v04.md`.

## Ce qui reste

- Recalage automatique des cibles après un écart (la feuille fait compenser le dernier aliment ; ici l'ajout est conseillé).
- « Sorti réellement » par lot du prémix : pas encore pesé (la répartition suit le prévu).
- Plessala : pas de tournée.

## Tests

- `node --check modules/melangeuse.js`
- `node tests/alim_regles.test.js` : réglages par défaut (8 h 30, 5 min, net, ±5 %), bandeau, facteur des refus, répartition.
- `node tests/melangeuse_avant_test.js` et `python3 tests/melangeuse_avant_playwright.py` : v0.6.1 (10 t, page « Avant la mélangeuse »).
- `node tests/alim_gs.test.js [export.json]` : feuille fictive par défaut (`tests/alim_feuille_fictive.js`) ; avec un export réel (hors dépôt), mêmes contrôles. Médiane tronquée, temps de référence (réglage puis historique), adaptateur du planning (page HTML, `roles.json`, panne → choix manuel, GET seulement), pesées en net, durée de mélange, consommations, aucune écriture dans la feuille mélangeuse.
- `python3 tests/alim_demo.py <dossier>` : parcours complet dans Chrome sans écran (390 × 844), captures `alim_*.png`.
