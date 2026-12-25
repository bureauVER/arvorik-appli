"""Santé 2 (C6) : retour à J+3 en 1 clic. FAUX serveur, vaches inventées. python3 tests/sante2_retours_playwright.py"""
from sante2_commun import Essai, att, liste, vache, jour


def monde():
    dus = [{'id': f'ret{n}', 'animal': n, 'source': 'soin', 'id_source': f's{n}', 'titre': 'mammite, soignée', 'depuis': str(jour(-3))} for n in ('9801', '9802', '9803', '9804')]
    return liste([vache('9899', attention=att('Lait en baisse', 'a_examiner'))], perime={'oui': False}, retours={'dus': dus})


def main():
    T = Essai('sante2_retours')
    recus = []
    rep = {'sante.retour_noter': lambda d: recus.append(d) or {'enregistre': True},
           'sante.a_revoir': {'dus': [{'j': 3, 'retard': 0, 'soin': {'id': 's9801', 'animal': '9801', 'categorie': 'vache', 'date': str(jour(-3))}}]},
           'assistant.note': lambda d: recus.append(d) or {'statut': 'compris', 'categorie': 'a_surveiller', 'message': 'Note prise.', 'texte_propre': d['texte']}}
    c, p, m = T.ouvrir(monde(), reponses=rep)
    cartes = p.locator('.sa-retour')
    T.note(cartes.count() == 4 and 'mammite, soignée (depuis le ' + jour(-3).strftime('%d/%m') in cartes.first.inner_text(), '4 retours en haut de la liste')
    T.note(p.locator('.vache[data-n="9801"] [data-act=ctl]').count() == 0, 'le contrôle J3 du même soin n\'est pas demandé une 2e fois')
    y = p.evaluate("[document.querySelector('.sa-retour').getBoundingClientRect().top, document.querySelector('.vache[data-n=\"9899\"]').getBoundingClientRect().top]")
    T.note(y[0] < y[1], 'les retours sont au-dessus des vaches')
    T.capture(p, 'retour_j3')
    un = lambda n: p.locator(f'.sa-retour[data-r=ret{n}]')
    un('9801').locator('[data-sa=guerie]').click(); p.wait_for_timeout(600)
    T.note(recus[-1]['reponse'] == 'guerie' and recus[-1]['id'] == 'ret9801' and 'Noté : guérie' in un('9801').inner_text() and un('9801').locator('[data-sa=guerie]').is_disabled(), '1 clic « Guérie »')
    un('9802').locator('[data-sa=pas_guerie]').click(); p.wait_for_timeout(600)
    T.note(recus[-1]['reponse'] == 'pas_guerie' and un('9802').locator('[data-sa=diag]').count() == 1, '« Pas guérie » : propose le diagnostic, ne lance rien')
    n = len(recus)
    un('9803').locator('[data-sa=autre]').click()
    T.note(un('9803').locator('.bv-note textarea').count() == 1 and len(recus) == n, '« Autre chose » ouvre une note, rien n\'est parti')
    un('9803').locator('.bv-note textarea').fill('elle boite un peu')
    un('9803').locator('[data-envoyer]').click(); p.wait_for_timeout(1500)
    faits = [(d['action'], d.get('reponse'), d.get('texte')) for d in recus[n:]]
    T.note(sorted(faits, key=str) == sorted([('assistant.note', None, 'elle boite un peu'), ('sante.retour_noter', 'autre', 'elle boite un peu')], key=str), f'la note part, et le retour « autre » avec son texte')
    c.set_offline(True)
    un('9804').locator('[data-sa=guerie]').click(); p.wait_for_timeout(1500)
    T.note('envoyé au retour du réseau' in un('9804').inner_text(), 'hors réseau : gardé')
    c.set_offline(False); p.wait_for_timeout(2500)
    T.note([d['id'] for d in recus if d['action'] == 'sante.retour_noter'].count('ret9804') == 1, 'parti une seule fois au retour du réseau')
    T.rouvrir(p)
    T.note(p.locator('.sa-retour').count() == 0, 'liste relue (serveur pas encore à jour) : la question ne revient pas')
    T.large(p, 'retours')
    c.close()
    T.fin()


main()
