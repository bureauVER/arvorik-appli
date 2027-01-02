/* APPLI-18, tâche 25 : l'avis du vétérinaire compris sans IA (modules/sante_appel.js › lireAvis). Produits, doses et délais INVENTÉS.
   Règle : rien n'est deviné ; dans le doute la case reste vide (et s'affiche en rouge). Usage : node tests/h4_avis_test.js */
'use strict';
const S = require('../modules/sante_appel.js');
let ko = 0, n = 0;
const dire = (c, m) => { n++; if (!c) ko++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const P = [{nom: 'Produit A'}, {nom: 'Produit B'}, {nom: 'Produit C'}, {nom: 'Zorbamycine 100 mg/mL', noms_horizon: ['Zorbavet']}, {nom: 'Calmidol 20 mg/mL'},
  {nom: 'Longaline LA'}, {nom: 'Intramox seringue'}];
const AUJ = '2027-01-05T10:00:00';   // un mardi
const lire = t => S.lireAvis(t, P, AUJ);
/* vérifie les cases nommées de chaque ligne (et seulement elles) + le nombre de lignes */
function cas(texte, attendu, plus) {
  const a = lire(texte);
  const bon = a.lignes.length === attendu.length && attendu.every((x, i) => Object.keys(x).every(k => a.lignes[i][k] === x[k])) && (!plus || plus(a));
  dire(bon, '« ' + texte + ' »' + (bon ? '' : '  → ' + JSON.stringify(a.lignes) + ' revoir ' + a.revoir_le));
}
const VIDE = {dose: null, voie: '', jours: null, prochaine: '', delai_lait_j: null, delai_viande_j: null};
const avec = o => Object.assign({}, VIDE, o);

cas('Produit A, Produit B et Produit C', [avec({produit: 'Produit A'}), avec({produit: 'Produit B'}), avec({produit: 'Produit C'})],
  a => S.manque(a).filter(m => /la dose/.test(m)).length === 3 && S.manque(a).filter(m => /délai de lait/.test(m)).length === 3 && S.manque(a).filter(m => /délai de viande/.test(m)).length === 3);
cas('continuer Produit A et Produit B', [avec({produit: 'Produit A', continuer: true}), avec({produit: 'Produit B', continuer: true})]);
cas('Produit A 20 mL, Produit B 15 mL', [{produit: 'Produit A', dose: 20, unite: 'mL'}, {produit: 'Produit B', dose: 15, unite: 'mL'}]);
cas('20 mL de Produit A et 10 cc de Produit B', [{dose: 20, unite: 'mL', delai_lait_j: null}, {dose: 10, unite: 'mL', delai_lait_j: null}]);
cas('Produit A 40 mL dans le muscle pendant 3 jours, prochaine demain, lait 6 jours, viande 28 jours',
  [{dose: 40, unite: 'mL', voie: 'muscle', jours: 3, prochaine: '2027-01-06', delai_lait_j: 6, delai_viande_j: 28}], a => S.manque(a).length === 0);
cas('Produit A, pas de délai de lait, viande 20 jours', [{delai_lait_j: 0, delai_viande_j: 20}]);
cas('Produit A, pas de délai de lait ni de viande', [{delai_lait_j: 0, delai_viande_j: 0}]);
cas('Produit A, zéro jour de lait', [{delai_lait_j: 0, delai_viande_j: null}]);
cas('Produit A, 6 jours de lait et 28 jours de viande', [{delai_lait_j: 6, delai_viande_j: 28, jours: null}]);
cas('Produit A pendant 3 jours lait 72 heures', [{jours: 3, delai_lait_j: 3}]);
cas('Produit A, lait 6 traites', [{delai_lait_j: null}]);
cas('Produit A en veine 10 mL', [{voie: 'veine', dose: 10}]);
cas('une seringue de Intramox dans le quartier avant droit pendant trois jours', [{produit: 'Intramox seringue', dose: 1, unite: 'seringue', voie: 'quartier', jours: 3}],
  a => S.manque(a).some(m => /prochaine/.test(m)));
cas('Produit B deux piqûres de 20 sous la peau', [{dose: 40, points: 2, unite: '', voie: 'peau'}], a => S.manque(a).some(m => /unité/.test(m)));
cas('Produit A quarante millilitres un jour sur deux, prochaine dans 48 heures', [{dose: 40, unite: 'mL', tous_les_j: 2, prochaine: '2027-01-07', jours: null}]);
cas('Produit A par la bouche, à refaire mardi', [{voie: 'bouche', prochaine: '2027-01-12'}]);
cas('Zorbamicine 30 mL en une fois', [{produit: 'Zorbamycine 100 mg/mL', dose: 30, jours: 1}]);
cas('Zorbavet 30 cc', [{produit: 'Zorbamycine 100 mg/mL', dose: 30}]);
cas('Calmidol 2 mL pour 100 kilos', [{produit: 'Calmidol 20 mg/mL', dose: null}]);
cas('Machintol et Produit A, dans le muscle', [{produit: 'Machintol', produit_connu: false, voie: ''}, {produit: 'Produit A', voie: 'muscle'}]);
cas('Produit A et Produit B pendant 3 jours, lait 6 jours', [avec({jours: null}), avec({jours: null, delai_lait_j: null})]);
cas('Produit A 20 mL. Produit B 10 mL. Lait 6 jours.', [{dose: 20, delai_lait_j: null}, {dose: 10, delai_lait_j: null}]);
cas('Produit A lait 6 jours, ah non lait 4 jours', [{delai_lait_j: null}]);
cas('continuer Longaline et Calmidol, rappeler dans 48 heures', [avec({produit: 'Longaline LA'}), avec({produit: 'Calmidol 20 mg/mL'})], a => a.revoir_le === '2027-01-07' && /rappeler/.test(a.consigne));
cas('Elle a de la fièvre depuis 2 jours, surveillez la température et rappelez-moi demain si elle ne va pas mieux', [], a => a.revoir_le === '2027-01-06' && S.manque(a)[0] === 'Redemande les produits');
cas('Gardez le lait de côté, pas de déplacement ce soir, surveillez la température', []);
cas('Faut faire du Machintol, de la Trucamine et du Produit A', [{produit: 'Machintol', produit_connu: false}, {produit: 'Trucamine', produit_connu: false}, {produit: 'Produit A'}]);
cas('', [], a => a.brut === '' && S.manque(a).length === 1);
dire(S.manque({lignes: [], sans_produit: true}).length === 0, 'pas de produit à donner, coché : rien ne manque');
dire(S.manque({lignes: [{produit: 'Produit A', dose: 5, unite: 'mL', voie: 'muscle', jours: 1, delai_lait_j: null, delai_viande_j: 3, sans_lait: true}]}).length === 0, 'veau ou génisse : pas de délai de lait demandé');
console.log(`\n${n - ko} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
