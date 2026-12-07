"""Test navigateur v0.5.5 (mode démo, 390 × 844) : passage de 13 h → la vache vue ce matin qui va moins bien est en premier dans
« Bovins à consulter » avec « Contrôle court » ; réponses marche / température / appétit ; 39,8 °C → « creuse plus » ;
« c'était nécessaire de la revoir ? » non sans pourquoi → refusé ; avec pourquoi → enregistré puis diagnostic complet.
Usage : python3 tests/sante_v055_playwright.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

ok, err = [], []
def note(c, m):
    if not c:
        raise AssertionError(m)
    ok.append(m); print('OK  ', m)

srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
with sync_playwright() as p:
    try:
        nav = p.chromium.launch()
    except Exception:
        nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); page = ctx.new_page()
    page.on('console', lambda m: err.append(m.text) if m.type == 'error' else None); page.on('pageerror', lambda e: err.append(str(e)))
    page.goto(base + 'index.html?demo=Xavier#m/vaches_voir')
    page.wait_for_selector('.bv')
    premier = page.locator('.bv').first
    note(premier.locator('.n').inner_text() == '4521' and 'examinée ce matin · à revoir (passage de 13 h)' in premier.inner_text(), 'vache examinée ce matin qui va moins bien : en premier, « à revoir (passage de 13 h) » et les raisons')
    note(premier.locator('[data-act=court]').count() == 1 and premier.locator('[data-act=diag]').count() == 1, '« Contrôle court » et « Diagnostic complet »')
    pas = page.locator('.bv', has_text='3987')
    note('pas encore examinée · va moins bien' in pas.inner_text() and pas.locator('[data-act=court]').count() == 0 and pas.locator('[data-act=diag]').count() == 1, 'vache pas encore examinée qui va moins bien : diagnostic complet, pas de contrôle court')
    premier.locator('[data-act=court]').click()
    c = page.locator('.bv-court')
    c.wait_for(state='visible')
    note('ne refais pas tout' in c.inner_text() and c.locator('[data-fait]').count() == 1, 'contrôle court : on ne refait pas le matin ; ce qui n\'a pas été fait est proposé')
    c.locator('[data-q=marche] [data-v=oui]').click(); c.locator('#bv-t').fill('39,8'); c.locator('[data-q=mange] [data-v=oui]').click()
    note('creuse plus' in c.locator('#bv-res').inner_text(), '39,8 °C : « creuse plus »')
    c.locator('[data-enr]').click(); page.wait_for_timeout(150)
    note('nécessaire' in c.locator('#bv-cmsg').inner_text(), 'sans réponse à « c\'était nécessaire ? » : refusé')
    c.locator('[data-q=necessaire] [data-v=non]').click()
    note(c.locator('#bv-pq').is_visible(), '« non » : on demande pourquoi (écrit ou dicté)')
    c.locator('[data-enr]').click(); page.wait_for_timeout(150)
    note('pourquoi' in c.locator('#bv-cmsg').inner_text(), '« non » sans pourquoi : refusé')
    c.locator('#bv-pqt').fill('elle avait juste raté une traite')
    c.locator('[data-enr]').click(); page.wait_for_timeout(1300)
    note(page.evaluate('location.hash') == '#m/sante', 'enregistré, puis diagnostic complet (ça n\'allait pas)')
    ctx.close()
srv.shutdown()
if err:
    print('\n'.join(err)); raise SystemExit(f'{len(err)} erreur(s) console')
print(f'\n{len(ok)} OK, 0 erreur console')
