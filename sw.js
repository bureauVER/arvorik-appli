/* Arvorik v0.5 : service worker. Garde l'APPLI (code, styles, icônes) disponible sans réseau.
   Règles :
   - seuls les fichiers de l'appli (même origine, sans paramètre) sont mis en cache ;
   - JAMAIS de réponse de l'API (script.google.com), de la Partie Kevin, de Google Drive ou d'un autre site :
     les données ne sont jamais gardées par le service worker (ni prix, ni chiffres de la Partie Kevin) ;
   - le nom du cache contient le numéro de version : changer VERSION (ici ET dans config.js) à chaque mise en ligne. */
const VERSION = '0.5.6c';
try { importScripts('config.js'); } catch (e) { /* config illisible : on garde la liste de base */ }
const CONF = self.ARVORIK_CONFIG || {};
const CACHE = 'arvorik-v' + (CONF.version || VERSION);
const BASE = ['./', './index.html', './style.css', './app.js', './integres.js', './arbres.js', './config.js', './manifest.webmanifest',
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

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(BASE);
    // modules : un par un (un module absent ne bloque pas l'installation)
    await Promise.all(MODULES.map(f => fetch(f, {cache: 'no-cache'}).then(r => reponseCachable(r) ? c.put(f, r) : null).catch(() => null)));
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
  // réseau d'abord (appli toujours fraîche), cache si pas de réseau
  e.respondWith(fetch(req).then(r => {
    if (reponseCachable(r)) { const copie = r.clone(); caches.open(CACHE).then(c => c.put(req, copie)); }
    return r;
  }).catch(() => caches.match(req, {ignoreSearch: false}).then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
