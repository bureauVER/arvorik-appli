/* Tests du module Stocks (node tests/stocks_test.js).
   1. Le moteur de calcul est identique dans modules/stocks.js et apps-script/Stocks.gs.
   2. Aucun prix ni symbole € dans le code du module.
   3. Le scénario démo donne les alertes attendues.
   4. Stocks.gs tourne sur une copie simulée de la base (Sheets, Drive) : lecture du fichier des livraisons
      (colonne de prix ignorée, ligne Belgique écartée), relevé, bon, réglages, Stocks_calcules. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const RAC = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(RAC, 'modules/stocks.js'), 'utf8');
const gs = fs.readFileSync(path.join(RAC, 'apps-script/Stocks.gs'), 'utf8');
let ok = 0; const t = (nom, f) => { f(); ok++; console.log('ok -', nom); };

const bloc = s => s.slice(s.indexOf('/* MOTEUR-DEBUT'), s.indexOf('/* MOTEUR-FIN */'));
t('moteur identique dans stocks.js et Stocks.gs', () => assert.strictEqual(bloc(js), bloc(gs)));
t('aucun symbole € ni montant dans le code', () => {
  for (const [n, s] of [['stocks.js', js], ['Stocks.gs', gs]]) {
    assert(!/€|\beur\/|prix_eur|montant_eur|MCA/.test(s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/interdit = \/.*\//, '')), n + ' contient un prix');
  }
});

/* --- 3. démo --- */
global.window = global; global.localStorage = {getItem() { return null; }, setItem() {}};
require(path.join(RAC, 'modules/stocks.js'));
const M = ARVORIK.modules.stocks;
t('contrat du module', () => {
  for (const k of ['titre', 'icone', 'groupe', 'roles', 'tuile', 'rendre', 'demo']) assert(M[k], k);
  assert(M.demo['stocks.etat'] && M.demo.etat && M.demo.releve && M.demo.bon && M.demo.couloir && M.demo.reglages);
});
const E = M.demo.etat();
const S = id => E.silos.find(s => s.id === id), C = id => E.couloirs.find(c => c.id === id);
t('démo : mercredi 09/12, relevés à faire', () => { assert.strictEqual(E.aujourdhui, '2026-12-09'); assert.strictEqual(E.mercredi, '2026-12-09'); assert.strictEqual(E.releveAFaire, 14, 'inventaire : 11 aliments (4 de plus) + 3 silos couloirs ouverts, même sans dimensions'); });
t('v0.4 : S1 silo 8 = 9 500 kg, S2 délais par fournisseur, silos n°2 et n°3 Plémy à saisir par Kevin (S3)', () => {
  const D = M.moteur.defauts;
  assert(D.silos.every(s => s.delai_livraison_j === null), 'délai propre à un silo inventé');
  assert.strictEqual(D.silos.find(s => s.id === 'silo8').capacite_kg, 9500);
  assert.deepStrictEqual(D.delais_fournisseurs, {'Le Gouessant': 2, 'Vitalac': 4});
  assert(D.couloirs.filter(c => c.saisie_kevin).map(c => c.id).join() === 'silo2,plemy3');
  for (const c of D.couloirs.filter(c => c.saisie_kevin)) for (const f of ['longueur_m', 'largeur_m', 'hauteur_m', 'densite_kg_ms_m3', 'ouverture']) assert.strictEqual(c[f], null, c.id + ' ' + f);
  const s4 = D.couloirs.find(c => c.id === 'silo4'), s2 = D.couloirs.find(c => c.id === 'silo2');
  assert.strictEqual(s4.longueur_m, 44); assert.strictEqual(s4.largeur_m, 9); assert.strictEqual(s4.recolte_estimee_t_ms, 292); assert.strictEqual(s4.ouverture, null);
  assert.strictEqual(s2.longueur_m, null); assert.strictEqual(s2.densite_kg_ms_m3, null);
  const e = M.moteur.calculer({}, {}, '2026-12-09');
  assert(e.couloirs.find(c => c.id === 'silo2').manque.includes('date d\'ouverture'));
});
t('démo : délais du fournisseur (Le Gouessant 2 j, Vitalac 4 j) ; kaolin sans fournisseur = délai inconnu', () => {
  assert.strictEqual(S('silo_prepa').delai_livraison_j, 2); assert.strictEqual(S('silo_prepa').delaiSource, 'fournisseur');
  assert.strictEqual(S('silo_prepa').commanderAvant, M.moteur.jour(S('silo_prepa').rupture, -2), 'v0.5 : commander avant = rupture − délai');
  assert.strictEqual(S('silo_atelier').delai_livraison_j, 4); assert.strictEqual(S('silo_atelier').commanderAvant, M.moteur.jour(S('silo_atelier').rupture, -4));
  assert.strictEqual(S('kaolin').delai_livraison_j, null);
  assert.strictEqual(S('silo8').niveau, 'ok'); assert.strictEqual(S('silo8').capacite_kg, 9500); assert(S('silo8').pctPlein > 0);
  assert.strictEqual(S('robots').stockCalcule, null);
  const R = M.moteur.fusionner({silos: [{id: 'silo_atelier', nom: 'M', codes: ['A083'], capacite_kg: null, fournisseur: 'Vitalac', delai_livraison_j: 1}]});
  assert.strictEqual(R.silos[0].capacite_kg, 3000, 'case vide = valeur par défaut'); assert.strictEqual(R.silos[0].delai_livraison_j, 1, 'délai du silo gardé');
});
t('démo : écart du silo n°4 > 20 %, silos fermés comptés, silo n°1 pas compté, herbe pas calculable', () => {
  assert(C('silo4').ecartPct > 20); assert(E.alertes.some(a => a.type === 'couloir'));
  const mais = E.report.find(r => r.type === 'maïs');
  assert.strictEqual(Math.round(mais.restantTms), Math.round(C('silo4').calc1 + 522));
  assert.strictEqual(mais.prochaineRecolte, '2027-09-25'); assert.strictEqual(mais.reportTms, Math.round((mais.restantTms - mais.consoJourTms * mais.joursAvantRecolte) * 10) / 10);
  assert.strictEqual(E.report.find(r => r.type === 'herbe').restantTms, null);
});
t('moteur S4 : stock de report = ce qui restera à la prochaine récolte (date réglable par fourrage)', () => {
  const R = {silos: [], couloirs: [{id: 'h', nom: 'H', codes: ['A127'], type: 'herbe', ouverture: '2026-09-01', ms_pct: 20, recolte_estimee_t_ms: 100, largeur_m: null}], recoltes: {herbe: '11-30'}};
  const cons = []; for (let n = 1; n <= 30; n++) cons.push({date: M.moteur.jour('2026-09-01', n), code: 'A127', kg: 4000});
  const e = M.moteur.calculer({consommations: cons}, R, '2026-10-01');   // reste 76 t MS, 0,8 t MS/j, 60 j jusqu'au 30/11 : 28 t MS de report
  assert.strictEqual(e.report[0].prochaineRecolte, '2026-11-30'); assert.strictEqual(e.report[0].reportTms, 28); assert(!e.report[0].alerte);
  R.recoltes.herbe = '2027-05-01';   // récolte lointaine : il manquera du fourrage
  const e2 = M.moteur.calculer({consommations: cons}, R, '2026-10-01');
  assert(e2.report[0].reportTms < 0 && e2.report[0].alerte && e2.report[0].videLe === '2027-01-04');
  assert(e2.alertes.some(a => a.type === 'report' && /il manquera/.test(a.texte) && a.niveau === 'urgent'));
  assert.strictEqual(M.moteur.prochaineRecolte('05-01', '2026-12-09'), '2027-05-01'); assert.strictEqual(M.moteur.prochaineRecolte('2026-05-01', '2026-12-09'), '2027-05-01');
  assert(!('mois' in e.report[0]), 'plus de calcul en mois');
});
t('v0.5 : orange quand il reste délai + 3 j, rouge quand il reste le délai (Le Gouessant 2 j, Vitalac 4 j)', () => {
  const auj0 = '2026-12-10', R = {silos: [{id: 'a', nom: 'A', codes: ['A1'], fournisseur: 'Le Gouessant'}, {id: 'b', nom: 'B', codes: ['B1'], fournisseur: 'Vitalac'}], couloirs: []};
  const cons = []; for (let n = -7; n <= -1; n++) { cons.push({date: M.moteur.jour(auj0, n), code: 'A1', kg: 100}); cons.push({date: M.moteur.jour(auj0, n), code: 'B1', kg: 100}); }
  const niveau = (code, kgStock) => { const e = M.moteur.calculer({consommations: cons, releves: [{id: code === 'A1' ? 'a' : 'b', date: auj0, kg: kgStock}]}, R, auj0); return e.silos.find(x => x.codes[0] === code).niveau; };
  assert.deepStrictEqual([niveau('A1', 600), niveau('A1', 500), niveau('A1', 300), niveau('A1', 200)], ['ok', 'a_commander', 'a_commander', 'urgent'], 'Le Gouessant : 5 j orange, 2 j rouge');
  assert.deepStrictEqual([niveau('B1', 800), niveau('B1', 700), niveau('B1', 500), niveau('B1', 400)], ['ok', 'a_commander', 'a_commander', 'urgent'], 'Vitalac : 7 j orange, 4 j rouge');
  const e = M.moteur.calculer({consommations: cons, releves: [{id: 'a', date: auj0, kg: 200}]}, R, auj0);
  assert(e.alertes.some(a => a.type === 'commande' && a.niveau === 'urgent' && /commander tout de suite/.test(a.texte)));
  const R2 = JSON.parse(JSON.stringify(R)); R2.delais_fournisseurs = {'Le Gouessant': 5};
  assert.strictEqual(M.moteur.calculer({consommations: cons, releves: [{id: 'a', date: auj0, kg: 500}]}, R2, auj0).silos[0].niveau, 'urgent', 'délai réglable (5 j)');
});
t('v0.5 : jours restants à la ration validée × effectif Horizon ; stock = relevé + livraisons − consommation réelle', () => {
  const auj0 = '2026-12-10', R = {silos: [{id: 'a', nom: 'A', codes: ['A1'], fournisseur: 'Le Gouessant'}], couloirs: []};
  const ration = {date: auj0, source: 'test', lots: {VL_BREHAND: {animaux: 100, aliments: {A1: 200}}, PREPA: {animaux: 10, aliments: {A1: 20}}, TAR_MAGUELO: {animaux: 30, aliments: {A1: 30}}}};
  const eff = {date: auj0, valeurs: {'Bréhand – Vache en lait': 150, 'Bréhand – Tarie': 20}};
  const P = M.moteur.prevoir(ration, eff, R);
  assert.strictEqual(P.lots.VL_BREHAND.animauxHorizon, 150); assert.strictEqual(P.lots.PREPA.animauxHorizon, 5, 'taries réparties au prorata de la ration');
  assert.strictEqual(P.parCode.A1, 300 + 10 + 15);
  assert(P.lots.VL_BREHAND.aVerifier, 'écart de 50 % signalé');
  const cons = []; for (let n = -7; n <= -1; n++) cons.push({date: M.moteur.jour(auj0, n), code: 'A1', kg: 100});
  const B = {consommations: cons.concat([{date: auj0, code: 'A1', kg: 90}]), releves: [{id: 'a', date: auj0, kg: 3250}], livraisons: [{date: auj0, code: 'A1', kg: 1000}], prevision: P,
    camions: [{cle: 'f:' + auj0 + '|A1|1000|', reponse: 'non', comptage: auj0 + ' ', quand: auj0 + ' 12:00:00'}]};   // 26/12 : camion du jour du comptage, sans heure → la personne a répondu « pas encore vidé »
  const s1 = M.moteur.calculer(B, R, auj0).silos[0];
  assert.strictEqual(s1.stockCalcule, 3250 + 1000 - 90, 'consommation réelle du jour (pesées) retirée');
  assert.deepStrictEqual([s1.consoSource, s1.consoJour, s1.consoReelle], ['ration', 325, 100]);
  assert.strictEqual(s1.joursRestants, Math.round(4160 / 325 * 10) / 10);
  const s2 = M.moteur.calculer(B, Object.assign({conso_source: 'reel'}, R), auj0).silos[0];
  assert.deepStrictEqual([s2.consoSource, s2.consoJour], ['reel', 100]);
  const s3 = M.moteur.calculer(Object.assign({}, B, {prevision: M.moteur.prevoir(ration, null, R)}), R, auj0).silos[0];
  assert.strictEqual(s3.consoJour, 250, 'sans export Horizon : effectif de la ration');
});
t('v0.5 : bon photographié compté tant que la livraison manque dans le fichier du soir (pas deux fois)', () => {
  const auj0 = '2026-12-10', R = {silos: [{id: 'a', nom: 'A', codes: ['A1'], fournisseur: 'Le Gouessant'}], couloirs: []};
  const base0 = {releves: [{id: 'a', date: '2026-12-08', kg: 1000}], bons: [{date: '2026-12-09', id: 'a', code: 'A1', kg: 5000}]};
  const s1 = M.moteur.calculer(base0, R, auj0).silos[0];
  assert.deepStrictEqual([s1.stockCalcule, s1.livreParBon], [6000, 5000]);
  const s2 = M.moteur.calculer(Object.assign({livraisons: [{date: '2026-12-09', code: 'A1', kg: 4980}]}, base0), R, auj0).silos[0];
  assert.deepStrictEqual([s2.stockCalcule, s2.livreParBon], [5980, 0], 'le fichier fait foi');
});
const asynchrones = [];
asynchrones.push((async () => {   // v0.5 : alertes(ctx) pour « Ma journée »
  const ctxDe = role => ({utilisateur: {prenom: role === 'kevin' ? 'Kevin' : 'Matteo', role}, demo: true, api: () => Promise.resolve(M.demo.etat()), messages: {envoyer() {}}});
  const k = await M.alertes(ctxDe('kevin')), sa = await M.alertes(ctxDe('salarie'));
  assert(k.length && k[0].niveau === 'rouge' && k.some(a => a.niveau === 'orange' && a.titre === 'Commande d\'aliment'), 'Kevin : rouge puis orange');
  assert(k.every(a => ['rouge', 'orange', 'jaune'].includes(a.niveau) && a.module === 'stocks' && a.lien && a.id && a.texte));
  assert.deepStrictEqual(sa.map(a => a.niveau + ' ' + a.titre), ['jaune Relevé des stocks'], 'salarié : seulement le relevé du mercredi');
  assert(!/€|prix/i.test(JSON.stringify(k.concat(sa))), 'aucun prix');
  ok++; console.log('ok - v0.5 : alertes(ctx) pour « Ma journée » : Kevin rouge/orange (commandes), salarié seulement le relevé, jamais de prix');
})());
t('démo : un bon conforme, un bon en écart', () => {
  assert.strictEqual(M.demo.bon({id: 'silo8', date: '2026-12-07', kg: 8010}).bon.comparaison.statut, 'conforme');
  const b = M.demo.bon({id: 'silo8', date: '2026-12-08', kg: 7200}).bon.comparaison;
  assert.strictEqual(b.statut, 'ecart'); assert.strictEqual(b.ecartKg, -800);
});
t('démo : relevé du jour = nouveau point de départ du calcul', () => {
  const r = M.demo.releve({id: 'silo_atelier', kg: 1500, photo: {base64: 'x'}});
  const s = r.silos.find(x => x.id === 'silo_atelier');
  assert.strictEqual(s.stockCalcule, 1500); assert.strictEqual(s.releveSemaine, true); assert(s.dernierReleve.ecartPct < 0);
});
t('moteur : livraison et consommation le jour du relevé comptent après le relevé', () => {
  const R = {silos: [{id: 'x', nom: 'X', codes: ['A1'], capacite_kg: 10000, delai_livraison_j: 2, conso: 'melangeuse'}], couloirs: []};
  const e = M.moteur.calculer({livraisons: [{date: '2026-12-02', code: 'A1', kg: 5000}], consommations: [{date: '2026-12-02', code: 'A1', kg: 100}, {date: '2026-12-03', code: 'A1', kg: 100}],
    releves: [{id: 'x', date: '2026-12-02', kg: 1000}]}, R, '2026-12-04');
  assert.strictEqual(e.silos[0].stockCalcule, 5800); assert.strictEqual(e.silos[0].consoJour, 100); assert.strictEqual(e.silos[0].niveau, 'ok');
});

/* --- 4. Stocks.gs sur une base simulée --- */
function feuille(nom, lignes) {
  const sh = {nom, d: lignes || [],
    getLastRow() { return this.d.length; }, getLastColumn() { return Math.max(0, ...this.d.map(r => r.length)); },
    getRange(r, c, nr = 1, nc = 1) { const s = this; return {
      getValues() { return Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, j) => ((s.d[r - 1 + i] || [])[c - 1 + j] ?? ''))); },
      setValues(v) { v.forEach((row, i) => { s.d[r - 1 + i] = s.d[r - 1 + i] || []; row.forEach((x, j) => { s.d[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      setFontWeight() { return this; }}; },
    getDataRange() { return this.getRange(1, 1, this.getLastRow(), this.getLastColumn()); },
    appendRow(r) { this.d.push(r.slice()); }, setFrozenRows() {}};
  return sh;
}
const auj = new Date().toISOString().slice(0, 10), J = n => M.moteur.jour(auj, n);
const feuilles = {};
const base = {getSheetByName: n => feuilles[n] || null, insertSheet: n => (feuilles[n] = feuille(n)), getSpreadsheetTimeZone: () => 'Etc/UTC'};
const conso = [['date', 'code_lot', 'code_ferme', 'aliment', 'kg_brut']];
for (let n = -30; n <= -1; n++) { conso.push([J(n), 'VL_BREHAND', 'A083', 'Minéral', 190]); conso.push([J(n), 'GEN_HANGAR', 'A083', 'Minéral', 10]); conso.push([J(n), 'VL_BREHAND', 'A027', 'Dual Soy', 750]); }
feuilles.Consommations_jour = feuille('Consommations_jour', conso);
const livFichier = feuille('Livraisons', [
  ['Date', 'code_ferme', 'Fournisseur', 'Produit', 'Quantité livrée', 'Unité', 'Prix € HT', 'N° bon', 'Source'],
  [J(-3), 'A083', 'Vitalac', 'VITACARTE OMEGA 1800', '2,95', 't', 999, 'V1', 'livré : Bréhand'],
  [J(-3), 'A027', 'Le Gouessant', 'DUAL SOY', 8000, 'kg', 999, 'B1', 'livré : Bréhand'],
  [J(-2), 'A027', 'Le Gouessant', 'DUAL SOY', 25000, 'kg', 999, 'B2', 'livré : Belgique – ferme du père'],
  [J(-1), 'P25', 'France Granulation', 'Farine de paille', 4, 'big bags', 999, 'G1', '']]);
const dossier = {getFiles() { const f = [{getName: () => J(-1) + " – Livraisons d’aliments (quantités) – v1", getLastUpdated: () => new Date(), getMimeType: () => 'application/vnd.google-apps.spreadsheet', getId: () => 'fichierLiv'}].concat(extraFichiers);
  return {hasNext: () => f.length > 0, next: () => f.shift()}; }};
const extraFichiers = [];   // v0.5 : exports Horizon ajoutés par un test
const crees = [];
const dossierPhotos = {getFoldersByName() { return {hasNext: () => false}; }, createFolder() { return dossierPhotos; }, createFile(b) { crees.push(b); return {getId: () => 'photo' + crees.length}; }};
const props = {};
const fmt = (d, tz, f) => { const p = x => String(x).padStart(2, '0'), I = {yyyy: d.getUTCFullYear(), MM: p(d.getUTCMonth() + 1), dd: p(d.getUTCDate()), HH: p(d.getUTCHours()), mm: p(d.getUTCMinutes()), ss: p(d.getUTCSeconds())};
  return f.replace(/yyyy|MM|dd|HH|mm|ss/g, k => I[k]); };
const ctxGs = vm.createContext({
  console, JSON, Math, Date, Number, String, Object, Array, isNaN, RegExp, Error,
  SpreadsheetApp: {getActive: () => base, openById: id => ({getSheets: () => [livFichier]})},
  DriveApp: {getFolderById: () => dossier, getFoldersByName: () => ({hasNext: () => true, next: () => dossier}), getRootFolder: () => dossierPhotos},
  MimeType: {GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet'},
  Utilities: {formatDate: fmt, parseCsv: (s, sep) => s.trim().split('\n').map(l => l.split(sep || ',')), newBlob: (b, t, n) => ({b, t, n}), base64Decode: s => Buffer.from(s, 'base64')},
  CacheService: {getScriptCache: () => ({get: () => null, put() {}})},
  PropertiesService: {getScriptProperties: () => ({getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }})},
  LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock() {}})}
});
vm.runInContext(require('./cases_api'), ctxGs);
vm.runInContext(gs, ctxGs, {filename: 'Stocks.gs'});
const G = f => vm.runInContext(f, ctxGs);
const u = {prenom: 'Matteo', role: 'salarie'}, kev = {prenom: 'Kevin', role: 'kevin'};
ctxGs.u = u; ctxGs.kev = kev;

t('Stocks.gs : livraisons lues par le nom des colonnes, prix ignoré, Belgique et big bags écartés', () => {
  const L = G('stocksLivraisons_()');
  assert.strictEqual(L.erreur, ''); assert.strictEqual(L.lignes.length, 2);
  assert.strictEqual(JSON.stringify(L.lignes.map(l => [l.code, l.kg])), JSON.stringify([['A083', 2950], ['A027', 8000]]));
  assert(!JSON.stringify(L).includes('999'), 'un prix a été lu');
});
t('Stocks.gs : état sans relevé = stock inconnu, Stocks_calcules écrit une fois par jour', () => {
  const e = G('mod_stocks_etat_(u, {})');
  const m = e.silos.find(s => s.id === 'silo_atelier');
  assert.strictEqual(m.stockCalcule, null); assert.strictEqual(Math.round(m.consoJour), 200);
  const n = feuilles.Stocks_calcules.d.length;
  G('mod_stocks_etat_(u, {})'); assert.strictEqual(feuilles.Stocks_calcules.d.length, n);
  assert.strictEqual(JSON.stringify(feuilles.Stocks_calcules.d[0]), JSON.stringify(['date', 'code_ferme', 'id_stock', 'stock_calcule_kg', 'releve_kg', 'ecart_kg', 'jours_restants', 'commander_avant_le', 'date_maj']));
});
t('Stocks.gs : relevé sans photo ni raison refusé ; avec photo enregistré dans Drive', () => {
  assert.throws(() => G("mod_stocks_releve_(u, {id: 'silo_atelier', kg: 1200})"), /photo/);
  const e = G("mod_stocks_releve_(u, {id: 'silo_atelier', valeur: 500, unite: 'kg', kg: 500, photo: {base64: 'aGVsbG8=', type: 'image/jpeg'}})");
  const m = e.silos.find(s => s.id === 'silo_atelier');
  assert.strictEqual(m.stockCalcule, 500); assert(m.niveau === 'urgent'); assert(!m.delaiInconnu); assert.strictEqual(m.delai_livraison_j, 4);
  assert.strictEqual(crees.length, 1); assert.strictEqual(feuilles.Stocks_releves.d[1][8], 'photo1');
  const der = feuilles.Stocks_calcules.d[feuilles.Stocks_calcules.d.length - 1];
  assert.strictEqual(der[2], 'silo_atelier'); assert.strictEqual(der[4], 500); assert(/^\d{4}-\d{2}-\d{2}$/.test(der[7]), 'commander avant le (délai Vitalac)'); assert(!JSON.stringify(feuilles.Stocks_calcules.d).includes('999'));
  assert(e.alertes.find(a => a.type === 'commande').nouvelle === true);
  assert(G('mod_stocks_etat_(u, {})').alertes.find(a => a.type === 'commande').nouvelle === false, 'alerte envoyée deux fois');
});
t('Stocks.gs : bon de livraison comparé à la livraison connue', () => {
  const e = G(`mod_stocks_bon_(u, {id: 'silo8', date: '${J(-3)}', valeur: 8, unite: 't', kg: 8000, raison: 'appareil en panne'})`);
  assert.strictEqual(e.bon.comparaison.statut, 'conforme');
  const e2 = G(`mod_stocks_bon_(u, {id: 'silo8', date: '${J(-3)}', kg: 7000, photo: {base64: 'aGVsbG8='}})`);
  assert.strictEqual(e2.bon.comparaison.statut, 'ecart'); assert.strictEqual(e2.bons.length, 2);
});
t('Stocks.gs : silo couloir relevé, réglages réservés à Kevin', () => {
  assert.throws(() => G("mod_stocks_couloir_(u, {id: 'silo4', longueurRestante: 30, photo: {base64: 'aGVsbG8='}})"), /hauteur/);
  assert.throws(() => G("mod_stocks_couloir_(u, {id: 'silo2', longueurRestante: 30, hauteurFront: 2, photo: {base64: 'aGVsbG8='}})"), /Réglages/);
  const e = G("mod_stocks_couloir_(u, {id: 'silo4', longueurRestante: 30, hauteurFront: 3, photo: {base64: 'aGVsbG8='}})");
  assert(e.couloirs.find(c => c.id === 'silo4').releve.tMs > 0);
  assert.throws(() => G('mod_stocks_reglages_(u, {reglages: {}})'), /Kevin/);
  const R = JSON.parse(JSON.stringify(M.moteur.defauts)); R.marge_jours = 5; R.silos[0].delai_livraison_j = 2;
  ctxGs.R = R;
  const e2 = G('mod_stocks_reglages_(kev, {reglages: R})');
  assert.strictEqual(e2.reglages.marge_jours, 5); assert.strictEqual(e2.reglages.silos[0].delai_livraison_j, 2); assert.strictEqual(e2.reglages.silos[1].delai_livraison_j, null);
  assert.strictEqual(e2.reglages.couloirs.find(c => c.id === 'silo3').ferme, true);
  R.delais_fournisseurs = {'Le Gouessant': 3, 'Vitalac': 4, '<b>x</b>': 'abc'}; R.recoltes = {'maïs': '10-01', herbe: 'demain'}; R.report_min_t_ms = 20;
  const e3 = G('mod_stocks_reglages_(kev, {reglages: R})');
  assert.strictEqual(e3.reglages.delais_fournisseurs['Le Gouessant'], 3); assert(!('<b>x</b>' in e3.reglages.delais_fournisseurs));
  assert.strictEqual(e3.reglages.recoltes['maïs'], '10-01'); assert.strictEqual(e3.reglages.recoltes.herbe, '05-01', 'date illisible : valeur proposée');
  assert.strictEqual(e3.reglages.report_min_t_ms, 20);
  assert.strictEqual(e3.silos.find(s => s.id === 'silo_prepa').delai_livraison_j, 3);
});
t('Stocks.gs v0.5 : effectifs lus dans le dernier export Horizon (CSV), prévision = ration validée × effectif', () => {
  /* colonnes exactes de l'export (Troupeau – Catégorie, tiret demi-cadratin), Totaux et Source ; la dernière ligne = aujourd'hui */
  const cats = ['Vache en lait', 'Tarie', 'Génisse', 'Veau', 'Mâle'], tete = ['Date'].concat(...['Bréhand', 'Plémy', 'Plessala', 'Total'].map(t => cats.map(c => t + ' – ' + c)), ['Source']);
  const ligne = (d, vl) => [d, vl, 30, 200, 40, 5, 0, 0, 0, 0, 0, 24, 0, 0, 0, 0, vl + 24, 30, 200, 40, 5, 'Horizon (export test)'].join(',');
  const csv = '\uFEFF' + tete.join(',') + '\n' + ligne(J(-2), 190) + '\n' + ligne(J(-1), 195) + '\n' + ligne(J(0), 200);
  extraFichiers.push({getName: () => J(-1) + ' – Effectifs par catégorie et troupeau, jour par jour (Horizon) – v1', getLastUpdated: () => new Date(), getMimeType: () => 'text/csv', getId: () => 'eff', getBlob: () => ({getDataAsString: () => csv})});
  const E1 = G('stocksEffectifsHorizon_()');
  assert.strictEqual(E1.erreur, ''); assert.strictEqual(E1.date, J(0), 'dernière ligne = aujourd\'hui');
  assert.strictEqual(E1.valeurs['Plessala – Vache en lait'], 24); assert(!('Source' in E1.valeurs), 'colonne Source ignorée');
  assert.strictEqual(E1.valeurs['Bréhand – Vache en lait'], 200);
  G(`mel_rationValidee_ = function () { return {date: '${J(0)}', source: 'ration validée (test)', lots: {VL_BREHAND: {animaux: 100, aliments: {A083: 100, A027: 500}}}}; }`);
  const e = G('mod_stocks_etat_(kev, {})');
  assert.strictEqual(e.prevision.lots.VL_BREHAND.animauxHorizon, 200);
  const m = e.silos.find(x => x.id === 'silo_atelier');
  assert.deepStrictEqual([m.consoSource, m.consoJour], ['ration', 200]);
  assert(e.effectifs && /Horizon/.test(e.effectifs.source));
  assert(!JSON.stringify(e).includes('999'), 'aucun prix');
});
t('Stocks.gs v0.5 : sans export des effectifs, inventaire Horizon (Etat de production)', () => {
  extraFichiers.length = 0;
  const inv = '"N° d\'animal";"Etat de production"\n"1";"En lactation"\n"2";"En lactation"\n"3";"Tarissement"\n"4";"Génisses"';
  extraFichiers.push({getName: () => '2026-12-03 – Inventaire (Horizon) – v1', getLastUpdated: () => new Date(), getMimeType: () => 'text/csv', getId: () => 'inv', getBlob: () => ({getDataAsString: () => inv})});
  const E2 = G('stocksEffectifsHorizon_()');
  assert.deepStrictEqual([E2.valeurs['Bréhand – Vache en lait'], E2.valeurs['Bréhand – Tarie'], E2.date], [2, 1, '2026-12-03']);
  assert(/inventaire/.test(E2.source));
  extraFichiers.length = 0;
  assert(/Effectifs Horizon/.test(G('stocksEffectifsHorizon_()').erreur));
});
/* --- refonte lot 1 : la matière sèche vient de l'écran Ration (contrat § (c)), plus du code (ordre P2-04) --- */
t('refonte : plus aucune MS de silo écrite dans le code (stocks.js et Stocks.gs)', () => {
  for (const c of M.moteur.defauts.couloirs) assert(c.ms_pct === null && !c.analyse_date, c.id + ' a encore une MS ou une date d\'analyse');
  for (const s of [js, gs]) assert(!/ms_pct: [0-9]/.test(bloc(s)), 'MS en dur dans le moteur');
});
t('refonte : silo contre atelier « minéral », A083 ; un code ajouté dans le réglage enregistré est pris', () => {
  const s = M.moteur.defauts.silos.find(x => x.id === 'silo_atelier');
  assert.strictEqual(s.nom, 'Silo contre atelier – minéral'); assert.deepStrictEqual(s.codes, ['A083']);
  const R = M.moteur.fusionner({silos: [{id: 'silo_atelier', nom: s.nom, codes: ['A083', 'A999']}]});
  assert.deepStrictEqual(R.silos.find(x => x.id === 'silo_atelier').codes, ['A083', 'A999']);
});
t('refonte : MS retenue (Aliments.gs) avant le vieux réglage ; sans Aliments.gs, comme avant', () => {
  const R = JSON.parse(JSON.stringify(M.moteur.defauts)), S4 = R.couloirs.find(c => c.id === 'silo4');
  S4.ms_pct = 40; props.STOCKS_REGLAGES = JSON.stringify(R);   // un vieux réglage, enregistré avant la refonte
  const lire = () => G('mod_stocks_etat_(kev, {})').reglages.couloirs.find(c => c.id === 'silo4');
  assert.strictEqual(lire().ms_pct, 40, 'sans Aliments.gs : le réglage enregistré');
  G("var appelsMs = []; aliments_ms_ = function (code, d) { appelsMs.push([code, d]); return code === 'A130' ? {ms: 34, source: 'nouvelle_analyse'} : {ms: null, source: ''}; }");
  const e = G('mod_stocks_etat_(kev, {})'), c = e.reglages.couloirs.find(x => x.id === 'silo4');
  assert.strictEqual(c.ms_pct, 34, 'MS retenue 34 avant le réglage 40');
  assert(G('appelsMs').some(x => x[0] === 'A130' && /^\d{4}-\d{2}-\d{2}$/.test(x[1])), 'aliments_ms_(code, date du jour)');
  G('aliments_ms_ = function () { return {ms: null, source: ""}; }');
  assert.strictEqual(lire().ms_pct, 40, 'rien trouvé : la valeur du réglage enregistré');
  G('aliments_ms_ = function () { return {ms: 34, source: "retenue"}; }');
  ctxGs.R = R; G('mod_stocks_reglages_(kev, {reglages: R})');
  assert.strictEqual(JSON.parse(props.STOCKS_REGLAGES).couloirs.find(x => x.id === 'silo4').ms_pct, 40, 'enregistrer les réglages n\'efface pas la MS déjà enregistrée');
  G('aliments_ms_ = undefined');
});
t('refonte : la MS retenue change les tonnes brutes du silo', () => {
  const calc = ms => M.moteur.calculer({}, {silos: [], couloirs: [{id: 'h', nom: 'H', codes: ['A999'], type: 'herbe', ouverture: '2026-09-01', ms_pct: ms, recolte_estimee_t_ms: 100}]}, '2026-09-01').couloirs[0];
  assert.notStrictEqual(JSON.stringify(calc(20)), JSON.stringify(calc(40)));
});
Promise.all(asynchrones).then(() => console.log(`\n${ok} tests OK`), e => { console.error(e); process.exitCode = 1; });
