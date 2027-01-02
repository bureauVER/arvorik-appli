/* H-8 (serveur) : veaux.malade_note, veau malade sans photo, « Il a bu », la liste ne rajeunit pas avec une note de maladie.
   N° INVENTÉS. node tests/h8_veaux_gs_test.js */
'use strict';
const B = require('./sante1_veaux_gs_banc'), t = B.compteur(), U = {prenom: 'Elise', role: 'salarie'};
const s = B.creer({maintenant: '2026-12-28T08:00:00+01:00'});
const histo = () => s.onglets['Veaux – historique'].cells;
const refuse = (f, p) => { try { s.appel(f, U, p); return ''; } catch (e) { return e.message; } };
s.appel('veau_ecrire', U, {numero: '99101', champs: {naissance: '2026-12-16'}});
const fiches = () => s.onglets['Veaux – fiche'].cells.length;
const n0 = fiches();
s.heure('2027-01-02T09:00:00+01:00');
t.verif(s.appel('niches', U).majLe === '2026-12-28', 'liste du 28/12');

/* veau de la liste, sans photo */
let r = s.appel('malade_note', U, {id: 'vn_1', numero: '99101', signes: ['Diarrhée'], observations: 'bouses liquides', age_j: 17});
t.verif(r.enregistre === true && r.dans_la_liste === true && r.veau.maladeDepuis === '2027-01-02' && r.veau.signes === 'Diarrhée', 'veau de la liste : fiche malade');
let h = histo().slice(-1)[0];
t.verif(h[5] === 'malade' && h[10] === 'vn_1' && h[7] === '' && !/pas dans la liste/.test(h[6]), 'une ligne « malade », Id = id, sans photo');
t.verif(s.appel('niches', U).majLe === '2026-12-28', 'une note de maladie ne rajeunit pas la liste');

/* veau absent : historique seulement, aucune fiche */
const avant = histo().length;
r = s.appel('malade_note', U, {id: 'vn_2', numero: 'mère 9801', signes: ['Nombril'], age_j: 4});
t.verif(r.enregistre === true && r.dans_la_liste === false && fiches() === n0, 'veau absent : aucune fiche créée');
h = histo().slice(-1)[0];
t.verif(histo().length === avant + 1 && h[3] === "'mère 9801" && /^Veau pas dans la liste/.test(h[6]) && /âge : 4 j/.test(h[6]), 'c\'est écrit : « Veau pas dans la liste », n° avec apostrophe');

/* deux fois le même id */
r = s.appel('malade_note', U, {id: 'vn_2', numero: 'mère 9801', signes: ['Nombril'], age_j: 4});
t.verif(r.enregistre === true && r.dans_la_liste === false && histo().length === avant + 1, 'même id deux fois : une seule ligne, même réponse');

/* texte qui commence par « = » */
s.appel('malade_note', U, {id: 'vn_3', numero: '99199', signes: ['=SOMME(A1)'], observations: '=IMPORTRANGE("x")'});
h = histo().slice(-1)[0];
s.appel('malade_note', U, {id: 'vn_4', numero: '99198', observations: '=1+1', signes: []});
t.verif(histo().slice(-2).every(l => l.every(c => typeof c !== 'string' || c.charAt(0) !== '=')), 'aucune formule dans la feuille');

t.verif(/au moins un signe/.test(refuse('malade_note', {id: 'x', numero: '99101'})), 'rien à noter : refusé');
t.verif(/N° du veau/.test(refuse('malade_note', {id: 'x', numero: '=A1', signes: ['Autre']})), 'numéro qui n\'en est pas un : refusé');

/* veaux.malade sans photo (ancien formulaire) */
r = s.appel('malade', U, {numero: '99101', signes: ['Fièvre'], _id: 'm1'});
t.verif(r.veau.signes === 'Fièvre' && r.photo === null, 'veaux.malade : la photo n\'est plus obligatoire');
s.appel('suivi', U, {numero: '99101', resultat: 'mieux'});
s.appel('traitement_fin', U, {numero: '99101'});
t.verif(s.appel('niches', U).majLe === '2026-12-28' && s.appel('niches', U).veaux[0].listeLe.slice(0, 10) === '2026-12-28', 'malade, suivi, fin : la liste reste du 28/12');
s.appel('soin', U, {numero: '99101', type: 'rispoval'});
t.verif(s.appel('niches', U).majLe === '2027-01-02', 'un soin de la liste : elle redevient à jour (comme avant)');

/* « n'a pas bu » puis « Il a bu » */
s.heure('2027-01-02T18:00:00+01:00');
s.appel('buvee', U, {moment: 'soir', tous: 'non', pasBu: '99101 ; 99102'});
s.heure('2027-01-03T06:00:00+01:00');
r = s.appel('liste', U);
t.verif(r.buvees.length === 0 && r.buveesHier.length === 1 && r.aBuPossible === true, 'le lendemain matin : la buvée d\'hier soir est encore donnée');
r = s.appel('buvee', U, {moment: 'soir', date: '2027-01-02', tous: 'a_bu', aBu: '99101'});
const bu = r.buveesHier.filter(x => x.tous === 'a_bu')[0];
t.verif(bu && bu.aBu === '99101', '« Il a bu » : noté sur la buvée d\'hier soir, ce veau seulement');
t.verif(s.onglets['Veaux – buvées'].cells.every(l => l.length === 8), 'aucune colonne de plus dans les buvées');
t.verif(/Quel veau/.test(refuse('buvee', {moment: 'soir', tous: 'a_bu'})), '« Il a bu » sans numéro : refusé');
t.fin('H-8, Veaux.gs');
