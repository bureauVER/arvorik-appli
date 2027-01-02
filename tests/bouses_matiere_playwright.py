"""Écrans « Bouses » et « Matière sèche » (390 × 844, vrai socle HORS démo, serveur imité, chiffres INVENTÉS).
   flock /tmp/navigateur-0.lock python3 tests/bouses_matiere_playwright.py [dossier des captures]
   1. bouses : photo, image d'exemple, raison sans photo ; champs envoyés = ceux de la 0.7.3 ;
   2. sans réseau (gardé, parti une seule fois au retour) ; erreur du serveur (rien de perdu) ; double toucher ; plan en retard ;
   3. matière sèche : simple, 2e analyse, chiffres incohérents ; un plan neuf n'efface rien ; sans liste : « Réessayer » ;
   4. Élise, Matteo, Kevin ; rien ne déborde, boutons de 44 px ; 0 erreur de console ; démo et tests/alim.html."""
import base64, copy, datetime, json, os, pathlib, re, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright, expect

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/bouses_matiere'); CAPT.mkdir(parents=True, exist_ok=True)
PHOTO = CAPT / 'essai.png'; PHOTO.write_bytes(png_chiffres())
IMG = 'data:image/png;base64,' + base64.b64encode(png_chiffres()).decode()
ok, ko = [], []
expect.set_options(timeout=6000)
# les champs que l'écran Mélangeuse de la 0.7.3 envoyait (hors champs techniques du socle)
CHAMPS_BOUSES = {'lot', 'niveau', 'heure', 'photo', 'raison', 'exemple'}
CHAMPS_MS = {'code', 'fourrage', 'vide', 'frais', 'sec', 'ms', 'msVigueur', 'ecart', 'heure', 'vide2', 'frais2', 'sec2', 'photo', 'raison', 'chiffreLu'}


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()
def champs(d): return {k for k in d if not k.startswith('_') and k not in ('action', 'cle', 'jeton')}


def plan_neuf():
    return {'ok': True, 'date': str(datetime.date.today()), 'heure': '07:00', 'tournees': [], 'faits': {}, 'validation': {'etat': 'auto'}, 'refus': {}, 'bouses': {},
            'roles': {'vaches': ['Elise']}, 'chauffeur': 'Matteo', 'personnes': [], 'ration': [],
            'ms': {'jours': '1,4', 'faites': {}, 'fourrages': [{'code': 'F1', 'nom': 'Fourrage essai un', 'ms': 35, 'date': 'essai'}, {'code': 'F2', 'nom': 'Fourrage essai deux', 'ms': 30}]}}


class Tel:
    def __init__(self, nav, base, prenom='Elise', role='salarie'):
        self.base, self.appels, self.err, self.plan = base, [], [], plan_neuf()
        self.coupe, self.refus, self.retenir, self.retenus = False, '', False, []
        profil = {'utilisateur': {'prenom': prenom, 'role': role}, 'droits': {}, 'reglages': {}, 'personnes': []}

        def repondre(route, r): route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(dict(r, version='0.7.3')))

        def api(route):
            if self.coupe: return route.abort()
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); self.appels.append(d)
            if a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a == 'images.liste':
                r = {'ok': True, 'images': [{'id': 'img-diarrhee', 'titre': 'Diarrhée', 'url': IMG, 'valeur': 'liquides (diarrhée)'}] if d.get('categorie') == 'bouses' else []}
            elif a == 'melangeuse.plan':
                if self.retenir: return self.retenus.append(route)
                r = copy.deepcopy(self.plan)
            elif a == 'melangeuse.pouls': r = {'ok': True, 'code': 'ZZZZ', 'plan': dict(copy.deepcopy(self.plan), code='ZZZZ')}
            elif a in ('melangeuse.bouses', 'melangeuse.ms'):
                if self.refus: r = {'ok': False, 'erreur': self.refus}
                else:
                    if a == 'melangeuse.bouses': self.plan['bouses'][d['lot']] = {'niveau': d['niveau'], 'prenom': prenom, 'heure': d['heure']}
                    else: self.plan['ms']['faites'][d['code']] = {'ms': d['ms'], 'prenom': prenom, 'heure': d['heure']}
                    r = copy.deepcopy(self.plan)
            else: r = {'ok': True}
            repondre(route, r)
        self.repondre = repondre
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(8000)
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        if '"bouses"' not in conf: conf = conf.replace('"melangeuse+css",', '"melangeuse+css", "bouses", "matiere",')   # avant la fusion
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        self.p = p = c.new_page(); p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and not re.search(r'ERR_FAILED|ERR_INTERNET', m.text) else None)
        p.goto(base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
    def ouvrir(self, m): self.p.goto(self.base + 'index.html?x=1#m/' + m); self.p.wait_for_selector(f'section.mod-{m} .mg-corps')
    def txt(self, s='#v-module'): return lisse(self.p.inner_text(s))
    def envois(self, a): return [d for d in self.appels if d.get('action') == a]
    def photo(self, zone=''):
        with self.p.expect_file_chooser() as fc: self.p.click(zone + ' .pe-prendre')
        fc.value.set_files(str(PHOTO)); self.p.wait_for_selector(zone + ' .pe-apercu:not(.hide)'); self.p.click(zone + ' .pe-suite'); self.p.wait_for_selector(zone + ' .pe-fini')
    def pressee(self, v): return self.p.get_attribute(f'.mg-choix[data-v="{v}"]', 'aria-pressed') == 'true'
    def taille(self, nom):
        note(self.p.evaluate('document.documentElement.scrollWidth') <= 390, f'4. {nom} : rien ne dépasse à droite')
        h = self.p.evaluate("Math.min(...[...document.querySelectorAll('#v-module button, #v-module input.mg-champ')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect().height))")
        note(h >= 44, f'4. {nom} : boutons et champs de 44 px au moins ({h:.0f})')


def attendre(t, f, ms=6000):
    for _ in range(ms // 100):
        if f(): return True
        t.p.wait_for_timeout(100)
    return False


def bouses(T):
    t = T(); t.ouvrir('bouses'); p = t.p
    expect(p.locator('[data-qui]')).to_contain_text('Elise')
    note(p.is_disabled('#mg-bok'), '1. rien choisi : « Enregistrer » éteint')
    p.wait_for_selector('.pe-img'); t.taille('Bouses')
    p.screenshot(path=str(CAPT / '1_bouses.png'), full_page=True)
    p.click('.mg-choix[data-v="dures"]'); note(p.is_disabled('#mg-bok'), '1. sans photo ni raison : toujours éteint')
    t.photo(); p.click('#mg-bok'); p.wait_for_selector('#mg-msg .mg-note.ok')
    d = t.envois('melangeuse.bouses')[-1]
    note(champs(d) == CHAMPS_BOUSES, f'1. mêmes champs que la 0.7.3 : {sorted(champs(d))}')
    note(d['lot'] == 'VL_BREHAND' and d['niveau'] == 'dures' and re.fullmatch(r'\d\d:\d\d', d['heure']) and d['photo'].get('base64') and d['raison'] == '' and d['exemple'] == '' and d['_ecriture'] is True, '1. valeurs : lot, niveau, heure, photo')
    note(t.txt('#mg-msg') == 'Bouses enregistrées. Merci.' and 'Déjà noté ce matin : dures par Elise' in t.txt() and not t.pressee('dures') and p.is_disabled('#mg-bok'), f"1. après : {t.txt('[data-deja]')!r}, formulaire vide")
    p.screenshot(path=str(CAPT / '2_bouses_enregistrees.png'), full_page=True)
    # image d'exemple : elle remplit la réponse
    p.wait_for_selector('.pe-img'); p.click('.pe-img:has-text("Diarrhée")'); t.photo(); note(t.pressee('liquides'), '1. image « Diarrhée » : « Liquides » choisi')
    p.click('#mg-bok'); assert attendre(t, lambda: len(t.envois('melangeuse.bouses')) == 2)
    d = t.envois('melangeuse.bouses')[-1]; note(d['niveau'] == 'liquides' and d['exemple'] == 'img-diarrhee', '1. par image : niveau et exemple envoyés')
    # raison sans photo
    p.wait_for_selector('.pe-passer'); p.click('.mg-choix[data-v="normales"]'); p.click('.pe-passer'); p.click('[data-r="Animal dangereux"]'); p.click('.pe-suite'); p.click('#mg-bok')
    assert attendre(t, lambda: len(t.envois('melangeuse.bouses')) == 3)
    d = t.envois('melangeuse.bouses')[-1]; note(d['photo'] is None and d['raison'] == 'Animal dangereux' and champs(d) == CHAMPS_BOUSES, '1. sans photo, avec raison')
    note(not t.err, f'1. aucune erreur {t.err[:2]}')


def pannes(T):
    # erreur du serveur : rien n'est perdu à l'écran
    t = T(); t.ouvrir('bouses'); p = t.p; p.wait_for_selector('.pe-img'); p.click('.mg-choix[data-v="dures"]'); t.photo()
    t.refus = 'Essai : refus du serveur.'; p.click('#mg-bok'); p.wait_for_selector('#mg-msg .mg-note.b')
    note(t.pressee('dures') and p.is_enabled('#mg-bok') and p.locator('.pe-fini').count() == 1 and 'refus du serveur' in t.txt('#mg-msg'), '2. erreur du serveur : réponse et photo restent, « Enregistrer » se rallume')
    # écran redessiné ou rouvert : la réponse et la photo sont toujours là
    p.evaluate("location.hash = 'messages'"); p.wait_for_timeout(300); p.evaluate("location.hash = 'm/bouses'"); p.wait_for_selector('[data-refaire]')
    note(t.pressee('dures') and p.is_enabled('#mg-bok'), "2. quitter et revenir : rien de perdu")
    t.refus = ''; p.click('#mg-bok'); p.wait_for_selector('#mg-msg .mg-note.ok')
    d = t.envois('melangeuse.bouses'); note(len(d) == 2 and d[-1]['photo'].get('base64'), '2. nouvel essai : parti, avec la photo')
    # double toucher
    p.wait_for_selector('.pe-img'); p.click('.mg-choix[data-v="normales"]'); t.photo()
    avant = len(t.envois('melangeuse.bouses')); p.evaluate("const b = document.querySelector('#mg-bok'); b.click(); b.click(); b.dispatchEvent(new MouseEvent('click'))"); p.wait_for_timeout(1200)
    note(len(t.envois('melangeuse.bouses')) == avant + 1, f"2. double toucher : un seul envoi ({len(t.envois('melangeuse.bouses')) - avant})")
    note(not t.err, f'2. aucune erreur {t.err[:2]}')
    # sans réseau : gardé, puis parti une seule fois
    t = T(); t.ouvrir('bouses'); p = t.p; p.wait_for_selector('.pe-img'); t.ctx.set_offline(True)
    p.click('.mg-choix[data-v="liquides"]'); t.photo(); p.click('#mg-bok'); p.wait_for_selector('#mg-msg .mg-note.w')
    note('Gardé sur le téléphone' in t.txt('#mg-msg') and not t.envois('melangeuse.bouses'), f"2. sans réseau : {t.txt('#mg-msg')!r}")
    t.ctx.set_offline(False); assert attendre(t, lambda: t.envois('melangeuse.bouses'), 40000); p.wait_for_timeout(1500)
    d = t.envois('melangeuse.bouses'); note(len(d) == 1 and d[0]['niveau'] == 'liquides' and champs(d[0]) == CHAMPS_BOUSES and d[0]['photo'].get('base64'), f'2. retour du réseau : parti une seule fois ({len(d)}), avec la photo')
    note(not t.err, f'2. aucune erreur {t.err[:2]}')
    # le plan arrive pendant la saisie ; pas de plan du tout : on note quand même
    t = T(); t.retenir = True; t.plan['bouses'] = {'VL_BREHAND': {'niveau': 'normales', 'prenom': 'Matteo', 'heure': '06:30'}}; t.ouvrir('bouses'); p = t.p
    p.wait_for_selector('.pe-img'); p.click('.mg-choix[data-v="dures"]'); t.photo()
    note(p.is_enabled('#mg-bok') and 'Déjà noté' not in t.txt(), '2. plan pas arrivé : on peut noter')
    t.retenir = False
    for r in t.retenus: t.repondre(r, copy.deepcopy(t.plan))
    expect(p.locator('[data-deja]')).to_contain_text('Déjà noté ce matin : normales par Matteo à 6 h 30')
    note(t.pressee('dures') and p.locator('.pe-fini').count() == 1 and p.is_enabled('#mg-bok'), '2. plan arrivé après : les 2 lignes se remplissent, rien effacé')
    note(not t.err, f'2. aucune erreur {t.err[:2]}')
    # un plan d'hier ne dit pas « déjà noté ce matin »
    t = T(); t.plan['date'] = str(datetime.date.today() - datetime.timedelta(days=1)); t.plan['bouses'] = {'VL_BREHAND': {'niveau': 'dures', 'prenom': 'Matteo', 'heure': '06:30'}}
    t.ouvrir('bouses'); t.p.wait_for_timeout(800); note('Déjà noté' not in t.txt(), "2. plan d'hier : pas de « Déjà noté ce matin »")


def g(p, k, v): p.fill(f'#mg-msform [data-g="{k}"]', v)


def matiere(T):
    t = T(); t.ouvrir('matiere'); p = t.p; p.wait_for_selector('[data-ms]')
    note(t.p.inner_text('#v-module h2').startswith('Matière sèche') and not re.search(r'\bMS\b', t.txt()), '3. « Matière sèche » partout, pas de « MS » tout seul')
    p.screenshot(path=str(CAPT / '3_matiere.png'), full_page=True); t.taille('Matière sèche')
    p.click('[data-ms="F1"]'); p.wait_for_selector('#mg-msform .pe-prendre')
    g(p, 'frais', '500'); g(p, 'sec', '600')
    note('Chiffres incohérents' in t.txt('#mg-msres') and p.is_disabled('#mg-msok'), '3. sec plus lourd que frais : « Chiffres incohérents »')
    g(p, 'sec', '175'); note('Matière sèche 35 %' in t.txt('#mg-msres') and p.is_disabled('#mg-msok') and not p.is_visible('#mg-ms2'), '3. 35 % calculé ; sans photo : éteint')
    t.photo('#mg-msform'); note(p.is_enabled('#mg-msok'), '3. avec la photo : « Enregistrer » allumé')
    t.taille('Matière sèche, pesée'); p.click('#mg-msok'); p.wait_for_selector('#mg-msg .mg-note.ok')
    d = t.envois('melangeuse.ms')[-1]
    note(champs(d) == CHAMPS_MS, f'3. mêmes champs que la 0.7.3 : {sorted(champs(d))}')
    attendu = {'code': 'F1', 'fourrage': 'Fourrage essai un', 'vide': 0, 'frais': 500, 'sec': 175, 'ms': 35, 'msVigueur': 35, 'ecart': 0, 'vide2': '', 'frais2': '', 'sec2': '', 'raison': '', 'chiffreLu': None}
    note(all(d[k] == v for k, v in attendu.items()) and d['photo'].get('base64'), '3. valeurs de la pesée simple')
    note('enregistrée : 35 %' in t.txt('#mg-msg') and "Fait aujourd'hui : 35 % par Elise" in t.txt() and p.locator('#mg-msform .mg-carte').count() == 0, f"3. après : {t.txt('#mg-msg')!r}")
    # 2e analyse, erreur du serveur, plan neuf pendant la saisie
    p.click('[data-ms="F2"]'); p.wait_for_selector('#mg-msform .pe-prendre'); g(p, 'vide', '100'); g(p, 'frais', '600'); g(p, 'sec', '300')
    note(p.is_visible('#mg-ms2') and p.is_disabled('#mg-msok'), '3. 40 % contre 30 % : 2e analyse demandée'); t.photo('#mg-msform'); note(p.is_disabled('#mg-msok'), '3. sans la 2e analyse : éteint')
    g(p, 'frais2', '500'); g(p, 'sec2', '190')
    note('38 % · moyenne 39 %' in t.txt('#mg-msres2') and p.is_enabled('#mg-msok'), f"3. {t.txt('#mg-msres2')!r}")
    # la ration change : le socle reçoit un plan neuf
    t.plan['ms']['fourrages'][0]['nom'] = 'Fourrage essai un bis'; t.plan['ms']['faites']['F1'] = {'ms': 36, 'prenom': 'Kevin', 'heure': '08:00'}
    p.evaluate("ARVORIK.socle.ctx('matiere').ration.actualiser(true)"); p.wait_for_timeout(1500)
    if p.locator('#bActualiser').count(): p.click('#bActualiser')
    expect(p.locator('[data-liste]')).to_contain_text('essai un bis'); p.wait_for_selector('#mg-msform [data-refaire]')
    v = [p.input_value(f'#mg-msform [data-g="{k}"]') for k in ('vide', 'frais', 'sec', 'vide2', 'frais2', 'sec2')]
    note(v == ['100', '600', '300', '0', '500', '190'] and p.is_enabled('#mg-msok'), f'3. plan neuf : chiffres tapés et photo gardés {v}')
    t.refus = 'Essai : refus du serveur.'; p.click('#mg-msok'); p.wait_for_selector('#mg-msg .mg-note.b')
    note(p.input_value('#mg-msform [data-g="sec2"]') == '190' and p.is_enabled('#mg-msok'), '3. erreur du serveur : rien de perdu'); t.refus = ''
    p.screenshot(path=str(CAPT / '4_matiere_2e_analyse.png'), full_page=True)
    avant = len(t.envois('melangeuse.ms')); p.evaluate("const b = document.querySelector('#mg-msok'); b.click(); b.click(); b.dispatchEvent(new MouseEvent('click'))"); p.wait_for_selector('#mg-msg .mg-note.ok'); p.wait_for_timeout(600)
    d = t.envois('melangeuse.ms'); note(len(d) == avant + 1, f'3. double toucher : un seul envoi ({len(d) - avant})')
    d = d[-1]; note(d['ms'] == 40 and d['ecart'] == 10 and (d['vide2'], d['frais2'], d['sec2']) == (0, 500, 190) and champs(d) == CHAMPS_MS, '3. 2e analyse : mêmes champs, mêmes valeurs qu\'avant')
    note('39 % (moyenne des 2 analyses)' in t.txt('#mg-msg'), f"3. {t.txt('#mg-msg')!r}")
    note(not t.err, f'3. aucune erreur {t.err[:2]}')
    # sans réseau pendant la pesée
    t = T(); t.ouvrir('matiere'); p = t.p; p.click('[data-ms="F1"]'); g(p, 'frais', '500'); g(p, 'sec', '175'); t.photo('#mg-msform'); t.ctx.set_offline(True)
    p.click('#mg-msok'); p.wait_for_selector('#mg-msg .mg-note.w'); note('Gardé sur le téléphone' in t.txt('#mg-msg') and not t.envois('melangeuse.ms'), '3. sans réseau : gardé')
    t.ctx.set_offline(False); assert attendre(t, lambda: t.envois('melangeuse.ms'), 40000); p.wait_for_timeout(1500)
    note(len(t.envois('melangeuse.ms')) == 1, '3. retour du réseau : parti une seule fois')
    # liste jamais lue et pas de réseau
    t = T(); t.retenir = True; t.ouvrir('matiere'); p = t.p; p.wait_for_timeout(500)
    for r in t.retenus: r.abort()
    p.wait_for_selector('[data-encore]'); note("La liste des fourrages n'est pas là : pas de réseau." in t.txt(), f"3. {t.txt('[data-liste]')!r}")
    p.screenshot(path=str(CAPT / '5_matiere_sans_liste.png'), full_page=True)
    t.retenir = False; p.click('[data-encore]'); p.wait_for_selector('[data-ms]'); note(not t.err, f'3. « Réessayer » : la liste revient {t.err[:2]}')


def personnes(T):
    for prenom, role in (('Elise', 'salarie'), ('Matteo', 'chauffeur'), ('Kevin', 'kevin')):
        t = T(prenom=prenom, role=role); t.ouvrir('bouses'); t.p.wait_for_selector('#mg-bok'); a = t.p.locator('#v-module h2').inner_text()
        t.ouvrir('matiere'); t.p.wait_for_selector('[data-ms]')
        s = t.p.evaluate("async () => (await ARVORIK.socle.ctx('bouses').saisies()).filter(x => x.module === 'bouses' || x.module === 'matiere').map(x => x.titre).sort()")
        note(a == 'Bouses' and s == ['Bouses', 'Matière sèche'] and not t.err, f'4. {prenom} : les 2 écrans s\'ouvrent, dans « Saisir » {t.err[:2]}')


def demos(nav, base):
    c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); p = c.new_page(); err = []
    p.on('pageerror', lambda e: err.append(str(e))); p.on('console', lambda m: err.append(m.text) if m.type == 'error' else None); c.set_default_timeout(8000)
    q = 'index.html?demo=Elise&modules=melangeuse%2Bcss,bouses,matiere,semaine%2Bcss'
    p.goto(base + q + '#m/bouses'); p.wait_for_selector('.pe-passer'); p.click('.mg-choix[data-v="normales"]'); p.click('.pe-passer'); p.click('[data-r="Urgence"]'); p.click('.pe-suite')
    p.wait_for_function('!ARVORIK.socle.enAttente()'); p.wait_for_timeout(800)   # la trace de la photo part d'abord (sinon la saisie la suit dans la file)
    p.click('#mg-bok'); p.wait_for_selector('#mg-msg .mg-note.ok')
    note('Déjà noté ce matin : normales' in p.inner_text('#v-module'), '4. démo : bouses enregistrées')
    p.evaluate("location.hash = 'm/matiere'"); p.wait_for_selector('[data-ms]'); note(True, '4. démo : matière sèche')
    p.goto((RACINE / 'tests' / 'alim.html').as_uri() + '?vue=bouses&qui=Kevin'); p.wait_for_selector('#mg-bok')
    p.click('.mg-choix[data-v="dures"]'); p.click('.t-demo-ph'); p.click('#mg-bok'); p.wait_for_selector('#mg-msg .mg-note.ok')
    note('Déjà noté ce matin : dures' in p.inner_text('#t-vue'), '4. alim.html ?vue=bouses : action melangeuse.bouses reçue par la démo de la mélangeuse')
    p.click('.t-barre [data-v="matiere"]'); p.wait_for_selector('[data-ms]'); note(not err, f'4. aucune erreur en démo {err[:2]}'); c.close()


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (bouses, pannes, matiere, personnes):
            ts = []
            def T(**o): ts.append(Tel(nav, base, **o)); return ts[-1]
            try: f(T)
            except Exception as e: note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200] if str(e) else type(e).__name__})'); os.environ.get('DETAIL') and traceback.print_exc()
            for t in ts: t.ctx.close()
        try: demos(nav, base)
        except Exception as e: note(False, f'demos : arrêté ({str(e).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
        nav.close()
    srv.shutdown()
    print(f'bouses_matiere_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
