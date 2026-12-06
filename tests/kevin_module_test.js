/* Test du module modules/kevin.js (node tests/kevin_module_test.js) : K1, aucun champ d'argent pour un nutritionniste,
   même si Kevin a tout coché et même si l'API en renvoyait par erreur. Aucun lien personnel dans le code (K4). Données inventées. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../modules/kevin.js'), 'utf8');
const c = {console, localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, document: {addEventListener() {}}, addEventListener() {}};
c.window = c; c.window.ARVORIK_CONFIG = {}; vm.createContext(c);
vm.runInContext(src, c);
const K = c.ARVORIK.modules.kevin, N = c.ARVORIK.modules.nutritionniste, T = K._test;
const cles = (o, out = []) => { if (Array.isArray(o)) o.forEach(x => cles(x, out)); else if (o && typeof o === 'object') Object.keys(o).forEach(k => { out.push(k); cles(o[k], out); }); return out; };
const ARGENT = /prix|mca|co[uû]t|eur|marge|montant|tarif|_ht$|ttc|tva/i;
let n = 0; const ok = (v, quoi) => { assert.ok(v, quoi); n++; };

T.demo.regler('nutritionniste', ['rations', 'mca', 'analyses', 'lait', 'prix']);   // Kevin a tout coché par erreur
const r = N.demo.resume();
ok(r.rations && r.analyses && r.lait, 'nutritionniste : rations + analyses + lait');
ok(!r.mca && !r.cout_lot && !r.propositions && !r.prix && !r.alertes, 'nutritionniste : pas de MCA, coûts, prix, alertes');
ok(cles(r).filter(k => ARGENT.test(k)).length === 0, 'nutritionniste : aucun champ d\'argent (' + cles(r).filter(k => ARGENT.test(k)) + ')');
ok(JSON.stringify(r.droits) === '["rations","analyses","lait"]', 'droits limités à rations, analyses, lait');
const sale = T.sansArgent({qui: {role: 'nutritionniste'}, lait: {lignes: [{mois: '2026-11', lait_livre_l: 1, mca_reelle_eur_1000l: 9}]}, prix: {lignes: [1]}, cout_lot: {}, note: 'payé 12,50 €'});   // faux prix : test du filtre
ok(cles(sale).filter(k => ARGENT.test(k)).length === 0 && /retiré/.test(sale.note) && sale.lait.lignes[0].lait_livre_l === 1, 'filet de sécurité : champs d\'argent retirés si l\'API en renvoyait');
const k = K.demo.resume();
ok(k.mca && k.mca.site_defaut === 'Ferme' && k.mca.lignes.some(l => 'mca_reelle_eur_1000l' in l) && k.alertes.jours === 30, 'Kevin : MCA (toute la ferme par défaut), alertes 30 j');
ok(K.reglages.mca_site.defaut === 'Ferme' && K.reglages.alertes_jours.defaut === 30, 'réglages K2 / K3');
ok(!/claude\.ai\/artifact|https:\/\/[^'"`\s]*\/(artifact|d)\//.test(src), 'aucun lien personnel dans le code (K4)');
/* v0.5 : pilotage : sites séparés (Bréhand, Plessala), MCA prix payé / prix de base constant côte à côte, coût alimentaire */
ok(k.mca.sites.includes('Bréhand') && k.mca.sites.includes('Plessala') && k.mca.lignes.some(l => l.site === 'Plessala' && 'cout_alim_eur_1000l' in l), 'v0.5 : MCA calculée séparément pour Bréhand et Plessala');
ok(/MCA prix payé/.test(src) && /MCA prix de base constant/.test(src) && /kevin-cote/.test(src), 'v0.5 : MCA prix payé et prix de base constant côte à côte');
ok(!/ctx\.api\(['"]kevin\.(mca|prix|cout)/.test(src), 'v0.5 : chiffres d\'argent seulement par l\'API Partie Kevin');
console.log('kevin_module_test : ' + n + ' tests OK');
