/* V2-T6 – bilan de la semaine : ATTENTES écrites avant de lire le code (contrat V2, points 3, 6, 7, ordre S9 § 5).
 * Semaine inventée : 7 x 8 000 kg à 40 % de MS, reste 500 -> 700, jeté 300, 150 vaches = 55 500 kg ingérés, 22 200 kg de MS,
 * 21,14 kg de MS par vache (recalculé ici par le test, pas recopié du code). Lait à 7 % = litres x 1,03 x (TB + TP) / 70.
 * Deux nettoyages le même lundi : le dernier. Robot absent : pas d'efficacité (jamais 0). Lecture : rien d'écrit.
 * Saisie en retard : nouvelle ligne dans Bilan_semaine, l'ancienne reste. Chauffeur : refusé. */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm');
const R = process.env.RACINE || path.resolve(__dirname, '..'), F = require(R + '/tests/faux_google');
let n = 0, ko = 0;
const ok = (c, m, recu) => { if (c) { n++; console.log('OK    ' + m); } else { ko++; console.log('ECHEC ' + m + (recu === undefined ? '' : '  [reçu : ' + JSON.stringify(recu) + ']')); } };
const egal = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);
const pres = (a, b, tol, m) => ok(typeof a === 'number' && Math.abs(a - b) <= tol, m + ' (attendu ' + Math.round(b * 1000) / 1000 + ')', a);
const partie = (nom, f) => { console.log('--- ' + nom); try { f(); } catch (e) { ok(false, nom + ' : arrêté : ' + String(e && e.message || e).slice(0, 300)); } };

/* ---------- la semaine inventée, calculée ICI ---------- */
const JOURS = ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05', '2027-03-06', '2027-03-07'], L0 = JOURS[0], L1 = '2027-03-08';
const MEL_KG = 8000, MS = 40, RESTE0 = 500, RESTE1 = 700, JETE = 300, VACHES = 150;
const DISTRIBUE = MEL_KG * JOURS.length;
const INGERE = DISTRIBUE + RESTE0 - RESTE1 - JETE, INGERE_MS = INGERE * MS / 100, PAR_VACHE = INGERE_MS / (VACHES * JOURS.length);
const CONC_100 = 20, LAIT_ROBOT = 5000, TB = 42, TP = 34, LITRES = 5000;   // TB, TP en g/kg
const ROBOT_MS = CONC_100 / 100 * LAIT_ROBOT * 0.88 * 7, LAIT7 = LITRES * 1.03 * (TB + TP) / 70 * 7, EFF = LAIT7 / (INGERE_MS + ROBOT_MS);

const K = 'KEVINTESTANCIENLIEN1', C = 'LEATESTANCIENLIEN01', M = 'MARCTESTANCIENLIEN01', S = 'XAVIERTESTANCIENLIEN';
function ferme(o = {}) {
  const g = F.creer({colonnes: 26}), G = g.G;
  g.executer('var __Vraie = Date, __ici = 0; Date = class extends __Vraie { constructor(...a) { if (a.length) super(...a); else super(__ici); } static now() { return __ici; } };');
  g.heure = iso => g.executer('__ici = new __Vraie("' + iso + ':00").getTime()');
  g.heure(L0 + 'T05:00');
  const gs = fs.readdirSync(R + '/apps-script').filter(f => f.endsWith('.gs'));
  ['Api.gs', ...gs.filter(f => f !== 'Api.gs').sort()].forEach(f => g.charger(['apps-script/' + f]));
  const gens = [['Kevin', 'kevin', K], ['Léa', 'chauffeur', C], ['Marc', 'responsable', M], ['Xavier', 'salarie', S]];
  g.props.API_CLES = JSON.stringify(Object.fromEntries(gens.map(([prenom, role, cle]) => [cle, {prenom, role, actif: true}])));
  g.personnes(gens.map(([prenom, role]) => ({prenom, role})));
  g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'acces.semaine_test', 'non', '', 'test');
  g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'equipe.responsables', 'Marc', '', 'test');
  const ligne = x => { const r = new Array(11).fill(''); Object.keys(x).forEach(k => { r[k] = x[k]; }); return r; };
  const A = [['A901', 'Foin inventé', 40, 10], ['A904', 'Herbe inventée', 40, 10]];
  const f = require(R + '/tests/alim_feuille_fictive')();
  f.Ration_100 = [['Ration de base'], ['Aliment']].concat(A.map(a => ligne({0: a[1], 1: a[2] / 100, 6: a[3], 7: a[3] * 100 / a[2], 10: a[0]})), [['TOTAL']]);
  f['Réglage vache'][0][1] = VACHES;
  const ss = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
  Object.keys(f).forEach(nom => { const sh = ss.insertSheet(nom); f[nom].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
  let k = 0;
  g.bien = (cle, action, d) => { const r = g.appel(cle, action, {...d, _ecriture: true, _id: 'T6' + (++k) + 'x' + action.replace(/\W/g, '')}); if (r.ok === false) throw new Error(action + ' : ' + r.erreur); return r; };
  g.rangs = nom => { const sh = g.feuilles[nom]; return sh ? sh.d.slice(1).map(l => Object.fromEntries(sh.d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]]))) : []; };
  const eff = g.executer('ongletApi_')('Effectifs_jour', ['date', 'code_lot', 'effectif', 'source', 'saisi_le', 'auteur', 'id']);
  JOURS.concat(L1).forEach(d => eff.appendRow(["'" + d, 'VL_BREHAND', VACHES, 'horizon', new Date(d + 'T05:00'), 'passage du matin', 'PM-' + d]));
  /* « KPI – jours » : robot et lait de chaque jour */
  const ent = g.executer('kpiEntetes_()'), sh = g.executer('ongletApi_')('KPI – jours', ent);
  JOURS.forEach(d => {
    const v = {Date: "'" + d, 'Statut traites': 'complet', conc_100: CONC_100, _csv_lait_kg: LAIT_ROBOT, _csv_vaches: VACHES, lait_l: LITRES, mg: TB / 10, mp: TP / 10};
    if (o.sansRobot === d) { v.conc_100 = ''; v._csv_lait_kg = ''; v._csv_vaches = ''; }
    if (o.exportPartiel === d) v._csv_vaches = Math.round(VACHES * 0.45);
    sh.appendRow(ent.map(e => v[e] === undefined ? '' : v[e]));
  });
  g.nettoyage = (date, heure, reste, jete, id) => g.bien(K, 'auge.nettoyage', {id, date, heure, jete: {nord: {valeur: jete, unite: 'kg'}, sud: {valeur: 0, unite: 'kg'}}, resteH: {nord: 1, sud: 1}, resteConfirmeKg: reste});
  g.melangeuse = (date, heure = '07:00') => {
    const id = 'VL' + date.replace(/-/g, ''), l = [['A901', 'Foin inventé', 3000], ['A904', 'Herbe inventée', MEL_KG - 3000]];
    g.heure(date + 'T' + heure);
    l.forEach((x, i) => g.bien(C, 'melangeuse.pesee', {id, tournee: 'VL', ordre: i + 1, code: x[0], aliment: x[1], cible: x[2], net: x[2], saisi: x[2], lu: x[2], marque: 'lu', ms: MS, seq: i + 1, heure}));
    g.bien(C, 'melangeuse.fin', {id, tournee: 'VL', date, debut: heure, finChargement: heure, fin: heure, debutDistribution: heure, repartition: {VL_BREHAND: 1}, animauxLots: {VL_BREHAND: VACHES}, jours: 1,
      lignes: l.map(x => ({code: x[0], aliment: x[1], net: x[2], ms: MS}))});
  };
  return g;
}
/* la semaine complète : nettoyage lundi 6 h (reste 500), 7 mélangeuses, nettoyage lundi suivant (jeté 300, reste 700) */
function semaine(o = {}) {
  const g = ferme(o);
  g.heure(L0 + 'T06:00'); g.nettoyage(L0, '06:00', RESTE0, 0, 'NET0000001');
  JOURS.forEach(d => { if (d !== o.oubliee) g.melangeuse(d); });
  g.heure(L1 + 'T06:00');
  if (o.deux) g.nettoyage(L1, '05:00', 1300, 0, 'NET0000002');
  g.nettoyage(L1, '06:00', RESTE1, JETE, 'NET0000003');
  g.melangeuse(L1);   // après le nettoyage : elle est de la semaine suivante
  g.heure('2027-03-09T08:00');
  return g;
}
const bilan = (g, cle = K) => { const r = g.appel(cle, 'bilan.semaine', {lundi: L0}); if (r.ok === false) throw new Error(r.erreur); return r; };

partie('la semaine inventée de l\'ordre S9', () => {
  egal([INGERE, INGERE_MS, Math.round(PAR_VACHE * 100) / 100], [55500, 22200, 21.14], 'calcul du test : 55 500 kg, 22 200 kg MS, 21,14 kg MS par vache');
  const g = semaine(), avant = JSON.stringify(Object.keys(g.feuilles).filter(x => !/Journal/.test(x)).map(x => [x, g.feuilles[x].d.length])), r = bilan(g);
  egal([r.distribue_kg, r.reste_debut_kg, r.reste_fin_kg, r.jete_kg], [DISTRIBUE, RESTE0, RESTE1, JETE], 'distribué 56 000, restes 500 → 700, jeté 300');
  pres(r.ms_ingeree_kg, INGERE_MS, 0.5, 'MS ingérée'); pres(r.vaches_jours, VACHES * 7, 0, 'vaches-jours'); pres(r.ms_vache, PAR_VACHE, 0.006, 'MS par vache');
  pres(r.robot_kg_ms, ROBOT_MS, 0.5, 'concentré du robot en MS'); pres(r.lait_7_kg, LAIT7, 1, 'lait à 7 % = litres × 1,03 × (TB + TP) ÷ 70'); pres(r.efficacite, EFF, 0.006, 'efficacité');
  egal(r.trous, [], 'rien ne manque : aucun trou'); egal(r.complet, 'oui', 'semaine complète');
  egal(JSON.stringify(Object.keys(g.feuilles).filter(x => !/Journal/.test(x)).map(x => [x, g.feuilles[x].d.length])), avant, 'bilan.semaine n\'écrit rien');
  egal(bilan(g, M).ms_ingeree_kg, r.ms_ingeree_kg, 'responsable : même chiffre');
  for (const [nom, cle] of [['chauffeur', C], ['salarié', S]]) ok(g.appel(cle, 'bilan.semaine', {lundi: L0}).ok === false, 'bilan.semaine : ' + nom + ' refusé');
});

partie('deux nettoyages le même lundi : le dernier', () => {
  const r = bilan(semaine({deux: true}));
  egal(r.reste_fin_kg, RESTE1, 'reste de fin = celui du 2e nettoyage (700), pas 1 300 ni 2 000');
  pres(r.ms_ingeree_kg, INGERE_MS, 0.5, 'MS ingérée inchangée'); egal(r.fin, L1 + 'T06:00', 'la semaine finit au 2e nettoyage');
});

partie('robot absent : pas d\'efficacité', () => {
  const r = bilan(semaine({sansRobot: JOURS[2]}));
  egal([r.efficacite, r.robot_kg_ms], ['', ''], 'efficacité et robot vides (jamais 0)');
  ok((r.trous || []).some(t => /robot/i.test(t) && /03\/03/.test(t)), 'le trou dit le robot et le jour', r.trous);
  pres(r.ms_ingeree_kg, INGERE_MS, 0.5, 'la MS à l\'auge reste dite');
  const p = bilan(semaine({exportPartiel: JOURS[4]}));
  egal(p.efficacite, '', 'export robot à 45 % des vaches : pas d\'efficacité');
});

partie('saisie en retard : nouvelle ligne, l\'ancienne reste', () => {
  const g = semaine({oubliee: JOURS[4]});
  let r = g.bien(K, 'bilan.garder', {id: 'GARDE00001', lundi: L0});
  ok((r.trous || []).some(t => /non notée/i.test(t) && /05\/03/.test(t)), 'mélangeuse du 5 oubliée : un trou le dit', r.trous);
  const l1 = JSON.stringify(g.rangs('Bilan_semaine'));
  egal(g.rangs('Bilan_semaine').length, 1, '1 ligne gardée');
  g.bien(K, 'bilan.garder', {id: 'GARDE00002', lundi: L0}); egal(g.rangs('Bilan_semaine').length, 1, 'rien de changé : pas de 2e ligne');
  g.bien(K, 'melangeuse.declarer', {id: 'RETARD00001', date: JOURS[4], heure: '07:00', lot: 'VL_BREHAND', origine: 'confirmé', heureEstimee: false, total: MEL_KG,
    lignes: [{code: 'A901', aliment: 'Foin inventé', kg: 3000, ms: MS}, {code: 'A904', aliment: 'Herbe inventée', kg: 5000, ms: MS}], sansPlan: true});
  r = bilan(g); egal(g.rangs('Bilan_semaine').length, 1, 'une simple lecture n\'ajoute rien'); ok(r.garde && r.garde.change === true, 'la lecture dit que le chiffre a changé', r.garde);
  pres(r.ms_ingeree_kg, INGERE_MS, 0.5, 'avec la saisie en retard : 22 200 kg MS');
  g.bien(K, 'bilan.garder', {id: 'GARDE00003', lundi: L0});
  const L = g.rangs('Bilan_semaine'); egal(L.length, 2, 'une ligne de plus');
  egal(JSON.stringify(L.slice(0, 1)), l1, 'l\'ancienne ligne est intacte');
  pres(Number((L[1] || {}).ms_ingeree_kg), INGERE_MS, 0.5, 'la nouvelle porte 22 200');
  pres(Number((L[0] || {}).ms_ingeree_kg), INGERE_MS - MEL_KG * MS / 100, 0.5, 'l\'ancienne porte 19 000');
});

console.log('bilan_gs_test : ' + n + ' OK, ' + ko + ' échec(s)');
process.exit(ko ? 1 : 0);
