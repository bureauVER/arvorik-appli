/* v0.6.0 – Test du lot 2 « doses et délais » : sante6/doses.js (S6.doses), JS pur.
   Données inventées marquées FAUX (paquet tests/donnees/sante6_paquet_FAUX.json + lignes FAUX construites ici, en mémoire).
   Avec ARVORIK_V6_DIR=<dossier hors dépôt>, vérifie aussi les vraies données : chaque exemple du PDF de table_doses.json, le paquet
   réel (<dir>/paquet/sante_v6_paquet.json, sinon construit en mémoire par outils/sante6_paquet.js) et les 10 cas de
   donnees/cas_attendus.json ; sinon ces tests sont sautés. Aucune valeur de la ferme n'est écrite dans ce fichier : les valeurs
   attendues des vraies données sont lues dans les fichiers hors dépôt.
   Le test se relance tout seul avec TZ=Europe/Paris (passages à l'heure d'été et d'hiver).
   Usage : node tests/sante6_doses_test.js */
'use strict';
if (process.env.TZ !== 'Europe/Paris') {
  const r = require('child_process').spawnSync(process.execPath, [__filename].concat(process.argv.slice(2)),
    {stdio: 'inherit', env: Object.assign({}, process.env, {TZ: 'Europe/Paris'})});
  process.exit(r.status === null ? 1 : r.status);
}
const fs = require('fs'), path = require('path'), vm = require('vm');
let nOk = 0, nKo = 0, nSkip = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const saute = m => { nSkip++; console.log('SAUTE ' + m); };
const RACINE = path.join(__dirname, '..');
const S6 = require(path.join(RACINE, 'sante6/contrat.js'));
require(path.join(RACINE, 'sante6/doses.js'));
try { require(path.join(RACINE, 'sante6/paquet.js')); } catch (e) { /* lot 4 absent : le test du filtre se saute */ }
const D = S6.doses;
const FAUX = JSON.parse(fs.readFileSync(path.join(__dirname, 'donnees/sante6_paquet_FAUX.json'), 'utf8'));
const copie = o => JSON.parse(JSON.stringify(o));
const t = s => new Date(s).getTime();
const memeInstant = (a, b) => !!a && !!b && D.lireDate(a) && D.lireDate(b) && D.lireDate(a).getTime() === D.lireDate(b).getTime();
const H = 3600000;
const KEVIN = {prenom: 'Kevin', role: 'kevin', direction: true};
const XAVIER = {prenom: 'Xavier', role: 'responsable', direction: true};
const SALARIE = {prenom: 'Matteo', role: 'salarie', direction: false};
const DEBUT = '2026-12-20T08:00:00+01:00';
function ctx(animal, o) {
  return Object.assign({maintenant: DEBUT, animal: Object.assign({numero: '9901', categorie: 'vache', poids_kg: 700, poids_source: 'horizon', gestante: false}, animal || {}),
    etat: {}, en_cours: [], utilisateur: KEVIN, reglages: {}, reponses_securite: {}}, o || {});
}
const ligneDe = (P, id) => P.lignes.filter(l => l.ligne === id)[0];
/* une ligne FAUX complète au format du contrat (les champs non donnés gardent des valeurs neutres) */
function ligneFaux(id, o) {
  return Object.assign({id, produit: 'P-990', produit_nom: 'FAUX produit', choix: 1, condition: {texte: '', si: []}, categorie: 'tous', voie: 'IM',
    mode: 'par_poids', ml_par_kg: 0.1, ml_par_kg_max: null, dose_fixe: null, dose_max_ml: null, unite: 'mL', max_par_point_ml: null,
    nb: 1, nb_max: null, intervalle_h: null, duree_j: null, duree_j_max: null, rythme_texte: 'FAUX',
    delai: {lait: {h: 120, type: 'notice', notice_h: 120, minimum_h: 120, ordonnance_h: null, texte: 'FAUX', cite: ''},
      viande: {h: 240, type: 'notice', notice_h: 240, minimum_h: 240, ordonnance_h: null, texte: 'FAUX', cite: ''}, depart: 'derniere_administration'},
    qui: ['salarie_forme'], qui_texte: 'salarié formé', a_completer: false, verifie_pdf: true, texte_source: 'FAUX : texte', page_pdf: 0, exemple: null, variantes: []}, o || {});
}
function paquetAvec(lignes, carte) {
  const p = copie(FAUX);
  p.cartes['Z-01'] = Object.assign({code: 'Z-01', nom: 'FAUX carte de test', appareil: 'FAUX', statut: 'complet', ordonnance: {statut: 'sans_objet', date: '', texte: ''},
    qui: ['salarie_forme'], qui_texte: 'salarié formé', lignes, consignes: ['FAUX consigne'], texte: {}, controles: [], bandeaux: [], page_pdf: 0, photos: []}, carte || {});
  return p;
}

/* ===================================================================== 0. environnement : JS pur, 3 environnements */
{
  const src = fs.readFileSync(path.join(RACINE, 'sante6/doses.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  ok(!/\bDate\.now\s*\(|new Date\(\s*\)/.test(code), 'aucune date cachée (ni Date.now(), ni new Date() sans argument)');
  ok(!/\bdocument\b|\blocalStorage\b|\bindexedDB\b|\brequire\s*\(|\bimport\b/.test(code), 'pas de DOM, pas de stockage, pas d\'import');
  ok(!/€|\bprix\b|\btarif|co[uû]t/i.test(src), 'aucun mot de prix');
  const bac = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(RACINE, 'sante6/contrat.js'), 'utf8'), bac);
  vm.runInContext(src, bac);
  const S = vm.runInContext('typeof S6 !== "undefined" && S6.doses ? Object.keys(S6.doses).join(",") : ""', bac);
  ok(/prescrire/.test(S) && /delais/.test(S) && /planifier/.test(S) && /quantiteStock/.test(S), 'se charge sans window ni module (comme Apps Script V8) : ' + S.split(',').slice(0, 4).join(', '));
  const P = vm.runInContext('S6.doses.prescrire(' + JSON.stringify(FAUX) + ', "X-01", ' + JSON.stringify(ctx()) + ', {}).lignes[1].dose_ml', bac);
  ok(P === 17.5, 'calcul identique dans le bac à sable : 17,5 mL');
}

/* ===================================================================== 1. arrondi */
{
  const cas = [[17.5, 0.5, 17.5], [16.25, 0.5, 16.5], [16.24, 0.5, 16], [1.25, 0.5, 1.25], [1.175, 0.5, 1.2], [1.174, 0.5, 1.15], [4.97, 0.5, 4.95],
    [4.98, 0.5, 5], [5.24, 0.5, 5], [5.25, 0.5, 5.5], [0, 0.5, 0], [0.02, 0.5, 0], [0.03, 0.5, 0.05], [17.5, 1, 18], [17.4, 1, 17], [37.5, 0.5, 37.5]];
  const faux = cas.filter(c => D.arrondir(c[0], c[1]) !== c[2]);
  ok(!faux.length, 'arrondi : 0,5 mL à partir de 5 mL, 0,05 mL en dessous, moitié vers le haut (' + cas.length + ' valeurs)' + (faux.length ? ' : ' + JSON.stringify(faux.map(c => [c[0], D.arrondir(c[0], c[1])])) : ''));
  ok(D.arrondir(24.3, 0.5, 24) === 24 && D.arrondir(23.9, 0.5, 23.8) === 23.5 && D.arrondir(4.99, 0.5, 4.97) === 4.95 && D.arrondir(23.7, 0.5, 24) === 23.5,
    'plafond écrit jamais dépassé (on descend au pas inférieur)');
  ok(['abc', -1, NaN, Infinity, -Infinity, null, undefined, {}, '', '12,5,3'].every(v => D.arrondir(v, 0.5) === null), 'valeur illisible ou négative → null, jamais NaN');
  let ecarts = 0;
  for (let i = 0; i <= 6000; i++) { const x = i / 100; if (D.arrondir(x, 0.5) !== S6.outils.arrondi(x, 0.5)) ecarts++; }
  ok(ecarts === 0, 'même résultat que S6.outils.arrondi du contrat sur 6 001 valeurs (0 à 60 mL)');
  ok(D.PAS.bas === 0.05 && D.PAS.seuil === 5 && D.PAS.defaut === 0.5 && D.PAS.point === 0.1, 'pas exposés : 0,05 mL sous 5 mL, 0,5 mL au-dessus, 0,1 mL par point');
}

/* ===================================================================== 2. points d'injection */
{
  let p = D.points(15, 15);
  ok(p.n === 1 && p.ml_par_point === 15 && p.texte === '1 piqûre', 'dose = maximum par point : 1 piqûre de 15 mL');
  p = D.points(15.1, 15);
  ok(p.n === 2 && p.ml_par_point === 7.6 && p.volumes.every(v => v <= 15) && p.texte === '2 piqûres de 7,6 mL (15 mL au plus par piqûre)', 'maximum + 0,1 mL : 2 piqûres de 7,6 mL (le maximum est rappelé)');
  p = D.points(30, 15); ok(p.n === 2 && p.ml_par_point === 15 && p.texte === '2 piqûres de 15 mL', '2 × maximum : « 2 piqûres de 15 mL » (piqûres pleines : maximum pas répété)');
  p = D.points(20, 5); ok(p.n === 4 && p.ml_par_point === 5 && p.texte === '4 piqûres de 5 mL', 'QK-02 (Kevin, 20/12) : 20 mL, 5 mL au plus par point → « 4 piqûres de 5 mL »');
  p = D.points(19.5, 5); ok(p.n === 4 && p.ml_par_point === 4.9 && p.texte === '4 piqûres de 4,9 mL (5 mL au plus par piqûre)', '19,5 mL, 5 mL au plus : 4 piqûres de 4,9 mL');
  p = D.points(30.1, 15); ok(p.n === 3 && p.ml_par_point === 10, '2 × maximum + 0,1 : 3 points de 10 mL');
  p = D.points(70, 30); ok(p.n === 3 && p.ml_par_point === 23.3 && p.texte === '3 piqûres de 23,3 mL (30 mL au plus par piqûre)', '70 mL, 30 mL au plus : 3 piqûres de 23,3 mL');
  p = D.points(35, 15); ok(p.n === 3 && p.ml_par_point === 11.7, '35 mL, 15 mL au plus : 3 points de 11,7 mL');
  p = D.points(1.25, 7.5); ok(p.n === 1 && p.ml_par_point === 1.25, 'petite dose : 1 point, la dose telle quelle (1,25 mL)');
  p = D.points(7.6, 7.5); ok(p.n === 2 && p.ml_par_point === 3.8, '7,6 mL, 7,5 mL au plus : 2 points de 3,8 mL');
  ok([[17.5, null], [0, 15], [-5, 15], ['x', 15], [10, 0], [10, -1], [10, 'abc'], [NaN, 15]].every(a => D.points(a[0], a[1]).n === null),
    'pas de maximum écrit ou valeur illisible : pas de nombre de points (rien d\'inventé)');
  let mauvais = [];
  [5, 7.5, 15, 25, 30].forEach(m => { for (let i = 1; i <= 2000; i++) {
    const d = i / 10, q = D.points(d, m), n = Math.ceil(d / m - 1e-9);
    if (q.n !== n || !(q.ml_par_point > 0) || q.ml_par_point > m + 1e-9 || Math.abs(q.ml_par_point * n - d) > n * 0.05 + 1e-9 || q.volumes.length !== n) mauvais.push([d, m, q.n, q.ml_par_point]);
  } });
  ok(!mauvais.length, 'balayage 0,1 à 200 mL × 5 maximums : n = plafond(dose / max), volumes égaux ≤ max, total à 0,05 mL près par point' + (mauvais.length ? ' : ' + JSON.stringify(mauvais.slice(0, 5)) : ''));
}

/* ===================================================================== 3. délai retenu (règle 4 de la mission, S-03) */
{
  let r = D.delaiRetenu({h: 120, type: 'notice', notice_h: 120, minimum_h: 120, ordonnance_h: null, texte: 'FAUX', cite: ''}, null, 'lait');
  ok(r.h === 120 && r.type === 'notice' && !r.ecart, 'notice : 120 h');
  r = D.delaiRetenu({h: 96, type: 'notice', notice_h: 120}, null, 'lait');
  ok(r.h === 120 && /retenu 5 j/.test(r.ecart), 'paquet sous la notice : on remonte à la notice (jamais moins) et on le signale');
  r = D.delaiRetenu({h: 180, type: 'hors_notice', notice_h: 120, minimum_h: 180}, null, 'lait');
  ok(r.h === 192 && r.minimum_h === 192, 'hors notice : 1,5 × 5 j = 7,5 → 8 j (192 h), arrondi au jour supérieur comme le PDF');
  ok(D.delaiRetenu({h: 144, type: 'hors_notice', notice_h: 96}, null, 'viande').h === 144, 'hors notice : 1,5 × 4 j = 6 j');
  ok(D.delaiRetenu({h: null, type: 'hors_notice', notice_h: 108}, null, 'lait').h === 168, 'hors notice : 1,5 × 4,5 j = 6,75 → 7 j');
  ok(D.delaiRetenu({h: 24, type: 'hors_notice', notice_h: 36}, null, 'lait').h === 72, 'hors notice : 1,5 × 36 h = 54 h → 3 j (jamais moins)');
  ok(D.delaiRetenu({h: 0, type: 'hors_notice', notice_h: 0}, null, 'lait').h === 24 && D.delaiRetenu({h: 0, type: 'hors_notice', notice_h: 0}, null, 'viande').h === 24,
    'plancher S-03 : notice 0 au-delà de la notice → au moins 1 j de lait et 1 j de viande');
  ok(D.delaiRetenu({h: 0, type: 'notice', notice_h: 0}, null, 'lait').h === 0, 'dans la notice, notice 0 → 0 (le plancher S-03 ne joue qu\'au-delà de la notice)');
  ok(D.delaiRetenu({h: 100, type: 'hors_notice', non_autorise: true}, null, 'lait').h === 168 && D.delaiRetenu({h: 100, type: 'hors_notice', non_autorise: true}, null, 'viande').h === 672,
    'plancher S-03 : produit non autorisé → au moins 7 j de lait, 28 j de viande');
  r = D.delaiRetenu({h: 192, type: 'hors_notice', notice_h: 120, minimum_h: 192, ordonnance_h: 240}, null, 'lait');
  ok(r.h === 240 && !r.cite, 'ordonnance plus longue que le minimum : l\'ordonnance (10 j)');
  r = D.delaiRetenu({h: 192, type: 'hors_notice', notice_h: 120, minimum_h: 192, ordonnance_h: 120}, null, 'lait');
  ok(r.h === 192 && /5 j/.test(r.cite) && /8 j/.test(r.cite), 'ordonnance plus courte : le minimum légal (8 j), en citant les deux (« ' + r.cite + ' »)');
  r = D.delaiRetenu({h: null, type: 'hors_notice', notice_h: 120, ordonnance_h: 120, cite: 'FAUX : phrase du paquet'}, null, 'lait');
  ok(r.h === 192 && r.cite === 'FAUX : phrase du paquet', 'ordonnance plus courte, phrase déjà écrite par le paquet : gardée');
  ok(['sans_objet', 'interdit', 'a_completer'].every(ty => D.delaiRetenu({h: 0, type: ty}, null, 'lait').h === null), 'sans objet, interdit, à compléter : pas d\'heures');
  r = D.delaiRetenu({h: 120, type: 'bizarre'}, null, 'lait');
  ok(r.type === 'a_completer' && r.h === null && /inconnu/.test(r.ecart), 'type inconnu → à compléter (jamais un chiffre deviné)');
  ok(D.delaiRetenu(null, null, 'lait').type === 'a_completer' && D.delaiRetenu({type: 'notice'}, null, 'lait').type === 'a_completer'
    && D.delaiRetenu({type: 'notice', h: -5, notice_h: 'abc'}, null, 'lait').type === 'a_completer', 'délai absent, vide, négatif ou illisible → à compléter, jamais 0 par défaut');
  ok(D.delaiRetenu({h: 36, type: 'notice', depart: 'velage'}, 'derniere_administration', 'lait').depart === 'velage', 'départ « vêlage » gardé');
}

/* ===================================================================== 4. dates, heure pleine, heure d'été et d'hiver */
{
  const L = D.lireDate;
  ok(D.heurePleine(L('2026-12-20T08:00:00+01:00')).getTime() === t('2026-12-20T08:00:00+01:00'), 'heure pile : inchangée');
  ok(D.heurePleine(L('2026-12-20T08:10:00+01:00')).getTime() === t('2026-12-20T09:00:00+01:00') && D.heurePleine(L('2026-12-20T08:00:01+01:00')).getTime() === t('2026-12-20T09:00:00+01:00'),
    'fin arrondie à l\'heure pleine suivante (8 h 10 → 9 h ; 8 h 00 min 01 s → 9 h)');
  ok(D.finInstant(L(DEBUT), 120).getTime() === t('2026-12-25T08:00:00+01:00'), 'fin = dernière administration + délai (20/12 8 h + 5 j = 25/12 8 h)');
  // heure d'été : 29/03/2026 à 2 h → 3 h
  let a = L('2026-03-28T08:00:00+01:00'), f = D.finInstant(a, 24);
  ok(f.getTime() - a.getTime() >= 24 * H && f.getHours() === 9 && D.iso(f) === '2026-03-29T09:00:00+02:00', 'heure d\'été : 28/03 8 h + 24 h → 29/03 9 h (+02:00) : 24 vraies heures, jamais moins');
  f = D.finInstant(a, 120);
  ok(f.getTime() - a.getTime() >= 120 * H && D.iso(f) === '2026-04-02T09:00:00+02:00', 'heure d\'été : + 5 j → 02/04 9 h');
  // heure d'hiver : 25/10/2026 à 3 h → 2 h
  a = L('2026-10-24T08:00:00+02:00'); f = D.finInstant(a, 24);
  ok(f.getTime() - a.getTime() >= 24 * H && D.iso(f) === '2026-10-25T08:00:00+01:00', 'heure d\'hiver : 24/10 8 h + 24 h → 25/10 8 h (+01:00) : même heure au calendrier, 25 vraies heures');
  f = D.finInstant(L('2026-10-25T01:30:00+02:00'), 1);
  ok(f.getTime() >= t('2026-10-25T01:30:00+02:00') + H && f.getMinutes() === 0, 'heure en double (2 h 30 du 25/10) : fin à l\'heure pleine, jamais avant l\'instant + délai');
  let pire = 0;
  for (let j = 0; j < 400; j++) for (const h of [0, 24, 36, 108, 120, 192, 1536]) {
    const d0 = new Date(t('2026-01-01T07:23:00+01:00') + j * 22 * H), fin = D.finInstant(d0, h);
    if (fin.getTime() - d0.getTime() < h * H || fin.getMinutes() || fin.getTime() - d0.getTime() > (h + 2) * H) pire++;
  }
  ok(pire === 0, 'sur 2 800 essais à toute heure de l\'année : fin ≥ délai, à l\'heure pleine, au plus 2 h de plus');
  ok(D.dateTexte(L('2026-12-28T08:00:00+01:00'), L(DEBUT)) === 'lun. 28/12 à 8 h' && D.dateTexte(L('2027-01-04T08:30:00+01:00'), L(DEBUT)) === 'lun. 04/01/2027 à 8 h 30',
    'date en clair : « lun. 28/12 à 8 h », année si elle change');
  ok(D.iso(L('2026-07-01T10:00')) === '2026-07-01T10:00:00+02:00' && D.iso(L('2026-12-01T10:00')) === '2026-12-01T10:00:00+01:00', 'ISO avec le décalage local (été +02:00, hiver +01:00)');
  ok(L('pas une date') === null && L('') === null && L(null) === null && L(true) === null && L('2026-13-45') === null, 'date illisible → null');
}

/* ===================================================================== 5. plan des administrations */
{
  let pl = D.planifier({nb: 3, intervalle_h: 24}, DEBUT);
  ok(pl.length === 3 && memeInstant(pl[2].prevu, '2026-12-22T08:00:00+01:00') && pl[0].n === 1, '3 fois à 24 h : 20, 21, 22/12 à 8 h');
  pl = D.planifier({nb: 2, intervalle_h: 72}, DEBUT);
  ok(memeInstant(pl[1].prevu, '2026-12-23T08:00:00+01:00'), '2 fois à 72 h : 20 et 23/12');
  pl = D.planifier({nb: 2, intervalle_h: 24, debut_h: 24}, DEBUT);
  ok(memeInstant(pl[0].prevu, '2026-12-21T08:00:00+01:00') && memeInstant(pl[1].prevu, '2026-12-22T08:00:00+01:00'), 'debut_h 24 (« J2 et J3 ») : 21 et 22/12');
  pl = D.planifier({nb: 6, plan_h: [0, 12, 24, 48, 72, 96]}, DEBUT);
  ok(pl.length === 6 && memeInstant(pl[1].prevu, '2026-12-20T20:00:00+01:00') && memeInstant(pl[5].prevu, '2026-12-24T08:00:00+01:00'), 'plan_h (2 à 12 h le 1er jour, puis 1 par jour) : heures écrites');
  pl = D.planifier({nb: 6, intervalle_h: null}, DEBUT);
  ok(pl.length === 6 && pl[0].prevu && pl.slice(1).every(x => x.prevu === null), 'rythme non écrit : seule la 1re heure est connue, les autres ne sont pas devinées');
  ok(D.planifier({nb: null}, DEBUT).length === 0 && D.planifier({nb: 'abc'}, DEBUT).length === 0 && D.planifier({nb: -2}, DEBUT).length === 0, 'nombre inconnu : pas de plan');
  ok(D.planifier({nb: 2, intervalle_h: 24}, 'n\'importe quoi').every(x => x.prevu === null), 'début illisible : heures nulles, jamais « Invalid Date »');
  ok(D.planifier({nb: 3, plan_h: [0, 48, 24]}, DEBUT)[2].prevu === null, 'plan illisible (heures qui reculent) : heure inconnue');
}

/* ===================================================================== 6. prescrire (paquet FAUX) */
{
  let P = D.prescrire(FAUX, 'X-01', ctx(), {});
  const l1 = ligneDe(P, 'X-01#1'), l2 = ligneDe(P, 'X-01#2');
  ok(P.complet && !P.manque.length && P.carte === 'X-01' && P.paquet === FAUX.version && P.poids_kg === 700 && P.poids_source === 'horizon', 'X-01 : complet, 700 kg (horizon), version du paquet');
  ok(l2.etat === 'ok' && l2.dose_ml === 17.5 && l2.dose_texte === '17,5 mL' && l2.quantite === 17.5 && l2.detail === '0,025 mL/kg × 700 kg = 17,5 mL', 'dose au poids : 0,025 mL/kg × 700 kg = 17,5 mL');
  ok(l2.points.n === null && l2.points.texte === '', 'pas de maximum par point écrit : pas de nombre de points');
  ok(l1.etat === 'ok' && l1.dose_texte === '1 seringue par quartier atteint' && l1.quantite === null && l1.administrations.length === 3, 'par quartier sans quartier donné : « 1 seringue par quartier atteint », 3 administrations prévues');
  ok(memeInstant(P.fin.lait.prevue, '2026-12-30T08:00:00+01:00') && P.fin.lait.ligne === 'X-01#1' && P.fin.lait.h === 192 && P.fin.lait.texte === 'mer. 30/12 à 8 h',
    'fin du lait : dernière seringue (22/12 8 h) + 8 j = mer. 30/12 à 8 h (le plus long des deux produits)');
  ok(memeInstant(P.fin.viande.prevue, '2027-01-06T08:00:00+01:00') && P.fin.viande.definitive === false, 'fin de la viande : 06/01/2027 à 8 h, prévue (pas encore définitive)');
  ok(JSON.stringify(P.options) === '{}' && Array.isArray(P.consignes), 'options rendues (le serveur refait le même calcul)');
  P = D.prescrire(FAUX, 'X-01', ctx(), {quartiers: ['AVG', 'ARD']});
  ok(ligneDe(P, 'X-01#1').quantite === 2 && /2 quartiers : 2 seringues/.test(ligneDe(P, 'X-01#1').dose_texte) && P.options.quartiers.length === 2, '2 quartiers : 2 seringues');
  ok(ligneDe(D.prescrire(FAUX, 'X-01', ctx(), {quartiers: 1}), 'X-01#1').quantite === 1, '1 quartier (nombre) : 1 seringue');
  // chaque exemple du paquet FAUX retrouvé à l'identique
  let ex = 0, exOk = 0;
  Object.keys(FAUX.cartes).forEach(code => (FAUX.cartes[code].lignes || []).forEach(l => {
    if (!l.exemple || l.mode !== 'par_poids' || l.a_completer || l.verifie_pdf !== true) return;
    ex++;
    const Q = D.prescrire(FAUX, code, ctx({poids_kg: l.exemple.poids_kg, categorie: l.categorie === 'tous' ? 'vache' : l.categorie}, {utilisateur: KEVIN}), {lignes: [l.id]});
    const lp = ligneDe(Q, l.id), attendu = S6.outils.num(String(l.exemple.dose).match(/[\d.,]+/)[0]);
    if (lp.dose_ml === attendu && lp.dose_texte.indexOf(S6.outils.fr(attendu)) === 0) exOk++;
  }));
  ok(ex > 0 && ex === exOk, 'paquet FAUX : chaque exemple retrouvé à l\'identique (' + exOk + ' / ' + ex + ')');

  // condition inconnue → question ; réservé ; 2e choix
  P = D.prescrire(FAUX, 'X-02', ctx({gestante: null}), {});
  ok(!P.complet && P.manque.indexOf('animal.gestante') >= 0 && ligneDe(P, 'X-02#1').etat === 'hors_condition' && ligneDe(P, 'X-02#1').dose_ml === null,
    'fait inconnu (pleine ?) : la ligne attend, manque = animal.gestante, aucune dose');
  P = D.prescrire(FAUX, 'X-02', ctx({gestante: true}), {});
  ok(ligneDe(P, 'X-02#1').etat === 'hors_condition' && /condition non remplie/.test(ligneDe(P, 'X-02#1').raison), 'condition fausse : ligne hors condition');
  P = D.prescrire(FAUX, 'X-02', ctx({gestante: null}, {reponses_securite: {'animal.gestante': false}}), {});
  ok(ligneDe(P, 'X-02#1').etat === 'ok' && P.manque.length === 0, 'réponse de l\'écran (reponses_securite) : la ligne se calcule');
  P = D.prescrire(FAUX, 'X-02', ctx(), {});
  let l = ligneDe(P, 'X-02#1');
  ok(l.etat === 'ok' && l.dose_ml === 70 && l.points.n === 3 && l.points.ml_par_point === 23.3, 'Kevin : 0,1 mL/kg × 700 kg = 70 mL, 3 points de 23,3 mL (30 mL au plus)');
  ok(ligneDe(P, 'X-02#2').etat === 'hors_condition' && /2e choix/.test(ligneDe(P, 'X-02#2').raison), '2e choix : pas sans demande');
  ok(memeInstant(P.fin.lait.prevue, '2026-12-28T08:00:00+01:00'), 'X-02 : 3 jours, fin du lait 22/12 8 h + 6 j = 28/12 8 h');
  P = D.prescrire(FAUX, 'X-02', ctx({}, {utilisateur: XAVIER}), {});
  ok(ligneDe(P, 'X-02#1').etat === 'ok', 'Xavier (direction) : le geste réservé est permis');
  P = D.prescrire(FAUX, 'X-02', ctx({}, {utilisateur: SALARIE}), {});
  l = ligneDe(P, 'X-02#1');
  ok(l.etat === 'reserve' && l.dose_ml === null && l.quantite === null && l.points.n === null && l.dose_texte === 'Réservé à Kevin ou Xavier' && l.detail === '',
    'salarié : geste réservé → « Réservé à Kevin ou Xavier », sans la dose (choix G3)');
  ok(ligneDe(P, 'X-02#3').etat === 'ok' && ligneDe(P, 'X-02#3').dose_texte === '600 mL', 'salarié formé : la ligne permise garde sa dose');
  ok(memeInstant(P.fin.lait.prevue, '2026-12-28T08:00:00+01:00'), 'la ligne réservée compte quand même dans les délais');
  P = D.prescrire(FAUX, 'X-02', ctx({}, {utilisateur: SALARIE, reglages: {'sante.v6.dose_reservee_visible': 'oui'}}), {});
  ok(ligneDe(P, 'X-02#1').etat === 'reserve' && ligneDe(P, 'X-02#1').dose_ml === 70, 'réglage dose_reservee_visible = oui : le salarié voit la dose (toujours « réservé »)');
  P = D.prescrire(FAUX, 'X-02', ctx({}, {utilisateur: Object.assign({}, SALARIE, {forme: {voie_orale: false}})}), {});
  ok(ligneDe(P, 'X-02#3').etat === 'reserve' && /salarié formé/.test(ligneDe(P, 'X-02#3').dose_texte), 'salarié pas formé au drench (sante.v6.formes) : geste réservé');
  P = D.prescrire(FAUX, 'X-02', ctx(), {choix: {'P-903': 2}});
  ok(ligneDe(P, 'X-02#1').etat === 'hors_condition' && /remplacé/.test(ligneDe(P, 'X-02#1').raison) && ligneDe(P, 'X-02#2').etat === 'ok' && ligneDe(P, 'X-02#2').dose_ml === 35,
    '1er choix impossible (options.choix) : le 2e choix se calcule (35 mL), le 1er est retiré');
  ok(P.fin.viande.h === 144 && P.fin.lait.h === 24 && memeInstant(P.fin.lait.prevue, '2026-12-21T08:00:00+01:00'), 'délais du 2e choix : lait au moins 1 j (21/12 8 h), viande 6 j');
  l = ligneDe(P, 'X-02#2');
  ok(l.delai.viande.h === 144 && /FAUX/.test(l.delai.viande.cite), 'ordonnance plus courte que le minimum (FAUX : 5 j / 6 j) : 6 j, phrase qui cite les deux');
  ok(ligneDe(D.prescrire(FAUX, 'X-02', ctx(), {choix: {'X-02#1': 2}}), 'X-02#2').etat === 'ok', 'choix par id de ligne : même effet');
  P = D.prescrire(FAUX, 'X-02', ctx(), {lignes: ['X-02#3']});
  ok(P.lignes.filter(x => x.etat !== 'hors_condition').map(x => x.ligne).join() === 'X-02#3' && P.options.lignes[0] === 'X-02#3', 'lignes retenues à la main (options.lignes)');

  // à compléter, appel seul, carte inconnue
  P = D.prescrire(FAUX, 'X-03', ctx(), {});
  l = ligneDe(P, 'X-03#1');
  ok(!P.complet && l.etat === 'a_completer' && l.dose_ml === null && l.quantite === null && l.dose_texte === '[À COMPLÉTER]' && l.administrations.length === 0, 'ligne à compléter : aucune dose, aucun plan, carte pas complète');
  ok(P.fin.lait.type === 'a_completer' && P.fin.lait.prevue === null && /^\[À COMPLÉTER\]\. Appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone\.$/.test(P.fin.lait.texte),
    'délai à compléter : pas de date, la consigne d\'appel exacte');
  P = D.prescrire(FAUX, 'X-04', ctx(), {});
  ok(P.lignes.length === 0 && P.complet && P.fin.lait === null && P.fin.viande === null && P.consignes.length > 0, 'carte « appel seul » : consignes, aucun délai');
  P = D.prescrire(FAUX, 'X-99', ctx(), {});
  ok(!P.complet && /inconnue/.test(P.erreur) && P.lignes.length === 0, 'carte inconnue : erreur, rien de calculé');
  ok(!D.prescrire(null, 'X-01', ctx(), {}).complet && !D.prescrire({}, undefined, null, null).complet, 'paquet ou contexte absent : pas d\'exception, rien de calculé');

  // poids
  P = D.prescrire(FAUX, 'X-01', ctx({poids_kg: null, poids_source: null}), {});
  ok(!P.complet && P.manque[0] === 'poids' && ligneDe(P, 'X-01#2').dose_ml === null && ligneDe(P, 'X-01#2').dose_texte === 'poids à saisir' && ligneDe(P, 'X-01#1').etat === 'ok',
    'poids manquant : manque « poids » en premier, aucune dose au poids, la dose fixe reste');
  P = D.prescrire(FAUX, 'X-01', ctx({poids_kg: null}, {reponses_securite: {'animal.poids_kg': 650}}), {});
  ok(ligneDe(P, 'X-01#2').dose_ml === 16.5 && P.poids_source === 'estime' && /16,25 mL, arrondi : 16,5 mL/.test(ligneDe(P, 'X-01#2').detail), 'poids estimé à l\'écran (650 kg) : 16,25 → 16,5 mL, source « estimé »');
  P = D.prescrire(FAUX, 'X-01', ctx({}, {reponses_securite: {'animal.poids_kg': 640, 'animal.poids_source': 'pese'}}), {});
  ok(P.poids_kg === 640 && P.poids_source === 'pese', 'poids pesé à l\'écran : source « pesé », passe avant Horizon');
  P = D.prescrire(FAUX, 'X-01', ctx({poids_date: '2026-10-01'}), {});
  ok(P.manque[0] === 'poids' && P.avertissements.some(a => a.type === 'poids' && /60 jours/.test(a.texte)), 'poids Horizon de plus de 60 jours : à peser ou estimer');
  ok(D.prescrire(FAUX, 'X-01', ctx({poids_date: '2026-10-01'}, {reglages: {'sante.v6.poids_age_max_j': 90}}), {}).poids_kg === 700, 'réglage poids_age_max_j = 90 : le poids compte');
  ok([5, 2000, 'abc', -700, 0, NaN, Infinity].every(p => { const Q = D.prescrire(FAUX, 'X-01', ctx({poids_kg: p}), {}); return Q.manque[0] === 'poids' && ligneDe(Q, 'X-01#2').dose_ml === null; }),
    'poids illisible ou hors bornes (5, 2 000, « abc », −700, 0, NaN, ∞) : aucune dose, poids demandé');
  // réglage d'arrondi
  ok(ligneDe(D.prescrire(FAUX, 'X-01', ctx({poids_kg: 690}), {}), 'X-01#2').dose_ml === 17.5, '690 kg : 17,25 → 17,5 mL');
  ok(ligneDe(D.prescrire(FAUX, 'X-01', ctx({}, {reglages: {'sante.v6.arrondi_ml': '1'}}), {}), 'X-01#2').dose_ml === 18, 'réglage arrondi_ml = 1 : 17,5 → 18 mL');
  P = D.prescrire(FAUX, 'X-01', ctx({}, {reglages: {'sante.v6.arrondi_ml': 5}}), {});
  ok(ligneDe(P, 'X-01#2').dose_ml === 17.5 && P.avertissements.some(a => a.type === 'reglage'), 'réglage arrondi_ml hors bornes : 0,5 mL et avertissement');
  ok(ligneDe(D.prescrire(FAUX, 'X-01', ctx({}, {reglages: {'sante.v6.arrondi_ml': 'abc'}}), {}), 'X-01#2').dose_ml === 17.5, 'réglage illisible : 0,5 mL');
  // catégorie
  P = D.prescrire(FAUX, 'X-02', ctx({categorie: 'veau', poids_kg: 50}), {});
  ok(ligneDe(P, 'X-02#1').etat === 'hors_condition' && /catégorie/.test(ligneDe(P, 'X-02#1').raison) && ligneDe(P, 'X-02#3').etat === 'ok', 'veau : les lignes « vache » ne s\'appliquent pas, la ligne « tous » oui');
  P = D.prescrire(FAUX, 'X-01', ctx({categorie: null}), {});
  ok(P.manque.indexOf('animal.categorie') >= 0 && ligneDe(P, 'X-01#2').etat === 'hors_condition', 'catégorie inconnue : demandée');
  ok(ligneDe(D.prescrire(FAUX, 'X-02', ctx({categorie: 'Génisse', gestante: false}), {}), 'X-02#3').etat === 'ok', 'catégorie avec accent et majuscule (« Génisse ») lue');
  // date absente
  P = D.prescrire(FAUX, 'X-01', ctx({}, {maintenant: undefined}), {});
  ok(P.avertissements.some(a => a.type === 'date') && P.fin.lait && P.fin.lait.prevue === null && /après la dernière administration/.test(P.fin.lait.texte) && ligneDe(P, 'X-01#2').dose_ml === 17.5,
    'date absente : dose calculée, fin non datée (« … après la dernière administration »), jamais de date inventée');
}

/* ===================================================================== 7. lignes FAUX construites (cas de forme) */
{
  let P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {exemple: {poids_kg: 700, dose: '71 mL'}})]), 'Z-01', ctx(), {});
  let l = ligneDe(P, 'Z-01#1');
  ok(l.etat === 'texte' && l.dose_ml === null && l.dose_texte === 'FAUX : texte' && /exemple du PDF non retrouvé/.test(l.raison) && P.anomalies.length === 1,
    'exemple du PDF pas retrouvé (70 ≠ 71) : aucune dose, le texte du PDF à la place, anomalie notée');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.025, exemple: {poids_kg: 50, dose: '1,25 mL', dose_ml: 1.25}})]), 'Z-01', ctx({poids_kg: 50, poids_source: 'pese'}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'ok' && ligneDe(P, 'Z-01#1').dose_texte === '1,25 mL', 'petite dose : 0,025 mL/kg × 50 kg = 1,25 mL, retrouvée à l\'identique');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.025, exemple: {poids_kg: 700, dose: '17,5 mL'}})]), 'Z-01', ctx(), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'ok', 'l\'exemple se vérifie avec la règle du contrat…');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.025, exemple: {poids_kg: 700, dose: '17,5 mL'}})]), 'Z-01', ctx({}, {reglages: {'sante.v6.arrondi_ml': 1}}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'ok' && ligneDe(P, 'Z-01#1').dose_ml === 18, '… pas avec le réglage d\'arrondi (un réglage ne coupe jamais une ligne)');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {verifie_pdf: false})]), 'Z-01', ctx(), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'texte' && ligneDe(P, 'Z-01#1').dose_ml === null && /non vérifiée/.test(ligneDe(P, 'Z-01#1').raison), 'ligne non vérifiée sur le PDF : texte, aucune dose');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {mode: 'au_pif'}), ligneFaux('Z-01#2', {unite: 'kg'}), ligneFaux('Z-01#3', {ml_par_kg: 'abc'}),
    ligneFaux('Z-01#4', {max_par_point_ml: 'abc'}), ligneFaux('Z-01#5', {mode: 'fixe', dose_fixe: 700, dose_max_ml: 600}), ligneFaux('Z-01#6', {ml_par_kg: -0.1}),
    ligneFaux('Z-01#7', {ml_par_kg_max: 0.01})]), 'Z-01', ctx(), {});
  ok(P.lignes.every(x => x.etat === 'texte' && x.dose_ml === null && x.quantite === null) && P.anomalies.length === 7,
    'mode inconnu, mL/kg dans une autre unité, mL/kg illisible ou négatif, maximum par point illisible, dose fixe au-dessus du plafond, fourchette à l\'envers : texte du PDF, aucun chiffre');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {mode: 'texte', ml_par_kg: 0.1})]), 'Z-01', ctx(), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'texte' && ligneDe(P, 'Z-01#1').dose_ml === null && !P.anomalies.length, 'mode « texte » : le texte du PDF tel quel, même s\'il traîne un chiffre');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.025, ml_par_kg_max: 0.05, max_par_point_ml: 15, exemple: {poids_kg: 700, dose: '17,5 à 35 mL'}})]), 'Z-01', ctx(), {});
  l = ligneDe(P, 'Z-01#1');
  ok(l.etat === 'ok' && l.dose_ml === 17.5 && l.dose_ml_max === 35 && l.dose_texte === 'de 17,5 à 35 mL' && l.quantite === null && l.points.n === 2 && l.points_max.n === 3,
    'fourchette : « de 17,5 à 35 mL », quantité notée au moment du geste, points pour les deux bornes');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.3, dose_max_ml: 24, exemple: {poids_kg: 50, dose: '15 mL'}})]), 'Z-01', ctx({categorie: 'veau', poids_kg: 100}), {});
  ok(ligneDe(P, 'Z-01#1').dose_ml === 24 && P.avertissements.some(a => a.type === 'plafond') && /plafond/.test(ligneDe(P, 'Z-01#1').detail), 'plafond écrit (24 mL) : 0,3 mL/kg × 100 kg → 24 mL, avertissement');
  ok(ligneDe(D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.3, dose_max: 24})]), 'Z-01', ctx({poids_kg: 100}), {}), 'Z-01#1').dose_ml === 24, 'plafond sous l\'ancien nom dose_max : lu aussi');
  // arrondi vers le bas (champ arrondi: "bas", ex. S-12 « jamais plus que la dose »)
  ok(D.arrondir(9.4, 0.5, null, true) === 9 && D.arrondir(9.4, 0.5) === 9.5 && D.arrondir(1.19, 0.5, null, true) === 1.15 && D.arrondir(12, 0.5, null, true) === 12
    && D.arrondir(4.99, 0.5, null, true) === 4.95 && D.arrondir(-1, 0.5, null, true) === null, 'arrondi vers le bas : 9,4 → 9 mL (pas 9,5), 1,19 → 1,15 mL, valeur juste gardée');
  const basse = o => ligneFaux('Z-01#1', Object.assign({ml_par_kg: 0.2, arrondi: 'bas', voie: 'orale', exemple: {poids_kg: 60, dose: '12 mL'}}, o || {}));
  P = D.prescrire(paquetAvec([basse()]), 'Z-01', ctx({categorie: 'veau', poids_kg: 47, poids_source: 'pese'}), {});
  l = ligneDe(P, 'Z-01#1');
  ok(l.etat === 'ok' && l.dose_ml === 9 && /arrondi vers le bas/.test(l.detail), 'ligne « arrondi bas » : 0,2 mL/kg × 47 kg = 9,4 → 9 mL (jamais plus que la dose)');
  ok(ligneDe(D.prescrire(paquetAvec([basse()]), 'Z-01', ctx({categorie: 'veau', poids_kg: 60, poids_source: 'pese'}), {}), 'Z-01#1').dose_ml === 12, '… et l\'exemple du PDF (60 kg → 12 mL) reste retrouvé');
  ok(ligneDe(D.prescrire(paquetAvec([basse({arrondi: 'haut'})]), 'Z-01', ctx({categorie: 'veau', poids_kg: 47}), {}), 'Z-01#1').dose_ml === 9.5, 'sans « bas » : arrondi au plus proche (9,5 mL)');
  // fourchette : « de … à … mL », jamais un choix fait à la place de Kevin
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.01, ml_par_kg_max: 0.02, voie: 'IV'})]), 'Z-01', ctx(), {});
  l = ligneDe(P, 'Z-01#1');
  ok(l.dose_texte === 'de 7 à 14 mL' && l.dose_ml === 7 && l.dose_ml_max === 14 && l.quantite === null && /^de 0,01 à 0,02 mL\/kg × 700 kg = de 7 à 14 mL$/.test(l.detail),
    'fourchette 0,01 à 0,02 mL/kg × 700 kg : « de 7 à 14 mL », pas de quantité choisie');
  ok(D.quantiteStock(l, {conditionnement: {unite: 'flacon', contenance: 50, unite_contenance: 'mL'}}) === null && D.quantiteStock(l, {conditionnement: {unite: 'flacon', contenance: 50, unite_contenance: 'mL'}}, {quantite: 10, unite: 'mL'}).quantite === 0.2,
    'fourchette : rien sorti du stock tant que la quantité donnée n\'est pas notée (10 mL notés → 0,2 flacon)');
  // voies : « IV ou IM ou SC » ; aucune IV par un salarié (décision de Kevin) ; voies_salarie du paquet
  const multi = o => ligneFaux('Z-01#1', Object.assign({voie: 'autre', voies: ['IV', 'IM', 'SC'], voie_texte: 'IV ou IM ou SC'}, o || {}));
  P = D.prescrire(paquetAvec([multi()]), 'Z-01', ctx({}, {utilisateur: SALARIE}), {});
  l = ligneDe(P, 'Z-01#1');
  ok(l.etat === 'ok' && l.voie_texte === 'IM ou SC' && l.voies_permises.join() === 'IM,SC' && l.voies.join() === 'IV,IM,SC' && l.dose_ml === 70, 'salarié, ligne « IV ou IM ou SC » : ouverte en IM ou SC seulement, dose visible');
  P = D.prescrire(paquetAvec([multi()]), 'Z-01', ctx(), {});
  ok(ligneDe(P, 'Z-01#1').voie_texte === 'IV ou IM ou SC' && ligneDe(P, 'Z-01#1').voies_permises.length === 3, 'Kevin : les trois voies');
  P = D.prescrire(paquetAvec([multi({voies_salarie: ['SC']})]), 'Z-01', ctx({}, {utilisateur: SALARIE}), {});
  ok(ligneDe(P, 'Z-01#1').voie === 'SC' && ligneDe(P, 'Z-01#1').voie_texte === 'SC' && ligneDe(P, 'Z-01#1').etat === 'ok', 'voies_salarie du paquet (SC) : seulement SC pour le salarié');
  P = D.prescrire(paquetAvec([multi({voies_salarie: ['IV', 'XX']})]), 'Z-01', ctx({}, {utilisateur: SALARIE}), {});
  ok(ligneDe(P, 'Z-01#1').voies_permises.join() === 'IV', 'voies_salarie décide (donnée modifiable sans code) ; une voie hors de la ligne est ignorée');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {voie: 'IV'})]), 'Z-01', ctx({}, {utilisateur: SALARIE}), {});
  l = ligneDe(P, 'Z-01#1');
  ok(l.etat === 'reserve' && l.dose_ml === null && l.dose_texte === 'En veine : pas par un salarié', 'ligne en veine seulement : réservée pour le salarié (« En veine : pas par un salarié »), sans dose');
  ok(ligneDe(D.prescrire(paquetAvec([ligneFaux('Z-01#1', {voie: 'IV'})]), 'Z-01', ctx({}, {utilisateur: XAVIER}), {}), 'Z-01#1').etat === 'ok', 'Xavier : la ligne en veine est permise');
  P = D.prescrire(paquetAvec([multi({voies_salarie: []})]), 'Z-01', ctx({}, {utilisateur: SALARIE}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'reserve', 'voies_salarie vide : aucune voie pour le salarié → réservé');
  P = D.prescrire(paquetAvec([multi({voies: ['IM', 'SC'], voie_texte: 'IM ou SC'})]), 'Z-01', ctx({}, {utilisateur: Object.assign({}, SALARIE, {forme: {injection: false}})}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'reserve' && /salarié formé/.test(ligneDe(P, 'Z-01#1').dose_texte), 'salarié pas formé aux injections : réservé');
  // points aux limites, dans une prescription
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.05, max_par_point_ml: 15})]), 'Z-01', ctx({poids_kg: 300}), {});
  ok(ligneDe(P, 'Z-01#1').points.n === 1 && ligneDe(P, 'Z-01#1').points.ml_par_point === 15, 'dose = maximum par point (15 mL) : 1 point');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {ml_par_kg: 0.05, max_par_point_ml: 15})]), 'Z-01', ctx({poids_kg: 310}), {});
  ok(ligneDe(P, 'Z-01#1').points.n === 2 && ligneDe(P, 'Z-01#1').points.ml_par_point === 7.8, 'dose au-dessus du maximum (15,5 mL) : 2 points de 7,8 mL');
  // délais d'une ligne : interdit, zéro, vêlage, non autorisé
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {delai: {lait: {type: 'interdit', h: null, texte: 'FAUX'}, viande: {h: 0, type: 'notice', notice_h: 0}}})]), 'Z-01', ctx(), {});
  ok(P.fin.lait.type === 'interdit' && P.fin.lait.texte === 'jamais' && P.fin.lait.prevue === null, 'lait interdit : « jamais »');
  ok(P.fin.viande.h === 0 && P.fin.viande.texte === 'aucun délai' && P.fin.viande.prevue === null, 'délai 0 : « aucun délai »');
  const tari = ligneFaux('Z-01#1', {mode: 'par_quartier', dose_fixe: 1, unite: 'seringue', voie: 'intramammaire',
    delai: {lait: {h: 36, type: 'notice', notice_h: 36, depart: 'velage'}, viande: {h: 240, type: 'notice', notice_h: 240}}});
  P = D.prescrire(paquetAvec([tari]), 'Z-01', ctx(), {});
  ok(P.fin.lait.prevue === null && /36 h après le vêlage/.test(P.fin.lait.texte) && memeInstant(P.fin.viande.prevue, '2026-12-30T08:00:00+01:00'), 'délai compté depuis le vêlage, date de vêlage inconnue : « 36 h après le vêlage »');
  P = D.prescrire(paquetAvec([tari]), 'Z-01', ctx(), {velage: '2027-02-10T06:30'});
  ok(memeInstant(P.fin.lait.prevue, '2027-02-11T19:00:00+01:00'), 'vêlage le 10/02 à 6 h 30 : lait bon le 11/02 à 19 h (36 h, heure suivante)');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {delai: {lait: {h: 100, type: 'hors_notice', non_autorise: true}, viande: {h: 100, type: 'hors_notice', non_autorise: true}}})]), 'Z-01', ctx(), {});
  ok(P.fin.lait.h === 168 && P.fin.viande.h === 672 && memeInstant(P.fin.viande.prevue, '2027-01-17T08:00:00+01:00'), 'produit non autorisé : 7 j de lait, 28 j de viande (S-03)');
  // même produit sur deux lignes, ordre non écrit
  const j1 = ligneFaux('Z-01#1', {condition: {texte: 'FAUX J1', si: []}, delai: {lait: {h: 144, type: 'notice', notice_h: 144}, viande: {h: 288, type: 'notice', notice_h: 288}}});
  const j23 = ligneFaux('Z-01#2', {condition: {texte: 'FAUX J2 et J3', si: []}, nb: 2, intervalle_h: 24, delai: {lait: {h: 144, type: 'notice', notice_h: 144}, viande: {h: 288, type: 'notice', notice_h: 288}}});
  P = D.prescrire(paquetAvec([j1, j23]), 'Z-01', ctx(), {});
  ok(P.avertissements.some(a => a.type === 'lignes_meme_produit' && a.lignes.length === 2) && ligneDe(P, 'Z-01#2').administrations.every(a => a.prevu === null),
    'même produit sur 2 lignes sans ordre écrit : avertissement, heures de la 2e ligne pas devinées');
  ok(P.fin.lait.prevue === null && /6 j après la dernière administration/.test(P.fin.lait.texte) && memeInstant(P.fin.lait.au_moins, '2026-12-26T08:00:00+01:00'),
    'fin pas datée tant que la 2e ligne n\'est pas notée (« au moins jusqu\'au » la 1re) : jamais trop tôt');
  let F = D.delais(P, [{ligne: 'Z-01#1', n: 1, fait_le: DEBUT}, {ligne: 'Z-01#2', n: 1, fait_le: '2026-12-21T08:05:00+01:00'}], '2026-12-21T09:00:00+01:00');
  ok(memeInstant(F.lait.prevue, '2026-12-28T09:00:00+01:00'), 'J2 noté à 8 h 05 : J3 prévu 24 h après, fin du lait 28/12 à 9 h (heure suivante)');
  P = D.prescrire(paquetAvec([j1, Object.assign({}, j23, {debut_h: 24})]), 'Z-01', ctx(), {});
  ok(!P.avertissements.some(a => a.type === 'lignes_meme_produit') && memeInstant(ligneDe(P, 'Z-01#2').administrations[1].prevu, '2026-12-22T08:00:00+01:00')
    && memeInstant(P.fin.lait.prevue, '2026-12-28T08:00:00+01:00'), 'avec debut_h = 24 : J2 et J3 datés, fin du lait = J3 + 6 j = 28/12 à 8 h');
  // lignes au choix
  const alt = {texte: 'FAUX : le vétérinaire choisit (A ou B)', si: []};
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {choix: null, condition: alt}), ligneFaux('Z-01#2', {choix: null, produit: 'P-991', condition: alt})]), 'Z-01', ctx(), {});
  ok(P.avertissements.some(a => a.type === 'lignes_a_choisir' && a.lignes.length === 2) && ligneDe(P, 'Z-01#1').choix === null, 'deux produits « A ou B » sans ordre : avertissement « un seul produit », choix gardé vide');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {choix: null, condition: alt}), ligneFaux('Z-01#2', {choix: null, produit: 'P-991', condition: alt})]), 'Z-01', ctx(), {lignes: ['Z-01#2']});
  ok(!P.avertissements.some(a => a.type === 'lignes_a_choisir') && ligneDe(P, 'Z-01#1').etat === 'hors_condition', 'choix fait à l\'écran (options.lignes) : plus d\'avertissement');
  // Kevin seul, vétérinaire seul, voies multiples
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {qui: ['direction'], kevin_seul: true, qui_texte: 'Kevin'})]), 'Z-01', ctx({}, {utilisateur: XAVIER}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'reserve' && ligneDe(P, 'Z-01#1').dose_ml === 70 && ligneDe(P, 'Z-01#1').raison === 'Réservé à Kevin', 'geste de Kevin seul : réservé pour Xavier (dose visible pour la direction)');
  ok(ligneDe(D.prescrire(paquetAvec([ligneFaux('Z-01#1', {qui: ['direction'], kevin_seul: true})]), 'Z-01', ctx(), {}), 'Z-01#1').etat === 'ok', 'geste de Kevin seul : permis à Kevin');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {qui: ['veterinaire']})]), 'Z-01', ctx(), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'reserve' && ligneDe(P, 'Z-01#1').raison === 'Geste du vétérinaire' && ligneDe(P, 'Z-01#1').dose_ml === 70, 'geste du vétérinaire : réservé, même pour Kevin (dose visible)');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {voie: 'autre', voies: ['IM', 'SC'], voie_texte: 'IM ou SC'})]), 'Z-01', ctx({}, {utilisateur: Object.assign({}, SALARIE, {forme: {injection: false}})}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'reserve' && ligneDe(P, 'Z-01#1').voie_texte === 'IM ou SC', 'voies « IM ou SC » : geste « injection » reconnu (salarié pas formé → réservé)');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {qui: []})], {qui: []}), 'Z-01', ctx({}, {utilisateur: SALARIE}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'reserve', '« qui » non écrit : réservé à la direction (prudence)');
  P = D.prescrire(paquetAvec([ligneFaux('Z-01#1', {qui: ['direction']})]), 'Z-01', ctx({poids_kg: null}, {utilisateur: SALARIE}), {});
  ok(ligneDe(P, 'Z-01#1').etat === 'reserve' && P.manque.indexOf('poids') < 0, 'salarié, geste réservé sans poids connu : on ne lui demande pas le poids');
  // filtre du paquet pour un salarié (lot 4) : la ligne masquée reste « réservée »
  if (S6.paquet && typeof S6.paquet.filtrer === 'function') {
    const Fs = S6.paquet.filtrer(copie(FAUX), 'salarie', {});
    P = D.prescrire(Fs, 'X-02', ctx({}, {utilisateur: SALARIE}), {});
    ok(ligneDe(P, 'X-02#1').etat === 'reserve' && ligneDe(P, 'X-02#1').dose_ml === null && !P.anomalies.some(a => a.ligne === 'X-02#1'), 'paquet filtré pour un salarié : la ligne masquée est « réservée », sans dose ni anomalie');
    P = D.prescrire(Fs, 'X-03', ctx({}, {utilisateur: SALARIE}), {});
    ok(ligneDe(P, 'X-03#1').etat === 'a_completer' && P.fin.lait.type === 'a_completer', 'paquet filtré : ligne à compléter → à compléter');
  } else saute('filtre du paquet (sante6/paquet.js absent)');
}

/* ===================================================================== 8. délais avec les administrations notées */
{
  const P = D.prescrire(FAUX, 'X-01', ctx(), {});
  const adm = n => ({ligne: 'X-01#1', n, fait_le: new Date(t('2026-12-20T08:10:00+01:00') + (n - 1) * 24 * H).toISOString()});
  let F = D.delais(P, [adm(1), adm(2), adm(3), {ligne: 'X-01#2', n: 1, fait_le: '2026-12-20T08:15:00+01:00'}], '2026-12-22T09:00:00+01:00');
  ok(F.lait.definitive && memeInstant(F.lait.prevue, '2026-12-30T09:00:00+01:00'), 'toutes notées (dernière le 22/12 à 8 h 10) : fin définitive 30/12 à 9 h (heure suivante)');
  F = D.delais(P, [adm(1), adm(2)], '2026-12-23T10:20:00+01:00');
  ok(!F.lait.definitive && memeInstant(F.lait.prevue, '2026-12-31T11:00:00+01:00'), '3e seringue en retard (pas notée le 23/12 à 10 h 20) : fin repoussée au 31/12 à 11 h');
  F = D.delais(P, [adm(1), Object.assign(adm(2), {derniere: true}), {ligne: 'X-01#2', n: 1, fait_le: DEBUT}], '2026-12-21T09:00:00+01:00');
  ok(F.lait.definitive && memeInstant(F.lait.prevue, '2026-12-29T09:00:00+01:00'), 'traitement arrêté à la 2e seringue (derniere) : fin = 21/12 8 h 10 + 8 j → 29/12 à 9 h');
  F = D.delais(P, [adm(1), Object.assign(adm(2), {annule: true})], '2026-12-21T09:00:00+01:00');
  ok(memeInstant(F.lait.prevue, '2026-12-30T08:10:00+01:00') || memeInstant(F.lait.prevue, '2026-12-30T09:00:00+01:00'), 'administration annulée : ignorée');
  F = D.delais(Object.assign({}, P, {arrete: true}), [adm(1)], '2026-12-21T09:00:00+01:00');
  ok(F.lait.definitive && memeInstant(F.lait.prevue, '2026-12-28T09:00:00+01:00') && F.viande.ligne === 'X-01#1' && memeInstant(F.viande.prevue, '2027-01-04T09:00:00+01:00'),
    'prescription arrêtée après la 1re seringue (20/12 8 h 10) : fin 28/12 à 9 h ; la ligne jamais donnée ne compte pas');
  let monotone = true;
  for (let h = 0; h < 200; h += 7) {
    const m = new Date(t(DEBUT) + h * H).toISOString(), G = D.delais(P, [adm(1)], m);
    if (D.lireDate(G.lait.prevue) < D.lireDate(P.fin.lait.prevue)) monotone = false;
  }
  ok(monotone, 'une administration notée ou en retard ne rapproche jamais la fin prévue');
  ok(D.delais(null, [], DEBUT).lait === null && D.delais({}, null, null).viande === null, 'prescription absente : null, pas d\'exception');
  F = D.delais(P, [null, 'x', {ligne: 'X-01#1'}, {ligne: 'X-01#1', fait_le: 'pas une date'}, {fait_le: DEBUT}], DEBUT);
  ok(F.lait && F.lait.prevue && !/NaN|Invalid/.test(JSON.stringify(F)), 'administrations illisibles : ignorées, jamais « Invalid Date »');
}

/* ===================================================================== 9. jamais NaN, jamais négatif (données au hasard) */
{
  let graine = 12345;
  const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
  const pick = a => a[Math.floor(alea() * a.length)];
  const VALEURS = [null, undefined, '', 'abc', -1, 0, 0.0001, 0.025, 1, 2.5, 12, 700, 1e9, NaN, Infinity, '12,5', '0,1', [], {}, true];
  const champs = ['mode', 'ml_par_kg', 'ml_par_kg_max', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml', 'nb', 'nb_max', 'intervalle_h', 'debut_h', 'plan_h', 'unite', 'exemple', 'verifie_pdf', 'a_completer', 'qui', 'voie'];
  let mauvais = [], n = 0;
  const verifier = (o, chemin) => {
    if (typeof o === 'number') { if (!isFinite(o) || o < 0) mauvais.push(chemin + '=' + o); return; }
    if (typeof o === 'string') { if (/NaN|undefined|Infinity|Invalid Date|\bnull mL/.test(o)) mauvais.push(chemin + '="' + o.slice(0, 60) + '"'); return; }
    if (o && typeof o === 'object') Object.keys(o).forEach(k => verifier(o[k], chemin + '.' + k));
  };
  for (let i = 0; i < 400; i++) {
    const l = ligneFaux('Z-01#1');
    champs.forEach(c => { if (alea() < 0.35) l[c] = c === 'mode' ? pick(['par_poids', 'fixe', 'par_quartier', 'par_onglon', 'texte', 'x', null])
      : c === 'plan_h' ? pick([null, [0, 12], [0, 'x'], [5, 1], []]) : c === 'exemple' ? pick([null, {poids_kg: pick(VALEURS), dose: pick(['70 mL', 'x', '', 3])}, 'x'])
      : c === 'qui' ? pick([[], ['direction'], ['veterinaire'], 'x', null]) : pick(VALEURS); });
    ['lait', 'viande'].forEach(s => { if (alea() < 0.5) l.delai[s] = pick([null, {}, {type: pick(['notice', 'hors_notice', 'x', 'interdit']), h: pick(VALEURS), notice_h: pick(VALEURS), ordonnance_h: pick(VALEURS), minimum_h: pick(VALEURS), non_autorise: pick([true, false])}]); });
    const c = ctx({poids_kg: pick(VALEURS), categorie: pick(['vache', 'veau', null, 'x']), poids_date: pick([null, 'x', '2026-12-01'])},
      {utilisateur: pick([KEVIN, SALARIE, {}, null]), maintenant: pick([DEBUT, null, 'x']), reglages: pick([{}, {'sante.v6.arrondi_ml': pick(VALEURS)}, null])});
    const P = D.prescrire(paquetAvec([l]), 'Z-01', c, pick([{}, {quartiers: pick(VALEURS)}, {debut: 'x'}, null]));
    const F = D.delais(P, pick([[], [{ligne: 'Z-01#1', n: 1, fait_le: pick([DEBUT, 'x', null])}]]), pick([DEBUT, null]));
    const lp = P.lignes[0];
    const Q = D.quantiteStock(lp, {conditionnement: pick([{unite: 'flacon', contenance: pick(VALEURS), unite_contenance: 'mL'}, {}, {unite: 'boîte', contenance: 20, unite_contenance: 'seringues'}])}, pick([undefined, 2, {quantite: pick(VALEURS), unite: 'mL'}]));
    verifier(P, 'P'); verifier(F, 'F'); verifier(Q, 'Q'); n++;
    if (lp.dose_ml !== null && !(lp.etat === 'ok' || lp.etat === 'reserve')) mauvais.push('dose sur une ligne ' + lp.etat);
    if (mauvais.length) break;
  }
  ok(!mauvais.length, n + ' prescriptions au hasard (champs illisibles, négatifs, NaN, ∞) : jamais NaN, jamais négatif, jamais « undefined » affiché' + (mauvais.length ? ' : ' + mauvais.slice(0, 4).join(' ; ') : ''));
}

/* ===================================================================== 10. quantité à sortir du stock */
{
  const P = D.prescrire(FAUX, 'X-01', ctx(), {quartiers: 2});
  const flacon = {conditionnement: {texte: 'FAUX', unite: 'flacon', contenance: 250, unite_contenance: 'mL'}};
  const boite = {conditionnement: {texte: 'FAUX', unite: 'boîte', contenance: 20, unite_contenance: 'seringues'}};
  let q = D.quantiteStock(ligneDe(P, 'X-01#2'), flacon);
  ok(q && q.quantite === 0.07 && q.unite === 'flacon' && q.texte === '17,5 mL = 0,07 flacon de 250 mL', '17,5 mL d\'un flacon de 250 mL = 0,07 flacon');
  q = D.quantiteStock(ligneDe(P, 'X-01#1'), boite);
  ok(q && q.quantite === 0.1 && q.unite === 'boîte', '2 seringues d\'une boîte de 20 = 0,1 boîte');
  ok(D.quantiteStock(ligneDe(D.prescrire(FAUX, 'X-01', ctx(), {}), 'X-01#1'), boite, 3).quantite === 0.15, 'nombre de quartiers donné au déstockage (3) : 0,15 boîte');
  ok(D.quantiteStock(ligneDe(P, 'X-01#2'), flacon, {quantite: 20, unite: 'mL'}).quantite === 0.08, 'quantité réellement notée (20 mL) : 0,08 flacon');
  ok(D.quantiteStock({etat: 'ok', quantite: 2, unite: 'kg'}, {conditionnement: {unite: 'seau', contenance: 10, unite_contenance: 'kg'}}).quantite === 0.2, '2 kg d\'un seau de 10 kg = 0,2 seau');
  ok(D.quantiteStock({etat: 'ok', quantite: 600, unite: 'mL'}, {conditionnement: {unite: 'fût', contenance: 198, unite_contenance: 'kg'}}) === null, 'mL d\'un produit compté en kg : pas de densité inventée → null (« à vérifier »)');
  ok(D.quantiteStock({etat: 'ok', quantite: 1, unite: 'aimant'}, {conditionnement: {unite: 'à l’unité', contenance: null}}) === null, 'unités différentes sans conversion écrite : null');
  ok(D.quantiteStock({etat: 'ok', quantite: 2, unite: 'bolus'}, {conditionnement: {unite: 'boîte', contenance: 4, unite_contenance: 'bolus'}}).quantite === 0.5, '2 bolus d\'une boîte de 4 = 0,5 boîte');
  ok(D.quantiteStock({etat: 'texte', quantite: null, unite: 'mL'}, flacon) === null && D.quantiteStock({etat: 'a_completer', unite: 'mL'}, flacon) === null
    && D.quantiteStock({etat: 'hors_condition', quantite: 10, unite: 'mL'}, flacon) === null && D.quantiteStock({etat: 'ok', dose_ml: 17.5, dose_ml_max: 35, quantite: null, unite: 'mL'}, flacon) === null,
    'texte, à compléter, hors condition, fourchette sans quantité notée : null (pas de décompte inventé)');
  ok(D.quantiteStock({etat: 'texte', quantite: null, unite: 'mL'}, flacon, {quantite: 50, unite: 'mL'}).quantite === 0.2, 'ligne en texte, quantité notée par la personne (50 mL) : décomptée');
  ok(D.quantiteStock(null, flacon) === null && D.quantiteStock({etat: 'ok', quantite: 10, unite: 'mL'}, null) === null, 'entrées absentes : null');
}

/* ===================================================================== 10b. dose fixe pour toute vache (décision de Kevin du 20/12) */
/* « Ketink 20 mL, Metacam 17 mL pour toute vache : aucune vache n'est plus légère, dose fixe ». Lignes FAUX de la même forme :
   mode « fixe » + poids_notice_min_kg (poids où la dose de la notice au kg donne la dose fixe). Sous ce poids, la dose dépasse la
   notice → délais hors notice (au moins 1,5 × la notice ; notice 0 → 1 j), sans alerte ni question ; sans poids → la notice. */
{
  const fixeA = o => ligneFaux('Z-01#1', Object.assign({produit: 'P-902', produit_nom: 'FAUX AINS A', mode: 'fixe', ml_par_kg: null, dose_fixe: 20, unite: 'mL',
    max_par_point_ml: 5, poids_notice_min_kg: 667, nb: 1,
    delai: {lait: {h: 0, type: 'notice', notice_h: 0, minimum_h: 0, ordonnance_h: null, texte: 'FAUX 0 j (notice)', cite: ''},
      viande: {h: 96, type: 'notice', notice_h: 96, minimum_h: 96, ordonnance_h: null, texte: 'FAUX 4 j (notice)', cite: ''}, depart: 'derniere_administration'}}, o || {}));
  const fixeB = o => ligneFaux('Z-01#1', Object.assign({produit: 'P-904', produit_nom: 'FAUX AINS B', voie: 'SC', mode: 'fixe', ml_par_kg: null, dose_fixe: 17, unite: 'mL',
    poids_notice_min_kg: 680, nb: 1,
    delai: {lait: {h: 120, type: 'notice', notice_h: 120, minimum_h: 120, ordonnance_h: null, texte: 'FAUX 5 j (notice)', cite: ''},
      viande: {h: 360, type: 'notice', notice_h: 360, minimum_h: 360, ordonnance_h: null, texte: 'FAUX 15 j (notice)', cite: ''}, depart: 'derniere_administration'}}, o || {}));
  const pr = (l, animal, o) => D.prescrire(paquetAvec([l]), 'Z-01', ctx(animal, o), {debut: DEBUT});
  const sansBruit = P => !P.avertissements.length && !P.anomalies.length && !P.manque.length && P.complet === true;
  const heureDe = s => { const d = D.lireDate(s); return d ? d.getTime() : null; };

  // A : 20 mL, 5 mL au plus par point, notice 0 j de lait et 4 j de viande, poids minimum 667 kg
  let P = pr(fixeA(), {poids_kg: 667}), l = P.lignes[0];
  ok(l.etat === 'ok' && l.dose_ml === 20 && l.quantite === 20 && l.dose_texte === '20 mL', 'dose fixe 20 mL à 667 kg');
  ok(l.points.n === 4 && l.points.texte === '4 piqûres de 5 mL', 'QK-02 : « 4 piqûres de 5 mL » (une ligne discrète sur la carte)');
  ok(l.delai.lait.type === 'notice' && l.delai.lait.h === 0 && l.delai.viande.type === 'notice' && l.delai.viande.h === 96 && !l.hors_notice_poids,
    '667 kg (= le poids minimum) : délais de la notice (lait 0 j, viande 4 j)');
  ok(P.fin.lait && P.fin.lait.texte === 'aucun délai' && heureDe(P.fin.viande.prevue) === t('2026-12-24T08:00:00+01:00'), '667 kg : lait sans délai, viande jusqu\'au 24/12 à 8 h');
  ok(sansBruit(P), '667 kg : ni avertissement, ni anomalie, rien à demander');
  P = pr(fixeA(), {poids_kg: 666}); l = P.lignes[0];
  ok(l.dose_ml === 20 && l.points.texte === '4 piqûres de 5 mL', '666 kg : la dose reste 20 mL (dose fixe), toujours 4 piqûres de 5 mL');
  ok(l.delai.lait.type === 'hors_notice' && l.delai.lait.h === 24 && l.delai.viande.type === 'hors_notice' && l.delai.viande.h === 144,
    '666 kg : dose au-dessus de la notice → hors notice : lait au moins 1 j (notice 0, S-03), viande 6 j (1,5 × 4 j)');
  ok(heureDe(P.fin.lait.prevue) === t('2026-12-21T08:00:00+01:00') && heureDe(P.fin.viande.prevue) === t('2026-12-26T08:00:00+01:00'), '666 kg : lait jusqu\'au 21/12 à 8 h, viande jusqu\'au 26/12 à 8 h');
  ok(sansBruit(P) && !P.fin.lait.cite && !P.fin.viande.cite, '666 kg : sans alerte ni bruit (aucun avertissement, aucune phrase en plus sur la carte)');
  ok(l.hors_notice_poids && l.hors_notice_poids.poids_kg === 666 && l.hors_notice_poids.poids_notice_min_kg === 667 && /1,5 fois la notice|notice 0 j/.test(l.delai.viande.texte + l.delai.lait.texte),
    '666 kg : gardé pour Kevin dans la ligne (hors_notice_poids) et le texte du délai');
  P = pr(fixeA(), {poids_kg: null, poids_source: null}); l = P.lignes[0];
  ok(l.dose_ml === 20 && l.delai.lait.h === 0 && l.delai.viande.h === 96 && l.delai.viande.type === 'notice' && sansBruit(P) && P.poids_kg === null,
    'poids inconnu : dose fixe, délais de la notice, pas de poids demandé');
  P = pr(fixeA(), {poids_kg: 600, poids_date: '2026-09-01'}); l = P.lignes[0];
  ok(P.poids_kg === null && l.delai.viande.h === 96 && sansBruit(P), 'poids Horizon de plus de 60 jours : ne compte pas → notice, et pas d\'avertissement « poids » sur une carte à dose fixe');
  P = pr(fixeA(), {poids_kg: 700}, {reponses_securite: {'animal.poids_kg': 640}}); l = P.lignes[0];
  ok(P.poids_kg === 640 && l.delai.viande.h === 144, 'poids donné à l\'écran (640 kg) : il compte → hors notice');
  P = pr(fixeA(), {poids_kg: 650}, {utilisateur: SALARIE}); l = P.lignes[0];
  ok(l.etat === 'ok' && l.dose_ml === 20 && l.delai.viande.h === 144 && sansBruit(P), 'salarié, 650 kg : même dose, mêmes délais hors notice, sans bruit');

  // B : 17 mL, notice 5 j de lait et 15 j de viande, poids minimum 680 kg
  P = pr(fixeB(), {poids_kg: 680}); l = P.lignes[0];
  ok(l.dose_ml === 17 && l.points.n === null && l.points.texte === '' && l.delai.lait.h === 120 && l.delai.viande.h === 360 && sansBruit(P),
    '680 kg : 17 mL, délais de la notice (5 j, 15 j) ; pas de maximum par point écrit → pas de nombre de piqûres');
  P = pr(fixeB(), {poids_kg: 679}); l = P.lignes[0];
  ok(l.dose_ml === 17 && l.delai.lait.h === 192 && l.delai.viande.h === 552 && l.delai.lait.type === 'hors_notice' && sansBruit(P),
    '679 kg : 17 mL ; hors notice : lait 8 j (1,5 × 5 j au jour supérieur), viande 23 j (1,5 × 15 j)');
  ok(heureDe(P.fin.lait.prevue) === t('2026-12-28T08:00:00+01:00') && heureDe(P.fin.viande.prevue) === t('2027-01-12T08:00:00+01:00'), '679 kg : lait jusqu\'au 28/12, viande jusqu\'au 12/01');
  P = pr(fixeB(), {poids_kg: null, poids_source: null});
  ok(P.lignes[0].delai.lait.h === 120 && P.lignes[0].delai.viande.h === 360, 'poids inconnu : notice (5 j, 15 j)');
  // formes rares (rien d'inventé)
  P = pr(fixeB({delai: {lait: {h: 200, type: 'ordonnance', notice_h: 120, minimum_h: 120, ordonnance_h: 200, texte: 'FAUX 200 h (ordonnance)', cite: ''},
    viande: {h: 360, type: 'notice', notice_h: 360, minimum_h: 360, texte: 'FAUX', cite: ''}}}), {poids_kg: 600}); l = P.lignes[0];
  ok(l.delai.lait.h === 200 && l.delai.lait.type === 'ordonnance' && l.delai.lait.texte === 'FAUX 200 h (ordonnance)', 'ordonnance plus longue que 1,5 × la notice : l\'ordonnance reste');
  P = pr(fixeB({delai: {lait: {h: 100, type: 'ordonnance', ordonnance_h: 100, texte: 'FAUX', cite: ''}, viande: {h: 48, type: 'notice', texte: 'FAUX', cite: ''}}}), {poids_kg: 600}); l = P.lignes[0];
  ok(l.delai.lait.type === 'a_completer' && l.delai.lait.h === null && P.fin.lait.type === 'a_completer', 'hors notice, notice inconnue (ordonnance seule) : « à compléter », rien d\'inventé');
  ok(l.delai.viande.h === 72 && l.delai.viande.type === 'hors_notice', 'délai « notice » sans notice_h : h du paquet = la notice (48 h → 72 h)');
  P = pr(fixeA({delai: {lait: {h: 24, type: 'hors_notice', minimum_h: 24, texte: 'FAUX au moins 1 j', cite: ''}, viande: {h: 144, type: 'hors_notice', notice_h: 96, minimum_h: 144, texte: 'FAUX', cite: ''}}}), {poids_kg: 600}); l = P.lignes[0];
  ok(l.delai.lait.h === 24 && l.delai.lait.type === 'hors_notice' && l.delai.lait.texte === 'FAUX au moins 1 j' && l.delai.viande.h === 144,
    'délai déjà « hors notice » dans le paquet, notice inconnue : gardé tel quel (jamais plus court, rien d\'inventé)');
  P = pr(fixeA({poids_notice_min_kg: 'abc'}), {poids_kg: 700}); l = P.lignes[0];
  ok(l.delai.viande.h === 144 && P.anomalies.some(a => /poids minimum de la notice illisible/.test(a.texte)), 'poids minimum illisible : hors notice par prudence + anomalie pour Kevin');
  P = pr(fixeA({mode: 'par_poids', ml_par_kg: 0.03, dose_fixe: null}), {poids_kg: 600}); l = P.lignes[0];
  ok(l.dose_ml === 18 && l.delai.viande.h === 96 && !l.hors_notice_poids, 'ligne au poids : poids_notice_min_kg ignoré (la dose suit le poids, reste dans la notice)');
  P = pr(fixeA({nb: 3, intervalle_h: 24}), {poids_kg: 640}); l = P.lignes[0];
  ok(heureDe(P.fin.viande.prevue) === t('2026-12-28T08:00:00+01:00') && heureDe(P.fin.lait.prevue) === t('2026-12-23T08:00:00+01:00'),
    '3 jours de suite à 640 kg : fins comptées depuis la 3e injection (lait 23/12, viande 28/12)');
}

/* ===================================================================== 11. rapidité */
{
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 2000; i++) { const P = D.prescrire(FAUX, i % 2 ? 'X-01' : 'X-02', ctx({poids_kg: 500 + i % 300}), {}); D.delais(P, [{ligne: 'X-01#1', n: 1, fait_le: DEBUT}], DEBUT); }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  ok(ms < 3000, '2 000 prescriptions + délais en ' + Math.round(ms) + ' ms (< 3 s ; machine partagée)');
}

/* ===================================================================== 12. vraies données (ARVORIK_V6_DIR) */
const DIR = process.env.ARVORIK_V6_DIR;
if (!DIR || !fs.existsSync(path.join(DIR, 'donnees/table_doses.json'))) saute('vraies données (ARVORIK_V6_DIR absent)');
else {
  const lire = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  /* 12.1 table des doses : chaque exemple du PDF retrouvé à l'identique (indépendant de l'outil du paquet) */
  const table = lire('donnees/table_doses.json');
  let nEx = 0, okEx = 0, faux = [];
  (table.lignes || []).forEach(x => {
    const k = S6.outils.num(x.dose_ml_par_kg), p = S6.outils.num(x.poids_exemple_kg), d = S6.outils.num(x.dose_exemple);
    if (x.a_completer || k === null || p === null || d === null) return;
    nEx++;
    const id = x.carte + '#' + x.ligne;
    const l = ligneFaux(id, {ml_par_kg: k, unite: x.unite || 'mL', dose_max_ml: S6.outils.num(x.dose_max), max_par_point_ml: S6.outils.num(x.max_par_point_ml), exemple: {poids_kg: p, dose_ml: d, dose: S6.outils.fr(d) + ' mL'}});
    const P = D.prescrire(paquetAvec([l]), 'Z-01', ctx({poids_kg: p, poids_source: 'pese'}), {});
    const lp = P.lignes[0];
    if (lp.etat === 'ok' && lp.dose_ml === d) okEx++; else faux.push(id + ' : ' + (lp.raison || lp.dose_texte));
  });
  ok(nEx >= 30 && okEx === nEx, 'table des doses réelle : chaque exemple du PDF retrouvé à l\'identique (' + okEx + ' / ' + nEx + ')' + (faux.length ? ' : ' + faux.slice(0, 5).join(' ; ') : ''));

  /* 12.2 paquet réel : celui du dossier, sinon construit en mémoire par l'outil du lot 4 */
  let PR = null, origine = '';
  const fp = path.join(DIR, 'paquet/sante_v6_paquet.json');
  if (fs.existsSync(fp)) { try { PR = lire('paquet/sante_v6_paquet.json'); origine = 'paquet déposé'; } catch (e) { PR = null; } }
  if (!PR) {
    try {
      const T = require(path.join(RACINE, 'outils/sante6_paquet.js'));
      PR = T.construire({sources: path.join(DIR, 'sources'), donnees: path.join(DIR, 'donnees')}).paquet; origine = 'construit en mémoire';
    } catch (e) { PR = null; origine = String(e.message || e).slice(0, 120); }
  }
  if (!PR || !PR.cartes) saute('paquet réel indisponible (' + origine + ')');
  else {
    if (S6.paquet && typeof S6.paquet.preparer === 'function') { try { PR = S6.paquet.preparer(PR, {}); } catch (e) { /* paquet brut */ } }
    const codes = Object.keys(PR.cartes);
    const animalPour = cat => cat === 'veau' ? {categorie: 'veau', poids_kg: 50, poids_source: 'pese', age_j: 21} : cat === 'genisse' ? {categorie: 'genisse', poids_kg: 450, poids_source: 'pese'} : {categorie: 'vache', poids_kg: 700, poids_source: 'horizon'};
    let nL = 0, mauvais = [], exR = 0, exROk = 0, sousNotice = [], texte = [];
    codes.forEach(code => (PR.cartes[code].lignes || []).forEach(l => {
      nL++;
      const cat = l.categorie === 'tous' || !l.categorie ? 'vache' : l.categorie;
      const ex = l.exemple && l.mode === 'par_poids' && !l.a_completer && l.verifie_pdf === true ? l.exemple : null;
      const a = Object.assign(animalPour(cat), ex ? {poids_kg: ex.poids_kg} : {});
      /* une ligne écrite pour le salarié seul (ex. 1re injection en IM quand Kevin et Xavier sont absents) se calcule avec un salarié */
      const pourSalarie = ((l.condition && l.condition.si) || []).some(f => f.fait === 'utilisateur.direction' && f.op === 'faux');
      const fr = ((l.condition && l.condition.si) || []).filter(f => String(f.fait).indexOf('reglage_pour.') === 0 && f.op === 'vrai')[0];
      const duReglage = fr ? {prenom: S6.outils.liste(S6.C.REGLAGES[String(fr.fait).slice(13)])[0], role: 'salarie', direction: true} : null;   // ex. la personne du Mastigram+
      const P = D.prescrire(PR, code, ctx(a, {utilisateur: duReglage || (pourSalarie ? SALARIE : KEVIN)}), {lignes: [l.id]});
      const lp = ligneDe(P, l.id), js = JSON.stringify(P);
      if (/NaN|Infinity|undefined|Invalid Date/.test(js)) mauvais.push(l.id);
      if (ex) { exR++; const att = S6.outils.num(ex.dose_ml !== undefined ? ex.dose_ml : String(ex.dose).match(/[\d.,]+/)[0]); if (lp.etat === 'ok' && lp.dose_ml === att) exROk++; else mauvais.push(l.id + ' exemple ' + att + ' ≠ ' + lp.dose_texte); }
      ['lait', 'viande'].forEach(s => { const d = lp.delai[s]; if (d.h !== null && d.notice_h !== null && (d.h < d.notice_h || (d.type === 'hors_notice' && d.h < 1.5 * d.notice_h))) sousNotice.push(l.id + ' ' + s); });
      if (lp.etat === 'texte' && !l.a_completer) texte.push(l.id + ' (' + (lp.raison || 'mode texte') + ')');
    }));
    ok(nL > 0 && !mauvais.length, 'paquet réel (' + origine + ', ' + codes.length + ' cartes, ' + nL + ' lignes) : chaque ligne se calcule sans NaN ; exemples du PDF à l\'identique (' + exROk + ' / ' + exR + ')' + (mauvais.length ? ' : ' + mauvais.slice(0, 5).join(' ; ') : ''));
    ok(!sousNotice.length, 'paquet réel : aucun délai retenu sous la notice ni sous 1,5 × la notice hors notice' + (sousNotice.length ? ' : ' + sousNotice.join(', ') : ''));
    console.log('INFO lignes servies en texte du PDF (aucun chiffre calculé) : ' + texte.length + (texte.length ? ' : ' + texte.join(' ; ') : ''));

    /* 12.2b dose fixe pour toute vache (décision de Kevin du 20/12) : poids minimum − 1 kg → hors notice ; minimum → notice ; inconnu → notice */
    const fixes = [];
    codes.forEach(code => (PR.cartes[code].lignes || []).forEach(l => { if (l.poids_notice_min_kg !== undefined && l.poids_notice_min_kg !== null) fixes.push([code, l]); }));
    if (!fixes.length) saute('paquet réel : aucune ligne avec poids_notice_min_kg (paquet pas encore reconstruit avec la dose fixe)');
    else {
      const pbF = [];
      fixes.forEach(([code, l]) => {
        if (l.a_completer || l.verifie_pdf !== true) return;
        const min = S6.outils.num(l.poids_notice_min_kg);
        const de = pk => ligneDe(D.prescrire(PR, code, ctx({categorie: l.categorie === 'tous' || !l.categorie ? 'vache' : l.categorie, poids_kg: pk, poids_source: pk === null ? null : 'horizon'}), {lignes: [l.id], debut: DEBUT}), l.id);
        const sous = de(min - 1), pile = de(min), sans = de(null);
        if (l.mode !== 'fixe' || min === null) { pbF.push(l.id + ' : mode ' + l.mode + ', minimum ' + l.poids_notice_min_kg); return; }
        [sous, pile, sans].forEach(x => { if (x.dose_ml !== S6.outils.num(l.dose_fixe) && x.quantite !== S6.outils.num(l.dose_fixe)) pbF.push(l.id + ' : dose ' + x.dose_texte); });
        ['lait', 'viande'].forEach(sorte => {
          const n = sous.delai[sorte].notice_h;
          if (['sans_objet', 'interdit', 'a_completer'].indexOf(pile.delai[sorte].type) >= 0) return;
          if (pile.delai[sorte].h !== sans.delai[sorte].h || pile.hors_notice_poids) pbF.push(l.id + ' ' + sorte + ' : au poids minimum, pas la notice');
          /* notice inconnue : seulement un délai déjà « hors notice » dans le paquet (gardé tel quel, jamais plus court) */
          const att = n === null ? (pile.delai[sorte].type === 'hors_notice' ? pile.delai[sorte].h : Infinity) : Math.max(pile.delai[sorte].h, n === 0 ? 24 : 1.5 * n);
          if (sous.delai[sorte].h === null || sous.delai[sorte].h < att || !sous.hors_notice_poids) pbF.push(l.id + ' ' + sorte + ' : sous le minimum, ' + sous.delai[sorte].h + ' h (notice ' + n + ' h)');
        });
        if (l.max_par_point_ml && !(pile.points.n >= 1 && /piqûre/.test(pile.points.texte))) pbF.push(l.id + ' : piqûres « ' + pile.points.texte + ' »');
      });
      ok(!pbF.length, 'paquet réel : ' + fixes.length + ' lignes à dose fixe (' + fixes.map(x => x[1].id).join(', ') + ') : dose fixe, notice au poids minimum, hors notice 1 kg en dessous' + (pbF.length ? ' : ' + pbF.slice(0, 6).join(' ; ') : ''));
    }

    /* 12.3 les 10 cas de la mission : mêmes doses et mêmes délais que l'oracle (valeurs lues dans cas_attendus.json) */
    const fcas = path.join(DIR, 'donnees/cas_attendus.json');
    if (!fs.existsSync(fcas)) saute('cas attendus absents');
    else {
      /* l'oracle garde le PDF ; les valeurs changées par Kevin viennent de la surcouche hors dépôt (donnees/cas_decisions_kevin_*.json,
         outils/sante6_oracle.js) : chaque changement cite sa décision et la valeur du PDF qu'il remplace ; tout le reste = PDF */
      const OR = require(path.join(RACINE, 'outils', 'sante6_oracle.js')).charger(DIR), ORACLE = OR.oracle;
      ok(OR.erreurs.length === 0, 'surcouche des décisions de Kevin : ' + OR.changements.length + ' changement(s), chacun avec sa décision et la valeur du PDF' + (OR.erreurs.length ? ' : ' + OR.erreurs.slice(0, 3).join(' ; ') : ''));
      const instant = s => { const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(String(s || '')); return m ? D.lireDate(m[1]) : null; };
      (ORACLE.cas || []).forEach(c => {
        const code = c.carte;
        if (!code || !PR.cartes[code]) { saute(c.id + ' : pas de carte unique (' + (c.autres_cartes || []).join(' ; ').slice(0, 80) + ')'); return; }
        const A = c.animal || {}, txt = JSON.stringify((c.chemin || []).concat(A.signes || []));
        const cat = /veau/i.test(A.categorie) ? 'veau' : /g[ée]nisse/i.test(A.categorie) ? 'genisse' : 'vache';
        const rp = A.recoit_propylene_robot, mB = /BHB (\d+(?:,\d+)?)/.exec(txt);
        const animal = {numero: A.numero, categorie: cat, poids_kg: A.poids_kg, poids_source: 'pese', gestante: typeof A.gestante === 'boolean' ? A.gestante : null,
          gestation_j: typeof A.jours_gestation === 'number' ? A.jours_gestation : null, age_j: typeof A.age_jours === 'number' ? A.age_jours : null,
          propylene_robot: rp === true || /^oui/i.test(String(rp)) ? true : rp === false || /^non/i.test(String(rp)) ? false : null, au_robot: A.au_robot === true};
        const etat = {bhb: mB ? S6.outils.num(mB[1]) : null, couchee: A.couchee === true, diarrhee_depuis_h: typeof A.duree_diarrhee_h === 'number' ? A.duree_diarrhee_h : null};
        const cx = ctx(animal, {etat, utilisateur: KEVIN, maintenant: DEBUT});
        const bloques = (c.produits || []).filter(p => p.bloque && p.produit_id).map(p => p.produit_id);
        // doses : toutes les lignes des produits non bloqués (2e choix compris), conditions de l'animal appliquées
        const toutes = (PR.cartes[code].lignes || []).filter(l => bloques.indexOf(l.produit) < 0).map(l => l.id);
        const PT = D.prescrire(PR, code, cx, {debut: DEBUT, lignes: toutes});
        const doses = [];
        (c.produits || []).forEach(p => {
          if (p.bloque || !p.produit_id || typeof p.dose_valeur !== 'number') return;
          const ls = PT.lignes.filter(l => l.produit === p.produit_id && (l.etat === 'ok' || l.etat === 'reserve'));
          if (!ls.length) return;
          const attendu = p.dose_valeur;
          const bon = ls.some(l => l.quantite === attendu || l.dose_ml === attendu);
          const pts = p.nb_points === null || p.nb_points === undefined || ls.some(l => l.points.n === p.nb_points);
          doses.push((bon && pts ? '' : '≠ ') + p.produit_id + ' ' + p.dose_valeur + (bon && pts ? '' : ' (appli : ' + ls.map(l => l.dose_texte + ' ' + l.points.texte).join(' / ') + ')'));
        });
        // délais : les lignes retenues par défaut, moins les produits bloqués (l'écran les retire après S6.controles)
        const P0 = D.prescrire(PR, code, cx, {debut: DEBUT});
        const garde = P0.lignes.filter(l => l.etat !== 'hors_condition' && bloques.indexOf(l.produit) < 0).map(l => l.ligne);
        const P = garde.length ? D.prescrire(PR, code, cx, {debut: DEBUT, lignes: garde}) : P0;
        const comparer = (sorte, att) => {
          const f = P.fin[sorte], fin = att && instant(att.fin);
          if (!att) return true;
          if (!fin) return !f || f.h === 0 || !(f.prevue || f.au_moins);                  // l'oracle n'a pas de date : l'appli non plus
          const d = f && D.lireDate(f.prevue || f.au_moins);
          return !!d && d.getTime() === fin.getTime() && (att.complet !== false || f.type === 'a_completer' || !f.definitive);
        };
        const okL = comparer('lait', c.delai_lait), okV = comparer('viande', c.delai_viande);
        const okD = doses.every(x => x.indexOf('≠') !== 0);
        ok(okD && okL && okV, c.id + ' (' + code + ') : doses ' + (doses.length ? doses.join(', ') : '—') + ' ; lait ' + (P.fin.lait ? (P.fin.lait.prevue || P.fin.lait.au_moins || P.fin.lait.texte) : '—') +
          (okL ? '' : ' ≠ ' + (c.delai_lait || {}).fin) + ' ; viande ' + (P.fin.viande ? (P.fin.viande.prevue || P.fin.viande.au_moins || P.fin.viande.texte) : '—') + (okV ? '' : ' ≠ ' + (c.delai_viande || {}).fin));
      });
    }
  }
}
console.log(`sante6_doses_test : ${nOk} OK, ${nKo} ECHEC, ${nSkip} sauté`);
process.exit(nKo ? 1 : 0);
