# Ce que les vaches mangent par heure (`apps-script/Conso.gs`)

Un seul calcul pour Refus, Mélangeuse, Planning, Prépa et Préparer. L'écran dit sur combien de jours il est mesuré.
Lecture seule. Aucun chiffre de la ferme dans le code.

## Les fonctions
| Fonction | Rend |
|---|---|
| `conso_vl_(tz, dateIso)` | `{kgH, kgVacheJour, vaches, jours, source, texte, fenetres, ecartees, jeteInconnu}` ou `null` |
| `conso_kgHeure_(vaches, tz, dateIso)` | kg bruts par heure pour ce nombre de vaches, ou `null` |
| `conso_appetitMs_(tz, dateIso)` | kg de MS par vache et par jour, seulement si c'est mesuré |
| `conso_controle_(tz)` | `{kg, fin, jour, depuis, ecartMin}` ou `null` |

`kgH` est **sans marge** : la marge (`melangeuse.vl_marge_refus_pct`) est ajoutée par ceux qui prévoient, jamais par celui qui dit une heure de fin.

| `source` | `texte` |
|---|---|
| `mesure` | « mesuré sur 8 jours » |
| `reglage` | « pas encore mesuré : ton réglage de … kg de MS par vache » (`melangeuse.vl_appetit_kg_ms`) |
| `ration` | « pas encore mesuré : ration prévue » |

## La mesure
- **Restes** : onglet `Refus` (`VL_BREHAND`) et paires nord + sud de `Auge_evenements` (la moyenne). À 15 min près, compté une fois, `Refus` d'abord. L'auge de 6 h n'est jamais comptée.
- **Distribué** : les mélangeuses VL, part de la prépa enlevée.
- **Période** : entre deux restes à 12 h au moins. Écartée si plus de 36 h sans mélangeuse, sans aucune mélangeuse, ou si le résultat sort de 0,5 à 1,6 fois la ration.
- Une mélangeuse notée à la minute du reste va dans la période suivante.
- **Résultat** : somme des kg ÷ somme des (heures × vaches) × 24, sur `conso.jours` jours (10 ; de 3 à 30). Moins de 24 h mesurées : pas une mesure.

## Le jeté
- Noté à 15 min d'un reste : compté dans la période qui **finit** à ce reste (l'écran Refus note en même temps le reste bon et le jeté).
- Reste « tout jeté » (ça chauffe, ou surtout de la paille) : le reste après vaut 0, et le même jeté n'est pas enlevé une 2e fois.
- Jeté sans poids (godet ou m³ jamais pesé) : pas enlevé, `jeteInconnu: true`. La mesure est alors un peu haute.
- Jeté noté seulement dans une phrase : invisible pour le calcul.
- Jeté noté en heures : ses kg viennent du chiffre affiché le jour de la saisie.

## Le contre-calcul
On part du reste noté 12 à 60 h avant le dernier, on ajoute le distribué, on enlève le jeté et `kgH × heures`. `ecartMin` = cette fin moins la fin notée.
`null` si une mélangeuse manque, ou si le dernier reste a plus de 36 h. Une erreur de 5 % sur le chiffre déplace l'heure d'environ une heure : cela sert à alerter, pas à remplacer l'œil.

## Limites
- Les mélangeuses sont lues par `mel_vlDistributions_` (800 dernières lignes de `Chargements`) : au-delà de deux semaines environ, les plus vieilles périodes peuvent être écartées.
- Un reste noté en godets, m³ ou kg à l'auge n'est pas lu (seulement en heures).

## Essais
`node tests/conso_gs_test.js` · `node tests/moteur_test.js`
