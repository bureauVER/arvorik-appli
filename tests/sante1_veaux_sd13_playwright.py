"""SD-13 : sans réseau, « aujourd'hui » est le vrai jour du téléphone (pas celui de la dernière lecture) ; une saisie en attente reste à
   l'écran quand on rouvre Veaux. Données INVENTÉES. python3 tests/sante1_veaux_sd13_playwright.py"""
import datetime
from sante1_veaux_banc import Banc

AUJ = datetime.date.today()
j = lambda k: (AUJ - datetime.timedelta(days=k)).isoformat()
fr = lambda k: '/'.join(reversed(j(k).split('-')))
MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
V = lambda n, **k: dict({'numero': n, 'emplacement': n[-1], 'naissance': j(9), 'statut': 'présent', 'rispoval': j(9), 'modifieLe': j(2) + ' 07:00'}, **k)
# dernière lecture : il y a 2 jours
VIEUX = {'aujourdhui': j(2), 'allee': [{'type': 'niche', 'nom': '1'}, {'type': 'niche', 'nom': '2'}], 'consignes': [], 'veaux': [V('99001'), V('99002')], 'buvees': []}
REP = {'veaux.niches': VIEUX, 'veaux.liste': {'buvees': [], 'naissances': [], 'attendus': []}, 'veaux.lait': {'jours': []}, 'sante.base': {'base': {}}}


def rouvrir(p, rep=None):
    if rep: p.evaluate('r => { Object.assign(window.REP, r); }', rep)
    p.evaluate("OUVRIR()"); p.wait_for_timeout(250); p.wait_for_selector('.vx-taxi')


def malade(p, n):
    p.click(f'[data-veau="{n}"]'); p.click('[data-a="malade"]'); p.wait_for_selector('.vx-form'); p.wait_for_timeout(150)
    p.click('[data-g="signes"] [data-c="Diarrhée"]'); p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-fiche')


with Banc('SD-13, Veaux sans réseau') as b:
    ctx = b.nav.new_context(viewport={'width': 390, 'height': 844})
    p = b.veaux(REP, ctx); p.wait_for_selector('.vx-taxi')
    t = p.inner_text('.vx-taxi h3')
    b.verif(f'{AUJ.day} {MOIS[AUJ.month - 1]}' in t, 'taxi à lait : date du vrai jour (vu : « ' + t + ' »)')
    b.verif('J10' in p.inner_text('[data-veau="99001"]'), 'jours de vie : ceux du vrai jour')
    p.click('[data-veau="99001"]'); p.click('.vx-soins [data-type="ecornage"]'); p.wait_for_selector('#vxSd')
    b.verif(p.input_value('#vxSd') == j(0), 'date proposée pour un soin : aujourd\'hui')
    a = p.evaluate("""async d => { const M = ARVORIK.modules.veaux; M._demo.reinit(); return (await M.alertes(Object.assign({}, CTX, {api: async () => ({aujourdhui: d.v, veaux: [{numero: '99009', statut: 'présent', naissance: d.n, maladeDepuis: d.n, revoirLe: d.v}], allee: []})}))).map(x => x.titre); }""", {'v': j(2), 'n': j(9)})
    b.verif(any('depuis le' in x for x in a), 'alertes de « Ma journée » : en retard, comptées au vrai jour')
    # saisie sans réseau
    p.evaluate('window.HORS_RESEAU = true'); rouvrir(p); malade(p, '99001')
    b.verif(p.locator('.vx-malade').count() == 1, 'noté malade')
    rouvrir(p)
    b.verif('malade' in p.inner_text('[data-veau="99001"]'), 'écran rouvert : toujours malade')
    b.verif('malade' not in p.inner_text('[data-veau="99002"]'), 'l\'autre veau : pas touché')
    p.click('[data-veau="99001"]'); p.wait_for_selector('.vx-histo-l .vx-h')
    b.verif(p.inner_text('.vx-histo').count("en attente d'envoi") == 1 and fr(0) in p.inner_text('.vx-malade'), 'historique : une ligne « en attente d\'envoi », à la bonne date')
    p.click('[data-onglet="naissances"]'); p.click('[data-v="buvee"][data-m="matin"]'); p.click('[data-g="tous"] [data-c="non"]'); p.fill('#vxNums', '99002'); p.click('#vxOkB'); p.wait_for_timeout(1500)
    b.verif('99002' in p.inner_text('.vx-avis') and "en attente d'envoi" in p.inner_text('[data-v="buvee"][data-m="matin"]'), 'buvée sans réseau : revue en tête, dite en attente')
    p2 = b.veaux(REP, ctx); p2.wait_for_selector('.vx-taxi')
    b.verif('malade' in p2.inner_text('[data-veau="99001"]') and '99002' in p2.inner_text('.vx-avis'), 'appli fermée puis rouverte : pareil')
    b.verif('AAAA' not in (p2.evaluate("localStorage.getItem('arvorik_veaux_attente')") or 'AAAA'), 'la photo n\'est pas gardée une 2e fois')
    # partie, mais dernière lecture encore ancienne : reste malade ; puis fiche relue sur le serveur : c'est elle qui compte
    p2.evaluate("localStorage.setItem('file_test', '[]')"); rouvrir(p2)
    b.verif('malade' in p2.inner_text('[data-veau="99001"]'), 'envoyée, vieille lecture encore affichée : toujours malade')
    demain = (AUJ + datetime.timedelta(days=1)).isoformat()
    neuf = dict(VIEUX, aujourdhui=j(0), veaux=[V('99001', modifieLe=demain + ' 00:01'), V('99002')], buvees=[{'date': j(0), 'moment': 'matin', 'par': 'Elise', 'heure': '07:00', 'tous': 'non', 'pasBu': '99002'}])
    rouvrir(p2, {'veaux.niches': neuf, 'veaux.liste': {'buvees': neuf['buvees'], 'naissances': [], 'attendus': []}})
    b.verif('malade' not in p2.inner_text('[data-veau="99001"]'), 'fiche relue après l\'envoi (guéri entre-temps) : celle du serveur')
    b.verif(p2.evaluate("localStorage.getItem('arvorik_veaux_attente')") is None, 'plus rien gardé pour l\'affichage')
    # saisie abandonnée par la personne
    p2.evaluate('window.HORS_RESEAU = true'); malade(p2, '99002')
    p2.evaluate("""() => { const l = JSON.parse(localStorage.getItem('file_test')); localStorage.setItem('file_test', '[]'); document.dispatchEvent(new CustomEvent('arvorik:abandon', {detail: {_id: l[0]._id}})); }"""); rouvrir(p2)
    b.verif('malade' not in p2.inner_text('[data-veau="99002"]'), 'saisie abandonnée : plus montrée')
