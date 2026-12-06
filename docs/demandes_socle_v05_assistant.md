# Demandes de l'agent ASSISTANT au socle v0.5 (et à la Santé)

L'assistant marche déjà sans ces points (il se replie), mais il les attend pour être complet.

## Socle (index.html, app.js, config.js, sw.js)
1. **`config.js › modules`** : ajouter `"assistant+css"` (pas de tuile : `tuile()` renvoie `null` ; page « Assistant » dans Plus pour l'ordinateur).
   `sw.js` garde alors `modules/assistant.js` et `.css` hors réseau (règle actuelle : modules de config.js).
2. **Bouton micro** (barre rouge, à droite) : dans le gestionnaire du clic, **directement** (geste de l'utilisateur, sinon le navigateur
   refuse le micro) :
   ```js
   if (A.assistant && A.assistant.ouvrir) A.assistant.ouvrir(ctxPour('assistant'));
   else bandeau("L'assistant n'est pas encore installé.", 'i');
   ```
   Le cacher pour les nutritionnistes, et si Kevin a décoché le module `assistant` pour la personne (`voit('assistant')`).
   L'assistant pose son panneau `.as-voile` (z-index 60) par-dessus l'écran et rend le focus au micro en fermant.
3. **Module Consignes** : action `consignes.creer {a, texte, jour, source}` avec `_ecriture` (file hors réseau, anti-doublon) ;
   `a` = prénom de l'onglet Personnes | `tous` | `chauffeur` | `salarie` ; `jour` = `AAAA-MM-JJ` ; refuser un prénom inconnu par une phrase courte.
   Côté téléphone, déclarer `ARVORIK.modules.consignes` : l'assistant n'appelle `consignes.creer` que si ce module est chargé, sinon il envoie un message.
4. **Ma journée** (facultatif) : une fonction serveur `journee_tachesPour_(u, jour)` → `[{prenom, texte, fait, reportee}]` (sans prix),
   pour que « je fais quoi aujourd'hui ? » donne aussi les tâches, pas seulement les rôles du planning. `Assistant.gs` l'appelle si elle existe.
5. Rien à changer à l'API : `assistant.*` passe par `mod_assistant_<action>_` ; rôles par défaut `mod_assistant_roles_()` = salarié, chauffeur, Kevin.
   Déployer `apps-script/Assistant.gs` avec les autres fichiers .gs (après Api.gs, Melangeuse.gs, Stocks.gs, Sante.gs : il lit leurs fonctions si elles existent).

## Santé v0.5 (à transmettre à l'agent Santé)
6. **Vaches soignées à revoir** : une fonction serveur `sante_aRevoir_(u)` → `[{animal, type: 'vache' | 'veau', motif, niveau: 'rouge' | 'orange' | 'jaune', quand, fiche}]`
   (contrôles du jour fixés par chaque fiche, « Pire » au dernier contrôle en rouge), en respectant l'exclusion santé et les droits.
   Ou une action `sante.a_revoir` → `{liste: [...]}` (même forme). Sans elle, l'assistant donne les animaux signalés le jour même.
