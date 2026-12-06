"""Test headless du socle Arvorik v0.3 (mode démo).
Lance un petit serveur local, ouvre index.html en démo avec les modules d'exemple (tests/modules/),
parcourt les 5 onglets, Plus, Messages, l'Administration (5 sous-onglets), Cette appli,
la file hors réseau, le composant photo, et vérifie qu'il n'y a AUCUNE erreur console.
Usage : python3 tests/test_socle.py   (Playwright + Chromium ou Google Chrome)"""
import http.server, os, socketserver, sys, threading, struct, zlib, base64, tempfile
from playwright.sync_api import sync_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODS = 'exemple,kevin_exemple,plus_exemple'
FAUX_TESSERACT = """window.Tesseract = {createWorker: async () => ({
  setParameters: async () => {}, recognize: async () => ({data: {text: 'T 39.8', confidence: 87}})})};"""


class Calme(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=RACINE, **k)

    def log_message(self, *a):
        pass


def serveur():
    socketserver.TCPServer.allow_reuse_address = True
    s = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Calme)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


def png_chiffres():
    """petite image PNG unie (le test vérifie le circuit photo, pas la qualité de lecture)"""
    w, h = 64, 48
    brut = b''.join(b'\x00' + b'\xff\xff\xff' * w for _ in range(h))
    def bloc(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + bloc(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + bloc(b'IDAT', zlib.compress(brut)) + bloc(b'IEND', b'')


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    erreurs, ok = [], []
    def note(c, m):
        (ok if c else erreurs).append(m)
        print(('OK   ' if c else 'ECHEC ') + m)

    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = nav.new_context(viewport={'width': 390, 'height': 844})
        # Tesseract.js (cdn.jsdelivr.net) : remplacé ici par un faux lecteur qui « lit » 39.8,
        # pour tester le circuit (chargement à la demande, extraction, confirmation) sans dépendre du réseau.
        tess = []
        def faux_tesseract(route):
            tess.append(route.request.url)
            route.fulfill(content_type='application/javascript', body=FAUX_TESSERACT)
        ctx.route('https://cdn.jsdelivr.net/**', faux_tesseract)
        page = ctx.new_page()
        console = []
        page.on('console', lambda m: console.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: console.append(f'pageerror: {e}'))

        def ouvrir(qui, h='accueil'):
            page.goto(f'{base}index.html?demo={qui}&modules={MODS}&dossier=tests/modules/#{h}')
            page.wait_for_selector('#v-accueil:not(.hide), #v-module:not(.hide)', timeout=10000)
            page.wait_for_timeout(400)

        # ---- Kevin ----
        ouvrir('Kevin')
        note('Bonjour Kevin' in page.inner_text('#bonjour'), 'accueil : Bonjour Kevin')
        tuiles = page.locator('#tuilesAccueil .tuile').all_inner_texts()
        note(any('Exemple' in t for t in tuiles), f'accueil : tuile du module d\'exemple ({len(tuiles)} tuiles)')
        note(not any('Refus du matin' in t for t in tuiles), 'accueil : plus de tuile Refus v0.2 (remplacée par le module refus)')
        note(any('Santé' in t for t in tuiles), 'accueil : tuile Vaches à voir (écran intégré v0.2 gardé)')
        note(page.is_visible('#bKevin'), 'bouton Partie Kevin visible pour Kevin')
        note(page.locator('#barre button').count() == 5, 'barre du bas : 5 boutons')
        for v, attendu in [('alim', 'Tableau du jour'), ('veaux', 'Exemple'), ('sante', 'Vaches'), ('plus', 'Plus'), ('accueil', 'Bonjour')]:
            page.click(f'#barre button[data-v={v}]')
            page.wait_for_timeout(350)
            note(attendu in page.inner_text('main'), f'onglet {v} : « {attendu} » affiché')
        # sous-onglets Alimentation
        page.click('#barre button[data-v=alim]'); page.wait_for_timeout(300)
        sous = page.locator('#sousNav button').all_inner_texts()
        note(not ({'Pesée', '6 h', 'Valider'} & set(sous)) and 'Tableau du jour' in page.inner_text('main'), f'Alimentation : écrans v0.2 Refus/Pesée/6 h/Valider retirés, Tableau gardé ({sous})')
        # Plus, Partie Kevin, Administration
        page.click('#barre button[data-v=plus]'); page.wait_for_timeout(300)
        note(page.is_visible('#plusKevin') and 'Partie Kevin (exemple)' in page.inner_text('#plusKevin'), 'Plus : groupe Partie Kevin visible pour Kevin')
        page.click('#bKevin'); page.wait_for_timeout(300)
        note('Écran réservé à Kevin' in page.inner_text('#v-module'), 'Partie Kevin : module du groupe kevin ouvert')
        page.click('#barre button[data-v=plus]'); page.wait_for_timeout(200)
        page.click('[data-h2=admin]'); page.wait_for_timeout(400)
        note('Matteo' in page.inner_text('#adminCorps'), 'Administration › Personnes')
        for a in ['droits', 'reglages', 'photos', 'historique', 'personnes']:
            page.click(f'#adminOnglets [data-a={a}]'); page.wait_for_timeout(350)
            note(page.inner_text('#adminCorps').strip() != '' and 'Chargement' not in page.inner_text('#adminCorps'), f'Administration › {a}')
        # ajout d'une personne → lien
        page.fill('#admPrenom', 'Testeur'); page.click('#admAjout'); page.wait_for_timeout(400)
        note('?cle=' in page.inner_text('#adminCorps'), 'Administration : nouvelle personne + lien personnel affiché')
        # droits : décocher le module d'exemple pour Alexis
        page.click('#adminOnglets [data-a=droits]'); page.wait_for_timeout(300)
        page.select_option('#admDroitChoix', 'Alexis'); page.wait_for_timeout(300)
        cb = page.locator('input[data-p="Alexis"][data-m="exemple"]')
        note(cb.is_checked(), 'Droits : Alexis voit l\'exemple par défaut')
        cb.uncheck(); page.wait_for_timeout(400)
        note(not page.locator('input[data-p="Alexis"][data-m="exemple"]').is_checked() and 'coché par toi' in page.inner_text('#adminCorps'), 'Droits : décoché par Kevin')
        note(page.locator('input[data-m="kevin_exemple"]').count() == 0, 'Droits : le groupe kevin n\'est jamais proposé pour un salarié')
        page.select_option('#admDroitChoix', 'Vitalac'); page.wait_for_timeout(300)
        kb = page.locator('input[data-p="Vitalac"][data-m="kevin_exemple"]')
        note(kb.count() == 1 and not kb.is_checked(), 'Droits : Partie Kevin proposée pour le nutritionniste, décochée par défaut')
        kb.check(); page.wait_for_timeout(400)
        # réglages : modifier le seuil d'exemple
        page.click('#adminOnglets [data-a=reglages]'); page.wait_for_timeout(300)
        note('exemple.seuil_temperature' in page.inner_text('#adminCorps') and 'photos.mode' in page.inner_text('#adminCorps'), 'Réglages : réglages déclarés listés')
        page.fill('[data-cle="exemple.seuil_temperature"] input', '39'); page.click('[data-cle="exemple.seuil_temperature"] button'); page.wait_for_timeout(300)
        r = page.evaluate("ARVORIK.socle.reglage('exemple.seuil_temperature', 39.5)")
        note(r == 39, f'Réglage modifié par Kevin lu par ctx.reglage : {r}')
        # messages
        page.click('#bCourrierHaut'); page.wait_for_timeout(300)
        note('La 4521 boite' in page.inner_text('#msgListe'), 'Messages : message de Xavier reçu')
        badge = page.inner_text('#badgeMsg')
        page.click('#msgListe [data-lu]'); page.wait_for_timeout(300)
        note(page.inner_text('#badgeMsg') != badge, f'Messages : badge mis à jour après « Lu » ({badge} → {page.inner_text("#badgeMsg")})')
        page.select_option('#msgA', 'Matteo'); page.fill('#msgTexte', 'Charge la mélangeuse à 10 h.'); page.click('#bMsgEnvoyer'); page.wait_for_timeout(300)
        note('Message envoyé' in page.inner_text('#msgInfo'), 'Messages : envoi à Matteo')
        # Cette appli
        page.click('#barre button[data-v=plus]'); page.wait_for_timeout(200); page.click('[data-h2=appli]'); page.wait_for_timeout(300)
        note('intégré' in page.inner_text('#infoModules') and 'chargé' in page.inner_text('#infoModules'), 'Cette appli : statut des modules')
        # file hors réseau
        ctx.set_offline(True); page.wait_for_timeout(200)
        page.evaluate("ARVORIK.socle.api('exemple.noter', {temperature: 38.6, _ecriture: true})")
        page.wait_for_timeout(300)
        n = page.evaluate('ARVORIK.socle.enAttente()')
        note(n == 1 and '1 en attente' in page.inner_text('#bandeau'), f'Hors réseau : écriture gardée ({n} en attente, bandeau « 1 en attente »)')
        ctx.set_offline(False); page.wait_for_timeout(1200)
        n2 = page.evaluate('ARVORIK.socle.enAttente()')
        note(n2 == 0, f'Retour du réseau : file vidée ({n2} en attente)')
        # composant photo (photo presque obligatoire + galerie + lecture du chiffre)
        ouvrir('Alexis')
        note(not any('Exemple' in t for t in page.locator('#tuilesAccueil .tuile').all_inner_texts()), 'Alexis : l\'écran décoché par Kevin a disparu (état démo gardé)')
        page.goto(f'{base}index.html?demo=Xavier&modules={MODS}&dossier=tests/modules/#m/exemple')
        page.wait_for_selector('.pe-prendre', timeout=10000)
        page.wait_for_selector('.pe-img', timeout=5000)
        note(page.locator('.pe-img').count() >= 3, 'Photo : galerie de comparaison affichée')
        note(page.is_disabled('.pe-suite'), 'Photo : « Continuer » bloqué sans photo ni raison')
        page.click('.pe-passer'); page.click('.pe-sans [data-r="Animal dangereux"]')
        note(not page.is_disabled('.pe-suite'), 'Photo : raison choisie → on peut continuer')
        # avec une photo
        png = os.path.join(tempfile.gettempdir(), 'arvorik_test.png')
        open(png, 'wb').write(png_chiffres())
        with page.expect_file_chooser() as fc:
            page.click('.pe-prendre')
        fc.value.set_files(png)
        page.wait_for_selector('.pe-apercu:not(.hide)', timeout=5000)
        note(True, 'Photo : photo prise et affichée (JPEG redimensionné)')
        page.click('.pe-img >> nth=1')
        page.wait_for_function("document.querySelector('.pe-lu') && !/Lecture du chiffre/.test(document.querySelector('.pe-lu').textContent)", timeout=90000)
        lu_auto = page.input_value('.pe-chiffre')
        note(lu_auto == '39,8' and len(tess) == 1, f'Lecture du chiffre : Tesseract chargé à la demande ({len(tess)} fois), lu « {lu_auto} »')
        page.fill('.pe-chiffre', '39,9'); page.click('.pe-suite'); page.wait_for_timeout(600)
        txt = page.inner_text('#v-module')
        note('Photo prise' in txt and '39,9' in txt and 'Diarrhée' in txt, 'Photo : résumé (photo, chiffre corrigé, image choisie)')
        etat = page.evaluate('ARVORIK.socle.demoEtat.photos.length')
        note(etat >= 2, f'Photo : enregistrée par photos.enregistrer (démo : {etat} lignes)')
        der = page.evaluate('ARVORIK.socle.demoEtat.photos.slice(-1)[0]')
        note(der['chiffreLu'] == 39.8 and der['chiffreRetenu'] == 39.9 and der['fichier'], f"Photo : chiffre lu 39.8, retenu 39.9 (corrigé), fichier {der['fichier']}")
        note('Fièvre' in txt, 'Module d\'exemple : seuil (réglage) appliqué, message à Kevin')
        lu = page.evaluate("ARVORIK.socle.extraireNombre('T 38.7 C')")
        note(lu == 38.7, f'lecture : extraction du nombre ({lu})')
        # ---- Matteo (chauffeur) ----
        ouvrir('Matteo')
        note(not page.is_visible('#bKevin'), 'Matteo : pas de bouton Partie Kevin')
        page.click('#barre button[data-v=plus]'); page.wait_for_timeout(300)
        note(not page.is_visible('#plusKevin') and 'Administration' not in page.inner_text('#plusAppli'), 'Matteo : ni Partie Kevin ni Administration')
        page.goto(page.url.split('#')[0] + '#m/kevin_exemple'); page.wait_for_timeout(400)
        note('Écran réservé' not in page.inner_text('main'), 'Matteo : lien direct vers un module kevin refusé')
        page.goto(page.url.split('#')[0] + '#admin'); page.wait_for_timeout(400)
        note(page.is_hidden('#v-admin'), 'Matteo : lien direct vers l\'administration refusé')
        # ---- Vitalac (nutritionniste) ----
        ouvrir('Vitalac')
        tu = page.locator('#tuilesAccueil .tuile').all_inner_texts()
        note(any('Stocks (exemple)' in t for t in tu) and not any('Refus' in t for t in tu), f'Nutritionniste : voit seulement ce qui lui est ouvert ({tu})')
        page.click('#barre button[data-v=plus]'); page.wait_for_timeout(300)
        note(page.is_visible('#plusKevin') and 'Partie Kevin (exemple)' in page.inner_text('#plusKevin'), 'Nutritionniste : la Partie Kevin cochée par Kevin apparaît')
        for v in ['alim', 'veaux', 'sante', 'plus', 'accueil']:
            page.click(f'#barre button[data-v={v}]'); page.wait_for_timeout(250)
        # ---- service worker : cache sans données ----
        page.goto(f'{base}index.html?demo=Kevin&modules='); page.wait_for_timeout(1500)
        cles = page.evaluate("caches.keys()")
        note(cles == ['arvorik-v0.4.0'], f'Service worker : cache {cles}')
        urls = page.evaluate("caches.open('arvorik-v0.4.0').then(c => c.keys()).then(k => k.map(r => r.url))")
        note(all('?' not in u and not u.endswith('.json') for u in urls) and any(u.endswith('app.js') for u in urls), f'Service worker : {len(urls)} fichiers, aucun avec paramètre ni JSON')
        nav.close()
    srv.shutdown()
    print('\nConsole :', 'aucune erreur' if not console else '\n'.join(console))
    note(not console, 'aucune erreur console')
    print(f'\n{len(ok)} OK, {len(erreurs)} échec(s)')
    sys.exit(1 if erreurs else 0)


if __name__ == '__main__':
    main()
