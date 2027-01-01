"""Lot 2 – LA PAGE « REFUS » : vrai téléphone (Chromium 390 × 844), VRAIS .gs sur les faux services Google. Personnes, ration, effectif INVENTÉS.
   CHROME=/opt/pw-browsers/chromium python3 tests/refus_page_playwright.py [dossier des captures]     SEULEMENT=a,passage pour une partie
   a à l : les scénarios de l'ordre D-T1. « passage » : le même téléphone passe de la version en ligne (origin/main) à la nouvelle.
   « deux » : un téléphone en 0.7.0 et un neuf le même matin, sur le même serveur."""
import base64, datetime, http.server, io, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, threading, traceback, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from auge_saisies_playwright import SERVEUR_JS, Base, lisse, nombre
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_refus_page'); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN, LEA, TOM = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01', 'TOMTESTANCIENLIEN01'
VEN, LUN, AVANT_VERSION = '2027-01-01', '2027-01-04', 'origin/main'
IMG = {'name': 'auge.png', 'mimeType': 'image/png', 'buffer': base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')}
PARENTS = """g.executer('(function () { var f0 = DriveApp.getFileById; DriveApp.getFileById = function (id) { var f = f0(id), d = "D_" + f.getBlob().dossier, fini = false; f.getParents = function () { return { hasNext: function () { return !fini; }, next: function () { fini = true; return { getId: function () { return d; } }; } }; }; return f; }; })()');
g.personnes("""
SERVEUR = SERVEUR_JS.replace('g.personnes(', PARENTS, 1).replace("'Prepa', 'Auge'", "'Prepa', 'Auge', 'Historique', 'Bilan'")
ok, ko = [], []


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


class Appli:
    """la page servie : le dossier peut changer sous les pieds du téléphone (mise à jour)"""
    def __init__(s, dossier):
        s.dossier = str(dossier); moi = s

        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(h, *a, **k): super().__init__(*a, directory=moi.dossier, **k)
            def log_message(h, *a): pass
        s.srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=s.srv.serve_forever, daemon=True).start()
        s.url = f'http://127.0.0.1:{s.srv.server_address[1]}/'


def ancienne():
    d = tempfile.mkdtemp(); tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', AVANT_VERSION], cwd=ICI.parent, capture_output=True, check=True).stdout)).extractall(d, filter='data')
    return d


SERVEUR_AVANT = '5c68853'      # les .gs de la 0.7.0 : le téléphone partira peut-être avant le serveur


class BaseAncienne(Base):
    """le serveur d'avant : mêmes personnes, même ration inventée, mais les .gs de 5c68853"""
    dossier = None

    def __init__(s, script, iso):
        if not BaseAncienne.dossier:
            BaseAncienne.dossier = tempfile.mkdtemp(); tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', SERVEUR_AVANT, 'apps-script', 'tests'], cwd=ICI.parent, capture_output=True, check=True).stdout)).extractall(BaseAncienne.dossier, filter='data')
        s.p = subprocess.Popen(['node', str(script), BaseAncienne.dossier + '/tests'], stdout=subprocess.PIPE, text=True)
        s.url = 'http://127.0.0.1:%d' % json.loads(s.p.stdout.readline())['port']; s.iso = iso; s.heure(iso)


class Monde:
    def __init__(s, nav, script): s.nav, s.script, s.bases, s.tels, s.applis, s.vieux_serveur = nav, script, [], [], [], False
    def base(s, iso=VEN + 'T06:10:00'): b = (BaseAncienne if s.vieux_serveur else Base)(s.script, iso); s.bases.append(b); return b
    def appli(s, dossier=ICI.parent): a = Appli(dossier); s.applis.append(a); return a
    def tel(s, b, cle=TOM, appli=None, iso=None): t = Tel(s.nav, b, cle, appli or s.appli(), iso); s.tels.append(t); return t
    def fermer(s):
        for t in s.tels: t.c.close()
        for a in s.applis: a.srv.shutdown()
        for b in s.bases: b.p.kill()


class Tel:
    def __init__(s, nav, b, cle, appli, iso=None):
        s.b, s.cle, s.appli, s.coupe, s.refuser, s.retenir, s.retenus, s.appels, s.err, s.touchers, s.perdre_photos = b, cle, appli, False, None, (), [], [], [], 0, False
        s.c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); s.c.set_default_timeout(8000)
        s.c.clock.install(time=datetime.datetime.fromisoformat((iso or b.iso) + '+01:00'))
        s.c.route('https://**', lambda r: r.abort()); s.c.route('**/exec', s.route); s.c.route('**/config.js', s.conf)
        s.p = None

    def conf(s, r):
        t = (pathlib.Path(s.appli.dossier) / 'config.js').read_text(encoding='utf8')
        r.fulfill(content_type='application/javascript', body=re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.b.url}/exec"', t))

    def route(s, r):
        d = json.loads(r.request.post_data or '{}'); a = d.get('action', '')
        if s.coupe or (s.perdre_photos and a == 'refus.auge_photo'): return r.abort()
        s.appels.append(d)
        if s.refuser and a == s.refuser: return r.fulfill(content_type='application/json', body=json.dumps({'ok': False, 'erreur': 'Refusé pour le test'}), headers={'Access-Control-Allow-Origin': '*'})
        if a in s.retenir: return s.retenus.append(r)
        r.continue_()

    def ouvrir(s, vue='m/refus', attendre='[data-a=envoyer]'):
        if s.p: s.p.close()
        s.p = p = s.c.new_page(); p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else s.err.append(str(e))); p.on('dialog', lambda d: d.accept())
        p.on('console', lambda m: s.err.append(m.text) if m.type == 'error' and 'ERR_' not in m.text and 'Failed to load resource' not in m.text else None)
        p.goto(f'{s.appli.url}index.html?cle={s.cle}#{vue}'); p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom")
        if attendre: p.wait_for_selector(attendre)
        p.wait_for_timeout(900); return p

    def t(s, sel): s.p.click(sel); s.touchers += 1; s.p.wait_for_timeout(60)
    def txt(s, sel): return lisse(s.p.locator(sel).first.inner_text())
    def page(s): return lisse(s.p.inner_text('main'))
    def h(s, k, v): s.t(f'[data-h="{k}"][data-v="{v}"]')
    def bon(s, nord, sud): s.h('reste-nord', nord); s.h('reste-sud', sud)
    def jete(s, c, n=1):
        for _ in range(n): s.t(f'[data-pas="jete-{c}"][data-s="1"]')
    def pourquoi(s, k, v): s.t(f'[data-etat="{k}"][data-v="{v}"]')
    def envoyer(s):
        s.t('[data-a=envoyer]'); s.p.wait_for_selector('.rp-fait'); s.p.wait_for_timeout(600)
        if not s.coupe:      # en ligne : on attend que la file soit partie (le faux serveur peut être lent)
            for _ in range(80):
                if not s.p.evaluate("ARVORIK.socle.file().then(f => f.filter(x => !x.refus).length)"): break
                s.p.wait_for_timeout(250)
            s.p.wait_for_timeout(300)
    def attente(s): return s.p.evaluate("ARVORIK.socle.file().then(f => f.length)")
    def vider(s, ms=20000):
        s.coupe = False; s.p.evaluate("dispatchEvent(new Event('online'))")
        for i in range(ms // 300):
            if s.attente() == 0: s.p.wait_for_timeout(800); return True
            if i % 10 == 9: s.p.evaluate("dispatchEvent(new Event('online'))")
            s.p.wait_for_timeout(300)
        return False
    def lignes(s): return [lisse(x) for x in s.p.locator('[data-z=notes] li').all_inner_texts()]
    def photo(s, n, galerie=False, sel=None):
        if not s.p.locator('[data-z=photos]').evaluate('d => d.open'): s.p.click('[data-z=photos] summary')
        with s.p.expect_file_chooser() as f: s.t(sel or f'[data-{"galerie" if galerie else "photo"}="{n}"]')
        f.value.set_files(IMG); s.p.wait_for_selector(f'[data-photo="{n}"] img')
    def image(s, nom): s.p.wait_for_timeout(200); s.p.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)
    def forme(s, nom):
        petits = s.p.evaluate("""[...document.querySelectorAll('.rp button, .rp summary, .rp input:not([type=hidden]):not([type=checkbox])')].filter(b=>b.offsetParent)
          .map(b=>{const r=b.getBoundingClientRect();return [(b.innerText||b.type||'').slice(0,18),Math.round(r.width),Math.round(r.height)]}).filter(x=>x[1]<44||x[2]<44)""")
        large = s.p.evaluate('document.documentElement.scrollWidth')
        note(not petits and large <= 390, f'{nom} : boutons de 44 px au moins, largeur {large} ≤ 390 {petits[:4] or ""}')


def refus(b): return b.onglet('Refus')
def ev(b, actifs=True): return [x for x in b.ev() if not actifs or not x.get('annule_le')]
def heure(x): return str(x.get('heure'))[:5]
def date(x): return str(x.get('date'))[:10]
def vaches(b): return [x for x in refus(b) if x.get('code_lot') == 'VL_BREHAND']
def augev(b): return sorted((x.get('type'), x.get('couloir'), nombre(x.get('valeur'))) for x in ev(b))
def taux(b):
    r = json.loads(urllib.request.urlopen(urllib.request.Request(b.url + '/exec', data=json.dumps({'_cle': KEVIN, 'action': 'auge.etat'}).encode())).read())
    return float(r['tauxHeure']['kg'])
def kilos(b, n, s):
    k = (n + s) / 2 * taux(b)
    return int(5 * int(k / 5 + 0.5)) if k >= 100 else int(k * 2 + 0.5) / 2


# ---------- a à e : ce qu'on note arrive dans les bonnes lignes ----------
def a(M):
    b = M.base(); t = M.tel(b); t.ouvrir('accueil', None); t.p.click('#bMenu') if t.p.locator('#bMenu').is_visible() else None
    t.ouvrir(); t.forme('a. page vide'); t.image('a_vide'); kg = kilos(b, 2, 1); t.touchers = 0
    note(t.p.is_disabled('[data-a=envoyer]') and 'Note ce qui reste' in t.txt('[data-manque]'), 'a. page vide : « Enregistrer » éteint, la phrase dessous')
    t.bon(2, 1); note(f'Environ {kg} kg en tout' in t.txt('[data-env]').replace(' kg', ' kg') or str(kg) in t.txt('[data-env]').replace(' ', ''), f'a. « Environ {kg} kg en tout » ({t.txt("[data-env]")})')
    note(str(kg) in t.txt('[data-a=envoyer]').replace(' ', ''), f"a. le bouton dit le poids : {t.txt('[data-a=envoyer]')!r}")
    t.forme('a. page remplie'); t.image('a_rempli'); t.envoyer(); note(t.touchers == 3, f'a. vaches bon 2 h / 1 h : {t.touchers} touchers dans la page'); t.image('a_apres')
    L = vaches(b); x = L[0] if L else {}
    note(len(L) == 1 and len(refus(b)) == 1 and nombre(x.get('reste_min')) == 90 and nombre(x.get('kg_restant')) == kg and x.get('chauffe') == 'non' and x.get('mangeable') == 'oui' and heure(x) == '06:10' and x.get('prenom') == 'Tom',
         f"a. onglet Refus : 1 ligne VL, 90 min, {kg} kg, 6 h 10 ({len(refus(b))} ligne(s), {x.get('reste_min')}, {x.get('kg_restant')}, {x.get('heure')})")
    E = ev(b); note(augev(b) == [('reste', 'nord', 2), ('reste', 'sud', 1)] and abs(sum(nombre(y['kg_confirme']) or 0 for y in E) - kg) < 0.1, f'a. Auge_evenements : reste nord 2 h, sud 1 h, {kg} kg en tout ({augev(b)})')
    note([d.get('action') for d in t.appels].count('messages.envoyer') == 1, 'a. un message au chauffeur')
    fait = t.txt('.rp-fait'); note("C'est noté" in fait and "jusqu'à 7 h 40" in fait and 'Voir la mélangeuse' in fait, f'a. après : noté, consigne, « jusqu\'à 7 h 40 », « Voir la mélangeuse » ({fait[:90]}…)')
    note(t.p.is_disabled('[data-a=envoyer]') and t.p.locator('[data-h][aria-pressed=true]').count() == 0, 'a. la page redevient vide')
    note(len(t.lignes()) == 1 and '6 h 10' in t.lignes()[0] and 'Tom' in t.lignes()[0], f'a. « Noté aujourd\'hui » : une ligne ({t.lignes()})')
    t.p.click('[data-a=melangeuse]'); t.p.wait_for_timeout(1200); note('m/melangeuse' in t.p.url, 'a. « Voir la mélangeuse » ouvre la mélangeuse'); note(not t.err, f'a. aucune erreur {t.err[:2]}')


def b_(M):
    b = M.base(VEN + 'T14:30:00'); t = M.tel(b); t.ouvrir(); t.jete('sud'); note(t.p.is_disabled('[data-a=envoyer]') and 'pourquoi' in t.txt('[data-manque]').lower(), 'b. jeté sans « pourquoi » : éteint, la phrase le dit')
    t.pourquoi('vaches', 'chauffe'); note(lisse(t.txt('[data-a=envoyer]')) == 'Enregistrer', f"b. que du jeté : le bouton dit « Enregistrer » ({t.txt('[data-a=envoyer]')!r})"); t.envoyer()
    E = ev(b); x = E[0] if E else {}
    note(len(E) == 1 and augev(b) == [('jete', 'sud', 1)] and x.get('unite') == 'godet' and x.get('motif') == 'chauffe' and heure(x) == '14:30' and str(x.get('kg_confirme')) == '' and str(x.get('kg_convertis')) in ('',),
         f"b. jeté seul l'après-midi : 1 ligne, sud, 1 godet, chauffe, 14 h 30, kilos vides ({augev(b)}, {x.get('kg_convertis')!r})")
    note(not refus(b), f'b. rien dans l\'onglet Refus ({len(refus(b))})'); note(not t.err, f'b. aucune erreur {t.err[:2]}')


def c(M):
    b = M.base(); t = M.tel(b); t.ouvrir(); kg = kilos(b, 2, 1); t.bon(2, 1); t.jete('nord'); t.pourquoi('vaches', 'paille'); t.h('bon-GEN_HANGAR', 1)
    t.p.click('[data-pas="jete-GEN_HANGAR"][data-s="1"]'); t.p.click('[data-pas="jete-GEN_HANGAR"][data-s="1"]')
    note(t.p.is_disabled('[data-a=envoyer]'), 'c. génisses jetées sans « pourquoi » : éteint'); t.pourquoi('GEN_HANGAR', 'paille'); t.image('c_rempli'); t.forme('c. bon et jeté'); t.envoyer()
    L = {x['code_lot']: x for x in refus(b)}; v, g = L.get('VL_BREHAND', {}), L.get('GEN_HANGAR', {})
    note(len(refus(b)) == 2 and nombre(v.get('reste_min')) == 90 and v.get('mangeable') == 'oui' and v.get('chauffe') == 'non', f"c. vaches : le reste = le bon (90 min), noté bon ({v.get('reste_min')}, {v.get('mangeable')})")
    note(nombre(g.get('reste_min')) == 60 and g.get('mangeable') == 'non' and re.search(r'· jeté : 1 h$', str(g.get('consigne'))), f"c. génisses : 60 min, « {g.get('consigne')} »")
    note(augev(b) == [('jete', 'nord', 1), ('reste', 'nord', 2), ('reste', 'sud', 1)] and [x.get('motif') for x in ev(b) if x['type'] == 'jete'] == ['refuse'], f'c. auge : deux restes et un jeté « refusé » ({augev(b)})'); note(not t.err, f'c. aucune erreur {t.err[:2]}')


def d(M):
    b = M.base(); t = M.tel(b); t.ouvrir(); t.bon(0, 0); t.t('[data-u=heure]'); t.jete('nord', 2); t.jete('sud', 2); t.pourquoi('vaches', 'chauffe'); t.envoyer()
    v = (vaches(b) or [{}])[0]
    note(nombre(v.get('reste_min')) == 60 and v.get('chauffe') == 'oui' and v.get('mangeable') == 'non', f"d. tout jeté (1 h nord, 1 h sud) : 60 min jetées, chauffe, pas mangeable ({v.get('reste_min')}, {v.get('chauffe')}, {v.get('mangeable')})")
    note(augev(b) == [('jete', 'nord', 1), ('jete', 'sud', 1), ('reste', 'nord', 0), ('reste', 'sud', 0)], f'd. auge : restes 0 et 0, jetés 1 h et 1 h ({augev(b)})')
    note('fumière de la métha' in t.txt('.rp-fait') and 'Il reste de la ration' not in t.txt('.rp-fait'), f"d. consigne : à la fumière de la métha, pas de « il reste de la ration » ({t.txt('.rp-fait')[:120]})"); note(not t.err, f'd. aucune erreur {t.err[:2]}')


def e(M):
    b = M.base(LUN + 'T07:00:00'); t = M.tel(b); t.ouvrir(); kg = kilos(b, 3, 1)
    note(t.p.is_visible('[data-champ=lundi]') and not t.p.is_checked('[data-champ=lundi]'), 'e. lundi : la case est là, jamais cochée d\'office')
    t.p.check('[data-champ=lundi]'); t.bon(3, 1); t.jete('sud'); t.pourquoi('vaches', 'paille'); t.image('e_lundi'); t.forme('e. lundi'); t.envoyer()
    E = ev(b); g = {x.get('groupe') for x in E}
    note(len(E) == 5 and len(g) == 1 and '' not in g and sorted(x['type'] for x in E) == ['jete', 'jete', 'nettoyage', 'reste', 'reste'], f'e. un nettoyage (5 lignes d\'un groupe), rien d\'autre à côté ({len(E)}, {augev(b)})')
    note(len(vaches(b)) == 1 and nombre(vaches(b)[0].get('reste_min')) == 120 and [d.get('action') for d in t.appels].count('auge.nettoyage') == 1 and not [d for d in t.appels if d.get('action') == 'auge.evenement'], 'e. un refus (120 min), un envoi de nettoyage, aucun évènement')
    R = {x['couloir']: nombre(x['kg_confirme']) for x in E if x['type'] == 'reste'}
    note(abs(sum(R.values()) - kg) < 0.1, f'e. le reste en kilos : {R} = {kg}')
    r = json.loads(urllib.request.urlopen(urllib.request.Request(b.url + '/exec', data=json.dumps({'_cle': KEVIN, 'action': 'bilan.semaine'}).encode())).read())
    s = json.dumps(r, ensure_ascii=False)
    note(r.get('ok') and re.search(r'(?<![\d.])%s(\.0)?(?![\d.])' % kg, s), f'e. le bilan lit le reste ({kg} kg) : {s[:300]}'); note(not t.err, f'e. aucune erreur {t.err[:2]}')


# ---------- f à j ----------
def f(M):
    b = M.base(); t = M.tel(b); t.ouvrir(); t.coupe = True; kg = kilos(b, 2, 1); t.bon(2, 1); t.jete('nord'); t.pourquoi('vaches', 'paille'); t.photo(1); t.photo(2); t.envoyer()
    note('pas encore parti' in t.txt('.rp-fait') and len(t.lignes()) == 1 and 'pas encore parti' in t.lignes()[0] and not refus(b) and not ev(b), f'f. sans réseau : « pas encore parti », rien dans la base ({t.lignes()})')
    t.image('f_sans_reseau'); n = t.attente(); b.heure(VEN + 'T09:00:00'); t.c.clock.set_system_time(datetime.datetime.fromisoformat(VEN + 'T09:00:00+01:00')); t.ouvrir()
    note(t.attente() == n and n >= 5 and len(t.lignes()) == 1 and 'pas encore parti' in t.lignes()[0], f'f. appli fermée et rouverte sans réseau : tout est gardé ({n} → {t.attente()})')
    note(t.vider(), 'f. réseau revenu : la file se vide'); L = refus(b)
    note(len(vaches(b)) == 1 and heure(vaches(b)[0]) == '06:10', f"f. un seul refus VL, à 6 h 10 ({[(x['code_lot'], x['heure']) for x in L]})")
    note(augev(b) == [('jete', 'nord', 1), ('reste', 'nord', 2), ('reste', 'sud', 1)] and all(heure(x) == '06:10' and date(x) == VEN for x in ev(b)), f'f. l\'auge : trois lignes, une fois, à 6 h 10 ({[(x["type"], x["heure"]) for x in ev(b)]})')
    au = [x for x in L if x['code_lot'] == 'AUGE_6H']
    note(len(au) == 1 and heure(au[0]) == '06:10' and au[0].get('photo_fond') and au[0].get('photo_entree'), f'f. l\'auge 6 h : une ligne à 6 h 10 avec ses 2 photos ({len(au)})')
    note('pas encore parti' not in t.page(), 'f. la page ne dit plus « pas encore parti »'); note(not t.err, f'f. aucune erreur {t.err[:2]}')


def g(M):
    b = M.base(); t = M.tel(b); t.ouvrir(); t.refuser = 'refus.enregistrer'; t.bon(2, 1); t.envoyer(); t.p.wait_for_timeout(2500)
    x = t.lignes(); note(len(x) == 1 and 'À corriger' in x[0] and 'Refusé pour le test' in x[0], f'g. saisie refusée : visible avec son erreur ({x})'); t.image('g_refusee')
    t.ouvrir(); x = t.lignes(); note(len(x) == 1 and 'À corriger' in x[0], f'g. toujours là après fermeture ({x})')
    t.refuser = None; t.p.click('[data-z=notes] [data-a=corriger]'); t.p.wait_for_timeout(300)
    note(t.p.get_attribute('[data-h="reste-nord"][data-v="2"]', 'aria-pressed') == 'true' and t.p.get_attribute('[data-h="reste-sud"][data-v="1"]', 'aria-pressed') == 'true', 'g. « Corriger » : rien de perdu, la page est remplie')
    t.envoyer(); t.p.wait_for_timeout(1500)
    note(len(vaches(b)) == 1 and augev(b) == [('reste', 'nord', 2), ('reste', 'sud', 1)] and not [l for l in t.lignes() if 'À corriger' in l], f'g. renvoyée : un refus, deux restes, plus d\'erreur affichée ({len(vaches(b))}, {augev(b)}, {t.lignes()})')


def h(M):
    b = M.base(); t = M.tel(b); t.ouvrir(); t.bon(2, 1); t.jete('sud'); t.pourquoi('vaches', 'chauffe'); t.envoyer(); avant = len(ev(b))
    b.heure(VEN + 'T06:40:00'); t.c.clock.set_system_time(datetime.datetime.fromisoformat(VEN + 'T06:40:00+01:00')); t.ouvrir(); t.p.click('[data-z=notes] [data-a=corriger]'); t.p.wait_for_timeout(300)
    note(t.p.get_attribute('[data-h="reste-nord"][data-v="2"]', 'aria-pressed') == 'true' and t.p.input_value('[data-jete=sud]') == '1', 'h. « Corriger » remplit la page')
    t.h('reste-nord', 3); kg = kilos(b, 3, 1)
    if M.vieux_serveur:      # relecture R1 : avec le serveur 0.7.0, le bouton est éteint exprès tant que l'heure est celle d'avant
        note(t.p.is_disabled('[data-a=envoyer]') and 'mets l\'heure de maintenant' in t.txt('[data-manque]') and len(vaches(b)) == 1, f"h. serveur 0.7.0 : corriger à l'ancienne heure est bloqué, la page dit quoi faire ({t.txt('[data-manque]')})")
        t.p.click('[data-a=changer]'); t.p.fill('[data-champ=heure]', '06:40'); t.p.wait_for_timeout(200)
    t.envoyer(); t.p.wait_for_timeout(1500)
    note(augev(b) == [('jete', 'sud', 1), ('reste', 'nord', 3), ('reste', 'sud', 1)] and len(ev(b, False)) == avant + 3, f'h. les anciennes lignes sont annulées (pas effacées), les neuves comptent ({augev(b)}, {len(ev(b, False))} lignes)')
    H = '06:40' if M.vieux_serveur else '06:10'      # serveur 0.7.0 : il note l'heure d'arrivée de la correction (limite connue)
    L = vaches(b); note(len(L) == 2 and nombre(L[-1]['reste_min']) == 120 and heure(L[-1]) == H, f"h. le planning prend la dernière : 120 min, à {H} ({[(x['reste_min'], x['heure']) for x in L]})")
    x = t.lignes(); note(len(x) == 1 and str(kg) in x[0].replace(' ', ''), f'h. une seule ligne affichée, la corrigée ({x})'); note(not t.err, f'h. aucune erreur {t.err[:2]}')


def i(M):
    # 0 photo
    b = M.base(); t = M.tel(b); t.ouvrir(); t.bon(1, 1); note(t.p.is_enabled('[data-a=envoyer]') and 'photo' not in t.txt('[data-manque]').lower(), 'i. 0 photo : on peut enregistrer, aucun reproche'); t.envoyer()
    note(not [x for x in refus(b) if x['code_lot'] == 'AUGE_6H'] and not [d for d in t.appels if str(d.get('action')).startswith('refus.auge')], 'i. 0 photo : pas de ligne « auge 6 h »')
    # 2 puis 2 de plus (appli fermée entre les deux), dont la galerie
    b = M.base(); t = M.tel(b); t.ouvrir(); t.bon(1, 1); t.photo(1); t.photo(2); t.ouvrir()
    note(t.p.locator('[data-photo] img').count() == 2, f"i. appli fermée : les 2 photos sont encore là ({t.p.locator('[data-photo] img').count()})")
    t.photo(3, galerie=True); t.photo(4); note(t.p.locator('[data-photo] img').count() == 4, 'i. 4 photos'); t.image('i_photos'); t.forme('i. photos'); t.envoyer(); t.p.wait_for_timeout(2500)
    au = [x for x in refus(b) if x['code_lot'] == 'AUGE_6H']; x = au[0] if au else {}
    cols = [x.get(k) for k in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4')]
    note(len(au) == 1 and all(cols) and len(set(cols)) == 4, f'i. une ligne « auge 6 h » avec 4 photos différentes ({len(au)})')
    n = json.loads(x.get('photos_notes') or '{}'); note(n.get('3', {}).get('galerie') is True and n.get('1', {}).get('galerie') is False, f'i. la photo de la galerie est marquée ({ {k: v.get("galerie") for k, v in n.items()} })')
    # 2 envoyées, puis 2 de plus
    b = M.base(); t = M.tel(b); t.ouvrir(); t.bon(1, 1); t.photo(1); t.photo(2); t.envoyer(); t.bon(1, 1); t.photo(3); t.photo(4); t.envoyer(); t.p.wait_for_timeout(2500)
    au = [x for x in refus(b) if x['code_lot'] == 'AUGE_6H']; tot = sum(1 for x in au for k in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4') if x.get(k))
    note(tot == 4, f'i. 2 photos envoyées puis 2 de plus : les 4 sont dans la base ({tot}, {len(au)} ligne(s))')
    # photos avec seulement du jeté : jamais perdues
    b = M.base(); t = M.tel(b); t.ouvrir(); t.photo(1); t.jete('nord'); t.pourquoi('vaches', 'chauffe'); t.envoyer()
    t.p.evaluate("document.querySelector('[data-z=photos]').open = true")
    note(t.p.locator('[data-photo="1"] img').count() == 1 and 'pas parties' in t.page(), 'i. photo + jeté seul : la photo n\'est pas perdue, la page le dit'); note(not t.err, f'i. aucune erreur {t.err[:2]}')


def j(M):
    b = M.base(); t = M.tel(b); t.retenir = ('refus.jour', 'auge.etat'); t.ouvrir(); t.bon(2, 1); t.p.click('[data-champ=poids]'); t.p.keyboard.type('6')
    y = lambda s: t.p.evaluate('s => Math.round(document.querySelector(s).getBoundingClientRect().top)', s)
    avant = (y('[data-champ=poids]'), y('[data-h="reste-nord"][data-v="2"]'))
    n = len(t.retenus); t.retenir = ()
    for r in t.retenus: r.continue_()
    t.retenus = []; t.p.wait_for_timeout(1500); t.p.keyboard.type('00')
    note(n >= 1 and t.p.input_value('[data-champ=poids]') == '600' and t.p.evaluate("document.activeElement.dataset.champ") == 'poids', f"j. la lecture arrive pendant la frappe : le champ garde « 600 » et le curseur ({t.p.input_value('[data-champ=poids]')!r}, {n} lectures retenues)")
    apres = (y('[data-champ=poids]'), y('[data-h="reste-nord"][data-v="2"]'))
    note(all(abs(p - q) <= 2 for p, q in zip(avant, apres)), f'j. rien ne bouge sous le doigt {avant} → {apres}')
    note('120' not in t.txt('[data-env]') and '600' in t.txt('[data-a=envoyer]').replace(' ', ''), f"j. le poids écrit reste celui du bouton ({t.txt('[data-a=envoyer]')!r})"); t.envoyer()
    note(nombre((vaches(b) or [{}])[0].get('kg_restant')) == 600 and nombre((vaches(b) or [{}])[0].get('reste_min')) == int(600 / taux(b) * 60 + 0.5), f"j. poids corrigé : minutes recalculées ({(vaches(b) or [{}])[0].get('reste_min')})"); note(not t.err, f'j. aucune erreur {t.err[:2]}')


# ---------- k, l ----------
def k(M):
    b = M.base(); t = M.tel(b); t.ouvrir()
    note(t.p.locator('main [role=tab], main [role=tablist]').count() == 0, 'k. aucun onglet dans la page')
    h3 = [lisse(x) for x in t.p.locator('.rp section h3').evaluate_all("l => l.map(x => x.textContent)")]
    note(h3[:2] == ['Encore bon : on repousse au fond', 'Plus bon : fumière de la métha'], f'k. les deux titres exacts ({h3})')
    couleurs = t.p.evaluate("[...document.querySelectorAll('.rp section h3')].slice(0,2).map(h => { let e = h.closest('section'); return [getComputedStyle(h).color, getComputedStyle(h).backgroundColor, getComputedStyle(e).borderColor, getComputedStyle(e).backgroundColor]; })")
    note(couleurs[0] != couleurs[1], f'k. le vert et le rouge ne se ressemblent pas {couleurs}')
    tout = t.p.evaluate("document.querySelector('main').textContent"); note('hangar' not in tout.lower().replace('génisses hangar', '').replace('du hangar', ''), 'k. aucun « hangar à paille »')
    note(t.p.locator('.rp button[data-a=envoyer]').count() == 1, 'k. un seul bouton d\'envoi')
    note(t.p.locator('[data-place="autres-lots"]').count() == 1, 'k. la place des autres lots (lot 3)')


def l(M):
    b = M.base(); t = M.tel(b); t.ouvrir('m/auge'); note('m/refus' in t.p.url and t.p.locator('[data-z=photos]').evaluate('d => d.open'), f'l. ancien lien « auge » : Refus, photos ouvertes ({t.p.url.split("#")[1]})')
    b.heure(VEN + 'T14:00:00'); t = M.tel(b); t.ouvrir('m/auge_jete'); v = t.p.evaluate("(() => { const r = document.querySelector('[data-z=rouge]').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; })()")
    note('m/refus' in t.p.url and v[0] < 700 and v[1] > 150, f'l. ancien lien « refus jetés » : la partie rouge à l\'écran {v}')
    t.ouvrir('accueil', None); t.p.evaluate("location.hash = 'm/auge_jete'"); t.p.wait_for_timeout(900); note(t.p.url.endswith('#m/refus'), f'l. lien suivi depuis l\'accueil : Refus ({t.p.url.split("#")[-1]})')
    t.p.go_back(); t.p.wait_for_timeout(900); note(t.p.url.endswith('#accueil'), f'l. le retour revient à l\'accueil, sans boucler ({t.p.url.split("#")[-1]})')
    b2 = M.base(LUN + 'T07:00:00'); t = M.tel(b2); t.ouvrir('m/auge_lundi'); r = t.p.evaluate("Math.round(document.querySelector('[data-z=lundi]').getBoundingClientRect().top)")
    note('m/refus' in t.p.url and t.p.is_visible('[data-champ=lundi]') and 0 <= r < 780, f'l. ancien lien « lundi » : la case à l\'écran ({r})')
    # salarié : ni date, ni poids du godet, ni « Vu »
    b = M.base(); t = M.tel(b); t.ouvrir(); t.p.click('[data-a=changer]'); note(t.p.is_visible('[data-champ=heure]') and t.p.locator('[data-champ=date]').count() == 0, 'l. salarié : il change l\'heure, pas la date')
    t.bon(1, 1); t.photo(1); t.photo(2); t.envoyer(); t.p.wait_for_timeout(2000)
    note(t.p.locator('[data-z=kevin]').count() == 0 and t.p.locator('[data-a=vu], [data-a=voir]').count() == 0, 'l. salarié : ni réglages de Kevin, ni « Vu », ni les photos')
    # Kevin
    b.heure(VEN + 'T07:00:00'); k = M.tel(b, KEVIN); k.ouvrir(); k.p.click('[data-a=voir]'); k.p.wait_for_selector('.rp-vues img'); note(k.p.locator('.rp-vues img').count() == 2, f"l. Kevin : « Voir les photos » ({k.p.locator('.rp-vues img').count()})")
    k.p.click('[data-a=vu]'); k.p.wait_for_timeout(1500); au = [x for x in refus(b) if x['code_lot'] == 'AUGE_6H']
    note(au and au[0].get('vu_par_kevin') and 'vu à' in k.lignes()[0], f"l. Kevin : « Vu » noté ({k.lignes()})"); k.forme('l. page de Kevin'); k.image('l_kevin')
    t.c.clock.set_system_time(datetime.datetime.fromisoformat(VEN + 'T07:10:00+01:00'))   # la lecture gardée du téléphone a vieilli
    t.ouvrir(); t.p.wait_for_timeout(2500); note('vu à' in ' '.join(t.lignes()), f'l. le salarié voit « vu » ({t.lignes()})')
    k.p.click('[data-z=kevin] summary'); k.p.fill('[data-convc=kg]', '180'); k.p.click('[data-a=peser]'); k.p.wait_for_timeout(1500)
    conv = b.onglet('Conversions'); note(any(nombre(x.get('kg_par_unite')) == 180 and x.get('unite') == 'godet' for x in conv), 'l. Kevin : le poids du godet est enregistré')
    n0, r0 = len(ev(b, False)), len(refus(b))
    k.p.click('[data-a=changer]'); k.p.fill('[data-champ=date]', '2026-12-31'); k.p.fill('[data-champ=heure]', '06:15'); k.bon(2, 2); k.image('l_passe'); k.envoyer(); k.p.wait_for_timeout(1500)
    neuf = ev(b, False)[n0:]
    note(len(neuf) == 2 and all(date(x) == '2026-12-31' and heure(x) == '06:15' for x in neuf) and len(refus(b)) == r0, f'l. Kevin, date passée : seulement l\'auge, au 31/12 à 6 h 15 ({[(x["date"], x["heure"]) for x in neuf]}, Refus {len(refus(b)) - r0} de plus)')
    note(not t.err + k.err, f'l. aucune erreur {(t.err + k.err)[:2]}')


# ---------- le même téléphone passe de la version en ligne à la nouvelle ----------
def vieux_auge(t, reste, photos):
    t.ouvrir('auge', '.ag-tete')
    for n in photos:
        with t.p.expect_file_chooser() as fc: t.p.click(f'[data-photo="{n}"]')
        fc.value.set_files(IMG); t.p.wait_for_selector(f'.ag-prendre[data-photo="{n}"] img')
    t.p.click(f'[data-q=reste][data-v={reste}]'); t.p.click('[data-q=chauffe][data-v=non]'); t.p.click('[data-a=envoyer]'); t.p.wait_for_timeout(1500)

def vieux_jete(t):
    t.ouvrir('auge_jete', '.aj-jeter'); t.p.click('[data-couloir=sud]'); t.p.click('[data-pm=q][data-s="1"]'); t.p.click('[data-motif=chauffe]'); t.p.click('[data-a=jeter]'); t.p.wait_for_timeout(900)

def vieux_lundi(t):
    t.ouvrir('auge_lundi', '[data-a=enregistrer]')
    for c in ('nord', 'sud'):
        t.p.click(f'[data-jete="{c}"] ~ button[data-rien], [data-rien="{c}"]')
        for _ in range(2): t.p.click(f'[data-h="br:{c}:1"]')
    if t.p.locator('[data-juste=br]').count(): t.p.click('[data-juste=br]')      # sans réseau, 0.7.0 ne connaît pas toujours le taux : pas de poids à confirmer
    t.p.click('[data-a=enregistrer]'); t.p.wait_for_timeout(900)

def vieux_refus(t, valider=True, minutes=180):
    t.ouvrir('refus', '.rf-puces'); t.p.wait_for_selector('.rf-h')
    for cote in ('entree', 'fond'):
        with t.p.expect_file_chooser() as fc: t.p.click(f'[data-photo={cote}] .pe-prendre')
        fc.value.set_files(IMG); t.p.wait_for_selector(f'[data-photo={cote}] .pe-apercu:not(.hide)')
    t.p.click(f'.rf-h[data-min="{minutes}"]'); t.p.click('#rf-conf [data-conf=oui]')
    for q, v in (('mangeable', 'oui'), ('chauffe', 'non'), ('paille', 'non')): t.p.click(f'.rf-oui-non[data-q={q}][data-v={v}]')
    if valider: t.p.click('#rf-voir'); t.p.wait_for_timeout(900)


def passage(M):
    vieux = ancienne()
    # 1. saisies en attente des quatre anciens écrans, auge avec photos coupée en route
    b = M.base(LUN + 'T06:10:00'); a_ = M.appli(vieux); t = M.tel(b, TOM, a_)
    t.ouvrir('accueil', None); t.perdre_photos = True; vieux_auge(t, 'beaucoup', (1, 2)); au = [x for x in refus(b) if x['code_lot'] == 'AUGE_6H']
    note(len(au) == 1 and not au[0].get('photo_fond') and t.attente() >= 1, f'passage 1 (0.7.0) : l\'auge est partie, ses 2 photos attendent ({t.attente()})')
    t.coupe = True; vieux_jete(t); vieux_lundi(t); vieux_refus(t); n = t.attente()
    note(n >= 5 and not ev(b) and not vaches(b), f'passage 1 (0.7.0) : {n} saisies en attente, rien d\'autre dans la base')
    t.p.close(); t.p = None; a_.dossier = str(ICI.parent); b.heure(LUN + 'T08:00:00'); t.c.clock.set_system_time(datetime.datetime.fromisoformat(LUN + 'T08:00:00+01:00')); t.perdre_photos = False
    t.coupe = False; t.ouvrir(); note(t.p.locator('.rp-tete').count() == 1, 'passage 1 : la nouvelle page'); note(t.vider(), f'passage 1 : la file se vide ({t.attente()})'); t.p.wait_for_timeout(3000)
    L = refus(b); au = [x for x in L if x['code_lot'] == 'AUGE_6H']; x = au[0] if au else {}
    note(len(au) == 1 and x.get('photo_fond') and x.get('photo_entree') and heure(x) == '06:10', f'passage 1 : l\'auge coupée a ses 2 photos, une ligne ({len(au)})')
    v = vaches(b); note(len(v) == 1 and v[0].get('photo_entree') and v[0].get('photo_fond') and heure(v[0]) == '06:10', f"passage 1 : le refus VL, une fois, avec ses photos, à 6 h 10 ({[(y['heure'], bool(y['photo_entree'])) for y in v]})")
    E = ev(b); jet = [y for y in E if y['type'] == 'jete' and not y.get('groupe')]; net = [y for y in E if y['type'] == 'nettoyage']
    note(len(jet) == 1 and jet[0]['couloir'] == 'sud' and len(net) == 1 and len(E) == 6 and all(heure(y) == '06:10' for y in E), f'passage 1 : le jeté et le nettoyage, une fois chacun, à 6 h 10 ({len(E)} lignes : {augev(b)})')
    note(not t.err, f'passage 1 : aucune erreur {t.err[:3]}')
    # 2. brouillon du jour, jamais validé
    b = M.base(); a_ = M.appli(vieux); t = M.tel(b, TOM, a_); vieux_refus(t, valider=False, minutes=120)
    t.p.close(); t.p = None; a_.dossier = str(ICI.parent); t.ouvrir()
    note('Ce que tu avais commencé est là' in t.page(), f'passage 2 : « Ce que tu avais commencé est là » ({t.page()[:160]})'); t.image('passage_brouillon')
    note(t.p.get_attribute('[data-h="reste-nord"][data-v="2"]', 'aria-pressed') == 'true' and t.p.get_attribute('[data-h="reste-sud"][data-v="2"]', 'aria-pressed') == 'true', 'passage 2 : 2 h en tout = 2 h au nord et au sud')
    t.envoyer(); t.p.wait_for_timeout(1500); note(len(vaches(b)) == 1 and nombre(vaches(b)[0]['reste_min']) == 120 and augev(b) == [('reste', 'nord', 2), ('reste', 'sud', 2)], f'passage 2 : le brouillon part une fois ({len(vaches(b))}, {augev(b)})')
    t.ouvrir(); note('Ce que tu avais commencé' not in t.page() and t.p.locator('[data-h][aria-pressed=true]').count() == 0, 'passage 2 : envoyé, le brouillon n\'est plus repris'); note(not t.err, f'passage 2 : aucune erreur {t.err[:3]}')
    # 3. brouillon de l'auge 6 h avec ses photos
    b = M.base(); a_ = M.appli(vieux); t = M.tel(b, TOM, a_); t.ouvrir('auge', '.ag-tete')
    for n in (1, 2):
        with t.p.expect_file_chooser() as fc: t.p.click(f'[data-photo="{n}"]')
        fc.value.set_files(IMG); t.p.wait_for_selector(f'.ag-prendre[data-photo="{n}"] img')
    t.p.click('[data-q=reste][data-v=peu]'); t.p.wait_for_timeout(500); t.p.close(); t.p = None; a_.dossier = str(ICI.parent); t.ouvrir(); t.p.wait_for_timeout(1500)
    t.p.evaluate("document.querySelector('[data-z=photos]').open = true")
    note(t.p.locator('[data-photo] img').count() == 2, f"passage 3 : les 2 photos du brouillon de l'auge sont reprises ({t.p.locator('[data-photo] img').count()} ; {t.page()[:120]})"); note(not t.err, f'passage 3 : aucune erreur {t.err[:3]}')


def deux(M):
    vieux = ancienne()
    b = M.base(); t07 = M.tel(b, LEA, M.appli(vieux)); neuf = M.tel(b, TOM)
    vieux_refus(t07, minutes=180); b.heure(VEN + 'T06:30:00'); neuf.c.clock.set_system_time(datetime.datetime.fromisoformat(VEN + 'T06:30:00+01:00')); neuf.ouvrir()
    x = neuf.lignes(); note(len(x) == 1 and 'Léa' in x[0] and '6 h 10' in x[0], f'deux : le neuf lit la saisie du 0.7.0 ({x})')
    neuf.bon(2, 1); neuf.envoyer(); t07.c.clock.set_system_time(datetime.datetime.fromisoformat(VEN + 'T06:40:00+01:00')); t07.ouvrir('refus', '.rf-puces'); t07.p.wait_for_timeout(2500); t07.p.click('.rf-puce[data-lot=VL_BREHAND]'); t07.p.wait_for_timeout(500)
    s = lisse(t07.p.inner_text('.rf-corps')); note('Déjà fait ce matin par Tom' in s or ('Tom' in s and '6 h 30' in s), f'deux : le 0.7.0 lit la saisie du neuf ({s[:200]})')
    note(not t07.err + neuf.err, f'deux : aucune erreur {(t07.err + neuf.err)[:3]}')


# ---------- m : les gestes d'à côté ----------
def m(M):
    b = M.base(); t = M.tel(b); t.ouvrir()
    # brouillon : tout revient après fermeture
    t.bon(2, 1); t.jete('sud'); t.pourquoi('vaches', 'paille'); t.p.fill('[data-champ=poids]', '555'); t.ouvrir()
    note(t.p.get_attribute('[data-h="reste-nord"][data-v="2"]', 'aria-pressed') == 'true' and t.p.input_value('[data-champ=poids]') == '555' and t.p.input_value('[data-jete=sud]') == '1'
         and t.p.get_attribute('[data-etat=vaches][data-v=paille]', 'aria-pressed') == 'true', 'm. appli fermée au milieu : heures, poids, jeté et pourquoi sont là')
    # le lendemain : jamais envoyé tout seul au nom d'aujourd'hui
    b.heure('2027-01-02T06:10:00'); t.c.clock.set_system_time(datetime.datetime.fromisoformat('2027-01-02T06:10:00+01:00')); t.ouvrir()
    note("n'est pas parti" in t.page() and t.p.locator('[data-h][aria-pressed=true]').count() == 0 and not refus(b) and not ev(b), "m. le lendemain : le brouillon d'hier est dit « pas parti », la page est vide, rien n'est envoyé")
    # double toucher
    t.bon(1, 1); t.p.dblclick('[data-a=envoyer]'); t.p.wait_for_timeout(2500); t.vider(); t.p.wait_for_timeout(1500)
    note(len(vaches(b)) == 1 and len(ev(b)) == 2, f'm. double toucher sur « Enregistrer » : une saisie ({len(vaches(b))} refus, {len(ev(b))} lignes d\'auge)')
    # la tâche
    x = t.p.evaluate("ARVORIK.modules.refus.tuile(ARVORIK.socle.ctx('refus'))"); note(x.get('etat') == 'ok' and 'vaches notées' in x.get('sous', ''), f'm. la tâche « Refus » est faite dès les vaches notées ({x.get("etat")}, {x.get("sous")})')
    # grattage
    t.p.click('[data-z=gratter] summary'); t.p.click('[data-gratte=VL_BREHAND]'); t.p.wait_for_timeout(1200)
    g = b.onglet('Grattage'); note(len(g) == 1 and g[0].get('code_lot') == 'VL_BREHAND' and "Gratté aujourd'hui" in t.page(), f'm. « Gratter l\'auge » : noté et dit ({len(g)})')
    t.coupe = True; t.p.click('[data-gratte=PREPA]'); t.p.wait_for_timeout(1200); note('pas encore parti' in t.txt('[data-grattage]'), 'm. grattage sans réseau : « pas encore parti »'); note(t.vider(), 'm. puis il part'); note(len(b.onglet('Grattage')) == 2, 'm. deux grattages dans la base')
    # autres lots
    n0 = len(refus(b)); t.p.click('[data-z=autres] summary'); t.p.click('[data-pas="bon-PREPA"][data-s="1"]'); t.p.click('[data-pas="bon-PREPA"][data-s="1"]'); t.p.click('[data-pas="jete-PREPA"][data-s="1"]'); t.pourquoi('PREPA', 'chauffe')
    if t.p.is_visible('[data-kg=PREPA]'): note(t.p.is_disabled('[data-a=envoyer]'), 'm. lot sans consommation connue : les kg sont demandés'); t.p.fill('[data-kg=PREPA]', '40')
    t.p.click('[data-pas="bon-TAR_MAGUELO"][data-s="1"]')
    if t.p.is_visible('[data-kg=TAR_MAGUELO]'): t.p.fill('[data-kg=TAR_MAGUELO]', '30')
    t.forme('m. autres lots ouverts'); t.image('m_autres'); t.envoyer(); t.p.wait_for_timeout(1500)
    L = {x['code_lot']: x for x in refus(b)[n0:]}
    note(sorted(L) == ['PREPA', 'TAR_MAGUELO'] and nombre(L['PREPA']['reste_min']) == 60 and L['PREPA']['mangeable'] == 'non' and nombre(L['TAR_MAGUELO']['reste_min']) == 30, f'm. autres lots : prépa 1 h (et du jeté), Maguelo 30 min ({[(k, v["reste_min"], v["mangeable"]) for k, v in L.items()]})')
    x = ' '.join(t.lignes()); note('Prépa vêlage : 1 h (jeté)' not in x, f'm. « Noté aujourd\'hui » ne dit pas « 1 h (jeté) » quand 1 h est le BON ({x})')
    note(not t.err, f'm. aucune erreur {t.err[:2]}')
    # heure changée
    b = M.base(VEN + 'T09:00:00'); t = M.tel(b); t.ouvrir(); t.t('[data-a=changer]'); t.p.fill('[data-champ=heure]', '05:45'); t.bon(2, 1); H = '05:45'
    if M.vieux_serveur:      # relecture R1 : le serveur 0.7.0 ne prendrait pas cette heure dans Refus : le bouton est éteint exprès
        note(t.p.is_disabled('[data-a=envoyer]') and 'mets l\'heure de maintenant' in t.txt('[data-manque]') and not refus(b) and not ev(b), f"m. serveur 0.7.0 : une heure ancienne ne part pas ({t.txt('[data-manque]')})")
        H = '09:00'; t.p.fill('[data-champ=heure]', H); t.p.wait_for_timeout(200)
    t.envoyer()
    note(heure((vaches(b) or [{}])[0]) == H and all(heure(y) == H for y in ev(b)) and ev(b), f'm. « changer » l\'heure : {H} partout ({[(y["heure"]) for y in ev(b)]})')
    # écran « Refus jetés » fermé à quelqu'un
    b = M.base(); urllib.request.urlopen(urllib.request.Request(b.url + '/exec', data=json.dumps({'_cle': KEVIN, 'action': 'socle.droit_ecrire', 'prenom': 'Tom', 'module': 'auge_jete', 'voit': False, '_ecriture': True, '_id': 'droit1'}).encode())).read()
    t = M.tel(b); t.ouvrir(); t.p.wait_for_timeout(1200); note(t.p.locator('[data-jete]').count() == 0, f'm. « Refus jetés » fermé à Tom : pas de jeté des vaches ({t.p.locator("[data-jete]").count()})')
    # lundi corrigé : un seul nettoyage compte
    b = M.base(LUN + 'T07:00:00'); t = M.tel(b); t.ouvrir(); t.p.check('[data-champ=lundi]'); t.bon(3, 1); t.envoyer(); t.p.wait_for_timeout(1500)
    t.p.click('[data-z=notes] [data-a=corriger]'); t.p.wait_for_timeout(300); note(t.p.is_checked('[data-champ=lundi]'), 'm. corriger le lundi : la case revient cochée'); t.h('reste-nord', 2); t.envoyer(); t.p.wait_for_timeout(1500)
    E = ev(b); note(len(E) == 5 and len({y['groupe'] for y in E}) == 1 and ('reste', 'nord', 2) in augev(b), f'm. lundi corrigé : un seul nettoyage compte ({augev(b)})')
    # démo
    c = t.c.browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); c.route('https://**', lambda r: r.abort()); p = c.new_page(); err = []
    p.on('pageerror', lambda x: err.append(str(x))); p.goto(t.appli.url + 'index.html?demo=Elise#m/refus'); p.wait_for_selector('[data-a=envoyer]'); p.wait_for_timeout(800)
    p.click('[data-h="reste-nord"][data-v="2"]'); p.click('[data-h="reste-sud"][data-v="1"]'); p.click('[data-a=envoyer]'); p.wait_for_selector('.rp-fait'); note(not err, f'm. démo : on peut enregistrer, aucune erreur {err[:2]}'); c.close()
    # Kevin : un poids seul ne donne pas un bouton qui échoue
    b = M.base(); t = M.tel(b); t.ouvrir(); t.p.fill('[data-champ=poids]', '500'); t.p.wait_for_timeout(200)
    note(t.p.is_disabled('[data-a=envoyer]'), f'm. un poids seul (sans heures) : « Enregistrer » reste éteint ({t.txt("[data-a=envoyer]")!r}, « {t.txt("[data-manque]")} »)')


# ---------- le téléphone neuf contre le serveur d'avant ----------
def ancien(M):
    M.vieux_serveur = True
    for nom, fn in (('a', a), ('b', b_), ('c', c), ('d', d), ('e', e), ('g', g), ('h', h), ('i', i), ('l', l), ('m', m)):
        print('   · serveur 0.7.0, scénario', nom, flush=True)
        try: fn(M)
        except Exception as x: note(False, f'serveur 0.7.0, {nom} : arrêté ({type(x).__name__} : {str(x).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
        for t in M.tels: t.c.close()
        M.tels = []
    # sans réseau, reçu plus tard : tout arrive une fois ; seul l'onglet Refus prend l'heure d'arrivée (la correction est dans le .gs neuf)
    b = M.base(); t = M.tel(b); t.ouvrir(); t.coupe = True; t.bon(2, 1); t.photo(1); t.photo(2); t.envoyer()
    b.heure(VEN + 'T09:00:00'); t.c.clock.set_system_time(datetime.datetime.fromisoformat(VEN + 'T09:00:00+01:00')); t.ouvrir(); note(t.vider(), 'serveur 0.7.0, sans réseau puis retour : la file se vide')
    au = [x for x in refus(b) if x['code_lot'] == 'AUGE_6H']
    note(len(vaches(b)) == 1 and len(ev(b)) == 2 and len(au) == 1 and au[0].get('photo_fond') and au[0].get('photo_entree'), f'serveur 0.7.0 : tout arrive une fois, photos comprises ({len(vaches(b))} refus, {len(ev(b))} lignes d\'auge)')
    note(all(heure(y) == '06:10' for y in ev(b)) and heure(au[0]) == '06:10', "serveur 0.7.0 : l'auge garde 6 h 10")
    note(heure(vaches(b)[0]) == '09:00', f"serveur 0.7.0 : l'onglet Refus note l'heure d'ARRIVÉE, comme en 0.7.0 ({heure(vaches(b)[0])})")
    t.ouvrir(); x = t.lignes(); note(len(x) == 1 and 'pas encore parti' not in x[0] and 'À corriger' not in x[0], f'serveur 0.7.0 : une seule ligne à l\'écran ({x})')
    note(not t.err, f'serveur 0.7.0 : aucune erreur {t.err[:2]}')
    # saisie de la veille qui ne part que le lendemain
    b = M.base(VEN + 'T18:00:00'); t = M.tel(b); t.ouvrir(); t.coupe = True; t.bon(2, 1); t.envoyer()
    b.heure('2027-01-02T07:00:00'); t.c.clock.set_system_time(datetime.datetime.fromisoformat('2027-01-02T07:00:00+01:00')); t.ouvrir(); note(t.vider(), 'serveur 0.7.0, saisie de la veille : elle part le lendemain')
    note(all(date(y) == VEN for y in ev(b)) and date(vaches(b)[0]) == '2027-01-02', f"serveur 0.7.0 : datée de la veille à l'auge, du jour d'ARRIVÉE dans Refus, comme en 0.7.0 ({date(vaches(b)[0])})")


def main():
    tmp = pathlib.Path(tempfile.mkdtemp()); script = tmp / 'serveur_refus.js'; script.write_text(SERVEUR, encoding='utf8')
    choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for nom, fn in (('a', a), ('b', b_), ('c', c), ('d', d), ('e', e), ('f', f), ('g', g), ('h', h), ('i', i), ('j', j), ('k', k), ('l', l), ('m', m), ('passage', passage), ('deux', deux), ('ancien', ancien)):
            if choix and nom not in choix: continue
            print('---', nom, flush=True); M = Monde(nav, script)
            try: fn(M)
            except Exception as x:
                note(False, f'{nom} : arrêté ({type(x).__name__} : {str(x).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
                for n, t in enumerate(M.tels):
                    try: t.p.screenshot(path=str(CAPT / f'echec_{nom}_{n}.png'), full_page=True); print('      ', n, t.p.url.split('#')[-1], t.err[:3])
                    except Exception: pass
            M.fermer()
        nav.close()
    print(f'refus_page_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
