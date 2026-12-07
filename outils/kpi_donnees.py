#!/usr/bin/env python3
"""Arvorik – KPI tirés des exports Horizon (PC des robots) → fichier JSON pour l'« Accueil Arvorik ».

Lancé par le passage de 5 h (et à la main), dans l'espace de travail de Claude, sur des COPIES des exports.
Aucun prix, aucun nom de personne, aucun identifiant de fichier : seulement des chiffres par jour et par mois.
Le résultat (format « arvorik-kpi-1 », voir docs/kpi.md) est déposé dans le dossier Drive « KPI – données » :
la base de l'appli le relit toute seule (Kpi.gs).

Usage :
  python kpi_donnees.py SORTIE.json [--apercu F] [--robots F] [--activite F ...] [--evenements F] [--repro F]
                        [--traitements F ...] [--cellules F ...] [--inventaire F] [--traites F ...] [--date AAAA-MM-JJ]

Entrées (toutes facultatives : chaque KPI est calculé seulement si sa source est là) :
  --apercu      « 16 - Traite - Aperçu troupeau » (Bréhand) : MG, MP, cellules moyennes, vaches, lait séparé
  --robots      « 56 - Traite - Robot Performance » : durée de box par traite, % de temps libre
  --activite    « Claude - Activite par jour » (une ligne par vache et par 2 h) : rumination et ingestion
  --traites     « Liste des dernières traites » : vaches traites ce jour-là (pour ne compter que les vaches en lait)
  --inventaire  « Claude - Inventaire animaux presents » : groupe de chaque animal (à défaut des traites)
  --evenements / --repro  « Claude - Evenements et remarques » / « Claude - Repro velages sorties » : maladies,
                vêlages, naissances, sorties (mortes, mort-nés, réformes), avortements
  --traitements « Claude - Traitements et remarques » : traitements antibiotiques (catégories Antibiotiques et
                Tube intramammaire ; le tarissement n'est pas compté)
  --cellules    « Claude - Cellules par vache par jour » : % de vaches au-dessus de 300 000, nouvelles infections
"""
import argparse, csv, datetime as dt, json, re, statistics, sys, unicodedata
from collections import defaultdict

# ---------- lecture ----------
def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

def lire(chemin):
    """CSV Horizon (UTF-8 avec BOM, ou Windows) → (en-têtes normalisés, lignes). Saute les lignes de titre au-dessus."""
    for enc in ('utf-8-sig', 'cp1252'):
        try:
            with open(chemin, encoding=enc, newline='') as f:
                t = list(csv.reader(f))
            break
        except UnicodeDecodeError:
            continue
    # l'en-tête est la ligne qui a le plus de cases remplies parmi les 3 premières
    k = max(range(min(3, len(t))), key=lambda i: sum(1 for c in t[i] if c.strip()))
    return [norm(c) for c in t[k]], t[k + 1:]

def col(h, *motifs, depuis=0):
    for m in motifs:
        for i, c in enumerate(h):
            if i >= depuis and re.search(m, c):
                return i
    return -1

def nombre(v):
    s = str(v or '').strip().replace(' ', '').replace(' ', '')
    if not s:
        return None
    if re.match(r'^-?\d+:\d{2}$', s):                       # 7:30 (min:s) ou 17:59 (h:min)
        a, b = s.split(':')
        return int(a) + int(b) / 60
    s = s.replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return None

def jour(v):
    s = str(v or '').strip()
    m = re.match(r'^(\d{4})-(\d{2})-(\d{2})', s)
    if m:
        return '%s-%s-%s' % m.groups()
    m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{2,4})', s)
    if m:
        d, mo, a = m.groups()
        a = int(a) + (2000 if len(a) == 2 else 0)
        return '%04d-%02d-%02d' % (a, int(mo), int(d))
    return ''

def animal(v):
    s = str(v or '').strip()
    return s if re.match(r'^\d+$', s) else ''

def r2(x, n=2):
    return None if x is None else round(x, n)

# ---------- jours ----------
def kpi_apercu(chemin, J):
    h, L = lire(chemin)
    cd, cmg, cmp_, ccel, cvac, csep = col(h, r'^date$'), col(h, r'^mg'), col(h, r'^mp'), col(h, r'cellulaire'), col(h, r'nbre de vaches'), col(h, r'lait separe')
    n = 0
    for r in L:
        d = jour(r[cd]) if cd >= 0 and cd < len(r) else ''
        if not d:
            continue
        v = J[d]
        for k, c in (('mg', cmg), ('mp', cmp_), ('cellules_robot', ccel)):
            x = nombre(r[c]) if c >= 0 else None
            if x is not None and x > 0:
                v[k] = x
        n += 1
    return n

def kpi_robots(chemin, J):
    h, L = lire(chemin)
    cd, ctt, cnb = col(h, r'^date$'), col(h, r'^temps de traite$'), col(h, r'total nbre traite')
    # « Temps libre » (h:min) puis « % Temps libre » : les deux deviennent « temps libre » une fois normalisés
    libres = [i for i, c in enumerate(h) if c == 'temps libre']
    cpct = libres[1] if len(libres) > 1 else -1
    T = defaultdict(lambda: {'h': 0.0, 'n': 0, 'pct': []})
    for r in L:
        d = jour(r[cd]) if cd >= 0 and cd < len(r) else ''
        if not d:
            continue
        tt, nb = nombre(r[ctt]) if ctt >= 0 else None, nombre(r[cnb]) if cnb >= 0 else None
        if tt is not None and nb:
            T[d]['h'] += tt
            T[d]['n'] += nb
        p = nombre(r[cpct]) if cpct >= 0 else None
        if p is not None:
            T[d]['pct'].append(p)
    for d, t in T.items():
        if t['n']:
            J[d]['box_min'] = t['h'] * 60 / t['n']                # heures de traite → minutes par traite
        if t['pct']:
            J[d]['libre_pct'] = statistics.mean(t['pct'])
    return len(T)

def vaches_traites(fichiers):
    """{jour: set(vaches)} d'après la liste des dernières traites (traite avec du lait)."""
    out = defaultdict(set)
    for f in fichiers:
        h, L = lire(f)
        ca, cd, cp = col(h, r'^n d animal'), col(h, r'date et heure de visite'), col(h, r'production de la traite')
        for r in L:
            a = animal(r[ca]) if ca >= 0 and ca < len(r) else ''
            d = jour(r[cd]) if cd >= 0 and cd < len(r) else ''
            p = nombre(r[cp]) if cp >= 0 and cp < len(r) else None
            if a and d and p:
                out[d].add(a)
    return out

def en_lait_inventaire(chemin):
    if not chemin:
        return None
    h, L = lire(chemin)
    ca, ce = col(h, r'^n d animal'), col(h, r'etat de production')
    return {animal(r[ca]) for r in L if ca < len(r) and ce < len(r) and animal(r[ca]) and 'lactation' in norm(r[ce])}

def kpi_activite(fichiers, J, traites, inventaire):
    """Horizon donne, toutes les 2 h, la rumination et l'ingestion des dernières 24 h (cumul glissant) :
    la valeur d'un jour = celle du dernier bloc du jour (22 h), pour les vaches en lait ce jour-là."""
    A = {}                                                        # (vache, jour) → (heure du dernier bloc, rumination, ingestion)
    for f in fichiers:
        h, L = lire(f)
        ca, cd, cr, ci = col(h, r'^n d animal'), col(h, r'date heure'), col(h, r'rumination'), col(h, r'ingestion')
        for r in L:
            a = animal(r[ca]) if ca < len(r) else ''
            s = r[cd].strip() if cd < len(r) else ''
            d, hm = jour(s), s[11:16]
            if not a or not d or hm < '22:00':
                continue
            ru, ing = nombre(r[cr]) if cr < len(r) else None, nombre(r[ci]) if ci < len(r) else None
            if ru is None or ru <= 0:
                continue
            A[(a, d)] = (hm, ru, ing)
    par_jour = defaultdict(lambda: ([], []))
    for (a, d), (hm, ru, ing) in A.items():
        if traites.get(d):
            if a not in traites[d]:
                continue
        elif inventaire is not None and a not in inventaire:
            continue
        par_jour[d][0].append(ru)
        if ing is not None:
            par_jour[d][1].append(ing)
    for d, (ru, ing) in par_jour.items():
        if len(ru) >= 20:
            J[d]['rumination'] = statistics.mean(ru)
            if len(ing) >= 20:
                J[d]['ingestion'] = statistics.mean(ing)
    return len(par_jour)

# ---------- mois : santé ----------
FAMILLES = [                                                   # (clé, motif sur le nom de maladie, motif à exclure)
    ('mammites', r'mammite', r'subclinique|chronique|tarissement|hors mammite'),
    ('metrites', r'metrite|endometrite|pyometre', r''),
    ('non_delivrances', r'retention placentaire|non delivrance', r''),
    ('fievres_lait', r'hypocalc|fievre vitulaire|fievre de lait', r'prophylaxie'),
    ('cetoses', r'cetose|acetonemie', r'prophylaxie'),
    ('caillettes', r'caillette', r''),
    ('boiteries', r'boiterie|phlegmon|pododerme|dermatite|fourbure|ulcere|panaris|onglon|mortellaro', r''),
    ('veaux_diarrhees', r'diarrhee|coccidiose|enterite', r'prophylaxie'),
    ('veaux_respiratoires', r'respiratoire|pneumon|broncho', r''),
]

def mois_de(d):
    return d[:7]

ND_JOURS = 3   # v0.5.6b (Kevin, 07/12) : « métrite » soignée dans les 3 premiers jours de lactation = non-délivrance

def kpi_sante(evenements, repro, traitements, cellules, apercu, M, D=None):
    D = D if D is not None else defaultdict(lambda: defaultdict(list))   # détails : {clé: {mois: [vaches]}}
    naissance = {}                                                 # animal → date de naissance
    lignes = []
    for f in [x for x in (repro, evenements) if x]:
        h, L = lire(f)
        ca, cn, cdp, ct, clac, cjl = col(h, r'^n d animal'), col(h, r'date de naissance'), col(h, r'date de planning'), col(h, r'type d ev'), col(h, r'^n lac'), col(h, r'jours de lactation')
        crem, cremt, cmal = col(h, r'^remarques$'), col(h, r'remarques transferts'), col(h, r'nom de maladie')
        for r in L:
            a = animal(r[ca]) if ca < len(r) else ''
            if not a:
                continue
            if cn >= 0 and cn < len(r) and jour(r[cn]):
                naissance[a] = jour(r[cn])
            d = jour(r[cdp]) if cdp < len(r) else ''
            if not d:
                continue
            g = lambda c: r[c] if 0 <= c < len(r) else ''
            lignes.append((a, d, norm(g(ct)), nombre(g(clac)), nombre(g(cjl)), norm(g(crem)), norm(g(cremt)), norm(g(cmal))))
    lignes = sorted(set(lignes), key=lambda x: (x[0], x[1]))
    age = lambda a, d: (dt.date.fromisoformat(d) - dt.date.fromisoformat(naissance[a])).days if a in naissance else None
    dernier = {}                                                   # (animal, famille) → date du dernier cas compté
    for a, d, t, lac, jl, rem, remt, mal in lignes:
        m = M[mois_de(d)]
        if t == 'velage' and (lac or 0) >= 1:
            m['velages'] += 1
            if 'mort' in rem and 'jumeau' not in rem:
                m['mort_nes'] += 1
        elif t == 'naissance':
            m['naissances'] += 1
        elif t == 'avortement' or (t == 'sante' and mal == 'avortement') or (t.startswith('transferer en dehors') and 'abortion' in remt):
            if (a, 'avortement') not in dernier or (dt.date.fromisoformat(d) - dt.date.fromisoformat(dernier[(a, 'avortement')])).days > 60:
                m['avortements'] += 1
                dernier[(a, 'avortement')] = d
        elif t.startswith('transferer en dehors'):
            if rem.startswith('mort ne'):
                m['mort_nes'] += 1
            elif rem.startswith('mort'):
                if (lac or 0) >= 1:
                    m['vaches_mortes'] += 1
                else:
                    ag = age(a, d)
                    if ag is not None and ag <= 60:
                        m['veaux_morts'] += 1
            elif (lac or 0) >= 1 and jl is not None and jl < 60:
                m['reformes_precoces'] += 1
        elif t == 'sante' and mal:
            for cle, motif, exclu in FAMILLES:
                if re.search(motif, mal) and not (exclu and re.search(exclu, mal)):
                    veau = cle.startswith('veaux_')
                    ag = age(a, d)
                    if veau and not ((lac or 0) == 0 and ag is not None and ag <= 180):
                        continue
                    if not veau and (lac or 0) < 1:
                        continue
                    if cle == 'metrites' and jl is not None and jl <= ND_JOURS:
                        cle = 'non_delivrances'                    # v0.5.6b : requalifiée par les jours de lactation au traitement
                    k = (a, cle)
                    ecart = (dt.date.fromisoformat(d) - dt.date.fromisoformat(dernier[k])).days if k in dernier else None
                    if ecart is not None and ecart <= 14:
                        continue                                   # même épisode : compté une fois
                    if cle == 'mammites' and ecart is not None and ecart <= 90:
                        m['mammites_recidives'] += 1               # v0.5.5 : nouvelle mammite moins de 90 jours après la précédente
                        D['mammites_recidives'][mois_de(d)].append({'vache': a, 'date': d, 'precedente': dernier[k], 'maladie': mal})
                    if cle in ('metrites', 'non_delivrances'):
                        D[cle][mois_de(d)].append({'vache': a, 'date': d, 'jl': int(jl) if jl is not None else None, 'maladie': mal})
                    dernier[k] = d
                    m[cle] += 1
                    break
    # traitements antibiotiques (lactation) : un traitement = une vache, un jour
    vus = set()
    for f in traitements or []:
        h, L = lire(f)
        ca, cd, ccat = col(h, r'^n d animal'), col(h, r'date d application'), col(h, r'categorie de medicament')
        for r in L:
            a = animal(r[ca]) if ca < len(r) else ''
            d = jour(r[cd]) if cd < len(r) else ''
            cat = norm(r[ccat]) if ccat < len(r) else ''
            if a and d and cat in ('antibiotiques', 'tube intramammaire') and (a, d) not in vus:
                vus.add((a, d))
    par_mois = defaultdict(lambda: [0, set()])
    for a, d in vus:
        par_mois[mois_de(d)][0] += 1
        par_mois[mois_de(d)][1].add(a)
    for mo, (n, s) in par_mois.items():
        M[mo]['ab_traitements'] = n
        M[mo]['ab_vaches'] = len(s)
    # vaches traites du mois (moyenne de l'aperçu troupeau) et cellules moyennes
    if apercu:
        h, L = lire(apercu)
        cd, cv, ccel = col(h, r'^date$'), col(h, r'nbre de vaches'), col(h, r'cellulaire')
        V, C = defaultdict(list), defaultdict(list)
        for r in L:
            d = jour(r[cd]) if cd < len(r) else ''
            if not d:
                continue
            v, c = nombre(r[cv]), nombre(r[ccel])
            if v:
                V[mois_de(d)].append(v)
            if c:
                C[mois_de(d)].append(c)
        for mo in V:
            M[mo]['vaches'] = statistics.mean(V[mo])
        for mo in C:
            M[mo]['cellules_moy'] = statistics.mean(C[mo])
    # cellules par vache : moyenne du mois par vache → % au-dessus de 300 000 et nouvelles infections (< 300 → > 500)
    if cellules:
        P = defaultdict(list)
        for f in cellules:
            h, L = lire(f)
            ca, cd, cc = col(h, r'^n d animal'), col(h, r'date de production'), col(h, r'indication cellules')
            for r in L:
                a, d, c = (animal(r[ca]) if ca < len(r) else ''), (jour(r[cd]) if cd < len(r) else ''), (nombre(r[cc]) if cc < len(r) else None)
                if a and d and c:
                    P[(a, mois_de(d))].append(c)
        moy = {k: statistics.mean(v) for k, v in P.items() if len(v) >= 3}
        par = defaultdict(dict)
        for (a, mo), v in moy.items():
            par[mo][a] = v
        mois = sorted(par)
        for i, mo in enumerate(mois):
            vs = par[mo]
            if len(vs) >= 20:
                M[mo]['cellules_300_pct'] = 100 * sum(1 for v in vs.values() if v > 300) / len(vs)
            if i:
                prec = par[mois[i - 1]]
                saines = [a for a in vs if a in prec and prec[a] < 300]
                if len(saines) >= 20:
                    M[mo]['nouvelles_infections_pct'] = 100 * sum(1 for a in saines if vs[a] > 500) / len(saines)
    # taux (en %)
    for mo, m in M.items():
        v, vel, nai = m.get('vaches'), m.get('velages'), m.get('naissances')
        if v:
            for k in ('mammites', 'boiteries'):
                m[k + '_pct'] = 100 * m.get(k, 0) / v
            m['ab_vaches_pct'] = 100 * m.get('ab_vaches', 0) / v
        if vel:
            for k in ('metrites', 'non_delivrances', 'fievres_lait', 'cetoses', 'caillettes', 'mort_nes'):
                m[k + '_pct'] = 100 * m.get(k, 0) / vel
        vivants = (vel or 0) - m.get('mort_nes', 0)
        if vivants > 0:                                            # veaux nés vivants ≈ vêlages − mort-nés
            for k in ('veaux_morts', 'veaux_diarrhees', 'veaux_respiratoires'):
                m[k + '_pct'] = 100 * m.get(k, 0) / vivants
            m['veaux_vivants'] = vivants

# ---------- programme ----------
def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument('sortie')
    p.add_argument('--apercu'); p.add_argument('--robots'); p.add_argument('--inventaire')
    p.add_argument('--activite', nargs='*', default=[]); p.add_argument('--traites', nargs='*', default=[])
    p.add_argument('--evenements'); p.add_argument('--repro')
    p.add_argument('--traitements', nargs='*', default=[]); p.add_argument('--cellules', nargs='*', default=[])
    p.add_argument('--date', default=dt.date.today().isoformat())
    p.add_argument('--depuis', default='2024-01-01')
    a = p.parse_args(argv)
    J = defaultdict(dict)
    M = defaultdict(lambda: defaultdict(float))
    bilan = {}
    if a.apercu:
        bilan['apercu'] = kpi_apercu(a.apercu, J)
    if a.robots:
        bilan['robots'] = kpi_robots(a.robots, J)
    if a.activite:
        bilan['activite'] = kpi_activite(a.activite, J, vaches_traites(a.traites), en_lait_inventaire(a.inventaire))
    D = defaultdict(lambda: defaultdict(list))
    if a.evenements or a.repro:
        kpi_sante(a.evenements, a.repro, a.traitements, a.cellules, a.apercu, M, D)
        bilan['mois'] = len(M)
    jours = [dict({'date': d}, **{k: r2(v, 3) for k, v in J[d].items()}) for d in sorted(J) if a.depuis <= d < a.date]
    mois = [dict({'mois': mo}, **{k: r2(v, 2) for k, v in M[mo].items()}) for mo in sorted(M) if mo >= a.depuis[:7] and mo <= a.date[:7]]
    out = {'format': 'arvorik-kpi-1', 'source': 'horizon-pc', 'genere': a.date,
           'note': 'Calculé sur le PC des robots à partir des exports Horizon (lecture seule). Mois en cours : partiel.',
           'jours': jours, 'mois': mois,
           # v0.5.6b : listes de vaches derrière les chiffres du mois (récidives, métrites, non-délivrances) ; 12 derniers mois
           'details': {cle: {mo: L for mo, L in sorted(pm.items()) if mo >= max(a.depuis[:7], (dt.date.fromisoformat(a.date) - dt.timedelta(days=370)).isoformat()[:7])} for cle, pm in D.items()}}
    texte = json.dumps(out, ensure_ascii=False, indent=0)
    if '€' in texte or 'euro' in texte.lower():
        sys.exit('Montant trouvé : fichier non écrit')
    with open(a.sortie, 'w', encoding='utf-8') as f:
        f.write(texte)
    print(json.dumps({'jours': len(jours), 'mois': len(mois), **bilan}, ensure_ascii=False))

if __name__ == '__main__':
    main()
