# Demandes de l'agent VEAUX au socle (v0.5)

Le module marche sans ces changements ; ils servent à « Ma journée » et au confort.

1. **« Ma journée »** : appeler `ARVORIK.modules.veaux.alertes(ctx)` (async, ne rejette jamais) pour les personnes qui voient le module.
   Format : `[{id, module: 'veaux', niveau: 'urgent'|'retard'|'a_faire'|'en_cours', couleur: 'rouge'|'orange'|'jaune'|'bleu', titre, texte, lien, animaux}]`,
   déjà triées (rouge d'abord). `id` stable pour la journée (pour « reportée d'hier » / « déjà signalé »). Rouge = message possible ; orange = liste seulement.
   Si le socle choisit un autre format commun (ex. `niveau` urgent / attention / info comme Stocks), me le dire : je l'ajoute.
2. **Liens** `veaux?veau=99143` (alertes, messages « pire » à Xavier) : `ctx.params.veau` ouvre directement la fiche du veau (déjà géré par le module).
3. **Réglages longs** : `veaux.plan_lacte` et `veaux.consignes_excel` sont des JSON écrits par les actions du module (`reglageEcrireApi_`, 45 000 car.).
   Administration › Réglages les liste aussi ; `socle.reglage_ecrire` coupe à 1 000 caractères : une modification à la main là casserait le JSON.
   Demande : ne pas couper (ou afficher en lecture seule) les clés `veaux.plan_lacte` et `veaux.consignes_excel`.
4. **Xavier « décide et valide »** : le module le reconnaît par le réglage `veaux.responsables` (défaut « Xavier »). Si le socle ajoute un rôle
   (ex. `responsable`), le transmettre dans `ctx.utilisateur.role` : le module l'acceptera (à ajouter dans `responsables(ctx)` et `veauxResponsable_`).
5. **Santé** (à transmettre à l'agent SANTÉ) : le module Veaux ouvre `ctx.aller('sante', {numero, nouveau: 1})`. Utile : accepter aussi
   `{categorie: 'veau'}` pour cocher « veau » tout de suite, et un bouton « Retour au veau » (`ctx.aller('veaux', {veau: numero})`).
   Le module Veaux lit les fiches validées par `sante.base` (population contenant « veau ») et `sante.choix`, et utilise `ARVORIK.modules.sante._moteur`
   (`preparer`, `produitsEtape`) s'il existe : garder ces noms en v0.5, ou me prévenir.
6. **Parcours démo** (`tests/parcours_demo.py`) : les onglets internes du module ont `data-onglet` (déjà dans `ONGLETS_INTERNES`). Personne de démo
   avec le module Veaux : Kevin, Xavier, Kerian, Elise… (pas Matteo, chauffeur). Test dédié : `python3 tests/veaux_playwright.py`.
