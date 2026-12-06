"""Fabrique les données du module repro à partir des exports Horizon (CSV du dossier 08),
au même format que l'API (Repro.gs, action repro.donnees).
  python3 -I repro_demo_fabriquer.py <dossier_csv> <sortie.json> [--anonyme]
--anonyme : numéros nationaux et numéros de travail remplacés, noms et intervenants retirés
            (c'est ce fichier qui sert au mode démo : modules/repro_demo.json).
Fichiers attendus dans <dossier_csv> : vaches_etat.csv, genisses_etat.csv, ia.csv, velages.csv,
sorties.csv, eff_jour.csv (dernière ligne seulement). Aucun prix dans ces exports."""
import csv, json, pathlib, sys, random, re

src, dest = sys.argv[1], sys.argv[2]
ANON = '--anonyme' in sys.argv

def lire(nom):
    return [{k.strip(): (v or '').strip() for k, v in r.items()} for r in csv.DictReader(open(f'{src}/{nom}', encoding='utf-8-sig'))]

def site(texte):
    t = texte.lower()
    if 'plessala' in t: return 'S'
    if 'plémy' in t or 'plemy' in t: return 'P'
    if 'maguelo' in t: return 'M'
    return 'B'

def num(s):
    try: return float(s.replace(',', '.'))
    except Exception: return None

animaux = []
for r in lire('vaches_etat.csv'):
    animaux.append({'n': r['N° animal'], 'id': r['N° national'], 'cat': 'V', 'nais': r['Date de naissance'], 'arr': r["Date d'arrivée"],
        'site': site(r['Site']), 'lieu': r['Site'].replace('Bréhand (La Ville es Renault) – ', 'Bréhand – '), 'lot': r['Lot (groupe Horizon)'],
        'rang': int(num(r['Rang de lactation']) or 0), 'dv': r['Dernier vêlage'],
        'prod': 'T' if r['État de production'] == 'Tarissement' else 'L', 'repro': r['État repro (Horizon)'],
        'dia': r['Dernière IA (date)'], 'gest': {'oui': 'oui', 'non': 'non'}.get(r['Gestante'], '?'),
        'vp': r['Vêlage prévu'], 'npi': r['Ne pas inséminer (= réforme décidée)'] == 'oui' or r['État repro (Horizon)'] == 'Ne pas inséminer'})
for r in lire('genisses_etat.csv'):
    if r['Sexe'] != 'Femelle': continue
    animaux.append({'n': r['N° animal'], 'id': r['N° national'], 'cat': 'G', 'nais': r['Date de naissance'], 'arr': r["Date d'arrivée"],
        'site': site(r['Site']), 'lieu': r['Site'].replace('Bréhand (La Ville es Renault) – ', 'Bréhand – '), 'lot': r['Lot (groupe Horizon)'],
        'rang': 0, 'dv': '', 'prod': '', 'repro': r['État repro (Horizon)'], 'dia': r['Dernière IA (date)'],
        'gest': {'oui': 'oui', 'non': 'non'}.get(r['Gestante'], '?'), 'vp': r['Vêlage prévu'],
        'npi': r['État repro (Horizon)'] == 'Ne pas inséminer'})

velages = [[r['Date'], r["N° d'identification"], int(num(r['Rang de lactation']) or 0), 'A' if r['Événement'] == 'Avortement' else 'V',
            int(num(r['Veaux femelles']) or 0), r["N° d'animal"]] for r in lire('velages.csv') if r['Date'] and r["N° d'identification"]]
ia = []
for r in lire('ia.csv'):
    if not (r['Date'] and r["N° d'identification"]): continue
    typ = 'E' if r['Type (Horizon)'].lower().startswith('implant') else 'I'
    ia.append([r['Date'], r["N° d'identification"], 'G' if r['Catégorie'] == 'Génisse' else 'V', int(num(r['Rang de lactation']) or 0),
               int(num(r['Jours de lactation']) or 0) if r['Jours de lactation'] else None,
               int(num(r["Rang de l'IA (depuis le dernier vêlage ou la naissance)"]) or 0), r['Taureau'], typ, r["N° d'animal"]])
sorties = [[r['Date'], r["N° d'identification"], r['Catégorie'], r['Type de sortie'], r['Sexe']] for r in lire('sorties.csv') if r["N° d'identification"]]
eff = lire('eff_jour.csv')[-1]
effectifs = {'date': eff['Date'], 'B_lait': int(eff['Bréhand – Vache en lait']), 'B_tarie': int(eff['Bréhand – Tarie']),
             'S_lait': int(eff['Plessala – Vache en lait']), 'S_tarie': int(eff['Plessala – Tarie']),
             'P_genisse': int(eff['Plémy – Génisse'])}

COLS = ['n', 'id', 'cat', 'nais', 'arr', 'site', 'lieu', 'lot', 'rang', 'dv', 'prod', 'repro', 'dia', 'gest', 'vp', 'npi']
D = {'version': 1, 'colsAnimaux': COLS, 'dateInventaire': '2026-12-03', 'dateExport': '2026-12-05', 'animaux': animaux, 'velages': velages,
     'ia': ia, 'sorties': sorties, 'effectifs': effectifs,
     'sources': [{'quoi': 'Exports Horizon du 05/12/2026 et inventaire du 03/12/2026 (dossier 08_Reproduction_renouvellement)'}]}

if ANON:
    rnd = random.Random(2026)
    ids = sorted({a['id'] for a in animaux} | {v[1] for v in velages} | {i[1] for i in ia} | {s[1] for s in sorties})
    vrais = {a['n'] for a in animaux} | {v[5] for v in velages} | {i[8] for i in ia}
    vrais |= {re.sub(r'\D', '', str(x))[-4:] for x in ids}   # ni les 4 derniers chiffres d'un n° national (animaux sortis compris)
    for f in pathlib.Path(src).glob('*.csv'):                     # ni aucun nombre de 4 chiffres des exports (veaux, mères, sorties…)
        vrais |= set(re.findall(r'\b\d{4}\b', f.read_text(encoding='utf-8')))
    nums = rnd.sample([k for k in range(1000, 9999) if str(k) not in vrais], len(ids))   # aucun vrai numéro réutilisé
    carte = {x: (f'D{k}', str(nums[k])) for k, x in enumerate(ids)}
    for a in animaux:
        a['id'], a['n'] = carte[a['id']]
    for v in velages: v[1], v[5] = carte[v[1]]
    for i in ia: i[1], i[8] = carte[i[1]]
    for s in sorties: s[1] = carte[s[1]][0]
    D['sources'] = [{'quoi': 'Démo : exports Horizon anonymisés (numéros remplacés, noms retirés)'}]
D['animaux'] = [[a[c] if c != 'npi' else int(a[c]) for c in COLS] for a in D['animaux']]
json.dump(D, open(dest, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(dest, len(animaux), 'animaux', len(velages), 'vêlages', len(ia), 'IA', len(sorties), 'sorties')
