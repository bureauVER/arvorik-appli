/* Santé 2, A6 : règles de groupe (proposer, valider en 1 clic, périmètre, motif, fin, annuler). node tests/sante2_regles_test.js */
'use strict';
const {ok, bloc, fin, monde, vache, K, X, E} = require('./sante2_commun');
const NOTE = 'Toutes les vaches de Plessala ne connaissent pas le robot : ne pas venir est normal.';
const pl = (numero, o = {}) => vache(numero, Object.assign({jours: 30, pourquoi: ['Venue de Plessala, pas venue au robot depuis 14 h'], v6: {heures_sans_robot: 14}}, o));
const liste = () => [pl('9801'), pl('9802'), pl('9803'), vache('9804', {v6: {heures_sans_robot: 14}}), vache('9805')];

bloc('ancienne liste (sans champ neuf)', () => {
  const g = monde('2026-12-21T07:00:00');
  g.liste(liste(), {genere_le: '2026-12-21T05:03:00'});
  const rep = {statut: 'compris', note_id: 'N1', categorie: 'deja_vue', texte_propre: NOTE, actions: []};
  ok(() => { g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: '9801', texte: NOTE}, rep); return !!rep.regle_proposee; }, 'note de plusieurs vaches : règle proposée dans la réponse');
  const r = () => rep.regle_proposee;
  ok(() => r().statut === 'proposee' && r().critere === 'apprentissage' && r().motifs.join() === 'retard_robot' && r().condition_fin === 'fin_apprentissage', 'critère « apprentissage », motif « retard_robot » seulement');
  ok(() => r().animaux.join() === '9801,9802,9803', 'cochées d\'office : celles dont la liste dit « Plessala » (pas la 9804)');
  ok(() => r().debut === '2026-12-21' && r().fin === '2027-01-11', 'date de fin obligatoire : 21 jours');
  ok(() => g.a('9802').nb_signes === 1 && g.a('9802').bloc === 'a_surveiller', 'tant que ce n\'est pas validé : rien ne change');
  ok(() => g.pour('K').regles_proposees.length === 1 && g.pour('K').regles.length === 0 && !('regles_proposees' in g.pour('E')), 'proposition visible de la direction seulement');
  g.note('9801', {texte: NOTE}); g.note('9805', {texte: 'elle boite un peu'});
  ok(() => g.pour('K').regles_proposees.length === 1, 'pas de 2e proposition identique ; une note d\'une seule vache ne propose rien');
  ok(() => { const x = g.appel(E, 'sante.regle_decider', {_ecriture: true, _id: 'r0', id: r().id, decision: 'valider'}); return !x.ok && /Réservé/.test(x.erreur); }, 'un salarié ne peut pas valider (contrôlé au serveur)');
  ok(() => { const x = g.appel(E, 'sante.regles', {}); return !x.ok && /Réservé/.test(x.erreur); }, '… ni lire les règles');
  ok(() => { const x = g.ecrire(K, 'sante.regle_decider', {id: r().id, decision: 'valider', fin: '2027-06-01'}); return !x.ok && /60 jours/.test(x.erreur); }, 'fin à plus de 60 jours : refusée');
  ok(() => { const x = g.ecrire(K, 'sante.regle_decider', {id: r().id, decision: 'valider', animaux: ['9801', '9802']}); return x.ok && x.regle.statut === 'active' && x.regle.animaux.join() === '9801,9802'; }, 'Kevin valide en 1 clic, et décoche la 9803');
  g.liste(liste(), {genere_le: '2026-12-22T06:20:00'}); g.heure('2026-12-22T08:00:00');
  ok(() => g.a('9802').bloc === 'a_pousser' && g.a('9802').nb_signes === 0 && g.a('9802').a_pousser.source === 'regle' && g.a('9802').explique[0].par === 'apprentissage' && g.a('9802').explique[0].id === r().id, 'liste du lendemain : « à pousser », pas de retour en alerte');
  ok(() => g.a('9803').nb_signes === 1 && g.a('9804').nb_signes === 1, 'la vache décochée et la vache hors règle : inchangées');
  g.liste([pl('9802', {d: {temp_lait_max: 40.4}})]);
  ok(() => g.a('9802').bloc === 'a_examiner' && g.a('9802').diagnostic_obligatoire, 'un vrai signe passe quand même (T° 40,4)');
  g.liste([pl('9802', {jours: 120, criteres: ['Mammite AvG'], d: {rumination: 330}, v6: {heures_sans_robot: 14}})]);
  ok(() => g.a('9802').bloc === 'a_examiner' && g.a('9802').nb_signes === 2, 'mamelle + rumination : « à examiner », la règle ne cache que le robot');
  ok(() => { const x = g.ecrire(X, 'sante.regle_decider', {id: r().id, decision: 'annuler'}); return x.ok && x.regle.statut === 'annulee'; }, 'Xavier (direction) annule');
  g.liste(liste());
  ok(() => g.a('9802').nb_signes === 1, 'annulée : effet au prochain affichage');
});

bloc('liste neuve : la règle s\'éteint vache par vache, puis à la date', () => {
  const g = monde('2026-12-21T07:00:00');
  const n = (numero, o) => pl(numero, {pourquoi: [], v6: Object.assign({heures_sans_robot: 14, origine: 'plessala', apprend_robot: true}, o)});
  g.liste([n('9811'), n('9812', {apprend_robot: null})]);
  g.executer('var REP = {statut: "compris", note_id: "N2", categorie: "deja_vue", texte_propre: ' + JSON.stringify(NOTE) + ', actions: []}; santeAttentionNote_({prenom: "Kevin", role: "kevin"}, {animal: "9811", texte: "x"}, REP);');
  const id = () => g.executer('REP.regle_proposee.id');
  ok(() => g.executer('REP.regle_proposee.animaux.join()') === '9811', 'cochées : même origine et apprend le robot');
  ok(() => g.ecrire(K, 'sante.regle_decider', {id: id(), decision: 'valider'}).ok, 'validée');
  g.liste([n('9813')]);
  ok(() => g.a('9813').explique.some(e => e.motif === 'retard_robot'), 'une nouvelle vache de Plessala qui apprend : couverte');
  g.liste([n('9813', {apprend_robot: false})]);
  ok(() => g.a('9813').a_pousser === null && g.a('9813').nb_signes === 1, 'elle a fini d\'apprendre : la règle ne vaut plus pour elle');
  g.liste([n('9813')], {genere_le: '2027-01-12T06:00:00'}); g.heure('2027-01-12T07:00:00');
  ok(() => g.a('9813').a_pousser !== null && g.a('9813').explique.every(e => e.par !== 'regle') && g.pour('K').regles.length === 0 && g.pour('K').regles.length === 0, 'date de fin passée : finie');
});

bloc('règle « ration » : un signe grave reste', () => {
  const g = monde('2026-12-22T07:00:00');
  const v = (numero, d) => vache(numero, {d, v6: {lot: 'A'}});
  g.liste([v('9821', {lait: 32, ingestion: 230}), v('9822', {lait: 18})]);
  g.executer('var REP = {statut: "compris", note_id: "N3", categorie: "a_surveiller", texte_propre: "Tout le lot : nouveau silo, la ration a changé.", actions: []}; santeAttentionNote_({prenom: "Kevin", role: "kevin"}, {animal: "9821", texte: "x"}, REP);');
  ok(() => g.executer('REP.regle_proposee.motifs.join()') === 'lait,rumination,ingestion' && g.executer('REP.regle_proposee.critere') === 'animaux', 'ration : motifs lait, rumination, ingestion');
  ok(() => g.ecrire(K, 'sante.regle_decider', {id: g.executer('REP.regle_proposee.id'), decision: 'valider'}).ok, 'validée');
  ok(() => g.a('9822').bloc === 'a_examiner' && g.a('9822').signes.some(s => s.code === 'lait_50' && !s.neutralise), 'règle « lait » + lait 45 % : reste « à examiner »');
  g.liste([vache('9821', {d: {lait: 32, ingestion: 230}})]);
  ok(() => { const s = g.pour('K').vaches.find(x => x.numero === '9821'); return !s || s.attention.nb_signes === 0; }, 'les signes simples du motif sont neutralisés');
  const rep = {statut: 'compris', note_id: 'N4', categorie: 'grave', texte_propre: NOTE, actions: []};
  g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: '9821', texte: NOTE}, rep);
  ok(!rep.regle_proposee, 'note grave : jamais de règle proposée');
});
fin('sante2_regles_test');
