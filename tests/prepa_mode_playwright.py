"""Prépa vêlage arrêtée ou à la ration de Maguelo (démo tests/alim.html, valeurs FICTIVES), téléphone 390 × 844.
La réponse « plan » de la démo est changée comme le ferait le serveur (prepa.mode, 0 kg, aucune part). Vérifie : une ligne « Prépa
arrêtée » sur la carte et sur « Avant la mélangeuse », pas de champ prépa, page qui recalcule, chargement qui commence sans part
prépa, pas de défilement de côté ; sans « mode » (ancien serveur) : écran d'avant.
Usage : python3 tests/prepa_mode_playwright.py [dossier des captures] ; ARV_ALIM=chemin/alim.html : un autre téléphone (ex. la 0.6.4)."""
import os, sys, pathlib, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

PAGE = pathlib.Path(os.environ.get("ARV_ALIM") or pathlib.Path(__file__).resolve().parent / "alim.html")
ANCIEN = bool(os.environ.get("ARV_ALIM"))
URL = PAGE.as_uri() + "?melangeuse.temps_melange_min=0&melangeuse.vl_calcul=appli&melangeuse.vl_max_kg=10000"
SORTIE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/prepa_mode"); SORTIE.mkdir(parents=True, exist_ok=True)
SANS_PREPA = """mode => { const d = ARVORIK.modules.melangeuse.demo;
  const net = p => { if (!p || !p.vl) return p; const V = p.vl, k = V.prepaJour || 0;
    Object.assign(V.prepa, {mode, vaches: 0, kg: 0, prochaine: '', source: mode === 'maguelo' ? 'ration de Maguelo' : 'prépa arrêtée'});
    V.total -= k; V.resteACharger -= k; V.prepaJour = 0; V.melangeuses.forEach(m => { m.total -= m.prepaKg || 0; m.prepaKg = 0; }); V.semaine.forEach(j => { if (j.prepaKg) j.mels = j.mels.map((x, i) => i ? x : x - j.prepaKg); j.prepaKg = 0; });
    p.tournees.forEach(t => { if (t.calcul === 'appli' && t.autreLot) { const T = t.lignes.reduce((x, l) => x + l.cible, 0); t.lignes.forEach(l => { l.cible = Math.round(l.cible * (T - t.autreLot.kg) / T); }); }
      if (t.calcul === 'appli') Object.assign(t, {autreLot: null, lots: ['VL_BREHAND'], repartition: {VL_BREHAND: 1}, joursLots: {}, animauxLots: {VL_BREHAND: V.vaches}, etapesFin: ['Distribuer aux VL']}); }); return p; };
  ['plan', 'vljour'].forEach(a => { const f = d[a]; d[a] = async (...x) => net(await f.apply(d, x)); }); }"""
erreurs, n = [], 0

def verif(c, m):
    global n
    assert c, m
    n += 1

with sync_playwright() as p:
    chrome = "/usr/bin/google-chrome"
    nav = p.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])
    for mode, texte in (("arret", "Prépa arrêtée"), ("maguelo", "ration de Maguelo"), (None, None)):
        page = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR").new_page()
        page.clock.install(time=datetime.datetime(2026, 12, 29, 7, 0, tzinfo=ZoneInfo("Europe/Paris")))
        page.on("console", lambda m: erreurs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: erreurs.append(str(e)))
        page.on("dialog", lambda d: d.accept())
        page.goto(URL)
        if mode: page.evaluate(SANS_PREPA, mode)
        page.select_option("#t-qui", "Léa|chauffeur"); page.click(".t-barre [data-v=melangeuse]")
        carte = page.locator(".mg-vl"); expect(carte).to_contain_text("Ration VL d'aujourd'hui")
        ligne = page.locator("[data-prepa-mode]")
        if mode and not ANCIEN: expect(ligne).to_have_count(1); expect(ligne).to_contain_text(texte); expect(ligne).to_be_visible()
        else: expect(ligne).to_have_count(0)
        verif(("kg prépa" in carte.inner_text() or "prépa)" in carte.inner_text()) == (mode is None), f"{mode} : part prépa sur la carte seulement sans mode")
        page.screenshot(path=str(SORTIE / f"{mode or 'vl'}_carte.png"), full_page=True)
        page.click(".mg-onglets [data-o=avant]"); expect(page.locator("#av-res")).to_be_visible()
        expect(page.locator("#av-prepa")).to_have_count(0 if mode and not ANCIEN else 1)
        if mode and not ANCIEN: expect(ligne).to_have_count(1); expect(ligne).to_contain_text(texte)
        avant = page.locator("#av-res .av-tot b").inner_text(); page.click("[data-pas=vaches][data-sens='1']")
        verif(page.locator("#av-res .av-tot b").inner_text() != avant, f"{mode} : la page recalcule")
        verif(("prépa" in page.locator("#av-res").inner_text()) == (mode is None), f"{mode} : pas de kg prépa sur la page")
        verif(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "pas de défilement de côté")
        page.screenshot(path=str(SORTIE / f"{mode or 'vl'}_avant.png"), full_page=True)
        page.click("#av-go"); expect(page.locator("[data-photo]").first).to_be_visible(timeout=8000)
        ch = page.evaluate("Object.keys(localStorage).map(k => localStorage.getItem(k)).filter(x => x && x.includes('VL_BREHAND')).join('|')")
        verif(ch and ("PREPA\":" in ch) == (mode is None), f"{mode} : chargement sans part prépa")
        page.screenshot(path=str(SORTIE / f"{mode or 'vl'}_charge.png"), full_page=True)
        page.context.close()
    nav.close()
assert not erreurs, "erreurs console : %s" % erreurs
print("prepa_mode_playwright%s : %d vérifications OK · captures dans %s" % (" (ancien téléphone)" if ANCIEN else "", n, SORTIE))
