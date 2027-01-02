"""Test navigateur de l'« Accueil Arvorik » (v0.5.5) dans l'appli en mode démo (Chromium sans écran, 390 × 844 et 1280 × 900).
Vérifie : aucune erreur console ; « Arvorik » en haut à gauche ouvre l'Accueil Arvorik depuis n'importe quel écran ;
tuiles sur 2 colonnes au téléphone, plus au PC ; couleur + mot (Normal / À surveiller / Problème) ; « Hier » pour les
exports du matin, « Aujourd'hui » + 24 h pour l'appli ; tuiles « en attente de données » rangées à part ;
graphique au toucher (périodes, moyenne 7 jours, estimé en gris pointillé, bulle, tableau des valeurs) ;
v0.5.5 : on arrive sur l'Accueil en ouvrant l'appli ; alertes en haut (orange/rouge seulement), écrans, Lait, Ration (3 jours),
Santé du mois (barres par mois, repère) ; profils vaches / mélangeuse réglés par Kevin ; Xavier voit tout sans réglages ;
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

    # --- Kevin, téléphone : en ouvrant l'appli (sans lien), on arrive sur l'Accueil Arvorik
    page = ouvrir('Kevin', hash='')
    page.wait_for_selector('#v-module .kt')
    note(page.evaluate('location.hash') == '#m/kpi', "à l'ouverture de l'appli : Accueil Arvorik (#m/kpi)")
    titres = page.evaluate("[...document.querySelectorAll('#v-module h3.kpi-g')].map(h => h.firstChild.textContent.trim())")
    # lot 2, décision de Kevin (01/01) : l'accueil n'a que les KPI, plus de bloc « Écrans »
    note(titres[:4] == ['À surveiller', 'Lait', 'Ration', 'Santé du mois'], f'ordre : alertes en haut, lait, ration, santé du mois, sans « Écrans » ({titres})')
    premiers = page.evaluate("[...document.querySelectorAll('#v-module .kpi-grille')][0].querySelectorAll('.kt').length")
    vertes = page.evaluate("[...document.querySelectorAll('#v-module .kpi-grille')][0].querySelectorAll('.kt-vert,.kt-neutre,.kt-vide').length")
    note(premiers >= 1 and vertes == 0, f'« À surveiller » : seulement orange ou rouge ({premiers} tuiles)')
    cols = page.evaluate("getComputedStyle(document.querySelector('#v-module .kpi-grille')).gridTemplateColumns.split(' ').length")
    note(cols == 2, f'téléphone : tuiles sur 2 colonnes ({cols})')
    egout = page.locator('#v-module .kt[data-kpi="egout_l"]')
    t = egout.inner_text()
    note('hier · 7 j' in t and "(L/j)" in t, 'v0.5.9 : égout : unité entre parenthèses, « hier · 7 j »')
    note('kt-rouge' in egout.get_attribute('class') and 'Problème' in t and '↑' in t, 'égout de la démo (+70 L hier) : rouge, « Problème », flèche ↑, en haut')
    note(page.locator('#v-module .kt[data-kpi="traites_vache"]').count() == 0, 'indicateur Horizon normal (traites par vache) : pas montré')
    note(page.locator('#v-module .kt[data-kpi="vaches"]').count() == 1 and page.locator('#v-module .kt[data-kpi="veaux_pct"]').count() == 1 and page.locator('#v-module .kt[data-kpi="l7_vache"]').count() == 1, 'bloc Lait : vaches traites, lait aux veaux %, lait 7 % / vache (v0.5.9)')
    ms = page.locator('#v-module .kt[data-kpi="ms_vache"]').inner_text()
    note("3 derniers jours · 7 j d'avant" in ms.lower(), 'bloc Ration : moyenne des 3 derniers jours, comparée aux 7 jours d\'avant')
    note('objectif : 26,8' in ms, 'v0.5.6b : objectif de MS ingérée en vert sur la tuile')
    note(page.locator('#v-module .kt[data-kpi="conc_total_100"]').count() == 1 and page.locator('#v-module .kt[data-kpi="reste_conc"]').count() == 0, 'ration : concentré total pour 100 kg de lait ; reste de concentrés seulement si alerte')
    mam = page.locator('#v-module .kt[data-kpi="mammites_pct"]')
    note(any(c in mam.get_attribute('class') for c in ('kt-orange', 'kt-rouge')) and 'cas' in mam.inner_text() and 'repère' in mam.inner_text() and '(en cours)' in mam.inner_text(), 'santé du mois : mammites du mois dernier en orange/rouge, cas, mois en cours, repère')
    sg = page.evaluate("[...document.querySelectorAll('#v-module h4.kpi-sg')].map(h => h.textContent)")
    note(sg == ['Vaches', 'Veaux et vêlages', 'Traitements'], f'santé du mois rangée : {sg}')
    # lot 2 : les raccourcis vers les écrans sont remplacés par le menu
    note(page.locator('#v-module [data-aller], #v-module .tuile, #v-module .kpi-racc-l').count() == 0, 'Kevin : aucun raccourci vers les écrans sur l\'accueil (ils sont dans le menu)')
    note(page.locator('#v-module .kpi-attente summary').inner_text().startswith('En attente de données (8)'), '8 tuiles en attente (laiterie), rangées à part')
    note(page.locator('#v-module .kpi-etat').count() == 1 and 'KPI – données' in page.locator('#v-module .kpi-etat').inner_text(), 'Kevin : carte des sources')
    capture(page, '1_accueil_kevin_tel')
    avant = page.locator('#v-module .kt').count()
    page.click('#v-module [data-voirtout]')
    note(page.locator('#v-module .kt[data-kpi="traites_vache"]').count() == 1 and page.locator('#v-module .kt').count() > avant, '« Voir les indicateurs Horizon normaux » : tout apparaît')
    page.click('#v-module [data-voirtout]')

    # graphique du jour
    page.locator('#v-module .kt[data-kpi="egout_l"]').click()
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
    page.click('#v-module .kg-table summary')
    note(page.locator('#v-module .kg-table tbody tr').count() == 31, 'tableau des valeurs (31 derniers jours)')
    page.click('#v-module [data-retour]')
    page.wait_for_selector('#v-module .kpi-grille')

    # v0.5.6b : le détail derrière le chiffre (liste + pistes)
    page.locator('#v-module .kt[data-kpi="ms_vache"]').click()
    page.wait_for_selector('#v-module .kpi-det h3')
    note('Pistes' in page.locator('#v-module .kpi-det').inner_text() and page.locator('#v-module .kpi-dl').count() >= 2 and 'Objectif' in page.locator('#v-module .kpi-objtxt').inner_text(), 'MS ingérée : détail jour par jour, pistes et objectif')
    capture(page, 'detail_ms')
    page.click('#v-module [data-retour]'); page.wait_for_selector('#v-module .kpi-grille')

    # graphique du mois (barres)
    page.locator('#v-module .kt[data-kpi="mammites_pct"]').click()
    page.wait_for_selector('#v-module .kpi-graphe-mois svg')
    note(page.locator('#v-module .kg-bar').count() == 13 and page.locator('#v-module .kg-bar-cours').count() == 1, 'santé du mois : 12 mois + le mois en cours (plus clair)')
    note(page.locator('#v-module .kg-rep').count() == 1 and 'Repère' in page.locator('#v-module .kg-leg').inner_text(), 'repère tireté, dans la légende')
    page.evaluate("document.querySelector('#v-module .kg-boite').scrollIntoView({block: 'center'})")
    box = page.locator('#v-module .kg-zone').bounding_box()
    page.mouse.move(box['x'] + box['width'] * 0.9, box['y'] + box['height'] / 2)
    page.wait_for_timeout(100)
    note('cas' in page.locator('#v-module .kg-info').inner_text(), 'bulle du mois : valeur et nombre de cas')
    capture(page, '3_graphique_mois')
    page.click('#v-module [data-periode="tout"]')
    note(page.locator('#v-module .kg-bar').count() >= 24 and 'janv. 24' in page.locator('#v-module svg').inner_html(), 'santé du mois depuis 2024')
    page.click('#v-module [data-retour]')
    page.wait_for_selector('#v-module .kpi-grille')

    # paramètres : seuils + ce que voient les salariés aux vaches / à la mélangeuse
    page.click('#v-module .kpi-etat [data-regler]')
    page.wait_for_selector('#v-module .kr-l')
    note(page.locator('#v-module h2').first.inner_text() == 'Paramètres des tuiles', 'Kevin : « Paramètres des tuiles »')
    note(page.locator('#v-module input[data-pv]').count() == 66 and page.locator('#v-module input[data-pm]').count() == 66 and page.locator('#v-module input[data-pr]').count() == 66, 'une case « Vaches », « Mélangeuse » et « Robots » par KPI (66 : + lait 7 % / vache, − lait 7 % livré et ration validée avant 8 h, v0.5.9)')
    note(page.locator('#v-module input[data-pers="Alexis"][data-prof="melangeuse"]').is_checked() and page.locator('#v-module input[data-pers="Alexis"][data-prof="robots"]').is_checked() and not page.locator('#v-module input[data-pers="Alexis"][data-prof="vaches"]').is_checked(), 'profil de chaque salarié : Alexis = mélangeuse + robots')
    note(page.locator('#v-module input[data-s="mammites_pct"][data-k="orange"]').get_attribute('placeholder') == '2', 'seuil du mois réglable (mammites : 2 % par défaut)')
    capture(page, '4_parametres')
    page.fill('#v-module input[data-s="egout_l"][data-k="orange"]', '200')
    page.fill('#v-module input[data-s="egout_l"][data-k="rouge"]', '300')
    page.uncheck('#v-module input[data-pv="egout_lv"]')
    page.check('#v-module input[data-pm="conc_100"]')
    page.click('#v-module [data-enregistrer]')
    page.wait_for_selector('#v-module .kpi-grille')
    note(page.locator('#v-module .kt[data-kpi="egout_l"]').count() == 0, 'seuils de Kevin (orange 200 %, rouge 300 %) : égout normal, plus en haut')
    pr = page.evaluate("ARVORIK.modules.kpi.demo.tuiles({}, {aujourdhui: (d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'))(new Date()), utilisateur: {role: 'kevin'}}).reglages.profils")
    note('egout_lv' not in pr['vaches'] and 'conc_100' in pr['melangeuse'], 'profils enregistrés (vaches sans égout/vache, mélangeuse avec concentré/100 kg)')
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
    cols = page.evaluate("getComputedStyle(document.querySelectorAll('#v-module .kpi-grille')[1]).gridTemplateColumns.split(' ').length")
    note(cols >= 4, f'ordinateur : {cols} colonnes de tuiles')
    capture(page, '5_accueil_pc')
    page.locator('#v-module .kt[data-kpi="vaches"]').click()
    page.wait_for_selector('#v-module .kpi-graphe svg')
    capture(page, '6_graphique_pc')
    page.context.close()

    # --- Xavier (responsable) : voit tout, sans réglages
    page = ouvrir('Xavier', hash='')
    page.wait_for_selector('#v-module .kt')
    note(page.evaluate('location.hash') == '#m/kpi', "Xavier : arrive aussi sur l'Accueil Arvorik")
    note(page.locator('#v-module .kt[data-kpi="ms_vache"]').count() == 1 and page.locator('#v-module .kt[data-kpi="mammites_pct"]').count() == 1, 'Xavier : complet (ration et santé du mois)')
    note(page.locator('#v-module .kpi-etat').count() == 0 and page.locator('#v-module [data-regler]').count() == 0, 'Xavier : ni sources ni paramètres')
    page.click('#bMenu')                                  # 0.7.4 : « Ma journée » est dans le menu (« Refus » a pris sa place en bas)
    page.wait_for_timeout(300)
    page.click('#menuListe [data-mn="accueil"]')
    page.wait_for_timeout(300)
    # lot 2 : « Ma journée » n'a plus de tuiles d'écrans pour qui a les KPI
    note(page.locator('#journeeAccueil .jr').is_visible() and page.locator('#tuilesAccueil .tuile').count() == 0, '« Ma journée » reste à un toucher, sans tuiles d\'écrans')
    page.context.close()

    # --- Elise (aux vaches) : santé, égout, veaux, santé du mois
    page = ouvrir('Elise', hash='')
    page.wait_for_selector('#v-module .kt')
    note(page.evaluate('location.hash') == '#m/kpi', "Elise : arrive sur l'Accueil Arvorik")
    page.click('#v-module [data-voirtout]') if page.locator('#v-module [data-voirtout]').count() else None
    ids = page.evaluate("[...document.querySelectorAll('#v-module .kt')].map(b => b.dataset.kpi)")
    note('egout_pct' in ids and 'veaux_lv' in ids and 'mammites_pct' in ids and 'ms_vache' not in ids and 'conc_100' not in ids, f'Elise : profil « vaches » ({len(ids)} KPI)')
    note(page.locator('#v-module .kpi-etat').count() == 0 and page.locator('#v-module [data-regler]').count() == 0, 'Elise : ni sources ni paramètres')
    capture(page, '7_accueil_vaches')
    page.locator('#v-module .kt[data-kpi="veaux_lv"]').click()
    page.wait_for_selector('#v-module .kpi-graphe svg')
    note(page.locator('#v-module [data-regler]').count() == 0, 'Elise : graphique sans bouton « Régler »')
    page.context.close()

    # --- Alexis (mélangeuse + robots, décision de Kevin du 07/12)
    page = ouvrir('Alexis', hash='')
    page.wait_for_selector('#v-module .kt')
    page.click('#v-module [data-voirtout]') if page.locator('#v-module [data-voirtout]').count() else None
    ids = page.evaluate("[...document.querySelectorAll('#v-module .kt')].map(b => b.dataset.kpi)")
    note('ms_vache' in ids and 'robot_echecs_max' in ids and 'conc_robot_ecart' in ids and 'temps_mort_max_s' in ids and 'mammites_recidives' in ids and 'egout_pct' not in ids, f'Alexis : mélangeuse + robots ({len(ids)} KPI)')
    capture(page, '9_accueil_alexis')
    page.context.close()

    # --- Matteo (mélangeuse) : ration, refus, chargements, stocks
    page = ouvrir('Matteo', hash='')
    page.wait_for_selector('#v-module .kt')
    page.click('#v-module [data-voirtout]') if page.locator('#v-module [data-voirtout]').count() else None
    ids = page.evaluate("[...document.querySelectorAll('#v-module .kt')].map(b => b.dataset.kpi)")
    note('ms_vache' in ids and 'refus_vl' in ids and 'mammites_pct' not in ids and 'egout_pct' not in ids, f'Matteo : profil « mélangeuse » ({",".join(ids)})')
    capture(page, '8_accueil_melangeuse')
    page.context.close()

nav_err = [e for e in erreurs if 'favicon' not in e]
if nav_err:
    print('\n'.join(nav_err))
    raise SystemExit(f'{len(nav_err)} erreur(s) console')
print(f'\n{len(ok)} OK, 0 erreur console')
srv.shutdown()
