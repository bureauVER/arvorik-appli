# Module Auge 6 h (v0.6.8)

Chaque matin vers 6 h, celui qui fait les refus montre l'auge des vaches laitières : 4 photos, ce qu'il reste, et si ça chauffe.
Aucun prix, aucune donnée de la ferme dans le code. Aucune photo n'est lue par Claude ici : zéro coût.

## L'écran du salarié
- 4 cases photo. « Galerie » : photo déjà prise, ajoutée après coup (l'écran prévient si elle n'est pas du jour).
- « Il en reste ? » : Vide / Un peu (environ 1 h) / Beaucoup (environ 3 h) / Plus (environ 5 h). « Ça chauffe ? » : Non / Ça chauffe.
- « Envoyer » : la réponse part tout de suite, puis les photos une par une. On peut envoyer sans les 4 photos et les ajouter ensuite.
- La consigne s'affiche après « Envoyer ». Elle vient de `deciderLot` (`modules/refus.js`), seule source de la règle, avec le lot des vaches
  laitières. « Ça chauffe » : tout jeter, puis lame orange. « Tu peux repousser » : seulement si la règle laisse les refus à l'auge.
- « Je me suis trompé : refaire » demande « Oui / Non » avant d'effacer l'écran.
- **Parcours court** (réglage `refus.auge_court`, fermé au départ) : une case dit à la fois ce qu'il reste et si ça chauffe. Quand les 4 photos
  et la case sont là, l'écran montre ce qui va partir, et ça part seul après 8 s. « Corriger » ou une photo refaite arrête l'envoi : il faut
  alors toucher « Envoyer ». Appli quittée pendant ces 8 s : ça part. Moins de 4 photos : jamais d'envoi tout seul. 5 touchers.
- Photos réduites à 1 200 px au plus. 7 touchers, sans ceux de l'appareil photo.

## L'écran de Kevin
« Ce matin » : qui, quand, ce qu'il reste (« estimé »), ça chauffe, la consigne donnée, les 4 photos, bouton « Vu ». Le salarié voit
« Vu par Kevin à … ». La dernière auge est celle de l'heure la plus tardive, même si une plus ancienne arrive après. « Je fais l'auge » : l'écran du salarié.

## Rien ne se perd
- Réponses dans `localStorage`, photos dans le coffre du socle, dès la prise. Les brouillons sont par personne et par jour. Un brouillon
  jamais envoyé n'est plus proposé le lendemain (comme l'écran Refus) ; une saisie envoyée part toujours, même un autre jour,
  et reste rangée au jour et à l'heure du geste.
- Tout passe par la file du socle. Ce qui n'est ni dans la base ni dans la file y est remis à l'ouverture de l'écran ou de l'accueil.
- Serveur pas à jour : la saisie attend sur le téléphone, et l'écran le dit.

## Réglages
| Clé | Défaut |
|---|---|
| `refus.auge_reperes` | Couloir sud, entrée (est) ; Couloir sud, fond (ouest) ; Couloir nord, entrée (est) ; Couloir nord, fond (ouest) (noms séparés par « ; » ; dictés par Kevin le 26/12/2026, à relire par Kevin) |
| `refus.auge_plus` | oui (« non » : 3 réponses, sans « Plus ») |
| `refus.auge_court` | non (« oui » : parcours court, 5 touchers) |
| `refus.auge6h` | oui (« non » ferme l'écran) |

## Serveur (`apps-script/Refus.gs`)
| Action | On envoie | Revient |
|---|---|---|
| `refus.auge6h` | `id, heure, reste (vide/peu/beaucoup/plus), chauffe (oui/non), consigne` | l'état du jour (`refus.jour`) |
| `refus.auge_photo` | `id, cote (1 à 4), repere, prise_a, galerie, photo` | `{recu}` |
| `refus.auge_vue` (Kevin) | `id` | `{vu_a}` |

`refus.jour` donne en plus `auges` : les passages d'aujourd'hui (numéros Drive des photos : Kevin et le droit `refus_photos`).

Onglet « Refus » : une ligne par passage, `code_lot` = `AUGE_6H`. Ce n'est pas un lot : elle ne coche pas « Refus », ne mesure pas l'appétit
et n'entre pas dans les chiffres de Kevin. `photo_fond`, `photo_entree`, `photo_3`, `photo_4` = repères 1 à 4. 6 colonnes ajoutées à la
fin : `photo_3`, `photo_4`, `source`, `vu_par_kevin`, `reste_auge`, `photos_notes`. Seules des cases vides sont remplies après coup.
La feuille est agrandie avant d'écrire un en-tête.

Pour le planning des mélangeuses : `refus_augeObservation_(tz)` (0, 1, 3 ou 5 h, `estime: true` ; vide si un vrai refus VL est noté aujourd'hui).

## Tests
`node tests/auge_test.js` · `node tests/auge_gs_test.js` · `python3 tests/auge_playwright.py <dossier des captures>`

## Depuis APPLI-18 : la page Refus note auge par auge
La page Refus n'utilise plus les envois groupés ci-dessous pour les saisies du jour : voir docs/refus.md, « Auge par auge ».
`modules/refus_envoi.js` sert encore à lire, à reprendre les anciens brouillons et au lundi quand nord et sud ne sont pas notés.
Tests : `tests/refus_auges_gs_test.js`, `tests/refus_auges_playwright.py`, `tests/refus_page_playwright.py` (passage depuis la 0.7.3).

## La page Refus (lot 2) : ce qui part (`modules/refus_envoi.js`)
La page (`modules/refus_page.js`) remplit un formulaire `F` et appelle `A.refusEnvoi`. Les anciens écrans restent le secours sans elle.
- `neuve` : formulaire vide. Le lundi, la case du nettoyage n'est **jamais** cochée d'avance.
- `charger(ctx)` → `E` (`refus.jour` tout de suite, `auge.etat` dans `E.suite`). `E.lundi` : on est lundi. `E.lundiOublie` (Kevin) :
  `{date, heure}` ou null. `E.vieux` : serveur pas à jour.
- `estime`, `manque`, `actions` : aucun envoi. Chaque ligne rouge qui a une quantité demande « pourquoi » (vaches et autres lots).
- `envoyer` → `{consigne, fin, lots, attente}` : `consigne` = la décision des vaches (`deciderLot`) ou null, `fin` = « HH:MM » ou ''
  (tout jeté). `attente` : pas encore parti après 2,5 s au plus.
- `lignes(E, ctx)` est **asynchrone** (elle lit la file du téléphone). Chaque ligne : `cle, date, heure, qui, texte, etat, erreur,
  peutCorriger, photos, auge6h (la ligne « auge 6 h » de la base, ou null), vu, F` (formulaire rempli pour « Corriger », ou null).
- `reprendre(ctx)`, `ancienBrouillon(ctx)` (`F.avis` : ce qui n'a pas pu être repris).
- `A.modules.refus.reglesHtml(ctx, jour)` : le tableau de décision (styles de `refus.css`, dans un bloc `rf`).

Le serveur (`refus.enregistrer`) note la date et l'heure **du geste**, pas celles de l'arrivée.
