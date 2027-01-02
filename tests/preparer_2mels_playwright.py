"""« Préparer » 2 mélangeuses d'un coup (version 0.7.3, contrat § G). 390 px, vrais .gs sur les faux services Google, chiffres INVENTÉS.
   CHROME=/opt/pw-browsers/chromium python3 tests/preparer_2mels_playwright.py [dossier des captures]
   SERVEUR_NEUF=<racine d'un dépôt dont apps-script connaît commander_jour> : sinon le serveur d'ici est essayé tel quel."""
import os, sys, pathlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preparer_playwright import *   # même petit serveur, même téléphone
from preparer_playwright import ok, ko

NEUF = os.environ.get('SERVEUR_NEUF') or str(RACINE)
CONNAIT = 'commander_jour' in (pathlib.Path(NEUF) / 'apps-script/Commande.gs').read_text(encoding='utf8')


def mels(t): return t.p.evaluate("[...document.querySelectorAll('.pp-mel')].map(c => ({total: +c.querySelector('[data-total]').dataset.total, kg: [...c.querySelectorAll('tbody tr')].map(r => +r.cells[1].dataset.kg)}))")
def deux(t, total='9000'):
    t.direct(); t.toucher('nb', 2); t.mettre('total', total); t.p.wait_for_timeout(200)
def posees(t): return [lisse(x) for x in t.p.locator('.pp-posee p b').all_inner_texts()]
def lignes_cmd(s, type_='commande'): return [r for r in s.feuille('Commandes_melangeuse') if r['type'] == type_]


def serveur_neuf(M):
    import preparer_playwright as H
    ici, H.RACINE = H.RACINE, pathlib.Path(NEUF)
    try: return M.serveur()
    finally: H.RACINE = ici


def partage_(M):
    s = M.serveur(PREPA='1'); t = M.tel(s); deux(t)
    m = mels(t); note(len(m) == 2 and [x['total'] for x in m] == [4500, 4500] and sum(m[0]['kg']) == 4500, f'9 000 kg : deux parts égales {[x["total"] for x in m]}')
    note(t.val('part1') == '4500' and t.val('part2') == '4500' and t.val('prepa1') == '300', f"champs : {t.val('part1')} / {t.val('part2')}, prépa sur VL 1 {t.val('prepa1')}")
    note('Envoyer les 2 mélangeuses' in t.texte('#pp-envoi'), 'un seul bouton « Envoyer les 2 mélangeuses »')
    t.forme('2 mélangeuses'); t.photo('S6_1_deux_melangeuses.png')
    t.mettre('part1', '5000'); m = mels(t); note([x['total'] for x in m] == [5000, 4000] and t.val('part2') == '4000', f'VL 1 = 5 000 : la 2e suit {[x["total"] for x in m]}')
    t.mettre('part2', '3000'); m = mels(t); note([x['total'] for x in m] == [6000, 3000] and t.val('part1') == '6000', f'VL 2 = 3 000 : la 1re suit {[x["total"] for x in m]}')
    t.mettre('prepa1', '100'); x = t.texte('.pp-mel[data-mel="1"]') + ' | ' + t.texte('.pp-mel[data-mel="2"]'); note('Dont 100 kg pour les box 2 et 3' in x and 'Dont 200 kg' in x, 'prépa partagée à la main : 100 / 200')
    t.mettre('n1', '1000'); note(float(t.val('s1')) == 6000 - 100 - 1000, f"nord VL 1 = 1 000 : le sud suit ({t.val('s1')})")
    for total in ('9003', '9500', '7 777'):
        t.mettre('total', total); m = mels(t); un = t.p.evaluate(f"ARV_MOTEUR.arrondi({total.replace(' ', '')})")
        note(abs(m[0]['total'] + m[1]['total'] - un) < 0.01 and sum(m[0]['kg']) + sum(m[1]['kg']) == un, f'{total} kg : {m[0]["total"]} + {m[1]["total"]} = {un}')
    t.mettre('total', '20500'); note(t.p.locator('[data-f="envoyer"]:not([disabled])').count() == 0 and 'plus que' in t.texte('#pp-envoi'), 'au-dessus de ce que prend la mélangeuse : pas d\'envoi')
    t.mettre('total', '9000'); t.toucher('nb', 1); t.mettre('total', '9000'); note(t.total() == 9000 and not mels(t), 'retour à 1 mélangeuse')
    M.erreurs()


def serveur_davant(M):
    if 'commander_jour' in (RACINE / 'apps-script/Commande.gs').read_text(encoding='utf8'): return print('(le serveur d\'ici connaît commander_jour : partie « serveur d\'avant » sautée)')
    s = M.serveur(); t = M.tel(s); deux(t); t.envoyer(); t.p.wait_for_timeout(800)
    c = lignes_cmd(s); x = t.texte('#pp-envoi')
    note(len(c) == 1 and float(c[0]['total_kg']) == 4500, f'serveur d\'avant : seule la 1re est écrite ({len(c)} ligne)')
    note('PAS partie' in x and 'Envoyer les 2 mélangeuses' in x, f'et c\'est dit ({x[:160]!r})'); t.photo('S6_5_serveur_davant.png', '#pp-envoi')


def neuf(M):
    if not CONNAIT: return print('(pas de serveur avec commander_jour : partie sautée)')
    s = serveur_neuf(M); t = M.tel(s); deux(t); t.envoyer(); t.p.wait_for_timeout(1500)
    c = lignes_cmd(s); note([str(r['numero']) for r in c] == ['1', '2'] and [float(r['total_kg']) for r in c] == [4500, 4500], f'2 commandes écrites, numéros {[r.get("numero") for r in c]}')
    note(len(posees(t)) == 2 and posees(t)[0].startswith('VL 1') and posees(t)[1].startswith('VL 2'), f'posées : {posees(t)}')
    note('2 mélangeuses' in t.texte('#pp-envoi') and t.p.locator('#pp-partage button').count() >= 2, 'état « 2 mélangeuses » et un « Partager » par mélangeuse')
    t.forme('après envoi'); t.photo('S6_2_posees.png')
    t.p.click('.pp-posee[data-numero="2"] [data-f="refaire"]'); t.p.wait_for_timeout(300)
    note(t.val('total') == '4500' and 'Tu refais la VL 2' in t.texte('.pp-refaire') and not mels(t), 'Refaire la VL 2 : ses kilos à l\'écran')
    t.mettre('total', '4000'); note('Envoyer la nouvelle VL 2' in t.texte('#pp-envoi'), 'bouton « Envoyer la nouvelle VL 2 »'); t.photo('S6_3_refaire.png')
    t.envoyer(); t.p.wait_for_timeout(1500)
    note([x for x in posees(t)][0].startswith('VL 1 : 4 500') and posees(t)[1].startswith('VL 2 : 4 000') and len(posees(t)) == 2, f'VL 2 refaite seule : {posees(t)}')
    note(str(lignes_cmd(s)[-1]['numero']) == '2' and t.p.locator('[data-f="envoyer"]').count() == 0, 'écrite au rang 2, plus de bouton tant que rien ne change')
    t.p.click('.pp-posee[data-numero="1"] [data-f="annuler"]'); note('Annuler la VL 1 ?' in t.texte('.pp-posees') and not lignes_cmd(s, 'annulée'), 'Annuler demande confirmation')
    t.toucher('annuleroui', lignes_cmd(s)[0]['id']); t.p.wait_for_timeout(1500)
    note(len(posees(t)) == 1 and posees(t)[0].startswith('VL 2'), f'VL 1 annulée seule : {posees(t)}')
    # 2 → 1 : la 2e est annulée, et c'est dit avant
    s3 = serveur_neuf(M); v = M.tel(s3); deux(v); v.envoyer(); v.p.wait_for_timeout(1500)
    v.toucher('nb', 1); v.mettre('total', '6000'); x = v.texte('#pp-envoi'); note('la VL 2' in x and 'sera annulée' in x, '2 → 1 : « la VL 2 sera annulée » dit avant d\'envoyer'); v.photo('S6_7_deux_vers_une.png', '#pp-envoi')
    v.envoyer(); v.p.wait_for_timeout(2000)
    note(len(posees(v)) == 1 and posees(v)[0].startswith('VL 1 : 6 000') and len(lignes_cmd(s3, 'annulée')) == 1, f'une seule reste : {posees(v)}')
    # sans réseau : gardé, puis parti une seule fois
    s2 = serveur_neuf(M); u = M.tel(s2); deux(u); u.coupe = True; u.p.click('.pp [data-f="envoyer"]'); u.p.wait_for_selector('.pp [data-etat]'); u.p.wait_for_timeout(1200)
    note(u.etat() == 'garde' and 'pas encore' in u.texte('#pp-envoi') and not lignes_cmd(s2), f'sans réseau : gardées ({u.etat()})'); u.photo('S6_4_sans_reseau.png', '#pp-envoi')
    u.coupe = False; u.viderFile(); u.viderFile(); u.p.wait_for_timeout(800)
    note(len(lignes_cmd(s2)) == 2 and u.etat() == 'parti', f'réseau revenu : 2 lignes, une seule fois ({len(lignes_cmd(s2))}, {u.etat()})')
    # onglet « Mélangeuse » de Kevin : la 1re, et la 2e est dite
    u.p.evaluate("localStorage.removeItem('arvorik_c1_melangeuse.plan|[]')")   # horloge figée du test : le plan gardé d'avant l'envoi passerait pour frais
    u.ouvrir('m/melangeuse'); u.p.wait_for_timeout(3500)
    if u.p.locator('.cmd').count():
        x = u.texte('.cmd'); note('VL 1' in x and 'VL 2' in x, 'écran Mélangeuse de Kevin : VL 1, et la VL 2 est dite'); u.photo('S6_6_ecran_kevin.png')
    else: print('(onglet de Kevin pas affiché ici)')
    M.erreurs()


def main():
    srv = serveur(); url = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (partage_, serveur_davant, neuf):
            print('---', f.__name__, flush=True); M = Monde(nav, url)
            try: f(M)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
                for i, t in enumerate(M.ts):
                    try: t.p.screenshot(path=str(CAPT / f'echec_{f.__name__}_{i}.png'), full_page=True); print('      ', i, t.err[:3])
                    except Exception: pass
            M.fermer()
        nav.close()
    srv.shutdown(); print(f'preparer_2mels_playwright : {len(ok)} OK, {len(ko)} échec(s) · captures dans {CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
