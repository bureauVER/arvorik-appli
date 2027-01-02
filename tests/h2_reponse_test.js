/* H-2 : dates de « la revoir » et bandeau « Déjà donné ». node tests/h2_reponse_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const path = require('path');
const magasin = {};
global.localStorage = {getItem: k => magasin[k] || null, setItem: (k, v) => { magasin[k] = String(v); }, removeItem: k => { delete magasin[k]; }, key: i => Object.keys(magasin)[i], get length() { return Object.keys(magasin).length; }};
global.window = {ARVORIK: {modules: {sante: {reglages: {'sante.gestes.pause': {defaut: 'deja là'}}}}}};
global.self = global.window;
require(path.join(__dirname, '..', 'modules', 'sante_reponse.js'));
const R = window.ARVORIK.santeReponse;

let ok = 0, ko = 0;
const voir = (nom, eu, attendu) => { if (JSON.stringify(eu) === JSON.stringify(attendu)) ok++; else { ko++; console.log('ÉCHEC', nom, ': eu', JSON.stringify(eu), ', attendu', JSON.stringify(attendu)); } };
const d = (a, m, j, h, mi) => new Date(a, m - 1, j, h, mi || 0);
const court = x => x.getFullYear() + '-' + (x.getMonth() + 1) + '-' + x.getDate() + ' ' + x.getHours() + 'h' + x.getMinutes();
const rv = (m, h, test) => court(R.dateRevoir(m, h, test));
const dit = (m, h, test) => R.direRevoir(R.dateRevoir(m, h, test), m);

voir('matin + 24 h', rv(d(2027, 1, 2, 7, 10), 24), '2027-1-3 7h10');
voir('demain matin, le texte', dit(d(2027, 1, 2, 7, 10), 24).texte, 'demain matin, dim. 03/01');
voir('demain matin, la liste', dit(d(2027, 1, 2, 7, 10), 24).liste, 'de dimanche matin');
voir('après-midi : l\'heure est dite', dit(d(2027, 1, 2, 14), 24).texte, 'demain vers 14 h, dim. 03/01');
voir('soir : le lendemain matin', rv(d(2027, 1, 2, 21, 30), 24), '2027-1-4 8h0');
voir('cible en pleine nuit : 8 h ce matin-là', rv(d(2027, 1, 2, 2), 24), '2027-1-3 8h0');
voir('cible à 19 h 59 : gardée', rv(d(2027, 1, 2, 19, 59), 24), '2027-1-3 19h59');
voir('test : le lendemain matin', rv(d(2027, 1, 2, 16), 24, true), '2027-1-3 8h0');
voir('test avec peu d\'heures : jamais le jour même', rv(d(2027, 1, 2, 5), 2, true), '2027-1-3 8h0');
voir('changement de mois', rv(d(2027, 1, 31, 9), 24, true), '2027-2-1 8h0');
voir('changement d\'année', dit(d(2026, 12, 31, 9), 24).texte, 'demain matin, ven. 01/01');
voir('passage à l\'heure d\'été (28/03/2027), test', rv(d(2027, 3, 27, 10), 24, true), '2027-3-28 8h0');
voir('heure d\'été : 24 h font 1 h de plus à la montre', rv(d(2027, 3, 27, 9), 24), '2027-3-28 10h0');
voir('heure d\'été : demain reste demain', dit(d(2027, 3, 27, 9), 24).court, 'demain');
voir('passage à l\'heure d\'hiver (31/10/2027), test', rv(d(2027, 10, 30, 10), 24, true), '2027-10-31 8h0');
voir('heure d\'hiver : 24 h font 1 h de moins', rv(d(2027, 10, 30, 10), 24), '2027-10-31 9h0');
voir('48 h : le jour écrit', dit(d(2027, 1, 2, 7), 48).texte, 'lun. 04/01 au matin');
voir('revoir_h absent : 24', rv(d(2027, 1, 2, 7), null), '2027-1-3 7h0');

voir('liste vide : rien', R.donnes([]), '');
voir('rien du tout', R.donnes(undefined), '');
const h = R.donnes([{produit: 'Produit Y', date: '2026-12-31'}, {produit: 'Produit Y', date: '2026-12-30'}], ['2026-01-05']);
voir('deux dates et l\'aimant', h.replace(/<[^>]+>/g, ''), 'Déjà donné : Produit Y le 30/12 et le 31/12 · aimant le 05/01/2026');
const six = R.donnes([1, 2, 3, 4, 5, 6].map(i => ({produit: 'Prod' + i, date: '2026-12-2' + i})));
voir('4 au plus, le reste derrière « Tout voir »', [six.split('<details>')[0].match(/Prod\d/g), six.split('<details>')[1].match(/Prod\d/g)], [['Prod6', 'Prod5', 'Prod4', 'Prod3'], ['Prod2', 'Prod1']]);
voir('texte dangereux échappé', R.donnes([{produit: '<img onerror=x>', date: '2026-12-30'}]).includes('<img'), false);

const regl = window.ARVORIK.modules.sante.reglages;
voir('réglage déjà déclaré : pas écrasé', regl['sante.gestes.pause'].defaut, 'deja là');
voir('réglages ajoutés', [regl['sante.gestes.pause_fin'].defaut, regl['sante.echantillon.pour'].defaut, regl['sante.attendre.revoir_h'].defaut], ['2027-01-16', '', 24]);

console.log(ok + ' OK, ' + ko + ' échec(s)');
process.exit(ko ? 1 : 0);
