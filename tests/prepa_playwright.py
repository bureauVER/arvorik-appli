"""La prépa par box, refonte (lot 1) : acceptation de l'écran, écrite à partir du contrat. 390 × 844, vrai socle HORS démo, VRAI serveur sur faux Google
   (node tests/prepa_gs_test.js --serveur), horloge figée en mars 2027, ration et recette INVENTÉES (20 / 4 / 1,5).
   CHROME=/opt/pw-browsers/chromium python3 tests/prepa_playwright.py [dossier des captures]     DETAIL=1 : la trace et le texte de l'écran à l'arrêt."""
import datetime, json, os, pathlib, re, subprocess, sys, traceback, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/prepa_lot1'); CAPT.mkdir(parents=True, exist_ok=True)
CLES = {'Kevin': ('CLEKEVIN000000000001', 'kevin'), 'Xavier': ('CLEXAVIER00000000001', 'salarie'), 'Tom': ('CLECHAUFFEUR00000001', 'chauffeur')}
ok, ko = [], []
MOTEUR_CHARGE = 'calculs/moteur.js' in (RACINE / 'index.html').read_text(encoding='utf8')


def note(c, m, recu=None):
    (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m + ('' if c or recu is None else f' · reçu : {str(recu)[:300]}'), flush=True)


def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


class Serveur:
    def __init__(self):
        self.p = subprocess.Popen(['node', str(RACINE / 'tests/prepa_gs_test.js'), '--serveur'], stdout=subprocess.PIPE, text=True, cwd=RACINE)
        self.url = f"http://127.0.0.1:{json.loads(self.p.stdout.readline())['port']}"; self.n = 0
    def lire(self, chemin, corps=None):
        return json.loads(urllib.request.urlopen(urllib.request.Request(self.url + chemin, data=corps.encode() if corps else None), timeout=30).read())
    def appel(self, qui, action, **d):
        self.n += 1; return self.lire('/exec', json.dumps(dict(d, action=action, _cle=CLES[qui][0], _ecriture=True, _id=f'py{self.n:08d}')))
    def horloge(self, t): self.lire('/horloge?t=' + t)
    def lignes(self, nom): return self.lire('/feuille?nom=' + nom)
    def fin(self): self.p.kill()


class Tel:
    def __init__(self, nav, base, s, qui='Kevin', quand=(10, 8), ecran='m/prepa'):
        self.s, self.base, self.coupe, self.appels, self.err = s, base, False, [], []
        cle, role = CLES[qui]
        def api(route):
            if self.coupe: return route.abort()
            d = json.loads(route.request.post_data or '{}'); self.appels.append(d)
            d.pop('cle', None); d.pop('jeton', None); d['_cle'] = cle
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(s.lire('/exec', json.dumps(d))))
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(6000)
        c.clock.set_fixed_time(datetime.datetime(2027, 3, quand[0], quand[1], 0, tzinfo=datetime.timezone(datetime.timedelta(hours=1))))
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        if not MOTEUR_CHARGE:   # avant la fusion par la direction : ajouté ici pour juger l'écran ; la vérification « index.html » reste rouge
            html = (RACINE / 'index.html').read_text(encoding='utf8').replace('<script src="calculs/equilibre.js"></script>', '<script src="calculs/equilibre.js"></script>\n<script src="calculs/moteur.js"></script>')
            c.route(re.compile(r'.*/index\.html.*'), lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=html))
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        self.p = p = c.new_page(); p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        p.goto(base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps({'utilisateur': {'prenom': qui, 'role': role, 'responsable': qui != 'Tom'}, 'droits': {}, 'reglages': {'acces.semaine_test': 'non'}, 'personnes': []})})
        if ecran is not None: self.ouvrir(ecran)

    def ouvrir(self, ecran='m/prepa'):
        self.p.goto(self.base + f'index.html?x={len(self.appels)}#{ecran}'); self.p.wait_for_load_state('networkidle'); self.p.wait_for_timeout(500)
    def tout(self): return lisse(self.p.inner_text('body'))
    def carte(self, b):
        l = self.p.locator(f'[data-carte="{b}"]:visible'); return lisse(l.first.inner_text()) if l.count() else self.tout()
    def attendre(self, f, ms=5000):
        for _ in range(ms // 250):
            try:
                if f(): return True
            except Exception: pass
            self.p.wait_for_timeout(250)
        return False
    def voit(self, motif, b='3'): return self.attendre(lambda: re.search(motif, self.carte(b), re.I))
    def boutons(self, motif, b=None):
        zone = self.p.locator(f'[data-carte="{b}"]') if b and self.p.locator(f'[data-carte="{b}"]').count() else self.p
        L = zone.locator('button:visible, [role=button]:visible')
        return [L.nth(i) for i in range(L.count()) if re.search(motif, lisse(L.nth(i).inner_text()), re.I)]
    def toucher(self, motif, b=None):
        x = self.boutons(motif, b)
        if not x: raise AssertionError(f'pas de bouton « {motif} » à l\'écran')
        x[0].click(); self.p.wait_for_timeout(300)
    def photo(self, nom): self.p.screenshot(path=str(CAPT / nom), full_page=True)
    def envois(self, action): return [a for a in self.appels if a.get('action') == action]
    def mise_en_page(self, quoi):
        note(self.p.evaluate('document.documentElement.scrollWidth') <= 390, f'{quoi} : pas de défilement de côté')
        petits = self.p.evaluate("[...document.querySelectorAll('[data-carte] button, [data-carte] input:not([type=hidden])')].filter(e => e.offsetParent).map(e => [e.textContent.trim().slice(0, 20), Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44)")
        note(not petits, f'{quoi} : boutons de 44 px au moins', petits[:4])


def kilos(t, *v):
    """tous les « N kg » demandés sont à l'écran (virgule française)"""
    return all(re.search(r'(?<![\d,])' + re.escape(x) + r' ?kg', t) for x in v)


JOUR = {'½': r'^(½|1/2|0,5)( j| jour)?$', '1': r'^1( j| jour)?$', '1,5': r'^1(,5| ½|½)( j| jour| jours)?$', '2': r'^2( j| jours)?$'}


def compter(s, n=12, j=1):
    """0.7.3 (contrat § E) : la prépa compte box 2 + box 3 ; ici box 2 vide (0), tout au box 3."""
    s.horloge('2027-03-10T07:45:00'); r = s.appel('Xavier', 'prepa.box', box='2', vaches=0); assert r['ok'], r
    r = s.appel('Xavier', 'prepa.box', box='3', vaches=n, jours=j); s.horloge('2027-03-10T08:00:00'); assert r['ok'], r


def ecran_vl(T, s):
    compter(s); t = T(ecran='alim')
    t.p.wait_for_timeout(800); tuiles = t.boutons(r'Prépa (box|vêlage)'); note('Prépa box 3' not in t.tout() and not tuiles, '1. 0.7.3 : plus de tuile de prépa dans « Alimentation »', [lisse(x.inner_text()) for x in tuiles] or t.tout()[-400:]); t = T()
    note(t.voit(r'Prise sur la mélangeuse des vaches'), '1. box 3 : le mode en gros', t.carte('3'))
    note(t.voit(r'Compté dans la prépa avec le box 3', '2'), '1. box 2 : suit le box 3, compté avec lui', t.carte('2'))
    note(all(t.boutons(JOUR[x], '3') for x in JOUR), '1. quatre boutons de durée : ½, 1, 1,5, 2')
    t.toucher(JOUR['1'], '3'); note(t.attendre(lambda: kilos(t.carte('3'), '240', '48', '18', '306')), '1. 12 vaches, 1 jour : 240 / 48 / 18 / total 306 kg', t.carte('3'))
    note(t.voit(r'Tient jusqu') and t.voit(r'[−-] ?\d+ min pour les (vaches|VL)'), '1. « Tient jusqu\'à … » et « − N min pour les vaches laitières »', t.carte('3'))
    t.photo('prepa-vl.png'); t.mise_en_page('1. mode « vl »')
    t.toucher(JOUR['½'], '3'); note(t.attendre(lambda: kilos(t.carte('3'), '120', '24', '9')), '1. ½ jour : 120 / 24 / 9 kg', t.carte('3'))
    t.toucher(JOUR['1,5'], '3'); note(t.attendre(lambda: kilos(t.carte('3'), '360', '72', '27')), '1. 1,5 jour : 360 / 72 / 27 kg', t.carte('3'))
    t.toucher(JOUR['1'], '3'); t.toucher(r'^\+$', '3'); note(t.attendre(lambda: kilos(t.carte('3'), '260', '52')), '1. + : 13 vaches, 260 / 52 kg', t.carte('3'))
    t.toucher(r'^[−-]$', '3'); note(t.attendre(lambda: kilos(t.carte('3'), '240', '48')), '1. − : retour à 12 vaches')
    note(not t.err, '1. aucune erreur de page', t.err[:2])


def inverse(T, s):
    compter(s); t = T()
    t.toucher(JOUR['1'], '3')
    champ = None
    for sel in ('label:has-text("sorti") input', '[data-carte="3"] input[aria-label*="sorti" i]', 'input[aria-label*="sorti" i]', 'input[placeholder*="sorti" i]', '[data-sorti]', 'input[data-k*="sorti" i]', 'input[name*="sorti" i]'):
        if t.p.locator(sel + ':visible').count(): champ = t.p.locator(sel + ':visible').first; break
    if not champ:   # le champ qui suit la phrase « J'ai sorti »
        x = t.p.locator('xpath=//*[contains(text(), "ai sorti")]/following::input[1]')
        champ = x.first if x.count() else None
    note(champ is not None, '2. « J\'ai sorti … kg de ration » : un champ', t.carte('3'))
    if champ:
        champ.fill('600'); champ.press('Tab')
        note(t.attendre(lambda: re.search(r'tient jusqu.{0,4}vendredi( 12 mars)?( à)? 20 ?h', t.tout(), re.I)), '2. 600 kg pour 12 vaches : tient jusqu\'à vendredi 20 h', t.carte('3'))
    note(not t.err, '2. aucune erreur de page', t.err[:2])


def donne(T, s):
    compter(s); t = T(qui='Tom')
    note(not t.boutons(r'Changer le mode'), '3. chauffeur : pas de « Changer le mode »')
    t.toucher(r'^[−-]$', '3'); t.toucher(r'^Enregistrer : 11 vaches', '3'); note(t.attendre(lambda: [x['effectif'] for x in s.lignes('Effectifs_jour') if x['code_lot'] == 'BOX3'][-1] == 11), '3. chauffeur : corrige le nombre de vaches', s.lignes('Effectifs_jour'))
    t.toucher(r'^\+$', '3'); t.toucher(r'^Enregistrer : 12 vaches', '3'); note(t.voit(r'à la main, Tom'), '3. et l\'écran dit qui et quand', t.carte('3'))
    note(t.attendre(lambda: kilos(t.carte('3'), '240', '48', '18')), '3. chauffeur : lit les kilos', t.carte('3'))
    t.toucher(r"C.est donné", '3'); note(t.attendre(lambda: len(s.lignes('Ajouts_hors_melangeuse')) == 2), '3. « C\'est donné », un seul toucher : paille et Zeo écrits', s.lignes('Ajouts_hors_melangeuse'))
    e = t.envois('prepa.donnee'); note(len(e) == 1 and e[0].get('paille') == 48 and e[0].get('zeo') == 18 and e[0].get('vaches') == 12 and e[0].get('jours') == 1 and e[0].get('_ecriture'), '3. un envoi prepa.donnee : 12 vaches, 1 jour, 48, 18', e)
    note(not t.err, '3. aucune erreur de page', t.err[:2])


def reseau(T, s):
    compter(s); t = T(qui='Tom'); t.attendre(lambda: kilos(t.carte('3'), '240')); t.coupe = True; t.ouvrir()
    note(t.attendre(lambda: kilos(t.carte('3'), '240', '48', '18')), '4. sans réseau : la dernière lecture est affichée', t.carte('3'))
    t.toucher(r"C.est donné", '3'); note(t.attendre(lambda: re.search(r'réseau', t.tout(), re.I)) and not s.lignes('Ajouts_hors_melangeuse'), '4. sans réseau : saisie gardée, et dit', t.tout()[:300])
    t.coupe = False; t.p.evaluate("dispatchEvent(new Event('online'))")
    note(t.attendre(lambda: len(s.lignes('Ajouts_hors_melangeuse')) == 2, 15000), '4. réseau revenu : parti, une seule fois', s.lignes('Ajouts_hors_melangeuse'))


def modes(T, s):
    s.horloge('2027-03-09T08:00:00'); t = T(quand=(9, 8))
    note(t.voit(r'Ration de Maguelo') and t.voit(r'Reprend le 10 mars'), '5. le 9 : « Ration de Maguelo », « Reprend le 10 mars »', t.carte('3'))
    note(not t.boutons(r"C.est donné", '3') and not kilos(t.carte('3'), '48'), '5. en Maguelo : rien à donner', t.carte('3')); t.photo('prepa-maguelo.png'); t.mise_en_page('5. Maguelo')
    s.horloge('2027-03-10T08:00:00'); compter(s); t = T()
    note(bool(t.boutons(r'Changer le mode', '3') or t.boutons(r'Changer le mode')), '5. Kevin : « Changer le mode »', t.carte('3'))
    t.toucher(r'Changer le mode', '3')
    t.toucher(r'^Arrêtée$', '3')
    d = t.p.locator('input[type=date]:visible'); note(d.count() > 0, '5. la date est demandée')
    if d.count(): d.first.fill('2027-03-10')
    if t.boutons(r'^(Enregistrer|Valider|Confirmer)'): t.toucher(r'^(Enregistrer|Valider|Confirmer)')
    note(t.attendre(lambda: s.lignes('Lots_modes')[-1]['mode'] == 'arret'), '5. le mode « arrêt » est écrit', t.envois('prepa.mode'))
    note(t.attendre(lambda: re.search('Arrêtée', t.carte('3')) and 'Prise sur la mélangeuse' not in t.carte('3')), '5. box 3 : « Arrêtée »', t.carte('3')); t.photo('prepa-arret.png'); t.mise_en_page('5. arrêt')
    note(not t.err, '5. aucune erreur de page', t.err[:2])


def sans_recette(T, s):
    compter(s); s.lire('/sansrecette'); t = T()
    note(t.voit(r'à remplir|pas enregistrée') and not re.search(r'(?<![\d,])(240|48|18|306) ?kg', t.carte('3')), '6. recette absente : « à remplir », aucun kilo deviné', t.carte('3'))
    note(not t.err, '6. aucune erreur de page', t.err[:2])


def page_avant(T, s):
    s.horloge('2027-03-10T08:00:00')
    for b, n in (('3', 12), ('2', 9)): r = s.appel('Kevin', 'prepa.box', box=b, vaches=n); assert r['ok'], r
    t = T(qui='Tom', ecran='m/melangeuse'); t.p.click('[data-o=avant]')
    note(t.voit(r'12 ?vaches|vaches') and t.p.input_value('[data-n="3"]') == '12' and t.voit(r'vu le 10/03 · à la main, Kevin'), '7. page « Avant » : box 3, son nombre, la date, la source', t.carte('3'))
    note(t.p.input_value('[data-n="2"]') == '9' and t.voit(r'vu le 10/03', '2') and t.voit(r'Prise sur la mélangeuse des vaches', '2'), '7. page « Avant » : box 2 aussi, en prépa avec le box 3', t.carte('2'))
    note(kilos(t.carte('3'), '840', '170', '63') and re.search(r'840 kg gardés', t.tout()), '7. 2 jours par défaut, 12 + 9 vaches : 840 kg, 170 de paille, 63 de Zeo', t.carte('3'))
    note(not t.boutons(r'Enregistrer|Recompté'), '7. rien à toucher si le nombre est juste')
    t.photo('avant.png'); t.mise_en_page('7. page Avant')
    t.p.click('[data-o=chargement]'); note(t.attendre(lambda: re.search(r'Prépa : 21 vaches \(box 2 et 3, à la main le 10/03 par Kevin\)', t.tout())), '7. onglet « Chargement » : le nombre et sa source y sont aussi', t.tout()[:600]); t.p.click('[data-o=avant]'); t.p.wait_for_timeout(400)
    t.toucher(r'^[−-]$', '3'); t.p.click('[data-o=chargement]'); t.p.wait_for_timeout(400); t.p.click('#mg-go'); t.p.wait_for_timeout(500)
    note(re.search(r"Box 3 : enregistre d.abord", t.tout()) and t.p.locator('#mg-go').count() == 1, '7. onglet « Chargement » : nombre changé, pas enregistré : elle ne part pas non plus', t.tout()[-300:])
    t.p.click('[data-o=avant]'); t.p.wait_for_timeout(400); note(t.p.input_value('[data-n="3"]') == '11', '7. le nombre tapé est toujours là'); t.p.click('#av-go'); t.p.wait_for_timeout(300)
    note(re.search(r"Box 3 : enregistre d.abord", t.tout()) and t.p.locator('#av-go').count() == 1, '7. nombre changé, pas enregistré : la mélangeuse ne part pas avec l\'ancien', t.tout()[-300:])
    t.toucher(r'^Enregistrer : 11 vaches', '3'); note(t.attendre(lambda: re.search(r'800 kg gardés', t.tout()) and re.search(r'20 vaches', t.tout())), '7. enregistré : le plan suit tout de suite (11 + 9 = 20 vaches, 800 kg)', t.tout()[:900])
    if t.p.locator('[data-o=chargement]').count():   # « Je charge », ligne « Modifier » : tapé sans OK, elle ne part pas
        t.p.click('[data-o=chargement]'); note(t.attendre(lambda: t.p.locator('[data-lot="BOX3"] [data-f=effmod]').count() == 1), '7. « Chargement » : le box 3 a sa ligne « Modifier »', t.tout()[:600])
        t.p.click('[data-lot="BOX3"] [data-f=effmod]'); t.p.fill('[data-lot="BOX3"] input', '9'); t.p.click('#mg-go'); t.p.wait_for_timeout(500)
        note(re.search(r"touche d.abord OK \(ou remets 11\)", t.tout()) and t.p.locator('#mg-go').count() == 1, '7. nombre tapé sans OK : la mélangeuse ne part pas', t.tout()[-300:])
        t.p.fill('[data-lot="BOX3"] input', '11'); t.p.click('[data-f=effok]'); t.p.wait_for_timeout(300); t.p.click('[data-o=avant]'); t.p.wait_for_timeout(500)
    t.p.click('#av-go'); t.p.wait_for_timeout(700)
    ch = t.p.evaluate("Object.keys(localStorage).map(k => localStorage.getItem(k)).filter(v => /etapesFin/.test(v)).join(' ')")
    note(re.search(r'"code":"PREPA"[^}]*"kg":800', ch) and 'Garder 800 kg' in ch and '"parBox"' in ch, '7. le chargement garde 800 kg, avec la part de chaque box', ch[:300])
    note(not t.err, '7. aucune erreur de page', t.err[:2])


def sans_prepa(T, s):
    """box 3 en ration de Maguelo : la page « Avant » est celle d'avant, sans bloc ni toucher de plus"""
    s.horloge('2027-03-09T08:00:00'); t = T(qui='Tom', quand=(9, 8), ecran='m/melangeuse'); t.p.click('[data-o=avant]'); t.p.wait_for_timeout(500)
    note(t.p.locator('[data-prepabox], [data-carte]').count() == 0 and re.search('ration de Maguelo, rien sur la mélangeuse des vaches', t.tout()), '8. sans prépa : une ligne, pas de bloc', t.tout()[:500])
    t.p.click('#av-go'); t.p.wait_for_timeout(500); note(t.p.locator('#av-go').count() == 0 and not t.err, '8. sans prépa : « Préparer » part au premier toucher', t.err[:2])


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    note(MOTEUR_CHARGE and 'calculs/moteur.js' in (RACINE / 'sw.js').read_text(encoding='utf8'), '0. index.html et sw.js chargent calculs/moteur.js (à la fusion)')
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (ecran_vl, inverse, donne, reseau, modes, sans_recette, page_avant, sans_prepa):
            s, ts = None, []
            def T(**o): ts.append(Tel(nav, base, s, **o)); return ts[-1]
            try:
                s = Serveur(); f(T, s)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200] if str(e) else type(e).__name__})')
                if os.environ.get('DETAIL'):
                    traceback.print_exc()
                    for t in ts: print(t.tout()[:600], t.err[:3])
            finally:
                for t in ts: t.ctx.close()
                if s: s.fin()
        nav.close()
    srv.shutdown()
    print(f'prepa_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
