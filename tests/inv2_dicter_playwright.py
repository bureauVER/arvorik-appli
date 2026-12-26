"""« Dis ou écris » (inventaire des aliments, V2), parcours complet dans le VRAI socle, contre les VRAIS Api.gs, Assistant.gs, Lecture.gs et Stocks.gs
(faux serveur Node). Seul Claude est FAUX : le test fournit sa réponse. Ce test ne dit donc rien de la qualité du vrai Claude, ni de la dictée d'un vrai téléphone.
Usage : python3 tests/inv2_dicter_playwright.py [dossier des captures]"""
import json, os, pathlib, subprocess, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright
CAP = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_inv2'); CAP.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
def note(c, m): (ok if c else ko).append(m); print(('OK   ' if c else 'ECHEC ') + m)
def l(mots, id, nombre, unite, entame='', hauteur=''): return dict(mots=mots, id=id, nombre=nombre, unite=unite, entame=entame, hauteur=hauteur)

PHRASES = 'maïs silo 4 douze mètres, soja trois tonnes, ZeoBooster quatre sacs, orge trente tonnes, bidule du fond deux'
CLAUDE = [l('maïs silo 4 douze mètres', 'silo4', '12', 'm'), l('soja trois tonnes', 'silo8', '3', 't'), l('ZeoBooster quatre sacs', 'silo9v2', '4', 'sacs'),
          l('orge trente tonnes', 'silo_prepa', '30', 't'), l('bidule du fond deux', 'inconnu', '2', '')]

def main():
    srv = serveur(); base = 'http://127.0.0.1:%d/' % srv.server_address[1]
    env = dict(os.environ, ARVORIK_DELAI_MS='50', ARVORIK_GS_EN_PLUS='Assistant.gs,Stocks.gs,Lecture.gs')
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True, env=env)
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    execu = lambda code: json.loads(urllib.request.urlopen(api + '/executer?code=' + urllib.parse.quote(code)).read().decode())['r']
    table = lambda nom: execu('(function(){var s=SpreadsheetApp.getActive().getSheetByName("%s");return s?s.getDataRange().getValues():[]})()' % nom)
    def releves(nom='Stocks_releves'):
        t = table(nom); return [dict(zip(t[0], x)) for x in t[1:]] if t else []
    execu('(function(){PropertiesService.getScriptProperties().setProperty("ANTHROPIC_API_KEY","cle-de-test");APPELS_TEST=0;UrlFetchApp={fetch:function(){APPELS_TEST++;var c=JSON.stringify({stop_reason:"end_turn",content:[{type:"text",text:REP_TEST}],usage:{input_tokens:2000,output_tokens:300}});return {getResponseCode:function(){return 200},getContentText:function(){return c}}}};return 1})()')
    def claude(lignes): execu('(function(){REP_TEST=%s;return 1})()' % json.dumps(json.dumps({'lignes': lignes})))
    appels = lambda: execu('APPELS_TEST')
    config = 'self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.6.8", modules: ["stocks+css"], tesseract: "", kevinApiUrl: ""};' % api
    # un ancien comptage (il y a 5 jours) : orge 5 t. Dire 30 t aujourd'hui, c'est loin
    execu('(function(){var tz=stocksTz_(),j=stocksJour_(stocksAuj_(tz),-5);stocksAjouter_(STOCKS_ONGLET_RELEVES,STOCKS_ENTETES_RELEVES,[{Horodatage:new Date(Date.now()-5*864e5),Date:j,"Prénom":"Tom",id_stock:"silo_prepa",code_ferme:"A016",valeur:5,unite:"t",kg:5000,source:"tapé",mots:"",inventaire:"vieux"}]);return 1})()')
    reseau = {'ok': True, 'lent': False, 'vieux': False}; envois, err, lents = [], [], []
    def route(r):
        if not reseau['ok']: return r.abort()
        d = json.loads(r.request.post_data or '{}'); envois.append(d)
        if d.get('action') == 'lecture.texte':
            if reseau['vieux']: return r.fulfill(json={'ok': False, 'erreur': 'Action inconnue : lecture.texte'})
            if reseau['lent']: lents.append(r); return
        r.continue_()
    with sync_playwright() as p:
        nav = p.chromium.launch()
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config))
        ctx.route(api + '/exec', route)
        def page():
            q = ctx.new_page(); q.on('pageerror', lambda e: err.append(str(e)))
            q.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None); return q
        pg = page()
        L = lambda i: pg.locator(f'.stk-inv[data-id="{i}"]')
        X = lambda mots: pg.locator(f'.stk-dl:has(p:has-text("{mots}"))')
        def attendre(i, e): pg.wait_for_selector(f'.stk-inv[data-id="{i}"][data-etat="{e}"]', timeout=10000, state='attached')
        cap = lambda n, tout=False: pg.screenshot(path=str(CAP / (n + '.png')), full_page=tout)
        def dire(t, lignes=None):
            if lignes is not None: claude(lignes)
            pg.fill('#stkDit', t); pg.click('.stk-dit-voir')
        large = lambda: pg.evaluate('document.documentElement.scrollWidth <= 390')
        petits = lambda: pg.locator('.stk-dit button:visible, .stk-dit select:visible, .stk-dit input:visible, .stk-dit textarea:visible').evaluate_all('l => l.filter(b => b.getBoundingClientRect().height < 44).map(b => b.className)')
        try:
            pg.goto(base + 'index.html?cle=LEATESTANCIENLIEN01#m/stocks'); pg.wait_for_selector('.stk-onglets'); pg.wait_for_selector('.stk-silo, .stk-inv')
            pg.click('.stk-onglets [data-o="inventaire"]'); pg.wait_for_selector('#stkDit')
            note(appels() == 0 and not any(d.get('action') == 'lecture.texte' for d in envois), 'écran ouvert : aucun appel à Claude')
            bas = pg.evaluate("[document.querySelector('.stk-inv [data-f=v]').getBoundingClientRect().bottom, document.querySelector('nav').getBoundingClientRect().top]")
            note(bas[0] <= bas[1], f'la première case à la main est entière à l\'écran, au-dessus de la barre du bas, sans défiler {bas}')
            cap('01_case_vide')
            pg.click('.stk-dit-voir'); pg.wait_for_selector('.stk-dit-msg'); note("Dis ou écris d'abord" in pg.inner_text('.stk-dit') and appels() == 0, 'case vide : dit, aucun appel')

            # --- les 5 phrases de la maquette
            dire(PHRASES, CLAUDE); pg.wait_for_selector('.stk-dl')
            e = [X(m).get_attribute('data-etat') for m in ('maïs silo 4', 'soja', 'ZeoBooster', 'orge', 'bidule')]
            note(e == ['pret', 'pret', 'pret', 'orange', 'rouge'], f'5 phrases : 3 cochées, 1 orange, 1 rouge {e}')
            note('Loin du dernier inventaire' in X('orge').inner_text() and '5 000' not in X('orge').inner_text(), 'orange : « loin du dernier inventaire », sans montrer le chiffre attendu')
            note('Pas compris' in X('bidule').inner_text() and X('bidule').locator('[data-d]').count() == 0 and X('bidule').locator('select').input_value() == '', 'rouge : aucun aliment, aucun nombre proposé')
            note(pg.inner_text('.stk-dit-enr') == 'Enregistrer 3 lignes', 'le bouton dit combien de lignes partent')
            note(len(releves()) == 1 and not releves('Stocks_releves_couloirs') and not any(d.get('action') == 'stocks.inventaire' for d in envois), 'rien dans le stock tant que la personne n\'a pas touché « Enregistrer »')
            note(large() and not petits(), f'390 px : rien ne dépasse, tout fait 44 px au moins {petits()}')
            haut = pg.evaluate("[document.querySelector('.stk-dit h3').getBoundingClientRect().top, document.querySelector('header').getBoundingClientRect().bottom]"); note(haut[0] >= haut[1], f'« Voilà ce que j\'ai compris » se lit, pas caché par l\'en-tête {haut}')
            cap('02_compris'); pg.set_viewport_size({'width': 390, 'height': 1900}); cap('02_compris_entier'); pg.set_viewport_size({'width': 390, 'height': 844})
            # corriger, décocher, confirmer
            X('soja').locator('[data-d="v"]').fill('4'); note(X('soja').get_attribute('data-etat') == 'pret' and L('silo8').locator('[data-f="v"]').input_value() == '', 'nombre corrigé : la ligne reste cochée, la liste à la main n\'a pas bougé')
            X('ZeoBooster').locator('.stk-dl-ok').click(); note(pg.inner_text('.stk-dit-enr') == 'Enregistrer 2 lignes' and X('ZeoBooster').get_attribute('data-etat') == 'cote', 'décochée : ne part pas')
            X('orge').locator('.stk-dl-ok').click(); note(X('orge').get_attribute('data-etat') == 'pret', 'ligne orange : la personne confirme d\'un toucher')
            # fermée puis rouverte : la liste relue est encore là
            pg.close(); pg = page(); pg.goto(base + 'index.html#m/stocks'); pg.wait_for_selector('.stk-dl')
            note(X('soja').locator('[data-d="v"]').input_value() == '4' and X('ZeoBooster').get_attribute('data-etat') == 'cote' and X('orge').get_attribute('data-etat') == 'pret', 'page fermée puis rouverte : corrections et coches encore là, sans nouvel appel'); note(appels() == 1, 'un seul appel à Claude')
            pg.click('.stk-dit-enr')
            for i in ('silo4', 'silo8', 'silo_prepa'): attendre(i, 'parti')
            pg.wait_for_function("document.querySelectorAll('.stk-dl').length === 2")
            r = {x['id_stock']: x for x in releves()[1:]}; c = releves('Stocks_releves_couloirs')
            note(len(c) == 1 and c[0]['longueur_restante_m'] == 12 and c[0]['source'] == 'dit' and c[0]['mots'].startswith('maïs silo 4 douze mètres'), 'enregistré : silo 4, 12 m, « dit », avec les mots entendus')
            note(set(r) == {'silo8', 'silo_prepa'} and r['silo8']['valeur'] == 4 and r['silo8']['source'] == 'tapé' and r['silo_prepa']['kg'] == 30000 and r['silo_prepa']['source'] == 'dit', 'enregistré : soja corrigé à 4 t (« tapé »), orge 30 t ; ni le ZeoBooster décoché, ni le bidule')
            note('3 lignes enregistrées' in pg.inner_text('.stk-dit') and 'Il en reste 2' in pg.inner_text('.stk-dit'), 'l\'écran dit ce qui est enregistré et ce qui reste'); cap('03_enregistre')
            # la ligne rouge : la personne choisit elle-même
            X('bidule').locator('.stk-dl-al').select_option('kaolin'); note(X('bidule').get_attribute('data-etat') == 'orange' and X('bidule').locator('[data-d="v"]').input_value() == '', 'rouge, aliment choisi à la main : le nombre reste à taper')
            X('bidule').locator('[data-d="v"]').fill('2'); X('bidule').locator('[data-d="u"]').select_option('t'); note(X('bidule').get_attribute('data-etat') == 'orange', 'complétée : elle attend encore le toucher'); X('bidule').locator('.stk-dl-ok').click(); note(X('bidule').get_attribute('data-etat') == 'pret', 'puis elle est cochée')
            # J'ai fini avec du dicté pas enregistré
            pg.click('.stk-fini'); pg.wait_for_selector('.stk-fin-dit'); note('ZeoBooster quatre sacs' in pg.inner_text('.stk-fin-dit'), '« J\'ai fini » : dit ce qui est dicté et pas enregistré'); cap('04_fini_avec_dicte'); pg.click('.stk-fini-non')
            pg.click('.stk-dit-redire'); note(pg.input_value('#stkDit') == 'ZeoBooster quatre sacs, bidule du fond deux', '« Redire » : seulement ce qui n\'est pas encore enregistré')

            # --- deux silos 3
            dire('silo 3 quinze mètres', [l('silo 3 quinze mètres', 'inconnu', '15', 'm')]); pg.wait_for_selector('.stk-dl-choix'); z = X('silo 3')
            t = z.inner_text(); note(z.locator('.stk-dl-choix button').count() == 2 and 'Plémy' in t and 'Bréhand' in t and pg.locator('.stk-dit-enr').is_disabled(), 'deux silos 3 : l\'écran demande lequel, rien n\'est choisi'); cap('05_deux_silos_3')
            z.locator('[data-al="plemy3"]').click(); note(z.get_attribute('data-etat') == 'pret' and z.locator('[data-d="v"]').input_value() == '15', 'un seul toucher : Plémy, 15 m, cochée'); cap('06_silo_choisi')
            pg.click('.stk-dit-enr'); attendre('plemy3', 'parti'); note(releves('Stocks_releves_couloirs')[-1]['id_silo'] == 'plemy3', 'le silo 3 de Plémy est enregistré, pas celui de Bréhand')
            note(pg.input_value('#stkDit') == '' and '1 ligne enregistrée' in pg.inner_text('.stk-dit'), 'tout enregistré : la case redevient vide')
            # deux silos 3 ET une unité qui ne va pas ; ET une reprise
            dire('silo 3 douze tonnes', [l('silo 3 douze tonnes', 'inconnu', '12', 't')]); pg.wait_for_selector('.stk-dl-choix'); X('silo 3').locator('[data-al="silo3"]').click()
            note(X('silo 3').locator('[data-d="v"]').input_value() == '' and 'mètres' in X('silo 3').locator('.stk-dl-info').inner_text() and pg.locator('.stk-dit-enr').is_disabled(), '« silo 3 douze tonnes » : jamais 12 mètres, le nombre est à taper'); pg.click('.stk-dit-redire')
            dire('silo 3 deux mètres euh non trois mètres', [l('silo 3 deux mètres euh non trois mètres', 'inconnu', '3', 'm')]); pg.wait_for_selector('.stk-dl-choix'); X('silo 3').locator('[data-al="silo3"]').click()
            note(X('silo 3').get_attribute('data-etat') == 'orange' and "Tu t'es repris" in X('silo 3').inner_text(), 'deux silos et une reprise : choisir ne suffit pas, le doute reste dit'); pg.click('.stk-dit-redire')
            # deux lectures possibles du même nombre ; un mouvement n'est jamais vert
            dire('kaolin quatre mille cinq kilos, on a reçu trois tonnes de soja', [l('kaolin quatre mille cinq kilos', 'kaolin', '4005', 'kg'), l('on a reçu trois tonnes de soja', 'silo8', '3', 't')]); pg.wait_for_selector('.stk-dl-deux')
            note([X(m).get_attribute('data-etat') for m in ('kaolin', 'soja')] == ['orange', 'orange'] and pg.locator('.stk-dit-enr').is_disabled() and 'Est-ce bien ce qui RESTE' in X('soja').inner_text(), '« reçu trois tonnes » : orange, « est-ce bien ce qui RESTE ? »')
            note([t.replace('\u202f', ' ').replace('\xa0', ' ') for t in X('kaolin').locator('.stk-dl-deux button').all_inner_texts()] == ['4 005 kg', '4 500 kg'] and not petits() and large(), '« quatre mille cinq » : les deux lectures en gros boutons'); X('kaolin').scroll_into_view_if_needed(); cap('11_deux_lectures')
            X('kaolin').locator('[data-lu="4500"]').click(); note(X('kaolin').get_attribute('data-etat') == 'pret' and X('kaolin').locator('[data-d="v"]').input_value() == '4500', 'un toucher sur 4 500 : la ligne est cochée'); pg.click('.stk-dit-redire')
            # déjà compté dans la liste
            dire('soja six tonnes', [l('soja six tonnes', 'silo8', '6', 't')]); pg.wait_for_selector('.stk-dl'); note(X('soja').get_attribute('data-etat') == 'orange' and 'Déjà compté dans la liste : 4 tonnes' in X('soja').inner_text(), 'aliment déjà compté : orange, « cette ligne le remplace »'); pg.click('.stk-dit-redire')

            # --- mélangeuse
            n = appels(); dire('soja 650 kilos dans la mélangeuse'); pg.wait_for_selector('.stk-dit-msg.b'); note('se prend en photo' in pg.inner_text('.stk-dit-msg') and appels() == n and pg.locator('.stk-dl').count() == 0, 'poids de mélangeuse : refusé, phrase claire, Claude pas appelé'); cap('07_melangeuse')

            # --- sans réseau
            reseau['ok'] = False; avant = len(releves()); dire('kaolin deux tonnes'); pg.wait_for_selector('.stk-dit-msg:has-text("Pas de réseau")')
            note('Coche à la main' in pg.inner_text('.stk-dit-msg') and pg.input_value('#stkDit') == 'kaolin deux tonnes', 'sans réseau : « Pas de réseau. Coche à la main », le texte reste'); cap('08_sans_reseau')
            L('kaolin').locator('[data-f="v"]').fill('2'); L('kaolin').locator('[data-f="u"]').select_option('t'); L('kaolin').locator('.stk-coche').click(); attendre('kaolin', 'garde'); note(True, 'sans réseau : la liste à la main marche tout de suite')
            pg.close(); pg = page(); pg.goto(base + 'index.html#m/stocks'); pg.wait_for_selector('#stkDit', timeout=20000); note(pg.input_value('#stkDit') == 'kaolin deux tonnes', 'sans réseau, page rouverte : le texte dicté est encore là')
            reseau['ok'] = True; pg.evaluate("window.dispatchEvent(new Event('online'))"); attendre('kaolin', 'parti'); note(len(releves()) == avant + 1, 'le réseau revient : la ligne cochée part, le texte dicté ne part jamais tout seul')

            # --- réponse lente : 15 s, puis la liste à la main ; la réponse en retard est ignorée
            reseau['lent'] = True; claude([l('foin de RGI sept bottes', 'foin_rgi', '7', 'bottes')]); t0 = time.time(); dire('foin de RGI sept bottes'); pg.wait_for_selector('.stk-dit-voir[disabled]'); cap('09_je_lis')
            case = L('silo_atelier').locator('[data-f="v"]'); case.scroll_into_view_if_needed(); case.fill('1'); y0 = case.evaluate('e => e.getBoundingClientRect().top')
            pg.wait_for_selector('.stk-dit-msg:has-text("Pas de réponse")', timeout=20000); d = time.time() - t0; pg.wait_for_timeout(300)
            note(14.5 < d < 18, f'réponse lente : au bout de 15 s, « Pas de réponse. Coche à la main » ({d:.1f} s)')
            note(abs(case.evaluate('e => e.getBoundingClientRect().top') - y0) < 3 and pg.evaluate("document.activeElement.dataset.f") == 'v' and case.input_value() == '1' and pg.input_value('#stkDit') == 'foin de RGI sept bottes', 'pendant ce temps on tape dans la liste : la ligne ne bouge pas, le texte dicté reste')
            for r_ in lents: r_.continue_()
            pg.wait_for_timeout(800); note(pg.locator('.stk-dl').count() == 0, 'la réponse arrivée trop tard est ignorée')
            # réponse qui arrive pendant qu'on tape dans la liste
            lents.clear(); pg.click('.stk-dit-voir'); pg.wait_for_timeout(500); case.scroll_into_view_if_needed(); case.click(); y0 = case.evaluate('e => e.getBoundingClientRect().top'); lents[0].continue_(); pg.wait_for_selector('.stk-dl', state='attached'); pg.wait_for_timeout(400)
            note(abs(case.evaluate('e => e.getBoundingClientRect().top') - y0) < 3 and pg.evaluate("document.activeElement.dataset.f") == 'v', 'réponse arrivée pendant qu\'on tape dans la liste : rien ne bouge sous le doigt'); reseau['lent'] = False; case.fill('')
            # un autre jour : les nombres dictés ne valent plus
            pg.evaluate("""() => { const k = Object.keys(localStorage).find(k => k.startsWith('arvorik_stocks_inv_')), b = JSON.parse(localStorage.getItem(k)); b.dit.jour = '2020-01-01'; localStorage.setItem(k, JSON.stringify(b)); }"""); pg.reload(); pg.wait_for_selector('#stkDit')
            note('pas enregistré' in pg.inner_text('.stk-dit-msg') and pg.locator('.stk-dl').count() == 0 and pg.input_value('#stkDit') == 'foin de RGI sept bottes', 'dicté un autre jour : redevient un texte à vérifier, pas une ligne cochée')
            # ordre caché dans le texte (affiché tel quel, jamais exécuté)
            dire('<img src=x onerror=alert(1)> soja trois tonnes', [l('soja trois tonnes', 'silo8', '3', 't')]); pg.wait_for_selector('.stk-dl'); note(pg.locator('.stk-dit img').count() == 0, 'texte bizarre : affiché comme du texte'); pg.click('.stk-dit-redire')
            # serveur pas encore à jour, puis lecture coupée par Kevin
            pg.fill('#stkDit', 'soja trois tonnes'); reseau['vieux'] = True; pg.click('.stk-dit-voir'); pg.wait_for_selector('.stk-dit-msg'); note("pas encore prête" in pg.inner_text('.stk-dit-msg') and pg.input_value('#stkDit') == 'soja trois tonnes', 'serveur pas à jour : dit, le texte reste'); reseau['vieux'] = False
            pg.fill('#stkDit', ''); execu('(function(){ecrireReglageApi_({prenom:"Kevin",role:"kevin"},"lecture.active","non","","stocks");return 1})()'); pg.reload(); pg.wait_for_selector('.stk-inv'); pg.wait_for_timeout(800)
            pg.reload(); pg.wait_for_selector('.stk-inv'); note(pg.locator('#stkDit').count() == 0, 'réglage lecture.active = non : l\'écran de la V1, sans la case')

            # --- le coût, vu par Kevin
            k = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); k.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config)); q = k.new_page(); q.on('pageerror', lambda e: err.append(str(e)))
            q.goto(base + 'index.html?cle=KEVINTESTANCIENLIEN1#appli'); q.wait_for_selector('.cout-lecture'); t = q.inner_text('#infoCout'); na = appels()
            note('Dictées et photos lues ce mois-ci' in t and '20 $' in t and f"Dictées d'inventaire lues\n{na}" in t and 'Notes lues par Claude\n0' in t, f'Kevin voit le coût du mois et {na} dictées, séparées des notes'); q.locator('#infoCout').screenshot(path=str(CAP / '10_cout_kevin.png')); k.close()
            note(all('_ecriture' not in d and '_id' not in d for d in envois if d.get('action') == 'lecture.texte'), 'la lecture n\'est jamais une écriture, ni dans la file')
            note(not err, 'aucune erreur console' + (' : ' + ' | '.join(err[:4]) if err else ''))
        finally:
            if ko: cap('echec', True)
            nav.close(); proc.kill(); srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)
main()
