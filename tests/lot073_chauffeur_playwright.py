"""0.7.3 – LE CHAUFFEUR, DE BOUT EN BOUT (testeur T2b) : Chromium 390 × 844, vrai socle, VRAIS .gs sur le faux Google. Ration, vaches, personnes INVENTÉES.
   python3 tests/lot073_chauffeur_playwright.py [dossier des captures]      SEULEMENT=parcours,vite,zero,sur_telephone,menu"""
import base64, json, os, pathlib, re, subprocess, sys, time, traceback, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright, expect

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/lot073_chauffeur'); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN, LEA = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01'
ok, ko = [], []
expect.set_options(timeout=9000)


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True); return c
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


class Serveur:
    def __init__(self):
        self.proc = subprocess.Popen(['node', str(ICI / 'lot073_chauffeur_serveur.js')], stdout=subprocess.PIPE, text=True)
        x = json.loads(self.proc.stdout.readline()); self.url, self.decalage, self.n, self.plus = f"http://127.0.0.1:{x['port']}", x['decalage'], 0, 0
    def lire(self, chemin, **p): return json.loads(urllib.request.urlopen(self.url + chemin + '?' + urllib.parse.urlencode(p)).read())
    def feuille(self, nom): return self.lire('/feuille', nom=nom)['lignes']
    def appel(self, cle, action, ecrit=True, **d):
        self.n += 1
        if 'cle_reglage' in d: d['cle'] = d.pop('cle_reglage')
        if ecrit: d = {'_ecriture': True, '_id': f't{self.n}', **d}
        r = json.loads(urllib.request.urlopen(urllib.request.Request(self.url + '/exec', data=json.dumps({'_cle': cle, 'action': action, **d}).encode())).read())
        assert r.get('ok', True), (action, r); return r
    def plan(self): return self.appel(LEA, 'melangeuse.plan', False)

    def ferme(self, box2=6, box3=8):
        """recette, mode, vaches des boxes, chauffeur : sans commande de Kevin"""
        self.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa')
        self.appel(KEVIN, 'prepa.recette', du='2026-12-01', ration_vl=20, paille=4, zeo=1.5)
        self.appel(KEVIN, 'prepa.mode', id='MODEPREPATEST', box='prepa', mode='vl', du='2026-12-01')
        self.appel(KEVIN, 'prepa.box', box='2', vaches=box2); self.appel(KEVIN, 'prepa.box', box='3', vaches=box3)

    def preparer(self, box2=6, box3=8, mels=2):
        """Kevin : recette, mode, vaches des deux boxes, chauffeur, puis ses mélangeuses du jour"""
        self.ferme(box2, box3)
        P = self.plan(); V = P['vl']; base = V['base']; t = sum(x['kgBrut'] for x in base)
        L = []
        for i in range(mels):
            lignes = [{'cle': x['cle'], 'code': x['code'], 'aliment': x['aliment'], 'kg': round(x['kgBrut'] * 4000 / t), 'ms': x['ms']} for x in base]
            tot = sum(x['kg'] for x in lignes)
            L.append({'id': f'cmd{i + 1}', 'numero': i + 1, 'lignes': lignes, 'total': tot, 'prepaKg': 600 if i == 0 else 0, 'nordKg': round((tot - (600 if i == 0 else 0)) * .35), 'sudKg': tot - (600 if i == 0 else 0) - round((tot - (600 if i == 0 else 0)) * .35), 'depart': '', 'equilibre': '', 'demande': {}})
        self.appel(KEVIN, 'melangeuse.commander_jour', date=V['date'], mels=L)
        return self.plan()


class Tel:
    def __init__(self, nav, base, s, cle=LEA):
        self.s, self.base, self.cle, self.err, self.appels, self.coupe = s, base, cle, [], [], False
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); c.set_default_timeout(12000)
        c.add_init_script(f"(() => {{ const V = Date, d = () => {s.decalage} + Number(localStorage.getItem('test_plus') || 0); window.Date = class extends V {{ constructor(...a) {{ if (a.length) super(...a); else super(V.now() + d()); }} static now() {{ return V.now() + d(); }} }}; window.__vib = []; navigator.vibrate = x => {{ window.__vib.push(x); return true; }}; }})()")
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.url}/exec"', (ICI.parent / 'config.js').read_text(encoding='utf8'))
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf)); c.route('https://**', lambda r: r.abort())
        self.ouvrir(True)
    def ouvrir(self, premiere=False):
        self.p = p = self.ctx.new_page(); p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        p.on('request', lambda r: self.appels.append(json.loads(r.post_data)) if r.url.endswith('/exec') and r.post_data else None)
        p.goto(self.base + 'index.html' + (f'?cle={self.cle}' if premiere else '') + '#m/melangeuse')
        p.wait_for_selector('.mg-onglets', state='attached')
    def rouvrir(self):
        """l'appli est fermée puis rouverte (même téléphone : même mémoire)"""
        self.p.close(); self.ouvrir()
        self.p.wait_for_selector('.mg-mode .mg-liste, .mg-puces, #mg-agrandir')
    def avancer(self, secondes):
        self.p.evaluate("s => localStorage.setItem('test_plus', String(Number(localStorage.getItem('test_plus') || 0) + s * 1000))", secondes)
    def de(self, a): return [d for d in self.appels if d.get('action') == a]
    def txt(self, s): return lisse(self.p.locator(s).first.inner_text())
    def ch(self): return self.p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03') || 'null')")
    def attendre(self, f, ms=9000):
        for _ in range(ms // 100):
            if f(): return True
            self.p.wait_for_timeout(100)
        return bool(f())
    def photo(self, n):
        p = self.p
        b = p.evaluate("n => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#9a8'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#000'; g.font = '200px monospace'; g.fillText(n, 50, 350); return c.toDataURL('image/png').split(',')[1]; }", str(n))
        p.evaluate("n => { const f = () => ({nombre: n, confiance: 95, texte: String(n)}); f.reduire = x => x; window.lireAfficheur7 = f; }", n)
        with p.expect_file_chooser() as fc: p.click('.pe-prendre')
        fc.value.set_files({'name': 'b.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(b)})
    def charger(self):
        """de « Commencer » jusqu'à l'écran de distribution, au poids prévu"""
        p = self.p; p.click('#mg-go'); p.wait_for_selector('.mg-mode .mg-liste')
        for i, l in enumerate(self.ch()['t']['lignes']):
            self.photo(int(5 * round(l['cible'] / 5)))
            assert self.attendre(lambda: ((self.ch() or {}).get('seq') or 0) >= i + 1), f'photo {i + 1} pas gardée'
        p.wait_for_selector('#mg-melok:not([disabled]), [data-auge]')
        if p.locator('#mg-melok').count(): p.click('#mg-melok')
        p.wait_for_selector('[data-auge]')
    def forme(self, quoi):
        """390 px : rien de côté, boutons et champs visibles d'au moins 44 px (sauf 3 petits d'avant la 0.7.3 : marque, « Changer l'ordre », titre « Plan »)"""
        p = self.p; p.wait_for_timeout(150)
        large = p.evaluate('document.documentElement.scrollWidth')
        petits = p.evaluate("""() => [...document.querySelectorAll('button, input:not([type=file]):not([type=hidden]), select, summary, a.mg-btn, [role=button]')].filter(e => {
            const r = e.getBoundingClientRect(), s = getComputedStyle(e); return !e.matches('#bMarque, #mg-ordre, .mg-plan summary, .err button') && r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && r.right > 0 && r.left < 390 && (r.height < 43.5 || r.width < 43.5); })
            .map(e => { const r = e.getBoundingClientRect(); return (e.id || e.className || e.tagName) + ' « ' + (e.innerText || e.value || '').trim().slice(0, 30) + ' » ' + Math.round(r.width) + '×' + Math.round(r.height); })""")
        hors = p.evaluate("() => [...document.querySelectorAll('.mg *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 391 && !e.closest('.mg-onglets'); }).slice(0, 4).map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().right))")
        note(large <= 390 and not hors, f'{quoi} : pas de défilement de côté ({large} px {hors if hors else ""})')
        note(not petits, f'{quoi} : boutons de 44 px au moins {petits if petits else ""}')
    def image(self, nom): self.p.wait_for_timeout(150); self.p.screenshot(path=str(CAPT / (nom + '.png')))


def kg(t): return float(re.search(r'([\d  ]+(?:,\d)?) kg', t)[1].replace(' ', '').replace(' ', '').replace(',', '.'))


def parcours(M):
    s = M.serveur(); P = s.preparer(box2=6, box3=8); T = P['tournees']
    note([t['id'] for t in T if t['id'].startswith('VL')] == ['VL1', 'VL2'], f"le serveur donne VL1 et VL2 ({[t['id'] for t in T]})")
    al = T[0].get('autreLot') or {}
    note(al.get('kg') == 600 and len(al.get('parBox') or []) == 2 and al.get('paille', 0) > 0 and al.get('zeo', 0) > 0, f"la part prépa de la VL 1 : {al}")
    l = Tel(M.nav, M.base, s); p = l.p; p.wait_for_selector('.mg-puces')
    t = l.txt('.mg-puces'); note('VL 1' in t and 'VL 2' in t, f'liste du jour : VL 1 et VL 2 ({t})'); l.forme('liste du jour'); l.image('T2b_01_liste')
    l.charger()
    t = l.txt('#mg-garder'); note(t.startswith("N'oublie pas de garder 600 kg pour les box 2 et 3, ajouter la paille et le ZeoBooster"), f'rappel : {t!r}')
    taille = p.evaluate("parseFloat(getComputedStyle(document.querySelector('#mg-garder')).fontSize)"); note(taille >= 22, f'rappel en grand ({taille} px)'); l.forme('rappel'); l.image('T2b_02_rappel')

    def meme(etape, sel, attendu=None):
        avant = l.txt(sel) if attendu is None else attendu
        l.rouvrir(); q = l.p
        try:
            q.wait_for_selector(sel, timeout=6000); note(etape and (attendu is not None or l.txt(sel) == avant), f'fermer puis rouvrir à l\'étape « {etape} » : la même étape')
        except Exception:
            l.image('T2b_rouvert_' + re.sub(r'\W+', '_', etape))
            note(False, f'fermer puis rouvrir à l\'étape « {etape} » : étape perdue, écran : {lisse(q.inner_text("body"))[:300]!r}')
        return l.p
    p = meme('rappel avant la distribution', '#mg-garder')
    p.click('[data-auge=vide]'); p.wait_for_selector('#mg-servi'); l.forme('distribution aux vaches'); l.image('T2b_03_vaches')
    p = meme('distribution aux vaches', '#mg-servi', '')
    p.click('#mg-servi'); p.wait_for_selector('[data-prepa=ajout]')
    t = l.txt('[data-prepa=ajout] .mg-gros'); note(re.search(r'^Il reste environ 600 kg dans la mélangeuse\. Ajoute [\d ,]+ kg de paille et [\d ,]+ kg de ZeoBooster\.?$', t), f'ajout : {t!r}'); l.forme('paille et ZeoBooster'); l.image('T2b_04_ajouter')
    note(not l.de('prepa.donnee'), 'rien noté tant que « C\'est ajouté » n\'est pas touché')
    p = meme('paille et ZeoBooster', '[data-prepa=ajout] .mg-gros')
    p.click('#mg-ajoute'); p.wait_for_selector('[data-prepa=minuteur]'); m = l.txt('#mg-prepachrono'); note(m in ('03:00', '02:59'), f'minuteur de 3 min ({m})')
    taille = p.evaluate("parseFloat(getComputedStyle(document.querySelector('#mg-prepachrono')).fontSize)"); note(taille >= 48, f'minuteur en grand ({taille} px)'); l.forme('minuteur'); l.image('T2b_05_minuteur')
    note(l.attendre(lambda: len(s.feuille('Ajouts_hors_melangeuse')) == 4), 'paille et ZeoBooster notés au serveur : 2 aliments × 2 boxes')
    l.avancer(100); p = meme('minuteur', '#mg-prepachrono', '')
    m = l.txt('#mg-prepachrono'); mn, sec = map(int, m.split(':')); reste = mn * 60 + sec; note(60 <= reste <= 80, f'rouvert 100 s plus tard : le minuteur a continué ({m})')
    p.once('dialog', lambda d: d.dismiss()); p.click('#mg-passer'); p.wait_for_timeout(300); note(p.locator('[data-prepa=minuteur]').count() == 1, '« Passer » puis Annuler : le minuteur reste')
    l.avancer(85); p.wait_for_selector('[data-prepa=box]', timeout=6000); note(True, 'minuteur à zéro : on passe au box 2 tout seul')
    b2 = l.txt('.mg-boite'); note(b2.startswith('Box 2 :'), f'1er box : {b2!r}'); l.forme('box 2'); l.image('T2b_06_box2')
    p = meme('box 2', '.mg-boite')
    p.click('#mg-boxfait'); b3 = l.txt('.mg-boite'); note(b3.startswith('Box 3 :'), f'2e box : {b3!r}'); l.forme('box 3')
    note(p.locator('#mg-fin').count() == 0, 'pas de « Terminé » avant le box 3')
    parbox = {x['box']: x['kg'] for x in al['parBox']}; note((kg(b2.split(':')[1]), kg(b3.split(':')[1])) == (parbox[2], parbox[3]), f'kilos des boxes = ceux du serveur {parbox}')
    p = meme('box 3', '.mg-boite')
    p.click('#mg-boxfait'); p.wait_for_selector('#mg-fin'); l.forme('terminé'); l.image('T2b_07_termine')
    p = meme('Terminé', '#mg-fin', '')
    note(not l.de('melangeuse.fin'), 'pas de « fin » envoyée avant « Terminé »')
    l.avancer(70); p.click('#mg-fin'); p.wait_for_timeout(400)
    if p.locator('#mg-finoui').count(): note(False, '« Terminé » plus de 60 s après le début : la question revient quand même')
    p.wait_for_selector('#mg-suiv'); l.forme('chargement fait'); l.image('T2b_08_fait')
    note(l.attendre(lambda: any(x['type'] == 'fin' for x in s.feuille('Chargements'))), 'la fin est au serveur')
    F = s.feuille('Chargements'); fin = [x for x in F if x['type'] == 'fin']
    note(len(fin) == 1 and fin[0]['autre_lot_kg'] == 600, f"une seule fin, 600 kg gardés ({[x.get('autre_lot_kg') for x in fin]})")
    e = str(fin[0].get('etapes')); note(all(x in e for x in ('Vaches servies', 'Ajouté', 'Box 2', 'Box 3')), f'étapes gardées : {e}')
    note(str(fin[0]['fin_distribution']) != '', 'fin de distribution aux vaches notée')
    A = s.feuille('Ajouts_hors_melangeuse'); note(len(A) == 4 and len({x['id'] for x in A}) == 1, f'paille et ZeoBooster : une seule fois ({len(A)} lignes)')
    p.click('#mg-suiv'); p.wait_for_selector('#mg-go'); t = l.txt('.mg-tete'); note('mélangeuse 2 sur 2' in t, f'« Tournée suivante » : la VL 2 ({t})')
    t = l.txt('.mg-puces'); note(re.search(r'VL 1[^V]*faite à \d+ h \d\d', t), f'VL 1 : « faite à … » ({t})'); l.image('T2b_09_vl2')
    l.rouvrir(); p = l.p; p.wait_for_selector('#mg-go'); note('mélangeuse 2 sur 2' in l.txt('.mg-tete'), 'rouvert entre les deux : c\'est la VL 2 qui est proposée')
    l.charger(); note(p.locator('#mg-garder').count() == 0 and p.locator('#mg-autre').count() == 0, 'VL 2 : pas de prépa')
    p.click('[data-auge=vide]'); note(p.locator('#mg-servi').count() == 0 and p.locator('#mg-fin').count() == 1, 'VL 2 : distribution puis « Terminé »'); l.forme('VL 2 distribution')
    p = meme('VL 2, distribution', '#mg-fin', '')
    l.avancer(70); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv')
    note(l.attendre(lambda: len([x for x in s.feuille('Chargements') if x['type'] == 'fin']) == 2), 'deux fins au serveur')
    C = s.feuille('Commandes_melangeuse'); note(sorted(x['type'] for x in C) == ['commande', 'commande', 'faite', 'faite'], f"les deux commandes sont faites ({[x['type'] for x in C]})")
    A = s.feuille('Ajouts_hors_melangeuse'); note(len(A) == 4, 'toujours une seule distribution de paille à la fin')
    note(not l.err, f'aucune erreur dans la page {l.err[:3]}')
    l.ctx.close()


def vite(M):
    """« Terminé » dans la minute : la question ; et « Passer » le minuteur"""
    s = M.serveur(); s.preparer()
    l = Tel(M.nav, M.base, s); l.p.wait_for_selector('#mg-go'); l.charger(); p = l.p
    p.click('[data-auge=vide]'); p.click('#mg-servi'); p.click('#mg-ajoute'); p.once('dialog', lambda d: d.accept()); p.click('#mg-passer')
    p.click('#mg-boxfait'); p.click('#mg-boxfait'); p.click('#mg-fin')
    t = lisse(p.inner_text('.mg')); note("Tu viens de commencer à distribuer. C'est vraiment fini ?" in t and not l.de('melangeuse.fin'), '« Terminé » dans la minute : question, rien envoyé'); l.forme('question'); l.image('T2b_10_question')
    note('Oui, c\'est fini' in t and 'Non, je continue' in t, 'les deux réponses')
    p.click('#mg-finnon'); note(p.locator('#mg-fin').count() == 1 and not l.de('melangeuse.fin'), '« Non, je continue » : on reste')
    p.click('#mg-fin'); l.rouvrir(); p = l.p; p.wait_for_selector('#mg-fin'); note(not l.de('melangeuse.fin'), 'fermé sur la question : rien envoyé, « Terminé » est toujours là')
    p.click('#mg-fin'); p.wait_for_timeout(400)
    note(p.locator('#mg-finoui').count() == 1 and not l.de('melangeuse.fin'), 'rouvert et encore dans la minute : la question revient')
    p.click('#mg-finoui'); p.wait_for_selector('#mg-suiv'); note(l.attendre(lambda: len([x for x in s.feuille('Chargements') if x['type'] == 'fin']) == 1), '« Oui » : une seule fin au serveur')
    e = str([x for x in s.feuille('Chargements') if x['type'] == 'fin'][0]['etapes']); note('passé avant la fin' in e, 'le mélange passé est noté')
    note(not l.err, f'aucune erreur {l.err[:3]}'); l.ctx.close()
    # minuteur court, en vraie durée : à zéro le téléphone vibre et l'écran passe au box 2 tout seul
    s = M.serveur(); s.appel(KEVIN, 'socle.reglage_ecrire', cle_reglage='melangeuse.prepa_melange_min', valeur='0.15'); s.preparer()
    l = Tel(M.nav, M.base, s); p = l.p; p.wait_for_selector('#mg-go'); l.charger()
    p.click('[data-auge=vide]'); p.click('#mg-servi'); p.click('#mg-ajoute'); p.wait_for_selector('[data-prepa=minuteur]')
    p.wait_for_selector('[data-prepa=box]', timeout=20000); p.wait_for_timeout(600)
    v = p.evaluate('window.__vib'); note(len(v) >= 1, f'minuteur à zéro : le téléphone vibre ({v})'); l.ctx.close()
    # VL 2 seule : même question sans prépa
    s = M.serveur(); s.preparer(); l = Tel(M.nav, M.base, s); p = l.p; p.wait_for_selector('.mg-puces'); p.click('.mg-puces [data-t=VL2]'); l.charger()
    p.click('[data-auge=vide]'); p.click('#mg-fin'); note(p.locator('#mg-finoui').count() == 1, 'mélangeuse sans prépa : même question dans la minute'); l.ctx.close()


def zero(M):
    """kilos gardés à 0 ; un box à 0"""
    s = M.serveur(); s.preparer(); l = Tel(M.nav, M.base, s); l.p.wait_for_selector('#mg-go'); l.charger(); p = l.p
    q = []; p.once('dialog', lambda d: (q.append(d.message), d.accept()))
    p.fill('#mg-autre', '0'); p.evaluate('document.activeElement.blur()'); p.wait_for_timeout(400)
    note(q == ['Tu ne gardes rien pour les box 2 et 3 ?'], f'0 tapé : la question est posée ({q})')
    t = l.txt('#mg-garder'); note('N\'oublie pas' not in t, f'0 kg gardé : plus de rappel ({t!r})')
    p.click('[data-auge=vide]'); note(p.locator('#mg-servi').count() == 0 and p.locator('#mg-fin').count() == 1, '0 kg : distribution puis « Terminé » directement'); l.forme('0 kg'); l.image('T2b_11_zero_kg')
    l.avancer(70); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv')
    note(l.attendre(lambda: any(x['type'] == 'fin' for x in s.feuille('Chargements'))), 'fin au serveur')
    note(not l.de('prepa.donnee') and not s.feuille('Ajouts_hors_melangeuse'), '0 kg : aucune paille notée')
    note([x for x in s.feuille('Chargements') if x['type'] == 'fin'][0]['autre_lot_kg'] in (0, ''), '0 kg gardé au serveur'); l.ctx.close()
    # kilos gardés changés
    s = M.serveur(); P = s.preparer(); al = P['tournees'][0]['autreLot']; l = Tel(M.nav, M.base, s); l.p.wait_for_selector('#mg-go'); l.charger(); p = l.p
    p.fill('#mg-autre', '300'); t = l.txt('#mg-garder'); note('300 kg' in t, f'kilos gardés changés : {t!r}')
    p.click('[data-auge=vide]'); p.click('#mg-servi'); t = l.txt('[data-prepa=ajout] .mg-gros'); note('environ 300 kg' in t, f'ajout : {t!r}')
    p.click('#mg-ajoute'); p.once('dialog', lambda d: d.accept()); p.click('#mg-passer'); a = kg(l.txt('.mg-boite').split(':')[1]); p.click('#mg-boxfait'); b = kg(l.txt('.mg-boite').split(':')[1])
    tot = sum(x['kg'] for x in al['parBox']); note(abs(a + b - tot / 2) <= 1, f'boxes à la même échelle : {a} + {b} = la moitié de {tot}'); l.ctx.close()
    for box2, box3, reste in ((0, 8, 3), (6, 0, 2)):
        s = M.serveur(); P = s.preparer(box2=box2, box3=box3); al = P['tournees'][0].get('autreLot') or {}
        l = Tel(M.nav, M.base, s); l.p.wait_for_selector('#mg-go'); l.charger(); p = l.p
        p.click('[data-auge=vide]'); p.click('#mg-servi'); p.click('#mg-ajoute'); p.once('dialog', lambda d: d.accept()); p.click('#mg-passer')
        t = l.txt('.mg-boite'); note(t.startswith(f'Box {reste} :'), f'box 2 = {box2}, box 3 = {box3} : seul le box {reste} ({t!r}, parBox {al.get("parBox")})')
        l.image(f'T2b_12_box_a_zero_{reste}'); p.click('#mg-boxfait'); note(p.locator('.mg-boite').count() == 0 and p.locator('#mg-fin').count() == 1, 'puis « Terminé »')
        note(l.attendre(lambda: s.feuille('Ajouts_hors_melangeuse')) and {x['box'] for x in s.feuille('Ajouts_hors_melangeuse')} == {f'box{reste}'}, f'paille notée au box {reste} seulement'); note(not l.err, f'aucune erreur {l.err[:3]}'); l.ctx.close()


def sur_telephone(M):
    """la mélangeuse fabriquée par le téléphone (« Mélangeuse de 10 t », ou « Avant » avec un nombre changé) : le chauffeur doit être guidé pareil"""
    for nom in ('10 t', 'Avant, vaches changées'):
        s = M.serveur(); s.ferme(); l = Tel(M.nav, M.base, s); p = l.p; p.on('dialog', lambda d: d.accept()); p.wait_for_selector('#mg-go')
        if nom == '10 t': p.click('#mg-10t')
        else:
            p.click('[data-o=avant]'); p.wait_for_selector('#av-go'); p.wait_for_timeout(500); p.fill('#av-vaches', '151'); p.press('#av-vaches', 'Tab'); p.wait_for_timeout(300); p.click('#av-go')
        p.wait_for_selector('.mg-mode .mg-liste')
        for i, x in enumerate(l.ch()['t']['lignes']):
            l.photo(int(5 * round(x['cible'] / 5))); assert l.attendre(lambda: ((l.ch() or {}).get('seq') or 0) >= i + 1)
        p.wait_for_selector('#mg-melok, [data-auge]')
        if p.locator('#mg-melok').count(): p.click('#mg-melok')
        p.wait_for_selector('[data-auge]'); t = lisse(p.inner_text('.mg-cours'))
        note("N'oublie pas de garder" in t, f'{nom} : le rappel en grand ({t[:90]!r})')
        p.click('[data-auge=vide]'); l.image('T2b_16_telephone_' + nom.split(',')[0].replace(' ', ''))
        note(p.locator('#mg-servi').count() == 1, f'{nom} : « Vaches servies », puis paille, minuteur, box 2 et 3')
        l.ctx.close()


def menu(M):
    s = M.serveur(); s.preparer()
    for cle, qui in ((LEA, 'Léa'), (KEVIN, 'Kevin')):
        l = Tel(M.nav, M.base, s, cle); p = l.p; p.wait_for_timeout(1200)
        vus = []
        # le tiroir « Menu » puis chaque groupe : tout ce qu'on peut toucher, visible ou non
        p.get_by_role('button', name=re.compile('^Menu')).last.click(); p.wait_for_timeout(500); l.image(f'T2b_13_menu_{qui}')
        vus.append(p.evaluate("[...document.querySelectorAll('button, a')].filter(e => e.getClientRects().length).map(e => e.innerText).join(' | ')"))
        p.reload(); p.wait_for_selector('.mg-onglets')
        for h in ('m/melangeuse', 'm/preparer', 'accueil'):
            p.evaluate(f"location.hash = '{h}'"); p.wait_for_timeout(900)
            vus.append(p.evaluate("[...document.querySelectorAll('button, a')].filter(e => e.getClientRects().length).map(e => e.innerText).join(' | ')"))
        t = lisse(' | '.join(vus))
        note(not re.search(r'Prépa box ?3', t, re.I) and not re.search(r'(^|\| )Prépa vêlage( \||$)', t), f'{qui} : aucune entrée « Prépa box 3 » ni « Prépa vêlage » au menu')
        p.evaluate("location.hash = 'm/melangeuse'"); p.wait_for_selector('.mg-onglets'); p.click('[data-o=avant]'); t0 = time.time(); p.wait_for_selector('#av-go', timeout=20000); d = round(time.time() - t0, 1); pv = p.locator('#mg-pasverif').count()
        print(f'      « Avant » affiché en {d} s, « pas vérifiés » : {pv}', flush=True)
        t = lisse(p.inner_text('.mg')); note(re.search(r'[Bb]ox 2', t) and re.search(r'[Bb]ox (2 et )?3', t), f'{qui} : « Avant la mélangeuse » montre les box 2 et 3 ({t[:400] if not re.search(r"[Bb]ox 2", t) else "vus"})'); l.forme(f'Avant la mélangeuse ({qui})'); l.image(f'T2b_14_avant_{qui}')
        if qui == 'Kevin':
            p.evaluate("location.hash = 'm/preparer'"); p.wait_for_timeout(2000); l.forme('Préparer (Kevin)'); l.image('T2b_15_preparer')
        note(not l.err, f'{qui} : aucune erreur {l.err[:3]}'); l.ctx.close()


def main():
    srv = serveur(); procs = []
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        class M:
            pass
        M.nav, M.base = nav, f'http://127.0.0.1:{srv.server_address[1]}/'
        def neuf():
            s = Serveur(); procs.append(s.proc); return s
        M.serveur = staticmethod(neuf)
        for f in (parcours, vite, zero, sur_telephone, menu):
            if os.environ.get('SEULEMENT') and f.__name__ not in os.environ['SEULEMENT'].split(','): continue
            print(f'--- {f.__name__}', flush=True)
            try: f(M)
            except Exception: traceback.print_exc(); note(False, f'{f.__name__} : arrêté par une exception')
        nav.close()
    for x in procs: x.kill()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)')
    for m in ko: print('  -', m)
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
