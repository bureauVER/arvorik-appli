"""Écran « Ration » de Kevin : test d'acceptation de bout en bout (téléphone 390 × 844, VRAIS .gs, faux Google).
Écrit à partir du contrat du lot 1, pas du code de l'écran. Ration, aliments et personnes INVENTÉS.
Le test ajoute lui-même « ration+css » à config.js et calculs/moteur.js à index.html s'ils n'y sont pas encore.
Repères (ce que la personne voit) : onglets « Ration » / « Matière sèche » / « Aliments » ; boutons « Changer… »,
« Voir ce que ça change », « Enregistrer » ; les aliments reconnus à leur nom ; « − » / « + » ou une case pour la correction de MS.
Usage : CHROME=… python3 tests/ration_playwright.py [dossier des captures]   (défaut : /tmp/arvorik_captures_ration)"""
import datetime, json, os, pathlib, re, subprocess, sys, traceback, urllib.parse, urllib.request, uuid
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_captures_ration'); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN, LEA = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01'
LOT = 'VL_BREHAND'
AUJ = datetime.datetime.now(ZoneInfo('Europe/Paris')).date()
A_VENIR = AUJ + datetime.timedelta(days=10)
PHRASE = re.compile(r"lit encore l.ancienne feuille", re.I)
# code, nom, catégorie, kg MS, MS %
ALIMENTS = [('A901', 'Foin inventé', 'fourrage', 2, 80), ('A902', 'Orge inventée', 'concentre', 1.8, 90), ('A903', 'Minéral inventé', 'mineral', 0.9, 90),
            ('A904', 'Herbe inventée', 'fourrage', 5, 25), ('A905', 'Soja inventé', 'concentre', 1.8, 90), ('A906', 'Maïs du bas inventé', 'fourrage', 5.6, 35),
            ('A907', 'Maïs du haut inventé', 'fourrage', 2.6, 40)]
NOMS = [a[1] for a in ALIMENTS]
ok, ko = [], []


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


def faux_api():
    env = {**os.environ, 'ARVORIK_MELANGEUSE': '1', 'ARVORIK_DELAI_MS': '0', 'ARVORIK_GS_EN_PLUS': 'Moteur.gs,Aliments.gs,RationRef.gs'}
    p = subprocess.Popen(['node', str(ICI / 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True, env=env)
    ligne = p.stdout.readline()
    if not ligne: sys.exit('ECHEC le faux serveur ne démarre pas (Moteur.gs, Aliments.gs, RationRef.gs présents ?)')
    return p, 'http://127.0.0.1:%d' % json.loads(ligne)['port']


class Base:
    def __init__(s, url): s.url = url
    def appel(s, action, d=None, cle=KEVIN):
        corps = {**(d or {}), '_cle': cle, 'action': action}
        r = urllib.request.urlopen(s.url + '/exec', data=json.dumps(corps).encode(), timeout=30)
        return json.loads(r.read())
    def ecrire(s, action, d, cle=KEVIN):
        i = 'test-' + uuid.uuid4().hex[:12]
        r = s.appel(action, {'id': i, **d, '_ecriture': True, '_id': i}, cle)
        if not r.get('ok'): print('   (refus du serveur sur %s : %s)' % (action, r.get('erreur')), flush=True)
        return r
    def js(s, code): return json.loads(urllib.request.urlopen(s.url + '/executer?code=' + urllib.parse.quote(code)).read()).get('r')
    def etat(s): return s.appel('rationref.etat', {'lot': LOT})
    def versions(s):
        # contrat : « versions » ; mais Api.gs écrase ce nom dans toute réponse : la liste peut s'appeler « historique »
        e = s.etat()
        for n in ('historique', 'versions'):
            if isinstance(e.get(n), list): return len(e[n])
        return 0
    def ms(s, code):
        for a in s.appel('aliments.etat').get('aliments', []):
            if a.get('code') == code: return (a.get('ms') or {}).get('ms')

    def analyses(s, valeurs):
        """remplace l'onglet « Analyse MS » de la feuille inventée. valeurs = [(code, nom, ms %, date)]"""
        lignes = [['Fourrage'] + [''] * 15]
        for code, nom, ms, d in valeurs:
            lignes.append([nom, ms / 100, 'D:%d-%d-%d' % (d.year, d.month, d.day)] + [''] * 12 + [code])
        s.js('(function(){var sh=SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("MEL_SHEET_ID")).getSheetByName("Analyse MS");'
             'var L=%s.map(function(l){return l.map(function(v){var m=/^D:(\\d+)-(\\d+)-(\\d+)$/.exec(String(v));return m?new Date(+m[1],+m[2]-1,+m[3]):v;});});'
             'sh.d.length=0;L.forEach(function(l){sh.d.push(l);});'
             'CacheService.getScriptCache().remove("mel_feuille_v059");CacheService.getScriptCache().remove("mel_tableau_v064");return 1;})()' % json.dumps(lignes))


def lignes_ration(**change):
    """lignes de la ration inventée (noms des colonnes de l'onglet Ration_reference)"""
    out = []
    for i, (code, nom, _, kg, _ms) in enumerate(ALIMENTS):
        l = {'ordre': i + 1, 'code': code, 'aliment': nom, 'type_valeur': 'kg_ms_vache', 'valeur': change.get(code, kg), 'ou': 'melangeuse'}
        if code == 'A906': l.update(max_brut_kg=16, compense_par='A907')
        out.append(l)
    return out


def valeur(base, code):
    """kg MS de la version active, quel que soit le nom du champ"""
    for l in ((base.etat().get('active') or {}).get('lignes') or []):
        if l.get('code') == code: return float(l.get('valeur', l.get('kgMS')))


def main():
    srv = serveur(); web = f'http://127.0.0.1:{srv.server_address[1]}/'
    pa, url = faux_api(); base = Base(url); err = []
    try:
        with sync_playwright() as pw:
            chrome = os.environ.get('CHROME') or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
            nav = pw.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
            parcours(nav, web, base, err)
            nav.close()
    except Exception as e:
        traceback.print_exc(); note(False, 'parcours interrompu : %s' % str(e).split('\n')[0])
    finally:
        pa.kill(); srv.shutdown()
    note(not err, 'aucune erreur JavaScript %s' % (err[:3] or ''))
    print(f'\n{len(ok)} OK, {len(ko)} échec(s) ; captures : {CAPT}')
    sys.exit(1 if ko else 0)


class Tel:
    def __init__(s, nav, web, base, cle, err):
        s.web, s.cle, s.base, s.err = web, cle, base, err
        s.mode, s.appels, s.dialogues, s.accepte = '', [], [], True
        s.c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        s.c.set_default_timeout(6000)
        s.c.route('https://**', lambda r: r.abort())
        s.c.route('**/exec', s.route)
        s.c.route('**/config.js', s.conf)
        s.c.route(lambda u: '/index.html' in u, s.index)
        s.p = None

    def conf(s, r):
        t = (ICI.parent / 'config.js').read_text(encoding='utf8'); t = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.base.url}/exec"', t)
        if '"ration+css"' not in t: t = t.replace('"commande+css",', '"commande+css", "ration+css",')
        r.fulfill(content_type='application/javascript', body=t)

    def index(s, r):
        t = (ICI.parent / 'index.html').read_text(encoding='utf8')
        if 'calculs/moteur.js' not in t: t = t.replace('<script src="calculs/equilibre.js"></script>', '<script src="calculs/equilibre.js"></script>\n<script src="calculs/moteur.js"></script>')
        r.fulfill(content_type='text/html; charset=utf-8', body=t)

    def route(s, r):
        d = json.loads(r.request.post_data or '{}'); s.appels.append(d)
        if s.mode == 'coupe': return r.abort()
        if d.get('action') == 'rationref.enregistrer' and s.mode in ('perdu_avant', 'perdu_apres'):
            if s.mode == 'perdu_apres': r.fetch()          # la base l'a reçue, le téléphone ne le sait pas
            s.mode = 'coupe'; return r.abort()
        try: r.fulfill(response=r.fetch())   # le test fait le trajet : Chrome refuse sinon qu'une page parle à un autre port local
        except Exception: pass                # page fermée pendant qu'un appel était en route

    def ouvrir(s, vue='ration'):
        if s.p: s.p.close()
        s.p = p = s.c.new_page()
        p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else s.err.append(str(e)))
        p.on('dialog', s.dialogue)
        p.goto(f'{s.web}index.html?cle={s.cle}#{vue}')
        p.wait_for_function('window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom', timeout=15000)
        p.wait_for_timeout(1200)
        return p

    def dialogue(s, d):
        s.dialogues.append(d.message); d.accept() if s.accepte else d.dismiss()

    def texte(s): return lisse(s.p.inner_text('#vues'))

    def fermer(s):
        s.c.unroute_all(behavior='ignoreErrors'); s.c.close()   # sans bruit pour les appels encore en route

    def bouton(s, motif):
        """bouton, onglet ou titre dépliable visible qui porte ce texte (le premier), ou None"""
        l = s.p.locator('#vues button:visible, #vues [role=tab]:visible, #vues [role=button]:visible, #vues summary:visible, [role=dialog] button:visible').filter(has_text=re.compile(motif, re.I))
        return l.first if l.count() else None

    def toucher(s, motif, obligatoire=True):
        b = s.bouton(motif)
        if not b:
            if obligatoire: raise AssertionError('bouton « %s » introuvable ; écran : %s' % (motif, s.texte()[:400]))
            return False
        b.click(); s.p.wait_for_timeout(500); return True

    def onglet(s, motif):
        """lot 2 : plus d'onglets. La ration est en haut de la page ; « Matière sèche » et « Aliments » sont des volets repliés (un seul ouvert)."""
        if 'Ration' in motif:
            ouvert = s.p.locator('#vues button.rt-volet[aria-expanded=true]')
            if ouvert.count(): ouvert.first.click(); s.p.wait_for_timeout(500)
            elif not s.p.locator('#vues .rt').count(): s.ouvrir()
            return
        if s.p.locator('#vues button.rt-volet').filter(has_text=re.compile(motif, re.I)).count() == 0: s.ouvrir()
        b = s.p.locator('#vues button.rt-volet').filter(has_text=re.compile(motif, re.I)).first
        if b.get_attribute('aria-expanded') != 'true': b.click(); s.p.wait_for_timeout(500)

    def bloc(s, nom):
        """les morceaux de texte qui vont du nom de l'aliment à l'aliment suivant"""
        t = s.texte(); autres = [n for n in NOMS if n != nom]; out = []
        for m in re.finditer(re.escape(nom), t):
            fin = min([t.find(a, m.end()) for a in autres if t.find(a, m.end()) >= 0] + [m.end() + 250])
            out.append(t[m.start():fin])
        return out

    def dans(s, nom, motif): return any(re.search(motif, b, re.I) for b in s.bloc(nom))
    def capture(s, n): s.p.evaluate('scrollTo(0,0)'); s.p.screenshot(path=str(CAPT / n), full_page=True)

    def gabarit(s, nom):
        petits = s.p.evaluate("""[...document.querySelectorAll('#vues button, #vues [role=button], #vues [role=tab], #vues summary, #vues select, #vues input:not([type=hidden]):not([type=checkbox]):not([type=radio])')]
          .filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return [(b.innerText || b.getAttribute('aria-label') || b.type || '').slice(0, 20), Math.round(r.width), Math.round(r.height)]; })
          .filter(x => x[1] < 44 || x[2] < 44)""")
        large = s.p.evaluate('document.documentElement.scrollWidth')
        note(not petits and large <= 390, '%s : 44 px au moins, largeur %s ≤ 390 %s' % (nom, large, petits[:5] or ''))

    def champ(s, motif_label, repli):
        l = s.p.get_by_label(re.compile(motif_label, re.I))
        for i in range(l.count()):
            if l.nth(i).is_visible() and l.nth(i).evaluate("e => /INPUT|TEXTAREA/.test(e.tagName)"): return l.nth(i)
        l = s.p.locator(repli)
        for i in range(l.count()):
            if l.nth(i).is_visible(): return l.nth(i)

    def changer(s, nom, kg, du=None, motif='essai', point=False):
        """« Changer un aliment » → choisir l'aliment → nouvelle valeur, date, motif. Ne valide rien."""
        s.onglet(r'^\s*Ration\s*$')
        direct = s.p.locator('#vues div:visible, #vues li:visible, #vues tr:visible').filter(has_text=nom).filter(has=s.p.locator('button', has_text=re.compile('^\\s*Changer\\s*$', re.I)))
        if direct.count():
            direct.last.locator('button', has_text=re.compile('^\\s*Changer', re.I)).first.click()
        else:
            s.toucher(r'changer')
            sel = s.p.locator('#vues select:visible, [role=dialog] select:visible')
            choisi = False
            for i in range(sel.count()):
                for o in sel.nth(i).locator('option').all():
                    if nom in o.inner_text(): sel.nth(i).select_option(value=o.get_attribute('value') if o.get_attribute('value') is not None else o.inner_text()); choisi = True; break
                if choisi: break
            if not choisi and s.bouton(re.escape(nom)): s.toucher(re.escape(nom))
        s.p.wait_for_timeout(300)
        v = s.champ(r'valeur|kg de MS|nouveau|nouvelle', '#vues input[inputmode=decimal]:visible, #vues input[type=number]:visible, [role=dialog] input[inputmode=decimal]')
        assert v, 'case de la nouvelle valeur introuvable ; écran : ' + s.texte()[:400]
        v.fill(('%g' % kg) if point else ('%g' % kg).replace('.', ',')); v.press('Tab')
        d = s.champ(r'date|à partir', '#vues input[type=date]')
        if d: d.fill((du or AUJ).isoformat())
        elif du: raise AssertionError('case de la date introuvable')
        m = s.champ(r'motif|pourquoi', '#vues textarea, #vues input[placeholder*=otif i]')
        if m: m.fill(motif)

    def voir(s): s.toucher(r'voir ce que (ça|ca) change|voir ce qui change|^\s*voir')

    def confirmer(s):
        """sur l'écran avant / après : « Enregistrer » (ou la confirmation demandée)"""
        c = s.p.locator('#vues input[type=checkbox]:visible')
        for i in range(c.count()): c.nth(i).check()
        if not s.toucher(r'enregistrer', False): s.toucher(r'confirmer|^\s*oui')
        s.p.wait_for_timeout(900)


def corriger_ms(t, nom, points):
    """baisse la MS d'un fourrage sur l'onglet « Matière sèche » : case si elle existe, sinon « − » par 0,5"""
    t.onglet(r'mati.re s.che')
    cadre = t.p.locator('#vues div:visible, #vues li:visible, #vues section:visible, #vues article:visible, #vues fieldset:visible, #vues tr:visible, #vues details:visible').filter(has_text=nom)
    moins = t.p.locator('button', has_text=re.compile(r'^\s*[−–-]'))
    bloc = cadre.filter(has=moins)
    if not bloc.count() and t.bouton(re.escape(nom)): t.toucher(re.escape(nom))
    assert bloc.count(), 'pas de bouton « − » près de %s ; écran : %s' % (nom, t.texte()[:500])
    bloc = bloc.last
    cases = bloc.locator('input:visible:not([type=date])')
    case = None
    for i in range(cases.count()):
        if not re.search('motif|pourquoi|mouill', (cases.nth(i).get_attribute('placeholder') or '') + (cases.nth(i).get_attribute('aria-label') or ''), re.I): case = cases.nth(i); break
    if case and case.is_editable(): case.fill(str(-points)); case.press('Tab')
    else:
        for _ in range(int(points * 2)):
            t.p.locator('#vues div:visible, #vues li:visible, #vues section:visible, #vues article:visible, #vues fieldset:visible, #vues tr:visible, #vues details:visible').filter(has_text=nom).filter(has=moins).last.locator('button', has_text=re.compile(r'^\s*[−–-]')).first.click()
    t.p.wait_for_timeout(300)


def parcours(nav, web, base, err):
    base.analyses([('A904', 'Herbe inventée', 25, AUJ - datetime.timedelta(days=8)), ('A906', 'Maïs du bas inventé', 35, AUJ - datetime.timedelta(days=8)),
                   ('A907', 'Maïs du haut inventé', 40, AUJ - datetime.timedelta(days=8))])
    k = Tel(nav, web, base, KEVIN, err)

    print('· 1. aucune ration dans l\'appli')
    k.ouvrir()
    note(base.etat().get('source') == 'feuille' and base.etat().get('active') is None, 'serveur : source « feuille », aucune version')
    x = k.texte()
    note(bool(PHRASE.search(x)), 'écran : « … lit encore l\'ancienne feuille. »')
    note('Ensilage de maïs' in x and 'Correcteur azoté' in x, 'écran : les aliments de l\'ancienne ration (feuille) s\'affichent')
    k.capture('1-ancienne.png'); k.gabarit('1. ancienne ration')
    k.p.click('#bMenu'); k.p.wait_for_timeout(300)
    note(k.p.locator('#menuListe').get_by_text(re.compile(r'^\s*Ration\s*$')).count() >= 1, 'menu de Kevin : « Ration » y est')

    print('· 2. Kevin enregistre la ration inventée')
    for code, nom, cat, _, ms in ALIMENTS:
        base.ecrire('aliments.ecrire', {'code': code, 'nom': nom, 'nomCourt': nom, 'categorie': cat, 'emplacement': 'Hangar', 'msDefaut': ms, 'du': '2026-01-01', 'au': '', 'alias': ''})
    base.ecrire('rationref.enregistrer', {'lot': LOT, 'du': (AUJ - datetime.timedelta(days=1)).isoformat(), 'lignes': lignes_ration(A901=1.9), 'motif': 'départ du test'})
    note(base.versions() == 1, 'serveur : première version écrite (par la base, comme point de départ)')
    k.p.wait_for_timeout(21000)   # une réponse de moins de 20 s n'est pas redemandée (socle, FRAIS_MS) : sans attendre, l'écran dit « La ration a changé depuis… », à raison
    k.ouvrir(); k.p.wait_for_timeout(2500); v0 = base.versions()
    k.changer('Foin inventé', 2, motif='un peu plus de foin')
    k.voir()
    note(base.versions() == v0, '« Voir ce que ça change » n\'écrit rien')
    x = k.texte(); note(bool(re.search(r'1,9', x)) and bool(re.search(r'\b2(,0+)?\b', x)), 'avant / après : 1,9 et 2 sont à l\'écran')
    k.capture('2-avant-apres.png'); k.gabarit('2. avant / après')
    k.confirmer()
    note(base.versions() == v0 + 1 and valeur(base, 'A901') == 2, '« Enregistrer » : une version de plus, foin à 2 kg de MS')
    k.ouvrir(); x = k.texte()
    c = base.etat().get('calcul') or {}
    note(abs((c.get('brutVache') or 0) - 50) < 0.01 and abs((c.get('kgMSVache') or 0) - 19.7) < 0.01, 'serveur : 50 kg brut, 19,7 kg MS')
    note(bool(re.search(r'\b50(,0+)? ?kg', x)) and bool(re.search(r'19,7', x)), 'écran : total 50 kg brut et 19,7 kg MS')
    pos = [x.find(n) for n in NOMS]
    note(all(p >= 0 for p in pos) and pos == sorted(pos), 'écran : les 7 aliments dans l\'ordre de chargement')
    note(k.dans('Herbe inventée', r'\b20(,0+)? ?kg') and k.dans('Maïs du bas inventé', r'\b16(,0+)? ?kg'), 'écran : herbe 20 kg, maïs du bas 16 kg bruts')
    note(bool(PHRASE.search(x)), 'ration de l\'appli enregistrée : la phrase « ancienne feuille » reste (vague 1)')
    k.onglet(r'Versions')   # lot 2 : les versions sont dans un volet replié
    note(bool(re.search((AUJ - datetime.timedelta(days=1)).strftime('%d/%m'), k.texte())), 'écran : l\'ancienne version est listée, avec sa date')
    k.onglet(r'^\s*Ration\s*$')
    k.capture('2-ration.png'); k.gabarit('2. ration')

    print('· 3. MS de l\'herbe à 20')
    corriger_ms(k, 'Herbe inventée', 5)
    k.capture('3-ms.png'); k.gabarit('3. matière sèche')
    for motif in (r'voir ce que', r'enregistrer|garder|valider', r'^\s*(oui|confirmer)'):
        if base.ms('A904') == 20: break
        m = k.champ(r'motif|pourquoi', '#vues input[placeholder*=otif i]')
        if m and not m.input_value(): m.fill('herbe mouillée')
        # le bouton « Enregistrer » le plus proche de l'herbe d'abord
        b = k.p.locator('#vues div:visible, #vues li:visible, #vues section:visible, #vues article:visible, #vues fieldset:visible, #vues tr:visible, #vues details:visible').filter(has_text='Herbe inventée').filter(has=k.p.locator('button', has_text=re.compile(motif, re.I)))
        if b.count(): b.last.locator('button', has_text=re.compile(motif, re.I)).first.click(); k.p.wait_for_timeout(900)
        else:
            if k.toucher(motif, False): k.p.wait_for_timeout(900)
    note(base.ms('A904') == 20, 'serveur : MS retenue de l\'herbe = 20 (%s)' % base.ms('A904'))
    k.ouvrir(); x = k.texte()
    note(k.dans('Herbe inventée', r'\b25(,0+)? ?kg'), 'écran « Ration » : herbe 25 kg bruts')
    note(bool(re.search(r'19,7', x)) and abs((base.etat()['calcul'].get('kgMSVache') or 0) - 19.7) < 0.01, 'les kg de MS ne bougent pas (19,7)')
    k.capture('3-herbe-25kg.png')
    k.onglet(r'mati.re s.che'); x = k.texte()
    note(bool(re.search(r'mouill', x, re.I)), 'onglet « Matière sèche » : « Mouillé aujourd\'hui » est proposé')

    print('· 4. maïs du bas à 33,6 % (nouvelle analyse dans la feuille)')
    base.analyses([('A904', 'Herbe inventée', 25, AUJ - datetime.timedelta(days=8)), ('A906', 'Maïs du bas inventé', 33.6, AUJ),
                   ('A907', 'Maïs du haut inventé', 40, AUJ - datetime.timedelta(days=8))])
    note(base.ms('A906') == 33.6 and base.ms('A904') == 20, 'serveur : maïs du bas 33,6 ; l\'herbe garde 20 (%s, %s)' % (base.ms('A906'), base.ms('A904')))
    k.fermer(); k = Tel(nav, web, base, KEVIN, err); k.ouvrir(); x = k.texte()
    note(k.dans('Maïs du bas inventé', r'\b16(,0+)? ?kg'), 'maïs du bas : 16 kg bruts, pas plus')
    note(bool(re.search(r'bloqu\w+ (à|a) 16', x, re.I)), 'c\'est écrit : « Bloqué à 16 kg »')
    note(bool(re.search(r'0,56 ?kg|0,6 ?kg', x)) and k.dans('Maïs du haut inventé', r'\b7,(06|1)\b'), 'écrit aussi : 0,56 kg de maïs du haut en plus (7,06 kg)')
    note(bool(re.search(r'\b55,(56|6|5)\b', x)) and bool(re.search(r'19,7', x)), 'total 55,56 kg brut, 19,7 kg MS')
    k.capture('4-bloque.png'); k.gabarit('4. bloqué')

    print('· 4 bis. nouvelle analyse de l\'herbe : la correction est gardée')
    base.analyses([('A904', 'Herbe inventée', 27, AUJ), ('A906', 'Maïs du bas inventé', 33.6, AUJ),
                   ('A907', 'Maïs du haut inventé', 40, AUJ - datetime.timedelta(days=8))])
    k.fermer(); k = Tel(nav, web, base, KEVIN, err); k.ouvrir(); k.onglet(r'mati.re s.che'); x = k.texte()
    note(base.ms('A904') == 22, 'serveur : analyse 27, correction −5 gardée : 22 %% (%s)' % base.ms('A904'))
    note(bool(re.search(r'nouvelle analyse ?: ?27 ?%.{0,80}gard\w+ ?: ?22 ?%', x, re.I)), 'écran : « Nouvelle analyse : 27 %. Ta correction de −5 est gardée : 22 %. »')

    print('· 5. deux aliments d\'un coup')
    k.ouvrir()                                       # l'écran a la version d'avant ; une autre saisie change l'orge entre-temps
    k.changer('Soja inventé', 1.9, motif='plus de soja')
    r = base.ecrire('rationref.enregistrer', {'lot': LOT, 'du': AUJ.isoformat(), 'lignes': lignes_ration(A902=1.7), 'motif': 'autre appareil'})
    assert r.get('ok'), 'mise en place du point 5 refusée : %s' % r.get('erreur')
    v0, n0, d0 = base.versions(), len(k.appels), len(k.dialogues)
    k.accepte = False
    k.voir(); k.confirmer()
    x = k.texte()
    demande = len(k.dialogues) > d0 or bool(re.search(r'deux aliments|2 aliments|plusieurs aliments|plus d.un aliment|un seul (changement|aliment)|confirm', x, re.I))
    ecrit = base.versions() - v0
    note(demande and ecrit == 0, 'l\'écran demande confirmation et rien n\'est écrit avant (%s version(s) écrite(s))' % ecrit)
    dit = x + ' ' + ' '.join(k.dialogues[d0:])
    note(bool(re.search('orge|A902', dit, re.I)) and bool(re.search('soja|A905', dit, re.I)), 'les deux aliments qui changent sont nommés')
    note(bool(re.search(r'Orge inventée[^A-Z]{0,30}\b(1,89|1,7)\b', x)), 'la confirmation montre, par son nom, que l\'orge change aussi (1,7 → 1,8), pas seulement un code')
    note(not any(d.get('confirme') for d in k.appels[n0:] if d.get('action') == 'rationref.enregistrer'), 'rien n\'est envoyé avec « confirme » avant le oui')
    k.capture('5-confirmation.png'); k.gabarit('5. confirmation')
    k.accepte = True
    if ecrit == 0:
        if not k.toucher(r'les deux|quand même|oui|confirm', False): k.confirmer()
        k.p.wait_for_timeout(900)
    note(base.versions() == v0 + 1 and valeur(base, 'A905') == 1.9, 'après le oui : une seule version de plus, soja à 1,9')

    print('· 6. date à venir')
    k.ouvrir(); v0, avant = base.versions(), valeur(base, 'A902')
    k.changer('Orge inventée', 2.2, du=A_VENIR, motif='plus tard', point=True)     # le point est accepté comme la virgule
    k.voir(); k.confirmer()
    note(base.versions() == v0 + 1, 'serveur : la version à venir est écrite')
    note(valeur(base, 'A902') == avant, 'serveur : la version active ne change pas avant la date')
    k.ouvrir(); k.onglet(r'Versions'); x = k.texte(); k.onglet(r'^\s*Ration\s*$')
    note(bool(re.search(A_VENIR.strftime(r'0?%d/%m|%d/%m').replace('0?0', '0?'), x)) or bool(re.search(r'\b%d (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)' % A_VENIR.day, x, re.I)), 'écran : la date à venir est montrée (%s)' % A_VENIR.strftime('%d/%m'))
    x = k.texte()
    note(k.dans('Orge inventée', r'\b%s ?kg' % ('%g' % (avant or 0)).replace('.', ',')), 'écran : l\'orge du jour reste à %s kg de MS' % avant)
    k.capture('6-a-venir.png'); k.gabarit('6. date à venir')

    print('· onglet « Aliments » et ordinateur')
    k.onglet(r'^\s*Aliments\s*$'); x = k.texte()
    note('Herbe inventée' in x and bool(re.search('ajouter un aliment', x, re.I)), 'onglet « Aliments » : la liste et « Ajouter un aliment »')
    k.capture('6b-aliments.png'); k.gabarit('6b. aliments')
    k.p.set_viewport_size({'width': 1280, 'height': 800}); k.p.wait_for_timeout(300)
    note(k.p.evaluate('document.documentElement.scrollWidth') <= 1280, '1 280 px : pas de défilement de côté')
    k.p.set_viewport_size({'width': 390, 'height': 844})

    print('· 7. un chauffeur ne voit pas la ration (lot 2 : il voit seulement « Ce qui a été distribué » dans la page Ration)')
    l = Tel(nav, web, base, LEA, err); l.ouvrir('accueil')
    l.p.click('#bMenu'); l.p.wait_for_timeout(300)
    # lot 2, décision de Kevin : « Ration » est dans le menu de tout le monde, en lecture du distribué seulement
    note(l.p.locator('#menuListe').get_by_text(re.compile(r'^\s*Ration\s*$')).count() == 1, 'menu du chauffeur : « Ration » y est')
    l.ouvrir('ration'); l.p.wait_for_timeout(1500); x = l.texte()
    note('Ce qui a été distribué' in x and l.p.locator('#rt-jour, #rt-bilan').count() == 0, 'page Ration du chauffeur : le distribué seul, ni bloc ration ni bilan')
    note(not any(n in x for n in NOMS) and not l.bouton('changer un aliment'), 'adresse #ration tapée par le chauffeur : rien de la ration')
    note(not any(str(d.get('action', '')).startswith('rationref.') for d in l.appels), 'le téléphone du chauffeur ne demande pas la ration')
    note(base.appel('rationref.etat', {'lot': LOT}, LEA).get('ok') is False, 'serveur : rationref.etat refusé au chauffeur')
    l.fermer()

    for n, (mode, quoi) in enumerate((('perdu_avant', 'rien n\'arrive à la base'), ('perdu_apres', 'la base reçoit, la réponse se perd'))):
        print('· 8. réseau coupé pendant « Enregistrer » : ' + quoi)
        k.mode = ''; k.ouvrir(); v0 = base.versions(); n0 = len(k.appels)
        k.changer('Minéral inventé', 1.0 + n * 0.1, motif='réseau')
        k.voir(); k.mode = mode; k.confirmer(); k.p.wait_for_timeout(1500)
        envois = [d for d in k.appels[n0:] if d.get('action') == 'rationref.enregistrer']
        note(len(envois) >= 1 and k.mode == 'coupe', '« Enregistrer » est parti et le réseau a lâché')
        x = lisse(k.p.inner_text('body'))
        note(bool(re.search(r'gard|en attente|partira|réseau revien|pas de réseau|pas encore envoy', x, re.I)), 'l\'écran le dit : gardé, partira')
        note(base.versions() == v0 + n, 'pendant la coupure, base : %d version de plus' % n)
        k.capture('8-%d-sans-reseau.png' % (n + 1)); k.gabarit('8. sans réseau')
        k.mode = ''
        k.p.evaluate("dispatchEvent(new Event('online'))"); k.p.wait_for_timeout(2500)
        k.ouvrir(); k.p.wait_for_timeout(2500)
        envois = [d for d in k.appels[n0:] if d.get('action') == 'rationref.enregistrer']
        note(base.versions() == v0 + 1, 'au retour : une seule version de plus (%d)' % (base.versions() - v0))
        note(len({d.get('_id') for d in envois}) == 1 and valeur(base, 'A903') == round(1.0 + n * 0.1, 2), 'même saisie renvoyée (un seul numéro), minéral à %g' % (1.0 + n * 0.1))
        n1 = len(k.appels); k.ouvrir(); k.p.wait_for_timeout(1500)
        note(not any(d.get('action') == 'rationref.enregistrer' for d in k.appels[n1:]), 'rouvert encore : plus rien à renvoyer')
    k.fermer()


if __name__ == '__main__':
    main()
