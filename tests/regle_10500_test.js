/* v0.6.4 (Kevin, 25/12/2026) – LA RÈGLE DES 10 500 KG. Usage : node tests/regle_10500_test.js
   Trop d'un aliment : on garde les proportions, le reste monte, 10 500 kg au plus ; petit écart ou manque : rien ne bouge.
   Cas a à e : mélangeuse du 22/12 (cahier des charges, test 3), chiffres attendus à 1 kg près. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const c = {localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console}; c.window = c; vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'modules', 'melangeuse.js'), 'utf8'), c, {filename: 'melangeuse.js'});
const M = c.ARVORIK.modules.melangeuse, s = M.reglagesDe(null);
let ok = 0;
const egal = (a, b, m) => { assert.strictEqual(a, b, m); ok++; }, vrai = (x, m) => { assert.ok(x, m); ok++; };
const proche = (a, b, m) => { assert.ok(Math.abs(a - b) <= 1, `${m} : ${a} au lieu de ${b}`); ok++; };

const NOMS = {foin: 'Foin broyé', orge: 'Orge-farine', mineral: 'Minéral', herbe: 'Herbe silo 2', soja: 'Dual Soy', plemy: 'Maïs Plémy', silo4: 'Maïs silo 4'};
const PLAN = {foin: 358, orge: 164, mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327};
const CLES = Object.keys(PLAN), base = CLES.map(k => PLAN[k]);
const T = {calcul: 'appli', plafondMax: 10500, lignes: CLES.map(k => ({aliment: NOMS[k], cible: PLAN[k]}))};
/* pesées [[aliment, kg], …] dans l'ordre réel → {foin: cible, …, r: résultat complet} */
function calcul(pesees, t = T, b = base, cles = CLES) {
  const lignes = cles.map(() => null);
  pesees.forEach(([k, net], n) => { lignes[cles.indexOf(k)] = {net, seq: n + 1}; });
  const r = M.compenser(t, {lignes}, b, s), o = {r}; cles.forEach((k, i) => { o[k] = r.cibles[i]; });
  return o;
}
const verifier = (nom, o, attendu, total) => {
  Object.keys(attendu).forEach(k => proche(o[k], attendu[k], `${nom}, ${NOMS[k]}`)); proche(o.r.total, total, nom + ', total');
  console.log(`${nom} : ${Object.keys(attendu).map(k => k + ' ' + Math.round(o[k]) + '/' + attendu[k]).join(', ')}, total ${Math.round(o.r.total)}/${total}`);
};
egal(base.reduce((x, y) => x + y, 0), 10000, 'plan de départ'); egal(s.capMax, 10500, 'plafond par défaut');

/* a. trop d'orge */
const A = [['foin', 360], ['orge', 235]];
let o = calcul(A);
verifier('a', o, {mineral: 329, herbe: 3081, soja: 700, plemy: 3363, silo4: 2432}, 10500);
egal(o.r.equilibre, 'impossible', 'a : équilibre pas possible'); vrai(!o.r.appelle, 'a : pas « Appelle Kevin »'); proche(o.r.besoin / 100, 143.3, 'a : il faudrait environ 14 330 kg');
/* b. des manques ensuite : le silo 4 ne rattrape rien */
const B = A.concat([['mineral', 255], ['herbe', 3000], ['plemy', 3350], ['soja', 650]]);
o = calcul(B); verifier('b', o, {silo4: 2432}, 10282);
['herbe', 'soja', 'plemy', 'silo4'].forEach(k => proche(calcul(B.slice(0, 3))[k], calcul(A)[k], 'b : minéral manquant, ' + k + ' ne bouge pas'));
/* c. orge corrigée à 164 (juste après a) : cibles de départ */
o = calcul([['foin', 360], ['orge', 164]]);
verifier('c', o, {mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327}, 10002); egal(o.r.equilibre, 'possible', 'c : équilibre possible'); egal(o.r.trop.length, 0, 'c : plus de trop');
/* c bis. corrigée après b : le Plémy (3 350) est alors le « trop » (3 218 prévus) ; le silo 4 le suit */
o = calcul(B.map(x => x[0] === 'orge' ? ['orge', 164] : x)); verifier('c bis', o, {silo4: 2327 * 3350 / 3218}, 360 + 164 + 255 + 3000 + 3350 + 650 + 2327 * 3350 / 3218);
/* d. le soja chargé avant l'orge ne bouge pas */
o = calcul([['foin', 360], ['soja', 670], ['orge', 235]]); verifier('d', o, {mineral: 330, herbe: 3091, soja: 670, plemy: 3374, silo4: 2440}, 10500);
/* e. petit écart : noté, aucun kilo ne bouge */
o = calcul([['foin', 360], ['orge', 170]]); verifier('e', o, {mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327}, 10008);
CLES.forEach((k, i) => egal(o[k], base[i], 'e : ' + k + ' exactement le plan'));

/* équilibre possible : le reste monte tout seul, même proportion */
const T2 = Object.assign({}, T, {lignes: CLES.map(k => ({aliment: NOMS[k], cible: PLAN[k] / 2}))}), b2 = base.map(x => x / 2);
o = calcul([['orge', 98]], T2, b2); proche(o.silo4, 1163.5 * 98 / 82, 'mélangeuse de 5 t : même proportion'); egal(o.r.equilibre, 'possible'); egal(o.r.plafond, false);
/* deux « trop » : les cibles suivent le dernier, jamais plus de 10 500 ; pas de rattrapage */
o = calcul(A.concat([['mineral', 255], ['herbe', 3300]])); vrai(o.r.total <= 10500.5, 'deux trop : 10 500 au plus'); proche(o.silo4, 2327 * (10500 - 360 - 235 - 255 - 3300) / (670 + 3218 + 2327), 'deux trop : proportions gardées');
/* très gros trop : jamais sous le plan de départ, « Appelle Kevin » */
o = calcul([['foin', 360], ['orge', 164], ['mineral', 315], ['herbe', 2950], ['soja', 670], ['plemy', 4718]]);
egal(o.silo4, 2327, 'Plémy + 1 500 : le silo 4 reste au plan'); vrai(o.r.appelle, 'Plémy + 1 500 : « Appelle Kevin »'); proche(o.r.total, 11504, 'Plémy + 1 500 : total');
o = calcul([['plemy', 4718]]); vrai(o.r.appelle && CLES.every((k, i) => k === 'plemy' || o[k] === base[i]), 'Plémy + 1 500 en premier : le reste au plan de départ');
/* dernier aliment : plus rien à monter */
o = calcul(CLES.map(k => [k, k === 'silo4' ? 2500 : PLAN[k]])); vrai(!o.r.appelle && o.r.equilibre === 'possible' && o.r.kr === 1, 'dernier aliment + 173 : noté');
o = calcul(CLES.map(k => [k, k === 'silo4' ? 3000 : PLAN[k]])); vrai(o.r.appelle, 'dernier aliment + 673 : 10 673 kg, « Appelle Kevin »');
/* chargement de la v0.6.3 (pesées sans rang) : l'ordre de la liste */
const vieux = M.compenser(T, {lignes: [{net: 360, cible: 358}, {net: 235, cible: 164}, null, null, null, null, null]}, base, s); proche(vieux.cibles[2], 329, 'sans rang : ordre de la liste');
/* une tournée pas calculée par l'appli (prémix, Plémy) : rien ne bouge */
egal(M.compenser(Object.assign({}, T, {calcul: undefined}), {lignes: [{net: 900}, null, null, null, null, null, null]}, base, s).cibles[3], 2948, 'autre tournée : rien recalculé');

/* tolérance : le % ou 10 kg pour les vaches ; ± 5 % sans plancher pour les additifs */
const tol = (l, x, t = T) => Math.round(M.toleranceKg(t, l, x, s) * 10) / 10;
egal(tol({aliment: 'Orge-farine'}, 164), 10); egal(tol({aliment: 'Maïs Plémy'}, 3218), 64.4); egal(tol({aliment: 'Paille'}, 40), 10);
egal(tol({aliment: 'ZeoBooster'}, 10), 0.5, 'ZeoBooster : un sac oublié se voit'); egal(tol({aliment: 'Sel', lot: 'PREPA'}, 150), 7.5, 'additif d\'un lot : ± 5 %');
egal(tol({aliment: 'Foin'}, 200, {lots: ['GEN_HANGAR']}), 4, 'autres lots : le % seulement');
console.log('regle_10500_test : ' + ok + ' vérifications OK');
