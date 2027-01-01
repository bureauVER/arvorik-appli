"""Test navigateur du module Stocks en mode démo (Chromium sans écran).
Lancer : python3 tests/stocks_playwright.py [dossier_captures]
Vérifie : aucune erreur console, onglets, inventaire (recompte, sacs sans poids, photo), silo couloir, bon de livraison, réglages de Kevin."""
import pathlib, sys
from playwright.sync_api import sync_playwright

PAGE = (pathlib.Path(__file__).parent / "stocks.html").resolve().as_uri()
CAP = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
erreurs = []


def capture(p, nom):
    if CAP:
        CAP.mkdir(parents=True, exist_ok=True)
        p.screenshot(path=str(CAP / f"stocks_{nom}.png"), full_page=True)


def ouvrir(nav, role):
    p = nav.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    p.on("console", lambda m: m.type == "error" and erreurs.append(f"{role}: {m.text}"))
    p.on("pageerror", lambda e: erreurs.append(f"{role}: {e}"))
    p.goto(PAGE + "?role=" + role)
    p.wait_for_selector(".stk-inv, .stk-silo")
    return p


with sync_playwright() as pw:
    nav = pw.chromium.launch(channel="chrome") if not pw.chromium.executable_path or not pathlib.Path(pw.chromium.executable_path).exists() else pw.chromium.launch()
    # --- salarié : le mercredi, l'appli ouvre le relevé
    p = ouvrir(nav, "salarie")
    p.wait_for_selector(".tuile.a_faire", timeout=3000)  # tuile du mercredi « à faire »
    assert p.locator('.stk-onglets [data-o="inventaire"][aria-pressed="true"]').count() == 1
    assert p.locator('[data-o="reglages"]').count() == 0, "un salarié voit les réglages"
    capture(p, "1_inventaire_salarie")
    L = lambda i: p.locator(f'.stk-inv[data-id="{i}"]')
    # cas normal (mélangeuse du jour pas notée, comptage du matin) : aucune question
    assert p.locator(".stk-inv-jour").inner_text().strip() == "" and p.locator(".stk-inv-jour button").count() == 0, "question posée dans le cas normal"
    # gros écart : « Recompte » d'abord, rien n'est envoyé ; puis la correction passe (la démo attend environ 7 750 kg)
    L("silo8").locator('[data-f="v"]').fill("3000")
    L("silo8").locator(".stk-coche").click()
    assert "Recompte" in L("silo8").inner_text(), "gros écart pas signalé"
    assert L("silo8").get_attribute("data-etat") == "a_cocher"
    L("silo8").locator('[data-f="v"]').fill("7750")
    L("silo8").locator(".stk-coche").click()
    p.wait_for_selector('.stk-inv[data-id="silo8"][data-etat="parti"]')
    # sacs : poids inconnu, entamé
    L("silo9v2").locator('[data-f="v"]').fill("4")
    L("silo9v2").locator('[data-e="0.5"]').click()
    L("silo9v2").locator(".stk-inv-photo").click()
    p.wait_for_selector('.stk-inv[data-id="silo9v2"] .badge:has-text("Photo gardée")')
    L("silo9v2").locator(".stk-coche").click()
    p.wait_for_selector('.stk-inv[data-id="silo9v2"][data-etat="parti"]')
    assert "pas de kilos" in L("silo9v2").inner_text()
    # unité jamais choisie d'avance pour la paille broyée
    L("paille_broyee").locator('[data-f="v"]').fill("6")
    L("paille_broyee").locator(".stk-coche").click()
    assert "Choisis l'unité" in L("paille_broyee").inner_text()
    capture(p, "2_inventaire_en_cours")
    # stocks : un salarié ne voit pas « commander avant »
    p.click('[data-o="stocks"]')
    assert "4 sacs" in p.locator('.stk-silo:has-text("ZeoBooster")').inner_text()
    capture(p, "2b_stocks")
    assert p.locator(".stk-cmd").count() == 0
    # silos couloirs
    p.click('[data-o="couloirs"]')
    assert p.locator('.stk-couloir.a_faire[data-id="silo4"]').count() == 1, "alerte d'écart du silo n°4 absente"
    assert p.locator('.stk-couloir[data-id="silo2"] .alert.i').count() == 1, "silo 2 : « à saisir par Kevin » absent"
    rep = p.locator(".stk-report").first.inner_text()
    assert "récolte" in rep and "mois" not in rep, "S4 : stock de report à la récolte : " + rep
    carte = p.locator('.stk-couloir[data-id="silo4"]')
    carte.locator(".stk-go").click()
    carte.locator(".pe-photo").click()
    carte.locator(".stk-l").fill("34")
    carte.locator(".stk-h").fill("3,2")
    carte.locator(".stk-ok").click()
    p.wait_for_selector(".stk-msg .alert")
    capture(p, "3_couloirs")
    # bon de livraison
    p.click('[data-o="bons"]')
    p.click(".stk-nouveau")
    p.click(".pe-photo")
    p.select_option(".stk-prod", "silo8")
    p.fill(".stk-date", "2026-12-07")
    p.click(".stk-saisie .stk-ok")
    p.wait_for_selector(".stk-msg .alert.o")
    assert "conforme" in p.locator(".stk-msg").inner_text()
    capture(p, "4_bon")
    p.close()
    # --- Kevin : alertes de commande et réglages
    p = ouvrir(nav, "kevin")
    p.click('[data-o="stocks"]')
    assert p.locator(".stk-cmd.b").count() + p.locator(".stk-cmd.w").count() >= 1, "alertes de commande"
    assert "Délai de livraison : 2 j (Le Gouessant)" in p.locator(".stk-silo").all_inner_texts().__str__(), "S2 : délai du fournisseur affiché"
    assert "→ kevin" in p.locator("#journal").inner_text(), "pas de message à Kevin"
    capture(p, "5_stocks_kevin")
    p.click('[data-o="reglages"]')
    assert p.locator('.card.stk-a-saisir [data-c]').count() == 2, "S3 : silos n°2 et n°3 à saisir"
    assert p.locator('.card.stk-a-saisir [data-f="longueur_m"]').first.input_value() == "", "S3 : champs vides"
    assert p.locator('[data-delai="Vitalac"]').input_value() == "4" and p.locator('[data-delai="Le Gouessant"]').input_value() == "2"
    capture(p, "6_reglages_a_saisir")
    s2 = p.locator('.card.stk-a-saisir [data-c]').first
    s2.locator('[data-f="ouverture"]').fill("2026-10-10")
    for f, v in (("longueur_m", "40"), ("largeur_m", "10"), ("hauteur_m", "3"), ("densite_kg_ms_m3", "200")):
        s2.locator(f'[data-f="{f}"]').fill(v)
    p.fill('[data-k="marge_jours"]', "4")
    p.click(".stk-sauver")
    p.wait_for_selector(".stk-msg .alert.o")
    p.click('[data-o="couloirs"]')
    assert p.locator('.stk-couloir[data-id="silo2"] .alert.i').count() == 0, "silo 2 toujours « à saisir » après la saisie"
    capture(p, "7_report_apres_saisie")
    p.close()
    nav.close()

if erreurs:
    print("ERREURS CONSOLE :\n" + "\n".join(erreurs))
    sys.exit(1)
print("ok - test navigateur du module Stocks (salarié + Kevin), aucune erreur console")
