/* v0.5 – Test Node du socle v0.5 côté base : apps-script/Api.gs + Journee.gs + Consignes.gs + Equipe.gs
   (services Google imités : tests/faux_google.js ; faux GmailApp qui ne fait QUE des brouillons ; planning imité).
   1. Semaine de test (acces.semaine_test, défaut « Kevin ; Xavier ») : les autres refusés (même le code mail), « non » rouvre.
   2. Responsables (equipe.responsables, défaut Xavier) ; Ma journée : postes du planning, tâches, équipe, compteur.
   3. Consignes : tout le monde en crée, photo, dans Ma journée de la personne, faite ; urgente = message.
   4. File « à valider » : saisie d'un salarié marquée _a_valider → Xavier valide / refuse (message, crochet du module).
   5. Soir : tâches pas faites reportées au lendemain (orange) + message à Xavier ; personnes hors semaine de test ignorées.
   6. Matin 7 h 30 : message + BROUILLON de mail pour Xavier et Kevin, jamais d'envoi ; rouge dans le message, orange en liste.
   7. Heures de travail : message automatique invisible hors des heures de la personne.
   Personnes et adresses inventées (.invalid). Usage : node tests/journee_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };

const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Journee.gs', 'apps-script/Consignes.gs', 'apps-script/Equipe.gs']);
const brouillons = [], declencheurs = [];
g.G.GmailApp = {createDraft: (to, sujet, corps) => { brouillons.push({to, sujet, corps}); return {getId: () => 'brouillon' + brouillons.length}; }};   // pas de sendEmail : un envoi planterait
g.G.ScriptApp = {getProjectTriggers: () => [], deleteTrigger: () => {},
  newTrigger: f => { const t = {f}; const b = {timeBased: () => b, atHour: h => { t.h = h; return b; }, nearMinute: m => { t.m = m; return b; }, everyDays: n => { t.j = n; return b; }, inTimezone: z => { t.tz = z; return b; }, create: () => { declencheurs.push(t); return t; }}; return b; }};
/* planning imité (Melangeuse.gs lit roles_planning.json) : mêmes rôles chaque jour */
g.executer(`
var PLANNING_TEST = { refus: ["Kevin"], melangeuse: ["Mattéo"], vaches: ["Xavier", "Elise"] };
function mel_planningRoles_(iso) { return { roles: JSON.parse(JSON.stringify(PLANNING_TEST)), source: "planning (test)" }; }
var VALIDES = [];
function mod_exemple_noter_(u, p) { return { id: "ex1", note: true }; }
function mod_exemple_valide_(u, ligne, decision, remarque) { VALIDES.push([ligne.ref, decision, remarque, u.prenom]); }
function mod_exemple_alertes_(u) { return [{ niveau: "rouge", texte: "Exemple : vache 9999 à appeler", lien: "exemple" }, { niveau: "orange", texte: "Exemple : silo bas" }]; }
`);
g.props.API_CLES = JSON.stringify({
  KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}, XAVIERCLETEST00001: {prenom: 'Xavier', role: 'salarie', actif: true},
  MATTEOCLETEST00001: {prenom: 'Matteo', role: 'chauffeur', actif: true}, ELISECLETEST000001: {prenom: 'Elise', role: 'salarie', actif: true}
});
g.personnes([
  {prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Xavier', role: 'salarie', mail: 'xavier@ferme-test.invalid'},
  {prenom: 'Matteo', role: 'chauffeur', mail: 'matteo@ferme-test.invalid'}, {prenom: 'Elise', role: 'salarie', mail: ''}
]);
const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001', M = 'MATTEOCLETEST00001', E = 'ELISECLETEST000001';
const reglage = (cle, v) => g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ${JSON.stringify(cle)}, ${JSON.stringify(v)}, "", "${cle.split('.')[0]}")`);
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const auj = iso(new Date()), dem = iso(new Date(Date.now() + 864e5));
const nbMails = () => g.boite.length;
reglage('journee.heures_travail', JSON.stringify({defaut: '00:00-24:00'}));   // messages toujours visibles (le test 7 vérifie les heures)

/* ---------- 1. semaine de test ---------- */
let r = g.appel(M, 'socle.demarrer', {});
ok(!r.ok && r.semaineTest && /Semaine de test/.test(r.erreur) && /Kevin et Xavier/.test(r.erreur) && !r.reconnecter, 'semaine de test (défaut) : Matteo refusé, message clair, téléphone gardé (pas de reconnexion)');
ok(g.journal().some(l => l[1] === 'Matteo' && /REFUSÉ : Semaine de test/.test(l[3])), 'semaine de test : le refus est dans l\'historique');
r = g.appel(X, 'socle.demarrer', {});
ok(r.ok && r.utilisateur.responsable === true, 'Xavier passe (semaine de test) et il est responsable (equipe.responsables par défaut)');
r = g.appel(K, 'socle.demarrer', {});
ok(r.ok && r.utilisateur.responsable === true, 'Kevin passe toujours');
const m0 = nbMails();
r = g.appel('', 'auth.demander', {mail: 'matteo@ferme-test.invalid', appareil: 'Test'});
ok(!r.ok && /Semaine de test/.test(r.erreur) && nbMails() === m0, 'semaine de test : pas de code mail envoyé à Matteo');
r = g.appel('', 'auth.demander', {mail: 'xavier@ferme-test.invalid', appareil: 'Test'});
ok(r.ok && nbMails() === m0 + 1, 'semaine de test : Xavier reçoit son code');
reglage('acces.semaine_test', 'non');
r = g.appel(M, 'socle.demarrer', {});
ok(r.ok && r.utilisateur.responsable === false, 'acces.semaine_test = non : Matteo rouvre l\'appli (pas responsable)');

/* ---------- 2. Ma journée ---------- */
r = g.appel(M, 'journee.jour', {});
const ids = t => t.taches.map(x => x.id);
ok(r.ok && r.postes.map(p => p.id).join() === 'melangeuse' && ids(r).includes('melangeuse') && !ids(r).includes('refus'), `Matteo (« Mattéo » dans le planning) : poste Mélangeuse, pas les refus (${ids(r).join(', ')})`);
ok(ids(r).includes('bottes') && ids(r).includes('veaux_matin') && r.taches.find(t => t.id === 'veaux_matin').owner === 'équipe', 'tâches récurrentes et poste « veaux » sans titulaire → tâches de l\'équipe');
ok(r.total === r.taches.length && r.faits === 0 && r.planning.lu, `compteur faits / total : ${r.faits} / ${r.total}`);
ok(r.taches.every(t => t.etat === 'a_faire'), 'tout est « à faire » (jaune) le matin');
const rk = g.appel(K, 'journee.jour', {}), rx = g.appel(X, 'journee.jour', {});
ok(ids(rk).includes('refus') && !ids(rk).includes('melangeuse') && ids(rx).includes('vaches_revoir'), 'Kevin : refus ; Xavier : vaches à revoir');
ok(rk.alertes.some(a => a.niveau === 'rouge' && /9999/.test(a.texte)) && rk.alertes[0].niveau === 'rouge', 'alertes des modules (mod_<module>_alertes_) dans Ma journée, rouges en premier');
r = g.appel(M, 'journee.fait', {tache: 'melangeuse', _ecriture: true, _id: 'f1'});
ok(r.ok && r.taches.find(t => t.id === 'melangeuse').etat === 'fait' && r.faits === 1, 'Matteo coche « Chargements » : fait (vert), compteur 1 / ' + r.total);
r = g.appel(M, 'journee.fait', {tache: 'refus', _ecriture: true, _id: 'f2'});
ok(!r.ok && /pas \(ou plus\) dans ta journée/.test(r.erreur), 'on ne coche pas la tâche d\'un autre poste');
r = g.appel(E, 'journee.fait', {tache: 'bottes', _ecriture: true, _id: 'f3'});
const rm = g.appel(M, 'journee.jour', {});
ok(rm.taches.find(t => t.id === 'bottes').fait.par === 'Elise', 'tâche d\'équipe faite par Elise : faite pour tout le monde');
r = g.appel(E, 'journee.fait', {tache: 'bottes', fait: false, _ecriture: true, _id: 'f4'});
ok(r.ok && !r.taches.find(t => t.id === 'bottes').fait, 'décocher : la tâche redevient à faire');
r = g.appel(X, 'journee.heures', {debut: '06:00', fin: '19:30', _ecriture: true, _id: 'h1'});
ok(r.ok && r.heures === '06:00-19:30' && JSON.parse(g.executer('reglageApi_("journee.heures_travail", "")')).Xavier === '06:00-19:30', 'Xavier règle ses heures de travail (réglage par personne)');
r = g.appel(M, 'journee.heures', {prenom: 'Xavier', debut: '01:00', fin: '02:00', _ecriture: true, _id: 'h2'});
ok(!r.ok, 'Matteo ne change pas les heures de Xavier');
g.appel(X, 'journee.heures', {debut: '00:00', fin: '24:00', _ecriture: true, _id: 'h2b'});   // la suite du test : Xavier toujours joignable

/* ---------- 3. consignes ---------- */
const photo = {base64: Buffer.from('photo de test').toString('base64'), type: 'image/jpeg'};
r = g.appel(K, 'consignes.creer', {pour: 'Mattéo', jour: auj, texte: 'La barrière case 3 est cassée', photo, _ecriture: true, _id: 'c1'});
ok(r.ok && r.consigne.pour === 'Matteo' && r.consigne.photo, 'Kevin crée une consigne avec photo pour Mattéo (= Matteo)');
const idC = r.consigne.id;
r = g.appel(E, 'consignes.creer', {pour: 'Xavier', jour: dem, texte: 'Penser au colostrum de la 2e', dicte: true, _ecriture: true, _id: 'c2'});
ok(r.ok, 'Elise (salariée) crée une consigne dictée pour Xavier, demain : tout le monde peut');
r = g.appel(E, 'consignes.creer', {pour: 'Personne', texte: 'x y', _ecriture: true, _id: 'c3'});
ok(!r.ok && /Personne inconnue : Personne/.test(r.erreur), 'consigne : personne inconnue refusée (phrase courte)');
/* demandes de l'assistant : {a, texte, jour, source}, « chauffeur » = chauffeur du jour, « salarie » = salariés et chauffeurs */
reglage('messages.chauffeur_du_jour', 'Matteo');
r = g.appel(X, 'consignes.creer', {a: 'chauffeur', texte: 'Charge le prémix en premier', jour: auj, source: 'assistant', _ecriture: true, _id: 'c6'});
ok(r.ok && r.consigne.pour === 'Matteo' && g.feuilles.Consignes.d.slice(-1)[0][11] === 'par assistant', 'consignes.creer {a: "chauffeur", source: "assistant"} → le chauffeur du jour (Matteo), source notée');
r = g.appel(X, 'consignes.creer', {a: 'chauffeur', texte: 'Charge le prémix en premier', jour: auj, source: 'assistant', _ecriture: true, _id: 'c6'});
ok(r.ok && r.doublon && g.feuilles.Consignes.d.filter(l => l[5] === 'Charge le prémix en premier').length === 1, 'consigne renvoyée par la file hors réseau (même _id) : pas de doublon');
r = g.appel(K, 'consignes.creer', {a: 'salarie', texte: 'Fermer le portail du bas', jour: auj, _ecriture: true, _id: 'c7'});
const voitSal = q => g.appel(q, 'journee.jour', {}).taches.some(t => t.titre === 'Fermer le portail du bas');
ok(r.ok && voitSal(M) && voitSal(E) && !voitSal(K), 'consigne « salarie » : dans la journée des salariés et chauffeurs, pas de Kevin');
const tj = g.executer('journee_tachesPour_({prenom: "Matteo", role: "chauffeur"}, "' + auj + '")');
ok(Array.isArray(tj) && tj.some(t => t.texte === 'Chargements de la mélangeuse' && t.prenom === 'Matteo' && 'fait' in t && 'reportee' in t), 'journee_tachesPour_(u, jour) pour Assistant.gs : [{prenom, texte, fait, reportee}]');
r = g.appel(M, 'journee.jour', {});
const tc = r.taches.find(t => t.id === 'c:' + idC);
ok(tc && tc.photo && tc.de === 'Kevin' && tc.origine === 'consigne', 'la consigne apparaît dans Ma journée de Matteo (photo, de Kevin)');
ok(!g.appel(X, 'journee.jour', {}).taches.some(t => /colostrum/.test(t.titre)), 'la consigne de demain n\'est pas dans la journée d\'aujourd\'hui');
r = g.appel(M, 'consignes.photo', {id: idC});
ok(r.ok && /^data:image\/jpeg;base64,/.test(r.url), 'consignes.photo : aperçu de la photo pour Matteo');
r = g.appel(E, 'consignes.photo', {id: idC});
ok(!r.ok, 'consignes.photo : refusée à une autre salariée');
r = g.appel(M, 'journee.fait', {tache: 'c:' + idC, _ecriture: true, _id: 'c4'});
ok(r.ok && r.taches.find(t => t.id === 'c:' + idC).etat === 'fait', 'Matteo coche la consigne dans Ma journée : faite');
r = g.appel(K, 'consignes.liste', {});
ok(r.ok && r.parMoi.some(x => x.id === idC && x.fait && x.faitPar === 'Matteo') && r.toutes.length >= 2, 'Kevin voit sa consigne faite par Matteo (et toutes les consignes)');
const nMsgE = g.appel(E, 'socle.messages', {}).liste.length;
r = g.appel(K, 'consignes.creer', {pour: 'Elise', jour: auj, texte: 'Appelle-moi tout de suite', urgent: true, _ecriture: true, _id: 'c5'});
const msgE = g.appel(E, 'socle.messages', {}).liste;
ok(r.ok && msgE.length === nMsgE + 1 && /URGENT/.test(msgE[0].texte), 'consigne urgente = alerte rouge = message à Elise');
ok(g.appel(E, 'journee.jour', {}).taches.find(t => t.urgent).etat === 'urgent', 'consigne urgente : rouge (urgent) dans Ma journée d\'Elise');

/* ---------- 4. file « à valider » ---------- */
r = g.appel(M, 'exemple.noter', {machine: '6R1', _a_valider: 'Plein 180 L sur le 6R1', _ecriture: true, _id: 'v1'});
ok(r.ok && /^v[a-f0-9]{12}$/.test(r.aValider || ''), 'saisie de Matteo marquée _a_valider : dans la file « À valider »');
r = g.appel(X, 'exemple.noter', {_a_valider: 'saisie de Xavier', _ecriture: true, _id: 'v2'});
ok(r.ok && !r.aValider, 'saisie du responsable lui-même : pas à valider');
r = g.appel(M, 'equipe.a_valider', {});
ok(!r.ok, 'Matteo n\'a pas accès à la liste à valider');
r = g.appel(X, 'equipe.a_valider', {});
ok(r.ok && r.liste.length === 1 && r.liste[0].prenom === 'Matteo' && r.liste[0].resume === 'Plein 180 L sur le 6R1', 'Xavier voit la saisie de Matteo à valider');
ok(g.appel(X, 'journee.jour', {}).aValider === 1 && g.appel(X, 'journee.jour', {}).alertes.some(a => /à valider/.test(a.texte)), 'Ma journée de Xavier : « 1 saisie à valider »');
const idV = r.liste[0].id;
r = g.appel(X, 'equipe.valider', {id: idV, decision: 'refuse', _ecriture: true, _id: 'v3'});
ok(!r.ok && /Dis pourquoi/.test(r.erreur), 'refus sans remarque : demandé');
const nMsgM = g.appel(M, 'socle.messages', {}).liste.length;
r = g.appel(X, 'equipe.valider', {id: idV, decision: 'refuse', remarque: 'compteur pas lisible, refais la photo', _ecriture: true, _id: 'v4'});
ok(r.ok && r.statut === 'refusé', 'Xavier refuse avec quelques mots');
const mm = g.appel(M, 'socle.messages', {}).liste;
ok(mm.length === nMsgM + 1 && /n'est pas validée : compteur pas lisible/.test(mm[0].texte), 'Matteo reçoit le message du refus');
ok(JSON.stringify(g.executer('VALIDES')) === JSON.stringify([['ex1', 'refuse', 'compteur pas lisible, refais la photo', 'Xavier']]), 'le module est prévenu (mod_exemple_valide_)');
r = g.appel(X, 'equipe.valider', {id: idV, decision: 'valide', _ecriture: true, _id: 'v5'});
ok(!r.ok && /Déjà décidé/.test(r.erreur), 'une saisie n\'est décidée qu\'une fois');

/* ---------- équipe ---------- */
r = g.appel(X, 'equipe.jour', {});
const pm = r.ok && r.personnes.find(p => p.prenom === 'Matteo');
ok(r.ok && pm && pm.postes[0].id === 'melangeuse' && pm.faits === 2 && pm.total === 4, `Équipe : Matteo, poste Mélangeuse, ${pm && pm.faits} / ${pm && pm.total} (sa tâche, sa consigne faites ; 2 consignes à faire)`);
ok(r.planning.roles.some(x => x.id === 'refus' && x.qui[0] === 'Kevin') && r.equipe.some(t => t.id === 'bottes'), 'Équipe : qui fait quoi (planning) et tâches de l\'équipe');
ok(!g.appel(M, 'equipe.jour', {}).ok, 'Équipe : refusé à Matteo');

/* ---------- 5. soir ---------- */
reglage('acces.semaine_test', 'Kevin ; Xavier');
const nMsgX = g.appel(X, 'socle.messages', {}).liste.length;
let soir = g.executer('journeeSoir()');
ok(/Pas fait le/.test(soir) && /Refus de tous les lots/.test(soir) && /Bottes coupées/.test(soir), 'soir : refus (Kevin) et bottes (équipe) pas faits → signalés');
ok(!/Chargements/.test(soir) && !/Elise/.test(soir), 'soir : Matteo et Elise hors semaine de test → pas signalés');
const msgX = g.appel(X, 'socle.messages', {}).liste;
ok(msgX.length === nMsgX && !g.feuilles.Messages.d.some(l => /^Pas fait le/.test(l[4])), 'soir : plus de message récapitulatif (v0.6.1) ; les tâches restent reportées en orange');
const reportees = g.feuilles['Ma journée'].d.filter(l => l[5] === 'reportee');
ok(reportees.length >= 2 && reportees.every(l => l[1] === dem) && !reportees.some(l => l[3] === 'melangeuse'), `soir : ${reportees.length} tâche(s) reportée(s) au ${dem}`);
ok(g.executer('journeeSoir()') === 'déjà fait aujourd\'hui', 'soir : une seule fois par jour');
const demainK = g.executer(`jr_tachesPour_(jr_contexte_("${dem}"), "Kevin")`);
const refusDemain = demainK.taches.find(t => t.id === 'refus');
ok(refusDemain && refusDemain.etat === 'retard' && refusDemain.reporteeDe === auj && demainK.taches.filter(t => t.id === 'refus').length === 1, 'lendemain : « Refus » une seule fois, en orange « reportée d\'hier »');
reglage('acces.semaine_test', 'non');

/* ---------- 6. résumé du matin ---------- */
g.executer('alerteApi_({niveau: "orange", pour: "responsables", texte: "Stock de minéral bas (test)", module: "stocks", id: "t_orange"})');
const nMsgX2 = g.appel(X, 'socle.messages', {}).liste.length;
g.executer('alerteApi_({niveau: "rouge", pour: "responsables", texte: "Vache couchée (test)", module: "sante", id: "t_rouge"})');
ok(g.appel(X, 'socle.messages', {}).liste.length === nMsgX2 + 1, 'alerte rouge = message ; alerte orange = pas de message');
g.executer('alerteApi_({niveau: "rouge", pour: "responsables", texte: "Vache couchée (test)", module: "sante", id: "t_rouge"})');
ok(g.appel(X, 'socle.messages', {}).liste.length === nMsgX2 + 1, 'alerte : même id encore ouverte → pas de doublon');
const m1 = nbMails();
const res = g.executer('journeeResumeMatin(true)');
ok(res.pour.join() === 'Xavier,Kevin' && res.messages === 0 && res.brouillons === 2 && nbMails() === m1, 'résumé du matin : Xavier et Kevin, AUCUN message dans l\'appli (v0.6.1), 2 BROUILLONS, aucun mail envoyé');
const bx = brouillons.find(b => b.to === 'xavier@ferme-test.invalid');
ok(bx && /QUI FAIT QUOI/.test(bx.corps) && /Mélangeuse : Matteo/.test(bx.corps) && /Vache couchée/.test(bx.corps) && /Stock de minéral bas/.test(bx.corps) && /brouillon/.test(bx.corps), 'brouillon : qui fait quoi, alertes rouges et liste orange');
ok(!g.appel(X, 'socle.messages', {}).liste.some(m => /Résumé du/.test(m.texte)), 'plus de message « Résumé du … » dans l\'appli (le brouillon de mail reste)');
ok(!JSON.stringify(brouillons).includes('€'), 'résumé : aucun prix');
ok(g.executer('journeeResumeMatin()') === 'déjà fait aujourd\'hui', 'résumé : une seule fois par jour (déclencheur)');
r = g.appel(X, 'journee.alerte_vue', {id: 't_rouge', _ecriture: true, _id: 'a1'});
ok(r.ok && !g.appel(X, 'journee.jour', {}).alertes.some(a => a.id === 't_rouge'), 'alerte vue : elle quitte la liste');
const txt = g.executer('journeeInstallerDeclencheurs()');
ok(declencheurs.length === 2 && declencheurs[0].f === 'journeeResumeMatin' && declencheurs[0].h === 7 && declencheurs[0].m === 30 && declencheurs[1].f === 'journeeSoir' && /07:30/.test(txt), 'déclencheurs : résumé 7 h 30, soir 20 h 30 (' + txt + ')');

/* ---------- 7. heures de travail ---------- */
const d = new Date(), mn = d.getHours() * 60 + d.getMinutes(), hh = x => String(Math.floor((x % 1440) / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
const deb = (mn + 120) % 1440, fin = (deb + 60) % 1440;
g.appel(X, 'journee.heures', {debut: hh(deb), fin: hh(fin), _ecriture: true, _id: 'h3'});
const nVis = g.appel(X, 'socle.messages', {}).liste.length;
const env = g.executer('messageApi_("Appli", "Xavier", "message automatique de nuit (test)", "", "journee", {heures: true})');
ok(env.visibleDes && new Date(env.visibleDes) > new Date() && new Date(env.visibleDes).getHours() * 60 + new Date(env.visibleDes).getMinutes() === deb, `hors des heures de Xavier : message visible seulement à ${hh(deb)}`);
ok(g.appel(X, 'socle.messages', {}).liste.length === nVis, 'hors des heures : Xavier ne le voit pas (pas de notification)');
g.executer('messageApi_("Appli", "Xavier", "URGENT : message sans réglage d\'heures (test)", "", "journee")');
ok(g.appel(X, 'socle.messages', {}).liste.length === nVis + 1, 'alerte urgente de l\'appli : toujours visible');
g.executer('messageApi_("Appli", "Xavier", "information banale de l\'appli (test)", "", "journee")');
ok(g.appel(X, 'socle.messages', {}).liste.length === nVis + 1, 'message automatique non urgent de l\'appli : caché (v0.6.1)');
ok(g.feuilles.Messages.d[0][8] === 'Visible dès', 'onglet Messages : colonne « Visible dès »');
r = g.appel(K, 'messages.envoyer', {a: 'Xavier', texte: 'alerte stock (module, test)', module: 'stocks', heures: true, _ecriture: true, _id: 'mh1'});
ok(r.ok && r.visibleDes && g.appel(X, 'socle.messages', {}).liste.length === nVis + 1, 'message d\'un module (heures: true) : attend les heures de travail de Xavier');
r = g.appel(K, 'messages.envoyer', {a: 'Xavier', texte: 'message écrit par Kevin (test)', _ecriture: true, _id: 'mh2'});
ok(r.ok && !r.visibleDes && g.appel(X, 'socle.messages', {}).liste.length === nVis + 2, 'message écrit dans l\'écran Messages : tout de suite');

/* ---------- 8. demandes des modules (fusion v0.5) ---------- */
g.appel(X, 'journee.heures', {debut: '00:00', fin: '24:00', _ecriture: true, _id: 'h9'});
g.executer(`function mod_sante_roles_() { return ["salarie", "kevin"]; }
function mod_sante_alertes_(u, p) { return { alertes: [{ id: "S1", niveau: "orange", titre: "Vache 9998 à revoir", sous: "contrôle J3", lien: "sante?onglet=revoir&soin=S1", messageEnvoye: true }] }; }`);
const ax = g.appel(X, 'journee.jour', {}).alertes.find(a => a.module === 'sante');
ok(ax && ax.texte === 'Vache 9998 à revoir' && ax.sous === 'contrôle J3' && ax.niveau === 'orange' && ax.lien === 'sante?onglet=revoir&soin=S1', 'alertes {alertes: [{titre, sous, lien}]} (santé, pharmacie) reprises dans Ma journée');
const nx0 = g.appel(X, 'socle.messages', {}).liste.length, nk0 = g.appel(K, 'socle.messages', {}).liste.length;
r = g.appel(E, 'socle.alerte', {id: 'exemple:V1', niveau: 'rouge', texte: 'Veau 12 couché (test)', lien: 'exemple', module: 'exemple', _ecriture: true, _id: 'sa1'});
ok(r.ok && g.appel(X, 'socle.messages', {}).liste.length === nx0 + 1 && g.appel(K, 'socle.messages', {}).liste.length === nk0 + 1, 'socle.alerte (rouge d\'un module du téléphone) : message à Xavier et à Kevin');
r = g.appel(M, 'socle.alerte', {id: 'exemple:V1', niveau: 'rouge', texte: 'Veau 12 couché (test)', lien: 'exemple', module: 'exemple', _ecriture: true, _id: 'sa2'});
ok(r.ok && r.doublon && g.appel(X, 'socle.messages', {}).liste.length === nx0 + 1, 'socle.alerte : la même alerte vue d\'un autre téléphone → pas de 2e message');
ok(!g.appel(X, 'journee.jour', {}).alertes.some(a => /Veau 12/.test(a.texte)), 'alerte du téléphone : pas en double dans Ma journée (le module la montre)');
g.executer('journeeResumeMatin(true)');
ok(/Veau 12 couché/.test(brouillons.slice(-1)[0].corps), 'alerte rouge du téléphone reprise dans le résumé du matin');
const long = JSON.stringify({jours: Array.from({length: 120}, (_, i) => ({j: i, litres: 3 + (i % 4) * 0.5, lait: 'PLE + additifs'}))});
r = g.appel(K, 'socle.reglage_ecrire', {cle: 'veaux.plan_lacte', valeur: long, _ecriture: true, _id: 'rg1'});
ok(r.ok && long.length > 1000 && g.executer('reglageApi_("veaux.plan_lacte", "")') === long, `réglage JSON long (${long.length} caractères) : gardé entier`);
r = g.appel(K, 'socle.reglage_ecrire', {cle: 'veaux.plan_lacte', valeur: '{"jours": [', _ecriture: true, _id: 'rg2'});
ok(!r.ok && /JSON pas valable/.test(r.erreur) && g.executer('reglageApi_("veaux.plan_lacte", "")') === long, 'réglage JSON cassé : refusé, l\'ancien reste');
/* rôle « responsable » (si Kevin le choisit dans Personnes) */
g.executer(`ecrirePersonneFeuilleApi_("Elise", { role: "responsable" })`);
r = g.appel(E, 'socle.demarrer', {});
ok(r.ok && r.utilisateur.role === 'responsable' && r.utilisateur.responsable === true, 'rôle « responsable » transmis (utilisateur.role) et responsable');
ok(g.appel(E, 'equipe.jour', {}).ok && g.appel(E, 'journee.jour', {}).ok, 'responsable : Équipe et Ma journée');
r = g.appel(E, 'sante.alertes', {});
ok(r.ok, 'responsable : voit les écrans des salariés (module santé, rôles salarie + kevin)');
ok(g.appel(K, 'consignes.creer', {a: 'salarie', texte: 'Pour les salariés (test responsable)', _ecriture: true, _id: 'c9'}).ok && g.appel(E, 'journee.jour', {}).taches.some(t => /test responsable/.test(t.titre)), 'responsable : reçoit les consignes « salariés »');

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
