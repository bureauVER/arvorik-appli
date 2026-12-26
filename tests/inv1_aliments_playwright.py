"""Inventaire des aliments (V1), dans le VRAI socle, contre le VRAI Api.gs + Stocks.gs (faux serveur Node), données inventées.
Sans réseau : la saisie attend et se voit « En attente » ; page fermée puis rouverte : rien de perdu ; le réseau revient : tout part,
avec la vraie photo dans Drive. Refus du serveur, « Recompte », « J'ai fini », serveur pas encore à jour.
Usage : python3 tests/inv1_aliments_playwright.py [dossier des captures]"""
import json, os, pathlib, subprocess, sys, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright
CAP = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_inv1'); CAP.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
def note(c, m): (ok if c else ko).append(m); print(('OK   ' if c else 'ECHEC ') + m)

def main():
    srv = serveur(); base = 'http://127.0.0.1:%d/' % srv.server_address[1]
    env = dict(os.environ, ARVORIK_DELAI_MS='50', ARVORIK_GS_EN_PLUS='Stocks.gs')
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True, env=env)
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    execu = lambda code: json.loads(urllib.request.urlopen(api + '/executer?code=' + urllib.parse.quote(code)).read().decode())['r']
    table = lambda nom: execu('(function(){var s=SpreadsheetApp.getActive().getSheetByName("%s");return s?s.getDataRange().getValues():[]})()' % nom)
    config = 'self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.6.5", modules: ["stocks+css"], tesseract: "", kevinApiUrl: ""};' % api
    reseau = {'ok': True, 'vieux': False, 'refus': False}
    img = CAP / 'photo_test.png'; img.write_bytes(png_chiffres())
    err = []
    def route(r):
        if not reseau['ok']: return r.abort()
        d = json.loads(r.request.post_data or '{}')
        if d.get('action') == 'stocks.inventaire' and reseau['vieux']: return r.fulfill(json={'ok': False, 'erreur': 'Action inconnue : stocks.inventaire'})
        if d.get('action') == 'stocks.inventaire' and reseau['refus']: return r.fulfill(json={'ok': False, 'erreur': 'Refus de test.'})
        r.continue_()
    with sync_playwright() as p:
        nav = p.chromium.launch()
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config))
        ctx.route(api + '/exec', route)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: err.append(str(e)))
        pg.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        L = lambda i: pg.locator(f'.stk-inv[data-id="{i}"]')
        etat = lambda i: L(i).get_attribute('data-etat')
        def attendre(i, e): pg.wait_for_selector(f'.stk-inv[data-id="{i}"][data-etat="{e}"]', timeout=10000, state='attached')
        def compter(i, v, u=None):
            L(i).locator('[data-f="v"]').fill(v)
            if u: L(i).locator('[data-f="u"]').select_option(u)
            L(i).locator('.stk-coche').click()
        relance = lambda: pg.evaluate("window.dispatchEvent(new Event('online'))")
        try:
            pg.goto(base + 'index.html?cle=LEATESTANCIENLIEN01#m/stocks'); pg.wait_for_selector('.stk-onglets')
            pg.wait_for_selector('.stk-silo, .stk-inv')
            pg.click('.stk-onglets [data-o="stocks"]')
            t = pg.inner_text('#v-module')
            note('Aucun inventaire encore' in t and 'Rien à commander' not in t, 'sans inventaire : l\'écran ne dit pas « Rien à commander »')
            pg.click('.stk-aller-inv'); pg.wait_for_selector('.stk-inv')
            note(pg.locator('.stk-inv [data-f="v"]').evaluate_all('l => l.every(x => x.value === "")') and pg.locator('.stk-coche[aria-pressed="true"]').count() == 0, 'rien n\'est rempli ni coché d\'avance')

            note(pg.locator('.stk-inv-jour button').count() == 0, 'cas normal, mélangeuse du jour pas notée : aucune question')
            # --- sans réseau
            reseau['ok'] = False
            compter('silo4', '12'); attendre('silo4', 'garde')
            compter('silo8', '5', 't'); attendre('silo8', 'garde')
            with pg.expect_file_chooser() as fc: L('silo9v2').locator('[data-f="v"]').focus(); L('silo9v2').locator('.stk-inv-photo').click()
            fc.value.set_files(str(img)); pg.wait_for_selector('.stk-inv[data-id="silo9v2"] .badge:has-text("Photo gardée")')
            compter('silo9v2', '4'); attendre('silo9v2', 'garde')
            L('kaolin').locator('[data-f="v"]').fill('9')          # tapé, pas coché
            note('En attente' in L('silo4').inner_text() and '3 en attente' in pg.inner_text('.stk-inv-avance'), 'sans réseau : « En attente » sur chaque ligne et au total')
            note('hauteur du front' in L('silo4').inner_text(), 'silo 4 sans hauteur : accepté, l\'écran dit ce qui manque')
            pg.screenshot(path=str(CAP / 'inv1_sans_reseau.png'), full_page=True)

            # --- page fermée puis rouverte, toujours sans réseau
            pg.close(); pg = ctx.new_page(); pg.on('pageerror', lambda e: err.append(str(e)))
            pg.goto(base + 'index.html#m/stocks'); pg.wait_for_selector('.stk-inv', timeout=20000)
            attendre('silo8', 'garde')
            note([L(i).locator('[data-f="v"]').input_value() for i in ('silo4', 'silo8', 'silo9v2', 'kaolin')] == ['12', '5', '4', '9'] and L('silo8').locator('[data-f="u"]').input_value() == 't', 'page rouverte : tout est encore là, unité comprise')
            note(etat('kaolin') == 'a_cocher' and etat('silo9v2') == 'garde', 'page rouverte : coché reste coché, pas coché reste à cocher')

            # --- le réseau revient
            L('kaolin').locator('[data-f="v"]').focus()
            reseau['ok'] = True; relance()
            for i in ('silo4', 'silo8', 'silo9v2'): attendre(i, 'parti')
            note(L('kaolin').locator('[data-f="v"]').input_value() == '9' and pg.evaluate('document.activeElement.dataset.f') == 'v', 'la réponse du serveur n\'efface pas ce qu\'on tape')
            r = table('Stocks_releves'); h = r[0]; z = dict(zip(h, next(x for x in r if x[3] == 'silo9v2')))
            ph = next((x for x in table('Photos') if x[0] == z['photo_id']), None)
            note(ph and execu('DriveApp.getFileById("%s").getBlob().getBytes().length' % ph[6]) > 500, 'la vraie photo est dans Drive, et la ligne y mène')
            note(z['valeur'] == 4 and z['kg'] == '', 'ZeoBooster : 4 sacs, kg vide')

            # --- recompte
            compter('silo8', '2'); pg.wait_for_timeout(200)
            note('Recompte' not in L('silo8').inner_text(), 'même jour, premier inventaire : pas de fausse alerte'); attendre('silo8', 'parti')

            # --- refus du serveur : visible, corrigeable
            reseau['refus'] = True; compter('kaolin', '9', 't'); attendre('kaolin', 'refuse')
            note('Refus de test' in L('kaolin').inner_text(), 'refusé par le serveur : dit sur la ligne')
            pg.evaluate("location.hash = 'appli'"); pg.wait_for_timeout(400)
            note('Kaolin · 9 tonnes' in pg.inner_text('#v-appli'), '« À corriger » dit quoi : Kaolin · 9 tonnes')
            reseau['refus'] = False; pg.evaluate("location.hash = 'm/stocks'"); pg.wait_for_selector('.stk-inv')
            compter('kaolin', '8'); attendre('kaolin', 'parti')

            # --- serveur pas encore à jour : attend, rien de perdu ; puis J'ai fini
            pg.locator('.stk-fini').click(); pg.wait_for_selector('.stk-fini-oui')
            note('Paille broyée' in pg.inner_text('.stk-inv-fin') and 'fermé' not in pg.inner_text('.stk-inv-fin'), '« J\'ai fini » dit ce qui n\'est pas compté')
            pg.screenshot(path=str(CAP / 'inv1_fini_question.png'))
            pg.click('.stk-fini-oui'); pg.wait_for_selector('.stk-inv-fini'); pg.wait_for_timeout(700)
            note('Tout est parti' in pg.inner_text('.stk-inv-fini'), 'inventaire fini : tout est parti'); pg.screenshot(path=str(CAP / 'inv1_fini.png'), full_page=True)
            note(any('inventaire fini' in json.dumps(x, ensure_ascii=False) for x in json.loads(urllib.request.urlopen(api + '/journal').read())['lignes']), 'fin écrite au journal')
            reseau['vieux'] = True; pg.click('.stk-neuf'); pg.wait_for_selector('.stk-inv')
            compter('foin_rgi', '7', 'bottes'); pg.wait_for_timeout(500)
            note(etat('foin_rgi') == 'garde' and pg.evaluate("ARVORIK.socle.ctx('stocks').saisiesGardees().then(l => l.filter(x => !x.refus).length)") == 1, 'serveur pas à jour : la ligne attend sur le téléphone')
            reseau['vieux'] = False; pg.reload(); pg.wait_for_selector('.stk-inv'); attendre('foin_rgi', 'parti')
            note(any(x[3] == 'foin_rgi' for x in table('Stocks_releves')), 'serveur mis à jour : elle part toute seule')
            # --- un autre jour : le même nombre est un nouveau comptage ; oublié plus de 3 jours : on repart à neuf
            recule = lambda j: pg.evaluate("""j => { for (const k of Object.keys(localStorage)) if (k.startsWith('arvorik_stocks_inv_')) { const b = JSON.parse(localStorage.getItem(k)), d = new Date(Date.now() - j * 864e5), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
                b.debut -= j * 864e5; b.quand = Date.now() - j * 864e5; if (b.jour) b.jour.date = iso; Object.values(b.lignes).forEach(l => { if (l.env) l.env.jour = iso; }); localStorage.setItem(k, JSON.stringify(b)); } }""", j)
            def rouvrir(): pg.reload(); pg.wait_for_selector('.stk-onglets [data-o="inventaire"]'); pg.click('.stk-onglets [data-o="inventaire"]'); pg.wait_for_selector('.stk-inv')
            recule(1); rouvrir(); n0 = len(table('Stocks_releves'))
            note(etat('foin_rgi') == 'ancien' and pg.locator('.stk-inv-jour button').count() == 0, 'le lendemain : la ligne dit son jour, toujours aucune question')
            L('foin_rgi').locator('[data-f="v"]').fill('7'); L('foin_rgi').locator('.stk-coche').click(); attendre('foin_rgi', 'parti')
            note(len(table('Stocks_releves')) == n0 + 1, 'le lendemain, même nombre retapé : une nouvelle ligne part')
            L('kaolin').locator('[data-f="v"]').fill('3'); recule(4); rouvrir()
            t = pg.inner_text('#v-module'); note(L('foin_rgi').locator('[data-f="v"]').input_value() == '' and '0 compté' in t and 'à recompter : Kaolin' in t, '« J\'ai fini » oublié 4 jours : à neuf, et ce qui n\'était pas coché est dit')
            compter('foin_rgi', '7', 'bottes'); attendre('foin_rgi', 'parti'); note(len(table('Stocks_releves')) == n0 + 2, 'même nombre après 4 jours : une nouvelle ligne part')
            # --- mélangeuse d'aujourd'hui notée SANS son heure (500 kg de Dual Soy) : une question, seulement pour cet aliment
            execu('(function(){var t=stocksAuj_(stocksTz_());ongletApi_("Consommations_jour",["date","code_ferme","kg_brut_charge"]).appendRow([t,"A027",500]);return 1})()')
            rouvrir(); pg.wait_for_selector('.stk-inv-jour button'); q = pg.inner_text('.stk-inv-jour')
            note('déjà partie ?' in q and pg.locator('.stk-inv-jour button').count() == 2, 'mélangeuse sans heure : UNE question, deux gros boutons')
            note(pg.locator('.stk-inv-jour button').evaluate_all('l => l.every(b => b.offsetHeight >= 44)') and pg.evaluate('document.documentElement.scrollWidth <= 390'), 'boutons de 44 px au moins, pas de défilement de côté')
            compter('kaolin', '3'); attendre('kaolin', 'parti'); note(True, 'un aliment pas concerné part sans réponse')
            compter('silo8', '8000', 'kg'); note(etat('silo8') == 'a_cocher' and "Réponds d'abord" in L('silo8').inner_text(), 'aliment concerné : la question d\'abord'); pg.screenshot(path=str(CAP / 'inv1_question.png'))
            pg.click('.stk-inv-jour [data-m="oui"]'); L('silo8').locator('.stk-coche').click(); pg.wait_for_timeout(600)
            if etat('silo8') != 'parti': L('silo8').locator('.stk-inv-info button').first.click()
            attendre('silo8', 'parti'); note('mélangeuse=oui' in table('Stocks_releves')[-1][table('Stocks_releves')[0].index('mots')], 'la réponse part avec le comptage')
            pg.click('.stk-onglets [data-o="stocks"]'); note('7 bottes' in pg.inner_text('#v-module') and '8 000 kg' in pg.inner_text('#v-module').replace('\u202f', ' ').replace('\xa0', ' '), 'écran Stocks : 7 bottes, 8 000 kg')
            note(not err, 'aucune erreur console' + (' : ' + ' | '.join(err[:4]) if err else ''))
        finally:
            if ko: pg.screenshot(path=str(CAP / 'inv1_echec.png'), full_page=True)
            nav.close(); proc.kill(); srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)
main()
