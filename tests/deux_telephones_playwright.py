"""Refonte V2 – DEUX TÉLÉPHONES SUR LA MÊME MÉLANGEUSE : le 2e le voit avant de pouvoir charger, chauffeur du jour choisi ou pas, sans jamais être bloqué.
   Même banc que lot2_bout_en_bout (vrai téléphone, vrai code du serveur, tout inventé).
   CHROME=/opt/pw-browsers/chromium python3 tests/deux_telephones_playwright.py [dossier des captures]"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lot2_bout_en_bout_playwright as L
from lot2_bout_en_bout_playwright import LEA, TOM, note, rond

DEJA = r'Déjà commencée par Léa à \d+ h \d\d\.'


def ouvrir(M, s, cle):
    t = M.tel(s, cle); t.p.evaluate("location.hash = 'm/melangeuse'"); t.p.wait_for_selector('#mg-go'); t.p.wait_for_timeout(500); return t


def commencee(M):
    """aucun chauffeur du jour choisi : Léa pèse, Tom ouvre la page ensuite"""
    s = M.serveur(); l = ouvrir(M, s, LEA); note(l.p.locator('#mg-deja').count() == 0, 'personne d\'autre : aucun avis'); l.touchers(); l.p.click('#mg-go'); l.p.wait_for_selector('.mg-mode .mg-liste')
    note(l.p.evaluate('window.__t') == 1, 'qui charge seul : un seul toucher pour démarrer, comme avant')
    l.photo(rond(l.ch()['t']['lignes'][0]['cible'])); l.pesees(1); l.attendre(lambda: len(s.feuille('Chargements')) == 1); note(not s.plan(TOM).get('prete'), 'aucun chauffeur du jour choisi')
    t = ouvrir(M, s, TOM); note(t.p.locator('#mg-deja').count() == 1 and re.search(DEJA, t.txt('#mg-deja')) and t.txt('#mg-go') == 'Je charge quand même' and t.ch() is None, f"Tom le voit avant de charger : {t.txt('#mg-deja')!r}, bouton {t.txt('#mg-go')!r}")
    t.image('deja'); t.forme('page de Tom'); t.p.click('#mg-go'); t.p.wait_for_selector('.mg-mode .mg-liste'); note(bool(t.ch()), '« Je charge quand même » : un toucher, jamais bloqué'); note(not l.err + t.err, f'aucune erreur {(l.err + t.err)[:2]}')


def page_deja_ouverte(M):
    """la page de Tom est ouverte AVANT la 1re pesée de Léa"""
    s = M.serveur(); t = ouvrir(M, s, TOM); l = ouvrir(M, s, LEA); l.p.click('#mg-go'); l.p.wait_for_selector('.mg-mode .mg-liste'); l.photo(rond(l.ch()['t']['lignes'][0]['cible'])); l.pesees(1); l.attendre(lambda: len(s.feuille('Chargements')) == 1)
    t.p.click('#mg-go'); t.p.wait_for_selector('#mg-deja'); note(t.ch() is None and re.search(DEJA, t.txt('#mg-deja')), f"touché sur une page d'avant : la page revient et le dit, avant toute photo ({t.txt('#mg-deja')!r})")
    t.p.click('#mg-go'); t.p.wait_for_selector('.mg-mode .mg-liste'); t.p.wait_for_timeout(1500); note(bool(t.ch()), '« Je charge quand même » : le chargement reste'); note(not l.err + t.err, f'aucune erreur {(l.err + t.err)[:2]}')


if __name__ == '__main__': L.main((commencee, page_deja_ouverte))
