"""Test navigateur v0.4 (santé + lait des veaux), téléphone 390 × 844, mode démo (Chrome sans écran).
   python3 tests/sante_v04_playwright.py [dossier_captures]
   Vérifie les réponses de Kevin du 06/12/2026 lues dans la base (bloc « reglages ») :
   SA1 message automatique seulement pour le rouge ; SA3 Alexis sans santé ; SA4 photo de la vache entière ;
   QK02 drench réservé (liste vide puis prénom ajouté par Kevin) ; QK05 BHB seulement si elle mange mal ;
   QK08 ordre d'appel ; QK10 pas de question Mastigram+ ; variante « en attente validation véto » vue par Kevin seulement ;
   I1 images du « Bovin malade » montrées seulement avec images.bovin_malade_autorise = oui ; L1 carte « Lait des veaux ».
   Échoue s'il y a une erreur console."""
import json, os, pathlib, sys, tempfile, urllib.parse
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
SANTE = (ICI / "sante.html").as_uri()
VEAUX = (ICI / "repro.html").as_uri()
CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / "v04_captures"
CAPT.mkdir(parents=True, exist_ok=True)
TEL = {"width": 390, "height": 844}
erreurs, num = [], [0]


def cap(p, nom):
    num[0] += 1
    p.screenshot(path=str(CAPT / f"sante_{num[0]:02d}_{nom}.png"), full_page=True)


def ouvrir(nav, params, page=SANTE, attendre=".sante-signes"):
    p = nav.new_page(viewport=TEL, device_scale_factor=2)
    p.on("console", lambda m: m.type == "error" and erreurs.append(f"{params}: {m.text}"))
    p.on("pageerror", lambda e: erreurs.append(f"{params}: {e}"))
    p.goto(page + params)
    if attendre:
        p.wait_for_selector(attendre)
    return p


def reg(d):
    return "&reg=" + urllib.parse.quote(json.dumps(d))


def journal(p):
    return p.evaluate("(window.SANTE_JOURNAL || []).map(x => x.t + ' ' + JSON.stringify(x.d || ''))")


def signe(p, numero, bouton):
    # v0.5 : le premier écran liste les problèmes par gravité (boutons .sante-pb)
    p.fill("#sante-num", numero); p.wait_for_selector(".sante-ok")
    p.click(f'.sante-pb:has-text("{bouton}")'); p.click('[data-act="continuer"]')
    p.wait_for_selector(".sante-liste, .sante-q")
    if p.query_selector(".sante-liste"):
        p.click(".sante-liste .sante-signe")
    p.wait_for_selector(".sante-q")


def photos_sans(p):
    """Pour chaque bloc photo visible : « Pas de photo » + 1re raison."""
    for c in p.query_selector_all(".sante-q:not([hidden])"):
        ph = c.query_selector(".stub-photo")
        if ph and "Sans photo" not in (c.query_selector('[data-s="res"]').inner_text() if c.query_selector('[data-s="res"]') else ""):
            ph.query_selector('[data-s="sans"]').click(); ph.query_selector("[data-r]").click()


def choisir(p, cle, texte):
    p.click(f'[data-q="{cle}"] .sante-opt:text-is("{texte}")')


with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])

    # 1. QK05 : BHB caché tant que la vache mange normalement, puis demandé si elle mange moins
    p = ouvrir(nav, "?role=salarie&prenom=Matteo&chiffre=2,4")
    p.fill("#sante-num", "3550"); p.wait_for_selector(".sante-ok")
    p.click('[data-act="pb"][data-id="SG15"]'); p.click('[data-act="continuer"]'); p.wait_for_selector(".sante-q")
    choisir(p, "APPETIT", "normal")
    assert p.is_hidden('[data-q="BHB"]'), "BHB caché si elle mange normalement"
    cap(p, "bhb_cache_mange_normal")
    choisir(p, "APPETIT", "moins")
    assert p.is_visible('[data-q="BHB"]'), "BHB demandé si elle mange moins"
    p.query_selector('[data-q="BHB"] [data-s="photo"]').click(); p.wait_for_selector('[data-q="BHB"] [data-act="confirmer"]')
    p.click('[data-q="BHB"] [data-act="confirmer"]')
    assert "vache entière" in p.inner_text('[data-q="DEBOUT"]'), "SA4 : photo de la vache entière"
    cap(p, "bhb_demande_mange_moins")
    for k, v in {"DEBOUT": "debout, marche bien", "OREILLES": "non", "AVALE": "oui", "BOUSE": "normales", "MAMELLE": "non"}.items():
        choisir(p, k, v)
    p.fill('[data-q="TEMP"] input', "38,8")
    photos_sans(p)
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-faire")
    t = p.inner_text(".sante")
    assert "BHB 2,4" in t and "DANS L'HEURE" in t, t[:400]
    assert "Pas toi" in t and "Personne n'est encore dans la liste" in t, "QK02 : drench réservé, liste vide"
    p.wait_for_timeout(300)
    assert not any("MESSAGE" in x for x in journal(p)), "SA1 : pas de message automatique pour l'orange"
    cap(p, "consigne_orange_drench_reserve_sans_message")

    # 2. QK02 : Kevin a mis Matteo dans la liste des salariés formés au drench
    p = ouvrir(nav, "?role=salarie&prenom=Matteo&chiffre=2,4" + reg({"sante.drench.autorises": ["Matteo"]}))
    p.fill("#sante-num", "3550"); p.wait_for_selector(".sante-ok")
    p.click('[data-act="pb"][data-id="SG15"]'); p.click('[data-act="continuer"]'); p.wait_for_selector(".sante-q")
    choisir(p, "APPETIT", "rien")
    p.query_selector('[data-q="BHB"] [data-s="photo"]').click(); p.wait_for_selector('[data-q="BHB"] [data-act="confirmer"]'); p.click('[data-q="BHB"] [data-act="confirmer"]')
    for k, v in {"DEBOUT": "debout, marche bien", "OREILLES": "non", "AVALE": "oui", "BOUSE": "normales", "MAMELLE": "non"}.items():
        choisir(p, k, v)
    p.fill('[data-q="TEMP"] input', "38,8"); photos_sans(p)
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-faire")
    assert "Tu es dans la liste" in p.inner_text(".sante"), "drench autorisé pour Matteo"
    cap(p, "drench_autorise_matteo")

    # 3. QK10 : mammite sans question Mastigram+ → conduite sans test
    p = ouvrir(nav, "?role=salarie&prenom=Matteo&chiffre=38,7")
    signe(p, "3375", "Mammite")
    assert not p.query_selector('[data-q="SG08_MASTI"]'), "pas de question Mastigram+"
    choisir(p, "SG08_GRADE", "lait modifié seulement (grumeaux, aqueux)"); choisir(p, "SG08_GANGRENE", "non")
    choisir(p, "APPETIT", "normal"); choisir(p, "SG08_DEJA", "non"); choisir(p, "SG08_PRUDENCE", "non"); choisir(p, "CMT", "+")
    p.click('[data-q="QUARTIER"] .sante-opt:text-is("avant gauche")')
    for c in p.query_selector_all('.sante-q [data-s="photo"]'):
        c.click(); p.wait_for_timeout(60)
    for c in p.query_selector_all('[data-act="confirmer"]'):
        c.click()
    cap(p, "mammite_sans_mastigram")
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-faire")
    t = p.inner_text(".sante")
    assert "Pas de test, vache sans facteur de prudence" in t, t[:500]
    cap(p, "mammite_consigne_sans_test")

    # 4. Rouge (41,2 °C) : message automatique (SA1), ordre d'appel Kevin → Xavier → clinique après 10 min (QK08)
    p = ouvrir(nav, "?role=salarie&prenom=Elise&chiffre=41,2")
    signe(p, "3096", "Température")
    p.query_selector('[data-q="TEMP"] [data-s="photo"]').click(); p.wait_for_selector('[data-q="TEMP"] [data-act="confirmer"]'); p.click('[data-q="TEMP"] [data-act="confirmer"]')
    for k, v in {"DEBOUT": "debout, marche bien", "APPETIT": "moins", "CHALEUR": "non", "GESTANTE": "oui", "SG04_AUTRE": "rien d'autre"}.items():
        choisir(p, k, v)
    p.fill('[data-q="JV"] input', "142") if p.query_selector('[data-q="JV"] input') and not p.input_value('[data-q="JV"] input') else None
    photos_sans(p)
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-niv.rouge")
    p.wait_for_timeout(300)
    assert any("MESSAGE à kevin" in x and "URGENT" in x for x in journal(p)), "message automatique pour le rouge"
    a = p.inner_text(".sante-appel")
    assert a.index("Kevin") < a.index("Xavier") < a.index("Arguenon") and "10 min" in a, a
    assert "pas en service" not in p.inner_text(".sante"), "variante en attente jamais montrée au salarié"
    cap(p, "rouge_ordre_appel")

    # 5. Kevin : même cas, la variante « en attente validation véto » est visible pour lui seul
    p = ouvrir(nav, "?role=kevin&chiffre=41,2")
    signe(p, "3096", "Température")
    p.query_selector('[data-q="TEMP"] [data-s="photo"]').click(); p.wait_for_selector('[data-q="TEMP"] [data-act="confirmer"]'); p.click('[data-q="TEMP"] [data-act="confirmer"]')
    for k, v in {"DEBOUT": "debout, marche bien", "APPETIT": "moins", "CHALEUR": "non", "GESTANTE": "oui", "SG04_AUTRE": "rien d'autre"}.items():
        choisir(p, k, v)
    photos_sans(p)
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-niv.rouge")
    assert "en attente validation véto" in p.inner_text(".sante-kevin")
    cap(p, "kevin_variante_en_attente")
    p.click('[data-act="accueil"]')
    p = ouvrir(nav, "?role=kevin")
    p.click('[data-act="kevin"]'); p.wait_for_selector(".sante-pass")
    assert "pas montrées" in p.inner_text(".sante-info")
    cap(p, "kevin_passages_images_bloquees")
    p = ouvrir(nav, "?role=kevin" + reg({"images.bovin_malade_autorise": "oui"}))
    p.click('[data-act="kevin"]'); p.wait_for_selector(".sante-pass")
    assert "accord écrit" in p.inner_text(".sante-info")

    # 6. SA3 : Alexis n'a pas accès à la santé
    p = ouvrir(nav, "?role=salarie&prenom=Alexis", attendre=".sante")
    p.wait_for_timeout(300)
    assert "pas ouvert pour toi" in p.inner_text(".sante")
    assert "aucune" in p.inner_text("#tuile"), "pas de tuile pour Alexis"
    cap(p, "alexis_sans_acces")

    # 7. I1 : galerie du bloc photo du module, image du « Bovin malade » filtrée selon le réglage
    def galerie(params):
        q = ouvrir(nav, "?local=1&bm=1&prenom=Matteo" + params)
        signe(q, "3375", "Mammite")
        q.wait_for_timeout(400)
        return q, q.eval_on_selector_all('[data-q="SG08_GRADE"] .sante-ex img', "l => l.map(i => decodeURIComponent(i.src))")
    p, src = galerie("")
    assert src and not any("BM " in s for s in src), "Bovin malade bloqué sans le réglage"
    cap(p, "galerie_bovin_malade_bloque")
    p, src = galerie(reg({"images.bovin_malade_autorise": "oui"}))
    assert src and all("BM " in s for s in src), "Bovin malade servi avec le réglage à oui"
    cap(p, "galerie_bovin_malade_autorise")

    # 8. L1 : Veaux, carte « Lait des veaux »
    p = ouvrir(nav, "?module=veaux&role=kevin", page=VEAUX, attendre=".vx-onglets")
    p.click("[data-onglet=lait]"); p.wait_for_selector(".veaux-lait")   # v0.5 : onglet « Lait tank 2 »
    t = p.inner_text(".veaux-lait")
    assert "Veaux = tank 2 + M4Use" in t and "58" in t and "*" in t, t
    assert "Seau veau" in t, "destination inconnue signalée à Kevin"
    p.query_selector(".veaux-lait").scroll_into_view_if_needed()
    num[0] += 1; p.screenshot(path=str(CAPT / f"veaux_{num[0]:02d}_lait_des_veaux_kevin.png"), full_page=True)
    p = ouvrir(nav, "?module=veaux&role=salarie", page=VEAUX, attendre=".vx-onglets")
    p.click("[data-onglet=lait]"); p.wait_for_selector(".veaux-lait")
    assert "Seau veau" not in p.inner_text(".veaux-lait")
    num[0] += 1; p.screenshot(path=str(CAPT / f"veaux_{num[0]:02d}_lait_des_veaux_salarie.png"), full_page=True)
    nav.close()

if erreurs:
    print("ERREURS CONSOLE :\n" + "\n".join(erreurs)); sys.exit(1)
print("OK : 8 parcours v0.4 (390 × 844), aucune erreur console. Captures :", CAPT)
