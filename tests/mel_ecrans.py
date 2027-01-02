"""0.7.4 – l'écran Mélangeuse par les vrais touchers, pour les essais navigateur.
Les 4 gros boutons (tout le monde) ; « Contrôle » et ses pages (Kevin). `p` : une page Playwright ; aucune fonction n'appelle le code de l'appli
pour changer de page à la place du doigt (seule l'entrée dans l'écran, quand il n'est pas ouvert, passe par son adresse #m/melangeuse)."""
import re

PAGE_BOUTONS = '[data-page="boutons"] .mg-b4'


def _lisse(t):
    return re.sub(r'[\s  ]+', ' ', t).strip()


def _page(p):
    z = p.locator('[data-page]:has(.mg-corps)')
    return z.first.get_attribute('data-page') if z.count() and z.first.is_visible() else None


def _entrer(p):
    """l'écran Mélangeuse n'est pas ouvert : onglet de la démo des essais, sinon l'adresse"""
    onglet = p.locator('.t-barre [data-v=melangeuse]')
    if onglet.count() and onglet.is_visible():
        onglet.click()
    else:
        p.evaluate("() => { if (location.hash === '#m/melangeuse') location.hash = '#accueil'; setTimeout(() => { location.hash = '#m/melangeuse'; }, 0); }")
    p.locator('[data-page]:has(.mg-corps)').first.wait_for()


def boutons(p):
    """ouvre (ou attend) la page des 4 boutons, depuis n'importe quelle page de la mélangeuse"""
    if _page(p) is None:
        _entrer(p)
    for _ in range(8):
        page = _page(p)
        if page == 'boutons':
            break
        suite = None
        for sel in ('#mg-suiv', '#mg-retour-page', '#mg-reduire', '#mg-retour'):
            l = p.locator(sel)
            if l.count() and l.first.is_visible():
                suite = l.first
                break
        if suite is None:
            p.wait_for_timeout(150)          # page en train de se dessiner
        else:
            suite.click()
    p.locator(PAGE_BOUTONS).first.wait_for()


def bouton(p, cle=None):
    """le gros bouton d'une tournée (le premier « à faire » par défaut)"""
    return p.locator(f'.mg-b4[data-b4="{cle}"]' if cle else '.mg-b4[data-etat="a_faire"]').first


def charger(p, cle=None, accepter=False):
    """touche le gros bouton ; accepter : répond « Oui » à la question (déjà faite, commencée ailleurs, ration refusée)"""
    boutons(p)
    bouton(p, cle).click()
    if accepter:
        p.locator('#mg-q-oui').click()


def etat(p, cle):
    """(data-etat, texte du bouton)"""
    boutons(p)
    b = bouton(p, cle)
    return b.get_attribute('data-etat'), _lisse(b.inner_text())


def controle(p):
    """Kevin : la liste « Contrôle »"""
    if _page(p) != 'controle':
        boutons(p)
        p.locator('#mg-controle').click()
    p.locator('[data-page="controle"] [data-c]').first.wait_for()


def _ligne(p, cle):
    controle(p)
    p.locator(f'[data-c="{cle}"]').click()


def detail(p, tournee=None):
    """Kevin : « Détail du jour » (l'ancienne page Chargement) ; tournee : la puce à toucher"""
    if _page(p) != 'detail':
        _ligne(p, 'detail')
    p.locator('[data-page="detail"] .mg-corps > *').first.wait_for()
    if tournee:
        p.locator(f'.mg-puce[data-t="{tournee}"]').click()


def avant(p):
    _ligne(p, 'avant')
    p.locator('[data-page="avant"]').first.wait_for()


def commande(p):
    _ligne(p, 'commande')
    p.locator('[data-page="commande"]').first.wait_for()


def valider(p):
    _ligne(p, 'valider')
    p.locator('[data-page="valider"]').first.wait_for()


def terminer(p):
    """« Terminé ». Depuis la 0.7.3, dans la minute qui suit le début de la distribution l'appli demande « C'est vraiment fini ? » : on répond Oui."""
    p.click('#mg-fin')
    q = p.locator('#mg-finoui')
    if q.count():
        q.click()


def guide(p):
    """les étapes guidées de la prépa (0.7.3 : « Vaches servies », « C'est ajouté », box), jusqu'à « Terminé » ; sans prépa : rien"""
    for _ in range(12):
        if p.locator('#mg-fin').count():
            return
        for sel in ('#mg-servi', '#mg-ajoute', '#mg-passer', '#mg-boxfait'):
            if p.locator(sel).count():
                p.click(sel)
                break
        else:
            return
