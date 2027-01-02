"""« Je charge » avec le recalcul du chargement (390 × 844, vrai socle, vrai moteur, lecteur de photo imité, ration INVENTÉE).
Attentes écrites depuis les décisions du 01/01/2027 : écarts en kilos par aliment, « il manque » à compléter à partir de 50 kg,
« retire » au premier aliment et au minéral, minéral rouge à + 2 %, plus aucun écran qui s'ouvre tout seul (« Voir le calcul »).
La fin est vérifiée dans la BASE : les envois du téléphone sont rejoués dans les vrais .gs (faux Google), puis on lit « Chargements ».
   node outils/moteur_gs.js (calculs/moteur.js), puis
   flock /tmp/navigateur-0.lock python3 tests/recalcul_playwright.py [dossier des captures] [noms de parties]
   (DOUBLURE=/chemin.js : un morceau de moteur chargé en plus, pour un essai)"""
import copy, json, os, pathlib, re, subprocess, sys, tempfile, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pesee_v063_playwright as Q
from pesee_v063_playwright import Tel, lisse, serveur
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
Q.CAPT = CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/recalcul'); CAPT.mkdir(parents=True, exist_ok=True)
note, ok, ko = Q.note, Q.ok, Q.ko
AVANT = '5c68853'          # « Je charge » de la 0.7.0 en ligne

#        code    nom                     kg     MS
ALIM = [('A901', 'Foin inventé', 500, 80), ('A902', 'Orge inventée', 400, 90), ('A903', 'Minéral inventé', 200, 90), ('A904', 'Herbe inventée', 4000, 25),
        ('A905', 'Soja inventé', 400, 90), ('A906', 'Maïs du bas inventé', 3200, 35), ('A907', 'Maïs du haut inventé', 1300, 40)]
FOIN, ORGE, MIN, HERBE, SOJA, BAS, HAUT = range(7)
KG = [a[2] for a in ALIM]
PLAN = copy.deepcopy(Q.PLAN)
PLAN['tournees'][0].update(calcul='appli', plafond=10000, plafondMax=11000, animaux=200, pct=1,
    lignes=[dict({'code': c, 'aliment': n, 'cible': k, 'ms': ms}, **({'compensePar': 'A907'} if c == 'A906' else {})) for c, n, k, ms in ALIM])
INTERDITS = re.compile(r'appelle kevin|m[ée]langeuse suivante|\bdemain\b', re.I)
VUS = []          # (partie, texte de l'écran) : relu à la fin pour les mots interdits
nb = lambda x: float(re.sub(r'[^\d,.-]', '', x).replace(',', '.') or 0)


class T5(Tel):
    def __init__(self, nav, base, plan=None, reglages=None, ancien=False, **o):
        self.ancien, self.reglages, self.partie = ancien, reglages, ''
        outer = self
        class Nav:                                   # même navigateur ; les routes en plus sont posées avant la première page
            def new_context(_, **k):
                c = nav.new_context(**k); orig = c.new_page
                def new_page():
                    p = orig()
                    if outer.reglages is not None:
                        def dem(route):
                            d = json.loads(route.request.post_data or '{}')
                            if d.get('action') != 'socle.demarrer': return route.fallback()
                            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'},
                                          body=json.dumps({'ok': True, 'version': '0.6.4', 'utilisateur': {'prenom': o.get('prenom', 'Matteo'), 'role': o.get('role', 'chauffeur')}, 'droits': {}, 'personnes': [],
                                                           'reglages': dict({'acces.semaine_test': 'non', 'melangeuse.temps_melange_min': '0'}, **outer.reglages)}))
                        p.route(Q.API + '**', dem)
                    def ancien(route):
                        if not outer.ancien: return route.fallback()
                        js = subprocess.check_output(['git', 'show', AVANT + ':modules/melangeuse.js'], cwd=RACINE)
                        route.fulfill(content_type='application/javascript', body=js)
                    p.route(re.compile(r'.*/modules/melangeuse\.js.*'), ancien)
                    if os.environ.get('DOUBLURE'):
                        js = (RACINE / 'calculs/moteur.js').read_text(encoding='utf8') + '\n' + pathlib.Path(os.environ['DOUBLURE']).read_text(encoding='utf8')
                        p.route(re.compile(r'.*/calculs/moteur\.js.*'), lambda r: r.fulfill(content_type='application/javascript', body=js))
                    return p
                c.new_page = new_page
                return c
        super().__init__(Nav(), base, plan or PLAN, **{'version': '0.6.4', **o})

    def vu(self): VUS.append((self.partie, lisse(self.p.inner_text('body'))))
    def commencer(self): self.vu(); self.p.click('#mg-go'); self.p.wait_for_selector('.mg-mode .mg-liste')
    def de(self, a): return [d for d in self.appels if d.get('action') == a]
    def ch(self): return self.p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03'))")
    def texte(self, s): return lisse(self.p.inner_text(s)) if self.p.locator(s).count() else ''
    def rc(self): return self.p.locator('.rc').count() > 0
    def cur(self): return self.p.evaluate("Number((document.querySelector('.mg-liste .cur') || {dataset: {}}).dataset.ligne ?? -1)")
    def cibles(self): return [nb(self.p.locator(f'.mg-liste [data-ligne="{i}"]').nth(2).inner_text()) for i in range(7)]
    def nets(self): return [l and l['net'] for l in self.ch()['lignes']]
    def bouton(self, texte, zone='body'): return self.p.locator(f'{zone} button:visible, {zone} a:visible').filter(has_text=texte)
    def repondre(self):
        """le chauffeur qui continue : « Je continue », « Je garde N kg », « C'est bon » ; vrai si un bouton a été touché"""
        for b in (self.p.locator('[data-manque=continue]'), self.bouton('Je garde'), self.p.locator('#mg-bon')):
            if b.count() and b.first.is_visible(): b.first.click(); return True
        return False
    def question(self): return self.texte('#mg-action')
    def peser(self, kg):
        """un aliment : photo lue « kg » ; on répond aux questions"""
        n0 = self.seq(); self.lire(kg); self.photo()
        for _ in range(80):
            if self.seq() > n0: break
            self.repondre(); self.p.wait_for_timeout(50)
        assert self.seq() > n0, f'{kg} pas gardé : {self.lu()}'
        self.p.wait_for_timeout(120); self.vu()
    def montrer(self, kg):
        """photo lue « kg », sans répondre : attend la question ou la garde"""
        n0 = self.seq(); self.lire(kg); self.photo()
        self.attendre(lambda: self.seq() > n0 or self.p.locator('[data-manque]').count() or self.bouton('Je garde').count() or self.p.locator('#mg-bon').count())
        self.p.wait_for_timeout(150); self.vu(); return self.seq() > n0
    def charger_(self, *kg):
        for k in kg: self.peser(k)
    def photo_complement(self, total):
        """complément : photo du total que montre la balance"""
        n0 = len(self.de('melangeuse.corriger')); self.lire(total); self.photo()
        for _ in range(80):
            if len(self.de('melangeuse.corriger')) > n0: break
            self.repondre(); self.p.wait_for_timeout(50)
        self.p.wait_for_timeout(150); self.vu(); return len(self.de('melangeuse.corriger')) > n0
    def rajouts(self): return {x.get_attribute('data-code'): lisse(x.locator('.rc-q').inner_text()) for x in self.p.locator('.rc-rajout').all()}
    def apres(self): return {x.get_attribute('data-code'): nb(x.locator('td').nth(2).inner_text()) for x in self.p.locator('.rc-tab tbody tr').all()}
    def total_rc(self): return nb(self.p.inner_text('.rc-total b'))
    def plus(self, code): self.p.click(f'[data-plus="{code}"]'); self.p.wait_for_timeout(100); self.vu()
    def continuer(self): self.p.click('[data-continue]'); self.p.wait_for_timeout(150); self.vu()
    def voir(self): self.bouton('Voir le calcul').first.click(); self.p.wait_for_selector('.rc'); self.vu()
    def completer(self): self.bouton('Compléter').first.click(); self.p.wait_for_timeout(150); self.vu()
    def haut(self): return lisse(self.p.inner_text('.mg-mode'))
    def stock(self, code, kg):
        self.p.click('[data-stock-ouvrir]'); self.p.click(f'[data-stock="{code}"]'); self.p.fill('#rc-kg', str(kg)); self.p.click('[data-stock-ok]'); self.p.wait_for_timeout(120); self.vu()
    def melange(self, auge='vide'): self.p.click('#mg-melok'); self.vu(); self.p.click(f'[data-auge={auge}]'); self.p.wait_for_selector('#mg-fin'); self.vu()
    def terminer(self): self.p.evaluate('(() => { const n = Date.now; window.__now = n; Date.now = () => n() + 61000; })()'); self.p.click('#mg-fin'); self.p.wait_for_selector('#mg-suiv'); self.p.evaluate('Date.now = window.__now'); self.attendre(lambda: self.de('melangeuse.fin')); self.vu(); return self.de('melangeuse.fin')[-1]
    def tel_quel(self): return json.dumps([self.texte('#mg-action'), self.nets(), self.ch().get('nonCompletables'), self.ch().get('stocks')], ensure_ascii=False)


JS_BASE = r"""
const F = require(process.argv[1] + '/tests/faux_google'), fs = require('fs');
process.env.TZ = 'Europe/Paris';
const g = F.creer({colonnes: 26}), qui = JSON.parse(process.argv[3]);
g.charger(fs.readdirSync(F.RACINE + '/apps-script').filter(f => f.endsWith('.gs')).sort((a, b) => (b === 'Api.gs') - (a === 'Api.gs')).map(f => 'apps-script/' + f));
g.props.API_CLES = JSON.stringify({CLETESTINVENTEE0001: Object.assign({actif: true}, qui), KEVINTESTANCIENLIEN1: {prenom: 'Kevin', role: 'kevin', actif: true}});
g.personnes(qui.prenom === 'Kevin' ? [qui] : [qui, {prenom: 'Kevin', role: 'kevin'}]);
g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'acces.semaine_test', 'non', '', 'test');
const ss = g.G.SpreadsheetApp.create('Feuille de test'), o = require(F.RACINE + '/tests/alim_feuille_fictive')(); g.props.MEL_SHEET_ID = ss.getId();
Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
const envois = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), refus = [];
for (const e of envois) { const {action, cle, _cle, ...d} = e; const r = g.appel('CLETESTINVENTEE0001', action, d); if (!r.ok) refus.push(action + ' : ' + r.erreur); }
const lire = n => { const s = g.feuilles[n]; if (!s) return []; return s.d.slice(1).map(l => Object.fromEntries(s.d[0].map((h, i) => [h, l[i] === undefined ? '' : String(l[i]).replace(/^'/, '')]))); };
console.log(JSON.stringify({refus, ch: lire('Chargements'), conso: lire('Consommations_jour')}));
"""


def base(t, prenom='Matteo', role='chauffeur'):
    """les envois du téléphone, rejoués dans le vrai serveur → Chargements"""
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
        json.dump([d for d in t.appels if d.get('action') in ('melangeuse.pesee', 'melangeuse.corriger', 'melangeuse.fin')], f)
    r = json.loads(subprocess.check_output(['node', '-e', JS_BASE, str(RACINE), f.name, json.dumps({'prenom': prenom, 'role': role})], cwd='/tmp').decode().strip().splitlines()[-1])
    os.unlink(f.name)
    v = {}                                   # dernière version de chaque aliment
    for l in r['ch']:
        if l['type'] == 'fin': continue
        m = l['id_chargement'].split('#'); n = int(m[2]) if len(m) > 2 else 0
        if n >= v.get(int(m[1]), (-1, None))[0]: v[int(m[1])] = (n, l)
    r['derniers'] = [v[k][1] for k in sorted(v)]
    r['fin'] = next((l for l in r['ch'] if l['type'] == 'fin'), {})
    return r


# ------------------------------------------------------------------ 1
def normal(T):
    t = T(); p = t.p; t.commencer()
    p.evaluate("window.__t = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__t++; }, true)")
    questions = 0
    for k in (510, 410, 204, 4080, 405, 3260, 1290):   # tous dans l'écart accepté
        t.peser(k); questions += p.locator('.rc, [data-manque]').count() + t.bouton('Je garde').count() + t.bouton('Voir le calcul').count()
    p.wait_for_selector('#mg-melok'); t.melange(); f = t.terminer(); n = p.evaluate('window.__t')
    note(n == 10 and questions == 0 and len(t.pesees()) == 7 and not t.dialogues and not t.de('melangeuse.corriger'), f'1. {n} touchers (7 aliments + mélange, auge, « Terminé » = 10), {questions} question ou écran en plus')
    note([l['net'] for l in f['lignes']] == [510, 410, 204, 4080, 405, 3260, 1290], '1. les vrais poids envoyés')
    t = T(); p = t.p; t.commencer(); t.peser(485); txt = t.haut()
    note(not t.rc() and t.cibles()[ORGE:] == [390, 190, 3880, 390, 3105, 1260], f'1. foin 485 pour 500 (limite) : aucune question, le reste baisse ({t.cibles()[ORGE:]})')
    note('Les kilos qui restent ont changé : 9 700 kg en tout' in txt, f'1. l\'écran dit le nouveau total ({txt[:200]!r})'); t.image('1_change.png')
    note(not t.err, f'1. aucune erreur de page {t.err[:2]}')


# ------------------------------------------------------------------ 2 et 3
def soja(T):
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200, 4000)
    note(not t.montrer(460) and t.bouton('Retire').count() == 0, f'2. soja 460 pour 400, pas premier : montré, rien à retirer ({t.question()[:120]!r})'); t.repondre(); p.wait_for_timeout(200)
    x = t.haut()
    note(not t.rc() and 'Soja inventé : 55 kg de trop, 0,27 kg par vache.' in x, f'2. aucun écran tout seul ; l\'excès restant est dit ({x[:250]!r})')
    note(t.cibles()[BAS:] == [3235, 1315], f'2. le reste monte : {t.cibles()[BAS:]}')
    t.voir()
    note(t.apres() == {'A906': 3235, 'A907': 1315} and t.total_rc() == 10110, f'2. « Voir le calcul » : avant, après, total ({t.apres()}, {t.total_rc()})'); t.image('2_calcul.png')
    h = [b.bounding_box()['height'] for b in p.locator('.rc button:visible').all()]
    note(min(h) >= 52 and p.evaluate('document.documentElement.scrollWidth') <= 390, f'2. boutons de 52 px au moins ({min(h):.0f}), pas de défilement de côté')
    note('Retour au chargement' in t.texte('[data-continue]'), '2. bouton du bas : « Retour au chargement »')
    t.continuer(); note(not t.rc() and t.cur() == BAS, '2. retour : on est au maïs du bas')


def rajout(T):
    """soja trop court de 60 kg : « Il manque 60 kg : complète », « Je continue », « Compléter » plus tard ; envois vérifiés dans la base"""
    for lecture in ('net', 'total'):
        t = T(reglages={'melangeuse.lecture': lecture}); p = t.p; t.commencer(); cumul = lecture == 'total'
        for k in ((500, 900, 1100, 5100) if cumul else (500, 400, 200, 4000)): t.peser(k)
        balance = 5440 if cumul else 340
        t.montrer(balance); x = t.question()
        note('Il manque 60 kg' in x, f'3 ({lecture}). soja 340 pour 400 : « Il manque 60 kg : complète » ({x[:120]!r})')
        t.repondre(); p.wait_for_timeout(200); x = t.haut()
        note(not t.rc() and 'Soja inventé : il manque 60 kg.' in x and t.cibles()[BAS:] == [3200, 1300], f'3 ({lecture}). « Je continue » : rappel en haut, plan inchangé ({t.cibles()[BAS:]})')
        t.completer(); x = t.texte('.mg-cours')
        note('Ajoute 60 kg, sans remettre à zéro' in x and t.cur() == SOJA, f'3 ({lecture}). « Compléter » : consigne de rajout ({x[:160]!r})')
        note(t.photo_complement(balance + 60) and t.nets()[SOJA] == 400 and len(t.pesees()) == 5, f'3 ({lecture}). photo : soja 400, une correction ({t.nets()[:5]})')
        note('il manque' not in t.haut().lower() and not t.rc() and t.cur() == BAS, f'3 ({lecture}). plus rien à dire, on passe au maïs du bas')
        t.peser(balance + 60 + 3200 if cumul else 3200); t.peser(balance + 60 + 4500 if cumul else 1300); t.melange()
        total = 10000; nord, sud = int(p.input_value('#mg-nord')), int(p.input_value('#mg-sud'))
        note((nord, sud) == (3500, 6500), f'5. nord / sud déjà remplis, 35 / 65 de {total} : {nord} / {sud}')
        f = t.terminer(); b = base(t); d = b['derniers']
        note(not b['refus'] and [float(l['pese_net_kg']) for l in d] == KG and float(b['fin'].get('pese_net_kg', 0)) == total, f"3 ({lecture}). base : une version comptée par aliment, bons poids ({[l['pese_net_kg'] for l in d]}, {b['refus'][:2]})")
        note([float(l['cible_depart_kg'] or -1) for l in d] == KG, f"5. cible_depart_kg = le plan avant recalcul ({[l['cible_depart_kg'] for l in d]})")
        note(abs(sum(float(l['kg_brut_charge']) for l in b['conso']) - total) < 1 and not t.de('messages.envoyer') and not t.err, f'3 ({lecture}). pas de double compte, aucun message, aucune erreur {t.err[:2]}')


def refuse_apres(T):
    """« On ne peut plus en rajouter » depuis le calcul et depuis la pesée rouverte ; « Retour » """
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200, 4000, 340)
    t.completer(); p.click('#mg-rajretour'); p.wait_for_timeout(150)
    note(t.nets()[SOJA] == 340 and not t.de('melangeuse.corriger'), '3. « Retour » : rien n\'est parti')
    if t.rc(): t.continuer()
    p.click(f'.mg-liste [data-ligne="{SOJA}"] .mg-al'); p.wait_for_timeout(100)
    note(p.locator('#mg-corrajout').count() == 1, f"3. toucher l'aliment : le bouton « Rajouter » est là ({t.texte('#mg-action')[:100]!r})")
    t.bouton('Retour').last.click(); p.wait_for_timeout(200)
    t.voir(); note(list(t.rajouts()) == ['A905'], f'3. le calcul propose le rajout ({t.rajouts()})')
    t.plus('A905'); x = t.texte('.rc')
    note(not t.rajouts() and t.ch().get('nonCompletables') == ['A905'] and 'Soja inventé : 60 kg en moins, 0,30 kg par vache.' in x and t.total_rc() == 9940, f'3. « On ne peut plus » : manque dit, total 9 940 ({x[:250]!r})')
    t.continuer(); note(t.bouton('Compléter').count() == 0 and t.cur() == BAS, '3. plus de « Compléter »')


def retire(T):
    t = T(); p = t.p; t.commencer(); t.montrer(550); x = t.question()
    note('Retire 50 kg' in x and t.seq() == 0, f'3. foin 550 en premier : « Retire 50 kg » ({x[:160]!r})'); t.image('3_retire.png')
    t.bouton('J’ai retiré').or_(t.bouton("J'ai retiré")).first.click(); p.wait_for_timeout(200); t.peser(500)
    note(t.nets()[FOIN] == 500 and t.cibles()[ORGE:] == KG[ORGE:] and not t.bouton('Voir le calcul').count(), f'3. après retrait : 500 gardé, rien d\'autre ({t.nets()[:1]}, {t.cibles()[ORGE:]})')
    note(not t.err, f'3. aucune erreur {t.err[:2]}')


# ------------------------------------------------------------------ 4 minéral, stocks
def mineral(T):
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400); x = t.texte('.mg-cours')
    note('Pas plus de 204 kg' in x and 'Mélanger OFF' in x, f'4. minéral : « Pas plus de 204 kg » et « Mélanger OFF » ({x[:160]!r})'); t.image('4_mineral_off.png')
    t.montrer(210); x = t.question(); note('Retire 10 kg au seau' in x and t.seq() == 2, f'4. 210 pour 200 : « Retire 10 kg au seau » ({x[:160]!r})')
    t.repondre(); p.wait_for_timeout(200); x = t.haut()
    note(t.nets()[MIN] == 210 and 'Minéral inventé : 10 kg de trop. N’en rajoute pas.' in x and not t.rc(), f'4. « Je garde » : rouge en haut, sans écran ({x[:200]!r})')
    note(t.cibles()[HERBE:] == KG[HERBE:], f'4. le minéral ne fait bouger aucun autre aliment ({t.cibles()[HERBE:]})')
    t.voir(); r = t.p.locator('.rc-mineral'); c = r.evaluate('e => getComputedStyle(e).backgroundColor'); v = [int(x) for x in re.findall(r'\d+', c)[:3]]
    note(v[0] > 130 and v[1] < 80 and v[2] < 80 and r.bounding_box()['y'] < p.locator('.rc-phrase').bounding_box()['y'], f'4. dans le calcul : rouge ({c}) et en haut'); t.image('4_mineral_rouge.png')
    t = T(); t.commencer(); t.charger_(500, 400, 204)
    note('de trop' not in t.haut() and t.nets()[MIN] == 204, '4. 204 pour 200 (la limite) : rien')
    t = T(); t.commencer(); t.charger_(500, 400, 200, 4000, 400, 3500)
    note('Minéral inventé :' not in t.haut(), '4. minéral chargé juste, puis maïs en trop : aucune phrase sur le minéral')


def stock(T):
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200, 4000, 340); t.voir(); t.stock('A906', 2600)
    note(t.apres() == {'A906': 2600, 'A907': 1825} and t.total_rc() == 9925, f'4. stock de maïs du bas 2 600 : le maïs du haut compense ({t.apres()}, {t.total_rc()})'); t.image('4_compense.png')
    p.click('[data-stock-ouvrir]'); p.click('[data-stock="A907"]'); p.fill('#rc-kg', 'mille'); p.click('[data-stock-ok]'); note('Tape les kg' in t.texte('.rc-msg'), '4. stock illisible : dit, rien ne change')
    t.continuer(); note(t.cibles()[BAS:] == [2600, 1825], f'4. la liste porte les nouveaux kilos {t.cibles()[BAS:]}')
    note(not t.err, f'4. aucune erreur de page {t.err[:2]}')


def gros(T):
    """très gros excès, et aliment pas chargé : jamais « Appelle Kevin », jamais de message, jamais de report"""
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200); t.peser(6000); x = t.haut(); t.image('9_gros_exces.png')
    note('kg par vache' in x and '11 000 kg au plus : le reste a baissé.' in x and not INTERDITS.search(x), f'9. herbe 6 000 pour 4 000 : dit en kg par vache, plafond ({x[:250]!r})')
    t.voir(); note(t.total_rc() <= 11000.5, f'9. sous 11 000 ({t.total_rc()})'); t.continuer(); note(not t.de('messages.envoyer'), '9. aucun message à Kevin')
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400); p.click('#mg-zero'); p.wait_for_timeout(300); t.vu(); x = t.haut()
    note(t.ch()['lignes'][MIN]['net'] == 0 and 'Minéral inventé : 200 kg en moins, 1,02 kg par vache.' in x, f'9. minéral « pas chargé » : dit ({x[:200]!r})'); note(not t.err, f'9. aucune erreur {t.err[:2]}')


# ------------------------------------------------------------------ 6
def kevin_photo(T):
    R = {'melangeuse.photos_pesee': 'non', 'melangeuse.photos': 'non'}
    for prenom, role in (('Kevin', 'kevin'), ('Matteo', 'chauffeur')):
        t = T(prenom=prenom, role=role, reglages=R); p = t.p; t.commencer()
        note(p.is_disabled('#mg-val') and not p.locator('#mg-saisie').is_visible() and p.locator('#mg-panne button').count() == 0, f'6. {prenom}, réglage « photos = non » : impossible de taper avant la photo')
        with p.expect_file_chooser(): p.click('.pe-prendre')       # l'appareil ne donne rien
        p.click('#mg-panne button'); p.click('#mg-panne [data-raison]'); p.fill('#mg-val', '500'); p.click('#mg-ok'); t.attendre(lambda: t.pesees()); p.wait_for_timeout(150)
        note(t.pesees()[-1]['raison'].startswith('tapé, sans photo') and t.pesees()[-1]['photo'] is None, f"6. {prenom} : secours d'appareil en panne gardé ({t.pesees()[-1]['raison']!r})")
        t.charger_(400, 200, 4000, 400, 3200, 1300); t.melange(); t.terminer()
        b = base(t, prenom, role); o = [l['origine_norme'] for l in b['derniers']]
        note(not b['refus'] and o == ['confirmé'] + ['pesé'] * 6 and b['fin'].get('origine_norme') == 'confirmé', f"6. base : foin « confirmé », le reste « pesé », fin « confirmé » ({o}, {b['fin'].get('origine_norme')})")
        note(not t.err, f'6. aucune erreur {t.err[:2]}')


def box3(T):
    pb = copy.deepcopy(PLAN); pb['tournees'][0]['autreLot'] = {'code': 'BOX3', 'nom': 'le box 3', 'kg': 300, 'vaches': 6, 'jours': 2}
    t = T(plan=pb); p = t.p; t.commencer(); t.charger_(*KG); p.click('#mg-melok'); p.wait_for_selector('#mg-nord')
    n, s = int(p.input_value('#mg-nord')), int(p.input_value('#mg-sud'))
    note((n, s) == (3400, 6300), f'5. 10 000 kg dont 300 au box 3 : 35 / 65 de 9 700 → 3 400 / 6 300 ({n} / {s})')
    p.once('dialog', lambda d: d.accept()); p.fill('#mg-autre', '0'); p.evaluate('document.activeElement.blur()'); p.wait_for_timeout(400)   # 0.7.3 : 0 se confirme
    note((p.input_value('#mg-nord'), p.input_value('#mg-sud')) == ('3500', '6500'), f"5. rien pour le box 3 : 3 500 / 6 500 ({p.input_value('#mg-nord')} / {p.input_value('#mg-sud')})")
    cmd = copy.deepcopy(PLAN); cmd['tournees'][0]['commande'] = {'id': 'CMD1', 'nordKg': 3000, 'sudKg': 7000}
    t = T(plan=cmd); p = t.p; t.commencer(); t.charger_(*KG); p.click('#mg-melok'); p.wait_for_selector('#mg-nord')
    note((p.input_value('#mg-nord'), p.input_value('#mg-sud')) == ('3000', '7000'), f"5. commande de Kevin : 3 000 / 7 000 gardés ({p.input_value('#mg-nord')} / {p.input_value('#mg-sud')})")


# ------------------------------------------------------------------ 7
def coupure(T):
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200); t.coupe = True; t.charger_(4000, 340)
    avant = t.tel_quel(); t.ouvrir(1); p.wait_for_timeout(300); t.vu()
    note(t.tel_quel() == avant and 'il manque 60 kg' in t.haut(), '7. réseau coupé, appli tuée : mêmes poids, même rappel')
    t.completer(); avant = t.texte('.mg-cours .mg-ct'); t.ouvrir(2); p.wait_for_timeout(300)
    apres = t.texte('.mg-cours .mg-ct'); note(t.cur() == SOJA and apres == avant and 'La balance montrait 340' in apres, f'7. tuée pendant le rajout : même consigne ({apres[:120]!r})')
    t.lire(400, delai=60000); t.photo(); t.attendre_lu('Je lis'); t.ouvrir('lecture'); p.wait_for_timeout(1500)
    for _ in range(20):
        if t.repondre(): break
        p.wait_for_timeout(100)
    t.attendre(lambda: t.ch()['lignes'][SOJA]['net'] != 340)
    if t.nets()[SOJA] == 340: t.photo_complement(400)
    note(t.nets()[SOJA] == 400, f'7. tuée pendant la lecture de la photo du rajout : soja {t.nets()[SOJA]} (attendu 400)')
    for i in (BAS, HAUT): t.peser(t.cibles()[i])
    t.melange(); p.evaluate('(() => { const n = Date.now; window.__now = n; Date.now = () => n() + 61000; })()'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv'); p.evaluate('Date.now = window.__now'); final = t.nets()
    t.coupe = False; t.ouvrir(3); t.attendre(lambda: not t.file(), 8000)
    b = base(t); note(t.file() == [] and not b['refus'] and [float(l['pese_net_kg']) for l in b['derniers']] == final and float(b['fin']['pese_net_kg']) == sum(final), f"7. réseau revenu : tout est dans la base ({[l['pese_net_kg'] for l in b['derniers']]} pour {final})")
    note(not t.err, f'7. aucune erreur de page {t.err[:2]}')


def ancienne_version(T):
    """chargement commencé avec l'écran de la 0.7.0 (lignes sans transfert), fini après la mise à jour"""
    for nom, kg in (('sans écart', (500, 400)), ('avec un gros écart', (500, 480))):
        t = T(ancien=True); p = t.p; t.commencer()
        for k in kg: t.garder(k)
        p.wait_for_timeout(200); t.ancien = False; t.ouvrir(1); p.wait_for_timeout(500); t.vu(); x = t.question(); t.image(f'7_ancienne_{kg[1]}.png')
        note(t.nets()[:2] == list(kg) and not t.rc() and not INTERDITS.search(x), f'7. ({nom}) : poids gardés {t.nets()[:2]}, aucun écran ouvert')
        while t.cur() >= 0 and not p.locator('#mg-melok').count(): t.peser(t.cibles()[t.cur()])
        t.melange(); f = t.terminer(); b = base(t)
        note(not b['refus'] and len(b['derniers']) == 7 and float(b['fin']['pese_net_kg']) == sum(l['net'] for l in f['lignes']), f"7. ({nom}) : terminé, {b['fin'].get('pese_net_kg')} kg dans la base")
        note(not t.err, f'7. aucune erreur de page {t.err[:2]}')


def mots(T):
    mauvais = [(a, INTERDITS.search(x).group(0), x[max(0, INTERDITS.search(x).start() - 60):INTERDITS.search(x).end() + 40]) for a, x in VUS if INTERDITS.search(x)]
    note(len(VUS) > 40 and not mauvais, f'8. {len(VUS)} écrans relus : ni « Appelle Kevin », ni « mélangeuse suivante », ni « demain » {mauvais[:3]}')


PARTIES = [normal, soja, rajout, refuse_apres, retire, mineral, stock, gros, kevin_photo, box3, coupure, ancienne_version, mots]


def main():
    srv = serveur(); url = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        for f in PARTIES:
            if len(sys.argv) > 2 and f.__name__ not in sys.argv[2:]: continue
            tels = []
            def T(**o):
                t = T5(nav, url, **o); t.partie = f.__name__; tels.append(t); return t
            try: f(T)
            except Exception as e:
                note(False, f'{f.__name__} : {type(e).__name__} {str(e).splitlines()[0][:200]}'); traceback.print_exc()
                if tels:
                    try: tels[-1].image(f'echec_{f.__name__}.png')
                    except Exception: pass
            for t in tels: t.ctx.close()
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)' + ''.join('\n  - ' + m for m in ko))
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
