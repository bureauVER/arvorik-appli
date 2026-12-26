# L'écran « Mélangeuse » de Kevin (écrans 9 à 12)

Fichiers : `modules/commande.js`, `modules/commande.css`. Test : `python3 tests/commande_playwright.py`.
C'est un **onglet** de l'écran Mélangeuse, pas un module du menu. Il a besoin de `calculs/ration_depart.js` ; `calculs/equilibre.js` est facultatif (absent : pas de voyant).

## Qui
Kevin écrit. Un responsable lit (heures, semaine, commande et ses kilos). Un salarié ou un chauffeur ne voit rien : `A.commande.visible(ctx)` rend faux, et `rendre` refuse aussi.

## Ce que ce fichier donne
| Nom | Rôle |
|---|---|
| `A.commande.visible(ctx)` | faut-il montrer l'onglet ? |
| `A.commande.rendre(zone, ctx, plan)` | dessine l'onglet. `plan` : celui que l'écran a déjà ; sans lui, il est demandé |
| `A.commande.decrire(action, donnees)` | ligne lisible dans « Saisies en attente » |
| `A.demoMel` | nos actions en mode démo |

## Ce qu'il utilise
- `A.melPont` (modules/melangeuse.js) : `poserPlan` après chaque réponse, `prochaineVL`, `tourneeVL` et `demarrer` (« C'est moi qui charge »). Absent : l'écran marche, sans ce bouton.
- « J'ai déjà chargé… » et « Je me suis trompé » : `ctx.aller('melangeuse', {page: 'charger', …})`. Aucun calcul ici.
- `equilibre.evaluer(lignes, ration, {reglages})` → `{ok, etat, titre, messages}`.
- Dans le plan : `vl.base`, `vl.semaine`, `vl.heures`, `vl.stock`, `vl.prepaJour`, et du serveur 0.6.7 `vl.reperes`, `vl.commande`, `vl.commandes`, `vl.pluie`. Sans eux (vieux serveur), l'écran prend ce qui existe déjà.

## Ce qui part
| Geste | Action |
|---|---|
| Envoyer au chauffeur | `melangeuse.commander {id, date, depart, lignes: [{cle, code, aliment, kg, ms}], total, prepaKg, equilibre}` |
| Annuler la commande | `melangeuse.commander {id, annule: true}` |
| C'est fait sans l'appli | `melangeuse.declarer {id, date, heure, tournee, lignes, total, auge, chauffe, prepaKg, commande}` |
| Il a plu | `melangeuse.pluie {code, baisse, date}` ; toucher encore = 0, retour à l'analyse |
| Les heures | `melangeuse.vljour` : `debutVeille`, `augeVide`, `mel1` (ou `mel2` si une est faite), `demain` |
| 1 ou 2 distributions | `melangeuse.vljour {nb, portee: 'toujours'}` : tous les jours, jusqu'à ce que Kevin change (26/12) ; « Laisser l'appli choisir » : `{nb: 'auto', portee: 'toujours'}` |

`depart` : `{type: 'pleine' | 'total' | 'poids' | 'stock' | 'heures' | 'fin' | 'manque', …}`. `equilibre` : `{etat, titre, messages}` du voyant, ou `null`.

## Règles
1. Une commande ne dépasse jamais 10 000 kg (ni le réglage `melangeuse.vl_max_kg` s'il est plus bas). Au-dessus : « Ramener à 10 000 kg ».
2. « Un aliment déjà chargé » trop gros : « équilibre pas possible », rien à envoyer. « Ce qu'il me reste » trop gros : 10 000 kg, le reste reste au silo.
3. L'état est toujours le vrai : partie, pas encore partie, serveur pas à jour, refusée. « Action inconnue » : la saisie est mise dans la file du socle, elle part quand le serveur est à jour. Même `_id` à chaque essai : jamais comptée deux fois.
4. Chargement en cours : la commande et la baisse du maïs valent pour la mélangeuse suivante. Le téléphone de Kevin voit seulement SON chargement ; celui d'un autre est dit par le serveur (`vl.commande.attend`).
5. La baisse du maïs : le calcul du téléphone en tient compte tout de suite, une seule fois, même si le serveur l'a déjà appliquée.
6. Gardé sur le téléphone, pour aujourd'hui et pour cette personne : `localStorage.arvorik_commande_v1`.
7. Une mélangeuse déclarée ne s'annule pas depuis l'écran : le serveur n'a pas d'action pour ça.
- v0.6.8 : la part de la prépa mise dans une commande est celle qu'il faut maintenant (`vl.prepa`), pas celle de la commande déjà posée : refaite après un nouveau comptage du box 3, elle est juste.
