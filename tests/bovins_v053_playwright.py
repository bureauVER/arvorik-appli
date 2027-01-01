"""Test navigateur v0.5.3 (demande de Kevin du 07/12/2026), appli entière en mode démo, téléphone 390 × 844.
   python3 tests/bovins_v053_playwright.py [dossier_captures]
   1. Santé : « Bovins à consulter » est le premier écran du groupe Santé (sous-onglet et menu).
   2. La liste : vache fraîche vêlée de la démo avec le premier diagnostic de Claude (fièvre ou métrite, pas mammite),
      vache à conductivité = mammite ; génisse signalée ; veau malade ; contrôle sauté quand Horizon montre la guérison.
   3. Diagnostic guidé : T° rectale ET vaginale obligatoires, pas de question « premiers jets » pour la fraîche vêlée,
      conclusion « Fièvre de lait », traitement : la consigne « passe par Diagnostic… » seulement (SD-3), fiche de soin ouverte préremplie.
   4. Signaler un bovin pour plus tard : il apparaît dans la liste.
   5. Refus : heures de ration en boutons → kg brut à confirmer (Oui / À modifier) ; « encore mangeables ? » ;
      ça chauffe → « Jette tout » (fumière de la métha à Bréhand, jeter à Plémy) et message « Prépare maintenant ».
   Échoue s'il y a une erreur dans la console. Données de démo inventées. """
import pathlib, re, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / "v053_captures"
CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m)
    if not c:
        print('ECHEC ' + m)


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as p:
        nav = p.chromium.launch()
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
        page = ctx.new_page()
        erreurs, n = [], [0]
        page.on('console', lambda m: erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        page.on('pageerror', lambda e: erreurs.append(f'pageerror: {e}'))

        def cap(nom):
            n[0] += 1
            page.wait_for_timeout(500)
            page.screenshot(path=str(CAPT / f'{n[0]:02d}_{nom}.png'), full_page=True)
            note(page.evaluate('document.documentElement.scrollWidth') <= 390, f'{nom} : rien ne dépasse à droite')
            note('Cet écran a un problème' not in page.inner_text('body'), f'{nom} : écran sans erreur')

        # lot 2 : ce test garde l'ancien écran Refus (la page unique a le sien, refus_page_playwright.py)
        page.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=(pathlib.Path(__file__).resolve().parent.parent / 'config.js').read_text(encoding='utf8').replace('"refus_page+css", ', '')))
        page.goto(f'{base}index.html?demo=Kevin#accueil')
        page.wait_for_selector('#v-accueil:not(.hide)', timeout=15000)
        page.wait_for_timeout(1200)
        # 1. premier écran du groupe Santé
        page.evaluate("location.hash = 'sante'"); page.wait_for_timeout(900)
        sous = page.locator('#sousNav:not(.hide) button').all_inner_texts()
        note(bool(sous) and 'Bovins à consulter' in sous[0], f'Santé : « Bovins à consulter » en premier ({sous[:3]})')
        page.wait_for_selector('.bv', timeout=8000)
        txt = page.inner_text('main') if page.locator('main').count() else page.inner_text('body')
        cap('bovins_liste')
        # 2. la liste
        note('Bovins à consulter' in txt, 'titre « Bovins à consulter »')
        cartes = page.locator('.vache.bv')
        t3602 = page.locator('.vache.bv', has_text='3602').inner_text()
        note('Premier diagnostic de Claude' in t3602 and 'fièvre ou métrite' in t3602 and 'mammite' not in t3602.split('Premier diagnostic')[1].split('\n')[0],
             '3602 (vêlée il y a 2 j) : suspicion fièvre ou métrite, pas mammite')
        note('fièvre de lait' in t3602 and 'cétose' in t3602, '3602 : fièvre de lait et cétose aussi possibles')
        t3987 = page.locator('.vache.bv', has_text='3987').inner_text()
        note('Suspicion : mammite' in t3987 and '36 fois sur 36' in t3987, '3987 (conductivité + lait) : mammite, 36 fois sur 36 à la ferme')
        note(page.locator('.vache.bv', has_text='3810').count() == 1 and 'signalé par Elise' in page.locator('.vache.bv', has_text='3810').inner_text(), 'génisse 3810 signalée par Elise')
        note(page.locator('.vache.bv', has_text='7712').count() == 1, 'veau 7712 malade (pire) dans la liste')
        note(page.locator('.bv-plie', has_text='Horizon montre').count() == 1 and '3375' in (page.locator('.bv-plie', has_text='Horizon montre').text_content() or ''),
             '3375 soignée : pas de contrôle, Horizon montre qu\'elle va mieux')
        note(page.locator('.vache.bv', has_text='3096').count() == 1, '3096 (contrôle J1, pas de chiffres Horizon) : contrôle à faire')
        note(cartes.count() >= 5, f'{cartes.count()} bovins à consulter')
        # 3. diagnostic guidé de la 3602
        page.locator('.vache.bv', has_text='3602').locator('[data-act=diag]').click()
        page.wait_for_selector('.sante-diag', timeout=8000); cap('diag_questions')
        qs = page.locator('[data-dq]:not([hidden]) .sante-qt').all_inner_texts()
        note('Température rectale' in qs and 'Température vaginale' in qs, 'températures rectale ET vaginale demandées')
        note(not any('Premiers jets' in q for q in qs), 'pas de question « premiers jets » (pas de suspicion de mammite)')
        note(any('Délivrance' in q for q in qs) and any('Test cétose' in q for q in qs), 'délivrance et test cétose demandés (fraîche vêlée)')
        page.click('[data-act=dfin]'); page.wait_for_timeout(300)
        note('température rectale et la température vaginale' in page.inner_text('#sante-msg'), 'sans température : message, pas de diagnostic')
        page.fill('[data-dcle=T_RECT]', '37,4'); page.fill('[data-dcle=T_VAG]', '37,2')

        def choisir(cle, texte):
            page.locator(f'[data-dq={cle}] .sante-opt', has_text=texte).first.click()
        choisir('APPETIT', 'plus du tout'); choisir('ECOUL', 'rien'); choisir('DELIV', 'oui')
        choisir('DEBOUT', 'couchée'); page.wait_for_timeout(200)
        note(page.locator('[data-dq=OREILLES]:not([hidden])').count() == 1, '« Oreilles froides ? » apparaît quand elle est couchée')
        choisir('OREILLES', 'oui'); choisir('CETOSE', 'pas fait')
        page.click('[data-act=dfin]'); page.wait_for_selector('.sante-trait', timeout=5000); cap('diag_conclusion')
        t = page.inner_text('.sante')
        note('Fièvre de lait' in t, 'conclusion : fièvre de lait')
        note('passe par Diagnostic (cartes validées) ou appelle Xavier' in t, 'traitement : passer par Diagnostic ou appeler Xavier (SD-3)')
        note(page.locator('.sante-ferme').count() == 0 and not re.search(r'Produits :|réussi|Propylène|Tolfine', t), 'aucun produit ni traitement de l\'historique (SD-3)')
        page.click('[data-act=dfiche]'); page.wait_for_timeout(900); cap('fiche_soin')
        t = page.inner_text('.sante')
        note('Diagnostic de Claude : Fièvre de lait' in t or 'Quelques vérifications' in t or 'Couchée' in t, 'fiche de soin ouverte après le diagnostic')
        # 4. signaler pour plus tard
        page.evaluate("location.hash = 'm/vaches_voir'"); page.wait_for_selector('.bv', timeout=8000)
        page.click('[data-act=signaler]'); page.fill('#bv-num', '3444')
        page.locator('.bv-choix[data-g=motifs] button', has_text='Boite').click()
        page.click('[data-f=plus_tard]'); page.wait_for_timeout(1800)
        note(page.locator('.vache.bv', has_text='3444').count() == 1, 'bovin signalé pour plus tard : dans la liste')
        cap('bovins_signale')
        # 5. refus
        page.evaluate("location.hash = 'm/refus'"); page.wait_for_selector('.rf-h', timeout=8000)
        page.locator('.rf-h', has_text='2 h').first.click(); page.wait_for_timeout(200)
        conf = page.inner_text('#rf-conf')
        note('il reste 2 h de ration' in conf and 'kg brut' in conf and "C'est bien ça" in conf, f'2 h → kg brut à confirmer ({conf[:80]!r})')
        page.locator('#rf-conf [data-conf=modifier]').click(); page.wait_for_timeout(200)
        note(page.locator('#rf-kg').count() == 1, '« À modifier » : les kg se corrigent')
        page.locator('#rf-conf [data-conf=bon]').click()
        note('Confirmé' in page.inner_text('#rf-conf'), 'kg confirmés')
        page.locator('.rf-oui-non[data-q=mangeable][data-v=oui]').click()
        page.locator('.rf-oui-non[data-q=chauffe][data-v=oui]').click()
        page.locator('.rf-oui-non[data-q=paille][data-v=non]').click()   # v0.5.9
        for k in ['entree', 'fond']:
            z = page.locator(f'[data-photo={k}]')
            z.locator('.pe-passer').click(); z.locator('.pe-sans [data-r="Urgence"]').click(); z.locator('.pe-suite').click(); page.wait_for_timeout(200)
        page.wait_for_timeout(300)
        cap('refus_questions')
        if page.locator('#rf-voir').is_enabled():
            page.click('#rf-voir'); page.wait_for_timeout(900); cap('refus_consigne')
            t = page.inner_text('.rf-corps')
            note('Jette tout' in t and 'fumière de la métha' in t, 'ça chauffe → « Jette tout », à la fumière de la métha (Bréhand)')
            note('Prépare maintenant' in t, 'message au chauffeur : « Prépare maintenant »')
        else:
            note(False, 'refus : bouton « Voir la consigne » actif (' + str(page.get_attribute('#rf-voir', 'title')) + ')')
        note(not erreurs, f'aucune erreur console ({erreurs[:3]})')
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
