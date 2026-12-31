/* Acceptation de apps-script/Aliments.gs (refonte, lot 1), écrite d'après le contrat § (a), (c), (e), sans lire le code.
   Vrais Api.gs, Melangeuse.gs, Aliments.gs, Stocks.gs sur un faux Google. Codes, noms et MS INVENTÉS.
   Usage : node tests/aliments_gs_test.js   (API_MAIN=non : sans le 2e passage avec l'Api.gs de main) */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), fs = require('fs'), path = require('path'), cp = require('child_process');
const F = require('./faux_google'), fic = require('./alim_feuille_fictive');
const K = 'CLEKEVIN000000000001', R = 'CLEREMI0000000000001', S = 'CLEPAUL0000000000001', C = 'CLELEA00000000000001';
let nOk = 0, nKo = 0, nid = 0; const absents = new Set();
const ok = (c, m, ordre, recu) => { if (c) { nOk++; console.log('OK    ' + m); } else { nKo++; console.log(`ECHEC ${m} | reçu : ${String(JSON.stringify(recu)).slice(0, 240)} | ordre : ${ordre}`); } };
const essai = (ordre, nom, f) => { try { f(); } catch (e) { ok(false, nom + ' : interrompu (exception)', ordre, e.message); } };
const sans = v => String(v === undefined || v === null ? '' : v).replace(/^'/, '');
const fin = () => { if (absents.size) console.log('\nFichiers absents : ' + [...absents].join(', ')); console.log(`\n${nOk} OK, ${nKo} échec(s)`); process.exitCode = nKo ? 1 : 0; };
const H = {K, R, S, C, ok, essai, sans, fin, estDate: v => Object.prototype.toString.call(v) === '[object Date]'};

/* une base neuve aux onglets de 26 colonnes, horloge réglable, feuille mélangeuse fictive */
H.ferme = ({api = 'refonte', fichiers = [], analyses = [['Maïs du bas inventé', 37, '2027-02-20', 'A906']]} = {}) => {
  let T0 = Date.parse('2027-03-01T06:00:00+01:00');
  const g = F.creer({colonnes: 26}), V = vm.runInContext('Date', g.G), D = function (...z) { return z.length ? new V(...z) : new V(T0); };
  D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  if (api === 'main') vm.runInContext(cp.execSync('git show main:apps-script/Api.gs', {cwd: F.RACINE, maxBuffer: 1e7}).toString(), g.G, {filename: 'Api.gs (main)'});
  else g.charger(['apps-script/Api.gs']);
  ['Melangeuse', 'Moteur', 'Aliments', 'RationRef', ...fichiers].forEach(x => { const f = 'apps-script/' + x + '.gs'; if (fs.existsSync(path.join(F.RACINE, f))) g.charger([f]); else absents.add(f); });
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [R]: {prenom: 'Rémi', role: 'responsable', actif: true}, [S]: {prenom: 'Paul', role: 'salarie', actif: true}, [C]: {prenom: 'Léa', role: 'chauffeur', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Rémi', role: 'responsable'}, {prenom: 'Paul', role: 'salarie'}, {prenom: 'Léa', role: 'chauffeur'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  const ss = g.G.SpreadsheetApp.create('Feuille de test'), f = fic(); g.props.MEL_SHEET_ID = ss.getId();
  const l = (n, o) => { const r = new Array(n).fill(''); Object.keys(o).forEach(k => { r[k] = o[k]; }); return r; };
  const inv = [['A901', 'Foin inventé', 80, 2], ['A902', 'Orge inventée', 90, 1.8], ['A903', 'Minéral inventé', 90, 0.9], ['A904', 'Herbe inventée', 25, 5], ['A905', 'Soja inventé', 90, 1.8], ['A906', 'Maïs du bas inventé', 35, 5.6], ['A907', 'Maïs du haut inventé', 40, 2.6]];
  f.Ration_100 = [['Ration de base'], ['Aliment']].concat(inv.map(x => l(11, {0: x[1], 1: x[2] / 100, 6: x[3], 7: x[3] * 100 / x[2], 10: x[0]})), [['TOTAL']]);
  Object.keys(f).forEach(n => { const sh = ss.insertSheet(n); f[n].forEach(x => sh.d.push(x.map(v => v && v.__d ? (/^1899/.test(v.__d) ? String(v.__d).slice(11, 16) : new V(v.__d)) : v))); });
  g.vider = () => Object.keys(g.cache).forEach(k => delete g.cache[k]);
  g.a = d => { T0 = Date.parse(d + 'T06:00:00+01:00'); g.vider(); };
  g.analyses = liste => { const sh = ss.getSheetByName('Analyse MS'); sh.d.length = 0; sh.d.push(['Fourrage']); liste.forEach(x => sh.d.push(l(16, {0: x[0], 1: x[1] / 100, 2: new V(x[2] + 'T00:00:00'), 15: x[3]}))); sh.d.push(['']); g.vider(); };
  g.analyses(analyses);
  g.lignes = t => (g.feuilles[t] ? g.feuilles[t].d.slice(1) : []);
  g.objets = t => { const d = g.feuilles[t] ? g.feuilles[t].d : [[]]; return d.slice(1).map(r => Object.fromEntries((d[0] || []).map((e, i) => [e, r[i] === undefined ? '' : r[i]]))); };
  g.onglet_etroit = (t, cols) => { const sh = g.G.SpreadsheetApp.getActive().insertSheet(t); sh.appendRow(cols); sh.largeur(cols.length); };
  g.entetes = (t, cols, ordre) => { const e = ((g.feuilles[t] || {}).d || [[]])[0] || []; ok(JSON.stringify(e.slice(0, cols.length)) === JSON.stringify(cols), `${t} : colonnes du contrat dans l'ordre (onglet étroit agrandi avant l'en-tête)`, ordre, e); };
  /* rien d'effacé : après CHAQUE appel, les lignes déjà là sont toujours là, identiques */
  const effaces = [], appel = g.appel.bind(g), TABLES = ['Referentiel_aliments', 'MS_retenue', 'Ration_reference'];
  g.appel = (cle, action, d) => { const av = TABLES.map(t => JSON.stringify(g.lignes(t).map(r => r.slice(0, 15)))); const r = appel(cle, action, d);
    TABLES.forEach((t, i) => { const a = JSON.parse(av[i]), b = JSON.parse(JSON.stringify(g.lignes(t).map(x => x.slice(0, 15)))); if (JSON.stringify(b.slice(0, a.length)) !== JSON.stringify(a)) effaces.push(t + ' après ' + action); }); return r; };
  g.rienEfface = ordre => ok(!effaces.length, 'rien d\'effacé ni réécrit dans les tables', ordre, effaces);
  g.dire = (cle, action, d = {}) => g.appel(cle, action, {_ecriture: true, _id: 'e' + (++nid), ...d});
  /* un refus : ok false, une phrase (pas une action inconnue ni une panne), aucune ligne écrite */
  g.refus = (cle, action, d, onglet, quoi, ordre) => { const n = g.lignes(onglet).length, r = g.dire(cle, action, d);
    ok(r.ok === false && !/Action inconnue|is not |Cannot |undefined/.test(r.erreur || '') && (r.erreur || '').length > 8 && g.lignes(onglet).length === n, `refusé, 0 ligne : ${quoi}`, ordre, r.ok ? 'accepté' : [r.erreur, g.lignes(onglet).length - n]); return r; };
  g.dernierJournal = a => g.journal().map(x => x.map(String).join(' ; ')).filter(x => x.includes(a) && !/REFUS/.test(x)).pop() || null;
  g.journalDit = (a, s) => g.journal().some(x => { const t = x.map(String).join(' ; '); return t.includes(a) && !/REFUS/.test(t) && t.includes(s); });
  return g;
};

function parcours(api) {
  const g = H.ferme({api, fichiers: api === 'main' ? [] : ['Stocks']}), t = 'Referentiel_aliments', m = 'MS_retenue';
  const COL_REF = ['saisi_le', 'code', 'nom', 'nom_court', 'categorie', 'emplacement', 'ms_defaut_pct', 'du', 'au', 'code_rationneur', 'alias', 'ufl_kgms', 'mat_pct', 'amidon_pct', 'ndf_pct', 'mg_pct', 'auteur'];
  const COL_MS = ['id', 'saisi_le', 'code', 'du', 'type', 'ms_analyse_pct', 'date_analyse', 'correction_pts', 'ms_retenue_pct', 'correction_jour_pts', 'motif', 'auteur'];
  const n = o => g.lignes(o).length;
  const msF = (code, date) => JSON.parse(g.executer(`JSON.stringify(aliments_ms_(${JSON.stringify(code)}, ${JSON.stringify(date)}) || null)`));
  const cat = (code, nom) => g.executer(`aliments_categorie_(${JSON.stringify(code)}, ${JSON.stringify(nom)})`);
  const etat = (date, cle = K) => g.appel(cle, 'aliments.etat', date ? {date} : {});
  const alim = (r, code) => ((r && r.aliments) || []).find(a => a.code === code) || null;
  const msE = (date, code) => ((alim(etat(date), code) || {}).ms) || {};

  essai('P2-01', 'codes de départ', () => {
    const attendu = {fourrage: ['A130', 'A127', 'A132', 'A133', 'A011'], concentre: ['A027', 'A115', 'A056', 'P02', 'P28', 'P39', 'A016'], mineral: ['A083'], additif: ['A123', 'A135']};
    for (const [c, codes] of Object.entries(attendu)) for (const code of codes) ok(cat(code, '') === c, `aliments_categorie_(${code}) = ${c}`, 'P2-01', cat(code, ''));
    ok(cat('A016', 'Maïs quelque chose') === 'concentre', 'A016 nommé « Maïs… » reste un concentré', 'P2-01', cat('A016', 'Maïs quelque chose'));
    ok(cat('', 'Aliment jamais vu') === '' && cat('A999', '') === '', 'inconnu : ""', 'P2-01', [cat('', 'Aliment jamais vu'), cat('A999', '')]);
    const r = etat(); ok(r.ok && !!alim(r, 'A016') && alim(r, 'A016').categorie === 'concentre', 'aliments.etat sans onglet : les codes de départ, A016 concentré', 'P2-01', r.ok ? alim(r, 'A016') : r.erreur);
    ok(/^\d{4}-\d\d-\d\d$/.test(sans(r.date)), 'aliments.etat rend la date', 'P2-01', r.date);
  });

  /* une fiche : écrite par Kevin, lue par tous */
  const fiche = (code, nom, categorie, msDefaut, plus = {}) => g.dire(K, 'aliments.ecrire', {code, nom, nomCourt: nom.split(' ')[0], categorie, emplacement: 'Hangar inventé', msDefaut, du: '2027-01-01', au: '', alias: '', auteur: 'Pirate', ...plus});
  essai('P2-01', 'aliments.ecrire', () => {
    g.onglet_etroit(t, COL_REF.slice(0, 5));
    const r = fiche('A901', 'Foin inventé', 'fourrage', 80, {alias: 'Foin du test;Vieux foïn'});
    ok(r.ok && !!alim(r, 'A901'), 'aliments.ecrire (Kevin) : répond comme etat, A901 présent', 'P2-01', r.erreur || r);
    g.entetes(t, COL_REF, 'P2-01');
    const l = g.objets(t)[0] || {};
    ok(n(t) === 1 && l.code === 'A901' && l.nom === 'Foin inventé' && l.categorie === 'fourrage' && l.emplacement === 'Hangar inventé', 'une ligne avec code, nom, catégorie, emplacement', 'P2-01', l);
    ok(H.estDate(l.saisi_le) && l.ms_defaut_pct === 80 && l.du === "'2027-01-01" && l.auteur === 'Kevin', 'types : saisi_le date, MS nombre, du en texte \'AAAA-MM-JJ, auteur = personne connectée', 'P2-01', [l.saisi_le, l.ms_defaut_pct, l.du, l.auteur]);
    ok(g.journalDit('aliments.ecrire', '→'), 'journal avant → après pour aliments.ecrire', 'P2-01', g.dernierJournal('aliments.ecrire'));
    ok(cat('', 'FOIN INVENTE') === 'fourrage' && cat('', 'vieux foin') === 'fourrage', 'catégorie par le nom ou un alias, sans accents ni majuscules', 'P2-01', [cat('', 'FOIN INVENTE'), cat('', 'vieux foin')]);
    const f = JSON.parse(g.executer('JSON.stringify(aliments_fiche_("A901") || null)'));
    ok(f && /Foin inventé/.test(JSON.stringify(f)), 'aliments_fiche_(A901)', 'P2-01', f);
    const avant = JSON.stringify(g.lignes(t));
    fiche('A901', 'Foin inventé corrigé', 'fourrage', 81);
    ok(n(t) === 2 && JSON.stringify(g.lignes(t).slice(0, 1)) === avant && alim(etat(), 'A901').nom === 'Foin inventé corrigé', 'fiche changée : ligne ajoutée, l\'ancienne intacte, la dernière fait foi', 'P2-01', g.objets(t).map(x => x.nom));
    g.refus(K, 'aliments.ecrire', {code: 'Z12', nom: 'x', categorie: 'fourrage', msDefaut: 50, du: '2027-01-01'}, t, 'code hors format A000 / P00', 'P2-01');
    g.refus(K, 'aliments.ecrire', {code: 'A902', nom: 'x', categorie: 'fourrage', msDefaut: 96, du: '2027-01-01'}, t, 'MS 96 % (hors de 5 à 95)', 'P2-01');
    g.refus(K, 'aliments.ecrire', {code: 'A902', nom: 'x', categorie: 'fourrage', msDefaut: 4, du: '2027-01-01'}, t, 'MS 4 % (hors de 5 à 95)', 'P2-01');
    fiche('A904', 'Herbe inventée', 'fourrage', 27); fiche('A906', 'Maïs du bas inventé', 'fourrage', 30); fiche('A907', 'Maïs du haut inventé', 'fourrage', 40);
  });

  essai('P2-01', 'droits', () => {
    for (const [cle, qui] of [[R, 'responsable'], [S, 'salarié'], [C, 'chauffeur']]) {
      const r = etat('', cle); ok(r.ok && !!alim(r, 'A901'), `aliments.etat lu par le ${qui}`, 'P2-01', r.erreur);
      g.refus(cle, 'aliments.ecrire', {code: 'A905', nom: 'x', categorie: 'fourrage', msDefaut: 50, du: '2027-01-01'}, t, `aliments.ecrire par le ${qui}`, 'P2-01');
      g.refus(cle, 'aliments.ms', {id: 'MSDROIT' + cle.slice(0, 4), code: 'A906', du: '2027-03-01', type: 'retenue', correction: -1, motif: 'x'}, m, `aliments.ms par le ${qui}`, 'P2-01');
    }
    g.refus(K, 'aliments.ms', {id: 'MSSANSECR1', code: 'A906', du: '2027-03-01', type: 'retenue', correction: -1, motif: 'x', _ecriture: false}, m, 'aliments.ms sans _ecriture', 'P2-01');
  });

  essai('P2-01', 'MS retenue', () => {
    let x = msF('A906', '2027-03-01') || {};
    ok(x.ms === 37, 'sans ligne : l\'analyse de la feuille (37), pas la MS par défaut', 'P2-01', x);
    ok((msF('A907', '2027-03-01') || {}).ms === 40, 'sans ligne ni analyse : la MS par défaut (40)', 'P2-01', msF('A907', '2027-03-01'));
    g.onglet_etroit(m, COL_MS.slice(0, 4));
    const envoi = {id: 'MSRETENUE1', code: 'A906', du: '2027-03-01', type: 'retenue', correction: -2, motif: 'silo humide', auteur: 'Pirate'};
    let r = g.dire(K, 'aliments.ms', envoi);
    ok(r.ok && !!alim(r, 'A906'), 'aliments.ms (Kevin) : répond comme etat', 'P2-01', r.erreur);
    g.entetes(m, COL_MS, 'P2-01');
    /* la 1re écriture de Kevin (aliments.ecrire) a d'abord noté l'analyse de la feuille : une ligne à part, sans correction */
    const a0 = g.objets(m)[0] || {}, l = g.objets(m)[1] || {};
    ok(a0.id === 'AN-A906-20270220-3700' && a0.auteur === 'feuille' && a0.motif === 'nouvelle analyse' && a0.type === 'retenue' && a0.du === "'2027-02-20" && a0.ms_analyse_pct === 37 && a0.correction_pts === 0 && a0.ms_retenue_pct === 37, 'analyse de la feuille notée à part : 37, du 20/02, correction 0, auteur « feuille »', 'P2-b03', a0);
    ok(n(m) === 2 && l.id === 'MSRETENUE1' && l.code === 'A906' && l.type === 'retenue' && l.motif === 'silo humide' && l.auteur === 'Kevin', 'une ligne : id, code, type, motif, auteur', 'P2-01', l);
    ok(H.estDate(l.saisi_le) && l.du === "'2027-03-01" && l.ms_analyse_pct === 37 && sans(l.date_analyse) === '2027-02-20' && l.correction_pts === -2 && l.ms_retenue_pct === 35, 'types : analyse 37 du \'2027-02-20, correction -2, retenue 35, en nombres', 'P2-01', l);
    ok(g.journalDit('aliments.ms', '→') && g.journalDit('aliments.ms', '35'), 'journal avant → après pour aliments.ms', 'P2-01', g.dernierJournal('aliments.ms'));
    g.dire(K, 'aliments.ms', envoi); g.vider(); g.dire(K, 'aliments.ms', envoi);
    ok(n(m) === 2 && g.objets(m).filter(o => o.id === 'MSRETENUE1').length === 1, 'même id renvoyé (même après 6 h) : une seule ligne', 'P2-01', g.objets(m).map(o => o.id));
    x = msF('A906', '2027-03-01') || {};
    ok(x.ms === 35, 'MS retenue : 37 - 2 = 35', 'P2-01', x);
    ok((msF('A906', '2027-02-28') || {}).ms === 37, 'la veille de « du » : encore 37', 'P2-01', msF('A906', '2027-02-28'));
    let e = msE('2027-03-01', 'A906');
    ok(e.ms === 35 && e.analyse === 37 && e.correction === -2 && sans(e.du) === '2027-03-01' && /2027-02-20|20\/02\/2027/.test(String(e.dateAnalyse)), 'etat.ms : 35, analyse 37 du 20/02, correction -2, du 01/03', 'P2-01', e);

    g.a('2027-03-06'); g.analyses([['Maïs du bas inventé', 36, '2027-03-05', 'A906'], ['Herbe inventée', 25, '2027-02-20', 'A904']]);
    x = msF('A906', '2027-03-06') || {};
    ok(x.ms === 34 && x.source === 'nouvelle_analyse', 'nouvelle analyse 36 : même correction → 34, source nouvelle_analyse', 'P2-01', x);
    g.a('2027-03-10');
    r = g.dire(K, 'aliments.ms', {id: 'MSJOUR0001', code: 'A906', du: '2027-03-10', type: 'jour', correctionJour: -1, motif: 'pluie'});
    const j = g.objets(m).find(o => o.id === 'MSJOUR0001') || {}, ids = g.objets(m).map(o => o.id).sort();
    ok(JSON.stringify(ids) === JSON.stringify(['AN-A904-20270220-2500', 'AN-A906-20270220-3700', 'AN-A906-20270305-3600', 'MSJOUR0001', 'MSRETENUE1']), 'deux saisies de Kevin et une ligne par analyse reçue, pas plus', 'P2-b03', ids);
    ok(r.ok && j.type === 'jour' && j.correction_jour_pts === -1 && j.du === "'2027-03-10", 'ligne « jour » ajoutée : correction_jour_pts -1', 'P2-01', r.erreur || j);
    ok((msF('A906', '2027-03-10') || {}).ms === 33, 'le jour mouillé : 33', 'P2-01', msF('A906', '2027-03-10'));
    ok((msF('A906', '2027-03-11') || {}).ms === 34, 'le lendemain : 34', 'P2-01', msF('A906', '2027-03-11'));
    e = msE('2027-03-10', 'A906');
    ok(e.ms === 33 && e.correction === -2 && e.correctionJour === -1, 'etat du 10/03 : 33, correction -2, correction du jour -1', 'P2-01', e);
    ok((msF('A906', '2027-05-05') || {}).ms === 34, 'correction de 60 jours : toujours valable', 'P2-01', msF('A906', '2027-05-05'));

    g.refus(K, 'aliments.ms', {id: 'MSTROP0001', code: 'A906', du: '2027-03-12', type: 'retenue', correction: -16, motif: 'x'}, m, 'correction de -16 points', 'P2-01');
    g.refus(K, 'aliments.ms', {id: 'MSTROP0002', code: 'A906', du: '2027-03-12', type: 'retenue', correction: 16, motif: 'x'}, m, 'correction de +16 points', 'P2-01');
    g.analyses([['Maïs du haut inventé', 90, '2027-03-05', 'A907']]);
    /* l'analyse 90 est notée avant le refus (et reste) : on la note d'abord, puis le refus ne doit ajouter AUCUNE ligne */
    g.executer('REQ_API = null; aliments_noterAnalyses_()');
    ok(g.objets(m).some(o => o.id === 'AN-A907-20270305-9000' && o.correction_pts === 0 && o.auteur === 'feuille'), 'analyse 90 du maïs du haut notée à part', 'P2-b03', g.objets(m).map(o => o.id));
    g.refus(K, 'aliments.ms', {id: 'MSTROP0003', code: 'A907', du: '2027-03-12', type: 'retenue', correction: 10, motif: 'x'}, m, 'MS retenue 100 % (90 + 10)', 'P2-01');
  });

  if (api !== 'main') essai('P2-04', 'même MS pour les stocks', () => {   // Stocks.gs n'est pas un fichier neuf : pas promis avec l'Api.gs de main
    g.analyses([['Maïs du bas inventé', 36, '2027-03-05', 'A906']]); g.a('2027-03-11');
    g.executer(`ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "stocks.reglages", ${JSON.stringify(JSON.stringify({couloirs: [{id: 'silo4', codes: ['A906'], ms_pct: 40}]}))}, "", "stocks")`);
    g.vider();
    const e = g.appel(K, 'stocks.etat'), c = ((e.reglages || {}).couloirs || []).find(x => x.id === 'silo4') || {};
    ok(e.ok && c.ms_pct === 34, 'stocks : le silo du code A906 prend la MS retenue 34, avant le vieux réglage 40', 'P2-04', e.ok ? c.ms_pct : e.erreur);
  });

  essai('P2-01', 'feuille mélangeuse illisible', () => {
    const id = g.props.MEL_SHEET_ID; g.props.MEL_SHEET_ID = 'classeur-absent'; g.vider(); g.a('2027-03-11');
    const r = etat('2027-03-11');
    ok(r.ok && !!alim(r, 'A906'), 'aliments.etat répond quand même', 'P2-01', r.erreur);
    ok(/illisible|pas (pu )?(être )?lue?|impossible/i.test(JSON.stringify({...r, aliments: 0})) || /illisible/i.test(JSON.stringify(r.aliments)), '… et le dit', 'P2-01', Object.keys(r).join(','));
    ok((msF('A906', '2027-03-11') || {}).ms === 34, '… la dernière analyse notée reste (36, correction -2 → 34)', 'P2-b03', msF('A906', '2027-03-11'));
    ok((msF('A901', '2027-03-11') || {}).ms === 81, '… sans saisie : MS par défaut', 'P2-01', msF('A901', '2027-03-11'));
    g.props.MEL_SHEET_ID = id; g.vider();
  });
  g.rienEfface('P2-01');
}

/* P2-b04 : corrections de P2-b01 à b03, chacune sur une base neuve */
function corrections() {
  /* REQ_API = null : chaque lecture repart à neuf, comme une nouvelle exécution chez Google (sinon le faux garde l'ancienne feuille en mémoire) */
  const msF = (g, date, code = 'A906') => JSON.parse(g.executer(`REQ_API = null; JSON.stringify(aliments_ms_("${code}", "${date}") || null)`)) || {};
  const corriger = (g, id, du, correction) => g.dire(K, 'aliments.ms', {id, code: 'A906', du, type: 'retenue', correction, motif: 'essai'});
  const analyse = (g, ms, date) => g.analyses([['Maïs du bas inventé', ms, date, 'A906']]);
  essai('P2-b03', 'ordre des dates', () => {
    const g = H.ferme();
    corriger(g, 'MSDATE0010', '2027-03-10', -3); corriger(g, 'MSDATE0001', '2027-03-01', -1);
    ok(msF(g, '2027-03-12').ms === 34 && msF(g, '2027-03-05').ms === 36, 'ligne du 10/03 écrite AVANT celle du 01/03 : 34 le 12/03 (celle du 10/03), 36 le 05/03', 'P2-b03', [msF(g, '2027-03-12'), msF(g, '2027-03-05')]);
  });
  essai('P2-b03', 'analyse corrigée le même jour', () => {
    const g = H.ferme();
    corriger(g, 'MSMEME0001', '2027-03-01', -2); analyse(g, 39, '2027-02-20');
    const x = msF(g, '2027-03-02');
    ok(x.ms === 37 && x.correction === -2 && x.source === 'nouvelle_analyse', 'même date, valeur 37 → 39 : suivie, correction -2 gardée → 37', 'P2-b03', x);
  });
  essai('P2-b03', 'chaque analyse gardée', () => {
    const g = H.ferme(), noter = () => g.executer('REQ_API = null; aliments_noterAnalyses_()'), n = () => g.lignes('MS_retenue').length;
    /* sans fiche (ni code de départ) un fourrage n'est pas noté : la fiche d'abord */
    g.dire(K, 'aliments.ecrire', {code: 'A906', nom: 'Maïs du bas inventé', categorie: 'fourrage', msDefaut: 30, du: '2027-01-01'});
    g.a('2027-03-10'); corriger(g, 'MSSUITE001', '2027-03-10', -3);
    g.a('2027-03-15'); analyse(g, 36, '2027-03-14'); noter();
    g.a('2027-03-25'); analyse(g, 30, '2027-03-24'); noter();
    const lus = ['2027-03-12', '2027-03-16', '2027-03-25'].map(d => msF(g, d).ms);
    ok(JSON.stringify(lus) === '[34,33,27]', 'deux analyses de suite : 34 le 12/03, 33 le 16/03, 27 le 25/03', 'P2-b03', lus);
    const avant = n(); noter(); g.vider(); noter();
    ok(n() === avant, 'deux passages de plus : aucune ligne en plus', 'P2-b03', [avant, n()]);
  });
  essai('P2-b03', 'lectures', () => {
    const g = H.ferme(), codes = ['A901', 'A902', 'A903', 'A904', 'A905', 'A906', 'A907'], lus = {};
    codes.forEach(code => g.dire(K, 'aliments.ecrire', {code, nom: 'Aliment inventé ' + code, categorie: 'fourrage', msDefaut: 50, du: '2027-01-01'}));
    corriger(g, 'MSLECT0001', '2027-03-01', -1);
    ['Referentiel_aliments', 'MS_retenue'].forEach(t => { const sh = g.G.SpreadsheetApp.getActive().getSheetByName(t), plage = sh.getRange; lus[t] = 0; sh.getRange = (r, ...z) => { if (r === 2) lus[t]++; return plage(r, ...z); }; });
    const compter = (action, d) => { Object.keys(lus).forEach(t => { lus[t] = 0; }); g.vider(); const r = g.appel(K, action, d); return [r.ok || r.erreur, lus.Referentiel_aliments, lus.MS_retenue]; };
    for (const [action, d] of [['rationref.essayer', {lot: 'VL_BREHAND', lignes: codes.map(code => ({code, aliment: 'Aliment inventé ' + code, valeur: 1}))}], ['aliments.etat', {}]]) {
      const x = compter(action, d); ok(JSON.stringify(x) === '[true,1,1]', `${action} : chaque onglet de matière sèche lu une seule fois`, 'P2-b03', x);
    }
  });
}

parcours('refonte');
corrections();
if (process.env.API_MAIN !== 'non') { console.log('--- avec l\'Api.gs de main ---'); parcours('main'); }
H.fin();
