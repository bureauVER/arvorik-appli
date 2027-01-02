/* Aide des essais serveur 0.7.3 : TOUS les .gs ensemble sur le faux Google, ferme et chiffres INVENTÉS, horloge réglable. */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', P = 'CLEPAUL0000000000001', X = 'CLEXAVIER00000000001';
const TOUS = fs.readdirSync(path.join(F.RACINE, 'apps-script')).filter(f => /\.gs$/.test(f)).map(f => 'apps-script/' + f);
const h = {T0: new Date('2027-01-05T06:00:00').getTime()};
const p2 = n => String(n).padStart(2, '0');
const iso = t => { const d = new Date(t === undefined ? h.T0 : t); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const a = (jour, hm = '06:00') => { h.T0 = new Date(jour + 'T' + hm + ':00').getTime(); };
let nid = 0;

/* o.mode : réglage de la prépa ('vl' par défaut) ; o.box : [box2, box3] ; o.jour : date de départ */
function monde(o = {}) {
  a(o.jour || '2027-01-05', '06:00');
  const g = F.creer({colonnes: 26}), V = vm.runInContext('Date', g.G);
  const D = function (...z) { return z.length ? new V(...z) : new V(h.T0); };
  D.prototype = V.prototype; D.now = () => h.T0; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  const signes = b => Array.from(b).map(x => x > 127 ? x - 256 : x);
  g.G.Utilities.computeHmacSha256Signature = (v, k) => signes(crypto.createHmac('sha256', Buffer.from(k.map(x => x & 255))).update(Buffer.from(v.map(x => x & 255))).digest());
  g.partis = []; g.reponse = () => 201; g.lent = 0;
  const rep = q => { g.partis.push(q); const c = g.reponse(q); return {getResponseCode: () => c, getContentText: () => ''}; };
  g.G.UrlFetchApp = {fetch: (u, x) => rep(Object.assign({url: u}, x)), fetchAll: l => { if (g.casse) throw new Error('délai dépassé'); return l.map(rep); }};
  if (o.version) {   // un serveur d'une autre version (git)
    const noms = cp.execFileSync('git', ['ls-tree', '--name-only', o.version, 'apps-script/'], {cwd: F.RACINE, encoding: 'utf8'}).split('\n').filter(f => /\.gs$/.test(f));
    noms.forEach(f => vm.runInContext(cp.execFileSync('git', ['show', o.version + ':' + f], {cwd: F.RACINE, encoding: 'utf8', maxBuffer: 1e8}), g.G, {filename: o.version + '/' + f}));
  } else g.charger(TOUS);
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'chauffeur', actif: true}, [P]: {prenom: 'Paul', role: 'salarie', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Paul', role: 'salarie'}, {prenom: 'Xavier', role: 'salarie'}]);
  const ecr = g.executer('ecrireReglageApi_'), kev = {prenom: 'Kevin', role: 'kevin'};
  [['acces.semaine_test', 'non'], ['melangeuse.vl_heures_1', '09:30,11:00'], ['melangeuse.prepa_mode', 'vl']].forEach(([c, v]) => ecr(kev, c, v, '', 'test'));
  const ss = g.G.SpreadsheetApp.create('Feuille de test'), f = fic(); g.props.MEL_SHEET_ID = ss.getId(); g.ms = ss;
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new D(v.__d)) : v))); });
  g.dire = (cle, action, d = {}) => g.appel(cle, action, {_ecriture: true, _id: 's' + (++nid), _cree: h.T0, _envoi: h.T0, ...d});
  g.fait = (cle, action, d) => { const r = g.dire(cle, action, d); if (!r.ok) throw new Error(action + ' : ' + r.erreur); return r; };
  g.lignes = nom => { const d = (g.feuilles[nom] || {d: [[]]}).d; return d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]]))); };
  g.plan = (cle = L) => { const r = g.appel(cle, 'melangeuse.plan', {}); if (!r.ok) throw new Error('plan : ' + r.erreur); return r; };
  g.pouls = (code, cle = L) => g.appel(cle, 'melangeuse.pouls', {code});
  g.code = (cle = L) => g.pouls('', cle).code;
  g.attendre = (s = 9) => { h.T0 += s * 1000; Object.keys(g.cache).forEach(k => { if (/^coderation/.test(k)) delete g.cache[k]; }); };
  if (!o.version) {
    g.fait(K, 'prepa.recette', {id: 'RECETTE001', du: '2027-01-01', ration_vl: 20, paille: 4, zeo: 1.5, code_paille: 'A901', code_zeo: 'A902'});
    if (o.prepa !== false) {
      g.fait(K, 'prepa.mode', {id: 'MODEDEPART1', box: '3', mode: o.mode || 'vl', du: '2027-01-02'});
      const b = o.box || [5, 7];
      g.fait(X, 'prepa.box', {box: '2', vaches: b[0]}); g.fait(X, 'prepa.box', {box: '3', vaches: b[1]});
    }
  }
  g.appel(L, 'melangeuse.chauffeur', {_ecriture: true, _id: 'ch' + (++nid), prenom: 'Léa'});
  return g;
}
const LG = (paille, mais, herbe, corr, min) => [['A901', 'Paille', paille, 88], ['A902', 'Ensilage de maïs', mais, 35], ['A903', "Ensilage d'herbe", herbe, 30], ['A904', 'Correcteur azoté', corr, 88], ['A906', 'Minéral', min, 95]].filter(x => x[2] > 0).map(x => ({cle: x[0], code: x[0], aliment: x[1], kg: x[2], ms: x[3]}));
const tot = l => Math.round(l.reduce((s, x) => s + x.kg, 0) * 10) / 10;
const mel = (id, numero, l, o = {}) => ({id, numero, lignes: l, total: tot(l), prepaKg: 0, ...o});
const commander = (g, mels, date = iso()) => g.dire(K, 'melangeuse.commander_jour', {date, mels});
const vls = p => p.tournees.filter(t => /^VL/.test(t.id));
const kg = t => Object.fromEntries((t.lignes || []).map(l => [l.code, l.cible]));
const total = t => Math.round((t.lignes || []).reduce((s, l) => s + l.cible, 0) * 10) / 10;
/* une mélangeuse comme le téléphone : les pesées, puis « fin » */
function peser(g, id, t, n = t.lignes.length, cle = L) {
  t.lignes.slice(0, n).forEach((l, i) => g.fait(cle, 'melangeuse.pesee', {id, tournee: t.id, ordre: i + 1, code: l.code, aliment: l.aliment, cible: l.cible, net: Math.round(l.cible * 10) / 10, saisi: l.cible, marque: 'lu', sur: t.lignes.length, commandeId: t.commande ? t.commande.id : ''}));
}
function finir(g, id, t, o = {}, cle = L) {
  const hm = p2(new Date(h.T0).getHours()) + ':' + p2(new Date(h.T0).getMinutes());
  return g.fait(cle, 'melangeuse.fin', {id, tournee: t.id, date: iso(), debut: hm, finChargement: hm, fin: hm, debutDistribution: hm, repartition: t.repartition, animauxLots: t.animauxLots, jours: t.jours, joursLots: t.joursLots,
    autreLot: t.autreLot, commande: t.commande ? t.commande.id : '', lignes: t.lignes.map(l => ({code: l.code, aliment: l.aliment, net: l.cible, ms: l.ms})), ...o});
}
module.exports = {monde, K, L, P, X, h, a, iso, LG, tot, mel, commander, vls, kg, total, peser, finir, TOUS, F};
