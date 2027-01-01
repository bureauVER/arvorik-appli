/* v0.4 – Test Node de apps-script/Api.gs : connexion par code mail (faux MailApp) et historique complet.
   1. Connexion : adresse absente de l'onglet Personnes refusée ; code à 6 chiffres envoyé ; 5 codes faux → blocage 15 min ;
      3 envois au plus ; bon code → jeton d'appareil ; jeton accepté ; appareil retiré par Kevin → refusé ; personne coupée → refusée ;
      ancien lien personnel accepté puis coupé par le réglage acces.ancien_lien = non.
   2. Historique : CHAQUE action (lecture comprise) crée UNE ligne de journal (qui, appareil, module, action, objet, type, photo) ;
      la relève automatique des messages (_auto) n'en crée pas ; un refus est noté ; le journal n'est qu'ajouts ; historique filtré ;
      archivage par mois sans perte.
   Usage : node tests/auth_journal_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm');
const F = require('./faux_google');
/* horloge figée : le test prenait « aujourd'hui » en heure UTC (la veille, entre minuit et 1 h à Paris). Autre heure : ARV_HEURE=2027-01-01T00:30:00 */
const VraieDate = Date, T0 = new VraieDate(process.env.ARV_HEURE || '2026-12-22T10:00:00').getTime();
function figer(V) { const D = function (...a) { return a.length ? new V(...a) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; }
Date = figer(VraieDate);   // eslint-disable-line no-global-assign
const jourLocal = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };

const g = F.creer().charger(['apps-script/Api.gs']);
g.G.Date = figer(vm.runInContext('Date', g.G));
g.executer(`
function mod_exemple_lire_(u, p) { return { vu: true }; }
function mod_exemple_noter_(u, p) { journalApi_(u, "noté", "valeur " + p.valeur); return { note: true }; }
function mod_exemple_photo_(u, p) { return { photo: !!p.photo }; }
`);
g.props.API_CLES = JSON.stringify({KEVINCLEANCIENNE01: {prenom: 'Kevin', role: 'admin', actif: true}, LEAANCIENNECLE0001: {prenom: 'Léa', role: 'salarie', actif: true}});
g.personnes([
  {prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'},
  {prenom: 'Léa', role: 'chauffeur', mail: 'lea@ferme-test.invalid'},
  {prenom: 'Tom', role: 'salarie', mail: 'tom@ferme-test.invalid'},
  {prenom: 'Zoé', role: 'salarie', mail: 'zoe@ferme-test.invalid', actif: false}
]);
/* v0.5 : la semaine de test (acces.semaine_test, défaut Kevin ; Xavier) est testée dans journee_gs_test.js ; ici, appli ouverte à tous */
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');

/* ---------- 1. connexion par code mail ---------- */
let r = g.appel('', 'auth.demander', {mail: 'inconnu@ferme-test.invalid', appareil: 'Test'});
ok(!r.ok && /pas dans la liste/.test(r.erreur) && g.boite.length === 0, 'adresse absente de l\'onglet Personnes : refusée, aucun mail');
r = g.appel('', 'auth.demander', {mail: 'zoe@ferme-test.invalid'});
ok(!r.ok && g.boite.length === 0, 'personne coupée (Actif = non) : pas de code');
r = g.appel('', 'auth.demander', {mail: 'pas-une-adresse'});
ok(!r.ok && /adresse mail/.test(r.erreur), 'adresse mal écrite refusée');
r = g.appel('', 'auth.demander', {mail: '  LEA@ferme-test.invalid ', appareil: 'Android · Chrome'});
const code1 = g.dernierCode('lea@ferme-test.invalid');
ok(r.ok && r.envoye && r.minutes === 15 && /^l\*\*\*@/.test(r.masque) && /^\d{6}$/.test(code1 || ''), 'code à 6 chiffres envoyé par le faux MailApp (majuscules et espaces ignorés), adresse masquée dans la réponse');
ok(!JSON.stringify(g.props).includes(code1) && !JSON.stringify(g.props).includes('lea@'), 'ni le code ni l\'adresse ne sont gardés en clair dans les propriétés');
ok(g.journal().some(l => l[2] === 'auth.connexion' && l[1] === 'Léa' && l[7] === 'connexion' && /code envoyé/.test(l[3]) && !String(l[3]).includes(code1)), 'journal : « code envoyé » noté pour Léa, sans le code');
const faux = code1 === '000000' ? '111111' : '000000';
r = g.appel('', 'auth.confirmer', {mail: 'lea@ferme-test.invalid', code: faux, appareil: 'Android · Chrome'});
ok(!r.ok && /Il te reste 4 essais/.test(r.erreur), '1er code faux : « il te reste 4 essais »');
r = g.appel('', 'auth.confirmer', {mail: 'lea@ferme-test.invalid', code: code1, appareil: 'Android · Chrome'});
ok(r.ok && /^ap_[a-f0-9]{64}$/.test(r.jeton) && r.prenom === 'Léa', 'bon code : jeton d\'appareil');
const jetonLea = r.jeton;
ok(!JSON.stringify(g.props).includes(jetonLea), 'le jeton n\'est gardé que haché côté base');
r = g.appel('', 'auth.confirmer', {mail: 'lea@ferme-test.invalid', code: code1});
ok(!r.ok && /nouveau code/.test(r.erreur), 'un code ne sert qu\'une fois');
r = g.appel(jetonLea, 'socle.demarrer');
ok(r.ok && r.utilisateur.prenom === 'Léa' && r.utilisateur.role === 'chauffeur' && r.acces.appareil === 'Android · Chrome', 'le jeton ouvre l\'appli (rôle de l\'onglet Personnes, appareil connu)');
r = g.appel('ap_' + 'f'.repeat(64), 'socle.demarrer');
ok(!r.ok && r.reconnecter && /plus reconnu/.test(r.erreur), 'jeton inventé refusé (avec « reconnecter »)');

// 5 codes faux → blocage 15 min
g.appel('', 'auth.demander', {mail: 'tom@ferme-test.invalid'});
const codeTom = g.dernierCode('tom@ferme-test.invalid'), fauxTom = codeTom === '123456' ? '654321' : '123456';
let msgs = [];
for (let i = 0; i < 5; i++) msgs.push(g.appel('', 'auth.confirmer', {mail: 'tom@ferme-test.invalid', code: fauxTom}).erreur);
ok(/Il te reste 1 essai\./.test(msgs[3]) && /5 codes faux.*bloqué 15 minutes/.test(msgs[4]), '5 codes faux : blocage 15 min');
r = g.appel('', 'auth.confirmer', {mail: 'tom@ferme-test.invalid', code: codeTom});
ok(!r.ok && /Trop de codes faux/.test(r.erreur), 'pendant le blocage, même le bon code est refusé');
r = g.appel('', 'auth.demander', {mail: 'tom@ferme-test.invalid'});
ok(!r.ok && /attends/.test(r.erreur), 'pendant le blocage, pas de nouveau code');
const etats = JSON.parse(g.props.AUTH_CODES); Object.values(etats).forEach(e => { if (e.bloque) e.bloque = Date.now() - 1000; e.envois = []; }); g.props.AUTH_CODES = JSON.stringify(etats);
r = g.appel('', 'auth.demander', {mail: 'tom@ferme-test.invalid'});
ok(r.ok, 'après 15 min, Tom peut redemander un code');
g.appel('', 'auth.demander', {mail: 'tom@ferme-test.invalid'}); g.appel('', 'auth.demander', {mail: 'tom@ferme-test.invalid'});
r = g.appel('', 'auth.demander', {mail: 'tom@ferme-test.invalid'});
ok(!r.ok && /déjà envoyé 3 fois/.test(r.erreur), 'au plus 3 codes par quart d\'heure');
r = g.appel('', 'auth.confirmer', {mail: 'tom@ferme-test.invalid', code: g.dernierCode('tom@ferme-test.invalid')});
const jetonTom = r.jeton;
ok(r.ok && jetonTom, 'le dernier code envoyé marche');

// Kevin : ancien lien (secours), liste des appareils, retrait
r = g.appel('KEVINCLEANCIENNE01', 'socle.personnes');
const lea = (r.personnes || []).find(p => p.prenom === 'Léa');
ok(r.ok && r.ancienLien === true && lea && lea.mail === 'lea@ferme-test.invalid' && lea.appareils.length === 1 && lea.appareils[0].actif, 'Kevin (ancien lien) voit les adresses et les téléphones de chacun');
r = g.appel('KEVINCLEANCIENNE01', 'socle.appareil_retirer', {id: lea.appareils[0].id, _ecriture: true});
ok(r.ok, 'Kevin retire le téléphone de Léa');
r = g.appel(jetonLea, 'socle.demarrer');
ok(!r.ok && r.reconnecter, 'téléphone retiré : refusé, l\'appli redemande l\'adresse mail');
r = g.appel('KEVINCLEANCIENNE01', 'socle.personne_ecrire', {prenom: 'Tom', actif: false, _ecriture: true});
r = g.appel(jetonTom, 'socle.messages');
ok(!r.ok && r.reconnecter, 'personne coupée par Kevin : son jeton ne marche plus');
g.appel('KEVINCLEANCIENNE01', 'socle.personne_ecrire', {prenom: 'Tom', actif: true, _ecriture: true});
r = g.appel('KEVINCLEANCIENNE01', 'socle.personne_ecrire', {prenom: 'Tom', mail: 'lea@ferme-test.invalid', _ecriture: true});
ok(!r.ok && /déjà celle de Léa/.test(r.erreur), 'une adresse ne peut pas servir à deux personnes');
r = g.appel('KEVINCLEANCIENNE01', 'socle.personne_ecrire', {prenom: 'Nina', role: 'salarie', mail: 'nina@ferme-test.invalid', nouveau: true, _ecriture: true});
ok(r.ok && g.feuilles.Personnes.d.some(l => l[0] === 'Nina' && l[2] === 'nina@ferme-test.invalid'), 'nouvelle personne écrite dans l\'onglet Personnes avec son adresse');
r = g.appel('LEAANCIENNECLE0001', 'socle.messages');
ok(r.ok, 'ancien lien personnel : encore accepté pendant la transition');
g.appel('KEVINCLEANCIENNE01', 'socle.reglage_ecrire', {cle: 'acces.ancien_lien', valeur: 'non', _ecriture: true});
r = g.appel('LEAANCIENNECLE0001', 'socle.messages');
ok(!r.ok && r.reconnecter && /ancien lien/.test(r.erreur), 'réglage acces.ancien_lien = non : anciens liens coupés');
g.appel('', 'auth.demander', {mail: 'kevin@ferme-test.invalid'});
const jetonKevin = g.appel('', 'auth.confirmer', {mail: 'kevin@ferme-test.invalid', code: g.dernierCode('kevin@ferme-test.invalid'), appareil: 'iPhone · Safari'}).jeton;
ok(!!jetonKevin && g.appel(jetonKevin, 'socle.demarrer').utilisateur.role === 'kevin', 'Kevin se connecte par code mail');
r = g.appel(jetonKevin, 'socle.lien', {prenom: 'Léa'});
ok(!r.ok && /coupés/.test(r.erreur), 'anciens liens coupés : plus de lien affiché');

/* ---------- 2. historique : une ligne par action, lecture comprise ---------- */
g.appel('', 'auth.demander', {mail: 'lea@ferme-test.invalid'});
const jLea = g.appel('', 'auth.confirmer', {mail: 'lea@ferme-test.invalid', code: g.dernierCode('lea@ferme-test.invalid'), appareil: 'Android · Chrome'}).jeton;
const actions = [
  [jLea, 'socle.demarrer', {}], [jLea, 'socle.messages', {}], [jLea, 'socle.personnes_simple', {}],
  [jLea, 'messages.envoyer', {a: 'kevin', texte: 'Bonjour', _ecriture: true, _id: 'm1'}], [jLea, 'messages.lu', {id: 'm1', _ecriture: true}],
  [jLea, 'messages.chauffeur', {prenom: 'Léa', _ecriture: true}],
  [jLea, 'photos.enregistrer', {module: 'gnr', cle: 'pompe', ref: '6R1', raison: 'Appareil en panne', _ecriture: true, _id: 'p1'}],
  [jLea, 'photos.enregistrer', {module: 'gnr', cle: 'heures', photo: {base64: Buffer.from('xx').toString('base64'), type: 'image/jpeg'}, _ecriture: true, _id: 'p2'}],
  [jLea, 'images.liste', {categorie: 'bouses'}], [jLea, 'socle.vu', {module: 'gnr', ecran: 'gnr'}],
  [jLea, 'exemple.lire', {numero: '1234'}], [jLea, 'exemple.noter', {valeur: 3, _ecriture: true, _id: 'n1'}],
  [jLea, 'exemple.photo', {photo: {base64: 'eA==', type: 'image/jpeg'}, _ecriture: true, _id: 'n2'}],
  [jLea, 'jour', {}], [jLea, 'socle.historique', {}],               // refusée (Kevin seul) : notée quand même
  [jetonKevin, 'socle.personnes', {}], [jetonKevin, 'socle.droits', {}], [jetonKevin, 'socle.droit_ecrire', {prenom: 'Léa', module: 'gnr', voit: true, _ecriture: true}],
  [jetonKevin, 'socle.reglages', {}], [jetonKevin, 'socle.reglage_ecrire', {cle: 'gnr.gnr_seuil_conso', valeur: '40', _ecriture: true}],
  [jetonKevin, 'socle.photos', {}], [jetonKevin, 'socle.journal', {}], [jetonKevin, 'socle.appareils', {}], [jetonKevin, 'socle.historique', {}],
  [jetonKevin, 'socle.lien', {prenom: 'Léa'}], [jetonKevin, 'kevin.jeton', {}],
  ['cle-inconnue', 'socle.demarrer', {}]
];
let toutes = true;
actions.forEach(([cle, a, d]) => {
  const avant = g.journal().length;
  const rep = g.appel(cle, a, d);
  const L = g.journal(), n = L.length - avant, l = L[L.length - 1] || [];
  const bon = n === 1 && l[2] === a && Object.prototype.toString.call(l[0]) === '[object Date]' && !!l[7];
  if (!bon) { toutes = false; console.log('   … ' + a + ' : ' + n + ' ligne(s) ' + JSON.stringify(l) + ' ' + JSON.stringify(rep).slice(0, 120)); }
});
ok(toutes, 'chaque action (' + actions.length + ', lectures, écritures et refus) crée exactement UNE ligne de journal');
const J = g.journal();
const ligne = a => J.filter(l => l[2] === a).pop() || [];
ok(ligne('socle.messages')[1] === 'Léa' && ligne('socle.messages')[5] === 'Android · Chrome' && ligne('socle.messages')[7] === 'lecture', 'consultation : qui (Léa), appareil, type « lecture »');
ok(ligne('exemple.noter')[7] === 'écriture' && /valeur 3/.test(ligne('exemple.noter')[3]) && ligne('exemple.noter')[6] === 'exemple', 'saisie : type « écriture », module, détail du module sur la MÊME ligne');
ok(ligne('exemple.lire')[8] === 'numero 1234', 'objet noté (numéro de l\'animal)');
ok(ligne('exemple.photo')[9] === 'oui', 'photo prise notée');
ok(J.filter(l => l[2] === 'photos.enregistrer').map(l => l[9]).join('|') === 'non : Appareil en panne|oui', 'étape photo : « non : raison » ou « oui »');
ok(ligne('socle.vu')[6] === 'gnr' && ligne('socle.vu')[7] === 'lecture', 'écran ouvert (socle.vu) noté dans le module regardé');
ok(J.some(l => l[2] === 'socle.historique' && l[1] === 'Léa' && /REFUSÉ/.test(l[3])), 'action refusée notée (REFUSÉ)');
ok(J.some(l => l[1] === '?' && /REFUSÉ/.test(l[3]) && l[5] === 'clé refusée'), 'appel avec une clé inconnue noté');
ok(!J.some(l => JSON.stringify(l).includes(jLea) || JSON.stringify(l).includes(jetonKevin) || JSON.stringify(l).includes('cle-inconnue') || JSON.stringify(l).includes('KEVINCLEANCIENNE01')), 'aucun jeton ni aucune clé (même refusée) dans le journal');
let avant = g.journal().length;
g.appel(jLea, 'socle.messages', {_auto: true});
ok(g.journal().length === avant, 'relève automatique des messages (_auto) : pas de ligne');
avant = g.journal().length;
g.appel(jLea, 'messages.envoyer', {a: 'kevin', texte: 'Bonjour', _ecriture: true, _id: 'm1'});
ok(g.journal().length === avant + 1 && /pas refait/.test(g.journal().pop()[3]), 'renvoi de la file hors réseau (doublon) : noté, pas refait');

// historique filtré (Kevin)
r = g.appel(jetonKevin, 'socle.historique', {prenom: 'Léa', module: 'gnr'});
ok(r.ok && r.lignes.length >= 2 && r.lignes.every(l => l.prenom === 'Léa' && l.module === 'gnr'), 'historique : filtre personne + module');
r = g.appel(jetonKevin, 'socle.historique', {type: 'connexion'});
ok(r.ok && r.lignes.length >= 5 && r.lignes.every(l => l.type === 'connexion'), 'historique : filtre type « connexion »');
const auj = jourLocal(new Date());
r = g.appel(jetonKevin, 'socle.historique', {du: auj, au: auj, max: 5});
ok(r.ok && r.lignes.length === 5 && r.suite === true, 'historique : filtre date + page (« Plus ancien »)');
r = g.appel(jetonKevin, 'socle.historique', {du: '2001-01-01', au: '2001-01-31'});
ok(r.ok && r.lignes.length === 0, 'historique : période vide');
ok(JSON.stringify(r).indexOf('@') < 0, 'historique : aucune adresse mail renvoyée');

// archivage : rien n'est perdu
const sh = g.feuilles['Journal appli'];
const total = sh.d.length - 1;
const D = (...x) => g.executer(`new Date(${x.join(',')})`);   // dates du contexte Apps Script imité
const vieux = [[D(2026, 9, 3, 8, 0), 'Léa', 'socle.vu', '', 'chauffeur', 'Android', 'gnr', 'lecture', 'ecran gnr', ''],
  [D(2026, 9, 20, 9, 0), 'Kevin', 'socle.reglages', '', 'kevin', 'iPhone', 'socle', 'lecture', '', ''],
  [D(2026, 10, 2, 7, 0), 'Tom', 'exemple.noter', 'noté : valeur 1', 'salarie', 'Android', 'exemple', 'écriture', '', '']];
sh.d.splice(1, 0, ...vieux);
g.props.REGLAGES_FORCE = '';
g.executer('CacheService.getScriptCache().remove("reglages_v03")');
g.appel(jetonKevin, 'socle.reglage_ecrire', {cle: 'journal.archive_lignes', valeur: '5', _ecriture: true});
const res = g.executer('journalArchiver()');
const archives = Object.values(g.classeurs);
ok(/3 ligne/.test(res) && archives.length === 2 && g.feuilles['Historique archives'].d.length === 3, 'archivage : octobre et novembre rangés dans 2 classeurs (' + res + ')');
const moisCourant = jourLocal(new Date()).slice(0, 7);
ok(sh.d.length - 1 === total + 1 && sh.d.slice(1).every(l => g.executer('(function(d){return Utilities.formatDate(d, "", "yyyy-MM")})')(l[0]) >= moisCourant), 'archivage : seules les lignes du mois en cours restent dans l\'onglet');
r = g.appel(jetonKevin, 'socle.historique', {du: '2026-10-01', au: '2026-10-31'});
ok(r.ok && r.lignes.length === 2 && r.lignes.some(l => l.prenom === 'Léa'), 'historique : les mois archivés se lisent encore');

/* ---------- 3. même personne malgré l'orthographe (onglet Personnes « Mathéo », ancien lien « Matteo ») ---------- */
const g2 = F.creer().charger(['apps-script/Api.gs']);
g2.G.Date = figer(vm.runInContext('Date', g2.G));
g2.props.API_CLES = JSON.stringify({MATTEOANCIENLIEN01: {prenom: 'Matteo', role: 'salarie', actif: true}});
g2.personnes([{prenom: 'Mathéo', role: 'chauffeur', mail: 'm@ferme-test.invalid'}]);
g2.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
r = g2.appel('MATTEOANCIENLIEN01', 'socle.demarrer');
ok(r.ok && r.utilisateur.prenom === 'Mathéo' && r.utilisateur.role === 'chauffeur' && r.personnes.length === 1, '« Matteo » (ancien lien) = « Mathéo » (onglet Personnes) : une seule personne, orthographe de l\'onglet');

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
