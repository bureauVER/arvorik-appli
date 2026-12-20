"""v0.6.1 – « Cette appli » : coût du mois de l'assistant (Claude par l'API). Appli entière en mode démo (chiffres INVENTÉS), 390 × 844.
   Kevin et Xavier (direction) voient la carte ; un salarié ne la voit pas ; jamais de proposition d'ajouter des fonds ;
   aucun appel assistant.cout au démarrage (seulement à l'ouverture de « Cette appli »). Échoue s'il y a une erreur console.
   python3 tests/cout_assistant_playwright.py [dossier_captures] """
import pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

CAPT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'cout_captures'
CAPT.mkdir(parents=True, exist_ok=True)
ok, ko = [], []


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK    ' if c else 'ECHEC ') + m)


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for qui, voit in (('Kevin', True), ('Xavier', True), ('Elise', False)):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
            pg = ctx.new_page()
            err = []
            pg.on('console', lambda m, e=err: e.append(m.text) if m.type == 'error' else None)
            pg.on('pageerror', lambda e, l=err: l.append(str(e)))
            pg.goto(f'{base}index.html?demo={qui}#accueil')
            pg.wait_for_timeout(1500)
            note(pg.locator('#infoCout').count() == 0, f'{qui} : rien au démarrage (la carte du coût n\'existe pas avant « Cette appli »)')
            pg.evaluate("location.hash = 'appli'")
            pg.wait_for_timeout(1200)
            t = pg.inner_text('#v-appli')
            if voit:
                note('Assistant (Claude)' in t and '$' in t and 'Notes lues par Claude' in t and 'Notes en attente' in t, f'{qui} : coût du mois affiché')
                note('Rien à payer en plus' in t, f'{qui} : « rien à payer en plus »')
            else:
                note('Assistant (Claude)' not in t and pg.locator('#infoCout').count() == 0, f'{qui} (salarié) : pas de carte du coût')
            note(not any(x in t.lower() for x in ('ajouter des fonds', 'recharger', 'acheter', 'carte bancaire')), f'{qui} : jamais de proposition d\'ajouter des fonds')
            note(pg.evaluate('document.documentElement.scrollWidth') <= 390, f'{qui} : rien ne dépasse à droite')
            note(not err, f'{qui} : aucune erreur console' + ('' if not err else ' : ' + ' | '.join(err[:3])))
            pg.screenshot(path=str(CAPT / f'cout_{qui.lower()}.png'), full_page=True)
            ctx.close()
        nav.close()
    srv.shutdown()
    print(f'\n{len(ok)} OK, {len(ko)} échec(s). Captures : {CAPT}')
    sys.exit(1 if ko else 0)


if __name__ == '__main__':
    main()
