"""0.7.4 : barre du bas (Menu · Refus · + · Bovins · Assistant), « + » en cinq gros boutons, pastille, droits, anciens liens,
« Vache à signaler » avec un serveur lent et des chiffres frais. 390 × 844 (et PC 1280), mode démo, puis les VRAIS .gs sur faux Google.
Si modules/bouses.js et modules/matiere.js manquent, deux faux sont servis (jamais écrits dans le dépôt).
Usage : python3 tests/barre_074_playwright.py [dossier des captures]    SEULEMENT=barre,plus,pastille,droits,liens,ecrans,pc,horsligne,signaler"""
import json, os, pathlib, re, subprocess, sys, tempfile, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from menu_playwright import T, ok, ko, erreurs, note, SERVEUR_JS, CAPT, RACINE
from playwright.sync_api import sync_playwright

GENS = ('Kevin', 'Matteo', 'Elise', 'Xavier', 'Vitalac')
GROS = ['Bouses', 'Matière sèche', 'Vache à signaler', 'Inventaire', 'Consigne avec photo']
ATTENDU_PLUS = {'Kevin': GROS, 'Elise': GROS, 'Xavier': GROS, 'Matteo': [x for x in GROS if x != 'Vache à signaler'], 'Vitalac': []}
MODULE_DE = {'Bouses': 'bouses', 'Matière sèche': 'matiere', 'Vache à signaler': 'vaches_voir', 'Inventaire': 'stocks', 'Consigne avec photo': 'consignes'}


def faux(nom, titre, groupe):
    return f"""(() => {{ const A = window.ARVORIK = window.ARVORIK || {{}}; A.modules = A.modules || {{}};
A.modules.{nom} = {{titre: '{titre}', groupe: '{groupe}', roles: ['salarie', 'chauffeur', 'kevin'], saisies: [{{titre: '{titre}'}}],
  rendre(el) {{ el.innerHTML = '<h2>{titre} (essai)</h2>'; }}}}; }})();"""


class Nav:
    """même navigateur ; chaque nouveau contexte reçoit les faux modules manquants"""
    def __init__(self, nav): self.nav = nav
    def new_context(self, **k):
        c = self.nav.new_context(**k)
        for nom, titre, groupe in (('bouses', 'Bouses', 'sante'), ('matiere', 'Matière sèche', 'alim')):
            if not (RACINE / f'modules/{nom}.js').exists():
                c.route(f'**/modules/{nom}.js*', lambda r, js=faux(nom, titre, groupe): r.fulfill(content_type='application/javascript', body=js))
        return c


def barre_lue(p):
    return p.evaluate("""[...document.querySelectorAll('#barre button')].filter(b => getComputedStyle(b).visibility !== 'hidden' && b.offsetParent !== null)
      .map(b => b.dataset.v || b.dataset.action)""")


def petits(p, sel):
    return p.evaluate("""s => [...document.querySelectorAll(s)].filter(b => b.offsetParent !== null && b.getBoundingClientRect().height < 43.5)
      .map(b => b.textContent.trim())""", sel)


def barre(nav, base):
    for qui in GENS:
        t = T(nav, base, qui); p = t.p
        vit = qui == 'Vitalac'
        attendu = ['menu', 'accueil', 'saisie', 'messages'] if vit else ['menu', 'm/refus', 'saisie', 'm/vaches_voir', 'micro']
        note(barre_lue(p) == attendu, f'barre {qui} : {barre_lue(p)}')
        note(not petits(p, '#barre button') and t.large() <= 390, f'barre {qui} : boutons ≥ 44 px, largeur {t.large()}')
        t.photo(f'barre_{qui}.png', False)
        for v in ([x for x in attendu if x not in ('menu', 'saisie', 'micro')]):
            p.click(f'#barre [data-v="{v}"]'); p.wait_for_timeout(1200)
            note(t.hash() == '#' + v and p.get_attribute(f'#barre [data-v="{v}"]', 'aria-current') == 'true', f'barre {qui} : {v} ouvre {t.hash()}, bouton allumé')
        p.click('#bMenu'); p.wait_for_timeout(400)
        i = t.menu()
        note('accueil' in i and 'messages' in i, f'menu {qui} : Ma journée et Messages dans le menu')
        note(not petits(p, '#menuListe button'), f'menu {qui} : boutons ≥ 44 px {petits(p, "#menuListe button")}')
        t.fin('barre')


def ouvrir_plus(t):
    t.p.click('#bPlus'); t.p.wait_for_selector('#feuilleListe [data-saisie], #feuilleListe .card p:not(.mut)'); t.p.wait_for_timeout(200)


def titres(t, sel='#feuilleListe [data-saisie]'):
    return t.p.eval_on_selector_all(sel + ' b', 'l => l.map(b => b.textContent)')


def plus(nav, base):
    for qui in GENS:
        t = T(nav, base, qui, h='accueil'); p = t.p; p.wait_for_timeout(600)
        ouvrir_plus(t)
        gros = titres(t, '#feuilleListe .grosse')
        note(gros == ATTENDU_PLUS[qui], f'+ {qui} : gros boutons {gros}')
        if gros:
            bas = p.evaluate("document.querySelector('#feuilleListe [data-autres]').getBoundingClientRect().bottom")
            defile = p.evaluate("(() => { const f = document.querySelector('.feuille-in'); return f.scrollHeight - f.clientHeight })()")
            note(bas <= 844 and defile <= 0, f'+ {qui} : les gros et « Autres » tiennent sans défiler (bas {bas:.0f}, dépasse {defile})')
            h = p.eval_on_selector_all('#feuilleListe .grosse', 'l => l.map(b => Math.round(b.getBoundingClientRect().height))')
            note(all(x >= 70 for x in h), f'+ {qui} : hauteur des gros {h}')
            t.photo(f'plus_{qui}.png', False)
            p.locator('#feuilleListe [data-autres]').dblclick(); p.wait_for_timeout(1500)
            note(p.locator('#feuille').is_visible() and t.module() != 'prepa' and t.hash() == '#accueil', f'+ {qui} : double toucher sur « Autres » : la feuille reste, rien ne s\'ouvre ({t.hash()})')
        tous = titres(t)
        entiers = t.p.eval_on_selector_all('#feuilleListe [data-saisie]', 'l => l.map(b => b.textContent.trim())')   # « Pharmacie » : inventaire et stock, deux saisies
        note(len(entiers) == len(set(entiers)), f'+ {qui} : aucun doublon ({tous})')
        note(('Prépa vêlage (box 2 et 3)' in tous) == t.voit('prepa'), f'+ {qui} : « Prépa vêlage » proposé selon le droit ({t.voit("prepa")})')
        note(not petits(p, '#feuilleListe button, #feuilleFermer') and t.large() <= 390, f'+ {qui} : boutons ≥ 44 px, largeur {t.large()}')
        print(f'NOTE  + {qui} : derrière « Autres » : {tous[len(gros):]}')
        t.photo(f'plus_autres_{qui}.png', False)
        p.click('#feuilleFermer')
        for titre in gros:
            t.va('accueil', 500); ouvrir_plus(t)
            p.locator('#feuilleListe .grosse', has_text=titre).click(); p.wait_for_timeout(1800)
            n = MODULE_DE[titre]
            note(t.hash() == '#m/' + n and t.module() == n and 'pas accès' not in t.bandeau(), f'+ {qui} : « {titre} » ouvre {t.hash()}')
            if titre == 'Vache à signaler':
                note(p.locator('#bv-sig #bv-num').count() == 1, f'+ {qui} : le formulaire de signalement est ouvert')
                note(p.locator('#bv-num').is_visible() and p.evaluate("(() => { const r = document.querySelector('#bv-num').getBoundingClientRect(); return r.top >= document.querySelector('.haut').getBoundingClientRect().bottom - 1 && r.bottom < 780 })()"), f'+ {qui} : le numéro est à l\'écran')
                t.photo(f'signaler_{qui}.png', False)
                p.click('#barre [data-v="m/refus"]'); p.wait_for_timeout(900)
                p.click('#barre [data-v="m/vaches_voir"]'); p.wait_for_timeout(1500)
                note(p.locator('#bv-sig #bv-num').count() == 0, f'+ {qui} : revenu par la barre : pas de formulaire')
        if 'Prépa vêlage (box 2 et 3)' in tous:
            t.va('accueil', 500); ouvrir_plus(t)
            a = p.locator('#feuilleListe [data-autres]')
            if a.count(): a.click(); p.wait_for_timeout(1200)
            p.locator('#feuilleListe [data-saisie]', has_text='Prépa vêlage').click(); p.wait_for_timeout(1500)
            note(t.module() == 'prepa', f'+ {qui} : « Prépa vêlage » ouvre {t.hash()}')
        t.fin('plus')
    t = T(nav, base, 'Elise', h='accueil'); ouvrir_plus(t)
    t.p.locator('#feuilleListe .grosse', has_text='Inventaire').dblclick(); t.p.wait_for_timeout(1500)
    note(t.p.locator('#v-module > section').count() == 1 and t.p.locator('#feuille').is_hidden(), f'+ double toucher : un seul écran ({t.hash()})')
    t.fin('double')


def pastille(nav, base):
    ms = [{'id': f'p{i}', 'date': 1798800000000 + i, 'de': 'Xavier', 'a': 'tous', 'texte': f'Essai {i}', 'lien': '', 'luPar': []} for i in range(2)]
    for qui in ('Elise', 'Vitalac'):
        for msgs in ([], ms):
            t = T(nav, base, qui, messages=msgs or None, h='accueil'); p = t.p; p.wait_for_timeout(1500)
            n = p.evaluate('ARVORIK.socle.ctx ? null : null') or None
            nl = p.evaluate("(document.querySelector('#menuListe [data-mn=messages] .pt') || {textContent: ''}).textContent")
            pt = p.locator('#ptMenu'); vu = pt.is_visible()
            if not msgs:
                print(f'NOTE  pastille {qui} sans message ajouté : menu « {nl} », pastille visible {vu}')
                t.fin('pastille0'); continue
            if qui == 'Vitalac':
                lib = p.inner_text('#libMsgBas')
                note('(' in lib and not vu and nl != '', f'pastille {qui} : « {lib} » en bas, ligne du menu {nl}, rien en double sur Menu')
            else:
                note(vu and pt.inner_text() == nl and nl != '', f'pastille {qui} : Menu « {pt.inner_text() if vu else ""} », ligne Messages « {nl} »')
                note('non lu' in (p.get_attribute('#bMenu', 'aria-label') or ''), f'pastille {qui} : le bouton Menu le dit aussi aux lecteurs d\'écran')
            t.photo(f'pastille_{qui}.png', False)
            t.va('messages', 1200)
            while p.locator('#msgListe [data-lu]').count():
                p.locator('#msgListe [data-lu]').first.click(); p.wait_for_timeout(500)
            reste = p.evaluate("(document.querySelector('#menuListe [data-mn=messages] .pt') || {textContent: ''}).textContent")
            note(not pt.is_visible() and reste == '', f'pastille {qui} : tout lu, plus de pastille (menu « {reste} »)')
            t.fin('pastille')


def droits(nav, base):
    for qui in ('Elise', 'Matteo', 'Xavier'):
        t = T(nav, base, qui, droits={qui: {'melangeuse': False}}, h='accueil'); p = t.p
        note(not t.voit('bouses') and not t.voit('matiere'), f'droits {qui} sans Mélangeuse : ni Bouses ni Matière sèche visibles')
        p.click('#bMenu'); p.wait_for_timeout(300); i = t.menu(); p.click('#menuFermer')
        note('m/bouses' not in i and 'm/matiere' not in i, f'droits {qui} sans Mélangeuse : pas au menu')
        ouvrir_plus(t); g = titres(t, '#feuilleListe .grosse')
        note('Bouses' not in g and 'Matière sèche' not in g, f'droits {qui} sans Mélangeuse : « + » {g}')
        p.click('#feuilleFermer')
        for n in ('bouses', 'matiere'):
            t.va('m/' + n, 900); note(t.module() != n and 'pas accès' in t.bandeau(), f'droits {qui} : #m/{n} refusé ({t.hash()})')
        t.fin('droits mel')
    t = T(nav, base, 'Elise', droits={'Elise': {'bouses': False}}, h='accueil')
    note(not t.voit('bouses') and t.voit('matiere'), 'droits : case « bouses » décochée : Bouses seule cachée'); t.fin('droits bouses')
    for qui in ('Elise', 'Matteo'):
        t = T(nav, base, qui, droits={qui: {'refus': False}}, h='accueil'); p = t.p
        note(barre_lue(p)[:2] == ['menu', 'accueil'] and 'Ma journée' in p.inner_text('#bBas2'), f'droits {qui} sans Refus : « Ma journée » en bas ({barre_lue(p)})')
        p.click('#bBas2'); p.wait_for_timeout(800); note(t.hash() == '#accueil', f'droits {qui} sans Refus : le bouton ouvre {t.hash()}')
        t.photo(f'barre_sans_refus_{qui}.png', False); t.fin('droits refus')


def liens(nav, base):
    ecrans = {'m/semaine': 'semaine', 'm/preparer': 'preparer', 'm/prepa': 'prepa', 'pesee': 'melangeuse', 'm/pesee': 'melangeuse', 'refus': 'refus',
              'm/melangeuse': 'melangeuse', 'm/vaches_voir': 'vaches_voir', 'm/consignes': 'consignes', 'm/journee': 'journee'}
    for qui in GENS:
        t = T(nav, base, qui, h='accueil')
        for h, n in ecrans.items():
            droit = t.voit(n) or (n == 'journee' and qui != 'Vitalac')
            t.va('accueil', 400); t.p.evaluate("ARVORIK.socle.bandeau('')"); t.va(h, 900)
            if droit: note(t.module() == n, f'lien {qui} #{h} : ouvre {t.module()} ({t.hash()})')
            else: note(t.module() != n and t.hash() == '#accueil' and 'pas accès' in t.bandeau(), f'lien {qui} #{h} : refusé puis Ma journée ({t.hash()})')
        for h in ('messages', 'accueil'):
            t.va(h, 700); note(t.hash() == '#' + h and t.p.locator(f'#v-{h}').is_visible(), f'lien {qui} #{h}')
        for lien, n in (('pesee', 'melangeuse'), ('melangeuse', 'melangeuse'), ('vaches_voir', 'vaches_voir'), ('consignes', 'consignes')):
            t.va('accueil', 400); t.p.evaluate('l => ARVORIK.socle.aller(l)', lien); t.p.wait_for_timeout(900)
            note(t.module() == n if t.voit(n) else t.module() != n, f'lien de message « {lien} » {qui} : {t.hash()}')
        t.fin('liens')
    t = T(nav, base, 'Elise', h='accueil'); t.va('messages'); t.va('pesee', 1000); a = t.hash()
    t.p.go_back(); t.p.wait_for_timeout(800); b = t.hash(); t.p.wait_for_timeout(600)
    note(a == '#m/melangeuse' and b == '#messages' and t.hash() == b, f'retour après #pesee : {a} puis {b} (pas de boucle)'); t.fin('retour')


def ecrans(nav, base):
    """tous les écrans, chez tous : aucun écran interdit, aucune largeur > 390, boutons du haut ≥ 44 px, ordre du menu et de Santé / Ration"""
    for qui in GENS:
        t = T(nav, base, qui, h='accueil'); p = t.p
        noms = p.evaluate('Object.keys(ARVORIK.socle.modules())')
        mauvais, larges, bas = [], [], []
        for n in noms:
            droit = t.voit(n)
            t.va('m/' + n, 700)
            if not droit and t.module() == n: mauvais.append(n)
            if droit and t.large() > 390: larges.append((n, t.large()))
            if droit: bas += [(n, x) for x in petits(p, '#sousNav button')]
        note(not mauvais, f'écrans {qui} : aucun écran interdit ouvert {mauvais}')
        print(f'NOTE  écrans {qui} : largeur au-dessus de 390 : {larges}')
        note(not [x for x in larges if x[0] in ('bouses', 'matiere', 'vaches_voir', 'semaine', 'preparer', 'prepa', 'ration', 'refus')], f'écrans {qui} : pas de défilement de côté sur les écrans touchés')
        note(not bas, f'écrans {qui} : boutons du haut ≥ 44 px {bas}')
        if qui != 'Vitalac':
            t.va('m/kpi', 300); t.va('sante', 900)
            b = t.haut()
            note(t.module() == 'vaches_voir' and b[:2] == ['m/vaches_voir', 'm/bouses'], f'{qui} : #sante ouvre Bovins ; Bouses juste dessous {b}')
            note(p.evaluate("(() => { const s = document.querySelector('#sousNav'); return s.scrollWidth <= s.clientWidth })()"), f'{qui} : boutons de Santé sans défilement de côté ({len(b)})')
            p.click('#bMenu'); p.wait_for_timeout(300)
            i = t.menu(); gr = p.evaluate("[...document.querySelectorAll('#menuListe .mn-groupe, #menuListe [data-mn]')].map(e => e.dataset.mn || '## ' + e.textContent)")
            p.click('#menuFermer')
            j = gr.index('m/vaches_voir'); a = gr.index('## Alimentation'); v = next(k for k in range(a + 1, len(gr)) if gr[k].startswith('## '))
            note(gr[j + 1] == 'm/bouses' and 'm/matiere' in gr[a:v], f'{qui} : menu : Bouses sous Bovins, Matière sèche dans Alimentation')
            t.photo(f'sante_{qui}.png', False)
        t.fin('ecrans')
    t = T(nav, base, 'Kevin', h='m/ration')
    note(t.haut() == ['m/ration', 'm/semaine', 'm/historique', 'm/bilan'], f'Ration : boutons du haut {t.haut()}'); t.photo('ration_haut.png', False)
    t.va('m/melangeuse'); note(t.haut() == [] and t.p.locator('#sousNav').is_hidden(), 'Mélangeuse : rien en haut')
    for e in ('preparer', 'prepa'):
        t.va('m/' + e, 1200); txt = t.p.locator('#sousNav:not(.hide) button').all_inner_texts()
        note(txt == ['‹ Contrôle'], f'Kevin #{e} : {txt}'); t.photo(f'retour_controle_{e}.png', False)
        t.p.click('#sousNav button'); t.p.wait_for_timeout(1000)
        note(t.module() == 'melangeuse' and t.p.evaluate('location.hash') == '#m/melangeuse', f'Kevin #{e} : « ‹ Contrôle » revient à la Mélangeuse')
    t.fin('ration')
    t = T(nav, base, 'Xavier', h='m/preparer')
    note(t.module() == 'preparer' and t.p.locator('#sousNav').is_hidden(), 'Xavier #preparer : ouvert, rien en haut')
    t.p.click('#bMenu'); t.p.wait_for_timeout(300)
    note('m/preparer' in t.menu(), 'Xavier : « Préparer » dans son menu'); t.photo('menu_Xavier.png', False); t.p.click('#menuFermer')
    t.va('m/prepa', 1200); txt = t.p.locator('#sousNav:not(.hide) button').all_inner_texts()
    note(txt == ['‹ Mélangeuse'], f'Xavier #prepa : {txt}'); t.fin('xavier')
    t = T(nav, base, 'Kevin', h='accueil'); t.p.click('#bMenu'); t.p.wait_for_timeout(300)
    note('m/preparer' not in t.menu() and 'm/prepa' not in t.menu(), 'Kevin : ni Préparer ni Prépa au menu'); t.fin('kevin menu')
    t = T(nav, base, 'Matteo', h='m/melangeuse')
    t.p.evaluate("document.body.classList.add('mg-plein')"); note(not t.p.locator('#barre').is_visible(), 'plein écran de chargement : barre cachée'); t.fin('plein')


def pc(nav, base):
    for qui in GENS:
        t = T(nav, base, qui, 1280, 900, h='accueil'); p = t.p
        note(not p.locator('#barre').is_visible(), f'PC {qui} : pas de barre du bas')
        i = t.menu(); actions = p.eval_on_selector_all('#menuListe [data-action]', "l => l.filter(b => b.offsetParent !== null).map(b => b.dataset.action)")
        note('messages' in i and 'accueil' in i and 'saisie' in actions and ('micro' in actions) == (qui != 'Vitalac'), f'PC {qui} : menu fixe avec Messages, Ma journée, {actions}')
        note(t.large() <= 1280, f'PC {qui} : largeur {t.large()}')
        t.photo(f'pc_{qui}.png', False); t.fin('pc')


def horsligne(nav, base):
    for qui in ('Kevin', 'Matteo'):
        t = T(nav, base, qui, h='accueil'); p = t.p; p.wait_for_timeout(800)
        t.ctx.set_offline(True); p.wait_for_timeout(500)
        note(barre_lue(p) == ['menu', 'm/refus', 'saisie', 'm/vaches_voir', 'micro'], f'sans réseau {qui} : barre {barre_lue(p)}')
        p.click('#bMenu'); p.wait_for_timeout(300); note(len(t.menu()) > 5, f'sans réseau {qui} : menu'); p.click('#menuFermer')
        ouvrir_plus(t); note(titres(t, '#feuilleListe .grosse') == ATTENDU_PLUS[qui], f'sans réseau {qui} : « + »'); p.click('#feuilleFermer')
        t.fin('hors ligne')


def signaler(nav, base):
    """VRAIS .gs sur faux Google, réponses retardées de 3 s, chiffres gardés vieillis : le formulaire s'ouvre et la frappe reste."""
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='barre-'))
    (tmp / 's.js').write_text(SERVEUR_JS, encoding='utf8')
    pr = subprocess.Popen(['node', str(tmp / 's.js')], stdout=subprocess.PIPE, text=True, env={**os.environ, 'RACINE': str(RACINE), 'FAUX': str(RACINE / 'tests')})
    try:
        api = f"http://127.0.0.1:{json.loads(pr.stdout.readline())['port']}/exec"
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{api}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris')
        c.set_default_timeout(20000)
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf)); c.route('https://**', lambda r: r.abort())
        lent = {'s': 0, 'vues': 0}

        def retarde(route):
            reponse = route.fetch()
            if lent['s']:
                lent['vues'] += 1; time.sleep(lent['s'])
            route.fulfill(response=reponse)
        c.route(api + '*', retarde)
        p = c.new_page(); err = []
        p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else err.append(str(e)))
        p.goto(base + 'index.html?cle=TOMTESTANCIENLIEN001'); p.wait_for_function('window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom')
        p.wait_for_timeout(3000)

        def essai(nom, vieillir):
            if vieillir == 'vide':                                       # rien de gardé : l'écran attend le serveur
                p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => localStorage.removeItem(k))")
            lent['s'] = 0; p.reload(); p.wait_for_function('window.ARVORIK && ARVORIK.socle.utilisateur().prenom'); p.wait_for_timeout(2500)
            p.evaluate("location.hash = '#accueil'"); p.wait_for_timeout(500)
            if vieillir:                                                 # chiffres gardés vieux d'une heure, différents du serveur
                p.evaluate("""Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => { const x = JSON.parse(localStorage.getItem(k));
                  x.t -= 3600000; if (x.r && typeof x.r === 'object') x.r.essai_vieux = 1; localStorage.setItem(k, JSON.stringify(x)); })""")
            if vieillir == 'vide':
                p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => localStorage.removeItem(k))")
            lent['s'] = 3; avant = lent['vues']
            p.click('#bPlus'); p.locator('#feuilleListe .grosse', has_text='Vache à signaler').click()
            p.wait_for_selector('#bv-num', timeout=30000)
            p.fill('#bv-num', '9902'); p.fill('#bv-rq', 'essai lent'); p.locator('#bv-sig [data-g=motifs] button').first.click()
            p.wait_for_timeout(12000)
            v = p.evaluate("[(document.querySelector('#bv-num') || {}).value, (document.querySelector('#bv-rq') || {}).value, document.querySelectorAll('#bv-sig [data-g=motifs] [aria-pressed=true]').length]")
            note(v == ['9902', 'essai lent', 1], f'signaler, serveur lent ({nom}) : la frappe reste après 12 s ({v}, {lent["vues"] - avant} réponses retardées)')
            p.screenshot(path=str(CAPT / f'signaler_lent_{"vide" if vieillir == "vide" else "garde"}.png'))

        essai('rien de gardé', 'vide')
        essai('chiffres gardés puis frais', True)
        # parti avant que le formulaire s'ouvre : il ne revient pas
        p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => localStorage.removeItem(k))")
        lent['s'] = 0; p.reload(); p.wait_for_function('window.ARVORIK && ARVORIK.socle.utilisateur().prenom'); p.wait_for_timeout(1500)
        p.evaluate("location.hash = '#accueil'"); lent['s'] = 3
        p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => localStorage.removeItem(k))")
        p.click('#bPlus'); p.locator('#feuilleListe .grosse', has_text='Vache à signaler').click(); p.wait_for_timeout(200)
        p.click('#barre [data-v="m/refus"]'); p.wait_for_timeout(600); lent['s'] = 0
        p.click('#barre [data-v="m/vaches_voir"]'); p.wait_for_timeout(9000)
        note(p.locator('#bv-sig').count() == 1 and p.locator('#bv-num').count() == 0, 'signaler : quitté avant l\'ouverture : revenu par la barre, pas de formulaire')
        note(not err, f'signaler : aucune erreur de page {err[:3]}')
        c.close()
    finally:
        pr.terminate()


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as p:
        vrai = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
        nav = Nav(vrai)
        for f in (barre, plus, pastille, droits, liens, ecrans, pc, horsligne, signaler):
            if choix and f.__name__ not in choix: continue
            try: f(nav, base)
            except Exception as e:
                traceback.print_exc(); note(False, f'{f.__name__} : arrêt sur {type(e).__name__} {str(e)[:200]}')
        vrai.close()
    srv.shutdown()
    # un module pas encore livré (bouses, matiere) est servi par un faux : aucune erreur attendue
    note(not erreurs, f'0 erreur dans la console {erreurs[:6]}')
    print(f'\nbarre_074_playwright : {len(ok)} OK, {len(ko)} échec(s)')
    for m in ko: print('  -', m[:260])
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
