/* Serveur de alertes_playwright.py : les fichiers de l'appli (config.js pointé sur /exec d'ici) + Api.gs, Push.gs sur le faux Google.
   coderation_ imité ; les envois ne partent pas (gardés dans /etat). Personnes INVENTÉES. Pas un test à lancer seul. */
'use strict';
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), F = require('./faux_google');
const g = F.creer({colonnes: 26}), G = g.G, partis = [], actions = [];
const signes = b => Array.from(b).map(x => x > 127 ? x - 256 : x);
G.Utilities.computeHmacSha256Signature = (v, k) => signes(crypto.createHmac('sha256', Buffer.from(k.map(x => x & 255))).update(Buffer.from(v.map(x => x & 255))).digest());
const rep = q => { partis.push(q); return {getResponseCode: () => 201}; };
G.UrlFetchApp = {fetch: (u, o) => rep(Object.assign({url: u}, o)), fetchAll: l => l.map(rep)};
['apps-script/Api.gs', 'apps-script/Push.gs'].forEach(f => g.charger([f]));
let code = 'K7M4', serveurAvant = false, panne = false;
G.coderation_ = () => ({code, decision: code});
g.props.API_CLES = JSON.stringify({LEATESTANCIENLIEN01: {prenom: 'Léa', role: 'chauffeur', actif: true}});
g.personnes([{prenom: 'Léa', role: 'chauffeur'}]);
g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'acces.semaine_test', 'non', '', 'test');
const TYPES = {'.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json'};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); let corps = ''; q.on('data', c => { corps += c; });
  q.on('end', () => {
    if (u.pathname === '/regler') { if (u.searchParams.has('code')) code = u.searchParams.get('code'); if (u.searchParams.has('avant')) serveurAvant = u.searchParams.get('avant') === '1'; if (u.searchParams.has('panne')) panne = u.searchParams.get('panne') === '1'; return r.end('{}'); }
    if (u.pathname === '/etat') return r.end(JSON.stringify({actions, partis: partis.map(p => ({url: p.url, headers: p.headers})), abonnes: g.executer('push_ids_()').length}));
    if (u.pathname === '/exec') {
      if (panne) return;   // serveur muet
      const a = JSON.parse(corps || '{}').action; actions.push(a);
      r.writeHead(200, {'Content-Type': 'application/json'});
      if (serveurAvant && /^alertes\./.test(a)) return r.end(JSON.stringify({ok: false, erreur: 'Action inconnue : ' + a}));
      return r.end(G.doPost({postData: {contents: corps}}).s);
    }
    const f = path.join(F.RACINE, u.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(u.pathname)));
    let c; try { c = fs.readFileSync(f); } catch (e) { r.writeHead(404); return r.end(); }
    if (u.pathname === '/config.js') c = String(c).replace(/apiUrl: "[^"]*"/, `apiUrl: "http://127.0.0.1:${srv.address().port}/exec"`).replace('"melangeuse+css", ', s => String(c).includes('"alertes+css"') ? s : s + '"alertes+css", ');
    r.writeHead(200, {'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store'}); r.end(c);
  });
});
srv.listen(0, '127.0.0.1', () => console.log(JSON.stringify({port: srv.address().port})));
