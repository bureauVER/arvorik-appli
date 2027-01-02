"""0.7.3 – le chauffeur guidé (box 2 et 3), la liste du jour, la ration à jour. Démo tests/alim.html (chiffres INVENTÉS), 390 × 844.
Usage : flock /tmp/nav.lock python3 tests/chauffeur_guide_playwright.py [dossier des captures]
0.7.4 : la liste du jour du chauffeur, ce sont les gros boutons. « Voir VL 2 avant VL 1 » : le chauffeur l'ouvre d'un toucher et revient par « ‹ Retour » (le titre
« 2 sur 2 » se lit chez Kevin). La partie E (la ration change) est jouée avec Kevin : lui seul a deux pages entre lesquelles revenir sans relire le plan."""
import os, re, sys, pathlib, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mel_ecrans as mel

PAGE = pathlib.Path(__file__).resolve().parent / "alim.html"
URL = PAGE.as_uri() + "?melangeuse.temps_melange_min=0&melangeuse.vl_calcul=appli&melangeuse.vl_max_kg=5000"
SORTIE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/s5_guide"); SORTIE.mkdir(parents=True, exist_ok=True)
erreurs, n = [], [0]
ESPION = """() => { const m = ARVORIK.modules.melangeuse, r = m.rendre; window.__donnee = []; window.__fin = [];
  m.rendre = (el, ctx) => { const api = ctx.api.bind(ctx);
    ctx.api = (a, d) => { if (a === 'prepa.donnee') { __donnee.push(d); return Promise.resolve({enAttente: true}); } if (a === 'melangeuse.fin') __fin.push(d); return api(a, d); };
    if (window.__ration) ctx.ration = window.__ration; return r(el, ctx); }; }"""


def verif(c, m):
    assert c, m
    n[0] += 1; print("OK ", m, flush=True)


def lisse(t): return re.sub(r"[\s  ]+", " ", t).strip()


def preparer(p):
    p.add_script_tag(path=str(PAGE.parent.parent / "calculs" / "moteur.js"))   # nord / sud
    p.evaluate(ESPION)


def neuf(nav, heure=(7, 0), avant=None):
    c = nav.new_context(viewport={"width": 390, "height": 844}, timezone_id="Europe/Paris", locale="fr-FR")
    p = c.new_page(); p.set_default_timeout(8000)
    p.clock.install(time=datetime.datetime(2027, 1, 5, *heure, tzinfo=ZoneInfo("Europe/Paris")))
    p.on("console", lambda m: erreurs.append(m.text) if m.type == "error" else None)
    p.on("pageerror", lambda e: erreurs.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.goto(URL)
    preparer(p)
    if avant: p.evaluate(avant)
    p.select_option("#t-qui", "Léa|chauffeur")
    return c, p


def ouvrir(p):
    p.click(".t-barre [data-v=melangeuse]") if p.locator(".t-barre").is_visible() else None
    p.wait_for_selector(".mg-corps > *")


def charger(p):
    """Commencer puis photographier chaque aliment (le poids lu se garde tout seul), mélange fini."""
    mel.charger(p)
    p.wait_for_selector(".mg-liste")
    nb = p.locator(".mg-liste .mg-al").count()
    for i in range(nb):
        p.click("[data-photo] .t-demo-ph")
        expect(p.locator(".mg-grille .mg-marque")).to_have_count(i + 1)
    expect(p.locator("#mg-melok")).to_be_enabled()
    p.click("#mg-melok")
    p.wait_for_selector("[data-auge]")


def image(p, nom): p.screenshot(path=str(SORTIE / nom))
def carte(p): return lisse(p.inner_text("#mg-action"))
def large(p, quoi): verif(p.evaluate("document.documentElement.scrollWidth <= innerWidth"), "pas de défilement de côté : " + quoi)


with sync_playwright() as pw:
    chrome = "/usr/bin/google-chrome"
    nav = pw.chromium.launch(executable_path=chrome if os.path.exists(chrome) else None, args=["--no-sandbox"])

    # ---------- A. le parcours guidé, avec appli fermée en route ----------
    c, p = neuf(nav); ouvrir(p)
    jour = p.locator('.mg-b4[data-b4^="VL"]')
    expect(jour).to_have_count(2)
    verif(all(re.search(r"VL \d.* kg · \d+ h \d\d", lisse(x)) for x in jour.all_inner_texts()), "liste du jour : %s" % [lisse(x) for x in jour.all_inner_texts()])
    large(p, "liste du jour"); image(p, "s5_01_liste_du_jour.png")
    jour.nth(1).click()
    p.wait_for_selector(".mg-liste")
    verif("VL 2" in p.inner_text(".mg-mode-haut"), "VL 2 ouverte et vue avant que VL 1 soit faite")
    p.click("#mg-retour")
    expect(jour.nth(0)).to_have_attribute("data-etat", "a_faire")
    k, q = neuf(nav); q.select_option("#t-qui", "Kevin|kevin"); ouvrir(q); mel.detail(q, "VL2")
    verif("mélangeuse 2 sur 2" in q.inner_text(".mg-tete h2") and q.locator("#mg-go").is_enabled(), "Kevin : « mélangeuse 2 sur 2 » vue avant que VL 1 soit faite")
    k.close()
    charger(p)
    t = carte(p)
    verif("N'oublie pas de garder 400 kg pour les box 2 et 3, ajouter la paille et le ZeoBooster." in t, "message en grand : " + t[:160])
    verif(p.locator("#mg-nord").count() == 1 and p.locator("#mg-sud").count() == 1, "nord et sud avec leurs kilos")
    large(p, "garder"); image(p, "s5_02_garder.png")
    p.click("[data-auge=vide]")
    verif(p.locator("#mg-servi").count() == 1 and p.locator("#mg-fin").count() == 0, "distribution : « Vaches servies », pas encore « Terminé »")
    image(p, "s5_03_vaches_servies.png")
    p.clock.fast_forward(5 * 60000)
    p.click("#mg-servi")
    t = carte(p)
    verif("Il reste environ 400 kg dans la mélangeuse. Ajoute 80 kg de paille et 32 kg de ZeoBooster." in t, "ajout : " + t[:160])
    large(p, "ajout"); image(p, "s5_04_ajouter.png")
    p.click("#mg-ajoute")
    d = p.evaluate("__donnee")
    verif(len(d) == 1 and d[0]["box"] == "prepa" and d[0]["vaches"] == 8 and d[0]["jours"] == 2 and d[0]["paille"] == 80 and d[0]["zeo"] == 32 and d[0]["_file"] is True and d[0]["_id"] == d[0]["id"] and d[0]["id"].startswith("ppd-C"), "prepa.donnee une fois : %s" % d)
    expect(p.locator("#mg-prepachrono")).to_have_text(re.compile("0(3:00|2:5\\d)"))
    large(p, "minuteur"); image(p, "s5_05_minuteur.png")
    p.clock.fast_forward(60000)
    p.reload(); preparer(p); p.select_option("#t-qui", "Léa|chauffeur"); ouvrir(p)
    expect(p.locator("#mg-prepachrono")).to_have_text(re.compile("0(2:00|1:[45]\\d)"))
    verif(True, "appli fermée puis rouverte : même étape, minuteur " + p.inner_text("#mg-prepachrono"))
    p.evaluate("() => { window.__vib = 0; navigator.vibrate = () => { __vib++; return true; }; }")
    p.clock.run_for(2 * 60000 + 1500)
    expect(p.locator("[data-prepa=box]")).to_be_visible()
    verif(p.evaluate("__vib") == 1, "à zéro : le téléphone vibre")
    verif("Box 2 : 192 kg" in carte(p) and "3 vaches" in carte(p), "box 2 : " + carte(p))
    large(p, "box 2"); image(p, "s5_06_box2.png")
    p.reload(); preparer(p); p.select_option("#t-qui", "Léa|chauffeur"); ouvrir(p)
    verif("Box 2 : 192 kg" in carte(p) and p.evaluate("__donnee.length") == 0, "rouverte : toujours box 2, paille pas renvoyée")
    p.click("#mg-boxfait")
    verif("Box 3 : 320 kg" in carte(p) and p.locator("#mg-fin").count() == 0, "box 3 : " + carte(p))
    p.click("#mg-boxfait")
    verif(p.locator("#mg-fin").count() == 1, "« Terminé » seulement après les deux box")
    large(p, "terminé"); image(p, "s5_07_termine.png")
    p.click("#mg-fin"); p.wait_for_selector("#mg-suiv")
    f = p.evaluate("__fin[0]"); e = " | ".join(x["etape"] for x in f["etapes"])
    verif(all(x in e for x in ("Début de la distribution", "Vaches servies", "Ajouté : 80 kg de paille et 32 kg de ZeoBooster", "Mélange prépa fini", "Box 2 : 192 kg", "Box 3 : 320 kg")), "étapes envoyées : " + e)
    servi = next(x["heure"] for x in f["etapes"] if x["etape"] == "Vaches servies")
    verif(f["fin"] == servi and f["dureeDistributionMin"] == 5 and f["autreLot"] == {"code": "PREPA", "kg": 400}, "fin = fin de distribution des vaches (%s, %s min)" % (f["fin"], f["dureeDistributionMin"]))
    p.click("#mg-suiv")
    expect(p.locator('.mg-b4[data-b4^="VL"][data-etat="faite"]')).to_contain_text("Faite à")
    verif(True, "liste du jour : " + lisse(p.locator('.mg-b4[data-b4^="VL"]').first.inner_text()))
    c.close()

    # ---------- B. kilos changés : mis à l'échelle ; « Passer » ----------
    c, p = neuf(nav); ouvrir(p); charger(p)
    p.fill("#mg-autre", "200")
    verif("garder 200 kg pour les box 2 et 3" in carte(p), "le message suit les kilos tapés")
    p.click("[data-auge=vide]"); p.click("#mg-servi")
    verif("Ajoute 40 kg de paille et 16 kg de ZeoBooster" in carte(p), "paille et ZeoBooster à la même échelle")
    p.click("#mg-ajoute"); p.click("#mg-passer")
    verif("Box 2 : 96 kg" in carte(p), "« Passer » avec confirmation, box à l'échelle : " + carte(p))
    p.click("#mg-boxfait"); verif("Box 3 : 160 kg" in carte(p), "box 3 à l'échelle (total 256 kg)")
    c.close()

    # ---------- C. 0 kg gardé : plus d'étapes ; « Terminé » trop tôt ----------
    c, p = neuf(nav); ouvrir(p); charger(p)
    p.fill("#mg-autre", "0")
    p.click("[data-auge=vide]")
    verif(p.locator("#mg-servi").count() == 0 and p.locator("#mg-fin").count() == 1, "0 kg gardé : distribution puis « Terminé »")
    p.click("#mg-fin")
    verif("Tu viens de commencer à distribuer. C'est vraiment fini ?" in carte(p) and p.evaluate("__fin.length") == 0, "moins de 60 s : on redemande")
    large(p, "c'est fini ?"); image(p, "s5_08_vraiment_fini.png")
    p.click("#mg-finnon"); verif(p.locator("#mg-fin").count() == 1, "« Non, je continue » : on continue")
    p.click("#mg-fin"); p.click("#mg-finoui"); p.wait_for_selector("#mg-suiv")
    verif(p.evaluate("__fin.length") == 1 and p.evaluate("__donnee.length") == 0, "« Oui » : envoyé une fois, aucune paille notée")
    c.close()

    # ---------- D. serveur d'avant (pas de parBox) : écran d'aujourd'hui ----------
    c, p = neuf(nav, avant="""() => { const d = ARVORIK.modules.melangeuse.demo, f = d.plan; d.plan = async x => { const P = await f(x);
        P.tournees.forEach(t => { if (t.autreLot) { t.autreLot = {code: 'PREPA', nom: 'Prépa vêlage', kg: t.autreLot.kg, vaches: 8, jours: 2}; t.etapesFin = ['Garder', 'Distribuer le reste aux VL', 'Ajouter 80 kg de paille', 'Mélanger, puis distribuer au box 3']; } }); return P; }; }""")
    ouvrir(p); charger(p)
    verif("N'oublie pas" not in carte(p) and "kg gardés pour Prépa vêlage" in carte(p), "ancien écran : " + carte(p)[:120])
    p.click("[data-auge=vide]")
    verif(p.locator("#mg-servi").count() == 0 and "Après les vaches" in carte(p) and p.locator("#mg-fin").count() == 1, "ancien serveur : « Après les vaches » et « Terminé »")
    c.close()

    # ---------- E. la ration change : chargement en cours / écran libre ----------
    ration = "() => { const d = ARVORIK.modules.melangeuse.demo, f = d.plan; d.plan = x => Object.assign(f(x), {code: 'AAAA'}); window.__ration = {code: () => 'AAAA', confirmeLe: () => Date.now(), actualiser: async () => {}}; }"
    neuve = """code => { const P = ARVORIK.modules.melangeuse.demo.plan({}); P.code = code; P.tournees.forEach(t => t.lignes.forEach(l => { l.cible = Math.round(l.cible * 1.5); }));
        document.dispatchEvent(new CustomEvent('arvorik:ration', {detail: {code, plan: P}})); }"""
    c, p = neuf(nav, avant=ration); p.select_option("#t-qui", "Kevin|kevin"); ouvrir(p); mel.boutons(p)
    verif(p.evaluate("ARVORIK.modules.melangeuse.occupe()") is False, "écran libre : occupe() faux")
    avant = p.locator('.mg-b4[data-b4^="VL"]').first.inner_text()
    p.evaluate(neuve, "BBBB")
    mel.controle(p); mel.boutons(p)   # le socle (S4) redessine ; ici on redessine à la main, sans relire le plan
    verif(p.locator('.mg-b4[data-b4^="VL"]').first.inner_text() != avant, "écran libre : le plan neuf est pris")
    large(p, "ration changée"); image(p, "s5_09_ration_changee.png")
    mel.charger(p); p.wait_for_selector(".mg-liste")
    verif(p.evaluate("ARVORIK.modules.melangeuse.occupe()") is True, "chargement en cours : occupe() vrai")
    kilos = p.inner_text(".mg-liste")
    p.evaluate(neuve, "CCCC")
    expect(p.locator("#mg-changee")).to_contain_text("Ration changée par Kevin : elle vaut pour la prochaine mélangeuse.")
    verif(p.inner_text(".mg-liste") == kilos, "le chargement garde SES kilos du départ")
    large(p, "en chargement"); image(p, "s5_10_en_chargement.png")
    p.click("[data-photo] .t-demo-ph")
    expect(p.locator("#mg-changee")).to_contain_text("prochaine mélangeuse")
    verif(True, "la ligne reste après une pesée")
    c.close()

    # ---------- F. à l'ouverture, plan de plus de 5 min ----------
    vieux = "window.__t = Date.now() - 3600000"
    c, p = neuf(nav, avant="() => { %s; window.__ration = {code: () => 'AAAA', confirmeLe: () => __t, actualiser: () => new Promise(() => {})}; }" % vieux); ouvrir(p)
    expect(p.locator(".mg-cherche")).to_contain_text("Je cherche la ration à jour…")
    verif(p.locator(".mg-b4").count() == 0 and p.locator("#mg-go").count() == 0, "pas de vieux kilos pendant la recherche")
    image(p, "s5_11_je_cherche.png")
    p.clock.run_for(12500)
    expect(p.locator("#mg-pasverif")).to_contain_text(re.compile(r"Chiffres de 6 h \d\d, pas vérifiés\."))
    verif(p.locator('.mg-b4[data-etat="a_faire"]').first.is_enabled(), "sans réponse au bout de 12 s : derniers chiffres, dits, et on peut charger")
    large(p, "pas vérifiés"); image(p, "s5_12_pas_verifies.png")
    c.close()
    c, p = neuf(nav, avant="() => { %s; window.__ration = {code: () => 'AAAA', confirmeLe: () => __t, actualiser: async () => { window.__t = Date.now(); }}; }" % vieux); ouvrir(p)
    p.clock.run_for(1000)
    expect(p.locator(".mg-b4").first).to_be_visible()
    verif(p.locator("#mg-pasverif").count() == 0, "serveur qui répond : chiffres montrés sans réserve")
    c.close()
    c, p = neuf(nav, avant="() => { %s; window.__ration = {code: () => 'AAAA', confirmeLe: () => __t, actualiser: async () => { throw new Error('x'); }}; }" % vieux)
    c.set_offline(True); ouvrir(p)
    expect(p.locator("#mg-pasverif")).to_be_visible()
    verif(True, "sans réseau : tout de suite, dit « pas vérifiés »")
    c.close()
    nav.close()
verif(not erreurs, "erreurs console : %s" % erreurs)
print(f"chauffeur_guide_playwright : {n[0]} vérifications OK · captures dans {SORTIE}")
