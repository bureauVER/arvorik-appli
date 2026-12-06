/* Test de apps-script/Images.gs (importation des images de comparaison) avec Api.gs, dans Node, sans Google.
   Faux Drive : un dossier par catégorie + images_catalogue.csv (+ a_telecharger.csv).
   Vérifie : une ligne par image, catégorie = sous-dossier, titre/source/licence/valeur du CSV,
   images du « Bovin malade » bloquées (bloque_accord_editeur = oui) et NON servies tant que
   le réglage images.bovin_malade_autorise n'est pas à oui, « non » de Kevin gardé, fichier disparu → inactif.
   Usage : node tests/images_gs_test.js [dossier logiciel/images réel]   (sans argument : petit catalogue inventé) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const racine = path.join(__dirname, '..');

function parseCsv(t) {   // CSV simple (guillemets doublés)
  const L = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; r.push(c); L.push(r); r = []; c = ''; }
    else c += ch;
  }
  if (c || r.length) { r.push(c); L.push(r); }
  return L;
}
function feuille() {
  const d = [];
  const sh = {d, getLastRow: () => d.length, getLastColumn: () => d.reduce((m, r) => Math.max(m, r.length), 0), setFrozenRows: () => sh,
    appendRow: r => { d.push(r.slice()); return sh; },
    getRange(r, c, nr = 1, nc = 1) {
      const cell = (i, j) => { const row = d[r - 1 + i] || []; const v = row[c - 1 + j]; return v === undefined ? '' : v; };
      const rg = {getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => cell(i, j))),
        getDisplayValues: () => rg.getValues().map(l => l.map(v => String(v))), getValue: () => cell(0, 0),
        setValues: v => { v.forEach((l, i) => l.forEach((x, j) => { while (d.length < r + i) d.push([]); d[r - 1 + i][c - 1 + j] = x; })); return rg; },
        setValue: v => rg.setValues([[v]]), setFontWeight: () => rg};
      return rg;
    }};
  return sh;
}
const feuilles = {}, props = {}, cache = {}, fichiers = {};
const ss = {getSheetByName: n => feuilles[n] || null, insertSheet: n => (feuilles[n] = feuille()), getSpreadsheetTimeZone: () => 'Europe/Paris'};
const it = l => { l = l.slice(); return {hasNext: () => l.length > 0, next: () => l.shift()}; };
let nId = 0;
function fichier(nom, type, contenu) {
  const id = 'ID' + String(++nId).padStart(4, '0') + 'abcdefghijklmnopqrstuvwxyz';
  const f = {getId: () => id, getName: () => nom, getMimeType: () => type,
    getBlob: () => ({getDataAsString: () => contenu, getBytes: () => Buffer.from(contenu || 'x'), getContentType: () => type}), getThumbnail: () => f.getBlob()};
  fichiers[id] = f; return f;
}
function dossier(nom) {
  const d = {nom, sous: [], fichiers: [], getName: () => nom, getFolders: () => it(d.sous), getFiles: () => it(d.fichiers),
    getFilesByName: n => it(d.fichiers.filter(f => f.getName() === n))};
  return d;
}
const RACINE = dossier('Arvorik – images de comparaison');
const G = {
  SpreadsheetApp: {getActive: () => ss},
  PropertiesService: {getScriptProperties: () => ({getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }})},
  CacheService: {getScriptCache: () => ({get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; }})},
  LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}})},
  ContentService: {createTextOutput: s => ({s, setMimeType() { return this; }}), MimeType: {JSON: 'json'}},
  Utilities: {parseCsv, base64Encode: b => Buffer.from(b).toString('base64'), getUuid: () => 'u' + Math.random(), formatDate: () => ''},
  DriveApp: {getFolderById: id => { if (id !== 'DOSSIER') throw new Error('dossier inconnu'); return RACINE; },
    getFoldersByName: n => it(n === RACINE.nom ? [RACINE] : []), getFileById: id => { if (!fichiers[id]) throw new Error('inconnu'); return fichiers[id]; }},
  Logger: {log: () => {}}, console
};
vm.createContext(G);
vm.runInContext(fs.readFileSync(path.join(racine, 'apps-script/Api.gs'), 'utf8'), G, {filename: 'Api.gs'});
vm.runInContext(fs.readFileSync(path.join(racine, 'apps-script/Images.gs'), 'utf8'), G, {filename: 'Images.gs'});

/* ---------- le dossier : réel (logiciel/images) ou inventé ---------- */
const reel = process.argv[2];
let attendu;
if (reel) {
  for (const cat of fs.readdirSync(reel)) {
    const p = path.join(reel, cat); if (!fs.statSync(p).isDirectory()) continue;
    const d = dossier(cat); RACINE.sous.push(d);
    fs.readdirSync(p).filter(f => /\.(jpe?g|png)$/i.test(f)).forEach(f => d.fichiers.push(fichier(f, 'image/jpeg', 'img')));
  }
  ['images_catalogue.csv', 'a_telecharger.csv'].forEach(n => { const f = path.join(reel, n); if (fs.existsSync(f)) RACINE.fichiers.push(fichier(n, 'text/csv', fs.readFileSync(f, 'utf8'))); });
  const cat = parseCsv(fs.readFileSync(path.join(reel, 'images_catalogue.csv'), 'utf8'));
  const h = cat[0]; attendu = {images: cat.length - 1, bovin: cat.slice(1).filter(r => /bovin malade/i.test(r[h.indexOf('licence')]) || /^le bovin malade/i.test(r[h.indexOf('source')])).length};
} else {
  const b = dossier('bouses'), c = dossier('cmt'), r = dossier('refus_auge');
  RACINE.sous.push(b, c, r);
  b.fichiers.push(fichier('p103_bouse_normale.jpg', 'image/jpeg', 'a'), fichier('p104_diarrhee.jpg', 'image/jpeg', 'b'));
  c.fichiers.push(fichier('schema_cmt_2plus.jpg', 'image/jpeg', 'c'));
  r.fichiers.push(fichier('IMG_0001.jpg', 'image/jpeg', 'd'), fichier('notes.txt', 'text/plain', 'pas une image'));
  RACINE.fichiers.push(fichier('images_catalogue.csv', 'text/csv', 'id,categorie,titre,fichier,source,licence,type,valeur,legende\n' +
    'bm_bouse_normale,bouses,Bouse normale,bouses/p103_bouse_normale.jpg,"Le bovin malade, éditeur (exemple), p. 103","usage interne Bovin malade (accord écrit attendu)",comparaison,normales,Bouse en galette\n' +
    'bm_diarrhee,bouses,Diarrhée,bouses/p104_diarrhee.jpg,"Le bovin malade, éditeur (exemple), p. 104","usage interne Bovin malade (accord écrit attendu)",comparaison,liquides (diarrhée),\n' +
    'schema_cmt_2plus,cmt,CMT ++,cmt/schema_cmt_2plus.jpg,Schéma dessiné pour l\'élevage,schéma dessiné pour l\'élevage,comparaison,++,\n'));
  RACINE.fichiers.push(fichier('a_telecharger.csv', 'text/csv', 'categorie,titre,url_fichier,page_source,auteur,licence,licence_verifiee\n' +
    'cmt,CMT libre,https://upload.example.org/cmt.jpg,https://example.org/page,Auteur,CC BY-SA 4.0,oui\n' +
    'cmt,CMT pas vérifiée,https://upload.example.org/cmt2.jpg,https://example.org/page2,Auteur,?,non\n'));
  attendu = {images: 4, bovin: 2};
}

let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const u = {prenom: 'Xavier', role: 'salarie'};

let msg = G.imagesImporter();
const sh = feuilles.Images, tete = sh.d[0], col = n => tete.indexOf(n);
const L = sh.d.slice(1);
ok(sh && G.IMAGES_ENTETES.every(h => tete.includes(h)), 'onglet Images créé avec les colonnes v0.3 (licence, valeur, légende, bloque_accord_editeur)');
const drive = L.filter(r => String(r[col('Fichier Drive')]).startsWith('ID'));
ok(drive.length === attendu.images, `une ligne par image du dossier (${drive.length} / ${attendu.images})`);
ok(L.filter(r => r[col('bloque_accord_editeur')] === 'oui').length === attendu.bovin, `images du « Bovin malade » bloquées : ${attendu.bovin}`);
ok(L.every(r => r[col('Catégorie')] && /^[a-z0-9_]+$/.test(r[col('Catégorie')])), 'catégorie = nom du sous-dossier');
ok(!JSON.stringify(sh.d).match(/€|\bprix\b/i), 'aucun prix dans l\'onglet');
const bouses = L.filter(r => r[col('Catégorie')] === 'bouses');
ok(bouses.some(r => r[col('Valeur')]), 'valeur (réponse proposée) reprise du CSV');

const actives = x => /^oui/.test(x[col('Actif')]);
let r = G.imagesListeApi_(u, {categorie: 'bouses'});
ok(r.images.length === bouses.filter(x => actives(x) && x[col('bloque_accord_editeur')] !== 'oui').length, `bouses : images du Bovin malade NON servies tant que le réglage n'est pas à oui (${r.images.length} servies)`);
G.ecrireReglageApi_({prenom: 'Kevin', role: 'kevin'}, 'images.bovin_malade_autorise', 'oui', '', 'images');
cache['reglages_v03'] = undefined; delete cache['reglages_v03'];
r = G.imagesListeApi_(u, {categorie: 'bouses'});
ok(r.images.length === bouses.filter(actives).length && r.images.length > 0 && r.images.every(x => /^(data:|https:)/.test(x.url) && 'valeur' in x && 'licence' in x), `réglage à oui : toutes servies, avec valeur et licence (${r.images.length})`);

if (!reel) {
  r = G.imagesListeApi_(u, {categorie: 'cmt'});
  ok(r.images.length === 2 && r.images.some(x => x.url === 'https://upload.example.org/cmt.jpg') && !r.images.some(x => /cmt2/.test(x.url)), 'image libre : lien https servi si licence vérifiée, sinon inactive');
  ok(G.imagesListeApi_(u, {categorie: 'refus_auge'}).images.length === 1, 'photo de la ferme sans ligne dans le CSV : titre = nom du fichier, servie');
  // Kevin met « non » sur une image, puis un fichier disparaît ; réimportation
  const k = L.findIndex(x => x[col('Titre')] === 'Diarrhée') + 2;
  sh.getRange(k, col('Actif') + 1).setValue('non');
  RACINE.sous.find(d => d.nom === 'refus_auge').fichiers.shift();
  msg = G.imagesImporter();
  const L2 = sh.d.slice(1);
  ok(L2.find(x => x[col('Titre')] === 'Diarrhée')[col('Actif')] === 'non', 'réimportation : le « non » de Kevin est gardé');
  ok(/^non \(fichier absent\)/.test(L2.find(x => x[col('Catégorie')] === 'refus_auge')[col('Actif')]) && G.imagesListeApi_(u, {categorie: 'refus_auge'}).images.length === 0, 'fichier disparu : ligne gardée, inactive, plus servie');
  ok(L2.length === L.length, 'rien n\'est effacé, pas de doublon');
}
console.log(msg);
console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
