/* v0.5.9 – planificateur des mélangeuses VL sur la semaine (fonction pure mel_planifier_ de Melangeuse.gs).
   Valeurs FICTIVES proches du cas de Kevin du 12/12 : 545 kg/h (marge comprise), 10 500 kg par mélangeuse,
   lundi / mercredi / vendredi = 1 seule mélangeuse VL, part prépa tous les 2 jours. Usage : node tests/melangeuse_planning_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ctx = {console}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Melangeuse.gs'), 'utf8'), ctx, {filename: 'Melangeuse.gs'});
let ok = 0; const vrai = (c, m) => { assert.ok(c, m); ok++; };
const H = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
/* dimanche 13/12, 7 h 00 : la ration de la veille tient jusqu'à 11 h (4 h de ration) */
const premix = [false, true, false, true, false, true, false, false, true];   // dim, lun, mar, mer, jeu, ven, sam, dim, lun
const jours = premix.map((p, d) => ({date: 'J' + d, premix: p, maxMel: 2, heures1: [H('09:30'), H('10:30'), H('11:30')], heures2: [H('09:30'), H('10:30')], prepaKg: d % 2 === 0 ? 498 : 0}));
jours[0].heures1 = [H('09:30'), H('10:30')]; jours[0].heures2 = [H('09:30'), H('10:30')];
const C = 545, t0 = H('07:00'), stock0 = 4 * C;
let r = JSON.parse(JSON.stringify(vm.runInContext(`mel_planifier_(${JSON.stringify({t0, stock0, C, cap: 10500, compte: 7, jours})})`, ctx)));
console.log(r.jours.map(j => `${j.date} ${j.nb} mél. ${Math.floor(j.heure / 60)}h${String(j.heure % 60).padStart(2, '0')} reste ${j.resteH} h → ${j.mels.join(' + ')} (prépa ${j.prepaKg})`).join('\n'));
vrai(r.ok, 'planning possible');
vrai(r.nbSemaine === 9, '9 mélangeuses sur 7 jours (minimum : 7 × 13 080 kg ÷ 10 500) : ' + r.nbSemaine);
vrai(r.jours.every(j => !j.premix || j.nb === 1), 'lundi, mercredi, vendredi : une seule mélangeuse');
vrai(r.jours.every(j => j.mels.every(m => m <= 10500)), 'jamais plus de 10 500 kg par mélangeuse');
vrai(r.jours.every(j => j.resteH === null || j.resteH >= -0.01), 'l\'auge n\'est jamais vide avant une distribution');
vrai(r.jours.slice(1, 8).every(j => j.resteH <= 16), 'au plus ~14 h de vieille ration à l\'auge : ' + r.jours.map(j => j.resteH).join(', '));
vrai(r.jours[0].nb === 2, 'dimanche : 2 mélangeuses (il ne reste que 4 h)');
vrai(r.jours[0].mels[0] === 10500, 'la 1re mélangeuse est pleine (avec la prépa)');
vrai(r.jours.filter((j, i) => i < 7 && j.prepaKg > 0).length === 4, 'part prépa les jours pairs (tous les 2 jours)');
/* tous les jours à 1 mélangeuse distribuent tard, à 2 tôt (moins de vieille ration) */
const sum = r.jours.slice(0, 7).reduce((a, j) => a + j.mels.reduce((x, y) => x + y, 0), 0);
vrai(sum >= 7 * 24 * C * 0.9, 'assez de ration distribuée sur la semaine : ' + sum);
/* + 1 h donnée par Kevin aujourd'hui : la ration du jour augmente de 545 kg, le reste de la semaine en tient compte */
const j2 = JSON.parse(JSON.stringify(jours)); j2[0].ajoutKg = C;
const r2 = JSON.parse(JSON.stringify(vm.runInContext(`mel_planifier_(${JSON.stringify({t0, stock0, C, cap: 10500, compte: 7, jours: j2})})`, ctx)));
const tot0 = x => x.jours[0].mels.reduce((a, b) => a + b, 0);
vrai(Math.abs(tot0(r2) - tot0(r) - C) <= 2 || tot0(r2) === 21000, '+1 h : +545 kg aujourd\'hui (' + tot0(r) + ' → ' + tot0(r2) + ')');
/* une mélangeuse déjà faite aujourd'hui (deja = 1) : on n'en reprogramme qu'une de plus au plus */
const j3 = JSON.parse(JSON.stringify(jours)); j3[0].deja = 1; j3[0].heuresSuite = [H('10:30')];
const r3 = JSON.parse(JSON.stringify(vm.runInContext(`mel_planifier_(${JSON.stringify({t0: H('10:00'), stock0: 10000, C, cap: 10500, compte: 7, jours: j3})})`, ctx)));
vrai(r3.jours[0].nb >= 1 && r3.jours[0].mels.length === r3.jours[0].nb - 1, 'mélangeuse déjà faite comptée : ' + JSON.stringify(r3.jours[0]));
/* impossible (auge déjà vide, 1 mélangeuse au plus) : le planning le dit */
const j4 = jours.map(j => Object.assign({}, j, {premix: true}));
const r4 = JSON.parse(JSON.stringify(vm.runInContext(`mel_planifier_(${JSON.stringify({t0, stock0: 0, C: 900, cap: 10500, compte: 7, jours: j4})})`, ctx)));
vrai(!r4.ok && r4.avert.length, 'pas assez de mélangeuses possibles : avertissement');
/* auge déjà vide à 7 h (refus « plus rien ») : on ne peut plus rien y faire avant 9 h 30 ; le reste de la semaine reste au minimum, avec un avertissement */
const r5 = JSON.parse(JSON.stringify(vm.runInContext(`mel_planifier_(${JSON.stringify({t0, stock0: 0, C, cap: 10500, compte: 7, jours})})`, ctx)));
console.log('auge vide :', r5.nbSemaine, 'mél.', r5.avert.join(' | '));
vrai(r5.nbSemaine <= 10, 'auge vide le matin : pas de mélangeuses pleines partout (' + r5.nbSemaine + ')');
vrai(r5.avert.some(a => /Auge vide vers 07:00/.test(a)), 'avertissement « auge vide vers 07:00 »');
vrai(!r5.avert.some(a => /Même avec 2/.test(a)), 'pas de planning « tout plein »');
console.log(`melangeuse_planning_test : ${ok} vérifications OK`);
