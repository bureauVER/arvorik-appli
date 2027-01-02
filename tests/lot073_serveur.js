/* Serveur de lot073_ration_playwright.py : les fichiers de l'appli ET les VRAIS .gs (ceux d'ici, ou ceux d'un commit) sur les faux services
   Google, horloge réglable. Personnes, aliments, kilos et effectifs INVENTÉS. Pas un test à lancer seul.
   Usage : node tests/lot073_serveur.js [commit des .gs]
     APPLI=<dossier>   fichiers de l'appli servis (défaut : ce dépôt)   DEBUT=2027-03-10T07:00:00 : heure du serveur
   /exec : l'API ; /avance?min=N ; /panne?v=1 : le serveur ne répond plus à l'API ; /appli?d=<dossier>&v=<version> : change les fichiers servis ;
   /feuille?nom=X ; /feuilles ; /actions : les actions reçues. */
'use strict';
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process'), F = require('./faux_google');
const COMMIT = process.argv[2] || '', DEBUT = process.env.DEBUT || '2027-03-10T07:00:00', JOUR = DEBUT.slice(0, 10);
const g = F.creer({colonnes: 26}), G = g.G; let decalage = new Date(DEBUT).getTime() - Date.now();
const V = vm.runInContext('Date', G), D = function (...a) { return a.length ? new V(...a) : new V(Date.now() + decalage); };
D.prototype = V.prototype; D.now = () => Date.now() + decalage; D.parse = V.parse; D.UTC = V.UTC; G.Date = D;
const git = a => cp.execFileSync('git', a, {cwd: F.RACINE, encoding: 'utf8', maxBuffer: 1 << 26});
const noms = (COMMIT ? git(['ls-tree', '--name-only', COMMIT, 'apps-script/']).split('\n').map(x => x.split('/')[1]) : fs.readdirSync(path.join(F.RACINE, 'apps-script'))).filter(f => /\.gs$/.test(f || ''));
['Api.gs', ...noms.filter(f => f !== 'Api.gs').sort()].forEach(f => COMMIT ? vm.runInContext(git(['show', COMMIT + ':apps-script/' + f]), G, {filename: f}) : g.charger(['apps-script/' + f]));
const gens = [['Kevin', 'kevin', 'KEVINTESTANCIENLIEN1'], ['Léa', 'chauffeur', 'LEATESTANCIENLIEN01']];
g.props.API_CLES = JSON.stringify(Object.fromEntries(gens.map(([prenom, role, cle]) => [cle, {prenom, role, actif: true}])));
g.personnes(gens.map(([prenom, role]) => ({prenom, role})));
const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
regler('acces.semaine_test', 'non'); regler('melangeuse.temps_melange_min', '0');
const ALIM = [['A901', 'Foin inventé', 80, 2, 'fourrage'], ['A902', 'Orge inventée', 90, 1.8, 'concentre'], ['A903', 'Minéral inventé', 90, 0.9, 'mineral'], ['A904', 'Herbe inventée', 25, 5, 'fourrage'],
  ['A905', 'Soja inventé', 90, 1.8, 'concentre'], ['A906', 'Maïs du bas inventé', 35, 5.6, 'fourrage'], ['A907', 'Maïs du haut inventé', 40, 2.6, 'fourrage']];
const ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };
const o = require('./alim_feuille_fictive')();
o.Ration_100 = [['Ration de base'], ['Aliment']].concat(ALIM.map(a => ligne({0: a[1], 1: a[2] / 100, 6: a[3], 7: a[3] * 100 / a[2], 10: a[0]})), [['TOTAL']]);
o['Réglage vache'][0][1] = 150; o.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 0]];
const ss = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
let nid = 0;
const appel = (action, d) => { const x = g.appel('KEVINTESTANCIENLIEN1', action, {...d, _ecriture: true, _id: 'S' + (++nid)}); if (!x.ok) throw new Error(action + ' : ' + x.erreur); return x; };
const eff = g.executer('ongletApi_')('Effectifs_jour', ['date', 'code_lot', 'effectif', 'source', 'saisi_le', 'auteur', 'id']);
[['VL_BREHAND', 150], ['BOX2', Number(process.env.BOX2 || 4)], ['BOX3', Number(process.env.BOX3 || 6)]].forEach(([c, n]) => eff.appendRow(["'" + JOUR, c, n, 'horizon', new D(), 'passage du matin', 'h-' + c]));
ALIM.forEach(a => appel('aliments.ecrire', {code: a[0], nom: a[1], categorie: a[4], msDefaut: a[2]}));
appel('rationref.enregistrer', {id: 'ration-essai-1', lot: 'VL_BREHAND', du: '2027-03-01', motif: 'essai', confirme: 'oui',
  lignes: ALIM.map((a, i) => ({ordre: i + 1, code: a[0], aliment: a[1], type_valeur: 'kg_ms_vache', valeur: a[3], max_brut_kg: a[0] === 'A906' ? 16 : '', compense_par: a[0] === 'A906' ? 'A907' : '', ou: 'melangeuse'}))});
appel('rationref.enregistrer', {id: 'ration-prepa-1', lot: 'PREPA', du: '2027-03-01', motif: 'essai', confirme: 'oui',
  lignes: [{role: 'ration_vl', valeur: 25}, {role: 'paille', code: 'A011', valeur: 3}, {role: 'zeo', code: 'A903', valeur: 1.5}]});
appel('prepa.mode', {id: 'mode-box3-1', box: 'box3', mode: 'vl', du: '2027-03-01', motif: 'essai'});
appel('prepa.box', {box: '3', vaches: Number(process.env.BOX3 || 6), jours: 2});
appel('melangeuse.chauffeur', {prenom: 'Léa'});
/* fichiers de l'appli */
let APPLI = process.env.APPLI || F.RACINE, version = '', panne = false; const actions = [];
const TYPES = {'.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
const E = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), p = k => u.searchParams.get(k); let corps = ''; q.on('data', c => { corps += c; });
  q.on('end', () => {
    let out = {};
    try {
      if (u.pathname === '/exec' && q.method === 'POST') {
        const d = JSON.parse(corps || '{}'); actions.push({a: d.action, t: Date.now(), qui: d._cle === 'KEVINTESTANCIENLIEN1' ? 'Kevin' : 'Léa', muet: panne});
        if (panne) return;
        const x = G.doPost({postData: {contents: corps}}).s; r.writeHead(200, E); return r.end(x);
      }
      if (u.pathname === '/avance') decalage += Number(p('min')) * 60000;
      else if (u.pathname === '/panne') panne = p('v') === '1';
      else if (u.pathname === '/appli') { APPLI = p('d') || F.RACINE; version = p('v') || ''; }
      else if (u.pathname === '/actions') out = {actions};
      else if (u.pathname === '/feuilles') out = {noms: Object.keys(g.feuilles)};
      else if (u.pathname === '/feuille') { const d = (g.feuilles[p('nom')] || {d: [[]]}).d; out = {lignes: d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]])))}; }
      else {
        const f = path.join(APPLI, u.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(u.pathname)));
        let c; try { c = fs.readFileSync(f); } catch (e) { r.writeHead(404); return r.end(); }
        if (u.pathname === '/config.js') c = String(c).replace(/apiUrl: "[^"]*"/, `apiUrl: "http://127.0.0.1:${srv.address().port}/exec"`).replace(/version: "[^"]*"/, m => version ? `version: "${version}"` : m);
        if (u.pathname === '/sw.js' && version) c = String(c).replace(/const VERSION = '[^']*'/, `const VERSION = '${version}'`);
        r.writeHead(200, {'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store'}); return r.end(c);
      }
    } catch (e) { out = {ok: false, erreur: String(e && e.stack || e)}; }
    r.writeHead(200, E); r.end(JSON.stringify(out));
  });
});
srv.listen(0, '127.0.0.1', () => console.log(JSON.stringify({port: srv.address().port, decalage})));
