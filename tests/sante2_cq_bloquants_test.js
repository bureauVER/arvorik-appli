/* Santé 2 : les 5 écarts bloquants du contrôle qualité (E1 à E5), un bloc par écart. Vaches INVENTÉES (98xx).
   node tests/sante2_cq_bloquants_test.js */
'use strict';
const C = require('./sante2_commun');
const {ok, bloc, fin, monde, vache, series, codes, K} = C;

/* la veille : une liste, puis une note ; le lendemain : une autre liste */
function deuxJours(avant, apres, note) {
  const g = monde('2026-12-21T08:00:00');
  g.liste(avant, {genere_le: '2026-12-21T06:20:00'});
  if (note) g.note('9801', note);
  g.liste(apres, {genere_le: '2026-12-22T06:20:00'}); g.heure('2026-12-22T08:00:00');
  return g;
}
const un = (o, liste) => { const g = monde(); g.liste([vache('9801', o)], liste); return g; };
const expliquee = texte => ({rep: {categorie: 'cause_expliquee', texte_propre: texte}, texte});

bloc('E1 : retard inconnu à la note, note « cause expliquée » qui parle du robot', () => {
  const v = o => vache('9801', Object.assign({jours: 3, v6: {heures_sans_robot: 14, origine: 'plessala'}}, o));
  /* la vache n'est PAS dans la liste du jour de la note : son retard à la note est inconnu */
  let g = deuxJours([vache('9802')], [v()], expliquee('Elle vient de Plessala et ne connaît pas le robot, c\'est normal qu\'elle ne vienne pas'));
  ok(() => { const a = g.a('9801'); return !a || (a.etat !== 'aggrave' && !a.diagnostic_obligatoire && !a.temperatures_obligatoires); }, 'E1 : pas de « s\'aggrave · pas venue au robot », aucune question');
  g = deuxJours([vache('9802')], [v({d: {temp_lait_max: 40.6}})], expliquee('Elle apprend le robot'));
  ok(() => g.a('9801').etat === 'aggrave' && g.a('9801').aggrave.raisons.some(r => /T° du lait/.test(r)), 'E1 : un autre signe compte toujours (T° du lait 40,6)');
  g = deuxJours([vache('9802')], [v()], expliquee('Elle s\'est cognée à la barrière'));
  ok(() => g.a('9801').etat === 'aggrave', 'E1 : note qui ne parle pas du robot : le retard reste un motif de retour');
});

bloc('E1 : cette explication s\'arrête avec l\'apprentissage ou avec la règle tirée de la note', () => {
  const v = o => vache('9801', {jours: 3, v6: Object.assign({heures_sans_robot: 14}, o)});
  let g = deuxJours([vache('9802')], [v({apprend_robot: false})], expliquee('Elle apprend le robot'));
  ok(() => g.a('9801').etat === 'aggrave', 'E1 : le PC dit qu\'elle n\'apprend plus : le retard compte de nouveau');
  for (const decision of ['expiree', 'annuler']) {
    const g2 = monde('2026-12-21T08:00:00'), mot = 'Les vaches de Plessala apprennent le robot';
    g2.liste([vache('9802')], {genere_le: '2026-12-21T06:20:00'});
    const rep = {statut: 'compris', note_id: 'N1', categorie: 'cause_expliquee', texte_propre: mot, actions: []};
    g2.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: '9801', texte: mot}, rep);
    g2.ecrire(K, 'sante.regle_decider', Object.assign({id: rep.regle_proposee.id, decision: 'valider'}, decision === 'expiree' ? {fin: '2026-12-21'} : {}));
    if (decision === 'annuler') g2.ecrire(K, 'sante.regle_decider', {id: rep.regle_proposee.id, decision: 'annuler'});
    g2.liste([v({})], {genere_le: '2026-12-23T06:20:00'}); g2.heure('2026-12-23T08:00:00');
    ok(() => g2.a('9801') && g2.a('9801').etat === 'aggrave', 'E1 : règle ' + (decision === 'expiree' ? 'expirée' : 'annulée') + ' : elle ne couvre plus');
  }
});

const tr = {maladie: 'Mammite AvG', debut: '2026-12-20'};
const q = o => Object.assign({AVG: {conductivite: 75}, AVD: {conductivite: 66}, ARG: {conductivite: 66}, ARD: {conductivite: 66}}, o);
const flambe = {traitement: tr, q: q({ARD: {conductivite: 110, alerte: true}}), criteres: ['Mammite ArD', 'Conductivité ArD', 'Indication Cellules'], v6: {cellules: 5000}};
bloc('E2 : « Mammite » + « Conductivité » pendant un traitement', () => {
  let g = un(flambe);
  ok(() => { const a = g.a('9801'); return a.bloc === 'a_examiner' && a.signes.some(s => s.code === 'mammite_conductivite' && !s.neutralise); }, 'E2 : jamais neutralisé par le traitement : à examiner');
  g = deuxJours([vache('9801', {traitement: tr, q: q()})], [vache('9801', flambe)], {});
  ok(() => g.a('9801') && g.a('9801').etat === 'aggrave', 'E2 : après une note, l\'autre quartier qui flambe la fait revenir « s\'aggrave »');
  g = deuxJours([vache('9801', {traitement: tr, q: q()})], [vache('9801', {traitement: tr, q: q({ARD: {conductivite: 80}})})], {});
  ok(() => g.a('9801') && g.a('9801').aggrave.raisons.some(r => /conductivité en hausse \(arrière droit/.test(r)), 'E2 : après une note, la hausse de conductivité compte pendant le traitement');
  g = deuxJours([vache('9801', {traitement: tr, q: q()})], [vache('9801', {traitement: tr, q: q({ARD: {conductivite: 66, alerte: true}})})], {});
  ok(() => g.a('9801') && g.a('9801').aggrave.raisons.some(r => /nouvelle alerte du robot \(alerte ard\)/.test(r)), 'E2 : après une note, une nouvelle alerte de quartier compte');
});

bloc('E3 : un soin fini n\'explique plus rien après 3 jours', () => {
  const soin = fin => ({maladie: 'Mammite - E-Coli', debut: '2026-12-05', fin});
  const o = fin => ({traitement: soin(fin), d: {lait: 27}, criteres: ['Indication Cellules', 'Conductivité ArD'], v6: {cellules: 642}});
  let g = un(o('2026-12-09T18:00'));
  ok(() => { const a = g.a('9801'); return a.bloc === 'a_examiner' && a.nb_signes >= 2; }, 'E3 : soin fini depuis 13 jours : les signes comptent, à examiner');
  ok(() => /soin fini le 09\/12/.test(g.a('9801').ligne) && /rechute possible/.test(g.a('9801').ligne), 'E3 : la carte dit « soin fini le 09/12 (rechute possible) »');
  g = un(o('2026-12-19T18:00'));
  ok(() => g.a('9801').bloc === 'en_traitement', 'E3 : fini il y a 3 jours : encore « en traitement »');
  g = un(o('2026-12-18T18:00'));
  ok(() => g.a('9801').bloc === 'a_examiner', 'E3 : fini il y a 4 jours : plus « en traitement »');
  g = un(o(''));
  /* 3e tour (G4) : un soin sans date de fin vaut 7 jours, puis 3 ; commencé il y a 17 jours, il n'explique plus rien */
  ok(() => g.a('9801').bloc === 'a_examiner' && /fin non notée/.test(g.a('9801').ligne), 'E3 : soin sans date de fin commencé il y a 17 jours : les signes comptent');
  g = un(o('2026-12-09T18:00'));
  g.G.santeSignesSoins_ = () => ({'9801': [{debut: '2026-12-05', maladie: 'Mammite', fin: ''}]});
  ok(() => g.a('9801').bloc === 'a_examiner', 'E3 : le même soin noté dans l\'appli sans fin ne prolonge pas le soin fini d\'après Horizon');
  g.regler('sante.signes.apres_soin_j', 20);
  ok(() => g.a('9801').bloc === 'en_traitement', 'E3 : le « 3 jours » est un réglage');
  ok(() => g.G.santeSignesReglages_().apres_soin_j !== undefined && /proposition à valider par Kevin/.test(g.executer('SIGNES_REGLAGES.filter(function (r) { return r.cle === "sante.signes.apres_soin_j"; })[0].titre')), 'E3 : réglage marqué « proposition à valider par Kevin »');
});

/* fraîche à J3 : les jours après le vêlage (le 19/12) sont le 20 et le 21 */
const sf = series({rumination: [500, 500, 500, 500, 500], ingestion: [300, 300, 300, 300, 300]});
bloc('E4 : ingestion ou rumination effondrée = signe grave', () => {
  const g1 = un({jours: 3, series: sf, d: {ingestion: 0, rumination: 0}, v6: {ingestion_pct_fraiches: 0}});
  ok(() => { const a = g1.a('9801'); return a.bloc === 'a_examiner' && a.gravite === 'grave' && a.diagnostic_obligatoire; }, 'E4 : fraîche J3, ingestion 0, sans note : à examiner, grave');
  const g2 = un({jours: 3, series: sf, d: {ingestion: 0, rumination: 500}});
  ok(() => g2.a('9801').signes.some(s => s.grave && /ingestion/.test(s.txt)), 'E4 : sans « % des fraîches » : comparée à sa moyenne depuis le vêlage');
  const g3 = un({jours: 3, series: sf, d: {rumination: 200}, v6: {ingestion_pct_fraiches: 100}});
  ok(() => g3.a('9801').signes.some(s => s.grave && /rumination/.test(s.txt)) && g3.a('9801').bloc === 'a_examiner', 'E4 : fraîche, rumination à 40 % : signe grave');
  const g4 = un({d: {ingestion: 120}});
  ok(() => g4.a('9801').signes.some(s => s.grave && /ingestion/.test(s.txt)) && g4.a('9801').bloc === 'a_examiner', 'E4 : ingestion à 40 % de sa normale : signe grave');
  const g5 = un({d: {ingestion: 165}});
  ok(() => g5.a('9801').nb_graves === 0 && g5.a('9801').bloc === 'a_surveiller', 'E4 : à 55 %, signe simple seulement');
  /* règle de groupe « ration » : n'enlève jamais un signe grave */
  const g = monde('2026-12-21T08:00:00');
  g.liste([vache('9801')], {genere_le: '2026-12-21T06:20:00'});
  const rep = {statut: 'compris', note_id: 'N1', categorie: 'cause_expliquee', texte_propre: 'Les vaches mangent moins, changement de ration', actions: []};
  g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: '9801', texte: rep.texte_propre}, rep);
  g.ecrire(K, 'sante.regle_decider', {id: rep.regle_proposee.id, decision: 'valider'});
  g.liste([vache('9801', {d: {ingestion: 0, lait: 24, rumination: 340}})]); g.heure('2026-12-22T08:00:00');
  ok(() => { const a = g.a('9801'); return a && a.bloc === 'a_examiner' && a.nb_graves >= 1; }, 'E4 : règle « ration », ingestion 0 : la vache reste dans la liste, à examiner');
});

bloc('E5 : vache sans normale dans la liste', () => {
  const s = series({lait: [55, 46, 39, 47, 46], ingestion: [163, 129, 104, 66, 116], rumination: [607, 550, 502, 471, 530]});
  const sans = vache('9801', {series: s, d: {lait: 34, ingestion: 66, rumination: 463}});
  delete sans.normale;
  const g = monde(); g.liste([sans]);
  ok(() => codes(g.a('9801')).split(',').filter(c => c === 'lait' || c === 'ingestion').length === 2, 'E5 : lait et ingestion comparés à la moyenne des 4 jours d\'avant');
  ok(() => g.a('9801').bloc === 'a_examiner' && /4 jours/.test(g.a('9801').signes.filter(x => x.code === 'lait')[0].txt), 'E5 : à examiner, et la carte dit « moyenne des 4 jours »');
});
fin('sante2_cq_bloquants_test');
