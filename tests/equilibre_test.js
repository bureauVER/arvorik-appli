/* Lot 2 – le voyant d'équilibre (calculs/equilibre.js). Ration INVENTÉE (dépôt public). Usage : node tests/equilibre_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const Q = require('../calculs/equilibre.js'), D = require('../calculs/ration_depart.js');
let n = 0; const egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; }, vrai = (x, m) => { assert.ok(x, m); n++; }, proche = (a, b, t, m) => { assert.ok(Math.abs(a - b) <= t, m + ' : ' + a + ' au lieu de ' + b); n++; };
const R = [['foin', 'Foin broyé', 88, 2], ['orge', 'Orge-farine', 86, 1], ['mineral', 'Minéral', 95, 1.5], ['herbe', 'Herbe silo 2', 20, 4], ['soja', 'Dual Soy', 88, 3], ['plemy', 'Maïs Plémy', 34, 6], ['silo4', 'Maïs silo 4', 39, 5.5]]
  .map(x => ({cle: x[0], nom: x[1], ms: x[2], kgMS: x[3]}));
const brut = R.reduce((a, x) => a + x.kgMS * 100 / x.ms, 0), V = 150;
/* mélangeuse pour V vaches où un aliment (kg de matière sèche par vache) est changé, le reste du total mis en herbe pour garder le MÊME total brut */
const mel = (ch, garde = true) => { const l = R.map(x => ({cle: x.cle, nom: x.nom, ms: x.ms, kg: V * (ch[x.cle] === undefined ? x.kgMS : ch[x.cle]) * 100 / x.ms})); if (garde) l.find(x => x.cle === 'herbe').kg += V * brut - l.reduce((a, x) => a + x.kg, 0); return l; };
const E = (ch, o) => Q.evaluer(mel(ch), R, o), etat = (r, c) => r.regles.find(x => x.regle === c).etat;

let r = E({}); egal([r.ok, r.conseil, r.etat, r.messages, r.titre], [true, true, 'vert', [], 'Équilibre bon'], 'la ration de base : vert'); proche(r.vachesJour, V, 0.1, 'vaches nourries');
[2000, 3500, 7000, 10000].forEach(t => egal(Q.evaluer(D.melangeusePleine(R, {total: t}).lignes, R).etat, 'vert', 'mélangeuse de ' + t + ' kg aux bonnes proportions'));
/* chaque seuil, juste avant et juste après */
[['foin', 'fibre', 1.51, 'vert'], ['foin', 'fibre', 1.49, 'orange'], ['foin', 'fibre', 1.01, 'orange'], ['foin', 'fibre', 0.99, 'rouge'], ['orge', 'orge', 1.49, 'vert'], ['orge', 'orge', 1.51, 'orange'], ['orge', 'orge', 2.01, 'rouge'], ['orge', 'orge', 0, 'vert'],
  ['soja', 'soja', 2.51, 'vert'], ['soja', 'soja', 2.49, 'orange'], ['soja', 'soja', 1.99, 'rouge'], ['soja', 'soja', 3.51, 'orange'], ['soja', 'soja', 4.01, 'rouge'],
  ['mineral', 'mineral', 1.21, 'vert'], ['mineral', 'mineral', 1.19, 'orange'], ['mineral', 'mineral', 0.89, 'rouge'], ['mineral', 'mineral', 1.81, 'orange'], ['mineral', 'mineral', 2.11, 'rouge']].forEach(([a, regle, x, att]) => {
  r = E({[a]: x}); egal(etat(r, regle), att, `${a} à ${x} : ${att}`); if (att !== 'vert') vrai(r.messages.length >= 1 && r.etat !== 'vert', 'et une phrase');
});
/* maïs : 11,5 kg sur 23 = 50 % dans la base */
egal([54.5, 55.5, 58.5].map(p => { const l = R.map(x => ({cle: x.cle, ms: x.ms, kg: x.kgMS * 100 / x.ms * (['plemy', 'silo4'].includes(x.cle) ? p / (100 - p) : 1)})); return etat(Q.evaluer(l, R), 'mais'); }), ['vert', 'orange', 'rouge'], 'part de maïs');
/* minéral −15 % : vert un jour, rouge deux jours de suite */
egal([E({mineral: 1.27}).etat, E({mineral: 1.27}, {mineralVeillePct: -12}).etat, E({mineral: 1.27}, {mineralVeillePct: -9}).etat, E({}, {mineralVeillePct: -30}).etat], ['vert', 'rouge', 'vert', 'vert'], 'minéral, deux jours de suite');
vrai(/deux jours de suite/.test(E({mineral: 1.27}, {mineralVeillePct: -12}).messages.join()), 'et c\'est dit');
/* le total RÉEL : le même minéral est orange dans une mélangeuse plus grosse, vert dans celle vraiment chargée */
const M = kg => { const l = mel({mineral: 1.215}); l.find(x => x.cle === 'silo4').kg += kg; return Q.evaluer(l, R); };
egal([M(0).etat, etat(M(300), 'mineral')], ['vert', 'orange'], 'on divise par le total réel');
/* on compare à la ration de base : une base déjà basse en foin n'allume rien, une mélangeuse pire oui */
const R2 = R.map(x => x.cle === 'foin' ? {...x, kgMS: 1.2} : x); egal([Q.evaluer(D.melangeusePleine(R2).lignes, R2).etat, etat(Q.evaluer(D.melangeusePleine(R2).lignes.map(x => x.cle === 'foin' ? {...x, kg: x.kg * 0.8} : x), R2), 'fibre')], ['vert', 'rouge'], 'base basse en foin');
/* remplacements */
r = Q.evaluer(D.ilMenManque(D.melangeusePleine(R), {cle: 'plemy', kg: 1000, choix: 'remplacer'}).lignes, R); egal(r.etat, 'vert', 'maïs remplacé par l\'autre maïs : vert');
r = Q.evaluer(D.ilMenManque(D.melangeusePleine(R), {cle: 'foin', kg: 0, choix: 'remplacer'}, {autres: [{cle: 'paille', nom: 'Paille de blé', ms: 88}]}).lignes, R); egal(r.etat, 'vert', 'paille à la place du foin : la fibre y est');
r = Q.evaluer(D.ilMenManque(D.melangeusePleine(R), {cle: 'mineral', kg: 0, choix: 'enregistrer'}).lignes, R); egal([r.etat, etat(r, 'mineral')], ['rouge', 'rouge'], 'pas de minéral : rouge');
/* on ne sait pas : aucune couleur */
egal([Q.evaluer([], R).code, Q.evaluer([{cle: 'x', nom: 'Betterave', kg: 100}], R).code, Q.evaluer([{cle: 'foin', kg: 'abc'}], R).code, Q.evaluer(mel({}), []).code, Q.evaluer(mel({}), [{cle: 'a', nom: 'Foin', ms: 0, kgMS: 2}]).code], ['VIDE', 'MS', 'KG', 'RATION', 'RATION'], 'illisible : pas de couleur');
/* réglages de Kevin */
egal(Q.reglages(null), Q.REGLAGES, 'défauts'); const lu = {[Q.CLES.fibre]: '1,8 ; 1,2', [Q.CLES.orge]: '2;1', [Q.CLES.mineralManque2j]: '8', [Q.CLES.maisPct]: 'abc'}, S = Q.reglages(k => lu[k]);
egal([S.fibre, S.orge, S.mineralManque2j, S.maisPct, S.soja], [[1.8, 1.2], [0.5, 1], 8, [55, 58], [0.5, 1]], 'réglages lus ; à l\'envers ou illisible : le défaut');
egal([E({foin: 1.7}).etat, E({foin: 1.7}, {reglages: S}).etat], ['vert', 'orange'], 'seuil changé par Kevin');
/* navigateur, dans les deux ordres de chargement */
[['ration_depart', 'equilibre'], ['equilibre', 'ration_depart']].forEach(o => { const w = {}; w.window = w; vm.createContext(w); o.forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'calculs', f + '.js'), 'utf8'), w)); egal(w.ARVORIK.calculs.equilibre.evaluer(mel({}), R).etat, 'vert', 'navigateur : ' + o); });
console.log('equilibre_test : ' + n + ' vérifications OK');
