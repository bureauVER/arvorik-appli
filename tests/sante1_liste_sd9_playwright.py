"""SD-9 : liste illisible ou absente = « on ne sait pas », jamais du vert ni « rien à voir » ; ce qui ne charge pas est nommé.
   python3 tests/sante1_liste_sd9_playwright.py"""
from sante1_liste_commun import PAS_RECUE, Test, jour, liste, vache

SIGNALE = {'sante.signales': {'signales': [{'id': 'S1', 'animal': '8850', 'categorie': 'vache', 'motifs': [], 'motifs_txt': 'Boite', 'remarque': '', 'prenom': 'Elise', 'heure': '07:05'}]}}


def main():
    T = Test('sante1_liste_sd9')

    def ouvrir(quoi, sante, **o):
        c, p, m = T.telephone(sante, heure='10:00', **o)
        t = T.texte(p); vert = T.vert(p); T.propre(p, quoi)
        return c, p, m, t, vert

    # 1. liste illisible, absente, sans réponse du serveur
    for quoi, sante, o in (('liste illisible', {'erreur': 'Liste santé illisible : essai'}, {}), ('liste absente', {}, {}), ('liste nulle', None, {}),
                           ('serveur en panne', None, {'pannes': ['jour']})):
        c, p, m, t, vert = ouvrir(quoi, sante, **o)
        T.note(p.locator('#v-module .alert.w', has_text=PAS_RECUE).count() == 1, f'{quoi} : « {PAS_RECUE} » en orange')
        T.note(vert == 0 and 'Aucun bovin' not in t and 'Rien à voir' not in t, f'{quoi} : ni vert, ni « Aucun bovin », ni « Rien à voir »')
        tt, cl = T.tuile(p)
        T.note(PAS_RECUE in tt and 'rien à voir' not in tt and 'a_faire' in cl, f'{quoi} : tuile orange « {tt} »')
        c.close()
    c, p, m, t, vert = ouvrir('liste illisible, un signalé', {'erreur': 'illisible'}, reponses=SIGNALE)
    T.note('8850' in t and PAS_RECUE in t, 'liste illisible : le bovin signalé reste affiché')
    tt, _ = T.tuile(p); T.note('1 bovin à voir · liste pas reçue' in tt, f'tuile : « {tt} »'); c.close()

    # 2. signalés, contrôles, veaux qui ne chargent pas
    for action, nom in (('sante.signales', 'Signalés'), ('sante.a_revoir', 'Contrôles'), ('veaux.niches', 'Veaux')):
        c, p, m, t, vert = ouvrir(nom, liste([], f'{jour()}T05:32:00'), pannes=[action])
        T.note(f'{nom} : pas chargés' in t and t.count('pas chargés') == 1, f'« {nom} : pas chargés »')
        T.note(vert == 0 and 'Aucun bovin' not in t, f'{nom} en panne, liste vide : pas de vert')
        tt, _ = T.tuile(p); T.note('rien à voir' not in tt and f'{nom} : pas chargés' in tt, f'tuile : « {tt} »')
        m['pannes'].clear(); T.rouvrir(p)
        T.note('pas chargés' not in T.texte(p) and T.vert(p) == 1, f'{nom} revenus : le message part, tout redevient normal'); c.close()

    # 2 bis. écran fermé pour la personne (S4) : ce n'est pas une panne, ni demandé ni écrit
    SANTE = ('sante.signales', 'sante.a_revoir')
    c, p, m, t, vert = ouvrir('chauffeur', liste([vache('8801')], f'{jour()}T05:32:00'), role='chauffeur')
    tt, _ = T.tuile(p)
    T.note('pas chargés' not in t and 'pas chargés' not in tt and '8801' in t and not [a for a in m['appels'] if a.get('action') in SANTE], f'chauffeur : pas d\'alerte « pas chargés » (tuile « {tt} »)')
    T.rouvrir(p); ACTES = "[...document.querySelectorAll('#v-module [data-act]')].map(x => x.dataset.act)"
    T.note(p.evaluate(ACTES) == ['note', 'autre'] and 'appelle Xavier ou Kevin' in t, f'chauffeur : aucun bouton qui répond « pas accès », qui appeler est écrit {p.evaluate(ACTES)}')
    T.note(p.evaluate("[...document.querySelectorAll('#v-module [data-act]')].every(x => x.getBoundingClientRect().height >= 44)"), 'chauffeur : boutons de 44 px au moins'); c.close()
    c, p, m, t, vert = ouvrir('salarié', liste([vache('8801')], f'{jour()}T05:32:00'))
    T.note(p.evaluate(ACTES) == ['signaler', 'diag', 'note', 'autre'], f'salarié : les boutons ne changent pas {p.evaluate(ACTES)}'); c.close()
    refus = lambda d: {'ok': False, 'erreur': "Tu n'as pas accès à cet écran. Demande à Kevin."}
    c, p, m, t, vert = ouvrir('refus de droit du serveur', liste([], f'{jour()}T05:32:00'), reponses={a: refus for a in SANTE})
    T.note('pas chargés' not in t, 'le serveur répond « pas accès » : pas d\'alerte non plus'); c.close()

    # 3. liste vide mais pas d'aujourd'hui, ou avec un mot du PC
    for quoi, s in (('vide, d\'hier', liste([], f'{jour(-1)}T05:30:00')), ('vide, mot du PC', liste([], f'{jour()}T05:32:00', probleme='Horizon pas ouvert.'))):
        c, p, m, t, vert = ouvrir(quoi, s)
        tt, _ = T.tuile(p)
        T.note(vert == 0 and 'Aucun bovin' not in t and 'rien à voir' not in tt, f'{quoi} : pas de vert, tuile « {tt} »'); c.close()

    # 4. le cas normal ne change pas
    c, p, m, t, vert = ouvrir('tout va bien, liste vide', liste([], f'{jour()}T05:32:00'))
    T.note(vert == 1 and 'Aucun bovin à consulter.' in t and p.locator('#v-module .alert.w').count() == 0, 'liste du jour vide et tout chargé : vert « Aucun bovin à consulter. »')
    tt, _ = T.tuile(p); T.note('rien à voir' in tt, f'tuile : « {tt} »'); c.close()
    c, p, m, t, vert = ouvrir('tout va bien, 2 vaches', liste([vache('8801'), vache('8802')], f'{jour()}T05:32:00'))
    T.note('2 à voir.' in t and p.locator('#v-module .alert.w').count() == 0, 'liste du jour : 2 à voir, aucun avertissement')
    tt, cl = T.tuile(p); T.note('2 bovins à voir' in tt and '·' not in tt and 'alerte' in cl, f'tuile : « {tt} »'); c.close()
    T.fin()


if __name__ == '__main__':
    main()
