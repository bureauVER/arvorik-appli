# Demandes au socle (et aux autres agents) – branche v05-sante (06/12/2026, soir)

Le module santé et le nouveau module pharmacie marchent avec le socle v0.4 tel qu'il est (testé : `tests/parcours_demo.py`
sur cette branche, 0 erreur console). Ce qui suit les branche à « Ma journée » et au déploiement.

## Socle
1. **config.js** : ajouter `"pharmacie+css"` dans `modules` (juste après `"sante+css"`). sw.js : rien de particulier (fichiers de l'appli).
2. **« Ma journée »** : appeler `ARVORIK.modules.<nom>.alertes(ctx)` pour chaque module visible qui l'a (`sante`, `pharmacie`),
   avec le `ctx` du module (pour que `ctx.api('sante.alertes')` passe par la file et la démo), sans attendre (Promise, peut échouer :
   ignorer). Forme d'une alerte : `{id, module, niveau: 'rouge'|'orange'|'jaune'|'bleu'|'vert', titre, sous, lien, messageEnvoye?}`.
   - `lien` = `module?cle=valeur&cle2=valeur2` (ex. `sante?onglet=revoir&soin=S…`) : merci de passer **tous** les paramètres dans
     `ctx.params` (le module lit `onglet` et `soin`).
   - `messageEnvoye: true` : le module a déjà envoyé le message (ex. « PIRE » à Xavier) : pas de 2e notification.
   - Après `alertes()`, le module émet `arvorik:tuile` (le compteur de sa tuile change).
3. **Rôle de Xavier** : le module ne suppose pas de rôle particulier. « Qui décide et valide » = réglage `sante.valideurs`
   (déclaré par le module, défaut « Xavier ») ; un rôle `chef` ou `responsable`, si le socle l'ajoute, est aussi accepté.
4. **Messages automatiques** : `messageApi_("Appli santé", "Xavier", …)` doit trouver Xavier dans l'onglet Personnes (sinon le module
   écrit à Kevin). Liens envoyés : `sante?onglet=revoir`, `sante?onglet=horizon`, `sante?onglet=efficacite`, `pharmacie?onglet=commande`
   (acceptés par la règle actuelle des liens).
5. **Résumé du matin (7 h 30)** : pour la santé, `sante_aRevoir_(u)` (Sante.gs) donne la liste du jour par personne
   (`[{animal, type, motif, niveau, quand, fiche, soin, j}]`, sans dose ni prix) ; pour la pharmacie, `mod_pharmacie_alertes_(u, {})`.
6. **Images** : catégorie demandée `pharmacie_armoire` (photo de l'armoire, pas encore d'image) et les photos validées par Xavier
   rangées sous les catégories du module (ex. `lait_grumeaux`) : rien à faire si « une image rangée sous le nom demandé est toujours prise ».

## Déploiement (Claude principal)
7. Ajouter `apps-script/Pharmacie.gs` (nouveau) et recopier `apps-script/Sante.gs` dans le projet de la base.
8. **Propriété de script** `SANTE_HORIZON_TRAITEMENTS_DOSSIER` = id du dossier Drive « Horizon – Traitements saisis »
   (donné par le coordinateur ; **pas dans le dépôt**). Facultatif : `SANTE_RAPPORTS_DOSSIER` (sinon « Arvorik – rapports santé » est créé),
   `PK_API_URL` + `PK_JETON_FERME` (Choix_traitements par l'API Partie Kevin).
9. Lancer une fois `santeInstallerDeclencheurs()` (relecture Horizon + vérification + décompte pharmacie chaque jour vers 7 h, après
   l'export de 5 h et son nouvel essai de 6 h ; rapport pour le vétérinaire le 1er du mois vers 6 h). Scope `script.scriptapp` déjà dans le manifeste.
10. Réglage `sante.valideurs` = « Xavier » (défaut) ; Xavier doit avoir la case Santé (et Pharmacie) dans Droits.

## Agent ALIM (Partie Kevin, `apps-script-kevin/Code.gs`)
11. Action **`pharmacie_prix`** (Kevin seul, jamais jeton « ferme » ni nutritionniste) : onglet `Prix_pharmacie`
    (`produit | unite | prix_eur_ht_unite | date | fournisseur | source`) → `{ok, lignes:[…]}` (dernier prix par produit). Détail : `docs/pharmacie.md`.

## Agent ASSISTANT
12. `sante_aRevoir_(u)` existe (Sante.gs) et l'action `sante.a_revoir` renvoie aussi `liste` (même forme) ; en démo aussi.
