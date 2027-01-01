"""Refonte, lot 1 : écrans « Refus jetés » et « Nettoyage du lundi », de bout en bout : VRAIS .gs (faux Google), VRAI téléphone
(390 × 844), horloge inventée (lundi 08/03/2027). Personnes et ration INVENTÉES : 150 vaches, 50 kg bruts par vache.
1. Un salarié jette 1 godet au sud (touchers comptés), godet pas pesé. 2. Kevin donne 180 kg : l'ancienne saisie prend ses kilos.
3. Lundi : tuile « à faire », nettoyage complet, poids changé de 625 à 700. 4. Réseau coupé à l'envoi, page fermée, rouverte,
réseau revenu : une seule saisie, à l'heure du geste. 5. « Une autre date » : Kevin seul. 6. Annuler. 7. Mardi sans nettoyage.
Usage : CHROME=/opt/pw-browsers/chromium python3 tests/auge_saisies_playwright.py [dossier des captures]"""
import datetime, json, os, pathlib, re, subprocess, sys, tempfile, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_captures_auge2'); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN, LEA, TOM = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01', 'TOMTESTANCIENLIEN01'
ok, ko = [], []
JETE, LUNDI = 'auge_jete', 'auge_lundi'
PLUS = r'^\s*[+＋]\s*$|(: plus|de plus)$'      # le bouton « + », par son signe ou son nom lu à voix haute

# Le faux serveur : les vrais .gs sur les faux services Google, horloge réglable. Écrit dans un dossier temporaire au lancement.
SERVEUR_JS = r"""'use strict';
process.env.TZ = 'Europe/Paris';
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const T = process.argv[2], F = require(path.join(T, 'faux_google'));
const g = F.creer({colonnes: 26}), G = g.G; let decalage = 0;
const V = vm.runInContext('Date', G), D = function (...a) { return a.length ? new V(...a) : new V(Date.now() + decalage); };
D.prototype = V.prototype; D.now = () => Date.now() + decalage; D.parse = V.parse; D.UTC = V.UTC; G.Date = D;
['Api', 'Moteur', 'Aliments', 'RationRef', 'Assistant', 'Refus', 'Melangeuse', 'Commande', 'Lecteur', 'Effectifs', 'Prepa', 'Auge'].forEach(n => {
  if (fs.existsSync(path.join(T, '..', 'apps-script', n + '.gs'))) g.charger(['apps-script/' + n + '.gs']);
});
g.props.API_CLES = JSON.stringify({KEVINTESTANCIENLIEN1: {prenom: 'Kevin', role: 'kevin', actif: true}, LEATESTANCIENLIEN01: {prenom: 'Léa', role: 'chauffeur', actif: true}, TOMTESTANCIENLIEN01: {prenom: 'Tom', role: 'salarie', actif: true}});
g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}, {prenom: 'Tom', role: 'salarie'}]);
g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, 'acces.semaine_test', 'non', '', 'test');
const ligne = o => { const r = new Array(11).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };
/* [code, nom, MS %, kg MS] : 5 + 20 + 25 = 50 kg bruts */
const R = [['A601', 'Foin inventé', 80, 4], ['A604', 'Herbe inventée', 25, 5], ['A606', 'Maïs inventé', 40, 10]];
const o = require(path.join(T, 'alim_feuille_fictive'))();
o.Ration_100 = [['Ration de base'], ['Aliment']].concat(R.map(a => ligne({0: a[1], 1: a[2] / 100, 6: a[3], 7: a[3] * 100 / a[2], 10: a[0]})), [['TOTAL']]);
o['Réglage vache'][0][1] = 150; o.Prepa = [['x'], ['Jours couverts', 2], ['Total vaches', 0]];
const ss = G.SpreadsheetApp.create('Feuille de test'); g.props.MEL_SHEET_ID = ss.getId();
Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); });
const E = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json; charset=utf-8'};
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); let corps = ''; q.on('data', c => { corps += c; });
  q.on('end', () => {
    let out = {};
    try {
      if (u.pathname === '/heure') decalage = new V(u.searchParams.get('iso')).getTime() - Date.now();
      else if (u.pathname === '/onglet') {
        const d = (g.feuilles[u.searchParams.get('nom')] || {d: []}).d;
        out = {lignes: d.slice(1).map(l => Object.fromEntries(d[0].map((e, i) => { const v = l[i] === undefined ? '' : l[i]; return [e, typeof v === 'string' ? v.replace(/^'/, '') : v]; })))};
      } else if (u.pathname === '/exec' && q.method === 'POST') { const x = G.doPost({postData: {contents: corps}}).s; r.writeHead(200, E); return r.end(x); }
    } catch (e) { out = {ok: false, erreur: String(e && e.stack || e)}; }
    r.writeHead(200, E); r.end(q.method === 'OPTIONS' ? '' : JSON.stringify(out));
  });
}).listen(0, '127.0.0.1', function () { console.log(JSON.stringify({port: this.address().port})); });
"""


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()
def nombre(v):
    try: return float(str(v).replace(',', '.'))
    except ValueError: return None


class Base:
    """un serveur neuf, avec son heure"""
    def __init__(s, script, iso):
        s.p = subprocess.Popen(['node', str(script), str(ICI)], stdout=subprocess.PIPE, text=True)
        s.url = 'http://127.0.0.1:%d' % json.loads(s.p.stdout.readline())['port']
        s.iso = iso; s.heure(iso)

    def get(s, chemin): return json.loads(urllib.request.urlopen(s.url + chemin).read())
    def heure(s, iso): s.iso = iso; s.get('/heure?iso=' + urllib.parse.quote(iso + '+01:00'))
    def onglet(s, nom): return s.get('/onglet?nom=' + nom)['lignes']
    def ev(s): return s.onglet('Auge_evenements')


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    script = pathlib.Path(tempfile.mkdtemp()) / 'serveur_auge.js'; script.write_text(SERVEUR_JS, encoding='utf8')
    bases, err = [], []

    def neuve(iso): bases.append(Base(script, iso)); return bases[-1]

    try:
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)

            class Tel:
                """un téléphone : le contexte reste (mémoire), la page se ferme et se rouvre"""
                def __init__(s, cle, b):
                    s.cle, s.b, s.coupe, s.perdre, s.touchers, s.envois = cle, b, False, False, 0, []
                    s.c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
                    s.c.set_default_timeout(8000)
                    s.c.clock.install(time=datetime.datetime.fromisoformat(b.iso + '+01:00'))
                    s.c.route('https://**', lambda r: r.abort())
                    s.c.route('**/exec', s.route)
                    s.c.route('**/config.js', s.conf)

                def conf(s, r):
                    t = (ICI.parent / 'config.js').read_text(encoding='utf8').replace('"refus_page+css", ', '').replace('"kpi+css", ', '');   # lot 2 : ancien écran ; sans les KPI, l'accueil garde les tuiles
                    t = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.b.url}/exec"', t)
                    t = re.sub(r'"auge_(jete|lundi)\+css",\s*', '', t)
                    r.fulfill(content_type='application/javascript', body=t.replace('"refus+css",', '"refus+css", "auge_jete+css", "auge_lundi+css",'))

                def route(s, r):
                    d = json.loads(r.request.post_data or '{}'); act = d.get('action', '')
                    ecrit = act.startswith('auge.') and act != 'auge.etat'
                    if ecrit: s.envois.append(act)
                    if s.perdre and ecrit:      # la base reçoit, la réponse se perd, puis plus de réseau
                        s.perdre, s.coupe = False, True; r.fetch(); r.abort(); return
                    if s.coupe: r.abort()
                    else: r.continue_()

                def ouvrir(s, vue):
                    s.p = s.c.new_page(); s.vue = vue
                    s.p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else err.append(f'{vue} : {e} {(e.stack or "")[:600]}'))
                    s.p.on('dialog', lambda d: d.accept())
                    s.p.goto(f'{base}index.html?cle={s.cle}#{vue}')
                    s.p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom")
                    if vue != 'accueil': s.p.wait_for_selector(f'.mod-{vue} button')
                    s.p.wait_for_timeout(600); return s.p

                @property
                def m(s): return s.p.locator(f'.mod-{s.vue}')
                def texte(s): return lisse(s.m.inner_text())
                def b_(s, motif): return s.m.get_by_role('button', name=re.compile(motif, re.I)).locator('visible=true')
                def toucher(s, motif, n=0): s.b_(motif).nth(n).click(); s.touchers += 1; s.p.wait_for_timeout(80)
                def attendre(s, motif, ms=6000):
                    fin = ms // 200
                    for _ in range(fin):
                        if re.search(motif, s.texte(), re.I): return True
                        s.p.wait_for_timeout(200)
                    return False
                def capture(s, nom): s.p.wait_for_timeout(200); s.p.screenshot(path=str(CAPT / nom), full_page=True)

                def controle(s, nom):
                    petits = s.p.evaluate(f"""[...document.querySelectorAll('.mod-{s.vue} button, .mod-{s.vue} select, .mod-{s.vue} input:not([type=hidden]):not([type=radio]):not([type=checkbox])')]
                      .filter(b=>b.offsetParent).map(b=>{{const r=b.getBoundingClientRect();return [(b.innerText||b.type||'').slice(0,20),Math.round(r.width),Math.round(r.height)]}}).filter(x=>x[1]<44||x[2]<44)""")
                    large = s.p.evaluate('document.documentElement.scrollWidth')
                    note(not petits and large <= 390, f'{nom} : 44 px au moins, largeur {large} ≤ 390 {petits or ""}')

                def quantites(s):
                    """les cases de quantité, dans l'ordre de l'écran (ni heure, ni date)"""
                    return s.m.locator('input:not([type=time]):not([type=date]):not([type=hidden]):not([type=radio]):not([type=checkbox])').locator('visible=true')

            def attendre_base(t, cond, ms=10000):
                for _ in range(ms // 250):
                    if cond(): return True
                    t.p.wait_for_timeout(250)
                return cond()

            def jeter(t, cote, chauffe=r'ça chauffe'):
                """le cas normal : couloir, 1 (godet d'avance), pourquoi, « C'est jeté »"""
                t.toucher(rf'^\s*{cote}\s*$')
                v = t.quantites().first.input_value() if t.quantites().count() else ''
                if nombre(v) != 1: t.toucher(PLUS)
                t.toucher(chauffe); t.toucher(r"c.est jeté")

            def godets(t):
                """unité godet partout où l'écran laisse choisir"""
                sel = t.m.locator('select').locator('visible=true')
                for i in range(sel.count()):
                    v = sel.nth(i).evaluate("s=>([...s.options].find(o=>/godet/i.test(o.text))||{}).value")
                    if v is not None: sel.nth(i).select_option(v)
                bt = t.b_(r'^\s*godets?\s*$')
                for i in range(bt.count()): bt.nth(i).click()

            def remplir_nettoyage(t, jn, js_, hn, hs):
                """jeté nord / sud en godets, reste nord / sud en heures (pas de ½ h au + )"""
                godets(t)
                plus = t.b_(PLUS); n = plus.count()
                if n not in (2, 4): raise AssertionError(f'{n} boutons « + » à l’écran, 2 ou 4 attendus')
                for i, k in ((0, jn), (1, js_)):
                    c = t.quantites().nth(i); c.fill(str(k)); c.dispatch_event('change')
                for i, h in ((n - 2, hn), (n - 1, hs)):
                    for _ in range(int(h * 2)): t.b_(PLUS).nth(i).click()
                t.p.wait_for_timeout(300)

            def case_poids(t):
                """la case pour changer le poids total : dans le plus petit bloc qui dit « en tout »"""
                h = t.p.evaluate_handle(f"""(()=>{{const m=document.querySelector('.mod-{LUNDI}');
                  const vus=e=>[...e.querySelectorAll('input:not([type=radio]):not([type=checkbox]):not([type=time]):not([type=date]):not([type=hidden])')].filter(i=>i.offsetParent);
                  let e=[...m.querySelectorAll('*')].filter(x=>/en tout/i.test(x.textContent)).pop();
                  while(e&&e!==m&&!vus(e).length)e=e.parentElement; return e&&e!==m?vus(e)[0]:null;}})()""")
                return h.as_element()

            def changer_poids(t, kg):
                c = case_poids(t)
                if not c:
                    t.toucher(r'changer|modifier|corriger|pas juste|autre poids'); c = case_poids(t)
                c.fill(str(kg)); c.dispatch_event('change'); t.p.wait_for_timeout(200)

            def confirmer_poids(t): t.toucher(r"c.est juste")
            def enregistrer(t): t.toucher(r'enregistrer')
            def du_type(L, typ): return [x for x in L if x.get('type') == typ]
            def kg(x): return nombre(x.get('kg_confirme')) if str(x.get('kg_confirme')) != '' else nombre(x.get('kg_convertis'))

            def scenario(nom, f):
                try: f()
                except Exception as e: note(False, f'{nom} : arrêté ({type(e).__name__} : {str(e).splitlines()[0][:220]})')

            A = neuve('2027-03-08T06:30:00')          # lundi

            # 1. un salarié jette 1 godet au sud
            def p1():
                t = Tel(TOM, A); t.ouvrir('accueil')
                tuile = t.p.locator(f'#tuilesAccueil [data-aller={JETE}]')
                try: tuile.wait_for(timeout=6000)
                except Exception: pass
                note(tuile.count() == 1 and 'Refus jetés' in tuile.inner_text(), '1. la tuile « Refus jetés » est sur l\'accueil du salarié')
                t.p.close(); t.ouvrir(JETE); t.controle('1. écran du jeté'); t.capture('1-jete-vide.png')
                x = t.texte()
                note(all(re.search(m, x, re.I) for m in (r'seulement repoussé', r'ration par-dessus', r'il reste à l.auge')), '1. « repoussé », « par-dessus », « il reste à l\'auge » proposés')
                note('Une autre date' not in x and not re.search(r'poids du godet /', x, re.I), '1. salarié : ni « Une autre date » ni le réglage du godet')
                t.touchers = 0
                t.toucher(r'^\s*sud\s*$')
                v = t.quantites().first.input_value() if t.quantites().count() else ''
                if nombre(v) != 1: t.toucher(PLUS)
                t.toucher(r'ça chauffe')
                note("Poids du godet pas encore connu : c'est noté, les kilos viendront." in t.texte().replace('’', "'"), '1. avant d\'enregistrer : « Poids du godet pas encore connu… »')
                hauts = [round(t.b_(m).first.bounding_box()['height']) for m in (r'^\s*nord\s*$', r'^\s*sud\s*$', r'ça chauffe', r"c.est jeté")]
                note(min(hauts) >= 52, f'1. Nord, Sud, « Ça chauffe », « C\'est jeté » : 52 px {hauts}')
                t.p.evaluate('scrollTo(0,0)')
                bas = t.b_(r"c.est jeté").first.bounding_box(); note(bas['y'] + bas['height'] <= 844 - 64, f'1. « C\'est jeté » se voit sans défiler (bas à {round(bas["y"] + bas["height"])} px)')
                t.toucher(r"c.est jeté")
                note(t.touchers <= 4, f'1. {t.touchers} touchers après l\'ouverture (4 au plus)')
                attendre_base(t, lambda: len(A.ev()) >= 1); L = A.ev()
                x = L[0] if L else {}
                note(len(L) == 1 and x.get('type') == 'jete' and x.get('couloir') == 'sud' and x.get('unite') == 'godet' and nombre(x.get('valeur')) == 1,
                     f'1. 1 ligne : jeté, sud, 1 godet {[(y.get("type"), y.get("couloir"), y.get("valeur"), y.get("unite")) for y in L]}')
                note(str(x.get('kg_convertis')) == '' and str(x.get('kg_confirme')) == '', f'1. godet pas pesé : kilos vides, jamais 0 ({x.get("kg_convertis")!r})')
                note(x.get('motif') == 'chauffe' and x.get('chauffe') == 'oui' and x.get('auteur') == 'Tom' and x.get('date') == '2027-03-08' and str(x.get('heure')).startswith('06:3'),
                     f'1. motif chauffe, Tom, 08/03 à 6 h 30 ({x.get("motif")}, {x.get("chauffe")}, {x.get("auteur")}, {x.get("date")}, {x.get("heure")})')
                t.capture('2-jete-note.png'); t.c.close()

                # double toucher : une saisie
                t = Tel(LEA, A); t.ouvrir(JETE); avant = len(A.ev())
                t.toucher(r'^\s*nord\s*$')
                v = t.quantites().first.input_value() if t.quantites().count() else ''
                if nombre(v) != 1: t.toucher(PLUS)
                t.toucher(r'n.en veulent plus'); t.b_(r"c.est jeté").first.dblclick(); t.p.wait_for_timeout(2500)
                L = A.ev()[avant:]
                note(len(L) == 1 and L[0].get('motif') == 'refuse' and L[0].get('couloir') == 'nord', f'1. double toucher sur « C\'est jeté » : une seule saisie ({len(L)}), motif « refusé »'); t.c.close()
            scenario('1', p1)

            # 2. Kevin donne le poids du godet
            def p2():
                A.heure('2027-03-08T06:45:00'); k = Tel(KEVIN, A); k.ouvrir(JETE)
                note('Une autre date' in k.texte(), '2. Kevin a « Une autre date »')
                k.toucher(r'poids du godet')
                c = k.m.get_by_label(re.compile(r'kg|poids|valeur|kilos', re.I)).locator('input:visible, :scope:visible').first
                c.fill('180')
                com = k.m.get_by_label(re.compile(r'comment', re.I)).locator('visible=true')
                if com.count():
                    if com.first.evaluate('e=>e.tagName') == 'SELECT': com.first.select_option(index=1)
                    else: com.first.fill('pesé sur la mélangeuse')
                k.capture('3-poids-godet.png'); k.controle('2. poids du godet')
                k.toucher(r'enregistrer')
                attendre_base(k, lambda: len(A.onglet('Conversions')) >= 1 and any(nombre(x.get('kg_par_unite')) == 180 for x in A.onglet('Conversions')))
                g = [x for x in A.onglet('Conversions') if x.get('unite') == 'godet']
                note(len(g) == 1 and nombre(g[0].get('kg_par_unite')) == 180 and g[0].get('auteur') == 'Kevin', f'2. 1 conversion : godet = 180, Kevin ({g and (g[0].get("du"), g[0].get("methode"))})')
                L = [x for x in A.ev() if x.get('unite') == 'godet']
                note(L and all(nombre(x.get('kg_convertis')) == 180 for x in L), f'2. les saisies d\'avant prennent leurs kilos : {[x.get("kg_convertis") for x in L]}')
                note(k.attendre(r'180 ?kg'), '2. la liste de l\'écran dit « 180 kg »'); k.c.close()
                t = Tel(TOM, A); t.ouvrir(JETE); t.toucher(r'^\s*sud\s*$')
                v = t.quantites().first.input_value() if t.quantites().count() else ''
                if nombre(v) != 1: t.toucher(PLUS)
                note(t.attendre(r'environ 180 ?kg'), '2. 1 godet après la pesée : « Environ 180 kg » avant d\'enregistrer')
                t.toucher(r'^\s*m³|^\s*m3'); c = t.quantites().first; c.fill('1,5' if c.get_attribute('type') != 'number' else '1.5'); c.dispatch_event('change')
                note(t.attendre(r'environ 525 ?kg'), '2. 1,5 m³ : « Environ 525 kg »'); t.c.close()
            scenario('2', p2)

            # 3. le lundi : tuile « à faire », nettoyage complet, 625 changé en 700
            def p3():
                A.heure('2027-03-08T07:30:00'); t = Tel(TOM, A); t.ouvrir('accueil')
                tuile = t.p.locator(f'#tuilesAccueil [data-aller={LUNDI}]')
                t.p.wait_for_function(f"/à faire/i.test((document.querySelector('#tuilesAccueil [data-aller={LUNDI}]')||{{}}).innerText||'')", timeout=6000)
                note('Nettoyage du lundi' in tuile.inner_text(), '3. lundi : la tuile « Nettoyage du lundi » dit « à faire »')
                t.p.close(); t.ouvrir(LUNDI); note('Une autre date' not in t.texte(), '3. salarié : pas de « Une autre date » au nettoyage')
                note(t.m.locator('input[type=time]').first.input_value().startswith('07:3'), '3. l\'heure proposée est maintenant (7 h 30)')
                remplir_nettoyage(t, 2, 1, 3, 1)
                note(t.attendre(r'il reste environ 625 ?kg en tout'), '3. 3 h nord + 1 h sud : « Il reste environ 625 kg en tout »')
                t.controle('3. nettoyage rempli'); t.capture('4-lundi-625.png')
                n0 = len(A.ev()); e = t.b_(r'enregistrer').first
                if e.is_enabled(): e.click(); t.p.wait_for_timeout(1500)
                note(len(A.ev()) == n0 and not t.envois, '3. sans « C\'est juste » ni poids tapé : rien n\'est enregistré')
                changer_poids(t, 700); t.capture('5-lundi-700.png')
                t.p.close(); t.ouvrir(LUNDI)
                c = case_poids(t)
                note(c is not None and nombre(c.input_value()) == 700, '3. page fermée au milieu : le poids 700 est encore là')
                q = [nombre(t.quantites().nth(i).input_value()) for i in range(2)]
                note(q == [2, 1], f'3. page fermée au milieu : jeté 2 et 1 encore là {q}')
                enregistrer(t)
                attendre_base(t, lambda: len(A.ev()) >= n0 + 5); t.p.wait_for_timeout(1500); L = A.ev()[n0:]
                note(len(L) == 5 and len({x.get('groupe') for x in L}) == 1 and L[0].get('groupe') not in ('', None), f'3. 5 lignes, un seul groupe ({len(L)} lignes, {({x.get("groupe") for x in L})})')
                note(sorted(x.get('type') for x in L) == ['jete', 'jete', 'nettoyage', 'reste', 'reste'], '3. 1 « nettoyage », 2 « jeté », 2 « reste »')
                J = {x.get('couloir'): nombre(x.get('valeur')) for x in du_type(L, 'jete')}
                R = {x.get('couloir'): (nombre(x.get('valeur')), x.get('unite'), kg(x)) for x in du_type(L, 'reste')}
                note(J == {'nord': 2, 'sud': 1}, f'3. jeté : 2 au nord, 1 au sud {J}')
                note(R == {'nord': (3, 'heure', 525), 'sud': (1, 'heure', 175)}, f'3. le poids parti est 700 : 525 au nord, 175 au sud {R}')
                note(all(x.get('date') == '2027-03-08' and str(x.get('heure')).startswith('07:3') and x.get('auteur') == 'Tom' for x in L), '3. 08/03 à 7 h 30, par Tom')
                note(t.attendre(r'700'), '3. après l\'envoi : un résumé qui dit 700'); t.capture('6-lundi-resume.png')
                t.p.close(); t.ouvrir('accueil')
                x, tuile = '', t.p.locator(f'#tuilesAccueil [data-aller={LUNDI}]')
                for _ in range(40):
                    x = lisse(tuile.inner_text()) if tuile.count() else ''
                    if re.search(r'fait à 7 h 3\d', x): break
                    t.p.wait_for_timeout(200)
                note(bool(re.search(r'fait à 7 h 3\d', x)), f'3. la tuile dit « fait à 7 h 30 » : {x}'); t.c.close()
            scenario('3', p3)

            # 4. réseau coupé à l'envoi, page fermée, rouverte, réseau revenu
            def p4_jete():
                for perdu in (False, True):
                    nom = 'réponse perdue' if perdu else 'réseau coupé'
                    B = neuve('2027-03-08T08:00:00'); t = Tel(LEA, B); t.ouvrir(JETE)
                    t.coupe, t.perdre = not perdu, perdu
                    jeter(t, 'sud'); t.p.wait_for_timeout(1500)
                    if not perdu: note(not B.ev() and t.attendre(r'gardé|attend|réseau|pas encore parti'), '4. jeté sans réseau : gardé sur le téléphone, et dit')
                    t.p.close(); B.heure('2027-03-08T11:00:00'); t.c.clock.fast_forward('03:00:00'); t.coupe = False; t.ouvrir('accueil')
                    t.p.evaluate("dispatchEvent(new Event('online'))")
                    attendre_base(t, lambda: B.ev() and t.p.evaluate('ARVORIK.socle.enAttente()') == 0, 25000); t.p.wait_for_timeout(1000)
                    L = B.ev()
                    note(len(L) == 1 and str(L[0].get('heure')) in ('07:59', '08:00', '08:01') and L[0].get('date') == '2027-03-08' and t.p.evaluate('ARVORIK.socle.enAttente()') == 0,
                         f'4. jeté, {nom}, page fermée, rouverte à 11 h : une saisie, à 8 h {[(x.get("date"), x.get("heure")) for x in L]}'); t.c.close()
            scenario('4 jeté', p4_jete)

            def p4_lundi():
                B = neuve('2027-03-08T07:30:00'); t = Tel(TOM, B); t.ouvrir(LUNDI)
                remplir_nettoyage(t, 2, 1, 3, 1); confirmer_poids(t); t.coupe = True; enregistrer(t); t.p.wait_for_timeout(1500)
                note(not B.ev() and t.attendre(r'gardé|attend|réseau|pas encore parti'), '4. nettoyage sans réseau : gardé sur le téléphone, et dit')
                t.capture('7-lundi-sans-reseau.png'); t.p.close(); B.heure('2027-03-08T11:00:00'); t.c.clock.fast_forward('03:30:00'); t.coupe = False; t.ouvrir('accueil')
                t.p.evaluate("dispatchEvent(new Event('online'))")
                attendre_base(t, lambda: len(B.ev()) >= 5 and t.p.evaluate('ARVORIK.socle.enAttente()') == 0, 25000); t.p.wait_for_timeout(1000)
                L = B.ev(); R = {x.get('couloir'): kg(x) for x in du_type(L, 'reste')}
                note(len(L) == 5 and len({x.get('groupe') for x in L}) == 1 and all(str(x.get('heure')).startswith('07:3') for x in L),
                     f'4. nettoyage rouvert à 11 h : 5 lignes, un groupe, à 7 h 30 {[x.get("heure") for x in L]}')
                note(R == {'nord': 468.75, 'sud': 156.25}, f'4. « C\'est juste » : 625 kg, 468,75 et 156,25 {R}'); t.c.close()
            scenario('4 lundi', p4_lundi)

            # 5. « Une autre date » : Kevin note le lundi d'avant
            def p5():
                A.heure('2027-03-08T09:00:00'); k = Tel(KEVIN, A); k.ouvrir(LUNDI); n0 = len(A.ev())
                k.toucher(r'une autre date') if k.b_(r'une autre date').count() else k.m.get_by_text(re.compile('une autre date', re.I)).first.click()
                d = k.m.locator('input[type=date]').first; d.fill('2027-03-01'); d.dispatch_event('change'); k.p.wait_for_timeout(300)
                h = k.m.locator('input[type=time]').first; h.fill('07:00'); h.dispatch_event('change'); k.p.wait_for_timeout(300)
                remplir_nettoyage(k, 1, 1, 1, 1); confirmer_poids(k); k.capture('8-autre-date.png'); enregistrer(k)
                attendre_base(k, lambda: len(A.ev()) >= n0 + 5); k.p.wait_for_timeout(1000); L = A.ev()[n0:]
                note(len(L) == 5 and all(x.get('date') == '2027-03-01' and str(x.get('heure')).startswith('07:00') and x.get('auteur') == 'Kevin' and x.get('source') == 'rattrapage' for x in L),
                     f'5. Kevin note le lundi 01/03 à 7 h : 5 lignes « rattrapage » {[(x.get("date"), x.get("heure"), x.get("source")) for x in L][:5]}')
                k.c.close()
            scenario('5', p5)

            # 5 bis. Kevin note un jeté d'un jour passé sans dire l'heure : jamais l'heure de la saisie
            def p5b():
                A.heure('2027-03-08T22:40:00'); k = Tel(KEVIN, A); k.ouvrir(JETE); n0 = len(A.ev())
                k.m.locator('[data-p="date"]').first.click(); k.p.wait_for_timeout(200)
                d = k.m.locator('input[type=date]').first; d.fill('2027-03-03'); d.dispatch_event('change'); k.p.wait_for_timeout(300)
                jeter(k, 'sud'); attendre_base(k, lambda: len(A.ev()) > n0); x = A.ev()[-1]
                note(x.get('date') == '2027-03-03' and x.get('heure') == '', f'5 bis. la base : 03/03, heure vide {(x.get("date"), x.get("heure"))}')
                note(k.attendre(r'03/03, heure non notée') and not re.search(r'03/03 à 22', k.texte()), f'5 bis. l\'écran dit « heure non notée » : {k.texte()[-260:]}')
                k.capture('8b-heure-non-notee.png'); k.c.close()
            scenario('5 bis', p5b)

            # 6. Annuler : la sienne le jour même ; Kevin : toutes
            def p6():
                B = neuve('2027-03-10T06:00:00')
                for cle, cote in ((LEA, 'nord'), (TOM, 'sud')):
                    t = Tel(cle, B); t.ouvrir(JETE); n = len(B.ev()); jeter(t, cote); attendre_base(t, lambda: len(B.ev()) > n); t.c.close()
                k = Tel(KEVIN, B); k.ouvrir(JETE); k.attendre('annuler')
                note(k.b_(r'annuler').count() == 2, f'6. Kevin a « Annuler » sur les 2 saisies ({k.b_("annuler").count()})'); k.c.close()
                t = Tel(TOM, B); t.ouvrir(JETE); t.attendre('annuler')
                note(t.b_(r'annuler').count() == 1, f'6. Tom n\'a « Annuler » que sur la sienne ({t.b_("annuler").count()})')
                t.controle('6. liste avec « Annuler »'); t.capture('9-annuler.png')
                t.toucher(r'annuler')
                oui = t.b_(r'^\s*oui')
                if oui.count(): oui.first.click()
                attendre_base(t, lambda: any(x.get('annule_le') for x in B.ev())); t.p.wait_for_timeout(1500)
                L = B.ev(); a = [x for x in L if x.get('annule_le')]
                note(len(L) == 2 and len(a) == 1 and a[0].get('auteur') == 'Tom' and a[0].get('annule_par') == 'Tom', '6. la sienne est annulée ; la ligne reste dans la base')
                note(t.b_(r'^\s*annuler').count() == 0, '6. plus rien à annuler pour Tom'); t.c.close()
            scenario('6', p6)

            # 7. mardi : la question du reste, à Kevin seulement
            def p7():
                question = r'combien restait-il lundi avant la première mélangeuse'
                B = neuve('2027-03-16T09:00:00')       # lundi 15 : pas de nettoyage
                k = Tel(KEVIN, B); k.ouvrir(LUNDI); note(k.attendre(question), '7. mardi sans nettoyage : Kevin a la question du reste')
                k.controle('7. question du reste'); k.capture('10-question-mardi.png'); k.c.close()
                t = Tel(TOM, B); t.ouvrir(LUNDI); t.p.wait_for_timeout(2000)
                note(not re.search(question, t.texte(), re.I), '7. le salarié n\'a pas la question')
                t.p.close(); t.ouvrir('accueil'); tuile = t.p.locator(f'#tuilesAccueil [data-aller={LUNDI}]')
                x = lisse(tuile.inner_text()) if tuile.count() else ''
                note(not re.search('à faire', x, re.I), f'7. le mardi, la tuile reste discrète : « {x} »'); t.c.close()
                A.heure('2027-03-09T09:00:00'); k = Tel(KEVIN, A); k.ouvrir(LUNDI); k.p.wait_for_timeout(2000)
                note(not re.search(question, k.texte(), re.I), '7. mardi après un nettoyage noté : pas de question'); k.c.close()
            scenario('7', p7)

            note(not err, f'aucune erreur JavaScript {err[:3] if err else ""}')
            nav.close()
    finally:
        for b in bases: b.p.kill()
        srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
