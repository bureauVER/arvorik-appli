"""Outils communs des tests « santé 1 : l'appli ne trompe plus » (écran « Bovins à consulter »).
   Vrai socle HORS démo, API imitée, téléphone 390 × 844. Vaches, notes et réponses INVENTÉES.
   Un test change MONDE (liste, réponses, pannes), ouvre le téléphone, puis lit ce qui est écrit."""
import datetime, json, os, pathlib, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
PAS_RECUE = "La liste d'Horizon n'est pas arrivée. On ne sait pas s'il y a des vaches à voir. Préviens Kevin."
GRAVE = 'Signe grave. Appelle Xavier ou Kevin maintenant.'


def jour(n=0):
    return datetime.date.today() + datetime.timedelta(days=n)


def liste(vaches=(), quand=None, **plus):
    """liste santé telle que le serveur l'envoie (santeApi_) ; quand = « AAAA-MM-JJTHH:MM:00 », ce matin 0 h 32 par défaut"""
    return dict({'genere': quand or f'{jour()}T00:32:00', 'passage': '5h', 'probleme': '', 'rappels': [], 'laitSepare': [], 'suivi': [], 'vaches': list(vaches)}, **plus)


def vache(numero, **plus):
    return dict({'numero': numero, 'nom': '', 'categorie': 'vache en lactation', 'lactation': 2, 'jours': 120, 'robot': '101', 'niveau': 20,
                 'changement': '', 'criteres': [], 'pourquoi': ['Lait en baisse'], 'traitement': None}, **plus)


class Test:
    def __init__(self, nom):
        self.nom, self.ok, self.ko = nom, [], []
        self.srv = serveur(); self.base = f'http://127.0.0.1:{self.srv.server_address[1]}/'
        self.pw = sync_playwright().start()
        chrome = os.environ.get('CHROME')
        self.nav = self.pw.chromium.launch(**({'executable_path': chrome} if chrome else {}))

    def note(self, c, m):
        (self.ok if c else self.ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)

    def telephone(self, sante, reponses=None, pannes=(), v6='non', heure=None, avant=None, role='salarie'):
        """ouvre l'appli sur un téléphone déjà connu ; reponses = {action: dict ou fonction(donnees)} ; pannes = actions en erreur ;
           (droit « kpi » coupé : depuis la 0.7, l'accueil ne montre les tuiles qu'aux personnes sans les chiffres ; on lit ces tuiles)
           heure = « HH:MM » : heure du téléphone, aujourd'hui ; avant(contexte) : réglages de plus avant l'ouverture"""
        profil = {'utilisateur': {'prenom': 'Elise', 'role': role}, 'droits': {'kpi': False}, 'personnes': [],
                  'reglages': {'sante.v6.ouvert_pour': v6, 'acces.semaine_test': 'non'}}
        monde = {'sante': sante, 'pannes': set(pannes), 'appels': [],
                 'reponses': dict({'sante.signales': {'signales': []}, 'sante.a_revoir': {'dus': []}, 'veaux.niches': {'veaux': []}}, **(reponses or {}))}

        def api(route):
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); monde['appels'].append(d)
            if a in monde['pannes']: r = {'ok': False, 'erreur': 'Panne inventée'}
            elif a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a == 'jour': r = {'ok': True, 'utilisateur': profil['utilisateur'], 'taches': [], 'alertes': [], 'reglage': {}, 'sante': monde['sante']}
            else:
                f = monde['reponses'].get(a, {}); r = dict({'ok': True}, **(f(d) if callable(f) else f))
            r['version'] = '0.7.0'
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))

        c = self.nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api)
        c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        if avant: avant(c)
        p = c.new_page(); p.erreurs = []
        if heure: self.horloge(p, heure)
        p.on('pageerror', lambda e: p.erreurs.append(str(e)))
        p.goto(self.base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
        p.goto(self.base + 'index.html#m/vaches_voir')
        self.pret(p)
        return c, p, monde

    def horloge(self, p, heure, jours=0):
        p.clock.set_fixed_time(datetime.datetime.combine(jour(jours), datetime.time.fromisoformat(heure)))

    def pret(self, p):
        p.wait_for_function("(() => { const e = document.querySelector('#v-module:not(.hide)'); return e && /Bovins à consulter/.test(e.innerText) && !/Chargement/.test(e.innerText); })()", timeout=20000)
        p.wait_for_timeout(500)

    def rouvrir(self, p):
        """quitte l'écran puis y revient, comme la personne"""
        p.evaluate("location.hash = 'messages'"); p.wait_for_timeout(400)
        p.evaluate("location.hash = 'm/vaches_voir'"); self.pret(p)

    def texte(self, p):
        return re.sub(r'\s+', ' ', p.inner_text('#v-module'))

    def tuile(self, p):
        """(texte, classes) de la tuile de l'accueil"""
        p.evaluate("location.hash = 'accueil'")
        p.wait_for_selector('#tuilesAccueil [data-aller="vaches_voir"]', timeout=15000); p.wait_for_timeout(300)
        t = p.locator('#tuilesAccueil [data-aller="vaches_voir"]')
        return re.sub(r'\s+', ' ', t.inner_text()), t.get_attribute('class')

    def vert(self, p):
        return p.locator('#v-module .alert.o').count()

    def propre(self, p, quoi):
        self.note(p.evaluate('document.documentElement.scrollWidth') <= 390 and not p.erreurs, f'{quoi} : rien ne dépasse, aucune erreur de page {p.erreurs[:2]}')

    def fin(self):
        self.nav.close(); self.pw.stop(); self.srv.shutdown()
        print(f'{self.nom} : {len(self.ok)} OK, {len(self.ko)} ECHEC'); sys.exit(1 if self.ko else 0)
