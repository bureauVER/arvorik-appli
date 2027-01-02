/* Prépa vêlage box 2 ET box 3 ensemble (contrat § E). Vrais .gs sur faux Google, chiffres INVENTÉS (recette 20 / 4 / 1,5).
   Usage : node tests/prepa_deux_box_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), F = require('./faux_google'), fic = require('./alim_feuille_fictive');
let nOk = 0, nKo = 0;
const ok = (c, m, recu) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m + (!c && recu !== undefined ? ' · reçu : ' + JSON.stringify(recu) : '')); };
const egal = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);
const K = 'CLEKEVIN000000000001', X = 'CLEXAVIER00000000001', C = 'CLECHAUFFEUR00000001';
const J = n => '2027-03-' + String(n).padStart(2, '0');
const FICHIERS = ['Api', 'Stocks', 'Refus', 'Moteur', 'Aliments', 'RationRef', 'Effectifs', 'MelSource', 'Melangeuse', 'Commande', 'Prepa', 'Lots', 'Preparer'].map(x => 'apps-script/' + x + '.gs');
let T0 = 0, nid = 0;
const a = (j, h = '05:50') => { T0 = new Date(J(j) + 'T' + h + ':00').getTime(); };
function monde() {
  a(8, '09:30');
  const g = F.creer({colonnes: 26}), V = vm.runInContext('Date', g.G), D = function (...z) { return z.length ? new V(...z) : new V(T0); };
  D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  g.charger(FICHIERS);
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}, [C]: {prenom: 'Tom', role: 'chauffeur', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier'}, {prenom: 'Tom', role: 'chauffeur'}]);
  g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'acces.semaine_test', 'non', '', 'test');
  const ss = g.G.SpreadsheetApp.create('Feuille de test'), f = fic(); g.props.MEL_SHEET_ID = ss.getId();
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new D(v.__d)) : v))); });
  g.dire = (cle, action, d = {}) => g.appel(cle, action, {_ecriture: true, _id: 'e' + (++nid), _cree: T0, _envoi: T0, ...d});
  g.fait = (cle, action, d) => { const r = g.dire(cle, action, d); if (!r.ok) throw new Error(action + ' : ' + r.erreur); return r; };
  g.lignes = nom => { const d = (g.feuilles[nom] || {d: [[]]}).d; return d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]]))); };
  g.prepa = (j = 10) => JSON.parse(g.executer(`JSON.stringify(prepa_pourPlan_("${J(j)}"))`));
  g.mode = (box, j = 10) => g.executer(`prepa_mode_("${box}", "${J(j)}").mode`);
  g.vaches = (box, n) => g.fait(X, 'prepa.box', {box, vaches: n});
  g.fait(K, 'prepa.recette', {id: 'RECETTE001', du: J(1), ration_vl: 20, paille: 4, zeo: 1.5, code_paille: 'A901', code_zeo: 'A902'});
  return g;
}
const vl = (g, mode, du = 9, box = '3') => g.fait(K, 'prepa.mode', {id: 'MODE' + (++nid) + 'XXXXX', box, mode, du: J(du)});

console.log('--- modes');
{
  const g = monde();
  vl(g, 'vl');
  egal(g.lignes('Lots_modes').map(l => [l.box, l.mode]), [['box2', 'vl'], ['box3', 'vl']], 'prepa.mode box 3 : les deux boxes écrits');
  egal([g.mode('box2'), g.mode('box3')], ['vl', 'vl'], 'box 2 et box 3 en « vl »');
  const sh = g.feuilles.Lots_modes; sh.d.push(['MAIN000001', new Date(T0), 'box2', 'maguelo', "'" + J(9), '', 'à la main']);
  egal(g.mode('box2'), 'vl', 'une ligne du box 2 qui dit autre chose : ignorée');
  vl(g, 'maguelo', 10, '2'); egal([g.mode('box2'), g.mode('box3')], ['maguelo', 'maguelo'], 'ancien téléphone, carte box 2 : les deux changent');
  vl(g, 'vl', 11, 'prepa'); egal([g.mode('box2', 11), g.mode('box3', 11), g.mode('box3', 10)], ['vl', 'vl', 'maguelo'], 'box « prepa » accepté, daté');
  egal(g.executer('prepa_mode_("box2", "2027-01-01").mode'), 'arret', 'avant le 02/01/2027 : le box 2 lit ses propres lignes');
  const r = g.dire(K, 'prepa.mode', {id: 'AVANT00001', box: '2', mode: 'vl', du: '2027-01-01'}); ok(!r.ok, 'avant le 02/01/2027 : box 2 « vl » refusé', r);
}
console.log('--- vaches et kilos par box');
{
  const g = monde(); vl(g, 'vl');
  a(10); let x = g.prepa(); ok(x.manque && x.kg === 0 && x.sansNombre.join() === '2,3', 'aucun nombre : manque, 0 kg', x);
  g.vaches('3', 12); x = g.prepa(); ok(x.manque && x.pourquoi === 'vaches' && x.kg === 0 && x.sansNombre.join() === '2' && x.parBox.length === 0, 'box 2 pas rempli : manque, rien de deviné', x);
  let p = g.appel(C, 'melangeuse.plan', {}); ok(p.vl.prepa.alerte.startsWith('Box 2 : nombre de vaches pas rempli'), 'la phrase dit quel box', p.vl.prepa.alerte);
  g.vaches('2', 0); x = g.prepa();
  ok(x.vaches === 12 && !x.manque, 'box 2 à 0 (box 3 = tout) : permis', x);
  egal(x.parBox, [{box: 2, vaches: 0, kg: 0}, {box: 3, vaches: 12, kg: x.kg + x.paille + x.zeo}], 'tout au box 3');
  ok(x.etapes[1] === 'Mélanger, puis distribuer au box 3', 'box 2 absent de la distribution', x.etapes);
  g.vaches('2', 5); g.vaches('3', 7); x = g.prepa();
  ok(x.vaches === 12 && x.kg === 480, '5 + 7 = 12 vaches, même recette', x);
  const total = x.kg + x.paille + x.zeo;
  ok(x.parBox[0].kg === Math.round(total * 5 / 12) && Math.abs(x.parBox[0].kg + x.parBox[1].kg - total) < 1e-9, 'kg par box : la somme tombe juste', {parBox: x.parBox, total});
  p = g.appel(C, 'melangeuse.plan', {}); egal([p.vl.prepa.box, p.vl.prepa.vaches, p.vl.prepa.parBox], [3, 12, x.parBox], 'le plan rend parBox');
  const c = g.appel(C, 'prepa.box', {}); egal([c.vaches, c.parBox.map(b => b.vaches), c.cartes[0].mode, c.cartes[0].vaches, c.cartes[1].vaches], [12, [5, 7], 'vl', 5, 7], 'les cartes : chaque box garde son nombre');
  for (let n2 = 0; n2 <= 20; n2++) for (const n3 of [0, 1, 7, 13]) {
    if (!(n2 + n3)) continue;
    const t = (n2 + n3) * 51.5, r = g.executer(`prepa_parBox_(${t}, [{box:2,vaches:${n2}},{box:3,vaches:${n3}}])`);
    if (Math.abs(r[0].kg + r[1].kg - t) > 1e-9 || (!n2 && r[0].kg) || (!n3 && r[1].kg)) ok(false, 'répartition ' + n2 + '+' + n3, r);
  }
  ok(true, 'répartition : tirages passés');
  g.vaches('2', 0); g.vaches('3', 0); x = g.prepa(); ok(!x.manque && x.vaches === 0 && x.kg === 0, 'les deux à 0 : pas de prépa', x);
}
console.log('--- « c\'est donné »');
{
  const g = monde(); vl(g, 'vl'); g.vaches('2', 5); g.vaches('3', 7); a(10, '11:00');
  const d = {id: 'DONNE00001', box: 'prepa', date: J(10), heure: '11:00', vaches: 12, jours: 1, paille: 50, zeo: 18};
  g.fait(C, 'prepa.donnee', d); g.fait(C, 'prepa.donnee', d);
  const l = g.lignes('Ajouts_hors_melangeuse');
  egal(l.map(x => [x.box, x.code, x.vaches, x.kg]), [['box2', 'A901', 5, 21], ['box3', 'A901', 7, 29], ['box2', 'A902', 5, 8], ['box3', 'A902', 7, 10]], 'une ligne par box et par aliment, une seule fois');
  const c = g.appel(K, 'prepa.box', {}); egal([c.donnee.vaches, c.donnee.jours], [12, 1], 'donnée du jour : les deux boxes');
  g.fait(C, 'prepa.donnee', {...d, id: 'VIEUX00001', box: 3, vaches: 7});
  const v = g.lignes('Ajouts_hors_melangeuse').slice(4);
  egal([v.map(x => x.box).join(), v.reduce((s, x) => s + x.kg, 0)], ['box2,box3,box2,box3', 68], 'vieux téléphone (box 3) : compte pour les deux, les kilos dits sont gardés');
  g.fait(C, 'prepa.donnee', {id: 'ESTIME0001', box: 'prepa', vaches: 12, jours: 1});
  egal(g.lignes('Ajouts_hors_melangeuse').slice(8).reduce((s, x) => s + x.kg, 0), g.prepa().paille * 0.5 + g.prepa().zeo * 0.5, 'sans kilos envoyés : estimés (durée 1 jour)');
}
{
  const g = monde(); vl(g, 'vl'); g.vaches('3', 7); a(10, '11:00');
  const r = g.dire(C, 'prepa.donnee', {id: 'SEUL000001', box: 'prepa', vaches: 7, jours: 1, paille: 28, zeo: 10});
  egal([r.ok, g.lignes('Ajouts_hors_melangeuse').map(x => x.box).join()], [true, 'box3,box3'], 'box 2 pas compté : noté quand même, au box 3');
}
console.log('--- durée et ZeoBooster');
{
  const g = monde(); vl(g, 'vl'); g.vaches('2', 5); g.vaches('3', 7);
  g.fait(K, 'prepa.box', {box: 'prepa', jours: 1, zeo: 1}); const x = g.prepa();
  egal([x.jours, x.kg], [1, 240], 'réglés par « prepa » : valent pour les deux');
  ok(!g.dire(K, 'prepa.box', {box: 'prepa', vaches: 3}).ok, 'les vaches se comptent box par box');
}
console.log('--- prémix');
{
  const g = monde(); vl(g, 'vl'); g.vaches('2', 5); g.vaches('3', 7); a(10);
  const e = g.appel(K, 'lots.etat', {lot: 'PREMIX'});
  ok(e.ok && !e.lots.some(l => /^BOX/.test(l.code)), 'box 2 et 3 sortis du prémix', e.lots);
  ok(e.alertes.some(x => x.texte === 'Box 2 et 3 en prépa vêlage : rien pour eux dans le prémix.'), 'et c\'est dit', e.alertes);
  vl(g, 'maguelo', 10); const f = g.appel(K, 'lots.etat', {lot: 'PREMIX'});
  egal(f.lots.map(l => l.code).filter(c => /^BOX/.test(c)), ['BOX2', 'BOX3'], 'Maguelo : les deux dans le prémix');
  ok(f.lots.filter(l => /^BOX/.test(l.code)).every(l => l.modes && l.modes[J(10)] === 'maguelo'), 'modes des jours envoyés pour les deux');
  /* une commande qui les compte, chargée un jour de prépa : enlevés, et dit */
  const cmd = {jours: 1, entree: {lots: [{code: 'GEN_HANGAR'}, {code: 'BOX2'}, {code: 'BOX3'}]}, tournee: [{lot: 'BOX2', kg: 50}], lignes: []};
  egal(g.executer(`(function(){ var vu; ARV_MOTEUR.premix = function(e){ vu = e.lots.map(function(l){return l.code;}).join(); return {ok:true,total:1,tournee:[],lignes:[]}; }; var o = lots_commandeDuJour_(${JSON.stringify(cmd)}, "${J(9)}"); return [vu, o.alerte.indexOf("Box 2 et 3 en prépa vêlage : rien pour eux dans le prémix.") === 0].join("|"); })()`), 'GEN_HANGAR|true', 'les deux enlevés de la commande, avec la phrase');
}
console.log(`prepa_deux_box_gs_test : ${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
