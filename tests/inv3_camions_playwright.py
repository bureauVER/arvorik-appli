"""« Ce camion était-il déjà dans le silo quand tu as compté ? » à l'écran : vrai socle, vrais Api.gs et Stocks.gs (faux Google), données inventées.
Usage : python3 tests/inv3_camions_playwright.py [dossier des captures]"""
import json, os, pathlib, subprocess, sys, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright
CAP = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_inv3'); CAP.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
def note(c, m): (ok if c else ko).append(m); print(('OK   ' if c else 'ECHEC ') + m)

def main():
    srv = serveur(); base = 'http://127.0.0.1:%d/' % srv.server_address[1]
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARVORIK_DELAI_MS='50', ARVORIK_GS_EN_PLUS='Stocks.gs'))
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    execu = lambda code: json.loads(urllib.request.urlopen(api + '/executer?code=' + urllib.parse.quote(code)).read().decode())['r']
    config = 'self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.6.7", modules: ["stocks+css"], tesseract: "", kevinApiUrl: ""};' % api
    # 500 kg de Dual Soy par jour ; silo 8 compté hier 1 500 kg (Tom), un bon de 4 000 kg photographié aujourd'hui sans réponse (ancien téléphone)
    execu('''(function(){var tz=stocksTz_(),a=stocksAuj_(tz),h=new Date(Date.now()-864e5),c=ongletApi_("Consommations_jour",["date","code_ferme","kg_brut_charge"]);for(var i=1;i<8;i++)c.appendRow([stocksJour_(a,-i),"A027",500]);
      c.appendRow([stocksJour_(a,-1),"A135",10]);
      stocksAjouter_(STOCKS_ONGLET_RELEVES,STOCKS_ENTETES_RELEVES,[{Horodatage:h,Date:stocksJour_(a,-1),"Prénom":"Tom",id_stock:"silo8",code_ferme:"A027",valeur:1500,unite:"kg",kg:1500,source:"tapé",mots:"[jour mélangeuse=oui]",inventaire:"v"}]);
      mod_stocks_bon_({prenom:"Tom",role:"salarie"},{id:"silo8",date:a,valeur:4000,unite:"kg",kg:4000,raison:"x"});return 1})()''')
    reseau = {'ok': True}; err = []; img = CAP / 'photo_test.png'; img.write_bytes(png_chiffres())
    with sync_playwright() as p:
        nav = p.chromium.launch(); ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config)); ctx.route(api + '/exec', lambda r: r.continue_() if reseau['ok'] else r.abort())
        pg = ctx.new_page(); pg.on('pageerror', lambda e: err.append(str(e))); pg.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        S = lambda i: pg.locator(f'.stk-silo[data-id="{i}"]'); T = lambda i: S(i).inner_text().replace('\u202f', ' ').replace('\xa0', ' ')
        onglet = lambda o: pg.click(f'.stk-onglets [data-o="{o}"]')
        try:
            pg.goto(base + 'index.html?cle=LEATESTANCIENLIEN01#m/stocks'); pg.wait_for_selector('.stk-onglets'); onglet('stocks'); pg.wait_for_selector('.stk-camion'); t = T('silo8')
            note('Ce camion était-il déjà dans le silo quand Tom a compté ?' in t and '1 500 ou 5 500 kg' in t and 'Au moins 3 jours' in t, 'carte du silo : la question, les deux stocks possibles, les jours au plus bas')
            note(S('silo8').locator('.stk-camion button').evaluate_all('l => l.length === 2 && l.every(b => b.offsetHeight >= 44)') and pg.evaluate('document.documentElement.scrollWidth <= 390'), 'deux gros boutons, rien ne dépasse à 390 px')
            S('silo8').scroll_into_view_if_needed(); pg.screenshot(path=str(CAP / 'inv3_1_question.png'))
            reseau['ok'] = False; S('silo8').locator('[data-r="non"]').click(); pg.wait_for_selector('.stk-silo[data-id="silo8"]:has-text("gardée sur le téléphone")'); note('1 500 ou 5 500 kg' in T('silo8'), 'sans réseau : réponse gardée, le stock reste au plus bas'); pg.screenshot(path=str(CAP / 'inv3_2_sans_reseau.png'))
            reseau['ok'] = True; pg.evaluate("window.dispatchEvent(new Event('online'))"); pg.wait_for_selector('.stk-silo[data-id="silo8"] .stk-camion-dit'); t = T('silo8'); note('5 500 kg' in t and 'ou 5 500' not in t and '11 jours' in t and 'arrivé après, ajouté' in t, 'le réseau revient : la réponse part, 5 500 kg, 11 jours')
            S('silo8').locator('.stk-camion-dit button').click(); pg.wait_for_function("document.querySelector('.stk-silo[data-id=silo8]').innerText.includes('déjà dans le nombre compté')"); note('3 jours' in T('silo8'), '« C\'est l\'inverse » : un toucher, 1 500 kg, 3 jours'); pg.screenshot(path=str(CAP / 'inv3_3_inverse.png'))
            # inventaire normal, sans camion : rien de plus à toucher
            onglet('inventaire'); pg.wait_for_selector('.stk-inv'); L = pg.locator('.stk-inv[data-id="kaolin"]'); L.locator('[data-f="v"]').fill('7000'); L.locator('.stk-coche').click(); pg.wait_for_selector('.stk-inv[data-id="kaolin"][data-etat="parti"]'); note(pg.locator('.stk-inv-jour button').count() == 0 and pg.locator('.stk-camion').count() == 0, 'compter sans camion : un nombre, un toucher, aucune question')
            # le bon : la question se pose en photographiant
            onglet('bons'); pg.click('.stk-nouveau'); pg.wait_for_selector('.stk-photo button')
            with pg.expect_file_chooser() as fc: pg.locator('.stk-photo button').first.click()
            fc.value.set_files(str(img)); pg.wait_for_selector('.stk-prod', timeout=30000)
            if not pg.locator('.stk-prod').is_visible(): pg.locator('.stk-photo button:visible').last.click()
            pg.select_option('.stk-prod', 'robots'); note(pg.locator('[data-rc]').count() == 0, 'bon d\'un aliment jamais compté : pas de question')
            pg.select_option('.stk-prod', 'kaolin'); note('quand tu as compté ?' in pg.inner_text('.stk-bon-camion'), 'bon : la question, avec « tu as compté »')
            j = pg.input_value('.stk-date'); pg.fill('.stk-date', '2020-01-01'); note(pg.locator('[data-rc]').count() == 0, 'bon daté d\'avant le comptage : pas de question'); pg.fill('.stk-date', j)
            pg.click('[data-rc="oui"]'); pg.fill('.stk-q', '5000'); pg.locator('.stk-bon-camion').scroll_into_view_if_needed(); pg.screenshot(path=str(CAP / 'inv3_4_bon.png')); pg.click('.stk-ok'); pg.wait_for_selector('.stk-msg .alert')
            onglet('stocks'); t = T('kaolin'); note('7 000 kg' in t and '12 000' not in t and pg.locator('.stk-camion').count() == 0, 'réponse donnée sur le bon : 7 000 kg, plus de question')
            note(not err, 'aucune erreur console' + ' | '.join(err[:3]))
        finally:
            if ko: pg.screenshot(path=str(CAP / 'inv3_echec.png'), full_page=True)
            nav.close(); proc.kill(); srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)
main()
