/* v0.5.1 – Test Node du module « Rapports » côté base : apps-script/Rapports.gs (+ Api.gs, Journee.gs), services Google imités.
   1. Pas de dossier « Rapports Claude » : liste vide, pas d'erreur. Droits : Kevin seul par défaut ; Kevin coche Xavier.
   2. Lecture des comptes rendus JSON : tri, 30 jours, fichier illisible signalé, autres fichiers ignorés, montants retirés.
   3. Alertes une seule fois (onglet Alertes → Ma journée), échec sans alerte écrite = orange, rouge = message à Kevin,
      compte rendu mis à jour = nouvelle alerte, vieux compte rendu découvert après coup = liste seulement.
   4. Relevé (rapportsVeille) : nouvel export « Traitements saisis » → relecture santé tout de suite, pas deux fois pour le même ;
      au plus tard à 7 h ; nouveaux exports du dossier 08 → données Repro préparées ; erreur Repro notée sans boucle.
   5. Déclencheur : remplace celui de 7 h de la santé, garde le rapport mensuel. rapports.veille : Kevin seul.
   Données INVENTÉES (vaches 99xx, personnes et adresses .invalid). Usage : node tests/rapports_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };

const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Journee.gs', 'apps-script/Rapports.gs']);
const G = g.G;
g.executer('function mel_planningRoles_(iso) { return { roles: {}, source: "planning (test)" }; }');
g.props.API_CLES = JSON.stringify({
  KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}, XAVIERCLETEST00001: {prenom: 'Xavier', role: 'salarie', actif: true}
});
g.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Xavier', role: 'salarie', mail: 'xavier@ferme-test.invalid'}]);
const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001';
g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "journee.heures_travail", ${JSON.stringify(JSON.stringify({defaut: '00:00-24:00'}))}, "", "journee")`);
const p2 = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const J = k => iso(new Date(Date.now() + k * 864e5));
const alertes = () => (g.feuilles['Alertes'] ? g.feuilles['Alertes'].d.slice(1) : []);
const messages = () => (g.feuilles['Messages'] ? g.feuilles['Messages'].d.slice(1) : []);

/* faux dossier Drive « Rapports Claude » */
let fichiers = [], dossierExiste = false, nId = 0;
const fichier = (nom, contenu, maj = new Date()) => {
  const f = {id: 'rapFICHIER' + (++nId) + '_test-x', nom, texte: typeof contenu === 'string' ? contenu : JSON.stringify(contenu), maj};
  f.getId = () => f.id; f.getName = () => f.nom; f.getLastUpdated = () => f.maj; f.getMimeType = () => 'application/json';
  f.getBlob = () => ({getDataAsString: () => f.texte});
  fichiers.push(f); return f;
};
const dossier = {getName: () => 'Rapports Claude', getId: () => 'D_RAP', getFiles: () => { const l = fichiers.slice(); return {hasNext: () => l.length > 0, next: () => l.shift()}; }};
const avant = G.DriveApp.getFoldersByName;
G.DriveApp.getFoldersByName = nom => nom === 'Rapports Claude' ? (() => { let u = dossierExiste; return {hasNext: () => u, next: () => { u = false; return dossier; }}; })() : avant(nom);

/* ---------- 1. sans dossier, droits ---------- */
let r = g.appel(K, 'rapports.liste', {});
ok(r.ok && r.dossier === false && r.rapports.length === 0, 'pas de dossier : liste vide, pas d\'erreur');
r = g.appel(X, 'rapports.liste', {});
ok(!r.ok && /accès/.test(r.erreur), 'Xavier (salarié) : pas d\'accès par défaut');

/* ---------- 2. lecture ---------- */
dossierExiste = true;
const h = new Date(); h.setHours(6, 52, 0, 0);
const relance = fichier(J(0) + '_0652_exports_relance_6h.json', {
  format: 'arvorik-rapport-1', date: J(0), heure: '6h52', passage: 'Exports Horizon – relance 6 h', statut: 'attention',
  titre: 'Exports du jour complets après relance', resume: 'Relance faite. Vache 9901 vendue 1 850 € (remarque Horizon).',
  points: ['B2 : 108 traitements', {titre: 'B3 : 537 animaux', ou: 'lots'}], fichiers: ['Traitements saisis (Horizon)'],
  alertes: [{niveau: 'orange', texte: 'Fiche « Modifier infos vache » de la 9901 ouverte sans Claude : vérifier Horizon.'}]
});
fichier(J(0) + '_0520_exports_5h.json', {date: J(0), heure: '05:20', passage: 'Exports Horizon 5 h', statut: 'échec', titre: 'Export de 5 h arrêté en route'});
fichier(J(-1) + '_0512_exports_5h.json', {date: J(-1), heure: '05:12', passage: 'Exports Horizon 5 h', statut: 'ok', titre: 'Exports du matin faits'});
fichier(J(-40) + '_0510_exports_5h.json', {date: J(-40), heure: '05:10', passage: 'Exports Horizon 5 h', statut: 'ok', titre: 'Très vieux'});
fichier(J(0) + '_0700_illisible.json', '{"date": "pas fini');
fichier(J(0) + ' – Traitements saisis (Horizon) – v1.csv', 'a,b\n1,2\n');
r = g.appel(K, 'rapports.liste', {});
ok(r.ok && r.dossier === true && r.rapports.length === 4, '4 comptes rendus de moins de 30 jours (CSV ignoré) : ' + (r.rapports || []).length);
ok(r.rapports[0].heure === '07:00' && r.rapports[1].heure === '06:52' && r.rapports[2].heure === '05:20' && r.rapports[3].date === J(-1), 'du plus récent au plus ancien, heure « 6h52 » lue');
const rel = r.rapports[1];
ok(rel.statut === 'attention' && rel.passage === 'Exports Horizon – relance 6 h' && rel.points.length === 2 && rel.points[1] === 'B3 : 537 animaux (lots)', 'champs du compte rendu');
ok(!/€|1 850/.test(JSON.stringify(r.rapports)) && /\[montant retiré\]/.test(rel.resume), 'montant retiré : ' + rel.resume);
ok(r.rapports[2].statut === 'echec', 'statut « échec » reconnu');
ok(r.rapports[0].statut === 'attention' && r.rapports[0].titre === 'Compte rendu illisible', 'fichier illisible : signalé, pas d\'erreur');
ok(r.veilleInstallee === false && r.kevin === true, 'relevé pas encore installé (signalé à Kevin)');

/* ---------- 3. alertes ---------- */
let A = alertes();
ok(A.length === 3, '3 alertes : relance (orange écrite), échec 5 h (orange), illisible (jaune) : ' + A.length);
ok(A.some(a => a[2] === 'orange' && /relance 6 h .*: Fiche/.test(a[4]) && /^rapports\?id=rapFICHIER1_test-x$/.test(a[5]) && a[6] === 'rapports' && a[3] === 'kevin'), 'alerte écrite : niveau, texte avec le passage, lien vers le compte rendu, pour Kevin');
ok(A.some(a => a[2] === 'orange' && /5 h .*arrêté en route/.test(a[4])), 'échec sans alerte écrite : orange');
ok(!A.some(a => /Exports du matin faits/.test(a[4])), 'passage ok : pas d\'alerte');
g.appel(K, 'rapports.liste', {});
ok(alertes().length === 3, 'deuxième lecture : aucune alerte en double');
const jr = g.appel(K, 'journee.jour', {});
ok(jr.ok && jr.alertes.filter(a => a.module === 'rapports').length === 3, 'les alertes sont dans « Ma journée » de Kevin');
fichier(J(0) + '_0715_passage.json', {date: J(0), heure: '07:15', passage: 'Passage santé', statut: 'echec', titre: 'Horizon demande une connexion',
  alertes: [{niveau: 'rouge', texte: 'Horizon demande une connexion : Kevin doit se connecter.'}]});
const nm = messages().length;
g.appel(K, 'rapports.liste', {});
ok(alertes().length === 4 && messages().length === nm + 1 && /URGENT : Passage santé/.test(messages().pop()[4]), 'alerte rouge : une alerte + un message à Kevin');
relance.texte = relance.texte.replace('Exports du jour complets après relance', 'Exports du jour complets (corrigé)'); relance.maj = new Date(Date.now() + 1000);
g.appel(K, 'rapports.liste', {});
ok(alertes().length === 5, 'compte rendu mis à jour : son alerte revient (nouvel id)');
fichier(J(-3) + '_0500_vieux.json', {date: J(-3), heure: '05:00', passage: 'Exports Horizon 5 h', statut: 'echec', titre: 'Vieux échec'});
g.appel(K, 'rapports.liste', {});
ok(alertes().length === 5, 'vieux compte rendu découvert après coup : liste seulement');

/* ---------- 1 bis. Kevin coche Xavier ---------- */
g.executer('ecrireDroitApi_("Xavier", "rapports", true)'); delete g.cache.droits_v03;
r = g.appel(X, 'rapports.liste', {});
ok(r.ok && r.rapports.length === 6 && r.kevin === false, 'Xavier coché par Kevin : il voit les comptes rendus');
r = g.appel(X, 'rapports.veille', {});
ok(!r.ok && /Kevin/.test(r.erreur), 'rapports.veille : Kevin seul');

/* ---------- 4. relevé : santé et repro ---------- */
let santeLancee = 0, reproLancee = 0, reproErreur = false;
const exportsHz = [{nom: J(0) + ' – Traitements saisis (Horizon) – v1.csv', id: 'hz1', t: Date.now() - 3600e3}];
G.santeHorizonFichiers_ = () => exportsHz.map(x => ({nom: x.nom, jour: x.nom.slice(0, 10), f: {getId: () => x.id, getLastUpdated: () => new Date(x.t)}}));
G.santeHorizonQuotidien = () => { santeLancee++; return {import: {lues: 12, nouvelles: 3, couvert: J(-1)}, verification: {vus: 2, manquent: ['9902']}}; };
const fichiers08 = [{t: Date.now() - 7200e3}, {t: Date.now() - 3600e3}];
G.reproDossier_ = () => ({getFiles: () => { const l = fichiers08.map(x => ({getLastUpdated: () => new Date(x.t)})); return {hasNext: () => l.length > 0, next: () => l.shift()}; }});
G.reproDonnees_ = () => { reproLancee++; if (reproErreur) throw new Error('Export Horizon manquant dans le dossier 08 : test'); return {dateExport: J(0), dateInventaire: J(0)}; };
let e = g.executer('rapportsVeille()');
ok(santeLancee === 1 && e.sante.raison === 'nouvel export' && e.sante.nouvelles === 3 && e.sante.manquent === 1 && e.sante.fichier === exportsHz[0].nom, 'nouvel export « Traitements saisis » : santé relue tout de suite');
ok(reproLancee === 1 && e.repro.dateExport === J(0), 'nouveaux exports du 08 : données Repro préparées');
ok(e.rapports.dossier === true && e.rapports.nombre === 6 && e.veille, 'relevé : comptes rendus lus, heure notée');
e = g.executer('rapportsVeille()');
ok(santeLancee === 1 && reproLancee === 1, 'rien de nouveau : ni santé ni repro relues');
exportsHz.push({nom: J(0) + ' – Traitements saisis (Horizon) – v2.csv', id: 'hz2', t: Date.now()});
g.executer('rapportsVeille()');
ok(santeLancee === 2, 'nouvelle version de l\'export : santé relue');
g.executer('(function(){ var e = rapportsEtat_(); e.sante.jour = "' + J(-1) + '"; rapportsEtatEcrire_(e); })()');
g.executer('rapportsVeille()');
const h7 = new Date().getHours() >= 7;
ok(santeLancee === (h7 ? 3 : 2), h7 ? 'pas d\'export nouveau et pas encore relu aujourd\'hui, après 7 h : relu (comme avant)' : 'avant 7 h sans export nouveau : pas relu');
fichiers08.push({t: Date.now()}); reproErreur = true;
e = g.executer('rapportsVeille()');
ok(reproLancee === 2 && /manquant/.test(e.repro.erreur), 'erreur Repro notée dans l\'état');
g.executer('rapportsVeille()');
ok(reproLancee === 2, 'même erreur : pas de nouvel essai à chaque relevé (jusqu\'au prochain fichier)');
r = g.appel(K, 'rapports.liste', {});
ok(r.etat && r.etat.sante && r.etat.repro && r.etat.veille, 'état des données renvoyé à l\'appli');
r = g.appel(K, 'rapports.veille', {});
ok(r.ok && r.etat && r.etat.veille, 'Kevin : « Relire maintenant »');

/* ---------- 4 bis. surveillance du matin (v0.5.2) ---------- */
const nA = alertes().length;
const exp0 = [{date: J(0), heure: '05:20', passage: 'Exports Horizon 5 h', statut: 'ok'}], autre = [{date: J(0), heure: '07:15', passage: 'Passage santé', statut: 'ok'}];
const matin = (liste, sante, m, hm) => g.executer(`rapportsVeilleMatin_(${JSON.stringify(liste)}, ${JSON.stringify(sante)}, ${JSON.stringify(m)}, "${hm}")`);
let m = matin(exp0, {fichier: J(0) + ' – Traitements saisis (Horizon) – v1.csv'}, null, '07:30');
ok(m.recu && m.dernier.heure === '05:20' && !m.alerte && m.santeDuJour && alertes().length === nA, 'compte rendu d\'export du jour : pas d\'alerte');
m = matin(autre, {fichier: J(-1) + ' – Traitements saisis (Horizon) – v1.csv'}, null, '06:30');
ok(!m.recu && !m.alerte && m.controle === '07:15' && alertes().length === nA, 'avant 7 h 15 sans export : on attend');
m = matin(autre, {fichier: J(-1) + ' – Traitements saisis (Horizon) – v1.csv'}, m, '07:20');
const am = alertes().slice(nA);
ok(m.alerte && am.length === 1 && am[0][2] === 'orange' && am[0][3] === 'kevin' && /aucun compte rendu à 07:15/.test(am[0][4]) && /Traitements saisis/.test(am[0][4]) && am[0][0] === 'rap_manque_' + J(0), 'à 7 h 15 sans export du jour : alerte orange à Kevin (export santé manquant signalé)');
m = matin(autre, {}, m, '08:00');
ok(alertes().length === nA + 1, 'une seule alerte par jour');
m = matin(autre, {}, {date: J(-1), alerte: 'hier'}, '07:20');
ok(m.date === J(0) && m.alerte && alertes().length === nA + 1, 'nouveau jour : état remis à zéro (alerte déjà ouverte : pas de double)');
g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "rapports.heure_controle", "08:00", "", "rapports")`);
m = matin(autre, {}, null, '07:30');
ok(m.controle === '08:00' && !m.alerte, 'réglage rapports.heure_controle respecté');
r = g.appel(K, 'rapports.liste', {});
ok(r.etat && r.etat.matin && r.etat.matin.date === J(0) && r.etat.matin.recu === true, 'état « exports du jour » renvoyé à l\'appli (relance du jour vue)');

/* ---------- 5. déclencheur ---------- */
const poses = [], retires = [];
const T = nom => ({getHandlerFunction: () => nom});
G.ScriptApp = {getProjectTriggers: () => [T('santeHorizonQuotidien'), T('santeRapportMensuelAuto'), T('rapportsVeille'), T('journeeSoir')],
  deleteTrigger: t => retires.push(t.getHandlerFunction()),
  newTrigger: f => { const t = {f}; const b = {timeBased: () => b, everyMinutes: m => { t.min = m; return b; }, create: () => { poses.push(t); return t; }}; return b; }};
const msg = g.executer('rapportsInstallerDeclencheur()');
ok(JSON.stringify(retires.sort()) === JSON.stringify(['rapportsVeille', 'santeHorizonQuotidien']), 'déclencheurs retirés : ancien relevé et santé de 7 h (rapport mensuel et soir gardés) : ' + retires);
ok(poses.length === 1 && poses[0].f === 'rapportsVeille' && poses[0].min === 10 && /10 minutes/.test(msg), 'relevé posé toutes les 10 minutes');
r = g.appel(K, 'rapports.liste', {});
ok(r.veilleInstallee === true, 'relevé installé : vu par l\'appli');

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
