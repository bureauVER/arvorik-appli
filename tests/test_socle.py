"""Test headless du socle Arvorik v0.5 (mode démo).
Lance un petit serveur local, ouvre index.html en démo avec les modules d'exemple (tests/modules/),
parcourt les groupes (menu à gauche), Plus, Messages, l'Administration (5 sous-onglets), Cette appli,
la file hors réseau, le composant photo, et vérifie qu'il n'y a AUCUNE erreur console.
v0.5 : barre rouge du bas (Menu, Ma journée, « + », Messages, Assistant), menu (tiroir), feuille « Nouvelle saisie »,
micro sans assistant, alertes des modules (ctx.alertesModules), ordinateur (≥ 1024 px : menu fixe), semaine de test.
Usage : python3 tests/test_socle.py   (Playwright + Chromium ou Google Chrome)"""
import http.server, os, re, socketserver, sys, threading, struct, zlib, base64, tempfile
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
        note(any('Bovins à consulter' in t for t in tuiles), 'accueil : tuile Bovins à consulter (ex-Vaches à voir, écran intégré gardé)')
        # v0.6.1 (Kevin, 20/12 à 21 h 40) : l'en-tête n'affiche que « Arvorik » (ni rôle · version, ni prénom, ni « Partie Kevin »)
        entete = page.inner_text('header').strip()
        note(entete == 'Arvorik' and page.locator('#bKevin, #qui, #sousTitre, header .btn-haut').count() == 0, f'en-tête (390 × 844) : seulement « Arvorik » ({entete!r})')
        hb = page.locator('header').bounding_box()
        note(hb and hb['height'] < 80, f'en-tête (390 × 844) : une seule ligne ({hb and round(hb["height"])} px)')
        note(page.locator('#barre button').count() == 5 and page.locator('#barre #bPlus.rond').count() == 1, 'barre du bas : 5 boutons dont le « + » rond au centre')
        fond = page.evaluate("getComputedStyle(document.querySelector('#barre')).backgroundColor")
        note(fond == 'rgb(200, 16, 46)', f'Style A : barre du bas rouge #C8102E ({fond})')
        petits = page.evaluate("[...document.querySelectorAll('#barre button, .btn, .chip, .tuile')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.textContent.trim().slice(0, 20))")
        note(not petits, f'boutons d\'au moins 44 px ({petits[:5]})')
        # menu à gauche (tiroir)
        note(not page.is_visible('#menu.ouvert'), 'menu fermé au départ (téléphone)')
        page.click('#bMenu'); page.wait_for_timeout(300)
        items = page.locator('#menuListe [data-mn]').evaluate_all('l => l.map(b => b.dataset.mn)')
        note(page.is_visible('#menu.ouvert') and 'accueil' in items and 'm/exemple' in items and 'admin' in items and 'm/kevin_exemple' in items, f'menu ouvert : Ma journée, écrans, Administration ({len(items)} entrées)')
        note(page.locator('#menuListe [data-mn="m/kevin_exemple"]').is_visible(), 'téléphone : Partie Kevin dans le menu (plus dans l\'en-tête)')
        note(not page.locator('#menuListe [data-action=saisie]').is_visible() and not page.locator('#menuListe [data-action=micro]').is_visible(), 'téléphone : « Nouvelle saisie » et « Assistant » restent dans la barre du bas (pas en double dans le menu)')
        page.click('#menuListe [data-mn="m/exemple"]'); page.wait_for_timeout(400)
        note(not page.is_visible('#menu.ouvert') and 'Exemple' in page.inner_text('#v-module'), 'menu : un écran choisi → menu refermé, écran ouvert')
        page.click('#bMenu'); page.wait_for_timeout(200); page.click('#voile', position={'x': 370, 'y': 400}); page.wait_for_timeout(300)
        note(not page.is_visible('#menu.ouvert'), 'menu : toucher à côté le referme')
        for v, attendu in [('alim', 'Tableau du jour'), ('veaux', 'Exemple'), ('sante', 'Bovins à consulter'), ('plus', 'Plus'), ('accueil', 'Bonjour')]:
            page.evaluate(f"location.hash = '{v}'")
            page.wait_for_timeout(350)
            note(attendu in page.inner_text('main'), f'groupe {v} : « {attendu} » affiché')
        note(page.get_attribute('#barre button[data-v=accueil]', 'aria-current') == 'true', 'barre du bas : « Ma journée » allumé sur l\'accueil')
        # « + » : nouvelle saisie selon le rôle
        page.click('#bPlus'); page.wait_for_timeout(400)
        feuille = page.inner_text('#feuilleListe')
        note(page.is_visible('#feuille') and 'Noter un veau (exemple)' in feuille, f'« + » : feuille des saisies ({feuille[:60]!r})')
        page.click('#feuilleListe [data-saisie]'); page.wait_for_timeout(500)
        note(page.is_hidden('#feuille') and 'Exemple' in page.inner_text('#v-module'), '« + » : la saisie choisie ouvre son écran')
        # micro : assistant pas encore installé
        page.click('#bMicro'); page.wait_for_timeout(300)
        note('Assistant pas encore installé' in page.inner_text('#bandeau'), 'micro : « assistant pas encore installé » (module assistant absent)')
        al = [a for a in page.evaluate("ARVORIK.socle.alertes()") if a['module'] == 'exemple']
        note(len(al) == 2 and al[0]['niveau'] == 'rouge' and al[1]['niveau'] == 'jaune' and al[0]['module'] == 'exemple', f'alertes(ctx) des modules, niveaux normalisés ({[a["niveau"] for a in al]})')
        # sous-onglets Alimentation
        page.evaluate("location.hash = 'alim'"); page.wait_for_timeout(300)
        sous = page.locator('#sousNav button').all_inner_texts()
        note(not ({'Pesée', '6 h', 'Valider'} & set(sous)) and 'Tableau du jour' in page.inner_text('main'), f'Alimentation : écrans v0.2 Refus/Pesée/6 h/Valider retirés, Tableau gardé ({sous})')
        # Plus, Partie Kevin, Administration
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(300)
        note(page.is_visible('#plusKevin') and 'Partie Kevin (exemple)' in page.inner_text('#plusKevin'), 'Plus : groupe Partie Kevin visible pour Kevin')
        pa = page.inner_text('#plusAppli')
        note('Kevin' in pa and ('version ' + page.evaluate('ARVORIK_CONFIG.version')) in pa, f'Plus › Cette appli : prénom et version ({pa.splitlines()[-1] if pa else ""!r})')
        page.click('#plusKevinListe [data-h2="m/kevin_exemple"]'); page.wait_for_timeout(300)
        note('Écran réservé à Kevin' in page.inner_text('#v-module'), 'Partie Kevin (depuis Plus) : module du groupe kevin ouvert')
        page.evaluate("location.hash = 'appli'"); page.wait_for_timeout(300)
        ia = page.inner_text('#infoAppli')
        note('Kevin' in ia and page.evaluate('ARVORIK_CONFIG.version') in ia, 'Cette appli : prénom et version')
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(200)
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
        # v0.5 : un écran d'un autre groupe que « kevin » (ex. ration, groupe alim) coché pour un nutritionniste
        eb = page.locator('input[data-p="Vitalac"][data-m="exemple"]')
        note(eb.count() == 1 and not eb.is_checked(), 'Droits : un écran hors Partie Kevin est proposé pour le nutritionniste, décoché par défaut')
        eb.check(); page.wait_for_timeout(400)
        # réglages : modifier le seuil d'exemple
        page.click('#adminOnglets [data-a=reglages]'); page.wait_for_timeout(300)
        note('exemple.seuil_temperature' in page.inner_text('#adminCorps') and 'photos.mode' in page.inner_text('#adminCorps') and 'acces.semaine_test' in page.inner_text('#adminCorps') and 'equipe.responsables' in page.inner_text('#adminCorps'), 'Réglages : réglages déclarés listés (dont semaine de test, responsables)')
        page.fill('[data-cle="exemple.seuil_temperature"] input', '39'); page.click('[data-cle="exemple.seuil_temperature"] button'); page.wait_for_timeout(300)
        r = page.evaluate("ARVORIK.socle.reglage('exemple.seuil_temperature', 39.5)")
        note(r == 39, f'Réglage modifié par Kevin lu par ctx.reglage : {r}')
        # messages
        # 0.7.4 : le bouton « Bovins » a pris la place de « Messages » : la porte est la ligne du menu, la pastille est sur « Menu »
        note(page.locator('#bCourrierHaut').count() == 0, 'Messages : plus d\'enveloppe dans l\'en-tête')
        pastille = lambda: page.evaluate("(document.querySelector('#menuListe [data-mn=messages] .pt') || {textContent: ''}).textContent")
        badge = pastille()
        note(badge != '' and page.locator('#ptMenu').is_visible() and page.inner_text('#ptMenu') == badge and page.locator('#barre [data-v=messages]').count() == 0, f'Messages : pastille {badge} sur « Menu » et sur la ligne Messages')
        page.click('#bMenu'); page.wait_for_timeout(300); page.click('#menuListe [data-mn=messages]'); page.wait_for_timeout(300)
        note('La 4521 boite' in page.inner_text('#msgListe'), 'Messages : message de Xavier reçu')
        page.click('#msgListe [data-lu]'); page.wait_for_timeout(300)
        note(pastille() != badge, f'Messages : pastille mise à jour après « Lu » ({badge} → {pastille() or "aucune"})')
        page.select_option('#msgA', 'Matteo'); page.fill('#msgTexte', 'Charge la mélangeuse à 10 h.'); page.click('#bMsgEnvoyer'); page.wait_for_timeout(300)
        note('Message envoyé' in page.inner_text('#msgInfo'), 'Messages : envoi à Matteo')
        # Cette appli
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(200); page.click('[data-h2=appli]'); page.wait_for_timeout(300)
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
        note(page.inner_text('header').strip() == 'Arvorik', 'Matteo : en-tête « Arvorik » seul')
        page.click('#bMenu'); page.wait_for_timeout(300)
        items = page.locator('#menuListe [data-mn]').evaluate_all('l => l.map(b => b.dataset.mn)')
        note('admin' not in items and 'm/kevin_exemple' not in items, 'Matteo : ni Administration ni Partie Kevin dans le menu')
        page.click('#menuFermer'); page.wait_for_timeout(200)
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(300)
        note(not page.is_visible('#plusKevin') and 'Administration' not in page.inner_text('#plusAppli'), 'Matteo : ni Partie Kevin ni Administration')
        page.goto(page.url.split('#')[0] + '#m/kevin_exemple'); page.wait_for_timeout(400)
        note('Écran réservé' not in page.inner_text('main'), 'Matteo : lien direct vers un module kevin refusé')
        page.goto(page.url.split('#')[0] + '#admin'); page.wait_for_timeout(400)
        note(page.is_hidden('#v-admin'), 'Matteo : lien direct vers l\'administration refusé')
        # ---- Vitalac (nutritionniste) ----
        ouvrir('Vitalac')
        tu = page.locator('#tuilesAccueil .tuile').all_inner_texts()
        note(any('Stocks (exemple)' in t for t in tu) and not any('Refus' in t for t in tu), f'Nutritionniste : voit seulement ce qui lui est ouvert ({tu})')
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(300)
        note(page.is_visible('#plusKevin') and 'Partie Kevin (exemple)' in page.inner_text('#plusKevin'), 'Nutritionniste : la Partie Kevin cochée par Kevin apparaît')
        note(not page.is_visible('#bMicro'), 'Nutritionniste : pas de micro (assistant)')
        page.evaluate("location.hash = 'm/exemple'"); page.wait_for_timeout(500)
        note('Exemple' in page.inner_text('#v-module') and 'pas accès' not in page.inner_text('body'), 'Nutritionniste : l\'écran coché par Kevin (hors Partie Kevin) s\'ouvre')
        for v in ['alim', 'veaux', 'sante', 'plus', 'accueil']:
            page.evaluate(f"location.hash = '{v}'"); page.wait_for_timeout(250)
        # ---- ordinateur (≥ 1024 px) : menu fixe à gauche, pas de barre du bas, « + » et micro en haut ----
        page.set_viewport_size({'width': 1280, 'height': 860})
        ouvrir('Kevin'); page.wait_for_timeout(300)
        boite = page.locator('#menu').bounding_box()
        entete = page.inner_text('header').strip()
        note(page.is_visible('#menuListe') and boite and boite['x'] == 0 and page.is_hidden('#barre') and entete == 'Arvorik', f'ordinateur : menu fixe à gauche, pas de barre du bas, en-tête « Arvorik » seul ({entete!r})')
        note(page.locator('#menuListe [data-action=saisie]').is_visible() and page.locator('#menuListe [data-action=micro]').is_visible() and page.locator('#menuListe [data-mn="m/kevin_exemple"]').is_visible(),
             'ordinateur : « Nouvelle saisie », « Assistant » et Partie Kevin dans le menu fixe (rien d\'inaccessible)')
        page.click('#menuListe [data-action=saisie]'); page.wait_for_timeout(300)
        note(page.is_visible('#feuille'), 'ordinateur : « Nouvelle saisie » (menu) ouvre la liste des saisies')
        page.keyboard.press('Escape'); page.wait_for_timeout(200)
        note(page.is_hidden('#feuille'), 'Échap referme la liste des saisies')
        page.click('#menuListe [data-action=micro]'); page.wait_for_timeout(300)
        note('Assistant pas encore installé' in page.inner_text('#bandeau'), 'ordinateur : « Assistant » (menu) répond comme le micro du bas')
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(300)
        page.click('#bMarque'); page.wait_for_timeout(400)
        note(page.is_visible('#v-accueil') or page.evaluate('location.hash') in ('#accueil', '#m/kpi'), 'ordinateur : « Arvorik » ramène à l\'Accueil')
        page.set_viewport_size({'width': 390, 'height': 844})
        # ---- semaine de test (démo : réglage posé par Kevin) ----
        page.evaluate("ARVORIK.socle.api('socle.reglage_ecrire', {cle: 'acces.semaine_test', valeur: 'Kevin ; Xavier', _ecriture: true})"); page.wait_for_timeout(300)
        page.goto(f'{base}index.html?demo=Matteo&modules={MODS}&dossier=tests/modules/#accueil')
        try: page.wait_for_selector('#v-vide:not(.hide)', timeout=10000)
        except Exception: pass
        note(page.is_visible('#v-vide') and 'Semaine de test' in page.inner_text('#v-vide') and 'Kevin et Xavier' in page.inner_text('#v-vide') and page.is_hidden('#barre'), 'semaine de test : Matteo voit « Semaine de test » (Kevin et Xavier seulement) ')
        ouvrir('Xavier')
        note('Bonjour Xavier' in page.inner_text('#bonjour'), 'semaine de test : Xavier ouvre l\'appli')
        page.evaluate("ARVORIK.socle.demoEtat.reglages['acces.semaine_test'] = ''; sessionStorage.setItem('arvorik_demo', JSON.stringify(ARVORIK.socle.demoEtat))")
        # ---- service worker : cache sans données ----
        page.goto(f'{base}index.html?demo=Kevin&modules='); page.wait_for_timeout(1500)
        cles = page.evaluate("caches.keys()")
        attendu = 'arvorik-v' + re.search(r'version:\s*"([^"]+)"', open(os.path.join(RACINE, 'config.js'), encoding='utf-8').read()).group(1)   # numéro de config.js
        note(cles == [attendu], f'Service worker : cache {cles}')
        urls = page.evaluate(f"caches.open('{attendu}').then(c => c.keys()).then(k => k.map(r => r.url))")
        note(all('?' not in u and not u.endswith('.json') for u in urls) and any(u.endswith('app.js') for u in urls), f'Service worker : {len(urls)} fichiers, aucun avec paramètre ni JSON')
        nav.close()
    srv.shutdown()
    print('\nConsole :', 'aucune erreur' if not console else '\n'.join(console))
    note(not console, 'aucune erreur console')
    print(f'\n{len(ok)} OK, {len(erreurs)} échec(s)')
    sys.exit(1 if erreurs else 0)


if __name__ == '__main__':
    main()
