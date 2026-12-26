/* Arvorik – lot 3 – MOTEUR DE CALCUL des autres mélangeuses : génisses du hangar + taries de Maguelo + box 2, et génisses de Plémy.
   JS pur : navigateur (ARVORIK.calculs.rationLots), Node (require), Apps Script (ARVORIK_RATION_LOTS). Aucun écran, aucun serveur,
   aucune horloge : tout est donné par l'appelant, rien n'est modifié sur place. Aucun chiffre de ration ici : ils viennent de la feuille.

   recette = [{cle, nom, code?, ms (%), part}]          part = part de la matière sèche (% ou fraction ; ramenée à 100 %)
   lots    = [{code, animaux, kgMS, refusH?}]           kgMS = kg de matière sèche par animal et par jour, choisis par Kevin [2.5]
   o       = {heures | jours | distribution + fin,      dates « AAAA-MM-JJTHH:MM », heure de la ferme (sans changement d'heure)
              ajouts?: [{lot, cle, nom, ms, kgAnimalJour, compris?}]   mis dans la mélangeuse après le hangar [2.15]
              ms?: {cle: %}, pluie?: [{cle, baisse, jour}], jour?: « AAAA-MM-JJ » (jour du chargement),
              refusMode?: 'feuille' | 'heures', prepaBox?: [n° des box comptés dans la prépa des vaches], reglages?: {cap, volumeSeuil}}
   plan    = {ok: true, pret, lignes: [{cle, nom, code, ms, kg, kgExact, kgMS}], total, heures, fin, ajouts, etapes, lots, poids, volume, conseil, messages, …}
             pret = false : plus de 10 000 kg, à couper. Le volume est un conseil : il ne bloque rien.
   Erreur de saisie : {ok: false, code, message}. Jamais d'exception pour un chiffre mal tapé.

   Fonctions :
     depuisFeuille(f)                 ce que mel_lireGenisses_ / mel_lirePlemy_ rendent (f.premix, f.plemy) → recettes, lots, ajouts
     premix(recette, lots, o)         hangar, Maguelo, box 2
     plemy(recette, {animaux, kgMS, refusH?}, o)
     recalculer(plan, changements)    le même calcul avec d'autres entrées (matière sèche, lots, durée…)
     partager(plan, n)                n mélangeuses pareilles
     remplacer(plan, {cle, kg, par})  il manque un aliment : à matière sèche égale, maïs ↔ maïs ou foin ↔ paille
     dejaCharge(plan, pesees)         kilos vraiment chargés (« plein avant la fin ») → part de chaque lot, nouvelle fin
     tientJusqua(kg, recette, lots, o) « j'ai X kg, ça tient jusqu'à quand ? » (B-16)
     alerteVolume(lignes, o), msDuJour(recette, o), comparerMS(recette)

   Règles et sources ([x.y] = transcription ; CDC = cahier des charges v2, partie 3 ; feuille = « Réglages génisses », « Réglage Plémy ») :
   1. Kilos = animaux × kg de matière sèche × jours, répartis selon la recette, divisés par la matière sèche de chaque aliment (feuille, F8 et D17).
   2. 10 000 kg au plus dans la mélangeuse (CDC 2 ; feuille, G13). Au-dessus, rien n'est réduit en cachette : pret = false et deux solutions.
   3. Volume : alerte si total + 2 × (foin + paille) > 11 700 (CDC 7). Regardé deux fois : au chargement, puis après la paille.
   4. Box 2 = ration de Maguelo : mêmes kg, même paille, sans ZeoBooster [2.11]. Il n'est plus dans la prépa des vaches (B-12, B-18).
   5. Remplacement à matière sèche égale, seulement maïs ↔ maïs ou foin ↔ paille (CDC 5).
   6. Baisse « pluie » : un maïs, 0,5 / 1 / 2 points, le jour même seulement (CDC 6, B-08). */
var ARVORIK_RATION_LOTS = (function () {
'use strict';
const D = {};
const REGLAGES = {cap: 10000, volumeSeuil: 11700};   // CDC 2 et 7
const MS_TRANCHEES = [[/^herbe silo 2$/, 20], [/^mais silo 4$/, 39.6], [/^mais plemy$/, 35.8]];   // Kevin 24/12 (CDC 6). Sert à PRÉVENIR, jamais à remplacer la feuille
const BAISSES = [0.5, 1, 2];   // B-08
const LOTS = {GEN_HANGAR: 'Génisses hangar', TAR_BOX2: 'Box 2', TAR_MAGUELO: 'Maguelo taries', GEN_PLEMY: 'Génisses Plémy'};
const ORDRE = ['GEN_HANGAR', 'TAR_BOX2', 'TAR_MAGUELO'];   // tournée : hangar, paille, box 2, Maguelo « le reste » [2.12] [2.16]

/* ---------- petits outils (les mêmes que calculs/ration_depart.js) ---------- */
const norm = s => String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const num = v => {   // « 1 125 », « 33,8 » ; sinon null (jamais 0 à la place d'un chiffre illisible)
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const t = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const vide = v => v === undefined || v === null || v === '';
const erreur = (code, message) => ({ok: false, code, message});
const somme = (l, f) => l.reduce((a, x) => a + f(x), 0);
const arr = x => x >= 100 ? Math.round(x) : Math.round(x * 10) / 10;   // au kilo dès 100 kg, au dixième en dessous
const dix = x => Math.round(x * 10) / 10;
const kgT = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + ' kg';
const virg = x => String(Math.round(x * 100) / 100).replace('.', ',');
const regl = o => Object.assign({}, REGLAGES, o && o.reglages);
const msOk = m => m !== null && m > 0 && m <= 100;
/* copie de famille() de calculs/ration_depart.js : le test compare les deux dès qu'elles sont dans la même branche */
function famille(l) {
  if (l.famille !== undefined && l.famille !== null) return l.famille;
  const n = norm(l.nom || l.aliment);
  if (/^(ensilage (de |d')?)?mais\b/.test(n) && !/grain|farine|epi\b|humide|semoule|gluten|dreche|tourteau/.test(n)) return 'mais';
  return /^(foin|paille)\b/.test(n) ? 'fibre' : '';
}

/* dates sans fuseau : « AAAA-MM-JJTHH:MM » ↔ minutes */
function minutes(t) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(t || '')); if (!m) return null;
  const x = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  return new Date(x).toISOString().slice(0, 16) === m[0].slice(0, 16) ? x / 60000 : null;   // 31/02 refusé
}
const texteDate = min => new Date(Math.round(min) * 60000).toISOString().slice(0, 16);
function lireDuree(o) {
  o = o || {};
  const deb = minutes(o.distribution); if (!vide(o.distribution) && deb === null) return erreur('DATE', 'Heure de distribution illisible.');
  if (!vide(o.fin)) {
    const f = minutes(o.fin); if (f === null || deb === null) return erreur('DATE', 'Il faut l\'heure de distribution et l\'heure de fin.');
    return f > deb ? {ok: true, heures: (f - deb) / 60, deb} : erreur('DATE', 'La fin est avant la distribution.');
  }
  const h = vide(o.heures) ? num(o.jours) === null ? null : num(o.jours) * 24 : num(o.heures);
  return h > 0 ? {ok: true, heures: h, deb} : erreur('DUREE', 'Pour combien de temps ? Donne des heures, des jours ou une date de fin.');
}

/* ---------- recette et matière sèche ---------- */
function lireRecette(recette) {
  if (!Array.isArray(recette) || !recette.length) return erreur('RECETTE', 'La recette est vide.');
  const l = [], vus = new Set();
  for (const a of recette) {
    const cle = String(a.cle || ''), nom = a.nom || a.aliment || cle, part = num(a.part), ms = num(a.ms);
    if (!cle || vus.has(cle)) return erreur('RECETTE', 'Aliment sans clé, ou en double (' + nom + ').');
    vus.add(cle);
    if (part === null || part < 0) return erreur('RECETTE', nom + ' : part illisible.');
    if (part === 0) continue;
    if (!msOk(ms)) return erreur('MS', nom + ' : matière sèche illisible.');
    l.push(Object.assign({}, a, {cle, nom, ms, part}));
  }
  const t = somme(l, x => x.part);
  return t > 0 ? {ok: true, lignes: l.map(x => Object.assign(x, {part: x.part / t}))} : erreur('RECETTE', 'La recette est vide.');
}
/* La matière sèche du jour : la recette, puis o.ms (mesure ou analyse), puis la pluie du jour. La recette d'origine ne change pas. */
function msDuJour(recette, o) {
  const r = lireRecette(recette); if (!r.ok) return r;
  const messages = [], pluie = [], voulu = (o && o.ms) || {};
  for (const k of Object.keys(voulu)) {
    const l = r.lignes.find(x => x.cle === k), v = num(voulu[k]);
    if (!l) continue;   // aliment d'une autre mélangeuse : la même mesure sert à toutes
    if (v === null || v < 5 || v > 95) return erreur('MS', l.nom + ' : matière sèche entre 5 et 95 %.');   // bornes du serveur
    l.ms = v;
  }
  const jour = String((o && o.jour) || (o && o.distribution) || '').slice(0, 10), der = {};
  ((o && o.pluie) || []).forEach(p => { der[p.cle + '|' + String(p.jour).slice(0, 10)] = p; });   // la dernière du jour gagne
  for (const k of Object.keys(der)) {
    const p = der[k], l = r.lignes.find(x => x.cle === String(p.cle)), b = num(p.baisse);
    if (!l || b === 0) continue;
    if (!jour) return erreur('DATE', 'Pluie : il faut le jour du chargement.');
    if (String(p.jour).slice(0, 10) !== jour) continue;   // expirée le soir même
    if (famille(l) !== 'mais') return erreur('PLUIE', 'La baisse « pluie » est seulement pour les maïs (' + l.nom + ').');
    if (!BAISSES.includes(b)) return erreur('PLUIE', 'Baisse « pluie » : 0,5, 1 ou 2 points.');
    pluie.push({cle: l.cle, nom: l.nom, avant: l.ms, ms: dix(l.ms - b), jour}); l.ms = dix(l.ms - b);
    messages.push(l.nom + ' : ' + virg(l.ms) + ' % de matière sèche jusqu\'à ce soir (pluie).');
  }
  return {ok: true, lignes: r.lignes, pluie, messages};
}
/* La feuille dit autre chose que les valeurs tranchées par Kevin (vieille copie de la feuille : herbe à 25 au lieu de 20) : on prévient. */
function comparerMS(recette) {
  const out = [];
  (recette || []).forEach(a => {
    const t = MS_TRANCHEES.find(x => x[0].test(norm(a.nom || a.aliment))), ms = num(a.ms);
    if (t && ms !== null && num(a.part) !== 0 && Math.abs(ms - t[1]) >= 0.05) out.push({cle: a.cle, nom: a.nom || a.aliment, ms, attendu: t[1], texte: (a.nom || a.aliment) + ' : ' + virg(ms) + ' % dans la feuille, ' + virg(t[1]) + ' % décidé par Kevin. À vérifier.'});
  });
  return out;
}

/* ---------- volume : même règle que calculs/ration_depart.js ---------- */
function alerteVolume(lignes, o) {
  const s = regl(o), l = Array.isArray(lignes) ? lignes : (lignes && lignes.lignes) || [];
  const total = somme(l, x => num(x.kg) || 0), fibre = somme(l, x => famille(x) === 'fibre' ? num(x.kg) || 0 : 0);
  return {indice: Math.round(total + 2 * fibre), seuil: s.volumeSeuil, fibreKg: Math.round(fibre), alerte: total + 2 * fibre > s.volumeSeuil};
}

/* ---------- lots ---------- */
function lireLots(lots, permis) {
  if (!Array.isArray(lots) || !lots.length) return erreur('LOTS', 'Choisis au moins un lot.');
  const L = [], vus = new Set();
  for (const a of lots) {
    const code = String((a && a.code) || '');
    if (!permis.includes(code)) return erreur('LOT', code === 'PREPA' ? 'La prépa du box 3 se prend dans la mélangeuse des vaches, pas ici.' : 'Lot inconnu ici : ' + (code || '?') + '.');
    if (vus.has(code)) return erreur('LOT', LOTS[code] + ' : donné deux fois.');
    vus.add(code);
    const n = num(a.animaux), refusH = vide(a.refusH) ? 0 : num(a.refusH);
    if (n === null || n < 0 || n % 1) return erreur('ANIMAUX', LOTS[code] + ' : combien d\'animaux ?');
    if (refusH === null || refusH < 0) return erreur('REFUS', LOTS[code] + ' : heures de reste illisibles.');
    L.push({code, nom: a.nom || LOTS[code], animaux: n, kgMS: vide(a.kgMS) ? null : num(a.kgMS), dit: !vide(a.kgMS), refusH});
  }
  const mag = L.find(l => l.code === 'TAR_MAGUELO'), b2 = L.find(l => l.code === 'TAR_BOX2');
  if (b2 && !b2.dit && mag) { b2.kgMS = mag.kgMS; b2.commeMaguelo = true; }   // règle 4
  const l = L.filter(x => x.animaux > 0);
  if (!l.length) return erreur('LOTS', 'Aucun animal : rien à charger.');
  for (const x of l) if (!(x.kgMS > 0)) return erreur('KGMS', x.nom + ' : combien de kg de matière sèche par animal et par jour ?');   // jamais deviné
  return {ok: true, lots: l.sort((a, b) => permis.indexOf(a.code) - permis.indexOf(b.code))};
}
/* Paille ajoutée après le hangar. Un ajout de Maguelo vaut aussi pour le box 2. Tout autre lot (ZeoBooster des prépas) est laissé de côté et dit. */
function lireAjouts(ajouts, lots) {
  const A = [], ignores = [], TARIES = ['TAR_BOX2', 'TAR_MAGUELO'];
  for (const a of ajouts || []) {
    const kg = num(a.kgAnimalJour), nom = a.nom || a.aliment || a.cle, ms = num(a.ms);
    if (kg === null || kg < 0) return erreur('AJOUT', nom + ' : kilos par animal illisibles.');
    if (kg === 0) continue;
    if (a.lot !== 'TAR_MAGUELO' || famille(Object.assign({}, a, {nom})) !== 'fibre') { ignores.push({nom, lot: a.lot || ''}); continue; }
    if (!lots.some(l => TARIES.includes(l.code))) continue;
    if (!msOk(ms)) return erreur('MS', nom + ' (ajout) : matière sèche inconnue.');
    if (A.some(x => x.cle === String(a.cle))) return erreur('AJOUT', nom + ' : donné deux fois.');
    A.push({cle: String(a.cle), nom, code: a.code || '', ms, kgAnimalJour: kg, compris: a.compris === true});
  }
  return {ok: true, ajouts: A, ignores};
}

/* ---------- le calcul ---------- */
/* besoin de matière sèche d'un lot : { melange, ajouts } en kg pour toute la durée */
function besoin(l, H, A, mode) {
  const taries = l.code === 'TAR_BOX2' || l.code === 'TAR_MAGUELO', ajMS = taries ? somme(A, a => a.kgAnimalJour * a.ms / 100) : 0;
  const mel = l.kgMS - (taries ? somme(A, a => a.compris ? a.kgAnimalJour * a.ms / 100 : 0) : 0);
  const j = H / 24, reste = mode === 'heures' ? Math.max(0, H - l.refusH) / H : H / (H + l.refusH);   // feuille, F8 : ÷ (heures + heures de refus)
  /* la feuille ne réduit que le mélange, pas l'ajout (E32 = kg × animaux × jours) */
  return {jour: mel, melange: l.animaux * mel * j * reste, ajouts: l.animaux * ajMS * j, taries};
}
function calculer(type, permis, recette, lots, o) {
  o = o || {};
  const s = regl(o), R = msDuJour(recette, o); if (!R.ok) return R;
  const L = lireLots(lots, permis); if (!L.ok) return L;
  const T = lireDuree(o); if (!T.ok) return T;
  const A = lireAjouts(o.ajouts, L.lots); if (!A.ok) return A;
  if (!vide(o.refusMode) && !['feuille', 'heures'].includes(o.refusMode)) return erreur('REFUS', 'Calcul des refus inconnu.');
  const H = T.heures, B = L.lots.map(l => besoin(l, H, A.ajouts, o.refusMode));
  const neg = B.findIndex(b => !(b.jour > 0)); if (neg >= 0) return erreur('AJOUT', L.lots[neg].nom + ' : la paille prend toute la ration.');
  const MS = somme(B, b => b.melange); if (!(MS > 0)) return erreur('RIEN', 'Il reste assez de ration : rien à charger.');
  const lignes = [], ignores = [];
  R.lignes.forEach(a => {
    const x = MS * a.part / (a.ms / 100), g = {cle: a.cle, nom: a.nom, code: a.code || '', ms: a.ms, part: a.part, kg: arr(x), kgExact: x, kgMS: dix(x * a.ms / 100)};
    if (!vide(a.famille)) g.famille = a.famille;
    if (x > 0.5) lignes.push(g); else ignores.push(a.nom);   // serveur, mel_construirePlan_ : une ligne de 0,5 kg ou moins n'est pas chargée
  });
  if (!lignes.length) return erreur('RIEN', 'Trop peu de kilos pour une mélangeuse.');
  const nT = somme(L.lots.filter((l, i) => B[i].taries), l => l.animaux);
  const ajouts = A.ajouts.map(a => { const x = a.kgAnimalJour * nT * H / 24; return Object.assign({}, a, {kg: arr(x), kgExact: x}); });
  return rendre({type, recette, lots, o}, {s, H, deb: T.deb, L: L.lots, B, lignes, ajouts, messages: R.messages.slice(), pluie: R.pluie, ignores, ajoutsIgnores: A.ignores});
}

/* Met en forme : distribution, poids et volume aux deux moments, solutions, messages. */
function rendre(entree, c) {
  const {s, H, L, B, lignes, ajouts} = c, messages = c.messages, total = dix(somme(lignes, l => l.kg)), paille = dix(somme(ajouts, a => a.kg)), M = somme(B, b => b.melange);
  /* 1er temps : le hangar (ou Plémy) sort du mélange ; 2e temps : ce qui reste + la paille, partagé entre box 2 et Maguelo */
  const premiers = L.filter((l, i) => !B[i].taries), seconds = L.filter((l, i) => B[i].taries), b = l => B[L.indexOf(l)];
  const kgLot = new Map(); let reste = total;
  premiers.forEach((l, i) => { const k = !seconds.length && i === premiers.length - 1 ? reste : Math.round(total * b(l).melange / M); kgLot.set(l, k); reste = dix(reste - k); });
  const apres = dix(reste + paille), M2 = somme(seconds, l => b(l).melange + b(l).ajouts); let r2 = apres;
  seconds.forEach((l, i) => { const k = i === seconds.length - 1 ? r2 : Math.round(apres * (b(l).melange + b(l).ajouts) / M2); kgLot.set(l, k); r2 = dix(r2 - k); });   // le dernier prend « le reste »
  const lotsR = L.map(l => {
    const k = kgLot.get(l), t = b(l).taries, pa = apres > 0 ? k / apres : 0, f = t ? pa * reste / total : k / total;
    const al = lignes.map(x => ({cle: x.cle, nom: x.nom, kg: dix(x.kg * f)})).concat(t ? ajouts.map(a => ({cle: a.cle, nom: a.nom, kg: dix(a.kg * pa), ajout: true})) : []);
    const ms = somme(lignes, x => x.kg * f * x.ms / 100) + (t ? somme(ajouts, a => a.kg * pa * a.ms / 100) : 0);
    return {code: l.code, nom: l.nom, animaux: l.animaux, kgMS: l.kgMS, commeMaguelo: !!l.commeMaguelo, refusH: l.refusH, kg: k, kgAnimalJour: dix(k / l.animaux / H * 24), kgMSAnimalJour: Math.round(ms / l.animaux / H * 2400) / 100, aliments: al};
  });
  const etapes = premiers.map(l => ({type: 'distribuer', code: l.code, nom: l.nom, kg: kgLot.get(l)}));
  ajouts.forEach(a => etapes.push({type: 'ajouter', cle: a.cle, nom: a.nom, kg: a.kg}));
  seconds.forEach((l, i) => etapes.push({type: 'distribuer', code: l.code, nom: l.nom, kg: kgLot.get(l), reste: i === seconds.length - 1}));

  /* poids et volume : au chargement, puis après la paille */
  const fin2 = lignes.map(x => Object.assign({}, x, {kg: x.kg * reste / total})).concat(ajouts);
  const v1 = alerteVolume(lignes, {reglages: s}), v2 = ajouts.length ? alerteVolume(fin2, {reglages: s}) : null;
  const volume = Object.assign({}, v2 && v2.indice > v1.indice ? v2 : v1, {quand: v2 && v2.indice > v1.indice ? 'après la paille' : 'au chargement'});
  const maxi = Math.max(total, ajouts.length ? apres : 0), pret = maxi <= s.cap + 0.5;   // 0,5 kg : arrondis
  const facteur = Math.min(1, s.cap / maxi, s.volumeSeuil / volume.indice), conseil = facteur < 1 && (!pret || volume.alerte) ? {heuresMax: Math.floor(H * facteur * 2) / 2, melangeuses: Math.ceil(1 / facteur - 1e-9)} : null;
  if (!pret) messages.push('Trop lourd : ' + kgT(maxi) + ' pour ' + kgT(s.cap) + ' au plus.');
  if (volume.alerte) messages.push('Trop de volume : ' + kgT(volume.fibreKg) + ' de foin et de paille dans ' + kgT(volume.quand === 'au chargement' ? total : apres) + '. Ça risque de ne pas rentrer.');
  if (conseil) messages.push('Fais ' + conseil.melangeuses + ' mélangeuses, ou ' + virg(conseil.heuresMax) + ' heures au plus.');
  comparerMS(entree.recette.filter(a => vide(((entree.o || {}).ms || {})[a.cle]))).forEach(x => messages.push(x.texte));
  c.ajoutsIgnores.forEach(a => messages.push(a.nom + ' : pas mis dans cette mélangeuse (seule la paille ou le foin de Maguelo l\'est).'));
  const seuls = L.some(l => l.code === 'TAR_BOX2'), pb = entree.o.prepaBox;
  const box2EnDouble = seuls && Array.isArray(pb) && pb.map(Number).includes(2);
  if (box2EnDouble) messages.push('Box 2 compté deux fois : ici et dans la prépa des vaches. Appelle Kevin.');
  else if (seuls && !Array.isArray(pb)) messages.push('Box 2 : vérifie qu\'il n\'est pas aussi compté dans la prépa des vaches.');
  return {ok: true, type: entree.type, pret, lignes, total, heures: Math.round(H * 100) / 100, fin: c.deb === null || c.deb === undefined ? null : texteDate(c.deb + H * 60), ajouts, etapes, lots: lotsR,
    poids: {chargement: total, apresPaille: ajouts.length ? apres : null, maxi, plafond: s.cap}, volume, conseil, box2EnDouble, appelle: box2EnDouble, pluie: c.pluie, ignores: c.ignores, ajoutsIgnores: c.ajoutsIgnores, messages, entree};
}

function premix(recette, lots, o) { return calculer('PREMIX', ORDRE, recette, lots, o); }
function plemy(recette, lot, o) { return calculer('PLEMY', ['GEN_PLEMY'], recette, [Object.assign({}, lot, {code: 'GEN_PLEMY'})], Object.assign({}, o, {ajouts: []})); }
const relancer = e => e.type === 'PLEMY' ? plemy(e.recette, e.lots[0], e.o) : premix(e.recette, e.lots, e.o);
const planOk = p => !!(p && p.ok && p.entree);

/* changements : {recette?, lots?, o?} ; o est complété, pas remplacé. Une nouvelle durée remplace l'ancienne, même dite autrement. */
function recalculer(plan, ch) {
  if (!planOk(plan)) return erreur('PLAN', 'Pas de mélangeuse à recalculer.');
  const e = plan.entree, o = Object.assign({}, e.o), n = (ch && ch.o) || {};
  if (['heures', 'jours', 'fin'].some(k => !vide(n[k]))) ['heures', 'jours', 'fin'].forEach(k => { delete o[k]; });
  return relancer({type: e.type, recette: (ch && ch.recette) || e.recette, lots: (ch && ch.lots) || e.lots, o: Object.assign(o, n)});
}
/* n mélangeuses pareilles : mêmes lots, mêmes heures en tout, des kilos divisés par n */
function partager(plan, n) {
  const k = num(n); if (!planOk(plan)) return erreur('PLAN', 'Pas de mélangeuse à couper.');
  if (!(k >= 1) || k % 1) return erreur('NOMBRE', 'En combien de mélangeuses ?');
  const e = plan.entree;   // les heures de reste sont coupées aussi : elles ne comptent qu'une fois en tout
  const une = recalculer(plan, {lots: e.lots.map(l => Object.assign({}, l, vide(l.refusH) ? {} : {refusH: num(l.refusH) / k})), o: {heures: lireDuree(e.o).heures / k}});
  return une.ok ? {ok: true, n: k, chacune: une, total: dix(une.total * k), pret: une.pret, volume: une.volume} : une;
}

/* « Il m'en manque » : kg = ce qu'on a vraiment. Le reste est remplacé à matière sèche égale par « par » (déjà dans la recette, ou un aliment {cle, nom, ms}). */
function remplacer(plan, d) {
  if (!planOk(plan)) return erreur('PLAN', 'Pas de mélangeuse à changer.');
  const l = plan.lignes.find(x => x.cle === String(d && d.cle)), kg = num(d && d.kg);
  if (!l) return erreur('ALIMENT', 'Cet aliment n\'est pas dans la mélangeuse.');
  if (kg === null || kg < 0) return erreur('KG', l.nom + ' : combien de kilos as-tu ?');
  if (kg >= l.kgExact) return plan;
  const p = d.par && typeof d.par === 'object' ? d.par : null, clePar = String((p && p.cle) || d.par || ''), ici = plan.lignes.find(x => x.cle === clePar) || p;
  if (!ici || clePar === l.cle) return erreur('ALIMENT', 'Par quel aliment ?');
  const nomPar = ici.nom || ici.aliment || clePar, msPar = num(ici.ms);
  if (!famille(l) || famille(l) !== famille(ici)) return erreur('PAS_DE_REMPLACANT', nomPar + ' ne remplace pas ' + l.nom + '. Fais une plus petite mélangeuse, ou appelle Kevin.');
  if (!msOk(msPar)) return erreur('MS', nomPar + ' : matière sèche inconnue.');
  /* on part des matières sèches du jour (mesure et pluie déjà comptées) : pas une 2e fois */
  const manque = l.part * (1 - kg / l.kgExact), rec = plan.lignes.map(x => Object.assign({}, x, {part: x.cle === l.cle ? x.part - manque : x.cle === clePar ? x.part + manque : x.part}));
  if (!rec.some(x => x.cle === clePar)) rec.push(Object.assign({}, ici, {cle: clePar, nom: nomPar, ms: msPar, part: manque}));
  const r = recalculer(plan, {recette: rec, o: {ms: Object.fromEntries(rec.map(x => [x.cle, x.ms])), pluie: []}});
  if (r.ok) { r.remplace = {cle: l.cle, nom: l.nom, par: clePar, parNom: nomPar, manqueKg: arr(l.kgExact - kg), kg: arr((l.kgExact - kg) * l.ms / msPar)}; r.pluie = plan.pluie; }
  return r;
}

/* Kilos vraiment chargés. Un aliment pas dit = chargé comme prévu. Les kg de matière sèche par animal ne bougent pas : c'est la durée qui change. */
function dejaCharge(plan, pesees) {
  if (!planOk(plan)) return erreur('PLAN', 'Pas de mélangeuse.');
  const q = {};
  for (const x of pesees || []) {
    const l = plan.lignes.find(y => y.cle === String(x.cle)), kg = num(x.kg);
    if (!l) return erreur('ALIMENT', (x.nom || x.cle) + ' n\'est pas dans cette mélangeuse.');
    if (kg === null || kg < 0) return erreur('KG', l.nom + ' : poids illisible.');
    if (q[l.cle] !== undefined) return erreur('DOUBLE', l.nom + ' : donné deux fois.');
    q[l.cle] = kg;
  }
  const L = plan.lignes.map(l => Object.assign({}, l, {prevuKg: l.kg, kg: q[l.cle] === undefined ? l.kg : q[l.cle]})).map(l => Object.assign(l, {kgExact: l.kg, kgMS: dix(l.kg * l.ms / 100)}));
  const total = dix(somme(L, l => l.kg)); if (!(total > 0)) return erreur('VIDE', 'La mélangeuse est vide.');
  const e = plan.entree, s = regl(e.o), T = lireDuree(e.o), Lo = lireLots(e.lots, e.type === 'PLEMY' ? ['GEN_PLEMY'] : ORDRE).lots, A = lireAjouts(e.o.ajouts, Lo).ajouts;
  const H = T.heures * dureePour(somme(L, l => l.kg * l.ms / 100), T.heures, Lo, A, e.o.refusMode);
  const B = Lo.map(l => besoin(l, H, A, e.o.refusMode)), nT = somme(Lo.filter((l, i) => B[i].taries), l => l.animaux);
  const r = rendre(e, {s, H, deb: T.deb, L: Lo, B, lignes: L, ajouts: A.map(a => { const x = a.kgAnimalJour * nT * H / 24; return Object.assign({}, a, {kg: arr(x), kgExact: x}); }), messages: [], pluie: plan.pluie, ignores: [], ajoutsIgnores: []});
  r.prevuTotal = plan.total; r.heuresPrevues = plan.heures; r.charge = true;
  r.conseil = null; r.messages = r.messages.filter(m => !/^(Fais|Trop de volume)/.test(m));   // déjà chargé : plus rien à couper ; volume.indice sert à régler le seuil (B-14)
  return r;
}
/* durée (en fraction de H) que tient une quantité de matière sèche du mélange : par dichotomie, car les refus ne sont pas proportionnels */
function dureePour(ms, H, L, A, mode) {
  const f = k => somme(L, l => besoin(l, H * k, A, mode).melange);
  let a = 0, b = 1; while (f(b) < ms && b < 1e6) b *= 2;
  for (let i = 0; i < 100; i++) { const m = (a + b) / 2; if (f(m) < ms) a = m; else b = m; }
  return b;
}
/* « J'ai X kg » de ce mélange (sans la paille ajoutée après) : combien d'heures, jusqu'à quand. */
function tientJusqua(kg, recette, lots, o) {
  const k = num(kg); if (!(k > 0)) return erreur('KG', 'Combien de kilos as-tu ?');
  const R = msDuJour(recette, o); if (!R.ok) return R;
  const P = (Array.isArray(lots) ? lots : []).some(l => l && l.code === 'GEN_PLEMY'), L = lireLots(lots, P ? ['GEN_PLEMY'] : ORDRE); if (!L.ok) return L;
  const A = lireAjouts(o && o.ajouts, L.lots); if (!A.ok) return A;
  const deb = minutes(o && o.distribution); if (!vide(o && o.distribution) && deb === null) return erreur('DATE', 'Heure de distribution illisible.');
  if (L.lots.some(l => !(besoin(l, 24, A.ajouts).jour > 0))) return erreur('AJOUT', 'La paille prend toute la ration.');
  const ms = k / somme(R.lignes, a => a.part / (a.ms / 100)), h = 24 * dureePour(ms, 24, L.lots, A.ajouts, o && o.refusMode);
  return {ok: true, heures: dix(h), fin: deb === null ? null : texteDate(deb + h * 60), messages: R.messages};
}

/* ---------- lecture de la feuille ---------- */
/* f.premix = mel_lireGenisses_ : {jours, lots: [{nom, bovins, kgMS, refusH, code}], compo: [{aliment, code, ms, cible}], additifs: [{aliment, code, kgAnimal, lot}]}
   f.plemy  = mel_lirePlemy_ : {animaux, jours, lignes: [{aliment, code, ms, cible}]}
   La part de chaque aliment se retrouve : kilos à charger × matière sèche. */
function depuisFeuille(f) {
  const g = (f && f.premix) || {}, p = (f && f.plemy) || {}, messages = [], cle = a => String(a.code || norm(a.aliment));
  const rec = l => (l || []).filter(a => num(a.cible) > 0).map(a => ({cle: cle(a), nom: a.aliment, code: a.code || '', ms: num(a.ms), part: num(a.cible) * (num(a.ms) || 0) / 100}));
  const lots = [];
  (g.lots || []).forEach(l => {
    let code = l.code; if (code === 'PREPA') code = /^box 2\b(?!\s*(&|et|\+))/.test(norm(l.nom)) ? 'TAR_BOX2' : '';   // « Box 2 & 3 » : on ne sait pas combien au box 2
    if (!LOTS[code]) { if (num(l.bovins) > 0) messages.push(l.nom + ' : ' + l.bovins + ' animaux dans la feuille, pas repris ici.'); return; }
    if (code === 'TAR_BOX2') { if (num(l.bovins) > 0) lots.push({code, animaux: num(l.bovins), refusH: num(l.refusH) || 0}); return; }   // ses kg de la feuille sont ceux de la prépa : pas repris
    lots.push({code, animaux: num(l.bovins), kgMS: num(l.kgMS), refusH: num(l.refusH) || 0});
  });
  if (!lots.some(l => l.code === 'TAR_BOX2')) messages.push('Box 2 : pas de nombre dans la feuille. À demander.');
  const compo = g.compo || [], ajouts = (g.additifs || []).filter(a => num(a.kgAnimal) > 0).map(a => {
    const m = compo.find(x => x.code && x.code === a.code);   // la feuille n'a pas de matière sèche pour les ajouts : celle du même aliment dans le prémix
    return {lot: a.lot, cle: cle(a), nom: a.aliment, code: a.code || '', ms: m ? num(m.ms) : null, kgAnimalJour: num(a.kgAnimal)};
  });
  const rp = rec(p.lignes), n = num(p.animaux), j = num(p.jours);
  return {ok: true, premix: {recette: rec(compo), lots, ajouts, jours: num(g.jours)},
    plemy: {recette: rp, lot: {animaux: n, kgMS: n > 0 && j > 0 && rp.length ? Math.round(somme(rp, a => a.part) / n / j * 100) / 100 : null}, jours: j}, messages};
}

Object.assign(D, {REGLAGES, MS_TRANCHEES, LOTS, famille, depuisFeuille, premix, plemy, recalculer, partager, remplacer, dejaCharge, tientJusqua, alerteVolume, msDuJour, comparerMS});
return D;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ARVORIK_RATION_LOTS;
if (typeof window !== 'undefined') { window.ARVORIK = window.ARVORIK || {}; (window.ARVORIK.calculs = window.ARVORIK.calculs || {}).rationLots = ARVORIK_RATION_LOTS; }
