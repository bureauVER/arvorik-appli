"""v0.6.3 – « les refus ne trompent plus » (téléphone 390 × 844, vraie appli en mode démo, valeurs FICTIVES, micro imité par le clavier) :
1. assistant : pour chaque lot, la même consigne que l'écran Refus (Plémy et Maguelo : on jette ; VL : fumière de la métha + lame orange) ;
2. « c'est surtout de la paille » compris du premier coup ;
3. brouillon par lot : 2 réponses et 1 photo reviennent après un autre lot, un autre onglet, un autre écran, un rechargement ;
   et la même, pile sur les limites 1 h et 2 h, juste en dessous et juste au-dessus, pour un petit lot (E2) ;
4. réseau coupé : jamais « enregistré », la coche du lot reste, rien n'est redemandé ni envoyé 2 fois ; saisie refusée = rien de perdu.
Usage : CHROME=/chemin/chromium python3 tests/refus_063_playwright.py [dossier des captures]"""
import base64, os, pathlib, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path('/tmp/arvorik_refus063')
CAPT.mkdir(parents=True, exist_ok=True)
IMG = {'name': 'auge.png', 'mimeType': 'image/png', 'buffer': base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')}
LOTS = ['VL_BREHAND', 'PREPA', 'TAR_MAGUELO', 'GEN_HANGAR', 'GEN_PLEMY']
DIRE = {'VL_BREHAND': 'des VL', 'PREPA': 'de la prépa', 'TAR_MAGUELO': 'de Maguelo', 'GEN_HANGAR': 'des génisses du hangar', 'GEN_PLEMY': 'de Plémy'}
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK   ' if c else 'ECHEC ') + m)


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/index.html'
    with sync_playwright() as p:
        nav = p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])

        def ouvrir(qui='Elise'):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
            pg = ctx.new_page()
            pg.set_default_timeout(6000)
            pg.erreurs = []
            pg.on('pageerror', lambda e: pg.erreurs.append(str(e)))
            pg.on('console', lambda m: pg.erreurs.append(m.text) if m.type == 'error' and 'ERR_INTERNET' not in m.text else None)
            pg.goto(f'{base}?demo={qui}&modules=refus%2Bcss,melangeuse%2Bcss,stocks%2Bcss,assistant#m/refus')
            pg.wait_for_selector('.rf-puces')
            return ctx, pg

        def lot(pg, code):
            pg.click(f'.rf-puce[data-lot={code}]')
            pg.wait_for_selector(f'.rf-puce.on[data-lot={code}]')

        def photo(pg, cote):
            with pg.expect_file_chooser() as fc: pg.click(f'[data-photo={cote}] .pe-prendre')
            fc.value.set_files(IMG)
            pg.wait_for_selector(f'[data-photo={cote}] .pe-apercu:not(.hide)')

        def rep(pg, q, v): pg.click(f'.rf-oui-non[data-q={q}][data-v={v}]')
        def appuye(pg, q, v): return pg.get_attribute(f'.rf-oui-non[data-q={q}][data-v={v}]', 'aria-pressed') == 'true'

        def remplir(pg, minutes=180, chauffe='non'):
            photo(pg, 'entree'); photo(pg, 'fond')
            pg.click(f'.rf-h[data-min="{minutes}"]'); pg.click('#rf-conf [data-conf=oui]')
            rep(pg, 'mangeable', 'oui'); rep(pg, 'chauffe', chauffe); rep(pg, 'paille', 'non')

        def coche(pg, code): return 'fait' in pg.get_attribute(f'.rf-puce[data-lot={code}]', 'class').split() and '✓' in pg.inner_text(f'.rf-puce[data-lot={code}]')
        def base_demo(pg, code): return pg.evaluate(f'ARVORIK.demoAlim.refus.lots.{code}.dernier')

        def assistant(pg):
            pg.evaluate("ARVORIK.assistant.ouvrir(ARVORIK.socle.ctx('assistant'))")
            pg.wait_for_selector('.as-voile .as-texte')

        def ecrire(pg, phrase):
            n = pg.locator('.as-bulle').count()
            pg.fill('.as-texte', phrase); pg.press('.as-texte', 'Enter')
            pg.wait_for_function(f'document.querySelectorAll(".as-bulle").length >= {n + 2}')
            pg.wait_for_timeout(250)

        def scenario(nom, f):
            print('·', nom)
            ctx, pg = ouvrir()
            try: f(ctx, pg)
            except Exception as e: note(False, f'{nom} : arrêté ({str(e).splitlines()[0]})')
            note(not pg.erreurs, f'{nom} : aucune erreur console {pg.erreurs[:2]}')
            ctx.close()

        # ---------- 1. même consigne que l'écran, pour chaque lot ----------
        def s1(ctx, pg):
            dit = {}
            assistant(pg)
            for c in LOTS:
                ecrire(pg, f'les refus {DIRE[c]} chauffent')
                ecrire(pg, '3 heures')
                dit[c] = pg.inner_text('.as-consigne > div')
                if c == 'GEN_PLEMY': pg.locator('.as-consigne').scroll_into_view_if_needed(); pg.screenshot(path=str(CAPT / '1_plemy_vocal.png'))
                ecrire(pg, 'annule')
            for c in ('GEN_PLEMY', 'TAR_MAGUELO'):
                note('on les jette' in dit[c] and 'Mets-les' not in dit[c] and 'fumière' not in dit[c], f'1. {c}, vocal « ça chauffe » : on jette, pas la fumière ({dit[c]})')
            note('fumière de la métha' in dit['VL_BREHAND'] and 'hangar à paille' not in dit['VL_BREHAND'] and 'lame orange' in dit['VL_BREHAND'], '1. VL, vocal « ça chauffe » : fumière de la métha et lame orange')
            ecrire(pg, 'refus de la prépa, 3 heures, ça chauffe pas')      # et la phrase du grattage en retard
            pg.evaluate('ARVORIK.demoAlim.refus.lots.VL_BREHAND.grattage.jours = 6'); ecrire(pg, 'annule')
            ecrire(pg, 'refus des VL, 3 heures, ça chauffe pas'); gratt = pg.inner_text('.as-consigne > div'); ecrire(pg, 'annule')
            pg.click('.as-fermer')
            for c in LOTS:
                lot(pg, c); remplir(pg, chauffe='oui'); pg.click('#rf-voir'); pg.wait_for_selector('.rf-cd')
                note(pg.inner_text('.rf-cd') == dit[c], f"1. {c} : l'assistant dit mot pour mot la consigne de l'écran Refus")
                pg.click('#rf-retour')
            pg.evaluate('ARVORIK.demoAlim.refus.lots.VL_BREHAND.grattage.jours = 6')
            pg.evaluate("ARVORIK.socle.ctx('refus').aller('accueil')"); pg.wait_for_timeout(200)
            pg.evaluate("ARVORIK.socle.ctx('accueil').aller('refus')"); pg.wait_for_timeout(500)
            lot(pg, 'VL_BREHAND'); remplir(pg); pg.click('#rf-voir')
            note(pg.inner_text('.rf-cd') == gratt and 'Puis gratte' in gratt, '1. VL, auge à gratter : même phrase dans les deux')
        scenario('assistant et écran : même consigne', s1)

        # ---------- 1 (suite). limites 1 h et 2 h, petits lots : la voix décide sur les minutes, comme l'écran ----------
        TITRES = {1: "Nettoie toute l'auge", 2: 'Jette le mauvais, repousse le bon', 3: 'Laisse et repousse'}
        DITS = [('0,9 heure', 54), ('59 minutes', 59), ('1 heure', 60), ('1 heure 01', 61), ('1,1 heure', 66),
                ('1,9 heure', 114), ('1 heure 59', 119), ('2 heures', 120), ('2 heures 01', 121), ('2,1 heures', 126)]

        def s1b(ctx, pg):
            def conso(v):
                pg.evaluate("v => { const c = ARVORIK.demoAlim.refus.consoH; Object.keys(c).forEach(k => { c[k] = v; }); }", v)
            assistant(pg)
            for v in (8.2, 8.7, 9):        # kg arrondis trompeurs : 8,2 et 8,7 tombent trop bas, 9 trop haut
                conso(v)
                for c in LOTS:
                    lus, bons, minutes = [], [], []
                    for dit, m in DITS:
                        ecrire(pg, f'refus {DIRE[c]}, {dit}, ça chauffe pas')
                        entendu = '%d h%s' % (m // 60, ' %02d' % (m % 60) if m % 60 else '') if m >= 60 else f'{m} min'
                        if entendu not in [x.strip() for x in pg.locator('.as-champ b').all_inner_texts()]: note(False, f'1. « {dit} » entendu {entendu}')
                        lus.append(pg.inner_text('.as-consigne > b').replace('Consigne notée : ', ''))
                        bons.append(TITRES[1 if m < 60 else 2 if m < 120 else 3])
                        # la même réponse en minutes, par la fonction de l'écran Refus
                        minutes.append(pg.evaluate("([c, m, v]) => { const R = ARVORIK.modules.refus; return R.deciderLot({resteMin: m, consoH: v, chauffe: 'non', paille: 'non', mangeable: 'oui', lotCode: c}, R.reglagesDe(ARVORIK.socle.ctx('refus')), ARVORIK.demoAlim.refus).consigne; }", [c, m, v]))
                        ecrire(pg, 'annule')
                    faux = [f'{DITS[i][0]} : voix « {lus[i]} », attendu « {bons[i]} »' for i in range(len(DITS)) if not lus[i] == bons[i] == minutes[i]]
                    note(not faux, f'1. limites, {c} à {v} kg/h : 10 durées dites, même consigne que l\'écran {faux}')
            conso(8.2)
            voix = {}
            for c in LOTS:
                for dit, m in (('45 minutes', 45), ('1 heure', 60), ('1 heure et quart', 75), ('1 heure 45', 105), ('2 heures', 120), ('2 heures et quart', 135)):
                    ecrire(pg, f'refus {DIRE[c]}, {dit}, ça chauffe pas'); voix[c, m] = pg.inner_text('.as-consigne'); ecrire(pg, 'annule')
            pg.click('.as-fermer')
            pg.evaluate("ARVORIK.socle.ctx('refus').aller('accueil')"); pg.wait_for_timeout(200)
            pg.evaluate("ARVORIK.socle.ctx('accueil').aller('refus')"); pg.wait_for_timeout(500)
            for c in LOTS:
                diff = []
                for m in (45, 60, 75, 105, 120, 135):
                    lot(pg, c)
                    photo(pg, 'entree'); photo(pg, 'fond')
                    pg.click('.rf-h[data-min="%d"]' % (m // 30 * 30))
                    if m % 30: pg.click('[data-pasm="15"]')
                    pg.click('#rf-conf [data-conf=oui]'); rep(pg, 'mangeable', 'oui'); rep(pg, 'chauffe', 'non'); rep(pg, 'paille', 'non')
                    pg.click('#rf-voir'); pg.wait_for_function("document.querySelector('.rf-kv') && document.querySelector('.rf-kv').textContent.includes('enregistré')")
                    e = 'Consigne notée : ' + pg.inner_text('.rf-ct') + '\n' + pg.inner_text('.rf-cd')
                    if e != voix[c, m]: diff.append(f'{m} min : écran « {e} », voix « {voix[c, m]} »')
                    pg.click('#rf-retour')
                note(not diff, f"1. {c} à 8,2 kg/h, vrai écran Refus de 45 min à 2 h 15 : mot pour mot la même consigne qu'à la voix {diff[:2]}")
        scenario('limites 1 h et 2 h', s1b)

        # ---------- 2. « surtout de la paille » ----------
        def s2(ctx, pg):
            assistant(pg)
            ecrire(pg, 'refus de Maguelo, 2 heures')
            ecrire(pg, "c'est surtout de la paille")
            r = pg.locator('.as-rep').last.inner_text()
            note('Tout y est' in r, f'2. « c\'est surtout de la paille » compris du premier coup ({r})')
            note("C'est surtout de la paille : jette tous les refus" in pg.inner_text('.as-consigne') and 'noté « non »' in pg.inner_text('.as-carte'), '2. consigne « jette tout », et on dit que « ça chauffe » sera noté « non »')
            ecrire(pg, 'oui')
            d = base_demo(pg, 'TAR_MAGUELO')
            note(d and d['paille'] == 'oui' and d['chauffe'] == 'non' and 'surtout de la paille' in d['consigne'], '2. enregistré : paille = oui')
        scenario('« surtout de la paille »', s2)

        # ---------- 3. brouillon ----------
        def s3(ctx, pg):
            def tout_est_la(quand):
                pg.wait_for_timeout(200)
                note(appuye(pg, 'mangeable', 'oui') and appuye(pg, 'chauffe', 'non') and not appuye(pg, 'paille', 'oui') and pg.locator('[data-photo=entree] img[src^="data:image"]').count() == 1
                     and pg.locator('[data-photo=fond] .pe-prendre').count() == 1, f'3. 2 réponses et 1 photo toujours là : {quand}')
            photo(pg, 'entree'); rep(pg, 'mangeable', 'oui'); rep(pg, 'chauffe', 'non')
            lot(pg, 'PREPA')
            note(not appuye(pg, 'mangeable', 'oui') and pg.locator('[data-photo=entree] .pe-prendre').count() == 1, "3. l'autre lot est vide (pas de mélange)")
            rep(pg, 'mangeable', 'non')
            lot(pg, 'VL_BREHAND'); tout_est_la('après un autre lot')
            pg.locator('.rf-etatlot').scroll_into_view_if_needed(); pg.screenshot(path=str(CAPT / '3_brouillon.png'), full_page=True)
            pg.click('.rf-onglets [data-o=grattage]'); pg.click('.rf-onglets [data-o=refus]'); tout_est_la("après l'onglet Grattage")
            pg.evaluate("ARVORIK.socle.ctx('refus').aller('accueil')"); pg.wait_for_timeout(300)
            pg.evaluate("ARVORIK.socle.ctx('accueil').aller('refus')"); pg.wait_for_selector('.rf-puces'); tout_est_la('après un autre écran')
            pg.reload(); pg.wait_for_selector('.rf-puces'); tout_est_la("après avoir fermé et rouvert l'appli")
            lot(pg, 'PREPA'); note(appuye(pg, 'mangeable', 'non'), '3. le brouillon du 2e lot aussi est revenu')
            lot(pg, 'VL_BREHAND'); photo(pg, 'fond'); rep(pg, 'paille', 'non'); pg.click('.rf-h[data-min="120"]'); pg.click('#rf-conf [data-conf=oui]')
            pg.click('#rf-voir'); pg.wait_for_function("document.querySelector('.rf-kv').textContent.includes('enregistré')")
            note(base_demo(pg, 'VL_BREHAND')['photos'] == 2, '3. validé avec les 2 photos, dont celle du brouillon')
            pg.reload(); pg.wait_for_selector('.rf-puces'); lot(pg, 'VL_BREHAND')
            note(not appuye(pg, 'mangeable', 'oui') and pg.locator('[data-photo=entree] .pe-prendre').count() == 1, '3. validé : le brouillon est effacé')
            pg.evaluate("Object.keys(localStorage).filter(k => /^arvorik_refus_brouillons/.test(k)).forEach(k => { const b = JSON.parse(localStorage[k]); b.date = '2020-01-01'; localStorage[k] = JSON.stringify(b); })")
            pg.reload(); pg.wait_for_selector('.rf-puces'); lot(pg, 'PREPA')
            note(not appuye(pg, 'mangeable', 'non'), "3. brouillon d'un autre jour : pas repris")
        scenario('brouillon par lot', s3)

        # ---------- 4. réseau coupé ----------
        def s4(ctx, pg):
            ctx.set_offline(True)
            remplir(pg); pg.click('#rf-voir'); pg.wait_for_timeout(500)
            t = pg.inner_text('.rf-corps')
            note('Gardé sur le téléphone, pas encore parti' in pg.inner_text('.rf-kv') and 'enregistré' not in t, '4. sans réseau : « Gardé sur le téléphone, pas encore parti », jamais « enregistré »')
            note('Envoyé tout seul' not in t, '4. sans réseau : le message au chauffeur n\'est pas dit « envoyé »')
            pg.locator('.rf-kv').scroll_into_view_if_needed(); pg.screenshot(path=str(CAPT / '4_sans_reseau.png'), full_page=True)
            pg.click('#rf-suivant'); pg.wait_for_selector('.rf-puce.on[data-lot=PREPA]')
            note(coche(pg, 'VL_BREHAND'), '4. au lot suivant, la coche des VL reste')
            pg.click('.rf-h[data-min="60"]')
            note('ça fait ≈ 30 kg' in pg.inner_text('#rf-conf'), '4. au lot suivant, la consommation est connue : les kg ne sont pas redemandés')
            lot(pg, 'VL_BREHAND')
            note('pas encore parti' in pg.inner_text('.rf-corps') and 'rien à refaire' in pg.inner_text('.rf-corps') and appuye(pg, 'mangeable', 'oui') and pg.locator('[data-photo] img[src^="data:image"]').count() == 2, '4. retour sur les VL : rien à refaire, tout est encore là')
            n0 = pg.evaluate("ARVORIK.socle.ctx('refus').enAttente()")
            pg.click('#rf-voir'); pg.wait_for_timeout(300)
            note(pg.evaluate("ARVORIK.socle.ctx('refus').enAttente()") == n0 and 'pas encore parti' in pg.inner_text('.rf-kv'), '4. revoir la consigne ne renvoie pas la saisie une 2e fois')
            note(base_demo(pg, 'VL_BREHAND') is None, "4. la base n'a encore rien reçu")
            assistant(pg); ecrire(pg, 'refus de Plémy, 2 heures, ça chauffe'); ecrire(pg, 'oui')
            r = pg.locator('.as-rep').last.inner_text(); pg.click('.as-fermer')
            note('pas encore parti' in r and 'Refus noté' not in r, f'4. vocal sans réseau : état vrai ({r[:60]}…)')
            pg.click('#rf-suivant'); note(coche(pg, 'GEN_PLEMY') and coche(pg, 'VL_BREHAND'), '4. le lot dicté sans réseau a aussi sa coche')
            pg.click('.rf-onglets [data-o=grattage]'); pg.click('[data-gratte=TAR_MAGUELO]'); pg.wait_for_timeout(300)
            note('pas encore parti' in pg.inner_text('.rf-corps'), '4. grattage sans réseau : « pas encore parti »')
            pg.click('.rf-onglets [data-o=refus]'); lot(pg, 'VL_BREHAND'); pg.click('#rf-voir')
            ctx.set_offline(False)
            pg.wait_for_function("ARVORIK.socle.ctx('refus').enAttente() === 0", timeout=15000); pg.wait_for_timeout(300)
            note('enregistré' in pg.inner_text('.rf-kv') and 'pas encore parti' not in pg.inner_text('.rf-corps'), '4. réseau revenu : « enregistré » tout seul')
            b = base_demo(pg, 'VL_BREHAND'); note(b and b['photos'] == 2, '4. réseau revenu : la base a la saisie et les 2 photos')
            pg.click('#rf-suivant'); note(coche(pg, 'VL_BREHAND') and coche(pg, 'GEN_PLEMY'), '4. réseau revenu : les coches restent')
        scenario('réseau coupé', s4)

        # ---------- 4 (suite). appli fermée et rouverte, toujours sans réseau ----------
        def s4b(ctx, pg):
            ctx.add_init_script("Object.defineProperty(navigator, 'onLine', {get: () => !localStorage.test_hors})")
            pg.evaluate("localStorage.test_hors = '1'"); pg.reload(); pg.wait_for_selector('.rf-puces')
            remplir(pg); pg.click('#rf-voir'); pg.wait_for_timeout(400)
            pg.reload(); pg.wait_for_selector('.rf-puces')
            note(coche(pg, 'VL_BREHAND') and 'on' in pg.get_attribute('.rf-puce[data-lot=PREPA]', 'class').split(), '4. appli rouverte sans réseau : coche gardée, on passe au lot suivant')
            lot(pg, 'VL_BREHAND')
            note('pas encore parti' in pg.inner_text('.rf-corps') and appuye(pg, 'mangeable', 'oui'), '4. appli rouverte sans réseau : état vrai, réponses là')
            pg.evaluate("delete localStorage.test_hors; dispatchEvent(new Event('online'))")
            pg.wait_for_function("ARVORIK.socle.ctx('refus').enAttente() === 0", timeout=15000); pg.wait_for_timeout(300)
            note('Déjà fait ce matin' in pg.inner_text('.rf-corps') and 'pas encore parti' not in pg.inner_text('.rf-corps') and coche(pg, 'VL_BREHAND') and base_demo(pg, 'VL_BREHAND')['photos'] == 2, '4. puis réseau revenu : reçu, avec les 2 photos')
        scenario('appli rouverte sans réseau', s4b)

        # ---------- 4 bis. la base refuse la saisie gardée ----------
        def s5(ctx, pg):
            ctx.set_offline(True)
            remplir(pg); pg.click('#rf-voir'); pg.wait_for_timeout(400); pg.click('#rf-suivant')
            pg.evaluate("(() => { const d = ARVORIK.modules.refus.demo, f = d.enregistrer; d.enregistrer = () => { d.enregistrer = f; throw new Error('Refusé pour le test'); }; })()")
            ctx.set_offline(False)
            pg.wait_for_function("ARVORIK.socle.ctx('refus').enAttente() === 0", timeout=15000); pg.wait_for_timeout(300)
            note(not coche(pg, 'VL_BREHAND'), '4. saisie refusée par la base : plus de coche')
            lot(pg, 'VL_BREHAND')
            note("n'est pas partie" in pg.inner_text('.rf-corps') and appuye(pg, 'mangeable', 'oui') and pg.locator('[data-photo] img[src^="data:image"]').count() == 2, '4. saisie refusée : les réponses et les photos sont encore là')
            pg.click('#rf-voir'); pg.wait_for_function("document.querySelector('.rf-kv').textContent.includes('enregistré')")
            note(base_demo(pg, 'VL_BREHAND') is not None, '4. renvoyée après vérification')
        scenario('saisie refusée', s5)
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
