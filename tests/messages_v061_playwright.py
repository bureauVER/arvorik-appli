"""v0.6.1 lot a – Messages (écran, mode démo) : une seule porte, en-tête « Arvorik » sans messages,
cartes de messages lisibles sur téléphone, résumés automatiques absents, compteur juste.
Usage : python3 tests/messages_v061_playwright.py"""
import http.server, os, socketserver, threading
from playwright.sync_api import sync_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Calme(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=RACINE, **k)

    def log_message(self, *a):
        pass


def main():
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Calme)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    ok, ko = [], []

    def note(c, m):
        (ok if c else ko).append(m)
        print(('OK   ' if c else 'ECHEC ') + m)

    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = nav.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        erreurs = []
        page.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: erreurs.append(str(e)))
        page.goto(f'{base}index.html?demo=Xavier&modules=exemple&dossier=tests/modules/#accueil')
        page.wait_for_selector('#v-accueil:not(.hide)', timeout=10000)
        page.wait_for_timeout(500)
        # messages de démo : 2 de personnes, 1 résumé automatique (doit rester caché), 1 alerte urgente
        page.evaluate("""() => { const E = ARVORIK.socle.demoEtat; E.messages.push(
          {id: 'r1', date: Date.now() - 5 * 60000, de: 'Appli', a: 'Xavier', texte: 'Résumé du 13/12 : 9 tâches reportées d\\'hier', lien: 'equipe', luPar: []},
          {id: 'u1', date: Date.now() - 4 * 60000, de: 'Appli', a: 'Xavier', texte: 'URGENT : vache 6643 qui se dégrade', lien: 'sante', luPar: []}); }""")
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(300)
        page.evaluate("location.hash = 'accueil'"); page.wait_for_timeout(300)
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); page.wait_for_timeout(800)
        # en-tête
        note(page.locator('#bCourrierHaut').count() == 0 and page.locator('header .enveloppe').count() == 0, 'en-tête : plus d\'enveloppe')
        note(page.inner_text('#bMarque').strip() == 'Arvorik', 'en-tête : « Arvorik »')
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(300)
        note(page.locator('#bMarque').is_visible(), 'bouton Arvorik visible')
        page.click('#bMarque'); page.wait_for_timeout(400)
        note(page.evaluate("location.hash") in ('', '#accueil') or page.is_visible('#v-accueil'), 'Arvorik : un toucher = Accueil')
        # plus de bandeau bleu ni de tuile « Messages » dans Plus
        note(page.locator('#bCourrier').count() == 0 and page.locator('.courrier').count() == 0, 'plus de lien bleu « Message de … »')
        page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(300)
        note('Messages' not in page.inner_text('#plusAppli'), 'écran Plus : plus de tuile Messages')
        # 0.7.4 : « Bovins » a pris la place de « Messages » en bas : la seule porte est la ligne du menu, la pastille est sur « Menu »
        pastille = lambda: page.evaluate("(document.querySelector('#menuListe [data-mn=messages] .pt') || {textContent: ''}).textContent")
        menu_pt = lambda: page.inner_text('#ptMenu') if page.locator('#ptMenu').is_visible() else ''
        note(page.locator('#barre [data-v=messages]').count() == 0, 'barre du bas : plus de bouton Messages (pas de 2e porte)')
        note(menu_pt() != '' and menu_pt() == pastille(), f'pastille sur « Menu » « {menu_pt()} », la même sur la ligne Messages « {pastille()} »')
        page.click('#bMenu'); page.wait_for_timeout(300)
        note(page.locator('#menuListe [data-mn="messages"]').is_visible(), 'menu du téléphone : ligne Messages')
        page.click('#menuListe [data-mn="messages"]'); page.wait_for_timeout(500)
        cartes = page.locator('#msgListe .msg')
        txt = page.inner_text('#msgListe')
        note('Résumé du' not in txt and '9 tâches' not in txt, 'liste : aucun résumé automatique')
        note('URGENT : vache 6643' in txt and 'La 4521 boite' in txt, 'liste : alerte urgente et message d\'une personne')
        n = cartes.count()
        note(n == 3 and menu_pt() == '2', f'{n} cartes ; pastille « {menu_pt()} »')
        note(page.locator('#msgListe .msg .auteur').count() == n and page.locator('#msgListe .msg .heure').count() == n, 'chaque carte : auteur et heure')
        boites = page.evaluate("[...document.querySelectorAll('#msgListe .msg')].map(e => e.getBoundingClientRect()).map(r => [r.top, r.bottom, r.left, r.right])")
        espaces = [boites[i + 1][0] - boites[i][1] for i in range(len(boites) - 1)]
        note(all(e >= 12 for e in espaces) and all(b[3] <= 390 and b[2] >= 0 for b in boites), f'cartes espacées (≥ 12 px : {[round(e) for e in espaces]}) et dans l\'écran')
        taille = page.evaluate("parseFloat(getComputedStyle(document.querySelector('#msgListe .msg p')).fontSize)")
        note(taille >= 16, f'texte lisible ({taille} px)')
        # « Lu » : le compteur baisse
        avant = menu_pt()
        page.click('#msgListe [data-lu]'); page.wait_for_timeout(400)
        apres = menu_pt()
        note(avant != apres and apres == pastille(), f'pastille après « Lu » : {avant} → {apres}')
        # ordinateur : l'entrée du menu fixe existe (pas de barre du bas)
        page.set_viewport_size({'width': 1280, 'height': 900}); page.wait_for_timeout(400)
        note(page.locator('#menuListe [data-mn="messages"]').is_visible(), 'ordinateur : Messages dans le menu fixe')
        note(not erreurs, f'aucune erreur console {erreurs[:2]}')
        nav.close()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)')
    return 1 if ko else 0


if __name__ == '__main__':
    raise SystemExit(main())
