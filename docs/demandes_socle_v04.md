# Demandes au socle – v0.4 (modules Refus et Mélangeuse)

> **Appliqué dans la branche v04-integration (06/12/2026)** : voir `docs/socle.md` § 0 et `apps-script/Api.gs`.

Le module alimentation ne modifie pas `app.js`, `index.html`, `sw.js`, `config.js` ni `apps-script/Api.gs`. Voici ce qu'il demande au socle.

## 1. Messages « au chauffeur » = chauffeur du planning (R7)

Aujourd'hui, `messages.envoyer` avec `a: 'chauffeur'` part au réglage `messages.chauffeur_du_jour`, sinon à tous les chauffeurs.

Demande (Api.gs, envoi d'un message) : si la fonction `mel_chauffeurDuJour_` existe, l'utiliser avant le réglage :

```js
if (a === "chauffeur") {
  var cd = (typeof mel_chauffeurDuJour_ === "function" ? mel_chauffeurDuJour_() : "") || reglageApi_("messages.chauffeur_du_jour", "");
  if (cd) a = cd;
}
```

En attendant : le module Refus envoie directement au prénom du chauffeur du jour, et `mel_planningSynchro()` (déclencheur du matin) recopie ce prénom dans `messages.chauffeur_du_jour`.

## 2. Rôles du jour pour les autres modules

`mel_chauffeurInfo_()` renvoie `{prenom, source, roles: {melangeuse, refus, vaches}, rolesSource}`. Si d'autres écrans en ont besoin (accueil « Ce matin, c'est toi qui fais les refus »), le socle peut l'exposer dans `socle.demarrer` (ex. `rolesDuJour`). Facultatif.

## 3. Réglages à poser dans la base (Administration › Réglages)

Ce ne sont pas des changements de code. Valeurs de départ des temps de référence (R3), tirées de l'ancienne feuille mélangeuse (fichier de travail hors dépôt `logiciel/hors_depot/temps_melangeuse_medianes.csv`) :

- `melangeuse.ref_chargement_vl_min`, `melangeuse.ref_melange_vl_min`
- `melangeuse.ref_chargement_premix_min`, `melangeuse.ref_melange_premix_min`
- `melangeuse.ref_chargement_plemy_min`, `melangeuse.ref_melange_plemy_min`

Les valeurs décimales (« 4,5 ») sont acceptées par `reglageApi_`.

## 4. Propriété de script et autorisation

- Propriété `PLANNING_URL` : adresse de l'appli planning de Kevin (ou de son `roles.json`). Jamais dans le dépôt.
- Le projet Apps Script de la base demandera l'autorisation « se connecter à un service externe » (UrlFetchApp) au premier appel. Si le manifeste `appsscript.json` de la base liste ses `oauthScopes`, y ajouter `https://www.googleapis.com/auth/script.external_request`.
- Déclencheur horaire (facultatif) : `mel_planningSynchro`, chaque jour vers 5 h.

## 5. Ordre des fichiers .gs

`Refus.gs` appelle `mel_tempsReference_`, `mel_chauffeurInfo_` et `mel_rationJourParLot_` seulement si elles existent (`typeof … === "function"`). L'ordre des fichiers n'a pas d'importance.
