"""Test navigateur de la carte de soin v7 (un produit par besoin) et du stock, appli en mode démo « &v7=1 », 390 × 844.
   python3 tests/sante7_carte_playwright.py [dossier_captures]
   Paquet et stock INVENTÉS (tests/donnees/sante7_paquet_FAUX.json). Échoue s'il y a une erreur dans la console. """
import pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'sante7_captures'
CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []

# le stock de démo est modifiable (window.__mut) ; chaque envoi « date_produit » / « arreter » / « velage » est compté
ESPION = """() => { const S = ARVORIK.sante6, m = ARVORIK.modules.sante.demo; window.__envois = [];
  const st = S.demo.v6_stock;
  const stock = (d, c) => { const r = st(d, c); if (r && r.stock) Object.entries(window.__mut || {}).forEach(([p, v]) => Object.assign(r.stock.produits[p], v)); return r; };
  S.demo.v6_stock = m.v6_stock = m['sante.v6_stock'] = stock;
  ['v6_date_produit', 'v6_velage', 'v6_arreter', 'v6_valider'].forEach(k => { const f = S.demo[k]; const g = (d, c) => { window.__envois.push([k, d]); return f(d, c); };
    m[k] = m['sante.' + k] = g; if (k !== 'v6_valider') S.demo[k] = g; }); }"""


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK    ' if c else 'ECHEC ') + m, flush=True)


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        n = [0]
        POIDS = [650]

        def nouvelle(qui, mut=None):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
            pg = ctx.new_page()
            pg.set_default_timeout(15000)
            pg.erreurs = []
            pg.on('console', lambda m: pg.erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: pg.erreurs.append(f'pageerror: {e}'))
            pg.goto(f'{base}index.html?demo={qui}&v6=tous&v7=1#m/vaches_voir')
            pg.wait_for_selector('.bv', timeout=30000)
            pg.wait_for_timeout(600)
            pg.evaluate(ESPION)
            pg.evaluate('m => window.__mut = m', mut or {})
            return ctx, pg

        def cap(pg, nom):
            n[0] += 1
            pg.wait_for_timeout(200)
            pg.screenshot(path=str(CAPT / f's20c_{n[0]:02d}_{nom}.png'), full_page=True)
            note(pg.evaluate('document.documentElement.scrollWidth') <= 390, f'{nom} : rien ne dépasse à droite')

        ecran = lambda pg: pg.evaluate("(() => { const s = document.querySelector('.s6'); const e = s && s.closest('[data-ecran]'); return e ? e.dataset.ecran : ''; })()")
        texte = lambda pg: pg.inner_text('.s6')
        besoin = lambda pg, b: pg.inner_text(f'[data-besoin={b}]') if pg.locator(f'[data-besoin={b}]').count() else ''
        envois = lambda pg, k: pg.evaluate('k => window.__envois.filter(x => x[0] === k).map(x => x[1])', k)

        def ouvrir(pg, lien):
            pg.evaluate("l => { const b = document.createElement('button'); b.dataset.ouvrir = l; document.body.appendChild(b); b.click(); b.remove(); }", lien)

        def carte(pg, code, numero, poids=650):
            ouvrir(pg, f'sante?carte={code}&numero={numero}')
            pg.wait_for_selector('.s6-carte, .s6-securite, .s6-bloque')
            pg.wait_for_timeout(500)
            POIDS[0] = poids

        def repondre(pg, regles, maxi=8):
            """poids, puis questions oui / non : {morceau du texte: True/False}, sinon Non"""
            for _ in range(maxi):
                if ecran(pg) != 'question':
                    return
                if pg.locator('[data-q=poids]').count():
                    pg.fill('[data-q=poids]', str(POIDS[0])); pg.click('[data-a=poids][data-s=estime]')
                elif pg.locator('[data-q=nombre]').count():
                    pg.fill('[data-q=nombre]', '100'); pg.click('[data-a=q_nombre]')
                elif pg.locator('[data-a=q_oui]').count():
                    q = pg.inner_text('.s6-q').lower()
                    pg.click('[data-a=q_oui]' if next((v for k, v in regles.items() if k in q), False) else '[data-a=q_non]')
                else:
                    return
                pg.wait_for_timeout(250)

        # A. salarié : un produit par besoin, raison, « Pas trouvé », péremption déjà connue
        ctx, pg = nouvelle('Elise')
        carte(pg, 'Z-01', '9001', 450); repondre(pg, {'pleine': False})
        ab = besoin(pg, 'antibiotique')
        note(ecran(pg) == 'carte' and pg.locator('[data-besoin=antibiotique] .s6-l').count() == 1 and pg.locator('[data-besoin=anti_inflammatoire] .s6-l').count() == 1, f'Z-01 : un seul produit par besoin ({ecran(pg)})')
        premier = pg.inner_text('[data-besoin=antibiotique] .s6-l-h b')
        note(pg.locator('[data-besoin=antibiotique] .s6-pourquoi-p').count() == 1, f'la raison du choix est écrite ({premier})')
        note('FAUX signes' in texte(pg) and 'Voir la ligne du produit choisi' not in pg.inner_text('.s6-signes'), 'les signes « appeler » sont visibles, sans « Voir la ligne… »')
        h = pg.evaluate("Math.min(...[...document.querySelectorAll('.s6-manque, .s6-ecartes summary, .s6-autres summary')].map(x => x.getBoundingClientRect().height))")
        note(h >= 44, f'boutons et replis de 44 px au moins ({h})')
        cap(pg, 'carte_salarie')
        pg.evaluate("() => { const b = document.querySelector('[data-besoin=antibiotique] [data-a=pas_trouve]'); b.click(); const c = document.querySelector('[data-besoin=antibiotique] [data-a=pas_trouve]'); if (c) c.click(); }")
        pg.wait_for_timeout(600)
        note('Xavier est prévenu. Voici le suivant.' in texte(pg), 'message « Xavier est prévenu »')
        repondre(pg, {})
        second = pg.inner_text('[data-besoin=antibiotique] .s6-l-h b')
        e = envois(pg, 'v6_date_produit')
        note(second != premier, f'« Pas trouvé » : le suivant ({second})')
        note(len(e) == 1 and e[0]['type'] == 'pas_trouve' and e[0]['carte'] == 'Z-01' and e[0]['animal'] == '9001', f'deux touches rapides : un seul envoi ({len(e)})')
        pg.click('.s6 [data-a=retour]'); pg.wait_for_timeout(300)
        repondre(pg, {})
        for _ in range(3):
            if ecran(pg) == 'carte' and pg.inner_text('[data-besoin=antibiotique] .s6-l-h b') == premier: break
            pg.click('.s6 [data-a=retour]'); pg.wait_for_timeout(300)
        note(ecran(pg) == 'carte' and pg.inner_text('[data-besoin=antibiotique] .s6-l-h b') == premier, 'Retour défait « Pas trouvé »')
        pg.click('[data-a=valider]'); pg.wait_for_selector('.s6-fiche')
        f = envois(pg, 'v6_valider')
        note(len(f) == 1 and 'options' in f[0] and 'etat' in f[0] and len([x for x in envois(pg, 'v6_date_produit') if x['type'] == 'peremption']) == 0, 'date connue : aucun toucher de plus ; la fiche envoie etat et options')
        note(pg.locator('[data-a=fiche_manque]').count() == 1, 'fiche : « Périmé ou pas trouvé » tant que rien n\'est noté fait')
        pg.click('[data-a=fiche_manque]'); pg.wait_for_timeout(200)
        pg.locator('[data-a=fiche_changer][data-r=pas_trouve]').first.click(); pg.wait_for_timeout(1500)
        if ecran(pg) != 'carte': print('ETAT:', ecran(pg), texte(pg), pg.erreurs)
        repondre(pg, {})
        a = envois(pg, 'v6_arreter')
        note(len(a) == 1 and a[0]['raison'] == "Pas trouvé dans l'armoire" and pg.inner_text('[data-besoin=antibiotique] .s6-l-h b') != premier, 'depuis la fiche : le soin s\'arrête, la carte rouvre sur le suivant')
        note(not pg.erreurs, f'A : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # B. stock : à zéro → le suivant ; antibiotique à zéro → APPELER, rien à valider
        ctx, pg = nouvelle('Elise', {'P-902': {'stock': 0}})
        carte(pg, 'Z-01', '9002', 450); repondre(pg, {})
        t = besoin(pg, 'antibiotique')
        note('Produit fictif A' in pg.inner_text('[data-besoin=antibiotique] .s6-l-h b'), 'produit à zéro : le suivant')
        pg.click('[data-besoin=antibiotique] .s6-ecartes summary'); pg.wait_for_timeout(100)
        note('Produit fictif B : à zéro' in besoin(pg, 'antibiotique'), '« Pourquoi pas un autre ? » : à zéro')
        ctx.close()
        ctx, pg = nouvelle('Elise', {'P-901': {'stock': 0}, 'P-902': {'stock': 0}, 'P-903': {'stock': 0}})
        carte(pg, 'Z-01', '9003', 450); repondre(pg, {})
        t = texte(pg)
        note(ecran(pg) == 'carte' and pg.locator('.s6-appeler').count() >= 1 and 'APPELER' in t, f'antibiotique à zéro : APPELER ({ecran(pg)})')
        note(pg.locator('[data-besoin=anti_inflammatoire] .s6-dose').count() == 0 and pg.locator('[data-a=valider]').count() == 0, 'aucune dose d\'anti-inflammatoire, pas de bouton « Je valide »')
        cap(pg, 'appeler')
        note(not pg.erreurs, f'B : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # C. direction : une voie à la fois (P2)
        ctx, pg = nouvelle('Kevin', {'P-902': {'stock': 0}})
        carte(pg, 'Z-01', '9004', 700); repondre(pg, {})
        note(pg.locator('[data-besoin=anti_inflammatoire] .s6-l').count() == 1, 'Kevin, 700 kg : une seule ligne d\'anti-inflammatoire')
        note('Ordonnance déclarée, pas encore vue' in texte(pg), 'direction : « ordonnance dite, pas encore vue »')
        pg.click('[data-besoin=anti_inflammatoire] .s6-autres summary'); pg.locator('[data-besoin=anti_inflammatoire] [data-a=forcer]').first.click(); pg.wait_for_timeout(300)
        note(pg.locator('[data-besoin=anti_inflammatoire] .s6-l').count() == 1, '« Choisir un autre » : toujours une seule ligne')
        cap(pg, 'carte_kevin')
        note(not pg.erreurs, f'C : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # D. P6 : la question avant la dose ; E. A5
        ctx, pg = nouvelle('Elise')
        carte(pg, 'Z-02', '9005', 700)
        if pg.locator('[data-q=poids]').count(): pg.fill('[data-q=poids]', '700'); pg.click('[data-a=poids][data-s=estime]'); pg.wait_for_timeout(300)
        note(ecran(pg) == 'question' and pg.locator('.s6-dose').count() == 0, 'P6 : la question avant toute dose')
        pg.click('[data-a=q_non]'); pg.wait_for_timeout(300); repondre(pg, {})
        note(ecran(pg) == 'carte' and 'APPELER' in texte(pg) and pg.locator('.s6-dose').count() == 0, '« Non » : APPELER, aucune dose')
        pg.click('.s6 [data-a=retour]'); pg.wait_for_timeout(300)
        for _ in range(3):
            if ecran(pg) == 'question' and 'rumine' in pg.inner_text('.s6-q'):
                break
            pg.click('.s6 [data-a=retour]'); pg.wait_for_timeout(300)
        pg.click('[data-a=q_oui]'); pg.wait_for_timeout(300); repondre(pg, {})
        note(ecran(pg) == 'carte' and pg.locator('.s6-dose').count() == 1, '« Oui » : la dose')
        carte(pg, 'Z-03', '9006', 650); repondre(pg, {'pleine': False})
        note(ecran(pg) == 'carte' and pg.locator('[data-besoin=antibiotique] .s6-l').count() == 1 and pg.locator('[data-a=valider]').count() == 1, 'A5 : vache vide, une ligne sans dose ne ferme pas la carte')
        carte(pg, 'Z-03', '9007', 650); repondre(pg, {'pleine': True})
        note(ecran(pg) == 'carte' and 'APPELER' in texte(pg) and pg.locator('[data-besoin=antibiotique] .s6-dose').count() == 0, 'A5 : vache pleine : appeler')
        note(not pg.erreurs, f'D : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # F. appeler avant
        ctx, pg = nouvelle('Elise', {'P-902': {'stock': 0}})
        carte(pg, 'Z-05', '9008', 650); repondre(pg, {'premier': True})
        note("D'abord, appeler" in texte(pg) and pg.locator('[data-besoin=antibiotique] .s6-dose').count() == 0, f'« D\'abord, appeler » : pas de dose ({ecran(pg)})')
        cap(pg, 'appeler_avant')
        pg.click('[data-a=pas_disponibles]'); pg.wait_for_timeout(300); repondre(pg, {'premier': True})
        note(pg.locator('[data-besoin=antibiotique] .s6-dose').count() >= 1, '« Ils ne sont pas disponibles » : la dose s\'ouvre')
        note(not pg.erreurs, f'F : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # G. date de péremption à la première utilisation
        sans = {'P-901': {'perime_le': None}, 'P-902': {'perime_le': None}, 'P-904': {'perime_le': None}}
        ctx, pg = nouvelle('Elise', sans)
        carte(pg, 'Z-01', '9009', 450); repondre(pg, {})
        pg.click('[data-a=valider]'); pg.wait_for_timeout(300)
        note(ecran(pg) == 'peremption' and 'Regarde la date sur Produit fictif A' in texte(pg), f'première utilisation : la date est demandée ({ecran(pg)})')
        cap(pg, 'date')
        pg.click('[data-a=date_ok]'); pg.wait_for_timeout(200)
        note(ecran(pg) == 'peremption', '« Continuer » sans date : rien ne passe')
        pg.select_option('[data-q=mois]', '1'); pg.select_option('[data-q=annee]', '2026') if pg.locator('[data-q=annee] option[value="2026"]').count() else None
        annee = pg.evaluate('new Date().getFullYear()')
        pg.select_option('[data-q=annee]', str(annee + 2)); pg.select_option('[data-q=mois]', '6')
        pg.click('[data-a=date_ok]'); pg.wait_for_timeout(300)
        note(ecran(pg) == 'peremption' and 'Produit fictif D' in texte(pg), 'bonne date : le produit suivant à dater')
        pg.click('[data-a=date_illisible]'); pg.wait_for_selector('.s6-fiche')
        e = envois(pg, 'v6_date_produit')
        note([x['type'] for x in e] == ['peremption', 'illisible'] and e[0]['date'] == f'{annee + 2}-06-30', f'envoyé : dernier jour du mois, puis « illisible » ({[x["type"] for x in e]})')
        carte(pg, 'Z-01', '9010', 450); repondre(pg, {})
        pg.click('[data-a=valider]'); pg.wait_for_selector('.s6-fiche')
        note(len(envois(pg, 'v6_date_produit')) == 2, 'date donnée : plus redemandée')
        note(not pg.erreurs, f'G : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()
        ctx, pg = nouvelle('Elise', sans)
        carte(pg, 'Z-01', '9011', 450); repondre(pg, {})
        avant = len(envois(pg, 'v6_valider'))
        pg.click('[data-a=valider]'); pg.wait_for_timeout(300)
        annee = pg.evaluate('new Date().getFullYear()')
        # une année passée n'est pas dans la liste : ajoutée ici pour lire un flacon périmé, quel que soit le mois du jour
        pg.evaluate("a => document.querySelector('[data-q=annee]').add(new Option(a, a))", str(annee - 1))
        pg.select_option('[data-q=annee]', str(annee - 1)); pg.select_option('[data-q=mois]', '1')
        pg.click('[data-a=date_ok]'); pg.wait_for_timeout(400)
        note('Mets-le de côté. Xavier est prévenu.' in texte(pg), '« Mets-le de côté. Xavier est prévenu. »')
        repondre(pg, {})
        note(ecran(pg) == 'carte' and 'Produit fictif B' in pg.inner_text('[data-besoin=antibiotique] .s6-l-h b'), f'périmé : le produit suivant ({ecran(pg)})')
        note(len(envois(pg, 'v6_valider')) == avant, 'périmé : aucun soin noté')
        note(not pg.erreurs, f'G2 : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()

        # H. sans réseau : la carte, « Pas trouvé », la validation ; tout part ensuite, une seule fois
        ctx, pg = nouvelle('Elise')
        carte(pg, 'Z-01', '9012', 450); repondre(pg, {})
        ctx.set_offline(True)
        carte(pg, 'Z-01', '9013', 450); repondre(pg, {})
        note(ecran(pg) == 'carte' and pg.locator('.s6-stock').count() == 1 and 'Stock ' in pg.inner_text('.s6-stock'), f'hors réseau : dernier stock, avec son heure')
        pg.locator('[data-besoin=antibiotique] [data-a=pas_trouve]').click(); pg.wait_for_timeout(400); repondre(pg, {})
        pg.click('[data-a=valider]'); pg.wait_for_selector('.s6-fiche')
        note('gardé dans le téléphone' in texte(pg), 'hors réseau : la fiche est gardée dans le téléphone')
        ctx.set_offline(False)
        pg.evaluate("dispatchEvent(new Event('online'))"); pg.wait_for_timeout(2500)
        note(len(envois(pg, 'v6_date_produit')) == 1 and len(envois(pg, 'v6_valider')) == 1, f'réseau revenu : chaque envoi une seule fois ({len(envois(pg, "v6_date_produit"))}, {len(envois(pg, "v6_valider"))})')
        bad = [x for x in pg.erreurs if 'ERR_INTERNET_DISCONNECTED' not in x]
        note(not bad, f'H : aucune erreur console ({bad[:3]})')
        ctx.close()

        # I. tarissement : les 4 quartiers, pas de date avant le vêlage, « Elle a vêlé »
        ctx, pg = nouvelle('Kevin', {'P-907': {'stock': 20}})
        carte(pg, 'Z-04', '9014', 650); repondre(pg, {})
        t = texte(pg)
        note(ecran(pg) == 'carte' and 'la date sera calculée au vrai vêlage' in t and 'au moins' not in pg.inner_text('.s6-delais'), f'tarissement : pas de date avant le vêlage ({ecran(pg)})')
        note(pg.locator('[data-a=changer_quartier]').count() == 0, 'tarissement : le quartier n\'est pas demandé')
        cap(pg, 'tarissement')
        pg.click('[data-a=valider]'); pg.wait_for_selector('.s6-fiche')
        note('calculée au vrai vêlage' in texte(pg), 'fiche : la date sera calculée au vêlage')
        q = envois(pg, 'v6_valider')[0].get('quartiers')
        note(q and len(q) == 4, f'les 4 quartiers sur la fiche ({q})')
        pg.check('[data-c=horizon]'); pg.wait_for_timeout(100); pg.check('[data-c=traite]'); pg.wait_for_timeout(100)
        pg.click('[data-a=c_est_fait]'); pg.wait_for_timeout(500)
        pg.click('[data-a=fin_soin]'); pg.wait_for_selector('.bv'); pg.wait_for_timeout(300)
        ouvrir(pg, 'sante'); pg.wait_for_selector('.s6-accueil'); pg.wait_for_timeout(600)
        note(pg.locator('.s6-taries').count() == 1 and 'vêlage (1)' in pg.inner_text('.s6-taries summary'), 'accueil : « Taries : lait à calculer au vêlage (1) »')
        note(pg.locator('.s6-listes:not(.s6-taries)').count() >= 1, 'accueil direction : bloc « Pharmacie » replié')
        cap(pg, 'accueil')
        pg.click('.s6-taries summary'); pg.click('.s6-taries [data-a=soin]'); pg.wait_for_selector('.s6-velage')
        pg.click('[data-a=velee]'); pg.click('[data-a=velage_jour][data-d="0"]'); pg.wait_for_selector('.s6-velage-fin')
        note('Lait jeté jusqu' in pg.inner_text('.s6-velage-fin') and len(envois(pg, 'v6_velage')) == 1, f'« Elle a vêlé » : la date de fin du lait en grand')
        cap(pg, 'velage')
        note(not pg.erreurs, f'I : aucune erreur console ({pg.erreurs[:3]})')
        ctx.close()
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
