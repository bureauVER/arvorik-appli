/* v0.6.5 – Test Node d'Api.gs (et des tables de Refus, Melangeuse, Veaux, Sante6) : lecture stricte des tables, textes gardés
   comme textes dans le journal, téléphones écrits sous verrou, auteur d'une saisie, alerte « trop de téléphones ».
   Personnes inventées. Usage : node tests/lecture_stricte_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const K = 'KEVINCLEANCIENNE01', L = 'LEAANCIENNECLE0001';
function monde(...plus) {
  const g = F.creer().charger(['apps-script/Api.gs', ...plus]);
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'admin', actif: true}, [L]: {prenom: 'Léa', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}, {prenom: 'Léa', role: 'chauffeur', mail: 'lea@ferme-test.invalid'}, {prenom: 'Tom'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  g.entrer = prenom => g.appel('', 'auth.code', {code: g.appel(K, 'socle.code_entree', {prenom, _ecriture: true}).code, appareil: 'iPhone · Safari'});
  return g;
}

/* tables */
let g = monde('apps-script/Refus.gs', 'apps-script/Melangeuse.gs', 'apps-script/Veaux.gs', 'apps-script/Sante6.gs');
ok(!g.appel('CLEABSENTE00000001', 'jour').ok && g.appel(L, 'socle.messages').ok, 'une clé absente de la table est refusée, une clé présente marche');
ok(/inconnue/.test(g.appel(L, 'absente').erreur), 'une action absente de la table est refusée');
ok(g.executer('propreApi_({a: 1}, "a")') === 1 && g.executer('propreApi_({a: 1}, "b")') === null && g.executer('propreApi_(null, "a")') === null, 'propreApi_ : seulement les entrées de la table');
ok(g.executer('[REFUS_LOTS, MEL_LOTS, VEAUX_SOINS, SANTE6_ACTIFS].every(function (t) { return Object.getPrototypeOf(t) === null && Object.keys(t).length > 2; })'), 'lots, soins et états : tables strictes');
ok(/Lot inconnu/.test(g.appel(L, 'refus.enregistrer', {lot: 'LOT_ABSENT', _ecriture: true}).erreur), 'un lot absent de la table est refusé');

/* journal : un texte reste un texte */
g = monde();
g.executer('REQ_API = null; journalApi_({prenom: "Léa"}, "=1+1", "-2")');
let j = g.journal().slice(-1)[0];
ok(j[2] === "'=1+1" && j[3] === "'-2" && j[1] === 'Léa' && Object.prototype.toString.call(j[0]) === '[object Date]', 'journal : un texte qui ressemble à un calcul est gardé comme texte ; la date et le reste ne changent pas');
g.executer('journalEcrireLignesApi_([[new Date(), "Léa", "+a", "@b", "salarie", "-c", "", "lecture", "mot = 1", ""]])');
j = g.journal().slice(-1)[0];
ok(j[2] === "'+a" && j[3] === "'@b" && j[5] === "'-c" && j[8] === 'mot = 1', 'journal : pareil pour les lignes écrites par paquets');

/* textes reçus : écrits comme du texte ; nombres signés, signes seuls et photos pas touchés ; l'écran reçoit ce qui a été écrit */
g = monde();
for (const t of ['=1+1', ' \t=1+1', '- foin\n- paille', '@Léa']) {
  g.appel(L, 'messages.envoyer', {a: 'Kevin', texte: t, _ecriture: true});
  const c = g.feuilles.Messages.d.slice(-1)[0][4]; g.feuilles.Messages.d.slice(-1)[0][4] = c.replace(/^'/, ''); g.executer('messagesCacheEffacerApi_()');   // comme Google : l'apostrophe n'est pas rendue
  ok(c[0] === "'" && !/^[\s]*[=+@-]/.test(c.slice(1)) && g.appel(L, 'socle.messages').liste[0].texte === t, `« ${t.trim().slice(0, 8)} » : écrit comme du texte (même relu puis réécrit), rendu tel quel à l'écran`);
}
const recu = o => { const c = JSON.parse(JSON.stringify(o)); g.executer('textesRecusApi_')(c); return c; };
const N = {a: '-5', b: '+2,5', c: '-0.3', d: '- 5', e: -5, cmt: ['+', '++', '+++', '-'], f: [{g: '-12'}], heure: '08:30', op: 'a=b', photo: {base64: '+/8A', type: 'image/jpeg'}};
ok(JSON.stringify(recu(N)) === JSON.stringify(N), 'un nombre négatif reste un nombre ; « + », « ++ », heures et photos ne changent pas');
const D = {x: [{y: '=1+1'}], '=z': 1}, D2 = JSON.stringify(recu(D));
ok(!/"[=]/.test(D2) && g.executer('textesRendusApi_')(D2) === JSON.stringify(D), 'textes dans des objets et des listes : pareil, et rendus à l\'identique');

/* téléphones : toujours sous verrou, sur une liste relue */
g = monde();
let verrou = 0, libre = true; const horsVerrou = [], P = g.G.PropertiesService.getScriptProperties();
g.G.LockService.getScriptLock = () => ({tryLock: () => { if (!libre) return false; verrou++; return true; }, releaseLock: () => { verrou--; }});
g.G.PropertiesService.getScriptProperties = () => ({...P, setProperty: (k, v) => { if (k === 'API_APPAREILS' && verrou !== 1) horsVerrou.push(k); P.setProperty(k, v); }});
const jl = g.entrer('Léa').jeton, ident = () => g.appel(K, 'socle.appareils').appareils, dernier = () => JSON.parse(g.props.API_APPAREILS)[g.executer('hacherApi_')(jl)].dernier;
const vieillir = () => { const a = JSON.parse(g.props.API_APPAREILS); Object.values(a).forEach(x => { x.dernier = 'vieux'; }); g.props.API_APPAREILS = JSON.stringify(a); Object.keys(g.cache).filter(k => k.startsWith('vu_')).forEach(k => delete g.cache[k]); };
vieillir(); libre = false;
ok(g.appel(jl, 'socle.messages').ok && dernier() === 'vieux', 'verrou occupé : l\'appel passe, la « dernière utilisation » attend');
libre = true;
ok(g.appel(jl, 'socle.messages').ok && dernier() !== 'vieux', 'verrou libre : « dernière utilisation » notée');
vieillir();
const pers = g.G.personneApi_; let fait = false, retrait;
g.G.personneApi_ = x => { if (!fait && x === 'Léa') { fait = true; retrait = g.appel(K, 'socle.appareil_retirer', {id: ident()[0].id, _ecriture: true}); g.executer('REQ_API = {details: [], debut: new Date()}'); } return pers(x); };
const pendant = g.appel(jl, 'socle.messages'); g.G.personneApi_ = pers;
ok(retrait.ok && !pendant.ok && ident()[0].actif === false && !g.appel(jl, 'socle.messages').ok, 'téléphone retiré pendant un de ses appels : il reste retiré');
g.appel(K, 'socle.personne_ecrire', {prenom: 'Léa', actif: false, _ecriture: true}); g.appel(K, 'socle.personne_ecrire', {prenom: 'Léa', actif: true, _ecriture: true});
ok(horsVerrou.length === 0 && verrou === 0, 'la liste des téléphones n\'est jamais écrite hors du verrou ; verrou toujours rendu');

/* auteur d'une saisie */
g = monde();
const jt = g.entrer('Tom').jeton, envoyer = d => g.appel(jt, 'messages.envoyer', {a: 'Kevin', texte: 'bonjour', _ecriture: true, ...d}), nb = () => (g.feuilles.Messages ? g.feuilles.Messages.d.length : 0);
ok(envoyer({_qui: 'Tom', _id: 'm1'}).ok && envoyer({_qui: 'THOM', _id: 'm2'}).ok && envoyer({_id: 'm3'}).ok, 'saisie au nom de la personne connectée (ou d\'un téléphone d\'avant, sans prénom) : acceptée');
const n0 = nb(); let r = envoyer({_qui: 'Léa', _id: 'm4'});
ok(!r.ok && /au nom de Léa/.test(r.erreur) && /connecté au nom de Tom/.test(r.erreur) && !r.reconnecter && nb() === n0, 'saisie au nom d\'une autre personne : refusée, rien d\'écrit : ' + r.erreur);
ok(!g.appel(K, 'tache', {id: 'refus', _qui: 'Léa'}).ok && !envoyer({_qui: {a: 1}, _id: 'm5'}).ok && nb() === n0, 'pareil sur le téléphone de Kevin, et avec un auteur illisible');
ok(envoyer({_qui: 'Tom', _id: 'm4'}).ok && nb() === n0 + 1, 'le refus n\'a pas marqué la saisie comme faite');

/* trop de téléphones */
g = monde();
const alertes = () => (g.feuilles.Alertes ? g.feuilles.Alertes.d.slice(1) : []), taille = () => Buffer.byteLength(g.props.API_APPAREILS || '');
let avant = 0, apres = 0, tout = true;
for (let i = 0; i < 45; i++) { tout = g.entrer('Tom').ok && tout; if (taille() < 0.69 * 9216) avant = Math.max(avant, alertes().length); }
apres = alertes();
ok(tout && avant === 0 && apres.length === 1 && apres[0][3] === 'kevin' && /Trop de téléphones enregistrés : préviens Claude/.test(apres[0][4]), 'au-dessus de 70 % : une seule alerte pour Kevin, rien avant, et les téléphones entrent toujours');
const msgs = g.feuilles.Messages.d.filter(m => /Trop de téléphones/.test(m[4]));   // lu dans l'onglet : le soir, Kevin ne le voit que le lendemain
ok(msgs.length === 1 && msgs[0][3] === 'kevin' && /^URGENT : /.test(msgs[0][4]) && g.executer('messageAffichableApi_')('Appli', msgs[0][4]), 'un message à Kevin, à lui seul, qui commence par « URGENT : » (sinon l\'appli le cache)');
g.G.alerteApi_ = () => { throw new Error('panne'); };
ok(g.entrer('Léa').ok, 'une panne de l\'alerte n\'empêche pas d\'entrer');

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
