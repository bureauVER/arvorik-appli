/* =====================================================================
   Arvorik v0.5.4 – « Accueil Arvorik » : les KPI de la ferme en tuiles (comme le tableau de bord Lely Horizon).
   Côté base (aucune donnée de la ferme, aucun prix, aucun identifiant de fichier dans ce fichier : dépôt public).

   Sources (lues par kpiVeille_, appelée par le relevé « rapportsVeille » toutes les 10 min ; travail lourd seulement
   quand un fichier a changé, et au plus une fois par heure sinon) :
   1. Synthèse des traites « traites_brehand.json » (Drive, mise à jour chaque matin ; propriété facultative
      KPI_SYNTHESE_FICHIER = id du fichier) : lait total des robots, égout, veaux, vaches traites, jour par jour
      depuis le 01/01/2024. Horizon compte en kg : converti en litres (÷ densité, réglage kpi.densite = 1,03 comme
      le Rationneur). Avant le premier jour « réel », la répartition et les vaches sont « estimées ».
   2. Export Horizon « Liste des dernières traites » (dossier des exports + sous-dossier « importés », le même que le
      lait des veaux) : traites/vache, refus/vache, échecs, vitesse de traite, concentré pour 100 kg de lait.
      Une ligne = une visite ; seuls les jours complets sont gardés.
   3. Infolabo : CSV du Claude de Kevin, dossier « Infolabo – Lait livré et qualité » (lait livré, TB, TP, cellules).
   3 bis. Dossier Drive « KPI – données » (propriété facultative KPI_DONNEES_DOSSIER) : fichiers JSON déposés par les
      Claude (Infolabo par le Claude de Kevin, MG/MP des robots par le PC…). Format (docs/kpi.md) :
      {format: "arvorik-kpi-1", source: "infolabo", jours: [{date: "2026-12-06", livre_l: 8250, tb: 42.1, tp: 34.2, cellules: 180}]}
   4. Saisies de l'appli : refus du matin des vaches laitières (onglet Refus), ration validée avant 8 h (Plans validés).
   5. Relevé de l'heure (Kevin) : alertes rouges/orange, vaches à revoir (santé), vêlages attendus, alertes de stock.
   Tout est rangé dans l'onglet « KPI – jours » (une ligne par jour, une colonne par KPI) : l'historique des graphiques.

   Actions : kpi.tuiles (les 16 derniers jours + définitions + seuils), kpi.serie (un KPI depuis 2024),
   kpi.regler (Kevin : seuils et KPI vus par les salariés), kpi.actualiser (Kevin : relire tout de suite).
   Le calcul des tuiles (valeurs, moyenne 7 jours, flèche, couleur) est fait par le téléphone (modules/kpi.js).
   ===================================================================== */
var KPI_ONGLET = "KPI – jours";
var KPI_SYNTHESE_NOM = "traites_brehand.json";
var KPI_DONNEES_DOSSIER_NOM = "KPI – données";
var KPI_INFOLABO_DOSSIER_NOM = "Infolabo – Lait livré et qualité";
var KPI_INFOLABO_FICHIER_NOM = "Infolabo – Lait livré et qualité – Ferme d'Arvorik";   // fichier unique, complété chaque jour
var KPI_DEBUT = "2024-01-01";
var KPI_CACHE = "kpi_tuiles_v1";

/* Définitions. sens : « haut » = trop haut est mauvais, « bas » = trop bas est mauvais, « deux », « info » (pas de couleur).
   mode : « hier » = donnée qui arrive une fois par jour (exports du matin) ; « jour » = aujourd'hui + 24 h.
   seuil : type « pct » = écart à la moyenne 7 jours en % ; « abs » = la valeur elle-même. */
var KPI_DEFS = [
  { id: "lait_l", bloc: "alertes", titre: "Lait produit (robots)", groupe: "Lait", unite: "L/j", dec: 0, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "synthese", aide: "Lait total des robots (Horizon, kg ÷ densité)." },
  { id: "vaches", bloc: "lait", titre: "Vaches traites", groupe: "Lait", unite: "vaches", dec: 0, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 3, rouge: 6 }, source: "synthese", estimable: true, aide: "Vaches avec au moins une traite réussie dans la journée." },
  /* v0.5.9 (Kevin, 10/12) : lait 7 % PRODUIT par vache et par jour ; lait livré tel quel (sans le ramener à 7 %) */
  { id: "l7_vache", bloc: "lait", titre: "Lait 7 % / vache", groupe: "Lait", unite: "L/j", dec: 1, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "donnees", aide: "Lait produit par les robots ramené à 7 % (MG % + MP %), par vache traite et par jour." },
  { id: "livre_l", bloc: "lait", titre: "Lait livré", groupe: "Lait", unite: "L", dec: 0, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "donnees", aide: "Lait livré à la laiterie, par collecte (Infolabo), sans le ramener à 7 %." },
  { id: "lait_vache", bloc: "alertes", titre: "Lait par vache traite", groupe: "Lait", unite: "L/vache", dec: 1, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "synthese", estimable: true },
  { id: "egout_l", bloc: "alertes", titre: "Lait à l'égout", groupe: "Lait", unite: "L/j", dec: 0, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "synthese", estimable: true, aide: "Destination « Égout » des robots." },
  { id: "egout_lv", bloc: "lait", titre: "Égout / vache", groupe: "Lait", unite: "L", dec: 2, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "synthese", estimable: true },
  { id: "egout_pct", bloc: "lait", titre: "Égout", groupe: "Lait", unite: "%", dec: 2, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "synthese", estimable: true },
  { id: "veaux_l", bloc: "alertes", titre: "Lait aux veaux", groupe: "Lait", unite: "L/j", dec: 0, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "synthese", estimable: true, aide: "M4Use + tank à lait 2 + canne à lait veau." },
  { id: "veaux_lv", bloc: "lait", titre: "Veaux / vache", groupe: "Lait", unite: "L", dec: 2, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "synthese", estimable: true },
  { id: "veaux_pct", bloc: "lait", titre: "Veaux", groupe: "Lait", unite: "%", dec: 2, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "synthese", estimable: true },
  { id: "l7_prod", bloc: "alertes", titre: "Lait 7 % produit", groupe: "Lait", unite: "L/j", dec: 0, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "donnees", aide: "Lait des robots × (MG % + MP %) ÷ 7, taux des robots du jour." },
  { id: "l7_livre", bloc: "masque", titre: "Lait 7 % livré", groupe: "Lait", unite: "L", dec: 0, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "donnees", aide: "Lait livré × (TB + TP en g/kg) ÷ 70, par collecte (Infolabo)." },
  { id: "ecart_l7", bloc: "alertes", titre: "Écart 7 % produit − livré", groupe: "Lait", unite: "L", dec: 0, sens: "info", mode: "hier", seuil: { type: "abs", orange: null, rouge: null }, source: "donnees", aide: "Par collecte : lait 7 % produit depuis la collecte précédente − lait 7 % livré." },
  { id: "ecart_pct", bloc: "alertes", titre: "Écart produit − livré", groupe: "Lait", unite: "%", dec: 1, sens: "haut", mode: "hier", seuil: { type: "abs", orange: 2, rouge: 4 }, source: "donnees", aide: "Écart en % du lait 7 % produit." },
  { id: "tb", bloc: "alertes", titre: "TB (laiterie)", groupe: "Lait", unite: "g/kg", dec: 1, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 3, rouge: 6 }, source: "donnees" },
  { id: "tp", bloc: "alertes", titre: "TP (laiterie)", groupe: "Lait", unite: "g/kg", dec: 1, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 3, rouge: 6 }, source: "donnees" },
  { id: "cellules", bloc: "alertes", titre: "Cellules (laiterie)", groupe: "Lait", unite: "000/mL", dec: 0, sens: "haut", mode: "hier", seuil: { type: "abs", orange: 250, rouge: 400 }, source: "donnees" },

  { id: "traites_vache", bloc: "alertes", titre: "Traites par vache", groupe: "Traite", unite: "/vache/j", dec: 2, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "traites" },
  { id: "refus_vache", bloc: "alertes", titre: "Refus par vache", groupe: "Traite", unite: "/vache/j", dec: 2, sens: "deux", mode: "hier", seuil: { type: "pct", orange: 20, rouge: 40 }, source: "traites", aide: "Visites « Intervalle traite mini non écoulé »." },
  { id: "echecs", bloc: "alertes", titre: "Échecs de traite", groupe: "Traite", unite: "/j", dec: 0, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "traites", aide: "Connexion ratée, temps mort, annulée, arrêt robot, autre." },
  { id: "vitesse", bloc: "alertes", titre: "Vitesse de traite", groupe: "Traite", unite: "kg/min", dec: 2, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "traites" },
  { id: "mg", bloc: "alertes", titre: "MG robots", groupe: "Traite", unite: "%", dec: 2, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 3, rouge: 6 }, source: "donnees" },
  { id: "mp", bloc: "alertes", titre: "MP robots", groupe: "Traite", unite: "%", dec: 2, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 3, rouge: 6 }, source: "donnees" },
  { id: "ratio_mgmp", bloc: "alertes", titre: "Ratio MG/MP", groupe: "Traite", unite: "", dec: 2, sens: "deux", mode: "hier", seuil: { type: "pct", orange: 4, rouge: 8 }, source: "donnees" },
  { id: "box_min", bloc: "alertes", titre: "Durée box par visite", groupe: "Traite", unite: "min", dec: 1, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "donnees" },
  { id: "libre_pct", bloc: "alertes", titre: "Temps libre des robots", groupe: "Traite", unite: "%", dec: 0, sens: "bas", mode: "hier", seuil: { type: "pct", orange: 15, rouge: 30 }, source: "donnees" },
  { id: "separees", bloc: "alertes", titre: "Vaches séparées", groupe: "Traite", unite: "vaches", dec: 0, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 30, rouge: 60 }, source: "donnees" },

  { id: "cellules_robot", bloc: "alertes", titre: "Cellules (robots)", groupe: "Traite", unite: "000/mL", dec: 0, sens: "haut", mode: "hier", seuil: { type: "abs", orange: 200, rouge: 300 }, source: "donnees", aide: "Comptage cellulaire moyen du troupeau donné par les robots (Horizon)." },
  /* v0.5.5 (Kevin, 07/12) : profil « robots » (Alexis) : pannes et alertes des robots, capteur d'aliment, qualité de traite */
  { id: "robot_echecs_max", bloc: "alertes", titre: "Échecs au robot le plus touché", groupe: "Robots", unite: "/j", dec: 0, sens: "haut", mode: "hier", seuil: { type: "abs", orange: 8, rouge: 15 }, source: "traites", aide: "Échecs de traite du robot qui en a eu le plus hier (connexion ratée, temps mort, annulée, arrêt). Un robot qui décroche des autres = robot à vérifier." },
  { id: "conc_robot_ecart", bloc: "alertes", titre: "Écart de concentré entre robots", groupe: "Robots", unite: "%", dec: 0, sens: "haut", seuil: { type: "abs", orange: 20, rouge: 30 }, mode: "hier", source: "traites", aide: "Concentré pour 100 kg de lait du robot le plus éloigné de la moyenne des 4 robots : un distributeur ou un capteur d'aliment qui se dérègle." },
  { id: "temps_mort_s", bloc: "alertes", titre: "Temps mort de traite (moyen)", groupe: "Robots", unite: "s", dec: 0, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 15, rouge: 30 }, source: "traites", aide: "Temps moyen pour poser un gobelet, par quartier et par traite réussie." },
  { id: "temps_mort_max_s", bloc: "alertes", titre: "Temps mort au pire quartier", groupe: "Robots", unite: "s", dec: 0, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 20, rouge: 40 }, source: "traites", aide: "Robot et quartier où la pose du gobelet prend le plus de temps : le même quartier qui traîne = gobelet, bras ou caméra à vérifier." },
  { id: "alertes_robots", bloc: "alertes", titre: "Alertes des robots", groupe: "Robots", unite: "", dec: 0, sens: "haut", mode: "jour", seuil: { type: "abs", orange: 1, rouge: 3 }, source: "releve", aide: "Rappels d'Horizon sur les robots (manchons, brosses, silos…), relevés par le passage santé." },

  { id: "ms_vache", bloc: "ration", titre: "MS distribuée / vache", groupe: "Alimentation", unite: "kg", dec: 1, sens: "deux", mode: "trois", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "ration", aide: "Mélange distribué sur 7 jours ÷ vaches de ces jours, + concentré du robot. Les refus ne sont pas retirés." },
  { id: "efficacite", bloc: "ration", titre: "Efficacité", groupe: "Alimentation", unite: "kg lait / kg MS", dec: 2, sens: "bas", mode: "trois", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "ration", aide: "Lait corrigé à 7 % (kg) ÷ MS distribuée. Pas affichée s'il manque le robot, la MG ou la MP." },
  { id: "conc_total_vache", bloc: "ration", titre: "Concentré / vache", groupe: "Alimentation", unite: "kg", dec: 1, sens: "haut", mode: "trois", seuil: { type: "pct", orange: 10, rouge: 20 }, source: "ration", aide: "Tous les concentrés, minéraux et additifs du mélange, plus le robot (kg brut)." },
  { id: "conc_total_100", bloc: "ration", titre: "Concentré total pour 100 kg de lait", groupe: "Alimentation", unite: "kg", dec: 1, sens: "haut", mode: "trois", seuil: { type: "pct", orange: 10, rouge: 20 }, source: "ration", aide: "Concentré total (mélange + robot, kg brut) ÷ lait produit en kg × 100. Lait en kg = litres des robots × 1,03." },
  { id: "conc_100", bloc: "alertes", titre: "Concentré pour 100 kg de lait", groupe: "Alimentation", unite: "kg", dec: 1, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "traites", aide: "Concentré mangé au robot ÷ lait trait × 100." },
  { id: "reste_conc", bloc: "alertes", titre: "Reste de concentrés", groupe: "Alimentation", unite: "%", dec: 1, sens: "haut", mode: "hier", seuil: { type: "pct", orange: 20, rouge: 40 }, source: "donnees" },
  { id: "rumination", bloc: "ration", titre: "Rumination", groupe: "Alimentation", unite: "min", dec: 0, sens: "bas", mode: "trois", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "donnees" },
  { id: "ingestion", bloc: "ration", titre: "Ingestion", groupe: "Alimentation", unite: "min", dec: 0, sens: "bas", mode: "trois", seuil: { type: "pct", orange: 5, rouge: 10 }, source: "donnees" },
  { id: "refus_vl", bloc: "alertes", titre: "Refus du matin (vaches laitières)", groupe: "Alimentation", unite: "kg", dec: 0, sens: "deux", mode: "jour", seuil: { type: "pct", orange: 30, rouge: 60 }, source: "appli", aide: "Premier refus du jour saisi dans l'écran Refus." },
  { id: "ration_8h", bloc: "masque", titre: "Ration validée avant 8 h", groupe: "Alimentation", unite: "oui/non", dec: 0, sens: "bas", mode: "jour", seuil: { type: "abs", orange: null, rouge: 0 }, source: "appli" },

  { id: "alertes_rouges", bloc: "alertes", titre: "Alertes rouges", groupe: "Santé et alertes", unite: "", dec: 0, sens: "haut", mode: "jour", seuil: { type: "abs", orange: 1, rouge: 3 }, source: "releve", aide: "Toutes les alertes rouges en cours (« Ma journée » de Kevin)." },
  { id: "alertes_oranges", bloc: "alertes", titre: "Alertes orange", groupe: "Santé et alertes", unite: "", dec: 0, sens: "haut", mode: "jour", seuil: { type: "abs", orange: 5, rouge: 10 }, source: "releve" },
  { id: "sante_revoir", bloc: "alertes", titre: "Vaches à revoir (santé)", groupe: "Santé et alertes", unite: "vaches", dec: 0, sens: "haut", mode: "jour", seuil: { type: "pct", orange: 25, rouge: 50 }, source: "releve", aide: "Contrôles, suivis et traitements à saisir dans Horizon." },
  { id: "velages_7j", bloc: "alertes", titre: "Vêlages attendus (7 j)", groupe: "Santé et alertes", unite: "", dec: 0, sens: "info", mode: "jour", seuil: { type: "abs", orange: null, rouge: null }, source: "releve" },
  { id: "stocks_bas", bloc: "alertes", titre: "Alertes de stock", groupe: "Stocks", unite: "", dec: 0, sens: "haut", mode: "jour", seuil: { type: "abs", orange: 1, rouge: 3 }, source: "releve" }
];
/* Santé du mois (comme les logiciels de suivi de troupeau) : calculée sur le PC des robots à partir des exports Horizon
   (outils/kpi_donnees.py), sauf le lait jeté (égout du mois, calculé ici). Repères = seuils par défaut (valeur du mois). */
var KPI_MOIS_DEFS = [
  { id: "mammites_pct", titre: "Mammites cliniques", groupe: "Vaches", unite: "% des vaches", dec: 1, sens: "haut", seuil: { type: "abs", orange: 2, rouge: 3 }, nb: "mammites", aide: "Cas du mois (un même épisode compté une fois sur 14 jours) ÷ vaches traites. Repère : moins de 2 % par mois." },
  { id: "metrites_pct", titre: "Métrites", groupe: "Vaches", unite: "% des vêlages", dec: 1, sens: "haut", seuil: { type: "abs", orange: 10, rouge: 15 }, nb: "metrites", aide: "Métrites et endométrites ÷ vêlages du mois. Repère : moins de 10 %." },
  { id: "non_delivrances_pct", titre: "Non-délivrances", groupe: "Vaches", unite: "% des vêlages", dec: 1, sens: "haut", seuil: { type: "abs", orange: 8, rouge: 12 }, nb: "non_delivrances", aide: "Repère : moins de 8 % des vêlages." },
  { id: "fievres_lait_pct", titre: "Fièvres de lait", groupe: "Vaches", unite: "% des vêlages", dec: 1, sens: "haut", seuil: { type: "abs", orange: 3, rouge: 6 }, nb: "fievres_lait", aide: "Hypocalcémies cliniques. Repère : moins de 3 % des vêlages." },
  { id: "cetoses_pct", titre: "Cétoses", groupe: "Vaches", unite: "% des vêlages", dec: 1, sens: "haut", seuil: { type: "abs", orange: 5, rouge: 10 }, nb: "cetoses", aide: "Cétoses cliniques saisies. Repère : moins de 5 % des vêlages." },
  { id: "caillettes_pct", titre: "Déplacements de caillette", groupe: "Vaches", unite: "% des vêlages", dec: 1, sens: "haut", seuil: { type: "abs", orange: 2, rouge: 4 }, nb: "caillettes", aide: "Repère : moins de 2 % des vêlages." },
  { id: "cellules_300_pct", titre: "Vaches à plus de 300 000 cellules", groupe: "Vaches", unite: "% des vaches", dec: 1, sens: "haut", seuil: { type: "abs", orange: 15, rouge: 20 }, aide: "Moyenne du mois de chaque vache (indications des robots)." },
  { id: "nouvelles_infections_pct", titre: "Nouvelles infections (cellules)", groupe: "Vaches", unite: "% des vaches saines", dec: 1, sens: "haut", seuil: { type: "abs", orange: 5, rouge: 8 }, aide: "Vaches sous 300 000 le mois d'avant qui passent au-dessus de 500 000. Repère : 5 %." },
  { id: "mammites_recidives", titre: "Mammites récidivantes", groupe: "Vaches", unite: "vaches", dec: 0, sens: "haut", seuil: { type: "abs", orange: 2, rouge: 4 }, aide: "Vaches qui refont une mammite moins de 90 jours après la précédente (au même quartier quand Horizon le dit) : souvent un problème de traite ou de robot." },
  { id: "boiteries_pct", titre: "Boiteries soignées", groupe: "Vaches", unite: "% des vaches", dec: 1, sens: "haut", seuil: { type: "abs", orange: 3, rouge: 5 }, nb: "boiteries", aide: "Boiteries, phlegmons et lésions du pied saisis dans Horizon." },
  { id: "vaches_mortes", titre: "Vaches mortes", groupe: "Vaches", unite: "vaches", dec: 0, sens: "haut", seuil: { type: "abs", orange: 1, rouge: 2 } },
  { id: "reformes_precoces", titre: "Réformes avant 60 j de lactation", groupe: "Vaches", unite: "vaches", dec: 0, sens: "haut", seuil: { type: "abs", orange: 2, rouge: 4 }, aide: "Vaches sorties dans les 60 premiers jours de lactation (réformes subies)." },
  { id: "avortements", titre: "Avortements", groupe: "Veaux et vêlages", unite: "", dec: 0, sens: "haut", seuil: { type: "abs", orange: 1, rouge: 3 } },
  { id: "mort_nes_pct", titre: "Veaux morts à la naissance", groupe: "Veaux et vêlages", unite: "% des vêlages", dec: 1, sens: "haut", seuil: { type: "abs", orange: 5, rouge: 8 }, nb: "mort_nes", aide: "Nés morts (dont faute d'aide au vêlage). Les avortons sont comptés à part (avortements)." },
  { id: "veaux_morts_pct", titre: "Mortalité des veaux nés vivants (0-2 mois)", groupe: "Veaux et vêlages", unite: "% des nés vivants", dec: 1, sens: "haut", seuil: { type: "abs", orange: 5, rouge: 8 }, nb: "veaux_morts", aide: "Veaux nés vivants morts avant 2 mois ÷ (vêlages − mort-nés). Repère : moins de 5 %. Horizon ne suit pas toujours les veaux mâles : à compléter avec l'EDE." },
  { id: "veaux_diarrhees_pct", titre: "Diarrhées des veaux", groupe: "Veaux et vêlages", unite: "% des nés vivants", dec: 1, sens: "haut", seuil: { type: "abs", orange: 10, rouge: 20 }, nb: "veaux_diarrhees", aide: "Diarrhées et coccidioses des veaux de moins de 6 mois." },
  { id: "veaux_respiratoires_pct", titre: "Maladies respiratoires des veaux", groupe: "Veaux et vêlages", unite: "% des nés vivants", dec: 1, sens: "haut", seuil: { type: "abs", orange: 10, rouge: 20 }, nb: "veaux_respiratoires" },
  { id: "ab_vaches_pct", titre: "Vaches traitées aux antibiotiques", groupe: "Traitements", unite: "% des vaches", dec: 1, sens: "haut", seuil: { type: "abs", orange: 10, rouge: 15 }, nb: "ab_traitements", nbTitre: "traitements", aide: "Antibiotiques et tubes en lactation (hors tarissement), saisis dans Horizon." },
  { id: "lait_jete_l", titre: "Lait jeté à l'égout", groupe: "Traitements", unite: "L", dec: 0, sens: "haut", seuil: { type: "pct", orange: 25, rouge: 50 }, aide: "Égout du mois (traitements, colostrum), d'après la synthèse des traites." }
];
var KPI_PROFILS_DEFAUT = {
  vaches: ["vaches", "egout_lv", "egout_pct", "veaux_l", "veaux_lv", "veaux_pct", "alertes_rouges", "sante_revoir", "mammites_pct", "metrites_pct", "non_delivrances_pct",
    "fievres_lait_pct", "cetoses_pct", "cellules_300_pct", "boiteries_pct", "mort_nes_pct", "veaux_morts_pct", "veaux_diarrhees_pct", "veaux_respiratoires_pct", "ab_vaches_pct", "lait_jete_l"],
  melangeuse: ["ms_vache", "conc_total_vache", "rumination", "ingestion", "refus_vl", "ration_8h", "stocks_bas"],
  robots: ["traites_vache", "refus_vache", "echecs", "robot_echecs_max", "vitesse", "temps_mort_s", "temps_mort_max_s", "box_min", "libre_pct", "conc_100",
    "conc_robot_ecart", "reste_conc", "cellules_robot", "alertes_robots", "mammites_pct", "mammites_recidives", "cellules_300_pct", "nouvelles_infections_pct"]
};
var KPI_PROFILS_NOMS = Object.assign(Object.create(null), { vaches: "Vaches", melangeuse: "Mélangeuse", robots: "Robots" });
/* profils de chaque salarié (réglage kpi.profils_personnes, JSON {prénom: [profils]}) ; sans réglage : chauffeur = mélangeuse,
   salarié = vaches. Décision de Kevin du 07/12 : Alexis = mélangeuse + robots. */
var KPI_PROFILS_PERSONNES_DEFAUT = { Alexis: ["melangeuse", "robots"] };
var KPI_SALARIES_DEFAUT = ["lait_l", "vaches", "lait_vache", "egout_l", "veaux_l", "traites_vache", "refus_vache", "refus_vl", "ration_8h", "alertes_rouges"];
var KPI_CACHES = ["_csv_lait_kg", "_csv_vaches", "_mix_ms_vache", "_mix_conc_vache", "_mix_ms_pct", "_mix_animaux", "_robot_def"];   // colonnes de travail
var KPI_BRUTS = ["livre_kg"];                         // champs acceptés dans « KPI – données » mais pas montrés
/* Colonnes de « KPI – jours » : le passage du matin écrit à la main BI, BJ, BK (lait 50-200 jours) PAR LEUR LETTRE.
   Donc : aucune colonne existante ne bouge, le serveur n'écrit jamais dans BI:BK, et toute colonne neuve va ici,
   jamais dans les listes du dessus : elle est posée après BK (ou après la dernière colonne de la feuille). */
var KPI_NEUVES = ["_ration_trous"];
var KPI_FIN_PASSAGE = 63;                             // colonne BK

function mod_kpi_roles_() { return ["salarie", "chauffeur", "kevin"]; }

/* ---------- dates (texte « aaaa-mm-jj ») ---------- */
function kpiIso_(d) { return Utilities.formatDate(d, tzApi_(), "yyyy-MM-dd"); }
function kpiDecale_(iso, n) {
  var p = String(iso).split("-").map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  var deux = function (x) { return (x < 10 ? "0" : "") + x; };
  return d.getUTCFullYear() + "-" + deux(d.getUTCMonth() + 1) + "-" + deux(d.getUTCDate());
}
function kpiJourCellule_(v) {
  if (v instanceof Date) return kpiIso_(v);
  var s = String(v === null || v === undefined ? "" : v).replace(/^'/, "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : (typeof veauxLaitDate_ === "function" ? veauxLaitDate_(s) : "");
}
function kpiNombre_(v) {
  if (v === "" || v === null || v === undefined) return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  var n = Number(String(v).replace(",", ".").replace(/\s/g, ""));
  return isNaN(n) ? null : n;
}
/* une case de nombre restée au format date est relue comme une date : on lui rend son numéro (jours depuis le 30/12/1899) */
function kpiNombreCase_(v) {
  if (!(v instanceof Date)) return kpiNombre_(v);
  var m = /^(\d+)-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(Utilities.formatDate(v, tzApi_(), "yyyy-MM-dd HH:mm:ss"));
  return m ? kpiArrondi_((Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - Date.UTC(1899, 11, 30)) / 86400000, 4) : null;
}
function kpiArrondi_(v, n) { if (v === null || v === undefined || !isFinite(v)) return null; var f = Math.pow(10, n === undefined ? 3 : n); return Math.round(v * f) / f; }
function kpiDensite_() { var d = Number(reglageApi_("kpi.densite", 1.03)); return d > 0.9 && d < 1.2 ? d : 1.03; }
function kpiDef_(id) { return KPI_DEFS.filter(function (d) { return d.id === id; })[0] || null; }

/* ---------- onglet « KPI – jours » ---------- */
function kpiColonnes_() { return KPI_DEFS.map(function (d) { return d.id; }).concat(KPI_CACHES, KPI_BRUTS, KPI_NEUVES); }
/* les titres d'un onglet neuf : A à BH comme avant, BI:BK laissées au passage du matin, puis les colonnes neuves */
function kpiEntetes_() {
  var t = ["Date", "Statut traites"].concat(KPI_DEFS.map(function (d) { return d.id; }), KPI_CACHES, KPI_BRUTS, ["Mis à jour"]);
  while (t.length < KPI_FIN_PASSAGE) t.push("");
  return t.concat(KPI_NEUVES);
}
/* → {jours: {iso: {statut, v: {id: nombre}}}, sig: {iso: signature}, rang: {iso: ligne}, col: {titre: rang de la colonne},
      fin: dernière ligne dont la colonne A est remplie, entetesOk: tous les titres du serveur sont là} */
function kpiLireTable_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(KPI_ONGLET), out = { jours: {}, sig: {}, rang: {}, col: Object.create(null), fin: 1, entetesOk: false };
  if (!sh || sh.getLastRow() < 1) return out;
  var t = sh.getDataRange().getValues(), ent = (t[0] || []).map(function (x) { return String(x).trim(); });
  ent.forEach(function (e, k) { if (e && out.col[e] === undefined) out.col[e] = k; });
  out.entetesOk = kpiEntetes_().every(function (e) { return !e || out.col[e] !== undefined; });
  out.avecTrous = ent.indexOf("_ration_trous") >= 0;
  var cS = ent.indexOf("Statut traites");
  for (var i = 1; i < t.length; i++) {
    if (String(t[i][0]) !== "") out.fin = i + 1;
    var d = kpiJourCellule_(t[i][0]); if (!d) continue;
    var j = { statut: cS >= 0 ? String(t[i][cS] || "") : "", v: {} };
    ent.forEach(function (e, k) { if (e && k > 1 && e !== "Mis à jour") { var n = kpiNombreCase_(t[i][k]); if (n !== null) j.v[e] = n; } });
    out.jours[d] = j; out.rang[d] = i + 1; out.sig[d] = kpiSignature_(j);
  }
  return out;
}
function kpiSignature_(j) {
  var cols = kpiColonnes_();
  return (j.statut || "") + "|" + cols.map(function (c) { var v = j.v[c]; return v === undefined || v === null ? "" : String(kpiArrondi_(v, 4)); }).join("|");
}
function kpiCase_(titre, d, j, maj) {
  if (titre === "Date") return "'" + d;
  if (titre === "Statut traites") return j.statut || "";
  if (titre === "Mis à jour") return maj;
  var v = j.v[titre];
  return v === undefined || v === null ? "" : kpiArrondi_(v, 4);
}
/* [2,3,4,7] → [[2,3],[7,1]] (début, nombre) : on écrit par blocs */
function kpiBlocs_(nombres) {
  var out = [];
  nombres.slice().sort(function (a, b) { return a - b; }).forEach(function (n) {
    var x = out[out.length - 1];
    if (x && n === x[0] + x[1]) x[1]++; else out.push([n, 1]);
  });
  return out;
}
/* en nombre, sauf Date, Statut et « Mis à jour » en texte : à poser AVANT d'écrire */
function kpiFormats_(sh, ligne, nb, col, titres) {
  try {
    var r = sh.getRange(ligne, col, nb, titres.length);
    if (r.setNumberFormats) { var f = titres.map(function (t) { return t === "Date" || t === "Statut traites" || t === "Mis à jour" ? "@" : "0.00"; }), tout = []; for (var i = 0; i < nb; i++) tout.push(f); r.setNumberFormats(tout); }
  } catch (e) { console.warn("KPI : format non posé : " + ((e && e.message) || e)); }
}
/* la feuille est agrandie avant d'écrire au-delà de sa dernière colonne ou de sa dernière ligne */
function kpiAgrandir_(sh, lignes, colonnes) {
  var c = typeof sh.getMaxColumns === "function" ? sh.getMaxColumns() : 0, l = typeof sh.getMaxRows === "function" ? sh.getMaxRows() : 0;
  if (c && c < colonnes) sh.insertColumnsAfter(c, colonnes - c);
  if (l && l < lignes && typeof sh.insertRowsAfter === "function") sh.insertRowsAfter(l, lignes - l);
}
/* rien n'est effacé : avant la première écriture de la refonte (l'onglet n'a pas encore « _ration_trous »), l'onglet est copié tel quel, une fois.
   La refonte recalcule sur place la MS et l'efficacité des anciens jours (robot théorique retiré) : la copie garde les anciennes. Copie impossible : on n'écrit pas. */
var KPI_ONGLET_AVANT = "KPI – jours (avant refonte)";
function kpiGarderAvant_(ss, sh, lu) {
  if (lu.avecTrous || sh.getLastRow() < 2 || ss.getSheetByName(KPI_ONGLET_AVANT)) return;
  sh.copyTo(ss).setName(KPI_ONGLET_AVANT);
}
/* donne sa ligne à chaque jour nouveau. Un jour plus ancien que des jours déjà là est INSÉRÉ à sa place : la ligne entière
   descend, BI:BK avec elle. Les autres vont après la dernière date. → {iso: ligne} */
function kpiPlacer_(sh, lu, nouveaux) {
  var rang = {}, connus = Object.keys(lu.rang), avant = {}, apres = [], decale = 0;
  nouveaux.forEach(function (d) {
    var l = 0;
    connus.forEach(function (x) { if (x > d && (!l || lu.rang[x] < l)) l = lu.rang[x]; });
    if (l && typeof sh.insertRowsBefore === "function") (avant[l] = avant[l] || []).push(d); else apres.push(d);
  });
  var points = Object.keys(avant).map(Number).sort(function (a, b) { return a - b; });
  points.forEach(function (l) {
    sh.insertRowsBefore(l + decale, avant[l].length);
    avant[l].forEach(function (d, i) { rang[d] = l + decale + i; });
    decale += avant[l].length;
  });
  connus.forEach(function (d) { rang[d] = lu.rang[d] + points.reduce(function (s, l) { return s + (l <= lu.rang[d] ? avant[l].length : 0); }, 0); });
  apres.forEach(function (d, i) { rang[d] = lu.fin + decale + 1 + i; });
  return rang;
}
/* Écrit sur place, jamais l'onglet en entier : seulement les colonnes du serveur (retrouvées par leur titre) des jours changés
   (de tous les jours la première fois qu'un titre manque, ou s'il y en a plus de 40), et « Mis à jour » de tous les jours. Aucune autre case n'est touchée :
   ni BI:BK du passage du matin, ni une colonne ajoutée à la main. Rien n'est effacé. */
function kpiEcrireTable_(lu, jours) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(KPI_ONGLET), maj = quandApi_(new Date());
  var dates = Object.keys(jours).filter(function (d) { return d >= KPI_DEBUT; }).sort();
  var changes = dates.filter(function (d) { return lu.sig[d] !== kpiSignature_(jours[d]); });
  if (!sh) { sh = ss.insertSheet(KPI_ONGLET); sh.setFrozenRows(1); }
  var neuf = sh.getLastRow() < 1, modele = kpiEntetes_(), col = Object.create(null), manque = [];
  if (!neuf && lu.col.Date === undefined) throw new Error("Onglet « " + KPI_ONGLET + " » : titre « Date » introuvable, rien n'est écrit.");
  if (!neuf) kpiGarderAvant_(ss, sh, lu);
  var libre = neuf ? 0 : Math.max(sh.getLastColumn(), KPI_FIN_PASSAGE);
  modele.forEach(function (t, k) {
    if (!t) return;
    if (lu.col[t] !== undefined) col[t] = lu.col[t];
    else { col[t] = neuf ? k : libre++; manque.push(t); }
  });
  var titres = Object.keys(col), parCol = [];
  titres.forEach(function (t) { parCol[col[t]] = t; });
  var rang = kpiPlacer_(sh, lu, dates.filter(function (d) { return !lu.rang[d]; })), parRang = {};
  dates.forEach(function (d) { parRang[rang[d]] = d; });
  var derniere = dates.reduce(function (m, d) { return Math.max(m, rang[d]); }, 1);
  kpiAgrandir_(sh, derniere, titres.reduce(function (m, t) { return Math.max(m, col[t] + 1); }, 0));
  manque.forEach(function (t) { sh.getRange(1, col[t] + 1, 1, 1).setValues(casesApi_([[t]])).setFontWeight("bold"); });
  var ecrire = function (dd, colonnes) {
    kpiBlocs_(dd.map(function (d) { return rang[d]; })).forEach(function (l) {
      kpiBlocs_(colonnes).forEach(function (c) {
        var noms = parCol.slice(c[0], c[0] + c[1]), v = [];
        for (var i = 0; i < l[1]; i++) { var d = parRang[l[0] + i]; v.push(noms.map(function (t) { return kpiCase_(t, d, jours[d], maj); })); }
        kpiFormats_(sh, l[0], l[1], c[0] + 1, noms);
        sh.getRange(l[0], c[0] + 1, l[1], c[1]).setValues(casesApi_(v));
      });
    });
  };
  var entiers = lu.entetesOk && changes.length <= 40 ? changes : dates, fait = {};   // beaucoup de jours changés : un grand bloc va plus vite
  entiers.forEach(function (d) { fait[d] = true; });
  ecrire(entiers, titres.map(function (t) { return col[t]; }));
  ecrire(dates.filter(function (d) { return !fait[d]; }), [col["Mis à jour"]]);
  return changes.length;
}

/* ---------- onglet « KPI – mois » (santé du mois) : une ligne par mois, colonnes libres (taux et nombres de cas) ---------- */
var KPI_ONGLET_MOIS = "KPI – mois";
function kpiLireMois_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(KPI_ONGLET_MOIS), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var t = sh.getDataRange().getValues(), ent = t[0].map(function (x) { return String(x).trim(); });
  for (var i = 1; i < t.length; i++) {
    var mo = String(t[i][0] || "").replace(/^'/, "").trim();
    if (t[i][0] instanceof Date) mo = Utilities.formatDate(t[i][0], tzApi_(), "yyyy-MM");
    if (!/^\d{4}-\d{2}$/.test(mo)) continue;
    var m = out[mo] = {};
    ent.forEach(function (e, k) { if (k > 0 && e !== "Mis à jour") { var n = kpiNombre_(t[i][k]); if (n !== null) m[e] = n; } });
  }
  return out;
}
function kpiEcrireMois_(M) {
  var cles = {}, mois = Object.keys(M).filter(function (x) { return x >= KPI_DEBUT.slice(0, 7); }).sort();
  mois.forEach(function (mo) { Object.keys(M[mo]).forEach(function (k) { cles[k] = true; }); });
  var cols = Object.keys(cles).sort(), ent = ["Mois"].concat(cols, ["Mis à jour"]), maj = quandApi_(new Date());
  var lignes = [ent].concat(mois.map(function (mo) {
    return ["'" + mo].concat(cols.map(function (c) { var v = M[mo][c]; return v === undefined || v === null ? "" : kpiArrondi_(v, 3); }), [maj]);
  }));
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(KPI_ONGLET_MOIS);
  if (!sh) { sh = ss.insertSheet(KPI_ONGLET_MOIS); sh.setFrozenRows(1); }
  if (sh.getLastRow() > 0) sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), ent.length)).clearContent();
  sh.getRange(1, 1, lignes.length, ent.length).setValues(casesApi_(lignes));
  sh.getRange(1, 1, 1, ent.length).setFontWeight("bold");
  return mois.length;
}

/* ---------- 1. synthèse des traites (traites_brehand.json) ---------- */
function kpiSyntheseFichier_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("KPI_SYNTHESE_FICHIER") || "").trim();
  if (id) return DriveApp.getFileById(id);
  if (typeof DriveApp.getFilesByName !== "function") return null;
  var it = DriveApp.getFilesByName(KPI_SYNTHESE_NOM), meilleur = null;
  while (it.hasNext()) { var f = it.next(); if (typeof f.isTrashed === "function" && f.isTrashed()) continue; if (!meilleur || f.getLastUpdated().getTime() > meilleur.getLastUpdated().getTime()) meilleur = f; }
  return meilleur;
}
/* fonction pure : objet de la synthèse → {iso: {statut, v}} (litres = kg ÷ densité) */
function kpiSyntheseJours_(S, densite) {
  var out = {}, dens = densite || 1.03;
  ((S && S.par_jour) || []).forEach(function (j) {
    var d = kpiJourCellule_(j.date), tot = kpiNombre_(j.lait_total_robots); if (!d || tot === null || tot <= 0) return;
    var L = j.litres || {}, lpv = j.litres_par_vache || {}, eg = kpiNombre_(L.egout), ve = kpiNombre_(L.veaux);
    var vaches = kpiNombre_(j.vaches_traites);
    if (!vaches) {                                      // jours estimés : vaches = litres ÷ litres par vache (tank principal)
      var tp = kpiNombre_(L.tank_principal), tpv = kpiNombre_(lpv.tank_principal);
      if (tp && tpv) vaches = Math.round(tp / tpv);
    }
    var v = { lait_l: tot / dens };
    if (vaches) { v.vaches = vaches; v.lait_vache = v.lait_l / vaches; }
    if (eg !== null) { v.egout_l = eg / dens; v.egout_pct = eg / tot * 100; if (vaches) v.egout_lv = v.egout_l / vaches; }
    if (ve !== null) { v.veaux_l = ve / dens; v.veaux_pct = ve / tot * 100; if (vaches) v.veaux_lv = v.veaux_l / vaches; }
    out[d] = { statut: String(j.statut || "") === "réel" ? "réel" : "estimé", v: v };
  });
  return out;
}

/* ---------- 2. « Liste des dernières traites » (une ligne par visite) ---------- */
function kpiTraitesColonnes_(table) {
  var N = function (x) { return typeof veauxLaitNorm_ === "function" ? veauxLaitNorm_(x) : String(x).toLowerCase(); };
  for (var i = 0; i < Math.min(table.length, 25); i++) {
    var h = (table[i] || []).map(N), k = function (re) { for (var j = 0; j < h.length; j++) if (re.test(h[j])) return j; return -1; };
    var c = { ligne: i, animal: k(/^n.{0,3}d.{0,2}animal$|^numero/), date: k(/date et heure de visite|^date/), prod: k(/production de la traite/),
      conso: k(/consommation totale reelle/), desc: k(/^description$/), vitesse: k(/vitesse de traite/), robot: k(/adresse peri/), tm: [] };
    /* v0.5.5 : temps mort de traite par quartier (4 colonnes AvG ArG AvD ArD sous le titre « Temps mort de traite », ligne du dessus) */
    var g = i > 0 ? (table[i - 1] || []).map(N) : [];
    for (var t = 0; t < g.length; t++) if (/temps mort/.test(g[t])) {
      for (var q = t; q < t + 4 && q < h.length; q++) if (/^(av|ar)[gd]$/.test(h[q])) c.tm.push({ col: q, quartier: h[q] });
      break;
    }
    if (c.date >= 0 && c.desc >= 0 && c.prod >= 0) return c;
  }
  return null;
}
/* fonction pure : tableau → {iso: {traites, refus, echecs, vit_s, vit_n, conc, lait, vaches (nombre), debut (minutes)}} ; jours complets seulement */
function kpiTraitesJours_(table) {
  var c = kpiTraitesColonnes_(table); if (!c) return {};
  var J = {}, dMax = "";
  for (var i = c.ligne + 1; i < table.length; i++) {
    var r = table[i] || [], an = String(r[c.animal] === undefined ? "" : r[c.animal]).trim();
    if (c.animal >= 0 && !/^\d+$/.test(an)) continue;                                  // lignes AVG / SUM
    var brut = r[c.date], d = typeof veauxLaitDate_ === "function" ? veauxLaitDate_(brut) : kpiJourCellule_(brut);
    if (!d) continue;
    var hm = brut instanceof Date ? brut.getHours() * 60 + brut.getMinutes() : (function (m) { return m ? +m[1] * 60 + +m[2] : 0; })(/(\d{1,2}):(\d{2})/.exec(String(brut)));
    var j = J[d] || (J[d] = { traites: 0, refus: 0, echecs: 0, vit_s: 0, vit_n: 0, conc: 0, lait: 0, vaches: {}, debut: 24 * 60, rob: {}, tm: {} });
    var rb = c.robot >= 0 ? String(r[c.robot] === undefined ? "" : r[c.robot]).trim() : "", R = rb ? (j.rob[rb] || (j.rob[rb] = { echecs: 0, conc: 0, lait: 0 })) : null;
    j.debut = Math.min(j.debut, hm); if (d > dMax) dMax = d;
    var desc = typeof veauxLaitNorm_ === "function" ? veauxLaitNorm_(r[c.desc]) : String(r[c.desc] || "").toLowerCase();
    var prod = (typeof veauxLaitNombre_ === "function" ? veauxLaitNombre_(r[c.prod]) : kpiNombre_(r[c.prod])) || 0;
    var conso = c.conso >= 0 ? ((typeof veauxLaitNombre_ === "function" ? veauxLaitNombre_(r[c.conso]) : kpiNombre_(r[c.conso])) || 0) : 0;
    if (/intervalle traite mini/.test(desc)) j.refus++;
    else if (desc === "" || /heure de blocage/.test(desc)) { /* visite pendant le blocage : ni refus ni échec */ }
    else if (!/^reussite$/.test(desc)) { j.echecs++; if (R) R.echecs++; }
    if (prod > 0) { j.traites++; j.lait += prod; if (R) R.lait += prod; }
    if (R) R.conc += conso;
    if (prod > 0 && /^reussite$/.test(desc)) {
      j.vaches[an || ("l" + i)] = true;
      c.tm.forEach(function (x) {
        var m = /^(\d+):(\d{2})$/.exec(String(r[x.col] === undefined ? "" : r[x.col]).trim()); if (!m) return;
        var cle = (rb || "?") + " " + x.quartier, o = j.tm[cle] || (j.tm[cle] = { s: 0, n: 0 }); o.s += +m[1] * 60 + +m[2]; o.n++;
      });
      var vit = c.vitesse >= 0 ? (typeof veauxLaitNombre_ === "function" ? veauxLaitNombre_(r[c.vitesse]) : kpiNombre_(r[c.vitesse])) : null;
      if (vit && vit > 0) { j.vit_s += vit; j.vit_n++; }
    }
    j.conc += conso;
  }
  var dates = Object.keys(J).sort(), out = {};
  dates.forEach(function (d, k) {
    if (d >= dMax) return;                                         // dernier jour du fichier : pas fini
    if (k === 0 && J[d].debut > 120) return;                       // premier jour commencé après 2 h : incomplet
    var j = J[d], nv = Object.keys(j.vaches).length;
    out[d] = { traites: j.traites, refus: j.refus, echecs: j.echecs, vitesse: j.vit_n ? j.vit_s / j.vit_n : null, conc: j.conc, lait: j.lait, vaches: nv };
    /* v0.5.5 : par robot (échecs, concentré pour 100 kg) et temps mort par robot et quartier */
    var robs = Object.keys(j.rob);
    if (robs.length) out[d].robotEchecsMax = Math.max.apply(null, robs.map(function (x) { return j.rob[x].echecs; }));
    var c100 = robs.filter(function (x) { return j.rob[x].lait > 200; }).map(function (x) { return j.rob[x].conc / j.rob[x].lait * 100; });
    if (c100.length >= 2) {
      var moy = c100.reduce(function (a, b) { return a + b; }, 0) / c100.length;
      if (moy > 0) out[d].concEcart = Math.max.apply(null, c100.map(function (v) { return Math.abs(v - moy) / moy * 100; }));
    }
    var tms = Object.keys(j.tm), ts = 0, tn = 0, tmax = null;
    tms.forEach(function (k) { var o = j.tm[k]; ts += o.s; tn += o.n; if (o.n >= 20 && (tmax === null || o.s / o.n > tmax)) tmax = o.s / o.n; });
    if (tn) out[d].tempsMort = ts / tn;
    if (tmax !== null) out[d].tempsMortMax = tmax;
  });
  return out;
}
function kpiTraitesEnKpi_(a) {
  var v = { echecs: a.echecs, _csv_lait_kg: a.lait, _csv_vaches: a.vaches };
  if (a.vaches) { v.traites_vache = a.traites / a.vaches; v.refus_vache = a.refus / a.vaches; }
  if (a.vitesse) v.vitesse = a.vitesse;
  if (a.lait > 0) v.conc_100 = a.conc / a.lait * 100;
  if (a.robotEchecsMax !== undefined) v.robot_echecs_max = a.robotEchecsMax;
  if (a.concEcart !== undefined) v.conc_robot_ecart = a.concEcart;
  if (a.tempsMort !== undefined) v.temps_mort_s = a.tempsMort;
  if (a.tempsMortMax !== undefined) v.temps_mort_max_s = a.tempsMortMax;
  return v;
}
function kpiTraitesFichiers_() {
  if (typeof veauxLaitDossier_ !== "function") return [];
  var dossier; try { dossier = veauxLaitDossier_(); } catch (e) { return []; }
  var l = [], prendre = function (it) { while (it.hasNext()) { var f = it.next(); if (/\.(csv|txt)$/i.test(String(f.getName())) || /^text\//.test(String(f.getMimeType ? f.getMimeType() : ""))) l.push(f); } };
  prendre(dossier.getFiles());
  var s = dossier.getFoldersByName("importés"); if (s.hasNext()) prendre(s.next().getFiles());
  return l;
}

/* ---------- 3. dossier « KPI – données » (JSON des Claude) ---------- */
function kpiDonneesFichiers_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("KPI_DONNEES_DOSSIER") || "").trim(), d = null;
  if (id) d = DriveApp.getFolderById(id);
  else { var it = DriveApp.getFoldersByName(KPI_DONNEES_DOSSIER_NOM); if (it.hasNext()) d = it.next(); }
  if (!d) return null;
  var l = [], f = d.getFiles();
  while (f.hasNext()) { var x = f.next(); if (/\.json$/i.test(String(x.getName()))) l.push(x); }
  return l;
}
/* fonction pure : objet JSON → {iso: {id: nombre}} ; seuls les KPI « donnees » et les champs bruts connus sont pris */
function kpiDonneesJours_(o) {
  var out = {}, permis = {};
  KPI_DEFS.forEach(function (d) { if (d.source === "donnees") permis[d.id] = true; });
  KPI_BRUTS.forEach(function (k) { permis[k] = true; });
  ["l7_prod", "l7_vache", "l7_livre", "ecart_l7", "ecart_pct", "ratio_mgmp"].forEach(function (k) { delete permis[k]; });   // toujours recalculés ici
  if (!o || String(o.format || "") !== "arvorik-kpi-1") return out;
  (o.jours || []).forEach(function (j) {
    var d = kpiJourCellule_(j && j.date); if (!d) return;
    Object.keys(j).forEach(function (k) { if (permis[k]) { var n = kpiNombre_(j[k]); if (n !== null) (out[d] = out[d] || {})[k] = n; } });
  });
  return out;
}
/* fonction pure : objet JSON → {« aaaa-mm »: {champ: nombre}} (santé du mois : taux et nombres de cas) */
function kpiDonneesMois_(o) {
  var out = {};
  if (!o || String(o.format || "") !== "arvorik-kpi-1") return out;
  (o.mois || []).forEach(function (m) {
    var mo = String(m && m.mois || ""); if (!/^\d{4}-\d{2}$/.test(mo)) return;
    Object.keys(m).forEach(function (k) {
      if (k === "mois" || !/^[a-z0-9_]{2,40}$/.test(k)) return;
      var n = kpiNombre_(m[k]); if (n !== null) (out[mo] = out[mo] || {})[k] = n;
    });
  });
  return out;
}

/* ---------- 3 bis. Infolabo : CSV déposés par le Claude de Kevin (dossier « Infolabo – Lait livré et qualité » ;
   propriété facultative KPI_INFOLABO_DOSSIER). Colonnes : Date de collecte | Date du résultat | Litres | TB (g/L) | TP (g/L) |
   Cellules (milliers/mL) | Germes | Inhibiteurs | Lipolyse | Source. TB/TP en g/L → g/kg (÷ densité) ; en g/kg : gardés. ---------- */
/* v0.5.4 (07/12, 12 h 31, décision de Kevin) : le Claude de Kevin tient UN seul tableur, complété chaque jour et partagé avec
   le compte de la base : trouvé par son nom (même s'il est dans le Drive de Kevin), en plus des fichiers du dossier. */
function kpiInfolaboFichiers_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("KPI_INFOLABO_DOSSIER") || "").trim(), d = null, l = [], vus = {};
  var prendre = function (x) {
    var t = String(x.getMimeType ? x.getMimeType() : "");
    if (vus[x.getId()] || (typeof x.isTrashed === "function" && x.isTrashed())) return;
    if (/\.(csv|txt|xlsx?)$/i.test(String(x.getName())) || /^text\/|spreadsheet/.test(t)) { vus[x.getId()] = true; l.push(x); }
  };
  if (id) d = DriveApp.getFolderById(id);
  else { var it = DriveApp.getFoldersByName(KPI_INFOLABO_DOSSIER_NOM); if (it.hasNext()) d = it.next(); }
  if (d) { var f = d.getFiles(); while (f.hasNext()) prendre(f.next()); }
  if (typeof DriveApp.getFilesByName === "function") { var u = DriveApp.getFilesByName(KPI_INFOLABO_FICHIER_NOM); while (u.hasNext()) prendre(u.next()); }
  return d || l.length ? l : null;
}
/* fonction pure : tableau → {iso de la collecte: {livre_l, tb, tp, cellules, uree}} (g/kg ; urée en mg/L) */
function kpiInfolaboJours_(table, densite) {
  var N = function (x) { return typeof veauxLaitNorm_ === "function" ? veauxLaitNorm_(x) : String(x).toLowerCase(); };
  var dens = densite || 1.03, c = null, out = {};
  for (var i = 0; i < Math.min(table.length, 15) && !c; i++) {
    var h = (table[i] || []).map(N), k = function (re) { for (var j = 0; j < h.length; j++) if (re.test(h[j])) return j; return -1; };
    var o = { ligne: i, date: k(/date de collecte|^collecte|^date$/), litres: k(/^litres?|volume|quantite/), tb: k(/^tb\b|taux butyreux/), tp: k(/^tp\b|taux proteique/), cell: k(/cellules/), uree: k(/^uree|\buree\b/) };
    if (o.date >= 0 && (o.litres >= 0 || o.tb >= 0 || o.cell >= 0)) { o.entetes = table[i]; c = o; }
  }
  if (!c) return out;
  var parL = function (col) { return col >= 0 && /g\s*\/\s*l\b|g\/l$/i.test(String(c.entetes[col])) && !/kg/i.test(String(c.entetes[col])); };
  var tbL = parL(c.tb), tpL = parL(c.tp);
  var ureeDl = c.uree >= 0 && /mg\s*\/\s*dl/i.test(String(c.entetes[c.uree]));   // urée en mg/dL : ×10 = mg/L
  var nb = function (v) { return typeof veauxLaitNombre_ === "function" ? veauxLaitNombre_(v) : kpiNombre_(v); };
  for (var r = c.ligne + 1; r < table.length; r++) {
    var L = table[r] || [], d = kpiJourCellule_(L[c.date]); if (!d) continue;
    var j = out[d] = out[d] || {};
    var li = c.litres >= 0 ? nb(L[c.litres]) : null, tb = c.tb >= 0 ? nb(L[c.tb]) : null, tp = c.tp >= 0 ? nb(L[c.tp]) : null, ce = c.cell >= 0 ? nb(L[c.cell]) : null, ur = c.uree >= 0 ? nb(L[c.uree]) : null;
    if (li !== null && li > 0) j.livre_l = li;
    if (tb !== null && tb > 0) j.tb = tbL ? tb / dens : tb;
    if (tp !== null && tp > 0) j.tp = tpL ? tp / dens : tp;
    if (ce !== null && ce >= 0) j.cellules = ce;
    if (ur !== null && ur > 0) j.uree = ureeDl ? ur * 10 : ur;   // urée du tank, mg/L ; illisible ou absente : rien
    if (!Object.keys(j).length) delete out[d];
  }
  return out;
}

/* ---------- 4. saisies de l'appli : refus du matin VL, ration validée avant 8 h ---------- */
function kpiObjets_(nom, n) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], k = Math.min(sh.getLastRow() - 1, n);
  return sh.getRange(sh.getLastRow() - k + 1, 1, k, ent.length).getValues().map(function (r) { var o = {}; ent.forEach(function (e, i) { o[String(e)] = r[i]; }); return o; });
}
function kpiHeure_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tzApi_(), "HH:mm");
  var m = /(\d{1,2})[:h](\d{2})/.exec(String(v || "")); return m ? (m[1].length < 2 ? "0" : "") + m[1] + ":" + m[2] : "";
}
/* → {iso: {refus_vl, ration_8h}} sur les n dernières lignes ; ration_8h du jour seulement après 8 h (sinon « pas encore ») */
function kpiSaisies_(n, maintenant) {
  var out = {}, auj = kpiIso_(maintenant || new Date()), hNow = kpiHeure_(maintenant || new Date());
  var R = typeof REFUS_ONGLET !== "undefined" ? REFUS_ONGLET : "Refus";
  kpiObjets_(R, n || 400).forEach(function (o) {
    if (String(o.code_lot) !== "VL_BREHAND") return;
    var d = kpiJourCellule_(o.date), kg = kpiNombre_(o.kg_restant), h = kpiHeure_(o.heure); if (!d || kg === null) return;
    var j = out[d] = out[d] || {};
    if (j._h === undefined || h < j._h) { j._h = h; j.refus_vl = kg; }          // le premier refus du jour = celui du matin
  });
  var P = typeof MEL_PLANS !== "undefined" ? MEL_PLANS : "Plans validés", vus = {};
  kpiObjets_(P, n || 400).forEach(function (o) {
    var d = kpiJourCellule_(o.date); if (!d) return; vus[d] = true;
    var j = out[d] = out[d] || {};
    if (String(o.decision) === "Validée" && kpiHeure_(o.heure) < "08:00") j.ration_8h = 1;
    else if (j.ration_8h === undefined) j.ration_8h = 0;
  });
  /* jours sans aucune ligne « Plans validés » depuis la première : ration pas validée (0) */
  var dv = Object.keys(vus).sort();
  if (dv.length) for (var d0 = dv[0]; d0 <= auj && d0 >= dv[0]; d0 = kpiDecale_(d0, 1)) { var jj = out[d0] = out[d0] || {}; if (jj.ration_8h === undefined) jj.ration_8h = 0; }
  Object.keys(out).forEach(function (d) { delete out[d]._h; if (d === auj && out[d].ration_8h === 0 && hNow < "08:00") delete out[d].ration_8h; });
  return out;
}

/* ---------- 4 bis. ration des vaches laitières (mélangeuse) : par jour, par vache du lot ----------
   Nouvelle appli : onglet « Consommations_jour » (lot VL_BREHAND : kg brut, % MS, animaux).
   Ancienne mélangeuse (jusqu'à la bascule) : onglet « Historique rations » (lot « Vaches laitieres », kg chargés),
   % MS d'après « Ration_100 » et « Analyse MS ». La catégorie vient du référentiel des aliments (Aliments.gs) ; s'il ne
   sait pas, d'après le nom. Tout ce qui n'est pas fourrage (concentrés, minéraux, additifs) compte dans le concentré
   total ; l'eau est ignorée. */
function kpiFourrageNom_(nom) {
  var n = String(nom || "");
  if (/farine|orge.*ma[iï]s/i.test(n) && !/ensil/i.test(n)) return false;   // « 2/3 orge + 1/3 farine de maïs » sans code (ancienne feuille)
  return /ma[iï]s|herbe|paille|foin|ensil|enrubann|luzerne|ray.?grass|d[ée]rob|pulpe|betterave|m[ée]teil|m[ée]tha|fourrage|ma[iï]s/i.test(n);
}
/* → {cat: "fourrage" | "concentre" | "mineral" | "additif" | "eau", classe: false si seul le nom a parlé}
   memo (facultatif) : le référentiel n'est demandé qu'une fois par aliment et par calcul */
function kpiCategorie_(nom, code, memo) {
  var c = String(code || "").trim().toUpperCase(), cle = c + "|" + String(nom || "");
  if (memo && memo[cle]) return memo[cle];
  var cat = typeof aliments_categorie_ === "function" ? aliments_categorie_(c, nom) : "";
  if (!cat && c === "A016") cat = "concentre";                        // orge + farine de maïs : jamais un fourrage
  var r = cat ? { cat: cat, classe: true } : { cat: kpiFourrageNom_(nom) ? "fourrage" : "concentre", classe: false };
  if (memo) memo[cle] = r;
  return r;
}
function kpiFourrage_(nom, code) { return kpiCategorie_(nom, code).cat === "fourrage"; }
function kpiEau_(nom) { return /^\s*eau\b/i.test(String(nom || "")); }
function kpiCle_(x) { return typeof veauxLaitNorm_ === "function" ? veauxLaitNorm_(x) : String(x || "").toLowerCase().trim(); }
/* « Ration_100 » et « Analyse MS » → {nom normalisé: % MS}, et le concentré robot de la ration (kg brut/vache) */
/* v0.5.6b : la feuille mélangeuse EN SERVICE (propriété MEL_SHEET_ID, lecture seule) ; la base n'en a qu'une vieille copie */
function kpiMelSs_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("MEL_SHEET_ID") || "").trim();
  if (!id) return null;
  try { return SpreadsheetApp.openById(id); } catch (e) { return null; }
}
function kpiObjetsDe_(ss, nom, n) {
  var sh = ss && ss.getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], k = Math.min(sh.getLastRow() - 1, n);
  return sh.getRange(sh.getLastRow() - k + 1, 1, k, ent.length).getValues().map(function (r) { var o = {}; ent.forEach(function (e, i) { o[String(e)] = r[i]; }); return o; });   // lecture seule
}
function kpiRationMs_() {
  var ms = {}, robot = null, ss = kpiMelSs_() || SpreadsheetApp.getActive(), baseMs = 0, baseConc = 0, memo = {};
  var lire = function (nom, colNom, colMs, debut) {
    var sh = ss.getSheetByName(nom); if (!sh || sh.getLastRow() < debut) return;
    sh.getRange(debut, 1, sh.getLastRow() - debut + 1, Math.max(colMs, 8)).getValues().forEach(function (r) {
      var n = String(r[colNom - 1] || "").trim(), v = kpiNombre_(String(r[colMs - 1]).replace("%", ""));
      if (!n || v === null) return;
      if (v > 0 && v <= 1) v = v * 100;                                // 0,358 (format %) → 35,8
      if (v > 0 && v <= 100 && ms[kpiCle_(n)] === undefined) ms[kpiCle_(n)] = v;
      if (/concentr[ée] robot/i.test(n) && nom === "Ration_100") { var b = kpiNombre_(r[7]); if (b) robot = b; }   // « RATION A DISTRIBUER » kg brut
      /* v0.5.6b : ration de base VL (kg MS et concentré par vache à 100 %) → objectifs de l'Accueil */
      if (nom === "Ration_100" && !/total|concentr[ée] robot/i.test(n) && !kpiEau_(n)) {
        var kms = kpiNombre_(r[6]), kb = kpiNombre_(r[7]);
        if (!(kms > 0) && kb > 0 && v > 0) kms = kb * v / 100;         // kg MS absents : kg brut × % MS
        if (kms > 0 && kms < 40) baseMs += kms;
        var cat = kpiCategorie_(n, "", memo).cat;
        if (kb > 0 && kb < 60 && cat !== "fourrage" && cat !== "eau") baseConc += kb;
      }
    });
  };
  lire("Analyse MS", 1, 2, 5);
  lire("Ration_100", 1, 2, 5);
  return { ms: ms, robot: robot, baseMs: baseMs || null, baseConc: baseConc || null };
}
/* → {iso: {_mix_ms_vache, _mix_conc_vache, _mix_ms_pct, _mix_animaux, _robot_def}}
   Un chargement de N jours est réparti sur N jours (pas au-delà d'aujourd'hui).
   pasClasses (facultatif) : rempli avec {nom d'aliment: dernier jour} pour ceux que le référentiel ne connaît pas. */
function kpiRationJours_(pasClasses) {
  var R = kpiRationMs_(), J = {}, nouveaux = {}, memo = {}, auj = kpiIso_(new Date());
  var ajouter = function (d, aliment, code, kgJour, msPct, animaux) {
    if (!d || !kgJour || isNaN(kgJour) || kpiEau_(aliment)) return;
    var C = kpiCategorie_(aliment, code, memo), fourrage = C.cat === "fourrage";
    if (C.cat === "eau") return;
    if (pasClasses && !C.classe && !(pasClasses[aliment] >= d)) pasClasses[aliment] = d;
    var j = J[d] = J[d] || { ms: 0, brut: 0, conc: 0, animaux: 0, sansMs: 0 };
    var m = msPct > 0 ? msPct : R.ms[kpiCle_(aliment)];
    if (!(m > 0)) m = fourrage ? null : 88;                            // concentré sans % MS connu : 88 %
    if (m) { j.ms += kgJour * m / 100; j.brut += kgJour; } else j.sansMs += kgJour;
    if (!fourrage) j.conc += kgJour;
    if (animaux > j.animaux) j.animaux = animaux;
  };
  /* kgJour = kg d'un jour entier ; N = jours couverts (le dernier jour peut n'être qu'une partie) */
  var repartir = function (d, aliment, code, kgJour, N, msPct, animaux) {
    N = N > 0 ? Math.min(N, 31) : 1;
    for (var i = 0; i < N; i++) {
      var di = i ? kpiDecale_(d, i) : d;
      if (i && di > auj) break;
      ajouter(di, aliment, code, kgJour * Math.min(1, N - i), msPct, animaux);
    }
  };
  /* v0.5.9 : une mélangeuse de l'ancienne feuille recopiée dans Consommations_jour (même clé) n'est comptée qu'une fois ;
     le code provisoire VL_FEUILLE compte comme les VL ; « FOIN » de l'ancienne feuille = foin broyé (réglage aliments.alias) */
  var ids = {}, alias = typeof mel_alias_ === "function" ? mel_alias_() : { foin: { ms: 88 } };
  kpiObjets_(typeof MEL_CONSO !== "undefined" ? MEL_CONSO : "Consommations_jour", 4000).forEach(function (o) {
    var lot = String(o.code_lot); if (lot !== "VL_BREHAND" && lot !== "VL_FEUILLE") return;
    var d = kpiJourCellule_(o.date); if (!d) return; nouveaux[d] = true;
    if (o.id_chargement) ids[String(o.id_chargement)] = true;
    repartir(d, o.aliment, o.code_ferme, kpiNombre_(o.kg_brut_jour), kpiNombre_(o.jours_couverts), kpiNombre_(o.ms_pct), kpiNombre_(o.animaux) || 0);
  });
  /* v0.5.6b : « Historique rations » de la feuille EN SERVICE (la base n'en a qu'une copie du 06/12) ; un même jour peut avoir
     une mélangeuse dans l'appli et une dans la feuille : on additionne */
  var melSs = kpiMelSs_();
  kpiObjetsDe_(melSs || SpreadsheetApp.getActive(), "Historique rations", 3000).forEach(function (o) {
    if (!/vaches lait/i.test(kpiCle_(o["Lot"])) || String(o["Ligne"]) !== "Aliment") return;
    if (o["Cle"] && ids[String(o["Cle"])]) return;   // déjà compté par Consommations_jour (double comptage corrigé, v0.5.9)
    var d = kpiJourCellule_(o["Date"]); if (!d) return;
    var jc = kpiNombre_(o["Jours couverts"]) || 1, kg = kpiNombre_(o["Charge ou sorti (kg)"]), al = alias[String(o["Aliment ou etape"] || "").toLowerCase().trim()];
    repartir(d, al && al.aliment ? al.aliment : o["Aliment ou etape"], al && (al.code || al.code_ferme), kg ? kg / jc : 0, jc, al && al.ms ? al.ms : null, kpiNombre_(o["Animaux"]) || 0);
  });
  var out = {};
  Object.keys(J).forEach(function (d) {
    var j = J[d]; if (!(j.animaux > 0) || !(j.ms > 0) || j.sansMs > j.brut * 0.2) return;   // trop d'aliments sans % MS : pas de calcul
    out[d] = { _mix_ms_vache: j.ms / j.animaux, _mix_conc_vache: j.conc / j.animaux, _mix_ms_pct: j.ms / j.brut * 100, _mix_animaux: j.animaux, _mix_brut_vache: j.brut / j.animaux };
    if (R.robot) out[d]._robot_def = R.robot;
  });
  return out;
}
/* refus du matin des vaches laitières, ancien onglet « Refus » de la v0.2 (colonne « VL (kg) ») : {iso: kg} */
function kpiRefusV02_() {
  var out = {};
  kpiObjets_(typeof REFUS_ONGLET !== "undefined" ? REFUS_ONGLET : "Refus", 400).forEach(function (o) {
    if (o["VL (kg)"] === undefined) return;
    var d = kpiJourCellule_(o["Date"]), kg = kpiNombre_(o["VL (kg)"]);
    if (d && kg !== null && out[d] === undefined) out[d] = kg;
  });
  return out;
}

/* ---------- 5. relevé de l'heure (comme Kevin le verrait) ---------- */
function kpiReleve_() {
  var k = { prenom: "Kevin", role: "kevin" }, v = {}, notes = [];
  try {
    /* resume : les alertes rouges envoyées par les téléphones (24 h) comptent aussi */
    var al = typeof jr_alertesPour_ === "function" ? jr_alertesPour_(k, { resume: true }) : [];
    v.alertes_rouges = al.filter(function (a) { return a.niveau === "rouge"; }).length;
    v.alertes_oranges = al.filter(function (a) { return a.niveau === "orange"; }).length;
    v.stocks_bas = al.filter(function (a) { return a.module === "stocks" && (a.niveau === "rouge" || a.niveau === "orange"); }).length;
  } catch (e) { notes.push("alertes : " + texteCourtApi_((e && e.message) || e, 80)); }
  /* stocks : le calcul de l'écran Stocks, en LECTURE seule (pas stocksEtat_, qui marque les alertes « vues » et
     empêcherait le message à Kevin) : commandes à passer (attention) ou urgentes */
  try {
    if (typeof stocksCalculer_ === "function" && typeof stocksReglages_ === "function") {
      var tz = typeof stocksTz_ === "function" ? stocksTz_() : tzApi_(), aujS = typeof stocksAuj_ === "function" ? stocksAuj_(tz) : kpiIso_(new Date());
      var R = stocksReglages_(), L = stocksLivraisons_(), PV = stocksPrevisionServeur_(R);
      var E = stocksCalculer_({ livraisons: L.lignes, consommations: stocksConsommations_(tz), releves: stocksLireReleves_(tz), relevesCouloirs: stocksLireCouloirs_(tz),
        bons: stocksBonsPourCalcul_(tz), prevision: PV.prevision }, R, aujS);
      v.stocks_bas = (E.alertes || []).filter(function (a) { return a.niveau === "urgent" || a.niveau === "attention"; }).length;
    }
  } catch (e) { notes.push("stocks : " + texteCourtApi_((e && e.message) || e, 80)); }
  try { if (typeof sante_aRevoir_ === "function") { var s = sante_aRevoir_(k), vus = {}; s.forEach(function (x) { vus[x.animal] = true; }); v.sante_revoir = Object.keys(vus).length; } }
  catch (e) { notes.push("santé : " + texteCourtApi_((e && e.message) || e, 80)); }
  try { if (typeof santeApi_ === "function" && typeof santeListeFichier_ === "function" && santeListeFichier_()) { var L = santeApi_(); if (L && !L.erreur) v.alertes_robots = (L.rappels || []).length; } }
  catch (e) { notes.push("robots : " + texteCourtApi_((e && e.message) || e, 80)); }
  try { if (typeof reproAttendus_ === "function") v.velages_7j = (reproAttendus_(7) || []).filter(function (x) { return !x.depasse; }).length; }
  catch (e) { notes.push("repro : " + texteCourtApi_((e && e.message) || e, 80)); }
  return { v: v, notes: notes };
}
function kpiEtat_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("KPI_ETAT") || "{}") || {}; } catch (e) { return {}; } }
function kpiEtatEcrire_(e) { PropertiesService.getScriptProperties().setProperty("KPI_ETAT", JSON.stringify(e).slice(0, 8500)); }

/* ---------- calculs entre sources (fonction pure) ---------- */
function kpiDerives_(jours) {
  var dates = Object.keys(jours).sort();
  dates.forEach(function (d) {
    var v = jours[d].v;
    if (v.lait_l === undefined && v._csv_lait_kg) {             // la synthèse n'a pas ce jour : l'export des traites dépanne
      var dens = kpiDensite_(); v.lait_l = v._csv_lait_kg / dens;
      if (v._csv_vaches) { v.vaches = v._csv_vaches; v.lait_vache = v.lait_l / v.vaches; }
      if (!jours[d].statut) jours[d].statut = "réel";
    }
    if (v.livre_l === undefined && v.livre_kg) v.livre_l = v.livre_kg / kpiDensite_();
    delete v.l7_prod; delete v.l7_vache; delete v.l7_livre; delete v.ratio_mgmp; delete v.ecart_l7; delete v.ecart_pct;
    if (v.mg && v.mp) { v.ratio_mgmp = v.mg / v.mp; if (v.lait_l) v.l7_prod = v.lait_l * (v.mg + v.mp) / 7; }
    if (v.l7_prod && v.vaches > 0) v.l7_vache = v.l7_prod / v.vaches;   // v0.5.9
    if (v.livre_l && v.tb && v.tp) v.l7_livre = v.livre_l * (v.tb + v.tp) / 70;
  });
  /* ration : MS distribuée, concentré total, efficacité (les refus ne sont pas retirés) */
  /* v0.5.6b (Kevin, 07/12) : une mélangeuse couvre rarement pile une journée : moyenne sur les 7 derniers jours.
     Jours comptés = ceux qui ont du distribué ; diviseur = vaches du lot de ces jours (vaches-jours). Moins de 3 : rien.
     Concentré du robot : le réel (export des traites) pour CHAQUE jour compté, sinon rien. Jamais de valeur théorique.
     Efficacité : lait à 7 % (kg) des mêmes jours ÷ MS ; MG ou MP absente un jour : pas d'efficacité.
     Calculé seulement pour un jour où il y a eu une distribution. */
  var dens = kpiDensite_();
  dates.forEach(function (d) {
    var v = jours[d].v; delete v.ms_vache; delete v.conc_total_vache; delete v.conc_total_100; delete v.efficacite; delete v._ration_trous;
    if (!v._mix_ms_vache || !v._mix_animaux) return;
    var msT = 0, concT = 0, vj = 0, n = 0, robotKg = 0, laitKg = 0, l7Kg = 0, robotOk = true, laitOk = true, l7Ok = true;
    for (var k = 0; k < 7; k++) {
      var w = jours[kpiDecale_(d, -k)]; w = w && w.v;
      if (!w || !w._mix_ms_vache || !w._mix_animaux) continue;
      n++; vj += w._mix_animaux; msT += w._mix_ms_vache * w._mix_animaux; concT += (w._mix_conc_vache || 0) * w._mix_animaux;
      if (w.conc_100 && w._csv_lait_kg && w._csv_vaches) robotKg += w.conc_100 / 100 * w._csv_lait_kg; else robotOk = false;
      if (w.lait_l) { laitKg += w.lait_l * dens; if (w.mg && w.mp) l7Kg += w.lait_l * dens * (w.mg + w.mp) / 7; else l7Ok = false; }
      else { laitOk = false; l7Ok = false; }
    }
    v._ration_trous = 7 - n;
    if (n < 3 || !robotOk) return;
    var msTotale = msT + robotKg * 0.88, concTotal = concT + robotKg;
    v.ms_vache = msTotale / vj;
    v.conc_total_vache = concTotal / vj;
    if (laitOk && laitKg > 0) v.conc_total_100 = concTotal / laitKg * 100;
    if (l7Ok && msTotale > 0) v.efficacite = l7Kg / msTotale;
  });
  /* écart par collecte : lait 7 % produit des jours [collecte précédente ; veille de cette collecte] − lait 7 % livré */
  var collectes = dates.filter(function (d) { return jours[d].v.l7_livre; });
  collectes.forEach(function (c, i) {
    if (!i) return;
    var p = collectes[i - 1], n = 0, somme = 0, ok = true;
    for (var d = p; d < c; d = kpiDecale_(d, 1)) { n++; var x = jours[d] && jours[d].v.l7_prod; if (!x) { ok = false; break; } somme += x; }
    if (!ok || n < 1 || n > 4) return;
    jours[c].v.ecart_l7 = somme - jours[c].v.l7_livre;
    jours[c].v.ecart_pct = (somme - jours[c].v.l7_livre) / somme * 100;
  });
  return jours;
}

/* ---------- relevé : appelé par rapportsVeille (toutes les 10 min) ou par Kevin (forcer) ---------- */
function kpiVeille_(forcer) {
  var e = kpiEtat_(), props = PropertiesService.getScriptProperties(), maintenant = new Date(), changes = [];
  var vus; try { vus = JSON.parse(props.getProperty("KPI_VUS") || "{}") || {}; } catch (x) { vus = {}; }
  var aLire = { synthese: null, traites: [], donnees: [] };
  var sf = null;
  try { sf = kpiSyntheseFichier_(); } catch (x) { e.synthese = { erreur: texteCourtApi_((x && x.message) || x, 160) }; }
  if (sf) { var cs = "s:" + sf.getId() + "@" + sf.getLastUpdated().getTime(); if (forcer || !vus[cs]) aLire.synthese = { f: sf, cle: cs }; }
  else if (!e.synthese || !e.synthese.erreur) e.synthese = { absent: true, nom: KPI_SYNTHESE_NOM };
  try { kpiTraitesFichiers_().forEach(function (f) { var c = "t:" + f.getId() + "@" + f.getLastUpdated().getTime(); if (!vus[c]) aLire.traites.push({ f: f, cle: c }); }); }
  catch (x) { e.traites = { erreur: texteCourtApi_((x && x.message) || x, 160) }; }
  var df = null;
  try { df = kpiDonneesFichiers_(); } catch (x) { e.donnees = { erreur: texteCourtApi_((x && x.message) || x, 160) }; }
  if (df) df.forEach(function (f) { var c = "d:" + f.getId() + "@" + f.getLastUpdated().getTime(); if (forcer || !vus[c]) aLire.donnees.push({ f: f, cle: c }); });
  e.donneesDossier = df !== null;
  aLire.infolabo = [];
  var inf = null;
  try { inf = kpiInfolaboFichiers_(); } catch (x) { e.infolabo = { erreur: texteCourtApi_((x && x.message) || x, 160) }; }
  if (inf) inf.forEach(function (f) { var c = "i:" + f.getId() + "@" + f.getLastUpdated().getTime(); if (forcer || !vus[c]) aLire.infolabo.push({ f: f, cle: c }); });
  e.infolaboDossier = inf !== null;
  var heure = Utilities.formatDate(maintenant, tzApi_(), "yyyy-MM-dd HH");
  var aFaire = forcer || aLire.synthese || aLire.traites.length || aLire.donnees.length || aLire.infolabo.length || e.heure !== heure;
  if (!aFaire) return { rien: true, etat: e };

  var lu = kpiLireTable_(), jours = {}, mois = null, moisModifies = false;
  Object.keys(lu.jours).forEach(function (d) { jours[d] = { statut: lu.jours[d].statut, v: JSON.parse(JSON.stringify(lu.jours[d].v)) }; });
  var jour = function (d) { return jours[d] || (jours[d] = { statut: "", v: {} }); };
  if (aLire.synthese) {
    try {
      var S = JSON.parse(aLire.synthese.f.getBlob().getDataAsString("UTF-8")), SJ = kpiSyntheseJours_(S, kpiDensite_());
      Object.keys(SJ).forEach(function (d) { var j = jour(d); j.statut = SJ[d].statut; Object.keys(SJ[d].v).forEach(function (k) { j.v[k] = SJ[d].v[k]; }); });
      vus[aLire.synthese.cle] = Date.now();
      e.synthese = { quand: quandApi_(maintenant), jours: Object.keys(SJ).length, dernier: S.dernier_jour || "", misAJour: S.mis_a_jour || "", premierReel: Object.keys(SJ).sort().filter(function (d) { return SJ[d].statut === "réel"; })[0] || "" };
      changes.push("synthèse");
    } catch (x) { e.synthese = { quand: quandApi_(maintenant), erreur: texteCourtApi_((x && x.message) || x, 160) }; }
  }
  var nT = 0;
  aLire.traites.sort(function (a, b) { return a.f.getLastUpdated().getTime() - b.f.getLastUpdated().getTime(); }).slice(0, 12).forEach(function (x) {
    try {
      var T = kpiTraitesJours_(veauxLaitTableFichier_(x.f) || []);
      Object.keys(T).forEach(function (d) { var v = kpiTraitesEnKpi_(T[d]), j = jour(d); Object.keys(v).forEach(function (k) { if (v[k] !== null && v[k] !== undefined) j.v[k] = v[k]; }); });
      vus[x.cle] = Date.now(); nT++;
      e.traites = { quand: quandApi_(maintenant), fichier: texteCourtApi_(x.f.getName(), 120), jours: Object.keys(T).length };
    } catch (y) { vus[x.cle] = Date.now(); e.traites = { quand: quandApi_(maintenant), fichier: texteCourtApi_(x.f.getName(), 120), erreur: texteCourtApi_((y && y.message) || y, 160) }; }
  });
  if (nT) changes.push(nT + " export(s) des traites");
  aLire.donnees.forEach(function (x) {
    try {
      var o = JSON.parse(x.f.getBlob().getDataAsString("UTF-8")), DJ = kpiDonneesJours_(o), DM = kpiDonneesMois_(o);
      try { if (o && o.details) kpiDetailsEcrire_(o.details); } catch (z) { /* détails facultatifs */ }
      Object.keys(DJ).forEach(function (d) { var j = jour(d); Object.keys(DJ[d]).forEach(function (k) { j.v[k] = DJ[d][k]; }); });
      if (Object.keys(DM).length) {
        mois = mois || kpiLireMois_(); moisModifies = true;
        Object.keys(DM).forEach(function (mo) { var m = mois[mo] = mois[mo] || {}; Object.keys(DM[mo]).forEach(function (k) { m[k] = DM[mo][k]; }); });
      }
      vus[x.cle] = Date.now();
      e.donnees = { quand: quandApi_(maintenant), fichier: texteCourtApi_(x.f.getName(), 120), source: texteCourtApi_(o && o.source, 40), jours: Object.keys(DJ).length, format: o && o.format === "arvorik-kpi-1" ? "ok" : "format inconnu (attendu arvorik-kpi-1)" };
      changes.push("données « " + texteCourtApi_(o && o.source, 30) + " »");
    } catch (y) { vus[x.cle] = Date.now(); e.donnees = { quand: quandApi_(maintenant), fichier: texteCourtApi_(x.f.getName(), 120), erreur: texteCourtApi_((y && y.message) || y, 160) }; }
  });
  var nI = 0;
  aLire.infolabo.sort(function (a, b) { return a.f.getLastUpdated().getTime() - b.f.getLastUpdated().getTime(); }).forEach(function (x) {
    try {
      var IJ = kpiInfolaboJours_(veauxLaitTableFichier_(x.f) || [], kpiDensite_());
      Object.keys(IJ).forEach(function (d) { var j = jour(d); Object.keys(IJ[d]).forEach(function (k) { j.v[k] = IJ[d][k]; }); });
      vus[x.cle] = Date.now(); nI++;
      e.infolabo = { quand: quandApi_(maintenant), fichier: texteCourtApi_(x.f.getName(), 120), collectes: Object.keys(IJ).length };
    } catch (y) { vus[x.cle] = Date.now(); e.infolabo = { quand: quandApi_(maintenant), fichier: texteCourtApi_(x.f.getName(), 120), erreur: texteCourtApi_((y && y.message) || y, 160) }; }
  });
  if (nI) changes.push(nI + " fichier(s) Infolabo");
  try {
    var SA = kpiSaisies_(400, maintenant);
    Object.keys(SA).forEach(function (d) { var j = jour(d); ["refus_vl", "ration_8h"].forEach(function (k) { if (SA[d][k] !== undefined) j.v[k] = SA[d][k]; }); });
    var R2 = kpiRefusV02_();
    Object.keys(R2).forEach(function (d) { var j = jour(d); if (j.v.refus_vl === undefined) j.v.refus_vl = R2[d]; });
  } catch (x) { e.saisies = { erreur: texteCourtApi_((x && x.message) || x, 160) }; }
  try {
    var RJ = kpiRationJours_();
    /* avant le premier jour relu (4 000 et 3 000 dernières lignes seulement), les anciennes valeurs restent ; ce premier jour peut être coupé : gardé s'il existe */
    var j0 = Object.keys(RJ).sort()[0] || "9999-12-31";
    if (jours[j0] && jours[j0].v._mix_ms_vache) delete RJ[j0];
    Object.keys(jours).forEach(function (d) { if (d > j0) ["_mix_ms_vache", "_mix_conc_vache", "_mix_ms_pct", "_mix_animaux", "_robot_def"].forEach(function (k) { delete jours[d].v[k]; }); });
    Object.keys(RJ).forEach(function (d) { var j = jour(d); Object.keys(RJ[d]).forEach(function (k) { j.v[k] = RJ[d][k]; }); });
    e.ration = { quand: quandApi_(maintenant), jours: Object.keys(RJ).length, dernier: Object.keys(RJ).sort().pop() || "" };
  } catch (x) { e.ration = { quand: quandApi_(maintenant), erreur: texteCourtApi_((x && x.message) || x, 160) }; }
  /* relevé de l'heure : la valeur du jour est écrasée jusqu'à minuit (= la dernière du jour) ; « il y a 24 h » gardé à part */
  var auj = kpiIso_(maintenant);
  if (forcer || e.heure !== heure) {
    var R = kpiReleve_(), jA = jour(auj);
    Object.keys(R.v).forEach(function (k) { jA.v[k] = R.v[k]; });
    var H; try { H = JSON.parse(props.getProperty("KPI_HEURES") || "{}") || {}; } catch (x) { H = {}; }
    H[heure] = R.v;
    Object.keys(H).sort().slice(0, -30).forEach(function (k) { delete H[k]; });
    props.setProperty("KPI_HEURES", JSON.stringify(H).slice(0, 8500));
    e.heure = heure; e.releve = quandApi_(maintenant); e.releveNotes = R.notes;
  }
  kpiDerives_(jours);
  var n = kpiEcrireTable_(lu, jours);
  /* lait jeté du mois = égout (synthèse des traites) ; mois écrits seulement s'ils ont changé */
  mois = mois || kpiLireMois_();
  var avantMois = moisModifies ? "" : JSON.stringify(mois), egout = {};
  Object.keys(jours).forEach(function (d) { var x = jours[d].v.egout_l; if (x !== undefined && x !== null) egout[d.slice(0, 7)] = (egout[d.slice(0, 7)] || 0) + x; });
  Object.keys(egout).forEach(function (mo) { (mois[mo] = mois[mo] || {}).lait_jete_l = Math.round(egout[mo]); });
  if (JSON.stringify(mois) !== avantMois) { e.moisEcrits = kpiEcrireMois_(mois); changes.push("santé du mois"); }
  var cles = Object.keys(vus).sort(function (a, b) { return vus[b] - vus[a]; }).slice(0, 150), garde = {};
  cles.forEach(function (k) { garde[k] = vus[k]; });
  props.setProperty("KPI_VUS", JSON.stringify(garde));
  e.veille = quandApi_(maintenant); e.lignesEcrites = n; e.changes = changes;
  kpiEtatEcrire_(e);
  kpiViderCache_();
  return { etat: e, lignes: n };
}
function kpiViderCache_() {
  var c = CacheService.getScriptCache(); c.remove(KPI_CACHE); c.remove("kpi_objectifs_v1");
  KPI_DEFS.concat(KPI_MOIS_DEFS).forEach(function (d) { c.remove("kpi_serie_v1_" + d.id); });
}

/* ---------- réglages ---------- */
function kpiSeuils_() {
  var s = {}; try { s = JSON.parse(reglageApi_("kpi.seuils", "") || "{}") || {}; } catch (e) { s = {}; }
  return s;
}
/* profils (décision de Kevin du 07/12) : Kevin et les responsables (Xavier) voient tout ; les salariés aux vaches et les
   salariés à la mélangeuse (rôle chauffeur) voient ce que Kevin a coché pour leur profil (réglages kpi.profil_vaches,
   kpi.profil_melangeuse ; l'ancien kpi.salaries vaut pour les vaches tant que le nouveau n'est pas réglé). */
function kpiPersonnesProfils_() {
  var r = reglageApi_("kpi.profils_personnes", ""), o = null;
  if (r && typeof r === "object") o = r; else if (String(r || "").trim()) { try { o = JSON.parse(String(r)); } catch (e) { o = null; } }
  return o && typeof o === "object" ? o : JSON.parse(JSON.stringify(KPI_PROFILS_PERSONNES_DEFAUT));
}
function kpiProfilsDe_(u) {
  if (u.role === "kevin" || (typeof estResponsableApi_ === "function" && estResponsableApi_(u))) return ["direction"];
  var P = kpiPersonnesProfils_(), l = null, k = String(u.prenom || "").toLowerCase();
  Object.keys(P).forEach(function (x) { if (x.toLowerCase() === k && Array.isArray(P[x])) l = P[x].filter(function (y) { return KPI_PROFILS_NOMS[y]; }); });
  if (l && l.length) return l;
  return [u.role === "chauffeur" ? "melangeuse" : "vaches"];
}
function kpiProfil_(u) { return kpiProfilsDe_(u)[0]; }
function kpiTousIds_() { return KPI_DEFS.map(function (d) { return d.id; }).concat(KPI_MOIS_DEFS.map(function (d) { return d.id; })); }
function kpiListeProfil_(profil) {
  var r = String(reglageApi_("kpi.profil_" + profil, "") || "").trim();
  if (!r && profil === "vaches") r = String(reglageApi_("kpi.salaries", "") || "").trim();
  if (!r) return KPI_PROFILS_DEFAUT[profil].slice();
  if (r === "aucun") return [];
  var ok = Object.create(null); kpiTousIds_().forEach(function (x) { ok[x] = true; });
  return r.split(/\s*[;,]\s*/).filter(function (x) { return ok[x]; });
}
function kpiSalaries_() { return kpiListeProfil_("vaches"); }                    // compatibilité v0.5.4
function kpiVisibles_(u) {
  var P = kpiProfilsDe_(u);
  if (P[0] === "direction") return kpiTousIds_();
  var ok = {}; P.forEach(function (p) { kpiListeProfil_(p).forEach(function (x) { ok[x] = true; }); });
  return kpiTousIds_().filter(function (x) { return ok[x]; });
}
/* salariés (hors Kevin et responsables) et leurs profils, pour « Paramètres des tuiles » */
function kpiPersonnesListe_() {
  var l = typeof personnesApi_ === "function" ? personnesApi_(false) : [];
  return l.filter(function (x) { return x.role === "salarie" || x.role === "chauffeur"; })
    .filter(function (x) { return !(typeof estResponsableApi_ === "function" && estResponsableApi_(x)); })
    .map(function (x) { return { prenom: x.prenom, role: x.role, profils: kpiProfilsDe_(x) }; });
}
function kpiDefMois_(id) { return KPI_MOIS_DEFS.filter(function (d) { return d.id === id; })[0] || null; }
function kpiSeuilFusion_(d, S) {
  var s = { type: d.seuil.type, orange: d.seuil.orange, rouge: d.seuil.rouge }, r = S[d.id];
  if (r && typeof r === "object") {
    if (r.orange !== undefined) s.orange = r.orange === "" || r.orange === null ? null : kpiNombre_(r.orange);
    if (r.rouge !== undefined) s.rouge = r.rouge === "" || r.rouge === null ? null : kpiNombre_(r.rouge);
  }
  return s;
}
function kpiDefsPour_(ids) {
  var S = kpiSeuils_(), ok = {}; ids.forEach(function (x) { ok[x] = true; });
  return KPI_DEFS.filter(function (d) { return ok[d.id]; }).map(function (d) {
    return { id: d.id, bloc: d.bloc, titre: d.titre, groupe: d.groupe, unite: d.unite, dec: d.dec, sens: d.sens, mode: d.mode, seuil: kpiSeuilFusion_(d, S),
      seuilDefaut: d.seuil, estimable: !!d.estimable, source: d.source, aide: d.aide || "" };
  });
}
function kpiDefsMoisPour_(ids) {
  var S = kpiSeuils_(), ok = {}; ids.forEach(function (x) { ok[x] = true; });
  return KPI_MOIS_DEFS.filter(function (d) { return ok[d.id]; }).map(function (d) {
    return { id: d.id, bloc: "sante", titre: d.titre, groupe: d.groupe, unite: d.unite, dec: d.dec, sens: d.sens, mode: "mois", seuil: kpiSeuilFusion_(d, S),
      seuilDefaut: d.seuil, nb: d.nb || "", nbTitre: d.nbTitre || "cas", aide: d.aide || "" };
  });
}

/* ---------- actions de l'appli ---------- */
/* → {maj, aujourdhui, defs, jours: {iso: {s: statut, v: {id: val}}} (16 derniers jours), il24h, kevin, reglages (Kevin), etat (Kevin)} */
function mod_kpi_tuiles_(u, p) {
  var c = CacheService.getScriptCache(), brut = c.get(KPI_CACHE), B = null;
  if (brut) { try { B = JSON.parse(brut); } catch (e) { B = null; } }
  if (!B) {
    var lu = kpiLireTable_(), auj = kpiIso_(new Date()), debut = kpiDecale_(auj, -16), jours = {}, avec = {};
    Object.keys(lu.jours).forEach(function (d) {
      Object.keys(lu.jours[d].v).forEach(function (k) { avec[k] = true; });
      if (d >= debut) jours[d] = { s: lu.jours[d].statut, v: lu.jours[d].v };
    });
    var H; try { H = JSON.parse(PropertiesService.getScriptProperties().getProperty("KPI_HEURES") || "{}") || {}; } catch (e) { H = {}; }
    var cible = Utilities.formatDate(new Date(Date.now() - 24 * 3600000), tzApi_(), "yyyy-MM-dd HH"), h24 = null;
    Object.keys(H).sort().forEach(function (k) { if (k <= cible) h24 = { heure: k, v: H[k] }; });
    var M = kpiLireMois_(), mois = {}, avecMois = {}, debutMois = kpiDecale_(auj, -800).slice(0, 7);
    Object.keys(M).forEach(function (mo) { Object.keys(M[mo]).forEach(function (k) { avecMois[k] = true; }); if (mo >= debutMois) mois[mo] = M[mo]; });
    B = { aujourdhui: auj, jours: jours, avec: avec, il24h: h24, mois: mois, avecMois: avecMois };
    try { c.put(KPI_CACHE, JSON.stringify(B), 600); } catch (e) { /* trop gros : relu la prochaine fois */ }
  }
  var ids = kpiVisibles_(u), ok = {}; ids.forEach(function (x) { ok[x] = true; });
  var filtre = function (v) { var o = {}; Object.keys(v || {}).forEach(function (k) { if (ok[k]) o[k] = v[k]; }); return o; };
  var jours = {}; Object.keys(B.jours).forEach(function (d) { jours[d] = { s: B.jours[d].s, v: filtre(B.jours[d].v) }; });
  /* jours sans mélangeuse : l'écran en a besoin pour écrire « estimé » ; envoyé seulement à qui voit une tuile de la ration */
  if (ok.ms_vache || ok.efficacite || ok.conc_total_vache || ok.conc_total_100) Object.keys(jours).forEach(function (d) { var n = (B.jours[d].v || {})._ration_trous; if (n) jours[d].v._ration_trous = n; });
  /* saisies du jour : relues à chaque ouverture (léger) pour que le refus du matin apparaisse tout de suite */
  try {
    var SA = kpiSaisies_(40, new Date())[B.aujourdhui] || {}, ja = jours[B.aujourdhui] || (jours[B.aujourdhui] = { s: "", v: {} });
    ["refus_vl", "ration_8h"].forEach(function (k) { if (ok[k] && SA[k] !== undefined) ja.v[k] = SA[k]; });
  } catch (e) { /* le relevé fera */ }
  var OB = {}; try { OB = kpiObjectifs_(); } catch (x) { OB = {}; }
  var e = kpiEtat_(), defs = kpiDefsPour_(ids).map(function (d) {
    d.attente = !B.avec[d.id] && !(d.source === "appli" || d.source === "releve");
    if (OB[d.id]) { d.objectif = kpiArrondi_(OB[d.id].v, d.dec + 1); d.objectifSource = OB[d.id].source; d.detail = true; }
    if (KPI_DETAILS.indexOf(d.id) >= 0) d.detail = true;
    return d;
  });
  var defsMois = kpiDefsMoisPour_(ids).map(function (d) { d.attente = !(B.avecMois || {})[d.id]; if (KPI_DETAILS.indexOf(d.id) >= 0) d.detail = true; return d; });
  var okMois = {}; defsMois.forEach(function (d) { okMois[d.id] = true; if (d.nb) okMois[d.nb] = true; });
  ["vaches", "velages", "veaux_vivants", "naissances", "ab_vaches"].forEach(function (k) { okMois[k] = true; });
  var mois = {}; Object.keys(B.mois || {}).forEach(function (mo) { var o = {}; Object.keys(B.mois[mo]).forEach(function (k) { if (okMois[k]) o[k] = B.mois[mo][k]; }); mois[mo] = o; });
  var out = { aujourdhui: B.aujourdhui, maj: e.veille || "", releve: e.releve || "", defs: defs.concat(defsMois), jours: jours, mois: mois,
    il24h: B.il24h ? { heure: B.il24h.heure, v: filtre(B.il24h.v) } : null, kevin: u.role === "kevin", profil: kpiProfil_(u), profils: kpiProfilsDe_(u) };
  if (u.role === "kevin") {
    out.reglages = { seuils: kpiSeuils_(), salaries: kpiSalaries_(), profils: { vaches: kpiListeProfil_("vaches"), melangeuse: kpiListeProfil_("melangeuse"), robots: kpiListeProfil_("robots") }, personnes: kpiPersonnesListe_() };
    out.etat = { synthese: e.synthese || null, traites: e.traites || null, donnees: e.donnees || null, donneesDossier: e.donneesDossier,
      infolabo: e.infolabo || null, infolaboDossier: e.infolaboDossier, infolaboNom: KPI_INFOLABO_DOSSIER_NOM,
      donneesNom: KPI_DONNEES_DOSSIER_NOM, ration: e.ration || null, moisEcrits: e.moisEcrits || null, releveNotes: e.releveNotes || [], veilleInstallee: typeof rapportsVeilleInstallee_ === "function" ? rapportsVeilleInstallee_() : null };
  }
  return out;
}
/* {id} → {id, points: [[iso, valeur, estimé 0/1]…]} depuis le 01/01/2024 */
function mod_kpi_serie_(u, p) {
  var id = String(p && p.id || ""), d = kpiDef_(id), dm = d ? null : kpiDefMois_(id);
  if (!d && !dm) throw new Error("KPI inconnu : " + id);
  if (dm) {                                                            // santé du mois : [[« aaaa-mm », taux, 0, nombre de cas]…]
    if (kpiVisibles_(u).indexOf(id) < 0) throw new Error("Ce KPI n'est pas dans ta liste. Demande à Kevin.");
    var M = kpiLireMois_(), pm = [];
    Object.keys(M).sort().forEach(function (mo) { var v = M[mo][id]; if (v === undefined || v === null) return; pm.push([mo, kpiArrondi_(v, dm.dec + 1), 0, dm.nb ? (M[mo][dm.nb] || 0) : null]); });
    return { id: id, mois: true, points: pm };
  }
  if (kpiVisibles_(u).indexOf(id) < 0) throw new Error("Ce KPI n'est pas dans ta liste. Demande à Kevin.");
  var c = CacheService.getScriptCache(), k = "kpi_serie_v1_" + id, brut = c.get(k);
  if (brut) { try { return JSON.parse(brut); } catch (e) {} }
  var lu = kpiLireTable_(), pts = [];
  Object.keys(lu.jours).sort().forEach(function (j) {
    var v = lu.jours[j].v[id]; if (v === undefined || v === null || j < KPI_DEBUT) return;
    pts.push([j, kpiArrondi_(v, d.dec + 2), d.estimable && lu.jours[j].statut === "estimé" ? 1 : 0]);
  });
  var out = { id: id, points: pts };
  try { c.put(k, JSON.stringify(out), 600); } catch (e) { /* trop gros pour le cache */ }
  return out;
}
/* Kevin : {seuils: {id: {orange, rouge}}, profils: {vaches: [ids], melangeuse: [ids]}} (salaries : ancien nom des « vaches ») */
function mod_kpi_regler_(u, p) {
  kevinSeulApi_(u);
  if (p.seuils !== undefined) {
    var S = {};
    Object.keys(p.seuils || {}).forEach(function (id) {
      var d = kpiDef_(id) || kpiDefMois_(id), r = p.seuils[id]; if (!d || !r || typeof r !== "object") return;
      var o = {};
      ["orange", "rouge"].forEach(function (k) {
        if (r[k] === undefined) return;
        if (r[k] === "" || r[k] === null) { o[k] = null; return; }
        var n = kpiNombre_(r[k]); if (n === null || n < 0 || n > 100000) throw new Error(d.titre + " : seuil « " + k + " » invalide.");
        o[k] = n;
      });
      var def = d.seuil, or = o.orange !== undefined ? o.orange : def.orange, ro = o.rouge !== undefined ? o.rouge : def.rouge;
      if (or !== null && ro !== null && d.seuil.type === "pct" && or > ro) throw new Error(d.titre + " : le seuil orange doit être plus petit que le rouge.");
      if (Object.keys(o).length) S[id] = o;
    });
    reglageEcrireApi_("kpi.seuils", S);
  }
  var ok = Object.create(null); kpiTousIds_().forEach(function (x) { ok[x] = true; });
  var liste = function (l) { l = (l || []).map(String).filter(function (x) { return ok[x]; }); return l.length ? l.join(" ; ") : "aucun"; };
  if (p.salaries !== undefined) { reglageEcrireApi_("kpi.salaries", liste(p.salaries)); if (!p.profils) reglageEcrireApi_("kpi.profil_vaches", liste(p.salaries)); }
  if (p.profils && typeof p.profils === "object") {
    ["vaches", "melangeuse", "robots"].forEach(function (k) { if (p.profils[k] !== undefined) reglageEcrireApi_("kpi.profil_" + k, liste(p.profils[k])); });
  }
  /* v0.5.5 : profils de chaque salarié {prénom: ["vaches", "melangeuse", "robots"]} */
  if (p.personnes && typeof p.personnes === "object") {
    var connus = Object.create(null); (typeof personnesApi_ === "function" ? personnesApi_(true) : []).forEach(function (x) { connus[x.prenom.toLowerCase()] = x.prenom; });
    var P = kpiPersonnesProfils_();
    Object.keys(p.personnes).forEach(function (n) {
      var vrai = connus[String(n).toLowerCase()]; if (!vrai) throw new Error("Personne inconnue : " + n);
      var l = (Array.isArray(p.personnes[n]) ? p.personnes[n] : []).map(String).filter(function (y) { return KPI_PROFILS_NOMS[y]; });
      Object.keys(P).forEach(function (x) { if (x.toLowerCase() === vrai.toLowerCase()) delete P[x]; });
      P[vrai] = l;
    });
    reglageEcrireApi_("kpi.profils_personnes", JSON.stringify(P));
  }
  CacheService.getScriptCache().remove("reglages_v03");
  return mod_kpi_tuiles_(u, {});
}
function mod_kpi_actualiser_(u, p) {
  kevinSeulApi_(u);
  var r = verrouApi_(function () { return kpiVeille_(true); });
  var t = mod_kpi_tuiles_(u, {});
  t.relu = r && r.etat ? { changes: r.etat.changes || [], lignes: r.lignes || 0 } : null;
  return t;
}
/* À lancer à la main dans l'éditeur Apps Script (Kevin) : relit tout (synthèse, exports, données) et remplit « KPI – jours ». */
function kpiToutRelire() {
  PropertiesService.getScriptProperties().deleteProperty("KPI_VUS");
  var r = kpiVeille_(true);
  return "KPI relus : " + (r.etat.changes || []).join(", ") + " · " + r.lignes + " jour(s) écrits dans « " + KPI_ONGLET + " ».";
}


/* =====================================================================
   v0.5.6b (Kevin, 07/12) : « je clique, on n'a aucun détail » → kpi.detail : la liste derrière le chiffre et des pistes ;
   objectifs en vert sur les tuiles (ration de base de la feuille, sinon réglage « kpi.objectif_<id> »).
   ===================================================================== */
var KPI_DETAILS = ["alertes_robots", "echecs", "robot_echecs_max", "ms_vache", "conc_total_vache", "conc_total_100", "efficacite", "mammites_recidives", "metrites_pct", "non_delivrances_pct"];
var KPI_OBJECTIFS_DEFAUT = { conc_total_100: { v: 25, source: "repère : 250 g de concentré par kg de lait" }, efficacite: { v: 1.5, source: "repère : 1,5 kg de lait par kg de MS" } };
var KPI_DETAILS_ONGLET = "KPI – détails";
function kpiObjectifs_() {
  var c = CacheService.getScriptCache(), k = "kpi_objectifs_v1", s = c.get(k);
  if (s) { try { return JSON.parse(s); } catch (e) {} }
  var o = {}, R = null;
  Object.keys(KPI_OBJECTIFS_DEFAUT).forEach(function (id) { o[id] = KPI_OBJECTIFS_DEFAUT[id]; });
  try { R = kpiRationMs_(); } catch (e) { R = null; }
  if (R && R.baseMs && R.robot) o.ms_vache = { v: R.baseMs + R.robot * 0.88, source: "ration de base à 100 % + concentré robot" };
  if (R && R.baseConc && R.robot) o.conc_total_vache = { v: R.baseConc + R.robot, source: "ration de base à 100 % + concentré robot" };
  KPI_DEFS.forEach(function (d) {
    var r = typeof reglageApi_ === "function" ? String(reglageApi_("kpi.objectif_" + d.id, "") || "") : "", n = r ? kpiNombre_(r) : null;
    if (n !== null) o[d.id] = { v: n, source: "réglé par Kevin" };
  });
  try { c.put(k, JSON.stringify(o), 3600); } catch (e) {}
  return o;
}
function mod_kpi_detail_(u, p) {
  var id = String(p && p.id || "");
  if (kpiVisibles_(u).indexOf(id) < 0) throw new Error("Ce KPI n'est pas dans ta liste. Demande à Kevin.");
  if (id === "alertes_robots") return kpiDetailAlertes_();
  if (id === "echecs" || id === "robot_echecs_max") return kpiDetailEchecs_();
  if (["ms_vache", "conc_total_vache", "conc_total_100", "efficacite"].indexOf(id) >= 0) return kpiDetailRation_(id);
  if (["mammites_recidives", "metrites_pct", "non_delivrances_pct"].indexOf(id) >= 0) return kpiDetailMois_(id);
  return { id: id, vide: true, note: "Pas de détail pour cet indicateur." };
}
/* alertes des robots : les rappels d'Horizon relevés par le passage santé */
function kpiDetailAlertes_() {
  var L = typeof santeApi_ === "function" ? santeApi_() : null, r = (L && L.rappels) || [];
  var txt = function (x) { return typeof x === "string" ? x : String((x && (x.texte || x.titre || x.message || x.libelle)) || JSON.stringify(x || "")).slice(0, 240); };
  var lignes = r.map(function (x) { return [txt(x), typeof x === "object" && x ? String(x.robot || x.peri || x.appareil || "") : "", typeof x === "object" && x ? String(x.vache || x.animal || "") : ""]; });
  var pistes = [], n = function (re) { return lignes.filter(function (l) { return re.test(kpiCle_(l[0])); }).length; };
  if (n(/manchon/)) pistes.push("Manchons à changer : regarde le compteur de traites des manchons dans Horizon, change les 4 en même temps.");
  if (n(/brosse/)) pistes.push("Brosses : à nettoyer ou à changer (trayons mal préparés = cellules et échecs).");
  if (n(/silo|aliment|concentre|dose/)) pistes.push("Aliment : vérifie le silo et la vis du robot concerné (capteur d'aliment, dose distribuée).");
  if (n(/filtre|lait/)) pistes.push("Filtre à lait / circuit : à contrôler sur le robot concerné.");
  if (!lignes.length) pistes.push("Aucune alerte des robots dans le dernier passage santé.");
  return { id: "alertes_robots", titre: "Alertes des robots", source: "passage santé" + (L && L.genere ? " du " + L.genere : ""), colonnes: ["Alerte", "Robot", "Vache"], lignes: lignes, pistes: pistes };
}
/* échecs de traite : dernier jour complet du dernier export des traites ; par vache, par robot, par type, avec des pistes */
function kpiDetailEchecs_() {
  var fs = kpiTraitesFichiers_();
  if (!fs.length) return { id: "echecs", vide: true, note: "Pas d'export des traites dans le Drive." };
  fs.sort(function (a, b) { return b.getLastUpdated().getTime() - a.getLastUpdated().getTime(); });
  var table = veauxLaitTableFichier_(fs[0]) || [], c = kpiTraitesColonnes_(table);
  if (!c) return { id: "echecs", vide: true, note: "Export des traites illisible." };
  var N = function (x) { return typeof veauxLaitNorm_ === "function" ? veauxLaitNorm_(x) : String(x || "").toLowerCase(); };
  var echecs = [], jours = {}, dMax = "";
  for (var i = c.ligne + 1; i < table.length; i++) {
    var r = table[i] || [], an = String(r[c.animal] === undefined ? "" : r[c.animal]).trim();
    if (c.animal >= 0 && !/^\d+$/.test(an)) continue;
    var brut = r[c.date], d = typeof veauxLaitDate_ === "function" ? veauxLaitDate_(brut) : kpiJourCellule_(brut);
    if (!d) continue; if (d > dMax) dMax = d; jours[d] = true;
    var desc = N(r[c.desc]);
    if (desc === "" || /^reussite$/.test(desc) || /intervalle traite mini|heure de blocage/.test(desc)) continue;
    var h = brut instanceof Date ? Utilities.formatDate(brut, tzApi_(), "HH:mm") : ((/(\d{1,2}:\d{2})/.exec(String(brut)) || [])[1] || "");
    echecs.push({ d: d, h: h, vache: an, robot: c.robot >= 0 ? String(r[c.robot] || "").trim() : "", type: String(r[c.desc] || "").trim(), t: desc });
  }
  var jour = Object.keys(jours).filter(function (x) { return x < dMax; }).sort().pop() || dMax;
  var E = echecs.filter(function (x) { return x.d === jour; }), V = {}, Rb = {}, T = {};
  E.forEach(function (x) {
    var v = V[x.vache] || (V[x.vache] = { n: 0, types: {}, robots: {}, heures: [] }); v.n++; v.types[x.type] = (v.types[x.type] || 0) + 1; if (x.robot) v.robots[x.robot] = true; v.heures.push(x.h);
    if (x.robot) Rb[x.robot] = (Rb[x.robot] || 0) + 1; T[x.type] = (T[x.type] || 0) + 1;
  });
  var lignes = Object.keys(V).sort(function (a, b) { return V[b].n - V[a].n || (+a) - (+b); }).map(function (a) {
    var v = V[a]; return [a, v.n, Object.keys(v.types).map(function (t) { return t + (v.types[t] > 1 ? " ×" + v.types[t] : ""); }).join(", "), Object.keys(v.robots).map(function (x) { return "robot " + x; }).join(", "), v.heures.join(" ")];
  });
  var pistes = [], total = E.length, robots = Object.keys(Rb).sort(function (a, b) { return Rb[b] - Rb[a]; });
  if (robots.length > 1 && Rb[robots[0]] >= 4 && Rb[robots[0]] >= 0.4 * total) pistes.push("Le robot " + robots[0] + " a " + Rb[robots[0]] + " des " + total + " échecs : vérifie sa caméra/laser (propre ?), les gobelets, les tuyaux et le vide.");
  var rec = lignes.filter(function (l) { return l[1] >= 2; });
  if (rec.length) pistes.push(rec.length + " vache(s) avec 2 échecs ou plus (" + rec.slice(0, 8).map(function (l) { return l[0]; }).join(", ") + ") : regarde leurs trayons (placement, trayons croisés, pis décroché), leur position du jour dans Horizon ; si ça continue, traite-les à la main ou corrige leurs coordonnées de trayons.");
  var tN = function (re) { var s = 0; Object.keys(T).forEach(function (t) { if (re.test(N(t))) s += T[t]; }); return s; };
  if (tN(/connex|branch|pose|attach|trayon/) >= 0.4 * total && total >= 4) pistes.push("Surtout des poses de gobelets ratées : caméra sale, trayons sales ou mal préparés (brosses), vaches nouvellement vêlées à recaler.");
  if (tN(/temps mort|coup|kick|tomb|decroch/) >= 0.3 * total && total >= 4) pistes.push("Beaucoup de gobelets qui tombent ou de temps morts : vaches agitées (mouches, boiterie, chaleurs ?), manchons usés.");
  if (tN(/arret|alarme|panne|defaut|erreur/) >= 3) pistes.push("Des arrêts du robot : regarde l'historique des alarmes du robot dans Horizon.");
  if (!total) pistes.push("Aucun échec de traite ce jour-là.");
  return { id: "echecs", titre: "Échecs de traite du " + jour.slice(8, 10) + "/" + jour.slice(5, 7), source: fs[0].getName(), colonnes: ["Vache", "Échecs", "Type", "Robot", "Heures"], lignes: lignes,
    resume: robots.map(function (x) { return "robot " + x + " : " + Rb[x]; }).join(" · "), pistes: pistes };
}
/* ration : jour par jour, ce qui a été distribué (appli + ancienne feuille), pour voir un jour qui manque */
function kpiDetailRation_(id) {
  var pasClasses = {}, RJ = kpiRationJours_(pasClasses), R = kpiRationMs_(), T = kpiLireTable_().jours, auj = kpiIso_(new Date()), lignes = [], pistes = [], bas = [], hauts = [];
  var sansMel = [], sansRobot = [], sansTaux = [];
  for (var k = 13; k >= 0; k--) {
    var d = kpiDecale_(auj, -k), x = RJ[d], w = (T[d] && T[d].v) || {}, jm = d.slice(8, 10) + "/" + d.slice(5, 7);
    if (k) {                                                          // aujourd'hui n'est pas fini : pas cité
      if (!x) sansMel.push(jm);
      if (!(w.conc_100 && w._csv_lait_kg && w._csv_vaches)) sansRobot.push(jm);
      if (!(w.mg && w.mp)) sansTaux.push(jm);
    }
    if (!x) { lignes.push([d.slice(8, 10) + "/" + d.slice(5, 7), "—", "—", "—", "pas de mélangeuse notée"]); continue; }
    var pct = R.baseMs ? x._mix_ms_vache / R.baseMs * 100 : null;
    lignes.push([d.slice(8, 10) + "/" + d.slice(5, 7), Math.round(x._mix_brut_vache * 10) / 10, Math.round(x._mix_ms_vache * 10) / 10, pct === null ? "—" : Math.round(pct) + " %", Math.round(x._mix_animaux) + " vaches"]);
    if (pct !== null && pct < 85) bas.push(d.slice(8, 10) + "/" + d.slice(5, 7) + " (" + Math.round(pct) + " %)");
    if (pct !== null && pct > 125) hauts.push(d.slice(8, 10) + "/" + d.slice(5, 7) + " (" + Math.round(pct) + " %)");
  }
  if (bas.length) pistes.push("Jours bas : " + bas.join(", ") + ". Une mélangeuse n'est peut-être pas notée (vérifie l'appli et l'ancienne feuille), ou la distribution suivante est venue plus tôt.");
  if (hauts.length) pistes.push("Jours hauts : " + hauts.join(", ") + " : 2 mélangeuses le même jour, ou un nombre de jours mal noté.");
  if (sansMel.length) pistes.push("Sans mélangeuse comptée : " + sansMel.join(", ") + ".");
  if (sansRobot.length) pistes.push("Sans concentré du robot : " + sansRobot.join(", ") + ". Ces jours empêchent le calcul sur 7 jours.");
  if (id === "efficacite" && sansTaux.length) pistes.push("Sans MG ou MP des robots : " + sansTaux.join(", ") + ".");
  var inconnus = Object.keys(pasClasses).filter(function (a) { return pasClasses[a] >= kpiDecale_(auj, -13); }).sort();
  if (inconnus.length) pistes.push("Aliment pas classé (fourrage ou concentré deviné par le nom) : " + inconnus.join(", ") + ".");
  if (R.baseMs && !R.robot) pistes.push("Pas d'objectif : le concentré du robot n'est pas noté dans la ration.");
  if (R.baseMs && R.robot) pistes.push("Objectif : " + (Math.round((R.baseMs + R.robot * 0.88) * 10) / 10).toString().replace(".", ",") + " kg MS/vache (ration de base " + (Math.round(R.baseMs * 10) / 10).toString().replace(".", ",") + " kg MS + " + String(R.robot).replace(".", ",") + " kg de concentré au robot). Les refus ne sont pas retirés.");
  return { id: id, titre: "Mélange distribué aux VL, jour par jour", source: "appli (Consommations_jour) + ancienne feuille (Historique rations)", colonnes: ["Jour", "kg brut/VL", "kg MS/VL", "% de la ration", "Vaches"], lignes: lignes, pistes: pistes };
}
/* santé du mois : listes écrites par le PC (onglet « KPI – détails ») */
function kpiDetailsEcrire_(details) {
  var sh = ongletApi_(KPI_DETAILS_ONGLET, ["mois", "id", "json", "maj"]), n = sh.getLastRow(), lignes = n > 1 ? sh.getRange(2, 1, n - 1, 4).getValues() : [], idx = {};
  lignes.forEach(function (r, i) { idx[String(r[0]).replace(/^'/, "") + "|" + r[1]] = i; });
  var maj = Utilities.formatDate(new Date(), tzApi_(), "yyyy-MM-dd HH:mm");
  Object.keys(details || {}).forEach(function (id) {
    if (!/^[a-z0-9_]{2,40}$/.test(id)) return;
    var parMois = details[id] || {};
    Object.keys(parMois).forEach(function (mo) {
      if (!/^\d{4}-\d{2}$/.test(mo)) return;
      var j = JSON.stringify(parMois[mo]).slice(0, 45000), cle = mo + "|" + id;
      if (idx[cle] !== undefined) lignes[idx[cle]] = ["'" + mo, id, j, maj]; else { idx[cle] = lignes.length; lignes.push(["'" + mo, id, j, maj]); }
    });
  });
  if (lignes.length) sh.getRange(2, 1, lignes.length, 4).setValues(casesApi_(lignes));
}
function kpiDetailMois_(id) {
  var cle = id === "metrites_pct" ? "metrites" : id === "non_delivrances_pct" ? "non_delivrances" : id;
  var sh = SpreadsheetApp.getActive().getSheetByName(KPI_DETAILS_ONGLET), M = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) { if (String(r[1]) === cle) { try { M[String(r[0]).replace(/^'/, "")] = JSON.parse(String(r[2])); } catch (e) {} } });
  var mois = Object.keys(M).sort().slice(-2).reverse(), lignes = [];
  mois.forEach(function (mo) { (M[mo] || []).forEach(function (x) { lignes.push([mo.slice(5, 7) + "/" + mo.slice(0, 4), String(x.vache || ""), String(x.date || "").split("-").reverse().join("/"), x.precedente ? String(x.precedente).split("-").reverse().join("/") : (x.jl !== undefined && x.jl !== null ? x.jl + " j de lactation" : ""), String(x.maladie || x.quartier || "")]); }); });
  if (!lignes.length) return { id: id, vide: true, note: "La liste des vaches arrive avec le prochain passage de 5 h (calcul sur le PC des robots)." };
  var titre = cle === "mammites_recidives" ? "Vaches qui refont une mammite (moins de 90 jours)" : cle === "metrites" ? "Métrites (traitées après le 3e jour de lactation)" : "Non-délivrances (traitées dans les 3 premiers jours, y compris les « métrites » d'Horizon)";
  var col4 = cle === "mammites_recidives" ? "Mammite d'avant" : "Jours de lactation";
  return { id: id, titre: titre, source: "exports Horizon (PC des robots)", colonnes: ["Mois", "Vache", "Date", col4, "Maladie"], lignes: lignes, pistes: cle === "mammites_recidives" ? ["Même vache, même quartier : regarde le gobelet et le manchon de ce quartier, et la position du trayon (temps mort au même quartier dans l'Accueil)."] : [] };
}
