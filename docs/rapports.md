# Module Rapports (v0.5.1 → v0.5.2, 07/12/2026)

Demande de Kevin du 07/12/2026 : tout compte rendu fait par Claude sur le PC des robots arrive dans l'appli, avec ses alertes
dans « Ma journée », et les données des exports sont relues dès qu'elles sont déposées.

Fichiers : `modules/rapports.js` (+ `.css`), `apps-script/Rapports.gs`. Écran visible par **Kevin** (groupe « Ma journée », sous Équipe) ;
Kevin peut le cocher pour quelqu'un d'autre (Administration › Droits).

## Ce que fait l'écran
- Comptes rendus des 30 derniers jours, par jour, du plus récent au plus ancien. Bord **vert** = ok, **orange** = à regarder,
  **rouge** = échec. Toucher = le détail (résumé, points, alertes, fichiers produits).
- Filtre « À regarder » (attention + échec). Une alerte ouvre directement son compte rendu (`rapports?id=<id du fichier>`).
- « Données de l'appli » : dernier relevé automatique, dernier export « Traitements saisis » relu pour la Santé, exports du dossier 08
  préparés pour la Repro. Kevin : bouton « Relire maintenant » (action `rapports.veille`).
- Base pas encore à jour : carte « attend la mise à jour du serveur » (rien ne casse).

## Format d'un compte rendu (déposé par le Claude du PC)

Un fichier **JSON** (UTF-8) par passage, dans le dossier Drive **« Rapports Claude »** (`Logiciel santé troupeau › donnees › Rapports Claude`,
synchronisé depuis le PC). Nom : `AAAA-MM-JJ_HHMM_<passage>.json` (ex. `2026-12-07_0652_exports_relance_6h.json`).
Jamais écrasé : un nouveau passage = un nouveau fichier.

```json
{
  "format": "arvorik-rapport-1",
  "date": "2026-12-07",
  "heure": "06:52",
  "passage": "Exports Horizon – relance 6 h",
  "auteur": "Claude du PC des robots",
  "statut": "attention",
  "titre": "Exports du jour complets après la relance",
  "resume": "Une à trois phrases.",
  "points": ["B1 : …", "B2 : …"],
  "alertes": [{"niveau": "orange", "texte": "Ce que Kevin doit savoir ou faire.", "pour": "kevin"}],
  "fichiers": ["2026-12-07 – Traitements saisis (Horizon) – v1.csv"]
}
```

- `statut` : `ok`, `attention` (à regarder) ou `echec`. Champs manquants : la base complète (date et heure du nom du fichier, statut ok).
- `alertes` (facultatif, 10 au plus) : `niveau` `rouge` (urgent : message aussi, dans les heures de travail), `orange`, `jaune` ;
  `pour` = `kevin` (défaut), un prénom, `responsables`, `tous`, ou « a ; b ». Ce sont les mêmes alertes que les notifications envoyées à Kevin.
- Un passage `echec` ou `attention` **sans** alerte écrite donne une alerte orange (échec) ou jaune (à regarder) pour Kevin.
- **Aucun prix** : un montant (« 1 800 € », « 2 000 euros ») est remplacé par « [montant retiré] » à la lecture. Pas de mot de passe.
- Fichier illisible : montré « Compte rendu illisible » (orange), sans bloquer les autres.

## Base (Rapports.gs)

| Action / fonction | Qui | Fait |
|---|---|---|
| `rapports.liste {jours}` | Kevin (+ cochés) | comptes rendus (30 j, 90 au plus), état des données, relevé installé ou non ; traite les comptes rendus nouveaux |
| `rapports.veille` | Kevin | relevé tout de suite |
| `rapportsVeille()` | déclencheur, 10 min | comptes rendus nouveaux → alertes (une fois) ; nouvel export « Traitements saisis » → `santeHorizonQuotidien()` tout de suite (au plus tard à 7 h s'il n'y a pas d'export du jour, comme avant) ; nouveaux fichiers du dossier 08 → `reproDonnees_()` préparé |
| surveillance du matin (v0.5.2) | relevé | à 7 h 15 (réglage `rapports.heure_controle`), aucun compte rendu d'export Horizon daté du jour (ni 5 h ni relance) → alerte orange à Kevin, une fois par jour (id `rap_manque_AAAA-MM-JJ`), en disant si l'export « Traitements saisis » du jour manque aussi |
| `rapportsInstallerDeclencheur()` | Kevin, une fois | pose le relevé ; **retire le déclencheur de 7 h de `santeHorizonQuotidien`** (remplacé) ; garde le rapport mensuel santé |

- Alertes : `alerteApi_` (onglet Alertes, module `rapports`, id `rap_…`), une fois par compte rendu (propriété `RAPPORTS_TRAITES`) ;
  un compte rendu modifié redonne ses alertes. Au premier relevé, seuls les comptes rendus d'hier et d'aujourd'hui donnent des alertes.
- Relancer la santé ne double rien : les lignes de l'export ont une référence, un soin déjà « pas trouvé » ne refait pas de message,
  le décompte de la pharmacie ignore les sorties déjà notées.
- Repro : le cache de `Repro.gs` dépend déjà des fichiers du dossier 08 (un export nouveau est servi tout de suite) ; le relevé
  le prépare pour que le téléphone n'attende pas.
- État dans la propriété `RAPPORTS_ETAT`. Dossier : par son nom, sinon propriété `RAPPORTS_DOSSIER_ID`.
- Lecture seule de Drive : rien n'est effacé ni modifié.

## Mettre en ligne
1. Apps Script de la base : ajouter le fichier **`Rapports.gs`** › Enregistrer › Déployer › Gérer les déploiements › modifier ›
   **Nouvelle version** (l'adresse /exec ne change pas).
2. Dans l'éditeur, choisir **`rapportsInstallerDeclencheur`** › Exécuter (une fois ; autoriser si demandé).
3. L'appli (GitHub Pages) se met à jour toute seule à chaque publication ; l'écran attend la base tant que l'étape 1 n'est pas faite.

Fait le 07/12/2026 : `Rapports.gs` ajouté, déploiement « v0.5.1 » (version 5), `rapportsInstallerDeclencheur` lancé (relevé posé).

## Tests
- `node tests/rapports_gs_test.js` (40, dont la surveillance du matin) : lecture, tri, montants retirés, alertes une fois, rouge = message, droits, relevé santé et repro, déclencheur.
- `python3 tests/rapports_playwright.py [captures]` : écran en démo (Kevin téléphone et ordinateur, Xavier, base pas à jour).
- Démo : 4 comptes rendus **inventés** (vaches 99xx).
