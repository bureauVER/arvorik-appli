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
- Un chiffre qui manque s'affiche « à remplir ». Rien n'est deviné. Le nombre donné par Horizon est montré, jamais compté tout seul.

## Action `prepa.box`
| Envoi | Qui | Effet |
|---|---|---|
| `{}` | salarié, chauffeur, Kevin | lit les cartes |
| `{box: 2 ou 3, vaches}` | Kevin et le responsable (`equipe.responsables`) | une ligne ; même nombre = recompté aujourd'hui |
| `{box: 3, zeo, depuis, revoir}` | Kevin seul | `zeo` = kg par vache et par jour, 0 = arrêté ; sans `depuis` : aujourd'hui |

Réponse : `{date, cartes: [{box, nom, ration, vaches (null = à remplir), vuLe, vuPar, horizon, zeo: {kg, depuis, revoir, par}}], vide, regles, sacZeoKg, derniere: {date, jours, kg, vaches, jusqua}, droits}`.
Le box vêlage a une carte seulement si l'export Horizon a une colonne « Box vêlage ».

## Onglet `Prepa_box`
`horodatage, saisi_le, prenom, box, vaches, zeo_kg_vache, zeo_depuis, zeo_revoir`. Une ligne par changement, jamais effacée ; case vide = pas changé. Le geste le plus récent gagne (`saisi_le`), pas le dernier arrivé. Plus de 5 kg de ZeoBooster : refusé (virgule oubliée ; ce n'est pas une règle de ration).

## Dans le plan de la mélangeuse
- `prepa_pourPlan_()` rend `null` tant que le box 3 n'a pas de nombre : le plan est exactement celui d'avant. Le box 2 seul ne change rien.
- Sinon le box 3 passe avant Horizon, les réglages, la feuille et le nombre de la page « Avant », même à 0 vache. `vl.prepa` porte en plus `box, paille, zeo, etapes`.
- La carte passe à l'orange si le plan compte un autre nombre qu'elle, ou si une autre tournée (Prémix) porte déjà quelque chose pour la prépa.
- Revenir en arrière : il n'y a pas de bouton ; vider l'onglet `Prepa_box` remet l'ancien calcul (box 2 compris).

## Tests
`node tests/prepa_gs_test.js`, `python3 tests/prepa_playwright.py`.
