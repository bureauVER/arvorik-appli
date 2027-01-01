"""v0.6.8 – Auge 6 h, de bout en bout : VRAIS Api.gs, Refus.gs et Melangeuse.gs (faux Google), VRAI téléphone (390 × 844).
Personnes et photos INVENTÉES (photos dessinées par ce script).
1. Parcours complet et compte des touchers. 2. « Ça chauffe » à l'écran. 3. Réseau coupé après la 2e photo (réponse perdue), page fermée,
rouverte, réseau revenu : 1 ligne, 4 photos. 4. Page fermée AVANT « Envoyer » : le brouillon est là. 5. Galerie, photo ajoutée après.
6. Kevin : la vue, « Vu ». 7. Serveur vieux, puis à jour : rien de perdu. 8. Boutons de 44 px, pas de défilement de côté.
Usage : CHROME=/opt/pw-browsers/chromium python3 tests/auge_playwright.py [dossier des captures]"""
import datetime, io, json, os, pathlib, re, subprocess, sys, tempfile, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw

ICI = pathlib.Path(__file__).resolve().parent
CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/arvorik_captures_auge'); CAPT.mkdir(parents=True, exist_ok=True)
KEVIN, LEA, TOM = 'KEVINTESTANCIENLIEN1', 'LEATESTANCIENLIEN01', 'TOMTESTANCIENLIEN01'
ok, ko = [], []


def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)
def lisse(t): return re.sub(r'[\s\u00a0\u202f]+', ' ', t).strip()


def dessin(chemin, n, l=3000, h=2250):
    """une auge dessinée : couloir gris, auge claire, tas de ration"""
    im = Image.new('RGB', (l, h), (150, 158, 164)); d = ImageDraw.Draw(im)
    d.polygon([(0, h * .55), (l, h * .25), (l, h * .75), (0, h)], fill=(214, 206, 186))
    for k in range(n * 3): d.ellipse([l * (.05 + k * .07), h * (.62 - k * .02), l * (.15 + k * .07), h * (.78 - k * .02)], fill=(120, 98, 48))
    im.save(chemin, quality=85); return str(chemin)


def faux_api(*args):
    p = subprocess.Popen(['node', str(ICI / 'faux_serveur_api.js'), *args], stdout=subprocess.PIPE, text=True, env={**os.environ, 'ARVORIK_MELANGEUSE': '1', 'ARVORIK_DELAI_MS': '0'})
    return p, 'http://127.0.0.1:%d' % json.loads(p.stdout.readline())['port']


def js(api, code): return json.loads(urllib.request.urlopen(api + '/executer?code=' + urllib.parse.quote(code)).read()).get('r')


PARENTS = '''(function () { var f0 = DriveApp.getFileById; DriveApp.getFileById = function (id) { var f = f0(id), d = "D_" + f.getBlob().dossier, fini = false;
  f.getParents = function () { return { hasNext: function () { return !fini; }, next: function () { fini = true; return { getId: function () { return d; } }; } }; }; return f; }; return 1; })()'''
LIGNES = 'JSON.stringify(refus_lignes_("Refus", 400).filter(function (o) { return o.code_lot === "AUGE_6H"; }))'


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    pa, api = faux_api(); pb, vieux = faux_api('v064'); err, autres = [], []
    js(api, PARENTS)
    lignes = lambda: json.loads(js(api, LIGNES))
    tmp = pathlib.Path(tempfile.mkdtemp()); photos = [dessin(tmp / f'{i}.jpg', i) for i in range(1, 5)]
    try:
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)

            class Tel:
                """un téléphone : le contexte reste (mémoire), la page se ferme et se rouvre"""
                def __init__(s, cle, a=api):
                    s.cle, s.api, s.coupe, s.appels, s.touchers, s.avant = cle, a, False, [], 0, None
                    s.c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR'); s.c.set_default_timeout(15000)
                    s.c.route('https://**', lambda r: r.abort())
                    s.c.route('**/exec', s.route)
                    s.c.route('**/config.js', s.conf)

                def conf(s, r):
                    t = (ICI.parent / 'config.js').read_text(encoding='utf8').replace('"refus_page+css", ', '').replace('"kpi+css", ', '');   # lot 2 : ancien écran ; sans les KPI, l'accueil garde les tuiles
                    t = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.api}/exec"', t)
                    r.fulfill(content_type='application/javascript', body=t if '"auge+css"' in t else t.replace('"refus+css",', '"refus+css", "auge+css",'))

                def route(s, r):
                    d = json.loads(r.request.post_data or '{}'); s.appels.append(d)
                    if s.avant and s.avant(d, r): return
                    if s.coupe: r.abort()
                    else: r.continue_()

                def ouvrir(s, vue='auge'):
                    s.p = s.c.new_page(); s.p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else err.append(str(e)))
                    s.p.goto(f'{base}index.html?cle={s.cle}#{vue}'); s.p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom")
                    if vue == 'auge': s.p.wait_for_selector('.ag-tete')
                    return s.p

                def toucher(s, sel): s.p.click(sel); s.touchers += 1

                def photo(s, n, fichier=None, galerie=False):
                    with s.p.expect_file_chooser() as f: s.toucher(f'[data-{"galerie" if galerie else "photo"}="{n}"]')
                    f.value.set_files(fichier or photos[n - 1]); s.p.wait_for_selector(f'.ag-prendre[data-photo="{n}"] img')

                def dire(s, reste, chauffe): s.toucher(f'[data-q=reste][data-v={reste}]'); s.toucher(f'[data-q=chauffe][data-v={chauffe}]')
                def texte(s): return lisse(s.p.inner_text('.mod-auge'))
                def capture(s, nom): s.p.wait_for_timeout(300); s.p.evaluate('scrollTo(0,0)'); s.p.screenshot(path=str(CAPT / nom))
                def parti(s, n): s.p.wait_for_function(f"document.querySelector('.ag-note[data-etat=parti]') && /Photos parties : {n} sur {n}/.test(document.querySelector('.mod-auge').innerText)", timeout=45000)

            def boutons(p, nom):
                petits = p.evaluate("[...document.querySelectorAll('.mod-auge button')].filter(b=>b.offsetParent).map(b=>{const r=b.getBoundingClientRect();return [b.innerText.slice(0,20),Math.round(r.width),Math.round(r.height)]}).filter(x=>x[1]<44||x[2]<44)")
                large = p.evaluate('document.documentElement.scrollWidth')
                note(not petits and large <= 390, f'{nom} : boutons de 44 px au moins, pas de défilement de côté {petits or ""}')

            # 1. parcours complet
            t = Tel(TOM); p = t.ouvrir(); boutons(p, 'saisie vide')
            note(p.locator('.ag-envoyer').is_disabled() and p.locator('.ag-opt[aria-pressed=true]').count() == 0, 'rien de coché d\'avance, « Envoyer » attend les réponses')
            for i in range(1, 5): t.photo(i)
            t.dire('beaucoup', 'non'); t.capture('1-saisie.png'); boutons(p, 'saisie remplie')
            note(p.evaluate("document.querySelector('.ag-envoyer').getBoundingClientRect().bottom <= innerHeight - 64"), '4 photos prises : « Envoyer » se voit sans faire défiler')
            t.toucher('[data-a=envoyer]'); t.parti(4)
            note(t.touchers == 7, f'{t.touchers} touchers : 4 photos + 2 + « Envoyer » (sans ceux de l\'appareil photo)')
            L = lignes(); envois = [d['action'] for d in t.appels if d['action'] in ('refus.auge6h', 'refus.auge_photo')]
            note(envois == ['refus.auge6h'] + ['refus.auge_photo'] * 4, f'la saisie part la première, puis les photos une par une : {envois}')
            note(not any('photo' in d for d in t.appels if d['action'] == 'refus.auge6h'), 'la saisie part sans aucune photo')
            note(len(L) == 1 and L[0]['reste_auge'] == 'beaucoup' and len({L[0][k] for k in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4')} - {''}) == 4, '1 ligne et 4 photos dans la base')
            im = [Image.open(io.BytesIO(__import__('base64').b64decode(d['photo']['base64']))).size for d in t.appels if d['action'] == 'refus.auge_photo']
            note(max(max(x) for x in im) <= 1200, f'photos réduites (3 000 px au départ) : {im[0]}')
            note('Tu peux repousser' in t.texte(), 'il en reste beaucoup, ça ne chauffe pas : « Tu peux repousser »')
            note(not any(d['action'].startswith('assistant.') for d in t.appels), 'aucun appel à Claude'); boutons(p, 'après l\'envoi')

            # « Refaire » touché par erreur
            c0 = lisse(p.inner_text('.ag-consigne')); p.click('[data-a=refaire]'); boutons(p, 'question « Refaire »')
            note("Refaire l'auge de ce matin ? Oui Non" in t.texte() and lisse(p.inner_text('.ag-consigne')) == c0, '« Refaire » pose la question, la consigne reste à l\'écran')
            p.click('[data-a=refaire-non]'); note(lisse(p.inner_text('.ag-consigne')) == c0 and p.locator('[data-a=refaire]').count() == 1 and len(lignes()) == 1, '« Non » : la consigne est toujours là, rien d\'effacé')

            # 2. à l'écran : toutes les combinaisons ; « repousser » jamais quand ça chauffe
            mauvais, vus = [], 0
            for reste in ('vide', 'peu', 'beaucoup', 'plus'):
                for ch in ('oui', 'non'):
                    p.click('[data-a=refaire]'); p.click('[data-a=refaire-oui]'); t.dire(reste, ch); p.click('[data-a=envoyer]'); p.wait_for_selector('.ag-consigne'); x = lisse(p.inner_text('.ag-consigne')); vus += 1
                    if ch == 'oui' and (re.search('repouss', x, re.I) or not re.search('Jette tout.*lame orange', x, re.I)): mauvais.append((reste, ch, x))
                    if ch == 'non' and ('Tu peux repousser' in x) != (reste in ('beaucoup', 'plus')): mauvais.append((reste, ch, x))
                    if (reste, ch) == ('peu', 'oui'): t.capture('2-ca-chauffe.png')
            note(vus == 8 and not mauvais, f'à l\'écran, 8 combinaisons : « ça chauffe » = tout jeter + lame orange, jamais « repousser » {mauvais or ""}')
            t.c.close()

            # 3. réseau coupé après la 2e photo, réponse de la 2e perdue ; page fermée ; rouverte
            t = Tel(LEA); p = t.ouvrir()
            for i in range(1, 5): t.photo(i)
            t.dire('peu', 'non'); recues = []

            def coupure(d, r):
                if d['action'] != 'refus.auge_photo' or t.coupe: return False
                recues.append(d['cote'])
                if len(recues) < 2: return False
                t.coupe = True; r.fetch(); r.abort(); return True          # la base l'a reçue, le téléphone ne le sait pas
            t.avant = coupure
            p.click('[data-a=envoyer]'); p.wait_for_function("/Photos parties : 1 sur 4/.test(document.querySelector('.mod-auge').innerText)")
            p.wait_for_timeout(500); p.close(); t.avant = None
            p = t.ouvrir(); p.wait_for_function("document.querySelectorAll('.ag-prendre img').length === 4")
            note('Photos parties : 1 sur 4' in t.texte(), 'rouverte sans réseau : les 4 photos sont là, l\'écran dit 1 partie sur 4')
            p.wait_for_timeout(800); t.coupe = False; p.evaluate("dispatchEvent(new Event('online'))"); t.parti(4)
            L = [x for x in lignes() if x['prenom'] == 'Léa']; cases = [L[0][k] for k in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4')]
            note(len(L) == 1 and all(cases) and len(set(cases)) == 4, 'réseau revenu : 1 ligne, 4 photos différentes')
            note(int(cases[-1][1:].split('a')[0]) - int(cases[0][1:].split('a')[0]) == 3, 'aucun fichier en double dans le Drive (4 fichiers à la suite)')
            p.wait_for_function('ARVORIK.socle.enAttente() === 0'); note(True, 'plus rien en attente sur le téléphone'); t.c.close()

            # 3b. page fermée sans réseau avant que quoi que ce soit parte ; reprise depuis l'accueil
            t = Tel(LEA); p = t.ouvrir(); t.coupe = True
            for i in range(1, 5): t.photo(i)
            t.dire('vide', 'non'); p.click('[data-a=envoyer]'); p.wait_for_selector('.ag-consigne')
            note('Gardé sur le téléphone, pas encore parti' in t.texte(), 'sans réseau : la consigne s\'affiche, « Gardé sur le téléphone, pas encore parti »')
            p.close(); t.coupe = False; p = t.ouvrir('accueil')
            for _ in range(60):
                L = [x for x in lignes() if x['prenom'] == 'Léa']
                if len(L) == 2 and all(L[1][k] for k in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4')): break
                p.wait_for_timeout(250)
            note(len(L) == 2 and L[1]['reste_auge'] == 'vide' and all(L[1][k] for k in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4')), 'page fermée tout de suite après « Envoyer » : tout repart depuis l\'accueil')
            p.wait_for_selector('#tuilesAccueil [data-aller=auge]'); note('Auge 6 h' in p.inner_text('#tuilesAccueil [data-aller=auge]'), 'la tuile « Auge 6 h » est sur l\'accueil'); t.c.close()

            # 3c. R3 : appli tuée à l'instant de « Envoyer », avant la mise en file ; rouverte le lendemain. Heures inventées, téléphone et serveur.
            pc, api3 = faux_api(); autres.append(pc); hs = lambda i: js(api3, f'__dec=new __RD("{i}").getTime()-__RD.now();1')
            js(api3, 'var __RD=Date,__dec=0;Date=class extends __RD{constructor(...a){if(a.length)super(...a);else super(__RD.now()+__dec)}static now(){return __RD.now()+__dec}};1')
            t = Tel(TOM, api3); t.c.clock.install(time=datetime.datetime.fromisoformat('2026-12-26T06:05:00+01:00')); hs('2026-12-26T06:05:00'); p = t.ouvrir()
            for i in range(1, 5): t.photo(i)
            t.dire('beaucoup', 'non'); t.coupe = True; p.evaluate("document.querySelector('[data-a=envoyer]').click(); location.href = 'about:blank'"); p.wait_for_timeout(400); p.close(); t.coupe = False
            note(js(api3, LIGNES) == '[]' and not any(d['action'].startswith('refus.auge') for d in t.appels), 'tuée à l\'instant de « Envoyer » : rien n\'est encore parti')
            t.c.clock.fast_forward('23:55:00'); hs('2026-12-27T06:00:00'); p = t.ouvrir()
            for _ in range(80):
                L = json.loads(js(api3, LIGNES))
                if L and all(L[0].get(k) for k in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4')): break
                p.wait_for_timeout(250)
            note(len(L) == 1 and '2026-12-26' in str(L[0]['date']) and '06:05' in str(L[0]['heure']) and bool(L[0]['photo_4']), f'rouverte le lendemain : 1 ligne, 4 photos, rangée à la veille {[(x["date"], x["heure"]) for x in L]}')
            note(js(api3, 'refus_augeObservation_("Europe/Paris").length') == 0 and p.locator('.ag-consigne').count() == 0, 'le planning du lendemain ne compte pas l\'auge de la veille, l\'écran est vierge'); t.c.close()

            # 4. brouillon, 5. galerie et photo ajoutée après
            t = Tel(TOM); p = t.ouvrir(); p.wait_for_timeout(300)
            t.photo(1); t.photo(2); p.click('[data-q=reste][data-v=peu]'); p.close(); p = t.ouvrir(); p.wait_for_function("document.querySelectorAll('.ag-prendre img').length === 2")
            note(p.get_attribute('[data-q=reste][data-v=peu]', 'aria-pressed') == 'true', 'page fermée avant « Envoyer » : 2 photos et la réponse sont encore là')
            hier = datetime.datetime.now() - datetime.timedelta(days=1); os.utime(photos[2], (hier.timestamp(), hier.timestamp())); t.photo(3, galerie=True)
            note(f'Photo du {hier:%d/%m}' in t.texte(), 'photo de la galerie prise hier : l\'écran le montre')
            p.click('[data-q=chauffe][data-v=oui]'); p.click('[data-a=envoyer]'); t.parti(3)
            note('Il manque 1 photo' in t.texte(), 'envoyé avec 3 photos : pas bloqué, l\'écran dit qu\'il en manque 1'); t.photo(4, galerie=True); t.parti(4)
            D = lignes()[-1]; N = json.loads(D['photos_notes'])
            note(D['photo_4'] and N['4']['galerie'] is True and N['3']['prise_a'].startswith(f'{hier:%Y-%m-%d}') and N['1']['galerie'] is False, 'photo ajoutée après : partie toute seule, marquée « galerie »')
            attendu = len(lignes())

            # 6. Kevin
            k = Tel(KEVIN); q = k.ouvrir(); q.wait_for_selector('[data-auge]')
            q.wait_for_function("document.querySelector('[data-auge]').querySelectorAll('.ag-img img').length === 4")
            x = lisse(q.inner_text('[data-auge]')); note('Tom' in x and 'Un peu' in x and 'Ça chauffe' in x and 'estimé' in x and re.search(r'à \d+ h \d\d', x) and 'Couloir nord, fond (ouest)' in x, 'Kevin voit : qui, l\'heure, le reste (estimé), « ça chauffe », les 4 photos et leurs noms')
            boutons(q, 'vue de Kevin'); k.capture('3-vue-kevin.png')
            q.click('[data-a=actualiser]'); q.wait_for_selector('[data-a=actualiser]:not([disabled])')
            q.click('[data-vu]'); q.wait_for_selector('[data-auge] .ag-note.vert'); note(bool(lignes()[-1]['vu_par_kevin']), 'Kevin touche « Vu » : noté dans la base')
            p.wait_for_timeout(21000)      # le socle ne redemande pas une lecture de moins de 20 s
            p.close(); p = t.ouvrir(); p.wait_for_function("/Vu par Kevin à/.test(document.querySelector('.mod-auge').innerText)"); note(True, 'le salarié voit « Vu par Kevin à … »')
            js(api, 'ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "refus.auge_reperes", "Nord ; Sud ; Est", "", "refus")')
            p.close(); p = t.ouvrir(); p.wait_for_function("ARVORIK.socle.reglage('refus.auge_reperes', []).includes('Nord')"); p.wait_for_function("/Nord/.test(document.querySelector('.mod-auge').innerText)")
            note(re.search('Nord.*Sud.*Est.*Couloir nord, fond \(ouest\)', t.texte()) is not None, 'noms des repères changés dans les réglages, sans toucher au code ; un nom manquant garde celui d\'origine')
            t.c.close()
            # Kevin fait l'auge lui-même : sa tuile est « Fait » dès l'envoi, sans « Vu »
            q.click('[data-o=saisie]'); q.click('[data-q=reste][data-v=vide]'); q.click('[data-q=chauffe][data-v=non]'); q.click('[data-a=envoyer]'); q.wait_for_selector('.ag-note[data-etat=parti]')
            tu = q.evaluate("(async()=>ARVORIK.modules.auge.tuile(ARVORIK.socle.ctx('auge')))()"); note(tu['etat'] == 'ok' and not lignes()[-1]['vu_par_kevin'], f'Kevin a fait l\'auge : tâche faite dès l\'envoi, sans « Vu » ({tu["sous"]})')
            attendu = len(lignes()); k.c.close()

            # 7. serveur vieux, puis mis à jour
            t = Tel(TOM, vieux); p = t.ouvrir()
            for i in range(1, 5): t.photo(i)
            t.dire('peu', 'oui'); p.click('[data-a=envoyer]'); p.wait_for_function("ARVORIK.socle.enAttente() === 5 && /serveur n.est pas à jour/.test(document.querySelector('.mod-auge').innerText)")
            note('Jette tout' in t.texte(), 'serveur vieux : 5 envois attendent, l\'écran le dit, la consigne est là')
            p.reload(); p.wait_for_selector('.ag-consigne'); p.wait_for_timeout(1500); note(p.evaluate('ARVORIK.socle.enAttente()') == 5, 'rouverte : toujours 5, aucun en double, rien de perdu')
            p.close(); t.api = api; p = t.ouvrir(); t.parti(4); L = lignes()
            note(len(L) == attendu + 1 and L[-1]['chauffe'] == 'oui' and all(L[-1][c] for c in ('photo_fond', 'photo_entree', 'photo_3', 'photo_4')), 'serveur mis à jour : 1 ligne et 4 photos arrivent toutes seules'); t.c.close()

            # 7b. R1, parcours court (réglage) : 4 photos + 1 case = 5 touchers, relecture, envoi seul
            js(api, 'ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "refus.auge_court", "oui", "", "refus")')
            def court():
                t = Tel(LEA); p = t.ouvrir(); p.wait_for_function("ARVORIK.socle.reglage('refus.auge_court', false) === true"); p.close(); return t, t.ouvrir()
            t, p = court(); p.wait_for_selector('.ag-ligne'); n0 = len(lignes()); boutons(p, 'parcours court')
            for i in range(1, 5): t.photo(i)
            t.capture('4-court.png'); note(p.locator('.ag-relire').count() == 0 and p.locator('.ag-opt[aria-pressed=true]').count() == 0, 'court : 4 photos sans réponse, rien ne part, rien n\'est coché')
            note(p.evaluate("[...document.querySelectorAll('.ag-ligne')].pop().getBoundingClientRect().bottom <= innerHeight - 64"), 'court : les 4 lignes se voient sans faire défiler')
            t.toucher('[data-r=beaucoup][data-c=non]'); p.wait_for_selector('.ag-relire'); x = t.texte(); boutons(p, 'relecture'); t.capture('5-court-relire.png')
            note('Beaucoup · ça ne chauffe pas · 4 photos' in x and 'Ça part tout seul' in x and len(lignes()) == n0, 'court : la réponse se relit avant de partir')
            t.parti(4); L = lignes(); note(t.touchers == 5 and len(L) == n0 + 1 and (L[-1]['reste_auge'], L[-1]['chauffe']) == ('beaucoup', 'non'), f'court : {t.touchers} touchers, parti tout seul, 1 ligne et 4 photos'); t.c.close()
            # « Corriger » arrête l'envoi, même longtemps après
            t, p = court()
            for i in range(1, 5): t.photo(i)
            p.click('[data-r=beaucoup][data-c=non]'); p.click('[data-a=corriger]'); n0 = len(lignes()); p.wait_for_timeout(9500)
            note(len(lignes()) == n0 and p.locator('.ag-relire').count() == 0, 'court, « Corriger » : plus rien ne part tout seul')
            p.click('[data-r=peu][data-c=oui]'); p.wait_for_timeout(500); note(len(lignes()) == n0, 'court, après « Corriger » : la nouvelle réponse attend « Envoyer »')
            p.click('[data-a=envoyer]'); t.parti(4); L = lignes(); note(len(L) == n0 + 1 and (L[-1]['reste_auge'], L[-1]['chauffe']) == ('peu', 'oui') and 'Jette tout' in t.texte(), 'court, corrigé puis envoyé : « ça chauffe » noté, 1 ligne'); t.c.close()
            # photo refaite pendant la relecture : l'envoi s'arrête aussi ; page fermée pendant la relecture : ça part
            t, p = court()
            for i in range(1, 5): t.photo(i)
            p.click('[data-r=vide][data-c=non]'); p.wait_for_selector('.ag-relire'); t.photo(2); p.wait_for_timeout(300); note(p.locator('.ag-relire').count() == 0 and p.locator('.ag-envoyer').is_enabled(), 'court, photo refaite pendant la relecture : il faut toucher « Envoyer »')
            p.click('[data-a=envoyer]'); t.parti(4); p.click('[data-a=refaire]'); p.click('[data-a=refaire-oui]'); n0 = len(lignes())
            for i in range(1, 5): t.photo(i)
            p.click('[data-r=plus][data-c=oui]'); p.wait_for_selector('.ag-relire'); p.goto('about:blank'); p.close(); p = t.ouvrir(); t.parti(4); L = lignes()
            note(len(L) == n0 + 1 and (L[-1]['reste_auge'], L[-1]['chauffe']) == ('plus', 'oui'), 'court, appli quittée pendant la relecture : rien de perdu, 1 ligne'); t.c.close()
            # moins de 4 photos : jamais d'envoi tout seul
            t, p = court(); t.photo(1); p.click('[data-r=vide][data-c=non]'); n0 = len(lignes()); p.wait_for_timeout(9500); note(len(lignes()) == n0 and '(1 photo sur 4)' in t.texte(), 'court, 1 photo sur 4 : rien ne part sans « Envoyer »'); t.c.close()
            js(api, 'ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "refus.auge_court", "non", "", "refus")')
            js(api, 'ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "refus.auge_plus", "non", "", "refus")')
            t = Tel(LEA); p = t.ouvrir(); p.wait_for_function("ARVORIK.socle.reglage('refus.auge_plus', true) === false"); p.close(); p = t.ouvrir(); p.wait_for_function("document.querySelectorAll('[data-q=reste]').length === 3"); note(True, 'réglage refus.auge_plus = non : 3 réponses, sans « Plus »'); t.c.close()

            # 8. démo, et écran fermé par le réglage
            c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); c.route('https://**', lambda r: r.abort()); p = c.new_page()
            p.goto(base + 'index.html?demo=Elise&modules=refus%2Bcss,auge%2Bcss#auge'); p.click('[data-q=reste][data-v=vide]'); p.click('[data-q=chauffe][data-v=non]'); p.click('[data-a=envoyer]')
            p.wait_for_selector('.ag-note[data-etat=parti]'); note(True, 'la démo marche'); c.close()
            js(api, 'ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "refus.auge6h", "non", "", "refus")')
            t = Tel(TOM); p = t.ouvrir('accueil'); p.wait_for_selector('#tuilesAccueil [data-aller=refus]'); note(p.locator('#tuilesAccueil [data-aller=auge]').count() == 0, 'réglage refus.auge6h = non : l\'écran disparaît'); t.c.close()
            note(not err, f'aucune erreur dans la page {err[:3] or ""}')
            nav.close()
    finally:
        for x in [pa, pb] + autres: x.kill()
    print(f'auge_playwright : {len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


main()
