/* « KPI – jours » et le passage du matin, qui y écrit À LA MAIN en BI, BJ, BK (lait 50-200 jours).
   L'onglet de 63 colonnes est construit par la version EN LIGNE (git show 3ff8ad3), puis le passage ajoute BI:BK.
   Deux mondes, mêmes données, 3 jours de suite (relevés, mise à jour forcée, passage, archivage du journal) :
   « ligne » = version en ligne, « neuf » = apps-script de ce dossier. Données INVENTÉES.
   Prouvé : BI:BK intactes ; A à BH aux mêmes lettres et aux mêmes valeurs ; colonnes neuves après BK ; mention « estimé ».
   Usage : node tests/kpi_colonnes_passage_gs_test.js */
'use strict';
process.env.TZ = 'Europe/Paris';
const vm = require('vm'), {execFileSync} = require('child_process');
const F = require('./faux_google');
const EN_LIGNE = '3ff8ad3';
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK    ' : 'ECHEC ') + m); };
const FICHIERS = ['Api', 'Journee', 'Veaux', 'Rapports', 'Kpi'];
const K = 'KEVINCLETEST000001';
const p2 = n => String(n).padStart(2, '0');
const plus = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const J1 = '2027-03-10';
/* les colonnes que la refonte CALCULE autrement (ration réelle) : seules permises à différer quand il y a des mélangeuses */
const RATION = ['ms_vache', 'efficacite', 'conc_total_vache', 'conc_total_100'];

function monde(enLigne) {
  const g = F.creer(); let t = 0;
  const V = vm.runInContext('Date', g.G);
  const D = function (...a) { return a.length ? new V(...a) : new V(t); };
  D.prototype = V.prototype; D.now = () => t; D.parse = V.parse; D.UTC = V.UTC; g.G.Date = D;
  g.a = s => { t = new V(s + ':00').getTime(); Object.keys(g.cache).forEach(k => delete g.cache[k]); };
  g.a(J1 + 'T06:00');
  g.G.MimeType = {GOOGLE_SHEETS: 'application/vnd.google-apps.spreadsheet'};
  if (enLigne) FICHIERS.forEach(f => vm.runInContext(execFileSync('git', ['show', EN_LIGNE + ':apps-script/' + f + '.gs'], {cwd: F.RACINE, encoding: 'utf8', maxBuffer: 1 << 26}), g.G, {filename: f + '.gs'}));
  else g.charger(FICHIERS.map(f => 'apps-script/' + f + '.gs'));
  g.executer('function mel_planningRoles_() { return { roles: {}, source: "test" }; }');
  g.executer('function accesSemaineTestApi_() { return true; }');
  g.props.API_CLES = JSON.stringify({[K]: {prenom: 'Kevin', role: 'kevin', actif: true}});
  g.personnes([{prenom: 'Kevin', role: 'kevin'}]);
  /* faux Drive : la synthèse des traites, réécrite chaque matin */
  const iter = l => { const c = l.slice(); return {hasNext: () => c.length > 0, next: () => c.shift()}; };
  let synth = null, maj = 0;
  g.synthese = (dernier, n) => {
    const parJour = [];
    for (let k = n - 1; k >= 0; k--) {
      const d = plus(dernier, -k), q = Number(d.slice(8));
      parJour.push({date: d, statut: 'réel', lait_total_robots: 8000 + q * 10, vaches_traites: 190 + (q % 5),
        litres: {tank_principal: 7500 + q * 10, tank_2: 100, egout: 100, m4use_canne: 30, veaux: 200}, litres_par_vache: {tank_principal: 38, egout: 0.5, veaux: 1}});
    }
    const texte = JSON.stringify({format: 'arvorik-traites-2', mis_a_jour: dernier, dernier_jour: dernier, par_jour: parJour}), quand = new V(t + (++maj));
    synth = {getId: () => 'synthese_abcdefghij', getName: () => 'traites_brehand.json', getLastUpdated: () => quand, getBlob: () => ({getDataAsString: () => texte})};
  };
  g.G.DriveApp.getFilesByName = n => iter(n === 'traites_brehand.json' && synth ? [synth] : []);
  g.sh = () => g.feuilles['KPI – jours'];
  g.relever = force => { const r = g.executer('kpiVeille_(' + !!force + ')'); return r; };
  g.ligne = d => g.sh().d.findIndex(l => String(l[0]).replace(/^'/, '') === d);
  return g;
}
/* insertRowsBefore n'est pas dans le faux tableur : la ligne entière descend, comme dans Google */
const avecInsertion = sh => { sh.insertRowsBefore = (avant, n) => { sh.d.splice(avant - 1, 0, ...Array.from({length: n}, () => [])); return sh; }; };
const refus = (g, d, kg) => {
  let sh = g.feuilles.Refus;
  if (!sh) { sh = g.G.SpreadsheetApp.getActive().insertSheet('Refus'); sh.appendRow(['horodatage', 'date', 'heure', 'prenom', 'id', 'code_lot', 'lot', 'kg_restant']); }
  sh.appendRow([new g.G.Date(d + 'T07:00:00'), d, '07:00', 'Kevin', 'r' + d, 'VL_BREHAND', 'VL', kg]);
};
const melange = (g, d) => {
  let sh = g.feuilles.Consommations_jour;
  if (!sh) { sh = g.G.SpreadsheetApp.getActive().insertSheet('Consommations_jour'); sh.appendRow(['date', 'code_lot', 'aliment', 'code_ferme', 'kg_brut_jour', 'jours_couverts', 'ms_pct', 'animaux', 'id_chargement']); }
  sh.appendRow([d, 'VL_BREHAND', 'Maïs inventé', 'A901', 5000, 1, 35, 200, 'c' + d]);
  sh.appendRow([d, 'VL_BREHAND', 'Soja inventé', 'A902', 600, 1, 88, 200, 'c' + d]);
};
const passageLettres = d => { const q = Number(d.slice(8)); return [40 + q / 10, 90 + q, q % 2 ? 'réel' : 'partiel']; };   // BI, BJ, BK
const a63 = (l, i) => { const v = (l || [])[i]; return v === undefined ? '' : v; };

for (const avecRation of [false, true]) {
  console.log('\n=== ' + (avecRation ? 'avec' : 'sans') + ' mélangeuses');
  const ligne = monde(true), neuf = monde(false);
  /* départ : la version en ligne construit l'onglet (12 jours), le passage ajoute BI:BK */
  ligne.synthese(plus(J1, -1), 12);
  if (avecRation) [-5, -4, -3, -2].forEach(k => { melange(ligne, plus(J1, k)); melange(neuf, plus(J1, k)); });
  ligne.relever(true);
  const sh0 = ligne.sh();
  ok(sh0.d[0].length === 60 && sh0.d[0][59] === 'Mis à jour', 'version en ligne : 60 titres, « Mis à jour » en BH (' + sh0.d[0].length + ')');
  sh0.largeur(63);
  sh0.d[0].push('lait_50_200', 'vaches_50_200', 'statut_50_200');
  const ecrit = {};   // date → [BI, BJ, BK] tapés par le passage
  sh0.d.slice(1).forEach(l => { const d = String(l[0]).replace(/^'/, ''); ecrit[d] = passageLettres(d); l.splice(60, 3, ...ecrit[d]); });
  const titresDepart = sh0.d[0].slice();
  const copie = neuf.G.SpreadsheetApp.getActive().insertSheet('KPI – jours');
  copie.largeur(63); sh0.d.forEach(l => copie.d.push(l.slice())); avecInsertion(copie);
  const depart = JSON.stringify(copie.d);

  const controler = quand => {
    const A = ligne.sh().d, B = neuf.sh().d, pb = [], bi = [];
    if (A.length !== B.length) pb.push('lignes ' + A.length + '/' + B.length);
    for (let i = 0; i < B.length; i++) {
      for (let c = 0; c < 60; c++) {
        if (a63(A[i], c) !== a63(B[i], c) && !(avecRation && i && RATION.includes(titresDepart[c]))) pb.push('L' + (i + 1) + ' ' + titresDepart[c] + ' ' + a63(A[i], c) + '/' + a63(B[i], c));
      }
      if (!i) continue;
      const d = String(B[i][0]).replace(/^'/, ''), attendu = ecrit[d] || ['', '', ''];
      [0, 1, 2].forEach(k => { if (a63(B[i], 60 + k) !== attendu[k]) bi.push(d + ' ' + ['BI', 'BJ', 'BK'][k] + ' ' + a63(B[i], 60 + k) + ' au lieu de ' + attendu[k]); });
    }
    ok(!bi.length, quand + ' : BI:BK intactes sur chaque ligne ' + bi.slice(0, 3).join(' ; '));
    ok(!pb.length, quand + ' : A à BH mêmes lettres, mêmes valeurs qu\'en ligne ' + pb.slice(0, 4).join(' ; '));
  };

  for (let n = 0; n < 3; n++) {
    const auj = plus(J1, n), hier = plus(auj, -1), jour = 'jour ' + (n + 1);
    [ligne, neuf].forEach(g => { g.a(auj + 'T06:00'); g.synthese(hier, 12 + n); refus(g, auj, 300 + n); if (avecRation) melange(g, auj); g.relever(); });
    controler(jour + ', relevé du matin');
    /* le passage : hier et aujourd'hui, par la lettre */
    [ligne, neuf].forEach(g => {
      [hier, auj].forEach(d => {
        const i = g.ligne(d); if (i < 0) return;
        ecrit[d] = [50 + n + (d === auj ? 0.5 : 0), 100 + n, d === auj ? 'partiel' : 'réel'];
        ecrit[d].forEach((v, k) => { g.sh().d[i][60 + k] = v; });
      });
    });
    ok(neuf.ligne(hier) > 0 && neuf.ligne(auj) > 0, jour + ' : les lignes d\'hier et d\'aujourd\'hui existent pour le passage');
    controler(jour + ', après le passage');
    [ligne, neuf].forEach(g => { g.a(auj + 'T07:10'); refus(g, plus(auj, 0), 999); g.relever(); });
    controler(jour + ', relevé d\'une heure après (rien de neuf)');
    [ligne, neuf].forEach(g => { g.a(auj + 'T09:00'); const r = g.appel(K, 'kpi.actualiser'); if (!r.ok) ok(false, 'mise à jour : ' + r.erreur); });
    controler(jour + ', mise à jour forcée');
    [ligne, neuf].forEach(g => g.executer('journalArchiver()'));
    controler(jour + ', archivage du journal');
  }

  const B = neuf.sh().d, t = B[0];
  ok(JSON.stringify(t.slice(0, 63)) === JSON.stringify(titresDepart), 'les 63 titres de départ n\'ont pas bougé');
  ok(t.length === 64 && t[63] === '_ration_trous' && neuf.sh().getMaxColumns() === 64, 'colonne neuve après BK : « _ration_trous » en BL, feuille agrandie (' + t.length + ', ' + t[63] + ')');
  const av = neuf.feuilles['KPI – jours (avant refonte)'];
  ok(av && JSON.stringify(av.d) === depart, 'copie « avant refonte » faite une fois, telle qu\'avant la première écriture');

  /* mention « estimé » : la tuile reçoit le nombre de jours sans mélangeuse */
  if (avecRation) {
    const tu = neuf.appel(K, 'kpi.tuiles');
    const lu = d => [a63(B[neuf.ligne(d)], 63), (((tu.jours || {})[d] || {}).v || {})._ration_trous];
    const [a, va] = lu(plus(J1, 2)), [h, vh] = lu(plus(J1, -2));
    ok(a === 1 && va === 1 && h === 3 && vh === 3, 'jours avec trous : BL = ' + a + ' et ' + h + ', les tuiles les reçoivent (' + va + ', ' + vh + ') → « estimé »');
  }

  /* un jour plus ancien arrive après coup (rattrapage) : inséré à sa place, BI:BK descendent avec leur ligne */
  const ancien = '2027-01-05', avant = B.slice(1).map(l => [l[0], a63(l, 60), a63(l, 61), a63(l, 62)]);
  neuf.a(plus(J1, 2) + 'T11:00');
  neuf.executer('(function(){ var lu = kpiLireTable_(), j = lu.jours; j["' + ancien + '"] = {statut: "réel", v: {lait_l: 7000}}; kpiEcrireTable_(lu, j); })()');
  const C = neuf.sh().d;
  ok(neuf.ligne(ancien) === 1 && JSON.stringify(C.slice(2).map(l => [l[0], a63(l, 60), a63(l, 61), a63(l, 62)])) === JSON.stringify(avant),
    'jour ancien inséré en ligne 2 ; chaque BI:BK reste sur sa date');
  ok(a63(C[1], 60) === '' && a63(C[1], 61) === '' && a63(C[1], 62) === '', 'la ligne insérée a BI:BK vides');
}

/* le passage écrit sur la ligne du dessous AVANT que le serveur ait créé le jour : le jour vient sur cette ligne, comme en ligne */
{
  console.log('\n=== passage avant le relevé');
  const g = monde(false);
  g.synthese(plus(J1, -1), 3); g.relever(true);
  const n = g.sh().d.length;
  g.sh().d.push(Object.assign([], {60: 51, 61: 99, 62: 'partiel'}));
  g.a(plus(J1, 1) + 'T06:00'); g.synthese(J1, 4); g.relever();
  const l = g.sh().d[n];
  ok(l && l[60] === 51 && l[61] === 99 && l[62] === 'partiel' && String(l[0]).replace(/^'/, '') >= J1, 'la ligne remplie par le passage reçoit la date suivante, BI:BK gardées (' + (l && l[0]) + ')');
}

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
