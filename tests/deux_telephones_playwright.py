"""Refonte V2 – DEUX TÉLÉPHONES SUR LA MÊME MÉLANGEUSE : le 2e le voit avant de pouvoir charger, chauffeur du jour choisi ou pas, sans jamais être bloqué.
   Même banc que lot2_bout_en_bout (vrai téléphone, vrai code du serveur, tout inventé).
   CHROME=/opt/pw-browsers/chromium python3 tests/deux_telephones_playwright.py [dossier des captures]
   0.7.4 : le gros bouton dit « Commencée par Léa à … » ; le toucher pose la question « Tu la charges quand même ? » (avant : un avis et « Je charge quand même »)."""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lot2_bout_en_bout_playwright as L
import mel_ecrans as mel
from lot2_bout_en_bout_playwright import LEA, TOM, note, rond

DEJA = r'Commencée par Léa à \d+ h \d\d'
QUESTION = r'déjà commencée par Léa à \d+ h \d\d\. Tu la charges quand même \?'
VL = '.mg-b4[data-b4^="VL"]'


def ouvrir(M, s, cle):
    t = M.tel(s, cle); t.p.evaluate("location.hash = 'm/melangeuse'"); t.p.wait_for_selector(VL); t.p.wait_for_timeout(500); return t


def commencee(M):
    """aucun chauffeur du jour choisi : Léa pèse, Tom ouvre la page ensuite"""
    s = M.serveur(); l = ouvrir(M, s, LEA); note(l.p.locator(VL).first.get_attribute('data-etat') == 'a_faire', 'personne d\'autre : aucun avis'); l.touchers(); l.p.locator(VL).first.click(); l.p.wait_for_selector('.mg-mode .mg-liste')
    note(l.p.evaluate('window.__t') == 1, 'qui charge seul : un seul toucher pour démarrer, comme avant')
    l.photo(rond(l.ch()['t']['lignes'][0]['cible'])); l.pesees(1); l.attendre(lambda: len(s.feuille('Chargements')) == 1); note(not s.plan(TOM).get('prete'), 'aucun chauffeur du jour choisi')
    t = ouvrir(M, s, TOM); b = t.p.locator(VL).first; note(b.get_attribute('data-etat') == 'commencee' and re.search(DEJA, t.txt(VL)) and t.ch() is None, f"Tom le voit avant de charger : {t.txt(VL)!r}")
    t.image('deja'); t.forme('page de Tom'); b.click(); t.p.wait_for_selector('#mg-question'); note(re.search(QUESTION, t.txt('#mg-question')) and t.ch() is None, f"le toucher demande d'abord : {t.txt('#mg-question')!r}")
    t.p.click('#mg-q-oui'); t.p.wait_for_selector('.mg-mode .mg-liste'); note(bool(t.ch()), '« Oui » : un toucher, jamais bloqué'); note(not l.err + t.err, f'aucune erreur {(l.err + t.err)[:2]}')


def page_deja_ouverte(M):
    """la page de Tom est ouverte AVANT la 1re pesée de Léa"""
    s = M.serveur(); t = ouvrir(M, s, TOM); l = ouvrir(M, s, LEA); l.p.locator(VL).first.click(); l.p.wait_for_selector('.mg-mode .mg-liste'); l.photo(rond(l.ch()['t']['lignes'][0]['cible'])); l.pesees(1); l.attendre(lambda: len(s.feuille('Chargements')) == 1)
    t.p.locator(VL).first.click(); t.p.wait_for_selector('#mg-question'); note(t.ch() is None and re.search(QUESTION, t.txt('#mg-question')), f"touché sur une page d'avant : la page revient et le dit, avant toute photo ({t.txt('#mg-question')!r})")
    t.p.click('#mg-q-oui'); t.p.wait_for_selector('.mg-mode .mg-liste'); t.p.wait_for_timeout(1500); note(bool(t.ch()), '« Oui » : le chargement reste'); note(not l.err + t.err, f'aucune erreur {(l.err + t.err)[:2]}')


if __name__ == '__main__': L.main((commencee, page_deja_ouverte))
