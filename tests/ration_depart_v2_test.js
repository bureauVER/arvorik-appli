/* calculs/ration_depart.js (secours) : plafonds réglables (10 000 préparé, 11 000 en correction), jamais « Appelle Kevin », écart en kg par
   vache, moteur unique quand il est là. Ration INVENTÉE (dépôt public). Usage : node tests/ration_depart_v2_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const D = require('../calculs/ration_depart.js');
let ok = 0;
const vrai = (x, m) => { assert.ok(x, m); ok++; }, egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); ok++; };
const lire = f => fs.readFileSync(path.join(__dirname, '..', 'calculs', f), 'utf8');
const ctx = {}; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(lire('moteur.js'), ctx); vm.runInContext(lire('ration_depart.js'), ctx);
const E = ctx.ARVORIK.calculs.rationDepart, M = ctx.ARV_MOTEUR;
const net = x => JSON.parse(JSON.stringify(x));   // objets sortis du contexte d'essai

const L = [['foin', 'Foin broyé', 88, 300], ['orge', 'Orge-farine', 86, 200], ['mineral', 'Minéral', 95, 300], ['herbe', 'Herbe silo 2', 20, 3000],
  ['soja', 'Dual Soy', 88, 700], ['plemy', 'Maïs Plémy', 33, 3100], ['silo4', 'Maïs silo 4', 39, 2400]];
const P = {plafond: 10000, lignes: L.map(a => ({cle: a[0], nom: a[1], ms: a[2], kg: a[3]}))};
const kg = (p, c) => { const l = p.lignes.find(x => x.cle === c); return l ? l.kg : 0; };
const texte = p => (p.messages || []).concat(p.message || []).join(' | ');
const propre = (p, m) => vrai(p.appelle === false && !/Appelle/i.test(texte(p)), m + ' : ni « appelle » ni « Appelle Kevin » : ' + texte(p));

/* 1. replis nommés, réglages de l'appelant, réglage vide */
egal([D.plafondPour(false), D.plafondPour(true)], [10000, 11000]);
egal([D.plafondPour(false, {reglages: {cap: '9 000', capMax: 9500}}), D.plafondPour(true, {reglages: {cap: 9000, capMax: 9500}})], [9000, 9500], 'réglages de l\'appelant');
egal([D.plafondPour(false, {reglages: {cap: '', capMax: undefined}}), D.plafondPour(true, {reglages: {cap: null, capMax: 'x'}})], [10000, 11000], 'réglage vide : repli');
egal(D.plafondPour(true, {reglages: {cap: 12000, capMax: 11000}}), 12000, 'la correction ne descend pas sous le préparé');

for (const [nom, C] of [['secours seul', D], ['avec le moteur', E]]) {
  const charge = (l, o) => net(C.dejaCharge(P, l.map(x => ({cle: x[0], kg: x[1]})), Object.assign({vachesJour: 0, brutVache: 50}, o)));
  /* 2. trop qui ne tient pas : 11 000 au plus, les autres réduits, écart en kg par vache */
  let p = charge([['plemy', 4600]]);
  propre(p, nom); vrai(p.total <= 11000.5 && p.total > 10900, nom + ' : 11 000 au plus : ' + p.total); egal([p.plafond, p.equilibre, kg(p, 'plemy')], [11000, 'impossible', 4600], nom);
  vrai(/kg par vache/.test(texte(p)) && /Maïs Plémy|maïs Plémy/.test(texte(p)), nom + ' : écart dit : ' + texte(p));
  /* 3. le maximum est un réglage */
  p = charge([['plemy', 4600]], {reglages: {capMax: 10500}}); vrai(p.total <= 10500.5, nom + ' : réglage 10 500 : ' + p.total);
  /* 4. sans nombre de vaches connu : aucun « par vache » inventé */
  p = net(C.dejaCharge(P, [{cle: 'plemy', kg: 4600}])); propre(p, nom); vrai(!/par vache/.test(texte(p)) && /Maïs Plémy|maïs Plémy/.test(texte(p)), nom + ' : ' + texte(p));
  /* 5. petit écart : rien ne bouge, dit négligeable */
  p = charge([['foin', 305]]); egal(P.lignes.slice(1).map(l => kg(p, l.cle)), P.lignes.slice(1).map(l => l.kg), nom + ' : les autres ne bougent pas'); vrai(/négligeable/.test(texte(p)), nom + ' : ' + texte(p));
  /* 6. hors plan énorme : jamais plus de 11 000, jamais « Appelle » */
  p = net(C.dejaCharge(P, [{cle: 'paille', nom: 'Paille', kg: 2000}], {brutVache: 50})); propre(p, nom); vrai(p.total <= 11000.5, nom + ' : hors plan : ' + p.total); egal(p.horsPlan, ['paille']);
}

/* 7. le moteur, quand il est là, fait le calcul : mêmes kilos que lui */
const vu = [], vrai_ = M.compromis; M.compromis = (R, o) => { const c = vrai_(R, o); vu.push({o, c}); return c; };
let p = E.dejaCharge(P, [{cle: 'orge', kg: 240}], {brutVache: 50});
egal(vu.length, 1, 'le moteur est appelé'); egal(vu[0].o.plafondMax, 11000); vu[0].c.lignes.forEach(x => egal(kg(p, x.code), x.charge + x.aCharger, 'kilos du moteur : ' + x.code)); M.compromis = vrai_;

/* 8. « Il m'en manque » : plus de « Appelle Kevin », écart en kg par vache */
for (const cle of ['soja', 'mineral']) for (const kevin of [false, true]) {
  const o = {kg: 0, kevin, brutVache: 50};
  let z = D.choixManque(P, cle, o); propre(z, 'choix ' + cle); vrai(/par vache/.test(z.message), z.message);
  z = D.ilMenManque(P, {cle, kg: 0, choix: 'enregistrer'}, o); propre(z, 'manque ' + cle); vrai(/par vache/.test(texte(z)), texte(z));
}
let z = D.ilMenManque(P, {cle: 'plemy', kg: 1550, choix: 'plus_petit'}, {deja: [{cle: 'orge', kg: 200}], brutVache: 50});
propre(z, 'déjà trop chargé'); vrai(/en trop : [\d,]+ kg par vache/.test(texte(z)), texte(z));

/* 9. tirages (graine fixe) : jamais « appelle », jamais plus que 11 000 sauf si le déjà chargé dépasse seul, un poids chargé ne bouge pas */
let g = 7; const alea = () => (g = (g * 48271) % 2147483647) / 2147483647;
for (let n = 0; n < 600; n++) {
  const l = P.lignes.filter(() => alea() < 0.4).map(x => ({cle: x.cle, kg: Math.round(x.kg * (0.5 + alea() * 1.5))}));
  if (alea() < 0.2) l.push({cle: 'paille', nom: 'Paille', kg: Math.round(50 + alea() * 1500)});
  if (!l.length) continue;
  for (const C of [D, E]) {
    const y = C.dejaCharge(P, l, {brutVache: 50}), dit = ' : tirage ' + n + (C === E ? ' moteur' : '');
    assert.ok(y.ok && !y.appelle && !/Appelle/.test(texte(y)), 'appelle' + dit);
    assert.ok(y.total <= Math.max(11000, l.reduce((a, x) => a + x.kg, 0)) + 0.5, 'plus de 11 000 : ' + y.total + dit);
    l.forEach(x => { const z = y.lignes.find(q => q.cle === x.cle); assert.ok(z.chargeKg === x.kg && z.kg >= x.kg - 0.5 && (C === E || z.kg === x.kg), 'chargé ' + x.cle + ' ' + z.kg + '/' + x.kg + dit); }); ok++;
  }
}
console.log('ration_depart_v2_test : ' + ok + ' vérifications OK');
