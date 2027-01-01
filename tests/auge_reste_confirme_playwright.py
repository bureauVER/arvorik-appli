"""« Il reste à l'auge » (Refus jetés) : le poids total est affiché puis confirmé ou remplacé. VRAIS .gs (faux Google), téléphone
390 × 844, personnes et ration INVENTÉES (celles d'auge_saisies_playwright : 150 vaches, 50 kg bruts).
Usage : CHROME=/opt/pw-browsers/chromium python3 tests/auge_reste_confirme_playwright.py [dossier des captures]"""
import datetime, json, os, pathlib, re, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from auge_saisies_playwright import SERVEUR_JS, Base, serveur, lisse, nombre, ICI, CAPT, KEVIN, TOM
from playwright.sync_api import sync_playwright

ok, ko = [], []
def note(c, m): (ok if c else ko).append(m); print(('OK    ' if c else 'ECHEC ') + m, flush=True)


def main():
    srv = serveur(); base = f'http://127.0.0.1:{srv.server_address[1]}/'
    script = pathlib.Path(tempfile.mkdtemp()) / 'serveur_auge.js'; script.write_text(SERVEUR_JS, encoding='utf8')
    bases, err = [], []
    def neuve(iso): bases.append(Base(script, iso)); return bases[-1]
    try:
        with sync_playwright() as pw:
            nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)

            class Tel:
                def __init__(s, cle, b, sans_taux=False):
                    s.cle, s.b, s.coupe, s.sans_taux = cle, b, False, sans_taux
                    s.c = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
                    s.c.set_default_timeout(8000)
                    s.c.clock.install(time=datetime.datetime.fromisoformat(b.iso + '+01:00'))
                    s.c.route('https://**', lambda r: r.abort())
                    s.c.route('**/exec', s.route)
                    s.c.route('**/config.js', s.conf)
                def conf(s, r):
                    t = (ICI.parent / 'config.js').read_text(encoding='utf8').replace('"refus_page+css", ', '');   # lot 2 : l'ancien écran ; la page unique a son test
                    t = re.sub(r'apiUrl: "[^"]*"', f'apiUrl: "{s.b.url}/exec"', t)
                    t = re.sub(r'"auge_(jete|lundi)\+css",\s*', '', t)
                    r.fulfill(content_type='application/javascript', body=t.replace('"refus+css",', '"refus+css", "auge_jete+css", "auge_lundi+css",'))
                def route(s, r):
                    if s.coupe: return r.abort()
                    if not s.sans_taux: return r.continue_()
                    rep = r.fetch(); j = rep.json()
                    def vider(x):
                        if isinstance(x, dict):
                            if 'tauxHeure' in x: x['tauxHeure'] = {'kg': '', 'vaches': '', 'source': ''}
                            for v in x.values(): vider(v)
                    vider(j); r.fulfill(response=rep, body=json.dumps(j))
                def ouvrir(s, vue='auge_jete'):
                    s.p = s.c.new_page()
                    s.p.on('pageerror', lambda e: None if "(reading 'update')" in str(e) else err.append(str(e)))
                    s.p.goto(f'{base}index.html?cle={s.cle}#{vue}')
                    s.p.wait_for_function("window.ARVORIK && ARVORIK.socle && ARVORIK.socle.utilisateur().prenom")
                    if vue != 'accueil': s.p.wait_for_selector(f'.mod-{vue} button')
                    s.p.wait_for_timeout(700); return s.p
                def q(s, sel): return s.p.locator('.mod-auge_jete ' + sel)
                def texte(s): return lisse(s.q('.aj-saisie').inner_text())
                def panneau(s): s.q('[data-p="reste"]').click(); s.p.wait_for_timeout(150)
                def taper(s, champ, v): s.q(f'[data-champ="{champ}"]').fill(str(v)); s.p.wait_for_timeout(80)
                def hs(s, n, so): s.taper('reste-nord', n); s.taper('reste-sud', so)
                def noter(s): return s.q('[data-a="reste"]')
                def juste(s): s.q('[data-a="juste"]').click(); s.p.wait_for_timeout(80)
                def attendre(s, cond, ms=12000):
                    for _ in range(ms // 250):
                        if cond(): return True
                        s.p.wait_for_timeout(250)
                    return cond()

            def restes(b, n0=0):
                return [(x.get('couloir'), nombre(x.get('valeur')), x.get('unite'), None if str(x.get('kg_confirme')) == '' else nombre(x.get('kg_confirme')), x.get('motif'))
                        for x in b.ev()[n0:] if x.get('type') == 'reste']
            def envoyer(t, b):
                n0 = len(b.ev()); t.noter().click(); t.attendre(lambda: len(b.ev()) >= n0 + 2); t.p.wait_for_timeout(700); return restes(b, n0)
            def scenario(nom, f):
                try: f()
                except Exception as e: note(False, f'{nom} : arrêté ({type(e).__name__} : {str(e).splitlines()[0][:220]})')

            A = neuve('2027-03-10T06:00:00')

            def p1():
                t = Tel(TOM, A); t.ouvrir(); t.panneau()
                note(t.noter().is_disabled() and 'en tout' not in t.texte(), '1. rien de donné : « Noter le reste » grisé, aucun poids')
                t.taper('reste-nord', 3)
                note(t.noter().is_disabled() and 'en tout' not in t.texte(), '1. nord seul : toujours grisé')
                t.taper('reste-sud', 1)
                note('Il reste environ 625 kg en tout' in t.texte() and t.noter().is_disabled(), '1. 3 h + 1 h : « 625 kg en tout », grisé sans confirmation')
                t.juste(); note(t.noter().is_enabled() and 'Poids noté : 625 kg.' in t.texte(), '1. « C\'est juste » : prêt')
                petits = t.p.evaluate("""[...document.querySelectorAll('.mod-auge_jete .aj-carte button,.mod-auge_jete .aj-carte input')].map(e=>e.getBoundingClientRect()).filter(r=>r.width<44||r.height<44).length""")
                large = t.p.evaluate('document.documentElement.scrollWidth')
                note(petits == 0 and large <= 390, f'1. panneau : 44 px au moins ({petits} petits), largeur {large}')
                t.p.screenshot(path=str(CAPT / 'reste-625.png'), full_page=True)
                t.q('[data-pm="reste-nord"][data-s="1"]').click()
                note(t.noter().is_disabled() and t.q('[data-a="juste"]').get_attribute('aria-pressed') == 'false', '1. heures changées au « + » : à reconfirmer')
                t.juste(); t.hs(1, 3)
                note(t.noter().is_disabled(), '1. heures retapées (même total) : à reconfirmer')
                t.hs(3, 1); t.juste(); L = envoyer(t, A)
                note(L == [('nord', 3, 'heure', 468.75, 'autre'), ('sud', 1, 'heure', 156.25, 'autre')], f'1. « C\'est juste » dans la base {L}')
                t.panneau(); t.hs(3, 1); t.q('[data-champ="poids"]').press_sequentially('700'); t.p.wait_for_timeout(100)
                note(t.q('[data-champ="poids"]').input_value() == '700' and t.p.evaluate("document.activeElement.dataset.champ") == 'poids' and t.noter().is_enabled(),
                     '1. 700 tapé chiffre par chiffre : le clavier reste ouvert, prêt')
                L = envoyer(t, A)
                note([x[1:4] for x in L] == [(3, 'heure', 525), (1, 'heure', 175)], f'1. poids changé en 700 : 3 h + 525, 1 h + 175 {L}')
                note(t.attendre(lambda: '525 kg' in lisse(t.q('.aj-liste').inner_text())), '1. la liste montre le poids confirmé')
                t.panneau(); t.hs(0, 0)
                note('0 kg en tout' in t.texte() and t.noter().is_disabled(), '1. 0 h partout : permis, à confirmer')
                t.taper('poids', 101); L = envoyer(t, A)
                note([x[3] for x in L] == [50.5, 50.5], f'1. 0 h partout, 101 kg : moitié-moitié {L}')
                t.panneau(); t.hs(1, 2); t.taper('poids', '100'); L = envoyer(t, A)
                note([x[3] for x in L] == [33.33, 66.67], f'1. arrondi au centième, le sud = total − nord {L}')
                t.panneau(); t.hs(60, 1); note(t.noter().is_disabled() and "n'est pas bon" in t.texte(), '1. 60 h : refusé à l\'écran'); t.c.close()
            scenario('1', p1)

            def p2():
                B = neuve('2027-03-10T06:00:00'); t = Tel(TOM, B); t.ouvrir(); t.panneau(); t.hs(3, 1); t.juste()
                t.coupe = True; t.noter().click(); t.p.wait_for_timeout(1200)
                x = lisse(t.q('.aj-liste').inner_text())
                note(not B.ev() and 'pas encore parti' in x and '468,75 kg' in x, f'2. sans réseau : gardé, avec son poids : {x[-170:]}')
                t.p.close(); t.coupe = False; t.ouvrir('accueil'); t.p.evaluate("dispatchEvent(new Event('online'))")
                t.attendre(lambda: len(B.ev()) >= 2 and t.p.evaluate('ARVORIK.socle.enAttente()') == 0, 25000); t.p.wait_for_timeout(1200)
                L = restes(B)
                note(len(B.ev()) == 2 and [x[3] for x in L] == [468.75, 156.25], f'2. réseau revenu : parti une fois {L}'); t.c.close()
            scenario('2', p2)

            def p3():
                B = neuve('2027-03-10T06:00:00'); t = Tel(TOM, B, sans_taux=True); t.ouvrir(); t.panneau(); t.hs(3, 1)
                note('Kilos à préciser' in t.texte() and 'en tout' not in t.texte() and t.noter().is_enabled(), '3. taux inconnu : poids facultatif, « kilos à préciser »')
                L = envoyer(t, B); note([x[3] for x in L] == [None, None], f'3. sans poids : case vide, jamais 0 {L}')
                t.panneau(); t.hs(3, 1); t.taper('poids', 'abc'); note(t.noter().is_disabled(), '3. poids illisible : grisé')
                t.taper('poids', 400); L = envoyer(t, B); note([x[3] for x in L] == [300, 100], f'3. poids écrit : 300 et 100 {L}'); t.c.close()
            scenario('3', p3)

            def p4():
                B = neuve('2027-03-10T14:00:00'); k = Tel(KEVIN, B); k.ouvrir()
                k.q('[data-p="date"]').first.click(); k.taper('date', '2027-03-10'); k.taper('heure', '23:30'); k.q('[data-a="date-ok"]').click()
                k.q('[data-couloir="sud"]').click(); k.q('[data-pm="q"][data-s="1"]').click(); k.q('[data-motif="chauffe"]').click()
                note(k.q('[data-a="jeter"]').is_disabled() and 'Cette heure n\'est pas encore passée.' in k.texte(), '4. heure pas encore passée : « C\'est jeté » grisé, et dit')
                k.panneau(); k.hs(3, 1); k.juste(); note(k.noter().is_disabled(), '4. pareil pour « Noter le reste »')
                k.q('[data-p="date"]').first.click(); k.taper('heure', '13:00'); k.q('[data-a="date-ok"]').click()
                note(k.q('[data-a="jeter"]').is_enabled(), '4. heure passée : « C\'est jeté » possible')
                k.panneau(); note(k.noter().is_enabled(), '4. et le reste aussi (poids gardé)'); k.c.close()
            scenario('4', p4)
            note(not err, f'aucune erreur JavaScript {err[:3] if err else ""}')
    finally:
        for b in bases: b.p.kill()
        srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s)')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
