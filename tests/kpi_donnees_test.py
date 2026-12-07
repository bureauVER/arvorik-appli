"""v0.5.6b – outils/kpi_donnees.py (PC des robots), données FICTIVES : récidives de mammite avec la liste des vaches,
« métrite » soignée dans les 3 premiers jours de lactation comptée en non-délivrance, listes dans « details »."""
import json, os, subprocess, sys, tempfile
ici = os.path.dirname(os.path.abspath(__file__))
d = tempfile.mkdtemp()
ev = os.path.join(d, 'evenements.csv')
with open(ev, 'w', encoding='utf-8-sig', newline='') as f:
    f.write("N° d'animal,Date de naissance,Date de planning,Type d'événement,N° lac.,Jours de lactation,Remarques,Remarques transferts,Nom de maladie\n")
    f.write("9001,2020-01-01,2026-10-20,Santé,3,120,,,Mammite clinique\n")
    f.write("9001,2020-01-01,2026-12-03,Santé,3,164,,,Mammite clinique\n")      # récidive (44 j)
    f.write("9002,2020-01-01,2026-12-02,Vêlage,2,0,,,\n")
    f.write("9002,2020-01-01,2026-12-04,Santé,2,2,,,Métrite\n")                # J2 → non-délivrance
    f.write("9003,2020-01-01,2026-12-05,Santé,4,15,,,Métrite\n")               # J15 → métrite
sortie = os.path.join(d, 'kpi.json')
r = subprocess.run([sys.executable, os.path.join(ici, '..', 'outils', 'kpi_donnees.py'), sortie, '--evenements', ev, '--date', '2026-12-08', '--depuis', '2026-01-01'], capture_output=True, text=True)
assert r.returncode == 0, r.stderr
o = json.load(open(sortie, encoding='utf-8'))
dec = next(m for m in o['mois'] if m['mois'] == '2026-12')
ok = 0
def verif(c, m):
    global ok
    assert c, m
    ok += 1
verif(dec.get('mammites_recidives') == 1, 'récidive comptée')
verif(dec.get('non_delivrances') == 1 and dec.get('metrites') == 1, 'métrite à J2 = non-délivrance ; à J15 = métrite : %s' % {k: dec.get(k) for k in ('metrites', 'non_delivrances')})
D = o['details']
verif(D['mammites_recidives']['2026-12'][0]['vache'] == '9001' and D['mammites_recidives']['2026-12'][0]['precedente'] == '2026-10-20', 'liste des récidives : vache et mammite d\'avant')
verif(D['non_delivrances']['2026-12'][0] == {'vache': '9002', 'date': '2026-12-04', 'jl': 2, 'maladie': 'metrite'}, 'liste des non-délivrances avec les jours de lactation')
verif(D['metrites']['2026-12'][0]['vache'] == '9003', 'liste des métrites')
print(f'kpi_donnees_test : {ok} vérifications OK')
