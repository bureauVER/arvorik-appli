"""Test navigateur du module santé en mode démo (Chrome sans écran).
   python3 tests/sante_playwright.py [dossier_captures]
   Parcours : mammite (galerie + Mastigram + choix validé véto), fièvre 41,2 °C (lecture du chiffre, urgence rouge,
   message à Kevin, ordre d'appel), bloc photo du module (sans ctx.photoEtape), écran Kevin. Échoue si erreur console."""
import base64, os, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
PAGE = (ICI / "sante.html").as_uri()
CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / "sante_captures"
CAPT.mkdir(parents=True, exist_ok=True)
JPEG = base64.b64decode("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=")
erreurs = []


def ouvrir(nav, suffixe):
    p = nav.new_page(viewport={"width": 390, "height": 900})
    p.on("console", lambda m: m.type == "error" and erreurs.append(f"{suffixe}: {m.text}"))
    p.on("pageerror", lambda e: erreurs.append(f"{suffixe}: {e}"))
    p.goto(PAGE + suffixe)
    p.wait_for_selector(".sante-signes")
    return p


def repondre(p, choix=None, nombres=None, galerie=None, photo_ok=True):
    """Répond à toutes les cartes visibles. choix : {clé: texte}, nombres : {clé: valeur}, galerie : {clé: catégorie}."""
    choix, nombres, galerie = choix or {}, nombres or {}, galerie or {}
    for carte in p.query_selector_all(".sante-q"):
        k = carte.get_attribute("data-q")
        if k in galerie:
            carte.query_selector(f'[data-c="{galerie[k]}"], [data-cat="{galerie[k]}"]').click()
        ph = carte.query_selector(".stub-photo")
        if ph:
            if photo_ok:
                ph.query_selector('[data-s="photo"]').click()
            else:
                ph.query_selector('[data-s="sans"]').click(); ph.query_selector("[data-r]").click()
            p.wait_for_timeout(80)
        loc = carte.query_selector('.sante-photo [data-l="sans"]')   # bloc photo du module : raison « sans photo »
        if loc and loc.is_visible() and not carte.query_selector('.sante-raison[aria-pressed="true"]') and not carte.query_selector(".sante-ph-img"):
            loc.click(); carte.query_selector(".sante-raison").click()
        conf = carte.query_selector('[data-act="confirmer"]')
        if conf:
            conf.click()
        opts = carte.query_selector_all(".sante-opt[data-j]")
        if opts and not carte.query_selector('.sante-opt[data-j][aria-pressed="true"]'):
            cible = choix.get(k)
            b = next((o for o in opts if cible and o.inner_text().strip() == cible), opts[-1] if k in ("SG08_GANGRENE", "SG08_DEJA", "SG08_PRUDENCE") else opts[0])
            b.click()
        inp = carte.query_selector("input[data-cle]")
        if inp and not inp.input_value():
            if k in nombres:
                inp.fill(str(nombres[k]))
            else:
                carte.query_selector('[data-act="pasmesure"]').click()


def journal(p):
    return p.evaluate("(window.SANTE_JOURNAL || []).map(x => x.t + ' ' + JSON.stringify(x.d || ''))")


with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])

    # 1. Mammite grade 1, test Mastigram+ positif, 38,7 °C : traitement TS01 étape 1 (produit de démo, choix validé véto)
    p = ouvrir(nav, "?role=salarie&chiffre=38,7")
    p.screenshot(path=str(CAPT / "1_signe.png"), full_page=True)
    p.fill("#sante-num", "3550"); p.wait_for_selector(".sante-ok")
    assert "NOISETTE" in p.inner_text("#sante-info")
    p.click('.sante-signe:has-text("Mammite")'); p.click('[data-act="continuer"]')
    p.wait_for_selector(".sante-q")
    p.click('[data-act="voir"]')
    assert p.query_selector(".sante-manque"), "les manques sont signalés"
    repondre(p, choix={"APPETIT": "normal"}, galerie={"SG08_GRADE": "lait_grumeaux"})   # v0.4 : pas de Mastigram+ (QK10)
    assert p.query_selector('[data-q="SG08_GRADE"] .sante-opt[aria-pressed="true"]').inner_text().startswith("lait modifié seulement"), "l'image remplit la réponse"
    p.screenshot(path=str(CAPT / "2_questions.png"), full_page=True)
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-faire")
    t = p.inner_text(".sante")
    p.screenshot(path=str(CAPT / "3_consigne_mammite.png"), full_page=True)
    assert "Produit C (démo)" in t and "Proposition 1" in t and "dose de démonstration" in t, t[:800]
    assert "Produit Z" not in t, "produit non validé jamais montré au salarié"
    p.wait_for_timeout(300)
    j = journal(p)
    assert any("sante.passage" in x for x in j) and any("sante.photo" in x for x in j), j
    p.click('[data-act="fait"]'); p.wait_for_timeout(150)
    assert any('"fait"' in x for x in journal(p))

    # 2. Température 41,2 °C lue sur la photo : urgence rouge, message à Kevin, ordre d'appel
    p = ouvrir(nav, "?role=salarie&chiffre=41,2&prenom=Elise")
    p.fill("#sante-num", "3096"); p.wait_for_selector(".sante-ok")
    p.click('.sante-signe:has-text("Température")'); p.click('[data-act="continuer"]'); p.wait_for_selector(".sante-q")
    p.query_selector('[data-q="TEMP"] [data-s="photo"]').click(); p.wait_for_selector('[data-q="TEMP"] [data-act="confirmer"]')
    assert p.input_value('[data-q="TEMP"] input') == "41,2", "chiffre lu sur la photo"
    p.click('[data-act="voir"]')
    assert "Confirme le chiffre" in p.inner_text("#sante-msg")
    repondre(p)
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-niv.rouge")
    p.screenshot(path=str(CAPT / "4_consigne_rouge.png"), full_page=True)
    j = journal(p)
    assert any("MESSAGE à kevin" in x and "URGENT" in x for x in j), j
    assert "Clinique vétérinaire de l'Arguenon" in p.inner_text(".sante-appel")
    p.click('.sante-appel [data-act="appel"][data-i="0"]')
    assert "pas encore réglé" in p.inner_text(".sante-appel"), "sans numéro réglé : message clair"

    # 3. Bloc photo du module (le socle n'a pas encore ctx.photoEtape) : vraie photo + chiffre lu + raison « sans photo »
    p = ouvrir(nav, "?local=1&chiffre=1,6")
    p.fill("#sante-num", "3550"); p.wait_for_selector(".sante-ok")
    p.click('[data-act="bouton"]:has-text("Autre")'); p.click('[data-act="continuer"]')
    p.wait_for_selector(".sante-liste, .sante-q")
    if p.query_selector(".sante-liste"):   # plusieurs signes derrière « Autre signe » (vraie base) ; la démo n'en a qu'un
        p.click('.sante-liste [data-id="SG15"]')
    p.wait_for_selector(".sante-q")
    assert "Fraîche vêlée" in p.inner_text(".sante-tete")
    p.click('[data-q="APPETIT"] .sante-opt:has-text("moins")')   # v0.4 : le BHB n'est demandé que si elle mange mal
    f = pathlib.Path(tempfile.gettempdir()) / "sante_test.jpg"; f.write_bytes(JPEG)
    p.set_input_files('[data-q="BHB"] input[type=file]', str(f))
    p.wait_for_selector('[data-q="BHB"] [data-act="confirmer"]'); p.click('[data-q="BHB"] [data-act="confirmer"]')
    for k in ("TEMP", "BOUSE", "DEBOUT"):
        c = p.query_selector(f'[data-q="{k}"]')
        if c and c.query_selector('[data-l="sans"]'):
            c.query_selector('[data-l="sans"]').click(); c.query_selector('[data-r="appareil en panne"]').click()
    if p.query_selector('[data-q="BOUSE"] [data-cat="bouses_normales"]'):
        p.click('[data-q="BOUSE"] [data-cat="bouses_normales"]')
    repondre(p, choix={"APPETIT": "moins", "DEBOUT": "debout, marche bien", "OREILLES": "non", "AVALE": "oui"}, nombres={"TEMP": "38,8"})
    p.screenshot(path=str(CAPT / "5_questions_bloc_module.png"), full_page=True)
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-faire")
    t = p.inner_text(".sante")
    p.screenshot(path=str(CAPT / "6_consigne_bhb.png"), full_page=True)
    assert "BHB 1,6" in t and "Conseil de Claude" in t, t[:600]
    p.wait_for_timeout(300)
    assert any("appareil en panne" in x for x in journal(p)), "raison « sans photo » enregistrée"

    # 4. Kevin : passages du jour
    p = ouvrir(nav, "?role=kevin")
    p.click('[data-act="kevin"]'); p.wait_for_selector(".sante-pass")
    p.screenshot(path=str(CAPT / "7_kevin.png"), full_page=True)
    assert "Sans photo" in p.inner_text(".sante")
    nav.close()

if erreurs:
    print("ERREURS CONSOLE :\n" + "\n".join(erreurs)); sys.exit(1)
print("OK : 4 parcours, aucune erreur console. Captures :", CAPT)
