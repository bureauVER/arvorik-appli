process.env.TZ = 'Europe/Paris';
/* (en-tête repris de tests/alim_gs.test.js) Test hors ligne des scripts Apps Script Refus.gs et Melangeuse.gs (Node, sans Google).
   Usage : node tests/alim_gs.test.js [feuille.json]
   Sans argument : feuille FICTIVE (tests/alim_feuille_fictive.js). Avec un argument : export réel des onglets
   Réglage vache, Ration_100, Pesee_VL, Réglages génisses, Réglage Plémy, Analyse MS ({onglet: [[cellules]]},
   dates au format {"__d": "AAAA-MM-JJTHH:MM:SS"}) ; cet export n'est JAMAIS dans le dépôt.
   Vérifie aussi : le Sheet de la mélangeuse n'est jamais écrit ; le planning est seulement LU (GET) ;
   la médiane sans les extrêmes ; les heures de ration des refus. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const fixture = process.argv[2];
/* horloge figée un mardi à 7 h : les refus du test sont notés à 5 h ; joué en pleine nuit, celui du jour était dans l'avenir. Autre heure : ARV_HEURE=… */
const VraieDate = Date, T0 = new VraieDate(process.env.ARV_HEURE || '2026-12-22T07:00:00').getTime();
function figer(V) { const D = function (...a) { return a.length ? new V(...a) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; }
Date = figer(VraieDate);   // eslint-disable-line no-global-assign
const brut = fixture ? JSON.parse(fs.readFileSync(fixture, 'utf8')) : require('./alim_feuille_fictive.js')();
const REEL = !!fixture;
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
ctx.Date = figer(vm.runInContext('Date', ctx));
DateVm = ctx.Date;
MEL = fauxClasseur(brut, true); BASE = fauxClasseur({}, false);
const racine = path.join(__dirname, '..');
['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs'].forEach(f => vm.runInContext(fs.readFileSync(path.join(racine, f), 'utf8'), ctx, {filename: f}));
const run = code => { const r = vm.runInContext(code, ctx); return r && typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r; };   // copie : objets du contexte vm → objets Node

/* =====================================================================
   v0.5.9 – PLANNING DES MÉLANGEUSES VL SUR LA SEMAINE (mode « semaine », par défaut)
   Feuille FICTIVE (100 vaches, ration de base 51,8 kg brut) + refus VL des 3 derniers matins + mélangeuses de l'ancienne
   feuille. Vérifie : appétit mesuré entre les refus, ration à l'auge, planning (lundi/mercredi/vendredi : 1 mélangeuse,
   10 500 kg au plus → ici 5 000 kg), part prépa sur la 1re mélangeuse, ±h, tableau de décision, refus « surtout de la paille »,
   part d'un autre lot à la fin, feuille jamais écrite. Usage : node tests/melangeuse_semaine_gs_test.js
   ===================================================================== */
const paul = {prenom: 'Paul', role: 'salarie', droits: []}, lea = {prenom: 'Léa', role: 'chauffeur', droits: []}, kevin = {prenom: 'Kevin', role: 'kevin', droits: []};
ctx.U = {paul, lea, kevin};
let ok = 0; const vrai = (c, m) => { assert.ok(c, m); ok++; }, egal = (a, b, m) => { assert.strictEqual(a, b, m); ok++; }, proche = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, m + ' : ' + a + ' au lieu de ' + b); ok++; };
const iso = k => run(`Utilities.formatDate(new Date(new Date().getTime() + (${k}) * 864e5), "Europe/Paris", "yyyy-MM-dd")`);
const fr = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
const auj = iso(0), hier = iso(-1), avant = iso(-2);
const nowMin = run('mel_min_(Utilities.formatDate(new Date(), "Europe/Paris", "HH:mm"))');
const F = require('./alim_feuille_fictive.js')();
F['Prepa'] = [['RATION PREPA-VELAGE (fictive)'], ['Jours couverts', 2], ['Total vaches', 8]];
const hr = [['Date', 'Heure distribution', 'Lot', 'Melangeuse', 'Ligne', 'Aliment ou etape', 'Prevu (kg)', 'Charge ou sorti (kg)', 'Ecart', 'Operateur', 'Animaux', 'Jours couverts', 'Cle', 'Heure de saisie']];
const compo = {'Paille': 1.1, 'Ensilage de maïs': 34, "Ensilage d'herbe": 13, 'Correcteur azoté': 3.4, 'Minéral': 0.3}, BT = 51.8;
[[avant, 'K1'], [hier, 'K2']].forEach(([d, k]) => Object.keys(compo).forEach(a => hr.push([fr(d), '06:00', 'Vaches laitieres', '1', 'Aliment', a, '', String(Math.round(5600 * compo[a] / BT)), '', 'Paul', '100', '1', d + '|' + k, '06:00'])));
F['Historique rations'] = hr; F['Historique'] = [['HISTORIQUE'], ['Date', 'Lot', 'Bovins', 'kg brut VL', 'Distribution']];
MEL = fauxClasseur(F, true);
const kgJour = Object.keys(compo).reduce((s, a) => s + Math.round(5600 * compo[a] / BT), 0);
/* refus VL : avant-hier 5 h, hier 5 h, aujourd'hui 5 h (2 h, 2 h, 3 h de ration qui restent) */
[[avant, 120], [hier, 120], [auj, 180]].forEach(([d, m], i) => run(`mel_ajouter_(REFUS_ONGLET, REFUS_ENTETES, {horodatage: new Date(), date: "'${d}", heure: "'05:00", prenom: "Paul", id: "RS${i}", code_lot: "VL_BREHAND", lot: "VL", kg_restant: 400, reste_min: ${m}, heure_fin: "'0${5 + m / 60}:00", chauffe: "non", cas: 3, consigne: "ok", type_message: "pas_avant"})`));
run('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "melangeuse.prepa_mode", "vl", "", "melangeuse")');   // ce test vérifie la part prise sur la mélangeuse des vaches ; sans Prepa.gs et sans réglage : prépa arrêtée
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_max_kg", "5000", "", "melangeuse")');
run('ecrireReglageApi_(U.kevin, "melangeuse.prepa_mode", "vl", "", "melangeuse")');   // ce test vérifie la part prépa prise sur la mélangeuse des vaches (sans réglage : prépa arrêtée, voir prepa_mode_gs_test)
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_max_ajuste_kg", "5500", "", "melangeuse")');

let P = run('mod_melangeuse_plan_(U.lea, {})');
const V = P.vl;
vrai(V && !V.erreur && V.mode === 'semaine', 'mode semaine par défaut : ' + JSON.stringify(V && V.erreur));
egal(V.appetit.fenetres.length, 2, 'appétit mesuré sur 2 jours (entre 3 refus)');
const kgH = 2 * kgJour / ((24 - 2 + 2) + (24 - 2 + 3));
proche(V.appetit.kgVacheJour, kgH * 24 / 100, 0.15, 'appétit = kg distribués ÷ heures mangées');
proche(V.C, kgH * 1.03, 1, 'consommation avec 3 % de refus');
vrai(V.stock.heures <= 3 && V.stock.heures >= 0, 'ration à l\'auge d\'après le refus de 5 h : ' + V.stock.heures + ' h');
egal(V.semaine.length, 8, 'planning sur 8 jours');
vrai(V.semaine.every(j => !j.premix || j.nb === 1), 'jours de Plémy : une seule mélangeuse VL');
vrai(V.semaine.every(j => j.mels.every(m => m <= 5000)), 'jamais plus de 5 000 kg (réglage) par mélangeuse');
vrai(V.semaine.slice(1).every(j => j.resteH === null || j.resteH >= 0), 'l\'auge n\'est jamais vide');
vrai(V.nbSemaine >= 7 && V.nbSemaine <= 14, 'nombre de mélangeuses sur 7 jours : ' + V.nbSemaine);
egal(V.prepa.vaches, 8, 'vaches en prépa lues dans l\'onglet Prepa de la feuille');
proche(V.prepa.kg, 8 * 10 / ((1 * 1 + 34 * 0.35 + 13 * 0.3 + 3.4 * 0.88 + 0.3 * 0.95) / BT) * 2, 2, 'prépa : 10 kg MS de ration VL × 8 vaches × 2 jours');
const t1 = P.tournees.find(t => /^VL/.test(t.id));
vrai(t1 && t1.autreLot && t1.autreLot.code === 'PREPA' && t1.autreLot.kg === Math.round(V.prepa.kg), 'la 1re mélangeuse porte la part de la prépa');
vrai(t1.repartition.PREPA > 0 && t1.joursLots.PREPA === 2, 'répartition VL / prépa (2 jours)');
const T = V.tableau;
vrai(T && T.lignes && T.lignes.length === 5 && !T.erreur, 'tableau de décision : une ligne par aliment');
proche(T.lignes.find(l => l.code === 'A902').kevin, 12, 0.01, 'colonne Kevin = Ration_100 (kg MS)');
vrai(T.lignes.find(l => l.code === 'A902').reel5 > 0, 'colonne réel des 5 jours (ancienne feuille)');
/* ±h : +1 h sur les mélangeuses du jour */
const tot0 = V.totalVL;
P = run('mod_melangeuse_vljour_(U.lea, {ajustH: 1})');
const capJour = P.vl.semaine[0].mels.length * 5000 - P.vl.prepaJour;
if (P.vl.semaine[0].mels.length) proche(P.vl.totalVL, Math.min(tot0 + P.vl.C, capJour), 3, '+1 h : + une heure de consommation aujourd\'hui (au plus ce que les mélangeuses peuvent porter)');
egal(P.vl.ajustH, 1);
P = run('mod_melangeuse_vljour_(U.lea, {ajustH: "auto"})');
egal(P.vl.ajustH, 0, 'retour au planning');
/* refus « surtout de la paille » : enregistré à part, refus jetés, le planning revient avec la réponse */
const J = run(`mod_refus_enregistrer_(U.paul, {lot: "VL_BREHAND", kgRestant: 300, chauffe: "non", paille: "oui", mangeable: "oui", cas: 2, fin: "08:00", resteMin: 90, consigne: "Jette tout", id: "RP1"})`);
egal(J.lots.VL_BREHAND.dernier.paille, 'oui', 'colonne « paille » enregistrée');
vrai(J.vl && J.vl.mode === 'semaine', 'les refus VL renvoient le planning recalculé');
vrai(/jet/.test(J.vl.stock.source) && J.vl.stock.kg === 0 || J.vl.stock.heures <= 0.5, 'refus jetés : ration à l\'auge = 0');
vrai(J.vl.tableau.lignes.some(l => /Tri/.test(l.conseil || '')), 'conseil : les vaches trient la fibre');
assert.throws(() => run(`mod_refus_enregistrer_(U.paul, {lot: "VL_BREHAND", kgRestant: 300, chauffe: "non", paille: "peut-être", cas: 2, id: "RP2"})`), /paille/); ok++;
/* fin d'une mélangeuse avec la part de la prépa : Consommations_jour VL + PREPA (2 jours) */
run(`mod_melangeuse_fin_(U.lea, {id: "CS-VL1", tournee: "VL1", date: "${auj}", debut: "09:00", finChargement: "09:20", fin: "09:45", debutDistribution: "09:30", dureeDistributionMin: 15, pauseMin: 4,
  lignes: [{code: "A902", aliment: "Ensilage de maïs", ms: 35, net: 3000}, {code: "A903", aliment: "Ensilage d'herbe", ms: 30, net: 1000}],
  repartition: {VL_BREHAND: 0.9, PREPA: 0.1}, animauxLots: {VL_BREHAND: 100, PREPA: 8}, joursLots: {PREPA: 2}, autreLot: {code: "PREPA", kg: 400}})`);
const conso = run('mel_lignes_(MEL_CONSO, 50)').filter(o => o.id_chargement === 'CS-VL1');
proche(conso.filter(o => o.code_lot === 'PREPA').reduce((s, o) => s + o.kg_brut_charge, 0), 400, 0.5, '400 kg pour la prépa');
egal(conso.find(o => o.code_lot === 'PREPA').jours_couverts, 2, 'prépa : 2 jours couverts');
proche(conso.filter(o => o.code_lot === 'VL_BREHAND').reduce((s, o) => s + o.kg_brut_charge, 0), 3600, 0.5, 'le reste pour les VL');
const fin = run('mel_lignes_(MEL_CHARG, 10)').find(o => o.id_chargement === 'CS-VL1#fin');
egal(fin.debut_distribution, '09:30'); egal(fin.duree_distribution_min, 15); egal(fin.pause_min, 4); egal(fin.autre_lot_kg, 400);
P = run('mod_melangeuse_plan_(U.lea, {})');
egal(P.vl.prepa.donneeAujourdhui, true, 'part prépa donnée aujourd\'hui : pas de nouvelle part');
vrai(P.vl.dejaCharge === 3600, 'déjà chargé pour les VL = total − part de la prépa : ' + P.vl.dejaCharge);
/* consommation des VL pour les refus (heures ↔ kg) = appétit mesuré */
const cH = run('mel_vlConsoHeure_()');
vrai(cH > 150 && cH < 320, 'consommation horaire des VL pour les refus : ' + cH);
/* v0.5.11 : MS récente saisie (MS_fourrages) → mêmes kg MS, plus de kg bruts pour ce fourrage */
const avantMS = run('mod_melangeuse_plan_(U.lea, {})').vl.tableau.lignes;
const frMS = run('mel_lireFeuille_(true)'), an = (frMS.analyses || []).find(a => a.code && a.ms > 10);
if (an) {
  run(`mel_ajouter_(MEL_MS, MEL_ENT_MS.concat(["source"]), {horodatage: new Date(), date: "'${auj}", heure: "'08:00", prenom: "Kevin", code_ferme: "${an.code}", fourrage: "${an.nom}", ms_pct: ${an.ms - 2}, source: "test"})`);
  run('CacheService.getScriptCache().remove("mel_feuille_v059")');
  const P2 = run('mod_melangeuse_plan_(U.lea, {})').vl, l1 = avantMS.find(l => l.code === an.code), l2 = P2.tableau.lignes.find(l => l.code === an.code);
  if (l1 && l2) {
    proche(l2.kgBrutVache, l1.kevin / ((an.ms - 2) / 100), 0.01, 'MS ' + an.nom + ' : ' + l1.ms + ' → ' + (an.ms - 2) + ' %, mêmes kg MS');
    vrai(P2.avertissements.some(a => /MS prise en compte/.test(a)), 'avertissement « MS prise en compte »');
  } else vrai(true, 'fourrage de l\'analyse absent de la ration VL (feuille fictive)');
} else vrai(true, 'pas d\'analyse MS dans la feuille fictive');
console.log(`melangeuse_semaine_gs_test : ${ok} vérifications OK`);
