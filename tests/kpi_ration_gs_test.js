/* Test d'acceptation des indicateurs de la ration (apps-script/Kpi.gs), écrit d'après les constats C06, C07, C08, C12
   et les ordres P7-01 / P7-02. Données et ration INVENTÉES (200 vaches, 20 kg de MS du mélange + 5 kg de concentré robot).
   Usage : node tests/kpi_ration_gs_test.js
   Les cas « avec le référentiel » ont besoin d'apps-script/Aliments.gs : sans lui ils sont comptés « non joués ». */
'use strict';
const fs = require('fs'), path = require('path');
const F = require('./faux_google');
let nOk = 0, nKo = 0, nSaute = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const info = m => console.log('INFO ' + m);
const proche = (a, b, e = 0.006) => typeof a === 'number' && Math.abs(a - b) <= e;
const AVEC_POSSIBLE = fs.existsSync(path.join(F.RACINE, 'apps-script/Aliments.gs'));
const saute = m => { nSaute++; console.log('NON JOUÉ (Aliments.gs absent) : ' + m); };

const p2 = n => String(n).padStart(2, '0');
const J = k => { const d = new Date(Date.now() + k * 864e5); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const fr = i => i.slice(8, 10) + '/' + i.slice(5, 7) + '/' + i.slice(0, 4);
const court = i => i.slice(8, 10) + '/' + i.slice(5, 7);
/* la semaine regardée : 7 jours finissant à D ; « 3 » = D-3 */
const D = J(-2), JOUR = k => J(-2 - k), SEMAINE = [6, 5, 4, 3, 2, 1, 0];
const MS_ATTENDUE = 20 + 5 * 0.88;                                  // 24,40
const EFF_ATTENDUE = 8000 * 1.03 * (4.2 + 3.3) / 7 / 200 / MS_ATTENDUE;   // 1,81
const K = 'KEVINCLETEST000001';

/* mélange pour 200 vaches, kg brut / % MS → 4 000 kg MS, 900 kg de concentré */
const MELANGE = [['A130', 'Maïs 2026', 7020, 40], ['A133', 'Foin broyé en big', 500, 80],
  ['A016', '2/3 orge + 1/3 farine de maïs', 400, 88], ['A027', 'Dual Soy', 500, 88]];

/* o : sans (jours sans mélangeuse), vaches(k), double {k: true} (chargement de 2 jours), robotAbsent {k: [colonnes]},
   mgAbsente {k: 'mg'|'mp'}, melange, aliments (charger Aliments.gs), ancienne (feuille « Historique rations »), sansColonneH */
function monde(o = {}) {
  const g = F.creer(), G = g.G;
  const vide = () => ({hasNext: () => false, next: () => null});
  G.DriveApp.getFilesByName = vide;
  G.MimeType = {GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet'};
  const fichiers = ['apps-script/Api.gs', 'apps-script/Journee.gs', 'apps-script/Veaux.gs', 'apps-script/Rapports.gs', 'apps-script/Kpi.gs'];
  if (o.aliments) fichiers.push('apps-script/Aliments.gs');
  g.charger(fichiers);
  g.executer('function mel_planningRoles_(iso) { return { roles: {}, source: "planning (test)" }; }');
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin', mail: 'kevin@ferme-test.invalid'}]);
  const ss = G.SpreadsheetApp.getActive(), sans = o.sans || [], vaches = o.vaches || (() => 200);
  const melange = o.melange || MELANGE;

  const ent = G.kpiEntetes_(), sh = ss.insertSheet('KPI – jours');
  sh.appendRow(ent.slice());
  SEMAINE.forEach(k => {
    const n = vaches(k), trou = sans.includes(k) && !(o.double || {})[k + 1];   // k + 1 = la veille (chargée pour 2 jours)
    /* les jours sans mélangeuse ont un lait et un troupeau très différents : ils ne doivent compter nulle part */
    const v = {lait_l: trou ? 80000 : 40 * n, vaches: trou ? 500 : n, _csv_lait_kg: 41.2 * (trou ? 500 : n),
      _csv_vaches: trou ? 500 : n, conc_100: 12.1359 /* 5 kg pour 41,2 kg de lait, arrondi à 4 décimales comme dans la feuille */, mg: 4.2, mp: 3.3};
    ((o.robotAbsent || {})[k] || []).forEach(c => delete v[c]);
    if ((o.mgAbsente || {})[k]) delete v[o.mgAbsente[k]];
    sh.appendRow(ent.map((e, i) => i === 0 ? "'" + JOUR(k) : e === 'Statut traites' ? 'réel' : v[e] === undefined ? '' : v[e]));
  });

  const sR = ss.insertSheet('Ration_100');
  for (let i = 0; i < 4; i++) sR.appendRow(['titre']);
  sR.appendRow(['Maïs 2026', 0.40, 0, 0, 0, 0, 14.04, 35.1]);
  sR.appendRow(['Foin broyé en big', 0.80, 0, 0, 0, 0, 2, 2.5]);
  sR.appendRow(['2/3 orge + 1/3 farine de maïs', 0.88, 0, 0, 0, 0, 1.76, 2]);
  sR.appendRow(['Dual Soy', 0.88, 0, 0, 0, 0, 2.2, 2.5]);
  if (!o.sansColonneH) sR.appendRow(['Concentré robot', 0.88, 0, 0, 0, 0, 0, 5]);

  const sC = ss.insertSheet('Consommations_jour');
  sC.appendRow(['date', 'code_lot', 'lot', 'code_ferme', 'aliment', 'kg_brut_charge', 'jours_couverts', 'kg_brut_jour', 'ms_pct', 'kg_ms_jour',
    'animaux', 'kg_brut_animal_j', 'id_chargement', 'tournee', 'source', 'date_maj']);
  const sH = ss.insertSheet('Historique rations');
  sH.appendRow(['Date', 'Heure distribution', 'Lot', 'Melangeuse', 'Ligne', 'Aliment ou etape', 'Prevu (kg)', 'Charge ou sorti (kg)', 'Ecart', 'Operateur', 'Animaux', 'Jours couverts']);
  SEMAINE.filter(k => !sans.includes(k)).forEach(k => {
    const n = vaches(k), j = (o.double || {})[k] ? 2 : 1;
    melange.forEach(([code, nom, kg, ms]) => {
      const jour = kg * n / 200, charge = jour * j;
      if (o.ancienne) sH.appendRow([fr(JOUR(k)), '10:00', 'Vaches laitieres', '1', 'Aliment', nom, '', charge, '', 'Test', n, j]);
      else sC.appendRow(["'" + JOUR(k), 'VL_BREHAND', 'Vaches laitieres', code, nom, charge, j, jour, ms, jour * ms / 100, n, jour / n, 'ch' + k, 1, 'appli', '']);
    });
  });
  if (o.avant) o.avant(g);

  const m = {g, G, sh};
  m.relever = () => { const e = G.kpiVeille_(true); G.kpiViderCache_(); return e; };
  m.v = (k = 0) => (G.kpiLireTable_().jours[JOUR(k)] || {v: {}}).v;
  m.col = nom => sh.d[0].indexOf(nom) + 1;
  m.rang = k => sh.d.findIndex(l => String(l[0]).replace(/^'/, '') === JOUR(k)) + 1;
  m.tuiles = () => g.appel(K, 'kpi.tuiles', {});
  m.detail = () => g.appel(K, 'kpi.detail', {id: 'ms_vache'});
  m.relever();
  return m;
}
/* tous les textes d'une réponse, une ligne de tableau = un texte */
const textes = x => Array.isArray(x) ? (x.every(y => typeof y !== 'object' || y === null) ? [x.join(' | ')] : [].concat(...x.map(textes)))
  : x && typeof x === 'object' ? [].concat(...Object.values(x).map(textes)) : [String(x)];
const QUATRE = ['ms_vache', 'efficacite', 'conc_total_vache', 'conc_total_100'];
const rien = v => QUATRE.every(id => v[id] === undefined);
const montre = v => QUATRE.map(id => id + '=' + v[id]).join(' ') + ' trous=' + v._ration_trous;

/* ---------- semaine complète ---------- */
{
  const m = monde(), v = m.v();
  ok(proche(v.ms_vache, 24.40), 'semaine complète : MS distribuée / vache = 20 + 5 × 0,88 = 24,40 (' + v.ms_vache + ')');
  ok(proche(v.efficacite, EFF_ATTENDUE) && Math.round(v.efficacite * 100) === 181, 'semaine complète : efficacité = 8 000 × 1,03 × 7,5 ÷ 7 ÷ 200 ÷ 24,40 = 1,81 (' + v.efficacite + ')');
  ok(proche(v.conc_total_vache, 9.5), 'semaine complète : concentré / vache = 4,5 (A016 compté) + 5 = 9,5 kg (' + v.conc_total_vache + ')');
  ok(proche(v.conc_total_100, 9.5 / 41.2 * 100, 0.05), 'semaine complète : concentré / 100 L inchangé = 9,5 kg ÷ 41,2 kg de lait × 100 = 23,06 (' + v.conc_total_100 + ')');
  ok(v._ration_trous === 0, 'semaine complète : _ration_trous = 0 (' + v._ration_trous + ')');
  const c = m.sh.d[0];
  ok(c.indexOf('_ration_trous') > c.indexOf('_robot_def') && c.indexOf('_robot_def') > 0, 'colonne de travail _ration_trous ajoutée après les colonnes de travail existantes');
  const t = m.tuiles(), def = id => (t.defs || []).find(d => d.id === id) || {};
  ok(def('ms_vache').titre === 'MS distribuée / vache', 'titre exact « MS distribuée / vache » (' + def('ms_vache').titre + ')');
  ok(def('ms_vache').aide === 'Mélange distribué sur 7 jours ÷ vaches de ces jours, + concentré du robot. Les refus ne sont pas retirés.', 'aide exacte de la MS distribuée');
  ok(def('efficacite').aide === 'Lait corrigé à 7 % (kg) ÷ MS distribuée. Pas affichée s\'il manque le robot, la MG ou la MP.', 'aide exacte de l\'efficacité');
  ok(def('ms_vache').objectif > 0 && def('conc_total_vache').objectif > 0, 'robot connu dans la ration : objectifs de MS et de concentré présents');

  /* seconde écriture sans changement : seul « Mis à jour » est reposé, comme la version en ligne sur la vraie feuille */
  const avant = JSON.stringify(m.sh.d);
  let ecritures = 0;
  const gr = m.sh.getRange;
  m.sh.getRange = (...a) => { const r = gr(...a), s = r.setValues; r.setValues = x => { if (a[1] !== c.indexOf('Mis à jour') + 1 || (a[3] || 1) !== 1) ecritures++; return s(x); }; r.setValue = x => r.setValues([[x]]); return r; };
  const e2 = m.relever();
  ok(e2.lignes === 0 && ecritures === 0 && JSON.stringify(m.sh.d) === avant, 'second relevé sans changement : rien d\'autre que « Mis à jour » (' + e2.lignes + ' ligne(s), ' + ecritures + ' autre(s) écriture(s))');
  m.sh.getRange = gr;
}

/* ---------- vaches différentes selon les jours : somme des vaches des jours comptés ---------- */
{
  const n = {6: 180, 5: 190, 4: 200, 3: 500, 2: 210, 1: 220, 0: 200};
  const v = monde({vaches: k => n[k], sans: [3]}).v();
  ok(proche(v.ms_vache, 24.40) && proche(v.efficacite, EFF_ATTENDUE) && proche(v.conc_total_vache, 9.5), 'vaches-jours : troupeau de 180 à 220 et un jour vide → mêmes chiffres par vache (' + montre(v) + ')');
}

/* ---------- jours sans mélangeuse ---------- */
[[[3], 1], [[5, 3, 1], 3], [[5, 4, 3, 2], 4]].forEach(([sans, n]) => {
  const m = monde({sans}), v = m.v();
  ok(proche(v.ms_vache, 24.40) && proche(v.efficacite, EFF_ATTENDUE) && proche(v.conc_total_vache, 9.5), n + ' jour(s) sans mélangeuse (' + (7 - n) + ' comptés) : toujours 24,40 et 1,81 (' + montre(v) + ')');
  ok(v._ration_trous === n, n + ' jour(s) sans mélangeuse : _ration_trous = ' + n + ' (' + v._ration_trous + ')');
  if (n === 1) {
    const recu = ((((m.tuiles().jours || {})[D]) || {v: {}}).v || {})._ration_trous;
    ok(recu === 1, 'le nombre de jours sans mélangeuse arrive au téléphone avec les tuiles (l\'écran en a besoin pour « estimé ») (' + recu + ')');
    const l = textes(m.detail()).filter(x => x.includes(court(JOUR(3))));
    ok(l.some(x => /m[ée]langeuse/i.test(x)), 'détail : le jour sans mélangeuse (' + court(JOUR(3)) + ') est cité');
  }
});
{
  const v = monde({sans: [5, 4, 3, 2, 1]}).v();
  ok(rien(v), '5 jours sans mélangeuse (2 comptés) : rien n\'est affiché (' + montre(v) + ')');
}

/* ---------- un chargement de 2 jours ---------- */
[false, true].forEach(ancienne => {
  const v = monde({sans: [3], double: {4: true}, ancienne}).v();
  const ou = ancienne ? 'ancienne feuille' : 'appli';
  ok(proche(v.ms_vache, 24.40) && proche(v.efficacite, EFF_ATTENDUE), ou + ' : chargement de 2 jours réparti sur 2 jours → 24,40 et 1,81 (' + montre(v) + ')');
  ok(v._ration_trous === 0, ou + ' : le jour couvert par le chargement de 2 jours n\'est pas un trou (' + v._ration_trous + ')');
});

/* ---------- robot réel ou rien (la ration annonce pourtant 5 kg en colonne H) ---------- */
['conc_100', '_csv_lait_kg', '_csv_vaches'].forEach(c => {
  const v = monde({robotAbsent: {3: [c]}}).v();
  ok(rien(v), 'robot absent 1 jour (' + c + ') : ni MS, ni efficacité, ni concentré (' + montre(v) + ')');
});
{
  const m = monde({robotAbsent: {3: ['conc_100']}});
  ok(textes(m.detail()).some(x => x.includes(court(JOUR(3))) && /robot/i.test(x)), 'détail : le jour sans robot (' + court(JOUR(3)) + ') est cité');
  const tous = {}; SEMAINE.forEach(k => { tous[k] = ['conc_100', '_csv_lait_kg', '_csv_vaches']; });
  const t = monde({robotAbsent: tous});
  ok(SEMAINE.every(k => rien(t.v(k))), 'robot toujours absent : aucun des 4 indicateurs, aucun jour (' + montre(t.v()) + ')');
  const s = monde({robotAbsent: {3: ['conc_100']}, sans: [3]});
  ok(proche(s.v().ms_vache, 24.40), 'robot absent un jour SANS mélangeuse (jour non compté) : 24,40 quand même (' + s.v().ms_vache + ')');
  const h = monde({sansColonneH: true}), defs = h.tuiles().defs || [];
  ok(proche(h.v().ms_vache, 24.40), 'colonne H vide mais robot réel : 24,40');
  ok(['ms_vache', 'conc_total_vache'].every(id => { const d = defs.find(x => x.id === id); return d && d.objectif === undefined; }),
    'robot de la ration inconnu (colonne H vide) : pas d\'objectif de MS ni de concentré');
}

/* ---------- MG ou MP absente ---------- */
['mg', 'mp'].forEach(c => {
  const v = monde({mgAbsente: {3: c}}).v();
  ok(v.efficacite === undefined && proche(v.ms_vache, 24.40) && proche(v.conc_total_vache, 9.5), c.toUpperCase() + ' absente un jour : pas d\'efficacité, MS et concentré gardés (' + montre(v) + ')');
});
{
  const v = monde({mgAbsente: {3: 'mg'}, sans: [3]}).v();
  ok(proche(v.efficacite, EFF_ATTENDUE), 'MG absente un jour non compté : efficacité 1,81 quand même (' + v.efficacite + ')');
}

/* ---------- catégories : A016, référentiel, aliment inconnu ---------- */
{
  const m = monde();
  ok(proche(m.v().conc_total_vache, 9.5), 'sans Aliments.gs : A016 (« 2/3 orge + 1/3 farine de maïs », code A016) compté en concentré (' + m.v().conc_total_vache + ')');
  const a = monde({ancienne: true}).v();
  info('sans Aliments.gs, ancienne feuille (nom seul, pas de code) : concentré / vache = ' + a.conc_total_vache + ' (9,5 si A016 est reconnu par son nom, 7,5 sinon)');
  /* aliment inconnu : même mélange, 200 kg de Dual Soy remplacés par un aliment que personne ne connaît */
  const inconnu = MELANGE.slice(0, 3).concat([['A027', 'Dual Soy', 300, 88], ['A999', 'Truc inventé', 200, 88]]);
  const u = monde({melange: inconnu}).v();
  ok(proche(u.ms_vache, 24.40) && proche(u.conc_total_vache, 9.5), 'sans Aliments.gs : aliment inconnu classé comme avant (par le nom), rien ne disparaît (' + montre(u) + ')');
}
if (!AVEC_POSSIBLE) ['A016 par le code', 'A016 par le nom', 'catégorie du référentiel', 'aliment « pas classé »'].forEach(saute);
else {
  const m = monde({aliments: true});
  ok(proche(m.v().conc_total_vache, 9.5) && proche(m.v().ms_vache, 24.40), 'avec Aliments.gs : A016 (par le code) compté en concentré (' + montre(m.v()) + ')');
  ok(!textes(m.detail()).some(x => /pas class/i.test(x)), 'avec Aliments.gs : tous les aliments connus, rien « pas classé »');
  const a = monde({aliments: true, ancienne: true}).v();
  ok(proche(a.conc_total_vache, 9.5), 'avec Aliments.gs : ancienne feuille (nom seul), A016 compté en concentré (' + a.conc_total_vache + ')');
  /* le nom dirait « fourrage » (herbe) ; le référentiel dit concentré : le référentiel gagne */
  const ref = g => {
    const s = g.G.SpreadsheetApp.getActive().insertSheet('Referentiel_aliments');
    s.appendRow(g.G.ALIMENTS_ENTETES.slice());
    s.appendRow(g.G.ALIMENTS_ENTETES.map(e => ({code: 'A901', nom: 'Herbe concentrée inventée', categorie: 'concentre'}[e] || '')));
  };
  const r = monde({aliments: true, avant: ref, melange: MELANGE.slice(0, 3).concat([['A901', 'Herbe concentrée inventée', 500, 88]])}).v();
  ok(proche(r.conc_total_vache, 9.5), 'catégorie prise dans le référentiel (code A901), pas dans le nom (' + r.conc_total_vache + ')');
  const u = monde({aliments: true, melange: MELANGE.slice(0, 3).concat([['A027', 'Dual Soy', 300, 88], ['A999', 'Truc inventé', 200, 88]])});
  ok(proche(u.v().conc_total_vache, 9.5), 'avec Aliments.gs : aliment inconnu classé par le nom (' + u.v().conc_total_vache + ')');
  const tx = textes(u.detail());
  ok(tx.some(x => /pas class/i.test(x)) && tx.some(x => x.includes('Truc inventé')), 'détail : l\'aliment inconnu est cité comme « pas classé »');
}

/* ---------- formats de « KPI – jours » et case au format date ---------- */
{
  const TEXTE = ['Date', 'Statut traites', 'Mis à jour'];
  const attendu = e => TEXTE.includes(e) ? '@' : '0.00';
  const mauvais = (m, rang) => m.sh.d[0].filter((e, i) => e && m.sh.getRange(rang, i + 1).getNumberFormat() !== attendu(e));   // sans titre = BI:BK du passage : jamais touchées
  const m = monde();                                       // premier relevé : réécriture complète (ligne d'aujourd'hui en plus)
  let pb = [...new Set([].concat(...m.sh.d.slice(1).map((l, i) => mauvais(m, i + 2))))];
  ok(!pb.length, 'réécriture complète : "@" sur Date, Statut, Mis à jour ; "0.00" ailleurs (faux : ' + pb.slice(0, 6).join(', ') + (pb.length > 6 ? '… ' + pb.length : '') + ')');

  const r = m.rang(3), largeur = m.sh.d[0].length;
  m.sh.getRange(r, 1, 1, largeur).setNumberFormat('dd/MM/yyyy');
  m.sh.getRange(r, m.col('refus_vl')).setValue(350);
  const lue = m.sh.getRange(r, m.col('refus_vl')).getValue();
  ok(typeof lue !== 'number' && lue.getFullYear() === 1900 && lue.getMonth() === 11 && lue.getDate() === 15, 'faux tableur : 350 au format date est rendu comme le 15/12/1900');
  ok(m.v(3).refus_vl === 350, 'case nombre au format date : relue 350 (' + m.v(3).refus_vl + ')');
  m.sh.getRange(r, m.col('mg')).setNumberFormat('0.00').setValue(4.25);        // la ligne change : elle sera réécrite seule
  m.relever();
  const brut = m.sh.d[r - 1][m.col('refus_vl') - 1];
  ok(brut === 350 && m.sh.getRange(r, m.col('refus_vl')).getValue() === 350, 'la case réécrite vaut 350, en nombre (' + brut + ')');
  pb = mauvais(m, r);
  ok(!pb.length, 'réécriture d\'une seule ligne : les formats sont reposés sur toute la ligne (faux : ' + pb.slice(0, 6).join(', ') + (pb.length > 6 ? '… ' + pb.length : '') + ')');

  /* une vraie date déjà dans la case (comme Google la rend) */
  const n = monde(), q = n.rang(3);
  n.sh.getRange(q, n.col('refus_vl')).setNumberFormat('dd/MM/yyyy').setValue(n.g.executer('new Date(1900, 11, 15)'));
  ok(n.v(3).refus_vl === 350, 'Date 1900-12-15 dans une case nombre → 350 (' + n.v(3).refus_vl + ')');
  n.sh.getRange(q, n.col('mg')).setValue(4.25);
  n.relever();
  ok(n.sh.d[q - 1][n.col('refus_vl') - 1] === 350, 'et la case réécrite vaut 350 (' + n.sh.d[q - 1][n.col('refus_vl') - 1] + ')');
}

console.log(`\n${nOk} OK, ${nKo} échec(s)` + (nSaute ? `, ${nSaute} non joué(s)` : ''));
process.exit(nKo ? 1 : 0);
