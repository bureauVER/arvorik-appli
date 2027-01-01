/* SD-11 (serveur) : veaux.niches donne le jour de la dernière fiche modifiée, veaux sortis compris. node tests/sante1_veaux_sd11_gs_test.js */
'use strict';
const B = require('./sante1_veaux_gs_banc'), t = B.compteur(), U = {prenom: 'Elise', role: 'salarie'};
const s = B.creer({maintenant: '2026-12-06T10:00:00+01:00'});
t.verif(!s.appel('niches', U).majLe, 'aucune fiche : pas de date');
s.appel('veau_ecrire', U, {numero: '99001', champs: {naissance: '2026-12-01'}});
s.appel('veau_ecrire', U, {numero: '99002', champs: {naissance: '2026-12-01'}});
s.heure('2026-12-25T10:00:00+01:00');
t.verif(s.appel('niches', U).majLe === '2026-12-06', 'fiches du 06/12 vues le 25/12 : majLe = 06/12');
s.appel('soin', U, {numero: '99002', type: 'sortie', motif: 'Vendu'});
const r = s.appel('niches', U);
t.verif(r.veaux.length === 1 && r.majLe === '2026-12-25', 'un veau sorti aujourd\'hui compte comme une mise à jour');
t.fin('SD-11, Veaux.gs');
