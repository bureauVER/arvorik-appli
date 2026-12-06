/* Test du code Apps Script de la Partie Kevin (apps-script-kevin/Code.gs) avec des simulations Node
   de SpreadsheetApp, DriveApp, PropertiesService, Utilities, ContentService.
   Lancer : node --test tests/kevin_api.test.js
   Toutes les données sont INVENTÉES (exemple). Aucun vrai chiffre. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const CODE = fs.readFileSync(path.join(__dirname, '..', 'apps-script-kevin', 'Code.gs'), 'utf8');

/* ---------- simulations ---------- */
function fmtParis(d, tz, f) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: tz || 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(d).map(x => [x.type, x.value]));
  return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
}
function iter(list) { let i = 0; return {hasNext: () => i < list.length, next: () => list[i++]}; }

function fauxSheet(nom, valeurs) {
  const sh = {
    nom, v: valeurs.map(r => r.slice()),
    getName: () => nom,
    getLastRow: () => sh.v.length,
    getDataRange: () => ({getValues: () => sh.v.map(r => r.slice())}),
    appendRow: r => { sh.v.push(r.slice()); },
    getRange: (r, c, nr = 1, nc = 1) => {
      const rg = {
        getValues: () => sh.v.slice(r - 1, r - 1 + nr).map(l => l.slice(c - 1, c - 1 + nc)),
        setValues: vals => { vals.forEach((l, i) => { while (sh.v.length < r + i) sh.v.push([]); l.forEach((x, j) => { sh.v[r - 1 + i][c - 1 + j] = x; }); }); return rg; },
        setValue: x => { while (sh.v.length < r) sh.v.push([]); sh.v[r - 1][c - 1] = x; return rg; },
        setNumberFormat: () => rg, setFontWeight: () => rg, setDataValidation: () => rg, insertCheckboxes: () => rg
      };
      return rg;
    },
    setName: n => { sh.nom = n; nom = n; return sh; }, setFrozenRows: () => {}, setColumnWidth: () => {}
  };
  sh.getName = () => sh.nom;
  return sh;
}
function fauxClasseur(id, nom, onglets) {
  const sheets = Object.entries(onglets).map(([n, v]) => fauxSheet(n, v));
  return {
    id, nom, sheets,
    getId: () => id, getName: () => nom,
    getSheets: () => sheets,
    getSheetByName: n => sheets.find(s => s.getName() === n) || null,
    insertSheet: n => { const s = fauxSheet(n, []); sheets.push(s); return s; },
    setSpreadsheetTimeZone: () => {}
  };
}
function fauxFichier(id, nom, maj, opts = {}) {
  return {getId: () => id, getName: () => nom, getLastUpdated: () => new Date(maj), isTrashed: () => !!opts.corbeille,
    mime: opts.mime || 'sheet', moveTo: () => {}, getParents: () => iter([])};
}

function monde({fichiers, classeurs, acces, proprietes}) {
  const props = Object.assign({DOSSIER_ID: 'DOSSIER_TEST'}, proprietes || {});
  const tousClasseurs = Object.assign({}, classeurs);
  const dossierFichiers = fichiers.slice();
  let creations = 0;
  if (acces) {
    tousClasseurs.ACCES = fauxClasseur('ACCES', 'Partie Kevin – Accès et journal', acces);
    dossierFichiers.push(fauxFichier('ACCES', 'Partie Kevin – Accès et journal', Date.now()));
  }
  const dossier = {
    getId: () => 'DOSSIER_TEST', getName: () => 'Partie Kevin',
    getFilesByType: () => iter(dossierFichiers.filter(f => f.mime === 'sheet')),
    getFilesByName: n => iter(dossierFichiers.filter(f => f.getName() === n))
  };
  const ouverts = [];
  const ctx = {
    console,
    MimeType: {GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet'},
    PropertiesService: {getScriptProperties: () => ({getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }})},
    DriveApp: {
      getFolderById: id => { if (id !== 'DOSSIER_TEST') throw new Error('dossier inconnu'); return dossier; },
      getFileById: id => ({moveTo: () => { dossierFichiers.push(fauxFichier(id, tousClasseurs[id].nom, Date.now())); }}),
      searchFiles: () => iter([])
    },
    SpreadsheetApp: {
      openById: id => { if (!tousClasseurs[id]) throw new Error('fichier inconnu ' + id); ouverts.push(id); return tousClasseurs[id]; },
      create: nom => { const id = 'CREE' + (++creations); tousClasseurs[id] = fauxClasseur(id, nom, {'Feuille 1': []}); return tousClasseurs[id]; },
      newDataValidation: () => { const b = {requireValueInList: () => b, build: () => ({})}; return b; }
    },
    Utilities: {
      formatDate: fmtParis, sleep: () => {}, getUuid: () => crypto.randomUUID(),
      computeDigest: (alg, s) => [...crypto.createHash('sha256').update(String(s)).digest()],
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'),
      DigestAlgorithm: {SHA_256: 'sha256'}, Charset: {UTF_8: 'utf8'}
    },
    ContentService: {MimeType: {JSON: 'json'}, createTextOutput: s => ({setMimeType() { return this; }, getContent: () => s})},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}})},
    Logger: {log: () => {}}
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, {filename: 'Code.gs'});
  const appel = p => JSON.parse(ctx.doPost({parameter: {}, postData: {contents: JSON.stringify(p)}}).getContent());
  return {ctx, props, appel, ouverts, classeurs: tousClasseurs};
}

/* ---------- données de test (inventées) ---------- */
const JETON_KEVIN = 'pkKEVINexemple0000000000000000000';
const JETON_FERME = 'pkFERMEexemple0000000000000000000';
const JETON_NUTRI = 'pkNUTRIexemple0000000000000000000';
const JETON_NUTRI_TOUT = 'pkNUTRItoutcoche00000000000000000';
const ACCES = {
  Acces: [
    ['prenom', 'role', 'jeton', 'actif', 'date_fin', 'rations', 'mca', 'analyses', 'lait', 'prix', 'note'],
    ['Kevin', 'kevin', JETON_KEVIN, 'oui', '', true, true, true, true, true, ''],
    ['Vitalac', 'nutritionniste', JETON_NUTRI, 'oui', '', true, false, false, true, false, ''],
    ['Coréal', 'nutritionniste', JETON_NUTRI_TOUT, 'oui', '', true, true, true, true, true, 'tout coché par erreur'],
    ['Le Gouessant', 'nutritionniste', 'pkCOUPEexemple0000000000000000000', 'non', '', true, true, true, true, false, ''],
    ['Base ferme', 'ferme', JETON_FERME, 'oui', '', false, false, false, false, false, '']
  ],
  Journal: [['date_heure', 'qui', 'role', 'action', 'filtre', 'nb_lignes', 'resultat', 'sheet_lu']]
};
function chiffres(marque) {
  return {
    MCA_mois: [
      ['mois', 'site', 'mca_reelle_eur_1000L', 'mca_prix_constant_eur_1000L', 'mca_eur_vl_jour', 'cout_alim_eur_1000L', 'lait_livre_L', 'nb_vl_moyen', 'source'],
      ['2026-10', 'Ferme', 111, 112, 3.3, 99, 1000, 10, marque],
      ['2026-11', 'Ferme', 121, 122, 3.4, 98, 1100, 11, marque]
    ],
    Cout_lot_jour: [['date', 'site', 'lot', 'cout_eur_ht_animal_jour', 'cout_eur_ht_lot_jour', 'source'], ['2026-12-01', 'Bréhand', 'VL', 1.5, 15, marque]],
    Cout_propositions: [['id_proposition', 'cout_eur_ht_animal_jour', 'source'], ['P-20261201-VI-01', 1.6, marque]],
    Choix_traitements: [
      ['protocole', 'etape', 'produit_retenu', 'produit_secours', 'raison_sans_montant', 'valide_veto', 'date', 'prix_secret_eur'],
      ['TS01', '1', 'Produit A (exemple)', 'Produit B (exemple)', 'efficace (exemple)', 'oui', '2026-12-06', 99],
      ['TS02', '1', 'Produit C (exemple)', '', 'pas encore vu par le véto', 'non', '2026-12-06', 98],
      ['TS03', '2', 'Produit D (exemple)', '', 'moins cher : 12,50 €', 'OUI', '2026-12-06', 97],   // faux prix : test du filtre
      ['TS04', '1', 'Produit E (exemple)', '', '', '', '2026-12-06', 96]
    ],
    Alertes: [['date', 'type', 'texte'], [fmtParis(new Date(), 'Europe/Paris', 'yyyy-MM-dd'), 'MCA', 'Alerte exemple ' + marque],
      [fmtParis(new Date(Date.now() - 40 * 864e5), 'Europe/Paris', 'yyyy-MM-dd'), 'prix', 'Alerte trop vieille ' + marque], ['', 'contrat', 'Alerte sans date ' + marque]],
    /* K1 : rations sans prix… et, par erreur, une colonne de prix et un texte avec un montant (doivent être retirés) */
    Rations: [['date', 'code_lot', 'code_ferme', 'aliment', 'kg_brut_animal_j', 'kg_ms_animal_j', 'prix_eur_t_brut_ht', 'cout_eur_ht_animal_j', 'remarque'],
      ['2026-12-01', 'VL_BREHAND', 'A130', 'Maïs (exemple)', 40, 13.2, 999, 1.5, 'ok'],
      ['2026-12-01', 'VL_BREHAND', 'A027', 'Soja (exemple)', 3, 2.6, 998, 0.9, 'payé 12,50 € (exemple)']],   // faux prix : test du filtre
    Analyses: [['date', 'produit', 'ms_pct', 'uf_kg_ms', 'prix_analyse_eur'], ['2026-11-20', 'Maïs (exemple)', 33, 0.9, 45]],
    Prix_aliments: [['code_ferme', 'mois', 'prix_eur_t_brut_ht', 'source'], ['A027', '2026-11', 997, marque]],
    Prix_pharmacie: [['produit', 'unite', 'prix_eur_ht_unite', 'date', 'fournisseur', 'source'],
      ['Produit A (exemple)', 'flacon', 11, '2026-10-01', 'Clinique (exemple)', marque],
      ['Produit A (exemple)', 'flacon', 12, '2026-11-15', 'Clinique (exemple)', marque],
      ['Produit B (exemple)', 'tube', 3, '2026-11-01', 'Clinique (exemple)', marque]]
  };
}
const FICHIERS = [
  fauxFichier('V1_0605', '2026-12-05 – Partie Kevin – v3', Date.parse('2026-12-05T20:00:00Z')),
  fauxFichier('V1_0606', '2026-12-06 – Partie Kevin – v1', Date.parse('2026-12-06T01:00:00Z')),
  fauxFichier('V2_0606', '2026-12-06 – Partie Kevin – v2', Date.parse('2026-12-06T02:00:00Z')),
  fauxFichier('V10_0606', '2026-12-06 - Partie Kevin - v10', Date.parse('2026-12-06T00:30:00Z')),   // tirets courts, v10 > v2
  fauxFichier('COPIE', '2026-12-07 – Partie Kevin – v1 (copie)', Date.parse('2026-12-07T08:00:00Z')),   // nom hors modèle
  fauxFichier('CORBEILLE', '2026-12-09 – Partie Kevin – v1', Date.parse('2026-12-09T08:00:00Z'), {corbeille: true}),
  fauxFichier('XLSX', '2026-12-08 – Partie Kevin – v1', Date.parse('2026-12-08T08:00:00Z'), {mime: 'xlsx'})   // pas un Google Sheet
];
const CLASSEURS = {
  V1_0605: fauxClasseur('V1_0605', '2026-12-05 – Partie Kevin – v3', chiffres('ancien-0605')),
  V1_0606: fauxClasseur('V1_0606', '2026-12-06 – Partie Kevin – v1', chiffres('ancien-v1')),
  V2_0606: fauxClasseur('V2_0606', '2026-12-06 – Partie Kevin – v2', chiffres('ancien-v2')),
  V10_0606: fauxClasseur('V10_0606', '2026-12-06 - Partie Kevin - v10', chiffres('LE-BON')),
  COPIE: fauxClasseur('COPIE', 'copie', chiffres('copie')),
  CORBEILLE: fauxClasseur('CORBEILLE', 'corbeille', chiffres('corbeille'))
};

/* ---------- tests ---------- */
test('choisirPlusRecent_ : date du nom, puis numéro de version, puis modification', () => {
  const {ctx} = monde({fichiers: [], classeurs: {}, acces: ACCES});
  const c = ctx.choisirPlusRecent_([
    {nom: '2026-12-05 – Partie Kevin – v9', id: 'a', maj: 9},
    {nom: '2026-12-06 – Partie Kevin – v2', id: 'b', maj: 1},
    {nom: '2026-12-06 – Partie Kevin – v10', id: 'c', maj: 0},
    {nom: 'Partie Kevin – Accès et journal', id: 'd', maj: 99},
    {nom: '2026-12-07 – Partie Kevin – v1 (copie)', id: 'e', maj: 99}
  ]);
  assert.equal(c.id, 'c');
  const d = ctx.choisirPlusRecent_([{nom: '2026-12-06 – Partie Kevin – v2', id: 'x', maj: 1}, {nom: '2026-12-06 – Partie Kevin – v2', id: 'y', maj: 5}]);
  assert.equal(d.id, 'y');
  assert.equal(ctx.choisirPlusRecent_([{nom: 'autre', id: 'z'}]), null);
});

test('resume (Kevin) lit le Sheet le plus récent du dossier, jamais la corbeille ni un xlsx', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'resume', jeton: JETON_KEVIN});
  assert.equal(r.ok, true, r.erreur);
  assert.equal(r.sheet_lu, '2026-12-06 - Partie Kevin - v10');
  assert.equal(r.mca.lignes[0].source, 'LE-BON');
  assert.equal(r.mca.dernier_mois, '2026-11');
  assert.ok(r.alertes && r.journal, 'Kevin reçoit alertes et journal');
  assert.equal(r.cache, 'no-store');
  assert.deepEqual(m.ouverts.filter(id => id !== 'ACCES'), ['V10_0606']);
});

test('choix_traitements avec le jeton de la base ferme : seulement valide_veto = oui, sans montant', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'choix_traitements', jeton: JETON_FERME});
  assert.equal(r.ok, true, r.erreur);
  assert.deepEqual(r.lignes.map(l => l.protocole), ['TS01', 'TS03']);
  r.lignes.forEach(l => {
    assert.equal(l.valide_veto, 'oui');
    assert.deepEqual(Object.keys(l).sort(), ['date', 'etape', 'produit_retenu', 'produit_secours', 'protocole', 'raison_sans_montant', 'valide_veto']);
  });
  assert.match(r.lignes[1].raison_sans_montant, /texte retiré/);
  assert.doesNotMatch(JSON.stringify(r), /€|prix_secret|"99"|:99/);
});

test('pharmacie_prix (v0.5) : Kevin seul, dernier prix de chaque produit', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'pharmacie_prix', jeton: JETON_KEVIN});
  assert.equal(r.ok, true, r.erreur);
  assert.deepEqual(r.lignes.map(l => [l.produit, l.prix_eur_ht_unite, l.date]), [['Produit A (exemple)', 12, '2026-11-15'], ['Produit B (exemple)', 3, '2026-11-01']]);
  assert.equal(m.appel({action: 'pharmacie_prix', jeton: JETON_FERME}).ok, false);
});

test('le jeton de la base ferme ne lit rien d\'autre', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  for (const action of ['resume', 'mca', 'cout_lot', 'cout_propositions', 'prix', 'pharmacie_prix', 'alertes', 'journal']) {
    const r = m.appel({action, jeton: JETON_FERME});
    assert.equal(r.ok, false, action);
    assert.equal(r.code, 'droit', action);
    assert.equal(r.mca, undefined);
  }
});

test('Kevin voit tous les choix avec tous=oui ; la ferme ne peut pas', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  assert.equal(m.appel({action: 'choix_traitements', jeton: JETON_KEVIN, tous: 'oui'}).lignes.length, 4);
  assert.equal(m.appel({action: 'choix_traitements', jeton: JETON_FERME, tous: 'oui'}).lignes.length, 2);
});

test('nutritionniste : seulement ce que Kevin a coché (rations + lait sans euro)', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'resume', jeton: JETON_NUTRI});
  assert.equal(r.ok, true, r.erreur);
  assert.equal(r.lait.seulement_lait, true);
  r.lait.lignes.forEach(l => assert.ok(Object.keys(l).every(k => !/eur/.test(k)), JSON.stringify(l)));
  assert.ok(r.rations && r.rations.lignes.length === 2, 'rations (sans prix)');
  assert.equal(r.cout_lot, undefined); assert.equal(r.propositions, undefined); assert.equal(r.analyses, undefined, 'analyses pas cochées');
  assert.equal(r.alertes, undefined);
  assert.equal(r.journal, undefined);
  assert.ok(r.mon_journal);
  assert.equal(m.appel({action: 'prix', jeton: JETON_NUTRI}).code, 'droit');
  assert.equal(m.appel({action: 'journal', jeton: JETON_NUTRI}).code, 'droit');
  assert.equal(m.appel({action: 'choix_traitements', jeton: JETON_NUTRI}).code, 'droit');
});

test('accès coupé (actif = non) ou jeton inconnu : refusé', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  assert.equal(m.appel({action: 'resume', jeton: 'pkCOUPEexemple0000000000000000000'}).code, 'jeton');
  assert.equal(m.appel({action: 'resume', jeton: 'pkINCONNU00000000000000000000000'}).code, 'jeton');
  assert.equal(m.appel({action: 'resume'}).code, 'jeton');
});

test('journal : chaque appel noté (qui, quoi, heure à la seconde), jamais le jeton', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  m.appel({action: 'rations', jeton: JETON_NUTRI, date: '2026-12-01'});
  m.appel({action: 'alertes', jeton: JETON_NUTRI});
  const j = m.classeurs.ACCES.getSheetByName('Journal').v;
  assert.equal(j.length, 3);
  const [l1, l2] = j.slice(1);
  assert.equal(l1[1], 'Vitalac'); assert.equal(l1[2], 'nutritionniste'); assert.equal(l1[3], 'rations');
  assert.match(l1[0], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.equal(l1[4], 'date=2026-12-01'); assert.equal(l1[6], 'ok'); assert.equal(l1[7], '2026-12-06 - Partie Kevin - v10');
  assert.match(l2[6], /^refusé/);
  assert.doesNotMatch(JSON.stringify(j), /pkNUTRI/);
  const r = m.appel({action: 'journal', jeton: JETON_KEVIN});
  assert.ok(r.par_personne.some(p => p.qui === 'Vitalac' && p.consultations === 2 && p.refus === 1));
});

test('premier lancement : crée « Partie Kevin – Accès et journal » dans le dossier avec ses onglets', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: null});
  m.ctx.installer();
  const id = m.props.ACCES_ID;
  assert.ok(id);
  const ss = m.classeurs[id];
  assert.equal(ss.getName(), 'Partie Kevin – Accès et journal');
  const acces = ss.getSheetByName('Acces').v;
  assert.deepEqual(acces[0], ['prenom', 'role', 'jeton', 'actif', 'date_fin', 'rations', 'mca', 'analyses', 'lait', 'prix', 'note']);
  assert.deepEqual(acces.slice(1).map(l => l[1]), ['kevin', 'nutritionniste', 'nutritionniste', 'ferme']);
  acces.slice(1).forEach(l => assert.match(l[2], /^pk[A-Za-z0-9]{32}$/));
  assert.ok(ss.getSheetByName('Journal'));
  const jetonKevin = acces[1][2];
  const r = m.appel({action: 'moi', jeton: jetonKevin});
  assert.equal(r.ok, true, r.erreur);
  assert.equal(r.utilisateur.role, 'kevin');
  assert.equal(m.appel({action: 'moi', jeton: acces[2][2]}).code, 'jeton', 'nutritionniste inactif par défaut');
});

test('le code ne contient ni prix ni identifiant de fichier', () => {
  assert.doesNotMatch(CODE, /["']1[A-Za-z0-9_-]{24,}["']|AKfycb|docs\.google\.com\/(spreadsheets|drive)/);
  assert.doesNotMatch(CODE, /\b\d+[.,]\d+\s*€/);
  assert.doesNotMatch(CODE, /CacheService\./);
});

/* ===================== v0.4 : K1 à K4, réceptions GNR ===================== */
const ARGENT = /prix|mca|co[uû]t|eur|marge|montant|tarif|€|99[0-9]|"1\.5"|:1\.5\b|12,50/i;
function clesProfondes(o, out = []) { if (Array.isArray(o)) o.forEach(x => clesProfondes(x, out)); else if (o && typeof o === 'object') Object.keys(o).forEach(k => { out.push(k); clesProfondes(o[k], out); }); return out; }

test('K1 : nutritionniste avec TOUTES les cases cochées : aucun champ prix, coût ni MCA ne sort', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'resume', jeton: JETON_NUTRI_TOUT});
  assert.equal(r.ok, true, r.erreur);
  assert.deepEqual(r.droits.slice().sort(), ['analyses', 'lait', 'rations'], 'mca et prix jamais ouverts à un nutritionniste');
  assert.ok(r.rations.lignes.length === 2 && r.analyses.lignes.length === 1 && r.lait.lignes.length === 2, 'rations + analyses + lait');
  const cles = clesProfondes(r).filter(k => !['qui', 'role', 'action', 'version', 'ok', 'cache', 'lu_le', 'sheet_lu'].includes(k));
  assert.deepEqual(cles.filter(k => /prix|mca|co[uû]t|eur|marge|montant|tarif|_ht$|ttc|tva/i.test(k)), [], 'aucun champ d\'argent');
  const texte = JSON.stringify(Object.assign({}, r, {action: '', droits: []}));
  assert.doesNotMatch(texte, /€|99[0-9]|12,50/, 'aucune valeur d\'argent');
  assert.match(JSON.stringify(r.rations.lignes), /texte retiré/, 'texte avec un montant retiré');
  for (const action of ['prix', 'cout_lot', 'cout_propositions', 'alertes', 'journal', 'gnr_receptions', 'gnr_reception_ajouter']) {
    assert.equal(m.appel({action, jeton: JETON_NUTRI_TOUT}).code, 'droit', action);
  }
  const mca = m.appel({action: 'mca', jeton: JETON_NUTRI_TOUT});
  assert.equal(mca.seulement_lait, true);
  assert.deepEqual(clesProfondes(mca.lignes).filter(k => /eur|mca|cout/.test(k)), []);
});

test('K1 : Kevin garde tout (MCA, coûts, prix) ; rations sans prix pour tous', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'resume', jeton: JETON_KEVIN});
  assert.ok(r.mca.lignes[0].mca_reelle_eur_1000l !== undefined && r.cout_lot && r.propositions && r.rations);
  assert.ok(r.rations.lignes.every(l => !('prix_eur_t_brut_ht' in l)));
  assert.equal(m.appel({action: 'prix', jeton: JETON_KEVIN}).lignes[0].prix_eur_t_brut_ht, 997);
});

test('K2 : MCA par défaut sur toute la ferme', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'mca', jeton: JETON_KEVIN});
  assert.equal(r.site_defaut, 'Ferme'); assert.equal(r.sites[0], 'Ferme');
});

test('K3 : alertes des 30 derniers jours (pas les plus vieilles, pas celles sans date)', () => {
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  const r = m.appel({action: 'alertes', jeton: JETON_KEVIN});
  assert.equal(r.jours, 30);
  assert.deepEqual(r.lignes.map(l => l.texte), ['Alerte exemple LE-BON']);
  assert.equal(m.appel({action: 'alertes', jeton: JETON_KEVIN, jours: 60}).lignes.length, 2);
});

test('K4 : clés lues dans les propriétés du script (Kevin, Claude Arvorik, base ferme) ; lien privé aussi', () => {
  const CLE_K = 'pkPROPkevin000000000000000000000', CLE_C = 'pkPROPclaude00000000000000000000', CLE_F = 'pkPROPferme000000000000000000000';
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES, proprietes: {PK_CLE_KEVIN: CLE_K, PK_CLE_CLAUDE: CLE_C, PK_CLE_FERME: CLE_F, PK_TABLEAU_URL: 'https://exemple.invalid/tableau'}});
  assert.equal(m.appel({action: 'moi', jeton: CLE_K}).utilisateur.role, 'kevin');
  assert.equal(m.appel({action: 'moi', jeton: CLE_C}).utilisateur.role, 'claude');
  assert.equal(m.appel({action: 'moi', jeton: CLE_F}).utilisateur.role, 'ferme');
  assert.equal(m.appel({action: 'resume', jeton: CLE_K}).liens.tableau, 'https://exemple.invalid/tableau');
  assert.equal(m.appel({action: 'resume', jeton: CLE_C}).code, 'droit', 'Claude Arvorik : réceptions GNR seulement');
  assert.equal(m.appel({action: 'resume', jeton: JETON_NUTRI}).liens, undefined);
  const m2 = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES});
  m2.ctx.creerCles();
  assert.match(m2.props.PK_CLE_KEVIN, /^pk[A-Za-z0-9]{32}$/); assert.match(m2.props.PK_CLE_FERME, /^pk[A-Za-z0-9]{32}$/);
  const avant = m2.props.PK_CLE_CLAUDE; m2.ctx.creerCles(); assert.equal(m2.props.PK_CLE_CLAUDE, avant, 'une clé existante n\'est jamais changée');
});

test('GNR (G4) : Claude Arvorik saisit les réceptions avec le prix ; la base ferme ne lit que les litres', () => {
  const CLE_C = 'pkPROPclaude00000000000000000000';
  const m = monde({fichiers: FICHIERS, classeurs: CLASSEURS, acces: ACCES, proprietes: {PK_CLE_CLAUDE: CLE_C}});
  const a = m.appel({action: 'gnr_reception_ajouter', jeton: CLE_C, date: '2026-10-19', produit: 'GNR', fournisseur: 'Fournisseur (exemple)', numero_bon: 'B-1', numero_facture: 'F-1', litres_livres: 3000, prix_eur_1000l_ht: 999, montant_eur_ht: 2997});
  assert.equal(a.ok, true, a.erreur); assert.equal(a.reception.statut, 'ok');
  const b = m.appel({action: 'gnr_reception_ajouter', jeton: CLE_C, date: '2026-11-02', fournisseur: 'Fournisseur (exemple)', remarque: 'litres non notés'});
  assert.equal(b.reception.statut, 'à compléter');
  const a2 = m.appel({action: 'gnr_reception_ajouter', jeton: CLE_C, date: '2026-10-19', numero_bon: 'B-1', numero_facture: 'F-1', litres_livres: 3007, prix_eur_1000l_ht: 999});
  assert.equal(a2.mise_a_jour, true, 'même bon : mise à jour, pas de doublon');
  assert.equal(m.appel({action: 'gnr_reception_ajouter', jeton: CLE_C, date: '19/10/2026'}).code, 'parametre');
  assert.equal(m.appel({action: 'gnr_reception_ajouter', jeton: CLE_C, date: '2026-10-19', litres_livres: 99999}).code, 'parametre');
  const k = m.appel({action: 'gnr_receptions', jeton: JETON_KEVIN});
  assert.equal(k.lignes.length, 2); assert.equal(k.lignes[0].prix_eur_1000l_ht, 999); assert.equal(k.lignes[0].litres_livres, 3007);
  const f = m.appel({action: 'gnr_receptions', jeton: JETON_FERME});
  assert.equal(f.ok, true, f.erreur); assert.equal(f.lignes[0].litres_livres, 3007);
  assert.doesNotMatch(JSON.stringify(f), /prix|montant|999|2997|numero_facture|F-1/);
  assert.equal(k.lignes[0].fournisseur, 'Fournisseur (exemple)', 'mise à jour : le fournisseur déjà saisi est gardé'); assert.ok(k.lignes[0].id);
  assert.equal(m.appel({action: 'gnr_reception_ajouter', jeton: JETON_FERME, date: '2026-10-19'}).code, 'droit', 'la ferme n\'écrit pas');
  assert.equal(m.appel({action: 'gnr_receptions', jeton: JETON_NUTRI}).code, 'droit');
  assert.ok(Object.values(m.classeurs).some(c => c.getName() === 'Partie Kevin – Saisies'), 'Sheet stable des saisies créé');
});
