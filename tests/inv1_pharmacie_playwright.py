"""Inventaire V1 « Rien de faux », pharmacie, TÉLÉPHONE (390 × 844) : vrai socle HORS démo, vrais Api.gs + Sante.gs + Pharmacie.gs
   (services Google imités : tests/faux_serveur_api.js), lecteur d'étiquette imité, produits INVENTÉS. Tom compte (réglage pharmacie.compteurs).
   CHROME=… python3 tests/inv1_pharmacie_playwright.py [dossier des captures]"""
import json, os, pathlib, re, subprocess, sys, traceback, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright, expect

CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/inv1_pharmacie'); CAPT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=6000)
ok, ko, err = [], [], []
LECTEUR = '''window.__textes = []; window.__delai = 80;
window.Tesseract = {createWorker: async () => ({setParameters: async () => {}, recognize: () => new Promise(r => setTimeout(() => r({data: {text: window.__textes.shift() || '', confidence: 70}}), window.__delai))})};'''


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


def main():
    srv = serveur(); base = 'http://127.0.0.1:%d/' % srv.server_address[1]
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARVORIK_DELAI_MS='30', ARVORIK_GS_EN_PLUS='Sante.gs,Pharmacie.gs'))
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    def gs(code): return json.loads(urllib.request.urlopen(api + '/executer?code=' + urllib.parse.quote(code)).read().decode()).get('r')
    def feuille(nom): return json.loads(gs('JSON.stringify((SpreadsheetApp.getActive().getSheetByName("%s") || {d: []}).d)' % nom))
    K = '{prenom:"Kevin",role:"kevin"}'
    for cle, v in (('pharmacie.compteurs', 'Tom'), ('sante.valideurs', 'Kevin')): gs('ecrireReglageApi_(%s, "%s", "%s", "", "pharmacie")' % (K, cle, v))
    c = lambda u, n, uc: {'texte': u, 'unite': u, 'contenance': n, 'unite_contenance': uc}
    g = lambda i, nom, cond: {'id': i, 'nom': nom, 'statut': 'garde', 'conditionnement': cond, 'stock_minimum': {'texte': '1', 'quantite': 1}}
    gs('pharmaV6Synchroniser_(%s)' % json.dumps([g('T1', 'Zoralpha', c('flacon', 100, 'mL')), g('T2', 'Zorbravo', c('flacon', 250, 'mL')), g('T3', 'Tube Charlie', c('tube', None, None)),
                                                {'id': 'R1', 'nom': 'Zoralphax', 'statut': 'retire', 'remplace_par': 'T1'}]))
    ids = {l[1]: l[0] for l in feuille('Pharmacie_produits')[1:]}; A, B, C, R = ids['Zoralpha'], ids['Zorbravo'], ids['Tube Charlie'], ids['Zoralphax']
    mouv = lambda: feuille('Pharmacie_mouvements')[1:]
    produits0 = json.dumps(feuille('Pharmacie_produits'))
    config = 'self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.6.9", modules: ["sante", "pharmacie+css"], tesseract: "", kevinApiUrl: ""};' % api
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        def tel(cle):
            x = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', locale='fr-FR', timezone_id='Europe/Paris'); x.set_default_timeout(8000)
            x.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config)); x.add_init_script(LECTEUR)
            p = x.new_page(); p.on('pageerror', lambda e: err.append(str(e))); p.goto(base + 'index.html?cle=' + cle + '#m/pharmacie'); p.wait_for_selector('.ph-prod'); return x, p
        def image(p, nom):
            note(p.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'pas de défilement de côté : ' + nom)
            p.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)
        def photo(p, texte=''):
            p.evaluate('t => { window.__textes = [t]; }', texte)
            with p.expect_file_chooser() as fc: p.click('[data-inv=photo]')
            fc.value.set_files({'name': 'e.png', 'mimeType': 'image/png', 'buffer': png_chiffres()}); p.wait_for_selector('#ph-props')
            p.wait_for_function("!document.querySelector('#ph-props') || !/Je lis/.test(document.querySelector('#ph-props').innerText)")
        def liste(p, i): p.click('[data-inv=sans-photo]'); p.click(f'#ph-liste [data-id="{i}"]')
        def enr(p, mode=''): p.click('[data-inv=enregistrer]' + (f'[data-mode={mode}]' if mode else ''))
        parti = lambda p, n=1: expect(p.locator('#ph-lignes small.ph-ok', has_text='Parti')).to_have_count(n)
        x, p = tel('TOMTESTANCIENLIEN01')

        def defaut():
            note(p.locator('.ph-onglet').all_inner_texts() == ['Stock', 'Inventaire'], '1. celui qui compte voit Stock et Inventaire, pas Commande ni Produits')
            p.evaluate("localStorage.setItem('arvorik_sante_base', JSON.stringify({base: {pharmacie: {x: {nom: 'Vieuxnom'}}}}))")
            p.click('.ph-onglet[data-o=inventaire]'); p.wait_for_selector('[data-inv=photo]'); image(p, '1_accueil')
            photo(p, 'ZORALPHA solution injectable 100 ml')
            t = p.inner_text('#ph-props'); image(p, '2_choix')
            note(p.locator('.ph-prop').count() in (1, 2, 3) and 'Zoralpha' in t and not p.locator('#ph-nb').count(), '1. étiquette lue : des propositions, aucun nom choisi, aucun nombre')
            note('Retiré' in t and 'À la place : Zoralpha' in t, '1. un retiré est montré « Retiré », avec son remplaçant')
            note(not mouv(), '1. rien n\'est compté avant « Oui, c\'est lui »')
            photo(p, 'VIEUXNOM ZORGLUB 50 ml'); t = p.inner_text('.ph-inv')
            note('Vieuxnom' not in t and 'orglub' not in t.lower() and not p.locator('.ph-prop').count(), '1. ni l\'ancienne base ni un mot en majuscules ne sont proposés')
            p.click('[data-inv=liste]'); note(p.locator('#ph-liste .ph-choix').count() == 4 and 'Vieuxnom' not in p.inner_text('#ph-liste'), '1. la liste = les produits de la base, retirés compris')
            p.fill('[data-ph=cherche]', 'zorb'); note(p.locator('#ph-liste .ph-choix').count() == 1, '1. chercher dans la liste'); image(p, '3_liste')
            p.click('[data-inv=sais-pas]'); expect(p.locator('#ph-lignes')).to_contain_text('Kevin la regardera'); parti(p)
            ph = feuille('Photos')[1:]
            note([l[4] for l in ph] == ['inventaire_reprise', 'a_ranger'] and all(gs('!!DriveApp.getFileById("%s")' % l[6]) for l in ph), '1. « Je ne sais pas » et la photo refaite : les deux photos sont dans Drive')
            note([l[4] for l in mouv()] == ['à vérifier'] and json.dumps(feuille('Pharmacie_produits')) == produits0, '1. rien de compté, aucun produit créé')
        def compter():
            photo(p, 'ZORALPHA 100 ml'); p.click(f'.ph-prop [data-id="{A}"]'); p.wait_for_selector('#ph-nb')
            note(p.input_value('#ph-nb') == '', '2. le nombre est vide, pas « 1 »')
            enr(p); expect(p.locator('#ph-msg')).to_contain_text('Combien')
            for _ in range(3): p.click('[data-inv=pm][data-n="1"]')
            p.click('[data-inv=pct]:text-is("½")'); p.fill('[data-ph=ouvert]', '2026-01-02'); p.fill('[data-ph=perime]', '2099-12-31')
            note('= 2,5 flacons' in lisse(p.inner_text('#ph-tot')), '2. 3 flacons dont 1 à moitié = 2,5'); image(p, '4_compte')
            enr(p); parti(p, 2); image(p, '5_parti'); l = mouv()[-1]; d = json.loads(l[14])
            note(l[2] == A and l[4] == 'inventaire' and l[5] == 2.5 and d['flacons'][0]['ouvert_le'] == '2026-01-02' and d['flacons'][0]['photo'] == feuille('Photos')[-1][0], '2. dans la base : 2,5, ouvert le, photo reliée')
            p.click(f'#ph-lignes [data-id="{A}"]'); p.fill('#ph-nb', '2'); p.fill('[data-ph=perime]', '2020-01-31')
            note('Périmé : compté à part' in p.inner_text('#ph-tot'), '2. périmé : dit à l\'écran'); enr(p, 'ajouter'); parti(p, 2); l = mouv()[-1]
            note(l[5] == 2.5 and json.loads(l[14])['perimes'] == 2 and 'PÉRIMÉ' in l[10], '2. « Ajouter » 2 périmés : le stock reste 2,5, les périmés sont à part')
            note('Recompte' not in p.inner_text('.ph-inv') and not [m for m in feuille('Messages')[1:]], '2. premier inventaire : ni « Recompte », ni message')
        def recharge():
            photo(p, 'ZORBRAVO 250 ml'); p.click(f'.ph-prop [data-id="{B}"]'); p.fill('#ph-nb', '4'); p.reload(); p.wait_for_selector('.ph-onglet[data-o=inventaire]')
            p.click('.ph-onglet[data-o=inventaire]'); p.wait_for_selector('#ph-nb')
            note(p.input_value('#ph-nb') == '4' and 'Zorbravo' in p.inner_text('.ph-lui') and p.locator('.ph-tenir img').count() == 1, '3. page fermée puis rouverte : médicament, nombre et photo encore là')
            enr(p); parti(p, 3); l = feuille('Photos')[-1]
            note(l[7] == '' and gs('DriveApp.getFileById("%s").getBlob().getBytes().length' % l[6]) > 100, '3. la photo entière est partie (pas la petite)')
        def coupure():
            x.set_offline(True); liste(p, C); p.fill('#ph-nb', '7'); enr(p); expect(p.locator('#ph-lignes')).to_contain_text('En attente : gardé sur le téléphone'); image(p, '6_attente')
            n = len(mouv()); p.click('.ph-onglet[data-o=stock]'); p.click('.ph-onglet[data-o=inventaire]'); p.wait_for_selector('#ph-lignes')
            note('En attente' in p.inner_text('#ph-lignes') and p.locator('#ph-lignes .ph-it-r').count() == 4, '4. sans réseau : gardé, « En attente », même après avoir changé d\'écran')
            photo(p, 'ZORALPHAX'); note(p.locator('.ph-prop').count() > 0, '4. sans réseau, la liste des médicaments est là'); p.click('[data-inv=annuler]')
            x.set_offline(False); p.evaluate("dispatchEvent(new Event('online'))"); parti(p, 4); l = mouv()
            note(len(l) == n + 1 and l[-1][5] == 7, '4. le réseau revient : parti tout seul, une seule fois')
        def finir():
            note('Pas encore comptés : 0' in p.inner_text('.ph-inv'), '5. tout est compté'); p.click('[data-inv=fini]'); expect(p.locator('.ph-inv')).to_contain_text('Inventaire fini : 3 médicaments'); p.wait_for_timeout(400)
            l = feuille('Pharmacie_inventaires')[1:]; note(len(l) == 1 and l[0][5] == 3, '5. « J\'ai fini » : une ligne, 3 médicaments')
        def ecart():
            gs('SpreadsheetApp.getActive().getSheetByName("Pharmacie_mouvements").d.forEach(function (l, i) { if (i) { l[0] = new Date(l[0].getTime() - 172800000); l[1] = "\'" + Utilities.formatDate(l[0], "", "yyyy-MM-dd"); } })')
            p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => localStorage.removeItem(k))"); p.reload(); p.wait_for_selector('.ph-onglet[data-o=inventaire]'); p.click('.ph-onglet[data-o=inventaire]')
            n = len(mouv()); liste(p, C); p.fill('#ph-nb', '2'); enr(p); expect(p.locator('.ph-inv')).to_contain_text('Recompte.')
            note(p.input_value('#ph-nb') == '' and len(mouv()) == n and not feuille('Messages')[1:], '6. 2 au lieu de 7 : « Recompte » d\'abord, rien d\'envoyé'); image(p, '7_recompte')
            p.fill('#ph-nb', '3'); enr(p); expect(p.locator('#ph-lignes')).to_contain_text('est prévenu'); m = feuille('Messages')[1:]
            note(len(m) == 1 and m[0][2] == 'Tom' and 'Tube Charlie' in m[0][4] and 'Recompté' in m[0][4], '6. recompté, toujours loin : UN message au valideur, au nom de Tom'); image(p, '8_ecart')
            liste(p, B); p.fill('#ph-nb', '4'); enr(p); p.wait_for_timeout(500)
            note(len(feuille('Messages')[1:]) == 1, '6. compte juste : pas de question, pas de message')
        def visible():      # « Enregistrer » sans défiler, au-dessus de la barre du bas et de son rond « + »
            for w, h in ((390, 844), (360, 740)):
                p.set_viewport_size({'width': w, 'height': h})
                for cas in ('neuf', 'ajout'):
                    if cas == 'neuf': photo(p, 'ZORALPHA 100 ml'); p.click(f'.ph-prop [data-id="{A}"]')
                    else: p.click(f'#ph-lignes [data-id="{B}"]')
                    p.fill('#ph-nb', '3'); p.evaluate('scrollTo(0, 0)'); p.wait_for_timeout(80)
                    r = p.evaluate("""() => [...document.querySelectorAll('[data-inv=enregistrer]')].map(b => { const r = b.getBoundingClientRect();
                        return [Math.round(r.bottom), [0.1, 0.5, 0.9].every(x => [4, r.height - 4].every(y => b.contains(document.elementFromPoint(r.left + r.width * x, r.top + y))))]; })""")
                    note(len(r) == (1 if cas == 'neuf' else 2) and all(b[0] <= h and b[1] for b in r), f'9. {w} × {h}, {cas} : « Enregistrer » entier, visible sans défiler {r}')
                    note(p.evaluate("document.querySelector('#ph-nb').getBoundingClientRect().bottom <= document.querySelector('.ph-pied, #ph-tot').getBoundingClientRect().top"), f'9. {w} × {h}, {cas} : la case du nombre n\'est pas cachée')
                    if cas == 'neuf': p.fill('#ph-nb', ''); enr(p); note(p.evaluate("document.querySelector('#ph-msg').getBoundingClientRect().bottom < innerHeight && /Combien/.test(document.querySelector('#ph-msg').innerText)"), f'9. {w} × {h} : le message d\'erreur aussi'); p.fill('#ph-nb', '3')
                    p.click('[data-inv=pct]:text-is("10 %")'); p.fill('[data-ph=perime]', '2099-12-31'); p.evaluate('scrollTo(0, 0)'); image(p, f'10_visible_{w}_{cas}'); p.click('[data-inv=annuler]'); p.wait_for_selector('#ph-lignes')
            p.set_viewport_size({'width': 390, 'height': 844})
        def autre_jour():
            p.evaluate("""() => { const k = Object.keys(localStorage).find(x => x.startsWith('arvorik_pharmacie_inventaire_v1_')), b = JSON.parse(localStorage.getItem(k)); b.lignes.forEach(l => { l.quand -= 864e5; }); localStorage.setItem(k, JSON.stringify(b)); }""")
            p.reload(); p.wait_for_selector('.ph-onglet[data-o=inventaire]'); p.click('.ph-onglet[data-o=inventaire]'); p.click(f'#ph-lignes [data-id="{B}"]'); p.fill('#ph-nb', '4'); t = p.inner_text('.ph-inv')
            note(re.search(r'Ce comptage date du \d\d/\d\d\. Recompte tout ce produit\.', t) and not p.locator('[data-mode=ajouter]').count(), '10. compté un autre jour : « Recompte tout ce produit. », pas de bouton « Ajouter »'); image(p, '11_autre_jour')
            enr(p); p.wait_for_selector('#ph-lignes'); p.wait_for_timeout(500); l = mouv()[-1]
            note(l[2] == B and l[5] == 4 and len(json.loads(l[14])['flacons']) == 1, '10. un nouveau comptage entier part, rien d\'additionné')
        def refus():
            gs('ecrireReglageApi_(%s, "pharmacie.compteurs", "Personne", "", "pharmacie")' % K)
            liste(p, A); p.fill('#ph-nb', '2,5'); enr(p); expect(p.locator('#ph-lignes')).to_contain_text('À corriger : pas dans la base'); image(p, '9_refus')
            note('Zoralpha' in lisse(p.inner_text('#bandeau')), '7. refusé par le serveur : « À corriger », avec le nom du médicament')
            gs('ecrireReglageApi_(%s, "pharmacie.compteurs", "Tom", "", "pharmacie")' % K); p.evaluate("location.hash = 'appli'"); p.click('[data-reessayer]'); p.wait_for_timeout(600)
            note(mouv()[-1][2] == A and mouv()[-1][5] == 2.5, '7. « Réessayer » : le compte part, rien de perdu')
        def autre():
            gs('ecrireReglageApi_(%s, "pharmacie.compteurs", "Personne", "", "pharmacie")' % K)   # Léa, chauffeur, n'a pas l'écran du tout
            y, q = tel('TOMTESTANCIENLIEN01'); note(q.locator('.ph-onglet').all_inner_texts() == ['Stock'] and not q.locator('[data-o=inventaire]').count(), '8. une personne qui ne compte pas : Stock seulement'); y.close()

        for f in (defaut, compter, recharge, coupure, finir, ecart, visible, autre_jour, refus, autre):
            try: f()
            except Exception as e:
                note(False, f'{f.__name__} : {type(e).__name__} {str(e)[:300]}'); traceback.print_exc(limit=2); p.screenshot(path=str(CAPT / f'echec_{f.__name__}.png'), full_page=True)
        nav.close()
    proc.kill(); srv.shutdown(); note(not err, 'aucune erreur de page ' + str(err[:3]))
    print(f'{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
