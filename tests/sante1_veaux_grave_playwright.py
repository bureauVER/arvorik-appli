"""Signe grave d'un veau : « Signe grave. Appelle Xavier ou Kevin maintenant. », même liste de mots et même phrase que « Bovins à consulter ».
   Appli entière en démo. python3 tests/sante1_veaux_grave_playwright.py"""
from sante1_veaux_banc import Banc
from test_socle import png_chiffres
import pathlib, tempfile

GRAVE = 'Signe grave. Appelle Xavier ou Kevin maintenant.'
PNG = pathlib.Path(tempfile.gettempdir()) / 'sante1_veau_grave.png'; PNG.write_bytes(png_chiffres())


def noter(p, n, signe, texte='', enligne=True):
    """« Veau malade » jusqu'à l'enregistrement ; rend (texte du formulaire, texte de la fiche)"""
    p.evaluate("location.hash = 'accueil'"); p.wait_for_timeout(200); p.evaluate("location.hash = 'm/veaux'"); p.wait_for_selector('.vx-taxi')
    p.click(f'[data-veau="{n}"]'); p.click('[data-a="malade"]'); p.wait_for_selector('.vx-form')
    p.click(f'[data-g="signes"] [data-c="{signe}"]'); p.fill('#vxMo', texte); f = p.inner_text('.vx-form')
    with p.expect_file_chooser() as fc: p.click('.pe-prendre')
    fc.value.set_files(str(PNG)); p.wait_for_selector('.pe-apercu:not(.hide)'); p.wait_for_timeout(300)
    if not enligne: p.context.set_offline(True)
    p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-malade'); return f, p.inner_text('.veaux-zone')


with Banc('signe grave d\'un veau') as b:
    p = b.page(); p.goto(b.base + 'index.html?demo=Kerian#m/veaux'); p.wait_for_selector('.vx-taxi')
    f, t = noter(p, '99136', 'Mou, ne se lève pas')
    b.verif(GRAVE in f, 'signe touché « ne se lève pas » : dit tout de suite, avant la photo')
    b.verif(t.count(GRAVE) == 1 and t.index(GRAVE) < t.index('Veau 99136'), 'après l\'enregistrement : en tête de la fiche, une fois')
    f, t = noter(p, '99139', 'Diarrhée', 'bouses jaunes, il ne mange plus')
    b.verif(GRAVE in f and GRAVE in t, 'texte écrit « ne mange plus » : dit aussi')
    f, t = noter(p, '99141', 'Diarrhée', 'pas de fièvre, boit bien')
    b.verif(GRAVE not in f + t, 'diarrhée, « pas de fièvre » : rien')
    f, t = noter(p, '99147', 'Respire mal / tousse', '', enligne=False)
    b.verif(GRAVE in f and GRAVE in t, 'sans réseau : pareil')
    p.context.set_offline(False)
    b.verif(p.evaluate("ARVORIK.signeGrave.html").count(GRAVE) == 1, 'phrase prise dans integres.js, pas recopiée')
