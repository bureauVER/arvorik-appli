"""Test navigateur (Chromium sans écran) de tests/kevin.html en mode démo.
Lancer depuis la racine du dépôt :  python3 tests/kevin_playwright.py
Vérifie : pas d'erreur console, mention EXEMPLE, courbe, tableau des lots, journal,
rien d'écrit dans localStorage / IndexedDB / Cache Storage, chiffres effacés en arrière-plan."""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright

class Silencieux(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

RACINE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Silencieux, directory=RACINE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}/tests/kevin.html'
CAPTURES = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('CAPTURES', '/tmp')
echecs = []

def verifie(cond, msg):
    print(('ok   ' if cond else 'ÉCHEC ') + msg)
    if not cond: echecs.append(msg)

with sync_playwright() as p:
    nav = p.chromium.launch(executable_path='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
    for role in ('kevin', 'nutritionniste'):
        for theme in ('light', 'dark'):
            page = nav.new_page(viewport={'width': 390, 'height': 844}, color_scheme=theme, device_scale_factor=2)
            erreurs = []
            page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: erreurs.append(str(e)))
            page.goto(f'{BASE}?role={role}')
            page.wait_for_selector('.kevin-exemple', timeout=5000)
            texte = page.inner_text('#ecran')
            verifie('EXEMPLE' in texte, f'{role}/{theme} : mention EXEMPLE')
            if role == 'kevin':
                verifie(page.locator('.kevin-courbe svg path.kevin-trait').count() == 2, 'kevin : courbe à 2 séries')
                verifie('Coût par lot' in texte and 'Propositions des nutritionnistes' in texte and 'Alertes' in texte, 'kevin : lots, propositions, alertes')
                verifie('Journal des consultations' in texte, 'kevin : journal')
                verifie(page.locator('a.kevin-lien').count() == 0 and 'PK_TABLEAU_URL' in texte, 'kevin : pas de lien personnel dans le code (K4 : lien lu dans une propriété)')
                verifie('30 derniers jours' in texte, 'kevin : alertes des 30 derniers jours (K3)')
                verifie(page.locator('[data-kevin-site="Ferme"][aria-pressed="true"]').count() == 1, 'kevin : MCA de toute la ferme par défaut (K2)')
                verifie('Rations' in texte, 'kevin : rations')
                page.locator('.kevin-courbe svg').scroll_into_view_if_needed()
                box = page.locator('.kevin-courbe svg').bounding_box()
                page.mouse.move(box['x'] + box['width'] * 0.5, box['y'] + box['height'] / 2)
                page.mouse.move(box['x'] + box['width'] * 0.6, box['y'] + box['height'] / 2, steps=3)
                verifie(page.locator('.kevin-bulle:not(.hide)').count() == 1, 'kevin : bulle au survol de la courbe')
                page.click('[data-kevin-site="Bréhand"]')
                verifie(page.locator('[data-kevin-site="Bréhand"][aria-pressed="true"]').count() == 1, 'kevin : choix du site')
            else:
                verifie('Kevin t\'a ouvert' in texte and 'Ton journal' in texte, 'nutritionniste : droits et journal')
                verifie('Lait livré' in texte and 'MCA réelle' not in texte, 'nutritionniste : lait sans MCA (case MCA non cochée)')
                verifie('Alertes' not in texte and 'Journal des consultations' not in texte, 'nutritionniste : pas d\'alertes ni journal de Kevin')
                verifie('Rations' in texte and 'Analyses' in texte, 'nutritionniste : rations + analyses + lait (K1)')
                bas = texte.lower()
                verifie(not any(m in bas for m in ('mca', 'prix', 'coût', 'cout', '€', 'marge')), 'nutritionniste : aucun prix, coût ni MCA à l\'écran (K1)')
            stock = page.evaluate('''async () => ({
                ls: Object.keys(localStorage), ss: Object.keys(sessionStorage),
                idb: (indexedDB.databases ? (await indexedDB.databases()).length : 0),
                caches: (await caches.keys()).length })''')
            verifie(stock == {'ls': [], 'ss': [], 'idb': 0, 'caches': 0}, f'{role}/{theme} : rien de stocké {stock}')
            page.screenshot(path=f'{CAPTURES}/kevin_{role}_{theme}.png', full_page=True)
            # arrière-plan : les chiffres disparaissent de l'écran
            page.evaluate('''() => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'});
                                     document.dispatchEvent(new Event('visibilitychange')); }''')
            verifie('Chiffres effacés' in page.inner_text('#ecran'), f'{role}/{theme} : chiffres effacés en arrière-plan')
            verifie(not erreurs, f'{role}/{theme} : aucune erreur console {erreurs}')
            page.close()
    # v0.5 : pilotage de Kevin : MCA prix payé / prix de base côte à côte, sites Bréhand / Plessala, stocks et commandes (base ferme, sans prix)
    page = nav.new_page(viewport={'width': 1280, 'height': 900})
    erreurs = []
    page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: erreurs.append(str(e)))
    page.goto(f'{BASE}?role=kevin&stocks=1')
    page.wait_for_selector('.kevin-cote')
    cote = page.inner_text('.kevin-cote')
    verifie('MCA prix payé' in cote and 'MCA prix de base constant' in cote, 'pilotage : MCA prix payé et prix de base constant côte à côte')
    verifie('Coût alimentaire' in page.inner_text('.kevin-tuiles'), 'pilotage : coût alimentaire €/1 000 L')
    for site in ('Ferme', 'Bréhand', 'Plessala'):
        verifie(page.locator(f'[data-kevin-site="{site}"]').count() == 1, f'pilotage : site {site} proposé')
    page.click('[data-kevin-site="Plessala"]')
    page.wait_for_timeout(200)
    verifie('Plessala' in page.inner_text('.kevin h3 >> nth=0') or 'plessala' in page.inner_text('#ecran').lower(), 'pilotage : MCA de Plessala (calcul séparé)')
    verifie('VL Plessala' in page.inner_text('#ecran') and 'Génisses Plémy' not in page.inner_text('#ecran'), 'pilotage : coût par lot de Plessala seulement')
    page.wait_for_selector('[data-kevin-stocks] .alert')
    st = page.inner_text('[data-kevin-stocks]')
    verifie('Commander' in st or 'commander' in st, 'pilotage : commandes à passer (stocks de la base)')
    verifie('€' not in st, 'pilotage : stocks sans prix')
    page.screenshot(path=f'{CAPTURES}/kevin_pilotage_pc.png', full_page=True)
    verifie(not erreurs, f'pilotage : aucune erreur console {erreurs}')
    nav.close()
srv.shutdown()

print('\n' + ('TOUT EST BON' if not echecs else f'{len(echecs)} échec(s)'))
sys.exit(1 if echecs else 0)
