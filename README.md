# Arvorik – appli de la ferme (v0.1)

Appli à installer sur le téléphone (PWA) pour la SCEA Ferme d'Arvorik :
pesée de la mélangeuse, question de 6 h à la traite, validation de la ration par Kevin.

- **Données** : aucune dans ce dépôt. L'appli lit et écrit la base Google Sheets par une API Apps Script
  (`apps-script/Api.gs`), avec un lien personnel par utilisateur. Aucun mot de passe ni clé dans le code.
- **Mode démo** : tant que `config.js` n'a pas d'adresse d'API, l'appli montre les chiffres du 03/12/2026
  et n'enregistre rien.
- **Installer** : iPhone, Safari › Partager › « Sur l'écran d'accueil » ; Android, Chrome › ⋮ › « Installer l'application ».

Journal des versions
- v0.1 (03/12/2026) : écrans Accueil, Pesée, 6 h, Validation ; file d'attente hors réseau ; API v0.1 (lecture du jour, pesée, temps, question de 6 h, validation).
