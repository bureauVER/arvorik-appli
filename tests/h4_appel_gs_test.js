/* APPLI-18, tâche 25 : SanteAppel.gs sur les faux services Google. Vaches, personnes et produits INVENTÉS.
   Usage : node tests/h4_appel_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), F = require('./faux_google');
const S = require('../modules/sante_appel.js');
let ko = 0, n = 0;
const dire = (c, m) => { n++; if (!c) ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const g = F.creer().charger(['Api', 'Sante', 'SanteAttention', 'SanteAppel'].map(f => 'apps-script/' + f + '.gs').filter(f => fs.existsSync(path.join(F.RACINE, f)))), G = g.G;
const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001', E = 'ELISECLETEST000001', L = 'LEACLETEST00000001', N = 'NUTRICLETEST000001';
g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}, [E]: {prenom: 'Elise', role: 'salarie', actif: true},
  [L]: {prenom: 'Lea', role: 'salarie', actif: true}, [N]: {prenom: 'Nora', role: 'nutritionniste', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Elise', role: 'salarie'}, {prenom: 'Lea', role: 'salarie'}, {prenom: 'Nora', role: 'nutritionniste'}]);
const regler = (c, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(c) + ', ' + JSON.stringify(v) + ', "", "test")');
regler('acces.semaine_test', 'non');
const heure = h => g.executer('santeSignesMaintenant_ = function () { return new Date(' + JSON.stringify(h) + '); };');
heure('2027-01-05T07:10:00');
const pushes = [];
g.executer('var push_sante_'); G.push_sante_ = (p, titre, lien, urgent) => { pushes.push({p: Array.from(p), titre, lien, urgent}); return p.length; };
const ecrire = (c, a, d) => g.appel(c, a, Object.assign({_ecriture: true, _id: d._id || 'i' + Math.random().toString(36).slice(2)}, d));
const onglet = () => (g.feuilles.Sante_appels ? g.feuilles.Sante_appels.d.slice(1) : []);
const msgs = () => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []).map(r => ({de: r[2], a: r[3], texte: r[4], lien: r[5]}));
const lire = (c, d) => g.appel(c, 'sante.appels', d || {});
/* faux numéros (que des zéros), fabriqués ici pour qu'aucun numéro ne soit écrit dans le dépôt */
const num = (debut, sep) => [debut, '00', '00', '00', '00'].join(sep);
const dem = {id: 'apTEST1', animal: '9801', categorie: 'vache', raison: 'Mammite : premiers jets comme de l\'eau.', urgent: false, direct: false, carte: 'M-01A', diagnostic: 's1',
  fiche: 'Vache 9801. Rappeler au ' + num('06', ' ') + '. Déjà donné : Produit A le 05/01/2027.', _id: 'apTEST1'};

/* ---------- ouvrir ---------- */
let r = ecrire(E, 'sante.appel_ouvrir', Object.assign({}, dem));
dire(r.ok && r.enregistre && r.id === 'apTEST1' && r.prevenus.join() === 'Kevin,Xavier', 'Elise ouvre : Kevin et Xavier prévenus ' + JSON.stringify(r));
dire(onglet().length === 1 && msgs().length === 2 && msgs().every(m => m.lien === 'sante_appel?id=apTEST1' && m.de === 'Elise'), 'une ligne, deux messages avec le lien');
dire(pushes.length === 1 && pushes[0].titre === '9801 : Elise a besoin de toi' && !/Produit/.test(pushes[0].titre) && pushes[0].urgent === false, 'notification : le titre seul, sans produit');
r = ecrire(E, 'sante.appel_ouvrir', Object.assign({}, dem));
dire(r.ok && onglet().length === 1 && msgs().length === 2, 'le même envoi deux fois : une ligne, pas de 2e message');
delete g.cache.fait_apTEST1;
r = ecrire(E, 'sante.appel_ouvrir', Object.assign({}, dem));
dire(r.ok && r.id === 'apTEST1' && onglet().length === 1, 'renvoyé après 6 h de file : toujours une ligne');
heure('2027-01-05T09:00:00');
r = ecrire(L, 'sante.appel_ouvrir', Object.assign({}, dem, {id: 'apAUTRE', _id: 'apAUTRE'}));
dire(r.ok && r.id === 'apTEST1' && r.prevenus.length === 0 && msgs().length === 2, 'même vache, même raison, moins de 12 h : le même appel, pas de 2e message');
dire(lire(E).appels.length === 1, 'un seul appel ouvert');
r = ecrire(L, 'sante.appel_evenement', {appel: 'apAUTRE', evenement: 'pas_de_reponse', quand: Date.parse('2027-01-05T09:01:00')});
dire(r.ok && r.etat === 'sans_reponse', 'l\'identifiant du 2e téléphone mène au même appel ; pas de réponse → sans_reponse');
const avant = onglet().length;
ecrire(L, 'sante.appel_evenement', {appel: 'apAUTRE', evenement: 'pas_de_reponse', quand: Date.parse('2027-01-05T09:01:00')});
dire(onglet().length === avant, 'le même geste renvoyé : pas de 2e ligne');
r = ecrire(E, 'sante.appel_evenement', {appel: 'apTEST1', evenement: 'appele', texte: 'Kevin au ' + num('+33 6', ' '), quand: 1});
r = ecrire(E, 'sante.appel_evenement', {appel: 'apTEST1', evenement: 'clinique', quand: 2});
dire(r.etat === 'clinique', 'clinique appelée');

/* ---------- la réponse ---------- */
r = ecrire(N, 'sante.appel_evenement', {appel: 'apTEST1', evenement: 'reponse', reponse: 'traiter', quand: 3});
dire(!r.ok, 'nutritionniste : refusé');
heure('2027-01-05T09:20:00');
regler('sante.v6.direction', 'Xavier');
g.personnes; const nm = msgs().length;
r = ecrire(K, 'sante.appel_evenement', {appel: 'apTEST1', evenement: 'reponse', reponse: 'j_arrive', quand: 4});
dire(r.ok && r.etat === 'repondu' && msgs().length === nm + 1 && msgs()[nm].a === 'Elise' && /9801 : Kevin répond « J'arrive »/.test(msgs()[nm].texte), 'Kevin répond : message à Elise ' + JSON.stringify(msgs()[nm]));
dire(pushes[pushes.length - 1].p.join() === 'Elise' && pushes[pushes.length - 1].titre === '9801 : Kevin t\'a répondu', 'et notification à Elise');
dire(lire(E, {id: 'apTEST1'}).appels[0].reponse === 'j_arrive', 'la réponse est lue sur l\'appel');
r = ecrire(E, 'sante.appel_evenement', {appel: 'apTEST1', evenement: 'reponse', reponse: 'attendre', dit_par: 'Xavier', quand: 5});
dire(r.ok && onglet().slice(-1)[0][14] === 'dit par Xavier, noté par Elise' && msgs().length === nm + 1, 'réponse notée par celle qui a appelé : « dit par Xavier, noté par Elise »');
ecrire(E, 'sante.appel_ouvrir', {id: 'apTEST2', animal: '9802', categorie: 'vache', raison: 'Boite.', _id: 'apTEST2'});
ecrire(K, 'sante.appel_ouvrir', {id: 'apTEST3', animal: '9803', categorie: 'vache', raison: 'Tousse.', _id: 'apTEST3'});
dire(msgs().slice(-1)[0].a === 'Xavier' && pushes.slice(-1)[0].p.join() === 'Xavier', 'Kevin appelle : seul Xavier est prévenu, jamais soi-même');
r = ecrire(L, 'sante.appel_evenement', {appel: 'apTEST2', evenement: 'reponse', reponse: 'traiter', quand: 6});
dire(!r.ok, 'une salariée qui n\'a pas appelé ne répond pas à la place de Kevin');

/* ---------- l'avis ---------- */
const produits = [{nom: 'Produit A'}, {nom: 'Produit B'}];
const avis1 = S.lireAvis('continuer Produit A et Produit B', produits, '2027-01-05T09:30:00');
r = ecrire(E, 'sante.appel_avis', {appel: 'apTEST1', animal: '9802', avis: avis1});
dire(!r.ok && /9802/.test(r.erreur), 'un avis d\'une autre vache est refusé');
r = ecrire(E, 'sante.appel_avis', {appel: 'apTEST1', animal: '9801', avis: avis1});
dire(r.ok && r.manque.filter(m => /la dose/.test(m)).length === 2 && r.manque.filter(m => /lait/.test(m)).length === 2, 'avis incomplet : doses et délais manquants ' + r.manque.length);
dire(JSON.stringify(r.manque) === JSON.stringify(S.manque(avis1)), 'le serveur et le téléphone comptent pareil');
let a = lire(E, {id: 'apTEST1'}).appels[0];
dire(a.etat === 'avis' && lire(E).appels.some(x => x.id === 'apTEST1') && a.avis.lignes[0].dose === null && a.avis.lignes[0].delai_lait_j === null, 'incomplet → l\'appel reste ouvert, inconnu = null (jamais 0)');
let lait = g.executer('santeAppelsLait_()');
dire(lait.length === 1 && lait[0].animal === '9801' && /jusqu'à ce qu'on sache/.test(lait[0].texte), 'délai de lait inconnu : lait séparé');
r = ecrire(E, 'sante.appel_evenement', {appel: 'apTEST1', evenement: 'clos', quand: 7});
dire(!r.ok, 'un salarié ne ferme pas un appel dont l\'avis est incomplet');
const plein = {par: 'veterinaire', brut: 'Rappeler au ' + num('02', '.'), consigne: 'rappeler au ' + num('02', ' '), lignes: [
  {produit: 'Produit A', dose: 40, unite: 'mL', voie: 'muscle', jours: 3, prochaine: '2027-01-06', delai_lait_j: 6, delai_viande_j: 28},
  {produit: 'Produit B', dose: 20, unite: 'mL', voie: 'peau', jours: 1, prochaine: '', delai_lait_j: 0, delai_viande_j: 0}]};
r = ecrire(E, 'sante.appel_avis', {appel: 'apTEST1', animal: '9801', avis: plein});
a = lire(E, {id: 'apTEST1'}).appels[0];
dire(r.ok && r.manque.length === 0 && a.etat === 'clos' && !lire(E).appels.some(x => x.id === 'apTEST1'), 'avis complété → clos');
dire(a.avis.lignes[1].delai_lait_j === 0, '« pas de délai » reste 0');
lait = g.executer('santeAppelsLait_()');
dire(lait.length === 1 && /jusqu'au 13\/01/.test(lait[0].texte), 'lait : 3 jours dès le 05 puis 6 jours → 13/01 au moins : ' + (lait[0] || {}).texte);
dire(g.executer('santeAppelsDus_()').length === 0, 'aujourd\'hui : pas de piqûre due (la prochaine est demain)');
heure('2027-01-06T07:00:00');
let dus = g.executer('santeAppelsDus_()');
dire(dus.length === 1 && dus[0].produit === 'Produit A' && dus[0].animal === '9801', 'le lendemain : Produit A dû (dit par le vétérinaire)');
heure('2027-01-07T07:00:00'); dire(g.executer('santeAppelsDus_()').length === 1, '3e jour : dû');
heure('2027-01-08T07:00:00'); dire(g.executer('santeAppelsDus_()').length === 0, '4e jour : fini');
heure('2027-01-14T07:00:00'); dire(g.executer('santeAppelsLait_()').length === 0, 'après le délai : plus de lait à séparer');
heure('2027-01-05T10:00:00');
r = ecrire(E, 'sante.appel_evenement', {appel: 'apTEST1', evenement: 'horizon_saisi', quand: 8});
dire(r.ok && lire(E, {id: 'apTEST1'}).appels[0].horizon_saisi === true, '« saisi dans Horizon » noté');
r = ecrire(E, 'sante.appel_avis', {appel: 'apVEAU', animal: '99101', categorie: 'veau', avis: {lignes: [{produit: 'Produit A', dose: 2, unite: 'mL', voie: 'muscle', jours: 1, delai_viande_j: 3}]}});
dire(r.ok && r.manque.length === 0, 'avis sans appel avant, sur un veau : pas de délai de lait demandé, rien de perdu');
dire(ecrire(K, 'sante.appel_evenement', {appel: 'apTEST2', evenement: 'clos', quand: 9}).etat === 'clos', 'Kevin ferme un appel');
dire(!ecrire(E, 'sante.appel_evenement', {appel: 'apTEST3', evenement: 'autre', quand: 10}).ok, 'événement inconnu refusé');

/* ---------- droits et numéros ---------- */
dire(!lire(N).ok, 'nutritionniste : ne lit pas les appels');
const partout = JSON.stringify(Object.values(g.feuilles).map(f => f.d)) + JSON.stringify(g.journal()) + JSON.stringify(pushes);
dire(!/0[26](?:[ .]?00){4}|\+33 6 00/.test(partout) && /numéro retiré/.test(partout), 'aucun numéro de téléphone dans les lignes, les messages, le journal');
dire(/05\/01\/2027/.test(JSON.stringify(g.feuilles.Sante_appels.d)), 'les dates restent');
dire(onglet().every(x => String(x[4]).charAt(0) === "'"), 'numéro d\'animal avec l\'apostrophe devant');
console.log(`\n${n - ko} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
