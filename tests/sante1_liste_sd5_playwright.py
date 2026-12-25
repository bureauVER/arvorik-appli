"""SD-5 : une vache qui a déjà un traitement dans Horizon le dit en tête de sa carte (sans produit ni dose).
   python3 tests/sante1_liste_sd5_playwright.py"""
from sante1_liste_commun import Test, jour, liste, vache


def main():
    T = Test('sante1_liste_sd5')
    hier = jour(-1); jm = f'{hier:%d/%m}'
    for v6 in ('non', 'tous'):
        q = 'v6 ouverte' if v6 == 'tous' else 'v6 fermée'
        c, p, _ = T.telephone(liste([
            vache('8801', traitement={'maladie': 'Maladie inventée', 'debut': str(hier), 'fin': ''}),
            vache('8802'),
            vache('8803', traitement={'maladie': 'Maladie inventée', 'debut': '', 'fin': ''})]), v6=v6)
        carte = lambda n: p.locator(f'.vache.bv[data-n="{n}"]')
        att = f'Déjà traitée le {jm} (noté dans Horizon).'
        t = carte('8801').inner_text()
        T.note(att in t, f'{q} : 8801 « {att} »')
        lignes = [x.strip() for x in t.split('\n') if x.strip()]
        T.note(att in lignes and all(lignes.index(att) < i for i, x in enumerate(lignes) if 'robot 101' in x or 'Lait en baisse' in x), f'{q} : en tête de la carte, avant les chiffres')
        T.note('Déjà traitée' not in carte('8802').inner_text(), f'{q} : 8802 sans traitement : rien d\'écrit')
        T.note('Déjà traitée (noté dans Horizon).' in carte('8803').inner_text(), f'{q} : 8803 sans date : dit sans inventer de date')
        T.propre(p, q); c.close()
    T.fin()


if __name__ == '__main__':
    main()
