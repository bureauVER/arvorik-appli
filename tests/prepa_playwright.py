"""La prépa par box (modules/prepa.js, écran 14) : 390 × 844, vrai socle HORS démo, serveur imité, ration INVENTÉE.
   CHROME=/opt/pw-browsers/chromium python3 tests/prepa_playwright.py [dossier des captures]
   Le bloc est affiché par la page « Avant la mélangeuse » (prise A.prepaBox de modules/melangeuse.js, v0.6.6 téléphone). Si la prise n'est pas
   encore là, les cartes sont posées à la main dans la page et les contrôles de la page « Avant » sont dits « PAS FAIT »."""
import datetime, json, os, pathlib, re, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright, expect

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/prepa_068'); CAPT.mkdir(parents=True, exist_ok=True)
MEL = (RACINE / 'modules/melangeuse.js').read_text(encoding='utf8'); PRISE = 'data-prepabox' in MEL; PAGE = 'prepaBox: pr.box' in MEL
ok, ko = [], []
expect.set_options(timeout=5000)
AUJ = datetime.date.today(); J = lambda k: str(AUJ + datetime.timedelta(days=k)); JJ = lambda k: J(k)[8:10] + '/' + J(k)[5:7]


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


BASE = [{'cle': 'A1', 'code': 'A1', 'aliment': 'Maïs inventé', 'ms': 36.0, 'kgBrut': 40.0, 'kgMS': 14.4}, {'cle': 'A2', 'code': 'A2', 'aliment': 'Foin inventé', 'ms': 88.0, 'kgBrut': 5.0, 'kgMS': 4.4}]
MS = 18.8 / 45
VL = lambda n: round(n * 10 / MS * 2)   # calcul à part : 10 kg de MS, 2 jours


class Tel:
    def __init__(self, nav, base, prenom='Kevin', role='kevin', responsable=None, absente=False, suit=True, sac=None, derniere=None, premix=False, sans_ms=False, v3=None, zeo=None, vu=0):
        self.__dict__.update(base=base, absente=absente, suit=suit, sac=sac, derniere=derniere, premix=premix, sans_ms=sans_ms, coupe=False)
        self.v = {'2': None, '3': v3}; self.zeo = zeo or {'kg': 1.6, 'depuis': '', 'revoir': '', 'par': ''}; self.vu = J(vu); self.qui = prenom
        self.appels, self.err, self.recus = [], [], []
        util = {'prenom': prenom, 'role': role}
        if responsable is not None: util['responsable'] = responsable
        profil = {'utilisateur': util, 'droits': {}, 'reglages': {'acces.semaine_test': 'non'}, 'personnes': []}

        def api(route):
            if self.coupe: return route.abort()
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); self.appels.append(d)
            if a == 'prepa.box' and self.absente: r = {'ok': False, 'erreur': 'Action inconnue : prepa.box'}
            elif a == 'prepa.box': r = self.box(d)
            elif a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a in ('melangeuse.plan', 'melangeuse.vljour'): r = self.plan()
            else: r = {'ok': True}
            r['version'] = '0.6.8'
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(6000)
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        if 'prepa+css' not in conf: conf = conf.replace('"melangeuse+css",', '"melangeuse+css", "prepa+css",')   # avant la fusion
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        self.p = p = c.new_page(); p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        p.goto(base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})

    # --- le serveur imité (mêmes réponses que apps-script/Prepa.gs et mel_vlPrepa_)
    def box(self, d):
        if d.get('box') and d['_id'] not in self.recus:
            self.recus.append(d['_id'])
            if 'vaches' in d: self.v[d['box']] = d['vaches']; self.vu = J(0)
            if 'zeo' in d: self.zeo = {'kg': d['zeo'], 'depuis': d.get('depuis') or J(0), 'revoir': d.get('revoir', ''), 'par': self.qui}
        c = lambda b, nom, r: {'box': b, 'nom': nom, 'ration': r, 'vaches': self.v[b], 'vuLe': self.vu if self.v[b] is not None else '', 'vuPar': self.qui if self.v[b] is not None else '', 'horizon': None}
        return {'ok': True, 'date': J(0), 'cartes': [c('2', 'Box 2', 'maguelo'), dict(c('3', 'Box 3', 'vl'), zeo=self.zeo)], 'vide': self.v['3'] is None, 'regles': {'kgMs': 10, 'paille': 2, 'zeo': 1.6, 'jours': 2}, 'sacZeoKg': self.sac, 'derniere': self.derniere, 'droits': {}}
    def plan(self):
        n3 = self.v['3']; n = 16 if not self.suit else n3 or 0; d = self.derniere; k = (AUJ - datetime.date.fromisoformat(d['date'])).days + 1 if d else 0; tient = 1 <= k <= 2; manque = self.suit and n3 is None
        due = VL(n); pk = 0 if tient else due
        pr = {'vaches': n, 'source': 'box 3 : nombre de vaches à remplir' if manque else 'box 3' if self.suit else 'feuille', 'kgMsVache': 10, 'kgBrutVache': round(10 / MS, 1), 'kgBrutVacheExact': 10 / MS, 'jours': 2, 'kg': due, 'derniere': d['date'] if d else '', 'prochaine': d['jusqua'] if tient else J(0), 'donneeAujourdhui': k == 1}
        if self.suit: pr.update(box=3, manque=manque, paille=n * 4, zeo=n * 3.2, etapes=[] if manque else [f'Ajouter {n * 4} kg de paille et du ZeoBooster', 'Mélanger, puis distribuer au box 3'], alerte='Box 3 : nombre de vaches pas rempli.' if manque else '',
                                note='Box 3 : nombre de vaches pas rempli. Appelle Kevin.' if manque else f'Box 3 : rien à garder, jour {k} sur 2.' if tient else '')
        tot = 6000 + pk; base = [dict(b, ms=0) for b in BASE] if self.sans_ms else BASE
        t = {'id': 'VL', 'titre': 'Vaches laitières', 'court': 'VL', 'lots': ['VL_BREHAND', 'PREPA'] if pk else ['VL_BREHAND'], 'jours': 1, 'animaux': 100, 'calcul': 'appli', 'heure': '10:00', 'repartition': {'VL_BREHAND': 1}, 'animauxLots': {'VL_BREHAND': 100, 'PREPA': n}, 'plafond': 10000, 'plafondMax': 10500,
             'autreLot': {'code': 'PREPA', 'nom': 'Prépa vêlage', 'kg': pk, 'vaches': n, 'jours': 2} if pk else None, 'etapesFin': [f'Garder {pk} kg pour la prépa vêlage', 'Distribuer le reste aux VL'] + pr.get('etapes', []) if pk else ['Distribuer aux VL'] + ([pr['note']] if pr.get('note') else []), 'lignes': [{'cle': b['cle'], 'code': b['code'], 'aliment': b['aliment'], 'cible': round(tot * b['kgBrut'] / 45), 'ms': b['ms']} for b in BASE], 'faitAilleurs': None}
        T = [t] + ([{'id': 'PREMIX', 'titre': 'Prémix', 'court': 'Prémix', 'lots': ['GEN_HANGAR'], 'jours': 2, 'lignes': [{'code': 'Z', 'aliment': 'Additif inventé', 'cible': 20, 'lot': 'PREPA'}]}] if self.premix else [])
        vl = {'mode': 'semaine', 'date': J(0), 'heure': '08:00', 'vaches': 100, 'base': base, 'baseTotal': 45, 'marge': 0.03, 'cap': 10000, 'capMax': 10500, 'C': 193, 'appetit': {'kgVacheH': 45 / 24, 'kgVacheJour': 45}, 'stock': {'kg': 500, 'jusqua': '10:30', 'joursPlus': 0}, 'deuxieme': {}, 'avant': {}, 'params': {},
              'prepa': pr, 'prepaJour': pk, 'resteACharger': tot, 'dejaCharge': 0, 'total': tot, 'totalVL': 6000, 'heures': {'mel1': '10:00', 'mel2': ''}, 'melangeuses': [{'num': 1, 'fait': False, 'total': tot, 'heure': '10:00', 'prepaKg': pk}], 'ordre': [], 'semaine': [], 'avertissements': []}
        return {'ok': True, 'date': J(0), 'heure': '08:00', 'tournees': T, 'faits': {}, 'validation': {'etat': 'auto'}, 'refus': {}, 'bouses': {}, 'chauffeur': 'Léa', 'personnes': [], 'ms': {'jours': '1,4', 'fourrages': [], 'faites': {}}, 'ration': [], 'vl': vl, 'prete': None}

    def ouvrir(self):
        p = self.p; p.goto(self.base + 'index.html?x=1#m/melangeuse'); p.wait_for_function('window.ARVORIK && ARVORIK.prepaBox && ARVORIK.modules.melangeuse'); p.click('[data-o=avant]'); p.wait_for_selector('#av-go')
        if not PRISE:
            p.evaluate("""async () => { const c = ARVORIK.socle.ctx('melangeuse'), z = document.createElement('div'); document.querySelector('.av').after(z); ARVORIK.prepaBox.rendre(z, c, await c.api('melangeuse.plan', {})); }""")
        p.wait_for_selector('.ppb-c, .ppb .maj-serveur, .ppb .ppb-n'); p.wait_for_function("[...document.styleSheets].some(s => /prepa\\.css/.test(s.href))"); p.wait_for_timeout(250)
    def photo(self, nom):
        self.p.evaluate("scrollBy(0, document.querySelector('[data-carte=\"3\"]').getBoundingClientRect().top - 190)"); self.p.wait_for_timeout(250); self.p.screenshot(path=str(CAPT / nom))
    def txt(self, s): return lisse(self.p.inner_text(s))
    def b3(self): return self.txt('[data-carte="3"]')
    def kg(self): return [self.txt(f'[data-carte="3"] [data-k={k}]') for k in ('vl', 'paille', 'zeo')]
    def ecritures(self): return [a for a in self.appels if a.get('action') == 'prepa.box' and a.get('box')]


def vide_puis_six(T):
    t = T(); t.ouvrir(); p = t.p
    note("Nombre de vaches pas rempli : l'appli ne garde rien pour le box 3. Tape-le avant de charger (0 si le box est vide)." in t.b3() and p.locator('[data-carte="3"] .ppb-ar').count() == 3, '1. vide : la phrase orange, et les kilos « à remplir »')
    note('Ration de Maguelo' in t.txt('[data-carte="2"]') and 'pas de ZeoBooster' in t.txt('[data-carte="2"]') and '10 kg' not in t.txt('[data-carte="2"]') and 'Pas compté dans la prépa' in t.txt('[data-carte="2"]'), '1. box 2 : ration de Maguelo, pas de ZeoBooster')
    note(p.is_disabled('[data-ppb=garder][data-box="3"]') and p.locator('[data-ppb=zdose]').count() == 0, '1. rien à enregistrer tant que le nombre manque')
    t.photo('prepa-0-vide.png')
    if (RACINE / 'modules/commande.js').exists():
        p.click('[data-o=commande]'); p.wait_for_selector('.cmd-corps'); note('Box 3 : nombre de vaches pas rempli.' in t.txt('.cmd-corps'), '1. écran « Mélangeuse » de Kevin : le box 3 pas rempli est dit')
        p.click('[data-o=avant]'); p.wait_for_selector('[data-carte="3"]')
    p.fill('[data-n="3"]', '6'); note(t.kg() == [f'{VL(6)} kg', '24 kg', '19,2 kg'] and 'pas encore enregistré' in t.b3(), f'1. 6 vaches tapées : {t.kg()} tout de suite'); note(p.evaluate("document.activeElement.dataset.n") == '3', '1. le clavier reste ouvert')
    p.click('[data-ppb=garder][data-box="3"]'); p.wait_for_selector('.ppb-n.vert'); expect(p.locator('[data-carte="3"]')).not_to_contain_text('pas rempli')
    e = t.ecritures(); note(len(e) == 1 and e[0]['box'] == '3' and e[0]['vaches'] == 6 and 'zeo' not in e[0] and e[0]['_ecriture'], '1. un seul envoi : box 3, 6 vaches')
    note(f'vu le {JJ(0)} · Kevin' in t.b3() and 'Pour 2 jours' in t.b3() and 'poids d\'un sac : pas connu' in t.b3() and 'Pas compté' in t.txt('[data-carte="2"]'), '1. vu aujourd\'hui, pour 2 jours, poids du sac « pas connu »')
    note('distribution aux vaches : ajoute la paille et le ZeoBooster dans la mélangeuse, mélange, puis distribue au box 3' in t.b3(), '1. quand et où les mettre')
    if PRISE:
        note(abs(int(re.sub(r'\D', '', t.txt('#av-go'))) - 6000 - VL(6)) <= 2, f"1. la page « Avant » suit : {t.txt('#av-go')}")
        if PAGE:
            note(p.locator('#av-prepa').count() == 0 and 'box 3, 6 vaches' in t.txt('.av'), '1. page « Avant » : le nombre se change seulement sur la carte')
    else: print('PAS FAIT  1. la page « Avant » suit (prise pas encore dans melangeuse.js)')
    p.click('[data-ppb=plus][data-box="3"]'); p.click('[data-ppb=plus][data-box="3"]'); p.click('[data-ppb=moins][data-box="3"]'); note(t.kg() == [f'{VL(7)} kg', '28 kg', '22,4 kg'] and len(t.ecritures()) == 1, f'1. + + − : 7 vaches, {t.kg()}, rien n\'est envoyé sans « Enregistrer »')
    note(p.evaluate('document.documentElement.scrollWidth') <= 390, '1. rien ne dépasse à droite'); note(p.evaluate("Math.min(...[...document.querySelectorAll('.ppb button, .ppb input')].map(b => b.getBoundingClientRect().height))") >= 44, '1. boutons de 44 px au moins')
    note(not t.err, f'1. aucune erreur {t.err[:2]}')


def page_deja_touchee(T):
    if not PAGE: return print('PAS FAIT  2. page « Avant » déjà changée à la main (correctif de melangeuse.js pas posé)')
    t = T(); t.ouvrir(); p = t.p; p.click('[data-pas=marge][data-sens="1"]'); p.fill('[data-n="3"]', '6'); p.click('[data-ppb=garder][data-box="3"]'); p.wait_for_selector('.ppb-n.vert')
    note('box 3, 6 vaches' in t.txt('.av') and f'{VL(6)} kg gardés' in t.txt('.av') and p.input_value('#av-marge') == '3,5', '2. page déjà changée : la prépa passe à 6 quand même, le reste ne bouge pas')
    p.click('#av-go'); p.wait_for_timeout(500); ch = p.evaluate("JSON.stringify(localStorage)"); note(f'Garder {VL(6)} kg' in ch and 'puis distribuer au box 3' in ch and f'Garder {VL(16)} kg' not in ch, '2. le chargement qui part garde la part de 6 vaches, avec les étapes du box 3'); note(not t.err, f'2. aucune erreur {t.err[:2]}')


def zeo(T):
    t = T(v3=6, sac=40, derniere={'date': J(-1), 'jours': 2, 'kg': 287, 'vaches': 6, 'jusqua': J(1)}); t.ouvrir(); p = t.p
    note('0,5 sac de 40 kg' in t.b3(), '3. poids du sac connu : nombre de sacs'); note('Ça tient jusqu\'à' in t.b3() and JJ(1) in t.b3() and 'pour 6 vaches, 2 jours' in t.b3(), '3. dernière prépa, et jusqu\'à quand')
    p.click('[data-ppb=plus][data-box="3"]'); p.click('[data-ppb=garder][data-box="3"]'); p.wait_for_selector('.ppb-n.vert'); note('Il y a maintenant 7 vaches : elle finira plus tôt' in t.b3(), '3. plus de vaches que pour la dernière prépa : dit')
    p.click('[data-ppb=moins][data-box="3"]'); p.click('[data-ppb=garder][data-box="3"]'); p.wait_for_selector('.ppb-n.vert'); p.wait_for_timeout(200)
    t.photo('prepa-1-box3.png')
    p.click('[data-ppb=zarret]'); p.click('[data-ppb=zgarder]'); p.wait_for_selector('.ppb-n.vert'); note(f'ZeoBooster arrêté depuis le {JJ(0)} · à revoir le ?' in t.b3() and p.locator('[data-carte="3"] .ppb-n.orange').count() == 1 and t.kg()[2] == '0 kg', '3. arrêté sans date à revoir : orange, 0 kg')
    p.click('[data-ppb=zarret]'); p.fill('[data-z=revoir]', J(9)); p.click('[data-ppb=zgarder]'); p.wait_for_selector('.ppb-n.vert'); note(f'à revoir le {JJ(9)}' in t.b3() and p.locator('[data-carte="3"] .ppb-n.orange').count() == 0, '3. avec la date : plus d\'orange')
    p.click('[data-ppb=zdose]'); note(p.input_value('[data-z=kg]') == '1,6', '3. reprendre : la dose de Kevin est proposée'); p.fill('[data-z=kg]', ''); p.click('[data-ppb=zgarder]'); note('tape un nombre' in t.txt('.ppb') and len(t.ecritures()) == 4, '3. dose vide : rien n\'est envoyé')
    p.fill('[data-z=kg]', '1,5'); p.click('[data-ppb=zgarder]'); p.wait_for_selector('.ppb-n.vert'); note(t.ecritures()[-1]['zeo'] == 1.5 and t.kg()[2] == '18 kg', '3. nouvelle dose de Kevin : 1,5 → 18 kg'); note(not t.err, f'3. aucune erreur {t.err[:2]}')


def droits(T):
    t = T(prenom='Xavier', role='salarie', responsable=True, v3=6, zeo={'kg': 0, 'depuis': J(-2), 'revoir': '', 'par': 'Kevin'}); t.ouvrir()
    note(t.p.locator('[data-ppb=garder]').count() == 2 and t.p.locator('[data-ppb^=z]').count() == 0 and 'ZeoBooster arrêté' in t.b3(), '4. Xavier : le nombre oui, le ZeoBooster non (il voit qu\'il est arrêté)')
    for pr, ro in (('Léa', 'chauffeur'), ('Tom', 'salarie')):
        t = T(prenom=pr, role=ro, responsable=False, v3=6); t.ouvrir(); note(t.p.locator('.ppb button, .ppb input').count() == 0 and t.kg()[0] == f'{VL(6)} kg', f'4. {ro} : lit les kilos, ne change rien')
    t = T(prenom='Léa', role='chauffeur', responsable=False); t.ouvrir(); note('Appelle Kevin ou Xavier avant de charger' in t.b3(), '4. vide, chauffeur : dit qui peut le remplir')


def reseau(T):
    t = T(v3=6); t.ouvrir(); p = t.p; t.coupe = True; p.fill('[data-n="3"]', '7'); p.click('[data-ppb=garder][data-box="3"]'); p.wait_for_selector('.ppb > .ppb-n.orange')
    note('gardé sur ce téléphone' in t.txt('.ppb > .ppb-n.orange') and p.input_value('[data-n="3"]') == '6', '5. sans réseau : gardé, et l\'écran montre toujours le chiffre du plan'); t.coupe = False; p.evaluate("dispatchEvent(new Event('online'))")
    for _ in range(40):
        if t.v['3'] == 7: break
        p.wait_for_timeout(250)
    note(t.v['3'] == 7 and len(t.ecritures()) == 1, '5. réseau revenu : parti une fois'); t.ouvrir(); note(p.input_value('[data-n="3"]') == '7' and 'attend le réseau' not in t.txt('.ppb'), '5. page rouverte : 7')
    t = T(absente=True); t.ouvrir(); note(t.p.locator('.ppb .maj-serveur').count() == 1 and t.p.is_visible('#av-go') and not t.err, '5. serveur pas à jour : c\'est dit, la mélangeuse marche')


def alertes(T):
    t = T(v3=6, suit=False); t.ouvrir(); note('Le plan de la mélangeuse compte 16 vaches en prépa, pas 6' in t.b3(), '6. le plan ne suit pas la carte : orange')
    t = T(v3=6, premix=True); t.ouvrir(); note('« Prémix » compte aussi quelque chose pour la prépa' in t.b3(), '6. la prépa est aussi dans le Prémix : orange (pas deux fois)')
    t = T(v3=6, sans_ms=True); t.ouvrir(); note('matière sèche pas connue' in t.b3() and t.p.locator('[data-k=vl]').count() == 0 and t.txt('[data-k=paille]') == '24 kg', '6. matière sèche inconnue : ration « à remplir », rien de deviné')
    t = T(v3=6, vu=-3, derniere={'date': J(-3), 'jours': 2, 'kg': 287, 'vaches': 6, 'jusqua': J(-1)}); t.ouvrir(); note('Finie depuis' in t.b3() and 'Compté il y a 3 jours. Recompte avant la prochaine prépa.' in t.b3() and 'Prépa à faire aujourd\'hui' in t.b3(), '6. dernière prépa finie : à refaire, et recompter')



def jours(T):
    d = lambda k: {'date': J(k), 'jours': 2, 'kg': 700, 'vaches': 14, 'jusqua': J(k + 2)}
    t = T(prenom='Léa', role='chauffeur', responsable=False, v3=14); t.ouvrir(); p = t.p
    note("Prépa à faire aujourd'hui" in t.b3() and t.kg() == [f'{VL(14)} kg', '56 kg', '44,8 kg'], f'8. jour 1, 14 vaches, chauffeur : {t.kg()}')
    if PAGE:
        p.click('#av-go'); p.wait_for_function("!!document.querySelector('.mg')"); p.evaluate("""() => { const k = Object.keys(localStorage).find(k => { try { return JSON.parse(localStorage[k]).tournee === 'VL' && JSON.parse(localStorage[k]).lignes; } catch (e) { return false; } }), c = JSON.parse(localStorage[k]);
            c.lignes = c.t.lignes.map((l, i) => ({net: l.cible, seq: i + 1})); c.phase = 'distribution'; c.finChargement = Date.now(); localStorage[k] = JSON.stringify(c); }""")
        p.goto(t.base + 'index.html?x=2#m/melangeuse'); p.wait_for_selector('[data-auge=vide]'); av = t.txt('#app' if p.locator('#app').count() else 'body')
        p.click('[data-auge=vide]'); p.wait_for_selector('#mg-fin'); note(f'Garder {VL(14)} kg' in av and 'Ajouter 56 kg de paille' in av and 'Ajouter 56 kg de paille' in t.txt('[data-box3]'), '8. distribution : la paille et le ZeoBooster sont dits avant, et restent à l\'écran après le début')
    t = T(prenom='Léa', role='chauffeur', responsable=False, v3=14, derniere=d(0)); t.ouvrir(); note('Jour 1 sur 2 : la prépa est faite.' in t.b3() and 'Prochaine prépa : ' in t.b3() and JJ(2) in t.b3(), '8. jour 1, après : faite')
    t = T(prenom='Léa', role='chauffeur', responsable=False, v3=14, derniere=d(-1)); t.ouvrir(); note("Jour 2 sur 2 : rien à garder, rien à ajouter aujourd'hui." in t.b3() and 'Prochaine prépa : ' in t.b3() and JJ(1) in t.b3() and "Prépa à faire aujourd'hui" not in t.b3(), '8. jour 2 : rien à faire, et la date de la prochaine')
    t.photo('prepa-2-jour2.png')
    if PAGE:
        t.p.click('#av-go'); t.p.wait_for_timeout(500); ch = t.p.evaluate('JSON.stringify(localStorage)'); note('jour 2 sur 2' in ch and 'Garder ' not in ch, '8. jour 2 : le chargement qui part ne garde rien et le dit')
    t = T(v3=0); t.ouvrir(); note('Box vide : pas de prépa' in t.b3() and t.p.locator('[data-k=vl]').count() == 0, '8. box vide : pas de prépa')
    note(not t.err, f'8. aucune erreur {t.err[:2]}')


def demo(nav, base):
    c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); p = c.new_page(); err = []; p.on('pageerror', lambda e: err.append(str(e)))
    c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=re.sub(r'"melangeuse\+css",(?! "prepa)', '"melangeuse+css", "prepa+css",', (RACINE / 'config.js').read_text(encoding='utf8'))))
    p.goto(base + 'index.html?demo=Kevin&modules=melangeuse,prepa#m/melangeuse'); p.wait_for_selector('.mg-corps'); p.wait_for_function('ARVORIK.prepaBox'); p.evaluate("ARVORIK.prepaBox.rendre(document.querySelector('.mg').parentNode.insertBefore(document.createElement('div'), document.querySelector('.mg')), ARVORIK.socle.ctx('melangeuse'), null)"); p.wait_for_selector('.ppb-c'); p.fill('[data-n="3"]', '4'); p.click('[data-ppb=garder][data-box="3"]'); p.wait_for_selector('.ppb-n.vert'); note(not err, f'7. démo : marche, rien de rempli d\'avance {err[:1]}'); c.close()


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (vide_puis_six, page_deja_touchee, zeo, droits, reseau, alertes, jours):
            ts = []
            def T(**o): ts.append(Tel(nav, base, **o)); return ts[-1]
            try: f(T)
            except Exception as e: note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:160]})'); os.environ.get('DETAIL') and traceback.print_exc()
            for t in ts: t.ctx.close()
        try: demo(nav, base)
        except Exception as e: note(False, f'demo : arrêté ({str(e).splitlines()[0][:160]})')
        nav.close()
    srv.shutdown()
    print(f'prepa_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
