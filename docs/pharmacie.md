# Module Pharmacie (v0.5)

Demande de Kevin du 06/12/2026 (19 h 30) : stock par produit, décompte automatique à partir des traitements relus dans
Horizon, seuil mini, alerte, inventaire mensuel par photo de l'armoire, liste de commande préparée ; c'est **Xavier** qui
commande à la clinique ; **coûts visibles par Kevin seul**.

Fichiers : `modules/pharmacie.js`, `modules/pharmacie.css`, `apps-script/Pharmacie.gs` (avec `apps-script/Sante.gs`, qui relit l'export
Horizon). Groupe `sante` (onglet à côté de Santé), rôles par défaut : salariés et Kevin.

## Règles tenues
- **Aucun prix dans la base de la ferme ni dans le dépôt.** Le serveur refuse un produit dont un champ parle de prix.
- **Horizon en lecture seule** : le stock baisse avec les lignes de l'export « Traitements saisis » (onglet `Horizon_traitements`
  rempli par Sante.gs), seulement les applications **faites** (« Application faite (x) » = x).
- Rien n'est supprimé : tout est une ligne de mouvement ; un inventaire devient le nouveau point de départ.
- L'appli **n'envoie aucune commande** : elle prépare la liste (copier, ou texte prêt) ; le valideur commande à la clinique et note « commandé », puis « reçu ».

## Écrans
| Onglet | Qui | Contenu |
|---|---|---|
| Stock | tous | un produit par carte, bord coloré : **rouge** épuisé, **orange** sous le seuil, **vert** ok, **bleu** pas encore compté ; salarié : « Presque vide ? Prévenir Xavier » (message) ; valideur : « Relire Horizon et décompter », traitements Horizon pas décomptés (produit inconnu, dose illisible) |
| Inventaire | valideur, Kevin | **photo de l'armoire** (presque obligatoire, sinon une raison), puis le compte de chaque produit (pré-rempli avec le stock calculé) ; les écarts compté / calculé sont affichés et gardés |
| Commande | valideur, Kevin | liste préparée (épuisés d'abord, quantité pour revenir au **stock visé**, sinon 2 × seuil), quantités modifiables, « Copier la liste », « C'est commandé à la clinique » ; commandes en cours avec « Reçu » (entrée en stock) |
| Produits | valideur, Kevin | nom (liste des noms de la base santé proposée), unité de stock, contenance (ex. flacon de 100 ml), seuil mini, stock visé, **noms dans Horizon** (noms exacts de l'export, séparés par ;) |
| Coûts | **Kevin seul** | quantités sorties par mois (base de la ferme) × prix de la **Partie Kevin** (action `pharmacie_prix`, son jeton) : calcul sur le téléphone, jamais gardé, effacé quand l'appli passe en arrière-plan. Démo : prix inventés, marqués EXEMPLE |

## Calculs (apps-script/Pharmacie.gs, testés dans tests/sante_gs_test.js)
- **Stock** = dernier inventaire + entrées et corrections notées après lui − sorties Horizon **datées après le jour de l'inventaire**
  (un traitement du jour de l'inventaire est considéré déjà dans le comptage). Jamais compté : « pas encore compté ».
- **Décompte** : chaque ligne Horizon (réf. unique, jamais comptée deux fois) → produit (nom ou « noms dans Horizon », début du nom sur
  5 lettres au moins) → quantité dans l'unité de stock : « 20 cc » d'un flacon de 100 ml = 0,2 flacon ; « 1 Injection/Tube » = 1 injecteur ;
  « 2 Pilules » = 2 bolus ; « 2 tubes » d'une boîte de 20 = 0,1 boîte ; cc = ml. Dose par poids (« ml/100 kg ») ou unité incompatible :
  **pas de décompte inventé**, la ligne va dans « à vérifier ». Le décompte commence au premier inventaire (ou au réglage `pharmacie.depuis`).
- Le décompte tourne chaque matin avec `santeHorizonQuotidien` (vers 7 h), ou au bouton du valideur.
- **Seuil** : stock ≤ seuil = sous le seuil ; ≤ 0 = épuisé.

## Alertes pour « Ma journée » : `ARVORIK.modules.pharmacie.alertes(ctx)`
Valideur et Kevin seulement (un salarié n'a pas d'alerte pharmacie) : épuisé (rouge), sous le seuil (orange), déjà commandé (bleu),
inventaire du mois pas fait (jaune), traitements Horizon pas décomptés (jaune). Même forme que la santé : `{id, module, niveau, titre, sous, lien}`,
`lien` = `pharmacie?onglet=commande|inventaire|produits`.

## Actions de l'API
| Action | Qui | Fait |
|---|---|---|
| `pharmacie.etat` | tous (salarié : stock seulement) | produits, stock, statut ; valideur : commande préparée, commandes en cours, lignes à vérifier, inventaire du mois, derniers mouvements |
| `pharmacie.produit` | valideur | ajoute ou modifie un produit (`Pharmacie_produits`) |
| `pharmacie.inventaire` | valideur | photo de l'armoire (Drive, dossier photos de l'appli) ou raison + comptes → mouvements « inventaire », ligne `Pharmacie_inventaires` |
| `pharmacie.entree` | valideur | entrée (ou correction) de stock |
| `pharmacie.commander`, `pharmacie.recu` | valideur | commande notée (`Pharmacie_commandes`), puis reçue (entrée) |
| `pharmacie.signaler` | tous | « presque vide » → message aux valideurs |
| `pharmacie.decompter` | valideur | relit l'export Horizon et décompte |
| `pharmacie.consommation` | valideur, Kevin | quantités sorties par mois et produit (sans prix : pour les coûts calculés chez Kevin) |
| `pharmacie.alertes` | tous | alertes de « Ma journée » |

Onglets : `Pharmacie_produits` (Id, Produit, Unité de stock, Contenance, Unité de contenance, Seuil mini, Stock visé, Noms dans Horizon, Actif,
Remarque, Modifié par, Modifié le), `Pharmacie_mouvements` (Horodatage, Date, Id produit, Produit, Type, Quantité, Unité, Réf, Source, Prénom, Remarque),
`Pharmacie_inventaires`, `Pharmacie_commandes`.

## Partie Kevin : action à ajouter (agent ALIM, `apps-script-kevin/Code.gs`)
`pharmacie_prix` (Kevin seul) : lit un onglet `Prix_pharmacie` du Sheet de chiffres (`produit | unite | prix_eur_ht_unite | date | fournisseur | source`)
et renvoie `{ok, lignes:[{produit, unite, prix_eur_ht_unite, date, fournisseur, source}]}` (dernier prix de chaque produit). Jamais pour le jeton
« ferme » ni pour un nutritionniste. Le nom du produit doit être celui de la pharmacie de la ferme ; l'unité, celle du stock (sinon le coût
n'est pas calculé et la ligne le dit). Tant que l'action n'existe pas, l'onglet Coûts affiche l'erreur de la Partie Kevin.

## v0.5.6e – inventaire en photos (demande de Kevin du 07/12)
- **« + » = vrai raccourci** : pour celui qui fait l'inventaire (valideurs, Kevin), « Pharmacie · inventaire : une photo par médicament »
  ouvre directement l'inventaire, et l'appareil photo s'ouvre tout de suite quand le navigateur le permet (sinon un gros bouton vert).
  Les salariés gardent « Pharmacie · stock des médicaments, produit presque vide ».
- **Une photo par médicament, à la chaîne** : à chaque photo, l'appli lit l'étiquette (`ctx.lireTexte`, Tesseract « texte épars »),
  propose le produit le plus proche de la liste (noms, noms dans Horizon, noms de la base santé ; fautes de lecture tolérées) ou, sinon,
  la marque lue en majuscules ; elle lit la contenance (« 100 ml », « 250mL », « 50 cl », « 1 L » ; pas la posologie « 1 ml/20 kg »).
  Tout se corrige : nom (liste), contenu d'un flacon, **nombre de flacons** (− / +) et **flacon entamé** : aucun, 90 %, 80 %, ¾, 70 %,
  ⅔, 60 %, ½, 40 %, ⅓, 30 %, ¼, 20 %, 10 %. Compté = (flacons − 1) + part du flacon entamé (en ml si le produit se compte en ml).
  Pas de « flacon entamé » pour les injecteurs, bolus, tubes… Puis « Photo du médicament suivant » : la carte précédente se replie.
- Plusieurs photos du même produit s'additionnent ; récapitulatif en direct ; « Plus rien » pour un produit absent ; « Compter sans photo »
  (case vide = pas compté) ; photo de l'armoire devenue **facultative** (les photos des médicaments font preuve).
- **Rien de perdu** : brouillon gardé sur le téléphone (photos en petit) tant que ce n'est pas enregistré (si l'appli se recharge
  pendant la photo, l'inventaire reprend) ; effacé à l'enregistrement.
- Serveur (`pharmaInventaireProduits_`) : un médicament **pas encore dans la liste est ajouté** (unité flacon, seuil à mettre ensuite
  dans « Produits ») ; retrouvé par son nom ou un nom Horizon ; la contenance lue est gardée si le produit (flacon ou ml) n'en avait pas ;
  le détail (« 3 flacons, dont 1 entamé à ½ de 100 ml (photo) ») va dans la remarque du mouvement. Les photos partent dans
  Administration › Photos (module pharmacie, clé `inventaire_medicament`) par la file d'envoi.

## Tests
- `node tests/sante_gs_test.js` : doses et unités, décompte, inventaire, stock, seuil, commande, alertes, droits, consommation sans prix.
- `node tests/pharmacie_test.js` : contrat, coûts (calcul, pas de coût inventé), jamais gardés, démo, alertes.
- `python3 tests/sante_v05_playwright.py` (partie 6) : stock, inventaire en photos (nom et contenu lus, 3 flacons dont 1 à ½ = 2,5,
  appli rechargée = inventaire repris, médicament nouveau ajouté, « Plus rien », compté sans photo), commande, produits, signaler, coûts de Kevin.
- Page d'essai : `tests/sante.html?mod=pharmacie&role=salarie&prenom=Xavier` (ou `&role=kevin`).

## Reste à faire
- Remplir la liste des produits (Xavier ou Kevin) avec les **noms exacts de l'export Horizon**, puis faire le **premier inventaire**
  (en photos, v0.5.6e : les médicaments pas encore dans la liste y sont ajoutés) : le décompte commence là.
- Action `pharmacie_prix` : faite dans la Partie Kevin (v0.5). Reste l'onglet `Prix_pharmacie` à remplir (prix des factures de la clinique, par Claude Arvorik).
- Catégorie d'images `pharmacie_armoire` (exemple de photo bien prise) : à prendre à la ferme.
