/* Inventaire V1 pharmacie, TÉLÉPHONE : calculs et droits, et mêmes règles que le serveur. Produits INVENTÉS.
   node tests/inv1_pharmacie_test.js */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), F = require('./faux_google');
global.self = global; global.localStorage = {getItem: () => null, setItem() {}, removeItem() {}};
require('../modules/sante.js'); require('../modules/pharmacie.js');
const M = self.ARVORIK.modules.pharmacie, O = M._outils, g = F.creer(); g.charger(['apps-script/Api.gs', 'apps-script/Sante.gs', 'apps-script/Pharmacie.gs']);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const src = fs.readFileSync(path.join(__dirname, '..', 'modules', 'pharmacie.js'), 'utf8'), fl = {unite: 'flacon', contenance: 100, unite_contenance: 'mL'};
ok(!/arvorik_sante_base|nomsSante|motMarque|lireContenance/.test(src), 'plus aucun lien avec l\'ancienne base santé, plus de nom ni de contenance tirés de l\'étiquette');
ok(O.erreurItem({nb: ''}, fl) && O.erreurItem({nb: '3 ou 4'}, fl) && O.erreurItem({nb: '-1'}, fl) && O.erreurItem({nb: '2,5', pct: 50}, fl) && O.erreurItem({nb: '1', pct: 50, ouvert: '2099-01-01'}, fl), 'vide, texte, négatif, double entamé, ouvert dans le futur : dit à l\'écran');
ok(!O.erreurItem({nb: '0'}, fl) && O.quantiteItem({nb: '0', pct: 50}, fl) === 0 && O.quantiteItem({nb: '2,5'}, fl) === 2.5, 'plus rien = 0 ; « 2,5 » n\'est jamais arrondi à 3');
ok(O.quantiteItem({nb: '2', pct: 50}, {unite: 'ml', contenance: 1, unite_contenance: 'L'}) === 1500 && O.quantiteItem({nb: '2', pct: 50}, {unite: 'seau', contenance: 10, unite_contenance: 'kg'}) === 1.5, 'flacon de 1 L compté en ml ; seau entamé');
ok(!O.estPerime('2026-12-25', '2026-12-25') && O.estPerime('2026-12-24', '2026-12-25') && !O.estPerime(''), 'périmé = la date est passée');
const t = O.totalGroupes([{quantite: 2.5}, {quantite: 2, perime: true}, {quantite: 1}]); ok(t.total === 3.5 && t.perimes === 2, 'périmés comptés à part');
const u = (prenom, role) => ({prenom, role: role || 'salarie'}), ctx = {reglage: (k, d) => d};
ok(O.estCompteur(ctx, u('Elise')) && O.estCompteur(ctx, u('Kérian')) && O.estCompteur(ctx, u('Xavier')) && O.estCompteur(ctx, u('Kevin', 'kevin')) && !O.estCompteur(ctx, u('Matteo')) && !O.estCompteur(ctx, u('')) && !O.estValideur(ctx, u('Elise')), 'Elise, Kerian, Xavier et Kevin comptent ; Matteo non ; Elise ne commande pas');
ok(M.saisies({...ctx, utilisateur: u('Elise')}).length === 2 && M.saisies({...ctx, utilisateur: u('Matteo')}).length === 1, '« + » : inventaire et stock pour Elise');
let c = 0;
[fl, {unite: 'ml', contenance: 100, unite_contenance: 'ml'}, {unite: 'ml', contenance: 1, unite_contenance: 'L'}, {unite: 'ml', contenance: '', unite_contenance: ''}, {unite: 'kg', contenance: 10, unite_contenance: 'kg'}, {unite: 'boîte', contenance: 20, unite_contenance: 'seringues'}, {unite: 'unité', contenance: '', unite_contenance: ''}]
  .forEach(p => [null, 0, 0.5, 1, 4, 5, 10, 100, 1000, 5000].forEach(k => [0, 0.5, 1, 3, 4, 5, 6, 8, 12, 90, 200, 1500, 4000, 6000].forEach(q => { c++; assert.strictEqual(O.grosEcart(q, k, p), g.G.pharmaGrosEcart_(q, k, p), JSON.stringify([p, k, q])); })));
ok(c === 980, 'gros écart : téléphone et serveur d\'accord sur 980 cas');
ok(['flacon', 'seau', 'bolus', 'ml', 'kg', 'boîte', 'unité', 'UI', 'fût'].every(x => [0, 1, 1.5, 2, 5].every(k => O.pluriel(x, k) === g.G.pharmaPluriel_(x, k))) && O.pluriel('flacon', 5) === 'flacons' && O.pluriel('flacon', 1.5) === 'flacon' && O.pluriel('seau', 3) === 'seaux' && O.pluriel('ml', 40) === 'ml', 'pluriel : téléphone et serveur d\'accord');
ok(M.decrireSaisie('pharmacie.inventaire', {comptes: [{nom: 'Produit A', confirme: true, remarque: '3 flacons'}]}) === 'Inventaire : Produit A · 3 flacons', '« À corriger » dit de quel médicament il s\'agit');
console.log('OK : ' + n + ' vérifications (inventaire V1 pharmacie, téléphone).');
