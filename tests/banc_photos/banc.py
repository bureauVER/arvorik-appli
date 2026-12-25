"""Banc d'essai de la lecture des photos de balance. Le chiffre qui compte : les LUES FAUX.
Chaque image passe par le VRAI code de l'appli, dans un navigateur : index.html (démo), ARVORIK.socle.photo (réduction,
JPEG) puis ARVORIK.socle.lireChiffre avec les réglages de la pesée (7 segments, pas de 5 kg, seuil de confiance de app.js).
Usage :
  python3 tests/banc_photos/generer.py                               # fabrique les images dans /tmp/arvorik_banc
  python3 tests/banc_photos/banc.py                                  # les lit et fait le tableau
  python3 tests/banc_photos/banc.py --images /dossier/hors/depot     # vraies photos + leur verite.csv
Options : --sortie DOSSIER (resultats.csv et resume.md ; défaut : <images>/resultats), --travaux N,
  --max-faux N (code de sortie 1 s'il y a plus de N lues faux SANS cible).
Deux passages : sans cible, puis avec la cible de l'aliment (vérité à 10 % près, tirée au sort) : lecture7.js favorise un
chiffre proche de la cible, et l'appli refuse un chiffre 10 fois trop grand ou trop petit (étapePhoto, refait ici).
Classement : JUSTE = le poids exact ; PAS LU = rien proposé ; FAUX = tout autre chiffre, même si l'écran est coupé ou absent."""
import argparse, base64, csv, os, random, sys
from collections import OrderedDict
from concurrent.futures import ProcessPoolExecutor
ICI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [ICI, os.path.dirname(ICI)]
from lecteur2 import lecteur2, accord

LIRE = '''async ([b64, cible]) => {
  const o = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), S = ARVORIK.socle;
  const p = await S.photo(new File([o], 'p.jpg', {type: 'image/jpeg'}));
  const lire = async attendu => {
    const r = await S.lireChiffre(p, {afficheur: '7seg', pas: 5, attendu});
    if (r.nombre !== null && attendu > 0 && (r.nombre > attendu * 10 || r.nombre < attendu / 10)) r.nombre = null;   // comme étapePhoto
    return {n: r.nombre, c: r.confiance};
  };
  const t = performance.now(), sans = await lire(0), ms = performance.now() - t;
  return {sans, avec: cible ? await lire(cible) : sans, ms, tess: !!window.Tesseract};
}'''


def lire_lot(arg):
    """un processus = un serveur local et un navigateur"""
    dossier, lignes = arg
    from test_socle import serveur
    from playwright.sync_api import sync_playwright
    srv = serveur(); res = []
    with sync_playwright() as p:
        nav = p.chromium.launch(); pg = nav.new_page()
        pg.route(lambda u: not u.startswith('http://127.0.0.1'), lambda x: x.abort())   # rien ne sort de l'ordinateur
        pg.goto(f'http://127.0.0.1:{srv.server_address[1]}/index.html?demo=Matteo')
        pg.wait_for_function('!!(window.ARVORIK && ARVORIK.socle && ARVORIK.socle.lireChiffre && window.lireAfficheur7)')
        for l in lignes:
            v = nombre(l['poids'])
            cible = max(5, 5 * round(abs(v) * random.Random(l['image']).uniform(.9, 1.1) / 5)) if v is not None else 0
            b = base64.b64encode(open(os.path.join(dossier, l['image']), 'rb').read()).decode()
            r = pg.evaluate(LIRE, [b, cible])
            assert not r['tess'], 'Tesseract a été chargé : ce n\'est pas le chemin de la pesée'
            res.append({**l, 'cible': cible or '', 'lu': r['sans']['n'], 'confiance': r['sans']['c'], 'lu_cible': r['avec']['n'], 'confiance_cible': r['avec']['c'], 'ms': round(r['ms'])})
        nav.close()
    srv.shutdown()
    return res


def nombre(t):
    try: return float(t)
    except (TypeError, ValueError): return None


def verdict(lu, vrai):
    return 'PAS LU' if lu is None else 'JUSTE' if vrai is not None and lu == vrai else 'FAUX'


def ecrire(n):
    return 'rien' if n is None else f'{n:g}'


def tableau(res, cle):
    T = OrderedDict()
    for r in res:
        t = T.setdefault(cle(r), {'n': 0, 'JUSTE': 0, 'PAS LU': 0, 'FAUX': 0, 'sur': 0, 'cible': 0})
        t['n'] += 1; t[r['verdict']] += 1
        t['sur'] += r['verdict'] == 'FAUX' and r['confiance'] >= 60; t['cible'] += r['verdict_cible'] == 'FAUX'
    T['TOTAL'] = {k: sum(t[k] for t in T.values()) for k in ('n', 'JUSTE', 'PAS LU', 'FAUX', 'sur', 'cible')}
    s = ['| Défaut | Images | Lues juste | Pas lu | **LUES FAUX** | dont « sûres » (60 % et plus) | Faux avec cible |', '|---|---|---|---|---|---|---|']
    return s + [f"| {k} | {t['n']} | {t['JUSTE']} | {t['PAS LU']} | **{t['FAUX']}** | {t['sur']} | {t['cible']} |" for k, t in T.items()]


def main():
    a = argparse.ArgumentParser(); a.add_argument('--images', default='/tmp/arvorik_banc'); a.add_argument('--sortie')
    a.add_argument('--travaux', type=int, default=os.cpu_count() or 1); a.add_argument('--max-faux', type=int); o = a.parse_args()
    sortie = o.sortie or os.path.join(o.images, 'resultats'); os.makedirs(sortie, exist_ok=True)
    lignes = list(csv.DictReader(open(os.path.join(o.images, 'verite.csv'), encoding='utf-8')))
    manque = [l['image'] for l in lignes if not os.path.exists(os.path.join(o.images, l['image']))]
    if manque or not lignes: sys.exit(f'verite.csv vide, ou images absentes : {manque[:5]}')
    k = max(1, min(o.travaux, len(lignes)))
    with ProcessPoolExecutor(k) as ex:
        res = [r for lot in ex.map(lire_lot, [(o.images, lignes[i::k]) for i in range(k)]) for r in lot]
    ordre = {l['image']: i for i, l in enumerate(lignes)}; res.sort(key=lambda r: ordre[r['image']])
    assert len(res) == len(lignes)
    croise = OrderedDict((c, [0, 0, 0]) for c in ('accord', 'désaccord', 'un seul lit : téléphone', 'un seul lit : lecteur 2', 'aucun ne lit'))
    for r in res:
        v = nombre(r['poids']); r['verdict'] = verdict(r['lu'], v); r['verdict_cible'] = verdict(r['lu_cible'], v)
        r['lu2_simule'] = lecteur2(r['image'], v)['poids']
        r['accord'], propose = accord(r['lu'], r['lu2_simule'])
        c = croise[r['accord']]; c[0] += 1; c[1] += verdict(propose, v) == 'JUSTE'; c[2] += verdict(propose, v) == 'FAUX'
    with open(os.path.join(sortie, 'resultats.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, list(res[0]), lineterminator='\n'); w.writeheader(); w.writerows(res)
    faux = [r for r in res if 'FAUX' in (r['verdict'], r['verdict_cible'])]
    ms = sorted(r['ms'] for r in res)
    s = [f'# Banc photos : {len(res)} images', '', '## Par défaut', *tableau(res, lambda r: r['type'])]
    if any(r['niveau'] for r in res): s += ['', '## Par défaut et par force (1 léger, 3 fort)', *tableau(res, lambda r: f"{r['type']} {r['niveau']}")]
    s += ['', '## Images lues faux', '| Image | Vrai | Lu (confiance) | Lu avec cible (confiance) | Écran | Détails |', '|---|---|---|---|---|---|']
    s += [f"| {r['image']} | {r['poids'] or 'pas de poids'} | {ecrire(r['lu'])} ({r['confiance']}) | {ecrire(r['lu_cible'])} ({r['confiance_cible']}) | {r['lisible']} | {r['details']} |" for r in faux]
    s += ['', '## Deux lecteurs — SIMULATION (taux inventés, voir lecteur2.py : ne prouve rien)', '| Cas | Images | Chiffre proposé juste | Chiffre proposé FAUX |', '|---|---|---|---|']
    s += [f'| {c} | {n} | {j} | {x} |' for c, (n, j, x) in croise.items()]
    s += ['', f'Temps de lecture sur cet ordinateur : {ms[len(ms) // 2]} ms (médiane), {ms[-1]} ms (maximum). Pas mesuré sur un téléphone.']
    open(os.path.join(sortie, 'resume.md'), 'w', encoding='utf-8').write('\n'.join(s) + '\n')
    print('\n'.join(s)); print(f'\nDétail : {sortie}/resultats.csv')
    n = sum(r['verdict'] == 'FAUX' for r in res)
    sys.exit(1 if o.max_faux is not None and n > o.max_faux else 0)


if __name__ == '__main__':
    main()
