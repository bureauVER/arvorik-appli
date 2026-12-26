/* SD-12 (serveur) : les n° des veaux qui n'ont pas bu reviennent au téléphone. node tests/sante1_veaux_sd12_gs_test.js */
'use strict';
const B = require('./sante1_veaux_gs_banc'), t = B.compteur(), U = {prenom: 'Elise', role: 'salarie'};
const s = B.creer({maintenant: '2026-12-25T07:10:00+01:00'});
const r = s.appel('buvee', U, {moment: 'matin', tous: 'non', pasBu: '99001,99002'});
const n = x => String((x || {}).pasBu || '').split(/\s*[,;]\s*/).join('|');
t.verif(n(r.buvees[0]) === '99001|99002' && r.buvees[0].par === 'Elise' && r.buvees[0].heure === '07:10', 'veaux.buvee : n°, qui, heure');
t.verif(n(s.appel('liste', U).buvees[0]) === '99001|99002', 'veaux.liste : n°');
t.verif(n((s.appel('niches', U).buvees || [])[0]) === '99001|99002', 'veaux.niches : n° (premier écran ouvert)');
const L = s.onglets['Veaux – buvées'].cells;
t.verif(!/^\d+,\d+$/.test(L[1][5]), 'jamais écrit « 99001,99002 » (Sheets en ferait un nombre à virgule)');
t.verif(L[0].length === 8 && L[1].length === 8, 'aucune colonne de plus');
s.heure('2026-12-26T06:00:00+01:00');
t.verif(s.appel('liste', U).buvees.length === 0, 'le lendemain : la buvée de la veille n\'est plus là');
const v = s.appel('buvee', U, {moment: 'soir', tous: 'non', pasBu: '99003', date: '2026-12-25'});
t.verif(v.buvees.length === 0 && L[2][1] === '2026-12-25', 'saisie d\'hier soir envoyée ce matin : rangée à hier');
s.appel('buvee', U, {moment: 'matin', tous: 'oui', date: '2027-01-30'});
t.verif(L[3][1] === '2026-12-26', 'date future refusée : jour du serveur');
t.fin('SD-12, Veaux.gs');
