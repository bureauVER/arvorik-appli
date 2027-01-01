"""V2-C-b03 – comportements du train AB gardés dans la refonte, côté téléphone. 390 × 844, VRAIS .gs sur les faux services Google,
   personnes et ration INVENTÉES. Bancs repris de lot2_bout_en_bout_playwright.py et de preparer_playwright.py.
   CHROME=/opt/pw-browsers/chromium python3 tests/gardes_train_ab_playwright.py        SEULEMENT=heures,carte pour une partie
   heures   : le chauffeur a ouvert « Chargement », Kevin ajoute 2 h (puis −4 h, puis retour à 0) : nouveau poids, jamais d'« Aperçu »,
              « Préparer » part au nouveau poids, le réglage de Kevin reste au serveur.
   carte    : Kevin change moins de 20 s après la carte : « Commencer » ouvre la page, le dit, rien ne démarre, « Préparer » part au nouveau poids.
   preparer : écran « Préparer » de Kevin, un nombre de vaches tapé sans « OK » : la mélangeuse ne part pas, et l'écran le dit.
   modifier : la même chose sous « Modifier » sur « Chargement » (ouvert par le menu, puis par la carte « prête »)."""
import os, re, sys, tempfile, time, traceback, pathlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lot2_bout_en_bout_playwright as L
import preparer_playwright as P
from test_socle import serveur
from playwright.sync_api import sync_playwright

ok, ko = [], []
ATTENTE_PLAN = 90000   # avec des heures en moins, le faux serveur met 15 s et plus à rendre le plan (pareil avec le serveur en ligne)
def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True); return c


# tout ce que « Chargement » a montré, même un instant : [total prévu, phrase « Aperçu » s'il y en a une]
ESPION = """() => { window.__vu = []; const voir = () => { const k = document.querySelector('.mg-plan .mg-kv b'); if (!k) return;
  const a = [...document.querySelectorAll('.mg-note')].map(x => x.textContent).find(t => t.startsWith('Aperçu')) || '';
  const v = [k.textContent.replace(/[^0-9]/g, ''), a]; if (JSON.stringify(v) !== JSON.stringify(window.__vu[window.__vu.length - 1])) window.__vu.push(v); };
  new MutationObserver(voir).observe(document.body, {childList: true, subtree: true, characterData: true}); voir(); }"""


def total(plan): return round(sum(x['cible'] for x in plan['tournees'][0]['lignes']))
def ecran(t): return int(re.sub(r'\D', '', t.txt('.mg-plan .mg-kv b')) or 0)
def apercus(t): return [a for _, a in t.p.evaluate('window.__vu') if a]
def charge(t): c = t.ch(); return None if c is None else round(sum(x['cible'] for x in c['t']['lignes']) * (c.get('facteur') or 1))


def ouvrir_chargement(M, s):
    t = M.tel(s, L.LEA); t.aller('m/melangeuse'); t.p.wait_for_selector('#mg-go'); t.p.wait_for_timeout(600); return t


def revenir(t, plus):
    """le chauffeur va ailleurs puis revient, sans recharger l'appli, plus de 20 s après (la lecture gardée est passée)"""
    t.p.evaluate("location.hash = 'm/messages'"); t.p.wait_for_timeout(500); t.p.evaluate(f'window.__plus = {plus}'); t.p.evaluate(ESPION.replace('voir(); }', '}'))
    t.p.evaluate("location.hash = 'm/melangeuse'"); t.p.wait_for_selector('#mg-go')


def heures(M):
    s = M.serveur(); s.appel(L.KEVIN, 'melangeuse.chauffeur', prenom='Léa'); a = total(s.plan())
    t = ouvrir_chargement(M, s); note(ecran(t) == a, f'au départ : {ecran(t)} kg à l\'écran, {a} au serveur')
    avant, plus = a, 0
    for quoi, h in (('Kevin ajoute 2 h', 2), ('puis −4 h (−2 h en tout)', -2), ('puis retour à 0', 'auto')):
        r = s.appel(L.KEVIN, 'melangeuse.vljour', ajustH=h); P2 = s.plan(); n = total(P2); plus += 60000
        note(r['ok'] and abs(n - avant) > 100, f'{quoi} : le serveur passe de {avant} à {n} kg')
        revenir(t, plus); t.attendre(lambda: ecran(t) == n, ATTENTE_PLAN); t.p.wait_for_timeout(1500); vu = t.p.evaluate('window.__vu')
        note(ecran(t) == n, f'{quoi} : le chauffeur revient, {ecran(t)} kg à l\'écran (attendu {n})')
        note(not apercus(t), f'{quoi} : jamais d\'« Aperçu », même un instant ({apercus(t)[:1]})')
        note(all(x in (str(avant), str(n)) for x, _ in vu), f'{quoi} : que l\'ancien ou le nouveau poids à l\'écran ({[x for x, _ in vu]})')
        avant = n
    # « Préparer » avec des heures ajoutées : part au nouveau poids, le réglage reste
    for h in (2, -2):
        s = M.serveur(); s.appel(L.KEVIN, 'melangeuse.chauffeur', prenom='Léa'); t = ouvrir_chargement(M, s)
        s.appel(L.KEVIN, 'melangeuse.vljour', ajustH=h); n = total(s.plan()); revenir(t, 60000); t.attendre(lambda: ecran(t) == n, ATTENTE_PLAN); t.p.wait_for_timeout(500)
        t.p.click('#mg-go'); t.p.wait_for_selector('.mg-mode .mg-liste'); t.p.wait_for_timeout(1200)
        note(abs((charge(t) or 0) - n) <= 5, f'{h:+} h : « Préparer » part à {charge(t)} kg (attendu {n})')
        note(s.plan()['vl']['ajustH'] == h and not t.de('vljour'), f"{h:+} h : ajustH vaut toujours {s.plan()['vl']['ajustH']} au serveur, le téléphone du chauffeur n'y a pas touché ({len(t.de('vljour'))} envoi)")
        note(not t.err, f'aucune erreur de page {t.err[:2]}')


def carte(M):
    s = M.serveur(); s.appel(L.KEVIN, 'melangeuse.chauffeur', prenom='Léa')
    s.appel(L.LEA, 'refus.enregistrer', id='R1', lot='VL_BREHAND', kgRestant=100, resteMin=30, chauffe='non', cas=1, consigne='x')
    t = M.tel(s, L.LEA); t.aller('messages'); a = total(s.plan()); c = t.carte(); vu = time.time(); note(L.mille(a) + ' kg' in c, f'la carte montre {a} kg')
    s.appel(L.KEVIN, 'melangeuse.vljour', ajustH=2); n = total(s.plan()); t.p.click('#preteOuvrir'); d = time.time() - vu
    t.attendre(lambda: t.p.locator('#mg-avis').count() == 1); avis = t.txt('#mg-avis') if t.p.locator('#mg-avis').count() else ''
    note(d < 20 and abs(n - a) > a * 0.01, f'Kevin change {d:.1f} s après la carte : {a} → {n} kg')
    note('Le plan vient de changer :' in avis and f'{L.mille(n)} kg au lieu de {L.mille(a)} kg' in avis, f'« Commencer » : la page le dit : {avis!r}')
    t.p.wait_for_timeout(1500); note(t.ch() is None and t.p.locator('#mg-go').count() == 1, 'rien ne démarre')
    note(ecran(t) == n, f'la page montre le nouveau poids ({ecran(t)} kg)')
    t.p.click('#mg-go'); t.p.wait_for_selector('.mg-mode .mg-liste'); t.p.wait_for_timeout(1200)
    note(abs((charge(t) or 0) - n) <= 5 and s.plan()['vl']['ajustH'] == 2, f"« Préparer » part à {charge(t)} kg (attendu {n}), ajustH = {s.plan()['vl']['ajustH']}")
    note(not t.err, f'aucune erreur de page {t.err[:2]}')


def preparer(M):
    for code, n in (('VL_BREHAND', 160), ('BOX3', 7)):
        s = M.serveur_p(); t = M.tel_p(s); t.direct(); t.mettre('total', 9000)
        z = f'.pp [data-lot="{code}"]'; t.p.click(f'{z} [data-f="effmod"]'); t.p.fill(f'{z} input', str(n)); t.p.wait_for_timeout(1500)
        t.p.click('.pp [data-f="envoyer"]'); t.p.wait_for_timeout(1500); x = t.texte('.pp')
        note(not t.commandes() and not [d for d in t.appels if d.get('action') == 'melangeuse.commander'], f'« Préparer », {code} tapé sans OK : la mélangeuse ne part pas ({len(t.commandes())} commande)')
        note('touche d\'abord OK' in x, f'{code} : et l\'écran le dit ({re.findall(r"[^.]*touche d.abord OK[^.]*", x)[:1]})')
        note(t.p.input_value(f'{z} input') == str(n) if t.p.locator(f'{z} input').count() else False, f'{code} : le nombre tapé est toujours là')
        note(not t.err, f'aucune erreur de page {t.err[:2]}')


def essai_sans_ok(t, s, quoi):
    """sur « Chargement » : « Modifier » le nombre de vaches, ne pas toucher OK, toucher « Préparer »"""
    z = '#mg-depart [data-lot="VL_BREHAND"]'; t.p.wait_for_selector(f'{z} [data-f="effmod"]'); t.p.wait_for_timeout(500)
    t.p.click(f'{z} [data-f="effmod"]'); t.p.fill(f'{z} input', '163'); t.p.wait_for_timeout(2500)
    note(t.p.locator(f'{z} input').count() == 1 and t.p.input_value(f'{z} input') == '163', f'{quoi} : le nombre tapé reste à l\'écran')
    t.p.click('#mg-go'); t.p.wait_for_timeout(1500)
    x = L.lisse(t.p.inner_text('body'))
    note(t.ch() is None, f'{quoi} : la mélangeuse ne part pas')
    note('touche d\'abord OK' in x, f'{quoi} : et l\'écran le dit ({re.findall(r"[^.]*touche d.abord OK[^.]*", x)[:1]})')


def modifier(M):
    s = M.serveur(); s.appel(L.KEVIN, 'melangeuse.chauffeur', prenom='Léa'); t = ouvrir_chargement(M, s); essai_sans_ok(t, s, '« Modifier »')
    note(not t.err, f'aucune erreur de page {t.err[:2]}')
    s = M.serveur(); s.appel(L.KEVIN, 'melangeuse.chauffeur', prenom='Léa')
    s.appel(L.LEA, 'refus.enregistrer', id='R1', lot='VL_BREHAND', kgRestant=100, resteMin=30, chauffe='non', cas=1, consigne='x')
    t = M.tel(s, L.LEA); t.aller('messages'); t.carte(); t.p.click('#preteOuvrir'); essai_sans_ok(t, s, 'par la carte « prête »')
    note(not t.err, f'aucune erreur de page {t.err[:2]}')


class Monde(L.Monde):
    """les deux bancs ensemble : serveur et téléphone de « lot 2 », et ceux de « Préparer » (serveur_p, tel_p)"""
    def __init__(self, nav, url, url_p): super().__init__(nav, url, url, None); self.url_p, self.pp = url_p, P.Monde(nav, url_p)
    def serveur_p(self): return self.pp.serveur()
    def tel_p(self, s): return self.pp.tel(s)
    def fermer(self): super().fermer(); self.pp.fermer()


def main():
    srv = serveur(); url = f'http://127.0.0.1:{srv.server_address[1]}/'; choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (heures, carte, preparer, modifier):
            if choix and f.__name__ not in choix: continue
            print('---', f.__name__, flush=True); M = Monde(nav, url, url)
            try: f(M)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
            M.fermer()
        nav.close()
    srv.shutdown(); print(f'gardes_train_ab_playwright : {len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
