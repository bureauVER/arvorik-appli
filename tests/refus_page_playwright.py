"""Le passage de la page Refus 0.7.3 à l'écran auge par auge : vraie appli 0.7.3 (git), vrais .gs d'avant et d'après, faux Google.
(L'écran lui-même : refus_auges_playwright.py.)  CHROME=/opt/pw-browsers/chromium python3 tests/refus_page_playwright.py [dossier des captures]"""
import datetime, io, os, pathlib, subprocess, sys, tarfile, tempfile, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import refus_auges_playwright as R
from refus_auges_playwright import *

AVANT = 'c18c5d7'      # la 0.7.3 : l'appli et les .gs


def archive(*chemins):
    d = tempfile.mkdtemp()
    tarfile.open(fileobj=io.BytesIO(subprocess.run(['git', 'archive', AVANT, *chemins], cwd=ICI.parent, capture_output=True, check=True).stdout)).extractall(d, filter='data')
    return d


class BaseAncienne(Base):
    """le serveur d'avant : mêmes personnes, même ration inventée, sans RefusAuges"""
    def __init__(s, script, iso, dossier):
        s.p = subprocess.Popen(['node', str(script), dossier + '/tests'], stdout=subprocess.PIPE, text=True)
        s.url = 'http://127.0.0.1:%d' % json.loads(s.p.stdout.readline())['port']; s.iso = iso; s.heure(iso)


def vieux_tel(M, b, dossier):
    t = M.tel(b, TOM, M.appli(dossier)); t.ouvrir(attendre='[data-a=envoyer]'); return t


def vieux_noter(t, nord, sud):
    t.t(f'[data-h="reste-nord"][data-v="{nord}"]'); t.t(f'[data-h="reste-sud"][data-v="{sud}"]')


def mettre_a_jour(t): t.appli.dossier = str(ICI.parent); t.ouvrir()


def vieux_telephone(M, vieille):
    """un téléphone resté en 0.7.3 contre le nouveau serveur : tout marche, et les nouveaux boutons se cochent"""
    b = M.base(); t = vieux_tel(M, b, vieille); vieux_noter(t, 2, 1); t.t('[data-a=envoyer]'); t.p.wait_for_selector('.rp-fait'); t.partir()
    note(len(vl(b)) == 1 and nombre(vl(b)[0]['reste_min']) == 90 and len(ev(b, 'reste')) == 2, f'0.7.3 contre le serveur neuf : la ligne des vaches et les deux côtés {[(x["reste_min"], x["kg_restant"]) for x in vl(b)]}')
    k = M.tel(b, KEVIN); k.ouvrir()
    note('Fait à' in k.txt('[data-auge="vaches_nord"]') and '2 h' in k.txt('[data-auge="vaches_nord"]') and '1 h' in k.txt('[data-auge="vaches_sud"]'),
         'un téléphone neuf voit les deux boutons cochés : ' + k.txt('[data-auge="vaches_nord"]') + ' / ' + k.txt('[data-auge="vaches_sud"]'))
    k.image('vieux_tel_vu_par_neuf'); note(not t.err + k.err, f'aucune erreur {(t.err + k.err)[:3]}')


def file_puis_mise_a_jour(M, vieille):
    """noté sans réseau en 0.7.3, appli mise à jour avant que ça parte"""
    b = M.base(); t = vieux_tel(M, b, vieille); t.coupe = True; vieux_noter(t, 2, 1); t.t('[data-a=envoyer]'); t.p.wait_for_selector('.rp-fait')
    note(t.attente() >= 1, 'en 0.7.3 sans réseau : la saisie attend')
    mettre_a_jour(t); note(t.attente() >= 1, 'après la mise à jour : elle attend toujours'); note(t.partir(), 'réseau revenu : la file se vide')
    note(len(vl(b)) == 1 and len(ev(b, 'reste')) == 2, f'elle arrive une fois ({len(vl(b))} refus, {len(ev(b, "reste"))} côtés)')
    t.c.clock.fast_forward(30000); t.ouvrir(); t.p.wait_for_timeout(2000)      # une lecture gardée de moins de 20 s n'est pas redemandée
    note('Fait à' in t.txt('[data-auge="vaches_nord"]'), 'le bouton neuf la montre : ' + t.txt('[data-auge="vaches_nord"]'))
    note(not t.err, f'aucune erreur {t.err[:3]}')


def brouillon_puis_mise_a_jour(M, vieille):
    """commencé en 0.7.3 (heures et une photo), pas envoyé : repris par les nouveaux boutons"""
    b = M.base(); t = vieux_tel(M, b, vieille); vieux_noter(t, 2, '0.5')
    if not t.p.locator('[data-z=photos]').evaluate('d => d.open'): t.p.click('[data-z=photos] summary')
    with t.p.expect_file_chooser() as f: t.t('[data-photo="3"]')
    f.value.set_files(IMG); t.p.wait_for_selector('[data-photo="3"] img'); t.p.wait_for_timeout(800)
    mettre_a_jour(t)
    note('Commencé' in t.txt('[data-auge="vaches_nord"]') and 'Commencé' in t.txt('[data-auge="vaches_sud"]'), 'le brouillon 0.7.3 donne deux auges commencées : ' + t.page()[:120])
    t.auge('vaches_nord'); note(t.p.locator('[data-photo="avant1"] img').count() == 1, 'la photo 3 de l\'ancien écran est au nord, « avant »')
    if not t.p.locator('[data-photo="avant2"] img').count(): t.t('[data-impossible="avant2"]'); t.t('[data-raison="avant"][data-v="Trop sombre"]')
    note(t.p.get_attribute('[data-h="2"]', 'aria-pressed') == 'true', 'les heures du nord sont là')
    note(len(vl(b)) == 0 and len(b.onglet('Refus_auges')) == 0, 'rien n\'est parti tout seul'); t.image('brouillon_repris')
    note(not t.err, f'aucune erreur {t.err[:3]}')


def serveur_en_retard(M, vieille):
    """le téléphone neuf avant le serveur : la saisie attend, l'écran le dit ; serveur à jour : elle part une fois"""
    script = pathlib.Path(tempfile.mkdtemp()) / 'serveur_avant.js'; script.write_text(R.SERVEUR.replace(", 'RefusAuges'", ''), encoding='utf8')
    b0 = BaseAncienne(script, VEN + 'T06:10:00', archive('apps-script', 'tests')); M.bases.append(b0)
    t = M.tel(b0); t.ouvrir(); t.faire('vaches_nord', '1', photos=True); t.p.wait_for_timeout(1500)
    note(t.attente() >= 1 and 'Gardé sur le téléphone' in t.txt('.rp-fait') and not b0.onglet('Refus'), f'serveur d\'avant : rien n\'est perdu, tout attend ({t.attente()})')
    t.p.click('.rp-large[data-a=retour]'); note('pas encore à jour' in t.page(), 'l\'écran le dit : ' + t.page()[:140]); t.image('serveur_en_retard')
    b = M.base(); t.b = b; t.ouvrir(); note(t.partir(), 'serveur mis à jour : la file se vide')
    d = b.onglet('Refus_auges')
    note(len(d) == 1 and len(ev(b, 'reste')) == 1 and len(json.loads(d[0]['photos_json'] or '{}')) == 4, f'la saisie et ses 4 photos arrivent une fois ({len(d)}, {len(ev(b, "reste"))})')
    note(not t.err, f'aucune erreur {t.err[:3]}')


def main():
    if len(sys.argv) > 1: R.CAPT = pathlib.Path(sys.argv[1])
    else: R.CAPT = pathlib.Path('/tmp/arvorik_refus_page')
    R.CAPT.mkdir(parents=True, exist_ok=True)
    vieille = archive()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
        script = pathlib.Path(tmp) / 'serveur.js'; script.write_text(R.SERVEUR, encoding='utf8')
        nav = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for fn in (vieux_telephone, file_puis_mise_a_jour, brouillon_puis_mise_a_jour, serveur_en_retard):
            M = Monde(nav, script); print('---', fn.__name__, flush=True)
            try: fn(M, vieille)
            except Exception as ex: note(False, f'{fn.__name__} : le scénario s\'arrête : {str(ex)[:300]}'); traceback.print_exc()
            finally: M.fermer()
        nav.close()
    print(f'\nrefus_page_playwright : {len(ok)} OK, {len(ko)} échec(s). Captures : {R.CAPT}'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
