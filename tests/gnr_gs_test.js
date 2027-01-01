/* Test de apps-script/Gnr.gs (v0.4) avec de faux services Apps Script : node tests/gnr_gs_test.js
   Données INVENTÉES. Vérifie : G4 (pas de saisie de réception, litres seulement relus dans la Partie Kevin, aucun prix),
   G5 (listes + carnets), G6 (message à Kevin sur alerte), réglages lus par reglageApi_, colonnes ajoutées à un vieil onglet. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

function fauxSheet(nom, v) {
  const sh = {
    v, getName: () => nom, getLastRow: () => sh.v.length, getLastColumn: () => Math.max(0, ...sh.v.map(r => r.length)), getMaxRows: () => 1000,
    getDataRange: () => ({getValues: () => sh.v.map(r => r.slice())}),
    appendRow: r => { sh.v.push(r.slice()); },
    getRange: (r, c, nr = 1, nc = 1) => {
      const rg = {
        getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => ((sh.v[r - 1 + i] || [])[c - 1 + j] ?? ''))),
        setValues: vals => { vals.forEach((l, i) => { while (sh.v.length < r + i) sh.v.push([]); l.forEach((x, j) => { sh.v[r - 1 + i][c - 1 + j] = x; }); }); return rg; },
        setValue: x => { while (sh.v.length < r) sh.v.push([]); sh.v[r - 1][c - 1] = x; return rg; },
        clearContent: () => { for (let i = 0; i < nr; i++) if (sh.v[r - 1 + i]) sh.v[r - 1 + i] = sh.v[r - 1 + i].map((x, j) => (j >= c - 1 && j < c - 1 + nc ? '' : x)); return rg; },
        setNumberFormat: () => rg, setFontWeight: () => rg
      };
      return rg;
    }
  };
  return sh;
}
function monde(props, reponsePk) {
  const sheets = {}, messages = [], appels = [];
  const ss = {getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = fauxSheet(n, []))};
  const ctx = {
    console, Date, JSON, Math, Number, String, Object, Array, RegExp, isNaN, isFinite, parseFloat,
    SpreadsheetApp: {getActive: () => ss},
    PropertiesService: {getScriptProperties: () => ({getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }})},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}})},
    Session: {getScriptTimeZone: () => 'Europe/Paris'},
    Utilities: {formatDate: (d, tz, f) => f === 'yyyy-MM-dd' ? d.toISOString().slice(0, 10) : d.toISOString()},
    UrlFetchApp: {fetch: (url, o) => { appels.push({url, o}); return {getContentText: () => JSON.stringify(reponsePk)}; }},
    ongletApi_: (nom, ent) => { if (!sheets[nom]) sheets[nom] = fauxSheet(nom, [ent.slice()]); return sheets[nom]; },
    journalApi_: () => {},
    messageApi_: (de, a, texte, lien, module) => { messages.push({de, a, texte, lien, module}); },
    reglageApi_: (cle, d) => (('R:' + cle) in props ? props['R:' + cle] : d)
  };
  vm.createContext(ctx);
  vm.runInContext(require('./cases_api'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Gnr.gs'), 'utf8'), ctx);
  return {ctx, sheets, messages, appels, run: (code) => vm.runInContext(code, ctx)};
}
const kevin = {prenom: 'Kevin', role: 'kevin', droits: []}, matteo = {prenom: 'Matteo', role: 'chauffeur', droits: []};
let n = 0; const ok = (c, quoi) => { assert.ok(c, quoi); n++; };

/* 1. Réceptions : Partie Kevin branchée ; la réponse contient (par erreur) un prix → jeté */
const W = monde({PK_API_URL: 'https://exemple.invalid/exec', PK_JETON_FERME: 'jeton-de-test'},
  {ok: true, lignes: [{id: 'R1', date: '2026-01-05', produit: 'GNR', fournisseur: 'Fournisseur test', numero_bon: 'B1', litres_livres: 2000,
    prix_eur_1000l_ht: 999, montant_eur_ht: 1998, statut: 'ok', source: 'Claude Arvorik'}]});
W.ctx.U = {kevin, matteo};
const dK = W.run('mod_gnr_donnees_(U.kevin, {})');
ok(dK.receptions.length === 1 && dK.receptions[0].litres_livres === 2000, 'Kevin : réceptions relues dans la Partie Kevin');
ok(!JSON.stringify(dK).match(/prix|montant|999|1998/), 'aucun prix ni montant ne sort vers la ferme');
ok(JSON.parse(W.appels[0].o.payload).action === 'gnr_receptions' && JSON.parse(W.appels[0].o.payload).jeton === 'jeton-de-test', 'jeton lu dans la propriété de script PK_JETON_FERME');
ok(!W.sheets.Gnr_receptions, 'rien n\'est écrit dans la base');
const dM = W.run('mod_gnr_donnees_(U.matteo, {})');
ok(dM.receptions.length === 0 && W.appels.length === 1, 'salarié : pas de réceptions, pas d\'appel à la Partie Kevin');
assert.throws(() => W.run('mod_gnr_reception_(U.kevin, {date: "2026-01-05", litres_livres: 100})'), /Claude Arvorik/); n++;
ok(dK.chauffeurs.some(c => c.code === 'BS') && dK.chauffeurs.some(c => c.code === 'BC') && dK.machines.every(m => m.heuresDebut === null), 'listes par défaut : BS, BC ; pas d\'heures');

/* 2. Listes + carnet (G5) puis un plein qui déclenche une alerte (G6) */
W.run('mod_gnr_listes_(U.kevin, ' + JSON.stringify({chauffeurs: [{code: 'zz', prenom: 'Test'}], machines: [{code: 'M1', nom: 'Machine test', resGnr: 300}, {code: 'AUT', nom: 'Autre'}],
  travaux: [{code: 'DIV', nom: 'Divers'}], carnets: [{numero: 1, du: '2026-01-01', au: '', indexDebut: 5000}]}) + ')');
const L = W.run('gnrListes_()');
ok(L.carnets.length === 1 && L.carnets[0].indexDebut === 5000 && L.chauffeurs[0].code === 'ZZ', 'carnet et index de départ gardés dans Gnr_machines');
const p1 = W.run('mod_gnr_plein_(U.matteo, ' + JSON.stringify({id: 'p1', date: '2026-01-02', chauffeur: 'ZZ', machine: 'M1', heures: 100, litres_gnr: 100, plein_complet: true, index_cuve_apres: 5100,
  raison_sans_photo_pompe: 'Urgence', raison_sans_photo_heures: 'Urgence', chiffres_corriges: ['litres lu 10 → 100']}) + ')');
ok(p1.alertes.length === 0 && W.messages.length === 0, '1er plein juste : pas d\'alerte');
ok(p1.plein.chauffeur === 'Matteo' && p1.plein.saisi_par === 'Matteo', 'v0.4 (G1) : chauffeur = la personne connectée (le « ZZ » envoyé est ignoré ; pas dans la liste → son prénom)');
const p2 = W.run('mod_gnr_plein_(U.matteo, ' + JSON.stringify({id: 'p2', date: '2026-01-03', chauffeur: 'ZZ', machine: 'M1', heures: 110, litres_gnr: 100, plein_complet: true, index_cuve_apres: 5260}) + ')');
ok(p2.alertes.some(a => /oublié/.test(a)) && p2.kevinPrevenu && W.messages.length === 1 && W.messages[0].a === 'kevin', 'plein oublié : message à Kevin (serveur)');
const tete = W.sheets.Gnr_pleins.v[0];
ok(W.sheets.Gnr_pleins.v[1][tete.indexOf('chiffres_corriges')] === 'litres lu 10 → 100', 'chiffres corrigés gardés');
W.run('mod_gnr_plein_(U.matteo, ' + JSON.stringify({id: 'p2', date: '2026-01-03', chauffeur: 'ZZ', machine: 'M1', heures: 110, litres_gnr: 100, plein_complet: true, index_cuve_apres: 5260}) + ')');
ok(W.sheets.Gnr_pleins.v.length === 3, 'même id renvoyé deux fois : pas de doublon');
const c = W.run('mod_gnr_controle_(U.kevin, {du: "2026-01-01", au: "2026-01-31"})');
ok(c.indexDebut === 5000 && c.A === 260 && c.B === 200 && c.ecart === 60, 'contrôle avec l\'index du carnet');

/* 3. Réglage de Kevin : alertes coupées ; Partie Kevin pas branchée ; vieil onglet sans les nouvelles colonnes */
const W2 = monde({'R:gnr.gnr_alertes': 'aucune'}, null);
W2.ctx.U = {kevin, matteo};
W2.sheets.Gnr_machines = fauxSheet('Gnr_machines', [['liste', 'code', 'libelle', 'nom', 'immat', 'reservoir_gnr', 'reservoir_adblue', 'heures_debut', 'alias', 'actif', 'note']]);
W2.run('mod_gnr_listes_(U.kevin, ' + JSON.stringify({machines: [{code: 'M1', nom: 'Machine test', resGnr: 300}], carnets: [{numero: 1, du: '2026-01-01', indexDebut: 5000}]}) + ')');
ok(W2.sheets.Gnr_machines.v[0].includes('index_debut') && W2.run('gnrListes_()').carnets[0].indexDebut === 5000, 'vieil onglet : colonnes du / au / index_debut ajoutées');
W2.run('mod_gnr_plein_(U.matteo, ' + JSON.stringify({id: 'a', date: '2026-01-02', machine: 'M1', heures: 1, litres_gnr: 100, index_cuve_apres: 5100}) + ')');
const q = W2.run('mod_gnr_plein_(U.matteo, ' + JSON.stringify({id: 'b', date: '2026-01-03', machine: 'M1', heures: 2, litres_gnr: 100, index_cuve_apres: 5400}) + ')');
ok(q.alertes.length === 0 && W2.messages.length === 0, 'gnr_alertes = aucune : pas d\'alerte d\'index');
const d2 = W2.run('mod_gnr_donnees_(U.kevin, {})');
ok(d2.receptions.length === 0 && /PK_JETON_FERME/.test(d2.receptionsEtat), 'Partie Kevin pas branchée : Kevin le voit');
console.log('gnr_gs_test : ' + n + ' tests OK');
