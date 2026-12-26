/* Faux Sheets pour les tests « santé 1 » d'apps-script/Veaux.gs (n° et textes INVENTÉS). Pas un test : importé par tests/sante1_veaux_*_gs_test.js.
   creer({maintenant}) : horloge figée (heure de Paris), aucun accès à une vraie base. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
exports.creer = function (o) {
  const etat = {maintenant: new Date(o.maintenant)}, onglets = {}, reglages = {};
  class D extends Date { constructor(...a) { if (a.length) super(...a); else super(etat.maintenant.getTime()); } static now() { return etat.maintenant.getTime(); } }
  const parts = d => Object.fromEntries(new Intl.DateTimeFormat('fr-FR', {timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}).formatToParts(d).map(p => [p.type, p.value]));
  const formatDate = (d, tz, f) => { const p = parts(d); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour === '24' ? '00' : p.hour).replace('mm', p.minute); };
  const onglet = () => {
    const cells = [], g = (r, c) => (cells[r - 1] || [])[c - 1] ?? '';
    const sh = {cells, getLastRow: () => cells.length, getLastColumn: () => Math.max(0, ...cells.map(r => r.length)), appendRow: r => { cells.push(r.slice()); }, setFrozenRows() {},
      getRange(r, c, nr = 1, nc = 1) {
        const lire = () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => g(r + i, c + j)));
        const x = {getValues: lire, getDisplayValues: () => lire().map(l => l.map(v => String(v))), setNumberFormat: () => x, setFontWeight: () => x,
          setValues: v => { v.forEach((l, i) => l.forEach((y, j) => { while (cells.length < r + i) cells.push([]); cells[r + i - 1][c + j - 1] = y; })); return x; }};
        return x;
      }};
    return sh;
  };
  const ctx = {console, Date: D, JSON, Math, Number, String, Object, Array, RegExp, isNaN, isFinite,
    SpreadsheetApp: {getActive: () => ({getSpreadsheetTimeZone: () => 'Europe/Paris', getSheetByName: n => onglets[n] || null})},
    Utilities: {formatDate, newBlob: (b, t, nom) => ({nom}), base64Decode: s => s},
    DriveApp: {getFoldersByName: () => ({hasNext: () => false}), createFolder: () => ({createFile: b => ({getUrl: () => 'https://drive.exemple/' + b.nom})})},
    ongletApi_: (n, ent) => { if (!onglets[n]) { onglets[n] = onglet(); onglets[n].cells.push(ent.slice()); } return onglets[n]; },
    reglageApi_: (k, d) => reglages[k] || d, kevinSeulApi_: () => {}, journalApi_: () => {}, reproAttendus_: () => []};
  vm.createContext(ctx);
  vm.runInContext(require('./cases_api'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Veaux.gs'), 'utf8'), ctx);
  return {onglets, heure: h => { etat.maintenant = new Date(h); }, appel: (f, u, p) => JSON.parse(JSON.stringify(ctx['mod_veaux_' + f + '_'](u, p || {})))};
};
/* petit compteur : t.verif(condition, texte) ; t.fin(nom) écrit la dernière ligne et sort en erreur s'il y a un échec */
exports.compteur = () => {
  let n = 0, ko = 0;
  return {verif: (c, m) => { if (c) n++; else { ko++; console.log('ECHEC ' + m); } }, fin: nom => { console.log(ko ? `ECHEC : ${ko} échec(s), ${n} OK (${nom}).` : `OK : ${n} vérifications (${nom}).`); process.exit(ko ? 1 : 0); }};
};
