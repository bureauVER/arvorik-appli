/* C3 (25/12) : chaque branche affiche sa source ou « source non trouvée ». Fichier de compléments à part du paquet :
   lecture, action serveur sante.v6_complements. Données INVENTÉES ici ; vraies si ARVORIK_V6_DIR. */
'use strict';
const O = require('./sante6_outils_m');
const {S6, fs, path, R} = O, t = O.suite('sante6_sources_test'), ok = t.ok, J = x => JSON.stringify(x);
/* les 55 arbres prioritaires (mamelle, vêlage, fraîches, boiteries, urgences) */
const PRIORITAIRES = /^(A-0|A-0\.\d|A-[1234]\.\d+[a-z]?|A-5\.[125]|A-8\.1|A-9\.[12]|T-12|T-14|T-15|T-4[ab]|T-7\.[1-4]|T-8[abc])$/;

t.essai('lecture', () => {
  const C = {paquet: 'v1', ouvrages: {L: {titre: 'Livre inventé'}}, sources: {'X/01': {Oui: [{o: 'L', p: 12, x: 'extrait', main: 2, pa: 1}], '*': 'non_trouvee'}}};
  const c = {id: 'X/01', t: 'question', sorties: [{r: 'Oui'}, {r: 'Non'}]};
  const s = S6.sources.pour(C, {version: 'v1'}, c);
  ok(s.etat === 'ok' && s.reponses[0].etat === 'source' && s.reponses[0].liste[0].ouvrage === 'Livre inventé' && s.reponses[0].liste[0].page === '12' && s.reponses[0].liste[0].partiel && s.reponses[0].liste[0].seconde, 'réponse sourcée : ouvrage, page, en partie, seconde main');
  ok(s.reponses[1].etat === 'non_trouvee' && s.reponses[1].heritee, 'autre réponse : sources de la question → « non trouvée »');
  ok(S6.sources.pour(C, {version: 'v1'}, {id: 'X/02', t: 'action'}).reponses[0].etat === 'manquante', 'case sans entrée : « manquante » (affichée « source non trouvée »)');
  ok(S6.sources.pour(null, {version: 'v1'}, c).etat === 'pas_chargees', 'fichier absent : « pas encore chargées »');
  ok(S6.sources.pour(C, {version: 'v2'}, c).etat === 'autre_version', 'autre paquet : « autre version »');
});

t.essai('serveur', () => {
  const F = require('./faux_google');
  const g = F.creer();
  const fichiers = ['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs', 'apps-script/Sante6Complements.gs'];
  g.charger(fichiers.filter(f => fs.existsSync(path.join(R, f))));
  const reglage = (c, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + J(c) + ', ' + J(v) + ', "", "sante")');
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Matteo', role: 'salarie'}]);
  reglage('acces.semaine_test', 'non'); reglage('sante.v6.ouvert_pour', 'tous');
  g.props.API_CLES = J({M: {prenom: 'Matteo', role: 'salarie'}});
  const fichier = {format: 'arvorik-sante6-complements-1', version: 'c-1', paquet: 'v1', ouvrages: {}, sources: {}, differentiels: {tableaux: []}};
  const lire0 = g.G.DriveApp.getFileById;
  g.G.DriveApp.getFileById = id => id === 'COMPL' ? {getBlob: () => ({getDataAsString: () => J(fichier)}), getLastUpdated: () => new Date(1000)} : lire0(id);
  let r = g.appel('M', 'sante.v6_complements', {});
  ok(r.ok && r.absent === true, 'pas encore déposé : « absent », pas une erreur', J(r).slice(0, 200));
  g.props.SANTE6_COMPLEMENTS_FICHIER = 'COMPL';
  r = g.appel('M', 'sante.v6_complements', {});
  ok(r.ok && r.complements && r.complements.version === 'c-1', 'un salarié de l\'écran Santé reçoit le fichier', J(r).slice(0, 200));
  r = g.appel('M', 'sante.v6_complements', {version: 'c-1'});
  ok(r.ok && r.inchange === true && !r.complements, 'même version : « inchangé »', J(r).slice(0, 200));
  reglage('sante.v6.ouvert_pour', 'non');
  r = g.appel('M', 'sante.v6_complements', {});
  ok(!r.ok && !r.complements, 'santé v6 fermée pour la personne : refusé, comme le paquet');
});

/* décision de la direction : un extrait de source (visible des salariés) ne nomme jamais un médicament */
const controle = () => require('../outils/sante6_retouches').extraitsInterdits;
t.essai('extraits : contrôle', () => {
  const paquet = {produits: {'P-1': {code: 'inventix', nom: 'Inventix 20 mg/mL'}, 'P-2': {code: 'bol', nom: 'Bolus inventé (type Zorgo)'}, 'P-3': {code: 'pots', nom: 'Prélèvement de lait', famille: 'Prélèvement de mammite'}}};
  const essai = x => controle()(paquet, {sources: {'X/01': {Oui: [{o: 'L', p: 1, x}]}}}).length;
  ok(essai('donner INVENTIX au veau') === 1, 'nom de produit du paquet : refusé (sans tenir compte des majuscules)');
  ok(essai('un bolus au vêlage') === 1 && essai('voir Zorgo') === 1, 'bolus, nom entre parenthèses : refusés');
  ok(essai('résistants aux pénicillines') === 1 && essai('céphalosporines') === 1, 'famille d\'antibiotique : refusée');
  ok(essai('prélèvement pour culture') === 0 && essai('') === 0 && essai('rumination basse') === 0, 'texte sans médicament : accepté');
});

const P = O.entier(O.brut()), C = O.complements();
if (!P || !C) t.sauter('vrais arbres (ARVORIK_V6_DIR absent)');
else t.essai('vrais arbres', () => {
  const arbres = Object.keys(P.arbres).filter(a => PRIORITAIRES.test(a));
  ok(arbres.length === 55, arbres.length + ' arbres prioritaires');
  ok(C.paquet === P.version, 'compléments faits pour ce paquet');
  t.essai('extraits', () => { const x = controle()(P, C); ok(!x.length, 'aucun extrait ne nomme un produit du paquet ni une famille d\'antibiotique', x.map(e => e.ou + ' (' + e.mots.join(', ') + ')').join(' ; ')); });
  const mal = [], inconnus = [];
  let n = 0, sans = 0;
  arbres.forEach(a => Object.values(P.arbres[a].cases).forEach(c => S6.sources.pour(C, P, c).reponses.forEach(x => {
    n++;
    if (x.etat === 'manquante') mal.push(c.id + ' ' + x.r);
    if (x.etat === 'non_trouvee') sans++;
    x.liste.forEach(l => { if (!l.connu) inconnus.push(c.id + ' ' + l.code); });
  })));
  ok(!mal.length, n + ' branches : chacune a une source ou « source non trouvée » (' + sans + ' non trouvées)', mal.slice(0, 8).join(', '));
  ok(!inconnus.length, 'aucun ouvrage inconnu', inconnus.slice(0, 5).join(', '));
  ok(Object.keys(C.sources).every(id => M_case(id)), 'aucune source pour une case absente');
  ok(['A-1.2/01', 'A-1.2/02', 'A-1.2/03'].every(id => C.sources[id]['*'] === 'non_trouvee'), 'les cases réécrites ne gardent pas les sources de l\'ancien test');
  function M_case(id) { return !!S6.moteur._index(P).cases[id]; }
  ok(C.prelevement && C.prelevement.procedure.length > 100 && C.prelevement.champs, 'procédure de prélèvement et champs présents');
});
t.fin();
