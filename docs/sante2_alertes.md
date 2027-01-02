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
- Une cause expliquée (note, règle, apprentissage, soin) n'enlève que son motif. Un signe grave reste (sauf cellules et quartier d'une mammite en cours de soin).
- « Mammite » + « Conductivité » ensemble : jamais effacé par un soin. Après une note, la hausse de conductivité et une nouvelle alerte de quartier comptent toujours.
- « En traitement » : pendant le soin et jusqu'à 3 jours après sa fin (réglage, à valider). Après, les signes comptent et la carte dit « soin fini le JJ/MM (rechute possible) ».
- Signe grave aussi : ingestion sous 50 % (de sa normale, ou des fraîches saines) ; fraîche : rumination sous 50 % de sa moyenne depuis le vêlage (réglages, à valider).
- Vache sans normale : comparée à sa moyenne des 4 jours d'avant.
- Vache qui apprend le robot : son lait est comparé à ses 4 derniers jours (fraîche : depuis le vêlage) ; le retard n'explique pas sa baisse.
- Plus de 24 h sans traite (réglage, à valider) : « à examiner », jamais repliée, même après une note.
- Une vache vue avec une note qui a un signe grave reste dans la liste (réforme : inchangé).
- Vache en soin encore listée : elle revient « à examiner » si 2 mesures parmi lait, rumination, ingestion baissent de 20 %.
- Cellules au-dessus d'un million sans autre signe : « prélever et attendre ». Sans chiffre dans `v6`, on lit `valeurs.S007`. Au-dessus de 30 000, le chiffre est en unités : divisé par 1 000.
- Mammite en soin qui va mieux et garde ses deux alertes : « à examiner » sans diagnostic obligatoire. Il faut tout : quartier soigné écrit par le PC et seul signalé, aucun autre signe grave, T° du lait normale, une mesure (lait, rumination, ingestion) en hausse de 5 % sur les 4 jours et aucune en baisse de 10 % (réglage, à valider) ; le quartier affiché est le quartier soigné ; depuis la note, ni hausse sur un autre quartier ni cellules en hausse. Sinon : obligatoire.
- Soin sans date de fin (appli ou PC) : « en traitement » 7 jours après son début, puis 3 jours (réglage, à valider).
- Fraîche à 0 d'ingestion et 0 de rumination : signe grave.
- Deux chiffres de lait dans la liste (24 h et S057) : le plus petit.
- Note « elle apprend le robot » (ou arrivée d'un autre troupeau, primipare qui débute ; « robot » seul ne suffit pas, ni une note qui parle de boiterie ou de panne) : explique seulement « pas venue » et « Temps d'absence », jusqu'à 24 h. Le lait reste comparé à ses 4 jours ; T°, rumination, ingestion comptent. Sans règle de groupe validée, elle vaut 21 jours (réglage, à valider).
- Tarie, ou pas au robot : pas de retard au robot.
- Apprentissage fini : 3 jours de suite avec 2 traites hors des heures de pousse.
- Liste trop vieille, export manquant ou export « ok : false » : plus de question imposée, plus de message.

## 5. Réglages
Les défauts sont dans le code (`SIGNES_REGLAGES`, `PRELEV_REGLAGES`, `RETOURS_REGLAGES`, `MAJ_REGLAGES`). Ceux marqués « proposition à valider par Kevin » ne sont pas décidés.

## 6. Propriétés du script (relance)
- `MAJ_DOSSIER` : dossier Drive des demandes. Obligatoire.
- `MAJ_DECLENCHEUR_URL`, `MAJ_DECLENCHEUR_JETON` : facultatives. Jamais dans le dépôt.
