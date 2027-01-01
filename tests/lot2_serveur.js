/* Serveur du test de bout en bout du lot 2 (lot2_bout_en_bout_playwright.py) : les VRAIS .gs, sur les faux services Google, avec un FAUX Claude
   et une horloge décalée. Personnes et ration INVENTÉES. Pas un test à lancer seul.
   Usage : node tests/lot2_serveur.js [commit]   commit : le serveur de cette version-là (lu dans git), sans les fichiers qu'elle n'avait pas.
   LOT2_DEBUT=2026-12-22T08:10:00 : l'heure du serveur au démarrage. LOT2_RATION=<JSON, chemin hors dépôt> : autre ration [[code, nom, MS %, kg MS]].
   LOT2_JOURNEE=1 : avec Journee.gs (« Ma journée »).
   POST /exec : l'API ; /avance?min=N : l'horloge avance ; /claude?lus=[…] : ce que le faux Claude lira, dans l'ordre ; /feuille?nom=X : une feuille ;
   /etat : photos et consignes reçues par le faux Claude ; /ration?ms={"A606": 33} : autres matières sèches. */
'use strict';
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), vm = require('vm'), cp = require('child_process'), F = require('./faux_google');
const COMMIT = process.argv[2] || '', FICH = ['Api.gs', 'Assistant.gs', 'Refus.gs', 'Melangeuse.gs', 'Commande.gs', 'Lecteur.gs', 'Moteur.gs', 'Aliments.gs', 'RationRef.gs', 'Effectifs.gs', 'Prepa.gs', ...(process.env.LOT2_JOURNEE ? ['Journee.gs'] : [])];
const g = F.creer({colonnes: 26}), G = g.G; let decalage = new Date(process.env.LOT2_DEBUT || '2026-12-22T08:10:00').getTime() - Date.now();
const V = vm.runInContext('Date', G), D = function (...a) { return a.length ? new V(...a) : new V(Date.now() + decalage); };
D.prototype = V.prototype; D.now = () => Date.now() + decalage; D.parse = V.parse; D.UTC = V.UTC; G.Date = D;
FICH.forEach(f => {
  if (!COMMIT) return g.charger(['apps-script/' + f]);
  let s = ''; try { s = cp.execFileSync('git', ['show', COMMIT + ':apps-script/' + f], {cwd: F.RACINE, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore']}); } catch (e) { return; }
  vm.runInContext(s, G, {filename: f});
});
g.props.API_CLES = JSON.stringify({KEVINTESTANCIENLIEN1: {prenom: 'Kevin', role: 'kevin', actif: true}, LEATESTANCIENLIEN01: {prenom: 'Léa', role: 'chauffeur', actif: true}, TOMTESTANCIENLIEN01: {prenom: 'Tom', role: 'chauffeur', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Tom', role: 'chauffeur'}]);
const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
regler('acces.semaine_test', 'non'); regler('melangeuse.temps_melange_min', '0');
/* faux Claude : rend les nombres de « lus », un par photo ; plus rien à rendre : « doute » */
let lus = []; const recus = [], consignes = [];
g.props.ANTHROPIC_API_KEY = 'FAUSSE';
G.UrlFetchApp = {fetch: (url, o) => {
  const c = JSON.parse(o.payload).messages[0].content; recus.push(c[0].source.data); consignes.push(c[1].text); const n = lus.length ? lus.shift() : null;
  const x = {ecran: true, chiffres: n === null ? [] : String(n).split(''), nombre: n === null ? '' : String(n), complet: true, moins: false, point: false, doute: n === null};
  return {getResponseCode: () => 200, getContentText: () => JSON.stringify({stop_reason: 'end_turn', usage: {input_tokens: 3000, output_tokens: 100}, content: [{type: 'text', text: JSON.stringify(x)}]})};
}};
/* feuille mélangeuse inventée : 7 aliments */
const R = process.env.LOT2_RATION ? JSON.parse(fs.readFileSync(process.env.LOT2_RATION, 'utf8')) : [['A601', 'Foin inventé', 86, 1.5], ['A602', 'Orge inventée', 87, 1], ['A603', 'Minéral inventé', 96, 0.9], ['A604', 'Herbe inventée', 25, 4],
  ['A605', 'Soja inventé', 89, 3], ['A606', 'Maïs du haut', 34, 6], ['A607', 'Maïs du bas', 38, 5]];
const ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };
const o = require('./alim_feuille_fictive')(), ration = ms => [['Ration de base'], ['Aliment']].concat(R.map(a => { const m = (ms || {})[a[0]] || a[2]; return ligne({0: a[1], 1: m / 100, 6: a[3], 7: a[3] * 100 / m, 10: a[0]}); }), [['TOTAL']]);
o.Ration_100 = ration(); o['Réglage vache'][0][1] = Number(process.env.LOT2_VACHES) || 150; o.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', process.env.LOT2_RATION ? 0 : 8]];
const ss = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
/* v0.6.8 : le nombre de vaches du box 3 ne vient plus de la feuille : il est rempli ici, le même (8, ou 0 avec la ration de référence) */
if (g.executer('typeof prepa_pourPlan_') === 'function') g.executer(`ongletApi_(PREPA_ONGLET, PREPA_ENTETES).appendRow([new Date(), new Date(), "Kevin", "3", ${process.env.LOT2_RATION ? 0 : 8}, "", "", ""])`);
Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
const E = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json; charset=utf-8'};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), p = k => u.searchParams.get(k); let corps = ''; q.on('data', c => { corps += c; });
  q.on('end', () => {
    let out = {};
    try {
      if (u.pathname === '/avance') decalage += Number(p('min')) * 60000;
      else if (u.pathname === '/claude') lus = JSON.parse(p('lus'));
      else if (u.pathname === '/etat') out = {recus, consignes, reste: lus.length};
      else if (u.pathname === '/feuille') { const d = (g.feuilles[p('nom')] || {d: [[]]}).d; out = {lignes: d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]])))}; }
      else if (u.pathname === '/ration') { const s = ss.getSheetByName('Ration_100').d; s.length = 0; ration(JSON.parse(p('ms'))).forEach(l => s.push(l)); Object.keys(g.cache).forEach(k => delete g.cache[k]); }
      else if (u.pathname === '/exec' && q.method === 'POST') { const x = G.doPost({postData: {contents: corps}}).s; r.writeHead(200, E); return r.end(x); }
    } catch (e) { out = {ok: false, erreur: String(e && e.stack || e)}; }
    r.writeHead(200, E); r.end(q.method === 'OPTIONS' ? '' : JSON.stringify(out));
  });
});
srv.listen(0, '127.0.0.1', () => console.log(JSON.stringify({port: srv.address().port, decalage})));
