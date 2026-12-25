/* Santé 2, intégration : deux défauts vus au bout en bout. Vaches INVENTÉES. node tests/sante2_integration_test.js */
'use strict';
const {ok, bloc, fin, monde, vache} = require('./sante2_commun');
const apprend = (n, plus = {}) => vache(n, {v6: Object.assign({apprend_robot: true, heures_sans_robot: 14}, plus)});
const lendemain = {genere_le: '2026-12-23T06:20:00'};

bloc('une note ne sort pas de « À pousser » la vache qui apprend le robot', () => {
  const g = monde();
  g.liste([apprend('9801', {heures_sans_robot: 20}), vache('9802', {v6: {heures_sans_robot: 14}})]);
  g.note('9801', {texte: 'elle apprend le robot'}); g.note('9802', {texte: 'vue'});
  g.liste([apprend('9801'), vache('9802', {v6: {heures_sans_robot: 14}})], lendemain); g.heure('2026-12-23T06:25:00');
  const s = g.pour();
  const a = s.vaches.find(v => String(v.numero) === '9801');
  ok(!!a && a.attention.bloc === 'a_pousser' && a.attention.etat === 'vue' && !a.attention.diagnostic_obligatoire, '9801 reste dans la liste, « à pousser », aucune question');
  ok(!!a && a.attention.derniere_note && !s.attention_vues.some(v => v.numero === '9801'), 'sa note est sur la carte, pas une 2e fois dans « Vues avec une note »');
  ok(!s.vaches.some(v => String(v.numero) === '9802') && s.attention_vues.some(v => v.numero === '9802'), 'témoin : une vache ordinaire notée reste « vue » (comme avant)');
  g.note('9801', {texte: 'réforme', rep: {categorie: 'reforme_depart', actions: ['couper_alertes']}});
  ok(!g.pour().vaches.some(v => String(v.numero) === '9801'), 'réformée : elle sort, même si elle apprend');
});

bloc('la ligne dit le même niveau que le groupe', () => {
  const g = monde();
  g.liste([vache('9803', {v6: {heures_sans_robot: 14, groupe_robot: 'Traites matin/soir'}}), vache('9804', {d: {temp_lait_max: 40.2}})]);
  const a = g.a('9803'), b = g.a('9804');
  ok(a.bloc === 'a_surveiller' && /^À surveiller/.test(a.ligne), 'à surveiller : la ligne ne dit pas « À examiner » (' + a.ligne + ')');
  ok(b.bloc === 'a_examiner' && /^À examiner/.test(b.ligne) && /40,2/.test(b.ligne) && /grave/.test(b.ligne), 'grave sans maladie : la ligne dit pourquoi (' + b.ligne + ')');
});
fin('sante2_integration_test');
