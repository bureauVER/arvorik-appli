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
DateVm = vm.runInContext('Date', ctx);
MEL = fauxClasseur(brut, true); BASE = fauxClasseur({}, false);
const racine = path.join(__dirname, '..');
['apps-script/Api.gs', 'apps-script/Refus.gs', 'apps-script/Melangeuse.gs'].forEach(f => vm.runInContext(fs.readFileSync(path.join(racine, f), 'utf8'), ctx, {filename: f}));
const run = code => { const r = vm.runInContext(code, ctx); return r && typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r; };   // copie : objets du contexte vm → objets Node

/* =====================================================================
   v0.5.6 – Ration VL calculée par l'appli (tests/melangeuse_vl_gs_test.js)
   Feuille FICTIVE + onglets Historique et Historique rations fictifs. Vérifie : % du jour (même calcul que
   l'ancienne feuille, auge vide des refus), anticipation la veille du prémix, 2 mélangeuses, mélangeuse 2 =
   besoin − mélangeuse 1 faite dans l'ancienne feuille, ordre gardé, réglages du jour, feuille jamais écrite.
   ===================================================================== */
const paul = {prenom: 'Paul', role: 'salarie', droits: []}, lea = {prenom: 'Léa', role: 'chauffeur', droits: []}, kevin = {prenom: 'Kevin', role: 'kevin', droits: []};
ctx.U = {paul, lea, kevin};
const fr = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
const auj = run('Utilities.formatDate(new Date(), "Europe/Paris", "yyyy-MM-dd")');
const hier = run('Utilities.formatDate(new Date(new Date().getTime() - 864e5), "Europe/Paris", "yyyy-MM-dd")');
const nowMin = run('mel_min_(Utilities.formatDate(new Date(), "Europe/Paris", "HH:mm"))');
let ok = 0; const vrai = (c, m) => { assert.ok(c, m); ok++; }, egal = (a, b, m) => { assert.strictEqual(a, b, m); ok++; }, proche = (a, b, tol, m) => { assert.ok(Math.abs(a - b) <= tol, m + ' : ' + a + ' au lieu de ' + b); ok++; };

/* feuille fictive + Historique (journée VL d'hier archivée) + Historique rations (prémix d'hier) */
const fixtureVL = require('./alim_feuille_fictive.js')();
const histo = [['HISTORIQUE'], ['Date', 'Lot', 'Opérateur', 'Bovins', '% du jour', 'Minéral', 'Herbe', 'Soja', 'Farine', 'Paille', 'Maïs', 'Eau', 'kg brut/VL', 'Rumination', 'Lait 50-200', 'Bouses', 'Remarques', 'Debut chargement', 'Distribution', '% reellement distribue']];
histo.push([{__d: hier + 'T00:00:00'}, 'VL', 'Paul', 100, 1.02, '', '', '', '', '', '', '', 54.39, '', '', 'normales', '', {__d: hier + 'T10:06:00'}, {__d: hier + 'T10:46:00'}, 1.05]);
const hr = [['Date', 'Heure distribution', 'Lot', 'Melangeuse', 'Ligne', 'Aliment ou etape', 'Prevu (kg)', 'Charge ou sorti (kg)', 'Ecart', 'Operateur', 'Animaux', 'Jours couverts', 'Cle', 'Heure de saisie']];
hr.push([fr(hier), '11:07', 'Premix genisses et taries', '1', 'Aliment', 'Ensilage de maïs', '1 500', '1 495', '', 'Kevin', '65', '2', hier + '|434333533|1', '11:07']);
fixtureVL['Historique'] = histo; fixtureVL['Historique rations'] = hr;
MEL = fauxClasseur(fixtureVL, true);
const BASE_KG = 1.1 + 34 + 13 + 3.4 + 0.3;   // Ration_100 fictive : kg brut / VL à 100 %

/* v0.5.9 : ce test garde le calcul « jour » de la v0.5.6 (réglage melangeuse.vl_planning = jour) ; le mode « semaine » : tests/melangeuse_semaine_gs_test.js */
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_planning", "jour", "", "melangeuse")');
/* 1. sans refus : ration provisoire (vitesse d'hier sur 24 h) */
let P = run('mod_melangeuse_plan_(U.lea, {})');
vrai(P.vl && !P.vl.erreur, 'calcul VL fait : ' + JSON.stringify(P.vl && P.vl.erreur));
egal(P.validation.etat, 'auto', 'plus de validation chaque jour pour la VL');
egal(P.vl.precedent.source, 'feuille', 'distribution d\'hier lue dans l\'Historique de l\'ancienne feuille');
egal(P.vl.precedent.kg, 5439, 'kg d\'hier = kg brut/VL × bovins');
egal(P.vl.precedent.debut, '10:46', 'heure de la 1re distribution d\'hier');
egal(P.vl.rhoSource, 'attente_refus');
egal(P.vl.refus, null);
vrai(P.vl.rythme.connu && !P.vl.rythme.jourPremix && P.vl.rythme.demainPremix, 'prémix hier (tous les 2 jours) : demain jour prémix');
const vl0 = P.tournees.filter(t => /^VL/.test(t.id));
vrai(vl0.length >= 1 && vl0.every(t => t.calcul === 'appli'), 'tournées VL calculées par l\'appli');
vrai(P.tournees.some(t => t.id === 'PREMIX') && P.tournees.some(t => t.id === 'PLEMY'), 'prémix et Plémy restent ceux de la feuille');
egal(vl0[0].lignes.map(l => l.aliment).join(' > '), "Paille > Minéral > Ensilage d'herbe > Correcteur azoté > Ensilage de maïs", 'ordre de base : paille, minéral, (mélange), herbe, correcteur, maïs');

/* 2. refus notés : auge vide 9 h → % du jour recalculé (même calcul que l'ancienne feuille + 3 % de marge) */
run(`mel_ajouter_(REFUS_ONGLET, REFUS_ENTETES, {horodatage: new Date(), date: "'${auj}", heure: "'06:10", prenom: "Paul", id: "R1", code_lot: "VL_BREHAND", lot: "VL", kg_restant: 400, reste_min: 170, heure_fin: "'09:00", chauffe: "non", cas: 1, consigne: "ok", type_message: "maintenant"})`);
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_max_kg", "5000", "", "melangeuse")');
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_max_ajuste_kg", "5500", "", "melangeuse")');
P = run('mod_melangeuse_plan_(U.lea, {})');
const hc = (540 - (646 - 1440)) / 60, rho = 54.39 / hc, H = (450 + 1440 - 540) / 60;
const besoin = rho * H * 1.03 * 100, antic = Math.max(0, rho * 24 * 1.03 * 100 - 5000), total = besoin + antic;
console.log('VL :', JSON.stringify({pct: P.vl.pct, besoin: P.vl.besoin, anticipation: P.vl.anticipation, total: P.vl.total, nb: P.vl.nb, mel: P.vl.melangeuses.map(m => m.total), avert: P.vl.avertissements}));
egal(P.vl.rhoSource, 'refus');
proche(P.vl.heuresCouvertes, Math.round(hc * 10) / 10, 0.01, 'heures couvertes = auge vide − distribution d\'hier');
egal(P.vl.heures.debutMange, '09:00', 'la ration du jour commence à être mangée quand l\'auge sera vide');
proche(P.vl.besoin, besoin, 1, 'besoin du jour');
proche(P.vl.anticipation, antic, 1, 'avance pour demain (jour prémix, une seule mélangeuse au plus 5 000 kg)');
proche(P.vl.total, total, 1, 'total du jour');
egal(P.vl.nb, 2, 'besoin > 5 000 kg : 2 mélangeuses');
const v1 = P.tournees.find(t => t.id === 'VL1'), v2 = P.tournees.find(t => t.id === 'VL2');
vrai(v1 && v2, 'VL1 et VL2');
const tot = t => t.lignes.reduce((a, l) => a + l.cible, 0);
proche(tot(v1) + tot(v2), total, 3, 'les 2 mélangeuses font le total');
vrai(tot(v1) <= 5500 && tot(v2) <= 5500, 'chaque mélangeuse sous le plafond');
const pm = v1.lignes.find(l => /maïs/.test(l.aliment)).cible / tot(v1);
proche(pm, 34 / BASE_KG, 0.002, 'proportions de la ration de base gardées');

/* 3. mélangeuse 1 faite dans l'ANCIENNE feuille (Historique rations) → V2, décision 2 de Kevin (plus de report) : la mélangeuse 2 a les
   proportions de la ration ; seul son TOTAL tient compte de ce qui est déjà chargé (avant : besoin − déjà chargé, aliment par aliment) */
const fait1 = {'Paille': 80, 'Ensilage de maïs': 2300, "Ensilage d'herbe": 800, 'Correcteur azoté': 220, 'Minéral': 25};
Object.keys(fait1).forEach(a => hr.push([fr(auj), '07:40', 'Vaches laitieres', '1', 'Aliment', a, '', String(fait1[a]).replace(/\B(?=(\d{3})+(?!\d))/g, ' '), '', 'Paul', '100', '1', auj + '|994265344|1', '07:30']));
hr.push([fr(auj), '07:40', 'Vaches laitieres', '1', 'TOTAL', 'Total charge', '', '3 425', '', 'Paul', '100', '1', auj + '|994265344|1', '']);
MEL = fauxClasseur(fixtureVL, true);
P = run('mod_melangeuse_plan_(U.lea, {})');
const w1 = P.tournees.find(t => t.id === 'VL1'), w2 = P.tournees.find(t => t.id === 'VL2');
vrai(w1 && w1.faitAilleurs && w1.faitAilleurs.source === 'feuille' && !w1.lignes.length, 'VL1 faite dans l\'ancienne feuille');
egal(P.faits.VL1.source, 'feuille'); egal(P.faits.VL1.total, 3425);
egal(P.vl.dejaCharge, 3425);
w2.lignes.forEach(l => { const att = {'Paille': 1.1, 'Ensilage de maïs': 34, "Ensilage d'herbe": 13, 'Correcteur azoté': 3.4, 'Minéral': 0.3}[l.aliment] / BASE_KG * (P.vl.total - 3425); proche(l.cible, att, 0.6, 'mélangeuse 2 · ' + l.aliment); });
egal(w2.lignes.length, 5, 'les 5 aliments'); proche(tot(w2), P.vl.total - 3425, 3, 'mélangeuse 2 : total = total du jour − déjà chargé');
egal(P.vl.heures.mel1, '07:40', 'heure de la mélangeuse 1 = celle faite');

/* 4. ordre de chargement : choisi sur le téléphone, repris la fois suivante */
const ordre = w2.lignes.map(l => l.cle).reverse();
run(`mod_melangeuse_ordre_(U.lea, {ordre: ${JSON.stringify(ordre)}, sansPlan: true})`);
P = run('mod_melangeuse_plan_(U.paul, {})');
egal(P.tournees.find(t => t.id === 'VL2').lignes.map(l => l.cle).join(','), ordre.join(','), 'ordre gardé');

/* 5. réglages du jour : heures, nombre de mélangeuses ; % forcé = Kevin seul */
assert.throws(() => run('mod_melangeuse_vljour_(U.lea, {pctForce: "110"})'), /Seul Kevin/); ok++;
P = run('mod_melangeuse_vljour_(U.lea, {demain: "08:30"})');
egal(P.vl.heures.demain, '08:30');
vrai(P.vl.heures.aCouvrir > H, 'distribution de demain plus tard : plus d\'heures à couvrir');
P = run('mod_melangeuse_vljour_(U.kevin, {pctForce: "100"})');
egal(P.vl.pct, 100, '% forcé par Kevin'); egal(P.vl.pctForce, 100);
P = run('mod_melangeuse_vljour_(U.kevin, {pctForce: "auto", demain: "auto"})');
proche(P.vl.besoin, besoin, 1, 'retour au calcul');

/* 6. chargement de l'appli pas fini : pas compté tout de suite ; fini : compté */
if (nowMin > 70) {
  const h = m => run(`mel_hhmm_(${m})`);
  run(`mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, {horodatage: new Date(), date: "'${auj}", heure: "'${h(nowMin - 5)}", type: "aliment", id_chargement: "CX-VL2#1", tournee: "VL2", chauffeur: "Léa", ordre: 1, code_ferme: "A902", aliment: "Ensilage de maïs", pese_net_kg: 1000})`);
  P = run('mod_melangeuse_plan_(U.lea, {})');
  egal(P.vl.dejaCharge, 3425, 'pesées en cours (il y a 5 min) : pas encore comptées');
  run(`mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, {horodatage: new Date(), date: "'${auj}", heure: "'${h(nowMin)}", type: "fin", id_chargement: "CX-VL2#fin", tournee: "VL2", chauffeur: "Léa", pese_net_kg: 1000, fin_distribution: "'${h(nowMin)}", animaux: 100})`);
  P = run('mod_melangeuse_plan_(U.lea, {})');
  egal(P.vl.dejaCharge, 4425, 'chargement fini dans l\'appli : compté');
  vrai(P.vl.avertissements.some(a => /il manque/.test(a)), 'il manque de la ration : la page le dit');
}

/* 7. lecture du jour suivant : la distribution d'hier vient aussi de l'appli */
const p2 = run('mel_vlPrecedent_(mel_lireFeuille_(true), "Europe/Paris", Utilities.formatDate(new Date(new Date().getTime() + 864e5), "Europe/Paris", "yyyy-MM-dd"))');
if (nowMin > 70) { egal(p2.date, auj); vrai(/appli/.test(p2.source), 'demain : la journée d\'aujourd\'hui (appli + ancienne feuille) sert de base : ' + p2.source); }

/* 8. la feuille mélangeuse n'a jamais été écrite (le faux classeur lève une erreur à la moindre écriture) */
console.log(`melangeuse_vl_gs_test : ${ok} vérifications OK`);
