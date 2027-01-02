# Planning mélangeuse (Kevin seul)

Écran « Planning mélangeuse » (`modules/planning.js`), serveur `apps-script/Planning.gs`.
Aucun chiffre de la ferme dans le code : les règles sont des lignes de l'onglet `Reglages`.

## Allumer, éteindre
- `planning.actif` absent ou « non » : le planning des mélangeuses est calculé comme avant, au kilo près.
- `planning.actif` = oui : les règles ci-dessous commandent. Retour arrière sans mise en ligne : remettre « non ».
- `planning.depuis` (`AAAA-MM-JJ HH:MM`) est posée à la première activation. Un « tous les jours » de « Avant la mélangeuse » dit avant cette date est ignoré ; dit après, il vaut.

## Règles (`Reglages`)
| Clé | Contenu | Bornes |
|---|---|---|
| `planning.nb_semaine` | JSON par jour, 0 = dimanche : « 1 », « 2 » ou « 1+ » (1, et 2 si besoin) | |
| `planning.taille_max_kg` | taille visée d'une mélangeuse, au plus | 3 000 à 11 000 |
| `planning.vieille_ration_pct` | ancienne ration à l'auge en distribuant, en % d'une journée | 0 à 50 |
| `planning.heure_debut`, `planning.heure_fin` | distribution des vaches | 05:00 à 20:00 |
| `planning.depart` | JSON des cinq règles de départ (facultatif : bouton « Revenir aux règles de départ ») | |

Une valeur absente ou illisible : la règle d'avant pour ce point, et Kevin en est averti. Jamais bloquant.
Le plafond après une erreur de chargement (`melangeuse.vl_max_ajuste_kg`) ne change pas.

## Qui passe devant
1. Une commande faite dans « Préparer ».
2. Aujourd'hui, ce qui est choisi dans « Avant la mélangeuse ».
3. Le jour choisi dans « Planning prévu » (onglet `Planning_jours`).
4. « Tous les jours » dit après l'allumage.
5. Les règles.

## Quand les règles ne tiennent pas
Dans l'ordre, le premier qui marche : plus de vieille ration (le moins possible) ; une mélangeuse de plus le jour qui bloque, puis le suivant ; distribuer jusqu'à 1 h plus tôt ou plus tard ; sans le nombre de mélangeuses.
Jamais plus lourd que la taille visée. Rien ne marche : le plan d'avant (charger au plus).
Le texte va à Kevin seul (`vl.planningDit`) ; le salarié ne lit aucun message de planning.
« Quelle règle gêne » : le calcul est relancé en lâchant une règle à la fois. Les kilos annoncés comme manquants suffisent, mais ne sont pas forcément le minimum.

## Onglet `Planning_jours`
`id, saisi_le, date, nb, kg, heure, commentaire, auteur, annule`. On ajoute des lignes, on n'efface rien. Pour une date, la dernière ligne gagne ; case vide = comme calculé. Une ligne sans date garde la valeur d'avant d'une règle (`commentaire`), pour « Annuler ».

## Actions (Kevin seul)
`planning.etat`, `planning.essayer` (rien n'est écrit), `planning.jour`, `planning.regle`, `planning.annuler`.

## Droits
`mod_planning_roles_` rend `["kevin"]`, et chaque action le revérifie.
