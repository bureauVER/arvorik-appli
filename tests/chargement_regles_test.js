/* Règles de chargement (moteur). Ration INVENTÉE : 10 000 kg, 200 vaches, 50 kg brut par vache. node tests/chargement_regles_test.js */
'use strict';
const assert = require('assert');
require('../calculs/moteur.js');
const M = globalThis.ARV_MOTEUR;

let nb = 0, rates = 0;
const t = (nom, f) => { try { f(); nb++; } catch (e) { rates++; console.log('ÉCHEC ' + nom + ' : ' + e.message.split('\n').slice(0, 6).join(' ')); } };
const eg = (a, b, m) => assert.deepStrictEqual(a, b, m);

const G = M.reglesChargement();
const NOMS = ['Foin broyé', 'Orge-farine', 'Dual Soy', 'Herbe silo 2', 'Minéral 1700', 'Maïs silo 4', 'Maïs Plémy'];
const MS = [85, 88, 88, 30, 95, 35, 40], KG = [400, 400, 400, 4000, 200, 3300, 1300];
const F = 0, O = 1, S = 2, H = 3, MI = 4, S4 = 5, P = 6;

/* pes = [[rang, net | '=' | '+x' | '-x']] ; o = champs en plus par rang ; g = champs en plus de l'appel */
function jouer(pes, o = {}, g = {}) {
  const regles = g.regles || G;
  const L = NOMS.map((nom, i) => Object.assign({code: 'X' + i, nom, cible: KG[i], ms: MS[i], charge: null, regle: M.regleAliment({nom}, {vaches: true}, regles)}, o[i]));
  const faire = () => M.suivreChargement(Object.assign({lignes: L, plafond: 10000, plafondMax: 11000, brutVache: 50, regles}, g));
  let r = faire(); const juges = [];
  pes.forEach(([i, n]) => {
    const m = r.lignes[i].aCharger, net = n === '=' ? m : typeof n === 'string' ? m + Number(n) : n;
    L[i].transfert = r.lignes[i].transfert;
    juges.push(M.jugerPesee({cible: m, net, regle: L[i].regle, premier: !L.some(l => l.charge > 0)}, regles));
    L[i].montre = m; L[i].charge = net; r = faire();
  });
  return {r, juges, L};
}
const reste = r => r.lignes.map(l => l.charge === null ? l.aCharger : null);
const dits = r => r.lignes.filter(l => ['exces', 'manque', 'compense'].includes(l.etat)).map(l => [+l.code.slice(1), l.etat, Math.round(l.ecartKg * 10) / 10, Math.round(l.ecartKgVache * 100) / 100]);
const n = null;

/* ---------- tableau du § 8 : [titre, pesées, état du dernier, reste, total, écarts dits, o, g] ---------- */
const AV = [[F, '='], [O, '='], [S, '='], [H, '=']];
const LIM = m => ({[S4]: {compensePar: 'X6'}, [P]: {maxBrut: m, compensePar: 'X5'}});
const TABLEAU = [
  ['foin 395', [[F, 395]], ['ok', 0], [n, 400, 400, 4000, 200, 3300, 1300], 9995, []],
  ['foin 385', [[F, 385]], ['ok', 0], [n, 385, 385, 3850, 190, 3175, 1250], 9620, []],
  ['foin 384', [[F, 384]], ['manque', 16], [n, 385, 385, 3840, 190, 3170, 1250], 9604, []],
  ['foin 351', [[F, 351]], ['manque', 49], [n, 350, 350, 3510, 175, 2895, 1140], 8771, []],
  ['foin 350', [[F, 350]], ['manque', 50], [n, 400, 400, 4000, 200, 3300, 1300], 10000, [[F, 'manque', -50, -0.25]]],
  ['foin 350 fermé', [[F, 350]], ['manque', 50], [n, 400, 400, 4000, 200, 3300, 1300], 9950, [[F, 'manque', -50, -0.25]], {[F]: {ferme: true}}],
  ['foin 425', [[F, 425]], ['ok', 0], [n, 400, 400, 4000, 200, 3300, 1300], 10025, []],
  ['foin 426', [[F, 426]], ['trop', 26], [n, 425, 425, 4260, 210, 3515, 1385], 10646, []],
  ['foin 450', [[F, 450]], ['trop', 50], [n, 440, 440, 4395, 215, 3625, 1430], 10995, [[F, 'exces', 10.4, 0.05]]],
  ['orge, foin 385', [[O, '='], [F, 385]], ['ok', 0], [n, n, 395, 3925, 195, 3240, 1275], 9815, []],
  ['orge, foin 351', [[O, '='], [F, 351]], ['manque', 49], [n, n, 375, 3755, 185, 3100, 1220], 9386, []],
  ['orge, foin 350', [[O, '='], [F, 350]], ['manque', 50], [n, n, 400, 4000, 200, 3300, 1300], 10000, [[F, 'manque', -50, -0.25]]],
  ['orge, foin 425', [[O, '='], [F, 425]], ['ok', 0], [n, n, 400, 4000, 200, 3300, 1300], 10025, []],
  ['orge, foin 426', [[O, '='], [F, 426]], ['trop', 26], [n, n, 415, 4130, 205, 3405, 1340], 10321, [[F, 'exces', 13, 0.06]]],
  ['orge, foin 450', [[O, '='], [F, 450]], ['trop', 50], [n, n, 425, 4250, 210, 3505, 1380], 10620, [[F, 'exces', 25, 0.12]]],
  ['minéral 204', [...AV, [MI, 204]], ['ok', 0], [n, n, n, n, n, 3300, 1300], 10004, []],
  ['minéral 205', [...AV, [MI, 205]], ['trop', 5], [n, n, n, n, n, 3300, 1300], 10005, [[MI, 'exces', 5, 0.02]]],
  ['minéral 180', [...AV, [MI, 180]], ['ok', 0], [n, n, n, n, n, 3300, 1300], 9980, []],
  ['minéral 179', [...AV, [MI, 179]], ['manque', 21], [n, n, n, n, n, 3300, 1300], 9979, [[MI, 'manque', -21, -0.11]]],
  ['silo 4 3600', [...AV, [MI, 200], [S4, 3600]], ['trop', 300], [n, n, n, n, n, n, 1345], 10345, [[S4, 'exces', 183.5, 0.89]]],
  ['silo 4 3150', [...AV, [MI, '='], [S4, 3150]], ['ok', 0], [n, n, n, n, n, n, 1275], 9825, []],
  ['silo 4 3145', [...AV, [MI, '='], [S4, 3145]], ['manque', 155], [n, n, n, n, n, n, 1300], 10000, [[S4, 'manque', -155, -0.77]]],
  ['silo 4 3450', [...AV, [MI, '='], [S4, 3450]], ['ok', 0], [n, n, n, n, n, n, 1300], 10150, []],
  ['silo 4 3455', [...AV, [MI, '='], [S4, 3455]], ['trop', 155], [n, n, n, n, n, n, 1325], 10180, [[S4, 'exces', 94.8, 0.47]]],
  ['herbe 5000', [[F, '='], [O, '='], [S, '='], [H, 5000]], ['trop', 1000], [n, n, n, n, 200, 3300, 1300], 11000, [[H, 'exces', 1000, 4.55]]],
  ['herbe 5500', [[F, '='], [O, '='], [S, '='], [H, 5500]], ['trop', 1500], [n, n, n, n, 175, 2955, 1165], 10995, [[H, 'exces', 1916.7, 8.72]]],
  ['ordre changé', [[F, '='], [H, '+90'], [MI, '='], [O, '='], [S, '=']], ['ok', 0], [n, n, n, n, n, 3300, 1300], 10090, []],
  ['silo 4 : 2000 en stock', AV, ['ok', 0], [n, n, n, n, 200, 2000, 2440], 9840, [[S4, 'compense', 0, 0]], {[S4]: {stock: 2000, compensePar: 'X6'}}],
  ['silo 4 : 2000, Plémy au plus 7', AV, ['ok', 0], [n, n, n, n, 200, 2000, 1200], 8600, [[S4, 'manque', -1300, -7.56], [P, 'manque', -100, -0.58]], {[S4]: {stock: 2000, compensePar: 'X6'}, [P]: {maxBrut: 7, compensePar: 'X5'}}],
  ['Plémy au plus 6', [[F, '=']], ['ok', 0], [n, 400, 400, 4000, 200, 3430, 1185], 10015, [[P, 'compense', -1.2, -0.01]], LIM(6)],
  ['Plémy au plus 6, silo 4 fait', [[S4, '='], [F, '=']], ['ok', 0], [n, 400, 400, 4000, 200, n, 1185], 9885, [[P, 'manque', -115, -0.58]], LIM(6)],
  ['foin pas chargé', [[F, 0]], ['manque', 400], [n, 400, 400, 4000, 200, 3300, 1300], 9600, [[F, 'manque', -400, -2.08]], {[F]: {ferme: true}}],
  ['tout juste', [F, O, S, H, MI, S4, P].map(i => [i, '=']), ['ok', 0], [n, n, n, n, n, n, n], 10000, []]
];
TABLEAU.forEach(([titre, pes, juge, rst, total, ecarts, o, g]) => t(titre, () => {
  const x = jouer(pes, o, g), j = x.juges[x.juges.length - 1];
  assert(x.r.ok);
  eg([j.etat, j.kg], juge, 'jugement');
  eg(reste(x.r), rst, 'reste');
  eg(x.r.total, total, 'total');
  eg(dits(x.r), ecarts, 'écarts');
}));

t('foin 350 : 50 kg proposés ; 351 : aucun retour', () => {
  const a = jouer([[F, 350]]).r.lignes[F], b = jouer([[F, 351]]).r.lignes[F];
  eg([a.complement, a.aCharger], [true, 50]);
  eg([b.complement, b.aCharger], [false, 0]);
  eg(jouer([...AV, [MI, '='], [S4, 3145]]).r.lignes[S4].aCharger, 155);
});
t('minéral : retirer, rouge, premier', () => {
  const j = jouer([...AV, [MI, 205]]).juges[4];
  eg([j.retirer, j.rouge], [true, true]);
  eg(jouer([[F, 426]]).juges[0].retirer, true);
  eg(jouer([[O, '='], [F, 426]]).juges[1].retirer, false);
});
t('réglage « ne pas baisser dans l\'écart »', () => {
  const g = {regles: M.reglesChargement({baisseDansEcart: false})};
  let r = jouer([[F, 385]], {}, g).r; eg([reste(r), r.total], [[n, 400, 400, 4000, 200, 3300, 1300], 9985]);
  eg(jouer([[F, 384]], {}, g).r.total, 9604);
  eg(reste(jouer([[O, '='], [F, 385]], {}, g).r), [n, n, 400, 4000, 200, 3300, 1300]);
});

/* ---------- petites fonctions ---------- */
t('mineralPlus', () => {
  eg([200, 164, 151, 50].map(x => M.mineralPlus(x)), [204, 167, 154, 51]);
  eg([0, -5, 'abc', undefined, ''].map(x => M.mineralPlus(x)), [n, n, n, n, n]);
});
t('écarts', () => {
  const r = nom => M.regleAliment({nom}, {vaches: true}, G);
  eg(M.ecartsAliment(r('Foin'), 400), {moins: 15, plus: 25});
  eg(M.ecartsAliment(r('Minéral'), 200), {moins: 20, plus: 4});
  eg(M.ecartsAliment(r('Foin'), 50), {moins: 10, plus: 10});   // 20 % au plus
  eg(M.ecartsAliment(n, 400), n);
  eg(M.jugerPesee({cible: 400, net: 400, regle: n}), n);
});
t('reconnaître', () => {
  const id = (l, vaches) => { const r = M.regleAliment(l, {vaches}, G); return r && r.id; };
  const les = l => [id(l, true), id(l, false)];
  eg(les({nom: 'Paille de blé'}), ['foin', n]);
  eg(les({code: 'A011', nom: 'Litière'}), ['foin', n]);
  eg(les({nom: 'Foin broyé'}), ['foin', 'foin']);
  eg(les({nom: 'Paille de blé', lot: 'box 3'}), [n, n]);
  eg(les({code: 'A133', nom: 'x', lot: 'L1'}), [n, n]);
  eg(les({code: 'A133', nom: 'x'}), ['foin', 'foin']);
  eg(les({code: 'A016', nom: 'x'}), ['orge', 'orge']);
  eg(les({code: 'A083', nom: 'x'}), ['mineral', 'mineral']);
  eg(les({code: 'A027', nom: 'x'}), ['soja', 'soja']);
  eg(les({nom: 'Minéral 1700 N'}), ['mineral', 'mineral']);
  eg(les({nom: 'Minéral VTLC 1800'}), ['mineral', 'mineral']);
  eg(les({nom: 'Minéral taries'}), ['mineral', n]);
  eg(les({nom: 'Minéral 1700 en sac'}), ['mineral', n]);
  eg(M.regleAliment({nom: 'Minéral en sac'}, {vaches: true}, G).consigne, '');
  eg(M.regleAliment({nom: 'Minéral 1700'}, {vaches: true}, G).consigne, 'Mélanger OFF');
  eg(id({nom: 'CMV', categorie: 'mineral'}, true), 'mineral');
  eg(les({nom: 'Orge-farine de maïs'}), ['orge', 'orge']);
  eg(les({aliment: 'Dual Soy'}), ['soja', 'soja']);
  eg(les({nom: 'Correcteur azoté'}), ['soja', n]);
  eg(les({nom: 'Herbe silo 2'}), ['herbe', 'herbe']);
  eg(les({nom: 'MAÏS (silo 4)'}), ['mais', 'mais']);
  eg(les({nom: 'Plémy'}), ['mais', 'mais']);
  eg(les({nom: 'Maïs grain'}), [n, n]);
  eg(les({nom: 'Maïs épi'}), [n, n]);
  ['ZeoBooster', 'Kaolin', 'Zéolite', 'Additif foin', 'Concentré VL', 'Paille en sac kaolin'].forEach(nom => eg(les({nom}), [n, n], nom));
  const R = M.reglesChargement({aliments: [{id: 'herbe', codes: ['Z9']}]});
  eg(M.regleAliment({code: 'Z9', nom: 'Foin'}, {vaches: true}, R).id, 'herbe');
});
t('réglage abîmé : défaut champ par champ', () => {
  ['', undefined, null, '{oups', '[]', '12', 'null', {}, {aliments: 'x'}, {aliments: [null, 3, {id: 'zzz', moins: 1}]}].forEach(v => eg(M.reglesChargement(v), G, JSON.stringify(v)));
  const r = M.reglesChargement(JSON.stringify({retourKg: -1, partMaxPct: 200, baisseDansEcart: 'non', aliments: [
    {id: 'foin', moins: '20', plus: '2,5', consigne: ''}, {id: 'foin', moins: 99}, {id: 'orge', moins: -3, plus: 2001, consigne: 'x'.repeat(81)}, {id: 'mineral', plusPct: 21, moins: '5'}]}));
  eg([r.retourKg, r.partMaxPct, r.baisseDansEcart], [50, 20, true]);
  const a = id => r.aliments.find(x => x.id === id);
  eg([a('foin').moins, a('foin').plus, a('foin').consigne], [20, 2.5, '']);
  eg([a('orge').moins, a('orge').plus, a('orge').consigne], [20, 20, 'Programme 2 · mélanger ON']);
  eg([a('mineral').moins, a('mineral').plusPct, a('mineral').plus], [5, 2, undefined]);
  eg(r.aliments.map(x => x.id), ['foin', 'orge', 'mineral', 'herbe', 'soja', 'mais']);
  eg(a('mais').nom, 'Maïs (silo 4, Plémy)');
});
t('erreurs, entrées jamais modifiées', () => {
  eg(M.suivreChargement({}).ok, false);
  eg(M.suivreChargement({lignes: [{code: 'a', cible: 'x'}]}).ok, false);
  eg(M.suivreChargement({lignes: [{code: 'a', cible: 1}, {code: 'a', cible: 1}]}).ok, false);
  eg(M.suivreChargement({lignes: [{code: 'a', cible: 1, charge: -2}]}).ok, false);
  const gel = o => { Object.values(o).forEach(v => v && typeof v === 'object' && gel(v)); return Object.freeze(o); };
  const L = gel(NOMS.map((nom, i) => ({code: 'X' + i, nom, cible: KG[i], ms: MS[i], charge: i ? null : 450, montre: 400, regle: M.regleAliment({nom}, {vaches: true}, G)})));
  assert(M.suivreChargement(gel({lignes: L, brutVache: 50})).ok);
});

/* ---------- au hasard, graine fixe ---------- */
t('hasard : plafond, rien de négatif, Plémy, justes jamais cités, ordre des lignes indifférent', () => {
  let g = 7; const al = () => (g = (g * 48271) % 2147483647) / 2147483647;
  for (let x = 0; x < 5000; x++) {
    const L = NOMS.map((nom, i) => ({code: 'X' + i, nom, cible: KG[i], ms: MS[i], charge: null, regle: M.regleAliment({nom}, {vaches: true}, G)}));
    if (al() < 0.5) Object.assign(L[S4], {compensePar: 'X6'});
    if (al() < 0.5) Object.assign(L[P], {maxBrut: 6 + Math.floor(al() * 4), compensePar: 'X5'});
    if (al() < 0.25) L[Math.floor(al() * 7)].stock = Math.round(al() * 3000);
    const opt = {plafond: 10000, plafondMax: 11000, brutVache: 50, regles: G, sansComplement: al() < 0.1};
    const justes = new Set();
    let r = M.suivreChargement(Object.assign({lignes: L}, opt));
    const ordre = [0, 1, 2, 3, 4, 5, 6].map(i => [al(), i]).sort((a, b) => a[0] - b[0]).map(a => a[1]).slice(0, 1 + Math.floor(al() * 7));
    for (const i of ordre) {
      const m = r.lignes[i].aCharger;
      if (!(m > 0)) continue;
      const juste = al() < 0.4, net = juste ? m : Math.max(0, Math.round((m + (al() - 0.4) * KG[i] * (al() < 0.2 ? 0.6 : 0.08)) / 5) * 5);
      Object.assign(L[i], {montre: m, charge: net, transfert: r.lignes[i].transfert, ferme: al() < 0.15 || net === 0});
      if (juste) justes.add(i);
      r = M.suivreChargement(Object.assign({lignes: L}, opt));
      const aCharger = r.lignes.reduce((a, l) => a + l.aCharger, 0), ou = 'tirage ' + x;
      assert(r.ok && isFinite(r.total) && isFinite(r.k) && isFinite(r.kApplique) && r.kApplique >= 0, ou);
      r.lignes.forEach(l => assert(l.aCharger >= 0 && isFinite(l.aCharger) && isFinite(l.ecartKg) && isFinite(l.ecartKgVache) && isFinite(l.transfert), ou));
      if (aCharger > 0) assert(r.total <= 11000 + 1e-6, ou + ' total ' + r.total);
      justes.forEach(j => assert(!['exces', 'manque'].includes(r.lignes[j].etat), ou + ' juste cité ' + NOMS[j]));
      const p = r.lignes[P];
      if (p.charge === null && L[P].maxBrut && p.aCharger > 0) assert(p.aCharger / r.total * 50 <= L[P].maxBrut * 1.0101, ou + ' Plémy ' + p.aCharger / r.total * 50);
      const inv = M.suivreChargement(Object.assign({lignes: L.slice().reverse()}, opt));
      eg(inv.lignes.slice().reverse(), r.lignes, ou + ' ordre');
    }
  }
});

console.log(nb + ' réussis, ' + rates + ' échecs');
process.exit(rates ? 1 : 0);
