"""Refonte V2 – « Je charge » avec recalcul (390 × 844, vrai socle, vrai moteur, lecteur de photo imité, ration INVENTÉE).
Attentes écrites depuis le contrat V2 § (b) (cas K2 à K12, N1-N5 des attendus inventés) et les consignes de la refonte, avant lecture du code.
La fin est vérifiée dans la BASE : les envois du téléphone sont rejoués dans les vrais .gs (faux Google), puis on lit « Chargements ».
   python3 outils: node outils/moteur_gs.js (calculs/moteur.js), puis
   flock /tmp/navigateur-0.lock python3 tests/recalcul_playwright.py [dossier des captures] [noms de parties]"""
import copy, json, os, pathlib, re, subprocess, sys, tempfile, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pesee_v063_playwright as Q
from pesee_v063_playwright import Tel, lisse, serveur
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
Q.CAPT = CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/recalcul'); CAPT.mkdir(parents=True, exist_ok=True)
note, ok, ko = Q.note, Q.ok, Q.ko
AVANT_E2 = 'dd2c812~1'     # « Je charge » d'avant la refonte de l'écran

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
                        js = subprocess.check_output(['git', 'show', AVANT_E2 + ':modules/melangeuse.js'], cwd=RACINE)
                        route.fulfill(content_type='application/javascript', body=js)
                    p.route(re.compile(r'.*/modules/melangeuse\.js.*'), ancien)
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
    def peser(self, kg):
        """un aliment : photo lue « kg » ; on répond aux questions comme le chauffeur qui continue"""
        n0 = self.seq(); self.lire(kg); self.photo()
        for _ in range(80):
            if self.seq() > n0: break
            if self.p.locator('[data-manque=continue]').is_visible(): self.p.click('[data-manque=continue]')
            elif self.p.locator('#mg-bon').is_visible(): self.p.click('#mg-bon')
            self.p.wait_for_timeout(50)
        assert self.seq() > n0, f'{kg} pas gardé : {self.lu()}'
        self.p.wait_for_timeout(120); self.vu()
    def charger_(self, *kg):
        for k in kg: self.peser(k)
    def photo_complement(self, total):
        """complément : photo du total que montre la balance"""
        n0 = len(self.de('melangeuse.corriger')); self.lire(total); self.photo()
        for _ in range(80):
            if len(self.de('melangeuse.corriger')) > n0: break
            if self.p.locator('[data-manque=continue]').is_visible(): self.p.click('[data-manque=continue]')
            elif self.p.locator('#mg-bon').is_visible(): self.p.click('#mg-bon')
            self.p.wait_for_timeout(50)
        self.p.wait_for_timeout(150); self.vu(); return len(self.de('melangeuse.corriger')) > n0
    def rajouts(self): return {x.get_attribute('data-code'): lisse(x.locator('.rc-q').inner_text()) for x in self.p.locator('.rc-rajout').all()}
    def apres(self): return {x.get_attribute('data-code'): nb(x.locator('td').nth(2).inner_text()) for x in self.p.locator('.rc-tab tbody tr').all()}
    def total_rc(self): return nb(self.p.inner_text('.rc-total b'))
    def plus(self, code): self.p.click(f'[data-plus="{code}"]'); self.p.wait_for_timeout(100); self.vu()
    def continuer(self): self.p.click('[data-continue]'); self.p.wait_for_timeout(150); self.vu()
    def stock(self, code, kg):
        self.p.click('[data-stock-ouvrir]'); self.p.click(f'[data-stock="{code}"]'); self.p.fill('#rc-kg', str(kg)); self.p.click('[data-stock-ok]'); self.p.wait_for_timeout(120); self.vu()
    def melange(self, auge='vide'): self.p.click('#mg-melok'); self.vu(); self.p.click(f'[data-auge={auge}]'); self.p.wait_for_selector('#mg-fin'); self.vu()
    def terminer(self): self.p.click('#mg-fin'); self.p.wait_for_selector('#mg-suiv'); self.attendre(lambda: self.de('melangeuse.fin')); self.vu(); return self.de('melangeuse.fin')[-1]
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


def moteur(pesees, **o):
    """les mêmes entrées données au moteur, hors écran : attendu des cas où les kilos pesés ne sont pas ceux d'un cas K"""
    e = dict({'cibles': {a[0]: a[2] for a in ALIM}, 'plafondMax': 11000, 'seuilPct': 3, 'seuilMineralPct': 5, 'categories': {'A901': 'fibre', 'A903': 'mineral'}, 'pesees': [{'code': c, 'kg': k} for c, k in pesees]}, **o)
    R = {'ok': True, 'brutVache': 50, 'lignes': [dict({'code': c, 'nom': n, 'ordre': i + 1, 'ms': ms}, **({'compensePar': 'A907'} if c == 'A906' else {})) for i, (c, n, k, ms) in enumerate(ALIM)]}
    js = "const M=require(process.argv[1]);const [R,e]=JSON.parse(process.argv[2]);console.log(JSON.stringify(M.compromis(R,e)))"
    return json.loads(subprocess.check_output(['node', '-e', js, str(RACINE / 'calculs/moteur.js'), json.dumps([R, e])]))


# ------------------------------------------------------------------ 1
def normal(T):
    for nom, ancien in (('avant la refonte', True), ('maintenant', False)):
        t = T(ancien=ancien); p = t.p; t.commencer()
        p.evaluate("window.__t = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__t++; }, true)")
        ecrans = 0
        for k in (510, 410, 205, 4080, 405, 3260, 1290):   # tous à 3 % au plus
            t.peser(k); ecrans += t.rc() + p.locator('#mg-compris').count() + p.locator('[data-manque]').count()
        p.wait_for_selector('#mg-melok'); t.melange(); f = t.terminer()
        n = p.evaluate('window.__t')
        note(n == 10 and ecrans == 0 and len(t.pesees()) == 7 and not t.dialogues and not t.de('melangeuse.corriger'), f'1. {nom} : {n} touchers (7 aliments + mélange, auge, « Terminé » = 10), {ecrans} écran en plus')
        note([l['net'] for l in f['lignes']] == [510, 410, 205, 4080, 405, 3260, 1290], f'1. {nom} : les vrais poids envoyés')
    t = T(); p = t.p; t.commencer(); t.peser(500); t.peser(412); txt = t.texte('#mg-info')
    note(not t.rc() and t.cibles()[MIN:] == [205, 4120, 410, 3295, 1340], f'1. orge 412 pour 400 (3 % juste) : aucun écran ; le reste suit de 3 % ({t.cibles()[MIN:]})')
    note('recalculé' in txt, f'1. les kilos du reste ont changé : l\'écran le dit ({txt!r})')
    note('par vache' in txt, f'1. consignes 2 : « négligeable » avec l\'écart en kg par vache ({txt!r})'); t.image('1_negligeable.png')
    note(not t.err, f'1. aucune erreur de page {t.err[:2]}')


# ------------------------------------------------------------------ 2 et 3
def soja(T):
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200, 4000); note(not t.rc(), '2. tout juste jusqu\'à l\'herbe : aucun écran'); t.peser(460)
    note(t.rc() and 'Soja inventé : 460 kg pour 400' in t.texte('.rc-phrase'), f"2. soja 460 pour 400 : l'écran s'ouvre ({t.texte('.rc-phrase')!r})"); t.image('2_K3.png')
    r = t.rajouts()
    note(r == {'A901': 'Rajoute 49 kg de foin inventé', 'A902': 'Rajoute 39 kg d’orge inventée', 'A903': 'Rajoute 19,5 kg de minéral inventé', 'A904': 'Rajoute 390 kg d’herbe inventée'}, f'2. K3 : les rajouts {r}')
    note(t.apres() == {'A906': 3515, 'A907': 1425} and t.total_rc() == 10997.5, f'2. K3 : maïs 3 515 / 1 425, total 10 997,5 ({t.apres()}, {t.total_rc()})')
    note('Soja inventé : 21 kg en trop · 0,09 kg par vache' in t.texte('.rc'), f"2. K3 : soja + 21 kg, 0,09 kg par vache ({t.texte('.rc-ecart')!r})")
    h = [b.bounding_box()['height'] for b in p.locator('.rc button:visible').all()]
    note(min(h) >= 52 and p.evaluate('document.documentElement.scrollWidth') <= 390, f'2. boutons de 52 px au moins ({min(h):.0f}), pas de défilement de côté')
    b = p.locator('[data-continue]').bounding_box(); note(b['y'] + b['height'] <= 844, f"2. ordre E3 : écran entier sans défiler (7 aliments, 4 rajouts) : « J'ai compris » finit à {b['y'] + b['height']:.0f} px sur 844")
    t.plus('A901'); t.plus('A902')
    r = t.rajouts()
    note(r == {'A903': 'Rajoute 10,5 kg de minéral inventé', 'A904': 'Rajoute 210 kg d’herbe inventée'}, f'2. « On ne peut plus » foin puis orge = K2 : {r}')
    note(t.apres() == {'A906': 3370, 'A907': 1370} and t.total_rc() == 10520.5, f'2. K2 : maïs 3 370 / 1 370, total 10 520,5 ({t.apres()}, {t.total_rc()})')
    txt = t.texte('.rc'); note('Soja inventé : 39 kg en trop · 0,19 kg par vache' in txt and 'Foin inventé : 26 kg en moins' in txt and 'Orge inventée : 21 kg en moins' in txt, '2. K2 : soja + 39, foin − 26, orge − 21, par vache'); t.image('2_K2.png')

    # 3. « Je le rajoute » : photo du total, une seule version comptée
    p.click('[data-rajoute="A904"]'); p.wait_for_timeout(150); t.vu(); txt = t.texte('.mg-cours'); t.image('3_rajout_herbe.png')
    note('Ajoute 210 kg, sans remettre à zéro' in txt and 'La balance montrait 460' in txt and 'elle doit montrer 670' in txt and t.cur() == HERBE, f'3. consigne de rajout : {txt[:160]!r}')
    note(t.photo_complement(670) and t.nets()[HERBE] == 4210 and t.nets()[SOJA] == 460, f'3. photo 670 : herbe 4 000 + 210 = 4 210, soja intact ({t.nets()[:5]})')
    note(t.rc() and list(t.rajouts()) == ['A903'], f'3. il reste le minéral à rajouter : l\'écran revient ({t.rc() and t.rajouts()})')
    p.click('[data-rajoute="A903"]'); p.wait_for_timeout(150); t.vu(); txt = t.texte('.mg-cours')
    note('La balance montrait 670' in txt and 'pas plus de' in txt, f'3. minéral : base = la dernière photo, « pas plus de » affiché ({txt[:200]!r})')
    t.photo_complement(680); c = t.de('melangeuse.corriger')
    note(t.nets()[MIN] == 210 and len(t.pesees()) == 5 and len(c) == 2 and [(x['ordre'], x['n'], x['net']) for x in c] == [(4, 1, 4210), (3, 1, 210)] and all(x['photo'] for x in c), f"3. une correction par complément, avec sa photo ({[(x['ordre'], x['n'], x['net']) for x in c]})")
    note(not t.rc(), f"3. plus rien à rajouter : l'écran ne revient pas ({t.texte('.rc')[:100]!r})")
    cib = t.cibles(); note(cib[BAS:] == [3370, 1370] and t.cur() == BAS, f'3. la liste porte les nouveaux kilos {cib[BAS:]}, prochain : maïs du bas')
    note('tare' in t.texte('.mg-cours').lower(), '3. après un complément, l\'aliment suivant redemande la tare')
    t.peser(3370); t.peser(1370); t.melange()
    total = 500 + 400 + 210 + 4210 + 460 + 3370 + 1370
    nord = int(p.input_value('#mg-nord')); sud = int(p.input_value('#mg-sud'))
    note((nord, sud) == (round(total * .35 / 50) * 50, total - round(total * .35 / 50) * 50), f'5. nord / sud déjà remplis, 35 / 65 à 50 kg près de {total} : {nord} / {sud}'); t.image('5_nord_sud.png')
    p.fill('#mg-nord', '4000'); note(p.input_value('#mg-sud') == str(total - 4000), '5. nord changé : sud suit')
    p.fill('#mg-sud', '6500'); note(p.input_value('#mg-nord') == str(total - 6500), '5. sud changé : nord suit')
    f = t.terminer(); note((f['nordKg'], f['sudKg']) == (total - 6500, 6500), f"5. envoyé : {f['nordKg']} / {f['sudKg']}")
    b = base(t); d = b['derniers']; fin = b['fin']
    note(not b['refus'], f"3/5. le vrai serveur accepte tout {b['refus'][:2]}")
    note([float(l['pese_net_kg']) for l in d] == [500, 400, 210, 4210, 460, 3370, 1370], f"3. base : une version comptée par aliment, bons poids ({[l['pese_net_kg'] for l in d]})")
    note(float(fin.get('pese_net_kg', 0)) == total and (fin.get('kg_nord'), fin.get('kg_sud')) == (str(total - 6500), '6500'), f"5. Chargements, ligne fin : total {fin.get('pese_net_kg')}, nord {fin.get('kg_nord')}, sud {fin.get('kg_sud')}")
    note([l['origine_norme'] for l in d] == ['pesé'] * 7 and fin.get('origine_norme') == 'pesé', f"5. origine_norme « pesé » (photo lue) partout ({[l['origine_norme'] for l in d]}, fin {fin.get('origine_norme')})")
    note([float(l['cible_depart_kg'] or -1) for l in d] == KG, f"5. cible_depart_kg = le plan avant recalcul ({[l['cible_depart_kg'] for l in d]})")
    note([float(l['ms_figee_pct'] or -1) for l in d] == [a[3] for a in ALIM], f"5. ms_figee_pct sur chaque aliment ({[l['ms_figee_pct'] for l in d]})")
    note(abs(sum(float(l['kg_brut_charge']) for l in b['conso']) - total) < 1, f"3. Consommations du jour : {sum(float(l['kg_brut_charge'] or 0) for l in b['conso'])} kg, pas de double compte")
    note(not t.de('messages.envoyer') and not t.err, f'3. aucun message à Kevin, aucune erreur de page {t.err[:2]}')


def rajout_tout(T):
    """les quatre rajouts de K3 l'un après l'autre (balance de 5 en 5), puis en lecture « total »"""
    for lecture in ('net', 'total'):
        t = T(reglages={'melangeuse.lecture': lecture}); p = t.p; t.commencer()
        cumul = lecture == 'total'; faits = [500, 400, 200, 4000, 460]; s = 0
        for k in faits: s += k; t.peser(s if cumul else k)
        balance = s if cumul else 460
        ajout = {'A901': 50, 'A902': 40, 'A903': 20, 'A904': 390}; vus = []
        for _ in range(8):
            if not t.rc() or not t.rajouts(): break
            code = next(iter(t.rajouts())); vus.append(code)
            if code not in ajout: break
            p.click(f'[data-rajoute="{code}"]'); p.wait_for_timeout(120)
            txt = t.texte('.mg-cours'); balance += ajout[code]
            note(f'La balance montrait {balance - ajout[code]:,}'.replace(',', '\u202f').replace('\u202f', ' ') in txt, f'3 ({lecture}). {code} : la consigne part du chiffre que la balance montre ({balance - ajout[code]}) : {txt[60:200]!r}')
            t.photo_complement(balance)
        note(vus == ['A901', 'A902', 'A903', 'A904'] and not (t.rc() and t.rajouts()), f'3 ({lecture}). quatre rajouts puis plus rien, pas de boucle ({vus})')
        note(t.nets()[:5] == [550, 440, 220, 4390, 460], f'3 ({lecture}). poids par aliment {t.nets()[:5]}')
        if t.rc(): t.continuer()
        m = moteur([('A901', 550), ('A902', 440), ('A903', 220), ('A904', 4390), ('A905', 460)])
        att = {x['code']: x['aCharger'] for x in m['lignes']}
        note(t.cibles()[BAS:] == [att['A906'], att['A907']], f"3 ({lecture}). maïs restants = moteur {[att['A906'], att['A907']]} ({t.cibles()[BAS:]})")
        note(not t.err, f'3 ({lecture}). aucune erreur {t.err[:2]}')


def refuse_apres(T):
    """« Je ne peux plus en rajouter » depuis la pesée rouverte ; « Retour » ; complément retrouvé en touchant l'aliment"""
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200, 4000, 460)
    p.click('[data-rajoute="A901"]'); p.wait_for_timeout(120); p.click('#mg-plus'); p.wait_for_timeout(150); t.vu()
    note(t.rc() and 'A901' not in t.rajouts() and t.ch().get('nonCompletables') == ['A901'] and t.nets()[FOIN] == 500, f"3. « Je ne peux plus » : foin retiré, gardé, poids intact ({t.rc() and t.rajouts()})")
    p.click('[data-rajoute="A902"]'); p.wait_for_timeout(120); p.click('#mg-rajretour'); p.wait_for_timeout(150)
    note(t.rc() and 'A902' in t.rajouts() and t.nets()[ORGE] == 400 and not t.de('melangeuse.corriger'), '3. « Retour » : rien n\'est parti, l\'écran revient')
    t.continuer(); note(not t.rc() and 'À rajouter' in t.texte('#mg-recalc'), f"3. « J'ai compris » : le rappel reste en haut ({t.texte('#mg-recalc')!r})")
    p.click(f'.mg-liste [data-ligne="{HERBE}"] .mg-al'); p.wait_for_timeout(100)
    note(p.locator('#mg-corrajout').count() == 1, f"3. toucher l'aliment : le bouton « Rajouter » est là ({t.texte('#mg-action')[:100]!r})")


# ------------------------------------------------------------------ 4 minéral, stocks
def mineral(T):
    p10 = copy.deepcopy(PLAN); p10['tournees'][0]['plafondMax'] = 10000      # pas de place pour diluer
    t = T(plan=p10); p = t.p
    note('Minéral : pas plus de 210 kg' in t.texte('#mg-depart'), f"4. avant de commencer : « pas plus de 210 kg » ({t.texte('#mg-depart')!r})")
    t.commencer(); t.charger_(500, 400); note('pas plus de 210 kg' in t.texte('.mg-cours'), f"4. pendant la pesée du minéral aussi")
    t.peser(220); x = t.texte('.rc-mineral')
    note('Minéral : 20 kg de trop (+ 10 %)' in x and '0,10 kg par vache' in x and 'N’en rajoute pas' in x, f'4. 220 pour 200 : bandeau rouge ({x!r})')
    if x:
        b = p.locator('.rc-mineral').bounding_box(); c = p.locator('.rc-mineral').evaluate('e => getComputedStyle(e).backgroundColor'); r, g, bl = [int(v) for v in re.findall(r'\d+', c)[:3]]
        note(r > 130 and g < 80 and bl < 80 and b['y'] < p.locator('.rc-phrase').bounding_box()['y'], f'4. rouge ({c}) et seul en haut')
    t.image('4_mineral_rouge.png')
    p1001 = copy.deepcopy(PLAN); p1001['tournees'][0]['plafondMax'] = 10010      # la place juste pour les 10 kg de plus
    t = T(plan=p1001); t.commencer(); t.charger_(500, 400, 210)
    note(t.p.locator('.rc-mineral').count() == 0 and not t.rc(), f"4. 210 pour 200 (+ 5 % juste) : rien (bandeau {t.texte('.rc-mineral')!r}, écran {t.texte('.rc')[:250]!r}, info {t.texte('#mg-info')!r}, {t.cibles()})")
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400); t.p.click(f'.mg-liste [data-ligne="{HERBE}"] .mg-al'); t.peser(4400)
    if t.rc(): t.continuer()
    p.click(f'.mg-liste [data-ligne="{MIN}"] .mg-al'); p.wait_for_timeout(150); x = t.texte('.mg-cours .mg-minmax'); t.image('4_pas_plus_apres_recalcul.png')
    note('pas plus de 230 kg' in x and t.texte('.mg-kg') == '220 kg', f"4. décision 25 (01/01/2027, remplace la lecture 3 du contrat) : « pas plus de » = cible montrée au moment de charger (220, recalculée) + 5 %, arrondi en dessous = 230 (cible affichée {t.texte('.mg-kg')!r}, {x!r})")
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 220); r = t.rc() and t.rajouts(); red = t.texte('.rc-mineral'); t.image('4_mineral_11000.png')
    note(t.rc(), f'4. plafond 11 000, 220 pour 200 : écran ouvert (rajouts {r}, bandeau {red!r} : contrat = rouge seulement contre la cible recalculée)')


def stock(T):
    # soja court : 360 pour 400
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200, 4000, 360)
    note(t.rc() and list(t.rajouts()) == ['A905'], f'4. soja 360 : on propose d\'abord de compléter ({t.rc() and t.rajouts()})')
    t.plus('A905'); txt = t.texte('.rc')
    note(not t.rajouts() and t.apres() == {'A906': 3200, 'A907': 1300} and 'Soja inventé : 40 kg en moins · 0,20 kg par vache' in txt and t.total_rc() == 9960, f"4. K4 : autres gardés, manque 40 kg, total 9 960 ({t.apres()}, {t.total_rc()}, {t.texte('.rc-ecart')!r})")
    # maïs du bas trop court : le maïs du haut compense (K5)
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200, 4000, 400, 3000)
    if t.rc() and 'A906' in t.rajouts(): t.plus('A906')
    note(t.rc() and t.apres() == {'A907': 1475} and t.total_rc() == 9975, f'4. K5 : maïs du bas 3 000 → maïs du haut 1 475, total 9 975 ({t.rc() and (t.apres(), t.total_rc(), t.rajouts())})'); t.image('4_compense.png')
    if t.rc(): t.continuer()
    note(t.cibles()[HAUT] == 1475, f'4. la liste : maïs du haut {t.cibles()[HAUT]}')
    # « Je n'ai plus assez de… » (écran ouvert par le minéral, plafond 10 000) : K7
    p10 = copy.deepcopy(PLAN); p10['tournees'][0]['plafondMax'] = 10000
    t = T(plan=p10); p = t.p; t.commencer(); t.charger_(500, 400, 220); t.stock('A906', 2600)
    def att(**o): return {x['code']: x['aCharger'] for x in moteur([('A901', 500), ('A902', 400), ('A903', 220)], plafondMax=10000, **o)['lignes'] if x['aCharger']}
    note(t.apres() == att(stocks={'A906': 2600}), f"4. stock de maïs du bas 2 600 : le maïs du haut compense, comme le moteur ({t.apres()})")
    t.stock('A905', 360); note(t.apres() == att(stocks={'A906': 2600, 'A905': 360}), f'4. puis soja 360 : comme le moteur ({t.apres()})')
    p.click('[data-stock-ouvrir]'); p.click('[data-stock="A907"]'); p.fill('#rc-kg', 'mille'); p.click('[data-stock-ok]'); note('Tape les kg' in t.texte('.rc-msg'), '4. stock illisible : dit, rien ne change')
    note(not t.err, f'4. aucune erreur de page {t.err[:2]}')


def gros(T):
    """très gros excès, et aliment pas chargé : jamais « Appelle Kevin », jamais de message, jamais de report"""
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200); t.peser(6000); txt = t.texte('#mg-action'); t.image('9_gros_exces.png')
    note(t.rc() and 'kg par vache' in txt and t.total_rc() <= 11000.5 and not INTERDITS.search(txt), f'9. herbe 6 000 pour 4 000 : recalcul sous 11 000, excès en kg par vache ({t.rc() and t.total_rc()})')
    t.continuer(); t.peser(t.cibles()[SOJA]); note(not t.de('messages.envoyer'), '9. aucun message à Kevin')
    # qui charge le nouveau poids montré n'a rien fait de travers : l'écran suivant ne le lui reproche pas
    t = T(); p = t.p; t.commencer(); t.charger_(500, 480); t.continuer(); m = t.cibles()[MIN]; t.peser(m); t.peser(3000); x = t.texte('.rc-phrase'); t.image('9_phrase.png')
    note(t.rc() and 'Minéral' not in x, f'9. minéral chargé au poids montré ({m:g}), puis herbe trop court : la phrase ne cite pas le minéral ({x!r})')
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400); p.click('#mg-zero'); p.wait_for_timeout(300); t.vu()
    note(t.ch()['lignes'][MIN]['net'] == 0 and t.rc() and 'Minéral' in t.texte('.rc'), f"9. minéral « pas chargé » : dit à l'écran ({t.texte('.rc')[:160]!r})"); note(not t.err, f'9. aucune erreur {t.err[:2]}')


def juste_apres(T):
    """après « J'ai compris », les aliments chargés juste ne rouvrent pas l'écran (arrondis de balance) ; un nouveau trop l'ouvre toujours"""
    plan = copy.deepcopy(PLAN)
    for l, k in zip(plan['tournees'][0]['lignes'], (450, 195, 293, 2842, 676, 3008, 2596)): l['cible'] = k
    for trop in (False, True):
        t = T(plan=plan); p = t.p; t.commencer(); t.charger_(450, 195, 295, 2955); note(t.rc(), 'D1. herbe + 4 % : l\'écran s\'ouvre'); t.continuer()
        if trop:
            t.peser(round(t.cibles()[SOJA] * 1.15 / 5) * 5); note(t.rc(), 'D1. puis soja + 15 % : l\'écran se rouvre'); continue
        rouverts = []
        for i in (SOJA, BAS, HAUT):
            c = t.cibles()[i]; t.peser(5 * round(c / 5))
            if t.rc(): rouverts.append(i); t.continuer()
        note(not rouverts, f'D1. les trois suivants chargés juste : l\'écran ne se rouvre pas ({rouverts})')
        note(not t.err, f'D1. aucune erreur de page {t.err[:2]}')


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
    p.fill('#mg-autre', '0'); note((p.input_value('#mg-nord'), p.input_value('#mg-sud')) == ('3500', '6500'), f"5. rien pour le box 3 : 3 500 / 6 500 ({p.input_value('#mg-nord')} / {p.input_value('#mg-sud')})")
    cmd = copy.deepcopy(PLAN); cmd['tournees'][0]['commande'] = {'id': 'CMD1', 'nordKg': 3000, 'sudKg': 7000}
    t = T(plan=cmd); p = t.p; t.commencer(); t.charger_(*KG); p.click('#mg-melok'); p.wait_for_selector('#mg-nord')
    note((p.input_value('#mg-nord'), p.input_value('#mg-sud')) == ('3000', '7000'), f"5. commande de Kevin : 3 000 / 7 000 gardés ({p.input_value('#mg-nord')} / {p.input_value('#mg-sud')})")


# ------------------------------------------------------------------ 7
def coupure(T):
    t = T(); p = t.p; t.commencer(); t.charger_(500, 400, 200); t.coupe = True; t.charger_(4000, 460)
    avant = t.tel_quel(); t.ouvrir(1); p.wait_for_timeout(300); t.vu()
    note(t.rc() and t.tel_quel() == avant, '7. réseau coupé, appli tuée sur le recalcul : même écran, mêmes poids')
    t.plus('A901'); avant = t.tel_quel(); t.ouvrir(2); p.wait_for_timeout(300)
    note(t.rc() and t.tel_quel() == avant and t.ch()['nonCompletables'] == ['A901'], '7. tuée après « On ne peut plus » : gardé')
    p.click('[data-rajoute="A904"]'); p.wait_for_timeout(150); avant = t.texte('.mg-cours .mg-ct'); t.ouvrir(3); p.wait_for_timeout(300)
    apres = t.texte('.mg-cours .mg-ct'); note(t.cur() == HERBE and apres == avant and 'La balance montrait 460' in apres, f'7. tuée pendant le rajout : même consigne ({apres[:120]!r})')
    att = t.ch()['raj']['kg']; t.lire(460 + att, delai=60000); t.photo(); t.attendre_lu('Je lis'); t.ouvrir(4); p.wait_for_timeout(1500)
    for _ in range(20):
        if p.locator('#mg-bon').is_visible(): p.click('#mg-bon'); break
        p.wait_for_timeout(100)
    t.attendre(lambda: t.ch()['lignes'][HERBE]['net'] != 4000)
    if t.nets()[HERBE] == 4000: t.photo_complement(460 + att)
    note(t.nets()[HERBE] == 4000 + att, f'7. tuée pendant la lecture de la photo du rajout : herbe {t.nets()[HERBE]} (attendu {4000 + att})')
    for _ in range(4):
        if not t.rc(): break
        t.continuer()
    for i in (BAS, HAUT): t.peser(t.cibles()[i])
    t.melange(); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv'); final = t.nets()
    t.coupe = False; t.ouvrir(5); t.attendre(lambda: not t.file(), 8000)
    b = base(t); note(t.file() == [] and not b['refus'] and [float(l['pese_net_kg']) for l in b['derniers']] == final and float(b['fin']['pese_net_kg']) == sum(final), f"7. réseau revenu : tout est dans la base ({[l['pese_net_kg'] for l in b['derniers']]} pour {final})")
    note(not t.err, f'7. aucune erreur de page {t.err[:2]}')


def ancienne_version(T):
    for nom, kg in (('sans écart', (500, 400)), ('avec l\'ancien écran « trop » ouvert', (500, 480))):
        t = T(ancien=True); p = t.p; t.commencer()
        for k in kg: t.garder(k)
        p.wait_for_timeout(200); t.ancien = False; t.ouvrir(1); p.wait_for_timeout(500); t.vu(); txt = t.texte('#mg-action'); t.image(f'7_ancienne_{len(t.pesees())}_{kg[1]}.png')
        note(t.nets()[:2] == list(kg), f'7. commencé avant la mise à jour ({nom}) : poids gardés {t.nets()[:2]}')
        note(not INTERDITS.search(txt), f'7. ({nom}) : pas d\'ancien texte à l\'écran ({txt[:100]!r})')
        for _ in range(3):
            if t.rc(): t.continuer()
            elif p.locator('#mg-compris').count(): p.click('#mg-compris')
        note(t.cur() == MIN, f'7. ({nom}) : on continue au minéral ({t.cur()})')
        while t.cur() >= 0 and not p.locator('#mg-melok').count():
            t.peser(t.cibles()[t.cur()])
            if t.rc(): t.continuer()
        t.melange(); f = t.terminer(); b = base(t)
        note(not b['refus'] and len(b['derniers']) == 7 and float(b['fin']['pese_net_kg']) == sum(l['net'] for l in f['lignes']), f"7. ({nom}) : terminé, {b['fin'].get('pese_net_kg')} kg dans la base")
        note(not t.err, f'7. aucune erreur de page {t.err[:2]}')


def mots(T):
    mauvais = [(a, INTERDITS.search(x).group(0), x[max(0, INTERDITS.search(x).start() - 60):INTERDITS.search(x).end() + 40]) for a, x in VUS if INTERDITS.search(x)]
    note(len(VUS) > 50 and not mauvais, f'8. {len(VUS)} écrans relus : ni « Appelle Kevin », ni « mélangeuse suivante », ni « demain » {mauvais[:3]}')


PARTIES = [normal, soja, rajout_tout, refuse_apres, mineral, stock, gros, kevin_photo, box3, coupure, ancienne_version, juste_apres, mots]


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
