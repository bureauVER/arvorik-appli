"""v0.6.5 – « La semaine » et ouvrir() de « Ta mélangeuse est prête » (390 × 844, vrai socle HORS démo, serveur imité, données INVENTÉES).
   CHROME=/opt/pw-browsers/chromium python3 tests/semaine_playwright.py [dossier des captures]
   1. Kevin : une ligne par jour, étiquettes, « 3 pesées sur 18 », messages urgents ; changer de semaine ; rien ne déborde ;
   2. serveur pas à jour (une action ou les deux) : carte d'attente, l'autre partie marche, aucune erreur ;
   3. sans réseau : « Réessayer » ; textes pièges affichés tels quels ;
   4. responsable : voit l'écran ; chauffeur : ne le voit pas ;
   5. pret(ctx).ouvrir() ouvre CE chargement ; plan d'hier gardé sur le téléphone : rien ;
   6. mode démo : l'écran s'ouvre."""
import datetime, json, os, pathlib, re, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright, expect

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/semaine_v065'); CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
expect.set_options(timeout=5000)


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


AUJ = datetime.date.today(); LUNDI = AUJ - datetime.timedelta(days=AUJ.weekday())


def semaine(d):
    """18 mélangeuses dans la semaine demandée si elle est en cours : 3 pesées, 15 reprises ; vide avant"""
    du = datetime.date.fromisoformat(d['du']); jours = []; n = 0
    for i in range(7):
        l = []
        for k in range(3 if i < 4 else 2):
            n += 1; pese = n <= 3
            l.append({'tournee': ['VL1', 'VL2', 'PREMIX'][k], 'etiquette': 'pesée' if pese else 'reprise', 'par': 'Léa', 'heure': f'{9 + k:02}:15', 'total': 9870, 'tapes': 2 if n == 2 else 0})
        jours.append({'date': str(du + datetime.timedelta(days=i)), 'chargements': l if du == LUNDI else []})
    return {'ok': True, 'jours': jours, 'compte': {'total': 18, 'pesee': 3, 'declaree': 0, 'reprise': 15, 'autre': 0} if du == LUNDI else {'total': 0, 'pesee': 0, 'declaree': 0, 'reprise': 0, 'autre': 0}}


URGENTS = {'ok': True, 'donnees': [{'id': 'u1', 'quand': '22/12 07:40', 'texte': 'URGENT : vache 12 <b>à voir</b>', 'a': 'salarie', 'luPar': [], 'pasLu': ['Tom'], 'sansAppli': ['Léa', 'Nina', 'Paul']},
                                 {'id': 'u2', 'quand': '20/12 18:05', 'texte': 'URGENT : barrière cassée', 'a': 'Xavier', 'luPar': ['Xavier'], 'pasLu': [], 'sansAppli': []}]}
AL = [('Foin', 358), ('Orge', 164), ('Minéral', 315), ('Herbe', 2948), ('Soja', 670), ('Plémy', 3218), ('Silo 4', 2327)]
TOUR = lambda i: {'id': i, 'titre': 'Vaches · ' + i, 'court': i, 'lots': ['VL_BREHAND'], 'jours': 1, 'animaux': 100, 'calcul': 'appli', 'repartition': {'VL_BREHAND': 1}, 'plafondMax': 10500, 'lignes': [{'code': f'T{k}', 'aliment': a, 'cible': c, 'ms': 50} for k, (a, c) in enumerate(AL)]}
PLAN = {'ok': True, 'tournees': [TOUR('VL1'), TOUR('VL2')], 'faits': {'VL1': {'chauffeur': 'Léa', 'fin': '08:00', 'duree': 20, 'hors': 0}}, 'validation': {'etat': 'auto'}, 'refus': {}, 'bouses': {}, 'chauffeur': 'Léa', 'personnes': [],
        'ms': {'jours': '1,4', 'fourrages': [], 'faites': {}}, 'ration': [], 'prete': {'pour': 'Léa', 'tournee': 'VL2', 'sure': False}}


class Tel:
    def __init__(self, nav, base, prenom='Kevin', role='kevin', absentes=(), plan=None, responsable=None):
        self.reprise = 0; self.appels, self.err, self.coupe, self.base, self.plan, self.absentes = [], [], False, base, plan or {}, absentes
        util = {'prenom': prenom, 'role': role}
        if responsable is not None: util['responsable'] = responsable
        profil = {'utilisateur': util, 'droits': {}, 'reglages': {'acces.semaine_test': 'non'}, 'personnes': []}

        def api(route):
            if self.coupe: return route.abort()
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); self.appels.append(d)
            if a in self.absentes: r = {'ok': False, 'erreur': 'Action inconnue : ' + a}
            elif a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a == 'melangeuse.semaine':
                r = semaine(d)
                if self.reprise and not r['compte']['total']: r['compte'].update(total=1, reprise=1)
            elif a == 'socle.urgents': r = dict(URGENTS)
            elif a == 'melangeuse.plan': r = dict(PLAN, date=str(AUJ), heure=datetime.datetime.now().strftime('%H:%M'), **self.plan) if 'date' not in self.plan else dict(PLAN, heure='08:00', **self.plan)
            else: r = {'ok': True}
            r['version'] = '0.6.7'
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(6000)
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        if 'semaine+css' not in conf: conf = conf.replace('"melangeuse+css",', '"melangeuse+css", "semaine+css",')   # avant la fusion
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        self.p = p = c.new_page(); p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        p.goto(base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
    def ouvrir(self, h='m/semaine'): self.p.goto(self.base + 'index.html?x=1#' + h); self.p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.modules.semaine")
    def txt(self, s): return lisse(self.p.inner_text(s))


def kevin(T):
    t = T(); t.ouvrir(); p = t.p; p.wait_for_selector('.sem-gros'); p.wait_for_selector('.sem-urg')
    note(t.txt('.sem-gros') == '3 pesées sur 18' and '0 déclarée' in t.txt('.sem-puces') and '15 reprises' in t.txt('.sem-puces'), f"1. {t.txt('.sem-gros')} · {t.txt('.sem-puces')}")
    note(p.locator('.sem-jour').count() == 7 and p.locator('.sem-jour .sem-et').count() == 18, '1. un jour par ligne, 18 étiquettes')
    j = t.txt('.sem-jour >> nth=0'); note('pesée, 2 poids tapés' in j and 'Vaches 1 · 9 870 kg' in j and 'Léa · 9 h 15' in j and 'Prémix' in j, f'1. {j[:110]!r}')
    d = [a for a in t.appels if a.get('action') == 'melangeuse.semaine'][0]; note(d['du'] == str(LUNDI) and d['au'] == str(LUNDI + datetime.timedelta(days=6)), '1. du lundi au dimanche')
    u = t.txt('.sem-urg >> nth=0'); note('Lu par personne' in u and 'Pas lu : Tom' in u and "Pas encore l'appli : Léa, Nina, Paul" in u and 'pour les salariés' in u, f'1. urgent : {u!r}')
    note('<b>à voir</b>' in u, '3. texte piège affiché tel quel'); note('Lu par Xavier' in t.txt('.sem-urg >> nth=1'), '1. urgent lu : par qui')
    p.wait_for_function("[...document.styleSheets].some(s => /semaine\\.css/.test(s.href))")   # la feuille de style arrive à part
    note(p.evaluate('document.documentElement.scrollWidth') <= 390, '1. rien ne dépasse à droite')
    note(p.evaluate("Math.min(...[...document.querySelectorAll('.sem .btn')].map(b => b.getBoundingClientRect().height))") >= 56, '1. boutons de 56 px au moins')
    p.wait_for_timeout(300); p.screenshot(path=str(CAPT / '1_semaine.png'), full_page=True)
    note(p.is_disabled('[data-sem="7"]'), "1. pas de semaine d'après"); p.click('[data-sem="-7"]'); expect(p.locator('.sem-gros')).to_have_text('Aucune mélangeuse notée')
    note('Rien de noté' in t.txt('.sem-jour >> nth=0') and p.is_enabled('[data-sem="7"]'), "1. semaine d'avant, vide"); p.click('[data-sem="7"]'); expect(p.locator('.sem-gros')).to_contain_text('sur 18')
    # « Actualiser » : on reste sur la semaine affichée
    p.click('[data-sem="-7"]'); expect(p.locator('.sem-gros')).to_have_text('Aucune mélangeuse notée'); per = t.txt('.sem-per'); p.click('[data-sem="7"]'); expect(p.locator('.sem-gros')).to_contain_text('sur 18')
    p.evaluate("Object.assign(window, {vraie: Date.now}); Date.now = () => vraie() + 3600000"); t.reprise = 1; p.click('[data-sem="-7"]'); p.click('#bActualiser'); p.wait_for_timeout(600)
    note(t.txt('.sem-per') == per and '1 reprise' in t.txt('.sem-mel'), f"1. « Actualiser » reste sur la semaine affichée ({t.txt('.sem-per')}), avec les nouveaux chiffres")
    p.evaluate("location.hash = 'messages'"); p.wait_for_timeout(200); p.evaluate("location.hash = 'm/semaine'"); expect(p.locator('.sem-gros')).to_contain_text('sur 18'); note(p.is_disabled('[data-sem="7"]'), "1. rouvrir l'écran : la semaine en cours")
    note(not t.err, f'1. aucune erreur {t.err[:2]}')


def attente(T):
    t = T(absentes=('socle.urgents',)); t.ouvrir(); t.p.wait_for_selector('.sem-msg .maj-serveur')
    note('sur 18' in t.txt('.sem-gros'), '2. pas de socle.urgents : carte d\'attente, la semaine marche'); t.p.screenshot(path=str(CAPT / '2_attente.png'), full_page=True)
    note(not t.err, f'2. aucune erreur {t.err[:2]}')
    t = T(absentes=('socle.urgents', 'melangeuse.semaine')); t.ouvrir(); t.p.wait_for_selector('.sem-msg .maj-serveur'); t.p.wait_for_selector('.sem-mel .maj-serveur')
    note(t.p.locator('.mod-erreur').count() == 0 and not t.err, '2. vieux serveur : 2 cartes d\'attente, aucune erreur')


def hors_reseau(T):
    t = T(); t.coupe = True; t.ouvrir(); t.p.wait_for_selector('.sem-mel [data-encore]'); t.coupe = False
    t.p.click('.sem-mel [data-encore]'); t.p.click('.sem-msg [data-encore]'); t.p.wait_for_selector('.sem-gros'); t.p.wait_for_selector('.sem-urg')
    note(not t.err, f'3. sans réseau, puis « Réessayer » : tout revient {t.err[:2]}')


def droits(T):
    t = T(prenom='Xavier', role='salarie', responsable=True); t.ouvrir(); t.p.wait_for_selector('.sem-gros'); note(True, '4. responsable : voit la semaine')
    t = T(prenom='Léa', role='chauffeur', responsable=False); t.ouvrir(); t.p.wait_for_timeout(600)
    note(t.p.locator('.sem').count() == 0 and not any(a.get('action') in ('melangeuse.semaine', 'socle.urgents') for a in t.appels), '4. chauffeur : ni écran, ni appel')


PRET = "async () => { const r = await ARVORIK.modules.melangeuse.pret(ARVORIK.socle.ctx('melangeuse')); if (!r) return null; window.__r = r; return {tournee: r.tournee, sure: r.sure, total: r.total, n: r.aliments.length}; }"


def prete(T):
    t = T(prenom='Léa', role='chauffeur'); t.ouvrir('appli'); p = t.p; r = p.evaluate(PRET)
    note(r == {'tournee': 'VL2', 'sure': False, 'total': 10000, 'n': 7}, f'5. chauffeur du jour : 7 aliments, 10 000 kg, provisoire ({r})')
    p.evaluate('window.__r.ouvrir()'); p.wait_for_selector('#mg-go')
    note('VL2' in t.txt('.mg-tete') and p.locator('.mg-puce.on').inner_text() == 'VL2' and 'Commencer' in t.txt('#mg-go'), f"5. ouvrir() : ce chargement ({t.txt('.mg-tete')!r})")
    t2 = T(prenom='Tom', role='salarie'); t2.ouvrir('appli'); note(t2.p.evaluate(PRET) is None, '5. autre salarié : rien')
    t3 = T(prenom='Léa', role='chauffeur', plan={'date': str(AUJ - datetime.timedelta(days=1))}); t3.ouvrir('appli'); note(t3.p.evaluate(PRET) is None, "5. plan d'hier : rien")
    # le vrai plan du jour gardé sur le téléphone, puis plus de réseau, puis l'appli rouverte
    t4 = T(prenom='Léa', role='chauffeur'); t4.ouvrir('appli'); t4.p.evaluate(PRET); t4.coupe = True; t4.p.reload(); t4.p.wait_for_function("window.ARVORIK && ARVORIK.modules.melangeuse")
    t4.p.wait_for_timeout(500); note(t4.p.evaluate(PRET) is not None, '5. sans réseau, plan du jour gardé : la carte')
    # serveur coupé, plan d'aujourd'hui gardé devenu celui d'hier
    t4.p.evaluate("d => { const k = Object.keys(localStorage).find(x => x.startsWith('arvorik_c1_melangeuse.plan')); localStorage.setItem(k, localStorage.getItem(k).split(d[0]).join(d[1])); }", [str(AUJ), str(AUJ - datetime.timedelta(days=1))])
    t4.p.reload(); t4.p.wait_for_function("window.ARVORIK && ARVORIK.modules.melangeuse"); t4.p.wait_for_timeout(500); note(t4.p.evaluate(PRET) is None, "5. sans réseau, plan d'hier gardé : rien")
    note(not (t.err + t2.err + t3.err + t4.err), f'5. aucune erreur {(t.err + t2.err + t3.err + t4.err)[:2]}')


def demo(nav, base):
    c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); p = c.new_page(); err = []; p.on('pageerror', lambda e: err.append(str(e)))
    p.goto(base + 'index.html?demo=Kevin&modules=melangeuse,semaine#m/semaine'); p.wait_for_selector('.sem-gros'); p.wait_for_selector('.sem-msg .card')
    note(not err and 'cet écran a un problème' not in p.inner_text('.sem').lower(), f"6. démo : {lisse(p.inner_text('.sem-gros'))!r}"); c.close()


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (kevin, attente, hors_reseau, droits, prete):
            ts = []
            def T(**o): ts.append(Tel(nav, base, **o)); return ts[-1]
            try: f(T)
            except Exception as e: note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:160]})'); os.environ.get('DETAIL') and traceback.print_exc()
            for t in ts: t.ctx.close()
        try: demo(nav, base)
        except Exception as e: note(False, f'demo : arrêté ({str(e).splitlines()[0][:160]})')
        nav.close()
    srv.shutdown()
    print(f'semaine_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
