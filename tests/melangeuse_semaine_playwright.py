"""v0.5.9 – refus, tableau de décision, ± heures, planning des mélangeuses de la semaine, « J'ai lu », pause, distribution
en 2 temps, part de la prépa (démo tests/alim.html, valeurs FICTIVES). Téléphone 390 × 844, puis ordinateur 1280 × 900.
Usage : python3 tests/melangeuse_semaine_playwright.py [dossier des captures]   (défaut : /tmp/mel_sem)
Horloge fixée au dimanche 13/12/2026 7 h 00 (Paris). Échoue s'il y a une erreur dans la console."""
import os, re, sys, pathlib, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

PARIS = ZoneInfo("Europe/Paris")
PAGE = pathlib.Path(__file__).resolve().parent / "alim.html"
URL = PAGE.as_uri() + "?melangeuse.temps_melange_min=0&melangeuse.vl_calcul=appli"
SORTIE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/mel_sem")
SORTIE.mkdir(parents=True, exist_ok=True)
erreurs, ok = [], [0]

def terminer(page):
    """0.7.3 : jusqu'à « Terminé ». La démo a la prépa guidée (contrat § F) : « Vaches servies », « C'est ajouté », 3 min, « Fait » par box.
       « Terminé » plus d'une minute après le début de la distribution (comme en vrai) : pas de question."""
    page.click("#mg-servi")
    page.click("#mg-ajoute")
    expect(page.locator("#mg-prepachrono")).to_be_visible()
    page.clock.run_for(181000)
    expect(page.locator("#mg-boxfait")).to_be_visible()
    while page.locator("#mg-boxfait").count():
        page.click("#mg-boxfait")
    page.clock.run_for(61000)
    page.click("#mg-fin")


def nb(t):
    t = re.sub(r"[\s  ]", "", t).replace(",", ".")
    m = re.search(r"-?\d+(\.\d+)?", t)
    return float(m.group(0)) if m else None

def verif(c, m):
    assert c, m
    ok[0] += 1

with sync_playwright() as p:
    chrome = "/usr/bin/google-chrome"
    nav = p.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])
    for (larg, haut, nom) in ((390, 844, "tel"), (1280, 900, "pc")):
        page = nav.new_context(viewport={"width": larg, "height": haut}, timezone_id="Europe/Paris", locale="fr-FR").new_page()
        page.clock.install(time=datetime.datetime(2026, 12, 13, 7, 0, tzinfo=PARIS))
        page.on("console", lambda m: erreurs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: erreurs.append(str(e)))
        page.on("dialog", lambda d: d.accept())
        page.goto(URL)

        print("·", nom, ": refus VL (surtout de la paille) → tableau de décision et planning")
        page.select_option("#t-qui", "Paul|salarie")
        page.click(".t-barre [data-v=refus]")
        for k in ("entree", "fond"):
            page.click(f"[data-photo={k}] .t-demo-ph")
        page.click(".rf-h[data-min='120']")
        page.click("#rf-conf [data-conf=oui]")
        page.click("[data-bloc=q3] [data-v=oui]")
        expect(page.locator("[data-bloc=q3b] .rf-q")).to_have_text("4. Ça chauffe ?")
        expect(page.locator("[data-bloc=q3c] .rf-q")).to_have_text("5. C'est surtout de la paille ?")
        page.click("[data-bloc=q3b] [data-v=non]")
        expect(page.locator("#rf-voir")).to_be_disabled()   # la question 5 manque
        page.click("[data-bloc=q3c] [data-v=oui]")
        page.click("#rf-voir")
        expect(page.locator(".rf-ct")).to_have_text("Jette tout + lame orange")
        expect(page.locator(".rf-cd")).to_contain_text("C'est surtout de la paille")
        expect(page.locator(".rf-vl")).to_contain_text("Tableau de décision")
        expect(page.locator(".rf-vl")).to_contain_text("Planning des mélangeuses")
        expect(page.locator(".rf-vl .vt")).to_contain_text("Trié")
        verif(page.locator(".rf-vl .vs-j").count() == 8, "planning : 8 jours")
        page.screenshot(path=str(SORTIE / f"{nom}_01_refus_vl.png"), full_page=True)
        page.click(".rf-vl [data-ajh='1']")
        expect(page.locator("#rf-ajok")).to_contain_text("Garder ce réglage (+1 h)")
        page.click("#rf-ajok")
        expect(page.locator("#rf-ajok")).to_have_count(0)
        expect(page.locator(".rf-vl .vt-heures")).to_contain_text("+1 h")

        print("·", nom, ": mélangeuse : tableau, ±h, Préparer, « J'ai lu », pause, distribution + prépa")
        page.select_option("#t-qui", "Léa|chauffeur")
        page.click(".t-barre [data-v=melangeuse]")
        expect(page.locator(".mg-vl")).to_contain_text("Ration VL d'aujourd'hui")
        expect(page.locator(".mg-vl")).to_contain_text("il reste de la ration")
        expect(page.locator(".mg-vl .vt")).to_be_visible()
        if nom == "pc":
            expect(page.locator(".mg-vl .vt.large .vt-h")).to_have_count(6)
            expect(page.locator(".mg-vl .vt.large")).to_contain_text("Conseil d'après les refus")
            expect(page.locator(".mg-vl .vs.large")).to_contain_text("dont prépa")
        else:
            expect(page.locator(".mg-vl .vt:not(.large) .vt-h")).to_have_count(5)
        avant = nb(page.locator(".mg-vl .vt-heures b").first.inner_text())
        page.click(".mg-vl [data-ajh='1']")
        apres = nb(page.locator(".mg-vl .vt-heures b").first.inner_text())
        verif(apres and avant and apres > avant, "+1 h : %s → %s kg" % (avant, apres))
        page.click(".mg-vl [data-ajh='0']")
        page.screenshot(path=str(SORTIE / f"{nom}_02_melangeuse.png"), full_page=True)
        expect(page.locator("#mg-go")).to_have_text("Préparer la mélangeuse")
        page.click("#mg-go")
        page.click("[data-photo] .t-demo-ph")
        expect(page.locator("#mg-garde")).to_contain_text("lu et gardé")   # v0.6.7 : gardé tout seul, montré en gros, « Corriger » à côté
        page.screenshot(path=str(SORTIE / f"{nom}_03_jai_lu.png"))
        page.click("#mg-stop")
        expect(page.locator(".mg-pause")).to_contain_text("Mélangeuse arrêtée")
        page.screenshot(path=str(SORTIE / f"{nom}_04_pause.png"))
        page.clock.run_for(60000)
        page.click("#mg-rallume")
        n = page.locator(".mg-grille > div").count() // 4 - 1
        for i in range(1, n):
            page.click("[data-photo] .t-demo-ph")
            expect(page.locator(".mg-grille .mg-marque")).to_have_count(i + 1)   # v0.6.7 : le poids lu se garde tout seul (plus de « C'est bon »)
        expect(page.locator("#mg-melok")).to_have_text("Mélange fini", timeout=5000)
        page.click("#mg-melok")
        expect(page.locator("#mg-autre")).to_have_value("400")
        page.fill("#mg-autre", "380")
        page.click("[data-auge=vide]")   # v0.6.4 : l'état de l'auge = la distribution commence
        expect(page.locator(".mg-cours")).to_contain_text("Distribution en cours")
        page.screenshot(path=str(SORTIE / f"{nom}_05_distribution.png"))
        terminer(page)
        expect(page.locator(".mg-note.ok").last).to_contain_text("Chargement enregistré")
        expect(page.locator(".mg-note.ok").last).to_contain_text("de pause")
        expect(page.locator(".mg-plan").last).to_contain_text("Prépa vêlage")
        verif(nb(page.locator(".mg-plan").last.locator(".mg-kv").filter(has_text="Prépa").inner_text()) == 380, "380 kg pour la prépa")
        page.screenshot(path=str(SORTIE / f"{nom}_06_fin.png"), full_page=True)
        page.context.close()
    nav.close()

assert not erreurs, "erreurs console : %s" % erreurs
print("melangeuse_semaine_playwright : %d vérifications OK · captures dans %s" % (ok[0], SORTIE))
