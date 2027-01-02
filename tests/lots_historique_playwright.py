"""V2-T6 – prémix, Plémy, box 3, historique, rattrapage : ATTENTES écrites avant de lire le code (contrat V2, points 1 à 29).
P (prémix, ration INVENTÉE des cas L1-L5) : L1 = 3 060,5 kg (315 / 140 / 9,5 / 6 / 1 010 / 1 580), Maguelo « 10 paille comprise » ET
  « 7,6 hors paille » écrits ; L2 = 3 295,5 ; L3 (paille pesée 600) = 2 440,5, l'herbe baisse, dit ; 3 jours refusés avec la raison.
  Commande L1 -> « Je charge » : « Distribue d'abord au hangar » (1 915), paille 120, box 2 420, Maguelo 845 ; fin -> Consommations_jour
  par lot (hangar, box 2, Maguelo), rien sous PREPA.
B (point 19, double ration interdite) : box 3 passe en `vl` le 02/01/2027. Le 01/01 il est dans le prémix ; le 02/01 il n'y est plus
  (écran, kilos, tournée) ; le box 2 y reste les deux jours. Un prémix fait le 01/01 ne doit pas nourrir le box 3 le 02/01 sans le dire ;
  une commande du 01/01 pas encore faite ne doit pas porter le box 3 à « Je charge » le 02/01. Repassé en `maguelo` : présent.
Y (Plémy) : foin limité à 900 -> 900 / 170 / 1 785, total 2 855 (le maïs compense) ; « 1 000 kg de foin » -> 2,3 jours ; 3 jours permis.
H : depuis l'accueil « qu'est-ce que j'ai distribué lundi à Plémy ? » -> lundi, kilos, génisses, aliments ; une vieille ligne sans
  colonnes neuves s'affiche sans erreur.
R : 4 questions au plus, rien de coché ; « comme prévu » = estimé ; kilos donnés = confirmé ; « rien » ne revient plus ; un chauffeur
  n'y accède ni par une tuile ni par l'adresse, et le serveur le refuse.
Partout : 390 px sans défilement de côté, boutons >= 44 px, 0 erreur dans la console.
"""
"""
Vraie appli (390 × 844), VRAIS .gs sur faux Google, horloge réglée. Lecture de la balance imitée (pas de Claude). Aucun vrai chiffre.
Usage : CHROME=/opt/pw-browsers/chromium python3 tests/lots_historique_playwright.py [captures] ; PARTIES=P,C,B,Y,H,R pour n'en jouer que certaines.
Contre une autre copie de l'appli (erreur mise exprès) : copier le dépôt et lancer le test de la copie."""
import datetime, json, os, pathlib, re, subprocess, sys, tempfile, traceback, urllib.parse, urllib.request
ICI = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(ICI))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright

RACINE = ICI.parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/lots_historique'); CAPT.mkdir(parents=True, exist_ok=True)
API = 'https://api-test.invalid/exec'
KEVIN, LEA, MARC, XAVIER = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01', 'MARCTESTANCIENLIEN01', 'XAVIERTESTANCIENLIEN'
ok, ko = [], []

SERVEUR_JS = r"""'use strict';
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), vm = require('vm');
const R = process.env.RACINE, F = require(R + '/tests/faux_google');
const g = F.creer({colonnes: 26}), G = g.G;
g.vider = () => Object.keys(g.cache).forEach(k => delete g.cache[k]);
let decalage = new Date(process.env.DEPART).getTime() - Date.now();
const V = vm.runInContext('Date', G), D = function (...a) { return a.length ? new V(...a) : new V(Date.now() + decalage); };
D.prototype = V.prototype; D.now = () => Date.now() + decalage; D.parse = V.parse; D.UTC = V.UTC; G.Date = D;
const gs = fs.readdirSync(R + '/apps-script').filter(f => f.endsWith('.gs'));
['Api.gs', ...gs.filter(f => f !== 'Api.gs').sort()].forEach(f => g.charger(['apps-script/' + f]));
const gens = [['Kevin', 'kevin', 'KEVINTESTANCIENLIEN1'], ['Xavier', 'salarie', 'XAVIERTESTANCIENLIEN'], ['Léa', 'chauffeur', 'LEATESTANCIENLIEN01'], ['Marc', 'responsable', 'MARCTESTANCIENLIEN01']];
g.props.API_CLES = JSON.stringify(Object.fromEntries(gens.map(([prenom, role, cle]) => [cle, {prenom, role, actif: true}])));
g.personnes(gens.map(([prenom, role]) => ({prenom, role})));
const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
regler('acces.semaine_test', 'non'); regler('equipe.responsables', 'Marc'); regler('melangeuse.temps_melange_min', '0'); regler('lots.paille_ms_pct', '80');
/* l'ancienne feuille (inventée) */
const ALIM = [['A901', 'Foin inventé', 80, 2, 'fourrage'], ['A904', 'Herbe inventée', 25, 5, 'fourrage'], ['A906', 'Maïs inventé', 40, 8, 'fourrage']];
const ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };
const o = require(R + '/tests/alim_feuille_fictive')();
o.Ration_100 = [['Ration de base'], ['Aliment']].concat(ALIM.map(a => ligne({0: a[1], 1: a[2] / 100, 6: a[3], 7: a[3] * 100 / a[2], 10: a[0]})), [['TOTAL']]);
o['Réglage vache'][0][1] = 150; o.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 0]];
const ss = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
/* une VIEILLE ligne « fin » : l'onglet n'a que les anciennes colonnes (avant la refonte) */
if (process.env.VIEILLE) {
  const ent = g.executer('MEL_ENT_CHARG').slice(0, 43), sh = g.executer('ongletApi_')('Chargements', ent);
  const v = {date: "'2027-03-01", heure: "'07:10", type: 'fin', id_chargement: 'VIEUX001#fin', tournee: 'VL', chauffeur: 'Léa', pese_net_kg: 6543};
  sh.appendRow(ent.map(e => v[e] === undefined ? '' : v[e]));
}
let k = 0;
const appel = (cle, action, d) => g.appel(cle, action, {...d, _ecriture: true, _id: 'S' + (++k) + action.replace(/\W/g, '') + k});
const bien = (action, d) => { const x = appel('KEVINTESTANCIENLIEN1', action, d); if (x.ok === false) throw new Error(action + ' : ' + x.erreur); return x; };
const eff = g.executer('ongletApi_')('Effectifs_jour', ['date', 'code_lot', 'effectif', 'source', 'saisi_le', 'auteur', 'id']);
const passage = (date, lots) => Object.entries(lots).forEach(([c, n]) => eff.appendRow(["'" + date, c, n, 'horizon', new D(), 'passage du matin', 'PM-' + date + c]));
/* les recettes inventées : prémix = cas L1 du moteur, Plémy = cas L7 / L8 ; ration des vaches */
function recettes(du) {
  const cas = require(R + '/tests/donnees/moteur_v2_attendus.json').cas, E = n => cas.find(c => c.nom.startsWith(n)).entree, l1 = E('L1'), l7 = E('L7');
  ALIM.forEach(a => bien('aliments.ecrire', {code: a[0], nom: a[1], nomCourt: a[1].split(' ')[0], categorie: a[4], msDefaut: a[2], du}));
  [...l1.recette, ...l1.mineraux, ...l7.recette, {code: 'A011', nom: 'Paille de litière inventée', ms: 80}].forEach(x => bien('aliments.ecrire', {code: x.code, nom: x.nom, nomCourt: x.nom.split(' ')[0], categorie: x.gTete ? 'mineral' : 'fourrage', msDefaut: x.ms, du}));
  bien('rationref.enregistrer', {id: 'ration-vl-01', lot: 'VL_BREHAND', du, motif: 'essai', confirme: 'oui', lignes: ALIM.map((a, i) => ({ordre: i + 1, code: a[0], aliment: a[1], type_valeur: 'kg_ms_vache', valeur: a[3], ou: 'melangeuse'}))});
  bien('rationref.enregistrer', {id: 'ration-prepa1', lot: 'PREPA', du, motif: 'essai', confirme: 'oui', lignes: [{role: 'ration_vl', valeur: 25}, {role: 'paille', code: 'A011', valeur: 3}, {role: 'zeo', code: 'A915', valeur: 1.5}]});
  const sh = g.feuilles.Ration_reference, poser = (lot, x, type, v) => sh.appendRow([1, new D(), du, lot, x.ordre, x.code, x.nom, type, v, '', x.compensePar || '', 'melangeuse', '', 'test', 'Kevin']);
  l1.recette.forEach(x => poser('GEN_HANGAR', x, 'pct_ms', x.pctMS)); l1.mineraux.forEach(x => poser('GEN_HANGAR', x, 'kg_brut_vache', x.gTete / 1000));
  l7.recette.forEach(x => poser('GEN_PLEMY', x, 'pct_ms', x.pctMS));
}
const cible = (code, kgMS, paille, du) => bien('lots.regler', {id: 'CIB' + code + du, codeLot: code, kgMS, pailleKg: paille, pailleComprise: true, du});
const mode = (box, m, du) => bien('prepa.mode', {id: 'MODE' + box + du, box, mode: m, du, motif: 'test'});
const E = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8'};
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); let corps = ''; q.on('data', c => { corps += c; });
  q.on('end', () => {
    let out = {};
    try {
      if (u.pathname === '/feuille') { const d = (g.feuilles[u.searchParams.get('nom')] || {d: [[]]}).d; out = {lignes: d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => [e, l[i] === undefined ? '' : (typeof l[i] === 'string' ? l[i].replace(/^'/, '') : l[i])])))}; }
      else if (u.pathname === '/heure') { decalage = new V(u.searchParams.get('iso')).getTime() - Date.now(); g.vider(); }
      else if (u.pathname === '/semer') { out = {r: eval(corps) || null}; g.vider(); }
      else if (u.pathname === '/appel') { const d = JSON.parse(corps); out = appel(d.cle, d.action, d.d); }
      else { const x = G.doPost({postData: {contents: corps}}).s; r.writeHead(200, E); return r.end(x); }
    } catch (e) { out = {ok: false, erreur: String(e && e.stack || e)}; }
    r.writeHead(200, E); r.end(JSON.stringify(out));
  });
}).listen(0, '127.0.0.1', function () { console.log(JSON.stringify({port: this.address().port})); });
"""
LECTEUR = '''window.__lit = []; window.__delai = 60;
window.lireAfficheur7 = () => { const n = window.__lit.length ? window.__lit.shift() : null; return new Promise(r => setTimeout(() => r(n === null ? {nombre: null, confiance: 0, texte: ''} : {nombre: n, confiance: 95, texte: String(n)}), window.__delai)); };
window.lireAfficheur7.reduire = x => x;'''


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True); return c
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t or '').strip()
def nb(t): return float(re.sub(r'[^\d,.-]', '', str(t)).replace(',', '.') or 0)


class Serveur:
    def __init__(s, iso, **env):
        d = pathlib.Path(tempfile.mkdtemp()); (d / 's.js').write_text(SERVEUR_JS, encoding='utf8')
        s.iso = iso
        s.p = subprocess.Popen(['node', str(d / 's.js')], env=dict(os.environ, RACINE=str(RACINE), DEPART=iso, **env), stdout=subprocess.PIPE, text=True)
        l = s.p.stdout.readline()
        if not l: raise RuntimeError('le faux serveur ne démarre pas')
        s.url = f"http://127.0.0.1:{json.loads(l)['port']}"
    def brut(s, chemin, corps=None): return urllib.request.urlopen(urllib.request.Request(s.url + chemin, data=corps.encode() if corps else None), timeout=30).read().decode()
    def feuille(s, nom): return json.loads(s.brut('/feuille?nom=' + urllib.parse.quote(nom)))['lignes']
    def heure(s, iso): s.iso = iso; s.brut('/heure?iso=' + urllib.parse.quote(iso))
    def semer(s, js):
        r = json.loads(s.brut('/semer', js))
        if r.get('ok') is False: raise RuntimeError(r['erreur'][:600])
        return r.get('r')
    def appel(s, cle, action, d=None): return json.loads(s.brut('/appel', json.dumps({'cle': cle, 'action': action, 'd': d or {}})))


class Tel:
    def __init__(s, nav, url, srv, cle=KEVIN, iso=None):
        s.s, s.url, s.cle = srv, url, cle
        s.appels, s.err, s.coupe, s.dernier = [], [], False, None
        s.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR', has_touch=True)
        c.set_default_timeout(7000)
        c.clock.install(time=datetime.datetime.fromisoformat((iso or srv.iso) + '+01:00'))
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'), count=1)
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route('**/lecture7.js*', lambda r: r.fulfill(content_type='application/javascript', body=LECTEUR))

        def api(route):
            if s.coupe: return route.abort()
            corps = route.request.post_data or '{}'; d = json.loads(corps); s.appels.append(d)
            if d.get('action') == 'melangeuse.lire': rep = json.dumps({'ok': True, 'nombre': s.dernier, 'complet': True, 'negatif': False, 'version': '0.7.0'})
            elif d.get('action') == 'melangeuse.controler': rep = json.dumps({'ok': True, 'relues': 0, 'desaccords': []})
            else: rep = srv.brut('/exec', corps)
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=rep)
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        c.add_init_script("window.__partage = []; Object.defineProperty(navigator, 'share', {configurable: true, value: async d => { window.__partage.push(d); }});")
        s.p = p = c.new_page(); s.n = 0
        p.on('pageerror', lambda e: s.err.append(str(e)))
        p.on('dialog', lambda d: d.accept())
        p.on('console', lambda m: s.err.append(m.text + ' ' + str((m.location or {}).get('url', ''))) if m.type == 'error' and 'ERR_FAILED' not in m.text and 'ERR_INTERNET' not in m.text else None)

    def ouvrir(s, ancre='accueil'):
        s.n += 1; s.p.goto(f'{s.url}index.html?cle={s.cle}&x={s.n}#{ancre}'); s.p.wait_for_function('window.ARVORIK && window.ARVORIK.socle && ARVORIK.socle.utilisateur().prenom'); s.p.wait_for_timeout(1100)
    def texte(s, sel='body'): return lisse(s.p.inner_text(sel))
    def photo(s, nom): s.p.wait_for_timeout(200); s.p.screenshot(path=str(CAPT / nom), full_page=True, style='#barre { display: none !important } header { position: static !important }')
    def forme(s, m, zone):
        r = s.p.evaluate("""z => { const v = [...document.querySelectorAll(z + ' button, ' + z + ' input:not([type=file]), ' + z + ' select')].filter(b => b.offsetParent);
          return {l: document.documentElement.scrollWidth, n: v.length, petits: v.filter(b => b.getBoundingClientRect().height < 43.5).map(b => (b.textContent || b.getAttribute('data-k') || b.tagName).slice(0, 30) + ' ' + Math.round(b.getBoundingClientRect().height))} }""", zone)
        note(r['n'] > 0 and r['l'] <= 390 and not r['petits'], f"{m} : 390 px ({r['l']}), {r['n']} boutons et champs ≥ 44 px {r['petits'][:5]}")

    # --- « Préparer », onglets prémix et Plémy
    def lots(s, onglet):
        # lot 2 : la carte « Préparer » n'est plus sur l'accueil, elle est en haut de l'écran Préparer
        s.ouvrir('m/preparer'); s.p.click('.pp-entree [data-f="calculer"]'); s.p.wait_for_timeout(1500); s.p.wait_for_selector(f'.pp [data-f="onglet"][data-v="{onglet}"]')
        s.p.click(f'.pp [data-f="onglet"][data-v="{onglet}"]'); s.p.wait_for_selector('.pl .pl-lot'); s.p.wait_for_timeout(900)
    def kilos(s): return [[r[0], nb(r[1])] for r in s.p.evaluate("[...document.querySelectorAll('.pl-res tbody tr, .pl .pp-res tbody tr')].map(t => [t.dataset.code, t.cells[1].innerText])")]
    def total(s):
        z = s.p.locator('.pl .pp-res [data-total]'); return float(z.first.get_attribute('data-total')) if z.count() else None
    def lotcodes(s): return s.p.evaluate("[...document.querySelectorAll('.pl .pl-lot')].map(x => x.dataset.lotCode)")
    def tournee(s): return s.p.evaluate("[...document.querySelectorAll('.pl-tour li')].map(x => [x.dataset.etape, x.dataset.lot, Number(x.dataset.kg)])")
    def jours(s, j): s.p.click(f'.pl [data-f="jours"][data-v="{j}"]'); s.p.wait_for_timeout(200)
    def champ(s, code, k, v): s.p.fill(f'.pl [data-lot-code="{code}"][data-k="{k}"]', str(v)); s.p.wait_for_timeout(150)
    def envoyer(s): s.p.click('.pl [data-f="envoyer"]'); s.p.wait_for_selector('.pl [data-etat]'); s.p.wait_for_timeout(1500)

    # --- « Je charge »
    def charge(s, tournee):
        s.ouvrir('m/melangeuse'); s.p.wait_for_selector('.mg-corps #mg-action, .mg-mode', timeout=10000)
        o = s.p.locator('[data-o=chargement]')
        if o.count(): o.first.click()
        s.p.wait_for_selector(f'[data-t="{tournee}"]'); s.p.click(f'[data-t="{tournee}"]'); s.p.wait_for_timeout(500)
    def charger_tout(s):
        """le chauffeur charge exactement ce qui est demandé, photo à chaque aliment, jusqu'à « Terminé » ; rend les textes vus"""
        p = s.p; vus = []
        p.click('#mg-go'); p.wait_for_selector('.mg-mode .mg-liste')
        for _ in range(60):
            p.wait_for_timeout(250); vus.append(s.texte('.mg-mode') if p.locator('.mg-mode').count() else '')
            vis = lambda sel: p.locator(sel).locator('visible=true')
            if vis('#mg-suiv').count(): break
            if vis('#mg-finoui').count(): vis('#mg-finoui').first.click(); continue   # 0.7.3 : « Terminé » dans la minute : on redemande
            if vis('#mg-fin').count(): vis('#mg-fin').first.click(); continue
            if vis('[data-auge=vide]').count(): vis('[data-auge=vide]').first.click(); continue
            if vis('#mg-melok').count(): vis('#mg-melok').first.click(); continue
            if vis('#mg-av').count(): vis('#mg-av').first.click(); continue
            if vis('#mg-bon').count(): vis('#mg-bon').first.click(); continue
            if vis('.pe-prendre').count():
                i = p.evaluate("Number((document.querySelector('.mg-liste .cur') || {dataset: {}}).dataset.ligne ?? -1)")
                if i < 0: continue
                kg = nb(p.locator(f'.mg-liste [data-ligne="{i}"]').nth(2).inner_text()); s.dernier = kg
                p.evaluate('n => { window.__lit = [n, n]; }', kg)
                n0 = len([d for d in s.appels if d.get('action') == 'melangeuse.pesee'])
                with p.expect_file_chooser() as fc: vis('.pe-prendre').first.click()
                fc.value.set_files({'name': 'balance.png', 'mimeType': 'image/png', 'buffer': png_chiffres()})
                for _ in range(40):
                    p.wait_for_timeout(100)
                    if len([d for d in s.appels if d.get('action') == 'melangeuse.pesee']) > n0 or vis('#mg-bon').count(): break
        return vus


class Monde:
    def __init__(m, nav, url): m.nav, m.url, m.ss, m.ts = nav, url, [], []
    def serveur(m, iso, **env): m.ss.append(Serveur(iso, **env)); return m.ss[-1]
    def tel(m, s, cle=KEVIN, **k): m.ts.append(Tel(m.nav, m.url, s, cle, **k)); return m.ts[-1]
    def fermer(m, partie):
        e = [x for t in m.ts for x in t.err]; note(not e, f'{partie} : 0 erreur dans la console {e[:3]}')
        for t in m.ts: t.ctx.close()
        for s in m.ss: s.p.terminate()
        m.ts, m.ss = [], []


AUJ = '2027-03-10'
PREMIX_L = [['A911', 315], ['A912', 140], ['A915', 9.5], ['A916', 6], ['A913', 1010], ['A914', 1580]]
TOURNEE_L = [['distribuer', 'GEN_HANGAR', 1915], ['paille', '', 120], ['distribuer', 'BOX2', 420], ['distribuer', 'TAR_MAGUELO', 845]]


def ferme(M):
    """L1 : hangar 50 × 8, box 2 8 × 11, Maguelo 20 × 10 paille comprise (3 kg) ; box 3 vide (0) ; Plémy 60 × 10.
    0.7.3 (contrat § E) : le box 2 suit le box 3 ; pour qu'il soit au prémix, le box 3 est en « maguelo » (et vide : mêmes kilos qu'avant)."""
    s = M.serveur(AUJ + 'T08:00:00')
    s.semer("""recettes('2027-03-01'); mode('box2', 'maguelo', '2027-03-01'); mode('box3', 'maguelo', '2027-03-01');
      passage('2027-03-10', {VL_BREHAND: 150, GEN_HANGAR: 50, BOX2: 8, BOX3: 0, TAR_MAGUELO: 20, GEN_PLEMY: 60});
      cible('GEN_HANGAR', 8, 0, '2027-03-01'); cible('BOX2', 11, 0, '2027-03-01'); cible('BOX3', 12, 0, '2027-03-01'); cible('TAR_MAGUELO', 10, 3, '2027-03-01'); cible('GEN_PLEMY', 10, 0, '2027-03-01');""")
    return s


def premix(M):
    s = ferme(M); t = M.tel(s); t.lots('PREMIX')
    note(t.lotcodes() == ['GEN_HANGAR', 'BOX2', 'BOX3', 'TAR_MAGUELO'], f'P. lots du prémix : hangar, box 2, Maguelo (box 3 vide) {t.lotcodes()}')
    t.jours(2); x = t.texte('.pl')
    note(t.kilos() == PREMIX_L and t.total() == 3060.5, f'P/L1 à l\'écran : {t.kilos()} total {t.total()}')
    note(t.tournee() == TOURNEE_L, f'P/L1 tournée : {t.tournee()}')
    note('10 kg paille comprise · 7,6 hors paille' in x, 'P/L1 : « 10 kg paille comprise · 7,6 hors paille » sur Maguelo')
    t.forme('P. écran prémix', '.pp'); t.photo('P1_premix_L1.png')
    t.jours(3); x = t.texte('.pl')
    note(t.total() is None and re.search(r'2,5 jours', x) and t.p.locator('.pl [data-f="envoyer"]').count() == 0, f'P/L5 : 3 jours refusés avec la raison, rien à envoyer ({re.findall(r"[^.]*2,5 jours[^.]*", x)[:1]})')
    t.photo('P2_3jours.png'); t.jours(2)
    # L2 : hors paille pour Maguelo
    t.p.click('.pl [data-f="facon"][data-v="TAR_MAGUELO"]'); t.p.wait_for_timeout(200)
    note(t.total() == 3060.5, f'P. « dire hors paille » : même ration ({t.total()})')
    t.champ('TAR_MAGUELO', 'kgMS', '10')
    note(t.total() == 3295.5 and [k for _, k in t.kilos()] == [340, 150, 9.5, 6, 1090, 1700], f'P/L2 : 10 kg hors paille : {t.kilos()} total {t.total()}')
    note('12,4 kg paille comprise · 10 hors paille' in t.texte('.pl'), 'P/L2 : « 12,4 kg paille comprise · 10 hors paille »')
    # L3 : trop de paille
    t.lots('PREMIX'); t.jours(2); t.p.click('.pl [data-f="mode"][data-v="trop"]'); t.p.wait_for_timeout(200)
    t.p.select_option('.pl [data-item="0"]', 'A911'); t.p.fill('.pl [data-itemkg="0"]', '600'); t.p.wait_for_timeout(300)
    note(t.total() == 2440.5 and [k for _, k in t.kilos()] == [600, 140, 9.5, 6, 105, 1580], f'P/L3 : paille 600 : {t.kilos()} total {t.total()}')
    note(bool(re.search(r'herbe[^.]*baisse', t.texte('.pl'), re.I)), 'P/L3 : « l\'herbe baisse » est dit')
    t.photo('P3_L3.png')


def commande(M):
    s = ferme(M); k = M.tel(s); k.lots('PREMIX'); k.jours(2)
    k.envoyer(); L = s.feuille('Commandes_lots')
    note(len(L) == 1 and L[0]['total_kg'] == 3060.5 and L[0]['lot'] == 'PREMIX', f"C. commande écrite une fois, 3 060,5 kg ({[(x['lot'], x['total_kg']) for x in L]})")
    c = M.tel(s, LEA); c.charge('PREMIX'); x = c.texte('#vue') if c.p.locator('#vue').count() else c.texte()
    c.photo('C1_je_charge_avant.png'); c.forme('C. « Je charge » prémix, avant', '.mg-corps')
    vus = c.charger_tout(); tout = ' | '.join([x] + vus)
    note(bool(re.search(r"Distribue d.abord au hangar \(1 915 kg\)", tout)), 'C. « Je charge » dit « Distribue d\'abord au hangar (1 915 kg) »')
    c.photo('C2_je_charge_fin.png')
    P = [d for d in c.appels if d.get('action') == 'melangeuse.pesee']
    lots = [(d.get('code'), d.get('lot') or '', d.get('net')) for d in P]
    note(sorted((a, k_) for a, l, k_ in lots if not l) == sorted((a, k_) for a, k_ in PREMIX_L), f'C. le chauffeur charge les kilos de la commande, photo à chacun {lots}')
    note([d.get('code') for d in P if not d.get('lot')] == [a for a, _ in PREMIX_L], f"C. ordre : paille/foin, soja, minéraux, herbe, maïs en dernier {[d.get('code') for d in P]}")
    note(sum(k_ for a, l, k_ in lots if a == 'A011') == 120 and all(l for a, l, _ in lots if a == 'A011'), f'C. paille : 120 kg, marquée pour son lot {[(l, k_) for a, l, k_ in lots if a == "A011"]}')
    note(all(d.get('lecture') or d.get('marque') for d in P) and all(d.get('photo') for d in P), f'C. une photo à chaque pesée ({sum(1 for d in P if d.get("photo"))}/{len(P)})')
    F = [d for d in c.appels if d.get('action') == 'melangeuse.fin']
    co = s.feuille('Consommations_jour'); kg = {}
    for l in co: kg[l['code_lot']] = round(kg.get(l['code_lot'], 0) + float(l['kg_brut_charge']), 1)
    note(len(F) == 1 and set(kg) == {'GEN_HANGAR', 'BOX2', 'TAR_MAGUELO'}, f'C. Consommations_jour : un lot par lot (BOX2, rien sous PREPA) : {kg}')
    for lot, att in (('GEN_HANGAR', 1915), ('BOX2', 420), ('TAR_MAGUELO', 845)):
        note(abs(kg.get(lot, 0) - att) <= 10, f'C. {lot} : {att} kg (paille comprise) à 10 kg près : {kg.get(lot)}')


def plemy(M):
    s = ferme(M); t = M.tel(s); t.lots('GEN_PLEMY')
    t.jours(2.5); t.p.fill('.pl [data-k="marge"]', '3'); t.p.wait_for_timeout(200)
    note(t.total() == 2585 and [k for _, k in t.kilos()] == [1090, 170, 1325], f'Y/L7 : {t.kilos()} total {t.total()}')
    t.p.click('.pl [data-f="mode"][data-v="reste"]'); t.p.wait_for_timeout(200); t.p.select_option('.pl [data-item="0"]', 'A921'); t.p.fill('.pl [data-itemkg="0"]', '900'); t.p.wait_for_timeout(300)
    note(t.total() == 2855 and [k for _, k in t.kilos()] == [900, 170, 1785], f'Y/L8 : foin limité à 900, le maïs compense : {t.kilos()} total {t.total()}')
    t.photo('Y1_plemy_L8.png'); t.forme('Y. écran Plémy', '.pp')
    t.p.fill('.pl [data-itemkg="0"]', '1000'); t.p.wait_for_timeout(300)
    note(bool(re.search(r'1 000 kg de foin inventé, ça fait 2,3 jours', t.texte('.pl'))), f'Y/L9 joursPour : « 1 000 kg de foin, ça fait 2,3 jours » {re.findall(r"[^.]*ça fait[^.]*", t.texte(".pl"))}')
    t.p.click('.pl [data-f="mode"][data-v=""]'); t.jours(3)
    note(t.total() is not None and t.p.locator('.pl [data-f="envoyer"]').count() == 1, f'Y. 3 jours permis à Plémy (total {t.total()})')
    t.envoyer(); L = s.feuille('Commandes_lots')
    note(len(L) == 1 and L[0]['lot'] == 'GEN_PLEMY' and float(L[0]['jours']) == 3, f"Y. commande Plémy 3 j écrite ({[(x['lot'], x['jours'], x['total_kg']) for x in L]})")


# ---------- box 3 : la prépa commence le 02/01 ----------
J1, J2 = '2027-01-01', '2027-01-02'


def ferme_box(M, iso=J1 + 'T08:00:00'):
    """box 2 et 3 en « maguelo » jusqu'au 01/01 ; box 3 en « vl » (prépa) à partir du 02/01. Sans box 3 : exactement L1 = 3 060,5 kg pour 2 jours."""
    s = M.serveur(J1 + 'T08:00:00')
    s.semer("""recettes('2026-12-26'); mode('box2', 'maguelo', '2026-12-26'); mode('box3', 'maguelo', '2026-12-26'); mode('box3', 'vl', '2027-01-02');
      ['2027-01-01', '2027-01-02'].forEach(d => passage(d, {VL_BREHAND: 150, GEN_HANGAR: 50, BOX2: 8, BOX3: 6, TAR_MAGUELO: 20, GEN_PLEMY: 60}));
      cible('GEN_HANGAR', 8, 0, '2026-12-26'); cible('BOX2', 11, 0, '2026-12-26'); cible('BOX3', 12, 0, '2026-12-26'); cible('TAR_MAGUELO', 10, 3, '2026-12-26');
      bien('prepa.box', {box: '3', vaches: 6, jours: 2});""")
    if iso != s.iso: s.heure(iso)
    return s


def avertit_box3(x): return bool(re.search(r'box ?(3|2 et 3)[^.!]*(prépa|demain|02/01|samedi|2 janvier)|(prépa|demain|02/01|samedi|2 janvier)[^.!]*box ?(3|2 et 3)', x, re.I))


def box3(M):
    # la veille
    s = ferme_box(M); t = M.tel(s); t.lots('PREMIX')
    note(t.lotcodes() == ['GEN_HANGAR', 'BOX2', 'BOX3', 'TAR_MAGUELO'], f'B. 01/01 : box 3 (ration de Maguelo) et box 2 dans le prémix {t.lotcodes()}')
    t.jours(1); n1 = t.total(); b3 = [x for x in t.tournee() if x[1] == 'BOX3']
    note(len(b3) == 1 and b3[0][2] > 0, f'B. 01/01, 1 jour : le box 3 est servi ({b3}), total {n1}')
    t.photo('B1_veille_1jour.png')
    t.jours(2); x = t.texte('.pl'); b3 = [y for y in t.tournee() if y[1] == 'BOX3']
    part = re.search(r'Box 3 : [^.]*\. (\d[\d ,]*) kg de mélange', t.texte('.pl-parts'))
    note(not b3 or avertit_box3(x) or b3[0][2] < 300, f'B. 01/01, 2 jours : le box 3 n\'est pas nourri le 02/01 sans le dire (attendu : 1 seul jour pour lui, ou une alerte ; obtenu : box 3 {b3[0][2] if b3 else 0} kg pour 2 jours, alerte : {avertit_box3(x)})')
    t.photo('B2_veille_2jours.png')
    # la commande de la veille, pas encore chargée
    t.envoyer()
    note(len(s.feuille('Commandes_lots')) == 1, 'B. commande du 01/01 (2 jours) écrite, pas encore chargée')
    avec = s.feuille('Commandes_lots')[0]
    s.heure(J2 + 'T08:00:00')
    c = M.tel(s, LEA); c.charge('PREMIX'); x = c.texte('.mg-corps'); c.photo('B3_je_charge_02.png')
    plan = s.appel(LEA, 'melangeuse.plan'); tr = [y for y in plan.get('tournees', []) if y['id'] == 'PREMIX']
    lots = tr[0].get('lots', []) if tr else []
    note('BOX3' not in lots or avertit_box3(x), f'B. 02/01, « Je charge » : la commande de la veille ne porte plus le box 3 sans le dire (lots de la tournée : {lots} ; écran : {"alerte" if avertit_box3(x) else "aucune alerte"})')
    # le jour même de la prépa
    k = M.tel(s); k.lots('PREMIX'); k.jours(2)
    note(k.lotcodes() == ['GEN_HANGAR', 'TAR_MAGUELO'], f'B. 02/01 : box 2 ET box 3 ABSENTS du prémix (contrat § E) {k.lotcodes()}')
    note(k.total() == 2649 and k.tournee() == [['distribuer', 'GEN_HANGAR', 1920], ['paille', '', 120], ['distribuer', 'TAR_MAGUELO', 850]], f'B. 02/01, 2 jours : aucun kilo pour les box 2 et 3 : {k.total()} kg, {k.tournee()}')
    k.photo('B4_jour_prepa.png')
    e = s.appel(KEVIN, 'preparer.etat'); p = e.get('prepa', {})
    note(p.get('vaches') == 14 and (p.get('kg') or 0) > 0, f'B. 02/01 : les box 2 et 3 sont comptés dans la mélangeuse des vaches (prépa : {p.get("vaches")} vaches, {p.get("kg")} kg)')
    k.envoyer(); tr = [y for y in s.appel(LEA, 'melangeuse.plan').get('tournees', []) if y['id'] == 'PREMIX']
    note(tr and not {'BOX2', 'BOX3'} & set(tr[0]['lots']) and not any(l.get('lot') in ('BOX2', 'BOX3') for l in tr[0]['lignes']), f'B. 02/01 : la commande refaite remplace la veille, sans box 2 ni 3 ({tr and tr[0]["lots"]})')
    # un envoi parti d'un écran de la veille (téléphone pas relu, ou sans réseau) : le serveur
    ent, lig, tou = (json.loads(avec[x]) for x in ('entree_json', 'lignes_json', 'tournee_json'))
    r = s.appel(KEVIN, 'lots.commander', {'id': 'LOTVIEUX0001', 'lot': 'PREMIX', 'jours': ent['jours'], 'entree': ent, 'lignes': lig, 'tournee': tou, 'total': avec['total_kg']})
    note(r.get('ok') is False, f'B. 02/01 : le serveur refuse une commande qui sert encore le box 3 (passé en prépa) : ok={r.get("ok")} {str(r.get("erreur", ""))[:90]}')
    # téléphone sans réseau le 02 avec la lecture de la veille
    s2 = ferme_box(M); u = M.tel(s2); u.lots('PREMIX'); u.p.clock.set_system_time(datetime.datetime.fromisoformat(J2 + 'T08:00:00+01:00')); u.coupe = True
    u.p.evaluate("location.hash = 'messages'"); u.p.wait_for_timeout(300); u.p.evaluate("location.hash = 'm/preparer'"); u.p.wait_for_timeout(600); u.p.click('.pp-entree [data-f="calculer"]'); u.p.wait_for_timeout(1500); u.p.wait_for_selector('.pp [data-v="PREMIX"]'); u.p.click('.pp [data-f="onglet"][data-v="PREMIX"]'); u.p.wait_for_selector('.pl .pl-lot'); u.p.wait_for_timeout(900)
    x = u.texte('.pl'); u.photo('B5_sans_reseau_02.png')
    note('BOX3' not in u.lotcodes() or avertit_box3(x), f'B. 02/01 sans réseau (dernière lecture du 01/01) : box 3 retiré ou alerte sur le box 3 ({u.lotcodes()}, « dernière lecture » dit : {"dernière lecture" in x})')
    # de retour en « maguelo » plus tard : il revient
    s.heure('2027-01-06T08:00:00')
    s.semer("""mode('box3', 'maguelo', '2027-01-06'); passage('2027-01-06', {VL_BREHAND: 150, GEN_HANGAR: 50, BOX2: 8, BOX3: 6, TAR_MAGUELO: 20});""")
    e = s.appel(KEVIN, 'lots.etat', {'lot': 'PREMIX'}); codes = [l['code'] for l in e.get('lots', [])]
    note(codes == ['GEN_HANGAR', 'BOX2', 'BOX3', 'TAR_MAGUELO'], f'B. box 3 repassé en « maguelo » le 06 : il revient {codes}')


# ---------- historique et rattrapage ----------
def ferme_histo(M):
    s = M.serveur('2027-03-01T08:00:00', VIEILLE='1')
    s.semer("""recettes('2027-02-01'); passage('2027-03-08', {VL_BREHAND: 150, GEN_PLEMY: 60});""")
    # lundi 08/03 : Plémy, chargé par Léa, 730 kg pour 60 génisses, 2,5 jours
    s.heure('2027-03-08T09:40:00')
    s.semer("""const lg = [['A921', 'Foin inventé', 640, 85], ['A923', 'Maïs inventé', 90, 35]];
      const L = (a, d) => { const x = appel('LEATESTANCIENLIEN01', a, d); if (x.ok === false) throw new Error(x.erreur); };
      lg.forEach((l, i) => L('melangeuse.pesee', {id: 'PLEMY00001', tournee: 'PLEMY', ordre: i + 1, code: l[0], aliment: l[1], cible: l[2], net: l[2], saisi: l[2], lu: l[2], marque: 'lu', ms: l[3], seq: i + 1, heure: '09:40'}));
      L('melangeuse.fin', {id: 'PLEMY00001', tournee: 'PLEMY', date: '2027-03-08', debut: '09:40', finChargement: '09:50', fin: '10:00', debutDistribution: '09:40', repartition: {GEN_PLEMY: 1}, animauxLots: {GEN_PLEMY: 60}, joursLots: {GEN_PLEMY: 2.5}, jours: 2.5, lignes: lg.map(l => ({code: l[0], aliment: l[1], net: l[2], ms: l[3]}))});""")
    # commandes de Kevin jamais chargées : le 07 et le 09
    for j in ('07', '09'):
        s.heure(f'2027-03-{j}T06:00:00')
        s.semer(f"""bien('melangeuse.commander', {{id: 'CMDVL000{j}', date: '2027-03-{j}', depart: {{type: 'preparer', mode: 'taille'}}, total: 6000, prepaKg: 0, lignes: [{{code: 'A901', aliment: 'Foin inventé', kg: 400, ms: 80}}, {{code: 'A904', aliment: 'Herbe inventée', kg: 3000, ms: 25}}, {{code: 'A906', aliment: 'Maïs inventé', kg: 2600, ms: 40}}]}});""")
    s.heure(AUJ + 'T08:00:00')
    return s


def historique(M):
    s = ferme_histo(M); k = M.tel(s); k.ouvrir('m/preparer')
    k.p.evaluate("window.__t = 0; addEventListener('pointerdown', () => window.__t++, true)")
    k.p.click('.pp-entree .pp-dire'); k.p.fill('.pp-entree .pp-dire', "qu'est-ce que j'ai distribué lundi à Plémy ?"); k.p.click('.pp-entree [data-f="calculer"]')
    k.p.wait_for_selector('.hi .hi-jour'); k.p.wait_for_timeout(900); n = k.p.evaluate('window.__t')
    x = k.texte('.hi .hi-rep'); k.photo('H1_lundi_plemy.png')
    note(n <= 2, f'H. depuis la carte « Préparer » : {n} touchers (2 au plus)')
    note(bool(re.search(r'Lundi 8/03, à Plémy : 730 kg pour 60 génisses, à 9 h 40 \(Léa\)', x)), f'H. la phrase : {x[:130]!r}')
    note(all(m in x for m in ('Foin inventé', '640', 'Maïs inventé', '90')) and '12,2 kg par tête' in x and re.search(r'pesé|confirmé', x), 'H. aliments, kg par tête, origine')
    k.forme('H. écran historique', '.hi')
    d = k.p.locator('.hi-date input'); d.fill('2027-03-01'); d.dispatch_event('change'); k.p.click('.hi [data-f="lot"][data-v="VL_BREHAND"]'); k.p.wait_for_timeout(1200)
    x = k.texte('.hi .hi-rep'); k.photo('H2_vieille_ligne.png')
    note('6 543 kg' in x and not re.search(r'undefined|null|NaN|Invalid|\[object', x) and 'Réessayer' not in x, f'H. vieille ligne sans colonnes neuves : affichée sans erreur : {x[:160]!r}')
    r = M.tel(s, MARC); r.ouvrir('m/historique'); r.p.wait_for_timeout(900)
    note(r.p.locator('.hi .hi-jours').count() == 1 and r.p.locator('.hi-ratt, .hi-q').count() == 0, 'H. responsable : voit l\'historique, pas le rattrapage')


def rattrapage(M):
    s = ferme_histo(M); k = M.tel(s)
    def questions():   # lot 2 : les jours à compléter ne sont lus qu'au toucher
        k.ouvrir('m/historique'); k.p.click('.hi [data-f="completer"]'); k.p.wait_for_selector('.hi-q')
    questions(); k.p.wait_for_timeout(700)
    cles = lambda: k.p.evaluate("[...document.querySelectorAll('.hi-q')].map(q => q.dataset.cle)")
    C = cles(); note(len(C) == 4 and C == [f'2027-03-0{j}|VL_BREHAND' for j in (9, 8, 7, 6)], f'R. 4 questions au plus, la plus récente d\'abord {C}')
    coche = k.p.evaluate("document.querySelectorAll('.hi-q [aria-pressed=\"true\"], .hi-q input:checked').length")
    note(coche == 0 and k.p.locator('.hi-q [data-f="envoyer"]').count() == 0, f'R. rien de coché d\'avance ({coche}), rien à envoyer')
    q = lambda j: k.p.locator(f'.hi-q[data-cle="2027-03-0{j}|VL_BREHAND"]')
    note(q(9).locator('[data-v="prevu"]').count() == 1 and q(8).locator('[data-v="prevu"]').count() == 0, 'R. « Comme prévu » seulement où une commande existe')
    k.forme('R. rattrapage', '.hi-ratt'); k.photo('R1_questions.png')
    def heure(j):
        q(j).locator('input[data-k="heure"]').fill('08:00'); q(j).locator('[data-f="precis"][data-v="oui"]').click(); k.p.wait_for_timeout(100)
    ligne = lambda j: [x for x in s.feuille('Chargements') if x['type'] == 'fin' and x['date'] == f'2027-03-0{j}' and not str(x['id_chargement']).startswith('PLEMY')]
    q(9).locator('[data-v="prevu"]').click(); heure(9); q(9).locator('[data-f="envoyer"]').click(); k.p.wait_for_timeout(2000)
    L = ligne(9)
    note(len(L) == 1 and L[0].get('origine_norme') == 'estimé' and float(L[0]['pese_net_kg']) == 6000, f"R. « comme prévu » : 1 mélangeuse de 6 000 kg, « estimé » ({[(x.get('origine_norme'), x.get('pese_net_kg')) for x in L]})")
    q(8).locator('[data-v="autres"]').click(); k.p.wait_for_timeout(200)
    # aucune mélangeuse connue avec ses aliments : on les ajoute un par un
    for code in ('A901', 'A904', 'A906'):
        if q(8).locator('input[data-al]').count() < 3 and q(8).locator(f'select[data-k="ajout"] option[value="{code}"]').count():
            q(8).locator('select[data-k="ajout"]').select_option(code); k.p.wait_for_timeout(200)
    champs = q(8).locator('input[data-al]'); n = champs.count()
    for i in range(n): champs.nth(i).fill(['410', '3100', '2500'][i % 3])
    heure(8); k.forme('R. grille « D\'autres kilos »', '.hi-ratt'); k.photo('R2_autres_kilos.png'); q(8).locator('[data-f="envoyer"]').click(); k.p.wait_for_timeout(2000)
    L = ligne(8)
    note(n == 3 and len(L) == 1 and L[0].get('origine_norme') == 'confirmé' and float(L[0]['pese_net_kg']) == 6010, f"R. kilos donnés : « confirmé », 6 010 kg ({n} aliments, {[(x.get('origine_norme'), x.get('pese_net_kg')) for x in L]})")
    q(7).locator('[data-v="rien"]').click(); q(7).locator('[data-f="envoyer"]').click(); k.p.wait_for_timeout(2000)
    J = s.feuille('Jours_sans'); note(len(J) == 1 and J[0]['date'] == '2027-03-07' and not ligne(7), f"R. « rien ce jour-là » : Jours_sans, aucune mélangeuse ({[(x['date'], x['lot']) for x in J]})")
    questions(); k.p.wait_for_timeout(900); C = cles(); x = k.texte('.hi-ratt')
    note(not any(c.startswith(('2027-03-07', '2027-03-08', '2027-03-09')) for c in C) and C[0].startswith('2027-03-06') and len(C) == 4, f'R. rouvert : les jours répondus (dont « rien ») ne reviennent pas {C}')
    # sans réseau : 3 réponses, 3 envois au retour, une fois chacune
    k.coupe = True
    for j in (6, 5, 4):
        q(j).locator('[data-v="rien"]').click(); q(j).locator('[data-f="envoyer"]').click(); k.p.wait_for_timeout(700)
    note(len(s.feuille('Jours_sans')) == 1, 'R. sans réseau : rien d\'écrit encore'); k.coupe = False
    k.p.evaluate('ARVORIK.socle.viderFile()'); k.p.wait_for_timeout(3000)
    J = s.feuille('Jours_sans'); note(sorted(x['date'][-2:] for x in J) == ['04', '05', '06', '07'], f"R. réseau revenu : 3 envois de plus, une fois chacun {[x['date'][-5:] for x in J]}")
    # lot 2, décision de Kevin : chauffeur et salarié LISENT le distribué ; le rattrapage reste à Kevin
    for cle, qui in ((LEA, 'chauffeur'), (XAVIER, 'salarié')):
        c = M.tel(s, cle); c.ouvrir('accueil')
        note(c.p.locator('[data-aller="historique"]').count() == 0 and 'Ce qui a été distribué' not in c.texte(), f'R. {qui} : pas de tuile à l\'accueil')
        c.ouvrir('m/historique'); c.p.wait_for_timeout(900)
        note(c.p.locator('.hi .hi-jours').count() == 1 and c.p.locator('.hi-q, .hi-ratt, [data-f="completer"]').count() == 0
             and sorted({str(d.get('action')) for d in c.appels if str(d.get('action', '')).startswith('historique.')}) == ['historique.jour'], f'R. {qui} : il lit le distribué, ni questions ni « Compléter »')
        avant = (len(s.feuille('Chargements')), len(s.feuille('Jours_sans')))
        r = [s.appel(cle, 'historique.trous'), s.appel(cle, 'historique.rien', {'id': 'PIRATE00001', 'date': '2027-03-03', 'lot': 'VL_BREHAND'}),
             s.appel(cle, 'melangeuse.declarer', {'id': 'PIRATE00002', 'date': '2027-03-03', 'heure': '08:00', 'lot': 'VL_BREHAND', 'origine': 'confirmé', 'total': 100, 'lignes': [{'aliment': 'Foin inventé', 'code': 'A901', 'kg': 100}]})]
        note(all(x.get('ok') is False for x in r) and avant == (len(s.feuille('Chargements')), len(s.feuille('Jours_sans'))), f'R. {qui} : le serveur refuse trous, « rien » et une déclaration à une date passée {[x.get("ok") for x in r]}')


PARTIES = [('P', 'prémix', premix), ('C', 'commande → Je charge', commande), ('B', 'box 3 le 2 janvier', box3), ('Y', 'Plémy', plemy), ('H', 'historique', historique), ('R', 'rattrapage', rattrapage)]


def main():
    srv = serveur()
    url = f'http://127.0.0.1:{srv.server_address[1]}/'
    veut = os.environ.get('PARTIES')
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        M = Monde(nav, url)
        for lettre, nom, f in PARTIES:
            if veut and lettre not in veut.split(','): continue
            print('· ' + lettre + ' ' + nom, flush=True)
            try: f(M)
            except Exception as e:
                note(False, f'{lettre} {nom} : arrêté ({type(e).__name__} : {str(e).splitlines()[0][:300]})'); os.environ.get('DETAIL') and traceback.print_exc()
                for i, t in enumerate(M.ts):
                    try: t.photo(f'arret_{lettre}_{i}.png')
                    except Exception: pass
            M.fermer(lettre)
        nav.close()
    srv.shutdown()
    print(f'{len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
