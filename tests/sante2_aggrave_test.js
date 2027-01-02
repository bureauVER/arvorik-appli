/* Santé 2, A1 et A3 : après une note, ce qui fait revenir une vache. node tests/sante2_aggrave_test.js */
'use strict';
const {ok, bloc, fin, monde, vache, series} = require('./sante2_commun');
const AVANT = '2026-12-21T16:00:00';
/* note prise sur la liste d'avant, puis la liste suivante : rend le bloc attention (null = sortie de la liste, « vue ») */
function suite(avant, apres, o = {}) {
  const g = monde();
  g.liste([avant], {genere_le: AVANT}); g.note(avant.numero, o.note || {});
  g.liste([apres]);
  return g.a(apres.numero);
}
const h = (n, x = {}) => vache('9801', Object.assign({v6: {heures_sans_robot: n}}, x));

bloc('A1 : le retard déjà connu', () => {
  ok(() => suite(h(14), h(14)) === null, '14 h à la note puis 14 h : reste « vue »');
  ok(() => suite(h(20), h(12)) === null, '20 h puis 12 h (elle vient mieux) : reste « vue »');
  ok(() => { const a = suite(h(2), h(14)); return a && a.etat === 'aggrave' && /pas venue au robot depuis 14 h/.test(a.aggrave.raisons.join()); }, '2 h puis 14 h : retard nouveau, elle revient');
  ok(() => { const a = suite(h(14), h(26)); return a && a.etat === 'aggrave'; }, '14 h puis 26 h (+12) : nettement pire, elle revient');
  /* E7 : au-delà de 24 h sans traite, elle reste affichée (« à examiner »), mais la note ne « s'aggrave » pas pour autant */
  const plus24 = a => !!a && a.etat === 'vue' && !a.aggrave && a.sans_traite_long && a.bloc === 'a_examiner' && !a.diagnostic_obligatoire;
  ok(() => suite(h(14), h(23.9)) === null, '14 h puis 23,9 h : non, reste « vue »');
  ok(() => plus24(suite(h(14), h(25.9))), '14 h puis 25,9 h : pas « s\'aggrave », mais affichée (plus de 24 h)');
  const appr = n => h(n, {jours: 3, v6: {heures_sans_robot: n, apprend_robot: true}});
  /* ARCH § A1 : « non, mais elle passe en tête de « À pousser » » : elle reste dans la liste, sans retour en alerte */
  const pousser = a => !!a && a.etat === 'vue' && a.bloc === 'a_pousser' && !a.diagnostic_obligatoire;
  ok(() => pousser(suite(appr(14), appr(23))), 'elle apprend le robot : 14 puis 23 h ne fait pas « s\'aggrave », elle reste « à pousser »');
  ok(() => { const a = suite(appr(14), appr(26)); return a && a.etat === 'vue' && !a.aggrave && a.sans_traite_long && a.bloc === 'a_examiner'; }, '… à 26 h : plus de 24 h sans traite, « à examiner » (E7)');
  ok(() => pousser(suite(appr(2), h(14, {jours: 3, v6: {heures_sans_robot: 14, apprend_robot: true}, criteres: ["Temps d'absence"]}))), '… ni une « nouvelle alerte » de temps d\'absence');
  ok(() => { const a = suite(appr(2), h(14, {jours: 3, v6: {heures_sans_robot: 14, apprend_robot: true}, criteres: ['Mammite AvG']})); return a && a.etat === 'aggrave' && /mammite/.test(a.aggrave.raisons.join()); },
    '… mais une alerte « Mammite » nouvelle la fait revenir (une explication n\'enlève que son motif)');
});

bloc('A3 : rumination et ingestion après une note', () => {
  const f = (d, s) => vache('9802', {jours: 6, d, series: series(s || {rumination: [null, 400, 500, 500, 500], ingestion: [null, 250, 300, 300, 300]})});
  ok(() => { const a = suite(f({rumination: 500, ingestion: 300}), f({rumination: 50, ingestion: 300})); return a && /rumination à 1[01] %/.test(a.aggrave.raisons.join()); }, 'fraîche : rumination 500 → 50 après la note : elle revient');
  ok(() => { const a = suite(f({ingestion: 300}), f({ingestion: 0})); return a && /ingestion à 0 %/.test(a.aggrave.raisons.join()); }, 'fraîche : ingestion à 0 : elle revient');
  ok(() => { const a = suite(f({}), f({rumination: 0, ingestion: 0})); return a && a.etat === 'aggrave' && a.temperatures_obligatoires; }, 'fraîche à 0 de rumination et d\'ingestion : revient, températures');
  ok(() => suite(f({}), f({rumination: 300, ingestion: 300})) === null, 'fraîche à 60 % de sa moyenne sur un seul signe : reste « vue »');
  ok(() => { const s = {jours: [], rumination: [], ingestion: []}; const a = suite(f({rumination: 500}, s), f({rumination: 200}, s)); return a && /de sa valeur à la note/.test(a.aggrave.raisons.join()); }, 'fraîche sans jours après le vêlage : comparée à sa valeur à la note');
  const n = d => vache('9803', {d});
  ok(() => { const a = suite(n({}), n({ingestion: 0})); return a && /ingestion à 0 % de sa normale/.test(a.aggrave.raisons.join()); }, '100 j : ingestion 300 → 0 : elle revient');
  ok(() => suite(n({}), n({ingestion: 150})) === null, 'ingestion à 50 % juste : ne revient pas');
  const b = (d) => vache('9804', {d, series: series({lait: [40, 40, 40, 40, 40], rumination: [500, 500, 500, 500, 500], ingestion: [300, 300, 300, 300, 300]})});
  ok(() => { const a = suite(b({}), b({rumination: 395, ingestion: 235})); return a && /en baisse sur 4 jours/.test(a.aggrave.raisons.join()); }, '2 signes à −20 % contre 4 jours : elle revient (règle du 16/11)');
  ok(() => suite(b({}), b({rumination: 395})) === null, 'un seul à −21 % : non');
});

bloc('9872 : une explication ne cache pas l\'aggravation', () => {
  const t = {maladie: 'Métrite', debut: '2026-12-20'};
  const v = (d, x = {}) => vache('9805', Object.assign({d, traitement: t, niveau: 40}, x));
  const avant = v({lait: 39, rumination: 455, ingestion: 234});
  const apres = v({lait: 57, rumination: 20, ingestion: 6}, {niveau: 83, v6: {heures_sans_robot: 31.7}});
  const a = () => suite(avant, apres, {note: {texte: 'vue, en soin'}});
  ok(() => a() && a().bloc === 'a_examiner' && a().etat === 'aggrave', 'vue avec une note et en traitement : rumination 4 %, elle revient « à examiner »');
  ok(() => a().signes.every(s => !/^lait/.test(s.code)) && !/lait/.test(a().aggrave.raisons.join()), 'aucune traite depuis 31,7 h : le lait (57 kg) n\'est pas cru');
});

bloc('grave : la note ne la sort pas', () => {
  const v = vache('9806', {niveau: 81});
  ok(() => { const a = suite(v, v); return a && a.bloc === 'a_examiner'; }, 'Horizon 81 : la note ne la sort pas de la liste');
  const c = vache('9807', {v6: {cellules_max_48h: 2000}});
  ok(() => suite(c, c) === null, 'cellules seules (tâche « prélever ») : la note la met dans « vues », comme avant');
});
fin('sante2_aggrave_test');
