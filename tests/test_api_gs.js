/* Test de apps-script/Api.gs dans Node, avec une imitation minimale des services Google
   (SpreadsheetApp, CacheService, PropertiesService, LockService, DriveApp, Utilities, ContentService).
   Vérifie le routage « module.action », les droits, les réglages, les messages, les photos, les images,
   l'anti-doublon de la file hors réseau et le journal des nutritionnistes.
   Usage : node tests/test_api_gs.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const racine = path.join(__dirname, '..');

/* ---------- imitation des services ---------- */
function feuille(nom) {
  const d = [];   // tableau de lignes
  const sh = {
    nom, d,
    getLastRow: () => d.length, getLastColumn: () => d.reduce((m, r) => Math.max(m, r.length), 0),
    appendRow: r => { d.push(r.slice()); return sh; }, setFrozenRows: () => sh,
    getRange(r, c, nr = 1, nc = 1) {
      const cell = (i, j) => { const row = d[r - 1 + i] || []; const v = row[c - 1 + j]; return v === undefined ? '' : v; };
      const rg = {
        getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => cell(i, j))),
        getDisplayValues: () => rg.getValues().map(l => l.map(v => v instanceof Date ? v.toISOString() : String(v))),
        getValue: () => cell(0, 0),
        setValues: v => { v.forEach((l, i) => l.forEach((x, j) => { while (d.length < r + i) d.push([]); d[r - 1 + i][c - 1 + j] = x; })); return rg; },
        setValue: v => rg.setValues([[v]]), setFontWeight: () => rg, clearContent: () => rg
      };
      return rg;
    }
  };
  return sh;
}
const feuilles = {};
const ss = {getSheetByName: n => feuilles[n] || null, insertSheet: n => (feuilles[n] = feuille(n)), getSpreadsheetTimeZone: () => 'Europe/Paris'};
const cache = {}, props = {}, drive = {fichiers: {}, dossiers: {}};
const p2 = n => String(n).padStart(2, '0');
const G = {
  SpreadsheetApp: {getActive: () => ss, flush: () => {}},
  CacheService: {getScriptCache: () => ({get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; }})},
  PropertiesService: {getScriptProperties: () => ({getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }})},
  LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}}), getUserLock: () => ({tryLock: () => true, releaseLock: () => {}})},
  ContentService: {createTextOutput: s => ({s, setMimeType() { return this; }}), MimeType: {JSON: 'json'}},
  ScriptApp: {AuthMode: {FULL: 1}},
  Utilities: {
    getUuid: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, () => (Math.random() * 16 | 0).toString(16)),
    formatDate: (dt, tz, f) => f.replace('yyyy', dt.getFullYear()).replace('MM', p2(dt.getMonth() + 1)).replace('dd', p2(dt.getDate())).replace('HH', p2(dt.getHours())).replace('mm', p2(dt.getMinutes())).replace('ss', p2(dt.getSeconds())).replace(/^u$/, String(dt.getDay() || 7)),
    base64Decode: s => Array.from(Buffer.from(s, 'base64')), base64Encode: b => Buffer.from(b).toString('base64'),
    newBlob: (bytes, type, name) => ({bytes, type, name, getBytes: () => bytes, getContentType: () => type})
  },
  DriveApp: {
    getFoldersByName: n => { const l = drive.dossiers[n] ? [drive.dossiers[n]] : []; return {hasNext: () => l.length > 0, next: () => l.shift()}; },
    createFolder: n => (drive.dossiers[n] = dossier(n)),
    getFileById: id => { const f = drive.fichiers[id]; if (!f) throw new Error('fichier inconnu'); return {getBlob: () => f, getThumbnail: () => G.Utilities.newBlob([1, 2, 3], 'image/png', 'mini')}; }
  },
  console
};
function dossier(n) {
  const sous = {};
  return {nom: n,
    getFoldersByName: s => { const l = sous[s] ? [sous[s]] : []; return {hasNext: () => l.length > 0, next: () => l.shift()}; },
    createFolder: s => (sous[s] = dossier(n + '/' + s)),
    createFile: b => { const id = 'F' + Object.keys(drive.fichiers).length + 'abcdefghijklmnopqrstuv'; drive.fichiers[id] = b; b.dossier = n; return {getId: () => id}; }};
}
vm.createContext(G);
vm.runInContext(fs.readFileSync(path.join(racine, 'apps-script/Api.gs'), 'utf8'), G, {filename: 'Api.gs'});
// un faux module côté Apps Script
vm.runInContext(`
function mod_exemple_roles_() { return ["salarie", "kevin"]; }
function mod_exemple_noter_(u, p) { ongletApi_("Exemple", ["Horodatage", "Prénom", "Valeur"]).appendRow([new Date(), u.prenom, p.valeur]); return { note: true, seuil: reglageApi_("exemple.seuil", 39.5) }; }
function mod_exemple_lire_(u, p) { return [1, 2, 3]; }
`, G);

/* ---------- appels ---------- */
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const appel = (cle, action, d = {}) => JSON.parse(G.doPost({postData: {contents: JSON.stringify({...d, _cle: cle, action, ...('cle' in d ? {} : {cle})})}}).s);
props.API_CLES = JSON.stringify({KEV: {prenom: 'Kevin', role: 'admin', actif: true}, MAT: {prenom: 'Matteo', role: 'chauffeur', actif: true}, ALE: {prenom: 'Alexis', role: 'salarie', actif: true}, NUT: {prenom: 'Vitalac', role: 'nutritionniste', actif: true}})
/* v0.5 : la semaine de test (acces.semaine_test, défaut Kevin ; Xavier) est testée dans journee_gs_test.js ; ici, appli ouverte à tous (comme en v0.4) */
vm.runInContext('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")', G);;

let r = appel('X', 'socle.demarrer');
ok(!r.ok && /Lien personnel/.test(r.erreur), 'clé inconnue refusée');
r = appel('KEV', 'socle.demarrer');
ok(r.ok && r.utilisateur.role === 'kevin' && r.personnes.length === 4 && r.version === vm.runInContext('API_VERSION', G), 'socle.demarrer (ancien rôle admin → kevin), version ' + r.version);
r = appel('KEV', 'inconnu.truc');
ok(!r.ok && /Action inconnue/.test(r.erreur), 'action de module inconnue');
r = appel('MAT', 'socle.personnes');
ok(!r.ok && /Kevin/.test(r.erreur), 'socle.personnes réservé à Kevin');
r = appel('KEV', 'socle.personne_ecrire', {prenom: 'Elise', role: 'salarie', nouveau: true, appli: 'https://bureauver.github.io/arvorik-appli/', _ecriture: true, _id: 'p1'});
ok(r.ok && /^https:\/\/bureauver\.github\.io\/arvorik-appli\/\?cle=[a-f0-9]{20}$/.test(r.lien), 'nouvelle personne : lien personnel créé (clé dans les propriétés)');
ok(!JSON.stringify(Object.values(feuilles).map(f => f.d)).includes(r.lien.split('cle=')[1]), 'la clé n\'est écrite dans aucun onglet');
r = appel('KEV', 'socle.personne_ecrire', {prenom: 'Kevin', actif: false});
ok(!r.ok, 'impossible de couper le compte de Kevin');
// droits
r = appel('ALE', 'exemple.noter', {valeur: 1, _ecriture: true, _id: 'w1'});
ok(r.ok && r.note && r.seuil === 39.5, 'module : salarié autorisé par défaut (mod_exemple_roles_), réglage par défaut');
r = appel('MAT', 'exemple.noter', {valeur: 2});
ok(!r.ok && /accès/.test(r.erreur), 'module : chauffeur refusé (pas dans les rôles du module)');
r = appel('NUT', 'exemple.lire');
ok(!r.ok, 'module : nutritionniste refusé par défaut');
r = appel('KEV', 'socle.droit_ecrire', {prenom: 'Vitalac', module: 'exemple', voit: true, _ecriture: true});
r = appel('NUT', 'exemple.lire');
ok(r.ok && Array.isArray(r.donnees) && r.donnees.length === 3, 'droit coché par Kevin : nutritionniste autorisé ; tableau renvoyé dans « donnees »');
r = appel('KEV', 'socle.droit_ecrire', {prenom: 'Alexis', module: 'exemple', voit: false});
r = appel('ALE', 'exemple.noter', {valeur: 3});
ok(!r.ok, 'droit décoché par Kevin : salarié refusé');
ok(feuilles.Droits && feuilles.Droits.d[0].includes('Vitalac') && feuilles.Droits.d[0].includes('Alexis'), 'onglet Droits : une colonne par personne, une ligne par module');
r = appel('KEV', 'socle.droits');
ok(r.ok && r.table.Vitalac.exemple === true && r.table.Alexis.exemple === false, 'socle.droits relit l\'onglet');
// anti-doublon
const avant = feuilles.Exemple.d.length;
r = appel('ALE', 'exemple.noter', {valeur: 1, _ecriture: true, _id: 'w1'});
ok(r.ok && r.doublon && feuilles.Exemple.d.length === avant, 'anti-doublon : une saisie renvoyée (même _id) n\'est pas refaite');
// réglages
r = appel('KEV', 'socle.reglage_ecrire', {cle: 'exemple.seuil', valeur: '39', description: 'seuil'});
ok(r.ok, 'réglage écrit par Kevin');
r = appel('KEV', 'exemple.noter', {valeur: 9});
ok(r.seuil === 39, 'reglageApi_ lit le réglage de Kevin (39)');
r = appel('KEV', 'socle.reglage_ecrire', {cle: 'stocks.prix_mais', valeur: '135 €/t'});   // faux prix : test du filtre
ok(!r.ok && /prix/i.test(r.erreur), 'réglage avec un prix refusé');
r = appel('MAT', 'socle.reglage_ecrire', {cle: 'exemple.seuil', valeur: '1'});
ok(!r.ok, 'réglages : seul Kevin écrit');
r = appel('KEV', 'socle.demarrer');
ok(r.reglages['exemple.seuil'] === '39', 'socle.demarrer renvoie les réglages');
// messages
r = appel('MAT', 'messages.chauffeur', {prenom: 'Matteo', _ecriture: true});
ok(r.ok, 'chauffeur du jour choisi');
r = appel('KEV', 'messages.envoyer', {a: 'chauffeur', texte: 'Charge à 10 h', lien: 'refus', _ecriture: true, _id: 'm1'});
ok(r.ok && r.message.a === 'Matteo', 'message « au chauffeur » → chauffeur du jour (Matteo)');
r = appel('ALE', 'messages.envoyer', {a: 'salarie', texte: 'Café à 10 h'});
r = appel('MAT', 'socle.messages');
ok(r.ok && r.nonLus === 2 && r.liste.some(m => m.texte === 'Café à 10 h'), 'Matteo : 2 non lus (le sien + « tous les salariés »)');
r = appel('MAT', 'messages.lu', {id: 'm1', _ecriture: true});
r = appel('MAT', 'socle.messages');
ok(r.nonLus === 1, 'message lu');
r = appel('NUT', 'messages.envoyer', {a: 'Matteo', texte: 'coucou'});
ok(!r.ok, 'nutritionniste : écrit seulement à Kevin');
r = appel('KEV', 'messages.envoyer', {a: 'Personne', texte: 'x'});
ok(!r.ok, 'destinataire inconnu refusé');
// photos
r = appel('ALE', 'photos.enregistrer', {module: 'sante', cle: 'temperature', ref: '4521', photo: {base64: Buffer.from('jpegjpeg').toString('base64'), type: 'image/jpeg'}, chiffreLu: 39.8, chiffreRetenu: 39.9, exemple: 'Normal', _ecriture: true, _id: 'ph1'});
ok(r.ok && r.id === 'ph1' && r.fichier, 'photo enregistrée dans Drive');
ok(Object.values(drive.fichiers)[0].dossier === 'Arvorik – photos appli/sante ' + new Date().toISOString().slice(0, 7), 'photo rangée dans « Arvorik – photos appli / sante AAAA-MM »');
ok(feuilles.Photos.d[1][4] === 'temperature' && feuilles.Photos.d[1][2] === 'Alexis', 'le champ « cle » du module (étape) n\'est pas confondu avec la clé personnelle');
r = appel('ALE', 'photos.enregistrer', {module: 'sante', cle: 'bouses', raison: 'Animal dangereux', _ecriture: true, _id: 'ph2'});
ok(r.ok && !r.fichier, 'étape sans photo : raison enregistrée');
r = appel('KEV', 'socle.photos');
ok(r.ok && r.lignes.length === 2 && r.lignes[0].raison === 'Animal dangereux' && r.lignes[1].lienDrive, 'Kevin voit les photos et les raisons');
r = appel('ALE', 'socle.photos');
ok(!r.ok, 'photos : liste réservée à Kevin');
// images de comparaison
drive.fichiers.IMGabcdefghijklmnopqrstuvwx = G.Utilities.newBlob([255, 216, 255], 'image/jpeg', 'img');
ss.insertSheet('Images').appendRow(['Id', 'Catégorie', 'Titre', 'Fichier Drive', 'Source', 'Actif']);
feuilles.Images.appendRow(['b1', 'bouses', 'Bouse liquide', 'https://drive.google.com/file/d/IMGabcdefghijklmnopqrstuvwx/view', 'PLM', 'oui']);
feuilles.Images.appendRow(['b2', 'bouses', 'Bouse normale', 'https://upload.wikimedia.org/x.jpg', 'Wikimedia', '']);
feuilles.Images.appendRow(['b3', 'bouses', 'Retirée', 'IMGabcdefghijklmnopqrstuvwx', 'PLM', 'non']);
feuilles.Images.appendRow(['c1', 'cmt', 'CMT', 'IMGabcdefghijklmnopqrstuvwx', '', '']);
r = appel('ALE', 'images.liste', {categorie: 'bouses'});
ok(r.ok && r.images.length === 2 && /^data:image\/jpeg;base64,/.test(r.images[0].url) && r.images[1].url.startsWith('https://'), 'images.liste : 2 images (Drive en base64, image libre en lien), inactive exclue');
// journal des nutritionnistes
r = appel('KEV', 'socle.journal', {filtre: 'nutritionnistes'});
ok(r.ok && r.lignes.length >= 2 && r.parPersonne[0].prenom === 'Vitalac' && /\d\d:\d\d:\d\d/.test(r.lignes[0].quand), 'journal : consultations des nutritionnistes (qui, quoi, heure à la seconde)');
// GET v0.2
r = JSON.parse(G.doGet({parameter: {cle: 'KEV', action: 'socle.messages'}}).s);
ok(r.ok, 'GET marche encore');
console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
