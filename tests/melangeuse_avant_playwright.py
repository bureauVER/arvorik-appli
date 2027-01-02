"""v0.6.1 (Kevin, 20/12/2026) – page « Avant la mélangeuse » et bouton « Mélangeuse de 10 t » (démo tests/alim.html, valeurs FICTIVES).
Téléphone 390 × 844. Horloge fixée au mardi 22/12/2026 7 h 00 (Paris). Mélangeuse de démo réglée à 10 000 kg (11 000 après une erreur).
Vérifie : après les refus VL, le bouton « Avant la mélangeuse » ouvre la page, tout déjà rempli ; chaque changement recalcule le reste
tout de suite, sans rien envoyer (vaches, heure, jusqu'à quand, heures de ration, refus visés, prépa, nombre de mélangeuses) ;
un salarié ne choisit pas « matin / soir », Kevin oui ; les chiffres tapés restent quand on change de personne (rechargement) ;
« Mélangeuse de 10 t » part tout de suite à 10 000 kg, dit s'il faut une 2e mélangeuse, Kevin choisit, la base garde le choix ;
« Préparer la mélangeuse » depuis la page charge les kg de la page ; 10 t avec 100 vaches : pas de 2e mélangeuse.
Usage : python3 tests/melangeuse_avant_playwright.py [dossier des captures]   (défaut : /tmp/mel_avant). Échoue s'il y a une erreur console.
0.7.3 (l'essai était rouge avant la 0.7.4) : les étapes guidées de la prépa et « C'est vraiment fini ? » avant la fin.
0.7.4 : « Avant la mélangeuse », « Préparer » et « Mélangeuse de 10 t » sont à Kevin seul (Contrôle). Un salarié qui touche « Avant la mélangeuse » sur Refus arrive sur
les boutons. Deux contrôles n'ont plus de place : « Kevin choisit » vu par un salarié, et les chiffres tapés gardés quand une autre personne prend le téléphone."""
import os, re, sys, json, pathlib, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mel_ecrans as mel

PARIS = ZoneInfo("Europe/Paris")
PAGE = pathlib.Path(__file__).resolve().parent / "alim.html"
URL = PAGE.as_uri() + "?melangeuse.temps_melange_min=0&melangeuse.vl_calcul=appli&melangeuse.vl_max_kg=10000&melangeuse.vl_max_ajuste_kg=11000"
SORTIE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/mel_avant")
SORTIE.mkdir(parents=True, exist_ok=True)
erreurs, ok = [], [0]

def nb(t):
    t = re.sub(r"[\s  ]", "", t).replace(",", ".")
    m = re.search(r"-?\d+(\.\d+)?", t)
    return float(m.group(0)) if m else None

def verif(c, m):
    assert c, m
    ok[0] += 1

def a_charger(page):
    return nb(page.locator("#av-res .av-tot b").inner_text())

def params(page):
    return json.loads(page.evaluate("JSON.stringify((ARVORIK.demoAlim.mel || {}).vlParams || {})"))

def nouvelle_page(nav):
    page = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR").new_page()
    page.clock.install(time=datetime.datetime(2026, 12, 22, 7, 0, tzinfo=PARIS))
    page.on("console", lambda m: erreurs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: erreurs.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    return page

def refus_de(page, qui):
    """les refus des VL saisis par « qui », jusqu'au bouton « Avant la mélangeuse » """
    page.select_option("#t-qui", qui)
    page.click(".t-barre [data-v=refus]")
    for k in ("entree", "fond"):
        page.click(f"[data-photo={k}] .t-demo-ph")
    page.click(".rf-h[data-min='120']")
    page.click("#rf-conf [data-conf=oui]")
    page.click("[data-bloc=q3] [data-v=oui]")
    page.click("[data-bloc=q3b] [data-v=non]")
    page.click("[data-bloc=q3c] [data-v=non]")
    page.click("#rf-voir")
    expect(page.locator("#rf-avant")).to_have_text("Avant la mélangeuse ›")
    page.click("#rf-avant")

def charger_tout(page):
    """mode chargement : chaque aliment (la photo suffit), mélange, distribution (part prépa gardée), fin"""
    n = page.locator(".mg-grille > div").count() // 4 - 1
    for i in range(n):
        page.click("[data-photo] .t-demo-ph")
        expect(page.locator(".mg-grille .mg-marque")).to_have_count(i + 1)   # v0.6.7 : le poids lu se garde tout seul (plus de « C'est bon »)
    expect(page.locator("#mg-melok")).to_have_text("Mélange fini", timeout=5000)
    page.click("#mg-melok")

with sync_playwright() as p:
    chrome = "/usr/bin/google-chrome"
    nav = p.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])

    print("· refus VL (Paul) → « Avant la mélangeuse » : tout déjà rempli")
    page = nouvelle_page(nav)
    refus_de(page, "Kevin|kevin")
    expect(page.locator("[data-page=avant] .mg-tete h2")).to_have_text("Avant la mélangeuse")
    verif(True, "Kevin : « Avant la mélangeuse » sur Refus ouvre la page")
    page.context.close()
    page = nouvelle_page(nav)
    refus_de(page, "Paul|salarie")
    expect(page.locator(".mg-b4").first).to_be_visible()
    verif(page.locator("#av-go, #mg-controle").count() == 0, "salarié : il arrive sur les boutons")
    page.select_option("#t-qui", "Kevin|kevin")
    mel.avant(page)
    expect(page.locator(".mg-tete h2")).to_have_text("Avant la mélangeuse")
    expect(page.locator(".mg-note.ok").first).to_contain_text("Refus notés par Paul")
    for sel, val in (("#av-vaches", "100"), ("#av-hD", "09:30"), ("#av-marge", "3"), ("#av-prepa", "8"), ("#av-fin", "09:30"), ("#av-heures", "24")):
        expect(page.locator(sel)).to_have_value(val)
    expect(page.locator("[data-nb='1']")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("[data-jour='1']")).to_have_attribute("aria-pressed", "true")   # demain
    for sel in ("#av-vaches", "#av-hD", "#av-heures", "#av-fin", "#av-marge", "#av-prepa"):
        mode = page.locator(sel).get_attribute("inputmode")
        verif(mode in ("numeric", "decimal"), "%s : pavé numérique (%s)" % (sel, mode))
        verif(page.locator(sel).bounding_box()["height"] >= 56, "%s : gros champ" % sel)
    verif(page.locator("[data-pas='vaches'][data-sens='1']").bounding_box()["height"] >= 56, "boutons − / + : gros")
    k0 = a_charger(page)
    verif(k0 and 5000 < k0 < 7000, "à charger (100 vaches, 24 h + prépa) : %s kg" % k0)
    expect(page.locator("#av-res")).to_contain_text("pour la prépa vêlage")
    expect(page.locator("#av-go")).to_contain_text("Préparer la mélangeuse")
    expect(page.locator("#av-10t")).to_have_text("Mélangeuse de 10 t")
    verif(page.evaluate("document.documentElement.scrollWidth") <= 390, "pas de défilement de côté sur le téléphone")
    page.screenshot(path=str(SORTIE / "01_avant_rempli.png"), full_page=True)

    print("· chaque changement recalcule tout de suite (rien n'est envoyé au serveur)")
    page.fill("#av-vaches", "200")
    k1 = a_charger(page)
    verif(k1 == 10000, "200 vaches, 1 mélangeuse : 10 000 kg au plus (%s)" % k1)
    expect(page.locator("#av-res")).to_contain_text("Trop pour 1 mélangeuse")
    expect(page.locator("#av-res")).to_contain_text("Il faut une 2e mélangeuse")
    expect(page.locator("#av-go")).to_have_text("Préparer la mélangeuse · 10 000 kg")
    expect(page.locator("#av-fin")).to_have_value("09:30")   # jusqu'à quand : gardé
    page.click("[data-pas='heures'][data-sens='1']")
    expect(page.locator("#av-heures")).to_have_value("25")
    expect(page.locator("#av-fin")).to_have_value("10:30")
    page.click("[data-jour='0']")   # aujourd'hui 10 h 30
    expect(page.locator("#av-heures")).to_have_value("1")
    page.click("[data-jour='1']")
    expect(page.locator("#av-heures")).to_have_value("25")
    page.fill("#av-fin", "0930")
    expect(page.locator("#av-heures")).to_have_value("24")
    vl_3 = nb(page.locator("#av-res .mg-mut").first.inner_text())
    page.fill("#av-marge", "5")
    vl_5 = nb(page.locator("#av-res .mg-mut").first.inner_text())
    verif(vl_5 > vl_3, "refus visés 5 %% : plus de kg pour les VL (%s → %s)" % (vl_3, vl_5))
    page.click("[data-pas='prepa'][data-sens='-1']")
    expect(page.locator("#av-prepa")).to_have_value("7")
    expect(page.locator("#av-ph")).to_contain_text("= 350 kg")
    page.fill("#av-hD", "0700")
    expect(page.locator("#av-res")).to_contain_text("Distribution avant 7 h 30")
    page.fill("#av-hD", "9:30")
    expect(page.locator("#av-res")).not_to_contain_text("Distribution avant")
    page.click("[data-nb='2']")
    expect(page.locator("#av-res")).to_contain_text("Mélangeuse 2")
    verif(nb(page.locator("#av-res .mg-kv b").nth(1).inner_text()) > 0, "2 mélangeuses : la 2e a des kg")
    verif("vaches" not in params(page) and "heures" not in params(page), "rien envoyé pendant les changements : %s" % params(page))
    page.screenshot(path=str(SORTIE / "02_avant_change.png"), full_page=True)

    print("· Kevin choisit « à l'heure que je choisis » (15 h 30) ; mélangeuse de 10 t")
    expect(page.locator("#av-res [data-q2]")).to_have_count(2)
    expect(page.locator("#av-vaches")).to_have_value("200")
    expect(page.locator("#av-marge")).to_have_value("5")
    # Kevin, 20/12 à 21 h : « à la suite » ou « à l'heure que je choisis » (plus de « ce soir 17 h »)
    expect(page.locator("#av-res [data-q2=matin]")).to_have_text("À la suite")
    expect(page.locator("#av-res [data-q2=soir]")).to_have_text("À l'heure que je choisis")
    verif("17 h" not in page.locator("#av-res .mg-d2").inner_text() and "soir" not in page.locator("#av-res .mg-d2").inner_text().lower(), "plus d'heure fixe le soir")
    page.click("#av-res [data-q2=soir]")
    expect(page.locator("#av-res [data-q2=soir]")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("#av-res [data-h2]")).to_be_visible()
    expect(page.locator("#av-res [data-h2]")).to_have_value("")
    expect(page.locator("#av-res")).to_contain_text("heure à choisir")
    page.fill("#av-res [data-h2]", "15:30")
    page.locator("#av-res [data-h2]").dispatch_event("change")
    expect(page.locator("#av-res")).to_contain_text("à 15 h 30")
    expect(page.locator("#av-res [data-h2]")).to_have_value("15:30")
    page.screenshot(path=str(SORTIE / "03_avant_kevin_soir.png"), full_page=True)
    page.click("#av-10t")
    expect(page.locator(".mg-mode")).to_be_visible()
    expect(page.locator(".mg-mode-plan summary")).to_contain_text("10 000 kg")
    expect(page.locator(".mg-mode .mg-d2")).to_contain_text("Il faut une 2e mélangeuse aujourd'hui")
    expect(page.locator(".mg-mode .mg-d2")).to_contain_text("à 15 h 30")
    page.wait_for_function("(ARVORIK.demoAlim.mel.vlParams || {}).dixT === 1")
    pr = params(page)
    verif(pr.get("vaches") == 200 and pr.get("margePct") == 5 and pr.get("prepaVaches") == 7 and pr.get("mel2Quand") == "soir" and pr.get("mel2Heure") == "15:30" and pr.get("nb") == 2, "la base garde la page et le choix : %s" % pr)
    kg2 = nb(page.locator(".mg-mode .mg-d2").inner_text().split("≈")[1])
    verif(kg2 and kg2 > 500, "2e mélangeuse : %s kg" % kg2)
    page.screenshot(path=str(SORTIE / "04_dix_tonnes_kevin.png"))
    page.click(".mg-mode [data-q2=matin]")
    expect(page.locator(".mg-mode [data-q2=matin]")).to_have_attribute("aria-pressed", "true")
    page.wait_for_function("(ARVORIK.demoAlim.mel.vlParams || {}).mel2Quand === 'matin'")
    charger_tout(page)
    expect(page.locator("#mg-autre")).to_have_value("350")   # part de la prépa gardée sur la 10 t
    page.click("[data-auge=vide]")   # v0.6.4 : l'état de l'auge = la distribution commence
    mel.guide(page); mel.terminer(page)
    expect(page.locator(".mg-note.ok").filter(has_text="Chargement enregistré")).to_be_visible()
    expect(page.locator("#mg-action .mg-d2")).to_contain_text(": à la suite")
    page.screenshot(path=str(SORTIE / "05_dix_tonnes_fini.png"), full_page=True)
    page.context.close()

    print("· chargement : « Avant la mélangeuse », « Préparer » (kg de la page), « Mélangeuse de 10 t » à côté")
    page = nouvelle_page(nav)
    page.select_option("#t-qui", "Léa|chauffeur")
    page.click(".t-barre [data-v=melangeuse]")
    expect(page.locator(".mg-b4").first).to_be_visible()
    verif(page.locator("#mg-10t, #mg-avant, #mg-controle").count() == 0, "chauffeur : ni « 10 t » ni « Avant », les boutons")
    page.select_option("#t-qui", "Kevin|kevin")
    mel.detail(page)
    expect(page.locator("#mg-go")).to_have_text("Préparer la mélangeuse")
    expect(page.locator("#mg-10t")).to_have_text("Mélangeuse de 10 t")
    expect(page.locator("#mg-avant")).to_be_visible()
    page.screenshot(path=str(SORTIE / "06_chargement_boutons.png"), full_page=True)
    page.click("#mg-avant")
    expect(page.locator(".mg-tete h2")).to_have_text("Avant la mélangeuse")
    page.fill("#av-heures", "20")
    total = nb(page.locator("#av-go").inner_text().split("·")[1])
    page.click("#av-go")
    expect(page.locator(".mg-mode")).to_be_visible()
    verif(abs(nb(page.locator(".mg-mode-plan summary").inner_text().split("·")[1]) - total) <= 1, "« Préparer » charge les kg de la page (%s kg)" % total)
    page.wait_for_function("(ARVORIK.demoAlim.mel.vlParams || {}).heures === 20")
    page.context.close()

    page = nouvelle_page(nav)
    page.select_option("#t-qui", "Kevin|kevin")
    page.click(".t-barre [data-v=melangeuse]")
    mel.detail(page)
    page.click("#mg-10t")
    expect(page.locator(".mg-mode-plan summary")).to_contain_text("10 000 kg")
    expect(page.locator(".mg-mode .mg-d2")).to_contain_text("Pas besoin d'une 2e mélangeuse")
    page.wait_for_function("(ARVORIK.demoAlim.mel.vlParams || {}).dixT === 1")
    page.screenshot(path=str(SORTIE / "07_dix_tonnes_100_vaches.png"))
    page.context.close()
    nav.close()

assert not erreurs, "erreurs console : %s" % erreurs
print("melangeuse_avant_playwright : %d vérifications OK · captures dans %s" % (ok[0], SORTIE))
