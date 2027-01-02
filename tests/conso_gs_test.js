/* APPLI-18, tâche 10 : ce que les vaches mangent par heure (Conso.gs). VRAIS .gs sur faux Google, horloge réglée par le test.
   Tout est INVENTÉ : 100 vaches, ration de 48 kg bruts, donc 1 h de ration = 200 kg. Usage : node tests/conso_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const F = require('./faux_google');
let n = 0, ko = 0;
const ok = (c, m, recu) => { if (c) { n++; console.log('OK    ' + m); } else { ko++; console.log('ECHEC ' + m + (recu === undefined ? '' : '  [reçu : ' + JSON.stringify(recu) + ']')); } };
const pres = (v, a, pct = 1) => typeof v === 'number' && Math.abs(v - a) <= a * pct / 100;

const FICHIERS = ['Api', 'Refus', 'Melangeuse', 'Auge', 'Moteur', 'Prepa', 'Conso'].map(x => 'apps-script/' + x + '.gs');
const RATION = [['A901', 'Foin inventé', 0.8, 1], ['A902', 'Maïs inventé', 0.35, 28], ['A903', 'Herbe inventée', 0.3, 15], ['A904', 'Correcteur inventé', 0.9, 4]];   // 48 kg bruts
const J = d => '2027-03-' + String(d).padStart(2, '0');

/* restes : [jour, heure, heures restantes | {kg} , {chauffe}] ; mels : [jour, heure, kg, {autre, vaches}] ; auge : [jour, heure, type, couloir, valeur, unite, plus] */
function monde({maintenant = J(10) + 'T07:00', restes = [], mels = [], auge = [], vaches = 100, ration = true} = {}) {
  const g = F.creer().charger(FICHIERS);
  g.executer('var __Vraie = Date, __ici = 0; Date = class extends __Vraie { constructor(...a) { if (a.length) super(...a); else super(__ici); } static now() { return __ici; } };');
  g.heure = iso => g.executer('__ici = new __Vraie("' + iso + ':00").getTime()');
  g.heure(maintenant);
  g.personnes([{prenom: 'Kevin', role: 'kevin'}]);
  g.regler = (c, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(c) + ', ' + JSON.stringify(v) + ', "", "test")');
  const ss = g.G.SpreadsheetApp.create('Mélangeuse inventée');
  g.props.MEL_SHEET_ID = ss.getId();
  const rv = ss.insertSheet('Réglage vache');
  [['Vaches à la traite', vaches], ['% retenu', 1], ['L\'auge sera vide vers', '09:00'], ['On distribue aujourd\'hui à', '10:00'], ['Et demain à', '10:00'], ['Heures à couvrir', 24]].forEach(r => rv.appendRow(r));
  const r1 = ss.insertSheet('Ration_100');
  r1.appendRow(['Aliment', '', '', '', '', '', '', '', '', '', '']);
  if (ration) RATION.forEach(([code, nom, ms, brut]) => r1.appendRow([nom, ms, '', '', '', '', ms * brut, brut, '', '', code]));
  r1.appendRow(['TOTAL', '', '', '', '', '', '', '', '', '', '']);
  const onglet = (nom, ent) => { const sh = g.G.SpreadsheetApp.getActive().insertSheet(nom); sh.appendRow(g.executer(ent).slice()); const e = sh.d[0]; return o => sh.appendRow(e.map(k => o[k] === undefined ? '' : o[k])); };
  g.reste = onglet('Refus', 'REFUS_ENTETES');
  g.charge = onglet('Chargements', 'MEL_ENT_CHARG');
  g.evt = onglet('Auge_evenements', 'AUGEV_ENTETES');
  let k = 0;
  restes.forEach(([j, h, r, o = {}]) => g.reste({date: J(j), heure: h, code_lot: 'VL_BREHAND', id: 'R' + (++k), reste_min: typeof r === 'number' ? r * 60 : '', kg_restant: typeof r === 'number' ? r * 200 : r.kg, chauffe: o.chauffe || 'non', paille: 'non'}));
  mels.forEach(([j, h, kg, o = {}]) => g.charge({date: J(j), heure: h, type: 'fin', id_chargement: 'M' + (++k), tournee: 'VL', debut_distribution: h, pese_net_kg: kg + (o.autre || 0), autre_lot_kg: o.autre || '', animaux: o.vaches === undefined ? vaches : o.vaches}));
  auge.forEach(([j, h, type, couloir, valeur, unite, plus = {}]) => g.evt({id: 'EV' + (++k), saisi_le: new Date(J(j) + 'T' + h + ':00'), date: J(j), heure: h, code_lot: 'VL_BREHAND', type, couloir, valeur, unite, kg_heure: 200, chauffe: 'non', ...plus}));
  const js = code => JSON.parse(g.executer('JSON.stringify(' + code + ')'));
  g.vl = () => js('conso_vl_(mel_tz_(), "' + maintenant.slice(0, 10) + '")');
  g.controle = () => js('conso_controle_(mel_tz_())');
  g.js = js;
  return g;
}
/* les vaches mangent 200 kg/h : un reste chaque jour à 6 h (h[i] heures), une mélangeuse à 9 h juste de quoi tomber sur le reste suivant */
function constant(jours, h = [1, 3, 0.5, 2, 1, 0, 4, 1.5, 2, 1]) {
  const restes = [], mels = [], premier = 10 - jours;
  for (let i = 0; i <= jours; i++) restes.push([premier + i, '06:00', h[i]]);
  for (let i = 0; i < jours; i++) mels.push([premier + i, '09:00', 200 * (24 - h[i] + h[i + 1])]);
  return {restes, mels};
}

console.log('--- mangé constant');
[1, 3, 9].forEach(j => {
  const c = monde(constant(j)).vl();
  ok(c && c.source === 'mesure' && pres(c.kgH, 200) && pres(c.kgVacheJour, 48), 'sur ' + j + ' jour(s) : 200 kg/h retrouvés', c);
  ok(c && Math.round(c.jours) === j && c.texte === 'mesuré sur ' + j + (j > 1 ? ' jours' : ' jour') && c.vaches === 100 && c.fenetres.length === j, 'sur ' + j + ' jour(s) : « ' + (c && c.texte) + ' »', c);
});
{
  const g = monde(constant(3));
  ok(pres(g.js('conso_kgHeure_(50, mel_tz_(), "' + J(10) + '")'), 100), 'conso_kgHeure_ pour 50 vaches = 100 kg/h');
  const ms = RATION.reduce((s, r) => s + r[2] * r[3], 0) / 48;
  ok(pres(g.js('conso_appetitMs_(mel_tz_(), "' + J(10) + '")'), 48 * ms), 'conso_appetitMs_ : kg mangés × % de MS de la ration', g.js('conso_appetitMs_(mel_tz_(), "' + J(10) + '")'));
  ok(pres(g.js('prepa_consoHeure_("' + J(10) + '")'), 206), 'prépa : la même mesure + 3 % de marge');
}

console.log('--- ce qui manque ou ne colle pas');
{
  const m = constant(6);
  const g = monde({restes: m.restes, mels: m.mels.filter((x, i) => i !== 2)}).vl();
  ok(pres(g.kgH, 200) && g.fenetres.length === 5 && g.ecartees.length === 1 && g.ecartees[0].raison === 'aucune mélangeuse notée', 'une mélangeuse oubliée : sa période écartée, les autres gardées', g);
  const t = monde({restes: m.restes.filter((x, i) => i !== 3), mels: m.mels.filter((x, i) => i !== 2 && i !== 3)}).vl();
  ok(pres(t.kgH, 200) && t.ecartees.length === 1 && /^\d+ h sans mélangeuse notée$/.test(t.ecartees[0].raison), 'plus de 36 h sans mélangeuse : écartée, et dit pourquoi', t.ecartees);
  const x = monde({restes: m.restes, mels: m.mels.map((v, i) => i === 1 ? [v[0], v[1], v[2] * 3] : v)}).vl();
  ok(pres(x.kgH, 200) && x.ecartees.length === 1 && /impossible/.test(x.ecartees[0].raison), 'résultat hors de 0,5 à 1,6 fois la ration : écarté', x.ecartees);
}
{
  /* mélangeuse à la minute même du reste : le reste est noté AVANT de distribuer, elle va dans la période suivante */
  const c = monde({restes: [[7, '06:00', 1], [8, '06:00', 1], [9, '06:00', 1]], mels: [[7, '06:00', 4800], [8, '06:00', 4800]]}).vl();
  ok(pres(c.kgH, 200) && c.fenetres.length === 2 && c.fenetres.every(f => f.kg === 4800), 'mélangeuse à la minute du reste : dans la période suivante', c);
}
{
  const m = constant(2, [1, 1, 1]);
  const j = monde({restes: m.restes, mels: m.mels.map((v, i) => i ? v : [v[0], v[1], v[2] + 500]), auge: [[8, '15:00', 'jete', 'tout', 500, 'kg']]}).vl();
  ok(pres(j.kgH, 200) && j.fenetres[0].jete === 500 && !j.jeteInconnu, 'jeté en kilos : enlevé', j);
  const s = monde({restes: m.restes, mels: m.mels, auge: [[8, '15:00', 'jete', 'tout', 2, 'godet']]}).vl();
  ok(s.jeteInconnu === true && s.fenetres[0].jete === 0 && pres(s.kgH, 200), 'jeté sans poids : pas enlevé, dit (jeteInconnu)', s);
  /* l'écran Refus note le reste BON et le jeté au même moment : le jeté appartient à la période qui finit */
  const p = monde({restes: m.restes, mels: m.mels.map((v, i) => i ? v : [v[0], v[1], v[2] + 500]), auge: [[9, '06:00', 'jete', 'tout', 500, 'kg']]}).vl();
  ok(pres(p.kgH, 200) && p.fenetres[0].jete === 500 && p.fenetres[1].jete === 0, 'jeté noté avec le reste : compté avant ce reste', p.fenetres);
}
{
  const prepa = monde({restes: constant(3).restes, mels: constant(3).mels.map(v => [v[0], v[1], v[2], {autre: 500}])}).vl();
  ok(pres(prepa.kgH, 200), 'la part de la prépa est enlevée', prepa.kgH);
}

console.log('--- d\'où viennent les restes');
{
  const m = constant(3, [1, 3, 0.5, 2]);
  const auge = m.restes.reduce((a, [j, h, r]) => a.concat([[j, h, 'reste', 'nord', r + 0.5, 'heure'], [j, h, 'reste', 'sud', Math.max(0, r - 0.5), 'heure', {kg_confirme: 9999}]]), []);
  const juste = m.restes.reduce((a, [j, h, r]) => a.concat([[j, h, 'reste', 'nord', r, 'heure'], [j, h, 'reste', 'sud', r, 'heure', {kg_confirme: 9999}]]), []);
  const a = monde({mels: m.mels, auge: juste}).vl();
  ok(a.source === 'mesure' && pres(a.kgH, 200), 'restes seulement à l\'auge (nord + sud, la moyenne ; les kg corrigés ne changent pas les heures)', a);
  const d = monde({restes: m.restes, mels: m.mels, auge}).vl();
  ok(pres(d.kgH, 200) && d.fenetres.length === 3, 'le même reste dans les deux onglets : une seule fois, Refus d\'abord', d.fenetres);
  const an = monde({mels: m.mels, auge: juste.map(x => [x[0], x[1], x[2], x[3], x[4], x[5], {annule_le: J(10) + ' 06:30'}])}).vl();
  ok(an.source === 'ration', 'reste annulé : pas compté', an);
  const kg = monde({mels: m.mels, restes: m.restes.map(([j, h, r]) => [j, h, {kg: r * 200}])}).vl();
  ok(pres(kg.kgH, 200) && kg.source === 'mesure', 'reste en kilos seulement : 200 kg/h', kg);
}
{
  const c = monde({restes: [[7, '06:00', 1, {chauffe: 'oui'}], [8, '06:00', 1, {chauffe: 'oui'}], [9, '06:00', 1]], mels: [[7, '09:00', 5000], [8, '09:00', 5000]]}).vl();
  ok(pres(c.kgH, 200) && c.fenetres[0].kg === 5000 && c.fenetres[0].heures === 25, 'tout jeté : le reste après vaut 0', c.fenetres);
  const d = monde({restes: [[7, '06:00', 1, {chauffe: 'oui'}], [8, '06:00', 1, {chauffe: 'oui'}], [9, '06:00', 1]], mels: [[7, '09:00', 5000], [8, '09:00', 5000]],
    auge: [[7, '06:00', 'jete', 'tout', 200, 'kg'], [8, '06:40', 'jete', 'tout', 200, 'kg']]}).vl();
  ok(pres(d.kgH, 200) && d.fenetres.every(f => f.jete === 0), 'tout jeté puis noté « jeté » : pas enlevé deux fois', d.fenetres);
}

console.log('--- vaches, repli, mémoire');
{
  const restes = [[7, '06:00', 1], [8, '06:00', 1], [9, '06:00', 1]];
  const c = monde({restes, mels: [[7, '09:00', 4800, {vaches: 100}], [8, '09:00', 4320, {vaches: 90}]], vaches: 90}).vl();
  ok(pres(c.kgVacheJour, 48) && c.vaches === 90 && pres(c.kgH, 180), 'de 100 à 90 vaches : le même chiffre par vache, × les vaches du jour', c);
  const r = monde({});
  ok(r.vl().source === 'ration' && r.vl().texte === 'pas encore mesuré : ration prévue' && pres(r.vl().kgH, 200) && r.vl().jours === 0, 'rien de noté : la ration prévue', r.vl());
  ok(r.js('conso_appetitMs_(mel_tz_(), "' + J(10) + '")') === null, 'pas mesuré : pas d\'appétit pour le moteur');
  r.regler('melangeuse.vl_appetit_kg_ms', '20');
  ok(r.vl().source === 'reglage' && r.vl().texte === 'pas encore mesuré : ton réglage de 20 kg de MS par vache', 'rien de noté : d\'abord le réglage', r.vl());
  ok(monde({ration: false}).vl() === null && monde({vaches: 0}).vl() === null, 'ni ration ni mesure, ou vaches inconnues : null');
  const court = monde({restes: [[9, '09:00', 1], [10, '06:00', 1]], mels: [[9, '10:00', 4200]]}).vl();
  ok(court.source === 'ration', 'moins d\'un jour mesuré : pas une mesure', court);
  const huit = monde(constant(9));
  huit.regler('conso.jours', '3');
  ok(Math.round(huit.vl().jours) === 3 && huit.vl().fenetres.length === 3, 'réglage conso.jours : 3 jours', huit.vl().jours);
}
{
  const g = monde(constant(3));
  g.executer('var __lu = 0, __o = mel_vlDistributions_; mel_vlDistributions_ = function (a, b, c) { __lu++; return __o(a, b, c); }; REQ_API = {details: []};');
  g.vl(); g.vl(); g.controle();
  ok(g.executer('__lu') === 1, 'plusieurs appels dans la même requête : une seule lecture', g.executer('__lu'));
  g.charge({date: J(9), heure: '15:00', type: 'fin', id_chargement: 'NEUF', tournee: 'VL', debut_distribution: '15:00', pese_net_kg: 10, animaux: 100});
  g.vl();
  ok(g.executer('__lu') === 2, 'une ligne de plus dans Chargements : relu');
}

console.log('--- le contre-calcul par les kilos');
{
  const stub = (g, kgH) => g.executer('conso_vl_ = function () { return {kgH: ' + kgH + ', kgVacheJour: 48, vaches: 100}; };');
  const nul = monde({restes: [[9, '06:00', 1], [10, '06:00', 1]], mels: [[9, '09:00', 4800]]}); stub(nul, 200);
  const a = nul.controle();
  ok(a && a.kg === 200 && a.fin === '07:00' && a.jour === J(10) && a.depuis === J(9) + ' 06:00' && a.ecartMin === 0, 'écart nul', a);
  const plus = monde({restes: [[9, '06:00', 1], [10, '06:00', 1]], mels: [[9, '09:00', 5100]]}); stub(plus, 200);
  const b = plus.controle();
  ok(b && b.kg === 500 && b.fin === '08:30' && b.ecartMin === 90, 'les kilos disent 90 minutes de plus', b);
  const trou = monde({restes: [[9, '06:00', 1], [10, '06:00', 1]], mels: []}); stub(trou, 200);
  ok(trou.controle() === null, 'une mélangeuse manque entre les deux : null');
  const proche = monde({restes: [[10, '01:00', 1], [10, '06:00', 1]], mels: [[10, '02:00', 4800]]}); stub(proche, 200);
  ok(proche.controle() === null, 'pas de reste 12 à 60 h avant : null');
  /* le cas du 02/01 : nord 1,5 h et sud 1 h, sans kilos corrigés : l'heure de fin notée ne dépend pas des kg par heure */
  const finNotee = kgH => {
    const g = monde({maintenant: J(10) + 'T06:57', mels: [[9, '09:31', 4800]], auge: [[9, '09:31', 'reste', 'nord', 1, 'heure'], [9, '09:31', 'reste', 'sud', 2, 'heure'], [10, '06:56', 'reste', 'nord', 1.5, 'heure'], [10, '06:56', 'reste', 'sud', 1, 'heure']]});
    stub(g, kgH);
    const c = g.controle(), [h, m] = c.fin.split(':').map(Number), t = h * 60 + m - c.ecartMin;
    return t;
  };
  const t1 = finNotee(190), t2 = finNotee(230);
  ok(t1 === 8 * 60 + 11 && t2 === t1, 'nord 1,5 h et sud 1 h à 6 h 56 : 8 h 11, quel que soit le chiffre des kg par heure', [t1, t2]);
}

console.log('\nconso_gs_test : ' + n + ' OK, ' + ko + ' échec(s)');
process.exit(ko ? 1 : 0);
