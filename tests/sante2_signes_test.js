/* Santé 2, A2 A4 A5 A8 : deux niveaux, signes graves, blocs, apprentissage du robot, cellules. node tests/sante2_signes_test.js */
'use strict';
const {ok, bloc, fin, J, monde, vache, series, codes} = require('./sante2_commun');

bloc('deux niveaux', () => {
  const g = monde();
  g.liste([vache('9801', {d: {lait: 34}}), vache('9802', {d: {lait: 34, rumination: 350}}), vache('9803', {d: {lait: 34.4, rumination: 355, ingestion: 243}}),
    vache('9804', {d: {temp_lait_max: 40}, n: {temp_lait_max: null}}), vache('9805', {niveau: 80}), vache('9806', {d: {rumination: 325}}),
    vache('9807', {criteres: ['Mammite AvD', 'Conductivité AvD']}), vache('9808', {criteres: ['Conductivité AvD']})]);
  ok(() => g.a('9801').niveau_alerte === 'a_surveiller' && g.a('9801').bloc === 'a_surveiller' && g.a('9801').nb_signes === 1 && codes(g.a('9801')) === 'lait', 'un seul signe (lait 85 %) : à surveiller');
  ok(() => !g.a('9801').diagnostic_obligatoire && g.a('9801').note_possible, 'à surveiller : aucune question obligatoire');
  ok(() => g.a('9802').bloc === 'a_examiner' && g.a('9802').niveau_alerte === 'a_examiner' && g.a('9802').nb_signes === 2 && !g.a('9802').diagnostic_obligatoire, '2 signes concordants (lait, rumination 70 %) : à examiner, sans obligation');
  ok(() => g.a('9803').nb_signes === 0 && g.a('9803').bloc === 'a_surveiller', 'juste au-dessus des seuils (86 %, 71 %, 81 %) : 0 signe');
  ok(() => g.a('9804').nb_graves === 1 && g.a('9804').bloc === 'a_examiner' && g.a('9804').gravite === 'grave' && g.a('9804').diagnostic_obligatoire, 'T° du lait 40 °C : 1 signe grave, diagnostic obligatoire');
  ok(() => g.a('9805').signes.some(s => s.code === 'horizon_80' && s.grave) && g.a('9805').bloc === 'a_examiner', 'attention Horizon 80 : signe grave');
  ok(() => g.a('9806').signes.some(s => s.code === 'rumination_65') && g.a('9806').bloc === 'a_examiner', 'rumination à 65 % : grave');
  ok(() => g.a('9807').signes.some(s => s.code === 'mammite_conductivite' && s.grave) && g.a('9807').bloc === 'a_examiner', '« Mammite » + « Conductivité » du robot ensemble : grave (cas trouvé par la vérification V4)');
  ok(() => g.a('9808').nb_graves === 0 && g.a('9808').bloc === 'a_surveiller' && codes(g.a('9808')) === 'quartier', '« Conductivité » seule : 1 signe simple');
});

bloc('retard et gravité (A2)', () => {
  const g = monde();
  g.liste([vache('9810', {d: {lait: 8, rumination: 50, temp_lait_max: 41}, v6: {heures_sans_robot: 14}})]);
  const a = () => g.a('9810');
  ok(() => a().gravite === 'grave' && /grave/.test(a().ligne) && /retard au robot \(14 h\)/.test(a().ligne), 'retard 14 h + lait 20 % + T° 41 + rumination 10 % : reste grave, la ligne dit les deux (« ' + (a() && a().ligne) + ' »)');
  ok(() => a().bloc === 'a_examiner' && a().diagnostic_obligatoire, '… à examiner, diagnostic obligatoire');
  ok(() => a().signes.some(s => s.code === 'temp_lait_40') && !a().signes.some(s => s.code === 'lait_50' && !s.neutralise), '… lait expliqué par le retard, T° comptée');
  g.liste([vache('9811', {d: {lait: 15}, v6: {heures_sans_robot: 19}})]);
  ok(() => g.a('9811').gravite === null && /retard au robot|Retard au robot/.test(g.a('9811').ligne) && g.a('9811').nb_graves === 0, 'retard seul avec chute de lait : pas de gravité (inchangé)');
  ok(() => g.a('9811').explique.some(e => e.motif === 'lait' && e.par === 'retard') && codes(g.a('9811')) === 'retard_robot', 'retard ≥ 12 h : la chute de lait est expliquée, le retard compte');
});

bloc('lait inconnu sans traite depuis plus de 24 h', () => {
  const g = monde();
  g.liste([vache('9812', {d: {lait: 16}, v6: {heures_sans_robot: 25}}), vache('9813', {d: {lait: 16}, v6: {derniere_traite: '2026-12-21T01:00'}}), vache('9814', {d: {lait: 16}})]);
  ok(() => !g.a('9812').signes.some(s => /^lait/.test(s.code)) && !g.a('9812').grave_si.some(t => /lait/.test(t)), 'heures_sans_robot 25 : le lait des 24 h est inconnu (ni signe ni grave)');
  ok(() => !g.a('9813').signes.some(s => /^lait/.test(s.code)), 'derniere_traite il y a plus de 24 h : pareil');
  ok(() => g.a('9814').signes.some(s => s.code === 'lait_50'), 'témoin : traite récente, lait 40 % = grave');
});

bloc('fraîche', () => {
  const g = monde();
  g.liste([vache('9815', {jours: 4, d: {lait: 10, rumination: 100, ingestion: 60}}),
    vache('9816', {jours: 4, v6: {ingestion_pct_fraiches: 80}, d: {temp_lait_max: 39.5}, n: {temp_lait_max: null}}),
    vache('9817', {jours: 4, criteres: ['Inactivité aiguë', 'Performance fraîche vêlée']}), vache('9818', {jours: 40, criteres: ['Inactivité aiguë']})]);
  ok(() => g.a('9815').nb_signes === 0 && g.a('9815').nb_graves === 0, 'fraîche : lait, rumination, ingestion pas comparés à sa normale');
  ok(() => codes(g.a('9816')) === 'ingestion_fraiche,temp_lait_fraiche' && g.a('9816').bloc === 'a_examiner', 'fraîche : 80 % des fraîches saines + T° 39,5 = 2 signes');
  ok(() => codes(g.a('9817')) === 'inactivite_fraiche,perf_fraiche' && g.a('9817').bloc === 'a_examiner', 'fraîche : inactivité aiguë + performance = 2 signes');
  ok(() => codes(g.a('9818')) === '', 'hors fraîche : « inactivité aiguë » ne compte pas');
  g.regler('sante.signes.fraiche_inactivite', 'non');
  ok(() => codes(g.a('9817')) === 'perf_fraiche', 'réglage « inactivité » à non : coupé');
});

bloc('apprentissage du robot (A5)', () => {
  const g = monde();
  const j3 = h => [19, 20, 21].map((d, i) => ({jour: '2026-12-' + d, traites: 2, hors_pousse: h[i], refus_hors_pousse: 0}));
  const appr = {apprend_robot: true, heures_sans_robot: 14, traites_3j: j3([1, 0, 0]), apprentissage_debut: '2026-12-19'};
  g.liste([vache('9820', {jours: 3, pourquoi: ['Pas venue au robot depuis 14 h'], v6: appr}),
    vache('9821', {v6: Object.assign({}, appr, {traites_3j: j3([2, 2, 2])})}),
    vache('9822', {v6: Object.assign({}, appr, {traites_3j: j3([2, 1, 2])})}),
    vache('9871', {criteres: ['Mammite AvG', 'Conductivité AvG'], d: {lait: 16}, v6: appr}),
    vache('9824', {v6: {heures_sans_robot: 14, groupe_robot: 'Traites matin/soir'}})],
    {a_pousser: [{numero: '9825', lactation: 1, jours_lactation: 40, v6: {apprend_robot: true, heures_sans_robot: 20, apprentissage_debut: '2026-11-10'}}]});
  const a = n => g.a(n);
  ok(() => a('9820').bloc === 'a_pousser' && a('9820').a_pousser.heures === 14 && a('9820').a_pousser.source === 'liste' && a('9820').a_pousser.jours_ok === 0, 'elle apprend : bloc « à pousser »');
  ok(() => /^À pousser · pas traite depuis 14 h · fraîche vêlée \(3 j\)$/.test(a('9820').ligne) && !/pas venue/i.test(a('9820').ligne), 'ligne : « ' + (a('9820') && a('9820').ligne) + ' », jamais « pas venue au robot »');
  ok(() => a('9820').nb_signes === 0 && a('9820').signes[0].neutralise.par === 'apprentissage' && a('9820').explique[0].motif === 'retard_robot', 'le retard est expliqué : « elle apprend le robot »');
  ok(() => a('9821').a_pousser === null && a('9821').nb_signes === 1 && a('9821').bloc === 'a_surveiller', '3 jours de suite avec 2 traites hors pousse : fini, le retard redevient 1 signe');
  ok(() => a('9822').a_pousser && a('9822').a_pousser.jours_ok === 1, '2, 1, 2 : pas fini (1 jour de suite)');
  ok(() => a('9871').bloc === 'a_examiner' && !!a('9871').a_pousser, 'elle apprend ET mammite : à examiner, avec « à pousser aussi »');
  ok(() => a('9871').signes.some(s => s.code === 'quartier' && !s.neutralise) && a('9871').signes.some(s => s.code === 'retard_robot' && s.neutralise), '… la mamelle alerte, pas le retard');
  ok(() => a('9824').bloc === 'a_surveiller' && a('9824').a_pousser === null && a('9824').explique[0].par === 'groupe_robot' && a('9824').nb_signes === 0, 'groupe « Traites matin/soir » : retard normal');
  ok(() => a('9825').bloc === 'a_pousser' && g.pour('E').vaches.some(v => v.numero === '9825') && !('a_pousser' in g.pour('E')), 'liste « a_pousser » du PC : la vache est dans « vaches », bloc « à pousser »');
  ok(() => /plus de 30 jours/.test(a('9825') && g.a('9825', 'K').a_pousser.texte) && !/30 jours/.test(a('9825').a_pousser.texte), 'apprend depuis plus de 30 jours : dit à Kevin, pas au salarié');
  ok(() => { const l = g.pour('E').vaches.map(v => v.attention.bloc); return l.indexOf('a_examiner') === 0 && l.lastIndexOf('a_pousser') < l.indexOf('a_surveiller'); }, 'ordre : à examiner, puis à pousser, puis à surveiller');
});

bloc('cellules (A8) et traitement', () => {
  const g = monde();
  const cel = {criteres: ['Indication Cellules'], v6: {cellules: 970, cellules_max_48h: 2155}};
  g.liste([vache('9830', cel), vache('9831', {criteres: ['Indication Cellules'], v6: {cellules: 970}}), vache('9832', Object.assign({}, cel, {d: {rumination: 350}})),
    vache('9833', Object.assign({}, cel, {traitement: {maladie: 'Mammite - Description', debut: '2026-12-15'}, d: {lait: 34}})),
    vache('9834', {d: {lait: 34, rumination: 350}, traitement: {maladie: 'Métrite', debut: '2026-12-15'}}),
    vache('9835', {d: {lait: 34, rumination: 350}, traitement: {maladie: 'Métrite', debut: '2026-12-15'}, series: series({lait: [44, 44, 44, 44, 44], rumination: [480, 470, 460, 470, 480]})}),
    vache('9836', {d: {lait: 34, rumination: 350}, traitement: {maladie: 'Métrite', debut: '2026-11-25'}}),
    vache('9837', {d: {temp_lait_max: 40.2}, traitement: {maladie: 'Métrite', debut: '2026-12-15'}}), vache('9838', {d: {lait: 34, rumination: 350}, reproduction: 'Ne pas inséminer'})]);
  const a = n => g.a(n);
  ok(() => a('9830').bloc === 'a_prelever' && a('9830').tache === 'prelever' && a('9830').niveau_alerte === 'a_examiner' && !a('9830').diagnostic_obligatoire, 'plus d\'1 million (maximum 48 h) sans autre signe : à prélever, sans questionnaire');
  ok(() => /^2 155 000 cellules, sans autre signe : prélever 2 pots et attendre$/.test(a('9830').ligne), 'ligne : « ' + (a('9830') && a('9830').ligne) + ' »');
  ok(() => a('9831').bloc === 'a_surveiller' && a('9831').nb_graves === 0, '970 sans maximum des 48 h : 1 signe, à surveiller');
  ok(() => a('9832').bloc === 'a_examiner' && a('9832').tache === null, 'plus d\'1 million avec un autre signe : à examiner');
  ok(() => a('9833').bloc === 'en_traitement' && a('9833').nb_graves === 0 && a('9833').signes.every(s => !/cellules|quartier/.test(s.code) || s.neutralise.par === 'traitement'), 'mammite en traitement : cellules et quartier neutralisés');
  ok(() => a('9834').bloc === 'en_traitement' && a('9834').niveau_alerte === 'a_surveiller' && a('9834').nb_signes === 2, 'autre traitement ≤ 21 j, sans signe grave : « en traitement »');
  ok(() => a('9835').bloc === 'a_examiner' && /^À revoir \(rumination −\d+ %, lait −23 %\)/.test(a('9835').ligne), '… mais 2 signes à −20 % des 4 jours d\'avant (règle du 16/11) : à revoir (« ' + (a('9835') && a('9835').ligne) + ' »)');
  ok(() => a('9836').bloc === 'a_examiner', 'soin de plus de 21 j : ne compte plus');
  ok(() => a('9837').bloc === 'a_examiner' && a('9837').diagnostic_obligatoire, 'en traitement avec T° 40,2 : signe grave, jamais caché');
  ok(() => /réforme déjà décidée/.test(a('9838').ligne), '« Ne pas inséminer » : étiquette « réforme déjà décidée »');
});

bloc('champs neufs bornés, ancienne liste', () => {
  const g = monde();
  g.liste([vache('9840', {v6: {origine: 'x'.repeat(99), traites_3j: [1, 2, 3, 4, 5].map(i => ({jour: '2026-12-1' + i, hors_pousse: 'abc'}))}}), {numero: '9841'}]);
  ok(() => { const v = g.pour().vaches.find(x => x.numero === '9840'); return v.v6.origine.length === 20 && v.v6.traites_3j.length === 3 && v.v6.traites_3j[0].hors_pousse === null; }, 'champs du PC recopiés et bornés');
  ok(() => { const a = g.a('9841'); return a.bloc === 'a_surveiller' && a.nb_signes === 0; }, 'vache sans aucun chiffre : pas d\'erreur');
});
fin('sante2_signes_test');
