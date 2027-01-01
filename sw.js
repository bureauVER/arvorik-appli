/* Arvorik : service worker (v0.5.8, puis v0.6.0 : noyau de la santé v6). Garde l'APPLI (code, styles, icônes) dans le téléphone.
   Règles :
   - seuls les fichiers de l'appli (même origine, sans paramètre) sont mis en cache ;
   - JAMAIS de réponse de l'API (script.google.com), de la Partie Kevin, de Google Drive ou d'un autre site :
     les chiffres ne sont jamais gardés par le service worker (l'appli garde elle-même ses dernières lectures, voir app.js) ;
   - v0.5.8 (rapidité) : « téléphone d'abord » : l'appli s'ouvre tout de suite avec les fichiers de SA version, sans attendre
     le réseau. La nouvelle version est téléchargée en entier, en fond, dès que le numéro change (sw.js relu à chaque retour
     dans l'appli et toutes les 30 min) ; ensuite le bandeau « Nouvelle version installée · Ouvrir » apparaît.
     Une version n'est jamais mélangée avec une autre : chaque version a son propre cache, rempli d'un coup ;
   - le nom du cache contient le numéro de version : changer VERSION (ici ET dans config.js) à chaque mise en ligne.
   v0.6.0 (santé v6) : le noyau commun sante6/*.js fait partie des fichiers obligatoires : le diagnostic, la carte et les
   contrôles de sécurité marchent sans réseau (le paquet de données, lui, est gardé par l'appli dans IndexedDB, jamais ici). */
const VERSION = '0.7.1';
try { importScripts('config.js'); } catch (e) { /* config illisible : on garde la liste de base */ }
const CONF = self.ARVORIK_CONFIG || {};
const CACHE = 'arvorik-v' + (CONF.version || VERSION);
const BASE = ['./', './index.html', './style.css', './app.js', './lecture7.js', './integres.js', './arbres.js', './calculs/ration_depart.js', './calculs/equilibre.js', './calculs/moteur.js', './config.js', './manifest.webmanifest',
  './sante6/contrat.js', './sante6/moteur.js', './sante6/horizon.js', './sante6/doses.js', './sante6/controles.js', './sante6/paquet.js', './sante6/demo.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
const MODULES = [];
(CONF.modules || []).forEach(m => {
  const nom = String(m).split('+')[0];
  if (!/^[a-z0-9_]+$/.test(nom)) return;
  MODULES.push('./modules/' + nom + '.js');
  if (/\+css$/.test(m)) MODULES.push('./modules/' + nom + '.css');
});

/* Ce qui peut aller dans le cache : même origine, GET, pas de paramètre (?cle=, ?action=…), fichier statique. */
function cachable(req) {
  if (req.method !== 'GET') return false;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return false;               // API, Partie Kevin, Drive, CDN : jamais
  if (u.search) return false;                                         // liens avec paramètres : jamais
  if (/partie[_-]?kevin.*\.json$/i.test(u.pathname)) return false;   // garde-fou : aucune donnée Partie Kevin
  if (/\.json$/i.test(u.pathname)) return false;                      // données : jamais
  if (/\/tests\//.test(u.pathname)) return false;
  return u.pathname.endsWith('/') || /\.(html|js|css|png|svg|webmanifest|ico)$/i.test(u.pathname);
}
function reponseCachable(r) {
  if (!r || !r.ok || r.type === 'opaque') return false;
  const t = (r.headers.get('content-type') || '').toLowerCase();
  return !/json/.test(t);                                              // une réponse JSON n'est jamais gardée
}
/* fichiers de la version téléchargés sans le cache du navigateur (sinon un vieux fichier pourrait passer) */
const frais = f => fetch(new Request(f, {cache: 'reload'}));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    // fichiers de base : tous obligatoires (le manifeste est servi en « application/manifest+json » : accepté ici seulement)
    await Promise.all(BASE.map(f => frais(f).then(r => { if (!r || !r.ok || r.type === 'opaque') throw new Error('fichier manquant : ' + f); return c.put(f, r); })));
    // modules : un par un (un module absent ne bloque pas l'installation)
    await Promise.all(MODULES.map(f => frais(f).then(r => reponseCachable(r) ? c.put(f, r) : null).catch(() => null)));
  }));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('arvorik-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  if (e.data === 'version' && e.source) e.source.postMessage({version: CONF.version || VERSION, cache: CACHE});
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (!cachable(req)) {
    // ouverture de l'appli avec un paramètre (?cle=…, ?demo=1) : réseau, sinon la page gardée ; la réponse n'est PAS gardée
    if (req.mode === 'navigate' && new URL(req.url).origin === self.location.origin)
      e.respondWith(fetch(req).catch(() => caches.match('./index.html').then(r => r || Response.error())));
    return;                                                           // tout le reste : le navigateur fait la requête, rien n'est gardé
  }
  // v0.5.8 : téléphone d'abord (fichiers de cette version) ; réseau seulement si le fichier manque, et il est alors gardé
  e.respondWith(caches.open(CACHE).then(c => c.match(req).then(r => r || (req.mode === 'navigate' ? c.match('./index.html') : null)).then(r => r || fetch(req).then(n => {
    if (reponseCachable(n)) c.put(req, n.clone());
    return n;
  }))).catch(() => fetch(req)));
});
