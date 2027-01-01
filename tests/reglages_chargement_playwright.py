"""L1-04 – Administration › Réglages : « Chargement : consignes et écarts ». 390 × 844, VRAIS .gs sur les faux services Google.
   Attentes : tableau des décisions de Kevin du 01/01/2027 et contrat du lot 1 (§ 1, 6, 7, 10).
   CHROME=/opt/pw-browsers/chromium python3 tests/reglages_chargement_playwright.py [dossier des captures]
   Avant la fusion avec le moteur « chargement » : DOUBLURE=<fichier .js hors du dépôt> l'ajoute à calculs/moteur.js."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import preparer_playwright as P
from playwright.sync_api import sync_playwright

note, KEVIN, XAVIER, LEA = P.note, P.KEVIN, P.XAVIER, P.LEA
CLE = 'melangeuse.consignes_chargement'
DEPART = {'foin': ['Programme 1 · mélanger ON', '15', '25'], 'orge': ['Programme 2 · mélanger ON', '20', '20'], 'mineral': ['Mélanger OFF', '20', '2'],
          'herbe': ['Programme 1 · mélanger ON', '100', '100'], 'soja': ['Programme 2 · mélanger ON', '20', '20'], 'mais': ['Programme 1 · mélanger ON', '150', '150']}
NOMS = ['Foin broyé', 'Orge-farine de maïs', 'Minéral', 'Herbe silo 2', 'Dual Soy', 'Maïs (silo 4, Plémy)']


def ouvrir(t):
    t.ouvrir('admin'); t.p.click('#adminOnglets [data-a=reglages]'); t.p.wait_for_selector('.adm-reg'); t.p.wait_for_timeout(500)
def lignes(t):
    return t.p.evaluate("Object.fromEntries([...document.querySelectorAll('.rgch fieldset')].map(f => [f.dataset.id, [...f.querySelectorAll('input')].map(i => i.value)]))")
def case(t, i, k): return t.p.locator(f'.rgch fieldset[data-id="{i}"] ' + ('[data-consigne]' if k == 'consigne' else f'[data-n="{k}"]'))
def garder(t): t.p.click('.rgch [data-f="garder"]'); t.p.wait_for_timeout(700)
def etat(t): return P.lisse(t.p.inner_text('.rgch-etat'))
def ecritures(t): return [d for d in t.appels if d.get('action') == 'socle.reglage_ecrire']
def garde(s):
    l = [r for r in s.feuille('Reglages') if CLE in r.values()]
    return json.loads(next(v for v in l[-1].values() if str(v).startswith('{'))) if l else None


def carte(M):
    s = M.serveur(); t = M.tel(s); ouvrir(t)
    if not note(t.p.locator('.rgch').count() == 1, 'Kevin : la carte « Chargement : consignes et écarts » est là'): return
    note(t.p.evaluate("document.querySelector('#adminCorps').firstElementChild.querySelector('.rgch') !== null"), 'en haut des réglages')
    noms = [P.lisse(x) for x in t.p.locator('.rgch legend').all_inner_texts()]
    note(noms == NOMS and lignes(t) == DEPART, f'6 lignes déjà remplies sans rien taper {noms} {lignes(t)}')
    note(t.p.input_value('.rgch [data-n="retourKg"]') == '50' and t.p.is_checked('.rgch [data-baisse]'), 'retour à partir de 50 kg ; « baisser le reste » cochée')
    x = t.texte('.rgch'); note('En trop (%)' in x and 'Renvoyer le chauffeur à partir de' in x and 'Baisser le reste même quand l\'écart est accepté' in x, 'titres des cases')
    note(t.p.locator(f'.adm-reg[data-cle="{CLE}"]').count() == 0, 'la clé brute n\'est pas dans la liste')
    note(not ecritures(t), 'ouvrir n\'écrit rien')
    t.forme('carte', '.rgch'); h = t.p.locator('.rgch-case').bounding_box()['height']; note(h >= 44, f'case à cocher : zone de {h:.0f} px')
    t.photo('reglages_chargement.png', '.rgch')
    case(t, 'orge', 'plus').fill('25'); case(t, 'mineral', 'plusPct').fill('2,5'); garder(t)
    note(etat(t) == 'Enregistré. Compte pour la prochaine mélangeuse.', f'message : {etat(t)!r}')
    v = garde(s) or {}; a = {x['id']: x for x in v.get('aliments', [])}
    note(a.get('orge', {}).get('plus') == 25 and a.get('mineral', {}).get('plusPct') == 2.5 and v.get('retourKg') == 50 and v.get('baisseDansEcart') is True and 'partMaxPct' not in v, f'base : {v}')
    ouvrir(t); attendu = {**DEPART, 'orge': ['Programme 2 · mélanger ON', '20', '25'], 'mineral': ['Mélanger OFF', '20', '2,5']}
    note(lignes(t) == attendu, f'rechargé : orge 25, minéral 2,5, le reste n\'a pas bougé {lignes(t)}')
    # valeurs de départ : remplit, n'enregistre pas
    n = len(ecritures(t)); t.p.click('.rgch [data-f="depart"]'); t.p.wait_for_timeout(400)
    note(lignes(t) == DEPART and len(ecritures(t)) == n and garde(s) == v, '« Remettre les valeurs de départ » : écran rempli, rien enregistré')
    # consigne vide, case décochée
    case(t, 'soja', 'consigne').fill(''); t.p.uncheck('.rgch [data-baisse]'); garder(t); w = garde(s)
    note(w['baisseDansEcart'] is False and {x['id']: x for x in w['aliments']}['soja']['consigne'] == '', f'consigne vide et case décochée gardées {w}')
    ouvrir(t); note(case(t, 'soja', 'consigne').input_value() == '' and not t.p.is_checked('.rgch [data-baisse]'), 'rechargé : toujours vide et décochée')
    M.erreurs()


def refus(M):
    s = M.serveur(); t = M.tel(s); ouvrir(t)
    for i, k, v in (('orge', 'plus', 'abc'), ('orge', 'moins', ''), ('mineral', 'plusPct', '21'), ('mais', 'plus', '2001'), ('foin', 'moins', '-5')):
        t.p.click('.rgch [data-f="depart"]'); case(t, i, k).fill(v); garder(t)
        note('rgch-faux' in (case(t, i, k).get_attribute('class') or '') and etat(t).startswith('Pas enregistré') and not ecritures(t) and t.p.locator('.rgch-faux').count() == 1, f'{i} {k} = {v!r} : case en rouge, rien envoyé ({etat(t)})')
    t.p.fill('.rgch [data-n="retourKg"]', '1001'); t.p.click('.rgch [data-f="garder"]'); note(not ecritures(t), 'retour à 1001 kg : rien envoyé')
    # pas de réseau
    t.p.click('.rgch [data-f="depart"]'); case(t, 'orge', 'plus').fill('30'); t.coupe = True; garder(t)
    note(etat(t).startswith('Pas enregistré') and case(t, 'orge', 'plus').input_value() == '30' and garde(s) is None, f'sans réseau : {etat(t)!r}, la case reste à 30')
    t.coupe = False; t.viderFile(); note(garde(s) is None, 'rien n\'a été mis en file d\'envoi')
    garder(t); note(etat(t).startswith('Enregistré') and garde(s) is not None, 'réseau revenu : un toucher, enregistré')
    M.erreurs()


def codes_et_droits(M):
    s = M.serveur(); t = M.tel(s); t.ouvrir('accueil')
    valeur = json.dumps({'v': 1, 'retourKg': 60, 'partMaxPct': 30, 'aliments': [{'id': 'foin', 'codes': ['A901'], 'moins': 12}]})
    s.brut('/exec', json.dumps({'action': 'socle.reglage_ecrire', '_cle': KEVIN, 'cle': CLE, 'valeur': valeur, '_ecriture': True, '_id': 'prepare-codes-1'}))
    ouvrir(t); note(case(t, 'foin', 'moins').input_value() == '12' and t.p.input_value('.rgch [data-n="retourKg"]') == '60', 'réglage déjà gardé : montré')
    t.p.click('.rgch [data-f="depart"]'); garder(t); v = garde(s)
    note(v['partMaxPct'] == 30 and v['aliments'][0]['codes'] == ['A901'] and v['aliments'][0]['moins'] == 15 and v['retourKg'] == 50, f'codes et partMaxPct gardés {v}')
    for cle, qui in ((XAVIER, 'salarié'), (LEA, 'chauffeur')):
        u = M.tel(s, cle); u.ouvrir('admin'); note(u.p.locator('.rgch').count() == 0, f'{qui} : pas d\'écran')
        r = json.loads(s.brut('/exec', json.dumps({'action': 'socle.reglage_ecrire', '_cle': cle, 'cle': CLE, 'valeur': '{}', '_ecriture': True, '_id': 'refus-' + qui})))
        note(r.get('ok') is False and garde(s) == v, f'{qui} : le serveur refuse l\'écriture ({r.get("erreur")})')
    M.erreurs()


def main():
    srv = P.serveur(); url = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (carte, refus, codes_et_droits):
            print('---', f.__name__, flush=True); M = P.Monde(nav, url)
            try: f(M)
            except Exception as e: note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})')
            M.fermer()
        nav.close()
    srv.shutdown(); print(f'reglages_chargement_playwright : {len(P.ok)} OK, {len(P.ko)} échec(s) · captures dans {P.CAPT}'); sys.exit(1 if P.ko else 0)


if __name__ == '__main__': main()
