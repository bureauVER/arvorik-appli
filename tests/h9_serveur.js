/* H-9 : le VRAI serveur des cas (SanteCas.gs) avec les services Google imités, une demande JSON par ligne (stdin → stdout).
   Données inventées. Usage : node tests/h9_serveur.js <nombre de cas> */
'use strict';
const C = require('./sante2_commun');
const {monde, vache, K, X, E} = C;
const g = monde();
g.charger(['apps-script/SanteCas.gs']);
const nb = Number(process.argv[2] || 0), clic = {K, X, E};
const onglet = (nom, entetes, lignes) => { const sh = g.G.SpreadsheetApp.getActive().insertSheet(nom); sh.appendRow(entetes); lignes.forEach(l => sh.appendRow(l)); };
if (nb) {
  g.liste(Array.from({length: nb}, (_, i) => vache(String(9801 + i), {niveau: 60, jours: 90 + i, d: {lait: 12, rumination: 150, ingestion: 60, temp_lait_max: 40.2},
    v6: {gestante: false}, pourquoi: ['Chute de lait'], criteres: ['Attention santé']})));
  g.executer('var _p = santeAttentionPour_; santeAttentionPour_ = function (L, u) { var o = _p(L, u); o.vaches.forEach(function (v) { v.attention.rang = "voir"; v.attention.prediag = {texte: "Mammite probable (essai inventé)"}; }); return o; };');
  g.executer('santeCasVeille_({})');
  const H = g.executer('CAS_CHANG_ENTETES'), ligne = (id, n, med, texte) => [id, '2026-12-22', 'A-1', texte, Array.from({length: n}, (_, i) => '2026-12-22-' + (i + 1)).join(' ; '), n, med, 'non', 'a_surveiller', 'pas noté', 'pas noté', 'pas noté', 'pas noté'];
  onglet('Sante_changements', H, [ligne('C-peu', 4, 'non', 'Changement inventé : une question en plus'), ligne('C-cinq', 5, 'non', 'Changement inventé : un contrôle à 48 h'),
    ligne('C-med', 5, 'oui', 'Changement inventé : un délai différent')]);
}
/* H9_CHARGE = un fichier {entetes, lignes, entetes_journal, journal, entetes_changements, changements} à mettre dans la base (hors dépôt) */
if (process.env.H9_CHARGE) {
  const d = JSON.parse(require('fs').readFileSync(process.env.H9_CHARGE, 'utf8'));
  g.heure('2027-01-02T21:00:00');
  onglet('Sante_cas', d.entetes, d.lignes); onglet('Sante_cas_journal', d.entetes_journal, d.journal); onglet('Sante_changements', d.entetes_changements, d.changements);
}
require('readline').createInterface({input: process.stdin}).on('line', l => {
  const d = JSON.parse(l);
  if (d.lire) { process.stdout.write(JSON.stringify((g.feuilles[d.lire] || {d: []}).d) + '\n'); return; }
  Object.keys(g.cache).forEach(k => delete g.cache[k]);
  const action = d.action, qui = d.qui; delete d.action; delete d.qui; delete d.cle; delete d._cle; delete d._qui;
  process.stdout.write(JSON.stringify(g.appel(clic[qui] || K, action, d)) + '\n');
});
