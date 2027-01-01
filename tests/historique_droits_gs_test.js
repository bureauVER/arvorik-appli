/* Lot 2 (D-06, serveur) – qui lit quoi dans la page Ration. VRAIS .gs sur faux Google, personnes INVENTÉES.
   historique.jour : Kevin, responsable, salarié, chauffeur ; jamais le nutritionniste.
   historique.trous, historique.rien, rationref.etat : jamais un salarié ni un chauffeur. bilan.semaine : Kevin et responsables.
   node tests/historique_droits_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path');
const R = process.env.RACINE || path.resolve(__dirname, '..'), F = require(R + '/tests/faux_google');
let n = 0, ko = 0;
const ok = (c, m, recu) => { if (c) { n++; console.log('OK    ' + m); } else { ko++; console.log('ECHEC ' + m + (recu === undefined ? '' : '  [reçu : ' + JSON.stringify(recu).slice(0, 200) + ']')); } };

const g = F.creer({colonnes: 26});
const gs = fs.readdirSync(R + '/apps-script').filter(f => f.endsWith('.gs'));
['Api.gs', ...gs.filter(f => f !== 'Api.gs').sort()].forEach(f => g.charger(['apps-script/' + f]));
const gens = {kevin: ['Kevin', 'kevin', 'KEVINTESTANCIENLIEN1'], responsable: ['Marc', 'salarie', 'MARCTESTANCIENLIEN01'], salarié: ['Xavier', 'salarie', 'XAVIERTESTANCIENLIEN'],
  chauffeur: ['Léa', 'chauffeur', 'LEATESTANCIENLIEN01'], nutritionniste: ['Nina', 'nutritionniste', 'NINATESTANCIENLIEN01']};
g.props.API_CLES = JSON.stringify(Object.fromEntries(Object.values(gens).map(([prenom, role, cle]) => [cle, {prenom, role, actif: true}])));
g.personnes(Object.values(gens).map(([prenom, role]) => ({prenom, role})));
const regler = (c, v) => g.executer('ecrireReglageApi_')({prenom: 'Kevin', role: 'kevin'}, c, v, '', 'test');
regler('acces.semaine_test', 'non'); regler('equipe.responsables', 'Marc');

let k = 0;
const lire = (qui, action, d) => g.appel(gens[qui][2], action, d || {});
const ecrire = (qui, action, d) => g.appel(gens[qui][2], action, {...d, _ecriture: true, _id: 'DR' + (++k) + 'xxxxxxxx'});
const jour = new Date().toISOString().slice(0, 10);

for (const qui of ['kevin', 'responsable', 'salarié', 'chauffeur']) { const r = lire(qui, 'historique.jour', {du: jour, au: jour}); ok(r.ok === true, 'historique.jour permis : ' + qui, r.erreur); }
let r = lire('nutritionniste', 'historique.jour', {du: jour, au: jour}); ok(r.ok === false, 'historique.jour refusé : nutritionniste', r);

ok(lire('kevin', 'historique.trous').ok === true, 'témoin : historique.trous marche pour Kevin');
ok(lire('kevin', 'bilan.semaine').ok === true, 'témoin : bilan.semaine marche pour Kevin', lire('kevin', 'bilan.semaine').erreur);
ok(lire('kevin', 'rationref.etat', {lot: 'VL_BREHAND'}).ok === true, 'témoin : rationref.etat marche pour Kevin', lire('kevin', 'rationref.etat', {lot: 'VL_BREHAND'}).erreur);
for (const qui of ['salarié', 'chauffeur', 'nutritionniste']) {
  for (const [action, d] of [['historique.trous', {}], ['bilan.semaine', {}], ['rationref.etat', {lot: 'VL_BREHAND'}]]) {
    const x = lire(qui, action, d); ok(x.ok === false, action + ' refusé : ' + qui, x);
  }
  const avant = (g.feuilles.Jours_sans || {d: []}).d.length;
  const y = ecrire(qui, 'historique.rien', {id: 'RIEN' + k + 'abcdef', date: jour, lot: 'VL_BREHAND', motif: 'essai'});
  ok(y.ok === false && (g.feuilles.Jours_sans || {d: []}).d.length === avant, 'historique.rien refusé, rien écrit : ' + qui, y);
}
console.log('\nhistorique_droits_gs_test : ' + n + ' OK, ' + ko + ' échec(s)');
process.exit(ko ? 1 : 0);
