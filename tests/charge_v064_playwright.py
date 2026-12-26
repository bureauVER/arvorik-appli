"""v0.6.4 – « Je charge » en liste (390 × 844, vrai socle, serveur et lecteur de photo imités ; plan du cahier des charges).
   CHROME=/opt/pw-browsers/chromium python3 tests/charge_v064_playwright.py [dossier des captures]
   1. n'importe quel ordre, sans blocage ; mélange quand tout est fait ; additifs après le mélange ; la photo suit l'aliment choisi ;
   2. cas normal : 1 toucher par aliment (v0.6.7 : le poids lu se garde tout seul, plus de « C'est bon ») ; petit écart noté, rien ne bouge ; gros manque : « Je complète » / « Je continue » ;
   3. écran 6 « avant → après », un seul message à Kevin, son état vrai ; « Appelle Kevin » ; aucun message si le chauffeur est Kevin ;
   4. corriger, annuler, repeser : le reste recalculé, action melangeuse.corriger du contrat ; plus possible après « Terminé » ;
   5. fin : l'état de l'auge en un toucher ; 6. chargement de la 0.6.3 repris ; 7. serveur encore en 0.6.1 ;
   8. réseau coupé du début à la fin ; 9. page rechargée en pleine correction ; 10. mode démo (tests/alim.html) ;
   11. petit écart après un trop : aucun écran ; vrai 2e trop ; « Appelle Kevin » après un premier message ;
   12. analyses de matière sèche pas lues (ms_alerte) : dit au-dessus du bouton, pendant tout le chargement, sur « Ration » de Kevin."""
import copy, json, os, pathlib, re, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pesee_v063_playwright as Q
from pesee_v063_playwright import Tel, lisse, serveur
from playwright.sync_api import sync_playwright, expect

RACINE = pathlib.Path(__file__).resolve().parent.parent
Q.CAPT = CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/charge_v064'); CAPT.mkdir(parents=True, exist_ok=True)
note, ok, ko = Q.note, Q.ok, Q.ko
NOMS = [('Foin broyé', 358), ('Orge-farine', 164), ('Minéral', 315), ('Herbe silo 2', 2948), ('Dual Soy', 670), ('Maïs Plémy', 3218), ('Maïs silo 4', 2327)]
FOIN, ORGE, MIN, HERBE, SOJA, PLEMY, SILO4 = range(7)
PLAN = copy.deepcopy(Q.PLAN)
PLAN['tournees'][0].update(calcul='appli', plafond=10000, plafondMax=10500, lignes=[{'code': f'T{i}', 'aliment': a, 'cible': c, 'ms': 50} for i, (a, c) in enumerate(NOMS)])
nb = lambda x: int(re.sub(r'\D', '', x) or 0)


class T4(Tel):
    def __init__(self, nav, base, plan=None, **o): super().__init__(nav, base, plan or PLAN, **{'version': '0.6.4', **o})
    def commencer(self): self.p.click('#mg-go'); self.p.wait_for_selector('.mg-mode .mg-liste')
    def choisir(self, i): self.p.click(f'.mg-liste [data-ligne="{i}"] .mg-al'); self.p.wait_for_timeout(80)
    def peser(self, kg, i=None):
        if i is not None and self.cur() != i: self.choisir(i)
        self.garder(kg); self.p.wait_for_timeout(100)
    def cur(self): return self.p.evaluate("Number((document.querySelector('.mg-liste .cur') || {dataset: {}}).dataset.ligne ?? -1)")
    def cible(self, i): return nb(self.p.locator(f'.mg-liste [data-ligne="{i}"]').nth(2).inner_text())
    def cibles(self): return [self.cible(i) for i in range(self.p.locator('.mg-liste .mg-al').count())]
    def pese(self, i): return lisse(self.p.locator(f'.mg-liste [data-ligne="{i}"]').nth(3).inner_text())
    def de(self, a): return [d for d in self.appels if d.get('action') == a]
    def texte(self, s): return lisse(self.p.inner_text(s))
    def info(self): return self.texte('#mg-info') if self.p.locator('#mg-info').count() else ''
    def corriger(self, i, kg):
        self.p.click(f'.mg-liste [data-ligne="{i}"] .mg-al'); self.p.click('#mg-corpoids'); self.p.fill('#mg-cor', str(kg)); self.p.click('#mg-corok'); self.p.wait_for_timeout(250)
    def annuler(self, i): self.p.click(f'.mg-liste [data-ligne="{i}"] .mg-al'); self.p.click('#mg-corannul'); self.p.wait_for_timeout(250)
    def ch(self): return self.p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03'))")


def ordre_libre(T):
    t = T(); p = t.p; t.commencer()
    note(t.cur() == FOIN and 'Foin broyé' in t.texte('.pe-prendre'), f"1. un aliment proposé d'avance, son nom sur le bouton photo ({t.texte('.pe-prendre')!r})")
    p.wait_for_timeout(200); b = p.locator('.pe-prendre').bounding_box()
    note(b['y'] + b['height'] <= 844, '1. liste et bouton photo sur un seul écran, sans faire défiler'); t.image('3_liste.png')
    t.peser(360, FOIN); t.peser(164, ORGE); note(t.cur() == MIN and t.pese(ORGE).startswith('✔ 164'), '1. foin puis orge avant le minéral : pas de blocage')
    for i, k in ((SILO4, 2327), (SOJA, 670), (HERBE, 2948)): t.peser(k, i)
    note([d['ordre'] for d in t.pesees()] == [1, 2, 7, 5, 4] and [d['seq'] for d in t.pesees()] == [1, 2, 3, 4, 5], f"1. ordre choisi : place dans la liste et rang réel envoyés ({[(d['ordre'], d['seq']) for d in t.pesees()]})")
    note(t.cur() == MIN and p.locator('#mg-melok').count() == 0, '1. le mélange attend les aliments oubliés')
    # la photo est prise, puis on se rend compte que c'est du Plémy
    t.lire(3218); t.dernier = None; t.photo(); t.attendre_lu("Je n'arrive pas à lire"); t.retenir.add('melangeuse.lire'); t.lire(3218); t.photo(); t.attendre_lu('Je vérifie'); n0 = len(t.pesees()); t.choisir(PLEMY); t.attendre(lambda: len(t.pesees()) > n0); t.lacher()
    note('Maïs Plémy 3 218 kg' in t.texte('#mg-garde'), f"1. mauvais aliment : on touche le bon, la photo suit, le chiffre colle au prévu : gardé ({t.texte('#mg-garde')!r})")
    note(t.pesees()[-1]['ordre'] == 6 and bool(t.pesees()[-1]['photo']), '1. poids et photo rangés sur le bon aliment')
    p.click('#mg-zero'); p.wait_for_selector('#mg-melok'); note(t.pese(MIN).startswith('✔ 0'), '1. le dernier « pas chargé » : le mélange est proposé')
    # additifs : après le mélange et l'étape « Distribue d'abord »
    pm = copy.deepcopy(PLAN); pm['tournees'] = [{'id': 'PREMIX', 'titre': 'Prémix', 'court': 'Prémix', 'lots': ['GEN_HANGAR', 'PREPA'], 'jours': 1, 'repartition': {'GEN_HANGAR': 1}, 'melangeApres': 1,
        'lignes': [{'code': 'A', 'aliment': 'Paille', 'cible': 300, 'ms': 85}, {'code': 'B', 'aliment': 'Foin', 'cible': 200, 'ms': 85}, {'code': 'Z', 'aliment': 'ZeoBooster', 'cible': 10, 'ms': '', 'lot': 'PREPA', 'avant': "Distribue d'abord au hangar."}]}]
    t = T(plan=pm); p = t.p; t.commencer(); t.choisir(2)
    note(t.cur() == 0 and "D'abord" in t.texte('#mg-msg'), '1. additif touché trop tôt : on le dit')
    t.peser(200, 1); t.peser(300, 0); p.click('#mg-melok'); p.click('#mg-av'); note('ZeoBooster' in t.texte('.mg-alim'), "1. additif : après le mélange et « Distribue d'abord… »")
    t.lire(9); t.photo(); p.wait_for_selector('[data-manque]'); note('Il manque 1 kg' in t.texte('#mg-manque'), '1. ZeoBooster 9 pour 10 : ± 5 %, pas de tolérance de 10 kg')
    p.click('[data-manque=continue]'); p.wait_for_selector('[data-auge]'); note(not t.err, f'1. aucune erreur de page {t.err[:2]}')


def touchers(T):
    t = T(); p = t.p; t.commencer()
    p.evaluate("window.__touchers = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__touchers++; }, true)")
    for a, k in NOMS: t.peser(k)
    p.wait_for_selector('#mg-melok'); n = p.evaluate('window.__touchers')
    note(n == 7 and len(t.pesees()) == 7 and not t.dialogues, f'2. cas normal : {n} touchers pour 7 aliments (1 par aliment, 2 avant)')
    t = T(); p = t.p; t.commencer(); t.peser(360); t.peser(170); d = t.pesees()[1]
    note('170 kg pour 164 prévus. Noté, rien ne change.' in t.info() and t.cibles() == [c for _, c in NOMS] and d['horsTolerance'] is False, f'2. petit écart : noté, aucun kilo ne bouge ({t.info()!r})')
    t.lire(255); t.photo(); p.wait_for_selector('[data-manque]'); p.wait_for_timeout(150)
    note('Il manque 60 kg' in t.texte('#mg-manque') and len(t.pesees()) == 2, '2. gros manque : « Il manque 60 kg », rien de parti'); t.image('4_manque.png')
    p.click('[data-manque=complete]'); p.wait_for_timeout(150); note('Ajoute 60 kg, sans remettre à zéro' in t.lu() and p.locator('.pe-apercu.hide').count() == 1, f'2. « Je complète » : nouvelle photo demandée ({t.lu()!r})')
    t.peser(315); note(t.pesees()[-1]['net'] == 315 and t.pesees()[-1]['ordre'] == 3 and len(t.pesees()) == 3, '2. complété : une seule pesée, 315')
    t.lire(2000); t.photo(); p.click('[data-manque=continue]'); p.wait_for_timeout(200)
    note(t.pesees()[-1]['net'] == 2000 and t.cibles()[SOJA:] == [670, 3218, 2327], '2. « Je continue » : noté, rien n\'est recalculé'); note(not t.err, f'2. aucune erreur de page {t.err[:2]}')


def trop(T):
    t = T(); p = t.p; t.commencer(); t.peser(360); t.retenir.add('messages.envoyer'); t.lire(235); t.photo(); p.click('#mg-bon'); p.wait_for_selector('#mg-compris')
    note('envoi en cours' in t.texte('#mg-msgk'), f"3. message en route : pas dit « parti » ({t.texte('#mg-msgk')!r})"); t.lacher(); expect(p.locator('#mg-msgk')).to_have_text('Message à Kevin : parti.')
    l = [lisse(x) for x in p.locator('.mg-t6 tbody tr').all_inner_texts()]; txt = t.texte('#mg-action'); t.image('6_trop.png')
    note(l == ['Minéral 315 329 kg', 'Herbe silo 2 2 948 3 081 kg', 'Dual Soy 670 700 kg', 'Maïs Plémy 3 218 3 363 kg', 'Maïs silo 4 2 327 2 432 kg'], f'3. avant → après : {l}')
    note('Orge-farine : 235 kg pour 164 prévus.' in txt and "L'équilibre complet n'est pas possible sans dépasser 10 500 kg" in txt and 'Total mélangeuse 10 500 kg' in txt, '3. les textes de l\'écran 6')
    m = t.de('messages.envoyer'); note(len(m) == 1 and m[0]['a'] == 'kevin' and m[0]['heures'] is False and '235 kg pour 164' in m[0]['texte'], f"3. un message à Kevin, tout de suite : {m[0]['texte']!r}")
    t.ouvrir(1); note(p.is_visible('#mg-compris') and 'parti' in t.texte('#mg-msgk'), '3. page rechargée : l\'écran 6 est encore là'); p.click('#mg-compris')
    note(t.cibles()[MIN:] == [329, 3081, 700, 3363, 2432] and 'Reste 9 905 kg' in t.texte('#mg-compte'), '3. nouveaux kilos dans la liste')
    for i, k in ((MIN, 255), (HERBE, 3000)):
        t.lire(k); t.photo(); p.click('[data-manque=continue]'); p.wait_for_timeout(200)
    t.peser(3350, PLEMY); t.lire(650); t.photo(); p.click('[data-manque=continue]'); p.wait_for_timeout(200)
    note(t.cible(SILO4) == 2432 and '10 282 kg' in t.texte('.mg-mode-plan summary'), f"3. des manques ensuite : le silo 4 reste à 2 432 ({t.texte('.mg-mode-plan summary')!r})")
    # sans réseau : « gardé », puis « parti » ; deuxième trop : pas de deuxième message
    t = T(); p = t.p; t.commencer(); t.ctx.set_offline(True); t.peser(235, ORGE); note('gardé sur le téléphone' in t.texte('#mg-msgk'), '3. sans réseau : « gardé »')
    t.ctx.set_offline(False); expect(p.locator('#mg-msgk')).to_have_text('Message à Kevin : parti.'); p.click('#mg-compris'); t.peser(3600, PLEMY); p.wait_for_selector('#mg-compris'); p.wait_for_timeout(200)
    note(len(t.de('messages.envoyer')) == 1, '3. deuxième trop du chargement : pas de deuxième message')
    # équilibre possible : pas de message
    petit = copy.deepcopy(PLAN)
    for l in petit['tournees'][0]['lignes']: l['cible'] /= 2
    t = T(plan=petit); p = t.p; t.commencer(); t.peser(98, ORGE); note('Le reste monte dans les mêmes proportions' in t.texte('#mg-action') and not t.de('messages.envoyer') and '5 976 kg' in t.texte('.mg-tot6'), '3. équilibre possible : le reste monte, pas de message')
    # très gros trop
    t = T(); p = t.p; t.commencer(); t.peser(4718, PLEMY); txt = t.texte('#mg-action'); t.image('6_appelle.png')
    note('Appelle Kevin.' in txt and 'La mélangeuse ferait 11 500 kg' in txt and '2 327 2 327 kg' in txt, '3. Plémy + 1 500 : « Appelle Kevin », le reste au plan de départ'); note(len(t.de('messages.envoyer')) == 1, '3. et Kevin a un message')
    p.click('#mg-compris'); note(t.cibles()[:5] == [358, 164, 315, 2948, 670], '3. aucune cible sous le plan de départ')
    t = T(prenom='Kevin', role='kevin'); p = t.p; t.commencer(); t.peser(235, ORGE); p.wait_for_selector('#mg-compris'); p.wait_for_timeout(200)
    note(not t.de('messages.envoyer') and t.texte('#mg-msgk') == '', '3. le chauffeur est Kevin : pas de message'); note(not t.err, f'3. aucune erreur de page {t.err[:2]}')


def tolere_apres_plafond(T):
    A = ((360, FOIN), (235, ORGE))
    t = T(); p = t.p; t.commencer(); [t.peser(*x) for x in A]; p.click('#mg-compris'); t.peser(330)
    note(p.locator('#mg-compris').count() == 0 and t.cur() == HERBE and t.cibles()[HERBE:] == [3081, 700, 3363, 2432] and 'Noté, rien ne change' in t.info() and 'Appelle' not in t.texte('.mg-mode'), f'11. à 10 500, puis minéral 330 pour 329 : la liste continue, aucun écran ({t.info()!r})')
    t.image('11_330.png'); t.corriger(MIN, 335); note(p.locator('#mg-compris').count() == 0 and t.cible(SILO4) == 2432, '11. corrigé à 335 : pas d\'écran non plus')
    note(len(t.de('messages.envoyer')) == 1, '11. et pas d\'autre message')
    # vrai 2e trop : le reste baisse, et l'écran le dit ; pas de faux « message parti »
    t.peser(3500, PLEMY); txt = t.texte('#mg-action'); note('Le reste baisse pour tenir 10 500 kg' in txt and 'Appelle' not in txt and 'Total mélangeuse 10 500 kg' in txt, f'11. vrai 2e trop : {txt[:200]!r}')
    note('Pas de nouveau message' in t.texte('#mg-msgk') and len(t.de('messages.envoyer')) == 1, f"11. {t.texte('#mg-msgk')!r}"); p.click('#mg-compris')
    # vrai « Appelle Kevin » après un premier message : un deuxième message, une seule fois, avec son propre état
    t = T(); p = t.p; t.commencer(); [t.peser(*x) for x in A]; expect(p.locator('#mg-msgk')).to_have_text('Message à Kevin : parti.'); p.click('#mg-compris')
    t.retenir.add('messages.envoyer'); t.lire(4200); t.choisir(PLEMY); t.photo(); p.click('#mg-bon'); p.wait_for_selector('#mg-compris'); txt = t.texte('#mg-action'); t.image('11_appelle.png')
    note('Appelle Kevin.' in txt and 'Le reste revient au plan de départ' in txt and 'plus que 10 500 kg' in txt, f'11. trop qui ne tient pas : {txt[:200]!r}')
    note('parti.' not in t.texte('#mg-msgk'), f"11. deuxième message en route : pas dit « parti » ({t.texte('#mg-msgk')!r})"); t.lacher(); expect(p.locator('#mg-msgk')).to_have_text('Message à Kevin : parti.')
    m = t.de('messages.envoyer'); note(len(m) == 2 and 'attend ta réponse' in m[1]['texte'] and 'attend ta réponse' not in m[0]['texte'], '11. deux messages : l\'équilibre, puis « Appelle Kevin »')
    p.click('#mg-compris'); t.peser(3300, HERBE); note('Appelle Kevin' in t.texte('#mg-action') and len(t.de('messages.envoyer')) == 2 and 'Pas de nouveau message' in t.texte('#mg-msgk'), '11. encore un trop : pas de troisième message, et l\'écran le dit')
    # trop pas plafonné, puis petit écart (E2)
    t = T(); p = t.p; t.commencer(); t.peser(3094, HERBE); p.click('#mg-compris'); t.peser(181, ORGE); txt = t.texte('.mg-mode')
    note(p.locator('#mg-compris').count() == 0 and 'Appelle' not in txt and 'plus que' not in txt and not t.de('messages.envoyer'), '11. herbe 3 094 puis orge 181 : aucun écran, aucun « 0 kg », aucun message'); note(not t.err, f'11. aucune erreur de page {t.err[:2]}')


CHAMPS = {'id', 'ordre', 'n', 'annule', 'tournee', 'seq', 'code', 'aliment', 'lot', 'cible', 'lu', 'saisi', 'net', 'ecart', 'horsTolerance', 'tolerance', 'lecture', 'corrige', 'heure', 'photo', 'raison', 'marque', 'exemple', 'ration', 'chauffeur'}


def corriger(T):
    t = T(); p = t.p; t.commencer(); t.peser(360); t.peser(235); p.click('#mg-compris'); t.image('5_avant.png')
    p.click('.mg-liste [data-ligne="1"] .mg-al'); note([lisse(x) for x in p.locator('#mg-action button').all_inner_texts()] == ['Corriger le poids', 'Annuler (pas chargé)', 'Retour'], '4. écran 5 : trois boutons'); t.image('5_corriger.png')
    p.click('#mg-corretour'); note(t.pese(ORGE).startswith('✔ 235'), '4. « Retour » : rien ne change')
    t.corriger(ORGE, 164); c = t.de('melangeuse.corriger')
    note(t.cibles()[MIN:] == [315, 2948, 670, 3218, 2327] and 'revient au plan de départ' in t.info(), f'4. orge corrigée à 164 : cibles de départ ({t.cibles()[MIN:]})')
    note(len(c) == 1 and CHAMPS <= set(c[0]) and (c[0]['ordre'], c[0]['n'], c[0]['annule'], c[0]['net'], c[0]['seq'], c[0]['marque']) == (2, 1, False, 164, 2, 'tapé, sans photo') and c[0]['id'] == t.pesees()[0]['id'], '4. melangeuse.corriger : les champs du contrat')
    note(len(t.pesees()) == 2, '4. la pesée d\'origine n\'est pas renvoyée')
    t.annuler(ORGE); c = t.de('melangeuse.corriger'); note((c[1]['n'], c[1]['annule'], c[1]['net'], c[1]['ordre']) == (2, True, 0, 2) and t.cur() == ORGE and 'Chargé 360 kg' in t.texte('#mg-compte') and 'annulé' in t.info(), '4. annulée : plus chargée, proposée de nouveau, n = 2')
    t.peser(235); c = t.de('melangeuse.corriger'); note(p.is_visible('#mg-compris') and len(t.pesees()) == 2 and (c[2]['n'], c[2]['annule'], c[2]['net'], c[2]['marque'], c[2]['seq']) == (3, False, 235, 'lu', 3) and bool(c[2]['photo']), '4. repesée : par « corriger » aussi, n = 3, avec sa photo ; le reste remonte')
    p.click('#mg-compris'); note(t.cible(MIN) == 329, '4. repesée à 235 : 329 de minéral')
    note(len({x['_id'] for x in c}) == 3, '4. chaque correction a son propre numéro d\'envoi')
    # annulée pendant le mélange : le mélange revient quand elle est refaite ; corrigée pendant la distribution : on y reste
    t = T(); p = t.p; t.commencer(); [t.peser(k) for _, k in NOMS]; p.wait_for_selector('#mg-melok'); t.annuler(SOJA)
    note(t.cur() == SOJA and p.locator('#mg-melok').count() == 0, '4. annulée pendant le mélange : à recharger'); t.peser(670); p.click('#mg-melok'); p.click('[data-auge=vide]'); t.corriger(SOJA, 665)
    note(p.is_visible('#mg-fin') and 'Chargé 9 995 kg' in t.texte('#mg-compte'), '4. corrigée pendant la distribution : on y reste')
    p.click('#mg-fin'); p.wait_for_selector('#mg-suiv'); f = t.de('melangeuse.fin')[0]; note([l['net'] for l in f['lignes']][SOJA] == 665, '4. la fin porte le bon poids')
    p.click('.mg-liste [data-ligne="4"] .mg-al'); note('Déjà envoyé, préviens Kevin' in t.texte('#mg-msg') and p.locator('#mg-corpoids').count() == 0, '4. après « Terminé » : « Déjà envoyé, préviens Kevin »')
    # même geste refait après un refus de garder : même numéro ; autre poids : nouveau numéro
    t = T(); p = t.p; t.commencer(); t.peser(360); p.wait_for_timeout(200); t.ctx.set_offline(True); p.evaluate(Q.PLEIN); t.corriger(FOIN, 350); n1 = t.ch()['cor']['envoi']
    note('ni gardé ni envoyé' in t.texte('#mg-msg') and p.input_value('#mg-cor') == '350', '4. ni mémoire ni réseau : dit, et rien de perdu à l\'écran')
    p.click('#mg-corok'); p.wait_for_timeout(200); n2 = t.ch()['cor']['envoi']; p.fill('#mg-cor', '355'); p.click('#mg-corok'); p.wait_for_timeout(200); n3 = t.ch()['cor']['envoi']
    note(n1 == n2 and n3['n'] == n1['n'] + 1 and n3['_id'] != n1['_id'], f"4. même geste : même n ; autre poids : n suivant ({n1['n']}, {n2['n']}, {n3['n']})"); note(not t.err, f'4. aucune erreur de page {t.err[:2]}')


def fin(T):
    t = T(); p = t.p; t.commencer(); [t.peser(k) for _, k in NOMS]; p.click('#mg-melok')
    note([lisse(x) for x in p.locator('[data-auge]').all_inner_texts()] == ['Vide', 'Il en restait un peu', 'Il en restait beaucoup'] and p.locator('#mg-fin, #mg-distdeb').count() == 0, '5. l\'état de l\'auge, et rien d\'autre à toucher')
    p.click('[data-auge=vide]'); note(p.is_visible('#mg-fin') and p.locator('[data-chauffe]').count() == 0 and 'Distribution en cours' in t.texte('#mg-action'), '5. un toucher : la distribution commence ; auge vide = pas de « Ça chauffait ? »')
    p.click('[data-auge=beaucoup]'); p.click('[data-chauffe=oui]'); t.image('7_fin.png'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv'); t.attendre(lambda: t.de('melangeuse.fin')); d = t.de('melangeuse.fin')[0]
    note((d['augeAvant'], d['augeChauffe'], d['origine']) == ('beaucoup', 'oui', 'pesée') and any('Auge avant : il en restait beaucoup, ça chauffait : oui' == e['etape'] for e in d['etapes']) and d['debutDistribution'], f"5. envoyé : {d['augeAvant']}, {d['augeChauffe']}, {d['origine']}, et dans etapes")
    p.wait_for_timeout(300); txt = t.texte('#mg-action'); note('Mélangeuse PESÉE · 10 000 kg' in txt and 'Chargement enregistré' in txt, f'5. {txt[:70]!r}')
    t = T(); p = t.p; t.commencer(); [t.peser(k) for _, k in NOMS]; p.click('#mg-melok'); p.click('[data-auge=un_peu]'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv'); d = t.de('melangeuse.fin')[0]
    note((d['augeAvant'], d['augeChauffe']) == ('un_peu', ''), '5. « Ça chauffait ? » sans réponse : ne bloque pas'); note(not t.err, f'5. aucune erreur de page {t.err[:2]}')


def reprise_063(T):
    t = T(); p = t.p; t.commencer(); t.peser(360); t.peser(235); p.click('#mg-compris'); p.wait_for_timeout(200)
    # ce que la 0.6.3 écrivait : ni rang, ni n° de correction
    p.evaluate("""() => { const k = 'arvorik_mel_v03', c = JSON.parse(localStorage.getItem(k)); ['seq', 'nCorr', 'annul', 'cor', 'trop', 'msgK', 'ev'].forEach(x => delete c[x]);
      c.lignes.forEach(l => { if (l) ['seq', 'tol', 'ev'].forEach(x => delete l[x]); }); localStorage.setItem(k, JSON.stringify(c)); }""")
    t.ouvrir(3); note(t.cur() == MIN and t.cibles()[MIN:] == [329, 3081, 700, 3363, 2432] and t.pese(FOIN).startswith('✔ 360'), f'6. chargement de la 0.6.3 repris, bonnes cibles ({t.cibles()[MIN:]})')
    t.peser(3081, HERBE); note(t.pesees()[-1]['seq'] == 3, '6. la suite continue au rang 3')
    t.corriger(ORGE, 164); note(t.cible(SILO4) == round(2327 * 3081 / 2948), f'6. une pesée de la 0.6.3 se corrige ; l\'herbe (3 081 pour 2 948) devient le « trop », le reste la suit ({t.cible(SILO4)})')
    note(t.de('melangeuse.corriger')[0]['seq'] == 2 and not t.err, f'6. avec son rang ; aucune erreur {t.err[:2]}')


def vieux_serveur(T):
    t = T(version='0.6.1'); p = t.p; t.refuse['melangeuse.corriger'] = 'Action inconnue : melangeuse.corriger'
    t.commencer(); t.peser(360); t.peser(235); p.click('#mg-compris'); t.corriger(ORGE, 164); p.wait_for_timeout(300)
    f = t.file(); note(len(f) == 1 and f[0]['action'] == 'melangeuse.corriger' and not f[0].get('refus') and 'quand le serveur sera à jour' in t.texte('#mg-etats'), f"7. serveur 0.6.1 : correction gardée, et l'écran le dit ({t.texte('#mg-etats')!r})")
    for i in range(MIN, 7): t.peser(NOMS[i][1])
    note(len(t.pesees()) == 7, '7. les pesées suivantes partent quand même'); p.click('#mg-melok'); p.click('[data-auge=vide]'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv'); t.attendre(lambda: t.de('melangeuse.fin'))
    note([l['net'] for l in t.de('melangeuse.fin')[0]['lignes']][ORGE] == 164 and len(t.file()) == 1, '7. la fin part, avec le bon poids ; la correction attend toujours')
    t.refuse.clear(); t.version = '0.6.4'; t.ouvrir(4); t.attendre(lambda: not t.file(), 6000); note(t.file() == [], '7. serveur à jour : la correction part toute seule'); note(not t.err, f'7. aucune erreur de page {t.err[:2]}')


def sans_reseau(T):
    t = T(); p = t.p; t.ctx.set_offline(True); t.commencer(); t.peser(360); t.peser(235); p.click('#mg-compris'); t.corriger(ORGE, 164); t.annuler(FOIN); t.peser(358, FOIN)
    for i in range(MIN, 7): t.peser(NOMS[i][1], i)
    p.click('#mg-melok'); p.click('[data-auge=un_peu]'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv')
    note('gardé sur le téléphone' in t.texte('#mg-action') and not t.pesees(), f'8. tout le chargement sans réseau : gardé ({len(t.file())} saisies)')
    t.ctx.set_offline(False); t.attendre(lambda: not t.file(), 8000); s = [(d['action'].split('.')[1], d.get('ordre'), d.get('n')) for d in t.appels if re.match(r'melangeuse\.(pesee|corriger|fin)', d['action'])]
    note(s == [('pesee', 1, None), ('pesee', 2, None), ('corriger', 2, 1), ('corriger', 1, 1), ('corriger', 1, 2)] + [('pesee', i, None) for i in range(3, 8)] + [('fin', None, None)], f'8. réseau revenu : tout part, une fois, dans l\'ordre {s}')
    note([l['net'] for l in t.de('melangeuse.fin')[0]['lignes']] == [k for _, k in NOMS] and not t.err, f'8. la fin porte les bons kilos {t.err[:2]}')


def recharge(T):
    t = T(); p = t.p; t.commencer(); t.peser(360); t.peser(235); p.click('#mg-compris'); p.click('.mg-liste [data-ligne="1"] .mg-al'); p.click('#mg-corpoids'); p.fill('#mg-cor', '16'); t.ouvrir(5)
    note(p.input_value('#mg-cor') == '16' and 'Orge-farine' in t.texte('#mg-action') and not t.de('melangeuse.corriger'), '9. page rechargée en pleine correction : même écran, chiffre gardé, rien de parti')
    p.fill('#mg-cor', '164'); p.click('#mg-corok'); p.wait_for_timeout(250); note(len(t.de('melangeuse.corriger')) == 1 and t.cible(MIN) == 315, '9. on finit la correction : comptée une fois')
    # une photo en cours, on corrige un autre aliment : la photo est encore là après
    t.lire(255); t.photo(); t.attendre_lu("J'ai lu 255"); t.corriger(FOIN, 355); note("J'ai lu 255 kg" in t.lu() and t.cur() == MIN, '9. corriger un autre aliment ne perd pas la photo en cours')
    t.ouvrir(6); note("J'ai lu 255 kg" in t.lu() and t.pese(FOIN).startswith('✔ 355'), '9. rechargée : photo et correction encore là'); note(not t.err, f'9. aucune erreur de page {t.err[:2]}')


MS_AL = {'cause': 'absente', 'aliments': [{'nom': 'Maïs Plémy', 'ms_utilisee': 35, 'origine': 'Ration_100', 'vl': True}, {'nom': 'Herbe silo 2', 'ms_utilisee': 30.5, 'origine': 'Ration_100', 'vl': True}, {'nom': 'Foin Plémy', 'ms_utilisee': 88, 'origine': 'Réglage Plémy', 'vl': False}]}
MS_TXT = 'Analyse des matières sèches pas lue. La ration est calculée avec les valeurs de base : Maïs Plémy 35 %, Herbe silo 2 30,5 %. '


def ms_pas_lue(T):
    pl = copy.deepcopy(PLAN); pl['ms_alerte'] = MS_AL; pl['vl'] = {'mode': 'semaine', 'cap': 10000, 'vaches': 50, 'melangeuses': [{'num': 1, 'total': 10000}], 'base': [], 'ordre': [], 'semaine': []}
    pl['tournees'].append({'id': 'PLEMY', 'titre': 'Plémy', 'court': 'Plémy', 'lots': ['GEN_PLEMY'], 'jours': 1, 'repartition': {'GEN_PLEMY': 1}, 'lignes': [{'code': 'A', 'aliment': 'Foin', 'cible': 300, 'ms': 85}]})
    al = lambda t: [lisse(x) for x in t.p.locator('.mg-msal').all_inner_texts()]; vu = lambda t: t.p.locator('.mg-msal').count() == 1 and t.p.locator('.mg-msal').is_visible() and al(t) == [MS_TXT + 'Préviens Kevin.']
    t = T(plan=pl); p = t.p; b, a = p.locator('#mg-go').bounding_box(), p.locator('.mg-msal').bounding_box()
    note(al(t) == [MS_TXT + 'Préviens Kevin.'] and 0 <= b['y'] - a['y'] - a['height'] < 30 and p.inner_text('#mg-go') == 'Préparer la mélangeuse', f"12. juste au-dessus de « Préparer la mélangeuse » : {al(t)}")
    p.locator('#mg-go').scroll_into_view_if_needed(); t.image('12_bouton.png'); p.click('[data-t=PLEMY]'); note(al(t) == [], '12. tournée de Plémy (cibles de la feuille) : pas d\'avertissement'); p.click('[data-t=VL]')
    p.click('#mg-avant'); p.wait_for_selector('#av-go'); note(al(t) == [MS_TXT + 'Préviens Kevin.'], '12. aussi sur la page « Avant la mélangeuse »'); p.click('[data-o=chargement]')
    t.commencer(); note(vu(t) and p.locator('.mg-msal').bounding_box()['y'] < 200, '12. « Je charge » : en haut, sans toucher de plus'); t.image('12_charge.png')
    p.wait_for_timeout(200); b = p.locator('.pe-prendre').bounding_box(); note(b['y'] + b['height'] <= 844, '12. le bouton photo reste visible')
    t.lire(360, delai=600); t.photo(); t.attendre_lu('Je lis la photo'); note(vu(t), '12. photo prise : encore là'); t.attendre(lambda: t.pesees()); p.wait_for_timeout(200)
    t.peser(235); note(p.is_visible('#mg-compris') and vu(t), '12. écran « trop chargé » : encore là'); p.click('#mg-compris')
    p.click('#mg-stop'); note(vu(t), '12. en pause : encore là')
    del t.plan['ms_alerte']; t.ouvrir(7); note(vu(t), '12. page rechargée, onglet réparé entre-temps : ce chargement garde l\'avertissement (ses cibles n\'ont pas changé)')
    t = T(plan=pl); p = t.p; t.commencer(); [t.peser(k) for _, k in NOMS]; p.wait_for_selector('#mg-melok'); m = vu(t); p.click('#mg-melok'); p.wait_for_selector('[data-auge]'); note(m and vu(t) and not t.err, f'12. mélange et distribution : encore là {t.err[:2]}')
    k = T(plan=pl, prenom='Kevin', role='kevin'); p = k.p; note(al(k) == [MS_TXT + "Vérifie l'onglet Analyse MS."], f'12. le chauffeur est Kevin : {al(k)}')
    def etat(route):
        d = json.loads(route.request.post_data or '{}')
        if d.get('action') != 'ration.etat': return route.fallback()
        route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(dict({'ok': True, 'version': '0.6.4', 'kevin': True, 'rationJour': {}, 'propositions': []}, **etat.plus)))
    p.route(Q.API + '**', etat); etat.plus = {'ms_alerte': MS_AL}
    p.goto(k.base + 'index.html?x=8#m/ration'); p.wait_for_selector('.ra .mg-tete')
    note(al(k) == [(MS_TXT + "Vérifie l'onglet Analyse MS.").replace('30,5 %.', '30,5 %, Foin Plémy 88 %.')] and p.locator('.mg-msal').bounding_box()['y'] < 400, f"12. écran « Ration » de Kevin, en haut : {al(k)}"); k.image('12_ration.png')
    etat.plus = {}; p.evaluate("Object.keys(localStorage).filter(k => k.startsWith('arvorik_c1_')).forEach(k => localStorage.removeItem(k))"); p.goto(k.base + 'index.html?x=9#m/ration'); p.wait_for_selector('.ra .mg-tete'); note(al(k) == [] and not k.err, f'12. écran « Ration », serveur plus ancien : rien {k.err[:2]}')
    # vieux serveur (pas de champ), tout va bien (null), aliments inconnus (liste vide)
    t = T(version='0.6.3'); v = al(t); t.commencer(); note(v == [] and al(t) == [] and not t.err, f'12. serveur plus ancien : rien ne s\'affiche, aucune erreur {t.err[:2]}')
    pl['ms_alerte'] = None; t = T(plan=pl); v = al(t); t.commencer(); note(v == [] and al(t) == [] and not t.err, '12. analyses lues (null) : rien')
    pl['ms_alerte'] = {'cause': 'vide', 'aliments': []}; t = T(plan=pl); note(al(t) == ['Analyse des matières sèches pas lue. La ration est calculée avec les valeurs de base. Préviens Kevin.'], f'12. aliments inconnus : l\'avertissement reste {al(t)}')


def demo(nav):
    c = nav.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Europe/Paris', locale='fr-FR'); c.set_default_timeout(5000); p = c.new_page(); err = []
    p.on('pageerror', lambda e: err.append(str(e))); p.on('dialog', lambda d: d.accept())
    p.goto((RACINE / 'tests' / 'alim.html').as_uri() + '?melangeuse.temps_melange_min=0&melangeuse.vl_calcul=appli&melangeuse.vl_max_kg=10000&qui=Kevin&vue=melangeuse'); p.click('#mg-10t'); p.wait_for_selector('.mg-liste')
    n = p.locator('.mg-liste .mg-al').count(); lire = lambda i: nb(p.locator(f'.mg-liste [data-ligne="{i}"]').nth(2).inner_text()); avant = [lire(i) for i in range(n)]; j = max(range(1, n), key=lambda i: -avant[i])
    p.click(f'.mg-liste [data-ligne="{j}"] .mg-al'); p.click('.t-demo-ph'); p.click('#mg-garde button'); p.click('#mg-corpoids'); p.fill('#mg-cor', str(avant[j] + 100)); p.click('#mg-corok'); p.wait_for_selector('#mg-compris'); p.click('#mg-compris')
    note(all(lire(i) > avant[i] for i in range(n) if i != j), f'10. démo : aliment {j + 1} chargé en premier et trop : tous les autres montent')
    p.click(f'.mg-liste [data-ligne="{j}"] .mg-al'); p.click('#mg-corannul'); p.wait_for_timeout(300); note([lire(i) for i in range(n)] == avant, '10. démo : annulé, le plan de départ revient'); note(not err, f'10. aucune erreur de page {err[:2]}'); c.close()


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        try: nav = pw.chromium.launch()
        except Exception: nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        def partie(nom, f, *a):
            print('· ' + nom); ts = []
            def T(**o): ts.append(T4(nav, base, **o)); return ts[-1]
            try: f(*(a or (T,)))
            except Exception as e: note(False, f'{nom} : arrêté ({str(e).splitlines()[0][:160]})'); os.environ.get('DETAIL') and traceback.print_exc()
            for t in ts: t.ctx.close()
        for nom, f in (('ordre libre', ordre_libre), ('touchers, petit écart, manque', touchers), ('trop d\'un aliment', trop), ('petit écart après un trop', tolere_apres_plafond), ('corriger, annuler', corriger), ('fin et auge', fin), ('chargement de la 0.6.3', reprise_063),
                       ('serveur encore en 0.6.1', vieux_serveur), ('sans réseau', sans_reseau), ('page rechargée', recharge), ('matières sèches pas lues', ms_pas_lue)): partie(nom, f)
        partie('mode démo', demo, nav)
        nav.close()
    srv.shutdown()
    print(f'{len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
