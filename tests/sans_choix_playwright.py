"""Le téléphone n'appelle plus « sante.choix » (test navigateur : vrai socle HORS démo, API imitée, 390 × 844).
   python3 tests/sans_choix_playwright.py [fichier_textes.json]     (facultatif : écrit les textes affichés, pour comparer deux versions)
   Le téléphone de départ garde un ANCIEN choix « validé » (Produit VIEUX), sa dernière réponse et le préchargement appris.
   L'API imitée refuse sante.choix (« Élément introuvable »), comme le serveur réel. Données et produits INVENTÉS.
   Vérifie, santé v6 fermée (salarié) puis ouverte (Kevin) :
     1. à l'ouverture : l'ancien choix est effacé du téléphone, les autres lectures apprises restent ;
     2. préchargement, « Signaler », onglets v0.5, « Veau malade », réouverture : aucun appel sante.choix ;
     3. (SD-3, SD-4) les fiches s'affichent sans produit, dose, rythme ni délai de l'ancienne base, avec la consigne ; ni « Produit VIEUX » ni choix annoncé."""
import json, os, pathlib, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
ok, ko, textes = [], [], {}
CONSIGNE = 'passe par Diagnostic (cartes validées) ou appelle Xavier'
ANCIEN = re.compile(r'Produit [A-Z] \(démo\)|Proposition \d|(dose|rythme) de démonstration|\bDose\b|Rythme|Lait à séparer|x jours', re.I)


def note(c, m):
    (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m)


# réponses inventées : celles du mode démo des modules, plus une fiche « veau » (copie de la fiche de démo TS01)
DONNEES = json.loads(subprocess.run(['node', '-e', '''
global.self = global; require("./modules/sante.js"); const V = require("./modules/veaux.js");
const u = {utilisateur: {prenom: "Kevin", role: "kevin"}}, base = ARVORIK.modules.sante.demo["sante.base"]().base;
base.protocoles_valides.push(Object.assign(JSON.parse(JSON.stringify(base.protocoles_valides.find(p => p.id === "TS01"))), {id: "TSV-TEST", titre: "Veau : fiche de test", population: ["veau"]}));
console.log(JSON.stringify({base, niches: V.demo["veaux.niches"] ? V.demo["veaux.niches"]({}, u) : V.demo.niches({}, u)}));
'''], cwd=RACINE, capture_output=True, text=True, check=True).stdout)
VIEUX = [{'protocole': p, 'etape': f'{n}. x', 'produit_retenu': 'Produit VIEUX', 'produit_secours': '', 'valide_veto': 'oui', 'date': '2026-12-01'}
         for p in ('TS01', 'TS05', 'TSV-TEST') for n in (1, 2, 3)]


def parcours(nav, base, nom, role, v6):
    appels, err = [], []
    reglages = {'sante.v6.ouvert_pour': v6, 'acces.semaine_test': 'non'}
    profil = {'utilisateur': {'prenom': nom, 'role': role}, 'droits': {}, 'reglages': reglages, 'personnes': []}

    def api(route):
        d = json.loads(route.request.post_data or '{}'); a = d.get('action'); appels.append(a)
        if a == 'sante.choix': r = {'ok': False, 'erreur': 'Élément introuvable'}
        elif a == 'socle.demarrer': r = dict(profil, ok=True)
        elif a == 'sante.base': r = {'ok': True, 'version': 't1', 'base': DONNEES['base']}
        elif a == 'veaux.niches': r = dict(DONNEES['niches'], ok=True)
        elif a == 'sante.animal': r = {'ok': True, 'trouve': False}
        else: r = {'ok': True}
        r['version'] = '0.6.1'
        route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))

    c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
    c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
    c.route(API + '**', api)
    c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
    p = c.new_page()
    p.on('pageerror', lambda e: err.append(str(e)))
    # le téléphone tel qu'il était : page neutre de la même adresse, puis les clés
    p.goto(base + 'manifest.webmanifest')
    graines = {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil),
               'arvorik_prechargement': json.dumps({'sante': [{'a': 'sante.choix', 'd': {}}, {'a': 'sante.base', 'd': {'version': ''}}], 'veaux': [{'a': 'sante.choix', 'd': {}}]})}
    if not os.environ.get('SANS_VIEUX'):
        graines['arvorik_sante_choix'] = json.dumps({'source': 'Partie Kevin – v1', 'recu': 1, 'lignes': VIEUX})
        graines['arvorik_c1_sante.choix|[]'] = json.dumps({'t': 1, 'qui': nom, 'r': {'ok': True, 'source': 'Partie Kevin – v1', 'lignes': VIEUX}})
    p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', graines)
    qui = f'{nom}, v6 {"ouverte" if v6 != "non" else "fermée"}'

    p.goto(base + 'index.html#accueil'); p.wait_for_selector('#v-accueil:not(.hide)'); p.wait_for_timeout(4500)     # préchargement : 2,5 s
    restes = p.evaluate("Object.keys(localStorage).filter(k => /sante[._]choix/.test(k))")
    appris = p.evaluate("localStorage.getItem('arvorik_prechargement')")
    note(not restes, f'{qui} : ancien choix effacé à l\'ouverture {restes}')
    note('sante.choix' not in appris and 'sante.base' in appris, f'{qui} : préchargement appris nettoyé, les autres lectures restent')
    note('sante.base' in appels, f'{qui} : le préchargement marche encore (sante.base)')

    # « Signaler » (v0.5)
    if v6 == 'non': p.evaluate("location.hash = 'm/sante'")
    else:
        p.evaluate("ARVORIK.socle.aller('sante', {onglet: 'revoir'})"); p.wait_for_selector('.sante-onglets')
        for o in ('photos', 'signaler'): p.click(f'.sante-onglet[data-o="{o}"]')
    p.wait_for_selector('.sante-pb[data-id="SG07"]')
    p.fill('#sante-num', '3550'); p.click('.sante-pb[data-id="SG07"]'); p.click('[data-act="continuer"]'); p.wait_for_selector('.sante-q')
    for _ in range(12):
        b = p.locator('.sante-q:not(:has([aria-pressed="true"])) .sante-opt[data-j]')
        if not b.count(): break
        b.first.click()
    for i in range(p.locator('.sante-q input[data-cle]').count()):
        p.locator('.sante-q input[data-cle]').nth(i).fill('38,6')
    for i in range(p.locator('.sante-q').count()):      # « Continuer sans photo », avec une raison
        q = p.locator('.sante-q').nth(i)
        if q.locator('.pe-passer').count():
            q.locator('.pe-passer').first.click(); p.wait_for_timeout(100)
            if q.locator('.pe-sans [data-r]:visible').count(): q.locator('.pe-sans [data-r]:visible').first.click()
    p.click('[data-act="voir"]'); p.wait_for_selector('.sante-trait', timeout=8000)
    t = p.inner_text('.sante-trait'); textes[qui + ' / Signaler'] = t
    note(CONSIGNE in t and not ANCIEN.search(t), f'{qui} : « Signaler » : la consigne, sans produit ni dose de l\'ancienne base (SD-3)')
    note('VIEUX' not in t and 'Choix validé' not in t and 'Partie Kevin' not in t, f'{qui} : aucun choix annoncé comme validé ou manquant')

    # « Veau malade »
    p.evaluate("location.hash = 'm/veaux'"); p.wait_for_selector('[data-veau="99143"]')
    p.click('[data-veau="99143"]'); p.wait_for_selector('.vx-fiche'); p.click('[data-a="malade"]')
    p.wait_for_selector('#vxMf option[value="TSV-TEST"]', state='attached')
    p.select_option('#vxMf', 'TSV-TEST'); p.wait_for_selector('.vx-fiche-soin')
    t = p.inner_text('.vx-fiche-soin'); textes[qui + ' / Veau malade'] = t
    note('TSV-TEST' in t and CONSIGNE in t and not ANCIEN.search(t), f'{qui} : « Veau malade » : le nom de la fiche et la consigne, sans produit ni dose (SD-4)')
    note('VIEUX' not in t, f'{qui} : « Veau malade » sans ancien choix')

    p.goto(base + 'index.html?rouvert=1#accueil'); p.wait_for_selector('#v-accueil:not(.hide)'); p.wait_for_timeout(4500)
    n = appels.count('sante.choix')
    note(n == 0, f'{qui} : aucun appel sante.choix ({n} sur {len(appels)} appels)')
    note(not err, f'{qui} : aucune erreur de page {err[:3]}')
    c.close()


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        try: nav = pw.chromium.launch()
        except Exception: nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        parcours(nav, base, 'Kerian', 'salarie', 'non')
        parcours(nav, base, 'Kevin', 'kevin', 'Kevin ; Xavier')
        nav.close()
    if len(sys.argv) > 1: pathlib.Path(sys.argv[1]).write_text(json.dumps(textes, ensure_ascii=False, indent=1), encoding='utf8')
    print(f'{len(ok)} OK, {len(ko)} échec(s)')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
