/* Arvorik – moteur de calcul, morceau « lots » (M8) : le prémix commun (plusieurs lots, une mélangeuse) et Plémy (un seul lot).
   Recette, effectifs, grammes et plafonds sont TOUJOURS donnés par l'appelant. Fonctions pures, rien modifié dans les entrées.
   Matière sèche d'un lot = effectif × kg MS de prémix par tête × (jours − reste ÷ 24) × (1 + marge).
   Aliment déjà pesé, ou stock trop court : la différence de matière sèche va à « compensePar », puis au dernier aliment
   de l'ordre encore libre (jamais un minéral, et pas plus loin). Les phrases à montrer sont dans « messages », les vraies alertes dans « alertes ».
   Saisie fausse : {ok: false, code, message}. */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var PAILLE_MS_DEFAUT = 88;   // contrat V2
var absent = v => v === undefined || v === null || v === '';
/* un nombre positif ou nul ; « defaut » si rien n'est donné ; null si illisible */
var lire = (v, defaut) => {
  if (absent(v)) return defaut === undefined ? null : defaut;
  var x = M.nombre(v);
  return x !== null && x >= 0 ? x : null;
};
var net = x => Math.round(x * 1e6) / 1e6;
var pasDe = kg => Math.abs(kg) >= 100 ? 5 : 0.5;
var dessous = kg => net(Math.floor(kg / pasDe(kg) + 1e-9) * pasDe(kg));
var virgule = x => String(Math.round(x * 100) / 100).replace('.', ',');
var minuscule = n => /^\S[a-zà-ÿ]+(\s|$)/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;
var majuscule = t => t.charAt(0).toUpperCase() + t.slice(1);
var voyelle = n => /^[aeiouyàâéèêëîïôöûüœh]/i.test(n);
var avecArticle = n => (voyelle(n) ? 'l\'' : (/^\S+e(\s|$)/i.test(n) ? 'la ' : 'le ')) + minuscule(n);
var de = n => (voyelle(n) ? 'd\'' : 'de ') + minuscule(n);
var err = (code, message) => M.erreur(code, message);

/* la recette (part de matière sèche), les minéraux (grammes par tête) et les lots, lus et vérifiés */
function lireEntree(e) {
  if (!e || typeof e !== 'object') return err('RECETTE', 'La recette est vide.');
  var pailleMs = lire(e.pailleMs, PAILLE_MS_DEFAUT), marge = lire(e.margePct, 0);
  if (pailleMs === null || !(pailleMs > 0 && pailleMs <= 100)) return err('MS', 'Paille : matière sèche illisible.');
  if (marge === null) return err('MARGE', 'La marge est illisible.');
  if (!Array.isArray(e.recette) || !e.recette.length) return err('RECETTE', 'La recette est vide.');
  if (!Array.isArray(e.lots) || !e.lots.length) return err('LOTS', 'Choisis au moins un lot.');

  var vus = Object.create(null), items = [], i, a, code, nom, ms, v;
  var tous = e.recette.map(x => [x, false]).concat((e.mineraux || []).map(x => [x, true]));
  for (i = 0; i < tous.length; i++) {
    a = tous[i][0] || {};
    code = String(absent(a.code) ? '' : a.code); nom = String(a.nom || code);
    if (!code || vus[code]) return err('RECETTE', 'Aliment sans code, ou en double (' + nom + ').');
    vus[code] = true;
    ms = lire(a.ms);
    if (!(ms > 0 && ms <= 100)) return err('MS', nom + ' : matière sèche illisible.');
    v = lire(tous[i][1] ? a.gTete : a.pctMS);
    if (v === null) return err('RECETTE', nom + (tous[i][1] ? ' : grammes par tête illisibles.' : ' : part illisible.'));
    items.push({code: code, nom: nom, ms: ms / 100, mineral: tous[i][1], part: v,
      ordre: absent(a.ordre) || M.nombre(a.ordre) === null ? i : M.nombre(a.ordre),
      compensePar: String(a.compensePar || '')});
  }
  var parts = items.reduce((s, x) => s + (x.mineral ? 0 : x.part), 0);
  if (!(parts > 0)) return err('RECETTE', 'La recette est vide.');
  items.forEach(x => { if (!x.mineral) x.part /= parts; });
  items.sort((x, y) => x.ordre - y.ordre);

  var lots = [], l, effectif, kgMS, pailleKg, resteH, pailleTete;
  for (i = 0; i < e.lots.length; i++) {
    a = e.lots[i] || {};
    nom = String(a.nom || a.code || 'Lot');
    effectif = lire(a.effectif); kgMS = lire(a.kgMS); pailleKg = lire(a.pailleKg, 0); resteH = lire(a.resteH, 0);
    if (effectif === null) return err('EFFECTIF', nom + ' : combien d\'animaux ?');
    if (kgMS === null) return err('KGMS', nom + ' : kilos de matière sèche par tête illisibles.');
    if (pailleKg === null) return err('PAILLE', nom + ' : kilos de paille illisibles.');
    if (resteH === null) return err('RESTE', nom + ' : heures de reste illisibles.');
    pailleTete = pailleKg * pailleMs / 100;
    l = {code: a.code, nom: nom, effectif: effectif, resteH: resteH, pailleKg: pailleKg, msPaille: pailleTete,
      msPremix: a.pailleComprise === false || a.pailleComprise === 'non' ? kgMS : net(kgMS - pailleTete)};
    if (l.msPremix < 0) return err('KGMS', nom + ' : la paille dépasse déjà les kilos de matière sèche demandés.');
    lots.push(l);
  }
  return {ok: true, items: items, lots: lots, marge: marge / 100};
}

/* jours de chaque lot (reste enlevé, marge comprise), matière sèche totale et kilos prévus de chaque aliment (non arrondis) */
function prevoir(E, jours) {
  var msTotal = 0, tetesJours = 0;
  var durees = E.lots.map(l => {
    var d = Math.max(0, jours - l.resteH / 24) * (1 + E.marge);
    msTotal += l.effectif * l.msPremix * d;
    tetesJours += l.effectif * d;
    return d;
  });
  var msMin = 0, kg = Object.create(null);
  E.items.forEach(x => { if (x.mineral) { kg[x.code] = tetesJours * x.part / 1000; msMin += kg[x.code] * x.ms; } });
  E.items.forEach(x => { if (!x.mineral) kg[x.code] = (msTotal - msMin) * x.part / x.ms; });
  return {durees: durees, msTotal: msTotal, msMin: msMin, kg: kg};
}

/* les kilos à charger, avec ce qui est déjà pesé et les stocks */
function charger(E, P, pesees, stocks, alertes) {
  var L = E.items.map(x => ({x: x, prevu: P.kg[x.code], kg: P.kg[x.code], fixe: '', stock: stocks[x.code]}));
  var parCode = Object.create(null);
  L.forEach(l => { parCode[l.x.code] = l; });
  var dernier = null;
  L.forEach(l => {
    if (pesees[l.x.code] !== undefined) { l.fixe = 'pese'; l.kg = pesees[l.x.code]; }
    else if (l.stock !== undefined && M.arrondi(l.prevu) > l.stock + 1e-9) { l.fixe = 'stock'; l.kg = dessous(l.stock); }
  });
  /* un seul « dernier » : on ne remonte pas plus loin dans la recette, le reste est dit dans une alerte */
  L.forEach(l => { if (!l.x.mineral && !l.fixe) dernier = l; });
  var reste = 0;   // matière sèche qui n'a trouvé aucun aliment (positive : il en manque)
  L.filter(l => l.fixe).forEach(src => {
    var delta = (src.prevu - src.kg) * src.x.ms, essais = 0, r;
    while (Math.abs(delta) > 1e-9 && essais++ < L.length + 1) {
      r = parCode[src.x.compensePar];
      if (!r || r.fixe || r.x.mineral) r = dernier;
      if (!r || r.fixe) break;
      var voulu = r.kg * r.x.ms + delta;
      if (voulu < 0) { delta = voulu; r.kg = 0; r.fixe = 'vide'; }
      else if (r.stock !== undefined && voulu / r.x.ms > r.stock + 1e-9) { r.fixe = 'stock'; r.kg = dessous(r.stock); delta = voulu - r.kg * r.x.ms; }
      else { r.kg = voulu / r.x.ms; delta = 0; }
    }
    reste += delta;
  });
  L.forEach(l => { l.kgRond = l.fixe === 'pese' || l.fixe === 'stock' ? l.kg : M.arrondi(l.kg); });

  /* sur une petite quantité, les arrondis peuvent s'écarter de plus de 1 % : on corrige d'un pas à la fois */
  var voulue = P.msTotal - reste, ecart = () => voulue - L.reduce((s, l) => s + l.kgRond * l.x.ms, 0);
  for (var tour = 0; tour < 10 && Math.abs(ecart()) > 0.009 * voulue; tour++) {
    var d = ecart(), mieux = null;
    L.forEach(l => {
      if (l.fixe || l.x.mineral || !(l.kgRond > 0)) return;
      var k = l.kgRond + (d > 0 ? 1 : -1) * pasDe(l.kgRond), apres = Math.abs(d - (k - l.kgRond) * l.x.ms);
      if (k >= 0 && (l.stock === undefined || k <= l.stock) && apres < Math.abs(d) && (!mieux || apres < mieux.apres)) mieux = {l: l, k: k, apres: apres};
    });
    if (!mieux) break;
    mieux.l.kgRond = net(mieux.k);
  }
  if (Math.abs(reste) > 0.5) alertes.push(M.alerte(reste > 0 ? 'MS_MANQUANTE' : 'MS_EN_TROP', 'orange',
    (reste > 0 ? 'Il manque ' : 'Il y a ') + virgule(Math.abs(reste)) + ' kg de matière sèche' + (reste > 0 ? ', rien pour les remplacer.' : ' en trop.')));
  return L;
}

/* « Trop de foin : l'herbe baisse de 905 kg. » */
function phrases(L) {
  var causes = [], effets = [];
  L.forEach(l => {
    var prevu = M.arrondi(l.prevu), diff = net(l.kgRond - prevu);
    if (l.fixe === 'stock') causes.push(minuscule(l.x.nom) + ' limité à ' + virgule(l.kgRond) + ' kg');
    else if (l.fixe === 'pese') {
      if (Math.abs(diff) >= pasDe(prevu)) causes.push((diff > 0 ? 'trop ' : 'pas assez ') + de(l.x.nom));
    } else if (diff !== 0) effets.push(avecArticle(l.x.nom) + (diff > 0 ? ' augmente de ' : ' baisse de ') + virgule(Math.abs(diff)) + ' kg');
  });
  return causes.length && effets.length ? [majuscule(causes.join(', ')) + ' : ' + effets.join(', ') + '.'] : [];
}

function lireQuantites(v, pesees) {
  var out = Object.create(null), liste = pesees ? (v || []) : Object.keys(v || {}).map(c => ({code: c, kg: v[c]}));
  for (var i = 0; i < liste.length; i++) {
    var p = liste[i] || {};
    if (!pesees && absent(p.kg)) continue;   // stock non renseigné : pas de limite
    var kg = lire(p.kg), code = String(p.code);
    if (kg === null) return err('KG', 'Kilos illisibles (' + code + ').');
    out[code] = net((pesees && out[code] || 0) + kg);
  }
  return {ok: true, q: out};
}

function premix(e) {
  var E = lireEntree(e);
  if (!E.ok) return E;
  var jours = lire(e.jours), max = lire(e.dureeMax, Infinity), plafonds = e.plafonds || {};
  var plafondMax = lire(plafonds.max, Infinity), prevu = lire(plafonds.prevu, Infinity);
  if (!(jours > 0)) return err('JOURS', 'Pour combien de jours ?');
  if (max === null) return err('DUREE_MAX', 'La durée la plus longue est illisible.');
  if (plafondMax === null || prevu === null) return err('PLAFOND_MAX', 'Le maximum de la mélangeuse est illisible.');
  var seul = E.lots.length === 1 && !E.items.some(x => x.mineral);
  if (jours > max + 1e-9) return err('DUREE_MAX', (seul ? 'Mélange' : 'Prémix') + ' de ' + virgule(jours) + ' jours : ' + virgule(max) + ' jours au plus avec de la fibre.');
  var P = prevoir(E, jours);
  if (P.msMin > P.msTotal + 1e-9) return err('KGMS', 'Les minéraux dépassent les kilos de matière sèche demandés.');
  if (!(P.msTotal > 0)) return err('KGMS', 'Rien à préparer : vérifie les animaux, les kilos et le reste.');

  var pesees = lireQuantites(e.pesees, true), stocks = lireQuantites(e.stocks, false);
  if (!pesees.ok) return pesees;
  if (!stocks.ok) return stocks;
  var alertes = [];
  Object.keys(pesees.q).forEach(c => {
    if (!E.items.some(x => x.code === c)) alertes.push(M.alerte('HORS_RECETTE', 'orange', c + ' : chargé mais pas dans la recette, pas compté.'));
  });
  var somme = l => net(l.reduce((s, x) => s + x.kgRond, 0));
  var tropLourd = t => 'Trop lourd : ' + virgule(t) + ' kg pour ' + virgule(plafondMax) + ' kg au plus.';
  /* le plan voulu doit tenir ; une fois des aliments chargés, on ne bloque plus : on le dit */
  var vide = Object.create(null), plan = somme(charger(E, P, vide, stocks.q, []));
  var dejaCharge = Object.keys(pesees.q).length > 0;
  if (plan > plafondMax) return err('PLAFOND_MAX', tropLourd(plan) + ' Prépare moins de jours.');
  var L = charger(E, P, pesees.q, stocks.q, alertes), total = somme(L);
  if (dejaCharge && total > plafondMax) alertes.push(M.alerte('PLAFOND_MAX', 'rouge', tropLourd(total)));
  else if (total > prevu) alertes.push(M.alerte('PLAFOND_PREVU', 'orange', virgule(total) + ' kg : plus que les ' + virgule(prevu) + ' kg prévus.'));

  /* kilos de chaque lot : sa part de matière sèche du prémix, puis sa paille (hors mélangeuse au départ) */
  var lots = E.lots.map((l, i) => {
    var ms = l.effectif * l.msPremix * P.durees[i];
    return {code: l.code, nom: l.nom, effectif: l.effectif, kgMSPremix: l.msPremix, kgMSPaille: net(l.msPaille),
      kgMSTotal: net(l.msPremix + l.msPaille), kgPremix: M.arrondi(total * ms / P.msTotal), kgPaille: M.arrondi(l.effectif * l.pailleKg * P.durees[i])};
  });
  var diff = total - lots.reduce((s, l) => s + l.kgPremix, 0);
  if (Math.abs(diff) > 5) {
    var gros = lots.reduce((a, l) => l.kgPremix > a.kgPremix ? l : a);
    gros.kgPremix = net(gros.kgPremix + Math.round(diff / 5) * 5);
  }
  /* tournée : premier lot, recharge de la paille, puis les autres ; un premier lot avec paille la fait charger avant */
  var servis = lots.filter(l => l.kgPremix + l.kgPaille > 0), paille = net(servis.reduce((s, l) => s + l.kgPaille, 0)), tournee = [];
  servis.forEach(l => { tournee.push({etape: 'distribuer', lot: l.code, kg: net(l.kgPremix + l.kgPaille)}); });
  if (paille > 0) tournee.splice(servis[0].kgPaille > 0 ? 0 : 1, 0, {etape: 'paille', kg: paille});

  var cumul = 0;
  return {ok: true, mode: 'M8', jours: jours, total: total, kgMS: net(P.msTotal),
    msPct: total > 0 ? L.reduce((s, l) => s + l.kgRond * l.x.ms, 0) / total * 100 : 0,
    lignes: L.map(l => ({code: l.x.code, nom: l.x.nom, ordre: l.x.ordre, kg: l.kgRond, cumul: cumul = net(cumul + l.kgRond)})),
    lots: lots, tournee: tournee, alertes: alertes, messages: phrases(L)};
}

/* « 1 000 kg de foin, combien de jours ? » : la même entrée que premix, plus code et kg */
function joursPour(e) {
  var E = lireEntree(e);
  if (!E.ok) return E;
  var code = String(e.code), kg = lire(e.kg), item = E.items.find(x => x.code === code);
  if (!item) return err('CODE', 'Cet aliment n\'est pas dans la recette.');
  if (kg === null) return err('KG', 'Combien de kilos ?');
  var parJour = prevoir({items: E.items, marge: E.marge, lots: E.lots.map(l => Object.assign({}, l, {resteH: 0}))}, 1).kg[code];
  if (!(parJour > 0)) return err('KG', item.nom + ' : rien à consommer par jour.');
  var bas = 0, haut = 1, i;
  while (prevoir(E, haut).kg[code] < kg && haut < 1e6) haut *= 2;
  for (i = 0; i < 60; i++) {
    var milieu = (bas + haut) / 2;
    if (prevoir(E, milieu).kg[code] < kg) bas = milieu; else haut = milieu;
  }
  var max = lire(e.dureeMax, Infinity), alertes = [];
  if (max !== null && haut > max + 1e-9) alertes.push(M.alerte('DUREE_MAX', 'orange', virgule(max) + ' jours au plus avec de la fibre.'));
  return {ok: true, jours: haut, kgParJour: parJour, alertes: alertes};
}

Object.assign(M, {premix: premix, joursPour: joursPour});
})(typeof globalThis !== 'undefined' ? globalThis : this);
