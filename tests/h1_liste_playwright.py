"""APPLI-18, H-1 : « Bovins à consulter » : ordre des titres, carte complète, fait aujourd'hui, suivies, liste absente, liste de 27 h,
   « Signaler » par lien, salarié et Kevin, ancienne réponse sans les champs neufs. Vaches et produits INVENTÉS.
   python3 tests/h1_liste_playwright.py"""
import datetime, json
from sante2_commun import Essai, att, iso, liste, vache, jour

P = lambda t, autres=(): {'texte': t, 'source': 'regles', 'autres': list(autres)}


def carte_complete():
    return att('Suspicion mammite · arrière droit · grave', 'a_examiner', gravite='grave', rang='urgence', maladie='mammite',
               prediag=P('Mammite possible, arrière droit', ['boiterie : la faire marcher']),
               chiffres=[{'nom': 'Ingestion', 'texte': 'Ingestion : 50 % de sa normale'}, {'nom': 'T° du lait', 'texte': 'T° du lait : + 1,2 °C'}],
               donnes=[{'produit': 'Produit X', 'date': str(jour(-3)), 'heure': '07:00', 'source': 'horizon'}, {'produit': 'Produit Y', 'date': str(jour()), 'heure': '06:40', 'source': 'appli'}],
               aimants=[], fait=None, reforme=None)


def monde(**plus):
    fait = {'reponse': 'TRAITEE', 'par': 'Élise', 'quand': datetime.datetime.now().replace(second=0, microsecond=0).isoformat(), 'texte': 'Produit X'}
    v = [
        vache('9801', robot='102', nom='Démo – Pré-diagnostic : ancien', attention=carte_complete()),
        vache('9802', attention=att('À examiner · lait', 'a_examiner', rang='voir', prediag=P('Pas de maladie reconnue. Lait à 80 % de sa normale. À examiner.'))),
        vache('9803', attention=att('À pousser · pas traite depuis 14 h', 'a_pousser', rang='suivie', retard_h=14, a_pousser={'texte': 'À pousser au robot', 'heures': 14, 'jours_ok': 0}, prediag=P('Pas de maladie reconnue. À examiner.'))),
        vache('9804', attention=att('À examiner', 'a_examiner', rang='faite', fait=fait, prediag=P('Boiterie possible'))),
        vache('9805', mesures={'dernieres_24h': {'lait': 39, 'rumination': 490, 'ingestion': 150}}, normale={'lait': 40, 'rumination': 500, 'ingestion': 300},
              attention=att('À surveiller · ingestion', 'a_surveiller', rang='suivie', prediag=P('Pas de maladie reconnue. Ingestion à 50 % de sa normale. À examiner.'))),
    ]
    return liste(v, quand=iso(0), **plus)


def noms(p):
    return p.evaluate("""[...document.querySelectorAll('#v-module .sa-titre, #v-module .vache.bv')].map(e => e.dataset.n || e.textContent.trim())""")


def main():
    T = Essai('h1_liste')
    controle = {'sante.a_revoir': {'dus': [{'j': 3, 'retard': 0, 'soin': {'id': 's1', 'animal': '9806', 'categorie': 'génisse', 'date': str(jour(-3)), 'probleme_nom': 'Métrite'}}]},
                'sante.signales': {'signales': [{'id': 'S1', 'animal': '9807', 'categorie': 'vache', 'motifs': [], 'motifs_txt': 'Boite', 'remarque': '', 'prenom': 'Elise', 'heure': '07:05'}]}}
    m0 = monde(lots=[{'lot': 'G2', 'animaux': ['9840', '9841'], 'texte': 'Génisses du lot G2 : 2 mangent moins. Regarde d\'abord la ration, l\'eau et l\'auge. Après, chaque génisse.'}],
               attentes=[{'id': 'a1', 'animal': '9808', 'categorie': 'vache', 'pourquoi': 'à revoir', 'test': 'bhb', 'geste': ''}],
               lait_separe_avis=[{'animal': '9801', 'appel': 'x', 'texte': ''}])
    c, p, m = T.ouvrir(m0, reponses=controle)
    o = noms(p)
    T.note(o == ['Urgences', '9801', "À voir aujourd'hui", '9807', '9808', '9802', 'Contrôles', '9806', 'À pousser au robot', '9803', "Faites aujourd'hui", '9804', 'Suivies par Horizon (1)', '9805'], f'ordre des titres : {o}')
    k = p.locator('.vache[data-n="9801"]')
    t = k.inner_text()
    for x in ('robot 102', 'On pense à : Mammite possible, arrière droit', 'Aussi : boiterie : la faire marcher', 'Ingestion : 50 % de sa normale · T° du lait : + 1,2 °C',
              f'Déjà donné : Produit X le {jour(-3):%d/%m} · Produit Y ce matin'):
        T.note(x in t, f'carte complète : « {x} »')
    T.note('Pré-diagnostic' not in t and t.count('On pense à') == 1, 'nom collé par le PC : nettoyé, une seule fois')
    T.note(k.locator('[data-act=diag]').inner_text() == 'Commencer' and k.locator('[data-act=note]').inner_text() == 'Note ou vocal' and k.locator('[data-act=autre]').inner_text() == 'Autre', '[Commencer] [Note ou vocal] [Autre]')
    sans = p.evaluate("[...document.querySelectorAll('#v-module .vache.bv')].filter(c => !/On pense à : \\S/.test(c.textContent)).map(c => c.dataset.n)")
    T.note(sans == [], f'aucune carte sans pré-diagnostic {sans}')
    T.note('On pense à : Boite' in p.locator('.vache[data-n="9807"]').inner_text(), 'signalée sans données : ce que la personne a dit')
    T.note('On pense à : Métrite' in p.locator('.vache[data-n="9806"]').inner_text(), 'contrôle : la maladie soignée')
    f = p.locator('.vache[data-n="9804"]')
    t = f.inner_text()
    T.note('TRAITÉE' in t and 'par Élise à' in t and f.locator('[data-act=diag]').is_hidden(), 'faite : TRAITÉE, par qui, boutons cachés')
    f.locator('[data-act=rouvrir]').click()
    T.note(f.locator('[data-act=diag]').is_visible() and f.locator('[data-act=rouvrir]').count() == 0, '« Rouvrir » rend les boutons')
    T.note('Génisses du lot G2 : 2 mangent moins.' in T.texte(p), 'carte de lot')
    a = p.locator('.vache[data-n="9808"]')
    T.note('Test à faire : BHB' in a.inner_text() and a.locator('[data-act=test6]').count() == 0 and a.locator('[data-act=diag]').count() == 1, 'attente due sans l\'écran de H-7 : le diagnostic normal')
    p.locator('.sa-groupe[data-bloc=suivies] > summary').click()
    t = p.locator('.vache[data-n="9805"]').inner_text()
    T.note('Revenu : lait, rumination' in t and 'Pas revenu : ingestion à 50 % de sa normale' in t and 'À examiner.' not in t, f'suivie : ce qui est revenu, ce qui ne l\'est pas : {t!r}')
    T.note('Horizon lu à ' in T.texte(p), 'heure de lecture d\'Horizon en haut')
    T.note('4 à voir, 1 à pousser, 1 faite, 1 suivie.' in T.texte(p) or '5 à voir, 1 à pousser, 1 faite, 1 suivie.' in T.texte(p), 'le compte : ' + p.locator('.bv-compte').inner_text())
    petits = p.evaluate("[...document.querySelectorAll('#v-module .vache.bv button, #v-module .vache.bv summary')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.textContent.trim())")
    T.note(petits == [], f'boutons de 44 px au moins {petits}')
    T.large(p, 'salarié'); T.capture(p, 'h1_entier', plein=True)
    c.close()

    c, p, m = T.ouvrir(monde(), qui='Kevin')
    T.note(noms(p)[:2] == ['Urgences', '9801'], 'Kevin : les urgences en haut'); T.large(p, 'Kevin'); c.close()

    for quoi, s in (('liste absente', {}), ('liste illisible', {'erreur': 'illisible'})):
        c, p, m = T.ouvrir(s)
        t = T.texte(p)
        T.note("La liste d'Horizon n'est pas arrivée. On ne sait pas s'il y a des vaches à voir. Préviens Kevin." in t and 'Aucun bovin' not in t and 'Rien à voir' not in t, f'{quoi} : dit qu\'on ne sait pas')
        c.close()

    vieille = monde(); vieille['genere'] = iso(27)
    c, p, m = T.ouvrir(vieille)
    t = T.texte(p)
    T.note(p.locator('#v-module .bv-grise, #v-module > section.bv-grise').count() >= 1 and 'Diagnostic à la main seulement' in t and 'Aucun bovin' not in t, 'liste de 27 h : grisée')
    T.note('depuis 14 h' not in t and p.locator('.vache[data-n="9801"] [data-act=diag]').inner_text() == 'Diagnostic à la main', 'heures cachées, diagnostic à la main')
    c.close()

    c, p, m = T.ouvrir(monde())
    p.evaluate("window.ARVORIK.socle.aller('vaches_voir', {signaler: '1'})"); p.wait_for_timeout(1500)
    T.note(p.locator('#bv-sig #bv-num').count() == 1, '« ?signaler=1 » ouvre « Signaler un bovin »')
    T.large(p, 'signaler'); c.close()

    # ancienne réponse (gardée, ou ancien serveur) : aucun champ neuf
    ancien = liste([vache('9811', nom='Lila (Pré-diagnostic : cétose possible)', attention=att('À examiner')),
                    vache('9812', pourquoi=['Pré-diagnostic : mammite en voie de guérison'], mesures={'dernieres_24h': {'lait': 39, 'ingestion': 100}}, normale={'lait': 40, 'ingestion': 300}, attention=att('À examiner')),
                    vache('9813', pourquoi=[], suspicions=[{'motif': 'Trouble à voir'}]), vache('9814', pourquoi=[])])
    c, p, m = T.ouvrir(ancien)
    t = {n: p.locator(f'.vache[data-n="{n}"]').inner_text() for n in ('9811', '9812', '9813', '9814')}
    T.note('On pense à : cétose possible' in t['9811'] and 'Pré-diagnostic' not in t['9811'], 'ancien serveur : texte du PC lu dans le nom')
    T.note('On pense à : Soignée, mais pas revenue à la normale : la revoir.' in t['9812'] and 'guérison' not in t['9812'], 'jamais « en guérison » à tort : ' + t['9812'].split('\n')[1])
    T.note('On pense à : Trouble à voir' in t['9813'], 'motif d\'Horizon')
    T.note('On pense à : Pas de maladie reconnue. À examiner.' in t['9814'], 'rien de reconnu')
    c.close()
    T.fin()


if __name__ == '__main__':
    main()
