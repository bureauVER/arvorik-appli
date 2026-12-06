"""Test du module GNR v0.4 en démo : python3 tests/gnr_playwright.py [dossier des captures] (Chromium sans écran, 390 × 844)."""
import pathlib, sys
from playwright.sync_api import sync_playwright
base = pathlib.Path(__file__).resolve().parent.joinpath('gnr.html').as_uri()
cap = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp')
cap.mkdir(parents=True, exist_ok=True)
errs = []
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto(base + '?role=kevin')
    pg.wait_for_selector('.gnr-table tbody tr')
    print('lignes journal', pg.locator('.gnr-table tbody tr').count())
    pg.screenshot(path=str(cap / 'gnr_01_journal.png'))
    # nouveau plein : 2 photos, chiffres lus puis corrigés (G2, G3)
    pg.click('.gnr-nouveau'); pg.wait_for_selector('form.gnr-form')
    assert 'carnet papier reste' in pg.inner_text('.gnr-regle'), 'G7 : le carnet papier reste'
    pg.click('.gnr-mach[data-m="6R1"]')
    pg.locator('.gnr-ph-heures [data-a=photo]').click()
    pg.locator('.gnr-ph-pompe [data-a=photo]').click()
    pg.wait_for_timeout(300)
    lu = (pg.input_value('[name=heures]'), pg.input_value('[name=litres_gnr]'), pg.input_value('[name=index_cuve_apres]'))
    print('lu:', lu)
    assert lu == ('1824,6', '158', '106510'), lu
    assert 'Lu sur la photo : 158' in pg.inner_text('form.gnr-form')
    pg.fill('[name=litres_gnr]', '159')   # le salarié corrige
    pg.select_option('[name=travail_avant]', 'SEM')
    pg.screenshot(path=str(cap / 'gnr_02_plein_lu_corrige.png'), full_page=True)
    print('verif:', pg.locator('.gnr-verif').inner_text().replace('\n', ' | '))
    for c in pg.locator('.gnr-verif input[data-conf]').all(): c.check()
    pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(200)   # après la capture pleine page
    pg.click('form.gnr-form [type=submit]')
    try: pg.wait_for_selector('.gnr-nouveau', timeout=5000)
    except Exception: print('PAGE:', pg.inner_text('.gnr-verif'), '| bouton:', pg.inner_text('form.gnr-form [type=submit]'), pg.evaluate('document.activeElement.outerHTML.slice(0,200)')); raise
    print('apres envoi lignes', pg.locator('.gnr-table tbody tr').count(), '| bandeau:', pg.locator('#bandeauTest').inner_text())
    # plein trop gros : bloqué
    pg.click('.gnr-nouveau'); pg.wait_for_selector('form.gnr-form')
    pg.click('.gnr-mach[data-m="T7"]')
    pg.fill('[name=heures]', '5850'); pg.fill('[name=litres_gnr]', '400'); pg.fill('[name=index_cuve_apres]', '107000')
    pg.locator('.gnr-ph-heures [data-r="Urgence"]').click(); pg.locator('.gnr-ph-pompe [data-r="Appareil en panne"]').click()
    pg.click('form.gnr-form [type=submit]'); pg.wait_for_timeout(200)
    print('erreur T7:', pg.locator('.gnr-err').first.inner_text())
    assert 'réservoir' in pg.locator('.gnr-err').first.inner_text()
    pg.click('.gnr-retour')
    # contrôle + alertes (G6)
    pg.click('[data-onglet=controle]'); pg.wait_for_selector('.gnr-ctrl')
    print('controle:', pg.locator('.gnr-ctrl').inner_text().replace('\n', ' | ')[:300])
    pg.screenshot(path=str(cap / 'gnr_03_controle_alertes.png'), full_page=True)
    # réceptions : lecture seule (G4)
    pg.click('[data-onglet=receptions]'); pg.wait_for_selector('.gnr-rec-info')
    assert pg.locator('.gnr-nrec').count() == 0 and pg.locator('[name=litres_livres]').count() == 0, 'pas de saisie de réception'
    assert 'Claude Arvorik' in pg.inner_text('.gnr-rec-info')
    pg.screenshot(path=str(cap / 'gnr_04_receptions_lecture.png'), full_page=True)
    # réglages (G5) : carnets + import des réglages initiaux (données inventées)
    pg.click('[data-onglet=reglages]'); pg.wait_for_selector('.gnr-sauver')
    pg.fill('.gnr-csv-reg', 'liste;code;libelle;nom;immat;reservoir_gnr;reservoir_adblue;heures_debut;alias;actif;note;du;au;index_debut\n'
            'chauffeur;ZZ;Testeur;;;;;;;oui;;;;\nmachine;M1;Machine de test;;;300;20;10;;oui;;;;\nmachine;AUT;Autre machine (écrire laquelle);;;;;;;oui;;;;\n'
            'travail;DIV;Divers;;;;;;;oui;;;;\ncarnet;1;Carnet n°1;;;;;;;oui;;2026-10-18;2026-11-06;100000\ncarnet;2;Carnet n°2;;;;;;;oui;;2026-11-07;;100500\n')
    pg.click('.gnr-import-reg'); pg.wait_for_timeout(100)
    print('import:', pg.inner_text('.gnr-msg3'))
    pg.screenshot(path=str(cap / 'gnr_05_reglages.png'), full_page=True)
    pg.click('.gnr-sauver'); pg.wait_for_timeout(300)
    print('reglages:', pg.locator('.gnr-msg').inner_text())
    assert 'enregistrées' in pg.locator('.gnr-msg').inner_text()
    pg.click('[data-onglet=carnet]'); pg.wait_for_selector('.gnr-couv')
    assert 'Testeur' in pg.inner_text('.gnr-couv ~ .gnr-chauffeurs') if pg.locator('.gnr-couv ~ .gnr-chauffeurs').count() else True
    pg.screenshot(path=str(cap / 'gnr_06_carnet.png'))
    # salarié : pas d'onglets Kevin
    pg2 = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg2.on('pageerror', lambda e: errs.append('PAGEERROR2 ' + str(e)))
    pg2.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg2.goto(base + '?role=salarie&prenom=Matteo'); pg2.wait_for_selector('.gnr-nouveau')
    ong = pg2.locator('[data-onglet]').all_inner_texts()
    print('onglets salarie:', ong)
    assert not any('Réception' in o for o in ong)
    pg2.click('.gnr-nouveau'); pg2.wait_for_selector('form.gnr-form')
    # v0.4 (G1) : plus de choix du chauffeur, la personne connectée est notée toute seule
    assert pg2.locator('[name=chauffeur]').count() == 0, 'le choix du chauffeur doit avoir disparu'
    assert 'Noté par' in pg2.inner_text('.gnr-qui') and 'Matteo' in pg2.inner_text('.gnr-qui'), pg2.inner_text('form.gnr-form')[:300]
    print('noté par :', pg2.inner_text('.gnr-qui'))
    pg2.screenshot(path=str(cap / 'gnr_07_salarie_plein.png'))
    t = pg2.content()
    assert 'prix' not in t.lower() and '€' not in t
    b.close()
print('ERREURS CONSOLE:', errs)
assert not errs, errs
print('gnr_playwright : OK')
