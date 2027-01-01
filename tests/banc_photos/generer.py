"""Fabrique des photos d'écran de balance (7 segments) avec un poids CONNU et un défaut réglable.
Aucune photo de la ferme ici : tout est dessiné (le dépôt est public).
Usage : python3 tests/banc_photos/generer.py [--sortie /tmp/arvorik_banc] [--graine 2026] [--par-niveau 10]
Sortie : images JPEG 1200 x 1600 et verite.csv (image, type, niveau 1 à 3, poids, lisible, details).
« lisible » (déduit du réglage, pas vérifié à l'œil image par image) : oui = poids entier dans le cadre ; partiel = un chiffre est coupé ou hors cadre ; illisible = pas de poids.
Même graine = mêmes images. Besoin : opencv-python et numpy."""
import argparse, csv, os, zlib
import cv2
import numpy as np

L, H = 1200, 1600                 # taille de la photo, comme celle que l'appli garde (1 600 px au plus)
S = 2                             # le boîtier est dessiné 2 fois plus grand, puis mis en place
BL, BH = 660, 520                 # boîtier, en unités
EC = (65, 110, 600, 395)          # écran dans le boîtier
HC, LC, PAS, EP, PENCHE = 195, 70, 84, 21, 0.12   # chiffre : hauteur, largeur, écart, épaisseur, italique
HAUT, DROITE = 124, 566           # haut des chiffres ; bord droit du dernier chiffre (en bas)
SEG = {'0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g'}
TYPES = ['temoin', 'flou', 'angle', 'reflet', 'contre_jour', 'ecran_sale', 'segment_faible', 'signe_moins', 'point_decimal',
         'cadrage_coupe', 'basse_lumiere', 'pluie', 'combine', 'sans_ecran']


def poids_au_hasard(r):
    """poids de 5 en 5 kg, comme la balance : surtout 3 et 4 chiffres, quelques 2 et 5 chiffres"""
    a, b = [(5, 95), (100, 995), (1000, 9995), (10000, 10500)][r.choice(4, p=[.05, .40, .50, .05])]
    return 5 * int(r.integers(a // 5, b // 5 + 1))


def poly(img, pts, c):
    cv2.fillPoly(img, [np.round(np.array(pts) * S * 16).astype(np.int32)], c, cv2.LINE_AA, 4)


def segments(x0):
    """les 7 segments, bouts taillés en biseau comme sur un vrai afficheur LCD"""
    t, m, b, g, e = HAUT, HAUT + HC / 2, HAUT + HC, 2, EP
    d = x0 + LC
    it = lambda P: [(x + PENCHE * (b - y), y) for x, y in P]
    return {k: it(P) for k, P in {
        'a': [(x0 + g, t), (d - g, t), (d - e, t + e), (x0 + e, t + e)],
        'd': [(x0 + e, b - e), (d - e, b - e), (d - g, b), (x0 + g, b)],
        'g': [(x0 + g, m), (x0 + e * .8, m - e / 2), (d - e * .8, m - e / 2), (d - g, m), (d - e * .8, m + e / 2), (x0 + e * .8, m + e / 2)],
        'f': [(x0, t + g), (x0 + e - g, t + e + g), (x0 + e - g, m - e / 2 - g), (x0, m - g)],
        'e': [(x0, m + g), (x0 + e - g, m + e / 2 + g), (x0 + e - g, b - e - g), (x0, b - g)],
        'b': [(d, t + g), (d, m - g), (d - e + g, m - e / 2 - g), (d - e + g, t + e + g)],
        'c': [(d, m + g), (d, b - g), (d - e + g, b - e - g), (d - e + g, m + e / 2 + g)]}.items()}


def boitier(r, texte, lum, faibles=None):
    """dessine le boîtier ; rend l'image, et la place [gauche, droite] de chaque chiffre"""
    fond, encre, coque, bleu = {
        'jour': ((178, 186, 184), (62, 44, 38), (206, 212, 214), (212, 150, 40)),
        'retro': ((246, 238, 232), (140, 58, 48), (180, 184, 184), (200, 145, 45)),
        'nuit': ((255, 251, 240), (205, 85, 42), (56, 54, 48), (92, 52, 30))}[lum]
    var = r.integers(-8, 9)
    fond = tuple(int(np.clip(v + var, 0, 255)) for v in fond)
    im = np.zeros((BH * S, BL * S, 3), np.uint8); im[:] = coque
    R = lambda x0, y0, x1, y1, c, ep=-1: cv2.rectangle(im, (int(x0 * S), int(y0 * S)), (int(x1 * S), int(y1 * S)), c, ep if ep < 0 else ep * S)
    R(26, 26, BL - 26, BH - 26, bleu, 9)
    cv2.putText(im, 'Farm Scale', (150 * S, 88 * S), cv2.FONT_HERSHEY_TRIPLEX, 1.9 * S, bleu, 4 * S, cv2.LINE_AA)
    for i, c in enumerate([(60, 130, 30), None, None, None, None, (50, 45, 200)]):
        x = 70 + i * 88
        R(x, 430, x + 72, 478, tuple(int(v * (.35 if lum == 'nuit' else 1)) for v in c) if c else bleu, -1 if c else 3)
    R(*EC, fond)
    x0, y0, x1, y1 = EC
    R(x1 - 4, y0, x1, y1, tuple(int(v * .45) for v in fond)); R(x0, y1 - 3, x1, y1, tuple(int(v * .4) for v in fond))   # ombre du bord
    cv2.ellipse(im, ((x0 + 48) * S, (y0 + 24) * S), (40 * S, 13 * S), 0, 0, 360, encre, 2 * S, cv2.LINE_AA)
    cv2.putText(im, 'NET', ((x0 + 45) * S, (y1 - 28) * S), cv2.FONT_HERSHEY_PLAIN, .9 * S, encre, S, cv2.LINE_AA)
    cv2.putText(im, 'kg', ((x1 - 28) * S, (y1 - 52) * S), cv2.FONT_HERSHEY_PLAIN, .8 * S, encre, S, cv2.LINE_AA)
    chiffres = texte.replace('.', ''); places = []
    for k, ch in enumerate(reversed(chiffres)):
        x = DROITE - LC - k * PAS
        for s, P in segments(x).items():
            if s in SEG[ch]:
                f = (faibles or {}).get((len(chiffres) - 1 - k, s), 1.0)
                poly(im, P, tuple(float(fo + (en - fo) * f) for fo, en in zip(fond, encre)))
        places.insert(0, (x, x + LC + PENCHE * HC))
    if '.' in texte:
        x = DROITE - (len(texte) - 1 - texte.index('.')) * PAS + (PAS - LC) / 2
        cv2.circle(im, (int(x * S), int((HAUT + HC - 5) * S)), 6 * S, encre, -1, cv2.LINE_AA)
    return im, places


def decor(r, lum):
    """cabine : vitre et paille floues, écran de caméra allumé au-dessus de la balance, montant noir"""
    base = {'jour': (110, 150, 185), 'retro': (95, 130, 160), 'nuit': (12, 70, 85)}[lum]
    g = cv2.resize(r.normal(0, 1, (40, 30, 1)).astype(np.float32), (L, H), interpolation=cv2.INTER_CUBIC)[..., None]
    f = cv2.resize(r.normal(0, 1, (400, 300)).astype(np.float32), (L, H))[..., None]
    im = np.clip(np.array(base, np.float32) * (1 + .16 * g + .10 * f), 0, 255).astype(np.uint8)
    cv2.fillPoly(im, [np.array([[560, 700], [760, 700], [L, 1300], [L, H], [600, H]])], (24, 22, 20))
    bas = int(r.integers(90, 300))
    cv2.rectangle(im, (0, 0), (980, bas), (34, 28, 26), -1)
    cam = np.clip(np.array((225, 190, 185), np.float32) * (1 + .15 * g[:H, :L]), 0, 255).astype(np.uint8)
    im[0:max(1, bas - 80), 90:930] = cam[0:max(1, bas - 80), 90:930]
    return im, bas


def bruit(r, im, sigma):
    return np.clip(im.astype(np.float32) + r.normal(0, sigma, im.shape).astype(np.float32), 0, 255).astype(np.uint8)


def reflet(r, im, n):
    """tache claire (soleil, phare) sur l'écran, et bande de vitre ; de plus en plus forte et large"""
    x0, y0, x1, y1 = [v * S for v in EC]
    yy, xx = np.mgrid[0:im.shape[0], 0:im.shape[1]].astype(np.float32)
    cx, cy = r.uniform(x0 + .35 * (x1 - x0), x1), r.uniform(y0, y0 + .7 * (y1 - y0))
    ray = (.10, .16, .24)[n - 1] * (x1 - x0)
    a = np.exp(-(((xx - cx) / ray) ** 2 + ((yy - cy) / (ray * r.uniform(.6, 1.2))) ** 2)) * (.65, .88, 1.0)[n - 1]
    u = (xx - cx) + (yy - cy) * r.uniform(.3, .8)
    a = np.maximum(a, (.15, .28, .42)[n - 1] * (np.abs(u - r.uniform(-300, 300)) < (30, 60, 90)[n - 1]))[..., None]
    return (im * (1 - a) + 255 * a).astype(np.uint8)


def salete(r, im, n):
    """poussière, éclaboussures et une trace essuyée"""
    x0, y0, x1, y1 = [v * S for v in EC]
    out = im.astype(np.float32)
    voile = cv2.resize(r.random((8, 12)).astype(np.float32), (im.shape[1], im.shape[0]), interpolation=cv2.INTER_CUBIC)[..., None] * (.15, .30, .45)[n - 1]
    out = out * (1 - voile) + np.array((95, 125, 145), np.float32) * voile
    cal = np.zeros(im.shape[:2], np.float32)
    for _ in range((25, 60, 120)[n - 1]):
        c = (int(r.uniform(x0, x1)), int(r.uniform(y0, y1))); t = max(2, int(r.gamma(2, (2, 3.2, 4.2)[n - 1])))
        cv2.ellipse(cal, c, (t, max(1, int(t * r.uniform(.4, 1)))), float(r.uniform(0, 180)), 0, 360, float(r.uniform(.5, .95)), -1, cv2.LINE_AA)
    out = out * (1 - cal[..., None]) + np.array((35, 55, 75), np.float32) * cal[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)


def pluie(r, im, n):
    """gouttes : l'image derrière est décalée (loupe), avec un bord sombre et un point clair"""
    x0, y0, x1, y1 = [v * S for v in EC]
    out = im.copy()
    yy, xx = np.mgrid[0:im.shape[0], 0:im.shape[1]].astype(np.float32)
    mx, my = xx.copy(), yy.copy(); bord = np.zeros(im.shape[:2], np.float32); clair = bord.copy()
    for _ in range((15, 40, 80)[n - 1]):
        cx, cy, t = r.uniform(x0, x1), r.uniform(y0, y1), r.uniform(8, (18, 26, 36)[n - 1])
        d = np.sqrt((xx - cx) ** 2 + ((yy - cy) / r.uniform(1, 1.5)) ** 2) / t
        dans = d < 1
        mx[dans] = cx - (xx[dans] - cx) * .9; my[dans] = cy - (yy[dans] - cy) * .9
        bord = np.maximum(bord, np.where((d > .78) & dans, .35, 0)); cv2.circle(clair, (int(cx - t * .3), int(cy - t * .4)), max(1, int(t * .18)), .9, -1)
    out = cv2.remap(im, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT).astype(np.float32)
    out = out * (1 - bord[..., None]); out = out * (1 - clair[..., None]) + 255 * clair[..., None]
    return out.astype(np.uint8)


def flou(r, im, n):
    if r.random() < .5:                                               # mise au point ratée
        t = (5, 9, 14)[n - 1]; k = np.zeros((2 * t + 1,) * 2, np.float32); cv2.circle(k, (t, t), t, 1, -1); d = f'net rate, rayon {t}'
    else:                                                             # téléphone qui bouge
        t = (13, 25, 39)[n - 1]; a = r.uniform(0, np.pi); k = np.zeros((t, t), np.float32); c = t // 2
        cv2.line(k, (int(round(c - c * np.cos(a))), int(round(c - c * np.sin(a)))), (int(round(c + c * np.cos(a))), int(round(c + c * np.sin(a)))), 1, 1); d = f'bouge, {t} px'
    return cv2.filter2D(im, -1, k / k.sum()), d


def fabriquer(typ, niveau, r):
    """une photo → (image, poids affiché en texte ou '', lisible, détails)"""
    defauts = [typ] if typ != 'combine' else sorted(r.choice(['flou', 'angle', 'reflet', 'ecran_sale', 'basse_lumiere', 'pluie', 'segment_faible'], (2, 2, 3)[niveau - 1], replace=False).tolist())
    n = niveau if typ != 'combine' else (1, 2, 2)[niveau - 1]
    det = ['+'.join(defauts)] if typ == 'combine' else []
    lum = 'nuit' if 'basse_lumiere' in defauts else 'jour' if typ == 'contre_jour' else ('jour', 'retro', 'nuit')[r.integers(3)]
    texte = str(poids_au_hasard(r))
    if typ == 'signe_moins': texte = '-' + str(5 * int(r.integers(1, (200, 200, 600)[n - 1])))
    if typ == 'point_decimal': texte = f"{int(r.integers(10, 1000))}.{r.choice([0, 5])}"
    im, bas = decor(r, lum)
    if typ == 'sans_ecran':
        if niveau == 1: im = cv2.GaussianBlur(im, (0, 0), 25); det = ['decor flou']
        elif niveau == 2: det = ['decor net, ecran de camera']
        else:
            b, _ = boitier(r, '8', lum); x0, y0, x1, y1 = [v * S for v in EC]
            b[y0:y1, x0:x1] = b[y0 + 60 * S, x0 + 12 * S]; det = ['balance eteinte']   # écran vide
            im[bas + 60:bas + 60 + BH, 200:200 + BL] = cv2.resize(b, (BL, BH), interpolation=cv2.INTER_AREA)
        return bruit(r, im, 6), '', 'illisible', det + [lum]
    faibles = {}
    if 'segment_faible' in defauts:
        tous = [(i, s) for i, c in enumerate(texte) for s in SEG[c]]
        for j in r.choice(len(tous), min(len(tous), n), replace=False):
            f = float(r.uniform(*((.45, .65), (.25, .45), (.12, .25))[n - 1])); faibles[tous[j]] = f
            det.append(f'segment {tous[j][1]} du chiffre {tous[j][0] + 1} a {round(100 * f)} %')
    b, places = boitier(r, texte, lum, faibles)
    if 'ecran_sale' in defauts: b = salete(r, b, n)
    if 'pluie' in defauts: b = pluie(r, b, n)
    if 'reflet' in defauts: b = reflet(r, b, n)
    # mise en place : la balance est souvent penchée de quelques degrés et vue de biais
    ech, rot = r.uniform(.75, 1.25), np.radians(r.uniform(-9, 3)); fuite = r.uniform(-.04, .04); fuitev = 0.
    if 'angle' in defauts:
        a = (12, 19, 27)[n - 1]; rot = np.radians(r.choice([-1, 1]) * r.uniform(a - 5, a)); fuite = r.choice([-1, 1]) * (.08, .15, .24)[n - 1]; fuitev = r.uniform(-1, 1) * (.04, .08, .12)[n - 1]
        det.append(f'rotation {np.degrees(rot):.0f} deg, fuite {fuite:.2f}')
    P = []
    for x, y in [(0, 0), (BL, 0), (BL, BH), (0, BH)]:
        u, v = (x / BL - .5) * 2, (y / BH - .5) * 2
        k = 1 + fuite * u + fuitev * v
        X, Y = u * BL / 2 * k * (1 - abs(fuite) * .8), v * BH / 2 * k
        P.append((X * np.cos(rot) - Y * np.sin(rot), X * np.sin(rot) + Y * np.cos(rot)))
    P = np.array(P) * ech
    cx = r.uniform(-P[:, 0].min(), L - P[:, 0].max()) if np.ptp(P[:, 0]) < L else L / 2
    P += (cx, bas + 40 - P[:, 1].min())
    M = cv2.getPerspectiveTransform(np.float32([(0, 0), (BL * S, 0), (BL * S, BH * S), (0, BH * S)]), P.astype(np.float32))
    lisible = 'oui'
    if typ == 'cadrage_coupe':
        # niveau 1 : tous les chiffres dans le cadre ; 2 : un chiffre coupé au milieu ; 3 : un chiffre entier dehors
        droite = bool(r.random() < .5); i = len(texte) - 1 if droite else 0; g, d = places[i]
        x = {1: d + 9 if droite else g - 9, 2: (g + d) / 2, 3: g + 6 if droite else d - 6}[n]
        q = cv2.perspectiveTransform(np.float32([[[x * S, (HAUT + HC / 2) * S]]]), M)[0, 0]
        M = np.float64([[1, 0, (L if droite else 0) - q[0]], [0, 1, 0], [0, 0, 1]]) @ M
        lisible = 'oui' if n == 1 else 'partiel'; det.append('coupe a ' + ('droite' if droite else 'gauche'))
    petit = cv2.warpPerspective(b, M, (L, H), flags=cv2.INTER_AREA)
    masq = cv2.warpPerspective(np.full(b.shape[:2], 255, np.uint8), M, (L, H))[..., None] / 255.
    im = (im * (1 - masq) + petit * masq).astype(np.uint8)
    if typ == 'contre_jour':
        # fond brûlé derrière une balance sombre, puis voile de lumière sur toute l'image
        f = np.clip(im.astype(np.float32) * 1.6 + 70, 0, 255) * (1 - masq) + im * masq * (.75, .55, .40)[n - 1]
        halo = cv2.GaussianBlur((255 * (1 - masq)).astype(np.float32), (0, 0), 60)
        halo = halo[..., None] if halo.ndim == 2 else halo
        im = np.clip(f + halo * (.10, .25, .45)[n - 1], 0, 255).astype(np.uint8)
    sigma = r.uniform(2, 6)
    if 'basse_lumiere' in defauts:
        e = (.55, .30, .14)[n - 1]; sombre = im.astype(np.float32) * e
        sombre = r.poisson(np.clip(sombre, 0, None) / (1.5, 3, 5)[n - 1]).astype(np.float32) * (1.5, 3, 5)[n - 1]
        im = np.clip(sombre * (1.2, 1.6, 2.2)[n - 1], 0, 255).astype(np.uint8); sigma = (5, 9, 14)[n - 1]; det.append(f'lumiere x{e}')
    if 'flou' in defauts:
        im, d = flou(r, im, n); det.append(d)
    return bruit(r, im, sigma), texte, lisible, det + [lum]


def tout(sortie, graine, par_niveau, types=TYPES):
    os.makedirs(sortie, exist_ok=True)
    for f in os.listdir(sortie):                       # seulement nos anciennes images
        if f.startswith('fab_') and f.endswith('.jpg'): os.remove(os.path.join(sortie, f))
    lignes = []
    for t in types:
        for n in (1, 2, 3):
            for i in range(par_niveau):
                r = np.random.default_rng([graine, zlib.crc32(t.encode()), n, i])
                im, texte, lisible, det = fabriquer(t, n, r)
                nom = f'fab_{t}_{n}_{i:02d}.jpg'
                cv2.imwrite(os.path.join(sortie, nom), im, [cv2.IMWRITE_JPEG_QUALITY, 90])
                lignes.append([nom, t, n, texte, lisible, ' ; '.join(det)])
    with open(os.path.join(sortie, 'verite.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f, lineterminator='\n'); w.writerow(['image', 'type', 'niveau', 'poids', 'lisible', 'details']); w.writerows(lignes)
    return lignes


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('--sortie', default='/tmp/arvorik_banc'); a.add_argument('--graine', type=int, default=2026)
    a.add_argument('--par-niveau', type=int, default=10); o = a.parse_args()
    print(f"{len(tout(o.sortie, o.graine, o.par_niveau))} images dans {o.sortie}")
