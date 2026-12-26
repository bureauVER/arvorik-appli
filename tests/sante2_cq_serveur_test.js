/* Santé 2 : écarts « à corriger » du contrôle qualité, côté serveur (E6 à E11, E14, E17). Vaches INVENTÉES (98xx).
   node tests/sante2_cq_serveur_test.js */
'use strict';
const C = require('./sante2_commun');
const {ok, bloc, fin, monde, vache, series, K, E} = C;
const un = (o, liste) => { const g = monde(); g.liste([vache('9801', o)], liste); return g; };
/* 4 jours d'avant à 30 kg : ils contiennent déjà les retards d'une vache qui apprend */
const s30 = series({lait: [30, 30, 30, 30, 30]});
const appr = h => ({apprend_robot: true, heures_sans_robot: h});

bloc('E6 : le lait d\'une vache qui apprend le robot reste surveillé', () => {
  let g = un({series: s30, d: {lait: 8}, v6: appr(14)});
  ok(() => { const a = g.a('9801'); return a.bloc === 'a_examiner' && a.signes.some(s => s.code === 'lait_50' && !s.neutralise); }, 'E6 : lait à 27 % de sa moyenne, retard 14 h : à examiner, grave');
  g = un({series: s30, d: {lait: 21}, v6: appr(14)});
  ok(() => { const a = g.a('9801'); return a.bloc === 'a_pousser' && a.signes.some(s => s.code === 'lait' && !s.neutralise) && /lait à 70 % de sa moyenne/.test(a.ligne); }, 'E6 : 70 % : « à pousser », la baisse est écrite');
  g = un({series: s30, d: {lait: 29}, v6: appr(14)});
  ok(() => g.a('9801').bloc === 'a_pousser' && g.a('9801').nb_signes === 0, 'E6 : lait comme ses 4 derniers jours (pourtant sous sa normale de 40) : aucun signe');
  g = un({jours: 6, series: s30, d: {lait: 8}, v6: appr(14)});
  ok(() => g.a('9801').bloc === 'a_examiner', 'E6 : fraîche qui apprend : lait comparé à sa moyenne depuis le vêlage');
  g = un({series: s30, d: {lait: 8}, v6: {heures_sans_robot: 14}});
  ok(() => !g.a('9801').signes.some(s => /^lait/.test(s.code) && !s.neutralise), 'E6 : vache qui n\'apprend pas : le retard explique toujours le lait (règle du 20/12)');
});

bloc('E7 : plus de 24 h sans traite', () => {
  let g = un({v6: {heures_sans_robot: 31}});
  ok(() => { const a = g.a('9801'); return a.bloc === 'a_examiner' && a.niveau_alerte === 'a_examiner' && /plus de 24 h/.test(a.ligne) && /31 h/.test(a.ligne) && !a.diagnostic_obligatoire; }, 'E7 : 31 h : jamais repliée, écrit en clair, sans question imposée');
  g = un({v6: appr(60)});
  ok(() => g.a('9801').bloc === 'a_examiner' && !!g.a('9801').a_pousser, 'E7 : vache qui apprend, 60 h : à examiner, et « à pousser aussi »');
  g = un({v6: {heures_sans_robot: 23}});
  ok(() => g.a('9801').bloc === 'a_surveiller', 'E7 : 23 h : comme avant');
  g = monde('2026-12-21T08:00:00'); g.liste([vache('9801', {v6: {heures_sans_robot: 14}})], {genere_le: '2026-12-21T06:20:00'}); g.note('9801');
  g.liste([vache('9801', {v6: {heures_sans_robot: 25}})]); g.heure('2026-12-22T08:00:00');
  ok(() => !!g.a('9801'), 'E7 : vue avec une note, 25 h sans traite : elle revient dans la liste');
  ok(() => /proposition à valider par Kevin/.test(g.executer('SIGNES_REGLAGES.filter(function (r) { return r.cle === "sante.signes.sans_traite_h"; })[0].titre')), 'E7 : réglage marqué « proposition à valider par Kevin »');
});

bloc('E8 : vache « à pousser » envoyée hors liste', () => {
  const g = monde(); const v = vache('9802', {jours: 20, d: {temp_lait_max: 41, rumination: 50}, criteres: ['Mammite AvG'], v6: appr(14)});
  g.liste([], {a_pousser: [v]});
  ok(() => { const a = g.a('9802'); return a.bloc === 'a_examiner' && a.signes.some(s => s.code === 'temp_lait_40') && a.signes.some(s => /rumination/.test(s.code)); }, 'E8 : ses mesures, sa normale et ses critères comptent');
});

bloc('E9 : la note n\'est pas réécrite après « Expliqué : »', () => {
  const g = monde('2026-12-21T08:00:00'), mot = 'Les vaches mangent moins, changement de ration';
  g.liste([vache('9801', {v6: {lot: 'A'}})], {genere_le: '2026-12-21T06:20:00'});
  const rep = {statut: 'compris', note_id: 'N1', categorie: 'cause_expliquee', texte_propre: mot, actions: []};
  g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: '9801', texte: mot}, rep);
  g.ecrire(K, 'sante.regle_decider', {id: rep.regle_proposee.id, decision: 'valider'});
  g.liste([vache('9801', {v6: {lot: 'A'}, d: {lait: 33, temp_lait_max: 41}})]); g.heure('2026-12-22T08:00:00');
  ok(() => { const x = g.a('9801').explique; return x.length > 0 && x.every(e => e.texte === 'règle de groupe en cours'); }, 'E9 : « règle de groupe en cours »');
});

bloc('E10 : cellules écrites en unités', () => {
  let g = un({v6: {cellules: 250000}});
  ok(() => g.a('9801').bloc !== 'a_prelever' && g.a('9801').nb_graves === 0, 'E10 : 250000 = 250 000 cellules : vache saine');
  g = un({v6: {cellules: 2631000}});
  ok(() => /^2 631 000 cellules/.test(g.a('9801').ligne), 'E10 : 2631000 s\'écrit « 2 631 000 cellules »');
  g = un({v6: {cellules_max_48h: 2155000}});
  ok(() => /^2 155 000 cellules/.test(g.a('9801').ligne), 'E10 : même chose pour le maximum des 48 h');
});

bloc('E11 : alerte cellules sans chiffre dans v6', () => {
  const g = monde(); const v = vache('9801', {criteres: ['Indication Cellules']}); delete v.v6; v.valeurs = {S007: 2155};
  g.liste([v]);
  ok(() => g.a('9801').bloc === 'a_prelever' && /^2 155 000 cellules/.test(g.a('9801').ligne), 'E11 : le chiffre est lu dans valeurs.S007');
});

bloc('E14 : export « ok : false » sans exports_manquants', () => {
  const g = un({d: {lait: 30, ingestion: 200}}, {exports: [{nom: 'activite', ok: false}]});
  ok(() => g.pour().perime.oui && !g.a('9801').diagnostic_obligatoire, 'E14 : liste incomplète : grisée');
  const g2 = un({}, {exports: [{nom: 'activite', ok: true}, {nom: 'qualite_traite'}]});
  ok(() => !g2.pour().perime.oui, 'E14 : « ok » vrai, ou non écrit : rien');
});

bloc('E17 : heures_sans_robot et derniere_traite se contredisent', () => {
  const g = un({d: {lait: 12}, v6: {heures_sans_robot: 5, derniere_traite: '2026-12-20T23:20:00'}});
  ok(() => Math.round(g.a('9801').retard_h) === 31 && !g.a('9801').signes.some(s => /^lait/.test(s.code)), 'E17 : on prend le plus grand (31 h) : le lait n\'est pas cru');
});
fin('sante2_cq_serveur_test');
