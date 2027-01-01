/* v0.6.4 (Kevin, 25/12/2026) – LA RÈGLE DES 10 500 KG. Usage : node tests/regle_10500_test.js
   V2 (décisions 1, 2 et 16) : le téléphone recalcule maintenant par le moteur (recalcul.js) : voir la DERNIÈRE partie. Tout ce qui précède
   joue l'ancien calcul, qui ne sert plus que de SECOURS si recalcul.js ou le moteur manquent (il dit encore « Appelle Kevin »).
   Trop d'un aliment : on garde les proportions, le reste monte, 10 500 kg au plus ; petit écart ou manque : rien ne bouge.
   Cas a à e : mélangeuse du 22/12 (cahier des charges, test 3), chiffres attendus à 1 kg près. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const c = {localStorage: {getItem: () => null, setItem() {}, removeItem() {}}, console}; c.window = c; vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'modules', 'melangeuse.js'), 'utf8'), c, {filename: 'melangeuse.js'});
const M = c.ARVORIK.modules.melangeuse, s = M.reglagesDe(null);
let ok = 0;
const egal = (a, b, m) => { assert.strictEqual(a, b, m); ok++; }, vrai = (x, m) => { assert.ok(x, m); ok++; };
const proche = (a, b, m) => { assert.ok(Math.abs(a - b) <= 1, `${m} : ${a} au lieu de ${b}`); ok++; };

const NOMS = {foin: 'Foin broyé', orge: 'Orge-farine', mineral: 'Minéral', herbe: 'Herbe silo 2', soja: 'Dual Soy', plemy: 'Maïs Plémy', silo4: 'Maïs silo 4'};
const PLAN = {foin: 358, orge: 164, mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327};
const CLES = Object.keys(PLAN), base = CLES.map(k => PLAN[k]);
const T = {calcul: 'appli', plafondMax: 10500, lignes: CLES.map(k => ({aliment: NOMS[k], cible: PLAN[k]}))};
/* pesées [[aliment, kg], …] dans l'ordre réel → {foin: cible, …, r: résultat complet} */
function calcul(pesees, t = T, b = base, cles = CLES) {
  const lignes = cles.map(() => null);
  pesees.forEach(([k, net], n) => { lignes[cles.indexOf(k)] = {net, seq: n + 1}; });
  const r = M.compenser(t, {lignes}, b, s), o = {r}; cles.forEach((k, i) => { o[k] = r.cibles[i]; });
  return o;
}
const verifier = (nom, o, attendu, total) => {
  Object.keys(attendu).forEach(k => proche(o[k], attendu[k], `${nom}, ${NOMS[k]}`)); proche(o.r.total, total, nom + ', total');
  console.log(`${nom} : ${Object.keys(attendu).map(k => k + ' ' + Math.round(o[k]) + '/' + attendu[k]).join(', ')}, total ${Math.round(o.r.total)}/${total}`);
};
egal(base.reduce((x, y) => x + y, 0), 10000, 'plan de départ'); egal(s.capMax, 11000, 'plafond par défaut (décision 1 de Kevin, 28/12 : 11 000 ; avant 10 500)');

/* a. trop d'orge */
const A = [['foin', 360], ['orge', 235]];
let o = calcul(A);
verifier('a', o, {mineral: 329, herbe: 3081, soja: 700, plemy: 3363, silo4: 2432}, 10500);
egal(o.r.equilibre, 'impossible', 'a : équilibre pas possible'); vrai(!o.r.appelle, 'a : pas « Appelle Kevin »'); proche(o.r.besoin / 100, 143.3, 'a : il faudrait environ 14 330 kg');
/* b. des manques ensuite : le silo 4 ne rattrape rien */
const B = A.concat([['mineral', 255], ['herbe', 3000], ['plemy', 3350], ['soja', 650]]);
o = calcul(B); verifier('b', o, {silo4: 2432}, 10282);
['herbe', 'soja', 'plemy', 'silo4'].forEach(k => proche(calcul(B.slice(0, 3))[k], calcul(A)[k], 'b : minéral manquant, ' + k + ' ne bouge pas'));
/* c. orge corrigée à 164 (juste après a) : cibles de départ */
o = calcul([['foin', 360], ['orge', 164]]);
verifier('c', o, {mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327}, 10002); egal(o.r.equilibre, 'possible', 'c : équilibre possible'); egal(o.r.trop.length, 0, 'c : plus de trop');
/* c bis. corrigée après b : le Plémy (3 350) est alors le « trop » (3 218 prévus) ; le silo 4 le suit */
o = calcul(B.map(x => x[0] === 'orge' ? ['orge', 164] : x)); verifier('c bis', o, {silo4: 2327 * 3350 / 3218}, 360 + 164 + 255 + 3000 + 3350 + 650 + 2327 * 3350 / 3218);
/* d. le soja chargé avant l'orge ne bouge pas */
o = calcul([['foin', 360], ['soja', 670], ['orge', 235]]); verifier('d', o, {mineral: 330, herbe: 3091, soja: 670, plemy: 3374, silo4: 2440}, 10500);
/* e. petit écart : noté, aucun kilo ne bouge */
o = calcul([['foin', 360], ['orge', 170]]); verifier('e', o, {mineral: 315, herbe: 2948, soja: 670, plemy: 3218, silo4: 2327}, 10008);
CLES.forEach((k, i) => egal(o[k], base[i], 'e : ' + k + ' exactement le plan'));

/* équilibre possible : le reste monte tout seul, même proportion */
const T2 = Object.assign({}, T, {lignes: CLES.map(k => ({aliment: NOMS[k], cible: PLAN[k] / 2}))}), b2 = base.map(x => x / 2);
o = calcul([['orge', 98]], T2, b2); proche(o.silo4, 1163.5 * 98 / 82, 'mélangeuse de 5 t : même proportion'); egal(o.r.equilibre, 'possible'); egal(o.r.plafond, false);
/* deux « trop » : les cibles suivent le dernier, jamais plus de 10 500 ; pas de rattrapage */
o = calcul(A.concat([['mineral', 255], ['herbe', 3300]])); vrai(o.r.total <= 10500.5, 'deux trop : 10 500 au plus'); proche(o.silo4, 2327 * (10500 - 360 - 235 - 255 - 3300) / (670 + 3218 + 2327), 'deux trop : proportions gardées');
/* très gros trop : jamais sous le plan de départ, « Appelle Kevin » */
o = calcul([['foin', 360], ['orge', 164], ['mineral', 315], ['herbe', 2950], ['soja', 670], ['plemy', 4718]]);
egal(o.silo4, 2327, 'Plémy + 1 500 : le silo 4 reste au plan'); vrai(o.r.appelle, 'Plémy + 1 500 : « Appelle Kevin »'); proche(o.r.total, 11504, 'Plémy + 1 500 : total');
o = calcul([['plemy', 4718]]); vrai(o.r.appelle && CLES.every((k, i) => k === 'plemy' || o[k] === base[i]), 'Plémy + 1 500 en premier : le reste au plan de départ');
/* dernier aliment : plus rien à monter */
o = calcul(CLES.map(k => [k, k === 'silo4' ? 2500 : PLAN[k]])); vrai(!o.r.appelle && o.r.equilibre === 'possible' && o.r.kr === 1, 'dernier aliment + 173 : noté');
o = calcul(CLES.map(k => [k, k === 'silo4' ? 3000 : PLAN[k]])); vrai(o.r.appelle, 'dernier aliment + 673 : 10 673 kg, « Appelle Kevin »');
/* chargement de la v0.6.3 (pesées sans rang) : l'ordre de la liste */
const vieux = M.compenser(T, {lignes: [{net: 360, cible: 358}, {net: 235, cible: 164}, null, null, null, null, null]}, base, s); proche(vieux.cibles[2], 329, 'sans rang : ordre de la liste');
/* une tournée pas calculée par l'appli (prémix, Plémy) : rien ne bouge */
egal(M.compenser(Object.assign({}, T, {calcul: undefined}), {lignes: [{net: 900}, null, null, null, null, null, null]}, base, s).cibles[3], 2948, 'autre tournée : rien recalculé');

/* tolérance : le % ou 10 kg pour les vaches ; ± 5 % sans plancher pour les additifs */
const tol = (l, x, t = T) => Math.round(M.toleranceKg(t, l, x, s) * 10) / 10;
egal(tol({aliment: 'Orge-farine'}, 164), 10); egal(tol({aliment: 'Maïs Plémy'}, 3218), 64.4); egal(tol({aliment: 'Paille'}, 40), 10);
egal(tol({aliment: 'ZeoBooster'}, 10), 0.5, 'ZeoBooster : un sac oublié se voit'); egal(tol({aliment: 'Sel', lot: 'PREPA'}, 150), 7.5, 'additif d\'un lot : ± 5 %');
egal(tol({aliment: 'Foin'}, 200, {lots: ['GEN_HANGAR']}), 4, 'autres lots : le % seulement');

/* ---------- contrôle qualité du 25/12 (E1, E2) : un écart DANS la tolérance ne recalcule rien et n'ouvre aucun écran ---------- */
const PLAFOND = 10500, bougent = (x, y, k0) => CLES.some((k, i) => k !== k0 && !y.faits.has(k) && Math.abs(x.r.cibles[i] - y.r.cibles[i]) > 0.5);
const etape = pesees => Object.assign(calcul(pesees), {faits: new Set(pesees.map(x => x[0]))});
/* dernière pesée de la liste : écran ou pas ? */
const ecran = pesees => { const av = etape(pesees.slice(0, -1)), ap = etape(pesees), k = pesees[pesees.length - 1][0]; return M.ouvreEcranTrop(av.r, ap.r, CLES.indexOf(k), 'peser', bougent(av, ap, k)); };
vrai(ecran(A), 'a : l\'écran sort pour l\'orge');
[330, 335].forEach(n => { const p = A.concat([['mineral', n]]), x = calcul(p); vrai(!ecran(p) && !x.r.appelle, 'a, puis minéral ' + n + ' : aucun écran'); ['herbe', 'soja', 'plemy', 'silo4'].forEach(k => egal(x[k], calcul(A)[k], 'minéral ' + n + ' : ' + k + ' ne bouge pas')); });
/* 345 pour 329 : + 16 kg, au-delà des 10 kg : vrai trop, le reste redescend un peu, 10 500 tenus */
o = calcul(A.concat([['mineral', 345]])); vrai(!o.r.appelle && ecran(A.concat([['mineral', 345]])), 'minéral 345 : vrai trop, pas « Appelle Kevin »'); proche(o.r.total, 10500, 'minéral 345 : total'); proche(o.silo4, 2327 * (10500 - 940) / 9163, 'minéral 345 : silo 4'); vrai(o.silo4 < 2432 && o.silo4 > 2327, 'minéral 345 : entre le plan et avant');
/* E2 : trop pas plafonné (herbe 3 094), puis orge 181 pour 172 : petit écart */
const E2 = [['herbe', 3094], ['orge', 181]]; o = calcul(E2); vrai(!ecran(E2) && !o.r.appelle && !o.r.plafond, 'E2 : aucun écran'); proche(o.silo4, 2327 * 3094 / 2948, 'E2 : le silo 4 ne bouge pas');
/* vrai 2e trop après plafond : on redescend */
const D2 = A.concat([['plemy', 3500]]); o = calcul(D2); vrai(ecran(D2) && !o.r.appelle, '2e trop : écran, pas « Appelle Kevin »'); proche(o.r.total, 10500, '2e trop : total'); vrai(o.silo4 >= 2327 && o.silo4 < 2432, '2e trop : le reste baisse, pas sous le plan');
/* vrai trop qui ne tient pas */
const G = A.concat([['plemy', 4200]]); o = calcul(G); vrai(ecran(G) && o.r.appelle && o.r.plafondKg === PLAFOND, 'trop qui ne tient pas : « Appelle Kevin », plafond dit'); egal(o.silo4, 2327, 'le reste au plan de départ');
const G2 = G.concat([['herbe', 2950]]); vrai(calcul(G2).r.appelle && !ecran(G2), 'petit écart après « Appelle Kevin » : pas un deuxième écran');
const G3 = G.concat([['silo4', 1200]]); vrai(!calcul(G3).r.appelle, 'un manque refait de la place : plus d\'alerte');
vrai(!ecran(G3.concat([['herbe', 2955]])) && !calcul(G3.concat([['herbe', 2955]])).r.appelle, 'et un petit écart ne la remet pas');

/* ---------- 2 000 chargements au hasard (graine fixe) ---------- */
let graine = 20261225; const alea = () => { graine = (graine + 0x6D2B79F5) | 0; let x = Math.imul(graine ^ graine >>> 15, 1 | graine); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
const compte = {pesees: 0, toleres: 0, trops: 0, ecrans: 0, appelle: 0, auDessus: 0};
for (let n = 0; n < 2000; n++) {
  const ordre = CLES.slice(); for (let i = ordre.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [ordre[i], ordre[j]] = [ordre[j], ordre[i]]; }
  const p = []; let av = etape(p), tolere = 0, tropQuiNeTientPas = false;
  ordre.forEach(k => {
    const i = CLES.indexOf(k), cible = av.r.cibles[i], tolK = M.toleranceKg(T, T.lignes[i], cible, s), h = alea();
    const net = Math.round(h < 0.6 ? cible + (alea() * 2 - 1) * tolK : h < 0.75 ? cible * (0.6 + alea() * 0.4) : h < 0.95 ? cible * (1 + alea() * 0.25) : cible * (1 + alea()));
    p.push([k, net]);
    const ap = etape(p), ec = net - cible, dit = 'tirage ' + n + ' ' + JSON.stringify(p), bouge = bougent(av, ap, k), ouvre = M.ouvreEcranTrop(av.r, ap.r, i, 'peser', bouge);
    compte.pesees++;
    if (ec <= tolK) {
      assert.ok(!ouvre, 'écran pour un écart toléré : ' + dit); assert.ok(!bouge, 'reste recalculé sans trop : ' + dit); assert.ok(!ap.r.appelle || av.r.appelle, '« Appelle Kevin » pour un écart toléré : ' + dit);
      if (ec > 0) { tolere += ec; compte.toleres++; }
    } else {
      compte.trops++;
      const charge = p.reduce((a, x) => a + x[1], 0), planReste = CLES.reduce((a, c) => a + (ap.faits.has(c) ? 0 : PLAN[c]), 0);
      tropQuiNeTientPas = charge + planReste > PLAFOND + 0.5;
      assert.strictEqual(ap.r.appelle, tropQuiNeTientPas, '« Appelle Kevin » = un trop qui ne tient pas : ' + dit);
    }
    CLES.forEach((c, j) => { if (!ap.faits.has(c)) assert.ok(ap.r.cibles[j] >= base[j] - 1e-6, 'cible sous le plan de départ : ' + dit); });
    if (ap.r.appelle) { assert.ok(tropQuiNeTientPas, 'alerte sans trop : ' + dit); assert.strictEqual(ap.r.plafondKg, PLAFOND, 'plafond pas dit : ' + dit); compte.appelle++; }
    else { assert.ok(ap.r.total <= PLAFOND + tolere + 0.51, 'total ' + ap.r.total + ' : ' + dit); if (ap.r.total > PLAFOND + 0.5) compte.auDessus++; }
    if (ouvre) compte.ecrans++;
    av = ap;
  });
  ok++;
}
vrai(compte.toleres > 1000 && compte.trops > 1000 && compte.appelle > 100 && compte.auDessus > 100, 'le tirage passe bien par tous les cas');
console.log('2 000 tirages : ' + JSON.stringify(compte));
/* ---------- V2 : le vrai chemin du téléphone (melangeuse.js + recalcul.js + moteur). Attentes calculées depuis le contrat V2 § b :
   k = (11 000 − fixes) ÷ cibles des libres ; jamais de report ; jamais « Appelle Kevin » ; écart ≤ tolérance = rien ne bouge ---------- */
const v = {localStorage: c.localStorage, console}; v.window = v; vm.createContext(v);
['calculs/moteur.js', 'modules/recalcul.js', 'modules/melangeuse.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), v, {filename: f}));
const M2 = v.ARVORIK.modules.melangeuse, s2 = M2.reglagesDe(null);
const MS = {foin: 85, orge: 87, mineral: 95, herbe: 25, soja: 89, plemy: 34, silo4: 39};
const T3 = {calcul: 'appli', plafondMax: 11000, lignes: CLES.map((k, i) => ({code: 'A80' + i, aliment: NOMS[k], cible: PLAN[k], ms: MS[k]}))};
const neuf = pesees => { const lignes = CLES.map(() => null); pesees.forEach(([k, net], n) => { lignes[CLES.indexOf(k)] = {net, seq: n + 1}; });
  const r = M2.compenser(T3, {lignes}, base, s2), o = {r}; CLES.forEach((k, i) => { o[k] = r.cibles[i]; }); return o; };
vrai(neuf(A).r.m4, 'V2 : le recalcul passe par le moteur');
/* lot 1 (Kevin, 01/01) : un aliment pesé est jugé sur la cible qu'il montrait (contrat § 3.1) : le foin chargé juste (360 pour 358) n'est plus à
   compléter après le trop d'orge ; seuls les aliments qui restent montent */
const libre = CLES.filter(k => k !== 'orge' && k !== 'foin').reduce((x, k) => x + PLAN[k], 0), kA = (11000 - 360 - 235) / libre;
let n = neuf(A);
['mineral', 'herbe', 'soja', 'plemy', 'silo4'].forEach(k => vrai(Math.abs(n[k] - PLAN[k] * kA) <= 5.05, `trop d'orge, ${NOMS[k]} : ${n[k]} au lieu de ${Math.round(PLAN[k] * kA)}`));
vrai(n.r.total <= 11000 && n.r.total >= 10990, 'trop d\'orge : la mélangeuse monte à 11 000 kg (arrondis de 5 kg), jamais au-dessus : ' + n.r.total); vrai(!n.r.appelle, 'jamais « Appelle Kevin »');
const lg = k => n.r.compromis.lignes.find(x => x.code === 'A80' + CLES.indexOf(k));
egal(lg('orge').aCharger, 0, 'orge : rien à rajouter'); egal(lg('orge').etat, 'exces', 'orge : excès dit'); proche(lg('orge').ecartKg, 235 - 164 * kA, 'orge : excès restant en kg');
egal(lg('foin').aCharger, 0, 'foin chargé juste : rien à rajouter'); egal(lg('foin').etat, 'bon', 'foin chargé juste : jamais cité');
for (const net of [164, 170]) { n = neuf([['foin', 360], ['orge', net]]); CLES.filter(k => k !== 'foin' && k !== 'orge').forEach(k => proche(n[k], PLAN[k], `orge ${net} (dans l'écart accepté, plan de 10 000) : ${NOMS[k]} ne bouge pas`)); }
const kP = (11000 - 4718) / (10000 - 3218); n = neuf([['plemy', 4718]]);
['foin', 'orge', 'mineral', 'herbe', 'soja', 'silo4'].forEach(k => vrai(Math.abs(n[k] - PLAN[k] * kP) <= 5.05, `Plémy + 1 500 : ${NOMS[k]} recalculé, ${n[k]} au lieu de ${Math.round(PLAN[k] * kP)}`));
vrai(!n.r.appelle && n.r.total <= 11000 && n.r.total >= 10990, 'Plémy + 1 500 : 11 000 kg, pas « Appelle Kevin »');
console.log('regle_10500_test : ' + ok + ' vérifications OK');
