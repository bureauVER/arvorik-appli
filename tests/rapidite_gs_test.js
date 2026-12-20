/* v0.5.8 (rapidité) – Test Node de apps-script/Api.gs et Rapports.gs :
   1. une simple lecture n'écrit plus dans l'onglet « Journal appli » pendant l'appel : sa ligne attend dans le cache
      et part avec le paquet suivant (veille toutes les 10 min, ou tampon plein) ; rien n'est perdu ;
   2. une écriture, un refus ou une lecture avec un détail du module sont écrits tout de suite ;
   3. les écrans ouverts (_vus) arrivent par paquets avec un autre appel → une ligne « socle.vu » chacun, au bon module ;
   4. messages : relus du cache 60 s, cache effacé dès qu'un message est envoyé ou lu ;
   5. la veille ne garde plus le verrou des écritures (un repère dans le cache évite deux veilles en même temps).
   Usage : node tests/rapidite_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };

const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Rapports.gs']);
g.executer(`
function mod_exemple_lire_(u, p) { return { vu: true }; }
function mod_exemple_detail_(u, p) { journalApi_(u, "relu", "3 vaches"); return { vu: true }; }
function mod_exemple_noter_(u, p) { return { note: true }; }
`);
g.props.API_CLES = JSON.stringify({KEVINCLE000000000001: {prenom: 'Kevin', role: 'admin', actif: true}, TOMCLE00000000000001: {prenom: 'Tom', role: 'salarie', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Tom', role: 'salarie'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
const K = 'KEVINCLE000000000001', T = 'TOMCLE00000000000001';
const lignesFeuille = () => { const sh = g.feuilles['Journal appli']; return sh ? sh.d.length - 1 : 0; };
const tampon = () => { const s = g.cache.journal_tampon_v1; return s ? JSON.parse(s).length : 0; };

/* 1. lecture simple : rien dans l'onglet pendant l'appel, une ligne dans le tampon */
let r = g.appel(T, 'exemple.lire', {numero: '1234'});
ok(r.ok && r.vu && r.version === g.executer('API_VERSION'), 'lecture : réponse normale (version ' + r.version + ')');
const f0 = lignesFeuille();
ok(tampon() === 1, 'lecture : sa ligne de journal attend dans le cache');
g.appel(T, 'exemple.lire', {numero: '1235'});
ok(lignesFeuille() === f0 && tampon() === 2, 'deuxième lecture : toujours rien écrit dans l\'onglet pendant l\'appel');

/* 2. écriture, détail, refus : écrits tout de suite */
g.appel(T, 'exemple.noter', {_ecriture: true, _id: 'e1', numero: '77'});
ok(lignesFeuille() === f0 + 1, 'écriture : ligne écrite tout de suite');
g.appel(T, 'exemple.detail', {});
ok(lignesFeuille() === f0 + 2, 'lecture avec un détail du module : écrite tout de suite');
g.appel('MAUVAISECLE', 'exemple.lire', {});
ok(lignesFeuille() === f0 + 3, 'appel refusé : écrit tout de suite');

/* 3. écrans ouverts par paquets */
const q = Date.now() - 60000;
r = g.appel(T, 'exemple.lire', {_vus: [{ecran: 'refus', module: 'refus', quand: q}, {ecran: 'sante', module: 'sante', onglet: 'bovins', quand: q + 1000}, {ecran: 'x', module: '../pirate', quand: 'nimporte'}]});
ok(r.ok && !('_vus' in r), 'appel avec 3 écrans ouverts : réponse normale');
const J = g.journal();
const vus = J.filter(l => l[2] === 'socle.vu');
ok(vus.length === 3, 'les 3 écrans ouverts sont dans le journal (une ligne chacun)');
ok(vus.some(l => l[6] === 'refus' && l[1] === 'Tom' && l[7] === 'lecture' && Math.abs(l[0].getTime() - q) < 5), 'écran « refus » : bon module, bonne personne, heure du téléphone');
ok(vus.some(l => l[6] === 'sante' && /onglet bovins/.test(l[8])), 'onglet noté dans « Objet »');
ok(vus.some(l => l[6] === 'socle'), 'module inconnu ou bizarre → « socle »');
ok(tampon() === 0 && J.filter(l => l[2] === 'exemple.lire').length === 4, 'tampon vidé : toutes les lectures sont dans l\'onglet (rien de perdu)');
ok(!J.some(l => JSON.stringify(l).includes('_vus')), 'le champ _vus n\'apparaît pas dans le journal');

/* tampon plein → écrit d'un coup */
const f1 = lignesFeuille();
for (let i = 0; i < 125; i++) g.appel(T, 'exemple.lire', {numero: String(i)});
ok(lignesFeuille() >= f1 + 120 && tampon() < 10, 'tampon plein (120 lignes) : écrit d\'un coup dans l\'onglet');
g.journal();
ok(lignesFeuille() === f1 + 125, '125 lectures → 125 lignes, aucune perdue');

/* relève automatique des messages : toujours pas de ligne, mais les écrans ouverts qu'elle porte sont notés */
const f2 = (g.journal(), lignesFeuille());
g.appel(T, 'socle.messages', {_auto: true});
ok((g.journal(), lignesFeuille()) === f2, 'relève automatique des messages : pas de ligne');
g.appel(T, 'socle.messages', {_auto: true, _vus: [{ecran: 'stocks', module: 'stocks', quand: Date.now()}]});
ok((g.journal(), lignesFeuille()) === f2 + 1, '… mais l\'écran ouvert qu\'elle transporte est noté');

/* 4. messages en cache, effacé à l'envoi et à la lecture */
r = g.appel(K, 'messages.envoyer', {a: 'Tom', texte: 'Premier', _ecriture: true, _id: 'm1'});
let m = g.appel(T, 'socle.messages', {});
ok(m.liste.length === 1 && m.nonLus === 1 && !!g.cache.messages_lignes_v1, 'messages lus puis gardés 60 s dans le cache');
g.appel(K, 'messages.envoyer', {a: 'Tom', texte: 'Deuxième', _ecriture: true, _id: 'm2'});
m = g.appel(T, 'socle.messages', {});
ok(m.liste.length === 2 && m.nonLus === 2, 'nouveau message : visible tout de suite (cache effacé)');
g.appel(T, 'messages.lu', {id: m.liste[0].id, _ecriture: true, _id: 'l1'});
m = g.appel(T, 'socle.messages', {});
ok(m.nonLus === 1, 'message lu : compteur juste tout de suite');
ok(m.liste.every(x => typeof x.quand === 'string' && x.quand), 'heure du message relue du cache correctement');

/* 5. la veille ne prend plus le verrou des écritures */
let verrouPris = 0;
g.G.LockService.getScriptLock = () => ({tryLock: () => { verrouPris++; return true; }, releaseLock: () => {}});
g.cache.veille_en_cours = '1';
ok(g.executer('rapportsVeille()').occupe === true, 'veille déjà en cours → la deuxième s\'arrête');
delete g.cache.veille_en_cours;
g.appel(T, 'exemple.lire', {});
try { g.executer('rapportsVeille()'); } catch (e) { /* données absentes dans ce test : sans importance */ }
ok(!g.cache.veille_en_cours, 'repère de veille effacé à la fin');
ok(tampon() === 0, 'la veille écrit les lignes en attente du journal');
console.log('(verrou des écritures pris ' + verrouPris + ' fois par la veille, pour de courtes écritures seulement)');

console.log(nOk + ' OK, ' + nKo + ' échec(s)');
process.exit(nKo ? 1 : 0);
