"""v0.6.5 – Entrée par le code de Kevin et carte « Ta mélangeuse est prête » (téléphone 390 × 844), avec le VRAI Api.gs (faux Google).
1. Kevin touche « Faire entrer Léa », lit le code ; Léa le tape et entre ; 2e fois refusé ; mail et ancien lien marchent encore.
2. Retirer le téléphone : prochain appel refusé, chiffres effacés, saisie en attente gardée, puis partie après un nouveau code.
3. iPhone dans Safari : « 1. Ajoute l'icône. 2. Ouvre-la. 3. Tape le code. »
4. Téléphone neuf + serveur 0.6.4, puis téléphone 0.6.4 + serveur neuf.
5. Carte « prête » contre un FAUX pret(ctx) (le vrai est dans modules/melangeuse.js).
Usage : python3 tests/entree_code_playwright.py [dossier des captures]"""
import io, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, threading, http.server, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, Calme
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path('/tmp/arvorik_captures_entree')
CAPT.mkdir(parents=True, exist_ok=True)
V064 = 'e61ded6'
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
FAUX_MEL = """window.ARVORIK = window.ARVORIK || {}; ARVORIK.modules = ARVORIK.modules || {};
ARVORIK.modules.melangeuse = {titre: 'Mélangeuse', groupe: 'alim', rendre(el) { el.innerHTML = '<h2>Écran mélangeuse</h2>'; } %s};"""
PRET = """, async pret(ctx) { window.APPELS_PRET = (window.APPELS_PRET || 0) + 1; return %s; }"""
CARTE = """{pour: 'Léa', tournee: 'VL, 1re mélangeuse', sure: true, total: 10000, aliments: [{nom: 'Foin', kg: 358}, {nom: 'Orge-farine', kg: 164},
  {nom: 'Minéral', kg: 315}, {nom: 'Herbe', kg: 2948}, {nom: 'Soja <b>', kg: 670}, {nom: 'Plémy', kg: 3218}, {nom: 'Maïs silo 4', kg: 2327}],
  ouvrir: () => { window.OUVERT = 1; ctx.aller('melangeuse', {page: 'avant'}); }}"""
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m); print(('OK   ' if c else 'ECHEC ') + m, flush=True)


def faux_api(*args):
    p = subprocess.Popen(['node', str(ICI / 'faux_serveur_api.js'), *args], stdout=subprocess.PIPE, text=True)
    return p, 'http://127.0.0.1:%d' % json.loads(p.stdout.readline())['port']


def carte_a_oui(api):
    """lot 2, décision de Kevin : la carte « prête » est coupée par défaut ; ici le réglage est à « oui », comme en 0.7.0"""
    d = {'_cle': 'KEVINTESTANCIENLIEN1', 'action': 'socle.reglage_ecrire', 'cle': 'accueil.carte_prete', 'valeur': 'oui', '_ecriture': True, '_id': 'reglagecarte1'}
    r = json.loads(urllib.request.urlopen(urllib.request.Request(api + '/exec', data=json.dumps(d).encode(), headers={'Content-Type': 'text/plain'})).read())
    assert r.get('ok'), r


def main():
    srv = serveur(); neuf = f'http://127.0.0.1:{srv.server_address[1]}/'
    vieux_dir = tempfile.mkdtemp()
    tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', V064], cwd=ICI.parent, capture_output=True, check=True).stdout)).extractall(vieux_dir)

    class Vieux(Calme):
        def translate_path(self, path):
            self.directory = vieux_dir; return http.server.SimpleHTTPRequestHandler.translate_path(self, path)
    s2 = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Vieux); threading.Thread(target=s2.serve_forever, daemon=True).start()
    vieux = f'http://127.0.0.1:{s2.server_address[1]}/'
    pa, api = faux_api(); pb, api064 = faux_api('v064')
    carte_a_oui(api)
    lire = lambda a, c: json.loads(urllib.request.urlopen(a + c).read().decode())
    fautes = []
    try:
        with sync_playwright() as p:
            try: nav = p.chromium.launch()
            except Exception: nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')

            def ouvrir(chemin='', a=api, base=neuf, mel=None, attendre=True, **k):
                ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', **k)
                mods = '["journee+css", "melangeuse"]' if mel is not None else '["journee+css"]'
                ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body='self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.7.0", modules: %s, tesseract: "", kevinApiUrl: ""};' % (a, mods)))
                if mel is not None: ctx.route('**/modules/melangeuse.js', lambda r: r.fulfill(content_type='application/javascript', body=FAUX_MEL % mel))
                page = ctx.new_page()
                page.on('console', lambda m: fautes.append(m.text) if m.type == 'error' and 'ERR_INTERNET_DISCONNECTED' not in m.text else None)
                page.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else fautes.append(str(e)))   # service worker bloqué par le test : reg absent
                page.goto(base + 'index.html' + chemin)
                if attendre: page.wait_for_selector('.view:not(.hide)', timeout=15000)
                return page

            def photo(page, nom): page.wait_for_timeout(300); page.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)

            def faire_entrer(k, prenom):
                k.click(f'.adm-pers[data-p="{prenom}"] [data-entrer]'); k.wait_for_selector(f'.adm-pers[data-p="{prenom}"] .adm-code')
                return k.inner_text(f'.adm-pers[data-p="{prenom}"] .adm-code').strip()

            # 1. Kevin donne, Léa tape
            k = ouvrir('?cle=KEVINTESTANCIENLIEN1#admin'); k.wait_for_selector('.adm-pers')
            note(k.locator('[data-entrer]').count() == 2 and k.locator('.adm-pers[data-p="Kevin"] [data-entrer]').count() == 0, 'bouton « Faire entrer » pour Léa et Tom, pas pour Kevin')
            note(k.inner_text('.adm-pers[data-p="Léa"] [data-entrer]') == 'Faire entrer Léa', 'le bouton dit « Faire entrer Léa »')
            c0 = faire_entrer(k, 'Tom'); code = faire_entrer(k, 'Léa')
            t = k.inner_text('.adm-pers[data-p="Léa"] [data-code]')
            note(bool(re.fullmatch(r'\d{6}', code)) and '15 minutes' in t and '1. Ajoute l\'icône. 2. Ouvre-la. 3. Tape le code.' in t, 'Kevin voit le code, « 15 minutes, une seule fois », et le texte pour iPhone')
            note(k.locator('.adm-code').count() == 1, 'nouveau code : l\'ancien disparaît de l\'écran de Kevin')
            photo(k, '01_kevin_code')
            note(code not in k.evaluate("JSON.stringify({...localStorage}) + JSON.stringify({...sessionStorage})"), 'le code n\'est pas gardé sur le téléphone de Kevin')
            l = ouvrir('#accueil')
            note(l.evaluate("document.querySelector('#cxKevin').getBoundingClientRect().top < document.querySelector('#cxEtape1').getBoundingClientRect().top") and l.is_visible('#cxMail') and l.locator('.cx-secours').count() == 1, 'connexion : code de Kevin d\'abord, mail et ancien lien dessous')
            note(not l.is_visible('#cxIphone'), 'Android : pas les 3 étapes iPhone'); photo(l, '02_connexion')
            l.fill('#cxEntree', '123'); l.click('#cxEntrer'); note('6 chiffres' in l.inner_text('#cxMsg'), 'code trop court : dit sur place')
            faux = next(x for x in ('111111', '222222', '333333') if x not in (code, c0))
            l.fill('#cxEntree', faux); l.wait_for_selector('#cxMsg .alert.b:has-text("ne marche pas")')
            t = l.inner_text('#cxMsg'); note('nouveau code à Kevin' in t and 'Léa' not in t and 'Tom' not in t and l.input_value('#cxEntree') == '', 'code faux : message clair, aucun prénom, case vidée'); photo(l, '03_code_faux')
            l.fill('#cxEntree', code); l.wait_for_selector('#v-accueil:not(.hide)', timeout=15000)
            note('Bonjour Léa' in l.inner_text('#v-accueil') and bool(re.match(r'^ap_[a-f0-9]{64}$', l.evaluate("localStorage.getItem('arvorik_jeton')"))), 'bon code : accueil de Léa, jeton gardé')
            l.evaluate("location.hash = 'appli'"); l.wait_for_timeout(500); note('code de Kevin' in l.inner_text('#infoConnexion'), 'Cette appli : connectée par « code de Kevin »')
            x = ouvrir('#accueil'); x.fill('#cxEntree', code); x.wait_for_selector('#cxMsg .alert.b'); note(x.is_visible('#v-cle'), 'même code sur un 2e téléphone : refusé')
            x.fill('#cxMail', 'tom@ferme-test.invalid'); x.click('#cxDemander'); x.wait_for_selector('#cxEtape2:not(.hide)')
            note(not x.is_visible('#cxEntree'), 'pendant le code par mail : un seul champ de code à l\'écran')
            x.fill('#cxCode', lire(api, '/code?mail=tom@ferme-test.invalid')['code']); x.wait_for_selector('#v-accueil:not(.hide)', timeout=15000); note('Bonjour Tom' in x.inner_text('#v-accueil'), 'le mail marche toujours')
            y = ouvrir('?cle=LEATESTANCIENLIEN01#accueil'); y.wait_for_selector('#v-accueil:not(.hide)'); note('Bonjour Léa' in y.inner_text('#v-accueil'), 'l\'ancien lien marche toujours')

            # 2. retirer le téléphone
            l.evaluate("['arvorik_c1_jour|[]', 'arvorik_s6_essai', 'arvorik_stocks_etat', 'arvorik_gnr_cache'].forEach(c => localStorage.setItem(c, '{\"t\":1}'))")
            l.context.set_offline(True)
            l.evaluate("ARVORIK.socle.api('messages.envoyer', {a: 'kevin', texte: 'Saisie en attente', _ecriture: true})"); l.wait_for_timeout(500)
            k.click('#adminOnglets [data-a=personnes]'); k.wait_for_selector('.adm-pers[data-p="Léa"] [data-retirer]')
            k.once('dialog', lambda d: d.accept()); k.click('.adm-pers[data-p="Léa"] [data-retirer]'); k.wait_for_timeout(800)
            l.context.set_offline(False); l.wait_for_selector('#v-cle:not(.hide)', timeout=40000)
            note('plus reconnu' in l.inner_text('#cxMsg') and 'code à Kevin' in l.inner_text('#cxMsg'), 'téléphone retiré : « plus reconnu… Demande un code à Kevin »')
            cles = l.evaluate("Object.keys(localStorage)")
            note(not [c for c in cles if re.match(r'arvorik_(c1_|s6_|jeton|cle|profil|stocks_etat|gnr_cache|entree)', c)], f'chiffres, jeton et profil effacés (reste : {cles})')
            note(l.evaluate("ARVORIK.socle.file().then(f => f.map(x => x.donnees.texte).join())") == 'Saisie en attente', 'la saisie en attente est gardée'); photo(l, '04_retire')
            l.fill('#cxEntree', faire_entrer(k, 'Léa')); l.wait_for_selector('#v-accueil:not(.hide)', timeout=15000); l.wait_for_timeout(1500)
            note(l.evaluate("ARVORIK.socle.file().then(f => f.length)") == 0, 'après un nouveau code : la saisie en attente est partie')

            # 3. iPhone
            i = ouvrir('#accueil', user_agent=IPHONE); t = i.inner_text('#cxIphone')
            note(i.is_visible('#cxIphone') and t.index('Ajoute l\'icône') < t.index('Ouvre-la') < t.index('Tape le code'), 'iPhone dans Safari : 1. Ajoute l\'icône. 2. Ouvre-la. 3. Tape le code.'); photo(i, '05_iphone')
            jp = ouvrir('#accueil', attendre=False, user_agent=IPHONE)
            jp.add_init_script("Object.defineProperty(navigator, 'standalone', {value: true})"); jp.reload()
            jp.wait_for_selector('#v-cle:not(.hide)'); note(not jp.is_visible('#cxIphone') and jp.is_visible('#cxEntree'), 'iPhone depuis l\'icône : la case du code, sans les 3 étapes')

            # 4. versions croisées
            v = ouvrir('#accueil', a=api064); v.fill('#cxEntree', '482913'); v.wait_for_selector('#cxMsg .alert.w')
            note('Le serveur n\'est pas encore à jour, préviens Kevin' in v.inner_text('#cxMsg'), 'serveur 0.6.4 : « Le serveur n\'est pas encore à jour, préviens Kevin »'); photo(v, '06_vieux_serveur')
            J = lire(api064, '/journal')['lignes']; note(any('auth.code' in r for r in J) and '482913' not in json.dumps(J), 'serveur 0.6.4 : le code tapé n\'est pas dans son journal')
            v.fill('#cxMail', 'lea@ferme-test.invalid'); v.click('#cxDemander'); v.wait_for_selector('#cxEtape2:not(.hide)')
            v.fill('#cxCode', lire(api064, '/code?mail=lea@ferme-test.invalid')['code']); v.wait_for_selector('#v-accueil:not(.hide)', timeout=15000); note(True, 'serveur 0.6.4 : le mail marche')
            k4 = ouvrir('?cle=KEVINTESTANCIENLIEN1#admin', a=api064); k4.wait_for_selector('.adm-pers'); k4.click('.adm-pers[data-p="Léa"] [data-entrer]'); k4.wait_for_selector('[data-code] .alert.b')
            note('pas encore à jour' in k4.inner_text('.adm-pers[data-p="Léa"] [data-code]'), 'serveur 0.6.4 : « Faire entrer » le dit à Kevin')
            o = ouvrir('#accueil', base=vieux); note(o.locator('#cxEntree').count() == 0, '(téléphone 0.6.4 : bien l\'ancien écran)')
            o.fill('#cxMail', 'lea@ferme-test.invalid'); o.click('#cxDemander'); o.wait_for_selector('#cxEtape2:not(.hide)')
            o.fill('#cxCode', lire(api, '/code?mail=lea@ferme-test.invalid')['code']); o.wait_for_selector('#v-accueil:not(.hide)', timeout=15000)
            note('Bonjour Léa' in o.inner_text('#v-accueil'), 'téléphone 0.6.4 + serveur neuf : le mail marche')
            o2 = ouvrir('?cle=KEVINTESTANCIENLIEN1#admin', base=vieux); o2.wait_for_selector('.adm-pers'); note(o2.locator('.adm-pers').count() == 3, 'téléphone 0.6.4 + serveur neuf : Administration marche')

            # 5. carte « prête »
            LEA = '?cle=LEATESTANCIENLIEN01'
            def carte(pret, h='#accueil', cle=LEA):
                pg = ouvrir(cle + h, mel=pret); pg.wait_for_timeout(1000); return pg
            m = carte(PRET % CARTE); z = m.locator('#cartePrete .prete'); t = m.inner_text('#cartePrete')
            note(z.count() == 1 and 'Ta mélangeuse est prête' in t and t.count(' kg') == 8 and re.search(r'10\s000 kg', t) is not None, 'carte prête : 7 aliments et le total')
            note('Soja <b>' in t, 'nom d\'aliment affiché comme du texte'); note(m.evaluate("document.querySelector('.prete').getBoundingClientRect().bottom <= document.querySelector('#v-accueil').getBoundingClientRect().top"), 'carte au-dessus de l\'écran d\'ouverture')
            note(m.evaluate("document.documentElement.scrollWidth <= 390"), 'rien ne dépasse en largeur'); photo(m, '07_prete')
            m.click('#preteOuvrir'); m.wait_for_timeout(500); note(m.evaluate("window.OUVERT") == 1 and 'Écran mélangeuse' in m.inner_text('#v-module') and z.count() == 0, '« Commencer » ouvre la mélangeuse, la carte part')
            m = carte(PRET % CARTE, '#messages'); note(m.locator('.prete').count() == 1 and m.is_visible('#v-messages'), 'carte aussi quand l\'appli s\'ouvre sur un autre écran')
            m.evaluate("location.hash = 'plus'"); m.wait_for_timeout(300); note(m.locator('.prete').count() == 0, 'elle part au changement d\'écran')
            m = carte(PRET % CARTE); m.click('#preteFermer'); note(m.locator('.prete').count() == 0 and m.is_visible('#v-accueil'), '« Plus tard » la ferme')
            m = carte(PRET % CARTE.replace('sure: true', 'sure: false')); t = m.inner_text('#cartePrete'); note('provisoire' in t and 'est prête' not in t and 'Poids provisoires.' in t, 'sans cause (serveur plus ancien) : « Poids provisoires. »'); photo(m, '08_provisoire')
            for cause, dit in [("'refus'", 'Les refus ne sont pas encore notés : poids provisoires.'), ("'validation'", "Kevin n'a pas encore validé la ration : poids provisoires."), ('null', 'Poids provisoires.'), ("'autre'", 'Poids provisoires.')]:
                m = carte(PRET % CARTE.replace('sure: true', 'sure: false, cause: ' + cause)); note(m.inner_text('#cartePrete .alert').strip() == dit, f'cause {cause} : « {dit} »')
            m = carte(PRET % CARTE.replace('sure: true', "sure: true, alerte: 'Analyse des matières sèches pas lue.', aJour: false, heure: '7 h 10'")); t = m.locator('#cartePrete .alert').all_inner_texts()
            note(t == ['Analyse des matières sèches pas lue.', 'Plan de 7 h 10, pas à jour.'] and m.evaluate("document.querySelector('[data-ms]').getBoundingClientRect().height") < 60, f'analyses pas lues (une ligne orange) et plan pas à jour : {t}'); photo(m, '09_alertes')
            for nom, pret, cle in [('fonction absente', '', LEA), ('null', PRET % 'null', LEA), ('carte d\'un autre', PRET % CARTE, '?cle=TOMTESTANCIENLIEN01'), ('réponse incomplète', PRET % "{pour: 'Léa'}", LEA),
                                   ('erreur du module', ", pret() { throw new Error('essai'); }", LEA)]:
                m = carte(pret, cle=cle); note(m.locator('.prete').count() == 0 and m.is_visible('#v-accueil') and not m.inner_text('#bMsg').strip(), f'{nom} : pas de carte, aucune erreur')
            m = carte(PRET % CARTE.replace('window.OUVERT = 1;', "throw new Error('Pas possible');")); m.click('#preteOuvrir'); m.wait_for_timeout(300); note('Pas possible' in m.inner_text('#bMsg'), '« Commencer » qui échoue : dit à l\'écran')
            m = carte(PRET % ("(await new Promise(r => setTimeout(r, 2500)), " + CARTE + ")")); m.evaluate("location.hash = 'messages'"); m.wait_for_timeout(2500); note(m.locator('.prete').count() == 0, 'réponse en retard, écran déjà changé : pas de carte')
            m = carte(PRET % CARTE); m.click('#preteFermer')
            retour = """min => { const v = Date.now, h = x => { Object.defineProperty(document, 'hidden', {value: x, configurable: true}); document.dispatchEvent(new Event('visibilitychange')); };
              h(true); Date.now = () => v() + min * 60000; h(false); Date.now = v; }"""
            m.evaluate(retour, 5); m.wait_for_timeout(300); a5 = m.locator('.prete').count(); m.evaluate(retour, 11); m.wait_for_timeout(500)
            note(a5 == 0 and m.locator('.prete').count() == 1, 'appli rouverte sans être relancée : la carte revient après 10 min, pas avant')
            note(not fautes, 'aucune erreur de page' + ('' if not fautes else ' : ' + ' | '.join(fautes[:5])))
            nav.close()
    finally:
        pa.terminate(); pb.terminate()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


main()
