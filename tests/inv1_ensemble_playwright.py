"""Inventaire V1 de bout en bout (assemblage) : vrai socle HORS démo, vrais Api.gs + Sante.gs + Pharmacie.gs + Stocks.gs (Google imité),
   produits et chiffres INVENTÉS, téléphone 390 × 844.
   Elise, SANS réseau : 3 médicaments (1 juste, 1 pas reconnu, 1 gros écart) ; le réseau revient : tout part une seule fois, Xavier reçoit
   1 message. Matteo (chauffeur) n'a pas le droit. Puis Elise compte 4 aliments (sacs sans poids, silo en mètres, gros écart).
   CHROME=… python3 tests/inv1_ensemble_playwright.py [dossier des captures]"""
import json, os, pathlib, subprocess, sys, traceback, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright, expect

CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/inv1_ensemble'); CAPT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=8000)
ok, ko, err = [], [], []
LECTEUR = '''window.Tesseract = {createWorker: async () => ({setParameters: async () => {}, recognize: async () => ({data: {text: 'ZZZ ILLISIBLE', confidence: 20}})})};'''
ELISE, XAVIER, MATTEO = 'ELISETESTANCIENLIEN1', 'XAVIERTESTANCIENLIEN', 'MATTEOTESTANCIENLIEN'


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


def main():
    srv = serveur(); base = 'http://127.0.0.1:%d/' % srv.server_address[1]
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True,
                            env=dict(os.environ, ARVORIK_DELAI_MS='30', ARVORIK_GS_EN_PLUS='Sante.gs,Pharmacie.gs,Stocks.gs'))
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    def gs(code): return json.loads(urllib.request.urlopen(api + '/executer?code=' + urllib.parse.quote(code)).read().decode()).get('r')
    def lignes(nom):
        d = json.loads(gs('JSON.stringify((SpreadsheetApp.getActive().getSheetByName("%s") || {d: []}).d)' % nom)); return [dict(zip(d[0], l)) for l in d[1:]] if d else []
    def appel(cle, action, d): return json.loads(urllib.request.urlopen(urllib.request.Request(api + '/exec', json.dumps(dict(d, action=action, _cle=cle, cle=cle)).encode())).read().decode())
    gens = {ELISE: ('Elise', 'salarie'), XAVIER: ('Xavier', 'salarie'), MATTEO: ('Matteo', 'chauffeur')}
    gs('(function(){var P=PropertiesService.getScriptProperties(),c=JSON.parse(P.getProperty("API_CLES")),n=%s,s=SpreadsheetApp.getActive().getSheetByName("Personnes");'
       'for(var k in n){c[k]={prenom:n[k][0],role:n[k][1],actif:true};s.appendRow([n[k][0],n[k][1],"","oui","test"]);}P.setProperty("API_CLES",JSON.stringify(c));CacheService.getScriptCache().remove("personnes_v04");return 1})()' % json.dumps(gens))
    g = lambda i, nom, u, n: {'id': i, 'nom': nom, 'statut': 'garde', 'conditionnement': {'texte': u, 'unite': u, 'contenance': n, 'unite_contenance': 'mL' if n else None}, 'stock_minimum': {'texte': '1', 'quantite': 1}}
    gs('pharmaV6Synchroniser_(%s)' % json.dumps([g('T1', 'Zoralpha', 'flacon', 100), g('T2', 'Tube Charlie', 'tube', None)]))
    ids = {l['Produit']: l['Id'] for l in lignes('Pharmacie_produits')}; A, C = ids['Zoralpha'], ids['Tube Charlie']
    # avant-hier : Xavier a compté (3 flacons, 10 tubes) et le silo 8 était à 5 t : l'appli a un stock calculé
    import time; vieux = int(time.time() * 1000) - 2 * 86400000; now = int(time.time() * 1000)
    r = appel(XAVIER, 'pharmacie.inventaire', {'_ecriture': True, '_id': 'prep1', '_cree': vieux, '_envoi': now, 'format': 2, 'inventaire': 'prep', 'fini': True, 'comptes': [
        {'id': A, 'nom': 'Zoralpha', 'confirme': True, 'quantite': 3, 'detail': []}, {'id': C, 'nom': 'Tube Charlie', 'confirme': True, 'quantite': 10, 'detail': []}]}); assert r['ok'], r
    r = appel(XAVIER, 'stocks.inventaire', {'_ecriture': True, '_id': 'prep2', '_cree': vieux, '_envoi': now, 'inventaire': 'prep', 'lignes': [{'id': 'silo8', 'valeur': 5, 'unite': 't'}]}); assert r['ok'], r
    mouv0, prod0 = len(lignes('Pharmacie_mouvements')), json.dumps(lignes('Pharmacie_produits'), sort_keys=True); assert not lignes('Messages')
    config = 'self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.6.9", modules: ["sante", "pharmacie+css", "stocks+css"], tesseract: "", kevinApiUrl: ""};' % api
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        def tel(cle, page):
            x = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', locale='fr-FR', timezone_id='Europe/Paris'); x.set_default_timeout(8000)
            x.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config)); x.add_init_script(LECTEUR)
            p = x.new_page(); p.on('pageerror', lambda e: err.append(str(e))); p.goto(base + 'index.html?cle=' + cle + '#' + page); return x, p
        def image(p, nom):
            note(p.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'pas de défilement de côté : ' + nom); p.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)
        x, p = tel(ELISE, 'm/pharmacie')

        def medicaments():
            p.wait_for_selector('.ph-prod'); p.click('.ph-onglet[data-o=inventaire]'); p.wait_for_selector('[data-inv=photo]')
            x.set_offline(True)
            def liste(i): p.click('[data-inv=sans-photo]'); p.click(f'#ph-liste [data-id="{i}"]')
            liste(A); p.fill('#ph-nb', '3'); p.click('[data-inv=enregistrer]'); expect(p.locator('#ph-lignes')).to_contain_text('En attente : gardé sur le téléphone')
            with p.expect_file_chooser() as fc: p.click('[data-inv=photo]')
            fc.value.set_files({'name': 'e.png', 'mimeType': 'image/png', 'buffer': png_chiffres()}); p.click('[data-inv=sais-pas]'); expect(p.locator('#ph-lignes')).to_contain_text('pas reconnu')
            liste(C); p.fill('#ph-nb', '4'); p.click('[data-inv=enregistrer]'); expect(p.locator('.ph-inv')).to_contain_text('Recompte.')
            note(p.input_value('#ph-nb') == '', '4 tubes au lieu de 10 : « Recompte. » d\'abord'); p.fill('#ph-nb', '4'); p.click('[data-inv=enregistrer]')
            expect(p.locator('#ph-lignes .ph-it-r')).to_have_count(3); image(p, '1_sans_reseau')
            note(p.inner_text('#ph-lignes').count('En attente : gardé sur le téléphone') == 3 and len(lignes('Pharmacie_mouvements')) == mouv0, 'Elise, sans réseau : 3 médicaments gardés, rien dans la base')
            x.set_offline(False); p.evaluate("dispatchEvent(new Event('online'))")
            expect(p.locator('#ph-lignes small.ph-ok', has_text='Parti')).to_have_count(3); expect(p.locator('#ph-lignes')).to_contain_text('Xavier est prévenu'); image(p, '2_parti')
            p.evaluate("dispatchEvent(new Event('online'))"); p.wait_for_timeout(600); m = lignes('Pharmacie_mouvements')[mouv0:]
            note(sorted((l['Type'], l['Quantité']) for l in m if l['Type'] == 'inventaire') == [('inventaire', 3), ('inventaire', 4)] and [l['Type'] for l in m].count('à vérifier') == 1 and len(m) == 3, 'le réseau revient : 2 comptes et 1 « à vérifier », une seule fois chacun')
            note(json.dumps(lignes('Pharmacie_produits'), sort_keys=True) == prod0 and len(lignes('Photos')) == 1, 'aucun produit créé ; la photo du médicament pas reconnu est gardée')
            g1 = lignes('Messages'); note(len(g1) == 1 and g1[0]['De'] == 'Elise' and 'Xavier' in map(str, g1[0].values()) and 'Tube Charlie' in str(g1[0]), 'UN message à Xavier, au nom d\'Elise, pour le gros écart seulement')
        def xavier():
            y, q = tel(XAVIER, 'messages'); expect(q.locator('body')).to_contain_text('Tube Charlie'); t = q.inner_text('body')
            note('Recompté : c\'est bien ça.' in t, 'Xavier voit le message dans l\'appli'); q.screenshot(path=str(CAPT / '3_xavier.png')); y.close()
        def chauffeur():
            n = len(lignes('Pharmacie_mouvements'))
            r = appel(MATTEO, 'pharmacie.inventaire', {'_ecriture': True, '_id': 'mat1', '_cree': now, '_envoi': now, 'format': 2, 'inventaire': 'mat', 'fini': False, 'comptes': [{'id': A, 'nom': 'Zoralpha', 'confirme': True, 'quantite': 9, 'detail': []}]})
            note(not r['ok'] and len(lignes('Pharmacie_mouvements')) == n, 'un chauffeur ne compte pas la pharmacie : refusé (« %s »)' % r.get('erreur'))
            y, q = tel(MATTEO, 'm/pharmacie'); q.wait_for_selector('#barre'); q.wait_for_timeout(700); note(not q.locator('[data-o=inventaire], [data-inv]').count(), 'et son téléphone ne montre pas l\'inventaire des médicaments'); y.close()
        def aliments():
            # 0.7.4 : « Inventaire » est un des gros boutons ; « Bon de livraison » est derrière « Autres »
            p.click('#bPlus'); p.click('#feuille [data-autres]'); expect(p.locator('#feuille')).to_contain_text('Bon de livraison')
            note(p.locator('#feuille .grosse', has_text='Inventaire').count() == 1 and 'Inventaire des aliments' not in p.inner_text('#feuille'), '« + » : « Inventaire » en gros (pas en double dans « Autres ») et « Bon de livraison »')
            p.wait_for_timeout(600); p.locator('#feuille .grosse', has_text='Inventaire').click(); p.wait_for_selector('.stk-inv')
            L = lambda i: p.locator(f'.stk-inv[data-id="{i}"]')
            def compter(i, v, u=None):
                L(i).locator('[data-f="v"]').fill(v)
                if u: L(i).locator('[data-f="u"]').select_option(u)
                L(i).locator('.stk-coche').click()
            etat = lambda i, e: p.wait_for_selector(f'.stk-inv[data-id="{i}"][data-etat="{e}"]')
            p.wait_for_timeout(500); n0 = len(lignes('Stocks_releves')); x.set_offline(True)
            compter('silo9v2', '4'); compter('silo4', '12'); compter('foin_rgi', '7', 'bottes'); compter('silo8', '2', 't')
            t = L('silo8').inner_text(); note('Recompte.' in t and '5 000' not in t.replace('\u202f', ' ').replace('\xa0', ' ') and L('silo8').get_attribute('data-etat') == 'a_cocher', '2 t au lieu de 5 : « Recompte. », sans montrer le chiffre attendu, rien d\'envoyé'); image(p, '4_aliments_recompte')
            L('silo8').locator('.stk-recompte').click()
            for i in ('silo9v2', 'silo4', 'foin_rgi', 'silo8'): etat(i, 'garde')
            note('En attente : gardé sur le téléphone' in L('silo9v2').inner_text() and len(lignes('Stocks_releves')) == n0, 'sans réseau : « En attente », mêmes mots que la pharmacie')
            x.set_offline(False); p.evaluate("dispatchEvent(new Event('online'))")
            for i in ('silo9v2', 'silo4', 'foin_rgi', 'silo8'): etat(i, 'parti')
            expect(L('silo8')).to_contain_text('Xavier est prévenu'); image(p, '5_aliments_partis')
            p.evaluate("dispatchEvent(new Event('online'))"); p.wait_for_timeout(500)
            s = {l['id_stock']: l for l in lignes('Stocks_releves')[n0:]}; c = lignes('Stocks_releves_couloirs')
            note(len(lignes('Stocks_releves')) == n0 + 3 and s['silo9v2']['valeur'] == 4 and s['silo9v2']['kg'] == '' and s['silo8']['kg'] == 2000 and s['foin_rgi']['kg'] == '', 'ZeoBooster : 4 sacs, aucun kilo inventé ; chaque ligne une seule fois')
            note(len(c) == 1 and c[0]['longueur_restante_m'] == 12 and c[0]['hauteur_front_m'] == '', 'silo 4 : 12 mètres gardés, sans hauteur')
            m = lignes('Messages'); note(len(m) == 2 and m[1]['De'] == 'Elise' and 'Stocks, inventaire : Silo 8' in str(m[1]) and 'Recompté' in str(m[1]), 'aliments : UN message à Xavier de plus, au nom d\'Elise')
            p.click('.stk-fini'); p.click('.stk-fini-oui'); expect(p.locator('.stk-inv-fini')).to_contain_text('Tout est parti'); note(True, '« J\'ai fini » : tout est parti')
        for f in (medicaments, xavier, chauffeur, aliments):
            try: f()
            except Exception as e: note(False, f'{f.__name__} : {type(e).__name__} {str(e)[:300]}'); traceback.print_exc(limit=2); p.screenshot(path=str(CAPT / f'echec_{f.__name__}.png'), full_page=True)
        note(gs('MailApp.getRemainingDailyQuota()') == 100 and json.loads(urllib.request.urlopen(api + '/code?mail=x').read())['mails'] == 0, 'aucun mail envoyé')
        nav.close()
    proc.kill(); srv.shutdown(); note(not err, 'aucune erreur de page ' + str(err[:3]))
    print(f'{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
