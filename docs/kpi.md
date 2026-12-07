# Accueil Arvorik – les KPI de la ferme (v0.5.5)

**Tout le monde arrive ici en ouvrant l'appli** (et en touchant « Arvorik » en haut à gauche). « Ma journée » reste à un
toucher dans la barre du bas. Des chiffres qu'Horizon ne montre pas, présentés autrement, dans cet ordre (demande de Kevin du 07/12) :

| Bloc | Ce qu'il montre |
|---|---|
| **À surveiller** | indicateurs d'Horizon et alertes **seulement s'ils sont orange ou rouges** ; rien si tout est normal (« Voir les indicateurs Horizon normaux » en bas de page) |
| **Écrans** | raccourcis selon le métier, avec leur état (direction : santé, mélangeuse, refus, veaux, stocks ; vaches : santé, veaux ; mélangeuse : mélangeuse, refus, stocks) |
| **Lait** | hier + moyenne 7 jours : vaches traites, lait 7 % produit, lait 7 % livré, égout par vache et en % du lait, lait aux veaux (L, par vache, %) |
| **Ration** | **moyenne des 3 derniers jours** (comparée aux 7 jours d'avant) : MS ingérée par vache (mélange − refus + concentré du robot), efficacité alimentaire, concentré total par vache et pour 100 kg de lait (mélange + robot), rumination, ingestion, refus du matin, ration validée avant 8 h. Le concentré du robot seul et le reste de concentrés ne sont montrés qu'en alerte |
| **Santé du mois** | dernier mois complet + mois en cours + même mois l'an dernier + repère, rangée en Vaches / Veaux et vêlages / Traitements (mammites cliniques, métrites, non-délivrances, fièvres de lait, cétoses, caillettes, vaches > 300 000, nouvelles infections, boiteries, mortes, réformes avant 60 j, avortements, veaux morts à la naissance, mortalité des veaux nés vivants < 5 %, diarrhées et maladies respiratoires des veaux, vaches traitées aux antibiotiques, lait jeté) |

**Qui voit quoi** : Kevin et Xavier (responsable) voient tout. Trois profils : **vaches**, **mélangeuse** et **robots** ; Kevin
coche les KPI de chaque profil et le(s) profil(s) de chaque salarié dans « Paramètres des tuiles » (réglages `kpi.profil_vaches`,
`kpi.profil_melangeuse`, `kpi.profil_robots`, `kpi.profils_personnes` = JSON {prénom: [profils]} ; par défaut `KPI_PROFILS_DEFAUT`
et `KPI_PROFILS_PERSONNES_DEFAUT` dans `apps-script/Kpi.gs`). Sans réglage : chauffeur = mélangeuse, autres salariés = vaches.
Décision de Kevin du 07/12 : **Alexis = mélangeuse + robots**.

**Profil robots** (pannes et alertes des robots, capteur d'aliment, qualité de traite, mammites qui reviennent) : traites et refus
par vache, échecs, **échecs au robot le plus touché**, vitesse, **temps mort de traite** (moyen et **au pire quartier**), durée de
box, temps libre, concentré pour 100 kg, **écart de concentré entre robots** (le robot le plus éloigné de la moyenne des 4 : un
distributeur ou un capteur d'aliment qui se dérègle), reste de concentrés, cellules des robots, **alertes des robots** (rappels
d'Horizon relevés par le passage santé), mammites, **mammites récidivantes** (nouvelle mammite moins de 90 jours après la
précédente), cellules. Les quatre KPI « robots » du jour sont calculés par la base sur la liste des dernières traites (colonnes
« Adresse périph. », « Consommation totale réelle » et les 4 colonnes « Temps mort de traite »). Le quartier des mammites n'est écrit
dans Horizon que pour 1 mammite sur 5 : « même quartier » n'est donc pas encore calculable de façon fiable.

Santé du mois : calculée sur le PC des robots par `outils/kpi_donnees.py` à partir des exports Horizon (évènements, repro et
sorties, traitements, cellules par vache) et déposée dans « KPI – données » (`"mois": [{"mois": "2026-11", ...}]`), sauf le
lait jeté (égout du mois, calculé par la base). Toucher une tuile du mois : barres par mois (12 mois ou depuis 2024), mois en
cours plus clair, repère en trait tireté, nombre de cas dans la bulle et le tableau. Les veaux mâles qui ne sont pas dans
Horizon ne sont pas comptés : à compléter avec l'EDE.

## Les tuiles

Une tuile = un KPI. Deux façons d'afficher :

| Donnée | Ce que montre la tuile |
|---|---|
| Une fois par jour (exports Horizon du matin, Infolabo) | **Hier · export du matin** (ou « Collecte du jj/mm ») + **moy. 7 j** = moyenne des 7 jours complets d'avant |
| Faite dans l'appli (refus, ration, alertes, santé, stocks) | **Aujourd'hui** (depuis minuit) + **hier** ou **il y a 24 h** + **moy. 7 j** (les 7 jours d'avant) |

Flèche ↑ ↓ → : sens de l'écart à la moyenne 7 jours. Couleur et mot écrit : **vert = Normal**, **orange = À surveiller**,
**rouge = Problème**. Gris : pas de couleur (KPI « pour information », moins de 4 jours d'historique, ou donnée de plus de 3 jours).
Téléphone : 2 colonnes ; ordinateur : autant que la largeur permet. Les KPI sans donnée sont rangés dans « En attente de données ».

Toucher une tuile : le graphique (7 j, 30 j, 12 mois, depuis le 01/01/2024), courbe du KPI + moyenne 7 jours (au moins
4 valeurs sur les 7 jours), jours « estimés » en gris pointillé, bulle au survol / au doigt, tableau des valeurs.

**Kevin** : « Paramètres des tuiles » (seuils orange et rouge de chaque KPI, y compris ceux du mois ; cases « Vaches » et
« Mélangeuse »), « Relire maintenant », carte « Sources des tuiles ». Réglages : `kpi.seuils` (JSON), `kpi.profil_vaches`,
`kpi.profil_melangeuse` (`kpi.salaries` de la v0.5.4 sert encore de liste « vaches » tant que Kevin n'a rien coché), `kpi.densite` (1,03).

## Seuils

- type **% d'écart** : écart à la moyenne 7 jours, dans le mauvais sens (« hausse » mauvaise, « baisse » mauvaise, ou les deux) ;
- type **valeur** : la valeur elle-même (ex. alertes rouges : orange dès 1, rouge dès 3 ; cellules : orange 250, rouge 400 ;
  écart produit − livré : orange 2 %, rouge 4 % ; ration validée avant 8 h : rouge si non).

Valeurs par défaut dans `apps-script/Kpi.gs` (`KPI_DEFS`) ; Kevin les change dans l'appli.

## Sources (côté base, `apps-script/Kpi.gs`)

Relevé par `rapportsVeille` (toutes les 10 min) : travail seulement si un fichier a changé, sinon une fois par heure.
Tout est rangé dans l'onglet **« KPI – jours »** de la base (une ligne par jour depuis le 01/01/2024, une colonne par KPI).
À la main (éditeur Apps Script) : `kpiToutRelire()`.

1. **Synthèse des traites** `traites_brehand.json` (Drive, dossier « Synthese traites », mise à jour chaque matin ; trouvée par
   son nom, ou propriété de script `KPI_SYNTHESE_FICHIER`). Horizon compte en **kg** (les « litres » du fichier sont des kg :
   la somme des destinations = lait total des robots) → litres = kg ÷ 1,03 (comme le Rationneur, Paramètres « Lait Lely (kg) ÷ 1,03 »).
   - Lait produit, vaches traites, lait par vache ;
   - **Égout** : L/j, L par vache traite, % du lait produit ;
   - **Lait aux veaux** (M4Use + tank à lait 2 + canne) : L/j, L par vache traite, % du lait produit.
   - Avant le premier jour « réel » (16/11/2026) : répartition et vaches **estimées** (gris pointillé). Le lait total est exact.
2. **« Liste des dernières traites »** (export Horizon du matin, même dossier que le lait des veaux, et « importés ») :
   traites par vache (visites avec lait ÷ vaches traites), refus par vache (« Intervalle traite mini non écoulé »),
   échecs (connexion ratée, temps mort, annulée, arrêt robot, autre ; « Heure de blocage » non comptée), vitesse de traite
   (moyenne des traites réussies), concentré pour 100 kg de lait. Seuls les jours complets du fichier sont gardés.
3. **Infolabo** (décision de Kevin du 07/12/2026) : le Claude de Kevin vérifie la boîte arvorik.bzh à 5 h et à 13 h 30 et tient
   **un seul tableur**, « Infolabo – Lait livré et qualité – Ferme d'Arvorik », complété au fur et à mesure et partagé avec le
   compte de la base (trouvé par son nom ; les fichiers du dossier « Infolabo – Lait livré et qualité » ou de la propriété
   `KPI_INFOLABO_DOSSIER` sont lus aussi). Premier onglet : Date de collecte, Date du résultat, Litres, TB, TP, Cellules…
   Le fichier est relu à chaque modification. TB et TP en **g/L** sont mis en **g/kg** (÷ 1,03) pour la formule du lait à 7 % ;
   une colonne déjà en g/kg est gardée. Volume et résultats d'une même collecte sur deux lignes : réunis.
4. **Dossier Drive « KPI – données »** (ou propriété `KPI_DONNEES_DOSSIER`) : fichiers JSON déposés par les Claude
   (MG/MP des robots et autres KPI Horizon à venir ; Infolabo possible aussi).
5. **Saisies de l'appli** : refus du matin des vaches laitières (premier refus du jour, écran Refus), ration validée avant 8 h
   (« Plans validés » : oui avant 8 h, non sinon ; pas encore avant 8 h).
6. **Relevé de l'heure**, comme « Ma journée » de Kevin : alertes rouges, alertes orange (dont les rouges envoyées par les
   téléphones sur 24 h), commandes d'aliments à passer (calcul de l'écran Stocks, en lecture seule), vaches à revoir (santé),
   vêlages attendus sur 7 jours. Le relevé d'il y a 24 h est gardé (propriété `KPI_HEURES`).

### Format des fichiers de « KPI – données »

```json
{
  "format": "arvorik-kpi-1",
  "source": "infolabo",
  "jours": [
    {"date": "2026-12-06", "livre_l": 16250, "tb": 41.8, "tp": 34.1, "cellules": 185},
    {"date": "2026-12-04", "livre_l": 16010, "tb": 42.0, "tp": 34.0}
  ]
}
```

Un fichier par envoi (nom libre, `.json`), jamais modifié ensuite : un nouveau fichier pour de nouvelles dates. Champs acceptés :

| Champ | Sens | Source prévue |
|---|---|---|
| `livre_l` (ou `livre_kg`) | lait livré à la laiterie, par collecte | Infolabo (normalement par le CSV ci-dessus) |
| `tb`, `tp` | taux butyreux et protéique, **g/kg** | Infolabo |
| `cellules` | cellules, milliers par mL | Infolabo |
| `mg`, `mp` | MG % et MP % des robots du jour | export Horizon (PC des robots), à créer |
| `box_min` | durée box par visite (min) | Horizon, à créer |
| `libre_pct` | temps libre des robots (%) | Horizon, à créer |
| `separees` | vaches séparées | Horizon, à créer |
| `reste_conc` | reste de concentrés (%) | Horizon, à créer |
| `ingestion`, `rumination` | minutes par vache et par jour | Horizon (`outils/kpi_donnees.py`, export « Activité ») |
| `cellules_robot` | cellules moyennes du troupeau données par les robots | Horizon (aperçu troupeau) |

Le fichier du PC (`"source": "horizon-pc"`, fait par `outils/kpi_donnees.py`) porte aussi `"mois": [...]` (santé du mois :
cas, vêlages, vaches, % déjà calculés). Le script refuse d'écrire s'il voit un prix (« € »).

Calculés par la base (jamais à fournir) :
- **Lait 7 % produit** = lait des robots (L) × (MG % + MP %) ÷ 7 ;
- **Lait 7 % livré** = lait livré × (TB + TP en g/kg) ÷ 70 (même formule « lait à 7 % » que le Rationneur : Lait × (TB + TP) / 70) ;
- **Écart produit − livré**, par collecte : lait 7 % produit des jours depuis la collecte précédente (jusqu'à la veille de
  celle-ci) − lait 7 % livré de la collecte, en litres et en % du produit ;
- ratio MG/MP.

## Actions

| Action | Qui | Rôle |
|---|---|---|
| `kpi.tuiles` | tous (salariés : leur profil) | définitions (avec `bloc`) + seuils, 16 derniers jours, mois depuis 2 ans, relevé d'il y a 24 h, `profil` ; Kevin : réglages et état des sources |
| `kpi.serie` `{id}` | idem | un KPI depuis le 01/01/2024 : `[[date, valeur, estimé 0/1]…]` ; santé du mois : `{mois: true, points: [[aaaa-mm, valeur, 0, cas]…]}` |
| `kpi.regler` `{seuils, profils: {vaches, melangeuse}}` | Kevin | seuils et KPI des salariés aux vaches / à la mélangeuse |
| `kpi.actualiser` | Kevin | relire tout de suite |

Pas de prix ici : la MCA et les coûts restent dans la Partie Kevin.

Tests : `node tests/kpi_gs_test.js` (base), `node tests/kpi_calc_test.js` (calcul des tuiles), `python3 tests/kpi_playwright.py` (écran).
