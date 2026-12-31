/* =====================================================================
   calculs/moteur.js – FICHIER GÉNÉRÉ, ne pas modifier : fabriqué par outils/moteur_gs.js.
   Moteur unique des rations : le même code sur le téléphone et sur le serveur.
   Après un changement d'un morceau : node outils/moteur_gs.js
   Sources :
     calculs/moteur/base.js  sha256 b4cea5f4b38f3f72
     calculs/moteur/modes.js  sha256 988ac0cafc962894
     calculs/moteur/recalcul.js  sha256 aae5599743f5fb07
     calculs/moteur/prepa.js  sha256 71112f0ed8754535
   ===================================================================== */
/* ======================= calculs/moteur/base.js (recopié tel quel) ======================= */
;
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

/* sans marge : sert à changer des heures en kilos */
function kgHeure(R, vaches) {
  var v = nombre(vaches);
  return R && R.ok && v !== null && v >= 0 ? v * R.brutVache / 24 : null;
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

/* ======================= calculs/moteur/modes.js (recopié tel quel) ======================= */
;
/* Moteur des rations – modes de préparation d'une mélangeuse.
   M1 taille : « 9 000 kg ». M2 jusqua : « il reste 3 h au nord, 1 h au sud, jusqu'à demain 15 h ».
   M3 inverse : « avec ces kilos, jusqu'à quand, pour combien de vaches ? ».
   Fonctions pures. R = résultat de rationDuJour. Les plafonds viennent toujours de l'appelant. */
(function (g) {
  'use strict';
  var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

  var vide = function (v) { return v === undefined || v === null || v === ''; };
  var positif = function (v) { var n = M.nombre(v); return n !== null && n > 0 ? n : null; };
  // nombre positif ou zéro ; absent = defaut ; illisible ou négatif = null
  var zeroOuPlus = function (v, defaut) {
    if (vide(v)) return defaut;
    var n = M.nombre(v);
    return n !== null && n >= 0 ? n : null;
  };
  var texteKg = function (kg) { return String(Math.round(kg)).replace(/\B(?=(\d{3})+$)/g, ' ') + ' kg'; };

  // « demain 11 h 15 », compté à partir du jour de ref (en minutes)
  function quand(min, ref) {
    var d = M.dateDe(min), ecart = Math.floor(min / 1440) - Math.floor(ref / 1440);
    var jour = ecart === 0 ? "aujourd'hui" : ecart === 1 ? 'demain' : 'le ' + d.slice(8, 10) + '/' + d.slice(5, 7);
    return jour + ' ' + Number(d.slice(11, 13)) + ' h ' + d.slice(14, 16);
  }

  function lirePlafonds(p) {
    var prevu = positif(p && p.prevu), max = positif(p && p.max);
    if (prevu === null || max === null) return M.erreur('PLAFOND', 'Taille maximum de la mélangeuse illisible.');
    return { ok: true, prevu: Math.min(prevu, max), max: max };   // le prévu ne dépasse jamais le maximum
  }

  // marge et appétit : ce qui sert à prévoir
  function lireAppetit(e) {
    var marge = zeroOuPlus(e.margePct, 3), appetit = vide(e.appetitKgMS) ? undefined : positif(e.appetitKgMS);
    if (marge === null || appetit === null) return M.erreur('CONSO', 'Consommation des vaches illisible.');
    return { ok: true, margePct: marge, appetitKgMS: appetit };
  }

  // kg par heure que les vaches mangent
  function conso(R, vaches, a) {
    return M.consoHeure(R, { vaches: vaches, margePct: a.margePct, appetitKgMS: a.appetitKgMS });
  }

  // ce que la consommation ajoute à M1 : vaches sur 24 h, heure de fin, minutes de prépa
  function prevision(R, c, vlKg, prepaKg) {
    var r = { ok: true, vaches24: null, fin: null, prepaMin: null };
    if (!c) return r;
    var a = lireAppetit(c), reste = zeroOuPlus(c.resteKg, 0);
    if (!a.ok) return a;
    if (reste === null) return M.erreur('RESTE', "Le reste à l'auge ne peut pas être négatif.");
    r.vaches24 = vlKg / (conso(R, 1, a) * 24);
    if (vide(c.vaches)) return r;
    var vaches = positif(c.vaches);
    if (vaches === null) return M.erreur('VACHES', 'Combien de vaches ?');
    var parHeure = conso(R, vaches, a);
    r.prepaMin = prepaKg / parHeure * 60;
    if (vide(c.distribution)) return r;
    var d = M.minutes(c.distribution);
    if (d === null) return M.erreur('DATE', 'Date ou heure de distribution illisible.');
    r.fin = M.dateDe(d + (vlKg + reste) / parHeure * 60);
    return r;
  }

  // M1 : le total demandé comprend la part de la prépa
  M.taille = function (R, e) {
    if (!R || !R.ok) return R || M.erreur('RATION', 'Ration absente.');
    e = e || {};
    var p = lirePlafonds(e.plafonds), demande = positif(e.totalKg), prepa = zeroOuPlus(e.prepaKg, 0);
    if (!p.ok) return p;
    if (demande === null) return M.erreur('KG', 'Combien de kilos ?');
    if (prepa === null || prepa > demande) return M.erreur('PREPA', 'Poids de la prépa impossible.');
    if (demande > p.max) return M.erreur('PLAFOND_MAX', 'La mélangeuse ne prend pas plus de ' + texteKg(p.max) + '.');
    var pose = M.poserLignes(R, demande, p.max);
    if (pose.ok === false) return pose;
    var vl = pose.total - prepa;
    if (vl < 0) return M.erreur('PREPA', 'Poids de la prépa impossible.');
    var prev = prevision(R, e.conso, vl, prepa);
    if (!prev.ok) return prev;
    var alertes = demande > p.prevu ? [M.alerte('PLAFOND_PREVU', 'orange',
      'Plus que les ' + texteKg(p.prevu) + ' prévus. Vérifie la mélangeuse.')] : [];
    return { ok: true, mode: 'M1', total: pose.total, lignes: pose.lignes, prepaKg: prepa,
      vachesJour: vl / R.brutVache, vaches24: prev.vaches24, fin: prev.fin, prepaMin: prev.prepaMin, alertes: alertes };
  };

  // saisies de M2, lues et contrôlées
  function lireJusqua(e) {
    var p = lirePlafonds(e.plafonds), a = lireAppetit(e), vaches = positif(e.vaches), prepa = zeroOuPlus(e.prepaKg, 0);
    var nordH = zeroOuPlus(e.nordH, null), sudH = zeroOuPlus(e.sudH, null);
    var confirme = vide(e.resteConfirmeKg) ? undefined : zeroOuPlus(e.resteConfirmeKg, null);
    if (!p.ok) return p;
    if (!a.ok) return a;
    if (vaches === null) return M.erreur('VACHES', 'Combien de vaches ?');
    if (nordH === null || sudH === null) return M.erreur('RESTE', "Donne le reste à l'auge au nord et au sud, en heures (0 ou plus).");
    if (confirme === null) return M.erreur('RESTE', "Le reste à l'auge en kilos ne peut pas être négatif.");
    if (prepa === null || prepa > p.prevu) return M.erreur('PREPA', 'Poids de la prépa impossible.');
    var releve = M.minutes(e.releve), distribution = M.minutes(e.distribution), cible = M.minutes(e.cible);
    if (releve === null || distribution === null || cible === null) return M.erreur('DATE', 'Date ou heure illisible.');
    return { ok: true, plafonds: p, appetit: a, vaches: vaches, prepa: prepa, nordH: nordH, sudH: sudH,
      confirme: confirme, releve: releve, distribution: distribution, cible: cible };
  }

  // reste à l'auge en kg : estimé (chaque couloir = la moitié du troupeau), puis à l'heure de distribution
  function resteAuge(R, s) {
    var parHeure = M.kgHeure(R, s.vaches), estime = (s.nordH + s.sudH) / 2 * parHeure;
    var releve = s.confirme === undefined ? estime : s.confirme;
    var passees = Math.max(0, s.distribution - s.releve) / 60;
    return { estime: estime, distribution: Math.max(0, releve - parHeure * passees) };
  }

  // partage pour que les deux couloirs se vident à la même heure
  function couloirs(vlKg, resteKg, s) {
    var heures = s.nordH + s.sudH, partNord = heures > 0 ? s.nordH / heures : 0.5;
    var nord = M.arrondi(Math.max(0, (vlKg + resteKg) / 2 - resteKg * partNord));
    nord = Math.min(nord, vlKg);
    return { nordKg: nord, sudKg: vlKg - nord };
  }

  // une mélangeuse ne suffit pas : les deux propositions et l'alerte
  function tropPourUne(besoin, prevu, fin, ref) {
    var nb = Math.ceil(besoin / prevu), chacune = Math.min(M.arrondi(besoin / nb), prevu);
    var texte = 'Il faudrait ' + texteKg(nb * chacune) + '. Une mélangeuse de ' + texteKg(prevu) +
      " tient jusqu'à " + quand(fin, ref) + '.';
    return {
      propositions: [{ type: 'plusieurs', nb: nb, kgChacune: chacune }, { type: 'plafond', kg: prevu, fin: M.dateDe(fin) }],
      alerte: M.alerte('TROP_POUR_UNE', 'orange', texte)
    };
  }

  // la mélangeuse de M2, une fois le besoin connu
  function planJusqua(R, s, reste, parHeure, besoin) {
    var prevu = s.plafonds.prevu, trop = besoin > prevu;
    var cible = M.arrondi(besoin);
    if (!(cible > 0)) return M.erreur('RIEN', "Rien à préparer : le reste à l'auge suffit.");
    var pose = M.poserLignes(R, trop ? prevu : cible, prevu);
    // l'arrondi ne rogne jamais la part de la prépa
    while (pose.ok && pose.total < s.prepa && cible < prevu) {
      cible = Math.min(prevu, cible + (cible >= 100 ? 5 : 0.5));
      pose = M.poserLignes(R, cible, prevu);
    }
    if (pose.ok === false) return pose;
    if (pose.total < s.prepa) return M.erreur('PREPA', 'Poids de la prépa impossible.');
    if (!(pose.total > 0)) return M.erreur('RIEN', "Rien à préparer : le reste à l'auge suffit.");
    // trop pour une mélangeuse, ou reste plus grand que le besoin des vaches : l'heure vraie, pas l'heure demandée
    var fin = trop || besoin === s.prepa ? s.distribution + (pose.total - s.prepa + reste.distribution) / parHeure * 60 : s.cible;
    var alertes = s.confirme === undefined ? [M.alerte('RESTE_A_CONFIRMER', 'info',
      "Reste à l'auge estimé : " + texteKg(M.arrondi(reste.estime)) + '. Confirme ou corrige.')] : [];
    var plus = trop ? tropPourUne(besoin, prevu, fin, s.releve) : null;
    if (plus) alertes.push(plus.alerte);
    var c = couloirs(pose.total - s.prepa, reste.distribution, s);
    return { ok: true, mode: 'M2', resteEstimeKg: reste.estime, resteAfficheKg: M.arrondi(reste.estime),
      resteDistributionKg: reste.distribution, consoHeure: parHeure, besoinKg: besoin,
      total: pose.total, lignes: pose.lignes, fin: M.dateDe(fin), prepaMin: s.prepa / parHeure * 60,
      nordKg: c.nordKg, sudKg: c.sudKg, propositions: plus ? plus.propositions : [], alertes: alertes };
  }

  // M2 : de quoi tenir jusqu'à l'heure demandée
  M.jusqua = function (R, e) {
    if (!R || !R.ok) return R || M.erreur('RATION', 'Ration absente.');
    var s = lireJusqua(e || {});
    if (!s.ok) return s;
    var reste = resteAuge(R, s), parHeure = conso(R, s.vaches, s.appetit);
    if (s.cible <= s.distribution) return M.erreur('DATE', "L'heure demandée doit être après la distribution.");
    // le reste à l'auge des vaches laitières ne nourrit pas la prépa : elle est toujours faite en entier
    var besoin = Math.max(0, parHeure * (s.cible - s.distribution) / 60 - reste.distribution) + s.prepa;
    if (besoin <= 0) return M.erreur('RIEN', "Rien à préparer : le reste à l'auge suffit.");
    return planJusqua(R, s, reste, parHeure, besoin);
  };

  // M3 : avec ces kilos, jusqu'à quand ?
  M.inverse = function (R, e) {
    if (!R || !R.ok) return R || M.erreur('RATION', 'Ration absente.');
    e = e || {};
    var a = lireAppetit(e), kg = positif(e.kg), vaches = positif(e.vaches);
    var prepa = zeroOuPlus(e.prepaKg, 0), reste = zeroOuPlus(e.resteKg, 0);
    var d = vide(e.distribution) ? undefined : M.minutes(e.distribution);
    if (!a.ok) return a;
    if (kg === null) return M.erreur('KG', 'Combien de kilos ?');
    if (vaches === null) return M.erreur('VACHES', 'Combien de vaches ?');
    if (prepa === null || prepa > kg) return M.erreur('PREPA', 'Poids de la prépa impossible.');
    if (reste === null) return M.erreur('RESTE', "Le reste à l'auge ne peut pas être négatif.");
    if (d === null) return M.erreur('DATE', 'Date ou heure de distribution illisible.');
    var vl = kg - prepa, heures = (vl + reste) / conso(R, vaches, a);
    // ce qui manque pour tenir 24 h se compte sans la marge
    var sansMarge = (vl + reste) / conso(R, vaches, { margePct: 0, appetitKgMS: a.appetitKgMS });
    return { ok: true, mode: 'M3', heures: heures, fin: d === undefined ? null : M.dateDe(d + heures * 60), vachesJour: vl / R.brutVache,
      vaches24: vl / (conso(R, 1, a) * 24), manqueMin: Math.max(0, 24 - sansMarge) * 60, alertes: [] };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= calculs/moteur/recalcul.js (recopié tel quel) ======================= */
;
/* Arvorik – moteur de calcul, morceau « recalcul » (M4) : recalculer la mélangeuse pendant le chargement.
   Fonction pure : aucune horloge, aucune page, aucune feuille, rien modifié dans les entrées. Se sert de base.js (arrondi, alerte, erreur).
   recalculer(R, {cibles: {code: kg}, pesees: [{code, kg}], plafondMax, seuilPct = 3, sansComplement = false})
   On corrige toujours sur la mélangeuse en cours : rien n'est reporté sur la suivante. */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var EPS = 1e-9;
var nombre = v => {   // nombre positif ou nul ; « 1 125 », « 33,8 » ; sinon null
  var t = typeof v === 'number' ? v : /^\s*\d[\d\s\u00a0\u202f]*([.,]\d+)?\s*$/.test(String(v)) ? Number(String(v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) : NaN;
  return isFinite(t) && t >= 0 ? t : null;
};
var somme = (l, f) => l.reduce((a, x) => a + f(x), 0);

/* textes */
var virgule = x => String(Math.round(x * 100) / 100).replace('.', ',');
var kilos = x => {
  x = Math.abs(x);
  return (x >= 10 ? String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, '\u00a0') : String(Math.round(x * 10) / 10).replace('.', ',')) + ' kg';
};
var parVache = x => Math.abs(x) < 0.005 ? 'moins de 0,01 kg par vache' : virgule(Math.abs(x)) + ' kg par vache';
var nomMilieu = n => /^\S[a-zà-ÿ]+(\s|$)/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;   // « de maïs », mais « ZeoBooster »
var de = n => (/^[aeiouyàâéèêëîïôöûüœh]/i.test(n) ? 'd\'' : 'de ') + nomMilieu(n);
var liste = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1];

function texteLigne(x) {
  if (!x.charge) return '';
  if (x.complement) return 'Rajoute ' + kilos(x.aCharger) + ' ' + de(x.nom) + '.';
  if (x.etat === 'a_charger') return '';
  if (Math.abs(x.ecartKg) < 0.25) return x.nom + ' : c\'est bon.';
  var sens = x.ecartKg > 0 ? ' de trop' : ' de moins';
  if (x.etat === 'negligeable') return x.nom + ' : ' + kilos(x.ecartKg) + sens + ', négligeable (' + parVache(x.ecartKgVache) + ').';
  if (x.etat === 'exces') return 'Il reste ' + kilos(x.ecartKg) + ' ' + de(x.nom) + ' en trop : ' + parVache(x.ecartKgVache) + '.';
  return 'Il manque ' + kilos(x.ecartKg) + ' ' + de(x.nom) + ' : ' + parVache(x.ecartKgVache) + '.';
}

function recalculer(R, o) {
  if (!R || R.ok === false) return R || M.erreur('RATION', 'Ration absente.');
  if (!Array.isArray(R.lignes) || !(R.brutVache > 0)) return M.erreur('RATION', 'Ration illisible.');
  if (!o || !o.cibles || typeof o.cibles !== 'object') return M.erreur('CIBLES', 'Les kilos prévus manquent.');
  var plafond = nombre(o.plafondMax), seuil = o.seuilPct === undefined || o.seuilPct === null ? 3 : nombre(o.seuilPct);
  if (!(plafond > 0)) return M.erreur('PLAFOND', 'Le maximum de la mélangeuse est illisible.');
  if (seuil === null) return M.erreur('SEUIL', 'Le seuil en pour cent est illisible.');
  if (o.pesees !== undefined && o.pesees !== null && !Array.isArray(o.pesees)) return M.erreur('PESEE', 'Les pesées sont illisibles.');

  var connus = Object.create(null), cibles = Object.create(null), pesees = Object.create(null), i, code, kg;
  R.lignes.forEach(l => { connus[l.code] = l; });
  for (code in o.cibles) {
    if (!connus[code]) return M.erreur('ALIMENT', 'Aliment prévu absent de la ration : ' + code + '.');
    kg = nombre(o.cibles[code]);
    if (kg === null) return M.erreur('CIBLES', connus[code].nom + ' : kilos prévus illisibles.');
    cibles[code] = kg;
  }
  var recues = o.pesees || [];
  for (i = 0; i < recues.length; i++) {
    code = recues[i] && recues[i].code;
    if (!connus[code]) return M.erreur('ALIMENT', 'Aliment pesé absent de la ration : ' + code + '.');
    kg = nombre(recues[i].kg);
    if (kg === null) return M.erreur('PESEE', connus[code].nom + ' : poids illisible.');
    (pesees[code] = pesees[code] || []).push(kg);
  }

  // 1. les aliments dans l'ordre de chargement, pesées additionnées (triées : l'ordre de saisie ne change rien)
  var A = R.lignes.filter(l => cibles[l.code] !== undefined || pesees[l.code]).map((l, rang) => {
    var cible = cibles[l.code] || 0, charge = somme((pesees[l.code] || []).slice().sort((a, b) => a - b), x => x);
    return {code: l.code, nom: l.nom, ordre: l.ordre, rang: rang, cible: cible, charge: charge,
      tolerance: Math.max(10, cible * (cible < 100 ? 5 : 2) / 100), libre: false};
  }).sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0) || a.rang - b.rang);
  var prevu = somme(A, a => a.cible);
  if (!(prevu > 0)) return M.erreur('CIBLES', 'Aucun kilo prévu dans cette mélangeuse.');
  var maitre = null, k = A.reduce((m, a) => a.cible > 0 && a.charge > a.cible + a.tolerance + EPS && a.charge / a.cible > m ? (maitre = a).charge / a.cible : m, 1);   // maitre = l'aliment qui a donné k

  // 2. les libres : pas pesés, ou pesés à qui il manque assez pour en rajouter
  var assez = (a, coef) => {
    var manque = coef * a.cible - a.charge;
    return manque > coef * a.cible * seuil / 100 + EPS && manque > a.tolerance + EPS;
  };
  A.forEach(a => { a.libre = !a.charge || (!o.sansComplement && assez(a, k)); });

  // 3. le plafond : on réduit les libres ; un libre déjà pesé passé sous le seuil devient fixe
  var plafonne = false;
  /* le plus grand coefficient où cet aliment, déjà chargé et fixe, n'a pas besoin d'un rajout */
  var limite = a => a.libre || !a.charge || !a.cible || o.sansComplement ? Infinity : Math.max((a.charge + a.tolerance) / a.cible, seuil < 100 ? a.charge / a.cible / (1 - seuil / 100) : Infinity);
  var coefficient = () => {
    var fixes = somme(A, a => a.libre ? 0 : a.charge), libres = somme(A, a => a.libre ? a.cible : 0), c = k;
    if (libres > 0 && fixes + k * libres > plafond + EPS) { plafonne = true; c = Math.max(0, (plafond - fixes) / libres); }
    if (!libres && maitre) {   // tout est chargé : le trop se juge sur ce que les autres aliments ont vraiment reçu
      var autres = A.filter(a => a !== maitre && a.cible > 0);
      if (autres.length) c = Math.min(k, somme(autres, a => a.charge) / somme(autres, a => a.cible));
    }
    return A.reduce((m, a) => Math.min(m, limite(a)), c);
  };
  var kApp = coefficient();
  for (var tour = 0; tour < 20; tour++) {
    var sortants = A.filter(a => a.libre && a.charge && !assez(a, kApp));
    if (!sortants.length) break;
    sortants.forEach(a => { a.libre = false; });
    kApp = coefficient();   // il peut remonter (la place libérée sert), jamais au point qu'un aliment devenu fixe manque sans être proposé
  }

  // 4. kilos à charger, puis écarts
  A.forEach(a => { a.aCharger = a.libre ? Math.max(0, M.arrondi(kApp * a.cible - a.charge)) : 0; });
  var chargeKg = somme(A, a => a.charge), total = () => chargeKg + somme(A, a => a.aCharger);
  while (total() > plafond + EPS) {
    var gros = A.reduce((m, a) => a.aCharger > m.aCharger ? a : m, A[0]);
    if (!(gros.aCharger > 0)) break;
    gros.aCharger = Math.max(0, gros.aCharger - 5);
  }
  var totalKg = total(), vaches = totalKg / R.brutVache;
  var lignes = A.map(a => {
    var ecart = a.charge ? a.charge - kApp * a.cible : 0, etat = 'a_charger';
    if (Math.abs(ecart) < 1e-6) ecart = 0;
    if (!a.libre) etat = Math.abs(ecart) <= a.tolerance + EPS || Math.abs(ecart) <= kApp * a.cible * seuil / 100 + EPS ? 'negligeable' : ecart > 0 ? 'exces' : 'manque';
    var x = {code: a.code, nom: a.nom, ordre: a.ordre, charge: a.charge, cibleNouvelle: a.libre ? kApp * a.cible : a.charge, aCharger: a.aCharger,
      complement: a.libre && a.charge > 0 && a.aCharger > 0, ecartKg: ecart, ecartKgVache: vaches > 0 ? ecart / vaches : 0, etat: etat};
    x.texte = texteLigne(x);
    return x;
  });

  // 5. alertes : chacune se lit seule
  var alertes = [], exces = lignes.filter(x => x.etat === 'exces'), rajouts = lignes.filter(x => x.complement);
  if (plafonne || chargeKg > plafond + EPS) {
    var texte = chargeKg > plafond + EPS ? 'Déjà ' + kilos(chargeKg) + ' dans la mélangeuse, plus que ' + kilos(plafond) + ' : ne charge plus rien.'
      : totalKg > chargeKg ? 'Mélangeuse limitée à ' + kilos(plafond) + ' : charge les nouveaux poids.'
      : 'Mélangeuse limitée à ' + kilos(plafond) + ' : ne charge plus rien.';
    alertes.push(M.alerte('PLAFOND_ATTEINT', 'orange', texte));
  }
  if (exces.length) alertes.push(M.alerte('EXCES_RESTANT', 'orange', exces.map(x => x.texte).join(' ')));
  if (rajouts.length) alertes.push(M.alerte('COMPLEMENT_PROPOSE', 'orange', 'Rajoute ' + liste(rajouts.map(x => kilos(x.aCharger) + ' ' + de(x.nom))) + '.'));

  return {ok: true, mode: 'M4', k: k, kApplique: kApp, besoinKg: k * prevu, chargeKg: chargeKg, total: totalKg,
    vachesJour: vaches, lignes: lignes, alertes: alertes};
}

M.recalculer = recalculer;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= calculs/moteur/prepa.js (recopié tel quel) ======================= */
;
/* Moteur, morceau M7 : prépa vêlage (recette par vache et par jour) et mode daté de chaque box.
   La recette est TOUJOURS donnée par l'appelant : aucune recette par défaut ici.
   Fonctions pures : pas d'horloge, rien modifié dans les entrées, jamais d'exception pour une saisie fausse. */
(function (g) {
  'use strict';
  var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};
  var DUREES = [0.5, 1, 1.5, 2], MODES = ['vl', 'maguelo', 'arret'];

  /* Un nombre positif ou nul, sinon null (vide, texte, négatif). */
  function lire(v) {
    if (typeof v === 'string') v = v.trim() === '' ? NaN : Number(v.trim().replace(',', '.'));
    return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null;
  }
  /* Enlève le bruit des décimales d'une somme. */
  function net(x) { return Math.round(x * 1e6) / 1e6; }
  function minutes(t) {
    var m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(t || ''));
    if (!m) return null;
    var x = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), d = new Date(x);
    return d.getUTCDate() === +m[3] && d.getUTCMonth() === +m[2] - 1 && +m[4] < 24 && +m[5] < 60 ? x / 6e4 : null;
  }
  function fin(depuis, jours) {
    var debut = minutes(depuis);
    if (debut === null) return null;
    var d = new Date(Math.round(debut + jours * 1440) * 6e4);
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 16);
  }
  function lireRecette(r) {
    if (!r) return null;
    var vl = lire(r.rationVL), paille = lire(r.paille), zeo = lire(r.zeo);
    return vl > 0 && paille !== null && zeo !== null ? { rationVL: vl, paille: paille, zeo: zeo } : null;
  }
  function sansRecette() { return M.erreur('RECETTE', 'La recette de la prépa manque ou elle est incomplète.'); }

  M.prepaVitalac = function (e) {
    e = e || {};
    var r = lireRecette(e.recette), vaches = lire(e.vaches), jours = lire(e.jours), conso = lire(e.consoHeure);
    if (!r) return sansRecette();
    if (vaches === null) return M.erreur('VACHES', 'Combien de vaches en prépa ?');
    if (DUREES.indexOf(jours) < 0) return M.erreur('JOURS', 'Choisis ½, 1, 1,5 ou 2 jours.');
    /* chaque poids arrondi comme partout : 5 kg à partir de 100, sinon 0,5 */
    var ration = M.arrondi(net(vaches * jours * r.rationVL)), paille = M.arrondi(net(vaches * jours * r.paille)), zeo = M.arrondi(net(vaches * jours * r.zeo));
    return {
      ok: true, mode: 'M7', rationKg: ration, pailleKg: paille, zeoKg: zeo, total: net(ration + paille + zeo),
      /* minutes de ration en moins pour les VL : seule la ration VL est prélevée sur elles */
      moinsMin: conso > 0 ? ration / conso * 60 : null,
      jusqua: fin(e.depuis, jours)
    };
  };

  M.prepaInverse = function (e) {
    e = e || {};
    var r = lireRecette(e.recette), vaches = lire(e.vaches), kg = lire(e.kgRation);
    if (!r) return sansRecette();
    if (!(vaches > 0)) return M.erreur('VACHES', 'Combien de vaches en prépa ?');
    if (kg === null) return M.erreur('KG', 'Combien de kilos de ration ?');
    var jours = kg / (vaches * r.rationVL);
    return { ok: true, mode: 'M7', jours: jours, jusqua: fin(e.depuis, jours) };
  };

  /* La ligne au plus grand « du » déjà commencé ; à date égale, la dernière écrite gagne. Aucune : arrêt. */
  M.modeDuLot = function (lignes, box, dateIso) {
    var jour = String(dateIso || '').slice(0, 10), choix = null;
    if (minutes(jour + 'T00:00') !== null && Array.isArray(lignes)) {
      lignes.forEach(function (l) {
        if (!l || l.box !== box) return;
        var du = String(l.du || '').slice(0, 10);
        if (minutes(du + 'T00:00') === null || du > jour) return;
        if (!choix || du >= choix.du) choix = { mode: l.mode, du: du };
      });
    }
    if (!choix) return { mode: 'arret', du: '', source: 'defaut' };
    /* un mode inconnu ne fait jamais revenir un ancien mode : arrêt */
    return { mode: MODES.indexOf(choix.mode) < 0 ? 'arret' : choix.mode, du: choix.du, source: 'base' };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= fin : Node et navigateur ======================= */
;(function (g) {
  'use strict';
  var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};
  if (typeof window !== 'undefined') { var A = window.ARVORIK = window.ARVORIK || {}; (A.calculs = A.calculs || {}).moteur = M; }
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof globalThis !== 'undefined' ? globalThis : this);
