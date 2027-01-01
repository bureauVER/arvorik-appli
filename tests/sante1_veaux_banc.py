"""Banc commun des tests « santé 1 – ancienne santé et veaux » (SD-3, 4, 11, 12, 13, 15) : Chromium, module seul, données INVENTÉES.
   Ce fichier n'est pas un test : il est importé par tests/sante1_veaux_*_playwright.py."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_socle import serveur
from playwright.sync_api import sync_playwright

TEL = {'width': 390, 'height': 844}

# page des veaux : modules/veaux.js seul + un faux socle (réponses du serveur dans window.REP, saisies dans window.ECRITS)
PAGE_VEAUX = """<!doctype html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/modules/veaux.css"></head>
<body><div id="v"></div><script src="/modules/veaux.js"></script><script>
window.ECRITS = [];
window.CTX = {demo: false, utilisateur: {prenom: 'Elise', role: 'salarie'}, params: {}, voit: () => true, bandeau() {}, aller() {},
  reglage: (k, d) => d, messages: {envoyer: async () => ({})},
  photoEtape: async (el, o) => { const x = {photo: {base64: 'AAAA', type: 'image/jpeg'}, raison: null}; if (o.surChange) o.surChange(x); return x; },
  saisiesGardees: async () => (JSON.parse(localStorage.getItem('file_test') || '[]')).map(x => ({_id: x._id, action: x.action, refus: ''})),
  api: async (action, d) => {
    if (d && d._ecriture) {
      window.ECRITS.push(JSON.parse(JSON.stringify(Object.assign({action}, d))));
      if (window.HORS_RESEAU) { const l = JSON.parse(localStorage.getItem('file_test') || '[]'), _id = 'id' + Date.now() + l.length; l.push({_id, action}); localStorage.setItem('file_test', JSON.stringify(l)); return {ok: true, enAttente: true, _id}; }
      return {ok: true};
    }
    if (window.REP[action] === undefined) throw new Error('Pas de réseau');
    return JSON.parse(JSON.stringify(window.REP[action]));
  }};
window.OUVRIR = () => ARVORIK.modules.veaux.rendre(document.getElementById('v'), CTX);
</script></body></html>"""


class Banc:
    def __init__(self, nom):
        self.nom, self.ok, self.ko, self.erreurs = nom, 0, [], []

    def verif(self, c, m):
        if c: self.ok += 1
        else: self.ko.append(m); print('ECHEC ' + m)

    def __enter__(self):
        self.srv = serveur(); self.base = f'http://127.0.0.1:{self.srv.server_address[1]}/'
        self.pw = sync_playwright().start()
        try: self.nav = self.pw.chromium.launch()
        except Exception: self.nav = self.pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        return self

    def page(self, contexte=None):
        c = contexte or self.nav.new_context(viewport=TEL)
        p = c.new_page(); p.set_default_timeout(6000)
        p.on('pageerror', lambda e: self.erreurs.append(str(e)))
        return p

    def veaux(self, rep, contexte=None):
        """ouvre le module Veaux avec les réponses du serveur données (dict action -> réponse)"""
        p = self.page(contexte)
        p.route('**/banc_veaux.html', lambda r: r.fulfill(content_type='text/html; charset=utf-8', body=PAGE_VEAUX))
        p.goto(self.base + 'banc_veaux.html')
        p.evaluate('r => { window.REP = r; OUVRIR(); }', rep)
        return p

    def __exit__(self, t, e, tb):
        if t: self.ko.append(f'{t.__name__} : {str(e)[:300]}'); print('ECHEC ' + self.ko[-1])
        self.nav.close(); self.pw.stop(); self.srv.shutdown()
        self.ko += ['erreur de page : ' + x for x in self.erreurs]
        print(f'ECHEC : {len(self.ko)} échec(s), {self.ok} OK ({self.nom}).' if self.ko else f'OK : {self.ok} vérifications ({self.nom}).')
        sys.stdout.flush(); sys.exit(1 if self.ko else 0)
