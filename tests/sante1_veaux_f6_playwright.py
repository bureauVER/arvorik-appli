"""F6 au téléphone : l'ancienne base gardée est vidée dès l'ouverture, même sans réseau ; avec un serveur pas à jour, elle n'est jamais gardée avec ses doses.
   Base de démo PIÉGÉE (« 999 »), INVENTÉE. python3 tests/sante1_veaux_f6_playwright.py"""
import re
from sante1_veaux_banc import Banc

FUITE = re.compile(r'999|Produit [A-J] \(d|dose de d|rythme de d')
PIEGEE = """() => { const b = JSON.parse(JSON.stringify(ARVORIK.modules.sante.demo['sante.base']().base));
  b.signes.forEach(s => { s.a_savoir = ['999 mL']; s.chemins.forEach(c => c.consigne.push('Donner 999 mL')); }); return b; }"""
GARDE = "Object.keys(localStorage).filter(k => /sante.base|sante_base/.test(k)).map(k => k + localStorage.getItem(k)).join(' ')"

with Banc('F6, base gardée sur le téléphone') as b:
    c = b.nav.new_context(viewport={'width': 390, 'height': 844}, service_workers='block'); p = b.page(c)
    p.goto(b.base + 'index.html?demo=Elise'); p.wait_for_function('window.ARVORIK && ARVORIK.modules.sante && ARVORIK.modules.sante.demo["sante.base"]')
    p.evaluate("""b => { localStorage.setItem('arvorik_sante_base', JSON.stringify({version: '1000', recu: 1, base: b}));
      ['[["version",""]]', '[]'].forEach(k => localStorage.setItem('arvorik_c1_sante.base|' + k, JSON.stringify({t: 1, qui: 'Elise', r: {ok: true, version: '1000', base: b}})));
      localStorage.setItem('arvorik_c1_veaux.niches|[]', '{"t":1}'); }""", p.evaluate(PIEGEE))
    p.reload(); p.wait_for_function('window.ARVORIK && ARVORIK.modules.sante')
    g = p.evaluate(GARDE); b.verif(not FUITE.search(g), 'ouverture de l\'appli : plus aucune dose ni produit gardé')
    x = p.evaluate("JSON.parse(localStorage.getItem('arvorik_sante_base'))")
    b.verif(x['version'] == '' and len(x['base']['signes']) >= 6 and len(x['base']['protocoles_valides']) >= 1, 'signes et noms des fiches gardés (sans réseau, « Signaler » marche) ; version à relire')
    b.verif(p.evaluate("localStorage.getItem('arvorik_c1_veaux.niches|[]')") is not None, 'les autres lectures gardées restent')
    # téléphone à jour, serveur pas à jour (il envoie toute la base), hors démo
    p = b.page(); p.goto(b.base + 'tests/sante.html?role=salarie&prenom=Elise'); p.wait_for_selector('.sante-grav')
    p.evaluate("b => { const api = SANTE_CTX.api; SANTE_CTX.demo = false; SANTE_CTX.api = async (a, d) => a === 'sante.base' ? {ok: true, version: '1000', base: b} : api(a, d); SANTE_CTX.aller('sante', {nouveau: 1}); }", p.evaluate(PIEGEE))
    p.wait_for_function("localStorage.getItem('arvorik_sante_base')"); p.wait_for_selector('.sante-grav')
    b.verif(not FUITE.search(p.evaluate(GARDE)), 'serveur pas à jour : la copie gardée est vidée quand même')
    # sans réseau ensuite : l'écran s'ouvre avec la copie vidée
    p.evaluate("SANTE_CTX.api = async () => { throw new Error('Pas de réseau'); }; SANTE_CTX.aller('sante', {nouveau: 1})"); p.wait_for_selector('.alert.w')
    b.verif(p.locator('.sante-pb').count() >= 4, 'sans réseau : « Signaler » s\'ouvre toujours')
