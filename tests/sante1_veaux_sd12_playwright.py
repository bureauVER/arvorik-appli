"""SD-12 : les veaux notés « n'a pas bu » sont affichés en tête, et la buvée ne dit plus « faite par… » comme si tout allait bien.
   Données INVENTÉES. python3 tests/sante1_veaux_sd12_playwright.py"""
import datetime
from sante1_veaux_banc import Banc

AUJ = datetime.date.today(); J, HIER = AUJ.isoformat(), (AUJ - datetime.timedelta(days=1)).isoformat()
B = lambda **k: dict({'date': J, 'moment': 'matin', 'par': 'Elise', 'heure': '07:05', 'tous': 'oui', 'pasBu': ''}, **k)
N = {'aujourdhui': J, 'allee': [{'type': 'niche', 'nom': '1'}], 'consignes': [], 'veaux': [{'numero': '99001', 'emplacement': '1', 'naissance': J, 'statut': 'présent', 'modifieLe': J + ' 07:00'}]}


def ouvrir(b, buvees):
    p = b.veaux({'veaux.niches': dict(N, buvees=buvees), 'veaux.liste': {'buvees': buvees, 'naissances': [], 'attendus': []}, 'veaux.lait': {'jours': []}})
    p.wait_for_selector('.vx-taxi'); return p


def tete(p): return p.inner_text('.vx-avis') if p.locator('.vx-avis').count() else ''


def bouton(p, m='matin'):
    p.click('[data-onglet="naissances"]'); p.wait_for_selector('.veaux-actions'); p.wait_for_timeout(200)
    return p.inner_text(f'[data-v="buvee"][data-m="{m}"]')


with Banc('SD-12, « n\'ont pas bu »') as b:
    p = ouvrir(b, [B(tous='non', pasBu='99001 ; 99002')])
    b.verif("N'ont pas bu ce matin : 99001, 99002" in tete(p), 'en tête dès l\'ouverture (vu : « ' + tete(p) + ' »)')
    t = bouton(p)
    b.verif('faite par' not in t and '99001, 99002' in t and 'Elise' in t, 'bouton de la buvée : les n°, plus « faite par… » (vu : « ' + t.replace('\n', ' ') + ' »)')
    b.verif('veaux-orange' in p.get_attribute('[data-v="buvee"][data-m="matin"]', 'class'), 'bouton orange')
    b.verif("N'ont pas bu" in tete(p), 'toujours en tête dans Naissances')
    p = ouvrir(b, [B(tous='non', pasBu='99001'), B(par='Kerian', heure='07:40')])
    b.verif('99001' in tete(p), 'deux saisies : un « oui, tous » n\'efface pas le n° de l\'autre')
    p = ouvrir(b, [B(moment='soir', tous='non', pasBu='99002')])
    b.verif("N'ont pas bu ce soir : 99002" in tete(p) and bouton(p).endswith('à faire'), 'soir : dit « ce soir », le matin reste à faire')
    p = ouvrir(b, [B()])
    b.verif(tete(p).strip() == '' and 'faite par Elise à 07:05' in bouton(p), 'tous ont bu : comme avant')
    p = ouvrir(b, [B(date=HIER, tous='non', pasBu='99001')])
    b.verif(tete(p).strip() == '' and 'à faire' in bouton(p), 'buvée d\'hier (réponse gardée) : ne compte pas pour aujourd\'hui')
    # démo : saisie complète
    p = b.page(); p.goto(b.base + 'index.html?demo=Kerian#m/veaux'); p.wait_for_selector('.vx-taxi')
    p.click('[data-onglet="naissances"]'); p.click('[data-v="buvee"][data-m="soir"]'); p.click('[data-g="tous"] [data-c="non"]')
    p.fill('#vxNums', '99144, 99143'); p.click('#vxOkB'); p.wait_for_selector('.vx-pasbu')
    b.verif("N'ont pas bu ce soir : 99144, 99143" in tete(p), 'démo : noté puis revu en tête')
