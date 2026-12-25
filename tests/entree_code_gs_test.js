/* v0.6.5 – Test Node de apps-script/Api.gs : entrée par un code donné par Kevin (socle.code_entree → auth.code), « Retirer le
   téléphone », et socle.urgents. Personnes inventées. Chaque refus est vérifié avec le VRAI code en main : c'est bien la règle qui refuse.
   Usage : node tests/entree_code_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const g = F.creer().charger(['apps-script/Api.gs']);
const KEVIN = 'KEVINCLEANCIENNE01', codes = [], reponses = [];
g.props.API_CLES = JSON.stringify({[KEVIN]: {prenom: 'Kevin', role: 'admin', actif: true}, LEAANCIENNECLE0001: {prenom: 'Léa', role: 'salarie', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Léa', role: 'chauffeur', mail: 'lea@ferme-test.invalid'}, {prenom: 'Tom'}, {prenom: 'Nina', role: 'responsable'}, {prenom: 'Zoé', actif: false}]);
const reglage = (c, v) => g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ${JSON.stringify(c)}, ${JSON.stringify(v)}, "", "acces")`);
reglage('acces.semaine_test', 'non');
/* verrou observé, et ordre des écritures dans les propriétés */
let verrou = 0; const ecrits = [];
g.G.LockService.getScriptLock = () => ({tryLock: () => { verrou++; return true; }, releaseLock: () => { verrou--; }});
const props = g.G.PropertiesService.getScriptProperties(); let panne = '';
g.G.PropertiesService.getScriptProperties = () => ({...props, setProperty: (k, v) => { if (k === panne) throw new Error('propriétés pleines'); ecrits.push([k, verrou > 0, v]); props.setProperty(k, v); }});
const heure = ms => g.executer(`Date.now = (d => () => d + ${ms})(${Date.now()})`), heureVraie = () => g.executer('Date.now = () => new Date().getTime()');
const creer = (prenom, cle = KEVIN) => { const r = g.appel(cle, 'socle.code_entree', {prenom, _ecriture: true}); if (r.code) codes.push(r.code); return r; };
const entrer = (code, d = {}) => { const r = g.appel('', 'auth.code', {code, appareil: 'iPhone · Safari', ...d}); reponses.push(r); return r; };
const autre = c => c === '123456' ? '654321' : '123456';
const etat = () => JSON.parse(g.props.AUTH_CODES || '{}');

// bon code, une fois
let c = creer('Léa');
ok(c.ok && /^\d{6}$/.test(c.code) && c.prenom === 'Léa' && c.minutes === 15 && g.boite.length === 0, 'Kevin crée un code à 6 chiffres pour Léa, 15 min, aucun mail');
let e = etat().entree;
ok(e && e.prenom === 'Léa' && e.sel && /^[a-f0-9]{64}$/.test(e.code) && !JSON.stringify(g.props).includes(c.code), 'propriétés : code haché avec un sel sous « entree », jamais en clair');
ok(e.code !== g.executer('hacherApi_')(c.code) && e.code === g.executer('hacherApi_')(e.sel + ':' + c.code), 'le hachage dépend bien du sel');
ecrits.length = 0;
let r = entrer([c.code]);
const jetonLea = r.jeton;
ok(r.ok && /^ap_[a-f0-9]{64}$/.test(r.jeton) && r.prenom === 'Léa' && r.role === 'chauffeur', 'bon code : jeton, prénom, rôle (comme auth.confirmer)');
ok(ecrits.length === 2 && ecrits[0][0] === 'AUTH_CODES' && !JSON.parse(ecrits[0][2]).entree && ecrits[1][0] === 'API_APPAREILS' && ecrits.every(x => x[1]), 'code effacé AVANT que le jeton soit rangé, le tout sous verrou');
ok(g.appel(jetonLea, 'socle.demarrer').utilisateur.prenom === 'Léa' && !JSON.stringify(g.props).includes(jetonLea), 'le jeton ouvre l\'appli ; gardé haché seulement');
r = entrer(c.code); ok(!r.ok && !r.jeton, 'même code une 2e fois : refusé');

// 15 minutes
c = creer('Tom'); heure(15 * 60000 + 1000); r = entrer(c.code); ok(!r.ok, 'à 15 min 01 : refusé'); heureVraie();
c = creer('Tom'); heure(14 * 60000 + 59000); r = entrer(c.code); ok(r.ok, 'à 14 min 59 : accepté'); heureVraie();
const jetonTom = r.jeton;

// essais
c = creer('Tom');
for (let i = 0; i < 4; i++) entrer(autre(c.code), {appareil: 'Appareil ' + i});
ok(etat().entree.essais === 4, '4 codes faux, de 4 téléphones différents : comptés ensemble');
r = entrer('12'); ok(!r.ok && etat().entree.essais === 4, 'saisie de moins de 6 chiffres : pas un essai');
ok(entrer(c.code).ok, 'après 4 faux, le bon code marche encore');
c = creer('Tom'); for (let i = 0; i < 5; i++) entrer(autre(c.code));
ok(!etat().entree && !entrer(c.code).ok, '5 codes faux : code annulé, même le bon est refusé');
c = creer('Tom'); ok(c.ok && entrer(c.code).ok, 'pas de blocage de 15 min : Kevin refait un code tout de suite, il marche');

// un seul code actif
const c1 = creer('Léa'), c2 = creer('Tom');
ok(Object.keys(etat()).length === 1, 'un seul code en cours pour toute la ferme');
if (c1.code !== c2.code) ok(!entrer(c1.code).ok, 'nouveau code : l\'ancien ne vaut plus'); 
r = entrer(c2.code); ok(r.ok && r.prenom === 'Tom', 'le nouveau code marche (Tom)');

// qui peut
ok(/Réservé à Kevin/.test(creer('Léa', jetonLea).erreur), 'un chauffeur qui demande un code : refusé');
const jetonNina = entrer(creer('Nina').code).jeton;
ok(/Réservé à Kevin/.test(creer('Tom', jetonNina).erreur), 'même la responsable : refusé (Kevin seul)');
ok(!creer('Tom', '').ok && !etat().entree, 'sans clé : refusé, aucun code créé');
r = creer('Kevin'); ok(!r.ok && !r.code && !etat().entree, 'jamais de code pour le compte de Kevin');
r = creer('Zoé'); ok(!r.ok && !etat().entree, 'personne coupée : pas de code'); ok(!creer('Inconnu').ok, 'personne inconnue : pas de code');
c = creer('Tom'); g.appel(KEVIN, 'socle.personne_ecrire', {prenom: 'Tom', actif: false, _ecriture: true});
r = entrer(c.code); ok(!r.ok && !r.jeton && !etat().entree, 'personne coupée après la création du code : refusé, code effacé');
g.appel(KEVIN, 'socle.personne_ecrire', {prenom: 'Tom', actif: true, _ecriture: true});
c = creer('Tom'); g.appel(KEVIN, 'socle.personne_ecrire', {prenom: 'Tom', role: 'kevin', _ecriture: true});
r = entrer(c.code); ok(!r.ok && !r.jeton, 'devenue administratrice entre-temps : le code n\'ouvre pas la direction');
g.feuilles.Personnes.d.find(l => l[0] === 'Tom')[1] = 'salarie'; delete g.cache.personnes_v04;
reglage('acces.semaine_test', 'Kevin ; Nina');
r = creer('Tom'); ok(!r.ok && /semaine_test/.test(r.erreur), 'appli pas encore ouverte aux salariés : pas de code, Kevin sait quel réglage changer');
reglage('acces.semaine_test', 'non');
c = creer('Tom'); panne = 'API_APPAREILS'; r = entrer(c.code); panne = '';
ok(!r.ok && !r.jeton && !entrer(c.code).ok, 'panne au moment de ranger le jeton : code déjà perdu (jamais utilisable deux fois)');

// messages d'erreur
const refus = [...new Set(reponses.filter(x => !x.ok && !/6 chiffres|pleines/.test(x.erreur)).map(x => x.erreur))];
ok(refus.length === 1 && /demande un nouveau code à Kevin/.test(refus[0]), 'faux, vieux, déjà utilisé, personne coupée : exactement le même message');
ok(!reponses.some(x => !x.ok && /Léa|Tom|Nina|Zoé/.test(JSON.stringify(x))) && !reponses.some(x => x.reconnecter), 'aucune erreur ne donne un prénom ; jamais « reconnecter » (le téléphone reconnaît ainsi un vieux serveur)');

// secours : mail et ancien lien, en même temps qu'un code de Kevin
c = creer('Tom'); g.appel('', 'auth.demander', {mail: 'lea@ferme-test.invalid'});
const cm = g.dernierCode('lea@ferme-test.invalid');
ok(g.appel('', 'auth.confirmer', {mail: 'lea@ferme-test.invalid', code: cm}).ok && entrer(c.code).ok, 'code mail et code de Kevin en même temps : les deux marchent');
ok(g.appel('LEAANCIENNECLE0001', 'socle.messages').ok, 'ancien lien personnel : marche toujours');

// retirer le téléphone
let P = g.appel(KEVIN, 'socle.personnes').personnes.find(p => p.prenom === 'Léa');
P.appareils.forEach(a => g.appel(KEVIN, 'socle.appareil_retirer', {id: a.id, _ecriture: true}));
r = g.appel(jetonLea, 'jour'); ok(!r.ok && r.reconnecter && /plus reconnu/.test(r.erreur) && /code à Kevin/.test(r.erreur), 'téléphone retiré : prochain appel refusé, « plus reconnu… Demande un code à Kevin »');
ok(g.appel(jetonTom, 'socle.messages').ok, 'les autres téléphones ne bougent pas');

// journal, onglets
g.appel('', 'auth.codes', {code: creer('Tom').code}); g.appel('', 'AUTH.code', {code: codes[codes.length - 1]});
const J = g.journal(), tout = JSON.stringify(Object.values(g.feuilles).map(f => f.d));
const nus = codes.filter(x => new RegExp('(^|[^0-9a-f])' + x + '([^0-9a-f]|$)').test(tout + JSON.stringify(g.props) + JSON.stringify(g.cache)));
ok(codes.length > 10 && nus.length === 0, `les ${codes.length} codes créés : aucun dans un onglet, le journal, les propriétés ou le cache (même avec une action mal écrite)`);
ok(J.some(l => l[1] === 'Kevin' && l[2] === 'socle.code_entree' && /créé pour Léa/.test(l[3])) && J.some(l => l[1] === 'Léa' && /connecté avec le code de Kevin/.test(l[3])) && J.some(l => /5\/5\) : code annulé/.test(l[3])), 'journal : code créé, entrée réussie, code annulé après 5 faux');
ok(Object.keys(g.feuilles).sort().join('|') === 'Journal appli|Personnes|Reglages', 'aucun onglet de plus dans la base (' + Object.keys(g.feuilles).join(', ') + ')');

/* ---------- messages urgents ---------- */
const g2 = F.creer().charger(['apps-script/Api.gs']);
g2.props.API_CLES = JSON.stringify({K: {prenom: 'Kevin', role: 'kevin', actif: true}});
g2.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Tom'}, {prenom: 'Nina', role: 'responsable'}, {prenom: 'Paul'}, {prenom: 'Conseil', role: 'nutritionniste'}]);
g2.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
const envoyer = (a, t) => g2.executer(`messageApi_("Appli", ${JSON.stringify(a)}, ${JSON.stringify(t)}, "", "sante", {})`);
envoyer('salarie', 'URGENT : essai'); envoyer('salarie', 'pas pressé');
let U = g2.appel('K', 'socle.urgents');
ok(U.ok && U.donnees.length === 1 && U.donnees[0].a === 'salarie' && U.donnees[0].luPar.length === 0 && U.donnees[0].pasLu.length === 0 && U.donnees[0].sansAppli.join() === 'Léa,Nina,Paul,Tom', 'urgent « salarie » lu par personne : visible par Kevin, 4 « pas d\'appli »');
const jT = g2.appel('', 'auth.code', {code: g2.appel('K', 'socle.code_entree', {prenom: 'Tom'}).code}).jeton, jL = g2.appel('', 'auth.code', {code: g2.appel('K', 'socle.code_entree', {prenom: 'Léa'}).code}).jeton;
g2.appel(jT, 'messages.lu', {id: U.donnees[0].id, _ecriture: true});
U = g2.appel('K', 'socle.urgents').donnees[0];
ok(U.luPar.join() === 'Tom' && U.pasLu.join() === 'Léa' && U.sansAppli.join() === 'Nina,Paul', 'lu par Tom, pas lu par Léa (téléphone actif), 2 « pas d\'appli »');
g2.feuilles.Messages.d[1][1] = g2.executer('new Date(Date.now() - 15 * 86400000)'); g2.executer('messagesCacheEffacerApi_()');
ok(g2.appel('K', 'socle.urgents').donnees.length === 0, 'plus vieux que 14 jours : plus dans la liste');
ok(!g2.appel(jL, 'socle.urgents').ok, 'un chauffeur ne voit pas qui a lu');

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
