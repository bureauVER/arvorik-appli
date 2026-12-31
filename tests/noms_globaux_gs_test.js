/* Apps Script met tous les fichiers .gs dans le même espace de noms : un nom défini deux fois, le dernier fichier gagne sans rien dire.
   Ce test lit apps-script/*.gs et refuse tout nom global (function, var, const, let, class) défini deux fois, dans un fichier ou entre deux,
   et tout nom qui cache un service de Google.   Usage : node tests/noms_globaux_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const D = path.join(__dirname, '..', 'apps-script'), noms = new Map(); let ko = 0;
const dire = (c, m) => { if (!c) ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
/* textes, expressions régulières et commentaires effacés (mêmes longueurs), pour ne compter que les accolades du code */
function nettoyer(s) {
  let r = '', i = 0, avant = '';
  while (i < s.length) {
    const c = s[i], d = s.substr(i, 2); let j = i;
    if (d === '//') { j = s.indexOf('\n', i); if (j < 0) j = s.length; }
    else if (d === '/*') { j = s.indexOf('*/', i + 2) + 2; if (j < 2) throw new Error('commentaire pas fermé'); }
    else if (c === '"' || c === "'" || c === '`') { j = i + 1; while (s[j] !== c) j += s[j] === '\\' ? 2 : 1; j++; avant = 'x'; }
    else if (c === '/' && /[=(,:;!&|?{}\[+\-*%<>~^]|^$/.test(avant) || (c === '/' && /\b(return|typeof|case)\s*$/.test(r.slice(-12)))) {
      j = i + 1; let cl = false; while (cl || s[j] !== '/') { if (s[j] === '\\') j++; else if (s[j] === '[') cl = true; else if (s[j] === ']') cl = false; j++; } j++; avant = 'x';
    }
    if (j > i) { r += s.slice(i, j).replace(/[^\n]/g, ' '); i = j; } else { r += c; if (/\S/.test(c)) avant = c; i++; }
  }
  return r;
}
const fichiers = fs.readdirSync(D).filter(f => f.endsWith('.gs')).sort();
fichiers.forEach(f => {
  const src = fs.readFileSync(path.join(D, f), 'utf8'), s = nettoyer(src); new vm.Script(src, {filename: f});
  const noter = (n, i) => { const o = f + ':' + s.slice(0, i).split('\n').length; if (!noms.has(n)) noms.set(n, []); noms.get(n).push(o); };
  let p = 0, k = 0, decl = false; const re = /[{}()[\];,]|[A-Za-z_$][\w$]*/g; let m, t = [];
  while ((m = re.exec(s))) t.push([m[0], m.index]);
  for (; k < t.length; k++) {
    const [x, i] = t[k];
    if ('{(['.includes(x)) p++; else if ('})]'.includes(x)) p--;
    else if (p) continue;
    else if (x === ';') decl = false;
    else if (x === ',') { if (decl) noter(t[k + 1][0], t[k + 1][1]); }
    else if (x === 'function' && /(^|[;}\n])\s*$/.test(s.slice(0, i)) || x === 'class') { decl = false; noter(t[k + 1][0], t[k + 1][1]); }
    else if (x === 'var' || x === 'let' || x === 'const') { decl = true; noter(t[k + 1][0], t[k + 1][1]); }
  }
  if (p) dire(false, f + ' : accolades mal lues (' + p + ')');
});
const doubles = [...noms].filter(([, o]) => o.length > 1), G = ['SpreadsheetApp', 'Utilities', 'DriveApp', 'UrlFetchApp', 'CacheService', 'PropertiesService', 'LockService', 'ContentService', 'Session', 'MailApp', 'GmailApp', 'ScriptApp', 'HtmlService', 'Logger', 'Date', 'Math', 'JSON'];
dire(fichiers.length > 20 && noms.size > 1000, `${fichiers.length} fichiers, ${noms.size} noms globaux lus`);
dire(!doubles.length, 'aucun nom défini deux fois' + (doubles.length ? ' : ' + doubles.map(([n, o]) => n + ' (' + o.join(', ') + ')').join(' ; ') : ''));
dire(!G.some(n => noms.has(n)), 'aucun nom de Google repris');
process.exit(ko ? 1 : 0);
