"""Lot 2, D-06 : la page « Ration » en trois blocs (ration, distribué, bilan), 390 × 844, VRAIS .gs sur faux Google, personnes et ration INVENTÉES.
Qui voit quoi, volets, panne du bilan, lien « bloc » suivi une fois, redessin, nombre d'appels (branche contre origin/main), forme.
CHROME=… python3 tests/ration_blocs_playwright.py [dossier des captures]"""
import io, http.server, json, os, pathlib, re, socketserver, subprocess, sys, tarfile, tempfile, threading, traceback, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from menu_playwright import SERVEUR_JS
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ration_blocs'); CAPT.mkdir(parents=True, exist_ok=True)
QUI = {'Kevin': 'KEVINTESTANCIENLIEN1', 'responsable': 'MARCTESTANCIENLIEN01', 'salarié': 'TOMTESTANCIENLIEN001', 'chauffeur': 'LEATESTANCIENLIEN01', 'nutritionniste': 'NINATESTANCIENLIEN01'}
ALIM = [('A901', 'Foin inventé', 'fourrage', 2, 80), ('A902', 'Orge inventée', 'concentre', 1.8, 90), ('A904', 'Herbe inventée', 'fourrage', 5, 25)]
ok, ko = [], []


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


def statique(racine):
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(s, *a, **k): super().__init__(*a, directory=str(racine), **k)
        def log_message(s, *a): pass
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class Monde:
    def __init__(s, racine, tmp):
        s.racine = racine
        s.st = statique(racine)
        s.pr = subprocess.Popen(['node', str(tmp / 's.js')], stdout=subprocess.PIPE, text=True, env={**os.environ, 'RACINE': str(racine), 'FAUX': str(RACINE / 'tests')})
        s.api = f"http://127.0.0.1:{json.loads(s.pr.stdout.readline())['port']}/exec"
        s.n = 0
        for code, nom, cat, _, ms in ALIM:
            s.ecrire('aliments.ecrire', code=code, nom=nom, categorie=cat, msDefaut=ms, du='2026-01-01')
        s.ecrire('rationref.enregistrer', lot='VL_BREHAND', du='2026-12-01', motif='essai', confirme=True,
                 lignes=[{'ordre': i + 1, 'code': c, 'aliment': nom, 'type_valeur': 'kg_ms_vache', 'valeur': v, 'ou': 'melangeuse'} for i, (c, nom, _, v, _m) in enumerate(ALIM)])

    def appel(s, action, cle=QUI['Kevin'], **d):
        return json.loads(urllib.request.urlopen(s.api, data=json.dumps({'_cle': cle, 'action': action, **d}).encode()).read())

    def ecrire(s, action, **d):
        s.n += 1
        r = s.appel(action, _ecriture=True, _id=f'essai{s.n:06d}', id=f'essai{s.n:06d}', **d)
        if not r.get('ok'): print('   (refus en préparation : %s : %s)' % (action, r.get('erreur')))

    def fin(s): s.pr.terminate(); s.st.shutdown()


class Tel:
    def __init__(s, nav, monde, qui, h='m/ration', panne=()):
        s.qui, s.appels, s.err = qui, [], []
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{monde.api}"', (monde.racine / 'config.js').read_text(encoding='utf8'))
        c = s.c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(8000)
        c.route('https://**', lambda r: r.abort())
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))

        def exec_(r):
            d = json.loads(r.request.post_data or '{}'); s.appels.append(d.get('action'))
            if d.get('action') in panne: return r.fulfill(content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body='{"ok": false, "erreur": "Panne inventée."}')
            try: r.fulfill(response=r.fetch())
            except Exception: pass
        c.route(monde.api + '*', exec_)
        s.p = p = c.new_page()
        p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else s.err.append(str(e)))
        p.goto(f'http://127.0.0.1:{monde.st.server_address[1]}/index.html?cle={QUI[qui]}#{h}')
        p.wait_for_function('window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom', timeout=15000)
        p.wait_for_timeout(3000)

    def blocs(s): return [x for x in ('rt-jour', 'rt-distribue', 'rt-bilan') if s.p.locator('#' + x).count()]
    def bas(s): s.p.evaluate('scrollTo(0, document.body.scrollHeight)'); s.p.wait_for_timeout(1500); s.p.evaluate('scrollTo(0, document.body.scrollHeight)'); s.p.wait_for_timeout(1500)

    def forme(s, quoi):
        r = s.p.evaluate("""() => ({l: document.documentElement.scrollWidth, petits: [...document.querySelectorAll('#v-module button, #v-module summary, #v-module select, #v-module input:not([type=hidden]):not([type=checkbox]):not([type=radio]), #sousNav button')]
          .filter(b => b.offsetParent && (b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 43.5)).map(b => (b.textContent || b.type || '').trim().slice(0, 20) + ' ' + Math.round(b.getBoundingClientRect().width) + '×' + Math.round(b.getBoundingClientRect().height))})""")
        note(r['l'] <= 390 and not r['petits'], f"6. {quoi} : pas de défilement de côté ({r['l']} px), boutons ≥ 44 px {r['petits'][:5]}")

    def capture(s, n): s.p.screenshot(path=str(CAPT / n), full_page=True)

    def fin(s):
        if s.err: note(False, f'{s.qui} : erreurs JavaScript {s.err[:3]}')
        s.c.unroute_all(behavior='ignoreErrors'); s.c.close()


def qui_voit(nav, M):
    attendu = {'Kevin': ['rt-jour', 'rt-distribue', 'rt-bilan'], 'responsable': ['rt-distribue', 'rt-bilan'], 'salarié': ['rt-distribue'], 'chauffeur': ['rt-distribue']}
    for qui, b in attendu.items():
        t = Tel(nav, M, qui); t.bas()
        note(t.blocs() == b, f'1. {qui} : blocs {t.blocs()} (attendu {b})')
        note('Ce qui a été distribué' in t.p.inner_text('#v-module'), f'1. {qui} : le distribué est rempli')
        if 'rt-bilan' in b: note(t.p.locator('#rt-bilan').inner_text().strip() != '', f'1. {qui} : le bilan est rempli')
        if qui in ('salarié', 'chauffeur'):
            interdits = [a for a in t.appels if a and (a.startswith('rationref.') or a.startswith('bilan.') or a in ('historique.trous', 'historique.rien'))]
            note(not interdits, f'1. {qui} : aucun appel ration, bilan ni rattrapage ({interdits})')
        if qui == 'responsable':
            note(not any(a.startswith('rationref.') for a in t.appels if a), f'1. responsable : aucun appel rationref ({[a for a in t.appels if a and a.startswith("rationref")]})')
        t.forme(qui); t.p.evaluate('scrollTo(0,0)'); t.capture(f'ration_{qui}.png'); t.fin()
    t = Tel(nav, M, 'nutritionniste', h='accueil'); t.p.evaluate("location.hash = 'm/ration'"); t.p.wait_for_timeout(2000)
    ouvert = t.p.locator('#v-module:not(.hide) .mod-ration').count()
    if ouvert: note(not t.blocs(), f'1. nutritionniste : l\'ancien écran, pas de blocs ({t.blocs()})')
    else:
        print('NOTE  1. nutritionniste : Ration fermée par défaut (droit non coché)')
        t.fin(); M.appel('socle.droit_ecrire', prenom='Nina', module='ration', voit=True, _ecriture=True, _id='droitnina01')
        t = Tel(nav, M, 'nutritionniste')
        note(t.p.locator('#v-module .mod-ration').count() == 1 and not t.blocs() and t.p.locator('#v-module .rt-page').count() == 0, f'1. nutritionniste à qui Kevin ouvre Ration : l\'ancien écran, sans blocs')
    note(not any(a and (a.startswith('historique.') or a.startswith('bilan.') or a.startswith('rationref.')) for a in t.appels), f'1. nutritionniste : aucun appel historique, bilan, rationref')
    t.capture('ration_nutritionniste.png'); t.fin()


def volets(nav, M):
    t = Tel(nav, M, 'Kevin'); p = t.p
    b = p.locator('#v-module button.rt-volet'); n = b.count()
    note(n >= 3, f'2. des volets repliés ({[b.nth(i).inner_text() for i in range(n)]})')
    note(p.locator('#v-module button.rt-volet[aria-expanded=true]').count() == 0 and p.locator('.rt-contenu').count() == 0, '2. tous repliés à l\'ouverture')
    for i in range(n):
        b.nth(i).click(); p.wait_for_timeout(600)
        ouverts = p.evaluate("[...document.querySelectorAll('#v-module button.rt-volet')].map(x => x.getAttribute('aria-expanded'))")
        note(ouverts.count('true') == 1 and ouverts[i] == 'true' and set(ouverts) <= {'true', 'false'}, f'2. volet {i + 1} ouvert seul ({ouverts})')
        note(p.locator('.rt-contenu').count() <= 1, f'2. volet {i + 1} : un seul contenu')
        t.forme(f'Kevin, volet {i + 1}')
    b.nth(n - 1).click(); p.wait_for_timeout(400)
    note(p.locator('#v-module button.rt-volet[aria-expanded=true]').count() == 0, '2. un second toucher referme')
    p.locator('#v-module [data-a="changer"]').first.click(); p.wait_for_timeout(400)
    p.select_option('#v-module select[data-r="code"]', 'A901'); p.wait_for_timeout(300)
    p.fill('#v-module input[data-r="valeur"]', '2,1'); p.fill('#v-module input[data-f="motif"]', 'essai tapé')
    note(p.locator('#rt-distribue').is_visible(), '2. avant « Voir » : le distribué est visible')
    p.click('#v-module [data-a="voir"]'); p.wait_for_selector('.rt-apercu'); p.wait_for_timeout(500)
    note(not p.locator('#rt-distribue').is_visible() and not p.locator('#rt-bilan').is_visible(), '2. « avant / après » : blocs 2 et 3 cachés')
    t.capture('avant_apres.png')
    p.click('.rt-apercu [data-a="corriger"]'); p.wait_for_timeout(500)
    note(p.locator('#rt-distribue').is_visible() and p.locator('#rt-bilan').is_visible(), '2. « Corriger » : blocs 2 et 3 de retour')
    note(p.input_value('#v-module input[data-f="motif"]') == 'essai tapé', '2. la saisie est gardée après « Corriger »')
    # 4 : redessin
    p.locator('#rt-distribue .hi-jours button').nth(1).click(); p.wait_for_timeout(1200)
    jour = lambda: p.evaluate("[...document.querySelectorAll('#rt-distribue .hi-jours button[aria-pressed=true]')].map(b => b.textContent.trim())")
    j0 = jour(); p.evaluate('scrollTo(0, 150)')
    p.evaluate("""() => ARVORIK.modules.ration.rendre(document.querySelector('#v-module > section'), Object.assign(ARVORIK.socle.ctx('ration', {}), {redessin: true}))""")
    p.wait_for_timeout(2000)
    note(jour() == j0 and len(j0) == 1, f'4. redessin : même jour ({j0} → {jour()})')
    note(p.input_value('#v-module input[data-f="motif"]') == 'essai tapé' and p.input_value('#v-module input[data-r="valeur"]') == '2,1', '4. redessin : ce qui est tapé est gardé')
    t.fin()


def panne(nav, M):
    t = Tel(nav, M, 'Kevin', panne=('bilan.semaine',)); t.bas()
    x = t.p.inner_text('#v-module')
    note('Ration du jour' in t.p.inner_text('#rt-jour') and 'Foin inventé' in x, '3. bilan en panne : le bloc 1 marche')
    note(t.p.locator('#rt-distribue .hi-jours button').count() > 0, '3. bilan en panne : le bloc 2 marche')
    print('NOTE  3. texte du bloc 3 :', t.p.inner_text('#rt-bilan')[:160].replace('\n', ' '))
    t.capture('panne_bilan.png'); t.fin()


def bloc(nav, M):
    t = Tel(nav, M, 'Kevin', h='accueil'); p = t.p
    haut = lambda i: p.evaluate('i => Math.round(document.getElementById(i).getBoundingClientRect().top)', i)
    aller = "t => ARVORIK.socle.ctx('kpi').aller('ration', {bloc: 'bilan', t})"
    p.evaluate(aller, 111); p.wait_for_timeout(3500)
    y = haut('rt-bilan'); s = p.evaluate('scrollY')
    note(s > 0 and -100 < y < 420, f'4. « bloc: bilan » : la page descend au bilan (haut à {y} px, défilé {s})')
    p.evaluate('scrollTo(0, 0)')
    p.evaluate("""() => ARVORIK.modules.ration.rendre(document.querySelector('#v-module > section'), Object.assign(ARVORIK.socle.ctx('ration', {bloc: 'bilan', t: 111}), {redessin: true}))""")
    p.wait_for_timeout(2500)
    note(p.evaluate('scrollY') < 50, f'4. redessin : la page ne saute pas au bilan (défilé {p.evaluate("scrollY")})')
    p.evaluate("location.hash = 'messages'"); p.wait_for_timeout(500); p.evaluate(aller, 111); p.wait_for_timeout(2500)
    note(p.evaluate('scrollY') < 50, f'4. même « t » une 2e fois : pas suivi (défilé {p.evaluate("scrollY")})')
    p.evaluate("location.hash = 'messages'"); p.wait_for_timeout(500); p.evaluate(aller, 222); p.wait_for_timeout(2500)
    note(p.evaluate('scrollY') > 0, f'4. nouveau « t » : suivi (défilé {p.evaluate("scrollY")})')
    t.fin()


def nombre(nav, M, Mm):
    for qui in ('Kevin', 'responsable', 'salarié', 'chauffeur'):
        res = {}
        for nom, monde in (('main', Mm), ('lot2', M)):
            # depuis l'accueil, pour ne compter que ce que l'ouverture de « Ration » demande
            t = Tel(nav, monde, qui, h='accueil'); t.p.wait_for_timeout(4000); t.appels.clear()
            t.p.evaluate("location.hash = 'm/ration'"); t.p.wait_for_timeout(4000)
            res[nom] = [a for a in t.appels if a not in ('socle.messages', 'socle.vu')]; t.fin()
        note(True, f"5. {qui} : appels à l'ouverture de Ration (depuis l'accueil) : main {len(res['main'])} {res['main']} ; lot2 {len(res['lot2'])} {res['lot2']}")
        if qui == 'Kevin': note(len(res['lot2']) <= len(res['main']), '5. Kevin : pas plus d\'appels qu\'avant à l\'ouverture')
        if qui in ('salarié', 'chauffeur'): note(len(res['lot2']) <= 1, f'5. {qui} : un seul appel au plus')


def main():
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='ration-blocs-'))
    sha = subprocess.check_output(['git', '-C', str(RACINE), 'rev-parse', 'origin/main'], text=True).strip()
    tarfile.open(fileobj=io.BytesIO(subprocess.check_output(['git', '-C', str(RACINE), 'archive', sha]))).extractall(tmp / 'main', filter='data')
    (tmp / 's.js').write_text(SERVEUR_JS, encoding='utf8')
    M, Mm = Monde(RACINE, tmp), Monde(tmp / 'main', tmp)
    with sync_playwright() as p:
        nav = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
        for f in (qui_voit, volets, panne, bloc, nombre):
            try: f(nav, M, Mm) if f is nombre else f(nav, M)
            except Exception as e:
                traceback.print_exc(); note(False, f'{f.__name__} : arrêt sur {type(e).__name__} {str(e)[:200]}')
        nav.close()
    M.fin(); Mm.fin()
    print(f'\nration_blocs_playwright : {len(ok)} OK, {len(ko)} échec(s) ; captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
