"""Santé 2, bout en bout : VRAI serveur (.gs dans Node, tests/sante2_bout_en_bout_serveur.js) + VRAI téléphone (Chromium 390 × 844).
   Aucune réponse de l'appli n'est écrite dans ce test : le téléphone parle au code serveur du dépôt.
   Vaches INVENTÉES, ou vrais cas avec ARVORIK_CAS_DIR (hors dépôt) ; paquet santé avec ARVORIK_V6_DIR (hors dépôt), sinon les
   parties qui en dépendent sont « SAUTÉE ». CAPTURES = dossier des captures (hors dépôt).
   python3 tests/sante2_bout_en_bout_playwright.py"""
import datetime, json, os, pathlib, re, subprocess, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sante1_liste_commun import Test, API, RACINE

CAPTURES = os.environ.get('CAPTURES')
SANS_MANDATAIRE = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class Pont(Test):
    def __init__(self):
        super().__init__('sante2_bout_en_bout')
        env = dict(os.environ, TZ='Europe/Paris')
        self.node = subprocess.Popen(['node', str(RACINE / 'tests/sante2_bout_en_bout_serveur.js')], stdout=subprocess.PIPE, env=env, text=True)
        self.url = 'http://127.0.0.1:' + self.node.stdout.readline().split()[1]
        self.sautees, self.journal, self.quand = [], [], None
        i = self.ctl('infos')
        self.N, self.NOTE, self.cles, self.reel, self.paquet, self.complements = i['N'], i['note'], i['cles'], i['reel'], i['paquet'], i['complements']

    def post(self, chemin, corps):
        r = SANS_MANDATAIRE.open(urllib.request.Request(self.url + chemin, data=corps.encode(), method='POST'), timeout=60)
        return r.read().decode()

    def ctl(self, op, **plus):
        return json.loads(self.post('/ctl', json.dumps(dict(plus, op=op))))

    def scene(self, nom):
        self.quand = datetime.datetime.fromisoformat(self.ctl('scene', nom=nom)['heure'] + ('+01:00'))

    def sauter(self, m):
        self.sautees.append(m); print('SAUTÉE ' + m)

    def onglet(self, nom):
        return self.ctl('onglet', nom=nom)['lignes']

    def ouvrir(self, qui):
        """téléphone neuf de cette personne, à l'heure de la scène"""
        def api(route):
            corps = route.request.post_data or '{}'
            rep = self.post('/exec', corps)
            d, r = json.loads(corps), json.loads(rep)
            self.journal.append((qui, d.get('action'), d, r))
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=rep)
        c = self.nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{API}"', (RACINE / 'config.js').read_text(encoding='utf8'))
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf))
        c.route(API + '**', api)
        c.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
        p = c.new_page(); p.set_default_timeout(15000); p.erreurs = []
        p.clock.set_fixed_time(self.quand)
        p.on('pageerror', lambda e: p.erreurs.append(str(e)))
        p.on('console', lambda m: p.erreurs.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        p.goto(self.base + 'manifest.webmanifest')
        p.evaluate('k => localStorage.setItem("arvorik_jeton", k)', self.cles[qui])
        p.goto(self.base + 'index.html#m/vaches_voir')
        self.pret(p)
        return c, p

    def liste(self, p):
        # l'écran garde sa liste 60 s : l'horloge du téléphone (figée) avance de 61 s avant d'y revenir
        self.quand += datetime.timedelta(seconds=61); p.clock.set_fixed_time(self.quand)
        p.evaluate("location.hash = 'accueil'"); p.wait_for_timeout(300)
        p.evaluate("location.hash = 'm/vaches_voir'"); self.pret(p); p.wait_for_timeout(700)

    def texte(self, p):
        return p.locator('#v-module').inner_text()

    def groupes(self, p):
        """{numéro: groupe affiché}"""
        return p.evaluate("""() => { const o = {}; let g = 'a_examiner';
          document.querySelectorAll('#v-module .sa-titre, #v-module .vache.bv').forEach(e => {
            if (e.matches('.sa-titre')) g = e.dataset.bloc || (e.closest('[data-bloc]') || {dataset: {}}).dataset.bloc || g;
            else if (!(e.dataset.n in o)) o[e.dataset.n] = g; });
          return o; }""")

    def capture(self, p, nom, plein=False, sur=None):
        if not CAPTURES:
            return
        pathlib.Path(CAPTURES).mkdir(parents=True, exist_ok=True)
        if sur:
            p.locator(sur).first.evaluate('e => e.scrollIntoView({block: "start"})')
        p.wait_for_timeout(250)
        p.screenshot(path=str(pathlib.Path(CAPTURES) / f'{nom}.png'), full_page=plein)

    def carte(self, p, n):
        return p.locator(f'#v-module .vache.bv[data-n="{n}"]').first

    def deplier(self, p):
        p.evaluate("document.querySelectorAll('#v-module details.sa-groupe, #v-module details.sa-c').forEach(d => { d.open = true; })")

    def propre(self, p, quoi):
        # melangeuse.plan : la mélangeuse n'est pas reliée dans ce monde de test (sans rapport avec la santé)
        refus = [(a, r.get('erreur')) for _, a, _, r in self.journal if not r.get('ok') and not str(a).startswith('melangeuse.')]
        self.note(p.evaluate('document.documentElement.scrollWidth') <= 390 and not p.erreurs and not refus,
                  f'{quoi} : rien ne dépasse, aucune erreur de page ni refus du serveur {p.erreurs[:2]} {refus[:3]}')
        self.journal.clear()


def reponses_v6(T, p, n_max=25, vu=None):
    """avance dans le diagnostic en prenant la réponse « sans problème » ; rend les textes des écrans vus"""
    vus = []
    for _ in range(n_max):
        p.wait_for_timeout(350)
        e = p.locator('#v-module .s6').first
        t = e.inner_text()
        vus.append(t)
        if vu and vu(t):
            break
        choix = None
        for sel in ('[data-a=terminer]', '[data-a=hypo_passer]', '.s6-rep[data-r="Non"]', '[data-a=mesures]', '[data-a=cible]', '.s6-rep[data-a=rep]', '[data-a=poids][data-s=estime]', 'button:has-text("Continuer le diagnostic sans ce soin")'):
            l = p.locator('#v-module .s6 ' + sel)
            if l.count():
                choix = l.first; break
        if choix is None:
            break
        if choix.get_attribute('data-a') == 'mesures':
            for i in range(p.locator('#v-module [data-mes]').count()):
                p.locator('#v-module [data-mes]').nth(i).fill('38,6')
        if choix.get_attribute('data-a') == 'poids':                    # fiche « avant de traiter » (paquet de démo)
            p.locator('#v-module .s6 [data-q=poids]').fill('650')
        fin = choix.get_attribute('data-a') == 'terminer'
        choix.click()
        if fin:
            p.wait_for_timeout(1500); break
    return vus


def main():
    T = Pont()
    N = T.N
    apprend, pousse, grave, fini, mamelle, cellules = [N[k] for k in ('apprend', 'pousse', 'grave', 'fini', 'mamelle', 'cellules')]
    morceau = 'ne connaissent pas le robot'
    print(f"données : {'VRAIS cas' if T.reel else 'inventées'} ; paquet : {'réel' if T.paquet else 'FAUX'} ; compléments : {'oui' if T.complements else 'non'}")

    # ---------- (b) 1re partie : le 21/12, Kevin explique ; la règle est proposée ; 1 clic ----------
    T.scene('21')
    c, p = T.ouvrir('Kevin')
    g = T.groupes(p)
    T.note(all(g.get(n) == 'pousser' or g.get(n) == 'a_pousser' for n in (apprend, pousse, grave, fini)), f'(b) 21/12 : les 4 qui apprennent sont « À pousser » {g}')
    carte = T.carte(p, apprend)
    carte.locator('[data-sa=note], [data-act=note]').first.click()
    carte.locator('textarea').fill(T.NOTE)
    carte.locator('[data-envoyer]').click()
    p.wait_for_selector('.sa-prop .sa-regle')
    t = p.locator('.sa-prop .sa-regle').inner_text()
    T.note('Appliquer à ces 4 vaches ?' in t and 'Jusqu\'au' in t, f'(b) la note propose la règle pour les 4 : {t.splitlines()[0]}')
    T.capture(p, 'b1_regle_proposee', sur='.sa-prop')
    avant = len(T.journal)
    p.locator('.sa-prop [data-sa=regle-valider]').click()
    p.wait_for_selector('.sa-prop .alert')
    T.note('Règle appliquée' in p.locator('.sa-prop').inner_text() and [a for _, a, _, _ in T.journal[avant:]] == ['sante.regle_decider'], '(b) 1 clic : règle appliquée')
    T.note(any('active' in l for l in T.onglet('Sante_regles')), '(b) la règle est « active » dans la base')
    T.propre(p, '21/12, Kevin'); c.close()

    # ---------- (a) le 22/12 : 3 groupes, la note une seule fois ; (b) 2e partie ----------
    T.scene('22')
    c, p = T.ouvrir('Elise')
    g = T.groupes(p)
    print('       groupes :', g)
    court = lambda x: {'a_pousser': 'pousser', 'a_surveiller': 'surveiller', 'en_traitement': 'traitement'}.get(x, x)
    T.note(court(g.get(apprend)) == 'pousser', f'(a) {apprend} (note + retard) : « À pousser »')
    T.note(court(g.get(mamelle)) == 'a_examiner', f'(a) {mamelle} : « À examiner »')
    T.note(court(g.get(fini)) == 'surveiller', f'(a) {fini} (a fini d\'apprendre, 1 retard) : « À surveiller »')
    T.deplier(p)
    t = T.carte(p, apprend).inner_text()
    visible = T.carte(p, apprend).evaluate("(e, m) => { let n = 0; const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const x = w.currentNode; if (x.parentElement.checkVisibility() && x.textContent.includes(m) && !x.parentElement.closest('.sa-expl')) n++; } return n; }", morceau)
    T.note(visible == 1 and 'pas venue au robot' not in t.lower() and 'pas traite depuis 14 h' in t, f'(a) note affichée une fois sur la carte ({visible}), jamais « pas venue au robot »')
    print('       carte', apprend, ':', ' | '.join(t.split('\n')))
    T.note('à examiner' not in T.carte(p, fini).inner_text().lower(), f'(a) la carte « à surveiller » ne dit pas « À examiner » : {T.carte(p, fini).inner_text().splitlines()[0]}')
    ex = p.locator('#v-module [data-sa=maj], #v-module .bv-grise')
    T.note(ex.count() == 0, '(a) liste fraîche : ni grise, ni bouton de relance pour une salariée')
    T.capture(p, 'a_liste_haut'); T.capture(p, 'a_liste_entiere', plein=True)
    T.note(court(g.get(pousse)) == 'pousser' and 'Expliqué : elle apprend le robot' in T.carte(p, pousse).inner_text(), f'(b) lendemain : {pousse} ne revient pas pour le retard (expliqué par la règle)')
    T.note(court(g.get(grave)) == 'a_examiner' and '40,2' in T.carte(p, grave).inner_text(), f'(b) lendemain : {grave} a un vrai signe (T° du lait 40,2) : revient « À examiner »')
    T.capture(p, 'b2_expliquee', sur=f'.vache[data-n="{pousse}"]'); T.capture(p, 'b2_vrai_signe', sur=f'.vache[data-n="{grave}"]')
    T.propre(p, '22/12, liste')

    # ---------- (d) diagnostic de la vache à la mamelle ----------
    T.note(court(g.get(cellules)) == 'a_prelever', f'(e) {cellules} (cellules > 1 million, sans signe) : « À prélever »')
    T.carte(p, mamelle).locator('[data-act=diag]').click()
    p.wait_for_selector('#v-module .s6')
    p.wait_for_timeout(2000)
    hypo = []

    def voir(t):
        if 'Les causes possibles' in t and 'L\'examen qui tranche' in t:
            p.evaluate("document.querySelectorAll('#v-module details').forEach(d => { d.open = true; })")
            hypo.append(p.locator('#v-module .s6').first.inner_text()); T.capture(p, 'd_hypotheses'); T.capture(p, 'd_hypotheses_entier', plein=True)
        return False
    T.capture(p, 'd_premier_ecran')
    vus = reponses_v6(T, p, vu=voir)
    for i, t in enumerate(vus):
        print(f'       écran {i + 1} :', ' | '.join(t.split('\n'))[:170])
    questions = [t for t in vus if re.search(r'(est[- ]elle|Elle est) couchée \?|couchée \?', t)]
    T.note(len(vus) >= 2 and not questions, f'(d) {mamelle} traite il y a 8 h 39 : « couchée ? » jamais demandée ({len(vus)} écrans)')
    if T.complements:
        T.note(bool(hypo) and ('source non trouvée' in hypo[0] or re.search(r', p\. \d', hypo[0]) is not None), '(d) causes possibles affichées, avec leur source ou « source non trouvée »')
    else:
        T.sauter('(d) causes possibles et sources : pas de compléments (ARVORIK_V6_DIR absent)')
    traces = [l for l in T.onglet('Sante6_traces')[1:] if str(l[3]).lstrip("'") == mamelle]
    T.note(bool(traces) and traces[-1][6] == 'fini', f'(d) diagnostic terminé, trace « fini » au serveur ({traces[-1][6] if traces else "aucune"})')
    T.propre(p, '(d) diagnostic');

    # ---------- (e) prélever, puis le résultat par Kevin ----------
    T.liste(p)
    T.carte(p, cellules).locator('[data-sa=prelever]').click(); p.wait_for_selector('.pl-form'); p.wait_for_timeout(500)
    T.note(p.locator('#pl-num').input_value() == cellules and p.locator('[data-g=motif] [data-v=cellules_1m]').get_attribute('aria-pressed') == 'true', '(e) depuis la carte : vache et motif remplis')
    p.locator('[data-g=quartiers] [data-v=AVG]').click(); p.locator('[data-g=traite] [data-v=non]').click()
    T.capture(p, 'e_saisie', plein=True)
    p.locator('[data-enr]').click(); p.wait_for_selector('.pl-fait')
    p.wait_for_timeout(800)
    lignes = T.onglet('Sante_prelevements')[1:]
    T.note(len(lignes) == 1 and str(lignes[0][5]).lstrip("'") == cellules and 'En attente de résultat (1)' in T.texte(p), '(e) enregistré au serveur, « en attente de résultat »')
    T.liste(p); T.deplier(p)
    T.note('résultat attendu' in T.carte(p, cellules).inner_text(), '(e) la carte dit « prélevée …, résultat attendu »')
    T.propre(p, '(e) saisie'); c.close()
    c, p = T.ouvrir('Kevin')
    p.evaluate("location.hash = 'm/prelevements'"); p.wait_for_selector('[data-pl=resultat]')
    k = p.locator('.pl-c', has_text=cellules).first
    k.locator('[data-pl=resultat]').click(); k.locator('[data-v=germe]').click()
    k.locator('#pl-fam').select_option('environnement'); k.locator('#pl-germes').fill('germe inventé')
    k.locator('[data-ok]').click(); p.wait_for_selector('.pl-fait'); p.wait_for_timeout(800)
    T.note('Germe trouvé' in T.texte(p), '(e) Kevin saisit le résultat : « Germe trouvé »')
    T.capture(p, 'e_resultat', plein=True)
    a = T.ctl('api', qui='Kevin', action='sante.v6_animal', donnees={'numero': cellules})
    T.note((a.get('animal') or {}).get('resultat_labo') == 'germe' and a['animal'].get('resultat_labo_recu') is True, '(e) le diagnostic reçoit le résultat (sante.v6_animal)')
    T.liste(p); T.deplier(p)
    print('       carte', cellules, ':', ' | '.join(T.carte(p, cellules).inner_text().split('\n')), '· groupe', T.groupes(p).get(cellules))
    T.note('germe trouvé' in T.carte(p, cellules).inner_text().lower(), '(e) la carte de la vache montre le résultat')
    T.propre(p, '(e) résultat')

    # ---------- (b) fin : annuler la règle, la preuve que c'est elle qui expliquait ----------
    p.locator('#v-module [data-sa=regle-annuler]').click(); p.wait_for_timeout(2500); T.liste(p)
    T.note(court(T.groupes(p).get(pousse)) == 'surveiller', f'(b) règle annulée par Kevin : {pousse} revient (1 retard, « À surveiller »)')
    T.propre(p, '(b) annulation'); c.close()

    # ---------- (c) liste de 78 h ; (g) bouton de relance ----------
    T.scene('22'); T.ctl('heure', heure='2026-12-25T12:00:00'); T.quand = datetime.datetime.fromisoformat('2026-12-25T12:00:00+01:00')
    c, p = T.ouvrir('Elise')
    t = T.texte(p)
    T.note(p.locator('#v-module .bv-grise, #v-module > section.bv-grise').count() >= 1 and 'Diagnostic à la main seulement' in t, '(c) liste de 78 h : grisée, bandeau')
    T.note('depuis 14 h' not in t and 'Diagnostic obligatoire' not in t, '(c) ni heures sans traite, ni diagnostic obligatoire')
    T.note(p.locator('#v-module [data-sa=maj]').count() == 0, '(g) salariée : pas de bouton de relance')
    print('       bandeau :', p.locator('.sa-bandeau').inner_text().replace('\n', ' | '))
    T.capture(p, 'c_liste_grise')
    T.carte(p, mamelle).locator('[data-act=diag]').click(); p.wait_for_selector('#v-module .s6'); p.wait_for_timeout(2500)
    t = p.locator('#v-module .s6').first.inner_text()
    print('       écran :', ' | '.join(t.split('\n'))[:400])
    T.note(mamelle in t and 'proposé par le robot' not in t and ('Le robot dit' not in t or 'donnée de plus de 24 h' in t), '(c) diagnostic à la main : ouvert, aucune réponse préremplie (au plus un indice marqué « de plus de 24 h »)')
    T.capture(p, 'c_diagnostic_manuel')
    T.propre(p, '(c)'); c.close()

    c, p = T.ouvrir('Kevin')
    b = p.locator('#v-module [data-sa=maj]')
    T.note(b.count() == 1, '(g) Kevin : un bouton « Relancer la mise à jour »')
    b.click()
    T.note('Relancer maintenant ?' in T.texte(p) and not T.ctl('web')['demandes'], '(g) confirmation, rien n\'est parti')
    T.capture(p, 'g_confirmation', sur='#sa-maj')
    n_web = len([x for x in T.ctl('web')['appels'] if 'routines' in x['url']])
    p.evaluate("const x = document.querySelector('[data-sa=maj-oui]'); x.click(); x.click(); const y = document.querySelector('[data-sa=maj]'); y && y.click()")
    p.wait_for_timeout(2500)
    w = T.ctl('web')
    T.note('Demande déposée à 12:0' in T.texte(p) and b.is_disabled(), '(g) « Demande déposée à 12:00 », bouton grisé')
    T.note(len([x for x in w['appels'] if 'routines' in x['url']]) - n_web == 1 and len(T.onglet('Sante_maj')) == 2 and 'demande_maj.json' in w['demandes'], '(g) double clic : une seule demande, un seul appel')
    T.note('jeton-de-test' not in p.content(), '(g) aucun jeton à l\'écran')
    T.capture(p, 'g_demande_deposee', sur='#sa-maj')
    T.propre(p, '(g)'); c.close()

    # ---------- (f) retour à J+3 en 1 clic ----------
    T.scene('25')
    c, p = T.ouvrir('Elise')
    r = p.locator(f'#v-module .sa-retour[data-num="{mamelle}"]')
    T.note(r.count() == 1 and 'diagnostic du 22/12' in r.inner_text(), f'(f) 25/12 : question J+3 sur {mamelle} (diagnostic du 22/12)')
    T.note(r.count() == 1 and r.inner_text().count(mamelle) == 1, '(f) le numéro n\'est écrit qu\'une fois sur la question')
    if r.count():
        T.capture(p, 'f_question', sur='.sa-retour')
        r.locator('[data-sa=guerie]').click(); p.wait_for_timeout(1500)
        T.note('Noté : guérie' in r.inner_text() and len(T.onglet('Sante_retours')) == 2, '(f) 1 clic : « Noté : guérie », une ligne au serveur')
        T.capture(p, 'f_note', sur='.sa-retour')
        T.liste(p)
        T.note(p.locator(f'#v-module .sa-retour[data-num="{mamelle}"]').count() == 0, '(f) la question ne revient pas')
    T.propre(p, '(f)'); c.close()

    T.node.kill()
    print(f'sante2_bout_en_bout : {len(T.ok)} OK, {len(T.ko)} ECHEC, {len(T.sautees)} SAUTÉE')
    T.pw.stop()
    sys.exit(1 if T.ko else 0)


main()
