"""v0.7.0 – La photo va plus vite et se trompe moins (390 × 844, vrai socle, serveur et lecteur de photo imités, données INVENTÉES).
   CHROME=/opt/pw-browsers/chromium python3 tests/lecture_v066_playwright.py [dossier des captures]
   1. cas A : montré et gardé tout seul, 1 toucher par aliment (la photo) ; puis corrigé ; page rechargée ; appli cachée = pas gardé ;
   2. cas B : « Je vérifie… », le 2e lecteur dit pareil (gardé), autre chose, ou rien (reprendre, puis taper) ; ce qui part au serveur ;
   3. cas D : sans réseau, serveur vieux, 2e lecteur trop lent (8 s) : 2 photos pareilles = montré, à confirmer ;
   4. mauvais aliment, photo reprise pendant la vérification, Stop, page rechargée pendant la vérification ;
   5. désaccord après coup : ligne orange, « Corriger », « Terminé » jamais bloqué ; 6. « Déjà chargé sans photo » ;
   7. réglages melangeuse.garde_auto et melangeuse.lecteur2 ; 8. prises pour les autres fichiers.
   0.7.3 : « Terminé » dans la minute demande « C'est vraiment fini ? » : l'essai répond Oui (l'essai était rouge avant la 0.7.4).
   0.7.4 : l'onglet « Mélangeuse » de Kevin devient la ligne « Commande… » de « Contrôle » ; le bloc des box de la page « Avant » se contrôle chez Kevin."""
import copy, json, os, pathlib, sys, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pesee_v063_playwright as Q
import mel_ecrans as mel
import charge_v064_playwright as C
from charge_v064_playwright import T4, PLAN, NOMS, FOIN, ORGE, MIN, HERBE, SOJA, PLEMY, SILO4
from pesee_v063_playwright import lisse, serveur
from playwright.sync_api import sync_playwright, expect
Q.CAPT = C.CAPT = CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/lecture_v066'); CAPT.mkdir(parents=True, exist_ok=True)
note, ok, ko = Q.note, Q.ok, Q.ko
ESPION = "() => { window.__vus = []; new MutationObserver(() => { const z = document.querySelector('#mg-lu'); const t = z ? z.innerText.replace(/\\s+/g, ' ').trim() : ''; if (t && window.__vus[window.__vus.length - 1] !== t) window.__vus.push(t); }).observe(document.body, {subtree: true, childList: true, characterData: true}); }"


class T6(T4):
    """en plus : le 2e lecteur (self.l2 = nombre, None, dict, ou 'muet') et le contrôle d'après (self.des)"""
    def __init__(self, *a, **o):
        self.l2, self.des, self.lentes = None, [], []; super().__init__(*a, **o)
        def route(r):
            d = json.loads(r.request.post_data or '{}'); a = d.get('action')
            if a not in ('melangeuse.lire', 'melangeuse.controler') or a in self.refuse or self.coupe: return r.fallback()
            self.appels.append(d)
            if a == 'melangeuse.lire' and self.l2 == 'muet': self.lentes.append(r); return
            x = {'relues': 1, 'desaccords': self.des} if a == 'melangeuse.controler' else self.l2 if isinstance(self.l2, dict) else {'nombre': self.l2, 'complet': True, 'negatif': False}
            r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(dict(x, ok=True, version='0.7.0')))
        self.p.route(Q.API + '**', route)
    def lire1(self, n, conf=95): self.p.evaluate("([n, c]) => { const f = () => new Promise(r => setTimeout(() => r({nombre: n, confiance: c, texte: String(n)}), 60)); f.reduire = x => x; window.lireAfficheur7 = f; }", [n, conf])
    def lire(self, n, delai=60): self.dernier = n; self.lire1(n)
    def prendre(self, n, conf=95): self.lire1(n, conf); self.photo()
    def garde(self): return self.texte('#mg-garde') if self.p.locator('#mg-garde').count() else ''
    def attendre_garde(self, t): expect(self.p.locator('#mg-garde')).to_contain_text(t)
    def tout_charger(self, sauf=()):
        for i, (_, k) in enumerate(NOMS):
            if i not in sauf: self.peser(k, i)


def cas_a(T):
    t = T(); p = t.p; t.commencer()
    p.evaluate("window.__touchers = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__touchers++; }, true)"); p.evaluate(ESPION)
    t.prendre(360); t.attendre_garde('360 kg'); g = t.garde()
    note('Foin broyé' in g and '360 kg' in g and 'Corriger' in g and t.cur() == ORGE, f'1. gardé tout seul, le chiffre reste en gros, aliment suivant prêt ({g!r})')
    note(any("J'ai lu 360 kg" in x for x in p.evaluate('window.__vus')), '1. le chiffre est affiché AVANT d\'être gardé')
    b, a = p.locator('.pe-prendre').bounding_box(), p.locator('#mg-garde').bounding_box(); t.image('A_garde.png')
    note(b['y'] + b['height'] <= 844 and a['y'] >= 0 and a['y'] + a['height'] <= 844 and p.locator('#mg-garde button').bounding_box()['height'] >= 56, '1. le chiffre, « Corriger » et la photo suivante tiennent sur l\'écran')
    note(p.evaluate('document.documentElement.scrollWidth') <= 390, '1. pas de défilement de côté')
    for i, k in list(enumerate([k for _, k in NOMS]))[1:]: t.prendre(k); t.attendre(lambda: len(t.pesees()) == i + 1)
    p.wait_for_selector('#mg-melok'); n = p.evaluate('window.__touchers')
    note(n == 7 and len(t.pesees()) == 7 and not t.de('melangeuse.lire'), f'1. cas normal : {n} touchers pour 7 aliments (1 par aliment, 2 avant), aucun appel au 2e lecteur')
    d = t.pesees()[0]; note((d['net'], d['lu'], d['marque'], d['confiance'], d['cas']) == (360, 360, 'lu', 95, 'A') and bool(d['photo']), '1. envoyé : lu, confiance et cas')
    note('2 327 kg' in t.garde(), '1. le dernier aliment aussi reste affiché, pendant le mélange')
    # corrigé ensuite
    t = T(); p = t.p; t.commencer(); t.prendre(360); t.attendre_garde('360'); t.ouvrir(1); note('360 kg' in t.garde(), '1. page rechargée : le chiffre gardé est encore montré')
    p.click('#mg-garde button'); note([lisse(x) for x in p.locator('#mg-action button').all_inner_texts()] == ['Corriger le poids', 'Annuler (pas chargé)', 'Retour'], '1. « Corriger » ouvre l\'écran de toujours')
    p.click('#mg-corpoids'); p.fill('#mg-cor', '350'); p.click('#mg-corok'); t.attendre(lambda: t.de('melangeuse.corriger'))
    note(t.de('melangeuse.corriger')[0]['net'] == 350 and t.pese(FOIN).startswith('✔ 350') and t.garde() == '', '1. gardé tout seul, puis corrigé : 350')
    # trop chargé : écran 6, avec « Corriger » sans perdre l'écran
    t.l2 = 235; t.prendre(235); p.wait_for_selector('#mg-bon'); p.wait_for_timeout(400); note(len(t.pesees()) == 1 and not t.de('messages.envoyer') and 'Corriger' in t.texte('.mg-gros'), '1. trop haut, bien lu : montré, rien gardé ni recalculé, aucun message avant « C\'est bon »'); p.click('#mg-bon'); p.wait_for_selector('[data-continue]'); p.click('#mg-garde button'); p.click('#mg-corretour'); note(p.is_visible('[data-continue]'), '1. trop chargé : « Corriger » puis « Retour » : l\'écran « avant, après » est encore là')
    # appli cachée pendant la lecture : rien n'est gardé sans être vu
    t = T(); p = t.p; t.commencer(); p.evaluate("window.__raf = window.requestAnimationFrame; window.__attente = []; window.requestAnimationFrame = f => { window.__attente.push(f); return 1; }; 0")
    t.prendre(360); t.attendre_lu("J'ai lu 360 kg"); p.wait_for_timeout(500); n = len(t.pesees())
    p.evaluate("window.requestAnimationFrame = window.__raf; window.__attente.forEach(f => window.__raf(f)); 0"); t.attendre_garde('360')
    note(n == 0 and t.attendre(lambda: len(t.pesees()) == 1), '1. écran éteint pendant la lecture : gardé seulement quand le chiffre s\'affiche'); note(not t.err, f'1. aucune erreur de page {t.err[:2]}')


def cas_b(T):
    t = T(); p = t.p; t.commencer(); t.peser(360); p.evaluate(ESPION); t.l2 = 235; t.prendre(235); p.click('#mg-bon'); p.wait_for_selector('[data-continue]')
    d = t.de('melangeuse.lire'); v = p.evaluate('window.__vus')
    note(len(d) == 1 and {k for k in d[0] if k[0] != '_'} == {'action', 'photo', 'cle'} and set(d[0]['photo']) == {'base64', 'type', 'largeur', 'hauteur'}, f"2. au 2e lecteur : la photo seule, jamais le poids prévu ({sorted(d[0])})")
    note('Je vérifie…' in v and '235' not in ' '.join(v[:v.index('Je vérifie…') + 1]), f'2. pendant la vérification, aucun chiffre ({v})')
    note(t.pesees()[-1]['net'] == 235 and t.pesees()[-1]['cas'] == 'B', '2. orge 235 pour 164, les deux lecteurs d\'accord : gardé, puis « trop chargé »'); p.click('[data-continue]')
    for nom, l2 in (('autre chiffre', 285), ('pas lu', None), ('signe moins', {'nombre': 329, 'complet': True, 'negatif': True}), ('coupé', {'nombre': 329, 'complet': False, 'negatif': False})):
        t = T(); p = t.p; t.commencer(); t.l2 = l2; p.evaluate(ESPION); t.prendre(329, 60); t.attendre_lu("Je n'arrive pas à lire. Reprends la photo.")
        note(not any('329' in x for x in p.evaluate('window.__vus')) and t.case() == '' and p.locator('#mg-bon').count() == 0 and not t.pesees(), f'2. 2e lecteur : {nom} : aucun chiffre, reprendre la photo')
    t.image('C_reprendre.png'); t.prendre(329, 60); t.attendre_lu('Tape le poids'); p.fill('#mg-val', '355'); p.click('#mg-ok'); t.attendre(lambda: t.pesees()); d = t.pesees()[0]
    note((d['marque'], d['net'], d['lu'], d['cas']) == ('tapé', 355, None, 'C') and bool(d['photo']), '2. 2e échec : poids tapé, photo gardée, marqué « tapé »')
    t = T(); p = t.p; t.commencer(); t.l2 = 360; t.prendre(None); t.attendre_lu('Reprends la photo'); note(not t.de('melangeuse.lire'), '2. pas lu par le téléphone : reprendre, sans appel au serveur')
    t.prendre(360); t.attendre_garde('360'); note(not t.err, f'2. puis bien lu : gardé {t.err[:2]}')


def cas_d(T):
    t = T(); p = t.p; t.commencer(); p.wait_for_timeout(200); t.ctx.set_offline(True); t.prendre(360); t.attendre_garde('360'); note(True, '3. sans réseau, cas normal : gardé tout seul, comme avec du réseau')
    t.prendre(235); t.attendre_lu('Reprends la photo'); note('235' not in t.lu(), f'3. sans réseau, loin du prévu : reprendre la photo ({t.lu()!r})')
    t.prendre(235); t.attendre_lu("J'ai lu 235 kg"); t.image('D_regarde.png'); n = len(t.file())
    note('Regarde bien la balance' in t.lu() and p.is_visible('#mg-bon') and n == 1, '3. 2 photos pareilles : montré, « Regarde bien la balance », pas gardé sans confirmation')
    p.click('#mg-bon'); p.wait_for_selector('[data-continue]'); note(len([x for x in t.file() if x['action'] == 'melangeuse.pesee']) == 2, '3. confirmé : gardé sur le téléphone'); p.click('[data-continue]')
    t.prendre(500); t.attendre_lu('Reprends la photo'); t.prendre(520); t.attendre_lu('Tape le poids'); note('5' not in t.lu(), '3. 2 photos différentes : aucun chiffre, on tape')
    t = T(version='0.6.4'); p = t.p; t.refuse.update({'melangeuse.lire': 'Action inconnue : melangeuse.lire', 'melangeuse.controler': 'Action inconnue : melangeuse.controler'}); t.commencer(); t.prendre(360, 50); t.attendre_lu('Reprends la photo'); t.prendre(360, 50); t.attendre_lu('Regarde bien la balance')
    note(len(t.de('melangeuse.lire')) == 1, '3. serveur pas à jour : cas D, demandé une seule fois'); p.click('#mg-bon'); t.attendre(lambda: t.pesees()); note(t.pesees()[0]['cas'] == 'D', '3. envoyé : cas D')
    t.tout_charger(sauf=(FOIN,)); p.wait_for_selector('#mg-melok'); t.attendre(lambda: t.de('melangeuse.controler'), 6000); p.wait_for_timeout(2500); note(len(t.de('melangeuse.controler')) == 1 and p.locator('.mg-des').count() == 0, '3. serveur pas à jour : contrôle demandé une fois, rien à l\'écran'); t.finir(); note(not t.err, f'3. aucune erreur {t.err[:2]}')
    t = T(); p = t.p; t.commencer(); t.l2 = 'muet'; t.prendre(360, 50); t.attendre_lu('Je vérifie'); t.image('B_verifie.png'); p.wait_for_timeout(6500); a = t.lu(); p.wait_for_timeout(2200)
    note(a == 'Je vérifie…' and 'Reprends la photo' in t.lu(), f'3. 2e lecteur muet : 8 s au plus, puis reprendre ({t.lu()!r})')
    t.l2 = {'nombre': None, 'plafond': True}; t.prendre(360, 50); t.attendre_lu('Regarde bien la balance'); note(True, '3. crédit du mois atteint : comme sans réseau'); p.click('#mg-tape'); t.l2 = {'nombre': None, 'complet': False, 'negatif': False, 'raison': 'cle'}; t.prendre(355, 50); t.attendre_lu('Reprends la photo'); t.prendre(355, 50); t.attendre_lu('Regarde bien la balance'); note(True, '3. serveur sans clé ou en panne : pareil'); note(not t.err, f'3. aucune erreur {t.err[:2]}')


def gestes(T):
    t = T(); p = t.p; t.commencer(); t.l2 = 285; t.prendre(3218); t.attendre_lu('Reprends la photo'); t.l2 = 'muet'; t.prendre(3218); t.attendre_lu('Je vérifie'); t.choisir(PLEMY); t.attendre(lambda: t.pesees())
    note(t.pesees()[0]['ordre'] == PLEMY + 1 and t.pesees()[0]['cas'] == 'A' and 'Maïs Plémy' in t.garde(), '4. mauvais aliment : on touche le bon, le chiffre colle au prévu, gardé')
    t.prendre(500); t.attendre_lu('Je vérifie'); t.prendre(360); t.attendre_garde('Foin broyé'); t.attendre(lambda: len(t.pesees()) == 2); note([d['net'] for d in t.pesees()] == [3218, 360], '4. photo reprise pendant la vérification : la nouvelle compte')
    t.prendre(235); t.attendre_lu('Je vérifie'); p.click('#mg-stop'); p.click('#mg-rallume'); note(t.lu() == 'Je vérifie…' and len([x for x in t.de('melangeuse.lire') if x['photo']]) == len(t.lentes) + 1, '4. Stop pendant la vérification : elle continue, pas redemandée')
    p.wait_for_timeout(300); t.l2 = 235; t.ouvrir(2); p.wait_for_selector('#mg-bon'); note(t.pesees()[-1]['net'] == 360, '4. page rechargée, hors tolérance : montré, pas gardé seul'); p.click('#mg-bon'); p.wait_for_selector('[data-continue]'); note(t.pesees()[-1]['net'] == 235, '4. page rechargée pendant la vérification : redemandée, gardée')
    n = len(t.pesees()); p.click('[data-continue]'); t.prendre(270); t.attendre_lu('270'); note('Il manque' in t.texte('#mg-manque') and len(t.pesees()) == n, '4. il en manque beaucoup : « Je complète / Je continue », rien gardé avant'); note(not t.err, f'4. aucune erreur {t.err[:2]}')


def apres_coup(T):
    t = T(); p = t.p; t.commencer(); t.des = [{'ordre': ORGE + 1, 'retenu': 164, 'relu': 184}, {'ordre': MIN + 1, 'retenu': 999, 'relu': 1}]; t.tout_charger(); p.wait_for_selector('.mg-des'); d = t.de('melangeuse.controler'); t.image('5_desaccord.png')
    note(len(d) == 1 and d[0]['id'] == t.pesees()[0]['id'], '5. contrôle demandé une fois, à la fin du chargement')
    note([lisse(x) for x in p.locator('.mg-des').all_inner_texts()] == ['Orge-farine : 164 noté, la photo semble dire 184. Regarde. Corriger'], f"5. ligne orange ({p.locator('.mg-des').all_inner_texts()})")
    note(t.pese(ORGE).startswith('✔ 164') and p.is_enabled('#mg-melok'), '5. le poids n\'est pas changé, le mélange n\'est pas bloqué')
    p.click('.mg-des button'); p.click('#mg-corpoids'); p.fill('#mg-cor', '170'); p.click('#mg-corok'); p.wait_for_timeout(300); note(p.locator('.mg-des').count() == 0 and t.pese(ORGE).startswith('✔ 170'), '5. corrigé : la ligne disparaît')
    t.ouvrir(3); p.wait_for_timeout(1500); note(len(t.de('melangeuse.controler')) == 1, '5. page rechargée : pas redemandé')
    t = T(); p = t.p; t.commencer(); t.des = [{'ordre': 2, 'retenu': 164, 'relu': 184}]; t.retenir.add('x'); p.wait_for_timeout(200); t.ctx.set_offline(True); t.tout_charger(); p.click('#mg-melok'); p.click('[data-auge=vide]'); mel.terminer(p); p.wait_for_selector('#mg-suiv')
    note(not t.de('melangeuse.controler'), '5. sans réseau : « Terminé » n\'attend rien'); t.ctx.set_offline(False); p.wait_for_selector('.mg-des', timeout=10000); note('Déjà envoyé, préviens Kevin' in t.texte('.mg-des') and p.locator('.mg-des button').count() == 0, '5. réponse après « Terminé » : « Déjà envoyé, préviens Kevin »'); note(not t.err, f'5. aucune erreur {t.err[:2]}')


def declarer(T):
    t = T(); p = t.p; t.commencer(); p.click('#mg-declarer'); note(p.is_disabled('#mg-declok') and p.locator('#mg-action input').count() == 0, '6. rien à envoyer sans photo ni explication ; aucune case de poids')
    with p.expect_file_chooser() as fc: p.click('#mg-declphoto')
    fc.value.set_files({'name': 'b.png', 'mimeType': 'image/png', 'buffer': Q.png_chiffres()}); expect(p.locator('#mg-declimg')).to_be_visible(); note(p.is_disabled('#mg-declok'), '6. photo seule : pas assez')
    p.fill('#mg-decltxt', 'le foin et l\'orge sont dedans'); p.wait_for_timeout(300); t.ouvrir(4); expect(p.locator('#mg-declimg')).to_be_visible(); note(p.input_value('#mg-decltxt').startswith('le foin'), '6. page rechargée : photo et texte encore là'); t.image('6_declarer.png')
    note(p.is_disabled('#mg-declok') and p.locator('[data-decal]').count() == 7 and '358 kg' in t.texte(f'[data-decal="{FOIN}"]'), '6. il faut toucher les aliments déjà dedans ; leurs kilos prévus sont affichés')
    p.click(f'[data-decal="{FOIN}"]'); p.click(f'[data-decal="{ORGE}"]'); p.click('#mg-declok'); t.attendre(lambda: t.de('photos.enregistrer') and len(t.pesees()) == 2); d = t.de('photos.enregistrer')[0]; p.wait_for_selector('#mg-declare'); p.wait_for_timeout(300); t.image('6_declare.png')
    note(bool(d['photo']['base64']) and d['raison'].startswith('déclaré, à voir par Kevin : le foin') and d['module'] == 'melangeuse', '6. photo et explication envoyées')
    note('déclaré, à voir par Kevin' in t.texte('#mg-declare') and 'Foin broyé 358 kg, Orge-farine 164 kg' in t.texte('#mg-declare') and 'Parti' in t.texte('#mg-declare'), f"6. {t.texte('#mg-declare')!r}")
    note([(x['ordre'], x['net'], x['marque'], x['photo'], x['horsTolerance']) for x in t.pesees()] == [(1, 358, 'déclaré', None, False), (2, 164, 'déclaré', None, False)] and t.pesees()[0]['raison'].startswith('déclaré : le foin'), '6. une ligne par aliment, au poids prévu, « déclaré »')
    note(t.cur() == MIN and '✔ 358' in t.pese(FOIN) and 'déclaré' in t.pese(FOIN) and t.cibles()[MIN:] == [k for _, k in NOMS][MIN:], '6. aliment suivant prêt ; les autres kilos ne bougent pas')
    m = t.de('messages.envoyer'); note(len(m) == 1 and 'kilos prévus : Foin broyé 358 kg, Orge-farine 164 kg' in m[0]['texte'], '6. Kevin a un message, un seul, avec les kilos')
    t.corriger(FOIN, 350); note(t.pese(FOIN).startswith('✔ 350') and 'tapé' in t.pese(FOIN), '6. « Corriger » marche dessus'); t.annuler(ORGE); note(t.de('melangeuse.corriger')[-1]['annule'] is True and t.cur() == ORGE, '6. « Annuler » aussi')
    t.l2 = 235; t.peser(235, ORGE); p.wait_for_selector('[data-continue]'); note('limitée à 11 000 kg' in t.texte('#mg-action') and 'Appelle' not in t.texte('#mg-action'), '6. un trop ensuite : le plafond de 11 000 kg compte les kilos déclarés'); note(not t.err, f'6. aucune erreur {t.err[:2]}')
    # sans réseau, puis tout déclaré : la mélangeuse n'est jamais dite « pesée »
    t = T(); p = t.p; t.commencer(); p.wait_for_timeout(200); t.ctx.set_offline(True); p.click('#mg-declarer')
    with p.expect_file_chooser() as fc: p.click('#mg-declphoto')
    fc.value.set_files({'name': 'b.png', 'mimeType': 'image/png', 'buffer': Q.png_chiffres()}); p.fill('#mg-decltxt', 'tout est dedans')
    for i in range(7): p.click(f'[data-decal="{i}"]')
    p.click('#mg-declok'); p.wait_for_selector('#mg-melok'); note(len([x for x in t.file() if x['action'] == 'melangeuse.pesee']) == 7 and not t.pesees(), '6. sans réseau : 7 lignes gardées sur le téléphone'); t.ctx.set_offline(False); note(t.attendre(lambda: len(t.pesees()) == 7, 8000), '6. réseau revenu : parties, une fois')
    p.click('#mg-melok'); p.click('[data-auge=vide]'); mel.terminer(p); p.wait_for_selector('#mg-suiv'); t.attendre(lambda: t.de('melangeuse.fin')); note(t.de('melangeuse.fin')[0]['origine'] == 'déclarée' and 'Mélangeuse DÉCLARÉE' in t.texte('#mg-action'), '6. tout déclaré : « déclarée », jamais « pesée »'); note(not t.err, f'6. aucune erreur {t.err[:2]}')


def reglages_(T):
    t = T(); p = t.p
    def r(route):
        x = json.loads(route.request.post_data or '{}')
        if x.get('action') != 'socle.demarrer': return route.fallback()
        route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'ok': True, 'version': '0.7.0', 'utilisateur': {'prenom': 'Matteo', 'role': 'chauffeur'}, 'droits': {}, 'personnes': [], 'reglages': {'acces.semaine_test': 'non', 'melangeuse.garde_auto': 'non', 'melangeuse.lecteur2': 'non'}}))
    p.route(Q.API + '**', r); t.ouvrir(5); p.wait_for_timeout(300); t.ouvrir(6); t.commencer(); t.prendre(360); t.attendre_lu("J'ai lu 360"); p.wait_for_timeout(300)
    note(p.is_visible('#mg-bon') and not t.pesees(), '7. melangeuse.garde_auto = non : « C\'est bon » revient'); p.click('#mg-bon'); t.attendre(lambda: t.pesees())
    t.prendre(235); t.attendre_lu('Reprends la photo'); note(not t.de('melangeuse.lire') and not t.err, f'7. melangeuse.lecteur2 = non : aucun appel {t.err[:2]}')


def prises(T):
    t = T(prenom='Kevin', role='kevin'); p = t.p; mel.controle(p); note(p.locator('[data-c=commande]').count() == 1, '8. modules/commande.js est branché : la ligne « Commande » de Kevin est là')
    p.evaluate("delete ARVORIK.commande; ARVORIK.socle.aller('accueil'); ARVORIK.socle.aller('melangeuse')"); mel.controle(p); note(p.locator('[data-c=commande]').count() == 0, '8. sans A.commande : pas de ligne « Commande »')
    note(p.evaluate("Object.keys(ARVORIK.melPont).sort().join()") == 'avantCalcul,demarrer,poserPlan,prochaineVL,tourneeVL', '8. A.melPont : les 5 noms du contrat')
    p.evaluate("ARVORIK.commande = {rendre: (el, ctx, plan) => { el.innerHTML = '<button id=c1>' + plan.tournees.length + ' ' + ctx.utilisateur.prenom + '</button>'; el.querySelector('button').onclick = () => { window.__d = ARVORIK.melPont.demarrer(ARVORIK.melPont.prochaineVL(plan), 1, 'test'); }; }}; ARVORIK.socle.aller('accueil'); ARVORIK.socle.aller('melangeuse')")
    mel.commande(p); note(t.texte('#c1') == '1 Kevin', '8. avec A.commande : ligne, ctx et plan donnés'); p.click('#c1'); p.wait_for_selector('.mg-liste .cur')
    note(p.evaluate('window.__d') is True and p.evaluate("ARVORIK.melPont.demarrer(ARVORIK.melPont.prochaineVL({tournees: []}) || {id: 'x', lignes: []}, 1)") is False, '8. melPont.demarrer ouvre « Je charge » ; refuse si un chargement est en cours')
    t = T(); p = t.p; p.evaluate("ARVORIK.commande = {rendre: () => {}}; ARVORIK.socle.aller('accueil'); ARVORIK.socle.aller('melangeuse')"); mel.boutons(p); note(p.locator('#mg-controle, [data-c=commande]').count() == 0, '8. un chauffeur ne voit pas « Contrôle » ni la commande de Kevin')
    r = p.evaluate("(async () => { const d = ARVORIK.modules.melangeuse; ARVORIK.demoMel = {commander: x => ({v: x.a}), pesee: () => 'remplacée'}; return [d.demo.commander({a: 3}).v, d.demo.pesee(), d.demo.corriger().recu, d.demoBase.pesee().recu]; })()"); note(r == [3, 'remplacée', True, True] and not t.err, f'8. démo : actions ajoutées par d\'autres fichiers {r} {t.err[:2]}')
    pl = {**copy.deepcopy(PLAN), 'vl': {'mode': 'semaine', 'date': '2026-01-01', 'cap': 10000, 'vaches': 50, 'C': 400, 'melangeuses': [{'num': 1, 'total': 10000}], 'base': [], 'ordre': [], 'semaine': []}}
    pl = copy.deepcopy(pl); pl['vl']['prepa'] = {'box': 3, 'mode': 'vl', 'vaches': 6, 'kg': 0, 'jours': 2, 'source': 'box 3', 'etapes': []}   # le bloc des box : seulement quand le box 3 est en prépa (comme en ligne)
    t = T(plan=pl, prenom='Kevin', role='kevin'); p = t.p; p.evaluate("ARVORIK.prepaBox = {rendre: (el, ctx, plan) => { el.textContent = 'boxes'; }}"); mel.avant(p); p.wait_for_selector('#av-go'); note(t.texte('[data-prepabox]') == 'boxes', '8. A.prepaBox : son bloc sur la page « Avant »')
    p.evaluate("ARVORIK.prepaBox = {rendre: () => { throw new Error('x'); }}"); mel.avant(p); note(p.is_visible('#av-go'), '8. une prise en panne ne casse pas la page')


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    seules = os.environ.get('PARTIES', '')
    with sync_playwright() as pw:
        try: nav = pw.chromium.launch()
        except Exception: nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        for nom, f in (('cas A', cas_a), ('cas B et C', cas_b), ('cas D', cas_d), ('gestes', gestes), ('désaccord après coup', apres_coup), ('déjà chargé sans photo', declarer), ('réglages', reglages_), ('prises', prises)):
            if seules and f.__name__ not in seules.split(','): continue
            print('· ' + nom); ts = []
            def T(*a, **o): ts.append(T6(nav, base, *a, **o)); return ts[-1]
            try: f(T)
            except Exception as e: note(False, f'{nom} : arrêté ({str(e).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
            for t in ts: t.ctx.close()
        nav.close()
    srv.shutdown(); print(f'{len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
