"""SD-11 : bandeau rouge « Liste des veaux du JJ/MM… » quand la liste n'a pas bougé depuis plus de 3 jours ; depuis H-8 (02/01/2027),
   les litres sont alors cachés (Kevin : « Afficher quand même »). Données INVENTÉES. python3 tests/sante1_veaux_sd11_playwright.py"""
import datetime
from sante1_veaux_banc import Banc

AUJ = datetime.date.today()
j = lambda k: (AUJ - datetime.timedelta(days=k)).isoformat()


def niches(maj, **plus):
    return dict({'aujourdhui': j(0), 'allee': [{'type': 'niche', 'nom': '1'}, {'type': 'niche', 'nom': '2'}], 'consignes': [], 'veaux': [
        {'numero': '99001', 'emplacement': '1', 'naissance': j(9), 'statut': 'présent', 'rispoval': j(9), 'modifieLe': j(maj) + ' 21:00'},
        {'numero': '99002', 'emplacement': '2', 'naissance': j(8), 'statut': 'présent', 'rispoval': j(8), 'modifieLe': j(maj + 2) + ' 21:00'}]}, **plus)


def bandeau(p): return p.inner_text('.vx-vieux') if p.locator('.vx-vieux').count() else ''


with Banc('SD-11, bandeau « Veaux pas à jour »') as b:
    p = b.veaux({'veaux.niches': niches(0), 'veaux.veau': {'historique': []}}); p.wait_for_selector('.vx-taxi')
    frais = p.inner_text('.vx-taxi-gros'); b.verif(bandeau(p) == '', 'fiches d\'aujourd\'hui : pas de bandeau')
    p = b.veaux({'veaux.niches': niches(3), 'veaux.veau': {'historique': []}}); p.wait_for_selector('.vx-taxi')
    b.verif(bandeau(p) == '', '3 jours tout juste : pas de bandeau')
    p = b.veaux({'veaux.niches': niches(4), 'veaux.veau': {'historique': []}, 'veaux.liste': {}, 'veaux.lait': {'jours': []}}); p.wait_for_selector('.vx-taxi')
    b.verif(bandeau(p) == f"Liste des veaux du {j(4)[8:10]}/{j(4)[5:7]}. Des veaux manquent, d'autres sont partis. Ne te fie pas aux litres.", '4 jours : bandeau avec la bonne date (vu : « ' + bandeau(p) + ' »)')
    b.verif(p.locator('.vx-taxi-gros').count() == 0 and 'litres : liste pas à jour' in p.inner_text('.vx-taxi'), 'H-8 : les litres sont cachés')
    b.verif(p.locator('.vx-vieux').count() == 1 and p.evaluate("document.querySelector('.vx-vieux').getBoundingClientRect().top < document.querySelector('.vx-taxi').getBoundingClientRect().top"), 'bandeau au-dessus des chiffres')
    p.click('[data-veau="99001"]'); p.wait_for_selector('.vx-fiche'); b.verif(bandeau(p) != '', 'bandeau aussi sur la fiche d\'un veau')
    p.click('.vx-soins [data-type="ecornage"]'); p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-fiche')
    b.verif(bandeau(p) == '', 'une fiche modifiée aujourd\'hui : le bandeau s\'en va')
    p = b.veaux({'veaux.niches': niches(9, majLe=j(1))}); p.wait_for_selector('.vx-taxi')
    b.verif(bandeau(p) == '', 'le jour donné par le serveur compte (veau sorti hier)')
