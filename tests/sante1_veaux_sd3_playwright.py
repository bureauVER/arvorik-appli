"""SD-3 : l'ancien diagnostic (v0.5) et « À saisir dans Horizon » n'affichent plus aucune dose, aucun produit, aucun rythme, aucun délai de
   l'ancienne base ; à la place, la consigne de remplacement. Les contrôles « mieux, pareil, pire » et le signalement restent.
   Base de démo du module, plus des lignes INVENTÉES (« 999 mL »…). python3 tests/sante1_veaux_sd3_playwright.py"""
import re
from sante1_veaux_banc import Banc

CONSIGNE = 'Pour le traitement : passe par Diagnostic (cartes validées) ou appelle Xavier.'
INTERDIT = re.compile(r'999|\bDose\b|Rythme|Lait à séparer|Délai d.attente|Produit [A-J] \(démo\)|dose de démonstration|rythme de démonstration|x jours|en veine', re.I)
# lignes inventées ajoutées à la base : quantité, rythme, délai, voie en veine, nom d'un produit de sa pharmacie
PIEGE = """() => {
  const d = ARVORIK.modules.sante.demo, avant = d['sante.base'];
  const f = () => { const r = avant(); r.base.signes.forEach(s => {
      s.a_savoir = (s.a_savoir || []).concat('Inventé : 999 mL le matin', 'Repère sans chiffre gardé');
      s.chemins.forEach(c => { c.consigne = (c.consigne || []).concat('Inventé : donner 999 mL', 'Inventé : un bolus en veine', 'Inventé : le lait part à part 999 jours', 'Inventé : piquer 2 fois par jour', 'Inventé : prendre Produit C (démo)', 'Température 2 fois par jour');
        c.soins = ['SS01', 'SS04', 'SS13']; }); });
    r.base.soins_simples.SS04.dose = '999 mL'; return r; };
  d['sante.base'] = d.base = f; }"""


def texte(p): return p.inner_text('.sante')


def mammite(b, p, num):
    p.fill('#sante-num', num); p.wait_for_selector('.sante-ok')
    p.click('[data-act="pb"][data-id="SG08"]'); p.click('[data-act="continuer"]'); p.wait_for_selector('.sante-q')
    b.verif(not INTERDIT.search(p.text_content('.sante')), 'vérifications : « À savoir » sans dose')
    for k, v in {'SG08_GRADE': 'lait modifié seulement (grumeaux, aqueux)', 'SG08_GANGRENE': 'non', 'APPETIT': 'normal', 'SG08_DEJA': 'non', 'SG08_PRUDENCE': 'non', 'CMT': '+'}.items():
        p.click(f'[data-q="{k}"] .sante-opt:text-is("{v}")')
    p.click('[data-q="QUARTIER"] .sante-opt:text-is("avant gauche")')
    for c in p.query_selector_all('.sante-q [data-s="photo"]'): c.click(); p.wait_for_timeout(60)
    for c in p.query_selector_all('[data-act="confirmer"]'): c.click()
    p.click('[data-act="voir"]'); p.wait_for_selector('.sante-faire')


with Banc('SD-3, ancienne santé sans dose') as b:
    p = b.page(); p.goto(b.base + 'tests/sante.html?role=salarie&prenom=Matteo&chiffre=38,7'); p.wait_for_selector('.sante-grav')
    p.evaluate(PIEGE); p.evaluate("SANTE_CTX.aller('sante', {nouveau: 1})"); p.wait_for_selector('.sante-grav')
    mammite(b, p, '3375')
    t = texte(p); m = INTERDIT.search(t)
    b.verif(not m, 'consigne : ni dose, ni produit, ni rythme, ni délai' + (f' (vu : {m.group(0)})' if m else ''))
    b.verif('piquer 2 fois' not in t, 'consigne : rythme caché')
    b.verif(CONSIGNE in t, 'consigne : phrase de remplacement')
    b.verif('Température 2 fois' not in t and 'Isoler au box' in t and 'Séparer le lait' in t, 'consigne : toute phrase chiffrée cachée, soins sans produit ni chiffre gardés')
    b.verif('Hypothèse la plus probable' in t and p.locator('[data-act="fait"]').count() == 1, 'le signalement reste (hypothèse, « C\'est fait »)')
    p.wait_for_timeout(300)
    j = p.evaluate("SANTE_JOURNAL.filter(x => /sante.passage/.test(x.t)).map(x => x.d)")
    b.verif(len(j) == 1 and '999' not in str(j), 'le passage est enregistré, avec le texte montré')
    p.click('[data-act="fait"]'); p.wait_for_selector('[data-act="donne"]')
    b.verif(not INTERDIT.search(texte(p)) and CONSIGNE in texte(p), '« Qu\'as-tu donné ? » : aucun produit proposé, phrase de remplacement')
    p.click('[data-act="donne"][data-i="autre"]'); p.fill('#sante-autre-prod', 'Essai inventé'); p.press('#sante-autre-prod', 'Tab'); p.wait_for_selector('.sante-hz')
    h = p.inner_text('.sante-hz')
    b.verif('3375' in h and 'Essai inventé' in h and not INTERDIT.search(h), '« À saisir dans Horizon » : date, vache, produit écrit ; ni dose ni délai')
    p.click('[data-act="saisi"]'); p.wait_for_timeout(200)
    s = p.evaluate("SANTE_JOURNAL.filter(x => /sante.soin/.test(x.t)).map(x => x.d)")
    b.verif(any(x.get('saisi_horizon') is True and x.get('produit_donne') == 'Essai inventé' for x in s) and any(x.get('controles') for x in s), 'soin et contrôles prévus enregistrés')
    # diagnostic guidé (arbres) : pas de produits de l'historique
    p.evaluate("""() => new Promise(ok => { const s = document.createElement('script'); s.src = '/arbres.js'; s.onload = ok; document.head.appendChild(s); })""")
    p.evaluate("SANTE_CTX.aller('sante', {diag: {numero: '3375', cat: 'vache', dim: 40, candidats: [{id: 'mammite', nom: 'mammite', raisons: []}], raisons: [], pourquoi: []}})")
    p.wait_for_selector('[data-dq="T_RECT"]')
    p.fill('[data-dq="T_RECT"] input', '38,5'); p.fill('[data-dq="T_VAG"] input', '38,5')
    p.click('[data-dq="APPETIT"] .sante-opt >> nth=0'); p.click('[data-dq="JETS"] .sante-opt:text-is("grumeaux ou caillots")')
    p.click('[data-act="dfin"]'); p.wait_for_selector('[data-act="dfiche"]')
    b.verif('Produits :' not in texte(p) and CONSIGNE in texte(p), 'diagnostic probable : aucun produit, phrase de remplacement')
    # les contrôles restent
    p = b.page(); p.goto(b.base + 'tests/sante.html?role=salarie&prenom=Elise'); p.wait_for_selector('.sante-grav')
    p.click('[data-act="onglet"][data-o="revoir"]'); p.click('.sante-carte:has-text("3096") [data-act="controler"]'); p.wait_for_selector('.sante-etats')
    b.verif(p.locator('[data-act="etat"]').count() == 3, 'contrôle « mieux, pareil, pire » gardé')
    # santé v6 ouverte : après un « pire », on va au Diagnostic v6, pas à l'ancien
    p.evaluate("ARVORIK.sante6 = {ouvertPour: () => true, rendre: (el, c) => { window.V6 = c.params; el.innerHTML = '<div class=\"s6\">v6</div>'; }}")
    p.click('[data-act="etat"][data-v="pire"]'); p.click('[data-q="CONTROLE"] [data-s="photo"]'); p.wait_for_selector('#sante-prop:not([hidden])')
    p.click('[data-act="enr_controle"]'); p.click('[data-act="repasser"]')
    p.wait_for_timeout(300)
    d = p.evaluate('window.V6 && window.V6.diag6')
    b.verif(bool(d) and d['numero'] == '3096' and d['cat'] == 'vache', '« Refaire un passage santé » : Diagnostic v6 de la même vache')
