# Santé 2 : alertes, prélèvements, retour à J+3, relance (contrat du serveur)

Fichiers à coller dans le script de la base : `SanteSignes`, `SanteRegles`, `SantePrelevements`, `SanteRetours`, `SanteMaj` (neufs), `SanteAttention` et `Sante` (modifiés). Aucun traitement, aucune dose ici.

## 1. Ce que le PC des robots envoie (liste santé)
Tous ces champs sont facultatifs. Sans eux, l'appli fonctionne, mais elle ne sait pas qui apprend le robot.

- Par vache, dans `v6` : `derniere_traite`, `heures_sans_robot`, `apprend_robot` (true, false ou null), `apprentissage_debut`, `apprentissage_fini_le`, `traites_3j` [{`jour`, `traites`, `hors_pousse`, `refus_hors_pousse`}], `groupe_robot`, `origine`, `date_arrivee`, `cellules_max_48h`, `ingestion_pct_fraiches`.
- En tête de liste : `a_pousser` (vaches qui apprennent et ne sont pas dans la liste, même forme qu'une vache), `exports` [{`nom`, `ok`, `date_heure`}], `exports_manquants` (noms).

## 2. Ce que reçoit le téléphone (`sante.jour`)
Par vache, dans `attention`, en plus des champs d'avant :
- `signes` [{`code`, `txt`, `grave`, `neutralise` {`par`, `texte`, `id`}}], `nb_signes`, `nb_graves` ;
- `niveau_alerte` : `a_examiner` ou `a_surveiller` ;
- `bloc` : `a_examiner`, `a_prelever`, `en_traitement`, `a_pousser`, `a_surveiller` ;
- `a_pousser` {`texte`, `heures`, `jours_ok`, `source`} ; `explique` [{`motif`, `par`, `texte`, `id`}] ; `tache` ; `ligne`.

En tête : `perime` {`oui`, `age_h`, `seuil_h`, `exports_manquants`, `texte`} ; `prelevements` {`liste`, `rappels`} ; `retours` {`dus`} ; pour Kevin et la direction : `regles`, `regles_proposees`.

Après une note d'une personne de la direction, la réponse peut porter `regle_proposee`.

## 3. Actions (droit « sante »)
| Action | Entrée | Qui |
|---|---|---|
| `sante.regles` | – | direction |
| `sante.regle_decider` | `id`, `decision` (`valider`, `refuser`, `annuler`), `animaux`?, `fin`? (60 jours au plus) | direction |
| `sante.prelevements` | `animal`? | tous |
| `sante.prelevement_noter` | `id`, `animal`, `quartiers`, `motif`, `gravite`, `fait_le`, `pots`?, `cmt_*`?, `traitement_commence`?… | tous |
| `sante.prelevement_suivre` | `id`, `evenement` (`envoye`, `congele`, `resultat`, `clos`) | tous ; `conduite` : direction |
| `sante.retours` | – | tous |
| `sante.retour_noter` | `id`, `reponse` (`guerie`, `pas_guerie`, `autre`), `texte`? | tous |
| `sante.maj_demander`, `sante.maj_etat` | `_id`, `_cree`? | direction |

États de la relance : `aucune`, `deposee`, `prise_en_charge`, `terminee`, `accord_expire`, `echec`, `sans_reponse`.
Le PC écrit `etat_maj.json` {`id`, `statut`, `quand`, `message`} à côté de `demande_maj.json`.

## 4. Règles d'alerte
- « À examiner » : 2 signes, ou 1 signe grave. Sinon « à surveiller » : aucune question imposée.
- Une cause expliquée (note, règle, apprentissage, soin) n'enlève que son motif. Un signe grave reste (sauf cellules et quartier d'une mammite déjà soignée).
- Vache en soin encore listée : elle revient « à examiner » si 2 mesures parmi lait, rumination, ingestion baissent de 20 %.
- Cellules au-dessus d'un million sans autre signe : « prélever et attendre ».
- Apprentissage fini : 3 jours de suite avec 2 traites hors des heures de pousse.
- Liste trop vieille ou export manquant : plus de question imposée, plus de message.

## 5. Réglages
Les défauts sont dans le code (`SIGNES_REGLAGES`, `PRELEV_REGLAGES`, `RETOURS_REGLAGES`, `MAJ_REGLAGES`). Ceux marqués « proposition à valider par Kevin » ne sont pas décidés.

## 6. Propriétés du script (relance)
- `MAJ_DOSSIER` : dossier Drive des demandes. Obligatoire.
- `MAJ_DECLENCHEUR_URL`, `MAJ_DECLENCHEUR_JETON` : facultatives. Jamais dans le dépôt.
