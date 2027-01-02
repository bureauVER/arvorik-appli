/* Tests hors ligne du module Veaux v0.5 (modules/veaux.js) : jours de vie, plan lacté, totaux du taxi à lait, échéances,
   alertes de « Ma journée », règles des saisies (un veau par niche, photo obligatoire, réhydratant 3 jours au plus),
   consignes « à valider par le vétérinaire », mode démo. Données INVENTÉES (n° de veaux fictifs).
   node tests/veaux_niches_test.js */
'use strict';
const assert = require('assert');
const M = require('../modules/veaux.js'), C = M._calc;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const AUJ = '2026-12-06', nais = j => C.plusJours(AUJ, -(j - 1));      // naissance pour être à Jj aujourd'hui

/* ---------- 1. jours de vie (comme l'Excel : (date du jour − naissance) + 1) ---------- */
ok(C.joursDeVie('2026-12-02', AUJ) === 5, 'né le 02/12 → J5 le 06/12 (comme l\'Excel)');
ok(C.joursDeVie('2026-11-24', AUJ) === 13, 'né le 24/11 → J13');
ok(C.joursDeVie(AUJ, AUJ) === 1, 'né aujourd\'hui → J1');
ok(C.joursDeVie('2026-12-07', AUJ) === 0 && C.joursDeVie('', AUJ) === null && C.joursDeVie('2026-02-30', AUJ) === null, 'pas né / pas de date / date fausse');
ok(C.joursDeVie('2026-03-28', '2026-03-30') === 3 && C.joursDeVie('2026-10-24', '2026-10-26') === 3, 'passage à l\'heure d\'été / d\'hiver sans décalage');
ok(C.joursDeVie('2024-02-28', '2024-03-01') === 3, 'année bissextile');

/* ---------- 2. plan lacté de la demande (J1 à J100) ---------- */
const P = C.normaliserPlan(null);
const lait = j => C.laitDuVeau({numero: 'x', naissance: nais(j), statut: 'présent'}, P, AUJ);
const vu = j => { const l = lait(j); return [l.type, l.matin, l.soir, l.jour]; };
egal(vu(1), ['colostrum', 0, 0, 4], 'J1 : 4 L de colostrum (> 22 Brix)');
egal(vu(2), ['colostrum', 0, 0, 3], 'J2 : 3 L de colostrum de 1re ou 2e traite');
egal(vu(3), ['colostrum', 0, 0, 3], 'J3 : 3 L de colostrum > 15 Brix (la ligne J3 passe avant « J3 à J20 »)');
ok(/seau à tétine/.test(lait(3).texte), 'J3 : au seau à tétine');
egal(vu(4), ['ple', 3, 3, 0], 'J4 : 3 L PLE + additifs matin et soir');
egal(vu(20), ['ple', 3, 3, 0], 'J20 : 3 L');
egal(vu(21), ['ple', 3.5, 3.5, 0], 'J21 : 3,5 L');
egal(vu(27), ['ple', 3.5, 3.5, 0], 'J27 : 3,5 L');
egal(vu(28), ['entier', 4, 4, 0], 'J28 : 4 L lait entier + PLE');
egal(vu(35), ['entier', 4, 4, 0], 'J35 : 4 L');
egal(vu(36), ['entier', 5, 5, 0], 'J36 : 5 L');
egal(vu(50), ['entier', 5, 5, 0], 'J50 : 5 L');
egal(vu(51), ['appentis', 6, 0, 0], 'J51 : 6 L le matin uniquement (lait appentis)');
egal(vu(65), ['appentis', 6, 0, 0], 'J65 : 6 L le matin');
egal(vu(66), ['appentis', 4, 0, 0], 'J66 : appentis + 4 L le matin');
egal(vu(75), ['appentis', 4, 0, 0], 'J75');
egal(vu(76), ['appentis', 2, 0, 0], 'J76 : appentis + 2 L le matin');
egal(vu(99), ['appentis', 2, 0, 0], 'J99');
egal(vu(100), ['sevre', 0, 0, 0], 'J100 : sevrée');
egal(vu(130), ['sevre', 0, 0, 0], 'après J100 : sevrée');
ok(C.laitDuVeau({numero: 'x', naissance: '', statut: 'présent'}, P, AUJ).j === null, 'sans date de naissance : pas de lait calculé');
ok(C.laitDuVeau({numero: 'x', naissance: nais(40), statut: 'présent', sevrage: C.plusJours(AUJ, -1)}, P, AUJ).type === 'sevre', 'sevrage noté : plus de lait');
/* décalage (cases : l'Excel ajoute « +2 », « +6 »… aux jours de vie pour caler le lot) */
const d = C.laitDuVeau({numero: 'x', naissance: nais(27), statut: 'présent', decalage: '1'}, P, AUJ);
ok(d.j === 27 && d.jPlan === 28 && d.type === 'entier' && d.matin === 4, 'décalage +1 : J27 nourri comme J28');
/* contrôle du plan */
const v0 = C.verifierPlan(P);
ok(!v0.erreurs.length && v0.avertissements.length === 1 && /J3 est dans 2 lignes : la 1re compte \(Colostrum/.test(v0.avertissements[0]), 'plan de la demande : un seul avertissement (J3 dans 2 lignes)');
const trou = C.normaliserPlan({paliers: [{de: 1, a: 10, type: 'ple', litres: 3, moment: 'matin_soir'}, {de: 15, a: null, type: 'sevre', litres: 0, moment: 'aucun'}]});
ok(C.verifierPlan(trou).avertissements.some(x => /J11 à J14 : pas dans le plan/.test(x)), 'trou dans le plan signalé');
ok(C.verifierPlan(C.normaliserPlan({paliers: [{de: 10, a: 5, type: 'ple', litres: 3, moment: 'matin_soir'}]})).erreurs.length === 1, 'fin avant début : erreur');
ok(C.verifierPlan(C.normaliserPlan({paliers: [{de: 1, a: 5, type: 'ple', litres: 30, moment: 'matin_soir'}]})).erreurs.some(x => /trop/.test(x)), '30 L : erreur');
ok(C.normaliserPlan('{"paliers":[{"de":"1","a":"","type":"ple","litres":"2,5","moment":"matin"}]}').paliers[0].litres === 2.5, 'plan lu depuis le réglage (texte JSON, virgule)');
ok(C.normaliserPlan({calendrier: {bovigrip: {de: 12}}}).calendrier.bovigrip.a === 30, 'calendrier : une valeur changée, les autres gardées');

/* ---------- 3. totaux du taxi à lait : mêmes formules que l'Excel « Niches » ---------- */
/* âges INVENTÉS : 16 niches puis des cases (lait entier, appentis) */
const ages = [3, 5, 5, 5, 9, 9, 14, 14, 19, 19, 22, 22, 26, 1, 2, 2, 30, 30, 30, 40, 40, 47, 55, 55, 70, 80, 80];
const lot = ages.map((j, i) => ({numero: String(97000 + i), naissance: nais(j), statut: 'présent', emplacement: i < 16 ? String(i + 1) : 'Box'}));
/* plan actuel de l'Excel = plan de la demande SANS la ligne « J3 colostrum » (supprimée dans l'Excel le 22/12/2025) */
const planExcel = C.normaliserPlan({paliers: C.PLAN_DEFAUT.paliers.filter(x => !(x.de === 3 && x.type === 'colostrum'))});
const tE = C.totauxTaxi(lot, planExcel, AUJ);
/* à la main : PLE 10 × 3 + 3 × 3,5 = 40,5 ; entier 3 × 4 + 3 × 5 = 27 ; appentis (matin) 2 × 6 + 4 + 2 × 2 = 20 */
egal([tE.matin.ple, tE.matin.entier, tE.matin.appentis, tE.matin.total], [40.5, 27, 20, 87.5], 'formules de l\'Excel : matin = PLE + lait entier + lait appentis');
egal([tE.soir.ple, tE.soir.entier, tE.soir.appentis, tE.soir.total], [40.5, 27, 0, 67.5], 'formules de l\'Excel : soir = PLE + lait entier (pas d\'appentis le soir)');
egal(tE.colostrum, {veaux: 3, litres: 10}, 'colostrum à part (J1 4 L, 2 × J2 3 L) : pas au taxi');
const tD = C.totauxTaxi(lot, P, AUJ);
egal([tD.matin.total, tD.soir.total, tD.colostrum.veaux, tD.colostrum.litres], [84.5, 64.5, 4, 13], 'plan de la demande : le veau à J3 passe au colostrum');
ok(tD.nourris === 23 && !tD.horsPlan.length && !tD.sansDate.length, '23 veaux au taxi');
const avecSevre = lot.concat([{numero: '99998', naissance: nais(120), statut: 'présent'}, {numero: '99997', naissance: nais(50), statut: 'sorti'}, {numero: '99996', naissance: '', statut: 'présent'}]);
const tS = C.totauxTaxi(avecSevre, P, AUJ);
ok(tS.matin.total === 84.5 && tS.sansDate.join() === '99996', 'sevré, sorti, sans date : pas comptés (sans date signalé)');
const pG = C.normaliserPlan(Object.assign(C.PLAN_DEFAUT, {additifs_g_par_litre: 125}));
ok(C.totauxTaxi(lot, pG, AUJ).additifs.matin === Math.round(37.5 * 125), 'grammes d\'additifs = litres de PLE × g/L (réglage de Kevin)');
egal(C.totauxTaxi(lot, P, AUJ).additifs, null, 'additifs pas réglés : pas affichés');
/* réhydratant : le lait compte tant que la consigne de l'Excel n'est pas validée par le vétérinaire */
const rh = [{numero: '99100', naissance: nais(10), statut: 'présent', rehydDebut: AUJ, rehydFin: C.plusJours(AUJ, 2)}];
ok(C.totauxTaxi(rh, P, AUJ).matin.total === 3, 'réhydratant, consigne pas validée : le lait compte');
const tR = C.totauxTaxi(rh, P, AUJ, {rehydSansLait: true});
ok(tR.matin.total === 0 && tR.sansLait.join() === '99100', 'réhydratant, consigne validée par le vétérinaire : pas de lait au taxi');
const parP = C.totauxTaxi([{numero: 'a', naissance: nais(30), statut: 'présent', emplacement: 'Box 1'}, {numero: 'b', naissance: nais(40), statut: 'présent', emplacement: 'Box 1'}], P, AUJ).parPlace['Box 1'];
egal(parP, {matin: 9, soir: 9, veaux: 2}, 'litres par case (Box 1 : 4 + 5 L)');

/* ---------- 4. vaccins, écornage, sevrage, Baycox ---------- */
const ech = v => C.echeances(Object.assign({numero: 'e', statut: 'présent'}, v), P, AUJ).map(x => x.cle + ':' + x.etat);
egal(ech({naissance: nais(1)}), ['rispoval:a_faire'], 'J1 : Rispoval à faire');
egal(ech({naissance: nais(5)}), ['rispoval:retard'], 'J5 sans Rispoval : en retard');
egal(ech({naissance: nais(12), rispoval: nais(1)}), ['ecornage:a_faire'], 'J12 : écornage à faire');
egal(ech({naissance: nais(12), rispoval: nais(1), ecornageRmq: 'sans corne'}), [], 'sans corne : pas d\'écornage');
egal(ech({naissance: nais(16), rispoval: nais(1), ecornage: nais(12)}), ['bovigrip:a_faire'], 'J16 : Bovigrip à faire');
egal(ech({naissance: nais(31), rispoval: nais(1), ecornage: nais(12)}), ['bovigrip:retard'], 'J31 sans Bovigrip : en retard');
egal(ech({naissance: nais(45), rispoval: 'fait', ecornage: 'fait', bovigrip: C.plusJours(AUJ, -28)}), ['rappel:a_faire'], 'rappel Bovigrip 1 mois après (dans 2 jours, marge 3)');
egal(ech({naissance: nais(45), rispoval: 'fait', ecornage: 'fait', bovigrip: C.plusJours(AUJ, -40)}), ['rappel:retard'], 'rappel en retard');
egal(ech({naissance: nais(45), rispoval: 'fait', ecornage: 'fait', bovigrip: 'fait'}), [], 'Bovigrip « fait » sans date : rappel pas calculé');
egal(ech({naissance: nais(100), rispoval: 'fait', ecornage: 'fait', bovigrip: 'fait', rappel: 'fait'}), ['sevrage:a_faire'], 'J100 : sevrage à faire');
egal(ech({naissance: nais(110), rispoval: 'fait', ecornage: 'fait', bovigrip: 'fait', rappel: 'fait'}), ['sevrage:retard'], 'J110 : sevrage en retard');
egal(ech({naissance: nais(104), statut: 'sevré', sevrage: C.plusJours(AUJ, -2), rispoval: 'fait', ecornage: 'fait', bovigrip: 'fait', rappel: 'fait'}), ['baycox:a_faire'], 'Baycox 2 jours après le sevrage');
egal(ech({naissance: nais(104), statut: 'sevré', sevrage: C.plusJours(AUJ, -1), rispoval: 'fait', ecornage: 'fait', bovigrip: 'fait', rappel: 'fait'}), [], 'Baycox pas encore (1 jour après le sevrage)');

/* ---------- 5. alertes pour « Ma journée » ---------- */
const D = {allee: [{type: 'niche', nom: '1'}, {type: 'niche', nom: '2'}, {type: 'niche', nom: '3'}, {type: 'case', nom: 'Box 1'}], veaux: [
  {numero: '97001', emplacement: '1', naissance: nais(9), statut: 'présent', rispoval: 'fait', maladeDepuis: C.plusJours(AUJ, -1), signes: 'Diarrhée', revoirLe: AUJ, traitDebut: C.plusJours(AUJ, -1), traitFin: C.plusJours(AUJ, 2)},
  {numero: '97002', emplacement: '2', naissance: nais(9), statut: 'présent', rispoval: 'fait', maladeDepuis: C.plusJours(AUJ, -3), signes: 'Toux', revoirLe: C.plusJours(AUJ, -1)},
  {numero: '97003', emplacement: '3', naissance: nais(9), statut: 'présent', rispoval: 'fait', maladeDepuis: C.plusJours(AUJ, -3), signes: 'Toux', revoirLe: AUJ, dernierSuivi: 'pire le ' + AUJ + ' (Matteo)'},
  {numero: '97004', emplacement: 'Box 1', naissance: nais(16), statut: 'présent', rispoval: 'fait', ecornage: 'fait'},
  {numero: '97005', emplacement: 'Box 1', naissance: nais(17), statut: 'présent', rispoval: 'fait', ecornage: 'fait'},
  {numero: '97006', emplacement: '', naissance: nais(40), statut: 'sorti'}]};
const al = C.alertesDe(D, P, AUJ);
const vuA = al.map(a => a.couleur + ' ' + a.titre);
ok(vuA.includes('rouge Veau 97003 : pire au dernier contrôle'), 'pire : rouge');
ok(vuA.includes('orange Veau 97002 à revoir (depuis le 05/12)'), 'à revoir en retard : orange');
ok(vuA.includes("jaune Veau 97001 à revoir aujourd'hui"), 'à revoir aujourd\'hui : jaune');
ok(vuA.includes('bleu Veaux en traitement : 1'), 'traitement en cours : bleu');
const bov = al.find(a => /Bovigrip à faire : 2 veaux/.test(a.titre));
ok(bov && bov.couleur === 'jaune' && bov.texte === '97004 (Box 1), 97005 (Box 1)' && bov.lien === 'veaux', 'vaccins dus regroupés (2 veaux, Box 1)');
ok(al.every(a => a.module === 'veaux' && a.id.startsWith('veaux-') && ['urgent', 'retard', 'a_faire', 'en_cours'].includes(a.niveau)), 'forme des alertes (id, module, niveau)');
ok(al.find(a => /97001/.test(a.titre)).lien === 'veaux?veau=97001', 'lien vers la fiche du veau');
ok(!al.some(a => (a.animaux || []).includes('97006')), 'veau sorti : pas d\'alerte');
egal(C.etatVeau(D.veaux[2], P, AUJ).couleur, 'rouge', 'bord rouge : pire');
egal(C.etatVeau(D.veaux[1], P, AUJ).couleur, 'orange', 'bord orange : en retard');
egal(C.etatVeau(D.veaux[3], P, AUJ).couleur, 'jaune', 'bord jaune : à faire');

/* ---------- 6. allée, règles des saisies ---------- */
const A = C.alleeAvecVeaux({allee: [{type: 'niche', nom: '1'}, {type: 'repere', nom: 'Silo'}, {type: 'niche', nom: '2'}, {type: 'case', nom: 'Box 1'}],
  veaux: [{numero: 'a', emplacement: '2', statut: 'présent'}, {numero: 'b', emplacement: 'Box 1', statut: 'présent'}, {numero: 'c', emplacement: 'Box 1', statut: 'présent'}, {numero: 'd', emplacement: '', statut: 'présent'}, {numero: 'e', emplacement: '1', statut: 'sevré'}]});
egal(A.places.map(p => p.nom + ':' + (p.veaux ? p.veaux.map(v => v.numero).join('') : '-')), ['1:', 'Silo:-', '2:a', 'Box 1:bc'], 'allée d\'ouest en est avec les veaux (le sevré libère la niche)');
egal(A.aPlacer.map(v => v.numero), ['d'], 'à placer');
const la = C.lireAllee('1\n2\nrepère : Silo\n3 bis\ncase : Box 1\nn\'importe quoi');
egal(la.allee.map(x => x.type + ':' + x.nom), ['niche:1', 'niche:2', 'repere:Silo', 'niche:3 bis', 'case:Box 1'], 'éditeur d\'allée : lecture');
ok(la.erreurs.length === 1 && C.lireAllee('1\n1').erreurs.some(x => /double/.test(x)), 'éditeur d\'allée : ligne pas comprise, doublon');
ok(C.ecrireAllee(la.allee) === '1\n2\nrepère : Silo\n3 bis\ncase : Box 1', 'éditeur d\'allée : écriture');
const E = () => ({allee: [{type: 'niche', nom: '1'}, {type: 'niche', nom: '2'}, {type: 'case', nom: 'Box 1'}], veaux: [{numero: '97010', emplacement: '1', statut: 'présent', naissance: nais(10)}, {numero: '97011', emplacement: 'Box 1', statut: 'présent', naissance: nais(30)}], consignes: [{id: 'c1', texte: 'x', statut: 'à valider'}]});
let e = E();
assert.throws(() => C.appliquer(e, 'veau_ecrire', {numero: '97012', champs: {emplacement: '1', naissance: nais(2)}}, 'Kevin', AUJ), /un veau par niche/); n++;
C.appliquer(e, 'veau_ecrire', {numero: '97012', champs: {emplacement: 'Box 1', naissance: nais(2), robe: 'pie rouge'}}, 'Kevin', AUJ);
ok(e.veaux.length === 3 && e.veaux[2].robe === 'pie rouge', 'case : plusieurs veaux ; couleur de robe gardée');
assert.throws(() => C.appliquer(e, 'veau_ecrire', {numero: '97013', champs: {emplacement: 'Box 9'}}, 'Kevin', AUJ), /pas dans l'allée/); n++;
{ const e0 = E(), r0 = C.appliquer(e0, 'malade', {numero: '97010', signes: ['Diarrhée']}, 'Matteo', AUJ); ok(r0.photo === null && e0.veaux[0].maladeDepuis === AUJ && !e0.historique[0].photo, 'H-8 : la photo n\'est plus obligatoire'); }
assert.throws(() => C.appliquer(e, 'malade', {numero: '97010', signes: [], photo: {base64: 'AA=='}}, 'Matteo', AUJ), /au moins un signe/); n++;
const rM = C.appliquer(e, 'malade', {numero: '97010', signes: ['Diarrhée'], photo: {base64: 'AA=='}, photoLe: AUJ + ' 07:12', rehydratant: true, rehydJours: 3, traitDebut: AUJ, traitFin: C.plusJours(AUJ, 3)}, 'Matteo', AUJ);
ok(rM.photo.par === 'Matteo' && rM.photo.le === AUJ + ' 07:12' && e.historique[0].photoPar === 'Matteo', 'photo : qui l\'a prise et quand');
ok(e.veaux[0].rehydFin === C.plusJours(AUJ, 2) && e.veaux[0].revoirLe === C.plusJours(AUJ, 1), 'réhydratant 3 jours (du J au J+2), à revoir demain');
assert.throws(() => C.appliquer(e, 'malade', {numero: '97010', signes: ['Diarrhée'], photo: {base64: 'AA=='}, rehydratant: true, rehydJours: 4}, 'Matteo', AUJ), /3 jours maximum/); n++;
assert.throws(() => C.appliquer(e, 'rehydratant', {numero: '97010', debut: C.plusJours(AUJ, 1), jours: 3}, 'Matteo', AUJ), /3 jours maximum \(déjà commencé/); n++;
C.appliquer(e, 'suivi', {numero: '97010', resultat: 'pire'}, 'Elise', AUJ);
ok(/^pire le 2026-12-06 \(Elise\)/.test(e.veaux[0].dernierSuivi) && C.alertesDe(e, P, AUJ).some(a => a.couleur === 'rouge'), 'suivi « pire » → alerte rouge');
C.appliquer(e, 'traitement_fin', {numero: '97010', gueri: 'oui'}, 'Xavier', AUJ);
ok(!e.veaux[0].maladeDepuis && !e.veaux[0].rehydDebut && e.historique.filter(h => h.numero === '97010').map(h => h.evenement).join() === 'fin du traitement,suivi : pire,malade', 'fin du traitement : fiche remise à zéro, historique gardé');
C.appliquer(e, 'soin', {numero: '97010', type: 'sevrage', date: AUJ, liberer: true}, 'Xavier', AUJ);
ok(e.veaux[0].statut === 'sevré' && e.veaux[0].emplacement === '', 'sevrage : niche libérée');
C.appliquer(e, 'veau_ecrire', {numero: '97014', champs: {emplacement: '1', naissance: nais(1)}}, 'Kevin', AUJ);
ok(e.veaux.find(v => v.numero === '97014').emplacement === '1', 'niche libérée : un autre veau peut y aller');
assert.throws(() => C.appliquer(e, 'allee_ecrire', {allee: [{type: 'niche', nom: '2'}]}, 'Kevin', AUJ), /a encore le veau/); n++;
C.appliquer(e, 'consigne_valider', {id: 'c1', statut: 'validée', par: 'le vétérinaire', le: AUJ}, 'Kevin', AUJ);
ok(C.consigneValidee(e.consignes, 'c1') && e.consignes[0].enregistrePar === 'Kevin', 'consigne validée par le vétérinaire, enregistrée par Kevin');
assert.throws(() => C.appliquer(e, 'plan_ecrire', {plan: {paliers: [{de: 5, a: 2, type: 'ple', litres: 3, moment: 'matin'}]}}, 'Kevin', AUJ), /avant/); n++;

/* ---------- 7. mode démo : salarié / Kevin, aucune donnée réelle ---------- */
const dm = M.demo, ctxS = {utilisateur: {prenom: 'Matteo', role: 'chauffeur'}}, ctxK = {utilisateur: {prenom: 'Kevin', role: 'kevin'}}, ctxX = {utilisateur: {prenom: 'Xavier', role: 'salarie'}};
const nS = dm['veaux.niches']({}, ctxS), nK = dm['veaux.niches']({}, ctxK);
ok(nS.consignes.length === 0 && nK.consignes.length === 4 && dm['veaux.niches']({}, ctxX).consignes.length === 4, 'consignes à valider : Kevin et Xavier les voient, pas les salariés');
ok(nK.veaux.length >= 25 && nK.veaux.every(v => /^991\d\d$/.test(v.numero)), 'démo : veaux inventés (991xx, 5 chiffres)');
assert.throws(() => dm['veaux.plan_ecrire']({plan: C.PLAN_DEFAUT}, ctxS), /Réservé à Kevin/); n++;
assert.throws(() => dm['veaux.consigne_valider']({id: 'excel_J19', statut: 'validée'}, ctxX), /Réservé à Kevin/); n++;
dm['veaux.consigne_valider']({id: 'excel_J19', statut: 'validée', par: 'le vétérinaire', le: '2026-12-06'}, ctxK);
ok(dm['veaux.niches']({}, ctxS).consignes.map(c => c.id).join() === 'excel_J19', 'après validation : la consigne arrive aux salariés');
const DD = dm['veaux.niches']({}, ctxK), PD = C.normaliserPlan(DD.plan), tDemo = C.totauxTaxi(DD.veaux, PD, DD.aujourdhui);
ok(tDemo.matin.total > tDemo.soir.total && tDemo.colostrum.veaux >= 2, 'démo : taxi matin > soir, colostrum à part');
const alDemo = C.alertesDe(DD, PD, DD.aujourdhui);
['rouge', 'orange', 'jaune', 'bleu'].forEach(c => ok(alDemo.some(a => a.couleur === c), 'démo : une alerte ' + c));
assert.throws(() => dm['veaux.veau_ecrire']({numero: '99148', champs: {decalage: '3'}}, ctxS), /décalage/); n++;
ok(!JSON.stringify(nK).match(/€|prix|montant/i), 'aucun prix');
(async () => {
  const al2 = await M.alertes({api: (a, d) => Promise.resolve(dm[a](d, ctxK)), aujourdhui: AUJ, utilisateur: ctxK.utilisateur});
  ok(Array.isArray(al2) && al2.length >= 4, 'alertes(ctx) : liste pour « Ma journée »');
  const t = M.tuile({});
  ok(t.titre === 'Veaux' && /veaux · taxi/.test(t.sous) && t.etat === 'alerte' && +t.badge > 0, 'tuile : veaux, taxi, alerte');
  console.log('OK : ' + n + ' vérifications (module Veaux v0.5 : niches, plan lacté, taxi, alertes).');
})().catch(e => { console.error(e); process.exit(1); });
