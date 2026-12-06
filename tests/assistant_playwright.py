"""Test de l'assistant (bouton micro) dans l'appli de démo, comme sur un téléphone (390 × 844) :
vrai socle + vrais modules Refus, Mélangeuse, Santé, Stocks, GNR + Assistant. La reconnaissance vocale est IMITÉE
(window.webkitSpeechRecognition renvoie des phrases écrites d'avance, avec plusieurs « alternatives ») ; la voix aussi.
Le bouton micro du socle v0.5 n'existant pas encore dans cette branche, le test appelle ARVORIK.assistant.ouvrir(ctx)
comme le fera ce bouton. Vérifie : saisies AVEC confirmation (rien d'enregistré avant), compléments à la voix,
consigne, réponses (stocks, planning, protocole, à revoir), refus des prix, droits (chauffeur sans santé, nutritionniste),
page « Assistant » sur l'ordinateur, aucune erreur console, aucun « € ».
Usage : python3 tests/assistant_playwright.py [dossier des captures]"""
import os, pathlib, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path('/tmp/arvorik_assistant')
CAPT.mkdir(parents=True, exist_ok=True)
MODS = 'refus,melangeuse,sante,stocks,gnr,assistant'
FAUX_MICRO = """
window.__phrases = []; window.__dit = [];
class FauxReco {
  start() { const p = window.__phrases.shift(); setTimeout(() => {
    if (!p) { this.onerror && this.onerror({error: 'no-speech'}); this.onend && this.onend(); return; }
    const res = [].concat(p).map(t => ({transcript: t, confidence: 0.9})); res.isFinal = true;
    this.onresult && this.onresult({results: [res]}); this.onend && this.onend(); }, 60); }
  stop() { this.onend && this.onend(); } abort() { this.onend && this.onend(); }
}
window.webkitSpeechRecognition = window.SpeechRecognition = FauxReco;
if (window.speechSynthesis) window.speechSynthesis.speak = u => window.__dit.push(u.text);
"""
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK   ' if c else 'ECHEC ') + m)


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/index.html'
    with sync_playwright() as p:
        try: nav = p.chromium.launch()
        except Exception: nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')

        def ouvrir_page(qui):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
            ctx.add_init_script(FAUX_MICRO)
            pg = ctx.new_page()
            erreurs = []
            pg.on('console', lambda m: erreurs.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e: erreurs.append('PAGEERROR ' + str(e)))
            pg.goto(f'{base}?demo={qui}&modules={MODS}#accueil')
            pg.wait_for_function('window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom && ARVORIK.assistant')
            return ctx, pg, erreurs

        def micro(pg, *alternatives):
            """le salarié touche le micro et parle (une ou plusieurs phrases possibles entendues)"""
            n = pg.locator('.as-bulle').count()
            pg.evaluate('a => window.__phrases.push(a)', list(alternatives))
            pg.click('.as-micro')
            pg.wait_for_function(f'document.querySelectorAll(".as-bulle").length >= {n + 2}')
            pg.wait_for_timeout(150)

        def ecrire(pg, phrase):
            n = pg.locator('.as-bulle').count()
            pg.fill('.as-texte', phrase); pg.press('.as-texte', 'Enter')
            pg.wait_for_function(f'document.querySelectorAll(".as-bulle").length >= {n + 2}')
            pg.wait_for_timeout(150)

        def derniere(pg):
            return pg.locator('.as-rep').last.inner_text()

        def ouvrir_assistant(pg):
            pg.evaluate("window.__phrases.push(['bonjour'])")
            pg.evaluate("ARVORIK.assistant.ouvrir(ARVORIK.socle.ctx('assistant'))")   # = le bouton micro du socle
            pg.wait_for_selector('.as-voile .as-panneau')
            pg.wait_for_timeout(300)

        # ---------- Matteo (chauffeur) : plein GNR à la voix ----------
        ctx, pg, err = ouvrir_page('Matteo')
        avant = pg.evaluate("ARVORIK.modules.gnr.demo.donnees().pleins.length")
        ouvrir_assistant(pg)
        note('Bonjour' in pg.inner_text('.as-fil'), 'assistant ouvert, micro lancé tout seul')
        pg.screenshot(path=str(CAPT / 'as_01_ouvert.png'))
        micro(pg, 'plein de sang quatre-vingt-six litres sur le si air un', 'plein de cent quatre-vingt-six litres sur le six R un')
        carte = pg.inner_text('.as-carte')
        note('Plein GNR' in carte and pg.input_value('[data-champ=litres_gnr]') == '186' and pg.input_value('select[data-champ=machine]') == '6R1',
             'GNR : la 2e phrase entendue est la bonne (186 L, 6R1)')
        note('heures au compteur' in derniere(pg) and pg.locator('.as-carte .as-manque').count() == 2, 'GNR : il manque les heures et l\'index (demandés)')
        note(pg.locator('[data-faire=enregistrer]').is_disabled(), 'GNR : bouton Enregistrer bloqué tant que tout n\'y est pas')
        micro(pg, 'mille huit cent quinze heures')
        micro(pg, 'index cent six mille cinq cent trente-huit')
        note(pg.input_value('[data-champ=heures]') == '1815' and pg.input_value('[data-champ=index_cuve_apres]') == '106538', 'GNR : heures et index complétés à la voix')
        note(pg.evaluate("ARVORIK.modules.gnr.demo.donnees().pleins.length") == avant, 'GNR : RIEN d\'enregistré avant la confirmation')
        pg.screenshot(path=str(CAPT / 'as_02_gnr_a_confirmer.png'))
        conf = pg.locator('.as-carte input[data-confirme]')
        for i in range(conf.count()): conf.nth(i).check()
        micro(pg, 'oui')
        pg.wait_for_timeout(300)
        note('Plein noté : 6R1, 186 L' in pg.inner_text('.as-fil') and pg.evaluate("ARVORIK.modules.gnr.demo.donnees().pleins.length") == avant + 1,
             'GNR : « oui » enregistre le plein (gnr.plein)')
        dernier = pg.evaluate("(() => { const l = ARVORIK.modules.gnr.demo.donnees().pleins; return l[l.length - 1]; })()")
        note(dernier['machine'] == '6R1' and dernier['litres_gnr'] == 186 and dernier['heures'] == 1815 and dernier['index_cuve_apres'] == 106538,
             'GNR : ligne du carnet juste : ' + str({k: dernier.get(k) for k in ('machine', 'litres_gnr', 'heures', 'index_cuve_apres', 'remarque')}))
        note(len(pg.evaluate('window.__dit')) > 0, 'réponses lues à voix haute quand on parle')

        # refus à la voix : lot demandé
        micro(pg, "refus moins d'une heure")
        note('Il me manque le lot' in derniere(pg) and pg.locator('[data-lot]').count() >= 5, 'refus : le lot est demandé')
        micro(pg, 'les VL')
        micro(pg, 'non')
        carte = pg.inner_text('.as-carte')
        note("Nettoie toute l'auge" in carte and 'Estimation : il reste 0 h 30' in carte, 'refus : consigne R1 « Nettoie toute l\'auge », 30 min estimées')
        note(pg.evaluate("(ARVORIK.demoAlim.refus.lots.VL_BREHAND.dernier || null)") is None, 'refus : rien d\'enregistré avant la confirmation')
        pg.screenshot(path=str(CAPT / 'as_03_refus_a_confirmer.png'))
        pg.click('[data-faire=enregistrer]')
        pg.wait_for_timeout(400)
        der = pg.evaluate("ARVORIK.demoAlim.refus.lots.VL_BREHAND.dernier")
        note(der and der['cas'] == 1 and 'Refus noté' in pg.inner_text('.as-fil'), 'refus : enregistré (refus.enregistrer, cas 1)')

        # questions
        ecrire(pg, 'Combien de jours de stock ?')
        note('Stocks' in derniere(pg) and pg.locator('.as-rep').last.locator('li').count() >= 3, 'stocks : jours restants')
        ecrire(pg, "qui fait la mélangeuse aujourd'hui ?")
        note("Mélangeuse aujourd'hui : Matteo." in derniere(pg), 'planning : qui fait la mélangeuse')
        ecrire(pg, 'je fais quoi demain ?')
        note('Tu' in derniere(pg), 'planning : moi demain → ' + derniere(pg))
        ecrire(pg, 'quel protocole pour une mammite ?')
        note("n'est pas ouvert pour toi" in derniere(pg), 'santé : fermée pour un chauffeur (mêmes droits que l\'écran)')
        ecrire(pg, 'quel est le prix du soja ?')
        note('réservés à Kevin' in derniere(pg) and 'Partie Kevin' not in pg.locator('.as-rep').last.inner_html(), 'prix refusé, pas de lien vers la Partie Kevin')
        ecrire(pg, 'trucmuche bidule')
        note("Je n'ai pas compris" in derniere(pg), 'phrase pas comprise')
        pg.screenshot(path=str(CAPT / 'as_04_questions.png'))
        note('€' not in pg.inner_text('.as-panneau'), 'aucun € pour un chauffeur')
        pg.click('.as-fermer')
        note(pg.locator('.as-voile').count() == 0, 'fermer')
        note(not err, 'Matteo : 0 erreur console ' + ' | '.join(err[:3]))
        ctx.close()

        # ---------- Kevin : consigne, santé, page Assistant ----------
        ctx, pg, err = ouvrir_page('Kevin')
        ouvrir_assistant(pg)
        micro(pg, 'dis à Mathéo que la barrière case 3 est cassée')
        note(pg.input_value('select[data-champ=a]') == 'Matteo' and 'La barrière case 3 est cassée.' in pg.input_value('textarea[data-champ=texte]'), 'consigne : Mathéo = Matteo, texte repris')
        nmsg = pg.evaluate("ARVORIK.socle.demoEtat.messages.length")
        pg.screenshot(path=str(CAPT / 'as_05_consigne.png'))
        micro(pg, "c'est bon")
        pg.wait_for_timeout(300)
        msgs = pg.evaluate("ARVORIK.socle.demoEtat.messages")
        note(len(msgs) == nmsg + 1 and 'barrière case 3' in str(msgs[-1]), 'consigne : envoyée (module Consignes absent → message à Matteo)')
        ecrire(pg, 'quel protocole pour une mammite ?')
        note('TS01' in derniere(pg) and pg.locator('.as-rep').last.locator('[data-aller=sante]').count() == 1, 'protocole : fiche TS01 + bouton Santé')
        ecrire(pg, 'quelles vaches à revoir ?')
        note('à revoir' in derniere(pg) and 'Vache 9017' in derniere(pg), 'vaches à revoir (rouge en premier)')
        ecrire(pg, 'Combien de jours de soja ?')
        note('Dual Soy' in derniere(pg) or 'soja' in derniere(pg).lower(), 'stocks : soja → ' + derniere(pg)[:80])
        ecrire(pg, 'quelle est la MCA ?')
        note('Partie Kevin' in derniere(pg), 'Kevin : renvoyé vers la Partie Kevin, aucun chiffre')
        ecrire(pg, "plein de 900 litres sur le 155")
        note('ne peut pas dépasser le réservoir' in pg.inner_text('.as-carte') or 'réservoir' in derniere(pg), 'GNR : plein plus gros que le réservoir bloqué')
        ecrire(pg, 'annule')
        note(pg.locator('.as-carte').count() == 0, 'annuler : la carte disparaît')
        pg.click('.as-fermer')
        pg.goto(f'{base}?demo=Kevin&modules={MODS}#assistant')
        pg.wait_for_selector('.as-panneau.as-page')
        ecrire(pg, 'qui fait quoi aujourd\'hui ?')
        note('Planning' in derniere(pg) and pg.locator('.as-rep').last.locator('li').count() >= 3, 'page Assistant (ordinateur) : qui fait quoi')
        pg.screenshot(path=str(CAPT / 'as_06_page.png'), full_page=True)
        note(not err, 'Kevin : 0 erreur console ' + ' | '.join(err[:3]))
        ctx.close()

        # ---------- Vitalac (nutritionniste) ----------
        ctx, pg, err = ouvrir_page('Vitalac')
        pg.evaluate("ARVORIK.assistant.ouvrir(ARVORIK.socle.ctx('assistant'))")
        pg.wait_for_selector('.as-panneau')
        note('pas ouvert pour les nutritionnistes' in pg.inner_text('.as-fil'), 'nutritionniste : assistant fermé')
        note(not err, 'Vitalac : 0 erreur console ' + ' | '.join(err[:3]))
        ctx.close()
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
