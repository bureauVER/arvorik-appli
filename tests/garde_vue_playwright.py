"""v0.6.7 – UN POIDS LU N'EST GARDÉ QUE VU, ET SEUL SEULEMENT S'IL EST DANS LA TOLÉRANCE. Même banc que lot2_bout_en_bout (vrai téléphone, vrai code du serveur, tout inventé).
   CHROME=/opt/pw-browsers/chromium python3 tests/garde_vue_playwright.py [dossier des captures]     SEULEMENT=cache,tolerance pour une partie
   cache     : photo prise, puis accueil pendant « Je lis… » (cas A) ou « Je vérifie… » (cas B) : rien n'est gardé ni envoyé ; au retour, montré puis gardé.
   tolerance : trop haut : « C'est bon » ou « Corriger » avant tout recalcul et tout message ; trop bas : « Je complète » / « Je continue » / « Corriger » ; juste : aucun toucher.
   arretee   : 1 aliment sur 7 pesé, puis plus rien pendant 50 min : pas « faite » ; la carte de Tom et l'écran de Kevin le disent ; Léa peut finir.
   corrige   : un aliment « déclaré », après « Terminé » : Kevin le voit sur son écran, le corrige dans « La semaine ».
   depart    : l'appli rouvre l'écran pendant que la page ouverte par « Commencer » vérifie le plan : « Préparer » démarre."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lot2_bout_en_bout_playwright as L
from lot2_bout_en_bout_playwright import KEVIN, LEA, TOM, note, rond


def pret(M):
    s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); s.appel(LEA, 'refus.enregistrer', id='R1', lot='VL_BREHAND', kgRestant=100, resteMin=30, chauffe='non', cas=1, consigne='x')
    l = M.tel(s, LEA); l.carte(); L.commencer(l); return s, l, [rond(x['cible']) for x in l.ch()['t']['lignes']]


def retour(l, i, n, quoi):
    """de retour sur l'écran : le chiffre est montré en grand, et gardé à ce moment-là"""
    l.p.evaluate("location.hash = 'm/melangeuse'"); note(l.pesees(i + 1), f'{quoi} : au retour, gardé'); l.p.wait_for_selector('#mg-garde')
    note(l.p.locator('#mg-garde').is_visible() and L.mille(n) in l.txt('#mg-garde') and 'Corriger' in l.txt('#mg-garde') and l.attendre(lambda: len({x['_id'] for x in l.de('pesee')}) == i + 1), f"{quoi} : montré en grand, avec « Corriger », envoyé une fois ({l.txt('#mg-garde')!r}, {[x['_id'][-4:] for x in l.de('pesee')]})")


def cache(M):
    s, l, b = pret(M); p = l.p
    # cas A : la lecture du téléphone dure 1,5 s ; le chauffeur va sur l'accueil
    p.evaluate("n => { const f = () => { const t = performance.now(); while (performance.now() - t < 1500); return {nombre: n, confiance: 95, texte: String(n)}; }; f.reduire = x => x; window.lireAfficheur7 = f; }", b[0]); im = l.image_de(b[0])
    with p.expect_file_chooser() as fc: p.click('.pe-prendre')
    p.evaluate("(() => { const o = new MutationObserver(() => { const z = document.querySelector('#mg-lu'); if (z && /Je lis/.test(z.textContent)) { o.disconnect(); location.hash = 'accueil'; } }); o.observe(document.body, {subtree: true, childList: true, characterData: true}); })()")
    fc.value.set_files(im); p.wait_for_timeout(5000); note(not p.locator('#mg-action').first.is_visible(), 'cas A : le chauffeur est sur l\'accueil'); note(l.ch()['seq'] == 0 and not l.de('pesee'), f"cas A, écran caché : rien n'est gardé ni envoyé (seq {l.ch()['seq']}, {len(l.de('pesee'))} envoi)"); retour(l, 0, b[0], 'cas A')
    # cas B : le 2e lecteur répond pendant que le chauffeur est ailleurs
    lent = []; l.ctx.route(s.url + '/exec', lambda r: lent.append(r) if '"melangeuse.lire"' in (r.request.post_data or '') else r.continue_())
    s.claude(b[1]); l.photo(b[1], 50); l.attendre(lambda: lent); p.evaluate("location.hash = 'accueil'"); p.wait_for_timeout(600); [r.continue_() for r in lent]; p.wait_for_timeout(2500); l.ctx.unroute(s.url + '/exec')
    note(l.ch()['seq'] == 1 and len(l.de('pesee')) == 1, f"cas B, écran caché : rien n'est gardé ni envoyé (seq {l.ch()['seq']})"); retour(l, 1, b[1], 'cas B')
    note(not l.err, f'aucune erreur {l.err[:2]}')


def tolerance(M):
    s, l, b = pret(M); p = l.p; dit = lambda: L.lisse(p.locator('.mg-gros').inner_text()); T = lambda: [round(x['cible']) for x in l.ch()['t']['lignes']]
    # lot 1 (règle 5) : sur le 1er aliment dans la cuve, trop = « Retire X kg », avec « Je garde » et « Corriger »
    haut = rond(b[0] * 1.2); l.photo(haut); p.wait_for_selector('[data-manque=garde]'); p.wait_for_timeout(800); d = dit() + ' ' + L.lisse(p.locator('#mg-manque').inner_text()); l.image('trop_haut'); l.forme('trop haut')
    note(l.ch()['seq'] == 0 and not l.de('pesee') and not l.ch().get('trop') and not s.feuille('Messages'), f'{haut} lu pour {b[0]} : rien gardé, rien recalculé, pas de message à Kevin')
    note(L.mille(haut) in d and 'Retire' in d and 'Je garde' in d and 'Corriger' in d, f'et l\'écran demande : {d!r}'); r = p.evaluate("[...document.querySelectorAll('#mg-manque [data-manque], #mg-tape')].map(b => b.getBoundingClientRect()).map(x => [Math.round(x.height), Math.round(x.bottom)])"); note(all(h >= 44 and y <= 844 for h, y in r), f'les gros boutons sont à l\'écran ({r})')
    p.click('#mg-tape'); p.fill('#mg-val', str(b[0])); p.click('#mg-ok'); note(l.pesees(1) and l.ch()['lignes'][0]['net'] == b[0] and not l.ch().get('trop'), '« Corriger » : le bon poids est noté, le reste n\'a pas bougé'); l.attendre(lambda: s.feuille('Chargements')); x = s.feuille('Chargements')[0]; note((x['marque'], x['pese_net_kg']) == ('tapé', b[0]), f"au serveur : tapé, {x['pese_net_kg']} kg"); note(not s.feuille('Messages'), 'aucun message à Kevin')
    # lot 1 : plus aucun écran de calcul qui s'ouvre tout seul ; le reste est recalculé et la liste continue
    haut = rond(b[1] * 1.2); x0 = T(); l.photo(haut); p.wait_for_selector('#mg-bon'); p.click('#mg-bon'); garde = l.pesees(2); p.wait_for_timeout(600); suiv = int(L.nb(p.evaluate("[...document.querySelectorAll('.mg-tete3 .mg-kg')].map(x => x.textContent)[0]"))); note(garde and l.ch()['lignes'][1]['net'] == haut and suiv > x0[2] and p.locator('[data-continue]').count() == 0, f'« C\'est bon » : gardé, et le reste est recalculé sans écran en plus (3e aliment {x0[2]} → {suiv} kg)')
    c = p.evaluate("[...document.querySelectorAll('.mg-tete3 .mg-kg')].map(x => x.textContent)[0]"); n = int(L.nb(c)); bas = rond(n * 0.85); l.photo(bas); p.wait_for_selector('[data-manque]'); p.wait_for_timeout(500); d = dit(); l.image('trop_bas'); note(l.ch()['seq'] == 2 and 'Il manque' in d and 'Je complète' in d and 'Je continue' in d and 'Corriger' in d, f'{bas} lu pour {n} : rien gardé, trois choix')
    p.click('#mg-tape'); note(p.is_visible('#mg-val') and not p.locator('[data-manque]').count(), '« Corriger » : on tape le bon poids'); p.fill('#mg-val', str(rond(n))); p.click('#mg-ok'); note(l.pesees(3), 'et il est gardé')
    n = int(L.nb(p.evaluate("[...document.querySelectorAll('.mg-tete3 .mg-kg')].map(x => x.textContent)[0]"))); l.touchers(); l.photo(rond(n)); note(l.pesees(4) and p.evaluate('window.__t') == 1, 'dans la tolérance : 1 toucher (la photo), comme avant'); note(not l.err, f'aucune erreur {l.err[:2]}')


def arretee(M):
    s, l, b = pret(M); l.photo(b[0]); l.pesees(1); l.attendre(lambda: len(s.feuille('Chargements')) == 1); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Tom'); s.lire('/avance', min=50)
    P = s.plan(TOM); note(not any(x.get('faitAilleurs') for x in P['tournees'] if x['id'].startswith('VL')), 'une mélangeuse arrêtée avec 1 aliment sur 7 n\'est pas « faite »')
    t = M.tel(s, TOM); t.p.evaluate('window.__plus = 50 * 60000'); d = t.carte(); t.image('pas_finie_carte'); t.forme('carte'); q = f'Pas finie (1 aliment sur 7, {b[0]} kg).'; note(q in d and 'Léa a commencé cette mélangeuse à' in d and 'est prête' not in d and 'Voir' in d, f'la carte de Tom : {d[:150]!r}')
    t.p.click('#preteOuvrir'); t.p.wait_for_selector('#mg-commencee'); t.p.wait_for_timeout(600); note(t.ch() is None and q in t.txt('#mg-commencee'), '« Voir » : la page le dit, rien ne démarre')
    k = M.tel(s, KEVIN); k.p.evaluate('window.__plus = 50 * 60000'); k.p.evaluate("location.hash = 'm/melangeuse'"); k.p.wait_for_selector('.cmd-corps'); d = k.txt('.cmd-corps'); k.image('pas_finie_kevin'); k.forme('Kevin'); note(f'pas finie (1 aliment sur 7, {b[0]} kg)' in d and 'Mélangeuse de Léa' in d, 'Kevin le lit sur son écran « Mélangeuse »')
    for i in range(1, 7): l.photo(b[i]); l.pesees(i + 1)
    l.p.wait_for_selector('#mg-melok'); l.finir(); note(l.attendre(lambda: s.feuille('Chargements')[-1]['type'] == 'fin') and s.feuille('Chargements')[-1]['pese_net_kg'] == sum(b) and not s.plan(TOM)['vl'].get('pasFinies'), 'Léa revient et finit : une seule mélangeuse, complète, et plus rien n\'est dit'); e = [x for y in M.ts for x in y.err]; note(not e, f'aucune erreur {e[:2]}')


def corrige(M):
    s, l, b = pret(M); p = l.p; p.click('#mg-declarer')
    with p.expect_file_chooser() as fc: p.click('#mg-declphoto')
    fc.value.set_files(l.image_de('dedans')); p.fill('#mg-decltxt', 'déjà dedans'); p.click('[data-decal="1"]'); p.click('#mg-declok'); p.wait_for_selector('#mg-declare'); nom, prevu = l.ch()['t']['lignes'][1]['aliment'], round(l.ch()['t']['lignes'][1]['cible'])
    for n, i in enumerate([0, 2, 3, 4, 5, 6]): l.photo(b[i]); l.pesees(n + 2)
    p.wait_for_selector('#mg-melok'); l.finir(); l.attendre(lambda: s.feuille('Chargements')[-1]['type'] == 'fin'); total = s.feuille('Chargements')[-1]['pese_net_kg']; conso = lambda: round(sum(x['kg_brut_charge'] for x in s.feuille('Consommations_jour') if x['aliment'] == nom))
    k = M.tel(s, KEVIN); k.p.evaluate("location.hash = 'm/melangeuse'"); k.p.wait_for_selector('.cmd-corps'); d = k.txt('.cmd-corps'); k.image('declare_kevin'); note(f'déclaré sans être pesé : {nom} {prevu} kg' in d, 'l\'écran de Kevin dit quel aliment est déclaré')
    k.f('semaine'); k.p.wait_for_selector('.sem-decl'); d = k.txt('.sem-decl'); note(f'Déclaré, pas pesé : {nom}, {prevu} kg' in d, f'« La semaine » aussi : {d!r}'); note(k.p.evaluate("document.querySelector('[data-cor]').getBoundingClientRect().height") >= 44, 'gros bouton'); k.p.click('[data-cor]'); k.image('declare_semaine'); k.forme('La semaine')
    k.p.fill('.sem-decl input', 'abc'); k.p.click('[data-garder]'); note('Tape d\'abord le poids' in k.txt('.sem-decl'), 'poids illisible : dit'); k.p.fill('.sem-decl input', str(prevu - 40)); k.p.click('[data-garder]'); k.p.wait_for_selector('.sem-decl', state='detached'); k.p.wait_for_selector('.sem-gros'); d = k.txt('.sem-mel'); k.image('declare_corrige')
    note(L.mille(total - 40) in d and '1 poids corrigé par Kevin' in d and conso() == prevu - 40, f'corrigé : la semaine dit {total - 40} kg, Consommations_jour {conso()} kg' + ('' if '1 poids corrigé par Kevin' in d else f' ; écran : {d[:300]!r}')); k.p.evaluate("location.hash = 'm/melangeuse'"); k.p.wait_for_selector('.cmd-corps'); note(k.attendre(lambda: 'déclaré sans être pesé' not in k.txt('.cmd-corps')), 'et l\'écran de Kevin ne le redemande plus')
    x = M.tel(s, L.LEA); note(s.appel(LEA, 'melangeuse.semaine', False).get('ok') is False, 'un chauffeur n\'a pas cet écran'); e = [y for z in M.ts for y in z.err]; note(not e, f'aucune erreur {e[:2]}')


def depart(M):
    s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); s.appel(LEA, 'refus.enregistrer', id='R1', lot='VL_BREHAND', kgRestant=100, resteMin=30, chauffe='non', cas=1, consigne='x'); l = M.tel(s, LEA); l.carte(); l.p.wait_for_timeout(1500); lent = []
    l.ctx.route(s.url + '/exec', lambda r: lent.append(r) if '"melangeuse.plan"' in (r.request.post_data or '') else r.continue_()); l.p.click('#preteOuvrir'); l.attendre(lambda: lent); l.p.wait_for_timeout(300)
    l.p.evaluate("dispatchEvent(new HashChangeEvent('hashchange'))"); l.p.wait_for_timeout(300); [r.continue_() for r in lent]; l.ctx.unroute(s.url + '/exec')   # ce que fait l'appli quand sa connexion répond en retard
    l.p.wait_for_selector('#mg-go'); l.p.wait_for_timeout(700); note(l.ch() is None, '« Commencer » ouvre la page sans rien démarrer, même rouverte par l\'appli')
    l.p.click('#mg-go'); note(l.attendre(lambda: bool(l.ch())), '« Commencer », l\'appli rouvre l\'écran pendant la vérification du plan, puis « Préparer » : le chargement démarre'); note(not l.err, f'aucune erreur {l.err[:2]}')


if __name__ == '__main__': L.main((cache, tolerance, arretee, corrige, depart))
