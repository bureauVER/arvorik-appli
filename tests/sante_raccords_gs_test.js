/* APPLI-18, intégration santé : attendre (H-3), appeler (H-4), suivi (H-3) et cas (H-9), le VRAI code des quatre ensemble.
   Vaches, produits et chiffres INVENTÉS. Usage : node tests/sante_raccords_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), C = require('./sante2_commun');
const {ok, bloc, fin, J, K, X, E, vache} = C;
const la = f => fs.existsSync(path.join(C.F.RACINE, 'apps-script', f + '.gs'));
const plus = ['Pharmacie', 'SanteAttente', 'SanteSuivi', 'SanteAppel', 'SanteFaits', 'SanteCas'].filter(la).map(f => 'apps-script/' + f + '.gs');
const malade = (n, o = {}) => vache(n, Object.assign({niveau: 60, jours: 90, d: {lait: 12, rumination: 150, ingestion: 60, temp_lait_max: 40.2},
  v6: {gestante: false}, pourquoi: ['Chute de lait', 'Température du lait haute'], criteres: ['Attention santé']}, o));
function nouveau() {
  const g = C.monde('2026-12-22T08:00:00');
  g.charger(plus);
  g.net = () => Object.keys(g.cache).forEach(k => delete g.cache[k]);
  g.lignes = nom => (g.feuilles[nom] ? g.feuilles[nom].d.slice(1) : []).map(r => r.map(v => typeof v === 'string' ? v.replace(/^'/, '') : v));
  g.cas = n => { const H = g.executer('CAS_ENTETES'), l = g.lignes('Sante_cas').filter(r => String(r[2]) === n).pop(); return l ? Object.fromEntries(H.map((c, i) => [c, l[i]])) : null; };
  return g;
}

bloc('attendre, appeler, puis le cas', () => {
  const g = nouveau();
  g.liste([malade('9801'), malade('9802')]); g.net();
  let e = J(g.G.santeCasVeille_({}));
  ok(g.cas('9801') && g.cas('9802'), 'deux cas ouverts');
  g.heure('2026-12-22T09:00:00');
  let r = g.ecrire(E, 'sante.attendre', {id: 'at1', animal: '9801', categorie: 'vache', pourquoi: 'Cétose possible', revoir_le: '2026-12-23T08:00:00+01:00', geste: 'Mesurer le BHB', test: 'bhb',
    signes: ['couchée', 'ne mange plus'], case: 'A-3.2/01', diagnostic: 's1', propylene: null});
  ok(r.ok && r.enregistre, 'attente enregistrée ' + JSON.stringify(r).slice(0, 120));
  ok(g.lignes('Sante_attentes')[0][10] === 'couchée ; ne mange plus', 'signes en liste (H-2) gardés en texte');
  r = g.ecrire(E, 'sante.appel_ouvrir', {id: 'ap1', animal: '9802', categorie: 'vache', raison: 'Urgent : mammite', urgent: true, direct: false, carte: 'Z-01', diagnostic: 's2', fiche: 'fiche'});
  ok(r.ok && r.enregistre, 'appel enregistré');
  r = g.ecrire(E, 'sante.appel_avis', {appel: 'ap1', animal: '9802', avis: {par: 'veterinaire', brut: 'x', lignes: [{produit: 'Produit A', dose: 11, unite: 'mL', voie: 'muscle', jours: 3, prochaine: '2026-12-23', delai_lait_j: 6, delai_viande_j: 12}], consigne: ''}});
  ok(r.ok && r.manque.length === 0, 'avis complet enregistré');
  g.net(); g.heure('2026-12-22T11:00:00');
  e = J(g.G.santeCasVeille_(Object.assign({}, e, {t: 0})));
  ok(/^ATTENDRE : Cétose possible/.test(g.cas('9801')["Réponse de l'appli"]), 'le cas lit la mise en attente : ' + g.cas('9801')["Réponse de l'appli"]);
  ok(/^APPELER : Urgent : mammite/.test(g.cas('9802')["Réponse de l'appli"]), "le cas lit l'appel : " + g.cas('9802')["Réponse de l'appli"]);
  ok(/Produit A.*11 mL.*muscle/.test(g.cas('9802')['Avis du vétérinaire']), "le cas lit l'avis : " + g.cas('9802')['Avis du vétérinaire']);
  /* l'attente du lendemain, CMT ou BHB rendu comme H-2 l'écrit */
  g.net(); g.heure('2026-12-23T07:00:00');
  let d = g.appel(E, 'sante.attentes', {});
  ok(d.dues.length === 1 && d.dues[0].test === 'bhb' && d.dues[0].animal === '9801', 'due le lendemain matin');
  r = g.ecrire(E, 'sante.attente_faite', {id: 'at1', resultat: 'fait', valeur: 0.8});
  g.net(); d = g.appel(E, 'sante.attentes', {});
  ok(r.ok && d.dues.length === 0, 'BHB rendu : plus due');
  /* piqûre dite par le vétérinaire : à faire le 23, jamais comptée « déjà donnée » */
  ok(J(g.G.santeAppelsDus_()).some(x => x.animal === '9802'), 'piqûre de l\'avis due le 23');
  if (typeof g.G.santeDonnes_ === 'function') { const o = J(g.G.santeDonnes_()); ok(!Object.keys(o).some(k => (o[k].donnes || []).length), 'une piqûre à faire n\'est pas « déjà donnée »'); }
});

bloc('onglet Sante_suivi partagé', () => {
  const g = nouveau();
  g.liste([malade('9801')]); g.net();
  let r = g.ecrire(E, 'sante.suivi', {id: 'P1', animal: '9801', evenement: 'appel', heure_locale: '2026-12-22T08:05:00'});
  ok(r.ok && r.enregistre, 'ancien geste du passage : toujours écrit');
  const avant = g.lignes('Sante_suivi').length;
  r = g.appel(E, 'sante.suivi', {});
  ok(r.ok && Array.isArray(r.suivies) && Array.isArray(r.a_revoir), 'lecture du suivi par la même action');
  ok(g.lignes('Sante_suivi').length === avant && avant === 1, 'la lecture n\'écrit rien');
  g.net(); J(g.G.santeCasVeille_({}));
  const c = g.cas('9801');
  ok(c && c['Suite J+3'] === 'pas noté', 'un geste du passage n\'est pas pris pour un suivi');
});
bloc('un veau au même numéro qu\'une vache', () => {
  const g = C.monde('2026-12-22T08:00:00');
  g.charger(['Pharmacie', 'Sante6Noyau', 'Sante6'].map(f => 'apps-script/' + f + '.gs'));
  g.liste([vache('9801', {v6: {poids_kg: 711, gestante: true}})]);
  const de = c => J(g.G.sante6Animal_('9801', c));
  ok(de('vache').poids_kg === 711 && de('vache').trouve === true, 'la vache garde son poids');
  ok(de('').poids_kg === 711, 'sans catégorie : comme avant');
  const v = de('veau');
  ok(v.categorie === 'veau' && v.poids_kg === null && v.gestante === null && v.jours_lactation === null, 'le veau ne reçoit ni poids, ni gestation, ni lait de la vache ' + JSON.stringify(v).slice(0, 200));
});
fin('sante_raccords_gs_test');
