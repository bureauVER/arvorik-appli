"""Contrôle avant publication : le dépôt est PUBLIC.
Cherche dans les fichiers suivis par git : identifiants de fichiers Google (Drive, Sheets, Docs), adresses mail,
numéros d'animaux nationaux (FR + 10 chiffres), montants en euros, jetons ou clés.
v0.6.0 : (1) mots de prix (€, prix, coût, tarif, HT…) dans sante6/ et modules/sante6*.js (aucun prix dans la santé v6) ;
(2) noms de vétérinaire ou de clinique dans tous les fichiers (liste en fragments pour que ce fichier ne se signale pas lui-même ;
la variable ARVORIK_NOMS_INTERDITS, séparée par des « ; », ajoute d'autres noms).
Usage : python3 tests/verif_depot_public.py   (code de sortie 1 s'il y a un problème)
Les exceptions connues et voulues sont listées dans PERMIS (avec la raison)."""
import os, re, subprocess, sys

PERMIS = {
    # adresse /exec publique de l'API (elle ne donne accès à rien sans lien personnel, voir config.js)
    'AKfycbwcGqu-NXALIEXoYdJeH5pTJIUE61h7eWxQOiZTm03KcSsUcgS7yisf5xCc_CCcnt9Rcw',
}
MOTIFS = [
    ('identifiant Google', re.compile(r'(?<![A-Za-z0-9_-])1[A-Za-z0-9_-]{32,43}(?![A-Za-z0-9_-])')),
    ('identifiant Google (AKfy)', re.compile(r'AKfy[A-Za-z0-9_-]{30,}')),
    ('adresse mail', re.compile(r'[A-Za-z0-9._%+-]+@(gmail|hotmail|outlook|orange|wanadoo|free|yahoo|laposte)\.[a-z]{2,3}', re.I)),
    ('n° national d\'animal', re.compile(r'\bFR ?\d{10}\b')),
    ('montant en euros', re.compile(r'\b\d+([.,]\d+)?\s?(€|euros?\b)', re.I)),
    ('clé ou jeton', re.compile(r'(api[_-]?key|secret|token|password|mot de passe)\s*[:=]\s*["\'][^"\']{8,}', re.I)),
]
# dans les tests et la démo, les montants inventés sont permis s'ils sont marqués « exemple » ou « FAUX » sur la ligne
TOLERE_SI = re.compile(r'exemple|FAUX|fictif|invent|démo|demo|test', re.I)

# fichiers suivis + fichiers nouveaux pas encore suivis (la santé v6 arrive en fichiers neufs)
fichiers = subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard'], capture_output=True, text=True, check=True).stdout.split('\n')
fichiers = sorted({f for f in fichiers if f})

# mots de prix interdits dans la santé v6 (sauf phrase qui dit justement « aucun prix »)
MOTS_PRIX = re.compile(r'€|\beuros?\b|\bprix\b|\bco[uû]ts?\b|\btarifs?\b|\bHT\b|\bTTC\b|\bmontants?\b|\bfactur', re.I)
NEGATION_PRIX = re.compile(r'aucun|sans|jamais|pas de|ni (de )?(prix|co[uû]t)|interdit|onglet', re.I)
def zone_prix(f):
    return f.startswith('sante6/') or (f.startswith('modules/sante6') and f.endswith('.js'))

# noms de vétérinaire / clinique : fragments, pour ne pas écrire le nom en clair dans ce fichier
NOMS = ['Si' + 'mon', 'Argu' + 'enon', 'Yan' + 'nick']
NOMS += [n.strip() for n in os.environ.get('ARVORIK_NOMS_INTERDITS', '').split(';') if n.strip()]
MOTIF_NOMS = re.compile(r'\b(' + '|'.join(re.escape(n) for n in NOMS) + r')\b|\bDr\.? [A-Z][a-zé]+', re.I)
FICHIERS_NOMS_PERMIS = {'tests/verif_depot_public.py', 'tests/sante6_noms_test.js'}
problemes = []
for f in fichiers:
    if f.endswith(('.png', '.jpg', '.jpeg', '.ico', '.webp', '.pdf')):
        continue
    try:
        texte = open(f, encoding='utf-8').read()
    except (UnicodeDecodeError, FileNotFoundError):
        continue
    for n, ligne in enumerate(texte.splitlines(), 1):
        if zone_prix(f) and MOTS_PRIX.search(ligne) and not NEGATION_PRIX.search(ligne):
            problemes.append(f'{f}:{n}: mot de prix dans la santé v6 : {MOTS_PRIX.search(ligne).group(0)}')
        if f not in FICHIERS_NOMS_PERMIS and not f.startswith('.git/'):
            mn = MOTIF_NOMS.search(ligne)
            if mn and not re.match(r'\bDr\.? [a-zé]', mn.group(0)):
                problemes.append(f'{f}:{n}: nom de vétérinaire ou de clinique : {mn.group(0)}')
        for nom, motif in MOTIFS:
            for m in motif.finditer(ligne):
                if m.group(0) in PERMIS:
                    continue
                if nom == 'montant en euros' and (f.startswith(('tests/', 'docs/')) or TOLERE_SI.search(ligne)):
                    continue
                if nom == 'identifiant Google' and not re.search(r'[A-Z]', m.group(0)) :
                    continue
                problemes.append(f'{f}:{n}: {nom} : {m.group(0)[:60]}')
for p in problemes:
    print(p)
print(f'{len(fichiers)} fichiers lus, {len(problemes)} problème(s)')
sys.exit(1 if problemes else 0)
