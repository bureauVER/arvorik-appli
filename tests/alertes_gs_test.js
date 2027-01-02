/* v0.7.3, contrat § C : Push.gs (signature VAPID, abonnements, envois). VRAIS .gs sur les faux services Google ; clés, personnes et codes INVENTÉS.
   La signature est vérifiée par node:crypto (indépendant) et par le vecteur de la RFC 6979 (A.2.5). Usage : node tests/alertes_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const crypto = require('crypto'), vm = require('vm'), F = require('./faux_google');
let ko = 0, n = 0;
const dire = (c, m) => { n++; if (!c) ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const b64 = s => Buffer.from(s, 'base64url');

const g = F.creer({colonnes: 26}), G = g.G;
/* ce que Google a et que le faux n'a pas encore */
const signes = b => Array.from(b).map(x => x > 127 ? x - 256 : x);
G.Utilities.computeHmacSha256Signature = (v, k) => signes(crypto.createHmac('sha256', Buffer.from(k.map(x => x & 255))).update(Buffer.from(v.map(x => x & 255))).digest());
let partis = [], statuts = {}, casse = false;
const rep = q => { partis.push(q); return {getResponseCode: () => statuts[q.url] || 201, getContentText: () => ''}; };
G.UrlFetchApp = {fetch: (u, o) => { if (casse) throw new Error('réseau'); return rep(Object.assign({url: u}, o)); }, fetchAll: l => { if (casse) throw new Error('réseau'); return l.map(rep); }};
let heure = '2027-01-05T08:00:00', decalage = 0;
const V = vm.runInContext('Date', G), base = () => new Date(heure).getTime() + decalage, D = function (...a) { return a.length ? new V(...a) : new V(base()); };
D.prototype = V.prototype; D.now = base; D.parse = V.parse; D.UTC = V.UTC; G.Date = D;
const aller = h => { heure = h; decalage = 0; }, attendre = s => { decalage += s * 1000; };

['apps-script/Api.gs', 'apps-script/Push.gs'].forEach(f => g.charger([f]));
/* coderation_ (CodeRation.gs, autre ordre) : imité */
let decision = 'A', code = 'K7M4';
G.coderation_ = () => ({code, decision});
g.props.API_CLES = JSON.stringify({KEVINTESTANCIENLIEN1: {prenom: 'Kevin', role: 'kevin', actif: true}, LEATESTANCIENLIEN01: {prenom: 'Léa', role: 'chauffeur', actif: true},
  TOMTESTANCIENLIEN01: {prenom: 'Tom', role: 'salarie', actif: true}, NUTRITESTLIEN000001: {prenom: 'Nora', role: 'nutritionniste', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Tom', role: 'salarie'}, {prenom: 'Nora', role: 'nutritionniste'}]);
g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'acces.semaine_test', 'non', '', 'test');
const K = 'KEVINTESTANCIENLIEN1', L = 'LEATESTANCIENLIEN01', T = 'TOMTESTANCIENLIEN01', N = 'NUTRITESTLIEN000001';
const rendus = [], appel = (c, a, d) => { const r = g.appel(c, a, d); rendus.push(JSON.stringify(r)); return r; };

/* ---------- 1. courbe et signature ---------- */
const S = g.executer('push_signer_'), B = g.executer('BigInt'), fois = g.executer('push_fois_g_');
const x = B('0xC9AFA9D845BA75166B5C215767B1D6934E50C3DB36E89B127B8A622B120F6721');
const sig = Buffer.from(S(x, 'sample')).toString('hex').toUpperCase();
dire(sig === 'EFD48B2AACB6A8FD1140DD9CD45E81D69D2C877B56AAF991C34D0EA84EAF3716' + 'F7CB1C942D657C41D436C7A1B6E29F65F3E900DBB9AFF4064DC4AB2F843ACDA8', 'vecteur RFC 6979 (P-256, SHA-256, « sample ») : r et s exacts');
let juste = 0, points = 0;
for (let i = 0; i < 40; i++) {
  const e = crypto.createECDH('prime256v1'); e.generateKeys();
  const pub = e.getPublicKey(), d = B('0x' + e.getPrivateKey('hex')), Q = fois(d);
  if (pub.toString('hex') === '04' + Q.x.toString(16).padStart(64, '0') + Q.y.toString(16).padStart(64, '0')) points++;
  const msg = 'essai.' + i + '.' + crypto.randomBytes(20).toString('hex');
  const cle = crypto.createPublicKey({key: {kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url')}, format: 'jwk'});
  if (crypto.verify('sha256', Buffer.from(msg), {key: cle, dsaEncoding: 'ieee-p1363'}, Buffer.from(S(d, msg)))) juste++;
}
dire(points === 40, points + ' / 40 clés publiques égales à celles de node:crypto');
dire(juste === 40, juste + ' / 40 signatures acceptées par node:crypto');

/* ---------- 2. abonnements et droits ---------- */
const E1 = 'https://fcm.googleapis.com/fcm/send/TEL-LEA', E2 = 'https://web.push.apple.com/TEL-TOM', E3 = 'https://updates.push.services.mozilla.com/wpush/v2/TEL-KEVIN';
let r = appel(L, 'alertes.cle');
const pub = r.cle;
dire(r.ok && b64(pub).length === 65 && b64(pub)[0] === 4, 'alertes.cle : clé publique de 65 octets');
dire(appel(K, 'alertes.cle').cle === pub, 'la même clé pour tout le monde, une seule fois fabriquée');
dire(!appel(N, 'alertes.cle').ok, 'nutritionniste : refusé');
['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.exemple.invalid/x', 'https://exemple.invalid/x', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x',
  'https://exemple.invalid\\@fcm.googleapis.com/x', 'https://push.apple.com.invalid/x', ''].forEach(u => dire(!appel(L, 'alertes.abonner', {endpoint: u, _ecriture: true}).ok, 'adresse refusée : ' + JSON.stringify(u)));
dire(g.executer('push_origine_')('https://db5p.notify.windows.com/w/?token=a%2fb') === 'https://db5p.notify.windows.com', 'adresse Windows acceptée');
[[L, E1], [T, E2], [K, E3]].forEach(([c, ep]) => dire(appel(c, 'alertes.abonner', {endpoint: ep, appareil: 'Essai', _ecriture: true}).ok, 'abonné : ' + ep.split('/')[2]));
appel(L, 'alertes.abonner', {endpoint: E1, _ecriture: true});
dire(g.executer('push_ids_()').length === 3, 'réabonnement du même téléphone : pas de doublon');

/* ---------- 3. quand envoyer ---------- */
const verif = a => { partis = []; return g.executer('push_verifier_')(a); };
verif('Kevin'); dire(partis.length === 0, 'rien n\'a changé : rien');
decision = 'B'; r = verif('Kevin');
dire(partis.length === 2 && r.envoyes === 2 && !partis.some(q => q.url === E3), 'ration changée par Kevin : Léa et Tom prévenus, pas Kevin');
const q = partis[0], h = q.headers;
dire(q.method === 'post' && q.payload === '' && q.muteHttpExceptions === true && h.TTL === '14400' && h.Urgency === 'high' && !('Content-Length' in h), 'demande : POST vide, TTL, Urgency: high, erreurs muettes');
const verifierJwt = d => {
  const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(d.headers.Authorization); if (!m || m[4] !== pub) return 'en-tête';
  const t = JSON.parse(b64(m[1])), c = JSON.parse(b64(m[2])), p = b64(pub);
  const cle = crypto.createPublicKey({key: {kty: 'EC', crv: 'P-256', x: p.subarray(1, 33).toString('base64url'), y: p.subarray(33).toString('base64url')}, format: 'jwk'});
  if (t.alg !== 'ES256' || t.typ !== 'JWT') return 'tête';
  if (c.aud !== new URL(d.url).origin) return 'aud';
  const reste = c.exp - Math.floor(base() / 1000); if (!(reste > 3600 && reste <= 43200)) return 'exp ' + reste;
  if (!/^https:\/\/.+github\.io\/arvorik-appli\/$/.test(c.sub)) return 'sub';
  return crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), {key: cle, dsaEncoding: 'ieee-p1363'}, b64(m[3])) ? '' : 'signature';
};
dire(partis.every(d => verifierJwt(d) === ''), 'jeton VAPID : signature, aud = origine, exp ≤ 12 h, sub https (' + partis.map(verifierJwt).join('/') + ')');
verif('Kevin'); dire(partis.length === 0, 'même décision : jamais deux fois');
attendre(30); decision = 'C'; verif('Kevin'); dire(partis.length === 2, '2e changement dans les 2 min : part');
attendre(30); decision = 'D'; r = verif('Kevin'); dire(partis.length === 0 && r.attente, '3e dans les 2 min : attend');
attendre(20); decision = 'E'; verif('Kevin'); dire(partis.length === 0, '4e dans les 2 min : attend');
attendre(200); verif(); dire(partis.length === 2 && !partis.some(d => d.url === E3), 'relevé suivant : un seul envoi pour les changements regroupés, toujours pas à Kevin');
attendre(200); decision = 'F'; verif(); dire(partis.length === 3, 'changé à la main (relevé, sans auteur) : tout le monde');
aller('2027-01-05T22:10:00'); decision = 'G'; verif('Kevin'); dire(partis.length === 0, 'après 22 h : rien');
aller('2027-01-06T08:00:00'); decision = 'H'; verif('Kevin'); dire(partis.length === 0, '1re fois du jour : noté sans envoyer');
aller('2027-01-06T08:10:00'); decision = 'I'; verif('Kevin'); dire(partis.length === 2, 'puis un changement : part');
aller('2027-01-07T04:00:00'); decision = 'J'; verif(); aller('2027-01-07T05:01:00'); decision = 'K'; verif('Kevin'); dire(partis.length === 2, 'point noté la nuit : le changement de 5 h part');
statuts[E1] = 410; attendre(300); decision = 'L'; verif('Kevin'); dire(partis.length === 2 && g.executer('push_ids_()').length === 2, '410 : l\'abonnement est retiré');
statuts = {}; casse = true; attendre(300); decision = 'M'; r = verif('Kevin'); dire(r && !r.erreur && g.executer('push_ids_()').length === 2, 'service d\'envoi en panne : pas d\'erreur, rien retiré'); casse = false;
const vraie = G.coderation_; G.coderation_ = () => { throw new Error('feuille illisible'); };
dire(verif('Kevin').erreur === true, 'coderation_ en panne : avalé');
let jete = false; try { g.executer('push_apresEcriture_')({prenom: 'Kevin'}, 'melangeuse.commander'); } catch (e) { jete = true; } dire(!jete, 'push_apresEcriture_ ne jette jamais');
G.coderation_ = vraie; attendre(300); decision = 'N';
partis = []; g.executer('push_apresEcriture_')({prenom: 'Kevin'}, 'melangeuse.pesee'); dire(partis.length === 0, 'une pesée ne déclenche rien');
g.executer('push_apresEcriture_')({prenom: 'Kevin'}, 'melangeuse.commander_jour'); dire(partis.length === 1, 'une commande déclenche');
g.executer('ecrireDroitApi_')('Tom', 'melangeuse', false); attendre(300); decision = 'O'; verif('Kevin'); dire(partis.length === 0, 'droit mélangeuse retiré : plus prévenu');
g.executer('ecrireDroitApi_')('Tom', 'melangeuse', null);

/* ---------- 4. essai, code, couper ---------- */
partis = []; r = appel(T, 'alertes.essai', {endpoint: E2});
dire(r.ok && r.envoye && r.statut === 201 && partis.length === 1, 'essai : un envoi à ce téléphone');
r = appel(T, 'alertes.code', {endpoint: E2}); dire(r.code === 'K7M4' && r.essai === true, 'alertes.code après l\'essai : code et « essai »');
dire(appel(T, 'alertes.code', {endpoint: E2}).essai === undefined, 'la fois suivante : plus « essai »');
dire(!appel(L, 'alertes.essai', {endpoint: E2}).ok, 'essai sur le téléphone d\'un autre : refusé');
appel(L, 'alertes.couper', {endpoint: E2, _ecriture: true}); dire(g.executer('push_ids_()').length === 2, 'couper le téléphone d\'un autre : rien');
appel(T, 'alertes.couper', {endpoint: E2, _ecriture: true}); dire(g.executer('push_ids_()').length === 1, 'couper le sien : retiré');
for (let i = 0; i < 29; i++) appel(L, 'alertes.abonner', {endpoint: E1 + i, _ecriture: true});
dire(!appel(L, 'alertes.abonner', {endpoint: E1 + 'de-trop', _ecriture: true}).ok && g.executer('push_ids_()').length === 30, '30 abonnements au plus');
dire(Object.keys(g.props).every(k => g.props[k].length < 9000), 'aucune propriété ne dépasse 9 Ko');

/* ---------- 5. la clé privée ne sort jamais ---------- */
const d = JSON.parse(g.props.PUSH_VAPID).d, formes = [d, Buffer.from(d.padStart(64, '0'), 'hex').toString('base64url')];
const partout = rendus.join('') + JSON.stringify(g.journal()) + JSON.stringify(Object.values(g.feuilles || {}).map(s => s.d)) + JSON.stringify(partis);
dire(!formes.some(f => partout.includes(f)), 'clé privée absente des réponses, du journal, de la base et des demandes');
dire(!JSON.stringify(g.journal()).includes('/fcm/send/'), 'adresses des téléphones absentes du journal');

const t0 = process.hrtime.bigint(); for (let i = 0; i < 20; i++) S(x, 'temps' + i);
const ms = Number(process.hrtime.bigint() - t0) / 20e6;
dire(ms < 300, 'une signature : ' + ms.toFixed(1) + ' ms sous Node (Apps Script : pas mesuré)');
console.log(`\n${n - ko} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
