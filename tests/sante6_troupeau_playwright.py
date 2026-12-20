"""v0.6.0 (lot 7) – « Santé du troupeau » et socle de la santé v6, appli entière en mode démo, téléphone 390 × 844.
   python3 tests/sante6_troupeau_playwright.py [dossier_captures]
   1. Kevin : l'écran ne montre que l'orange et le rouge, rouge d'abord ; « Mammites cliniques (exemple) » → bouton
      « Suivre la fiche T-7.1 » (64 px au moins, pleine largeur) qui ouvre la fiche dans l'écran Santé (#m/sante) ;
      en bas, replié : « Toutes les fiches » et, pour Kevin, les déclencheurs sans seuil / sans donnée.
   2. Rien d'orange ni de rouge : « Rien à signaler au passage de 13 h », rien d'autre.
   3. Ma journée : l'alerte rouge du troupeau, « Voir » ouvre l'écran sur cette alerte.
   4. Qui voit quoi (propriété ouvertPour lue avant « Kevin voit tout ») : salarié en temps 1 : ni troupeau ni direction ;
      salarié en temps 2 (« tous ») : troupeau, jamais « Santé · à régler » ; Xavier (salarié, direction) : les deux ;
      « non » : fermé pour tout le monde, Kevin compris.
   Échoue s'il y a une erreur dans la console. Un fichier du noyau santé v6 (autre lot) pas encore livré ou coupé est remplacé
   par un fichier vide pendant le test, et c'est écrit à l'écran du test (« bouchon »). Données de démo inventées. """
import json, pathlib, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

RACINE = pathlib.Path(__file__).resolve().parent.parent
CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / "troupeau_captures"
CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK   ' if c else 'ECHEC ') + m)


def fichier_pret(rel):
    """fichier JS présent et sans erreur de syntaxe (node --check)"""
    f = RACINE / rel
    if not f.exists():
        return False
    return subprocess.run(['node', '--check', str(f)], capture_output=True).returncode == 0


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    noyau = [f'sante6/{n}.js' for n in ['contrat', 'moteur', 'horizon', 'doses', 'controles', 'paquet', 'demo']] + ['modules/sante6.js']
    bouchons = [rel for rel in noyau if not fichier_pret(rel)] + [rel for rel in ['modules/sante6.css'] if not (RACINE / rel).exists()]
    for rel in bouchons:
        print('BOUCHON ' + rel + ' (autre lot, pas encore prêt) : remplacé par un fichier vide pendant ce test')
    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        erreurs, n = [], [0]

        def contexte(reglages=None):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
            for rel in bouchons:
                ctx.route('**/' + rel, lambda r, css=rel.endswith('.css'): r.fulfill(content_type='text/css' if css else 'application/javascript', body='/* bouchon de test */'))
            # démo : la v6 reste fermée tant que le réglage n'est pas posé (règle de modules/sante6.js) : on pose ici le défaut du contrat
            if reglages is None:
                reglages = {'sante.v6.ouvert_pour': 'Kevin ; Xavier'}
            if reglages is not None:
                ctx.add_init_script('try { sessionStorage.setItem("arvorik_demo", %s); } catch (e) {}' % json.dumps(json.dumps({'reglages': reglages})))
            page = ctx.new_page()
            page.on('console', lambda m: erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
            page.on('pageerror', lambda e: erreurs.append(f'pageerror: {e}'))
            page.on('response', lambda r: erreurs.append(f'fichier absent : {r.url}') if r.status == 404 and '/favicon' not in r.url else None)
            return ctx, page

        def ouvrir(page, qui, h='accueil'):
            page.goto(f'{base}index.html?demo={qui}#{h}')
            page.wait_for_selector('#v-accueil:not(.hide), #v-module:not(.hide)', timeout=15000)
            page.wait_for_timeout(900)

        def cap(page, nom):
            n[0] += 1
            page.wait_for_timeout(400)
            page.screenshot(path=str(CAPT / f'{n[0]:02d}_{nom}.png'), full_page=True)
            note(page.evaluate('document.documentElement.scrollWidth') <= 390, f'{nom} : rien ne dépasse à droite')
            note('Cet écran a un problème' not in page.inner_text('body'), f'{nom} : écran sans erreur')

        menu = lambda page: page.evaluate("ARVORIK.socle.visibles()")      # écrans visibles par la personne (ce que montre le menu)

        # ---------- 1. Kevin : l'écran ----------
        ctx, page = contexte()
        ouvrir(page, 'Kevin', 'm/troupeau')
        page.wait_for_selector('.st-alerte, .st-rien', timeout=10000)
        txt = page.inner_text('#v-module')
        cartes = page.locator('.st-alerte')
        note(cartes.count() == 2, f'Kevin : 2 alertes (rouge et orange de la démo) ({cartes.count()})')
        note('Mammites cliniques (exemple)' in cartes.nth(0).inner_text() and 'Rouge' in cartes.nth(0).inner_text(), 'rouge d\'abord : « Mammites cliniques (exemple) »')
        note('Seuil de l\'exemple' in cartes.nth(0).inner_text() and '5 vache' in cartes.nth(0).inner_text(), 'l\'alerte dit pourquoi : le chiffre et le seuil (démo : seuil de l\'exemple, jamais « écrit dans la fiche »)')
        b = page.locator('.st-alerte .st-suivre').first
        bb = b.bounding_box()
        note(b.inner_text().strip() == 'Suivre la fiche T-7.1', f'un seul bouton par alerte : « {b.inner_text().strip()} »')
        note(bb and bb['height'] >= 64 and bb['width'] >= 300, f'bouton de la fiche : 64 px de haut au moins, pleine largeur ({bb and round(bb["height"])} × {bb and round(bb["width"])})')
        note(page.locator('.st-alerte .btn').count() == 2, 'un seul bouton par alerte (2 alertes, 2 boutons)')
        note('Toutes les fiches' in txt and 'Pour Kevin : sans seuil' in txt, 'en bas, replié : « Toutes les fiches » et, pour Kevin, sans seuil / sans donnée')
        note(not page.locator('details.st-fiches').get_attribute('open'), '« Toutes les fiches » est replié')
        note('JAUNE' not in txt and 'à tarir' not in txt, 'les routines (rappels de Ma journée) ne sont pas sur l\'écran')
        cap(page, 'troupeau_kevin')
        # la tuile et le sous-onglet du groupe Santé
        page.evaluate("location.hash = 'sante'"); page.wait_for_timeout(900)
        sous = page.locator('#sousNav:not(.hide) button').all_inner_texts()
        note('Santé du troupeau' in sous and 'Santé · à régler' in sous, f'groupe Santé de Kevin : « Santé du troupeau » et « Santé · à régler » ({sous})')
        # suivre la fiche : ouvre l'écran Santé avec la fiche T-7.1
        page.evaluate("location.hash = 'm/troupeau'"); page.wait_for_selector('.st-suivre', timeout=8000)
        page.locator('.st-suivre').first.click(); page.wait_for_timeout(1200)
        note(page.evaluate('location.hash') == '#m/sante', f'« Suivre la fiche T-7.1 » ouvre l\'écran Santé ({page.evaluate("location.hash")})')
        pret = page.evaluate("!!(window.ARVORIK && ARVORIK.sante6 && ARVORIK.sante6.moteur && typeof ARVORIK.sante6.rendre === 'function')")
        if pret:
            note('T-7.1' in page.inner_text('#v-module') or 'mammites' in page.inner_text('#v-module').lower(), 'la fiche T-7.1 s\'affiche dans le joueur d\'arbre')
            cap(page, 'fiche_T71')
        else:
            print('NOTE fiche T-7.1 : joueur d\'arbre (lots 1 et 6) pas encore prêt : seule l\'ouverture de l\'écran Santé est vérifiée')
        # rien à signaler
        page.evaluate("ARVORIK.modules.troupeau._demo.calme = true; location.hash = 'accueil'"); page.wait_for_timeout(500)
        page.evaluate("location.hash = 'm/troupeau'"); page.wait_for_selector('.st-rien', timeout=8000)
        t2 = page.inner_text('#v-module')
        note('Rien à signaler au passage de 13 h' in t2.replace('\n', ' ') and page.locator('.st-alerte').count() == 0, 'rien d\'orange ni de rouge : « Rien à signaler au passage de 13 h »')
        cap(page, 'troupeau_rien')
        page.evaluate("ARVORIK.modules.troupeau._demo.calme = false")
        # Ma journée : l'alerte rouge, « Voir » ouvre l'écran sur cette alerte
        page.evaluate("location.hash = 'accueil'"); page.wait_for_timeout(2500)
        acc = page.inner_text('#v-accueil')
        note('Santé du troupeau : Mammites' in acc, 'Ma journée : l\'alerte rouge du troupeau')
        lien = page.locator('[data-lien^="troupeau?alerte="]')
        if lien.count():
            lien.first.click(); page.wait_for_selector('.st-vise', timeout=8000)
            note('Mammites' in page.locator('.st-vise').inner_text(), 'Ma journée › Voir : l\'écran s\'ouvre sur cette alerte (mise en avant)')
        else:
            note(False, 'Ma journée : bouton « Voir » de l\'alerte du troupeau')
        ctx.close()

        # ---------- 2. qui voit quoi ----------
        ctx, page = contexte()
        ouvrir(page, 'Elise')
        m = menu(page)
        note('troupeau' not in m and 'sante_direction' not in m, 'Elise (salariée), temps 1 : ni « Santé du troupeau » ni « Santé · à régler »')
        page.evaluate("location.hash = 'm/troupeau'"); page.wait_for_timeout(800)
        note(page.locator('.st-alerte, .st-rien').count() == 0, 'Elise, temps 1 : l\'adresse #m/troupeau ne montre pas l\'écran')
        ctx.close()
        ctx, page = contexte({'sante.v6.ouvert_pour': 'tous'})
        ouvrir(page, 'Elise')
        m = menu(page)
        note('troupeau' in m and 'sante_direction' not in m, 'Elise, temps 2 (« tous ») : « Santé du troupeau » oui, « Santé · à régler » jamais')
        page.evaluate("location.hash = 'm/troupeau'"); page.wait_for_selector('.st-alerte', timeout=8000)
        note('Pour Kevin' not in page.inner_text('#v-module'), 'Elise : pas de liste réservée à la direction')
        cap(page, 'troupeau_elise')
        ctx.close()
        ctx, page = contexte()
        ouvrir(page, 'Xavier')
        m = menu(page)
        note('troupeau' in m and 'sante_direction' in m, 'Xavier (salarié, direction par le réglage sante.v6.direction) : les deux écrans')
        ctx.close()
        ctx, page = contexte({'sante.v6.ouvert_pour': 'non'})
        ouvrir(page, 'Kevin')
        m = menu(page)
        note('troupeau' not in m and 'sante_direction' not in m, f'« non » (retour arrière) : fermé pour tout le monde, Kevin compris ({m})')
        note('sante' in m, '« non » : l\'écran Santé (v0.5) reste')
        ctx.close()
        nav.close()

    vraies = [e for e in erreurs if 'favicon' not in e and not e.startswith('error: Failed to load resource')]   # 404 : listé par « fichier absent »
    note(not vraies, 'aucune erreur dans la console' + (' : ' + ' | '.join(vraies[:5]) if vraies else ''))
    print(f'\nsante6_troupeau_playwright : {len(ok)} OK, {len(ko)} ECHEC' + (f' ; bouchons : {", ".join(bouchons)}' if bouchons else '') + f' ; captures : {CAPT}')
    srv.shutdown()
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
