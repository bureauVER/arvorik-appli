/* v0.6.7 – Un chiffre n'est montré que s'il est sûr : la règle des 4 cas. Usage : node tests/lecture_v066_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const c = {localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console}; c.window = c; vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'modules', 'melangeuse.js'), 'utf8'), c, {filename: 'melangeuse.js'});
const M = c.ARVORIK.modules.melangeuse;
let ok = 0;
const cas = (nom, lu, prevu, l2, prec, attendu) => {
  const r = M.choisirLecture(lu, prevu, l2, prec);
  assert.deepStrictEqual([r.cas, r.montre, r.garde, !!r.verif], attendu, nom); ok++;
};
const lu = (nombre, confiance) => ({nombre, confiance});
/* A : 80 ou plus, à moins de 25 % (10 kg au moins) : montré et gardé, sans 2e lecteur */
cas('360 pour 358', lu(360, 95), 358, undefined, null, ['A', true, true, false]);
cas('confiance 80 tout juste', lu(360, 80), 358, undefined, null, ['A', true, true, false]);
cas('confiance 79', lu(360, 79), 358, undefined, null, ['B', false, false, true]);
cas('25 % tout juste', lu(125, 99), 100, undefined, null, ['A', true, true, false]);
cas('au-delà de 25 %', lu(130, 99), 100, undefined, null, ['B', false, false, true]);
cas('petit poids : 10 kg permis', lu(20, 99), 10, undefined, null, ['A', true, true, false]);
cas('petit poids : 15 kg de trop', lu(25, 99), 10, undefined, null, ['B', false, false, true]);
cas('pas de poids prévu', lu(360, 99), 0, undefined, null, ['B', false, false, true]);
/* B : les deux lecteurs d'accord */
cas('orge 235 pour 164, d\'accord', lu(235, 97), 164, {nombre: 235}, null, ['B', true, true, false]);
/* C : pas d'accord, un seul lit, pas lu */
cas('pas d\'accord', lu(235, 97), 164, {nombre: 285}, 235, ['C', false, false, false]);
cas('le 2e ne lit pas', lu(235, 97), 164, {nombre: null}, 235, ['C', false, false, false]);
cas('pas d\'accord, même proche du prévu', lu(360, 99), 358, {nombre: 350}, null, ['C', false, false, false]);
cas('pas lu', lu(null, 0), 358, undefined, null, ['C', false, false, false]); cas('rien', null, 358, 'absent', 360, ['C', false, false, false]);
/* D : pas de 2e lecteur : 2 photos pareilles, montré, jamais gardé tout seul */
cas('sans réseau, 1re photo', lu(235, 97), 164, 'absent', null, ['D', false, false, false]);
cas('sans réseau, 2 pareilles', lu(235, 97), 164, 'absent', 235, ['D', true, false, false]);
cas('sans réseau, 2 différentes', lu(235, 97), 164, 'absent', 285, ['D', false, false, false]);
cas('sans réseau, cas normal', lu(360, 97), 358, 'absent', null, ['A', true, true, false]);
/* le lecteur du téléphone ne reçoit plus le poids prévu */
const js = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
assert.ok(!/opts\.attendu/.test(js('lecture7.js'))); assert.ok(!/attendu/.test(/async function lire7[\s\S]*?\n}/.exec(js('app.js'))[0])); ok += 2;
console.log(`lecture_v066_test : ${ok} vérifications OK`);
