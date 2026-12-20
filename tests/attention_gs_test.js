/* Tests node (sans Google) du lot b de la v0.6.1 : apps-script/SanteAttention.gs (cartes « attention santé » courtes, notes,
   vache qui s'aggrave), avec Api.gs, Sante.gs et les faux services de tests/faux_google.js. Données INVENTÉES (numéros 98xx).
   Le serveur de l'action assistant.note (lot e) est IMITÉ ici, conforme au contrat du brief v0.6.1 (aucun appel à l'API Anthropic).
   1. Calcul d'une vache : grave / légère (lait ≤ 50 %, T° du lait + 1 °C, rumination effondrée), quartier dont la conductivité
      monte le plus, retard au robot à partir de 12 h, fraîche vêlée jusqu'à 14 jours — cas juste en dessous et juste au-dessus.
   2. « S'aggrave » : chaque règle juste en dessous et juste au-dessus.
   3. Parcours par l'API : note → la vache sort de la liste ; vache grave : la note ne la sort pas ; liste suivante : elle
      s'aggrave → revient sans note, températures obligatoires ; message URGENT une seule fois ; températures → chemin normal ;
      note en attente puis relue ; « Autre » réforme → sortie ; note grave ; signalée couchée → grave ; trace pour Kevin et Xavier.
   4. Réglages : déclarés au serveur et au téléphone (mêmes clés, défauts, titres) ; un réglage changé change le calcul.
   node tests/attention_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const F = require('./faux_google');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const K = 'KEVINCLETEST000001', X = 'XAVIERCLETEST00001', E = 'ELISECLETEST000001';
const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/SanteAttention.gs']);
const G = g.G;
g.props.API_CLES = JSON.stringify({
  KEVINCLETEST000001: {prenom: 'Kevin', role: 'kevin', actif: true}, XAVIERCLETEST00001: {prenom: 'Xavier', role: 'salarie', actif: true},
  ELISECLETEST000001: {prenom: 'Elise', role: 'salarie', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Xavier', role: 'salarie'}, {prenom: 'Elise', role: 'salarie'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
const regler = (cle, v) => g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, ' + JSON.stringify(cle) + ', ' + JSON.stringify(v) + ', "", "test")');
const R = () => JSON.parse(JSON.stringify(G.santeAttentionReglages_()));
const J = o => JSON.parse(JSON.stringify(o));

/* ---------- 1. calcul d'une vache (pur) ---------- */
const NORM = {lait: 40, rumination: 500, temp_lait_max: 38.6};
const vache = (o = {}) => Object.assign({numero: '9801', jours: 120, criteres: ['Conductivité'], pourquoi: ['Conductivité en hausse'],
  mesures: {dernieres_24h: Object.assign({lait: 36, rumination: 480, temp_lait_max: 38.8}, o.d || {})}, normale: Object.assign({}, NORM, o.n || {}),
  v6: Object.assign({quartiers: {AVG: {conductivite: 5.0, alerte: false}, AVD: {conductivite: 5.1, alerte: false}, ARG: {conductivite: 6.2, alerte: true}, ARD: {conductivite: 5.0, alerte: false}}, alertes_robot: []}, o.v6 || {})}, o.v || {});
const calc = (v, brut, genere) => J(G.santeAttentionCalcul_(v, brut || null, R(), genere || '2026-12-20T05:10:00'));
let a = calc(vache());
ok(a.maladie === 'mammite' && a.quartier === 'ARG' && a.gravite === 'legere' && a.ligne === 'Suspicion mammite · arrière gauche · légère', 'mammite légère, arrière gauche : « ' + a.ligne + ' »');
a = calc(vache({d: {lait: 19.96}}));       // 49,9 %
ok(a.gravite === 'grave' && a.ligne === 'Suspicion mammite · arrière gauche · grave' && /lait des 24 h à 50 % de sa normale/.test(a.grave_si[0]), 'lait 49,9 % de sa normale : grave (« ' + a.ligne + ' »)');
ok(calc(vache({d: {lait: 20}})).gravite === 'grave', 'lait à 50 % juste : grave (≤ 50 %)');
ok(calc(vache({d: {lait: 20.04}})).gravite === 'legere', 'lait à 50,1 % : légère');
ok(calc(vache({d: {temp_lait_max: 39.6}})).gravite === 'grave', 'T° du lait +1,0 °C : grave');
ok(calc(vache({d: {temp_lait_max: 39.3}, n: {temp_lait_max: 38.3}})).gravite === 'grave', 'T° du lait 39,3 sur 38,3 (+1 °C, arrondi des décimales) : grave');
ok(calc(vache({d: {temp_lait_max: 39.5}})).gravite === 'legere', 'T° du lait +0,9 °C : légère');
/* Kevin, 20/12 à 21 h : « rumination effondrée » = 65 % de sa normale ou moins (arbre de tri tiré de l'historique Horizon) */
ok(calc(vache({d: {rumination: 325}})).gravite === 'grave' && /rumination effondrée \(65 %/.test(calc(vache({d: {rumination: 325}})).grave_si[0]), 'rumination à 65 % : effondrée, grave');
ok(calc(vache({d: {rumination: 330}})).gravite === 'legere', 'rumination à 66 % : légère');
ok(G.ATTENTION_REGLAGES.find(x => x.cle === 'sante.attention.grave_rumination_pct').defaut === 65 && G.ATTENTION_REGLAGES.find(x => x.cle === 'sante.attention.aggrave_rumination_pct').defaut === 50, 'réglages : effondrée 65 %, « s\'aggrave » sous 50 % (inchangé)');
a = calc(vache({d: {lait: null, rumination: null, temp_lait_max: null}, n: {lait: null, rumination: null, temp_lait_max: null}}));
ok(a.gravite === null && a.ligne === 'Suspicion mammite · arrière gauche', 'sans chiffres : pas de gravité écrite (« ' + a.ligne + ' »)');
/* quartier */
a = calc(vache({v6: {quartiers: {AVG: {conductivite: 5.0}, AVD: {conductivite: 5.9}, ARG: {conductivite: 6.2}, ARD: {conductivite: 5.0}}}}),
  {v6: {quartiers: {AVD: {conductivite_normale: 5.0}, ARG: {conductivite_normale: 6.1}, AVG: {conductivite_normale: 5.0}, ARD: {conductivite_normale: 5.0}}}});
ok(a.quartier === 'AVD' && a.quartier_txt === 'avant droit', 'normale par quartier écrite par le PC : le quartier qui MONTE le plus (avant droit, +0,9), pas le plus haut');
a = calc(vache({v6: {quartiers: {AVG: {conductivite: null, alerte: true}, AVD: null, ARG: null, ARD: null}}}));
ok(a.quartier === 'AVG', 'seulement une alerte sur un quartier : avant gauche');
a = calc(vache({v6: {quartiers: null}, v: {criteres: ['Conductivité ArD'], pourquoi: []}}));
ok(a.quartier === 'ARD' && a.ligne.indexOf('arrière droit') > 0, 'quartier lu dans l\'alerte « Conductivité ArD »');
/* retard au robot (décision de Kevin : à partir de 12 h) */
const retard = (h, txt) => calc(vache({v: {criteres: ['Chute de lait'], pourquoi: [txt || 'Lait −30 % en 24 h']}, d: {lait: 15}}), {v6: {heures_sans_robot: h}});
a = retard(19);
ok(a.cause && a.cause.type === 'retard_robot' && a.ligne === 'Chute de lait due au retard au robot (19 h). La ramener.' && a.gravite === null, 'retard 19 h : « ' + a.ligne + ' », pas de gravité');
ok(retard(12).cause && retard(12).cause.type === 'retard_robot', 'retard 12 h juste : cause écrite (à partir de 12 h)');
ok(!retard(11.9).cause && retard(11.9).gravite === 'grave', 'retard 11,9 h : pas de cause, la chute de lait compte (grave)');
a = calc(vache({v: {criteres: ["Temps d'absence"], pourquoi: ['Pas venue au robot depuis 30 h']}}));
ok(a.retard_h === 30 && a.ligne === 'Retard au robot (30 h). La ramener.', 'retard lu dans la raison « Pas venue au robot depuis 30 h » : « ' + a.ligne + ' »');
a = calc(vache({v: {criteres: ['Chute de lait']}}), {v6: {derniere_traite: '2026-12-19T10:10:00'}}, '2026-12-20T05:10:00');
ok(a.retard_h === 19 && /19 h/.test(a.ligne), 'retard calculé depuis la dernière traite écrite par le PC (19 h)');
/* fraîche vêlée (décision de Kevin : jusqu'à 14 jours, pas comparée à sa normale) */
a = calc(vache({v: {numero: '9806', jours: 6, criteres: ['Performance fraîche vêlée'], pourquoi: ['Ingestion en baisse']}, d: {lait: 10}, v6: {quartiers: null}}));
ok(a.fraiche && a.gravite === null && a.ligne === 'Fraîche vêlée (6 j) · règles des fraîches · BHB à faire (J4 à J8)', 'fraîche de 6 j : pas comparée à sa normale (« ' + a.ligne + ' »)');
a = calc(vache({v: {jours: 6, criteres: ['Performance fraîche vêlée'], pourquoi: []}, v6: {quartiers: null}}), {v6: {ingestion_pct_fraiches: 62}});
ok(a.ligne === 'Fraîche vêlée (6 j) · ingestion à 62 % des fraîches saines · BHB à faire (J4 à J8)', 'fraîche : ingestion comparée aux fraîches saines (donnée du PC)');
ok(calc(vache({v: {jours: 14}, d: {lait: 10}})).fraiche && calc(vache({v: {jours: 14}, d: {lait: 10}})).gravite === null, 'vêlée il y a 14 j juste : encore fraîche');
ok(!calc(vache({v: {jours: 15}, d: {lait: 10}})).fraiche && calc(vache({v: {jours: 15}, d: {lait: 10}})).gravite === 'grave', 'vêlée il y a 15 j : comparée à sa normale (grave)');
ok(calc(vache({v: {jours: 2, criteres: [], pourquoi: []}, v6: {quartiers: null}})).ligne === 'Fraîche vêlée (2 j) · règles des fraîches · BHB à J4 à J8', 'fraîche de 2 j : prochain BHB à J4 à J8');
ok(calc(vache({v: {jours: 10}})).ligne === 'Suspicion mammite · arrière gauche · fraîche vêlée (10 j)', 'fraîche avec mammite : la ligne dit les deux');
a = calc(vache({v: {jours: 2, criteres: ['Inactif', "Temps d'absence"], pourquoi: ['Inactive depuis 18 h', 'Pas venue au robot depuis 30 h']}, v6: {quartiers: null}}));
ok(a.cause.type === 'fraiche' && a.ligne === 'Fraîche vêlée (2 j) · pas venue au robot depuis 30 h · BHB à J4 à J8', 'fraîche de 2 j absente du robot : règles des fraîches d\'abord, le retard dans sa ligne (« ' + a.ligne + ' »)');
a = calc(vache({v: {criteres: ['Rumination'], pourquoi: ['Rumination en baisse de 30 %']}, v6: {quartiers: null}}));
ok(a.maladie === null && a.ligne === 'À examiner · Rumination en baisse de 30 %', 'sans maladie évidente : « ' + a.ligne + ' »');
ok(calc(vache({v: {criteres: ['Boiterie'], pourquoi: []}, v6: {quartiers: null}})).ligne === 'Suspicion boiterie', 'boiterie : « Suspicion boiterie » (gravité écrite seulement si grave)');

/* ---------- 2. « s'aggrave » : chaque règle juste en dessous et juste au-dessus ---------- */
const snap = {genere: '2026-12-20T05:10:00', lait: 36, rumination: 480, temp_lait: 38.8, conductivite: {AVG: 5.0, AVD: 5.1, ARG: 6.2, ARD: 5.0}, alertes: ['conductivite', 'alerte arg'], retard_h: 2};
const ag = (o, s) => { const v = vache(o); v.attention = calc(v); return J(G.santeAttentionAggrave_(v, s || snap, R())); };
ok(ag({}).length === 0, 'même état qu\'à la note : ne s\'aggrave pas');
ok(ag({d: {lait: 27.96}}).some(x => /lait à 70 % de sa normale/.test(x)), 'lait 69,9 % de sa normale : s\'aggrave');
ok(ag({d: {lait: 28}}, Object.assign({}, snap, {lait: 30})).length === 0, 'lait à 70 % juste (et −6,7 % depuis la note) : ne s\'aggrave pas (« sous 70 % »)');
ok(ag({d: {lait: 28.8}}).some(x => /lait −20 % depuis la note/.test(x)), 'lait −20 % depuis la note (36 → 28,8) : s\'aggrave');
ok(ag({d: {lait: 29.2}}).length === 0, 'lait −18,9 % depuis la note : ne s\'aggrave pas');
ok(ag({d: {rumination: 245}}).some(x => /rumination à 49 %/.test(x)), 'rumination à 49 % de sa normale : s\'aggrave');
ok(ag({d: {rumination: 250}}).length === 0, 'rumination à 50 % juste : ne s\'aggrave pas (« sous 50 % »)');
ok(ag({d: {temp_lait_max: 39.5}}).some(x => /T° du lait 39,5 °C/.test(x)), 'T° du lait 39,5 °C : s\'aggrave');
ok(ag({d: {temp_lait_max: 39.4}}).length === 0, 'T° du lait 39,4 °C : ne s\'aggrave pas');
/* v0.6.1, Kevin le 20/12 à 21 h 40 : « conductivité en hausse » = +10 % ou plus sur un quartier depuis la note */
const condArg = c => ag({v6: {quartiers: {AVG: {conductivite: 5.0}, AVD: {conductivite: 5.1}, ARG: {conductivite: c, alerte: true}, ARD: {conductivite: 5.0}}}});
ok(condArg(6.82).some(x => /conductivité en hausse \(arrière gauche, \+10 %\)/.test(x)), 'conductivité +10 % (6,2 → 6,82) : en hausse (« ' + condArg(6.82).join(', ') + ' »)');
ok(condArg(6.758).length === 0, 'conductivité +9 % (6,2 → 6,758) : pas en hausse');
ok(condArg(6.3).length === 0, 'conductivité 6,2 → 6,3 (+1,6 %) : plus en hausse (avant : toute hausse comptait)');
ok(condArg(6.2).length === 0, 'conductivité égale : pas en hausse');
ok(G.ATTENTION_REGLAGES.find(x => x.cle === 'sante.attention.aggrave_conductivite_pct').defaut === 10 && !G.ATTENTION_REGLAGES.some(x => x.cle === 'sante.attention.aggrave_conductivite'), 'réglage « conductivité en hausse » : +10 % par défaut (sante.attention.aggrave_conductivite_pct)');
/* v0.6.1, Kevin le 20/12 à 21 h 40 : une vache DÉJÀ sous 70 % à la note ne revient que si son lait baisse encore (−20 % depuis la note) */
const s65 = Object.assign({}, snap, {lait: 26, lait_pct: 65});              // 26 kg = 65 % de sa normale (40 kg) au moment de la note
ok(ag({d: {lait: 25.6}}, s65).length === 0, 'lait à 65 % à la note puis 64 % : ne revient pas (déjà sous 70 %, baisse de 1,5 %)');
ok(ag({d: {lait: 20.8}}, s65).some(x => /lait −20 % depuis la note/.test(x)) && !ag({d: {lait: 20.8}}, s65).some(x => /lait à \d+ % de sa normale/.test(x)), 'lait à 65 % à la note puis 52 % (−20 %) : revient (« ' + ag({d: {lait: 20.8}}, s65).join(', ') + ' »)');
ok(ag({d: {lait: 25.6, temp_lait_max: 39.6}}, s65).some(x => /T° du lait 39,6 °C/.test(x)), 'déjà sous 70 % à la note : une autre règle (T° du lait 39,6 °C) la fait revenir');
{ const sAncien = Object.assign({}, snap, {lait: 26}); delete sAncien.lait_pct;   // ancien instantané (sans lait_pct) : % recalculé avec sa normale
  ok(ag({d: {lait: 25.6}}, sAncien).length === 0 && ag({d: {lait: 20.8}}, sAncien).length === 1, 'ancien instantané sans lait_pct : même règle (65 % → 64 % : non ; → 52 % : oui)'); }
ok(ag({d: {lait: 27.96}}, Object.assign({}, snap, {lait: 28.4, lait_pct: 71})).some(x => /lait à 70 % de sa normale/.test(x)), 'au-dessus de 70 % à la note (71 %) puis 69,9 % : revient (inchangé)');
{ const v = vache({d: {lait: 26}}); v.attention = calc(v); const i = J(G.santeAttentionInstantane_(v, '2026-12-20T05:10:00'));
  ok(i.lait === 26 && i.lait_pct === 65 && i.conductivite.ARG === 6.2, 'instantané pris à la note : lait en % de sa normale (65 %) et conductivité par quartier'); }
ok(ag({v: {criteres: ['Conductivité', 'Chute de lait']}}).some(x => /nouvelle alerte du robot \(chute de lait\)/.test(x)), 'nouvelle alerte « Chute de lait » : s\'aggrave');
ok(ag({}, Object.assign({}, snap, {alertes: ['conductivite', 'alerte arg', 'chute de lait']})).length === 0, 'une alerte de moins : ne s\'aggrave pas');
ok(ag({v: {pourquoi: ['Pas venue au robot depuis 12 h']}}).some(x => /pas venue au robot depuis 12 h/.test(x)), 'pas venue au robot depuis 12 h : s\'aggrave');
ok(ag({v: {pourquoi: ['Pas venue au robot depuis 11,9 h']}}).length === 0, 'pas venue au robot depuis 11,9 h : ne s\'aggrave pas');
{ const v = vache({v: {jours: 8}, d: {lait: 5, rumination: 100}}); v.attention = calc(v);
  ok(J(G.santeAttentionAggrave_(v, Object.assign({}, snap, {lait: 5, rumination: 100}), R())).length === 0, 'fraîche : lait et rumination pas comparés à sa normale'); }

/* ---------- 3. parcours par l'API, avec un FAUX serveur de assistant.note conforme au contrat ---------- */
/* le faux serveur (lot e) : catégorie d'après des mots, jamais d'appel à l'API ; « [panne] » = l'API n'a pas répondu */
g.executer(`
var FAUX_NOTE_N = 0;
function mod_assistant_note_(u, p) {
  var t = String(p.texte || "").toLowerCase(), panne = /\\[panne\\]/.test(t), id = "N" + (++FAUX_NOTE_N);
  var rep = panne ? { statut: "en_attente", note_id: id, texte_propre: "", categorie: /couchee/.test(t) ? "grave" : null, date_depart: null, actions: /couchee/.test(t) ? ["prevenir"] : [], prevenir: [], message: "Note gardée. Claude la relira.", delai_viande: null }
    : /reforme|part lundi/.test(t) ? { statut: "compris", note_id: id, texte_propre: "Réformée, départ lundi.", categorie: "reforme_depart", date_depart: "2026-12-21",
        actions: ["arreter_diagnostic", "couper_alertes", "prevenir"], prevenir: ["Kevin", "Xavier"], message: "Notée réformée, départ lundi 21/12.", delai_viande: { fin: "2026-12-24 18:00", bloque_depart: true } }
    : /couchee|ne mange plus/.test(t) ? { statut: "compris", note_id: id, texte_propre: "Couchée, ne mange plus.", categorie: "grave", date_depart: null, actions: ["prevenir"], prevenir: ["Kevin", "Xavier"], message: "Grave : diagnostic obligatoire.", delai_viande: null }
    : { statut: "compris", note_id: id, texte_propre: "Grumeaux légers, à surveiller.", categorie: "a_surveiller", date_depart: null, actions: [], prevenir: [], message: "Note prise : à surveiller.", delai_viande: null };
  return rep;                                   // Api.gs garde la note (santeAttentionNote_) après cette réponse
}
function relire_(animal, id) { santeAttentionNote_({ prenom: "Appli" }, { animal: animal, motif: "note" }, { statut: "compris", note_id: id, texte_propre: "Relue : rien de grave.", categorie: "deja_vue", actions: [], message: "Relue." }); }`);
const p2 = x => String(x).padStart(2, '0');
const isoH = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':00';
const ilYaH = h => isoH(new Date(Date.now() - h * 3600e3));
const brutV = (numero, o = {}) => ({numero, niveau_attention: 30, jours_lactation: o.jours || 120, criteres: o.criteres || ['Conductivité'], pourquoi: o.pourquoi || ['Conductivité en hausse'],
  mesures: {dernieres_24h: Object.assign({lait: 36, rumination: 480, temp_lait_max: 38.8}, o.d || {})}, normale: NORM,
  v6: {quartiers: o.q || {AVG: {conductivite: 5.0}, AVD: {conductivite: 5.1}, ARG: {conductivite: 6.2, alerte: true}, ARD: {conductivite: 5.0}}, alertes_robot: o.alertes || []}});
const liste = (genere, vaches) => { g.drive.fichiers.LISTE_ATT = {getDataAsString: () => JSON.stringify({genere_le: genere, passage: '5h', vaches})}; g.props.SANTE_LISTE_FICHIER = 'LISTE_ATT'; delete g.cache.sante_v03; };
const jour = cle => { const r = g.appel(cle, 'jour', {}); assert.ok(r.ok, 'jour : ' + (r.erreur || '')); return r.sante; };
const num = s => (s.vaches || []).map(v => String(v.numero));
const de = (s, x) => (s.vaches || []).find(v => String(v.numero) === x);
const vue = (s, x) => (s.attention_vues || []).find(v => String(v.numero) === x);
const ecrire = (cle, action, d) => g.appel(cle, action, Object.assign({_ecriture: true, _id: 'id' + Math.random().toString(36).slice(2)}, d));
const urgents = () => (g.feuilles.Messages ? g.feuilles.Messages.d.slice(1) : []).filter(m => /^URGENT : vache qui se dégrade/.test(String(m[4])));

const L1 = ilYaH(6);
liste(L1, [brutV('9810'), brutV('9811', {d: {lait: 18}}), brutV('9812'), brutV('9813'), brutV('9814'), brutV('9815'), brutV('9816', {criteres: ['Activité'], pourquoi: ['Activité en baisse'], q: null})]);
let s = jour(E);
ok(num(s).length === 7 && de(s, '9810').attention.ligne === 'Suspicion mammite · arrière gauche · légère' && de(s, '9811').attention.gravite === 'grave', 'liste : chaque vache a sa ligne (9810 légère, 9811 grave)');
ok(de(s, '9811').attention.diagnostic_obligatoire === true && de(s, '9811').attention.note_possible === true && de(s, '9810').attention.diagnostic_obligatoire === false, 'grave dès le départ : diagnostic obligatoire, note possible en plus');
ok(G.santeApi_().vaches.every(v => v.attention && !('etat' in v.attention)), 'la liste gardée en cache n\'est jamais modifiée par la personne');
/* note sur 9810 : elle sort de la liste ; sur 9811 (grave) : elle reste */
let r = ecrire(E, 'assistant.note', {animal: '9810', motif: 'note', texte: 'quelques grumeaux, je la surveille', source: 'vocal', _cree: Date.now() - 60000});
ok(r.ok && r.statut === 'compris' && r.categorie === 'a_surveiller', 'faux serveur de assistant.note : réponse du contrat');
r = ecrire(E, 'assistant.note', {animal: '9811', motif: 'note', texte: 'grumeaux, quartier dur', source: 'texte'});
s = jour(E);
ok(!num(s).includes('9810') && vue(s, '9810') && vue(s, '9810').etat === 'vue' && vue(s, '9810').derniere.texte_propre === 'Grumeaux légers, à surveiller.', 'vue avec une note : 9810 sort de la liste (« vues avec une note »)');
const lignesAtt = () => g.feuilles.Sante_attention.d.length;
const avantDouble = lignesAtt();
g.executer('santeAttentionNote_({prenom: "Elise"}, {animal: "9810", motif: "note", texte: "quelques grumeaux, je la surveille"}, {statut: "compris", note_id: "N1", texte_propre: "Grumeaux légers, à surveiller.", categorie: "a_surveiller", actions: [], message: "Note prise : à surveiller."})');
ok(lignesAtt() === avantDouble + 1 && vue(jour(K), '9810').notes.length === 1, 'note gardée par Api.gs ; un 2e appel du lot e pour la même note (même note_id) ne double pas la trace');
r = g.appel(E, 'assistant.note', {_ecriture: true, _id: 'idDOUBLON', animal: '9816', motif: 'note', texte: 'rien', source: 'texte'});
const avantRenvoi = lignesAtt();
r = g.appel(E, 'assistant.note', {_ecriture: true, _id: 'idDOUBLON', animal: '9816', motif: 'note', texte: 'rien', source: 'texte'});
ok(r.ok && r.doublon && lignesAtt() === avantRenvoi, 'même saisie renvoyée par la file : pas de 2e ligne');
ok(num(s).includes('9811') && de(s, '9811').attention.diagnostic_obligatoire && de(s, '9811').attention.derniere_note.prenom === 'Elise', 'grave dès le départ : la note ne la sort pas, diagnostic toujours obligatoire');
ok(!('texte' in vue(s, '9810').derniere) && vue(s, '9810').notes.length === 0, 'Elise (salariée) : pas la trace complète (seulement la réécriture)');
let sk = jour(K), tr = vue(sk, '9810').notes[0];
ok(tr && tr.texte === 'quelques grumeaux, je la surveille' && tr.texte_propre === 'Grumeaux légers, à surveiller.' && tr.prenom === 'Elise' && tr.source === 'vocal' && tr.quand && tr.fait_le, 'Kevin : trace de la note (texte dicté, réécriture, salarié, heure, vocal)');
ok(vue(jour(X), '9810').notes.length === 1 && de(jour(X), '9811').attention.notes.length === 1, 'Xavier (direction, réglage sante.v6.direction) : la trace aussi, sur la carte');
/* même liste relue : toujours vue ; liste suivante sans changement : toujours vue */
liste(ilYaH(1), [brutV('9810'), brutV('9811', {d: {lait: 18}}), brutV('9812'), brutV('9813'), brutV('9814'), brutV('9815'), brutV('9816', {criteres: ['Activité'], pourquoi: ['Activité en baisse'], q: null})]);
s = jour(E);
ok(!num(s).includes('9810'), 'passage suivant, rien de pire : 9810 reste hors de la liste');
ok(G.santeAttentionPrevenir_({}).prevenues.length === 0 && urgents().length === 0, 'rien de pire : aucun message');
/* passage suivant : 9810 s'aggrave (lait à 60 % de sa normale) */
const L3 = ilYaH(0.5);
liste(L3, [brutV('9810', {d: {lait: 24}}), brutV('9811', {d: {lait: 18}}), brutV('9812'), brutV('9813'), brutV('9814'), brutV('9815'), brutV('9816', {criteres: ['Activité'], pourquoi: ['Activité en baisse'], q: null})]);
s = jour(E);
let a10 = de(s, '9810') && de(s, '9810').attention;
ok(a10 && a10.etat === 'aggrave' && a10.temperatures_obligatoires && !a10.note_possible && a10.diagnostic_obligatoire && /lait à 60 % de sa normale/.test(a10.aggrave.raisons[0]) && a10.aggrave.depuis.prenom === 'Elise',
  's\'aggrave : 9810 revient, sans note rapide, températures obligatoires (' + (a10 ? a10.aggrave.raisons.join(', ') : '') + ')');
let pv = G.santeAttentionPrevenir_({});
ok(urgents().length === 1 && /^URGENT : vache qui se dégrade\. Une vache vue avec une note s'aggrave : 9810 \(lait à 60 % de sa normale\)/.test(urgents()[0][4]) && urgents()[0][3] === 'salarie', 'message « URGENT : vache qui se dégrade… » aux salariés');
G.santeAttentionPrevenir_(J(pv));
ok(urgents().length === 1, 'même liste : pas de second message');
/* températures obligatoires : erreurs claires, puis la vache reprend le chemin normal */
r = ecrire(E, 'vaches_voir.temperatures', {animal: '9810', temperature_rectale: '39,8'});
ok(!r.ok && /rectale et vaginale/.test(r.erreur), 'températures : les deux obligatoires (' + r.erreur + ')');
r = ecrire(E, 'vaches_voir.temperatures', {animal: '9810', temperature_rectale: '39,8', temperature_vaginale: '44', raison: 'aggrave'});
ok(!r.ok && /entre 35 et 43/.test(r.erreur), 'températures : entre 35 et 43 °C');
r = ecrire(E, 'vaches_voir.temperatures', {animal: '9810', temperature_rectale: '39,8', temperature_vaginale: '39,6', raison: 'aggrave'});
ok(r.ok && r.enregistre, 'températures rectale et vaginale enregistrées');
s = jour(E); a10 = de(s, '9810').attention;
ok(a10.etat === 'liste' && !a10.temperatures_obligatoires && a10.note_possible && /T° rectale 39,8 °C · T° vaginale 39,6 °C/.test(a10.temperatures.texte), 'après les températures : chemin normal (diagnostic complet), températures gardées');
ok(g.feuilles.Sante_attention.d[0].join('|') === G.ATTENTION_ENTETES.join('|'), 'onglet « Sante_attention » avec ses en-têtes');
/* note en attente (l'API n'a pas répondu), puis relue au passage du matin */
r = ecrire(E, 'assistant.note', {animal: '9812', motif: 'note', texte: 'un peu de grumeaux [panne]', source: 'texte'});
ok(r.ok && r.statut === 'en_attente' && r.message === 'Note gardée. Claude la relira.', 'API en panne : « Note gardée. Claude la relira. »');
s = jour(E);
ok(num(s).includes('9812') && de(s, '9812').attention.etat === 'en_attente' && de(s, '9812').attention.note_possible, 'note en attente : la vache reste dans la liste, jamais bloquée');
g.executer('relire_("9812", "' + r.note_id + '")');
s = jour(E);
ok(!num(s).includes('9812') && vue(s, '9812').derniere.texte_propre === 'Relue : rien de grave.' && vue(s, '9812').derniere.prenom === 'Elise', 'relue (même note) : vue, auteur et heure de la 1re ligne gardés');
/* « Autre » : réforme, départ lundi, délai viande */
r = ecrire(E, 'assistant.note', {animal: '9813', motif: 'autre', texte: '9813 reforme, elle part lundi', source: 'vocal'});
ok(r.ok && r.delai_viande && r.delai_viande.bloque_depart, 'Autre (réforme) : le délai viande bloque le départ (réponse du contrat)');
s = jour(E);
ok(!num(s).includes('9813') && vue(s, '9813').etat === 'sortie' && vue(s, '9813').derniere.date_depart === '2026-12-21', 'Autre : réformée, alertes coupées → sortie de la liste, date de départ');
sk = jour(K);
ok(/délai viande jusqu'au 2026-12-24 18:00/.test(vue(sk, '9813').notes[0].message) && vue(sk, '9813').notes[0].actions.includes('couper_alertes'), 'Kevin : la trace garde le message, le délai viande et les actions');
/* note classée grave par Claude */
r = ecrire(E, 'assistant.note', {animal: '9814', motif: 'note', texte: 'elle est couchee et ne mange plus', source: 'vocal'});
s = jour(E);
ok(de(s, '9814').attention.etat === 'grave_note' && de(s, '9814').attention.temperatures_obligatoires && de(s, '9814').attention.gravite === 'grave' && /· grave$/.test(de(s, '9814').attention.ligne), 'note « grave » : reste, températures puis diagnostic, ligne « … · grave »');
/* bovin signalé couchée → grave */
ok(ecrire(E, 'sante.signaler', {animal: '9815', categorie: 'vache', motifs: ['couchee'], motifs_txt: 'Couchée'}).ok, 'bovin signalé couchée');
delete g.cache.sante_attention_sig;                 // (gardés 60 s au serveur)
s = jour(E);
ok(de(s, '9815').attention.gravite === 'grave' && /signalée couchée par Elise/.test(de(s, '9815').attention.grave_si.join(' ')), 'signalée couchée : grave (diagnostic obligatoire)');
/* trace hors de la liste (Kevin) : une vache notée qui n'est plus dans la liste Horizon */
liste(ilYaH(0.2), [brutV('9811', {d: {lait: 18}})]);
sk = jour(K);
ok(vue(sk, '9810') && vue(sk, '9810').etat === 'hors_liste' && vue(sk, '9810').notes.length === 2, 'Kevin : la trace d\'une vache sortie de la liste Horizon reste visible (note + températures)');
ok(!vue(jour(E), '9810'), 'Elise : pas de trace hors liste');
/* erreur de la liste : rien n'est ajouté */
g.props.SANTE_LISTE_FICHIER = 'ABSENT'; delete g.cache.sante_v03;
ok(jour(E).erreur && !('attention_vues' in jour(E)), 'liste illisible : passée telle quelle');

/* ---------- 3 bis. le champ « assistant » du lot e (réformée, alertes coupées, diagnostic obligatoire) fait foi ---------- */
const hCourte = d => p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
const pour = (vaches, cle) => J(G.santeAttentionPour_({genere: ilYaH(0.1), vaches}, cle === 'K' ? {prenom: 'Kevin', role: 'kevin'} : {prenom: 'Elise', role: 'salarie'}));
const vl = (numero, o) => Object.assign({numero, jours: 120, criteres: ['Conductivité'], pourquoi: [], mesures: {dernieres_24h: {lait: 36}}, normale: NORM, v6: {quartiers: {}}}, o || {});
let P = pour([vl('9830', {assistant: {reformee: true, depart: '2026-12-21', alertes_coupees: true, diagnostic_obligatoire: false, depuis: null,
  note: {id: 'A1', quand: hCourte(new Date(Date.now() - 3600e3)), par: 'Tom', categorie: 'reforme_depart', statut: 'compris', texte: 'Réformée, départ lundi.'}}}), vl('9833')]);
ok(!P.vaches.some(v => v.numero === '9830') && P.attention_vues.some(v => v.numero === '9830' && v.etat === 'sortie' && v.derniere.date_depart === '2026-12-21' && v.derniere.prenom === 'Tom'),
  'lot e : alertes coupées (réformée) → hors de la liste « attention », départ et auteur gardés');
P = pour([vl('9831', {assistant: {reformee: false, depart: null, alertes_coupees: false, diagnostic_obligatoire: true, depuis: hCourte(new Date(Date.now() - 600e3)),
  note: {id: 'A2', quand: hCourte(new Date(Date.now() - 600e3)), par: 'Tom', categorie: 'grave', statut: 'en_attente', texte: 'couchée'}}})]);
let a31 = P.vaches[0].attention;
ok(a31.etat === 'grave_note' && a31.temperatures_obligatoires && !a31.note_possible && a31.derniere_note.prenom === 'Tom' && a31.gravite === 'grave', 'lot e : diagnostic obligatoire après une note grave (même en attente) → températures puis diagnostic');
ok(ecrire(E, 'vaches_voir.temperatures', {animal: '9831', temperature_rectale: '40,1', temperature_vaginale: '39,9', raison: 'grave'}).ok, 'températures de la 9831');
P = pour([vl('9831', {assistant: {alertes_coupees: false, diagnostic_obligatoire: true, depuis: hCourte(new Date(Date.now() - 600e3)), note: null}})]);
a31 = P.vaches[0].attention;
ok(a31.etat === 'liste' && !a31.temperatures_obligatoires && a31.diagnostic_obligatoire && a31.note_possible, 'températures prises : plus de températures à demander, le diagnostic reste obligatoire jusqu\'au diagnostic fini (lot e)');
ok(ecrire(E, 'assistant.note', {animal: '9832', motif: 'autre', texte: 'reforme, part lundi', source: 'texte'}).ok, 'Autre : réforme de la 9832');
ok(pour([vl('9832')]).attention_vues.some(v => v.numero === '9832' && v.etat === 'sortie'), 'sans le champ du lot e : notre note de réforme la sort de la liste');
ok(pour([vl('9832', {assistant: {alertes_coupees: false, diagnostic_obligatoire: false, note: null}})]).vaches.length === 1, 'lot e : réforme annulée (alertes plus coupées) → elle revient dans la liste');
g.executer('santeAttentionNote_({prenom: "Tom"}, {animal: "9834", motif: "autre", texte: "partie"}, {statut: "compris", note_id: "VIEUX1", categorie: "reforme_depart", date_depart: "' + ilYaH(24 * 5).slice(0, 10) + '", actions: ["couper_alertes"], message: "Réformée."})');
ok(pour([vl('9834')]).vaches.length === 0 && pour([vl('9834')]).attention_vues.some(v => v.numero === '9834' && v.etat === 'sortie'), 'réformée, départ passé de 5 jours : toujours cachée (pas de retour à une date ; Kevin, 20/12 à 21 h)');
r = ecrire(E, 'assistant.note', {animal: '9835', motif: 'note', texte: 'elle est couchee [panne]', source: 'vocal'});
ok(r.statut === 'en_attente' && r.categorie === 'grave' && pour([vl('9835')]).vaches[0].attention.etat === 'grave_note', 'note en attente mais classée grave (mots graves) : traitée comme grave');
r = ecrire(E, 'assistant.note', {animal: '9836', motif: 'note', texte: 'un peu de grumeaux [panne]', source: 'texte'});
ok(pour([vl('9836')]).vaches[0].attention.etat === 'en_attente', 'note en attente : la vache reste');
P = pour([vl('9836', {assistant: {alertes_coupees: false, diagnostic_obligatoire: false, note: {id: r.note_id, quand: hCourte(new Date()), par: 'Elise', categorie: 'deja_vue', statut: 'compris', texte: 'Relue par Claude : déjà vue.'}}})], 'K');
ok(!P.vaches.length && P.attention_vues.some(v => v.numero === '9836' && v.etat === 'vue' && v.derniere.texte_propre === 'Relue par Claude : déjà vue.'), 'note relue par le lot e (même note_id, compris) : vue avec une note, la relecture s\'affiche');
/* messages de 13 h (Sante.gs) : une vache aux alertes coupées n'est plus annoncée */
g.executer('var SANTE_API_VRAI = santeApi_; santeApi_ = function () { return { genere: "' + ilYaH(0.05) + '", passage: "13h", vaches: [' +
  '{numero: "9840", vueMatin: true, revoir: {heure: "13:05", raisons: ["lait −25 % depuis ce matin"]}},' +
  '{numero: "9841", vueMatin: true, revoir: {heure: "13:05", raisons: ["rumination en baisse"]}, assistant: {reformee: true, alertes_coupees: true}}] }; };');
g.props.SANTE_LISTE_FICHIER = 'LISTE_ATT';
const nMsg = (g.feuilles.Messages ? g.feuilles.Messages.d.length : 0);
const pr = J(G.santeRevoirPrevenir_({}));
const m13 = g.feuilles.Messages.d.slice(nMsg).map(x => String(x[4])).join(' | ');
ok(pr.vaches === 1 && /9840/.test(m13) && !/9841/.test(m13), 'message de 13 h : la 9841 (alertes coupées) n\'est pas annoncée (' + m13.slice(0, 120) + ')');
g.executer('santeApi_ = SANTE_API_VRAI;');

/* ---------- 4. réglages : un réglage changé change le calcul ; mêmes réglages au téléphone ---------- */
regler('sante.attention.retard_robot_h', '20');
ok(!calc(vache({v: {criteres: ['Chute de lait']}}), {v6: {heures_sans_robot: 19}}).cause, 'réglage « retard au robot » à 20 h : 19 h n\'est plus une cause');
regler('sante.attention.retard_robot_h', '');
ok(calc(vache({v: {criteres: ['Chute de lait']}}), {v6: {heures_sans_robot: 19}}).cause.type === 'retard_robot', 'réglage vidé : retour à 12 h');
const integres = fs.readFileSync(path.join(__dirname, '..', 'integres.js'), 'utf8');
J(G.ATTENTION_REGLAGES).forEach(x => {
  const re = new RegExp("'" + x.cle.replace(/\./g, '\\.') + "': \\{defaut: " + (typeof x.defaut === 'number' ? String(x.defaut).replace('.', '\\.') : "'" + x.defaut + "'") + ", titre: '" + x.titre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "\\\\'") + "'\\}");
  ok(re.test(integres), 'réglage déclaré au téléphone, même défaut et même titre : ' + x.cle);
});
ok(!/€|\d+[,.]\d{2}\s*euros?/i.test(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'SanteAttention.gs'), 'utf8')), 'SanteAttention.gs : aucun prix');
console.log('OK : ' + n + ' vérifications (SanteAttention.gs : cartes d\'attention, notes, vache qui s\'aggrave).');
