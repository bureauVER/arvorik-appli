/* Refonte rations, lot 1 – test d'acceptation du moteur. Usage : node tests/moteur_test.js
   Écrit à partir du contrat, sans lire le code du moteur. Rations INVENTÉES (tests/donnees/moteur_attendus.json).
   1) les cas du contrat  2) les cas limites  3) les fichiers générés sont à jour
   4) apps-script/Moteur.gs rend la même chose que calculs/moteur.js (chaque appel est fait des deux côtés).
   MOTEUR_ATTENDUS=<fichier> : joue en plus ce fichier (même forme), gardé hors du dépôt. */
'use strict';
process.env.TZ = 'Europe/Paris';   // le changement d'heure ne doit rien décaler
const path = require('path'), assert = require('assert'), {execFileSync} = require('child_process');
const F = require('./faux_google');
const RACINE = path.join(__dirname, '..');

let ok = 0, ko = 0;
function test(nom, f) {
  try { f(); ok++; } catch (e) { ko++; console.log('ECHEC ' + nom + ' → ' + String(e.message).split('\n').slice(0, 6).join(' | ')); }
}
function fin() { console.log(ok + ' OK, ' + ko + ' échec(s)'); process.exit(ko ? 1 : 0); }

let M, g;
test('calculs/moteur.js se charge', () => { M = require(path.join(RACINE, 'calculs/moteur.js')); assert.strictEqual(typeof M.taille, 'function'); });
test('apps-script/Moteur.gs se charge', () => {
  g = F.creer().charger(['apps-script/Moteur.gs']);
  assert.strictEqual(g.executer('typeof ARV_MOTEUR.prepaVitalac'), 'function');
});
if (ko) fin();

const copie = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const json = v => v === undefined ? 'null' : JSON.stringify(v);
const AVEC_R = ['taille', 'jusqua', 'inverse', 'recalculer'];
/* aucun NaN ni Infini dans un résultat (JSON les cacherait en null) */
function finis(v, p) {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), p + ' = ' + v);
  else if (v && typeof v === 'object') Object.keys(v).forEach(k => finis(v[k], p + '.' + k));
}
/* appel(fonction, …arguments) : Node ET Apps Script, mêmes résultats, entrées pas modifiées, jamais d'exception */
function appel(fonction, ...args) {
  assert.strictEqual(typeof M[fonction], 'function', fonction + ' absente');
  const a = copie(args), r = M[fonction](...a);
  assert.deepStrictEqual(a, args, fonction + ' a modifié ses entrées');
  finis(r, fonction);
  const gs = g.executer(`JSON.stringify(ARV_MOTEUR.${fonction}.apply(null, ${JSON.stringify(args)}))`);
  assert.deepStrictEqual(gs === undefined ? null : JSON.parse(gs), JSON.parse(json(r)), fonction + ' : Moteur.gs diffère de moteur.js');
  return r;
}
/* les fonctions M1 à M4 reçoivent le résultat de rationDuJour */
const avec = (fonction, ration, entree) => appel(fonction, copie(appel('rationDuJour', ration)), entree);

/* ---------- comparaison d'un attendu (reprise de outils-arch/jouer.js) : 0,01 ; 1 minute ; codes des alertes ---------- */
const minutes = t => Date.parse(t + ':00Z') / 6e4;
function ecart(o, e, p) {
  if (e === null) return o === null || o === undefined ? '' : p + ' : attendu null, reçu ' + o;
  if (typeof e === 'number') return typeof o === 'number' && Math.abs(o - e) <= 0.01 ? '' : p + ' : attendu ' + e + ', reçu ' + o;
  if (Array.isArray(e)) {
    if (!Array.isArray(o)) return p + ' : liste attendue, reçu ' + o;
    if (p.endsWith('.alertes')) { o = o.map(x => x && x.code || x); if (json(o) !== json(e)) return p + ' : attendu ' + json(e) + ', reçu ' + json(o); }
    if (o.length !== e.length) return p + ' : longueur attendue ' + e.length + ', reçue ' + o.length;
    for (let i = 0; i < e.length; i++) { const r = ecart(o[i], e[i], p + '[' + i + ']'); if (r) return r; }
    return '';
  }
  if (typeof e === 'object') {
    if (!o) return p + ' absent';
    for (const k of Object.keys(e)) { const r = ecart(o[k], e[k], p + '.' + k); if (r) return r; }
    return '';
  }
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(e)) return typeof o === 'string' && Math.abs(minutes(o) - minutes(e)) <= 1 ? '' : p + ' : attendu ' + e + ', reçu ' + o;
  return o === e ? '' : p + ' : attendu ' + e + ', reçu ' + o;
}
const attendu = (r, e) => { const m = ecart(r, e, 'sortie'); assert.ok(!m, m); };

function jouer(fichier, nombreMin) {
  let J;
  test('lire ' + path.basename(fichier), () => { J = require(path.resolve(fichier)); assert.ok(J.cas.length >= nombreMin, J.cas.length + ' cas seulement'); });
  if (!J) return;
  J.cas.forEach(c => test(c.nom, () => {
    const ration = c.ration === 'RATION' ? J.RATION : c.ration, e = c.entree;
    const r = c.fonction === 'rationDuJour' ? appel(c.fonction, ration)
      : c.fonction === 'modeDuLot' ? appel(c.fonction, e.lignes, e.box, e.date)
        : AVEC_R.includes(c.fonction) ? avec(c.fonction, ration, e) : appel(c.fonction, e);
    attendu(r, c.sortie);
  }));
}

/* ---------- 1. les cas du contrat ---------- */
const INVENTES = path.join(__dirname, 'donnees', 'moteur_attendus.json');
jouer(INVENTES, 41);

/* ---------- 2. cas limites ---------- */
const J = require(INVENTES), RATION = J.RATION;
const PLAFONDS = {prevu: 10000, max: 11000};
const CIBLES = {A901: 500, A902: 400, A903: 200, A904: 4000, A905: 400, A906: 3200, A907: 1300};
const RECETTE = {rationVL: 20, paille: 4, zeo: 1.5};
const J1 = {vaches: 150, margePct: 3, nordH: 3, sudH: 1, releve: '2027-03-10T10:00', distribution: '2027-03-10T10:00', cible: '2027-03-11T15:00', plafonds: PLAFONDS};
const I1 = {kg: 8000, vaches: 150, margePct: 3, resteKg: 625, distribution: '2027-03-10T10:00'};
const P1 = {vaches: 12, jours: 1, recette: RECETTE};
const rec = pesees => ({cibles: CIBLES, plafondMax: 11000, seuilPct: 3, pesees});
/* refus propre : {ok:false, code, message en français} ; codes : ceux permis, s'ils sont donnés */
function refus(r, ...codes) {
  assert.strictEqual(r && r.ok, false, 'devait refuser, a rendu ' + json(r).slice(0, 160));
  assert.ok(typeof r.code === 'string' && r.code, 'code absent');
  assert.ok(typeof r.message === 'string' && r.message, 'message absent');
  if (codes.length) assert.ok(codes.includes(r.code), 'code ' + r.code + ' au lieu de ' + codes.join(' ou '));
}
/* le total est la somme des lignes (les petites s'arrondissent à 0,5 kg), à 2,5 kg au plus du poids voulu */
function pres(r, kg) {
  assert.strictEqual(r.ok, true, json(r).slice(0, 160));
  assert.ok(Math.abs(r.total - kg) <= 2.5, 'total ' + r.total + ' pour ' + kg);
  assert.ok(Math.abs(r.lignes.reduce((s, l) => s + l.kg, 0) - r.total) <= 1e-6, 'total différent de la somme des lignes');
}
/* deux saisies qui doivent donner exactement la même chose (et pas un refus) */
function pareil(a, b) { assert.notStrictEqual(b.ok, false, 'référence refusée : ' + json(b)); assert.deepStrictEqual(a, b); }
const texte = (l, i) => ({...l, kgMS: String(l.kgMS).replace('.', ','), ms: String(l.ms).replace('.', ',') + (i ? '' : ' ')});

test('texte : ration tapée « 5,6 » et « 35 »', () => pareil(appel('rationDuJour', RATION.map(texte)), appel('rationDuJour', RATION)));
test('texte : MS « 33,8 »', () => {
  const avecMs = ms => RATION.map(l => l.code === 'A906' ? {...l, ms} : l);
  pareil(appel('rationDuJour', avecMs('33,8')), appel('rationDuJour', avecMs(33.8)));
});
['1 125', '1\u00a0125', '1\u202f125'].forEach((t, i) => {
  const nom = ['espace', 'espace insécable', 'espace fine'][i];
  test('texte : total « 1 125 » (' + nom + ')', () => pareil(avec('taille', RATION, {totalKg: t, plafonds: PLAFONDS}), avec('taille', RATION, {totalKg: 1125, plafonds: PLAFONDS})));
});
test('texte : total « 1 125 » donne 1 125 kg (à l\'arrondi près)', () => pres(avec('taille', RATION, {totalKg: '1 125', plafonds: PLAFONDS}), 1125));
test('texte : pesées « 1 125 » et « 33,8 »', () => pareil(
  avec('recalculer', RATION, rec([{code: 'A904', kg: '1 125'}, {code: 'A901', kg: '33,8'}])),
  avec('recalculer', RATION, rec([{code: 'A904', kg: 1125}, {code: 'A901', kg: 33.8}]))));
test('texte : M3 « 1 125 » kg', () => pareil(avec('inverse', RATION, {...I1, kg: '1 125'}), avec('inverse', RATION, {...I1, kg: 1125})));
test('texte : M2 reste « 1,5 » h', () => pareil(avec('jusqua', RATION, {...J1, nordH: '1,5'}), avec('jusqua', RATION, {...J1, nordH: 1.5})));
test('texte : prépa « 12 » vaches, « 1,5 » jour', () => pareil(appel('prepaVitalac', {...P1, vaches: '12', jours: '1,5'}), appel('prepaVitalac', {...P1, jours: 1.5})));

test('vide : total M1', () => { refus(avec('taille', RATION, {totalKg: '', plafonds: PLAFONDS})); refus(avec('taille', RATION, {plafonds: PLAFONDS})); });
test('illisible : total M1 « abc »', () => refus(avec('taille', RATION, {totalKg: 'abc', plafonds: PLAFONDS})));
test('vide : reste nord M2', () => refus(avec('jusqua', RATION, {...J1, nordH: ''})));
test('négatif : reste sud M2', () => refus(avec('jusqua', RATION, {...J1, sudH: -1})));
test('vide : vaches M2', () => refus(avec('jusqua', RATION, {...J1, vaches: ''})));
test('vide : kg M3', () => refus(avec('inverse', RATION, {...I1, kg: ''})));
test('vide : vaches prépa', () => refus(appel('prepaVitalac', {...P1, vaches: ''}), 'VACHES'));
test('vide : jours prépa', () => refus(appel('prepaVitalac', {...P1, jours: ''}), 'JOURS'));
test('négatif : vaches prépa', () => refus(appel('prepaVitalac', {...P1, vaches: -1}), 'VACHES'));
test('vide : recette prépa', () => { refus(appel('prepaVitalac', {vaches: 12, jours: 1}), 'RECETTE'); refus(appel('prepaVitalac', {...P1, recette: {rationVL: 20, paille: 4}}), 'RECETTE'); });
test('vide : kg d\'une pesée M4 (refus, ou pesée comptée pour rien)', () => {
  const r = avec('recalculer', RATION, rec([{code: 'A901', kg: ''}]));
  if (r.ok === false) refus(r); else attendu(r, {ok: true, k: 1, chargeKg: 0, total: 10000});
});

test('ration vide', () => refus(appel('rationDuJour', []), 'RATION', 'MS'));
test('ration vide passée à M1', () => refus(avec('taille', [], {totalKg: 9000, plafonds: PLAFONDS})));
test('ration vide passée à M2, M3, M4', () => { refus(avec('jusqua', [], J1)); refus(avec('inverse', [], I1)); refus(avec('recalculer', [], rec([]))); });
const change = (champ, v) => RATION.map(l => l.code === 'A904' ? {...l, [champ]: v} : l);
test('MS à 0', () => refus(appel('rationDuJour', change('ms', 0)), 'MS'));
test('MS à « 0 »', () => refus(appel('rationDuJour', change('ms', '0')), 'MS'));
test('MS vide', () => refus(appel('rationDuJour', change('ms', '')), 'MS'));
test('kg MS illisible', () => refus(appel('rationDuJour', change('kgMS', 'abc')), 'RATION', 'MS'));

test('0 vache : prépa = 0 kg', () => attendu(appel('prepaVitalac', {...P1, vaches: 0}), {ok: true, rationKg: 0, pailleKg: 0, zeoKg: 0, total: 0}));
test('0 vache : M2 refuse', () => refus(avec('jusqua', RATION, {...J1, vaches: 0})));
test('0 vache : M3 ne donne pas d\'heure de fin', () => {
  const r = avec('inverse', RATION, {...I1, vaches: 0});
  if (r.ok === false) refus(r); else assert.ok(!r.fin, 'fin = ' + r.fin);
});
test('0 vache : M1 donne les kilos, sans heure de fin', () => {
  const r = avec('taille', RATION, {totalKg: 9000, conso: {vaches: 0, margePct: 3, distribution: '2027-03-10T10:00'}, plafonds: PLAFONDS});
  if (r.ok === false) refus(r); else { assert.strictEqual(r.total, 9000); assert.ok(!r.fin, 'fin = ' + r.fin); }
});

const HAUT = {prevu: 11500, max: 11000};
test('plafond prévu au-dessus du max : M1 à 11 200 refusé', () => refus(avec('taille', RATION, {totalKg: 11200, plafonds: HAUT}), 'PLAFOND_MAX'));
test('plafond prévu au-dessus du max : M1 à 10 900 accepté', () => attendu(avec('taille', RATION, {totalKg: 10900, plafonds: HAUT}), {ok: true, total: 10900}));
test('plafond prévu au-dessus du max : M2 ne dépasse jamais 11 000', () => {
  const r = avec('jusqua', RATION, {...J1, vaches: 250, plafonds: HAUT});
  if (r.ok === false) refus(r); else assert.ok(r.total <= 11000, 'total = ' + r.total);
});
test('poserLignes ne dépasse pas le plafond', () => {
  const R = appel('rationDuJour', RATION);
  [[1234, 1235], [11000, 11000], [11003, 11000]].forEach(([kg, t]) => {
    const r = appel('poserLignes', copie(R), kg, 11000);
    assert.strictEqual(r.total, t, kg + ' kg → ' + r.total);
    assert.strictEqual(r.lignes.reduce((s, l) => s + l.kg, 0), r.total, 'somme des lignes');
    assert.strictEqual(r.lignes[r.lignes.length - 1].cumul, r.total, 'dernier cumul');
  });
});

/* M4 : un aliment pesé repassé sous les 3 % devient fixe, puis on RECALCULE (contrat, étape 3).
   10 900 kg : (10 900 − 264) ÷ 9 800 → le foin (530) ne manque plus que de 2,3 % → (10 900 − 794) ÷ 9 300 = 1,0867 */
test('M4 : après un aliment devenu fixe, on recalcule', () => {
  const r = avec('recalculer', RATION, {...rec([{code: 'A901', kg: 530}, {code: 'A902', kg: 420}, {code: 'A903', kg: 264}]), plafondMax: 10900});
  attendu(r, {ok: true, k: 1.32, kApplique: 1.0867, total: 10898.5});
  attendu(r.lignes[0], {code: 'A901', cibleNouvelle: 530, aCharger: 0, etat: 'negligeable'});
  attendu(r.lignes[1], {code: 'A902', cibleNouvelle: 434.6667, aCharger: 14.5, complement: true});
});

/* M7 : chaque poids est arrondi comme partout (5 kg à partir de 100, sinon 0,5) – 7 vaches, 1 jour puis 1,5 */
test('M7 : poids arrondis', () => {
  const recette = {rationVL: 19, paille: 4, zeo: 1.5};
  attendu(appel('prepaVitalac', {vaches: 7, jours: 1, recette}), {ok: true, rationKg: 135, pailleKg: 28, zeoKg: 10.5, total: 173.5});
  attendu(appel('prepaVitalac', {vaches: 7, jours: 1.5, recette}), {ok: true, rationKg: 200, pailleKg: 42, zeoKg: 16, total: 258});
});

/* la marge de 3 % sert à prévoir, jamais à changer des heures en kg */
test('heures → kg sans marge, prévision avec 3 %', () => {
  const R = appel('rationDuJour', RATION);
  assert.ok(Math.abs(appel('kgHeure', copie(R), 150) - 312.5) <= 0.01);
  assert.ok(Math.abs(appel('consoHeure', copie(R), {vaches: 150}) - 321.875) <= 0.01);
});
test('arrondi', () => [[99.7, 99.5], [99.8, 100], [102.5, 105], [25.5, 25.5], [0.2, 0]].forEach(([a, b]) => assert.strictEqual(appel('arrondi', a), b, a + ' → ' + appel('arrondi', a))));

/* passage de minuit, de fin de mois, d'année, et changement d'heure (heure de la ferme, sans décalage) */
const soir = (releve, distribution, cible) => avec('jusqua', RATION, {...J1, releve, distribution, cible});
test('M2 : relevé à 23 h, distribution à minuit le mois suivant', () => {
  const r = soir('2027-01-31T23:00', '2027-02-01T00:00', '2027-02-01T15:00');
  attendu(r, {ok: true, resteEstimeKg: 625, resteDistributionKg: 312.5, besoinKg: 4515.625, fin: '2027-02-01T15:00'}); pres(r, 4515);
});
test('M2 : de la veille au lendemain, à cheval sur deux années', () => {
  const r = soir('2027-12-31T23:00', '2027-12-31T23:00', '2028-01-01T15:00');
  attendu(r, {ok: true, resteDistributionKg: 625, besoinKg: 4525, fin: '2028-01-01T15:00'}); pres(r, 4525);
});
test('M1 : fin le 1er du mois suivant', () => attendu(avec('taille', RATION, {totalKg: 9000, prepaKg: 300, conso: {vaches: 180, margePct: 3, distribution: '2027-02-28T22:00'}, plafonds: PLAFONDS}), {ok: true, fin: '2027-03-01T20:31'}));
test('M1 : 29 février', () => attendu(avec('taille', RATION, {totalKg: 9000, prepaKg: 300, conso: {vaches: 180, margePct: 3, distribution: '2028-02-28T22:00'}, plafonds: PLAFONDS}), {ok: true, fin: '2028-02-29T20:31'}));
test('M3 : fin l\'année suivante', () => attendu(avec('inverse', RATION, {...I1, distribution: '2027-12-31T20:00'}), {ok: true, fin: '2028-01-01T22:48'}));
test('M7 : ½ jour depuis le 31 au soir', () => attendu(appel('prepaVitalac', {...P1, jours: 0.5, depuis: '2027-01-31T18:00'}), {ok: true, jusqua: '2027-02-01T06:00'}));
test('M7 : 2 jours à cheval sur deux années', () => attendu(appel('prepaVitalac', {...P1, jours: 2, depuis: '2027-12-31T18:00'}), {ok: true, jusqua: '2028-01-02T18:00'}));
test('M7 : nuit du changement d\'heure', () => attendu(appel('prepaVitalac', {...P1, depuis: '2027-03-27T18:00'}), {ok: true, jusqua: '2027-03-28T18:00'}));
test('M7 inverse : fin de mois', () => attendu(appel('prepaInverse', {vaches: 12, kgRation: 350, recette: RECETTE, depuis: '2027-03-31T20:00'}), {ok: true, jusqua: '2027-04-02T07:00'}));
test('mode du box : minuit à la fin du mois', () => {
  const l = [{box: 'box3', mode: 'maguelo', du: '2027-01-01'}, {box: 'box3', mode: 'vl', du: '2027-02-01'}];
  attendu(appel('modeDuLot', l, 'box3', '2027-01-31T23:59'), {mode: 'maguelo', du: '2027-01-01'});
  attendu(appel('modeDuLot', l, 'box3', '2027-02-01T00:00'), {mode: 'vl', du: '2027-02-01'});
});
test('mode du box : même date, la dernière ligne écrite gagne', () => attendu(appel('modeDuLot',
  [{box: 'box3', mode: 'vl', du: '2027-02-01'}, {box: 'box3', mode: 'arret', du: '2027-02-01'}], 'box3', '2027-02-02'), {mode: 'arret', source: 'base'}));

/* ---------- APPLI-18, tâche 10 : un seul chiffre des kg par heure, dans les deux sens ---------- */
const R50 = [{code: 'X1', nom: 'Ration inventée', kgMS: 20, ms: 40}];   // 50 kg bruts par vache, 40 % de MS
const R10 = copie(require(path.join(RACINE, 'calculs/moteur.js')).rationDuJour(R50));
test('kgHeure avec un appétit mesuré : appétit ÷ % de MS × vaches ÷ 24 ; sans : la ration', () => {
  assert.strictEqual(appel('kgHeure', R10, 96), 200);
  assert.strictEqual(appel('kgHeure', R10, 96, ''), 200);
  assert.ok(Math.abs(appel('kgHeure', R10, 96, 22) - 220) < 1e-9);
  assert.strictEqual(appel('kgHeure', R10, 96, -1), null);
});
/* mêmes entrées avant et après : « avant » = le reste à l'auge compté avec la ration (200 kg/h), la consommation avec l'appétit */
const M10 = {vaches: 96, nordH: 3, sudH: 3, releve: '2027-03-08T06:00', distribution: '2027-03-08T10:00', cible: '2027-03-09T10:00', margePct: 3, plafonds: {prevu: 20000, max: 20000}};
test('M2 : sans appétit mesuré, rien ne change', () => {
  const r = appel('jusqua', R10, M10);
  assert.ok(Math.abs(r.resteEstimeKg - 600) < 1e-9 && Math.abs(r.besoinKg - 206 * 24) < 1e-6, String(r.besoinKg));
});
test('M2 avec un appétit + 10 % : les heures notées font des kilos avec le même chiffre', () => {
  const r = appel('jusqua', R10, {...M10, appetitKgMS: 22});
  assert.ok(Math.abs(r.resteEstimeKg - 660) < 1e-6, 'reste ' + r.resteEstimeKg);   // avant la tâche 10 : 600
});
test('M2 avant / après, auge encore pleine à la distribution : l\'écart de la mélangeuse', () => {
  const e = {...M10, nordH: 9, sudH: 9, appetitKgMS: 22}, r = appel('jusqua', R10, e);
  const avant = 220 * 1.03 * 24 - (9 * 200 - 200 * 4);              // 5 438 − 1 000 = 4 438 kg (rendu par le moteur d'avant la tâche 10)
  const apres = 220 * 1.03 * 24 - (9 * 220 - 220 * 4);              // 5 438 − 1 100 = 4 338 kg
  assert.ok(Math.abs(r.besoinKg - apres) < 1e-6, String(r.besoinKg));
  console.log('      mélangeuse, mêmes entrées : avant ' + Math.round(avant) + ' kg, après ' + Math.round(apres) + ' kg (' + ((apres / avant - 1) * 100).toFixed(1) + ' %)');
});
test('M2 : des heures notées aux kilos et retour, l\'heure où l\'auge est vide ne dépend pas de l\'appétit', () => {
  [18, 20, 23].forEach(app => {
    const r = appel('jusqua', R10, {...M10, nordH: 1.5, sudH: 1, distribution: M10.releve, appetitKgMS: app});
    assert.ok(Math.abs(r.resteDistributionKg / appel('kgHeure', R10, 96, app) - 1.25) < 1e-9);
  });
});

/* ---------- 3. les fichiers générés sont à jour ---------- */
test('node outils/moteur_gs.js --verifier', () => execFileSync(process.execPath, ['outils/moteur_gs.js', '--verifier'], {cwd: RACINE, stdio: 'pipe'}));

/* ---------- 5. les attendus gardés hors du dépôt ---------- */
if (process.env.MOTEUR_ATTENDUS) jouer(process.env.MOTEUR_ATTENDUS, 1);
fin();
