/* Lot 3 – moteur des autres mélangeuses (génisses, taries, box 2, Plémy). Usage : node tests/ration_lots_test.js
   Le dépôt est public : recettes INVENTÉES. Seuls les effectifs, les totaux et les parts du test 4 (cahier des charges, 23/12) sont repris. Les vrais cas se rejouent hors du dépôt.
   Chaque attendu est recalculé par un 2e chemin : celui des formules de la feuille (kilos bruts par animal, puis parts), pas celui du moteur. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const D = require('../calculs/ration_lots.js'), FICHIER = path.join(__dirname, '..', 'calculs', 'ration_lots.js');
let n = 0;
const vrai = (x, m) => { assert.ok(x, m); n++; }, egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const proche = (a, b, t, m) => { assert.ok(Math.abs(a - b) <= t, `${m} : ${a} au lieu de ${b}`); n++; };
const kg = (p, c) => { const l = p.lignes.find(x => x.cle === c); return l ? l.kg : 0; }, lot = (p, c) => p.lots.find(l => l.code === c), dit = (p, re) => p.messages.some(m => re.test(m));

/* ---------- 2e chemin : les cases de la feuille ----------
   % MS du mélange = 1 ÷ Σ(part ÷ MS) ; prémix du lot = animaux × (kgMS ÷ %MS) × jours × 24j ÷ (24j + refus) ; aliment = total × %MS × part ÷ MS */
function feuille(rec, lots, jours) {
  const S = rec.reduce((a, r) => a + r.part, 0); let inv = 0; for (const r of rec) inv += (r.part / S) * (100 / r.ms);
  const taux = 1 / inv, F = {}; let total = 0;
  for (const l of lots) { const brut = l.kgMS / taux, h = 24 * jours; F[l.code] = l.animaux * brut * jours * (h / (h + (l.refusH || 0))); total += F[l.code]; }
  const al = {}; for (const r of rec) al[r.cle] = total * taux * (r.part / S) / (r.ms / 100);
  return {lots: F, total, al, taux};
}
const REC = [{cle: 'mais', nom: 'Maïs silo 4', ms: 39.6, part: 35}, {cle: 'herbe', nom: 'Herbe silo 2', ms: 20, part: 15}, {cle: 'min', nom: 'Minéral taries', ms: 95, part: 2},
  {cle: 'soja', nom: 'Soja', ms: 88, part: 13}, {cle: 'foin', nom: 'Foin broyé', ms: 88, part: 30}, {cle: 'paille', nom: 'Paille broyée', ms: 88, part: 5}];
const HANG = {code: 'GEN_HANGAR', animaux: 50, kgMS: 9}, MAG = {code: 'TAR_MAGUELO', animaux: 20, kgMS: 11}, B2 = {code: 'TAR_BOX2', animaux: 6}, PAILLE = {lot: 'TAR_MAGUELO', cle: 'paille', nom: 'Paille broyée', ms: 88, kgAnimalJour: 2};
const comparer = (nom, p, f, codes) => {
  vrai(p.ok, nom + ' : ' + p.message); Object.keys(f.al).forEach(c => proche(kg(p, c), f.al[c], 0.51, nom + ', ' + c)); proche(p.total, f.total, 3, nom + ', total');
  (codes || []).forEach(c => proche(lot(p, c).kg, f.lots[c], 2.5, nom + ', ' + c)); egal(Math.round(p.lignes.reduce((a, l) => a + l.kg, 0) * 10) / 10, p.total, nom + ' : total = somme des lignes');
};

/* ---------- 1. hangar + Maguelo + box 2 ---------- */
let p = D.premix(REC, [MAG, HANG, B2], {jours: 2, prepaBox: [3]}), f = feuille(REC, [HANG, MAG, {code: 'TAR_BOX2', animaux: 6, kgMS: 11}], 2);
comparer('prémix, 3 lots', p, f, ['GEN_HANGAR', 'TAR_MAGUELO', 'TAR_BOX2']);
egal([p.pret, p.volume.alerte, p.conseil, p.messages], [true, false, null, []], 'rien à signaler');
egal(p.etapes.map(e => e.code), ['GEN_HANGAR', 'TAR_BOX2', 'TAR_MAGUELO'], 'ordre de la tournée'); egal(p.etapes.map(e => !!e.reste), [false, false, true], 'Maguelo prend le reste');
egal(p.lots.reduce((a, l) => a + l.kg, 0), p.total, 'les lots font le total'); p.lots.forEach(l => proche(l.kgMSAnimalJour, l.kgMS, 0.02, 'kg de matière sèche par animal, ' + l.code));
p.lots.forEach(l => proche(l.aliments.reduce((a, x) => a + x.kg, 0), l.kg, 0.4, 'aliments du lot ' + l.code)); REC.forEach(r => proche(p.lots.reduce((a, l) => a + l.aliments.find(x => x.cle === r.cle).kg, 0), kg(p, r.cle), 0.2, 'aliment par lot : ' + r.cle));
egal([lot(p, 'TAR_BOX2').kgMS, lot(p, 'TAR_BOX2').commeMaguelo], [11, true], 'box 2 : la ration de Maguelo'); proche(lot(p, 'TAR_BOX2').kgAnimalJour, lot(p, 'TAR_MAGUELO').kgAnimalJour, 0.1, 'box 2 et Maguelo : autant par vache');

/* ---------- 2. durée, refus ---------- */
const o67 = {distribution: '2026-12-23T15:00', fin: '2026-12-26T10:00', prepaBox: [3]}; p = D.premix(REC, [HANG, MAG], o67); egal([p.heures, p.fin], [67, '2026-12-26T10:00']); comparer('67 heures', p, feuille(REC, [HANG, MAG], 67 / 24), ['GEN_HANGAR']);
egal(D.premix(REC, [HANG], {heures: 48}).total, D.premix(REC, [HANG], {jours: 2}).total, 'heures = jours');
const R10 = Object.assign({refusH: 10}, HANG); comparer('refus, comme la feuille', D.premix(REC, [R10, MAG], {jours: 2}), feuille(REC, [R10, MAG], 2), ['GEN_HANGAR', 'TAR_MAGUELO']);
proche(D.premix(REC, [R10], {jours: 2, refusMode: 'heures'}).total, feuille(REC, [HANG], 38 / 24).total, 2, 'refus en heures : 48 − 10 = 38 h'); egal(D.premix(REC, [Object.assign({}, HANG, {refusH: 60})], {jours: 2, refusMode: 'heures'}).code, 'RIEN', 'assez de reste');

/* ---------- 3. paille après le hangar ---------- */
p = D.premix(REC, [HANG, MAG, B2], {jours: 2, ajouts: [PAILLE], prepaBox: [3]}); egal(p.total, D.premix(REC, [HANG, MAG, B2], {jours: 2, prepaBox: [3]}).total, 'paille en plus : le mélange ne change pas');
egal(p.ajouts.map(a => a.kg), [2 * 26 * 2], 'paille : 2 kg × 26 vaches × 2 jours'); egal(p.etapes.map(e => e.type + ' ' + (e.code || e.cle)), ['distribuer GEN_HANGAR', 'ajouter paille', 'distribuer TAR_BOX2', 'distribuer TAR_MAGUELO'], 'le hangar d\'abord, puis la paille');
egal(Math.round(p.lots.reduce((a, l) => a + l.kg, 0) * 10) / 10, Math.round((p.total + 104) * 10) / 10, 'tout est distribué'); proche(lot(p, 'TAR_MAGUELO').kgMSAnimalJour, 11 + 1.76, 0.03, 'en plus : 11 + 1,76 kg'); proche(lot(p, 'GEN_HANGAR').kgMSAnimalJour, 9, 0.02, 'hangar : pas de paille en plus');
p = D.premix(REC, [HANG, MAG], {jours: 2, ajouts: [Object.assign({compris: true}, PAILLE)]}); proche(lot(p, 'TAR_MAGUELO').kgMSAnimalJour, 11, 0.02, 'comprise : 11 kg en tout'); proche(p.total, feuille(REC, [HANG, {code: 'TAR_MAGUELO', animaux: 20, kgMS: 11 - 1.76}], 2).total, 3, 'comprise : moins de mélange');
p = D.premix(REC, [HANG, MAG, B2], {jours: 1, prepaBox: [3], ajouts: [{lot: 'PREPA', cle: 'zeo', nom: 'ZeoBooster', kgAnimalJour: 1.6}, {lot: 'TAR_BOX2', cle: 'zeo', nom: 'ZeoBooster', ms: 90, kgAnimalJour: 1.6}]}); egal([p.ajouts, p.ajoutsIgnores.length, p.etapes.length], [[], 2, 3], 'jamais de ZeoBooster au box 2'); vrai(dit(p, /ZeoBooster : pas mis/), 'et c\'est dit');
egal(D.premix(REC, [HANG, MAG], {jours: 1, ajouts: [Object.assign({}, PAILLE, {lot: 'PREPA'})]}).ajoutsIgnores.length, 1, 'paille de la prépa : pas ici');
{ const q = D.premix(REC, [MAG, {code: 'TAR_BOX2', animaux: 6, kgMS: 8}], {jours: 2, ajouts: [PAILLE], prepaBox: [3]}); proche(lot(q, 'TAR_BOX2').kgMSAnimalJour, 8 + 1.76, 0.03, 'box 2 à 8 kg, choisi par Kevin : paille comptée dans le partage'); proche(lot(q, 'TAR_MAGUELO').kgMSAnimalJour, 11 + 1.76, 0.03, 'Maguelo à côté'); }
egal([D.premix(REC, [HANG], {jours: 1, ajouts: [PAILLE]}).ajouts, D.premix(REC, [HANG, MAG], {jours: 1, ajouts: [Object.assign({}, PAILLE, {ms: ''})]}).code, D.premix(REC, [HANG, MAG], {jours: 1, ajouts: [Object.assign({}, PAILLE, {kgAnimalJour: 20, compris: true})]}).code], [[], 'MS', 'AJOUT']);

/* ---------- 4. box 2 : jamais compté deux fois ---------- */
p = D.premix(REC, [MAG, B2], {jours: 1, prepaBox: [2, 3]}); egal([p.box2EnDouble, p.appelle], [true, true]); vrai(dit(p, /compté deux fois/), 'box 2 en double : dit'); vrai(dit(D.premix(REC, [MAG, B2], {jours: 1}), /vérifie/), 'on ne sait pas : à vérifier');
egal([D.premix(REC, [MAG, B2], {jours: 1, prepaBox: [3]}).box2EnDouble, D.premix(REC, [MAG], {jours: 1, prepaBox: [2, 3]}).box2EnDouble], [false, false]); egal(D.premix(REC, [MAG, {code: 'PREPA', animaux: 6, kgMS: 10}], {jours: 1}).code, 'LOT', 'box 3 : pas dans cette mélangeuse');
egal(D.premix(REC, [B2], {jours: 1}).code, 'KGMS', 'box 2 seul, sans kilos dits : on demande');

/* ---------- 5. volume : test 4 du cahier des charges ---------- */
const vol = (total, fibre) => D.alerteVolume([{nom: 'Foin broyé en big', kg: fibre * 0.7}, {nom: 'Paille broyée', kg: fibre * 0.3}, {nom: 'Maïs silo 4', kg: total - fibre}]);
[[7894, 2151, 12196, true, '23/12, « elle est pleine »'], [8583, 1545, 11673, false, '11/12'], [5520, 1465, 8450, false, '09/12']].forEach(([t, x, i, a, m]) => { egal([vol(t, x).indice, vol(t, x).alerte], [i, a], m); egal(t + x + x, i, m + ' : à la main'); });
egal([vol(9700, 1000).alerte, vol(9701, 1000).alerte], [false, true], '11 700 juste : pas d\'alerte');
/* le même cas par le moteur : une recette inventée qui donne les mêmes totaux (matières sèches toutes à 50 %, foin et paille = 2 151 / 7 894 du mélange), 96 × 10, 32 × 12, 9 vaches, 67 h */
{ const fib = 2151 / 7894, rec = [{cle: 'm', nom: 'Maïs silo 4', part: 1 - fib}, {cle: 'f', nom: 'Foin broyé', part: fib * 0.75}, {cle: 'p', nom: 'Paille broyée', part: fib * 0.25}], MS = (96 * 10 + 41 * 12) * 67 / 24; rec.forEach(r => { r.ms = MS / 78.94; });
  const L = [{code: 'GEN_HANGAR', animaux: 96, kgMS: 10}, {code: 'TAR_MAGUELO', animaux: 32, kgMS: 12}, {code: 'TAR_BOX2', animaux: 9}]; p = D.premix(rec, L, o67);
  proche(p.total, 7894, 1, '23/12 : total'); proche(p.volume.indice, 12196, 3, '23/12 : volume'); egal([p.volume.alerte, p.pret, p.conseil.melangeuses], [true, true, 2], '23/12 : L\'ALERTE SORT, sans bloquer'); vrai(dit(p, /Trop de volume/) && dit(p, /2 mélangeuses/), '23/12 : dit avant de charger');
  [['GEN_HANGAR', 5219], ['TAR_BOX2', 587], ['TAR_MAGUELO', 2088]].forEach(x => proche(lot(p, x[0]).kg, x[1], 1.5, '23/12 : part ' + x[0]));
  egal(D.premix(rec, L, Object.assign({}, o67, {fin: undefined, heures: p.conseil.heuresMax})).volume.alerte, false, 'la durée conseillée passe'); proche(p.conseil.heuresMax, 67 * 11700 / 12196, 0.51, 'durée conseillée');
  const d = D.partager(p, 2); egal([d.n, d.volume.alerte, d.pret], [2, false, true]); proche(d.total, p.total, 2, '2 mélangeuses : même total');
  console.log(`test 4, 23/12 : ${p.total} kg, volume ${p.volume.indice} → ${p.messages.join(' ')}`); }
p = D.premix([{cle: 'm', nom: 'Maïs silo 4', ms: 40, part: 95}, {cle: 'f', nom: 'Foin', ms: 88, part: 5}], [MAG], {jours: 9, ajouts: [Object.assign({}, PAILLE, {kgAnimalJour: 14})]}); egal([p.volume.quand, p.volume.alerte, D.alerteVolume(p.lignes).alerte], ['après la paille', true, false], 'volume regardé aussi après la paille');
proche(p.volume.indice, p.total + 2 * kg(p, 'f') + 3 * 14 * 20 * 9, 1, 'volume après la paille');

/* ---------- 6. 10 000 kg au plus ---------- */
p = D.premix(REC, [HANG, MAG], {jours: 8}); egal([p.pret, p.poids.plafond, dit(p, /Trop lourd/)], [false, 10000, true]); proche(p.total, feuille(REC, [HANG, MAG], 8).total, 3, 'rien n\'est réduit en cachette'); const cp = D.partager(p, p.conseil.melangeuses); vrai(cp.pret && !cp.volume.alerte, 'le nombre conseillé passe');
proche(D.partager(D.premix(REC, [R10, MAG], {jours: 2}), 2).total, D.premix(REC, [R10, MAG], {jours: 2}).total, 2, 'partager : les refus ne sont comptés qu\'une fois');

/* ---------- 7. Plémy ---------- */
const RP = [{cle: 'foinP', nom: 'Foin de RGI', ms: 84, part: 50}, {cle: 'conc', nom: 'Concentré génisses', ms: 88, part: 10}, {cle: 'plemy', nom: 'Maïs Plémy', ms: 35.8, part: 40}];
p = D.plemy(RP, {animaux: 40, kgMS: 11}, {distribution: '2026-12-23T11:00', fin: '2026-12-26T09:00'}); comparer('Plémy', p, feuille(RP, [{code: 'GEN_PLEMY', animaux: 40, kgMS: 11}], 70 / 24), ['GEN_PLEMY']); egal([p.etapes, p.volume.alerte], [[{type: 'distribuer', code: 'GEN_PLEMY', nom: 'Génisses Plémy', kg: p.total}], false]);
egal([D.plemy(RP, {animaux: 40}, {jours: 1}).code, D.plemy(RP, {animaux: 0, kgMS: 11}, {jours: 1}).code, D.plemy(RP, undefined, {jours: 1}).code], ['KGMS', 'LOTS', 'ANIMAUX']);

/* ---------- 8. une nouvelle matière sèche change le prémix et Plémy (N-20) ; pluie du jour ---------- */
const base = D.premix(REC, [HANG, MAG], {jours: 2}), m1 = D.recalculer(base, {o: {ms: {mais: 38.6, plemy: 33}}}), avecMS = (rec, c, v) => rec.map(r => r.cle === c ? Object.assign({}, r, {ms: v}) : r);
comparer('maïs silo 4 à 38,6', m1, feuille(avecMS(REC, 'mais', 38.6), [HANG, MAG], 2), ['GEN_HANGAR']); proche(kg(m1, 'mais'), kg(base, 'mais') * 39.6 / 38.6, 1, 'même matière sèche, plus de kilos'); egal(kg(m1, 'foin'), kg(base, 'foin'), 'les autres ne bougent pas'); egal(REC[0].ms, 39.6, 'la recette d\'origine ne change pas');
const pluie = [{cle: 'plemy', baisse: 1, jour: '2026-12-23'}, {cle: 'plemy', baisse: 2, jour: '2026-12-23'}], pl = (jour, x) => D.plemy(RP, {animaux: 40, kgMS: 11}, {jours: 3, jour, pluie: x || pluie}), sec = D.plemy(RP, {animaux: 40, kgMS: 11}, {jours: 3});
comparer('Plémy sous la pluie', pl('2026-12-23'), feuille(avecMS(RP, 'plemy', 33.8), [{code: 'GEN_PLEMY', animaux: 40, kgMS: 11}], 3)); vrai(dit(pl('2026-12-23'), /33,8 %.*jusqu'à ce soir/), 'la dernière baisse du jour, et sa fin'); egal([pl('2026-12-24').total, pl('2026-12-24').pluie], [sec.total, []], 'le lendemain : retour à l\'analyse');
egal(pl('2026-12-23', pluie.concat([{cle: 'plemy', baisse: 0, jour: '2026-12-23'}])).total, sec.total, 'baisse remise à 0'); egal([pl('2026-12-23', [{cle: 'foinP', baisse: 1, jour: '2026-12-23'}]).code, pl('2026-12-23', [{cle: 'plemy', baisse: 7, jour: '2026-12-23'}]).code, pl('', pluie).code], ['PLUIE', 'PLUIE', 'DATE']);
const vieille = D.premix(avecMS(REC, 'herbe', 25), [HANG], {jours: 1}); vrai(dit(vieille, /Herbe silo 2 : 25 % dans la feuille, 20 % décidé/), 'vieille copie de la feuille : on prévient'); proche(kg(vieille, 'herbe'), feuille(avecMS(REC, 'herbe', 25), [HANG], 1).al.herbe, 0.51, 'mais la feuille n\'est pas remplacée'); egal(D.comparerMS(REC.concat(RP)), [], 'valeurs tranchées : rien à dire');

/* ---------- 9. il m'en manque : maïs ↔ maïs, foin ↔ paille ---------- */
p = D.remplacer(base, {cle: 'foin', kg: 300, par: 'paille'}); proche(kg(p, 'foin'), 300, 0.51, 'foin : ce qu\'on a'); proche(kg(p, 'paille'), feuille(REC, [HANG, MAG], 2).al.paille + feuille(REC, [HANG, MAG], 2).al.foin - 300, 0.6, 'même matière sèche (88 et 88)'); egal(kg(p, 'mais'), kg(base, 'mais'));
p = D.remplacer(base, {cle: 'mais', kg: 0, par: {cle: 'plemy', nom: 'Maïs Plémy', ms: 35.8}}); proche(kg(p, 'plemy'), kg(base, 'mais') * 39.6 / 35.8, 1, 'silo 4 → Plémy'); egal(kg(p, 'mais'), 0); proche(lot(p, 'GEN_HANGAR').kgMSAnimalJour, 9, 0.02, 'même matière sèche par animal');
p = D.remplacer(sec, {cle: 'foinP', kg: 300, par: {cle: 'paille', nom: 'Paille', ms: 88}}); proche(kg(p, 'paille'), (feuille(RP, [{code: 'GEN_PLEMY', animaux: 40, kgMS: 11}], 3).al.foinP - 300) * 84 / 88, 0.6, 'Plémy : foin → paille');
const mouille = pl('2026-12-23'); p = D.remplacer(mouille, {cle: 'plemy', kg: 500, par: {cle: 'mais', nom: 'Maïs silo 4', ms: 39.6}}); proche(kg(p, 'mais'), (mouille.lignes[2].kgExact - 500) * 33.8 / 39.6, 0.6, 'pluie, puis remplacement'); proche(kg(p, 'plemy'), 500, 0.51, 'la pluie n\'est pas comptée deux fois'); proche(p.remplace.kg, kg(p, 'mais'), 0.51, 'kilos du remplaçant annoncés');
[['foin', 'mais'], ['soja', 'foin'], ['min', 'soja'], ['herbe', 'mais']].forEach(x => egal(D.remplacer(base, {cle: x[0], kg: 0, par: x[1]}).code, 'PAS_DE_REMPLACANT', x.join(' → '))); egal([D.remplacer(base, {cle: 'foin', kg: 99999, par: 'paille'}).total, D.remplacer(base, {cle: 'foin', kg: 'x', par: 'paille'}).code], [base.total, 'KG']);

/* ---------- 10. plein avant la fin, « ça tient jusqu'à quand ? » ---------- */
const plan = D.premix(REC, [HANG, MAG, B2], Object.assign({ajouts: [PAILLE]}, o67)), moins = kg(plan, 'mais') - 300; p = D.dejaCharge(plan, [{cle: 'mais', kg: moins}]);
{ const F = feuille(REC, [HANG, MAG, {code: 'TAR_BOX2', animaux: 6, kgMS: 11}], 1), msJour = F.total * F.taux, h = p.lignes.reduce((a, l) => a + l.kg * l.ms / 100, 0) / msJour * 24;
  egal(p.total, Math.round((plan.total - 300) * 10) / 10); proche(p.heures, h, 0.02, 'nouvelle durée'); vrai(p.fin < plan.fin && p.heuresPrevues === 67, 'la fin avance'); proche(p.ajouts[0].kg, 2 * 26 * h / 24, 0.6, 'la paille suit la durée'); egal(Math.round(p.lots.reduce((a, l) => a + l.kg, 0) * 10) / 10, Math.round((p.total + p.ajouts[0].kg) * 10) / 10, 'tout est partagé'); }
egal([D.dejaCharge(plan, [{cle: 'mais', kg: 'abc'}]).code, D.dejaCharge(plan, [{cle: 'colza', kg: 5}]).code, D.dejaCharge(plan, [{cle: 'mais', kg: 5}, {cle: 'mais', kg: 6}]).code], ['KG', 'ALIMENT', 'DOUBLE']);
{ const F = feuille(REC, [HANG, MAG], 1), t = D.tientJusqua('2 500', REC, [HANG, MAG], {distribution: '2026-12-23T15:00'}); proche(t.heures, 2500 / F.total * 24, 0.06, 'tient jusqu\'à'); vrai(/^2026-12-2\dT/.test(t.fin)); proche((Date.parse(t.fin + 'Z') - Date.parse('2026-12-23T15:00Z')) / 36e5, t.heures, 0.07, 'heure de fin'); }
{ const t = D.tientJusqua(D.premix(REC, [R10, MAG], {jours: 2}).total, REC, [R10, MAG]); proche(t.heures, 48, 0.1, 'aller et retour, avec des refus'); egal(t.fin, null); } egal([D.tientJusqua('', REC, [HANG]).code, D.tientJusqua(5000, RP, [{code: 'GEN_PLEMY', animaux: 40, kgMS: 11}]).ok], ['KG', true]);

/* ---------- 11. lecture de la feuille (feuille FICTIVE du dépôt, vrai code du serveur) ---------- */
{ const g = {}; vm.createContext(g); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Melangeuse.gs'), 'utf8') + '\n;this.lire = ss => ({premix: mel_lireGenisses_(ss), plemy: mel_lirePlemy_(ss)});', g);
  const X = require('./alim_feuille_fictive.js')(); X['Réglages génisses'].splice(5, 0, ['Box 2 — prépa', 6, '', 12, 0, 100, '', '', '', '', 'box2', '']); X['Réglages génisses'].splice(-2, 0, ['Paille', 'Maguelo', 2, 15, 60, '', '', '', '', '', 'A901', 'maguelo']);
  const ss = {getSheetByName: k => X[k] && {getLastRow: () => X[k].length, getRange: (a, b, l, c) => ({getValues: () => X[k].slice(0, l).map(r => Array.from({length: c}, (_, i) => r[i] === undefined ? '' : r[i]))})}};
  g.mel_code_ = undefined; vm.runInContext('mel_code_ = function (c) { return String(c || ""); }', g); const lu = JSON.parse(JSON.stringify(g.lire(ss))), F = D.depuisFeuille(lu);
  egal(F.premix.lots, [{code: 'GEN_HANGAR', animaux: 40, kgMS: 8, refusH: 24}, {code: 'TAR_MAGUELO', animaux: 15, kgMS: 12, refusH: 24}, {code: 'TAR_BOX2', animaux: 6, refusH: 0}], 'lots de la feuille'); vrai(F.messages.some(m => /Box prépa/.test(m)), 'box pas reconnu : dit');
  egal(F.premix.ajouts.map(a => [a.lot, a.cle, a.ms, a.kgAnimalJour]), [['PREPA', 'A908', null, 2], ['TAR_MAGUELO', 'A901', 88, 2]]); p = D.premix(F.premix.recette, F.premix.lots, {jours: F.premix.jours, ajouts: F.premix.ajouts, prepaBox: [3]}); vrai(p.ok, p.message); egal(p.ajouts[0].kg, 2 * 21 * 2);
  const c = lu.premix.compo, t = c.reduce((a, x) => a + x.cible, 0), q = p.total; c.forEach(x => proche(kg(p, x.code) / q, x.cible / t, 0.001, 'proportions de la feuille : ' + x.aliment));
  const r = D.plemy(F.plemy.recette, F.plemy.lot, {jours: F.plemy.jours}); lu.plemy.lignes.forEach(x => proche(kg(r, x.code), x.cible, 2, 'Plémy : on retrouve les kilos de la feuille, ' + x.aliment));
  const deux = JSON.parse(JSON.stringify(lu)); deux.premix.lots.find(l => /Box 2/.test(l.nom)).nom = 'Box 2 & 3 - prepa'; const F2 = D.depuisFeuille(deux); vrai(!F2.premix.lots.some(l => l.code === 'TAR_BOX2') && F2.messages.some(m => /À demander/.test(m)), '« Box 2 & 3 » : on demande, on ne devine pas'); }
egal(D.depuisFeuille({}).premix.recette, []);

/* ---------- 12. saisies fausses : jamais d'exception ---------- */
[[[], [HANG], {jours: 1}, 'RECETTE'], [REC.concat(REC[0]), [HANG], {jours: 1}, 'RECETTE'], [avecMS(REC, 'soja', 0), [HANG], {jours: 1}, 'MS'], [REC, [], {jours: 1}, 'LOTS'], [REC, null, {jours: 1}, 'LOTS'], [REC, [HANG, HANG], {jours: 1}, 'LOT'], [REC, [{code: 'VL_BREHAND', animaux: 5, kgMS: 5}], {jours: 1}, 'LOT'],
  [REC, [{code: 'GEN_HANGAR', animaux: 'x', kgMS: 9}], {jours: 1}, 'ANIMAUX'], [REC, [{code: 'GEN_HANGAR', animaux: 9.5, kgMS: 9}], {jours: 1}, 'ANIMAUX'], [REC, [{code: 'GEN_HANGAR', animaux: 9, kgMS: ''}], {jours: 1}, 'KGMS'], [REC, [HANG], {}, 'DUREE'], [REC, [HANG], undefined, 'DUREE'], [REC, [HANG], {jours: -1}, 'DUREE'],
  [REC, [HANG], {fin: '2026-12-26T10:00'}, 'DATE'], [REC, [HANG], {distribution: '2026-12-26T10:00', fin: '2026-12-25T10:00'}, 'DATE'], [REC, [HANG], {distribution: '2026-02-31T10:00', fin: '2026-12-25T10:00'}, 'DATE'], [REC, [HANG], {jours: 1, ms: {mais: 396}}, 'MS'], [REC, [HANG], {jours: 1, refusMode: 'x'}, 'REFUS']].forEach(x => { const r = D.premix(x[0], x[1], x[2]); egal([r.ok, r.code], [false, x[3]], JSON.stringify(x.slice(1))); });
egal([D.recalculer(null).code, D.partager(base, 0).code, D.remplacer({}, {}).code, D.dejaCharge(null).code], ['PLAN', 'NOMBRE', 'PLAN', 'PLAN']);

/* ---------- 13. navigateur et Apps Script (ni module, ni window, ni require) ---------- */
const src = fs.readFileSync(FICHIER, 'utf8'), nav = {ARVORIK: {calculs: {x: 1}}}; nav.window = nav; vm.createContext(nav); vm.runInContext(src, nav); egal([nav.ARVORIK.calculs.x, nav.ARVORIK.calculs.rationLots.premix(REC, [HANG, MAG], {jours: 2}).total], [1, base.total], 'navigateur');
const gas = {}; vm.createContext(gas); vm.runInContext(src, gas); egal(gas.ARVORIK_RATION_LOTS.premix(REC, [HANG, MAG], {jours: 2}).total, base.total, 'Apps Script'); vrai(!/new Date\(\)|Date\.now/.test(src), 'aucune horloge');
/* mêmes règles que le moteur du lot 2, dès qu'il est dans la même branche */
const L2 = path.join(__dirname, '..', 'calculs', 'ration_depart.js');
if (fs.existsSync(L2)) { const R = require(L2); egal(D.famille.toString(), R.famille.toString(), 'famille() n\'est plus celle du lot 2'); [['cap'], ['volumeSeuil']].forEach(([k]) => egal(D.REGLAGES[k], R.REGLAGES[k], k)); const a = R.alerteVolume(base.lignes); egal([D.alerteVolume(base.lignes).indice, D.alerteVolume(base.lignes).alerte], [a.indice, a.alerte]); } else console.log('calculs/ration_depart.js absent de cette branche : comparaison avec le lot 2 pas faite.');

/* ---------- 14. 500 tirages (graine fixe) comparés à la feuille ---------- */
let g = 20261226; const alea = (a, b) => { g = (g * 1103515245 + 12345) % 2147483648; return a + g / 2147483648 * (b - a); };
for (let i = 0; i < 500; i++) {
  const rec = REC.map(r => Object.assign({}, r, {part: r.part * alea(0.5, 1.5), ms: Math.min(95, r.ms * alea(0.8, 1.1))})), L = [HANG, MAG, B2].map(l => ({code: l.code, animaux: Math.round(alea(5, 90)), kgMS: alea(7, 14), refusH: Math.round(alea(0, 12))})), j = alea(0.5, 3), q = D.premix(rec, L, {jours: j}), F = feuille(rec, L, j);
  assert.ok(q.ok); Object.keys(F.al).forEach(c => assert.ok(Math.abs(q.lignes.find(l => l.cle === c).kgExact - F.al[c]) < 1e-6 * F.total, 'tirage ' + i + ' ' + c)); L.forEach(l => assert.ok(Math.abs(lot(q, l.code).kg - F.lots[l.code]) <= 3.5, 'tirage ' + i + ' ' + l.code));
  const fib = F.al.foin + F.al.paille; assert.ok(Math.abs(q.volume.indice - (F.total + 2 * fib)) <= 5); assert.strictEqual(q.pret, q.total <= 10000.5); if (q.conseil) { const c = D.partager(q, q.conseil.melangeuses); assert.ok(c.chacune.total <= 10003 && c.volume.indice <= 11705, 'conseil, tirage ' + i); } n++;
}
console.log('ration_lots_test : ' + n + ' OK, 0 échec');
