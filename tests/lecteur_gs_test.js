/* Test du 2e lecteur de photo (v0.6.7) : apps-script/Lecteur.gs avec le VRAI Api.gs, Melangeuse.gs et Assistant.gs, dans les faux services
   Google (tests/faux_google.js) et un FAUX UrlFetchApp qui joue le rôle de Claude. Aucun appel réseau, aucune photo de la ferme.
   Il prouve que le serveur ne rend jamais un nombre douteux ; il ne dit RIEN de la qualité de lecture du vrai Claude.
   Usage : node tests/lecteur_gs_test.js */
'use strict';
const F = require('./faux_google');
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log('ECHEC ' + m); } };
const egal = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' : ' + JSON.stringify(a) + ' au lieu de ' + JSON.stringify(b));

const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Assistant.gs', 'apps-script/Melangeuse.gs', 'apps-script/Lecteur.gs']), G = g.G;
const CLE = 'sk-ant-api03-FAUX' + 'x'.repeat(40) + '-test';   // fausse clé de test
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', T = 'CLETOM00000000000001', V = 'CLEVITA0000000000001', X = 'CLEXAVIER00000000001';
g.props.ANTHROPIC_API_KEY = CLE;
g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'salarie', actif: true}, [T]: {prenom: 'Tom', role: 'chauffeur', actif: true},
  [V]: {prenom: 'Vita', role: 'nutritionniste', actif: true}, [X]: {prenom: 'Xavier', role: 'salarie', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa'}, {prenom: 'Tom', role: 'chauffeur'}, {prenom: 'Vita', role: 'nutritionniste'}, {prenom: 'Xavier'}]);
const reglage = (c, v) => g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ${JSON.stringify(c)}, ${JSON.stringify(String(v))}, "", "")`);
reglage('acces.semaine_test', 'non');
/* ce que tests/faux_google.js n'a pas : getProperties, un verrou qu'on peut occuper, l'heure qui avance */
const ps = G.PropertiesService.getScriptProperties();
G.PropertiesService.getScriptProperties = () => ({...ps, getProperties: () => ({...g.props})});
let verrouPris = false, verrous = 0, tenu = false;
G.LockService.getScriptLock = () => ({tryLock: () => { verrous++; if (verrouPris) return false; tenu = true; return true; }, releaseLock: () => { tenu = false; }});
g.executer('var AVANCE = 0; (function () { var vrai = Date.now; Date.now = function () { return vrai.call(Date) + AVANCE; }; })();');

/* une image vide avec un vrai en-tête JPEG (largeur, hauteur) */
const jpeg = (l, h, marque = 0) => { const b = Buffer.alloc(400, marque); Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16]).copy(b); Buffer.from([0xFF, 0xC0, 0, 17, 8, h >> 8, h & 255, l >> 8, l & 255, 3]).copy(b, 20); return b.toString('base64'); };
const PHOTO = {base64: jpeg(1200, 1600), type: 'image/jpeg', largeur: 1200, hauteur: 1600};
const JETONS = Math.ceil(1200 / 28) * Math.ceil(1600 / 28);

const appels = []; let scenario;
const reponse = (code, corps) => ({getResponseCode: () => code, getContentText: () => typeof corps === 'string' ? corps : JSON.stringify(corps)});
const claude = (t, o = {}) => reponse(200, {stop_reason: o.stop || 'end_turn', content: [{type: 'thinking', thinking: 'je vois 999'}, {type: 'text', text: typeof t === 'string' ? t : JSON.stringify(t)}],
  ...(o.sansUsage ? {} : {usage: {input_tokens: 3000, output_tokens: 100}})});
G.UrlFetchApp = {fetch: (url, opts) => { ok(!tenu, 'le verrou général n\'est pas tenu pendant l\'appel à Claude'); appels.push({url, opts}); return scenario(url, opts); }};
const lu = (nombre, plus = {}) => ({ecran: true, chiffres: String(nombre).split(''), nombre: String(nombre), complet: true, moins: false, point: false, doute: false, ...plus});
const propre = () => { delete g.cache.assistant_pause; delete g.cache.lecteur_pause; g.executer('AVANCE = 0'); };
const lire = (d = {}, cle = T) => { propre(); return g.appel(cle, 'melangeuse.lire', {photo: PHOTO, ...d}); };
const usage = () => Object.values(JSON.parse(g.props.ASSISTANT_USAGE || '{}'))[0] || {appels: 0, echecs: 0, entree: 0, sortie: 0, dollars: 0};
const photos = () => (Object.values(JSON.parse(g.props.LECTEUR_USAGE || '{}'))[0] || {photos: 0}).photos;

/* ---------- 1. une lecture nette, et la requête ---------- */
scenario = () => claude(lu(395));
let r = lire({cible: 777123, prevu: 777123, attendu: 777123, aliment: 'ORGETEST'});
ok(r.ok && r.nombre === 395 && r.complet === true && r.negatif === false && !('raison' in r), 'lecture nette : ' + JSON.stringify(r));
const o0 = appels[0].opts, c0 = JSON.parse(o0.payload);
ok(appels[0].url === 'https://api.anthropic.com/v1/messages' && o0.headers['x-api-key'] === CLE && o0.headers['anthropic-version'] === '2023-06-01' && o0.muteHttpExceptions === true, 'même adresse et mêmes en-têtes que l\'assistant');
egal(c0.messages[0].content[0], {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: PHOTO.base64}}, 'bloc image de la doc');
ok(c0.messages[0].content[1].type === 'text' && c0.messages[0].content.length === 2, 'l\'image d\'abord, puis la consigne');
egal(Object.keys(c0).sort(), ['max_tokens', 'messages', 'model', 'output_config'], 'rien d\'autre dans la requête');
ok(c0.model === 'claude-haiku-5-5' && c0.output_config.effort === 'low', 'modèle le moins cher par défaut');
ok(!/777123|ORGETEST|Tom/.test(o0.payload), 'le poids prévu, l\'aliment et le prénom ne partent jamais à Claude, même envoyés par erreur');
ok(o0.timeoutSeconds >= 1 && o0.timeoutSeconds <= 6, 'l\'appel est limité à ' + o0.timeoutSeconds + ' s');
ok(lire().nombre === 395 && (scenario = () => claude('```json\n' + JSON.stringify(lu(0)) + '\n```'), lire().nombre === 0), 'zéro affiché = 0, pas null ; ``` acceptés comme pour l\'assistant');
scenario = () => claude(lu(10385)); ok(lire().nombre === 10385, 'cinq chiffres');

/* ---------- 2. réponses piégées : jamais de nombre ---------- */
const J = JSON.stringify;
const pieges = {
  'texte avant': 'Je lis 395 : ' + J(lu(395)), 'texte après': J(lu(395)) + ' kg', 'nombre seul': '395', 'phrase': 'La balance affiche 395 kg.',
  'deux objets': J(lu(395)) + '\n' + J(lu(895)), 'deux nombres': lu(395, {nombre: '395 895'}), 'liste': [lu(395)], 'nombre écrit deux fois': J(lu(395)).replace('}', ',"nombre":"895"}'),
  'champ en trop': lu(395, {autre: '895'}), 'champ absent': (() => { const x = lu(395); delete x.doute; return x; })(),
  'chiffres ≠ nombre': lu(395, {chiffres: ['8', '9', '5']}), 'chiffre perdu': lu(395, {chiffres: ['3', '9', '5', '0']}), 'chiffres en nombres': lu(395, {chiffres: [3, 9, 5]}), 'chiffres absents': lu(395, {chiffres: '395'}),
  '-910': lu('-910'), '-910 et moins': lu(910, {moins: true}), '−910 (vrai signe)': lu('−910'), '- 910': lu('- 910'), '87,0': lu('87,0'), '87.0': lu('87.0'), '87.0 en nombre': J(lu(870)).replace('"870"', '87.0'), 'point dit': lu(870, {point: true}),
  'nombre pas en texte': J(lu(395)).replace('"395"', '395'), 'rien': '', 'null': 'null', 'objet vide': '{}', 'rien de lisible': lu('', {ecran: false, chiffres: [], complet: false}),
  'coupé': lu(695, {complet: false}), 'coupé (texte)': lu(695, {complet: 'true'}), 'doute': lu(395, {doute: true}), 'doute null': lu(395, {doute: null}), 'écran éteint': lu(395, {ecran: false}),
  '0395': lu('0395'), '1 395': lu('1 395'), '39?': lu('39?'), '3.95e2': lu('3.95e2'), 'pas un multiple de 5': lu(393), 'plus de 20 000': lu(20005), 'six chiffres': lu(103850), 'chiffres d\'un autre alphabet': lu('٣٩٥'),
  'JSON cassé': J(lu(395)).slice(0, -1)
};
for (const [nom, t] of Object.entries(pieges)) { scenario = () => claude(t); r = lire(); ok(r.ok && r.nombre === null && typeof r.raison === 'string', 'piège « ' + nom + ' » → null : ' + J(r)); }
scenario = () => claude(lu('-910')); ok(lire().negatif === true, 'signe moins signalé');
scenario = () => claude(lu(910, {moins: true})); r = lire(); ok(r.negatif === true && r.nombre === null, 'moins dit à part : signalé');
scenario = () => claude(lu(695, {complet: false})); ok(lire().complet === false, 'écran coupé signalé');
scenario = () => claude(lu(395), {stop: 'max_tokens'}); ok(lire().nombre === null, 'réponse coupée (max_tokens) → null');
scenario = () => claude(lu(395), {stop: 'refusal'}); ok(lire().nombre === null, 'refus du modèle → null');
for (const corps of ['<html>', '', '[]', 'null', '{"content":"395"}', '{"content":[null,{"type":"text","text":395}],"stop_reason":"end_turn"}']) { scenario = () => reponse(200, corps); r = lire(); ok(r.ok && r.nombre === null, 'corps cassé ' + corps + ' → null'); }

/* ---------- 3. pannes et délai ---------- */
for (const [code, type] of [[529, 'overloaded_error'], [500, 'api_error'], [429, 'rate_limit_error'], [401, 'authentication_error'], [400, 'invalid_request_error']]) {
  scenario = () => reponse(code, {error: {type, message: 'refus ' + CLE}}); r = lire(); ok(r.ok && r.nombre === null, 'erreur ' + code + ' → null, sans erreur pour le chauffeur');
  const av = appels.length; r = g.appel(T, 'melangeuse.lire', {photo: PHOTO}); ok(r.nombre === null && appels.length === av, 'après une erreur ' + code + ' : courte pause, pas de nouvel appel');
  ok(!!g.cache.assistant_pause === (code === 401), 'erreur ' + code + ' : l\'assistant n\'est mis en pause que si la clé est refusée');
}
scenario = () => { throw new Error('DNS error'); }; ok(lire().nombre === null, 'pas de réseau → null');
scenario = () => { g.executer('AVANCE = 6000'); throw new Error('Timeout'); }; r = lire(); ok(r.nombre === null && r.raison === 'delai', 'délai dépassé → null');
ok(!g.cache.lecteur_pause, 'une réponse lente ne bloque pas la photo suivante');
let avU = usage(); scenario = () => { g.executer('AVANCE = 9000'); return claude(lu(395)); }; r = lire();
ok(r.nombre === null && r.raison === 'delai' && usage().appels === avU.appels + 1 && usage().entree === avU.entree + 3000, 'bonne réponse arrivée après 8 s → null, mais comptée');
scenario = () => claude(lu(395));
for (const [nom, p] of [['absente', null], ['vide', {base64: ''}], ['pas une image', {base64: 'A'.repeat(400)}], ['trop petite', {base64: jpeg(150, 600)}], ['trop lourde', {base64: '/9j/' + 'A'.repeat(6000001)}]]) {
  const av = appels.length; r = lire({photo: p}); ok(r.ok && r.nombre === null && appels.length === av, 'photo ' + nom + ' → null, rien n\'est appelé'); }
reglage('melangeuse.lecteur2', 'non'); let av = appels.length; r = lire(); ok(r.nombre === null && r.raison === 'arrete' && appels.length === av, 'réglage melangeuse.lecteur2 = non : coupé'); reglage('melangeuse.lecteur2', 'oui');
delete g.props.ANTHROPIC_API_KEY; r = lire(); ok(r.nombre === null && appels.length === av, 'pas de clé → null'); g.props.ANTHROPIC_API_KEY = CLE;
ok(lire({}, V).ok === false, 'nutritionniste : refusé'); ok(lire({}, L).nombre === 395, 'salarié : permis');

/* ---------- 4. coût ---------- */
delete g.props.ASSISTANT_USAGE; delete g.props.LECTEUR_USAGE;
lire(); let u = usage();
ok(u.appels === 1 && u.echecs === 0 && u.entree === 3000 && u.sortie === 100 && Math.abs(u.dollars - (3000 * 0.10 + 100 * 0.50) / 1e6) < 1e-12, 'une lecture = un appel compté, au tarif Haiku');
r = g.appel(K, 'assistant.cout'); ok(r.appels === 1 && r.jetons_entree === 3000 && r.dollars > 0, 'assistant.cout : le total du mois contient la lecture');
reglage('melangeuse.lecteur_modele', 'claude-sonnet-5-6'); lire(); let d = usage().dollars - u.dollars;
ok(JSON.parse(appels[appels.length - 1].opts.payload).model === 'claude-sonnet-5-6' && Math.abs(d - (3000 * 2 + 100 * 10) / 1e6) < 1e-12, 'réglage Sonnet : compté au tarif Sonnet');
reglage('melangeuse.lecteur_modele', 'modele-inconnu'); lire(); ok(JSON.parse(appels[appels.length - 1].opts.payload).model === 'claude-haiku-5-5', 'modèle sans tarif connu : le défaut'); reglage('melangeuse.lecteur_modele', '');
u = usage(); scenario = () => claude('rien', {sansUsage: true}); lire(); ok(usage().entree - u.entree >= JETONS && usage().echecs === u.echecs + 1, 'réponse sans compte de jetons : comptée d\'après la taille de l\'image (' + JETONS + ' et plus)');
u = usage(); scenario = () => reponse(529, {}); lire(); ok(usage().appels === u.appels + 1 && usage().dollars === u.dollars, 'erreur 529 : un appel, sans coût');
scenario = () => claude(lu(395));
u = usage(); let ph = photos(); verrouPris = true; r = lire(); ok(r.nombre === 395 && usage().appels === u.appels, 'verrou occupé : la lecture est rendue quand même');
ok(g.executer('lecteurPhotosMois_()') === ph + 1, 'le compte en attente entre déjà dans le plafond');
verrouPris = false; lire(); ok(usage().appels === u.appels + 2 && photos() === ph + 2 && !Object.keys(g.props).some(k => /^LECTEUR_ATTENTE_/.test(k)), 'puis versé une seule fois');

/* ---------- 5. plafond ---------- */
reglage('melangeuse.lecteur_max_mois', photos() + 1);
ok(lire().nombre === 395, 'dernière photo sous le plafond'); av = appels.length; r = lire();
ok(r.nombre === null && r.plafond === true && appels.length === av, 'au-delà : null, plafond: true, rien n\'est appelé');
reglage('melangeuse.lecteur_max_mois', 'n\'importe quoi'); ok(g.executer('lecteurPlafond_()') === 1500, 'réglage illisible : 1 500'); reglage('melangeuse.lecteur_max_mois', '');

/* ---------- 6. contrôle d'un chargement ---------- */
const parPhoto = {};
const photo = (marque, rep) => { const b = jpeg(1200, 1600, marque); parPhoto[b] = rep; return {base64: b, type: 'image/jpeg'}; };
scenario = (url, o) => { const x = parPhoto[JSON.parse(o.payload).messages[0].content[0].source.data]; return typeof x === 'function' ? x() : claude(x); };
let ids = 0;
const saisie = (action, x) => { const q = g.appel(T, action, {_ecriture: true, _id: 's' + (++ids), tournee: 'VL1', cible: x.net, code: 'A1', aliment: 'Aliment test', lecture: 'net', ...x}); ok(q.ok, action + ' : ' + q.erreur); };
const CH = 'VL1_test';
saisie('melangeuse.pesee', {id: CH, ordre: 1, net: 395, saisi: 395, photo: photo(1, lu(395))});                       // accord
saisie('melangeuse.pesee', {id: CH, ordre: 2, net: 235, saisi: 235, photo: photo(2, lu(285))});                       // désaccord
saisie('melangeuse.pesee', {id: CH, ordre: 3, net: 500, saisi: 500, photo: photo(3, lu(500, {doute: true}))});        // pas lu : pas un désaccord
saisie('melangeuse.pesee', {id: CH, ordre: 4, net: 600, saisi: 600, raison: 'sans photo'});                           // pas de photo
saisie('melangeuse.pesee', {id: CH, ordre: 5, net: 100, saisi: 100, photo: photo(5, lu(700))});                       // corrigée à 700 : accord
saisie('melangeuse.corriger', {id: CH, ordre: 5, n: 1, net: 700, saisi: 700});
saisie('melangeuse.pesee', {id: CH, ordre: 6, net: 800, saisi: 800, photo: photo(6, lu(900))});                       // annulée : pas relue
saisie('melangeuse.corriger', {id: CH, ordre: 6, n: 1, annule: true});
saisie('melangeuse.pesee', {id: CH, ordre: 7, net: 105, saisi: 805, lecture: 'total', photo: photo(7, lu(805))});     // l'écran montrait le total
saisie('melangeuse.pesee', {id: CH + 'x', ordre: 1, net: 50, saisi: 50, photo: photo(8, lu(55))});                    // autre chargement
const image = () => J(g.feuilles.Chargements.d);
const avant = image(), onglets = Object.keys(g.feuilles).filter(k => k !== 'Journal appli').reduce((a, k) => ({...a, [k]: J(g.feuilles[k].d)}), {});
propre(); av = appels.length; u = usage(); verrous = 0;
r = g.appel(T, 'melangeuse.controler', {id: CH, _ecriture: true, _id: 'ctrl1'});
ok(r.ok && r.relues === 4 && r.pas_lues === 1 && r.restent === 0, 'contrôle : 4 relues, 1 pas lue : ' + J(r));
egal(r.desaccords, [{ordre: 2, retenu: 235, relu: 285}], 'un seul désaccord, au format du contrat');
ok(appels.length - av === 5 && usage().appels - u.appels === 5, 'un appel et un compte par photo');
ok(image() === avant, 'Chargements : aucune case changée');
Object.keys(onglets).forEach(k => ok(J(g.feuilles[k].d) === onglets[k], 'onglet « ' + k + ' » pas touché'));
ok(g.feuilles.Lectures_balance.d.length === 6, 'relectures notées dans Lectures_balance');
propre(); av = appels.length; r = g.appel(T, 'melangeuse.controler', {id: CH}); ok(r.relues === 4 && r.desaccords.length === 1 && appels.length === av, 'contrôle refait : même réponse, rien n\'est repayé');
saisie('melangeuse.corriger', {id: CH, ordre: 2, n: 1, net: 285, saisi: 285}); r = g.appel(T, 'melangeuse.controler', {id: CH}); ok(r.desaccords.length === 0 && appels.length === av, 'poids corrigé par le chauffeur : plus de désaccord');
r = g.appel(T, 'melangeuse.controler', {id: 'INCONNU'}); ok(r.ok && r.relues === 0 && r.desaccords.length === 0, 'chargement inconnu : rien');
ok(g.appel(T, 'melangeuse.controler', {}).ok === false && g.appel(V, 'melangeuse.controler', {id: CH}).ok === false, 'sans id, ou nutritionniste : refusé');
/* panne au milieu : la suite reste à relire ; photo disparue de Drive : pas lue */
const CP = 'VL1_panne'; let enPanne = true;
saisie('melangeuse.pesee', {id: CP, ordre: 1, net: 400, saisi: 400, photo: photo(11, lu(400))});
saisie('melangeuse.pesee', {id: CP, ordre: 2, net: 410, saisi: 410, photo: photo(12, () => enPanne ? reponse(529, {}) : claude(lu(410)))});
saisie('melangeuse.pesee', {id: CP, ordre: 3, net: 420, saisi: 420, photo: photo(13, lu(420))});
propre(); av = appels.length; r = g.appel(T, 'melangeuse.controler', {id: CP}); ok(r.relues === 1 && r.restent === 2 && appels.length - av === 2, 'panne : on s\'arrête, 2 restent');
enPanne = false; propre(); r = g.appel(T, 'melangeuse.controler', {id: CP}); ok(r.relues === 3 && r.restent === 0 && appels.length - av === 4, 'plus tard : seulement celles qui restaient');
const CD = 'VL1_perdue'; saisie('melangeuse.pesee', {id: CD, ordre: 1, net: 400, saisi: 400, photo: photo(14, lu(400))});
g.drive.fichiers[g.feuilles.Chargements.d[g.feuilles.Chargements.d.length - 1][g.executer('MEL_ENT_CHARG').indexOf('photo')]] = {getBytes: () => { throw new Error('fichier supprimé'); }};
r = g.appel(T, 'melangeuse.controler', {id: CD}); ok(r.ok && r.relues === 0 && r.pas_lues === 1, 'photo disparue de Drive : pas lue');
const CL = 'VL1_long'; for (let i = 1; i <= 3; i++) saisie('melangeuse.pesee', {id: CL, ordre: i, net: 5 * i, saisi: 5 * i, photo: photo(20 + i, () => { g.executer('AVANCE += 18000'); return claude(lu(5 * i)); })});
propre(); r = g.appel(T, 'melangeuse.controler', {id: CL}); ok(r.relues === 2 && r.restent === 1, 'trop long : on rend ce qui est fait avant les 60 s du téléphone : ' + J(r));

/* ---------- 7. banc : Kevin seul, des comptes seulement ---------- */
propre(); av = appels.length;
[L, T, X, V].forEach(c => ok(g.appel(c, 'melangeuse.banc', {n: 5}).ok === false, 'banc refusé à un autre que Kevin')); ok(appels.length === av, 'banc refusé : rien n\'est appelé');
r = g.appel(K, 'melangeuse.banc', {n: 100});
egal([r.photos, r.justes, r.pas_lues, r.differentes, r.restent, r.trop_lentes], [13, 10, 2, 1, 0, 3], 'banc : photos, justes, pas lues, différentes, restent, trop lentes');
ok(Object.keys(r).every(k => ['ok', 'version', 'versions', 'lecteur'].includes(k) || typeof r[k] === 'number'), 'banc : des comptes seulement');
ok(g.appel(K, 'melangeuse.banc', {n: 3}).photos === 3 && g.appel(K, 'melangeuse.banc').photos === 13, 'n choisi, 20 au plus par défaut');
ok(image().startsWith(avant.slice(0, -1)), 'Chargements : les anciennes lignes n\'ont jamais bougé');

/* ---------- 8. la clé nulle part ---------- */
scenario = () => reponse(500, {error: {type: 'erreur ' + CLE, message: 'panne ' + CLE}}); propre(); r = g.appel(T, 'melangeuse.lire', {photo: photo(40, null)});
ok(!J(r).includes('sk-ant-') && /erreur 500/.test(J(g.journal())), 'erreur dont le type contient la clé : notée au journal, sans la clé');
const {ANTHROPIC_API_KEY, ...autres} = g.props;
ok(!(J(autres) + J(g.cache) + J(Object.values(g.feuilles).map(f => f.d)) + J(g.journal())).includes('sk-ant-'), 'la clé n\'est dans aucun onglet, journal, cache ou autre propriété');

console.log(`lecteur_gs_test : ${n - ko} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
