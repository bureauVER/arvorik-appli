"""« Préparer » et « Partager » (refonte rations, vague 2, ordre V2-T4). 390 × 844, VRAIS .gs sur les faux services Google, ration et personnes INVENTÉES.
   CHROME=/opt/pw-browsers/chromium python3 tests/preparer_playwright.py [dossier des captures]     SEULEMENT=accueil,modes pour une partie
   « Minéral : pas plus de » = cible + 2 %, arrondi en dessous au kilo (décision de Kevin du 01/01/2027, avant : + 5 %).
   Avant la fusion avec le moteur « chargement » : DOUBLURE=<fichier .js hors du dépôt> l'ajoute à calculs/moteur.js.
   Les attentes viennent du contrat V2, du contrat du lot 1 (cas T2, J1, J4) et des consignes ; jamais du code de l'écran.
   Seule l'adresse de l'appli est locale ; « l'API » est un petit serveur Node écrit dans un dossier temporaire."""
import json, os, pathlib, re, subprocess, sys, tempfile, traceback, urllib.request, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/preparer_captures'); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN, XAVIER, LEA, RESP = 'KEVINTESTANCIENLIEN1', 'XAVIERTESTANCIENLIEN', 'LEATESTANCIENLIEN01', 'MARCTESTANCIENLIEN01'
JOUR = '2027-03-10'
ok, ko = [], []
DOUBLURE = os.environ.get('DOUBLURE')

SERVEUR_JS = r"""
'use strict';
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const R = process.env.RACINE, F = require(R + '/tests/faux_google');
const g = F.creer({colonnes: 26}), G = g.G, decalage = new Date('2027-03-10T10:00:00').getTime() - Date.now();
const V = vm.runInContext('Date', G), D = function (...a) { return a.length ? new V(...a) : new V(Date.now() + decalage); };
D.prototype = V.prototype; D.now = () => Date.now() + decalage; D.parse = V.parse; D.UTC = V.UTC; G.Date = D;
const gs = fs.readdirSync(R + '/apps-script').filter(f => f.endsWith('.gs'));
['Api.gs', ...gs.filter(f => f !== 'Api.gs').sort()].forEach(f => g.charger(['apps-script/' + f]));
const gens = [['Kevin', 'kevin', 'KEVINTESTANCIENLIEN1'], ['Xavier', 'salarie', 'XAVIERTESTANCIENLIEN'], ['Léa', 'chauffeur', 'LEATESTANCIENLIEN01'], ['Marc', 'responsable', 'MARCTESTANCIENLIEN01']];
g.props.API_CLES = JSON.stringify(Object.fromEntries(gens.map(([prenom, role, cle]) => [cle, {prenom, role, actif: true}])));
g.personnes(gens.map(([prenom, role]) => ({prenom, role})));
const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
regler('acces.semaine_test', 'non'); regler('equipe.responsables', 'Marc');
const ALIM = [['A901', 'Foin inventé', 80, 2, 'fourrage'], ['A902', 'Orge inventée', 90, 1.8, 'concentre'], ['A903', 'Minéral inventé', 90, 0.9, 'mineral'], ['A904', 'Herbe inventée', 25, 5, 'fourrage'],
  ['A905', 'Soja inventé', 90, 1.8, 'concentre'], ['A906', 'Maïs du bas inventé', 35, 5.6, 'fourrage'], ['A907', 'Maïs du haut inventé', 40, 2.6, 'fourrage']];
const ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };
const o = require(R + '/tests/alim_feuille_fictive')();
o.Ration_100 = [['Ration de base'], ['Aliment']].concat(ALIM.map(a => ligne({0: a[1], 1: a[2] / 100, 6: a[3], 7: a[3] * 100 / a[2], 10: a[0]})), [['TOTAL']]);
const VACHES = Number(process.env.VACHES || 150);
o['Réglage vache'][0][1] = VACHES; o.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 0]];
const ss = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
const appel = (action, d) => { const x = g.appel('KEVINTESTANCIENLIEN1', action, {...d, _ecriture: true, _id: 'S' + action.replace(/\W/g, '') + Math.random().toString(36).slice(2)}); if (!x.ok) throw new Error(action + ' : ' + x.erreur); return x; };
/* le passage du matin : une ligne « horizon » par lot */
const eff = g.executer('ongletApi_')('Effectifs_jour', ['date', 'code_lot', 'effectif', 'source', 'saisi_le', 'auteur', 'id']);
[['VL_BREHAND', VACHES], ['BOX3', 0]].forEach(([c, n]) => eff.appendRow(["'2027-03-10", c, n, 'horizon', new D(), 'passage du matin', 'h-' + c]));
if (process.env.SOURCE !== 'feuille') {
  ALIM.forEach(a => appel('aliments.ecrire', {code: a[0], nom: a[1], categorie: a[4], msDefaut: a[2]}));
  appel('rationref.enregistrer', {id: 'ration-essai-1', lot: 'VL_BREHAND', du: '2027-03-01', motif: 'essai', confirme: 'oui',
    lignes: ALIM.map((a, i) => ({ordre: i + 1, code: a[0], aliment: a[1], type_valeur: 'kg_ms_vache', valeur: a[3], max_brut_kg: a[0] === 'A906' ? 16 : '', compense_par: a[0] === 'A906' ? 'A907' : '', ou: 'melangeuse'}))});
}
if (process.env.PREPA) {   // box 3 prélevé sur la VL : 6 vaches × 2 jours × 25 kg inventés = 300 kg
  appel('rationref.enregistrer', {id: 'ration-prepa-1', lot: 'PREPA', du: '2027-03-01', motif: 'essai', confirme: 'oui',
    lignes: [{role: 'ration_vl', valeur: 25}, {role: 'paille', code: 'A011', valeur: 3}, {role: 'zeo', code: 'A903', valeur: 1.5}]});
  appel('prepa.mode', {id: 'mode-box3-1', box: 'box3', mode: 'vl', du: '2027-03-01', motif: 'essai'});
  appel('prepa.box', {box: '3', vaches: 6, jours: 2});
}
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


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True); return c
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t or '').strip()
def nb(t): return float(re.sub(r'[^\d,.-]', '', t).replace(',', '.'))
def mille(n): return f'{int(n):,}'.replace(',', ' ')


class Serveur:
    def __init__(self, **env):
        d = pathlib.Path(tempfile.mkdtemp()); (d / 's.js').write_text(SERVEUR_JS, encoding='utf8')
        self.proc = subprocess.Popen(['node', str(d / 's.js')], env=dict(os.environ, RACINE=str(RACINE), **env), stdout=subprocess.PIPE, text=True)
        l = self.proc.stdout.readline()
        if not l: raise RuntimeError('le faux serveur ne démarre pas')
        self.url = f"http://127.0.0.1:{json.loads(l)['port']}"
    def brut(self, chemin, corps=None): return urllib.request.urlopen(urllib.request.Request(self.url + chemin, data=corps.encode() if corps else None), timeout=30).read().decode()
    def feuille(self, nom): return json.loads(self.brut('/feuille?nom=' + urllib.parse.quote(nom)))['lignes']


class Tel:
    def __init__(self, nav, url, s, cle=KEVIN, absents=()):
        self.s, self.url, self.cle = s, url, cle
        self.appels, self.err, self.coupe, self.retenir = [], [], False, False
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR', has_touch=True)
        c.set_default_timeout(8000)
        if DOUBLURE:   # essai avant la fusion : fonctions « chargement » ajoutées au moteur (fichier hors du dépôt)
            c.route('**/calculs/moteur.js', lambda r: r.fulfill(content_type='application/javascript', body=(RACINE / 'calculs/moteur.js').read_text(encoding='utf8') + pathlib.Path(DOUBLURE).read_text(encoding='utf8')))
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'), count=1)
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))

        def api(route):
            if self.coupe: return route.abort()
            corps = route.request.post_data or '{}'; d = json.loads(corps); self.appels.append(d)
            if self.retenir and d.get('action') == 'melangeuse.commander': return None      # envoi resté en l'air
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=s.brut('/exec', corps))
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        for a in absents: c.route(f'**/modules/{a}', lambda r: r.fulfill(status=404, body='absent'))
        c.add_init_script("window.__partage = []; Object.defineProperty(navigator, 'share', {configurable: true, value: async d => { window.__partage.push(d); }});")
        self.page()
    def page(self):
        self.p = p = self.ctx.new_page(); p.clock.set_fixed_time(f'{JOUR}T10:00:00+01:00')
        p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text + ' ' + str((m.location or {}).get('url', ''))) if m.type == 'error' and 'ERR_FAILED' not in m.text and 'ERR_INTERNET' not in m.text else None)

    def ouvrir(self, ancre='m/preparer'):   # lot 2 : la carte « Préparer » n'est plus sur l'accueil, elle est en haut de l'écran Préparer
        self.p.goto(f'{self.url}index.html?cle={self.cle}#{ancre}'); self.p.wait_for_function('window.ARVORIK && window.ARVORIK.socle'); self.p.wait_for_timeout(900)
    def carte(self): return self.p.locator('#entreePreparer .pp-entree')
    def demander(self, texte):
        """depuis l'écran Préparer : un toucher dans le champ, la phrase, un toucher sur Calculer"""
        self.p.click('.pp-entree .pp-dire'); self.p.fill('.pp-entree .pp-dire', texte); self.p.click('.pp-entree [data-f="calculer"]')
        self.p.wait_for_timeout(1500)   # lot 2 : l'écran Préparer est déjà là sous la carte, on attend qu'il soit redessiné
    def ecran(self):
        self.p.wait_for_selector('.pp [data-k="plafond"]'); self.p.wait_for_function("[...document.styleSheets].some(s => /preparer\\.css/.test(s.href))"); self.p.wait_for_timeout(300)
    def direct(self): self.ouvrir(); self.carte().wait_for(); self.p.click('.pp-entree [data-f="calculer"]'); self.p.wait_for_timeout(1500); self.ecran()
    def texte(self, s='body'): return lisse(self.p.inner_text(s))
    def lignes(self): return self.p.evaluate("[...document.querySelectorAll('.pp-res tbody tr')].map(t => [t.cells[0].innerText, t.cells[1].innerText, t.cells[2].innerText])")
    def kilos(self): return [nb(l[1]) for l in self.lignes()]
    def cumuls(self): return [nb(l[2]) for l in self.lignes()]
    def total(self): return float(self.p.get_attribute('.pp-res [data-total]', 'data-total')) if self.p.locator('.pp-res [data-total]').count() else None
    def val(self, k): return self.p.input_value(f'.pp [data-k="{k}"]')
    def mettre(self, k, v): self.p.fill(f'.pp [data-k="{k}"]', str(v)); self.p.wait_for_timeout(150)
    def toucher(self, f, v=None): self.p.click(f'.pp [data-f="{f}"]' + (f'[data-v="{v}"]' if v is not None else '')); self.p.wait_for_timeout(200)
    def effectif(self, code, n):
        z = f'.pp [data-lot="{code}"]'; self.p.click(f'{z} [data-f="effmod"]'); self.p.fill(f'{z} input', str(n)); self.p.click(f'{z} [data-f="effok"]'); self.p.wait_for_timeout(900)
    def viderFile(self): self.p.evaluate('ARVORIK.socle.viderFile()'); self.p.wait_for_timeout(900)
    def envoyer(self): self.p.click('.pp [data-f="envoyer"]'); self.p.wait_for_selector('.pp [data-etat]'); self.p.wait_for_timeout(1200)
    def commandes(self): return self.s.feuille('Commandes_melangeuse')
    def etat(self): return self.p.get_attribute('.pp [data-etat]', 'data-etat') if self.p.locator('.pp [data-etat]').count() else None
    def forme(self, m, zone='.pp'):
        r = self.p.evaluate("""z => { const v = [...document.querySelectorAll(z + ' button, ' + z + ' input, ' + z + ' select')].filter(b => b.offsetParent);
          return {l: document.documentElement.scrollWidth, n: v.length, petits: v.filter(b => b.getBoundingClientRect().height < 43.5).map(b => (b.textContent || b.getAttribute('data-k') || b.tagName).slice(0, 30) + ' ' + Math.round(b.getBoundingClientRect().height)),
          d: [...document.querySelectorAll(z + ' *')].filter(b => b.offsetParent && b.getBoundingClientRect().right > 391).map(b => b.tagName + '.' + b.className).slice(0, 4),
          coupe: v.filter(b => b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.slice(0, 30))} }""", zone)
        note(r['n'] > 0 and r['l'] <= 390 and not r['d'] and not r['petits'] and not r['coupe'], f"{m} : pas de défilement de côté ({r['l']} px), {r['n']} boutons et champs ≥ 44 px {r['petits']} {r['d']} {r['coupe']}")
    def photo(self, n, sel=None):
        self.p.wait_for_timeout(200)
        fixe = '#barre { display: none !important } header { position: static !important }'   # sinon les barres fixes cachent le milieu de l'image
        if sel: self.p.locator(sel).first.screenshot(path=str(CAPT / n), style=fixe)
        else: self.p.screenshot(path=str(CAPT / n), full_page=True, style=fixe)


class Monde:
    def __init__(self, nav, url): self.nav, self.url, self.ss, self.ts = nav, url, [], []
    def serveur(self, **env): self.ss.append(Serveur(**env)); return self.ss[-1]
    def tel(self, s=None, cle=KEVIN, **k): self.ts.append(Tel(self.nav, self.url, s or self.serveur(), cle, **k)); return self.ts[-1]
    def erreurs(self, sauf=None):
        # modules annoncés dans config.js mais pas encore écrits (lots, historique) : leur 404 n'est pas une panne
        pas_ecrits = [f.name for m in ('preparer_lots', 'historique', 'bilan') for f in (RACINE / f'modules/{m}.js', RACINE / f'modules/{m}.css') if not f.exists()]
        e = [x for t in self.ts for x in t.err if not (sauf and re.search(sauf, x)) and not ('404' in x and any(x.endswith('/' + n) for n in pas_ecrits))]; note(not e, f'0 erreur dans la console {e[:3]}')
    def fermer(self):
        for t in self.ts: t.ctx.close()
        for s in self.ss: s.proc.terminate()


T2 = [450, 360, 180, 3600, 360, 2880, 1170]
J1 = [435, 350, 175, 3485, 350, 2785, 1130]
NOMS = ['Foin inventé', 'Orge inventée', 'Minéral inventé', 'Herbe inventée', 'Soja inventé', 'Maïs du bas inventé', 'Maïs du haut inventé']
def cumul(l): return [sum(l[:i + 1]) for i in range(len(l))]


def accueil(M):
    s = M.serveur(); t = M.tel(s)
    # lot 2, décision de Kevin : accueil = KPI seuls ; la carte est sur l'écran Préparer
    t.ouvrir('m/preparer'); note(t.carte().count() == 1 and t.carte().is_visible() and 'Dis ou écris' in t.texte('#entreePreparer'), 'Écran Préparer de Kevin : la carte « Préparer » avec « Dis ou écris »')
    t.forme('carte de l\'écran Préparer', '.pp-entree'); t.photo('01_preparer_kevin.png')
    for a in ('accueil', 'm/kpi'):
        t.ouvrir(a); note(t.p.locator('.pp-entree').count() == 0, f'Accueil ({a}) : pas de carte « Préparer »')
    t.photo('02_accueil_chiffres.png')
    t.ouvrir('m/journee'); note(not t.carte().is_visible() if t.carte().count() else True, 'ailleurs (Ma journée) : pas de carte visible')
    for cle, qui in ((XAVIER, 'salarié'), (LEA, 'chauffeur')):
        u = M.tel(s, cle)
        for a in ('accueil', 'm/kpi', 'm/journee'):
            u.ouvrir(a); note(u.p.locator('.pp-entree').count() == 0, f'{qui}, {a} : pas de carte')
        u.ouvrir('m/preparer'); note(u.p.locator('.pp-res, [data-f="envoyer"]').count() == 0, f'{qui} : même par l\'adresse, ni kilos ni envoi')
    r = M.tel(s, RESP); r.ouvrir('m/preparer')
    if note(r.carte().count() == 1, 'responsable : la carte est là'):
        r.demander('fais-moi une mélangeuse de 9 tonnes'); r.ecran(); note(r.total() == 9000 and r.p.locator('[data-f="envoyer"]').count() == 0, f'responsable : voit les kilos ({r.total()}), aucun bouton d\'envoi')
    # « fais-moi une mélangeuse de 9 tonnes » : 2 touchers au plus
    t.ouvrir(); t.p.evaluate("window.__t = 0; addEventListener('pointerdown', () => window.__t++, true)")
    t.demander('fais-moi une mélangeuse de 9 tonnes'); t.p.wait_for_selector('.pp-res tbody tr'); t.p.wait_for_timeout(500); n = t.p.evaluate('window.__t')
    vu = t.p.evaluate("(() => { const b = document.querySelector('.pp-res [data-total]').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })()")
    note(n <= 2 and vu, f'9 tonnes : {n} touchers, le total est sous les yeux ({vu})')
    note(t.total() == 9000 and t.kilos() == T2 and t.cumuls() == cumul(T2) and [l[0] for l in t.lignes()] == NOMS, f'tableau : total {t.total()}, {t.kilos()}, cumul final {t.cumuls()[-1:]}, dans l\'ordre')
    t.p.screenshot(path=str(CAPT / '03_neuf_tonnes_deux_touchers.png'))
    note(not any(d.get('action') in ('preparer.comprendre', 'melangeuse.commander') for d in t.appels), 'phrase claire : comprise sur le téléphone, rien envoyé')
    t.ouvrir(); t.p.click('.pp-entree [data-v="9000"]'); t.p.wait_for_selector('.pp-res tbody tr'); note(t.total() == 9000, 'raccourci « 9 000 » : 1 toucher, 9 000 kg')
    M.erreurs()


def modes(M):
    # T2 : taille, 9 000 kg dont 300 de prépa, 180 vaches, distribution 10 h, auges sans reste
    t = M.tel(M.serveur(VACHES='180')); t.ouvrir(); t.demander('mélangeuse de 9 tonnes'); t.ecran()
    note(t.p.locator('.pp [data-data-source="feuille"], .pp [data-source="feuille"]').count() == 0, 'ration de l\'appli : pas d\'alerte « ancienne feuille »')
    t.mettre('prepa', 300); x = t.texte('#v-module .pp')
    note(t.total() == 9000 and t.kilos() == T2 and t.cumuls() == cumul(T2), f'T2 : {t.kilos()} total {t.total()}')
    note('demain à 8 h 31' in x, f"T2 : tient jusqu'à demain 8 h 31 ({re.findall(r'Tient jusqu[^.]*', x)})")
    note('Dont 300 kg' in x, 'T2 : la part du box 3 (300 kg) est dite')
    note(re.search(r'[−-] ?4[67] min', x) is not None, 'T2 / M1 : « −47 min pour les VL » affiché (contrat lot 1 prepaMin 46,6 ; prompt M7)')
    note('Minéral : pas plus de 183 kg' in x, f"T2 : minéral au plus 183 kg ({re.findall(r'Minéral : [^.]*', x)})")
    note(t.val('nordKg') == '3050' and t.val('sudKg') == '5650', f"T2 : nord / sud 35-65 de la ration des vaches, box enlevé : {t.val('nordKg')} / {t.val('sudKg')} (attendu 3050 / 5650)")
    t.forme('mode Taille'); t.photo('04_mode_taille_T2.png')
    # M3 : « avec ça, jusqu'à quand »
    t.toucher('mode', 'inverse'); note(t.val('total') == '9000' and t.total() == 9000 and 'demain à 8 h 31' in t.texte('.pp-res'), f"Avec ça, jusqu'à quand : demain 8 h 31 ({re.findall(r'Tient jusqu[^.]*', t.texte('.pp-res'))})")
    t.forme('mode « Avec ça »'); t.photo('05_mode_avec_ca.png')
    # J1 : tranquille jusqu'à demain 15 h, 150 vaches, 3 h nord et 1 h sud
    t = M.tel(); t.direct(); t.toucher('mode', 'jusqua'); t.toucher('jour', '2027-03-11'); t.mettre('heure', '15:00'); t.mettre('nord', 3); t.mettre('sud', 1)
    x = t.texte('#v-module .pp'); note('625 kg' in x, f"J1 : 625 kg à confirmer ({re.findall(r'Il reste environ[^.]*?kg', x)})")
    e = t.p.locator('.pp [data-f="envoyer"]'); bl = t.p.locator('.pp [data-bloque]')
    note(e.count() == 1 and e.is_disabled() and bl.count() == 1 and 'onfirme' in bl.inner_text(), f"J1 sans confirmer : envoi bloqué et dit ({lisse(bl.inner_text()) if bl.count() else ''})")
    if e.count(): e.click(force=True); t.p.wait_for_timeout(500)
    note(not t.commandes() and not any(d.get('action') == 'melangeuse.commander' for d in t.appels), 'J1 sans confirmer : forcer le bouton n\'envoie rien')
    t.photo('06a_J1_pas_confirme.png'); t.toucher('juste')
    note(t.total() == 8710 and t.kilos() == J1 and t.cumuls() == cumul(J1), f'J1 : {t.kilos()} total {t.total()}')
    x = t.texte('.pp #pp-res'); note('demain à 15 h 00' in x, f"J1 : tient jusqu'à demain 15 h ({re.findall(r'Tient jusqu[^.]*', x)})")
    note(t.val('nordKg') == '2800' and t.val('sudKg') == '5910', f"J1 : nord / sud {t.val('nordKg')} / {t.val('sudKg')} (attendu 2800 / 5910)")
    note('Minéral : pas plus de 178 kg' in x, f"J1 : minéral au plus 178 kg ({re.findall(r'Minéral : [^.]*', x)})"); note(t.p.locator('.pp [data-f="envoyer"]').is_enabled(), 'J1 confirmé : envoi ouvert')
    t.forme('mode Tranquille'); t.photo('06_mode_jusqua_J1.png')
    # J4 : trop pour une seule mélangeuse
    t = M.tel(M.serveur(VACHES='200')); t.direct(); t.toucher('mode', 'jusqua'); t.toucher('jour', '2027-03-11'); t.mettre('heure', '15:00'); t.mettre('nord', 3); t.mettre('sud', 1); t.toucher('juste')
    x = t.texte('.pp #pp-res'); note('2 mélangeuses de 5 805 kg' in x and '10 000 kg' in x and '11 h 15' in x, f'J4 : les 2 propositions ({x[:170]!r})')
    note(t.p.locator('.pp [data-f="envoyer"]').count() == 0 or t.p.locator('.pp [data-f="envoyer"]').is_disabled(), 'J4 : rien ne part avant d\'avoir choisi')
    t.forme('J4, les 2 propositions'); t.photo('07_J4_trop_pour_une.png')
    t.toucher('choix', 'plusieurs'); note(t.total() == 5805, f'J4 « 2 mélangeuses » : {t.total()} kg')
    t.toucher('choix', 'plafond'); note(t.total() == 10000 and t.kilos() == [500, 400, 200, 4000, 400, 3200, 1300] and '11 h 15' in t.texte('.pp-res'), f'J4 « 1 seule » : {t.total()} kg jusqu\'à 11 h 15, {t.kilos()}')
    note('Minéral : pas plus de 204 kg' in t.texte('#v-module .pp'), f"minéral 200 kg : pas plus de 204 kg ({re.findall(r'Minéral : [^.]*', t.texte('#v-module .pp'))})")
    M.erreurs()


def effectif_et_couloirs(M):
    s = M.serveur(); t = M.tel(s); t.direct(); t.toucher('mode', 'jusqua'); t.toucher('jour', '2027-03-11'); t.mettre('heure', '15:00'); t.mettre('nord', 3); t.mettre('sud', 1); t.toucher('juste')
    note('150 vaches' in t.texte('.pp [data-lot="VL_BREHAND"]') and 'Horizon' in t.texte('.pp [data-lot="VL_BREHAND"]'), f"effectif montré : {t.texte('.pp [data-lot=\"VL_BREHAND\"]')!r}")
    avant = t.kilos(); t.effectif('VL_BREHAND', 160)
    x = t.texte('#v-module .pp'); note(re.search(r'environ 66[57] kg', x) is not None, f"160 vaches : le reste suit (665 kg) ({re.findall(r'Il reste environ[^.]*?kg', x)})")
    if t.p.locator('.pp [data-f="juste"][aria-pressed="false"]').count(): t.toucher('juste')
    apres = t.kilos(); note(t.total() == 9290 and len(apres) == 7 and all(b > a for a, b in zip(avant, apres)) and t.cumuls()[-1] == 9290, f'160 vaches : tous les kilos suivent, total {t.total()} (attendu 9290) {apres}')
    l = [r for r in s.feuille('Effectifs_jour') if r['code_lot'] == 'VL_BREHAND']; der = l[-1]
    note(len(l) == 2 and der['source'] == 'main' and float(der['effectif']) == 160 and der['auteur'] == 'Kevin' and l[0]['source'] == 'horizon', f"base : une ligne « main » de plus, l'ancienne gardée {[(r['effectif'], r['source'], r['auteur']) for r in l]}")
    # couloirs
    T = t.total(); t.mettre('nordKg', 3000); note(nb(t.val('sudKg')) == T - 3000, f"nord corrigé à 3 000 : le sud suit ({t.val('sudKg')} = {T - 3000})")
    t.mettre('sudKg', 6000); note(nb(t.val('nordKg')) == T - 6000, f"sud corrigé à 6 000 : le nord suit ({t.val('nordKg')})")
    t.mettre('nordKg', 3000); t.envoyer(); c = t.commandes()
    note(len(c) == 1 and float(c[0].get('nord_kg') or 0) == 3000 and float(c[0].get('sud_kg') or 0) == T - 3000 and float(c[0].get('total_kg') or c[0].get('total') or 0) == T,
         f"commande gardée dans la base : nord {c and c[0].get('nord_kg')}, sud {c and c[0].get('sud_kg')}, total {c and (c[0].get('total_kg') or c[0].get('total'))} {'' if c else t.texte('.pp #pp-envoi')}")
    note(t.etat() == 'parti', f'état dit : {t.etat()}')
    a = s.feuille('Auge_evenements'); note(sorted(r['couloir'] for r in a if r['type'] == 'reste') == ['nord', 'sud'], f"reste confirmé : une ligne par couloir {[(r['couloir'], r.get('valeur'), r.get('unite'), r.get('kg_confirme')) for r in a]}")
    t.ouvrir(); t.direct(); note('160 vaches' in t.texte('.pp [data-lot="VL_BREHAND"]'), 'appli rouverte : toujours 160 vaches')
    M.erreurs()
    # part du box 3 venue du serveur (prépa du jour)
    t = M.tel(M.serveur(PREPA='1', VACHES='180')); t.direct(); t.mettre('total', 9000)
    note(t.val('prepa') == '300' and 'Dont 300 kg' in t.texte('.pp-res'), f"box 3 en mode VL (6 vaches, 2 jours, 25 kg inventés) : part préremplie {t.val('prepa')} kg")


def phrases(M):
    t = M.tel()
    t.ouvrir(); t.demander('j\'ai chargé 300 de foin'); t.p.wait_for_timeout(700); x = t.texte('#entreePreparer')
    note('Un poids de la mélangeuse se prend en photo' in x and 'Je charge' in x and t.p.locator('.pp-res').count() == 0 and not any(d.get('action') == 'melangeuse.commander' for d in t.appels), f'poids chargé dicté : refus poli et « Je charge » ({x[-90:]!r})')
    note(not any(d.get('action') == 'preparer.comprendre' for d in t.appels), 'un poids dicté ne part pas au serveur'); t.photo('08_poids_refuse.png', '#entreePreparer')
    for n, phrase in enumerate(('fais une mélangeuse de 9', 'fais 9 ou 10 tonnes', 'une bonne grosse mélangeuse')):
        t.ouvrir(); t.demander(phrase); t.ecran(); v = t.val('total')
        coul = t.p.evaluate("(() => { const s = getComputedStyle(document.querySelector('.pp [data-k=\"total\"]')); return [s.borderTopColor, s.backgroundColor]; })()")
        normal = t.p.evaluate("(() => { const s = getComputedStyle(document.querySelector('.pp [data-k=\"plafond\"]')); return [s.borderTopColor, s.backgroundColor]; })()")
        note(v == '' and coul != normal and t.total() is None, f'« {phrase} » : champ vide {v!r}, coloré {coul} (normal {normal}), aucun kilo deviné ({t.total()})')
        note(t.p.locator('.pp [data-f="envoyer"]').count() == 0 or t.p.locator('.pp [data-f="envoyer"]').is_disabled(), f'« {phrase} » : rien à envoyer')
        if not n: t.photo('09_phrase_pas_claire.png')
    t.ouvrir(); t.demander('il reste 2 h, tranquille jusqu\'à demain 8 heures'); t.ecran()
    note(t.val('nord') == '2' and t.val('sud') == '2' and t.val('heure') == '08:00' and t.p.locator('.pp [data-f="mode"][data-v="jusqua"]').get_attribute('aria-pressed') == 'true', f"« il reste 2 h… demain 8 h » : écran rempli (nord {t.val('nord')}, sud {t.val('sud')}, {t.val('heure')})")
    M.erreurs()


def message_attendu(total, lignes, mineral, nord, sud, lien):
    n = '\n'.join(f'{i + 1}. {a} : {mille(k)} kg' for i, (a, k) in enumerate(zip(NOMS, lignes)))
    return (f'Mélangeuse des vaches : {mille(total)} kg\nKilos nets, dans cet ordre :\n{n}\nMinéral : pas plus de {mineral} kg.\nDistribution : nord {mille(nord)} kg, sud {mille(sud)} kg.\n'
            f'Charge dans l\'appli, avec la photo de la balance. {lien}\nTu te trompes ? Arrête, et envoie ce que tu as chargé.\nÀ la fin, renvoie : kilos chargés, heure, kilos au nord.')


def partager(M):
    s = M.serveur(); t = M.tel(s); t.direct()   # ouvert avec le lien personnel ?cle=
    t.toucher('mode', 'jusqua'); t.toucher('jour', '2027-03-11'); t.mettre('heure', '15:00'); t.mettre('nord', 3); t.mettre('sud', 1); t.toucher('juste')
    note(t.p.locator('#pp-partage button').count() == 0, 'avant l\'envoi : pas de bouton « Partager »')
    t.envoyer(); b = t.p.locator('#pp-partage button', has_text='Partager')
    if not note(b.count() == 1, 'après l\'envoi : un bouton « Partager »'): return
    note(not t.p.evaluate('window.__partage.length'), 'rien ne part sans toucher'); note(b.bounding_box()['height'] >= 52, f"bouton Partager : {b.bounding_box()['height']:.0f} px (≥ 52)")
    b.click(); t.p.wait_for_timeout(400); d = t.p.evaluate('window.__partage')
    if not note(len(d) == 1, f'un partage ({len(d)})'): return
    txt = d[0].get('text', ''); plat = re.sub(r'[\u00a0\u202f]', ' ', txt); (CAPT / '10_message.txt').write_text(txt, encoding='utf8')
    att = message_attendu(8710, J1, 178, 2800, 5910, t.url + 'index.html#m/melangeuse')
    note(plat == att, 'message = kilos nets, ordre, minéral au plus, nord / sud (texte exact du contrat)' + ('' if plat == att else f' : {plat!r}'))
    autres = [c for c in cumul(J1)[1:] if c not in J1 and c != 8710]
    vus = [c for c in autres if re.search(r'(?<![\d ])' + mille(c) + ' kg', plat)]
    note(not vus and 'umul' not in plat, f'ni cumul {vus}')
    note('cle=' not in json.dumps(d) and KEVIN not in json.dumps(d) and '?' not in plat.split('http')[1].split()[0], 'ni « cle= » ni clé, le lien n\'a aucun paramètre')
    v = t.p.locator('#pp-partage').get_by_text('Voir le message')
    if note(v.count() >= 1, '« Voir le message »'): v.first.click(); t.p.wait_for_timeout(300)
    t.forme('partager', '#pp-partage'); t.photo('10_message.png', '#pp-partage')
    t.mettre('nordKg', 3000); note(t.p.locator('.pp [data-f="envoyer"]').count() == 1, 'nord changé après l\'envoi : « Envoyer » revient')
    # sans navigator.share : WhatsApp
    t.p.evaluate("() => { Object.defineProperty(navigator, 'share', {configurable: true, value: undefined}); window.__w = []; window.open = u => { window.__w.push(String(u)); return {}; }; }")
    t.p.click('#pp-partage button:has-text("Partager")'); t.p.wait_for_timeout(400); w = t.p.evaluate('window.__w')
    note(len(w) == 1 and w[0].startswith('https://wa.me/?text=') and 'cle%3D' not in w[0] and KEVIN not in w[0], f'sans partage du téléphone : wa.me ({w[:1] and w[0][:50]})')
    M.erreurs()


def coupure(M):
    def pret(t): t.direct(); t.mettre('total', 9000)
    s = M.serveur(); t = M.tel(s); pret(t); t.coupe = True; t.envoyer()
    note(t.etat() == 'garde' and 'pas encore partie' in t.texte('#pp-envoi') and not t.commandes(), f"sans réseau : gardée et dit ({t.etat()} : {t.texte('#pp-envoi')[:80]!r})")
    t.photo('11_sans_reseau.png'); t.p.close(); t.coupe = False; t.page(); t.ouvrir(); t.viderFile(); t.direct(); t.viderFile()
    c = t.commandes(); n = len([d for d in t.appels if d.get('action') == 'melangeuse.commander'])
    note(len(c) == 1 and n == 1 and t.etat() == 'parti', f'page fermée puis rouverte : {len(c)} commande dans la base, {n} envoi, état {t.etat()}')
    # fermée alors que le réseau est toujours coupé, puis rouverte sans réseau, puis réseau
    s = M.serveur(); t = M.tel(s); pret(t); t.coupe = True; t.envoyer(); t.p.close(); t.page(); t.ouvrir(); t.ouvrir('m/preparer'); t.ecran()
    note(t.etat() == 'garde', f"rouverte sans réseau : l'écran dit encore « gardée » ({t.etat()})")
    t.mettre('total', 8000); note(t.total() == 8000, f"sans réseau : un autre total (8 000) se calcule sur la dernière lecture ({t.total()})")
    t.mettre('total', 9000)
    t.coupe = False; t.viderFile(); t.viderFile(); note(len(t.commandes()) == 1 and t.etat() == 'parti', f'réseau revenu : {len(t.commandes())} commande ({t.etat()})')
    # page fermée PENDANT l'envoi
    s = M.serveur(); t = M.tel(s); pret(t); t.retenir = True; t.p.click('.pp [data-f="envoyer"]'); t.p.wait_for_timeout(600); note(t.etat() == 'envoi', f"envoi en cours : {t.etat()}")
    t.p.close(); t.retenir = False; t.page(); t.ouvrir(); t.ouvrir('m/preparer'); t.ecran(); t.p.wait_for_timeout(1500); t.viderFile()
    note(len(t.commandes()) == 1 and t.etat() == 'parti', f"fermée pendant l'envoi, rouverte : {len(t.commandes())} commande ({t.etat()})")
    # double toucher
    s = M.serveur(); t = M.tel(s); pret(t); t.p.evaluate("() => { const b = document.querySelector('.pp [data-f=\"envoyer\"]'); b.click(); b.click(); }"); t.p.wait_for_timeout(1500)
    note(len(t.commandes()) == 1, f'double toucher : {len(t.commandes())} commande')
    M.erreurs()


def feuille(M):
    t = M.tel(M.serveur(SOURCE='feuille')); t.ouvrir(); t.demander('mélangeuse de 9 tonnes'); t.ecran(); x = t.texte('#v-module .pp')
    z = t.p.locator('.pp [data-source="feuille"]')
    note(z.count() == 1 and 'feuille' in z.inner_text(), f"ration « feuille » : dite, une fois ({z.count()} : {re.findall(r'[^.]*ancienne feuille[^.]*', x)[:2]})")
    if z.count():
        c = z.first.evaluate('e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor, e.className]'); note('orange' in c[2], f'en orange {c}')
    note(t.total() == 9000 and sorted(t.kilos()) == sorted(T2), f'feuille : les mêmes kilos ({t.total()})')
    note([l[0] for l in t.lignes()] == NOMS, f"feuille : ordre de chargement du 31/12 (foin, orge, minéral, herbe, soja, maïs) : {[l[0].split()[0] for l in t.lignes()]}"); t.photo('12_ration_feuille.png')
    M.erreurs()


def sans_fichiers(M):
    abs_ = [f'{m}.{e}' for m in ('preparer_lots', 'historique', 'bilan') for e in ('js', 'css')]
    s = M.serveur(); t = M.tel(s, absents=abs_); t.ouvrir(); note(t.carte().count() == 1, 'sans lots, historique, bilan : la carte est là')
    t.demander('mélangeuse de 9 tonnes'); t.ecran(); note(t.total() == 9000 and t.kilos() == T2, 'sans les 3 fichiers : le calcul marche')
    note(t.p.locator('.pp [data-f="onglet"]').count() == 0, 'pas d\'onglets Prémix / Plémy sans preparer_lots')
    t.envoyer(); note(len(t.commandes()) == 1 and t.p.locator('#pp-partage button').count() >= 1, 'sans les 3 fichiers : envoi et « Partager »')
    t.ouvrir(); t.demander('combien on a distribué la semaine dernière'); t.p.wait_for_timeout(800); x = t.texte('#entreePreparer'); note('historique' in x.lower(), f'demande d\'historique sans l\'écran : dit ({x[-60:]!r})')
    M.erreurs(sauf=r'404.*(preparer_lots|historique|bilan)')


def main():
    srv = serveur(); url = f'http://127.0.0.1:{srv.server_address[1]}/'; choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (accueil, modes, effectif_et_couloirs, phrases, partager, coupure, feuille, sans_fichiers):
            if choix and f.__name__ not in choix: continue
            print('---', f.__name__, flush=True); M = Monde(nav, url)
            try: f(M)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
                for i, t in enumerate(M.ts):
                    try: t.p.screenshot(path=str(CAPT / f'echec_{f.__name__}_{i}.png'), full_page=True); print('      ', i, t.p.url, t.err[:3])
                    except Exception: pass
            M.fermer()
        nav.close()
    srv.shutdown(); print(f'preparer_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
