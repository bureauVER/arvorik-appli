/* Santé 2, C5 : prélèvements de lait (serveur). node tests/sante2_prelevements_gs_test.js */
'use strict';
const {ok, bloc, fin, J, monde, vache, K, X, E} = require('./sante2_commun');
const base = {id: 'P1', animal: '9801', quartiers: ['ARG', 'AVD'], motif: 'cellules_1m', gravite: 'sans_signe', fait_le: '2026-12-22T07:00', pots: {ARG: ['1', '2'], AVD: ['3', '4']}, cmt: {ARG: 3}, traitement_commence: false, ou_pot_1: 'frigo', ou_pot_2: 'frigo'};

bloc('saisie, suivi, rappels', () => {
  const g = monde('2026-12-22T08:00:00');
  g.liste([vache('9801', {criteres: ['Indication Cellules'], v6: {cellules: 2155}})]);
  ok(() => g.a('9801').bloc === 'a_prelever', 'avant : « à prélever »');
  let r; const noter = (d = base) => g.ecrire(E, 'sante.prelevement_noter', d);
  ok(() => { r = noter(); return r.ok && r.enregistre && r.ids.join() === 'P1-ARG,P1-AVD'; }, 'une ligne par quartier');
  ok(() => { const x = noter(); return x.ok && x.deja && g.feuilles.Sante_prelevements.d.length === 3; }, 'renvoi de la file hors réseau : pas de doublon');
  ok(() => { const x = noter(Object.assign({}, base, {id: 'P9', quartiers: []})); return !x.ok && /quartier/.test(x.erreur); }, 'quartier obligatoire');
  ok(() => { const x = noter(Object.assign({}, base, {id: 'P8', motif: 'autre'})); return !x.ok && /motif/.test(x.erreur); }, 'motif dans la liste');
  ok(() => g.a('9801').bloc === 'a_surveiller' && /prélevée le 22\/12, résultat attendu/.test(g.a('9801').ligne), 'prélevée : « à surveiller », « résultat attendu »');
  const lire = () => g.appel(E, 'sante.prelevements', {});
  ok(() => lire().liste.length === 2 && lire().rappels.length === 0 && lire().liste.find(x => x.quartier === 'ARG').cmt_arg === '3' && lire().liste[0].qui === 'Elise', 'lecture : les champs saisis');
  ok(() => g.pour().prelevements.liste.length === 2, 'aussi dans « sante.prelevements » de « jour »');
  g.heure('2026-12-23T08:00:00');
  const types = () => lire().rappels.map(x => x.quartier + ':' + x.type).sort().join();
  ok(() => types() === 'ARG:pot_1,ARG:pot_2,AVD:pot_1,AVD:pot_2', '25 h après : porter le pot 1, mettre le pot 2 au congélateur');
  ok(() => g.ecrire(E, 'sante.prelevement_suivre', {id: 'P1', evenement: 'envoye'}).prelevement.statut === 'envoye', '« envoyé » pour le prélèvement entier');
  ok(() => g.ecrire(E, 'sante.prelevement_suivre', {id: 'P1', evenement: 'congele'}).ok && types() === '', 'pot 2 congelé : plus de rappel');
  g.heure('2026-12-29T08:00:00');
  ok(() => types() === 'ARG:attente,AVD:attente', '7 jours sans résultat : « résultat pas arrivé »');
  ok(() => { const x = g.ecrire(E, 'sante.prelevement_suivre', {id: 'P1-ARG', evenement: 'resultat', resultat: 'germe', germes: 'Staph. doré', conduite: 'x'}); return !x.ok && /direction/.test(x.erreur); }, 'la conduite : direction seulement');
  ok(() => { const p = g.ecrire(E, 'sante.prelevement_suivre', {id: 'P1-ARG', evenement: 'resultat', resultat: 'germe', germes: 'Staph. doré'}).prelevement; return p.resultat === 'germe' && p.famille === '' && p.statut === 'resultat'; }, 'résultat : la famille n\'est jamais déduite du texte');
  ok(() => g.ecrire(X, 'sante.prelevement_suivre', {id: 'P1-ARG', evenement: 'resultat', famille: 'staph_dore', resultat: 'germe', conduite: 'Voir le vétérinaire'}).prelevement.decidee_par === 'Xavier', 'Xavier note la conduite');
  ok(() => g.ecrire(E, 'sante.prelevement_suivre', {id: 'P1-AVD', evenement: 'resultat', resultat: 'contamine'}).ok && types() === 'AVD:refaire', 'contaminé : refaire 2 pots');
  const an = q => J(g.G.santePrelevementAnimal_({numero: '9801', quartier_alerte: q}));
  ok(() => an('ARG').resultat_labo === 'germe' && an('ARG').resultat_labo_recu === true && an('ARG').prelevement_le === '2026-12-22T07:00', 'santePrelevementAnimal_ : germe, quartier connu');
  ok(() => an('AVD').resultat_labo === 'contamine', '… le quartier contaminé');
  ok(() => an(null).resultat_labo === 'germe', '… quartier inconnu : le germe passe devant');
  ok(() => J(g.G.santePrelevementAnimal_({numero: '9899'})).resultat_labo === 'aucun', 'aucun prélèvement : « aucun »');
  g.heure('2027-01-25T08:00:00');
  ok(() => an('ARG').resultat_labo === 'aucun', 'plus de 30 jours : ne compte plus');
  g.executer('santePrelevLire_ = function () { throw new Error("illisible"); };');
  ok(() => an('ARG').resultat_labo === null, 'onglet illisible : null (la question est posée)');
});

bloc('pas de résultat, résultat en attente, droits', () => {
  const g = monde('2026-12-22T08:00:00');
  g.ecrire(E, 'sante.prelevement_noter', Object.assign({}, base, {id: 'P2', quartiers: ['ARD']}));
  const an = () => J(g.G.santePrelevementAnimal_({numero: '9801'}));
  ok(() => an().resultat_labo === 'attente' && an().resultat_labo_recu === false, 'en attente');
  g.ecrire(E, 'sante.prelevement_suivre', {id: 'P2-ARD', evenement: 'resultat', resultat: 'pas_de_pousse'});
  ok(() => an().resultat_labo === 'pas_de_pousse', 'pas de pousse');
  g.executer('var D = {Elise: {sante: false}}; droitsApi_ = function () { return D; };');
  ok(() => !g.appel(E, 'sante.prelevements', {}).ok, 'sans le droit Santé : refus');
});
fin('sante2_prelevements_gs_test');
