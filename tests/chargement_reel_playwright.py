"""Lot 1 – LE CHARGEMENT RÉEL (390 × 844, lecteur de photo imité, ration INVENTÉE).
   Écran : vrai socle, API imitée (classe Tel de pesee_v063_playwright.py). Versions (11 et 12) : les VRAIS .gs sur les faux services Google.
   CHROME=… python3 tests/chargement_reel_playwright.py [captures] ; SEULEMENT=reel,foin,second,sans_baisse,retour,mineral,plafond,ordre,autres,reglage,coupure,versions,mixte
   Rien n'est lu dans le code du lot : les attentes viennent des décisions de Kevin et du contrat (§ 5, § 8, § 10).
   0.7.3 : « Terminé » dans la minute demande « C'est vraiment fini ? » : l'essai répond Oui (l'essai était rouge avant la 0.7.4).
   0.7.4 : le départ se fait par le gros bouton (l'ancienne version servie en 11 et 12 garde « Commencer ») ; « Changer l'ordre » n'est plus chez le chauffeur :
   la partie 7 « avant de charger » est jouée avec Kevin (« Détail du jour »)."""
import copy, http.server, io, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, threading, traceback, urllib.request, urllib.parse
ICI = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ICI))
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/chargement_reel'); CAPT.mkdir(parents=True, exist_ok=True)
sys.argv = [sys.argv[0], str(CAPT)]
from pesee_v063_playwright import Tel, LECTEUR, API, lisse, note, ok, ko   # noqa: E402
import mel_ecrans as mel
from test_socle import serveur, Calme   # noqa: E402
from playwright.sync_api import sync_playwright   # noqa: E402

RACINE = ICI.parent
NAV = BASE = None
TELS = []
CLE_REGLAGE = 'melangeuse.consignes_chargement'

# ---------- ration INVENTÉE du contrat § 8 : l'ordre du premier chargement réel ----------
FOIN, ORGE, SOJA, HERBE, MINE, SILO, PLEMY = range(7)
NOMS = ['Foin broyé', 'Orge-farine de maïs', 'Dual Soy', 'Herbe silo 2', 'Minéral 1700 N', 'Maïs silo 4', 'Maïs Plémy']
KG = [400, 400, 400, 4000, 200, 3300, 1300]
MS = [85, 88, 88, 30, 95, 35, 40]
CONSIGNES = ['Programme 1 · mélanger ON', 'Programme 2 · mélanger ON', 'Programme 2 · mélanger ON', 'Programme 1 · mélanger ON', 'Mélanger OFF', 'Programme 1 · mélanger ON', 'Programme 1 · mélanger ON']


def lignes(plemy_max=None):
    L = [{'code': f'T{i + 1}', 'aliment': NOMS[i], 'cible': KG[i], 'ms': MS[i]} for i in range(7)]
    L[SILO]['compensePar'] = 'T7'; L[PLEMY]['compensePar'] = 'T6'
    if plemy_max: L[PLEMY]['maxBrut'] = plemy_max
    return L


def plan(L=None, **t):
    tour = dict({'id': 'VL', 'titre': 'Vaches laitières', 'court': 'VL', 'lots': ['VL_BREHAND'], 'jours': 1, 'animaux': 200, 'repartition': {'VL_BREHAND': 1}, 'calcul': 'appli',
                 'plafond': 10000, 'plafondMax': 11000, 'brutVache': 50, 'lignes': L if L is not None else lignes()}, **t)
    return {'tournees': [tour], 'validation': {'etat': 'auto'}, 'refus': {}, 'faits': {}, 'bouses': {'VL_BREHAND': {'niveau': 'normales', 'prenom': 'Tom', 'heure': '06:00'}}, 'chauffeur': 'Matteo',
            'personnes': [], 'ms': {'jours': '1,4', 'fourrages': [], 'faites': {}}, 'ration': []}


def reglage(**changes):
    """le réglage du contrat § 1, avec des changements : reglage(orge={'moins': 25}, baisseDansEcart=False)"""
    r = {'v': 1, 'retourKg': 50, 'partMaxPct': 20, 'aliments': [
        {'id': 'foin', 'consigne': CONSIGNES[0], 'moins': 15, 'plus': 25}, {'id': 'orge', 'consigne': CONSIGNES[1], 'moins': 20, 'plus': 20},
        {'id': 'mineral', 'consigne': 'Mélanger OFF', 'moins': 20, 'plusPct': 2}, {'id': 'herbe', 'consigne': CONSIGNES[3], 'moins': 100, 'plus': 100},
        {'id': 'soja', 'consigne': CONSIGNES[2], 'moins': 20, 'plus': 20}, {'id': 'mais', 'consigne': CONSIGNES[5], 'moins': 150, 'plus': 150}]}
    for k, v in changes.items():
        a = next((x for x in r['aliments'] if x['id'] == k), None)
        if a is None: r[k] = v
        else: a.update(v)
    return json.dumps(r, ensure_ascii=False)


# ---------- le téléphone ----------
class Nav:
    """le navigateur, avec nos routes posées APRÈS celles de Tel (elles passent donc devant)"""
    def __init__(self, t): self.t = t
    def new_context(self, **kw):
        c = NAV.new_context(**kw); neuve = c.new_page

        def page():
            c.route(API + '**', self.t.devant)
            return neuve()
        c.new_page = page
        return c


class T(Tel):
    def __init__(self, p=None, regl=None, base=None, serveur_gs=None, cle=None, prenom='Matteo', role='chauffeur'):
        self.regl = {'acces.semaine_test': 'non', 'melangeuse.temps_melange_min': '0'}
        if regl: self.regl[CLE_REGLAGE] = regl
        self.gs, self.cle_gs, self.refus_gs, self.mauvais, self.appli = serveur_gs, cle, [], [], None
        self.profil = {'utilisateur': {'prenom': prenom, 'role': role}, 'droits': {}, 'reglages': self.regl, 'personnes': []}
        super().__init__(Nav(self), base or BASE, plan=p or plan(), prenom=prenom, role=role)
        TELS.append(self)
        if not self.gs: self.regler()
        self.p.evaluate("window.__touchers = 0")

    def devant(self, route):
        if self.coupe: return route.abort()
        d = json.loads(route.request.post_data or '{}'); a = d.get('action')

        def rendre(r): route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))
        if self.gs:
            self.appels.append(d)
            if a in ('melangeuse.lire', 'melangeuse.controler'):
                return rendre({'ok': True, 'nombre': self.dernier, 'complet': True, 'negatif': False, 'relues': 0, 'desaccords': []})
            envoi = {k: v for k, v in d.items() if k != 'jeton'}; envoi['_cle'] = envoi['cle'] = self.cle_gs
            r = self.gs.post(envoi)
            if not r.get('ok'): self.refus_gs.append((a, r.get('erreur')))
            return rendre(r)
        if a == 'socle.demarrer':
            self.appels.append(d); return rendre(dict(self.profil, ok=True, version=self.version))
        if a == 'melangeuse.ordre':      # le serveur garde l'ordre : le plan suivant le suit
            cles = [str(x) for x in d.get('ordre', [])]
            for t in self.plan['tournees']:
                t['lignes'].sort(key=lambda l: cles.index(l['code']) if l['code'] in cles else 99)
        route.fallback()

    def regler(self, regl=None):
        if regl: self.regl[CLE_REGLAGE] = regl
        self.p.evaluate('p => localStorage.setItem("arvorik_profil", p)', json.dumps(self.profil))
        self.ouvrir('r')

    def commencer(self):
        if self.base_neuve(): return super().commencer()
        self.p.click('#mg-go'); self.p.wait_for_selector('#mg-val', state='attached')   # la version d'avant, sans les gros boutons

    def compter(self):
        self.p.evaluate("window.__touchers = 0; if (!window.__ecoute) { window.__ecoute = true; document.addEventListener('click', e => { if (e.isTrusted) window.__touchers++; }, true); }")

    def touchers(self): return self.p.evaluate('window.__touchers')
    def base_neuve(self):      # l'écran servi est-il celui du lot (pas la version en ligne) ?
        return not isinstance(self.appli, Appli) or self.appli.dossier == str(RACINE)

    def plan_gs_appli(self):
        return any(l.get('compensePar') for l in self.ch()['t']['lignes'])

    def ch(self): return self.p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03') || 'null')") or {}
    def ev(self): return self.ch().get('ev') or 0
    def alim(self): return lisse(self.p.locator('.mg-alim').first.inner_text()) if self.p.locator('.mg-alim').count() else ''
    def ecran(self): return lisse(self.p.inner_text('body'))
    def action(self): return lisse(self.p.inner_text('#mg-action')) if self.p.locator('#mg-action').count() else ''

    def cible(self):
        return nombre(self.p.locator('.mg-kg').first.inner_text())

    def grille(self):
        """[(cible montrée, pesé ou None)] dans l'ordre de la liste, lus à l'écran"""
        x = self.p.evaluate("""() => { const g = document.querySelector('.mg-mode .mg-grille') || document.querySelector('.mg-grille'), r = {};
          g.querySelectorAll('[data-ligne]').forEach(e => (r[e.dataset.ligne] = r[e.dataset.ligne] || []).push(e.textContent));
          return Object.keys(r).sort((a, b) => a - b).map(k => [r[k][2], r[k][3]]); }""")
        return [(nombre(c), nombre(p) if '✔' in p else None) for c, p in x]

    def total(self): return sum(p if p is not None else c for c, p in self.grille())
    def reste(self, depuis=1): return [c if p is None else None for c, p in self.grille()][depuis:]

    def question(self):
        return bool(self.p.locator('#mg-bon, [data-manque]').count() or self.p.get_by_role('button', name=re.compile(r"^(Je garde|J.ai retiré|Je continue|Je complète|C.est bon)")).count())

    def surveiller(self):
        x = self.ecran()
        if 'Appelle Kevin' in x: self.mauvais.append('« Appelle Kevin » à l\'écran')
        w = self.p.evaluate("Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('.mg-mode')].map(e => e.scrollWidth))")
        if w > 390: self.mauvais.append(f'défilement de côté ({w} px, {self.alim()})')

    def peser(self, n=None):
        """photo d'un poids : rend 'garde' (rien demandé) ou 'question'"""
        if n is None: n = self.cible()
        e0 = self.ev(); self.lire(n); self.photo()
        self.attendre(lambda: self.ev() > e0 or self.question(), 7000)
        self.p.wait_for_timeout(200); self.surveiller()
        if self.ev() > e0: return 'garde'
        return 'question' if self.question() else 'rien'

    def repondre(self, motif, attendre_pesee=True):
        e0 = self.ev()
        self.p.get_by_role('button', name=re.compile(motif)).first.click()
        if attendre_pesee: self.attendre(lambda: self.ev() > e0, 5000)
        self.p.wait_for_timeout(250); self.surveiller()
        return self.ev() > e0

    def accepter(self):
        """garde le poids affiché, quel que soit le bouton"""
        return self.repondre(r"^(Je garde|C.est bon|Je continue)") if self.question() else True

    def fermer_ecran(self, dire=True):
        """un écran ouvert tout seul (recalcul, « trop chargé ») : le noter, puis le fermer pour continuer"""
        b = self.p.locator('#mg-compris').or_(self.p.get_by_role('button', name=re.compile(r'^J.ai compris')))
        if not self.p.locator('#mg-val').count() and b.count():
            if dire: note(False, f'   un écran s\'est ouvert tout seul : « {self.action()[:100]} »')
            b.first.click(); self.p.wait_for_timeout(500)

    def juste(self, n=1, extra=0):
        for _ in range(n):
            self.fermer_ecran()
            nom, c = self.alim(), self.cible()
            r = self.peser(c + extra)
            if r != 'garde':
                note(False, f'   (préparation) {nom} chargé {c + extra} pour {c} : question inattendue « {self.action()[:120]} »'); self.accepter()

    def toucher_ligne(self, i):
        self.p.locator(f'.mg-grille [data-ligne="{i}"] .mg-al').first.click(); self.p.wait_for_timeout(400); self.surveiller()


def nombre(t):
    s = re.sub(r'[^\d,.-]', '', str(t).split('✔')[-1].split('lu')[0].split('tapé')[0])
    if not s: return 0
    x = float(s.replace(',', '.'))
    return int(x) if x == int(x) else x


def neuf(**kw):
    t = T(**kw); t.commencer(); t.compter(); return t


def consigne_juste(t, i, ou):
    p = t.p
    x = p.evaluate("""() => { const c = document.querySelector('#mg-action .mg-consigne') || document.querySelector('.mg-consigne'), a = document.querySelector('#mg-action .mg-alim'), k = document.querySelector('#mg-action .mg-kg');
      if (!c) return null; const s = getComputedStyle(c);
      return {texte: c.textContent, n: document.querySelectorAll('.mg-consigne').length, bord: parseFloat(s.borderTopWidth) > 0 && s.borderTopStyle !== 'none', couleur: s.color, fond: s.backgroundColor, autour: a && getComputedStyle(a.closest('.mg-cours')).backgroundColor,
              alim: a && getComputedStyle(a).color, taille: parseFloat(s.fontSize), sous: k ? c.getBoundingClientRect().top >= k.getBoundingClientRect().bottom - 2 : false}; }""")
    attendu = CONSIGNES[i] if i is not None else None
    if attendu is None: return note(x is None, f'2. {ou} : aucune consigne (lu : {x and x["texte"]!r})')
    if x is None: return note(False, f'2. {ou} : consigne « {attendu} » absente')
    note(lisse(x['texte']) == attendu and x['n'] == 1, f'2. {ou} : consigne {lisse(x["texte"])!r} (attendu {attendu!r})')
    note(x['bord'] and (x['couleur'] != x['alim'] or x['fond'] not in ('rgba(0, 0, 0, 0)', x['autour'])) and x['taille'] >= 20 and x['sous'], f'2. {ou} : encadrée, autre couleur, ≥ 20 px, sous les kilos ({x["bord"]}, {x["couleur"]}/{x["alim"]}, {x["taille"]} px, sous={x["sous"]})')


def bilan(t, quoi):
    note(not t.mauvais, f'{quoi} : ni « Appelle Kevin » ni défilement de côté {t.mauvais[:3]}')
    note(not t.err, f'{quoi} : aucune erreur de page {t.err[:3]}')


def reste_est(t, attendu, total, quoi, depuis=1):
    lu = t.reste(depuis)
    a, b = [x for x in lu], list(attendu)
    note(a == b, f'{quoi} : reste à charger {a} (attendu {b})')
    if total is not None: note(t.total() == total, f'{quoi} : total lu {t.total()} kg (attendu {total})')


def finir(t):
    p = t.p
    t.fermer_ecran()
    p.click('#mg-melok'); p.click('[data-auge=vide]'); mel.guide(p); mel.terminer(p); p.wait_for_selector('#mg-suiv')


def pesees(t): return [d for d in t.appels if d.get('action') == 'melangeuse.pesee']


# ---------- 1 et 2 : le chargement réel ----------
def reel():
    t = T(); t.compter(); t.commencer()
    ecarts = [-10, +10, -15, +60, +3, -100, +80]
    for i, d in enumerate(ecarts):
        t.fermer_ecran()
        note(NOMS[i] in t.alim(), f'1. aliment {i + 1} proposé : {t.alim()!r} (attendu {NOMS[i]})')
        consigne_juste(t, i, NOMS[i]); t.image(f'1_{i + 1}.png')
        if i == MINE:
            c = t.cible(); note(f'Pas plus de {int(c * 1.02)} kg' in t.action(), f'5. « Pas plus de {int(c * 1.02)} kg » sous le minéral ({t.action()[:160]!r})')
        r = t.peser(t.cible() + d)
        note(r == 'garde', f'1. {NOMS[i]} {d:+} kg, dans l\'écart : gardé sans question ({r}{"" if r == "garde" else " : " + t.action()[:140]})')
        if r != 'garde': t.accepter()
    finir(t)
    n = t.touchers()
    note(n <= 11, f'1. {n} touchers pour 7 aliments, de « Commencer » à « Terminé » (11 au plus)')
    t.attendre(lambda: any(d.get('action') == 'melangeuse.fin' for d in t.appels))
    P = pesees(t)
    note(len(P) == 7 and [d['ordre'] for d in P] == list(range(1, 8)) and not any(d.get('horsTolerance') for d in P) and not t.dialogues,
         f'1. 7 pesées, aucune hors écart, aucune boîte de question ({[d.get("net") for d in P]}, hors {[d.get("horsTolerance") for d in P]}, {t.dialogues})')
    bilan(t, '1. chargement réel')


# ---------- 3 : foin en premier ----------
def foin():
    plein = KG[1:]
    # dans l'écart
    for n, attendu, total in ((385, [385, 385, 3850, 190, 3175, 1250], 9620), (425, plein, 10025)):
        t = neuf(); r = t.peser(n)
        note(r == 'garde', f'3. foin {n} : gardé sans question ({r} : {t.action()[:120]!r})'); t.accepter()
        reste_est(t, attendu, total, f'3. foin 1er {n}')
        if n == 385: note('Les kilos qui restent ont changé' in t.ecran() and '9 620 kg en tout' in t.ecran(), '3. foin 385 : l\'écran dit que les kilos ont changé, « 9 620 kg en tout »'); t.image('3_385.png')
        if n == 425: note('ont changé' not in t.ecran(), '3. foin 425 : rien de changé, rien de dit')
        bilan(t, f'3. foin {n}')
    # un peu court
    t = neuf(); r = t.peser(384); a = t.action()
    note(r == 'question' and 'Il manque 16 kg' in a and 'Je complète' in a and 'Je continue' in a, f'3. foin 384 : « Il manque 16 kg », deux choix ({a[:160]!r})')
    t.repondre('^Je continue'); reste_est(t, [385, 385, 3840, 190, 3170, 1250], 9604, '3. foin 384 puis « Je continue »'); bilan(t, '3. foin 384')
    # 350 : il doit encore en charger
    t = neuf(); r = t.peser(350); a = t.action()
    note(r == 'question' and 'Il manque 50 kg' in a, f'3. foin 350 : « Il manque 50 kg : complète » ({a[:160]!r})'); t.image('3_350.png')
    t.repondre('^Je complète', False)
    r = t.peser(400)
    note(r == 'garde' and t.grille()[FOIN][1] == 400, f'3. « Je complète », nouvelle photo 400 : gardé ({r}, {t.grille()[FOIN]})')
    reste_est(t, plein, 10000, '3. foin complété à 400'); bilan(t, '3. foin 350 complété')
    # 450 en premier : il faut en décharger
    t = neuf(); r = t.peser(450); a = t.action()
    note(r == 'question' and 'Retire 50 kg' in a and 'Je garde 450' in a and 'Corriger' in a and 'nouvelle photo' in a, f'3. foin 450 en premier : « Retire 50 kg » ({a[:180]!r})'); t.image('3_450.png')
    if r == 'question' and t.p.get_by_role('button', name=re.compile('retiré')).count():
        t.repondre('retiré', False); r = t.peser(400)
        note(r == 'garde' and t.grille()[FOIN][1] == 400, f'3. « J\'ai retiré », photo 400 : gardé ({r}, {t.grille()[FOIN]})'); reste_est(t, plein, 10000, '3. après retrait')
    else: note(False, '3. pas de bouton « J\'ai retiré : nouvelle photo »')
    bilan(t, '3. foin 450 retiré')
    for n, attendu, total, dit in ((450, [440, 440, 4395, 215, 3625, 1430], 10995, ['10 kg de trop', '0,05 kg par vache']), (426, [425, 425, 4260, 210, 3515, 1385], 10646, [])):
        t = neuf(); r = t.peser(n)
        note(r == 'question' and f'Retire {n - 400} kg' in t.action(), f'3. foin {n} : « Retire {n - 400} kg » ({t.action()[:140]!r})')
        t.accepter(); reste_est(t, attendu, total, f'3. foin {n}, « Je garde »')
        if dit: note(all(x in t.ecran() for x in dit), f'3. foin {n} : l\'excès est dit ({dit})'); t.image(f'3_{n}_garde.png')
        bilan(t, f'3. foin {n} gardé')


def second():
    """orge juste, puis le foin : plus le premier aliment dans la cuve"""
    for n, attendu, total, dit in ((385, [395, 3925, 195, 3240, 1275], 9815, []), (425, KG[2:], 10025, []), (426, [415, 4130, 205, 3405, 1340], 10321, ['13 kg de trop', '0,06 kg par vache']),
                                   (450, [425, 4250, 210, 3505, 1380], 10620, ['25 kg de trop', '0,12 kg par vache'])):
        t = neuf(); t.toucher_ligne(ORGE); t.juste()
        if NOMS[FOIN] not in t.alim(): t.toucher_ligne(FOIN)
        r = t.peser(n); a = t.action()
        if n > 425:
            note(r == 'question' and "J'ai lu" in a and 'Retire' not in a, f'3. foin en 2e, {n} : « J\'ai lu », pas de « Retire » ({a[:140]!r})'); t.accepter()
        else:
            note(r == 'garde', f'3. foin en 2e, {n} : gardé sans question ({r} : {a[:100]!r})'); t.accepter()
        lu = t.reste(2); note(lu == attendu and t.total() == total, f'3. foin en 2e, {n} : reste {lu}, total {t.total()} (attendu {attendu}, {total})')
        if dit: note(all(x in t.ecran() for x in dit), f'3. foin en 2e, {n} : excès dit ({dit})')
        bilan(t, f'3. foin en 2e {n}')


def sans_baisse():
    """§ 10 : « baisser le reste même quand l'écart est accepté » décoché"""
    R = reglage(baisseDansEcart=False)
    t = neuf(regl=R); note(t.peser(385) == 'garde', '§10. foin 385, baisse décochée : gardé'); reste_est(t, KG[1:], 9985, '§10. foin 385')
    t = neuf(regl=R); t.peser(384); t.repondre('^Je continue'); reste_est(t, [385, 385, 3840, 190, 3170, 1250], 9604, '§10. foin 384 « Je continue » : hors écart, le reste baisse')
    t = neuf(regl=R); t.toucher_ligne(ORGE); t.juste()
    if NOMS[FOIN] not in t.alim(): t.toucher_ligne(FOIN)
    t.peser(385); lu = t.reste(2); note(lu == KG[2:], f'§10. orge juste puis foin 385 : plan inchangé ({lu})')


# ---------- 4 : 49 ou 50 kg, puis un autre aliment ----------
def retour():
    for n, manque, renvoye in ((351, 49, False), (350, 50, True)):
        t = neuf(); r = t.peser(n)
        note(r == 'question' and f'Il manque {manque} kg' in t.action(), f'4. foin {n} : « Il manque {manque} kg » ({t.action()[:100]!r})')
        t.toucher_ligne(ORGE)
        note(NOMS[ORGE] in t.alim() and t.grille()[FOIN][1] == n, f'4. UN toucher sur l\'orge : elle s\'ouvre, le foin est noté {n} ({t.alim()!r}, {t.grille()[FOIN]})')
        b = t.p.get_by_role('button', name=re.compile('^Compléter'))
        if renvoye:
            note(b.count() == 1 and 'il manque 50 kg' in t.ecran(), f'4. 50 kg de manque : l\'écran renvoie au foin, « Compléter » ({b.count()})'); t.image('4_completer.png')
            note([c for c, p in t.grille()][1:] == KG[1:], f'4. 50 kg : le plan des autres ne bouge pas ({[c for c, p in t.grille()][1:]})')
            if b.count():
                b.first.click(); t.p.wait_for_timeout(400)
                note(NOMS[FOIN] in t.alim(), f'4. « Compléter » rouvre le foin ({t.alim()!r})')
                r = t.peser(t.cible()); note(r == 'garde' and t.grille()[FOIN][1] == 400, f'4. complément : foin à 400 ({r}, {t.grille()[FOIN]})')
        else:
            note(b.count() == 0, '4. 49 kg de manque : pas renvoyé (pas de « Compléter »)')
            lu = [c for c, p in t.grille()][1:]; note(lu == [350, 350, 3510, 175, 2895, 1140], f'4. 49 kg : tout le reste baisse ({lu})')
        bilan(t, f'4. {manque} kg')


# ---------- 5 : minéral ----------
def jusqu_au_mineral(**kw):
    t = neuf(**kw); t.juste(4); note(NOMS[MINE] in t.alim(), f'5. (préparation) on est au minéral ({t.alim()!r})'); return t


def mineral():
    for n, question in ((204, None), (180, None), (205, 'Retire 5 kg au seau'), (179, 'Il manque 21 kg')):
        t = jusqu_au_mineral(); note('Pas plus de 204 kg' in t.action(), f'5. « Pas plus de 204 kg » ({t.action()[:140]!r})'); consigne_juste(t, MINE, 'minéral')
        r = t.peser(n)
        if question is None:
            note(r == 'garde', f'5. minéral {n} : gardé sans question ({r})'); t.accepter(); reste_est(t, KG[5:], 10000 + n - 200, f'5. minéral {n}', 5)
        else:
            note(r == 'question' and question in t.action(), f'5. minéral {n} : « {question} » ({t.action()[:140]!r})'); t.image(f'5_{n}.png')
            if n == 205:
                rouge = t.p.evaluate("""() => [...document.querySelectorAll('#mg-action *')].filter(e => /Retire 5 kg au seau/.test(e.textContent)).some(e => [e, ...e.querySelectorAll('*')].concat(e.parentElement).some(x => {
                    const s = getComputedStyle(x); return [s.color, s.backgroundColor, s.borderTopColor].some(c => { const m = c.match(/\\d+(\\.\\d+)?/g).map(Number); return m[0] > 140 && m[1] < 90 && m[2] < 90 && (m[3] === undefined || m[3] > 0); }); }))""")
                note(rouge, '5. minéral 205 : en rouge')
                t.accepter(); reste_est(t, KG[5:], 10005, '5. minéral 205 gardé', 5)
                note('Minéral' in t.ecran() and "N'en rajoute pas" in t.ecran().replace('’', "'"), '5. « Minéral : 5 kg de trop. N\'en rajoute pas. »')
            else:
                t.repondre('^Je continue'); reste_est(t, KG[5:], 9979, '5. minéral 179', 5)
                note(t.p.get_by_role('button', name=re.compile('^Compléter')).count() == 0, '5. 21 kg de manque : pas de retour au minéral')
        bilan(t, f'5. minéral {n}')
    # minéral juste puis silo 4 : jamais accusé
    for n, plemy_, total, question in ((3600, 1345, 10345, True), (3455, 1325, 10180, True), (3450, 1300, 10150, False)):
        t = jusqu_au_mineral(); t.juste(); r = t.peser(n)
        note((r == 'question') == question, f'5. minéral juste puis silo 4 {n} : {"question" if question else "gardé"} ({r})'); t.accepter()
        lu = t.grille()[PLEMY][0]; note(lu == plemy_ and t.total() == total, f'5. silo 4 {n} : Plémy {lu}, total {t.total()} (attendu {plemy_}, {total})')
        x = t.ecran(); note(not re.search(r'Minéral[^.]{0,20}:\s|trop de minéral|N.en rajoute pas', x, re.I), f'5. silo 4 {n} : AUCUN mot sur le minéral chargé juste')
        bilan(t, f'5. silo 4 {n}')


# ---------- 6 : plafond et limite de Plémy ----------
def plafond():
    for n, attendu, total, dit in ((5000, [200, 3300, 1300], 11000, ['4,55 kg par vache', '11 000 kg au plus']), (5500, [175, 2955, 1165], 10995, ['11 000 kg au plus'])):
        t = neuf(); t.juste(3); r = t.peser(n)
        note(r == 'question' and 'Retire' not in t.action(), f'6. herbe {n} en 4e : pas de « Retire » ({t.action()[:120]!r})'); t.accepter()
        lu = t.reste(4); note(lu == attendu and t.total() == total <= 11000, f'6. herbe {n} : reste {lu}, total {t.total()} (attendu {attendu}, {total})')
        note(all(x in t.ecran() for x in dit), f'6. herbe {n} : c\'est dit ({dit})'); t.image(f'6_herbe_{n}.png'); bilan(t, f'6. herbe {n}')
    t = neuf(p=plan(lignes(plemy_max=6))); t.juste()
    g = [c for c, p in t.grille()]; note(g[PLEMY] == 1185 and g[SILO] == 3430 and t.total() == 10015, f'6. Plémy au plus 6 kg/vache, foin juste : Plémy {g[PLEMY]}, silo 4 {g[SILO]}, total {t.total()} (attendu 1185, 3430, 10015)')
    for _ in range(6):
        t.fermer_ecran()
        if not t.p.locator('#mg-val').count(): break
        t.juste()
    gr = t.grille(); pl = gr[PLEMY][1] or 0; v = t.total() / 50
    note(pl > 0 and pl / v <= 6.06, f'6. tout chargé aux kilos montrés : Plémy {pl} kg, {pl / v:.2f} kg par vache (6 au plus)'); bilan(t, '6. Plémy limité')
    t = neuf(p=plan(lignes(plemy_max=6))); t.toucher_ligne(SILO); t.juste()
    if NOMS[FOIN] not in t.alim(): t.toucher_ligne(FOIN)
    t.juste(); g = [c for c, p in t.grille()]
    note(g[PLEMY] == 1185 and t.total() == 9885 and '115' in t.ecran(), f'6. silo 4 puis foin justes : Plémy {g[PLEMY]}, total {t.total()}, manque de 115 kg dit (attendu 1185, 9885)'); bilan(t, '6. Plémy, silo déjà chargé')


# ---------- 7 : l'ordre ----------
def ordre():
    t = T(prenom='Kevin', role='kevin'); p = t.p; mel.detail(p)
    b = p.locator('#mg-ordre')
    note(b.count() == 1, '7. avant de charger : « Changer l\'ordre »')
    if b.count():
        b.click(); p.click('[data-haut="3"]'); p.click('[data-haut="2"]'); p.click('[data-haut="1"]'); p.click('#mg-ordok'); p.wait_for_timeout(500)
        o = [d for d in t.appels if d.get('action') == 'melangeuse.ordre']
        note(o and o[-1]['ordre'][:2] == ['T4', 'T1'], f'7. l\'ordre part au serveur (herbe en tête) : {o[-1]["ordre"] if o else None}')
        t.ouvrir('o'); t.p.wait_for_timeout(1200); t.commencer(); note(NOMS[HERBE] in t.alim(), f'7. appli rouverte : l\'ordre est gardé, on commence par {t.alim()!r}')
        consigne_juste(t, HERBE, 'herbe en tête'); bilan(t, '7. ordre avant')
    # pendant : un toucher ouvre l'autre aliment
    t = neuf(); t.toucher_ligne(HERBE)
    note(NOMS[HERBE] in t.alim() and t.touchers() == 1, f'7. pendant : UN toucher ouvre l\'herbe ({t.alim()!r}, {t.touchers()} toucher)'); consigne_juste(t, HERBE, 'herbe ouverte au toucher')
    t = neuf(); t.juste(); t.toucher_ligne(HERBE); r = t.peser(4090); note(r == 'garde', f'7. herbe 4090 après le foin : gardée ({r})'); t.accepter()
    for i in (MINE, ORGE, SOJA):
        if NOMS[i] not in t.alim(): t.toucher_ligne(i)
        r = t.peser(t.cible()); note(r == 'garde', f'7. ordre changé, {NOMS[i]} juste : gardé ({r})'); t.accepter()
    g = [c for c, p_ in t.grille()]; note(g[SILO] == 3300 and g[PLEMY] == 1300 and t.total() == 10090, f'7. ordre changé : silo 4 {g[SILO]}, Plémy {g[PLEMY]}, total {t.total()} (attendu 3300, 1300, 10090)'); bilan(t, '7. ordre pendant')


# ---------- 8 : prémix et Maguelo ----------
def autres():
    def tournee(id_, titre, lots, L):
        return plan(L, id=id_, titre=titre, court=titre, lots=lots, calcul='', plafond=None, plafondMax=None, brutVache=None, repartition={lots[0]: 1}, animaux=20)
    L = [{'code': 'P1', 'aliment': 'Foin test', 'cible': 500, 'ms': 88}, {'code': 'P2', 'aliment': 'Paille', 'cible': 200, 'ms': 88}]
    t = neuf(p=tournee('PREMIX', 'Prémix', ['GEN_HANGAR'], L))
    consigne_juste(t, FOIN, 'prémix, foin'); r = t.peser(500); note(r == 'garde', f'8. prémix, foin juste : gardé ({r})'); t.accepter()
    consigne_juste(t, None, 'prémix, paille'); bilan(t, '8. prémix')
    L = [{'code': 'M1', 'aliment': 'Paille', 'cible': 200, 'ms': 88}, {'code': 'M2', 'aliment': 'Concentré taries', 'cible': 100, 'ms': 88}]
    t = neuf(p=tournee('MAGUELO', 'Maguelo', ['TAR_MAGUELO'], L))
    consigne_juste(t, None, 'Maguelo, paille'); t.peser(200); t.accepter(); consigne_juste(t, None, 'Maguelo, concentré'); bilan(t, '8. Maguelo')


# ---------- 9 : Kevin change un réglage en cours de chargement ----------
def reglage_change():
    t = neuf(regl=reglage()); t.juste()
    t.regler(reglage(orge={'moins': 25})); t.p.wait_for_timeout(500)
    note(NOMS[ORGE] in t.alim(), f'9. (préparation) retour sur l\'orge ({t.alim()!r})')
    if NOMS[ORGE] not in t.alim(): return
    n = t.cible(); r = t.peser(n - 23)
    note(r == 'question' and 'Il manque 23 kg' in t.action(), f'9. mélangeuse EN COURS : orge − 23, ancien écart (20), donc question ({r} : {t.action()[:100]!r})')
    if r == 'question': t.repondre('^Je continue')
    for _ in range(5): t.juste()
    finir(t); t.p.click('#mg-suiv'); t.p.wait_for_timeout(300)
    t.faits.clear(); t.p.evaluate("localStorage.removeItem('arvorik_mel_faits_v1')"); t.ouvrir('s'); t.commencer(); t.juste()
    n = t.cible(); r = t.peser(n - 23)
    note(r == 'garde', f'9. mélangeuse SUIVANTE : orge − 23 avec l\'écart à 25 : gardée sans question ({r})'); bilan(t, '9. réglage')


# ---------- 10 : coupure de réseau ----------
def coupure():
    t = neuf(); t.juste(2); t.attendre(lambda: len(pesees(t)) == 2)
    t.coupe = True
    t.juste(); r = t.peser(t.cible() - 150)
    note(r == 'question' and 'Il manque 150 kg' in t.action(), f'10. sans réseau, herbe − 150 : la question est posée ({r} : {t.action()[:100]!r})')
    t.ouvrir('c'); t.p.wait_for_timeout(700)
    note('Il manque 150 kg' in t.action(), f'10. page rechargée sans réseau : la question est encore là ({t.action()[:120]!r})'); consigne_juste(t, HERBE, 'herbe, après rechargement')
    t.repondre('^Je continue')
    for _ in range(4):
        t.fermer_ecran()
        if not t.p.locator('#mg-val').count(): break
        t.juste()
    finir(t); t.image('10_fini_sans_reseau.png')
    note(len(pesees(t)) == 2, f'10. rien d\'arrivé pendant la coupure ({len(pesees(t))})')
    t.coupe = False
    fins = lambda: [d for d in t.appels if d.get('action') == 'melangeuse.fin']
    for _ in range(3):
        t.p.evaluate('ARVORIK.socle.viderFile()')
        if t.attendre(lambda: len(pesees(t)) >= 7 and fins(), 5000): break
    t.p.wait_for_timeout(1500)
    P = pesees(t)
    note(len(P) == 7 and len({d['_id'] for d in P}) == 7 and sorted(d['ordre'] for d in P) == list(range(1, 8)) and len(fins()) == 1,
         f'10. au retour : {len(P)} pesées ({sorted(d["ordre"] for d in P)}), {len(fins())} fin, aucun double')
    note(t.file() == [], f'10. plus rien en attente ({len(t.file())})'); bilan(t, '10. coupure')


# ---------- 11 et 12 : les vrais .gs, et la version en ligne (origin/main) ----------
SERVEUR_JS = r"""
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), R = process.env.RACINE, F = require(R + '/tests/faux_google');
const g = F.creer({colonnes: 26}), G = g.G;
const gs = fs.readdirSync(R + '/apps-script').filter(f => f.endsWith('.gs'));
['Api.gs', ...gs.filter(f => f !== 'Api.gs').sort()].forEach(f => g.charger(['apps-script/' + f]));
const gens = [['Kevin', 'kevin', 'KEVINTESTANCIENLIEN1'], ['Léa', 'chauffeur', 'LEATESTANCIENLIEN01']];
g.props.API_CLES = JSON.stringify(Object.fromEntries(gens.map(([prenom, role, cle]) => [cle, {prenom, role, actif: true}])));
g.personnes(gens.map(([prenom, role]) => ({prenom, role})));
const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
regler('acces.semaine_test', 'non'); regler('melangeuse.temps_melange_min', '0');
regler('melangeuse.consignes_chargement', process.env.REGLAGE);
const ALIM = [['A901', 'Foin inventé', 80, 2, 'fourrage'], ['A902', 'Orge inventée', 90, 1.8, 'concentre'], ['A903', 'Minéral inventé', 90, 0.9, 'mineral'], ['A904', 'Herbe inventée', 25, 5, 'fourrage'],
  ['A905', 'Soja inventé', 90, 1.8, 'concentre'], ['A906', 'Maïs Plémy inventé', 35, 5.6, 'fourrage'], ['A907', 'Maïs silo 4 inventé', 40, 2.6, 'fourrage']];
const ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };
const o = require(R + '/tests/alim_feuille_fictive')();
o.Ration_100 = [['Ration de base'], ['Aliment']].concat(ALIM.map(a => ligne({0: a[1], 1: a[2] / 100, 6: a[3], 7: a[3] * 100 / a[2], 10: a[0]})), [['TOTAL']]);
o['Réglage vache'][0][1] = 200; o.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 0]];
const ss = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
let k = 0;
const appel = (action, d) => { const x = g.appel('KEVINTESTANCIENLIEN1', action, {...d, _ecriture: true, _id: 'S' + (++k) + action.replace(/\W/g, '')}); if (x.ok === false) throw new Error(action + ' : ' + x.erreur); return x; };
const p2 = n => String(n).padStart(2, '0'), j = new Date(), auj = j.getFullYear() + '-' + p2(j.getMonth() + 1) + '-' + p2(j.getDate());
const eff = g.executer('ongletApi_')('Effectifs_jour', ['date', 'code_lot', 'effectif', 'source', 'saisi_le', 'auteur', 'id']);
const DateGs = g.executer('Date');
[['VL_BREHAND', 200], ['BOX3', 0]].forEach(([c, n]) => eff.appendRow(["'" + auj, c, n, 'horizon', new DateGs(), 'passage du matin', 'h-' + c]));
ALIM.forEach(a => appel('aliments.ecrire', {code: a[0], nom: a[1], categorie: a[4], msDefaut: a[2]}));
appel('rationref.enregistrer', {id: 'ration-essai-1', lot: 'VL_BREHAND', du: '2026-12-01', motif: 'essai', confirme: 'oui',
  lignes: ALIM.map((a, i) => ({ordre: i + 1, code: a[0], aliment: a[1], type_valeur: 'kg_ms_vache', valeur: a[3], max_brut_kg: a[0] === 'A906' ? 16 : '', compense_par: a[0] === 'A906' ? 'A907' : '', ou: 'melangeuse'}))});
appel('melangeuse.chauffeur', {prenom: 'Léa'});
const E = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8'};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); let corps = ''; q.on('data', c => { corps += c; });
  q.on('end', () => {
    let out = {};
    try {
      if (u.pathname === '/feuille') { const d = (g.feuilles[u.searchParams.get('nom')] || {d: [[]]}).d; out = {lignes: d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : l[i]])))}; }
      else { const x = G.doPost({postData: {contents: corps}}).s; r.writeHead(200, E); return r.end(x); }
    } catch (e) { out = {ok: false, erreur: String(e && e.stack || e)}; }
    r.writeHead(200, E); r.end(JSON.stringify(out));
  });
});
srv.listen(0, '127.0.0.1', () => console.log(JSON.stringify({port: srv.address().port})));
"""
KEVIN, LEA = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01'
AVANT = os.environ.get('AVANT', 'origin/main')
_vieux = None


def dossier_avant():
    global _vieux
    if not _vieux:
        _vieux = tempfile.mkdtemp(prefix='avant_')
        tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', AVANT], cwd=RACINE, capture_output=True, check=True).stdout)).extractall(_vieux, filter='data')
    return _vieux


class Gs:
    procs = []

    def __init__(self, racine):
        d = tempfile.mkdtemp(prefix='gs_'); f = pathlib.Path(d) / 'serveur.js'; f.write_text(SERVEUR_JS, encoding='utf8')
        self.proc = subprocess.Popen(['node', str(f)], stdout=subprocess.PIPE, text=True, env=dict(os.environ, RACINE=str(racine), REGLAGE=reglage()))
        x = self.proc.stdout.readline()
        if not x: raise RuntimeError('le faux serveur ne démarre pas')
        self.url = f"http://127.0.0.1:{json.loads(x)['port']}"; Gs.procs.append(self.proc)

    def post(self, d): return json.loads(urllib.request.urlopen(urllib.request.Request(self.url + '/exec', data=json.dumps(d).encode()), timeout=20).read())
    def feuille(self, nom): return json.loads(urllib.request.urlopen(self.url + '/feuille?nom=' + urllib.parse.quote(nom)).read())['lignes']


class Appli:
    """les fichiers de l'appli, servis depuis un dossier qu'on peut changer (même adresse : le téléphone garde sa mémoire)"""
    def __init__(self, dossier):
        self.dossier = str(dossier); moi = self

        class H(Calme):
            def translate_path(self, path): self.directory = moi.dossier; return http.server.SimpleHTTPRequestHandler.translate_path(self, path)
            def end_headers(self): self.send_header('Cache-Control', 'no-store'); http.server.SimpleHTTPRequestHandler.end_headers(self)
            def send_head(self):
                if 'If-Modified-Since' in self.headers: del self.headers['If-Modified-Since']
                return http.server.SimpleHTTPRequestHandler.send_head(self)
        self.srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f'http://127.0.0.1:{self.srv.server_address[1]}/'


def jouer_gs(t, gs, n_pesees=None, correction=False):
    """charge aux kilos montrés (foin − 5) ; rend le nombre d'aliments"""
    p = t.p; L = t.ch()['t']['lignes']
    fait = 0
    while n_pesees is None or fait < n_pesees:
        t.fermer_ecran(dire=t.base_neuve())
        if not p.locator('#mg-val').count(): break
        t.charger(t.cible()); fait += 1
        if correction and fait == 2:
            c = t.grille(); i = next(k for k, x in enumerate(c) if x[1] is not None and k == 1)
            p.click('#mg-garde [data-cori]'); p.click('#mg-corpoids'); p.fill('#mg-cor', str(int(c[i][1] + 5))); p.click('#mg-corok'); p.wait_for_timeout(700)
            note(any(d.get('action') == 'melangeuse.corriger' for d in t.appels), '   une correction est partie')
    return len(L)


def verifier_gs(t, gs, n, quoi, correction=False):
    t.attendre(lambda: any(x.get('type') == 'fin' for x in gs.feuille('Chargements')), 8000)
    C = gs.feuille('Chargements'); P = [d for d in t.appels if d.get('action') == 'melangeuse.pesee']
    note(len(P) == n and len({d['_id'] for d in P}) == n, f'{quoi} : {len(P)} pesées envoyées pour {n} aliments')
    note(sum(x.get('type') == 'fin' for x in C) == 1 and not t.refus_gs, f'{quoi} : 1 fin dans la base, aucun refus du serveur ({t.refus_gs[:3]}, {len(C)} lignes)')
    note(not t.err, f'{quoi} : aucune erreur de page {t.err[:3]}')


def versions():
    for quoi, dossier_app, racine_gs in (('11. téléphone 0.7.0, nouveau serveur', None, RACINE), ('11. nouveau téléphone, serveur 0.7.0', RACINE, None)):
        vieux = dossier_avant(); app = Appli(dossier_app or vieux); gs = Gs(racine_gs or vieux)
        t = T(base=app.url, serveur_gs=gs, cle=LEA, prenom='Léa'); t.appli = app
        t.commencer()
        L = t.ch()['t']['lignes']
        note(len(L) == 7, f'{quoi} : le plan arrive, 7 aliments ({[l["aliment"] for l in L]})')
        note(t.plan_gs_appli(), f'{quoi} : (préparation) le serveur calcule bien avec la ration de l\'appli')
        if racine_gs is RACINE:
            note(any(l.get('maxBrut') for l in L), f'{quoi} : le plan du nouveau serveur porte la limite brute (maxBrut)')
        else:
            note(t.p.locator('.mg-consigne').count() == 1, f'{quoi} : consignes affichées avec les réglages par défaut')
        n = jouer_gs(t, gs, correction=True); finir(t); verifier_gs(t, gs, n, quoi, True); t.image(f'{quoi[:2]}_{"vieux_tel" if racine_gs is RACINE else "vieux_serveur"}.png')
        app.srv.shutdown()


def mixte():
    """12. commencé en 0.7.0 (3 aliments), fini avec la nouvelle version, même téléphone"""
    vieux = dossier_avant(); app = Appli(vieux); gs = Gs(RACINE)
    t = T(base=app.url, serveur_gs=gs, cle=LEA, prenom='Léa'); t.appli = app; t.commencer(); jouer_gs(t, gs, n_pesees=2)
    t.charger(int(t.cible() * 1.2))      # 3e aliment bien trop chargé : la 0.7.0 laisse son écran « trop » ouvert
    ouvert = not t.p.locator('#mg-val').count()
    print('       écran resté ouvert en 0.7.0 :', ouvert, flush=True)
    note(t.p.locator('.mg-consigne').count() == 0 and len([x for x in t.grille() if x[1] is not None]) == 3, '12. 3 aliments chargés en 0.7.0')
    app.dossier = str(RACINE); t.ouvrir('neuf'); t.p.wait_for_timeout(800)
    g = t.grille()
    note(len([x for x in g if x[1] is not None]) == 3, f'12. après la mise à jour : les 3 pesées sont là ({g})')
    note(t.p.locator('#mg-compris').count() == 0 and t.p.locator('#mg-val').count() == 1, f'12. aucun ancien écran resté ouvert : on pèse la suite ({t.action()[:100]!r})')
    t.fermer_ecran(dire=False); nom = t.alim(); note(t.p.locator('.mg-consigne').count() == (0 if re.search('paille|sac', nom, re.I) else 1), f'12. la consigne apparaît sur {nom!r}')
    n = jouer_gs(t, gs); finir(t); verifier_gs(t, gs, n, '12. chargement à cheval'); app.srv.shutdown()


PARTIES = {'reel': reel, 'foin': foin, 'second': second, 'sans_baisse': sans_baisse, 'retour': retour, 'mineral': mineral, 'plafond': plafond, 'ordre': ordre, 'autres': autres,
           'reglage': reglage_change, 'coupure': coupure, 'versions': versions, 'mixte': mixte}


def main():
    global NAV, BASE
    choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x] or list(PARTIES)
    srv = serveur(); BASE = f'http://127.0.0.1:{srv.server_address[1]}/'
    os.chdir(RACINE)
    with sync_playwright() as pw:
        NAV = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for nom in choix:
            print('---', nom, flush=True)
            try: PARTIES[nom]()
            except Exception as e:
                note(False, f'{nom} : arrêté ({str(e).splitlines()[0][:200] if str(e) else type(e).__name__})'); traceback.print_exc()
                if TELS:
                    try: TELS[-1].image(f'echec_{nom}.png'); print('       écran :', TELS[-1].action()[:200], TELS[-1].err[:3])
                    except Exception: pass
            while TELS: TELS.pop().ctx.close()
        NAV.close()
    for p in Gs.procs: p.terminate()
    srv.shutdown()
    print(f'chargement_reel_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
