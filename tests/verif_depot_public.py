"""Contrôle avant publication : le dépôt est PUBLIC.
Cherche dans les fichiers suivis par git : identifiants de fichiers Google (Drive, Sheets, Docs), adresses mail,
numéros d'animaux nationaux (FR + 10 chiffres), montants en euros, jetons ou clés.
Usage : python3 tests/verif_depot_public.py   (code de sortie 1 s'il y a un problème)
Les exceptions connues et voulues sont listées dans PERMIS (avec la raison)."""
import re, subprocess, sys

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

fichiers = subprocess.run(['git', 'ls-files'], capture_output=True, text=True, check=True).stdout.split()
problemes = []
for f in fichiers:
    if f.endswith(('.png', '.jpg', '.jpeg', '.ico', '.webp', '.pdf')):
        continue
    try:
        texte = open(f, encoding='utf-8').read()
    except (UnicodeDecodeError, FileNotFoundError):
        continue
    for n, ligne in enumerate(texte.splitlines(), 1):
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
