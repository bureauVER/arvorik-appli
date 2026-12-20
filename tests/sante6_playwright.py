"""Test navigateur de la santé v6 – écrans du diagnostic et du soin (lot 6), appli entière en mode démo, téléphone 390 × 844.
   python3 tests/sante6_playwright.py [dossier_captures]
   Paquet INVENTÉ (sante6/demo.js, FAUX), animaux de la liste de démo (integres.js). En démo, la v6 s'ouvre par « &v6=… ».
   A. Salarié (Elise), v6 ouverte : « Bovins à consulter » montre la carte d'attention en une ligne (v0.6.1 ; pas le premier diagnostic v0.5),
      « À continuer aujourd'hui », « Lait jeté » ; de la liste à la carte en 6 touches au plus (hors températures) ; boutons de
      réponse de 64 px au moins ; retour arrière ; aucun appel au serveur entre deux cases ; carte : dose, voie, quand refaire et
      fins des délais visibles sans défiler ; « Le robot a répondu » ; validation → fiche de soin (Horizon d'abord) → « C'est fait » ;
      « À continuer » → « Fait ».
   B. Reprise : appli rechargée au milieu du diagnostic → « Reprendre » (même case).
   C. Blocage : vache pleine à 143 jours + produit interdit à partir de 120 jours → écran rouge, pourquoi, consigne d'appel exacte,
      pas de bouton « valider » ; geste réservé (drench d'une vache couchée) : produit + « réservé » sans dose.
   D. Hors réseau (paquet déjà reçu) : diagnostic complet, validation mise en file.
   E. Kevin (direction) : bandeau « règle en vigueur » sur la carte ; le salarié n'a jamais le bloc direction.
   F. Salarié, v6 fermée : « Bovins à consulter » v0.5 (premier diagnostic de Claude), rien de la v6.
   Échoue s'il y a une erreur dans la console. """
import json, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'sante6_captures'
CAPT.mkdir(parents=True, exist_ok=True)
FORMULE = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone"
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK    ' if c else 'ECHEC ') + m)


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        n = [0]

        def nouvelle(qui, v6, hors=False):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
            pg = ctx.new_page()
            pg.erreurs = []
            pg.on('console', lambda m: pg.erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: pg.erreurs.append(f'pageerror: {e}'))
            pg.goto(f'{base}index.html?demo={qui}' + (f'&v6={v6}' if v6 else '') + '#m/vaches_voir')
            pg.wait_for_selector('.bv', timeout=20000)
            pg.wait_for_timeout(900)
            return ctx, pg

        def cap(pg, nom, plein=False):
            n[0] += 1
            pg.wait_for_timeout(250)
            pg.screenshot(path=str(CAPT / f'lot6_{n[0]:02d}_{nom}.png'), full_page=plein)
            note(pg.evaluate('document.documentElement.scrollWidth') <= 390, f'{nom} : rien ne dépasse à droite')
            note('Cet écran a un problème' not in pg.inner_text('body'), f'{nom} : écran sans erreur')

        ecran = lambda pg: pg.evaluate("(document.querySelector('.s6') && document.querySelector('.s6').closest('[data-ecran]')) ? document.querySelector('.s6').closest('[data-ecran]').dataset.ecran : ''")
        appels = lambda pg: pg.evaluate("(JSON.parse(sessionStorage.getItem('arvorik_demo') || '{}').journal || []).length")

        def boutons_64(pg, nom):
            h = pg.evaluate("[...document.querySelectorAll('.s6 .s6-rep')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect().height)")
            note(bool(h) and min(h) >= 64, f'{nom} : boutons de réponse de 64 px au moins ({[round(x) for x in h]})')

        def suivre_jusqua_carte(pg, grade='Grade 2'):
            """répond Non / Non / températures / grade jusqu'à la carte ; rend le nombre de touches"""
            t = 0
            for _ in range(12):
                e = ecran(pg)
                if e != 'case':
                    break
                if pg.locator('.s6 [data-mes]').count():
                    pg.fill('[data-mes=temperature_rectale]', '38,9'); pg.fill('[data-mes=temperature_vaginale]', '39,0')
                    pg.click('[data-a=mesures]')
                elif pg.locator('.s6 [data-a=rep][data-r=Non]').count():
                    pg.click('.s6 [data-a=rep][data-r=Non]')
                elif pg.locator(f'.s6 [data-a=rep][data-r="{grade}"]').count():
                    pg.click(f'.s6 [data-a=rep][data-r="{grade}"]')
                else:
                    break
                t += 1
                pg.wait_for_timeout(120)
            return t

        # ---------------- A. salarié, v6 ouverte ----------------
        ctx, pg = nouvelle('Elise', 'tous')
        cap(pg, 'liste_v6', plein=True)
        t3987 = pg.locator('.vache.bv', has_text='3987').inner_text()
        # v0.6.1 (lot b) : la carte d'attention tient en une ligne (« Le robot dit » et « Piste » ne s'affichent que sans bloc « attention » du serveur)
        note('Suspicion mammite · avant gauche · légère' in t3987 and 'Le robot dit' not in t3987 and 'attention 18' not in t3987, '3987 : une ligne « Suspicion mammite · avant gauche · légère », sans alerte du robot en double')
        note('Premier diagnostic de Claude' not in pg.inner_text('main'), 'v6 ouverte : plus de « premier diagnostic de Claude »')
        haut = pg.inner_text('#bv6-haut') if pg.locator('#bv6-haut').count() else ''
        note("À continuer aujourd'hui".upper() in haut.upper() and '3550' in haut, f'« À continuer aujourd\'hui » (soin de démo de la 3550) ({haut[:80]!r})')
        note('LAIT JETÉ' in haut.upper() and "jusqu'à" in haut, '« Lait jeté » avec la fin en date et heure')
        j0 = appels(pg)
        pg.locator('.vache.bv', has_text='3987').locator('[data-act=diag]').click()      # touche 1
        pg.wait_for_selector('.s6-case', timeout=8000); pg.wait_for_timeout(300)
        note('case 2' in pg.inner_text('.s6-fil') and 'urgence' in pg.inner_text('.s6-texte').lower(), 'le diagnostic commence par l\'urgence (A-0, case 2)')
        boutons_64(pg, 'urgence')
        ms = int(pg.evaluate("document.querySelector('[data-ecran]').dataset.ms || '999'"))
        note(ms < 100, f'écran dessiné en {ms} ms (moins de 100)')
        cap(pg, 'case_urgence')
        # retour arrière : Non, puis Retour → on revoit la question d'urgence avec « ta réponse »
        pg.click('.s6 [data-a=rep][data-r=Non]'); pg.wait_for_timeout(150)
        pg.click('.s6 [data-a=retour]'); pg.wait_for_timeout(150)
        note('case 2' in pg.inner_text('.s6-fil') and 'ta réponse' in pg.inner_text('.s6-reps'), 'Retour : case précédente, la réponse gardée est montrée')
        touches = 1 + suivre_jusqua_carte(pg)
        note(ecran(pg) == 'carte', 'arrivé à la carte de soin X-01')
        note(touches <= 6, f'de la liste à la carte : {touches} touches (6 au plus, températures tapées)')
        j1 = appels(pg)
        note(j1 - j0 <= 2, f'aucun appel au serveur entre deux cases ({j1 - j0} appel(s) en tout : fiche de l\'animal en fond)')
        # la carte tient à l'écran
        barre = pg.locator('nav#barre').bounding_box()['y']
        bas = pg.evaluate("Math.max(...[...document.querySelectorAll('.s6-carte .s6-dose, .s6-carte .s6-voie, .s6-carte .s6-quand, .s6-carte .s6-delais')].map(e => e.getBoundingClientRect().bottom))")
        note(bas <= barre, f'carte à 2 produits : dose, voie, quand refaire, fins des délais visibles sans défiler (bas {round(bas)} ≤ {round(barre)})')
        tc = pg.inner_text('.s6-carte')
        note('16,5 mL' in tc and 'SC' in tc and 'Lait jeté jusqu' in tc and 'Viande jusqu' in tc and ' à ' in pg.inner_text('.s6-delais'), 'carte : dose calculée au poids (16,5 mL pour 650 kg), voie, fins du lait et de la viande en date et heure')
        note('Règle en vigueur' not in tc, 'salarié : pas de bandeau « règle en vigueur » (bloc direction)')
        note('Le robot a répondu' in tc, 'carte : « Le robot a répondu à … » (questions sautées, G1)')
        note(pg.evaluate("!!(ARVORIK.sante6.paquet.courant && !('direction' in ARVORIK.sante6.paquet.courant))"), 'paquet du salarié : pas de bloc direction')
        cap(pg, 'carte_x01')
        # « Revoir » une réponse du robot puis revenir
        pg.click('.s6-robot-rep summary'); pg.locator('[data-a=revoir_robot]').first.click(); pg.wait_for_timeout(200)
        tr = pg.inner_text('.s6')
        note(ecran(pg) == 'case' and ('proposé par le robot' in tr or 'réponse du robot' in tr), '« Revoir » : la question sautée par le robot est montrée, sa réponse mise en avant')
        pg.locator('.s6 .s6-rep.propose, .s6 .s6-rep.deja').first.click(); pg.wait_for_timeout(150)
        suivre_jusqua_carte(pg)
        note(ecran(pg) == 'carte', 'retour à la carte après avoir revu la réponse du robot')
        # validation → fiche de soin
        pg.click('[data-a=valider]'); pg.wait_for_selector('.s6-fiche', timeout=5000)
        tf = pg.inner_text('.s6-fiche')
        note('Saisis le traitement dans Horizon' in tf and 'À recopier dans Horizon' in tf, 'fiche de soin : 1. Horizon d\'abord, récapitulatif à recopier')
        note(pg.locator('[data-a=c_est_fait]').is_disabled(), '« C\'est fait » impossible avant d\'avoir coché Horizon et le soin')
        cap(pg, 'fiche_soin', plein=True)
        pg.check('[data-c=horizon]'); pg.wait_for_timeout(100); pg.check('[data-c=traite]'); pg.wait_for_timeout(100); pg.check('[data-c=marque]'); pg.wait_for_timeout(100)
        pg.click('[data-a=c_est_fait]'); pg.wait_for_timeout(500)
        note('1re administration faite' in pg.inner_text('.s6-fiche'), '« C\'est fait » : 1re administration notée (registre, stock)')
        note('Prochains gestes' in pg.inner_text('.s6-fiche') and 'demain' in pg.inner_text('.s6-fiche'), 'prochains gestes : demain')
        # à continuer : le soin de démo de la 3550 (2e administration due) → Fait
        pg.click('[data-a=fin_soin]'); pg.wait_for_selector('.bv', timeout=8000); pg.wait_for_timeout(700)
        pg.locator('#bv6-haut [data-v6=soin]', has_text='3550').first.click(); pg.wait_for_selector('.s6-soin', timeout=5000)
        note('Fait' in pg.inner_text('.s6-soin') and 'seringue' in pg.inner_text('.s6-soin'), '« À continuer » : la dose à donner et une touche « Fait »')
        avant = pg.locator('.s6-soin [data-a=fait]').count()
        pg.locator('.s6-soin [data-a=fait]').first.click(); pg.wait_for_timeout(400)
        note(pg.locator('.s6-soin [data-a=fait]').count() == avant - 1 and 'Noté' in pg.inner_text('.s6-soin'), '« Fait » : administration notée (une de moins à faire)')
        cap(pg, 'a_continuer')
        note(not pg.erreurs, f'A : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # ---------------- B. reprise après rechargement ----------------
        ctx, pg = nouvelle('Elise', 'tous')
        pg.locator('.vache.bv', has_text='3987').locator('[data-act=diag]').click(); pg.wait_for_selector('.s6-case', timeout=8000)
        pg.click('.s6 [data-a=rep][data-r=Non]'); pg.wait_for_timeout(150)
        case_avant = pg.inner_text('.s6-fil')
        pg.reload(); pg.wait_for_selector('.s6-accueil', timeout=20000); pg.wait_for_timeout(500)
        ta = pg.inner_text('.s6-accueil')
        note('3987' in ta and 'en cours' in ta and pg.locator('.s6-accueil [data-a=reprise]').count() >= 1, 'après rechargement : l\'écran Santé propose « Reprendre » (3987, en cours)')
        cap(pg, 'reprise_accueil')
        pg.locator('.s6-accueil [data-a=reprise]').first.click(); pg.wait_for_selector('.s6-case', timeout=5000)
        note(pg.inner_text('.s6-fil') == case_avant, f'« Reprendre » : la même case ({case_avant})')
        pg.evaluate("location.hash = 'm/vaches_voir'"); pg.wait_for_selector('.bv', timeout=8000); pg.wait_for_timeout(600)
        note('Reprendre le diagnostic' in pg.locator('.vache.bv', has_text='3987').inner_text(), '« Bovins à consulter » : « Reprendre le diagnostic » sur la 3987')
        pg.reload(); pg.wait_for_selector('.bv', timeout=20000); pg.wait_for_timeout(600)
        pg.locator('.vache.bv', has_text='3987').locator('[data-act=diag]').click(); pg.wait_for_selector('.s6-reprise', timeout=8000)
        note("Tu t'es arrêté" in pg.inner_text('.s6-reprise'), 'depuis la liste : « Tu t\'es arrêté à la case … » [Reprendre] [Recommencer]')
        cap(pg, 'reprise')
        pg.click('[data-a=recommencer]'); pg.wait_for_timeout(100)
        note(pg.locator('[data-a=recommencer_ok]').count() == 1, '« Recommencer » demande une confirmation')
        pg.click('[data-a=reprendre]'); pg.wait_for_selector('.s6-case', timeout=5000)
        note(pg.inner_text('.s6-fil') == case_avant, f'« Reprendre » depuis la liste : la même case ({case_avant})')
        note(not pg.erreurs, f'B : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # ---------------- C. blocage et geste réservé ----------------
        ctx, pg = nouvelle('Elise', 'tous')
        pg.locator('.vache.bv', has_text='4521').locator('[data-act=diag]').first.click(); pg.wait_for_selector('.s6-case', timeout=8000)
        pg.click('.s6 [data-a=rep][data-r=Oui]'); pg.wait_for_timeout(150)                  # urgence : oui
        note(pg.locator('.s6-urgent').count() == 1 and FORMULE in pg.inner_text('.s6'), 'urgence : écran rouge et formule d\'appel exacte')
        cap(pg, 'urgence')
        pg.locator('.s6 [data-a=cible]').first.click(); pg.wait_for_timeout(150)            # « Continuer »
        pg.locator('.s6 [data-a=cible]', has_text='couchée').first.click(); pg.wait_for_timeout(150)
        pg.locator('.s6 [data-a=cible]').first.click(); pg.wait_for_timeout(250)            # urgence vache couchée → carte X-02
        for _ in range(4):                                                                     # questions de sécurité
            if ecran(pg) != 'question':
                break
            q = pg.inner_text('.s6-q')
            boutons_64(pg, 'question de sécurité')
            pg.click('[data-a=q_oui]' if 'couchée' in q else '[data-a=q_non]'); pg.wait_for_timeout(150)
        tc = pg.inner_text('.s6')
        note(ecran(pg) == 'carte' and 'Geste réservé' in tc and FORMULE in tc and pg.locator('[data-a=valider]').count() == 0,
             'vache couchée : le drench est réservé (produit, pas de dose, consigne d\'appel), pas de « valider »')
        note('pleine (143 j)' in pg.inner_text('.s6-anim'), 'résumé de l\'animal : « pleine (143 j) » (Horizon)')
        cap(pg, 'geste_reserve')
        pg.click('[data-a=deuxieme]'); pg.wait_for_timeout(250)
        tb = pg.inner_text('.s6') if pg.locator('.s6').count() else ''
        note(ecran(pg) == 'blocage' and 'Pas ce traitement' in tb and 'Pourquoi' in tb and '120 jours' in tb, '2e choix chez une vache pleine à 143 j : « Pas ce traitement », pourquoi (120 jours)')
        note(FORMULE in tb and pg.locator('[data-a=valider]').count() == 0, 'blocage : consigne d\'appel exacte, bouton « valider » absent')
        cap(pg, 'blocage')
        pg.click('[data-a=eu][data-v=Kevin]'); pg.wait_for_timeout(300)
        note('Noté : tu as eu Kevin' in pg.inner_text('.s6'), '« J\'ai eu Kevin » est noté')
        note(not pg.erreurs, f'C : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # ---------------- D. hors réseau (paquet déjà reçu) ----------------
        ctx, pg = nouvelle('Elise', 'tous')
        pg.locator('.vache.bv', has_text='3987').locator('[data-act=diag]').click(); pg.wait_for_selector('.s6-case', timeout=8000)
        pg.click('.s6 [data-a=retour]'); pg.wait_for_selector('.bv', timeout=8000); pg.wait_for_timeout(400)
        ctx.set_offline(True)
        pg.locator('.vache.bv', has_text='3987').locator('[data-act=diag]').click(); pg.wait_for_timeout(500)
        if pg.locator('.s6-reprise').count():
            pg.click('[data-a=reprendre]'); pg.wait_for_timeout(200)
        suivre_jusqua_carte(pg)
        note(ecran(pg) == 'carte', 'hors réseau : diagnostic complet jusqu\'à la carte')
        pg.click('[data-a=valider]'); pg.wait_for_selector('.s6-fiche', timeout=5000)
        note('gardé dans le téléphone' in pg.inner_text('.s6-fiche'), 'hors réseau : validation gardée dans le téléphone (file), fiche de soin ouverte')
        note(pg.evaluate("(async () => { try { return await new Promise(r => { const q = indexedDB.open('arvorik'); q.onsuccess = () => { try { const t = q.result.transaction('file', 'readonly').objectStore('file').count(); t.onsuccess = () => r(t.result); t.onerror = () => r(-1); } catch (e) { r(-2); } }; q.onerror = () => r(-3); }); } catch (e) { return -4; } })()") >= 1, 'hors réseau : la validation attend dans la file du socle')
        cap(pg, 'hors_reseau')
        ctx.set_offline(False)
        note(not [e for e in pg.erreurs if 'ERR_INTERNET_DISCONNECTED' not in e], f'D : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # ---------------- E. Kevin (direction) ----------------
        ctx, pg = nouvelle('Kevin', '1')
        pg.locator('.vache.bv', has_text='3987').locator('[data-act=diag]').click(); pg.wait_for_selector('.s6-case', timeout=8000)
        suivre_jusqua_carte(pg)
        note(ecran(pg) == 'carte' and 'Règle en vigueur (QK-02)' in pg.inner_text('.s6-carte'), 'Kevin : bandeau « Règle en vigueur (QK-02) » sur la carte')
        cap(pg, 'carte_kevin')
        # « Arrêter ce traitement » : un écran de l'appli (raisons en gros boutons), jamais une boîte du navigateur
        pg.on('dialog', lambda d: (pg.erreurs.append('boîte du navigateur : ' + d.message), d.dismiss()))
        pg.evaluate("location.hash = 'm/vaches_voir'"); pg.wait_for_selector('#bv6-haut [data-v6=soin]', timeout=8000)
        pg.locator('#bv6-haut [data-v6=soin]', has_text='3550').first.click(); pg.wait_for_selector('.s6-soin', timeout=5000)
        pg.click('[data-a=arreter]'); pg.wait_for_selector('.s6-arret', timeout=3000)
        boutons_64(pg, 'arrêter un traitement')
        note('Pourquoi arrêter ce traitement' in pg.inner_text('.s6-arret') and pg.locator('[data-a=arret_autre]').count() == 1, '« Arrêter » : écran de l\'appli avec les raisons et « Autre raison »')
        cap(pg, 'arreter')
        pg.locator('[data-a=arret_ok]').first.click(); pg.wait_for_selector('.s6-soin', timeout=5000); pg.wait_for_timeout(300)
        note('Traitement arrêté' in pg.inner_text('.s6-soin') and pg.locator('.s6-soin [data-a=fait]').count() == 0, 'traitement arrêté : plus rien à faire')
        note(not pg.erreurs, f'E : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # ---------------- F. salarié, v6 fermée : écran v0.5 ----------------
        ctx, pg = nouvelle('Elise', '')
        tm = pg.inner_text('main')
        note('Premier diagnostic de Claude' in tm and 'Le robot dit' not in tm and pg.locator('#bv6-haut').count() == 0, 'v6 fermée : « Bovins à consulter » v0.5, rien de la v6')
        pg.locator('.vache.bv', has_text='3987').locator('[data-act=diag]').click(); pg.wait_for_selector('.sante-diag', timeout=8000)
        note(pg.locator('.s6').count() == 0, 'v6 fermée : le diagnostic v0.5 s\'ouvre')
        cap(pg, 'v6_fermee')
        note(not pg.erreurs, f'F : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
