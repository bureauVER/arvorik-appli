"""Test headless du chemin « vraie API » (sans démo) avec une API simulée.
L'adresse script.google.com de config.js est interceptée : on vérifie l'envoi des actions (POST texte JSON + cle),
socle.demarrer, la file hors réseau (IndexedDB) et son renvoi avec le même _id, le repli si l'API est encore en v0.2.
Usage : python3 tests/test_api_reelle.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

JOUR = {'utilisateur': {'prenom': 'Matteo', 'role': 'chauffeur', 'melangeuse': True}, 'reglage': {}, 'pesee': {'melangeuses': []},
        'ration': [], 'alertes': [], 'taches': [{'id': 'refus', 'libelle': 'Refus de tous les lots', 'detail': '', 'vue': 'refus', 'fait': None}], 'refus': None, 'sante': {'vaches': []}}


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    ok, ko = [], []
    def note(c, m):
        (ok if c else ko).append(m); print(('OK   ' if c else 'ECHEC ') + m)
    recus = []
    mode = {'v02': False}

    def api(route):
        req = route.request
        try: b = json.loads(req.post_data or '{}')
        except Exception: b = {}
        recus.append(b)
        a = b.get('action')
        if b.get('cle') != 'CLETEST':
            r = {'ok': False, 'erreur': 'Lien personnel inconnu ou désactivé. Demande ton lien à Kevin.'}
        elif mode['v02'] and '.' in (a or ''):
            r = {'ok': False, 'erreur': 'Action inconnue : ' + a}
        elif a == 'socle.demarrer':
            r = {'ok': True, 'utilisateur': {'prenom': 'Matteo', 'role': 'chauffeur'}, 'droits': {}, 'reglages': {'photos.mode': 'oui'},
                 'personnes': [{'prenom': 'Kevin', 'role': 'kevin'}, {'prenom': 'Matteo', 'role': 'chauffeur'}], 'messages': {'liste': [], 'nonLus': 0}}
        elif a == 'socle.messages':
            r = {'ok': True, 'liste': [{'id': 'x1', 'de': 'Kevin', 'a': 'Matteo', 'texte': 'Charge à 10 h', 'lien': '', 'quand': '06/12 08:00', 'lu': False}], 'nonLus': 1}
        else:
            r = dict(JOUR, ok=True)
        r['version'] = '0.3.0'
        route.fulfill(status=200, content_type='application/json', body=json.dumps(r))

    with sync_playwright() as p:
        try: nav = p.chromium.launch()
        except Exception: nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        ctx = nav.new_context(viewport={'width': 390, 'height': 844})
        ctx.route('https://script.google.com/**', api)
        # modules des autres branches pas encore fusionnés : fichiers vides (le socle doit marcher sans eux)
        ctx.route('**/modules/*.js', lambda r: r.fulfill(content_type='application/javascript', body='/* module pas encore installé */'))
        ctx.route('**/modules/*.css', lambda r: r.fulfill(content_type='text/css', body='/* */'))
        page = ctx.new_page()
        console = []
        page.on('console', lambda m: console.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: console.append(str(e)))

        page.goto(base + 'index.html?cle=CLETEST')
        page.wait_for_selector('#v-accueil:not(.hide)', timeout=10000); page.wait_for_timeout(500)
        note('Bonjour Matteo' in page.inner_text('#bonjour'), 'vraie API : socle.demarrer → Bonjour Matteo')
        note('cle=' not in page.url, 'la clé est retirée de l\'adresse')
        note(page.evaluate("localStorage.getItem('arvorik_cle')") == 'CLETEST', 'la clé est gardée sur le téléphone')
        note(all(b.get('cle') == 'CLETEST' for b in recus), f'{len(recus)} appel(s), tous avec la clé')
        note(page.evaluate("ARVORIK.socle.reglage('photos.mode', 'presque')") == 'oui', 'réglages lus depuis l\'API')
        prof = page.evaluate("localStorage.getItem('arvorik_profil')")
        note(prof and 'Matteo' in prof and '€' not in prof, 'profil gardé pour démarrer sans réseau (sans chiffres)')
        # file hors réseau → renvoi avec le même _id
        # (l'écran Refus v0.2 est retiré en v0.3 : on teste la file avec un message, écriture du socle)
        page.evaluate("location.hash = 'messages'"); page.wait_for_selector('#msgTexte', timeout=5000); page.wait_for_timeout(300)
        ctx.set_offline(True)
        page.fill('#msgTexte', 'Test hors réseau'); page.click('#bMsgEnvoyer'); page.wait_for_timeout(400)
        note('partira au retour du réseau' in page.inner_text('main') and '1 en attente' in page.inner_text('#bandeau'), 'hors réseau : message gardé, « 1 en attente »')
        idb = page.evaluate("ARVORIK.socle.file().then(l => l.map(x => x.action + ':' + x._id))")
        note(len(idb) == 1 and idb[0].startswith('messages.envoyer:'), f'IndexedDB : {idb}')
        n0 = len(recus)
        ctx.set_offline(False); page.wait_for_timeout(1500)
        envoyes = [b for b in recus[n0:] if b.get('action') == 'messages.envoyer']
        note(len(envoyes) == 1 and envoyes[0].get('_id') == idb[0].split(':')[1] and envoyes[0].get('_ecriture') is True, 'retour du réseau : renvoyé une fois, même _id (anti-doublon côté API)')
        note(page.evaluate('ARVORIK.socle.enAttente()') == 0, 'file vide')
        # redémarrage sans réseau : l'appli s'ouvre avec le profil gardé
        ctx.set_offline(True)
        page.goto(base + 'index.html#accueil'); page.wait_for_timeout(1500)
        note('Bonjour Matteo' in page.inner_text('#bonjour'), 'redémarrage sans réseau : profil gardé, appli utilisable')
        ctx.set_offline(False)
        # API encore en v0.2 : repli sur « jour »
        mode['v02'] = True
        page.evaluate("localStorage.removeItem('arvorik_profil')")
        page.goto(base + 'index.html#accueil'); page.wait_for_selector('#v-accueil:not(.hide)', timeout=10000); page.wait_for_timeout(500)
        note('Bonjour Matteo' in page.inner_text('#bonjour'), 'API v0.2 : repli sur l\'action jour, écrans v0.2 utilisables')
        # lien refusé → écran du lien
        page.evaluate("localStorage.setItem('arvorik_cle', 'MAUVAISE')"); mode['v02'] = False
        page.reload(); page.wait_for_timeout(1000)
        note(page.is_visible('#v-cle'), 'lien refusé : retour à l\'écran du lien')
        nav.close()
    srv.shutdown()
    # les erreurs « Failed to load resource » attendues : aucune (API simulée) ; on n'accepte rien d'autre
    note(not console, 'aucune erreur console' + ('' if not console else ' : ' + ' | '.join(console[:5])))
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
