/* Santé 2, lot T : logique pure du téléphone (tri en groupes, liste périmée, états du bouton, note unique). Vaches INVENTÉES (98xx).
   node tests/sante2_alertes_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let ok = 0, ko = 0;
const t = (c, m) => { if (c) ok++; else ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };

const mem = {};
const bac = {console, localStorage: {getItem: k => k in mem ? mem[k] : null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; }}, setTimeout, clearTimeout, Date, document: {addEventListener() {}}};
bac.window = bac; bac.self = bac; vm.createContext(bac);
vm.runInContext(lire('modules/sante_alertes.js'), bac);
const S = bac.ARVORIK.santeAlertes;

/* ---------- tri ---------- */
const it = (numero, att, plus) => Object.assign({numero, cat: 'vache', type: 'horizon', tags: [], att}, plus || {});
const retard = h => ({bloc: 'a_pousser', a_pousser: {heures: h}});
const B = {S: {vaches: [], retours: {dus: [{id: 'r1', animal: '9807', id_source: 's7'}]}}, consulter: [
  it('9895', {bloc: 'a_examiner'}), it('9865', retard(14)), it('9866', retard(20)), it('9801', {bloc: 'a_surveiller'}), it('9802', {bloc: 'en_traitement'}), it('9803', {bloc: 'a_prelever'}),
  it('9804', retard(9), {controle: {soin: 's4'}}), it('9805', retard(9), {signale: {id: 'x'}}), it('9806', Object.assign(retard(9), {temperatures_obligatoires: true})),
  it('9807', {bloc: 'a_surveiller'}, {controle: {soin: 's7'}, tags: ['contrôle J3 aujourd\'hui', 'Horizon : x']}), it('9807', null, {type: 'controle', controle: {soin: 's7'}}),
  it('9808', null)]};
const R = S.trier(B), n = l => l.map(x => x.numero).join(',');
t(n(R.pousser) === '9866,9865', 'à pousser : 9865 (la 6465) et 9866, la plus longue d\'abord (' + n(R.pousser) + ')');
t(n(R.surveiller) === '9801,9807' && n(R.traitement) === '9802', 'à surveiller et en traitement sortent de la liste principale');
t(n(R.consulter) === '9895,9803,9804,9805,9806,9808', 'restent devant : à examiner (la 9500), à prélever, contrôle dû, signalée, températures obligatoires, sans bloc (' + n(R.consulter) + ')');
t(B.consulter.length === 12 && !R.surveiller[1].controle && !R.surveiller[1].tags.length, 'retour J+3 : le contrôle du même soin disparaît, la liste d\'entrée n\'est pas coupée');
const vieux = {S: {vaches: []}, consulter: [it('9801', {}), it('9802', null)]};
t(n(S.trier(vieux).consulter) === '9801,9802', 'ancien serveur : rien ne sort de la liste');

/* ---------- liste périmée ---------- */
const now = Date.now(), date = h => new Date(now - h * 3600e3).toISOString();
const L = (h, p) => Object.assign({genere: date(h), vaches: []}, p || {});
t(!S.perimee(L(2), now).oui && !S.perimee(L(25), now).oui, '2 h et 25 h : pas grisée');
t(S.perimee(L(27), now).oui && S.perimee(L(78), now).oui, '27 h et 78 h : grisée (ancien serveur aussi)');
t(S.perimee(L(1, {perime: {oui: true, texte: 'Il manque : activité.', exports_manquants: ['activite']}}), now).texte === 'Il manque : activité.', 'export obligatoire manquant (serveur) : grisée, avec sa raison');
const lots = S.perimee(L(1, {perime: {oui: false, exports_manquants: ['lots']}}), now);
t(!lots.oui && lots.texte === 'Il manque : lots.', 'export secondaire manquant : pas de gris, mais dit');
t(S.perimee({vaches: []}, now).oui && !S.perimee({erreur: 'x'}, now).oui, 'sans date : périmée ; liste pas reçue : rien de plus');
t(S.perimee(L(30, {perime: {oui: false, seuil_h: 48}}), now).oui === false, 'seuil du serveur respecté');
t(S.sansHeures('Chute de lait due au retard au robot (19 h). La ramener.') === 'Chute de lait due au retard au robot. La ramener.' && S.sansHeures('pas venue depuis 30 h · BHB') === 'pas venue · BHB', 'heures sans traite cachées');

/* ---------- états du bouton ---------- */
const E = (r, min) => S.etatMaj(Object.assign({demande_le: date(1 / 60), quand: date(0)}, r), now + (min || 0) * 60000, 15, date(-0.1));
t(!E({statut: ''}).statut && !S.etatMaj({ok: true}).occupe, 'aucune demande : rien, bouton libre');
t(E({statut: 'deposee'}).occupe && /^Demande déposée à \d\d:\d\d\. On attend le PC\.$/.test(E({statut: 'deposee'}).texte), 'déposée : occupé');
t(/ne prouve pas que le PC travaille/.test(E({statut: 'deposee', declencheur: 'accepte'}).texte), 'déclencheur accepté : ne promet rien');
t(E({statut: 'prise_en_charge'}).occupe && /prise en charge/.test(E({statut: 'prise_en_charge'}).texte), 'prise en charge : occupé');
t(E({statut: 'deposee'}, 13).statut === 'deposee' && E({statut: 'deposee'}, 15).statut === 'sans_reponse' && !E({statut: 'deposee'}, 15).occupe, '14 min : on attend ; 16 min : « le PC n\'a pas répondu », bouton libre');
t(/Liste à jour/.test(E({statut: 'terminee'}).texte), 'terminée avec une liste plus récente : « Liste à jour »');
const v = S.etatMaj({statut: 'terminee', demande_le: date(1), quand: date(0)}, now, 15, date(5));
t(v.statut === 'a_relire' && !/à jour/.test(v.texte), 'terminée mais liste affichée plus vieille que la demande : jamais « Liste à jour »');
t(/Accord à redonner sur le PC/.test(E({statut: 'accord_expire'}).texte) && /s'est arrêté : disque plein/.test(E({statut: 'echec', message: 'disque plein'}).texte), 'accord expiré, échec');
t(!/SECRET/.test(JSON.stringify(E({statut: 'deposee', jeton: 'SECRET', url: 'SECRET'}))), 'aucun champ inconnu n\'est recopié (jeton)');

/* ---------- note unique (fonctions des notes d'integres.js) ---------- */
const src = lire('integres.js'), i = src.indexOf('/* santé 2 (B) : une note'), j = src.indexOf('/* vaches sorties de la liste');
const N = {esc: s => String(s ?? ''), quandTxt: s => 'h', jourTxt: s => s, CATEGORIES_NOTE: {}};
vm.createContext(N);
vm.runInContext(src.slice(i, j), N);
const dn = {quand: 'q2', prenom: 'Elise', motif: 'note', statut: 'compris', texte_propre: 'REECRIT'};
const notes = [{quand: 'q1', prenom: 'Elise', motif: 'note', statut: 'compris', texte: 'vieux brut', texte_propre: 'ANCIENNE'}, Object.assign({texte: 'DICTE', source: 'vocal'}, dn)];
const a = {etat: 'aggrave', aggrave: {raisons: ['lait'], depuis: {quand: 'q2', prenom: 'Elise'}}, derniere_note: dn, notes};
const html = N.etatAttention(a, N.esc) + N.traceNotes(notes, N.esc, dn);
const nb = x => html.split(x).length - 1;
t(nb('REECRIT') === 1, 's\'aggrave : la note réécrite une seule fois (' + nb('REECRIT') + ')');
t(nb('DICTE') === 1 && /<details class="bv-dicte"><summary>Texte dicté<\/summary>« DICTE »/.test(html), 'texte dicté : une fois, à ouvrir');
t(/Notes d'avant \(1\)/.test(html) && nb('ANCIENNE') === 1, 'les autres notes : une ligne');
t(N.etatAttention(Object.assign({}, a, {notes: []}), N.esc).includes('REECRIT'), 'salarié (sans trace) : voit la réécriture, même quand elle s\'aggrave');

/* diagnostic manuel : rien de prérempli (v6 : ni ligne ni date de liste) */
const d6 = src.slice(src.indexOf('function diag6('), src.indexOf('A.integres.vaches_voir = {'));
const D = {}; vm.createContext(D); vm.runInContext(d6, D);
const vb = {numero: '9895', cat: 'vache', type: 'horizon', ligne: {numero: '9895'}, pourquoi: ['x'], prediag: {candidats: [1], titre: 't', raisons: ['r']}};
t(D.diag6(vb, 'g').diag6.extra && D.diag6(vb, 'g').diag6.genere === 'g', 'liste fraîche : la ligne part au diagnostic');
const m = Object.assign({manuel: true}, vb), d = D.diag6(m, 'g').diag6, o = D.dossierDiag(m);
t(d.extra === null && d.genere === null && !o.candidats.length && !o.pourquoi.length && !o.titre && !o.raisons.length, 'liste périmée : diagnostic manuel, rien de prérempli');

console.log('sante2_alertes : ' + ok + ' OK, ' + ko + ' ECHEC');
process.exit(ko ? 1 : 0);
