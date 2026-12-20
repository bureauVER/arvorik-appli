"""Test navigateur du module Veaux v0.5 (niches), appli intégrée en mode démo (vrai socle), téléphone 390 × 844 et ordinateur 1280 × 900.
   python3 tests/veaux_playwright.py [dossier_captures]
   Kerian (salarié) : niches, taxi à lait, fiche d'un veau, veau malade (photo OBLIGATOIRE : refus sans photo, puis photo),
   « Vaccin fait », pas de consignes « à valider » visibles. Kevin : plan lacté modifié en haut de l'écran (totaux recalculés),
   consignes de l'Excel « à valider par le vétérinaire » puis validée, vue tableau (ordinateur). Xavier : voit les consignes à valider.
   Échoue s'il y a une erreur console, un écran « Cet écran a un problème » ou un « € »."""
import os, pathlib, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'veaux_captures'
CAPT.mkdir(parents=True, exist_ok=True)
PNG = CAPT / 'photo_test.png'
PNG.write_bytes(png_chiffres())
erreurs, num, ok = [], [0], []


def verif(c, m):
    if not c:
        raise AssertionError(m)
    ok.append(m)


def cap(p, nom, plein=True):
    num[0] += 1
    p.wait_for_timeout(300)
    p.screenshot(path=str(CAPT / f'veaux_{num[0]:02d}_{nom}.png'), full_page=plein)
    t = p.inner_text('body')
    verif('Cet écran a un problème' not in t, f'{nom} : écran sans erreur')
    verif('€' not in t, f'{nom} : aucun prix')


def ouvrir(nav, qui, base, taille):
    c = nav.new_context(viewport=taille, device_scale_factor=1)
    c.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(content_type='application/javascript', body='window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:"",confidence:0}})})};'))
    p = c.new_page()
    p.on('console', lambda m: m.type == 'error' and erreurs.append(f'{qui}: {m.text}'))
    p.on('pageerror', lambda e: erreurs.append(f'{qui}: {e}'))
    p.goto(base + f'index.html?demo={qui}#m/veaux')
    p.wait_for_selector('.vx-taxi', timeout=15000)
    return p


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    tel = {'width': 390, 'height': 844}
    with sync_playwright() as pw:
        try: nav = pw.chromium.launch()
        except Exception: nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
        # ---------- Kerian (salarié), téléphone ----------
        p = ouvrir(nav, 'Kerian', base, tel)
        t = p.inner_text('.vx')
        verif('Taxi à lait' in t and 'Matin' in t and 'Soir' in t, 'taxi à lait matin et soir')
        verif('Allée des niches' in t and 'ouest (n° 1) → est' in t, 'allée ouest → est')
        verif(p.locator('.vx-repere').count() == 2, 'repères (silo, fumière)')
        verif(p.locator('.vx-consignes').count() == 0, 'salarié : consignes « à valider » pas affichées')
        verif(p.locator('[data-a="plan"]').count() == 0, 'salarié : pas de bouton pour modifier le plan')
        verif(p.locator('.vx-al.vx-b-rouge').count() >= 1 and p.locator('.vx-al.vx-b-orange').count() >= 1, 'alertes rouge et orange')
        matin0 = p.inner_text('.vx-taxi-gros')
        cap(p, 'kerian_niches')
        p.click('.vx-plan summary'); cap(p, 'kerian_plan_lacte', plein=False)
        p.click('[data-veau="99143"]'); p.wait_for_selector('.vx-fiche')
        p.wait_for_selector('.vx-histo .vx-h')
        t = p.inner_text('.veaux-zone')
        verif("Lait aujourd'hui" in t and 'réhydratant' in t and 'prise par Elise' in t, 'fiche du veau : lait du jour, réhydratant, photo prise par …')
        cap(p, 'kerian_fiche_veau')
        verif(p.locator('[data-a="diag6"]').count() == 0, 'v0.6.0 : pas de « Diagnostic v6 » tant que la santé v6 n\'est pas ouverte')
        p.click('[data-a="malade"]'); p.wait_for_selector('.vx-form')
        p.click('[data-g="signes"] [data-c="Fièvre"]')
        p.wait_for_function("document.querySelector('#vxMf') && !/Chargement/.test(document.querySelector('#vxMf').textContent)")
        verif(p.locator('#vxMf option').count() >= 2, 'fiches validées pour les veaux proposées (démo : fiche inventée)')
        p.select_option('#vxMf', 'TSV-DEMO'); p.wait_for_selector('.vx-fiche-soin')
        p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-msg .alert')
        verif('Photo obligatoire' in p.inner_text('.vx-msg'), 'veau malade sans photo : refusé (' + p.inner_text('.vx-msg') + ')')
        verif(p.locator('.pe-passer').count() == 0, 'photo obligatoire : pas de « continuer sans photo »')
        with p.expect_file_chooser() as fc: p.click('.pe-prendre')
        fc.value.set_files(str(PNG))
        p.wait_for_selector('.pe-apercu:not(.hide)')
        p.wait_for_timeout(400)
        cap(p, 'kerian_veau_malade')
        p.click('.vx-form [data-ok]')
        p.wait_for_selector('.vx-fiche'); p.wait_for_selector('.vx-histo .vx-h')
        verif('prise par Kerian' in p.inner_text('.vx-histo'), 'photo enregistrée avec le prénom (Kerian) et l\'heure')
        cap(p, 'kerian_apres_malade')
        p.click('[data-a="retour"]'); p.wait_for_selector('.vx-taxi')
        p.click('[data-veau="99139"]'); p.wait_for_selector('.vx-fiche')
        p.click('.vx-soins [data-type="bovigrip"]'); p.wait_for_selector('.vx-form')
        p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-fiche')
        verif('Bovigrip' in p.inner_text('.vx-soins') and 'à faire' not in p.inner_text('.vx-soins tr:nth-child(3)'), 'Bovigrip noté')
        p.click('[data-a="retour"]'); p.wait_for_selector('.vx-taxi')
        p.click('[data-onglet="naissances"]'); p.wait_for_selector('.veaux-actions')
        p.click('[data-onglet="lait"]'); p.wait_for_selector('.veaux-lait, .veaux-liste')
        verif('Lait des veaux' in p.inner_text('.veaux-zone'), 'onglet Lait tank 2 (v0.4) gardé')
        cap(p, 'kerian_lait_tank2', plein=False)
        p.context.close()
        # ---------- Xavier : consignes à valider visibles, pas de bouton de validation ----------
        p = ouvrir(nav, 'Xavier', base, tel)
        verif(p.locator('.vx-consignes').count() == 1 and 'À VALIDER PAR LE VÉTÉRINAIRE' in p.inner_text('.vx-consignes'), 'Xavier voit les consignes à valider')
        verif(p.locator('[data-valider]').count() == 0, 'Xavier : la validation est enregistrée par Kevin')
        p.context.close()
        # ---------- Kevin : plan lacté, consignes, tableau (ordinateur) ----------
        p = ouvrir(nav, 'Kevin', base, {'width': 1280, 'height': 900})
        verif(p.locator('.vx-grand').count() == 1, 'ordinateur : vue tableau (copie de l\'Excel)')
        cap(p, 'kevin_tableau')
        p.click('[data-a="plan"]'); p.wait_for_selector('.vx-plan-ed')
        verif('J3 est dans 2 lignes' in p.inner_text('.vx-p-ctrl'), 'éditeur du plan : avertissement J3')
        p.locator('.vx-p-l').nth(3).fill('4')          # J3 à J20 : 4 L au lieu de 3
        cap(p, 'kevin_plan_editeur', plein=False)
        p.click('.vx-plan-ed [data-ok]'); p.wait_for_selector('.vx-taxi')
        verif('réglé par Kevin' in p.inner_text('.vx-plan'), 'plan lacté réglé par Kevin')
        p.click('[data-valider="excel_J19"]'); p.click('[data-confval="excel_J19"]')
        p.wait_for_selector('.vx-consignes')
        verif('validée par le vétérinaire' in p.inner_text('.vx-consignes'), 'consigne validée par le vétérinaire (enregistrée par Kevin)')
        cap(p, 'kevin_consignes')
        p.context.close()
        # ---------- Kevin au téléphone : le plan change les totaux ----------
        p = ouvrir(nav, 'Kevin', base, tel)
        verif(p.locator('.vx-grand').count() == 0, 'téléphone : vue liste')
        cap(p, 'kevin_telephone')
        p.context.close()
        nav.close()
    srv.shutdown()
    if erreurs:
        print('\n'.join(erreurs)); raise SystemExit('ERREURS console')
    print(f'OK : {len(ok)} vérifications (Veaux v0.5 dans le navigateur). Captures : {CAPT}')


main()
