# La mélangeuse de Kevin : commander, déclarer, pluie, heures (v0.6.7)

Fichiers : `apps-script/Commande.gs` (neuf), quelques branchements dans `apps-script/Melangeuse.gs`, `calculs/ration_depart.js` (calcul), `calculs/equilibre.js` (voyant).
Tests : `commande_gs_test`, `ration_depart_test`, `equilibre_test`.

**Le principe.** Le téléphone de Kevin fait le calcul. Le serveur garde le résultat et vérifie seulement le total, les aliments et le plafond. La commande devient la prochaine mélangeuse des vaches laitières pas encore faite. Un vieux téléphone la reçoit comme une tournée normale.

## 1. Les actions
Écritures : ajouter `_ecriture: true` (et `_id`, `_cree`, `_envoi`, comme partout). Réponse : **le plan** (`melangeuse.plan`), plus `recu: true` et `deja: true | false`. Avec `sansPlan: true` : seulement `{recu, deja}`.

### `melangeuse.commander` (Kevin seulement)
```
{id, date?, depart?, lignes: [{cle, code, aliment, kg, ms}], total, prepaKg?, equilibre?}
{id, annule: true}            id = celui de la commande à annuler
```
| Champ | Règle |
|---|---|
| `id` | 1 à 60 caractères : lettres, chiffres, `_ . : -`. Un par commande. Même `id` deux fois = une seule ligne |
| `date` | `AAAA-MM-JJ`, aujourd'hui (défaut : jour du geste) ou les 7 jours qui viennent |
| `lignes` | 30 au plus. Aliment reconnu par `code`, puis `cle`, puis nom ; le serveur remet le nom de la ferme. `kg` à 0 : ligne enlevée. `ms` vide : celle de la ration |
| `total` | obligatoire, à 1 kg près de la somme des `kg` |
| `prepaKg` | part de la prépa **comprise dans le total**. `0` : pas de part. **Absent** : celle que le serveur calcule comme avant |
| `depart`, `equilibre` | objet ou texte, rendus tels quels (1 000 et 3 000 caractères au plus, sinon pas gardés) |

Plafond : 10 000 kg, même si le réglage est plus haut. `equilibre` n'est jamais bloquant.

### `melangeuse.declarer` (tous ceux qui ont l'écran Mélangeuse)
```
{id, date?, heure, lignes: [{cle, code, aliment, kg, ms}], total?, auge?, chauffe?, prepaKg?, commande?}
```
- `heure` = heure de distribution, `HH:MM`. `date` : aujourd'hui (défaut) ou les 31 derniers jours.
- `auge` : `vide`, `un_peu`, `beaucoup`. `chauffe` : `true`, `false` ou absent.
- `commande` : l'`id` de la commande, pour « fait comme prévu ». **À envoyer** : sinon une mélangeuse distribuée avant l'heure de la commande ne la termine pas. Sa part de prépa est reprise si `prepaKg` est absent.
- Écrit : une ligne par aliment, la ligne « fin » (`origine` = « déclarée »), `Consommations_jour`. Elle se corrige ensuite avec `melangeuse.corriger` (`ordre` = rang de la ligne, à partir de 1).
- 12 000 kg au plus (faute de frappe).

### `melangeuse.pluie` (Kevin seulement)
`{code, baisse}` : `code` = `cle` de `vl.base`, un maïs ; `baisse` = 0,5 / 1 / 2, ou 0 pour revenir. Une demande par maïs. La baisse part de la matière sèche en vigueur et ne s'ajoute pas à la précédente. Elle est oubliée le lendemain. Rien ne va dans `MS_fourrages`.

### `melangeuse.vljour` (complétée)
| Champ | Effet |
|---|---|
| `debutVeille` `HH:MM` | heure de la distribution d'hier (1re du dernier jour distribué) |
| `augeVide` `HH:MM` | heure où l'auge est, ou sera, vide. Remplace les refus notés avant ; des refus notés après gagnent |
| `mel1` | distribution d'aujourd'hui (existait) |
| `demain` `HH:MM` | distribution de demain. Le lendemain, elle devient celle d'aujourd'hui si personne n'en donne une autre |
| `nb` 1 / 2, `portee` `jour` / `toujours` | `toujours` : Kevin et responsables ; à envoyer avec `nb`. Les jours de Plémy restent à 1. Pour l'arrêter : `{nb: 'auto', portee: 'toujours'}` |

`'auto'` efface chaque valeur. Avec `portee`, deux distributions = toujours deux mélangeuses avec des kilos (deux moitiés si une seule suffirait).

### `melangeuse.fin`
Nouveau champ facultatif `commande` = `t.commande.id` de la tournée chargée. Sans lui, le serveur se débrouille avec les heures (à la minute).

## 2. Ce que le plan rend en plus
- `tournees[i].commande = {id, par, heure}` : cette mélangeuse est la commande.
- `vl.reperes`, toujours : `{hier: {date, heure, kg, nb, donnee} | null, augeVide: {heure, joursPlus, donnee}, aujourdhui: {heure, donnee}, demain: {heure, nb, donnee}, nb: {valeur, choisi, portee: '' | 'jour' | 'toujours', toujours}}`. `donnee` : dite par quelqu'un, pas calculée. `joursPlus` : 0 = aujourd'hui, 1 = demain.
- `vl.commande`, s'il y en a une à faire aujourd'hui : `{id, date, heure, par, depart, lignes, total, prepaKg | null, equilibre, tournee, attend}`. `attend: true` : une mélangeuse a été commencée avant, la commande vaut pour la suivante. **À dire à Kevin.** Absent ou `null` : rien à faire.
- `vl.commandes` : aujourd'hui et les jours qui viennent (absent s'il n'y en a pas).
- `vl.pluie`, s'il y en a une : `[{cle, code, aliment, baisse, ms, msNormale, par, heure}]`. `vl.base` est déjà recalculée.
- `vl.avertissements` : phrases à montrer (prépa sans part, matière sèche changée depuis la commande, auge vide…).

## 3. Les erreurs (`{ok: false, erreur}`)
| Texte (début) | Quand |
|---|---|
| `Seul Kevin prépare une mélangeuse.` / `Seul Kevin baisse la matière sèche.` | autre personne |
| `Trop lourd : N kg. 10000 kg au plus par mélangeuse.` | plafond |
| `Le total ne va pas : …` / `Total : un nombre entre…` | total faux / absent |
| `Aliment inconnu : X.` / `Aliment donné deux fois : X.` / `Aucun aliment…` | lignes |
| `Commande sans numéro…` / `Mélangeuse sans numéro…` | `id` absent ou mal écrit |
| `La mélangeuse se prépare pour aujourd'hui, ou…` / `Date de la mélangeuse illisible.` | date |
| `La part de la prépa est plus grande que la mélangeuse.` | `prepaKg` |
| `À quelle heure a-t-elle été distribuée ?` / `Cette heure n'est pas encore passée.` / `Une mélangeuse déjà faite : …` | déclarer |
| `Baisse : 0,5, 1 ou 2 points…` / `La baisse « pluie » est seulement pour les maïs.` / `Cet aliment n'est pas dans la ration des vaches.` | pluie |
| `Le planning de la semaine est coupé…` | réglage `melangeuse.vl_planning` = `jour`, ou calcul de l'appli coupé |
| `Choisis d'abord 1 ou 2 distributions.` / `C'est Kevin qui choisit pour tous les jours.` | `portee` |
| `Action inconnue : …` | le serveur n'est pas à jour |

Une demande refusée n'écrit rien.

## 4. Quand une commande est-elle faite ?
1. La dernière commande du jour gagne. L'annuler ne fait pas revenir la précédente.
2. Elle est faite quand une mélangeuse des vaches, **commencée après elle**, est finie ; ou quand `fin` / `declarer` donne son `id`.
3. Une mélangeuse commencée avant garde ses kilos : la commande passe à la suivante (`attend`).
4. Faite seulement avec **au moins la moitié de ses kilos**, et si elle est de ce jour : une fin vide, une déclaration de 1 kg ou un numéro inventé ne la font pas sortir (noté au journal).
5. Arrêtée depuis 45 min avec des aliments qui manquent : **pas faite**. `vl.pasFinies` et `prete.commencee.pasFinie = {n, sur, kg}` (colonne `nb_aliments` de Chargements ; vieux téléphone : comme avant).
6. Jamais plus de 10 000 kg dans la suivante : ce qui ne tient pas dans la journée est écrit (« Il manque X kg pour les vaches aujourd'hui… »).
7. Pas faite le soir : elle est oubliée le lendemain. Rien n'est effacé dans `Commandes_melangeuse` (types `commande`, `annulée`, `faite`).

## 5. Le voyant (`calculs/equilibre.js`)
`ARVORIK.calculs.equilibre.evaluer(lignes, ration, {reglages, mineralVeillePct})` → `{ok, etat: 'vert' | 'orange' | 'rouge', titre, messages, regles, …}`. `ok: false` : on ne sait pas, ne montrer aucune couleur. À charger avec `ration_depart.js`.

On divise par le **total réel** : vaches nourries = total ÷ kilos bruts par vache de la ration de base. C'est un conseil, rien n'est bloqué.

| Règle (kg de matière sèche par vache) | Orange | Rouge | Réglage |
|---|---|---|---|
| Foin + paille | sous 1,5 | sous 1,0 | `melangeuse.equilibre_fibre` = `1,5 ; 1` |
| Orge en trop | + 0,5 | + 1,0 | `melangeuse.equilibre_orge` |
| Soja, en plus ou en moins | 0,5 | 1,0 | `melangeuse.equilibre_soja` |
| Minéral, en plus ou en moins | 20 % | 40 %, ou −10 % deux jours de suite | `melangeuse.equilibre_mineral_pct`, `…_mineral_2_jours_pct` |
| Les maïs, part de la matière sèche | 55 % | 58 % | `melangeuse.equilibre_mais_pct` |

`reglages(cle => valeur)` lit ces réglages ; illisible : le défaut. Si la ration de base est déjà hors d'un seuil (fibre, maïs), seule une mélangeuse moins bonne qu'elle allume le voyant.

## 6. Ajouts dans `calculs/ration_depart.js`
- `jeParsDe(ration, {type: 'total', kg})` : case vide au départ, 10 000 kg au plus.
- `dejaCharge(…).propositions` : aliment pas prévu qui en remplace un autre → `[{manque, manqueNom, kg, par, parNom, texte}]`, à proposer en premier. Accepté : `ilMenManque(plan, {cle: manque, kg, choix: 'remplacer', par}, {deja: toutes les pesées, autres: [l'aliment, avec sa ms]})`. L'aliment doit être donné avec sa `ms`.
- Soja ou minéral à 0 kg : `appelle: true` et « Appelle Kevin. » ; avec `{kevin: true}` : « À toi de décider. ».
- `ajusterPlanMS` refuse pendant un chargement (code `CHARGEMENT`).
