# Demandes au socle – agent ALIM (v0.5, 06/12/2026)

Tout marche aussi sans ces points (le module se replie), sauf mention.

1. **« Ma journée »** : appeler `ARVORIK.modules.<nom>.alertes(ctx)` quand un module la fournit (v0.5 : `stocks`).
   Contrat proposé : Promise `[{id, module, niveau: 'rouge'|'orange'|'jaune'|'vert'|'bleu', titre, texte, lien}]` (lien = `module` ou `module?onglet=…`), déjà triée.
   Règle de Kevin : rouge = message, orange = liste seulement. Le module Stocks n'envoie lui-même un message à Kevin qu'au rouge (une fois par alerte).
   Pas de notification hors des heures de travail : au socle (le module ne connaît pas les horaires).
2. **Module `ration`** : déclaré dans `modules/melangeuse.js` (comme `nutritionniste` dans `kevin.js`) ; rien à ajouter dans `config.js` (ses styles sont dans `melangeuse.css`).
   Rôle par défaut `kevin` ; Kevin coche « ration » pour un nutritionniste dans Administration › Droits (la base applique `mod_ration_roles_`).
   Le nutritionniste doit pouvoir ouvrir un module du groupe `alim` coché pour lui (à vérifier dans l'interface du nutritionniste).
3. **Pilotage Kevin** : la carte « Stocks et commandes à passer » appelle `ctx.api('stocks.etat')` depuis le module `kevin` (action complète avec point) et `ctx.aller('stocks')`.
4. **Déploiement** (Claude principal) : `apps-script/Stocks.gs` lit désormais le dossier `08_Reproduction_renouvellement` (propriété facultative `STOCKS_DOSSIER_EFFECTIFS`) ;
   `Melangeuse.gs` et `Stocks.gs` doivent être dans le même projet Apps Script (déjà le cas) pour `mel_rationValidee_` et `stocksEffectifsHorizon_`.
   Le fichier `roles_planning.json` doit être **visible par le compte qui exécute l'API de la base** (sinon `PLANNING_FICHIER` = son identifiant, après partage).
