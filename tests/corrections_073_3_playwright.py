"""Corrections 0.7.3, téléphone (ordre F3). 390 × 844, ration, personnes et kilos INVENTÉS.
   G1 : ouvrir l'onglet de Kevin ne bloque pas la mise à jour (code et kilos changent ensemble) ; une saisie commencée la retient.
   G2 : « kg gardés » vidé = l'ancien nombre ; 0 = confirmation.   R2 : « Préparer » ne propose pas de refaire la mélangeuse en cours.
   CHROME=/opt/pw-browsers/chromium flock /tmp/nav.lock python3 tests/corrections_073_3_playwright.py [captures]    SEULEMENT=g1,g2,r2"""
import datetime, json, os, pathlib, sys, traceback
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preparer_playwright import Monde, Tel, serveur, note, lisse, ok, ko, CAPT, JOUR, KEVIN, LEA

n = [0]
PARIS = ZoneInfo('Europe/Paris')


class Vivant(Tel):
    """même téléphone, mais l'heure avance (le pouls part tout seul)"""
    def page(self):
        self.p = p = self.ctx.new_page(); p.clock.install(time=datetime.datetime(2027, 3, 10, 10, 0, tzinfo=PARIS))
        p.on('pageerror', lambda e: self.err.append(str(e)))
        p.on('dialog', lambda d: d.accept())


def appel(s, cle, action, ecrit=False, **d):
    n[0] += 1
    if ecrit: d = dict(_ecriture=True, _id=f'f3-{n[0]}-{os.getpid()}', **d)
    r = json.loads(s.brut('/exec', json.dumps(dict(_cle=cle, action=action, **d)))); assert r.get('ok'), (action, r); return r


def commander(s, total, numero=1):
    a = round(total / 2)
    return appel(s, KEVIN, 'melangeuse.commander', True, id=f'cmdf3-{total}-{numero}', numero=numero, date=JOUR, total=total, prepaKg=0, depart={'type': 'pleine', 'kg': total},
                 lignes=[{'code': 'A901', 'cle': 'A901', 'aliment': 'Foin inventé', 'kg': a}, {'code': 'A902', 'cle': 'A902', 'aliment': 'Orge inventée', 'kg': total - a}])


def jusqua(p, f, s=30):
    for _ in range(s * 4):
        if f(): return True
        p.wait_for_timeout(250)
    return False


def g1(M):
    s = M.serveur(); commander(s, 4000)
    k = Vivant(M.nav, M.url, s, KEVIN); M.ts.append(k); k.ouvrir('m/melangeuse')
    ligne = lambda: lisse(k.p.inner_text('#bRation'))
    ecran = lambda: lisse(k.p.inner_text('.mg-corps'))
    code = lambda: appel(s, KEVIN, 'melangeuse.plan').get('code', '')
    note(jusqua(k.p, lambda: k.p.locator('.cmd').count() and '4 000' in ecran() and code() in ligne()), f'onglet de Kevin : 4 000 kg, code du serveur ({ligne()})')
    c0 = code(); commander(s, 3000); c1 = code(); assert c0 != c1
    vu = jusqua(k.p, lambda: c1 in ligne() and '3 000' in ecran(), 30)
    note(vu, f'onglet seulement ouvert : le nouveau code ET les nouveaux kilos arrivent ({ligne()} · {ecran()[-90:]!r})')
    # une saisie vraiment commencée : l'écran attend, code et kilos restent ensemble
    k.p.click('.cmd [data-f="partir"]'); k.p.click('.cmd [data-f="de"][data-v="total"]'); k.p.fill('#cmd-kg', '1234'); k.p.evaluate('document.activeElement.blur()')
    commander(s, 3500); c2 = code(); k.p.wait_for_timeout(16000)
    note(k.p.locator('#cmd-kg').count() == 1 and k.p.input_value('#cmd-kg') == '1234' and c1 in ligne(), f'saisie commencée : gardée, l\'ancien code reste ({ligne()})')
    k.p.click('.cmd [data-f="accueil"]') if k.p.locator('.cmd [data-f="accueil"]').count() else k.p.click('.cmd [data-f="retour"]')
    if k.p.locator('.cmd-q').count(): k.p.click('.cmd [data-f="accueil"]')
    note(jusqua(k.p, lambda: c2 in ligne() and '3 500' in ecran(), 30), f'saisie abandonnée : tout se met à jour ({ligne()})')
    M.erreurs()


def r2(M):
    s = M.serveur(); commander(s, 3000, 1); commander(s, 2500, 2)
    k = M.tel(s); k.p.on('dialog', lambda d: d.accept())
    k.ouvrir('m/preparer'); k.p.click('.pp-entree [data-f="calculer"]'); k.p.wait_for_selector('.pp-posee')
    note(k.p.locator('.pp-posee [data-f="refaire"]').count() == 2, 'avant le chargement : les 2 sont à refaire')
    p = appel(s, KEVIN, 'melangeuse.plan'); t = [x for x in p['tournees'] if x.get('commande')][0]
    appel(s, LEA, 'melangeuse.pesee', True, id='Cf3-1', tournee=t['id'], ordre=1, seq=1, code='A901', aliment='Foin inventé', cible=1500, lu=1500, saisi=1500, net=1500, date=JOUR, heure='10:00')
    assert appel(s, KEVIN, 'melangeuse.plan').get('commencees'), 'le serveur ne voit pas le chargement'
    k.p.click('.pp-posee[data-numero="1"] [data-f="refaire"]'); k.p.wait_for_timeout(2500)      # il a commencé depuis l'affichage : le plan est relu au toucher
    un = lisse(k.p.inner_text('.pp-posee[data-numero="1"]'))
    note('VL 1 est en cours : elle garde ses kilos' in un and k.p.locator('.pp-posee[data-numero="1"] [data-f]').count() == 0, f'VL 1 en cours : ni refaire ni annuler ({un!r})')
    note(k.p.locator('.pp-refaire').count() == 0 and k.p.locator('.pp-posee[data-numero="2"] [data-f="refaire"]').count() == 1, 'le « Refaire » commencé est abandonné ; VL 2 reste à refaire')
    k.p.click('.pp [data-f="nb"][data-v="2"]'); k.mettre('total', '6000')
    titres = [lisse(x) for x in k.p.locator('.pp-mel h3').all_inner_texts()]
    note(titres == ['VL 2', 'VL 3'], f'2 mélangeuses pendant que VL 1 se charge : {titres}')
    k.p.click('.pp [data-f="nb"][data-v="1"]'); k.mettre('total', '2000'); k.p.screenshot(path=str(CAPT / 'F3_en_cours.png'), full_page=True)
    k.envoyer(); k.p.wait_for_timeout(1500)
    der = [l for l in s.feuille('Commandes_melangeuse') if l['type'] == 'commande'][-1]
    note(str(der['numero']) == '2' and float(der['total_kg']) == 2000, f'envoyer 1 mélangeuse : elle prend le rang 2, pas celui en cours (n° {der["numero"]}, {der["total_kg"]} kg)')
    # chargement sur CE téléphone, serveur pas encore au courant
    k.p.evaluate("([d, id]) => localStorage.setItem('arvorik_mel_v03', JSON.stringify({date: d, fini: false, tournee: 'X', t: {commande: {id}}}))", [JOUR, der['id']])
    k.p.evaluate("location.hash = 'm/kpi'"); k.p.wait_for_timeout(500); k.p.evaluate("location.hash = 'm/preparer'"); k.p.wait_for_selector('.pp-posee'); k.p.wait_for_timeout(1500)
    note('VL 2 est en cours' in lisse(k.p.inner_text('.pp-posees')), 'chargement sur ce téléphone : VL 2 est dite en cours')
    # ce que dit le serveur est montré
    k.p.route('https://api-test.invalid/exec**', lambda route: dire(route, s))
    k.p.evaluate("localStorage.removeItem('arvorik_mel_v03')"); k.p.evaluate("location.hash = 'm/kpi'"); k.p.wait_for_timeout(300); k.p.evaluate("location.hash = 'm/preparer'"); k.p.wait_for_selector('.pp-posee'); k.p.wait_for_timeout(1500)
    k.mettre('total', '2222'); k.envoyer(); k.p.wait_for_timeout(800)
    note('Phrase inventée du serveur.' in lisse(k.p.inner_text('#pp-envoi')), 'le « dit » du serveur est montré')
    M.erreurs()


def dire(route, s):
    corps = route.request.post_data or '{}'; r = json.loads(s.brut('/exec', corps))
    if json.loads(corps).get('action') == 'melangeuse.commander': r['dit'] = 'Phrase inventée du serveur.'
    route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(r))


def main():
    srv = serveur(); url = f'http://127.0.0.1:{srv.server_address[1]}/'
    veut = os.environ.get('SEULEMENT', 'g1,r2').split(',')
    with sync_playwright() as pw:
        nav = pw.chromium.launch(executable_path=os.environ.get('CHROME') or None)
        for f in (g1, r2):
            if f.__name__ not in veut: continue
            print('---', f.__name__, flush=True); M = Monde(nav, url)
            try: f(M)
            except Exception as e:
                note(False, f'{f.__name__} : arrêté ({str(e).splitlines()[0][:200]})'); os.environ.get('DETAIL') and traceback.print_exc()
            M.fermer()
        nav.close()
    srv.shutdown(); print(f'corrections_073_3_playwright : {len(ok)} OK, {len(ko)} échec(s)'); sys.exit(1 if ko else 0)


if __name__ == '__main__': main()
