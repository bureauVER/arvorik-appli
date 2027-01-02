"""v0.6.3 – La pesée ne trompe plus et rien ne se perd (390 × 844, vrai socle HORS démo, API et lecteur de photo imités, données INVENTÉES).
   v0.6.4 : écran « Je charge » en liste (liste toujours ouverte, « Vide » au lieu de « Je commence la distribution », plus de « Garder quand même »).
   v0.6.7 (décision de Kevin : « il se garde seul, je peux corriger ») : le toucher « C'est bon » disparaît dans le cas normal. Le poids lu est gardé
   tout seul et reste affiché (#mg-garde) ; « C'est bon » ne reste que si la garde a échoué, ou sans 2e lecteur. Les 4 cas : lecture_v066_playwright.py.
   python3 tests/pesee_v063_playwright.py [dossier des captures]        (navigateur : CHROME=… si Chromium n'est pas trouvé)
   1. photo lue 105, reprise illisible : rien à confirmer, case vide ; 2e photo illisible : on tape, marqué « tapé », photo gardée ;
   2. pendant la lecture « Je lis la photo… » et rien d'autre ; « Non, je tape » 510, photo reprise lue 777 : l'appli propose 777 ;
   3. marques « lu », « tapé », « tapé, sans photo » : à l'écran et dans ce qui part (exemple, raison) ;
   4. photo prise, puis page rechargée (pendant et après la lecture) ou « Stop » : la photo et le chiffre sont encore là ;
   5. pesée refusée au retour du réseau, ou refusée en ligne : gardée, « À corriger », « Réessayer », « Je laisse tomber » ;
   6. « Mélangeuse de 10 t » : rien ne part avant le oui ; « Annuler la 10 t » remet les réglages d'avant ;
   7. cas normal : photo lue du premier coup = 1 toucher par aliment (la photo ; 2 avant la v0.6.7).
   8. mélangeuse finie : « faite » tout de suite (réponse en route, sans réseau, vieux plan, page rechargée), pas relancée sans confirmation ;
   9. téléphone qui ne peut plus rien garder (plein, ou mémoire muette) : envoi direct avec du réseau ; sans réseau, on dit quoi faire.
   Chaque partie est indépendante : un échec n'arrête pas les autres."""
import copy, datetime, json, os, pathlib, re, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright, expect

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/pesee_v063'); CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
expect.set_options(timeout=4000)


def note(c, m):
    (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


PLAN = {'tournees': [{'id': 'VL', 'titre': 'Vaches laitières', 'court': 'VL', 'lots': ['VL_BREHAND'], 'jours': 1, 'animaux': 50, 'repartition': {'VL_BREHAND': 1},
                      'lignes': [{'code': 'T1', 'aliment': 'Foin test', 'cible': 105, 'ms': 85}, {'code': 'T2', 'aliment': 'Herbe test', 'cible': 777, 'ms': 20}, {'code': 'T3', 'aliment': 'Orge test', 'cible': 510, 'ms': 87}]}],
        'validation': {'etat': 'auto'}, 'refus': {}, 'faits': {}, 'bouses': {'VL_BREHAND': {'niveau': 'normales', 'prenom': 'Tom', 'heure': '06:00'}}, 'chauffeur': 'Matteo', 'personnes': [], 'ms': {'jours': '1,4', 'fourrages': [], 'faites': {}}, 'ration': []}
# lecteur imité : __lit = suite des réponses (nombre, ou null = illisible) ; __delai = durée de la lecture
LECTEUR = '''window.__lit = []; window.__delai = 60; window.__nbLectures = 0;
window.lireAfficheur7 = () => { window.__nbLectures++; const n = window.__lit.length ? window.__lit.shift() : null; return new Promise(r => setTimeout(() => r(n === null ? {nombre: null, confiance: 0, texte: ''} : {nombre: n, confiance: 95, texte: String(n)}), window.__delai)); };
window.lireAfficheur7.reduire = x => x;'''


class Tel:
    """un téléphone : page, appels reçus par le serveur imité, refus voulus"""
    def __init__(self, nav, base, plan=None, prenom='Matteo', role='chauffeur', version='0.6.2'):
        self.appels, self.refuse, self.err, self.base = [], {}, [], base
        self.version = version
        self.dernier = None   # le 2e lecteur imité lit comme le téléphone
        self.plan, self.faits, self.retenir, self.retenus, self.coupe = copy.deepcopy(plan or PLAN), {}, set(), [], False
        profil = {'utilisateur': {'prenom': prenom, 'role': role}, 'droits': {}, 'reglages': {'acces.semaine_test': 'non', 'melangeuse.temps_melange_min': '0'}, 'personnes': []}

        def api(route):
            if self.coupe: return route.abort()
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); self.appels.append(d)
            if a == 'melangeuse.fin' and a not in self.refuse: self.finie(d)
            if a in self.refuse: r = {'ok': False, 'erreur': self.refuse[a]}
            elif a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a in ('melangeuse.plan', 'melangeuse.fin'): r = dict(self.plan, ok=True, heure=datetime.datetime.now().strftime('%H:%M'), faits=dict(self.faits))
            elif a == 'melangeuse.lire': r = {'ok': True, 'nombre': self.dernier, 'complet': True, 'negatif': False}
            elif a == 'melangeuse.controler': r = {'ok': True, 'relues': 0, 'desaccords': []}
            else: r = {'ok': True, 'recu': True}
            r['version'] = self.version
            rep = lambda: route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))
            if a in self.retenir: self.retenus.append(rep)
            else: rep()
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(5000)
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route('**/lecture7.js*', lambda r: r.fulfill(content_type='application/javascript', body=LECTEUR))
        c.route(API + '**', api)
        c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        self.p = p = c.new_page()
        p.on('pageerror', lambda e: self.err.append(str(e)))
        self.dialogues, self.reponse = [], True
        def dialogue(d):
            self.dialogues.append(d.message); d.accept() if self.reponse else d.dismiss()
        p.on('dialog', dialogue)
        p.goto(base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
        self.ouvrir()

    def replanifier(self, plan, n):      # nouveau plan du serveur : le téléphone oublie l'ancien et se rouvre
        self.plan = plan; self.p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => localStorage.removeItem(k))"); self.ouvrir(n)
    def finie(self, d): self.faits[d['tournee']] = {'chauffeur': 'Matteo', 'fin': d['fin'], 'duree': 1, 'hors': 0}
    def lacher(self):
        self.retenir.clear()
        while self.retenus: self.retenus.pop(0)()
    def charger(self, *kg):
        for n in kg: self.garder(n)
    def seq(self): return self.p.evaluate("(JSON.parse(localStorage.getItem('arvorik_mel_v03')) || {}).seq || 0")
    def garder(self, n):
        """photo d'un poids lu : gardé tout seul (sans 2e lecteur : 2e photo, puis « C'est bon »)"""
        n0 = self.seq(); fini = lambda: self.seq() > n0 or self.p.locator('#mg-bon').count() or self.p.evaluate("/Reprends/.test((document.querySelector('#mg-lu') || {}).textContent)")
        self.lire(n); self.photo(); self.attendre(fini)
        if self.seq() == n0 and not self.p.locator('#mg-bon').count(): self.lire(n); self.photo(); self.p.wait_for_selector('#mg-bon')
        if self.p.locator('#mg-bon').count(): self.p.click('#mg-bon')
        assert self.attendre(lambda: self.seq() > n0), f'{n} pas gardé : ' + self.lu()
        self.p.wait_for_timeout(100)
    def finir(self):
        """0.7.3 : jusqu'à « Terminé ». Prépa guidée (contrat § F) : « Vaches servies », « C'est ajouté », 3 min (horloge avancée), « Fait » par box.
           « Terminé » plus d'une minute après le début de la distribution, comme en vrai (sinon : « C'est vraiment fini ? »)."""
        p = self.p; p.click('#mg-melok'); p.click('[data-auge=vide]')
        p.evaluate('(() => { const n = Date.now; let plus = 0; window.__now = n; window.__avance = s => { plus += s * 1000; }; Date.now = () => n() + plus; })()')
        for _ in range(12):
            p.wait_for_selector('#mg-servi, #mg-ajoute, #mg-prepachrono, #mg-boxfait, #mg-fin')
            if p.locator('#mg-servi').count(): p.click('#mg-servi')
            elif p.locator('#mg-ajoute').count(): p.click('#mg-ajoute')
            elif p.locator('#mg-prepachrono').count(): p.evaluate('__avance(181)'); p.wait_for_selector('#mg-prepachrono', state='detached')
            elif p.locator('#mg-boxfait').count(): p.click('#mg-boxfait')
            else: break
        p.evaluate('__avance(61)'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv'); p.evaluate('Date.now = window.__now')
    def puces(self): return [lisse(x) for x in self.p.locator('.mg-puce > span').all_inner_texts()]   # 0.7.3 : le nom seul (la liste du jour écrit aussi kilos et heure)

    def ouvrir(self, n=''):
        self.p.goto(self.base + f'index.html?x={n}#m/melangeuse')
        self.p.wait_for_selector('.mg-corps #mg-action, .mg-mode', timeout=10000)

    def commencer(self): self.p.click('#mg-go'); self.p.wait_for_selector('#mg-val', state='attached')

    def lire(self, *n, delai=60):
        self.dernier = next((x for x in reversed(n) if x is not None), None)
        self.p.evaluate('([n, d]) => { window.__lit = n; window.__delai = d; }', [list(n), delai])

    def photo(self):
        with self.p.expect_file_chooser() as fc: self.p.click('.pe-prendre')
        fc.value.set_files({'name': 'balance.png', 'mimeType': 'image/png', 'buffer': png_chiffres()})

    def lu(self): return lisse(self.p.inner_text('#mg-lu'))
    def attendre_lu(self, t): expect(self.p.locator('#mg-lu')).to_contain_text(t)
    def case(self): return self.p.input_value('#mg-val')
    def pesees(self): return [d for d in self.appels if d.get('action') == 'melangeuse.pesee']
    def attendre(self, f, ms=4000):
        for _ in range(ms // 50):
            if f(): return True
            self.p.wait_for_timeout(50)
        return bool(f())
    def file(self): return self.p.evaluate('ARVORIK.socle.file()')
    def image(self, nom): self.p.screenshot(path=str(CAPT / nom), full_page=True)


def reprise_illisible(T):
    t = T(); p = t.p; t.commencer()
    t.ctx.set_offline(True); t.lire(300, None, None); t.photo(); t.attendre_lu('Reprends la photo')      # 300 pour 105, sans 2e lecteur : pas montré
    note('300' not in t.lu() and t.case() == '' and p.locator('#mg-bon').count() == 0, f'1. chiffre loin du prévu, pas vérifié : pas montré ({t.lu()!r})')
    p.evaluate("ARVORIK.socle.aller('accueil'); ARVORIK.socle.aller('melangeuse')"); p.wait_for_selector('.pe-prendre'); p.evaluate("() => { const k = 'arvorik_mel_v03', c = JSON.parse(localStorage.getItem(k)); c.sais = null; localStorage.setItem(k, JSON.stringify(c)); }"); t.ctx.set_offline(False); t.ouvrir('b')
    t.lire(None, None, delai=700); t.photo(); p.wait_for_timeout(350)
    note('300' not in t.lu() and t.case() == '', f'1. pendant la nouvelle lecture, aucun ancien chiffre ({t.lu()!r}, case {t.case()!r})')
    p.wait_for_timeout(900)
    note(t.lu() == "Je n'arrive pas à lire. Reprends la photo.", f'1. reprise illisible : {t.lu()!r}')
    note(t.case() == '' and p.locator('#mg-bon').count() == 0 and p.is_disabled('#mg-ok'), f'1. case vide, rien à confirmer (case {t.case()!r})')
    t.image('1_illisible.png')
    t.photo(); t.attendre_lu('Tape le poids')
    p.fill('#mg-val', '104'); p.click('#mg-ok'); expect(p.locator('.mg-alim')).to_contain_text('Herbe test')
    t.attendre(lambda: t.pesees()); d = t.pesees()[0]
    note(d['lu'] is None and d['saisi'] == 104 and bool(d['photo']) and d.get('exemple') == 'poids tapé', f"1 et 3. 2e photo illisible : poids tapé, photo jointe, marqué « tapé » ({d['lu']}, {d['saisi']}, {d.get('exemple')!r})")
    expect(p.locator('.mg-mode-plan .mg-liste')).to_be_visible()
    note('104' in p.inner_text('.mg-grille') and p.locator('.mg-grille .mg-marque').first.inner_text() == 'tapé', '3. « tapé » affiché dans la liste des aliments')
    note(not t.err, f'1. aucune erreur de page {t.err[:2]}')


def tape_puis_photo(T):
    t = T(); p = t.p; t.commencer()
    t.garder(105); expect(p.locator('.mg-alim')).to_contain_text('Herbe test')
    t.lire(500, None, 777, delai=700); t.photo(); p.wait_for_timeout(350)
    note(t.lu() == 'Je lis la photo…' and t.case() == '' and p.is_disabled('#mg-ok') and p.is_disabled('#mg-val'), f'2. pendant la lecture : {t.lu()!r} et rien d\'autre')
    t.attendre_lu("Reprends la photo"); p.evaluate('window.__delai = 60'); t.photo(); t.attendre_lu('Tape le poids'); p.fill('#mg-val', '510')      # 500 lu, 777 par le 2e lecteur : pas d'accord
    t.photo(); t.attendre(lambda: len(t.pesees()) == 2)
    note(len(t.pesees()) == 2 and '777 kg' in lisse(p.inner_text('#mg-garde')), '2. 510 en train d\'être tapé, puis photo reprise lue 777 : c\'est 777 qui est gardé et montré')
    t.image('2_photo_reprise.png')
    expect(p.locator('.mg-alim')).to_contain_text('Orge test'); t.attendre(lambda: len(t.pesees()) == 2); d = t.pesees()[1]
    note(d['lu'] == 777 and d['saisi'] == 777 and d['corrige'] is False and d.get('exemple') == 'poids lu', '2. enregistré : 777, marqué « lu »')
    # deux photos coup sur coup : la lecture en retard de la première ne compte pas
    t.lire(400, 510, delai=900); t.photo(); p.wait_for_timeout(200); p.evaluate('window.__delai = 60'); t.photo(); t.attendre(lambda: len(t.pesees()) == 3); p.wait_for_timeout(1300)
    note([d['saisi'] for d in t.pesees()] == [105, 777, 510], f"2. lecture en retard d'une photo remplacée : ignorée ({[d['saisi'] for d in t.pesees()]})")


def sans_photo(T):
    t = T(); p = t.p; t.commencer()
    note(p.locator('#mg-panne button').count() == 0 and p.is_disabled('#mg-val'), '3. avant d\'essayer la photo : aucun moyen de taper')
    with p.expect_file_chooser(): p.click('.pe-prendre')          # l'appareil ne donne rien
    p.click('#mg-panne button'); p.click('#mg-panne [data-raison]'); p.fill('#mg-val', '105'); t.image('3_sans_photo.png'); p.click('#mg-ok')
    expect(p.locator('.mg-alim')).to_contain_text('Herbe test'); t.attendre(lambda: t.pesees()); d = t.pesees()[0]
    note(d['photo'] is None and d['raison'].startswith('tapé, sans photo : ') and d['exemple'] == 'poids tapé, sans photo', f"3. appareil en panne : {d['raison']!r}")
    expect(p.locator('.mg-mode-plan .mg-liste')).to_be_visible(); note(p.locator('.mg-grille .mg-marque').first.inner_text() == 'tapé, sans photo', '3. « tapé, sans photo » affiché dans la liste')
    note(len(lisse(d['raison'])) <= 120 and len(d['exemple']) <= 60, '3. les textes tiennent dans les colonnes du serveur')


def rechargement(T):
    t = T(); p = t.p; t.commencer()
    t.lire(80); t.photo(); t.attendre_lu("J'ai lu 80"); p.wait_for_timeout(200)      # 80 pour 105 : il en manque, l'appli pose la question
    t.ouvrir(1); p.wait_for_timeout(500)
    note(p.is_visible('.pe-apercu img') and "J'ai lu 80 kg" in t.lu() and p.is_visible('[data-manque=continue]'), f'4. page rechargée : photo et chiffre à confirmer retrouvés ({t.lu()!r})')
    note(p.evaluate('window.__nbLectures') == 0, '4. la photo déjà lue n\'est pas relue')
    t.image('4_recharge.png')
    p.click('#mg-stop'); p.wait_for_selector('#mg-rallume'); p.click('#mg-rallume'); p.wait_for_timeout(300)
    note(p.is_visible('.pe-apercu img') and "J'ai lu 80 kg" in t.lu(), '4. « Stop » puis « Je rallume » : photo et chiffre encore là')
    p.click('#mg-reduire'); p.wait_for_timeout(200)
    note("J'ai lu 80 kg" in t.lu(), '4. « Réduire » : pareil'); p.click('#mg-agrandir')
    p.click('[data-manque=continue]'); expect(p.locator('.mg-alim')).to_contain_text('Herbe test'); t.attendre(lambda: t.pesees())
    note(len((t.pesees()[0].get('photo') or {}).get('base64', '')) > 100, '4. la photo retrouvée part avec la pesée')
    t.lire(777, delai=60000); t.photo(); t.attendre_lu('Je lis la photo'); p.wait_for_timeout(300); t.ouvrir(2); p.wait_for_timeout(400)
    note(p.is_visible('.pe-apercu img') and p.evaluate('window.__nbLectures') == 1, '4. rechargée PENDANT la lecture : la photo est là et la lecture repart')
    t.lire(777, delai=800); t.photo(); p.wait_for_timeout(300); p.click('#mg-stop'); p.wait_for_timeout(1000); n = len(t.pesees()); p.click('#mg-rallume'); t.attendre(lambda: len(t.pesees()) == 2)
    note(n == 1 and len(t.pesees()) == 2 and '777 kg' in lisse(p.inner_text('#mg-garde')), f'4. « Stop » pendant la lecture : gardé seulement au retour, quand le chiffre est montré ({n})')
    t.lire(None, None); t.photo(); t.attendre_lu('Reprends'); t.photo(); t.attendre_lu('Tape le poids'); p.fill('#mg-val', '505'); t.ouvrir(3); p.wait_for_timeout(400)
    note(t.case() == '505' and p.is_visible('.pe-apercu img'), '4. chiffre en train d\'être tapé : retrouvé aussi')
    note(not t.err, f'4. aucune erreur de page {t.err[:2]}')


def refus_serveur(T):
    t = T(); p = t.p; t.commencer()
    t.ctx.set_offline(True); t.refuse['melangeuse.pesee'] = 'Pesée refusée pour le test.'
    t.garder(105); expect(p.locator('.mg-alim')).to_contain_text('Herbe test'); p.wait_for_timeout(200)
    txt = lisse(p.inner_text('.mg-mode'))
    note(len(t.file()) == 1 and 'Gardé sur le téléphone' in txt and 'Parti' not in txt, '5. sans réseau : gardée, et l\'écran le dit')
    t.ctx.set_offline(False); t.attendre(lambda: t.pesees()); p.wait_for_timeout(500)
    f = t.file()
    note(len(f) == 1 and f[0].get('refus', {}).get('message') == 'Pesée refusée pour le test.' and len(f[0]['donnees']['photo']['base64']) > 100, f'5. refusée au retour du réseau : encore dans le téléphone, avec sa photo ({len(f)})')
    note('À corriger' in p.inner_text('.mg-mode') and 'Pesée refusée pour le test.' in p.inner_text('.mg-mode'), '5. « À corriger » dit pendant le chargement, avec le message du serveur')
    t.image('5_a_corriger_chargement.png')
    # les suivantes ne sont pas bloquées
    t.refuse.clear(); t.garder(777); t.attendre(lambda: len(t.pesees()) == 2); p.wait_for_timeout(300)
    note(len(t.file()) == 1 and 'Herbe test : 777 kg (lu) · Parti' in lisse(p.inner_text('#mg-etats')), '5. la pesée suivante part quand même : « Parti »')
    t.ouvrir(1); p.click('#mg-etats [data-corriger]'); p.wait_for_selector('#infoFile [data-saisie-refus]')
    c = lisse(p.inner_text('#infoFile')); t.image('5_a_corriger_appli.png')
    note('À corriger : 1' in c and 'Foin test · 105 kg' in c and 'Pesée refusée pour le test.' in c and p.locator('#infoFile button').all_inner_texts() == ['Réessayer', 'Je laisse tomber'], f'5. « Cette appli », après rechargement : {c[:150]!r}')
    note(p.is_visible('#barre') and '1 saisie à corriger' in p.inner_text('#bandeau'), '5. bandeau « 1 saisie à corriger », menu visible')
    t.reponse = False; p.click('[data-abandon]'); p.wait_for_timeout(300)
    note(len(t.dialogues) == 1 and len(t.file()) == 1, '5. « Je laisse tomber » demande une confirmation ; non = rien d\'effacé')
    t.refuse['melangeuse.pesee'] = 'Encore non.'; p.click('[data-reessayer]'); t.attendre(lambda: len(t.pesees()) == 3); p.wait_for_timeout(400)
    note(len(t.file()) == 1 and 'Encore non.' in p.inner_text('#infoFile'), '5. « Réessayer », encore refusée : toujours gardée, nouveau message')
    t.refuse.clear(); p.click('[data-reessayer]'); t.attendre(lambda: len(t.pesees()) == 4); p.wait_for_timeout(400)
    note(t.file() == [] and 'Tout est envoyé' in p.inner_text('#infoFile') and t.pesees()[3]['_id'] == t.pesees()[0]['_id'], '5. « Réessayer », acceptée : partie, plus rien à corriger')


def refus_en_ligne(T):
    t = T(); p = t.p; t.commencer()
    t.refuse['melangeuse.pesee'] = 'Poids net impossible.'
    t.garder(105); t.attendre(lambda: t.pesees()); p.wait_for_timeout(400)
    f = t.file(); note(len(f) == 1 and f[0].get('refus', {}).get('message') == 'Poids net impossible.', f'5. pesée refusée EN LIGNE : gardée aussi ({len(f)})')
    t.refuse.clear(); t.refuse['melangeuse.fin'] = 'Fin refusée pour le test.'
    for n in (777, 510):
        t.garder(n)
    p.click('#mg-melok'); p.click('[data-auge=vide]'); p.evaluate('(() => { const n = Date.now; window.__now = n; Date.now = () => n() + 61000; })()'); p.click('#mg-fin'); p.evaluate('Date.now = window.__now'); t.attendre(lambda: any(d.get('action') == 'melangeuse.fin' for d in t.appels)); p.wait_for_timeout(500)
    txt = lisse(p.inner_text('#mg-action'))
    note('Chargement enregistré' not in txt and 'À corriger' in txt and len(t.file()) == 2, f'5. fin de chargement refusée : gardée, pas dite « enregistrée » ({txt[:90]!r})')
    t.ouvrir(1); p.evaluate("ARVORIK.socle.aller('appli')"); p.wait_for_selector('[data-abandon]'); p.locator('[data-abandon]').first.click(); p.wait_for_timeout(300)
    note(len(t.file()) == 1, '5. « Je laisse tomber », confirmé : effacée, l\'autre reste')
    note(not t.err, f'5. aucune erreur de page {t.err[:2]}')


PLEIN = "() => { IDBObjectStore.prototype.put = () => { throw new Error('plein'); }; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'arvorik_file_v3') throw new Error('plein'); return o.call(this, k, v); }; }"
MUETTE = "() => { const f = () => ({}); IDBDatabase.prototype.transaction = () => ({objectStore: () => ({put: f, get: f, getAll: f, delete: f})}); }"
LS_PLEIN = "() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'arvorik_file_v3') throw new Error('plein'); return o.call(this, k, v); }; }"


def memoire_pleine(T):
    t = T(); p = t.p; t.commencer(); t.ctx.set_offline(True); p.evaluate(PLEIN); t.lire(105); t.photo()
    p.wait_for_selector('#mg-bon'); p.wait_for_timeout(500); txt = lisse(p.inner_text('.mg-mode')); t.image('9_ni_memoire_ni_reseau.png')
    note('ni gardé ni envoyé' in txt and 'Note sur un papier : Foin test, 105 kg' in txt and 'Libère de la place' in txt, '9. ni mémoire ni réseau : l\'écran dit quoi faire')
    note("J'ai lu 105 kg" in txt and 'Foin test' in p.inner_text('.mg-alim') and p.is_visible('.pe-apercu img'), '9. rien de l\'écran n\'est perdu (aliment, photo, chiffre)')
    t.ctx.set_offline(False); p.wait_for_timeout(200); p.click('#mg-bon'); t.attendre(lambda: t.pesees()); p.wait_for_timeout(300)
    note(len(t.pesees()) == 1 and 'Herbe test' in p.inner_text('.mg-alim'), '9. le réseau revient : le même poids part au toucher suivant')
    # avec du réseau : envoi direct, le chauffeur continue jusqu'au bout
    t.charger(777, 510); t.finir()
    note([d['saisi'] for d in t.pesees()] == [105, 777, 510] and all(d['photo'] for d in t.pesees()) and 'VL' in t.faits, f"9. mémoire pleine, avec du réseau : pesées et fin parties directement ({[d['saisi'] for d in t.pesees()]})")
    note('Chargement enregistré' in p.inner_text('#mg-action') and 'Parti' in p.inner_text('#mg-etats'), '9. et l\'écran dit « Parti »')
    note(not t.err, f'9. aucune erreur de page {t.err[:2]}')


def memoire_muette(T):
    for nom, js, secours in (('localStorage bon', MUETTE, True), ('localStorage plein', MUETTE, False)):
        t = T(); p = t.p; t.commencer(); t.lire(105, delai=900); t.photo(); p.wait_for_timeout(500); p.evaluate(js)
        if not secours: p.evaluate(LS_PLEIN)
        t.attendre_lu("J'ai lu"); p.wait_for_timeout(1300)
        note('Un instant' in p.inner_text('#mg-msg'), f'9. mémoire muette ({nom}) : l\'écran dit d\'attendre')
        t.attendre(lambda: t.pesees() and 'Herbe test' in p.inner_text('.mg-alim'), 6000)
        note(len(t.pesees()) == 1 and 'Herbe test' in p.inner_text('.mg-alim'), f'9. mémoire muette ({nom}) : la pesée part et on continue')
        t.charger(777); note(t.attendre(lambda: len(t.pesees()) == 2, 3000), f'9. mémoire muette ({nom}) : la suivante sans attendre')
        note(not t.err, f'9. aucune erreur de page {t.err[:2]}')


GEN = {'id': 'GEN', 'titre': 'Génisses test', 'court': 'Génisses', 'lots': ['GEN_HANGAR'], 'jours': 1, 'animaux': 20, 'repartition': {'GEN_HANGAR': 1}, 'lignes': [{'code': 'T1', 'aliment': 'Foin test', 'cible': 200, 'ms': 85}]}


def deja_faite(T):
    def tel():
        t = T(); t.replanifier(dict(PLAN, tournees=PLAN['tournees'] + [GEN]), 'g'); t.p.wait_for_selector('.mg-puce >> nth=1'); return t
    # a. « Tournée suivante » avant la réponse du serveur
    t = tel(); p = t.p; t.commencer(); t.charger(105, 777, 510); t.retenir.add('melangeuse.fin'); t.finir()
    note(t.puces() == ['✓ VL', 'Génisses'], f'8. finie : ✓ tout de suite, réponse encore en route ({t.puces()})')
    p.click('#mg-suiv'); p.wait_for_timeout(200)
    note(t.puces() == ['✓ VL', 'Génisses'] and 'Génisses test' in p.inner_text('.mg-tete'), f'8. « Tournée suivante » avant la réponse : ✓ reste ({t.puces()})')
    p.locator('.mg-puce').first.click(); txt = lisse(p.inner_text('.mg-corps')); t.image('8_faite_gardee.png')
    note('Chargement fait' in txt and 'Gardé sur le téléphone' in txt, '8. elle est dite faite, « Gardé sur le téléphone »')
    t.lacher(); p.wait_for_timeout(600); txt = lisse(p.inner_text('.mg-corps'))
    note(t.puces() == ['✓ VL', 'Génisses'] and 'Chargement fait' in txt and 'Gardé sur le téléphone' not in txt, '8. la réponse arrive : l\'écran suit tout seul, sans toucher')
    # b. réseau coupé, page rechargée avec le vieux plan gardé
    t = tel(); p = t.p; t.commencer(); t.charger(105, 777, 510); t.attendre(lambda: len(t.pesees()) == 3); t.ctx.set_offline(True); t.finir(); p.click('#mg-suiv'); p.wait_for_timeout(200)
    note(t.puces() == ['✓ VL', 'Génisses'], f'8. sans réseau : ✓ ({t.puces()})')
    p.locator('.mg-puce').first.click(); t.reponse = False; n = len(t.dialogues)
    note(lisse(p.inner_text('#mg-go')) == 'Recommencer un chargement', f"8. sans réseau, sur la faite : {p.inner_text('#mg-go')!r}")
    p.click('#mg-go'); p.wait_for_timeout(200)
    note(len(t.dialogues) == n + 1 and 'déjà faite' in t.dialogues[-1] and p.locator('.mg-mode').count() == 0, f'8. la relancer demande un oui ; non = rien ({t.dialogues[-1:]})')
    t.coupe = True; t.ctx.set_offline(False); t.ouvrir(7); p.wait_for_timeout(400)
    note(t.puces() == ['✓ VL', 'Génisses'], f'8. page rechargée, serveur muet, vieux plan : toujours ✓ ({t.puces()})')
    t.coupe = False; p.evaluate('ARVORIK.socle.viderFile()'); t.attendre(lambda: 'VL' in t.faits); p.wait_for_timeout(500)
    note(t.puces() == ['✓ VL', 'Génisses'] and t.file() == [], '8. réseau revenu : partie, toujours ✓')
    # c. fin refusée puis laissée tomber : à refaire
    t = tel(); p = t.p; t.refuse['melangeuse.fin'] = 'Non.'; t.commencer(); t.charger(105, 777, 510); t.finir(); p.wait_for_timeout(400); p.click('#mg-suiv'); p.locator('.mg-puce').first.click()
    note('À corriger' in p.inner_text('.mg-corps') and t.puces()[0] == '✓ VL', '8. fin refusée : faite, « À corriger »')
    p.evaluate("ARVORIK.socle.aller('appli')"); p.click('[data-abandon]'); p.wait_for_timeout(300); p.evaluate("ARVORIK.socle.aller('melangeuse')"); p.wait_for_timeout(500)
    note(t.puces() == ['VL', 'Génisses'], f'8. laissée tomber : à faire de nouveau ({t.puces()})')
    # d. la 2e VL chargée d'abord : le serveur renumérote (faite = VL1) ; la marque du téléphone ne cache pas celle qui reste
    t = T(); p = t.p; v = t.plan['tournees'][0]; t.replanifier(dict(PLAN, tournees=[dict(v, id='VL1', court='VL 1'), dict(v, id='VL2', court='VL 2')]), 'd')
    t.finie = lambda d: t.faits.update(VL1={'chauffeur': 'Matteo', 'fin': d['fin'], 'duree': 1, 'hors': 0})
    p.locator('.mg-puce').nth(1).click(); t.commencer(); t.charger(105, 777, 510); t.finir(); p.wait_for_timeout(500); p.click('#mg-suiv'); p.wait_for_timeout(200)
    note(t.puces() == ['✓ VL 1', 'VL 2'], f'8. renumérotée par le serveur : l\'autre reste à faire ({t.puces()})')
    note(not t.err, f'8. aucune erreur de page {t.err[:2]}')
    # e. page « Avant la mélangeuse » : la mélangeuse finie sans réseau est comptée
    t = T(); p = t.p
    c = t.ctx.new_page(); c.goto((RACINE / 'tests' / 'alim.html').as_uri() + '?melangeuse.vl_calcul=appli&melangeuse.vl_planning=semaine&melangeuse.vl_max_kg=10000&qui=Kevin&vue=melangeuse'); c.wait_for_selector('#mg-10t')
    plan = c.evaluate("ARVORIK.modules.melangeuse.demo.vljour({vaches: 200})"); c.close(); t.replanifier(plan, 'e')
    p.click('#mg-avant'); av = lisse(p.inner_text('.av-tot b')); p.click('.mg-onglets [data-o=chargement]')
    p.click('#mg-go'); p.wait_for_selector('#mg-val', state='attached'); t.attendre(lambda: any(d.get('action') == 'melangeuse.plan' for d in t.appels)); t.ctx.set_offline(True)
    while p.locator('#mg-val').count():
        n = int(re.sub(r'\D', '', p.inner_text('.mg-kg'))); t.charger(n)
    t.finir(); p.click('.mg-onglets [data-o=avant]'); ap = lisse(p.inner_text('.av-tot b')); txt = lisse(p.inner_text('.mg-corps')); t.image('8_avant_hors_reseau.png')
    k = lambda x: int(re.sub(r'\D', '', x))
    note('1 mélangeuse déjà faite' in txt and k(ap) < k(av) - 1000, f'8. page « Avant », sans réseau : 1 déjà faite, reste {ap} (avant {av})')


def cas_normal(T):
    t = T(); p = t.p; t.commencer()
    p.evaluate("window.__touchers = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__touchers++; }, true)")
    t.lire(105, 777, 510)
    for nom, n in (('Foin test', 105), ('Herbe test', 777), ('Orge test', 510)):
        expect(p.locator('.mg-alim')).to_contain_text(nom); t.photo(); expect(p.locator('#mg-garde')).to_contain_text(str(n))
    p.wait_for_selector('#mg-melok'); t.attendre(lambda: len(t.pesees()) == 3)
    note(p.evaluate('window.__touchers') == 3 and [d['saisi'] for d in t.pesees()] == [105, 777, 510] and not t.dialogues, f"7. cas normal : {p.evaluate('window.__touchers')} touchers pour 3 aliments (1 par aliment, 2 avant)")


def dix_tonnes(nav):
    c = nav.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Europe/Paris', locale='fr-FR'); c.set_default_timeout(5000); p = c.new_page()
    vus, rep = [], [False]
    p.on('dialog', lambda d: (vus.append(lisse(d.message)), d.accept() if rep[0] else d.dismiss()))
    p.goto((RACINE / 'tests' / 'alim.html').as_uri() + '?melangeuse.vl_calcul=appli&melangeuse.vl_planning=semaine&melangeuse.vl_max_kg=10000&qui=Kevin&vue=melangeuse')
    p.wait_for_selector('#mg-10t')
    p.evaluate("() => { const D = ARVORIK.modules.melangeuse.demo, f = D.vljour; window.__vl = []; D.vljour = d => { window.__vl.push(d); return f(d); }; }")
    plan = lambda: p.evaluate("JSON.stringify([ARVORIK.modules.melangeuse.demo.plan().tournees.map(t => [t.id, t.lignes]), ARVORIK.demoAlim.mel.vlParams || {}])")
    avant = plan()
    p.click('#mg-10t'); p.wait_for_timeout(400)
    note(vus == ['Lancer une mélangeuse de 10 000 kg ?'] and p.evaluate('window.__vl.length') == 0 and p.locator('.mg-mode').count() == 0 and plan() == avant, f'6. 10 t : question posée {vus}, « non » = rien ne part, rien ne change')
    rep[0] = True; p.click('#mg-10t'); p.wait_for_function('window.__vl.length === 1'); p.wait_for_timeout(300)
    note(p.evaluate('window.__vl[0].dixT') == 1 and plan() != avant and p.inner_text('#mg-annuler10') == 'Annuler la 10 t', '6. « oui » : la 10 t part, « Annuler la 10 t » est là')
    p.screenshot(path=str(CAPT / '6_annuler_10t.png'), full_page=True)
    p.click('#mg-annuler10'); p.wait_for_selector('#mg-10t'); p.wait_for_timeout(300)
    note(plan() == avant and p.evaluate('window.__vl[1].dixT') == 'auto' and 'annulée' in p.inner_text('#mg-msg'), '6. annulée : le plan et les réglages du serveur sont ceux d\'avant')
    # depuis la page « Avant », avec des réglages déjà posés puis changés, et la 2e mélangeuse choisie
    p.evaluate("ARVORIK.modules.melangeuse.demo.vljour({vaches: 90, mel2Quand: 'soir', mel2Heure: '15:00', nb: 2})"); p.click('[data-v=melangeuse]'); p.wait_for_selector('#mg-avant'); avant = plan()
    p.click('#mg-avant'); p.fill('#av-vaches', '200'); p.click('#av-10t'); p.wait_for_selector('.mg-mode .mg-d2'); p.wait_for_timeout(300); note(plan() != avant, '6. page « Avant » : 200 vaches envoyées avec la 10 t')
    if p.locator('.mg-mode [data-q2=matin]').count(): p.click('.mg-mode [data-q2=matin]'); p.wait_for_timeout(300)
    p.click('#mg-annuler10'); p.wait_for_selector('#mg-10t'); p.wait_for_timeout(300)
    note(plan() == avant, f'6. annulée : 90 vaches et 2e mélangeuse à 15 h reviennent')
    p.click('#mg-10t'); p.wait_for_selector('.mg-mode'); p.click('[data-photo] .t-demo-ph'); p.wait_for_selector('#mg-garde'); p.wait_for_timeout(300)
    note(p.locator('#mg-annuler10').count() == 0, '6. après une pesée : plus de « Annuler la 10 t »')
    c.close()


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        try: nav = pw.chromium.launch()
        except Exception: nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        def partie(nom, f, *a):
            print('· ' + nom)
            ts = []
            def T(): ts.append(Tel(nav, base)); return ts[-1]
            try: f(*(a or (T,)))
            except Exception as e: note(False, f'{nom} : arrêté ({str(e).splitlines()[0][:160]})'); os.environ.get('DETAIL') and traceback.print_exc()
            for t in ts: t.ctx.close()
        partie('photo reprise illisible', reprise_illisible)
        partie('« Non, je tape », puis photo reprise', tape_puis_photo)
        partie('appareil photo en panne', sans_photo)
        partie('page rechargée, Stop', rechargement)
        partie('refus du serveur au retour du réseau', refus_serveur)
        partie('refus en ligne', refus_en_ligne)
        partie('mémoire du téléphone pleine', memoire_pleine)
        partie('mémoire du téléphone muette', memoire_muette)
        partie('mélangeuse déjà faite', deja_faite)
        partie('cas normal', cas_normal)
        partie('mélangeuse de 10 t', dix_tonnes, nav)
        nav.close()
    srv.shutdown()
    print(f'{len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
