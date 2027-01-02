"""APPLI-18, tâche 25 : l'écran APPELER, l'avis du vétérinaire et la réponse de Kevin, dans un téléphone 390 × 844.
   Vrai socle HORS démo, API imitée. Vaches, personnes, produits et « numéros » INVENTÉS. Variable CAPTURES = captures (hors dépôt)."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sante1_liste_commun import Test, API, RACINE

CAPTURES = os.environ.get('CAPTURES')
REGLAGES = {'sante.v6.ouvert_pour': 'non', 'acces.semaine_test': 'non', 'sante.tel.kevin': '1111', 'sante.tel.xavier': '2222', 'sante.tel.clinique': '3333', 'sante.v6.direction': 'Xavier'}
AN = {'numero': '9801', 'cat': 'vache', 'session': 's1', 'case': '', 'animal': {'jours_lactation': 120, 'lactation': 2, 'gestante': False, 'inseminee': False},
      'mesures': {'temperature_rectale': 39.8, 'temperature_vaginale': 39.7}, 'vu': [{'q': 'Premiers jets ?', 'r': "comme de l'eau"}],
      'donnes': [{'produit': 'Zorbalin', 'date': '2026-12-30', 'dose': '70 mL', 'voie': 'muscle'}, {'produit': 'Zorbalin', 'date': '2026-12-31', 'dose': '70 mL', 'voie': 'muscle'}],
      'aimants': [], 'prediag': 'mammite', 'moi': 'Elise'}
RES = {'reponse': 'APPELER', 'raison': 'Quartier dur.', 'urgent': False, 'direct': False, 'carte': None}
appel = lambda **plus: dict({'id': 'apSRV', 'animal': '9801', 'categorie': 'vache', 'raison': 'Quartier dur.', 'urgent': False, 'direct': False, 'ouvert_le': '2027-01-05T07:10:00', 'par': 'Elise',
                             'etat': 'ouvert', 'depuis_sans_reponse': '', 'reponse': '', 'avis': None, 'manque': [], 'fiche': 'Vache 9801, 120 jours de lait.'}, **plus)


class Essai(Test):
    def ouvrir(self, qui='Elise', role='salarie', appels=(), hash='m/sante_appel', absentes=()):
        profil = {'utilisateur': {'prenom': qui, 'role': role}, 'droits': {}, 'personnes': [], 'reglages': REGLAGES}
        monde = {'appels': [], 'liste': list(appels), 'coupe': False}

        def api(route):
            if monde['coupe']: return route.abort()
            d = json.loads(route.request.post_data or '{}'); a = d.get('action'); monde['appels'].append(d)
            if a in absentes: r = {'ok': False, 'erreur': 'Action inconnue : ' + a}
            elif a == 'socle.demarrer': r = dict(profil, ok=True)
            elif a == 'sante.appels': r = {'ok': True, 'appels': [x for x in monde['liste'] if not d.get('id') or x['id'] == d['id']]}
            elif a == 'sante.appel_ouvrir': r = {'ok': True, 'enregistre': True, 'id': d['id'], 'prevenus': ['Kevin', 'Xavier']}
            else: r = {'ok': True, 'enregistre': True}
            r['version'] = '0.7.3'
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))

        c = self.nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        if 'sante_appel' not in conf: conf = conf.replace('"sante6+css",', '"sante6+css", "sante_appel+css",')
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api)
        c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        # faux micro : rend la phrase posée dans window.DIT
        c.add_init_script("""window.SpeechRecognition = window.webkitSpeechRecognition = function () { const r = this;
            r.start = () => setTimeout(() => { r.onresult && r.onresult({results: [[{transcript: window.DIT || ''}]]}); r.onend && r.onend(); }, 50); r.stop = () => {}; };""")
        p = c.new_page(); p.erreurs = []
        p.clock.install()
        p.on('pageerror', lambda e: p.erreurs.append(str(e)))
        p.goto(self.base + 'manifest.webmanifest')
        p.evaluate('g => Object.entries(g).forEach(([k, v]) => localStorage.setItem(k, v))', {'arvorik_jeton': 'ap_test', 'arvorik_profil': json.dumps(profil)})
        p.goto(self.base + 'index.html#' + hash)
        p.wait_for_function("window.ARVORIK && ARVORIK.santeAppel && document.querySelector('#v-module section .sapp')", timeout=30000)
        return c, p, monde

    def appeler(self, p, res=None, an=None, traiter=True):
        """comme un écran santé : A.santeAppel.ouvrir(el, {An, Res}, o)"""
        p.evaluate("""([an, res, traiter]) => { const el = document.querySelector('#v-module section'); window.FAIT = [];
            ARVORIK.santeAppel.ouvrir(el, {An: an, Res: res}, {ctx: ARVORIK.socle.ctx('sante_appel'), retour: () => FAIT.push('retour'), fini: () => FAIT.push('fini'),
              traiter: traiter ? () => FAIT.push('traiter') : null}); }""", [an or AN, res or RES, traiter])
        p.wait_for_selector('.sapp-fiche')
        p.wait_for_timeout(300)

    def texte(self, p):
        return re.sub(r'\s+', ' ', p.inner_text('#v-module'))

    def boutons(self, p):
        return [re.sub(r'\s+', ' ', t).strip() for t in p.locator('.sapp-tels > *').all_inner_texts()]

    def envois(self, m, action):
        return [d for d in m['appels'] if d.get('action') == action]

    def large(self, p, quoi):
        trop = p.evaluate("document.documentElement.scrollWidth")
        petits = p.evaluate("""[...document.querySelectorAll('#v-module .sapp button, #v-module .sapp a, #v-module .sapp input:not([type=checkbox]), #v-module .sapp select')]
            .filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => e.outerHTML.slice(0, 80))""")
        self.note(trop <= 390 and not petits and not p.erreurs, f'{quoi} : 390 px sans défilement de côté ({trop}), boutons ≥ 44 px {petits[:2]}, aucune erreur {p.erreurs[:2]}')

    def capture(self, p, nom):
        if CAPTURES:
            os.makedirs(CAPTURES, exist_ok=True); p.screenshot(path=os.path.join(CAPTURES, f'h4_{nom}.png'), full_page=True)


t = Essai('h4_appel')
# 1. le salarié appelle ; compte de 30 minutes gardé après rechargement
c, p, m = t.ouvrir()
t.appeler(p)
x = t.texte(p)
o = t.envois(m, 'sante.appel_ouvrir')
t.note(len(o) == 1 and o[0]['_id'] == o[0]['id'] and o[0]['animal'] == '9801' and 'Vache 9801' in o[0]['fiche'], 'appel_ouvrir envoyé une fois, avec la fiche et son identifiant')
t.note('Kevin et Xavier sont prévenus.' in x, 'l\'écran dit qui est prévenu')
t.note(t.boutons(p) == ['☎ Kevin', '☎ Xavier'] and p.get_attribute('a[data-qui="Kevin"]', 'href') == 'tel:1111', f'Kevin puis Xavier, pas la clinique avant 30 min {t.boutons(p)}')
for bout in ['120 jours de lait, 2e lactation.', 'Gestation : pas pleine.', 'On pense à : mammite.', "comme de l'eau", '39,8 °C (rectale), 39,7 °C (vaginale).',
             'Zorbalin 70 mL dans le muscle le 30/12 et le 31/12.', 'Aimant : aucun noté.']:
    t.note(bout in x, 'quoi dire : ' + bout)
t.large(p, 'écran APPELER'); t.capture(p, '1_appeler')
p.evaluate("document.addEventListener('click', e => { if (e.target.closest('a[href^=tel]')) e.preventDefault(); })")
p.click('a[data-qui="Kevin"]'); p.click('a[data-qui="Kevin"]'); p.wait_for_timeout(300)
ev = t.envois(m, 'sante.appel_evenement')
t.note(len([d for d in ev if d['evenement'] == 'appele']) == 1, 'Kevin touché deux fois : une seule ligne « appele »')
p.click('[data-a="sans_reponse"]')
p.clock.fast_forward('12:00'); p.wait_for_timeout(300)
t.note('Pas de réponse depuis 12 min. À 30 min : la clinique.' in t.texte(p), 'compte : 12 min')
p.click('[data-a="sans_reponse"]'); p.wait_for_timeout(200)
t.note('depuis 12 min' in t.texte(p) and len([d for d in t.envois(m, 'sante.appel_evenement') if d['evenement'] == 'pas_de_reponse']) == 1, 'un 2e toucher ne relance pas le compte')
p.reload(); p.wait_for_function("window.ARVORIK && ARVORIK.santeAppel && document.querySelector('#v-module section .sapp')")
t.appeler(p)
t.note('depuis 12 min' in t.texte(p) and len(t.envois(m, 'sante.appel_ouvrir')) == 1, 'appli rechargée : le compte continue, pas de 2e appel')
p.clock.fast_forward('19:00'); p.wait_for_timeout(500)
t.note(t.boutons(p) == ['☎ Appeler la clinique', '☎ Kevin', '☎ Xavier'] and 'sapp-rouge' in p.get_attribute('a[data-qui="clinique"]', 'class'), f'après 30 min : la clinique d\'abord, en rouge {t.boutons(p)}')
t.large(p, 'après 30 min'); t.capture(p, '2_clinique')
# 2. avis au micro : doses et délais en rouge
p.click('[data-a="avis"]')
p.evaluate("window.DIT = 'continuer Zorbalin et Calmexine'")
p.click('[data-a="micro"]'); p.wait_for_selector('[data-a="enregistrer"]'); p.wait_for_timeout(300)
x = t.texte(p)
t.note(x.count('Redemande la dose') == 2 and x.count('Redemande le délai de lait') == 2 and x.count('Redemande le délai de viande') == 2, 'doses et délais manquants en rouge')
t.note('Dernière dose : 70 mL le 31/12. C\'est la même ?' in x and p.input_value('[data-l="0"][data-k="dose"]') == '', 'l\'ancienne dose est montrée à côté, pas recopiée')
t.note('Garde le lait séparé jusqu\'à ce qu\'on sache.' in x and 'Cet avis est pour la 9801 seulement.' in x, 'lait séparé ; « pour la 9801 seulement »')
t.note(not t.envois(m, 'sante.appel_avis'), 'rien enregistré avant la relecture')
t.large(p, 'relecture'); t.capture(p, '3_relire')
p.click('[data-a="oui"][data-l="0"]'); p.wait_for_timeout(200)
t.note(p.input_value('[data-l="0"][data-k="dose"]') == '70' and p.input_value('[data-l="0"][data-k="unite"]') == 'mL', '« Oui » : la personne reprend la dose')
p.select_option('[data-l="0"][data-k="voie"]', 'veine'); p.wait_for_timeout(200)
t.note('En veine : pas par un salarié.' in t.texte(p), 'veine : dit tout de suite')
p.fill('[data-l="1"][data-k="dose"]', '12,5')
p.reload(); p.wait_for_function("window.ARVORIK && ARVORIK.santeAppel && document.querySelector('#v-module section .sapp')")
t.appeler(p); p.click('[data-a="avis"]'); p.wait_for_selector('[data-a="enregistrer"]')
t.note(p.input_value('[data-l="1"][data-k="dose"]') == '12,5', 'rechargé avant d\'enregistrer : le brouillon est là')
p.click('[data-a="enregistrer"]'); p.wait_for_selector('#sappHorizon'); x = t.texte(p)
av = t.envois(m, 'sante.appel_avis')
t.note(len(av) == 1 and av[0]['animal'] == '9801' and av[0]['avis']['lignes'][1]['dose'] == 12.5 and av[0]['avis']['lignes'][1]['delai_lait_j'] is None, 'avis envoyé ; inconnu = null')
t.note('L\'appel reste ouvert. La 9801 reste dans « À voir ».' in x and 'Saisis-le aussi dans Horizon.' in x, 'incomplet : reste ouvert ; Horizon')
p.check('#sappHorizon'); p.wait_for_timeout(300)
t.note([d['evenement'] for d in t.envois(m, 'sante.appel_evenement')].count('horizon_saisi') == 1, 'case Horizon → horizon_saisi')
t.large(p, 'avis enregistré'); t.capture(p, '4_enregistre')
c.close()
# 3. la réponse notée par le salarié, puis Traiter
c, p, m = t.ouvrir()
t.appeler(p)
p.click('[data-a="repondu"]'); p.click('[data-a="qui"][data-qui="Xavier"]'); t.large(p, 'la réponse'); p.click('[data-rep="traiter"]'); p.wait_for_timeout(500)
ev = t.envois(m, 'sante.appel_evenement')
t.note(any(d['evenement'] == 'reponse' and d['reponse'] == 'traiter' and d['dit_par'] == 'Xavier' for d in ev) and p.evaluate('FAIT') == ['traiter'], 'Traiter : noté avec le prénom, la carte s\'ouvre')
c.close()
# 4. direct, urgent, direction, sans o.traiter
c, p, m = t.ouvrir()
t.appeler(p, dict(RES, direct=True, raison='Caillette.'))
t.note(t.boutons(p) == ['☎ La clinique', '☎ Kevin', '☎ Xavier'] and 'Appelle le vétérinaire directement.' in t.texte(p), f'direct : la clinique en premier {t.boutons(p)}')
t.appeler(p, dict(RES, urgent=True, raison='Couchée.'), traiter=False)
t.note(t.boutons(p) == ['☎ Kevin', '☎ Xavier', '☎ La clinique'], f'urgent : la clinique tout de suite, sous Kevin et Xavier {t.boutons(p)}')
p.click('[data-a="repondu"]'); t.note(p.locator('[data-rep="traiter"]').count() == 0, 'sans o.traiter : pas de bouton Traiter')
c.close()
c, p, m = t.ouvrir('Xavier')
t.appeler(p)
t.note(t.boutons(p) == ['☎ Kevin', '☎ La clinique'], f'Xavier appelle : Kevin puis la clinique {t.boutons(p)}')
c.close()
# 5. sans réseau : rien ne se perd
c, p, m = t.ouvrir()
m['coupe'] = True; c.set_offline(True)
t.appeler(p, dict(RES, raison='Sans réseau.'))
t.note('Pas de réseau : appelle. Le message partira plus tard.' in t.texte(p), 'sans réseau : dit, et les téléphones restent')
p.click('[data-a="avis"]'); p.fill('#sappTexte', 'Calmexine 5 mL dans le muscle une seule fois, pas de délai de lait ni de viande'); p.click('[data-a="lire"]')
p.wait_for_selector('[data-a="enregistrer"]'); p.click('[data-a="enregistrer"]'); p.wait_for_selector('#sappHorizon')
t.note('Gardé sur le téléphone' in t.texte(p), 'avis gardé sans réseau')
m['coupe'] = False; c.set_offline(False); p.evaluate('ARVORIK.socle.viderFile()'); p.wait_for_timeout(2500)
a = [d['action'] for d in m['appels'] if d.get('action', '').startswith('sante.appel')]
t.note(a.count('sante.appel_ouvrir') == 1 and a.count('sante.appel_avis') == 1 and a.index('sante.appel_ouvrir') < a.index('sante.appel_avis'), f'au retour : l\'appel puis l\'avis, une fois chacun {a}')
c.close()
# 6. Kevin répond depuis sa notification
c, p, m = t.ouvrir('Kevin', 'kevin', appels=[appel()], hash='m/sante_appel?id=apSRV')
p.wait_for_selector('[data-rep="traiter"]')
x = t.texte(p)
t.note('9801 : Elise a besoin de toi' in x and 'Quartier dur.' in x and '120 jours de lait' in x, 'notification touchée, appli fermée : l\'appel s\'ouvre')
t.large(p, 'écran de Kevin'); t.capture(p, '5_kevin')
p.click('[data-rep="j_arrive"]'); p.wait_for_timeout(500)
ev = t.envois(m, 'sante.appel_evenement')
t.note(len(ev) == 1 and ev[0]['appel'] == 'apSRV' and ev[0]['reponse'] == 'j_arrive' and 'Envoyé à Elise.' in t.texte(p) and p.is_visible('[data-a="changer"]'), 'un toucher : « Envoyé à Elise. » et « Changer »')
p.clock.fast_forward('01:01'); p.wait_for_timeout(300)
t.note(not p.is_visible('[data-a="changer"]'), '« Changer » disparaît après 1 minute')
p.click('[data-a="liste"]'); p.wait_for_selector('[data-a="voir"]')
t.note('9801' in t.texte(p), 'liste des appels ouverts'); t.large(p, 'liste')
p.evaluate("location.hash = 'accueil'"); p.wait_for_timeout(300)
al = p.evaluate("ARVORIK.modules.sante_appel.alertes(ARVORIK.socle.ctx('sante_appel'))")
t.note(len(al) == 1 and al[0]['lien'] == 'sante_appel?id=apSRV' and al[0]['messageEnvoye'], 'une alerte par appel ouvert, sans 2e message')
p.evaluate("navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {data: {arvorik: 'sante_appel?id=apSRV'}}))"); p.wait_for_selector('[data-rep="traiter"]')
t.note(True, 'notification touchée, appli ouverte : l\'appel s\'ouvre')
c.close()
# 7. serveur d'avant
c, p, m = t.ouvrir(absentes={'sante.appels', 'sante.appel_ouvrir'})
t.note('mise à jour du serveur' in t.texte(p) and not p.erreurs, 'serveur d\'avant : dit, sans erreur')
t.appeler(p)
t.note('Le message n\'est pas parti : appelle.' in t.texte(p) and t.boutons(p)[0] == '☎ Kevin', 'serveur d\'avant : les téléphones marchent')
c.close()
print(f'\n{len(t.ok)} OK, {len(t.ko)} échec(s)')
t.nav.close(); t.pw.stop(); t.srv.shutdown()
sys.exit(1 if t.ko else 0)
