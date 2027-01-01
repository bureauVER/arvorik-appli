/* Lot 2 – moteur « Je pars de… », « J'ai déjà chargé… », « Il m'en manque ». Usage : node tests/ration_depart_test.js
   Le dépôt est public : la ration est INVENTÉE. Les cas de
   référence du cahier des charges avec la vraie ration se rejouent hors du dépôt (banc de la mission). Tolérance : 2 kg, sauf mention. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const D = require('../calculs/ration_depart.js');
let ok = 0;
const vrai = (x, m) => { assert.ok(x, m); ok++; }, egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); ok++; };
const proche = (a, b, m, t = 2) => { assert.ok(Math.abs(a - b) <= t, `${m} : ${a} au lieu de ${b}`); ok++; };
const kg = (p, c) => { const l = p.lignes.find(x => x.cle === c); return l ? l.kg : 0; };
const verifier = (nom, p, att, total, t) => {
  vrai(p.ok, nom + ' : ' + p.message); Object.keys(att).forEach(c => proche(kg(p, c), att[c], nom + ', ' + c, t)); proche(p.total, total, nom + ', total', t);
  console.log(`${nom} : ${Object.keys(att).map(c => c + ' ' + kg(p, c) + '/' + att[c]).join(', ')}, total ${p.total}/${total}`);
};
const KGMS = {foin: 2, orge: 1, mineral: 1.5, herbe: 4, soja: 3, plemy: 6, silo4: 5.5};
const ration = (plemy, silo4) => [['foin', 'Foin broyé', 88], ['orge', 'Orge-farine', 86], ['mineral', 'Minéral', 95], ['herbe', 'Herbe silo 2', 20],
  ['soja', 'Dual Soy', 88], ['plemy', 'Maïs Plémy', plemy], ['silo4', 'Maïs silo 4', silo4]].map(x => ({cle: x[0], nom: x[1], ms: x[2], kgMS: KGMS[x[0]]}));
/* la même chose calculée autrement : kilos bruts par vache, règle de trois */
const brut = R => R.reduce((a, x) => a + x.kgMS * 100 / x.ms, 0), partDe = (R, c) => { const x = R.find(y => y.cle === c); return x.kgMS * 100 / x.ms / brut(R); };

/* Attentes remises le 01/01/2027 sur les décisions de Kevin du 28/12 (consignes-refonte) :
   D1 = on prépare à 10 000 kg, 11 000 au plus après une erreur, deux RÉGLAGES (avant : 10 500) ;
   D2 = plus jamais « Appelle Kevin » : meilleur compromis, on ne dépasse pas le plafond, écart dit, pas de report (point 28).
   Les cas à 10 500 sont gardés tels quels : 10 500 y est passé comme réglage. */
/* ---------- 1. la règle des 10 500 kg est bien celle de l'appli ---------- */
const c = {localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console}; c.window = c; vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'modules', 'melangeuse.js'), 'utf8'), c, {filename: 'melangeuse.js'});
const M = c.ARVORIK.modules.melangeuse, S = M.reglagesDe(null);
/* « compenser » n'est plus une copie : dans l'appli il appelle le recalcul sous contraintes, et son secours plafonne à 11 000 (consignes-refonte,
   décisions 1 et 2). Son secours reste comparé par les résultats, à plafond égal, sur les tirages du § 9. Les tolérances, elles, restent copiées. */
['toleranceKg', 'toleranceDe', 'estPetit'].forEach(f => egal(D._copie[f].toString(), M[f].toString(), f + ' : la copie de calculs/ration_depart.js n\'est plus celle de modules/melangeuse.js'));
['tolerance', 'tolerancePetits', 'petitsKg', 'cap'].forEach(k => egal(D.REGLAGES[k], S[k], 'réglage par défaut ' + k));
egal(S.capMax, 11000, 'réglage par défaut capMax de l\'appli : 11 000 (décision 1)');
egal(D.REGLAGES.capMax, 11000, 'capMax du calcul « Je pars de » : 11 000 aussi (décision 1 du 28/12 : préparée à 10 000, 11 000 au plus après une erreur, deux réglages)');

/* ---------- 2. « Je pars de » un poids, un total ---------- */
const R23 = ration(33.8, 39.1), regle = (R, total) => Object.fromEntries(R.map(x => [x.cle, total * partDe(R, x.cle)]));
let p = D.jeParsDe(R23, {type: 'poids', cle: 'plemy', kg: '1 125'}, {conso: {vaches: 202, distribution: '2026-12-23T09:15'}}), T1 = 1125 / partDe(R23, 'plemy');
verifier('poids imposé', p, regle(R23, T1), T1, 1);
egal(kg(p, 'plemy'), 1125, 'le poids imposé ne bouge pas'); proche(p.duree.heures, T1 / (brut(R23) * 202 * 1.03 / 24), 'durée', 0.06);
egal(D.jeParsDe(R23, {type: 'stock', cle: 'plemy', kg: 1125}).total, p.total, 'poids et stock : même mélangeuse');
p = D.jeParsDe(R23, {type: 'total', kg: '6 000'}); verifier('un total', p, regle(R23, 6000), 6000, 1); egal([p.total, p.equilibre], [6000, 'possible']);
p = D.jeParsDe(R23, {type: 'total', kg: 10500}); egal([p.total, p.plafonne], [10000, true], 'un total : jamais plus de 10 000 kg'); vrai(p.messages.some(m => /au plus/.test(m)), 'et c\'est dit');
egal(['', undefined, 0, 'abc'].map(x => D.jeParsDe(R23, {type: 'total', kg: x}).code), ['KG', 'KG', 'KG', 'KG'], 'un total : case vide, rien n\'est inventé');

/* ---------- 3. « Il m'en manque » : remplacer à même matière sèche ---------- */
const R20 = ration(31, 38.6);
[[10500, D.melangeusePleine(R20, {total: 10500, plafond: 10500})], [10000, D.melangeusePleine(R20)]].forEach(([dep, plan]) => {
  const att = regle(R20, dep), manque = att.plemy - 1100, plus = manque * 31 / 38.6; att.plemy = 1100; att.silo4 += plus;
  p = D.ilMenManque(plan, {cle: 'plemy', kg: 1100, choix: 'remplacer'}); verifier('remplacer, départ ' + dep, p, att, dep - manque + plus);
  proche(p.manqueMSKg, manque * 0.31, 'matière sèche à remplacer'); egal([p.equilibre, p.par], ['possible', 'silo4']);
});

/* ---------- 4. test 3 : 22/12, mêmes cas que regle_10500_test.js, à 1 kg ---------- */
const PLAN = {foin: 358, orge: 164, mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327}, CLES = Object.keys(PLAN);
const P22 = {plafond: 10000, lignes: R23.map(a => ({cle: a.cle, nom: a.nom, ms: a.ms, kg: PLAN[a.cle]}))}, pes = l => l.map(x => ({cle: x[0], kg: x[1]}));
const charge = (l, o) => D.dejaCharge(P22, pes(l), Object.assign({reglages: {capMax: 10500}}, o));   // le plafond après erreur est un réglage : les cas du 22/12 gardent 10 500
verifier('mélangeuse pleine (B-03)', D.melangeusePleine(R23), regle(R23, 10000), 10000, 1); egal(D.melangeusePleine(R23).total, 10000);
const A = [['foin', 360], ['orge', 235]], B = A.concat([['mineral', 255], ['herbe', 3000], ['plemy', 3350], ['soja', 650]]);
p = charge(A); verifier('22/12 a', p, {mineral: 329, herbe: 3081, soja: 700, plemy: 3363, silo4: 2432}, 10500, 1);
egal([p.equilibre, p.appelle, p.trop, p.chargeKg], ['impossible', false, ['orge'], 595], 'a : équilibre pas possible, pas « Appelle Kevin »'); proche(p.besoinKg, 14330, 'a : besoin'); egal(p.resteKg, 9905);
verifier('22/12 b', charge(B), {silo4: 2432}, 10282, 1);
p = charge([['foin', 360], ['orge', 164]]); verifier('22/12 c', p, {mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327}, 10002, 1); egal([p.equilibre, p.trop], ['possible', []]);
verifier('22/12 d', charge([['foin', 360], ['soja', 670], ['orge', 235]]), {mineral: 330, herbe: 3091, soja: 670, plemy: 3374, silo4: 2440}, 10500, 1);
p = charge([['foin', 360], ['orge', 170]]); verifier('22/12 e', p, {mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327}, 10008, 1); CLES.slice(2).forEach(k => egal(kg(p, k), PLAN[k], 'e : ' + k + ' ne bouge pas'));
proche(charge([['orge', 235], ['foin', 360]]).total, 10486, 'orge avant foin : l\'ordre compte (le foin visait alors 374 kg)', 1);
p = charge([['plemy', 4718]]); vrai(!p.appelle && !/Appelle/.test(p.messages.join()) && p.equilibre === 'impossible' && p.total <= 10500.01 && p.messages.some(m => /Maïs Plémy en trop/.test(m)), 'D2, trop qui ne tient pas : 10 500 tenus, les kilos de trop sont dits, pas « Appelle Kevin »');
proche(p.total, 10500, 'D2 : la place qui reste est remplie', 1); proche(kg(p, 'foin'), 358 * (10500 - 4718) / (10000 - 3218), 'D2 : le reste est réduit, mêmes proportions', 1);
p = charge([['plemy', 3370], ['herbe', 3145]]); egal([p.equilibre, p.appelle, p.trop, p.plafond, p.auDessusDuPlafondKg], ['impossible', false, ['plemy'], 10500, 0], 'D2, petit écart qui passerait 10 500 de quelques kilos : le reste baisse un peu, le plafond est tenu'); proche(p.total, 10500, 'petit écart : total', 1.5); console.log('petit écart : ' + p.total + ' kg');
/* les mêmes cas avec les plafonds par défaut (D1) : 11 000 ; le reste monte de (11 000 − chargé) ÷ reste prévu */
{ const q = D.dejaCharge(P22, pes(A)), f = (11000 - 595) / (10000 - 358 - 164), att = {}; CLES.slice(2).forEach(k => { att[k] = PLAN[k] * f; }); verifier('D1, 22/12 a, plafond par défaut', q, att, 11000, 1); egal([q.plafond, q.equilibre, q.appelle], [11000, 'impossible', false], 'D1 : 11 000 au plus, sans réglage'); }
p = charge([['foin', 200], ['paille', 300]]); egal([p.horsPlan, kg(p, 'silo4'), p.total, p.appelle], [['paille'], 2327, 200 + 300 + 10000 - 358, false], 'aliment hors plan : compté, rien n\'est rattrapé');
p = charge([['paille', 900]]); egal([p.equilibre, p.appelle, p.total <= 10500.01, /10.500/.test(p.messages.join())], ['impossible', false, true, true], 'D2, hors plan au-dessus de 10 500 : plafond tenu et dit, pas « Appelle Kevin »');
egal(kg(charge([['orge', 235]], {autreLot: true}), 'silo4'), 2327, 'autre lot : rien recalculé, comme dans l\'appli');

/* ---------- 5. test 4 : volume ---------- */
const vol = (total, fibre) => D.alerteVolume([{cle: 'f', nom: 'Foin', kg: fibre * 0.7}, {cle: 'p', nom: 'Paille de blé', kg: fibre * 0.3}, {cle: 'm', nom: 'Maïs silo 4', kg: total - fibre}]);
egal([vol(7894, 2151).indice, vol(7894, 2151).alerte], [12196, true], 'test 4 : 23/12'); egal([vol(5520, 1465).indice, vol(5520, 1465).alerte], [8450, false], '09/12'); egal([vol(8583, 1545).indice, vol(8583, 1545).alerte], [11673, false], '11/12');
egal([vol(9700, 1000).alerte, vol(9701, 1000).alerte], [false, true], '11 700 juste : pas d\'alerte'); egal(charge(A).volume.alerte, false, 'vaches laitières : pas d\'alerte');
console.log('test 4 : volume 23/12 = ' + vol(7894, 2151).indice + ' (alerte), 11/12 = ' + vol(8583, 1545).indice + ', 09/12 = ' + vol(5520, 1465).indice);

/* ---------- 6. « Il m'en manque » : remplaçants permis ---------- */
const rempl = (cle, o) => D.choixManque(P22, cle, o).remplacants.map(x => x.cle), paille = {cle: 'paille', nom: 'Paille de blé', ms: 88};
egal([rempl('soja'), rempl('mineral'), rempl('herbe'), rempl('orge'), rempl('foin')], [[], [], [], [], []], 'aucun remplaçant'); egal([rempl('plemy'), rempl('silo4')], [['silo4'], ['plemy']], 'maïs ↔ maïs');
egal(rempl('foin', {autres: [paille, {cle: 'colza', nom: 'Tourteau de colza', ms: 88}]}), ['paille'], 'foin → paille'); egal(rempl('soja', {autres: [paille, {cle: 'colza', nom: 'Tourteau de colza', ms: 88}]}), [], 'soja : jamais');
egal(D.choixManque(P22, 'soja', {kg: 0}).choix, ['enregistrer'], 'soja absent'); egal(D.choixManque(P22, 'soja', {kg: 400}).choix, ['plus_petit', 'enregistrer']);
egal(D.ilMenManque(P22, {cle: 'soja', kg: 0, choix: 'remplacer', par: 'silo4'}).code, 'PAS_DE_REMPLACANT'); egal(D.ilMenManque(P22, {cle: 'plemy', kg: 0, choix: 'remplacer', par: 'herbe'}).code, 'PAS_DE_REMPLACANT');
egal(['Mélange orge/maïs', 'Maïs grain', 'Farine de maïs', 'Orge-farine', 'Ensilage de maïs', 'Paille', 'Foin broyé en big'].map(nom => D.famille({nom})), ['', '', '', '', 'mais', 'fibre', 'fibre'], 'familles');
p = D.ilMenManque(P22, {cle: 'foin', kg: 100, choix: 'remplacer'}, {autres: [paille]}); egal([kg(p, 'foin'), kg(p, 'paille'), p.total], [100, 258, 10000], 'foin → paille, même matière sèche');
p = D.ilMenManque(P22, {cle: 'soja', kg: 335, choix: 'plus_petit'}); egal([p.total, kg(p, 'soja'), kg(p, 'silo4')], [5001, 335, 1164], 'plus petit : moitié (total = somme des lignes arrondies)'); egal(D.ilMenManque(P22, {cle: 'soja', kg: 0, choix: 'plus_petit'}).code, 'RIEN');
p = D.ilMenManque(P22, {cle: 'mineral', kg: 255, choix: 'enregistrer'}); egal([p.total, p.manqueKg, p.equilibre, kg(p, 'silo4')], [9940, 60, 'non_rattrape', 2327], 'enregistrer : rien ne bouge');
p = D.ilMenManque(P22, {cle: 'silo4', kg: 0, choix: 'remplacer'}); vrai(p.ok && p.reduit && p.total <= 10000 && p.equilibre === 'possible', 'remplaçant plus humide : 10 000 kg tenus');
p = D.ilMenManque(P22, {cle: 'plemy', kg: 1609, choix: 'plus_petit'}, {deja: [{cle: 'orge', kg: 164}]}); egal([p.equilibre, p.trop, kg(p, 'orge')], ['impossible', ['orge'], 164], 'déjà chargé : jamais retiré, et c\'est dit');
p = D.ilMenManque(P22, {cle: 'plemy', kg: 1100, choix: 'remplacer'}, {deja: [{cle: 'plemy', kg: 1100}, {cle: 'silo4', kg: 2327}]}); proche(p.lignes.find(l => l.cle === 'silo4').resteKg, 2118 * 33.8 / 39.1, 'silo 4 déjà chargé : ce qu\'il faut ajouter');
egal(D.ilMenManque(P22, {cle: 'plemy', kg: 5000, choix: 'remplacer'}).total, 10000, 'pas de manque : le plan');

/* ---------- 7. matière sèche ---------- */
const R35 = ration(35.8, 39.1), RM = D.changerMS(R35, {plemy: 33.8}); egal(RM.ration, R23, 'Plémy à 33,8 au lieu de 35,8'); egal(R35[5].ms, 35.8, 'la ration d\'origine ne change pas');
const P5 = D.melangeusePleine(R35, {total: 5000}); p = D.ajusterPlanMS(P5, {plemy: 33.8}); proche(kg(p, 'plemy'), kg(P5, 'plemy') * 35.8 / 33.8, 'plan : même matière sèche'); egal(kg(p, 'silo4'), kg(P5, 'silo4'), 'les autres ne bougent pas');
p = D.ajusterPlanMS(D.melangeusePleine(R35), {plemy: 33.8}); egal([p.total, p.reduit], [10000, true]); CLES.forEach(k => proche(kg(p, k), kg(D.melangeusePleine(R23), k), 'pleine, matière sèche changée : ' + k));
egal(D.changerMS(R35, {plemy: 338}).code, 'MS'); egal(D.rationDepuisAppli([{cle: 'D1', aliment: 'Maïs', kgBrut: 10, ms: 35}])[0].kgMS, 3.5);

/* ---------- 8. plafond, durée, saisies fausses ---------- */
p = D.jeParsDe(R23, {type: 'stock', cle: 'plemy', kg: 5000}); egal([p.total, p.equilibre, p.plafonne], [10000, 'possible', true], 'gros stock : 10 000 kg, le reste au silo'); p = D.jeParsDe(R23, {type: 'poids', cle: 'plemy', kg: 5000}); egal([p.total, p.equilibre], [10000, 'impossible'], 'poids imposé trop gros');
egal([D.plafondPour(false), D.plafondPour(true), D.plafondPour(true, {reglages: {capMax: 10500}})], [10000, 11000, 10500], 'D1 : 10 000, 11 000, et un réglage');
const V = {vaches: 202, distribution: '2026-12-23T10:00'}; p = D.jeParsDe(R23, {type: 'jours', valeur: 0.5}, {conso: V}); proche(p.duree.heures, 12, 'demi-journée', 0.1); egal(p.duree.fin, '2026-12-23T22:00');
p = D.jeParsDe(R23, {type: 'jours', valeur: 1}, {conso: V}); vrai(p.plafonne && p.total === 10000 && p.manqueKg > 1000 && p.duree.heures < 24, '1 jour pour 202 vaches : ne tient pas dans une mélangeuse, c\'est dit');
egal(D.jeParsDe(R23, {type: 'fin', jusqua: '2026-12-24T04:00'}, {conso: V}).depart.heures, 18); egal(D.jeParsDe(R23, {type: 'fin', jusqua: '2026-12-24T04:00'}, {conso: Object.assign({augeVide: '2026-12-23T12:00'}, V)}).depart.heures, 16, 'auge vide à midi');
egal(D.jeParsDe(R23, {type: 'fin', jusqua: '2026-12-24T04:00'}, {conso: Object.assign({augeVide: '2026-12-23T12:00', refusJetes: true}, V)}).depart.heures, 18, 'refus jetés : on compte depuis la distribution');
proche(D.duree(D.melangeusePleine(R23), Object.assign({kgVacheH: 2, margePct: 0, prepaKg: 1920}, V)).heures, 20, 'durée : la part de prépa est retirée', 0.05);
proche(D.jeParsDe(R23, {type: 'heures', valeur: 10}, {conso: {vaches: 100, kgVacheH: 2, margePct: 0, prepaKg: 300}}).total, 2300, 'consommation mesurée et part de prépa');
[[{type: 'poids', cle: 'plemy', kg: 'abc'}, 'KG'], [{type: 'poids', cle: 'plemy', kg: -5}, 'KG'], [{type: 'stock', cle: 'plemy', kg: 0}, 'RIEN'], [{type: 'stock', cle: 'betterave', kg: 5}, 'ALIMENT'], [{type: 'jours', valeur: 1}, 'VACHES'], [{type: 'autre', kg: 10500}, 'DEPART']].forEach(x => egal(D.jeParsDe(R23, x[0]).code, x[1]));
egal(D.jeParsDe(R23, {type: 'fin', jusqua: '2026-12-22T04:00'}, {conso: V}).code, 'DATE'); egal(charge([['foin', 0]]).code, 'KG'); egal(charge([['foin', 5], ['foin', 6]]).code, 'DOUBLE');

/* ---------- 8 bis. décisions de la direction (points 6, 7 et 9) ---------- */
p = charge([['paille', 320]]); egal([p.propositions, p.horsPlan], [[], ['paille']], 'paille sans matière sèche connue : pas de proposition (on ne devine pas)');
p = D.dejaCharge(P22, [{cle: 'paille', nom: 'Paille de blé', kg: 320, ms: 88}]);
egal(p.propositions.map(x => [x.manque, x.kg, x.par, x.texte]), [['foin', 0, 'paille', 'Il m\'en manque : Foin broyé → Paille de blé']], 'point 6 : paille à la place du foin, proposé');
vrai(p.messages.findIndex(m => /Il m'en manque/.test(m)) < p.messages.findIndex(m => /rien n'est rattrapé/.test(m)), 'point 6 : proposé en premier');
{ const x = p.propositions[0], z = D.ilMenManque(P22, {cle: x.manque, kg: x.kg, choix: 'remplacer', par: x.par}, {deja: [{cle: 'paille', kg: 320}], autres: [paille]});
  egal([z.ok, kg(z, 'foin'), kg(z, 'paille'), z.lignes.find(l => l.cle === 'paille').resteKg, z.total], [true, 0, 358, 38, 10000], 'point 6 : accepté, les 320 kg comptent, il en reste 38 à mettre'); }
egal(D.dejaCharge(P22, [{cle: 'foin', kg: 358}, {cle: 'paille', nom: 'Paille', kg: 100, ms: 88}]).propositions, [], 'foin déjà chargé en entier : rien à proposer');
egal(D.dejaCharge(P22, [{cle: 'colza', nom: 'Tourteau de colza', kg: 100, ms: 88}]).propositions, [], 'autre famille : rien à proposer');
['soja', 'mineral'].forEach(c => {
  let z = D.choixManque(P22, c, {kg: 0}); egal([z.choix, z.appelle, /Appelle/.test(z.message), /Je fais au mieux/.test(z.message)], [['enregistrer'], false, false, true], 'D2 : ' + c + ' à 0 kg, pas « Appelle Kevin »');
  z = D.choixManque(P22, c, {kg: 0, kevin: true}); egal([z.appelle, /À toi de décider/.test(z.message), /Appelle/.test(z.message)], [false, true, false], 'point 7 : c\'est Kevin, « À toi de décider »');
  z = D.ilMenManque(P22, {cle: c, kg: 0, choix: 'enregistrer'}); egal([z.appelle, /Appelle/.test(z.messages.join()), /Je fais au mieux/.test(z.messages.join())], [false, false, true], 'D2 : ' + c + ' enregistré à 0 kg');
  z = D.ilMenManque(P22, {cle: c, kg: 0, choix: 'enregistrer'}, {kevin: true}); egal([z.appelle, /À toi de décider/.test(z.messages.join())], [false, true], 'Kevin, ' + c);
});
egal([D.choixManque(P22, 'soja', {kg: 400}).appelle, D.choixManque(P22, 'orge', {kg: 0}).appelle, D.ilMenManque(P22, {cle: 'mineral', kg: 255, choix: 'enregistrer'}).appelle], [false, false, false], 'un peu de soja, orge à 0, minéral en partie : pas « Appelle Kevin »');
egal([D.ajusterPlanMS(charge([['foin', 360]]), {plemy: 31}).code, D.ajusterPlanMS(P22, {plemy: 31}, {commence: true}).code, D.ajusterPlanMS(P22, {plemy: 31}).ok], ['CHARGEMENT', 'CHARGEMENT', true], 'point 9 : jamais pendant un chargement');

/* navigateur : ARVORIK.calculs.rationDepart, sans effacer le reste */
const nav = {ARVORIK: {modules: {x: 1}}}; nav.window = nav; vm.createContext(nav); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'calculs', 'ration_depart.js'), 'utf8'), nav);
vrai(nav.ARVORIK.modules.x === 1 && nav.ARVORIK.calculs.rationDepart.jeParsDe(R23, {type: 'poids', cle: 'plemy', kg: 1125}).ok, 'navigateur');

/* ---------- 9. 500 tirages (graine fixe) ---------- */
let graine = 20261225; const alea = () => { graine = (graine + 0x6D2B79F5) | 0; let x = Math.imul(graine ^ graine >>> 15, 1 | graine); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
const entre = (a, b) => a + alea() * (b - a), vus = {}, note = k => { vus[k] = (vus[k] || 0) + 1; };
const part = (p, f) => { const t = p.lignes.reduce((a, l) => a + l[f] * l.ms, 0), o = {}; p.lignes.forEach(l => { o[l.cle] = l[f] * l.ms / t; }); return o; };
/* proportions de matière sèche : exactes avant arrondi ; à 0,5 % près une fois arrondies, dès 10 kg (sous 10 kg, la balance ne voit rien : pas de 5 kg) */
function gardees(p, voulu, dit) {
  const e = part(p, 'kgExact'), a = part(p, 'kg');
  p.lignes.forEach(l => { if (!p.ignores.length) assert.ok(Math.abs(e[l.cle] / voulu[l.cle] - 1) < 1e-9, 'proportion exacte ' + l.cle + dit); if (l.kg >= 10 && l.kgExact >= 10) assert.ok(Math.abs(a[l.cle] / e[l.cle] - 1) <= 0.005, 'proportion arrondie ' + l.cle + dit); });
}
function sain(p, dit) {
  p.lignes.forEach(l => assert.ok(l.kg >= 0 && l.kgExact >= 0 && isFinite(l.kg) && !(l.resteKg < 0), 'poids négatif ' + l.cle + dit));
  assert.ok(Math.abs(p.lignes.reduce((a, l) => a + l.kg, 0) - p.total) < 0.06, 'total' + dit); assert.ok(p.total <= p.plafond + 0.01 || p.auDessusDuPlafondKg > 0, 'dépassement pas dit' + dit);
}
for (let n = 0; n < 500; n++) {
  const R = ration(entre(28, 40), entre(30, 42)).map(a => Object.assign(a, {kgMS: a.kgMS * entre(0.5, 1.6)})), un = R[Math.floor(alea() * 7)], tMS = R.reduce((a, x) => a + x.kgMS, 0), vR = {}, dit = ' : tirage ' + n;
  R.forEach(x => { vR[x.cle] = x.kgMS / tMS; });
  const type = ['poids', 'stock', 'jours'][n % 3], q = D.jeParsDe(R, type === 'jours' ? {type, valeur: entre(0.1, 1.5)} : {type, cle: un.cle, kg: entre(5, 4000)}, {conso: {vaches: Math.round(entre(20, 220))}});
  assert.ok(q.ok, q.message + dit); sain(q, dit); gardees(q, vR, dit); assert.ok(q.total <= 10000.01, 'jamais plus de 10 000' + dit); if (type === 'poids' && q.plafonne) assert.strictEqual(q.equilibre, 'impossible', dit); note(q.plafonne ? 'plafonné' : 'pas plafonné');
  const plein = D.melangeusePleine(R, {total: entre(3000, 10000)}), k = R[Math.floor(alea() * 7)].cle, prevu = kg(plein, k);
  gardees(D.ajusterPlanMS(plein, {plemy: 35}), vR, dit);
  /* il m'en manque */
  D.choixManque(plein, k).choix.forEach(choix => {
    const z = D.ilMenManque(plein, {cle: k, kg: prevu * entre(0.05, 1), choix}); assert.ok(z.ok, z.message + dit); sain(z, dit); assert.ok(z.total <= 10000.01, 'manque : jamais plus de 10 000' + dit); note(choix);
    if (choix === 'plus_petit') gardees(z, vR, dit);
    if (choix === 'remplacer') { const e = part(z, 'kgExact'); assert.ok(Math.abs(e.plemy + e.silo4 - vR.plemy - vR.silo4) < 1e-9, 'maïs + maïs' + dit); ['foin', 'orge', 'mineral', 'herbe', 'soja'].forEach(x => assert.ok(Math.abs(e[x] / vR[x] - 1) < 1e-9, 'remplacer : ' + x + dit)); }
  });
  /* déjà chargé : au hasard, avec des trops, des manques, et parfois un aliment hors plan */
  const ordre = CLES.slice().sort(() => alea() - 0.5).slice(0, 1 + Math.floor(alea() * 6)), l = ordre.map(x => ({cle: x, kg: Math.max(1, Math.round(kg(plein, x) * (alea() < 0.5 ? entre(0.97, 1.03) : entre(0.6, 1.6))))}));
  if (alea() < 0.15) l.push({cle: 'paille', nom: 'Paille', kg: Math.round(entre(50, 1500))});
  const y = D.dejaCharge(plein, l, {reglages: {capMax: 10500}}); assert.ok(y.ok, y.message + dit); sain(y, dit); l.forEach(x => assert.strictEqual(kg(y, x.cle), x.kg, 'un poids chargé ne bouge jamais' + dit));
  const base = plein.lignes.map(x => x.kgExact), ref = l.some(x => x.cle === 'paille') ? null : M.compenser({calcul: 'appli', plafondMax: 10500, lignes: plein.lignes.map(x => ({aliment: x.nom}))}, {lignes: plein.lignes.map(x => { const i = l.findIndex(w => w.cle === x.cle); return i < 0 ? null : {net: l[i].kg, seq: i + 1}; })}, base, S);
  assert.ok(!y.appelle && !/Appelle/.test(y.messages.join()), 'D2 : jamais « Appelle Kevin »' + dit);
  /* au-dessus du plafond, le calcul réduit ce qui reste (D2) : total tenu, sauf si le chargé le dépasse déjà tout seul */
  if (ref && ref.total > 10500.5) { assert.ok(y.equilibre === 'impossible' && y.total <= Math.max(10500, l.reduce((a, x) => a + x.kg, 0)) + 1 && y.messages.length, 'D2 : plafond tenu et dit' + dit); }
  else if (ref) { assert.ok(Math.abs(ref.total - y.lignes.reduce((a, x) => a + x.kgExact, 0)) < 1e-6 && y.lignes.every((x, i) => ordre.includes(x.cle) || Math.abs(x.kgExact - ref.cibles[i]) < 1e-9) && ref.equilibre === y.equilibre && !ref.appelle, 'même résultat que le secours de l\'appli' + dit); note('comparé à l\'appli'); }
  if (y.total > 10500.5 && y.equilibre !== 'impossible' && !y.appelle) {   // seul cas : petits écarts tolérés par l'appli (règle 4), et c'est affiché
    const tol = l.reduce((a, x) => a + Math.max(10, x.kg * 0.05), 0); assert.ok(y.total - 10500 <= tol && y.auDessusDuPlafondKg > 0, 'au-dessus de 10 500 sans le dire' + dit); note('toléré');
  }
  if (!y.trop.length && !y.horsPlan.length) assert.ok(y.plafond === 10000, '10 500 seulement après un trop' + dit);
  if (y.lignes.some(x => x.resteKg > 0 && !x.chargeKg && x.kgExact < x.prevuKg - 1)) note('réduit');
  note(y.equilibre === 'impossible' ? 'équilibre pas possible' : 'équilibre possible'); ok++;
}
['plafonné', 'pas plafonné', 'remplacer', 'plus_petit', 'enregistrer', 'équilibre pas possible', 'équilibre possible', 'comparé à l\'appli'].forEach(k => vrai(vus[k] > 20, 'tirage trop rare : ' + k + ' ' + vus[k]));
vrai(vus['réduit'] > 10, 'D2 : des restes vraiment réduits dans les tirages, ' + vus['réduit']);
console.log('500 tirages : ' + JSON.stringify(vus));
console.log('ration_depart_test : ' + ok + ' vérifications OK');
