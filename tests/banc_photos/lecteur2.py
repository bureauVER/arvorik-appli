"""Place du 2e lecteur (lot 2 : une lecture par Claude, sur le serveur). ICI TOUT EST SIMULÉ :
aucun appel, aucune clé, l'image n'est même pas ouverte. Le jour venu, on remplace le corps de lecteur2 ;
la règle d'accord (accord) et le tableau du banc ne changent pas.
Les taux ci-dessous sont INVENTÉS : ils servent à essayer le tableau, ils ne disent rien du vrai lecteur."""
import random

TAUX = {'juste': 0.90, 'null': 0.07}          # le reste (3 %) : un chiffre faux ; exemple inventé
CONFUSIONS = {'0': '8', '1': '7', '2': '3', '3': '9', '4': '9', '5': '6', '6': '5', '7': '1', '8': '0', '9': '3'}


def lecteur2(image, verite=None, graine=2026):
    """lecteur2(image) → {'poids': nombre ou None}. « verite » n'existe que pour la simulation."""
    if verite is None:
        return {'poids': None}
    r = random.Random(f'{graine}/{image}'); t = r.random()
    if t < TAUX['juste']:
        return {'poids': verite}
    if t < TAUX['juste'] + TAUX['null']:
        return {'poids': None}
    s = list(str(verite)); i = r.choice([k for k, c in enumerate(s) if c.isdigit()])
    s[i] = CONFUSIONS[s[i]]
    return {'poids': float(''.join(s))}


def accord(a, b):
    """règle du lot 2 : un chiffre n'est proposé que si les deux lecteurs disent le même"""
    if a is None and b is None: return 'aucun ne lit', None
    if b is None: return 'un seul lit : téléphone', None
    if a is None: return 'un seul lit : lecteur 2', None
    return ('accord', a) if a == b else ('désaccord', None)
