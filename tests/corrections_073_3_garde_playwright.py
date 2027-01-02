"""Corrections 0.7.3 (F3), G2 : « kg gardés » vidé par erreur = l'ancien nombre reste ; 0 tapé = « Tu ne gardes rien pour les box 2 et 3 ? ».
   Démo tests/alim.html (chiffres INVENTÉS), 390 × 844. flock /tmp/nav.lock python3 tests/corrections_073_3_garde_playwright.py
   0.7.4 : le départ se fait par le gros bouton ; « Mélangeuse de … t » n'est plus chez le chauffeur : la dernière partie est jouée avec Kevin (« Détail du jour »)."""
import os, sys, pathlib, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mel_ecrans as mel

PAGE = pathlib.Path(__file__).resolve().parent / "alim.html"
URL = PAGE.as_uri() + "?melangeuse.temps_melange_min=0&melangeuse.vl_calcul=appli&melangeuse.vl_max_kg=5000"
ok, ko, erreurs, questions, reponse = [], [], [], [], [False]


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


def dialogue(d):
    questions.append(d.message); d.accept() if reponse[0] else d.dismiss()


def taper(p, v):
    """taper puis quitter le champ"""
    p.fill("#mg-autre", v); p.evaluate("document.activeElement && document.activeElement.blur()"); p.wait_for_timeout(700)


with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=["--no-sandbox"])
    c = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR")
    p = c.new_page(); p.set_default_timeout(8000)
    p.clock.install(time=datetime.datetime(2027, 1, 5, 7, 0, tzinfo=ZoneInfo("Europe/Paris")))
    p.on("pageerror", lambda e: erreurs.append(str(e))); p.on("dialog", dialogue)
    p.goto(URL); p.add_script_tag(path=str(PAGE.parent.parent / "calculs" / "moteur.js"))
    p.select_option("#t-qui", "Léa|chauffeur")
    p.click(".t-barre [data-v=melangeuse]") if p.locator(".t-barre").is_visible() else None
    mel.charger(p); p.wait_for_selector(".mg-liste")
    for i in range(p.locator(".mg-liste .mg-al").count()):
        p.click("[data-photo] .t-demo-ph"); expect(p.locator(".mg-grille .mg-marque")).to_have_count(i + 1)
    p.click("#mg-melok"); p.wait_for_selector("[data-auge]")
    garde = lambda: p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03')).autreKg")
    g0 = int(p.input_value("#mg-autre")); note(g0 > 0, f"kilos gardés au départ : {g0}")

    def essais(ou):
        questions.clear(); reponse[0] = False
        taper(p, ""); note((garde() or g0) == g0 and p.input_value("#mg-autre") == str(g0) and not questions, f"{ou} : champ vidé = {g0} gardés ({garde()})")
        taper(p, "0"); note(questions == ["Tu ne gardes rien pour les box 2 et 3 ?"] and (garde() or g0) == g0 and p.input_value("#mg-autre") == str(g0), f"{ou} : 0 puis « non » = {g0} gardés ({garde()}, {questions})")

    essais("avant la distribution")
    p.click("[data-auge=vide]")
    p.click("#mg-servi"); p.wait_for_selector("#mg-ajoute"); essais("paille et ZeoBooster")
    taper(p, "300"); note(garde() == 300 and "300" in p.inner_text("#mg-action"), f"un autre nombre est pris ({garde()})")
    p.click("#mg-ajoute"); p.wait_for_timeout(200); note(p.evaluate("!!JSON.parse(localStorage.getItem('arvorik_mel_v03')).ajoute"), "« C'est ajouté » marche après la saisie")
    c.close()
    # 0 confirmé : la prépa est bien enlevée
    c = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR")
    p = c.new_page(); p.set_default_timeout(8000)
    p.clock.install(time=datetime.datetime(2027, 1, 5, 7, 0, tzinfo=ZoneInfo("Europe/Paris")))
    p.on("pageerror", lambda e: erreurs.append(str(e))); p.on("dialog", dialogue)
    p.goto(URL); p.add_script_tag(path=str(PAGE.parent.parent / "calculs" / "moteur.js"))
    p.select_option("#t-qui", "Léa|chauffeur")
    p.click(".t-barre [data-v=melangeuse]") if p.locator(".t-barre").is_visible() else None
    mel.charger(p); p.wait_for_selector(".mg-liste")
    for i in range(p.locator(".mg-liste .mg-al").count()):
        p.click("[data-photo] .t-demo-ph"); expect(p.locator(".mg-grille .mg-marque")).to_have_count(i + 1)
    p.click("#mg-melok"); p.wait_for_selector("[data-auge]")
    reponse[0] = True; p.fill("#mg-autre", "0"); p.click("[data-auge=vide]"); p.wait_for_timeout(300)
    note(garde() == 0 and p.locator("#mg-fin").count() == 1, f"0 puis « Vide » touché tout de suite : question, « oui », la distribution commence sans 2e toucher ({garde()})")
    c.close()
    # mélangeuse fabriquée par le téléphone (T2b, défaut 1) : « Mélangeuse de … t » reste guidée
    c = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR")
    p = c.new_page(); p.set_default_timeout(8000)
    p.clock.install(time=datetime.datetime(2027, 1, 5, 7, 0, tzinfo=ZoneInfo("Europe/Paris")))
    p.on("pageerror", lambda e: erreurs.append(str(e))); p.on("dialog", lambda d: d.accept())
    p.goto(URL); p.add_script_tag(path=str(PAGE.parent.parent / "calculs" / "moteur.js"))
    p.select_option("#t-qui", "Léa|chauffeur")
    p.click(".t-barre [data-v=melangeuse]") if p.locator(".t-barre").is_visible() else None
    p.select_option("#t-qui", "Kevin|kevin"); mel.boutons(p)
    x = p.evaluate("""() => { const P = {vl: {vaches: 100, base: [{code: 'A', aliment: 'Foin inventé', kgBrut: 10, cle: 'A'}], prepa: {kg: 520, paille: 105, zeo: 39, vaches: 14, jours: 2,
        etapes: ['Ajouter 105 kg de paille et 39 kg de ZeoBooster', 'Mélanger, puis distribuer aux box 2 et 3'], parBox: [{box: 2, vaches: 6, kg: 285}, {box: 3, vaches: 8, kg: 379}]}}};
      const f = k => ARVORIK.melPont.tourneeVL(P, null, 3000, k, 'essai'); return [f(520), f(260), f(0)].map(t => ({a: t.autreLot, e: t.etapesFin})); }""")
    plein, demi, sans = x
    note(plein["a"].get("parBox") and plein["a"]["paille"] == 105 and plein["a"]["zeo"] == 39 and [b["kg"] for b in plein["a"]["parBox"]] == [285, 379] and plein["a"].get("melangeMin") is not None, f"tournée du téléphone : parBox, paille, zeo, mélange ({plein['a']})")
    note(demi["a"].get("paille") == 52.5 and demi["a"].get("zeo") == 19.5 and sum(b["kg"] for b in demi["a"].get("parBox", [])) == 332 and demi["e"][2].startswith("Ajouter 52,5 kg de paille et 19,5"), f"moitié gardée : moitié de paille et de ZeoBooster ({demi})")
    note(sans["a"] is None, "sans prépa : rien")
    mel.detail(p)
    if p.locator("#mg-10t").count():
        p.click("#mg-10t"); p.wait_for_timeout(500)
        if p.locator("#mg-go").count() and not p.locator(".mg-liste").count(): p.click("#mg-go")
        p.wait_for_selector(".mg-liste")
        for i in range(p.locator(".mg-liste .mg-al").count()):
            p.click("[data-photo] .t-demo-ph"); expect(p.locator(".mg-grille .mg-marque")).to_have_count(i + 1)
        p.click("#mg-melok"); p.click("[data-auge=vide]")
        note(p.locator("#mg-servi").count() == 1, "« Mélangeuse de … t » puis chargement : « Vaches servies » est là")
    else: note(False, "bouton « Mélangeuse de … t » absent de la démo")
    note(not erreurs, f"aucune erreur de page {erreurs[:3]}")
    nav.close()
print(f"corrections_073_3_garde_playwright : {len(ok)} OK, {len(ko)} échec(s)"); sys.exit(1 if ko else 0)
