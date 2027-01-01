# Calcul du lot 2 : « Je pars de… », « J'ai déjà chargé… », « Il m'en manque »

Fichier : `calculs/ration_depart.js`. Fonctions pures : pas d'écran, pas de serveur, pas d'horloge. Test : `node tests/ration_depart_test.js`.
Dans le navigateur : `ARVORIK.calculs.rationDepart`. **Pas encore branché** : il faudra l'ajouter à `index.html` et à la liste de `sw.js`.

## Les données
- **Ration** : `[{cle, nom, code, ms, kgMS}]` (ms en %, kgMS par vache et par jour). Depuis l'appli : `rationDepuisAppli(P.vl.base)`.
- **Conso** (pour les durées) : `{vaches, kgVacheH?, margePct?, prepaKg?, resteAugeKg?, distribution?, augeVide?, refusJetes?}`. `kgVacheH` = kg brut par vache et par heure, comme dans l'appli. Absent : la ration de base. Marge : 3 % par défaut. Dates : `AAAA-MM-JJTHH:MM`, heure de la ferme.
- **Réponse** : `{ok: true, lignes, total, plafond, auDessusDuPlafondKg, equilibre, appelle, volume, messages, …}` ou `{ok: false, code, message}`. Toujours tester `ok`.
- Chaque ligne a `kg` (à afficher), `kgExact` (pour enchaîner), et selon le cas `prevuKg`, `chargeKg`, `resteKg`. Le total est la somme des kilos affichés.
- `equilibre` : `possible`, `impossible` ou `non_rattrape` (un manque seulement noté).

## Les fonctions
| Bouton | Appel | À savoir |
|---|---|---|
| Mélangeuse pleine | `melangeusePleine(ration)` | 10 000 kg |
| Je pars de… | `jeParsDe(ration, {type, …}, {conso})` | `poids` ou `stock` : `cle`, `kg`. `jours` ou `heures` : `valeur`. `fin` : `jusqua`. Durées : `conso` obligatoire |
| Matière sèche | `changerMS(ration, {plemy: 33.8})`, `ajusterPlanMS(plan, {plemy: 33.8})` | À matière sèche égale. Pour une mélangeuse pas commencée |
| J'ai déjà chargé…, Je me suis trompé | `dejaCharge(planDeDepart, [{cle, kg}, …])` | Toujours le plan de **départ** et **toutes** les pesées, dans l'ordre |
| Il m'en manque | `choixManque(plan, cle, {kg, autres})` puis `ilMenManque(plan, {cle, kg, choix, par}, {deja, autres})` | `autres` : aliments de la ferme hors de la ration (la paille). `deja` : ce qui est dans la mélangeuse |
| Combien de temps ça tient | `duree(plan, conso)` | Sans `kgVacheH`, donner `kgMSVacheJour` |
| Alerte volume | `alerteVolume(lignes)` | Déjà faite dans chaque réponse : `volume.alerte` |

`stock` : trop gros pour une mélangeuse, on s'arrête à 10 000 kg et le reste reste au silo. `poids` : les kilos sont imposés ; s'ils demandent plus de 10 000 kg, `equilibre: 'impossible'`.

## Les règles
1. Proportions de matière sèche gardées. Le calcul n'impose jamais un total.
2. 10 000 kg au plus. 10 500 kg seulement après un aliment trop chargé. Au-delà : « équilibre pas possible ».
3. La règle des 10 500 kg est **recopiée à l'identique** de `modules/melangeuse.js` (`compenser`, `toleranceKg` et leurs aides). Le test compare le texte des deux : si on change l'une, il faut recopier l'autre.
4. Petit écart (2 % ou 10 kg ; 5 % sous 100 kg) : noté, rien ne bouge. Le total peut alors passer 10 500 de quelques kilos, comme dans l'appli : `auDessusDuPlafondKg` le dit, `equilibre` reste `possible`.
5. Remplacement à matière sèche égale : maïs ↔ maïs, foin ↔ paille. La famille est lue dans le nom ; `famille: 'mais'`, `'fibre'` ou `''` sur la ligne passe avant. « Mélange orge/maïs », maïs grain, farine : aucun remplaçant.
6. Remplaçant plus humide : si le total passait 10 000 kg, toute la mélangeuse est un peu réduite.
7. Volume : alerte si total + 2 × (foin + paille) dépasse 11 700.
8. Arrondis de l'appli : au kilo dès 100 kg, au dixième en dessous. Une ligne de 0,5 kg ou moins n'est pas chargée (`ignores`).

## Pas fait ici
Kilos par lot des génisses (lot 3), quantité de la prépa, matière sèche changée en plein chargement (refusée : elle vaut pour la mélangeuse suivante). Voyant « équilibre » : `docs/commande.md`, partie 5 ; « un total en kg », « pas prévu » et « Appelle Kevin » : partie 6. Heure d'été : les durées ne tiennent pas compte de l'heure ajoutée ou retirée cette nuit-là.
