/* Santé 2, A7 : liste trop vieille ou export manquant. node tests/sante2_perime_test.js */
'use strict';
const {ok, bloc, fin, J, monde, vache} = require('./sante2_commun');
const grave = () => vache('9801', {niveau: 85, d: {temp_lait_max: 40.3}, v6: {heures_sans_robot: 14}});

bloc('âge', () => {
  const g = monde();
  g.liste([grave()]);
  ok(() => g.pour().perime.oui === false && g.pour().perime.seuil_h === 26 && g.a('9801').diagnostic_obligatoire, 'liste de 1 h 40 : fraîche, diagnostic obligatoire');
  g.heure('2026-12-23T08:19:00');
  ok(() => g.pour().perime.oui === false, '25 h 59 : pas encore');
  g.heure('2026-12-23T12:00:00');
  const p = () => g.pour().perime;
  ok(() => p().oui && p().age_h === 29.7 && /trop vieille \(30 h\)/.test(p().texte), '29,7 h : périmée (« ' + (p() && p().texte) + ' »)');
  ok(() => !g.a('9801').diagnostic_obligatoire && !g.a('9801').temperatures_obligatoires && g.a('9801').note_possible, '… plus de question automatique, note possible');
  ok(() => g.a('9801').retard_h === null && !/\d+ h/.test(g.a('9801').ligne) && g.a('9801').signes.every(s => !/\d+ h/.test(s.txt)), '… heures sans traite cachées (ligne « ' + (g.a('9801') && g.a('9801').ligne) + ' »)');
  g.regler('sante.liste.perimee_h', '40');
  ok(() => g.pour().perime.oui === false, 'réglage à 40 h : fraîche');
});

bloc('exports', () => {
  const g = monde();
  g.liste([grave()], {exports_manquants: ['activite'], exports: [{nom: 'activite', ok: false, date_heure: '2026-12-22T05:58'}]});
  ok(() => g.pour().perime.oui && g.pour().perime.exports_manquants[0] === 'activite' && !g.a('9801').diagnostic_obligatoire, 'export « activite » manquant, liste de 1 h : périmée');
  g.liste([grave()], {exports_manquants: ['lots']});
  ok(() => g.pour().perime.oui === false && /il manque : lots/i.test(g.pour().perime.texte) && g.a('9801').diagnostic_obligatoire, '« lots » manquant : pas de gris, la phrase le dit');
  g.liste([grave()], {exports_manquants: ['dernieres_traites']});
  ok(() => g.pour().perime.oui === false && g.a('9801').retard_h === null && !/\d+ h/.test(g.a('9801').ligne), 'sans « dernieres_traites » : pas d\'heure de traite affichée');
  g.liste([grave()], {genere_le: ''});
  ok(() => g.pour().perime.oui === true, 'liste sans date : périmée');
});

bloc('note grave et bovin signalé gardent leur obligation', () => {
  const g = monde('2026-12-24T12:00:00');
  g.liste([grave(), vache('9802')]);
  g.note('9801', {rep: {categorie: 'grave'}});
  g.executer('var SIG = {"9802": {prenom: "Elise", motif: "couchée"}}; santeAttentionSignales_ = function () { return SIG; };');
  ok(() => g.pour().perime.oui && g.a('9801').diagnostic_obligatoire && g.a('9801').temperatures_obligatoires, 'note grave : températures et diagnostic gardés');
  ok(() => g.a('9802').diagnostic_obligatoire && g.a('9802').signes.some(s => s.code === 'couchee'), 'signalée couchée : diagnostic obligatoire gardé');
});

bloc('messages', () => {
  const g = monde();
  g.liste([vache('9803', {d: {lait: 36}})], {genere_le: '2026-12-21T16:00:00'}); g.note('9803');
  const urg = () => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []).filter(m => /URGENT/.test(String(m[4]))).length;
  g.liste([vache('9803', {d: {lait: 16}})]);
  g.heure('2026-12-23T12:00:00'); delete g.cache.sante_attention_ev;
  g.executer('santeAttentionPrevenir_({})');
  ok(urg() === 0, 'vache aggravée mais liste périmée : aucun message');
  g.heure('2026-12-22T08:00:00'); delete g.cache.sante_attention_ev;
  g.executer('santeAttentionPrevenir_({})');
  ok(urg() === 1, 'témoin : liste fraîche, le message part');
  /* message de 13 h (Sante.gs) */
  const rev = (numero, raisons, v6) => ({numero, mesures: {dernieres_24h: {lait: 40}}, v6, revoir: {heure: '13:05', raisons}});
  const liste13 = [rev('9804', ['pas venue au robot depuis 20 h'], {apprend_robot: true, heures_sans_robot: 20}), rev('9805', ['lait −25 % depuis ce matin'], {})];
  g.liste(liste13, {passage: '13h'});
  let n = g.feuilles.Messages.d.length, r = J(g.G.santeRevoirPrevenir_({}));
  const txt = () => g.feuilles.Messages.d.slice(n).map(m => String(m[4])).join(' | ');
  ok(() => /9805/.test(txt()) && !/9804/.test(txt()), 'message de 13 h : pas la vache dont le seul motif est expliqué (robot, elle apprend)');
  g.heure('2026-12-23T20:00:00'); n = g.feuilles.Messages.d.length;
  g.liste(liste13, {passage: '17h', genere_le: '2026-12-22T17:00:00'}); g.G.santeRevoirPrevenir_({});
  ok(g.feuilles.Messages.d.length === n, 'message de 17 h : rien si la liste est périmée');
});
fin('sante2_perime_test');
