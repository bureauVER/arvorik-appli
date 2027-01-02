"""L'écran « Mélangeuse » de Kevin (modules/commande.js, écrans 9 à 12) : 390 × 844, vrai socle HORS démo, serveur imité, ration INVENTÉE.
   CHROME=/opt/pw-browsers/chromium python3 tests/commande_playwright.py [dossier des captures]
   ARVORIK_RATION_REF=<fichier hors dépôt> : ajoute les 3 cas de référence de Kevin (sa vraie ration ne va jamais dans le dépôt public).
   L'onglet et A.melPont viennent de modules/melangeuse.js ; s'ils n'y sont pas encore, ce test les ajoute à la volée (PRISES).
   0.7.4 : l'onglet « Mélangeuse » de Kevin devient « Contrôle » › « Commande… » ; « J'ai déjà chargé » et « Je me suis trompé » mènent aux 4 gros boutons, où un toucher
   ouvre le chargement ; un chargement où rien n'est fait montre « ‹ Retour » : l'essai met en pause avant « Réduire »."""
import datetime, json, os, pathlib, re, subprocess, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mel_ecrans as mel
from test_socle import serveur
from playwright.sync_api import sync_playwright, expect

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/commande_067'); CAPT.mkdir(parents=True, exist_ok=True)
REF = os.environ.get('ARVORIK_RATION_REF')
ok, ko = [], []
expect.set_options(timeout=5000)
AUJ = datetime.date.today()


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()
def moteur(code):
    """le même calcul, par le moteur seul (Node), pour comparer à l'écran"""
    r = subprocess.run(['node', '-e', "const D=require('./calculs/ration_depart.js');console.log(JSON.stringify((" + code + ")(D)))"], cwd=RACINE, capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


# ration INVENTÉE : clé, nom, MS %, kg de MS par vache
INV = [('A1', 'Foin inventé', 86, 1.5), ('A2', 'Orge inventée', 87, 1), ('A3', 'Minéral inventé', 96, 0.9), ('A4', 'Herbe inventée', 25, 4), ('A5', 'Soja inventé', 89, 3), ('A6', 'Maïs du haut', 34, 6), ('A7', 'Maïs du bas', 38, 5)]


def base(l, ms=None): return [{'cle': c, 'code': c, 'aliment': n, 'ms': (ms or {}).get(c, m), 'kgMS': k, 'kgBrut': k / ((ms or {}).get(c, m) / 100)} for c, n, m, k in l]


PRISES = [("  Promise.all([charger(), reprendrePhoto(), verifierEnvois()])", "  if (A.commande && A.commande.visible(ctx)) el.querySelector('.mg-onglets').insertAdjacentHTML('afterbegin', '<button role=\"tab\" data-o=\"commande\">Mélangeuse</button>');\n  Promise.all([charger(), reprendrePhoto(), verifierEnvois()])"),
          ("  if (E.onglet === 'bouses') return dessinerBouses(c);", "  if (E.onglet === 'commande' && A.commande) return A.commande.rendre(c, CTX, E.plan);\n  if (E.onglet === 'bouses') return dessinerBouses(c);"),
          ("A.modules.melangeuse = {", "A.melPont = {demarrer(t, f, n) { if (!t || (E.ch && !E.ch.fini)) return false; E.onglet = 'chargement'; E.tournee = t.id; demarrer(t, f, n); return true; }, poserPlan, tourneeVL, avantCalcul, prochaineVL};\nA.modules.melangeuse = {"),
          ("  tuile, rendre, demo,", "  tuile, rendre, demoBase: demo, demo: new Proxy(demo, {get: (o, k) => A.demoMel && A.demoMel[k] || o[k]}),")]


def fichier_melangeuse():
    s = pathlib.Path(os.environ.get('MELANGEUSE_JS') or RACINE / 'modules/melangeuse.js').read_text(encoding='utf8')
    if 'melPont' in s: return s
    for a, b in PRISES:
        assert s.count(a) == 1, 'prise introuvable : ' + a
        s = s.replace(a, b)
    return s


class Tel:
    def __init__(self, nav, url, prenom='Kevin', role='kevin', responsable=None, version='0.6.7', absentes=(), ration=INV, ms=None, total=9000, cap=10000, sans=(), equilibre='', refuse='', prepa=0, prises=True, neuf=False):
        self.__dict__.update(url=url, version=version, absentes=set(absentes), ration=ration, ms=ms, prevu=total, cap=cap, refuse=refuse, prepa=prepa)
        self.appels, self.err, self.coupe, self.lent = [], [], False, 0
        self.neuf, self.vlj = neuf, {}; self.recus, self.cmd, self.pluie, self.faits, self.lignes = {}, None, {}, [], []
        util = {'prenom': prenom, 'role': role}
        if responsable is not None: util['responsable'] = responsable
        profil = {'utilisateur': util, 'droits': {}, 'reglages': {'acces.semaine_test': 'non'}, 'personnes': []}

        def api(route):
            if self.coupe: return route.abort()
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); self.appels.append(d)
            if a in self.absentes: r = {'ok': False, 'erreur': 'Action inconnue : ' + a}
            elif a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a and a.startswith('melangeuse.') and a != 'melangeuse.semaine': r = self.melangeuse(a[11:], d)
            else: r = {'ok': True}
            r['version'] = self.version
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))
        self.api = api
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(6000)
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        conf = conf.replace('"commande+css", ', '')
        if 'module' not in sans: conf = conf.replace('"melangeuse+css",', '"melangeuse+css", "commande+css",')
        page = re.sub(r'<script src="calculs/[^>]*></script>\n?', '', (RACINE / 'index.html').read_text(encoding='utf8'))
        if 'calcul' not in sans: page = page.replace('<script src="arbres.js"></script>', '<script src="arbres.js"></script>\n<script src="calculs/ration_depart.js"></script>' + (f'<script>{equilibre}</script>' if equilibre else ''))
        js = 'application/javascript'
        c.route('**/config.js', lambda r: r.fulfill(content_type=js, body=conf)); c.route('**/index.html*', lambda r: r.fulfill(content_type='text/html', body=page))
        if prises: c.route('**/modules/melangeuse.js', lambda r: r.fulfill(content_type=js, body=fichier_melangeuse()))
        if 'casse' in sans: c.route('**/modules/commande.js', lambda r: r.fulfill(content_type=js, body='throw new Error("cassé exprès");'))
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        self.p = p = c.new_page(); p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text and 'ERR_INTERNET' not in m.text else None)
        p.goto(url + 'manifest.webmanifest'); p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})

    # --- le serveur imité : même _id deux fois = une seule ligne ; la dernière commande gagne
    def melangeuse(self, a, d):
        if a in ('commander', 'declarer', 'pluie', 'vljour'):
            if d['_id'] in self.recus: return dict(self.plan(), doublon=True)
            if self.refuse and a == 'commander' and not d.get('annule'): return {'ok': False, 'erreur': self.refuse}
            self.recus[d['_id']] = a; self.lignes.append((a, d))
        if a == 'commander':
            if d.get('annule'): self.cmd = None if self.cmd and self.cmd['id'] == d['id'] else self.cmd
            else: assert sum(l['kg'] for l in d['lignes']) <= 10000.01, 'plus de 10 000 kg'; self.cmd = d
        if a == 'vljour': self.vlj.update(d)
        if a == 'pluie': self.pluie[d['code']] = d['baisse']
        if a == 'declarer': self.faits.append(d); self.cmd = None
        return self.plan()
    def plan(self):
        ms = {c: (self.ms or {}).get(c, m) - self.pluie.get(c, 0) for c, _, m, _ in self.ration}; b = base(self.ration, ms); bt = sum(x['kgBrut'] for x in b); nF = len(self.faits)
        lignes = [{'cle': x['cle'], 'code': x['code'], 'aliment': x['aliment'], 'cible': round(self.prevu * x['kgBrut'] / bt), 'ms': x['ms']} for x in b]
        if self.cmd: lignes = [{'cle': l['cle'], 'code': l['code'], 'aliment': l['aliment'], 'cible': l['kg'], 'ms': l['ms']} for l in self.cmd['lignes']]
        T = lambda i, l, f=None: {'id': i, 'titre': 'Vaches laitières · ' + i, 'court': i, 'lots': ['VL_BREHAND'], 'jours': 1, 'animaux': 100, 'calcul': 'appli', 'heure': '09:15', 'repartition': {'VL_BREHAND': 1}, 'plafond': self.cap, 'plafondMax': 10500, 'lignes': l, 'faitAilleurs': f}
        tours = [T('VL1', [], {'source': 'appli', 'total': f['total'], 'heure': f['heure'], 'chauffeur': 'Kevin'}) for f in self.faits] + ([T('VL2' if nF else 'VL', lignes)] if nF < 2 else [])
        tours.append({'id': 'PREMIX', 'titre': 'Prémix', 'court': 'Prémix', 'lots': ['GEN_HANGAR'], 'jours': 1, 'lignes': [{'code': 'Z9', 'aliment': 'Paille inventée', 'cible': 300, 'ms': 90}]})
        mels = [{'num': i + 1, 'fait': True, 'source': 'appli', 'total': f['total'], 'heure': f['heure']} for i, f in enumerate(self.faits)] + ([{'num': nF + 1, 'fait': False, 'total': sum(l['cible'] for l in lignes), 'heure': '10:00'}] if nF < 2 else [])
        jj = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']; js = [AUJ + datetime.timedelta(days=i) for i in range(8)]
        vl = {'mode': 'semaine', 'date': str(AUJ), 'heure': '08:00', 'vaches': 100, 'base': b, 'baseTotal': bt, 'marge': 0.03, 'cap': self.cap, 'capMax': 10500, 'C': 100 * bt / 24 * 1.03, 'appetit': {'kgVacheH': bt / 24, 'kgVacheJour': bt}, 'stock': {'kg': 500, 'jusqua': '09:00', 'joursPlus': 0},
              'prepa': {'vaches': 6, 'jours': 2}, 'prepaJour': self.prepa, 'heures': {'mel1': '10:00', 'mel2': '', 'demain': '10:00'}, 'params': {'debut_veille': '10:15'}, 'melangeuses': mels, 'ordre': [{'cle': x['cle'], 'aliment': x['aliment']} for x in b],
              'semaine': [{'date': str(x), 'jour': jj[x.weekday()], 'nb': 1 + i % 2, 'heure': '10:00', 'heure2': '17:00' if i % 2 else '', 'mels': [9000], 'compte': i < 7} for i, x in enumerate(js)]}
        if self.neuf:   # comme apps-script/Commande.gs (cmd_rendre_)
            J = self.vlj; R = lambda k, sinon: {'heure': J.get(k, sinon), 'donnee': k in J}
            vl['reperes'] = {'hier': R('debutVeille', '10:15'), 'augeVide': dict(R('augeVide', '09:00'), joursPlus=0), 'aujourdhui': R('mel1', '10:00'), 'demain': R('demain', '10:00'),
                             'nb': {'valeur': 1, 'choisi': 'nb' in self.vlj, 'portee': 'toujours' if self.vlj.get('nb') else '', 'toujours': self.vlj.get('nb')}}
            vl['heures']['mel1'] = J.get('mel1', '10:00'); m0 = {c: (self.ms or {}).get(c, m) for c, _, m, _ in self.ration}; pl = [{'cle': c, 'code': c, 'baisse': n, 'ms': ms[c], 'msNormale': m0[c]} for c, n in self.pluie.items() if n]
            if pl: vl['pluie'] = pl
            if self.cmd: vl['commande'] = dict({k: self.cmd.get(k) for k in ('id', 'date', 'depart', 'lignes', 'total', 'prepaKg', 'equilibre')}, heure='07:00', par='Kevin', tournee='VL', attend=False); vl['commandes'] = [vl['commande']]
        elif 'nb' in self.vlj: vl['nbChoisi'] = True   # serveur 0.6.6 : il garde le nombre, pour aujourd'hui seulement
        return {'ok': True, 'date': str(AUJ), 'heure': datetime.datetime.now().strftime('%H:%M'), 'tournees': tours, 'faits': {}, 'validation': {'etat': 'auto'}, 'refus': {}, 'bouses': {}, 'chauffeur': 'Léa', 'personnes': [], 'ms': {'fourrages': [], 'faites': {}}, 'ration': [], 'vl': vl}

    # --- les gestes
    def ouvrir(self, attendre='.cmd-pied'):
        self.p.goto(self.url + 'index.html?x=1#m/melangeuse'); mel.commande(self.p); self.p.wait_for_selector(attendre)
        self.p.wait_for_function("[...document.styleSheets].some(s => /commande\\.css/.test(s.href))"); self.n = 0
    def rouvrir(self): self.p.reload(); mel.commande(self.p); self.p.wait_for_selector('.cmd-corps')
    def t(self, f, v=None): self.p.click(f'.cmd [data-f="{f}"]' + (f'[data-v="{v}"]' if v is not None else '')); self.n += 1
    def txt(self, s='.cmd'): return lisse(self.p.inner_text(s))
    def kilos(self): return self.p.evaluate("Object.fromEntries([...document.querySelectorAll('.cmd-res [data-cle]')].map(x => [x.dataset.cle, Number(x.querySelector('b').lastChild.textContent.replace(/[^\\d,]/g, '').replace(',', '.'))]))")
    def total(self): return float(self.p.get_attribute('.cmd-res [data-total]', 'data-total'))
    def etat(self, e): expect(self.p.locator('.cmd [data-etat]').first).to_have_attribute('data-etat', e)
    def envois(self, a): return [d for x, d in self.lignes if x == a]
    def forme(self, m):
        r = self.p.evaluate("""() => ({l: document.documentElement.scrollWidth, h: Math.min(...[...document.querySelectorAll('.cmd button, .cmd input, .cmd select')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect().height)),
          coupe: [...document.querySelectorAll('.cmd button, .cmd-l, .cmd-n, .cmd h3')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.slice(0, 40)), d: [...document.querySelectorAll('.cmd *')].filter(b => b.getBoundingClientRect().right > 391).length})""")
        note(r['l'] <= 390 and r['h'] >= 44 and not r['coupe'] and not r['d'], f'{m} : rien ne dépasse, plus petit bouton {r["h"]:.0f} px {r["coupe"]}')
    def photo(self, n): self.p.evaluate('scrollTo(0, 0)'); self.p.wait_for_timeout(250); self.p.screenshot(path=str(CAPT / n))


def memes(ecran, m): return all(abs(ecran.get(l['cle'], 0) - l['kg']) < (0.5 if l['kg'] >= 100 else 0.06) for l in m['lignes']) and len(ecran) == len(m['lignes'])
def js_ration(l, ms=None): return json.dumps([{'cle': c, 'nom': n, 'ms': (ms or {}).get(c, m), 'kgMS': k} for c, n, m, k in l])


def accueil(T):
    t = T(prepa=300); t.ouvrir(); p = t.p; x = t.txt()
    note('Distribué hier à 10 h 15' in x and re.search(r'Auge vide à estimé 9 h 00', x) and "Je distribue aujourd'hui à 10 h 00" in x and 'Demain à 10 h 00' in x, f'écran 9 : les 4 heures ({x[:130]!r})')
    note(p.locator('.cmd-sem tbody tr').count() == 7 and '10 h 00, 17 h 00' in t.txt('.cmd-sem'), 'écran 9 : 7 jours, les heures des 2 distributions'); note(p.locator('.cmd-voy').count() == 0, "pas de calculs/equilibre.js : pas de voyant")
    bas = p.evaluate("[document.querySelector('.cmd [data-f=\"plein\"]').getBoundingClientRect().bottom, document.querySelector('#barre').getBoundingClientRect().top, document.querySelector('.cmd [data-f=\"nb\"]').getBoundingClientRect().bottom, document.querySelector('.cmd-pied').getBoundingClientRect().top]")
    note(bas[0] <= bas[1] and bas[2] <= bas[3], f'écran 9 : heures, distributions et « Mélangeuse pleine » visibles sans défiler {[round(b) for b in bas]}'); t.forme('écran 9'); t.photo('09_melangeuse.png')
    # une heure : 15 min par toucher, un seul envoi
    t.t('ouvrir', 'auj'); t.t('plus', 'auj'); t.t('plus', 'auj'); t.t('ok', 'auj'); p.wait_for_timeout(300); v = t.envois('vljour'); note(len(v) == 1 and v[0]['mel1'] == '10:30', f"heure du jour : + 15 min deux fois, un seul envoi ({[(d.get('mel1')) for d in v]})")
    t.t('ouvrir', 'vide'); t.forme('écran 9, une heure ouverte'); p.fill('#cmd-h', '07:40'); p.dispatch_event('#cmd-h', 'change'); t.t('ok', 'vide'); p.wait_for_timeout(300); note(t.envois('vljour')[-1].get('augeVide') == '07:40' and 'Auge vide à 7 h 40' in t.txt(), 'auge vide : augeVide 07:40')
    t.t('ouvrir', 'hier'); t.t('moins', 'hier'); p.wait_for_timeout(3000); note(t.envois('vljour')[-1].get('debutVeille') == '10:00', "sans toucher OK : l'heure part quand même")
    t.t('ouvrir', 'dem'); t.t('plus', 'dem'); t.t('partir'); p.wait_for_timeout(300); note(t.envois('vljour')[-1].get('demain') == '10:15', "autre bouton touché avant OK : l'heure part aussi"); t.t('accueil')
    t.t('nb', 2); p.wait_for_timeout(300); d = t.envois('vljour')[-1]; note(d.get('nb') == 2 and d.get('portee') == 'toujours' and ('Tous les jours' if t.neuf else "Aujourd'hui seulement : le serveur n'est pas à jour") in t.txt('[data-nbtxt]'), f"2 distributions : tous les jours, dit à l'écran ({t.txt('[data-nbtxt]')})"); note(not t.err, f'aucune erreur {t.err[:2]}')


def pleine(T):
    t = T(prepa=300); t.ouvrir(); t.n = 0; t.t('plein'); note(not t.envois('commander'), 'mélangeuse pleine : rien ne part avant « Oui »'); t.t('oui'); t.etat('parti'); d = t.envois('commander')
    m = moteur(f"D => D.melangeusePleine({js_ration(INV)})"); note(len(d) == 1 and t.n == 2 and d[0]['total'] == 10000 and abs(sum(l['kg'] for l in d[0]['lignes']) - 10000) < 0.05 and d[0]['prepaKg'] == 300, f"mélangeuse pleine : {t.n} touchers, {d[0]['total']} kg")
    note(set(d[0]) >= {'id', 'date', 'depart', 'lignes', 'total', 'prepaKg', 'equilibre'} and set(d[0]['lignes'][0]) == {'cle', 'code', 'aliment', 'kg', 'ms'} and d[0]['date'] == str(AUJ), 'contrat melangeuse.commander')
    t.t('kilos'); note(memes(t.kilos(), m) and t.total() == 10000, 'les kilos à l\'écran = ceux du moteur'); note('Partie à' in t.txt('.cmd-pied'), 'état vrai : partie'); t.forme('la commande')
    t.t('annuler'); expect(t.p.locator('.cmd [data-f="plein"]')).to_be_visible(); note(t.envois('commander')[-1] .get('annule') is True and t.envois('commander')[-1]['id'] == d[0]['id'] and t.cmd is None, 'annuler la commande')
    # double toucher
    t.t('plein'); t.p.evaluate("() => { const b = document.querySelector('.cmd [data-f=\"oui\"]'); b.click(); b.click(); }"); t.etat('parti'); note(len(t.envois('commander')) == 3, 'double toucher : une seule commande')
    t.rouvrir(); t.etat('parti'); note('10 000 kg' in t.txt('.cmd-pied'), "appli rouverte : la commande est toujours là"); note(not t.err, f'aucune erreur {t.err[:2]}')
    note(not any(d.get('action') == 'messages.envoyer' for d in t.appels), 'aucun message envoyé')


def partir(T):
    t = T(); t.ouvrir(); p = t.p; t.n = 0; t.t('partir'); x = t.txt(); note('Un total en kg' in x and 'MS par lot' not in x, 'écran 10 : les choix, sans « kg de MS par lot »'); t.forme('écran 10, les choix')
    t.t('de', 'poids'); note(p.input_value('#cmd-kg') == '' and p.input_value('#cmd-al') == 'A6' and p.locator('.cmd [data-f="envoyer"]').count() == 0, 'case vide au départ, un maïs proposé, rien à envoyer')
    p.fill('#cmd-kg', '1 200'); m = moteur(f"D => D.jeParsDe({js_ration(INV)}, {{type: 'poids', cle: 'A6', kg: 1200}})"); note(memes(t.kilos(), m) and abs(t.total() - m['total']) < 0.05, f"je pars de 1 200 kg : {t.total()} kg = moteur"); t.forme('écran 10, le résultat')
    t.t('envoyer'); t.etat('parti'); d = t.envois('commander')[-1]; note(t.n == 3 and d['depart'] == {'type': 'poids', 'cle': 'A6', 'kg': 1200}, f"je pars de… : {t.n} touchers + les kilos")
    p.fill('#cmd-kg', '1 300'); note(p.locator('.cmd [data-f="envoyer"]').count() == 1 and 'remplacera la commande' in t.txt('.cmd-pied'), 'autres kilos : « Envoyer » revient, il remplace')
    p.fill('#cmd-kg', '9000'); note('quilibre pas possible' in t.txt('#cmd-res') and p.locator('.cmd [data-f="envoyer"]').count() == 0, 'trop déjà chargé : dit, rien à envoyer')
    p.fill('#cmd-kg', '12a'); note('seulement des chiffres' in t.txt('#cmd-res') and p.locator('.cmd [data-f="envoyer"]').count() == 0, 'chiffre mal tapé : dit, rien à envoyer')
    t.t('retour'); t.t('de', 'stock'); p.fill('#cmd-kg', '9000'); note(t.total() == 10000 and 'il restera' in t.txt('#cmd-res'), 'gros stock : 10 000 kg, le reste au silo')
    t.t('retour'); t.t('de', 'total'); note(p.input_value('#cmd-kg') == '', 'un total : case vide'); p.fill('#cmd-kg', '12000'); note(t.total() == 10000, 'un total de 12 000 : 10 000 kg, jamais plus'); p.fill('#cmd-kg', '4000'); note(abs(t.total() - 4000) < 1, 'un total de 4 000 kg')
    t.t('retour'); t.t('de', 'duree'); a = t.total(); t.t('h', 12); b = t.total(); note(b < a <= 10000, f'une durée : 24 h {a} kg, 12 h {b} kg'); t.forme('une durée'); t.t('retour'); t.t('de', 'fin'); t.t('fh', 30); t.forme('une date de fin'); note(t.total() > 0, f"jusqu'à demain 10 h 30 : {t.total()} kg"); note(not t.err, f'aucune erreur {t.err[:2]}')


def manque(T):
    t = T(total=9000); t.ouvrir(); p = t.p; t.n = 0; t.t('manque'); note(p.input_value('#cmd-kg') == '' and 'Remplacer par Maïs du bas' in t.txt('#cmd-choix'), 'écran 11 : case vide, le remplaçant est proposé')
    l = [{'cle': x['cle'], 'nom': x['aliment'], 'ms': x['ms'], 'kg': x['cible']} for x in t.plan()['tournees'][0]['lignes']]; p.type('#cmd-kg', '800'); note(p.evaluate("document.activeElement.id") == 'cmd-kg' and p.input_value('#cmd-kg') == '800', "on tape sans perdre le champ")
    m = moteur(f"D => D.ilMenManque({{plafond: 10000, lignes: {json.dumps(l)}}}, {{cle: 'A6', kg: 800, choix: 'remplacer', par: 'A7'}})"); note(memes(t.kilos(), m), f"maïs remplacé à matière sèche égale : {t.total()} kg = moteur"); t.forme('écran 11'); t.t('envoyer'); t.etat('parti'); note(t.n == 2, f"il m'en manque : {t.n} touchers + les kilos")
    note(t.envois('commander')[-1]['depart']['type'] == 'manque' and abs(t.kilos()['A6'] - 800) < 0.1, 'commande partie, le résultat reste à l\'écran')
    t2 = T(); t2.ouvrir(); p = t2.p; t2.t('manque'); p.select_option('#cmd-al', 'A5'); t2.t('rien'); x = t2.txt(); note('Rien ne remplace cet aliment. À toi de décider.' in x and 'plus petite' not in x and p.locator('.cmd [data-f="envoyer"]').count() == 0, 'soja à 0 kg : « À toi de décider », rien de proposé')
    t2.t('choix', 'enregistrer|'); note('A5' not in t2.kilos() and 'Enregistrer' in t2.txt('.cmd-pied'), 'enregistrer sans rattraper : il décide'); p.fill('#cmd-kg', '100'); t2.t('choix', 'plus_petit|'); note(abs(t2.kilos()['A5'] - 100) < 0.1, 'mélangeuse plus petite')
    p.select_option('#cmd-al', 'A4'); note('Rien ne remplace' in t2.txt('#cmd-choix'), 'herbe : rien ne la remplace')
    p.select_option('#cmd-al', 'A1'); t2.t('rien'); note('Paille inventée' in t2.txt('#cmd-choix') and 'Z9' in t2.kilos() and 'Maïs' not in t2.txt('#cmd-choix'), 'foin absent : remplacé par la paille seulement'); t2.t('envoyer'); t2.etat('parti'); note(any(l['cle'] == 'Z9' and l['code'] == 'Z9' for l in t2.envois('commander')[-1]['lignes']), 'la paille part avec son code')
    t2.t('accueil'); t2.t('partir'); t2.t('de', 'poids'); t2.t('pasprevu'); note(p.locator('#cmd-choix').count() == 1, "aliment pas dans la liste : « Il m'en manque » proposé"); note(not t.err + t2.err, f'aucune erreur {(t.err + t2.err)[:2]}')


def declarer(T):
    t = T(); t.ouvrir(); p = t.p; t.n = 0; t.t('declarer'); t.forme('écran 12'); t.photo('12_fait_sans_appli.png'); t.t('auge', 'un_peu'); t.t('chauffe', 'non'); t.t('declok'); expect(p.locator('.cmd-decl')).to_be_visible(); t.etat('parti'); d = t.envois('declarer')
    note(len(d) == 1 and d[0]['auge'] == 'un_peu' and d[0]['chauffe'] == 'non' and re.match(r'\d\d:\d\d$', d[0]['heure']) and sum(l['kg'] for l in d[0]['lignes']) == d[0]['total'], 'déclarée : heure, auge, kilos'); note('Mélangeuse DÉCLARÉE' in t.txt() and 'jamais marquée « pesée »' in t.txt(), 'déclarée, jamais « pesée »'); t.forme('écran 12, fini')
    t.t('accueil'); t.t('declarer'); t.t('declnon'); p.fill('[data-dl="1"]', '250'); t.forme('écran 12, kilos changés'); p.fill('[data-dl="2"]', 'abc'); note(p.is_disabled('[data-f="declok"]'), 'kilos mal tapés : rien ne part'); p.fill('[data-dl="2"]', '0'); t.t('declok'); t.etat('parti'); d = t.envois('declarer')[-1]
    note(next(l['kg'] for l in d['lignes'] if l['cle'] == 'A2') == 250 and not any(l['cle'] == 'A3' for l in d['lignes']) and d['tournee'] == 'VL2', 'kilos changés, aliment à 0 retiré, 2e mélangeuse'); t.t('accueil'); t.t('declarer'); note('déjà notées' in t.txt(), 'plus rien à déclarer'); note(not t.err, f'aucune erreur {t.err[:2]}')


def pluie(T):
    t = T(); t.ouvrir(); p = t.p; note(p.locator('.cmd-pluie [data-mais]').count() == 2 and 'Orge' not in t.txt('.cmd-pluie'), 'il a plu : une ligne par maïs'); t.t('pluie', 'A6|2'); p.wait_for_timeout(300); d = t.envois('pluie')[-1]; note(d['code'] == 'A6' and d['baisse'] == 2 and "32 % jusqu'à ce soir. Demain, retour à 34 %" in t.txt('.cmd-pluie'), 'pluie : − 2 points sur ce maïs')
    t.t('partir'); t.t('de', 'total'); p.fill('#cmd-kg', '5000'); m = moteur(f"D => D.melangeusePleine({js_ration(INV, {'A6': 32})}, {{total: 5000}})"); note(memes(t.kilos(), m), 'le calcul suit la matière sèche du jour, une seule fois'); t.t('retour'); t.t('accueil'); t.t('pluie', 'A6|2'); p.wait_for_timeout(300); note(t.envois('pluie')[-1]['baisse'] == 0, 'toucher encore : retour à l\'analyse')
    t.coupe = True; t.t('pluie', 'A7|1'); p.wait_for_timeout(300); t.t('partir'); t.t('de', 'total'); p.fill('#cmd-kg', '5000'); m = moteur(f"D => D.melangeusePleine({js_ration(INV, {'A7': 37})}, {{total: 5000}})"); note(memes(t.kilos(), m), 'sans réseau : le calcul du téléphone en tient compte')
    t.t('retour'); t.t('accueil'); note('Pas encore parti' in t.txt('.cmd-pluie'), 'sans réseau : la baisse est dite « pas encore parti »'); t.coupe = False; p.evaluate("ARVORIK.socle.viderFile()"); p.wait_for_timeout(500); note(t.envois('pluie')[-1]['baisse'] == 1 and 'Pas encore parti' not in t.txt('.cmd-pluie'), 'réseau revenu : partie'); t.t('partir'); t.t('de', 'total'); p.fill('#cmd-kg', '5000'); note(memes(t.kilos(), m), 'baisse arrivée au serveur : pas comptée deux fois'); note(not t.err, f'aucune erreur {t.err[:2]}')


def reseau(T):
    t = T(); t.ouvrir(); p = t.p; t.coupe = True; t.t('plein'); t.t('oui'); t.etat('garde'); note('Pas encore partie' in t.txt('.cmd-pied') and not t.envois('commander'), f"sans réseau : {t.txt('.cmd-pied .cmd-n')!r}"); t.forme('commande pas encore partie')
    t.p.reload(); mel.commande(t.p); t.p.wait_for_selector('.cmd-corps'); t.etat('garde'); note(True, 'appli fermée puis rouverte sans réseau : elle attend toujours')
    t.coupe = False; p.evaluate("Promise.all([ARVORIK.socle.viderFile(), ARVORIK.socle.viderFile()])"); t.etat('parti'); p.evaluate("ARVORIK.socle.viderFile()"); p.wait_for_timeout(400); note(len([d for d in t.appels if d.get('action') == 'melangeuse.commander']) == 1 and t.cmd, 'réseau revenu : la commande part une seule fois')
    # réponse perdue : le serveur a reçu, le téléphone ne le sait pas
    t2 = T(); t2.ouvrir(); perdu = {'n': 0}
    def perdre(route):
        d = json.loads(route.request.post_data or '{}')
        if d.get('action') == 'melangeuse.commander' and not perdu['n']: perdu['n'] = 1; t2.melangeuse('commander', d); return route.abort()
        return route.fallback()
    t2.ctx.route(API + '**', perdre); t2.t('plein'); t2.t('oui'); t2.etat('garde'); t2.p.evaluate("ARVORIK.socle.viderFile()"); t2.etat('parti'); note(len(t2.envois('commander')) == 1, 'réponse perdue en route : comptée une fois (même _id)')
    # appli fermée pendant l'envoi : au retour, le même _id repart
    t4 = T(); t4.ouvrir(); t4.ctx.route(API + '**', lambda r: None if 'melangeuse.commander' in (r.request.post_data or '') else r.fallback()); t4.t('plein'); t4.t('oui'); t4.etat('envoi'); t4.ctx.unroute(API + '**'); t4.ctx.route(API + '**', t4.api); t4.p.reload(); mel.commande(t4.p); t4.etat('parti'); note(len(t4.envois('commander')) == 1, "appli fermée pendant l'envoi : la commande repart, une fois")
    # annulée avant d'être partie ; Kevin charge lui-même
    t3 = T(); t3.ouvrir(); t3.coupe = True; t3.t('plein'); t3.t('oui'); t3.etat('garde'); t3.t('annuler'); expect(t3.p.locator('.cmd .cmd-n').first).to_contain_text('Annulée'); note('Annulée sur ce téléphone' in t3.txt(), 'annulée sans réseau : dit'); t3.coupe = False; t3.p.evaluate("ARVORIK.socle.viderFile()"); t3.p.wait_for_timeout(500); note(t3.cmd is None and len(t3.envois('commander')) == 2 and t3.p.locator('.cmd [data-f="plein"]').count() == 1, "commande puis annulation, dans l'ordre")
    t3.coupe = True; t3.t('partir'); t3.t('de', 'total'); t3.p.fill('#cmd-kg', '4000'); t3.t('envoyer'); t3.etat('garde'); t3.t('ici'); t3.p.wait_for_selector('.mg-grille, .mg-liste, #mg-etats'); ch = t3.p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03'))"); note(abs(sum(l['cible'] for l in ch['t']['lignes']) - 4000) < 1 and len(ch['lignes']) == 7, 'sans réseau, Kevin charge : « Je charge » s\'ouvre avec SES kilos')
    note(not t.err + t2.err + t3.err, f'aucune erreur {(t.err + t2.err + t3.err)[:2]}')


def vieux(T):
    t = T(version='0.6.6', absentes=('melangeuse.commander', 'melangeuse.pluie', 'melangeuse.declarer')); t.ouvrir(); p = t.p; t.t('plein'); t.t('oui'); t.etat('vieux'); note("le serveur n'est pas à jour. Rien n'est perdu" in t.txt('.cmd-pied'), f"vieux serveur : {t.txt('.cmd-pied .cmd-n')!r}")
    note(len(p.evaluate("ARVORIK.socle.file()")) == 1, 'vieux serveur : la commande est dans la file'); t.t('pluie', 'A6|1'); p.wait_for_timeout(300); note("serveur n'est pas à jour" in t.txt('.cmd-corps'), 'vieux serveur, pluie : dit'); t.t('ouvrir', 'vide'); t.t('plus', 'vide'); t.t('ok', 'vide'); p.wait_for_timeout(300); note(not any('augeVide' in d for d in t.appels), 'vieux serveur : « auge vide » reste sur le téléphone, et c\'est dit')
    t.rouvrir(); t.etat('vieux'); t.absentes = set(); t.version = '0.6.7'; p.reload(); mel.commande(p); p.evaluate("ARVORIK.socle.viderFile()"); t.etat('parti'); note(len(t.envois('commander')) == 1 and len(t.envois('pluie')) == 1, 'serveur mis à jour : tout part, une fois'); note(not t.err, f'aucune erreur {t.err[:2]}')
    t2 = T(refuse='Pas plus de 10 000 kg.'); t2.ouvrir(); t2.t('plein'); t2.t('oui'); t2.etat('echec'); note('Pas plus de 10 000 kg.' in t2.txt('.cmd-pied'), 'refusée par le serveur : la raison est dite'); t2.refuse = ''; t2.t('renvoyer'); t2.etat('parti'); note(len(t2.envois('commander')) == 1, '« Réessayer » : partie')


def chargement(T):
    t = T(); t.ouvrir(); p = t.p; t.t('deja'); p.wait_for_selector('.mg-b4'); note(p.locator('.mg-b4[data-etat="a_faire"]').count() >= 1, "« J'ai déjà chargé… » mène aux gros boutons"); mel.charger(p); p.wait_for_selector('.mg-mode .mg-liste'); p.click('#mg-stop'); p.click('#mg-reduire'); mel.commande(p)
    t.t('plein'); note('mélangeuse suivante' in t.txt('.cmd-pied'), 'chargement en cours : dit avant'); t.t('oui'); t.etat('parti'); note('vaut pour la mélangeuse suivante' in t.txt('.cmd-pied') and p.locator('.cmd [data-f="ici"]').count() == 0, 'chargement en cours : « vaut pour la mélangeuse suivante »'); note(p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03')).t.lignes[0].cible") != t.cmd['lignes'][0]['kg'], 'le chargement en cours ne change pas')
    t.t('declarer'); note("Finis-le d'abord" in t.txt(), 'pas de déclaration pendant un chargement'); t.t('accueil'); t.t('trompe'); p.wait_for_selector('.mg-b4[data-etat="en_cours"]'); p.click('.mg-b4[data-etat="en_cours"]'); p.wait_for_selector('.mg-mode .mg-liste'); note(True, '« Je me suis trompé » : les boutons, « En cours » rouvre le chargement'); note(not t.err, f'aucune erreur {t.err[:2]}')


def autre(T):
    """serveur 0.6.7 : la commande faite sur un autre téléphone ; la commande chargée par le chauffeur"""
    c = {'id': 'autre', 'date': str(AUJ), 'depart': {'type': 'total', 'kg': 3000}, 'lignes': [{'cle': 'A6', 'code': 'A6', 'aliment': 'Maïs du haut', 'kg': 3000, 'ms': 34}], 'total': 3000, 'prepaKg': 0}
    t = T(neuf=True); t.cmd = c; t.ouvrir(); note('3 000 kg. Partie à 7 h 00' in t.txt('.cmd-pied'), 'commande faite ailleurs : montrée'); t.t('annuler'); expect(t.p.locator('.cmd [data-f="plein"]')).to_be_visible(); note(t.cmd is None, 'et annulable')
    x = T(prenom='Xavier', role='salarie', responsable=True, neuf=True); x.cmd = c; x.ouvrir(); x.t('kilos'); note('Maïs du haut' in x.txt() and x.p.locator('.cmd [data-f="annuler"]').count() == 0, 'responsable : voit les kilos, ne peut pas annuler')
    t.t('plein'); t.t('oui'); t.etat('parti'); t.cmd = None; t.p.evaluate("() => { const m = JSON.parse(localStorage.getItem('arvorik_commande_v1')); m.cmd.heure = '00:00'; localStorage.setItem('arvorik_commande_v1', JSON.stringify(m)); Object.keys(localStorage).filter(k => k.includes('melangeuse.plan')).forEach(k => localStorage.removeItem(k)); }"); t.rouvrir(); note(t.p.locator('.cmd [data-f="plein"]').count() == 1, 'commande chargée par le chauffeur : le bouton « Mélangeuse pleine » revient'); note(not t.err + x.err, f'aucune erreur {(t.err + x.err)[:2]}')


def droits(T):
    t = T(prenom='Léa', role='chauffeur', responsable=False); t.p.goto(t.url + 'index.html?x=1#m/melangeuse'); t.p.wait_for_selector('.mg-b4'); note(t.p.locator('#mg-controle, [data-c="commande"]').count() == 0, 'chauffeur : ni « Contrôle » ni commande')
    t.p.evaluate("() => { const z = document.createElement('div'); z.id = 'z'; document.querySelector('.mg').append(z); return ARVORIK.commande.rendre(z, ARVORIK.socle.ctx('melangeuse')); }"); note(t.p.locator('#z .cmd').count() == 0 and 'pour Kevin' in t.txt('#z'), 'chauffeur : même ouvert de force, rien')
    t2 = T(prenom='Xavier', role='salarie', responsable=True); t2.ouvrir('.cmd-corps'); note(t2.p.locator('.cmd [data-f]:not([disabled])').count() == 0 and 'La semaine' in t2.txt(), 'responsable : il lit, aucun bouton'); t2.cmd = {'id': 'x', 'lignes': [{'cle': 'A1', 'code': 'A1', 'aliment': 'Foin inventé', 'kg': 500, 'ms': 86}]}; note(not t.err + t2.err, f'aucune erreur {(t.err + t2.err)[:2]}')


def sans(T):
    for quoi, titre in (('module', 'sans le module'), ('casse', 'module cassé')):
        t = T(sans=(quoi,)); t.p.goto(t.url + 'index.html?x=1#m/melangeuse'); mel.controle(t.p); n = t.p.locator('[data-c="commande"]').count(); vues = []
        for m in ('semaine', 'refus', 'stocks'): t.p.evaluate(f"location.hash = 'm/{m}'"); t.p.wait_for_selector('.mod-' + m); t.p.wait_for_timeout(250); vues.append(t.p.locator('.mod-erreur').count())
        err = [e for e in t.err if 'cassé exprès' not in e]; note(n == 0 and vues == [0] * 3 and (quoi == 'casse' or not err), f'{titre} : pas d\'onglet, les autres écrans marchent {vues}')
    t = T(); t.ouvrir(); vues = []
    for m in ('semaine', 'refus', 'stocks'): t.p.evaluate(f"location.hash = 'm/{m}'"); t.p.wait_for_selector('.mod-' + m); t.p.wait_for_timeout(250); vues.append(t.p.locator('.mod-erreur').count())
    note(vues == [0] * 3 and not t.err, f'avec le module : les autres écrans marchent {vues} {t.err[:2]}')
    t = T(sans=('calcul',)); t.ouvrir('.cmd-corps'); note("Le calcul n'est pas chargé" in t.txt() and 'La semaine' in t.txt(), 'sans le moteur : dit, les heures et la semaine restent')
    E = "(window.ARVORIK = window.ARVORIK || {}).calculs = window.ARVORIK.calculs || {}; ARVORIK.calculs.equilibre = {evaluer: (l, r) => %s};"
    t = T(equilibre=E % "({ok: true, etat: 'orange', titre: 'Équilibre à surveiller', messages: ['Trop d\\'orge.'], n: [l.length, r.length]})"); t.ouvrir(); note(t.txt('[data-voyant]') == "Équilibre à surveiller Trop d'orge.", 'voyant présent : affiché'); t.t('plein'); t.t('oui'); t.etat('parti'); note(t.envois('commander')[0]['equilibre']['etat'] == 'orange', 'le voyant part avec la commande')
    t = T(equilibre=E % "{ throw new Error('x'); }"); t.ouvrir(); note(t.p.locator('.cmd-voy').count() == 0 and not t.err, 'voyant en panne : pas de voyant, rien de cassé')


def reference(T):
    if not REF: print('SAUTÉ  3 cas de référence : donner ARVORIK_RATION_REF (hors dépôt)'); return
    R = json.loads(pathlib.Path(REF).read_text(encoding='utf8')); l = [tuple(x) for x in R['lignes']]
    t = T(ration=l, ms=R['ms_2312']); t.ouvrir(); t.t('partir'); t.t('de', 'poids'); t.p.select_option('#cmd-al', 'plemy'); t.p.fill('#cmd-kg', '1125'); m = moteur(f"D => D.jeParsDe({js_ration(l, R['ms_2312'])}, {{type: 'poids', cle: 'plemy', kg: 1125}})")
    note(round(t.total()) == 3496 and memes(t.kilos(), m), f"23/12 : 1 125 kg de Plémy déjà chargés : {t.total()} kg (3 496), mêmes kilos que le moteur"); t.photo('10_je_pars_de.png'); t.t('envoyer'); t.etat('parti')
    t = T(ration=l, ms=R['ms_2312']); t.ouvrir(); t.t('plein'); t.t('oui'); t.etat('parti'); t.t('kilos'); m = moteur(f"D => D.melangeusePleine({js_ration(l, R['ms_2312'])})"); note(t.total() == 10000 and memes(t.kilos(), m), 'mélangeuse pleine : 10 000 kg, mêmes kilos que le moteur')
    for cap, total, attendu in ((10500, 10500, 10013), (10000, 10000, 9547)):
        t = T(ration=l, ms=R['ms_2012'], total=total, cap=cap); t.ouvrir(); t.t('manque'); t.p.select_option('#cmd-al', 'plemy'); t.p.fill('#cmd-kg', '1100'); d = [{'cle': x['cle'], 'nom': x['aliment'], 'ms': x['ms'], 'kg': x['cible']} for x in t.plan()['tournees'][0]['lignes']]
        m = moteur(f"D => D.ilMenManque({{plafond: {cap}, lignes: {json.dumps(d)}}}, {{cle: 'plemy', kg: 1100, choix: 'remplacer'}}, {{plafond: {cap}}})"); note(abs(t.total() - attendu) <= 2 and memes(t.kilos(), m), f'20/12 : 1 100 kg de Plémy, départ {total} : {t.total()} kg ({attendu}), mêmes kilos que le moteur')
        if cap == 10000: t.photo('11_il_m_en_manque.png')
        else: note(t.p.locator('.cmd [data-f="envoyer"]').count() == 0, 'plus de 10 000 kg : « Envoyer » absent'); t.t('ramener'); note(t.total() <= 10000, f'ramenée à {t.total()} kg'); t.t('envoyer'); t.etat('parti')
        note(not t.err, f'aucune erreur {t.err[:2]}')


def demo(nav, url):
    c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); p = c.new_page(); err = []; p.on('pageerror', lambda e: err.append(str(e)))
    page = (RACINE / 'index.html').read_text(encoding='utf8'); page = page if 'ration_depart' in page else page.replace('<script src="arbres.js"></script>', '<script src="arbres.js"></script><script src="calculs/ration_depart.js"></script>')
    c.route('**/index.html*', lambda r: r.fulfill(content_type='text/html', body=page)); c.route('**/modules/melangeuse.js', lambda r: r.fulfill(content_type='application/javascript', body=fichier_melangeuse()))
    c.add_init_script("if (!sessionStorage.getItem('arvorik_demo')) sessionStorage.setItem('arvorik_demo', JSON.stringify({reglages: {'melangeuse.vl_calcul': 'appli', 'melangeuse.vl_max_kg': '10000'}}))")
    p.goto(url + 'index.html?demo=Kevin&modules=melangeuse%2Bcss,commande%2Bcss#m/melangeuse'); mel.commande(p); p.click('.cmd [data-f="plein"]'); p.click('.cmd [data-f="oui"]'); p.wait_for_selector('.cmd [data-etat="parti"]'); p.click('.cmd [data-f="annuler"]'); p.wait_for_selector('.cmd [data-f="plein"]'); p.click('.cmd [data-f="declarer"]'); p.click('.cmd [data-f="declok"]'); p.wait_for_selector('.cmd-decl'); note(not err, f'démo : commander, annuler, déclarer {err[:2]}'); c.close()


def main():
    srv = serveur(); url = f'http://127.0.0.1:{srv.server_address[1]}/'; choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f, neuf in [(x, False) for x in (accueil, pleine, partir, manque, declarer, pluie, reseau, vieux, chargement, autre, droits, sans, reference)] + [(x, True) for x in (accueil, pleine, declarer, pluie, reseau, chargement)]:
            if choix and f.__name__ not in choix: continue
            ts = []
            def T(**o): ts.append(Tel(nav, url, **{'neuf': neuf, **o})); return ts[-1]
            print('---', f.__name__, '(serveur 0.6.7 : reperes, commande, pluie)' if neuf else '')
            try: f(T)
            except Exception as e: note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})'); traceback.print_exc() if os.environ.get('DETAIL') else None; ts and ts[-1].p.screenshot(path='/tmp/commande_echec_' + f.__name__ + '.png')
            for t in ts: t.ctx.close()
        if not choix or 'demo' in choix:
            try: demo(nav, url)
            except Exception as e: note(False, f'demo : arrêté ({str(e).splitlines()[0][:200]})')
        nav.close()
    srv.shutdown(); print(f'commande_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
