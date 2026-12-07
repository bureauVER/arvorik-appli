"""Test navigateur de l'« Accueil Arvorik » (v0.5.4) dans l'appli en mode démo (Chromium sans écran, 390 × 844 et 1280 × 900).
Vérifie : aucune erreur console ; « Arvorik » en haut à gauche ouvre l'Accueil Arvorik depuis n'importe quel écran ;
tuiles sur 2 colonnes au téléphone, plus au PC ; couleur + mot (Normal / À surveiller / Problème) ; « Hier » pour les
exports du matin, « Aujourd'hui » + 24 h pour l'appli ; tuiles « en attente de données » rangées à part ;
graphique au toucher (périodes, moyenne 7 jours, estimé en gris pointillé, bulle, tableau des valeurs) ;
Kevin : sources et « Paramètres des tuiles » (seuils, KPI des salariés) ; Xavier : seulement sa liste, pas de réglages ;
aucun « € ». Usage : python3 tests/kpi_playwright.py [dossier des captures]"""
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
    print('OK  ', m)


def capture(page, nom):
    if CAPT:
        CAPT.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(CAPT / f"kpi_{nom}.png"), full_page=True)


srv = serveur()
base = f'http://127.0.0.1:{srv.server_address[1]}/'
with sync_playwright() as p:
    try:
        nav = p.chromium.launch()
    except Exception:
        nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')

    def ouvrir(qui, largeur=390, hauteur=844, hash='accueil'):
        ctx = nav.new_context(viewport={'width': largeur, 'height': hauteur}, device_scale_factor=1, service_workers='block')
        page = ctx.new_page()
        page.on('console', lambda m: erreurs.append(f'{qui}: {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: erreurs.append(f'{qui}: {e}'))
        page.goto(f'{base}index.html?demo={qui}#{hash}')
        page.wait_for_function('window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom')
        page.wait_for_timeout(500)
        return page

    # --- Kevin, téléphone : depuis Messages, « Arvorik » ouvre l'Accueil Arvorik
    page = ouvrir('Kevin', hash='messages')
    page.click('#bMarque')
    page.wait_for_selector('#v-module .kt')
    note(page.evaluate('location.hash') == '#m/kpi', 'le nom « Arvorik » ouvre #m/kpi (depuis Messages)')
    note(page.locator('#v-module h2').first.inner_text() == 'Accueil Arvorik', 'titre « Accueil Arvorik » en haut')
    cols = page.evaluate("getComputedStyle(document.querySelector('#v-module .kpi-grille')).gridTemplateColumns.split(' ').length")
    note(cols == 2, f'téléphone : tuiles sur 2 colonnes ({cols})')
    n = page.locator('#v-module .kpi-grille .kt').count()
    note(n >= 20, f'Kevin : {n} tuiles prêtes')
    egout = page.locator('#v-module .kt[data-kpi="egout_l"]')
    t = egout.inner_text()
    note('Hier · export du matin' in t and 'moy. 7 j' in t, 'égout : « Hier · export du matin », moyenne 7 jours')
    note('kt-rouge' in egout.get_attribute('class') and 'Problème' in t and '↑' in t, 'égout de la démo (+70 L hier) : rouge, « Problème », flèche ↑')
    refus = page.locator('#v-module .kt[data-kpi="refus_vl"]').inner_text()
    note("Aujourd'hui" in refus and 'hier :' in refus, "refus du matin : « Aujourd'hui » + hier")
    al = page.locator('#v-module .kt[data-kpi="alertes_rouges"]').inner_text()
    note('il y a 24 h' in al, 'alertes : « il y a 24 h »')
    note(page.locator('#v-module .kt-vert').count() >= 5, 'des tuiles vertes « Normal »')
    note(page.locator('#v-module .kpi-attente summary').inner_text().startswith('En attente de données (4)'), '4 tuiles en attente de données, rangées à part')
    note(page.locator('#v-module .kpi-etat').count() == 1 and 'Synthèse des traites' in page.locator('#v-module .kpi-etat').inner_text(), 'Kevin : carte des sources')
    capture(page, '1_tuiles_kevin_tel')

    # graphique
    egout.click()
    page.wait_for_selector('#v-module .kpi-graphe svg')
    note(page.locator('#v-module .kg-l').count() >= 1 and page.locator('#v-module .kg-m7').count() >= 1, 'graphique : courbe du KPI + moyenne 7 jours')
    note(page.locator('#v-module .kg-est').count() >= 1 and 'Estimé' in page.locator('#v-module .kg-leg').inner_text(), '30 jours : partie estimée en gris pointillé, légende « Estimé »')
    capture(page, '2_graphique_30j')
    page.click('#v-module [data-periode="7j"]')
    note(page.locator('#v-module circle.kg-p').count() == 7 and page.locator('#v-module .kg-est').count() == 0, '7 jours : 7 points, rien d\'estimé')
    page.click('#v-module [data-periode="tout"]')
    note('janv. 24' in page.locator('#v-module svg').inner_html(), 'depuis 2024 : axe qui commence en janvier 2024')
    page.evaluate("document.querySelector('#v-module .kg-boite').scrollIntoView({block: 'center'})")
    page.wait_for_timeout(100)
    box = page.locator('#v-module .kg-zone').bounding_box()
    page.mouse.move(box['x'] + box['width'] * 0.98, box['y'] + box['height'] / 2)
    page.wait_for_timeout(100)
    info = page.locator('#v-module .kg-info')
    note(info.is_visible() and 'moy. 7 j' in info.inner_text(), 'bulle au survol : jour, valeur, moyenne 7 jours')
    capture(page, '3_graphique_tout')
    page.click('#v-module .kg-table summary')
    note(page.locator('#v-module .kg-table tbody tr').count() == 31, 'tableau des valeurs (31 derniers jours)')
    page.click('#v-module [data-retour]')
    page.wait_for_selector('#v-module .kpi-grille')

    # paramètres
    page.click('#v-module .kpi-etat [data-regler]')
    page.wait_for_selector('#v-module .kr-l')
    note(page.locator('#v-module h2').first.inner_text() == 'Paramètres des tuiles', 'Kevin : « Paramètres des tuiles »')
    capture(page, '4_parametres')
    page.fill('#v-module input[data-s="egout_l"][data-k="orange"]', '200')
    page.fill('#v-module input[data-s="egout_l"][data-k="rouge"]', '300')
    page.uncheck('#v-module input[data-sal="refus_vache"]')
    page.check('#v-module input[data-sal="conc_100"]')
    page.click('#v-module [data-enregistrer]')
    page.wait_for_selector('#v-module .kpi-grille')
    note('kt-vert' in page.locator('#v-module .kt[data-kpi="egout_l"]').get_attribute('class'), 'seuils de Kevin (orange 200 %, rouge 300 %) : égout vert')
    # seuil incohérent refusé
    page.click('#v-module .kpi-etat [data-regler]')
    page.fill('#v-module input[data-s="lait_l"][data-k="orange"]', '30')
    page.fill('#v-module input[data-s="lait_l"][data-k="rouge"]', '10')
    page.click('#v-module [data-enregistrer]')
    page.wait_for_timeout(200)
    note('orange doit être plus petit' in page.locator('#v-module .kpi-msg').inner_text(), 'seuil orange > rouge : message, rien d\'enregistré')
    page.click('#v-module [data-retour]')
    page.click('#v-module [data-relire]')
    page.wait_for_timeout(300)
    note(page.locator('#v-module .kpi-grille').count() >= 1, '« Relire maintenant » : tuiles redessinées')
    note('€' not in page.inner_text('body'), 'aucun « € » affiché')
    page.context.close()

    # --- Kevin, ordinateur : plus de colonnes
    page = ouvrir('Kevin', 1280, 900, 'm/kpi')
    page.wait_for_selector('#v-module .kt')
    cols = page.evaluate("getComputedStyle(document.querySelector('#v-module .kpi-grille')).gridTemplateColumns.split(' ').length")
    note(cols >= 4, f'ordinateur : {cols} colonnes de tuiles')
    capture(page, '5_tuiles_pc')
    page.locator('#v-module .kt[data-kpi="lait_l"]').click()
    page.wait_for_selector('#v-module .kpi-graphe svg')
    capture(page, '6_graphique_pc')
    page.context.close()

    # --- Xavier (salarié) : sa liste seulement
    page = ouvrir('Xavier', hash='accueil')
    note(page.locator('#tuilesAccueil').count() == 1, 'Xavier garde son accueil en grosses tuiles')
    page.click('#bMarque')
    page.wait_for_selector('#v-module .kt')
    ids = page.evaluate("[...document.querySelectorAll('#v-module .kt')].map(b => b.dataset.kpi)")
    note(len(ids) == 10 and 'conc_100' not in ids and 'alertes_oranges' not in ids, f'Xavier : 10 KPI choisis par Kevin ({",".join(ids)})')
    note(page.locator('#v-module .kpi-etat').count() == 0 and page.locator('#v-module [data-regler]').count() == 0, 'Xavier : ni sources ni paramètres')
    capture(page, '7_tuiles_xavier')
    page.locator('#v-module .kt[data-kpi="lait_l"]').click()
    page.wait_for_selector('#v-module .kpi-graphe svg')
    note(page.locator('#v-module [data-regler]').count() == 0, 'Xavier : graphique sans bouton « Régler »')
    page.context.close()

nav_err = [e for e in erreurs if 'favicon' not in e]
if nav_err:
    print('\n'.join(nav_err))
    raise SystemExit(f'{len(nav_err)} erreur(s) console')
print(f'\n{len(ok)} OK, 0 erreur console')
srv.shutdown()
