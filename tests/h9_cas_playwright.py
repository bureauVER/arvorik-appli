"""H-9 (tâche 29) : « Cas santé » sur un téléphone 390 × 844, avec le VRAI serveur des cas derrière (tests/h9_serveur.js).
   Vaches inventées (98xx).  flock /tmp/navigateur-0.lock python3 tests/h9_cas_playwright.py"""
import json, re, subprocess
from sante2_commun import Essai, liste, API, RACINE

PETITS = '''() => [...document.querySelectorAll('.sc button, .sc summary')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.textContent)'''


class Cas(Essai):
    def monter(self, nb, qui='Kevin'):
        srv = subprocess.Popen(['node', str(RACINE / 'tests' / 'h9_serveur.js'), str(nb)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

        def dire(d):
            srv.stdin.write(json.dumps(d) + '\n'); srv.stdin.flush()
            return json.loads(srv.stdout.readline())
        profil = {'utilisateur': {'prenom': qui, 'role': 'kevin' if qui == 'Kevin' else 'salarie'}, 'droits': {'kpi': False}, 'personnes': [],
                  'reglages': {'sante.v6.ouvert_pour': 'non', 'acces.semaine_test': 'non', 'sante.v6.direction': 'Xavier'}}
        appels = []

        def api(route):
            d = json.loads(route.request.post_data or '{}'); a = d.get('action', '')
            appels.append(d)
            if a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a == 'jour': r = {'ok': True, 'utilisateur': profil['utilisateur'], 'taches': [], 'alertes': [], 'reglage': {}, 'sante': liste([])}
            elif a.startswith('sante.cas'): r = dire(dict(d, qui=qui[0]))
            else: r = {'ok': True}
            r['version'] = '0.6.4'
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))
        c = self.nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        if '"sante_cas' not in conf:   # la ligne de config.js est ajoutée à la fusion
            conf = conf.replace('"sante_alertes+css"', '"sante_alertes+css", "sante_cas+css"')
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api)
        c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        p = c.new_page(); p.erreurs = []
        p.on('pageerror', lambda e: p.erreurs.append(str(e)))
        p.goto(self.base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
        p.goto(self.base + 'index.html#m/sante_cas')
        return c, p, dire, appels, srv

    def large(self, p, quoi):
        petits = p.evaluate(PETITS)
        self.note(p.evaluate('document.documentElement.scrollWidth') <= 390 and not p.erreurs and not petits, f'{quoi} : rien ne dépasse, boutons de 44 px, aucune erreur {p.erreurs[:2]} {petits[:3]}')


def main():
    T = Cas('h9_cas')
    # semaine vide
    c, p, dire, appels, srv = T.monter(0)
    p.wait_for_selector('.sc-semaine', timeout=15000)
    t = p.locator('.sc').inner_text()
    T.note('Aucun cas cette semaine' in t and 'Aucun.' in t, 'semaine vide')
    T.large(p, 'semaine vide'); T.capture(p, 'h9_vide'); c.close(); srv.kill()
    # 4 cas
    c, p, dire, appels, srv = T.monter(4)
    p.wait_for_selector('.sc-compte', timeout=15000)
    t = p.locator('.sc').inner_text()
    T.note('4 cas, 0 clos' in t and 'Peu de cas' in t and '%' not in t, '4 cas : « peu de cas », aucun pourcentage')
    T.note('0 oui, 0 non, 4 on ne sait pas encore' in t, "l'appli avait raison : compté")
    T.note('Cas mal remplis (4)' in t and 'Il manque : pas vue' in t, 'cas mal remplis avec ce qui manque')
    T.large(p, '4 cas'); c.close(); srv.kill()
    # 9 cas : oui, non, plus tard
    c, p, dire, appels, srv = T.monter(9)
    p.wait_for_selector('.sc-compte', timeout=15000)
    t = p.locator('.sc').inner_text()
    T.note('9 cas, 0 clos' in t and 'Peu de cas : on' not in t and 'Changements proposés (3)' in t, '9 cas, 3 changements')
    T.capture(p, 'h9_semaine'); T.capture(p, 'h9_semaine_entiere', plein=True)
    peu, cinq, med = (p.locator(f'[data-chang="{i}"]') for i in ('C-peu', 'C-cinq', 'C-med'))
    T.note('4 cas' in peu.inner_text() and 'peu de cas' in peu.inner_text() and 'accord du vétérinaire' in med.inner_text() and 'accord du vétérinaire' not in cinq.inner_text(), 'nombre de cas et accord du vétérinaire')
    peu.locator('[data-statut=oui]').click(); p.wait_for_selector('[data-chang="C-peu"] .sc-msg .alert', timeout=10000)
    T.note('Il faut 5 cas' in peu.inner_text(), 'oui refusé à 4 cas, message montré')
    med.locator('[data-statut=oui]').click(); p.wait_for_selector('[data-chang="C-med"] .sc-msg .alert', timeout=10000)
    T.note('il faut l\'accord du vétérinaire' in med.locator('.sc-msg').inner_text(), 'médicament : refusé sans le vétérinaire')
    peu.locator('[data-statut=plus_tard]').click(); p.wait_for_selector('text=Mis à plus tard.', timeout=10000)
    cinq.locator('[data-statut=oui]').click(); p.wait_for_selector('text=Changements proposés (2)', timeout=10000)
    med.locator('[data-accord]').check(); med.locator('[data-statut=non]').click(); p.wait_for_selector('text=Déjà décidés (2)', timeout=10000)
    etats = {l[0].lstrip("'"): l[8] for l in dire({'lire': 'Sante_changements'})[1:]}
    T.note(etats == {'C-peu': 'plus_tard', 'C-cinq': 'oui', 'C-med': 'non'}, f'oui, non, plus tard écrits {etats}')
    # un cas
    p.locator('.sc-mal [data-cas]').first.click(); p.wait_for_selector('.sc-temps', timeout=10000)
    t = p.locator('.sc').inner_text()
    T.note('Mesuré par Horizon' in t and "Pensé par l'appli" in t and "L'appli pensait" in t, 'ligne de temps avec les sources')
    p.locator('.sc-q[data-col="Suite J+3"] [data-valeur=pareil]').click(); p.wait_for_selector('.sc > .sc-msg .alert', timeout=10000)
    T.note('Noté ✓' in p.locator('.sc').inner_text() and 'Noté : pareil' in p.locator('.sc').inner_text(), 'suite à 3 jours en un toucher')
    p.locator('.sc-q[data-col="L\'appli avait raison"] [data-valeur=non]').click(); p.wait_for_selector('.sc-q[data-col="L\'appli avait raison"] .sc-rempli', timeout=10000)
    p.locator('[data-texte="Signe qui aurait dû alerter"]').fill('signe inventé'); p.locator('[data-enr="Signe qui aurait dû alerter"]').click(); p.wait_for_selector('text=signe inventé', timeout=10000)
    T.large(p, 'un cas'); T.capture(p, 'h9_cas'); T.capture(p, 'h9_cas_entier', plein=True)
    # hors réseau : gardé, une seule fois au retour
    avant = len([d for d in appels if d.get('action') == 'sante.cas_completer'])
    c.set_offline(True)
    p.locator('.sc-q[data-col="Suite J+30"] [data-valeur="guérie"]').click(); p.wait_for_selector('text=pas encore parti', timeout=10000)
    c.set_offline(False); p.wait_for_timeout(3000)
    env = [d for d in appels if d.get('action') == 'sante.cas_completer'][avant:]
    T.note(len(env) == 1 and env[0]['valeur'] == 'guérie', f'hors réseau : parti une fois au retour ({len(env)})')
    p.locator('[data-retour]').click(); p.wait_for_selector('.sc-erreur', timeout=10000)
    t = p.locator('.sc').inner_text()
    T.note('1 non' in t and '9 cas, 1 clos' in t and 'signe inventé' in p.locator('.sc-erreur').inner_text(), "l'erreur a sa carte, le cas est clos")
    T.large(p, 'semaine avec une erreur'); T.capture(p, 'h9_erreur', sur='.sc-erreur'); c.close(); srv.kill()
    # salarié : l'écran est fermé
    c, p, dire, appels, srv = T.monter(4, qui='Elise')
    p.wait_for_timeout(2500)
    T.note(p.locator('.sc').count() == 0 and not [d for d in appels if d.get('action') == 'sante.cas_semaine'], 'salarié : pas d\'écran')
    c.close(); srv.kill()
    T.fin()


main()
