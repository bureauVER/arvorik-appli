"""Santé 1 – « l'appli ne trompe plus » : ce que voit la personne, appli entière en démo, téléphone 390 × 844.
   python3 tests/sante1_v6_playwright.py [veine|incomplete|trop_tot|passe2|b1b2] [dossier_captures]
   Paquet de DÉMONSTRATION (sante6/demo.js) modifié en mémoire : aucune dose, aucun produit, aucun délai écrit ici.
   « sans filtre » : le filtre du serveur est neutralisé (vieux paquet gardé dans le téléphone) ; l'écran doit tenir seul. """
import os, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
RAC = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAC / 'tests'))
from test_socle import serveur

PARTIES = [a for a in sys.argv[1:] if a in ('veine', 'incomplete', 'trop_tot', 'passe2', 'b1b2')] or ['veine', 'incomplete', 'trop_tot', 'passe2', 'b1b2']
CAPT = pathlib.Path(next((a for a in sys.argv[1:] if a not in PARTIES), pathlib.Path(tempfile.gettempdir()) / 'sante1_v6_captures'))
CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK    ' if c else 'ECHEC ') + m)


SANS_FILTRE = "S6.paquet.filtrer = function (p) { return JSON.parse(JSON.stringify(p)); };"
APPEL = "Appeler Kevin ou Xavier"


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as p:
        try:
            nav = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')

        def ouvrir(qui, js, params, attendre):
            """appli en démo, avec « js » joué juste après le paquet de démonstration (P = le paquet, L(id) = une ligne)"""
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
            pg = ctx.new_page()
            pg.erreurs = []
            pg.on('pageerror', lambda e: pg.erreurs.append(str(e)))
            demo = (RAC / 'sante6' / 'demo.js').read_text(encoding='utf8')
            ajout = "\n;(function () { var S6 = (window.ARVORIK && window.ARVORIK.sante6) || window.S6, P = S6.DEMO_PAQUET; function L(id) { return P.cartes[id.split('#')[0]].lignes.filter(function (l) { return l.id === id; })[0]; }\n" + js + "\n})();"
            pg.route('**/sante6/demo.js*', lambda r: r.fulfill(body=demo + ajout, content_type='application/javascript; charset=utf-8'))
            pg.goto(f'{base}index.html?demo={qui}&v6=tous#m/vaches_voir')
            pg.wait_for_selector('.bv', timeout=20000)
            # même chemin que le lien d'un message (« sante?carte=… ») : les paramètres arrivent à l'écran Santé
            pg.evaluate("p => { const S = ARVORIK.sante6, r = S.rendre; S.rendre = (el, ctx) => { S.rendre = r; Object.assign(ctx.params || (ctx.params = {}), p); return r(el, ctx); }; location.hash = 'm/sante'; }", params)
            pg.wait_for_selector(attendre, timeout=8000)
            pg.wait_for_timeout(500)
            return ctx, pg

        def jusqua_la_carte(pg):
            for _ in range(8):
                if not pg.locator('.s6-securite').count():
                    break
                if pg.locator('[data-q=poids]').count():
                    pg.fill('[data-q=poids]', '650'); pg.click('[data-a=poids][data-s=estime]')
                elif pg.locator('[data-q=nombre]').count():
                    pg.fill('[data-q=nombre]', '1'); pg.click('[data-a=q_nombre]')
                elif pg.locator('[data-a=quartiers_ok]').count():
                    pg.locator('[data-a=quartier]').first.click(); pg.click('[data-a=quartiers_ok]')
                else:
                    pg.click('[data-a=q_non]')
                pg.wait_for_timeout(120)

        def capture(pg, nom):
            pg.screenshot(path=str(CAPT / f'{nom}.png'), full_page=True)
            note(pg.evaluate('document.documentElement.scrollWidth') <= 390 and not pg.erreurs, f'{nom} : rien ne dépasse, aucune erreur ({pg.erreurs[:2]})')

        CARTE = '.s6-securite, .s6-carte, .s6-bloque'

        # ---------------- SD-1 : la veine ----------------
        if 'veine' in PARTIES:
            cas = [('absente', "delete L('X-05#4').voies_salarie;", True), ('vide', "L('X-05#4').voies_salarie = [];", False),
                   ('avec_veine', "L('X-05#4').voies_salarie = L('X-05#4').voies.slice();", True),
                   ('veine_seule', "var l = L('X-05#4'); l.voie = 'IV'; ['voies', 'voies_salarie', 'voie_texte'].forEach(function (k) { delete l[k]; });", False)]
            for filtre in ('', SANS_FILTRE):
                for nom, js, reste in cas:
                    n = f"liste {nom}{' (sans filtre)' if filtre else ''}"
                    ctx, pg = ouvrir('Elise', js + filtre, {'carte': 'X-05', 'numero': '3987'}, CARTE)
                    jusqua_la_carte(pg)
                    z = pg.locator('.s6-l[data-ligne="X-05#4"]')
                    t = z.inner_text()
                    note(pg.locator('.s6 [data-a=voie][data-v=IV]').count() == 0 and 'dans la veine' not in pg.inner_text('.s6'), f'{n} : la veine n\'est proposée nulle part')
                    if reste:
                        note(z.locator('[data-a=voie]').count() == 2 and 'dans le muscle' in t, f'{n} : les deux autres voies restent au choix')
                        z.locator('[data-a=voie]').first.click(); pg.wait_for_timeout(100)
                        note(z.locator('[data-a=voie][aria-pressed=true]').count() == 1, f'{n} : une voie permise se choisit')
                    else:
                        note(z.locator('[data-a=voie]').count() == 0 and 'En veine : pas par un salarié' in t and APPEL in t, f'{n} : pas de choix, « En veine : pas par un salarié » et la consigne d\'appel')
                    capture(pg, f"veine_{nom}{'_sans_filtre' if filtre else ''}")
                    ctx.close()
            ctx, pg = ouvrir('Kevin', cas[2][1], {'carte': 'X-05', 'numero': '3987'}, CARTE)
            jusqua_la_carte(pg)
            note(pg.locator('.s6-l[data-ligne="X-05#4"] [data-a=voie]').count() == 3, 'Kevin : les trois voies, comme avant')
            ctx.close()

        # ---------------- SD-2 : la carte incomplète ----------------
        if 'incomplete' in PARTIES:
            # carte entièrement incomplète ; puis carte où un geste incomplet, réservé ET en veine voisine avec des lignes complètes.
            # Les phrases chiffrées sont prises à d'autres lignes du paquet de démonstration (rien d'écrit ici).
            brut = "var s = L('X-01#2'); function mettre(c) { c.texte = {dose_et_consigne: 'TEMOIN ' + s.exemple.dose, rythme_duree: 'TEMOIN ' + s.rythme_texte, delai_lait: 'TEMOIN lait ' + s.delai.lait.texte, delai_viande: 'TEMOIN viande ' + s.delai.viande.texte, interdits: 'GARDE : jamais chez la bête pleine ; TEMOIN ' + s.exemple.dose + ' au plus.'}; c.consignes = ['GARDE : isoler la bête.', 'TEMOIN : donner ' + s.exemple.dose + '.']; }\n"
            vide = brut + "mettre(P.cartes['X-03']); L('X-03#1').texte_source = L('X-03#1').rythme_texte = 'TEMOIN ' + s.exemple.dose;"
            mixte = brut + "mettre(P.cartes['X-05']); var i = L('X-05#4'); i.a_completer = true; i.qui = ['veterinaire']; i.voie = 'IV'; i.voies = ['IV']; delete i.voies_salarie; i.texte_source = i.dose_texte = i.rythme_texte = 'TEMOIN ' + s.exemple.dose; i.delai.lait.texte = i.delai.viande.texte = 'TEMOIN ' + s.delai.lait.texte;"
            for qui in ('Elise', 'Kevin'):
                for filtre in ('', SANS_FILTRE) if qui == 'Elise' else ('',):
                    for code, js in (('X-03', vide), ('X-05', mixte)):
                        n = f"{qui}, {'carte vide' if code == 'X-03' else 'geste incomplet + réservé + en veine'}{' (sans filtre)' if filtre else ''}"
                        ctx, pg = ouvrir(qui, js + filtre, {'carte': code, 'numero': '3987'}, CARTE)
                        jusqua_la_carte(pg)
                        pg.evaluate("document.querySelectorAll('.s6 details').forEach(d => { d.open = true; })")
                        t = pg.inner_text('.s6')
                        note('TEMOIN' not in t, f'{n} : ni dose, ni rythme, ni délai, nulle part (textes dépliés)')
                        if code == 'X-03':      # rien de donnable : écran rouge, sans texte de carte
                            note('Pas ce traitement' in t and APPEL.lower() in t.lower() and pg.locator('[data-a=valider]').count() == 0, f'{n} : « Pas ce traitement », consigne d\'appel, pas de « valider »')
                            capture(pg, f"incomplete_{qui}_{code}{'_sans_filtre' if filtre else ''}")
                            ctx.close()
                            continue
                        # 26/12 (B3 du 2e contrôle) : le salarié ne lit plus aucune consigne libre d'une carte incomplète ; l'interdiction reste
                        note(('GARDE : isoler' in t) == (qui == 'Kevin') and 'GARDE : jamais' in t, f"{n} : {'consigne et interdit sans chiffre restent' if qui == 'Kevin' else 'pas de consigne libre, l interdiction reste'}")
                        s = pg.inner_text('.s6-source', timeout=3000)
                        note('Carte incomplète : pas de dose' in s and ('Appelle Xavier ou le vétérinaire.' if qui == 'Elise' else '. Appelle le vétérinaire.') in s, f'{n} : « Voir le texte de la carte » dit « Carte incomplète… » ({s[-90:]!r})')
                        if code == 'X-05':
                            note('talonnette' in t, f'{n} : la ligne complète de la même carte garde sa dose')
                        if qui == 'Elise' and not filtre:
                            note('TEMOIN' not in pg.evaluate(f"JSON.stringify(ARVORIK.sante6.paquet.courant.cartes['{code}'])"), f'{n} : rien non plus dans le paquet reçu par le téléphone')
                        capture(pg, f"incomplete_{qui}_{code}{'_sans_filtre' if filtre else ''}")
                        ctx.close()
            ctx, pg = ouvrir('Elise', '', {'carte': 'X-01', 'numero': '3987'}, CARTE)
            jusqua_la_carte(pg)
            pg.evaluate("document.querySelectorAll('.s6 details').forEach(d => { d.open = true; })")
            note('Dose' in pg.inner_text('.s6-source') and 'incomplète' not in pg.inner_text('.s6'), 'carte complète : le texte de la carte reste lisible, comme avant')
            ctx.close()

        # ---------------- SD-14 : « Fait » touché deux fois ----------------
        if 'trop_tot' in PARTIES:
            NOTEES = "S6.dites = []; setTimeout(function () { var d = S6.demo.v6_administration; ARVORIK.modules.sante.demo['sante.v6_administration'] = ARVORIK.modules.sante.demo.v6_administration = S6.demo.v6_administration = function (x, c) { var r = d(x, c); S6.dites.push(x.ligne + ' n' + x.n); return r; }; }, 1500);"
            dites = lambda pg: pg.evaluate("ARVORIK.sante6.dites")
            # le soin de démonstration commencé hier : la prise du jour, puis un 2e toucher au même endroit
            for qui in ('Elise', 'Kevin'):
                ctx, pg = ouvrir(qui, NOTEES, {'soin6': 's_demo3550'}, '.s6-soin [data-a=fait]')
                pg.wait_for_timeout(1500)
                note('demain' in pg.inner_text('.s6-soin') and pg.locator('.s6-soin [data-a=fait]').count() == 1, f'{qui} : la prise de demain est montrée, sans bouton « Fait »')
                b = pg.locator('.s6-soin [data-a=fait]').first.bounding_box()
                x, y = b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
                pg.mouse.click(x, y); pg.wait_for_timeout(250); pg.mouse.click(x, y); pg.wait_for_timeout(1300)
                note(len(dites(pg)) == 1 and 'Noté' in pg.inner_text('.s6-soin'), f'{qui} : deux touchers, une seule prise notée ({dites(pg)})')
                pg.locator('.s6-soin [data-a=fait]').count() and pg.locator('.s6-soin [data-a=fait]').first.click()
                pg.wait_for_timeout(500)
                note(len(dites(pg)) == 1 and 'Trop tôt : cette prise est prévue' in pg.inner_text('.s6-soin'), f'{qui} : la prise de demain ne se note pas ; « Trop tôt : cette prise est prévue … »')
                capture(pg, f'trop_tot_{qui}')
                ctx.close()
            # carte dont une ligne commence demain : « C'est fait » ne note que les lignes du jour
            ctx, pg = ouvrir('Elise', NOTEES + "L('X-01#2').debut_h = L('X-01#1').intervalle_h; L('X-01#2').condition = {texte: '', si: []};", {'carte': 'X-01', 'numero': '3987'}, CARTE)
            pg.wait_for_timeout(1500)
            jusqua_la_carte(pg)
            for _ in range(pg.locator('[data-a=lu]').count()):
                pg.locator('[data-a=lu]').first.click(); pg.wait_for_timeout(100)
            pg.click('[data-a=valider]'); pg.wait_for_selector('.s6-fiche', timeout=5000)
            for c in ('horizon', 'traite', 'marque'):
                pg.check(f'[data-c={c}]'); pg.wait_for_timeout(100)
            note('Produit B' not in pg.locator('.s6-coche', has_text='Traite').last.inner_text(), 'ligne qui commence demain : pas dans « Traite »')
            pg.click('[data-a=c_est_fait]'); pg.wait_for_timeout(600)
            t = pg.inner_text('.s6-fiche')
            note(dites(pg) == ['X-01#1 n1'] and '1re administration faite' in t, f"« C'est fait » : seule la ligne du jour est notée ({dites(pg)})")
            note('demain' in t and 'Produit B' in t.split('Prochains gestes')[-1], 'la ligne de demain est dans « Prochains gestes »')
            capture(pg, 'trop_tot_fiche')
            ctx.close()

        # ---------------- 2e passe (contrôle qualité) ----------------
        if 'passe2' in PARTIES:
            # ligne à compléter « sans objet » (F2), phrases libres (F1), détail et citation (F7) ; la ligne 1 reste complète
            piege = "var c = P.cartes['X-05'], i = L('X-05#4'); i.a_completer = true; ['lait', 'viande'].forEach(function (k) { c.lignes.forEach(function (l) { l.delai[k].type = 'sans_objet'; l.delai[k].h = 0; }); }); c.consignes = ['GARDE : isoler la bête.', 'TEMOIN renouveler plus tard, deux fois.']; c.texte.interdits = 'Produit D interdit chez la bête pleine (TEMOIN J1) ; TEMOIN abattoir';"
            for qui in ('Elise', 'Xavier'):
                for filtre in ('', SANS_FILTRE):
                    n = f"{qui}{' (sans filtre)' if filtre else ''}"
                    ctx, pg = ouvrir(qui, piege + filtre, {'carte': 'X-05', 'numero': '3987'}, CARTE)
                    jusqua_la_carte(pg)
                    pg.evaluate("document.querySelectorAll('.s6 details').forEach(d => { d.open = true; })")
                    t = pg.inner_text('.s6')
                    note('TEMOIN' not in t and ('GARDE : isoler' in t) == (qui == 'Xavier') and 'Produit D interdit chez la bête pleine' in t, f'{n} : phrases à nombre en lettres, rythme ou abattoir retirées ; l\'interdit sans chiffre reste')
                    note('ne sont pas montrées' in t, f'{n} : l\'écran dit que des consignes manquent')
                    d = pg.inner_text('.s6-delais')
                    a_qui = 'à Xavier' if qui == 'Elise' else 'au vétérinaire'
                    note('aucun délai' not in t and 'pas de lait jeté' not in t and d.count(f'Délai : carte incomplète, demande {a_qui}.') == 2, f'{n} : jamais « aucun délai » ({d!r})')
                    note(('Appelle Xavier' not in t and 'Appelle le vétérinaire.' in t) if qui == 'Xavier' else 'Appelle Xavier ou le vétérinaire.' in t, f'{n} : la phrase dit qui appeler')
                    capture(pg, f"passe2_{qui}{'_sans_filtre' if filtre else ''}")
                    ctx.close()
            # la fiche de soin (le salarié valide la ligne complète) dit la même chose
            ctx, pg = ouvrir('Elise', piege + "c.lignes = [L('X-05#1'), i];", {'carte': 'X-05', 'numero': '3987'}, CARTE)
            jusqua_la_carte(pg)
            for _ in range(pg.locator('[data-a=lu]').count()):
                pg.locator('[data-a=lu]').first.click(); pg.wait_for_timeout(100)
            pg.click('[data-a=valider]', timeout=5000); pg.wait_for_selector('.s6-fiche', timeout=5000)
            t = pg.inner_text('.s6-fiche')
            note(t.count('Délai : carte incomplète, demande à Xavier.') == 2 and 'aucun délai' not in t, 'fiche de soin : « Délai : carte incomplète, demande à Xavier. », jamais « aucun délai »')
            capture(pg, 'passe2_fiche')
            ctx.close()
            # carte complète : « aucun délai » reste
            ctx, pg = ouvrir('Elise', "P.cartes['X-05'].lignes = [L('X-05#1')];", {'carte': 'X-05', 'numero': '3987'}, CARTE)
            jusqua_la_carte(pg)
            note('aucun délai' in pg.inner_text('.s6-delais'), 'carte complète : « aucun délai » reste, comme avant')
            ctx.close()

        # ---------------- 3e passe : statut seul (B1), voies (B2), condition (A1) ----------------
        if 'b1b2' in PARTIES:
            seul = "var c = P.cartes['X-01']; c.statut = 'a_completer'; c.consignes = ['TEMOIN au lever']; c.lignes.forEach(function (l) { l.mode = 'fixe'; l.dose_fixe = 7777; l.ml_par_kg = null; l.exemple = null; l.condition = {texte: 'TEMOIN', si: []}; l.voie = 'IM'; ['texte_source', 'dose_texte', 'rythme_texte'].forEach(function (k) { l[k] = 'TEMOIN'; }); });"
            for nom, js in (('statut seul', seul), ('sans aucune ligne', "var c = P.cartes['X-01']; c.statut = 'a_completer'; c.lignes = []; c.consignes = ['TEMOIN'];")):
                for filtre in ('', SANS_FILTRE):
                    n = f"Elise, {nom}{' (sans filtre)' if filtre else ''}"
                    ctx, pg = ouvrir('Elise', js + filtre, {'carte': 'X-01', 'numero': '3987'}, CARTE)
                    jusqua_la_carte(pg)
                    pg.evaluate("document.querySelectorAll('.s6 details').forEach(d => { d.open = true; })")
                    t = pg.inner_text('.s6')
                    note('TEMOIN' not in t and '7777' not in t.replace(' ', '').replace('\u202f', '') and 'aucun délai' not in t and 'pas de lait jeté' not in t, f'{n} : ni dose, ni condition, ni « aucun délai »')
                    note(APPEL.lower() in t.lower() or 'Appelle Xavier' in t, f'{n} : qui appeler est écrit')
                    note(pg.locator('[data-a=valider], .s6 [data-a=voie]').count() == 0 and 'Aucun médicament' not in t, f'{n} : rien à valider, pas de voie')
                    capture(pg, f"b1_{nom.replace(' ', '_')}{'_sans_filtre' if filtre else ''}")
                    ctx.close()
            # carte mixte : la ligne incomplète ne dit ni sa condition ni sa voie, la phrase « Carte incomplète » est lisible sans déplier
            ctx, pg = ouvrir('Elise', "var i = L('X-05#4'); i.a_completer = true; i.condition = {texte: 'TEMOIN', si: []};", {'carte': 'X-05', 'numero': '3987'}, CARTE)
            jusqua_la_carte(pg)
            z = pg.locator('.s6-l[data-ligne="X-05#4"]')
            note('TEMOIN' not in pg.inner_text('.s6') and z.locator('.s6-cond, [data-a=voie]').count() == 0 and z.locator('.s6-voie').inner_text() == '', 'carte mixte : ni condition, ni voie sur la ligne incomplète')
            note('Carte incomplète : pas de dose' in pg.locator('.s6-l').first.inner_text(), 'carte mixte : « Carte incomplète » en haut')
            capture(pg, 'b1_mixte')
            ctx.close()
            for v, mot in (('I.V.', 'En veine : pas par un salarié'), ('IVL', 'En veine : pas par un salarié'), ('à la jugulaire', 'En veine : pas par un salarié'), ('zzz', 'appelle Xavier ou Kevin')):
                for filtre in ('', SANS_FILTRE):
                    n = f"voie « {v} »{' (sans filtre)' if filtre else ''}"
                    ctx, pg = ouvrir('Elise', f"var l = L('X-05#4'); ['voies', 'voies_salarie', 'voie_texte'].forEach(function (k) {{ delete l[k]; }}); l.voie = '{v}';" + filtre, {'carte': 'X-05', 'numero': '3987'}, CARTE)
                    jusqua_la_carte(pg)
                    z = pg.locator('.s6-l[data-ligne="X-05#4"]'); t = z.inner_text()
                    note(mot in t and v not in t.replace(mot, '') and z.locator('[data-a=voie]').count() == 0 and APPEL in t, f'{n} : fermée ({t[:120]!r})')
                    ctx.close()

        nav.close()
    srv.shutdown()
    print(f'\nsante1_v6_playwright ({", ".join(PARTIES)}) : {len(ok)} OK, {len(ko)} ECHEC. Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
