"""Refus auge par auge et godet : vrai téléphone (Chromium 390 × 844), VRAIS .gs sur les faux services Google.
Personnes, ration, effectif et kilos INVENTÉS (150 vaches, 50 kg bruts : 1 h = 312,5 kg).
   CHROME=/opt/pw-browsers/chromium python3 tests/refus_auges_playwright.py [dossier des captures]     SEULEMENT=a,c pour une partie"""
import base64, datetime, http.server, json, os, pathlib, re, subprocess, sys, tempfile, threading, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from auge_saisies_playwright import SERVEUR_JS, Base, lisse, nombre
from playwright.sync_api import sync_playwright

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 and __name__ == '__main__' else '/tmp/arvorik_refus_auges'); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN, LEA, TOM = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01', 'TOMTESTANCIENLIEN01'
VEN, LUN = '2027-01-01', '2027-01-04'
IMG = {'name': 'auge.png', 'mimeType': 'image/png', 'buffer': base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')}
PARENTS = """g.executer('(function () { var f0 = DriveApp.getFileById; DriveApp.getFileById = function (id) { var f = f0(id), d = "D_" + f.getBlob().dossier, fini = false; f.getParents = function () { return { hasNext: function () { return !fini; }, next: function () { fini = true; return { getId: function () { return d; } }; } }; }; return f; }; })()');
g.personnes("""
SERVEUR = SERVEUR_JS.replace('g.personnes(', PARENTS, 1).replace("'Prepa', 'Auge'", "'Prepa', 'Auge', 'Historique', 'Bilan', 'RefusAuges'")
ok, ko = [], []


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


class Appli:
    def __init__(s, dossier):
        s.dossier = str(dossier); moi = s

        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(h, *a, **k): super().__init__(*a, directory=moi.dossier, **k)
            def log_message(h, *a): pass
        s.srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=s.srv.serve_forever, daemon=True).start()
        s.url = f'http://127.0.0.1:{s.srv.server_address[1]}/'


class Monde:
    def __init__(s, nav, script): s.nav, s.script, s.bases, s.tels, s.applis = nav, script, [], [], []
    def base(s, iso=VEN + 'T06:10:00'): b = Base(s.script, iso); s.bases.append(b); return b
    def appli(s, dossier=ICI.parent): a = Appli(dossier); s.applis.append(a); return a
    def tel(s, b, cle=TOM, appli=None): t = Tel(s.nav, b, cle, appli or s.appli()); s.tels.append(t); return t
    def fermer(s):
        for t in s.tels: t.c.close()
        for a in s.applis: a.srv.shutdown()
        for b in s.bases: b.p.kill()


class Tel:
    def __init__(s, nav, b, cle, appli):
        s.b, s.cle, s.appli, s.coupe, s.appels, s.err, s.touchers = b, cle, appli, False, [], [], 0
        s.c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); s.c.set_default_timeout(8000)
        s.c.clock.install(time=datetime.datetime.fromisoformat(b.iso + '+01:00'))
        s.c.route('https://**', lambda r: r.abort()); s.c.route('**/exec', s.route); s.c.route('**/config.js', s.conf)
        s.p = None

    def conf(s, r):
        t = (pathlib.Path(s.appli.dossier) / 'config.js').read_text(encoding='utf8')
        r.fulfill(content_type='application/javascript', body=re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.b.url}/exec"', t))

    def route(s, r):
        d = json.loads(r.request.post_data or '{}')
        if s.coupe: return r.abort()
        s.appels.append(d)
        r.continue_()

    def ouvrir(s, vue='m/refus', attendre='.rp-vue'):
        if s.p: s.p.close()
        s.p = p = s.c.new_page(); p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else s.err.append(str(e))); p.on('dialog', lambda d: d.accept())
        p.on('console', lambda m: s.err.append(m.text) if m.type == 'error' and 'ERR_' not in m.text and 'Failed to load resource' not in m.text else None)
        p.goto(f'{s.appli.url}index.html?cle={s.cle}#{vue}'); p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom")
        if attendre: p.wait_for_selector(attendre)
        p.wait_for_timeout(1200); return p

    def t(s, sel): s.p.click(sel); s.touchers += 1; s.p.wait_for_timeout(80)
    def txt(s, sel): return lisse(s.p.locator(sel).first.inner_text())
    def page(s): return lisse(s.p.inner_text('main'))
    def attente(s): return s.p.evaluate("ARVORIK.socle.file().then(f => f.length)")
    def partir(s, ms=30000):
        s.coupe = False; s.p.evaluate("dispatchEvent(new Event('online'))")
        for i in range(ms // 300):
            if s.attente() == 0: s.p.wait_for_timeout(700); return True
            if i % 10 == 9: s.p.evaluate("dispatchEvent(new Event('online'))")
            s.p.wait_for_timeout(300)
        return False
    def auge(s, k): s.t(f'[data-auge="{k}"]')
    def accueil(s): s.t('[data-a=retour]') if s.p.locator('[data-a=retour]').count() else None
    def photo(s, place):
        with s.p.expect_file_chooser() as f: s.t(f'[data-photo="{place}"]')
        f.value.set_files(IMG); s.p.wait_for_selector(f'[data-photo="{place}"] img')
    def sans(s, moment, raison='Trop sombre'):
        s.t(f'[data-impossible="{moment}1"]'); s.t(f'[data-raison="{moment}"][data-v="{raison}"]')
    def image(s, nom): s.p.wait_for_timeout(150); s.p.screenshot(path=str(CAPT / (nom + '.png')), full_page=True)
    def forme(s, nom, mini=44):
        petits = s.p.evaluate("""[...document.querySelectorAll('.rp button, .rp summary, .rp input:not([type=hidden])')].filter(b=>b.offsetParent)
          .map(b=>{const r=b.getBoundingClientRect();return [(b.innerText||b.type||'').slice(0,18),Math.round(r.width),Math.round(r.height)]}).filter(x=>x[1]<44||x[2]<44)""")
        large = s.p.evaluate('document.documentElement.scrollWidth')
        note(not petits and large <= 390, f'{nom} : boutons de 44 px au moins, largeur {large} ≤ 390 {petits[:4] or ""}')

    def faire(s, k, h, photos=False, capt=False, chauffe='non'):
        """une auge du début à la fin ; les kilos : « C'est juste », sinon écrits"""
        s.auge(k)
        if capt: s.image(f'{k}_1_photos_avant')
        if photos: s.photo('avant1'); s.photo('avant2')
        else: s.sans('avant')
        if capt: s.image(f'{k}_2_heures')
        s.t(f'[data-h="{h}"]')
        if capt: s.image(f'{k}_3_kilos')
        if s.p.locator('[data-juste]').count(): s.t('[data-juste]')
        else: s.p.fill('[data-kg]', '35'); s.p.locator('[data-kg]').press('Tab'); s.p.wait_for_timeout(100)
        if capt: s.image(f'{k}_4_chauffe')
        s.t(f'[data-chauffe="{chauffe}"]')
        if capt: s.image(f'{k}_5_photos_apres')
        if photos: s.photo('apres1'); s.photo('apres2')
        else: s.sans('apres')
        if capt: s.image(f'{k}_6_pret'); s.forme(k + ' prêt à enregistrer')
        s.t('[data-a=envoyer]'); s.p.wait_for_selector('.rp-fait'); s.p.wait_for_timeout(500)
        if capt: s.image(f'{k}_7_fait'); s.forme(k + ' fait')


def lignes(b, nom): return b.onglet(nom)
def vl(b): return [x for x in lignes(b, 'Refus') if x.get('code_lot') == 'VL_BREHAND']
def lot(b, c): return [x for x in lignes(b, 'Refus') if x.get('code_lot') == c]
def ev(b, type_): return [x for x in b.ev() if x.get('type') == type_ and not x.get('annule_le')]
def kg_couloir(b, h): return nombre(ev(b, 'reste')[0].get('kg_confirme'))


def a(M):
    b = M.base(); t = M.tel(b); t.ouvrir()
    noms = [lisse(x) for x in t.p.locator('.rp-auge b').all_inner_texts()]
    note(noms == ['Vaches nord', 'Vaches sud', 'Prépas', 'Hangar génisses', 'Maguelo', 'Plémy', 'Godet'], f'a. 7 boutons dans l\'ordre {noms}')
    note(min(t.p.evaluate("[...document.querySelectorAll('.rp-auge')].map(x=>x.getBoundingClientRect().height)")) >= 64, 'a. boutons d\'accueil de 64 px au moins')
    t.forme('a. accueil'); t.image('a_accueil')
    # étapes qui se déplient ; sans photo ni raison, on ne peut pas enregistrer
    t.auge('vaches_nord'); note(t.p.locator('.rp-etape').count() == 1, 'a. une seule étape au départ')
    note(t.p.locator('[data-a=envoyer]').count() == 0, 'a. pas de bouton Enregistrer avant les réponses')
    t.p.click('[data-a=retour]'); t.faire('vaches_nord', '1', photos=True, capt=True)
    note('Jusqu\'à 7 h' in t.txt('.rp-fait'), f'a. l\'heure de fin et d\'où elle vient : {t.txt(".rp-fait")[:160]!r}')
    suiv = t.txt('.rp-fait ~ .rp-env-b'); note('Vaches sud' in suiv, f'a. « Auge suivante » : {suiv}')
    t.p.click('.rp-fait ~ .rp-env-b'); note(t.txt('.rp h2') == 'Vaches sud', 'a. l\'auge suivante s\'ouvre')
    # cas normal, photos données : 4 touchers de réponse
    t.photo('avant1'); t.photo('avant2'); t.touchers = 0
    t.t('[data-h="2"]'); t.t('[data-juste]'); t.t('[data-chauffe="non"]'); avant = t.touchers
    t.photo('apres1'); t.photo('apres2'); t.touchers = avant
    t.t('[data-a=envoyer]'); note(t.touchers == 4, f'a. 4 touchers sans les photos ({t.touchers})'); t.p.wait_for_selector('.rp-fait')
    t.partir()
    v = vl(b); note(len(v) == 1 and nombre(v[0]['reste_min']) == 90, f'a. nord 1 h + sud 2 h : UNE ligne des vaches, 90 min {[(x["kg_restant"], x["reste_min"]) for x in v]}')
    t.p.click('[data-a=retour]')
    note('Fait à' in t.txt('[data-auge="vaches_nord"]') and '1 h · environ' in t.txt('[data-auge="vaches_nord"]'), 'a. le bouton dit : ' + t.txt('[data-auge="vaches_nord"]'))
    # prépas
    t.t('[data-a=prepas]'); t.forme('a. prépas'); t.image('a_prepas'); t.faire('box2', '2', capt=True)
    t.p.click('[data-a=retour]'); note(t.txt('.rp h2') == 'Prépas', 'a. « ‹ Refus » d\'un box revient aux prépas')
    t.faire('box3', '1', capt=True); t.p.click('[data-a=retour]'); t.p.click('[data-a=retour]')
    for k, h in (('hangar', '3'), ('maguelo', '4'), ('plemy', '0')):
        t.faire(k, h, photos=(k == 'hangar'), capt=True); t.p.click('.rp-large[data-a=retour]')
    t.partir()
    codes = [len(lot(b, c)) for c in ('PREPA', 'GEN_HANGAR', 'TAR_MAGUELO', 'GEN_PLEMY')]
    note(codes == [2, 1, 1, 1], f'a. PREPA (box 2 puis box 2+3), hangar, maguelo, plémy {codes}')
    note(nombre(lot(b, 'PREPA')[-1]['kg_restant']) == 70, f'a. la dernière ligne prépa fait la somme {lot(b, "PREPA")[-1]["kg_restant"]}')
    # godet
    t.auge('godet'); t.image('godet_1_photo'); t.photo('avant1'); t.image('godet_2_origine'); t.t('[data-prov="sud"]'); t.image('godet_3_nombre'); t.t('[data-nb="2"]'); t.image('godet_4_kilos')
    note('jamais été pesé' in t.page(), 'a. « ce godet n\'a jamais été pesé », kilos vides et obligatoires')
    note(t.p.is_disabled('[data-a=envoyer]'), 'a. sans kilos : « Enregistrer » éteint')
    t.p.fill('[data-kg]', '260'); t.p.locator('[data-kg]').press('Tab'); t.p.wait_for_timeout(150); t.forme('a. godet'); t.image('godet_5_pret')
    t.t('[data-a=envoyer]'); t.p.wait_for_selector('.rp-fait'); note('fumière de la métha' in t.txt('.rp-fait') and 'génisses' not in t.txt('.rp-fait'), 'a. « Vide-le à la fumière de la métha »')
    t.image('godet_6_fait'); t.partir()
    j = ev(b, 'jete'); note(len(j) == 1 and nombre(j[0]['valeur']) == 260 and j[0]['couloir'] == 'sud', f'a. un « jete » de 260 kg au sud {j}')
    t.p.click('.rp-large[data-a=retour]'); note('2 godets notés' in t.txt('[data-auge="godet"]'), 'a. « 2 godets notés » : ' + t.txt('[data-auge="godet"]'))
    note(len(lignes(b, 'Refus_auges')) == 8, f'a. 8 saisies au détail ({len(lignes(b, "Refus_auges"))})')
    r = [x for x in lignes(b, 'Refus_auges') if x['auge'] == 'maguelo'][0]
    note('Trop sombre' in r['raisons_json'], 'a. la raison « sans photo » est gardée')
    t.image('a_accueil_fait'); t.forme('a. accueil rempli')
    note(not t.err, f'a. aucune erreur de console {t.err[:3]}')


def b_(M):
    """même tas : refus jetés au nord, puis le godet"""
    b = M.base(); t = M.tel(b); t.ouvrir()
    t.auge('vaches_nord'); t.sans('avant'); t.t('[data-h="2"]'); t.t('[data-juste]'); t.t('[data-chauffe="partie"]')
    moitie = t.p.input_value('[data-jete]'); note(nombre(moitie) > 0, f'b. « Combien tu jettes ? » rempli avec la moitié ({moitie})')
    t.t('[data-j="-1"]'); jete = nombre(t.p.input_value('[data-jete]')); note(jete == nombre(moitie) - 50, f'b. − 50 kg ({jete})')
    t.image('b_partie'); t.sans('apres'); t.t('[data-a=envoyer]'); t.p.wait_for_selector('.rp-fait'); t.partir()
    t.p.click('.rp-large[data-a=retour]'); t.auge('godet'); t.sans('avant') if False else None
    t.t('[data-impossible="avant1"]'); t.t('[data-raison="avant"][data-v="Pas le temps"]'); t.t('[data-prov="nord"]')
    q = t.txt('.rp-tas'); note('Tu as déjà noté' in q and 'C\'est le même tas ?' in q, f'b. question : {q}'); t.image('b_meme_tas'); t.forme('b. même tas')
    t.t('[data-tas="oui"]'); t.t('[data-nb="1"]'); t.p.fill('[data-kg]', '240'); t.p.locator('[data-kg]').press('Tab'); t.p.wait_for_timeout(150)
    t.t('[data-a=envoyer]'); t.p.wait_for_selector('.rp-fait'); t.partir()
    j = ev(b, 'jete'); note(len(j) == 1 and nombre(j[0]['valeur']) == 240, f'b. une seule fois : le godet remplace {[(x["couloir"], x["valeur"]) for x in j]}')
    note(not t.err, f'b. aucune erreur de console {t.err[:3]}')


def c(M):
    """sans réseau, appli fermée puis rouverte, retour du réseau : une ligne chacune"""
    b = M.base(); t = M.tel(b); t.ouvrir(); t.coupe = True
    t.faire('vaches_nord', '1', photos=True); note('Gardé sur le téléphone' in t.txt('.rp-fait'), 'c. « Gardé sur le téléphone, pas encore parti »')
    t.p.click('.rp-large[data-a=retour]'); t.faire('vaches_sud', '1', photos=True); t.p.click('.rp-large[data-a=retour]')
    # un brouillon à moitié, photo comprise
    t.auge('hangar'); t.photo('avant1'); t.p.click('[data-a=retour]')
    t.ouvrir()
    note('Gardé sur le téléphone' in t.txt('[data-auge="vaches_nord"]') and 'Commencé' in t.txt('[data-auge="hangar"]'), 'c. après réouverture : ' + t.txt('[data-auge="vaches_nord"]') + ' / ' + t.txt('[data-auge="hangar"]'))
    t.image('c_sans_reseau'); t.auge('hangar'); note(t.p.locator('[data-photo="avant1"] img').count() == 1, 'c. la photo du brouillon est revenue'); t.p.click('[data-a=retour]')
    note(t.partir(), 'c. tout est parti au retour du réseau')
    d = lignes(b, 'Refus_auges')
    photos = sum(len(json.loads(x['photos_json'] or '{}')) for x in d)
    note(len(d) == 2 and len(vl(b)) == 1 and len(ev(b, 'reste')) == 2 and photos == 8, f'c. une ligne chacune, 8 photos : {len(d)}, {len(vl(b))}, {len(ev(b, "reste"))}, {photos}')
    t.p.wait_for_timeout(800); note('Fait à' in t.txt('[data-auge="vaches_sud"]'), 'c. « Fait à … » ensuite')
    note(not t.err, f'c. aucune erreur de console {t.err[:3]}')


def d_(M):
    """un brouillon commencé avec l'écran 0.7.3 : nord et sud donnent deux auges"""
    b = M.base(); t = M.tel(b); t.ouvrir()
    vieux = {'jour': VEN, 'F': {'id': 'Qvieux0001', 'reste': {'nord': 2, 'sud': 0.5}, 'jete': {'nord': None, 'sud': None, 'unite': 'godet'}, 'lots': {'GEN_HANGAR': {'bon': 3, 'jete': None, 'kg': ''}}, 'photos': {}, 'poids': '', 'date': '', 'corrige': None}}
    t.p.evaluate("v => localStorage.setItem('arvorik_refus_page_tom', v)", json.dumps(vieux))
    t.ouvrir()
    note('Commencé' in t.txt('[data-auge="vaches_nord"]') and 'Commencé' in t.txt('[data-auge="vaches_sud"]') and 'Commencé' in t.txt('[data-auge="hangar"]'), 'd. le brouillon 0.7.3 est repris : ' + t.page()[:200])
    t.auge('vaches_nord'); t.sans('avant'); note(t.p.get_attribute('[data-h="2"]', 'aria-pressed') == 'true', 'd. nord : 2 h reprises')
    note(t.p.evaluate("localStorage.getItem('arvorik_refus_page_tom')") is None and len(b.onglet('Refus_auges')) == 0, 'd. rien n\'est parti tout seul')
    # celui d'hier n'est jamais envoyé
    t.p.evaluate("v => localStorage.setItem('arvorik_refus_auges_tom', v)", json.dumps({'jour': '2026-12-31', 'b': {'plemy': {'id': 'Phier00001', 'auge': 'plemy', 'heures': 1}}}))
    t.ouvrir()
    note('n\'est pas parti' in t.page() and 'Pas encore fait' in t.txt('[data-auge="plemy"]'), 'd. le brouillon d\'hier n\'est pas envoyé, et l\'écran le dit')
    note(not t.err, f'd. aucune erreur de console {t.err[:3]}')


def e(M):
    """lundi : nord et sud puis le nettoyage ; et le nettoyage seul"""
    b = M.base(LUN + 'T06:10:00'); t = M.tel(b); t.ouvrir()
    t.faire('vaches_nord', '1'); t.p.click('.rp-large[data-a=retour]'); t.faire('vaches_sud', '2'); t.p.click('.rp-large[data-a=retour]'); t.partir()
    t.t('[data-a=lundi]'); t.p.wait_for_selector('[data-a=enregistrer]'); t.p.wait_for_timeout(600); t.image('e_lundi')
    note('1 h' in t.txt('[data-reste="br:nord"]') and '2 h' in t.txt('[data-reste="br:sud"]'), f'e. le nettoyage reprend les heures ({t.txt("[data-reste=\"br:nord\"]")}, {t.txt("[data-reste=\"br:sud\"]")})')
    for c_ in ('nord', 'sud'):
        if t.p.get_attribute(f'[data-rien="{c_}"]', 'aria-pressed') != 'true': t.t(f'[data-rien="{c_}"]')
    t.t('[data-juste="br"]'); t.t('[data-a=enregistrer]'); t.p.wait_for_timeout(800); t.partir()
    note(len(ev(b, 'nettoyage')) == 1 and len(vl(b)) == 1, f'e. nettoyage noté, pas de 2e ligne des vaches ({len(vl(b))})')
    b2 = M.base(LUN + 'T06:10:00'); t2 = M.tel(b2); t2.ouvrir()
    t2.t('[data-a=lundi]'); t2.p.wait_for_selector('[data-a=enregistrer]'); t2.p.wait_for_timeout(600)
    for c_ in ('nord', 'sud'): t2.t(f'[data-rien="{c_}"]'); t2.t(f'[data-h="br:{c_}:1"]'); t2.t(f'[data-h="br:{c_}:1"]')
    t2.t('[data-juste="br"]'); t2.t('[data-a=enregistrer]'); t2.p.wait_for_timeout(800); t2.partir()
    note(len(vl(b2)) == 1 and nombre(vl(b2)[0]['reste_min']) == 60, f'e. nettoyage seul : la ligne des vaches comme avant ({[(x["reste_min"], x["kg_restant"]) for x in vl(b2)]})')
    note(not t.err + t2.err, f'e. aucune erreur de console {(t.err + t2.err)[:3]}')


def f(M):
    """Kevin : photos, « sans photo », Vu, corriger, une autre date, ses blocs"""
    b = M.base(); t = M.tel(b); t.ouvrir(); t.faire('vaches_nord', '1', photos=True); t.p.click('.rp-large[data-a=retour]'); t.faire('plemy', '2'); t.partir()
    k = M.tel(b, KEVIN); k.ouvrir()
    note('sans photo : avant : Trop sombre' in k.page(), 'f. « sans photo » et la raison : ' + k.txt('.rp-notes')[:200])
    k.t('.rp-notes li:has([data-a=voir]) [data-a=voir]'); k.p.wait_for_selector('.rp-vues img'); note(k.p.locator('.rp-vues img').count() == 4, 'f. les 4 photos'); k.image('f_kevin_photos')
    k.t('.rp-notes li:first-child [data-a=vu]'); k.p.wait_for_timeout(600); note('vu à' in k.txt('.rp-notes li:first-child'), 'f. « Vu »')
    k.p.click('[data-z=kevin] summary'); k.p.wait_for_timeout(200); k.forme('f. Kevin'); k.image('f_kevin_reglages')
    note('Godet' in k.txt('[data-z=kevin]') and 'Consommation retenue' in k.txt('[data-z=kevin]'), 'f. poids du godet et comment l\'appli décide')
    # corriger : les photos restent, la dernière compte
    k.t('.rp-notes li:has-text("Vaches nord") [data-a=corriger]'); note('Tu corriges' in k.page() and k.p.locator('[data-etape]').count() == 5, 'f. corriger : tout est ouvert')
    k.t('[data-h="3"]'); k.t('[data-juste]'); k.t('[data-a=envoyer]'); k.p.wait_for_selector('.rp-fait'); k.partir()
    note(len(ev(b, 'reste')) == 1 and nombre(ev(b, 'reste')[0]['valeur']) == 3, f'f. un seul « reste » nord compté : 3 h {[x["valeur"] for x in ev(b, "reste")]}')
    dern = [x for x in lignes(b, 'Refus_auges') if x['auge'] == 'vaches_nord'][-1]
    note(len(json.loads(dern['photos_json'])) == 4, 'f. les photos sont gardées par la correction')
    # une autre date
    k.p.click('.rp-large[data-a=retour]'); k.p.click('[data-z=kevin] summary'); k.p.fill('[data-passe=date]', '2026-12-30'); k.p.fill('[data-passe=heure]', '06:00'); k.t('[data-a=passe]')
    note(k.p.locator('.rp-auge').count() == 3 and 'Jour passé' in k.page(), f'f. autre date : vaches et godet ({k.p.locator(".rp-auge").count()})')
    k.auge('vaches_sud'); k.t('[data-h="1"]'); k.t('[data-juste]'); k.t('[data-chauffe="non"]'); k.t('[data-a=envoyer]'); k.p.wait_for_selector('.rp-fait'); k.partir()
    note([x['date'] for x in ev(b, 'reste')].count('2026-12-30') == 1 and len(vl(b)) == 0, 'f. noté au 30/12, sans ligne des vaches d\'aujourd\'hui')
    # gratter
    t.ouvrir(); t.p.click('[data-z=gratter] summary'); t.forme('f. gratter'); t.t('[data-gratte="VL_BREHAND"]'); t.p.wait_for_timeout(800)
    note(len(b.onglet('Grattage')) == 1 and 'Gratté aujourd' in t.txt('[data-z=gratter]'), 'f. grattage noté')
    note(not t.err + k.err, f'f. aucune erreur de console {(t.err + k.err)[:3]}')


def g(M):
    """liens vers les anciens écrans, et serveur 0.7.3 : la saisie attend et l'écran le dit"""
    b = M.base(); t = M.tel(b)
    for vue, titre in (('m/auge', 'Vaches nord'), ('m/auge_jete', 'Godet'), ('m/auge_lundi', None)):
        t.ouvrir(vue)
        if titre: note(t.txt('.rp h2') == titre, f'g. {vue} ouvre {titre} ({t.page()[:80]!r})')
        else: note(t.p.locator('[data-lundi] .al-carte').count() > 0, f'g. {vue} ouvre le nettoyage du lundi')
    note(not t.err, f'g. aucune erreur de console {t.err[:3]}')


PARTIES = {'a': a, 'b': b_, 'c': c, 'd': d_, 'e': e, 'f': f, 'g': g}


def main():
    seules = os.environ.get('SEULEMENT', '').split(',') if os.environ.get('SEULEMENT') else list(PARTIES)
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
        script = pathlib.Path(tmp) / 'serveur.js'; script.write_text(SERVEUR, encoding='utf8')
        nav = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for n in seules:
            M = Monde(nav, script)
            try: PARTIES[n](M)
            except Exception as ex:
                note(False, f'{n} : le scénario s\'arrête : {str(ex)[:300]}'); traceback.print_exc()
                for i, t in enumerate(M.tels):
                    try: t.image(f'ECHEC_{n}_{i}'); print('ERR console', t.err[:5])
                    except Exception: pass
            finally: M.fermer()
        nav.close()
    print(f'\nrefus_auges_playwright : {len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
