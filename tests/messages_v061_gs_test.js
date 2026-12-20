/* v0.6.1 lot a – Messages côté base : une liste sans résumés automatiques.
   1. Plus de résumé du matin ni de récapitulatif du soir dans l'onglet Messages (le brouillon de mail reste).
   2. La liste ne garde que les messages écrits par une personne et les alertes urgentes ; le compteur compte ce qui reste.
   3. messagesEffacerResumes() efface les anciens résumés, RIEN d'autre, et dit combien (une 2e fois : 0).
   4. Stock sous le minimum : alerte urgente pour Xavier dans Messages.
   Usage : node tests/messages_v061_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Journee.gs', 'apps-script/Consignes.gs', 'apps-script/Equipe.gs']);
const brouillons = [];
g.G.GmailApp = {createDraft: (to, sujet, corps) => { brouillons.push({to, sujet, corps}); return {}; }};
g.G.ScriptApp = {getProjectTriggers: () => [], deleteTrigger: () => {}, newTrigger: () => ({})};
g.executer(`function mel_planningRoles_(iso) { return { roles: { refus: ["Kevin"], vaches: ["Xavier"] }, source: "planning (test)" }; }`);
g.props.API_CLES = JSON.stringify({KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}, XAVIERCLETEST00001: {prenom: 'Xavier', role: 'salarie', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Xavier', role: 'salarie', mail: 'xavier@ferme-test.invalid'}]);
const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001';
g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "journee.heures_travail", ${JSON.stringify(JSON.stringify({defaut: '00:00-24:00'}))}, "", "journee")`);
const lignes = () => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []);
const liste = cle => g.appel(cle, 'socle.messages', {});

/* 1. plus de résumés créés */
g.appel(K, 'socle.demarrer', {});
const av = lignes().length;
g.executer('journeeResumeMatin(true)');
g.executer('journeeSoir(true)');
ok(lignes().length === av && !lignes().some(l => /^(Résumé du|Pas fait le)/.test(l[4])), 'matin et soir : aucun message automatique créé');
ok(brouillons.length === 2, 'matin : les 2 brouillons de mail restent (' + brouillons.length + ')');

/* 2. filtre d'affichage */
g.appel(K, 'messages.envoyer', {a: 'Xavier', texte: 'Kevin écrit à Xavier', _ecriture: true, _id: 'p1'});
g.executer('messageApi_("Appli", "Xavier", "URGENT : vache qui se dégrade (test)", "sante", "sante")');
g.executer('messageApi_("Appli", "Xavier", "Résumé du 13/12 : 9 tâches reportées d\'hier", "equipe", "journee")');
g.executer('messageApi_("Appli santé", "Xavier", "soin préparé (test)", "sante", "sante")');
let lx = liste(X);
ok(lx.liste.length === 2 && lx.liste.some(m => m.de === 'Kevin') && lx.liste.some(m => /^URGENT/.test(m.texte)), 'liste de Xavier : le message d\'une personne et l\'alerte urgente seulement');
ok(lx.nonLus === 2, 'compteur = ce qui reste affiché (' + lx.nonLus + ')');
ok(lx.liste.every(m => m.de && m.quand), 'chaque message a son auteur et son heure');

/* 3. nettoyage des anciens résumés */
const t = new Date();
const vieux = [['o1', t, 'Appli', 'Xavier', 'Résumé du 13/12 · 9 tâches reportées d\'hier', 'equipe', '', 'journee', ''],
  ['o2', t, 'Appli', 'Kevin', 'Pas fait le 12/12 (reporté à demain, en orange) : Kevin : Refus', 'equipe', '', 'journee', ''],
  ['o3', t, 'Kevin', 'Xavier', 'Résumé du 13/12 écrit par Kevin lui-même', '', '', 'journee', '']];
vieux.forEach(l => g.feuilles.Messages.appendRow(l));
const nAvant = lignes().length;
const res = g.executer('messagesEffacerResumes()');
ok(res.effaces === 3 && lignes().length === nAvant - 3, 'nettoyage : 3 résumés effacés (2 anciens + 1 de ce test) (' + res.effaces + ')');
ok(lignes().some(l => l[0] === 'o3') && lignes().some(l => l[0] === 'p1') && lignes().some(l => /URGENT : vache/.test(l[4])), 'nettoyage : le message d\'une personne et les alertes restent');
ok(g.executer('messagesEffacerResumes()').effaces === 0, 'nettoyage relancé : 0 (sûr)');
ok(g.journal().some(l => /résumés effacés/.test(l[2] + l[3]) || /effacé/.test(String(l[4]))), 'nettoyage noté dans l\'historique');

/* 5. (fusion v0.6.1) un message envoyé par le GESTE d'une personne (contrôle « pire », produit signalé, soin préparé avec un geste
      réservé) part à son nom : il reste visible ; le même sans nom reste automatique (caché). Les deux alertes urgentes passent. */
const g2 = F.creer().charger(['apps-script/Api.gs', 'apps-script/Sante.gs']);
g2.props.API_CLES = JSON.stringify({XAVIERCLETEST00001: {prenom: 'Xavier', role: 'salarie', actif: true}});
g2.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Xavier', role: 'salarie', mail: 'xavier@ferme-test.invalid'}, {prenom: 'Lea', role: 'salarie', mail: 'lea@ferme-test.invalid'}]);
g2.executer('santeValideurs_ = function () { return ["Xavier"]; }');
g2.executer('santeMessageValideurs_("PIRE au contrôle J2 – 9001 : test. Vu par Lea. À toi de décider de la suite.", "sante?onglet=revoir", "Lea")');
g2.executer('santeMessageValideurs_("Soin pas trouvé dans l\'export (test)", "sante")');
g2.executer('messageApi_("Appli", "Xavier", "URGENT : vache qui se dégrade. Une vache vue avec une note s\'aggrave : 9002 (test)", "vaches_voir", "sante")');
g2.executer('messageApi_("Appli", "Xavier", "URGENT : FAUX-PRODUIT sous le stock minimum (stock 1 flacon, minimum 2)", "pharmacie?onglet=commande", "pharmacie")');
const l2 = g2.appel('XAVIERCLETEST00001', 'socle.messages', {}).liste;
ok(l2.some(m => m.de === 'Lea' && /^PIRE au contrôle/.test(m.texte)), 'contrôle « pire » : message au nom de la personne, visible');
ok(!l2.some(m => /Soin pas trouvé/.test(m.texte)), 'message automatique sans nom : caché');
ok(l2.some(m => /^URGENT : vache qui se dégrade/.test(m.texte)) && l2.some(m => /^URGENT : .* sous le stock minimum/.test(m.texte)), 'les deux alertes urgentes (vache qui se dégrade, stock sous le minimum) sont affichées');
ok(l2.length === 3, 'liste : 3 messages, rien d\'autre (' + l2.length + ')');

console.log(`\n${nOk} OK, ${nKo} échec(s)`); process.exit(nKo ? 1 : 0);
