"""v0.5.6 – Mélangeuse VL : ration calculée par l'appli, recalculée en direct (démo tests/alim.html, téléphone 390 × 844).
Usage : python3 tests/melangeuse_vl_playwright.py [dossier des captures]   (défaut : /tmp/mel_vl)
Horloge fixée au mardi 08/12/2026 6 h 40 (Paris). Valeurs FICTIVES (démo). Vérifie : ration provisoire sans refus,
recalcul dès que les refus sont notés, ordre de chargement changé et gardé, trop chargé → aliments restants augmentés,
mélangeuse 2 = besoin − mélangeuse 1 réellement chargée, heures données dans l'appli. Échoue s'il y a une erreur console."""
import os, re, sys, pathlib, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

PARIS = ZoneInfo("Europe/Paris")
PAGE = pathlib.Path(__file__).resolve().parent / "alim.html"
URL = PAGE.as_uri() + "?melangeuse.temps_melange_min=0&melangeuse.vl_calcul=appli&melangeuse.vl_planning=jour"
SORTIE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/mel_vl")
SORTIE.mkdir(parents=True, exist_ok=True)
erreurs, ok = [], [0]

def nb(t):
    t = re.sub(r"[\s  ]", "", t).replace(",", ".")
    m = re.search(r"-?\d+(\.\d+)?", t)
    return float(m.group(0)) if m else None

def verif(c, m):
    assert c, m
    ok[0] += 1

def grille(page):
    """lignes du plan : [(aliment, cible, pese)]"""
    cases = page.locator(".mg-grille > div").all_text_contents()[4:]
    return [(cases[i + 1].strip().split("  ")[0].strip(), nb(cases[i + 2]), cases[i + 3].strip()) for i in range(0, len(cases), 4)]

with sync_playwright() as p:
    chrome = "/usr/bin/google-chrome"
    nav = p.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])
    page = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR").new_page()
    page.clock.install(time=datetime.datetime(2026, 12, 8, 6, 40, tzinfo=PARIS))
    page.on("console", lambda m: erreurs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: erreurs.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)

    print("· mélangeuse avant les refus : ration provisoire, 2 mélangeuses (demain jour prémix)")
    page.select_option("#t-qui", "Léa|chauffeur")
    page.click(".t-barre [data-v=melangeuse]")
    expect(page.locator(".mg-vl")).to_contain_text("Ration VL du jour")
    expect(page.locator(".mg-vl")).to_contain_text("Refus VL pas encore notés")
    expect(page.locator(".mg-vl")).to_contain_text("l'avance se charge aujourd'hui")
    expect(page.locator(".mg-puce")).to_have_count(4)   # VL 1, VL 2, prémix, génisses
    total0 = nb(page.locator(".mg-vl .mg-q").inner_text())
    verif(total0 and total0 > 5000, "total provisoire : %s" % total0)
    page.screenshot(path=str(SORTIE / "01_avant_refus.png"), full_page=True)

    print("· refus VL notés (3 h restantes) → ration recalculée")
    page.select_option("#t-qui", "Paul|salarie")
    page.click(".t-barre [data-v=refus]")
    for k in ("entree", "fond"):
        page.click(f"[data-photo={k}] .t-demo-ph")
    page.click(".rf-h[data-min='180']")
    page.click("#rf-conf [data-conf=oui]")
    page.click("[data-bloc=q3] [data-v=oui]")
    page.click("[data-bloc=q3b] [data-v=non]")
    page.click("[data-bloc=q3c] [data-v=non]")   # v0.5.9 : « surtout de la paille ? »
    page.click("#rf-voir")
    expect(page.locator(".rf-tete h2")).to_contain_text("Il reste 3 h")
    page.select_option("#t-qui", "Léa|chauffeur")
    page.click(".t-barre [data-v=melangeuse]")
    expect(page.locator(".mg-vl")).to_contain_text("Refus notés par")
    expect(page.locator(".mg-vl")).to_contain_text("auge vide vers 9 h 40")
    total1 = nb(page.locator(".mg-vl .mg-q").inner_text())
    verif(total1 < total0, "refus : 3 h de ration encore dans l'auge → moins à charger (%s < %s)" % (total1, total0))
    page.screenshot(path=str(SORTIE / "02_apres_refus.png"), full_page=True)

    print("· ordre de chargement : maïs en premier, gardé")
    avant = [a for a, _, _ in grille(page)]
    page.click("#mg-ordre")
    idx = next(i for i, a in enumerate(avant) if "maïs" in a)
    for k in range(idx, 0, -1):
        page.click(f"[data-haut='{k}']")
    page.screenshot(path=str(SORTIE / "03_ordre.png"), full_page=True)
    page.click("#mg-ordok")
    apres = [a for a, _, _ in grille(page)]
    verif("maïs" in apres[0], "maïs en premier : %s" % apres)
    page.click(".t-barre [data-v=accueil]")
    page.click(".t-barre [data-v=melangeuse]")
    expect(page.locator(".mg-vl")).to_be_visible()
    verif([a for a, _, _ in grille(page)] == apres, "ordre gardé en revenant : %s" % [a for a, _, _ in grille(page)])

    print("· VL 1 : maïs trop chargé de 20 % → aliments restants augmentés")
    base = grille(page)
    page.click("#mg-go")
    expect(page.locator(".mg-ct")).to_contain_text("Fais la tare")
    print("· mode chargement : plein écran, aliment en grand, photo obligatoire avant le chiffre")
    expect(page.locator(".t-barre")).to_be_hidden()
    expect(page.locator(".mg-gros .mg-alim")).to_contain_text("maïs")
    expect(page.locator("#mg-val")).to_be_disabled()
    expect(page.locator("[data-photo] select")).to_have_count(0)   # pas de « pas de photo, pourquoi ? »
    expect(page.locator(".mg-ph")).not_to_contain_text("À quoi ça ressemble")
    page.screenshot(path=str(SORTIE / "035_mode_chargement.png"))
    page.click("[data-photo] .t-demo-ph")
    page.click("#mg-garde button")   # v0.6.7 : le poids lu se garde tout seul ; on le corrige (avant : « Non, je tape »)
    page.click("#mg-corpoids")
    page.fill("#mg-cor", str(round(base[0][1] * 1.2)))
    page.click("#mg-corok")
    expect(page.locator(".mg-t6 tbody tr")).to_have_count(len(base) - 1)   # v0.6.4, écran 6 : avant → après
    page.click("#mg-compris")
    expect(page.locator(".mg-note.w").filter(has_text="Recalculé en direct")).to_contain_text("+20,0 %")
    g = grille(page)
    for (a, c0, _), (_, c1, _) in zip(base[1:], g[1:]):
        verif(abs(c1 - c0 * 1.2) <= max(1, c0 * 0.003), "%s : %s → %s (× 1,2)" % (a, c0, c1))
    page.screenshot(path=str(SORTIE / "04_recalcul_direct.png"), full_page=True)
    charges = [round(base[0][1] * 1.2)]
    for i in range(1, len(base)):
        page.click("[data-photo] .t-demo-ph")
        expect(page.locator(".mg-grille .mg-marque")).to_have_count(i + 1)   # v0.6.7 : le poids lu se garde tout seul (plus de « C'est bon »)
        charges.append(nb(page.locator("#mg-garde b").inner_text()))
    expect(page.locator("#mg-melok")).to_have_text("Mélange fini", timeout=5000)
    page.click("#mg-melok")
    page.click("[data-auge=vide]")   # v0.6.4 : l'état de l'auge = la distribution commence
    page.clock.run_for(61000)   # 0.7.3 : « Terminé » plus d'une minute après le début, comme en vrai (sinon : « C'est vraiment fini ? »)
    page.click("#mg-fin")
    expect(page.locator(".mg-note.ok").last).to_contain_text("Chargement enregistré")
    expect(page.locator(".t-barre")).to_be_visible()   # fini : on retrouve les bandeaux

    print("· VL 2 = besoin du jour − ce que VL 1 a vraiment chargé")
    page.click("#mg-suiv")
    expect(page.locator(".mg-tete h2")).to_contain_text("mélangeuse 2 sur 2")
    expect(page.locator(".mg-vl")).to_contain_text("✓")
    total = nb(page.locator(".mg-vl .mg-q").inner_text())
    t2 = sum(c for _, c, _ in grille(page))
    verif(abs(t2 - (total - sum(charges))) <= 8, "VL 2 : %s ≈ %s − %s" % (t2, total, sum(charges)))
    page.screenshot(path=str(SORTIE / "05_vl2.png"), full_page=True)

    print("· heures données dans l'appli : demain 8 h 30 → plus à charger")
    page.click(".mg-vlreg summary")
    page.fill("[data-vl=demain]", "08:30")
    page.click("#mg-vlok")
    expect(page.locator("#mg-msg")).to_contain_text("Ration recalculée")
    verif(nb(page.locator(".mg-vl .mg-q").inner_text()) > total, "plus d'heures à couvrir : plus de ration")
    page.screenshot(path=str(SORTIE / "06_heures.png"), full_page=True)

    verif(not erreurs, "erreurs console : %s" % erreurs)
    print(f"melangeuse_vl_playwright : {ok[0]} vérifications OK · captures dans {SORTIE}")
    nav.close()

# v0.5.6b : écrans sans défilement horizontal sur téléphone (Galaxy 412 px, petit 360 px) ; MS : 2e analyse si > 2 points
with sync_playwright() as p:
    chrome = "/usr/bin/google-chrome"
    nav = p.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])
    for larg, haut in ((412, 915), (360, 780)):
        page = nav.new_context(viewport={"width": larg, "height": haut}, timezone_id="Europe/Paris", locale="fr-FR").new_page()
        page.on("pageerror", lambda e: erreurs.append(str(e)))
        page.goto(URL + "&qui=Kevin&vue=ration")
        expect(page.locator(".ra-msl").first).to_be_visible()
        debord = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        verif(debord <= 0, "Ration du jour %s px : pas de défilement horizontal (%s px de trop)" % (larg, debord))
        page.locator("[data-msi='0']").fill("41")
        page.click("[data-msok='0']")
        expect(page.locator("[data-msi2='0']")).to_be_visible()
        expect(page.locator("#ra-msg")).to_contain_text("2e analyse")
        page.screenshot(path=str(SORTIE / ("07_ration_ms_%s.png" % larg)), full_page=True)
        if larg == 412:
            page.click(".t-barre [data-v=melangeuse]")
            page.click(".mg-onglets [data-o=ms]")
            page.click("[data-ms='0']")
            page.click("[data-photo] .t-demo-ph")
            expect(page.locator("[data-photo]")).to_contain_text("Photo prise")
            page.fill("[data-g=frais]", "100")
            page.fill("[data-g=sec]", "41")
            expect(page.locator("#mg-ms2")).to_be_visible()
            expect(page.locator("#mg-msok")).to_be_disabled()
            page.fill("[data-g=frais2]", "100")
            page.fill("[data-g=sec2]", "40")
            expect(page.locator("#mg-msres2")).to_contain_text("moyenne 40,5")
            expect(page.locator("#mg-msok")).to_be_enabled()
            debord = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            verif(debord <= 0, "MS mélangeuse : pas de défilement horizontal")
            page.screenshot(path=str(SORTIE / "08_ms_2e_analyse.png"), full_page=True)
    verif(not erreurs, "erreurs : %s" % erreurs)
    print(f"melangeuse_vl_playwright (téléphones) : {ok[0]} vérifications OK")
    nav.close()
