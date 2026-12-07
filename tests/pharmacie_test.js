/* Tests node du module pharmacie (téléphone) : contrat, droits, coûts calculés pour Kevin seul et jamais gardés,
   démo (produits INVENTÉS), alertes pour « Ma journée ». La partie serveur est testée dans tests/sante_gs_test.js.
   node tests/pharmacie_test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
global.self = global; global.window = global;
const store = {}; global.localStorage = {getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }};
require(path.join(__dirname, '..', 'modules', 'sante.js'));
require(path.join(__dirname, '..', 'modules', 'pharmacie.js'));
const M = self.ARVORIK.modules.pharmacie, O = M._outils;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

['titre', 'icone', 'groupe', 'roles', 'tuile', 'rendre', 'demo', 'alertes'].forEach(k => ok(M[k] !== undefined, 'contrat : ' + k));
ok(M.groupe === 'sante' && M.roles.join() === 'salarie,kevin', 'groupe santé, salariés et Kevin');
['etat', 'produit', 'inventaire', 'entree', 'commander', 'recu', 'signaler', 'decompter', 'consommation', 'alertes'].forEach(a => ok(typeof M.demo['pharmacie.' + a] === 'function', 'démo : ' + a));
const src = fs.readFileSync(path.join(__dirname, '..', 'modules', 'pharmacie.js'), 'utf8');
ok(!/\d+[,.]\d{2}\s*€/.test(src) && !/prix_eur_ht_unite:\s*\d/.test(src), 'aucun prix écrit dans le code (démo : prix calculés, marqués EXEMPLE)');
ok(!/\b(?=[\w-]*\d)(?=[\w-]*[a-z])(?=[\w-]*[A-Z])[\w-]{25,}\b/.test(src), 'aucun identifiant de fichier');
ok(!/LS\.ecrire\([^)]*couts|setItem\([^)]*couts|_ecriture[^}]*prix/.test(src), 'coûts jamais écrits sur le téléphone ni envoyés à la base');
ok(/cache: 'no-store'/.test(src) && /credentials: 'omit'/.test(src) && /visibilitychange/.test(src), 'Partie Kevin : no-store, sans cookie, effacé en arrière-plan');

const ctx = (prenom, role, r) => ({demo: true, utilisateur: {prenom, role}, reglage: (k, d) => ((r || {})[k] !== undefined ? r[k] : d), api: (a, d) => Promise.resolve(M.demo[a](d || {}, ctx(prenom, role, r)))});
ok(O.estValideur(ctx('Xavier', 'salarie'), {prenom: 'Xavier', role: 'salarie'}) && !O.estValideur(ctx('Elise', 'salarie'), {prenom: 'Elise', role: 'salarie'}), 'valideur = réglage sante.valideurs (Xavier par défaut)');

/* coûts : calcul pur */
const c = O.coutsPharmacie([{mois: '2026-11', produit: 'A (démo)', quantite: 3, unite: 'flacon'}, {mois: '2026-11', produit: 'B (démo)', quantite: 2, unite: 'bolus'}, {mois: '2026-12', produit: 'C (démo)', quantite: 1, unite: 'tube'}],
  [{produit: 'a (DÉMO)', unite: 'flacons', prix_eur_ht_unite: 10}, {produit: 'B (démo)', unite: 'boîte', prix_eur_ht_unite: 5}]);
ok(c.lignes[0].cout === 30 && c.totaux['2026-11'] === 30, 'coût = quantité × prix (nom sans accent ni casse, unité au pluriel)');
ok(c.lignes[1].cout === null && /prix par boîte/.test(c.lignes[1].note) && /pas de prix/.test(c.lignes[2].note), 'unités différentes ou pas de prix : pas de coût inventé');

(async () => {
  const cx = ctx('Xavier', 'salarie'), cm = ctx('Matteo', 'salarie');
  let e = await cx.api('pharmacie.etat');
  ok(e.valideur && e.commande.map(x => x.id).join() === 'PH003,PH001' || e.commande.map(x => x.id).sort().join() === 'PH001,PH003', 'valideur : liste de commande (épuisé + sous le seuil)');
  const em = await cm.api('pharmacie.etat');
  ok(!em.valideur && !em.commande && em.produits.length === 4, 'salarié : stock seulement');
  let al = await M.alertes(cx);
  ok(al.some(a => a.niveau === 'rouge' && /épuisé/.test(a.titre)) && al.some(a => a.niveau === 'orange') && al.some(a => a.id === 'pharma_inventaire'), 'alertes : épuisé (rouge), sous le seuil (orange), inventaire du mois');
  ok(al.every(a => a.module === 'pharmacie' && /^pharmacie\?/.test(a.lien)), 'forme des alertes');
  ok((await M.alertes(cm)).length === 0, 'pas d\'alerte pharmacie pour un salarié');
  await cx.api('pharmacie.commander', {lignes: [{id: 'PH003', quantite: 10}]});
  al = await M.alertes(cx);
  ok(al.find(a => a.id === 'pharma_rupture_PH003').niveau === 'bleu', 'commandé : bleu');
  let refus = 0; try { M.demo['pharmacie.inventaire']({comptes: [{id: 'PH001', quantite: 5}]}, cx); } catch (x) { refus++; }
  ok(refus === 1, 'inventaire sans photo ni raison : refusé');
  const inv = M.demo['pharmacie.inventaire']({photo: {base64: 'x'}, comptes: [{id: 'PH001', quantite: 5}]}, cx);
  ok(inv.ecarts.length === 1 && /calculé 3/.test(inv.ecarts[0]), 'inventaire : écart compté / calculé');
  ok(!(await M.alertes(cx)).some(a => a.id === 'pharma_inventaire'), 'inventaire du mois fait : plus d\'alerte');
  /* v0.5.6e : inventaire en photos */
  const sx = M.saisies(cx), sm = M.saisies(cm);
  ok(sx.length === 1 && sx[0].params.onglet === 'inventaire' && /photo/.test(sx[0].sous), '« + » du valideur : la pharmacie s\'ouvre sur l\'inventaire en photos');
  ok(sm.length === 1 && !sm[0].params, '« + » d\'un salarié : le stock (pas d\'inventaire)');
  const cands = [{nom: 'Tolfine', noms: ['Tolfine', 'TOLFINE 4%']}, {nom: 'Metacam 20 mg/ml', noms: ['Metacam 20 mg/ml']}, {nom: 'Pneumovac (démo)', noms: ['Pneumovac (démo)']}, {nom: 'Synulox', noms: ['Synulox']}];
  let g = O.devinerProduit('TOLF1NE 40 mg/ml\nSolution injectable pour bovins\n100 ml', cands);
  ok(g[0] && g[0].c.nom === 'Tolfine', 'nom lu avec une faute (TOLF1NE) : Tolfine proposé en premier');
  g = O.devinerProduit('meloxicam METACAM 20 mg/mL solution injectable 250 mL', cands);
  ok(g[0] && g[0].c.nom === 'Metacam 20 mg/ml', 'Metacam reconnu');
  g = O.devinerProduit('PNEUMOVAC suspension', cands);
  ok(g[0] && g[0].c.nom === 'Pneumovac (démo)' && g[0].score === 1, 'nom de démo reconnu (sans « (démo) »)');
  ok(O.devinerProduit('xx 12 zz', cands).length === 0, 'rien de lisible : aucune proposition');
  ok(O.motMarque('ZOETIS\nMETACAM 20 mg/ml\nSolution injectable pour bovins') === 'Metacam', 'pas dans la liste : la marque lue (Metacam) proposée comme nom');
  ok(O.motMarque('12 34 ml') === '', 'rien de lisible : pas de nom inventé');
  ok(O.lireContenance('TOLFINE 40 mg/ml 100 ml').v === 100, 'contenance : 100 ml (pas les 40 mg/ml)');
  ok(O.lireContenance('posologie 1 ml/20 kg - flacon de 250mL').v === 250, 'contenance : 250 ml (pas la posologie 1 ml/20 kg)');
  ok(O.lireContenance('50 cl').v === 500 && O.lireContenance('1 L').v === 1000, 'contenance : cl et litres convertis en ml');
  ok(O.lireContenance('sans chiffre') === null, 'contenance : rien de lu');
  const fl = {unite: 'flacon', contenance: 100, unite_contenance: 'ml'};
  ok(O.quantiteItem({nb: 3, pct: 50}, fl) === 2.5, '3 flacons dont 1 à moitié = 2,5 flacons');
  ok(O.quantiteItem({nb: 3, pct: null}, fl) === 3, '3 flacons pleins = 3');
  ok(Math.abs(O.quantiteItem({nb: 1, pct: 100 / 3}, fl) - 0.333) < 0.001, '1 flacon au tiers = 0,333');
  ok(O.quantiteItem({nb: 2, pct: 25, contenance: 250}, {unite: 'ml'}) === 312.5, 'produit compté en ml : (1 + ¼) × 250 ml = 312,5 ml');
  ok(O.quantiteItem({nb: 2, pct: 25}, {unite: 'ml'}) === null, 'produit en ml sans contenance : à compléter');
  ok(O.quantiteItem({nb: 6, pct: 50}, {unite: 'injecteur'}) === 6, 'injecteurs : pas de « flacon entamé »');
  ok(O.quantiteItem({nb: 2, pct: 50}, null) === 1.5, 'nouveau produit : compté en flacons');
  const inv2 = M.demo['pharmacie.inventaire']({raison: 'photos des médicaments (2)', comptes: [{nom: 'Tolfine', quantite: 2.5, contenance: 100, unite_contenance: 'ml'}, {id: 'PH002', quantite: 1, contenance: 100}, {nom: 'calcibol', quantite: 4}]}, cx);
  ok(inv2.crees.length === 1 && inv2.crees[0] === 'Tolfine', 'médicament pas dans la liste : ajouté (Tolfine)');
  const etat2 = await cx.api('pharmacie.etat', {});
  const tol = etat2.produits.find(p => p.nom === 'Tolfine');
  ok(tol && tol.stock === 2.5 && tol.unite === 'flacon' && tol.contenance === 100, 'Tolfine : 2,5 flacons de 100 ml');
  ok(etat2.produits.find(p => p.id === 'PH003').stock === 4, 'nom tapé en minuscules sans « (démo) » : retrouve Calcibol');
  const t = M.tuile({utilisateur: {prenom: 'Xavier', role: 'salarie'}});
  ok(t && t.titre === 'Pharmacie', 'tuile');
  console.log('OK : ' + n + ' vérifications (pharmacie, téléphone).');
})().catch(e => { console.error(e); process.exit(1); });
