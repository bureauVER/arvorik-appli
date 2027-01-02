"""Test navigateur du lot b de la v0.6.1 (cartes « attention santé » courtes, trois boutons, vache qui s'aggrave), appli entière
   en mode démo, téléphone 390 × 844. Données INVENTÉES (integres.js : blocs « attention » comme les calcule SanteAttention.gs).
   Le serveur de assistant.note est la démo conforme au contrat du brief (aucun appel à l'API Anthropic).
   python3 tests/attention_playwright.py [dossier_captures]
   A. Elise, v6 ouverte : une ligne par carte (« Suspicion mammite · avant gauche · légère », retard au robot 19 h, fraîche de 6 j),
      plus de badge « attention », ni « Le robot dit », ni « premier diagnostic de Claude » ; trois boutons sur chaque vache.
   B. Note ou vocal (dictée) : réponse de Claude, la vache sort de la liste (« Vues avec une note ») ; note vide refusée.
   C. Autre « 6643 réforme, elle part lundi » : réformée, départ lundi, délai viande qui bloque le départ, sortie de la liste.
   D. Note en attente (l'API ne répond pas) : « Note gardée. Claude la relira. », la vache reste. Hors réseau : note dans la file.
   E. Vache grave : « Diagnostic obligatoire », la note reste possible ; note classée grave : températures d'abord.
   F. Vache qui s'aggrave : pas de note rapide, T° rectale ET vaginale obligatoires, puis diagnostic complet (températures
      pré-remplies) ; ensuite elle reprend le chemin normal.
   G. Kevin : la trace des notes (texte dicté, réécriture, salarié, heure). H. v6 fermée : écran v0.5 + Note ou vocal et Autre.
   Échoue s'il y a une erreur dans la console. """
import json, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'attention_captures'
CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
DICTEE = """window.SpeechRecognition = class { start() { setTimeout(() => { if (this.onresult) this.onresult({results: [[{transcript: 'quelques grumeaux, je la surveille'}]]}); if (this.onend) this.onend(); }, 60); } stop() {} };"""


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK    ' if c else 'ECHEC ') + m)


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        n = [0]

        def nouvelle(qui, v6):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
            ctx.add_init_script(DICTEE)
            pg = ctx.new_page()
            pg.erreurs = []
            pg.on('console', lambda m: pg.erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: pg.erreurs.append(f'pageerror: {e}'))
            pg.goto(f'{base}index.html?demo={qui}' + (f'&v6={v6}' if v6 else '') + '#m/vaches_voir')
            pg.wait_for_selector('.bv', timeout=20000)
            pg.wait_for_timeout(700)
            return ctx, pg

        def cap(pg, nom, plein=False):
            n[0] += 1
            pg.wait_for_timeout(250)
            pg.screenshot(path=str(CAPT / f'att_{n[0]:02d}_{nom}.png'), full_page=plein)
            note(pg.evaluate('document.documentElement.scrollWidth') <= 390, f'{nom} : rien ne dépasse à droite')
            note('Cet écran a un problème' not in pg.inner_text('body'), f'{nom} : écran sans erreur')

        carte = lambda pg, num: pg.locator(f'.vache.bv[data-n="{num}"]')
        liste = lambda pg: pg.evaluate("[...document.querySelectorAll('.vache.bv')].map(c => c.dataset.n)")

        def relire(pg):
            pg.evaluate("location.hash = 'accueil'"); pg.wait_for_timeout(500)
            pg.evaluate("location.hash = 'm/vaches_voir'"); pg.wait_for_selector('.bv', timeout=8000); pg.wait_for_timeout(600)

        def ecrire_note(pg, num, quoi, texte=None, dicter=False):
            carte(pg, num).locator(f'[data-act={quoi}]').click()
            pg.wait_for_selector(f'.vache.bv[data-n="{num}"] .bv-note', timeout=4000)
            if dicter:
                carte(pg, num).locator('[data-dicter]').click(); pg.wait_for_timeout(400)
            if texte is not None:
                carte(pg, num).locator('.bv-note textarea').fill(texte)
            carte(pg, num).locator('[data-envoyer]').click()
            pg.wait_for_timeout(700)
            return carte(pg, num).inner_text()

        # ---------------- A. la liste, v6 ouverte (Elise) ----------------
        ctx, pg = nouvelle('Elise', 'tous')
        cap(pg, 'liste_v6', plein=True)
        t = carte(pg, '3987').inner_text()
        note(carte(pg, '3987').locator('.bv-att').inner_text() == 'On pense à : Mammite possible, avant gauche' and carte(pg, '3987').locator('.bv-ligne').count() == 0, f'3987 : « On pense à : Mammite possible, avant gauche », sans ligne en double')
        note('attention 18' not in t and 'Le robot dit' not in t and 'Piste' not in t, '3987 : plus de niveau d\'attention, plus d\'alerte du robot en double')
        note('Premier diagnostic de Claude' not in pg.inner_text('main'), 'plus de « Premier diagnostic de Claude »')
        note(carte(pg, '6592').locator('.bv-att').inner_text().startswith('On pense à : ') and carte(pg, '6592').locator('.bv-ligne').inner_text() == 'Chute de lait due au retard au robot (19 h). La ramener.', '6592 : « Chute de lait due au retard au robot (19 h). La ramener. »')
        note(carte(pg, '6465').locator('.bv-ligne').inner_text().startswith('Fraîche vêlée (6 j) · ingestion à 64 % des fraîches saines'), '6465 : fraîche vêlée, comparée aux fraîches saines, BHB à date fixe')
        trois = pg.evaluate("""[...document.querySelectorAll('.vache.bv')].filter(c => !/veau|contrôle J/i.test(c.querySelector('.mut') ? c.querySelector('.mut').textContent : '') && c.querySelector('.bv3'))
            .map(c => [c.dataset.n, ['diag', 'note', 'autre'].filter(a => c.querySelector('.bv3 [data-act=' + a + ']')).length, !!c.querySelector('[data-act=court]')])""")
        sans_aggr = [x for x in trois if x[0] not in ('7002', '6611')]
        note(len(sans_aggr) >= 7 and all(x[1] == 3 or (x[2] and x[1] == 2) for x in sans_aggr), f'trois boutons [Diagnostic] [Note ou vocal] [Autre] sur chaque vache ({sans_aggr})')
        h = pg.evaluate("[...document.querySelectorAll('.bv3 .btn')].map(b => b.getBoundingClientRect().height)")
        note(bool(h) and min(h) >= 52, f'gros boutons (52 px au moins : {min(h) if h else 0:.0f})')
        note(pg.locator('.vache.bv').first.get_attribute('data-n') == '7002' or liste(pg)[:2].count('7002') == 1, 'la vache qui s\'aggrave en premier')

        # champ « assistant » du lot e (sans état des cartes) : alertes coupées → hors liste ; diagnostic obligatoire → températures
        note('6610' not in liste(pg) and '6610' in (pg.locator('.bv-vues').text_content() or ''), '6610 réformée, alertes coupées (lot e) : hors de la liste « attention »')
        note(carte(pg, '6611').locator('[data-act=temps]').count() == 1 and carte(pg, '6611').locator('[data-act=note]').count() == 0, '6611 note grave (lot e) : températures puis diagnostic')

        # ---------------- E. vache grave (7001) ----------------
        c7001 = carte(pg, '7001')
        note(c7001.locator('.bv-att.grave').inner_text() == 'On pense à : Mammite possible, arrière droit' and c7001.locator('.bv-ligne').inner_text() == 'Suspicion mammite · arrière droit · grave' and 'bv-grave' in (c7001.get_attribute('class') or ''), '7001 : « … · grave » en rouge')
        note(c7001.locator('[data-act=diag]').inner_text() == 'Commencer' and c7001.get_attribute('data-g') == 'urgences' and c7001.locator('[data-act=note]').count() == 1, '7001 grave : en « Urgences », « Commencer », la note reste possible')
        t = ecrire_note(pg, '7001', 'note', 'quartier dur, je préviens')
        note('Note prise' in t and c7001.locator('[data-act=diag]').count() == 1, '7001 grave + note : la note est prise, le diagnostic reste obligatoire')
        relire(pg)
        note('7001' in liste(pg), '7001 grave : la note ne la sort pas de la liste')

        # ---------------- B. Note ou vocal (dictée) sur la 3987 ----------------
        t = ecrire_note(pg, '3987', 'note', None)
        note('Écris ou dis ta note' in t, 'note vide : « Écris ou dis ta note. »')
        carte(pg, '3987').locator('[data-dicter]').click(); pg.wait_for_timeout(400)
        note(carte(pg, '3987').locator('.bv-note textarea').input_value() == 'quelques grumeaux, je la surveille', 'dictée (micro du téléphone) : le texte arrive dans la note')
        cap(pg, 'note_dictee')
        carte(pg, '3987').locator('[data-envoyer]').click(); pg.wait_for_timeout(700)
        t = carte(pg, '3987').inner_text()
        note('Note prise : à surveiller.' in t and 'Claude a noté' in t and carte(pg, '3987').locator('.bv3').count() == 0, 'réponse de Claude affichée, plus de boutons (vue avec une note)')
        cap(pg, 'note_reponse')
        relire(pg)
        note('3987' not in liste(pg) and '3987' in (pg.locator('.bv-vues').text_content() or ''), '3987 vue avec une note : hors de la liste, dans « Vues avec une note »')

        # ---------------- C. Autre « 6643 réforme, elle part lundi » ----------------
        t = ecrire_note(pg, '6643', 'autre', '6643 réforme, elle part lundi')
        cap(pg, 'autre_reforme')
        note('Notée réformée' in t and 'lundi' in t and 'Diagnostic arrêté, alertes coupées' in t, 'Autre : réformée, départ lundi, alertes coupées, diagnostic arrêté')
        note(carte(pg, '6643').locator('.bv-viande').count() == 1 and 'ne peut pas partir avant' in carte(pg, '6643').locator('.bv-viande').inner_text(), 'Autre : le délai viande bloque le départ (alerte rouge)')
        relire(pg)
        v = pg.locator('.bv-vues').text_content() or ''
        note('6643' not in liste(pg) and '6643' in v and 'réformée, part lundi' in v, f'6643 sortie de la liste : réformée, part lundi')

        # ---------------- D. note en attente (l'API ne répond pas), puis hors réseau ----------------
        pg.evaluate("sessionStorage.setItem('arvorik_demo_api', 'panne')")
        t = ecrire_note(pg, '6465', 'note', 'elle mange un peu moins')
        note('Note gardée. Claude la relira.' in t, 'API en panne : « Note gardée. Claude la relira. »')
        relire(pg)
        note('6465' in liste(pg) and 'Note gardée' in carte(pg, '6465').inner_text() and carte(pg, '6465').locator('[data-act=note]').count() == 1, 'note en attente : la vache reste, rien n\'est bloqué')
        pg.evaluate("sessionStorage.removeItem('arvorik_demo_api')")
        ctx.set_offline(True)
        t = ecrire_note(pg, '6465', 'note', 'toujours un peu moins')
        note('Pas de réseau : note gardée' in t, 'hors réseau : la note part dans la file (« Pas de réseau : note gardée… »)')
        ctx.set_offline(False); pg.wait_for_timeout(800)
        pg.evaluate("sessionStorage.setItem('arvorik_demo_api', 'panne')")
        t = ecrire_note(pg, '3810', 'note', 'elle est couchée')
        note('diagnostic obligatoire' in t.lower() and 'Note gardée. Claude la relira.' in t and carte(pg, '3810').locator('[data-temps]').count() == 1,
             'API en panne mais mots graves (« couchée ») : traitée comme grave, températures d\'abord')
        pg.evaluate("sessionStorage.removeItem('arvorik_demo_api')")
        t = ecrire_note(pg, '6465', 'autre', 'réforme, elle part vendredi')
        note('Viande interdite' in t and 'vendredi' in t, 'Autre : délai viande « jamais » → « Viande interdite… » (pas de date inventée)')
        relire(pg)

        # ---------------- E bis. note classée grave par Claude ----------------
        t = ecrire_note(pg, '6592', 'note', 'elle est couchée et ne mange plus')
        note('Grave : diagnostic obligatoire' in t and carte(pg, '6592').locator('[data-temps]').count() == 1, 'note « grave » : diagnostic obligatoire, températures d\'abord')
        carte(pg, '6592').locator('[data-temps]').click(); pg.wait_for_timeout(300)
        note(carte(pg, '6592').locator('.bv-temps').count() == 1, 'note grave → écran des températures')
        relire(pg)
        c = carte(pg, '6592')
        note(c.locator('[data-act=temps]').count() == 1 and c.locator('[data-act=note]').count() == 0, 'liste relue : 6592 sans note rapide, « Températures puis diagnostic »')

        # ---------------- F. vache qui s'aggrave (7002) ----------------
        c = carte(pg, '7002')
        t = c.inner_text()
        note("S'aggrave depuis la note" in t and 'lait à 62 % de sa normale' in t and c.locator('[data-act=note]').count() == 0 and c.locator('[data-act=autre]').count() == 0,
             '7002 s\'aggrave : raisons écrites, pas de note rapide')
        cap(pg, 'aggrave')
        c.locator('[data-act=temps]').click(); pg.wait_for_selector('.vache.bv[data-n="7002"] .bv-temps', timeout=4000)
        c.locator('[data-continuer]').click(); pg.wait_for_timeout(200)
        note('rectale ET vaginale' in c.inner_text(), 'températures vides : les deux obligatoires')
        c.locator('[data-t=rectale]').fill('39,8'); c.locator('[data-continuer]').click(); pg.wait_for_timeout(200)
        note('rectale ET vaginale' in c.inner_text(), 'seulement la rectale : refusé')
        c.locator('[data-t=vaginale]').fill('44,5'); c.locator('[data-continuer]').click(); pg.wait_for_timeout(200)
        note('entre 35 et 43' in c.inner_text(), 'vaginale 44,5 °C : refusée')
        c.locator('[data-t=vaginale]').fill('39,6'); cap(pg, 'temperatures')
        c.locator('[data-continuer]').click()
        pg.wait_for_selector('.s6', timeout=8000); pg.wait_for_timeout(600)
        d = pg.evaluate("(() => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('arvorik_s6_session_') && k.includes('7002')) return (JSON.parse(localStorage.getItem(k)) || {}).D || null; } return null; })()")
        note(bool(d) and (d.get('temps0') or {}).get('temperature_rectale') == 39.8 and (d.get('temps0') or {}).get('temperature_vaginale') == 39.6, 'diagnostic complet ouvert, températures gardées pour l\'arbre')
        cap(pg, 'diag_apres_temperatures')
        relire(pg)
        c = carte(pg, '7002')
        note(c.locator('[data-act=note]').count() == 1 and 'T° rectale 39,8 °C' in c.inner_text(), 'après les températures : chemin normal, températures écrites sur la carte')
        note(not pg.erreurs, 'Elise : aucune erreur dans la console ' + str(pg.erreurs[:3]))
        ctx.close()

        # ---------------- G. Kevin : la trace des notes ----------------
        ctx, pg = nouvelle('Kevin', 'tous')
        c = carte(pg, '7002')
        # santé 2 (demande de Kevin) : la note une seule fois, réécrite ; le texte dicté à ouvrir, sans doublon
        tr = c.locator('.bv-dicte')
        note(tr.count() == 1 and c.inner_text().count('Grumeaux légers') == 1 and "un peu de grumeaux à l'avant droit" not in c.inner_text(), 'Kevin : la réécriture une seule fois ; le texte dicté fermé')
        tr.locator('summary').click(); pg.wait_for_timeout(200)
        t = c.inner_text()
        note('Elise' in t and 'Texte dicté' in t and t.count("un peu de grumeaux à l'avant droit") == 1 and t.count('Grumeaux légers') == 1, 'trace : salarié, heure, texte dicté, réécriture de Claude, chacun une fois')
        pg.locator('.bv-vues > summary').click(); pg.wait_for_timeout(200)
        note('Matteo' in pg.locator('.bv-vues').inner_text() and pg.locator('.bv-vues .bv-dicte').count() >= 1, 'Kevin : texte d\'origine des vaches vues avec une note')
        cap(pg, 'kevin_trace', plein=True)
        note(not pg.erreurs, 'Kevin : aucune erreur dans la console ' + str(pg.erreurs[:3]))
        ctx.close()
        ctx, pg = nouvelle('Elise', 'tous')
        note(carte(pg, '7002').locator('.bv-trace, .bv-dicte').count() == 0, 'Elise (salariée) : pas la trace des notes')
        ctx.close()

        # ---------------- H. v6 fermée : écran v0.5 gardé + Note ou vocal et Autre ----------------
        ctx, pg = nouvelle('Elise', None)
        c = carte(pg, '3602')
        t = c.inner_text()
        note('Premier diagnostic de Claude' in t and c.locator('[data-act=diag]').inner_text() == 'Commencer' and c.locator('[data-act=note]').count() == 1 and c.locator('[data-act=autre]').count() == 1,
             'v6 fermée : l\'écran v0.5 garde son contenu, « Commencer », + Note ou vocal et Autre')
        t = ecrire_note(pg, '3602', 'note', 'elle va mieux, debout')
        note('Note prise' in t, 'v6 fermée : la note marche aussi')
        cap(pg, 'v05_note')
        c = carte(pg, '7002')
        note(c.locator('[data-act=temps]').count() == 1 and c.locator('[data-act=note]').count() == 0, 'v6 fermée : la vache qui s\'aggrave demande aussi les températures d\'abord')
        c.locator('[data-act=temps]').click(); pg.wait_for_selector('.vache.bv[data-n="7002"] .bv-temps', timeout=4000)
        c.locator('[data-t=rectale]').fill('39,2'); c.locator('[data-t=vaginale]').fill('39,0'); c.locator('[data-continuer]').click()
        pg.wait_for_selector('.sante-diag', timeout=8000); pg.wait_for_timeout(400)
        note(pg.locator('[data-dcle=T_RECT]').input_value() == '39,2' and pg.locator('[data-dcle=T_VAG]').input_value() == '39', 'v0.5 : diagnostic guidé avec les deux températures déjà remplies')
        note(not pg.erreurs, 'v6 fermée : aucune erreur dans la console ' + str(pg.erreurs[:3]))
        ctx.close()
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    for m in ko:
        print('ECHEC ' + m)
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
