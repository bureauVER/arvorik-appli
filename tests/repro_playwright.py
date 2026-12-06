"""Test navigateur (Chromium headless) des modules Repro et Veaux en mode démo.
Usage : python3 tests/repro_playwright.py [dossier des captures]   (lance un petit serveur local sur le dépôt)
Vérifie : aucune erreur console, les 4 onglets Repro s'affichent, le graphe a 36 barres,
le formulaire de naissance refuse une saisie incomplète puis accepte une saisie complète."""
import http.server, threading, functools, os, sys, pathlib
from playwright.sync_api import sync_playwright

class Silencieux(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Silencieux, directory=RACINE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_address[1]}/tests/repro.html'
erreurs, ok = [], True
CAP = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp'); CAP.mkdir(parents=True, exist_ok=True)
cap = lambda nom: str(CAP / nom)

def verifier(cond, quoi):
    global ok
    print(('OK   ' if cond else 'ÉCHEC ') + quoi)
    ok = ok and cond

with sync_playwright() as p:
    nav = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    page = nav.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: erreurs.append(str(e)))
    page.goto(URL)
    page.wait_for_selector('.repro-graphe', timeout=15000)
    verifier(page.locator('.repro-graphe .repro-barre').count() == 36, '36 barres dans le graphe')
    verifier(page.locator('.repro-mm tbody tr').count() == 36, '36 lignes mois par mois')
    t0 = page.locator('.repro-zone').inner_text()
    verifier('Trois Villages : effectif pas encore saisi' in t0, 'RP3 : effectif des Trois Villages à saisir')
    verifier('« Ne pas inséminer »' in t0 and 'moins de 25 L/j' in t0, 'RP2 : vaches « ne pas inséminer », sortie sous 25 L/j')
    page.fill('[data-tv]', '45'); page.click('[data-action=tv]'); page.wait_for_timeout(400)
    verifier('enregistré' in page.locator('.repro-info').inner_text() and '45 vaches' in page.locator('.repro-tv').inner_text(), 'RP3 : effectif saisi à la main (45)')
    t1 = page.locator('.repro-zone').inner_text()
    verifier('Plus de vaches à la traite que de places' in t1 and 'pas vendues dans le calcul' in t1, 'RP4 : vaches en trop comptées « en trop », pas vendues')
    page.locator('.repro-npi summary').click()
    page.screenshot(path=cap('repro_01_previsionnel.png'), full_page=True)
    page.locator('.repro-graphe .repro-barre').nth(14).click()
    verifier('2028' in page.locator('.repro-choisi').inner_text(), 'touche sur une barre : détail du mois')
    page.click('[data-o=vel]'); page.wait_for_selector('.repro-mois')
    verifier(page.locator('.repro-mois').count() == 13, '13 mois de vêlages')
    page.screenshot(path=cap('repro_02_velages.png'))
    page.click('[data-o=ind]'); page.wait_for_selector('.repro-ind')
    txt = page.locator('.repro-ind').inner_text()
    verifier('IVV' in txt and 'TG21' in txt and 'IVIA1' in txt, 'indicateurs IVV, IVIA1, TG21')
    page.screenshot(path=cap('repro_03_indicateurs.png'))
    page.click('[data-o=reg]'); page.wait_for_selector('[data-reg=reforme_pct]')
    verifier(page.input_value('[data-reg=nouvelle_stabu_mois]') == '2028-04', 'RP1 : stabulation 400 places en avril 2028 (réglable)')
    verifier(page.input_value('[data-reg=npi_lait_seuil]') == '25', 'RP2 : seuil 25 L/j réglable')
    page.fill('[data-reg=reforme_pct]', '40'); page.click('[data-action=essayer]')
    verifier('Essai' in page.locator('.repro-info').inner_text(), 'essai de réglage')
    page.screenshot(path=cap('repro_04_reglages.png'))
    # Veaux
    page.click('[data-m=veaux]'); page.click('[data-onglet=naissances]'); page.wait_for_selector('.veaux-gros')   # v0.5 : onglet Naissances
    page.click('[data-v=naissance]'); page.wait_for_selector('#vxOk')
    page.click('#vxOk')
    verifier('Il manque' in page.locator('#vxMsg').inner_text(), 'naissance incomplète refusée')
    page.fill('#vxMere', '3842'); page.click('[data-g=sexe] [data-c=Femelle]'); page.click('[data-g=boucle] [data-c=oui]')
    page.fill('#vxBoucle', '3933'); page.fill('#vxPoids', '42'); page.fill('#vxBrix', '19'); page.fill('#vxLitres', '4')
    for ph in ['boucle', 'pesee', 'brix']:
        page.click(f'[data-ph={ph}] [data-r="Appareil en panne"]')
    verifier('faible' in page.locator('#vxBrixAvis').inner_text(), 'Brix 19 % : colostrum faible')
    page.screenshot(path='/tmp/veaux_naissance.png', full_page=True)   # écran Veaux : pas modifié en v0.4
    page.click('#vxOk'); page.wait_for_selector('#vxMsg .alert.o')
    page.wait_for_selector('.veaux-gros', timeout=5000)
    verifier('3933' in page.locator('.veaux-zone').inner_text(), 'naissance visible dans la liste')
    page.screenshot(path='/tmp/veaux_accueil.png', full_page=True)
    page.click('[data-v=buvee][data-m=soir]'); page.click('[data-g=tous] [data-c=oui]'); page.click('#vxOkB')
    page.wait_for_selector('#vxMsgB .alert.o')
    verifier(True, 'buvée du soir enregistrée')
    # rôle salarié : pas de repro
    page.goto(URL + '?role=salarie'); page.wait_for_timeout(300)
    verifier('non visible' in page.locator('#module').inner_text(), 'repro caché aux salariés')
    nav.close()
verifier(not erreurs, 'aucune erreur console' + ('' if not erreurs else ' : ' + ' | '.join(erreurs[:5])))
srv.shutdown()
sys.exit(0 if ok else 1)
