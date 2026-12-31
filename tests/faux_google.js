/* Imitation des services Google Apps Script pour les tests Node (et le faux serveur d'API des tests navigateur).
   SpreadsheetApp, CacheService, PropertiesService, LockService, DriveApp, Utilities (dont computeDigest SHA-256),
   ContentService, ScriptApp, Session, et un FAUX MailApp : les mails ne partent pas, ils vont dans `boite`.
   Aucune vraie donnée : adresses de test en « .invalid » (domaine qui n'existe pas).
   Usage : const F = require('./faux_google'); const g = F.creer(); g.charger(['apps-script/Api.gs']); g.appel(cle, action, donnees) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const RACINE = path.join(__dirname, '..');
const p2 = n => String(n).padStart(2, '0');

/* o.colonnes : largeur d'un onglet neuf (26 dans Google). 200 par défaut : Gnr.gs et Kpi.gs créent des onglets de plus de 26 colonnes sans agrandir. */
function creer(o = {}) {
  const feuilles = {}, cache = {}, props = {}, drive = {fichiers: {}, dossiers: {}}, boite = [], classeurs = {};
  /* v0.6.4 : vraie limite de colonnes : lire ou écrire au-delà de getMaxColumns = erreur, il faut d'abord
     insertColumnsAfter. appendRow agrandit tout seul. sh.largeur(n) : pour imiter un onglet existant. */
  function feuille(nom) {
    const d = []; let largeur = o.colonnes || 200;
    /* formats de nombre gardés case par case (seulement les formats) ; une case nombre au format date est relue comme une Date */
    const fmt = [];
    const estFormatDate = f => { const t = String(f || '').replace(/"[^"]*"|\[[^\]]*\]/g, ''); return t !== 'General' && t !== '@' && !/[0#]/.test(t) && /[dmyhs]/i.test(t); };
    const sh = {
      nom, d, getName: () => nom,
      getLastRow: () => d.length, getLastColumn: () => d.reduce((m, r) => Math.max(m, r.length), 0),
      getMaxColumns: () => largeur, getMaxRows: () => Math.max(d.length, 1000), largeur: n => { largeur = n; return sh; },
      insertColumnsAfter: (apres, n) => { if (apres < 1 || apres > largeur) throw new Error('colonne hors de la feuille ' + nom); fmt.forEach(l => { if (l && l.length > apres) l.splice(apres, 0, ...Array(n)); }); d.forEach(l => { if (l.length > apres) l.splice(apres, 0, ...Array(n).fill('')); }); largeur += n; return sh; },
      appendRow: r => { largeur = Math.max(largeur, r.length); d.push(r.slice()); return sh; }, setFrozenRows: () => sh,
      copyTo: ss => { const c = ss.insertSheet('Copie de ' + nom); d.forEach((l, i) => { c.d[i] = l.slice(); }); c.setName = n => { delete feuilles['Copie de ' + nom]; c.nom = n; feuilles[n] = c; return c; }; return c; },
      deleteRows: (debut, n) => { d.splice(debut - 1, n); fmt.splice(debut - 1, n); return sh; },
      protect: () => ({setDescription() { return this; }, setWarningOnly() { return this; }}),
      getDataRange: () => sh.getRange(1, 1, Math.max(d.length, 1), Math.max(sh.getLastColumn(), 1)),
      getRange(r, c, nr = 1, nc = 1) {
        if (c + nc - 1 > largeur) throw new Error(`Les coordonnées de la plage sont en dehors des dimensions de la feuille (${nom} : colonne ${c + nc - 1} sur ${largeur}).`);
        const format = (i, j) => (fmt[r - 1 + i] || [])[c - 1 + j] || 'General';
        const cell = (i, j) => { const row = d[r - 1 + i] || []; const v = row[c - 1 + j];
          if (typeof v === 'number' && estFormatDate(format(i, j))) return dateDeNumero(v);
          return v === undefined ? '' : v; };
        const poser = f => { for (let i = 0; i < nr; i++) { const l = fmt[r - 1 + i] = fmt[r - 1 + i] || []; for (let j = 0; j < nc; j++) l[c - 1 + j] = f(i, j); } return rg; };
        const rg = {
          getValues: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => cell(i, j))),
          getDisplayValues: () => rg.getValues().map(l => l.map(v => v instanceof Date ? v.toISOString() : String(v))),
          getValue: () => cell(0, 0), getDisplayValue: () => String(cell(0, 0)),
          setValues: v => { v.forEach((l, i) => l.forEach((x, j) => { while (d.length < r + i) d.push([]); d[r - 1 + i][c - 1 + j] = x; })); return rg; },
          setValue: v => rg.setValues([[v]]), setFontWeight: () => rg, clearContent: () => rg,
          setNumberFormat: f => poser(() => f), setNumberFormats: f => poser((i, j) => f[i][j]),
          getNumberFormat: () => format(0, 0), getNumberFormats: () => Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => format(i, j)))
        };
        return rg;
      }
    };
    return sh;
  }
  const classeur = (id, nom, f) => ({getId: () => id, getName: () => nom, getSheetByName: n => f[n] || null, insertSheet: n => (f[n] = feuille(n)),
    getSheets: () => Object.values(f), getSpreadsheetTimeZone: () => 'Europe/Paris'});
  const ss = classeur('BASE_TEST', 'Base de test', feuilles);
  const dossier = n => {
    const sous = {};
    return {nom: n, getId: () => 'D_' + n,
      getFoldersByName: s => { const l = sous[s] ? [sous[s]] : []; return {hasNext: () => l.length > 0, next: () => l.shift()}; },
      createFolder: s => (sous[s] = dossier(n + '/' + s)),
      createFile: b => { const id = 'F' + Object.keys(drive.fichiers).length + 'abcdefghijklmnopqrstuv'; drive.fichiers[id] = b; b.dossier = n; return {getId: () => id, getUrl: () => 'https://drive.exemple/' + id}; }};
  };
  const G = {
    SpreadsheetApp: {getActive: () => ss, flush: () => {},
      create: nom => { const id = 'S' + Object.keys(classeurs).length + 'archivexxxxxxxxxxxxxxx'; const f = {}; f['Feuille 1'] = feuille('Feuille 1'); return (classeurs[id] = classeur(id, nom, f)); },
      openById: id => { if (!classeurs[id]) throw new Error('classeur inconnu'); return classeurs[id]; }},
    CacheService: {getScriptCache: () => ({get: k => cache[k] || null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; }})},
    PropertiesService: {getScriptProperties: () => ({getProperty: k => props[k] === undefined ? null : props[k], setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; }})},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}}), getUserLock: () => ({tryLock: () => true, releaseLock: () => {}})},
    ContentService: {createTextOutput: s => ({s, setMimeType() { return this; }}), MimeType: {JSON: 'json'}},
    ScriptApp: {AuthMode: {FULL: 1}, getProjectTriggers: () => [], deleteTrigger: () => {},
      newTrigger: () => { const t = {timeBased: () => t, onMonthDay: () => t, atHour: () => t, everyDays: () => t, everyMinutes: () => t, create: () => t}; return t; }},
    Session: {getScriptTimeZone: () => 'Europe/Paris'},
    MailApp: {sendEmail: (o, sujet, corps) => { boite.push(typeof o === 'object' ? {...o, quand: Date.now()} : {to: o, subject: sujet, body: corps, quand: Date.now()}); }, getRemainingDailyQuota: () => 100},
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate: (dt, tz, f) => f.replace('yyyy', dt.getFullYear()).replace('MM', p2(dt.getMonth() + 1)).replace('dd', p2(dt.getDate())).replace('HH', p2(dt.getHours())).replace('mm', p2(dt.getMinutes())).replace('ss', p2(dt.getSeconds())).replace(/^u$/, String(dt.getDay() || 7)).replace(/^H$/, String(dt.getHours())).replace(/^m$/, String(dt.getMinutes())),
      base64Decode: s => Array.from(Buffer.from(s, 'base64')), base64Encode: b => Buffer.from(b).toString('base64'),
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      newBlob: (bytes, type, name) => ({bytes, type, name, getBytes: () => bytes, getContentType: () => type}),
      DigestAlgorithm: {SHA_256: 'sha256'}, Charset: {UTF_8: 'utf8'},
      computeDigest: (alg, txt) => Array.from(crypto.createHash('sha256').update(String(txt), 'utf8').digest()).map(b => b > 127 ? b - 256 : b)
    },
    DriveApp: {
      getRootFolder: () => (drive.dossiers['(racine)'] = drive.dossiers['(racine)'] || dossier('racine')),
      getFoldersByName: n => { const l = drive.dossiers[n] ? [drive.dossiers[n]] : []; return {hasNext: () => l.length > 0, next: () => l.shift()}; },
      createFolder: n => (drive.dossiers[n] = dossier(n)),
      getFileById: id => {
        if (id === 'BASE_TEST' || classeurs[id]) return {getParents: () => ({next: () => dossier('ferme')}), moveTo: () => {}};
        const f = drive.fichiers[id]; if (!f) throw new Error('fichier inconnu');
        return {getBlob: () => f, getThumbnail: () => G.Utilities.newBlob([1, 2, 3], 'image/png', 'mini')};
      }
    },
    console
  };
  vm.createContext(G);
  /* numéro de jour du tableur (0 = 30/12/1899) → Date du contexte des .gs (pour que « instanceof Date » y soit vrai) */
  const DateGs = vm.runInContext('Date', G);
  function dateDeNumero(n) { const j = Math.floor(n); return new DateGs(1899, 11, 30 + j, 0, 0, 0, Math.round((n - j) * 864e5)); }
  return {
    G, feuilles, cache, props, drive, boite, classeurs,
    charger(fichiers) { fichiers.forEach(f => vm.runInContext(fs.readFileSync(path.join(RACINE, f), 'utf8'), G, {filename: f})); return this; },
    executer(code) { return vm.runInContext(code, G); },
    /* appel comme le téléphone : POST texte JSON {_cle, cle, action, ...} */
    appel(cle, action, d = {}) { return JSON.parse(G.doPost({postData: {contents: JSON.stringify({...d, _cle: cle, action, ...('cle' in d ? {} : {cle})})}}).s); },
    brut(corps) { return JSON.parse(G.doPost({postData: {contents: corps}}).s); },
    /* v0.5.8 : les simples lectures attendent dans le cache (tampon) : on les écrit d'abord, comme le fait la veille */
    journal() { try { this.executer('if (typeof journalTamponViderApi_ === "function") journalTamponViderApi_();'); } catch (e) {} const sh = feuilles['Journal appli']; return sh ? sh.d.slice(1) : []; },
    /* personnes de test : prénoms seulement + adresses inventées (.invalid) */
    personnes(liste) {
      const sh = ss.insertSheet('Personnes');
      sh.appendRow(['Prénom', 'Rôle', 'Adresse mail', 'Actif', 'Remarque']);
      liste.forEach(p => sh.appendRow([p.prenom, p.role || 'salarie', p.mail || '', p.actif === false ? 'non' : 'oui', 'test']));
      delete cache.personnes_v04;
    },
    dernierCode(mail) { const m = boite.filter(x => x.to === mail).pop(); const r = m && /(\d{6})/.exec(m.subject + ' ' + m.body); return r ? r[1] : null; }
  };
}
module.exports = {creer, RACINE};
