/* v0.6.4 – analyses de matière sèche pas lues : la ration est calculée quand même, mais le serveur le DIT (champ ms_alerte du plan, de
   « jour » et de l'écran « Ration »). Faux services Google, données INVENTÉES. Usage : node tests/ms_alerte_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const F = require('./faux_google');
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const egal = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' : ' + JSON.stringify(a) + ' au lieu de ' + JSON.stringify(b)));
/* horloge figée : la ration baisse avec l'heure. Autre heure : ARV_HEURE=2026-12-25T23:58:00 node tests/ms_alerte_gs_test.js */
const vm = require('vm'), VraieDate = Date, T0 = new VraieDate(process.env.ARV_HEURE || '2026-12-22T07:00:00').getTime();
function figer(V) { const D = function (...a) { return a.length ? new V(...a) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; }
Date = figer(VraieDate);   // eslint-disable-line no-global-assign
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', p2 = n => String(n).padStart(2, '0'), d0 = new Date(), AUJ = d0.getFullYear() + '-' + p2(d0.getMonth() + 1) + '-' + p2(d0.getDate());

/* maïs : 35 % dans la feuille, 30 % mesuré aujourd'hui dans l'appli */
function essai(casser, avant) {
  const g = F.creer(); g.G.Date = figer(vm.runInContext('Date', g.G)); g.charger(['Api', 'Refus', 'Melangeuse'].map(x => 'apps-script/' + x + '.gs'));
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'chauffeur', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa', role: 'chauffeur'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  const ss = g.G.SpreadsheetApp.create('Feuille'), o = require('./alim_feuille_fictive')(); g.props.MEL_SHEET_ID = ss.getId();
  Object.keys(o).forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? (n === 'Analyse MS' ? '01/12/2020' : v.__d.slice(11, 16)) : v))); });
  g.executer(`mel_ajouter_(MEL_MS, MEL_ENT_MS, {horodatage: new Date(), date: "'${AUJ}", heure: "'06:00", prenom: "Léa", code_ferme: "A902", fourrage: "Ensilage de maïs", ms_pct: 30})`);
  if (avant) avant(g);
  casser(ss.getSheetByName('Analyse MS'), ss);
  let ouvertures = 0; const s = g.G.SpreadsheetApp.openById; g.G.SpreadsheetApp.openById = id => { ouvertures++; return s(id); };
  const P = g.appel(L, 'melangeuse.plan'), n1 = ouvertures; g.appel(L, 'melangeuse.plan'); const n2 = ouvertures;
  return {g, P, cache: n2 === n1, J: g.appel(K, 'jour'), R: g.appel(K, 'ration.etat'), mais: ((P.tournees || []).find(t => /^VL/.test(t.id)) || {lignes: []}).lignes.filter(l => l.code === 'A902').map(l => l.cible)[0]};
}
const noms = (A, vl) => ((A || {}).aliments || []).filter(a => !vl || a.vl).map(a => a.nom + ' ' + a.ms_utilisee);

const sain = essai(() => {});
egal([sain.P.ok, sain.J.ok, sain.R.ok, sain.P.ms_alerte, sain.J.ms_alerte, sain.R.ms_alerte], [true, true, true, null, null, null], 'normale : null partout');
ok(sain.cache, 'normale : 2e plan lu dans le cache');

const CAS = {
  illisible: ['illisible', sh => { sh.getRange = () => { throw new Error('abîmé'); }; }, false],
  absente: ['absente', (sh, ss) => { const v = ss.getSheetByName; ss.getSheetByName = n => n === 'Analyse MS' ? null : v(n); }, true],
  vidée: ['vide', sh => { sh.d.length = 0; }, true],
  'sans aucune analyse': ['vide', sh => { sh.d.forEach(l => { if (l.length > 2) l[2] = ''; }); }, true],
  'plein de #REF!': ['erreurs', sh => { sh.d.forEach((l, i) => { sh.d[i] = Array(16).fill('#REF!'); }); }, true],
  '#REF! sous le titre': ['erreurs', sh => { sh.d.forEach((l, i) => { if (i) sh.d[i] = Array(16).fill('#REF!'); }); }, true]
};
Object.keys(CAS).forEach(n => {
  const [cause, casser, cache] = CAS[n], e = essai(casser), A = e.P.ms_alerte;
  egal([e.P.ok, (e.P.vl || {}).erreur, (A || {}).cause], [true, undefined, cause], `${n} : plan calculé, cause « ${cause} »`);
  egal(noms(A, true), ['Ensilage de maïs 35', "Ensilage d'herbe 30"], `${n} : fourrages touchés et MS utilisée`);
  ok(A && A.aliments.every(a => a.origine), `${n} : origine dite`);
  egal([e.J.ms_alerte, e.R.ms_alerte], [A, A], `${n} : même champ dans « jour » et sur l'écran « Ration »`);
  ok(e.mais < sain.mais * 0.9, `${n} : calcul inchangé, la mesure à 30 % ne sert pas (maïs ${e.mais} au lieu de ${sain.mais})`);
  egal(e.cache, cache, `${n} : cache comme avant (${cache ? 'gardé' : 'pas gardé'})`);
});

let e = essai(sh => { sh.d[1][1] = '#REF!'; });
egal([e.P.ms_alerte.cause, noms(e.P.ms_alerte)], ['erreurs', ['Ensilage de maïs 35']], 'une seule cellule en erreur : seulement cet aliment');
e = essai(sh => { sh.d[2][1] = '#N/A'; }); egal([noms(e.P.ms_alerte), e.mais], [["Ensilage d'herbe 30"], sain.mais], 'herbe en erreur : seulement l\'herbe, le maïs garde sa mesure');
e = essai(sh => { sh.d[1][15] = '#REF!'; }); egal(noms(e.P.ms_alerte), ['Ensilage de maïs 35'], 'code en erreur : l\'aliment est retrouvé par son nom');
e = essai(sh => { sh.d[2][0] = 'Silo inconnu'; sh.d[2][1] = '#REF!'; sh.d[2][15] = 'A999'; }); egal(e.P.ms_alerte, null, 'fourrage en erreur mais dans aucune ration : rien');
e = essai(sh => { sh.d[2][2] = ''; }); egal(e.P.ms_alerte, null, 'un fourrage sans analyse (silo fini) : rien, comme avant');
/* cache écrit par l'ancien serveur juste avant la mise en ligne : pas d'état, liste vide */
e = essai(sh => { sh.d.length = 0; }); const k = 'mel_feuille_v059', f = JSON.parse(e.g.cache[k]); delete f.analysesEtat; e.g.cache[k] = JSON.stringify(f);
egal(e.g.appel(L, 'melangeuse.plan').ms_alerte.cause, 'vide', 'cache d\'avant la mise en ligne : dit quand même');
/* l'avertissement ne peut pas bloquer le chargement */
e = essai(sh => { sh.d.length = 0; }, g => g.executer('mel_msRecentes_ = function () { return {}; }; mel_lignes_0 = mel_lignes_; mel_lignes_ = function (n, x) { if (n === MEL_MS && x === 300) throw new Error("panne"); return mel_lignes_0(n, x); }'));
egal([e.P.ok, e.P.ms_alerte], [true, {cause: 'vide', aliments: []}], 'panne pendant la recherche des aliments : plan rendu, avertissement gardé');

console.log(`ms_alerte_gs_test : ${nOk} OK, ${nKo} ECHEC`);
process.exit(nKo ? 1 : 0);
