/* v0.6.8 – Auge 6 h : la consigne affichée suit deciderLot (modules/refus.js). Toutes les combinaisons reste × chauffe × lot.
   Usage : node tests/auge_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let n = 0, ko = 0; const ok = (c, m) => { if (c) n++; else ko++; if (!c || !/^·/.test(m)) console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const charger = l => { const w = {}; const G = {window: w, console, Date, setTimeout, document: {addEventListener() {}, dispatchEvent() {}}, CustomEvent: function () {}}; vm.createContext(G);
  l.forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'modules', f), 'utf8'), G)); return w.ARVORIK; };
const A = charger(['refus.js', 'auge.js']), M = A.modules.auge, R = A.modules.refus;
const jours = [undefined, {lots: {VL_BREHAND: {grattage: {jours: 9, sur7: 0}}, PREPA: {grattage: {jours: 9, sur7: 0}}}}];
let combinaisons = 0;
R.LOTS.forEach(L => Object.keys(M.RESTES).forEach(reste => ['oui', 'non'].forEach(chauffe => jours.forEach(jour => {
  const k = M.consigneAuge(reste, chauffe, {lot: L.code, jour}), nom = `· ${L.code} ${reste} chauffe=${chauffe}`; combinaisons++;
  const d = R.deciderLot({resteMin: M.RESTES[reste].min, kg: null, chauffe, paille: 'non', mangeable: 'oui', lotCode: L.code, nomLot: L.nom, maintenant: new Date()}, R.reglagesDe(null), jour);
  ok(k.titre === d.consigne && k.detail === d.detail && k.couleur === d.couleur && k.notee === d.consigneNotee, nom + ' : même consigne que l\'écran Refus');
  if (chauffe === 'oui') {
    ok(!k.repousser && /^Jette tout/.test(k.titre) && !/repouss/i.test(k.titre + k.detail), nom + ' : tout jeter, jamais « repousser »');
    ok(!['VL_BREHAND', 'PREPA'].includes(L.code) || /lame orange/.test(k.titre + k.detail), nom + ' : lame orange (VL et prépa)');
  } else ok(k.repousser === ['beaucoup', 'plus'].includes(reste), nom + ' : « Tu peux repousser » seulement s\'il en reste beaucoup ou plus');
}))));
ok(combinaisons === 80 && ko === 0, `${combinaisons} combinaisons reste × chauffe × lot × grattage`);
ok(M.consigneAuge('peu', '') === null && M.consigneAuge('', 'non') === null, 'pas de consigne sans les deux réponses');
const seul = charger(['auge.js']).modules.auge.consigneAuge('beaucoup', 'oui');
ok(!seul.repousser && /ne repousse rien/.test(seul.detail), 'règle des refus absente : « Demande à Kevin », ne repousse rien');
const gs = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Refus.gs'), 'utf8'), G = {}; vm.createContext(G); vm.runInContext(gs, G);
ok(JSON.stringify(vm.runInContext('AUGE_RESTES', G)) === JSON.stringify(Object.fromEntries(Object.entries(M.RESTES).map(([k, v]) => [k, v.min]))), 'mêmes minutes sur le téléphone et sur le serveur');
console.log(`auge_test : ${n} OK, ${ko} échec(s)`); process.exit(ko ? 1 : 0);
