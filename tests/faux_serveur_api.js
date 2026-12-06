/* Faux serveur de l'API pour les tests navigateur (v0.4) : le VRAI apps-script/Api.gs tourne dans Node avec les services
   Google imités (tests/faux_google.js), dont un FAUX MailApp (aucun mail ne part : ils vont dans une boîte de test).
   Personnes de test inventées, adresses en « .invalid » (domaine qui n'existe pas).
   Usage : node tests/faux_serveur_api.js  → écrit {"port": N} puis sert :
     POST /exec          l'API (comme script.google.com/…/exec)
     GET  /code?mail=…   dernier code envoyé à cette adresse (boîte du faux MailApp)
     GET  /journal       lignes de l'onglet « Journal appli »
     GET  /appareils     appareils enregistrés (sans jeton) */
'use strict';
const http = require('http'), F = require('./faux_google');
const g = F.creer().charger(['apps-script/Api.gs']);
g.props.API_CLES = JSON.stringify({KEVINTESTANCIENLIEN1: {prenom: 'Kevin', role: 'kevin', actif: true}});
g.personnes([
  {prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'},
  {prenom: 'Léa', role: 'chauffeur', mail: 'lea@ferme-test.invalid'},
  {prenom: 'Tom', role: 'salarie', mail: 'tom@ferme-test.invalid'}
]);
g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');   // v0.5 : semaine de test coupée pour ce parcours (testée dans journee_gs_test.js)
const entetes = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json; charset=utf-8'};
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, entetes); return res.end(); }
  if (req.method === 'POST' && u.pathname === '/exec') {
    let corps = '';
    req.on('data', c => { corps += c; });
    req.on('end', () => { let out; try { out = g.G.doPost({postData: {contents: corps}}).s; } catch (e) { out = JSON.stringify({ok: false, erreur: String(e)}); } res.writeHead(200, entetes); res.end(out); });
    return;
  }
  let out = null;
  if (u.pathname === '/code') out = {code: g.dernierCode(String(u.searchParams.get('mail') || '')), mails: g.boite.length};
  if (u.pathname === '/journal') out = {lignes: g.journal().map(l => l.map(v => Object.prototype.toString.call(v) === '[object Date]' ? v.toISOString() : v))};
  if (u.pathname === '/appareils') out = {appareils: g.executer('appareilsListeApi_()')};
  res.writeHead(out ? 200 : 404, entetes); res.end(JSON.stringify(out || {erreur: 'inconnu'}));
});
srv.listen(0, '127.0.0.1', () => { console.log(JSON.stringify({port: srv.address().port})); });
