# Arvorik – appli de la ferme (v0.7.4)

Appli à installer sur le téléphone (PWA) pour la SCEA Ferme d'Arvorik : refus, mélangeuse, stocks, santé, veaux,
reproduction, carnet GNR, et la Partie Kevin (lue à la demande, jamais gardée).

- **Données** : aucune dans ce dépôt (dépôt public). L'appli lit et écrit la base Google Sheets par une API Apps Script
  (`apps-script/`). Connexion : code à 6 chiffres donné par Kevin (v0.6.7), ou reçu par mail (v0.4) → téléphone reconnu. Aucun prix, aucun mot de passe, aucune clé, aucun identifiant
  de fichier dans le code : les identifiants sont des propriétés de script. La base santé, les images de comparaison et les
  photos des salariés restent dans Drive et passent par l'API.
- **Mode démo** : `?demo=Kevin`, `?demo=Matteo`, `?demo=Xavier`, `?demo=Elise`, `?demo=Vitalac` (ou `config.js` sans adresse d'API).
  Rien n'est enregistré ; les chiffres et les numéros d'animaux de la démo sont inventés.
- **Contrat des modules** : `docs/socle.md` ; chaque module a sa page `docs/<module>.md`.
- **Tests** : `node tests/*.js` (dont `auth_journal_gs_test.js` : connexion par code mail, historique ; `journee_gs_test.js` : Ma journée, consignes, équipe, semaine de test, résumé du matin), `python3 tests/test_socle.py`, `python3 tests/parcours_demo.py` (parcours complet, 390 × 844 et ordinateur), `python3 tests/repli_v04_playwright.py` (appli v0.5 avec une base encore v0.4), `node tests/rapports_gs_test.js` et `python3 tests/rapports_playwright.py` (Rapports, v0.5.1), `python3 tests/bovins_v053_playwright.py` (Bovins à consulter, diagnostic guidé, refus en heures, v0.5.3), `node tests/kpi_gs_test.js`, `node tests/kpi_calc_test.js` et `python3 tests/kpi_playwright.py` (Accueil Arvorik, v0.5.4–0.5.5), `node tests/melangeuse_vl_gs_test.js` et `python3 tests/melangeuse_vl_playwright.py` (ration VL calculée par l'appli, v0.5.6).
- **Installer** : iPhone, Safari › Partager › « Sur l'écran d'accueil » ; Android, Chrome › ⋮ › « Installer l'application ».

Journal des versions
- v0.7.4 (02/01/2027) : téléphone SEUL (aucun fichier `.gs` changé, le serveur reste en 0.7.3). Pour le salarié : barre du bas Menu · Refus · + · Bovins · Assistant ; « + » en gros boutons (Bouses, Matière sèche, Vache à signaler, Inventaire, Consigne avec photo, selon ses droits) ; la Mélangeuse s'ouvre sur de gros boutons (VL ou VL 1 / VL 2, Prémix, Plémy) avec les kilos et l'heure, un toucher ouvre le premier aliment ; Bouses et Matière sèche ont leur écran à eux, dans le menu. Pour Kevin : les mêmes boutons, et « Contrôle » en dessous (Préparer, Avant la mélangeuse, Commande, Détail du jour, Valider quand une ration attend), pour lui seul ; « La semaine » est dans Ration, sans les messages urgents. Un chargement commencé en 0.7.3 se finit en 0.7.4. Retour arrière : remettre les fichiers du téléphone de la 0.7.3 avec le numéro SUIVANT (0.7.5), jamais 0.7.3 ; rien à faire sur le serveur.
- v0.7.0 (01/01/2027) : téléphone ET serveur (fichiers `.gs` neufs et remplacés, ordre de pose dans le rapport de mise en ligne ; `Api.gs` d'abord). Refonte des rations : un seul moteur de calcul, ration de référence et matière sèche retenue dans l'appli, « Préparer » (taille, heure, demande dictée ou tapée), « Je charge » qui recalcule sous contraintes (10 000 kg préparés, 11 000 au plus après une erreur, jamais de report), part nord / sud, « Partager », prémix et Plémy, effectifs de chaque lot, historique, bilan de la semaine ; au-dessus de la 0.6.7 (entrée par code, inventaires, santé). Sans ration enregistrée dans l'appli, l'ancienne feuille sert et l'écran le dit.
- v0.6.7 (31/12/2026) : téléphone ET serveur (19 fichiers `.gs`, `Api.gs` D'ABORD, puis une seule nouvelle version du déploiement). (1) Entrée par un code donné par Kevin (Administration › Personnes › « Faire entrer » ; 6 chiffres, 15 min, une seule fois), mail et ancien lien en secours ; carte « Ta mélangeuse est prête » pour le chauffeur du jour (« Commencer » ouvre la page, rien ne démarre tout seul) ; écran « La semaine » (Kevin et responsables) ; une saisie gardée ne part que sous le nom de son auteur ; les textes reçus restent des textes dans les feuilles ; GNR s'ouvre pour les salariés. (2) Inventaires à la main des aliments et des médicaments, question « Ce camion était-il déjà dans le silo ? » (onglet `Stocks_camions`, créé à la première réponse). (3) Santé « l'appli ne trompe plus » : carte incomplète sans dose ni délai, jamais la veine pour un salarié, « Bovins à consulter » datée, un seul URGENT de troupeau par relevé avec toutes les vaches. Les écrans de l'auge et la prépa du box 3 (0.6.6) ne changent pas. Retour arrière : `git revert` de la 0.6.7 (commande exacte dans le rapport de mise en ligne) et version précédente du déploiement ; les lignes, colonnes et onglets ajoutés restent. Détails : `docs/socle.md`, `docs/stocks.md`, `docs/pharmacie.md`, `docs/sante_v6.md` § 17.
- v0.6.6, suite (31/12/2026) : téléphone ET serveur (Melangeuse.gs ; Prepa.gs et Moteur.gs, fichiers neufs). Prépa vêlage du box 3 : mode daté par box, recette datée lue dans la base (action `prepa.recette`, Kevin seul), durée ½ à 2 jours (2 au départ), kilos de ration, de paille et de ZeoBooster. « Avant la mélangeuse » montre les vaches de chaque box, avec la date et la source (onglet `Effectifs_jour`, sinon les cases du passage du matin), et tout le monde peut les corriger. Mode, recette ou nombre absent : 0 kg, et c'est dit. Le réglage `melangeuse.prepa_mode` ne sert plus.
- v0.6.6 (28/12/2026) : téléphone ET serveur (Auge.gs, fichier neuf). Deux écrans : « Refus jetés » et « Nettoyage du lundi » (jeté et reste à l'auge, nord et sud), avec « Annuler » ; sans réseau, la saisie reste sur le téléphone et part après. Les 2 onglets de la base se créent à la première saisie ; les mélangeuses ne changent pas. Retour arrière : `git revert` du commit, serveur : version précédente du déploiement ; les lignes déjà notées restent.
- v0.6.5 (28/12/2026) : téléphone ET serveur (Melangeuse.gs seul). Prépa vêlage arrêtée : tant que le réglage `melangeuse.prepa_mode` est absent, plus aucune part « prépa » n'est prise sur la mélangeuse des vaches, et l'écran le dit (« Prépa arrêtée »). `vl` remet le comportement d'avant. Retour arrière : `git revert` des 2 commits, serveur : version précédente du déploiement et ancien `Melangeuse.gs`.
- v0.6.8 (26/12/2026) : téléphone ET serveur (un fichier `.gs` NEUF à ajouter au projet : `Prepa.gs` ; Api.gs, Commande.gs, Journee.gs, Melangeuse.gs et Refus.gs changés). « Auge 6 h » : 4 photos, ce qu'il reste, « ça chauffe » ; dans « Ma journée », et compté (estimé) dans la mélangeuse (`docs/auge.md`). Prépa du box 3 : nombre de vaches compté par Kevin ou le responsable, ration gardée pour 2 jours, puis paille et ZeoBooster après les vaches ; pas de nombre : rien n'est gardé, et c'est dit (`docs/prepa.md`).
- v0.6.7 (26/12/2026) : téléphone ET serveur (deux fichiers `.gs` NEUFS à ajouter au projet : `Commande.gs`, `Lecteur.gs` ; Api.gs et Melangeuse.gs changés). Écran « Mélangeuse » de Kevin (préparer, envoyer au chauffeur, il a plu, heures, déclarer) ; un poids bien lu se garde tout seul (1 toucher par aliment), 2e lecteur en cas de doute, relecture à la fin ; « Commencer » redemande le plan ; aliments déjà chargés sans photo : kilos prévus, « déclaré ».
- v0.6.6 (26/12/2026) : téléphone ET serveur (Api.gs, et tous les fichiers `.gs` qui écrivent dans une feuille : à mettre en ligne ensemble). Entrée par un code donné par Kevin (Administration › Personnes › « Faire entrer » ; 6 chiffres, 15 min, une seule fois), mail et ancien lien en secours. Carte « Ta mélangeuse est prête » à l'ouverture, pour le chauffeur du jour. Écran « La semaine » (Kevin et responsables) : mélangeuses pesées, déclarées ou reprises, et messages urgents : lus, pas lus, pas encore l'appli. Une saisie gardée sur un téléphone ne part que sous le nom de la personne qui l'a faite : celles d'une autre personne restent, l'écran le dit, Kevin peut les lire dans « Cette appli ». Les textes reçus restent des textes dans les feuilles (écritures protégées, santé et veaux compris). Les écrans santé et veaux ne changent pas. L'écran GNR s'ouvre pour les salariés. Aucun onglet ni colonne de plus.
- v0.6.4 (25/12/2026) : téléphone ET serveur (Melangeuse.gs, Api.gs). « Je charge » en liste : aliments dans n'importe quel ordre, toujours 2 touchers par aliment, corriger ou annuler une pesée jusqu'à « Terminé » (action `melangeuse.corriger`, qui ajoute une ligne et n'efface rien). Trop d'un aliment : proportions gardées, le reste monte jusqu'à 10 500 kg (au lieu de 11 000), écran « avant → après », Kevin prévenu si l'équilibre n'est pas possible ; petit écart : noté, rien n'est recalculé. Fin de chargement : état de l'auge en un toucher. Chargements : colonnes `marque`, `origine`, `auge_avant`, `auge_chauffe` ajoutées à la fin. Écran « Tableau » : lit la feuille mélangeuse en service (plus la vieille copie de la base) et affiche sa date. Livrée avec la v0.6.3.
- v0.6.3 (25/12/2026) : téléphone seulement. Pesée : un ancien chiffre ne revient plus après une photo illisible, « Je lis la photo… » pendant la lecture, poids marqué « lu », « tapé » ou « tapé, sans photo », photo gardée dès qu'elle est prise, « Mélangeuse de 10 t » avec confirmation et annulation. File d'attente : une saisie refusée par le serveur reste sur le téléphone, « À corriger ». Refus : brouillon par lot, état vrai sans réseau (« Gardé sur le téléphone, pas encore parti »), et l'assistant donne la même consigne que l'écran Refus pour chaque lot.
- v0.6.2 (25/12/2026) : le téléphone n'appelle plus `sante.choix`, qui échouait à chaque fois. « Signaler » (v0.5) et « Veau malade »
  montrent le produit « retenu » de la fiche, comme quand l'appel échouait ; un ancien choix gardé sur le téléphone est effacé.
  Le serveur ne change pas (API 0.6.1). Tests : `python3 tests/sans_choix_playwright.py`, `python3 tests/maj_version_playwright.py`.
- v0.6.1 (20/12/2026, « Note globale partie 3 » de Kevin) : **Messages** : une seule porte, le bouton du bas « Messages (N) » ;
  plus de résumés automatiques ; il reste les messages des personnes et les alertes urgentes (vache qui se dégrade, stock de médicament
  sous le minimum). **Cartes d'attention santé** en une ligne (« Suspicion mammite · arrière gauche · grave »), cause écrite tout de suite
  (retard au robot, fraîche vêlée). **Trois boutons** sur chaque vache : Diagnostic, Note ou vocal, Autre (réforme : diagnostic arrêté,
  alertes coupées, délai viande qui bloque le départ) ; une vache qui s'aggrave revient avec les températures rectale et vaginale
  obligatoires. **Assistant** : les notes et les vocaux sont compris par Claude (API ; la clé est une propriété du script, jamais dans le
  code) ; il ne donne jamais de produit, de dose ni de délai ; sans réponse, la note est gardée et personne n'est bloqué ; coût du mois
  dans « Cette appli » (Kevin et Xavier). **Mélangeuses** : 10 000 kg au plus dans les calculs (11 000 kg seulement après une erreur de
  chargement), page « Avant la mélangeuse », bouton « Mélangeuse de 10 t », 2e mélangeuse « à la suite » ou « à l'heure que je choisis ».
  Décisions de Kevin du 20/12 à 21 h : réformée = alertes coupées, retour seulement si elle s'aggrave ; note grave = diagnostic
  obligatoire jusqu'à ce qu'il soit fait ; rumination effondrée = 65 % de la normale ou moins. Tests : `node tests/fusion_v061_gs_test.js`,
  `attention_gs_test.js`, `assistant_api_gs_test.js`, `messages_v061_gs_test.js`, `melangeuse_avant_test.js` et leurs tests Playwright.
- v0.6.0 (20/12/2026, chantier « santé v6 », détail : `docs/sante_v6.md`) : le module **Santé** reçoit l'encyclopédie santé v6 À CÔTÉ de
  l'ancien écran. Elle s'ouvre par le réglage `sante.v6.ouvert_pour` (Kevin ; Xavier d'abord, puis `tous`) ; `non` ramène l'ancien
  écran tout de suite, sans redéployer. Nouveau : diagnostic guidé par les arbres de la v6, carte de soin avec dose au poids et délais,
  contrôles de sécurité, écran « Santé du troupeau » (fiches déclenchées par Horizon), partie direction « Santé · à régler »,
  pharmacie liée aux soins (produits retirés → remplaçant), bouton « Diagnostic v6 » dans la fiche d'un veau malade. Le vétérinaire
  et sa clinique ne sont plus nommés nulle part (« à valider par le vétérinaire ») ; test : `node tests/sante6_noms_test.js`.
  Les données de la v6 (paquet de santé) ne sont jamais dans le dépôt : elles viennent de l'API. Aucun prix dans la santé v6
  (`tests/verif_depot_public.py` le vérifie). Mise en ligne en deux temps, voir `docs/sante_v6.md`.
- v0.5.12 (19/12/2026, Kevin : « les lectures des photos de la mélangeuse n'étaient pas bonnes du tout ») : nouvelle lecture de
  l'**écran 7 segments de la balance** (`lecture7.js`, dans le téléphone, sans réseau) : on trouve l'écran, on remet les chiffres
  droits, on lit les 7 segments ; balance au pas de 5 kg (`melangeuse.pas_balance_kg`), la cible de l'ingrédient aide un peu.
  Sur les 24 photos de pesée de Kevin (09 au 15/12) : **24 justes sur 24** (l'ancienne lecture Tesseract : 0 juste, 7 fausses,
  17 rien) ; 192 sur 192 sur les mêmes photos tournées, assombries, floues ou prises de plus loin ; les 3 photos sans écran ne donnent
  rien. Plus de Tesseract à la pesée (s'il ne lit pas, le chauffeur tape le chiffre) ; « pas sûr » affiché si la lecture est douteuse.
  Test : `node tests/lecture7_test.js` (images dessinées, aucune photo de la ferme dans le dépôt). Appli seulement.
- v0.5.11 (19/12/2026) : planning VL — la **MS récente saisie** (onglet `MS_fourrages`, plus récente que l'analyse de la feuille,
  moins de 14 jours) est prise en compte : mêmes kg MS, kg bruts recalculés (ex. maïs Plémy 33,8 % au lieu de 35,8 % le 18/12),
  avec un avertissement « MS prise en compte ». Serveur seulement.
- v0.5.10 (13/12/2026, Kevin : « 2 mélangeuses pour 17 936 kg, c'est beaucoup trop ») : appétit VL de secours **22,1 kg MS** mesuré
  (12/12 9 h 50 → refus du 13/12 10 h 49 ; avant 23,7) ; planning : distribution **dès 8 h 30 seulement si besoin** (`melangeuse.vl_heures_exception`),
  **vieille ration à l'auge au plus N h** pour économiser une mélangeuse (`melangeuse.vl_reste_max_h`, 14 ; exemples : 8-14 h → 9 mélangeuses,
  4 h → 10, 1 h → 11), auge vide tolérée seulement si elle est inévitable, et en dernier recours la marge des refus (3 %) est mangée là où il le faut
  au lieu de tout charger plein. Serveur seulement (Apps Script version 17).
- v0.5.9 (12-13/12/2026, demandes de Kevin des 10 et 12/12) : **planning des mélangeuses VL sur la semaine**, recalculé à chaque refus
  (le moins de mélangeuses possible, 1 seule le lundi, mercredi, vendredi, 10 500 kg au plus, ≈ 3 % de refus, distribution 9 h 30 – 11 h 30,
  part de la prépa vêlage sur la 1re mélangeuse) ; **tableau de décision** (nutritionniste, Kevin, réel 5 jours, aujourd'hui, conseil d'après les refus)
  avec **± heures** ; refus : « Ça chauffe ? » et « C'est surtout de la paille ? » séparées, « Il reste de la ration jusqu'à … » ; mélangeuse :
  « J'ai lu … kg » → C'est bon / Non, je tape, mélange 3 min, ⏸️ Stop / ▶️ Je rallume, distribution en 2 temps, part d'un autre lot ;
  Accueil : noms courts (3 mots, unité entre parenthèses, « hier · 7 j »), lait 7 % / vache, lait livré, plus de « lait 7 % livré » ;
  chiffres : plus de double comptage ancienne feuille + appli, stocks avec les mélangeuses de l'ancienne feuille, « FOIN » = foin broyé,
  colonnes de travail de « KPI – jours » en nombres. Téléphone et ordinateur (tableaux plus détaillés). Voir docs/melangeuse.md, docs/refus.md.
  Tests : `node tests/melangeuse_planning_test.js`, `node tests/melangeuse_semaine_gs_test.js`, `python3 tests/melangeuse_semaine_playwright.py`.
- v0.5.8 (12/12/2026, demande de Kevin : « quand on clique, que ça aille beaucoup plus vite ») : **rapidité**.
  Mesure avant (exécutions Apps Script du 12/12) : 2 à 4 s par appel au serveur, jusqu'à 20 s quand l'accueil lance plusieurs
  appels à la fois ; un « socle.vu » en plus à chaque écran ; la veille de 10 min gardait le verrou des écritures (10 s à 5 min).
  Téléphone : les derniers chiffres reçus s'affichent tout de suite (« Chiffres d'il y a X min · mise à jour… ») puis sont
  remplacés tout seuls par les frais (ou bouton « Actualiser » si l'écran a déjà été touché) ; après une saisie, les lectures
  attendent le serveur 20 s ; écrans de la personne préparés en fond à l'ouverture ; profil déjà connu → l'appli s'ouvre sans
  attendre le serveur ; écrans ouverts envoyés par paquets avec le prochain appel (`_vus`, plus d'appel « socle.vu ») ;
  lectures en fond 2 à la fois au plus ; service worker « téléphone d'abord » (fichiers de sa version, nouvelle version
  téléchargée en fond) ; chrono dans « Cette appli ». Chiffres gardés sur le téléphone : seulement les lectures de
  `LECTURES_GARDEES` ; Partie Kevin, ration et stocks sur le téléphone de Kevin seulement (choix de Kevin du 12/12) ; tout est
  effacé à la déconnexion. Base (Apps Script version 15) : simples lectures notées au journal par paquets (cache, écrites par la
  veille ou dès 120 lignes ; écritures, refus et détails toujours écrits tout de suite), en-tête du journal vérifié une fois par
  heure, messages en cache 60 s (effacé à chaque message envoyé ou lu), veille sans le verrou des écritures (repère dans le
  cache). Tests : `node tests/rapidite_gs_test.js`, `python3 tests/rapidite_playwright.py` (serveur lent imité : retour sur
  l'accueil en 0,01 s au lieu de 1,5 s ; réouverture en 0,08 s au lieu de 3 s).
- v0.5.5 (07/12/2026, demande de Kevin) : **tout le monde arrive sur l'Accueil Arvorik** en ouvrant l'appli. Ordre : alertes en
  haut (indicateurs Horizon seulement en orange ou rouge, rien si tout va bien), raccourcis vers les écrans selon le métier, **Lait**
  (hier + moyenne 7 jours), **Ration** (moyenne des 3 derniers jours : MS ingérée par vache avec le robot, efficacité, concentré
  total, rumination), **Santé du mois** (mammites, maladies du vêlage, cellules, boiteries, veaux, antibiotiques, lait jeté ; repères,
  barres par mois). Profils « vaches » et « mélangeuse » cochés par Kevin ; Kevin et Xavier voient tout. Script du PC
  `outils/kpi_donnees.py` (exports Horizon → « KPI – données »). Voir `docs/kpi.md`.
  Refus : Maguelo taries à jeter ; plus mangeables sans chauffer → seulement la partie abîmée. Santé : passages de 13 h et 17 h,
  contrôle court des vaches examinées le matin qui vont moins bien, « c'était nécessaire ? » (écrit ou dicté), message aux salariés.
  Profil « robots » (échecs au robot le plus touché, écart de concentré entre robots, temps mort de traite, alertes des robots,
  mammites récidivantes) ; profils par salarié (Alexis = mélangeuse + robots).
- v0.5.4 (07/12/2026, demande de Kevin) : **Accueil Arvorik** : « Arvorik » en haut à gauche ouvre la page des KPI de la ferme en
  tuiles (comme le tableau de bord Lely Horizon) : lait, **égout** et **lait aux veaux** (L/j, L par vache traite, % du lait produit),
  traites et refus par vache, échecs, vitesse, concentré pour 100 kg, refus du matin, ration validée avant 8 h, alertes, santé, stocks ;
  lait 7 % produit / livré et leur écart dès que MG/MP et Infolabo arrivent (dossier Drive « KPI – données », format `arvorik-kpi-1`).
  « Hier » pour les exports du matin, « Aujourd'hui » + 24 h pour l'appli, moyenne des 7 jours, flèche, vert / orange / rouge
  (seuils de Kevin). Toucher une tuile = graphique 7 j / 30 j / 12 mois / depuis 2024 avec la moyenne 7 jours, jours estimés en
  gris pointillé. Salariés : les KPI cochés par Kevin. Base : `Kpi.gs` (onglet « KPI – jours ») + relevé dans `Rapports.gs`,
  nouvelle version à déployer. Voir `docs/kpi.md`. Tests : `node tests/kpi_gs_test.js`, `node tests/kpi_calc_test.js`,
  `python3 tests/kpi_playwright.py`.
- v0.5.3 (07/12/2026, demande de Kevin) : **Bovins à consulter** (ancien « Vaches à voir »), premier écran de Santé : vaches de la
  liste Horizon avec le **premier diagnostic de Claude** (`arbres.js`, d'après l'historique 2023–2026 de la ferme), bovins signalés
  par un salarié (`sante.signaler`), soins dont le contrôle est dû (sautés quand Horizon montre la guérison : plus d'alerte du robot,
  lait à 90 % de sa normale, rumination revenue, T° du lait normale), veaux notés malades. Toucher un bovin ouvre le **diagnostic
  guidé** : T° rectale ET vaginale, tri rapide selon la suspicion, diagnostic probable, traitement qui a le mieux réussi à la ferme
  (« à valider par le vétérinaire »), puis la fiche de soin validée, déjà remplie. **Refus** : le salarié donne les heures de ration,
  l'appli donne les kg brut à confirmer (Oui / À modifier) ; « refus encore mangeables ? » ; ça chauffe, surtout de la paille ou plus
  mangeable → « Jette tout » (Bréhand : hangar à paille ; Plémy : jeter). Base : `Api.gs` (liste santé enrichie) et `Sante.gs`
  (bovins signalés), nouvelle version à déployer. Test : `python3 tests/bovins_v053_playwright.py`.
- v0.5.2 (07/12/2026) : surveillance automatique du matin : à 7 h 15 (réglage `rapports.heure_controle`), aucun compte rendu d'export
  Horizon du jour → alerte orange à Kevin ; ligne « Exports Horizon du jour » dans Rapports. Base déployée (version 5 puis 6).
- v0.5.1 (07/12/2026) : écran **Rapports** (Kevin) : comptes rendus des passages de Claude sur le PC des robots (exports Horizon de 5 h,
  relance de 6 h…), leurs alertes dans « Ma journée » ; relevé automatique toutes les 10 min (`Rapports.gs`) : l'export « Traitements saisis »
  est relu dès qu'il arrive (plus d'attente jusqu'à 7 h), les exports Repro du dossier 08 sont préparés. Voir `docs/rapports.md`.
- v0.5.0 (06/12/2026) : « Style A » proche de Lely Horizon (fond gris clair, cartes blanches, rouge #C8102E, barre rouge en bas avec
  le « + » de nouvelle saisie, menu à gauche, micro de l'assistant à droite ; ordinateur : menu fixe, tuiles, tableaux) ;
  accueil « Ma journée » (tâches du planning, tâches récurrentes, reportées d'hier en orange, consignes, alertes des modules,
  compteur faits / total, heures de travail) ; Consignes (photo + message écrit ou dicté, pour une personne, un jour) ; Équipe
  (Xavier, Kevin : qui fait quoi, avancement, retards, saisies « à valider ») ; résumé du matin 7 h 30 (message + brouillon de mail,
  jamais d'envoi) et report du soir ; semaine de test (Kevin et Xavier) ; repli propre si la base est encore en v0.4 ;
  santé guidée et pharmacie, veaux (niches, plan lacté), stocks et ration, assistant.
- v0.4.0 (décembre 2026) : connexion par code mail (jeton d'appareil révocable, ancien lien en secours) ; historique complet
  (une ligne par action, consultations comprises, archivage par mois) ; refus en heures de ration, mélangeuse R3-R14 ;
  santé : choix de la ferme lus dans la base santé ; GNR : personne connectée enregistrée toute seule ; stocks, repro, Partie Kevin v0.4.
- v0.3.0 (décembre 2026) : socle à modules (rôles, droits cochés par Kevin, réglages, messages, file hors réseau,
  photo presque obligatoire avec galerie de comparaison et lecture des chiffres) ; modules Refus, Mélangeuse, Stocks, Santé,
  Veaux, Repro, GNR, Partie Kevin / Nutritionniste.
- v0.2 : 5 boutons (Accueil, Alimentation, Veaux, Santé, Plus).
- v0.1 (03/12/2026) : écrans Accueil, Pesée, 6 h, Validation ; file d'attente hors réseau.
