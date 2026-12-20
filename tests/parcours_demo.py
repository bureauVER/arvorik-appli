"""Parcours démo COMPLET de l'appli intégrée (vrai socle + vrais modules), comme sur un téléphone (390 × 844).
Pour Kevin, Matteo (chauffeur), Xavier (salarié) et Vitalac (nutritionniste) : chaque onglet du bas, chaque sous-onglet,
chaque écran de Plus, chaque onglet interne des modules. Échoue s'il y a une erreur dans la console, un écran
« Cet écran a un problème », ou un « € » visible pour un salarié, un chauffeur ou un nutritionniste.
v0.4 : + parcours « première connexion par code mail » contre le VRAI Api.gs (faux serveur Node, faux MailApp :
tests/faux_serveur_api.js) : adresse, code, code faux, connexion, blocage après 5 codes faux, Kevin (Personnes,
Historique, retrait d'un téléphone) ; et contrôle que CHAQUE appel à l'API (lecture comprise) a fait UNE ligne de journal.
v0.5 : navigation par le menu à gauche (les groupes s'ouvrent par leur adresse #alim, #veaux…), barre rouge du bas
(menu, « + » nouvelle saisie, micro), Ma journée (accueil), Consignes, Équipe ; captures ordinateur (1280 px) pour Kevin et Xavier.
Usage : python3 tests/parcours_demo.py [dossier des captures]"""
import json, os, re, subprocess, sys, pathlib, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path('/tmp/arvorik_captures')
CAPT.mkdir(parents=True, exist_ok=True)
FAUX_TESSERACT = """window.Tesseract = {createWorker: async () => ({
  setParameters: async () => {}, recognize: async () => ({data: {text: '39.2', confidence: 80}})})};"""
PERSONNES = ['Kevin', 'Matteo', 'Xavier', 'Elise', 'Vitalac', 'Vitalac+coche']   # Vitalac+coche : Kevin lui a ouvert la Partie Kevin
SANS_EURO = {'Matteo', 'Xavier', 'Elise', 'Vitalac'}   # Vitalac+coche : chiffres de la Partie Kevin permis (cochés par Kevin)
ONGLETS_INTERNES = '#v-module .rf-onglets [data-o], #v-module .mg-onglets [data-o], #v-module .repro-onglet[data-o], #v-module .stk-onglets [data-o], #v-module [data-onglet]'


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    ok, ko, resume = [], [], {}

    def note(c, m):
        (ok if c else ko).append(m)
        if not c: print('ECHEC ' + m)

    with sync_playwright() as p:
        try: nav = p.chromium.launch()
        except Exception: nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for qui in PERSONNES:
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
            ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(content_type='application/javascript', body=FAUX_TESSERACT))
            page = ctx.new_page()
            erreurs, n, vus = [], [0], []
            page.on('console', lambda m: erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
            page.on('pageerror', lambda e: erreurs.append(f'pageerror: {e}'))

            def capture(nom):
                n[0] += 1
                page.wait_for_timeout(900)
                txt = page.inner_text('body')
                f = CAPT / f'{qui.replace("+", "_")}_{n[0]:02d}_{re.sub(r"[^a-z0-9]+", "_", nom.lower()).strip("_")}.png'
                page.screenshot(path=str(f), full_page=False)
                vus.append(nom)
                note('Cet écran a un problème' not in txt, f'{qui} › {nom} : écran sans erreur')
                note(page.evaluate('document.documentElement.scrollWidth') <= 390, f'{qui} › {nom} : rien ne dépasse à droite (pas de défilement de côté)')
                note('pas accès à cet écran' not in txt and 'Écran inconnu' not in txt, f'{qui} › {nom} : pas de message « pas accès » ni « écran inconnu »')
                if qui in SANS_EURO:
                    note('€' not in txt, f'{qui} › {nom} : aucun « € » visible')

            demo = qui.split('+')[0]
            if qui.endswith('+coche'):   # état démo : Kevin a coché l'écran Nutritionniste pour Vitalac (avant le chargement de l'appli)
                page.add_init_script("try { const g = JSON.parse(sessionStorage.getItem('arvorik_demo') || '{}'); g.droits = {Vitalac: {nutritionniste: true}}; sessionStorage.setItem('arvorik_demo', JSON.stringify(g)); } catch (e) {}")
            page.goto(f'{base}index.html?demo={demo}#accueil')
            page.wait_for_selector('#v-accueil:not(.hide)', timeout=15000)
            page.wait_for_timeout(1500)
            capture('accueil')
            note(page.locator('#barre #bPlus').count() == 1, f'{qui} › barre rouge du bas avec le « + »')
            if demo != 'Vitalac':
                note('/' in page.inner_text('#journeeAccueil .compteur'), f'{qui} › Ma journée : compteur faits / total')
            page.click('#bMenu'); capture('menu')
            page.click('#menuFermer'); page.wait_for_timeout(300)
            page.click('#bPlus'); page.wait_for_selector('#feuilleListe [data-saisie], #feuilleListe .card'); capture('nouvelle saisie')
            page.click('#feuilleFermer'); page.wait_for_timeout(300)
            # groupes : chaque groupe, et chaque sous-onglet
            for v in ['alim', 'veaux', 'sante']:
                page.evaluate(f"location.hash = '{v}'"); page.wait_for_timeout(600)
                sous = page.locator('#sousNav:not(.hide) button').all_inner_texts()
                if not sous:
                    capture(v)
                for t in sous:
                    page.click(f'#sousNav button:has-text("{t}")')
                    capture(f'{v} {t}')
                    internes(page, capture, f'{v} {t}')
            page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(600)
            capture('plus')
            entrees = page.locator('#v-plus [data-h2]').evaluate_all('l => l.map(b => [b.dataset.h2, b.innerText.split("\\n")[0]])')
            for h, titre in entrees:
                page.evaluate(f"location.hash = {h!r}"); page.wait_for_timeout(600)
                capture(f'plus {titre}')
                if h.startswith('m/'): internes(page, capture, f'plus {titre}')
                if h == 'admin':
                    for a in ['droits', 'reglages', 'photos', 'historique']:
                        page.click(f'#adminOnglets [data-a={a}]'); capture(f'admin {a}')
                    page.select_option('#adminCorps [data-hf=prenom]', 'Matteo'); page.click('#admHistVoir'); capture('admin historique filtre Matteo')
                    t = page.inner_text('#admHist')
                    note('Matteo' in t and 'Xavier' not in t, f'{qui} › historique filtré sur une personne')
            if qui == 'Kevin':
                page.evaluate("location.hash = 'plus'"); page.wait_for_timeout(400)   # v0.6.1 : plus de bouton « Partie Kevin » dans l'en-tête
                note(page.inner_text('header').strip() == 'Arvorik', f'{qui} › en-tête « Arvorik » seul')
                k1 = page.locator('#plusKevinListe [data-h2]').first
                if k1.count(): k1.click(); page.wait_for_timeout(500)
                capture('Partie Kevin depuis Plus')
            if qui in ('Matteo', 'Kevin'):   # GNR (G1) : plus de choix « chauffeur » sur l'écran Plein, la personne connectée est notée
                page.evaluate("ARVORIK.socle.aller('gnr', {onglet: 'plein'})"); page.wait_for_timeout(900)
                capture('GNR plein sans choix du chauffeur')
                note(page.locator('#v-module select[name=chauffeur]').count() == 0 and 'Noté par' in page.inner_text('#v-module'), f'{qui} › GNR Plein : pas de choix du chauffeur, « Noté par {qui} »')
            # modules visibles mais pas encore vus (accès direct)
            mods = page.evaluate("ARVORIK.socle.visibles()")
            resume[qui] = {'modules': mods}
            for m in mods:
                page.evaluate(f"location.hash = 'm/{m}'"); page.wait_for_timeout(500)
                capture(f'module {m}')
            if qui in ('Kevin', 'Xavier'):   # ordinateur (piloter) : menu fixe, tuiles, tableaux
                page.set_viewport_size({'width': 1280, 'height': 860})
                for h in ['accueil', 'm/equipe', 'm/consignes']:
                    page.evaluate(f"location.hash = '{h}'"); page.wait_for_timeout(1200)
                    f = CAPT / f'{qui}_ordinateur_{h.replace("/", "_")}.png'; page.screenshot(path=str(f))
                    note('Cet écran a un problème' not in page.inner_text('body') and page.evaluate('document.documentElement.scrollWidth') <= 1280, f'{qui} › ordinateur {h} : sans erreur, rien ne dépasse')
                page.evaluate("location.hash = 'm/equipe'"); page.wait_for_timeout(1000)
                note('Avancement de chacun' in page.inner_text('#v-module') and page.is_visible('#menuListe'), f'{qui} › Équipe sur ordinateur : tableau d\'avancement, menu fixe')
                page.set_viewport_size({'width': 390, 'height': 844})
            note(not erreurs, f'{qui} : aucune erreur console' + ('' if not erreurs else ' : ' + ' | '.join(erreurs[:6])))
            resume[qui]['ecrans'] = len(vus)
            print(f'{qui} : {len(vus)} écrans, modules visibles : {", ".join(mods)} ; erreurs console : {len(erreurs)}')
            ctx.close()
        parcours_connexion(nav, base, note)
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


def parcours_connexion(nav, base, note):
    """Première connexion par code mail, contre le VRAI apps-script/Api.gs (faux serveur Node + faux MailApp)."""
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True)
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    lire = lambda chemin: json.loads(urllib.request.urlopen(api + urllib.parse.quote(chemin, safe='/?=&')).read().decode())
    config = ('self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.5.0", modules: [], tesseract: "", kevinApiUrl: ""};' % api)
    appels = []
    n = [0]

    def ouvrir():
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
        ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config))
        page = ctx.new_page()
        err = []
        page.on('console', lambda m: err.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: err.append(str(e)))
        page.on('request', lambda r: appels.append(json.loads(r.post_data or '{}')) if r.method == 'POST' and r.url.startswith(api) else None)
        return ctx, page, err

    def capture(page, nom):
        n[0] += 1
        page.wait_for_timeout(500)
        page.screenshot(path=str(CAPT / f'Connexion_{n[0]:02d}_{re.sub(r"[^a-z0-9]+", "_", nom.lower()).strip("_")}.png'))

    try:
        # Léa : adresse → code → un code faux → bon code → accueil
        ctx, page, err = ouvrir()
        page.goto(base + 'index.html#accueil'); page.wait_for_selector('#v-cle:not(.hide)')
        capture(page, 'premiere ouverture adresse mail')
        page.fill('#cxMail', 'inconnu@ferme-test.invalid'); page.click('#cxDemander'); page.wait_for_selector('#cxMsg .alert.b')
        note('pas dans la liste' in page.inner_text('#cxMsg'), 'connexion : adresse absente de l\'onglet Personnes refusée')
        capture(page, 'adresse inconnue refusee')
        page.fill('#cxMail', 'lea@ferme-test.invalid'); page.click('#cxDemander'); page.wait_for_selector('#cxEtape2:not(.hide)')
        capture(page, 'code envoye par mail')
        code = lire('/code?mail=lea@ferme-test.invalid')['code']
        note(bool(code) and len(code) == 6, 'connexion : le faux MailApp a reçu un code à 6 chiffres')
        faux = '000000' if code != '000000' else '111111'
        page.fill('#cxCode', faux); page.wait_for_selector('#cxMsg .alert.b')
        note('Il te reste 4 essais' in page.inner_text('#cxMsg'), 'connexion : code faux → « il te reste 4 essais »')
        capture(page, 'code faux')
        page.fill('#cxCode', code)
        page.wait_for_selector('#v-accueil:not(.hide)', timeout=15000); page.wait_for_timeout(800)
        note('Bonjour Léa' in page.inner_text('#v-accueil'), 'connexion : bon code → accueil de Léa')
        note(re.match(r'^ap_[a-f0-9]{64}$', page.evaluate("localStorage.getItem('arvorik_jeton') || ''")) is not None, 'connexion : jeton d\'appareil gardé sur le téléphone')
        capture(page, 'connectee accueil')
        page.evaluate("location.hash = 'appli'"); page.wait_for_timeout(800)
        note('code mail' in page.inner_text('#infoConnexion'), 'Cette appli : « connecté par code mail »')
        capture(page, 'cette appli connexion')
        page.evaluate("location.hash = 'messages'"); page.wait_for_timeout(1200)
        J = lire('/journal')['lignes']
        note(any(l[1] == 'Léa' and l[2] == 'socle.vu' and l[7] == 'lecture' and str(l[5]) for l in J), 'historique : l\'écran Messages ouvert par Léa est noté (lecture, appareil)')
        note(not err, 'connexion (Léa) : aucune erreur console' + ('' if not err else ' : ' + ' | '.join(err[:4])))
        # Tom : 5 codes faux → blocage
        ctx2, p2, err2 = ouvrir()
        p2.goto(base + 'index.html'); p2.wait_for_selector('#v-cle:not(.hide)')
        p2.fill('#cxMail', 'tom@ferme-test.invalid'); p2.click('#cxDemander'); p2.wait_for_selector('#cxEtape2:not(.hide)')
        bon = lire('/code?mail=tom@ferme-test.invalid')['code']; faux = '123456' if bon != '123456' else '654321'
        for i in range(5):
            p2.fill('#cxCode', ''); p2.fill('#cxCode', faux); p2.wait_for_timeout(700)
        note('bloqué 15 minutes' in p2.inner_text('#cxMsg'), 'connexion : 5 codes faux → bloqué 15 minutes')
        capture(p2, 'cinq codes faux bloque')
        p2.fill('#cxCode', bon); p2.wait_for_timeout(800)
        note('Trop de codes faux' in p2.inner_text('#cxMsg') and p2.is_visible('#v-cle'), 'connexion : pendant le blocage, même le bon code est refusé')
        ctx2.close()
        # Kevin (ancien lien, en secours) : Personnes (adresses, téléphones), Historique, retrait du téléphone de Léa
        ctx3, p3, err3 = ouvrir()
        p3.goto(base + 'index.html?cle=KEVINTESTANCIENLIEN1#admin'); p3.wait_for_selector('#v-admin:not(.hide)', timeout=15000); p3.wait_for_selector('.adm-pers')
        t = p3.inner_text('#adminCorps')
        note('lea@ferme-test.invalid' in p3.content() and 'téléphone' in t, 'Administration › Personnes : adresse et téléphone de Léa')
        capture(p3, 'kevin personnes adresses telephones')
        p3.click('#adminOnglets [data-a=historique]'); p3.wait_for_selector('#admHist')
        capture(p3, 'kevin historique')
        p3.select_option('[data-hf=prenom]', 'Léa'); p3.click('#admHistVoir'); p3.wait_for_timeout(700)
        th = p3.inner_text('#admHist')
        note('Léa' in th and 'Tom' not in th and 'connexion' in th and 'lecture' in th, 'Historique : filtre Léa (connexion, lectures)')
        capture(p3, 'kevin historique filtre lea')
        p3.select_option('[data-hf=prenom]', ''); p3.select_option('[data-hf=type]', 'connexion'); p3.click('#admHistVoir'); p3.wait_for_timeout(700)
        note('bloqué' in p3.inner_text('#admHist'), 'Historique : le blocage de Tom est visible (type connexion)')
        capture(p3, 'kevin historique connexions')
        p3.click('#adminOnglets [data-a=personnes]'); p3.wait_for_selector('.adm-pers')
        p3.once('dialog', lambda d: d.accept())
        p3.click('.adm-pers[data-p="Léa"] [data-retirer]'); p3.wait_for_timeout(900)
        capture(p3, 'kevin telephone de lea retire')
        note(not err3, 'Kevin : aucune erreur console' + ('' if not err3 else ' : ' + ' | '.join(err3[:4])))
        ctx3.close()
        # Léa rouvre l'appli : téléphone retiré → écran de connexion
        page.goto(base + 'index.html?rouvert=1#accueil'); page.wait_for_selector('#v-cle:not(.hide)', timeout=15000)
        note('plus reconnu' in page.inner_text('#cxMsg'), 'téléphone retiré par Kevin : Léa revoit l\'écran de connexion')
        capture(page, 'telephone retire reconnexion')
        ctx.close()
        # chaque appel à l'API = une ligne de journal (sauf la relève automatique des messages)
        J = lire('/journal')['lignes']
        attendus = [a for a in appels if not (a.get('_auto') and a.get('action') == 'socle.messages')]
        # v0.5.8 : les écrans ouverts arrivent par paquets (_vus) avec un autre appel, ou au départ de la page (sendBeacon,
        # pas toujours vu par le navigateur de test) : une ligne « socle.vu » chacun, en plus des lignes des appels
        n_vus = sum(len(a.get('_vus') or []) for a in appels)
        J_appels = [l for l in J if l[2] != 'socle.vu']
        J_vus = [l for l in J if l[2] == 'socle.vu']
        note(len(J_appels) == len(attendus), f'historique : {len(attendus)} appels à l\'API (lectures comprises) = {len(J_appels)} lignes de journal')
        note(len(J_vus) >= n_vus and len(J_vus) >= 2, f'écrans ouverts : {len(J_vus)} lignes « socle.vu » (dont {n_vus} envoyées avec un autre appel)')
        note(not any(a.get('action') == 'socle.vu' for a in appels), 'v0.5.8 : plus aucun appel « socle.vu » (écrans ouverts envoyés avec les autres appels)')
        note(not any(re.search(r'ap_[a-f0-9]{20,}', json.dumps(l)) for l in J), 'historique : aucun jeton dans le journal')
    finally:
        proc.terminate()


def internes(page, capture, nom):
    """onglets internes d'un module (Refus, Mélangeuse, Stocks, Repro, GNR)"""
    l = page.locator(ONGLETS_INTERNES)
    vals = l.evaluate_all('l => l.map(b => [b.dataset.o ? "data-o" : "data-onglet", b.dataset.o || b.dataset.onglet, b.innerText.trim().split("\\n")[0]])')
    for attr, v, t in vals[1:]:
        b = page.locator(f'#v-module [{attr}="{v}"]').first
        if b.count() and b.is_visible():
            b.click(); capture(f'{nom} › {t or v}')


if __name__ == '__main__':
    main()
