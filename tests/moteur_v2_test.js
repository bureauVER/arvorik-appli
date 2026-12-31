/* Refonte rations, vague 2 – test d'acceptation des 4 morceaux neufs du moteur. Usage : node tests/moteur_v2_test.js [graine]
   Écrit à partir du contrat V2 § (b), sans lire le code. Tout est inventé (tests/donnees/moteur_v2_attendus.json).
   1) les 41 cas  2) compromis au hasard (graine fixe, 300 tirages)  3) nordSud, mineralMax, message
   4) comprendre : 40 phrases dont 10 pièges  5) entrées fausses : {ok:false}, jamais d'exception.
   Chaque appel est aussi fait sur apps-script/Moteur.gs (même résultat attendu).
   MOTEUR=chemin : jouer un autre fichier (essais avec une erreur mise exprès ; Moteur.gs n'est alors pas comparé). */
'use strict';
process.env.TZ = 'Europe/Paris';
const path = require('path'), fs = require('fs'), assert = require('assert');
const F = require('./faux_google');
const RACINE = path.join(__dirname, '..');
const J = require('./donnees/moteur_v2_attendus.json');

let ok = 0, ko = 0;
function test(nom, f) {
  try { f(); ok++; } catch (e) { ko++; console.log('ECHEC ' + nom + ' → ' + String(e.message).split('\n').slice(0, 4).join(' | ').slice(0, 400)); }
}
function fin() { console.log(ok + ' OK, ' + ko + ' échec(s)'); process.exit(ko ? 1 : 0); }

let M, g = null;
test('calculs/moteur.js se charge', () => { M = require(process.env.MOTEUR ? path.resolve(process.env.MOTEUR) : path.join(RACINE, 'calculs/moteur.js')); assert.ok(M && typeof M.rationDuJour === 'function'); });
if (ko) fin();
if (!process.env.MOTEUR) test('apps-script/Moteur.gs se charge', () => { g = F.creer().charger(['apps-script/Moteur.gs']); assert.strictEqual(g.executer('typeof ARV_MOTEUR.rationDuJour'), 'function'); });

const copie = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const json = v => v === undefined ? 'null' : JSON.stringify(v);
/* aucun NaN ni Infini dans un résultat */
function finis(v, p) {
  if (typeof v === 'number') assert.ok(Number.isFinite(v), p + ' = ' + v);
  else if (v && typeof v === 'object') Object.keys(v).forEach(k => finis(v[k], p + '.' + k));
}
/* appel : entrées pas modifiées, pas de NaN, Moteur.gs pareil */
function appel(fonction, ...args) {
  assert.strictEqual(typeof M[fonction], 'function', fonction + ' absente');
  const a = copie(args);
  let r;
  try { r = M[fonction](...a); } catch (e) { throw new Error(fonction + ' : exception ' + e.message + ' sur ' + json(args).slice(0, 200)); }
  assert.deepStrictEqual(a, args, fonction + ' a modifié ses entrées');
  finis(r, fonction);
  if (g) {
    const gs = g.executer(`JSON.stringify(ARV_MOTEUR.${fonction}.apply(null, ${JSON.stringify(args)}))`);
    assert.deepStrictEqual(gs === undefined ? null : JSON.parse(gs), JSON.parse(json(r)), fonction + ' : Moteur.gs diffère de moteur.js');
  }
  return r;
}
const rationDe = lignes => { const R = appel('rationDuJour', lignes); assert.ok(R.ok, 'ration refusée : ' + json(R)); return R; };

/* ---------- comparaison d'un attendu (comme outils-arch/jouer-v2.js) : 0,01 ; 1 minute ; codes des alertes ---------- */
const minutes = t => Date.parse(t + ':00Z') / 6e4;
function ecart(o, e, p) {
  if (e === null) return o === null || o === undefined ? '' : p + ' : attendu null, reçu ' + json(o);
  if (typeof e === 'number') return typeof o === 'number' && Math.abs(o - e) <= 0.01 ? '' : p + ' : attendu ' + e + ', reçu ' + json(o);
  if (Array.isArray(e)) {
    if (!Array.isArray(o)) return p + ' : liste attendue, reçu ' + json(o);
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
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(e)) return typeof o === 'string' && Math.abs(minutes(o) - minutes(e)) <= 1 ? '' : p + ' : attendu ' + e + ', reçu ' + json(o);
  return o === e ? '' : p + ' : attendu ' + json(e) + ', reçu ' + json(o);
}

/* =================== 1. les 41 cas =================== */
test('41 cas dans le fichier', () => assert.strictEqual(J.cas.length, 41));
J.cas.forEach(c => test(c.nom, () => {
  const e = c.entree;
  const r = c.fonction === 'comprendre' ? appel(c.fonction, e.texte, e.contexte)
    : c.fonction === 'mineralMax' ? appel(c.fonction, e.cible, e.seuilPct)
      : c.fonction === 'compromis' ? appel(c.fonction, rationDe(c.ration || J.RATION), e)
        : appel(c.fonction, e);
  const m = ecart(r, c.sortie, 'sortie');
  assert.ok(!m, m);
}));

/* =================== 2. compromis au hasard =================== */
const GRAINE = Number(process.argv[2] || 20270310), TIRAGES = 300;
let etat = GRAINE >>> 0;
const hasard = () => { etat = (etat + 0x6D2B79F5) >>> 0; let t = etat; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const reel = (a, b) => a + (b - a) * hasard(), entier = (a, b) => Math.floor(reel(a, b + 1)), parmi = l => l[entier(0, l.length - 1)];
const melanger = l => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = entier(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const somme = l => l.reduce((s, x) => s + x, 0);
const ORDRE_ALERTES = ['MINERAL', 'FIBRE_MANQUE', 'PLAFOND_ATTEINT', 'CONTRAINTE', 'EXCES_RESTANT', 'MANQUE_RESTANT', 'COMPENSE', 'COMPLEMENT_PROPOSE'];

function tirage(avecRemplacant) {
  const n = entier(4, 8), brutVache = reel(35, 60);
  const poids = Array.from({length: n}, () => hasard() < 0.2 ? reel(0.3, 1) : reel(1, 10)), tp = somme(poids);
  const ration = poids.map((p, i) => {
    const ms = Math.round(reel(20, 92) * 10) / 10;
    return {code: 'A' + (900 + i), nom: 'Inventé ' + i, ordre: i + 1, kgMS: Math.max(0.05, Math.round(brutVache * p / tp * ms) / 100), ms};
  });
  if (avecRemplacant && hasard() < 0.4) { const i = entier(0, n - 2); ration[i].maxBrut = 200; ration[i].compensePar = ration[n - 1].code; }
  const R = rationDe(ration), plan = appel('poserLignes', copie(R), entier(600, 2100) * 5, 11000);
  const cibles = {}, categories = {};
  plan.lignes.forEach(l => { if (l.kg > 0) cibles[l.code] = l.kg; });
  const codes = Object.keys(cibles);
  codes.forEach(c => { const x = hasard(); if (x < 0.3) categories[c] = 'fibre'; else if (x < 0.45) categories[c] = 'mineral'; });
  const pesees = melanger(codes).slice(0, entier(0, codes.length)).map(code => ({
    code, kg: Math.round(cibles[code] * (hasard() < 0.6 ? reel(0.85, 1.2) : reel(0.3, 2.2)) * 2) / 2}));
  const e = {cibles, pesees, plafondMax: parmi([11000, 11000, 10500, entier(800, 2200) * 5]), seuilPct: 3, seuilMineralPct: 5, categories};
  return {R, e};
}

const echecs = {};
let numero = 0;
function regle(nom, vrai, detail, cas) {
  const r = echecs[nom] = echecs[nom] || {essais: 0, rates: 0, premier: ''};
  r.essais++;
  if (!vrai) { r.rates++; if (!r.premier) r.premier = `tirage ${numero}, graine ${GRAINE} : ${detail} ; entrée ${json(cas).slice(0, 700)}`; }
}

for (numero = 1; numero <= TIRAGES; numero++) {
  const {R, e} = tirage(true);
  const codes = Object.keys(e.cibles), charge = {};
  e.pesees.forEach(p => { charge[p.code] = (charge[p.code] || 0) + p.kg; });
  if (hasard() < 0.7) e.nonCompletables = codes.filter(c => charge[c] !== undefined && hasard() < 0.5);
  if (hasard() < 0.5) { e.stocks = {}; codes.filter(() => hasard() < 0.35).forEach(c => { e.stocks[c] = Math.round(e.cibles[c] * reel(0, 1.3)); }); }
  let r;
  try { r = appel('compromis', R, e); } catch (x) { regle('jamais d\'exception, entrées intactes', false, x.message.slice(0, 200), e); continue; }
  regle('jamais d\'exception, entrées intactes', true);
  if (!(r && r.ok === true && Array.isArray(r.lignes))) { regle('rend un plan', false, json(r).slice(0, 200), e); continue; }
  regle('rend un plan', true);
  const chargeKg = somme(e.pesees.map(p => p.kg)), aCharger = somme(r.lignes.map(l => l.aCharger));
  regle('jamais au-dessus du plafond (sauf déjà chargé au-dessus)', r.total <= Math.max(e.plafondMax, chargeKg) + 1e-6, `total ${r.total}, plafond ${e.plafondMax}, chargé ${chargeKg}`, e);
  regle('total = déjà chargé + à charger', Math.abs(r.total - chargeKg - aCharger) <= 0.01, `total ${r.total}, chargé ${chargeKg} + ${aCharger}`, e);
  regle('rien de négatif à charger', r.lignes.every(l => l.aCharger >= 0), json(r.lignes.map(l => l.aCharger)), e);
  const L = c => r.lignes.find(l => l.code === c) || {aCharger: 0};
  (e.nonCompletables || []).forEach(c => regle('non complétable ou minéral non complétable : jamais proposé en plus',
    L(c).aCharger === 0 && !L(c).complement, `${c} : ${L(c).aCharger} kg proposés`, e));
  Object.keys(e.stocks || {}).forEach(c => regle('stock jamais dépassé', L(c).aCharger <= e.stocks[c] + 1e-6, `${c} : ${L(c).aCharger} pour un stock de ${e.stocks[c]}`, e));
  /* fibre bornée (non complétable pesée, ou stock) : la montée ne la fait jamais manquer de plus de 5 % ; autre : 10 % */
  codes.forEach(c => {
    const nc = (e.nonCompletables || []).includes(c) && charge[c] !== undefined, st = e.stocks && e.stocks[c] !== undefined;
    if ((!nc && !st) || e.categories[c] === 'mineral') return;
    const borne = (charge[c] || 0) + (nc ? 0 : e.stocks[c]), manque = e.categories[c] === 'fibre' ? 0.05 : 0.10;
    const limite = Math.max(1, borne / (e.cibles[c] * (1 - manque)));
    regle(e.categories[c] === 'fibre' ? 'fibre non complétable : pas plus de 5 % de manque à cause de la montée' : 'autre aliment borné : pas plus de 10 %',
      r.kApplique <= limite + 2e-4, `${c} : kApplique ${r.kApplique}, limite ${limite.toFixed(4)}`, e);
  });
  /* minéral : alerte si, et seulement si, chargé > cible recalculée (kApplique × cible) + 5 % (hors bord) */
  const mineraux = codes.filter(c => e.categories[c] === 'mineral' && charge[c] !== undefined);
  const marges = mineraux.map(c => charge[c] - r.kApplique * e.cibles[c] * 1.05);
  const alertes = (r.alertes || []).map(a => a && a.code || a);
  if (!marges.some(x => Math.abs(x) < 0.5)) regle('alerte MINERAL juste', alertes.includes('MINERAL') === marges.some(x => x > 0), `alertes ${json(alertes)}, écarts au seuil ${json(marges)}`, e);
  regle('alertes connues, dans l\'ordre', alertes.every((a, i) => ORDRE_ALERTES.includes(a) && (!i || ORDRE_ALERTES.indexOf(alertes[i - 1]) <= ORDRE_ALERTES.indexOf(a))), json(alertes), e);
  const textes = json([r.alertes, r.lignes.map(l => l.texte)]);
  regle('jamais de report, jamais « Appelle Kevin »', !/appelle|\breport/i.test(textes), textes.slice(0, 200), e);
  if (e.pesees.length > 1) {
    const r2 = appel('compromis', R, {...e, pesees: melanger(e.pesees)});
    regle('l\'ordre des pesées ne change rien', json(r2.lignes.map(l => [l.code, l.aCharger])) === json(r.lignes.map(l => [l.code, l.aCharger])), 'kilos différents', e);
  }
}

/* sans contrainte ni remplaçant : mêmes kilos que recalculer */
function memes(nom, R, e, cas) {
  let a, b;
  try { a = appel('recalculer', R, e); b = appel('compromis', R, e); } catch (x) { regle(nom, false, x.message.slice(0, 200), cas); return; }
  const k = r => r.ok === false ? 'refus' : json([Math.round(r.total * 100), r.lignes.map(l => [l.code, Math.round(l.aCharger * 100)])]);
  regle(nom, k(a) === k(b), `recalculer ${k(a)} / compromis ${k(b)}`, cas);
}
for (numero = 1; numero <= TIRAGES; numero++) {
  const {R, e} = tirage(false);
  if (hasard() < 0.2) e.sansComplement = true;
  memes('sans contrainte : mêmes kilos que recalculer', R, e, e);
}
const LOT1 = require('./donnees/moteur_attendus.json');
numero = 0;
LOT1.cas.filter(c => c.fonction === 'recalculer').forEach(c => memes('cas C du lot 1 : mêmes kilos que recalculer', rationDe(c.ration && c.ration !== 'RATION' ? c.ration : LOT1.RATION), c.entree, c.nom));
Object.keys(echecs).forEach(nom => test('compromis au hasard : ' + nom, () => { const r = echecs[nom]; assert.ok(!r.rates, `${r.rates}/${r.essais} ratés ; ${r.premier}`.replace(/\n/g, ' ')); }));

/* =================== 3. nordSud, mineralMax, message =================== */
function lot(nom, n, f) {
  test(nom, () => { for (let i = 1; i <= n; i++) f(i); });
}
etat = (GRAINE + 1) >>> 0;
lot('nordSud au hasard : nord + sud = total', 500, i => {
  const e = {totalKg: parmi([entier(1, 2400) * 5, Math.round(reel(1, 12000) * 2) / 2, entier(1, 200)])};
  if (hasard() < 0.7) e.resteNordKg = entier(0, 3000);
  if (hasard() < 0.7) e.resteSudKg = entier(0, 3000);
  if (hasard() < 0.4) e.partNordPct = entier(20, 60);
  const r = appel('nordSud', e), d = 'entrée ' + json(e) + ' → ' + json(r);
  assert.strictEqual(r.ok, true, d);
  assert.ok(Math.abs(r.nordKg + r.sudKg - e.totalKg) < 1e-6, 'nord + sud ≠ total : ' + d);
  assert.ok(r.nordKg >= 0 && r.sudKg >= 0, 'négatif : ' + d);
  const rn = e.resteNordKg || 0, rs = e.resteSudKg || 0;
  const brut = (e.totalKg + rn + rs) * (e.partNordPct === undefined ? 35 : e.partNordPct) / 100 - rn;
  const juste = Math.min(e.totalKg, Math.max(0, brut));
  assert.ok(Math.abs(r.nordKg - juste) <= 25 + 1e-6, 'nord loin de ' + juste + ' : ' + d);
  assert.ok(r.nordKg === 0 || r.nordKg === e.totalKg || Math.abs(r.nordKg / 50 - Math.round(r.nordKg / 50)) < 1e-9, 'nord pas au pas de 50 : ' + d);
  assert.ok(Math.abs(r.nordTotalKg - r.nordKg - rn) < 1e-6 && Math.abs(r.sudTotalKg - r.sudKg - rs) < 1e-6, 'totaux par couloir : ' + d);
  const codes = (r.alertes || []).map(a => a.code || a);
  if (brut < -50) assert.ok(codes.includes('NORD_ASSEZ'), 'NORD_ASSEZ absent : ' + d);
  if (brut > e.totalKg + 50) assert.ok(codes.includes('SUD_ASSEZ'), 'SUD_ASSEZ absent : ' + d);
});
lot('mineralMax au hasard : jamais au-dessus de cible + seuil', 500, () => {
  const cible = Math.round(reel(5, 600) * 2) / 2, max = cible * 1.05, r = appel('mineralMax', cible, 5);
  assert.ok(typeof r === 'number' && r <= max + 1e-6 && r > max - 5 - 1e-6, `cible ${cible} → ${r}`);
  assert.ok(Math.abs(r * 2 - Math.round(r * 2)) < 1e-9, `cible ${cible} → ${r} pas au demi-kilo`);
});

const NOMS = ['Foin inventé', 'Orge inventée', 'Minéral inventé', 'Herbe inventée', 'Soja inventé', 'Maïs inventé'];
lot('message au hasard : ni « cumul » ni « cle= »', 300, () => {
  const lignes = melanger(NOMS).slice(0, entier(1, 6)).map(nom => ({nom, kg: entier(1, 9000), cumul: 77771, deja: hasard() < 0.2}));
  const e = {titre: 'Mélangeuse inventée', total: somme(lignes.map(l => l.kg)), lignes};
  if (hasard() < 0.5) e.mineral = {max: entier(10, 300)};
  if (hasard() < 0.5) { e.nordKg = entier(0, 40) * 50; e.sudKg = entier(0, 80) * 50; }
  else if (hasard() < 0.5) e.tournee = [{etape: 'distribuer', nom: 'hangar', kg: 900}, {etape: 'paille', kg: 50}, {etape: 'distribuer', nom: 'box 2', kg: 300}];
  if (hasard() < 0.5) e.lien = 'https://exemple.fr/#m/melangeuse';
  const r = appel('message', e);
  assert.strictEqual(r.ok, true, json(r));
  assert.ok(!/cumul|cle=|77\s?771|undefined|null|NaN/i.test(r.texte), 'texte : ' + json(r.texte));
  lignes.forEach(l => assert.ok(r.texte.includes(l.nom), l.nom + ' absent'));
  assert.ok(e.lien ? r.texte.includes(e.lien) : !/https?:/.test(r.texte), 'lien : ' + json(r.texte));
});
['https://exemple.fr/?cle=abc123#m/melangeuse', 'https://exemple.fr/?a=1&cle=abc123', 'https://exemple.fr/#m/melangeuse?cle=abc123'].forEach(lien =>
  test('message : lien avec clé refusé (' + lien.replace('https://exemple.fr/', '') + ')', () => {
    const r = appel('message', {titre: 'Essai', total: 100, lignes: [{nom: 'Foin inventé', kg: 100}], lien});
    assert.strictEqual(r.ok, false, json(r)); assert.strictEqual(r.code, 'LIEN'); assert.ok(!r.texte, 'texte rendu : ' + r.texte);
  }));

/* =================== 4. comprendre : 40 phrases =================== */
const CTX = J.cas.find(c => c.fonction === 'comprendre').entree.contexte;   // mercredi 10/03/2027 à 10 h
const P = (o) => ({type: 'preparer', ...o});
const taille = kg => P({lot: 'VL_BREHAND', mode: 'taille', totalKg: kg});
const jusqua = (nordH, sudH, cible) => P({lot: 'VL_BREHAND', mode: 'jusqua', nordH, sudH, cible});
const jours = (lotCode, j) => P({lot: lotCode, mode: 'jours', jours: j});
const histo = (lotCode, jour) => ({type: 'historique', ...(lotCode ? {lot: lotCode} : {}), du: jour, au: jour});
const REFUS = {type: 'poids_refuse'};
const PHRASES = [
  ['une mélangeuse de 9000', taille(9000)],
  ['fais 9 000 kilos', taille(9000)],
  ['fais-moi neuf tonnes', taille(9000)],
  ['fais une mélangeuse de dix tonnes et demie', taille(10500)],
  ['10 500 pour la mélangeuse', taille(10500)],
  ['il reste 2 h 30, assez jusqu\'à demain 8 h', jusqua(2.5, 2.5, '2027-03-11T08:00')],
  ['tranquille jusqu\'à 15 h, il reste 1 h', jusqua(1, 1, '2027-03-10T15:00')],
  ['tranquille jusqu\'à 8 h, il reste 3 h', jusqua(3, 3, '2027-03-11T08:00')],
  ['il reste 4 heures au sud et 2 heures au nord, jusqu\'à demain 9 h', jusqua(2, 4, '2027-03-11T09:00')],
  ['je veux que ça tienne jusqu\'à samedi matin', P({mode: 'jusqua', cible: null}), ['cible']],
  ['avec 10 tonnes on tient jusqu\'à quelle heure', P({mode: 'inverse', totalKg: 10000})],
  ['prémix pour un jour', jours('PREMIX', 1)],
  ['prémix des génisses pour deux jours et demi', jours('PREMIX', 2.5)],
  ['prépare le prémix Magalo pour 2 jours', jours('PREMIX', 2)],
  ['les jaunisses du hangar pour 2 jours', jours('PREMIX', 2)],
  ['Plémy pour 3 jours', jours('GEN_PLEMY', 3)],
  ['mélangeuse Plémi pour 2 jours', jours('GEN_PLEMY', 2)],
  ['la mélangeuse de plein midi pour un jour', jours('GEN_PLEMY', 1)],
  ['j\'ai chargé 300 kg de foin', REFUS],
  ['j\'ai mis 2 340 de Plémy', REFUS],
  ['j\'ai mis 140 kilos de minéral', REFUS],
  ['qu\'est-ce que j\'ai distribué hier ?', histo(null, '2027-03-09')],
  ['qu\'est-ce que j\'ai distribué lundi ?', histo(null, '2027-03-08')],
  ['combien de kilos lundi à Plémy ?', histo('GEN_PLEMY', '2027-03-08')],
  ['combien j\'ai distribué mercredi ?', histo(null, '2027-03-10')],
  ['il ne reste que 530 kg de soja, fais 10 tonnes', P({mode: 'taille', totalKg: 10000, stocks: [{code: 'A905', kg: 530}]})],
  ['fais 9 tonnes, il me reste 200 kg au nord et 500 au sud', P({mode: 'taille', totalKg: 9000, resteNordKg: 200, resteSudKg: 500})],
  ['il reste 1 h au nord et 3 h au sud, jusqu\'à demain 7 h', jusqua(1, 3, '2027-03-11T07:00')],
  ['prépare-moi 8500 kg pour les vaches', taille(8500)],
  ['salut, ça va ?', {type: 'inconnu'}],
];
/* pièges : une fonction qui dit ce qui est faux (chaîne vide = bon). Mieux vaut « pas sûr » (null + incertains) qu'un chiffre faux. */
const vide = v => v === null || v === undefined;
const doute = (r, champ) => vide(r[champ]) && (r.incertains || []).includes(champ);
const nul = (r, ...champs) => champs.filter(c => !vide(r[c]) && !(Array.isArray(r[c]) && !r[c].length)).map(c => c + ' inventé : ' + json(r[c])).join(' ; ');
const total = (r, kg) => r.type === 'preparer' && (r.totalKg === kg || doute(r, 'totalKg')) ? '' : 'attendu ' + kg + ' ou « pas sûr », reçu ' + r.type + ' ' + json(r.totalKg);
const tous = (...l) => l.filter(Boolean).join(' ; ');
const PIEGES = [
  ['pas 9 tonnes, 10', r => total(r, 10000)],
  ['fais 10 tonnes avec le silo 4', r => tous(total(r, 10000), r.totalKg === 10000 ? '' : 'le total est clair', nul(r, 'stocks', 'resteNordKg', 'resteSudKg', 'nordH', 'sudH'))],
  ['prépa box 3 pour 2 jours', r => tous(nul(r, 'totalKg', 'stocks', 'nordH', 'sudH', 'resteNordKg', 'resteSudKg'), vide(r.jours) || r.jours === 2 ? '' : 'jours ' + r.jours)],
  ['le box 2 à 14 kilos de matière sèche', r => nul(r, 'totalKg', 'stocks', 'jours', 'nordH', 'sudH', 'resteNordKg', 'resteSudKg')],
  ['9 ou 10 tonnes, je sais pas', r => doute(r, 'totalKg') ? '' : 'attendu « pas sûr », reçu ' + json([r.totalKg, r.incertains])],
  ['fais 9 tonnes, non finalement 9 500', r => total(r, 9500)],
  ['il reste 2 ou 3 heures, jusqu\'à demain 8 h', r => tous(nul(r, 'nordH', 'sudH'), (r.incertains || []).some(x => /nordH|sudH/.test(x)) ? '' : 'pas dit « pas sûr » : ' + json(r.incertains))],
  ['silo 4 : il en reste 800 kg, fais 9 tonnes', r => tous(total(r, 9000), nul(r, 'resteNordKg', 'resteSudKg', 'nordH', 'sudH'),
    json(r.stocks) === json([{code: 'A907', kg: 800}]) || (r.incertains || []).includes('stocks') ? '' : 'stock du silo 4 perdu ou faux : ' + json(r.stocks))],
  ['il reste 700 kg au sud, tranquille jusqu\'à demain 8 h', r => tous(r.mode === 'jusqua' && r.resteSudKg === 700 && r.cible === '2027-03-11T08:00' ? '' : json([r.mode, r.resteSudKg, r.cible]), nul(r, 'totalKg', 'stocks'))],
  ['j\'ai pas encore chargé, fais 9 tonnes', r => tous(total(r, 9000), r.totalKg === 9000 ? '' : 'le total est clair')],
];
test('comprendre : 40 phrases dont 10 pièges', () => assert.strictEqual(PHRASES.length + PIEGES.length + ':' + PIEGES.length, '40:10'));
PHRASES.forEach(([t, att, incertains]) => test('comprendre « ' + t + ' »', () => {
  const r = appel('comprendre', t, CTX);
  assert.strictEqual(r.ok, true, json(r));
  const m = ecart(r, att, 'sortie');
  assert.ok(!m, m);
  (incertains || []).forEach(x => assert.ok((r.incertains || []).includes(x), 'incertains sans « ' + x + ' » : ' + json(r.incertains)));
}));
PIEGES.forEach(([t, f]) => test('comprendre, piège « ' + t + ' »', () => {
  const r = appel('comprendre', t, CTX);
  assert.strictEqual(r.ok, true, json(r));
  const m = f(r);
  assert.ok(!m, m);
}));

/* le numéro d'un box ou d'un silo n'est ni un poids, ni un reste, ni une durée : tout est lu, rien d'incertain */
const propre = (t, att) => test('comprendre, numéros et stock « ' + t + ' »', () => {
  const r = appel('comprendre', t, CTX), m = ecart(r, att, 'sortie');
  assert.ok(!m, m);
  assert.deepStrictEqual(r.incertains, att.incertains || [], 'incertains');
  if (!att.stocks) assert.deepStrictEqual(r.stocks, [], 'stocks');
});
propre('mélangeuse de 10 tonnes avec le box 3', taille(10000));
propre('mélangeuse des vaches et des box 2 et 3, 9 tonnes', taille(9000));
propre('il reste 2 h, box 3 compris, fais 9 tonnes', P({mode: 'taille', totalKg: 9000, nordH: 2, sudH: 2}));
propre('box 2 et 3 en prémix pour 2 jours', jours('PREMIX', 2));
const RESTE4 = kg => P({mode: 'taille', totalKg: 9000, resteNordKg: null, resteSudKg: null, stocks: [{code: 'A907', kg}]});
propre('silo 4, il m\'en reste 800 kg, fais 9 tonnes', RESTE4(800));
propre('silo 4 il n\'en reste que 800 kg, fais 9 tonnes', RESTE4(800));
propre('fais 10 tonnes avec le silo 4 il reste 700 kg au sud', P({mode: 'taille', totalKg: 10000, resteSudKg: 700, resteNordKg: null, incertains: ['resteNordKg']}));
propre('silo 4 : 700 kg au sud et 200 kg au nord il reste, fais 9 tonnes', P({mode: 'taille', totalKg: 9000}));

/* =================== 5. entrées fausses =================== */
const refuse = (nom, f) => test('entrée fausse : ' + nom, () => {
  const r = f();
  assert.strictEqual(r && r.ok, false, 'devait refuser, a rendu ' + json(r).slice(0, 200));
  assert.ok(typeof r.code === 'string' && r.code, 'code absent');
  assert.ok(typeof r.message === 'string' && r.message, 'message absent');
});
const C = J.cas.find(c => c.nom.startsWith('K1 ')).entree, L1 = J.cas.find(c => c.nom.startsWith('L1 ')).entree, L9 = J.cas.find(c => c.nom.startsWith('L9 ')).entree;
const R0 = () => rationDe(J.RATION);
refuse('compromis sans entrée', () => appel('compromis', R0()));
refuse('compromis sans ration', () => appel('compromis', null, C));
refuse('compromis, cibles vides', () => appel('compromis', R0(), {...C, cibles: {}}));
refuse('compromis, cible en texte', () => appel('compromis', R0(), {...C, cibles: {...C.cibles, A901: 'abc'}}));
refuse('compromis, cible négative', () => appel('compromis', R0(), {...C, cibles: {...C.cibles, A901: -500}}));
refuse('compromis, pesée en texte', () => appel('compromis', R0(), {...C, pesees: [{code: 'A901', kg: 'abc'}]}));
refuse('compromis, pesée négative', () => appel('compromis', R0(), {...C, pesees: [{code: 'A901', kg: -5}]}));
refuse('compromis, plafond vide', () => appel('compromis', R0(), {...C, plafondMax: ''}));
refuse('compromis, plafond négatif', () => appel('compromis', R0(), {...C, plafondMax: -1}));
refuse('compromis, stock négatif', () => appel('compromis', R0(), {...C, stocks: {A905: -10}}));
refuse('compromis, stock en texte', () => appel('compromis', R0(), {...C, stocks: {A905: 'peu'}}));
refuse('nordSud vide', () => appel('nordSud', {}));
['', 'abc', -100].forEach(v => refuse('nordSud, total ' + json(v), () => appel('nordSud', {totalKg: v})));
[-5, 'abc'].forEach(v => {
  refuse('nordSud, reste nord ' + json(v), () => appel('nordSud', {totalKg: 8000, resteNordKg: v}));
  refuse('nordSud, reste sud ' + json(v), () => appel('nordSud', {totalKg: 8000, resteSudKg: v}));
});
/* une fonction qui rend un seul nombre rend null si la saisie est fausse (règle de base.js, lot 1) : jamais un objet, jamais 0 */
['', 'abc', -200, null].forEach(v => test('entrée fausse : mineralMax, cible ' + json(v) + ' → null', () => assert.strictEqual(appel('mineralMax', v, 5), null)));
test('entrée fausse : un minéral au plus illisible ne part jamais dans le message', () => {
  const r = appel('message', {titre: 'Essai', total: 100, lignes: [{nom: 'Foin inventé', kg: 100}], mineral: {max: null}});
  assert.strictEqual(r.ok, false, json(r)); assert.ok(!r.texte);
});
refuse('message vide', () => appel('message', {}));
refuse('message, ligne négative', () => appel('message', {titre: 'Essai', total: 100, lignes: [{nom: 'Foin inventé', kg: -100}]}));
refuse('message, kg en texte', () => appel('message', {titre: 'Essai', total: 100, lignes: [{nom: 'Foin inventé', kg: 'abc'}]}));
refuse('comprendre, texte vide', () => appel('comprendre', '', CTX));
refuse('comprendre, que des espaces', () => appel('comprendre', '  \u00a0 ', CTX));
refuse('comprendre, pas un texte', () => appel('comprendre', null, CTX));
test('entrée fausse : comprendre sans contexte, pas d\'exception', () => { appel('comprendre', 'fais 9 tonnes'); });
refuse('premix vide', () => appel('premix', {}));
refuse('premix, jours vides', () => appel('premix', {...L1, jours: ''}));
refuse('premix, jours négatifs', () => appel('premix', {...L1, jours: -1}));
refuse('premix, effectif en texte', () => appel('premix', {...L1, lots: [{...L1.lots[0], effectif: 'abc'}]}));
refuse('premix, effectif négatif', () => appel('premix', {...L1, lots: [{...L1.lots[0], effectif: -3}]}));
refuse('premix, kg MS vide', () => appel('premix', {...L1, lots: [{...L1.lots[0], kgMS: ''}]}));
refuse('premix, MS d\'un aliment en texte', () => appel('premix', {...L1, recette: L1.recette.map((l, i) => i ? l : {...l, ms: 'abc'})}));
refuse('joursPour vide', () => appel('joursPour', {}));
refuse('joursPour, kg négatifs', () => appel('joursPour', {...L9, kg: -1000}));
refuse('joursPour, kg en texte', () => appel('joursPour', {...L9, kg: 'abc'}));

fin();
