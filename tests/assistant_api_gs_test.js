/* Test de l'assistant par l'API (v0.6.1, lot e) : apps-script/Assistant.gs (assistant.note, .notes, .relire, .decider, .cout)
   avec le VRAI Api.gs, Sante.gs, Sante6Noyau.gs et Sante6.gs, dans les faux services Google (tests/faux_google.js) et un FAUX
   UrlFetchApp qui joue le rôle de l'API d'Anthropic (aucun appel réseau). Données INVENTÉES (vaches 66xx, 99xx ; clé fausse).
   Vérifie : la requête (adresse, en-têtes, modèle, max_tokens, rien d'autre que la note et la vache), la réponse correcte avec
   réflexion avant le texte, JSON invalide, 401, 429, 529, pas de clé, pas de réseau → en_attente (note gardée, salarié pas bloqué),
   « 6643 réforme elle part lundi » → réforme + lundi suivant + alertes coupées + diagnostic arrêté + Kevin et Xavier prévenus,
   « couchée, ne mange plus » → grave (même si Claude dit autre chose, même sans Claude), délai viande bloquant ou pas,
   réécriture qui ajoute un produit, une dose ou un diagnostic → refusée, date fausse → refusée, droits, renvoi de la file,
   relecture (une fois, arrêt à la première panne), décision de Kevin, coût du mois, état des vaches dans la liste santé,
   et la CLÉ dans aucune réponse, aucun onglet, aucun journal, aucun cache, aucune sortie console.
   Usage : node tests/assistant_api_gs_test.js */
'use strict';
const F = require('./faux_google');
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log('ECHEC ' + m); } };

const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs', 'apps-script/Assistant.gs']);
const G = g.G;
const CLE = 'sk-ant-api03-FAUXFAUXFAUX' + 'x'.repeat(40) + '-test';   // fausse clé de test
g.props.ANTHROPIC_API_KEY = CLE;
g.props.API_CLES = JSON.stringify({
  CLEKEVIN000000000001: {prenom: 'Kevin', role: 'kevin', actif: true},
  CLELEA00000000000001: {prenom: 'Léa', role: 'salarie', actif: true},
  CLEXAVIER00000000001: {prenom: 'Xavier', role: 'salarie', actif: true},
  CLETOM00000000000001: {prenom: 'Tom', role: 'chauffeur', actif: true},
  CLEVITA0000000000001: {prenom: 'Vita', role: 'nutritionniste', actif: true},
  CLEZOE00000000000001: {prenom: 'Zoé', role: 'salarie', actif: true}
});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa'}, {prenom: 'Xavier'}, {prenom: 'Tom', role: 'chauffeur'}, {prenom: 'Vita', role: 'nutritionniste'}, {prenom: 'Zoé'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', X = 'CLEXAVIER00000000001', T = 'CLETOM00000000000001', V = 'CLEVITA0000000000001', Z = 'CLEZOE00000000000001';

/* sorties console capturées (la clé ne doit jamais y passer) */
const sorties = [];
G.console = {log: (...a) => sorties.push(a.join(' ')), info: (...a) => sorties.push(a.join(' ')), warn: (...a) => sorties.push(a.join(' ')), error: (...a) => sorties.push(a.join(' '))};

/* liste santé du matin (fichier Drive inventé) */
const LISTE = {genere_le: new Date().toISOString(), passage: '05:00', vaches: [
  {numero: '6643', nom: 'Nom-de-vache-test', lactation: 3, jours_lactation: 245, niveau_attention: 20, pourquoi: ['lait −15 % (démo)'],
    v6: {lot: 'VL Bréhand', gestante: true, gestation_j: 120, alertes_robot: ['Conductivité ARG (démo)']}},
  {numero: '6650', lactation: 2, jours_lactation: 300, niveau_attention: 10, pourquoi: [], v6: {lot: 'VL Bréhand'}},
  {numero: '9017', lactation: 1, jours_lactation: 40, niveau_attention: 45, pourquoi: ['retard robot 19 h (démo)'], v6: {lot: 'VL Bréhand'}},
  {numero: '6700', lactation: 4, jours_lactation: 90, niveau_attention: 15, pourquoi: [], v6: {}}
]};
g.props.SANTE_LISTE_FICHIER = 'LISTESANTEDEMO000000000001';
g.drive.fichiers.LISTESANTEDEMO000000000001 = {getDataAsString: () => JSON.stringify(LISTE)};

/* ---------- faux UrlFetchApp : l'API d'Anthropic ---------- */
const appels = [];
let scenario = null;
const reponse = (code, corps) => ({getResponseCode: () => code, getContentText: () => typeof corps === 'string' ? corps : JSON.stringify(corps)});
const claude = (obj, o = {}) => reponse(200, {id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn',
  content: [].concat(o.reflexion === false ? [] : [{type: 'thinking', thinking: 'Je réfléchis : {"categorie": "deja_vue"} n\'est pas la réponse.', signature: 'sig'}],
    [{type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj)}]),
  usage: {input_tokens: o.entree || 800, output_tokens: o.sortie || 200}});
G.UrlFetchApp = {fetch: (url, opts) => { appels.push({url, opts}); return scenario(url, opts); }};
const pauseOff = () => { delete g.cache.assistant_pause; };

/* dates (heure locale, comme le faux Utilities.formatDate) */
const z = x => String(x).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
const plusJours = k => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + k); return d; };
const AUJ = iso(new Date());
let k = 1; while (plusJours(k).getDay() !== 1) k++;
const LUNDI = iso(plusJours(k));                              // le prochain lundi APRÈS aujourd'hui
const lundiD = plusJours(k);

const CLES_CONTRAT = ['statut', 'note_id', 'texte_propre', 'categorie', 'date_depart', 'actions', 'prevenir', 'message', 'delai_viande'];
const contrat = r => CLES_CONTRAT.every(c => c in r) && Object.keys(r).every(c => CLES_CONTRAT.includes(c) || c === 'ok' || c === 'version');
let idn = 0;
const note = (cle, animal, texte, plus = {}) => g.appel(cle, 'assistant.note', {_ecriture: true, _id: 'idtest' + (++idn), _cree: Date.now(), _envoi: Date.now(),
  animal, motif: 'note', texte, source: 'vocal', ...plus});
const reponses = [];
const garder = r => { reponses.push(r); return r; };
const ligneNote = id => (g.feuilles['Assistant notes'].d.find(l => l[0] === id) || []);
const col = (l, nom) => l[g.executer('ASSISTANT_NOTES_ENT').indexOf(nom)];
const msgs = () => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []);

/* ---------- 0. diagnostic v6 en cours pour 6643 (il doit être arrêté par la réforme) ---------- */
g.executer(`sante6Onglet_(SANTE6_ONGLETS.TRACES, SANTE6_ENT_TRACES).appendRow([new Date(Date.now() - 3600000), "diagTEST6643", "Léa", "'6643", "vache", "A", "en_cours",
  "A-0", "A-0/3", "", "", 2, "paquet-test", JSON.stringify([{c: "A-0/1", t: new Date().toISOString()}]), "{}"]);`);
ok(g.executer('!!sante6SessionReprise_("6643")'), 'préparation : un diagnostic de 6643 est en cours');

/* ---------- 1. réponse correcte : « 6643 réforme elle part lundi » (réflexion avant le texte) ---------- */
scenario = () => claude({texte_propre: '6643 : réforme, elle part lundi.', categorie: 'reforme_depart', date_depart: LUNDI, actions: ['couper_alertes', 'arreter_diagnostic', 'prevenir']}, {entree: 812, sortie: 240});
let r = garder(note(L, '6643', '6643 réforme elle part lundi', {motif: 'autre'}));
ok(r.ok && r.statut === 'compris', 'réponse correcte → compris (' + (r.erreur || r.message) + ')');
ok(contrat(r), 'réponse : exactement les champs du contrat : ' + Object.keys(r).join(','));
ok(r.categorie === 'reforme_depart' && r.date_depart === LUNDI, 'réforme + date du lundi suivant (' + r.date_depart + ' attendu ' + LUNDI + ')');
ok(['arreter_diagnostic', 'couper_alertes', 'prevenir'].every(a => r.actions.includes(a)), 'actions : diagnostic arrêté, alertes coupées, prévenir');
ok(JSON.stringify(r.prevenir) === JSON.stringify(['Kevin', 'Xavier']), 'Kevin et Xavier prévenus : ' + JSON.stringify(r.prevenir));
ok(r.delai_viande === null, 'pas de soin v6 : pas de délai viande');
ok(/réformée/.test(r.message) && /lundi/.test(r.message) && /Alertes coupées/.test(r.message), 'message au salarié : ' + r.message);
ok(r.texte_propre === '6643 : réforme, elle part lundi.' && /^an_idtest/.test(r.note_id), 'texte propre et id de note');
/* la requête */
ok(appels.length === 1, 'un seul appel à l\'API');
const a0 = appels[0], o0 = a0.opts, corps0 = JSON.parse(o0.payload);
ok(a0.url === 'https://api.anthropic.com/v1/messages' && o0.method === 'post' && o0.muteHttpExceptions === true, 'POST /v1/messages, muteHttpExceptions');
ok(o0.headers['x-api-key'] === CLE && o0.headers['anthropic-version'] === '2023-06-01' && o0.contentType === 'application/json' && o0.headers['content-type'] === 'application/json', 'en-têtes x-api-key, anthropic-version, content-type');
ok(corps0.model === 'claude-haiku-5-5' && corps0.max_tokens >= 800 && corps0.max_tokens <= 1000, 'modèle claude-haiku-5-5, max_tokens ' + corps0.max_tokens);
ok(/JSON/.test(corps0.system) && /jamais de produit, de dose, de délai/i.test(corps0.system) && /grave/.test(corps0.system) && /lundi/.test(corps0.system), 'prompt système en français (JSON, sécurité, grave, lundi)');
const entree0 = JSON.parse(corps0.messages[0].content);
ok(entree0.aujourdhui === AUJ && entree0.note.texte === '6643 réforme elle part lundi', 'entrée : aujourd\'hui et le texte');
ok(entree0.vache.numero === '6643' && entree0.vache.lot === 'VL Bréhand' && entree0.vache.jours_de_lait === 245 && entree0.vache.gestante === true &&
  entree0.vache.jours_de_gestation === 120 && entree0.vache.alertes.length === 2, 'entrée : numéro, lot, jours de lait, gestation, alertes de la liste du matin');
ok(!/Léa|Kevin|Xavier|Nom-de-vache|prix|€/.test(corps0.messages[0].content), 'entrée : ni prénom, ni nom, ni prix : ' + corps0.messages[0].content);
ok(Object.keys(entree0).sort().join() === 'aujourdhui,jour_de_la_semaine,note,vache', 'entrée : rien d\'autre');
/* ce que le serveur a appliqué */
const ref = g.feuilles['Réformes'], lr = ref && ref.d[ref.d.length - 1];
ok(lr && lr[0] === "'6643" && lr[1] === "'" + LUNDI && lr[3] === 'Léa' && lr[8] === 'réformée' && lr[7] === 'non', 'onglet Réformes : 6643, date de départ, Léa, réformée');
const tr = g.feuilles.Sante6_traces.d, dtr = tr[tr.length - 1];
ok(dtr[1] === 'diagTEST6643' && dtr[6] === 'abandonne' && /note an_idtest/.test(dtr[9]), 'diagnostic en cours arrêté (trace « abandonne »)');
ok(!g.executer('!!sante6SessionReprise_("6643")'), 'le diagnostic ne se reprend plus');
const m1 = msgs();
ok(m1.length === 2 && m1.every(m => m[2] === 'Léa' && /6643 réformée/.test(m[4])) && m1.some(m => m[3] === 'Kevin') && m1.some(m => m[3] === 'Xavier'),
  'messages de Léa à Kevin et à Xavier (écrits par une personne : gardés par les Messages v0.6.1)');
const ln1 = ligneNote(r.note_id);
ok(col(ln1, 'Prénom') === 'Léa' && col(ln1, 'Animal') === "'6643" && col(ln1, 'Texte dicté') === '6643 réforme elle part lundi' && col(ln1, 'Réécriture') === r.texte_propre &&
  col(ln1, 'Catégorie') === 'reforme_depart' && col(ln1, 'Statut') === 'compris' && col(ln1, 'Jetons entrée') === 812 && col(ln1, 'Jetons sortie') === 240 && col(ln1, 'Source') === 'vocal',
  'onglet Assistant notes : heure, salarié, animal, texte dicté, réécriture, catégorie, statut, jetons');
/* l'état des vaches dans la liste santé */
let liste = JSON.parse(g.executer('JSON.stringify(santeApi_())'));
let v43 = liste.vaches.find(v => v.numero === '6643');
ok(v43.assistant && v43.assistant.reformee && v43.assistant.alertes_coupees && v43.assistant.depart === LUNDI && !v43.assistant.diagnostic_obligatoire, 'liste santé : 6643 réformée, alertes coupées, départ');
ok(v43.assistant.note && v43.assistant.note.par === 'Léa' && v43.assistant.note.categorie === 'reforme_depart', 'liste santé : dernière note');
ok(!/assistant/.test(g.cache.sante_v03 || ''), 'l\'état n\'est jamais gardé dans le cache de la liste');
ok(!liste.vaches.find(v => v.numero === '6700').assistant, 'une vache sans note n\'a pas de champ assistant');

/* ---------- 2. renvoi de la file hors réseau ---------- */
const avant = appels.length, nbNotes = g.feuilles['Assistant notes'].d.length;
const corpsRenvoi = {_ecriture: true, _id: 'idtest1', animal: '6643', motif: 'autre', texte: '6643 réforme elle part lundi', source: 'vocal'};
r = g.appel(L, 'assistant.note', corpsRenvoi);
ok(r.ok && r.doublon === true && appels.length === avant, 'renvoi (cache du socle) : doublon, pas d\'appel');
Object.keys(g.cache).filter(c => /^fait_/.test(c)).forEach(c => delete g.cache[c]);
r = garder(g.appel(L, 'assistant.note', corpsRenvoi));
ok(r.ok && r.statut === 'compris' && r.date_depart === LUNDI && appels.length === avant && g.feuilles['Assistant notes'].d.length === nbNotes, 'renvoi (après le cache) : même réponse, rien de refait');

/* ---------- 3. JSON invalide ---------- */
scenario = () => claude('Voici ma réponse : {pas du json');
r = garder(note(L, '6700', 'elle a été vue par Kevin ce matin'));
ok(r.ok && r.statut === 'en_attente' && r.message === 'Note gardée. Claude la relira.' && r.categorie === null && contrat(r), 'JSON invalide → en_attente, message exact');
let ln = ligneNote(r.note_id);
ok(col(ln, 'Statut') === 'en attente' && col(ln, 'Texte dicté') === 'elle a été vue par Kevin ce matin' && /pas en JSON/.test(col(ln, 'Raison')), 'note gardée telle quelle, raison notée');

/* ---------- 4. 401, 429, 529, pas de réseau, pas de clé ---------- */
const erreurs = [[401, 'authentication_error', 'invalid x-api-key ' + CLE], [429, 'rate_limit_error', 'Number of requests exceeded'], [529, 'overloaded_error', 'Overloaded'],
  [400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'], [500, 'api_error', 'Internal server error']];
erreurs.forEach(([code, type, message]) => {
  pauseOff();
  scenario = () => reponse(code, {type: 'error', error: {type, message}});
  const nb = appels.length;
  r = garder(note(L, '6700', 'RAS, vue au robot'));
  ok(r.ok && r.statut === 'en_attente' && r.message === 'Note gardée. Claude la relira.' && appels.length === nb + 1, code + ' → en_attente, une seule tentative');
  ln = ligneNote(r.note_id);
  ok(col(ln, 'Statut') === 'en attente' && new RegExp('erreur ' + code).test(col(ln, 'Raison')), code + ' : raison notée (' + col(ln, 'Raison') + ')');
  if (code === 401) ok(/\*\*\*/.test(col(ln, 'Raison')) && col(ln, 'Raison').indexOf(CLE) < 0, 'une clé renvoyée par l\'API est masquée (***)');
});
ok(/crédit du mois épuisé/.test(col(ligneNote(reponses[reponses.length - 2].note_id), 'Raison')), 'crédit épuisé reconnu');
/* pause après une panne : pas d'appel */
const nbp = appels.length;
r = garder(note(L, '6700', 'RAS'));
ok(r.statut === 'en_attente' && appels.length === nbp && /pas d'appel/.test(col(ligneNote(r.note_id), 'Raison')), 'pause après une panne : la note est gardée sans appeler l\'API');
pauseOff();
scenario = () => { throw new Error('Address unavailable: https://api.anthropic.com (clé ' + CLE + ')'); };
r = garder(note(L, '6700', 'RAS'));
ok(r.ok && r.statut === 'en_attente' && /pas de réseau/.test(col(ligneNote(r.note_id), 'Raison')), 'pas de réseau → en_attente');
pauseOff();
delete g.props.ANTHROPIC_API_KEY;
const nbc = appels.length;
scenario = () => claude({texte_propre: 'x', categorie: 'a_surveiller', date_depart: null, actions: []});
r = garder(note(L, '6700', 'RAS'));
ok(r.ok && r.statut === 'en_attente' && appels.length === nbc && /pas de clé/.test(col(ligneNote(r.note_id), 'Raison')), 'pas de clé → en_attente, aucun appel');
g.props.ANTHROPIC_API_KEY = CLE;
/* réglage assistant.api = non : coupé */
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "assistant.api", "non", "", "assistant")');
r = garder(note(L, '6700', 'RAS'));
ok(r.statut === 'en_attente' && appels.length === nbc, 'assistant.api = non : aucun appel');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "assistant.api", "oui", "", "assistant")');

/* ---------- 5. grave ---------- */
scenario = () => claude({texte_propre: 'Couchée, ne mange plus.', categorie: 'grave', date_depart: null, actions: ['prevenir', 'couper_alertes']});
const nbm = msgs().length;
r = garder(note(L, '9017', 'couchée, ne mange plus'));
ok(r.statut === 'compris' && r.categorie === 'grave' && JSON.stringify(r.actions) === '["prevenir"]', 'couchée, ne mange plus → grave ; jamais d\'alertes coupées pour une grave');
ok(JSON.stringify(r.prevenir) === '["Kevin","Xavier"]' && /diagnostic/.test(r.message) && /T° rectale et vaginale/.test(r.message), 'grave : Kevin et Xavier prévenus, diagnostic obligatoire : ' + r.message);
const mg = msgs().slice(nbm);
ok(mg.length === 2 && mg.every(m => /^URGENT : 9017/.test(m[4]) && m[2] === 'Léa'), 'grave : messages « URGENT » à Kevin et Xavier');
liste = JSON.parse(g.executer('JSON.stringify(santeApi_())'));
let v92 = liste.vaches.find(v => v.numero === '9017');
ok(v92.assistant && v92.assistant.diagnostic_obligatoire === true && !v92.assistant.alertes_coupees, 'liste santé : 9017 en diagnostic obligatoire');
/* Claude dit « à surveiller », la note dit « chaude » : le serveur met grave */
scenario = () => claude({texte_propre: 'Elle est chaude, à surveiller.', categorie: 'a_surveiller', date_depart: null, actions: ['arreter_diagnostic']});
r = garder(note(L, '6700', 'elle est chaude, à surveiller'));
ok(r.statut === 'compris' && r.categorie === 'grave' && JSON.stringify(r.actions) === '["prevenir"]' && r.prevenir.length === 2, 'chaude : grave par le serveur même si Claude dit « à surveiller »');
ok(/mise en « grave » par le serveur/.test(col(ligneNote(r.note_id), 'Raison')), 'grave du serveur : raison notée');
/* v0.6.1, Kevin le 20/12 à 21 h 40 : « Claude comprend le "pas" » : un signe nié ne compte pas pour le serveur */
[['pas couchée', ''], ['couchée', 'couchee'], ['ne mange plus', 'ne mange plus'], ['n\'a pas de fièvre', ''], ['elle n\'est pas couchée', ''], ['pas chaude', ''],
  ['pas couchée mais ne mange plus', 'ne mange plus'], ['n\'est pas couchée, chaude', 'chaude'], ['ne boit plus', 'ne boit plus'], ['respire mal', 'respire mal'],
  ['ne se lève plus', 'ne se leve'], ['elle n\'est plus couchée', ''], ['elle est plus couchée que d\'habitude', 'couchee'], ['ne saigne pas', ''], ['sans fièvre', '']]
  .forEach(([t, attendu]) => { const m = G.assistantMotsGraves_(t); ok(m === attendu, 'signe grave du serveur : « ' + t + ' » → ' + (attendu ? '« ' + attendu + ' »' : 'pas grave') + ' (' + JSON.stringify(m) + ')'); });
scenario = () => claude({texte_propre: 'Elle n\'est pas couchée, elle mange bien.', categorie: 'a_surveiller', date_depart: null, actions: ['arreter_diagnostic']});
r = garder(note(L, '6700', 'elle n\'est pas couchée, elle mange bien'));
ok(r.statut === 'compris' && r.categorie === 'a_surveiller' && !/mise en « grave »/.test(col(ligneNote(r.note_id), 'Raison')), '« pas couchée », Claude dit « à surveiller » : sa catégorie fait foi (pas mise en grave)');
ok(/Lis les négations/.test(G.assistantPromptSysteme_()) && /« pas couchée »/.test(G.assistantPromptSysteme_()) && /« ne mange plus », « ne boit plus »/.test(G.assistantPromptSysteme_()), 'prompt système : Claude lit les négations (pas couchée ≠ grave ; ne mange plus = grave)');
pauseOff();
scenario = () => reponse(529, {type: 'error', error: {type: 'overloaded_error', message: 'Overloaded'}});
r = note(L, '6700', 'pas couchée, n\'a pas de fièvre');   // (pas dans « reponses » : la relecture plus bas cherche la note grave de la 6650)
ok(r.statut === 'en_attente' && r.categorie === null && r.prevenir.length === 0 && r.message === 'Note gardée. Claude la relira.', 'sans Claude, « pas couchée, n\'a pas de fièvre » : pas grave, note gardée');
pauseOff();
r = note(L, '6700', 'elle est couchée');   // (pas dans « reponses » : la relecture plus bas cherche la note grave de la 6650)
ok(r.statut === 'en_attente' && r.categorie === 'grave' && r.prevenir.length === 2, 'sans Claude, « elle est couchée » : grave (diagnostic obligatoire, Kevin et Xavier prévenus)');
pauseOff();
/* Claude en panne, la note dit « ne mange plus » : grave quand même */
pauseOff();
scenario = () => reponse(529, {type: 'error', error: {type: 'overloaded_error', message: 'Overloaded'}});
r = garder(note(Z, '6650', 'la 6650 ne mange plus'));
ok(r.statut === 'en_attente' && r.categorie === 'grave' && r.prevenir.length === 2 && /^Note gardée\. Claude la relira\. C'est peut-être grave/.test(r.message), 'sans Claude, « ne mange plus » → diagnostic obligatoire et Kevin et Xavier prévenus : ' + r.message);
pauseOff();
liste = JSON.parse(g.executer('JSON.stringify(santeApi_())'));
ok(liste.vaches.find(v => v.numero === '6650').assistant.diagnostic_obligatoire === true, 'liste santé : 6650 en diagnostic obligatoire (note en attente)');
/* un diagnostic fini après la note lève l'obligation */
g.executer(`sante6Onglet_(SANTE6_ONGLETS.TRACES, SANTE6_ENT_TRACES).appendRow([new Date(Date.now() + 1000), "diagTEST9017", "Léa", "'9017", "vache", "A", "fini", "A-0", "A-0/9", "carte", "", 9, "p", "[]", "{}"]);`);
g.executer('assistantEtatOublier_()');
liste = JSON.parse(g.executer('JSON.stringify(santeApi_())'));
ok(!liste.vaches.find(v => v.numero === '9017').assistant.diagnostic_obligatoire, 'diagnostic fini après la note : plus obligatoire');

/* ---------- 6. délai viande ---------- */
const finBloque = new Date(lundiD.getTime()); finBloque.setDate(finBloque.getDate() + 2); finBloque.setHours(18, 0, 0, 0);
const soin = (id, animal, fin) => g.executer(`sante6Onglet_(SANTE6_ONGLETS.SOINS, SANTE6_ENT_SOINS).appendRow(["${id}", new Date(), "Kevin", "'${animal}", "vache", "M-01", "", 600, "horizon", "en cours", "", "${fin}", "non", "p", "non", "", "{}", "{}", "[]"]); delete SANTE6_MEMO.soins;`);
soin('soinTEST1', '6650', "'" + finBloque.toISOString());
scenario = () => claude({texte_propre: '6650 réformée, elle part lundi.', categorie: 'reforme_depart', date_depart: LUNDI, actions: ['couper_alertes', 'prevenir', 'arreter_diagnostic']});
r = garder(note(L, '6650', 'six six cinq zéro réformée elle part lundi', {motif: 'autre'}));
const finTxt = iso(finBloque) + ' ' + z(finBloque.getHours()) + ':' + z(finBloque.getMinutes());
ok(r.statut === 'compris' && r.delai_viande && r.delai_viande.fin === finTxt && r.delai_viande.bloque_depart === true, 'délai viande après le départ → bloque_depart : ' + JSON.stringify(r.delai_viande));
ok(/départ est bloqué/.test(r.message), 'message : le départ est bloqué');
ok(g.feuilles['Réformes'].d.slice(-1)[0][7] === 'oui', 'Réformes : départ bloqué = oui');
ok(msgs().slice(-2).every(m => /départ est bloqué/.test(m[4])), 'Kevin et Xavier : départ bloqué');
/* délai fini avant le départ : pas bloquant */
const finAvant = plusJours(2); finAvant.setHours(10, 0, 0, 0);
soin('soinTEST2', '9901', "'" + finAvant.toISOString());
const dep10 = iso(plusJours(10)), DIT10 = dep10.split('-').reverse().join('/');   // date écrite : « dans dix jours » met maintenant la note en attente (section 10 bis)
scenario = () => claude({texte_propre: 'Réformée, elle part le ' + DIT10 + '.', categorie: 'reforme_depart', date_depart: dep10, actions: []});
r = garder(note(L, '9901', 'réformée elle part le ' + DIT10, {motif: 'autre'}));
ok(r.statut === 'compris' && r.date_depart === dep10 && r.delai_viande === null && r.actions.includes('couper_alertes'), 'délai viande fini avant le départ → null ; actions forcées pour une réforme');
/* « jamais » (produit interdit en viande) : bloqué */
soin('soinTEST3', '9902', 'jamais');
scenario = () => claude({texte_propre: 'Réformée.', categorie: 'reforme_depart', date_depart: null, actions: ['couper_alertes']});
r = garder(note(L, '9902', 'réformée', {motif: 'autre'}));
ok(r.delai_viande && r.delai_viande.fin === 'jamais' && r.delai_viande.bloque_depart === true && r.date_depart === null, 'délai viande « jamais » → bloqué ; pas de date dite → null');
/* traitement v0.5 (sans délai calculé) : à vérifier */
g.executer(`santeOnglet_(SANTE_ONGLET_SOINS, SANTE_ENTETES_SOINS).appendRow(["v05TEST", new Date(), "${AUJ}", "Kevin", "'9903", "vache", "Mammite", "", "", "jaune", "TS01", "", "", "Produit-démo", "", "", "", "", "", "", "", "en cours"]); SANTE6_MEMO = {};`);
scenario = () => claude({texte_propre: 'Réformée, part lundi.', categorie: 'reforme_depart', date_depart: LUNDI, actions: []});
r = garder(note(L, '9903', 'réformée part lundi', {motif: 'autre'}));
ok(r.delai_viande === null && /délai viande à vérifier/.test(r.message), 'traitement v0.5 sans délai calculé : « à vérifier » dans le message : ' + r.message);

/* ---------- 7. réponses refusées par le serveur (→ en_attente) ---------- */
const refuse = (obj, texte, quoi, re) => {
  pauseOff(); scenario = () => claude(obj);
  const x = garder(note(L, '6700', texte));
  ok(x.statut === 'en_attente' && re.test(col(ligneNote(x.note_id), 'Raison')), quoi + ' → en_attente (' + col(ligneNote(x.note_id), 'Raison') + ')');
};
refuse({texte_propre: 'Vue ce matin. Donner Produit-démo 20 mL.', categorie: 'deja_vue', date_depart: null, actions: ['arreter_diagnostic']}, 'vue ce matin', 'dose ajoutée', /ajouté/);
refuse({texte_propre: 'Mammite vue ce matin.', categorie: 'deja_vue', date_depart: null, actions: []}, 'elle a le lait bizarre, vue ce matin', 'diagnostic ajouté', /mammite/);
refuse({texte_propre: 'Vue ce matin, 3 fois.', categorie: 'deja_vue', date_depart: null, actions: []}, 'vue ce matin', 'chiffre ajouté', /chiffre/);
refuse({texte_propre: 'Réforme, part lundi.', categorie: 'reforme_depart', date_depart: iso(plusJours(k + 1)), actions: []}, 'réforme part lundi', 'date qui n\'est pas un lundi', /lundi/);
refuse({texte_propre: 'Réforme.', categorie: 'reforme_depart', date_depart: iso(plusJours(-3)), actions: []}, 'réforme', 'date passée', /passée/);
refuse({texte_propre: 'Réforme.', categorie: 'reforme_depart', date_depart: '2026-02-30', actions: []}, 'réforme', 'date impossible', /pas valable/);
refuse({texte_propre: 'Vue.', categorie: 'vendre', date_depart: null, actions: []}, 'vue', 'catégorie inconnue', /catégorie inconnue/);
refuse({texte_propre: 'Vue.', categorie: 'deja_vue', date_depart: null, actions: ['injecter']}, 'vue', 'action inconnue', /action inconnue/);
refuse({texte_propre: '', categorie: 'deja_vue', date_depart: null, actions: []}, 'vue', 'texte vide', /vide/);
/* acceptées : nombres dits en lettres, produit déjà dans la note ; action pas permise retirée */
pauseOff();
scenario = () => claude({texte_propre: 'Vue ce matin à 39,5.', categorie: 'deja_vue', date_depart: null, actions: ['arreter_diagnostic', 'couper_alertes', 'prevenir']});
r = garder(note(L, '6700', 'vue ce matin à trente-neuf cinq'));
ok(r.statut === 'compris' && JSON.stringify(r.actions) === '["arreter_diagnostic"]' && r.prevenir.length === 0 && r.message === "C'est noté : déjà vue.", 'nombres en lettres acceptés ; alertes jamais coupées ni message pour « déjà vue »');
scenario = () => claude({texte_propre: 'Retard au robot, 19 h.', categorie: 'cause_expliquee', date_depart: null, actions: ['arreter_diagnostic']}, {reflexion: false});
r = garder(note(L, '9017', 'retard au robot 19 h'));
ok(r.statut === 'compris' && r.categorie === 'cause_expliquee', 'cause expliquée (sans bloc de réflexion)');

/* une erreur imprévue du serveur pendant l'application : la note reste gardée, le salarié n'est pas bloqué */
const vrai = G.assistantTraiter_;
G.assistantTraiter_ = () => { throw new Error('panne imprévue (test)'); };
scenario = () => claude({texte_propre: 'Vue.', categorie: 'deja_vue', date_depart: null, actions: []});
r = garder(note(L, '6700', 'vue au robot'));
G.assistantTraiter_ = vrai;
ok(r.ok && r.statut === 'en_attente' && r.message === 'Note gardée. Claude la relira.' && col(ligneNote(r.note_id), 'Statut') === 'en attente', 'erreur imprévue : note gardée, salarié pas bloqué');

/* ---------- 8. droits ---------- */
r = note(T, '6700', 'vue');
ok(!r.ok && /écran/.test(r.erreur), 'chauffeur sans l\'écran Santé : refusé (' + r.erreur + ')');
r = note(V, '6700', 'vue');
ok(!r.ok, 'nutritionniste : refusé');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "sante.acces.exclus", "Zoé", "", "sante")');
r = note(Z, '6700', 'vue');
ok(!r.ok && /pas ouvert/.test(r.erreur), 'salariée exclue de la santé : refusée');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "sante.acces.exclus", "", "", "sante")');
const dr = g.G.SpreadsheetApp.getActive().insertSheet('Droits'); dr.appendRow(['Module', 'Léa']); dr.appendRow(['assistant', 'non']); delete g.cache.droits_v03;
scenario = () => claude({texte_propre: 'Vue.', categorie: 'deja_vue', date_depart: null, actions: []});
r = garder(note(L, '6700', 'vue'));
ok(r.ok && r.statut === 'compris', 'le droit est celui de l\'écran Santé (assistant décoché, santé ouverte : accepté)');
dr.d.push(['sante', 'non']); delete g.cache.droits_v03;
r = note(L, '6700', 'vue');
ok(!r.ok, 'santé décochée : refusé');
dr.d.length = 1; delete g.cache.droits_v03;
r = note(L, '', 'vue'); ok(!r.ok && /Numéro/.test(r.erreur), 'sans numéro : erreur claire');
r = note(L, '6700', '   '); ok(!r.ok && /vide/.test(r.erreur), 'note vide : erreur claire');

/* ---------- 9. Kevin et Xavier : la trace, le coût ---------- */
r = g.appel(L, 'assistant.notes', {}); ok(!r.ok && /Kevin et à Xavier/.test(r.erreur), 'liste des notes : pas pour un salarié');
r = g.appel(K, 'assistant.notes', {en_attente: true});
const attente = r.en_attente;
ok(r.ok && r.notes.length === attente && attente > 0 && r.notes.every(x => x.statut === 'en_attente' && x.texte && x.prenom), 'Kevin : notes en attente (' + attente + ')');
r = g.appel(X, 'assistant.notes', {animal: '6643'});
ok(r.ok && r.notes.length === 1 && r.notes[0].texte_propre && r.notes[0].jetons === 1052, 'Xavier (direction) : trace de la note de 6643');
ok(g.executer('assistantNotesEnAttente_().length') === attente && /RAS/.test(g.executer('assistantNotesEnAttente()')), 'notes en attente lisibles par le passage du matin');
r = g.appel(L, 'assistant.cout', {}); ok(!r.ok, 'coût : pas pour un salarié');
r = g.appel(K, 'assistant.cout', {});
const U = JSON.parse(g.props.ASSISTANT_USAGE)[AUJ.slice(0, 7)];
const dollars = (U.entree * 0.10 + U.sortie * 0.50) / 1e6;
ok(r.ok && r.appels === U.appels && r.jetons_entree === U.entree && Math.abs(r.dollars - dollars) < 1e-6 && r.tarif.entree === 0.10 && r.tarif.sortie === 0.50 && r.cle_presente === true,
  'coût du mois : ' + r.texte + ' (' + U.appels + ' appels, ' + U.entree + ' + ' + U.sortie + ' jetons)');
ok(U.echecs >= 5 && /\$/.test(r.texte), 'les appels en erreur sont comptés (sans jetons)');
ok(!/fonds|recharg|ajoute[rz]? du crédit|acheter/i.test(JSON.stringify(r) + JSON.stringify(reponses)), 'jamais de proposition d\'ajouter des fonds');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "assistant.tarif", "1 ; 2", "", "assistant")');
ok(g.executer('assistantTarif_().entree') === 1 && g.executer('assistantTarif_().source') === 'réglage assistant.tarif', 'réglage assistant.tarif');
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "assistant.tarif", "", "", "assistant")');

/* ---------- 10. relecture (à la demande, une fois, arrêt à la 1re panne) et décision de Kevin ---------- */
pauseOff();
scenario = () => reponse(529, {type: 'error', error: {type: 'overloaded_error', message: 'Overloaded'}});
let nb = appels.length;
r = g.appel(K, 'assistant.relire', {_ecriture: true, _id: 'relire1'});
ok(r.ok && appels.length === nb + 1 && r.relues === 0 && /surchargé/.test(r.raison), 'relecture : panne → arrêt après UN appel (pas de boucle)');
pauseOff();
scenario = () => claude({texte_propre: 'RAS, vue au robot.', categorie: 'a_surveiller', date_depart: null, actions: []});
nb = appels.length;
const enAtt = g.executer('assistantNotesEnAttente_().length');
r = g.appel(K, 'assistant.relire', {_ecriture: true, _id: 'relire2', max: 3});
ok(r.ok && appels.length === nb + 3 && r.relues >= 1 && r.restent === enAtt - r.relues, 'relecture : 3 notes au plus, une fois chacune (' + r.relues + ' relues, ' + r.restent + ' restent)');
const relue = r.reponses.find(x => x.statut === 'compris');
ok(relue && col(ligneNote(relue.note_id), 'Statut') === 'relue' && /relecture demandée par Kevin/.test(col(ligneNote(relue.note_id), 'Relue par')), 'note relue : statut « relue », relue par');
r = g.appel(L, 'assistant.relire', {_ecriture: true, _id: 'relire3'}); ok(!r.ok, 'relecture : pas pour un salarié');
/* relecture d'une note « grave » gardée sans Claude : pas de 2e message à Kevin et Xavier */
const id6650 = reponses.find(x => x.statut === 'en_attente' && x.categorie === 'grave').note_id, nbMsg = msgs().length;
scenario = () => claude({texte_propre: 'La 6650 ne mange plus.', categorie: 'grave', date_depart: null, actions: ['prevenir']});
r = g.appel(K, 'assistant.relire', {_ecriture: true, _id: 'relire4', note_id: id6650});
ok(r.ok && r.reponses.length === 1 && r.reponses[0].categorie === 'grave' && msgs().length === nbMsg && col(ligneNote(id6650), 'Statut') === 'relue', 'relecture d\'une note grave : pas de 2e message');
const aDecider = g.executer('assistantNotesEnAttente_()[0].id');
r = g.appel(K, 'assistant.decider', {_ecriture: true, _id: 'dec1', note_id: aDecider, categorie: 'reforme_depart', date_depart: LUNDI, texte_propre: 'Réformée, part lundi.'});
ok(r.ok && r.statut === 'compris' && r.categorie === 'reforme_depart' && col(ligneNote(aDecider), 'Statut') === 'relue' && col(ligneNote(aDecider), 'Relue par') === 'Kevin', 'décision de Kevin : appliquée, statut « relue »');
r = g.appel(K, 'assistant.decider', {_ecriture: true, _id: 'dec2', note_id: aDecider, categorie: 'a_surveiller'});
ok(r.ok && g.feuilles['Réformes'].d.filter(l => l[4] === aDecider).every(l => l[8] === 'annulée'), 'Kevin change d\'avis : la réforme est annulée');
r = g.appel(K, 'assistant.decider', {_ecriture: true, _id: 'dec3', note_id: aDecider, categorie: 'vendre'});
ok(!r.ok && /pas valable/.test(r.erreur), 'décision : catégorie inconnue refusée');

/* ---------- 10 bis. dates dictées (panne du 21/12/2026 : « ce lundi 21 décembre » dicté un lundi → 28/12) ---------- */
/* « aujourd'hui » = l'heure du geste (note.quand), fixée ici au lundi 21/12/2026 : le test ne dépend pas du jour où on le lance */
const L21 = '2026-12-21', L28 = '2026-12-28';
const gesteLe = j => g.executer(`new Date(${j.slice(0, 4)}, ${Number(j.slice(5, 7)) - 1}, ${Number(j.slice(8, 10))}, 10, 0, 0)`);
const dater = (texte, modele, j = L21, humain = false) => G.assistantValider_({texte_propre: 'Réforme.', categorie: 'reforme_depart', date_depart: modele, actions: []},
  {quand: gesteLe(j), animal: '6643', texte}, {humain});
const attendDate = (texte, modele, attendu, j) => { const v = dater(texte, modele, j); const d = v.ok ? v.resultat.date_depart : 'refusée : ' + v.raison;
  ok(d === attendu, `date dictée${j ? ' (le ' + j + ')' : ''} : « ${texte} », Claude dit ${modele} → ${attendu} (${d})`); return v; };
ok(G.assistantJourSemaine_(L21) === 1, 'le 21/12/2026 est un lundi');
[ /* texte, date rendue par Claude, date attendue */
  ['réforme, elle part ce lundi 21 décembre', L28, L21], ['réforme, elle part ce lundi 21 décembre', L21, L21],
  ['6643 réforme, elle part ce lundi 21 décembre', L28, L21], ['elle part le 21 décembre', L28, L21], ['elle part le 21/12', L28, L21], ['elle part le 21/12/2026', L28, L21], ['elle part le 21-12', L28, L21],
  ['elle part lundi 21', L28, L21], ['elle part lundi 28', L28, L28], ['elle part lundi 28', L21, L28], ['elle part le vingt et un décembre', L28, L21],
  ['elle part le 21 décembre 6643', L28, L21], ['lundi 21 décembre elle part', L28, L21],
  ['elle part le 4 janvier', '2027-01-04', '2027-01-04'], ['elle part le 4 janvier', '2026-01-04', '2027-01-04'], ['elle part le 1er janvier', null, '2027-01-01'],
  /* « ce lundi », « aujourd'hui », « ce matin », « ce soir » dits un lundi */
  ['elle part ce lundi', L28, L21], ['elle part aujourd\'hui', L28, L21], ['elle part ce matin', L28, L21], ['elle part ce soir', L28, L21],
  ['elle part aujourd\'hui lundi', L28, L21], ['elle part demain', '2026-12-22', '2026-12-22'], ['elle part demain', L21, '2026-12-22'], ['elle part après-demain', '2026-12-22', '2026-12-23'],
  /* jour seul : la règle actuelle est gardée (prochain jour de ce nom APRÈS aujourd'hui) */
  ['elle part lundi', L28, L28], ['elle part lundi', L21, L28], ['6643 réforme elle part lundi', L28, L28], ['elle part mardi', '2026-12-22', '2026-12-22'],
  /* rien de daté, ou date pas calculable par le serveur : comme avant, la date de Claude */
  ['6643 réforme', null, null], ['réforme, elle part', null, null], ['6643 réforme, 12 litres, 1/2 ration', null, null],
  ['elle part lundi prochain', L28, L28], ['elle part lundi prochain', L21, L28],
  /* une date qui n'est pas celle du départ ne doit rien changer */
  ['vêlée le 12 décembre, elle part lundi', L28, L28], ['elle part lundi, vue le 12 décembre', L28, L28], ['réformée le 12 décembre, elle part lundi', L28, L28],
  ['elle boite ce matin, réforme, elle doit partir', null, null],
  ['délai viande jusqu\'au 4 janvier, réforme', null, null], ['elle part demain, contrôle laitier le 4 janvier', '2026-12-22', '2026-12-22'], ['elle part lundi 14 heures', L28, L28], ['elle part lundi 2 vaches avec', L28, L28],
  /* autres écritures claires */
  ['part le 21.12', L28, L21], ['elle part le 28 12', L21, L28], ['elle part le 28 12 2026', L21, L28], ['elle part le 28 decembres', L21, L28], ['elle part le 28 decembre', L21, L28],
  ['elle part lundis', L28, L28], ['partie ce matin', L28, L21], ['elle est partie aujourd\'hui', null, L21], ['réforme ce lundi 21 décembre', L28, L21], ['réforme ce lundi 21 décembre', null, L21],
  ['réforme aujourd\'hui', L28, L21], ['réforme aujourd\'hui', null, L21], ['réforme lundi', L21, L28], ['la 21 12 réforme, elle part lundi', L28, L28], ['elle part lundi, mammite le 12 décembre', L28, L28],
  ['elle part lundi, elle mangeait bien ce matin', L28, L28], ['ce matin elle part', L28, L21], ['elle part lundi, le 21 décembre', L28, L21]
].forEach(c => attendDate(...c));
/* négation, choix, report, flou, passé, contradiction : en attente, que le modèle rende une date fausse, rien, ou la bonne */
const JEUDI = '2026-12-24';
[ /* texte, date fausse, date juste (ou plausible), jour du geste */
  ['elle ne part pas lundi', L28, '2026-12-29'], ['elle part pas avant lundi', L28, '2026-12-29'], ['réforme, part pas demain', '2026-12-22', '2026-12-23'], ['elle ne part plus demain', '2026-12-22', '2026-12-23'],
  ['réforme, pas avant lundi', L28, '2026-12-29'], ['elle part pas lundi 21, elle part mardi 22', L21, '2026-12-22'], ['réforme, elle ne part plus', L28, L28],
  ['elle part lundi ou mardi', L28, '2026-12-22'], ['elle part ce soir ou demain', L21, '2026-12-22'], ['elle devait partir lundi, elle part mercredi', L28, '2026-12-23'],
  ['elle devait partir lundi 28, finalement elle part demain', L28, '2026-12-22'], ['elle part entre le 21 et le 23 décembre', L21, '2026-12-23'], ['elle part le 10 ou le 12 décembre', '2027-12-12', '2027-12-10'],
  ['elle part lundi en huit', L28, '2027-01-04'], ['elle part dans dix jours', L28, '2026-12-31'], ['réformée elle part dans dix jours', L28, '2026-12-31'], ['vue ce matin, réforme, elle part dans dix jours', L28, '2026-12-31'],
  ['elle part la semaine prochaine', L21, L28], ['elle est partie hier', L28, '2026-12-20'], ['réforme, partie hier', L21, '2026-12-20'], ['elle est partie lundi', L28, L21],
  ['elle part avant le 28 décembre', L28, '2026-12-27'], ['elle part après le 28 décembre', L28, '2026-12-29'], ['elle part vers le 28 décembre', '2026-12-29', L28], ['elle part à partir du 28 décembre', '2026-12-29', L28],
  ['elle part d\'ici le 28', '2026-12-29', L28], ['elle part au plus tard jeudi', '2026-12-23', JEUDI], ['elle part jeudi au plus tard', '2026-12-23', JEUDI], ['peut-être mardi, réforme', L28, '2026-12-22'],
  ['réforme, elle part peut-être mardi', L28, '2026-12-22'], ['si elle ne remonte pas elle part le 28', L21, L28], ['réforme sauf si elle remonte, elle part demain', L28, '2026-12-22'],
  ['elle part demain samedi', '2026-12-26', '2026-12-25', JEUDI], ['elle part demain, lundi 21 décembre', '2026-12-22', L21], ['on la garde jusqu\'au 28 décembre puis réforme', L28, '2026-12-29'], ['elle part sûrement lundi', L21, L28], ['elle part lundi ?', L21, L28], ['le camion est passé lundi, réforme', L28, L21],
  ['elle part le 31 novembre', '2026-12-01', '2026-12-31']
].forEach(([t, faux, juste, j]) => [faux, null, juste].forEach(m => { const v = dater(t, m, j);
  ok(!v.ok && /à confirmer/.test(v.raison), `pas sûr → en attente : « ${t} », le modèle dit ${m} (${v.ok ? 'accepté ' + v.resultat.date_depart : v.raison})`); }));
/* date de la note pas liée au départ, ou aucune date dans la note : la date du modèle n'est jamais enregistrée en silence */
let vc = dater('6643 réforme', L28);
ok(!vc.ok && /aucune date de départ lue dans la note.*2026-12-28.*à confirmer/.test(vc.raison), 'aucune date dans la note, le modèle en donne une → en attente (' + vc.raison + ')');
ok(!dater('réforme, à revoir lundi', L28).ok && /pas liée au départ/.test(dater('réforme, à revoir lundi', null).doute), 'jour pas lié au départ : jamais pris comme départ, même si le modèle le rend ; sans date du modèle, doute noté');
ok(!dater('vue lundi, réforme', L28).ok && !dater('réforme, boiteuse, elle a été notée le 28 décembre', '2026-12-29').ok, 'date d\'autre chose que le départ : la date du modèle n\'est pas prise');
/* un autre jour que lundi */
attendDate('elle part ce lundi', L28, L28, '2026-12-23');
attendDate('elle part lundi', L28, L28, '2026-12-23');
attendDate('elle part ce lundi 28 décembre', L28, L28, '2026-12-23');
/* le jour et la date se contredisent (le 22 est un mardi) : la date écrite gagne, le doute est noté */
let vd = attendDate('elle part lundi 22 décembre', L28, '2026-12-22');
ok(/« lundi ».*mardi/.test(vd.doute || ''), 'jour et date qui se contredisent : doute noté (' + vd.doute + ')');
ok(dater('elle part ce lundi 21 décembre', L28).doute === 'date lue dans la note : 2026-12-21 (le modèle disait 2026-12-28)', 'date du modèle remplacée : la raison dit les deux dates');
ok(!dater('elle part ce lundi 21 décembre', L21).doute, 'date de Claude juste : rien à noter');
/* sans année et à plus de 60 jours : pas enregistrée (mieux vaut pas lu qu'une date fausse) ; année écrite : respectée */
const LOIN = /déjà passée ou trop lointaine.*à confirmer/;
[['elle part le 12 décembre', '2026-12-12'], ['elle part le 12 décembre', '2027-12-12'], ['elle part le 12 décembre', null], ['elle part le 12/12', L28], ['réforme le 12 décembre', '2027-12-12'],
  ['elle part le 20 février', '2027-02-20']]
  .forEach(([t, m]) => { const v = dater(t, m); ok(!v.ok && LOIN.test(v.raison), `date trop lointaine : « ${t} », Claude dit ${m} → en attente (${JSON.stringify(v)})`); });
attendDate('elle part le 19 février', '2027-02-19', '2027-02-19');
attendDate('elle part le 4 janvier', null, '2027-01-04');
attendDate('elle part le 12 décembre 2027', '2026-12-12', '2027-12-12');
attendDate('elle part le 20/02/2027', L28, '2027-02-20');
attendDate('réformée le 12 décembre', null, null);
/* la démo du téléphone (demoDateDepart, integres.js) suit la même règle ; date trop lointaine → pas de date */
const vm = require('vm'), src = require('fs').readFileSync(require('path').join(__dirname, '..', 'integres.js'), 'utf8');
const lignes = src.split('\n'), deb = lignes.findIndex(x => /^function demoDateDepart/.test(x)), fin = lignes.indexOf('}', deb);
const bacDemo = vm.createContext({}), bouts = ['const p2i', 'const JOURS_SEM', 'const sansAccent', 'const isoJour'].map(d => lignes.find(x => x.startsWith(d)));
vm.runInContext('const VraieDate = Date; Date = class extends VraieDate { constructor(...a) { if (a.length) super(...a); else super(2026, 11, 21, 10); } };\n' + bouts.join('\n') + '\n' +
  lignes.slice(deb, fin + 1).join('\n') + '\nvar demo = x => demoDateDepart(sansAccent(x));', bacDemo);
[['réforme, elle part ce lundi 21 décembre', L21], ['6643 réforme, elle part ce lundi 21 décembre', L21], ['elle part le 21/12', L21], ['elle part lundi 21', L21], ['elle part lundi 28', L28],
  ['elle part lundi 22 décembre', '2026-12-22'], ['elle part le 1er janvier', '2027-01-01'], ['elle part le 4 janvier', '2027-01-04'], ['elle part le 19 février', '2027-02-19'],
  ['elle part le 20 février', null], ['elle part le 12 décembre', null], ['elle part le 12 décembre 2027', '2027-12-12'], ['elle part ce lundi', L21], ['elle part aujourd\'hui', L21], ['elle part ce soir', L21],
  ['elle part demain', '2026-12-22'], ['elle part après-demain', '2026-12-23'], ['elle part lundi', L28], ['elle part lundi 14 heures', L28], ['6643 réforme', null]]
  .forEach(([t, attendu]) => { const d = bacDemo.demo(t), v = dater(t, attendu), s = v.ok ? v.resultat.date_depart : null;
    ok(d === attendu && s === attendu, `démo = serveur : « ${t} » → ${attendu} (démo ${d}, serveur ${s})`); });
ok(dater('elle part ce lundi 21 décembre', L28, L21, true).resultat.date_depart === L28, 'décision écrite par une personne : le serveur ne change pas sa date');
ok(!dater('elle part lundi', '2026-12-29').ok, 'jour seul et date d\'un autre jour : toujours refusée');
/* de bout en bout : assistant.note, Claude rend 2026-12-28 */
const quandVrai = G.assistantQuandGeste_;
G.assistantQuandGeste_ = () => gesteLe(L21);
pauseOff();
scenario = () => claude({texte_propre: '6643 : réforme, elle part ce lundi 21 décembre.', categorie: 'reforme_depart', date_depart: L28, actions: []});
r = garder(note(L, '6643', '6643 réforme, elle part ce lundi 21 décembre', {motif: 'autre'}));
scenario = () => claude({texte_propre: 'Réforme, elle part le 12 décembre.', categorie: 'reforme_depart', date_depart: '2027-12-12', actions: []});
const nbRef = g.feuilles['Réformes'].d.length, rl = garder(note(L, '6700', 'réforme, elle part le 12 décembre', {motif: 'autre'}));
ok(rl.statut === 'en_attente' && rl.date_depart === null && g.feuilles['Réformes'].d.length === nbRef && col(ligneNote(rl.note_id), 'Statut') === 'en attente' &&
  LOIN.test(col(ligneNote(rl.note_id), 'Raison')), '12 décembre dicté le 21/12, de bout en bout : en attente, aucune réforme écrite, raison notée (' + col(ligneNote(rl.note_id), 'Raison') + ')');
G.assistantQuandGeste_ = quandVrai;
ok(r.statut === 'compris' && r.date_depart === L21 && /lundi 21\/12/.test(r.message), 'note de bout en bout : 2026-12-28 corrigé en 2026-12-21 (' + r.date_depart + ' ; ' + r.message + ')');
ok(g.feuilles['Réformes'].d.slice(-1)[0][1] === "'" + L21 && col(ligneNote(r.note_id), 'Date de départ') === "'" + L21, 'onglets Réformes et Assistant notes : 2026-12-21');
ok(/date lue dans la note : 2026-12-21 \(le modèle disait 2026-12-28\)/.test(col(ligneNote(r.note_id), 'Raison')) && col(ligneNote(r.note_id), 'Statut') === 'compris', 'colonne Raison : correction notée, note comprise');
ok(/date écrite/.test(G.assistantPromptSysteme_()) && /« ce lundi »/.test(G.assistantPromptSysteme_()) && /APRÈS aujourd'hui/.test(G.assistantPromptSysteme_()), 'prompt système : date écrite d\'abord, « ce lundi », règle du jour seul gardée');

/* ---------- 11. la clé n'apparaît nulle part ---------- */
const partout = [JSON.stringify(reponses), JSON.stringify(Object.keys(g.feuilles).map(f => g.feuilles[f].d)), JSON.stringify(g.cache), sorties.join('\n'),
  JSON.stringify(Object.keys(g.props).filter(p => p !== 'ANTHROPIC_API_KEY').map(p => g.props[p])), JSON.stringify(g.journal()), JSON.stringify(g.boite)];
ok(partout.every(t => t.indexOf(CLE) < 0 && t.indexOf('FAUXFAUXFAUX') < 0), 'la clé n\'est dans aucune réponse, aucun onglet, aucun journal, aucun cache, aucune sortie console');
ok(g.journal().some(l => l[2] === 'assistant.note' && /note 6643 : compris/.test(l[3])), 'Journal appli : une ligne par note');

console.log(`${n - ko}/${n} vérifications OK`);
if (ko) process.exit(1);
