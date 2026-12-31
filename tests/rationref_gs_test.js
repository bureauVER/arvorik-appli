/* Acceptation de apps-script/RationRef.gs (refonte, lot 1), écrite d'après le contrat § (a), (b), (c), (e), sans lire le code.
   Vrais Api.gs, Melangeuse.gs, Moteur.gs, Aliments.gs, RationRef.gs sur un faux Google. Ration INVENTÉE du contrat (50 kg bruts).
   Lignes envoyées avec les noms de colonnes de Ration_reference (le contrat ne dit pas leur format).
   Usage : node tests/rationref_gs_test.js */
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
const VL = 'VL_BREHAND';
const COL = ['version', 'saisi_le', 'du', 'code_lot', 'ordre', 'code', 'aliment', 'type_valeur', 'valeur', 'max_brut_kg', 'compense_par', 'ou', 'role', 'motif', 'auteur'];
/* code, nom, kg MS par vache, MS % */
const INV = [['A901', 'Foin inventé', 2, 80], ['A902', 'Orge inventée', 1.8, 90], ['A903', 'Minéral inventé', 0.9, 90], ['A904', 'Herbe inventée', 5, 25],
  ['A905', 'Soja inventé', 1.8, 90], ['A906', 'Maïs du bas inventé', 5.6, 35], ['A907', 'Maïs du haut inventé', 2.6, 40]];
const lignesVL = (chg = {}) => INV.map((x, i) => ({ordre: i + 1, code: x[0], aliment: x[1], type_valeur: 'kg_ms_vache', valeur: x[0] in chg ? chg[x[0]] : x[2],
  max_brut_kg: x[0] === 'A906' ? 16 : '', compense_par: x[0] === 'A906' ? 'A907' : '', ou: 'melangeuse', role: ''}));
const PREPA = [['A902', 'Ration VL inventée', 20, 'ration_vl'], ['A901', 'Foin inventé', 4, 'paille'], ['A903', 'Zeo inventé', 1.5, 'zeo']]
  .map((x, i) => ({ordre: i + 1, code: x[0], aliment: x[1], type_valeur: 'kg_brut_vache', valeur: x[2], max_brut_kg: '', compense_par: '', ou: i ? 'hors_melangeuse' : 'melangeuse', role: x[3]}));
const pres = (a, b) => typeof a === 'number' && Math.abs(a - b) <= 0.01;

function parcours(api) {
  const g = H.ferme({api, analyses: [['Maïs du bas inventé', 35, '2027-02-20', 'A906']]}), t = 'Ration_reference';
  /* contrat : « versions ». Api.gs écrase ce nom ({api, melangeuse}) : RationRef.gs ne peut pas le rendre, on lit « historique » (ligne « contrat » du rapport) */
  const liste = r => Array.isArray(r.versions) ? r.versions : r.historique;
  const n = () => g.lignes(t).length;
  const F = code => JSON.parse(g.executer(`JSON.stringify((${code}) || null)`));
  const active = (lot, d) => F(`rationref_active_("${lot}", "${d}")`), moteur = (lot, d) => F(`rationref_pourMoteur_("${lot}", "${d}")`), recette = d => F(`rationref_recettePrepa_("${d}")`);
  const calc = c => ({brut: (c || {}).brutVache, de: k => (((c || {}).lignes || []).find(l => l.code === k) || {}).brut});
  const envoi = (id, lot, du, lignes, plus = {}) => ({id, lot, du, lignes, motif: 'essai', auteur: 'Pirate', ...plus});

  essai('P2-01', 'préparation : fiches et analyses', () => {
    for (const x of INV) g.dire(K, 'aliments.ecrire', {code: x[0], nom: x[1], nomCourt: x[1].split(' ')[0], categorie: x[0] === 'A903' ? 'mineral' : ['A902', 'A905'].includes(x[0]) ? 'concentre' : 'fourrage', emplacement: 'Test', msDefaut: x[3], du: '2027-01-01', au: '', alias: ''});
  });

  essai('P2-02', 'aucune version', () => {
    const r = g.appel(K, 'rationref.etat');
    ok(r.ok && r.source === 'feuille' && !r.active, 'rationref.etat sans version : source "feuille", pas d\'active', 'P2-02', r.ok ? [r.source, r.active] : r.erreur);
    ok(Array.isArray(liste(r)) && liste(r).length === 0 && /A90[1-7]/.test(JSON.stringify(r.feuille || '')), '… versions vide, ancienne ration de la feuille montrée', 'P2-02', [liste(r), r.feuille]);
    ok(active(VL, '2027-03-05') === null, 'rationref_active_ = null', 'P2-02', active(VL, '2027-03-05'));
    ok(moteur(VL, '2027-03-05') === null, 'rationref_pourMoteur_ = null', 'P2-02', moteur(VL, '2027-03-05'));
    ok(recette('2027-03-05') === null, 'sans recette : rationref_recettePrepa_ = null', 'P2-02', recette('2027-03-05'));
  });

  essai('P2-02', 'essayer', () => {
    const r = g.appel(K, 'rationref.essayer', {lot: VL, lignes: lignesVL()});
    ok(r.ok && pres(calc(r.calcul).brut, 50), 'essayer : 50 kg bruts par vache', 'P2-02', r.ok ? r.calcul : r.erreur);
    ok(Array.isArray(r.changements), 'essayer : changements (liste)', 'P2-02', r.changements);
    ok(n() === 0, 'essayer n\'écrit rien', 'P2-02', n());
  });

  essai('P2-02', 'droits', () => {
    for (const [cle, qui] of [[R, 'responsable'], [S, 'salarié'], [C, 'chauffeur']]) {
      g.refus(cle, 'rationref.etat', {_ecriture: false}, t, `rationref.etat par le ${qui}`, 'P2-02');
      g.refus(cle, 'rationref.essayer', {lot: VL, lignes: lignesVL(), _ecriture: false}, t, `rationref.essayer par le ${qui}`, 'P2-02');
      g.refus(cle, 'rationref.enregistrer', envoi('RRDROIT' + cle.slice(0, 4), VL, '2027-03-01', lignesVL()), t, `rationref.enregistrer par le ${qui}`, 'P2-02');
    }
    g.refus(K, 'rationref.enregistrer', envoi('RRSANSECR1', VL, '2027-03-01', lignesVL(), {_ecriture: false}), t, 'enregistrer sans _ecriture', 'P2-02');
  });

  essai('P2-02', 'contrôles avant d\'écrire', () => {
    const non = (lot, lignes, quoi) => g.refus(K, 'rationref.enregistrer', envoi('RRCTRL' + Math.random().toString(36).slice(2, 10), lot, '2027-03-01', lignes, {confirme: true}), t, quoi, 'P2-02');
    non(VL, lignesVL({A901: 41}), 'valeur de 41 kg');
    non(VL, lignesVL({A901: -1}), 'valeur négative');
    non(VL, lignesVL().concat([{...lignesVL()[0], ordre: 8}]), 'code en double');
    non(VL, lignesVL().map(l => l.code === 'A901' ? {...l, code: 'A999'} : l), 'code inconnu');
    non(VL, lignesVL().filter(l => l.code !== 'A907'), 'compense_par absent de la ration');
    non('PREPA', PREPA.slice(0, 2), 'PREPA sans le rôle zeo');
  });

  essai('P2-02', 'version 1', () => {
    g.onglet_etroit(t, COL.slice(0, 6));
    const e = envoi('RRVERSION01', VL, '2027-03-01', lignesVL());
    const r = g.dire(K, 'rationref.enregistrer', e);
    ok(r.ok && r.source === 'appli' && !!r.active && r.active.version === 1, 'v1 enregistrée sans confirme ; réponse comme etat : source "appli", version 1', 'P2-02', r.ok ? [r.source, r.active] : r.erreur);
    ok(r.ok && pres(calc(r.calcul).brut, 50), 'calcul.brutVache = 50', 'P2-02', r.calcul);
    g.entetes(t, COL, 'P2-02');
    const o = g.objets(t);
    ok(o.length === 7 && o.every(l => l.version === 1 && l.code_lot === VL && l.du === "'2027-03-01" && l.motif === 'essai' && l.auteur === 'Kevin' && H.estDate(l.saisi_le)), '7 lignes : version 1, lot, du en texte, motif, auteur connecté, saisi_le date', 'P2-02', o[0]);
    const m = o.find(l => l.code === 'A906') || {};
    ok(m.ordre === 6 && m.valeur === 5.6 && m.max_brut_kg === 16 && m.compense_par === 'A907' && m.type_valeur === 'kg_ms_vache' && m.ou === 'melangeuse' && m.aliment === 'Maïs du bas inventé', 'la ligne du maïs du bas, nombres en nombres', 'P2-02', m);
    g.dire(K, 'rationref.enregistrer', e); g.vider(); g.dire(K, 'rationref.enregistrer', e);
    ok(n() === 7, 'même id renvoyé (même après 6 h) : une seule version', 'P2-02', n());
    const pm = moteur(VL, '2027-03-05') || [], a6 = pm.find(l => l.code === 'A906') || {};
    ok(pm.length === 7 && pm.map(l => l.code).join() === INV.map(x => x[0]).join() && a6.kgMS === 5.6 && a6.maxBrut === 16 && a6.compensePar === 'A907' && !!a6.nom && a6.ordre === 6, 'rationref_pourMoteur_ : les champs de rationDuJour', 'P2-02', a6);
    const act = active(VL, '2027-03-05') || {};
    ok(act.version === 1 && sans(act.du) === '2027-03-01' && (act.lignes || []).length === 7, 'rationref_active_ : version, du, 7 lignes', 'P2-02', act);
    ok(active(VL, '2027-02-28') === null, 'la veille de la v1 : null', 'P2-02', active(VL, '2027-02-28'));
  });

  essai('P2-02', 'MS du jour', () => {
    g.a('2027-03-01');
    let r = g.appel(K, 'rationref.etat');
    ok(r.ok && pres(calc(r.calcul).brut, 50) && pres(calc(r.calcul).de('A906'), 16), 'analyse 35 : maïs du bas 16 kg, total 50', 'P2-02', r.calcul || r.erreur);
    g.dire(K, 'aliments.ms', {id: 'MSMAIS0001', code: 'A906', du: '2027-03-02', type: 'jour', correctionJour: -1.4, motif: 'pluie'});
    g.a('2027-03-02'); r = g.appel(K, 'rationref.etat');
    ok(r.ok && pres(calc(r.calcul).de('A906'), 16) && pres(calc(r.calcul).de('A907'), 7.06) && pres(calc(r.calcul).brut, 50.56), 'maïs du bas à 33,6 : bloqué à 16, maïs du haut 7,06, total 50,56', 'P2-02', r.calcul || r.erreur);
    g.a('2027-03-03'); r = g.appel(K, 'rationref.etat');
    ok(r.ok && pres(calc(r.calcul).brut, 50), 'le lendemain : 50 kg de nouveau', 'P2-02', r.calcul || r.erreur);
  });

  essai('P2-02', 'un changement à la fois, date à venir', () => {
    g.a('2027-03-03'); const avant = n();
    let r = g.appel(K, 'rationref.essayer', {lot: VL, lignes: lignesVL({A901: 2.4, A902: 2})});
    ok(r.ok && [...(r.changements || [])].sort().join() === 'A901,A902', 'essayer : changements = les 2 codes', 'P2-02', r.changements || r.erreur);
    ok(r.ok && pres(calc(r.avant && r.avant.calcul || r.avant).brut, 50), 'essayer : l\'ancienne version à côté (50 kg)', 'P2-02', r.avant);
    ok(n() === avant, 'essayer n\'écrit rien', 'P2-02', n());
    r = g.refus(K, 'rationref.enregistrer', envoi('RRDEUX0001', VL, '2027-03-10', lignesVL({A901: 2.4, A902: 2})), t, '2 aliments changés sans confirme', 'P2-02');
    ok(/A901|Foin/.test(r.erreur || '') && /A902|Orge/.test(r.erreur || ''), '… le refus donne la liste des aliments changés', 'P2-02', r.erreur);
    r = g.dire(K, 'rationref.enregistrer', envoi('RRUNSEUL01', VL, '2027-03-10', lignesVL({A901: 2.4})));
    ok(r.ok && n() === avant + 7 && g.objets(t).slice(-1)[0].version === 2, '1 seul aliment changé : version 2 sans confirme', 'P2-02', r.erreur || n());
    ok(g.journalDit('rationref.enregistrer', '→') && /2[^;]*→[^;]*2[.,]4/.test(g.dernierJournal('rationref.enregistrer') || ''), 'journal avant → après (2 → 2,4)', 'P2-02', g.dernierJournal('rationref.enregistrer'));
    ok((active(VL, '2027-03-09') || {}).version === 1, 'version au 10/03 : inactive le 9', 'P2-02', active(VL, '2027-03-09'));
    ok((active(VL, '2027-03-10') || {}).version === 2, '… active le 10', 'P2-02', active(VL, '2027-03-10'));
    r = g.dire(K, 'rationref.enregistrer', envoi('RRDEUX0002', VL, '2027-03-12', lignesVL({A901: 2.5, A902: 2}), {confirme: true}));
    ok(r.ok && n() === avant + 14 && g.objets(t).slice(-1)[0].version === 3, '2 changements avec confirme : version 3', 'P2-02', r.erreur || n());
    g.refus(K, 'rationref.enregistrer', envoi('RRRECUL001', VL, '2027-03-05', lignesVL({A901: 2.6, A902: 2})), t, 'date plus ancienne qu\'une version déjà là, sans confirme', 'P2-02');
    ok((active(VL, '2027-03-11') || {}).version === 2 && (active(VL, '2027-03-31') || {}).version === 3, 'active = plus grand du ≤ date', 'P2-02', [active(VL, '2027-03-11'), active(VL, '2027-03-31')].map(x => x && x.version));
    r = g.appel(K, 'rationref.etat');
    ok(r.ok && (liste(r) || []).length === 3, 'etat : les 3 versions', 'P2-02', liste(r) || r.erreur);
  });

  essai('P2-02', 'recette de la prépa', () => {
    ok(recette('2027-03-05') === null, 'une ration VL seule : recette null', 'P2-02', recette('2027-03-05'));
    const avant = n(), r = g.dire(K, 'rationref.enregistrer', envoi('RRPREPA001', 'PREPA', '2027-03-01', PREPA));
    ok(r.ok && n() === avant + 3, 'recette PREPA enregistrée (3 lignes)', 'P2-02', r.erreur || n());
    const x = recette('2027-03-05') || {};
    ok(x.rationVL === 20 && x.paille === 4 && x.zeo === 1.5, 'recette relue : 20 / 4 / 1,5', 'P2-02', x);
    ok(recette('2027-02-28') === null, 'avant sa date : null', 'P2-02', recette('2027-02-28'));
    ok(g.objets(t).slice(-3).map(l => l.role).join() === 'ration_vl,paille,zeo', 'les 3 rôles écrits', 'P2-02', g.objets(t).slice(-3).map(l => l.role));
    ok((active(VL, '2027-03-05') || {}).version === 1, 'la recette PREPA ne touche pas la ration VL', 'P2-02', active(VL, '2027-03-05'));
    const ms = lot => ((moteur(lot, '2027-03-02') || []).find(l => l.code === 'A902') || {}).ms;
    ok(ms(VL) === 90 && ms('PREPA') === 90, 'la même MS pour la VL et la prépa', 'P2-02', [ms(VL), ms('PREPA')]);
  });

  essai('P2-02', 'feuille mélangeuse illisible', () => {
    g.props.MEL_SHEET_ID = 'classeur-absent'; g.vider(); g.a('2027-03-03');
    const r = g.appel(K, 'rationref.etat');
    ok(r.ok && r.source === 'appli' && pres(calc(r.calcul).brut, 50), 'rationref.etat répond avec la ration de l\'appli', 'P2-02', r.ok ? r.calcul : r.erreur);
  });
  g.rienEfface('P2-02');
}

parcours('refonte');
if (process.env.API_MAIN !== 'non') { console.log('--- avec l\'Api.gs de main ---'); parcours('main'); }
H.fin();
