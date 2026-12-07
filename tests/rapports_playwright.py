"""Test navigateur du module Rapports (v0.5.1) dans l'appli intégrée en mode démo (Chromium sans écran, 390 × 844 et 1280).
Vérifie : aucune erreur console ; Kevin voit l'écran dans le menu « Ma journée » ; comptes rendus par jour, couleurs,
détail, filtre « À regarder », ouverture directe d'un compte rendu (lien d'alerte rapports?id=…), état des données,
« Relire maintenant » ; Xavier (salarié) ne voit pas l'écran par défaut ; aucun « € » affiché ;
base pas encore à jour (action inconnue) : carte « attend la mise à jour du serveur », pas d'erreur.
Usage : python3 tests/rapports_playwright.py [dossier des captures]"""
import os, pathlib, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
erreurs, ok = [], []


def note(c, m):
    if not c:
        raise AssertionError(m)
    ok.append(m)


def capture(page, nom):
    if CAPT:
        CAPT.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(CAPT / f"rapports_{nom}.png"), full_page=True)


srv = serveur()
base = f'http://127.0.0.1:{srv.server_address[1]}/'
with sync_playwright() as p:
    try:
        nav = p.chromium.launch()
    except Exception:
        nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')

    def ouvrir(qui, largeur=390, hauteur=844):
        ctx = nav.new_context(viewport={'width': largeur, 'height': hauteur}, device_scale_factor=1, service_workers='block')
        page = ctx.new_page()
        page.on('console', lambda m: erreurs.append(f'{qui}: {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: erreurs.append(f'{qui}: {e}'))
        page.goto(f'{base}index.html?demo={qui}#accueil')
        page.wait_for_function('window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom')
        page.wait_for_timeout(600)
        return page

    # --- Kevin, téléphone
    page = ouvrir('Kevin')
    note(page.evaluate("ARVORIK.socle.visibles().includes('rapports')"), 'Kevin voit Rapports')
    menu = page.evaluate("document.querySelector('#menu') ? document.querySelector('#menu').innerHTML : ''")
    note('Rapports' in menu, 'Rapports est dans le menu')
    page.evaluate("location.hash = 'm/rapports'")
    page.wait_for_selector('#v-module details.rap')
    note(page.locator('#v-module details.rap').count() == 4, '4 comptes rendus de démo')
    jours = page.locator('#v-module .rap-jour').all_inner_texts()
    note(len(jours) == 3 and jours[0].startswith("Aujourd'hui") and jours[1].startswith('Hier'), 'regroupés par jour : ' + str(jours))
    note(page.locator('#v-module details.rap-rouge').count() == 1 and page.locator('#v-module details.rap-orange').count() == 1, 'couleurs : 1 échec (rouge), 1 à regarder (orange)')
    capture(page, '1_liste_kevin')
    page.locator('#v-module details.rap[data-id="demo4"] summary').click()
    page.wait_for_timeout(200)
    corps = page.locator('#v-module details.rap[data-id="demo4"] .rap-corps').inner_text()
    note('9901' in corps and 'Ma journée' in corps and 'Traitements saisis' in corps, 'détail : résumé, points, alerte, fichiers')
    capture(page, '2_detail')
    page.click('#v-module [data-filtre="avoir"]')
    note(page.locator('#v-module details.rap').count() == 2, 'filtre « À regarder » : 2 comptes rendus')
    page.click('#v-module [data-filtre="tous"]')
    etat = page.locator('#v-module .rap-etat').inner_text()
    note('Relevé automatique' in etat and 'Santé' in etat and 'Repro' in etat, "état des données de l'appli")
    page.click('#v-module [data-relire]')
    page.wait_for_selector('#v-module [data-relire]:not([disabled])')
    note(page.locator('#v-module details.rap').count() == 4, '« Relire maintenant » : liste rechargée')
    # lien d'une alerte : rapports?id=demo3 → ouvert directement
    page.evaluate("ARVORIK.socle.aller('accueil')")
    page.wait_for_timeout(400)
    page.evaluate("ARVORIK.socle.aller('rapports', {id: 'demo3'})")
    page.wait_for_selector('#v-module details.rap[data-id="demo3"][open]')
    note(page.locator('#v-module details.rap[open]').count() == 1, "lien d'alerte : le bon compte rendu est ouvert")
    note('€' not in page.inner_text('body'), 'aucun « € » affiché')
    note(page.locator('text=Cet écran a un problème').count() == 0, "pas d'« écran a un problème »")
    page.context.close()

    # --- Kevin, ordinateur
    page = ouvrir('Kevin', 1280, 900)
    page.evaluate("location.hash = 'm/rapports'")
    page.wait_for_selector('#v-module details.rap')
    capture(page, '3_ordinateur')
    page.context.close()

    # --- Xavier (salarié) : pas d'écran par défaut
    page = ouvrir('Xavier')
    note(not page.evaluate("ARVORIK.socle.visibles().includes('rapports')"), 'Xavier ne voit pas Rapports par défaut')
    page.context.close()

    # --- base pas encore à jour : l'action est inconnue
    page = ouvrir('Kevin')
    page.evaluate("""(() => { const m = ARVORIK.modules.rapports; m.demo = {liste: () => { throw new Error('Action inconnue : rapports.liste'); }}; })()""")
    page.evaluate("location.hash = 'm/rapports'")
    page.wait_for_selector('#v-module .maj-serveur')
    note('Rapports Claude' in page.locator('#v-module').inner_text(), 'carte « attend la mise à jour du serveur » avec le texte du module')
    capture(page, '4_attente_serveur')
    page.context.close()
    nav.close()

srv.shutdown()
for m in ok:
    print('OK   ' + m)
if erreurs:
    print('ERREURS console :\n' + '\n'.join(erreurs))
    sys.exit(1)
print(f'{len(ok)} vérifications OK, aucune erreur console')
