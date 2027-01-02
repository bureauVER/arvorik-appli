"""H-2 : les écrans TRAITER, ATTENDRE, « Avant de traiter », BHB et CMT, page seule sans serveur (téléphone 390 × 844).
   flock /tmp/navigateur-0.lock python3 tests/h2_reponse_playwright.py [dossier_captures]
   Tout est inventé (vaches 98xx, « Produit X »)."""
import pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'h2_captures'
CAPT.mkdir(parents=True, exist_ok=True)
OK, KO, ERREURS = [], [], []
MECHANT = '<img src=x onerror="window.PIRATE=1">'


def voir(nom, cond, detail=''):
    (OK if cond else KO).append(nom)
    if not cond:
        print('ÉCHEC', nom, detail)


with sync_playwright() as p:
    srv = serveur()
    url = f'http://127.0.0.1:{srv.server_address[1]}/tests/h2_reponse.html'
    nav = p.chromium.launch()
    pg = nav.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, timezone_id='Europe/Paris')
    pg.on('pageerror', lambda e: ERREURS.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and ERREURS.append(m.text))

    def neuf():
        pg.goto(url)
        pg.evaluate('localStorage.clear()')

    ev = pg.evaluate
    J = lambda quoi: [x for x in ev('J') if x[0] == quoi]
    texte = lambda: pg.inner_text('#vue')

    def propre(nom):
        voir(nom + ' : rien de côté à 390 px', ev('document.documentElement.scrollWidth') <= 390, ev('document.documentElement.scrollWidth'))
        petits = ev("""Array.from(document.querySelectorAll('#vue button, #vue summary, #vue a, #vue input, #vue label.s6-coche'))
            .filter(e => e.offsetParent && e.type !== 'checkbox').map(e => [e.textContent.trim().slice(0, 30), e.getBoundingClientRect().height])
            .filter(x => x[1] < 43.5)""")
        voir(nom + ' : boutons de 44 px au moins', not petits, petits)
        petites = ev("""Array.from(document.querySelectorAll('#vue .s6-rep')).filter(e => e.offsetParent && e.getBoundingClientRect().height < 63.5).map(e => e.textContent)""")
        voir(nom + ' : réponses de 64 px au moins', not petites, petites)

    bouton = lambda: pg.locator('.sr-fait')
    coche = lambda: pg.click('.sr-horizon')

    # ---- 3 touchers : « Non, aucune » → case → « C'est fait »
    neuf()
    ev('voirGardes()')
    propre('gardes')
    pg.screenshot(path=str(CAPT / '1_avant_de_traiter.png'), full_page=True)
    pg.click('text=Non, aucune')
    voir('choix « aucune » une fois', J('choix') == [['choix', 'aucune']])
    t = texte()
    for attendu in ['TRAITER', 'Mammite grade 1 ou 2 · carte M-01A', '① Produit X', 'dans le muscle', '35 mL', '2 piqûres : 18 mL + 17 mL', 'À refaire :', "Lait à jeter jusqu'au", 'Pas de viande avant le', 'Saisi dans Horizon, lait séparé']:
        voir('traiter montre ' + attendu, attendu in t, t)
    voir('à refaire : 2 dates (pas celle d\'aujourd\'hui)', pg.inner_text('.s6-quand').count(' à ') == 2, pg.inner_text('.s6-quand'))
    voir('case vide : bouton gris', bouton().is_disabled())
    propre('traiter')
    pg.screenshot(path=str(CAPT / '2_traiter.png'), full_page=True)
    coche()
    voir('case cochée : bouton actif', not bouton().is_disabled())
    ev("document.querySelector('.sr-fait').click(); document.querySelector('.sr-fait') && document.querySelector('.sr-fait').click()")
    voir('deux touchers rapides : 1 appel', len(J('faire')) == 1, J('faire'))
    voir('envoi : saisi_horizon + lignes', J('faire')[0][1] == {'saisi_horizon': True, 'quantites': {}, 'lignes': ['L1']}, J('faire'))
    pg.wait_for_selector('.sr-ok')
    voir('confirmation', "C'est fait. Kevin et Xavier le voient." in texte() and 'Terminé' in texte())
    pg.click('.sr-fini')
    voir('« Terminé » n\'écoute pas tout de suite (double toucher)', not J('fini'))
    pg.wait_for_timeout(600)
    pg.click('.sr-fini')
    voir('terminé', len(J('fini')) == 1)
    ev('voirTraiter(T)')
    voir('retour puis même écran : déjà fait, pas de 2e appel', pg.locator('.sr-fait').count() == 0 and len(J('faire')) == 1 and "C'est fait." in texte())

    # même diagnostic, objet T refabriqué, même après réouverture de l'appli
    neuf()
    ev("window.fab = () => T_({An: {numero: '9801', cat: 'vache', session: 's1', donnes: [], aimants: []}}); voirTraiter(fab())")
    coche(); bouton().click(); pg.wait_for_selector('.sr-ok')
    ev('voirTraiter(fab())')
    voir('T refabriqué : déjà fait', pg.locator('.sr-fait').count() == 0)
    pg.reload()
    ev("voirTraiter(T_({An: {numero: '9801', cat: 'vache', session: 's1', donnes: [], aimants: []}}))")
    voir('appli rouverte : déjà fait', pg.locator('.sr-fait').count() == 0)

    # ---- réseau lent : 3 touchers = 1 appel ; écran redessiné pendant l'attente
    neuf()
    ev("MODE.faire = 'lent'; voirTraiter(T_())")
    coche()
    for _ in range(3):
        ev("document.querySelector('.sr-fait').click()")
    voir('3 touchers pendant l\'attente : 1 appel', len(J('faire')) == 1)
    voir('« J\'enregistre… »', bouton().inner_text() == "J'enregistre…" and bouton().is_disabled())
    ev('voirTraiter(T)')
    voir('redessiné pendant l\'attente : toujours en cours', bouton().is_disabled() and "J'enregistre" in texte())
    ev('LIBERER.forEach(f => f())')
    pg.wait_for_selector('.sr-ok')
    voir('réponse arrivée : 1 seul appel', len(J('faire')) == 1)

    # ---- sans réseau
    neuf()
    ev("MODE.faire = 'reseau'; voirTraiter(T_())")
    coche(); bouton().click(); pg.wait_for_selector('.sr-ok')
    voir('sans réseau : gardé dans le téléphone', "C'est fait. Pas de réseau : c'est gardé dans le téléphone." in texte())

    # ---- erreur puis reprise
    neuf()
    ev("MODE.faire = 'erreur'; voirTraiter(T_())")
    coche(); bouton().click()
    pg.wait_for_selector('.sr-msg:has-text("Le serveur a refusé")')
    voir('erreur : bouton revenu, case cochée', not bouton().is_disabled() and pg.is_checked('.sr-horizon input') and bouton().inner_text() == "C'est fait")
    ev("MODE.faire = 'ok'")
    bouton().click(); pg.wait_for_selector('.sr-ok')
    voir('reprise : 2 appels, même contenu', len(J('faire')) == 2 and J('faire')[0] == J('faire')[1])

    # ---- délais inconnus, vêlage
    neuf()
    ev("voirTraiter(T_({fin: {lait: {inconnu: true, texte: ''}, viande: {inconnu: true}}}))")
    voir('lait inconnu', 'Lait : délai pas connu. Garde le lait séparé.' in texte() and 'Viande : délai pas connu' in texte())
    propre('inconnu')
    ev("voirTraiter(T_({fin: {}}))")
    voir('délai absent = inconnu', 'Lait : délai pas connu. Garde le lait séparé.' in texte())
    ev("voirTraiter(T_({fin: {lait: {attend: 'velage', texte: 'Puis 5 jours.', iso: new Date().toISOString()}, viande: {texte: 'voir la carte'}}}))")
    voir('vêlage : pas de date seule', 'Lait : la date sera calculée au vrai vêlage.' in texte() and 'Puis 5 jours.' in texte() and "Lait à jeter jusqu'au" not in texte())

    # ---- veine, sans dose
    neuf()
    ev("voirTraiter(T_({}, {voie_texte: 'dans la veine'}))")
    voir('veine : salarié', 'Pas par un salarié : appelle' in texte() and '35 mL' not in texte() and pg.locator('.sr-fait').count() == 0 and pg.locator('.sr-retour-bas').count() == 1)
    ev("voirTraiter(T_({}, {voie_texte: 'dans le muscle (jamais en veine)'}))")
    voir('« jamais en veine » n\'est pas bloqué', '35 mL' in texte())
    ev("CTX.utilisateur = {prenom: 'Kevin', role: 'kevin'}; voirTraiter(T_({}, {voie_texte: 'IV'}))")
    voir('veine : la direction voit la dose', '35 mL' in texte())
    neuf()
    ev("voirTraiter(T_({}, {dose_texte: ''}))")
    voir('sans dose', 'Pas de dose : appelle' in texte() and pg.locator('.sr-fait').count() == 0)
    ev("""window.deux = T_(); deux.lignes.push(Object.assign({}, deux.lignes[0], {ligne: 'L2', produit_nom: 'Produit Z', dose_texte: ''})); voirTraiter(deux)""")
    coche(); bouton().click()
    voir('ligne sans dose pas comptée', J('faire')[-1][1]['lignes'] == ['L1'], J('faire'))

    # ---- bloquée
    neuf()
    ev("voirTraiter(T_({}, {bloque: {texte: 'Produit X déjà fait ce matin à 7 h 10.', des: '2027-01-03T08:00:00'}}))")
    t = texte()
    voir('bloquée : message, pas de dose, pas de case', 'déjà fait ce matin à 7 h 10. Prochaine fois : dim. 03/01 à 8 h.' in t and '35 mL' not in t and pg.locator('.sr-horizon').count() == 0, t)
    pg.click('.sr-retour-bas')
    voir('tout bloqué : « Retour »', len(J('retour')) == 1)

    # ---- quantité à noter, pas au robot, pas trouvé, appeler
    neuf()
    ev("voirTraiter(T_({au_robot: false}, {noter_quantite: true}))")
    voir('pas au robot', texte().count('lait séparé') == 0 and 'Saisi dans Horizon' in texte())
    coche()
    voir('quantité manquante : gris', bouton().is_disabled() and 'Note la quantité donnée.' in texte())
    pg.fill('[data-q]', 'abc')
    voir('quantité pas un nombre : gris', bouton().is_disabled())
    pg.fill('[data-q]', '12,5')
    voir('quantité notée : actif', not bouton().is_disabled())
    propre('quantité')
    pg.click('.sr-pas'); pg.click('.s6-appel')
    voir('pas trouvé et appeler', J('pasTrouve') == [['pasTrouve', 'L1']] and len(J('appeler')) == 1)
    bouton().click()
    voir('quantité envoyée', J('faire')[0][1]['quantites'] == {'L1': 12.5}, J('faire'))
    ev("voirTraiter(T_(), true)")
    voir('sans pasTrouve : pas de lien', pg.locator('.sr-pas').count() == 0)

    # ---- tout le reste de la carte, et texte dangereux
    neuf()
    ev("""m => { const T = T_({carte_nom: m, carte: m, avertissements: [m], consignes: [m], mention: [m], a_demander_a_kevin: [{titre: m, texte: m}]},
        {produit_nom: m, dose_texte: m, voie_texte: m, points_texte: m, rythme_texte: m, pourquoi: m, unite: m, noter_quantite: true,
         alertes: [{niveau: 'orange', texte: m}, {niveau: 'info', texte: m}], ecartes: [{produit_nom: m, raison: m}]});
        T.An = {numero: m, cat: 'vache', session: '', donnes: [{produit: m, date: '2026-12-30'}], aimants: []};
        T.fin = {lait: {texte: m}, viande: {texte: m}}; voirTraiter(T); }""", MECHANT)
    pg.wait_for_timeout(200)
    voir('texte dangereux : traiter', ev('!window.PIRATE') and ev("!document.querySelector('#vue img')"))
    pg.click('.sr-ecartes summary')
    propre('tout rempli')

    # ---- attendre sans propylène
    neuf()
    ev("""window.A1 = {An: {numero: '9802', cat: 'vache', session: 's2', donnes: [{produit: 'Produit Y', date: '2026-12-30'}], aimants: ['2026-01-05']},
        Res: {reponse: 'ATTENDRE', raison: 'Elle mange encore.', revoir_h: 24, geste: 'prendre la température', test: null, signes: ['Elle ne se lève pas'], case: 'A-1.1/04'}}; voirAttendre(A1)""")
    t = texte()
    date = ev("(() => { const r = ARVORIK.santeReponse, d = r.dateRevoir(new Date(), 24); return r.direRevoir(d, new Date()); })()")
    voir('attendre : écran', all(x in t for x in ['ATTENDRE', 'Pourquoi : Elle mange encore.', 'La revoir : ' + date['texte'], 'Ce jour-là : prendre la température', 'Appelle avant si :', 'Elle ne se lève pas', 'aimant le 05/01/2026']) and 'À donner' not in t, t)
    propre('attendre')
    ev("document.querySelector('.sr-daccord').click(); document.querySelector('.sr-daccord') && document.querySelector('.sr-daccord').click()")
    voir('attendre : 1 écriture', len(J('api')) == 1, J('api'))
    d = J('api')[0][2]
    voir('attendre : charge K5', J('api')[0][1] == 'sante.attendre' and d['_ecriture'] and d['_id'] == d['id'] and d['animal'] == '9802' and d['categorie'] == 'vache'
         and d['pourquoi'] == 'Elle mange encore.' and d['case'] == 'A-1.1/04' and d['diagnostic'] == 's2' and d['propylene'] is None and d['signes'] == ['Elle ne se lève pas']
         and d['revoir_le'][:2] == '20' and d['test'] == '', d)
    pg.wait_for_selector('.sr-ok')
    voir('« Noté »', 'Noté. Elle sera dans la liste ' + date['liste'] + '.' in texte(), texte())
    ev('voirAttendre(A1)')
    voir('rouvert : pas de 2e écriture', len(J('api')) == 1 and 'Noté.' in texte())

    # ---- attendre avec propylène, erreur puis même identifiant, sans réseau
    neuf()
    ev("""MODE.api = 'erreur'; window.A2 = {An: {numero: '9803', cat: 'vache', session: '', donnes: [], aimants: []},
        Res: {reponse: 'ATTENDRE', raison: 'Cétose possible.', test: 'bhb', signes: ['Elle tombe']},
        propylene: {ok: true, ligne: 'C#1', produit: 'P9', produit_nom: 'Produit P', quantite: 600, unite: 'mL', voie: 'drench', texte: ''}}; voirAttendre(A2)""")
    t = texte()
    voir('propylène écrit', 'À donner maintenant : Produit P, 600 mL à la sonde' in t and 'Ce jour-là : faire le BHB' in t and 'demain matin' in t, t)
    pg.click('.sr-donne')
    propre('attendre propylène')
    pg.screenshot(path=str(CAPT / '3_attendre.png'), full_page=True)
    pg.click('.sr-daccord')
    pg.wait_for_selector('.sr-msg:has-text("refusé")')
    ev("MODE.api = 'reseau'")
    ev('voirAttendre(A2)')
    pg.click('.sr-donne'); pg.click('.sr-daccord'); pg.wait_for_selector('.sr-ok')
    a = J('api')
    voir('erreur puis reprise : même identifiant', len(a) == 2 and a[0][2]['id'] == a[1][2]['id'] and a[0][2]['_id'] == a[1][2]['_id'], a)
    voir('propylène envoyé', a[1][2]['propylene']['quantite'] == 600 and a[1][2]['propylene']['ligne'] == 'C#1' and a[1][2]['propylene']['fait_le'], a[1])
    voir('attendre sans réseau', "Pas de réseau : c'est gardé dans le téléphone." in texte())
    neuf()
    ev("""window.A2 = {An: {numero: '9803', cat: 'vache'}, Res: {raison: 'x', test: 'bhb'}, propylene: {ok: true, ligne: 'C#1', produit_nom: 'Produit P', quantite: 600, unite: 'mL', voie: 'drench'}}; voirAttendre(A2)""")
    pg.click('.sr-donne'); pg.click('.sr-peux-pas')
    voir('je ne peux pas le donner', 'Alors appelle Kevin ou Xavier.' in texte() and not pg.is_checked('.sr-donne input'))
    pg.click('.sr-daccord'); pg.wait_for_selector('.sr-ok')
    voir('case pas touchée : attente sans propylène', J('api')[0][2]['propylene'] is None)
    ev("voirAttendre({An: {numero: '9804'}, Res: {raison: 'x'}, propylene: {ok: true, produit_nom: 'Produit P', voie: 'drench'}})")
    voir('propylène sans dose : appelle', 'pas de dose : appelle' in texte() and pg.locator('.sr-donne').count() == 0)
    pg.click('.sr-inquiet')
    voir('inquiet : les numéros', 'Appelle Kevin ou Xavier' in texte() and 'numéro pas encore réglé' in texte())
    propre('appel')
    ev("m => voirAttendre({An: {numero: m, donnes: [{produit: m, date: '2026-12-30'}]}, Res: {raison: m, geste: m, signes: [m]}, propylene: {ok: true, produit_nom: m, quantite: 1, unite: m, voie: m}})", MECHANT)
    pg.wait_for_timeout(200)
    voir('texte dangereux : attendre', ev('!window.PIRATE') and ev("!document.querySelector('#vue img')"))

    # ---- BHB
    neuf()
    ev("window.AT = {id: 'att_1', test: 'bhb', propylene_fait: true}; voirTest(AT)")
    voir('propylène rappelé', 'Une dose de propylène a été donnée avant ce test.' in texte())
    pg.click('.sr-suite-b')
    voir('BHB vide : on demande', 'entre 0 et 10' in texte() and not J('suite'))
    pg.fill('.sr-bhb input', '11')
    pg.click('.sr-suite-b')
    voir('BHB 11 refusé', not J('suite'))
    pg.fill('.sr-bhb input', '1,4')
    voir('message effacé quand on corrige', pg.inner_text('.sr-msg').strip() == '')
    propre('bhb')
    pg.screenshot(path=str(CAPT / '4_bhb.png'), full_page=True)
    ev("document.querySelector('.sr-suite-b').click(); document.querySelector('.sr-suite-b').click()")
    voir('BHB : suite une fois', J('suite') == [['suite', {'bhb': 1.4}]], J('suite'))
    a = J('api')
    voir('BHB : attente faite', len(a) == 1 and a[0][1] == 'sante.attente_faite' and a[0][2]['id'] == 'att_1' and a[0][2]['resultat'] == 'fait' and a[0][2]['valeur'] == 1.4 and 'propylène' in a[0][2]['texte'], a)
    neuf()
    ev("MODE.api = 'erreur'; voirTest({id: 'att_2', test: 'bhb'})")
    pg.fill('.sr-bhb input', '0'); pg.click('.sr-suite-b'); pg.wait_for_timeout(100)
    voir('serveur qui refuse : jamais bloqué, et dit', J('suite') == [['suite', {'bhb': 0}]] and J('bandeau'))
    neuf()
    ev("voirTest({id: 'att_3', test: 'bhb'})")
    pg.click('.sr-peux-pas')
    voir('je ne peux pas', J('api')[0][2]['resultat'] == 'impossible' and 'valeur' not in J('api')[0][2] and len(J('fini')) == 1 and not J('suite'))

    # ---- CMT
    neuf()
    ev("voirTest({id: 'att_4', test: 'cmt'})")
    pg.click('.sr-suite-b')
    voir('CMT rien touché : on demande', not J('suite'))
    pg.click('[data-k=ARD]'); pg.click('.sr-aucun')
    voir('« aucun » vide les quartiers', pg.locator('[data-k][aria-pressed=true]').count() == 0)
    pg.click('[data-k=ARD]')
    propre('cmt')
    pg.click('.sr-suite-b')
    voir('CMT ARD', J('suite') == [['suite', {'cmt': ['ARD']}]] and J('api')[0][2]['valeur'] == 'ARD', J('suite'))
    ev("J.length = 0; voirTest({id: 'att_5', test: 'cmt'})")
    pg.click('.sr-aucun'); pg.click('.sr-suite-b')
    voir('CMT aucun', J('suite') == [['suite', {'cmt': []}]] and J('api')[0][2]['valeur'] == 'aucun')

    voir('aucune erreur dans la console', not ERREURS, ERREURS)
    nav.close()
    srv.shutdown()

print(f'{len(OK)} OK, {len(KO)} échec(s) ; captures : {CAPT}')
sys.exit(1 if KO else 0)
