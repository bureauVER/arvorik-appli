# Module Pharmacie (v0.5, complété en v0.6.0 par la santé v6)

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
| `pharmacie.inventaire` | valideur, Kevin, `pharmacie.compteurs` | voir « Inventaire V1 » ; ancien téléphone : photo de l'armoire (Drive, dossier photos de l'appli) ou raison + comptes → mouvements « inventaire », ligne `Pharmacie_inventaires` |
| `pharmacie.entree` | valideur | entrée (ou correction) de stock |
| `pharmacie.commander`, `pharmacie.recu` | valideur | commande notée (`Pharmacie_commandes`), puis reçue (entrée) |
| `pharmacie.signaler` | tous | « presque vide » → message aux valideurs |
| `pharmacie.decompter` | valideur | relit l'export Horizon et décompte |
| `pharmacie.consommation` | valideur, Kevin | quantités sorties par mois et produit (sans prix : pour les coûts calculés chez Kevin) |
| `pharmacie.alertes` | tous | alertes de « Ma journée » |
| `pharmacie.v6_synchroniser` | valideur | **v0.6.0** : met la liste des produits de la santé v6 dans `Pharmacie_produits` (voir plus bas) → `{ajoutes, modifies, retires, inchanges, ecarts, conserves, retires_avec_stock, a_completer}` |

Onglets : `Pharmacie_produits` (Id, Produit, Unité de stock, Contenance, Unité de contenance, Seuil mini, Stock visé, Noms dans Horizon, Actif,
Remarque, Modifié par, Modifié le), `Pharmacie_mouvements` (Horodatage, Date, Id produit, Produit, Type, Quantité, Unité, Réf, Source, Prénom, Remarque),
`Pharmacie_inventaires`, `Pharmacie_commandes`.

## Partie Kevin : action à ajouter (agent ALIM, `apps-script-kevin/Code.gs`)
`pharmacie_prix` (Kevin seul) : lit un onglet `Prix_pharmacie` du Sheet de chiffres (`produit | unite | prix_eur_ht_unite | date | fournisseur | source`)
et renvoie `{ok, lignes:[{produit, unite, prix_eur_ht_unite, date, fournisseur, source}]}` (dernier prix de chaque produit). Jamais pour le jeton
« ferme » ni pour un nutritionniste. Le nom du produit doit être celui de la pharmacie de la ferme ; l'unité, celle du stock (sinon le coût
n'est pas calculé et la ligne le dit). Tant que l'action n'existe pas, l'onglet Coûts affiche l'erreur de la Partie Kevin.

## Inventaire V1 « Rien de faux » (25/12/2026) – remplace l'inventaire de la v0.5.6e ci-dessous
- Un médicament à la fois : photo (ou « Compter sans photo ») → 3 ressemblances au plus, prises dans la base seulement → « Oui, c'est lui », la liste, ou « Je ne sais pas » →
  combien, entamé, ouvert le, périme le → « Enregistrer » : ça part tout de suite (« En attente », « Parti », « À corriger »). « J'ai fini » clôt l'inventaire du mois.
- **Aucun nom choisi tout seul, aucun produit créé, aucune contenance écrite.** Pas reconnu ou pas confirmé : ligne « à vérifier », jamais dans le stock. Un retiré est compté sous son nom. Périmés à part.
- **Qui compte** : le valideur, Kevin, et le réglage `pharmacie.compteurs` (défaut : Elise ; Kerian). Commande et Produits restent au valideur.
- **Gros écart** (plus de 20 % et au moins 1 unité entière) : « Recompte. », puis message dans l'appli au valideur, au nom de la personne. Jamais de mail.
- `pharmacie.inventaire` : `{format: 2, inventaire, fini, raison, comptes: [{id, nom, confirme, quantite, perimes, recompte, remarque, detail}]}` → `{enregistre, ecarts, gros_ecarts, prevenus, a_ranger, crees: [], fini, deja?}`.
  `quantite` = total sans les périmés ; le serveur n'additionne rien. Ajout à un comptage (`ajoute`, `compte_envoi`, `compte_le`, ou plusieurs groupes dans `detail` pour un produit déjà compté dans cet inventaire) : le même jour seulement, sinon refusé.
  Sans `format` (ancien téléphone) : ce qui vient d'une photo ou n'a pas d'Id va « à vérifier ».
- `Pharmacie_mouvements` : 1 colonne de plus à droite, « Détail du comptage ». Tests : `inv1_pharmacie_*`, `inv1_ensemble_playwright.py`.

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

## v0.6.0 – pharmacie de la santé v6 (demande de Kevin du 20/12/2026)
Fichiers : `apps-script/Pharmacie.gs`, `modules/pharmacie.js`, `modules/pharmacie.css` (aucun autre fichier du dépôt ne change pour la pharmacie).
Rien de la ferme n'est écrit dans le dépôt : la liste réelle (48 produits gardés, 53 retirés) arrive **par le paquet santé v6**
(`sante6Paquet_().produits`) et entre dans la base par `pharmaV6Synchroniser_`.

**Liste v6** (`pharmaV6Synchroniser_(produits?)`, action `pharmacie.v6_synchroniser`, bouton « Mettre à jour la liste v6 » de l'onglet Produits)
- 11 colonnes ajoutées à droite de `Pharmacie_produits` (en-têtes ajoutés au premier usage, rien n'est déplacé) : Id v6 · Statut v6 · Au besoin ·
  Seuil à compléter · Contenance à compléter · Remplacé par · Remplacé par (texte) · Stock restant (texte) · Conditionnement (texte) ·
  Stock minimum (texte) · Synchro v6. `Pharmacie_mouvements` reçoit 3 colonnes : Animal · Lié à · Id soin.
- Stock minimum du paquet = « Seuil mini » ; conditionnement = unité de stock + contenance (`flacon de 250 mL`, `boîte de 20 seringues`, `seau de 10 kg`,
  `fût de 198 kg`, `ampoule de 600 UI`, `aérosol`, `poche`, `dispositif`, `kit`…). Accepte la forme du contrat (`conditionnement {texte, unite, contenance,
  unite_contenance}`, `stock_minimum {texte, quantite}`) et celle de `pharmacie_48.json`.
- **Rejouable** : même Id v6 = même ligne ; un produit saisi à la main avant (même nom) est adopté avec son Id et son historique. L'unité de stock d'un
  produit qui a déjà des mouvements ne change jamais (écart signalé). Une ligne corrigée à la main après la synchro garde ses valeurs (Kevin peut
  forcer). Rien n'est supprimé : un **retiré** est marqué « retiré », désactivé (sauf s'il reste du stock compté : la règle pour finir les stocks attend la
  réponse de Kevin à QK-03) et garde son remplaçant.
- Les mots de prix (€, prix, coût, tarif, facturé) sont retirés des textes ; aucun fournisseur, aucune consommation, aucun prix n'est gardé.

**« Au besoin » = pas de stock permanent.** `Stock minimum` « au besoin » ou « 0 (commande au besoin) » → drapeau **Au besoin** : à 0 le produit est
« pas de stock permanent » (gris), **jamais « épuisé » en rouge**, jamais dans la commande ni les alertes. Stock minimum « [À COMPLÉTER] » → statut
« minimum à compléter » (jaune, ni rouge ni orange) et une alerte jaune pour Kevin seul. Un produit **jamais compté** reste « inconnu » (pas de stock négatif inventé).

**Unités.** `cc` n'est lu comme des mL que pour un liquide ; pour un produit en kg ou en g (seau, fût) la ligne va dans « à vérifier » avec « la saisie Horizon
est à corriger (en kg) ». « 2 tubes » = « 2 seringues » = « 2 injections » d'une boîte de seringues ; « 1 dose » d'un flacon : pas de décompte inventé.

**Produit retiré** (`pharmaRemplacement_`, `pharmaRetireInfo_`). Une ligne Horizon dont le produit est retiré n'est plus « inconnue » : l'écran dit
« « X » est retiré. À la place : Y. » Un remplaçant lui-même retiré (cas écrit dans l'encyclopédie) n'est jamais montré comme produit à acheter :
« à confirmer par Kevin ». Sans remplaçant écrit : « Pas de remplaçant écrit : à voir avec Kevin. » Rien n'est décompté pour ces lignes (sauf le stock
restant d'un retiré encore compté). L'onglet Produits montre la liste des retirés avec leur remplaçant.

**Sortie de stock d'un soin** (`pharmaSortieSoin_(u, {ref, produit_id, produit_nom, quantite, unite, date, quand?, animal, soin})`, appelée par Sante6.gs).
- Clé = `ref` (`soin:<id>:<ligne>:<n>`) : la même référence rejouée ne sort qu'**une** fois (`deja: true`).
- Quantité convertie dans l'unité de stock (mL → fraction de flacon…). Pas convertible, produit absent ou unité manquante → ligne « à vérifier »
  (`ok: true, decompte: false, a_verifier: true, raison`) : rien n'est inventé, le valideur la voit avec les lignes Horizon à vérifier.
- **Pas de double décompte avec Horizon**, dans les deux sens (même produit, même animal, date à ± 1 jour) : ligne Horizon arrivée après → trace
  « déjà compté (appli) » de quantité 0 ; sortie de l'appli arrivée après la ligne Horizon → trace « déjà compté (Horizon) » de quantité 0. Le stock ne baisse qu'une fois.
- Une sortie de l'appli est comptée à l'heure exacte de l'administration (celle d'avant l'inventaire est déjà dans le comptage).
- **Alerte sous le stock minimum** : au franchissement, `alerteApi_` orange (`id` `pharma_seuil_v6_<Id>`, une seule tant qu'elle est ouverte ; fermée quand
  le stock remonte) pour le réglage **`sante.v6.alerte_stock_pour`** (défaut `Xavier` ; prénoms, `valideurs`, `responsables`, `tous`). « Ma journée » ne montre pas
  deux fois la même alerte. Sans liste v6, ou si `sante.v6.ouvert_pour` = `non` (retour arrière), les valideurs reçoivent les alertes comme en v0.5.
- Retour : `{ok, decompte, quantite, unite, stock, sous_seuil, alerte}` (ou `deja`, `deja_horizon`, `a_verifier`, `raison`).

**Aucun prix.** Les coûts ne se calculent et ne s'affichent que dans l'onglet « Coûts » (Kevin seul, Partie Kevin, inchangé). Rien d'autre de la pharmacie
(écrans, alertes, onglets de la base, messages) ne contient un prix ; la base refuse les mots de prix. `pharmacie.consommation` ne rend que des quantités.

## Tests
- `node tests/sante_gs_test.js` : doses et unités, décompte, inventaire, stock, seuil, commande, alertes, droits, consommation sans prix.
- `node tests/pharmacie_test.js` : contrat, coûts (calcul, pas de coût inventé), jamais gardés, démo, alertes, écrans v6 (au besoin, retirés, aucun prix hors Coûts).
- `node tests/pharmacie6_gs_test.js` : unités et « cc », liste v6 (rejouable, adoption, écarts), « au besoin », retirés, sortie de soin rejouée, pas de double
  décompte avec Horizon, « à vérifier », alerte et destinataires, aucun prix. Avec `ARVORIK_V6_DIR=<dossier du paquet de travail>` : les mêmes contrôles sur les
  vrais 48 gardés et 53 retirés (sautés sinon).
- `python3 tests/sante_v05_playwright.py` (partie 6) : stock, inventaire en photos (nom et contenu lus, 3 flacons dont 1 à ½ = 2,5,
  appli rechargée = inventaire repris, médicament nouveau ajouté, « Plus rien », compté sans photo), commande, produits, signaler, coûts de Kevin.
- Page d'essai : `tests/sante.html?mod=pharmacie&role=salarie&prenom=Xavier` (ou `&role=kevin`).

## Reste à faire
- Remplir la liste des produits (Xavier ou Kevin) avec les **noms exacts de l'export Horizon**, puis faire le **premier inventaire**
  (en photos, v0.5.6e : les médicaments pas encore dans la liste y sont ajoutés) : le décompte commence là.
- Action `pharmacie_prix` : faite dans la Partie Kevin (v0.5). Reste l'onglet `Prix_pharmacie` à remplir (prix des factures de la clinique, par Claude Arvorik).
- Catégorie d'images `pharmacie_armoire` (exemple de photo bien prise) : à prendre à la ferme.
