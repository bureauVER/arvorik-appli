"""Lot 2 : menu, accueil = KPI seuls, écrans rangés (Refus, Mélangeuse, Ration), anciens liens, carte « prête », tâche « Refus ».
390 × 844 puis PC 1280, mode démo (salarié, chauffeur, responsable, Kevin, nutritionniste) ; le nombre d'appels à l'ouverture de
l'accueil est compté contre les VRAIS .gs sur faux Google, appli de la branche contre origin/main (personnes inventées).
Usage : python3 tests/menu_playwright.py [dossier des captures]     SEULEMENT=menu,accueil,liens,haut,acces,repli,carte,tache,alertes,appels"""
import base64, io, json, os, pathlib, re, struct, subprocess, sys, tarfile, tempfile, traceback, zlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/menu_captures'); CAPT.mkdir(parents=True, exist_ok=True)
ok, ko, erreurs = [], [], []
RANGES = {'auge': 'refus', 'auge_jete': 'refus', 'auge_lundi': 'refus', 'preparer': 'melangeuse', 'prepa': 'melangeuse', 'semaine': 'ration', 'historique': 'ration', 'bilan': 'ration'}
ROLES = {'Elise': 'salarié', 'Matteo': 'chauffeur', 'Xavier': 'responsable', 'Kevin': 'Kevin', 'Vitalac': 'nutritionniste'}
LUNDI = "(() => { const V = Date, d = new V('2027-01-04T07:00:00').getTime() - V.now(); window.Date = class extends V { constructor(...a) { if (a.length) super(...a); else super(V.now() + d); } static now() { return V.now() + d; } }; })()"


FAUX_PRET = """
;window.ARVORIK.modules.melangeuse.pret = async ctx => ({pour: ctx.utilisateur.prenom, sure: true, aJour: true, aliments: [{nom: 'Foin inventé', kg: 100}], total: 100, ouvrir() {}});
"""


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK    ' if c else 'ECHEC ') + m, flush=True)


class T:
    def __init__(self, nav, base, qui, largeur=390, hauteur=844, h='', droits=None, reglages=None, messages=None, absents=(), lundi=False, pret=False):
        self.base, self.qui, self.err = base, qui, []
        c = self.ctx = nav.new_context(viewport={'width': largeur, 'height': hauteur}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(10000)
        etat = {}
        if droits: etat['droits'] = droits
        if reglages: etat['reglages'] = reglages
        if messages: etat['messages'] = messages
        if etat: c.add_init_script(f"if (!sessionStorage.getItem('arvorik_demo')) sessionStorage.setItem('arvorik_demo', {json.dumps(json.dumps(etat))})")
        if lundi: c.add_init_script(LUNDI)
        for motif in absents: c.route(motif, lambda r: r.fulfill(status=404, body=''))
        if pret:   # carte « prête » : un pret() sûr et fixe à la place de celui de la démo (qui dépend de l'heure), posé avant l'ouverture
            js = (RACINE / 'modules/melangeuse.js').read_text(encoding='utf8') + FAUX_PRET
            c.route('**/modules/melangeuse.js*', lambda r: r.fulfill(content_type='application/javascript', body=js))
        self.p = p = c.new_page()
        attendus = '404' if absents else None
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and "(reading 'update')" not in m.text and not (attendus and attendus in m.text) else None)
        p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else self.err.append(str(e)))   # pas de service worker dans le test
        p.goto(f'{base}index.html?demo={qui}' + (f'#{h}' if h else ''))
        p.wait_for_function('window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom')
        p.wait_for_timeout(1200)

    def va(self, h, ms=900):
        self.p.evaluate('h => { location.hash = h }', h); self.p.wait_for_timeout(ms)

    def hash(self): return self.p.evaluate('location.hash')
    def menu(self):
        return self.p.evaluate("[...document.querySelectorAll('#menuListe [data-mn]')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.dataset.mn)")
    def ouvrir_menu(self):
        self.p.click('#bMenu'); self.p.wait_for_timeout(400)
    def module(self): return self.p.evaluate("(document.querySelector('#v-module:not(.hide) > section') || {dataset: {}}).dataset.module || ''")
    def haut(self): return self.p.evaluate("[...document.querySelectorAll('#sousNav:not(.hide) [data-h]')].map(b => b.dataset.h)")
    def bandeau(self): return self.p.inner_text('#bandeau')
    def voit(self, n): return self.p.evaluate("n => !!ARVORIK.socle.modules()[n] && ARVORIK.socle.visibles().includes(n)", n)
    def large(self): return self.p.evaluate('document.documentElement.scrollWidth')
    def photo(self, nom, tout=True):
        self.p.wait_for_timeout(300); self.p.screenshot(path=str(CAPT / nom), full_page=tout)
    def fin(self, m=''):
        e = [x for x in self.err if 'favicon' not in x]
        if e: erreurs.extend(f'{self.qui} {m}: {x}' for x in e)
        self.ctx.close()


def menu(nav, base):
    for largeur, h in ((390, 844), (1280, 900)):
        for qui, role in ROLES.items():
            t = T(nav, base, qui, largeur, h)
            if largeur == 390: t.ouvrir_menu()
            items = t.menu()
            attendus = ['m/' + n for n in ('melangeuse', 'refus', 'ration') if t.voit(n)]
            ou = f'{role} {largeur}'
            note(items[:len(attendus)] == attendus and (bool(attendus) or qui == 'Vitalac'), f'1. {ou} : premières lignes {items[:3]} (ouverts : {attendus})')
            if qui != 'Vitalac':
                note(items[:2] == ['m/melangeuse', 'm/refus'], f'1. {ou} : Mélangeuse puis Refus en premier')
            premier = t.p.evaluate("(() => { const b = [...document.querySelectorAll('#menuListe button')].find(b => getComputedStyle(b).display !== 'none'); return b.dataset.mn || b.dataset.action })()")
            if qui != 'Vitalac': note(premier == 'm/melangeuse', f'1. {ou} : rien au-dessus de Mélangeuse (premier bouton : {premier})')
            note(len(items) == len(set(items)), f'1. {ou} : aucun écran deux fois ({[x for x in set(items) if items.count(x) > 1]})')
            ranges = [x for x in items if x[2:] in RANGES and t.voit(RANGES[x[2:]]) and not (x == 'm/preparer' and qui != 'Kevin')]   # 0.7.4 : « Préparer » n'est rangé que pour Kevin
            note(not ranges, f'1. {ou} : aucun écran rangé dans le menu {ranges}')
            petits = t.p.evaluate("[...document.querySelectorAll('#menuListe button')].filter(b => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height < 43.5).map(b => b.textContent.trim())")
            note(not petits and t.large() <= largeur, f'1. {ou} : boutons du menu ≥ 44 px {petits}, pas de défilement de côté ({t.large()})')
            if largeur == 390 or qui in ('Kevin', 'Matteo', 'Vitalac', 'Elise', 'Xavier'):
                if largeur == 390: t.photo(f'menu_{role}_tel.png', False)
                else: t.photo(f'menu_{role}_pc.png', False)
            t.fin('menu')


def accueil(nav, base):
    for largeur, h in ((390, 844), (1280, 900)):
        for qui, role in ROLES.items():
            t = T(nav, base, qui, largeur, h); ou = f'{role} {largeur}'
            p = t.p
            if qui != 'Vitalac':
                p.wait_for_selector('#v-module .kt')
                x = p.inner_text('body')
                note(t.hash() == '#m/kpi' and p.locator('#v-module .kt').count() > 0, f'2. {ou} : à l\'ouverture, des KPI ({p.locator("#v-module .kt").count()})')
                titres = p.evaluate("[...document.querySelectorAll('#v-module h3')].map(h => h.textContent.trim())")
                note(not any(y.startswith('Écrans') or y.startswith('Mes écrans') for y in titres) and p.locator('#v-module .tuile, #v-module .kpi-racc-l, #v-module [data-aller]').count() == 0, f'2. {ou} : accueil sans bloc « Écrans » ni tuile')
                note(p.locator('#entreePreparer > *').count() == 0 and p.locator('#cartePrete .prete').count() == 0 and 'prête' not in p.inner_text('main'), f'2. {ou} : ni « Préparer » ni carte « prête »')
                note('‹ Plus' not in x and t.haut() == [], f'2. {ou} : pas de « ‹ Plus » ni de boutons en haut')
                t.photo(f'accueil_{role}_{largeur}.png')
                t.va('accueil', 1500)
                note(p.locator('#tuilesAccueil .tuile').count() == 0 and not p.locator('#tuilesTitre').is_visible(), f'2. {ou} : « Ma journée » sans « Mes écrans »')
                note(p.locator('#journeeAccueil .jr').count() == 1 and p.locator('#journeeAccueil .compteur').count() == 1, f'2. {ou} : « Ma journée » avec ses tâches')
                note(t.large() <= largeur, f'2. {ou} : pas de défilement de côté ({t.large()})')
                t.photo(f'journee_{role}_{largeur}.png')
            else:
                t.va('accueil', 1500)
                n = p.locator('#tuilesAccueil .tuile').count()
                note(n > 0 or 'rien ouvert' in p.inner_text('#tuilesAccueil'), f'2. {ou} : ses tuiles (ou « rien ouvert ») ({n})')
                t.photo(f'accueil_{role}_{largeur}.png')
            t.fin('accueil')
    t = T(nav, base, 'Vitalac', droits={'Vitalac': {'ration': True}}, h='accueil')
    t.p.wait_for_timeout(800)
    note(t.p.locator('#tuilesAccueil [data-aller="ration"]').count() == 1, '2. nutritionniste à qui Kevin ouvre Ration : sa tuile est là')
    t.photo('accueil_nutritionniste_ration_ouverte.png'); t.fin('nutri')


def au_bon_endroit(t, bloc):
    t.p.wait_for_timeout(1500)
    if bloc == 'auge':
        r = t.p.evaluate("(() => { const d = document.querySelector('.rp [data-z=photos]'); const b = d.getBoundingClientRect(); return [d.open, Math.round(b.top), Math.round(b.bottom)] })()")
        return r[0] and 0 <= r[1] < 700, f'photos ouvertes {r[0]}, haut à {r[1]} px'
    sel = '[data-z=rouge]' if bloc == 'auge_jete' else '[data-z=lundi]'
    r = t.p.evaluate("s => { const d = document.querySelector('.rp ' + s); const b = d.getBoundingClientRect(); return [d.hidden, Math.round(b.top), Math.round(b.bottom), scrollY] }", sel)
    return (not r[0]) and r[1] < 844 - 80 and r[2] > 80, f'bloc {sel} caché={r[0]}, de {r[1]} à {r[2]} px (défilé de {r[3]})'


def liens(nav, base):
    ms = [{'id': 'm' + b, 'date': 1798800000000 + i, 'de': 'Xavier', 'a': 'tous', 'texte': 'Voir ' + b, 'lien': b, 'luPar': []} for i, b in enumerate(('auge', 'auge_jete', 'auge_lundi', 'refus'))]
    for bloc in ('auge', 'auge_jete', 'auge_lundi'):
        for qui in ('Elise', 'Matteo', 'Kevin'):
            if qui != 'Kevin' and bloc != 'auge_jete': pass
            lundi = bloc == 'auge_lundi'
            t = T(nav, base, qui, h=f'm/{bloc}', lundi=lundi)
            bon, d = au_bon_endroit(t, bloc)
            note(t.hash() == '#m/refus' and t.module() == 'refus' and bon, f'3. {ROLES[qui]} adresse #m/{bloc}{" (lundi)" if lundi else ""} : Refus ({t.hash()}), {d}')
            t.fin('lien direct')
        # retour : on vient d'un autre écran
        t = T(nav, base, 'Elise', lundi=(bloc == 'auge_lundi'))
        t.va('messages'); t.va('m/' + bloc, 1200)
        a = t.hash(); t.p.go_back(); t.p.wait_for_timeout(1000); b = t.hash(); t.p.wait_for_timeout(700); c = t.hash()
        note(a == '#m/refus' and b == '#messages' and c == '#messages', f'3. retour depuis #m/{bloc} : {a} puis {b} puis {c} (pas de boucle)')
        t.fin('retour')
        # lien d'un message
        t = T(nav, base, 'Elise', messages=ms, lundi=(bloc == 'auge_lundi'))
        t.va('messages'); t.p.click(f'#msgListe [data-ouvrir="{bloc}"]'); bon, d = au_bon_endroit(t, bloc)
        note(t.hash() == '#m/refus' and bon, f'3. lien « {bloc} » d\'un message : Refus, {d}')
        t.p.go_back(); t.p.wait_for_timeout(800); note(t.hash() == '#messages', f'3. retour après le message « {bloc} » : {t.hash()}')
        t.fin('message')
    # jour ordinaire (vendredi) : le lien du nettoyage
    t = T(nav, base, 'Elise', h='m/auge_lundi'); t.p.wait_for_timeout(800)
    vu = t.p.locator('.rp [data-z=lundi]').is_visible()
    print(f'NOTE  3. #m/auge_lundi un vendredi : Refus ouvert ({t.hash()}), case du lundi visible = {vu}')
    t.fin()
    t = T(nav, base, 'Matteo', h='refus'); t.p.wait_for_timeout(600)
    note(t.module() == 'refus' and t.p.locator('.rp-env-b').count() == 1, f'3. #refus ouvre la page Refus (adresse gardée comme sur main : {t.hash()})'); t.fin()
    t = T(nav, base, 'Kevin', h='m/refus'); note(t.haut() == [], f'4. aucun bouton en haut de Refus ({t.haut()})'); t.fin()
    # bouton du bilan
    for v in ('auge_jete', 'auge_lundi'):
        t = T(nav, base, 'Kevin', lundi=(v == 'auge_lundi'))
        t.p.evaluate("""v => { const m = ARVORIK.modules.bilan, f = m.demo.semaine; m.demo.semaine = d => Object.assign(f(d), {trous: ['Manque inventé.'], pistes: [v]}); }""", v)
        t.va('m/bilan', 1200)
        b = t.p.locator(f'[data-f="aller"][data-v="{v}"]')
        if not b.count():
            note(False, f'3. bilan : pas de bouton vers {v}'); t.fin(); continue
        b.click(); bon, d = au_bon_endroit(t, v)
        note(t.hash() == '#m/refus' and bon, f'3. bouton du bilan « {v} » : Refus, {d}')
        t.fin('bilan')
    # tâche de Ma journée
    t = T(nav, base, 'Kevin', h='accueil'); p = t.p
    li = p.locator('#journeeAccueil .jr-t', has=p.locator('b', has_text=re.compile(r'^Refus$')))
    if li.count() and li.first.locator('[data-ouvrir-t]').count():
        li.first.locator('[data-ouvrir-t]').click(); p.wait_for_timeout(900)
        note(t.hash() == '#m/refus' and t.module() == 'refus', f'3. tâche « Refus » de Ma journée → Ouvrir : {t.hash()}')
        p.go_back(); p.wait_for_timeout(700); note(t.hash() == '#accueil', f'3. retour après la tâche : {t.hash()}')
    else:
        note(False, '3. pas de tâche « Refus » avec « Ouvrir » dans Ma journée')
    t.fin('tâche')


def haut(nav, base):
    for ecran, hote in RANGES.items():
        if hote == 'refus': continue
        for largeur in (390, 1280):
            t = T(nav, base, 'Kevin', largeur, h='m/' + ecran)
            b = t.haut()
            if hote == 'melangeuse':   # 0.7.4 : plus d'onglets : un seul bouton « ‹ Contrôle » pour revenir
                x = t.p.locator('#sousNav:not(.hide) button').all_inner_texts()
                note(t.module() == ecran and x == ['‹ Contrôle'], f'4. #m/{ecran} s\'ouvre ({largeur}), en haut {x}')
            else:
                note(t.module() == ecran and b and b[0] == 'm/' + hote and 'm/' + ecran in b, f'4. #m/{ecran} s\'ouvre ({largeur}), boutons du haut {b}')
            petits = t.p.evaluate("[...document.querySelectorAll('#sousNav button')].filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent)")
            note(not petits and t.large() <= largeur, f'4. #m/{ecran} {largeur} : boutons du haut ≥ 44 px {petits}, largeur {t.large()}')
            if largeur == 390:
                if ecran in ('preparer', 'historique'): t.photo(f'haut_{ecran}.png', False)
                t.p.click('#sousNav [data-retour]' if hote == 'melangeuse' else f'#sousNav [data-h="m/{hote}"]'); t.p.wait_for_timeout(900)
                note(t.module() == hote and t.haut() == b, f'4. bouton « {hote} » en haut de {ecran} : ramène à {t.hash()}')
                cur = t.menu(); t.ouvrir_menu()
                allume = t.p.evaluate("[...document.querySelectorAll('#menuListe [aria-current=true]')].map(b => b.dataset.mn)")
                note(allume == ['m/' + hote], f'4. menu sur {hote} : ligne allumée {allume}')
            t.fin('haut')


def acces(nav, base):
    t = T(nav, base, 'Elise', droits={'Elise': {'refus': False}}); t.ouvrir_menu()
    i = t.menu()
    note('m/refus' not in i, f'5. Refus décoché : absent du menu')
    note(all('m/' + x in i for x in ('auge', 'auge_jete', 'auge_lundi')), f'5. Refus décoché : les trois écrans de l\'auge restent dans le menu ({[x for x in i if x.startswith("m/auge")]})')
    t.p.click('#menuFermer'); t.va('m/refus')
    note(t.module() != 'refus' and 'pas accès' in t.bandeau(), f'5. #m/refus refusé ({t.hash()})')
    t.va('m/auge'); note(t.module() == 'auge' and t.hash() == '#m/auge', f'5. Refus décoché : #m/auge ouvre l\'ancien écran ({t.hash()}, {t.module()})')
    t.fin('acces refus')
    t = T(nav, base, 'Xavier', droits={'Xavier': {'ration': False}}); t.ouvrir_menu()
    i = t.menu()
    note('m/ration' not in i and 'm/historique' in i and 'm/bilan' in i, f'5. responsable sans Ration : Distribué et Bilan dans son menu ({i})')
    t.photo('menu_responsable_sans_ration.png', False)
    for e in ('historique', 'bilan'):
        t.va('m/' + e, 1200); note(t.module() == e and t.haut() == [], f'5. sans Ration, #m/{e} s\'ouvre seul ({t.module()}, boutons {t.haut()})')
    t.va('m/ration'); note(t.module() != 'ration', f'5. sans Ration, #m/ration refusé ({t.hash()})')
    t.fin('acces ration')
    t = T(nav, base, 'Xavier', droits={'Xavier': {'preparer': False}}, h='m/melangeuse')
    t.ouvrir_menu(); i = t.menu(); t.p.click('#menuFermer')
    note('m/preparer' not in i and t.haut() == [], f'5. « Préparer » décoché : ni au menu ni en haut de Mélangeuse ({t.haut()})')
    t.va('m/preparer'); note(t.module() != 'preparer' and 'pas accès' in t.bandeau(), f'5. #m/preparer décoché : refusé ({t.hash()})')
    t.fin('acces preparer')
    t = T(nav, base, 'Elise', droits={'Elise': {'auge': False}}, h='m/auge')
    note(t.module() != 'refus' and t.module() != 'auge', f'5. « Auge » décoché : #m/auge refusé ({t.hash()})'); t.fin('acces auge')


def repli(nav, base):
    for qui in ('Elise', 'Matteo', 'Kevin'):
        t = T(nav, base, qui, absents=['**/modules/refus_page.js*']); t.ouvrir_menu(); i = t.menu()
        a = [x for x in ('m/auge', 'm/auge_jete', 'm/auge_lundi') if t.voit(x[2:])]
        note(a and all(x in i for x in a), f'6. sans refus_page.js ({ROLES[qui]}) : anciens écrans dans le menu ({[x for x in i if "auge" in x]})')
        t.p.click('#menuFermer')
        for x in a:
            t.va(x, 900); note(t.module() == x[2:] and t.hash() == '#' + x and t.p.locator('#v-module .mod-erreur').count() == 0, f'6. sans refus_page.js : {x} s\'ouvre ({t.hash()})')
        t.va('m/refus', 900); note(t.module() == 'refus' and t.p.locator('#v-module .mod-erreur').count() == 0, '6. sans refus_page.js : l\'ancien écran Refus s\'ouvre')
        t.fin('repli')


def carte(nav, base):
    retour = """m => { Object.defineProperty(document, 'hidden', {configurable: true, get: () => true}); document.dispatchEvent(new Event('visibilitychange'));
      const V = Date.now; Date.now = () => V() + m * 60000; Object.defineProperty(document, 'hidden', {configurable: true, get: () => false}); document.dispatchEvent(new Event('visibilitychange')); Date.now = V; }"""
    for reg, nom in ((None, 'défaut'), ({'accueil.carte_prete': True}, 'oui')):
        t = T(nav, base, 'Matteo', reglages=reg, pret=True); p = t.p; p.wait_for_timeout(6000)
        n0 = p.locator('#cartePrete .prete').count()
        if reg: t.photo('carte_prete_oui.png', False)
        p.evaluate(retour, 11); p.wait_for_timeout(2500); n1 = p.locator('#cartePrete .prete').count()
        t.va('m/refus', 1200); noter_refus(t); p.wait_for_timeout(2500); n2 = p.locator('#cartePrete .prete').count()
        if reg: note(n0 == 1 and n1 == 1 and n2 == 1, f'7. réglage à oui : carte à l\'ouverture {n0}, au retour {n1}, après un refus {n2} (attendu 1, 1, 1 comme en 0.7.0)')
        else: note(n0 == 0 and n1 == 0 and n2 == 0, f'7. défaut : carte à l\'ouverture {n0}, au retour {n1}, après un refus {n2} (jamais)')
        t.fin('carte')


def noter_refus(t, photos=False):
    p = t.p
    p.wait_for_selector('.rp-env-b'); p.wait_for_timeout(800)
    p.click('[data-h="reste-nord"][data-v="2"]'); p.click('[data-h="reste-sud"][data-v="1"]')
    if photos:
        d = p.locator('.rp [data-z=photos]')
        if not d.evaluate('e => e.open'): d.locator('summary').click()
        with p.expect_file_chooser() as fc: p.click('[data-photo="1"]')
        fc.value.set_files({'name': 'a.png', 'mimeType': 'image/png', 'buffer': png_chiffres()}); p.wait_for_selector('.rp-case.ok')
    p.wait_for_timeout(300)
    if p.locator('.rp-env-b').is_disabled():
        p.fill('[data-champ="poids"]', '500')
    p.click('.rp-env-b'); p.wait_for_selector('.rp-fait'); p.wait_for_timeout(1500)


def tache(nav, base):
    for photos in (False, True):
        t = T(nav, base, 'Kevin', h='accueil'); p = t.p; p.wait_for_timeout(1500)
        noms = p.evaluate("[...document.querySelectorAll('#journeeAccueil .jr-t .t > b')].map(b => b.textContent)")
        note(noms.count('Refus') == 1 and not any(x in noms for x in ('Auge 6 h', 'Refus de tous les lots')), f'8. une seule tâche « Refus » ({noms})')
        avant = p.inner_text('#journeeAccueil .compteur .n')
        t.va('m/refus', 1200); noter_refus(t, photos); t.va('accueil', 3500)
        faits = p.evaluate("[...document.querySelectorAll('#journeeAccueil .jr-faits .t > b')].map(b => b.textContent)")
        base_ = p.evaluate("Object.keys(ARVORIK.demoJournee.E.faits)")
        apres = p.inner_text('#journeeAccueil .compteur .n')
        note('Refus' in faits, f'8. vaches notées {"avec" if photos else "sans"} photo : « Refus » cochée (faits {faits}, compteur {avant} → {apres})')
        note('auge6h' in base_ and 'refus' in base_, f'8. {"avec" if photos else "sans"} photo : les deux tâches du serveur faites ({base_})')
        if not photos: t.photo('journee_refus_coche.png')
        t.fin('tâche')


def alertes(nav, base):
    for qui in ('Kevin', 'Matteo', 'Elise', 'Xavier'):
        t = T(nav, base, qui, h='accueil'); p = t.p; p.wait_for_timeout(4000)
        al = [a for a in p.evaluate('ARVORIK.socle.alertes()') if a['module'] in RANGES]
        txt = p.inner_text('#journeeAccueil')
        manque = [a for a in al if a['texte'] not in txt]
        print(f'NOTE  9. {ROLES[qui]} : alertes d\'écrans rangés en démo : {[(a["module"], a["texte"][:60]) for a in al]}')
        note(not manque, f'9. {ROLES[qui]} : toutes dans « Ma journée » ({len(al)}) {manque}')
        t.fin('alertes')
    # alerte inventée sur chaque écran rangé : elle doit arriver dans « Ma journée »
    t = T(nav, base, 'Kevin', h='m/kpi'); p = t.p
    p.evaluate("""l => l.forEach(n => { const m = ARVORIK.socle.modules()[n]; m.alertes = () => [{id: 'essai-' + n, niveau: 'orange', texte: 'Alerte inventée ' + n}]; })""", list(RANGES))
    t.va('accueil', 4000)
    txt = p.inner_text('#journeeAccueil'); manque = [n for n in RANGES if 'Alerte inventée ' + n not in txt]
    note(not manque, f'9. alerte inventée sur chacun des {len(RANGES)} écrans rangés : dans « Ma journée » (manquent {manque})')
    t.fin('alertes inventées')


SERVEUR_JS = r"""
'use strict';
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), vm = require('vm');
const R = process.env.RACINE, F = require(process.env.FAUX + '/faux_google');
const g = F.creer({colonnes: 26}), G = g.G;
const gs = fs.readdirSync(R + '/apps-script').filter(f => f.endsWith('.gs'));
['Api.gs', ...gs.filter(f => f !== 'Api.gs').sort()].forEach(f => vm.runInContext(fs.readFileSync(R + '/apps-script/' + f, 'utf8'), G, {filename: f}));
const gens = [['Kevin', 'kevin', 'KEVINTESTANCIENLIEN1'], ['Marc', 'salarie', 'MARCTESTANCIENLIEN01'], ['Léa', 'chauffeur', 'LEATESTANCIENLIEN01'], ['Tom', 'salarie', 'TOMTESTANCIENLIEN001'], ['Nina', 'nutritionniste', 'NINATESTANCIENLIEN01']];
g.props.API_CLES = JSON.stringify(Object.fromEntries(gens.map(([prenom, role, cle]) => [cle, {prenom, role, actif: true}])));
g.personnes(gens.map(([prenom, role]) => ({prenom, role})));
const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
regler('acces.semaine_test', 'non'); regler('equipe.responsables', 'Marc');
const E = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json; charset=utf-8'};
const srv = http.createServer((q, r) => { let c = ''; q.on('data', x => { c += x; }); q.on('end', () => {
  let s = '{}'; try { if (q.method === 'POST') s = G.doPost({postData: {contents: c}}).s; } catch (e) { s = JSON.stringify({ok: false, erreur: String(e)}); }
  r.writeHead(200, E); r.end(s); }); });
srv.listen(0, '127.0.0.1', () => console.log(JSON.stringify({port: srv.address().port})));
"""


def appels(nav, base):
    import http.server, socketserver, threading
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='menu-main-'))
    sha = subprocess.check_output(['git', '-C', str(RACINE), 'rev-parse', 'origin/main'], text=True).strip()
    tarfile.open(fileobj=io.BytesIO(subprocess.check_output(['git', '-C', str(RACINE), 'archive', sha]))).extractall(tmp / 'main', filter='data')
    (tmp / 's.js').write_text(SERVEUR_JS, encoding='utf8')

    def statique(racine):
        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(s, *a, **k): super().__init__(*a, directory=str(racine), **k)
            def log_message(s, *a): pass
        srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); return srv

    res = {}
    for nom, racine in (('main', tmp / 'main'), ('lot2', RACINE)):
        st = statique(racine)
        for cle, qui in (('KEVINTESTANCIENLIEN1', 'Kevin'), ('LEATESTANCIENLIEN01', 'chauffeur'), ('TOMTESTANCIENLIEN001', 'salarié'), ('MARCTESTANCIENLIEN01', 'responsable'), ('NINATESTANCIENLIEN01', 'nutritionniste')):
            pr = subprocess.Popen(['node', str(tmp / 's.js')], stdout=subprocess.PIPE, text=True, env={**os.environ, 'RACINE': str(racine), 'FAUX': str(RACINE / 'tests')})
            api = f"http://127.0.0.1:{json.loads(pr.stdout.readline())['port']}/exec"
            conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{api}"', (racine / 'config.js').read_text(encoding='utf8'))
            c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris')
            c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf)); c.route('https://**', lambda r: r.abort())
            p = c.new_page(); vus = []
            p.on('request', lambda r: vus.append(json.loads(r.post_data).get('action')) if r.url.startswith(api) and r.post_data else None)
            p.goto(f'http://127.0.0.1:{st.server_address[1]}/index.html?cle={cle}'); p.wait_for_timeout(12000)
            prenom = p.evaluate('ARVORIK.socle.utilisateur().prenom')
            res[(nom, qui)] = vus if prenom else None
            c.close(); pr.terminate()
        st.shutdown()
    for qui in ('Kevin', 'chauffeur', 'salarié', 'responsable', 'nutritionniste'):
        a, b = res[('main', qui)], res[('lot2', qui)]
        if a is None or b is None: note(False, f'10. {qui} : connexion impossible au faux serveur'); continue
        plus = [x for x in set(b) if b.count(x) > a.count(x)]
        note(len(b) <= len(a), f'10. {qui} : appels à l\'ouverture : main {len(a)}, lot2 {len(b)} ; en plus {plus}')
        print(f'      main {sorted(a)}\n      lot2 {sorted(b)}')


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as p:
        nav = p.chromium.launch(**({'executable_path': os.environ['CHROME']} if os.environ.get('CHROME') else {}))
        for f in (menu, accueil, liens, haut, acces, repli, carte, tache, alertes, appels):
            if choix and f.__name__ not in choix: continue
            try: f(nav, base)
            except Exception as e:
                traceback.print_exc(); note(False, f'{f.__name__} : arrêt sur {type(e).__name__} {str(e)[:200]}')
        nav.close()
    srv.shutdown()
    note(not erreurs, f'0 erreur dans la console {erreurs[:6]}')
    print(f'\nmenu_playwright : {len(ok)} OK, {len(ko)} échec(s)')
    for m in ko: print('  -', m[:260])
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
