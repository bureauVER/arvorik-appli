"""0.7.3, téléphone assemblé (testeur T2a) : la ration qui arrive seule, sans réseau, réouverture, serveur d'avant, mise à jour.
   390 × 844, VRAIS .gs sur les faux services Google (tests/lot073_serveur.js), vraie appli servie en local. Chiffres et personnes INVENTÉS.
   CHROME=… flock /tmp/nav-a.lock python3 tests/lot073_ration_playwright.py [dossier des captures]    SEULEMENT=p1,p2 pour une partie
   p1 : Kevin envoie 2 mélangeuses, le chauffeur les voit sans toucher en moins de 20 s, même code ; p1b : l'écran de Kevin après l'envoi
   p2 : changement pendant un chargement ; p5 : tout le parcours sans réseau ; p6 : 2 h après, serveur muet, sans réseau
   p8 : téléphone neuf, serveur d'avant ; p11 : chargement commencé en 0.7.2 fini dans la version neuve.
   0.7.4 : la liste du jour du chauffeur, ce sont les gros boutons ; choisir une mélangeuse et commencer = toucher son bouton (le téléphone resté en 0.7.2 garde « Commencer »)."""
import base64, io, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, time, traceback, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mel_ecrans as mel

ICI = pathlib.Path(__file__).resolve().parent
RACINE = ICI.parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/lot073_ration'); CAPT.mkdir(parents=True, exist_ok=True)
AVANT = 'd20bf41'
KEVIN, LEA = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01'
ok, ko = [], []


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True); return c
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t or '').strip()


class Serveur:
    def __init__(self, *a, **env):
        self.proc = subprocess.Popen(['node', str(ICI / 'lot073_serveur.js'), *a], stdout=subprocess.PIPE, text=True, env={**os.environ, **env})
        x = json.loads(self.proc.stdout.readline()); self.url, self.decalage, self.plus, self.n = f"http://127.0.0.1:{x['port']}", x['decalage'], 0, 0
    def lire(self, chemin, **p): return json.loads(urllib.request.urlopen(self.url + chemin + '?' + urllib.parse.urlencode(p), timeout=30).read())
    def feuille(self, nom): return self.lire('/feuille', nom=nom)['lignes']
    def appel(self, cle, action, ecrit=False, **d):
        self.n += 1
        if ecrit: d = {'_ecriture': True, '_id': f't{self.n}-{time.time()}', **d}
        return json.loads(urllib.request.urlopen(urllib.request.Request(self.url + '/exec', data=json.dumps({'_cle': cle, 'action': action, **d}).encode()), timeout=300).read())
    def code(self): return self.appel(LEA, 'melangeuse.plan').get('code', '')
    def commander(self, total, n=1, prepa=0):
        """Kevin change la ration par le serveur : la VL n à « total » kg"""
        kg = round(total / 2)
        r = self.appel(KEVIN, 'melangeuse.commander', True, id=f'cmd{self.n}x', numero=n, date=self.jour(), lignes=[{'code': 'A901', 'cle': 'A901', 'aliment': 'Foin inventé', 'kg': kg}, {'code': 'A902', 'cle': 'A902', 'aliment': 'Orge inventée', 'kg': total - kg}],
                       total=total, prepaKg=prepa, depart={'type': 'poids', 'cle': 'A901', 'kg': kg}, equilibre={'etat': 'vert'})
        assert r.get('ok'), r
    def jour(self): return '2027-03-10'


class Tel:
    def __init__(self, nav, s, cle, sw=False, plus=0):
        self.s, self.cle, self.err, self.appels, self.coupe, self.i = s, cle, [], [], False, 0
        self.vl = None      # la mélangeuse à toucher (None : la première à faire)
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='allow' if sw else 'block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(15000)
        # l'heure du serveur, plus un décalage gardé d'une page à l'autre (localStorage « t_plus »)
        c.add_init_script(f"""(() => {{ const V = Date, d = {s.decalage}; const plus = () => {{ try {{ return Number(localStorage.getItem('t_plus') || 0); }} catch (e) {{ return 0; }} }};
          window.Date = class extends V {{ constructor(...a) {{ if (a.length) super(...a); else super(V.now() + d + plus()); }} static now() {{ return V.now() + d + plus(); }} }};
          try {{ if (localStorage.getItem('t_coupe') === '1') Object.defineProperty(Navigator.prototype, 'onLine', {{configurable: true, get: () => false}}); }} catch (e) {{}}
          window.__vu = []; const noter = () => {{ const z = document.querySelector('.mg-corps'); if (!z) return; const t = z.innerText; if (t && window.__vu[window.__vu.length - 1]?.t !== t) window.__vu.push({{t, a: performance.now()}}); }};
          new MutationObserver(noter).observe(document, {{subtree: true, childList: true, characterData: true}}); }})()""")
        c.route('https://**', lambda r: r.abort())
        self.page()
    def page(self, hash_='m/melangeuse', cle=True):
        self.p = p = self.ctx.new_page(); self.i += 1
        p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else self.err.append(str(e)))
        p.on('dialog', lambda d: d.accept())
        p.on('request', lambda r: self.appels.append((time.time(), json.loads(r.post_data))) if r.url.endswith('/exec') and r.post_data else None)
        p.goto(f"{self.s.url}/index.html?{'cle=' + self.cle if cle else 'x=' + str(self.i)}#{hash_}"); p.wait_for_selector('.view:not(.hide)')
    def fermer(self): self.p.close()
    def avancer(self, secondes):
        """le temps passe sur ce téléphone"""
        self.p.evaluate("ms => localStorage.setItem('t_plus', String(Number(localStorage.getItem('t_plus') || 0) + ms))", int(secondes * 1000))
    def txt(self, s='body'): return lisse(self.p.locator(s).first.inner_text()) if self.p.locator(s).count() else ''
    def ligne(self): return self.txt('#bRation')
    def code(self): m = re.search(r'code ([A-Z2-9]{4})', self.ligne()); return m.group(1) if m else ''
    def attendre(self, f, s=20):
        fin = time.time() + s
        while time.time() < fin:
            try:
                if f(): return True
            except Exception: pass
            self.p.wait_for_timeout(250)
        return False
    def image(self, nom, entier=False): self.p.wait_for_timeout(250); self.p.screenshot(path=str(CAPT / (nom + '.png')), full_page=entier)
    def forme(self, quoi):
        r = self.p.evaluate("""() => ({l: document.documentElement.scrollWidth, p: [...document.querySelectorAll('button, select, input')].filter(b => b.offsetParent && !b.closest('[hidden]') && b.getBoundingClientRect().height < 43.5 && b.getBoundingClientRect().height > 0 && b.type !== 'file' && b.type !== 'checkbox')
          .map(b => (b.textContent || b.id).trim().slice(0, 25) + ' ' + Math.round(b.getBoundingClientRect().height))})""")
        note(r['l'] <= 390, f"{quoi} : pas de défilement de côté ({r['l']} px)")
        if r['p']: print('      boutons < 44 px :', r['p'][:8])
    def kilos(self): return [lisse(x) for x in self.p.locator('.mg-liste .mg-al').all_inner_texts()]
    def photo(self, n):
        """la balance montre n : le lecteur du téléphone est bouchonné"""
        self.p.evaluate("n => { const f = () => ({nombre: n, confiance: 95, texte: String(n)}); f.reduire = x => x; window.lireAfficheur7 = f; }", n)
        b = self.p.evaluate("n => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#9a8'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#000'; g.font = '200px monospace'; g.fillText(n, 60, 350); return c.toDataURL('image/png').split(',')[1]; }", str(n))
        with self.p.expect_file_chooser() as fc: self.p.click('.pe-prendre')
        fc.value.set_files({'name': 'b.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(b)})
    def ch(self): return self.p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03') || 'null')")
    def commencer(self):
        self.p.wait_for_selector('.mg-b4, #mg-go')
        if self.p.locator('#mg-go').count(): self.p.click('#mg-go')          # le téléphone resté en 0.7.2
        else: mel.charger(self.p, self.vl)
        self.vl = None
        self.p.wait_for_selector('.mg-mode .mg-liste')
    def peser(self, jusqua=None):
        """photographie les aliments restants (le poids prévu)"""
        c = self.ch(); cibles = [int(5 * round(x['cible'] * (c.get('facteur') or 1) / 5)) for x in c['t']['lignes']]
        fait = c.get('seq') or 0
        for i in range(fait, len(cibles) if jusqua is None else jusqua):
            self.photo(cibles[i])
            if not self.attendre(lambda: (self.ch().get('seq') or 0) >= i + 1, 10): raise AssertionError(f'photo {i + 1} pas gardée : {self.txt("#mg-action")[:300]}')


def choisir_vl(t, n):
    t.p.wait_for_selector(f'.mg-b4[data-b4="VL{n}"]'); t.vl = f'VL{n}'


def kevin_prepare(k, total):
    k.p.evaluate("location.hash = 'm/preparer'"); k.p.wait_for_selector('.pp-entree [data-f="calculer"]'); k.p.click('.pp-entree [data-f="calculer"]')
    k.p.wait_for_selector('.pp [data-k="plafond"]'); k.p.wait_for_timeout(500)
    k.p.click('.pp [data-f="nb"][data-v="2"]'); k.p.fill('.pp [data-k="total"]', str(total)); k.p.wait_for_timeout(400)


def p1(M):
    s = M.serveur(); l = M.tel(s, LEA); k = M.tel(s, KEVIN)
    l.p.wait_for_selector('.mg-b4'); l.attendre(lambda: l.code(), 15)
    avant, code0 = l.txt('.mg-corps'), l.code(); l.image('p1_1_chauffeur_avant', True); l.forme('chauffeur, liste du jour')
    note(code0 and code0 == s.code(), f'chauffeur : la ligne du haut « {l.ligne()} » porte le code du serveur')
    kevin_prepare(k, 9000); k.image('p1_2_kevin_prepare', True); k.forme('Préparer, 2 mélangeuses')
    l.p.wait_for_timeout(500); n_av = len([1 for t, d in l.appels if d.get('action') == 'melangeuse.plan'])
    l.p.evaluate("() => { window.__msg = []; new MutationObserver(() => window.__msg.push([Math.round(performance.now()), document.querySelector('#bMsg').innerText])).observe(document.querySelector('#bMsg'), {childList: true, subtree: true}); document.addEventListener('arvorik:ration', e => window.__msg.push([Math.round(performance.now()), 'code ' + e.detail.code])); }")
    t0 = time.time(); k.p.click('.pp [data-f="envoyer"]')
    vu = l.attendre(lambda: '4 500' in l.txt('.mg-corps') and l.code() != code0, 25); dt = time.time() - t0
    note(vu and dt < 20, f'chauffeur : les 2 mélangeuses de Kevin arrivent sans rien toucher en {dt:.1f} s (moins de 20)')
    x = l.txt('.mg-corps'); note('VL 1' in x and 'VL 2' in x and x.count('4 500') >= 2, f'chauffeur : liste du jour « {x} »')
    note(l.code() == s.code(), f'code du chauffeur {l.code()} = code du serveur {s.code()}')
    msgs = l.p.evaluate('window.__msg'); note(any('La ration vient de changer' in m for a, m in msgs), f'il est prévenu (« La ration vient de changer. ») {msgs}')
    l.image('p1_3_chauffeur_apres', True); l.forme('chauffeur après l\'envoi')
    kok = k.attendre(lambda: k.code() == l.code(), 20); note(kok, f'même code en haut : Kevin {k.code()!r} / chauffeur {l.code()!r}')
    # un 2e changement, cette fois chauffeur sur l'accueil (pouls 45 s) puis retour
    l.p.evaluate("location.hash = 'm/kpi'"); l.p.wait_for_timeout(1500); s.commander(3000, 2); t0 = time.time()
    v = l.attendre(lambda: l.code() == s.code(), 60); note(v, f'chauffeur sur un autre écran : la ligne suit en {time.time() - t0:.0f} s (« {l.ligne()} »)')
    l.p.evaluate("location.hash = 'm/melangeuse'"); note(l.attendre(lambda: '3 000' in l.txt('.mg-corps'), 15), f"retour sur la Mélangeuse : VL 2 à 3 000 ({l.txt('.mg-corps')})")
    note(not k.err + l.err, f'aucune erreur de page {(k.err + l.err)[:3]}')


def p1b(M):
    """l'écran de Kevin dans les secondes qui suivent SON envoi, et une saisie en cours quand la ration change ailleurs"""
    s = M.serveur(); k = M.tel(s, KEVIN); kevin_prepare(k, 9000); k.p.click('.pp [data-f="envoyer"]'); k.p.wait_for_selector('.pp [data-etat]'); k.p.wait_for_timeout(1500)
    etat = lambda: {'etat': k.p.locator('.pp [data-etat]').count(), 'partager': k.p.locator('#pp-partage button').count(), 'total': k.p.input_value('.pp [data-k="total"]') if k.p.locator('.pp [data-k="total"]').count() else None, 'posees': k.p.locator('.pp-posee').count(), 'envoyer': k.p.locator('.pp [data-f="envoyer"]').count()}
    a = etat(); k.image('p1b_1_juste_apres_envoi', True); k.p.wait_for_timeout(28000); b = etat(); k.image('p1b_2_30s_apres', True)
    print('      avant :', a, '\n      30 s après :', b, '\n      bandeau :', k.txt('#bMsg'))
    note(b['partager'] >= 1 and a['partager'] >= 1, f'Kevin : 30 s après l\'envoi, « Partager » est toujours là ({a["partager"]} → {b["partager"]})')
    note(b['posees'] == 2, f'Kevin : les 2 mélangeuses « déjà envoyées » affichées ({b["posees"]})')
    note('La ration vient de changer' not in k.txt('#bMsg'), f'Kevin n\'est pas prévenu de son propre envoi (« {k.txt("#bMsg")} »)')
    # saisie commencée (champ quitté), puis un changement ailleurs
    k.p.fill('.pp [data-k="total"]', '7000'); k.p.evaluate('document.activeElement.blur()'); k.p.wait_for_timeout(500)
    s.commander(3333, 2); k.p.wait_for_timeout(16000)
    v = k.p.input_value('.pp [data-k="total"]') if k.p.locator('.pp [data-k="total"]').count() else None
    note(v == '7000', f'Kevin avait tapé 7 000 kg ; après un changement venu d\'ailleurs le champ vaut {v}'); k.image('p1b_3_saisie_apres_changement', True)
    note(not k.err, f'aucune erreur de page {k.err[:3]}')


def p2(M):
    s = M.serveur(); k = M.tel(s, KEVIN); kevin_prepare(k, 9000); k.p.click('.pp [data-f="envoyer"]'); k.p.wait_for_selector('.pp [data-etat]'); k.p.wait_for_timeout(1000)
    l = M.tel(s, LEA); l.p.wait_for_selector('.mg-b4'); choisir_vl(l, 1); l.commencer(); l.peser(2)
    avant, c0, code0, cible0 = l.kilos(), l.ch(), l.code(), [x['cible'] for x in l.ch()['t']['lignes']]
    l.image('p2_1_chargement_avant', True)
    s.commander(3000, 2); t0 = time.time()          # Kevin change la SUIVANTE (VL 2)
    m = l.attendre(lambda: 'Ration changée par Kevin : elle vaut pour la prochaine mélangeuse' in l.txt(), 25)
    note(m, f'pendant le chargement : le message arrive en {time.time() - t0:.1f} s'); l.image('p2_2_message')
    note(l.kilos() == avant and [x['cible'] for x in l.ch()['t']['lignes']] == cible0, 'les kilos du chargement en cours ne bougent pas')
    note(l.code() == code0, f'le code du haut reste celui des kilos chargés ({code0} → {l.code()})')
    l.forme('chargement avec le message')
    # fermer, rouvrir : toujours les kilos du départ
    l.fermer(); l.page(cle=False); l.p.wait_for_selector('.mg-liste'); l.p.wait_for_timeout(2000)
    note(l.kilos() == avant, 'appli fermée puis rouverte : mêmes kilos'); note('prochaine mélangeuse' in l.txt(), 'et le message est toujours là')
    # et la même mélangeuse changée pendant son chargement
    s.commander(3600, 1); l.p.wait_for_timeout(15000); note(l.kilos() == avant, 'VL 1 refaite par Kevin pendant son chargement : les kilos en cours ne bougent pas')
    l.peser(); l.p.wait_for_selector('#mg-melok'); l.p.click('#mg-melok'); l.p.click('[data-auge=vide]'); 
    if l.p.locator('#mg-servi').count(): l.p.click('#mg-servi'); l.p.click('#mg-ajoute'); l.p.click('#mg-passer'); 
    while l.p.locator('#mg-boxfait').count(): l.p.click('#mg-boxfait'); l.p.wait_for_timeout(200)
    l.avancer(90); l.p.click('#mg-fin')
    if l.p.locator('#mg-finoui').count(): l.p.click('#mg-finoui')
    t0 = time.time(); l.p.wait_for_timeout(2500); bloque = 'Chargement de la ration' in l.txt('.mg-corps'); l.image('p2_3_apres_termine')
    l.p.wait_for_selector('#mg-suiv', timeout=240000); dt = time.time() - t0
    note(not bloque or dt < 5, f'après « Terminé » : l\'écran de fin est là en {dt:.0f} s (bloqué sur « Chargement de la ration… » : {bloque})')
    a = time.time(); s.appel(LEA, 'melangeuse.plan'); a = time.time() - a; note(a < 4, f'le serveur calcule encore le plan en {a:.1f} s')
    l.p.click('#mg-suiv'); l.attendre(lambda: l.code() == s.code(), 120)
    x = l.txt('.mg-corps'); l.image('p2_4_suivante', True)
    note('3 600' in x and '3 000' in x, f'après « Terminé » : les mélangeuses changées sont là (VL 1 refaite = une de plus) — « {x} »')
    note(l.code() == s.code(), f'le code du haut est redevenu celui du serveur ({l.code()} / {s.code()})')
    note('prochaine mélangeuse' not in l.txt(), 'le message a disparu')
    print('      VL 1 refaite pendant le chargement, liste chauffeur :', x)
    note(not k.err + l.err, f'aucune erreur de page {(k.err + l.err)[:3]}')


def p5(M):
    s = M.serveur(); s.commander(3000, 1, 500); s.commander(2000, 2)
    l = M.tel(s, LEA, sw=True); l.p.wait_for_selector('.mg-b4'); l.p.wait_for_function('navigator.serviceWorker.controller !== null', timeout=20000); l.p.wait_for_timeout(3000)
    l.ctx.set_offline(True); l.p.wait_for_timeout(1500)
    note('pas de réseau · chiffres de' in l.ligne(), f'ligne du haut sans réseau : « {l.ligne()} »'); l.image('p5_1_sans_reseau', True)
    choisir_vl(l, 1); l.commencer()
    n = len(l.ch()['t']['lignes']); l.peser(); l.p.wait_for_selector('#mg-melok'); l.p.click('#mg-melok')
    def reouvrir(etape):
        a = l.txt('#mg-action')[:80]; l.fermer()
        try: l.page(cle=False); l.p.wait_for_selector('#mg-action > *')
        except Exception as e: note(False, f'sans réseau, réouverture à l\'étape « {etape} » impossible : {str(e)[:120]}'); raise
        l.p.wait_for_timeout(500); b = l.txt('#mg-action')[:80]
        note(re.sub(r'\d\d:\d\d', '', a) == re.sub(r'\d\d:\d\d', '', b), f'sans réseau, fermée puis rouverte à « {etape} » : même écran ({b[:60]!r})')
    reouvrir('distribution à lancer'); l.p.click('[data-auge=vide]'); reouvrir('distribution')
    l.p.click('#mg-servi'); reouvrir('paille et ZeoBooster'); l.p.click('#mg-ajoute'); l.p.wait_for_selector('#mg-prepachrono'); l.avancer(200); l.p.wait_for_selector('#mg-boxfait', timeout=8000)
    reouvrir('box 2'); l.p.click('#mg-boxfait'); reouvrir('box 3'); l.p.click('#mg-boxfait'); l.avancer(90); l.p.click('#mg-fin')
    if l.p.locator('#mg-finoui').count(): l.p.click('#mg-finoui')
    l.p.wait_for_selector('#mg-suiv'); note('gardé sur le téléphone' in l.txt('.mg-cours, .mg-corps'), f"VL 1 finie sans réseau : « gardé sur le téléphone »"); l.image('p5_2_vl1_fini', True)
    l.p.click('#mg-suiv'); l.p.wait_for_timeout(800); x = l.txt('.mg-corps'); note(bool(re.search(r'VL 1[^V]*(faite|Faite|✔|✓)', x)), f'liste sans réseau : VL 1 faite — « {x} »'); l.image('p5_3_liste', True)
    l.commencer(); l.peser(); l.p.click('#mg-melok'); l.p.click('[data-auge=vide]')
    if l.p.locator('#mg-servi').count(): note(False, 'VL 2 porte aussi la prépa (inattendu)')
    l.avancer(90); l.p.click('#mg-fin')
    if l.p.locator('#mg-finoui').count(): l.p.click('#mg-finoui')
    l.p.wait_for_selector('#mg-suiv')
    note(not [r for r in s.feuille('Chargements')], 'rien n\'est arrivé au serveur tant qu\'il n\'y a pas de réseau')
    l.ctx.set_offline(False); v = l.attendre(lambda: len([r for r in s.feuille('Chargements') if r['type'] == 'fin']) == 2, 90); note(v, 'réseau revenu : les 2 fins arrivent')
    l.p.wait_for_timeout(4000)
    for _ in range(2): l.p.evaluate('ARVORIK.socle.viderFile()'); l.p.wait_for_timeout(800)
    l.fermer(); l.page(cle=False); l.p.wait_for_timeout(5000)
    F = s.feuille('Chargements'); types = {}
    for r in F: types[(r['id_chargement'], r['type'])] = types.get((r['id_chargement'], r['type']), 0) + 1
    al = [r for r in F if r['type'] == 'aliment']; cles = [(r['id_chargement'], r['ordre']) for r in al]
    note(len(al) == n + 2 and len(cles) == len(set(cles)), f'pesées : {len(al)} lignes (attendu {n + 2}), aucun doublon')
    note(len([r for r in F if r['type'] == 'fin']) == 2 and all(v == 1 for (i, t), v in types.items() if t == 'fin'), f'fins : une par mélangeuse')
    noms = s.lire('/feuilles')['noms']; don = []
    for nom in noms:
        if nom == 'Ajouts_hors_melangeuse':
            for r in s.feuille(nom):
                if str(r.get('id_chargement') or r.get('id', '')).startswith(('ppd-', 'ch')) or r.get('origine') or nom == 'Ajouts_hors_melangeuse': don.append((nom, r))
    cl = [(r.get('box'), r.get('aliment'), r.get('kg')) for nom, r in don]
    note(len(cl) == 4 and len(set(cl)) == 4, f'paille et ZeoBooster : {len(cl)} lignes, une par box et par aliment {cl}')
    cmd = [r['type'] for r in s.feuille('Commandes_melangeuse')]; note(cmd.count('faite') == 2, f'les 2 commandes sont « faite » {cmd}')
    note(l.attendre(lambda: l.code() == s.code(), 20), f'au retour : code {l.code()} = serveur {s.code()}, « {l.ligne()} »')
    rest = l.p.evaluate("async () => { const db = await new Promise(r => { const o = indexedDB.open('arvorik', 1); o.onsuccess = () => r(o.result); }); return await new Promise(r => { const q = db.transaction('file').objectStore('file').getAll(); q.onsuccess = () => r(q.result.map(x => x.action + (x.refus ? ' REFUS ' + x.refus.message : ''))); }); }")
    note(not rest, f'plus rien en attente sur le téléphone {rest}')
    note(not l.err, f'aucune erreur de page {l.err[:3]}')


def p6(M):
    s = M.serveur(); s.commander(9000, 1); l = M.tel(s, LEA); l.p.wait_for_selector('.mg-b4'); l.attendre(lambda: '9 000' in l.txt('.mg-corps'), 15)
    l.p.wait_for_timeout(2000); vieux = l.code(); l.fermer()
    # 2 h après, Kevin a changé
    s.commander(6000, 1); s.lire('/avance', min=120)
    l.ctx.add_init_script("if (!sessionStorage.getItem('t_ok')) { sessionStorage.setItem('t_ok', '1'); localStorage.setItem('t_plus', '7200000'); }")
    n0 = len(l.appels); l.page(cle=False); l.p.wait_for_selector('.mg-b4', timeout=20000); l.p.wait_for_timeout(1500)
    vu = [lisse(x['t']) for x in l.p.evaluate('window.__vu')]
    note(not any('9 000' in x for x in vu), f'2 h après : les vieux 9 000 kg ne sont jamais montrés ({len(vu)} états de l\'écran : {[x[:50] for x in vu[:3]]})')
    note('6 000' in l.txt('.mg-corps') and 'pas vérifiés' not in l.txt(), f"les kilos neufs : 6 000 à l'écran, ligne « {l.ligne()} »")
    ac = [d.get('action') for t, d in l.appels[n0:]]; note('melangeuse.pouls' in ac and ac.index('melangeuse.pouls') == 0, f'le pouls part avant les autres lectures {ac[:4]}')
    # serveur muet, encore 2 h après
    l.fermer(); s.lire('/panne', v=1); l.ctx.add_init_script("if (!sessionStorage.getItem('t_ok2')) { sessionStorage.setItem('t_ok2', '1'); localStorage.setItem('t_plus', '14400000'); }")
    t0 = time.time(); l.page(cle=False); l.p.wait_for_timeout(2500)
    a = l.txt('.mg-corps'); note('Je cherche la ration à jour' in a and '6 000' not in a, f'serveur muet, au début : « {a[:80]} »'); l.image('p6_1_cherche')
    v = l.attendre(lambda: 'pas vérifiés' in l.txt('.mg-corps'), 40); dt = time.time() - t0
    note(v and 10 <= dt <= 16, f'serveur muet : les derniers chiffres au bout de {dt:.1f} s (attendu 12), « pas vérifiés »'); l.image('p6_2_pas_verifies'); l.image('p6_2b_pas_verifies_entier', True); l.forme('chiffres pas vérifiés')
    a = l.txt('#mg-pasverif'); note(bool(re.match(r'Chiffres de \d+ h \d\d, pas vérifiés\.', a)) and '6 000' in l.txt('.mg-corps'), f'« {a} », avec les 6 000 kg')
    ligne = l.ligne(); note('actualisé à l\'instant' not in ligne, f'la ligne du haut ne dit pas que c\'est frais : « {ligne} »')
    t0 = time.time(); mel.charger(l.p)
    v = l.attendre(lambda: l.p.locator('.mg-mode .mg-liste').count(), 45); note(v, f'serveur muet : on peut charger (la liste s\'ouvre {time.time() - t0:.1f} s après le toucher)'); l.image('p6_3_charge_muet', True)
    if v: l.peser(1); note((l.ch().get('seq') or 0) == 1, 'la 1re pesée est gardée, serveur muet')
    # le serveur revient
    s.lire('/panne', v=0)
    # sans réseau à la réouverture
    s2 = M.serveur(); s2.commander(9000, 1); u = M.tel(s2, LEA); u.p.wait_for_selector('.mg-b4'); u.p.wait_for_timeout(3000); u.fermer()
    u.ctx.add_init_script("localStorage.setItem('t_plus', '7200000'); localStorage.setItem('t_coupe', '1'); Object.defineProperty(Navigator.prototype, 'onLine', {configurable: true, get: () => false});")
    u.ctx.route('**/exec', lambda r: r.abort()); u.page(cle=False); u.p.wait_for_timeout(3000)
    x = u.txt('.mg-corps'); note('pas vérifiés' in x and '9 000' in x, f"2 h après, sans réseau : « {u.txt('#mg-pasverif')} » « {u.ligne()} »"); u.image('p6_4_sans_reseau')
    note('pas de réseau · chiffres de' in u.ligne(), 'la ligne dit « pas de réseau · chiffres de … »')
    mel.charger(u.p); note(u.attendre(lambda: u.p.locator('.mg-mode .mg-liste').count(), 20), 'sans réseau : on peut charger')
    note(not l.err + u.err, f'aucune erreur de page {(l.err + u.err)[:3]}')


def p8(M):
    s = M.serveur(AVANT); s.commander_ok = True
    def commander(total):
        s.n += 1
        r = s.appel(KEVIN, 'melangeuse.commander', True, id=f'vieux{s.n}', date=s.jour(), lignes=[{'code': 'A901', 'cle': 'A901', 'aliment': 'Foin inventé', 'kg': total}], total=total, prepaKg=0, depart={'type': 'poids', 'cle': 'A901', 'kg': total}, equilibre={'etat': 'vert'})
        assert r.get('ok'), r
    commander(9000)
    l = M.tel(s, LEA); l.p.wait_for_selector('.mg-b4'); note(l.attendre(lambda: '9 000' in l.txt('.mg-corps'), 15), f"serveur d'avant : les kilos s'affichent (9 000)")
    l.p.wait_for_timeout(2000); l.image('p8_1_serveur_davant', True); note('pas vérifiés' not in l.txt() and 'Action inconnue' not in l.txt(), f"ni « pas vérifiés » ni erreur, ligne « {l.ligne()} »")
    note(l.code() == '', 'aucun code inventé')
    commander(7000); t0 = time.time(); v = l.attendre(lambda: '7 000' in l.txt('.mg-corps'), 80); note(v, f'serveur d\'avant : le changement de Kevin arrive seul en {time.time() - t0:.0f} s (relecture toutes les 60 s)')
    nb = len([1 for t, d in l.appels if d.get('action') == 'melangeuse.pouls']); note(nb <= 1, f'le pouls n\'est demandé qu\'une fois ({nb})')
    note('La ration vient de changer' in l.txt(), f'et c\'est dit (bandeau « {l.txt("#bMsg")} »)')
    l.commencer(); l.peser(); l.p.wait_for_selector('#mg-melok'); l.p.click('#mg-melok'); l.p.click('[data-auge=vide]'); l.image('p8_2_distribution', True)
    x = l.txt('#mg-action'); note(l.p.locator('#mg-servi').count() == 0 and l.p.locator('#mg-fin').count() == 1, f'pas de guidage que le serveur ne connaît pas : « {x[:120]} »')
    l.p.click('#mg-fin'); q = l.p.locator('#mg-finoui'); note(q.count() == 1, '« Terminé » dans la minute : la question'); q.click(); l.p.wait_for_selector('#mg-suiv')
    note(l.attendre(lambda: any(r['type'] == 'fin' for r in s.feuille('Chargements')), 15), 'la fin est écrite dans la base d\'avant'); l.forme('serveur d\'avant')
    # Kevin : téléphone neuf, serveur d'avant
    k = M.tel(s, KEVIN); k.p.wait_for_timeout(3000); k.image('p8_3_kevin_melangeuse', True); k.p.evaluate("location.hash = 'm/preparer'"); k.p.wait_for_timeout(2500); k.image('p8_4_kevin_preparer', True)
    note(k.p.locator('.pp-entree, .pp').count() > 0 and 'Action inconnue' not in k.txt(), 'Kevin : « Préparer » s\'ouvre')
    note(not l.err + k.err, f'aucune erreur de page {(l.err + k.err)[:3]}')


def vieille_appli():
    d = tempfile.mkdtemp()
    tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', AVANT], cwd=RACINE, capture_output=True, check=True).stdout)).extractall(d, filter='data')
    return d


def p11(M):
    """serveur neuf (mis en ligne d'abord), téléphone resté en 0.7.2 qui charge ; l'appli neuve arrive au milieu"""
    d = vieille_appli()
    for phase, prepa in (('pendant la pesée', 0), ('pendant la distribution', 0), ('pendant la distribution, avec prépa', 500)):
        s = M.serveur(APPLI=d); s.commander(3000, 1, prepa)
        l = M.tel(s, LEA, sw=True); l.p.wait_for_selector('.mg-corps'); l.p.wait_for_function('navigator.serviceWorker.controller !== null', timeout=20000)
        note(l.p.evaluate('ARVORIK.socle.version') == '0.7.2' and l.p.locator('#bRation').count() == 0, f'[{phase}] téléphone en 0.7.2, serveur neuf')
        l.commencer()
        if phase == 'pendant la pesée': l.peser(1)
        else: l.peser(); l.p.click('#mg-melok'); l.p.click('[data-auge=vide]')
        c0 = l.ch()
        if prepa: print('      en 0.7.2, à la distribution :', l.txt('#mg-action')[:300]); l.image('p11_3_avant_072', True)
        s.lire('/appli', v='0.7.4')
        l.p.evaluate('navigator.serviceWorker.getRegistration().then(r => r.update())')
        l.p.wait_for_timeout(6000); l.fermer(); l.page(cle=False); l.p.wait_for_timeout(1000)
        if l.p.evaluate('ARVORIK.socle.version') != '0.7.4': l.p.reload(); l.p.wait_for_timeout(2000)
        l.p.wait_for_selector('.mg-liste')
        c1 = l.ch(); note(l.p.evaluate('ARVORIK.socle.version') == '0.7.4' and l.p.locator('#bRation').count() == 1, f'[{phase}] l\'appli neuve est là')
        note(c1 and c1['id'] == c0['id'] and c1.get('seq') == c0.get('seq') and [x['cible'] for x in c1['t']['lignes']] == [x['cible'] for x in c0['t']['lignes']], f'[{phase}] même chargement, mêmes kilos, {c1.get("seq")} pesée(s) gardée(s)')
        l.image('p11_' + ('4_reprise_prepa' if prepa else '1_reprise' if phase.endswith('pesée') else '2_reprise'), True)
        if phase == 'pendant la pesée': l.peser(); l.p.wait_for_selector('#mg-melok'); l.p.click('#mg-melok'); l.p.click('[data-auge=vide]')
        print('      après reprise :', l.txt('#mg-action')[:250])
        if l.p.locator('#mg-servi').count(): l.p.click('#mg-servi'); l.p.click('#mg-ajoute'); l.p.click('#mg-passer')
        while l.p.locator('#mg-boxfait').count(): l.p.click('#mg-boxfait'); l.p.wait_for_timeout(200)
        l.avancer(90); l.p.click('#mg-fin')
        if l.p.locator('#mg-finoui').count(): l.p.click('#mg-finoui')
        l.p.wait_for_selector('#mg-suiv'); l.p.wait_for_timeout(5000)
        F = s.feuille('Chargements'); al = [r for r in F if r['type'] == 'aliment']
        note(len(al) == len(c0['t']['lignes']) and len([r for r in F if r['type'] == 'fin']) == 1, f'[{phase}] fini dans la version neuve : {len(al)} pesées, 1 fin')
        note('faite' in [r['type'] for r in s.feuille('Commandes_melangeuse')], f'[{phase}] la commande est « faite »')
        note(not l.err, f'[{phase}] aucune erreur de page {l.err[:3]}')


class Monde:
    def __init__(self, nav): self.nav, self.ss, self.ts = nav, [], []
    def serveur(self, *a, **env): self.ss.append(Serveur(*a, **env)); return self.ss[-1]
    def tel(self, s, cle, **k): self.ts.append(Tel(self.nav, s, cle, **k)); return self.ts[-1]
    def fermer(self):
        for t in self.ts:
            try: t.ctx.close()
            except Exception: pass
        for s in self.ss: s.proc.kill()


def main():
    seul = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        for f in (p1, p1b, p2, p5, p6, p8, p11):
            if seul and f.__name__ not in seul: continue
            print('---', f.__name__, flush=True); M = Monde(nav)
            try: f(M)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e)[:400]})'); traceback.print_exc(limit=3, file=sys.stdout)
                for i, t in enumerate(M.ts):
                    try: t.p.screenshot(path=str(CAPT / f'echec_{f.__name__}_{i}.png'), full_page=True); print('      ', i, t.err[:3], t.txt('.mg-corps')[:300])
                    except Exception: pass
            M.fermer()
        nav.close()
    print(f'lot073_ration_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
