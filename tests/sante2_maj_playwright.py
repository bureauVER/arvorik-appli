"""Santé 2 (D) : « Relancer la mise à jour » : confirmation, états vrais, pas de double clic, salarié sans bouton. FAUX serveur.
   python3 tests/sante2_maj_playwright.py"""
from sante2_commun import Essai, att, iso, liste, vache


def monde(vieux=True):
    return liste([vache('9895', attention=att('Lait en baisse', 'a_examiner'))], quand=iso(78 if vieux else 0.2), perime={'oui': vieux, 'texte': 'La liste a 78 h.' if vieux else ''})


def main():
    T = Essai('sante2_maj')
    etat = {}
    rep = {'sante.maj_etat': lambda d: dict(etat), 'sante.maj_demander': lambda d: etat.update(id=d['_id'], statut='deposee', demande_le=iso(0), declencheur='non_regle', jeton='JETON-SECRET') or dict(etat)}
    c, p, m = T.ouvrir(monde(), qui='Elise', reponses=rep)
    T.note(p.locator('[data-sa=maj]').count() == 0 and not T.appels(m, 'sante.maj_etat'), 'salarié : ni bouton ni demande d\'état')
    c.close()
    c, p, m = T.ouvrir(monde(False), qui='Kevin', reponses=rep)
    T.note(p.locator('[data-sa=maj]').count() == 0, 'liste du jour, rien en cours : pas de bouton sur la liste')
    c.close()

    c, p, m = T.ouvrir(monde(), qui='Kevin', reponses=rep)
    bouton = p.locator('#v-module [data-sa=maj]')
    T.note(bouton.count() == 1 and bouton.inner_text() == 'Relancer la mise à jour', 'liste périmée : un seul bouton, pour Kevin')
    bouton.click()
    T.note('Relancer maintenant ?' in T.texte(p) and not T.appels(m, 'sante.maj_demander'), 'confirmation dans l\'appli, rien n\'est parti')
    T.capture(p, 'relance_confirmation')
    p.locator('[data-sa=maj-non]').click()
    T.note(not T.appels(m, 'sante.maj_demander') and bouton.is_enabled(), '« Non » : rien ne part')
    bouton.click()
    p.evaluate("const b = document.querySelector('[data-sa=maj-oui]'); b.click(); b.click(); document.querySelector('[data-sa=maj]').click()")
    p.wait_for_timeout(1200)
    d = T.appels(m, 'sante.maj_demander')
    T.note(len(d) == 1 and d[0].get('_ecriture') and d[0].get('_id'), f'double clic : une seule demande ({len(d)})')
    T.note('Demande déposée à' in T.texte(p) and bouton.is_disabled(), 'état « déposée à HH:MM », bouton grisé')
    T.note('JETON-SECRET' not in p.content() and 'JETON' not in p.evaluate('JSON.stringify(localStorage)'), 'aucun jeton à l\'écran ni sur le téléphone')
    T.capture(p, 'relance_deposee')
    for statut, plus, texte, libre in [('prise_en_charge', {'quand': iso(0)}, 'Demande prise en charge. Le PC s\'en occupe depuis', False),
                                       ('accord_expire', {}, 'Accord à redonner sur le PC', True), ('echec', {'message': 'export illisible'}, 'Le passage s\'est arrêté : export illisible.', True),
                                       ('deposee', {'demande_le': iso(0.3)}, 'Le PC n\'a pas répondu.', True)]:
        etat.update(statut=statut, **plus); T.rouvrir(p)
        T.note(texte in T.texte(p) and bouton.is_enabled() == libre, f'{statut} : « {texte} », bouton {"libre" if libre else "grisé"}')
        if statut == 'deposee':
            T.capture(p, 'relance_sans_reponse')
    # « terminée » : la liste neuve est arrivée
    etat.update(statut='terminee', demande_le=iso(0.5), quand=iso(0)); m['sante'] = monde(False)
    T.rouvrir(p)
    T.note('La liste affichée est encore l\'ancienne' in T.texte(p) and 'Liste à jour' not in T.texte(p), 'terminée mais ancienne liste affichée : jamais « Liste à jour »')
    p.locator('[data-sa=maj-relire]').click(); p.wait_for_timeout(2500)
    T.note('Liste à jour,' in T.texte(p) and p.locator('.bv-grise').count() == 0, '« Relire la liste » : « Liste à jour, HH:MM », liste plus grise')
    # hors réseau : refusé, jamais mis en file
    etat.clear(); c.close()
    c, p, m = T.ouvrir(monde(), qui='Kevin', reponses=rep)
    bouton = p.locator('#v-module [data-sa=maj]')
    avant = len(T.appels(m, 'sante.maj_demander'))
    c.set_offline(True)
    bouton.click(); p.locator('[data-sa=maj-oui]').click(); p.wait_for_timeout(500)
    T.note('Pas de réseau : demande impossible' in T.texte(p), 'hors réseau : refusé et dit')
    c.set_offline(False); p.wait_for_timeout(1500)
    T.note(len(T.appels(m, 'sante.maj_demander')) == avant, 'rien n\'est parti plus tard (pas de file)')
    # base sans l'action
    m['absentes'].add('sante.maj_demander')
    bouton.click(); p.locator('[data-sa=maj-oui]').click(); p.wait_for_timeout(1000)
    T.note('La base n\'est pas encore à jour' in T.texte(p), 'action inconnue : « La base n\'est pas encore à jour »')
    # l'écran « Alertes : règles et mise à jour »
    m['absentes'].clear(); etat.clear()
    m['reponses']['sante.regles'] = {'regles': [], 'proposees': []}
    p.evaluate("location.hash = 'm/sante_alertes'"); p.wait_for_timeout(1500)
    t = T.texte(p)
    T.note('Alertes : règles et mise à jour' in t and 'Aucune règle de groupe' in t and p.locator('#v-module [data-sa=maj]').count() == 1, 'écran direction : règles et un bouton')
    T.capture(p, 'ecran_alertes')
    T.large(p, 'écran direction')
    c.close()
    T.fin()


main()
