"""Outils communs des tests « santé 2 » du téléphone (lot T) : vrai socle HORS démo, FAUX serveur aux contrats d'ARCH § 2.2 et § 6,
   téléphone 390 × 844. Vaches (98xx), notes et réponses INVENTÉES. Variable CAPTURES = dossier des captures (hors dépôt)."""
import datetime, json, os, pathlib, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sante1_liste_commun import Test, liste, vache, jour, API, RACINE

CAPTURES = os.environ.get('CAPTURES')


def iso(heures=0):
    return (datetime.datetime.now() - datetime.timedelta(hours=heures)).strftime('%Y-%m-%dT%H:%M:00')


def att(ligne, bloc=None, **plus):
    """bloc « attention » d'une vache ; sans bloc = ancien serveur"""
    a = {'v': 1, 'ligne': ligne, 'gravite': None, 'etat': 'liste', 'aggrave': None, 'temperatures_obligatoires': False,
         'diagnostic_obligatoire': False, 'note_possible': True, 'derniere_note': None, 'temperatures': None, 'notes': [], 'retard_h': None}
    if bloc:
        a.update(bloc=bloc, niveau_alerte='a_examiner' if bloc in ('a_examiner', 'a_prelever') else 'a_surveiller',
                 signes=[], explique=[], a_pousser=None, tache=None, nb_signes=0, nb_graves=0)
    a.update(plus)
    return a


class Essai(Test):
    def ouvrir(self, sante, qui='Elise', reponses=None, v6='non', role=None):
        profil = {'utilisateur': {'prenom': qui, 'role': role or ('kevin' if qui == 'Kevin' else 'salarie')}, 'droits': {'kpi': False}, 'personnes': [],
                  'reglages': {'sante.v6.ouvert_pour': v6, 'acces.semaine_test': 'non'}}
        monde = {'sante': sante, 'appels': [], 'absentes': set(),
                 'reponses': dict({'sante.signales': {'signales': []}, 'sante.a_revoir': {'dus': []}, 'veaux.niches': {'veaux': []},
                                   'sante.maj_etat': {}, 'sante.prelevements': {'liste': [], 'rappels': []}}, **(reponses or {}))}

        def api(route):
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); monde['appels'].append(d)
            if a in monde['absentes']: r = {'ok': False, 'erreur': 'Action inconnue : ' + a}
            elif a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a == 'jour': r = {'ok': True, 'utilisateur': profil['utilisateur'], 'taches': [], 'alertes': [], 'reglage': {}, 'sante': monde['sante']}
            else:
                f = monde['reponses'].get(a, {}); r = dict({'ok': True}, **(f(d) if callable(f) else f))
            r['version'] = '0.6.4'
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))

        c = self.nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api)
        c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        p = c.new_page(); p.erreurs = []
        p.on('pageerror', lambda e: p.erreurs.append(str(e)))
        p.goto(self.base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
        p.goto(self.base + 'index.html#m/vaches_voir')
        self.pret(p)
        return c, p, monde

    def appels(self, monde, action):
        return [d for d in monde['appels'] if d.get('action') == action]

    def capture(self, p, nom, plein=False, sur=None):
        if not CAPTURES:
            return
        pathlib.Path(CAPTURES).mkdir(parents=True, exist_ok=True)
        if sur:
            p.locator(sur).first.evaluate('e => e.scrollIntoView({block: "start"})')
        p.wait_for_timeout(250)
        p.screenshot(path=str(pathlib.Path(CAPTURES) / f'devt_{nom}.png'), full_page=plein)

    def large(self, p, quoi):
        self.note(p.evaluate('document.documentElement.scrollWidth') <= 390 and not p.erreurs, f'{quoi} : rien ne dépasse, aucune erreur de page {p.erreurs[:2]}')
