"""v0.5.8 (rapidité) – test navigateur contre le VRAI apps-script/Api.gs + Journee.gs + Consignes.gs (faux serveur Node),
avec un serveur volontairement lent (1,5 s par appel, comme Apps Script).
Vérifie :
  1. premier affichage : les chiffres viennent du serveur ;
  2. retour sur l'accueil : affiché TOUT DE SUITE avec les chiffres gardés (bien moins que 1,5 s), puis mis à jour tout seul ;
  3. une consigne ajoutée côté base apparaît toute seule, sans toucher l'écran ;
  4. réouverture de l'appli : affichée sans attendre le serveur (profil et chiffres déjà connus) ;
  5. plus aucun appel « socle.vu » ; les écrans ouverts partent avec un autre appel (_vus) ;
  6. « Cette appli » montre le chrono ;
  7. service worker « téléphone d'abord » : l'appli s'ouvre sans réseau, avec les fichiers de sa version.
Usage : python3 tests/rapidite_playwright.py"""
import json, os, subprocess, sys, time, urllib.parse, urllib.request, pathlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

ok, ko = [], []
def note(c, m):
    (ok if c else ko).append(m); print(('OK   ' if c else 'ECHEC ') + m)

CAPT = pathlib.Path('/tmp/arvorik_captures_rapidite'); CAPT.mkdir(exist_ok=True)
DELAI = 1500


def main():
    srv = serveur(); base = 'http://127.0.0.1:%d/' % srv.server_address[1]
    env = dict(os.environ, ARVORIK_DELAI_MS=str(DELAI), ARVORIK_GS_EN_PLUS='Journee.gs,Consignes.gs')
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True, env=env)
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    lire = lambda chemin: json.loads(urllib.request.urlopen(api + urllib.parse.quote(chemin, safe='/?=&')).read().decode())
    config = ('self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.5.12", modules: ["journee+css", "consignes+css"], tesseract: "", kevinApiUrl: ""};' % api)
    appels = []
    with sync_playwright() as p:
        try: nav = p.chromium.launch()
        except Exception: nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config))
        page = ctx.new_page()
        err = []
        page.on('console', lambda m: err.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: err.append(str(e)))
        page.on('request', lambda r: appels.append(json.loads(r.post_data or '{}')) if r.method == 'POST' and r.url.startswith(api) else None)
        try:
            # connexion de Tom par code mail
            page.goto(base + 'index.html#accueil'); page.wait_for_selector('#v-cle:not(.hide)')
            page.fill('#cxMail', 'tom@ferme-test.invalid'); page.click('#cxDemander'); page.wait_for_selector('#cxEtape2:not(.hide)', timeout=20000)
            page.fill('#cxCode', lire('/code?mail=tom@ferme-test.invalid')['code'])
            page.wait_for_selector('#v-accueil:not(.hide) .mod-journee .card, #v-accueil:not(.hide) .mod-journee h3', timeout=30000)
            page.wait_for_timeout(DELAI * 3)
            note('Bonjour Tom' in page.inner_text('#v-accueil'), '1. accueil de Tom affiché (chiffres du serveur)')

            # 2. aller sur Messages puis revenir : l'accueil revient tout de suite
            # (une réponse de moins de 20 s n'est pas redemandée : on attend un peu plus)
            page.evaluate("location.hash = 'messages'"); page.wait_for_timeout(21000)
            n0 = len(appels)
            t0 = time.time()
            page.evaluate("location.hash = 'accueil'")
            page.wait_for_function("document.querySelector('#v-accueil:not(.hide) .mod-journee') && document.querySelector('#v-accueil .mod-journee').innerText.length > 20", timeout=10000)
            dt = time.time() - t0
            note(dt < DELAI / 1000 * 0.5, f'2. retour sur l\'accueil affiché en {dt:.2f} s avec les chiffres gardés (serveur : {DELAI / 1000:.1f} s)')
            page.wait_for_timeout(DELAI + 1500)
            note(any(a.get('action') == 'journee.jour' for a in appels[n0:]), '2. … et les chiffres frais sont redemandés derrière')

            # 3. une consigne pour Tom ajoutée côté base → elle apparaît toute seule au retour
            lire('/executer?code=' + 'JSON.stringify(mod_consignes_creer_({prenom:"Kevin",role:"kevin"},{a:"Tom",texte:"Nettoyer la case 12",_ecriture:true}))')
            page.evaluate("location.hash = 'messages'"); page.wait_for_timeout(21000)
            page.evaluate("location.hash = 'accueil'"); page.wait_for_timeout(250)
            avant = page.inner_text('#v-accueil')
            page.wait_for_function("document.querySelector('#v-accueil').innerText.includes('Nettoyer la case 12')", timeout=DELAI * 4)
            note('Nettoyer la case 12' not in avant, '3. juste au retour : l\'accueil affiche d\'abord les chiffres gardés')
            note('Nettoyer la case 12' in page.inner_text('#v-accueil'), '3. puis la nouvelle consigne apparaît toute seule, sans toucher l\'écran')
            page.screenshot(path=str(CAPT / '01_accueil_mis_a_jour.png'))

            # 5. écrans ouverts : plus d'appel « socle.vu »
            page.wait_for_timeout(500)
            note(not any(a.get('action') == 'socle.vu' for a in appels), '5. plus aucun appel « socle.vu »')
            note(any(a.get('_vus') for a in appels), '5. les écrans ouverts partent avec un autre appel (_vus)')

            # 4. réouverture de l'appli : tout de suite, sans attendre le serveur
            t0 = time.time()
            page.goto(base + 'index.html?rouvert=1#accueil')
            page.wait_for_function("document.querySelector('#v-accueil:not(.hide) .mod-journee') && document.querySelector('#v-accueil .mod-journee').innerText.includes('Nettoyer la case 12')", timeout=10000)
            dt = time.time() - t0
            note(dt < DELAI / 1000 * 0.9, f'4. réouverture : accueil complet en {dt:.2f} s (avant : profil + chiffres = au moins {2 * DELAI / 1000:.1f} s)')
            page.wait_for_timeout(DELAI * 2)

            # 6. chrono
            page.evaluate("location.hash = 'appli'"); page.wait_for_selector('#infoChrono')
            t = page.inner_text('#infoChrono')
            note('Rapidité' in t and 'Ouverture de l\'appli' in t and 'Réponse du serveur' in t, '6. « Cette appli » : chrono (ouverture, réponse du serveur)')
            page.screenshot(path=str(CAPT / '02_cette_appli_chrono.png'))
            note(not err, '7. aucune erreur console' + ('' if not err else ' : ' + ' | '.join(err[:4])))
            # déconnexion : plus aucun chiffre gardé
            page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).length")
            note(page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).length") > 0, '8. chiffres gardés sur le téléphone (salarié : lectures de l\'accueil)')
            note(page.evaluate("Object.keys(localStorage).filter(k => /^arvorik_c1_(kevin|ration|stocks)\\./.test(k)).length") == 0, '8. aucun chiffre de la Partie Kevin, de la ration ou des stocks sur le téléphone d\'un salarié')
            page.once('dialog', lambda d: d.accept())
            page.click('#bDeconnecter'); page.wait_for_selector('#v-cle:not(.hide)')
            note(page.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).length") == 0, '8. déconnexion : plus aucun chiffre gardé sur le téléphone')
        finally:
            ctx.close()

        # 7. service worker « téléphone d'abord » (même site, sans réseau)
        ctx2 = nav.new_context(viewport={'width': 390, 'height': 844})
        p2 = ctx2.new_page()
        p2.goto(base + 'index.html?demo=Matteo#accueil'); p2.wait_for_selector('#v-accueil:not(.hide)', timeout=20000)
        p2.wait_for_function("navigator.serviceWorker.controller !== null", timeout=15000)
        n = p2.evaluate("caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.keys().then(l => [k, l.length])))))")
        # v0.6.0 : la version attendue est celle de config.js (même numéro que sw.js), plus un numéro écrit ici
        import re as _re
        vconf = _re.search(r'version:\s*"([^"]+)"', (pathlib.Path(__file__).resolve().parent.parent / 'config.js').read_text(encoding='utf-8')).group(1)
        note(any(k == 'arvorik-v' + vconf and l >= 10 for k, l in n), f'7. service worker : cache de la version {vconf} rempli ({n})')
        ctx2.set_offline(True)
        p2.goto(base + '#accueil'); p2.wait_for_selector('#barre:not(.hide), #v-cle:not(.hide), #v-accueil:not(.hide)', timeout=15000)
        note(p2.evaluate("!!document.querySelector('#bMarque')"), '7. sans réseau : l\'appli s\'ouvre quand même (fichiers gardés dans le téléphone)')
        ctx2.close()
        nav.close()
    proc.kill(); srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
