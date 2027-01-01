process.env.TZ = 'Europe/Paris';
/* v0.6.1 (Kevin, 20/12/2026) – MÉLANGEUSE DE 10 T ET PAGE « AVANT LA MÉLANGEUSE ». Usage : node tests/melangeuse_avant_test.js
   A. Melangeuse.gs seul : 10 000 kg au plus par mélangeuse (défaut du réglage), 11 000 seulement après une erreur de chargement ;
      planificateur : mélangeuse de 10 t imposée, 2e mélangeuse le soir, kg donnés à la main (manque dit, pas de planning « tout plein »).
   B. Téléphone (modules/melangeuse.js) : recalculs de la page (vaches, heure, jusqu'à quand, heures, refus visés, prépa, nombre de
      mélangeuses), 2e mélangeuse après 10 t, plafond 11 000 kg seulement après un aliment trop chargé, saisie des heures au pavé numérique.
   C. Base dans un faux Google (feuille FICTIVE, horloge fixée au mardi 22/12/2026 7 h, Paris) : la base garde les choix de la page
      (VL_jour) et le planning les reprend ; même résultat que le téléphone ; 2e mélangeuse « matin » / « soir » choisie par Kevin
      seulement ; mélangeuse de 10 t ; calcul « jour » (v0.5.6) aussi à 10 000 kg au plus. Valeurs FICTIVES, aucune donnée de la ferme. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const racine = path.join(__dirname, '..');
let ok = 0; const vrai = (c, m) => { assert.ok(c, m); ok++; }, egal = (a, b, m) => { assert.strictEqual(a, b, m); ok++; }, proche = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, m + ' : ' + a + ' au lieu de ' + b); ok++; };
const H = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

/* ======================= A. Melangeuse.gs seul (fonctions pures) ======================= */
{
  const cA = {console, PropertiesService: {getScriptProperties: () => ({getProperty: () => null})}}; vm.createContext(cA);
  vm.runInContext(fs.readFileSync(path.join(racine, 'apps-script', 'Melangeuse.gs'), 'utf8'), cA, {filename: 'Melangeuse.gs'});
  const runA = code => JSON.parse(JSON.stringify(vm.runInContext(code, cA)));
  const caps = runA('mel_vlCaps_()');
  egal(caps.cap, 10000, 'défaut : 10 000 kg au plus par mélangeuse (avant 10 500)');
  egal(caps.capMax, 11000, 'défaut : 11 000 kg seulement après une erreur de chargement');
  const src = fs.readFileSync(path.join(racine, 'apps-script', 'Melangeuse.gs'), 'utf8');
  vrai(!/vl_max_kg", 10500|\|\| 10500/.test(src), 'plus de 10 500 en dur dans Melangeuse.gs');
  vrai(!/nb \* capMax|q1 > capMax/.test(src), 'calcul « jour » : plus de 11 000 kg dans le partage des mélangeuses');
  /* le cas du 12/12 (545 kg/h, lundi/mercredi/vendredi = 1 mélangeuse) à 10 000 kg : jamais plus, au moins 10 mélangeuses (7 × 13 080 ÷ 10 000) */
  const premix = [false, true, false, true, false, true, false, false, true];
  const jours = premix.map((p, d) => ({date: 'J' + d, premix: p, maxMel: 2, heures1: [H('09:30'), H('10:30'), H('11:30')], heures2: [H('09:30'), H('10:30')], prepaKg: d % 2 === 0 ? 498 : 0}));
  const plan = (o, jj) => runA(`mel_planifier_(${JSON.stringify(Object.assign({t0: H('07:00'), stock0: 4 * 545, C: 545, cap: 10000, compte: 7}, o, {jours: jj || jours}))})`);
  const r = plan({});
  vrai(r.ok && r.jours.every(j => j.mels.every(m => m <= 10000)), '10 000 kg au plus par mélangeuse dans le planning');
  vrai(r.nbSemaine >= 10, 'au moins 10 mélangeuses sur 7 jours à 10 000 kg : ' + r.nbSemaine);
  /* mélangeuse de 10 t imposée aujourd'hui (kgFixes [10 000]) : le planning dit s'il faut une 2e */
  const jDix = JSON.parse(JSON.stringify(jours)); jDix[0].kgFixes = [10000];
  const rDix = plan({}, jDix);
  egal(rDix.jours[0].mels[0], 10000, '10 t : la 1re mélangeuse fait 10 000 kg');
  vrai(rDix.jours[0].nb === 2 && rDix.jours[0].mels[1] > 0, 'il ne reste que 4 h à l\'auge : 2e mélangeuse aujourd\'hui (' + JSON.stringify(rDix.jours[0].mels) + ')');
  vrai(!rDix.avert.some(a => /Même avec 2|vide vers/.test(a)), '10 t : pas d\'auge vide, pas de planning « tout plein »');
  const jDix2 = JSON.parse(JSON.stringify(jours)); jDix2[0].kgFixes = [10000]; jDix2[0].prepaKg = 0;
  const rDix2 = plan({stock0: 14 * 545}, jDix2);
  vrai(rDix2.jours[0].nb === 1 && rDix2.jours[0].mels[0] === 10000, 'encore 14 h à l\'auge : 10 t suffisent, pas de 2e mélangeuse (' + JSON.stringify(rDix2.jours[0]) + ')');
  /* 2e mélangeuse le soir (choix de Kevin) */
  const jSoir = JSON.parse(JSON.stringify(jours)); jSoir[0].forceNb = 2; jSoir[0].soir = H('17:00');
  const rSoir = plan({}, jSoir);
  vrai(rSoir.jours[0].nb === 2 && rSoir.jours[0].soir === H('17:00') && rSoir.jours[0].mels.length === 2, '2e mélangeuse le soir à 17 h : ' + JSON.stringify(rSoir.jours[0]));
  vrai(rSoir.jours[0].heure < H('17:00') && rSoir.jours[0].mels.every(m => m <= 10000), 'la 1re le matin, chacune 10 000 kg au plus');
  /* kg donnés à la main (page « Avant ») trop petits : le manque est dit, pas de planning « tout plein » */
  const jMain = JSON.parse(JSON.stringify(jours)); jMain[0].kgFixes = [3000]; jMain[0].forceNb = 1; jMain[0].trouOk = true;
  const rMain = plan({}, jMain);
  egal(rMain.jours[0].mels[0], 3000, 'kg donnés à la main gardés');
  vrai(rMain.avert.some(a => /kg donnés à la main, l'auge sera vide vers/.test(a)) && !rMain.avert.some(a => /Même avec 2/.test(a)), 'manque dit : ' + rMain.avert.join(' | '));
}

/* ======================= B. Téléphone : calcul de la page « Avant la mélangeuse » ======================= */
{
  const cB = {window: {}, localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console}; cB.window = cB; vm.createContext(cB);
  vm.runInContext(fs.readFileSync(path.join(racine, 'modules', 'melangeuse.js'), 'utf8'), cB, {filename: 'melangeuse.js'});
  const M = cB.ARVORIK.modules.melangeuse, calc = e => JSON.parse(JSON.stringify(M.avantCalcul(e)));
  const R = M.reglages;
  egal(R['melangeuse.vl_max_kg'].defaut, 10000, 'réglage déclaré melangeuse.vl_max_kg = 10 000');
  egal(R['melangeuse.vl_max_ajuste_kg'].defaut, 11000, 'réglage déclaré melangeuse.vl_max_ajuste_kg = 11 000');   // décision 1 (28/12)
  const s = M.reglagesDe(null); egal(s.cap, 10000); egal(s.capMax, 11000);   // décision 1
  /* 200 vaches × 2,2 kg/VL/h × 1,03 = 453,2 kg/h ; 600 kg à l'auge à 7 h ; distribution 9 h 30 ; prépa 8 vaches × 25 kg × 2 j */
  const e0 = {vaches: 200, cvH: 2.2, margePct: 3, stockKg: 600, tRef: H('07:00'), hD: H('09:30'), prepaVaches: 8, prepaKgVache: 25, prepaJours: 2, prepaAujourdhui: true, cap: 10000, nb: 1};
  const C = 200 * 2.2 * 1.03, resteD = Math.max(0, 600 - C * 2.5);
  let r = calc(Object.assign({}, e0, {cible: 'heures', heures: 20}));
  proche(r.C, C, 0.01, 'C = appétit × vaches × (1 + refus visés)');
  proche(r.resteD, resteD, 1, 'ration encore à l\'auge à la distribution');
  proche(r.K, 20 * C, 1, '20 h de ration = 20 × C');
  egal(r.prepaKg, 400, 'prépa : 8 vaches × 25 kg × 2 jours');
  proche(r.fin, H('09:30') + (resteD + r.K) / C * 60, 0.5, 'la ration tient jusqu\'à = distribution + (auge + kg) ÷ C');
  vrai(r.total <= 10000 && !r.faut2e && r.mels.length === 1, '20 h : une mélangeuse suffit (' + r.total + ' kg)');
  /* « jusqu'à quand » gardé : plus de vaches → plus de kg, même heure de fin */
  const fin = Math.round(r.fin);
  const r2 = calc(Object.assign({}, e0, {cible: 'jusqua', jusqua: fin, vaches: 220}));
  proche(r2.fin, fin, 0.6, '220 vaches : la fin reste celle tapée');
  vrai(r2.K > r.K && Math.abs(r2.K - (220 * 2.2 * 1.03 * (fin - H('09:30')) / 60 - Math.max(0, 600 - 220 * 2.2 * 1.03 * 2.5))) <= 1, '220 vaches : plus de kg (' + r.K + ' → ' + r2.K + ')');
  /* distribution plus tard (auge pas encore vide) : mêmes kg pour la même fin */
  const r3 = calc(Object.assign({}, e0, {cible: 'jusqua', jusqua: fin, hD: H('07:30')})), r4 = calc(Object.assign({}, e0, {cible: 'jusqua', jusqua: fin, hD: H('08:00')}));
  proche(r3.K, r4.K, 1, 'auge pas vide : distribuer 30 min plus tard ne change pas les kg');
  /* refus visés : 5 % au lieu de 3 % → plus de kg pour les mêmes heures */
  const r5 = calc(Object.assign({}, e0, {cible: 'heures', heures: 20, margePct: 5}));
  proche(r5.K / r.K, 1.05 / 1.03, 0.001, 'refus visés 5 % : kg × 1,05 / 1,03');
  /* prépa : 12 vaches */
  egal(calc(Object.assign({}, e0, {cible: 'heures', heures: 20, prepaVaches: 12})).prepaKg, 600, 'prépa 12 vaches : 600 kg');
  egal(calc(Object.assign({}, e0, {cible: 'heures', heures: 20, prepaAujourdhui: false})).prepaKg, 0, 'pas de part prépa aujourd\'hui : 0 kg');
  /* 24 h pour 200 vaches = 10 877 + 400 kg : trop pour 1 mélangeuse ; 2 mélangeuses = 10 000 + le reste */
  const r6 = calc(Object.assign({}, e0, {cible: 'heures', heures: 24}));
  vrai(r6.faut2e && r6.manque > 0 && r6.mels[0] === 10000, '1 mélangeuse : il manque ' + r6.manque + ' kg, il faut une 2e');
  vrai(r6.finReel < r6.fin, 'la ration tiendrait moins longtemps (10 000 kg au plus)');
  const r7 = calc(Object.assign({}, e0, {cible: 'heures', heures: 24, nb: 2}));
  vrai(r7.manque === 0 && r7.mels[0] === 10000 && Math.abs(r7.mels[1] - (r7.total - 10000)) <= 1, '2 mélangeuses : 10 000 + ' + r7.mels[1]);
  /* mélangeuse de 10 t : faut-il une 2e mélangeuse ? */
  vrai(r7.dix.faut && Math.abs(r7.dix.kg2 - (r7.total - 10000)) <= 1, '10 t : 2e mélangeuse de ' + r7.dix.kg2 + ' kg');
  vrai(!r.dix.faut && r.dix.fin > r.fin, '10 t quand 20 h suffisent : pas de 2e, la ration tient plus longtemps');
  /* 2e le soir : la 1re doit tenir jusque-là */
  const r8 = calc(Object.assign({}, e0, {cible: 'heures', heures: 24, nb: 2, quand: 'soir', hSoir: H('17:00')}));
  egal(r8.trouSoir, null, '10 000 kg à 9 h 30 tiennent jusqu\'à 17 h');
  const r9 = calc(Object.assign({}, e0, {cible: 'heures', heures: 24, nb: 2, quand: 'soir', hSoir: H('17:00'), vaches: 600}));
  vrai(r9.trouSoir && r9.trouSoir.vers < H('17:00'), '600 vaches : la 1re ne tient pas jusqu\'au soir (auge vide vers ' + Math.round(r9.trouSoir.vers) + ')');
  /* saisie au pavé numérique */
  egal(M.lireHeure('9:30'), 570); egal(M.lireHeure('930'), 570); egal(M.lireHeure('10h15'), 615); egal(M.lireHeure('7'), 420); egal(M.lireHeure('25:00'), null); egal(M.lireHeure('9:3'), null);
  /* plafond 11 000 kg seulement après une erreur de chargement */
  const t = {calcul: 'appli', lignes: [{aliment: 'Maïs', cible: 6000}, {aliment: 'Herbe', cible: 3000}, {aliment: 'Paille', cible: 1000}]};
  const sans = M.compenser(t, {lignes: [{net: 6000}, null, null]}, [6000, 3000, 1000], s);
  egal(sans.k, 1, 'pesée dans la tolérance : rien ne change (10 000 kg)');
  const trop = M.compenser(t, {lignes: [{net: 7200}, null, null]}, [6000, 3000, 1000], s);
  proche(7200 + trop.cibles[1] + trop.cibles[2], 11200, 1, 'maïs trop chargé de 20 % : le reste ne descend pas sous le plan (v0.6.4) ; il ne tient plus sous 11 000 kg');   // décision 1 ; plus d'attente « Appelle Kevin » (décision 2)
  vrai(trop.plafond && trop.plafondKg === 11000 && trop.equilibre === 'impossible', 'plafond après erreur = 11 000 kg, et l\'excès est dit (équilibre impossible)');   // décisions 1 et 2
  /* tournée de 10 t : proportions et ordre de la mélangeuse prévue, part de la prépa gardée */
  const P = {vl: {cap: 10000, capMax: 10500, vaches: 200, prepa: {vaches: 8, jours: 2}, base: []}, tournees: []};
  const tt = M.tourneeVL(P, {id: 'VL1', titre: 'Vaches laitières · mélangeuse 1 sur 2', lignes: [{aliment: 'Paille', cible: 100, cle: 'A'}, {aliment: 'Maïs', cible: 4000, cle: 'B'}]}, 10000, 400, 'mélangeuse de 10 t');
  proche(tt.lignes.reduce((a, l) => a + l.cible, 0), 10000, 1, 'tournée de 10 t : 10 000 kg'); vrai(tt.lignes.reduce((a, l) => a + l.cible, 0) <= 10000, 'arrondis compris, pas plus de 10 000 kg');
  vrai(tt.lignes[0].aliment === 'Paille' && tt.autreLot && tt.autreLot.kg === 400 && tt.plafond === 10000 && tt.plafondMax === 10500, 'même ordre, 400 kg gardés pour la prépa, plafonds 10 000 / 10 500');
  egal(tt.id, 'VL1', 'même tournée (VL1)');
}

/* ======================= C. Base dans un faux Google (feuille FICTIVE) ======================= */
const fixture = null;
const brut = require('./alim_feuille_fictive.js')();
let DateVm = Date;   // les dates doivent venir du contexte vm (comme dans Apps Script), sinon « instanceof Date » échoue
const conv = v => (v && typeof v === 'object' && v.__d) ? new DateVm(v.__d) : v;

/* ---------- faux Google ---------- */
function fauxOnglet(nom, lignes, lectureSeule) {
  let L = lignes.map(r => r.map(conv));
  const interdit = () => { throw new Error('ÉCRITURE INTERDITE dans le Sheet de la mélangeuse (' + nom + ')'); };
  const sh = {
    nom,
    getName: () => sh.nom,
    setName: n => { if (lectureSeule) interdit(); sh.nom = n; return sh; },
    getLastRow: () => { for (let i = L.length - 1; i >= 0; i--) if (L[i].some(x => x !== '' && x !== null)) return i + 1; return 0; },
    getLastColumn: () => L.reduce((m, r) => { let k = r.length; while (k > 0 && (r[k - 1] === '' || r[k - 1] === null)) k--; return Math.max(m, k); }, 0),
    setFrozenRows: () => { if (lectureSeule) interdit(); },
    appendRow: r => { if (lectureSeule) interdit(); L[sh.getLastRow()] = r.map(x => typeof x === 'string' && x[0] === "'" ? x.slice(1) : x); return sh; },
    getRange: (r, c, nr, nc) => {
      nr = nr || 1; nc = nc || 1;
      const rg = {
        getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) { const v = (L[r - 1 + i] || [])[c - 1 + j]; row.push(v === undefined || v === null ? '' : v); } out.push(row); } return out; },
        getValue: () => rg.getValues()[0][0],
        getDisplayValues: () => rg.getValues().map(row => row.map(x => x instanceof DateVm ? (x.getFullYear() < 1900 ? String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0') : x.toLocaleDateString('fr-FR')) : String(x))),
        setValues: v => { if (lectureSeule) interdit(); v.forEach((row, i) => row.forEach((x, j) => { L[r - 1 + i] = L[r - 1 + i] || []; L[r - 1 + i][c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x; })); return rg; },
        setValue: x => rg.setValues([[x]]),
        setFontWeight: () => { if (lectureSeule) interdit(); return rg; }
      };
      return rg;
    },
    _lignes: () => L
  };
  return sh;
}
function fauxClasseur(onglets, lectureSeule) {
  const S = Object.keys(onglets).map(n => fauxOnglet(n, onglets[n], lectureSeule));
  return {
    getSheetByName: n => S.find(s => s.nom === n) || null,
    insertSheet: n => { if (lectureSeule) throw new Error('ÉCRITURE INTERDITE (insertSheet)'); const s = fauxOnglet(n, [], false); S.push(s); return s; },
    getSpreadsheetTimeZone: () => 'Europe/Paris', _onglets: S
  };
}
let MEL = null, BASE = null;
const appelsPlanning = [], PLANNING_REPONSES = {}, FICHIERS_DRIVE = {};
const PROPS = (() => { const m = {MEL_SHEET_ID: 'FAUX_ID_SHEET_MELANGEUSE',
  API_CLES: JSON.stringify({k1: {prenom: 'Kevin', role: 'kevin'}, k2: {prenom: 'Paul', role: 'salarie'}, k3: {prenom: 'Léa', role: 'chauffeur'}, k4: {prenom: 'Theo', role: 'salarie'}})};
  return {getProperty: k => m[k] || null, setProperty: (k, v) => { m[k] = v; }, deleteProperty: k => { delete m[k]; }}; })();
const fichiers = [];
const ctx = {
  console,
  SpreadsheetApp: {getActive: () => BASE, openById: id => { assert.strictEqual(id, 'FAUX_ID_SHEET_MELANGEUSE'); return MEL; }, flush() {}},
  Utilities: {
    formatDate: (d, tz, f) => {
      const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false}).formatToParts(d).map(x => [x.type, x.value]));
      return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second).replace(/^H$/, String(Number(p.hour))).replace(/^m$/, String(Number(p.minute))).replace(/^u$/, String(((d.getDay() + 6) % 7) + 1));
    },
    base64Decode: s => Buffer.from(s, 'base64'), base64Encode: b => Buffer.from(b).toString('base64'),
    newBlob: (bytes, type, name) => ({bytes, type, name, getBytes: () => bytes, getContentType: () => type}),
    getUuid: () => 'x'
  },
  CacheService: {getScriptCache: () => ({get: () => null, put() {}, remove() {}})},
  PropertiesService: {getScriptProperties: () => PROPS},
  UrlFetchApp: {fetch: (url, o) => {
    appelsPlanning.push({url, methode: (o && o.method) || 'get', charge: o && o.payload});
    const r = PLANNING_REPONSES[url];
    return {getResponseCode: () => r ? 200 : 404, getContentText: () => r || ''};
  }},
  DriveApp: (() => { const dossier = (id, nom) => ({getId: () => id, getFoldersByName: n => { const f = dossier(id + '/' + n, n); return {hasNext: () => true, next: () => f}; }, createFolder: n => dossier(id + '/' + n, n), createFile: b => { fichiers.push(b.name); return {getId: () => 'photo' + fichiers.length}; }});
    const fichierDrive = (id, texte) => ({getId: () => id, getLastUpdated: () => new Date(), getBlob: () => ({getDataAsString: () => texte})});
    return {getFoldersByName: n => { const f = dossier('racine', n); return {hasNext: () => true, next: () => f}; }, createFolder: n => dossier('racine', n), getFolderById: id => dossier(id, id),
      getFilesByName: n => { const l = (n in FICHIERS_DRIVE) ? [fichierDrive('f-' + n, FICHIERS_DRIVE[n])] : []; let i = 0; return {hasNext: () => i < l.length, next: () => l[i++]}; },
      getFileById: id => { const n = id.replace(/^f-/, ''); if (!(n in FICHIERS_DRIVE)) throw new Error('fichier absent'); return fichierDrive(id, FICHIERS_DRIVE[n]); }}; })(),
  ContentService: {createTextOutput: () => ({setMimeType: () => ({})}), MimeType: {JSON: 'json'}},
  ScriptApp: {AuthMode: {FULL: 1}}
};

vm.createContext(ctx);
/* horloge fixée : mardi 22/12/2026 7 h 00 à Paris (pas un jour de Plémy), comme Playwright */
const MAINTENANT = Date.UTC(2026, 11, 22, 6, 0);
vm.runInContext(`(function () { var D0 = Date, F = ${MAINTENANT}; function D() { return arguments.length ? new (Function.prototype.bind.apply(D0, [null].concat([].slice.call(arguments))))() : new D0(F); }
  D.prototype = D0.prototype; D.now = function () { return F; }; D.parse = D0.parse; D.UTC = D0.UTC; Date = D; })()`, ctx);
DateVm = vm.runInContext('Date', ctx);
['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs'].forEach(f => vm.runInContext(fs.readFileSync(path.join(racine, f), 'utf8'), ctx, {filename: f}));
const run = code => { const r = vm.runInContext(code, ctx); return r && typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r; };
const paul = {prenom: 'Paul', role: 'salarie', droits: []}, lea = {prenom: 'Léa', role: 'chauffeur', droits: []}, kevin = {prenom: 'Kevin', role: 'kevin', droits: []};
ctx.U = {paul, lea, kevin};
const iso = k => new Date(MAINTENANT + k * 864e5).toISOString().slice(0, 10), fr = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
const auj = iso(0), hier = iso(-1), avant = iso(-2);
egal(run('Utilities.formatDate(new Date(), "Europe/Paris", "yyyy-MM-dd HH:mm")'), '2026-12-22 07:00', 'horloge fixée');
const F = require('./alim_feuille_fictive.js')();
F['Prepa'] = [['RATION PREPA-VELAGE (fictive)'], ['Jours couverts', 2], ['Total vaches', 8]];
const hr = [['Date', 'Heure distribution', 'Lot', 'Melangeuse', 'Ligne', 'Aliment ou etape', 'Prevu (kg)', 'Charge ou sorti (kg)', 'Ecart', 'Operateur', 'Animaux', 'Jours couverts', 'Cle', 'Heure de saisie']];
const compo = {'Paille': 1.1, 'Ensilage de maïs': 34, "Ensilage d'herbe": 13, 'Correcteur azoté': 3.4, 'Minéral': 0.3}, BT = 51.8;
[[avant, 'K1'], [hier, 'K2']].forEach(([d, k]) => Object.keys(compo).forEach(a => hr.push([fr(d), '06:00', 'Vaches laitieres', '1', 'Aliment', a, '', String(Math.round(5600 * compo[a] / BT)), '', 'Paul', '100', '1', d + '|' + k, '06:00'])));
F['Historique rations'] = hr; F['Historique'] = [['HISTORIQUE'], ['Date', 'Lot', 'Bovins', 'kg brut VL', 'Distribution']];
MEL = fauxClasseur(F, true); BASE = fauxClasseur({}, false);
[[avant, 120, '05:00'], [hier, 120, '05:00'], [auj, 180, '06:30']].forEach(([d, m, h], i) => run(`mel_ajouter_(REFUS_ONGLET, REFUS_ENTETES, {horodatage: new Date(), date: "'${d}", heure: "'${h}", prenom: "Paul", id: "RS${i}", code_lot: "VL_BREHAND", lot: "VL", kg_restant: 400, reste_min: ${m}, heure_fin: "'09:30", chauffe: "non", cas: 3, consigne: "ok", type_message: "pas_avant"})`));

run('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "melangeuse.prepa_mode", "vl", "", "melangeuse")');   // ce test vérifie la part prise sur la mélangeuse des vaches ; sans Prepa.gs et sans réglage : prépa arrêtée
/* 1. aucun réglage de plafond : 10 000 kg au plus, 11 000 après une erreur */
let P = run('mod_melangeuse_plan_(U.lea, {})'), V = P.vl;
vrai(V && !V.erreur && V.mode === 'semaine', 'planning de la semaine : ' + JSON.stringify(V && V.erreur));
egal(V.cap, 10000, 'base : 10 000 kg au plus par mélangeuse'); egal(V.capMax, 11000, 'base : 11 000 après une erreur');
vrai(P.tournees.filter(t => /^VL/.test(t.id)).every(t => t.plafond === 10000 && t.plafondMax === 11000), 'tournées VL : plafond 10 000, 11 000 après une erreur');
vrai(V.semaine.every(j => j.mels.every(m => m <= 10000)), 'planning : 10 000 kg au plus partout');
vrai(V.appetit.kgVacheH > 0 && V.stock.kg > 0 && V.prepa.kgBrutVacheExact > 0 && V.deuxieme && V.avant, 'le téléphone reçoit ce qu\'il faut pour recalculer (appétit, auge, prépa, 2e mélangeuse)');
/* 2. la page « Avant la mélangeuse » : 220 vaches, 3 % de refus visés, 8 vaches en prépa, 24 h de ration, 2 mélangeuses, 9 h 30 */
P = run('mod_melangeuse_vljour_(U.lea, {avant: 1, vaches: 220, margePct: 3, prepaVaches: 8, heures: 24, jusqua: "2026-12-23 09:30", nb: 2, mel1: "09:30"})'); V = P.vl;
egal(V.vaches, 220, 'vaches données sur la page'); egal(V.vachesHorizon, 100, 'le chiffre d\'Horizon (ici la feuille) reste montré');
vrai(/donné dans l'appli/.test(V.vachesSource), 'source : donné dans l\'appli');
const Cs = V.appetit.kgVacheH * 220 * 1.03;
proche(V.C, Cs, 0.2, 'C du serveur = appétit × 220 × 1,03');
const vl = P.tournees.filter(t => /^VL/.test(t.id)), tot = t => t.lignes.reduce((a, l) => a + l.cible, 0);
egal(vl.length, 2, '2 mélangeuses (choix de la page)');
proche(tot(vl[0]), 10000, 3, 'mélangeuse 1 : 10 000 kg (au plus)'); vrai(tot(vl[0]) <= 10000, 'arrondis compris, jamais plus de 10 000 kg : ' + tot(vl[0]));
proche(V.prepaJour, Math.round(8 * V.prepa.kgBrutVacheExact * 2), 0.5, 'prépa : 8 vaches × kg de ration VL × 2 jours');
proche(tot(vl[0]) + tot(vl[1]), 24 * Cs + V.prepaJour, 6, 'total = 24 h × C + la part de la prépa');
egal(vl[0].autreLot && vl[0].autreLot.kg, V.prepaJour, 'prépa sur la 1re mélangeuse');
egal(vl[0].heure, '09:30', 'heure de la page');
/* même résultat que le téléphone (avantCalcul) avec ce que la base renvoie */
{
  const cB = {window: {}, localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console}; cB.window = cB; vm.createContext(cB);
  vm.runInContext(fs.readFileSync(path.join(racine, 'modules', 'melangeuse.js'), 'utf8'), cB, {filename: 'melangeuse.js'});
  const r = JSON.parse(JSON.stringify(cB.ARVORIK.modules.melangeuse.avantCalcul({vaches: 220, cvH: V.appetit.kgVacheH, margePct: 3, stockKg: V.stock.kg, tRef: H(V.heure), hD: H('09:30'),
    prepaVaches: 8, prepaKgVache: V.prepa.kgBrutVacheExact, prepaJours: V.prepa.jours, prepaAujourdhui: V.prepaJour > 0, cap: V.cap, nb: 2, cible: 'heures', heures: 24})));
  proche(r.mels[0], V.semaine[0].mels[0], 2, 'téléphone = base : mélangeuse 1');
  proche(r.mels[1], V.semaine[0].mels[1], 3, 'téléphone = base : mélangeuse 2 (' + r.mels[1] + ' / ' + V.semaine[0].mels[1] + ')');
}
const avantSoir = V.semaine[0].heure2;
/* 3. 2e mélangeuse : « matin » ou « soir » : Kevin choisit (pas un salarié) */
assert.throws(() => run('mod_melangeuse_vljour_(U.lea, {mel2Quand: "soir"})'), /Kevin qui choisit/); ok++;
vrai(V.deuxieme.faut && !V.deuxieme.quand, 'il faut une 2e mélangeuse ; pas encore choisi');
/* Kevin, 20/12 à 21 h : plus d'heure fixe le soir : « à l'heure que je choisis » demande l'heure (n'importe quand dans la journée) */
assert.throws(() => run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "soir"})'), /choisis l'heure/); ok++;
assert.throws(() => run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "soir", mel2Heure: "25:99"})'), /choisis l'heure/); ok++;
vrai(!/vl_heure_soir/.test(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Melangeuse.gs'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'modules', 'melangeuse.js'), 'utf8')), 'plus de réglage d\'heure fixe du soir');
P = run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "soir", mel2Heure: "14:30"})'); V = P.vl;
egal(V.deuxieme.quand, 'soir', 'choix de Kevin gardé'); egal(V.deuxieme.heureChoisie, '14:30', 'heure choisie rendue au téléphone');
egal(P.tournees.find(t => t.id === 'VL2').heure, '14:30', '2e mélangeuse à l\'heure choisie (14 h 30)');
/* heure choisie avant la 1re mélangeuse (ou déjà passée) : pas d'erreur, les 2 mélangeuses restent prévues, même total */
P = run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "soir", mel2Heure: "00:05"})'); V = P.vl;
vrai(!V.erreur && P.tournees.filter(t => /^VL[12]$/.test(t.id)).length === 2, 'heure choisie très tôt : toujours 2 mélangeuses (' + P.tournees.filter(t => /^VL/.test(t.id)).map(t => t.id + ' ' + t.heure).join(', ') + ')');
proche(tot(P.tournees.find(t => t.id === 'VL1')) + tot(P.tournees.find(t => t.id === 'VL2')), 24 * Cs + V.prepaJour, 6, 'heure choisie très tôt : même total');
P = run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "soir", mel2Heure: "17:00"})'); V = P.vl;
egal(P.tournees.find(t => t.id === 'VL2').heure, '17:00', '2e mélangeuse à 17 h (choisie)');
egal(V.semaine[0].heure2, '17:00', 'planning : 2e à 17 h (avant : ' + avantSoir + ')');
proche(tot(P.tournees.find(t => t.id === 'VL1')) + tot(P.tournees.find(t => t.id === 'VL2')), 24 * Cs + V.prepaJour, 6, 'le soir : même total (kg de la page)');
P = run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "matin"})');
egal(P.vl.deuxieme.quand, 'matin'); egal(P.vl.deuxieme.heureChoisie, '', 'à la suite : l\'heure choisie est effacée'); egal(P.tournees.find(t => t.id === 'VL2').heure, '10:15', 'à la suite le matin (45 min après)');
/* 4. retour au calcul de l'appli */
P = run('mod_melangeuse_vljour_(U.kevin, {vaches: "auto", margePct: "auto", prepaVaches: "auto", heures: "auto", jusqua: "auto", nb: "auto", mel1: "auto", mel2Quand: "auto"})'); V = P.vl;
egal(V.vaches, 100, 'retour au nombre de vaches de la base'); egal(V.deuxieme.quand, '', 'choix effacé');
/* 4 bis (v0.6.3). « Annuler la 10 t » : le téléphone renvoie les réglages d'avant à l'action EXISTANTE (vljour) : même planning qu'avant */
{
  const cB = {window: {}, localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console}; cB.window = cB; vm.createContext(cB);
  vm.runInContext(fs.readFileSync(path.join(racine, 'modules', 'melangeuse.js'), 'utf8'), cB, {filename: 'melangeuse.js'});
  const M = cB.ARVORIK.modules.melangeuse, img = p => JSON.stringify([p.tournees, p.vl.semaine, p.vl.deuxieme, p.vl.avant.dixNum, p.vl.vaches, p.vl.marge, p.vl.ajustH, p.vl.avant.heures]);
  const essai = (qui, nom, avant, lancer, ensuite) => {
    const P0 = run(avant ? `mod_melangeuse_vljour_(U.kevin, ${JSON.stringify(avant)})` : 'mod_melangeuse_plan_(U.lea, {})'), a = M.reglagesServeur(P0.vl);
    let P1 = run(`mod_melangeuse_vljour_(U.${qui}, ${JSON.stringify(lancer)})`);
    if (ensuite) P1 = run(`mod_melangeuse_vljour_(U.${qui}, ${JSON.stringify(ensuite)})`);
    vrai(img(P1) !== img(P0), nom + ' : la 10 t change le planning');
    const P2 = run(`mod_melangeuse_vljour_(U.${qui}, ${JSON.stringify(M.retourAvant10(a, Object.keys(Object.assign({}, lancer, ensuite))))})`);
    egal(img(P2), img(P0), nom + ' : annulée, le planning du serveur est celui d\'avant');
  };
  const page = {avant: 1, vaches: 220, margePct: 3, prepaVaches: 8, heures: 24, jusqua: '2026-12-23 09:30', nb: 2, mel1: '09:30', dixT: 1};
  essai('lea', 'rien de réglé', null, {dixT: 1});
  essai('lea', 'chauffeur, depuis la page', null, page);
  essai('kevin', 'réglages déjà posés', {vaches: 150, margePct: 2, ajustH: 3, mel2Quand: 'soir', mel2Heure: '15:00', nb: 2}, page, {mel2Quand: 'matin', nb: 2});
  run('mod_melangeuse_vljour_(U.kevin, {vaches: "auto", margePct: "auto", prepaVaches: "auto", heures: "auto", jusqua: "auto", nb: "auto", mel1: "auto", mel2Quand: "auto", ajustH: "auto", dixT: "auto"})');
}
/* 4 ter (v0.6.3). Marque du poids : le serveur actuel garde « exemple » (exemple_choisi) et la raison sans photo, sans changement */
{
  run('mod_melangeuse_pesee_(U.lea, {id: "CM", tournee: "VL", ordre: 1, aliment: "Foin", cible: 105, net: 104, lu: null, saisi: 104, exemple: "poids tapé, sans photo", raison: "tapé, sans photo : Appareil photo en panne"})');
  const o = run('mel_lignes_(MEL_CHARG, 5)').find(x => x.id_chargement === 'CM#1');
  egal(o.exemple_choisi, 'poids tapé, sans photo', 'marque gardée par le serveur'); egal(o.raison_sans_photo, 'tapé, sans photo : Appareil photo en panne', 'raison gardée'); egal(o.lu_photo_kg, '', 'pas de chiffre lu');
}
/* 5. mélangeuse de 10 t : 100 vaches → 10 t tiennent jusqu'à demain, pas de 2e */
P = run('mod_melangeuse_vljour_(U.lea, {dixT: 1})'); V = P.vl;
const v1 = P.tournees.filter(t => /^VL/.test(t.id));
proche(tot(v1[0]), 10000, 3, '10 t : la mélangeuse fait 10 000 kg');
vrai(!V.deuxieme.faut, '100 vaches : pas de 2e mélangeuse après 10 t');
vrai(!V.avertissements.some(a => /Même avec 2/.test(a)), 'planning normal');
/* 220 vaches et 10 t : il faut une 2e mélangeuse ; Kevin choisit le soir */
P = run('mod_melangeuse_vljour_(U.lea, {vaches: 220})'); V = P.vl;
vrai(V.deuxieme.faut && V.deuxieme.kg > 0, '220 vaches + 10 t : il faut une 2e mélangeuse (' + V.deuxieme.kg + ' kg)');
proche(tot(P.tournees.find(t => /^VL/.test(t.id))), 10000, 3, 'la 1re reste à 10 t');
P = run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "soir", mel2Heure: "17:00", nb: 2})'); V = P.vl;
egal(P.tournees.find(t => t.id === 'VL2').heure, '17:00', '10 t puis la 2e ce soir');
proche(tot(P.tournees.find(t => t.id === 'VL1')), 10000, 3, 'toujours 10 t pour la 1re');
const vj = run('mel_lignes_(MEL_VLJOUR, 50)');
vrai(vj.some(o => String(o.mel2_quand) === 'soir' && String(o.mel2_heure).replace(/^'/, '') === '17:00' && o.prenom === 'Kevin') && vj.some(o => Number(o.dix_num) === 1) && vj.some(o => Number(o.vaches) === 220), 'VL_jour garde les choix (vaches, 10 t, 2e le soir, qui)');
/* 6. réglage changé par Kevin (ex. 9 000 kg) : suivi partout */
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_max_kg", "9000", "", "melangeuse")');
P = run('mod_melangeuse_plan_(U.lea, {})');
vrai(P.vl.cap === 9000 && P.vl.semaine.every(j => j.mels.every(m => m <= 9000)), 'réglage melangeuse.vl_max_kg suivi : 9 000 kg au plus');
/* 7. calcul « jour » (v0.5.6) : 1 mélangeuse choisie, besoin au-dessus du plafond → plafond (avant : 11 000) */
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_planning", "jour", "", "melangeuse")');
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_max_kg", "3000", "", "melangeuse")');
P = run('mod_melangeuse_vljour_(U.kevin, {nb: 1})');
vrai(!P.vl.erreur && P.vl.total <= 3000 && P.vl.manque > 0, 'calcul « jour » : 1 mélangeuse au plus 3 000 kg (réglage), il manque ' + P.vl.manque + ' kg');
P = run('mod_melangeuse_vljour_(U.kevin, {nb: 2})');
vrai(P.vl.melangeuses.filter(m => !m.fait).every(m => m.total <= 3000), 'calcul « jour » : chaque mélangeuse à faire au plus 3 000 kg : ' + P.vl.melangeuses.map(m => m.total + (m.fait ? ' (faite)' : '')).join(' + '));
/* retour au planning de la semaine à 10 000 kg */
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_planning", "semaine", "", "melangeuse")');
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_max_kg", "10000", "", "melangeuse")');
/* 8. la 10 t est faite (fin notée à 6 h 40) : la 2e mélangeuse reste celle choisie (le soir), puis « à la suite » = tout de suite */
run(`mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, {horodatage: new Date(), date: "'${auj}", heure: "'06:55", type: "fin", id_chargement: "C10T#fin", tournee: "VL1", chauffeur: "Kevin", pese_net_kg: 10000, debut_distribution: "'06:40", fin_distribution: "'06:55", animaux: 220})`);
P = run('mod_melangeuse_plan_(U.lea, {})'); V = P.vl;
egal(V.melangeuses.filter(m => m.fait).length, 1, 'la mélangeuse de 10 t est comptée faite');
const v2s = P.tournees.find(t => /^VL/.test(t.id) && !t.faitAilleurs);
vrai(v2s && v2s.heure === '17:00' && V.deuxieme.faut && V.deuxieme.quand === 'soir', '1 faite : la 2e reste ce soir à 17 h (' + (v2s && v2s.heure) + ')');
P = run('mod_melangeuse_vljour_(U.kevin, {mel2Quand: "matin", nb: 2})');
egal(P.tournees.find(t => /^VL/.test(t.id) && !t.faitAilleurs).heure, '07:25', '« à la suite » : 45 min après la 1re (6 h 40 → 7 h 25)');
console.log(`melangeuse_avant_test : ${ok} vérifications OK`);
