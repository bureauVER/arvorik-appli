# Module Stocks (v0.5)

## Camion déjà compté ou pas ? (26/12/2026, N1, N2, E3)
- L'appli ne devine pas. Camion noté après le dernier comptage (bon photographié après, date du bon laissée à aujourd'hui, ou fichier du soir daté après) : elle demande « Ce camion était-il déjà dans le silo quand tu as compté ? », sur le bon ou sur la carte du silo.
  Sans réponse : la carte montre les deux stocks ; jours restants et alerte « commander » se calculent sur le plus bas (`stockBas`). Pas de question si la personne a changé elle-même la date du bon, ou si le stock sans ce camion serait impossible.
- Un camion présent sur un bon ET dans le fichier n'entre qu'une fois, à la date la plus ancienne : même numéro de bon (60 jours), même poids à 3 jours près, ou même poids et fichier daté jusqu'à 31 jours après (facture).
- Réponses : onglet `Stocks_camions` (nouveau, on ajoute, la dernière compte), action `stocks.camion {id, cle, reponse: oui | non, comptage}` ; ou `dejaCompte {reponse, comptage}` dans `stocks.bon`.
- Réglage « Date écrite dans le fichier des livraisons » (`fichier_date`) : `inconnue` (défaut : on demande) ou `camion` (Kevin a vérifié : un camion daté un autre jour que le comptage n'est plus demandé).
- Tests : `inv3_camions_gs_test.js`, `inv3_camions_playwright.py`.
## « Dis ou écris » (V2, 26/12/2026) – jamais essayé avec le vrai Claude
- En haut de l'inventaire, une grande case (dictée du clavier, ou tapé). « Voir ce que j'ai compris » envoie `lecture.texte {quoi: "aliments", texte}` (`Lecture.gs`) : une lecture, sans `_ecriture`, jamais dans la file.
- La réponse devient une liste : **vert** = cochée ; **orange** = à confirmer d'un toucher (repris, à peu près, deux silos du même numéro, unité pas dite, déjà compté, loin du dernier inventaire) ; **rouge** = pas compris, rien de proposé.
  « Loin du dernier inventaire » se calcule sur le téléphone (`stocksEcartInventaire_`) ; le chiffre attendu n'est pas montré. Une unité qui ne va pas avec l'aliment choisi efface le nombre.
- **Vert seulement si le serveur a compris tous les mots de la ligne.** Un mot inconnu à côté (« je crois », « pas loin de ») = orange. Un mot de mouvement, de pesée ou de ration n'importe où dans le texte (« reçu », « mangé », « camion », « balance ») = tout est orange.
  « mes langeuses », « mélange heureuse », « la DL » = refusé comme la mélangeuse. « quatre mille cinq » = deux boutons, 4 005 et 4 500. Mots à compléter : `LECTURE_NEUTRES`, `LECTURE_PAS_STOCK` (`Lecture.gs`).
- « Enregistrer N lignes » remplit la liste à la main et passe par le même chemin (`stocks.inventaire`, une ligne par envoi) : `source` = `dit` (`tapé` si le nombre a été corrigé), `mots` = les mots entendus.
- Rien ne se perd : texte et liste relue sont dans le brouillon du téléphone (`dit`). Pas de réseau, ou pas de réponse en 15 s : le texte reste, on coche à la main ; une réponse en retard est ignorée. Dicté un autre jour : redevient un texte à vérifier.
  « J'ai fini » dit ce qui est dicté et pas enregistré.
- Réglages : `lecture.active` (non = écran de la V1), `lecture.plafond_dollars` (20), `lecture.modele`, `lecture.mots`. Coût : « Cette appli », carte « Assistant (Claude) » (Kevin et Xavier) ; le total du mois contient déjà les dictées.
- Tests : `lecture_gs_test.js`, `inv2_dicter_playwright.py` (faux Claude).

## Inventaire à la main (V1 « Rien de faux », 25/12/2026)
- L'onglet **« Inventaire »** remplace « Relevé du mercredi » (les anciens liens `releve` y mènent). Tous les aliments en une liste ; une ligne cochée part tout de suite par la
  file du téléphone (« En attente », « Parti », « À corriger ») ; « J'ai fini » clôt (une ligne au journal). Photo facultative, envoyée à part par `photos.enregistrer`.
- Unités : kg, t, % plein, m, sacs, big bags, bottes. **ZeoBooster en sacs.** Ajoutés : paille broyée (A134), foin broyé (A133), foin de RGI (A129), Vitacarte Taries (A117).
  Poids d'un sac, d'un big bag ou d'une botte pas connu (Réglages) : le nombre est gardé, sans kilos. Silo sans hauteur, largeur ou densité : les mètres sont gardés.
- **Gros écart** : plus de 20 % **et** au moins 1 unité entière (1 sac, 1 big bag, 1 botte, 1 m ; en kg, t et % : 1 kg). D'abord « Recompte. », sans montrer le chiffre attendu. Confirmé : message dans l'appli
  au valideur (`sante.valideurs`, Xavier), au nom de la personne, jamais de mail ; il faut `Sante.gs`. Rien au premier inventaire. Même règle que la pharmacie.
- Action `stocks.inventaire` : `{inventaire, lignes: [{id, valeur, unite, hauteur, entame, recompte, source, mots, photo}], fini, comptes, pas_comptes}` → l'état + `ecarts`, `prevenus`, `sans_poids`, `inventaire`.
  Une ligne fausse = tout l'envoi refusé. `stocks.releve` et `stocks.couloir` restent pour les anciens téléphones.
- Colonnes en plus, à droite : `Stocks_releves` (`entame, source, mots, inventaire`), `Stocks_releves_couloirs` (`source, mots, inventaire`). La date est celle du geste.
- **Un comptage vaut pour son HEURE** (2e passe, 26/12/2026). Le même jour, seul ce qui est entré ou sorti APRÈS cette heure change le stock.
  - Heure d'une mélangeuse : celle de la pesée de l'aliment, sinon la fin du chargement (onglet `Chargements`, lu seulement), ou l'heure de l'ancienne feuille. Heure d'un camion : celle du bon photographié le jour même.
  - Mélangeuse ou camion d'aujourd'hui déjà noté SANS heure : l'écran demande « La mélangeuse d'aujourd'hui est déjà partie ? » / « Le camion d'aujourd'hui est déjà vidé ? », Oui ou Non, une fois par jour,
    seulement pour les aliments concernés. Sinon aucune question. « Oui » : déjà dans le nombre compté. « Non » : compté le lendemain. Pas de réponse (ancien téléphone) : ce qui était déjà noté est dans le nombre compté.
  - Noté APRÈS le comptage et sans heure : pris comme arrivé après, et l'écran le dit pour un camion (« À recompter »). Camion qui ne rentrerait pas dans le silo : pris comme déjà vidé.
  - Bon photographié APRÈS le comptage du même jour : la livraison est ajoutée, et l'écran dit « À recompter » (l'heure est celle de la photo, le camion était peut-être déjà vidé). L'avis s'affiche aussi quand le camion est vraiment venu après.
  - `Chargements` : la colonne des dates, puis seulement les lignes des derniers jours comptés de chaque aliment et d'aujourd'hui (avec le lendemain), colonnes utiles. Un vieux comptage garde donc l'heure de sa mélangeuse.
  - Une mélangeuse garde la date de son début : un aliment pesé après minuit compte après tout comptage de la veille.
  - Gros écart seulement si c'est loin dans tous les cas possibles (heures pas sûres, mélangeuse commencée et pas finie).
  - La réponse est gardée au bout de la colonne `mots` : `[jour mélangeuse=oui camion=non sorti=500 livré=5000 envoi=…]`. Aucune colonne de plus. Champ de l'envoi : `lignes[].avant {melangeuse, camion}` (oui / non).
- **Inventaire oublié** : rien touché depuis plus de 3 jours = on repart à neuf, l'écran dit ce qui était tapé et pas enregistré. Un nombre coché un autre jour se recompte (« Recompté aujourd'hui »).
- **Même envoi reçu deux fois** (`envoi=` dans `mots`) : une seule ligne, même après l'oubli du serveur (6 h).
- Corrigé : photos de jauge, front et bon vraiment rangées dans Drive ; `chiffre_lu` = un nombre ou rien. Tests : `inv1_aliments_*`, `inv1_ensemble_playwright.py`.

## Nouveau en v0.5 (demande de Kevin du 06/12, 19 h 30)
- **Jours restants à la ration validée × effectif Horizon.** Consommation prévue par jour (par code ferme) = ration VALIDÉE par Kevin
  (`mel_rationValidee_`, Melangeuse.gs : dernière ligne « Validée » de Plans validés ; sinon la ration de la feuille) × effectif Horizon ÷ animaux de la ration, lot par lot.
  - Effectif : dernier export Horizon « AAAA-MM-JJ – Effectifs par catégorie et troupeau, jour par jour (Horizon) – vN » du dossier `08_Reproduction_renouvellement`
    (Google Sheet ou CSV, colonnes `Date`, `Bréhand – Vache en lait`, `Bréhand – Tarie`…), dernier jour ≤ aujourd'hui ; à défaut le dernier « Inventaire » Horizon
    (colonne `Etat de production` : En lactation / Tarissement / Génisses, Bréhand seulement). Lecture seule. Propriété facultative `STOCKS_DOSSIER_EFFECTIFS`.
  - Réglage `effectifs_lots` (Réglages › « Lots et effectifs Horizon ») : colonnes Horizon de chaque lot. Proposé (**à confirmer par Kevin**) : VL → Bréhand – Vache en lait ;
    prépa + Maguelo taries → Bréhand – Tarie (partagé au prorata de la ration) ; génisses hangar + Plémy → Bréhand – Génisse + Plémy – Génisse.
    Écart de plus de 25 % entre ration et Horizon : ligne orange « à vérifier ».
  - Réglage `conso_source` : `ration` (défaut) ou `reel` (moyenne des pesées). Sans ration ni export : moyenne réelle des 7 derniers jours. L'écran montre les deux.
- **Stock d'une cellule** = dernier relevé (photo de la jauge par un salarié, valeur lue saisie, chaque mercredi) + livraisons (fichier de Claude Arvorik, bon ou facture)
  − consommation RÉELLE (pesées de la mélangeuse, `Consommations_jour`). Un **bon photographié** dont la livraison n'est pas encore dans le fichier du soir
  compte en attendant (« dont X kg d'un bon ») ; dès que le fichier l'a, c'est le fichier qui compte (pas deux fois).
- **Alerte de commande** : **orange quand il reste délai + 3 jours** de stock, **rouge quand il reste le délai** (Le Gouessant 2 j, Vitalac 4 j, réglables ; délai d'un silo prioritaire).
  `commanderAvant` = date de rupture − délai ; `alerteDes` = commanderAvant − 3 j. Délai inconnu : orange 3 j avant la rupture, rouge à la rupture.
  **Message à Kevin seulement au rouge** (orange = liste). `preavis_jours` n'est plus utilisé.
- **`ARVORIK.modules.stocks.alertes(ctx)`** pour « Ma journée » : Promise `[{id, module:'stocks', niveau:'rouge'|'orange'|'jaune', titre, texte, lien}]`, triées.
  Kevin : commandes, relevés à vérifier, report, analyses ; tout le monde : « Relevé des stocks » (jaune) le mercredi ; Kevin : relevé pas fini (orange) les autres jours. Jamais de prix.

## Nouveau en v0.4 (réponses de Kevin du 06/12)
- **S1** « silo VL 9 500 kg » = **silo 8 (Dual Soy)** : capacité 9 500 kg (jauge en % plein, saisie en % possible).
- **S2** délais de livraison **par fournisseur** : Le Gouessant 2 j (confirmé par Kevin le 06/12 à 14 h : « le buisson » = Le Gouessant), Vitalac 4 j (Vitalac dit 3 à 4 j : 4 pour l'alerte). Réglables (Réglages › « Délais de livraison par fournisseur »). Chaque silo a un fournisseur (référentiel v2, à confirmer par Kevin) ; un délai saisi sur un silo passe avant. Kaolin : fournisseur inconnu → délai inconnu.
- **S3** silos couloirs **n°2 (herbe) et n°3 Plémy** : Kevin saisit lui-même dimensions et date d'ouverture. Carte « À saisir par toi » en haut des Réglages, **cases vides** (rien de prérempli) ; tant qu'elles sont vides, le calcul de ces silos attend.
- **S4** **stock de report = ce qui restera à la prochaine récolte** (plus de « mois de stock »). Pour chaque fourrage : stock restant − consommation par jour × jours jusqu'à la prochaine récolte. Date de récolte réglable par fourrage (proposé : maïs 25/09, herbe 01/05, chaque année). Alerte si le report passe sous le seuil (`report_min_t_ms`, 0 = il en manque) : « il manquera environ 94 t MS avant la récolte du 01/05/2027 (vide vers le 04/01) ».
- Réglages enregistrés : une case vide d'un silo connu reprend la valeur par défaut (`stocksFusionner_`).

Quantités seulement : aucun prix, aucun montant, ni dans le code, ni dans la base, ni sur le téléphone.

## Ce que fait le module

- **Stock calculé** de chaque silo d'aliment :
  dernier relevé + livraisons depuis le relevé − consommations de la mélangeuse depuis le relevé.
  - Livraisons : fichier le plus récent « Livraisons d'aliments (quantités) » déposé chaque soir par Claude Arvorik dans le dossier 04 (lecture seule).
  - Consommations : onglet `Consommations_jour` de la base (écrit par le module mélangeuse).
  - Le jour du relevé, seul ce qui suit l'heure du relevé compte (voir « Un comptage vaut pour son HEURE », plus haut).
  - Sans relevé, pas de stock calculé : l'écran le dit (« Pas encore de relevé »).
- **Jours restants** = stock ÷ consommation moyenne des 7 derniers jours connus.
- **« Commander avant le… »** = date de rupture − délai de livraison du silo − 3 jours de marge.
  - Orange « à commander » quand cette date arrive dans 2 jours ou moins.
  - Rouge « à commander tout de suite » quand elle est passée.
  - Stock bas = alerte seulement : rien n'est commandé.
  - Message à Kevin une seule fois par alerte (onglet `Stocks_alertes`), quel que soit le téléphone qui la voit.
  - Les salariés ne voient pas les alertes de commande, seulement le relevé à faire.
- **Relevé du mercredi** (onglet « Relevé du mercredi », ouvert tout seul le mercredi).
  - Photo presque obligatoire de la jauge ou du silo : `ctx.photoEtape`, galerie `stocks_jauges`, lecture du chiffre.
  - Saisie en kg, en tonnes, en % plein (silos à capacité connue) ou en sacs (si Kevin donne le poids du sac dans Réglages).
  - Écart affiché tout de suite entre le relevé et le calcul. Au-delà de 10 % : alerte « à vérifier » pour Kevin.
- **Silos couloirs**, en t de MS, deux calculs :
  1. mesuré le mercredi : longueur restante × largeur × hauteur du front × densité ;
  2. récolté − distribué : tonnage pesé, ou à défaut capacité de conception (rien n'a été pesé en 2026), moins le distribué depuis l'ouverture.
  - Un silo fermé compte pour sa récolte estimée.
  - Alerte au-delà de 20 % d'écart entre les deux.
  - Photo presque obligatoire du front (galerie `stocks_front_silo`).
- **Stock de report** (S4) : ce qui restera de chaque fourrage (maïs, herbe) le jour de sa prochaine récolte, au rythme actuel. Alerte s'il en manque.
- **Rappel d'analyse** : quand 60 t de MS sont distribuées depuis la dernière analyse d'un silo couloir.
- **Bons de livraison** : le salarié qui trouve un bon le prend en photo.
  - Il choisit l'aliment, confirme la quantité lue et la date.
  - L'appli compare à la livraison connue du même aliment, à 3 jours près : conforme (±2 %), écart, ou « pas encore connue ».
  - Une livraison pas encore connue est recomparée à chaque ouverture, quand le fichier du soir l'a.
  - En cas d'écart, message à Kevin.
- **Réglages** (onglet visible par Kevin seulement) : capacités, délais de livraison, codes ferme de chaque silo, dimensions, densités, dates d'ouverture et récoltes des silos couloirs, seuils d'alerte.
- **Tuile d'accueil** :
  - le mercredi : « Relevé des stocks : N silos à relever » ;
  - sinon, pour Kevin : la première alerte ;
  - sinon : « Rien à commander ».

## Fichiers

- `modules/stocks.js` : écran, tuile, mode démo, et le moteur de calcul (bloc `MOTEUR-DEBUT … MOTEUR-FIN`).
- `modules/stocks.css` : classes `stk-…`.
- `apps-script/Stocks.gs` : actions `mod_stocks_etat_`, `mod_stocks_releve_`, `mod_stocks_couloir_`, `mod_stocks_bon_`, `mod_stocks_reglages_`, plus `stocksQuotidien()` pour un déclencheur du soir. Le moteur y est copié tel quel.
- `tests/stocks_test.js` (node) : v0.5 : règle orange / rouge au délai, prévision ration × effectif, bon compté une fois, `alertes(ctx)`, lecture de l'export des effectifs (CSV) et de l'inventaire ;
  - vérifie que le moteur est identique dans les deux fichiers ;
  - teste le scénario démo ;
  - fait tourner Stocks.gs sur une base simulée.
- `tests/stocks.html` : page de démo avec un socle simulé (`?role=kevin` pour la vue de Kevin).
- `tests/stocks_playwright.py [captures]` : test navigateur 390 × 844 (aucune erreur console, parcours complet, saisie S3, report S4, délais S2).

## Actions de l'API

| Action | Données | Qui |
|---|---|---|
| `stocks.etat` | — | tous les rôles du module |
| `stocks.releve` | `id, valeur, unite, kg, photo, raison, choixExemple, chiffreLu` | tous |
| `stocks.couloir` | `id, longueurRestante, hauteurFront, photo, raison, choixExemple` | tous |
| `stocks.bon` | `id` (ou `autre` + nom), `date, valeur, unite, kg, nBon, photo, raison, chiffreLu` | tous |
| `stocks.reglages` | `reglages` | Kevin |

Les écritures envoient `_ecriture: true` (file hors réseau du socle). Chaque action renvoie l'état complet.

La base refuse un relevé ou un bon sans photo **et** sans raison.

## Onglets de la base

| Onglet | Colonnes |
|---|---|
| `Consommations_jour` (lu) | lues par leur nom : `date`, `code_ferme`, et `kg_brut` (ou `kg_brut_distribue`, `kg_distribue`, `kg`, `quantite_kg`) ; `code_lot` et les autres colonnes ignorés |
| `Stocks_releves` | Horodatage, Date, Prénom, id_stock, code_ferme, valeur, unite, kg, photo_id, raison_sans_photo, choix_exemple, chiffre_lu |
| `Stocks_releves_couloirs` | Horodatage, Date, Prénom, id_silo, code_ferme, longueur_restante_m, hauteur_front_m, photo_id, raison_sans_photo, choix_exemple |
| `Bons_livraison_photos` | Horodatage, date_bon, Prénom, id_stock, code_ferme, aliment_autre, quantite_lue, unite, kg, n_bon, chiffre_lu, photo_id, raison_sans_photo, statut_a_l_envoi, livraison_connue_kg, ecart_pct |
| `Stocks_calcules` (pour Claude Arvorik) | date, code_ferme, id_stock, stock_calcule_kg, releve_kg, ecart_kg, jours_restants, commander_avant_le, date_maj |
| `Stocks_alertes` | date_heure, id, niveau, type, texte |

Notes sur ces onglets :
- **Stocks_calcules.**
  - Une ligne par stock au premier calcul du jour, puis une ligne à chaque relevé.
  - Tableau vivant : on n'efface jamais, la ligne la plus récente (`date_maj`) fait foi.
  - Pour les silos couloirs, les quantités sont en kg bruts (t MS ÷ MS).
- **Fichier des livraisons.**
  - Colonnes lues par leur nom : `date`, `code_ferme`, et `quantite_kg`, ou `quantite_t`, ou `Quantité livrée` + `Unité` (t ou kg).
  - Les big bags et les sacs ne sont pas convertis.
  - Toute colonne dont le nom parle de prix, montant, € HT, TTC, TVA ou coût est ignorée (jamais lue).
  - Les lignes livrées en Belgique sont écartées.
- **Photos.**
  - Rangées dans Drive, dans « Arvorik – Photos (privé) / Stocks / Relevés | Fronts des silos | Bons de livraison » du compte de la base.
  - Seul l'identifiant est noté. Jamais sur GitHub, jamais réaffichées aux salariés.

## Réglages : valeurs de départ (aucune valeur inventée)

Gardés sous la clé `stocks.reglages`, via `reglageApi_` du socle s'il existe, sinon dans la propriété du script `STOCKS_REGLAGES`. Une case vide veut dire « à saisir par Kevin dans Réglages ».

Paramètres des alertes :
- Marge sur la commande : **3 jours** (décision de Kevin).
- Silos couloirs : **20 %** (décision de Kevin).
- Stock de report : alerte si ce qui restera à la récolte passe sous **0 t MS** (réglable) ; récoltes proposées maïs 25/09, herbe 01/05 (réglables).
- Délais de livraison : Le Gouessant **2 j**, Vitalac **4 j** (décision de Kevin du 06/12).
- Analyse de fourrage : **60 t MS** (cahier des charges).
- Paramètres de calcul proposés, réglables : prévenir 2 jours avant la date limite, moyenne de consommation sur 7 jours, écart d'un relevé à vérifier au-delà de 10 %, écart d'un bon toléré à 2 %.

Silos d'aliment :
- Noms et codes : cahier des charges v2 et référentiel v2.
  - silo 8 vis 1 = Dual Soy (A027) ;
  - silo 9 vis 2 = ZeoBooster (A123) ;
  - « silo paille côté prépa » = mélange orge/maïs (A016) ;
  - « silo contre atelier » = minéral VTLC 1800 Frafat (A083) ;
  - silo génisses (A115) ;
  - kaolin (A135) ;
  - silos des robots (A056, P02, P28, P39) : relevé seulement.
- Capacités :
  - silo génisses 9 000 kg et silo minéral 3 000 kg (cahier des charges) ;
  - silo 8 (Dual Soy) = « silo VL » 9 500 kg (S1) ;
  - les autres capacités sont vides.
- **Délais de livraison** : par fournisseur (S2). Tant qu'un délai manque (kaolin), l'alerte prévient quand la date où le silo sera vide moins 3 jours approche. Elle dit « vide vers le … Délai de livraison inconnu : à saisir dans Réglages ».

Silos couloirs, d'après « 2026-12-05 – Silos couloirs – v1 » (Claude Arvorik). MS d'après « Historique MS ferme – v1 », le référentiel v2 et les remarques du Sheet :

| Silo | Code | Dimensions | Densité | Récolte estimée | MS | Dernière analyse | Ouverture |
|---|---|---|---|---|---|---|---|
| n°4 maïs 2026 (ouvert) | A130 | 44 × 9 m (murs 3 m, sommet 3,83 m) | 230 kg MS/m³ (hypothèse de conception) | 292 t MS (capacité de conception) | 39,6 % (20/11) | 20/11 | à saisir (avant le 27/10) |
| n°2 herbe 2026 (ouvert) | A127 | **Kevin (S3)** | **Kevin** | à saisir | 20 % (05/12) | 12/10 (Vitalac) | **Kevin** (avant le 12/10) |
| n°3 Plémy maïs 2025 (ouvert) | A132 | **Kevin (S3)** | **Kevin** | à saisir | 35,8 % (28/10) | 04/11 (Vitalac) | **Kevin** |
| n°3 maïs 2026 (fermé) | — | 43 × 15 m | 230 | 522 t MS | — | — | fermé |
| n°1 maïs 2026 (ensilage à confirmer) | — | 40 × 8,25 m | 230 | 237 t MS | — | — | fermé, **pas compté** dans le stock de report |

Notes :
- Le silo n°5 (méthaniseur), le silo « Bérenger » et les silos de Plessala ne sont pas suivis : ils relèvent d'une autre entité, ou c'est à confirmer.
- **Hauteur du front obligatoire au relevé** : la hauteur moyenne n'est pas connue.
- Sans date d'ouverture, le calcul « récolté − distribué » n'est pas fait. L'écran affiche « à saisir ».

Démo seulement : l'ouverture du silo n°4 (26/10) est supposée saisie, pour montrer les alertes. Cette valeur n'existe pas dans les réglages réels.

## Mise en service

1. Copier `apps-script/Stocks.gs` dans le script de la base, à côté d'Api.gs.
2. Dans les propriétés du script, ajouter `STOCKS_DOSSIER_LIVRAISONS` = identifiant du dossier 04 de Claude Arvorik. Il n'est pas écrit dans le code, qui est public.
   - Le dossier doit être partagé en lecture avec le compte propriétaire de la base.
   - Sans cette propriété, le script cherche un dossier nommé « 04_Bons_de_livraison ».
3. Ajouter un déclencheur horaire sur `stocksQuotidien`, chaque soir après le dépôt du fichier de Claude Arvorik (vers 22 h).
4. Faire un premier relevé de tous les silos : c'est le point de départ du calcul.

## Besoins du socle

- Router `stocks.<action>` vers `mod_stocks_<action>_(u, p)`.
  - Ne pas entourer ces appels d'un verrou global : Stocks.gs prend son propre verrou pour écrire.
  - Si le socle verrouille déjà, il faut un verrou réentrant.
- Rôle de Kevin : `kevin`. `admin` (v0.2) est aussi accepté.
- `ctx.api` en démo : appeler `demo['stocks.etat']` (les clés courtes `etat`, `releve`… existent aussi).
  - Hors réseau, renvoyer une valeur vide ou `{enAttente: true}` : le module affiche « Gardé sur le téléphone ».
- **Photos dans la file hors réseau** : une photo en base64 fait 200 à 400 ko. La file en localStorage (5 Mo) déborde vite : la garder en IndexedDB, ou envoyer la photo à part et passer son identifiant (le module accepte `photo` = identifiant Drive).
- `ctx.photoEtape` doit renvoyer `photo` au format de `ctx.photo` (`{base64, type}`) ou un identifiant Drive.
  - Catégories d'images de comparaison utilisées : `stocks_jauges`, `stocks_front_silo`, `bons_livraison`.
- Côté serveur, si le socle les fournit, Stocks.gs les utilise (sinon il fait sans) :
  - `reglageApi_(cle, defaut)` / `reglageEcrireApi_(cle, valeur)` ;
  - `enregistrerPhotoApi_(photo, sousDossier, nom)` ;
  - `envoyerMessageApi_(u, {a, texte, lien})`, pour les messages du déclencheur du soir ;
  - `ongletApi_` et `journalApi_` (déjà dans Api.gs).
- Le module `ctx.messages.envoyer` envoie le message à Kevin depuis le téléphone qui voit l'alerte en premier.
- `modules/index.js` : `stocks` y est déjà.

## Ce qui reste à faire

- **Historique des consommations** : `Consommations_jour` démarre avec la mélangeuse v0.3. Pour le calcul « récolté − distribué » des silos couloirs, il faut reprendre le distribué depuis l'ouverture des silos (Historique rations du Sheet mélangeuse, en lecture). Sinon le calcul 2 sera trop haut au début.
- **Consommation des robots** (concentré VL au robot) : à lire dans Horizon pour calculer le stock des silos des robots.
- Poudre de lait, médicaments, produits de traite, aliments à plat : à ajouter comme « silos » dès qu'on a leur consommation (réglage par Kevin).
- Brouillon de commande : pas dans ce module (Claude Arvorik fait les brouillons, rien n'est envoyé sans Kevin).
- Le fichier des livraisons doit avoir la colonne `code_ferme`. Claude Arvorik l'a promise dès le référentiel v2.
