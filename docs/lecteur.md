# 2e lecteur de la photo de balance (v0.6.7, serveur)

`apps-script/Lecteur.gs` : Claude lit le nombre affiché sur l'écran de la balance de la mélangeuse.
**Pas encore essayé avec le vrai Claude ni une vraie photo.** `melangeuse.banc` sert à le mesurer après la mise en ligne.

## Actions
Droit : l'écran Mélangeuse. Pas de verrou général pendant l'appel. À envoyer comme des lectures (sans file hors réseau).

| Action | On envoie | Revient |
|---|---|---|
| `melangeuse.lire` | `{photo: {base64, type}}`. Jamais le poids prévu | `{nombre, complet, negatif}` ; si `nombre` est `null` : `raison` ; au plafond : `plafond: true` |
| `melangeuse.controler` | `{id}` du chargement | `{relues, desaccords: [{ordre, retenu, relu}], pas_lues, restent}` ; au plafond : `plafond: true` |
| `melangeuse.banc` (Kevin seul) | `{n}` : 20 par défaut, 100 au plus | `{photos, justes, pas_lues, differentes, trop_lentes, restent, lecteur}` ; `plafond` ou `panne` s'il y a lieu |

- `nombre` peut valoir `0` (balance à zéro) : tester `=== null`, pas « vide ».
- `raison` : `photo` (absente, trop petite, trop lourde, refusée), `delai`, `ecran`, `moins`, `point`, `coupe`, `doute`, `reponse`, `plafond`,
  `arrete` (réglage), `pause`, `cle`, `credit`, `reseau`, `claude`. Pour comprendre une panne : l'écran n'a pas à la montrer.
- `restent` : photos pas relues (panne, plafond, ou plus de 35 s). Rappeler plus tard avec le même `id` : celles déjà relues ne sont pas repayées.
- `retenu` : dernier poids enregistré. Pesée annulée ou sans photo : pas contrôlée. Le poids n'est jamais changé.
- `differentes` ne dit pas qui a raison : le poids enregistré peut être faux aussi.
- `trop_lentes` : réponses arrivées en plus de 6,5 s, donc « pas lues » pendant un vrai chargement.

## Quand un nombre est rendu
Seulement si tout concorde : réponse finie, JSON seul avec les 7 champs demandés, écran vu, pas de moins, pas de point, rien de coupé, aucun
doute, chiffres un par un = nombre, multiple de `melangeuse.pas_balance_kg` (5), 20 000 kg au plus. Sinon `null`.
8 s au plus depuis l'arrivée de la demande au serveur. Le trajet en 4G est en plus : le téléphone garde son propre délai (8 s) et envoie la photo réduite à 1 200 px de large (`ctx.reduirePhoto`).

## Réglages (onglet Reglages)
| Clé | Défaut | |
|---|---|---|
| `melangeuse.lecteur2` | oui | non = aucun appel (retour arrière sans remettre en ligne) |
| `melangeuse.lecteur_max_mois` | 1500 | photos envoyées à Claude par mois, contrôle et banc compris |
| `melangeuse.lecteur_modele` | `claude-haiku-5-5` | ou `claude-sonnet-5-6` (les seuls avec un tarif connu) |
| `melangeuse.lecteur_effort` | low | ou medium, high : plus de réflexion, plus lent |

## Où ça s'écrit
- Coût : propriété `ASSISTANT_USAGE`, la même que l'assistant : le total de `assistant.cout` contient les photos. Délai dépassé : estimé d'après la taille de l'image.
- Nombre de photos du mois : propriété `LECTEUR_USAGE`.
- Relectures du contrôle et du banc : onglet neuf `Lectures_balance`. `Chargements` est lu, jamais modifié.

Test : `node tests/lecteur_gs_test.js` (faux Google, faux Claude).
