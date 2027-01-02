"""« Planning mélangeuse » (modules/planning.js), 390 × 844, vrai socle HORS démo, serveur imité, données INVENTÉES.
   CHROME=/opt/pw-browsers/chromium python3 tests/planning_playwright.py [dossier des captures]
   1. Kevin : « Planning prévu » ouvert en premier ; un jour : 1 ou 2, − / + 100, − / + 15 min, un seul « essayer » par rafale,
      avant → après ; « Enregistrer », « C'est changé », « Annuler » ;
   2. « Règles » : nombre par jour, taille, vieille ration, heures ; enregistrer ; règles de départ ;
   3. planning éteint : « Allumer », à confirmer ;
   4. sans réseau : dernière lecture datée, le changement passe par la file ; serveur pas à jour : carte d'attente ;
   5. salarié et chauffeur : pas d'écran ; 6. mode démo."""
import datetime, json, os, pathlib, re, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright, expect

RACINE = pathlib.Path(__file__).resolve().parent.parent
API = 'https://api-test.invalid/exec'
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/planning'); CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []
expect.set_options(timeout=5000)
AUJ = datetime.date.today()


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


def etat(actif=True, change=None, depart=True):
    semaine = []
    for i in range(8):
        d = AUJ + datetime.timedelta(days=i)
        mels = [5400] if i % 2 else [4210, 4210]
        semaine.append({'date': str(d), 'jour': 'x', 'nb': len(mels), 'mels': mels, 'total': sum(mels), 'heure': '08:30', 'vieilleKg': 730, 'vieilleH': 2.5, 'prepaKg': 260 if i % 2 == 0 else 0,
                        'choisi': None, 'faites': 0, 'commande': i == 3})
    if change:
        semaine[change.get('i', 1)].update(change['v'])
    regles = {'actif': actif, 'depuis': '2027-01-01 08:00', 'nb': {str(k): ('1+' if k == 0 else '1' if k % 2 else '2') for k in range(7)}, 'tailleMax': 6000 if actif else None, 'vieillePct': 20 if actif else None,
              'debut': '08:00' if actif else None, 'fin': '10:00' if actif else None,
              'enService': {'nb': {str(k): '1+' for k in range(7)}, 'tailleMax': 7000, 'vieillePct': 40, 'debut': '09:30', 'fin': '11:30'},
              'depart': {'planning.nb_semaine': json.dumps({str(k): '2' for k in range(7)}), 'planning.taille_max_kg': '6500', 'planning.vieille_ration_pct': '12', 'planning.heure_debut': '07:00', 'planning.heure_fin': '09:00'} if depart else None}
    if not actif: regles['nb'] = {str(k): None for k in range(7)}
    return {'ok': True, 'date': str(AUJ), 'regles': regles, 'semaine': semaine, 'conso': {'kgH': 310, 'jours': 6, 'texte': 'mesuré sur 6 jours'},
            'dit': [], 'annulable': None, 'jourKg': 7200}


class Tel:
    def __init__(self, nav, base, prenom='Kevin', role='kevin', actif=True, absent=False):
        self.appels, self.err, self.coupe, self.base, self.actif, self.absent = [], [], False, base, actif, absent
        util = {'prenom': prenom, 'role': role}
        profil = {'utilisateur': util, 'droits': {}, 'reglages': {'acces.semaine_test': 'non'}, 'personnes': []}

        def api(route):
            if self.coupe: return route.abort()
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); self.appels.append(d)
            if a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a.startswith('planning.'):
                if self.absent: r = {'ok': False, 'erreur': 'Action inconnue : ' + a}
                elif a == 'planning.essayer':
                    r = etat(True, {'i': 2, 'v': {'mels': [5900], 'nb': 1, 'total': 5900}}); r['dit'] = ['Phrase inventée : la règle qui gêne.']
                else:
                    if a == 'planning.regle': self.actif = True
                    r = etat(self.actif)
                    if a == 'planning.jour': r = etat(True, {'i': 1, 'v': {'mels': [4100, 4100], 'nb': 2, 'choisi': {'nb': 2, 'kg': None, 'heure': None}}})
            else: r = {'ok': True}
            r['version'] = '0.7.3'
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        c.set_default_timeout(6000)
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        if 'planning+css' not in conf: conf = conf.replace('"semaine+css",', '"semaine+css", "planning+css",')   # avant la fusion
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api); c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        self.p = p = c.new_page(); p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('console', lambda m: self.err.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        p.goto(base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
    def ouvrir(self): self.p.goto(self.base + 'index.html?x=1#m/planning'); self.p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.modules.planning")
    def txt(self, s='.pl'): return lisse(self.p.inner_text(s))
    def de(self, a): return [d for d in self.appels if d.get('action') == a]


def ecran(t, nom):
    p = t.p
    large = p.evaluate('document.documentElement.scrollWidth')
    petits = p.evaluate("[...document.querySelectorAll('.pl button, .pl input')].filter(b => b.offsetParent).map(b => [b.textContent.trim().slice(0, 20), Math.round(b.getBoundingClientRect().height), Math.round(b.getBoundingClientRect().right)]).filter(x => x[1] < 44 || x[2] > 390)")
    note(large <= 390 and not petits, f'{nom} : pas de défilement de côté ({large}), boutons de 44 px au moins {petits}')
    p.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        t = Tel(nav, base); t.ouvrir(); p = t.p
        expect(p.locator('.pl-jour')).to_have_count(8)
        note(p.get_attribute('[data-onglet="prevu"]', 'aria-selected') == 'true', '1. « Planning prévu » ouvert en premier')
        x = t.txt()
        note('Les vaches mangent 310 kg à l\'heure, mesuré sur 6 jours' in x, '1. consommation dite')
        note('2 × 4 210 kg · 8 h 30' in x and 'vieille ration : 730 kg (2 h 30) · box 2 et 3 : 260 kg' in x and 'calculé' in x, '1. la carte d\'un jour')
        note('commande faite dans Préparer' in x, '1. jour commandé signalé')
        ecran(t, 'prevu')
        p.locator('[data-voir]').nth(3).click()
        note('change-la dans Préparer' in t.txt() and p.locator('.pl-regl').count() == 0, '1. un jour commandé ne se change pas')
        p.locator('[data-voir]').nth(1).click()
        p.click('[data-nb="2"]'); p.click('[data-kg="100"]'); p.click('[data-kg="100"]'); p.click('[data-min="-15"]')
        expect(p.locator('.pl-apercu')).to_contain_text('Phrase inventée')
        e = t.de('planning.essayer')
        note(len(e) == 1 and e[0]['nb'] == '2' and e[0]['kg'] == 5600 and e[0]['heure'] == '08:15' and not e[0].get('_ecriture'), f'1. un seul « essayer » par rafale, rien écrit : {len(e)} {e[-1]}')
        note('→' in t.txt('.pl-apercu') and '1 × 5 900 kg' in t.txt('.pl-apercu'), '1. avant → après')
        note('Écran inconnu' not in p.inner_text('body'), '1. aucun bandeau parasite du socle')
        ecran(t, 'jour_ouvert')
        p.click('[data-garder-jour]')
        expect(p.locator('.pl-fait')).to_contain_text('C\'est changé')
        j = t.de('planning.jour')
        note(len(j) == 1 and j[0]['_ecriture'] and j[0]['nb'] == '2' and j[0]['id'] and j[0]['date'] == str(AUJ + datetime.timedelta(days=1)), '1. planning.jour envoyé')
        note('choisi par toi' in t.txt(), '1. « choisi par toi »')
        note(p.locator('.pl-annuler').bounding_box()['height'] >= 56, '1. gros « Annuler »')
        ecran(t, 'change')
        p.click('.pl-annuler'); expect(p.locator('.pl-fait')).to_have_count(0)
        a = t.de('planning.annuler'); note(len(a) == 1 and a[0]['id'] == j[0]['id'] and a[0]['_ecriture'], '1. annuler ce changement')

        p.click('[data-onglet="regles"]')
        expect(p.locator('[data-champ="tailleMax"]')).to_have_value('6000')
        note('soit environ 1 440 kg ou 4 h 50' in t.txt(), '2. la vieille ration en kg et en heures')
        note(p.is_disabled('[data-garder-regles]'), '2. rien à enregistrer tant que rien ne change')
        ecran(t, 'regles')
        p.click('[data-jourregle="2"][data-val="1+"]')
        p.fill('[data-champ="vieillePct"]', '10'); p.locator('[data-champ="vieillePct"]').blur()
        note('soit environ 720 kg ou 2 h 25' in t.txt(), '2. le chiffre suit')
        expect(p.locator('.pl-apercu')).to_contain_text('Phrase inventée')
        e = t.de('planning.essayer')[-1]['cles']
        note(e['planning.nb_semaine']['2'] == '1+' and e['planning.vieille_ration_pct'] == 10, '2. essayer les règles')
        p.click('[data-garder-regles]'); expect(p.locator('.pl-fait')).to_contain_text('C\'est changé')
        r = t.de('planning.regle'); note(len(r) == 1 and r[0]['_ecriture'] and r[0]['cles']['planning.vieille_ration_pct'] == 10 and 'planning.actif' not in r[0]['cles'], '2. planning.regle envoyé')
        p.click('[data-depart]'); expect(p.locator('[data-champ="tailleMax"]')).to_have_value('6500')
        note(p.is_enabled('[data-garder-regles]'), '2. règles de départ proposées, à enregistrer')

        # 4. sans réseau
        t.coupe = True; p.evaluate("location.hash = 'm/melangeuse'"); p.wait_for_timeout(300)
        t.ctx.set_offline(True); p.evaluate("location.hash = 'm/planning'")
        expect(p.locator('.pl')).to_contain_text('Voici la dernière lecture')
        note(p.locator('.pl-jour').count() == 8, '4. sans réseau : la dernière lecture, datée')
        p.locator('[data-voir]').nth(1).click(); p.click('[data-nb="1"]')
        expect(p.locator('.pl-apercu')).to_contain_text('Pas d\'aperçu maintenant')
        p.click('[data-garder-jour]'); expect(p.locator('.pl-fait')).to_contain_text('Gardé sur ce téléphone')
        ecran(t, 'sans_reseau')
        t.coupe = False; n = len(t.de('planning.jour')); t.ctx.set_offline(False)
        p.wait_for_timeout(2500)
        note(len(t.de('planning.jour')) == n + 1, '4. le changement part au retour du réseau')
        note(not [x for x in t.err if 'Failed to load' not in x and 'ERR_INTERNET' not in x], f'aucune erreur de console : {t.err}')

        t2 = Tel(nav, base, actif=False); t2.ouvrir(); p = t2.p
        expect(p.locator('[data-allumer]')).to_be_visible()
        note('n\'est pas encore allumé' in t2.txt() and 'comme avant' in t2.txt(), '3. éteint : dit')
        ecran(t2, 'eteint')
        p.click('[data-allumer]'); expect(p.locator('[data-garder-regles]')).to_be_enabled()
        note(p.input_value('[data-champ="tailleMax"]') == '7000' and not t2.de('planning.regle'), '3. cases remplies avec les valeurs en service, rien écrit avant de confirmer')
        p.click('[data-garder-regles]'); expect(p.locator('.pl-fait')).to_contain_text('C\'est allumé')
        r = t2.de('planning.regle'); note(len(r) == 1 and r[0]['cles']['planning.actif'] == 'oui' and r[0]['cles']['planning.heure_debut'] == '09:30', '3. allumage envoyé')
        note(not t2.err, f'3. aucune erreur de console : {t2.err}')

        t3 = Tel(nav, base, absent=True); t3.ouvrir()
        expect(t3.p.locator('.maj-serveur')).to_be_visible(); note(not t3.err, f'4. serveur pas à jour : carte d\'attente, aucune erreur {t3.err}')

        for prenom, role in (('Léa', 'chauffeur'), ('Paul', 'salarie')):
            t4 = Tel(nav, base, prenom, role); t4.ouvrir(); t4.p.wait_for_timeout(800)
            note(t4.p.locator('.pl').count() == 0 and 'Planning mélangeuse' not in t4.p.inner_text('body') and not [d for d in t4.appels if d.get('action', '').startswith('planning.')], f'5. {role} : ni écran ni appel')

        c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        conf = (RACINE / 'config.js').read_text(encoding='utf8')
        if 'planning+css' not in conf: conf = conf.replace('"semaine+css",', '"semaine+css", "planning+css",')
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        pd = c.new_page(); err = []; pd.on('pageerror', lambda e: err.append(str(e))); pd.on('console', lambda m: err.append(m.text) if m.type == 'error' and 'ERR_' not in m.text else None)
        pd.goto(base + 'index.html?demo=Kevin#m/planning')
        expect(pd.locator('.pl-jour')).to_have_count(8)
        pd.locator('[data-voir]').nth(2).click(); pd.click('[data-nb="2"]'); expect(pd.locator('.pl-apercu')).to_contain_text('→')
        pd.click('[data-garder-jour]'); expect(pd.locator('.pl-fait')).to_contain_text('C\'est changé')
        pd.click('.pl-annuler'); expect(pd.locator('.pl-marque.toi')).to_have_count(0)
        pd.screenshot(path=str(CAPT / 'demo.png'), full_page=True)
        note(not err, f'6. mode démo : changer, annuler, aucune erreur {err}')
        nav.close()


try: main()
except Exception: traceback.print_exc(); ko.append('exception')
print(f'planning_playwright : {len(ok)} OK, {len(ko)} échec(s)')
sys.exit(1 if ko else 0)
