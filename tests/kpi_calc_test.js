/* v0.5.4 – Test Node du calcul des tuiles de l'« Accueil Arvorik » (modules/kpi.js, fonctions pures) :
   « Hier » + moyenne des 7 jours d'avant ; « Aujourd'hui » + 24 h + moyenne 7 jours ; flèche ; couleurs vert / orange / rouge
   selon le sens (hausse mauvaise, baisse mauvaise, les deux) et le type de seuil (écart en %, valeur) ; donnée trop vieille ;
   estimé ; moyenne glissante 7 jours des graphiques ; v0.5.5 : ration sur 3 jours, santé du mois, démo = serveur. Usage : node tests/kpi_calc_test.js */
'use strict';
global.window = {};
require('../modules/kpi.js');
const C = window.ARVORIK.modules.kpi._calc;
let nOk = 0, nKo = 0;
const ok = (c, m) => { if (c) nOk++; else nKo++; console.log((c ? 'OK   ' : 'ECHEC ') + m); };
const AUJ = '2026-12-07', J = k => C.dec(AUJ, k);
const defH = (o = {}) => ({id: 'egout_l', titre: 'Égout', groupe: 'Lait', unite: 'L/j', dec: 0, sens: 'haut', mode: 'hier', seuil: {type: 'pct', orange: 25, rouge: 50}, source: 'synthese', estimable: true, ...o});
const jours = (f, s = () => 'réel') => { const o = {}; for (let k = -16; k <= 0; k++) { const v = f(k); if (v !== null && v !== undefined) o[J(k)] = {s: s(k), v: {egout_l: v, x: v}}; } return o; };

/* hier : 100 la veille, 80 les 7 jours d'avant → +25 % : orange */
let D = {aujourdhui: AUJ, jours: jours(k => (k === -1 ? 100 : k < -1 ? 80 : null))};
let t = C.calcTuile(defH(), D);
ok(t.l1 === 'Hier · export du matin' && t.valeur === 100 && t.moy7 === 80 && Math.round(t.ecart) === 25 && t.fleche === '↑', 'hier : valeur, moyenne des 7 jours d\'avant, écart +25 %, flèche ↑');
ok(t.niveau === 'orange', 'hausse de 25 % sur un KPI « haut » (seuil orange 25) : orange');
t = C.calcTuile(defH({seuil: {type: 'pct', orange: 10, rouge: 20}}), D);
ok(t.niveau === 'rouge', 'même écart, seuil rouge à 20 % : rouge');
t = C.calcTuile(defH({sens: 'bas'}), D);
ok(t.niveau === 'vert', 'hausse sur un KPI « bas » (trop bas = mauvais) : vert');
D = {aujourdhui: AUJ, jours: jours(k => (k === -1 ? 50 : k < -1 ? 80 : null))};
t = C.calcTuile(defH({sens: 'bas'}), D);
ok(t.niveau === 'orange' && t.fleche === '↓', 'baisse de 37 % sur un KPI « bas » : orange (rouge à 50), flèche ↓');
t = C.calcTuile(defH({sens: 'deux', seuil: {type: 'pct', orange: 20, rouge: 35}}), D);
ok(t.niveau === 'rouge', 'KPI « deux sens », baisse de 37 % : rouge');
t = C.calcTuile(defH({sens: 'info'}), D);
ok(t.niveau === 'neutre', 'KPI « info » : pas de couleur');

/* aujourd'hui (saisie) : valeur du jour, hier, moyenne 7 j */
const defJ = {id: 'x', titre: 'Refus', unite: 'kg', dec: 0, sens: 'deux', mode: 'jour', seuil: {type: 'pct', orange: 30, rouge: 60}, source: 'appli'};
D = {aujourdhui: AUJ, jours: jours(k => (k === 0 ? 200 : k === -1 ? 150 : 100))};
t = C.calcTuile(defJ, D);
ok(t.l1 === 'Aujourd\'hui' && t.valeur === 200 && t.l2 === 'hier' && t.v2 === 150 && Math.round(t.moy7) === 107, 'aujourd\'hui : valeur du jour, hier, moyenne des 7 jours d\'avant (avec hier)');
ok(t.niveau === 'rouge', 'refus +87 % (seuil rouge 60) : rouge');
/* relevé : « il y a 24 h » pris dans le relevé de la veille */
const defR = {id: 'x', titre: 'Alertes rouges', unite: '', dec: 0, sens: 'haut', mode: 'jour', seuil: {type: 'abs', orange: 1, rouge: 3}, source: 'releve'};
D = {aujourdhui: AUJ, jours: jours(k => (k === 0 ? 2 : 0)), il24h: {heure: J(-1) + ' 11', v: {x: 5}}};
t = C.calcTuile(defR, D);
ok(t.l2 === 'il y a 24 h' && t.v2 === 5 && t.niveau === 'orange', 'alertes : 2 maintenant (orange dès 1, rouge à 3), 5 il y a 24 h');
D.jours[AUJ].v.x = 0; t = C.calcTuile(defR, D);
ok(t.niveau === 'vert', 'aucune alerte rouge : vert');
/* ration (abs, sens bas, rouge à 0) */
const defRa = {id: 'ration_8h', titre: 'Ration', unite: 'oui/non', dec: 0, sens: 'bas', mode: 'jour', seuil: {type: 'abs', orange: null, rouge: 0}, source: 'appli'};
const Dr = {aujourdhui: AUJ, jours: {}};
for (let k = -7; k <= 0; k++) Dr.jours[J(k)] = {s: '', v: {ration_8h: k === -3 ? 0 : 1}};
t = C.calcTuile(defRa, Dr);
ok(t.niveau === 'vert' && t.somme7 === 6 && t.n7 === 7, 'ration validée aujourd\'hui : vert ; 6 jours sur 7');
Dr.jours[AUJ].v.ration_8h = 0; t = C.calcTuile(defRa, Dr);
ok(t.niveau === 'rouge', 'ration pas validée à 8 h : rouge');
delete Dr.jours[AUJ].v.ration_8h; t = C.calcTuile(defRa, Dr);
ok(t.valeur === null && t.niveau === 'vide', 'avant 8 h, rien encore : tuile vide (pas de couleur)');

/* donnée vieille, peu d'historique, estimé */
D = {aujourdhui: AUJ, jours: jours(k => (k <= -6 ? 80 : null))};
t = C.calcTuile(defH(), D);
ok(t.vieux && t.niveau === 'neutre' && /pas de donnée depuis/.test(t.note) && t.l1.startsWith('Le ' + C.dec(AUJ, -6).slice(8, 10) + '/' + C.dec(AUJ, -6).slice(5, 7)), 'dernière donnée il y a 6 jours : grise, « pas de donnée depuis le … »');
D = {aujourdhui: AUJ, jours: jours(k => (k >= -3 && k <= -1 ? 80 : null))};
t = C.calcTuile(defH(), D);
ok(t.moy7 === null && t.niveau === 'neutre', 'moins de 4 jours d\'historique : pas de moyenne, pas de couleur');
D = {aujourdhui: AUJ, jours: jours(k => (k < 0 ? 80 : null), k => (k < -5 ? 'estimé' : 'réel'))};
ok(C.calcTuile(defH(), D).estime === false && C.calcTuile(defH(), {aujourdhui: AUJ, jours: jours(k => (k < 0 ? 80 : null), () => 'estimé')}).estime === true, 'tuile « estimé » seulement si le jour montré est estimé');
ok(C.calcTuile(defH({estimable: false}), {aujourdhui: AUJ, jours: jours(k => (k < 0 ? 80 : null), () => 'estimé')}).estime === false, 'KPI exact (lait total) : jamais « estimé »');
t = C.calcTuile(defH(), {aujourdhui: AUJ, jours: {}});
ok(t.valeur === null && t.niveau === 'vide', 'aucune donnée : tuile vide');
D = {aujourdhui: AUJ, jours: jours(k => (k === 0 ? 999 : k < 0 ? 80 : null))};
ok(C.calcTuile(defH(), D).valeur === 80, 'mode « hier » : une valeur du jour (pas finie) est ignorée');

/* moyenne glissante 7 jours */
const pts = [];
for (let k = -20; k <= -1; k++) if (k !== -10) pts.push([J(k), k + 30]);
const m = C.moyenne7(pts);
ok(m[0][1] === null && m[2][1] === null && m[3][1] === 11.5, 'moyenne 7 j : au moins 4 valeurs (4e jour = moyenne de 10..13)');
const i = pts.findIndex(p => p[0] === J(-5));
ok(Math.abs(m[i][1] - (25 + 24 + 23 + 22 + 21 + 19) / 6) < 1e-9, 'moyenne 7 j : un jour manquant est sauté (6 valeurs)');

/* v0.5.5 : ration = moyenne des 3 derniers jours, comparée aux 7 jours d'avant */
const defT = (o = {}) => ({id: 'x', titre: 'MS', groupe: 'Alimentation', unite: 'kg MS/j', dec: 1, sens: 'deux', mode: 'trois', seuil: {type: 'pct', orange: 5, rouge: 10}, source: 'ration', ...o});
D = {aujourdhui: AUJ, jours: jours(k => (k >= -3 && k <= -1 ? 22 + (k + 3) : k < -3 ? 24 : null))};
t = C.calcTuile(defT(), D);
ok(Math.abs(t.valeur - 23) < 1e-9 && /3 derniers jours/.test(t.l1) && t.moy7 === 24, 'ration : moyenne des 3 derniers jours (22, 23, 24 → 23), moyenne des 7 jours d\'avant = 24');
ok(t.niveau === 'vert' && Math.abs(t.ecart - (-100 / 24)) < 1e-9, 'ration : −4,2 % (seuil 5 %) : vert');
D = {aujourdhui: AUJ, jours: jours(k => (k <= -6 ? 24 : null))};
t = C.calcTuile(defT(), D);
ok(t.vieux && t.niveau === 'neutre' && /dernières données du/.test(t.note), 'ration : dernières données il y a 6 jours (ancienne mélangeuse) : grise, « dernières données du … »');

/* v0.5.5 : santé du mois (dernier mois complet, mois en cours, même mois l'an dernier, repère) */
const defM = (o = {}) => ({id: 'mammites_pct', titre: 'Mammites', groupe: 'Vaches', unite: '% des vaches', dec: 1, sens: 'haut', mode: 'mois', seuil: {type: 'abs', orange: 2, rouge: 3}, nb: 'mammites', nbTitre: 'cas', ...o});
const mois = {};
for (let k = 1; k <= 14; k++) mois[C.moisDec('2026-12', -k)] = {mammites_pct: 1.5, mammites: 3};
mois['2026-11'] = {mammites_pct: 2.4, mammites: 5}; mois['2026-12'] = {mammites_pct: 0.5, mammites: 1}; mois['2025-11'] = {mammites_pct: 1.0, mammites: 2};
t = C.calcTuile(defM(), {aujourdhui: AUJ, jours: {}, mois});
ok(t.mois && t.valeur === 2.4 && t.l1 === 'novembre' && t.nb === 5, 'santé du mois : dernier mois complet = novembre (2,4 %, 5 cas)');
ok(t.v2 === 0.5 && /décembre \(en cours\)/.test(t.l2) && t.nb2 === 1 && t.n1 === 1.0, 'santé du mois : décembre en cours (0,5 %, 1 cas), novembre 2025 = 1,0 %');
ok(t.niveau === 'orange', 'santé du mois : 2,4 % ≥ repère 2 % : orange (seuil en valeur du mois)');
mois['2026-11'] = {mammites_pct: 3.2, mammites: 7};
ok(C.calcTuile(defM(), {aujourdhui: AUJ, jours: {}, mois}).niveau === 'rouge', 'santé du mois : 3,2 % ≥ 3 % : rouge');
delete mois['2026-11'];
t = C.calcTuile(defM(), {aujourdhui: AUJ, jours: {}, mois});
ok(t.valeur === null && t.niveau === 'vide', 'santé du mois : pas de donnée pour le mois dernier : tuile vide');
ok(C.moisDec('2026-01', -1) === '2025-12' && C.moisDec('2025-12', 1) === '2026-01', 'mois : passage d\'année');

/* la démo suit le serveur (mêmes KPI, mêmes blocs, mêmes profils par défaut) */
{
  const fs = require('fs'), src = fs.readFileSync(__dirname + '/../apps-script/Kpi.gs', 'utf8');
  const a = src.indexOf('var KPI_DEFS'), b = src.indexOf('var KPI_SALARIES_DEFAUT'), m = {exports: {}};
  new Function('module', src.slice(a, b) + ';module.exports={KPI_DEFS,KPI_MOIS_DEFS,KPI_PROFILS_DEFAUT,KPI_PROFILS_PERSONNES_DEFAUT};')(m);
  const S = m.exports, Dm = window.ARVORIK.modules.kpi._demo;
  const cle = d => [d.id, d.bloc || 'sante', d.titre, d.groupe, d.unite, d.dec, d.sens, d.seuil.type, d.seuil.orange, d.seuil.rouge].join('|');
  const serv = S.KPI_DEFS.map(cle).concat(S.KPI_MOIS_DEFS.map(cle)), demo = Dm.DEMO_DEFS.map(cle);
  ok(JSON.stringify(serv) === JSON.stringify(demo), 'démo = serveur : mêmes ' + serv.length + ' KPI (blocs, titres, seuils)');
  /* refonte : textes de la ration (distribuée, jamais « ingérée ») recopiés dans la démo ; pas de vieux chiffre ni de 0 */
  const trouve = (l, id) => l.find(d => d.id === id);
  ok(['ms_vache', 'efficacite'].every(id => trouve(Dm.DEMO_DEFS, id).aide === trouve(S.KPI_DEFS, id).aide), 'démo = serveur : mêmes aides pour la MS distribuée et l\'efficacité');
  ok(trouve(Dm.DEMO_DEFS, 'ms_vache').titre === 'MS distribuée / vache', 'démo : titre « MS distribuée / vache »');
  ok(['ms_vache', 'efficacite', 'conc_total_vache', 'conc_total_100'].every(id => !/ing[ée]r|consomm/i.test(trouve(Dm.DEMO_DEFS, id).titre + ' ' + trouve(Dm.DEMO_DEFS, id).aide)),
    'démo : ni « ingérée » ni « consommé » pour ce qui est distribué');
  const ecran = fs.readFileSync(__dirname + '/../modules/kpi.js', 'utf8').replace(/\\'|\\u2019|’/g, "'");
  ok(ecran.includes('Pas affiché : il manque le robot ou une mélangeuse. Touche pour voir.'), 'écran : la phrase « Pas affiché : il manque le robot ou une mélangeuse. Touche pour voir. »');
  ok(/sans mélangeuse/.test(ecran), 'écran : « … jour sans mélangeuse » quand il y a des trous');
  ok(JSON.stringify(S.KPI_PROFILS_DEFAUT) === JSON.stringify(Dm.DEMO_PROFILS), 'démo = serveur : mêmes profils par défaut (vaches, mélangeuse, robots)');
  ok(JSON.stringify(S.KPI_PROFILS_PERSONNES_DEFAUT) === JSON.stringify(Dm.DEMO_PERSONNES) && Dm.DEMO_PERSONNES.Alexis.join('+') === 'melangeuse+robots', 'démo = serveur : Alexis = mélangeuse + robots');
}

console.log(`\n${nOk} OK, ${nKo} échec(s)`);
process.exit(nKo ? 1 : 0);
