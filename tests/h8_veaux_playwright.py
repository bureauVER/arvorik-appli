"""H-8 : « Veau malade » mène au diagnostic ; un veau hors liste ; liste vieille (bandeau, aucun litre) ; « n'a pas bu » ; santé fermée ;
   sans réseau ; 390 px. Données INVENTÉES. python3 tests/h8_veaux_playwright.py [dossier_captures]"""
import datetime, re, sys
from sante1_veaux_banc import Banc

CAPT = sys.argv[1] if len(sys.argv) > 1 else None
AUJ = datetime.date.today()
j = lambda k: (AUJ - datetime.timedelta(days=k)).isoformat()
J, HIER = j(0), j(1)
LITRE = re.compile(r'\d\s*L\b|\d\s*litres?\b', re.I)
# santé v6 imitée : ouverte selon window.SANTE, encyclopédie reçue selon window.PAQUET ; ctx.aller est gardé
SANTE = """() => { window.SANTE = %s; window.PAQUET = %s; window.ALLE = [];
  ARVORIK.sante6 = {ouvertPour: () => window.SANTE, ecran: {paquet: async () => window.PAQUET ? {arbres: {}} : null}};
  CTX.aller = (n, p) => window.ALLE.push({n, p: JSON.parse(JSON.stringify(p || {}))});
  window.BANDEAUX = []; CTX.bandeau = m => window.BANDEAUX.push(m); }"""


def veaux(maj, **plus):
    return dict({'aujourdhui': J, 'majLe': j(maj), 'aBuPossible': True, 'buvees': [], 'buveesHier': [], 'allee': [{'type': 'niche', 'nom': '1'}, {'type': 'niche', 'nom': '2'}, {'type': 'case', 'nom': 'Box 1'}],
        'consignes': [], 'veaux': [
        {'numero': '99101', 'emplacement': '1', 'naissance': j(12), 'sexe': 'Femelle', 'statut': 'présent', 'modifieLe': j(maj) + ' 20:00', 'traitDebut': j(1), 'traitFin': j(-2), 'rehydDebut': J, 'rehydFin': j(-2), 'maladeDepuis': j(1), 'signes': 'Diarrhée', 'revoirLe': J},
        {'numero': '99102', 'emplacement': 'Box 1', 'naissance': j(70), 'statut': 'présent', 'modifieLe': j(maj) + ' 20:00'}]}, **plus)


def ouvrir(b, n, sante=True, paquet=True, qui=None, rep=None, liste=None):
    r = {'veaux.niches': n, 'veaux.veau': {'historique': []}, 'veaux.liste': liste or {'buvees': n['buvees'], 'buveesHier': n['buveesHier'], 'aBuPossible': True, 'naissances': [], 'attendus': []}, 'veaux.lait': {'jours': []}}
    r.update(rep or {})
    p = b.page(); p.route('**/banc_veaux.html', lambda x: x.fulfill(content_type='text/html; charset=utf-8', body=PAGE))
    p.goto(b.base + 'banc_veaux.html'); p.evaluate(SANTE % (str(sante).lower(), str(paquet).lower()))
    if qui: p.evaluate('q => { CTX.utilisateur = q; }', qui)
    p.evaluate('r => { window.REP = r; OUVRIR(); }', r); p.wait_for_selector('.vx-allee'); return p


def large(b, p, ou):
    b.verif(p.evaluate('document.documentElement.scrollWidth') <= 390, ou + ' : pas de défilement de côté')
    petits = p.evaluate("[...document.querySelectorAll('.vx button')].filter(x => x.offsetParent && x.getBoundingClientRect().height < 43.5).map(x => x.textContent.trim().slice(0, 30))")
    b.verif(not petits, f'{ou} : boutons de 44 px au moins ({petits})')


def cap(p, nom):
    if CAPT: p.screenshot(path=f'{CAPT}/h8_{nom}.png', full_page=True)


from sante1_veaux_banc import PAGE_VEAUX as PAGE

with Banc('H-8, veaux malades') as b:
    # ---------- « Veau malade » → diagnostic ----------
    p = ouvrir(b, veaux(0)); p.click('[data-veau="99101"]'); p.wait_for_selector('.vx-fiche')
    p.click('[data-a="malade"]'); p.wait_for_function('window.ALLE.length === 1')
    a = p.evaluate('window.ALLE[0]'); d = a['p']['diag6']
    b.verif(a['n'] == 'sante' and d['numero'] == '99101' and d['cat'] == 'veau' and d['source'] == 'veau', 'tout de suite le diagnostic (vu : %s)' % a)
    b.verif(d['extra'] == {'numero': '99101', 'categorie': 'veau', 'age_j': 12, 'sexe': 'Femelle', 'lot': '1'}, 'âge, sexe, niche ; jamais de poids (vu : %s)' % d['extra'])
    b.verif([x['produit'] for x in d['donnes']] == ['Traitement en cours', 'Réhydratant'] and d['donnes'][0]['n'] == 2 and d['donnes'][0]['nb'] == 4 and d['donnes'][0]['dose'] == '', 'traitement et réhydratant de la fiche (vu : %s)' % d['donnes'])
    b.verif(p.locator('[data-a="noter"]').count() == 1, '« Noter seulement » reste là'); large(b, p, 'fiche'); cap(p, 'fiche')
    p.click('[data-a="noter"]'); p.wait_for_selector('.vx-form')
    b.verif(p.locator('[data-g="signes"]').count() == 1, 'derrière « Noter seulement » : l\'ancien formulaire')
    # santé fermée, puis encyclopédie pas reçue : ancien écran
    for s, q, quoi in ((False, True, 'santé fermée'), (True, False, 'encyclopédie pas reçue')):
        p = ouvrir(b, veaux(0), sante=s, paquet=q); p.click('[data-veau="99101"]'); p.click('[data-a="malade"]'); p.wait_for_selector('.vx-form [data-g="signes"]')
        b.verif(p.evaluate('window.ALLE.length') == 0, quoi + ' : ancien formulaire')
    # sans photo, sans raison ; même _id si on retouche
    b.verif(p.inner_text('.pe-passer') == 'Continuer sans photo' if p.locator('.pe-passer').count() else True, 'texte du bouton sans photo')
    p = ouvrir(b, veaux(0), sante=False); p.evaluate("() => { CTX.photoEtape = async () => null; }")
    p.click('[data-veau="99101"]'); p.click('[data-a="malade"]'); p.click('[data-g="signes"] [data-c="Fièvre"]'); p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-fiche')
    e = p.evaluate('window.ECRITS[0]')
    b.verif(e['action'] == 'veaux.malade' and e['photo'] is None and e['_id'].startswith('vm_'), 'veau malade enregistré sans photo (vu : %s)' % e)
    # ---------- dernière réponse dans la fiche ----------
    p = ouvrir(b, veaux(0), rep={'sante.v6_animal': {'soins': [{'animal': '99101', 'cree_le': HIER + 'T07:00:00+01:00', 'prenom': 'Kerian'}]},
                                 'sante.attentes': {'dues': [{'animal': '99101', 'par': 'Elise', 'fait_le': J + 'T06:30:00+01:00'}], 'prevues': []}})
    p.click('[data-veau="99101"]'); p.wait_for_selector('.vx-reponse .alert')
    t = p.inner_text('.vx-reponse'); b.verif('ATTENDRE par Elise' in t and '06:30' in t, 'la dernière réponse, par qui et quand (vu : « %s »)' % t)
    # ---------- un autre veau ----------
    p = ouvrir(b, veaux(0)); p.click('[data-a="autre"]'); p.wait_for_selector('#vxAn')
    p.click('[data-autre="diag"]'); b.verif('3 à 6 chiffres' in p.inner_text('.vx-msg'), 'numéro demandé')
    large(b, p, 'autre veau'); cap(p, 'autre')
    p.fill('#vxAn', '99199'); p.fill('#vxAa', '5'); p.click('[data-autre="diag"]'); p.wait_for_function('window.ALLE.length === 1')
    d = p.evaluate('window.ALLE[0].p.diag6')
    b.verif(d['numero'] == '99199' and d['extra'] == {'numero': '99199', 'categorie': 'veau', 'age_j': 5}, 'veau hors liste : le même diagnostic (vu : %s)' % d)
    p.fill('#vxAn', '9801'); p.fill('#vxAa', ''); p.click('[data-g="qui"] [data-c="mere"]'); p.click('[data-autre="diag"]'); p.wait_for_function('window.ALLE.length === 2')
    d = p.evaluate('window.ALLE[1].p.diag6')
    b.verif(d['numero'] == 'mère 9801-0000' and 'age_j' not in d['extra'], 'veau sans boucle : jamais pris pour sa mère ; âge absent (vu : %s)' % d)
    p.click('[data-autre="noter"]'); p.wait_for_selector('[data-g="signes"]'); p.click('[data-g="signes"] [data-c="Nombril"]'); large(b, p, 'noter'); cap(p, 'noter')
    p.evaluate('window.HORS_RESEAU = true'); p.click('.vx-form [data-ok]'); p.wait_for_selector('.vx-allee')
    e = p.evaluate('window.ECRITS.slice(-1)[0]')
    b.verif(e['action'] == 'veaux.malade_note' and e['numero'] == 'mère 9801' and e['id'] == e['_id'] and e['signes'] == ['Nombril'], 'noté (vu : %s)' % e)
    m = p.evaluate('window.BANDEAUX.slice(-1)[0]')
    b.verif('Veau pas dans la liste' in m and 'réseau' in m, 'sans réseau : gardé, et dit (vu : « %s »)' % m)
    p = ouvrir(b, veaux(0), sante=False); p.click('[data-a="autre"]')
    b.verif(p.locator('[data-autre="diag"]').count() == 0 and p.locator('[data-autre="noter"]').count() == 1, 'santé fermée : noter seulement')
    # ---------- liste de 27 jours ----------
    vieux = veaux(27)
    p = ouvrir(b, vieux)
    attendu = f"Liste des veaux du {j(27)[8:10]}/{j(27)[5:7]}. Des veaux manquent, d'autres sont partis. Ne te fie pas aux litres."
    b.verif(p.inner_text('.vx-vieux').strip() == attendu, 'bandeau (vu : « %s »)' % p.inner_text('.vx-vieux'))
    def sans_litre(ou):
        t = p.inner_text('.vx').replace('litres : liste pas à jour', '…'); m = LITRE.search(t)
        b.verif(not m, f'{ou} : aucun litre à l\'écran ({t[max(0, m.start() - 60):m.end()] if m else ""})')
    sans_litre('niches'); large(b, p, 'liste vieille'); cap(p, 'vieille')
    t = p.inner_text('.vx')
    b.verif('litres : liste pas à jour' in t and 'Sevrage' not in p.inner_text('.vx-alertes') and 'en retard' not in p.inner_text('.vx-allee'), 'ni litres, ni sevrage, vaccin, écornage, Baycox')
    b.verif('Afficher quand même' not in t, 'salarié : pas de « Afficher quand même »')
    p.click('[data-a="vue"]'); p.wait_for_selector('.vx-grand'); sans_litre('vue tableau'); p.click('[data-a="vue"]')
    p.click('[data-veau="99102"]'); p.wait_for_selector('.vx-fiche'); sans_litre('fiche')
    b.verif(p.locator('.vx-fiche .vx-tag').count() == 0, 'fiche : pas d\'étiquette du calendrier')
    for o in ('naissances', 'lait'):
        p.click(f'[data-onglet="{o}"]'); p.wait_for_timeout(400); sans_litre(o)
        b.verif(p.locator('.vx-vieux').count() == 1, o + ' : bandeau aussi')
    p = ouvrir(b, vieux, qui={'prenom': 'Kevin', 'role': 'kevin'})
    p.click('[data-avis="quandmeme"]'); p.wait_for_selector('.vx-taxi-gros')
    b.verif(LITRE.search(p.inner_text('.vx-taxi-gros')) is not None and p.locator('.vx-vieux').count() == 1, 'Kevin : « Afficher quand même », le bandeau reste')
    # ---------- « n'a pas bu » ----------
    B = lambda **k: dict({'date': J, 'moment': 'matin', 'par': 'Elise', 'heure': '07:05', 'tous': 'oui', 'pasBu': ''}, **k)
    n = veaux(0, buvees=[B(tous='non', pasBu='99101 ; 99102')], buveesHier=[B(date=HIER, moment='soir', tous='non', pasBu='99102', heure='18:00')])
    p = ouvrir(b, n)
    t = p.inner_text('.vx-pasbu')
    b.verif('99101' in t and 'Elise à 07:05' in t and t.count('Appelle Kevin ou Xavier, ou fais son diagnostic.') == 1, '2 buvées de suite pour un seul veau (vu : « %s »)' % t)
    large(b, p, 'n\'a pas bu'); cap(p, 'pasbu')
    p.click('[data-avis="abu"][data-n="99101"]'); p.wait_for_function("!document.querySelector('[data-n=\"99101\"]')")
    e = p.evaluate('window.ECRITS.slice(-1)[0]')
    b.verif(e['tous'] == 'a_bu' and e['aBu'] == '99101' and e['moment'] == 'matin' and e['_id'] == f'abu_{J}_matin_99101', '« Il a bu » (vu : %s)' % e)
    b.verif(p.locator('[data-n="99102"]').count() == 2, 'l\'autre veau reste en tête')
    p.click('[data-onglet="naissances"]'); p.wait_for_selector('.veaux-actions'); p.wait_for_timeout(200)
    p.click('[data-avis="malade"][data-n="99102"]'); p.wait_for_function('window.ALLE.length === 1')
    d = p.evaluate('window.ALLE[0].p.diag6'); b.verif(d['numero'] == '99102' and d['prediag'] == "N'a pas bu", '« Veau malade » depuis la liste (vu : %s)' % d)
    p = ouvrir(b, veaux(0, buveesHier=[B(date=HIER, moment='soir', tous='non', pasBu='99101')]))
    b.verif("N'ont pas bu hier soir : 99101" in p.inner_text('.vx-pasbu'), 'hier soir : affiché jusqu\'à la buvée du matin')
    p = ouvrir(b, veaux(0, buvees=[B()], buveesHier=[B(date=HIER, moment='soir', tous='non', pasBu='99101')]))
    b.verif(p.locator('.vx-pasbu').count() == 0, 'buvée du matin faite : la liste d\'hier s\'en va')
    p = ouvrir(b, veaux(0, buvees=[B(tous='non', pasBu='99101')]), sante=False)
    p.click('[data-avis="malade"][data-n="99101"]'); p.wait_for_selector('.vx-form [data-g="signes"]')
    b.verif('99101' in p.inner_text('.vx-form h3'), 'santé fermée : l\'ancien formulaire du veau')
    # ---------- appli entière, santé v6 ouverte (démo) : on arrive dans le diagnostic ----------
    p = b.page(); p.goto(b.base + 'index.html?demo=Kevin&v6=1#m/veaux'); p.wait_for_selector('.vx-taxi', timeout=15000)
    p.click('[data-veau="99143"]'); p.click('[data-a="malade"]'); p.wait_for_selector('.s6-case', timeout=15000)
    t = p.inner_text('.s6'); b.verif('99143' in t and 'veau' in t, 'diagnostic du veau ouvert (vu : « %s »)' % t[:150].replace('\n', ' '))
    cap(p, 'diag')
