"""v0.6.5 – De bout en bout, les deux moitiés ensemble : VRAIS Api.gs, Refus.gs et Melangeuse.gs (faux Google), VRAI téléphone (390 × 844).
Personnes et ration INVENTÉES.
1. Kevin fait un code → Léa entre avec → elle est le chauffeur du jour → « Ta mélangeuse » (provisoire : refus pas notés) ; elle note les
   refus → « prête » toute seule ; « Commencer » ouvre la page sans rien lancer, « Préparer la mélangeuse » arrive sur « Je charge », mêmes kilos ; préparation qui échoue, sans réseau ; chargement en cours : plus de carte. Tom : pas de carte. Code réutilisé : refusé.
   « La semaine » lit le vrai melangeuse.semaine et le vrai socle.urgents, et se relit sans réseau.
2. Téléphone 0.6.5 + serveur 0.6.4 : le message, le mail, pas de carte, « La semaine » en attente.
3. Téléphone 0.6.4 + serveur 0.6.5 : le plan et le chargement marchent comme avant, pas de carte.
Usage : CHROME=/opt/pw-browsers/chromium python3 tests/entree_prete_playwright.py [dossier des captures]"""
import http.server, io, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, threading, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, Calme
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_captures_prete'); CAPT.mkdir(parents=True, exist_ok=True)
V064 = 'e61ded6'
KEVIN, LEA = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01'
ok, ko = [], []


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


def faux_api(*args):
    p = subprocess.Popen(['node', str(ICI / 'faux_serveur_api.js'), *args], stdout=subprocess.PIPE, text=True, env={**os.environ, 'ARVORIK_MELANGEUSE': '1'})
    return p, 'http://127.0.0.1:%d' % json.loads(p.stdout.readline())['port']


def appel(api, cle, action, **d):
    r = urllib.request.Request(api + '/exec', data=json.dumps({'_cle': cle, 'action': action, **d}).encode(), headers={'Content-Type': 'text/plain'})
    return json.loads(urllib.request.urlopen(r).read())


def code_mail(api, mail): return json.loads(urllib.request.urlopen(api + '/code?mail=' + urllib.parse.quote(mail)).read())['code']


def carte_a_oui(api):
    """lot 2, décision de Kevin : la carte « prête » est coupée par défaut ; ici le réglage est à « oui », comme en 0.7.0"""
    d = {'_cle': 'KEVINTESTANCIENLIEN1', 'action': 'socle.reglage_ecrire', 'cle': 'accueil.carte_prete', 'valeur': 'oui', '_ecriture': True, '_id': 'reglagecarte1'}
    r = json.loads(urllib.request.urlopen(urllib.request.Request(api + '/exec', data=json.dumps(d).encode(), headers={'Content-Type': 'text/plain'})).read())
    assert r.get('ok'), r


def main():
    srv = serveur(); neuf = f'http://127.0.0.1:{srv.server_address[1]}/'
    vieux_dir = tempfile.mkdtemp()
    tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', V064], cwd=ICI.parent, capture_output=True, check=True).stdout)).extractall(vieux_dir)

    class Vieux(Calme):
        def translate_path(self, path):
            self.directory = vieux_dir; return http.server.SimpleHTTPRequestHandler.translate_path(self, path)
    s2 = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Vieux); threading.Thread(target=s2.serve_forever, daemon=True).start()
    vieux = f'http://127.0.0.1:{s2.server_address[1]}/'
    pa, api = faux_api(); pb, api064 = faux_api('v064'); err = []
    carte_a_oui(api)
    try:
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)

            def ouvrir(chemin, a=api, base=neuf, dossier=ICI.parent):
                c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); c.set_default_timeout(15000)
                conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{a}/exec"', (pathlib.Path(dossier) / 'config.js').read_text(encoding='utf8'))   # la vraie liste de modules
                c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf)); c.route('https://**', lambda r: r.abort())
                p = c.new_page(); p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else err.append(str(e)))   # service worker bloqué par le test
                p.goto(base + 'index.html' + chemin); p.wait_for_selector('.view:not(.hide)'); return p

            def entrer(code): p = ouvrir('#accueil'); p.fill('#cxEntree', code); return p
            def dedans(p): p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.socle.ctx('melangeuse').utilisateur.prenom"); return p.evaluate("ARVORIK.socle.ctx('melangeuse').utilisateur.prenom")
            def photo(p, nom): p.wait_for_timeout(300); p.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)
            def sans_carte(p): p.wait_for_timeout(2500); return p.locator('#cartePrete .prete').count() == 0

            def faire_entrer(k, prenom):
                z = f'.adm-pers[data-p="{prenom}"] '; k.click(z + '[data-entrer]'); k.wait_for_selector(z + '.adm-code'); return k.inner_text(z + '.adm-code').strip()

            # 1. tout le chemin, serveur et téléphone 0.6.5
            r = appel(api, KEVIN, 'melangeuse.chauffeur', prenom='Léa', _ecriture=True, _id='c1'); P = appel(api, LEA, 'melangeuse.plan')
            note(r.get('ok') and P['chauffeur'] == 'Léa' and P['prete'] and P['prete']['pour'] == 'Léa' and P['prete']['sure'] is False, f"serveur : Léa chauffeur du jour, prete = {P.get('prete')}")
            T = next(t for t in P['tournees'] if t['id'] == P['prete']['tournee'])
            k = ouvrir(f'?cle={KEVIN}#admin'); k.wait_for_selector('.adm-pers'); code = faire_entrer(k, 'Léa')
            l = entrer(code); qui = dedans(l); l.wait_for_selector('#cartePrete .prete'); t = lisse(l.inner_text('#cartePrete'))
            note(qui == 'Léa' and 'provisoire' in t, 'Léa entre avec le code de Kevin ; refus pas notés : carte « provisoire »')
            note((T.get('titre') or '') != '' and T['titre'] in t, f"la carte dit le titre du chargement ({T['titre']!r})"); photo(l, '1_provisoire')
            x = entrer(code); x.wait_for_selector('#cxMsg .alert.b'); note(x.is_visible('#v-cle') and 'ne marche pas' in x.inner_text('#cxMsg'), 'même code une 2e fois : refusé')
            o = entrer(faire_entrer(k, 'Tom')); note(dedans(o) == 'Tom' and sans_carte(o), 'Tom entre avec son code : pas de carte')
            note(sans_carte(k), 'Kevin : pas de carte')
            note('Les refus ne sont pas encore notés : poids provisoires.' in t, 'la vraie cause : les refus')
            CH = "JSON.parse(localStorage.getItem('arvorik_mel_v03') || 'null')"
            l.click('#preteOuvrir'); l.wait_for_selector('#mg-go'); l.wait_for_timeout(500); note(l.evaluate(CH) is None and l.locator('.prete').count() == 0, 'carte provisoire : « Commencer » ouvre la page, rien ne commence')
            l.goto(neuf + 'index.html?x=2#messages'); l.wait_for_selector('.prete.provisoire')

            # la carte se met à jour, plan de moins de 3 min compris
            def retour(p, minutes=0): p.evaluate("""min => { const v = Date.now, h = x => { Object.defineProperty(document, 'hidden', {value: x, configurable: true}); document.dispatchEvent(new Event('visibilitychange')); };
              h(true); Date.now = () => v() + min * 60000; h(false); Date.now = v; }""", minutes)
            l.evaluate("ARVORIK.socle.api('refus.enregistrer', {lot: 'VL_BREHAND', kgRestant: 300, chauffe: 'non', cas: 1, resteMin: 60, consigne: 'Pousser', _ecriture: true})")
            l.wait_for_selector('.prete:not(.provisoire)'); note(True, 'refus enregistrés sur ce téléphone : la carte passe à « prête » toute seule')
            appel(api, KEVIN, 'melangeuse.chauffeur', prenom='Tom', _ecriture=True, _id='c2'); retour(l); l.wait_for_selector('.prete', state='detached')
            appel(api, KEVIN, 'melangeuse.chauffeur', prenom='Léa', _ecriture=True, _id='c3'); retour(l); l.wait_for_selector('.prete:not(.provisoire)'); note(True, 'retour au premier plan : Kevin a changé le chauffeur, la carte part, puis revient')
            l.route(api + '/**', lambda r: r.abort()); retour(l); l.wait_for_selector('.prete [data-vieux]'); t = lisse(l.inner_text('.prete')); photo(l, '2_pas_a_jour')
            note('pas à jour' in t and 'Total' in t, 'sans réseau : la carte reste et dit « pas à jour »'); l.unroute(api + '/**'); retour(l); l.wait_for_selector('.prete [data-vieux]', state='detached'); note(l.locator('.prete').count() == 1, 'réseau revenu : à jour')
            l.click('#preteFermer'); retour(l, 1); l.wait_for_timeout(1500); n1 = l.locator('.prete').count(); retour(l, 11); l.wait_for_selector('.prete'); note(n1 == 0, '« Plus tard » : elle ne revient qu\'après 10 min')

            # la préparation échoue : la page, avec le message
            l.goto(neuf + 'index.html?x=3#m/melangeuse'); l.click('[data-ajh="1"]'); l.evaluate("location.hash = 'messages'"); retour(l, 11); l.wait_for_selector('.prete')
            def refuse(r):
                if '"melangeuse.vljour"' in (r.request.post_data or ''): return r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'ok': False, 'erreur': 'essai de refus', 'version': '0.6.5'}))
                r.continue_()
            l.route(api + '/**', refuse); l.click('#preteOuvrir'); l.wait_for_selector('#mg-go'); l.wait_for_timeout(1500); note(l.evaluate(CH) is None, 'carte « prête », ajustement en attente : « Commencer » ne lance rien')
            # départ direct (plus utilisé par la carte, mais encore dans le module) : appelé comme la carte le faisait
            l.evaluate("ARVORIK.socle.ctx('melangeuse').aller('melangeuse', {page: 'charger', tournee: %s, direct: true, t: Date.now()})" % json.dumps(appel(api, LEA, 'melangeuse.plan')['prete']['tournee'])); l.wait_for_selector('#mg-msg .mg-note'); t = l.inner_text('#mg-msg')
            note('Ajustement pas enregistré (essai de refus)' in t and l.evaluate(CH) is None and l.is_enabled('#mg-go') and l.evaluate("(() => { const r = document.querySelector('#mg-msg').getBoundingClientRect(); return r.top > 0 && r.bottom < 780; })()"), 'la préparation échoue : la page reste ouverte, avec le message : ' + t); photo(l, '3_echec'); l.unroute(api + '/**')

            # carte sûre : « Commencer » ouvre la page, le chauffeur touche « Préparer » (le plan a pu changer depuis la carte)
            P = appel(api, LEA, 'melangeuse.plan'); note(P['prete']['sure'] is True and P['prete']['cause'] is None, 'serveur : prete.sure = vrai, sans cause'); T = next(t for t in P['tournees'] if t['id'] == P['prete']['tournee'])
            l.goto(neuf + 'index.html?x=4#messages'); l.wait_for_selector('#cartePrete .prete:not(.provisoire)'); t = lisse(l.inner_text('#cartePrete')); photo(l, '4_prete')
            nb, tot = t.count(' kg') - 1, int(re.search(r'Total ([\d ]+) kg', t)[1].replace(' ', ''))
            note('Ta mélangeuse est prête' in t and nb == sum(1 for x in T['lignes'] if (x.get('cible') or 0) > 0), f'carte « prête » : {nb} aliments, {tot} kg')
            l.click('#preteOuvrir'); l.wait_for_selector('#mg-go'); l.wait_for_timeout(4000); photo(l, '5_page')
            note(l.evaluate(CH) is None and l.locator('body.mg-plein').count() == 0, 'carte sûre : « Commencer » ouvre la page, aucun chargement ne démarre (4 s d\'attente)')
            note(l.is_enabled('#mg-go') and lisse(l.inner_text('#mg-go')) == 'Préparer la mélangeuse', 'la page attend le chauffeur : « ' + lisse(l.inner_text('#mg-go')) + ' »')
            l.click('#mg-go'); l.wait_for_function(CH); l.wait_for_selector('body.mg-plein #mg-action'); ch = l.evaluate(CH); photo(l, '5_je_charge')
            note('m/melangeuse' in l.url and l.locator('#mg-go').count() == 0 and l.locator('.prete').count() == 0, '« Préparer la mélangeuse » arrive sur « Je charge » (2 touchers depuis la carte)')
            note(ch['tournee'] == T['id'] and not ch['fini'] and abs(sum((x.get('cible') or 0) for x in ch['t']['lignes']) * ch['facteur'] - tot) < 1, 'ce chargement, les mêmes kilos que la carte')
            note('calculée par l\'appli' in ch['noteRefus'] and ch['facteur'] == 1, 'même enregistrement que « Préparer la mélangeuse » : ' + ch['noteRefus'])
            l.goto(neuf + 'index.html?x=2#messages'); dedans(l); note(sans_carte(l), 'chargement en cours : pas de carte')

            # « La semaine » : vrais melangeuse.semaine et socle.urgents
            appel(api, KEVIN, 'messages.envoyer', _ecriture=True, _id='m1', a='salarie', texte='URGENT : essai inventé')
            appel(api, LEA, 'melangeuse.fin', _ecriture=True, _id='f1', id='CH9', tournee='VL', fin='08:00', debutDistribution='07:50', ration='auto', repartition={'VL_BREHAND': 1}, animauxLots={'VL_BREHAND': 100}, jours=1,
                  lignes=[{'code': 'A902', 'aliment': 'Ensilage de maïs', 'net': 3010, 'ms': 35}], etapes=[])
            k.goto(neuf + 'index.html?x=2#m/semaine'); k.wait_for_selector('.sem-gros'); k.wait_for_selector('.sem-urg')
            m, u = lisse(k.inner_text('.sem-mel')), lisse(k.inner_text('.sem-urg')); note('1 pesée sur 1' in m and 'Léa' in m, 'La semaine : ' + m[:60]); photo(k, '6_semaine')
            note('essai inventé' in u and 'Lu par personne' in u and 'Pas lu : ' in u and 'Tom' in u and 'Léa' in u, 'La semaine, vrai socle.urgents : ' + u)
            k.route(api + '/**', lambda r: r.abort()); k.reload(); k.wait_for_selector('.sem-gros'); k.wait_for_selector('.sem-urg')
            note('1 pesée sur 1' in lisse(k.inner_text('.sem-mel')), 'La semaine se relit sans réseau (LECTURES_GARDEES)')

            # 2. téléphone 0.6.5 + serveur 0.6.4
            appel(api064, KEVIN, 'melangeuse.chauffeur', prenom='Léa', _ecriture=True, _id='c1'); P = appel(api064, LEA, 'melangeuse.plan')
            note(P['version'] == '0.6.4' and P['chauffeur'] == 'Léa' and 'prete' not in P, '(serveur 0.6.4 : plan sans prete)')
            v = ouvrir('#accueil', a=api064); v.fill('#cxEntree', '482913'); v.wait_for_selector('#cxMsg .alert.w')
            note('Le serveur n\'est pas encore à jour, préviens Kevin' in v.inner_text('#cxMsg'), 'serveur 0.6.4 : « Le serveur n\'est pas encore à jour, préviens Kevin »')
            v.fill('#cxMail', 'lea@ferme-test.invalid'); v.click('#cxDemander'); v.wait_for_selector('#cxEtape2:not(.hide)'); v.fill('#cxCode', code_mail(api064, 'lea@ferme-test.invalid'))
            note(dedans(v) == 'Léa', 'serveur 0.6.4 : Léa entre avec le mail'); note(sans_carte(v), 'serveur 0.6.4 : pas de carte, même pour le chauffeur du jour')
            w = ouvrir(f'?cle={KEVIN}#m/semaine', a=api064); w.wait_for_selector('.sem-mel .maj-serveur'); w.wait_for_selector('.sem-msg .maj-serveur'); note(True, 'serveur 0.6.4 : « La semaine » en attente'); photo(w, '7_semaine_attente')

            # 3. téléphone 0.6.4 + serveur 0.6.5 (Léa a une mélangeuse déjà faite : le plan le dit)
            z = ouvrir('#accueil', base=vieux, dossier=vieux_dir); z.fill('#cxMail', 'lea@ferme-test.invalid'); z.click('#cxDemander'); z.wait_for_selector('#cxEtape2:not(.hide)'); z.fill('#cxCode', code_mail(api, 'lea@ferme-test.invalid'))
            note(dedans(z) == 'Léa' and z.evaluate('ARVORIK.socle.version') == '0.6.4', 'téléphone 0.6.4 : le mail marche'); z.wait_for_timeout(1500); note(z.locator('.prete').count() == 0, 'téléphone 0.6.4 : pas de carte')
            z.evaluate("location.hash = 'm/melangeuse'"); z.click('.mg-onglets [data-o=chargement]'); z.wait_for_selector('#mg-go')
            z.on('dialog', lambda d: d.accept()); z.click('#mg-go'); z.wait_for_function("JSON.parse(localStorage.getItem('arvorik_mel_v03') || 'null')"); note(True, 'téléphone 0.6.4 : le chargement commence comme avant')
            note(not err, f'aucune erreur de page {err[:3]}')
            nav.close()
    finally: pa.terminate(); pb.terminate()
    print(f'\nentree_prete_playwright : {len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
