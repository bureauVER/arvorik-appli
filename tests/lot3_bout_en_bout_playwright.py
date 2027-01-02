"""v0.6.8 – LOT 3 DE BOUT EN BOUT : auge 6 h + prépa du box 3 + commande de Kevin, le même matin. Vrai téléphone (390 × 844), VRAI serveur sur faux Google
   (banc de lot2_bout_en_bout_playwright.py). Ration, personnes et photos INVENTÉES.
   CHROME=/opt/pw-browsers/chromium python3 tests/lot3_bout_en_bout_playwright.py [dossier des captures]     SEULEMENT=matin,touchers pour une partie
   matin    : « Ma journée » → « Auge 6 h », 4 photos ; Kevin commande ; box 3 recompté, commande refaite ; Léa charge, garde la part, ajoute paille et ZeoBooster ; lendemain, jour 2.
   touchers : un chargement normal sans prépa, puis un jour de prépa, téléphone 0.6.7 contre téléphone neuf : jamais un toucher de plus."""
import io, os, pathlib, re, subprocess, sys, tarfile, tempfile, threading, http.server, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lot2_bout_en_bout_playwright as B
from lot2_bout_en_bout_playwright import note, lisse, nb, mille, kilos, arrondi, commandee, rond, commencer, Monde, KEVIN, LEA, ICI
from test_socle import serveur, Calme
from playwright.sync_api import sync_playwright, expect

B.CAPT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/lot3_bout_en_bout'); B.CAPT.mkdir(parents=True, exist_ok=True)
AVANT = '34d3d70'   # 0.6.7
ENDROITS = ['Couloir sud, entrée (est)', 'Couloir sud, fond (ouest)', 'Couloir nord, entrée (est)', 'Couloir nord, fond (ouest)']


def box3(s):
    """box 3 en prépa, recette INVENTÉE 20 / 4 / 1,5 : dans la base, comme en ligne depuis la 0.6.6"""
    s.appel(KEVIN, 'prepa.recette', du='2026-12-01', ration_vl=20, paille=4, zeo=1.5); s.appel(KEVIN, 'prepa.mode', id='MODEBOX3TEST', box='box3', mode='vl', du='2026-12-01')


def matin(M):
    s = M.serveur(LOT2_DEBUT='2026-12-22T05:50:00', LOT2_JOURNEE='1'); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); box3(s); s.appel(KEVIN, 'prepa.box', box='3', vaches=14); P0 = s.plan(); du = P0['vl']['prepa']['kg']; l = M.tel(s, LEA); p = l.p
    part = lambda P: sum((t.get('autreLot') or {}).get('kg', 0) for t in P['tournees'])
    p.wait_for_selector('text=Auge 6 h'); l.image('1_accueil'); l.aller('m/journee'); p.wait_for_selector('.view:not(.hide) >> text=Auge 6 h'); T = lisse(p.inner_text('.view:not(.hide)')); l.image('2_ma_journee')
    note(T.index('Auge 6 h') < T.index('Chargements de la mélangeuse') if 'Chargements de la mélangeuse' in T else 'Auge 6 h' in T, '« Auge 6 h » est dans « Ma journée », devant la mélangeuse')
    l.aller('auge'); p.wait_for_selector('.ag-tete'); T = lisse(p.inner_text('.mod-auge')); note(all(x in T for x in ENDROITS) and [T.index(x) for x in ENDROITS] == sorted(T.index(x) for x in ENDROITS), f'les 4 endroits, dans l\'ordre : {ENDROITS}')
    for i in range(1, 5):
        b = l.image_de(i)
        with p.expect_file_chooser() as f: p.click(f'[data-photo="{i}"]')
        f.value.set_files(b); p.wait_for_selector(f'.ag-prendre[data-photo="{i}"] img')
    p.click('[data-q=reste][data-v=beaucoup]'); p.click('[data-q=chauffe][data-v=non]'); p.click('[data-a=envoyer]'); p.wait_for_selector('.ag-note[data-etat=parti]', timeout=45000); l.attendre(lambda: any(x.get('photo_4') for x in s.feuille('Refus'))); l.image('3_auge')
    P1 = s.plan(); st = P1['vl']['stock']; note(st['estime'] and 'estimé' in st['source'] and st['kg'] > 0 and P1['tournees'][0]['lignes'] != P0['tournees'][0]['lignes'], f"l'auge change la mélangeuse ({sum(kilos(P0['tournees'][0]).values())} → {sum(kilos(P1['tournees'][0]).values())} kg), marquée « estimé »")
    note(part(P1) == part(P0) == du > 0, f'la part du box 3 ne bouge pas : {part(P1)} kg')
    # Kevin
    k = M.tel(s, KEVIN); k.aller('m/melangeuse'); k.f('plein'); k.f('oui'); k.etat('parti'); k.f('kilos'); t = k.txt('.cmd-res'); note(k.p.get_attribute('.cmd-gros', 'data-total') == '10000' and f'Dont {mille(du)} kg pour la prépa' in t, f'écran de Kevin : 10 000 kg, dont {du} kg pour la prépa'); k.image('4_kevin'); vus = k.kilos_ecran()
    T = commandee(s.plan()); note(kilos(T) == arrondi(vus) and T['autreLot']['kg'] == du, 'le serveur a les mêmes kilos et la même part')
    # box 3 recompté après la commande : dit, puis « refaire » prend la bonne part
    s.appel(KEVIN, 'prepa.box', box='3', vaches=20); P = s.plan(); du2 = P['vl']['prepa']['kg']; note(part(P) == du and du2 > du and any('Kevin doit la refaire' in a for a in P['vl']['avertissements']), f'box 3 recompté (20) : la commande garde {du} kg, l\'appli dit de la refaire ({du2} kg)')
    k = M.tel(s, KEVIN); k.aller('m/melangeuse'); k.etat('parti'); note('Kevin doit la refaire' in k.txt('.cmd'), 'et Kevin le lit sur son écran'); k.f('partir'); k.f('de', 'total'); k.p.fill('#cmd-kg', '9000'); t = k.txt('.cmd-res'); note(f'Dont {mille(du2)} kg pour la prépa' in t, f'Kevin la refait : dont {du2} kg'); vus = k.kilos_ecran(); tot = float(k.p.get_attribute('.cmd-res .cmd-gros', 'data-total')); k.f('envoyer'); k.etat('parti')
    P = s.plan(); T = commandee(P); note(T['autreLot']['kg'] == du2 and kilos(T) == arrondi(vus) and not any('refaire' in a for a in P['vl']['avertissements']), f'au serveur : {round(sum(x["cible"] for x in T["lignes"]))} kg, dont {du2} pour le box 3, plus rien à dire')
    # Léa charge
    s.lire('/avance', min=100); p.evaluate('window.__plus = 100 * 60000'); l.aller('messages'); t = l.carte(); note(f'{mille(tot)} kg' in t and all(f'{n} {mille(v)} kg' in t for n, v in vus.items()), f'la carte de Léa : {tot} kg et les kilos de Kevin')
    commencer(l); note(kilos(l.ch()['t']) == arrondi(vus) and l.ch()['t']['autreLot']['kg'] == du2, 'Léa charge les mêmes kilos, avec la même part')
    b = [rond(x['cible']) for x in l.ch()['t']['lignes']]
    for i, x in enumerate(b): l.photo(x); l.pesees(i + 1)
    p.click('#mg-melok'); p.wait_for_selector('[data-auge=vide]'); t = lisse(p.inner_text('.mg-corps')); l.image('5_distribution'); note(f'Garder {du2} kg' in t and 'Ajouter 160 kg de paille et 60 kg de ZeoBooster' in t, 'avant de distribuer : garder, puis paille et ZeoBooster (20 vaches, 2 jours)')
    p.click('[data-auge=vide]'); p.wait_for_selector('#mg-fin'); t = lisse(p.inner_text('.mg-corps')); l.image('6_pendant'); note(f'{mille(du2)} kg gardés pour' in t and 'Après les vaches' in t, 'pendant la distribution : la part gardée et la suite restent à l\'écran'); l.forme('distribution'); p.click('#mg-fin'); p.wait_for_selector('#mg-suiv')
    note(l.attendre(lambda: any(x['type'] == 'fin' for x in s.feuille('Chargements'))), 'fin partie'); C = s.feuille('Consommations_jour'); g = lambda c: round(sum(float(x['kg_brut_charge'] or 0) for x in C if x['code_lot'] == c)); note(abs(g('PREPA') - du2) <= 1 and abs(g('VL_BREHAND') - (sum(b) - du2)) <= 1, f"compté : {g('PREPA')} kg au box 3, {g('VL_BREHAND')} kg aux vaches, {sum(b)} kg pesés")
    # lendemain
    s.lire('/avance', min=22 * 60 + 30); P = s.plan(); n = 'Box 3 : rien à garder, jour 2 sur 2 de la prépa du 22/12. Prochaine le 24/12.'; note(P['date'] == '2026-12-23' and part(P) == 0 and all(n in t['etapesFin'] for t in P['tournees'] if t['id'].startswith('VL')), f'le lendemain : « {n} »')
    e = [x for t in M.ts for x in t.err]; note(not e, f'aucune erreur de page {e[:2]}')


def touchers(M):
    for nom, vaches in (('sans prépa', 0), ('jour de prépa, 14 vaches', 14)):
        R, P = {}, {}
        for quoi, vieux in (('0.6.7', True), ('0.6.8', False)):
            s = M.serveur(); s.appel(KEVIN, 'melangeuse.chauffeur', prenom='Léa'); box3(s); s.appel(KEVIN, 'prepa.box', box='3', vaches=vaches); s.appel(LEA, 'refus.enregistrer', id='R1', lot='VL_BREHAND', kgRestant=100, resteMin=30, chauffe='non', cas=1, consigne='x')
            l = M.tel(s, LEA, vieux); l.carte(); l.touchers(); T = lambda: l.p.evaluate('window.__t'); commencer(l, vieux); d = T(); b = [rond(x['cible']) for x in l.ch()['t']['lignes']]; pr = (l.ch()['t'].get('autreLot') or {}).get('kg', 0)
            for i, x in enumerate(b): l.photo(x); l.pesees(i + 1)
            l.p.wait_for_selector('#mg-melok'); m = T(); plus = l.finir(); f = T() - plus; F = lambda: s.feuille('Chargements'); note(l.attendre(lambda: len(F()) == len(b) + 1) and F()[-1]['pese_net_kg'] == sum(b) and (pr > 0) == (vaches > 0), f'{nom}, {quoi} : chargement complet, {sum(b)} kg, {pr} kg gardés'); R[quoi] = (d, m - d, f - m, f); P[quoi] = plus
        a, n = R['0.6.7'], R['0.6.8']; note(n[0] == a[0] + 1 and all(y <= x for x, y in zip(a[1:3], n[1:3])) and n[3] == 12,   # + « Préparer » : écart E1 du train AB
             f"touchers {nom} (« Commencer », 7 aliments, fin, total) : {R['0.6.7']} en 0.6.7, {R['0.6.8']} en 0.6.8 ; en plus, demandés par le contrat § F : {P}")
        note(P['0.6.7'] == 0 and P['0.6.8'] == (3 if vaches else 0), f'{nom} : touchers de la prépa guidée = « Vaches servies », « C\'est ajouté », 1 box ({P})')
    e = [x for t in M.ts for x in t.err]; note(not e, f'aucune erreur de page {e[:2]}')


def main():
    srv = serveur(); d = tempfile.mkdtemp(); tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', AVANT], cwd=ICI.parent, capture_output=True, check=True).stdout)).extractall(d, filter='data')

    class Vieux(Calme):
        def translate_path(self, path): self.directory = d; return http.server.SimpleHTTPRequestHandler.translate_path(self, path)
    s2 = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Vieux); threading.Thread(target=s2.serve_forever, daemon=True).start(); choix = [x for x in os.environ.get('SEULEMENT', '').split(',') if x]
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (matin, touchers):
            if choix and f.__name__ not in choix: continue
            print('---', f.__name__, flush=True); M = Monde(nav, f'http://127.0.0.1:{srv.server_address[1]}/', f'http://127.0.0.1:{s2.server_address[1]}/', d)
            try: f(M)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})'); traceback.print_exc()
                for i, t in enumerate(M.ts): t.p.screenshot(path=str(B.CAPT / f'echec_{f.__name__}_{i}.png'), full_page=True); print('      ', i, t.p.url, t.err[:3])
            M.fermer()
        nav.close()
    srv.shutdown(); s2.shutdown(); print(f'lot3_bout_en_bout_playwright : {len(B.ok)} OK, {len(B.ko)} échec(s) · captures dans {B.CAPT}'); sys.exit(1 if B.ko else 0)


if __name__ == '__main__': main()
