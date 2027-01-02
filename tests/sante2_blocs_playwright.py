"""Santé 2 (A) : les groupes à l'écran, liste grisée, règle de groupe, ancien serveur. Vaches INVENTÉES :
   9865 joue la 6465 (apprend le robot), 9895 la 9500 (à examiner). python3 tests/sante2_blocs_playwright.py"""
import json
from sante2_commun import Essai, att, iso, liste, vache, jour

PIEGE = 'pas venue au robot'
PLESSALA = [str(9801 + k) for k in range(14)]


def pousser(n, h=14, **plus):
    return vache(n, pourquoi=['Pas venue au robot depuis %d h' % h], attention=att('À pousser · pas traite depuis %d h' % h, 'a_pousser',
                 retard_h=h, a_pousser={'texte': 'À pousser au robot', 'heures': h, 'jours_ok': 0}, explique=[{'motif': 'retard_robot', 'par': 'apprentissage', 'texte': 'elle apprend le robot'}], **plus))


def monde():
    vaches = [
        vache('9895', pourquoi=['Lait en baisse'], attention=att('Suspicion mammite · arrière gauche', 'a_examiner', maladie='mammite', quartier='ARG', diagnostic_obligatoire=True, gravite='grave')),
        vache('9844', attention=att('À examiner · cellules et quartier', 'a_examiner', a_pousser={'texte': 'À pousser au robot', 'heures': 9})),
        vache('9886', attention=att('2 155 000 cellules, sans autre signe : prélever 2 pots et attendre', 'a_prelever', tache='prelever')),
        pousser('9865'), pousser('9866', 20),
        vache('9830', traitement={'debut': str(jour(-3)), 'maladie': 'boiterie'}, attention=att('En traitement · boiterie', 'en_traitement')),
        vache('9892', pourquoi=['Lait en baisse'], attention=att('Lait un peu bas', 'a_surveiller', retard_h=15)),
    ]
    return liste(vaches, perime={'oui': False}, prelevements=[], retours={'dus': []})


def epier(p):
    """remplace l'écran Santé par un témoin qui garde ce que la liste lui donne"""
    p.evaluate("window.ARVORIK.socle.modules().sante.rendre = (el, ctx) => { window.__diag = JSON.stringify(ctx.params); el.textContent = 'témoin'; }; true")


def noms(p, sel):
    return p.eval_on_selector_all(sel + ' .vache.bv', 'l => l.map(e => e.dataset.n)')


def ordre(p):
    """[titres et vaches] dans l'ordre de l'écran"""
    return p.evaluate("""[...document.querySelectorAll('#v-module .sa-titre, #v-module .vache.bv')].map(e => e.dataset.n || e.textContent.trim())""")


def main():
    T = Essai('sante2_blocs')
    # ---------- les groupes ----------
    c, p, m = T.ouvrir(monde())
    o = ordre(p)
    T.note(o == ['Urgences', '9895', "À voir aujourd'hui", '9844', '9886', 'À pousser au robot', '9866', '9865', 'Suivies par Horizon (2)', '9830', '9892'], f'ordre des groupes {o}')
    T.note('9865' in noms(p, '.sa-groupe[data-bloc=pousser]'), '6465 (9865) est dans « À pousser au robot »')
    t = p.locator('.vache[data-n="9865"]').inner_text()
    T.note(PIEGE not in t.lower() and 'pas traite depuis 14 h' in t and 'Expliqué : elle apprend le robot' in t, 'à pousser : « pas traite depuis 14 h », expliqué, jamais « pas venue au robot »')
    T.note(all('On pense à :' in p.locator(f'.vache[data-n="{n}"]').text_content() for n in ('9895', '9844', '9886', '9865', '9866', '9830', '9892')), 'un pré-diagnostic sur chaque carte')
    T.note(p.locator('.vache[data-n="9895"] [data-act=diag]').inner_text() == 'Commencer', '9500 (9895) dans « Urgences », bouton « Commencer »')
    T.note('À pousser au robot aussi' in p.locator('.vache[data-n="9844"]').inner_text(), 'apprend le robot et à examiner : « à pousser aussi »')
    T.note(p.locator('.sa-groupe[data-bloc=suivies]').get_attribute('open') is None, '« Suivies par Horizon » est repliée')
    p.locator('.sa-groupe[data-bloc=suivies] > summary').click()
    s = p.locator('.vache[data-n="9892"]')
    t = s.inner_text()
    T.note('?' not in t and s.locator('.bv-q, input, textarea').count() == 0 and 'obligatoire' not in t and s.locator('.btn.bad, .btn.pri').count() == 0 and 'À examiner' not in t,
           'suivie : aucune question, aucun diagnostic imposé, pas « à examiner »')
    s.locator('[data-act=note]').click()
    T.note(s.locator('.bv-note textarea').count() == 1, 'suivie : la carte reste ouvrable, la note marche')
    t = p.locator('.vache[data-n="9886"]').inner_text()
    T.note('Prélever et attendre le résultat' in t and p.locator('.vache[data-n="9886"] [data-act=diag]').count() == 0 and p.locator('.vache[data-n="9886"] [data-sa=prelever]').count() == 1,
           'plus de 1 million sans autre signe : « Prélever et attendre », pas de questionnaire')
    T.note('Déjà traitée' in p.locator('.vache[data-n="9830"]').inner_text() and p.locator('#v-module .bv-traitee').count() == 1, 'en traitement : un seul « Déjà traitée »')
    T.note('3 à voir, 2 à pousser, 2 suivies.' in T.texte(p), 'la ligne du compte dit les groupes')
    T.note(p.locator('#v-module [data-sa=maj]').count() == 0, 'salarié : pas de bouton de relance')
    T.capture(p, 'blocs_salarie_haut'); T.capture(p, 'blocs_a_pousser', sur='.sa-groupe[data-bloc=pousser]'); T.capture(p, 'blocs_entier', plein=True)
    T.large(p, 'groupes')
    tuile, _ = T.tuile(p)
    T.note('3 bovins à voir' in tuile, f'la tuile compte les urgences et les vaches à voir : {tuile}')
    c.close()

    # ---------- soin dû sur une vache à pousser : elle reste visible ----------
    c, p, m = T.ouvrir(liste([pousser('9865')], perime={'oui': False}), reponses={'sante.a_revoir': {'dus': [{'j': 3, 'retard': 0, 'soin': {'id': 's1', 'animal': '9865', 'categorie': 'vache', 'date': str(jour(-3))}}]}})
    T.note(p.locator('.sa-groupe[data-bloc=controles] .vache[data-n="9865"] [data-act=ctl]').count() == 1 and 'va mieux' not in T.texte(p), 'à pousser + contrôle dû : dans « Contrôles », pas « rétablie »')
    c.close()
    # liste vide devant : le bandeau ne ment pas
    c, p, m = T.ouvrir(liste([pousser('9865'), pousser('9866'), pousser('9867')], perime={'oui': False}))
    T.note('0 à voir, 3 à pousser.' in T.texte(p) and p.locator('.sa-titre[data-bloc=a_examiner]').count() == 0, '« 0 à voir, 3 à pousser », pas de groupe vide')
    T.note('Aucun bovin à consulter' not in T.texte(p), '3 à pousser : l\'écran ne dit pas « Aucun bovin à consulter »')
    tuile, _ = T.tuile(p)
    T.note('3 à pousser' in tuile and 'rien à voir' not in tuile, f'la tuile ne dit pas « rien à voir » : {tuile}')
    c.close()

    # ---------- règle de groupe : 14 vaches, 1 clic ----------
    def vaches14(apres):
        return [pousser(n) if apres else vache(n, attention=att('À examiner · pas venue', 'a_examiner')) for n in PLESSALA] + [vache('9899', attention=att('Autre vache', 'a_examiner'))]
    regle = {'id': 'rg_1', 'texte': 'Les vaches de Plessala apprennent le robot', 'critere': 'apprentissage', 'animaux': PLESSALA, 'motifs': ['retard_robot'],
             'debut': str(jour()), 'fin': str(jour(21)), 'condition_fin': 'fin_apprentissage', 'statut': 'proposee'}
    etat = {}

    def decider(d):
        etat['decision'] = d
        if d['decision'] == 'valider':
            m['sante'] = liste(vaches14(True), perime={'oui': False}, regles=[dict(regle, statut='active', animaux=d['animaux'])], regles_proposees=[])
        else:
            m['sante'] = liste(vaches14(False), perime={'oui': False}, regles=[], regles_proposees=[])
        return {'regle': dict(regle, statut='active')}
    depart = liste(vaches14(False), perime={'oui': False}, regles=[], regles_proposees=[regle])
    c, p, m = T.ouvrir(depart, qui='Elise', reponses={'sante.regle_decider': decider})
    T.note(p.locator('.sa-regle').count() == 0, 'salarié : pas de carte de règle')
    c.close()
    c, p, m = T.ouvrir(depart, qui='Xavier', reponses={'sante.regle_decider': decider})
    t = p.locator('.sa-regle').inner_text()
    fin = jour(21).strftime('%d/%m')
    T.note('Appliquer à ces 14 vaches ?' in t and f'Jusqu\'au {fin}' in t, f'carte « Appliquer à ces 14 vaches ? » avec la date de fin {fin}')
    T.note(len(noms(p, '#v-module')) == 15, 'avant : 15 vaches à examiner')
    T.capture(p, 'regle_proposee')
    p.locator('[data-sa=regle-valider]').click()
    p.wait_for_selector('.sa-active', timeout=10000); p.wait_for_timeout(500)
    T.note(etat['decision']['decision'] == 'valider' and etat['decision']['animaux'] == PLESSALA and etat['decision']['id'] == 'rg_1', '1 clic : valider les 14 envoyé au serveur')
    T.note(noms(p, '.sa-groupe[data-bloc=a_examiner]') == ['9899'] and sorted(noms(p, '.sa-groupe[data-bloc=pousser]')) == PLESSALA, 'les 14 sortent de « À voir aujourd\'hui »')
    a = p.locator('.sa-active').inner_text()
    T.note(f'Jusqu\'au {fin}' in a and p.locator('[data-sa=regle-annuler]').is_visible(), 'règle en cours : date de fin visible, bouton « Annuler la règle »')
    T.capture(p, 'regle_en_cours')
    p.locator('[data-sa=regle-annuler]').click(); p.wait_for_timeout(2000)
    T.note(etat['decision']['decision'] == 'annuler' and p.locator('.sa-active').count() == 0 and len(noms(p, '#v-module')) == 15, 'annuler : les 14 reviennent')
    c.close()

    # ---------- règle proposée en réponse à une note ; « Non » ----------
    rep_note = {'assistant.note': lambda d: {'statut': 'compris', 'categorie': 'cause_expliquee', 'message': 'Note prise.', 'texte_propre': d['texte'], 'regle_proposee': regle},
                'sante.regle_decider': decider}
    c, p, m = T.ouvrir(liste(vaches14(False), perime={'oui': False}), qui='Kevin', reponses=rep_note)
    carte = p.locator('.vache[data-n="9801"]')
    carte.locator('[data-act=note]').click(); carte.locator('textarea').fill('les vaches de Plessala apprennent le robot'); carte.locator('[data-envoyer]').click()
    p.wait_for_selector('.sa-prop .sa-regle', timeout=10000)
    T.note('Appliquer à ces 14 vaches ?' in carte.inner_text(), 'après la note : la règle est proposée sous la réponse')
    carte.locator('.sa-regle input').first.uncheck()
    T.note('Appliquer à ces 13 vaches ?' in carte.inner_text() and carte.locator('[data-sa=regle-valider]').inner_text() == 'Appliquer aux 13', 'une vache décochée : 13')
    carte.locator('[data-sa=regle-refuser]').click(); p.wait_for_timeout(800)
    T.note(etat['decision']['decision'] == 'refuser' and 'animaux' not in etat['decision'], '« Non » : refus envoyé')
    c.close()

    # ---------- liste de 78 h : grisée, diagnostic manuel ----------
    vieille = monde()
    vieille.update(genere=iso(78), perime={'oui': True, 'age_h': 78, 'seuil_h': 26, 'exports_manquants': [], 'texte': 'La liste a 78 h.'})
    vieille['vaches'][1]['pourquoi'] = ['PREREMPLI quartier en alerte']
    c, p, m = T.ouvrir(vieille)
    t = T.texte(p)
    T.note('bv-grise' in p.locator('#v-module > section').get_attribute('class') and t.count('La liste a 78 h.') == 1 and 'Diagnostic à la main seulement' in t, 'liste de 78 h : grisée, un bandeau dit pourquoi')
    T.note(p.locator('.vache[data-n="9895"] [data-act=diag]').inner_text() == 'Diagnostic à la main' and p.locator('.vache[data-n="9844"] [data-act=diag]').inner_text() == 'Diagnostic à la main', '« Diagnostic à la main »')
    T.note('depuis 14 h' not in t and 'depuis 20 h' not in t, 'heures sans traite cachées')
    fond = p.evaluate("getComputedStyle(document.querySelector('.vache[data-n=\"9895\"] [data-act=diag]')).backgroundColor")
    T.note(fond == 'rgb(95, 99, 104)', f'plus de bouton rouge ({fond})')
    T.capture(p, 'liste_grise')
    epier(p)
    p.locator('.vache[data-n="9844"] [data-act=diag]').click(); p.wait_for_timeout(1500)
    d = json.loads(p.evaluate('window.__diag'))['diag']
    T.note(d['numero'] == '9844' and not d['pourquoi'] and not d['candidats'] and not d['raisons'] and not d['titre'], 'diagnostic manuel : rien de prérempli depuis la liste')
    c.close()
    fraiche = monde(); fraiche['vaches'][1]['pourquoi'] = ['PREREMPLI quartier en alerte']
    c, p, m = T.ouvrir(fraiche)
    epier(p)
    p.locator('.vache[data-n="9844"] [data-act=diag]').click(); p.wait_for_timeout(1500)
    T.note('PREREMPLI quartier en alerte' in json.loads(p.evaluate('window.__diag'))['diag']['pourquoi'], 'témoin : liste fraîche, le diagnostic reçoit les raisons de la liste')
    c.close()
    manque = monde(); manque['perime'] = {'oui': True, 'exports_manquants': ['activite'], 'texte': 'Il manque : activité.'}
    c, p, m = T.ouvrir(manque)
    T.note('Il manque : activité.' in T.texte(p) and p.locator('.bv-grise').count() == 1, 'export manquant, liste d\'une heure : grisée')
    c.close()

    # ---------- ancien serveur : pas de groupe de la santé 2, mais un pré-diagnostic fait par le téléphone ----------
    ancien = liste([vache('9865', attention=att('Pas venue au robot depuis 30 h', retard_h=30)), vache('9895', attention=att('Suspicion mammite · arrière gauche', maladie='mammite', quartier='ARG', quartier_txt='arrière gauche'))])
    c, p, m = T.ouvrir(ancien, qui='Kevin')
    T.note(p.locator('.sa-regle, .sa-retour, [data-sa=prelever], .bv-grise').count() == 0 and noms(p, '#v-module') == ['9865', '9895'] and ordre(p)[0] == "À voir aujourd'hui", 'ancien serveur : même liste, aucun bloc neuf de la santé 2')
    T.note('On pense à : Mammite possible, arrière gauche' in p.locator('.vache[data-n="9895"]').inner_text() and 'On pense à : Pas de maladie reconnue.' in p.locator('.vache[data-n="9865"]').inner_text(), 'ancien serveur : le téléphone écrit le pré-diagnostic')
    T.note(p.locator('.vache[data-n="9865"] [data-act=diag]').inner_text() == 'Commencer', 'ancien serveur : bouton « Commencer »')
    # depuis la 0.7, l'accueil de Kevin montre ses chiffres, sans tuiles : ses écrans sont dans le menu
    p.evaluate("location.hash = 'accueil'"); p.wait_for_selector('#menuListe [data-mn="m/vaches_voir"]', state='attached'); p.wait_for_timeout(500)
    T.note(p.locator('[data-mn="m/prelevements"], [data-mn="m/sante_alertes"], [data-aller=prelevements], [data-aller=sante_alertes]').count() == 0, 'ancien serveur : aucun écran neuf au menu')
    T.note(not [d for d in m['appels'] if str(d.get('action')).startswith(('sante.maj', 'sante.regle', 'sante.prelev', 'sante.retour'))], 'ancien serveur : aucune action neuve demandée')
    T.large(p, 'ancien serveur')
    c.close()
    T.fin()


if __name__ == '__main__':
    main()
