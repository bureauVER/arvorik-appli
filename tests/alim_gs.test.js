/* Test hors ligne des scripts Apps Script Refus.gs et Melangeuse.gs (Node, sans Google).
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

/* ---------- scénario ---------- */
const paul = {prenom: 'Paul', role: 'salarie', droits: []}, lea = {prenom: 'Léa', role: 'chauffeur', droits: []}, kevin = {prenom: 'Kevin', role: 'kevin', droits: []};
ctx.U = {paul, lea, kevin};
const auj = run('Utilities.formatDate(new Date(), "Europe/Paris", "yyyy-MM-dd")');
/* v0.5.6 : ce test couvre la ration VL LUE dans la feuille (Pesee_VL) ; la ration VL calculée par l'appli est dans melangeuse_vl_gs_test.js */
run('ecrireReglageApi_(U.kevin, "melangeuse.vl_calcul", "feuille", "", "melangeuse")');

/* 1. médiane sans les extrêmes (R3), fonction réutilisable */
assert.strictEqual(run('alim_medianeTronquee_([1,2,3,4,5,6,7,8,9,100], 0.1)'), 5.5, '10 valeurs : 1 retirée en haut et en bas');
assert.strictEqual(run('alim_medianeTronquee_([10, 30, 20], 0.1)'), 20, 'moins de 10 valeurs : rien retiré');
assert.strictEqual(run('alim_medianeTronquee_([], 0.1)'), null);
assert.strictEqual(run('alim_medianeTronquee_(["", "x", 4, "6"], 0.1)'), 5, 'vides et textes ignorés');

/* 2. lecture de la feuille (lecture seule) */
const f = run('mel_lireFeuille_(true)');
assert.ok(f.reglageVache.vaches > 0, 'effectif VL lu dans Réglage vache');
assert.ok(f.ration100.length >= 3, 'Ration_100 lue');
const plan0 = run('mod_melangeuse_plan_(U.lea, {})');
const ids = plan0.tournees.map(t => t.id);
console.log('Tournées :', ids.join(', '));
assert.ok(ids.some(x => /^VL/.test(x)) && ids.includes('PREMIX') && ids.includes('PLEMY'), 'tournées VL, PREMIX, PLEMY');
const vl = plan0.tournees.find(t => /^VL/.test(t.id)), pm = plan0.tournees.find(t => t.id === 'PREMIX');
assert.ok(vl.lignes.every(l => /^(A\d{3}|P\d{2})$/.test(l.code)), 'codes ferme VL');
assert.ok(Math.abs(Object.values(pm.repartition).reduce((a, b) => a + b, 0) - 1) < 0.001, 'parts du prémix = 100 %');
assert.ok(/^\d{2}:\d{2}$/.test(vl.augeVide) && /^\d{2}:\d{2}$/.test(vl.demain), 'heures VL lues en texte');
if (!REEL) {
  assert.deepStrictEqual(pm.lignes.slice(0, 4).map(l => l.aliment), ['Ensilage de maïs', "Ensilage d'herbe", 'Foin', 'Paille'], 'ordre imposé du prémix');
  assert.ok(pm.lignes.some(l => l.lot === 'PREPA' && l.avant), 'additif de la prépa après la distribution des autres lots');
}
assert.strictEqual(plan0.validation.etat === 'attente' || plan0.validation.etat === 'aucune' || plan0.validation.etat === 'veille', true);
assert.deepStrictEqual(plan0.personnes.sort(), ['Kevin', 'Léa', 'Paul', 'Theo'].sort(), 'personnes = celles du socle');
console.log('Temps de référence (sans historique) :', JSON.stringify(plan0.tempsRef));
assert.strictEqual(plan0.tempsRef.VL.source, 'défaut');

/* 3. temps de référence : réglage (valeurs de l'ancienne feuille), puis médiane de l'historique */
run('ecrireReglageApi_(U.kevin, "melangeuse.ref_chargement_vl_min", "21", "", "melangeuse")');
run('ecrireReglageApi_(U.kevin, "melangeuse.ref_melange_vl_min", "7", "", "melangeuse")');
let tr = run('mel_tempsReference_()');
assert.deepStrictEqual([tr.VL.chargement, tr.VL.melange, tr.VL.source], [21, 7, 'réglage']);
const durees = [18, 19, 20, 20, 21, 22, 22, 23, 24, 125];
durees.forEach((d, k) => run(`mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, {horodatage: new Date(), date: "'${auj}", type: "fin", id_chargement: "H${k}#fin", tournee: "VL${k % 2 + 1}", duree_chargement_min: ${d}, duree_melange_min: ${k === 9 ? 40 : 5 + (k % 3)}})`));
tr = run('mel_tempsReference_()');
console.log('Temps de référence (10 chargements dont un de 125 min) :', JSON.stringify(tr.VL));
assert.strictEqual(tr.VL.chargement, 22, 'médiane sans le 125 et le 18 : (21 + 22) / 2 arrondi');
assert.strictEqual(tr.VL.melange, 6);
assert.ok(/médiane/.test(tr.VL.source));

/* 4. planning de Kevin (R7) : page HTML de l'appli planning, LECTURE SEULE */
const lundi = new Date(auj + 'T12:00:00'); lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
const d = Math.round((new Date(auj + 'T12:00:00') - lundi) / 86400000);
const iso = k => { const x = new Date(lundi); x.setDate(x.getDate() + k); return x.toISOString().slice(0, 10); };
const J14 = Array.from({length: 14}, (_, k) => ({iso: iso(k), l: 'j' + k}));
const TACHES = [{k: 'melangeuse', n: 1, l: 'Mélangeuse', jours: [{d, qui: 'Léa', t: '9h : mélangeuse, vaches laitières', eng: 'TAT', mo: 'matin'}, {d: (d + 1) % 7, qui: 'Paul', t: 'mélangeuse', eng: '', mo: ''}]},
  {k: 'traite', n: 1, l: 'Traite', jours: [{d, qui: 'Théo', t: 'Traite et vaches', eng: '', mo: 'matin'}]},
  {k: 'autre', n: 3, l: 'Divers', jours: [{d, qui: 'Paul', t: '!Génisses : repousser tous les refus', eng: '', mo: 'matin'}]}];
const USAGES = [{e: 'TAT', d, s: 'm', qui: 'Léa', t: 'mélangeuse', f: 'melangeuse'}];
const page = `<!doctype html><html><head><meta name="build" content="x"></head><body><script>\nconst DATA = [];\nconst ENG = {};\nconst USAGES = ${JSON.stringify(USAGES)};\nconst TACHES = ${JSON.stringify(TACHES)};\nconst J14 = ${JSON.stringify(J14)};\n</script></body></html>`;
PLANNING_REPONSES['https://planning.exemple/'] = page;
let info = run('mel_chauffeurInfo_()');
assert.strictEqual(info.source, '', 'sans PLANNING_URL : pas de planning, pas d\'erreur');
PROPS.setProperty('PLANNING_URL', 'https://planning.exemple/');
info = run('mel_chauffeurInfo_()');
console.log('Rôles du jour (page HTML) :', JSON.stringify(info));
assert.strictEqual(info.prenom, 'Léa'); assert.strictEqual(info.source, 'planning');
assert.deepStrictEqual(info.roles.vaches, ['Theo'], 'prénom du planning rapproché de celui de l\'appli (sans accent)');
assert.deepStrictEqual(info.roles.refus, ['Paul']);
assert.ok(appelsPlanning.every(a => a.methode === 'get' && !a.charge), 'planning seulement lu (GET, aucun envoi)');
/* format JSON documenté (roles.json) */
PLANNING_REPONSES['https://planning.exemple/roles.json'] = JSON.stringify({version: 1, jours: {[auj]: {melangeuse: ['Paul'], refus: 'Théo', vaches: ['Théo']}}});
PROPS.setProperty('PLANNING_URL', 'https://planning.exemple/roles.json');
info = run('mel_chauffeurInfo_()');
assert.deepStrictEqual([info.prenom, info.roles.refus[0], info.rolesSource], ['Paul', 'Theo', 'planning (json)']);
/* planning en panne → repli sur le choix manuel (dernier choisi) */
PROPS.setProperty('PLANNING_URL', 'https://planning.exemple/absent');
run(`mel_ajouter_(MEL_CHAUF, MEL_ENT_CHAUF, {horodatage: new Date(), date: "'2026-01-01", prenom: "Paul", choisi_par: "Kevin"})`);
info = run('mel_chauffeurInfo_()');
assert.deepStrictEqual([info.prenom, info.source, info.veille], ['Paul', 'veille', true], 'planning illisible : dernier choix manuel');
assert.ok(/404/.test(info.planningErreur));
/* choix fait aujourd'hui dans l'appli : passe avant le planning */
PROPS.setProperty('PLANNING_URL', 'https://planning.exemple/');
run(`mod_melangeuse_chauffeur_(U.lea, {prenom:'Léa'})`);
info = run('mel_chauffeurInfo_()');
assert.deepStrictEqual([info.prenom, info.source], ['Léa', 'manuel']);
assert.strictEqual(run('mel_chauffeurDuJour_()'), 'Léa');
/* v0.4.1 : fichier Drive « roles_planning.json » (écrit par la conversation du planning) passe avant le site */
FICHIERS_DRIVE['roles_planning.json'] = JSON.stringify({version: 1, jours: {[auj]: {melangeuse: ['Paul'], refus: ['Théo']}}});
run(`CacheService.getScriptCache().remove("mel_planning_" + "${auj}")`);
const nAppels = appelsPlanning.length;
const r41 = run(`mel_planningRoles_("${auj}")`);
assert.deepStrictEqual([r41.roles.melangeuse[0], r41.source], ['Paul', 'planning (json)']);
assert.strictEqual(appelsPlanning.length, nAppels, 'fichier Drive : aucune requête vers le site du planning');
PROPS.setProperty('PLANNING_FICHIER', 'f-roles_planning.json');
run(`CacheService.getScriptCache().remove("mel_planning_" + "${auj}")`);
assert.deepStrictEqual(run(`mel_planningRoles_("${auj}")`).roles.refus, ['Theo']);
assert.throws(() => run(`mod_melangeuse_chauffeur_(U.lea, {prenom:'Paul'})`), /Seul Kevin/);
/* v0.5 : formats voisins de roles_planning.json acceptés (rôles avec accents, liste de jours, texte « A et B », objets) */
const formats = [
  {version: 1, jours: {'2026-12-08': {melangeuse: ['Kevin'], refus: ['Kevin'], vaches: ['Paul']}}},
  {jours: [{date: '2026-12-08', 'Mélangeuse': 'Kevin', 'Refus': 'Kevin', vaches: 'Paul et Théo'}]},
  {'2026-12-08': {roles: {melangeuse: [{prenom: 'Kevin'}], refus: 'Kevin'}}},
  [{date: '08/12/2026', melangeuse: 'Kevin', refus: ['Kevin']}]
];
formats.forEach((f, i) => {
  const r = run(`mel_planningRolesDuJour_(mel_planningExtraire_(${JSON.stringify(JSON.stringify(f))}), "2026-12-08", MEL_PLANNING_ROLES_DEFAUT, mel_planningNoms_())`);
  assert.deepStrictEqual([r.melangeuse, r.refus], [['Kevin'], ['Kevin']], 'format roles_planning n° ' + (i + 1) + ' : Kevin mélangeuse + refus le 08/12');
  if (i === 1) assert.deepStrictEqual(r.vaches, ['Paul', 'Theo']);
});

/* 5. refus (R1, R2, R4, R5) puis lecture côté mélangeuse (R13) */
const j0 = run('mod_refus_jour_(U.paul, {})');
console.log('Consommation horaire (ration du jour / 24) :', JSON.stringify(j0.consoH));
assert.ok(j0.consoH.VL_BREHAND > 0, 'consommation VL = ration du jour / 24');
assert.strictEqual(j0.chauffeur, 'Léa'); assert.ok(j0.tempsRef.VL.chargement > 0);
run('ecrireReglageApi_(U.kevin, "refus.conso_kg_h_prepa", "25", "", "refus")');
assert.strictEqual(run('refus_consoHoraire_()').PREPA, 25, 'réglage de Kevin prioritaire');
run(`mod_refus_enregistrer_(U.paul, {id:'R1', lot:'VL_BREHAND', heure:'07:42', kgRestant:500, consoKgH:250, resteMin:120, fin:'09:42', chauffe:'non', gratte:'non', cas:3,
  consigne:'Laisse et repousse', impose:true, message:'Ne charge pas avant 9 h 15.', pasAvant:'09:15', typeChauffeur:'pas_avant',
  photos:{entree:{base64:'${Buffer.from('jpeg').toString('base64')}', type:'image/jpeg'}, fond:null}, raisons:{entree:'', fond:'Appareil en panne'}, exemples:{}})`);
run(`mod_refus_enregistrer_(U.paul, {id:'R1', lot:'VL_BREHAND', kgRestant:1, chauffe:'non', cas:3, consigne:'x'})`);   // renvoi : ignoré
run(`mod_refus_enregistrer_(U.paul, {id:'R2', lot:'PREPA', heure:'07:50', kgRestant:10, consoKgH:25, resteMin:24, fin:'08:14', chauffe:'oui', gratte:'oui', cas:1, consigne:"Nettoie toute l'auge", impose:true, message:'Prépare maintenant', pasAvant:'', typeChauffeur:'maintenant', photos:{}, raisons:{entree:'Urgence', fond:'Urgence'}})`);
assert.throws(() => run(`mod_refus_enregistrer_(U.paul, {id:'R3', lot:'PREPA', chauffe:'non', cas:1})`), /kg brut/);
assert.throws(() => run(`mod_refus_enregistrer_(U.paul, {id:'R4', lot:'PREPA', kgRestant:5, chauffe:'non', cas:6})`), /Cas/);
const j = run('mod_refus_jour_(U.kevin, {})');
assert.strictEqual(j.lots.VL_BREHAND.dernier.pasAvant, '09:15');
assert.strictEqual(j.lots.VL_BREHAND.dernier.kgRestant, 500);
assert.strictEqual(j.lots.VL_BREHAND.dernier.resteMin, 120);
assert.strictEqual(j.lots.VL_BREHAND.dernier.photos, 1);
assert.deepStrictEqual([j.lots.PREPA.grattage.jours, j.lots.PREPA.grattage.sur7], [0, 1], 'grattage noté par la question du matin, compté sur 7 jours');
assert.strictEqual(BASE.getSheetByName('Refus')._lignes().length, 3, '2 refus (le renvoi est ignoré) + en-tête');
run(`mod_refus_fait_(U.paul, {id:'R2', lot:'PREPA', grattage:true})`);
assert.strictEqual(run('mod_refus_jour_(U.kevin, {})').lots.PREPA.grattage.sur7, 1, 'deux grattages le même jour = 1 jour');
const plan1 = run('mod_melangeuse_plan_(U.lea, {})');
assert.strictEqual(plan1.refus.VL_BREHAND.fin, '09:42', 'la mélangeuse voit l\'heure de fin des refus (R13)');
assert.deepStrictEqual(plan1.refus.VL_BREHAND.photoIds, [], 'pas d\'identifiant de photo pour le chauffeur');
assert.strictEqual(plan1.chauffeur, 'Léa');

/* 6. pesées (NET), fin, consommations, durée de mélange */
ctx.PM = vm.runInContext('(' + JSON.stringify(pm) + ')', ctx);
pm.lignes.forEach((l, i) => run(`mod_melangeuse_pesee_(U.lea, {id:'C1', tournee:'PREMIX', ordre:${i + 1}, code:'${l.code}', aliment:PM.lignes[${i}].aliment, lot:'${l.lot || ''}', cible:${l.cible}, net:${Math.round(l.cible * 1.01)}, ecart:1, tolerance:${l.cible < 100 || l.lot ? 5 : 2}, lecture:'net', horsTolerance:false, heure:'09:1${i}', photo:null, raison:'Urgence'})`));
run(`mod_melangeuse_pesee_(U.lea, {id:'C1', tournee:'PREMIX', ordre:1, code:'${pm.lignes[0].code}', aliment:'x', cible:1, net:1})`);   // renvoi ignoré
const lignesFin = pm.lignes.map((l, i) => ({ordre: i + 1, code: l.code, aliment: l.aliment, lot: l.lot || '', ms: l.ms, net: Math.round(l.cible * 1.01)}));
ctx.FIN = {id: 'C1', tournee: 'PREMIX', date: auj, debut: '09:00', finChargement: '09:20', fin: '09:50', dureeChargementMin: 15, dureeMelangeMin: 6, dureeTotaleMin: 50, horsTolerance: 0,
  etapes: [], lignes: lignesFin, repartition: pm.repartition, animauxLots: pm.animauxLots, jours: pm.jours};
const plan2 = run('mod_melangeuse_fin_(U.lea, FIN)');
run('mod_melangeuse_fin_(U.lea, FIN)');   // renvoi ignoré
assert.ok(plan2.faits.PREMIX, 'tournée marquée faite');
const CH = BASE.getSheetByName('Chargements')._lignes(), eCh = CH[0];
const finRow = CH.find(r => r[eCh.indexOf('id_chargement')] === 'C1#fin');
assert.strictEqual(finRow[eCh.indexOf('duree_melange_min')], 6, 'durée de mélange enregistrée (sert aux médianes)');
assert.strictEqual(CH.filter(r => String(r[eCh.indexOf('id_chargement')]).startsWith('C1#')).length, pm.lignes.length + 1, 'pesées + fin, renvois ignorés');
assert.ok(CH.slice(1).filter(r => String(r[eCh.indexOf('id_chargement')]).startsWith('C1#') && r[eCh.indexOf('type')] === 'aliment').every(r => r[eCh.indexOf('lecture')] === 'net'), 'pesée en NET');
const C = BASE.getSheetByName('Consommations_jour')._lignes();
const ent = C[0], col = n => ent.indexOf(n);
const total = C.slice(1).reduce((a, r) => a + r[col('kg_brut_charge')], 0), charge = lignesFin.reduce((a, l) => a + l.net, 0);
console.log('Consommations_jour :', C.length - 1, 'lignes ; kg chargés', charge, '; kg répartis', Math.round(total));
assert.ok(Math.abs(total - charge) < 2, 'tout le chargé est réparti entre les lots');
assert.ok(C.slice(1).every(r => r[col('jours_couverts')] === pm.jours), 'jours couverts du prémix');
assert.ok(!JSON.stringify(C).match(/€|prix|eur\b/i), 'aucun prix');

/* 7. bouses, MS, validation (8 h 30) */
run(`mod_melangeuse_bouses_(U.paul, {lot:'VL_BREHAND', niveau:'normales', photo:null, raison:'Animal dangereux'})`);
assert.throws(() => run(`mod_melangeuse_bouses_(U.paul, {niveau:'molles'})`));
const fourrage = plan0.ms.fourrages[0];
/* v0.5.6b : plus de 2 points d'écart avec l'analyse → 2e analyse obligatoire, moyenne des deux */
assert.throws(() => run(`mod_melangeuse_ms_(U.lea, {code:'${fourrage.code}', fourrage:'x', vide:0, frais:100, sec:40.5, msVigueur:${fourrage.ms}, photo:null, raison:'Autre'})`), /2e analyse/);
const p3 = run(`mod_melangeuse_ms_(U.lea, {code:'${fourrage.code}', fourrage:'x', vide:0, frais:100, sec:40.5, vide2:0, frais2:100, sec2:39.5, msVigueur:${fourrage.ms}, photo:null, raison:'Autre'})`);
assert.strictEqual(p3.ms.faites[fourrage.code].ms, 40, 'moyenne des 2 analyses (40,5 et 39,5)');
const p3b = run(`mod_melangeuse_ms_(U.lea, {code:'${fourrage.code}', fourrage:'x', vide:0, frais:100, sec:${fourrage.ms + 1}, msVigueur:${fourrage.ms}, photo:null, raison:'Autre'})`);
assert.strictEqual(p3b.ms.faites[fourrage.code].ms, fourrage.ms + 1, '1 point d\'écart : une seule analyse suffit');
run(`mod_melangeuse_ms_(U.lea, {code:'${fourrage.code}', fourrage:'x', vide:0, frais:100, sec:40, vide2:0, frais2:100, sec2:40, msVigueur:${fourrage.ms}, photo:null, raison:'Autre'})`);
assert.throws(() => run(`mod_melangeuse_valider_(U.lea, {decision:'Validée'})`), /Seul Kevin/);
const p4 = run(`mod_melangeuse_valider_(U.kevin, {decision:'Validée', commentaire:'ok'})`);
assert.strictEqual(p4.validation.etat, 'validee');
assert.strictEqual(p4.validation.compoChangee, false);
assert.ok(/mel_reglage_\("melangeuse\.heure_limite", "08:30"\)/.test(fs.readFileSync(path.join(racine, 'apps-script/Melangeuse.gs'), 'utf8')), 'limite par défaut 8 h 30 (R8)');

/* 8. v0.5 « mardi 08/12 » : Kevin fait les refus ET la mélangeuse (rôles lus dans roles_planning.json) */
{
  const CHF = BASE.getSheetByName('Chauffeur du jour');   // le choix manuel d'aujourd'hui (Léa) passerait avant le planning : on le retire
  const LC = CHF._lignes(), iDate = LC[0].indexOf('date');
  for (let i = LC.length - 1; i > 0; i--) if (String(LC[i][iDate]).replace(/^'/, '') === auj) LC.splice(i, 1);
  FICHIERS_DRIVE['roles_planning.json'] = JSON.stringify({version: 1, jours: {[auj]: {melangeuse: ['Kevin'], refus: ['Kevin'], vaches: ['Paul']}}});
  const jk = run('mod_refus_jour_(U.kevin, {})');
  assert.deepStrictEqual([jk.chauffeur, jk.roles.refus, jk.roles.melangeuse], ['Kevin', ['Kevin'], ['Kevin']], 'refus : Kevin chauffeur et refus du jour (planning)');
  run(`mod_refus_enregistrer_(U.kevin, {id:'RK1', lot:'VL_BREHAND', heure:'06:45', kgRestant:700, consoKgH:200, resteMin:210, fin:'10:15', chauffe:'non', gratte:'oui', cas:3,
    consigne:'Laisse les refus', impose:true, message:'Ne charge pas avant 9 h 49.', pasAvant:'09:49', typeChauffeur:'pas_avant', photos:{}, raisons:{entree:'Urgence', fond:'Urgence'}, exemples:{}})`);
  const pk = run('mod_melangeuse_plan_(U.kevin, {})');
  assert.deepStrictEqual([pk.chauffeur, pk.chauffeurSource], ['Kevin', 'planning'], 'mélangeuse : Kevin chauffeur du jour (planning)');
  assert.strictEqual(pk.refus.VL_BREHAND.fin, '10:15', 'la mélangeuse de Kevin voit ses propres refus');
  const pv = run('mod_melangeuse_valider_(U.kevin, {decision:"Validée", commentaire:"mardi"})');
  assert.strictEqual(pv.validation.etat, 'validee');
  const tv = pk.tournees.find(t => /^VL/.test(t.id));
  ctx.TV = vm.runInContext('(' + JSON.stringify(tv) + ')', ctx);
  tv.lignes.forEach((l, i) => run(`mod_melangeuse_pesee_(U.kevin, {id:'CK', tournee:TV.id, ordre:${i + 1}, code:'${l.code}', aliment:TV.lignes[${i}].aliment, lot:'', cible:${l.cible}, net:${Math.round(l.cible)}, ecart:0, tolerance:2, lecture:'net', horsTolerance:false, heure:'09:5${i % 10}', photo:null, raison:'Urgence'})`));
  ctx.FINK = {id: 'CK', tournee: tv.id, date: auj, debut: '09:50', finChargement: '10:10', fin: '10:16', dureeChargementMin: 20, dureeMelangeMin: 6, dureeTotaleMin: 26, horsTolerance: 0,
    etapes: [], lignes: tv.lignes.map((l, i) => ({ordre: i + 1, code: l.code, aliment: l.aliment, lot: '', ms: l.ms, net: Math.round(l.cible)})), repartition: tv.repartition, animauxLots: tv.animauxLots, jours: tv.jours || 1};
  const pf = run('mod_melangeuse_fin_(U.kevin, FINK)');
  assert.ok(pf.faits[tv.id] && pf.faits[tv.id].chauffeur === 'Kevin', 'tournée VL faite par Kevin');
  const CJ = BASE.getSheetByName('Consommations_jour')._lignes(), eJ = CJ[0];
  assert.ok(CJ.some(r => r[eJ.indexOf('id_chargement')] === 'CK' && r[eJ.indexOf('code_lot')] === 'VL_BREHAND'), 'consommations VL écrites (lues par les stocks)');
  console.log('Mardi 08/12 (simulé) : Kevin refus + mélangeuse : OK (planning, refus, validation, pesées, fin, consommations).');
}

/* 9. v0.5 : ration du jour automatique (effectif Horizon, MS), ration validée pour les stocks, propositions des nutritionnistes */
{
  const vito = {prenom: 'Vitalac', role: 'nutritionniste', droits: ['ration']}, gou = {prenom: 'Le Gouessant', role: 'nutritionniste', droits: ['ration']};
  ctx.U.vito = vito; ctx.U.gou = gou;
  const fz = run('mel_lireFeuille_()'), nF = fz.reglageVache.vaches;
  run(`stocksEffectifsHorizon_ = function () { return {date: "${auj}", source: "Horizon (test)", valeurs: {"Bréhand – Vache en lait": ${nF + 10}}, erreur: ""}; }`);
  const fourrage = fz.analyses.find(a => a.code && a.ms);
  assert.throws(() => run(`mod_ration_ms_(U.kevin, {code: '${fourrage.code}', fourrage: 'x', ms: ${fourrage.ms + 4}, msVigueur: ${fourrage.ms}, source: 'analyse labo'})`), /2e analyse/);
  run(`mod_ration_ms_(U.kevin, {code: '${fourrage.code}', fourrage: 'x', ms: ${fourrage.ms + 4}, ms2: ${fourrage.ms + 4}, msVigueur: ${fourrage.ms}, source: 'analyse labo'})`);
  assert.throws(() => run(`mod_ration_ms_(U.lea, {code: '${fourrage.code}', ms: 30})`), /Seul Kevin/);
  const pk = run('mod_melangeuse_plan_(U.kevin, {})'), rj = pk.rationJour;
  assert.ok(rj && rj.change, 'ration du jour recalculée');
  assert.ok(rj.changements.some(c => c.type === 'effectif') && rj.changements.some(c => c.type === 'ms'), 'effectif Horizon et nouvelle MS pris en compte');
  const tF = pk.tournees.find(t => /^VL/.test(t.id)), tC = rj.tournees.find(t => /^VL/.test(t.id));
  const lF = tF.lignes.find(l => l.code !== fourrage.code), lC = tC.lignes.find(l => l.code === lF.code);
  assert.ok(Math.abs(lC.cible - Math.round(lF.cible * (nF + 10) / nF)) <= 1, 'VL × effectif Horizon ÷ effectif feuille');
  const r100 = rj.ration100.find(a => a.code === fourrage.code);
  if (r100) assert.ok(r100.change && Math.abs(r100.kgBrut - r100.kgMS / ((fourrage.ms + 4) / 100)) < 0.02, 'kg brut = kg MS ÷ nouvelle MS');
  assert.strictEqual(run('mod_melangeuse_plan_(U.lea, {})').rationJour, null, 'le chauffeur ne reçoit pas le calcul');
  /* Kevin valide la ration CALCULÉE : la mélangeuse charge celle-là, les stocks la lisent */
  const pv = run('mod_melangeuse_valider_(U.kevin, {decision: "Validée", choix: "calculee"})');
  assert.strictEqual(pv.validation.choix, 'calculee');
  assert.strictEqual(pv.tournees.find(t => /^VL/.test(t.id)).lignes.find(l => l.code === lF.code).cible, lC.cible, 'chargement = ration calculée validée');
  const rv = run('mel_rationValidee_()');
  assert.ok(/ration validée par Kevin/.test(rv.source) && rv.lots.VL_BREHAND.animaux === nF + 10 && rv.lots.VL_BREHAND.aliments[lF.code] > 0, 'ration validée pour les stocks');
  /* propositions : nutritionniste propose (sans prix), voit seulement les siennes ; seul Kevin décide */
  assert.throws(() => run(`mod_ration_proposer_(U.lea, {lot: 'VL_BREHAND', aliments: [{aliment: 'x', kgMS: 1}]})`), /Seuls Kevin/);
  assert.throws(() => run(`mod_ration_proposer_(U.vito, {lot: 'VL_BREHAND', aliments: [{aliment: 'Maïs', kgMS: 12}], commentaire: 'à voir avec le prix du soja'})`), /Pas de prix/);
  const e1 = run(`mod_ration_proposer_(U.vito, {lot: 'VL_BREHAND', aliments: [{code: 'A130', aliment: 'Maïs', kgMS: 12.5}, {aliment: 'Soja', kgMS: 2.4}], commentaire: 'plus de maïs'})`);
  assert.ok(/^P-\d{8}-VI-01$/.test(e1.nouvelle), 'identifiant lisible par la Partie Kevin : ' + e1.nouvelle);
  run(`mod_ration_proposer_(U.gou, {lot: 'PREPA', aliments: [{aliment: 'Foin', kgMS: 9}]})`);
  const eV = run('mod_ration_etat_(U.vito, {})'), eK = run('mod_ration_etat_(U.kevin, {})');
  assert.deepStrictEqual(eV.propositions.map(x => x.prenom), ['Vitalac'], 'un nutritionniste ne voit que ses propositions');
  assert.strictEqual(eK.propositions.length, 2); assert.ok(eK.actuelles.VL_BREHAND.length > 0, 'ration actuelle pour comparer');
  const mot = (JSON.stringify(eV).match(/.{0,30}(€|prix|mca|cout|coût).{0,30}/i) || [])[0]; assert.ok(!mot, "aucun prix ni MCA pour un nutritionniste : " + mot);
  assert.throws(() => run(`mod_ration_decider_(U.vito, {id: '${e1.nouvelle}', decision: 'acceptée'})`), /Seul Kevin/);
  const eD = run(`mod_ration_decider_(U.kevin, {id: '${e1.nouvelle}', decision: 'acceptée', commentaire: 'on essaie lundi'})`);
  assert.strictEqual(eD.propositions.find(x => x.id === e1.nouvelle).statut, 'acceptée');
  console.log('v0.5 ration : calculée (effectif Horizon + MS) validée par Kevin, lue par les stocks ; propositions sans prix : OK.');
}

/* Kevin voit les photos ; pas le chauffeur */
assert.throws(() => run(`mod_refus_photo_(U.lea, {id:'photo1'})`), /réservées/);
console.log('Onglets de la base :', BASE._onglets.map(s => s.nom).join(', '));
console.log('Photos déposées :', fichiers.join(', '));
console.log('OK : tous les tests passent ; le Sheet de la mélangeuse n\'a reçu aucune écriture ; le planning a seulement été lu.');
