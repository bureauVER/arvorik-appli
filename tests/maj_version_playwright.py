"""Mise à jour d'un téléphone déjà installé : ancienne version (git) → version de ce dossier, puis retour à l'ancienne.
   python3 tests/maj_version_playwright.py [commit de l'ancienne version, défaut 7ad28fa = v0.6.1]
   Un seul site local, dont les fichiers changent comme lors d'une mise en ligne ; vrai service worker, appli en mode démo.
   Trois cas : fichiers relus à chaque fois ; gardés un moment par le navigateur (max-age, comme GitHub Pages : 10 min) et ce délai est
   passé ; mise en ligne PENDANT ce délai. Limite connue de sw.js dans ce dernier cas : il relit l'ancien config.js, donc le cache garde
   l'ancien nom ; le test vérifie que son contenu est quand même entièrement nouveau, puis que le bon nom revient au passage suivant.
   Vérifie : page déjà ouverte pas cassée, bandeau « Nouvelle version », après « Ouvrir » tous les fichiers en cache sont ceux de la
   nouvelle version (octet par octet), l'appli s'ouvre aussi sans réseau, ancien cache effacé, aucune erreur de page."""
import functools, hashlib, http.server, io, os, pathlib, re, subprocess, sys, tarfile, tempfile, threading
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent.parent
REF = sys.argv[1] if len(sys.argv) > 1 else '7ad28fa'
ok, ko = [], []
SITE = {'racine': None, 'cache': 'no-cache'}


def note(c, m):
    (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


class Site(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        self.directory = str(SITE['racine']); return super().translate_path(path)
    def send_head(self):      # jamais « 304 » sur la date du fichier : au retour arrière, le fichier publié est plus vieux
        if 'If-Modified-Since' in self.headers: del self.headers['If-Modified-Since']
        return super().send_head()
    def end_headers(self):
        self.send_header('Cache-Control', SITE['cache']); super().end_headers()
    def log_message(self, *a): pass


def version(racine): return re.search(r'version:\s*"([^"]+)"', (racine / 'config.js').read_text(encoding='utf8')).group(1)


LIRE = """async () => { const o = {}; for (const k of await caches.keys()) { o[k] = {}; const c = await caches.open(k);
  for (const r of await c.keys()) { const b = await (await c.match(r)).arrayBuffer(), h = await crypto.subtle.digest('SHA-256', b);
    o[k][new URL(r.url).pathname] = [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''); } } return o; }"""


def differents(cache, racine):
    d = []
    for chemin, h in cache.items():
        f = racine / (chemin.lstrip('/') or 'index.html')
        if not f.is_file() or hashlib.sha256(f.read_bytes()).hexdigest() != h: d.append(chemin)
    return d


def passer(p, ctx, base, de, vers, err, quoi, pendant=0):
    """le site passe de « de » à « vers », la page reste ouverte ; puis « Ouvrir »"""
    va, vb = version(de), version(vers)
    SITE['racine'] = vers
    p.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update())")
    p.wait_for_selector('#bRecharger', timeout=30000)
    note(p.evaluate("ARVORIK.socle.version") == va and p.inner_text('#v-accueil').strip() != '', f'{quoi} : la page ouverte reste en {va}, pas de page blanche')
    p.click('#bRecharger'); p.wait_for_function("window.ARVORIK && ARVORIK.socle && document.querySelector('#v-accueil:not(.hide)')", timeout=20000)
    p.wait_for_timeout(1500)
    vu = p.evaluate("ARVORIK.socle.version"); note(vu == vb, f'{quoi} : après « Ouvrir », version {vu} (attendue {vb})')
    c = p.evaluate(LIRE); cle = 'arvorik-v' + (va if pendant else vb)
    note(list(c) == [cle], f'{quoi} : un seul cache, nommé {cle} {list(c)}')
    d = differents(c.get(cle, {}), vers)
    note(len(c.get(cle, {})) >= 40 and not d, f'{quoi} : {len(c.get(cle, {}))} fichiers en cache, tous ceux de la {vb} {d[:5]}')
    if pendant:                                      # délai passé : le téléphone relit config.js et range tout sous le bon nom
        p.wait_for_timeout(pendant * 1000)
        p.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update())"); p.wait_for_timeout(5000)
        c = p.evaluate(LIRE); note(list(c) == ['arvorik-v' + vb] and not differents(c['arvorik-v' + vb], vers), f'{quoi} : ensuite, réparé tout seul {list(c)}')
    ctx.set_offline(True)
    p.goto(base + '?demo=Matteo#accueil'); p.wait_for_selector('#v-accueil:not(.hide)', timeout=20000); p.wait_for_timeout(800)
    note(p.evaluate("ARVORIK.socle.version") == vb and len(p.inner_text('#v-accueil')) > 20, f'{quoi} : sans réseau, l\'appli s\'ouvre en {vb}')
    ctx.set_offline(False)
    p.goto(base + '?demo=Matteo#accueil'); p.wait_for_selector('#v-accueil:not(.hide)')
    note(not err, f'{quoi} : aucune erreur de page {err[:3]}'); err.clear()


def main():
    tmp = tempfile.TemporaryDirectory(); vieux = pathlib.Path(tmp.name)
    tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', REF], cwd=ICI, capture_output=True, check=True).stdout)).extractall(vieux, filter='data')
    with sync_playwright() as pw:
        try: nav = pw.chromium.launch()
        except Exception: nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        for cache, attente, pendant in (('no-cache', 0, 0), ('max-age=2', 3, 0), ('max-age=40', 0, 41)):
            SITE.update(racine=vieux, cache=cache)
            srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Site); threading.Thread(target=srv.serve_forever, daemon=True).start()
            base = f'http://127.0.0.1:{srv.server_address[1]}/'
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}); p = ctx.new_page(); err = []
            p.on('pageerror', lambda e: err.append(str(e)))
            p.goto(base + '?demo=Matteo#accueil'); p.wait_for_function("navigator.serviceWorker.controller !== null", timeout=20000)
            p.goto(base + '?demo=Matteo&x=1#accueil'); p.wait_for_selector('#v-accueil:not(.hide)'); p.wait_for_timeout(1000)
            nom = cache + (' passé' if attente else ' pas encore passé' if pendant else '')
            p.wait_for_timeout(attente * 1000)
            passer(p, ctx, base, vieux, ICI, err, f'[{nom}] mise à jour', pendant)
            if pendant: ctx.close(); srv.shutdown(); continue
            p.wait_for_timeout(attente * 1000)
            passer(p, ctx, base, ICI, vieux, err, f'[{nom}] retour arrière')
            ctx.close(); srv.shutdown()
        nav.close()
    print(f'{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
