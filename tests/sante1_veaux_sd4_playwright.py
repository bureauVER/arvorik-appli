"""SD-4 : « Veau malade » → « Fiche suivie » n'affiche plus ni dose, ni produit, ni rythme, ni délai de l'ancienne base santé.
   Fiche INVENTÉE (« 999 mL »…). python3 tests/sante1_veaux_sd4_playwright.py"""
import datetime, re
from sante1_veaux_banc import Banc

CONSIGNE = 'Pour le traitement : passe par Diagnostic (cartes validées) ou appelle Xavier.'
J = datetime.date.today().isoformat()
BASE = {'base': {'pharmacie': {'x1': {'nom': 'Produit inventé X'}}, 'protocoles_valides': [{'id': 'TSV-9', 'titre': 'Fiche inventée', 'population': ['veau'],
  'etapes': [{'titre': 'Étape inventée 999 mL', 'quand': 'pendant 999 jours', 'options': [{'p': 'x1', 'dose': '999 mL', 'rythme': '2 fois par jour'}], 'consignes': ['donner 999 mL']}],
  'sections': [{'titre': 'Délais', 'lignes': ['lait 999 jours']}], 'consignes': ['encore 999 mL'], 'interdits': ['pas plus de 999 mL']}]}}
NICHES = {'aujourdhui': J, 'allee': [{'type': 'niche', 'nom': '1'}], 'consignes': [], 'veaux': [
  {'numero': '99001', 'emplacement': '1', 'naissance': J, 'statut': 'présent', 'maladeDepuis': J, 'signes': 'Diarrhée', 'ficheSoin': 'TSV-9 – Fiche inventée', 'modifieLe': J + ' 07:00'}]}

with Banc('SD-4, « Veau malade » sans dose') as b:
    p = b.veaux({'veaux.niches': NICHES, 'veaux.veau': {'historique': []}, 'sante.base': BASE})
    p.click('[data-veau="99001"]'); p.wait_for_selector('.vx-malade')
    b.verif(CONSIGNE in p.inner_text('.vx-malade'), 'fiche d\'un veau malade : phrase de remplacement')
    p.click('[data-a="malade"]'); p.wait_for_selector('#vxMf option[value="TSV-9"]', state='attached')
    b.verif(CONSIGNE in p.inner_text('.vx-faire'), '« Ce qu\'il faut faire » : phrase de remplacement')
    p.select_option('#vxMf', 'TSV-9'); p.wait_for_selector('.vx-fiche-soin')
    t = p.text_content('.vx-fiche-soin'); m = re.search(r'999|Produit inventé|dose|fois par jour|lait', t, re.I)
    b.verif(not m, 'fiche suivie : ni dose, ni produit, ni rythme, ni délai' + (f' (vu : {m.group(0)})' if m else ''))
    b.verif('Fiche inventée' in t and CONSIGNE in t, 'fiche suivie : son nom et la phrase de remplacement')
    p.click('[data-g="signes"] [data-c="Fièvre"]'); p.fill('#vxMe', J); p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-fiche')
    e = p.evaluate("ECRITS.filter(x => x.action === 'veaux.malade')")
    b.verif(len(e) == 1 and 'TSV-9' in e[0]['fiche'], 'le nom de la fiche suivie est toujours enregistré')
