"""Usage : python3 tests/photo_socle_playwright.py [dossier des captures]
Vérifie, avec le VRAI socle (index.html en démo), le composant photo dans Santé (galerie par sous-catégories, raison,
image → réponse) et dans la Mélangeuse (bouses : l'image remplit la réponse)."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, png_chiffres
from playwright.sync_api import sync_playwright
CAPT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
err = []; res = []
def note(c, m): res.append((c, m)); print(('OK   ' if c else 'ECHEC ') + m)
with sync_playwright() as p:
    nav = p.chromium.launch()
    ctx = nav.new_context(viewport={'width': 390, 'height': 844})
    ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(content_type='application/javascript', body="window.Tesseract={createWorker:async()=>({setParameters:async()=>{},recognize:async()=>({data:{text:'38.7',confidence:80}})})};"))
    pg = ctx.new_page()
    pg.on('console', lambda m: err.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: err.append(str(e)))
    pg.goto(base + 'index.html?demo=Xavier#m/sante'); pg.wait_for_selector('.sante-signes', timeout=15000)
    pg.fill('#sante-num', '3550'); pg.wait_for_selector('.sante-ok')
    pg.click('.sante-signe:has-text("Mammite")'); pg.click('[data-act="continuer"]'); pg.wait_for_selector('.sante-q')
    pg.wait_for_timeout(1500)
    pe = pg.locator('[data-q="MAMELLE"] .pe, [data-q="SG08_GRADE"] .pe, .sante-q .pe').first
    note(pe.count() == 1, 'Santé : bloc photo du socle affiché')
    pg.screenshot(path=CAPT + '/Verif_01_sante_photo_galerie.png', full_page=False)
    gal = pg.locator('.sante-q .pe-galerie .pe-img')
    note(gal.count() >= 3, f'Santé : galerie avec {gal.count()} cases (sous-catégories + images du catalogue)')
    # toucher la case « Grumeaux » remplit SG08_GRADE
    carte = pg.locator('.sante-q:has(.pe-img:has-text("Grumeaux"))').first
    carte.locator('.pe-img:has-text("Grumeaux")').first.click(); pg.wait_for_timeout(400)
    rep = pg.locator('[data-q="SG08_GRADE"] .sante-opt[aria-pressed="true"]')
    note(rep.count() == 1 and rep.inner_text().startswith('lait modifié seulement'), 'Santé : l\'image choisie remplit la réponse (choixExemple.categorie)')
    # raison sans photo via le socle
    carte.locator('.pe-passer').click(); carte.locator('.pe-sans [data-r="Animal dangereux"]').click(); pg.wait_for_timeout(300)
    pg.screenshot(path=CAPT + '/Verif_02_sante_raison.png', full_page=False)
    pg.click('[data-act="voir"]'); pg.wait_for_timeout(600)
    txt = pg.inner_text('#v-module')
    note('Prends la photo, ou choisis pourquoi tu ne peux pas : Photo de la mamelle' not in txt, 'Santé : la raison donnée dans le bloc du socle est prise (surChange)')
    # Mélangeuse › Bouses : image → réponse
    pg.goto(base + 'index.html?demo=Matteo#m/melangeuse'); pg.wait_for_selector('.mg-onglets', timeout=15000)
    pg.click('.mg-onglets [data-o="bouses"]'); pg.wait_for_selector('.pe-img', timeout=8000); pg.wait_for_timeout(500)
    pg.locator('.pe-img:has-text("Diarrhée")').first.click(); pg.wait_for_timeout(400)
    pg.screenshot(path=CAPT + '/Verif_03_melangeuse_bouses.png', full_page=False)
    with pg.expect_file_chooser() as fc: pg.click('.pe-prendre')
    open(os.path.join(CAPT, 'arv_test.png'), 'wb').write(png_chiffres()); fc.value.set_files(os.path.join(CAPT, 'arv_test.png'))
    pg.wait_for_selector('.pe-apercu:not(.hide)'); pg.click('.pe-suite'); pg.wait_for_timeout(600)
    t = pg.inner_text('#v-module')
    note('liquide' in t.lower() or 'Liquides' in t, 'Mélangeuse : l\'image « Diarrhée » remplit Liquides (choixExemple.reponse.bouses)')
    pg.screenshot(path=CAPT + '/Verif_04_melangeuse_bouses_rempli.png', full_page=False)
    ph = pg.evaluate('ARVORIK.socle.demoEtat.photos.slice(-1)[0]')
    note(ph and ph.get('fichier') == '(photo gardée par le module)' and ph.get('module') == 'melangeuse', f"Photos : trace de l'étape sans renvoyer la photo (gardée par le module) : {ph}")
    # v0.5.12 : écran 7 segments de la balance (image dessinée ici, pas de photo de la ferme) lu par lecture7.js, sans Tesseract
    lu7 = pg.evaluate('''async () => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d');
      g.fillStyle = '#b8995f'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#d8dade'; g.fillRect(120, 300, 660, 520);
      g.fillStyle = '#3c96d7'; for (let i = 0; i < 9; i++) g.fillRect(240 + i * 48, 350, 30, 45);
      g.fillStyle = '#a5bede'; g.fillRect(180, 415, 540, 280);
      const S = {0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg'};
      g.fillStyle = '#37509f'; const base = 645, hc = 180, lc = 72, ep = 13, it = 0.18;
      const seg = (xa, ya, xb, yb) => { g.beginPath(); [[xa, ya], [xb, ya], [xb, yb], [xa, yb]].forEach(([x, y], k) => { const X = x + it * (base - y); k ? g.lineTo(X, y) : g.moveTo(X, y); }); g.fill(); };
      [...'2715'].reverse().forEach((ch, k) => { const x0 = 685 - lc - k * 88, t = base - hc, m = base - hc / 2;
        for (const s of S[ch]) { if (s === 'a') seg(x0 + ep, t, x0 + lc - ep, t + ep); if (s === 'g') seg(x0 + ep, m - ep / 2, x0 + lc - ep, m + ep / 2); if (s === 'd') seg(x0 + ep, base - ep, x0 + lc - ep, base);
          if (s === 'f') seg(x0, t + 3, x0 + ep, m - 3); if (s === 'e') seg(x0, m + 3, x0 + ep, base - 3); if (s === 'b') seg(x0 + lc - ep, t + 3, x0 + lc, m - 3); if (s === 'c') seg(x0 + lc - ep, m + 3, x0 + lc, base - 3); } });
      const r = await ARVORIK.socle.lireChiffre(c.toDataURL('image/jpeg', 0.85), {afficheur: '7seg', pas: 5});
      return {nombre: r.nombre, methode: r.methode, tess: !!window.Tesseract};
    }''')
    note(lu7 and lu7.get('nombre') == 2715 and lu7.get('methode') == '7seg' and not lu7.get('tess'), f"Mélangeuse : écran 7 segments lu sans réseau (lecture7.js) : {lu7}")
    nav.close()
srv.shutdown()
note(not err, 'aucune erreur console ' + ' | '.join(err[:4]))
sys.exit(0 if all(c for c, m in res) else 1)
