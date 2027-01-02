"""Santé, tâche 27 : le micro et les photos dans le vrai socle (390 × 844), API imitée, numéros INVENTÉS.
   Un module d'essai (h6_banc, servi par le test seul) pose A.santeVocal sur un écran avec le vrai ctx : la file hors réseau est la vraie.
   flock /tmp/navigateur-0.lock python3 tests/h6_vocal_playwright.py"""
import base64, json, os, pathlib, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sante1_liste_commun import Test, API, RACINE

BANC = """window.ARVORIK.modules.h6_banc = {titre: 'Banc micro', roles: ['salarie', 'kevin'], rendre(el, ctx) {
  window.__faits = window.__faits || [];
  el.innerHTML = '<div id="h6v"></div><div id="h6p"></div>';
  const An = {numero: '9801', cat: 'vache', session: 's_essai'};
  ARVORIK.santeVocal.bouton(el.querySelector('#h6v'), {ctx, An, surFaits: F => window.__faits.push(F)});
  ARVORIK.santeVocal.photos(el.querySelector('#h6p'), {ctx, An});
}};"""

# micro imité : window.__dit = la phrase entendue ; window.__micro = 'refus' | 'panne'
MICRO = """(() => { window.SpeechRecognition = window.webkitSpeechRecognition = class {
  start() { setTimeout(() => { if (window.__micro) { this.onerror({error: window.__micro === 'refus' ? 'not-allowed' : 'network'}); }
    else { this.onresult({results: [[{transcript: window.__dit || ''}]]}); } this.onend(); }, 60); }
  stop() {} }; })();"""
SANS_MICRO = "(() => { Object.defineProperty(window, 'SpeechRecognition', {value: undefined}); Object.defineProperty(window, 'webkitSpeechRecognition', {value: undefined}); })();"
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpVxwAAAABJRU5ErkJggg==')

T = Test('h6 vocal')


def telephone(micro=MICRO):
    profil = {'utilisateur': {'prenom': 'Elise', 'role': 'salarie'}, 'droits': {'kpi': False}, 'personnes': [], 'reglages': {'acces.semaine_test': 'non'}}
    monde = {'appels': [], 'panne_photo': False}

    def api(route):
        d = json.loads(route.request.post_data or '{}'); monde['appels'].append(d); a = d.get('action')
        if a == 'socle.demarrer': r = dict(profil, ok=True)
        elif a == 'sante.photo' and monde['panne_photo']: r = {'ok': False, 'erreur': 'Panne inventée.'}
        else: r = {'ok': True}
        r['version'] = '0.7.3'
        route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))

    c = T.nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
    conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
    conf = re.sub(r'modules: \[[^\]]*\]', 'modules: ["sante_vocal+css", "h6_banc"]', conf)
    c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
    c.route('**/modules/h6_banc.js*', lambda r: r.fulfill(content_type='application/javascript', body=BANC))
    c.route(API + '**', api)
    c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
    c.add_init_script(micro)
    p = c.new_page(); p.erreurs = []
    p.on('pageerror', lambda e: p.erreurs.append(str(e)))
    p.goto(T.base + 'manifest.webmanifest')
    p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
    p.goto(T.base + 'index.html#m/h6_banc')
    p.wait_for_selector('#h6p .sv-ph', timeout=20000)
    return c, p, monde


def faits(p): return p.evaluate('window.__faits')
def texte(p, q='#h6v'): return re.sub(r'\s+', ' ', p.inner_text(q))
def appels(m, a): return [d for d in m['appels'] if d.get('action') == a]


def dire(p, phrase):
    p.evaluate('x => { window.__dit = x; window.__micro = ""; }', phrase)
    p.click('#h6v .sv-micro, #h6v .sv-redire')
    p.wait_for_function("() => !/Je t.écoute/.test(document.querySelector('#h6v').innerText) && document.querySelector('#h6v .sv-dit')")


def large(p, quoi):
    petits = p.evaluate("[...document.querySelectorAll('.sv button')].filter(b => b.getBoundingClientRect().height < 44).length")
    T.note(p.evaluate('document.documentElement.scrollWidth') <= 390 and not petits and not p.erreurs, f'{quoi} : 390 px, boutons de 44 px au moins, aucune erreur {p.erreurs[:2]}')


def photo(p, cle):
    with p.expect_file_chooser() as f:
        p.click(f'#h6p [data-k="{cle}"], #h6p .sv-refaire')
    f.value.set_files(files=[{'name': 'essai.png', 'mimeType': 'image/png', 'buffer': PNG}])
    p.wait_for_selector('#h6p .sv-apercu')


# 1. relecture obligatoire, retirer une ligne
c, p, m = telephone()
T.note('Dire ce que tu vois' in texte(p) and not p.query_selector('#h6v textarea'), 'un bouton micro')
dire(p, 'la 9801 boite, pas de fièvre')
t = texte(p)
T.note('Tu as dit : « la 9801 boite, pas de fièvre »' in t and 'Elle boite' in t and 'Pas de fièvre' in t, 'relecture : ce qui est dit et ce qui est compris')
T.note(faits(p) == [], 'rien n\'est donné avant « C\'est juste »')
large(p, 'relecture')
p.click('#h6v .sv-ligne >> text=Pas de fièvre')
T.note('Pas de fièvre »' not in texte(p, '#h6v .sv-liste') and faits(p) == [], 'une ligne se retire d\'un toucher, toujours rien d\'envoyé')
p.click('#h6v .sv-juste')
f = faits(p)
T.note(len(f) == 1 and f[0]['signes'] == {'boite': True} and f[0]['numero'] == '9801', f'« C\'est juste » : une fois, sans la ligne retirée {f}')
T.note('Dire ce que tu vois' in texte(p), 'retour au bouton')
# toutes les lignes retirées : plus de « C'est juste »
dire(p, 'elle tousse'); p.click('#h6v .sv-ligne')
T.note(not p.query_selector('#h6v .sv-juste') and len(faits(p)) == 1, 'tout retiré : rien à valider')
p.click('#h6v .sv-fermer')
# autre numéro
dire(p, 'la 9802 boite')
T.note('Tu parles de la 9801 ou de la 9802 ?' in texte(p) and not p.query_selector('#h6v .sv-liste'), 'autre numéro : on demande, rien de rempli')
large(p, 'question du numéro')
p.click('#h6v .sv-autre')
T.note('Rien n\'est rempli' in texte(p) and len(faits(p)) == 1, 'la 9802 : rien n\'est rempli pour la bête ouverte')
p.click('#h6v .sv-micro') if p.query_selector('#h6v .sv-micro') else None
p.wait_for_selector('#h6v .sv-dit'); p.click('#h6v .sv-ici')
T.note('Elle boite' in texte(p), 'la 9801 : relecture'); p.click('#h6v .sv-fermer')
# pas compris : phrase notée, sans bloquer
dire(p, 'bonjour alors voilà')
p.wait_for_timeout(300)
n = appels(m, 'assistant.noter')
T.note('Je n\'ai pas compris. Redis-le, ou touche les boutons.' in texte(p) and n and n[-1]['intention'] == 'sante', 'pas compris : message, phrase notée')
# signe grave dit à la voix
p.click('#h6v .sv-fermer'); dire(p, 'elle ne respire plus')
T.note('Signe grave. Appelle Xavier ou Kevin maintenant.' in texte(p), 'signe grave montré même sans « compris »')
# écrire au lieu de parler
p.click('#h6v .sv-ecrire'); p.fill('#h6v textarea', 'quartier dur, elle mange'); p.click('#h6v .sv-lire')
T.note('Quartier dur' in texte(p) and 'Elle mange' in texte(p), 'texte écrit : même relecture')
large(p, 'texte écrit')
c.close()

# 2. micro refusé, micro en panne, téléphone sans micro
c, p, m = telephone()
for sorte, mot in (('refus', 'Micro refusé'), ('panne', 'Dictée impossible')):
    p.evaluate('x => { window.__micro = x; }', sorte); p.click('#h6v .sv-micro'); p.wait_for_selector('#h6v .sv-msg:has-text("boutons marchent")')
    T.note(mot in texte(p) and p.query_selector('#h6v .sv-micro') and p.query_selector('#h6v .sv-ecrire') and not p.is_disabled('#h6p [data-k="LAIT"]'), f'micro {sorte} : message court, tout marche')
p.click('#h6v .sv-ecrire'); p.fill('#h6v textarea', 'elle boite'); p.click('#h6v .sv-lire')
T.note('Elle boite' in texte(p), 'après la panne : écrire marche')
large(p, 'micro en panne')
c.close()
c, p, m = telephone(SANS_MICRO)
T.note(p.query_selector('#h6v textarea') and not p.query_selector('#h6v .sv-micro'), 'sans dictée : un champ de texte à la place')
p.fill('#h6v textarea', 'elle tousse'); p.click('#h6v .sv-lire'); p.click('#h6v .sv-juste')
T.note(faits(p)[0]['signes'] == {'tousse': True}, 'sans micro : relecture puis « C\'est juste »')
c.close()

# 3. photos avec réseau
c, p, m = telephone()
T.note('La photo est gardée avec la vache. L\'appli ne fait pas de diagnostic sur une photo.' in texte(p, '#h6p'), 'la phrase sous les boutons')
T.note(all(x in texte(p, '#h6p') for x in ('Lait au bol', 'Pied', 'Bouses')), 'trois boutons de photo')
photo(p, 'LAIT'); p.wait_for_timeout(300)
T.note(not appels(m, 'sante.photo'), 'rien ne part avant « Garder »')
large(p, 'aperçu photo')
photo(p, 'LAIT')
m['appels'].clear(); p.click('#h6p .sv-garder'); p.wait_for_selector('#h6p [data-k="LAIT"]')
p.wait_for_timeout(1500)
l = appels(m, 'sante.photo')
T.note(len(l) == 1 and l[0]['cle'] == 'LAIT' and l[0]['animal'] == '9801' and l[0]['id'] == 's_essai' and l[0]['base64'] and l[0]['type'] == 'image/jpeg' and l[0]['_id'], 'avec réseau : une photo envoyée, avec la vache et la session')
T.note('Lait au bol ✓' in texte(p, '#h6p'), 'le ✓ reste')
large(p, 'photos')
c.close()

# 4. sans réseau
c, p, m = telephone()
c.set_offline(True); p.wait_for_timeout(300)
photo(p, 'PIED'); p.click('#h6p .sv-garder'); p.wait_for_selector('#h6p .sv-msg:has-text("dans le téléphone")')
T.note(not appels(m, 'sante.photo'), 'sans réseau : la photo est gardée dans le téléphone')
p.click('#h6v .sv-micro') if p.query_selector('#h6v .sv-micro') else None
p.wait_for_timeout(300); m['appels'].clear()
p.evaluate('window.__micro = ""'); 
if p.query_selector('#h6v .sv-ecrire'): p.click('#h6v .sv-ecrire')
p.fill('#h6v textarea', 'pied arrière droit gonflé'); p.click('#h6v .sv-lire')
T.note('Pied gonflé' in texte(p) and not appels(m, 'assistant.noter'), 'sans réseau : on comprend quand même')
c.set_offline(False); p.evaluate("window.dispatchEvent(new Event('online'))")
p.wait_for_timeout(3000)
l = appels(m, 'sante.photo')
T.note(len(l) == 1 and l[0]['cle'] == 'PIED', f'réseau revenu : la photo part, une fois ({len(l)})')
c.close()

T.nav.close(); T.pw.stop(); T.srv.shutdown()
print(f'{len(T.ok)} OK, {len(T.ko)} échec(s)')
sys.exit(1 if T.ko else 0)
