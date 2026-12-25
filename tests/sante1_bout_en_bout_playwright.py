"""Santé 1, bout en bout : pour un SALARIÉ, aucun chemin de l'appli ne montre une dose, un rythme, un délai ou un produit de l'ANCIENNE base.
   python3 tests/sante1_bout_en_bout_playwright.py [dossier_captures]
   Appli entière en démo, 390 × 844, base de démonstration PIÉGÉE : « 999 … » INVENTÉ dans chaque champ de l'ancienne base. Le texte
   replié et caché est lu aussi (textContent), à chaque écran.
   1. Santé v6 → « Contrôles à revoir » → « Signaler » → chaque problème → consigne → « À saisir dans Horizon »
   2. Santé v6 → « Photos » → « Signaler »          3. contrôle « Pire » → « Refaire un passage » = Diagnostic v6
   4. Veaux → « Veau malade » → « Fiche suivie »    5. santé v6 fermée : « Signaler », diagnostic guidé, veau
   6. phrase « Signe grave » : bovin signalé (réseau, sans réseau), remarque d'un contrôle.
   PREUVE=1 : interrupteurs remis à « false » dans la page ; le test DOIT alors échouer (le piège est bien vu)."""
import os, pathlib, re, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'sante1_bout_en_bout'
CAPT.mkdir(parents=True, exist_ok=True)
CONSIGNE = 'passe par Diagnostic (cartes validées) ou appelle Xavier'
GRAVE = 'Signe grave. Appelle Xavier ou Kevin maintenant.'
ANCIEN = re.compile(r'.{0,40}(?:999|dose de démonstration|rythme de démonstration|x jours|Proposition \d|celle de l.étiquette).{0,30}', re.I | re.S)
PREUVE = bool(os.environ.get('PREUVE'))
ok, ko, vus = [], [], []


def note(c, m):
    (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


# chaque champ de l'ancienne base qui peut porter un chiffre reçoit un piège ; les titres et les noms de problèmes ne changent pas
PIEGE = """() => {
  const d = ARVORIK.modules.sante.demo, avant = d['sante.base'];
  const L = ['Piège : 999 mL', 'Piège : 999 fois par jour', 'Piège : le lait part à part 999 jours', 'Piège : 999 mL en veine'];
  const f = (...a) => { const r = avant(...a), b = r.base;
    const qs = q => { q.aide = (q.aide || '') + ' Piège : dose 999 mL en veine'; };
    Object.values(b.questions_communes || {}).forEach(qs);
    b.signes.forEach(s => { s.a_savoir = (s.a_savoir || []).concat(L); (s.questions || []).forEach(q => { if (!q.commune) qs(q); });
      s.chemins.forEach(c => { c.consigne = (c.consigne || []).concat(L); c.appel = 'Piège : appeler et donner 999 mL'; c.recontrole = 'Piège : redonner 999 mL'; c.soins = Object.keys(b.soins_simples);
        (c.variantes || []).forEach(v => { v.active = true; v.titre = L[0]; v.consigne = L; }); if (c.traitement && c.traitement.texte) c.traitement.texte += '. Piège : 999 mL'; }); });
    Object.values(b.soins_simples).forEach(x => { x.dose = '999 mL'; x.texte = L.join(' '); if (x.produit) x.produit = 'Piège 999'; });
    Object.values(b.pharmacie).forEach((x, i) => { x.nom = 'Piège999 produit ' + i; x.delai_lait = '999 jours'; x.delai_viande = '999 jours'; });
    const fiche = p => { p.consignes = L; p.interdits = L; p.sections = [{titre: 'Piège', lignes: L}];
      (p.etapes || []).forEach(e => { e.quand = L[2]; e.consignes = L; e.avant = L; e.avant_sans_test = L; (e.options || []).forEach(o => { o.dose = '999 mL'; o.rythme = '999 fois par jour'; o.note = L[2]; o.alerte = L[3]; }); }); };
    const p0 = b.protocoles_valides[0]; b.protocoles_valides.push(Object.assign(JSON.parse(JSON.stringify(p0)), {id: 'TSV-TEST', titre: 'Veau : fiche de test', population: ['veau']}));
    b.protocoles_valides.concat(b.protocoles_pr || []).forEach(fiche); return r; };
  d['sante.base'] = f; if (d.base) d.base = f;
  localStorage.removeItem('arvorik_sante_base'); }"""


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        chrome = os.environ.get('CHROME')
        nav = pw.chromium.launch(**({'executable_path': chrome} if chrome else {}))

        def telephone(v6='tous', nom='Elise'):
            c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
            if PREUVE:
                def ancien(r):
                    f = pathlib.Path(__file__).resolve().parent.parent / 'modules' / r.request.url.split('/modules/')[1].split('?')[0]
                    r.fulfill(content_type='application/javascript; charset=utf-8', body=f.read_text(encoding='utf8').replace('MASQUER_ANCIENNES_DOSES = true', 'MASQUER_ANCIENNES_DOSES = false'))
                c.route('**/modules/sante.js*', ancien); c.route('**/modules/veaux.js*', ancien)
            p = c.new_page(); p.set_default_timeout(8000); p.erreurs = []
            p.on('pageerror', lambda e: p.erreurs.append(str(e)))
            p.goto(f'{base}index.html?demo={nom}&v6={v6}#accueil'); p.wait_for_selector('#v-accueil:not(.hide)')
            p.wait_for_function("window.ARVORIK && ARVORIK.modules && ARVORIK.modules.sante && ARVORIK.modules.sante.demo && ARVORIK.modules.veaux")
            p.evaluate(PIEGE); return c, p

        def lire(p, ou, z='main'):
            """tout le texte de l'écran, même replié ; un piège vu = échec"""
            t = p.evaluate("z => (document.querySelector(z) || document.body).textContent", z)
            m = ANCIEN.search(t); vus.append(ou)
            if m: note(False, f'{ou} : ancienne base visible « {" ".join(m.group(0).split())} »')
            return t

        def aller(p, h, attendre):
            p.evaluate("h => { location.hash = 'accueil'; setTimeout(() => { location.hash = h; }, 60); }", h); p.wait_for_timeout(150); p.wait_for_selector(attendre)

        def sante(p):
            """accueil de la Santé v6, comme la personne : « ‹ Diagnostic et soins » depuis un ancien écran, sinon le menu"""
            b = p.locator('[data-s6v05="retour"]:visible')
            if b.count(): b.click(); p.wait_for_selector('.s6-accueil')
            else: aller(p, 'm/sante', '.s6-accueil')

        def repondre(p, prem=None):
            """première réponse partout (ou celle de « prem »), chiffres de démo, « sans photo » avec une raison"""
            for _ in range(20):
                q = p.locator('.sante-q:not([hidden]):not(:has(.sante-opt[data-j][aria-pressed="true"])):has(.sante-opt[data-j])')
                if not q.count(): break
                k = q.first.get_attribute('data-q'); t = (prem or {}).get(k)
                (q.first.locator(f'.sante-opt:text-is("{t}")') if t else q.first.locator('.sante-opt[data-j]').first).click()
            for i in range(p.locator('.sante-q:not([hidden]) input[data-cle]').count()):
                x = p.locator('.sante-q:not([hidden]) input[data-cle]').nth(i); k = x.get_attribute('data-cle')
                if not x.input_value(): x.fill({'TEMP': '38,6', 'TEMPV': '38,6', 'BHB': '1,6'}.get(k, '5'))
            for i in range(p.locator('.sante-q:not([hidden])').count()):
                q = p.locator('.sante-q:not([hidden])').nth(i)
                if q.locator('.pe-passer:visible').count():
                    q.locator('.pe-passer').first.click(); p.wait_for_timeout(80)
                    if q.locator('.pe-sans [data-r]:visible').count(): q.locator('.pe-sans [data-r]:visible').first.click()

        def signaler(p, ou, pid, num, cat='vache', prem=None):
            """l'ancien passage d'un problème : vérifications, consigne, puis « À saisir dans Horizon » """
            p.click('.sante-onglet[data-o="signaler"]'); p.wait_for_selector('#sante-num')
            p.click(f'[data-act="cat"][data-v="{cat}"]'); p.fill('#sante-num', num); p.wait_for_timeout(700)
            p.click(f'.sante-pb[data-id="{pid}"]'); lire(p, f'{ou}, {pid} : choix')
            p.click('[data-act="continuer"]'); p.wait_for_selector('.sante-q'); lire(p, f'{ou}, {pid} : vérifications')
            for _ in range(4):
                repondre(p, prem); p.click('[data-act="voir"]'); p.wait_for_timeout(250)
                if p.locator('.sante-faire').count(): break
            p.wait_for_selector('.sante-faire'); t = lire(p, f'{ou}, {pid} : consigne')
            note(CONSIGNE in t, f'{ou}, {pid} : « …{CONSIGNE} »')
            p.click('[data-act="fait"]'); p.wait_for_selector('[data-act="donne"]'); t = lire(p, f'{ou}, {pid} : « Qu\'as-tu donné ? »')
            note(CONSIGNE in t and p.locator('[data-act="donne"]').count() == 2, f'{ou}, {pid} : aucun produit proposé')
            p.click('[data-act="donne"][data-i="autre"]'); p.fill('#sante-autre-prod', 'Essai écrit'); p.press('#sante-autre-prod', 'Tab'); p.wait_for_selector('.sante-hz')
            t = lire(p, f'{ou}, {pid} : « À saisir dans Horizon »'); h = p.inner_text('.sante-hz')
            note(num in h and 'Essai écrit' in h and not re.search(r'\bDose\b|Délai', h), f'{ou}, {pid} : « À saisir dans Horizon » : n°, maladie, produit écrit, ni dose ni délai')
            if pid == 'SG08': p.screenshot(path=str(CAPT / f'horizon_{num}.png'), full_page=True)
            p.click('[data-act="terminer"]'); p.wait_for_timeout(300)

        def veau_malade(p, ou):
            aller(p, 'm/veaux', '[data-veau="99143"]'); lire(p, f'{ou} : niches')
            p.click('[data-veau="99143"]'); p.wait_for_selector('.vx-fiche'); lire(p, f'{ou} : fiche du veau')
            p.click('[data-a="malade"]'); p.wait_for_selector('#vxMf option[value="TSV-TEST"]', state='attached')
            for v in p.eval_on_selector_all('#vxMf option', 'l => l.map(o => o.value).filter(Boolean)'):
                p.select_option('#vxMf', v); p.wait_for_selector('.vx-fiche-soin'); t = lire(p, f'{ou} : « Fiche suivie » {v}')
                note(CONSIGNE in p.inner_text('.vx-fiche-soin'), f'{ou} : « Fiche suivie » {v} : le nom et la consigne')
            p.screenshot(path=str(CAPT / f'veau_{ou.split()[-1]}.png'), full_page=True)

        # 1. Santé v6 → Contrôles à revoir → Signaler : les 3 problèmes de la base de démo
        c, p = telephone()
        sante(p); lire(p, 'accueil Santé v6')
        note(p.locator('[data-a="v05"]').count() == 2, 'salarié : seulement « Contrôles à revoir » et « Photos » vers les anciens écrans')
        p.click('[data-a="v05"][data-c="revoir"]'); p.wait_for_selector('.sante-carte'); lire(p, 'Contrôles à revoir')
        for pid, num, prem in (('SG08', '3550', {'SG08_GANGRENE': 'non', 'SG08_DEJA': 'non', 'SG08_PRUDENCE': 'non'}), ('SG04', '3096', {}), ('SG15', '3375', {'APPETIT': 'moins'})):
            signaler(p, 'Contrôles → Signaler', pid, num, prem=prem)
            sante(p); p.click('[data-a="v05"][data-c="revoir"]'); p.wait_for_selector('.sante-carte')
        # 2. Photos → Signaler
        sante(p); p.click('[data-a="v05"][data-c="photos"]'); p.wait_for_selector('#sante-phn'); p.fill('#sante-phn', '3375'); p.click('[data-act="voir_photos"]'); p.wait_for_timeout(500); lire(p, 'Photos')
        signaler(p, 'Photos → Signaler', 'SG08', '3987', prem={'SG08_GANGRENE': 'non'})
        # 3. contrôle « Pire », remarque avec un signe grave
        sante(p); p.click('[data-a="v05"][data-c="revoir"]'); p.wait_for_selector('.sante-carte')
        p.click('.sante-carte:has-text("3096") [data-act="controler"]'); p.wait_for_selector('.sante-etats'); lire(p, 'contrôle')
        p.click('[data-act="etat"][data-v="pire"]'); p.fill('#sante-rem', 'elle est couchée')
        z = p.locator('[data-ph="CONTROLE"]'); z.locator('.pe-passer').first.click(); p.wait_for_timeout(100)
        if z.locator('.pe-sans [data-r]:visible').count(): z.locator('.pe-sans [data-r]:visible').first.click()
        p.click('[data-act="enr_controle"]'); p.wait_for_selector('[data-act="repasser"]'); t = lire(p, 'contrôle « Pire »')
        note(GRAVE in t, 'contrôle, remarque « couchée » : la phrase « Signe grave… »')
        p.click('[data-act="repasser"]'); p.wait_for_selector('.s6:not(.s6-accueil)'); lire(p, 'après « Pire »')
        note(p.locator('.sante-grav').count() == 0, '« Refaire un passage » : Diagnostic v6, pas l\'ancien')
        # 4. veau malade
        veau_malade(p, 'Veaux, v6 ouverte')
        p.evaluate("location.hash = 'journee'"); p.wait_for_timeout(900); lire(p, 'Ma journée')
        note(not p.erreurs, f'v6 ouverte : aucune erreur de page {p.erreurs[:3]}'); c.close()

        # « Ouvrir Diagnostic » mène au Diagnostic v6
        c, p = telephone(); sante(p); p.click('[data-a="v05"][data-c="revoir"]'); p.wait_for_selector('.sante-carte')
        p.click('.sante-onglet[data-o="signaler"]'); p.fill('#sante-num', '3550'); p.wait_for_timeout(700); p.click('[data-act="cat"][data-v="vache"]'); p.click('.sante-pb[data-id="SG08"]')
        p.click('[data-act="continuer"]'); p.wait_for_selector('.sante-q')
        for _ in range(4):
            repondre(p); p.click('[data-act="voir"]'); p.wait_for_timeout(250)
            if p.locator('.sante-faire').count(): break
        p.screenshot(path=str(CAPT / 'consigne.png'), full_page=True)
        if not PREUVE:
            p.locator('[data-act="diag6"]').first.click(); p.wait_for_selector('.s6', timeout=8000)
            note(p.locator('.sante-faire').count() == 0 and '3550' in p.inner_text('.s6'), '« Ouvrir Diagnostic » : le Diagnostic v6 de la 3550')
        c.close()

        # 5. santé v6 fermée : l'ancien écran est le seul ; diagnostic guidé (arbres de l'historique) compris
        c, p = telephone('non')
        p.evaluate("location.hash = 'm/sante'"); p.wait_for_selector('.sante-grav')
        signaler(p, 'v6 fermée, Signaler', 'SG08', '3550', prem={'SG08_GANGRENE': 'non'})
        aller(p, 'm/vaches_voir', '.vache.bv'); lire(p, 'Bovins à consulter, v6 fermée')
        p.locator('.vache.bv', has_text='3602').locator('[data-act=diag]').click(); p.wait_for_selector('.sante-diag')
        p.fill('[data-dcle=T_RECT]', '37,4'); p.fill('[data-dcle=T_VAG]', '37,2')
        for k, v in (('APPETIT', 'plus du tout'), ('ECOUL', 'rien'), ('DELIV', 'oui'), ('DEBOUT', 'couchée'), ('OREILLES', 'oui'), ('CETOSE', 'pas fait')):
            p.locator(f'[data-dq={k}] .sante-opt', has_text=v).first.click(); p.wait_for_timeout(60)
        p.click('[data-act=dfin]'); p.wait_for_selector('.sante-trait, .sante-ferme'); t = lire(p, 'diagnostic guidé v0.5')
        note(CONSIGNE in t and p.locator('.sante-ferme').count() == 0 and 'Produits :' not in t, 'diagnostic guidé v0.5 : la consigne, aucun produit de l\'historique')
        veau_malade(p, 'Veaux, v6 fermée')
        note(not p.erreurs, f'v6 fermée : aucune erreur de page {p.erreurs[:3]}'); c.close()

        # 6. « + Signaler un bovin » : la phrase, sur le formulaire puis sur la carte
        c, p = telephone()
        def bovin(num, rq, motif=None):
            aller(p, 'm/vaches_voir', '.vache.bv'); p.click('[data-act=signaler]'); p.fill('#bv-num', num); p.fill('#bv-rq', rq)
            if motif: p.locator('.bv-choix[data-g=motifs] button', has_text=motif).click()
            p.click('[data-f=plus_tard]'); p.wait_for_timeout(350); return p.inner_text('#bv-msg') if p.locator('#bv-msg').count() else ''
        t = bovin('4441', 'ne mange plus du tout'); note(GRAVE in t, 'bovin signalé, remarque « ne mange plus » : la phrase tout de suite')
        p.wait_for_timeout(1500); note(GRAVE in p.locator('.vache.bv[data-n="4441"]').inner_text(), 'sa carte dans la liste le dit aussi')
        t = bovin('4442', '', 'Couchée'); note(GRAVE in t, 'bouton « Couchée, se lève mal » : la phrase aussi')
        p.wait_for_timeout(1200); t = bovin('4443', 'pas couchée, boite un peu', 'Boite'); p.wait_for_timeout(1500)
        note(GRAVE not in t and GRAVE not in p.locator('.vache.bv[data-n="4443"]').inner_text(), '« pas couchée, boite un peu » : pas de phrase')
        p.evaluate("ARVORIK.modules.sante.demo.signaler = () => ({enAttente: true})")      # comme la file du téléphone hors réseau
        t = bovin('4444', 'couchée'); p.wait_for_timeout(1500)
        note(GRAVE in t and GRAVE in p.inner_text('#bv-msg') and 'Pas de réseau' in p.inner_text('#bv-msg'), 'sans réseau : la phrase reste à l\'écran')
        lire(p, 'Bovins à consulter')
        note(not p.erreurs, f'signaler : aucune erreur de page {p.erreurs[:3]}'); c.close()
        nav.close()
    srv.shutdown()
    note(len(vus) >= 40, f'{len(vus)} écrans lus en entier')
    print(f'sante1_bout_en_bout : {len(ok)} OK, {len(ko)} ECHEC. Captures : {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
