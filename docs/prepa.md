# La prépa par box (v0.6.8, écran 14)
Bloc de la page « Avant la mélangeuse ». Fichiers : `modules/prepa.js`, `modules/prepa.css`, `apps-script/Prepa.gs`.

## Règles de Kevin (24, 25 et 26/12/2026)
- La prépa vêlage = **le box 3 seulement**. Par vache et par jour : 10 kg de MS de ration des vaches, 2 kg brut de paille, 1,6 kg de ZeoBooster. Faite pour 2 jours.
- La part de ration reste dans la mélangeuse ; la paille et le ZeoBooster y vont **après la distribution aux vaches** ; mélanger, puis distribuer au box 3. Ils ne comptent donc pas dans les 10 000 kg.
- Box 2 : ration de Maguelo, pas de ZeoBooster, jamais dans la prépa.
- Ces 4 nombres sont dans `PREPA_REGLES` (serveur) et `REGLES` (téléphone) ; un test vérifie qu'ils sont pareils.

## Calcul (vaches = N)
- Ration : N × 10 ÷ (MS de la ration du jour) × 2, arrondi au kilo, même formule que `mel_vlPrepa_`. MS du jour = kg MS ÷ kg brut de `plan.vl.base`.
- Paille : N × 2 × 2. ZeoBooster : N × dose × 2. Nombre de sacs : seulement si `poids_sac_kg` du ZeoBooster (code A123) est rempli dans les stocks.
- Un chiffre qui manque s'affiche « à remplir ». Rien n'est deviné. Le nombre vient de l'onglet `Effectifs_jour` : le passage du matin, ou tapé à la main (la main passe devant).

## Action `prepa.box`
| Envoi | Qui | Effet |
|---|---|---|
| `{}` | salarié, chauffeur, Kevin | lit les cartes |
| `{box: 2, 3 ou velage, vaches}` | tout le monde | une ligne « main » dans `Effectifs_jour` ; même nombre = recompté aujourd'hui |
| `{box: 3, zeo, depuis, revoir}` | Kevin seul | `zeo` = kg par vache et par jour, 0 = arrêté ; sans `depuis` : aujourd'hui |

Réponse : `{date, cartes: [{box, nom, ration, vaches (null = à remplir), vuLe, vuPar, horizon, zeo: {kg, depuis, revoir, par}}], vide, regles, sacZeoKg, derniere: {date, jours, kg, vaches, jusqua}, droits}`.
Le box vêlage a une carte seulement si son nombre est connu (`Effectifs_jour`, sinon la case du passage du matin).

## Onglet `Prepa_box`
`horodatage, saisi_le, prenom, box, vaches, zeo_kg_vache, zeo_depuis, zeo_revoir`. Une ligne par changement, jamais effacée ; case vide = pas changé. Le geste le plus récent gagne (`saisi_le`), pas le dernier arrivé. Plus de 5 kg de ZeoBooster : refusé (virgule oubliée ; ce n'est pas une règle de ration).

## Dans le plan de la mélangeuse
- **Le nombre de vaches vient de `Effectifs_jour`** (`Effectifs.gs` : à la main, sinon le passage du matin, 3 jours au plus), sinon de la case du passage (`Réglages génisses`), sinon rien : 0 kg et une alerte. Plus de 60 vaches : pas cru, 0 kg et une alerte.
- **Pas rempli** : 0 kg gardé, aucun chiffre deviné. C'est écrit sur la carte, sur l'écran de chargement, sur « Ta mélangeuse est prête » et dans l'étape de distribution. Kevin reçoit un message par jour. Box vide : taper 0.
- **Il date** (compté il y a 2 jours ou plus, la durée d'une prépa) : le dernier nombre compte encore, l'appli demande de recompter. Le jour d'une nouvelle prépa, Kevin reçoit un message.
- **Une matière sèche manque** : la ration à garder n'est pas calculée (pas de 40 % par défaut), et c'est dit.
- **Jour 1** : garder la ration, distribuer aux vaches, ajouter la paille et le ZeoBooster, mélanger, distribuer au box 3. **Jour 2** : « Box 3 : rien à garder, jour 2 sur 2 », et la date de la prochaine. Le jour 3 est un nouveau jour 1. Le jour 1 est lu dans `Consommations_jour` (lot PREPA).
- `vl.prepa` porte en plus `box, manque, paille, zeo, etapes, age, vieux, sansMs, jour, jourSur, aFaire, note, alerte` (`prepa_completer_`).
- La carte passe à l'orange si le plan compte un autre nombre qu'elle, ou si une autre tournée (Prémix) porte déjà quelque chose pour la prépa.
- La paille et le ZeoBooster ajoutés après la distribution ne sont pas pesés dans l'appli : ils ne sortent pas des stocks tout seuls.

## Tests
`node tests/prepa_gs_test.js` (vraie ration : `ARVORIK_RATION_REF`, hors dépôt), `python3 tests/prepa_playwright.py`.
