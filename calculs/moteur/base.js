/* Arvorik – moteur de calcul, morceau « base » : nombres, dates, ration du jour, kilos par heure, lignes à charger.
   Fonctions pures : aucune horloge, aucune page, aucune feuille, rien modifié dans les entrées.
   Saisie fausse : {ok: false, code, message} (les fonctions qui rendent un seul nombre rendent null). */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var absent = v => v === undefined || v === null || v === '';
var nombre = v => {   // 1125, « 1 125 », « 33,8 » ; sinon null (jamais 0 à la place d'un chiffre illisible)
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var t = String(absent(v) ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
/* « AAAA-MM-JJTHH:MM », heure de la ferme : comme calculs/ration_depart.js */
var minutes = t => {
  var m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(t || ''));
  if (!m) return null;
  var x = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), d = new Date(x);
  return d.getUTCDate() === +m[3] && d.getUTCMonth() === +m[2] - 1 && +m[4] < 24 && +m[5] < 60 ? x / 6e4 : null;
};
var dateDe = min => typeof min === 'number' && isFinite(min) ? new Date(Math.round(min) * 6e4).toISOString().slice(0, 16) : null;
var erreur = (code, message) => ({ok: false, code: code, message: message});
var alerte = (code, niveau, texte) => ({code: code, niveau: niveau, texte: texte});

/* 5 kg à partir de 100 kg, 0,5 kg en dessous ; le demi monte */
function arrondi(kg) {
  var x = nombre(kg);
  if (x === null) return null;
  var pas = Math.abs(x) >= 100 ? 5 : 0.5;
  return Math.round(x / pas + 1e-9) * pas;
}

var kgTexte = x => String(Math.round(x * 100) / 100).replace('.', ',');
var nomMilieu = n => /^\S[a-zà-ÿ]+(\s|$)/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;   // « de maïs », mais « ZeoBooster »
var de = n => (/^[aeiouyàâéèêëîïôöûüœh]/i.test(n) ? 'd\'' : 'de ') + nomMilieu(n);

/* une ligne de ration lue : {…, brut} ou une erreur */
function lireLigne(a, vus) {
  if (!a || typeof a !== 'object') return erreur('RATION', 'Ration illisible.');
  var code = String(absent(a.code) ? '' : a.code), nom = String(a.nom || code);
  if (!code || vus[code]) return erreur('RATION', 'Ration : aliment sans code, ou en double (' + nom + ').');
  vus[code] = true;
  var kgMS = nombre(a.kgMS), ms = nombre(a.ms), max = absent(a.maxBrut) ? null : nombre(a.maxBrut);
  if (kgMS === null || kgMS < 0) return erreur('RATION', nom + ' : kilos de matière sèche illisibles.');
  if (kgMS > 0 && !(ms > 0 && ms <= 100)) return erreur('MS', nom + ' : matière sèche illisible.');
  if (!absent(a.maxBrut) && (max === null || max < 0)) return erreur('RATION', nom + ' : maximum par vache illisible.');
  return Object.assign({}, a, {code: code, nom: nom, kgMS: kgMS, ms: ms, brut: kgMS > 0 ? kgMS / ms * 100 : 0, maxBrut: max > 0 ? max : null});
}

/* bloque la ligne à son maximum ; la matière sèche en trop va au remplaçant (lui-même bloqué s'il a un maximum) */
function plafonner(l, parCode, alertes, passes) {
  if (l.maxBrut === null || !(l.brut > l.maxBrut + 0.005)) return null;
  var manque = l.kgMS - l.maxBrut * l.ms / 100, r = parCode[String(l.compensePar || '')];
  var debut = l.nom + ' bloqué à ' + kgTexte(l.maxBrut) + ' kg par vache : ';
  l.brut = l.maxBrut;
  l.kgMS -= manque;
  passes[l.code] = true;
  if (!r || passes[r.code]) {
    alertes.push(alerte('MS_MANQUANTE', 'orange', debut + 'il manque ' + kgTexte(manque) + ' kg de matière sèche par vache, rien pour le remplacer.'));
    return null;
  }
  if (!(r.ms > 0 && r.ms <= 100)) return erreur('MS', r.nom + ' : matière sèche illisible.');
  var plus = manque / r.ms * 100;
  r.kgMS += manque;
  r.brut += plus;
  alertes.push(alerte('PLAFOND_ALIMENT', 'orange', debut + kgTexte(plus) + ' kg ' + de(r.nom) + ' en plus.'));
  return plafonner(r, parCode, alertes, passes);
}

/* lignes = [{code, nom, ordre, kgMS, ms, maxBrut?, compensePar?}], kg de matière sèche par vache et par jour */
function rationDuJour(lignes) {
  if (!Array.isArray(lignes) || !lignes.length) return erreur('RATION', 'La ration est vide.');
  var l = [], vus = Object.create(null), parCode = Object.create(null), alertes = [], i, x;
  for (i = 0; i < lignes.length; i++) {
    x = lireLigne(lignes[i], vus);
    if (x.ok === false) return x;
    l.push(x);
    parCode[x.code] = x;
  }
  for (i = 0; i < l.length; i++) {
    x = plafonner(l[i], parCode, alertes, Object.create(null));
    if (x) return x;
  }
  var brutVache = l.reduce((a, y) => a + y.brut, 0), kgMSVache = l.reduce((a, y) => a + y.kgMS, 0);
  if (!(brutVache > 0)) return erreur('RATION', 'La ration est vide.');
  l.forEach(y => { y.part = y.brut / brutVache; });
  return {ok: true, lignes: l, brutVache: brutVache, kgMSVache: kgMSVache, msPct: kgMSVache / brutVache * 100, alertes: alertes};
}

/* sans marge : sert à changer des heures en kilos. appetitKgMS (facultatif) : ce que les vaches mangent vraiment, en kg de MS
   par vache et par jour (le même chiffre que pour prévoir) ; absent : la ration prévue. */
function kgHeure(R, vaches, appetitKgMS) {
  var v = nombre(vaches);
  if (!R || !R.ok || v === null || v < 0) return null;
  if (absent(appetitKgMS)) return v * R.brutVache / 24;
  var app = nombre(appetitKgMS);
  return app === null || app < 0 ? null : app / (R.msPct / 100) * v / 24;
}

/* avec marge : sert à prévoir */
function consoHeure(R, o) {
  if (!R || !R.ok || !o) return null;
  var v = nombre(o.vaches), marge = absent(o.margePct) ? 3 : nombre(o.margePct), app = absent(o.appetitKgMS) ? R.kgMSVache : nombre(o.appetitKgMS);
  if (v === null || v < 0 || marge === null || marge < 0 || app === null || app < 0) return null;
  return app / (R.msPct / 100) * v * (1 + marge / 100) / 24;
}

/* les kilos de chaque aliment, dans l'ordre de chargement ; jamais plus que le plafond */
function poserLignes(R, totalKg, plafondMax) {
  if (!R || !R.ok) return R && R.ok === false ? R : erreur('RATION', 'La ration est vide.');
  var voulu = nombre(totalKg), max = absent(plafondMax) ? Infinity : nombre(plafondMax);
  if (voulu === null || !(voulu > 0)) return erreur('KG', 'Total de kilos illisible.');
  if (max === null || !(max > 0)) return erreur('KG', 'Maximum de la mélangeuse illisible.');
  var total = Math.min(voulu, max);
  var lignes = R.lignes.filter(l => l.brut > 0).map((l, i) => ({code: l.code, nom: l.nom, ordre: l.ordre, kgExact: total * l.part, kg: arrondi(total * l.part), rang: nombre(l.ordre) === null ? i : nombre(l.ordre)}))
    .sort((a, b) => a.rang - b.rang);
  var somme = () => lignes.reduce((a, l) => a + l.kg, 0), gros = lignes.reduce((a, l) => l.kgExact > a.kgExact ? l : a);
  gros.kg = Math.max(0, gros.kg + Math.round((total - somme()) / 5) * 5);   // au plus près du total demandé : 2,5 kg au plus
  while (somme() > max && gros.kg > 0) gros.kg = Math.max(0, gros.kg - 5);
  var cumul = 0;
  return {ok: true, lignes: lignes.map(l => ({code: l.code, nom: l.nom, ordre: l.ordre, kg: l.kg, kgExact: l.kgExact, cumul: cumul += l.kg})), total: somme()};
}

Object.assign(M, {nombre: nombre, minutes: minutes, dateDe: dateDe, erreur: erreur, alerte: alerte, arrondi: arrondi,
  rationDuJour: rationDuJour, kgHeure: kgHeure, consoHeure: consoHeure, poserLignes: poserLignes});
})(typeof globalThis !== 'undefined' ? globalThis : this);
