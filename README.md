# Arvorik – appli de la ferme (v0.4)

Appli à installer sur le téléphone (PWA) pour la SCEA Ferme d'Arvorik : refus, mélangeuse, stocks, santé, veaux,
reproduction, carnet GNR, et la Partie Kevin (lue à la demande, jamais gardée).

- **Données** : aucune dans ce dépôt (dépôt public). L'appli lit et écrit la base Google Sheets par une API Apps Script
  (`apps-script/`). Connexion : adresse mail → code à 6 chiffres reçu par mail → téléphone reconnu (v0.4). Aucun prix, aucun mot de passe, aucune clé, aucun identifiant
  de fichier dans le code : les identifiants sont des propriétés de script. La base santé, les images de comparaison et les
  photos des salariés restent dans Drive et passent par l'API.
- **Mode démo** : `?demo=Kevin`, `?demo=Matteo`, `?demo=Xavier`, `?demo=Vitalac` (ou `config.js` sans adresse d'API).
  Rien n'est enregistré ; les chiffres et les numéros d'animaux de la démo sont inventés.
- **Contrat des modules** : `docs/socle.md` ; chaque module a sa page `docs/<module>.md`.
- **Tests** : `node tests/*.js` (dont `auth_journal_gs_test.js` : connexion par code mail, historique), `python3 tests/test_socle.py`, `python3 tests/parcours_demo.py` (parcours complet, 390 × 844).
- **Installer** : iPhone, Safari › Partager › « Sur l'écran d'accueil » ; Android, Chrome › ⋮ › « Installer l'application ».

Journal des versions
- v0.4.0 (décembre 2026) : connexion par code mail (jeton d'appareil révocable, ancien lien en secours) ; historique complet
  (une ligne par action, consultations comprises, archivage par mois) ; refus en heures de ration, mélangeuse R3-R14 ;
  santé : choix de la ferme lus dans la base santé ; GNR : personne connectée enregistrée toute seule ; stocks, repro, Partie Kevin v0.4.
- v0.3.0 (décembre 2026) : socle à modules (rôles, droits cochés par Kevin, réglages, messages, file hors réseau,
  photo presque obligatoire avec galerie de comparaison et lecture des chiffres) ; modules Refus, Mélangeuse, Stocks, Santé,
  Veaux, Repro, GNR, Partie Kevin / Nutritionniste.
- v0.2 : 5 boutons (Accueil, Alimentation, Veaux, Santé, Plus).
- v0.1 (03/12/2026) : écrans Accueil, Pesée, 6 h, Validation ; file d'attente hors réseau.
