/* Le pont du recalcul (modules/recalcul.js) sur le moteur de chargement. Ration INVENTÉE, 10 000 kg, 200 vaches, 50 kg brut.
   node tests/recalcul_chargement_test.js   (DOUBLURE=/chemin.js : un morceau de moteur chargé en plus, pour un essai) */
'use strict';
const path = require('path');
require(path.join(__dirname, '..', 'calculs', 'moteur.js'));
if (process.env.DOUBLURE) require(path.resolve(process.env.DOUBLURE));
const M = globalThis.ARV_MOTEUR, R = require('../modules/recalcul.js');

let n = 0, ko = 0;
const vrai = (ok, quoi) => { n++; if (!ok) { ko++; console.log('ÉCHEC ' + quoi); } };
const egal = (a, b, quoi) => vrai(JSON.stringify(a) === JSON.stringify(b), `${quoi} : ${JSON.stringify(a)} au lieu de ${JSON.stringify(b)}`);
const net = s => String(s).replace(/[\u00a0\u202f]/g, ' ');
const INTERDITS = /appelle kevin|m[ée]langeuse suivante|\bdemain\b/i, vus = [];
if (typeof M.suivreChargement !== 'function') { console.log('ÉCHEC : le moteur n’a pas suivreChargement.'); process.exit(1); }

const NOMS = ['Foin inventé', 'Orge-farine inventée', 'Dual Soy inventé', 'Herbe inventée', 'Minéral inventé', 'Maïs silo 4 inventé', 'Maïs Plémy inventé'];
const KG = [400, 400, 400, 4000, 200, 3300, 1300], MS = [85, 88, 88, 30, 95, 35, 40];
const FOIN = 0, ORGE = 1, SOJA = 2, HERBE = 3, MIN = 4, BAS = 5, PLEMY = 6;
const tournee = (plus = {}) => ({plafond: 10000, plafondMax: 11000, lignes: NOMS.map((aliment, i) => Object.assign({code: 'A90' + (i + 1), aliment, cible: KG[i], ms: MS[i]}, plus[i]))});
const REGLAGES = {vaches: true, brutVache: 50, ecart: () => ({moins: 10, plus: 10})};

/* comme l'écran : cible montrée et transfert pris au calcul d'avant la pesée. net : kilos, '=' ou '+x' / '-x' sur la cible montrée */
function jouer(pesees, o = {}) {
  const t = o.t || tournee(), reg = Object.assign({}, REGLAGES, o.reg), ch = Object.assign({lignes: t.lignes.map(() => null)}, o.ch);
  let d = R.calculer(t, ch, reg);
  pesees.forEach(([i, v, raison]) => {
    const montre = d.cibles[i], kg = v === '=' ? montre : typeof v === 'string' ? montre + Number(v) : v;
    ch.lignes[i] = {net: kg, cible: montre, transfert: d.parRang[i].transfert, raison: raison || ''};
    d = R.calculer(t, ch, reg);
    vrai(d.ouvrir === false, 'ouvrir toujours false');
    d.avis.forEach(a => vus.push(a.texte));
    vrai((d.avis.length === 0) === (d.cle === ''), 'cle vide quand rien à dire : ' + d.cle);
  });
  return d;
}
const reste = d => d.cibles.map((x, i) => d.ch.lignes[i] ? '-' : x);
const textes = d => d.avis.map(a => net(a.texte));
function cas(titre, pesees, att, total, dits, o) {
  const d = jouer(pesees, o);
  if (att) egal(reste(d).filter(x => x !== '-'), att, titre + ' : reste');
  egal(d.total, total, titre + ' : total');
  if (dits) egal(textes(d), dits, titre + ' : phrases');
  return d;
}
const PLAN = (deja = []) => KG.filter((x, i) => !deja.includes(i));
const AV = [[FOIN, '='], [ORGE, '='], [SOJA, '='], [HERBE, '=']], TOUT = AV.concat([[MIN, '=']]);
let d;

/* le tableau du contrat (§ 8) */
cas('foin 385', [[FOIN, 385]], [385, 385, 3850, 190, 3175, 1250], 9620, []);
cas('foin 384', [[FOIN, 384]], [385, 385, 3840, 190, 3170, 1250], 9604, []);
cas('foin 351', [[FOIN, 351]], [350, 350, 3510, 175, 2895, 1140], 8771, []);
d = cas('foin 350', [[FOIN, 350]], PLAN([FOIN]), 10000, ['Foin inventé : il manque 50 kg.']);
egal(d.avis[0].rajout, {i: FOIN, kg: 50}, 'foin 350 : rajout');
egal(d.cibles[FOIN], 400, 'pesé : la cible montrée');
cas('foin 350, plus possible', [[FOIN, 350]], PLAN([FOIN]), 9950, ['Foin inventé : 50 kg en moins, 0,25 kg par vache.'], {ch: {nonCompletables: ['A901']}});
cas('foin 425', [[FOIN, 425]], PLAN([FOIN]), 10025, []);
cas('foin 426', [[FOIN, 426]], [425, 425, 4260, 210, 3515, 1385], 10646, []);
d = cas('foin 450', [[FOIN, 450]], [440, 440, 4395, 215, 3625, 1430], 10995);
egal(textes(d), ['Foin inventé : 10 kg de trop, 0,05 kg par vache.', '11 000 kg au plus : le reste monte moins.'], 'foin 450 : phrases');
cas('orge, foin 385', [[ORGE, '='], [FOIN, 385]], [395, 3925, 195, 3240, 1275], 9815, []);
cas('orge, foin 351', [[ORGE, '='], [FOIN, 351]], [375, 3755, 185, 3100, 1220], 9386, []);
cas('orge, foin 350', [[ORGE, '='], [FOIN, 350]], PLAN([ORGE, FOIN]), 10000, ['Foin inventé : il manque 50 kg.']);
cas('orge, foin 425', [[ORGE, '='], [FOIN, 425]], PLAN([ORGE, FOIN]), 10025, []);
cas('orge, foin 426', [[ORGE, '='], [FOIN, 426]], [415, 4130, 205, 3405, 1340], 10321, ['Foin inventé : 13 kg de trop, 0,06 kg par vache.']);
cas('orge, foin 450', [[ORGE, '='], [FOIN, 450]], [425, 4250, 210, 3505, 1380], 10620, ['Foin inventé : 25 kg de trop, 0,12 kg par vache.']);
cas('minéral 204', AV.concat([[MIN, 204]]), [3300, 1300], 10004, []);
d = cas('minéral 205', AV.concat([[MIN, 205]]), [3300, 1300], 10005, ['Minéral inventé : 5 kg de trop. N’en rajoute pas.']);
vrai(d.mineral && d.avis[0].n === 'b', 'minéral en trop : rouge');
cas('minéral 180', AV.concat([[MIN, 180]]), [3300, 1300], 9980, []);
cas('minéral 179', AV.concat([[MIN, 179]]), [3300, 1300], 9979, ['Minéral inventé : 21 kg en moins, 0,11 kg par vache.']);
d = cas('minéral juste, silo 4 + 300', TOUT.concat([[BAS, 3600]]), [1345], 10345);
vrai(!/min[ée]ral/i.test(textes(d).join(' ')) && !d.mineral, 'minéral chargé juste : aucun mot ' + textes(d));
cas('silo 4 3150', TOUT.concat([[BAS, 3150]]), [1275], 9825, []);
cas('silo 4 3145', TOUT.concat([[BAS, 3145]]), [1300], 10000, ['Maïs silo 4 inventé : il manque 155 kg.']);
cas('silo 4 3450', TOUT.concat([[BAS, 3450]]), [1300], 10150, []);
cas('silo 4 3455', TOUT.concat([[BAS, 3455]]), [1325], 10180, ['Maïs silo 4 inventé : 95 kg de trop, 0,47 kg par vache.']);
d = cas('herbe 5000', [[FOIN, '='], [ORGE, '='], [SOJA, '='], [HERBE, 5000]], [200, 3300, 1300], 11000);
egal(textes(d)[0], 'Herbe inventée : 1 000 kg de trop, 4,55 kg par vache.', 'herbe 5000');
cas('herbe 5500', [[FOIN, '='], [ORGE, '='], [SOJA, '='], [HERBE, 5500]], [175, 2955, 1165], 10995);
cas('ordre changé', [[FOIN, '='], [HERBE, 4090], [MIN, '='], [ORGE, '='], [SOJA, '=']], [3300, 1300], 10090, []);
const LIM = max => tournee({5: {compensePar: 'A907'}, 6: {maxBrut: max, compensePar: 'A906'}});
const stock = {ch: {stocks: {A906: 2000}}};
cas('silo 4 : 2000', AV, [200, 2000, 2440], 9840, null, Object.assign({t: tournee({5: {compensePar: 'A907'}})}, stock));
cas('silo 4 : 2000, Plémy 7', AV, [200, 2000, 1200], 8600, null, Object.assign({t: LIM(7)}, stock));
cas('Plémy 6, foin juste', [[FOIN, '=']], [400, 400, 4000, 200, 3430, 1185], 10015, null, {t: LIM(6)});
d = cas('Plémy 6, silo 4 et foin', [[BAS, '='], [FOIN, '=']], [400, 400, 4000, 200, 1185], 9885, null, {t: LIM(6)});
vrai(textes(d).some(x => /Plémy inventé : 115 kg en moins/.test(x)), 'Plémy : manque dit ' + textes(d));
cas('foin pas chargé', [[FOIN, 0, 'pas chargé']], PLAN([FOIN]), 9600, ['Foin inventé : 400 kg en moins, 2,08 kg par vache.']);
cas('tout juste', [0, 1, 2, 3, 4, 5, 6].map(i => [i, '=']), [], 10000, []);

/* règle 6 : « pas plus de » se compte sur la cible montrée au moment de charger le minéral (ici 215, recalculée), pas sur le plan */
d = jouer([[FOIN, 450], [MIN, 219]]);
vrai(!d.mineral, 'minéral 219 pour 215 montrés : rien ' + textes(d));
vrai(jouer([[FOIN, 450], [MIN, 220]]).mineral, 'minéral 220 pour 215 montrés : rouge');

/* contrat § 10 : « ne pas baisser le reste quand l'écart est accepté » */
const NON = {ch: {regles: {baisseDansEcart: false}}};
cas('sans baisse, foin 385', [[FOIN, 385]], PLAN([FOIN]), 9985, [], NON);
cas('sans baisse, foin 384', [[FOIN, 384]], [385, 385, 3840, 190, 3170, 1250], 9604, [], NON);
cas('sans baisse, orge puis foin 385', [[ORGE, '='], [FOIN, 385]], PLAN([ORGE, FOIN]), 9985, [], NON);

/* sans kg bruts par vache : rien « par vache » */
d = jouer([[ORGE, '='], [FOIN, 450]], {reg: {brutVache: undefined}});
egal(textes(d), ['Foin inventé : 25 kg de trop.'], 'sans brutVache');
/* chargement commencé en 0.7.0 : pas de transfert, « déjà vu » rempli */
d = R.calculer(tournee(), {lignes: [{net: 400, cible: 400}, null, null, null, null, null, null], recalculVu: 'x:y:1'}, REGLAGES);
vrai(d && d.total === 10000 && !d.avis.length && !d.ouvrir, 'chargement 0.7.0');
/* additif d'un lot : sa dose, pas de ligne du moteur */
const ta = tournee(); ta.lignes.push({code: 'A999', aliment: 'Additif inventé', cible: 5, lot: 'BOX'});
d = R.calculer(ta, {lignes: []}, REGLAGES);
vrai(d.cibles[7] === 5 && d.parRang[7] === null && d.total === 10005, 'additif d’un lot');
/* le même aliment deux fois : une ligne par rang */
const t2 = tournee(); t2.lignes[1] = Object.assign({}, t2.lignes[0]);
d = jouer([[0, 350]], {t: t2});
vrai(d.parRang[0].complement && !d.parRang[1].complement && d.cibles[1] === 400 && d.avis[0].rajout.i === 0, 'aliment en double : ' + textes(d));
/* aliment sans règle : l'écart donné par l'écran */
const tp = tournee({0: {aliment: 'Kaolin inventé'}});
egal(textes(jouer([[FOIN, 408]], {t: tp})), [], 'sans règle, + 8 kg pour 10 permis');
egal(jouer([[FOIN, 408]], {t: tp}).total, 10008, 'sans règle, dans l’écart : le plan ne monte pas');
egal(jouer([[FOIN, 430]], {t: tp}).total, 10755, 'sans règle, hors écart : le reste monte');

/* moteur sans le morceau « chargement » */
const garde = M.suivreChargement; delete M.suivreChargement;
egal(R.calculer(tournee(), {lignes: []}, REGLAGES), null, 'moteur ancien');
M.suivreChargement = garde;
vrai(vus.length > 10 && !vus.some(x => INTERDITS.test(x)), 'aucun mot interdit');

console.log(`${n - ko} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
