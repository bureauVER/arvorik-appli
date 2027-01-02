"""0.7.4 – Mélangeuse à 4 boutons et « Contrôle ». 390 × 844, ration et personnes INVENTÉES.
Démo (index.html?demo=…) pour les écrans ; vrais .gs sur faux Google (tests/lot2_serveur.js) pour les envois, le hors réseau, deux téléphones,
et un chargement commencé avec la 0.7.3 (son melangeuse.js, lu dans git) rouvert par la 0.7.4, et l'inverse.
Usage : flock /tmp/navigateur-0.lock python3 tests/quatre_boutons_playwright.py [dossier des captures]     SEULEMENT=ecrans,kilos,... pour une partie"""
import json, os, re, subprocess, sys, tempfile, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lot2_bout_en_bout_playwright as L
import menu_playwright as M
from lot2_bout_en_bout_playwright import KEVIN, LEA, TOM, note, lisse, rond
from playwright.sync_api import sync_playwright

CAPT = L.CAPT
AVANT_073 = 'c18c5d7'
APPLI = {'melangeuse.vl_calcul': 'appli'}   # démo : ration calculée par l'appli (heures, 2 mélangeuses)
ETAT = "document.querySelector('section.mg').dataset.page"


def boutons(p):
    return p.evaluate("[...document.querySelectorAll('.mg-b4')].map(b => ({cle: b.dataset.b4, etat: b.dataset.etat, nom: b.querySelector('b').textContent.replace('✓ ', ''), txt: b.querySelector('span').innerText, off: b.disabled, h: b.getBoundingClientRect().height, bas: b.getBoundingClientRect().bottom}))")


def un(p, cle): return next(b for b in boutons(p) if b['cle'] == cle)
def vl1(p): return next(b for b in boutons(p) if b['cle'] in ('VL', 'VL1'))  # le serveur peut passer de « VL » à « VL 1 » + « VL 2 »
def page(p): return p.evaluate(ETAT)
def ch(p): return p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03') || 'null')")
def taper(p, cle, ms=500): p.click(f'.mg-b4[data-b4="{cle}"]'); p.wait_for_timeout(ms)
def kilos_txt(t): return re.search(r'([\d ]+(?:,\d)?) kg', lisse(t)).group(1)


def aller(p, params, ms=900):
    p.evaluate("o => ARVORIK.socle.aller('melangeuse', Object.assign({t: Date.now() + Math.random()}, o))", params); p.wait_for_timeout(ms)


def forme(p, quoi):
    r = p.evaluate("""(() => { const barre = (document.querySelector('nav#barre') || {getBoundingClientRect: () => ({top: 9999})}).getBoundingClientRect().top;
      const vis = [...document.querySelectorAll('section.mg button')].filter(b => b.getClientRects().length);
      return {large: document.documentElement.scrollWidth, petits: vis.filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent.trim()), barre,
        bas: Math.max(0, ...[...document.querySelectorAll('.mg-b4, #mg-controle')].map(b => b.getBoundingClientRect().bottom))}; })()""")
    note(r['large'] <= 390 and not r['petits'], f"{quoi} : pas de défilement de côté ({r['large']}), boutons ≥ 44 px {r['petits'][:4]}")
    return r


# ---------------------------------------------------------------- démo
def ecrans(nav, base, B):
    for qui, regl, noms in (('Matteo', APPLI, ['VL 1', 'VL 2', 'Prémix', 'Plémy']), ('Elise', APPLI, ['VL 1', 'VL 2', 'Prémix', 'Plémy']), ('Matteo', None, ['VL', 'Prémix', 'Plémy']), ('Kevin', APPLI, ['VL 1', 'VL 2', 'Prémix', 'Plémy'])):
        t = M.T(nav, base, qui, h='m/melangeuse', reglages=regl); p = t.p; b = boutons(p); ou = f"{qui}{'' if regl else ', une mélangeuse'}"
        note([x['nom'] for x in b] == noms and page(p) == 'boutons', f"1. {ou} : {[x['nom'] for x in b]}")
        note(p.locator('section.mg .mg-onglets, section.mg .mg-puces, section.mg [role=tab]').count() == 0, f'1. {ou} : aucun onglet')
        note(p.locator('#mg-controle').count() == (1 if qui == 'Kevin' else 0), f'1. {ou} : « Contrôle » {"là" if qui == "Kevin" else "pas dans la page"}')
        note(all(x['h'] >= 96 and x['etat'] == 'a_faire' for x in b), f"1. {ou} : boutons de {min(x['h'] for x in b)} px au moins, à faire")
        r = forme(p, f'12. {ou}'); note(r['bas'] <= r['barre'], f"12. {ou} : les boutons (et « Contrôle ») tiennent au-dessus de la barre du bas ({r['bas']:.0f} ≤ {r['barre']:.0f})")
        t.photo(f'b4_{qui}{"" if regl else "_simple"}.png', False)
        p.evaluate("window.__t = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__t++; }, true)")
        p.click(f'.mg-b4[data-b4="{b[0]["cle"]}"]'); p.wait_for_selector('.mg-mode .mg-liste')
        note(page(p) == 'chargement' and p.locator('#mg-action [data-photo]').count() == 1 and p.evaluate('window.__t') == 1, f"1. {ou} : un seul toucher, le premier aliment est à l'écran")
        t.photo(f'b4_{qui}{"" if regl else "_simple"}_chargement.png', False); forme(p, f'12. {ou}, chargement'); t.fin('ecrans')


REFUS = "() => { ARVORIK.demoAlim.refus = {lots: {VL_BREHAND: {dernier: {prenom: 'Paul', heure: '07:00', fin: '09:00', resteMin: 60, chauffe: 'non', paille: 'non', consigne: 'x', typeChauffeur: 'maintenant', message: 'x'}}}}; }"


def kilos(nav, base, B):
    for regl, refus in ((APPLI, False), (APPLI, True), (None, False), (None, True)):
        t = M.T(nav, base, 'Matteo', h='accueil', reglages=regl); p = t.p
        if refus: p.evaluate(REFUS)
        t.va('m/melangeuse', 1200); ou = f"{'calculée' if regl else 'feuille'}{', refus' if refus else ''}"; vus = {}
        for x in boutons(p):
            kb = kilos_txt(x['txt']); vus[x['nom']] = kb; taper(p, x['cle']); p.wait_for_selector('.mg-mode .mg-liste')
            resume, reste = lisse(p.inner_text('.mg-mode-plan summary')), lisse(p.inner_text('#mg-compte'))
            note(resume.endswith(f'· {kb} kg') and f'Reste {kb} kg' in reste, f"2. {ou}, {x['nom']} : bouton {kb} kg = chargement ({resume} ; {reste})")
            p.click('#mg-retour'); p.wait_for_timeout(300)
        if not regl and refus: note(vus['VL'] != '4 780', f"2. feuille : l'ajustement aux refus est bien dans le bouton ({vus['VL']} kg)")
        t.fin('kilos')


def etats(nav, base, B):
    t = M.T(nav, base, 'Matteo', h='m/melangeuse', reglages=APPLI); p = t.p
    b = un(p, 'VL1'); note(b['etat'] == 'a_faire' and re.search(r'^[\d\s]+ kg · \d+ h \d\d$', lisse(b['txt'])), f"3. à faire : {lisse(b['txt'])!r}")
    note(re.search(r'^[\d\s]+ kg$', lisse(un(p, 'PREMIX')['txt'])), '3. sans heure : les kilos seuls')
    taper(p, 'VL1'); note(ch(p) and p.locator('#mg-retour').count() == 1 and p.locator('#mg-reduire').count() == 0, '4. rien de commencé : « ‹ Retour » à la place de « Réduire »')
    p.click('#mg-retour'); p.wait_for_timeout(400); note(page(p) == 'boutons' and ch(p) is None and un(p, 'VL1')['etat'] == 'a_faire', '4. « Retour » : chargement oublié, bouton à faire')
    taper(p, 'VL1'); ident = ch(p)['id']; p.click('#mg-stop'); p.wait_for_timeout(200); note(p.locator('#mg-retour').count() == 0, '4. après une pause : plus de « Retour »')
    p.click('#mg-rallume'); p.wait_for_timeout(200); p.click('#mg-reduire'); p.wait_for_timeout(400)
    b = un(p, 'VL1'); note(page(p) == 'boutons' and b['etat'] == 'en_cours' and lisse(b['txt']) == 'En cours', f"3. en cours : {b['etat']} {b['txt']!r}")
    taper(p, 'PREMIX'); q = lisse(p.inner_text('#mg-encours')); note('Tu as un chargement en cours (VL 1). Finis-le d\'abord.' in q and ch(p)['id'] == ident, f'8. autre bouton pendant un chargement : {q!r}')
    t.photo('b4_en_cours.png', False); p.click('#mg-yretourner'); p.wait_for_timeout(300); note(page(p) == 'chargement' and ch(p)['id'] == ident, '8. « Y retourner » : le chargement en grand')
    p.click('#mg-reduire'); p.evaluate("location.hash = 'messages'"); p.wait_for_timeout(500); t.va('m/melangeuse', 900); note(page(p) == 'boutons' and un(p, 'VL1')['etat'] == 'en_cours', '8. réduit, parti ailleurs, revenu : boutons, « En cours »')
    taper(p, 'VL1'); note(page(p) == 'chargement' and ch(p)['id'] == ident, '8. le bouton « En cours » ramène au chargement')
    p.reload(); p.wait_for_selector('.mg-mode .mg-liste'); note(ch(p)['id'] == ident and page(p) == 'chargement', '6. page rechargée : le chargement revient en grand')
    t.fin('etats')
    t = M.T(nav, base, 'Matteo', h='m/melangeuse', reglages=APPLI); p = t.p
    p.dblclick('.mg-b4[data-b4="VL1"]'); p.wait_for_timeout(600); c = ch(p)
    note(c and c['tournee'] == 'VL1' and c['seq'] == 0 and page(p) == 'chargement', '4. double toucher : un seul chargement, rien de noté')
    p.click('#mg-retour'); p.wait_for_timeout(300)
    p.evaluate("const b = document.querySelector('.mg-b4[data-b4=\"VL1\"]'); b.click(); window.__id = JSON.parse(localStorage.getItem('arvorik_mel_v03')).id; b.click()")
    note(ch(p)['id'] == p.evaluate('window.__id'), '4. deux touchers sur le même bouton : le même chargement, pas un second')
    p.click('#mg-retour'); p.wait_for_timeout(300)
    # nombre de vaches tapé mais pas enregistré : rien ne démarre, la raison est à l'écran, les boutons se débloquent
    p.evaluate("ARVORIK.prepaBox = {aEnregistrer: () => 'Nombre de vaches pas enregistré.', rendre() {}, decrire: () => ''}")
    taper(p, 'VL1'); note(ch(p) is None and 'Nombre de vaches pas enregistré.' in p.inner_text('#mg-msg') and not un(p, 'VL1')['off'], '4. pas démarré : la raison à l\'écran, boutons débloqués')
    # Prémix sans aliment, Plémy absent : gris
    p.evaluate("() => { delete ARVORIK.prepaBox; const m = ARVORIK.demoAlim.mel; m.tournees.find(x => x.id === 'PREMIX').lignes = []; m.tournees = m.tournees.filter(x => x.id !== 'PLEMY'); }")
    t.va('accueil', 400); t.va('m/melangeuse', 1200); a, b = un(p, 'PREMIX'), un(p, 'PLEMY')
    note(all(x['etat'] == 'rien' and x['off'] and lisse(x['txt']) == 'Rien aujourd\'hui' for x in (a, b)), f"3. rien : Prémix et Plémy gris, « Rien aujourd'hui » ({a['etat']}, {b['etat']})")
    t.photo('b4_rien.png', False)
    # carte « prête » qui ne va plus : la phrase sur les boutons, rien ne démarre
    aller(p, {'page': 'charger', 'vu': {'tournee': 'VL1', 'total': 1, 'aliments': []}}, 1200)
    note(page(p) == 'boutons' and ch(p) is None and p.locator('#mg-avis').count() == 1 and 'plan vient de changer' in p.inner_text('#mg-avis'), f"« Je charge » d'ailleurs, plan changé : {lisse(p.inner_text('#mg-avis')) if p.locator('#mg-avis').count() else None!r}")
    t.fin('etats2')


def validations(nav, base, B):
    for regl, nom in ((({'melangeuse.heure_limite': '23:59'}), 'attente'), ({'melangeuse.heure_limite': '00:00'}, 'veille'), ({'melangeuse.heure_limite': '00:00', 'melangeuse.sans_validation': 'attendre'}, 'attendre')):
        t = M.T(nav, base, 'Matteo', h='m/melangeuse', reglages=regl); p = t.p
        etat = p.evaluate("ARVORIK.modules.melangeuse.demoBase.plan().validation.etat")
        note(p.locator('#mg-refusee, section.mg .mg-note').count() == 0, f'9. {nom} ({etat}) : l\'écran ne dit rien')
        taper(p, 'VL'); note(page(p) == 'chargement' and p.locator('#mg-question').count() == 0 and bool(ch(p)), f'9. {nom} : un toucher, on charge'); t.fin(nom)
    t = M.T(nav, base, 'Matteo', h='accueil'); p = t.p
    p.evaluate("() => ARVORIK.modules.melangeuse.demoBase.valider({decision: 'Refusée', commentaire: 'moins de paille (inventé)'})")
    t.va('m/melangeuse', 1200)
    note('Kevin a demandé de changer la ration' in p.inner_text('#mg-refusee') and 'moins de paille' in p.inner_text('#mg-refusee'), '9. refusée : alerte en haut, avec le commentaire')
    taper(p, 'VL'); note(page(p) == 'boutons' and ch(p) is None and 'Kevin a demandé de changer la ration' in p.inner_text('#mg-question'), '9. refusée : la question avant de charger')
    forme(p, '12. question'); t.photo('b4_refusee.png', False)
    p.click('#mg-q-non'); p.wait_for_timeout(300); note(p.locator('#mg-question').count() == 0 and ch(p) is None, '9. « Non » : rien ne change')
    taper(p, 'VL'); p.click('#mg-q-oui'); p.wait_for_timeout(500); note(page(p) == 'chargement' and bool(ch(p)), '9. « Oui » : on charge'); t.fin('refusee')


def controle(nav, base, B):
    t = M.T(nav, base, 'Kevin', h='m/melangeuse', reglages={'melangeuse.heure_limite': '23:59'}); p = t.p
    p.click('#mg-controle'); p.wait_for_timeout(500)
    l = p.evaluate("[...document.querySelectorAll('[data-c]')].map(b => [b.dataset.c, b.textContent, b.getBoundingClientRect().height])")
    note([x[0] for x in l] == ['preparer', 'avant', 'commande', 'detail', 'valider'] and all(x[2] >= 56 for x in l), f'10. Contrôle : {[x[1] for x in l]}')
    note(p.inner_text('#mg-retour-page') == '‹ Mélangeuse', '10. « ‹ Mélangeuse » en haut'); forme(p, '12. Contrôle'); t.photo('controle.png', False)
    for c, marque in (('avant', '.mg-page .mg-tete h2'), ('commande', '.mg-page .cmd'), ('detail', '.mg-page .mg-puces'), ('valider', '#mg-vcom')):
        p.click(f'[data-c="{c}"]'); p.wait_for_selector(marque); p.wait_for_timeout(300)
        note(page(p) == c and p.inner_text('#mg-retour-page') == '‹ Contrôle', f'10. « {c} » s\'ouvre, « ‹ Contrôle » en haut')
        note(p.evaluate('document.documentElement.scrollWidth') <= 390, f'12. {c} : pas de défilement de côté'); t.photo(f'controle_{c}.png')
        p.click('#mg-retour-page'); p.wait_for_selector('[data-c]'); note(page(p) == 'controle', f'10. « {c} » se ferme : retour à Contrôle')
    p.click('[data-c="preparer"]'); p.wait_for_timeout(900); note(p.evaluate('location.hash') == '#m/preparer', '10. « Préparer » ouvre l\'écran Préparer')
    t.va('m/melangeuse', 900); note(page(p) == 'boutons', '10. revenu : les 4 boutons')
    p.click('#mg-controle'); p.click('[data-c="detail"]'); p.wait_for_selector('#mg-valider-lien')
    note(p.locator('.mg-puce').count() >= 3 and p.locator('#mg-go').count() == 1 and p.locator('#mg-ordre, #mg-choix').count() >= 1, '10. Détail : puces, chauffeur, « Commencer »')
    p.click('#mg-valider-lien'); p.wait_for_selector('#mg-vcom'); p.click('[data-d="Validée"]'); p.wait_for_timeout(900)
    p.click('#mg-retour-page'); p.wait_for_selector('[data-c]'); note(p.locator('[data-c="valider"]').count() == 0, '10. validée : « Valider » n\'est plus dans la liste')
    p.click('[data-c="detail"]'); p.click('#mg-valider-lien'); p.wait_for_selector('#mg-vcom'); note(True, '10. « Ration à valider » reste accessible depuis le détail')
    # lancer depuis le détail : le chargement en grand ; y revenir depuis le détail
    p.click('#mg-retour-page'); p.click('[data-c="detail"]'); p.wait_for_selector('#mg-go'); p.click('#mg-go'); p.wait_for_selector('.mg-mode .mg-liste'); note(page(p) == 'chargement', '10. « Commencer » du détail : le chargement en grand')
    p.click('#mg-stop'); p.click('#mg-rallume'); p.click('#mg-reduire'); p.click('#mg-controle'); p.click('[data-c="detail"]'); p.wait_for_selector('#mg-agrandir'); p.click('#mg-agrandir'); p.wait_for_selector('.mg-mode'); note(page(p) == 'chargement', '10. « Revenir au chargement en grand »')
    p.evaluate("localStorage.removeItem('arvorik_mel_v03')"); t.va('accueil', 400); t.va('m/melangeuse', 900)
    # paramètres
    for x in ('controle', 'avant', 'commande', 'detail', 'valider'):
        aller(p, {'page': x}, 500); note(page(p) == x, f'11. Kevin, page « {x} » demandée : ouverte')
    # la même personne devient un salarié sans recharger : plus rien de Contrôle
    for x in ('controle', 'detail', 'valider'):
        aller(p, {'page': x}, 400)
        p.evaluate("() => { const el = document.querySelector('section.mg'), c = ARVORIK.socle.ctx('melangeuse'); c.utilisateur = {prenom: 'Elise', role: 'salarie', droits: c.utilisateur.droits}; c.redessin = true; return ARVORIK.modules.melangeuse.rendre(el, c); }"); p.wait_for_timeout(700)
        note(page(p) == 'boutons' and p.locator('#mg-controle, [data-c], #mg-retour-page').count() == 0, f'11. de « {x} », Kevin devient Élise : les boutons, rien de Contrôle')
    t.fin('controle')
    t = M.T(nav, base, 'Kevin', h='m/melangeuse', reglages=APPLI); p = t.p; p.click('#mg-controle'); p.wait_for_timeout(400)
    note(p.locator('[data-c="valider"]').count() == 0, '10. rien à valider (ration de l\'appli) : pas de « Valider »'); t.fin('controle2')
    t = M.T(nav, base, 'Elise', h='m/melangeuse', reglages=APPLI); p = t.p
    for x in ('controle', 'avant', 'commande', 'detail', 'valider', 'charger'):
        aller(p, {'page': x}, 500); note(page(p) == 'boutons' and ch(p) is None and p.locator('#mg-controle, [data-c], .mg-note.b').count() == 0, f'11. salarié, page « {x} » : les boutons, sans message')
    t.fin('salarie')


# ---------------------------------------------------------------- vrais .gs sur faux Google
def serveur(Mo, prepa=True):
    s = Mo.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa')
    if prepa:
        s.appel(KEVIN, 'prepa.recette', du='2026-12-01', ration_vl=20, paille=4, zeo=1.5); s.appel(KEVIN, 'prepa.mode', id='MODEBOX3TEST', box='box3', mode='vl', du='2026-12-01'); s.appel(KEVIN, 'prepa.box', box='3', vaches=14)
    return s


def ouvrir(Mo, s, cle=LEA):
    t = Mo.tel(s, cle); t.p.evaluate("location.hash = 'm/melangeuse'"); t.p.wait_for_selector('.mg-b4, .mg-mode'); t.p.wait_for_timeout(600); return t


def pesees(l, de, a):
    b = [rond(x['cible']) for x in ch(l.p)['t']['lignes']]
    for i in range(de, a):
        l.photo(b[i])
        if not l.pesees(i + 1): note(False, f'photo {i + 1} pas gardée')
    return b


def finir(l):
    """de l'écran où l'on est jusqu'à « Terminé » : mélange, auge, hangar, prépa, quel que soit le chemin de la recette"""
    p = l.p
    for _ in range(20):
        p.wait_for_selector('#mg-melok:not([disabled]), [data-auge], #mg-servi, #mg-ajoute, #mg-passer, #mg-boxfait, #mg-fin')
        if p.locator('#mg-melok').count(): p.click('#mg-melok')
        elif p.locator('[data-auge=vide]').count() and p.locator('[data-auge].on, [data-auge][aria-pressed=true]').count() == 0 and not p.locator('#mg-servi, #mg-ajoute, #mg-passer, #mg-boxfait').count(): p.click('[data-auge=vide]'); break
        elif p.locator('#mg-servi').count(): p.click('#mg-servi')
        elif p.locator('#mg-ajoute').count(): p.click('#mg-ajoute')
        elif p.locator('#mg-passer').count(): p.click('#mg-passer')
        elif p.locator('#mg-boxfait').count(): p.click('#mg-boxfait'); p.wait_for_timeout(200)
        else: break
    for _ in range(10):
        p.wait_for_selector('#mg-servi, #mg-ajoute, #mg-passer, #mg-boxfait, #mg-fin')
        b = next((x for x in ('#mg-servi', '#mg-ajoute', '#mg-passer', '#mg-boxfait') if p.locator(x).count()), None)
        if not b: break
        p.click(b); p.wait_for_timeout(200)
    p.evaluate('window.__plus = (window.__plus || 0) + 120000'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv')


def compte(s, quoi, nb):
    F = s.feuille('Chargements'); A = [x for x in F if x['type'] == 'aliment']; fins = [x for x in F if x['type'] == 'fin']
    note(len(fins) == 1 and len(A) == nb and len({x['aliment'] for x in A}) == nb, f'{quoi} : au serveur, {len(A)} aliments sur {nb} et {len(fins)} fin : rien en double')
    return F


def deux(Mo, nav, base):
    """commencée ailleurs, faite : la question, oui, non ; état « faite » ; envois"""
    s = serveur(Mo); dialogues = []
    l, t = ouvrir(Mo, s), ouvrir(Mo, s, TOM)
    for x in (l, t): x.p.on('dialog', lambda d: dialogues.append(d.message))
    taper(l.p, 'VL'); pesees(l, 0, 1); l.attendre(lambda: len(s.feuille('Chargements')) == 1)
    note(l.p.locator('#mg-retour').count() == 0 and l.p.locator('#mg-reduire').count() == 1, '4. après une photo : « Réduire », plus de « Retour »')
    t.aller('m/melangeuse'); t.p.wait_for_selector('.mg-b4[data-etat="commencee"]', timeout=12000)
    b = un(t.p, 'VL'); note(re.search(r'^Commencée par Léa à \d+ h \d\d$', lisse(b['txt'])), f"3. commencée ailleurs : {lisse(b['txt'])!r}")
    taper(t.p, 'VL'); q = lisse(t.p.inner_text('#mg-question')); note(re.search(r'VL est déjà commencée par Léa à \d+ h \d\d\. Tu la charges quand même \?', q) and ch(t.p) is None, f'5. la question : {q!r}')
    t.image('question_commencee'); t.p.click('#mg-q-non'); t.p.wait_for_timeout(300); note(ch(t.p) is None and page(t.p) == 'boutons', '5. « Non » : rien')
    taper(t.p, 'VL'); t.p.click('#mg-q-oui'); t.p.wait_for_selector('.mg-mode .mg-liste'); note(bool(ch(t.p)), '5. « Oui » : Tom charge'); t.p.wait_for_timeout(1500); note(bool(ch(t.p)) and page(t.p) == 'chargement', '5. et le chargement reste')
    pesees(l, 1, 7); finir(l); F = lambda: [x for x in s.feuille('Chargements') if x['type'] == 'fin']; note(l.attendre(lambda: len(F()) == 1), 'Léa finit : une fin')
    l.p.click('#mg-suiv'); l.p.wait_for_timeout(600)
    b = vl1(l.p)
    note(l.p.inner_text('section.mg').count('Retour aux') == 0 and b['etat'] == 'faite' and re.search(r'^Faite à \d+ h \d\d · [\d\s]+ kg$', lisse(b['txt'])), f"3. faite : {lisse(b['txt'])!r}")
    l.image('faite'); taper(l.p, b['cle']); q = lisse(l.p.inner_text('#mg-question')); note(b['nom'] + ' est déjà faite à' in q and 'Pour en refaire une, demande à Kevin.' in q and l.p.locator('#mg-q-oui').count() == 0, f'5. vaches faites (sans aliments au serveur) : {q!r}')
    l.p.click('#mg-q-non')
    # Prémix : faite puis refaite
    taper(l.p, 'PREMIX'); l.p.wait_for_selector('.mg-mode .mg-liste'); n = len(ch(l.p)['lignes'])
    for i, x in enumerate(ch(l.p)['t']['lignes']):
        l.p.wait_for_selector('#mg-av, .pe-prendre, #mg-melok')
        if l.p.locator('#mg-melok').count(): l.p.click('#mg-melok'); l.p.wait_for_selector('#mg-av, .pe-prendre')  # mélange imposé avant l'additif
        if l.p.locator('#mg-av').count(): l.p.click('#mg-av')
        l.photo(rond(x['cible'])); l.pesees(i + 1)
    finir(l); l.attendre(lambda: len(F()) == 2); l.p.click('#mg-suiv'); l.p.wait_for_timeout(600)
    taper(l.p, 'PREMIX'); q = lisse(l.p.inner_text('#mg-question')); note(re.search(r'Prémix est déjà faite à .* Tu en refais une \? Elle sera comptée en plus\.', q), f'5. Prémix faite : {q!r}')
    l.image('question_faite'); l.p.click('#mg-q-non'); l.p.wait_for_timeout(200); note(ch(l.p) is None, '5. « Non » : rien')
    dialogues.clear(); taper(l.p, 'PREMIX'); l.p.click('#mg-q-oui'); l.p.wait_for_selector('.mg-mode .mg-liste'); note(not dialogues, f'5. « Oui » : on charge, sans fenêtre de confirmation {dialogues[:1]}')
    l.p.click('#mg-retour'); note(not l.err + t.err, f'12. aucune erreur {(l.err + t.err)[:3]}')


def hors_reseau(Mo, nav, base):
    s = serveur(Mo); l = ouvrir(Mo, s); l.ctx.set_offline(True); p = l.p
    taper(p, 'VL'); p.wait_for_selector('.mg-mode .mg-liste'); pesees(l, 0, 7); finir(l)
    note('gardé sur le téléphone' in lisse(p.inner_text('section.mg')).lower() and not s.feuille('Chargements'), '7. sans réseau : fini, gardé sur le téléphone, rien au serveur')
    p.click('#mg-suiv'); p.wait_for_timeout(500); b = un(p, 'VL'); note(b['etat'] == 'faite' and 'Gardé sur le téléphone' in b['txt'], f"7. le bouton dit tout de suite « Faite » : {lisse(b['txt'])!r}")
    l.image('hors_reseau'); l.ctx.set_offline(False); p.evaluate('ARVORIK.socle.viderFile()')
    l.attendre(lambda: any(x['type'] == 'fin' for x in s.feuille('Chargements')), 30000); p.wait_for_timeout(2500); compte(s, '7. le réseau revient', 7)
    note(not l.err, f'12. aucune erreur {l.err[:3]}')


def dix_sept_trois():
    f = {}
    for n in ('melangeuse.js', 'melangeuse.css'):
        f[n] = subprocess.run(['git', 'show', f'{AVANT_073}:modules/{n}'], cwd=L.ICI.parent, capture_output=True, check=True).stdout
    return f


def servir(corps, genre):
    # un seul paramètre : Playwright passerait la requête dans un deuxième
    return lambda route: route.fulfill(content_type=genre, body=corps)


def version(l, vieux, F):
    """le même téléphone (mêmes saisies gardées) avec le melangeuse.js de la 0.7.3, ou le nouveau"""
    for n, body in F.items():
        motif = f'**/modules/{n}*'
        l.ctx.unroute(motif)
        if vieux: l.ctx.route(motif, servir(body, 'text/css' if n.endswith('css') else 'application/javascript'))


def recharger(l):
    l.i += 1; l.p.goto(l.base + f'index.html?x={l.i}#m/melangeuse'); l.p.wait_for_selector('.mg-mode, .mg-b4, .mg-onglets', state='attached'); l.p.wait_for_timeout(1500)  # les onglets de la 0.7.3 sont cachés en plein écran


# jusqu'où la 0.7.3 va avant la mise à jour
ETAPES = ('avant la 1re pesée', 'au milieu', 'photo en attente', 'pause', 'mélange', 'distribution', 'étapes de la prépa', 'fini pas envoyé')
GARDE = ('id', 'tournee', 'seq', 'phase', 'facteur', 'debut', 'distribDebut', 'servi', 'ajoute', 'pauseDebut', 'fini', 'finId')


def mener(l, s, etape):
    p = l.p
    if etape == 'avant la 1re pesée': return
    if etape in ('au milieu', 'photo en attente', 'pause'): pesees(l, 0, 2)
    if etape == 'photo en attente':
        x = rond(ch(p)['t']['lignes'][2]['cible']); l.photo(x + 400, 40); p.wait_for_function("/reprends la photo/i.test((document.querySelector('#mg-lu') || {}).textContent || '')", timeout=15000)
    if etape == 'pause': p.click('#mg-stop'); p.wait_for_selector('#mg-rallume')
    if etape in ('mélange', 'distribution', 'étapes de la prépa', 'fini pas envoyé'): pesees(l, 0, 7); p.wait_for_selector('#mg-melok')
    if etape in ('distribution', 'étapes de la prépa', 'fini pas envoyé'): p.click('#mg-melok'); p.wait_for_selector('[data-auge]')
    if etape == 'étapes de la prépa':
        p.click('[data-auge=vide]'); p.click('#mg-servi'); p.wait_for_selector('#mg-ajoute')
    if etape == 'fini pas envoyé':
        l.attendre(lambda: len(s.feuille('Chargements')) == 7); l.ctx.set_offline(True); finir(l)


def depuis_073(Mo, nav, base):
    F = dix_sept_trois()
    for etape in ETAPES:
        s = serveur(Mo); l = Mo.tel(s, LEA); version(l, True, F); recharger(l); p = l.p
        note(p.locator('.mg-onglets').count() == 1 and p.locator('.mg-b4').count() == 0, f'6. {etape} : c\'est bien la 0.7.3')
        p.click('#mg-go'); p.wait_for_selector('.mg-mode .mg-liste'); mener(l, s, etape); p.wait_for_timeout(500); a = ch(p)
        if etape == 'fini pas envoyé':
            # le réseau reste coupé pour le serveur pendant la mise à jour de la page
            l.ctx.route(s.url + '/exec', lambda r: r.abort()); l.ctx.set_offline(False)
        version(l, False, F); recharger(l); b = ch(p)
        if etape == 'fini pas envoyé':
            note(page(p) == 'boutons' and un(p, 'VL')['etat'] == 'faite' and a['fini'], f"6. {etape} : la 0.7.4 montre « Faite » ({lisse(un(p, 'VL')['txt'])!r})")
            l.ctx.unroute(s.url + '/exec'); p.evaluate('ARVORIK.socle.viderFile()'); l.attendre(lambda: any(x['type'] == 'fin' for x in s.feuille('Chargements')), 30000); p.wait_for_timeout(2000)
        else:
            diff = {k: (a.get(k), b.get(k)) for k in GARDE if a.get(k) != b.get(k)}
            note(page(p) == 'chargement' and not diff and [x and x['net'] for x in a['lignes']] == [x and x['net'] for x in b['lignes']], f'6. {etape} : retrouvé en grand, à la même étape {diff}')
            l.image('073_' + re.sub(r'\W+', '_', etape))
            if etape == 'avant la 1re pesée': note(p.locator('#mg-retour').count() == 1, '6. rien de commencé : « ‹ Retour » proposé')
            if etape == 'pause': p.click('#mg-rallume')
            if etape in ('avant la 1re pesée', 'au milieu', 'photo en attente', 'pause'):
                pesees(l, b['seq'], 7); finir(l)
            elif etape == 'mélange': finir(l)
            elif etape == 'distribution': finir(l)
            else:
                p.click('#mg-ajoute'); finir(l)
            l.attendre(lambda: any(x['type'] == 'fin' for x in s.feuille('Chargements')), 20000); p.wait_for_timeout(800)
        compte(s, f'6. {etape}', 7)
        note(not l.err, f'12. {etape} : aucune erreur {l.err[:3]}'); l.ctx.close(); s.proc.terminate()


def vers_073(Mo, nav, base):
    """l'inverse : un chargement de la 0.7.4 rouvert par la 0.7.3"""
    F = dix_sept_trois(); s = serveur(Mo); l = ouvrir(Mo, s); p = l.p
    taper(p, 'VL'); p.wait_for_selector('.mg-mode .mg-liste'); pesees(l, 0, 3); a = ch(p)
    version(l, True, F); recharger(l); b = ch(p)
    note(p.locator('.mg-mode .mg-liste').count() == 1 and b['id'] == a['id'] and b['seq'] == 3, '6. la 0.7.3 retrouve le chargement de la 0.7.4')
    pesees(l, 3, 7); finir(l); l.attendre(lambda: any(x['type'] == 'fin' for x in s.feuille('Chargements'))); compte(s, '6. fini par la 0.7.3', 7)
    note(not l.err, f'12. aucune erreur {l.err[:3]}')


def envois(Mo, nav, base):
    """mêmes actions, mêmes champs : melangeuse.pesee et melangeuse.fin, 0.7.3 contre 0.7.4"""
    F = dix_sept_trois(); R = {}
    for quoi, vieux in (('0.7.3', True), ('0.7.4', False)):
        s = serveur(Mo); l = Mo.tel(s, LEA); version(l, vieux, F); recharger(l); p = l.p
        p.click('#mg-go' if vieux else '.mg-b4[data-b4="VL"]'); p.wait_for_selector('.mg-mode .mg-liste'); pesees(l, 0, 7); finir(l); l.attendre(lambda: l.de('fin'))
        variable = {'_id', '_cree', '_envoi', 'id', 'heure', 'debut', 'fin', 'finChargement', 'debutDistribution', 'photo', 'cle', 'date'}
        R[quoi] = ([{k: v for k, v in d.items() if k not in variable} for d in l.de('pesee')], [{k: v for k, v in d.items() if k not in variable | {'etapes'}} for d in l.de('fin')], sorted(l.de('fin')[0]), len(l.de('vljour')))
        l.ctx.close(); s.proc.terminate()
    a, n = R['0.7.3'], R['0.7.4']
    diff = [(k, x[k], y.get(k)) for x, y in zip(a[0] + a[1], n[0] + n[1]) for k in x if x[k] != y.get(k)]
    note(len(a[0]) == len(n[0]) == 7 and len(a[1]) == len(n[1]) == 1 and a[2] == n[2] and a[3] == n[3] and not diff, f'envois : 7 pesées et 1 fin, mêmes champs et mêmes valeurs {diff[:3]}')


DEMO = (ecrans, kilos, etats, validations, controle)
GS = (deux, hors_reseau, depuis_073, vers_073, envois)

if __name__ == '__main__':
    srv = M.serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'; choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    M.CAPT = CAPT; M.note = note
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in DEMO + GS:
            if choix and f.__name__ not in choix: continue
            print('=====', f.__name__, flush=True)
            Mo = None
            try:
                if f in DEMO: f(nav, base, None)
                else:
                    Mo = L.Monde(nav, base, base, None); f(Mo, nav, base)
            except Exception:
                note(False, f'{f.__name__} : {traceback.format_exc()[-900:]}')
            finally:
                if Mo:
                    for x in Mo.ss: x.proc.terminate()  # d'abord : un faux serveur resté en vie bloque la sortie
                    try: Mo.fermer()
                    except Exception: pass
        nav.close()
    if M.erreurs: note(False, f'12. erreurs de console en démo : {M.erreurs[:4]}')
    print(f'quatre_boutons_playwright : {len(L.ok)} OK, {len(L.ko)} échec(s) · captures dans {CAPT}')
    for x in L.ko: print('  ÉCHEC', x)
    sys.exit(1 if L.ko else 0)
