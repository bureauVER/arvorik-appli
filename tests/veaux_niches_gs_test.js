/* Test hors ligne d'apps-script/Veaux.gs v0.5 (niches) : lecture de l'onglet « Niches » (FAUX classeur, n° et textes inventés),
   import initial (Excel en lecture seule, copie datée avant de remplacer), actions veaux.* avec de faux onglets.
   node tests/veaux_niches_gs_test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, egal = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };
const TZ = 'Europe/Paris';
/* date figée : « fait le 06/11 », sans année, vaut le dernier 06/11 passé ; l'attente « année d'aujourd'hui » devenait fausse au 1er janvier. */
const VraieDate = Date, T0 = new VraieDate('2026-12-06T12:00:00').getTime();
function figer(V) { const D = function (...a) { return a.length ? new V(...a) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; }
Date = figer(VraieDate);   // eslint-disable-line no-global-assign
const parts = d => Object.fromEntries(new Intl.DateTimeFormat('fr-FR', {timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}).formatToParts(d).map(p => [p.type, p.value]));
const formatDate = (d, tz, f) => { const p = parts(d); return f.replace(/'([^']*)'/g, (m, x) => '\u0001' + x + '\u0002').replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour === '24' ? '00' : p.hour).replace('mm', p.minute).replace(/\u0001([^\u0002]*)\u0002/g, '$1'); };
const AUJ = formatDate(new Date(), TZ, 'yyyy-MM-dd');
const jour = k => { const [a, m, j] = AUJ.split('-').map(Number); return new Date(a, m - 1, j - k, 12); };   // Date « il y a k jours » (comme getValues)
const iso = k => formatDate(jour(k), TZ, 'yyyy-MM-dd');

/* ---------- faux Sheets ---------- */
function fauxOnglet(nom, lignes) {
  const sh = {nom, cells: lignes || [], ecritures: 0,
    getName: () => sh.nom, setName: x => { if (onglets[sh.nom] === sh) { delete onglets[sh.nom]; onglets[x] = sh; } sh.nom = x; return sh; },
    getLastRow: () => sh.cells.length, getLastColumn: () => Math.max(0, ...sh.cells.map(r => r.length)),
    appendRow: r => { sh.ecritures++; sh.cells.push(r.slice()); },
    getRange: (r, c, nr, nc) => ({
      getValues: () => Array.from({length: nr || 1}, (_, i) => Array.from({length: nc || 1}, (_, j) => (sh.cells[r - 1 + i] || [])[c - 1 + j] ?? '')),
      getDisplayValues() { return this.getValues().map(l => l.map(x => String(x))); },
      setValues: v => { sh.ecritures++; v.forEach((l, i) => { sh.cells[r - 1 + i] = sh.cells[r - 1 + i] || []; l.forEach((x, j) => { sh.cells[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      setNumberFormat() { return this; }, setFontWeight() { return this; },
      clearContent: () => { sh.ecritures++; for (let i = 0; i < nr; i++) sh.cells[r - 1 + i] = (sh.cells[r - 1 + i] || []).map(() => ''); }
    }),
    copyTo: ss => { const c = fauxOnglet(sh.nom + ' copie', JSON.parse(JSON.stringify(sh.cells))); ss._ajout(c); return c; }
  };
  return sh;
}
const onglets = {}, journal = [], reglages = {}, fichiersDrive = [];
const ssBase = {getSpreadsheetTimeZone: () => TZ, getSheetByName: x => onglets[x] || null, _ajout: s => { onglets[s.nom] = s; },
  insertSheet: x => { onglets[x] = fauxOnglet(x); return onglets[x]; }};
/* le FAUX classeur « Veaux & cuve » (onglet Niches) : structure de l'Excel, numéros et textes INVENTÉS */
const L = () => new Array(30).fill('');
const ligne = (o) => { const r = L(); Object.keys(o).forEach(k => { r[+k] = o[k]; }); return r; };
const COL = {H: 7, I: 8, J: 9, K: 10, L: 11, M: 12, N: 13, O: 14, P: 15, Q: 16, T: 19, U: 20, V: 21, W: 22, X: 23, Y: 24, Z: 25, AA: 26, AB: 27, AC: 28, AD: 29};
const c = o => { const r = {}; Object.keys(o).forEach(k => { r[COL[k]] = o[k]; }); return ligne(r); };
const excel = [];
excel.push(ligne({1: 'Date du jour', 2: jour(0), 7: 'Plan modifié (texte inventé)'}));
for (let i = 1; i < 25; i++) excel.push(L());
excel[4] = ligne({0: 'Jours de vie', 1: 'Jours de vie', 2: 'Litrage', 3: 'PLE + additifs', 4: 'Lait entier + PLE', 5: 'Appentis'});
excel[8] = ligne({6: 'ligne pour le réhydratant si besoin'});
excel[18] = c({J: 'En cas de diarrhée (texte inventé) :', O: 'Litrage MATIN'});
excel[19] = c({J: 'Produit inventé 1 mL + 10 mL propylène (inventé)'});
excel[22] = c({J: 'PAROFOR : texte inventé', K: 'Surveiller'});
excel[23] = c({J: '3 jours de réhydratant max (inventé)', K: 'Traitements'});
excel[24] = c({N: 'Parfor J7-J9 (inventé)'});
excel.push(c({H: '1ère buvée ', I: 'Historique maladie', J: 'Traitements en cours', K: 'Réhydratant', M: 'Numéro', N: 'Veau', O: 'Litrage PLE + additifs', P: 'Litrage lait entier + PLE', Q: 'Lait appentis Matin',
  T: 'Jours de vie', U: 'Date de naissance', V: 'Race', W: 'Sexe', X: 'Date RISPOVAL', Y: 'Date Ecornage', Z: 'Rmq ecornage', AA: 'Date Bovigrip', AB: 'Rappel Bovigrip', AC: 'baycox 25 mL', AD: 'Date de sevrage'}));
const H0 = excel.length;   // 1re ligne de données
const formules = [];
const veau = (o, f) => { excel.push(c(o)); formules[excel.length - 1] = f || ''; };
veau({M: 1, N: 98001, U: jour(4), V: '66', W: 'F', H: 'KL 24 brix 4L vacciné', T: 5});
veau({M: 2, N: 98002, U: jour(9), V: 'BBB', W: 'M', K: 'X', X: jour(8)});
veau({M: 'SILO'});
excel.push(L());
veau({M: 3, N: 98003, U: jour(12), V: '66', W: 'f', J: 'jumeaux', K: 'F a vendre', L: 'seau'});
veau({M: 4, T: 0});
veau({M: 4, N: 98004, U: jour(20), V: '66', W: 'F', Y: 'sans corne'});
veau({M: 5, N: 98005, U: jour(40), V: 'INRA 95', W: 'M', Y: 'le 23/11/2026', AA: 'fait le 06/11', AB: 'le 17/11/20265'});
veau({M: 5, N: 98006, U: jour(30), V: '66', W: 'F'});
veau({M: 'FUMIERE'});
veau({M: 6, N: 98007, U: jour(130), V: '66', W: 'F'});
veau({L: 24, T: 0});
veau({M: 'BOX 1', N: 98010, U: jour(29), V: '66', W: 'F', L: 24}, '=IF(U70>0;($C$1-U70)+1;0)+2');
veau({N: 98011, U: jour(31), V: '66', W: 'F'}, '=IF(U71>0;($C$1-U71)+1;0)-1');
veau({N: 98012, U: jour(30), V: '66', W: 'F', Y: 'sans corne'});
excel.push(L());
veau({N: 98020, U: jour(14), V: '66', W: 'M'});
excel.push(L());
veau({N: 98030, U: jour(87), V: '66', W: 'F'});
veau({N: 98031, U: jour(88), V: '66', W: 'F'});
excel.push(L());
veau({N: 98040, U: jour(95), O: 'sevrée', V: '66', W: 'F'});
for (let i = 0; i < 16; i++) excel.push(L());
veau({N: 99999, U: jour(5)});
const F = excel.map((_, i) => { const r = L(); r[COL.T] = formules[i] || ''; return r; });
const source = fauxOnglet('Niches', excel);
const fonds = excel.map(() => L().map(() => '#ffffff'));
fonds[H0 + 4][COL.N] = '#ff00ff'; fonds[H0 + 1][COL.N] = '#FFFF00'; fonds[H0][COL.N] = '#ff0000';   // 98003 apprend à boire, 98002 à surveiller, 98001 en traitement
source.getDataRange = () => ({getValues: () => excel.map(r => r.slice()), getFormulas: () => F.map(r => r.slice()), getBackgrounds: () => fonds.map(r => r.slice())});
const props = {VEAUX_EXCEL_FICHIER: 'ID_FICTIF'};

const ctx = {
  console, Date, JSON, Math, Number, String, Object, Array, RegExp, isNaN, isFinite, Intl,
  Logger: {log: m => journal.push('LOG ' + m)},
  PropertiesService: {getScriptProperties: () => ({getProperty: k => props[k] || null})},
  SpreadsheetApp: {getActive: () => ssBase, openById: id => { assert.strictEqual(id, 'ID_FICTIF'); return {getSheetByName: x => x === 'Niches' ? source : null}; }},
  Utilities: {formatDate, newBlob: (b, t, nom) => ({nom, t}), base64Decode: s => s, getUuid: () => 'uuid'},
  DriveApp: {getFoldersByName: () => ({hasNext: () => false}), createFolder: nom => ({nom, createFile: b => { fichiersDrive.push(b.nom); return {getUrl: () => 'https://drive.exemple/' + b.nom}; }})},
  ongletApi_: (nom, ent) => { if (!onglets[nom]) { onglets[nom] = fauxOnglet(nom); onglets[nom].cells.push(ent.slice()); } return onglets[nom]; },
  verrouApi_: fn => fn(),
  reglageApi_: (k, d) => reglages[k] === undefined || reglages[k] === '' ? d : reglages[k],
  reglageEcrireApi_: (k, v) => { reglages[k] = typeof v === 'object' ? JSON.stringify(v) : String(v); return true; },
  kevinSeulApi_: u => { if (u.role !== 'kevin') throw new Error('Réservé à Kevin.'); },
  journalApi_: (u, a, d) => journal.push(a + ' : ' + d),
  reproAttendus_: () => []
};
vm.createContext(ctx);
vm.runInContext(require('./cases_api'), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Veaux.gs'), 'utf8'), ctx);
const G = (f, ...a) => JSON.parse(JSON.stringify(ctx[f](...a)));

/* ---------- 1. cellules de dates de l'Excel ---------- */
ok(G('veauxDateCellule_', 'le 23/11/2026', '2026-12-06') === '2026-11-23', '« le 23/11/2026 »');
ok(G('veauxDateCellule_', 'fait le 06/11', '2026-12-06') === '2026-11-06', '« fait le 06/11 » : année de la date du jour');
ok(G('veauxDateCellule_', 'fait le 20/12', '2026-12-06') === '2025-12-20', '« fait le 20/12 » en décembre : pas dans le futur → année d\'avant');
egal(G('veauxDateCellule_', 'le 17/11/20265', '2026-12-06'), {date: '2026-11-17', texte: 'le 17/11/20265'}, 'année fausse : date devinée ET signalée');
egal(G('veauxDateCellule_', 'sans corne', '2026-12-06'), {texte: 'sans corne'}, 'texte sans date');
ok(G('veauxDateCellule_', '/', '2026-12-06') === '' && G('veauxDateCellule_', '', '2026-12-06') === '' && G('veauxDateCellule_', 'fait', '2026-12-06') === 'fait', '« / », vide, « fait »');

/* ---------- 2. lecture de l'onglet Niches ---------- */
const lu = G('veauxNichesLire_', excel, F, AUJ, 120, fonds);
egal(lu.allee.map(x => x.type + ':' + x.nom), ['niche:1', 'niche:2', 'repere:Silo', 'niche:3', 'niche:4', 'niche:5', 'niche:5 bis', 'repere:Fumiere', 'niche:6', 'case:Box 1', 'case:Sans nom 1'],
  'allée d\'ouest en est : niches, repères, case BOX 1, groupe sans nom ; 2e veau sur la même niche → « 5 bis »');
const V = Object.fromEntries(lu.veaux.map(v => [v.numero, v]));
egal(Object.keys(V), ['98001', '98002', '98003', '98004', '98005', '98006', '98010', '98011', '98012', '98020', '98030', '98031'], 'veaux repris (98007 de 130 j et 98040 « sevrée » écartés ; rien après 15 lignes vides)');
ok(V['98001'].emplacement === '1' && V['98001'].naissance === iso(4) && V['98001'].sexe === 'Femelle' && V['98001'].race === '66', 'niche 1 : n°, naissance, sexe, race');
ok(V['98001'].colInitiales === 'KL' && V['98001'].colBrix === '24' && V['98001'].colLitres === '4' && V['98001'].colVaccine === 'oui', '1re buvée lue : initiales, Brix, litres, vacciné');
ok(V['98003'].attention === 'apprend à boire' && V['98002'].attention === 'à surveiller' && /case rouge/.test(V['98001']._notes), 'légende de couleurs de l\'Excel : apprend à boire, à surveiller, traitement');
ok(V['98002'].rispoval === iso(8) && V['98002'].sexe === 'Mâle', 'Rispoval (date de l\'Excel)');
ok(V['98003'].sexe === 'Femelle' && /jumeaux/.test(V['98003']._notes) && V['98003'].remarque === 'F a vendre · seau', 'notes de l\'Excel gardées (historique), remarques');
ok(V['98004'].emplacement === '4' && V['98004'].ecornageRmq === 'sans corne' && !V['98004'].ecornage, 'niche 4 en double (ligne vide ignorée) ; « sans corne »');
ok(V['98005'].ecornage === '2026-11-23' && V['98005'].bovigrip === AUJ.slice(0, 4) + '-11-06' && V['98005'].rappel === '2026-11-17', 'dates « le … », « fait le … »');
ok(V['98006'].emplacement === '5 bis', 'deux veaux sur la niche 5 : le 2e en « 5 bis »');
ok(V['98010'].emplacement === 'Box 1' && V['98010'].decalage === '2' && V['98011'].emplacement === 'Box 1' && V['98011'].decalage === '-1' && V['98012'].emplacement === 'Box 1', 'case BOX 1 : veaux en dessous jusqu\'à la ligne vide ; décalage lu dans la formule');
ok(V['98020'].emplacement === '' && V['98030'].emplacement === 'Sans nom 1' && V['98031'].emplacement === 'Sans nom 1', 'veau seul sans place → à placer ; groupe sans nom → case « Sans nom 1 »');
const R = lu.rapport.join('\n');
ok(/Niche 5 : deux veaux/.test(R) && /Veau 98020 .* « à placer »/.test(R) && /Sans nom 1/.test(R) && /année devinée/.test(R) && /98002 : réhydratant coché/.test(R) && /2 veau\(x\) de plus de 120 jours/.test(R), 'rapport : doublons, à placer, groupe sans nom, date douteuse, réhydratant X, veaux écartés');
egal(lu.consignes.map(x => x.cellule + ' ' + x.statut), ['J19 à valider', 'J23 à valider', 'J24 à valider', 'N25 à valider', 'formules des colonnes de litrage à valider'], 'consignes de soins de l\'Excel : toutes « à valider »');
ok(lu.consignes[0].texte === 'En cas de diarrhée (texte inventé) : Produit inventé 1 mL + 10 mL propylène (inventé)', 'consigne « … : » + ligne du dessous réunies');
ok(!lu.consignes.some(x => /ligne pour/.test(x.texte)), 'annotation du plan (« ligne pour le réhydratant ») pas prise pour une consigne');
assert.throws(() => ctx.veauxNichesLire_([['a', 'b']], [], AUJ, 120), /pas reconnu/); n++;

/* ---------- 3. import initial : Excel en lecture seule, refus si déjà fait, copie datée pour remplacer ---------- */
const msg = ctx.veauxImporterNiches();
ok(/7 niches, 2 cases, 12 veaux, 5 consigne\(s\) à valider par le vétérinaire/.test(msg), 'import : ' + msg.split('\n')[0]);
ok(source.ecritures === 0, 'l\'Excel n\'est jamais modifié (lecture seule)');
const fiche = onglets['Veaux – fiche'], allee = onglets['Veaux – allée'], histo = onglets['Veaux – historique'];
ok(allee.cells.length === 12 && allee.cells[1].join('|') === '1|niche|1|', 'onglet « Veaux – allée »');
ok(fiche.cells.length === 13 && fiche.cells[0][0] === 'N° veau' && fiche.cells[0].includes('Couleur de robe'), 'onglet « Veaux – fiche » (colonne Couleur de robe)');
ok(histo.cells.filter(r => r[5] === 'import Excel').length === 12 && histo.cells.some(r => /jumeaux/.test(r[6])), 'historique : une ligne « import Excel » par veau, notes gardées');
ok(JSON.parse(reglages['veaux.consignes_excel']).every(x => x.statut === 'à valider'), 'consignes rangées dans le réglage, « à valider »');
assert.throws(() => ctx.veauxImporterNiches(), /déjà dans la base/); n++;
ctx.veauxImporterNichesRemplacer();
ok(Object.keys(onglets).some(k => /^Veaux – fiche \(avant import \d{4}-\d{2}-\d{2} \d{2}h\d{2}\)$/.test(k)) && Object.keys(onglets).some(k => /^Veaux – allée \(avant import/.test(k)), 'remplacer : copie datée gardée (rien d\'effacé)');
ok(onglets['Veaux – fiche'].cells.filter(r => r[0]).length === 13, 'remplacer : même contenu, pas de doublon');

/* ---------- 4. actions ---------- */
const S = {prenom: 'Matteo', role: 'chauffeur'}, K = {prenom: 'Kevin', role: 'kevin'}, X = {prenom: 'Xavier', role: 'salarie'};
let r = G('mod_veaux_niches_', S, {});
ok(r.veaux.length === 12 && r.allee.length === 11 && r.consignes.length === 0 && r.responsable === false, 'veaux.niches (salarié) : aucune consigne pas validée');
ok(G('mod_veaux_niches_', X, {}).consignes.length === 5 && G('mod_veaux_niches_', K, {}).responsable === true, 'Xavier et Kevin voient les consignes à valider');
assert.throws(() => ctx.mod_veaux_veau_ecrire_(S, {numero: '98099', champs: {emplacement: '1', naissance: iso(1)}}), /un veau par niche/); n++;
r = G('mod_veaux_veau_ecrire_', S, {numero: '98099', champs: {emplacement: 'Box 1', naissance: iso(1), sexe: 'Mâle', robe: 'pie rouge'}, _id: 'a1'});
ok(r.veau.emplacement === 'Box 1' && r.veau.robe === 'pie rouge' && r.veau.creePar === 'Matteo', 'nouveau veau dans une case, couleur de robe');
assert.throws(() => ctx.mod_veaux_veau_ecrire_(S, {numero: '98099', champs: {decalage: '2'}}), /Kevin ou Xavier/); n++;
ok(G('mod_veaux_veau_ecrire_', X, {numero: '98099', champs: {decalage: '2'}}).veau.decalage === 2, 'décalage du plan : Xavier peut');
assert.throws(() => ctx.mod_veaux_veau_ecrire_(S, {numero: '98099', champs: {naissance: iso(-5)}}), /futur/); n++;
assert.throws(() => ctx.mod_veaux_malade_(S, {numero: '98001', signes: []}), /au moins un signe/); n++;   // H-8 : la photo n'est plus obligatoire (h8_veaux_gs_test)
r = G('mod_veaux_malade_', S, {numero: '98001', signes: ['Diarrhée'], photo: {base64: 'AAAA', type: 'image/jpeg'}, photoLe: AUJ + 'T06:41', observations: 'bouses jaunes',
  fiche: '', traitDebut: AUJ, traitFin: '', rehydratant: true, rehydJours: 3, _id: 'm1'});
ok(r.veau.maladeDepuis === AUJ && r.veau.rehydDebut === AUJ && r.veau.rehydFin === ctx.veauxPlusJours_(AUJ, 2) && r.photo.par === 'Matteo' && r.photo.le === AUJ + ' 06:41', 'malade : réhydratant 3 jours, photo de Matteo à 06:41');
const hm = onglets['Veaux – historique'].cells.slice(-1)[0];
ok(hm[5] === 'malade' && /^https:\/\/drive/.test(hm[7]) && hm[8] === 'Matteo' && hm[9] === AUJ + ' 06:41' && fichiersDrive.length === 1, 'historique : photo Drive, prise par, prise le');
assert.throws(() => ctx.mod_veaux_rehydratant_(S, {numero: '98001', debut: ctx.veauxPlusJours_(AUJ, 1), jours: 3}), /3 jours maximum/); n++;
assert.throws(() => ctx.mod_veaux_malade_(S, {numero: '98002', signes: ['Diarrhée'], photo: {base64: 'A'}, rehydratant: true, rehydJours: 5}), /3 jours maximum/); n++;
r = G('mod_veaux_suivi_', S, {numero: '98001', resultat: 'pire', raison: 'Urgence'});
ok(/^pire le /.test(r.veau.dernierSuivi) && r.veau.revoirLe === ctx.veauxPlusJours_(AUJ, 1), 'suivi pire : à revoir demain');
r = G('mod_veaux_traitement_fin_', X, {numero: '98001', gueri: 'oui'});
ok(!r.veau.maladeDepuis && !r.veau.rehydDebut, 'fin du traitement');
r = G('mod_veaux_veau_', S, {numero: '98001'});
egal(r.historique.map(h => h.evenement), ['fin du traitement', 'suivi : pire', 'malade', 'import Excel', 'import Excel'], 'historique complet du veau (le plus récent d\'abord ; 2 imports)');
r = G('mod_veaux_soin_', S, {numero: '98002', type: 'bovigrip', date: AUJ});
ok(r.veau.bovigrip === AUJ, 'Bovigrip noté');
r = G('mod_veaux_soin_', S, {numero: '98002', type: 'sevrage', date: AUJ, liberer: true});
ok(r.veau.statut === 'sevré' && r.veau.emplacement === '', 'sevrage : place libérée');
ok(G('mod_veaux_veau_ecrire_', S, {numero: '98100', champs: {emplacement: '2', naissance: iso(0)}}).veau.emplacement === '2', 'niche libérée réutilisée');
assert.throws(() => ctx.mod_veaux_soin_(S, {numero: '98100', type: 'sortie'}), /pourquoi/); n++;
r = G('mod_veaux_soin_', S, {numero: '98100', type: 'sortie', motif: 'Vendu'});
ok(r.veau.statut === 'sorti' && !G('mod_veaux_niches_', S, {}).veaux.some(v => v.numero === '98100'), 'sortie : n\'apparaît plus');
assert.throws(() => ctx.mod_veaux_plan_ecrire_(X, {plan: {paliers: [{de: 1, a: 2, type: 'ple', litres: 3, moment: 'matin_soir'}]}}), /Réservé à Kevin/); n++;
assert.throws(() => ctx.mod_veaux_plan_ecrire_(K, {plan: {paliers: [{de: 5, a: 2, type: 'ple', litres: 3, moment: 'matin_soir'}]}}), /fin avant/); n++;
r = G('mod_veaux_plan_ecrire_', K, {plan: {paliers: [{de: 1, a: 99, type: 'ple', litres: '3,5', moment: 'matin_soir'}, {de: 100, a: null, type: 'sevre', litres: 0, moment: 'aucun'}], additifs_g_par_litre: 125}});
ok(r.plan.paliers[0].litres === 3.5 && JSON.parse(reglages['veaux.plan_lacte']).modifie_par === 'Kevin' && G('mod_veaux_niches_', S, {}).plan.additifs_g_par_litre === 125, 'plan lacté de Kevin enregistré (réglage veaux.plan_lacte) et renvoyé à tous');
assert.throws(() => ctx.mod_veaux_consigne_valider_(X, {id: 'excel_J19', statut: 'validée'}), /Réservé à Kevin/); n++;
G('mod_veaux_consigne_valider_', K, {id: 'excel_J19', statut: 'validée', par: 'le vétérinaire', le: AUJ});
r = G('mod_veaux_niches_', S, {});
ok(r.consignes.length === 1 && r.consignes[0].id === 'excel_J19' && r.consignes[0].par === 'le vétérinaire', 'consigne validée par le vétérinaire (enregistrée par Kevin) : visible des salariés');
assert.throws(() => ctx.mod_veaux_allee_ecrire_(K, {allee: [{type: 'niche', nom: '1'}]}), /a encore le veau/); n++;
/* naissance (v0.4) avec boucle : la fiche du veau est créée « à placer » */
ctx.mod_veaux_naissance_(S, {mere: '90000', sexe: 'Femelle', date: AUJ, boucle: 'oui', numeroVeau: '98200', brix: 25, colostrumL: 4, photos: {}});
const v8200 = G('mod_veaux_niches_', S, {}).veaux.find(v => v.numero === '98200');
ok(v8200 && v8200.emplacement === '' && v8200.colBrix === '25' && v8200.colInitiales === 'M', 'naissance notée → fiche du veau « à placer » (Brix, initiales)');
ok(!JSON.stringify(onglets).match(/€|prix|montant/i), 'aucun prix');
console.log('OK : ' + n + ' vérifications (Veaux.gs v0.5 : import des niches, actions).');
