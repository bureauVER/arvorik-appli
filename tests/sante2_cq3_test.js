/* Santé 2, 3e passage du contrôle qualité (26/12) : G1 à G4. Vaches INVENTÉES (98xx). node tests/sante2_cq3_test.js */
'use strict';
const C = require('./sante2_commun');
const {ok, bloc, fin, monde, vache, series, codes} = C;

const S = o => series(Object.assign({lait: [40, 40, 40, 40, 40], rumination: [500, 500, 500, 500, 500], ingestion: [300, 300, 300, 300, 300], temp_lait_max: [38.6, 38.6, 38.6, 38.6, 38.6]}, o));
/* la veille à 3 h de retard, note ; le lendemain une autre liste. Règle de groupe NON validée */
function lendemain(texte, apres, o = {}) {
  const g = monde('2026-12-21T08:00:00');
  g.liste(o.absente ? [vache('9802')] : [vache('9801', {series: S(), jours: apres.jours, v6: {heures_sans_robot: 3}})], {genere_le: '2026-12-21T06:20:00'});
  g.note('9801', {texte, rep: {categorie: 'cause_expliquee', texte_propre: texte}});
  g.liste([vache('9801', Object.assign({series: S()}, apres))]); g.heure('2026-12-22T08:00:00');
  return g.a('9801');
}
const h = (x, o = {}) => Object.assign({v6: {heures_sans_robot: x}}, o);
const mot = 'Elle apprend le robot, c\'est normal qu\'elle ne vienne pas';
const examiner = a => !!a && a.bloc === 'a_examiner' && a.diagnostic_obligatoire;

bloc('G1 : la note d\'apprentissage n\'explique que « pas venue au robot »', () => {
  for (const [nom, o] of [['présente le jour de la note', {}], ['absente', {absente: true}]]) {
    ok(() => examiner(lendemain(mot, h(14, {d: {lait: 18}}), o)), 'G1 : ' + nom + ' : lait à 45 % de sa moyenne, 14 h : à examiner');
    ok(() => examiner(lendemain(mot, h(14, {jours: 8, d: {lait: 12}}), o)), 'G1 : ' + nom + ' : fraîche J8, lait à 30 % : à examiner');
  }
  ok(() => examiner(lendemain(mot, h(14, {d: {temp_lait_max: 41}}))), 'G1 : T° du lait 41 : à examiner');
  ok(() => examiner(lendemain(mot, h(14, {d: {rumination: 225}}))), 'G1 : rumination à 45 % : à examiner');
  ok(() => examiner(lendemain(mot, h(14, {d: {ingestion: 135}}))), 'G1 : ingestion à 45 % : à examiner');
  ok(() => lendemain(mot, h(14)) === null, 'G1 : tout va bien : reste « vue »');
  ok(() => lendemain(mot, h(14, {d: {lait: 36}})) === null, 'G1 : lait à 90 % de sa moyenne : reste « vue »');
  ok(() => lendemain(mot, h(14, {d: {lait: 24}, series: S({lait: [24, 24, 24, 24, 24]})}), {absente: true}) === null, 'G1 : lait bas mais stable (sa moyenne des 4 jours) : reste « vue »');
});

bloc('G2 : seule une note d\'apprentissage ou d\'arrivée excuse le retard', () => {
  const revient = a => !!a && a.etat === 'aggrave';
  for (const t of ['Elle boite, elle vient mal au robot', 'Le robot était en panne hier', 'À mon arrivée elle mangeait', 'Elle s\'est cognée au robot'])
    ok(() => revient(lendemain(t, h(20))), 'G2 : « ' + t + ' » n\'excuse pas 20 h de retard');
  ok(() => revient(lendemain('Elle vient de Plessala mais elle boite', h(20))), 'G2 : une boiterie dite dans la note : pas d\'excuse');
  for (const t of [mot, 'Toutes ces vaches viennent de Plessala et ne connaissent pas le robot', 'Elle ne connaît toujours pas le robot, elle le découvre',
    'Arrivée d\'un autre troupeau la semaine dernière', 'Primipare qui débute au robot', 'En apprentissage'])
    ok(() => lendemain(t, h(20)) === null, 'G2 : « ' + t + ' » excuse 20 h de retard');
});

bloc('G4 : soin du PC sans date de fin : 7 jours comme dans l\'appli', () => {
  const jouer = debut => { const g = monde(); g.liste([vache('9801', {d: {lait: 30, ingestion: 180}, traitement: {maladie: 'Boiterie', debut}})]); return g.a('9801'); };
  ok(() => jouer('2026-12-12').bloc === 'en_traitement', 'G4 : commencé il y a 10 jours : en traitement');
  ok(() => jouer('2026-12-11').bloc === 'a_examiner' && /fin non notée/.test(jouer('2026-12-11').ligne), 'G4 : commencé il y a 11 jours : les signes comptent');
});

const soin = {maladie: 'Mammite AvG', debut: '2026-12-20', quartiers: ['AVG']};
const q = o => Object.assign({AVG: {conductivite: 80, alerte: true}, AVD: {conductivite: 66}, ARG: {conductivite: 66}, ARD: {conductivite: 66}}, o);
const mam = o => vache('9801', Object.assign({traitement: soin, series: S({lait: [30, 30, 30, 30, 30], rumination: [450, 450, 450, 450, 450], ingestion: [270, 270, 270, 270, 270]}),
  criteres: ['Mammite AvG', 'Conductivité AvG'], q: q(), d: {lait: 36, rumination: 500, ingestion: 300}, v6: {cellules: 2000}}, o));
const apresNote = o => { const g = monde('2026-12-21T08:00:00'); g.liste([mam({})], {genere_le: '2026-12-21T06:20:00'}); g.note('9801', {}); g.liste([mam(o)]); g.heure('2026-12-22T08:00:00'); return g.a('9801'); };
bloc('G3 : « va mieux » regarde aussi les autres quartiers et les cellules', () => {
  const seul = o => { const g = monde(); g.liste([mam(o)]); return g.a('9801'); };
  ok(() => !seul({}).diagnostic_obligatoire, 'référence : va mieux, pas d\'obligation');
  ok(() => seul({q: q({ARD: {conductivite: 110}})}).diagnostic_obligatoire, 'G3 : un autre quartier plus haut, sans alerte : obligatoire');
  ok(() => !apresNote({}).diagnostic_obligatoire, 'référence après note');
  ok(() => apresNote({q: q({ARD: {conductivite: 72}})}).diagnostic_obligatoire, 'G3 : autre quartier 66 → 72 depuis la note : obligatoire');
  ok(() => apresNote({v6: {cellules: 12000}}).diagnostic_obligatoire, 'G3 : cellules 2 000 → 12 000 depuis la note : obligatoire');
  ok(() => !apresNote({v6: {cellules: 1500}}).diagnostic_obligatoire, 'G3 : cellules en baisse : pas d\'obligation');
});
fin('sante2_cq3_test');
