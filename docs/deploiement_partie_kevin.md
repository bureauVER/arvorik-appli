# Installer l'API « Partie Kevin » – pas à pas

Pour Kevin. Environ 15 minutes. Sur ordinateur.
Tout se fait sur le compte Google de la Partie Kevin (le compte « arvorik.bzh »). Jamais sur le compte de la ferme.

## Avant de commencer

- Le dossier Drive de la Partie Kevin existe déjà.
- Dedans, il y a un Google Sheet nommé comme `2026-12-06 – Partie Kevin – v1`.
- Ce doit être un **Google Sheet**, pas un fichier Excel.
  Si c'est un .xlsx : ouvre-le, puis Fichier › Enregistrer au format Google Sheets.

## 1. Créer le projet

1. Ouvre **script.google.com**, connecté avec arvorik.bzh.
2. Clique **Nouveau projet**.
3. En haut à gauche, clique « Projet sans titre ». Écris **API Partie Kevin**.

## 2. Coller le code

1. Dans le dépôt de l'appli, ouvre `apps-script-kevin/Code.gs`.
2. Clique **Raw**. Sélectionne tout. Copie.
3. Dans l'éditeur, efface tout le contenu de `Code.gs`.
4. Colle. Clique l'icône **disquette** (Enregistrer).

Ce code ne contient aucun chiffre, aucun prix, aucun mot de passe.

## 3. Régler l'heure

1. À gauche, clique la **roue dentée** (Paramètres du projet).
2. Fuseau horaire : **(GMT+01:00) Paris**.

## 4. Lancer « installer »

1. Reviens à l'éditeur (icône `< >` à gauche).
2. En haut, dans la liste des fonctions, choisis **installer**.
3. Clique **Exécuter**.
4. Google demande l'autorisation. Clique **Examiner les autorisations**.
5. Choisis arvorik.bzh. Clique **Paramètres avancés**, puis **Accéder à API Partie Kevin**.
6. Clique **Autoriser**.
7. Lis le journal d'exécution en bas. Tu dois voir « Dossier trouvé » et « Chiffres lus dans : … ».

Si le journal dit « Plusieurs dossiers » ou « Aucun Sheet » :
1. Ouvre le bon dossier dans Drive. Copie la fin de l'adresse, après `folders/`.
2. Roue dentée › **Propriétés du script** › Ajouter une propriété.
3. Propriété : `DOSSIER_ID`. Valeur : ce que tu as copié. Enregistre.
4. Relance **installer**.

## 5. Régler les accès

1. Dans le dossier Drive, ouvre le nouveau Sheet **Partie Kevin – Accès et journal**.
2. Onglet **Acces**. Une ligne par personne.
3. Kevin : tout est coché. Ne change rien.
4. Vitalac et Le Gouessant : coche ce qu'ils peuvent voir.
   - **rations** : les rations distribuées (quantités, sans prix).
   - **analyses** : les analyses.
   - **lait** : lait livré et nombre de vaches, sans euro.
   - **mca** et **prix** : plus jamais ouverts à un nutritionniste (v0.4), même cochés. Toi, tu vois tout.
5. Mets **actif = oui** quand l'accès est prêt.
6. Une date dans **date_fin** coupe l'accès ce jour-là.
7. Nouvelle personne : nouvelle ligne avec prénom et rôle. Puis lance **genererJetons** dans l'éditeur.

Chaque personne a un **jeton** (colonne jeton). C'est son mot de passe.
Ne le mets jamais dans un fichier ni dans le code.

## 5 bis. Clés dans les propriétés du script (v0.4)

1. Dans l'éditeur, choisis **creerCles**, puis **Exécuter**.
2. Le journal d'exécution montre une fois trois clés : `PK_CLE_KEVIN` (toi), `PK_CLE_CLAUDE` (Claude Arvorik, pour les réceptions de gasoil), `PK_CLE_FERME` (la base de la ferme).
3. Donne `PK_CLE_CLAUDE` et `PK_CLE_FERME` à Claude Arvorik : il range `PK_CLE_FERME` dans les propriétés du script de la base (`PK_JETON_FERME`), et ta clé dans les réglages privés de la base (propriété `PK_JETON_KEVIN`) pour que ton téléphone la reçoive tout seul.
4. Lien du tableau de bord privé : Paramètres du projet › Propriétés du script › ajouter `PK_TABLEAU_URL` = le lien. Il n'est plus dans le code.
5. Une clé existante n'est jamais changée par **creerCles**. Pour en changer une : efface la propriété, relance.

## 6. Tester

1. Dans l'éditeur, choisis **tester**, puis **Exécuter**.
2. Le journal doit dire « API OK » et le nom du Sheet lu. Aucun chiffre n'est affiché.

## 7. Mettre en ligne

1. En haut à droite : **Déployer › Nouveau déploiement**.
2. Roue dentée à côté de « Sélectionner le type » : **Application Web**.
3. Description : `Partie Kevin v0.4`.
4. Exécuter en tant que : **Moi**.
5. Qui a accès : **Tout le monde**. (Sans jeton, l'API ne donne rien.)
6. Clique **Déployer**.
7. Copie l'**URL de l'application Web**. Elle finit par `/exec`.

## 8. Brancher l'appli

1. Dans le dépôt, ouvre `config.js`.
2. Colle l'adresse entre les guillemets de `kevinApiUrl` :
   `kevinApiUrl: "https://script.google.com/macros/s/…/exec"`
3. Enregistre. (Ou donne l'adresse à Claude Arvorik, qui le fait.)
4. Sur ton téléphone, ouvre **Partie Kevin**.
5. Colle ton jeton (ligne Kevin, colonne jeton). Les chiffres s'affichent.

Les chiffres sont relus à chaque ouverture. Ils ne restent jamais sur le téléphone.

## 9. Les nutritionnistes

1. Envoie-leur le lien de l'appli dans un message.
2. Envoie leur jeton dans un **autre** message.
3. Chaque consultation est notée : qui, quoi, heure exacte. Tu la vois dans Partie Kevin › Journal.
4. Pour couper : **actif = non**. Effet immédiat.

## 10. La base de la ferme (choix des traitements, litres de gasoil)

1. Clé **PK_CLE_FERME** (ou ligne **Base ferme** de l'onglet Acces) : donne-la avec l'adresse `/exec` à Claude Arvorik.
   Il les range dans les propriétés du script de la base ferme (`PK_JETON_FERME`, `PK_API_URL`).
2. Cette clé ne lit que les choix de traitements **validés par le véto** (sans montant) et les **litres** des réceptions de gasoil (sans prix).

## 11. Réceptions de gasoil (v0.4)

- Personne ne les saisit dans l'appli. Claude Arvorik les saisit ici (action `gnr_reception_ajouter`, clé `PK_CLE_CLAUDE`), avec le prix, quand il trouve la facture dans myKinexo.
- Elles vont dans le Sheet **« Partie Kevin – Saisies »**, créé tout seul dans le dossier. Statut « à compléter » si les litres ou le prix manquent.

## Plus tard

- **Nouvelle version des chiffres** : crée `AAAA-MM-JJ – Partie Kevin – v2` dans le même dossier.
  L'API prend toute seule la plus récente. Rien à changer.
- **Jeton perdu ou montré** : efface la case jeton de la personne. Lance **genererJetons**. Envoie le nouveau.
- **Nouveau code** : colle le nouveau Code.gs. Puis Déployer › Gérer les déploiements › crayon › Version : **Nouvelle version** › Déployer.
  L'adresse `/exec` ne change pas.
