/* Santé, livraison 1, part D (SD-8, SB-15) – « Pas de nouvelle alerte sans nouvelle donnée » et « un URGENT par problème ».
   Rejoue, avec des lignes INVENTÉES et une horloge imitée, ce qui s'est passé du 22 au 25/12/2026 : le relevé de 10 min passe à
   00:10, 05:40, 10:00, 13:00 et 17:00, les robots n'envoient plus rien après le 22. Aucun message réel (services Google imités).
   PREALABLE = vrai aussi avant la correction (le décor est bon) ; les autres lignes échouent sur a2fcb24.
   Usage : node tests/sante1_alertes_troupeau_test.js */
'use strict';
const fs = require('fs'), path = require('path');
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const FAUX = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees/sante6_paquet_FAUX.json'), 'utf8'));
const HEURES = ['00:10', '05:40', '10:00', '13:00', '17:00'];
const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001';

/* 7 déclencheurs, seuils FAUX : 1 rouge (cellules du tank) et 6 orange */
const mois = (id, kpi) => ({id, fiche: id.split('/')[0], titre: 'FAUX ' + kpi, mesure: 'kpi_mois', parametres: {kpi}, params: {kpi}, fenetre_j: null, op: '>=', orange: 10, rouge: 90, unite: '%', passages: ['05:00'], etat: 'actif', texte_source: 'FAUX', page_pdf: 0});
const PAQUET = JSON.parse(JSON.stringify(FAUX));
PAQUET.declencheurs = [
  Object.assign(mois('T-7.1/D3', 'cellules'), {mesure: 'cellules_tank', op: '>', orange: 100, rouge: 200}),
  Object.assign(mois('T-1/D2', 'rumination'), {mesure: 'rumination_moyenne', op: '<', orange: 450, rouge: 100}),
  mois('T-4a/D1', 'fievres_lait_pct'), mois('T-4a/D2', 'non_delivrances_pct'), mois('T-4a/D3', 'metrites_pct'), mois('T-4a/D4', 'cetoses_pct'), mois('T-4a/D5', 'caillettes_pct')];
PAQUET.declencheurs.forEach(d => { PAQUET.arbres[d.fiche] = PAQUET.arbres[d.fiche] || {id: d.fiche, type: 'T', titre: 'FAUX ' + d.fiche, cases: {}}; });

function serveur(paquet) {
  const g = F.creer().charger(['apps-script/Api.gs', 'sante6/contrat.js', 'apps-script/Sante6Troupeau.gs']);
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}]);
  g.executer('var MAINTENANT = 0, VRAIE = Date; Date = class extends VRAIE { constructor(...a) { if (a.length) super(...a); else super(MAINTENANT); } static now() { return MAINTENANT; } };');
  g.executer('var PAQUET_TEST = ' + JSON.stringify(paquet || PAQUET) + '; function sante6Paquet_() { return PAQUET_TEST; }'
    + ' var L_TEST = null, K_TEST = null, KM_TEST = null, H_TEST = null;'
    + ' function santeApi_() { return L_TEST; } function kpiLireTable_() { return K_TEST; } function kpiLireMois_() { return KM_TEST; } function santeHorizonLignesOnglet_() { return H_TEST; }');
  return g;
}
const heure = (g, jour, hm) => g.executer(`MAINTENANT = new VRAIE(2026, 11, ${jour}, ${hm.split(':').map(Number).join(',')}).getTime()`);
/* un export des robots, fait le jour j à 05:30 ; genere : date écrite dans la liste (une liste peut être réécrite sans rien de neuf) */
function robots(g, j, o = {}) {
  const jours = {};
  for (let i = 12; i >= 1; i--) jours['2026-12-' + String(j - i).padStart(2, '0')] = {v: {vaches: 100, lait_l: 3000 + j - i, rumination: 400 + (j - i) % 3}};
  jours['2026-12-' + (j - 1)].v.cellules = o.cellules || 300;
  g.executer(`K_TEST = ${JSON.stringify({jours})}; KM_TEST = ${JSON.stringify({'2026-12': {fievres_lait_pct: 20, non_delivrances_pct: 21, metrites_pct: 22, cetoses_pct: 23, caillettes_pct: 24}})};`
    + `L_TEST = ${JSON.stringify({genere: `2026-12-${j} 05:30`, passage: `2026-12-${j}`, vaches: [{numero: '9901', mesures: {dernieres_24h: {lait: 20 + j, rumination: 400}}}]})}`);
}
const onglet = (g, n) => (g.feuilles[n] ? g.feuilles[n].d.slice(1) : []);
const lignes = g => onglet(g, 'Sante6_troupeau').length;
const urgents = g => onglet(g, 'Messages').filter(m => /^URGENT/.test(m[4])).length;
const pauses = g => onglet(g, 'Alertes').filter(a => /Pas de nouvelles données des robots depuis/.test(a[4]));
/* une journée de relevés ; avant : {heure: fonction} (données qui arrivent juste avant ce relevé) */
function journee(g, jour, avant = {}) { HEURES.forEach(h => { heure(g, jour, h); if (avant[h]) avant[h](); g.executer('sante6TroupeauVeille_(null)'); }); }
const arrive = (g, j, o) => ({'05:40': () => robots(g, j, o)});
/* décor commun : 22/12 données neuves, puis plus rien jusqu'au 25 */
function jusquAu25() { const g = serveur(); journee(g, 22, arrive(g, 22)); [23, 24, 25].forEach(j => journee(g, j)); return g; }

/* ---------- 1. le cas réel ---------- */
{
  const g = serveur();
  journee(g, 22, arrive(g, 22));
  const L = onglet(g, 'Sante6_troupeau'), u = urgents(g), copie = JSON.stringify(L);
  ok(L.length === 7 && L.filter(l => l[6] === 'rouge').length === 1 && u === 2, `PREALABLE 22/12, données neuves : 7 alertes, 1 rouge, URGENT à ${u} personnes`);
  [23, 24, 25].forEach((j, i) => {
    journee(g, j);
    ok(lignes(g) === 7, `${j}/12, mêmes données : 0 alerte en plus (${lignes(g) - 7})`);
    ok(urgents(g) === u, `${j}/12, mêmes données : 0 URGENT en plus (${urgents(g) - u})`);
    ok(pauses(g).length === i + 1, `${j}/12 : une ligne « en pause » et une seule pour la journée`);
  });
  ok(JSON.stringify(onglet(g, 'Sante6_troupeau')) === copie && pauses(g).length === 3, 'les lignes du 22/12 ne sont ni modifiées ni supprimées');
  const p = pauses(g)[0] || [];
  ok(p[4] === 'Pas de nouvelles données des robots depuis le 22/12 : alertes de troupeau en pause.' && p[2] === 'orange' && p[3] === 'kevin' && urgents(g) === u && !onglet(g, 'Messages').some(m => /en pause/.test(m[4])),
    'ligne « en pause » : texte exact, orange, pour Kevin seulement, aucun message');
  ok(pauses(g).length === 3 && pauses(g).every(l => l[1].getHours() >= 12), 'la ligne attend 12 h : pas de fausse alarme à 0 h 10, avant la liste du matin');
  const e = g.appel(K, 'troupeau.etat', {});
  ok(e.alertes.length === 7 && e.pause && e.pause.depuis === '2026-12-22' && e.alertes.every(a => /mêmes chiffres que le 22\/12/.test(a.detail) && !/rien de nouveau/.test(a.detail)),
    'écran : les 7 alertes restent visibles (pas de faux « Rien à signaler ») et disent « mêmes chiffres que le 22/12 »');
}

/* ---------- 2. le 26, des données neuves ---------- */
{
  const g = jusquAu25(), l0 = lignes(g), u0 = urgents(g);
  journee(g, 26, arrive(g, 26, {cellules: 300}));
  ok(lignes(g) - l0 === 7 && l0 === 7 && pauses(g).length === 3, '26/12, données neuves : les alertes reprennent (7 lignes), plus de ligne « en pause »');
  ok(urgents(g) === u0 && u0 === 2, '26/12, rouge toujours vraie, même valeur : pas d\'URGENT en double');
  const e = g.appel(K, 'troupeau.etat', {}), r = e.alertes.find(a => a.niveau === 'rouge');
  ok(l0 === 7 && r && /^2026-12-22/.test(r.depuis) && !e.pause, 'écran : « depuis le 22/12 » (les jours en pause ne coupent pas la suite), plus de pause');
  journee(g, 27, arrive(g, 27, {cellules: 300}));
  ok(urgents(g) === 2, '27/12 : 2e jour de données neuves, toujours pas d\'URGENT');
  journee(g, 28, arrive(g, 28, {cellules: 300}));
  ok(urgents(g) === 4, '28/12 : 3e jour de données neuves, rouge toujours vraie : un rappel URGENT');
  journee(g, 29, arrive(g, 29, {cellules: 300}));
  ok(urgents(g) === 4, '29/12 : le compte repart après le rappel');
}
{
  const g = jusquAu25(), u0 = urgents(g);
  journee(g, 26, arrive(g, 26, {cellules: 400}));
  const m = onglet(g, 'Messages').pop();
  ok(u0 === 2 && urgents(g) === 4 && /^URGENT : Santé du troupeau : ça s'aggrave/.test(m[4]), '26/12, rouge aggravée (300 → 400) : URGENT, une seule fois dans la journée');
}
{
  const g = serveur();
  journee(g, 22, {'05:40': () => robots(g, 22), '13:00': () => robots(g, 22, {cellules: 400})});
  ok(urgents(g) === 4, '22/12 : rouge aggravée le jour même, au passage de 13 h : URGENT');
}
{
  const g = serveur();
  journee(g, 22, arrive(g, 22)); journee(g, 23, arrive(g, 23, {cellules: 150})); journee(g, 24, arrive(g, 24));
  ok(urgents(g) === 4, 'rouge éteinte le 23 par des données neuves, revenue le 24 : nouvel URGENT');
}

/* ---------- 3. ce qui n'est PAS une donnée nouvelle ---------- */
{
  const g = serveur(); journee(g, 22, arrive(g, 22));
  journee(g, 23, {'05:40': () => g.executer('L_TEST.genere = "2026-12-23 05:30"')});
  ok(lignes(g) === 7 && pauses(g).length === 1, 'liste réécrite le 23 avec les mêmes mesures : pas une donnée nouvelle');
  journee(g, 24, {'05:40': () => g.executer('var GARDE = L_TEST; L_TEST = {erreur: "Liste santé illisible"}'), '13:00': () => g.executer('L_TEST = GARDE')});
  ok(lignes(g) === 7 && pauses(g).length === 2 && urgents(g) === 2, 'liste illisible puis relue le 24 : pas une donnée nouvelle');
  journee(g, 25, {'05:40': () => g.executer('K_TEST.jours["2026-12-25"] = {v: {vaches: 101, alertes_rouges: 2, refus_vl: 900}}')});
  ok(lignes(g) === 7 && pauses(g).length === 3, 'ligne du jour sans chiffre des robots (estimation, relevé, refus) : pas une donnée nouvelle');
}

/* ---------- 4. en pause, un vrai problème nouveau passe quand même (soin saisi à la main) ---------- */
{
  const P = JSON.parse(JSON.stringify(PAQUET));
  P.declencheurs.push(Object.assign(mois('T-7.1/D2', 'mammites'), {mesure: 'mammites_cliniques', fenetre_j: 7, orange: null, rouge: 3, unite: ''}));
  const g = serveur(P); g.executer('H_TEST = []');
  journee(g, 22, arrive(g, 22)); const u = urgents(g);
  journee(g, 23, {'10:00': () => g.executer('H_TEST = ["9901","9902","9903"].map(function (n) { return {animal: n, date: "2026-12-23", maladie: "Mammite"}; })')});
  ok(lignes(g) === 8 && urgents(g) === u + 2, 'robots muets, mais 3 mammites saisies le 23 : 1 alerte (et pas 8) et son URGENT');
  journee(g, 24);
  ok(lignes(g) === 8 && urgents(g) === u + 2, 'le 24, rien de plus : ni ligne ni URGENT');
}

/* ---------- 5. mise en ligne pendant la panne : mémoire de l'ancienne version ---------- */
{
  const g = serveur(); journee(g, 22, arrive(g, 22));
  g.props.S6T_ROUGES = JSON.stringify({jour: '2026-12-22', ids: ['T-7.1/D3']});
  journee(g, 23);
  ok(lignes(g) === 7 && urgents(g) === 2 && pauses(g).length === 1, 'ancienne mémoire reprise : pas de répétition le jour de la mise en ligne');
}

console.log(`sante1_alertes_troupeau_test : ${nOk} OK, ${nKo} ECHEC`);
process.exit(nKo ? 1 : 0);
