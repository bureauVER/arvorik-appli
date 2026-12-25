"""SD-15 : écran « Veau malade » d'un veau déjà traité : le réhydratant part du jour où on le note. Données INVENTÉES.
   python3 tests/sante1_veaux_sd15_playwright.py"""
import datetime
from sante1_veaux_banc import Banc

AUJ = datetime.date.today()
j = lambda k: (AUJ - datetime.timedelta(days=k)).isoformat()
N = {'aujourdhui': j(0), 'allee': [{'type': 'niche', 'nom': '1'}], 'consignes': [], 'veaux': [{'numero': '99001', 'emplacement': '1', 'naissance': j(9), 'statut': 'présent',
     'maladeDepuis': j(5), 'signes': 'Diarrhée', 'traitDebut': j(5), 'traitFin': j(-2), 'modifieLe': j(1) + ' 07:00'}]}

with Banc('SD-15, écran « Veau malade »') as b:
    p = b.veaux({'veaux.niches': N, 'veaux.veau': {'historique': []}, 'sante.base': {'base': {}}})
    p.click('[data-veau="99001"]'); p.click('[data-a="malade"]'); p.wait_for_selector('.vx-form'); p.wait_for_timeout(150)
    p.click('[data-g="rehyd"] [data-c="3"]'); p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-malade')
    e = p.evaluate("ECRITS.find(x => x.action === 'veaux.malade')")
    b.verif(e['rehydDebut'] == j(0) and e['traitDebut'] == j(5), f"envoyé : réhydratant du {j(0)}, traitement du {j(5)} (vu : {e['rehydDebut']})")
    b.verif('jour 1/3' in p.inner_text('.vx-malade'), 'écran : « jour 1/3 »')
