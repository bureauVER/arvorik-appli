"""Test navigateur v0.5 du module santé, mode démo (tests/sante.html + stub), téléphone 390 × 844 (et ordinateur pour l'efficacité).
   python3 tests/sante_v05_playwright.py [dossier_captures]
   1. « Qu'est-ce qui ne va pas ? » : problèmes classés par gravité (rouge / orange / jaune), « à valider par le vétérinaire »,
      problème rouge = ordre d'appel tout de suite ; veau = problèmes du veau.
   2. Soin guidé pas à pas jusqu'à l'étape 5 : « Saisis le traitement dans Horizon », « C'est saisi dans Horizon »,
      contrôles prévus, photo proposée pour la galerie.
   3. Vaches à revoir : contrôle « Pire » + photo → message au valideur, « Refaire un passage ».
   4. Valideur (Xavier) : photos proposées → validée ; Horizon ; efficacité (ordinateur) + rapport pour le vétérinaire ; photos d'une vache.
   5. alertes(ctx) pour « Ma journée » ; un salarié ne voit pas les onglets du valideur.
   6. Pharmacie : stock (bords colorés), inventaire avec photo de l'armoire, commande préparée, produits, signaler ; coûts pour Kevin seul.
   Échoue s'il y a une erreur dans la console."""
import os, pathlib, re, sys, tempfile
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
SANTE = (ICI / "sante.html").as_uri()
CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / "v05_sante_captures"
CAPT.mkdir(parents=True, exist_ok=True)
TEL, PC = {"width": 390, "height": 844}, {"width": 1280, "height": 860}
erreurs, num = [], [0]


def cap(p, nom):
    num[0] += 1
    p.screenshot(path=str(CAPT / f"v05_{num[0]:02d}_{nom}.png"), full_page=True)


def ouvrir(nav, params, vue=TEL, attendre=".sante-grav"):
    p = nav.new_page(viewport=vue, device_scale_factor=1)
    p.on("console", lambda m: m.type == "error" and erreurs.append(f"{params}: {m.text}"))
    p.on("pageerror", lambda e: erreurs.append(f"{params}: {e}"))
    p.goto(SANTE + params)
    if attendre:
        p.wait_for_selector(attendre)
    return p


def journal(p):
    return p.evaluate("(window.SANTE_JOURNAL || []).map(x => x.t + ' ' + JSON.stringify(x.d || ''))")


def onglet(p, o, attendre):
    p.click(f'[data-act="onglet"][data-o="{o}"]'); p.wait_for_selector(attendre)


with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])

    # 1. écran « Qu'est-ce qui ne va pas ? »
    p = ouvrir(nav, "?role=salarie&prenom=Matteo&chiffre=38,7&tel=1")
    t = p.inner_text(".sante")
    assert "Qu'est-ce qui ne va pas ?" in t and "à valider par le vétérinaire" in t, t[:300]
    grav = p.eval_on_selector_all(".sante-grav", "l => l.map(g => g.className.split(' ')[1] + ':' + [...g.querySelectorAll('.sante-pb')].map(b => b.dataset.id).join(','))")
    assert grav == ["rouge:SG07", "orange:SG04,SG08,SG15", "jaune:SG05"], grav
    assert "Kevin → Xavier → Clinique" in p.inner_text(".sante-grav.rouge .sante-grav-t"), "rouge : ordre d'appel de la base"
    assert p.eval_on_selector(".sante-pasapas li.encours", "e => e.textContent").startswith("1"), "étape 1 sur 5"
    h = p.eval_on_selector_all(".sante-pb, .sante-onglet, .sante-go", "l => Math.min(...l.map(b => b.getBoundingClientRect().height))")
    assert h >= 44, f"boutons d'au moins 44 px ({h})"
    assert not p.query_selector('[data-o="efficacite"]'), "un salarié ne voit pas l'onglet Efficacité"
    cap(p, "qu_est_ce_qui_ne_va_pas")
    p.click('[data-act="pb"][data-id="SG07"]'); p.wait_for_selector(".sante-appel.rouge")
    assert "Appelle maintenant" in p.inner_text(".sante-appel"), "problème rouge : appeler tout de suite"
    cap(p, "probleme_rouge_appel")
    p.click('[data-act="cat"][data-v="veau"]'); p.wait_for_selector('.sante-pb[data-id="SV01"]')
    assert p.eval_on_selector_all(".sante-pb", "l => l.map(b => b.dataset.id).join()") == "SV01", "veau : problèmes du veau"

    # 2. soin guidé : mammite, jusqu'à « C'est saisi dans Horizon »
    p.click('[data-act="cat"][data-v="vache"]')
    p.fill("#sante-num", "3375"); p.wait_for_selector(".sante-ok")
    p.click('[data-act="pb"][data-id="SG08"]'); p.click('[data-act="continuer"]'); p.wait_for_selector(".sante-q")
    assert p.eval_on_selector(".sante-pasapas li.encours", "e => e.textContent").startswith("2")
    for k, v in {"SG08_GRADE": "lait modifié seulement (grumeaux, aqueux)", "SG08_GANGRENE": "non", "APPETIT": "normal", "SG08_DEJA": "non", "SG08_PRUDENCE": "non", "CMT": "+"}.items():
        p.click(f'[data-q="{k}"] .sante-opt:text-is("{v}")')
    p.click('[data-q="QUARTIER"] .sante-opt:text-is("avant gauche")')
    for c in p.query_selector_all('.sante-q [data-s="photo"]'):
        c.click(); p.wait_for_timeout(60)
    for c in p.query_selector_all('[data-act="confirmer"]'):
        c.click()
    p.click('[data-q="SG08_GRADE"] .stub-ex[data-c="lait_grumeaux"]')
    p.click('[data-act="voir"]'); p.wait_for_selector(".sante-faire")
    t = p.inner_text(".sante")
    assert "Hypothèse la plus probable" in t and "Pas de test, vache sans facteur de prudence" in t, t[:600]
    p.click('[data-act="fait"]'); p.wait_for_selector(".sante-pasapas li.encours")
    assert p.eval_on_selector(".sante-pasapas li.encours", "e => e.textContent").startswith("5"), "étape 5 : Horizon"
    assert "Saisis le traitement dans Horizon" in p.inner_text(".sante-tete")
    p.wait_for_timeout(150)
    assert any("écriture sante.soin" in x and '"animal":"3375"' in x for x in journal(p)), "soin enregistré à « C'est fait »"
    assert "passe par Diagnostic (cartes validées) ou appelle Xavier" in p.inner_text(".sante") and p.locator('[data-act="donne"]:has-text("(démo)")').count() == 0, "SD-3 : aucun produit proposé, la consigne à la place"
    p.click('[data-act="donne"][data-i="autre"]'); p.fill("#sante-autre-prod", "Produit C (démo)"); p.press("#sante-autre-prod", "Tab"); p.wait_for_selector(".sante-hz")   # SD-3 : la personne écrit ce qu'elle a donné
    hz = p.inner_text(".sante-hz")
    assert "3375" in hz and "Produit C (démo)" in hz and "Mammite clinique" in hz, hz
    assert not re.search(r"\bDose\b|démonstration|Délai|x jours", hz), hz   # SD-3 : ni dose ni délai de l'ancienne base
    assert "J1" in p.inner_text(".sante"), "contrôles prévus"
    p.check('[data-act="proposer"]')
    p.click('[data-act="saisi"]'); p.wait_for_timeout(200)
    j = journal(p)
    assert any("écriture sante.soin" in x and '"saisi_horizon":true' in x and "Produit C" in x for x in j), "« C'est saisi dans Horizon » envoyé"
    assert any("écriture sante.proposer" in x and "lait_grumeaux" in x for x in j), "photo proposée pour la galerie"
    cap(p, "etape5_saisis_dans_horizon")
    p.click('[data-act="terminer"]'); p.wait_for_selector(".sante-grav")
    assert p.input_value("#sante-num") == "", "nouveau passage après « Terminé »"

    # 3. vaches à revoir : contrôle « Pire » + photo
    p = ouvrir(nav, "?role=salarie&prenom=Elise")
    onglet(p, "revoir", ".sante-carte")
    cartes = p.eval_on_selector(".sante-liste", "z => [...z.querySelectorAll('.sante-carte')].map(c => c.className.split(' ').pop() + ':' + c.querySelector('b').textContent)")
    assert cartes[0] == "orange:3550" and "jaune:3096" in cartes, cartes
    cap(p, "vaches_a_revoir")
    p.click('.sante-carte:has-text("3096") [data-act="controler"]'); p.wait_for_selector(".sante-etats")
    p.click('[data-act="enr_controle"]')
    assert "mieux, pareil ou pire" in p.inner_text("#sante-msg"), "il faut choisir"
    p.click('[data-act="etat"][data-v="pire"]')
    p.click('[data-q="CONTROLE"] [data-s="photo"]'); p.wait_for_selector("#sante-prop:not([hidden])")
    p.fill("#sante-rem", "respire vite")
    p.click('[data-act="enr_controle"]'); p.wait_for_selector('[data-act="repasser"]')
    assert "Message envoyé à Xavier" in p.inner_text(".sante"), p.inner_text(".sante")[:400]
    assert any("écriture sante.controle" in x and '"etat":"pire"' in x for x in journal(p))
    cap(p, "controle_pire_message")
    p.click('[data-act="repasser"]'); p.wait_for_selector(".sante-grav")
    assert p.input_value("#sante-num") == "3096", "refaire un passage pour la même vache"

    # 4. valideur : photos proposées, Horizon, photos d'une vache
    p = ouvrir(nav, "?role=salarie&prenom=Xavier")
    assert p.query_selector('[data-o="valider"]') and p.query_selector('[data-o="efficacite"]'), "Xavier voit les onglets du valideur"
    onglet(p, "valider", "[data-prop]")
    p.click('[data-act="valider_prop"]'); p.wait_for_selector(".alert.o")
    assert "galerie" in p.inner_text(".sante")
    onglet(p, "horizon", ".sante-table")
    assert "3550" in p.inner_text(".sante") and "PRODUIT C" in p.inner_text(".sante-table")
    p.click('[data-act="hz_lancer"]'); p.wait_for_selector(".sante-table")
    assert "manquent : 3550" in p.inner_text(".sante")
    cap(p, "horizon_valideur")
    onglet(p, "photos", "#sante-phn")
    p.fill("#sante-phn", "3375"); p.click('[data-act="voir_photos"]'); p.wait_for_selector(".sante-fig")
    assert len(p.query_selector_all(".sante-fig")) >= 2, "photos de la vache dans le temps"
    cap(p, "photos_dans_le_temps")
    al = p.evaluate("ARVORIK.modules.sante.alertes(SANTE_CTX)")
    assert al and al[0]["niveau"] == "rouge" and all(a["id"] and a["module"] == "sante" and a["lien"].startswith("sante?") for a in al), al

    # efficacité sur l'ordinateur
    p = ouvrir(nav, "?role=salarie&prenom=Xavier", vue=PC)
    onglet(p, "efficacite", ".sante-table table")
    t = p.inner_text(".sante-table")
    assert "TS01" in t and "Mieux au 1er contrôle" in t and "Rechutes" in t, t[:300]
    assert "à valider par le vétérinaire" in p.inner_text(".sante")
    p.click('[data-act="rapport"]'); p.wait_for_selector('[data-act="csv_rapport"]')
    assert "Rapport santé pour le vétérinaire – v1.csv" in p.inner_text("#sante-effr")
    with p.expect_download() as dl:
        p.click('[data-act="csv_rapport"]')
    assert dl.value.suggested_filename.endswith("v1.csv")
    cap(p, "efficacite_ordinateur")

    # 5. lien d'une alerte : ouvre directement le contrôle
    p = ouvrir(nav, "?role=salarie&prenom=Matteo")
    p.evaluate("SANTE_CTX.aller('sante', {onglet: 'revoir', soin: 'DEMO1'})"); p.wait_for_selector(".sante-etats")
    assert "3375 · contrôle J3" in p.inner_text(".sante-tete")

    # 6. pharmacie : stock (bords colorés), inventaire avec photo de l'armoire, commande préparée, produits ; coûts pour Kevin seul
    p = ouvrir(nav, "?mod=pharmacie&role=salarie&prenom=Xavier", attendre=".ph-prod")
    cl = p.eval_on_selector_all(".ph-prod", "l => l.map(c => c.className.split(' ').pop())")
    assert cl[0] == "rouge" and "orange" in cl and "vert" in cl, cl
    assert not p.query_selector('[data-o="couts"]'), "coûts : Kevin seul"
    cap(p, "pharmacie_stock_xavier")
    # v0.5.6e : inventaire en photos (une photo par médicament, à la chaîne ; nom et contenu lus ; flacon entamé)
    img = str(CAPT / "flacon_essai.png")
    pathlib.Path(img).write_bytes(__import__("base64").b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAACNklEQVR4XmOsWNXEMJQB01B2PAiMemCgwWgMDDQYjYGBBqMxMNBgNAYGGozGwECD0RgYaDAaAwMNhnUMvH365sTGwz+//RjoUMYH8MXAup5lLGysTMxM/Qltg9YPLHhc9vXDFxNPi0HrdAjA6YHzu079/P5rWcO8kIoYiNI3j1/tmLXpx7cf+k5Gpt5W3z9/2z5z448v35lYmP1yQ/7//791+vrfP36xcrB5ZwZyC/D0J7QZuZs9ufHo57fvNqFOamaatAgLnB4wdDM7sGxPVEMS3NazO07aR7mKyorNKZ5i6m21d9EODUsdLWvdS/vPH1617+f3n1rWejp2+lcOXdy3eIdvbsjfP3+5+LiiG5M+vHy/rGEejTxAQinkGOP29hkkW/9kYGB4ePmeurkWAwODrr2+Q7Tro6v3NS21GRgYNC21H165z8DA8P//f10HIwYGBgFxQdqVBCR4YH3fSgYGBmMPC0YmRgYGhn///jH8/8/AwMDIxMTOxYGZPJhZmDm4YeKMIC20ACR44MW9Z5qW2n9+//n7+w8DA4OUisztMzcYGBgu7j17YNluOW3FGyeuMTAw3DhxTU5bEeQxmjkaGeArheBAUFL4+PpDRm5mi2tmi8lLsHNz/P39xzneY9v0DWd3nGLnYvfJCf7z6/e26Rsu7DnNys7mlRlAi8DGChhHx0YHGJCQBwYnGPXAQIPRGBhoMBoDAw1GY2CgwWgMDDQYjYGBBqMxMNBgNAYGGgz5GAAAZFuysNEqRToAAAAASUVORK5CYII="))
    p.click('[data-o="inventaire"]'); p.wait_for_selector('[data-act="photo-med"]')
    assert "Inventaire en photos" in p.inner_text(".ph-tete")
    p.evaluate("window.TEXTES_LUS = ['PNEUMOVAC suspension injectable 100 ml', 'TOLF1NE 40 mg/ml flacon 50 ml']")
    p.set_input_files("#ph-fichier", img); p.wait_for_selector(".ph-it")
    p.wait_for_function("document.querySelector('.ph-it [data-f=nom]').value.includes('Pneumovac')")
    assert p.input_value('.ph-it [data-f="contenance"]') == "100", "contenance lue : 100 ml"
    p.click('.ph-it [data-pm="1"]'); p.click('.ph-it [data-pm="1"]'); p.click('.ph-it [data-pct="7"]')
    assert p.input_value('.ph-it [data-f="nb"]') == "3" and "= 2,5 flacons" in p.inner_text(".ph-it .ph-tot"), p.inner_text(".ph-it .ph-tot")
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth"), "inventaire : pas de défilement de gauche à droite"
    cap(p, "pharmacie_inventaire_photo")
    # l'appli se recharge pendant la photo suivante : rien de perdu (brouillon sur le téléphone)
    p.reload(); p.wait_for_selector(".ph-prod"); p.click('[data-o="inventaire"]'); p.wait_for_selector(".ph-it-r")
    assert "Inventaire commencé repris (1 photo)" in p.inner_text(".ph") and "2,5 flacons" in p.inner_text(".ph-it-r")
    p.evaluate("window.TEXTES_LUS = ['TOLF1NE 40 mg/ml flacon 50 ml']")
    p.set_input_files("#ph-fichier", img); p.wait_for_selector(".ph-it")
    p.wait_for_function("document.querySelector('.ph-it [data-f=contenance]').value === '50'")
    assert p.input_value('.ph-it [data-f="nom"]') == "Tolf1ne", "pas dans la liste : la marque lue est proposée (à corriger)"
    p.fill('.ph-it [data-f="nom"]', "Tolfine"); p.dispatch_event('.ph-it [data-f="nom"]', "change")
    assert "Nouveau" in p.inner_text(".ph-it .ph-nouv")
    rec = p.inner_text("#ph-recap")
    assert "Pneumovac (démo)" in rec and "2,5" in rec and "Tolfine" in rec and "nouveau" in rec, rec
    p.click('[data-zero="PH003"]')
    p.click(".ph-plus summary"); p.fill('[data-manuel="PH001"]', "5")
    cap(p, "pharmacie_inventaire_recap")
    p.click('[data-act="inventaire"]'); p.wait_for_selector("#ph-msg .alert.o")
    m = p.inner_text("#ph-msg")
    assert "Ajouté à la liste : Tolfine" in m and "Écarts" in m and "4 produits" in m, m
    j = journal(p)
    assert any("écriture pharmacie.inventaire" in x for x in j) and sum("écriture photos.enregistrer" in x for x in j) == 2, j[:4]
    p.click('[data-o="stock"]'); p.wait_for_selector(".ph-prod")
    assert "Tolfine" in p.inner_text(".ph") and p.evaluate("!localStorage.getItem('arvorik_pharmacie_inventaire_photos')"), "brouillon effacé après l'enregistrement"
    p.click('[data-o="commande"]'); p.wait_for_selector("[data-cmd]")
    p.fill('[data-qte="PH003"]', "12"); p.click('[data-act="commander"]'); p.wait_for_selector(".ph-pre")
    assert "Calcibol (démo) : 12 bolus" in p.inner_text(".ph-pre")
    assert "Commandé, pas encore reçu" in p.inner_text(".ph")
    cap(p, "pharmacie_commande")
    p.click('[data-o="produits"]'); p.wait_for_selector("#ph-form")
    p.fill('#ph-form [name="nom"]', "Produit E (démo)"); p.fill('#ph-form [name="seuil"]', "2"); p.click('#ph-form [type="submit"]'); p.wait_for_selector('td:text-is("Produit E (démo)")')
    p = ouvrir(nav, "?mod=pharmacie&role=salarie&prenom=Matteo", attendre=".ph-prod")
    assert len(p.query_selector_all(".ph-onglet")) == 1, "salarié : onglet Stock seulement"
    p.click("[data-sig]"); p.wait_for_timeout(150)
    assert "Prévenu : Xavier" in p.inner_text("#bandeau")
    p = ouvrir(nav, "?mod=pharmacie&role=kevin", attendre=".ph-prod")
    p.click('[data-o="couts"]'); p.click('[data-act="couts"]'); p.wait_for_selector(".ph-total")
    assert "EXEMPLE" in p.inner_text("#ph-couts") and "€" in p.inner_text(".ph-table")
    stocke = p.evaluate("JSON.stringify(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))")
    assert "prix" not in stocke and "€" not in stocke, "aucun coût gardé sur le téléphone"
    cap(p, "pharmacie_couts_kevin")
    nav.close()

if erreurs:
    print("ERREURS CONSOLE :\n" + "\n".join(erreurs)); sys.exit(1)
print("OK : parcours v0.5 santé (390 × 844 et ordinateur), aucune erreur console. Captures :", CAPT)
