/* Santé 2, 2e passage du contrôle qualité (26/12). Vaches INVENTÉES (98xx). node tests/sante2_cq2_test.js */
'use strict';
const C = require('./sante2_commun');
const {ok, bloc, fin, monde, vache, series, codes} = C;

const mot = 'Elle apprend le robot, c\'est normal qu\'elle ne vienne pas';
const expliquee = {texte: mot, rep: {categorie: 'cause_expliquee', texte_propre: mot}};
function deuxJours(avant, apres, note) {
  const g = monde('2026-12-21T08:00:00');
  g.liste(avant, {genere_le: '2026-12-21T06:20:00'});
  if (note) g.note('9801', note);
  g.liste(apres, {genere_le: '2026-12-22T06:20:00'}); g.heure('2026-12-22T08:00:00');
  return g;
}
const un = (o, liste) => { const g = monde(); g.liste([vache('9801', o)], liste); return g; };
const libre = a => !a || (a.etat !== 'aggrave' && !a.diagnostic_obligatoire && !a.temperatures_obligatoires);

bloc('F1 : « Temps d\'absence » est le même motif que « pas venue au robot »', () => {
  const v = o => vache('9801', Object.assign({jours: 3, criteres: ['Temps d\'absence'], v6: {heures_sans_robot: 15, origine: 'plessala'}}, o));
  let g = deuxJours([vache('9802')], [v()], expliquee);
  ok(() => libre(g.a('9801')), 'F1 : absente le jour de la note : le critère ne la fait pas revenir');
  g = deuxJours([vache('9801', {v6: {heures_sans_robot: 3}})], [v()], expliquee);
  ok(() => libre(g.a('9801')), 'F1 : présente le jour de la note : le critère ne la fait pas revenir');
  g = deuxJours([vache('9802')], [v({criteres: ['Temps d\'absence', 'Indication Cellules']})], expliquee);
  ok(() => g.a('9801').etat === 'aggrave' && /cellules/.test(g.a('9801').aggrave.raisons.join()), 'F1 : une autre alerte neuve compte toujours');
  g = deuxJours([vache('9802')], [v({criteres: ['Inactivité aiguë']})], expliquee);
  ok(() => g.a('9801').etat === 'aggrave', 'F1 : « inactivité » n\'est pas excusée par la note');
  g = deuxJours([vache('9802')], [v()], {texte: 'Cognée', rep: {categorie: 'cause_expliquee', texte_propre: 'Elle s\'est cognée'}});
  ok(() => g.a('9801').etat === 'aggrave', 'F1 : note qui ne parle pas du robot : le critère compte');
});

bloc('9478 : deux chiffres de lait dans la liste : le plus petit', () => {
  const v = (s057, d) => Object.assign(vache('9801', {d: {lait: d}, criteres: ['Conductivité AvG']}), {valeurs: {S057: s057}});
  const g = monde(); g.liste([v(25.8, 46.6)]);
  ok(() => { const a = g.a('9801'); return a.bloc === 'a_examiner' && /lait/.test(codes(a)) && a.nb_signes === 2; }, '9478 : 25,8 kg (et non 46,6) : lait + quartier, à examiner');
  g.liste([v(46.6, 25.8)]);
  ok(() => /lait/.test(codes(g.a('9801'))), 'le plus petit, dans les deux sens');
  g.liste([v(0, 40)]);
  ok(() => !/lait/.test(codes(g.a('9801'))), 'un chiffre à 0 n\'est pas un lait : ignoré');
});

const q = o => Object.assign({AVG: {conductivite: 80, alerte: true}, AVD: {conductivite: 66}, ARG: {conductivite: 66}, ARD: {conductivite: 66}}, o);
const soin = {maladie: 'Mammite AvG', debut: '2026-12-20', quartiers: ['AVG']};
const jours4 = series({lait: [30, 30, 30, 30, 30], rumination: [450, 450, 450, 450, 450], ingestion: [270, 270, 270, 270, 270]});
const mam = o => vache('9801', Object.assign({traitement: soin, series: jours4, criteres: ['Mammite AvG', 'Conductivité AvG'], q: q(), d: {lait: 36, rumination: 500, ingestion: 300}}, o));
bloc('F2 : mammite en soin qui va mieux et garde ses deux alertes', () => {
  const g = un({traitement: soin, series: jours4, criteres: ['Mammite AvG', 'Conductivité AvG'], q: q(), d: {lait: 36, rumination: 500, ingestion: 300}});
  ok(() => { const a = g.a('9801'); return a.bloc === 'a_examiner' && !a.diagnostic_obligatoire && a.gravite !== 'grave' && /va mieux/.test(a.ligne); }, 'F2 : lait en hausse, même quartier : à examiner, sans diagnostic obligatoire');
  let g2 = deuxJours([mam()], [mam()], {});
  ok(() => { const a = g2.a('9801'); return a && a.bloc === 'a_examiner' && !a.diagnostic_obligatoire; }, 'F2 : après une note : toujours affichée, sans obligation');
  const oblige = (o, m) => { const h = monde(); h.liste([mam(o)]); ok(() => { const a = h.a('9801'); return a.bloc === 'a_examiner' && a.diagnostic_obligatoire; }, m); };
  oblige({criteres: ['Mammite AvG', 'Conductivité AvG', 'Mammite ArD'], q: q({ARD: {conductivite: 110, alerte: true}})}, 'F2 : un AUTRE quartier flambe : obligatoire');
  oblige({d: {lait: 30, rumination: 450, ingestion: 270}}, 'F2 : stable (ne va pas mieux) : obligatoire');
  oblige({d: {lait: 24, rumination: 500, ingestion: 300}}, 'F2 : lait en baisse de 20 % : obligatoire');
  oblige({d: {lait: 36, rumination: 500, ingestion: 300, temp_lait_max: 39.8}}, 'F2 : T° du lait en hausse : obligatoire');
  oblige({traitement: {maladie: 'Mammite AvG', debut: '2026-12-20'}}, 'F2 : quartier soigné inconnu : obligatoire');
  oblige({series: {}}, 'F2 : pas de jours d\'avant : obligatoire');
});

bloc('E3 : soin noté dans l\'appli sans date de fin : 7 jours, puis 3', () => {
  const jouer = debut => {
    const g = monde();
    g.G.santeSoinsLire_ = () => [{animal: '9801', date: debut, probleme: 'Boiterie', produit_donne: 'x', statut: ''}];
    g.liste([vache('9801', {d: {lait: 30, ingestion: 180}})]);
    return g.a('9801');
  };
  ok(() => jouer('2026-12-16').bloc === 'en_traitement', 'commencé il y a 6 jours : en traitement');
  ok(() => jouer('2026-12-12').bloc === 'en_traitement', 'commencé il y a 10 jours : encore en traitement (7 + 3)');
  ok(() => jouer('2026-12-11').bloc === 'a_examiner', 'commencé il y a 11 jours : les signes comptent');
  ok(() => /soin du 11\/12, fin non notée/.test(jouer('2026-12-11').ligne) && !/soin fini le/.test(jouer('2026-12-11').ligne), 'la carte n\'invente pas une date de fin');
});

bloc('E4 : fraîche à 0 d\'ingestion et 0 de rumination', () => {
  for (const jours of [1, 2, 6]) {
    const g = un({jours, d: {rumination: 0, ingestion: 0}});
    ok(() => { const a = g.a('9801'); return a.bloc === 'a_examiner' && a.nb_graves > 0; }, 'E4 : J' + jours + ' sans pourcentage du PC : grave');
  }
  ok(() => un({jours: 1, d: {rumination: 0, ingestion: null}}).a('9801').nb_graves === 0, 'une mesure absente n\'est pas un 0');
});

bloc('note « elle apprend le robot » sans règle : 21 jours', () => {
  const jouer = age => {
    const g = monde('2026-12-21T08:00:00');
    g.liste([vache('9802')], {genere_le: '2026-12-21T06:20:00'}); g.note('9801', expliquee);
    const f = g.feuilles.Sante_attention; f.d[f.d.length - 1][0] = new Date(Date.now() - age * 864e5);
    g.liste([vache('9801', {v6: {heures_sans_robot: 15}})], {genere_le: '2026-12-22T06:20:00'}); g.heure('2026-12-22T08:00:00');
    return g.a('9801');
  };
  ok(() => jouer(20) === null, '20 jours : vaut encore');
  ok(() => { const a = jouer(22); return a && a.etat === 'liste' && a.bloc === 'a_surveiller' && !a.diagnostic_obligatoire; }, '22 jours : elle revient dans la liste, sans question forcée');
});

bloc('F3 : tarie ou pas au robot : pas de retard au robot', () => {
  for (const [nom, v6] of [['tarie', {tarie: true}], ['pas au robot', {au_robot: false}]]) {
    const a = un({v6: Object.assign({heures_sans_robot: 200}, v6)}).a('9801');
    ok(() => a && !a.sans_traite_long && !/retard_robot/.test(codes(a)) && a.bloc === 'a_surveiller', 'F3 : ' + nom + ' : ni « à examiner » ni « la ramener »');
  }
  ok(() => un({v6: {heures_sans_robot: 200, au_robot: true}}).a('9801').sans_traite_long, 'au robot : inchangé');
});
fin('sante2_cq2_test');
