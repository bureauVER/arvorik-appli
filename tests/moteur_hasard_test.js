/* Refonte rations, lot 1 : TESTS AU HASARD du moteur (contrat § (b)). Usage : node tests/moteur_hasard_test.js [graine]
   2 000 rations inventées (4 à 9 aliments) et des chargements ; on vérifie des règles TOUJOURS vraies. Tout est inventé.
   Même graine = mêmes cas. En cas d'échec : la graine, le numéro du cas et le cas complet sont imprimés.
   MOTEUR=chemin pour jouer un autre fichier (essais avec une erreur mise exprès). */
'use strict';
const fs = require('fs'), path = require('path');

function charger() {
  const gen = process.env.MOTEUR ? path.resolve(process.env.MOTEUR) : path.join(__dirname, '..', 'calculs', 'moteur.js');
  if (fs.existsSync(gen)) { const m = require(gen); return m && m.rationDuJour ? m : globalThis.ARV_MOTEUR; }
  if (process.env.MOTEUR) throw new Error('MOTEUR introuvable : ' + gen);
  ['base', 'modes', 'recalcul', 'prepa'].forEach(n => require(path.join(__dirname, '..', 'calculs', 'moteur', n + '.js')));
  return globalThis.ARV_MOTEUR;
}
const M = charger();

const GRAINE = Number(process.argv[2] || 20270102), NB = 2000, E = 1e-6;
let etat = GRAINE >>> 0;
const hasard = () => { etat = (etat + 0x6D2B79F5) >>> 0; let t = etat; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const reel = (a, b) => a + (b - a) * hasard(), entier = (a, b) => Math.floor(reel(a, b + 1)), parmi = l => l[entier(0, l.length - 1)];
const dixieme = x => Math.round(x * 10) / 10, somme = l => l.reduce((s, x) => s + x, 0), copie = x => JSON.parse(JSON.stringify(x));
const melanger = l => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = entier(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const date = min => new Date(Date.UTC(2027, 2, 10) + min * 6e4).toISOString().slice(0, 16);
const minutes = t => Date.parse(t + ':00Z') / 6e4;
const tolerance = c => Math.max(10, (c < 100 ? 0.05 : 0.02) * c);

/* ---------- comptes et échecs ---------- */
const comptes = {}, echecs = {};
let numero = 0;
function regle(nom, vrai, detail, cas) {
  comptes[nom] = (comptes[nom] || 0) + 1;
  if (vrai) return true;
  if (!echecs[nom]) {
    echecs[nom] = {n: 0};
    console.log(`ECHEC « ${nom} » : ${detail}\n  graine ${GRAINE}, cas ${numero}\n  cas complet : ${JSON.stringify(cas)}`);
  }
  echecs[nom].n++; return false;
}
/* appelle le moteur sur des copies : jamais d'exception, entrées pas modifiées */
function appel(f, args, cas) {
  const d = copie(args), avant = JSON.stringify(d);
  let r;
  try { r = M[f](...d); } catch (e) { regle(f + ' : jamais d\'exception', false, e.stack.split('\n').slice(0, 3).join(' '), cas); return null; }
  regle(f + ' : entrées pas modifiées', JSON.stringify(d) === avant, 'entrées modifiées', cas);
  if (!regle(f + ' : rend un résultat', r && typeof r === 'object', 'rien rendu', cas)) return null;
  return r;
}

/* ---------- tirage d'une ration ---------- */
function ration() {
  const n = entier(4, 9), lignes = [], brutVache = reel(30, 65);
  const poids = Array.from({length: n}, () => hasard() < 0.2 ? reel(0.1, 1) : reel(1, 10)), tp = somme(poids);
  for (let i = 0; i < n; i++) {
    const ms = dixieme(reel(20, 92));
    lignes.push({code: 'A' + (900 + i), nom: 'Inventé ' + i, ordre: i + 1, kgMS: Math.max(0.05, Math.round(brutVache * poids[i] / tp * ms) / 100), ms});
  }
  return lignes;
}

/* ---------- M1 / M2 : somme, cumul, total demandé, plafond ---------- */
function verifierPlan(mode, r, demande, plafond, cas, prepaSeule) {
  if (!regle(mode + ' : lignes et total présents', Array.isArray(r.lignes) && r.lignes.length && Number.isFinite(r.total), JSON.stringify(r).slice(0, 300), cas)) return;
  const kg = r.lignes.map(l => l.kg), s = somme(kg);
  regle(mode + ' : chaque ligne ≥ 0', kg.every(x => Number.isFinite(x) && x >= -E), 'lignes ' + kg, cas);
  regle(mode + ' : total = somme des lignes', Math.abs(s - r.total) < E, `somme ${s}, total ${r.total}`, cas);
  let c = 0;
  regle(mode + ' : cumuls justes, dernier = total', r.lignes.every(l => { c += l.kg; return Math.abs(l.cumul - c) < E; }) && Math.abs(r.lignes[r.lignes.length - 1].cumul - r.total) < E,
    'cumuls ' + r.lignes.map(l => l.cumul) + ', total ' + r.total, cas);
  /* au plafond on ne peut pas arrondir au-dessus ; M2 : le besoin est d'abord arrondi à 5 kg (contrat, J2), puis les lignes : 5 kg au plus (ordre P1-10) */
  /* prépa seule : le total monte jusqu'à la contenir en entier (10 kg au plus) */
  const marge = prepaSeule ? 10 : mode === 'M2' || demande > plafond - 2.5 ? 5 : 2.5;
  regle(mode + ' : assez près du total demandé (M1 2,5 kg, M2 et plafond 5 kg)', Math.abs(r.total - demande) <= marge + E, `demandé ${demande}, total ${r.total}, plafond ${plafond}`, cas);
  regle(mode + ' : jamais au-dessus du plafond', r.total <= plafond + E, `total ${r.total} > ${plafond}`, cas);
}
function plafonds() { const prevu = parmi([10000, 10000, 10500, entier(800, 2000) * 5]); return {prevu, max: Math.max(prevu, parmi([11000, 11000, prevu, prevu + 500]))}; }

function essaiM1(ligs, R) {
  const p = plafonds(), t = parmi([reel(300, p.prevu), reel(300, p.prevu), p.prevu, p.max, reel(p.prevu, p.max), p.max + reel(1, 3000)]);
  const e = {totalKg: hasard() < 0.5 ? Math.round(t) : dixieme(t), plafonds: p};
  if (hasard() < 0.4) e.prepaKg = dixieme(reel(0, 0.2 * e.totalKg));
  if (hasard() < 0.5) e.conso = {vaches: entier(40, 260), margePct: parmi([0, 3, 5]), distribution: date(entier(0, 1400))};
  const cas = {mode: 'M1', ration: ligs, entree: e}, r = appel('taille', [R, e], cas);
  if (!r) return;
  if (e.totalKg > p.max + E) { regle('M1 : au-dessus du max = refusé (PLAFOND_MAX)', r.ok === false && r.code === 'PLAFOND_MAX', `total demandé ${e.totalKg}, max ${p.max}, rendu ${r.ok} ${r.code} total ${r.total}`, cas); return; }
  if (!regle('M1 : accepté sous le max', r.ok === true, `${r.code} ${r.message}`, cas)) return;
  verifierPlan('M1', r, e.totalKg, p.max, cas);
}

/* ---------- M2 puis M3 ---------- */
function essaiM2(ligs, R) {
  const p = plafonds(), releve = entier(0, 1400), distribution = releve + parmi([0, 0, entier(1, 600)]);
  const e = {vaches: entier(40, 260), margePct: parmi([0, 3, 3, 5]), nordH: parmi([0, entier(0, 16) / 2]), sudH: entier(0, 16) / 2,
    releve: date(releve), distribution: date(distribution), cible: date(distribution + entier(1, 200) * 15), plafonds: p};
  if (hasard() < 0.3) e.prepaKg = dixieme(reel(0, 900));
  if (hasard() < 0.3) e.resteConfirmeKg = entier(0, 500) * 5;
  if (hasard() < 0.2) e.appetitKgMS = dixieme(R.kgMSVache * reel(0.8, 1.15));
  const cas = {mode: 'M2', ration: ligs, entree: e}, r = appel('jusqua', [R, e], cas);
  if (!r) return;
  /* besoin refait d'après le contrat */
  const kgH = e.vaches * R.brutVache / 24, msMoy = R.kgMSVache / R.brutVache;
  const conso = (e.appetitKgMS === undefined ? R.kgMSVache : e.appetitKgMS) / msMoy * e.vaches * (1 + e.margePct / 100) / 24;
  /* le reste (confirmé, sinon estimé) est celui du relevé : les vaches en mangent jusqu'à la distribution */
  const releveKg = e.resteConfirmeKg !== undefined ? e.resteConfirmeKg : (e.nordH + e.sudH) / 2 * kgH;
  const reste = Math.max(0, releveKg - kgH * (distribution - releve) / 60);
  /* décision du chef P1 : le reste à l'auge des laitières ne nourrit pas la prépa, elle est toujours faite en entier */
  const prepa = e.prepaKg || 0, besoinVL = conso * (minutes(e.cible) - minutes(e.distribution)) / 60 - reste, besoin = Math.max(0, besoinVL) + prepa;
  if (r.ok !== true) { regle('M2 : refus seulement s\'il n\'y a rien à faire (RIEN)', r.code === 'RIEN' && besoin <= 2.5 /* une mélangeuse de moins de 2,5 kg s'arrondit à rien */, `${r.code} ${r.message}, besoin attendu ${besoin}`, cas); return; }
  if (!regle('M2 : RIEN quand le besoin est nul', besoin > -0.01, `besoin attendu ${besoin}, total ${r.total}`, cas)) return;
  regle('M2 : reste à la distribution juste', Math.abs(r.resteDistributionKg - reste) <= 0.01, `attendu ${reste}, rendu ${r.resteDistributionKg}`, cas);
  regle('M2 : la prépa tient toujours dans le total', r.total >= prepa - E, `total ${r.total} < prépa ${prepa}`, cas);
  verifierPlan('M2', r, Math.min(besoin, p.prevu), besoin > p.prevu ? p.prevu : p.max, cas, prepa > 0 && besoinVL <= 10);
  if (!Array.isArray(r.lignes)) return;
  regle('M2 : jamais au-dessus du max', r.total <= p.max + E, `total ${r.total} > ${p.max}`, cas);
  regle('M2 : nord et sud ≥ 0', r.nordKg >= -E && r.sudKg >= -E, `nord ${r.nordKg}, sud ${r.sudKg}`, cas);
  regle('M2 : nord + sud + prépa = total', Math.abs(r.nordKg + r.sudKg + prepa - r.total) <= 0.01, `${r.nordKg} + ${r.sudKg} + ${prepa} ≠ ${r.total}`, cas);
  const resteD = r.resteDistributionKg;
  if (!regle('M2 : reste à la distribution rendu, ≥ 0', Number.isFinite(resteD) && resteD >= -E, 'resteDistributionKg ' + resteD, cas) || besoin < 100) return;
  const e3 = {kg: r.total, vaches: e.vaches, prepaKg: prepa, resteKg: resteD, distribution: e.distribution, margePct: e.margePct};
  if (e.appetitKgMS !== undefined) e3.appetitKgMS = e.appetitKgMS;
  const c3 = {mode: 'M2 puis M3', ration: ligs, entreeM2: e, entreeM3: e3}, r3 = appel('inverse', [R, e3], c3);
  if (!r3) return;
  if (!regle('M3 : accepté après M2', r3.ok === true, `${r3.code} ${r3.message}`, c3)) return;
  regle('M2 puis M3 : même fin à 5 minutes près', Math.abs(minutes(r3.fin) - minutes(r.fin)) <= 5, `M2 ${r.fin}, M3 ${r3.fin}`, c3);
}

/* ---------- M4 ---------- */
function peser(c) {
  const s = hasard();
  const f = s < 0.15 ? 1 : s < 0.30 ? reel(0.99, 1.012) : s < 0.50 ? reel(0.9702, 0.9798) /* manque de 2 à 3 % */ :
    s < 0.62 ? reel(0.85, 0.965) : s < 0.68 ? reel(0.3, 0.8) : s < 0.80 ? reel(1.021, 1.06) : s < 0.92 ? reel(1.06, 1.5) : s < 0.97 ? reel(1.5, 2.5) : reel(2.5, 5);
  return dixieme(c * f);
}
function essaiM4(ligs, R) {
  const plafondMax = parmi([11000, 11000, 10500, 10000, entier(800, 2000) * 5]), total = parmi([reel(0.6, 1) * plafondMax, reel(0.9, 1) * plafondMax, reel(300, plafondMax)]);
  const cibles = {};
  R.lignes.forEach(l => { const x = total * l.brut / R.brutVache; cibles[l.code] = x >= 100 ? Math.floor(x / 5) * 5 : Math.max(0.5, Math.floor(x * 2) / 2); });
  const codes = melanger(Object.keys(cibles)).slice(0, hasard() < 0.3 ? Object.keys(cibles).length : entier(1, Object.keys(cibles).length));
  const pesees = [];
  codes.forEach(code => { const kg = peser(cibles[code]); if (hasard() < 0.15) { const a = dixieme(kg * reel(0.2, 0.8)); pesees.push({code, kg: a}, {code, kg: dixieme(kg - a)}); } else pesees.push({code, kg}); });
  const e = {cibles, pesees, plafondMax, seuilPct: 3};
  if (hasard() < 0.15) e.sansComplement = true;
  const cas = {mode: 'M4', ration: ligs, entree: e}, r = appel('recalculer', [R, e], cas);
  if (!r) return;
  if (!regle('M4 : accepté, une ligne par aliment', r.ok === true && Array.isArray(r.lignes) && Object.keys(cibles).every(c => r.lignes.some(l => l.code === c)), `${r.code} ${r.message}`, cas)) return;
  const charge = {}; pesees.forEach(x => charge[x.code] = (charge[x.code] || 0) + x.kg);
  const chargeKg = somme(Object.values(charge)), ajout = somme(r.lignes.map(l => l.aCharger));
  regle('M4 : à charger ≥ 0', r.lignes.every(l => Number.isFinite(l.aCharger) && l.aCharger >= -E), 'à charger ' + r.lignes.map(l => l.aCharger), cas);
  regle('M4 : un aliment chargé n\'est jamais diminué', r.lignes.every(l => Math.abs(l.charge - (charge[l.code] || 0)) < 0.01 && l.cibleNouvelle >= (charge[l.code] || 0) - 0.01),
    JSON.stringify(r.lignes.map(l => [l.code, l.charge, l.cibleNouvelle])), cas);
  regle('M4 : total = chargé + à charger', Math.abs(r.total - chargeKg - ajout) <= 0.01, `total ${r.total}, chargé ${chargeKg}, à charger ${ajout}`, cas);
  if (chargeKg <= plafondMax) regle('M4 : total ≤ plafond', chargeKg + ajout <= plafondMax + 0.01 && r.total <= plafondMax + 0.01, `total ${r.total} (chargé ${chargeKg} + ${ajout}) > ${plafondMax}`, cas);
  else regle('M4 : déjà au-dessus du plafond, on ne rajoute rien', ajout <= E, `chargé ${chargeKg} > ${plafondMax}, à charger ${ajout}`, cas);
  const dedans = codes.every(c => Math.abs(charge[c] - cibles[c]) <= tolerance(cibles[c]) - 0.01);
  if (dedans) regle('M4 : tout dans la tolérance → k = 1', Math.abs(r.k - 1) < E, 'k = ' + r.k, cas);
  const ka = r.kApplique;
  if (regle('M4 : kApplique ≥ 0', Number.isFinite(ka) && ka >= -E, 'kApplique ' + ka, cas)) {
    r.lignes.filter(l => charge[l.code] !== undefined && (l.aCharger > E || l.complement)).forEach(l => {
      const c = cibles[l.code], voulu = ka * c, manque = voulu - charge[l.code];
      /* le contrat ne dit pas si la tolérance se prend sur la cible de départ ou la nouvelle : la plus petite des deux */
      regle('M4 : complément seulement si le manque dépasse 3 % ET la tolérance', manque > 0.03 * voulu - 0.01 && manque > Math.min(tolerance(c), tolerance(voulu)) - 0.01,
        `${l.code} : voulu ${voulu}, chargé ${charge[l.code]}, manque ${manque} (${(100 * manque / voulu).toFixed(2)} %), à charger ${l.aCharger}`, cas);
    });
    if (e.sansComplement) regle('M4 : sans complément → rien sur un aliment déjà chargé', r.lignes.every(l => charge[l.code] === undefined || l.aCharger <= E), JSON.stringify(r.lignes.map(l => [l.code, l.aCharger])), cas);
  }
  /* décision du chef P1 : un aliment chargé à qui il manque plus de 3 % (et la tolérance) est toujours proposé, jamais caché */
  if (!e.sansComplement) regle('M4 : aucun manque caché', r.lignes.every(l => l.etat !== 'manque'), JSON.stringify(r.lignes.map(l => [l.code, l.etat, l.ecartKg])), cas);
  /* ordre des pesées */
  const e2 = Object.assign({}, e, {pesees: melanger(pesees)}), r2 = appel('recalculer', [R, e2], cas);
  if (r2) {
    const vue = x => [x.k, x.kApplique, x.total].concat(...x.lignes.slice().sort((a, b) => a.code < b.code ? -1 : 1).map(l => [l.charge, l.cibleNouvelle, l.aCharger]));
    const a = vue(r), b = r2.ok ? vue(r2) : [];
    regle('M4 : l\'ordre des pesées ne change rien', a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < E), `${a} / ${b}`, Object.assign({autreOrdre: e2.pesees}, cas));
  }
  /* on suit les consignes puis on recalcule */
  const e3 = Object.assign({}, e, {pesees: pesees.concat(r.lignes.filter(l => l.aCharger > E).map(l => ({code: l.code, kg: l.aCharger})))});
  const c3 = Object.assign({apres: e3.pesees}, cas), r3 = appel('recalculer', [R, e3], c3);
  if (r3 && regle('M4 : deuxième recalcul accepté', r3.ok === true, `${r3.code} ${r3.message}`, c3)) {
    /* « 10 kg ou 5 % » se prend sur la NOUVELLE cible (k × prévu), plus 2,5 kg d'arrondi. Sur la cible de départ la règle
       est fausse par nature : un arrondi vers le haut remonte k (155 kg pour 153,6 : k 2,418 → 2,441), et un aliment resté
       à 2,6 % de manque passe à 3,5 % → + 26,5 kg pour une cible de départ de 315 (5 % = 15,75). Et un complément fait
       toujours plus de 10 kg : cible 100, manque 10,0 puis 11,6 → + 11,5. */
    const gros = r3.lignes.filter(l => l.aCharger > Math.max(10, 0.05 * l.cibleNouvelle) + 2.5 + 0.01);
    regle('M4 : après les consignes, plus de gros rajout (10 kg ou 5 % de la nouvelle cible, + 2,5)', !gros.length, gros.map(l => `${l.code} +${l.aCharger}`).join(', '), c3);
  }
}

/* ---------- M7 ---------- */
function essaiM7() {
  const recette = {rationVL: dixieme(reel(5, 40)), paille: dixieme(reel(0, 8)), zeo: dixieme(reel(0, 3))};
  const vaches = entier(1, 80), jours = parmi([0.5, 1, 1.5, 2]), depuis = date(entier(0, 1400)), kgRation = vaches * jours * recette.rationVL;
  const cas = {mode: 'M7', vaches, jours, recette, depuis, kgRation};
  const r = appel('prepaVitalac', [{vaches, jours, recette, depuis}], cas);
  if (r) regle('M7 : kg de ration = vaches × jours × recette', r.ok === true && Math.abs(r.rationKg - kgRation) <= 2.5 + E, `${r.code || ''} rationKg ${r.rationKg}`, cas);
  const i = appel('prepaInverse', [{vaches, kgRation, recette, depuis}], cas);
  if (i) regle('M7 : prepaInverse(rationKg exact) redonne la durée', i.ok === true && Math.abs(i.jours - jours) < E, `${i.code || ''} jours ${i.jours} au lieu de ${jours}`, cas);
}

/* ---------- maïs bloqué qu'on mouille ---------- */
function essaiMais(ligs) {
  const l = copie(ligs), [i, j] = melanger(l.map((x, n) => n)), mais = l[i], remp = l[j];
  mais.maxBrut = dixieme(mais.kgMS / (mais.ms / 100) * reel(0.9, 1.1)) || 0.1;
  const avecRemplacant = hasard() < 0.8;
  mais.compensePar = avecRemplacant ? remp.code : '';
  mais.ms = dixieme(Math.max(15, mais.ms * reel(0.6, 1.02)));
  const attendu = somme(l.map(x => x.kgMS)), cas = {mode: 'maïs mouillé', ration: l};
  const r = appel('rationDuJour', [l], cas);
  if (!r || !regle('maïs : ration acceptée', r.ok === true, `${r.code} ${r.message}`, cas)) return;
  const x = r.lignes.find(y => y.code === mais.code), ms = r.lignes.reduce((s, y) => s + y.brut * l.find(z => z.code === y.code).ms / 100, 0);
  regle('maïs : jamais au-dessus de son maximum', x.brut <= mais.maxBrut + 0.005 + E, `brut ${x.brut} > ${mais.maxBrut}`, cas);
  if (avecRemplacant) regle('maïs : les kg de MS sont gardés (0,001 près)', Math.abs(ms - attendu) <= 0.001 && Math.abs(r.kgMSVache - attendu) <= 0.001, `attendu ${attendu}, lignes ${ms}, kgMSVache ${r.kgMSVache}`, cas);
}

const debut = Date.now();
for (numero = 1; numero <= NB; numero++) {
  const ligs = ration(), R = appel('rationDuJour', [ligs], {ration: ligs});
  if (R && regle('ration du jour acceptée', R.ok === true && R.brutVache > 0, `${R.code} ${R.message}`, {ration: ligs})) {
    essaiM1(ligs, R); essaiM2(ligs, R);
    for (let k = 0; k < 4; k++) essaiM4(ligs, R);
  }
  essaiM7(); essaiMais(ligs);
}

const noms = Object.keys(comptes), rouges = Object.keys(echecs), verifs = somme(Object.values(comptes));
rouges.forEach(n => console.log(`ECHEC ${n} : ${echecs[n].n} fois sur ${comptes[n]}`));
console.log(`graine ${GRAINE}, ${NB} rations, ${verifs} vérifications, ${noms.length - rouges.length} règles OK, ${rouges.length} en échec, ${((Date.now() - debut) / 1000).toFixed(1)} s`);
process.exit(rouges.length ? 1 : 0);
