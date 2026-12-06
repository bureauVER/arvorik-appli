# Demandes au socle – branche v04-sante (06/12/2026)

> **Appliqué dans la branche v04-integration (06/12/2026)** : voir `docs/socle.md` § 0 et `apps-script/Api.gs`.

Rien n'est bloquant : le module marche avec le socle v0.3 tel qu'il est. Ce sont des améliorations ou des gestes de déploiement.

1. **Déploiement Apps Script** : recopier `apps-script/Sante.gs`, `Veaux.gs` et `Images.gs` de cette branche dans
   `logiciel/deploiement/gs/` (05_Sante.gs, 06_Veaux.gs, 09_Images.gs). Nouvelles fonctions : `santeExclu_`,
   `mod_veaux_lait_`, `veauxLaitImporter`, `veauxLaitInstallerDeclencheur`, `imagesBovinMaladeAutorise_`.
2. **Déclencheur** : `veauxLaitInstallerDeclencheur()` utilise `ScriptApp` (autorisation « gérer les déclencheurs »). Si le
   projet a un `appsscript.json` avec `oauthScopes` explicites, ajouter `https://www.googleapis.com/auth/script.scriptapp`.
3. **Réglages initiaux** (onglet Reglages de la base) : `images.bovin_malade_autorise = oui` (accord écrit reçu, I1).
   Liste complète : `logiciel/deploiement/2_proprietes_de_script.md` › « Réglages initiaux ».
4. **Administration › Réglages** : le module santé déclare ses clés (`module.reglages`) avec `defaut: ''` car la vraie valeur
   par défaut vient de la base santé. Souhait : afficher « vide = base santé » au lieu de « par défaut : » vide
   (par ex. champ `defautTexte` dans la déclaration).
5. **`ctx.photoEtape`** : le module passe `obligatoire: 'presque'` explicitement pour les étapes « vache entière » (SA4) ;
   merci de ne pas le remplacer par `photos.mode` quand il est donné (c'est déjà le cas dans app.js v0.3, à garder).
6. **Droits** (SA3) : en plus du réglage `sante.acces.exclus` (lu par le module et par `sante.base`), décocher « Santé »
   pour Alexis dans Administration › Droits si sa fiche existe : la tuile disparaît aussi de son accueil.
7. **Service worker** : rien de nouveau (la base santé et `veaux.lait` passent par l'API, jamais en cache du SW).
