# Santé 2 – diagnostic (lot M)

Ce texte complète `sante_v6.md`. Il ne contient aucune donnée de la ferme.

## 1. Ce qui change
- **Urgences** : la première case sépare veau et adulte. Pour une vache en lactation dont la dernière traite réelle a moins de
  `sante.v6.traite_recente_h` heures (12), « est-elle couchée ? » n'est pas posée. Sans heure de traite connue : la question est posée.
- **« Elle est couchée »** : bouton visible pendant tout diagnostic de vache. Il mène à la case d'urgence (`S6.moteur.couchee`).
- **Résultat de laboratoire** : aucune case ne dépend d'un test rapide. Fait `animal.resultat_labo` : `germe`, `pas_de_pousse`, `attente`.
- **Causes possibles** (`sante6/hypotheses.js`) : 2 ou 3 causes, un examen, une question au plus, puis une case du paquet. Les réponses proposées sont celles qui vont avec le résultat de l'examen (`si_examen`) : une réponse impossible n'est ni affichée ni lue.
  Si le tableau ne tranche pas : « appeler ». L'ordre des causes est un avis, non sourcé.
- **Sources** : « D'où ça vient ? » sous chaque case (ouvrage et page, ou « source non trouvée »).
- **Prélèvement** : le moteur propose `ctx.aller('prelevements', {animal, quartier, motif})`.
  Motifs : `cas_grave`, `rechute`, `echec`, `cellules_1m`, `clinique`. Le bouton n'apparaît que si le module `prelevements` existe.

## 2. Deux fichiers privés, hors dépôt
| Fichier | Contenu |
|---|---|
| paquet retouché | le paquet v6, orientation seulement |
| `sante_v6_complements.json` | sources par branche, causes possibles, procédure de prélèvement |

Ils sont fabriqués ensemble :

    node outils/sante6_retouches.js --paquet <paquet d'origine> --fichiers <dossier des fichiers de travail> --sortie <dossier>

Le script écrit aussi `JOURNAL_retouches.md` (avant, après, pourquoi). Il ne modifie aucun traitement, aucune dose, aucune durée.
Les compléments portent la version du paquet : si elle diffère, les sources ne sont pas affichées.

## 3. Mise en ligne
1. Serveur : ajouter `Sante6Complements.gs`, mettre à jour `Sante6.gs` et `Sante6Noyau.gs`.
2. Appli (téléphones).
3. Compléments : déposer le fichier sur le Drive de la ferme et mettre son identifiant dans la propriété `SANTE6_COMPLEMENTS_FICHIER`.
4. Paquet retouché, en dernier.

## 4. Tests
`tests/sante6_entree_test.js`, `sante6_labo_test.js`, `sante6_hypotheses_test.js`, `sante6_sources_test.js`.
Les parties sur le vrai paquet lisent `ARVORIK_V6_DIR` (dossier qui contient `paquet/sante_v6_paquet.json` et les compléments)
et `ARVORIK_V6_ORIGINE` (paquet d'origine). Sans ces variables, elles sont marquées « SAUTÉE ».
