"""Test de la page démo tests/alim.html dans Chrome sans écran (Playwright), écran de téléphone 390 × 844.
Usage : python3 tests/alim_demo.py [dossier des captures]   (défaut : /tmp/alim_v04)
v0.5 : horloge fixée au mardi 08/12/2026 matin (heure de Paris) : le test ne dépend plus de l'heure où on le lance
(le soir, la fin des refus tombait après minuit et la ration n'était plus « ajustée aux refus »).
Deuxième parcours « mardi 08/12 » : Kevin fait les refus ET la mélangeuse (rôles du planning).
Parcours (valeurs fictives) : refus VL (Paul, 750 kg → 3 h de ration) → refus prépa (moins de 1 h) → grattage →
règles (Kevin) → mélangeuse VL (Léa, chauffeur du planning, ration ajustée aux refus, pesées en NET, mélange) →
bouses → MS → validation (Kevin). Échoue s'il y a une erreur dans la console."""
import os, sys, pathlib, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

PARIS = ZoneInfo("Europe/Paris")
MARDI_0640 = datetime.datetime(2026, 12, 8, 6, 40, tzinfo=PARIS)

PAGE = pathlib.Path(__file__).resolve().parent / "alim.html"
URL = PAGE.as_uri() + "?melangeuse.temps_melange_min=0"
SORTIE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/alim_v04")
SORTIE.mkdir(parents=True, exist_ok=True)
erreurs = []

def etape(t):
    print("·", t)

def capture(page, nom, el=None):
    if el:
        page.locator(el).first.scroll_into_view_if_needed()
    page.screenshot(path=str(SORTIE / f"alim_{nom}.png"))

with sync_playwright() as p:
    chrome = "/usr/bin/google-chrome"
    nav = p.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])
    contexte = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR")
    page = contexte.new_page()
    page.clock.install(time=MARDI_0640)
    page.on("console", lambda m: erreurs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: erreurs.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)

    etape("accueil (Paul) : tuiles")
    expect(page.locator(".t-tuile").first).to_be_visible()
    capture(page, "01_accueil")

    etape("refus VL : 2 photos, 750 kg (3 h de ration), ne chauffe pas, pas gratté")
    page.click(".t-barre [data-v=refus]")
    expect(page.locator(".rf-tete h2")).to_have_text("Vaches laitières")
    expect(page.locator(".rf-tete .rf-mut")).to_contain_text("planning : Paul")
    for k in ("entree", "fond"):
        page.click(f"[data-photo={k}] .t-demo-ph")
    # v0.5.3 : le salarié donne les HEURES ; l'appli donne les kg brut à confirmer
    page.click(".rf-h[data-min='180']")
    expect(page.locator("#rf-conf .rf-reste")).to_have_text("OK, il reste 3 h de ration : ça fait ≈ 750 kg brut.")
    expect(page.locator("#rf-voir")).to_be_disabled()
    page.click("#rf-conf [data-conf=oui]")
    page.click("[data-bloc=q3] [data-v=oui]")    # encore mangeables
    page.click("[data-bloc=q3b] [data-v=non]")   # ne chauffe pas
    page.click("[data-bloc=q3c] [data-v=non]")   # v0.5.9 : « surtout de la paille ? »
    expect(page.locator("#rf-voir")).to_be_enabled()
    capture(page, "02_refus_questions", "#rf-conf")
    page.click("#rf-voir")
    expect(page.locator(".rf-tete h2")).to_have_text("Il reste 3 h de ration (≈ 750 kg brut)")
    expect(page.locator(".rf-cd")).to_contain_text("Laisse les refus. Repousse pour que les vaches continuent à manger.")
    expect(page.locator(".rf-kv")).to_contain_text("enregistré")
    expect(page.locator("#t-msgs")).to_contain_text("il reste de la ration jusqu'à")   # v0.5.9
    expect(page.locator(".rf-alerte")).to_contain_text("à gratter demain au plus tard")   # démo : dernier grattage il y a 3 jours
    expect(page.locator(".rf-note.ok")).to_contain_text("se recalcule tout seul")   # v0.5.9
    capture(page, "03_refus_consigne_3h", ".rf-tete")
    page.click("#rf-fait")
    expect(page.locator("#rf-fait")).to_have_text("C'est noté ✓")

    etape("refus prépa : 15 kg → moins de 1 h, consigne « nettoie toute l'auge » ; galerie « qui chauffent »")
    page.click("#rf-suivant")
    expect(page.locator(".rf-tete h2")).to_have_text("Prépa vêlage")
    page.click("[data-photo=entree] [data-g=refus_chauffent]")
    page.click("[data-photo=entree] .t-demo-ph")
    page.select_option("[data-photo=fond] select", "Urgence")
    expect(page.locator("[data-bloc=q3b] [data-v=oui]")).to_have_attribute("aria-pressed", "true")   # l'image « qui chauffent » répond
    page.click(".rf-h[data-min='30']")
    expect(page.locator("#rf-conf .rf-reste")).to_contain_text("il reste 0 h 30 de ration")
    page.click("#rf-conf [data-conf=modifier]")
    page.fill("#rf-conf #rf-kg", "15")
    page.click("#rf-conf [data-conf=bon]")
    expect(page.locator("#rf-conf")).to_contain_text("Confirmé : 15 kg brut")
    page.click("[data-bloc=q3] [data-v=oui]")
    page.click("[data-bloc=q3c] [data-v=non]")   # v0.5.9 : « surtout de la paille ? »
    page.click("#rf-voir")
    # v0.5.3 : ça chauffe → tout jeter (Bréhand : fumière de la métha, 01/01/2027)
    expect(page.locator(".rf-ct")).to_have_text("Jette tout + lame orange")
    expect(page.locator(".rf-cd")).to_contain_text("fumière de la métha")
    expect(page.locator(".rf-cd")).to_contain_text("gratte l'auge à la lame orange")   # v0.5.6b : prépa, ça chauffe
    expect(page.locator(".rf-kv")).to_contain_text("sans photo : Urgence")
    capture(page, "04_refus_consigne_moins_1h", ".rf-tete")

    etape("onglets Grattage et Règles (Kevin)")
    page.click(".rf-onglets [data-o=grattage]")
    expect(page.locator(".rf-ligne").first).to_contain_text("sur 2 ces 7 derniers jours")
    capture(page, "05_grattage")
    page.select_option("#t-qui", "Kevin|kevin")
    page.click(".rf-onglets [data-o=regles]")
    expect(page.locator(".rf-tab tbody tr")).to_have_count(3)
    capture(page, "06_refus_regles")

    etape("mélangeuse VL (Léa) : chauffeur du planning, ration ajustée aux refus, pesées NET, mélange, distribution")
    page.select_option("#t-qui", "Léa|chauffeur")
    page.click(".t-barre [data-v=melangeuse]")
    expect(page.locator(".mg-chauffeur")).to_contain_text("Léa")
    expect(page.locator(".mg-chauffeur")).to_contain_text("planning")
    expect(page.locator(".mg-rt")).to_contain_text("Il reste de la ration jusqu'à")   # v0.5.9
    expect(page.locator(".mg-note.i").first).to_contain_text("ajustée toute seule aux refus")
    expect(page.locator(".mg-note.w").filter(has_text="Bouses")).to_contain_text("pas encore notées par Paul")
    capture(page, "07_melangeuse_debut")
    page.click("#mg-go")
    n = page.locator(".mg-grille > div").count() // 4 - 1
    for i in range(n):
        expect(page.locator(".mg-ct")).to_contain_text("Fais la tare")
        if i == n - 1:
            expect(page.locator(".mg-gros .mg-ct")).to_contain_text("± 5 %")   # minéral : petit ingrédient
            expect(page.locator(".mg-gros .mg-etape")).to_contain_text("petit ingrédient")
            capture(page, "08_melangeuse_pesee_net", ".mg-cours")
        page.click("[data-photo] .t-demo-ph")
        expect(page.locator(".mg-grille .mg-marque")).to_have_count(i + 1)   # v0.6.7 : le poids lu se garde tout seul (plus de « C'est bon »)
    expect(page.locator("#mg-melok")).to_have_text("Mélange fini", timeout=5000)
    page.click("#mg-melok")
    page.click("[data-auge=vide]")   # v0.6.4 : l'état de l'auge = la distribution commence
    page.click("#mg-fin")
    expect(page.locator(".mg-note.ok").last).to_contain_text("Chargement enregistré")
    capture(page, "09_melangeuse_fin")

    etape("bouses (salarié des vaches, à défaut le chauffeur) et MS")
    page.click(".mg-onglets [data-o=bouses]")
    expect(page.locator(".mg-note.i").first).to_contain_text("Paul")
    page.click("[data-photo] .t-demo-ph")
    page.click("[data-photo] [data-g=bouses_normales]")
    page.click(".mg-choix[data-v=normales]")
    capture(page, "10_bouses")
    page.click("#mg-bok")
    expect(page.locator("#mg-msg")).to_contain_text("Bouses enregistrées")
    page.click(".mg-onglets [data-o=ms]")
    page.click("[data-ms='0']")
    page.fill("[data-g=frais]", "100")
    page.click("#mg-msform .t-demo-ph")
    page.fill("[data-g=sec]", "36")
    expect(page.locator("#mg-msres")).to_contain_text("MS 36 %")
    page.click("#mg-msok")
    expect(page.locator("#mg-msg")).to_contain_text("enregistrée")

    etape("validation de la ration (Kevin, au plus tard 8 h 30)")
    page.select_option("#t-qui", "Kevin|kevin")
    page.click(".mg-onglets [data-o=valider]")
    expect(page.locator(".mg-tete .mg-mut")).to_contain_text("au plus tard 8 h 30")
    page.click("[data-d='Validée']")
    expect(page.locator(".mg-note.ok").first).to_contain_text("Ration validée par Kevin")
    capture(page, "11_valider")

    etape("accueil Kevin : tuiles à jour")
    page.click(".t-barre [data-v=accueil]")
    page.wait_for_timeout(600)
    print("  tuiles :", " | ".join(page.locator(".t-tuile").all_inner_texts()).replace("\n", " "))
    capture(page, "12_accueil_kevin")

    etape("MARDI 08/12 : Kevin fait les refus ET la mélangeuse (planning)")
    ctx2 = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR")
    k = ctx2.new_page()
    k.clock.install(time=MARDI_0640)
    k.on("console", lambda m: erreurs.append("[mardi] " + m.text) if m.type == "error" else None)
    k.on("pageerror", lambda e: erreurs.append("[mardi] " + str(e)))
    k.on("dialog", lambda d: d.accept())
    k.add_init_script("window.ARVORIK = window.ARVORIK || {modules: {}}; window.ARVORIK.demoAlim = {planning: {melangeuse: ['Kevin'], refus: ['Kevin'], vaches: ['Paul']}};")
    k.goto(URL + "&qui=Kevin")
    expect(k.locator(".t-tuile").first).to_be_visible()
    expect(k.locator(".t-tuile", has_text="Valider la ration")).to_be_visible()
    k.click(".t-barre [data-v=refus]")
    expect(k.locator(".rf-tete .rf-mut")).to_contain_text("planning : Kevin")
    for c in ("entree", "fond"):
        k.click(f"[data-photo={c}] .t-demo-ph")
    k.click(".rf-h[data-min='180']")
    k.click("#rf-conf [data-conf=oui]")
    k.click("[data-bloc=q3] [data-v=oui]")
    k.click("[data-bloc=q3b] [data-v=non]")
    k.click("[data-bloc=q3c] [data-v=non]")   # v0.5.9 : « surtout de la paille ? »
    k.click("#rf-voir")
    expect(k.locator(".rf-cd")).to_contain_text("Laisse les refus.")
    expect(k.locator(".rf-msg")).to_contain_text("c'est toi qui charges la mélangeuse")
    expect(k.locator(".rf-msg")).to_contain_text("il reste de la ration jusqu'à")   # v0.5.9
    expect(k.locator("#t-msgs")).not_to_contain_text("il reste de la ration")   # pas de message à soi-même
    capture(k, "13_mardi_refus_kevin", ".rf-tete")
    k.click("#rf-fait")
    k.click(".t-barre [data-v=melangeuse]")
    expect(k.locator(".mg-chauffeur")).to_contain_text("Kevin")
    expect(k.locator(".mg-note.w").first).to_contain_text("Tu n'as pas encore validé la ration")
    k.click("#mg-vers-valider")
    k.click("[data-d='Validée']")
    expect(k.locator(".mg-note.ok").first).to_contain_text("Ration validée par Kevin")
    k.click(".mg-onglets [data-o=chargement]")
    expect(k.locator(".mg-note.ok").first).to_contain_text("Ration validée par Kevin")
    expect(k.locator(".mg-rt")).to_contain_text("Il reste de la ration jusqu'à 9 h")   # v0.5.9
    expect(k.locator(".mg-note.i").first).to_contain_text("ajustée toute seule aux refus")
    capture(k, "14_mardi_melangeuse_kevin")
    k.click("#mg-go")
    n = k.locator(".mg-grille > div").count() // 4 - 1
    for i in range(n):
        k.click("[data-photo] .t-demo-ph")
        expect(k.locator(".mg-grille .mg-marque")).to_have_count(i + 1)   # v0.6.7 : le poids lu se garde tout seul (plus de « C'est bon »)
    expect(k.locator("#mg-melok")).to_have_text("Mélange fini", timeout=5000)
    k.click("#mg-melok")
    k.click("[data-auge=vide]")   # v0.6.4 : l'état de l'auge = la distribution commence
    k.click("#mg-fin")
    expect(k.locator(".mg-note.ok").last).to_contain_text("Chargement enregistré")
    capture(k, "15_mardi_chargement_fini")
    ctx2.close()

    etape("RATION (ordinateur 1280 × 800) : nouvelle MS → recalcul ; Vitalac propose (sans prix) ; seul Kevin accepte")
    ctx3 = nav.new_context(viewport={"width": 1280, "height": 800}, timezone_id="Europe/Paris", locale="fr-FR")
    r = ctx3.new_page()
    r.clock.install(time=MARDI_0640)
    r.on("console", lambda m: erreurs.append("[ration] " + m.text) if m.type == "error" else None)
    r.on("pageerror", lambda e: erreurs.append("[ration] " + str(e)))
    r.goto(URL + "&qui=Kevin")
    r.click(".t-barre [data-v=ration]")
    expect(r.locator(".mg-tete h2")).to_have_text("Ration du jour")
    expect(r.locator(".ra-bord.bleu").first).to_contain_text("Horizon")
    r.fill("[data-msi='0']", "32")
    r.click("[data-msok='0']")
    expect(r.locator("#ra-msg")).to_contain_text("Fais une 2e analyse")   # v0.5.6c : plus de 2 points d'écart avec l'analyse
    r.fill("[data-msi2='0']", "32")
    r.click("[data-msok='0']")
    expect(r.locator("#ra-msg")).to_contain_text("Ration recalculée")
    expect(r.locator(".ra-bord.bleu", has_text="MS 32")).to_be_visible()
    capture(r, "16_ration_du_jour_pc")
    r.select_option("#t-qui", "Vitalac|nutritionniste")
    expect(r.locator(".mg-onglets [data-o=jour]")).to_have_count(0)   # le nutritionniste ne voit pas la ration du jour de Kevin
    expect(r.locator(".mg-tete h2")).to_have_text("Propositions de ration")
    r.click(".mg-onglets [data-o=nouvelle]")
    expect(r.locator(".mg-tete h2")).to_have_text("Proposer une ration")
    r.fill("[data-pi='1']", "13")
    r.fill("#ra-com", "un peu plus de maïs, prix à voir")
    r.click("#ra-envoi")
    expect(r.locator("#ra-msg")).to_contain_text("Pas de prix")
    r.fill("#ra-com", "un peu plus de maïs")
    r.click("#ra-envoi")
    expect(r.locator("#ra-msg")).to_contain_text("Proposition envoyée")
    expect(r.locator(".ra-badge").first).to_have_text("À étudier")
    expect(r.locator("[data-dec]")).to_have_count(0)   # seul Kevin décide
    assert "€" not in r.inner_text(".ra-corps") and "MCA" not in r.inner_text(".ra-corps")
    r.select_option("#t-qui", "Kevin|kevin")
    expect(r.locator(".mg-tete h2")).to_have_text("Propositions de ration")
    expect(r.locator(".ra-tab .ra-change").first).to_contain_text("Ensilage de maïs")
    r.click("[data-dec='acceptée']")
    expect(r.locator(".ra-badge").first).to_have_text("Acceptée")
    capture(r, "17_ration_propositions_pc")
    ctx3.close()
    nav.close()

if erreurs:
    print("ERREURS console :", *erreurs, sep="\n  ")
    sys.exit(1)
print(f"OK : parcours démo complet, aucune erreur console. Captures 390 × 844 : {SORTIE}")
