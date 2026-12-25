"""Santé 2 (C5) : prélèvement noté depuis une carte, hors réseau, résultat saisi par la direction. FAUX serveur, vaches inventées.
   python3 tests/sante2_prelevements_playwright.py"""
from sante2_commun import Essai, att, iso, liste, vache, jour


def monde(prelev=()):
    return liste([vache('9886', attention=att('2 155 000 cellules, sans autre signe', 'a_prelever', tache='prelever')),
                  vache('9895', attention=att('Suspicion mammite · arrière gauche', 'a_examiner', maladie='mammite', quartier='ARG'))], perime={'oui': False}, prelevements=list(prelev))


def main():
    T = Essai('sante2_prelevements')
    recus = []

    def serveur_liste(d):
        l = []
        for r in recus:
            if r['action'] == 'sante.prelevement_noter':
                l += [{'id': r['id'] + q, 'animal': r['animal'], 'quartier': q, 'fait_le': r['fait_le'], 'qui': 'Elise', 'statut': 'fait'} for q in r['quartiers']]
            elif r['evenement'] == 'resultat':
                for x in l:
                    if x['id'] == r['id']:
                        x.update(statut='resultat', resultat=r['resultat'], germes=r['germes'], conduite=r['conduite'])
        return {'liste': l, 'rappels': []}
    rep = {'sante.prelevements': serveur_liste, 'sante.prelevement_noter': lambda d: recus.append(d) or {'enregistre': True}, 'sante.prelevement_suivre': lambda d: recus.append(d) or {'prelevement': {}}}
    c, p, m = T.ouvrir(monde(), reponses=rep)
    p.locator('.vache[data-n="9895"] [data-sa=prelever]').click(); p.wait_for_selector('.pl-form', timeout=10000); p.wait_for_timeout(500)
    T.note(p.locator('#pl-num').input_value() == '9895' and p.locator('[data-g=quartiers] [data-v=ARG]').get_attribute('aria-pressed') == 'true'
           and p.locator('[data-g=motif] [data-v=clinique]').get_attribute('aria-pressed') == 'true', 'depuis la carte : vache, quartier et motif déjà remplis')
    t = T.texte(p)
    T.note('AVANT de traire et AVANT tout traitement' in t and '9895 ARG 1' in t and '9895 ARG 2' in t, 'rappel de la procédure, et quoi écrire sur les pots')
    T.capture(p, 'prelevement_saisie'); T.capture(p, 'prelevement_saisie_entier', plein=True)
    p.locator('[data-enr]').click()
    T.note('gravité' in T.texte(p) and not recus, 'gravité demandée, rien n\'est parti')
    p.locator('[data-g=gravite] [data-v="2"]').click(); p.locator('[data-g=traite] [data-v=non]').click()
    p.locator('[data-enr]').click(); p.wait_for_selector('.pl-fait', timeout=10000); p.wait_for_timeout(500)
    d = recus[0]
    T.note(d['animal'] == '9895' and d['quartiers'] == ['ARG'] and d['gravite'] == '2' and d['traitement_commence'] == 'non' and d['pots'] == {'ARG': ['9895 ARG 1', '9895 ARG 2']}
           and d['id'] == d['_id'] and d['_ecriture'], '3 touchers : le prélèvement part, avec un id rejouable')
    T.note('En attente de résultat (1)' in T.texte(p), 'liste des prélèvements en attente')
    T.note(p.locator('[data-pl=resultat]').count() == 0, 'salarié : pas de saisie du résultat')
    # hors réseau
    p.evaluate("location.hash = 'm/vaches_voir'"); T.pret(p)
    p.locator('.vache[data-n="9886"] [data-sa=prelever]').click(); p.wait_for_selector('.pl-form'); p.wait_for_timeout(500)
    T.note(p.locator('[data-g=gravite] [data-v=sans_signe]').get_attribute('aria-pressed') == 'true' and p.locator('[data-g=motif] [data-v=cellules_1m]').get_attribute('aria-pressed') == 'true', 'carte « cellules » : motif et « sans signe » remplis')
    c.set_offline(True)
    for q in ('AVG', 'AVD'):
        p.locator(f'[data-g=quartiers] [data-v={q}]').click()
    p.locator('[data-g=traite] [data-v=non]').click(); p.locator('[data-enr]').click(); p.wait_for_timeout(1500)
    t = T.texte(p)
    garde = p.evaluate('window.ARVORIK.socle.file().then(l => l.map(x => x.action))')
    T.note('gardé sur le téléphone' in t and garde == ['sante.prelevement_noter'] and len(recus) == 1, f'hors réseau : gardé dans la file {garde}')
    T.note('pas encore parti' in t, 'il est montré « pas encore parti »')
    T.capture(p, 'prelevement_hors_reseau')
    c.set_offline(False); p.wait_for_timeout(2500)
    T.note(len(recus) == 2 and recus[1]['animal'] == '9886' and recus[1]['quartiers'] == ['AVG', 'AVD'], 'réseau revenu : parti tout seul, une fois')
    c.close()
    # résultat par Kevin
    c, p, m = T.ouvrir(monde([{'id': 'x1', 'animal': '9886', 'quartier': 'AVG', 'fait_le': iso(30), 'statut': 'fait'}]), qui='Kevin', reponses=rep)
    T.note('résultat attendu' in p.locator('.vache[data-n="9886"]').inner_text() and p.locator('.vache[data-n="9886"] [data-sa=prelever]').count() == 0, 'carte : « Prélevée le …, résultat attendu », pas de 2e bouton')
    p.evaluate("location.hash = 'm/prelevements'"); p.wait_for_selector('[data-pl=resultat]', timeout=10000)
    cible = p.locator('.pl-c', has_text='9895').first
    cible.locator('[data-pl=resultat]').click()
    cible.locator('[data-ok]').click()
    T.note('Touche le résultat' in cible.inner_text(), 'résultat obligatoire')
    cible.locator('[data-v=germe]').click(); cible.locator('[data-ok]').click()
    T.note('famille' in cible.inner_text().lower(), 'germe : famille choisie par la personne, obligatoire')
    cible.locator('#pl-fam').select_option('environnement'); cible.locator('#pl-germes').fill('germe inventé')
    T.capture(p, 'prelevement_resultat', sur='.pl-res')
    cible.locator('[data-ok]').click(); p.wait_for_selector('.pl-fait', timeout=10000); p.wait_for_timeout(500)
    r = recus[-1]
    T.note(r['evenement'] == 'resultat' and r['resultat'] == 'germe' and r['famille'] == 'environnement' and 'Germe trouvé' in T.texte(p), 'résultat envoyé et montré')
    T.note(not any(w in T.texte(p).lower() for w in ('ml ', 'antibiotique', 'seringue')), 'aucune dose ni médicament à l\'écran')
    T.large(p, 'prélèvements')
    c.close()
    T.fin()


main()
