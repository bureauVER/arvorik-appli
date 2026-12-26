"""v0.6.5 – Une saisie gardée sur le téléphone ne part que sous le nom de la personne qui l'a faite.
   Vrai Api.gs sur faux Google (tests/faux_serveur_api.js), personnes inventées. Usage : python3 tests/saisies_auteur_playwright.py"""
import json, os, pathlib, subprocess, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(os.environ.get('ARVORIK_CAPT', '/tmp/capt_saisies_auteur')); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN = 'KEVINTESTANCIENLIEN1'
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m); print(('OK   ' if c else 'ECHEC ') + m, flush=True)


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    pa = subprocess.Popen(['node', str(ICI / 'faux_serveur_api.js')], stdout=subprocess.PIPE, text=True)
    api = 'http://127.0.0.1:%d' % json.loads(pa.stdout.readline())['port']
    lire = lambda c: json.loads(urllib.request.urlopen(api + c).read().decode())

    def post(cle, action, d=None):
        return json.loads(urllib.request.urlopen(urllib.request.Request(api + '/exec', json.dumps({**(d or {}), '_cle': cle, 'cle': cle, 'action': action}).encode())).read())

    def recus(): return [(m['de'], m['texte']) for m in post(KEVIN, 'socle.messages')['liste']]

    fautes = []
    try:
        with sync_playwright() as p:
            try: nav = p.chromium.launch()
            except Exception: nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
            ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body='self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.6.8", modules: ["journee+css"], tesseract: "", kevinApiUrl: ""};' % api))
            t = ctx.new_page()
            t.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else fautes.append(str(e)))
            t.goto(base + 'index.html#accueil'); t.wait_for_selector('#v-cle:not(.hide)')

            def entrer(prenom):
                t.fill('#cxEntree', post(KEVIN, 'socle.code_entree', {'prenom': prenom})['code'])
                t.wait_for_function("p => ARVORIK.socle.utilisateur().prenom === p", arg=prenom, timeout=20000); t.wait_for_timeout(1500)

            def entrer_kevin():
                t.fill('#cxMail', 'kevin@ferme-test.invalid'); t.click('#cxDemander'); t.wait_for_selector('#cxEtape2:not(.hide)')
                t.fill('#cxCode', lire('/code?mail=kevin@ferme-test.invalid')['code'])
                t.wait_for_function("ARVORIK.socle.utilisateur().prenom === 'Kevin'", timeout=20000); t.wait_for_timeout(1500)

            def ecrire(texte): return t.evaluate("x => ARVORIK.socle.api('messages.envoyer', {a: 'kevin', texte: x, _ecriture: true})", texte)
            def file(): return t.evaluate("ARVORIK.socle.file().then(f => f.map(x => [x.qui, x.donnees.texte, !!x.refus]))")
            def aller(h): t.evaluate("h => { location.hash = h; }", h); t.wait_for_timeout(700)

            def deconnecter():
                aller('appli'); t.once('dialog', lambda d: d.accept()); t.click('#bDeconnecter'); t.wait_for_selector('#v-cle:not(.hide)'); t.wait_for_timeout(500)

            PHRASE = '3 saisies de Léa attendent : Léa doit se reconnecter sur ce téléphone, ou Kevin les relit.'
            # 1. Léa écrit sans réseau
            entrer('Léa'); aller('messages'); ctx.set_offline(True)
            for i in (1, 2, 3): ecrire(f'Léa {i}')
            note(len(file()) == 3 and '3 en attente' in t.inner_text('#bReseau') and not t.locator('#autresSaisies').count(), 'Léa : 3 saisies en attente, à elle')
            aller('appli'); t.once('dialog', lambda d: d.accept()); t.click('#bDeconnecter'); t.wait_for_selector('#v-cle:not(.hide)'); t.wait_for_timeout(500); ctx.set_offline(False)
            t.evaluate("ARVORIK.socle.viderFile()"); t.wait_for_timeout(500)
            note(PHRASE in t.inner_text('#bandeau') and len(file()) == 3, 'déconnecté : rien ne part, et l\'écran de connexion le dit'); t.screenshot(path=str(CAPT / '01_connexion.png'))

            # 2. Tom prend le téléphone
            entrer('Tom'); t.evaluate("ARVORIK.socle.viderFile()"); t.wait_for_timeout(800)
            note([x[0] for x in file()] == ['Léa'] * 3 and recus() == [], 'Tom connecté : les saisies de Léa ne partent pas')
            note(PHRASE in t.inner_text('#bandeau') and 'en attente d\'envoi' not in t.inner_text('#bandeau'), 'l\'écran de Tom le dit, sans les compter comme les siennes')
            r = ecrire('Tom 1'); t.wait_for_timeout(500)
            note(not r.get('enAttente') and recus() == [('Tom', 'Tom 1')] and len(file()) == 3, 'une saisie de Tom part tout de suite, sous son nom')
            ctx.set_offline(True); ecrire('Tom 2'); ctx.set_offline(False); t.evaluate("ARVORIK.socle.viderFile()"); t.wait_for_timeout(1200)
            note(sorted(recus()) == [('Tom', 'Tom 1'), ('Tom', 'Tom 2')] and len(file()) == 3, 'une saisie de Tom gardée sans réseau part ; celles de Léa restent')
            aller('appli'); z = t.inner_text('#infoFile')
            note(PHRASE in z and 'Saisies en attente d\'envoi : 0' in z and not t.locator('#infoFile details').count() and 'Rien n\'est effacé' in z, '« Cette appli » : le même texte, sans le contenu'); t.screenshot(path=str(CAPT / '02_tom.png'), full_page=True)
            note(t.evaluate("document.documentElement.scrollWidth") <= 390, 'rien ne dépasse en largeur (390)')

            # 3. Kevin les relit
            deconnecter(); entrer_kevin(); t.evaluate("ARVORIK.socle.viderFile()"); t.wait_for_timeout(800); aller('appli')
            note(len(file()) == 3 and len(recus()) == 2, 'Kevin connecté : elles ne partent pas non plus')
            note(t.locator('#infoFile details').count() == 3, 'Kevin voit les 3 saisies'); t.locator('#infoFile details summary').first.click()
            note('Léa 1' in t.locator('#infoFile details').first.inner_text() and '_qui' not in t.inner_text('#infoFile'), 'Kevin peut lire ce qui est écrit'); t.screenshot(path=str(CAPT / '03_kevin.png'), full_page=True)

            # 4. Léa revient
            deconnecter(); entrer('Léa'); t.wait_for_timeout(1500)
            note(file() == [] and sorted(x[1] for x in recus() if x[0] == 'Léa') == ['Léa 1', 'Léa 2', 'Léa 3'], 'Léa se reconnecte : ses 3 saisies partent, sous son nom, une seule fois')
            note(not t.locator('#autresSaisies').count(), 'plus de message')

            # 5. saisie refusée par le serveur, et saisie sans prénom
            t.evaluate("""() => new Promise((res, rej) => { const o = indexedDB.open('arvorik', 1); o.onsuccess = () => { const s = o.result.transaction('file', 'readwrite'); const f = s.objectStore('file');
                f.put({_id: 'x1', action: 'messages.envoyer', donnees: {a: 'kevin', texte: 'Tom refus', _id: 'x1', _ecriture: true}, cree: Date.now(), qui: 'Tom', module: '', refus: {message: 'non', quand: Date.now()}});
                f.put({_id: 'x2', action: 'messages.envoyer', donnees: {a: 'kevin', texte: 'Sans nom', _id: 'x2', _ecriture: true}, cree: Date.now(), qui: '', module: ''});
                s.oncomplete = () => res(1); s.onerror = rej; }; })""")
            t.evaluate("ARVORIK.socle.viderFile()"); t.wait_for_timeout(800); aller('accueil'); aller('appli'); b = t.inner_text('#bandeau')
            note('1 saisie de Tom attend : Tom doit se reconnecter sur ce téléphone, ou Kevin la relit.' in b and '1 saisie sans prénom attend : Kevin la relit.' in b, 'une seule saisie, ou sans prénom : dit aussi')
            note(not t.locator('[data-reessayer], [data-abandon]').count() and len(file()) == 2 and len(recus()) == 5, 'Léa ne peut ni renvoyer ni effacer la saisie refusée de Tom ; rien n\'est parti')
            note(not fautes, 'aucune erreur de page ' + str(fautes[:2]))
            nav.close()
    finally:
        pa.terminate(); srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
