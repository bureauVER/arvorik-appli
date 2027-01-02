/* Réglages de l'appli Arvorik (v0.5). Ce fichier est lu par la page ET par le service worker (sw.js).
   - apiUrl : adresse /exec de l'API (Apps Script de la base de la ferme). Vide = mode démo.
     L'adresse seule ne donne accès à rien : il faut un lien personnel (?cle=...).
     Pour essayer sans rien enregistrer : ajouter ?demo=1 à l'adresse (ou ?demo=Matteo, ?demo=Kevin, ?demo=Vitalac).
   - version : à augmenter à CHAQUE mise en ligne (le service worker change alors de cache et le téléphone se met à jour).
     Mettre le même numéro dans sw.js (VERSION). Règle de Kevin (07/12/2026) : toujours le NUMÉRO SUIVANT, sans lettre
     (0.5.7, puis 0.5.8, 0.5.9, 0.5.10…) ; le même numéro dans la description du déploiement Apps Script s'il change.
   - modules : liste des modules, dans l'ordre des tuiles de l'accueil. Le socle charge modules/<nom>.js.
     v0.5 : journee (accueil « Ma journée »), consignes, equipe (Xavier et Kevin), assistant (bouton micro, pas de tuile).
     v0.6.0 (santé v6) : sante6 (écrans du diagnostic v6, chargé après sante), troupeau (« Santé du troupeau »),
     sante_direction (« Santé · à régler », Kevin et Xavier). Le noyau commun sante6/*.js est chargé par index.html.
     Écrire « nom+css » pour charger aussi modules/<nom>.css.
   - tesseract : bibliothèque de lecture des chiffres sur photo, chargée seulement quand on en a besoin.
   Aucun prix, aucun mot de passe, aucune clé ici : ce fichier est public. */
self.ARVORIK_CONFIG = {
  apiUrl: "https://script.google.com/macros/s/AKfycbwcGqu-NXALIEXoYdJeH5pTJIUE61h7eWxQOiZTm03KcSsUcgS7yisf5xCc_CCcnt9Rcw/exec",
  version: "0.7.3",
  modules: ["journee+css", "kpi+css", "consignes+css", "equipe+css", "assistant+css", "refus+css", "melangeuse+css", "alertes+css", "auge+css", "auge_jete+css", "auge_lundi+css", "refus_envoi", "refus_page+css", "prepa+css", "commande+css", "partager", "recalcul+css", "reglages_chargement+css", "ration+css", "preparer+css", "preparer_lots+css", "historique+css", "bilan+css", "semaine+css", "sante+css", "sante_reponse+css", "sante6+css", "sante_appel+css", "sante_vocal+css", "troupeau+css", "sante_direction+css", "prelevements+css", "sante_alertes+css", "sante_cas+css", "pharmacie+css", "veaux+css", "stocks+css", "repro+css", "gnr+css", "rapports+css", "kevin+css"],
  tesseract: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
  /* kevinApiUrl : adresse /exec de l'API « Partie Kevin » (compte arvorik.bzh, voir docs/deploiement_partie_kevin.md).
     Vide = démo (chiffres inventés « exemple »). L'adresse seule ne donne rien : il faut un jeton personnel. */
  kevinApiUrl: ""
};
