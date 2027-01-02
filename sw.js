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
const VERSION = '0.7.3';
try { importScripts('config.js'); } catch (e) { /* config illisible : on garde la liste de base */ }
const CONF = self.ARVORIK_CONFIG || {};
const CACHE = 'arvorik-v' + (CONF.version || VERSION);
const BASE = ['./', './index.html', './style.css', './app.js', './lecture7.js', './integres.js', './arbres.js', './calculs/ration_depart.js', './calculs/equilibre.js', './calculs/moteur.js', './config.js', './manifest.webmanifest',
  './sante6/contrat.js', './sante6/moteur.js', './sante6/horizon.js', './sante6/doses.js', './sante6/controles.js', './sante6/choix.js', './sante6/paquet.js', './sante6/hypotheses.js', './sante6/reponse.js', './sante6/demo.js',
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
/* v0.7.3 (contrat § C) : « Ration changée », appli fermée. Le signal arrive VIDE ; on redemande le code au serveur avec la clé
   que l'appli a laissée dans la base « arvorik_alertes » (modules/alertes.js), 5 s au plus. On affiche TOUJOURS une notification
   (sinon l'iPhone coupe l'abonnement). Aucune réponse du serveur n'est gardée. */
function alertesLire() {
  return new Promise(res => {
    const t = setTimeout(() => res(null), 2000), fin = v => { clearTimeout(t); res(v); };
    try {
      const o = indexedDB.open('arvorik_alertes', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('k');
      o.onerror = () => fin(null);
      o.onsuccess = () => {
        const db = o.result, r = db.transaction('k', 'readonly').objectStore('k').get('acces');
        r.onsuccess = () => { db.close(); fin(r.result || null); };
        r.onerror = () => { db.close(); fin(null); };
      };
    } catch (e) { fin(null); }
  });
}
async function alertesDemander(acces, corps) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(acces.api, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({_cle: acces.cle, cle: acces.cle}, corps)), signal: ctrl.signal});
    return await r.json();
  } finally { clearTimeout(t); }
}
async function alertesSignal() {
  let titre = 'Ration changée. Ouvre l\'appli.', tag = 'arvorik-ration', data = {};
  try {
    const acces = await alertesLire();
    if (acces && acces.cle && acces.api) {
      let endpoint = '';
      try { const s = await self.registration.pushManager.getSubscription(); if (s) endpoint = s.endpoint; } catch (e) {}
      const j = await alertesDemander(acces, {action: 'alertes.code', endpoint});
      const code = j && j.ok && /^[A-HJ-NP-Z2-9]{4}$/.test(j.code) ? j.code : '';
      if (j && j.sante && j.sante.titre) { titre = String(j.sante.titre); tag = 'arvorik-sante'; data = {lien: String(j.sante.lien || '')}; }
      else if (j && j.essai) titre = 'Essai : les alertes marchent.' + (code ? ' Code ' + code : '');
      else if (code) titre = 'Ration changée, code ' + code;
    }
  } catch (e) { /* sans réseau ou serveur muet : le texte général */ }
  await self.registration.showNotification(titre, {tag, data, renotify: true, icon: './icons/icon-192.png', badge: './icons/icon-192.png', lang: 'fr'});
}
self.addEventListener('push', e => e.waitUntil(alertesSignal()));
self.addEventListener('notificationclick', e => {
  const lien = (e.notification.data && e.notification.data.lien) || 'melangeuse';
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(async l => {
    const c = l.find(x => x.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({arvorik: lien}); try { await c.focus(); return; } catch (x) {} }
    return self.clients.openWindow('./#m/' + lien);
  }));
});
/* le navigateur change l'adresse d'envoi : on se réabonne avec la même clé et on le dit au serveur (l'appli le refait aussi à l'ouverture) */
self.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  try {
    const acces = await alertesLire(), options = e.oldSubscription && e.oldSubscription.options;
    const s = e.newSubscription || (options && await self.registration.pushManager.subscribe(options));
    if (s && acces && acces.cle && acces.api) await alertesDemander(acces, {action: 'alertes.abonner', endpoint: s.endpoint, _ecriture: true, _id: 'abo-' + Date.now()});
  } catch (x) { /* l'appli réabonnera à la prochaine ouverture */ }
})()));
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
