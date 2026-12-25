/* Faux serveur de l'API pour les tests navigateur (v0.4) : le VRAI apps-script/Api.gs tourne dans Node avec les services
   Google imités (tests/faux_google.js), dont un FAUX MailApp (aucun mail ne part : ils vont dans une boîte de test).
   Personnes de test inventées, adresses en « .invalid » (domaine qui n'existe pas).
   Usage : node tests/faux_serveur_api.js  → écrit {"port": N} puis sert :
     POST /exec          l'API (comme script.google.com/…/exec)
     GET  /code?mail=…   dernier code envoyé à cette adresse (boîte du faux MailApp)
     GET  /journal       lignes de l'onglet « Journal appli »
     GET  /appareils     appareils enregistrés (sans jeton)
   v0.5 : « node tests/faux_serveur_api.js v04 » = la base encore en v0.4 (Api.gs de la v0.4, lu dans l'historique git,
   SANS Journee.gs, Consignes.gs, Equipe.gs) + planning imité (mel_chauffeurInfo_) : pour tester le repli de l'appli v0.5
   quand elle est en ligne avant la mise à jour des fichiers .gs (tests/repli_v04_playwright.py).
   v0.6.5 : « node tests/faux_serveur_api.js v064 » = la base encore en v0.6.4 (Api.gs lu dans l'historique git), sans l'entrée par le code
   de Kevin (tests/entree_code_playwright.py).
   v0.6.5 : ARVORIK_MELANGEUSE=1 charge aussi Refus.gs et Melangeuse.gs (même version que Api.gs) et une feuille mélangeuse inventée
   (tests/entree_prete_playwright.py). */
'use strict';
const http = require('http'), F = require('./faux_google');
const V04 = process.argv[2] === 'v04', V064 = process.argv[2] === 'v064';
const git064 = f => require('child_process').execFileSync('git', ['show', 'e61ded6:apps-script/' + f], {cwd: F.RACINE, encoding: 'utf8', maxBuffer: 1 << 26});
const g = F.creer();
if (V04) {
  /* Api.gs tel qu'il est en ligne en v0.4 (dernier commit v0.4 de la branche) ; repli : l'Api.gs actuel, version forcée à 0.4.0 */
  let code = '';
  try { code = require('child_process').execSync('git show 6930465:apps-script/Api.gs', {cwd: F.RACINE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}); } catch (e) { code = ''; }
  if (code) g.executer(code); else { g.charger(['apps-script/Api.gs']); g.executer('API_VERSION = "0.4.0"; accesSemaineTestApi_ = function () { return true; };'); }
  g.executer(`function mel_chauffeurInfo_() { return { prenom: "Léa", source: "planning", roles: { refus: ["Kevin"], melangeuse: ["Léa"], vaches: ["Tom"] }, rolesSource: "planning (test v0.4)" }; }`);
} else if (V064) g.executer(git064('Api.gs'));
else g.charger(['apps-script/Api.gs']);
/* v0.5.8 : ARVORIK_GS_EN_PLUS="Journee.gs,Consignes.gs" charge d'autres fichiers ; ARVORIK_DELAI_MS imite la lenteur d'Apps Script */
(process.env.ARVORIK_GS_EN_PLUS || '').split(',').filter(Boolean).forEach(f => g.charger(['apps-script/' + f.trim()]));
if (process.env.ARVORIK_MELANGEUSE) {
  ['Refus.gs', 'Melangeuse.gs'].forEach(f => V064 ? g.executer(git064(f)) : g.charger(['apps-script/' + f]));
  const ss = g.G.SpreadsheetApp.create('Feuille de test'), o = require('./alim_feuille_fictive')(); g.props.MEL_SHEET_ID = ss.getId();
  Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
}
const DELAI = Number(process.env.ARVORIK_DELAI_MS) || 0;
g.props.API_CLES = JSON.stringify({KEVINTESTANCIENLIEN1: {prenom: 'Kevin', role: 'kevin', actif: true}, LEATESTANCIENLIEN01: {prenom: 'Léa', role: 'chauffeur', actif: true}, TOMTESTANCIENLIEN01: {prenom: 'Tom', role: 'salarie', actif: true}});
g.personnes([
  {prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'},
  {prenom: 'Léa', role: 'chauffeur', mail: 'lea@ferme-test.invalid'},
  {prenom: 'Tom', role: 'salarie', mail: 'tom@ferme-test.invalid'}
]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
if (V04) g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "equipe.responsables", "Tom", "", "equipe")');   // Tom joue le responsable d'équipe   // v0.5 : semaine de test coupée pour ce parcours (testée dans journee_gs_test.js)
const entetes = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json; charset=utf-8'};
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, entetes); return res.end(); }
  if (req.method === 'POST' && u.pathname === '/exec') {
    let corps = '';
    req.on('data', c => { corps += c; });
    req.on('end', () => setTimeout(() => { let out; try { out = g.G.doPost({postData: {contents: corps}}).s; } catch (e) { out = JSON.stringify({ok: false, erreur: String(e)}); } res.writeHead(200, entetes); res.end(out); }, DELAI));
    return;
  }
  let out = null;
  if (u.pathname === '/code') out = {code: g.dernierCode(String(u.searchParams.get('mail') || '')), mails: g.boite.length};
  if (u.pathname === '/journal') out = {lignes: g.journal().map(l => l.map(v => Object.prototype.toString.call(v) === '[object Date]' ? v.toISOString() : v))};
  if (u.pathname === '/appareils') out = {appareils: g.executer('appareilsListeApi_()')};
  if (u.pathname === '/executer' && process.env.ARVORIK_DELAI_MS !== undefined) out = {r: g.executer(String(u.searchParams.get('code') || ''))};   // tests de rapidité seulement
  res.writeHead(out ? 200 : 404, entetes); res.end(JSON.stringify(out || {erreur: 'inconnu'}));
});
srv.listen(0, '127.0.0.1', () => { console.log(JSON.stringify({port: srv.address().port})); });
