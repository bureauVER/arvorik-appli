"""v0.6.7 – LOT 2 DE BOUT EN BOUT : vrai téléphone (Chromium 390 × 844), VRAI code du serveur sur faux Google, faux Claude. Ration et personnes INVENTÉES.
   CHROME=/opt/pw-browsers/chromium python3 tests/lot2_bout_en_bout_playwright.py [dossier des captures]     SEULEMENT=parcours,carte pour une partie
   parcours  : Kevin « Mélangeuse pleine » → « Oui, envoyer » ; Léa voit la carte, « Commencer », 7 photos (cas A ; cas B d'accord ; cas B pas d'accord),
               « Terminé » ; « La semaine » de Kevin ; le contrôle d'après trouve un désaccord → ligne orange.
   ecran     : tous les gestes de l'écran de Kevin contre le vrai serveur (heures, pluie, annuler, « je pars de », « il m'en manque », déclarée).
   declare   : « J'ai déjà chargé des aliments sans photo » : kilos prévus, « déclaré ».
   carte     : S1 plan redemandé au toucher ; S2 2e mélangeuse ; S3 déjà commencée ailleurs ; D1 code collé.
   reference : les 3 cas de Kevin, de son écran au plan du chauffeur (ARVORIK_RATION_REF = fichier HORS dépôt ; sauté sans lui).
   versions  : téléphone d'avant (8d53f8b) + serveur neuf ; téléphone neuf + serveur d'avant.
   touchers  : un chargement normal compté de la carte à « Terminé », téléphone d'avant contre téléphone neuf : jamais plus."""
import base64, http.server, io, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, threading, traceback, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur, Calme
from playwright.sync_api import sync_playwright, expect

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/lot2_bout_en_bout'); CAPT.mkdir(parents=True, exist_ok=True)
AVANT = '8d53f8b'
REF = os.environ.get('ARVORIK_RATION_REF')
KEVIN, LEA, TOM = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01', 'TOMTESTANCIENLIEN01'
ok, ko = [], []
expect.set_options(timeout=9000)


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()
def nb(t): return float(re.sub(r'[^\d,]', '', lisse(t)).replace(',', '.'))
def mille(n): return f'{n:,.0f}'.replace(',', ' ')


class Serveur:
    def __init__(self, *a, **env):
        self.proc = subprocess.Popen(['node', str(ICI / 'lot2_serveur.js'), *a], stdout=subprocess.PIPE, text=True, env={**os.environ, **env})
        x = json.loads(self.proc.stdout.readline()); self.url, self.decalage, self.n = f"http://127.0.0.1:{x['port']}", x['decalage'], 0
        # lot 2, décision de Kevin : la carte « prête » est coupée par défaut ; ici le réglage est à « oui », comme en 0.7.0
        r = self.appel('KEVINTESTANCIENLIEN1', 'socle.reglage_ecrire', cle_reglage='accueil.carte_prete', valeur='oui'); assert r.get('ok'), r
    def lire(self, chemin, **p): return json.loads(urllib.request.urlopen(self.url + chemin + '?' + urllib.parse.urlencode(p)).read())
    def claude(self, *lus): self.lire('/claude', lus=json.dumps(lus))
    def feuille(self, nom): return self.lire('/feuille', nom=nom)['lignes']
    def appel(self, cle, action, ecrit=True, **d):
        self.n += 1
        if 'cle_reglage' in d: d['cle'] = d.pop('cle_reglage')   # « cle » est déjà le nom du paramètre
        if ecrit: d = {'_ecriture': True, '_id': f't{self.n}', **d}
        return json.loads(urllib.request.urlopen(urllib.request.Request(self.url + '/exec', data=json.dumps({'_cle': cle, 'action': action, **d}).encode())).read())
    def plan(self, cle=LEA): return self.appel(cle, 'melangeuse.plan', False)


class Tel:
    """un téléphone : sa page, les appels partis, le chiffre que lit son lecteur (bouchonné)"""
    def __init__(self, nav, base, s, cle, dossier=None):
        self.s, self.base, self.err, self.appels, self.i = s, base, [], [], 0
        self.ctx = c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); c.set_default_timeout(12000)
        c.add_init_script(f"(() => {{ const V = Date, d = {s.decalage}; window.Date = class extends V {{ constructor(...a) {{ if (a.length) super(...a); else super(V.now() + d + (window.__plus || 0)); }} static now() {{ return V.now() + d + (window.__plus || 0); }} }}; }})()")
        conf = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.url}/exec"', (pathlib.Path(dossier or ICI.parent) / 'config.js').read_text(encoding='utf8'))
        c.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=conf)); c.route('https://**', lambda r: r.abort())
        self.p = p = c.new_page(); p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else self.err.append(str(e))); p.on('dialog', lambda d: d.accept())
        p.on('request', lambda r: self.appels.append(json.loads(r.post_data)) if r.url.endswith('/exec') and r.post_data else None)
        self.aller('accueil', cle)
    def aller(self, h, cle=None):
        self.i += 1; self.p.goto(self.base + f'index.html?{"cle=" + cle if cle else "x=" + str(self.i)}#{h}'); self.p.wait_for_selector('.view:not(.hide)')
    def de(self, a): return [d for d in self.appels if d.get('action') == 'melangeuse.' + a]
    def txt(self, s): return lisse(self.p.locator(s).first.inner_text())
    def f(self, f, v=None): self.p.click(f'.cmd [data-f="{f}"]' + (f'[data-v="{v}"]' if v is not None else ''))
    def etat(self, e): self.p.wait_for_selector(f'.cmd [data-etat="{e}"]')
    def carte(self): self.p.wait_for_selector('#cartePrete .prete'); return self.txt('#cartePrete')
    def ch(self): return self.p.evaluate("JSON.parse(localStorage.getItem('arvorik_mel_v03') || 'null')")
    def attendre(self, f, ms=9000):
        for _ in range(ms // 100):
            if f(): return True
            self.p.wait_for_timeout(100)
        return bool(f())
    def image_de(self, n):
        """une photo de 1600 × 1200 avec n écrit dessus"""
        b = self.p.evaluate("n => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#9a8'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#000'; g.font = '400px monospace'; g.fillText(n, 100, 700); return c.toDataURL('image/png').split(',')[1]; }", str(n))
        return {'name': 'b.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(b)}
    def photo(self, n, conf=95):
        """la balance montre n ; le lecteur du téléphone le lit avec cette confiance"""
        self.p.evaluate("([n, c]) => { const f = () => ({nombre: n, confiance: c, texte: String(n)}); f.reduire = x => x; window.lireAfficheur7 = f; }", [n, conf]); b = self.image_de(n)
        with self.p.expect_file_chooser() as fc: self.p.click('.pe-prendre')
        fc.value.set_files(b)
    def pesees(self, n): return self.attendre(lambda: ((self.ch() or {}).get('seq') or 0) >= n)
    def image(self, nom): self.p.wait_for_timeout(200); self.p.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)
    def forme(self, quoi): note(self.p.evaluate('document.documentElement.scrollWidth') <= 390, f'{quoi} : pas de défilement de côté')
    def touchers(self): self.p.evaluate("window.__t = 0; document.addEventListener('click', e => { if (e.isTrusted) window.__t++; }, true)")
    def kilos_ecran(self): return {re.split(r' MS ', lisse(x.locator('span').first.inner_text()))[0]: nb(lisse(x.locator('b').inner_text()).split('→')[-1]) for x in self.p.locator('.cmd .cmd-l').all()}
    def avance(self, s): self.p.evaluate('s => { window.__plus = (window.__plus || 0) + s * 1000; }', s)
    def terminer(self):
        """0.7.3 : jusqu'à « Terminé ». Avec la prépa : « Vaches servies », « C'est ajouté », minuteur (horloge avancée), « Fait » par box.
           « Terminé » plus d'une minute après le début de la distribution (comme en vrai) : pas de question. Rend les touchers en plus demandés par le contrat § F."""
        p, plus = self.p, 0
        for _ in range(60):
            p.wait_for_selector('#mg-servi, #mg-ajoute, #mg-prepachrono, #mg-boxfait, #mg-fin, #mg-suiv')
            if p.locator('#mg-suiv').count(): return plus
            if p.locator('#mg-servi').count(): p.click('#mg-servi'); plus += 1
            elif p.locator('#mg-ajoute').count(): p.click('#mg-ajoute'); plus += 1
            elif p.locator('#mg-prepachrono').count(): self.avance(181); p.wait_for_selector('#mg-prepachrono', state='detached')
            elif p.locator('#mg-boxfait').count(): p.click('#mg-boxfait'); plus += 1
            else: self.avance(61); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv')
        raise AssertionError('« Terminé » pas atteint')
    def finir(self): self.p.click('#mg-melok'); self.p.click('[data-auge=vide]'); return self.terminer()


def kilos(t): return {l['aliment']: round(l['cible']) for l in t['lignes']}
def arrondi(o): return {k: round(v) for k, v in o.items()}

def commencer(l, vieux=False):
    """depuis la carte. Téléphone d'avant : départ direct. 0.6.7 et après (écart E1 du train AB) : la page s'ouvre, rien ne démarre, le chauffeur touche « Préparer »"""
    l.p.click('#preteOuvrir')
    if not vieux:
        l.p.wait_for_selector('#mg-go'); l.p.wait_for_timeout(700)
        if l.ch() is not None: note(False, '« Commencer » a démarré tout seul')
        l.p.click('#mg-go')
    l.p.wait_for_selector('.mg-mode .mg-liste')

def commandee(P): return next((t for t in P['tournees'] if t.get('commande')), None)
def rond(x): return int(5 * round(x / 5))


def parcours(M):
    s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa')
    # depuis la 0.6.6, pas de prépa sans recette (inventée ici), sans mode ni nombre de vaches : on les écrit comme Kevin
    s.appel(KEVIN, 'prepa.recette', du='2026-12-01', ration_vl=20, paille=4, zeo=1.5); s.appel(KEVIN, 'prepa.mode', id='MODEBOX3TEST', box='box3', mode='vl', du='2026-12-01'); s.appel(KEVIN, 'prepa.box', box='3', vaches=14)
    k = M.tel(s, KEVIN); k.touchers(); k.p.evaluate("location.hash = 'm/melangeuse'"); k.p.wait_for_selector('.cmd-corps')
    h = [lisse(x) for x in k.p.locator('.cmd-temps button.cmd-ch').all_inner_texts()]; note(k.p.locator('.cmd [data-f="plein"]').count() == 1, 'Kevin ouvre « Mélangeuse » : il est sur son onglet'); k.image('1_kevin'); k.forme('écran de Kevin'); note(sum('à dire' in x for x in h) <= 1, f'les heures viennent du serveur ({h})')
    k.f('plein'); k.f('oui'); k.etat('parti'); n = k.p.evaluate('window.__t'); note(n == 2, f'Kevin : {n} touchers, « Mélangeuse pleine » puis « Oui, envoyer »'); k.f('kilos'); vus = k.kilos_ecran(); k.image('2_envoyee')
    T = commandee(s.plan()); note(T and abs(sum(l['cible'] for l in T['lignes']) - 10000) < 1 and kilos(T) == arrondi(vus), f'le serveur garde les mêmes kilos que l\'écran de Kevin : {vus}')
    note([(l['code'], l['kg']) for l in k.de('commander')[0]['lignes']] == [(l['code'], l['cible']) for l in T['lignes']], 'le même ordre, au dixième près')
    l = M.tel(s, LEA); t = l.carte(); l.touchers(); l.image('3_carte'); note('Ta mélangeuse est prête' in t and '10 000 kg' in t and all(f'{n} {mille(v)} kg' in t for n, v in vus.items()), 'Léa ouvre l\'appli : la carte, avec les kilos de Kevin (refus pas notés : c\'est Kevin qui décide)')
    commencer(l); c = l.ch(); note(c['t']['commande']['id'] == k.de('commander')[0]['id'] and c['facteur'] == 1 and kilos(c['t']) == kilos(T) and not c.get('planVieux'), '« Commencer » puis « Préparer » : les mêmes kilos, la commande de Kevin'); l.forme('chargement')
    l.p.wait_for_timeout(300); note(l.p.evaluate("document.querySelector('.pe-prendre').getBoundingClientRect().bottom") <= 844, 'le bouton photo est sur l\'écran sans défiler')
    b = [rond(x['cible']) for x in c['t']['lignes']]; prepa = (c['t'].get('autreLot') or {}).get('kg') or 0; note(prepa == round(k.de('commander')[0]['prepaKg']) and prepa > 0, f'la part de la prépa suit ({prepa} kg)')
    for i in range(5):
        l.photo(b[i])
        if not l.pesees(i + 1): note(False, f'photo {i + 1} pas gardée')
    note(l.ch()['seq'] == 5 and not l.de('lire'), 'cas A, 5 photos : gardées toutes seules, le 2e lecteur n\'est pas appelé')
    s.claude(b[5]); l.photo(b[5], 50); note(l.pesees(6) and l.ch()['lignes'][5]['cas'] == 'B', 'cas B : pas sûr, le 2e lecteur du serveur lit pareil : gardé')
    d = l.de('lire')[0]; r = s.lire('/etat'); note({x for x in d if x[0] != '_'} == {'action', 'photo', 'cle'} and (d['photo']['largeur'], d['photo']['hauteur']) == (1200, 900) and r['recus'][0] == d['photo']['base64'], f"la photo part seule, réduite à 1 200 px de large ({d['photo']['largeur']} × {d['photo']['hauteur']}), et arrive chez Claude")
    l.attendre(lambda: len(l.de('pesee')) >= 6); note(l.de('pesee')[5]['photo']['largeur'] == 1600 and not re.search(r'inventé|\b%d\b' % b[5], r['consignes'][0]), 'la photo gardée avec la pesée reste entière ; Claude ne reçoit ni l\'aliment ni le poids prévu')
    s.claude(b[6] + 200); l.photo(b[6], 50); expect(l.p.locator('#mg-lu')).to_contain_text("Je n'arrive pas à lire. Reprends la photo."); note(l.ch()['seq'] == 6 and str(b[6]) not in l.txt('#mg-lu').replace(' ', ''), 'cas B, pas d\'accord : aucun chiffre, aucun poids gardé')
    lus = b[:]; lus[1] += 20; s.claude(*lus); l.photo(b[6]); note(l.pesees(7), 'photo reprise, bien lue : gardée'); l.p.wait_for_selector('#mg-melok')
    n = l.p.evaluate('window.__t'); note(n == 10, f'Léa : {n} touchers = « Commencer », « Préparer » (E1 du train AB) + 1 par aliment + 1 photo reprise')
    l.p.wait_for_selector('.mg-des', timeout=20000); d = l.txt('.mg-des'); l.image('4_desaccord'); note(f'Orge inventée : {b[1]} noté, la photo semble dire {b[1] + 20}. Regarde.' in d and l.p.locator('.mg-des').count() == 1, f'contrôle d\'après, un désaccord : {d!r}')
    note(len(l.de('controler')) == 1 and s.lire('/etat')['reste'] == 0 and l.p.is_enabled('#mg-melok'), 'contrôle demandé une fois, rien n\'est bloqué')
    l.p.click('#mg-melok'); l.p.click('[data-auge=un_peu]'); l.p.click('[data-chauffe=non]'); l.terminer(); note('Déjà envoyé, préviens Kevin' in l.txt('.mg-des'), 'après « Terminé » : « Déjà envoyé, préviens Kevin »')
    note(l.attendre(lambda: [x['type'] for x in s.feuille('Commandes_melangeuse')] == ['commande', 'faite']), 'le serveur relie le chargement à la commande : « faite »')
    F = s.feuille('Chargements'); A = [x for x in F if x['type'] == 'aliment']; note([x['cas'] for x in A] == ['A'] * 5 + ['B', 'A'] and [x['confiance'] for x in A] == [95] * 5 + [50, 95] and [x['lu_tel_kg'] for x in A] == b and [x['pese_net_kg'] for x in A] == b, 'Chargements : poids inchangés, confiance, cas et chiffre du téléphone')
    fin = [x for x in F if x['type'] == 'fin'][0]; note((fin['pese_net_kg'], fin['auge_avant'], fin['auge_chauffe'], fin['autre_lot_kg'], fin['origine']) == (sum(b), 'un_peu', 'non', prepa, 'pesée'), f"la fin : {fin['pese_net_kg']} kg, auge, prépa")
    note([(x['resultat'], x['relu_kg']) for x in s.feuille('Lectures_balance')] == [('désaccord' if i == 1 else 'accord', x) for i, x in enumerate(lus)], 'Lectures_balance : 7 relectures, 1 désaccord')
    k.aller('m/semaine'); k.p.wait_for_selector('.sem-gros'); m = k.txt('.sem-mel'); k.image('5_semaine'); note('1 pesée sur 1' in m and 'Léa' in m and mille(sum(b)) in m, f'« La semaine » de Kevin : 1 pesée sur 1, Léa, {sum(b)} kg')
    k.aller('m/melangeuse'); k.p.wait_for_selector('.cmd [data-f="plein"]'); note(k.p.locator('.cmd [data-etat]').count() == 0, 'écran de Kevin : la commande faite n\'est plus là'); note(not k.err + l.err, f'aucune erreur de page {(k.err + l.err)[:2]}')


def ecran(M):
    s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); k = M.tel(s, KEVIN); k.aller('m/melangeuse'); k.p.wait_for_selector('.cmd-corps'); p = k.p
    def erreurs(quoi): t = k.txt('.cmd'); note(not re.search('Pas changé|Pas envoyée|refusée|Pas encore parti', t), f'{quoi} : accepté par le vrai serveur')
    for c, champ, col in (('hier', 'debutVeille', 'debut_veille'), ('vide', 'augeVide', 'auge_vide'), ('auj', 'mel1', 'heure_mel1'), ('dem', 'demain', 'demain')):
        k.f('ouvrir', c); p.fill('#cmd-h', '10:15'); k.f('ok', c); note(k.attendre(lambda: any(champ in d for d in k.de('vljour'))), f'heure « {c} » envoyée ({champ})'); p.wait_for_timeout(1200); erreurs(f'heure « {c} »')
        l = s.feuille('VL_jour'); note(l and str(l[-1][col]).lstrip("'") == '10:15' and (c == 'hier' or '10 h 15' in k.txt(f'.cmd [data-f="ouvrir"][data-v="{c}"]')), f'heure « {c} » : gardée' + ('' if c == 'hier' else ' et réaffichée'))
    # 1 ou 2 distributions : tous les jours (Kevin, 26/12)
    k.f('nb', 2); note(k.attendre(lambda: any(d.get('nb') == 2 and d.get('portee') == 'toujours' for d in k.de('vljour'))), '2 distributions : part avec « toujours »'); p.wait_for_timeout(1500); P = s.plan()['vl']; R, S = P['reperes']['nb'], P['semaine'][:7]
    note(R['portee'] == 'toujours' and R['toujours'] == 2 and all(j['nb'] == (1 if j['premix'] else 2) for j in S), f"tous les jours, sauf les jours de Plémy (1) : {[j['nb'] for j in S]}"); note(all(m >= 1 for j in S for m in j['mels']), 'jamais une mélangeuse de 0 kg (deux moitiés)')
    note(p.get_attribute('.cmd [data-f="nb"][data-v="2"]', 'aria-pressed') == 'true' and re.search('Tous les jours, jusqu\'à ce que tu changes.*Jour de Plémy : 1 seule.*deux moitiés', k.txt('[data-nbtxt]')), f"et l'écran le dit : {k.txt('[data-nbtxt]')!r}"); k.image('6_deux_distributions'); k.forme('2 distributions')
    k.f('nb', 'auto'); k.p.wait_for_selector('.cmd [data-f="nb"][data-v="auto"]', state='detached'); p.wait_for_timeout(1200); note(s.plan()['vl']['reperes']['nb']['toujours'] is None and "L'appli choisit chaque jour" in k.txt('[data-nbtxt]'), '« Laisser l\'appli choisir » : revenu au calcul')
    k.f('pluie', 'A606|2'); k.attendre(lambda: k.de('pluie')); p.wait_for_timeout(1200); V = s.plan()['vl']; note(V['pluie'][0]['ms'] == 32 and "32 % jusqu'à ce soir. Demain, retour à 34 %" in k.txt('.cmd-pluie'), 'il a plu : 34 → 32 % au serveur et à l\'écran'); erreurs('pluie')
    k.f('plein'); k.f('oui'); k.etat('parti'); T = commandee(s.plan()); note(abs(sum(l['cible'] for l in T['lignes']) - 10000) < 1 and next(l['ms'] for l in T['lignes'] if l['code'] == 'A606') == 32, 'pleine après la pluie : 10 000 kg, maïs à 32 %, compté une seule fois')
    note(not any('Matière sèche changée' in a for a in s.plan()['vl']['avertissements']), 'la commande et le serveur ont la même matière sèche')
    k.f('annuler'); p.wait_for_selector('.cmd [data-f="plein"]'); note(not commandee(s.plan()) and 'Commande annulée' in k.txt('.cmd'), 'annulée au serveur aussi')
    k.f('partir'); k.f('de', 'poids'); p.select_option('#cmd-al', 'A606'); p.fill('#cmd-kg', '1500'); vus = k.kilos_ecran(); k.f('envoyer'); k.etat('parti'); T = commandee(s.plan()); note(kilos(T) == arrondi(vus) and vus['Maïs du haut'] == 1500, f"« Je pars de » 1 500 kg de maïs : {round(sum(l['cible'] for l in T['lignes']))} kg, mêmes kilos au serveur"); k.f('accueil')
    k.f('annuler'); p.wait_for_selector('.cmd [data-f="plein"]'); k.f('plein'); k.f('oui'); k.etat('parti'); k.f('manque'); p.select_option('#cmd-al', 'A606'); p.fill('#cmd-kg', '1000'); vus = k.kilos_ecran(); k.f('envoyer'); k.etat('parti'); T = commandee(s.plan())
    note(kilos(T) == arrondi(vus) and vus['Maïs du haut'] == 1000 and sum(vus.values()) <= 10001, f'« Il m\'en manque » : {round(sum(vus.values()))} kg, mêmes kilos au serveur'); k.f('accueil')
    k2 = M.tel(s, KEVIN); k2.aller('m/melangeuse'); k2.etat('parti'); k2.f('kilos'); note(arrondi(k2.kilos_ecran()) == kilos(T), 'autre téléphone de Kevin : la même commande, les mêmes kilos')
    s.lire('/avance', min=150); k.p.evaluate('window.__plus = 150 * 60000'); k.f('declarer'); k.f('auge', 'un_peu'); k.f('chauffe', 'oui'); k.f('declok'); k.etat('parti'); k.image('7_declaree'); fin = [x for x in s.feuille('Chargements') if x['type'] == 'fin'][0]
    note((fin['origine'], fin['auge_avant'], fin['auge_chauffe']) == ('déclarée', 'un_peu', 'oui') and abs(fin['pese_net_kg'] - sum(l['cible'] for l in T['lignes'])) < 1, 'déclarée : au serveur, avec l\'auge et « ça chauffait »')
    note(s.feuille('Commandes_melangeuse')[-1]['type'] == 'faite' and not commandee(s.plan()), 'la commande est faite'); k.aller('m/semaine'); k.p.wait_for_selector('.sem-gros'); note('1 déclarée' in k.txt('.sem-mel'), 'La semaine : « déclarée », jamais « pesée »'); note(not k.err + k2.err, f'aucune erreur de page {(k.err + k2.err)[:2]}')


def declare(M):
    s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); k = M.tel(s, KEVIN); k.aller('m/melangeuse'); k.f('plein'); k.f('oui'); k.etat('parti'); l = M.tel(s, LEA); l.carte(); commencer(l); T = l.ch()['t']['lignes']; p = l.p
    p.click('#mg-declarer'); b = l.image_de('dedans')
    with p.expect_file_chooser() as fc: p.click('#mg-declphoto')
    fc.value.set_files(b); p.fill('#mg-decltxt', 'le foin et l\'orge sont déjà dedans'); p.click('[data-decal="0"]'); p.click('[data-decal="1"]'); l.image('8_declarer'); l.forme('déclarer'); p.click('#mg-declok'); p.wait_for_selector('#mg-declare'); l.image('9_declare')
    note(l.attendre(lambda: len(s.feuille('Chargements')) == 2), 'une ligne par aliment au serveur'); F = s.feuille('Chargements'); note([(x['aliment'], x['pese_net_kg'], x['marque'], x['hors_tolerance'], x['photo']) for x in F] == [(x['aliment'], round(x['cible']), 'déclaré', 'non', '') for x in T[:2]] and 'déjà dedans' in F[0]['raison_sans_photo'], f"kilos prévus, marqués « déclaré » : {[(x['aliment'], x['pese_net_kg']) for x in F]}")
    ph = s.feuille('Photos'); note(l.attendre(lambda: len(s.feuille('Photos')) == 1) and 'déclaré, à voir par Kevin' in json.dumps(s.feuille('Photos'), ensure_ascii=False), 'la photo et l\'explication sont au serveur'); l.attendre(lambda: s.feuille('Messages')); m = [x for x in s.feuille('Messages') if 'déjà chargés sans photo' in json.dumps(x, ensure_ascii=False)]; note(len(m) == 1, 'Kevin a un message, un seul')
    b = [rond(x['cible']) for x in T]
    for i in range(2, 7): l.photo(b[i]); l.pesees(i + 1)
    p.wait_for_selector('#mg-melok'); note(l.attendre(lambda: l.de('controler')) and all(x['ordre'] > 2 for x in s.feuille('Lectures_balance')), 'le contrôle ne relit que les vraies pesées'); p.click('.mg-liste [data-ligne="0"] .mg-al'); p.click('#mg-corpoids'); p.fill('#mg-cor', str(round(T[0]['cible']) - 5)); p.click('#mg-corok'); l.attendre(lambda: s.feuille('Chargements')[-1]['type'] == 'correction'); l.finir()
    l.attendre(lambda: s.feuille('Chargements')[-1]['type'] == 'fin'); tot = round(T[0]['cible']) - 5 + round(T[1]['cible']) + sum(b[2:]); note(s.feuille('Chargements')[-1]['pese_net_kg'] == tot, f'déclaré, puis corrigé : compté dans le total ({tot} kg)'); k.aller('m/semaine'); k.p.wait_for_selector('.sem-gros'); t = k.txt('.sem-mel'); note('pesée, 1 poids tapé, 1 aliment déclaré' in t, f'La semaine : {t[60:190]!r}'); note(not l.err + k.err, f'aucune erreur {(l.err + k.err)[:2]}')


def carte(M):
    s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); l = M.tel(s, LEA)
    def cmd(i, total=6000):
        b = s.plan(KEVIN)['vl']['base']; t = sum(x['kgBrut'] for x in b); L = [{'cle': x['cle'], 'code': x['code'], 'aliment': x['aliment'], 'kg': round(x['kgBrut'] * total / t), 'ms': x['ms']} for x in b]
        r = s.appel(KEVIN, 'melangeuse.commander', id=i, lignes=L, total=sum(x['kg'] for x in L), prepaKg=0); assert r['ok'], r; return sum(x['kg'] for x in L)
    a = cmd('c1'); l.aller('messages'); t = l.carte(); note(mille(a) + ' kg' in t, f'S1 : la carte montre {a} kg')
    b = cmd('c2', 9000); l.p.click('#preteOuvrir'); l.p.wait_for_selector('#mg-avis'); t = l.txt('#mg-avis'); l.image('10_plan_change'); note(l.ch() is None and f'{mille(b)} kg au lieu de {mille(a)} kg' in t and 'Préparer la mélangeuse' in t, f'S1 : Kevin a changé les kilos : rien ne démarre, la page le dit : {t!r}')
    l.p.wait_for_timeout(600); r = l.p.evaluate("(() => { const a = document.querySelector('#mg-avis').getBoundingClientRect(), g = document.querySelector('#mg-go').getBoundingClientRect(); return [Math.round(a.top), Math.round(g.bottom), scrollY]; })()"); note(r[0] >= 0 and r[1] <= 780, f'S1 : la phrase et le bouton sont à l\'écran ({r})'); l.p.wait_for_timeout(1500); note(l.p.locator('#mg-avis').count() == 1, 'S1 : la phrase reste quand l\'écran se redessine')
    l.aller('messages'); l.carte(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Tom'); l.p.click('#preteOuvrir'); l.p.wait_for_selector('#mg-avis'); note(l.ch() is None and 'Le chauffeur du jour a changé : Tom.' in l.txt('#mg-avis'), 'S1 : Kevin a changé de chauffeur : dit, rien ne démarre'); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa')
    vider = lambda x: x.p.evaluate("localStorage.removeItem('arvorik_mel_v03')")
    l.aller('messages'); l.carte(); l.ctx.route(s.url + '/exec', lambda r: r.abort()); l.p.click('#preteOuvrir'); l.p.wait_for_selector('#mg-avis'); t = l.txt('#mg-avis'); l.image('11_pas_a_jour'); note(l.ch() is None, 'S1, sans réseau : la page s\'ouvre, rien ne démarre'); l.p.click('#mg-go'); l.p.wait_for_selector('.mg-mode .mg-liste'); note(sum(round(x['cible']) for x in l.ch()['t']['lignes']) == b and re.search(r'^Plan de \d+ h \d\d, pas à jour', t), f'S1, sans réseau : « Préparer » part sur le plan gardé, et la page l\'a dit : {t!r}'); l.ctx.unroute(s.url + '/exec')
    vider(l); l.aller('messages'); l.carte(); c = cmd('c3', 7000); lent = []
    l.ctx.route(s.url + '/exec', lambda r: lent.append(r) if 'melangeuse.plan' in (r.request.post_data or '') else r.continue_()); l.p.click('#preteOuvrir'); l.p.wait_for_selector('#mg-go'); l.p.wait_for_selector('#mg-avis', timeout=8000); note(l.ch() is None and 'le serveur ne répond pas' in l.txt('#mg-avis'), f"S1, serveur muet : la page est là tout de suite, en 5 s elle le dit, rien ne démarre ({l.txt('#mg-avis')!r})")
    [r.continue_() for r in lent]; l.p.wait_for_function("/au lieu de/.test((document.querySelector('#mg-avis') || {}).textContent || '')"); l.ctx.unroute(s.url + '/exec'); note(l.ch() is None and f'{mille(c)} kg au lieu de {mille(b)} kg' in l.txt('#mg-avis'), 'S1 : la réponse arrive après, différente : la page prend les nouveaux kilos et le dit')
    # S3 : commencée ailleurs
    l.aller('messages'); l.carte(); commencer(l); note(l.p.locator('#mg-planvieux').count() == 0, 'plan inchangé : « Préparer » démarre, sans message'); x0 = rond(l.ch()['t']['lignes'][0]['cible'])
    s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Tom'); t0 = M.tel(s, TOM); t0.carte(); l.photo(x0); l.pesees(1); l.attendre(lambda: len(s.feuille('Chargements')) == 1)
    t0.p.click('#preteOuvrir'); t0.p.wait_for_selector('#mg-avis'); note(t0.ch() is None and re.search(r'^Léa a commencé cette mélangeuse à \d+ h \d\d\.$', t0.txt('#mg-avis')), f"S3 : Tom touche « Commencer » juste après la 1re pesée de Léa : {t0.txt('#mg-avis')!r}")
    t0.aller('messages'); t = t0.carte(); t0.image('12_deja_commencee'); note('déjà commencée' in t and re.search(r'Léa a commencé cette mélangeuse à \d+ h \d\d\.', t) and 'est prête' not in t and 'Voir' in t, f'S3 : la carte de Tom : {t[:110]!r}')
    t0.p.click('#preteOuvrir'); t0.p.wait_for_selector('#mg-commencee'); t0.p.wait_for_timeout(500); note(t0.ch() is None, 'S3 : « Voir » ouvre la page, rien ne démarre')
    s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); l2 = M.tel(s, LEA); note('Tu as commencé cette mélangeuse à' in l2.carte(), 'S3 : le 2e téléphone de Léa : « Tu as commencé… »')
    l.aller('messages'); l.p.wait_for_timeout(2500); note(l.p.locator('#cartePrete .prete').count() == 0, 'S3 : sur le téléphone qui charge, pas de carte')
    # S2 : 2e mélangeuse, le soir
    s2 = M.serveur(); s2.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); T = s2.plan()['tournees'][0]; h = '08:05'
    s2.appel(LEA, 'melangeuse.fin', id='CX', tournee='VL', debut='07:30', finChargement='08:00', fin=h, debutDistribution=h, repartition={'VL_BREHAND': 1}, animauxLots={'VL_BREHAND': 150}, lignes=[{'code': x['code'], 'aliment': x['aliment'], 'net': x['cible'] / 3, 'ms': x['ms']} for x in T['lignes']])
    q = s2.appel(KEVIN, 'melangeuse.vljour', mel2Quand='soir', mel2Heure='18:00', nb=2)['prete']; note(q and q['tournee'] == 'VL2', f'S2 : 2e mélangeuse au plan du serveur ({q})')
    l3 = M.tel(s2, LEA); t = l3.carte(); l3.image('13_deuxieme'); note('Ta 2e mélangeuse : prévue à 18 h 00' in t and 'est prête' not in t, f'S2 : la carte écrit l\'heure : {t[:90]!r}'); l3.p.click('#preteOuvrir'); l3.p.wait_for_selector('#mg-go'); l3.p.wait_for_timeout(800); note(l3.ch() is None, 'S2 : un toucher ouvre la page, rien ne démarre')
    # D1 : code collé
    c6 = re.sub(r'\D', '', str(s.appel(KEVIN, 'socle.code_entree', prenom='Léa').get('code') or '')); z = M.tel(s, None); note(len(c6) == 6, 'D1 : Kevin fait un code'); z.p.click('#cxEntree'); z.p.keyboard.insert_text(c6[:3] + ' ' + c6[3:])
    z.p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.socle.ctx('melangeuse').utilisateur.prenom"); note(z.p.evaluate("ARVORIK.socle.ctx('melangeuse').utilisateur.prenom") == 'Léa', 'D1 : code collé avec un espace : accepté')
    e = [x for t in M.ts for x in t.err]; note(not e, f'aucune erreur de page {e[:2]}')


def reference(M):
    if not REF: print('SAUTÉ  3 cas de référence : donner ARVORIK_RATION_REF (hors dépôt)'); return
    R = json.loads(pathlib.Path(REF).read_text(encoding='utf8')); codes = {x[0]: f'A61{i}' for i, x in enumerate(R['lignes'])}; tmp = pathlib.Path(tempfile.mkdtemp()) / 'r.json'; tmp.write_text(json.dumps([[codes[x[0]], *x[1:]] for x in R['lignes']]))
    s = M.serveur(LOT2_RATION=str(tmp), LOT2_VACHES='202'); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); ms = lambda m: s.lire('/ration', ms=json.dumps({codes[a]: b for a, b in R[m].items()})); pl = codes['plemy']; nom = next(x[1] for x in R['lignes'] if x[0] == 'plemy')
    def chez_lea(vus, attendu, quoi, tol=1):
        l = M.tel(s, LEA); tot = nb(re.search(r'Total ([\d ]+) kg', l.carte())[1]); T = commandee(s.plan()); commencer(l)
        note(abs(tot - attendu) <= tol and kilos(l.ch()['t']) == kilos(T) == arrondi(vus), f'{quoi} : {tot:.0f} kg chez Léa (attendu {attendu}), chaque aliment comme sur l\'écran de Kevin')
    ms('ms_2312'); k = M.tel(s, KEVIN); k.aller('m/melangeuse'); k.f('partir'); k.f('de', 'poids'); k.p.select_option('#cmd-al', pl); k.p.fill('#cmd-kg', '1125'); v = k.kilos_ecran(); k.f('envoyer'); k.etat('parti'); chez_lea(v, 3496, '23/12, 1 125 kg de Plémy déjà chargés'); k.f('accueil')
    k.f('annuler'); k.f('plein'); k.f('oui'); k.etat('parti'); k.f('kilos'); chez_lea(k.kilos_ecran(), 10000, 'mélangeuse pleine', 0); k.f('annuler'); k.p.wait_for_selector('.cmd [data-f="plein"]')
    ms('ms_2012'); k3 = M.tel(s, KEVIN); k3.aller('m/melangeuse'); k3.f('plein'); k3.f('oui'); k3.etat('parti'); k3.f('manque'); k3.p.select_option('#cmd-al', pl); k3.p.fill('#cmd-kg', '1100'); v = k3.kilos_ecran(); k3.f('envoyer'); k3.etat('parti'); chez_lea(v, 9547, '20/12, 1 100 kg de Plémy seulement'); note(v[nom] == 1100, '20/12 : 1 100 kg de Plémy')
    e = [x for t in M.ts for x in t.err]; note(not e, f'aucune erreur de page {e[:2]}')


def versions(M):
    s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); k = M.tel(s, KEVIN); k.aller('m/melangeuse'); k.f('plein'); k.f('oui'); k.etat('parti'); T = commandee(s.plan())
    v = M.tel(s, LEA, True); t = v.carte(); note('10 000 kg' in t, 'téléphone d\'avant + serveur neuf : la carte, avec la commande de Kevin'); commencer(v, True); note(kilos(v.ch()['t']) == kilos(T), 'il la charge comme une tournée normale'); b = [rond(x['cible']) for x in v.ch()['t']['lignes']]
    for i, x in enumerate(b): v.photo(x); v.p.click('#mg-bon'); v.pesees(i + 1)
    v.finir(); note(v.attendre(lambda: len(s.feuille('Chargements')) == 8) and not commandee(s.plan()), 'chargement complet, 8 lignes ; la commande est faite, même sans le champ « commande »')
    s = M.serveur(AVANT); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); k = M.tel(s, KEVIN); k.aller('m/melangeuse'); k.p.wait_for_selector('#mg-go'); note(k.p.locator('.cmd').count() == 0, 'téléphone neuf + serveur d\'avant : Kevin arrive sur « Chargement », comme avant'); k.p.click('[data-o="commande"]'); k.f('plein'); k.f('oui'); k.etat('vieux'); t = k.txt('.cmd-pied'); note("le serveur n'est pas à jour. Rien n'est perdu" in t and len(k.p.evaluate('ARVORIK.socle.file()')) == 1, f'son onglet le dit et garde la commande : {t[:110]!r}')
    s.appel(LEA, 'refus.enregistrer', id='R1', lot='VL_BREHAND', kgRestant=100, resteMin=30, chauffe='non', cas=1, consigne='x'); l = M.tel(s, LEA); l.carte(); commencer(l); b = [rond(x['cible']) for x in l.ch()['t']['lignes']]; i = len(b) - 1
    for j, x in enumerate(b[:-1]): l.photo(x); l.pesees(j + 1)
    l.photo(b[i], 50); expect(l.p.locator('#mg-lu')).to_contain_text('Reprends la photo'); l.photo(b[i], 50); l.p.wait_for_selector('#mg-bon'); note('Regarde bien la balance' in l.txt('#mg-lu') and len(l.de('lire')) == 1, 'un seul lecteur : 2 photos pareilles, « Regarde bien la balance », 2e lecteur demandé une seule fois'); l.p.click('#mg-bon'); l.pesees(i + 1)
    l.finir(); note(l.attendre(lambda: len(s.feuille('Chargements')) == len(b) + 1) and s.feuille('Chargements')[-1]['pese_net_kg'] == sum(b), 'chargement complet au serveur d\'avant, rien de perdu'); e = [x for t in M.ts for x in t.err]; note(l.p.locator('.mg-des').count() == 0 and not e, f'aucune erreur {e[:2]}')


def touchers(M):
    """un chargement normal, de la carte à « Terminé », même serveur, mêmes kilos : téléphone d'avant contre téléphone neuf"""
    R = {}
    for quoi, vieux in (('0.6.6', True), ('0.6.7', False)):
        s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); s.appel(LEA, 'refus.enregistrer', id='R1', lot='VL_BREHAND', kgRestant=100, resteMin=30, chauffe='non', cas=1, consigne='x')
        l = M.tel(s, LEA, vieux); l.carte(); l.touchers(); T = lambda: l.p.evaluate('window.__t'); commencer(l, vieux); d = T(); b = [rond(x['cible']) for x in l.ch()['t']['lignes']]
        for i, x in enumerate(b):
            l.photo(x)
            if vieux: l.p.click('#mg-bon')
            if not l.pesees(i + 1): note(False, f'{quoi} : photo {i + 1} pas gardée')
        l.p.wait_for_selector('#mg-melok'); m = T(); l.finir(); f = T(); F = lambda: s.feuille('Chargements'); note(l.attendre(lambda: len(F()) == len(b) + 1) and F()[-1]['pese_net_kg'] == sum(b), f'{quoi} : chargement complet, {sum(b)} kg'); R[quoi] = (d, m - d, f - m, f, len(b))
    a, n = R['0.6.6'], R['0.6.7']; note(n[3] < a[3] and n[0] == a[0] + 1 and all(y <= x for x, y in zip(a[1:], n[1:])) and n[1] == n[4], f'touchers (« Commencer », {n[4]} aliments, fin, total) : {a[:4]} en 0.6.6, {n[:4]} en 0.6.7'); e = [x for t in M.ts for x in t.err]; note(not e, f'aucune erreur {e[:2]}')


class Monde:
    def __init__(self, nav, neuf, vieux, dossier): self.nav, self.neuf, self.vieux, self.dossier, self.ss, self.ts = nav, neuf, vieux, dossier, [], []
    def serveur(self, *a, **env): self.ss.append(Serveur(*a, **env)); return self.ss[-1]
    def tel(self, s, cle, vieux=False): self.ts.append(Tel(self.nav, self.vieux if vieux else self.neuf, s, cle, self.dossier if vieux else None)); return self.ts[-1]
    def fermer(self): [t.ctx.close() for t in self.ts]; [s.proc.terminate() for s in self.ss]


def main(parties=None):
    srv = serveur(); d = tempfile.mkdtemp(); tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', AVANT], cwd=ICI.parent, capture_output=True, check=True).stdout)).extractall(d, filter='data')

    class Vieux(Calme):
        def translate_path(self, path): self.directory = d; return http.server.SimpleHTTPRequestHandler.translate_path(self, path)
    s2 = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Vieux); threading.Thread(target=s2.serve_forever, daemon=True).start(); choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in parties or (parcours, ecran, declare, carte, reference, versions, touchers):
            if choix and f.__name__ not in choix: continue
            print('---', f.__name__, flush=True); M = Monde(nav, f'http://127.0.0.1:{srv.server_address[1]}/', f'http://127.0.0.1:{s2.server_address[1]}/', d)
            try: f(M)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
                for i, t in enumerate(M.ts): t.p.screenshot(path=str(CAPT / f'echec_{f.__name__}_{i}.png'), full_page=True); print('      ', i, t.p.url, t.err[:3])
            M.fermer()
        nav.close()
    srv.shutdown(); s2.shutdown(); print(f'{pathlib.Path(sys.argv[0]).stem} : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
