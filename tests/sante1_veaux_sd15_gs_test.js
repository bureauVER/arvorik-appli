/* SD-15 (serveur et téléphone) : le réhydratant est daté du jour où on le note, pas du début du traitement. Données INVENTÉES.
   node tests/sante1_veaux_sd15_gs_test.js */
'use strict';
const B = require('./sante1_veaux_gs_banc'), t = B.compteur(), U = {prenom: 'Elise', role: 'salarie'};
const C = require('../modules/veaux.js')._calc, PH = {base64: 'AAAA', type: 'image/jpeg'};
const erreur = f => { try { f(); return ''; } catch (e) { return e.message; } };
const s = B.creer({maintenant: '2026-12-20T08:00:00+01:00'});
const m = (n, d) => s.appel('malade', U, Object.assign({numero: n, signes: ['Diarrhée'], photo: PH}, d));
['99001', '99002'].forEach(n => s.appel('veau_ecrire', U, {numero: n, champs: {naissance: '2026-12-15'}}));
m('99001', {traitDebut: '2026-12-20', traitFin: '2026-12-27'});
s.heure('2026-12-25T08:00:00+01:00');
/* traité depuis le 20/12, réhydratant noté le 25/12 */
let r = m('99001', {traitDebut: '2026-12-20', traitFin: '2026-12-27', rehydratant: true, rehydJours: 3}).veau;
t.verif(r.rehydDebut === '2026-12-25' && r.rehydFin === '2026-12-27', `serveur : du 25 au 27/12 (vu : ${r.rehydDebut} au ${r.rehydFin})`);
t.verif(r.traitDebut === '2026-12-20', 'serveur : le début du traitement ne bouge pas');
r = m('99002', {rehydratant: true, rehydJours: 2, rehydDebut: '2026-12-24'}).veau;
t.verif(r.rehydDebut === '2026-12-24', 'serveur : noté hier sans réseau, envoyé aujourd\'hui → daté d\'hier');
s.heure('2026-12-26T08:00:00+01:00');
const reste = () => s.appel('niches', U).veaux.find(v => v.numero === '99001').rehydFin;
t.verif(/3 jours maximum/.test(erreur(() => m('99001', {rehydratant: true, rehydJours: 3}))) && reste() === '2026-12-27', 'serveur : déjà commencé la veille → pas plus de 3 jours en tout');
/* même règle dans le téléphone */
const D = () => ({veaux: [{numero: '99001', statut: 'présent', traitDebut: '2026-12-20', traitFin: '2026-12-27'}], allee: []});
const d = {numero: '99001', signes: ['Diarrhée'], photo: PH, traitDebut: '2026-12-20', traitFin: '2026-12-27', rehydratant: true, rehydJours: 3};
const v = C.appliquer(D(), 'malade', d, 'Elise', '2026-12-25').veau;
t.verif(v.rehydDebut === '2026-12-25' && v.rehydFin === '2026-12-27' && C.rehydActif(v, '2026-12-25'), 'téléphone : du 25 au 27/12, en cours aujourd\'hui');
const E = D(); Object.assign(E.veaux[0], {rehydDebut: '2026-12-24', rehydFin: '2026-12-26'});
t.verif(/3 jours maximum/.test(erreur(() => C.appliquer(E, 'malade', d, 'Elise', '2026-12-25'))), 'téléphone : pas plus de 3 jours en tout');
t.fin('SD-15, réhydratant');
