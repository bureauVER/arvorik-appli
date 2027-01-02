"""Santé 2 sur la 0.7.3 : l'écran Santé est fermé pour un chauffeur. Dans les groupes neufs, aucun bouton ne mène à un écran fermé ;
   qui appeler est écrit, et la note marche. Vaches INVENTÉES. python3 tests/sante2_chauffeur_playwright.py"""
from sante2_commun import Essai
from sante2_blocs_playwright import monde

BOUTONS = "[...document.querySelectorAll('#v-module .vache [data-sa], #v-module .vache [data-act]')].map(x => x.dataset.sa || x.dataset.act)"


def main():
    T = Essai('sante2_chauffeur')
    c, p, m = T.ouvrir(monde(), qui='Paul', role='chauffeur')
    b = p.evaluate(BOUTONS)
    T.note(set(b) == {'note', 'autre'}, f'chauffeur : seulement « Note » et « Autre » sur les cartes {sorted(set(b))}')
    T.note(p.locator('.sa-c').count() == 4 and p.locator('.sa-c .bv-appel').count() == 4, 'chaque carte des groupes neufs dit qui appeler')
    T.note(not [a for a in m['appels'] if str(a.get('action')).startswith('sante.')], 'aucune action réservée à la santé demandée au serveur')
    p.evaluate("location.hash = 'accueil'"); p.wait_for_timeout(600)
    T.note(p.locator('[data-aller="prelevements"], [data-aller="sante_alertes"]').count() == 0 and p.locator('[data-aller="vaches_voir"]').count() > 0, 'pas de tuile « Prélèvements » : le serveur la refuserait')
    T.rouvrir(p); p.locator('.vache[data-n="9865"] [data-sa=note]').click()
    T.note(p.locator('.vache[data-n="9865"] textarea').count() == 1, 'la note marche sur une vache à pousser')
    T.large(p, 'chauffeur'); c.close()
    c, p, m = T.ouvrir(monde())
    b = p.evaluate(BOUTONS)
    T.note(b.count('diag') >= 4 and 'prelever' in b, 'salarié : les boutons ne changent pas')
    T.large(p, 'salarié'); c.close()
    T.fin()


if __name__ == '__main__':
    main()
