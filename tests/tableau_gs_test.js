/* v0.6.4 – action « jour » et écran « Tableau » : les chiffres viennent de la feuille mélangeuse EN SERVICE, jamais de la vieille
   copie de la base ; feuille illisible = « indisponible » ; la liste santé et le reste de « jour » ne changent pas d'un caractère
   (comparés au code v0.6.3 si git l'a). Données INVENTÉES. Usage : node tests/tableau_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
const F = require('./faux_google');
let nOk = 0, nKo = 0, nSaute = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const egal = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' : ' + JSON.stringify(a) + ' au lieu de ' + JSON.stringify(b)));
/* horloge figée : même instant pour les deux serveurs comparés (le stock à l'auge baisse avec l'heure) et pour le test.
   Autre heure : ARV_HEURE=2026-12-25T23:58:00 node tests/tableau_gs_test.js */
const VraieDate = Date, T0 = new VraieDate(process.env.ARV_HEURE || '2026-12-22T10:00:00').getTime();
function figer(V) { const D = function (...a) { return a.length ? new V(...a) : new V(T0); }; D.prototype = V.prototype; D.now = () => T0; D.parse = V.parse; D.UTC = V.UTC; return D; }
Date = figer(VraieDate);   // eslint-disable-line no-global-assign
const p2 = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()), fr = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
const jourMoins = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return iso(d); };
const K = 'CLEKEVIN000000000001', L = 'CLELEA00000000000001', AUJ = iso(new Date());
const FICHIERS = ['Api', 'Refus', 'Melangeuse', 'Sante', 'Sante6Noyau', 'Sante6', 'Assistant', 'SanteAttention'].map(x => 'apps-script/' + x + '.gs');

function onglets(ss, vaches, retenu, precedente, silo) {
  const m = (n, l) => { const sh = ss.insertSheet(n); l.forEach(x => sh.d.push(x)); };
  m('Réglage vache', [['Préparation du jour'], [], [], ['Date', fr(AUJ)], ['Opérateur', 'Léa'], ['Vaches à la traite', vaches], ['Distribution précédente à', precedente], ["L'auge sera vide vers", '12:30'],
    ["On distribue aujourd'hui à", '17:00'], ['% du jour calculé', '95 %'], ['% retenu', retenu], ['État des bouses', 'normales'], ['Rumination min/VL/j', 555]]);
  m('Ration_100', [['Ma ration'], [], [], ['Aliment', '% MS'], ['Paille', 0.88, '', '', '', '', 1, 1.1], [silo, 0.4, '', '', '', '', vaches / 10, vaches / 5], ['Eau', 0, '', '', '', '', 0, 0], ['TOTAL'], ['après', 1, '', '', '', '', 9, 9]]);
  m('Analyse MS', [['ANALYSES'], [], [], ['Fourrage', 'MS en vigueur', 'Analyse du', 'Par', 'Age', 'Alerte'], [silo, 0.4, '05/12/2026', 'Léa', 20, 'ANALYSE A REFAIRE'], ['Maïs sans analyse', 0.35, '', '', '', 'Aucune analyse'], ['Herbe', 0.3, '20/12/2026', 'Léa', 2, ''], ['Date', 'Prenom']]);
}
function base(version, o = {}) {
  const g = F.creer();
  g.G.Date = figer(vm.runInContext('Date', g.G));
  if (!version) g.charger(FICHIERS);
  else FICHIERS.forEach(f => vm.runInContext(cp.execFileSync('git', ['show', version + ':' + f], {cwd: F.RACINE, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore']}), g.G, {filename: f}));
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}, [L]: {prenom: 'Léa', role: 'salarie', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}, {prenom: 'Léa'}]);
  g.executer('ecrireReglageApi_({prenom: "Kevin", role: "kevin"}, "acces.semaine_test", "non", "", "acces")');
  onglets(g.G.SpreadsheetApp.getActive(), 150, '70 %', '01/12 15:15', 'Vieux silo');            // la vieille copie, dans la base
  if (o.sansFeuille !== true) { const ss = g.G.SpreadsheetApp.create('Feuille en service'); g.props.MEL_SHEET_ID = ss.getId(); onglets(ss, 202, '37,1 %', o.precedente || '12/12 13:03', 'Silo en service');
    const h = ss.insertSheet('Historique'); [['HISTORIQUE'], ['Date', 'Lot', 'Bovins', 'kg brut VL', 'Distribution']].concat((o.histo || []).map(d => [d, 'Vaches', 200, 50, ''])).forEach(x => h.d.push(x)); }
  /* liste santé inventée, tâche faite et refus v0.2 */
  const vache = (numero, n) => ({numero, niveau_attention: n, jours_lactation: 150, criteres: ['Conductivité'], pourquoi: ['Conductivité « en hausse » é à €'], mesures: {dernieres_24h: {lait: 34, rumination: 470, temp_lait_max: 38.8}},
    normale: {lait: 36, rumination: 480, temp_lait_max: 38.8}, v6: {lot: 'Lot de test', quartiers: {AVG: {conductivite: 5}, ARG: {conductivite: 6.2, alerte: true}}, alertes_robot: []}});
  g.drive.fichiers.LISTE = {getDataAsString: () => JSON.stringify({genere_le: AUJ + 'T05:10:00', passage: '05:00', vaches: [vache('9901', 30), vache('9902', 60)]})}; g.props.SANTE_LISTE_FICHIER = 'LISTE';
  const midi = new Date(); midi.setHours(12, 0, 0, 0);
  g.G.SpreadsheetApp.getActive().insertSheet('Tâches faites').d.push(['Horodatage', 'Date', 'Prénom', 'Tâche', 'Libellé', 'Remarque'], [midi, fr(AUJ), 'Léa', 'refus', 'Refus', '']);
  g.G.SpreadsheetApp.getActive().insertSheet('Refus').d.push(['Horodatage', 'Date', 'Prénom', 'VL (kg)', 'a', 'b', 'c', 'd', 'Porcherie'], [midi, fr(AUJ), 'Léa', 100, 0, 0, 0, 0, 60]);
  return g;
}

/* ---------- 1. les chiffres de la feuille en service, pas ceux de la base ---------- */
let g = base(), r = g.appel(K, 'jour');
egal([r.ok, r.reglage.vaches, r.reglage.pctRetenu, r.reglage.source], [true, '202', '37,1 %', 'feuille'], 'chiffres de la feuille en service (la base dit 150 et 70 %)');
egal(r.ration, [{aliment: 'Paille', kgMS: 1, kgBrut: 1.1}, {aliment: 'Silo en service', kgMS: 20.2, kgBrut: 40.4}], 'ration : feuille en service, aliments à 0 et suite du TOTAL écartés');
egal(r.alertes.map(a => a.texte), ['Silo en service : ANALYSE A REFAIRE (analyse du 05/12/2026)', 'Maïs sans analyse : Aucune analyse'], 'alertes MS : feuille en service, fourrage sans analyse compris');
egal(r.pesee, {melangeuses: [], total: 0}, 'pesee : vide (Pesee_VL n\'est plus lue)');
const an = AUJ.slice(5) >= '12-12' ? Number(AUJ.slice(0, 4)) : Number(AUJ.slice(0, 4)) - 1;
egal(r.reglage.date_feuille, an + '-12-12', 'date_feuille = dernière distribution connue, pas la case « Date » qui avance chaque matin (' + r.reglage.date + ')');
egal(base(null, {histo: [jourMoins(3), jourMoins(1), jourMoins(-2)]}).appel(K, 'jour').reglage.date_feuille, jourMoins(1), 'date_feuille : l\'Historique est lu aussi, une date future est écartée');
{ const s = g.G.SpreadsheetApp.openById, compte = {n: 0}; g.G.SpreadsheetApp.openById = id => { compte.n++; return s(id); }; g.appel(L, 'jour'); g.appel(K, 'jour'); egal(compte.n, 0, 'feuille gardée en cache : pas rouverte à chaque appel'); }
/* juste après la mise en ligne : le cache tient encore la forme d'avant */
g = base(); g.cache.mel_feuille_v059 = JSON.stringify({reglageVache: {vaches: 1}, ration100: []}); egal(g.appel(K, 'jour').reglage.vaches, '202', 'cache de l\'ancienne version : la feuille est relue');

/* ---------- 2. feuille illisible : « indisponible », jamais la vieille copie ; santé intacte ---------- */
const sante = JSON.stringify(base().appel(K, 'jour').sante); ok(/9902/.test(sante) && /9901/.test(sante), 'liste santé présente');
const pannes = {'pas reliée': g2 => { delete g2.props.MEL_SHEET_ID; }, 'introuvable': g2 => { g2.props.MEL_SHEET_ID = 'AUTRE'; }, 'vide': g2 => { g2.props.MEL_SHEET_ID = g2.G.SpreadsheetApp.create('vide').getId(); },
  'vieux Melangeuse.gs': g2 => { g2.executer('mel_dateFeuille_ = undefined'); }};
Object.keys(pannes).forEach(n => {
  const g2 = base(); pannes[n](g2); const x = g2.appel(K, 'jour'), t = JSON.stringify([x.reglage, x.ration, x.alertes, x.pesee]);
  ok(x.ok && x.reglage.source === 'indisponible' && x.reglage.date_feuille === '' && x.reglage.vaches === '' && !x.ration.length && !/150|70 %|Vieux silo/.test(t), `feuille ${n} : « indisponible », rien de la vieille copie`);
  egal(JSON.stringify(x.sante), sante, `feuille ${n} : liste santé intacte`);
});

/* ---------- 2 bis. « Réglage vache » : 60 lignes lues, comme l'ancien « jour » ---------- */
{ const g2 = base(), sh = g2.G.SpreadsheetApp.openById(g2.props.MEL_SHEET_ID).getSheetByName('Réglage vache');
  while (sh.d.length < 59) sh.d.push(['', '']);
  sh.d.push(['Lait 50-200 j kg/VL', '47,1'], ['Concentré robot kg/VL', '5,2']);
  const x = g2.appel(K, 'jour').reglage; egal([x.lait50200, x.concentreRobot, x.vaches], ['47,1', '', '202'], 'chiffre à la ligne 60 : lu ; ligne 61 : pas lue, comme avant'); }

/* ---------- 2 ter. onglet « Analyse MS » absent ou abîmé : le chargement continue, « Tableau » dit ce qui manque ---------- */
{ const alim = g2 => { const ss = g2.G.SpreadsheetApp.openById(g2.props.MEL_SHEET_ID), o = require('./alim_feuille_fictive')();
    delete o['Réglage vache']; Object.keys(o).filter(n => n !== 'Analyse MS').forEach(n => { const sh = ss.insertSheet(n); o[n].forEach(l => sh.d.push(l.map(v => v && v.__d ? String(v.__d).slice(11, 16) : v))); }); return ss; };
  const kilos = P => (P.tournees || []).map(t => [t.id, t.lignes.map(l => [l.aliment, l.cible])]);
  const pes = {_ecriture: true, id: 'C1', tournee: 'VL', ordre: 1, code: 'A902', aliment: 'Ensilage de maïs', cible: 3000, net: 3010, heure: '07:15', lecture: 'net'};
  const essai = (nom, casser) => {
    const g2 = base(), ss = alim(g2); casser(g2, ss);
    const P = g2.appel(K, 'melangeuse.plan'), r1 = g2.appel(K, 'melangeuse.pesee', {...pes, _id: '1'}), r2 = g2.appel(K, 'melangeuse.corriger', {...pes, _id: '2', n: 1, net: 2900}),
      x = g2.appel(K, 'jour'), r3 = g2.appel(K, 'melangeuse.fin', {_ecriture: true, _id: '3', id: 'C1', tournee: 'VL', date: AUJ, lignes: [{code: 'A902', aliment: 'Ensilage de maïs', net: 2900}], repartition: {VL_BREHAND: 1}});
    ok(P.ok && P.vl && !P.vl.erreur && r1.ok && r2.ok && r3.ok && r3.tournees.length > 0, `Analyse MS ${nom} : plan, pesée, correction et fin passent` + (P.erreur || (P.vl || {}).erreur || r1.erreur || r2.erreur || r3.erreur || ''));
    return {P, x, k: kilos(P)};
  };
  const sain = essai('en bon état', () => {});
  ok(sain.k.some(t => t[1].length > 2) && !JSON.stringify([sain.P.vl.avertissements, sain.x.alertes]).includes('illisible'), 'en bon état : des cibles, aucun avertissement');
  const jette = () => { throw new Error('onglet abîmé'); };
  const cas = {
    absent: (g2, ss) => { const v = ss.getSheetByName; ss.getSheetByName = n => n === 'Analyse MS' ? null : v(n); },
    'illisible (erreur à la lecture)': (g2, ss) => { ss.getSheetByName('Analyse MS').getRange = jette; },
    'réduit à 3 colonnes': (g2, ss) => { ss.getSheetByName('Analyse MS').largeur(3); },
    'réduit à 10 colonnes': (g2, ss) => { ss.getSheetByName('Analyse MS').largeur(10); },
    vidé: (g2, ss) => { ss.getSheetByName('Analyse MS').d.length = 0; },
    'plein de #REF!': (g2, ss) => { const d = ss.getSheetByName('Analyse MS').d; d.forEach((l, i) => { d[i] = Array(16).fill('#REF!'); }); }
  };
  Object.keys(cas).forEach(n => {
    const e = essai(n, cas[n]);
    egal(e.k, sain.k, `Analyse MS ${n} : mêmes kilos à charger`);
    const dit = e.x.alertes.some(a => /Analyse MS.*illisible/.test(a.texte));
    ok(e.x.reglage.source === 'feuille' && e.x.reglage.vaches === '202' && e.x.ration.length > 0 && (n === 'réduit à 10 colonnes' ? e.x.alertes.length === 2 && !dit : dit), `Analyse MS ${n} : « Tableau » garde ses autres chiffres` + (dit ? ' et dit ce qui manque' : ', alertes comprises'));
    if (/illisible|colonnes/.test(n)) ok(e.P.vl.avertissements.some(a => /Analyse MS/.test(a)), `Analyse MS ${n} : le plan le dit`);
  });
  /* rien de ce qui sert seulement au « Tableau » n'est sur le chemin du chargement */
  const e = essai('en bon état, lectures du « Tableau » toutes en panne', g2 => { g2.G.JETTE = jette; g2.executer('mel_tableau_ = mel_lireAlertesMS_ = mel_dateFeuille_ = JETTE'); });
  egal([e.k, e.x.ok, e.x.reglage.source], [sain.k, true, 'indisponible'], 'lectures du « Tableau » en panne : mêmes kilos, « Tableau » indisponible, « jour » répond');
}

/* ---------- 3. avant / après : tout ce qui n'est pas la mélangeuse reste identique ---------- */
let v = null; try { v = base('v0.6.3'); } catch (e) { nSaute++; console.log('SAUTE  comparaison avec v0.6.3 : ' + String(e.message).split('\n')[0]); }
if (v) {
  const n = base();
  /* deux fonctions absentes du dépôt mais présentes en ligne : l'ancien « jour » les lit s'il y a une page Pesee_VL */
  [[K, 'Kevin'], [L, 'Léa']].forEach(([c, qui]) => {
    const a = v.appel(c, 'jour'), b = n.appel(c, 'jour');
    egal(JSON.stringify(b.sante), JSON.stringify(a.sante), `${qui} : liste santé identique au caractère près`);
    const reste = x => { const y = {...x}; ['reglage', 'ration', 'alertes', 'pesee', 'version', 'versions', 'maj', 'sante', 'ms_alerte'].forEach(k => delete y[k]); return y; };
    egal(reste(b), reste(a), `${qui} : utilisateur, tâches, refus identiques`);
    egal(Object.keys(b).filter(k => k !== 'versions' && k !== 'ms_alerte'), Object.keys(a), `${qui} : mêmes champs, dans le même ordre (+ versions, ms_alerte)`);
    egal(Object.keys(b.reglage).slice(0, Object.keys(a.reglage).length), Object.keys(a.reglage), `${qui} : reglage garde ses champs (+ source, date_feuille)`);
  });
  egal(v.appel(K, 'jour').reglage.vaches, '150', 'preuve : l\'ancien serveur montrait la vieille copie');
}
/* sans clé : refus, mais les versions se voient (contrôle de la mise en ligne) */
r = JSON.parse(g.G.doGet({parameter: {action: 'jour'}}).s); egal([r.ok, r.version, r.versions, r.sante === undefined], [false, '0.6.5', {api: '0.6.5', melangeuse: '0.6.4'}, true], 'sans clé : refusé, versions visibles');

/* ---------- 4. l'écran « Tableau » ---------- */
(async () => {
  const ecran = async rep => {
    const w = {}; vm.runInNewContext(fs.readFileSync(path.join(F.RACINE, 'integres.js'), 'utf8'), {window: w, document: {addEventListener() {}}, console, setTimeout, setInterval() { /* horloge de « Bovins à consulter » (SD-7) : pas utile ici */ }, Date, localStorage: {getItem: () => null}});
    if (!rep) rep = w.ARVORIK.demoLegacy.jour({}, {prenom: 'Kevin', role: 'kevin'});
    const el = {innerHTML: ''}, esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, '');
    await w.ARVORIK.integres.tableau.rendre(el, {esc, api: async () => rep}); return el.innerHTML;
  };
  const rep = (reglage, plus) => ({maj: '', refus: {porcherie: 60}, alertes: [{niveau: 'w', texte: 'ALERTE_MS'}], reglage: {vaches: '202', pctRetenu: '37,1 %', ...reglage}, ...plus});
  let h = await ecran(rep({source: 'feuille', date_feuille: jourMoins(2)}));
  ok(h.includes('Feuille du ' + fr(jourMoins(2))) && !/alert w"><b>Feuille/.test(h) && /37,1/.test(h) && /ALERTE_MS/.test(h), 'feuille de 2 jours : date affichée, pas d\'orange');
  h = await ecran(rep({source: 'feuille', date_feuille: jourMoins(3)})); ok(/alert w"><b>Feuille du /.test(h) && h.includes(fr(jourMoins(3))) && /37,1/.test(h), 'feuille de 3 jours : date en orange, chiffres montrés');
  h = await ecran(rep({source: 'feuille', date_feuille: ''})); ok(/sans date connue/.test(h), 'date inconnue : dit en orange');
  h = await ecran(rep({})); ok(/pas encore à jour/.test(h) && !/37,1|202|ALERTE_MS|Rien à signaler/.test(h) && /Porcherie/.test(h), 'vieux serveur (sans source) : chiffres cachés, c\'est dit ; la porcherie reste');
  h = await ecran(rep({source: 'indisponible', date_feuille: ''})); ok(/indisponible/.test(h) && !/37,1|202|Rien à signaler/.test(h), 'feuille indisponible : chiffres cachés, c\'est dit');
  h = await ecran(null); ok(h.includes('Feuille du ' + fr(AUJ)) && /70,0%/.test(h), 'mode démo : chiffres montrés');
  console.log(`tableau_gs_test : ${nOk} OK, ${nKo} ECHEC, ${nSaute} sauté`);
  process.exit(nKo ? 1 : 0);
})();
