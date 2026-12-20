"""Santé v6 – LES 10 CAS DE LA MISSION À L'ÉCRAN, avec le PAQUET RÉEL servi à la place du paquet de démo (chef d'orchestre, PLAN § F.2).
   python3 tests/sante6_cas_playwright.py [dossier_captures] [cas03 …]
   Données réelles hors dépôt : ARVORIK_V6_DIR=/home/claude/travail_v6 (paquet/sante_v6_paquet.json + donnees/cas_attendus.json).
   Sans elles, le test est SAUTÉ proprement (code 0). Aucune donnée de la ferme dans ce fichier : animaux, chemins, doses et
   dates attendus sont lus dans l'oracle.
   Pour chaque cas : appli entière (index.html, mode démo, téléphone 390 × 844, horloge fixée à la date de l'oracle), salarié
   « Elise », v6 ouverte à tous. « + Nouveau diagnostic » → numéro → le chemin de l'oracle est suivi AU DOIGT, case par case
   (boutons de l'écran) → la carte attendue s'ouvre → questions de sécurité (réponses du cas) → la carte montre les doses et
   les fins de délais de l'oracle, ou le blocage avec son pourquoi et la formule d'appel exacte. Captures de chaque carte.
   Les fiches de troupeau (cas 08 et 09) sont ouvertes comme depuis « Santé du troupeau ».
   Échoue s'il y a une erreur dans la console. """
import json, os, pathlib, re, sys, tempfile
from datetime import datetime

DIR = os.environ.get('ARVORIK_V6_DIR')
F_PAQUET = pathlib.Path(DIR or '.') / 'paquet' / 'sante_v6_paquet.json'
F_CAS = pathlib.Path(DIR or '.') / 'donnees' / 'cas_attendus.json'
if not DIR or not F_PAQUET.exists() or not F_CAS.exists():
    print('SAUTE sante6_cas_playwright : ARVORIK_V6_DIR absent, ou paquet réel / oracle absent')
    sys.exit(0)

from playwright.sync_api import sync_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_socle import serveur

args = sys.argv[1:]
CAPT = pathlib.Path(args[0]) if args and not args[0].startswith('cas') else pathlib.Path(tempfile.gettempdir()) / 'sante6_cas_captures'
SEULS = [a for a in args if a.startswith('cas')]
CAPT.mkdir(parents=True, exist_ok=True)
FORMULE = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone"
ORACLE = json.loads(F_CAS.read_text(encoding='utf8'))


def surcouche_kevin(oracle):
    """L'oracle garde le PDF. Les valeurs changées par Kevin viennent de donnees/cas_decisions_kevin_*.json (hors dépôt) : chaque
    changement cite la décision et la valeur du PDF qu'il remplace (vérifiée ici) ; même règle que outils/sante6_oracle.js."""
    faits, erreurs = 0, []
    for f in sorted((pathlib.Path(DIR) / 'donnees').glob('cas_decisions_kevin_*.json')):
        for i, ch in enumerate(json.loads(f.read_text(encoding='utf8')).get('changements', [])):
            quoi = f"{f.name} n° {i + 1} ({ch.get('cas')} {ch.get('chemin')})"
            if not re.search(r'd[ée]cision de Kevin|choix de Kevin|r[ée]ponse de Kevin', str(ch.get('source', '')), re.I) or len(str(ch.get('decision', '')).strip()) < 8:
                erreurs.append(quoi + ' : sans décision de Kevin citée'); continue
            o = next((c for c in oracle['cas'] if c['id'] == ch.get('cas')), None)
            segs = str(ch['chemin']).split('.')
            try:
                for seg in segs[:-1]:
                    m = re.match(r'^([^\[\]]+)(?:\[([^=\]]+)=([^\]]*)\])?$', seg)
                    o = o[m.group(1)]
                    if m.group(2) is not None:
                        l = [x for x in o if str(x.get(m.group(2))) == m.group(3)]
                        assert len(l) == 1
                        o = l[0]
                if o.get(segs[-1]) != ch.get('pdf'):
                    erreurs.append(f"{quoi} : la valeur « pdf » ({ch.get('pdf')!r}) n'est pas celle de l'oracle ({o.get(segs[-1])!r})"); continue
                o[segs[-1]] = ch.get('kevin'); faits += 1
            except Exception:
                erreurs.append(quoi + ' : chemin absent de l\'oracle')
    return faits, erreurs


SURCOUCHE = surcouche_kevin(ORACLE)
_PAQ = json.loads(F_PAQUET.read_text(encoding='utf8'))
# cases répondues d'office selon la personne (pré-remplissage « usage: regle », ex. test réservé) et prénom par défaut du réglage
CASES_REGLE = {k: v for k, v in (_PAQ.get('preremplissage') or {}).items() if isinstance(v, dict) and v.get('usage') == 'regle'}
_CONTRAT = (pathlib.Path(__file__).resolve().parent.parent / 'sante6' / 'contrat.js').read_text(encoding='utf8')


def personne_du_reglage(cle):
    m = re.search(re.escape("'" + cle + "'") + r":\s*'([^';]+)", _CONTRAT)
    return m.group(1).strip() if m else ''
PAQUET_JS = ("(function (racine) { 'use strict'; var S6 = racine.S6 = racine.S6 || {}; if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; "
             "S6.DEMO_PAQUET = " + F_PAQUET.read_text(encoding='utf8') + "; })(typeof globalThis !== 'undefined' ? globalThis : this);")
ok, ko, notes = [], [], []
journal = []          # ce que le test a répondu aux questions de sécurité (écrit dans le rapport)


def note(c, m):
    (ok if c else ko).append(m)
    print(('OK    ' if c else 'ECHEC ') + m)


def fr(x):
    s = ('%.2f' % x).rstrip('0').rstrip('.')
    return s.replace('.', ',')


def animal_de(cas):
    a = cas.get('animal', {})
    cat = str(a.get('categorie', ''))
    robot = a.get('recoit_propylene_robot')
    return {
        'numero': '9' + cas['id'][-2:] + '1', 'nom': '', 'categorie': 'veau' if 'veau' in cat else 'genisse' if 'nisse' in cat else 'vache',
        'age_j': a.get('age_jours'), 'lactation': a.get('lactation'), 'jours_lactation': a.get('jours_en_lait'), 'tarie': False,
        'gestante': a.get('gestante', False if 'veau' in cat else None), 'gestation_j': a.get('jours_gestation'), 'inseminee': bool(a.get('gestante')),
        'poids_kg': a.get('poids_kg'), 'poids_source': 'pese' if a.get('poids_kg') else None, 'au_robot': a.get('au_robot') is True,
        'propylene_robot': robot is True or str(robot or '').lower().startswith('oui'), 'source': 'manuel'}


def main():
    srv = serveur()
    base = f'http://127.0.0.1:{srv.server_address[1]}/'
    debut = datetime.fromisoformat(ORACLE['date_debut'])
    with sync_playwright() as p:
        try:
            nav = p.chromium.launch()
        except Exception:
            nav = p.chromium.launch(executable_path='/usr/bin/google-chrome')

        def nouvelle(qui, cas):
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block', timezone_id='Europe/Paris', locale='fr-FR')
            ctx.route('**/sante6/demo.js', lambda r: r.fulfill(content_type='application/javascript', body=PAQUET_JS))
            pg = ctx.new_page()
            pg.erreurs = []
            pg.on('console', lambda m: pg.erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: pg.erreurs.append(f'pageerror: {e}'))
            pg.clock.set_fixed_time(ORACLE['date_debut'] + ':00+01:00')
            pg.goto(f'{base}index.html?demo={qui}&v6=tous#m/sante')
            pg.wait_for_selector('.s6', timeout=20000)
            pg.wait_for_timeout(700)
            # la fiche de l'animal « du serveur » = l'animal du cas (lue en fond par l'écran, comme en vrai)
            pg.evaluate("""a => { const S = ARVORIK.sante6, avant = S.demo.v6_animal;
                S.demo.v6_animal = d => String((d || {}).numero) === String(a.numero) ? {trouve: true, animal: a, en_cours: [], soins: []} : avant(d); }""", animal_de(cas))
            return ctx, pg

        def cap(pg, nom):
            pg.wait_for_timeout(200)
            pg.screenshot(path=str(CAPT / f'{nom}.png'), full_page=True)
            note(pg.evaluate('document.documentElement.scrollWidth') <= 390, f'{nom} : rien ne dépasse à droite')
            t = pg.inner_text('body')
            note('Cet écran a un problème' not in t, f'{nom} : écran sans erreur')
            mauvais = re.findall(r'\bundefined\b|\bNaN\b|\bnull\b|\[object Object\]|a_completer|hors_condition|salarie_forme', t)
            note(not mauvais, f'{nom} : aucun mot de code à l\'écran ({sorted(set(mauvais))})')

        ecran = lambda pg: pg.evaluate("(() => { const e = document.querySelector('.s6'); const d = e && e.closest('[data-ecran]'); return d ? d.dataset.ecran : (e ? e.className : ''); })()")

        def case_courante(pg, cle):
            return pg.evaluate("""cle => { try { const k = Object.keys(localStorage).filter(x => x.indexOf('arvorik_s6_session_') === 0 && (!cle || x.indexOf(cle) >= 0));
                const l = k.map(x => JSON.parse(localStorage.getItem(x))).filter(x => x && x.D && x.D.session).sort((a, b) => String(b.maj).localeCompare(String(a.maj)));
                return l.length ? l[0].D.session.case : ''; } catch (e) { return ''; } }""", cle)

        def sorties(pg, idc):
            return pg.evaluate("""id => { const P = ARVORIK.sante6.paquet.courant, a = id.split('/')[0], c = P && P.arbres[a] && P.arbres[a].cases[id];
                return c ? {t: c.t, n: c.n, sorties: c.sorties || [], cibles: c.cases_cibles || [], arbres: c.arbres || [], cartes: c.cartes || [], mesures: c.mesures || [],
                  departs: Object.fromEntries(Object.keys(P.arbres).map(k => [k, P.arbres[k].depart]))} : null; }""", idc)

        def mesures(pg, cas):
            a = cas.get('animal', {})
            temp = a.get('temperatures') or {}
            textes = ' ; '.join((a.get('signes') or []) + [e['reponse'] for e in cas['chemin']])
            bhb = re.findall(r'BHB\s*(?:de\s*)?(\d+,\d+)', textes)
            vals = {'temperature_rectale': fr(temp.get('rectale', 38.9)), 'temperature_vaginale': fr(temp.get('vaginale', 39.0)), 'bhb': bhb[-1] if bhb else '0,9'}
            for i in pg.locator('.s6 [data-mes]').all():
                i.fill(vals.get(i.get_attribute('data-mes'), '1'))
            pg.click('.s6 [data-a=mesures]')

        def suivre(pg, cas, cle):
            """suit le chemin de l'oracle au doigt ; rend (touches, cartes vues sur le chemin, dernier id de case)"""
            chemin = [e['case'] for e in cas['chemin']]
            touches, cartes, i, garde = 0, [], 0, 0
            while i < len(chemin) and garde < 120:
                garde += 1
                pg.wait_for_timeout(90)
                if not pg.locator('.s6.s6-case').count() and ecran(pg) != 'renvoiT':   # renvoiT : « Problème de groupe : une fiche du troupeau » + « Et l'animal : continuer »
                    if os.environ.get('S6_VOIR'): print('   arrêt du chemin : écran', ecran(pg), '| case', case_courante(pg, cle), '|', pg.inner_text('.s6')[:200].replace('\n', ' / '))
                    break
                cur = case_courante(pg, cle)
                if os.environ.get('S6_VOIR'): print('   case', cur, '| boutons', pg.locator('.s6 .s6-rep').all_inner_texts()[:5])
                if cur not in chemin[i:]:
                    note(False, f"{cas['id']} : à l'écran la case {cur}, attendue {chemin[i]} (chemin de l'oracle)")
                    return touches, cartes, cur
                i = chemin.index(cur, i)                      # le moteur passe seul les renvois à une seule suite
                c = sorties(pg, cur)
                for code in c['cartes'] + re.findall(r'Carte : ([A-Z]{1,2}-\d+[A-Z]?) · ', pg.inner_text('.s6')):
                    if code not in cartes: cartes.append(code)
                if i + 1 >= len(chemin):
                    break
                suiv = chemin[i + 1]
                if pg.locator('.s6 [data-mes]').count():
                    mesures(pg, cas); touches += 1; i += 0; continue
                vers = lambda v: v == suiv or c['departs'].get(v) == suiv or (v in c['departs'] and suiv.startswith(v + '/'))
                s = next((x for x in c['sorties'] if vers(x['vers'])), None)
                clique = False
                if s is not None and pg.locator(f'.s6 [data-a=rep][data-r="{s["r"]}"]').count():
                    pg.locator(f'.s6 [data-a=rep][data-r="{s["r"]}"]').first.click(); clique = True
                else:
                    cibles = ([s['vers']] if s else []) + [suiv, suiv.split('/')[0]] + [x for x in c['cibles'] + c['arbres'] if vers(x)]
                    for v in cibles:
                        for a in ('cible', 'fiche_t'):
                            b = pg.locator(f'.s6 [data-a={a}][data-c="{v}"]')
                            if b.count():
                                b.first.click(); clique = True; break
                        if clique: break
                if not clique:
                    note(False, f"{cas['id']} : à la case {cur}, aucun bouton ne mène à {suiv} (boutons : {pg.locator('.s6 .s6-rep').all_inner_texts()[:6]})")
                    return touches, cartes, cur
                touches += 1
            tt = pg.inner_text('.s6')
            for m in re.findall(r'(?:Avant de traiter · |Carte : |^)([A-Z]{1,2}-\d+[A-Z]?) · ', tt, flags=re.M):
                if m not in cartes: cartes.append(m)
            return touches, cartes, case_courante(pg, cle)

        def repondre_securite(pg, cas):
            """répond aux questions posées avant la carte, avec les faits du cas ; rend la liste (question, réponse)"""
            a, vus = cas.get('animal', {}), []
            for _ in range(14):
                pg.wait_for_timeout(120)
                if not pg.locator('.s6.s6-securite').count():
                    break
                q = pg.inner_text('.s6.s6-securite')
                titre = (pg.inner_text('.s6-securite .s6-q') if pg.locator('.s6-securite .s6-q').count() else ' '.join(x for x in q.split('\n') if x.strip().endswith('?')))[:140]
                n = q.lower()
                if pg.locator('[data-q=poids]').count():
                    pg.fill('[data-q=poids]', fr(a.get('poids_kg') or 50)); pg.click('[data-a=poids][data-s=pese]'); rep = f"{a.get('poids_kg')} kg pesé"
                elif pg.locator('[data-a=quartier]').count():
                    pg.locator('[data-a=quartier]').first.click(); pg.click('[data-a=quartiers_ok]'); rep = '1 quartier'
                elif pg.locator('[data-q=nombre]').count():
                    v = a.get('duree_diarrhee_h') if 'diarrh' in n else a.get('jours_gestation') if ('gestation' in n or 'pleine' in n) else a.get('age_jours') if 'âge' in n or 'jours a' in n else 0
                    pg.fill('[data-q=nombre]', fr(v or 0)); pg.click('[data-a=q_nombre]'); rep = str(v)
                elif pg.locator('[data-a=q_oui]').count():
                    if 'debout' in n and 'avale' in n: oui = a.get('couchee') is not True
                    elif 'sternum' in n or 'avale' in n: oui = True
                    elif 'pleine' in n or 'gestante' in n or 'insémin' in n: oui = a.get('gestante') is True
                    elif 'propylène' in n and 'robot' in n: oui = animal_de(cas)['propylene_robot']
                    elif 'couchée' in n: oui = a.get('couchee') is True
                    elif 'pesé' in n: oui = True
                    else: oui = False          # à jeun, faible, déshydraté, infection, vaccin, autre anti-inflammatoire… : non (rien d'aggravant inventé)
                    pg.click('[data-a=q_oui]' if oui else '[data-a=q_non]'); rep = 'Oui' if oui else 'Non'
                elif pg.locator('.s6-securite [data-a=q_choix]').count():
                    pg.locator('.s6-securite [data-a=q_choix]').first.click(); rep = '1er choix de la liste'
                else:
                    note(False, f"{cas['id']} : question de sécurité sans bouton connu : {titre}"); break
                vus.append((titre, rep))
            return vus

        def verifier_carte(pg, cas, code, role):
            nom = f"{cas['id']}_{code}_{role}"
            vus = repondre_securite(pg, cas)
            for q, r in vus:
                journal.append(f"{cas['id']} {code} ({role}) : « {q} » → {r}")
            pg.wait_for_timeout(250)
            bloc = pg.locator('.s6.s6-blocage, .s6 h2:has-text("Pas ce traitement")').count() > 0
            t = pg.inner_text('.s6')
            cap(pg, nom)
            attendus_bloques = [x for x in cas['produits'] if x.get('bloque')]
            # doses attendues (produits non bloqués, en mL, présents sur la carte)
            sur_carte = pg.evaluate("code => (ARVORIK.sante6.paquet.courant.cartes[code].lignes || []).map(l => l.produit)", code)
            for x in cas['produits']:
                if x.get('bloque') or x.get('produit_id') not in sur_carte or str(x.get('choix', '')).startswith('2e choix'):
                    continue
                m = re.match(r'\s*(\d+(?:[.,]\d+)?)', str(x.get('dose_valeur') if x.get('dose_valeur') is not None else ''))
                if not m or 'mL' not in (str(x.get('unite')) + str(x.get('dose_valeur'))):
                    continue
                dose = fr(float(m.group(1).replace(',', '.'))) + ' mL'
                bas = 'de ' + dose[:-3] + ' à '          # fourchette de la notice : « de 35 à 70 mL »
                note(re.search(r'(?<![\d,])' + re.escape(dose), t) is not None or bas in t, f"{nom} : dose à l'écran {x['nom']} = {dose}")
            # produit à compléter : jamais de chiffre, le mot « à compléter » ou la consigne d'appel
            if any(x.get('dose_valeur') is None and not x.get('bloque') for x in cas['produits'] if x.get('produit_id') in sur_carte or (not x.get('produit_id') and not cas.get('autres_cartes'))):
                note('compléter' in t.lower() or FORMULE in t.replace('’', "'"), f"{nom} : produit à compléter montré comme tel, avec la consigne d'appel")
            # fins de délais
            for sens, mot in (('delai_lait', 'lait'), ('delai_viande', 'viande')):
                d = cas.get(sens) or {}
                if d.get('fin') and d.get('complet') is not False and not attendus_bloques:
                    f = datetime.fromisoformat(d['fin'])
                    jj = f'{f.day:02d}/{f.month:02d}'
                    note(jj in t or f'{f.day}/{f.month:02d}' in t, f"{nom} : fin du délai {mot} à l'écran = {jj} à {f.hour} h")
            # interdits
            for x in attendus_bloques:
                tn = t.replace('’', "'")
                mot = x['nom'].split(' ')[0]
                lignes = pg.locator('.s6-carte .s6-ligne, .s6-carte [class*=s6-l]').all_inner_texts() if not bloc else []
                # proposé = une ligne de la carte dont le TITRE porte le produit et qui montre une dose (une mention « PAS de … » dans une condition ne compte pas)
                propose = bool(re.search(r'(^|\n)\s*[①-⑳\d]*\s*' + re.escape(mot) + r'[^\n]*\n[^\n]*\n?\s*(de )?\d+(,\d+)? ?(mL|kg)', t)) and not bloc
                note(not propose, f"{nom} : {x['nom']} interdit pour cet animal : pas proposé avec une dose")
                a_completer = any(y.get('dose_valeur') is None and not y.get('bloque') for y in cas['produits'])
                note(FORMULE in tn or bloc or not a_completer, f"{nom} : la consigne d'appel exacte est à l'écran (blocage ou produit à compléter)")
            # blocage : le 2e choix « sur avis du vétérinaire » n'a pas de bouton (la consigne d'appel à la place) ; un autre 2e choix garde son bouton
            if bloc:
                l2 = pg.evaluate("code => (ARVORIK.sante6.paquet.courant.cartes[code].lignes || []).filter(l => l.choix === 2).map(l => (l.condition && l.condition.texte) || '')", code)
                if l2 and all(re.search(r'v[ée]t[ée]rinaire', x, re.I) for x in l2):
                    note(pg.locator('[data-a=deuxieme]').count() == 0 and 'Essayer le 2e choix' not in t, f"{nom} : blocage, 2e choix sur avis du vétérinaire : pas de bouton « Essayer le 2e choix »")
                    note(FORMULE in t.replace('’', "'").lower() or FORMULE in t.replace('’', "'"), f"{nom} : blocage : la formule d'appel exacte est à l'écran à la place du bouton")
                elif l2:
                    note(pg.locator('[data-a=deuxieme]').count() == 1, f"{nom} : blocage, 2e choix possible : le bouton « Essayer le 2e choix » reste")
            return t, bloc

        for cas in ORACLE['cas']:
            if SEULS and cas['id'] not in SEULS:
                continue
            print(f"--- {cas['id']} – {cas['titre']}")
            an = animal_de(cas)
            # un chemin qui passe par la réponse « Oui » d'une case réservée (ex. « test possible ? ») est celui de la personne du réglage
            qui = 'Elise'
            for i, e in enumerate(cas['chemin'][:-1]):
                r = CASES_REGLE.get(e['case'])
                if r and not str(e.get('reponse', '')).lower().startswith(str(r.get('non', 'Non')).lower()):
                    qui = personne_du_reglage(r.get('reglage', '')) or qui
            if qui != 'Elise':
                print(f"   (chemin de {qui} : case réservée par un réglage, décision de Kevin du 20/12)")
            ctx, pg = nouvelle(qui, cas)
            depart = cas['chemin'][0]['case'].split('/')[0]
            if depart.startswith('T-'):
                pg.evaluate("f => ARVORIK.socle.aller('sante', {fiche: f})", depart)
                cle = 'T_'
            else:
                pg.click('.s6 [data-a=nouveau]'); pg.wait_for_selector('[data-q=numero]')
                pg.fill('[data-q=numero]', an['numero']); pg.click(f"[data-a=nouveau_go][data-c={an['categorie']}]")
                cle = an['numero']
            pg.wait_for_selector('.s6-case', timeout=8000)
            if not depart.startswith('T-'):
                note('urgence' in pg.inner_text('.s6-texte').lower(), f"{cas['id']} : le diagnostic commence par les signes d'urgence (A-0)")
            touches, cartes, fin = suivre(pg, cas, cle)
            attendues = [c for c in [cas.get('carte')] + [re.match(r'[A-Z]{1,2}-\d+[A-Z]?', x).group(0) for x in cas.get('autres_cartes', []) if re.match(r'[A-Z]{1,2}-\d+[A-Z]?', x)] if c]
            if not attendues:
                note(not cartes, f"{cas['id']} : fiche de troupeau suivie jusqu'au bout sans carte de traitement ({touches} touches, fin {fin})")
                cap(pg, f"{cas['id']}_fin_fiche")
            for code in attendues:
                note(code in cartes, f"{cas['id']} : même carte que le PDF : {code} (cartes du chemin : {cartes}, {touches} touches)")
            code = cas.get('carte')
            if code and not depart.startswith('T-'):
                b = pg.locator(f'.s6 [data-a=carte][data-c="{code}"]')
                if b.count():
                    b.first.click()
                elif code not in pg.inner_text('.s6')[:400]:
                    note(False, f"{cas['id']} : la carte {code} ne s'est pas ouverte à la fin du chemin")
                t, bloc = verifier_carte(pg, cas, code, 'salarie')
                # valider : fiche de soin, ou blocage expliqué
                if pg.locator('[data-a=valider]').count() and not any(x.get('bloque') for x in cas['produits']):
                    pg.click('[data-a=valider]'); pg.wait_for_timeout(500)
                    tf = pg.inner_text('.s6')
                    note('Horizon' in tf or 'Pas ce traitement' in tf or 'réservé' in tf.lower(), f"{cas['id']} : après « Je valide » : fiche de soin (Horizon d'abord) ou blocage expliqué")
                    cap(pg, f"{cas['id']}_{code}_apres_validation")
            elif code:
                # cas de lot : la carte du veau malade s'ouvre depuis le diagnostic de chaque animal ; ici on la lit par son code
                pg.evaluate("x => ARVORIK.socle.aller('sante', {carte: x.c, numero: x.n, cat: x.k})", {'c': code, 'n': an['numero'], 'k': an['categorie']})
                pg.wait_for_timeout(600)
                verifier_carte(pg, cas, code, 'salarie')
            note(not pg.erreurs, f"{cas['id']} : aucune erreur dans la console ({pg.erreurs[:2]})")
            ctx.close()
        note(not SURCOUCHE[1], f"surcouche des décisions de Kevin : {SURCOUCHE[0]} changement(s), chacun avec sa décision et la valeur du PDF ({SURCOUCHE[1][:2]})")
        # ---------- carte réservée à la personne d'un réglage (test de lait : décision de Kevin du 20/12) ----------
        if not SEULS:
            reserve = None
            for code, c in _PAQ['cartes'].items():
                ls = c.get('lignes', [])
                pour = [l for l in ls if any(str(f.get('fait', '')).startswith('reglage_pour.') and f.get('op') == 'vrai' for f in (l.get('condition') or {}).get('si', []))]
                autres = [l for l in ls if any(str(f.get('fait', '')).startswith('reglage_pour.') and f.get('op') == 'faux' for f in (l.get('condition') or {}).get('si', []))]
                if pour and autres:
                    reserve = (code, pour, autres); break
            if reserve:
                code, pour, autres = reserve
                cle = next(str(f['fait'])[13:] for f in pour[0]['condition']['si'] if str(f.get('fait', '')).startswith('reglage_pour.'))
                la_personne = personne_du_reglage(cle)
                faux = dict(ORACLE['cas'][0]); faux = {'id': 'cas99', 'animal': {'categorie': 'vache adulte', 'poids_kg': 700, 'gestante': False, 'jours_gestation': 0}, 'chemin': []}
                for qui in ('Elise', la_personne):
                    ctx, pg = nouvelle(qui, faux)
                    pg.evaluate("c => ARVORIK.socle.aller('sante', {carte: c, numero: '9991', cat: 'vache'})", code)
                    pg.wait_for_timeout(700); repondre_securite(pg, faux); pg.wait_for_timeout(300)
                    t = pg.inner_text('.s6')
                    doses = [l.get('produit_nom', '').split(' ')[0] for l in pour if l.get('mode') not in (None, 'texte')]
                    if qui == la_personne:
                        note(all(d in t for d in doses) and autres[0].get('dose_texte', '~') not in t, f"{code}, {qui} (fait le test) : le test et le traitement de la carte ({doses})")
                    else:
                        note(autres[0].get('dose_texte', '~') in t and not any(re.search(re.escape(d) + r'[^\n]*\n[^\n]*\d', t) for d in doses), f"{code}, {qui} (ne fait pas le test) : « {autres[0].get('dose_texte')} », aucun traitement proposé")
                    cap(pg, f'reserve_{code}_{qui}')
                    note(not pg.erreurs, f'{code}, {qui} : aucune erreur dans la console ({pg.erreurs[:2]})')
                    ctx.close()
        # ---------- Kevin : « Voir la carte » sans animal (relecture des doses) : une carte de veau montre bien ses lignes ----------
        if not SEULS:
            cas7 = next((c for c in ORACLE['cas'] if str(c.get('animal', {}).get('categorie', '')).startswith('veau') and c.get('carte')), None)
            if cas7:
                ctx, pg = nouvelle('Kevin', cas7)
                pg.evaluate("c => ARVORIK.socle.aller('sante', {carte: c})", cas7['carte'])
                pg.wait_for_timeout(700)
                repondre_securite(pg, cas7)
                t = pg.inner_text('.s6')
                premier = next((x['nom'].split(' ')[0] for x in cas7['produits'] if x.get('produit_id')), '')
                note(premier in t, f"Kevin, « Voir la carte » {cas7['carte']} sans animal : les lignes de la carte sont montrées ({premier})")
                cap(pg, f"kevin_voir_carte_{cas7['carte']}")
                note(not pg.erreurs, f'Kevin, voir la carte : aucune erreur dans la console ({pg.erreurs[:2]})')
                ctx.close()
            # ---------- M-02A, vache pleine : une seule mention « À compléter », la formule d'appel, l'interdit en rouge sans déplier ----------
            cas3 = next((c for c in ORACLE['cas'] if c.get('carte') == 'M-02A'), None)
            if cas3:
                cas3p = dict(cas3, animal=dict(cas3.get('animal', {}), gestante=True, jours_gestation=150, couchee=False))
                for qui in ('Elise', 'Kevin'):
                    ctx, pg = nouvelle(qui, cas3p)
                    an3 = animal_de(cas3p)
                    pg.evaluate("x => ARVORIK.socle.aller('sante', {carte: x.c, numero: x.n, cat: x.k})", {'c': 'M-02A', 'n': an3['numero'], 'k': an3['categorie']})
                    pg.wait_for_timeout(600)
                    repondre_securite(pg, cas3p)
                    pg.wait_for_timeout(300)
                    ligne = pg.locator('.s6-l-a_completer')
                    note(ligne.count() == 1, f'M-02A vache pleine ({qui}) : une ligne « à compléter »')
                    if ligne.count():
                        tl = ligne.first.inner_text().replace('’', "'")
                        note(tl.upper().count('À COMPLÉTER') == 1 and '[' not in tl, f'M-02A vache pleine ({qui}) : une seule mention « À compléter », sans crochets ({tl[:120]!r})')
                        note(re.search(r'À compléter : ' + re.escape(FORMULE), tl) is not None, f'M-02A vache pleine ({qui}) : « À compléter : » suivi de la formule d\'appel exacte')
                        red = ligne.first.locator('.s6-interdit-court')
                        note(red.count() == 1 and red.first.is_visible() and re.search(r'interdit.*vache pleine', red.first.inner_text(), re.I) is not None, f'M-02A vache pleine ({qui}) : interdit visible sans déplier (ligne rouge courte)')
                        if red.count():
                            note(len(red.first.inner_text()) < 80, f'M-02A vache pleine ({qui}) : la ligne rouge est courte ({red.first.inner_text()!r})')
                    cap(pg, f'm02a_pleine_{qui}')
                    note(not pg.erreurs, f'M-02A vache pleine ({qui}) : aucune erreur dans la console ({pg.erreurs[:2]})')
                    ctx.close()
            # ---------- parcours h : appli v0.6.0 avec un serveur encore en v0.5 (action inconnue) : pas d'erreur, écran v0.5 gardé ----------
            ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, service_workers='block')
            # le « serveur » de démo ne connaît pas encore sante.v6_paquet : posé dès le chargement, avant le premier appel
            demo_js = (pathlib.Path(__file__).resolve().parent.parent / 'sante6' / 'demo.js').read_text(encoding='utf8')
            ctx.route('**/sante6/demo.js', lambda r: r.fulfill(content_type='application/javascript', body=demo_js +
                "\n(function () { var t = setInterval(function () { var S = window.ARVORIK && window.ARVORIK.sante6; if (S && S.demo && !S.demo._v05) { S.demo._v05 = 1; "
                "S.demo.v6_paquet = function () { throw new Error('Action inconnue : sante.v6_paquet'); }; clearInterval(t); } }, 1); })();"))
            pg = ctx.new_page(); pg.erreurs = []
            pg.on('console', lambda m: pg.erreurs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: pg.erreurs.append(f'pageerror: {e}'))
            pg.goto(f'{base}index.html?demo=Elise&v6=tous#m/sante'); pg.wait_for_selector('#v-module:not(.hide)', timeout=20000)
            pg.wait_for_timeout(1500)
            t = pg.inner_text('#v-module')
            note('mise à jour du serveur' in t, f"serveur encore en v0.5 : carte « attend la mise à jour du serveur » ({t[:90]!r})")
            note('Cet écran a un problème' not in t and not pg.erreurs, f'serveur encore en v0.5 : pas d\'erreur ({pg.erreurs[:2]})')
            pg.screenshot(path=str(CAPT / 'h_serveur_v05.png'), full_page=True)
            ctx.close()
        nav.close()
    srv.shutdown()
    (CAPT / 'reponses_securite.txt').write_text('\n'.join(journal), encoding='utf8')
    print(f'\nsante6_cas_playwright : {len(ok)} OK, {len(ko)} ECHEC ; captures : {CAPT}')
    for m in ko:
        print(' - ' + m)
    sys.exit(1 if ko else 0)


main()
