/* v0.6.1 – test de FUSION : les lots a (messages), b (cartes d'attention) et e (assistant par l'API) ENSEMBLE, avec les VRAIS
   fichiers du serveur (Api.gs, Sante.gs, Sante6Noyau.gs, Sante6.gs, Assistant.gs, SanteAttention.gs) dans les faux services
   Google, et un FAUX UrlFetchApp à la place de l'API d'Anthropic (aucun appel réseau). Données INVENTÉES (vaches 99xx, clé fausse).
   1. « Autre » : « réforme, elle part lundi » → vache réformée, CACHÉE partout : cartes (action jour), messages de 13 h,
      message « vache qui se dégrade » ; Kevin et Xavier voient le message dans Messages (filtre du lot a).
   2. Note « couchée, ne mange plus » pendant une panne de l'API → en_attente, jamais bloquant, mais la vache passe en
      « températures d'abord, diagnostic obligatoire » et Kevin et Xavier reçoivent le message URGENT (visible dans Messages).
   3. Note pas grave comprise → la vache sort de la liste ; au passage suivant elle s'aggrave → elle revient sans note possible,
      et le message « URGENT : vache qui se dégrade » est visible pour un salarié dans Messages.
   4. Claude qui ajoute un produit et une dose → refusé (note en attente), rien de tel dans la réponse.
   5. La clé n'est dans aucune réponse, aucun onglet, aucun cache, aucune propriété autre que la sienne.
   Usage : node tests/fusion_v061_gs_test.js */
'use strict';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };

const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Sante6Noyau.gs', 'apps-script/Sante6.gs', 'apps-script/Assistant.gs', 'apps-script/SanteAttention.gs']);
const G = g.G;
const CLE = 'sk-ant-api03-FAUXFUSION' + 'y'.repeat(40) + '-test';   // fausse clé de test
g.props.ANTHROPIC_API_KEY = CLE;
g.props.API_CLES = JSON.stringify({
  CLEKEVIN000000000001: {prenom: 'Kevin', role: 'kevin', actif: true},
  CLELEA00000000000001: {prenom: 'Léa', role: 'salarie', actif: true},
  CLEXAVIER00000000001: {prenom: 'Xavier', role: 'responsable', actif: true},
  CLEZOE00000000000001: {prenom: 'Zoé', role: 'chauffeur', actif: true}
});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa'}, {prenom: 'Xavier', role: 'responsable'}, {prenom: 'Zoé', role: 'chauffeur'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', X = 'CLEXAVIER00000000001', Z = 'CLEZOE00000000000001';

const p2 = x => String(x).padStart(2, '0');
const isoJ = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const isoH = d => isoJ(d) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':00';
const NORM = {lait: 36, rumination: 480, temp_lait_max: 38.8};
const vache = (numero, o = {}) => ({numero, niveau_attention: 30, jours_lactation: 150, criteres: ['Conductivité'], pourquoi: ['Conductivité en hausse'],
  mesures: {dernieres_24h: Object.assign({lait: 34, rumination: 470, temp_lait_max: 38.8}, o.d || {})}, normale: NORM, revoir: o.revoir || undefined,
  v6: {lot: 'Lot de test', quartiers: {AVG: {conductivite: 5.0}, AVD: {conductivite: 5.1}, ARG: {conductivite: 6.2, alerte: true}, ARD: {conductivite: 5.0}}, alertes_robot: []}});
const liste = (genere, passage, vaches) => { g.drive.fichiers.LISTE_FUSION = {getDataAsString: () => JSON.stringify({genere_le: genere, passage, vaches})}; g.props.SANTE_LISTE_FICHIER = 'LISTE_FUSION'; delete g.cache.sante_v03; };
const jour = cle => { const r = g.appel(cle, 'jour', {}); if (!r.ok) throw new Error('jour : ' + r.erreur); return r.sante; };
const num = s => (s.vaches || []).map(v => String(v.numero));
const de = (s, x) => (s.vaches || []).find(v => String(v.numero) === x);
const messages = cle => g.appel(cle, 'socle.messages', {}).liste || [];

/* faux Claude */
let scenario = null; const appels = [];
const reponse = (code, corps) => ({getResponseCode: () => code, getContentText: () => typeof corps === 'string' ? corps : JSON.stringify(corps)});
const claude = obj => reponse(200, {id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn',
  content: [{type: 'text', text: JSON.stringify(obj)}], usage: {input_tokens: 700, output_tokens: 150}});
G.UrlFetchApp = {fetch: (url, opts) => { appels.push({url, opts}); return scenario(url, opts); }};
let idn = 0; const reponses = [];
const note = (cle, animal, texte, motif) => { const r = g.appel(cle, 'assistant.note', {_ecriture: true, _id: 'fus' + (++idn), _cree: Date.now(), _envoi: Date.now(), animal, motif: motif || 'note', texte, source: 'vocal'}); reponses.push(r); return r; };
let k = 1; const plus = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
while (plus(k).getDay() !== 1) k++;
const LUNDI = isoJ(plus(k));

/* ---------- liste du matin ---------- */
liste(isoH(new Date(Date.now() - 6 * 3600e3)), '05:00', [vache('9901'), vache('9902'), vache('9903'), vache('9904'), vache('9905')]);
let s = jour(L);
ok(num(s).length === 5 && de(s, '9901').attention.ligne === 'Suspicion mammite · arrière gauche · légère', 'matin : 4 cartes, une ligne courte par vache');

/* ---------- 1. Autre : réforme, elle part lundi ---------- */
scenario = () => claude({texte_propre: 'Réforme. Elle part lundi.', categorie: 'reforme_depart', date_depart: LUNDI, actions: ['arreter_diagnostic', 'couper_alertes', 'prevenir']});
let r = note(L, '9901', '9901 réforme elle part lundi', 'autre');
ok(r.ok && r.statut === 'compris' && r.categorie === 'reforme_depart' && r.date_depart === LUNDI && r.actions.includes('couper_alertes'), 'Autre « réforme, elle part lundi » : comprise, départ ' + LUNDI);
ok(r.prevenir.includes('Kevin') && r.prevenir.includes('Xavier'), 'réforme : Kevin et Xavier prévenus');
s = jour(L);
ok(!num(s).includes('9901') && (s.attention_vues || []).some(v => v.numero === '9901' && v.etat === 'sortie'), 'réformée : plus de carte pour le salarié (rangée dans « Sorties »)');
ok(!num(jour(K)).includes('9901'), 'réformée : plus de carte pour Kevin non plus');
ok(messages(K).some(m => m.de === 'Léa' && /9901 réformée/.test(m.texte)) && messages(X).some(m => m.de === 'Léa' && /9901 réformée/.test(m.texte)), 'réforme : le message (au nom du salarié) est visible dans Messages pour Kevin et Xavier');

r = note(L, '9905', '9905 réforme elle part lundi', 'autre');
ok(r.statut === 'compris' && !num(jour(L)).includes('9905'), '2e réformée (9905) : cachée aussi');
/* Kevin, 20/12 à 21 h : pas de retour à une date. Départ passé de 10 jours : toujours cachée. */
{ const R = g.feuilles['Réformes'].d, avantR = R.map(l => l.slice()), vieux = isoJ(plus(-10));
  R.slice(1).forEach(l => { l[1] = "'" + vieux; }); delete g.cache.assistant_etat_v1;
  ok(!num(jour(L)).includes('9901') && !num(jour(L)).includes('9905'), 'réformée dont le départ est passé de 10 jours : toujours cachée (elle ne revient que si elle s\'aggrave)');
  avantR.forEach((l, i) => { R[i] = l; }); delete g.cache.assistant_etat_v1; }

/* ---------- 2. grave pendant une panne de l'API ---------- */
scenario = () => reponse(500, {type: 'error', error: {type: 'api_error', message: 'panne (test) ' + CLE}});
r = note(L, '9902', 'elle est couchée et ne mange plus');
ok(r.ok && r.statut === 'en_attente' && r.categorie === 'grave' && /Note gardée/.test(r.message), 'panne de l\'API + « couchée, ne mange plus » : note gardée (en_attente), classée grave, salarié pas bloqué');
s = jour(L);
ok(de(s, '9902') && de(s, '9902').attention.temperatures_obligatoires === true && de(s, '9902').attention.diagnostic_obligatoire === true && de(s, '9902').attention.note_possible === false, 'note grave : la vache reste, températures d\'abord, diagnostic obligatoire, plus de note rapide');
ok(messages(K).some(m => /^URGENT : 9902/.test(m.texte)) && messages(X).some(m => /^URGENT : 9902/.test(m.texte)), 'note grave : message URGENT visible pour Kevin et Xavier');
delete g.cache.assistant_pause;
/* Kevin, 20/12 à 21 h : le diagnostic reste obligatoire jusqu'à ce qu'il soit fait, même 30 jours après la note grave */
{ const N = g.feuilles['Assistant notes'].d, lig = N.find(l => String(l[4]).replace(/^'/, '') === '9902'), q0 = lig[1];
  lig[1] = new Date(Date.now() - 30 * 864e5); delete g.cache.assistant_etat_v1;
  const v = G.santeApi_().vaches.find(x => String(x.numero) === '9902');
  ok(v.assistant && v.assistant.diagnostic_obligatoire === true, 'note grave vieille de 30 jours, pas de diagnostic fait : toujours « diagnostic obligatoire »');
  lig[1] = q0; delete g.cache.assistant_etat_v1; }

/* ---------- 4. Claude ajoute un produit et une dose → refusé ---------- */
scenario = () => claude({texte_propre: 'Je la surveille. Donner un antibiotique 20 ml.', categorie: 'a_surveiller', date_depart: null, actions: ['arreter_diagnostic']});
r = note(L, '9904', 'quelques grumeaux je la surveille');
ok(r.ok && r.statut === 'en_attente' && !r.texte_propre && !/antibio|20 ml/i.test(JSON.stringify(r)), 'Claude ajoute un produit et une dose : réponse refusée, note en attente, rien de tel renvoyé');
ok(num(jour(L)).includes('9904'), 'note en attente : la vache reste dans la liste');

/* ---------- 3. note pas grave, puis elle s'aggrave au passage suivant ---------- */
scenario = () => claude({texte_propre: 'Quelques grumeaux. Je la surveille.', categorie: 'a_surveiller', date_depart: null, actions: ['arreter_diagnostic']});
r = note(L, '9903', 'quelques grumeaux je la surveille');
ok(r.statut === 'compris' && r.categorie === 'a_surveiller', 'note pas grave : comprise');
s = jour(L);
ok(!num(s).includes('9903') && (s.attention_vues || []).some(v => v.numero === '9903' && v.etat === 'vue'), 'vue avec une note : sortie de la liste');
/* passage de 13 h : 9903 a perdu 30 % de lait ; 9901 (réformée, mêmes chiffres) et 9904 sont « à revoir » ; 9905 (réformée) s'aggrave */
liste(isoH(new Date(Date.now() + 60e3)), '13:00', [vache('9901', {revoir: {heure: '13:00', raisons: ['activité en baisse'], pire: true}}), vache('9902'),
  vache('9903', {d: {lait: 22}}), vache('9904', {revoir: {heure: '13:00', raisons: ['lait −25 % depuis ce matin'], pire: true}}), vache('9905', {d: {lait: 15}})]);
s = jour(L);
ok(de(s, '9903') && de(s, '9903').attention.etat === 'aggrave' && de(s, '9903').attention.note_possible === false && de(s, '9903').attention.temperatures_obligatoires === true, 'passage suivant : 9903 s\'aggrave, revient sans note rapide, températures obligatoires');
ok(!num(s).includes('9901'), 'passage suivant : la réformée qui ne s\'aggrave pas reste cachée (même « à revoir » dans la liste de 13 h)');
ok(de(s, '9905') && de(s, '9905').attention.etat === 'aggrave' && de(s, '9905').attention.temperatures_obligatoires === true, 'passage suivant : la réformée qui S\'AGGRAVE revient (températures puis diagnostic) : ' + ((de(s, '9905') || {attention: {aggrave: {raisons: []}}}).attention.aggrave.raisons.join(', ')));
const avant = g.feuilles.Messages.d.length;
g.executer('santeRevoirPrevenir_({})');
g.executer('santeAttentionPrevenir_({})');
const nouveaux = g.feuilles.Messages.d.slice(avant).map(l => String(l[4]));
ok(nouveaux.length === 2 && nouveaux.every(t => /^URGENT : vache qui se dégrade/.test(t)), 'relevé : 2 messages « URGENT : vache qui se dégrade » (13 h, et vache vue avec une note)');
ok(nouveaux.every(t => !/9901/.test(t)) && nouveaux.some(t => /9904/.test(t)) && nouveaux.some(t => /9903/.test(t) && /9905/.test(t)), 'la réformée 9901 n\'est dans aucun des deux ; 9904, 9903 et la réformée qui s\'aggrave (9905) y sont');
ok(messages(Z).filter(m => /^URGENT : vache qui se dégrade/.test(m.texte)).length === 2 && messages(X).filter(m => /^URGENT : vache qui se dégrade/.test(m.texte)).length === 2, 'ces alertes passent le filtre de Messages (salarié et Xavier)');
/* températures → chemin normal */
r = g.appel(L, 'vaches_voir.temperatures', {_ecriture: true, _id: 'fusT1', animal: '9903', temperature_rectale: 39.6, temperature_vaginale: 39.4, raison: 'aggrave'});
ok(r.ok && r.enregistre, 'températures rectale et vaginale enregistrées');
ok(de(jour(L), '9903').attention.temperatures_obligatoires === false, 'ensuite la vache reprend le chemin normal (diagnostic)');
r = g.appel(L, 'vaches_voir.temperatures', {_ecriture: true, _id: 'fusT2', animal: '9905', temperature_rectale: 39.9, temperature_vaginale: 39.7, raison: 'aggrave'});
s = jour(L);
ok(r.ok && de(s, '9905') && de(s, '9905').attention.temperatures_obligatoires === false, 'réformée qui s\'est aggravée : températures prises, elle reste dans la liste pour le diagnostic');
ok(G.ASSISTANT_REGLAGES.some(x => x.cle === 'assistant.traitements_jours' && x.defaut === 60) && G.assistantTraitementsJours_() === 60, 'délai viande avant un départ : traitements cherchés 60 jours en arrière (réglage assistant.traitements_jours)');

/* ---------- coût : Kevin et Xavier seulement, jamais « ajouter des fonds » ---------- */
const c = g.appel(K, 'assistant.cout', {});
ok(c.ok && c.appels >= 3 && typeof c.dollars === 'number' && c.cle_presente === true && !/fonds|recharg|acheter|carte/i.test(JSON.stringify(c)), 'assistant.cout : total du mois pour Kevin, aucune proposition d\'ajouter des fonds');
ok(g.appel(X, 'assistant.cout', {}).ok === true && g.appel(L, 'assistant.cout', {}).ok === false, 'assistant.cout : Xavier oui, un salarié non');

/* ---------- 5. la clé nulle part ---------- */
const tout = JSON.stringify(reponses) + JSON.stringify(c) + JSON.stringify(Object.keys(g.feuilles).map(n => g.feuilles[n].d)) + JSON.stringify(g.cache)
  + JSON.stringify(Object.keys(g.props).filter(n => n !== 'ANTHROPIC_API_KEY').map(n => g.props[n]));
ok(tout.indexOf(CLE) < 0 && !/sk-ant-/.test(tout), 'la clé n\'est dans aucune réponse, aucun onglet, aucun cache, aucune autre propriété');
ok(appels.length >= 3 && appels.every(a => a.url === 'https://api.anthropic.com/v1/messages' && a.opts.headers['x-api-key'] === CLE && a.opts.muteHttpExceptions === true), 'appels : seulement à l\'API d\'Anthropic, clé dans l\'en-tête');
ok(appels.every(a => { const b = JSON.parse(a.opts.payload); return b.model === 'claude-haiku-5-5' && b.max_tokens >= 800 && !/Léa|Kevin|Xavier/.test(b.messages[0].content); }), 'appels : modèle claude-haiku-5-5, max_tokens ≥ 800, aucun prénom envoyé');

console.log(`\nfusion_v061_gs_test : ${nOk} OK, ${nKo} échec(s)`); process.exit(nKo ? 1 : 0);
