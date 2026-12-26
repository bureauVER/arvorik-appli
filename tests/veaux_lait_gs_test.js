/* Test hors ligne de l'import du lait des veaux (apps-script/Veaux.gs) avec de FAUX exports Horizon
   « Liste des dernières traites » (tests/donnees/horizon_dernieres_traites_FAUX_*.csv, données inventées).
   node tests/veaux_lait_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const D = path.join(__dirname, 'donnees');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };

/* ---------- faux services Apps Script (juste ce qu'il faut) ---------- */
function fauxOnglet() {
  const cells = [];   // lignes (1 = en-tête)
  const sh = {
    cells, getLastRow: () => cells.length,
    getRange: (r, c, nr, nc) => ({
      getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => (cells[r - 1 + i] || [])[c - 1 + j] ?? '')),
      setValues: v => { v.forEach((l, i) => { cells[r - 1 + i] = cells[r - 1 + i] || []; l.forEach((x, j) => { cells[r - 1 + i][c - 1 + j] = x; }); }); },
      clearContent: () => { for (let i = 0; i < nr; i++) cells[r - 1 + i] = (cells[r - 1 + i] || []).map(() => ''); },
      setNumberFormat() { return this; }
    })
  };
  return sh;
}
const onglets = {}, journal = [], deplaces = [];
const fichier = (nom, quand) => ({
  getName: () => nom, getId: () => 'id_' + nom, getMimeType: () => 'text/csv', getLastUpdated: () => new Date(quand),
  getBlob: () => { const buf = fs.readFileSync(path.join(D, nom)); return {getBytes: () => [...buf].map(x => x > 127 ? x - 256 : x), getDataAsString: () => buf.toString('utf8')}; },
  moveTo: d => deplaces.push(nom + ' → ' + d.nom)
});
const fichiers = [fichier('horizon_dernieres_traites_FAUX_2.csv', '2026-12-04T09:00:00Z'), fichier('horizon_dernieres_traites_FAUX_1.csv', '2026-12-03T09:00:00Z')];
const dossierImportes = {nom: 'importés'};
const iter = l => { let i = 0; return {hasNext: () => i < l.length, next: () => l[i++]}; };
const reglages = {'veaux.lait_destinations': ''};
const ctx = {
  console, Date, JSON, Math, Number, String, Object, Array, RegExp, isNaN, isFinite,
  Logger: {log: m => journal.push(m)},
  PropertiesService: {getScriptProperties: () => ({getProperty: () => null})},
  DriveApp: {getFoldersByName: nom => iter(nom === 'Horizon – Liste des dernières traites' ? [{nom,
    getFoldersByName: () => iter([]), createFolder: () => dossierImportes, getFiles: () => iter(fichiers.slice())}] : [])},
  MimeType: {GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet'},
  SpreadsheetApp: {getActive: () => ({getSpreadsheetTimeZone: () => 'Europe/Paris', getSheetByName: nom => onglets[nom] || null})},
  Utilities: {formatDate: () => '2026-12-06 10:00'},
  ongletApi_: (nom, ent) => { if (!onglets[nom]) { onglets[nom] = fauxOnglet(); onglets[nom].cells.push(ent.slice()); } return onglets[nom]; },
  verrouApi_: fn => fn(),
  reglageApi_: (k, d) => reglages[k] || d,
  journalApi_: (u, a, d) => journal.push(a + ' : ' + d)
};
vm.createContext(ctx);
vm.runInContext(require('./cases_api'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Veaux.gs'), 'utf8'), ctx);
const G = (f, ...a) => ctx[f](...a);

/* ---------- 1. parseur tolérant ---------- */
const t1 = G('veauxLaitTable_', fs.readFileSync(path.join(D, 'horizon_dernieres_traites_FAUX_1.csv'), 'utf8'));
const l1 = G('veauxLaitLire_', t1, {});
ok(l1.ligneEntete === 3, 'en-tête trouvé sous les lignes de titre (3e ligne non vide) : ' + l1.ligneEntete);
egal(JSON.parse(JSON.stringify(l1.colonnes)), {date: 'Date de traite', quantite: 'Production lait (L)', destination: 'Destination du lait'}, 'colonnes repérées par leur nom (pas « Lait moyen 7 j »)');
ok(l1.unite === 'L', 'unité lue : L');
ok(l1.lignes.length === 17 && l1.ignorees === 1, 'ligne « Total » ignorée');
ok(!Object.keys(l1.inconnues).length, 'toutes les destinations reconnues (accents compris)');
const a1 = JSON.parse(JSON.stringify(G('veauxLaitAgreger_', l1.lignes)));
egal(a1['2026-12-01'], {tank1: 27, tank2: 14.5, m4use: 2.5, egout: 4, autre: 0, n: 6, complet: true}, '01/12 : sommes par destination');
egal(a1['2026-12-02'], {tank1: 27.5, tank2: 7, m4use: 5, egout: 5, autre: 0, n: 6, complet: true}, '02/12 : sommes par destination');
ok(a1['2026-11-30'].complet === false && a1['2026-12-03'].complet === false, 'premier et dernier jour de l\'export : pas complets');

const t2 = G('veauxLaitTable_', fs.readFileSync(path.join(D, 'horizon_dernieres_traites_FAUX_2.csv'), 'utf8'));
const l2 = G('veauxLaitLire_', t2, {});
ok(l2.ligneEntete === 1 && l2.unite === 'kg', 'fichier 2 : virgules, guillemets, BOM, ordre différent, unité kg');
egal(JSON.parse(JSON.stringify(l2.inconnues)), {'Seau veau': 1}, 'destination inconnue signalée (pas devinée)');
const l2b = G('veauxLaitLire_', t2, {'Seau veau': 'm4use'});
ok(!Object.keys(l2b.inconnues).length && l2b.lignes.find(x => x.litres === 1).dest === 'm4use', 'réglage de Kevin : « Seau veau » → M4Use');
['Tank 1', 'TANK1', 'Tank 2', 'tank2', 'M4Use', 'M4 use', 'Égout', 'Egout', 'Drain', 'Lait jeté'].forEach((x, i) =>
  ok(G('veauxLaitDestination_', x, {}) === ['tank1', 'tank1', 'tank2', 'tank2', 'm4use', 'm4use', 'egout', 'egout', 'egout', 'egout'][i], 'destination « ' + x + ' »'));
ok(G('veauxLaitDate_', '06/12/2026 05:43') === '2026-12-06' && G('veauxLaitDate_', '2026-12-06T05:43:00') === '2026-12-06' && G('veauxLaitDate_', '6-12-26') === '2026-12-06', 'formats de date');
ok(G('veauxLaitDate_', new Date(2026, 11, 6, 5, 43)) === '2026-12-06' && G('veauxLaitDate_', '05:43') === '', 'date de Sheets ; heure seule refusée');
ok(G('veauxLaitNombre_', '1 234,5') === 1234.5 && G('veauxLaitNombre_', '1.234,5') === 1234.5 && G('veauxLaitNombre_', '12.5') === 12.5 && G('veauxLaitNombre_', '') === null, 'nombres français');
/* colonne « Heure » seule placée avant la date : écartée grâce aux données */
const t3 = [['Heure de début de traite', 'Date', 'Lait (L)', 'Destination'], ['05:43', '06/12/2026', '10', 'Tank 2'], ['07:00', '06/12/2026', '2', 'M4Use']];
const l3 = G('veauxLaitLire_', t3, {});
ok(l3.colonnes.date === 'Date' && l3.lignes.length === 2, 'colonne d\'heure seule écartée');
assert.throws(() => G('veauxLaitLire_', [['Animal', 'Robot'], ['1', '2']], {}), /pas reconnu/); n++;

/* ---------- 2. fusion : un jour coupé n'écrase jamais un jour complet ---------- */
const f = JSON.parse(JSON.stringify(G('veauxLaitFusionner_', a1, JSON.parse(JSON.stringify(G('veauxLaitAgreger_', l2.lignes))))));
ok(f.jours['2026-12-02'].n === 6 && f.jours['2026-12-02'].tank1 === 27.5, '02/12 gardé (fichier 2 : 1 seule traite ce jour-là)');
egal(f.jours['2026-12-03'], {tank1: 28, tank2: 14.5, m4use: 2, egout: 4.5, autre: 1, n: 7, complet: true}, '03/12 remplacé (7 traites ≥ 3)');
egal(f.bilan, {ajoutes: 1, remplaces: 1, gardes: 1}, 'bilan de la fusion');

/* ---------- 3. import complet (faux Drive, faux onglet) ---------- */
const msg = G('veauxLaitImporter');
ok(/2 fichier\(s\) lu\(s\)/.test(msg) && !/ERREUR/.test(msg), 'import : ' + msg);
ok(deplaces.length === 2 && deplaces[0].startsWith('horizon_dernieres_traites_FAUX_1'), 'le plus ancien d\'abord, fichiers rangés dans « importés »');
const sh = onglets['Veaux – lait (Horizon)'];
ok(sh.cells[0][0] === 'Date' && sh.cells[0][6] === 'Lait aux veaux (tank 2 + M4Use)', 'en-tête de l\'onglet');
const lignes = sh.cells.slice(1);
ok(lignes.map(r => r[0]).join(',') === '2026-11-30,2026-12-01,2026-12-02,2026-12-03,2026-12-04', 'une ligne par date, triées');
const d3 = lignes.find(r => r[0] === '2026-12-03');
ok(d3[6] === 16.5 && d3[7] === 50 && d3[8] === 7 && d3[9] === 'kg' && d3[10] === 'oui' && d3[11] === 'Seau veau', '03/12 : veaux 16,5, total 50, 7 traites, unité kg, complet, destination inconnue notée');
const d1 = lignes.find(r => r[0] === '2026-12-01');
ok(d1[6] === 17 && d1[9] === 'L' && d1[12] === 'horizon_dernieres_traites_FAUX_1.csv', '01/12 : lait aux veaux 17 L, fichier source');
ok(!JSON.stringify(sh.cells).match(/€|prix|montant/i), 'aucun prix dans l\'onglet');
/* relancer sans nouveau fichier ne change rien */
const avant = JSON.stringify(sh.cells);
fichiers.length = 0; G('veauxLaitImporter');
ok(JSON.stringify(sh.cells) === avant, 'relance sans fichier : onglet inchangé');

/* ---------- 4. action veaux.lait ---------- */
const r = JSON.parse(JSON.stringify(G('mod_veaux_lait_', {prenom: 'Matteo', role: 'salarie'}, {jours: 3})));
ok(r.jours.length === 3 && r.jours[0].date === '2026-12-04' && r.jours[1].veaux === 16.5 && r.jours[1].complet === true, 'veaux.lait : 3 derniers jours, le plus récent d\'abord');
console.log('OK : ' + n + ' vérifications (lait des veaux, Veaux.gs).');
