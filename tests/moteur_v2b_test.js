/* Refonte rations, vague 2 – maximum par vache en recalcul et remplaçant déjà chargé. Usage : node tests/moteur_v2b_test.js
   Ration inventée. */
'use strict';
const assert = require('assert'), path = require('path');
const M = require(path.join(__dirname, '..', 'calculs', 'moteur.js'));

let ok = 0, ko = 0;
function test(nom, f) {
  try { f(); ok++; } catch (e) { ko++; console.log('ECHEC ' + nom + ' → ' + String(e.message).split('\n').slice(0, 5).join(' | ')); }
}
const l = (code, nom, ordre, kgMS, ms, plus) => Object.assign({code, nom, ordre, kgMS, ms}, plus);
/* par vache, en brut : paille 1, minéral 1, herbe 18, maïs bas 12, maïs haut 8 = 40 */
const ration = (haut = 4, bas = 5) => M.rationDuJour([l('PAILLE', 'Paille', 1, 0.9, 90), l('MIN', 'Minéral', 2, 0.95, 95),
  l('HERBE', 'Herbe', 3, 4.5, 25), l('BAS', 'Maïs bas', bas, 4.2, 35, {maxBrut: 12, compensePar: 'HAUT'}), l('HAUT', 'Maïs haut', haut, 3.2, 40)]);
const cibles = {PAILLE: 200, MIN: 200, HERBE: 3600, BAS: 2400, HAUT: 1600};
const categories = {PAILLE: 'fibre', MIN: 'mineral'};
const pesees = o => Object.keys(o).map(code => ({code, kg: o[code]}));
const jouer = (o, R) => {
  const r = M.compromis(R || ration(), Object.assign({cibles, pesees: [], plafondMax: 11000, categories}, o));
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};
const ligne = (r, code) => r.lignes.find(x => x.code === code);
const alerte = (r, code) => r.alertes.find(a => a.code === code);
const codes = r => r.alertes.map(a => a.code);

/* ---------- maximum par vache ---------- */
test('stock court ailleurs : le maïs bas dépasse, alerte, kilos inchangés', () => {
  const r = jouer({stocks: {HAUT: 400}});
  assert.strictEqual(r.total, 6800);
  assert.strictEqual(r.vachesJour, 170);
  assert.strictEqual(ligne(r, 'BAS').aCharger, 2400);
  assert.deepStrictEqual(alerte(r, 'PLAFOND_ALIMENT'), {code: 'PLAFOND_ALIMENT', niveau: 'orange', texte: 'Maïs bas : 14,12 kg par vache, 12 au plus.'});
  const i = codes(r).indexOf('PLAFOND_ALIMENT');
  assert.ok(i < codes(r).indexOf('MANQUE_RESTANT'));
  if (codes(r).includes('CONTRAINTE')) assert.strictEqual(codes(r)[i - 1], 'CONTRAINTE');
});
test('paille et minéral pesés, paille fermée : 12,00, pas d\'alerte', () => {
  const r = jouer({pesees: pesees({PAILLE: 200, MIN: 215}), nonCompletables: ['PAILLE']});
  assert.ok(Math.abs((ligne(r, 'BAS').charge + ligne(r, 'BAS').aCharger) / r.vachesJour - 12) < 0.005);
  assert.ok(!alerte(r, 'PLAFOND_ALIMENT'), JSON.stringify(r.alertes));
});
test('sans maxBrut : pas d\'alerte', () => {
  const R = ration();
  R.lignes.forEach(x => { x.maxBrut = null; });
  assert.ok(!alerte(jouer({stocks: {HAUT: 400}}, R), 'PLAFOND_ALIMENT'));
});

/* ---------- remplaçant déjà chargé (maïs haut avant maïs bas) ---------- */
const charge = {PAILLE: 200, MIN: 200, HERBE: 3600, HAUT: 1600, BAS: 1800};
const apres = (o, p) => jouer(Object.assign({pesees: pesees(Object.assign({}, charge, p))}, o), ration(4, 5));
const rien = (r, total) => {
  assert.strictEqual(r.total, total);
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 0);
  assert.strictEqual(ligne(r, 'BAS').etat, 'manque');
  assert.strictEqual(ligne(r, 'BAS').ecartKg, -600);
  assert.ok(!alerte(r, 'COMPENSE') && !alerte(r, 'COMPLEMENT_PROPOSE'));
};
test('stock de maïs bas à 0 : + 525 de maïs haut', () => {
  const r = apres({stocks: {BAS: 0}});
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 525);
  assert.strictEqual(ligne(r, 'HAUT').complement, true);
  assert.strictEqual(ligne(r, 'HAUT').texte, 'Rajoute 525 kg de maïs haut.');
  assert.strictEqual(r.total, 7925);
  assert.strictEqual(ligne(r, 'BAS').etat, 'compense');
  assert.ok(alerte(r, 'COMPENSE') && alerte(r, 'COMPLEMENT_PROPOSE'));
  assert.ok(!alerte(r, 'MANQUE_RESTANT'));
});
test('maïs bas fermé (nonCompletables) : + 525 aussi', () => assert.strictEqual(ligne(apres({nonCompletables: ['BAS']}), 'HAUT').aCharger, 525));
test('maïs haut fermé aussi : manque', () => rien(apres({stocks: {BAS: 0}, nonCompletables: ['HAUT']}), 7400));
test('sansComplement : manque', () => rien(apres({stocks: {BAS: 0}, sansComplement: true}), 7400));
test('remplaçant classé minéral : jamais', () => rien(apres({stocks: {BAS: 0}, categories: {PAILLE: 'fibre', MIN: 'mineral', HAUT: 'mineral'}}), 7400));
test('sans stock donné : on complète le maïs bas', () => {
  const r = apres({});
  assert.strictEqual(ligne(r, 'BAS').aCharger, 600);
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 0);
  assert.strictEqual(r.total, 8000);
});
test('plafond 7 700 : + 300, le reste est dit', () => {
  const r = apres({stocks: {BAS: 0}, plafondMax: 7700});
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 300);
  assert.strictEqual(r.total, 7700);
  assert.strictEqual(ligne(r, 'BAS').etat, 'manque');
  assert.ok(/Il manque encore 257 kg/.test(ligne(r, 'BAS').texte), ligne(r, 'BAS').texte);
  assert.ok(alerte(r, 'PLAFOND_ATTEINT') && alerte(r, 'MANQUE_RESTANT'));
});
test('stock de maïs haut 100 : + 100 seulement', () => {
  const r = apres({stocks: {BAS: 0, HAUT: 100}});
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 100);
  assert.strictEqual(ligne(r, 'BAS').etat, 'manque');
});
test('maïs haut déjà chargé en trop (+ 200) : on ne rajoute que le reste', () => {
  const r = apres({stocks: {BAS: 0}}, {HAUT: 1800});
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 325);
  assert.strictEqual(ligne(r, 'BAS').etat, 'compense');
});
test('maïs haut déjà assez en trop (+ 525) : rien à rajouter, pas dit « en trop »', () => {
  const r = apres({stocks: {BAS: 0}}, {HAUT: 2125});
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 0);
  assert.strictEqual(ligne(r, 'HAUT').etat, 'negligeable');
  assert.strictEqual(ligne(r, 'BAS').etat, 'compense');
  assert.ok(!alerte(r, 'EXCES_RESTANT'), JSON.stringify(r.alertes));
});
test('maïs bas pas encore pesé, stock 1 000 : on le charge et on rajoute du maïs haut', () => {
  const r = apres({stocks: {BAS: 1000}}, {BAS: 0});
  assert.strictEqual(ligne(r, 'BAS').aCharger, 1000);
  assert.strictEqual(ligne(r, 'HAUT').aCharger, 1225);
  assert.strictEqual(ligne(r, 'BAS').etat, 'compense');
});

console.log(ok + ' OK, ' + ko + ' échec(s)');
process.exit(ko ? 1 : 0);
