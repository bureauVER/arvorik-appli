/* Santé 2, fusion sur la 0.7.3 : un texte reçu ne devient jamais une formule dans les 4 onglets neufs (prélèvements, règles, retours,
   relance), et il se relit tel quel. Données INVENTÉES. node tests/sante2_cases_texte_test.js */
'use strict';
const {ok, bloc, fin, J, monde, vache, K, E} = require('./sante2_commun');
const PIEGES = ['=1+1', '+cmd', '-2+3', '@SOMME(A1)', ' =1+1', '\u200b=1+1'];
/* une case dangereuse = un texte dont le premier signe visible est = + - @, sans apostrophe devant (un nombre signé reste permis) */
const nue = v => typeof v === 'string' && v[0] !== "'" && /^[\s\u200b\u2060]*[=+\-@]/.test(v) && !/^\s*[+-]\s*\d+([.,]\d+)?\s*$/.test(v);
const nues = (g, nom) => [].concat(...(g.feuilles[nom] ? g.feuilles[nom].d : [])).filter(nue);
const base = {quartiers: ['ARG'], motif: 'clinique', gravite: '1', fait_le: '2026-12-22T07:00', pots: {ARG: ['1', '2']}};

ok(['=1', ' =1', '@a'].every(nue) && !nue("'=1") && !nue('-5') && !nue('texte'), 'le contrôle du test reconnaît une case dangereuse');
bloc('prélèvements', () => PIEGES.forEach((x, i) => {
  const g = monde('2026-12-22T08:00:00'); g.liste([vache('9801')]);
  ok(() => g.ecrire(E, 'sante.prelevement_noter', {...base, id: x + i, animal: '9801', lait: x, traitement_lequel: x, ou_pot_1: x, pots: {ARG: [x, x]}}).ok, 'noté : ' + x);
  const id = () => g.appel(E, 'sante.prelevements', {}).liste[0];
  ok(() => id().traitement_lequel.trim() === x.trim(), 'relu tel quel : ' + x);
  ok(() => g.ecrire(K, 'sante.prelevement_suivre', {id: id().id, evenement: 'resultat', resultat: 'germe', famille: 'autre', germes: x, antibiogramme: x, conduite: x}).ok, 'suivi : ' + x);
  ok(() => id().conduite.trim() === x.trim(), 'conduite relue telle quelle : ' + x);
  ok(() => g.feuilles.Sante_prelevements.d.length === 2 && !nues(g, 'Sante_prelevements').length, 'aucune formule : ' + x);
}));
bloc('règles de groupe', () => PIEGES.forEach(x => {
  const g = monde('2026-12-21T07:00:00');
  g.liste([vache('9801', {pourquoi: ['Venue de Plessala']})], {genere_le: '2026-12-21T05:03:00'});
  const rep = {statut: 'compris', note_id: x, categorie: 'deja_vue', actions: [], texte_propre: x + ' Toutes les vaches de Plessala ne connaissent pas le robot : ne pas venir est normal.'};
  g.G.santeAttentionNote_({prenom: 'Kevin', role: 'kevin'}, {animal: '9801', texte: rep.texte_propre}, rep);
  ok(() => !!rep.regle_proposee && !nues(g, 'Sante_regles').length, 'règle proposée, aucune formule : ' + x);
  ok(() => g.ecrire(K, 'sante.regle_decider', {id: rep.regle_proposee.id, decision: 'valider'}).ok && g.feuilles.Sante_regles.d.length === 2 && !nues(g, 'Sante_regles').length, 'règle validée, aucune formule : ' + x);
}));
bloc('retour à J+3', () => PIEGES.forEach(x => {
  const g = monde('2026-12-25T08:00:00'); g.liste([vache('9802')]);
  g.executer(`santeOnglet_("Sante6_traces", ["Horodatage","Id diagnostic","Prénom","Animal","Catégorie","Mode","Statut","Arbres","Dernière case","Fin","Cartes"])
    .appendRow([new Date("2026-12-22T07:00:00"), "D2", "Elise", "'9802", "vache", "A", "fini", "", "", "", ""]);`);
  ok(() => g.ecrire(E, 'sante.retour_noter', {id: 'r_diagnostic_D2', reponse: 'autre', texte: x}).ok && g.feuilles.Sante_retours.d.length === 2 && !nues(g, 'Sante_retours').length, 'réponse gardée, aucune formule : ' + x);
}));
bloc('relance', () => {
  const g = monde('2026-12-22T14:05:00'), dossier = {getFilesByName: () => ({hasNext: () => false}), createFile: () => ({})};
  g.G.DriveApp.getFolderById = () => dossier; g.props.MAJ_DOSSIER = 'DOSSIER'; g.liste([vache('9801')]);
  ok(() => g.ecrire(K, 'sante.maj_demander', {}).ok && g.feuilles.Sante_maj.d.length === 2 && !nues(g, 'Sante_maj').length, 'demande notée, aucune formule');
});
fin('sante2_cases_texte_test');
