// Usage : node tests/repro_gs_test.js <dossier des CSV> (reel.json fabriqué par repro_demo_fabriquer.py dans ce dossier)
// Test hors ligne de Repro.gs avec des faux services Apps Script et les vrais CSV.
const fs = require('fs'), vm = require('vm'), crypto = require('crypto');
const dir = (process.argv[2] || '.') + '/';   // dossier des CSV (non versionnés)
function parseCsv(t) { const out = []; let row = [], f = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f.replace(/\r$/, '')); out.push(row); row = []; f = ''; } else f += c; } if (f || row.length) { row.push(f); out.push(row); } return out; }
const fichiers = [
  ['2026-12-05 – Vaches – état repro – v1', 'vaches_etat.csv'], ['2026-12-05 – Génisses et veaux – état repro – v1', 'genisses_etat.csv'],
  ['2026-12-05 – Inséminations sur 24 mois (Horizon) – v2', 'ia.csv'], ['2026-12-01 – Inséminations sur 24 mois (Horizon) – v1', 'velages.csv'],
  ['2026-12-05 – Historique des vêlages 2020-2026 (Horizon) – v2', 'velages.csv'], ['2026-12-05 – Sorties détaillées avec motif, sans montant (Horizon) – v1', 'sorties.csv'],
  ['2026-12-05 – Effectifs par catégorie et troupeau, jour par jour (reconstitués) – v1', 'eff_jour.csv']
].map(([titre, f], i) => ({getName: () => titre, getId: () => 'id' + i, getMimeType: () => 'text/csv', getLastUpdated: () => new Date('2026-12-05T16:00:00Z'), getBlob: () => ({getDataAsString: () => fs.readFileSync(dir + f, 'utf8')})}));
const cache = new Map();
const ctx = {
  console, Date, JSON, Math, Number, String, Object, Array, RegExp, isNaN,
  PropertiesService: {getScriptProperties: () => ({getProperty: () => null})},
  DriveApp: {getFoldersByName: () => { let n = 0; return {hasNext: () => n === 0, next: () => { n++; return {getFiles: () => { let k = 0; return {hasNext: () => k < fichiers.length, next: () => fichiers[k++]}; }}; }}; }},
  MimeType: {GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet', CSV: 'text/csv'},
  Utilities: {parseCsv, formatDate: (d, tz, f) => f === 'yyyy-MM-dd' ? d.toISOString().slice(0, 10) : d.toISOString().replace(/\D/g, '').slice(0, 14),
    computeDigest: (a, s) => [...crypto.createHash('md5').update(s).digest()], base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'), DigestAlgorithm: {MD5: 'md5'}},
  Session: {getScriptTimeZone: () => 'Europe/Paris'},
  CacheService: {getScriptCache: () => ({get: k => cache.get(k) ?? null, getAll: ks => Object.fromEntries(ks.map(k => [k, cache.get(k)])), put: (k, v) => cache.set(k, v), putAll: o => Object.entries(o).forEach(([k, v]) => cache.set(k, v))})}
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../apps-script/Repro.gs', 'utf8'), ctx);
const D = vm.runInContext('mod_repro_donnees_({prenom:"Kevin"}, {}).donnees', ctx);
const D2 = vm.runInContext('mod_repro_donnees_({prenom:"Kevin"}, {}).donnees', ctx);   // depuis le cache
const ref = JSON.parse(fs.readFileSync(dir + 'reel.json', 'utf8'));
let ok = true;
for (const k of ['animaux', 'velages', 'ia', 'sorties', 'effectifs', 'colsAnimaux', 'dateInventaire']) {
  const a = JSON.stringify(D[k]), b = JSON.stringify(ref[k]);
  if (a !== b) { ok = false; console.log('DIFF', k, a.length, b.length); const i = [...a].findIndex((c, j) => c !== b[j]); console.log(a.slice(i - 80, i + 80)); console.log(b.slice(i - 80, i + 80)); }
}
console.log('dateExport', D.dateExport, 'sources', D.sources.map(s => s.titre.slice(0, 50)));
console.log('cache identique :', JSON.stringify(D2) === JSON.stringify(D), 'morceaux :', cache.size);
console.log(ok ? 'Repro.gs = convertisseur Python : OK' : 'ÉCART');
const M = require(__dirname + '/../modules/repro.js');
const r = M.calculer(D, {}, '2026-12-06');
console.log('calcul sur les données de Repro.gs :', r.depart.brehand, 'VL Bréhand ;', Math.round(r.mois[2].velages), 'vêlages en', r.mois[2].mois);
