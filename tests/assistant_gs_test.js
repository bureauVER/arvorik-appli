/* Test de apps-script/Assistant.gs avec le VRAI Api.gs et le vrai Sante.gs, dans de faux services Google (tests/faux_google.js).
   Données INVENTÉES. Vérifie : mêmes droits que les écrans (stocks décochés, santé fermée), nutritionniste refusé,
   aucun prix ni MCA dans la réponse, NOMS des fiches seulement (pas de dose), planning du jour et du lendemain,
   animaux à revoir (crochet Santé v0.5), phrases pas comprises notées (sans formule), lecture réservée à Kevin.
   Usage : node tests/assistant_gs_test.js */
'use strict';
const F = require('./faux_google');
let n = 0, ko = 0;
const ok = (c, m) => { n++; if (!c) { ko++; console.log('ECHEC ' + m); } };

const g = F.creer().charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Gnr.gs', 'apps-script/Refus.gs', 'apps-script/Assistant.gs']);
g.props.API_CLES = JSON.stringify({
  CLEKEVIN000000000001: {prenom: 'Kevin', role: 'kevin', actif: true},
  CLELEA00000000000001: {prenom: 'Léa', role: 'salarie', actif: true},
  CLETOM00000000000001: {prenom: 'Tom', role: 'chauffeur', actif: true},
  CLEVITA0000000000001: {prenom: 'Vita', role: 'nutritionniste', actif: true}
});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'salarie'}, {prenom: 'Tom', role: 'chauffeur'}, {prenom: 'Vita', role: 'nutritionniste'}]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');   // socle v0.5 : semaine de test coupée ici (testée dans journee_gs_test.js)

/* autres fichiers .gs imités (fonctions que l'assistant lit s'ils existent) */
g.executer(`
var AUJ_TEST = Utilities.formatDate(new Date(), "Europe/Paris", "yyyy-MM-dd");
function stocksEtat_(u, o) {
  return { aujourdhui: AUJ_TEST, alertes: [{ texte: "x" }],
    silos: [{ id: "s1", nom: "Silo A (démo)", joursRestants: 3.4, rupture: "2026-12-11", commanderAvant: "2026-12-06", niveau: "urgent", prix_kg: 0.41, cout_jour: 52 },
            { id: "s2", nom: "Silo B 400 € la tonne", joursRestants: 9, niveau: "ok" }],
    couloirs: [{ id: "c1", nom: "Silo couloir (démo)", joursRestants: 180, mois: 5.9, ferme: false, valeur_stock_eur: 12000 }] };
}
function mel_chauffeurInfo_() { return { prenom: "Tom", source: "planning", roles: { melangeuse: ["Tom"], refus: ["Léa"] }, rolesSource: "planning (json)" }; }
function mel_planningRoles_(jour) { return { roles: { melangeuse: ["Kevin"], refus: ["Kevin"] }, source: "planning (json) " + jour }; }
function sante_aRevoir_(u) { return [{ animal: "9001", type: "vache", motif: "mammite, contrôle J+3", niveau: "orange", quand: "aujourd'hui", prix: "12 €" }]; }
`);
/* base santé (fichier Drive) : avec des champs de dose et de produit qui NE doivent PAS sortir */
const BASE = {protocoles_valides: [{id: 'TS01', titre: 'Mammite clinique (démo)', statut: 'validé', population: ['vache'], etapes: [{produit: 'Produit X', dose: '10 mL'}]}],
  protocoles_pr: [{id: 'PR17', titre: 'Test Mastigram+ (démo)'}], signes: [{id: 'SG08', nom: 'Mammite (démo)', population: ['vache'], chemins: [{consigne: 'dose 5 mL'}]}],
  reglages: {acces: {exclus: ['Tom']}}};
g.props.SANTE_BASE_FICHIER = 'BASESANTEDEMO00000000001';
const getFile = g.G.DriveApp.getFileById;
g.G.DriveApp.getFileById = id => id === 'BASESANTEDEMO00000000001'
  ? {getLastUpdated: () => new Date(2026, 11, 6), getBlob: () => ({getDataAsString: () => JSON.stringify(BASE)})} : getFile(id);

const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', T = 'CLETOM00000000000001', V = 'CLEVITA0000000000001';

/* ---------- contexte ---------- */
let r = g.appel(L, 'assistant.contexte', {quoi: 'stocks'});
ok(r.ok && r.stocks && r.stocks.silos.length === 2, 'stocks lus pour un salarié');
const txt = JSON.stringify(r);
ok(!/prix|cout|€|valeur_stock|0\.41|12000/.test(txt), 'aucun prix, coût ni valeur dans la réponse : ' + txt.slice(0, 200));
ok(r.stocks.silos[0].joursRestants === 3.4 && r.stocks.silos[0].rupture === '2026-12-11' && r.stocks.silos[0].niveau === 'urgent', 'jours restants, rupture, niveau');
ok(r.stocks.silos[1].nom === '', 'nom de silo qui contient un prix : vidé');
ok(r.stocks.couloirs[0].mois === 5.9, 'silos couloirs');
ok(!('planning' in r) && !('protocoles' in r), 'seulement ce qui est demandé');

/* mêmes droits que les écrans : Kevin décoche les stocks pour Léa */
const dr = g.G.SpreadsheetApp.getActive().insertSheet('Droits');
dr.appendRow(['Module', 'Léa']); dr.appendRow(['stocks', 'non']);
delete g.cache.droits_v03;
r = g.appel(L, 'assistant.contexte', {quoi: 'stocks'});
ok(r.ok && r.stocks.refuse && /pas accès aux stocks/.test(r.stocks.refuse) && !r.stocks.silos, 'stocks décochés par Kevin : refusés aussi par l\'assistant');
dr.d.pop(); delete g.cache.droits_v03;

r = g.appel(V, 'assistant.contexte', {quoi: 'stocks'});
ok(!r.ok, 'nutritionniste : refusé (' + r.erreur + ')');

/* planning */
r = g.appel(T, 'assistant.contexte', {quoi: 'planning'});
ok(r.ok && r.planning.roles.melangeuse[0] === 'Tom' && r.planning.chauffeur === 'Tom', 'planning du jour (rôles + chauffeur)');
const demain = new Date(Date.now() + 864e5), z = x => String(x).padStart(2, '0');
const isoDemain = demain.getFullYear() + '-' + z(demain.getMonth() + 1) + '-' + z(demain.getDate());
r = g.appel(T, 'assistant.contexte', {quoi: 'planning', jour: isoDemain});
ok(r.ok && r.planning.roles.melangeuse[0] === 'Kevin' && r.planning.jour === isoDemain, 'planning du lendemain');

/* protocoles : noms seulement */
r = g.appel(L, 'assistant.contexte', {quoi: 'protocoles'});
ok(r.ok && r.protocoles.fiches.length === 2 && r.protocoles.fiches[0].id === 'TS01' && r.protocoles.signes[0].id === 'SG08', 'fiches et signes');
ok(!/dose|mL|Produit X|etapes|chemins/.test(JSON.stringify(r.protocoles)), 'aucune dose ni produit : seulement les noms');
r = g.appel(T, 'assistant.contexte', {quoi: 'protocoles'});
ok(r.ok && /pas ouvert pour toi/.test(r.protocoles.refuse || ''), 'santé fermée pour Tom (base santé) : refusé aussi par l\'assistant');
ok(!Object.keys(r).includes('stocks'), 'rien d\'autre');

/* à revoir */
r = g.appel(L, 'assistant.contexte', {quoi: 'revoir'});
ok(r.ok && r.revoir.liste.length === 1 && r.revoir.liste[0].animal === '9001' && r.revoir.source === 'suivi après soin', 'animaux à revoir (crochet sante_aRevoir_)');
ok(!/€|prix/.test(JSON.stringify(r.revoir)), 'à revoir : pas de prix');
r = g.appel(T, 'assistant.contexte', {quoi: 'revoir'});
ok(r.ok && /pas ouvert/.test(r.revoir.refuse || ''), 'à revoir : santé fermée pour Tom');

/* tout */
r = g.appel(K, 'assistant.contexte', {});
ok(r.ok && r.stocks && r.planning && r.protocoles && r.revoir, 'quoi = tout');

/* une source qui plante ne casse pas les autres */
g.executer('function stocksEtat_() { throw new Error("feuille illisible"); }');
r = g.appel(K, 'assistant.contexte', {});
ok(r.ok && /feuille illisible/.test(r.stocks.refuse) && r.planning.roles, 'stocks en panne : le reste répond');

/* ---------- phrases pas comprises ---------- */
r = g.appel(L, 'assistant.noter', {phrase: '=SOMME(A1:A9) bla', intention: 'inconnu'});
ok(r.ok && r.note, 'phrase notée');
const sh = g.feuilles['Assistant phrases'];
ok(sh && sh.d.length === 2 && sh.d[1][1] === 'Léa' && sh.d[1][3].replace(/\u2060/, '') === "'=SOMME(A1:A9) bla", 'onglet « Assistant phrases », pas de formule');
g.appel(L, 'assistant.noter', {phrase: 'combien de jours de soja', intention: 'stock'});
r = g.appel(L, 'assistant.phrases', {});
ok(!r.ok && /Kevin/.test(r.erreur), 'liste des phrases : Kevin seulement');
r = g.appel(K, 'assistant.phrases', {pasComprises: true});
ok(r.ok && r.phrases.length === 1 && r.phrases[0].phrase === '=SOMME(A1:A9) bla', 'Kevin : phrases pas comprises');
r = g.appel(V, 'assistant.noter', {phrase: 'x', intention: 'inconnu'});
ok(!r.ok, 'nutritionniste : pas d\'accès au module assistant');

/* ---------- les saisies de l'assistant passent par les VRAIES actions des modules (mêmes champs que leurs écrans) ---------- */
const P = require('../modules/assistant.js');
const classeur = g.G.SpreadsheetApp.getActive(), inserer = classeur.insertSheet;   // ce que tests/faux_google.js n'imite pas (Gnr.gs s'en sert)
classeur.insertSheet = nom => Object.assign(inserer(nom), {getMaxRows: () => 1000, getMaxColumns: () => 40, insertRowsAfter() {}, insertColumnsAfter() {}, autoResizeColumns() {}, setColumnWidth() {}});
const fs = require('fs'), path = require('path'), vm = require('vm');
const bac = {localStorage: {getItem() { return null; }, setItem() {}}, console}; bac.window = bac; bac.self = bac; vm.createContext(bac);
['gnr', 'refus'].forEach(m => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'modules', m + '.js'), 'utf8'), bac));
const MOD = bac.ARVORIK.modules, AUJ = g.executer('AUJ_TEST');
const C = {personnes: [{prenom: 'Léa'}, {prenom: 'Kevin'}], machines: MOD.gnr._calc.DEFAUT.machines, lots: MOD.refus.LOTS, aujourdhui: AUJ};
let a = P.analyser('plein de cent quatre-vingt-six litres sur le six R un, compteur 1 762,7, index cent mille cent quatre-vingt-six', C);
ok(a.intention === 'gnr_plein' && !a.manque.length, 'GNR : phrase complète');
let s = {id: 'asTEST1', phrase: 'plein de 186 litres sur le 6R1', champs: Object.assign({date: AUJ, plein_complet: true}, a.champs), photos: {}};
r = g.appel(L, 'gnr.plein', P.paquetGnr(s, AUJ));
const pl = g.feuilles.Gnr_pleins, ent = pl && pl.d[0];
const ligne = pl && pl.d[pl.d.length - 1], col = k => ligne[ent.indexOf(k)];
ok(r.ok && col('machine') === '6R1' && Number(col('litres_gnr')) === 186 && Number(col('heures')) === 1762.7 && Number(col('index_cuve_apres')) === 100186,
  'GNR : plein enregistré par Gnr.gs (machine, litres, heures, index) ' + (r.erreur || ''));
ok(col('saisi_par') === 'Léa' && /Saisie à la voix/.test(col('raison_sans_photo_pompe')) && /Dicté à l'assistant/.test(col('remarque')), 'GNR : qui, raison sans photo, phrase dictée gardée');
r = g.appel(L, 'gnr.plein', P.paquetGnr(s, AUJ));
ok(r.ok && pl.d.length === 2, 'GNR : renvoi de la file hors réseau → pas de doublon');
s = {id: 'asTEST2', phrase: 'x', champs: {date: AUJ, machine: '6R1', litres_gnr: 900, heures: 1800, index_cuve_apres: 101100}, photos: {}};
r = g.appel(L, 'gnr.plein', P.paquetGnr(s, AUJ));
ok(!r.ok && /réservoir/.test(r.erreur), 'GNR : le serveur refait le contrôle du réservoir');

a = P.analyser("refus des VL moins d'une heure, ça chauffe pas", C);
const reg = MOD.refus.reglagesDe(null), quand = new Date();
const d = MOD.refus.decider({kg: P.estimerMinutes(a.champs.reste) / 60 * 250, consoH: 250, chauffe: a.champs.chauffe, maintenant: quand, nomLot: 'Vaches laitières'}, reg);
d.lot = MOD.refus.LOTS[0]; d.kg = P.estimerMinutes(a.champs.reste) / 60 * 250; d.impose = true;
r = g.appel(L, 'refus.enregistrer', P.paquetRefus({id: 'asTEST3', champs: a.champs, photos: {}}, d, quand));
const rf = g.feuilles.Refus, e2 = rf && rf.d[0], l2 = rf && rf.d[rf.d.length - 1], c2 = k => l2[e2.indexOf(k)];
ok(r.ok && c2('code_lot') === 'VL_BREHAND' && Number(c2('cas')) === 1 && c2('consigne') === "Nettoie toute l'auge" && Number(c2('kg_restant')) === 125,
  'refus : enregistré par Refus.gs (lot, cas 1, consigne exacte, 125 kg) ' + (r.erreur || ''));
ok(/Saisie à la voix/.test(c2('raison_sans_photo')) && c2('prenom') === 'Léa', 'refus : qui, raison sans photo');

/* ---------- historique du socle : une ligne par appel ---------- */
ok(g.journal().filter(l => /^assistant\./.test(l[2])).length >= 10, 'chaque appel de l\'assistant est dans le Journal appli');

console.log(`${n - ko}/${n} vérifications OK`);
if (ko) process.exit(1);
