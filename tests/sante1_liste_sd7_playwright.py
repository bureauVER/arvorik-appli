"""SD-7 : la date et l'heure de la liste toujours en haut ; orange dès qu'elle n'est pas d'aujourd'hui ; plus de « sont à jour »
   jamais vérifié ; le mot du PC (« probleme ») s'affiche.
   python3 tests/sante1_liste_sd7_playwright.py"""
from sante1_liste_commun import Test, jour, liste, vache


def main():
    T = Test('sante1_liste_sd7')
    V = [vache('8801')]
    orange = lambda p, t: p.locator('#v-module .alert.w', has_text=t).count() == 1

    def cas(quoi, quand, attendu, est_orange, heure='10:00', **plus):
        c, p, _ = T.telephone(liste(V, quand, **plus), heure=heure)
        t = T.texte(p)
        T.note(attendu in t and orange(p, attendu) == est_orange, f'{quoi} : « {attendu} »{" en orange" if est_orange else ""}')
        T.note(p.locator('#bv-date').count() == 1 and p.locator('#bv-date').bounding_box()['y'] < 250, f'{quoi} : en haut de l\'écran')
        T.note('sont à jour' not in t, f'{quoi} : ne dit pas « sont à jour »')
        T.propre(p, quoi)
        return c, p, t

    c, p, t = cas('liste du matin', f'{jour()}T05:32:00', 'Horizon lu à 5 h 32', False)
    T.note('mot du PC' not in t, 'sans mot du PC : rien d\'écrit')
    # l'écran reste ouvert et passe minuit
    T.horloge(p, '06:00', 1); p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(900)
    T.note('Horizon lu hier à 5 h 32' in T.texte(p), 'écran resté ouvert jusqu\'au lendemain : la date passe à « HIER » toute seule')
    c.close()
    cas('liste de 13 h', f'{jour()}T13:05:00', 'Horizon lu à 13 h 05', False, heure='15:00')[0].close()
    # hier 5 h 30, lu à 10 h : 28 h 30, l'ancien seuil de 30 h ne disait rien
    cas('liste d\'hier', f'{jour(-1)}T05:30:00', 'Horizon lu hier à 5 h 30', True)[0].close()
    cas('liste d\'hier soir', f'{jour(-1)}T23:50:00', 'Horizon lu hier à 23 h 50', True, heure='00:20')[0].close()
    cas('liste vieille', f'{jour(-3)}T05:30:00', f'Horizon lu le {jour(-3):%d/%m} à 5 h 30 (il y a 3 jours)', True)[0].close()
    cas('date abîmée', 'pas une date', 'Liste sans date', True)[0].close()
    c, p, t = cas('mot du PC', f'{jour()}T05:32:00', 'Horizon lu à 5 h 32', False, probleme='Robot 9 <b>pas lu</b> ce matin.')
    T.note('Le mot du PC : Robot 9 <b>pas lu</b> ce matin.' in t, 'le mot du PC est affiché tel quel'); c.close()
    T.fin()


if __name__ == '__main__':
    main()
