/* Arvorik – lot 2 – MOTEUR DE CALCUL « Je pars de… », « J'ai déjà chargé… », « Il m'en manque ». JS pur : navigateur et Node (tests).
   Aucun écran, aucun appel serveur, aucune horloge : tout est donné par l'appelant, rien n'est modifié sur place.
   Mode d'emploi : docs/calcul_lot2.md. Navigateur : ARVORIK.calculs.rationDepart. Node : require('../calculs/ration_depart.js').

   ration = [{cle, nom, code?, ms (%), kgMS (kg de matière sèche par vache et par jour)}]
   plan   = {ok: true, lignes: [{cle, nom, code, ms, kg, kgExact, kgMS}], total, plafond, equilibre, appelle (toujours false), volume, messages, …}
   Erreur de saisie : {ok: false, code, message}. Jamais d'exception pour un chiffre mal tapé.

   Fonctions :
     rationDepuisAppli(base)               V.base de l'appli {cle, aliment, kgBrut, ms} → ration
     changerMS(ration, {cle: ms})          la ration avec la nouvelle matière sèche ; les kg de matière sèche ne bougent pas
     ajusterPlanMS(plan, {cle: ms}, o)     les kilos d'un plan pas commencé, à matière sèche égale
     melangeusePleine(ration, o)           plan de départ : 10 000 kg (ou o.total)
     jeParsDe(ration, depart, o)           depart.type : 'total' | 'poids' | 'stock' | 'jours' | 'heures' | 'fin'
     duree(plan, conso)                    combien de temps ça tient, date de fin
     dejaCharge(plan, pesees, o)           reprend un chargement commencé (moteur unique s'il est là)
     choixManque(plan, cle, o)             ce qu'on a le droit de proposer
     ilMenManque(plan, {cle, kg, choix, par?}, o)   choix : 'remplacer' | 'plus_petit' | 'enregistrer'
     alerteVolume(lignes, o)               total + 2 × (foin + paille) > 11 700
     plafondPour(apresUnTrop, o)           le plafond préparé, ou celui de la correction après un trop

   Règles (cahier des charges v2, partie 3) :
   1. Les proportions de matière sèche de la ration passent avant le remplissage. Un total n'est jamais imposé par le calcul.
   2. Deux réglages passés par l'appelant (o.reglages.cap et capMax) : ce qu'on prépare au plus, et jusqu'où on monte après une erreur de
      chargement. On ne passe jamais le second : meilleur compromis, écart dit en kg par vache, jamais de report sur la mélangeuse suivante.
   3. Remplacement à matière sèche égale : maïs ↔ maïs, foin ↔ paille, rien d'autre.
   4. Arrondis de l'appli (modules/melangeuse.js, planDeTotal) : au kilo dès 100 kg, au dixième en dessous ; sous 0,5 kg, la ligne n'est pas
      chargée (elle est dite dans « ignores »). Au plafond, le trop-plein d'arrondi est retiré du plus gros aliment encore libre. */
(function () {
'use strict';
const D = {};
const CAP_PREPARE_DEFAUT = 10000, CAP_ERREUR_DEFAUT = 11000;   // derniers replis : les vraies valeurs sont des réglages, données par l'appelant
const SEUIL_PCT = 3;                                            // écart négligeable
const REGLAGES = {tolerance: 2, tolerancePetits: 5, petitsKg: 100, petitsCodes: [], cap: CAP_PREPARE_DEFAUT, capMax: CAP_ERREUR_DEFAUT, volumeSeuil: 11700};   // défauts de l'appli

/* ---------- COPIE À L'IDENTIQUE de modules/melangeuse.js (v0.6.4) : tolérance et ancien calcul après un trop (compenserAvant).
   Ne sert que si le moteur unique n'est pas chargé. Il ne dit plus rien lui-même : dejaCharge fait les phrases et tient le plafond. ---------- */
function estPetit(l, cible, s) { return cible < s.petitsKg || estAdditif(l) || s.petitsCodes.includes(l.code); }
function toleranceDe(l, cible, s) { return estPetit(l, cible, s) ? s.tolerancePetits : s.tolerance; }
const TOL_VL_KG = 10;
const estAdditif = l => !!l.lot || /z[ée]o|booster|kaolin|additif/i.test(String(l.aliment || ''));
const estVL = t => t.calcul === 'appli' || (t.lots || []).includes('VL_BREHAND');
const plancherVL = (t, l) => estVL(t) && !estAdditif(l);
const toleranceKg = (t, l, cible, s) => Math.max(cible * toleranceDe(l, cible, s) / 100, plancherVL(t, l) ? TOL_VL_KG : 0);
function compenser(t, ch, base, s) {
  const prevu = base.reduce((a, x) => a + x, 0);
  const out = {cibles: base.slice(), k: 1, kr: 1, cause: '', causeI: -1, prevuTrop: 0, trop: [], plafond: false, plafondKg: 0, equilibre: 'possible', appelle: false, besoin: 0, charge: 0, reste: prevu, total: prevu};
  if (!ch) return out;
  const L = ch.lignes || [], rang = i => Number(L[i].seq) || i + 1, C = out.cibles;
  const faits = base.map((c, i) => i).filter(i => L[i]).sort((a, b) => rang(a) - rang(b)), vus = new Set();
  const plafond = Math.max(Number(t.plafondMax) || (s && s.capMax) || CAP_ERREUR_DEFAUT, prevu);
  const resteDe = X => X.reduce((a, c, j) => a + (vus.has(j) ? 0 : c), 0);
  let kMax = 1;
  faits.forEach(i => {
    const net = Number(L[i].net) || 0;
    vus.add(i); out.charge += net;
    if (t.calcul !== 'appli' || !(base[i] > 0) || !(net > C[i] + toleranceKg(t, t.lignes[i], C[i], s))) {
      if (out.appelle && out.charge + resteDe(C) <= plafond + 0.5) out.appelle = false;   // un manque a refait de la place
      return;
    }
    const k = net / base[i], resteBase = resteDe(base);
    out.appelle = out.charge + resteBase > plafond + 0.5;
    out.k = k; out.cause = t.lignes[i].aliment; out.causeI = i; out.prevuTrop = C[i]; out.trop.push(i); kMax = Math.max(kMax, k);
    const kr = resteBase > 0 ? Math.max(1, Math.min(k, (plafond - out.charge) / resteBase)) : 1;
    if (resteBase > 0) { out.kr = kr; base.forEach((c, j) => { if (!vus.has(j)) C[j] = c * kr; }); }
    if (resteBase > 0 ? kr < k - 1e-9 : out.charge > plafond) { out.plafond = true; out.plafondKg = plafond; }
  });
  out.reste = base.reduce((a, c, i) => a + (L[i] ? 0 : C[i]), 0);
  out.total = out.charge + out.reste;
  if (out.plafond) { out.equilibre = 'impossible'; out.besoin = prevu * kMax; }
  faits.forEach(i => { if (L[i].cible !== undefined) C[i] = L[i].cible; });   // aliment chargé : la cible montrée au moment de sa pesée
  return out;
}
/* ---------- fin de la copie ---------- */

/* ---------- petits outils ---------- */
const norm = s => String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const num = v => {   // 1125, « 1 125 », « 33,8 » ; sinon null (jamais 0 à la place d'un chiffre illisible)
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const t = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const erreur = (code, message) => ({ok: false, code, message});
const somme = (l, f) => l.reduce((a, x) => a + f(x), 0);
const arr = x => x >= 100 ? Math.round(x) : Math.round(x * 10) / 10;
const kgT = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + ' kg';
/* un plafond vide ou illisible ne remplace pas le repli */
const regl = o => {
  const s = Object.assign({}, REGLAGES, o && o.reglages);
  ['cap', 'capMax'].forEach(k => { s[k] = num(s[k]) > 0 ? num(s[k]) : REGLAGES[k]; });
  s.capMax = Math.max(s.cap, s.capMax);
  return s;
};
const msOk = m => m !== null && m > 0 && m <= 100;

/* famille de remplacement : donnée (famille: 'mais' | 'fibre' | '') ou lue dans le nom. « Mélange orge/maïs », maïs grain, farine : aucune. */
function famille(l) {
  if (l.famille !== undefined && l.famille !== null) return l.famille;
  const n = norm(l.nom || l.aliment);
  if (/^(ensilage (de |d')?)?mais\b/.test(n) && !/grain|farine|epi\b|humide|semoule|gluten|dreche|tourteau/.test(n)) return 'mais';
  return /^(foin|paille)\b/.test(n) ? 'fibre' : '';
}

/* aliments sans lesquels Kevin doit décider : soja (correcteur) et minéral. Le rôle sert aussi au voyant (calculs/equilibre.js). */
function role(l) {
  if (l.role !== undefined && l.role !== null) return l.role;
  const f = famille(l), n = norm(l.nom || l.aliment); if (f) return f;
  return /\bmineral/.test(n) ? 'mineral' : /soja|\bsoy\b|soypass|correcteur/.test(n) ? 'soja' : /\borge\b/.test(n) ? 'orge' : '';
}
const virgule = x => String(Math.round(x * 100) / 100).replace('.', ',');
const conseil = o => (o && o.kevin) ? 'À toi de décider.' : 'Je fais au mieux avec ce qu\'il y a.';
/* écart par vache : o.brutVache (kg bruts par vache et par jour), o.ration, ou les vachesJour du plan ; inconnu : on ne l'invente pas */
function brutParVache(plan, o, total) {
  if (o && num(o.brutVache) > 0) return num(o.brutVache);
  const r = o && o.ration ? lireRation(o.ration) : null;
  if (r && r.ok) return r.brut;
  return plan && num(plan.vachesJour) > 0 ? total / num(plan.vachesJour) : null;
}
const parVache = (ecart, total, brut) => brut > 0 && total > 0 ? ' : ' + virgule(Math.abs(ecart) * brut / total) + ' kg par vache' : '';

function lireRation(ration) {
  if (!Array.isArray(ration) || !ration.length) return erreur('RATION', 'La ration de base est vide.');
  const l = [], vus = new Set();
  for (const a of ration) {
    const ms = num(a.ms), kgMS = num(a.kgMS), nom = a.nom || a.aliment || a.cle, cle = String(a.cle || '');
    if (!cle || vus.has(cle)) return erreur('RATION', 'Ration de base : aliment sans clé, ou en double (' + nom + ').');
    vus.add(cle);
    if (kgMS === null || kgMS < 0) return erreur('RATION', nom + ' : quantité de matière sèche illisible.');
    if (kgMS === 0) continue;
    if (!msOk(ms)) return erreur('MS', nom + ' : matière sèche illisible.');
    l.push(Object.assign({}, a, {cle, nom, ms, kgMS, brut: kgMS / (ms / 100)}));
  }
  return l.length ? {ok: true, lignes: l, brut: somme(l, x => x.brut), kgMS: somme(l, x => x.kgMS)} : erreur('RATION', 'La ration de base est vide.');
}

function lirePlan(plan) {
  const l = plan && plan.lignes;
  if (!Array.isArray(l) || !l.length) return erreur('PLAN', 'Aucune mélangeuse de départ.');
  const vus = new Set(), out = [];
  for (const a of l) {
    const kg = num(a.kgExact !== undefined ? a.kgExact : a.kg !== undefined ? a.kg : a.cible), nom = a.nom || a.aliment || a.cle, cle = String(a.cle || '');
    if (!cle || vus.has(cle)) return erreur('PLAN', 'Mélangeuse de départ : aliment sans clé, ou en double (' + nom + ').');
    if (kg === null || kg < 0) return erreur('PLAN', nom + ' : poids prévu illisible.');
    vus.add(cle); out.push(Object.assign({}, a, {cle, nom, kg, ms: num(a.ms)}));
  }
  const total = somme(out, x => x.kg);
  return total > 0 ? {ok: true, lignes: out, total} : erreur('PLAN', 'La mélangeuse de départ est vide.');
}

/* lignes (poids exacts) → plan rendu. fixes : clés dont le poids est imposé ou déjà chargé, jamais retouchées par les arrondis. */
function rendre(lignes, plafond, s, o, fixes) {
  const exact = somme(lignes, l => l.kg), ignores = [], out = [];
  lignes.forEach(l => {
    if (!(l.kg > 0.5) && !(fixes && fixes.has(l.cle))) { if (l.kg > 0) ignores.push(l.cle); return; }
    const x = {cle: l.cle, nom: l.nom, code: l.code || '', ms: l.ms === undefined ? null : l.ms, kg: arr(l.kg), kgExact: l.kg};
    ['lot', 'famille', 'chargeKg', 'resteKg', 'prevuKg', 'horsPlan'].forEach(k => { if (l[k] !== undefined) x[k] = l[k]; });
    out.push(x);
  });
  const libres = out.filter(l => !(fixes && fixes.has(l.cle))), exces = Math.round((somme(out, l => l.kg) - plafond) * 10) / 10;
  if (exces > 0 && exact <= plafond + 1e-6 && libres.length) { const g = libres.reduce((a, l) => l.kg > a.kg ? l : a); g.kg = Math.round((g.kg - exces) * 10) / 10; }
  out.forEach(l => { l.kgMS = l.ms ? Math.round(l.kg * l.ms / 10) / 10 : null; if (l.resteKg !== undefined) l.resteKg = Math.max(0, Math.round((l.kg - l.chargeKg) * 10) / 10); });
  const total = Math.round(somme(out, l => l.kg) * 10) / 10;
  const p = Object.assign({ok: true, lignes: out, total, plafond, auDessusDuPlafondKg: Math.max(0, Math.round((total - plafond) * 10) / 10), equilibre: 'possible', appelle: false, ignores, messages: []}, o);
  p.volume = alerteVolume(out, {reglages: s});
  if (p.volume.alerte) p.messages.push('Trop de foin et de paille : la mélangeuse risque d\'être pleine avant la fin.');
  return p;
}
const plusPetitAlimentZero = 'Avec 0 kg, il n\'y a pas de mélangeuse à ces proportions.';

/* ---------- plafonds et volume ---------- */
function plafondPour(apresUnTrop, o) { const s = regl(o); return apresUnTrop ? Math.max(s.cap, s.capMax) : s.cap; }

function alerteVolume(lignes, o) {
  const s = regl(o), l = Array.isArray(lignes) ? lignes : (lignes && lignes.lignes) || [];
  const total = somme(l, x => num(x.kg) || 0), fibre = somme(l, x => famille(x) === 'fibre' ? num(x.kg) || 0 : 0), indice = Math.round(total + 2 * fibre);
  return {indice, seuil: s.volumeSeuil, fibreKg: Math.round(fibre), alerte: total + 2 * fibre > s.volumeSeuil};
}

/* ---------- ration, matière sèche ---------- */
function rationDepuisAppli(base) {
  return (base || []).filter(b => num(b.kgBrut) > 0.001).map(b => ({cle: String(b.cle || b.code || norm(b.aliment)), nom: b.aliment, code: b.code || '', ms: num(b.ms), kgMS: num(b.ms) === null ? null : num(b.kgBrut) * num(b.ms) / 100}));
}

function lireMS(lignes, ms) {
  const c = {};
  for (const k of Object.keys(ms || {})) {
    const v = num(ms[k]), l = lignes.find(x => String(x.cle) === k);
    if (!l) return erreur('ALIMENT', 'Cet aliment n\'est pas dans la ration (' + k + ').');
    if (v === null || v < 5 || v > 95) return erreur('MS', (l.nom || k) + ' : matière sèche entre 5 et 95 %.');   // bornes du serveur (mel_nombre_)
    c[k] = v;
  }
  return {ok: true, c};
}
function changerMS(ration, ms) {
  const r = lireRation(ration); if (!r.ok) return r;
  const m = lireMS(ration, ms); if (!m.ok) return m;
  return {ok: true, ration: ration.map(a => Object.assign({}, a, m.c[a.cle] === undefined ? {} : {ms: m.c[a.cle]}))};
}
/* Décision de la direction (point 9) : jamais pendant un chargement. o.commence, ou des kilos déjà chargés dans le plan : refusé. */
function ajusterPlanMS(plan, ms, o) {
  const p = lirePlan(plan); if (!p.ok) return p;
  if ((o && o.commence) || p.lignes.some(l => num(l.chargeKg) > 0)) return erreur('CHARGEMENT', 'Chargement commencé : la nouvelle matière sèche vaut pour la mélangeuse suivante.');
  const m = lireMS(p.lignes, ms); if (!m.ok) return m;
  const s = regl(o), plafond = plafondDe(plan, s, o);
  for (const k of Object.keys(m.c)) if (!msOk(p.lignes.find(l => l.cle === k).ms)) return erreur('MS', 'Matière sèche d\'avant inconnue : ' + k + '.');
  const l = p.lignes.map(x => m.c[x.cle] === undefined ? x : Object.assign({}, x, {kg: x.kg * x.ms / m.c[x.cle], ms: m.c[x.cle]}));
  const total = somme(l, x => x.kg), f = Math.min(1, plafond / total);
  const r = rendre(l.map(x => Object.assign({}, x, {kg: x.kg * f, prevuKg: undefined})), plafond, s, {reduit: f < 1, manqueKg: Math.round(total - total * f)});
  if (f < 1) r.messages.push('Avec cette matière sèche il faudrait ' + kgT(total) + '. La mélangeuse s\'arrête à ' + kgT(plafond) + ', mêmes proportions.');
  return r;
}
const plafondDe = (plan, s, o) => num(o && o.plafond) || num(plan && plan.plafond) || s.cap;

/* ---------- plan de départ ---------- */
function melangeusePleine(ration, o) {
  const r = lireRation(ration); if (!r.ok) return r;
  const s = regl(o), plafond = plafondDe(null, s, o), voulu = o && o.total !== undefined ? num(o.total) : plafond;
  if (!(voulu > 0)) return erreur('KG', 'Total illisible.');
  return aTotal(r, voulu, plafond, s, null);
}
/* ration à un total ; au-dessus du plafond : on s'arrête au plafond, mêmes proportions */
function aTotal(r, voulu, plafond, s, impose, extra) {
  const total = Math.min(voulu, plafond), coupe = voulu > plafond + 1e-6;
  const p = rendre(r.lignes.map(l => Object.assign({}, l, {kg: impose && !coupe && l.cle === impose.cle ? impose.kg : total * l.brut / r.brut})), plafond, s,
    Object.assign({plafonne: coupe, besoinKg: Math.round(voulu), manqueKg: Math.max(0, Math.round(voulu - total)), vachesJour: Math.round(total / r.brut * 10) / 10}, extra), impose && !coupe ? new Set([impose.cle]) : null);
  if (coupe) p.messages.push('Il faudrait ' + kgT(voulu) + '. La mélangeuse s\'arrête à ' + kgT(plafond) + ', mêmes proportions. Il manque ' + kgT(voulu - total) + '.');
  return p;
}

/* ---------- durée : mêmes formules que avantCalcul (modules/melangeuse.js) ----------
   conso = {vaches, kgVacheH? (kg brut par vache et par heure, mesuré), margePct? (3), prepaKg?, resteAugeKg?, distribution?, augeVide?, refusJetes?}
   Sans kgVacheH : la ration de base, soit totalMS par vache et par jour. Dates « AAAA-MM-JJTHH:MM », heure de la ferme. */
const minutes = t => { const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(t || '')); if (!m) return null; const x = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), d = new Date(x); return d.getUTCDate() === +m[3] && d.getUTCMonth() === +m[2] - 1 && +m[4] < 24 && +m[5] < 60 ? x / 6e4 : null; };
const dateDe = m => new Date(Math.round(m) * 6e4).toISOString().slice(0, 16);

function lireConso(c, brutVacheJour) {
  if (!c) return erreur('VACHES', 'Combien de vaches ?');
  const v = num(c.vaches), marge = c.margePct === undefined ? 3 : num(c.margePct), donne = c.kgVacheH !== undefined && c.kgVacheH !== null;
  const h = donne ? num(c.kgVacheH) : brutVacheJour / 24, prepa = c.prepaKg === undefined ? 0 : num(c.prepaKg), reste = c.resteAugeKg === undefined ? 0 : num(c.resteAugeKg);
  if (!(v > 0)) return erreur('VACHES', 'Combien de vaches ?');
  if (!(h > 0) || marge === null || marge < 0) return erreur('CONSO', 'Consommation des vaches illisible.');
  if (prepa === null || prepa < 0 || reste === null || reste < 0) return erreur('KG', 'Poids illisible (prépa ou reste à l\'auge).');
  if (c.augeVide && reste > 0) return erreur('AUGE', 'Donne l\'heure où l\'auge est vide, ou les kilos qui restent, pas les deux.');
  const d = c.distribution ? minutes(c.distribution) : null, a = c.augeVide ? minutes(c.augeVide) : null;
  if ((c.distribution && d === null) || (c.augeVide && a === null)) return erreur('DATE', 'Date ou heure illisible.');
  /* règle du serveur (mel_vlCalcul_) : la ration compte à partir de l'auge vide si elle l'est après la distribution, à moins de 12 h, et si les refus ne sont pas jetés */
  const debut = d !== null && a !== null && !c.refusJetes && a > d && a < d + 720 ? a : d;
  return {ok: true, C: h * v * (1 + marge / 100), prepa, reste, distribution: d, debut, source: donne ? 'mesure' : 'base'};
}
function tenir(totalKg, c) {
  const mange = Math.max(0, totalKg - c.prepa), h = mange / c.C, hReste = c.reste / c.C;
  return {heures: Math.round(h * 10) / 10, heuresAvecReste: Math.round((h + hReste) * 10) / 10, kgPourLesVaches: Math.round(mange), source: c.source, fin: c.debut === null ? null : dateDe(c.debut + (h + hReste) * 60)};
}
function duree(plan, conso) {
  const p = lirePlan(plan); if (!p.ok) return p;
  let brut = 0;
  if (!conso || conso.kgVacheH === undefined || conso.kgVacheH === null) {   // sans mesure : même matière sèche par vache que la ration de base
    const kgMS = num(conso && conso.kgMSVacheJour);
    if (!(kgMS > 0) || p.lignes.some(l => l.kg > 0 && !msOk(l.ms))) return erreur('CONSO', 'Il faut la consommation des vaches (kg par vache et par heure, ou kg de matière sèche par jour).');
    brut = kgMS / (somme(p.lignes, l => l.kg * (l.ms || 0) / 100) / p.total);
  }
  const c = lireConso(conso, brut); return c.ok ? Object.assign({ok: true}, tenir(p.total, c)) : c;
}

/* ---------- (a) « Je pars de… » ---------- */
function jeParsDe(ration, depart, o) {
  const r = lireRation(ration); if (!r.ok) return r;
  const s = regl(o), plafond = plafondDe(null, s, o), t = depart && depart.type, conso = o && o.conso;
  let c = null, p;
  if (conso) { c = lireConso(conso, r.brut); if (!c.ok) return c; }
  if (t === 'total') {   // point 3 : « un total en kg ». Jamais rempli d'avance : case vide = erreur KG
    const voulu = num(depart.kg);
    if (!(voulu > 0)) return erreur('KG', 'Combien de kilos au total ?');
    p = aTotal(r, voulu, plafond, s, null, {depart: {type: t, kg: voulu}});
    if (p.plafonne) p.messages = p.messages.filter(m => !/^Il faudrait/.test(m)).concat(kgT(plafond) + ' au plus dans une mélangeuse : elle s\'arrête là.');
  } else if (t === 'poids' || t === 'stock') {
    const l = r.lignes.find(x => x.cle === String(depart.cle)), kg = num(depart.kg);
    if (!l) return erreur('ALIMENT', 'Cet aliment n\'est pas dans la ration.');
    if (kg === null || kg < 0) return erreur('KG', l.nom + ' : poids illisible.');
    if (kg === 0) return erreur('RIEN', l.nom + ' : ' + plusPetitAlimentZero);
    const voulu = kg * r.brut / l.brut, coupe = voulu > plafond + 1e-6;
    p = aTotal(r, voulu, plafond, s, {cle: l.cle, kg}, {depart: {type: t, cle: l.cle, kg}});
    if (coupe) {
      const max = plafond * l.brut / r.brut;
      p.depart.kgAuPlafond = Math.round(max);
      if (t === 'stock') p.messages = p.messages.filter(m => !/^Il faudrait/.test(m)).concat('Le stock dépasse une mélangeuse : ' + kgT(plafond) + ', il restera ' + kgT(kg - max) + ' de ' + l.nom + '.');
      else { p.equilibre = 'impossible'; p.messages.push('Équilibre pas possible avec ' + kgT(kg) + ' de ' + l.nom + ' : ' + kgT(max) + ' au plus dans une mélangeuse de ' + kgT(plafond) + '.'); }
    }
  } else if (t === 'jours' || t === 'heures' || t === 'fin') {
    if (!c) return erreur('VACHES', 'Combien de vaches ?');
    let h, K;
    if (t === 'fin') {
      const f = minutes(depart.jusqua);
      if (f === null || c.debut === null) return erreur('DATE', 'Il faut l\'heure de distribution et la date de fin.');
      h = (f - c.debut) / 60; if (!(h > 0)) return erreur('DATE', 'La date de fin est avant le début.');
      K = h * c.C - c.reste; if (!(K > 0)) return erreur('RIEN', 'Ce qui reste à l\'auge suffit jusque-là.');
    } else {
      const n = num(depart.valeur); if (!(n > 0)) return erreur('DUREE', 'Durée illisible.');
      h = t === 'jours' ? n * 24 : n; K = h * c.C;
    }
    p = aTotal(r, K + c.prepa, plafond, s, null, {depart: {type: t, heures: Math.round(h * 10) / 10}});
  } else return erreur('DEPART', 'Tu pars de quoi ?');
  p.duree = c ? tenir(p.total, c) : null;
  return p;
}

/* ---------- (c) « J'ai déjà chargé… » : pesees = [{cle, kg, nom?, ms?}] dans l'ordre donné ; un aliment hors plan est compté, rien n'est rattrapé.
   Toujours donner le plan de DÉPART et TOUTES les pesées (pas le plan rendu par l'appel d'avant).
   auDessusDuPlafondKg > 0 avec equilibre « possible » : petit écart toléré de quelques kilos, comme dans l'appli. ---------- */
function lirePesees(pesees) {
  const vus = new Set(), out = [];
  for (const x of pesees || []) {
    const cle = String((x && x.cle) || ''), kg = num(x && x.kg);
    if (!cle || vus.has(cle)) return erreur('DOUBLE', 'Aliment sans nom, ou donné deux fois : ' + cle + '.');
    if (!(kg > 0)) return erreur('KG', (x.nom || cle) + ' : poids illisible.');
    vus.add(cle); out.push(Object.assign({}, x, {cle, kg}));
  }
  return {ok: true, l: out};
}
/* le moteur unique (calculs/moteur.js), s'il est chargé : c'est lui qui recalcule */
function moteurUnique() {
  const g = typeof globalThis !== 'undefined' ? globalThis : window, M = g.ARV_MOTEUR;
  return M && (typeof M.compromis === 'function' || typeof M.recalculer === 'function') ? M : null;
}
/* → {kg: {cle: kilos dans la mélangeuse à la fin}, total, trop, equilibre, besoin, messages} ; null : moteur absent ou refus (on calcule ici) */
function parLeMoteur(M, plan, lignes, q, capMax, brut, o) {
  const pese = {}; q.forEach(x => { pese[x.cle] = x.kg; });
  const prevus = lignes.filter(l => !l.horsPlan), hors = somme(lignes.filter(l => l.horsPlan), l => pese[l.cle] || 0), cibles = {}, categories = {};
  prevus.forEach(l => { cibles[l.cle] = l.kg; categories[l.cle] = famille(l) === 'fibre' ? 'fibre' : role(l) === 'mineral' ? 'mineral' : 'autre'; });
  const R = {ok: true, brutVache: brut || 1, lignes: prevus.map((l, i) => Object.assign({code: l.cle, nom: l.nom, ordre: i + 1, ms: l.ms || 0}, l.compensePar ? {compensePar: l.compensePar} : {}, l.maxBrut > 0 ? {maxBrut: l.maxBrut} : {}))};
  /* ce qui n'était pas prévu prend de la place, et rien d'autre */
  const c = (M.compromis || M.recalculer)(R, {cibles, pesees: q.filter(x => cibles[x.cle] !== undefined).map(x => ({code: x.cle, kg: x.kg})), plafondMax: capMax - hors,
    seuilPct: SEUIL_PCT, seuilMineralPct: o && o.mineralPct, categories, nonCompletables: o && o.nonCompletables, stocks: o && o.stocks});
  if (!c || c.ok === false || !Array.isArray(c.lignes)) return null;
  const change = Math.abs(c.kApplique - 1) > 1e-9 || !!(o && o.stocks) || c.lignes.some(x => x.complement || x.etat === 'compense');
  const kg = {}; lignes.forEach(l => { kg[l.cle] = pese[l.cle] || l.kg; });
  /* rien ne change : les kilos du plan restent ceux du plan (le moteur les arrondirait) */
  if (change) c.lignes.forEach(x => { kg[x.code] = x.charge + x.aCharger; });
  const total = somme(lignes, l => kg[l.cle]), k = c.kBesoin !== undefined ? c.kBesoin : c.k;
  const haut = total > capMax + 0.5, impossible = haut || c.lignes.some(x => x.etat === 'exces' || x.etat === 'manque');
  const messages = (c.alertes || []).filter(a => !(hors && a.code === 'PLAFOND_ATTEINT')).map(a => a.texte)
    .concat(c.lignes.filter(x => x.etat === 'negligeable' && Math.abs(x.ecartKg) >= 0.5).map(x => x.texte));
  if (hors && (c.alertes || []).some(a => a.code === 'PLAFOND_ATTEINT')) messages.unshift('Mélangeuse limitée à ' + kgT(capMax) + (haut ? ' : ne charge plus rien.' : ' : charge les nouveaux poids.'));
  return {kg, total, equilibre: impossible ? 'impossible' : 'possible', besoin: impossible ? k * somme(prevus, l => l.kg) + hors : total,
    trop: k > 1 ? q.filter(x => cibles[x.cle] > 0 && x.kg / cibles[x.cle] > k - 1e-9).map(x => x.cle) : [],
    messages: brut ? messages : messages.map(m => m.replace(/ : (moins de )?[\d,]+ kg par vache| \([^()]*par vache\)/g, ''))};
}
/* sans le moteur : l'ancien calcul, avec le plafond tenu et les écarts dits */
function parLeSecours(plan, lignes, q, capMax, brut, s, o) {
  const t = {calcul: o && o.autreLot ? undefined : 'appli', lots: o && o.autreLot ? [] : ['VL_BREHAND'], plafondMax: capMax, lignes: lignes.map(l => ({aliment: l.nom, code: l.code, lot: l.lot}))};
  const base = lignes.map(l => l.kg), ch = {lignes: lignes.map(l => { const n = q.findIndex(x => x.cle === l.cle); return n < 0 ? null : {net: q[n].kg, seq: n + 1}; })};
  const r = compenser(t, ch, base, s), C = r.cibles.slice();
  /* ça ne tient pas : ce qui reste à charger est réduit, jamais reporté */
  const haut = r.total > capMax + 0.5;
  if (haut && r.reste > 0) { const f = Math.max(0, (capMax - r.charge) / r.reste); C.forEach((c, i) => { if (!ch.lignes[i]) C[i] = c * f; }); }
  const kg = {}; lignes.forEach((l, i) => { kg[l.cle] = ch.lignes[i] ? ch.lignes[i].net : C[i]; });
  const total = somme(lignes, l => kg[l.cle]), impossible = r.plafond || haut;
  /* écarts : par rapport à la taille que la mélangeuse aura vraiment */
  const sur = lignes.map((l, i) => i).filter(i => !lignes[i].horsPlan), aFaire = sur.filter(i => !ch.lignes[i] && base[i] > 0), ref = aFaire.length ? aFaire : sur.filter(i => !r.trop.includes(i));
  const coef = somme(ref, i => base[i]) > 0 ? somme(ref, i => kg[lignes[i].cle]) / somme(ref, i => base[i]) : 1, messages = [];
  if (t.calcul === 'appli') sur.forEach(i => {
    const l = lignes[i], voulu = (aFaire.length && !ch.lignes[i] ? Math.max(1, r.kr) : coef) * base[i], ecart = kg[l.cle] - voulu;
    if (Math.abs(ecart) < 0.5 || (!ch.lignes[i] && ecart > 0)) return;
    const loin = Math.abs(ecart) > Math.max(toleranceKg(t, t.lignes[i], voulu, s), voulu * SEUIL_PCT / 100);
    if (loin) messages.push((ecart > 0 ? 'Il reste ' + kgT(ecart) + ' de ' + l.nom + ' en trop' : 'Il manque ' + kgT(-ecart) + ' de ' + l.nom) + parVache(ecart, total, brut) + '.');
    else if (ch.lignes[i]) messages.push(l.nom + ' : ' + kgT(Math.abs(ecart)) + (ecart > 0 ? ' de trop' : ' de moins') + ', négligeable' + (brut ? ' (' + parVache(ecart, total, brut).slice(3) + ')' : '') + '.');
  });
  if (impossible) messages.unshift('Équilibre pas possible : il faudrait ' + kgT(Math.max(r.besoin, r.total)) + ', la mélangeuse s\'arrête à ' + kgT(capMax) + '.');
  return {kg, total, equilibre: impossible ? 'impossible' : 'possible', besoin: impossible ? Math.max(r.besoin, r.total) : total, trop: r.trop.map(i => lignes[i].cle), messages};
}
function dejaCharge(plan, pesees, o) {
  const p = lirePlan(plan); if (!p.ok) return p;
  const q = lirePesees(pesees); if (!q.ok) return q;
  const s = regl(o), capMax = plafondPour(true, o), normal = Math.max(s.cap, num(plan.plafond) || 0), lignes = p.lignes.slice();
  q.l.forEach(x => { if (!lignes.some(l => l.cle === x.cle)) lignes.push({cle: x.cle, nom: x.nom || x.cle, code: x.code || '', ms: num(x.ms), kg: 0, horsPlan: true}); });
  const horsPlan = lignes.filter(l => l.horsPlan).map(l => l.cle), brut = brutParVache(plan, o, p.total), M = moteurUnique();
  const r = (M && !(o && o.autreLot) && parLeMoteur(M, plan, lignes, q.l, capMax, brut, o)) || parLeSecours(plan, lignes, q.l, capMax, brut, s, o);
  const apresTrop = r.trop.length > 0, plafond = apresTrop || horsPlan.length ? capMax : normal, pese = {}; q.l.forEach(x => { pese[x.cle] = x.kg; });
  const out = rendre(lignes.map(l => { const net = pese[l.cle] || 0, kg = r.kg[l.cle]; return Object.assign({}, l, {kg, prevuKg: arr(l.kg), chargeKg: net, resteKg: kg - net}); }), plafond, s,
    {equilibre: r.equilibre, trop: r.trop, horsPlan, chargeKg: somme(q.l, x => x.kg), besoinKg: Math.round(r.besoin)}, new Set(q.l.map(x => x.cle)));
  out.resteKg = Math.round(somme(out.lignes, l => l.resteKg) * 10) / 10;
  out.apresUnTrop = apresTrop;
  r.messages.forEach(m => out.messages.push(m));
  /* point 6 : pas prévu, mais il remplace un aliment du plan pas encore chargé en entier → à proposer AVANT « rien n'est rattrapé » */
  out.propositions = [];
  lignes.filter(l => l.horsPlan && famille(l)).forEach(h => {
    const x = p.lignes.find(l => famille(l) === famille(h) && (q.l.find(y => y.cle === l.cle) || {kg: 0}).kg < l.kg - Math.max(TOL_VL_KG, l.kg * 0.02) && msOk(l.ms) && msOk(h.ms));
    if (x) out.propositions.push({manque: x.cle, manqueNom: x.nom, kg: (q.l.find(y => y.cle === x.cle) || {kg: 0}).kg, par: h.cle, parNom: h.nom, texte: 'Il m\'en manque : ' + x.nom + ' → ' + h.nom});
  });
  out.propositions.forEach(x => out.messages.push(x.parNom + ' à la place de ' + x.manqueNom + ' ? Touche « ' + x.texte + ' ».'));
  if (horsPlan.length) out.messages.push('Pas prévu dans la ration : ' + lignes.filter(l => l.horsPlan).map(l => l.nom).join(', ') + '. Compté dans le total, rien n\'est rattrapé.');
  return out;
}

/* ---------- (d) « Il m'en manque » ---------- */
/* o.kg : ce qu'on a (à 0 kg, « plus petit » n'est pas proposé). o.autres : aliments de la ferme hors de la ration du jour [{cle, nom, ms}] (ex. la paille quand le foin manque) */
function choixManque(plan, cle, o) {
  const p = lirePlan(plan); if (!p.ok) return p;
  const l = p.lignes.find(x => x.cle === String(cle)); if (!l) return erreur('ALIMENT', 'Cet aliment n\'est pas dans la mélangeuse.');
  const f = famille(l), autres = ((o && o.autres) || []).filter(x => !p.lignes.some(y => y.cle === String(x.cle)));
  const remplacants = !f || !msOk(l.ms) ? [] : p.lignes.concat(autres).filter(x => String(x.cle) !== l.cle && famille(x) === f && msOk(num(x.ms))).map(x => ({cle: String(x.cle), nom: x.nom || x.aliment, ms: num(x.ms)}));
  return {ok: true, cle: l.cle, prevuKg: arr(l.kg), remplacants, choix: (remplacants.length ? ['remplacer'] : []).concat(o && num(o.kg) === 0 ? [] : 'plus_petit', 'enregistrer'), appelle: false,
    message: remplacants.length ? '' : 'Rien ne remplace cet aliment.' + (sansLui(l, o) ? ' ' + conseil(o) + ' Il manquera ' + kgT(l.kg) + ' de ' + l.nom + parVache(l.kg, p.total, brutParVache(plan, o, p.total)) + '.' : '')};
}
/* point 7 : soja ou minéral à 0 kg. o.kevin = true quand c'est Kevin qui regarde. */
function sansLui(l, o) { return !!o && num(o.kg) === 0 && ['soja', 'mineral'].includes(role(l)); }

/* demande.kg = tout ce qu'on peut mettre de cet aliment dans cette mélangeuse (ce qui est déjà dedans compris).
   o.deja = [{cle, kg}] : déjà dans la mélangeuse ; ces kilos ne sont jamais retirés. */
function ilMenManque(plan, demande, o) {
  const p = lirePlan(plan); if (!p.ok) return p;
  const d = demande || {}, ch = choixManque(plan, d.cle, o); if (!ch.ok) return ch;
  const s = regl(o), plafond = plafondDe(plan, s, o), l = p.lignes.find(x => x.cle === ch.cle), kg = num(d.kg);
  if (kg === null || kg < 0) return erreur('KG', l.nom + ' : poids illisible.');
  const q = lirePesees(o && o.deja); if (!q.ok) return q;
  const deja = {}; q.l.forEach(x => { deja[x.cle] = x.kg; });
  for (const x of q.l) if (!p.lignes.some(y => y.cle === x.cle) && !(d.choix === 'remplacer' && ch.remplacants.some(y => y.cle === x.cle && (!d.par || y.cle === String(d.par))))) return erreur('ALIMENT', (x.nom || x.cle) + ' n\'est pas dans la mélangeuse.');
  if ((deja[l.cle] || 0) > kg) return erreur('KG', l.nom + ' : il y en a déjà ' + kgT(deja[l.cle]) + ' dans la mélangeuse.');
  const commence = q.l.length > 0, manque = Math.max(0, l.kg - kg), garde = Math.min(kg, l.kg);
  let cibles = p.lignes.map(x => Object.assign({}, x)), extra = {choix: d.choix, manqueKg: Math.round(manque), remplacants: ch.remplacants, reduit: false};
  const ligne = cle => cibles.find(x => x.cle === cle);

  if (!['remplacer', 'plus_petit', 'enregistrer'].includes(d.choix)) return erreur('CHOIX', 'On fait quoi ?');
  if (d.choix === 'remplacer') {
    if (!ch.remplacants.length) return erreur('PAS_DE_REMPLACANT', 'Rien ne remplace ' + l.nom + '.');
    if (!d.par && ch.remplacants.length > 1) return erreur('PAR', 'Remplacer par quoi ?');
    const R = ch.remplacants.find(x => x.cle === String(d.par || ch.remplacants[0].cle));
    if (!R) return erreur('PAS_DE_REMPLACANT', 'Cet aliment ne remplace pas ' + l.nom + '.');
    if (!ligne(R.cle)) { const a = o.autres.find(x => String(x.cle) === R.cle); cibles.push(Object.assign({}, a, {cle: R.cle, nom: R.nom, ms: R.ms, kg: 0})); }
    const ratio = l.ms / R.ms, plus = manque * ratio, total = p.total - manque + plus;
    let n = 1;
    /* remplaçant plus humide : le total peut dépasser le plafond. Rien de chargé : toute la mélangeuse est réduite, l'aliment qui manque reste au poids donné. */
    if (manque > 0 && total > plafond + 1e-6 && !commence) { n = (plafond - garde * (1 - ratio)) / (p.total - l.kg + l.kg * ratio); extra.reduit = true; }
    if (n * l.kg < garde) n = Math.min(1, plafond / p.total);   // plan de départ déjà au-dessus du plafond : réduit, il n'en manque plus
    cibles.forEach(x => { x.kg *= n; });
    const g = Math.min(garde, l.kg * n), ajoute = (l.kg * n - g) * ratio;
    ligne(l.cle).kg = g; ligne(R.cle).kg += ajoute;
    Object.assign(extra, {par: R.cle, ajouteKg: Math.round(ajoute), manqueMSKg: Math.round(manque * l.ms / 100)});
  } else if (d.choix === 'plus_petit' && manque > 0) {
    if (kg === 0) return erreur('RIEN', l.nom + ' : ' + plusPetitAlimentZero);
    cibles.forEach(x => { x.kg *= kg / l.kg; }); extra.reduit = true;
  } else ligne(l.cle).kg = garde;

  /* ce qui est déjà dedans y reste */
  const trop = [];
  if (commence) {
    const t = {calcul: 'appli', lots: ['VL_BREHAND']};
    cibles.forEach(x => { const c = deja[x.cle] || 0; if (c > x.kg + toleranceKg(t, {aliment: x.nom, code: x.code, lot: x.lot}, x.kg, s)) trop.push(x.cle); x.kg = Math.max(x.kg, c); x.chargeKg = c; x.resteKg = x.kg - c; });
  }
  cibles.forEach(x => { const a = p.lignes.find(y => y.cle === x.cle); x.prevuKg = a ? arr(a.kg) : 0; });
  const total = somme(cibles, x => x.kg), haut = total > plafond + 0.5, fixes = new Set(q.l.map(x => x.cle).concat(l.cle));
  const r = rendre(cibles, plafond, s, Object.assign(extra, {equilibre: haut || trop.length ? 'impossible' : d.choix === 'enregistrer' && manque > 0 ? 'non_rattrape' : 'possible', trop}), fixes);
  const brut = brutParVache(plan, o, p.total);
  if (extra.reduit && d.choix === 'remplacer') r.messages.push('Mélangeuse un peu plus petite pour rester à ' + kgT(plafond) + '.');
  if (trop.length) r.messages.push('Équilibre pas possible : ' + trop.map(k => ligne(k).nom).join(', ') + ' déjà trop chargé pour cette taille.');
  else if (haut) r.messages.push('Équilibre pas possible : il faudrait ' + kgT(total) + ', plus que ' + kgT(plafond) + '.');
  trop.forEach(k => { const x = ligne(k), voulu = somme(cibles, y => y.cle === k ? 0 : y.kg) / (p.total - (p.lignes.find(y => y.cle === k) || {kg: 0}).kg) * (p.lignes.find(y => y.cle === k) || {kg: 0}).kg, ecart = deja[k] - (voulu || 0);
    r.messages.push('Il reste ' + kgT(ecart) + ' de ' + x.nom + ' en trop' + parVache(ecart, r.total, brut) + '.'); });
  if (d.choix === 'enregistrer' && manque > 0) r.messages.push('Il manque ' + kgT(manque) + ' de ' + l.nom + parVache(manque, p.total, brut) + '. Noté, rien n\'est rattrapé.');
  if (manque > 0 && sansLui(l, {kg})) r.messages.push('Pas de ' + l.nom + ' du tout : il manque ' + kgT(manque) + parVache(manque, p.total, brut) + '. ' + conseil(o));
  return r;
}

Object.assign(D, {REGLAGES, famille, role, rationDepuisAppli, changerMS, ajusterPlanMS, melangeusePleine, jeParsDe, duree, dejaCharge, choixManque, ilMenManque, alerteVolume, plafondPour,
  _copie: {compenser, toleranceKg, toleranceDe, estPetit}});
if (typeof window !== 'undefined') { const A = window.ARVORIK = window.ARVORIK || {}; (A.calculs = A.calculs || {}).rationDepart = D; }
if (typeof module !== 'undefined' && module.exports) module.exports = D;
})();
