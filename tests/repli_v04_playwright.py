"""v0.5 – REPLI quand l'appli v0.5 est en ligne AVANT que Kevin recopie les nouveaux fichiers .gs (API encore v0.4).
Faux serveur : node tests/faux_serveur_api.js v04 (Api.gs de la v0.4 : ni Journee.gs, ni Consignes.gs, ni Equipe.gs ;
planning imité : Kevin refus, Léa mélangeuse, Tom vaches ; Tom responsable). Téléphone 390 × 844.
Vérifie : Ma journée = carte « attend la mise à jour du serveur (v0.5) » + tâches du planning + alertes des modules du
téléphone ; la coche d'une tâche v0.2 part dans la base (action « tache ») ; Consignes : carte + envoi en message ;
Équipe : carte + qui fait quoi ; un module dont l'action manque : carte, JAMAIS « Cet écran a un problème » ;
aucune erreur console ; l'action manquante n'est demandée qu'une fois par ouverture.
Usage : python3 tests/repli_v04_playwright.py [dossier des captures]"""
import json, os, pathlib, re, subprocess, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path('/tmp/arvorik_captures_v04')
CAPT.mkdir(parents=True, exist_ok=True)
MODULE_TEST = """window.ARVORIK = window.ARVORIK || {modules: {}}; ARVORIK.modules = ARVORIK.modules || {};
ARVORIK.modules.attente_test = {titre: 'Écran v0.5 (test)', groupe: 'plus',
  async tuile(ctx) { const r = await ctx.api('lire', {}); return {titre: 'Écran v0.5 (test)', sous: String(r.n)}; },
  alertes: () => [{niveau: 'rouge', texte: 'Alerte du téléphone (test)', lien: 'attente_test'}],
  async rendre(el, ctx) { el.innerHTML = '<h2>Écran v0.5 (test)</h2>'; const r = await ctx.api('lire', {}); el.insertAdjacentHTML('beforeend', String(r.n)); }};"""


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    proc = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faux_serveur_api.js'), 'v04'], stdout=subprocess.PIPE, text=True)
    api = 'http://127.0.0.1:%d' % json.loads(proc.stdout.readline())['port']
    journal = lambda: json.loads(urllib.request.urlopen(api + '/journal').read().decode())['lignes']
    config = ('self.ARVORIK_CONFIG = {apiUrl: "%s/exec", version: "0.6.0", modules: ["journee+css", "consignes+css", "equipe+css", "attente_test"], tesseract: "", kevinApiUrl: ""};' % api)
    ok, ko, n = [], [], [0]

    def note(c, m):
        (ok if c else ko).append(m)
        print(('OK   ' if c else 'ECHEC ') + m)

    try:
        with sync_playwright() as p:
            try: nav = p.chromium.launch()
            except Exception: nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')

            def ouvrir(cle, h='accueil'):
                ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
                ctx.route('**/config.js', lambda r: r.fulfill(content_type='application/javascript', body=config))
                ctx.route('**/modules/attente_test.js', lambda r: r.fulfill(content_type='application/javascript', body=MODULE_TEST))
                page = ctx.new_page(); err = []
                page.on('console', lambda m: err.append(m.text) if m.type == 'error' else None)
                page.on('pageerror', lambda e: err.append(str(e)))
                page.goto(f'{base}index.html?cle={cle}#{h}')
                page.wait_for_selector('#v-accueil:not(.hide), #v-module:not(.hide)', timeout=15000)
                page.wait_for_timeout(1800)
                return ctx, page, err

            def capture(page, nom):
                n[0] += 1
                page.screenshot(path=str(CAPT / f'v04_{n[0]:02d}_{re.sub(r"[^a-z0-9]+", "_", nom.lower()).strip("_")}.png'))
                note('Cet écran a un problème' not in page.inner_text('body') and 'a un problème' not in page.inner_text('body'), f'{nom} : jamais « Cet écran a un problème »')

            # ---- Kevin ----
            ctx, page, err = ouvrir('KEVINTESTANCIENLIEN1')
            t = page.inner_text('#journeeAccueil')
            capture(page, 'Kevin ma journee')
            note('attend la mise à jour du serveur (v0.6.0)' in t and 'En attendant' in t, 'Ma journée : carte « Cette partie attend la mise à jour du serveur (v0.5). En attendant : … »')
            note('Refus de tous les lots' in t and 'Refus' in page.inner_text('.jr-postes'), 'Ma journée : tâches du planning (roles_planning.json lu par la base v0.4) : Kevin = Refus')
            note('Chargements de la mélangeuse' not in t and 'Bottes coupées' in t, 'Ma journée : pas la mélangeuse (Léa) ; tâches de l\'équipe')
            note('Alerte du téléphone (test)' in t, 'Ma journée : alertes des modules qui marchent')
            note('attend la mise à jour du serveur' in page.inner_text('#tuilesAccueil'), 'tuile d\'un module dont l\'action manque : « attend la mise à jour du serveur »')
            page.click('.jr-t[data-t="refus"] [data-fait]'); page.wait_for_timeout(1200)
            note(page.locator('.jr-t[data-t="refus"].li-vert').count() == 1, 'coche « Refus » : faite (vert)')
            J = journal()
            note(any(l[1] == 'Kevin' and l[2] == 'tache' for l in J), 'coche « Refus » envoyée dans la base par l\'action v0.2 « tache »')
            note(sum(1 for l in J if l[2] == 'journee.jour') == 1, 'action manquante (journee.jour) demandée une seule fois')
            page.evaluate("location.hash = 'm/attente_test'"); page.wait_for_timeout(900)
            note('Cette partie attend la mise à jour du serveur (v0.6.0)' in page.inner_text('#v-module'), 'module dont l\'action manque : carte d\'attente (socle)')
            capture(page, 'Kevin module sans action')
            page.evaluate("location.hash = 'm/consignes'"); page.wait_for_timeout(1200)
            tc = page.inner_text('#v-module')
            note('attend la mise à jour du serveur' in tc and page.is_visible('[data-envoyer]') and 'Envoyer en message' in page.inner_text('[data-envoyer]'), 'Consignes : carte d\'attente + « Envoyer en message »')
            page.select_option('#csPour', 'Léa'); page.fill('#csTexte', 'La barrière de la case 3 est cassée'); page.click('[data-envoyer]'); page.wait_for_timeout(900)
            note('envoyée en message à Léa' in page.inner_text('#v-module'), 'Consignes : envoyée en message à Léa')
            capture(page, 'Kevin consignes en attente')
            page.evaluate("location.hash = 'm/equipe'"); page.wait_for_timeout(1200)
            te = page.inner_text('#v-module')
            note('attend la mise à jour du serveur' in te and 'Qui fait quoi' in te and 'Léa' in te, 'Équipe : carte d\'attente + qui fait quoi (planning)')
            capture(page, 'Kevin equipe en attente')
            page.click('#bPlus'); page.wait_for_timeout(500)
            note('Consigne avec photo' in page.inner_text('#feuilleListe'), '« + » : saisies proposées')   # 0.7.4 : gros bouton, nouveau nom
            note(not err, 'Kevin : aucune erreur console' + ('' if not err else ' : ' + ' | '.join(err[:4])))
            ctx.close()
            # ---- Léa (chauffeur) : la consigne de Kevin arrive en message, sa journée = mélangeuse ----
            ctx, page, err = ouvrir('LEATESTANCIENLIEN01')
            t = page.inner_text('#journeeAccueil')
            note('Chargements de la mélangeuse' in t and 'Refus de tous les lots' not in t, 'Léa : Ma journée = Mélangeuse (planning)')
            # v0.6.1 : plus de bandeau bleu « Message de … » ; 0.7.4 : on entre par la ligne Messages du menu
            page.evaluate("location.hash = 'messages'"); page.wait_for_timeout(1500)
            note('Consigne : La barrière de la case 3' in page.inner_text('#msgListe'), 'Léa : la consigne de Kevin arrive en message')
            page.evaluate("location.hash = 'accueil'"); page.wait_for_timeout(800)
            note('Équipe' not in page.locator('#menuListe').inner_text() if page.locator('#menuListe').count() else True, 'Léa : pas d\'écran Équipe')
            capture(page, 'Lea ma journee')
            note(not err, 'Léa : aucune erreur console' + ('' if not err else ' : ' + ' | '.join(err[:4])))
            ctx.close()
            # ---- Tom (responsable par réglage) ----
            ctx, page, err = ouvrir('TOMTESTANCIENLIEN01')
            note('Vaches à revoir' in page.inner_text('#journeeAccueil'), 'Tom : Ma journée = Vaches')
            page.click('#bMenu'); page.wait_for_timeout(300)
            note(page.locator('#menuListe [data-mn="m/equipe"]').count() == 1, 'Tom (responsable, réglage equipe.responsables) : Équipe dans le menu')
            note(not err, 'Tom : aucune erreur console' + ('' if not err else ' : ' + ' | '.join(err[:4])))
            ctx.close()
            nav.close()
    finally:
        proc.terminate(); srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
