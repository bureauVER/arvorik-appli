# Demandes au socle – branche v04-gnr (GNR, Stocks, Repro, Partie Kevin)

> **Appliqué dans la branche v04-integration (06/12/2026)** : voir `docs/socle.md` § 0 et `apps-script/Api.gs`.

Rien n'a été changé dans le socle (`index.html`, `app.js`, `integres.js`, `style.css`, `sw.js`, `config.js`, `apps-script/Api.gs`).
Voici ce qu'il faut pour que la v0.4 de ces modules marche en vrai.

## 1. Partie Kevin : clé de Kevin donnée par la base (K4) – `apps-script/Api.gs`
Le module `kevin` appelle `ctx.api('kevin.jeton', {})` quand le téléphone de Kevin n'a pas encore de jeton.
À ajouter dans Api.gs (Kevin seul, jamais journalisé avec la valeur, jamais mis en file ni en cache) :

```js
function mod_kevin_jeton_(u, p) {
  kevinSeulApi_(u);
  var j = String(PropertiesService.getScriptProperties().getProperty("PK_JETON_KEVIN") || "").trim();
  return { jeton: /^[A-Za-z0-9_-]{20,100}$/.test(j) ? j : "" };
}
```
- Propriété de script de la base : `PK_JETON_KEVIN` = clé `PK_CLE_KEVIN` de la Partie Kevin (rangée par Claude Arvorik).
- Sans cette action, le module garde l'ancien écran « colle ton jeton ».

## 2. Propriétés de script de la base (K4, G4)
| Propriété | Sert à | Rangée par |
|---|---|---|
| `PK_API_URL` | adresse `/exec` de la Partie Kevin | Claude Arvorik |
| `PK_JETON_FERME` | clé `PK_CLE_FERME` : choix des traitements + **litres** des réceptions GNR (`Gnr.gs › gnrReceptions_`) | Claude Arvorik |
| `PK_JETON_KEVIN` | clé de Kevin, donnée seulement à Kevin (§1) | Claude Arvorik |

`Gnr.gs` appelle la Partie Kevin avec `UrlFetchApp` : le manifeste de la base doit autoriser
`https://www.googleapis.com/auth/script.external_request` (Kevin accepte l'autorisation au premier déploiement).

## 3. Réglages déclarés par les modules (Administration › Réglages)
- `gnr` déclare `reglages` (`gnr.gnr_photos`, `gnr.gnr_lecture_auto`, `gnr.gnr_alertes`, `gnr.gnr_tolerance_index`, `gnr.gnr_seuil_conso`,
  `gnr.gnr_saut_heures`, `gnr.gnr_ecart_important`, `gnr.gnr_carnets`). `Gnr.gs` lit les mêmes clés par `reglageApi_`.
- `kevin` déclare `kevin.mca_site` (Ferme) et `kevin.alertes_jours` (30).
- `repro` écrit `repro.plessala_autres` (nombre) et `repro.plessala_autres_date` (AAAA-MM-JJ) avec `ctx.reglageEcrire` : vérifier que le filtre
  « valeur qui ressemble à un prix » de `socle.reglage_ecrire` laisse passer une date et un nombre de vaches.
- Les écrans d'Administration doivent montrer ces clés (le registre `REGISTRE` les reçoit déjà par `MODS[n].reglages`).

## 4. Stocks : écriture des réglages côté serveur
`Stocks.gs` appelle `reglageEcrireApi_("stocks.reglages", R)` s'il existe, sinon garde les réglages dans la propriété `STOCKS_REGLAGES`.
Api.gs n'a que `ecrireReglageApi_(u, cle, valeur, description, module)`. Proposition : ajouter
`function reglageEcrireApi_(cle, valeur) { return ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, cle, valeur, "", cle.split(".")[0]); }`
(sinon la propriété de script suffit ; rien ne casse).

## 5. Liens des messages
`Gnr.gs` envoie à Kevin un message avec le lien `gnr?onglet=controle` ; le module ouvre l'onglet demandé via `ctx.params.onglet`.
Vérifier que le socle passe bien `onglet` dans `ctx.params`.

## 6. Images de comparaison
- GNR : `gnr_compteur_pompe`, `gnr_compteur_heures` (photos de référence à mettre dans Drive). `gnr_bon_livraison` n'est plus utilisée (G4).

## 7. Mise en ligne
- Changer `version` dans `config.js` et `VERSION` dans `sw.js`.
- Apps Script de la base : remplacer `Gnr.gs`, `Stocks.gs`, `Repro.gs` ; nouvelle version du déploiement.
- Partie Kevin : coller `apps-script-kevin/Code.gs`, lancer `creerCles`, régler `PK_TABLEAU_URL`, nouvelle version du déploiement (guide : `docs/deploiement_partie_kevin.md`).

## 8. Hors socle (pour information)
- Export Horizon « Vaches – état repro » (PC des robots) : ajouter la colonne « Lait moyen 7 j (L) » pour dater la sortie des vaches « ne pas inséminer » (RP2). Sans elle, sortie étalée sur 60 j.
- Partie Kevin : onglet `Rations` (quantités du jour par lot, sans prix) à remplir par Claude Arvorik (K1).
