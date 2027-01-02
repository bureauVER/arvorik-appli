"""v0.7.3, contrat § C, dans Chromium (390 px) : le service worker (signal vide → notification), les cartes, le serveur d'avant.
Le service d'envoi d'Apple/Google n'existe pas ici : pushManager est imité, le signal est livré par le débogueur de Chromium.
CHROME=/opt/pw-browsers/chromium flock /tmp/nav.lock python3 tests/alertes_playwright.py [captures]"""
import json, os, pathlib, subprocess, sys, urllib.request
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/alertes'); CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)

IMITE = """(() => {
  if (!self.PushManager) return;
  let perm = localStorage.getItem('_perm') || 'default';
  Object.defineProperty(Notification, 'permission', {get: () => perm, configurable: true});
  const faire = () => ({endpoint: 'https://fcm.googleapis.com/fcm/send/TEST', options: {}, unsubscribe: async () => { localStorage.removeItem('_abo'); return true; }});
  PushManager.prototype.subscribe = async function () { if (localStorage.getItem('_dira') === 'non') { perm = 'denied'; localStorage.setItem('_perm', perm); throw new Error('refus'); } perm = 'granted'; localStorage.setItem('_perm', perm); localStorage.setItem('_abo', '1'); return faire(); };
  PushManager.prototype.getSubscription = async function () { return localStorage.getItem('_abo') ? faire() : null; };
})();"""

proc = subprocess.Popen(['node', str(ICI / 'alertes_serveur.js')], stdout=subprocess.PIPE, text=True)
BASE = f"http://127.0.0.1:{json.loads(proc.stdout.readline())['port']}"
def lire(ch): return json.loads(urllib.request.urlopen(BASE + ch).read())
LEA = 'LEATESTANCIENLIEN01'

with sync_playwright() as p:
    nav = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, channel=None if os.environ.get('CHROME') else 'chromium')
    def tel(ua=None, sw=True, init=IMITE):
        c = nav.new_context(viewport={'width': 390, 'height': 844}, locale='fr-FR', timezone_id='Europe/Paris', service_workers='allow' if sw else 'block', **({'user_agent': ua} if ua else {}))
        c.grant_permissions(['notifications'], origin=BASE); c.set_default_timeout(15000)
        if init: c.add_init_script(init)
        pg = c.new_page(); err = []; pg.on('pageerror', lambda e: err.append(str(e)))
        return c, pg, err
    def large(pg, quoi): note(pg.evaluate('document.documentElement.scrollWidth') <= 390, quoi + ' : pas de défilement de côté')

    c, pg, err = tel()
    pg.goto(f'{BASE}/index.html?cle={LEA}#m/melangeuse')
    pg.wait_for_selector('#alMelangeuse [data-al=allumer]')
    note(True, 'carte sur la Mélangeuse avec « Recevoir les changements de ration »')
    h = [pg.locator('#alMelangeuse .btn').nth(i).bounding_box()['height'] for i in range(pg.locator('#alMelangeuse .btn').count())]
    note(h and min(h) >= 44, f'boutons de 44 px au moins {h}')
    large(pg, 'Mélangeuse'); pg.screenshot(path=str(CAPT / 'melangeuse.png'))
    pg.click('#alMelangeuse [data-al=allumer]')
    pg.wait_for_function("document.querySelector('#alMelangeuse')?.innerText.includes('allumées')")
    note(lire('/etat')['abonnes'] == 1, 'le serveur a l\'abonnement')
    acces = """() => new Promise(r => { const o = indexedDB.open('arvorik_alertes', 1); o.onupgradeneeded = () => o.result.createObjectStore('k');
      o.onsuccess = () => { const q = o.result.transaction('k').objectStore('k').get('acces'); q.onsuccess = () => { o.result.close(); r(q.result || null); }; }; })"""
    a = pg.evaluate(acces)
    note(a and a['cle'] == LEA and a['api'].endswith('/exec'), 'clé et adresse gardées pour le service worker')
    pg.reload(); pg.wait_for_selector('section[data-module=melangeuse]'); pg.wait_for_timeout(2500)
    note(pg.locator('#alMelangeuse').count() == 0, 'la carte de la Mélangeuse ne revient pas')
    pg.goto(f'{BASE}/index.html#appli'); pg.wait_for_selector('#alCetteAppli [data-al=essai]')
    large(pg, 'Cette appli'); pg.screenshot(path=str(CAPT / 'cette_appli.png'))
    pg.click('#alCetteAppli [data-al=essai]'); pg.wait_for_function("document.querySelector('#alCetteAppli').innerText.includes('Essai parti')")
    note(len(lire('/etat')['partis']) == 1, 'essai : le serveur a envoyé un signal')

    # ---------- service worker : le signal ----------
    pg.wait_for_function('navigator.serviceWorker.controller !== null')
    cdp = c.new_cdp_session(pg); regs = []
    cdp.on('ServiceWorker.workerRegistrationUpdated', lambda e: regs.extend(e['registrations']))
    cdp.send('ServiceWorker.enable'); pg.wait_for_timeout(500)
    rid = [r for r in regs if r['scopeURL'].startswith(BASE)][0]['registrationId']
    def signal(attente=8000):
        pg.evaluate("async () => { const r = await navigator.serviceWorker.ready; (await r.getNotifications()).forEach(n => n.close()); }")
        cdp.send('ServiceWorker.deliverPushMessage', {'origin': BASE, 'registrationId': rid, 'data': ''})
        for _ in range(attente // 200):
            t = pg.evaluate("async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => n.title)")
            if t: return t
            pg.wait_for_timeout(200)
        return []
    # le service worker garde le vrai pushManager : ici aussi on imite l'abonnement
    c.service_workers[0].evaluate("PushManager.prototype.getSubscription = async () => ({endpoint: 'https://fcm.googleapis.com/fcm/send/TEST'})")
    t = signal(); note(t == ['Essai : les alertes marchent. Code K7M4'], f'après un essai : {t}')
    t = signal(); note(t == ['Ration changée, code K7M4'], f'signal : {t}')
    lire('/regler?code=P2R9'); t = signal(); note(t == ['Ration changée, code P2R9'], f'code redemandé au serveur à chaque signal : {t}')
    lire('/regler?panne=1'); t = signal(12000); note(t == ["Ration changée. Ouvre l'appli."], f'serveur muet (5 s) : {t}')
    lire('/regler?panne=0&avant=1'); t = signal(); note(t == ["Ration changée. Ouvre l'appli."], f'serveur d\'avant : {t}')
    lire('/regler?avant=0')
    noms = pg.evaluate("async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url); return out; }")
    note(noms and not any('/exec' in u for u in noms) and any(u.endswith('modules/alertes.js') for u in noms), 'cache : le module est gardé, aucune réponse du serveur')

    # ---------- couper, puis déconnexion ----------
    pg.click('#alCetteAppli [data-al=couper]'); pg.wait_for_function("document.querySelector('#alCetteAppli').innerText.includes('coupées')")
    pg.wait_for_timeout(500)
    note(lire('/etat')['abonnes'] == 0 and pg.evaluate(acces) is None, 'couper : serveur et clé gardée effacés')
    t = signal(); note(t == ["Ration changée. Ouvre l'appli."], f'sans clé gardée : {t}')
    pg.click('#alCetteAppli [data-al=allumer]'); pg.wait_for_function("document.querySelector('#alCetteAppli').innerText.includes('allumées')")
    pg.once('dialog', lambda d: d.accept()); pg.click('#bDeconnecter'); pg.wait_for_timeout(1000)
    note(pg.evaluate(acces) is None and pg.evaluate("localStorage.getItem('_abo')") is None, 'déconnexion : plus de clé gardée, plus d\'abonnement')
    note(not err, f'aucune erreur de page {err}')
    c.close()

    # ---------- refus ----------
    c, pg, err = tel(sw=True)
    pg.goto(f'{BASE}/index.html?cle={LEA}#m/alertes'); pg.wait_for_selector('[data-al=allumer]')
    pg.evaluate("localStorage.setItem('_dira', 'non')"); pg.click('[data-al=allumer]')
    pg.wait_for_function("document.querySelector('.mod-alertes .al-carte').innerText.includes('refusées')")
    note(pg.locator('[data-al=allumer]').count() == 0 and not err, 'refusé : dit simplement, on ne redemande pas')
    pg.goto(f'{BASE}/index.html?x=2#m/melangeuse'); pg.wait_for_selector('section[data-module=melangeuse]'); pg.wait_for_timeout(2000)
    note(pg.locator('#alMelangeuse').count() == 0, 'refusé : pas de carte sur la Mélangeuse')
    c.close()

    # ---------- serveur d'avant ----------
    lire('/regler?avant=1')
    c, pg, err = tel()
    pg.goto(f'{BASE}/index.html?cle={LEA}#m/melangeuse'); pg.wait_for_selector('section[data-module=melangeuse]'); pg.wait_for_timeout(4000)
    note(pg.locator('#alMelangeuse').count() == 0, 'serveur d\'avant : pas de carte sur la Mélangeuse')
    note(lire('/etat')['actions'].count('alertes.cle') <= 4, 'serveur d\'avant : pas de demandes en boucle')
    pg.goto(f'{BASE}/index.html#appli'); pg.wait_for_function("document.querySelector('#alCetteAppli')?.innerText.includes('mise à jour du serveur')")
    note(not err, f'serveur d\'avant : dit, sans erreur {err}')
    c.close(); lire('/regler?avant=0')

    # ---------- iPhone pas installé ; carte refermable ----------
    c, pg, err = tel(ua='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', init=None)
    pg.goto(f'{BASE}/index.html?cle={LEA}#m/melangeuse'); pg.wait_for_selector('#alMelangeuse [data-al=fermer]')
    note('Sur l\'écran d\'accueil' in pg.inner_text('#alMelangeuse') and pg.locator('#alMelangeuse [data-al=allumer]').count() == 0, 'iPhone pas installé : comment faire')
    large(pg, 'iPhone'); pg.screenshot(path=str(CAPT / 'iphone.png'))
    pg.click('#alMelangeuse [data-al=fermer]'); pg.reload(); pg.wait_for_selector('section[data-module=melangeuse]'); pg.wait_for_timeout(2000)
    note(pg.locator('#alMelangeuse').count() == 0 and not err, 'carte refermée : ne revient pas')
    c.close()
    nav.close()
proc.kill()
print(f'\n{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)
