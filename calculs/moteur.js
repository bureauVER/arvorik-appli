/* =====================================================================
   calculs/moteur.js – FICHIER GÉNÉRÉ, ne pas modifier : fabriqué par outils/moteur_gs.js.
   Moteur unique des rations : le même code sur le téléphone et sur le serveur.
   Après un changement d'un morceau : node outils/moteur_gs.js
   Sources :
     calculs/moteur/base.js  sha256 c43b87b9470f69e7
     calculs/moteur/modes.js  sha256 3cfabba1bf195ce9
     calculs/moteur/recalcul.js  sha256 aae5599743f5fb07
     calculs/moteur/prepa.js  sha256 71112f0ed8754535
     calculs/moteur/contraintes.js  sha256 3fd3ba174373004d
     calculs/moteur/partage.js  sha256 4517db669a8f8ddd
     calculs/moteur/lots.js  sha256 11d1c8e54f8e5d91
     calculs/moteur/demande.js  sha256 a16180604c43aae5
     calculs/moteur/chargement.js  sha256 c92bd11e32543eb5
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
    var parHeure = M.kgHeure(R, s.vaches, s.appetit.appetitKgMS), estime = (s.nordH + s.sudH) / 2 * parHeure;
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

/* ======================= calculs/moteur/contraintes.js (recopié tel quel) ======================= */
;
/* Arvorik – moteur de calcul, morceau « contraintes » : recalcul en chargeant, le meilleur compromis (contrat V2, b).
   Fonction pure : aucune horloge, aucune page, aucune feuille, rien modifié dans les entrées. Se sert de base.js et recalcul.js.
   compromis(R, {cibles, pesees, plafondMax, seuilPct = 3, seuilMineralPct = 5, categories: {code: 'fibre'|'mineral'|…},
                 nonCompletables: [codes], stocks: {code: kg encore disponibles}, manqueMaxPct: {fibre: 5, autre: 10}, sansComplement})
   C'est recalculer, plus : aliment qu'on ne peut plus compléter, stock limité, fibre d'abord, remplaçant à matière sèche égale,
   alerte minéral,
   alerte d'un aliment au-dessus de son maximum par vache (maxBrut de la ligne de ration ; les kilos ne sont pas baissés). On corrige toujours sur la mélangeuse en cours : rien n'est reporté sur la suivante. */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var EPS = 1e-9;
var somme = (l, f) => l.reduce((a, x) => a + f(x), 0);
var enDessous = kg => { var pas = kg >= 100 ? 5 : 0.5; return Math.max(0, Math.floor(kg / pas + 1e-9) * pas); };

/* textes */
var virgule = x => String(Math.round(x * 100) / 100).replace('.', ',');
var milliers = x => String(x).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
var kilos = x => {
  x = Math.abs(x);
  return (x >= 10 ? milliers(Math.round(x)) : String(Math.round(x * 10) / 10).replace('.', ',')) + ' kg';
};
var parVache = x => Math.abs(x) < 0.005 ? 'moins de 0,01 kg par vache' : virgule(Math.abs(x)) + ' kg par vache';
var nomMilieu = n => /^\S[a-zà-ÿ]+(\s|$)/.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;
var de = n => (/^[aeiouyàâéèêëîïôöûüœh]/i.test(n) ? 'd\'' : 'de ') + nomMilieu(n);
var liste = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1];

var manqueTexte = (kg, nom, vaches) => 'Il manque ' + kilos(kg) + ' ' + de(nom) + ' : ' + parVache(vaches > 0 ? kg / vaches : 0) + '.';

function texteLigne(x, a, vaches) {
  if (a.donne > 0) {
    var t = 'Il manque ' + kilos(x.ecartKg) + ' ' + de(x.nom) + ' : ' + kilos(a.donne) + ' ' + de(a.rempl.nom) + ' à la place.';
    return x.etat === 'compense' ? t : t + ' ' + 'Il manque encore ' + kilos(a.resteManque) + ' : ' + parVache(vaches > 0 ? a.resteManque / vaches : 0) + '.';
  }
  if (x.etat === 'manque') return manqueTexte(x.ecartKg, x.nom, vaches);
  if (x.complement) return 'Rajoute ' + kilos(x.aCharger) + ' ' + de(x.nom) + '.';
  if (x.etat === 'a_charger') return '';
  if (Math.abs(x.ecartKg) < 0.25) return x.nom + ' : c\'est bon.';
  var sens = x.ecartKg > 0 ? ' de trop' : ' de moins';
  if (x.etat === 'negligeable') return x.nom + ' : ' + kilos(x.ecartKg) + sens + ', négligeable (' + parVache(x.ecartKgVache) + ').';
  return 'Il reste ' + kilos(x.ecartKg) + ' ' + de(x.nom) + ' en trop : ' + parVache(x.ecartKgVache) + '.';
}

function compromis(R, o) {
  if (!R || R.ok === false) return R || M.erreur('RATION', 'Ration absente.');
  o = o || {};
  var defaut = (v, d) => v === undefined || v === null || v === '' ? d : M.nombre(v);
  // 1. pesées additionnées, tolérance, kBesoin et contrôle des entrées : ceux de recalculer
  var base = M.recalculer(R, {cibles: o.cibles, pesees: o.pesees, plafondMax: o.plafondMax, seuilPct: o.seuilPct, sansComplement: o.sansComplement});
  if (!base.ok) return base;
  var plafond = M.nombre(o.plafondMax), seuil = defaut(o.seuilPct, 3), seuilMin = defaut(o.seuilMineralPct, 5);
  var max = o.manqueMaxPct || {}, maxFibre = defaut(max.fibre, 5), maxAutre = defaut(max.autre, 10);
  if (seuilMin === null || seuilMin < 0) return M.erreur('SEUIL', 'Le seuil du minéral est illisible.');
  if (!(maxFibre >= 0 && maxFibre < 100 && maxAutre >= 0 && maxAutre < 100)) return M.erreur('SEUIL', 'Le manque permis est illisible.');
  if (o.nonCompletables && !Array.isArray(o.nonCompletables)) return M.erreur('CONTRAINTE', 'La liste des aliments à ne plus rajouter est illisible.');
  var categories = o.categories || {}, fermes = o.nonCompletables || [], stocks = Object.create(null), code, kg;
  for (code in o.stocks || {}) {
    if (o.stocks[code] === undefined || o.stocks[code] === null || o.stocks[code] === '') continue;
    kg = M.nombre(o.stocks[code]);
    if (kg === null || kg < 0) return M.erreur('STOCK', 'Stock illisible : ' + code + '.');
    stocks[code] = kg;
  }

  var parCode = Object.create(null);
  R.lignes.forEach(l => { parCode[l.code] = l; });
  var faire = (code, charge, rang) => {
    var l = parCode[code], cible = o.cibles[code] === undefined ? 0 : M.nombre(o.cibles[code]);
    return {code: l.code, nom: l.nom, ordre: l.ordre, rang: rang, ms: l.ms, cible: cible, charge: charge,
      tolerance: Math.max(10, cible * (cible < 100 ? 5 : 2) / 100), stock: code in stocks ? stocks[code] : null,
      categorie: categories[code], compensePar: String(l.compensePar || ''), libre: false, aCharger: 0, court: false, coupe: false, donne: 0, recu: 0, resteManque: 0};
  };
  var A = base.lignes.map((l, i) => faire(l.code, l.charge, i)), ligne = Object.create(null);
  A.forEach(a => { ligne[a.code] = a; });
  A.forEach(a => {
    var r = a.compensePar && a.compensePar !== a.code ? parCode[a.compensePar] : null;
    a.rempl = r || null;
    var attendu = !!r && !(ligne[r.code] && ligne[r.code].charge > 0);   // remplaçant pas encore pesé
    a.ferme = a.charge > 0 && fermes.indexOf(a.code) >= 0;
    a.sansRajout = a.charge > 0 && (a.ferme || attendu || (a.stock !== null && a.stock < 0.5));
  });

  // 2. ce qu'on ne peut plus compléter limite la montée (la fibre d'abord)
  var kBesoin = base.k, maitre = kBesoin > 1 ? A.find(a => a.cible > 0 && a.charge > a.cible + a.tolerance + EPS && a.charge / a.cible === kBesoin) : null;
  var bas = kBesoin, qui = null;
  A.forEach(a => {
    var borne = a.ferme ? a.charge : a.stock !== null ? a.charge + a.stock : null;
    if (borne === null || !(a.cible > 0) || a.categorie === 'mineral' || a === maitre) return;
    var limite = borne / (a.cible * (1 - (a.categorie === 'fibre' ? maxFibre : maxAutre) / 100));
    if (limite < bas - EPS) { bas = limite; qui = a; }
  });
  var k = Math.max(1, bas), limitePar = qui && k < kBesoin - EPS ? qui : null;

  // 3. libres, plafond, aliment qui devient fixe : comme recalculer
  var assez = (a, coef) => {
    var manque = coef * a.cible - a.charge;
    return manque > coef * a.cible * seuil / 100 + EPS && manque > a.tolerance + EPS;
  };
  var trop = (a, coef, manque) => manque > coef * a.cible * seuil / 100 + EPS && manque > a.tolerance + EPS;
  A.forEach(a => { a.libre = !a.charge || (!o.sansComplement && !a.sansRajout && assez(a, k)); });
  var plafonne = false;
  var limiteFixe = a => a.libre || !a.charge || !a.cible || o.sansComplement || a.sansRajout ? Infinity
    : Math.max((a.charge + a.tolerance) / a.cible, seuil < 100 ? a.charge / a.cible / (1 - seuil / 100) : Infinity);
  var coefficient = () => {
    var fixes = somme(A, a => a.libre ? 0 : a.charge), libres = somme(A, a => a.libre ? a.cible : 0), c = k;
    if (libres > 0 && fixes + k * libres > plafond + EPS) { plafonne = true; c = Math.max(0, (plafond - fixes) / libres); }
    if (!libres && maitre) {
      // un aliment parti que celui-ci va remplacer ne compte pas : sinon son manque ferait passer les autres pour du trop
      var parti = a => (a.ferme || (a.stock !== null && a.stock < 0.5)) && a.compensePar === maitre.code && !o.sansComplement && !maitre.ferme && maitre.categorie !== 'mineral';
      var autres = A.filter(a => a !== maitre && a.cible > 0 && !parti(a));
      if (autres.length) c = Math.min(k, somme(autres, a => a.charge) / somme(autres, a => a.cible));
    }
    return A.reduce((m, a) => Math.min(m, limiteFixe(a)), c);
  };
  var kApp = coefficient(), sortants;
  while ((sortants = A.filter(a => a.libre && a.charge && !assez(a, kApp))).length) {   // à chaque tour il y a moins de libres : ça s'arrête
    sortants.forEach(a => { a.libre = false; });
    kApp = coefficient();
  }

  // 4. kilos à charger ; stock trop court : on charge le stock, les autres gardent leurs kilos
  A.forEach(a => {
    if (!a.libre) return;
    a.aCharger = Math.max(0, M.arrondi(kApp * a.cible - a.charge));
    if (a.stock !== null && a.aCharger > a.stock + EPS) { a.aCharger = enDessous(a.stock); a.court = true; }
  });
  var chargeKg = somme(A, a => a.charge), total = () => chargeKg + somme(A, a => a.aCharger);
  while (total() > plafond + EPS) {
    var gros = A.reduce((m, a) => a.aCharger > m.aCharger ? a : m, A[0]);
    if (!(gros.aCharger > 0)) break;
    gros.aCharger = Math.max(0, gros.aCharger - 5);
  }

  // 5. ce qui manque et ne peut plus venir : le remplaçant, à matière sèche égale. Pas encore pesé : ses kilos grossissent ;
  //    déjà pesé : on propose d'en rajouter (aliment fermé ou stock épuisé seulement). Jamais le minéral.
  var demandes = Object.create(null);
  A.forEach(a => {
    var manque = kApp * a.cible - a.charge - a.aCharger, r = a.rempl;
    if (!r || (a.libre && !a.court) || !trop(a, kApp, manque) || categories[r.code] === 'mineral') return;
    var pese = ligne[r.code] && ligne[r.code].charge > 0;
    if (pese && (o.sansComplement || ligne[r.code].ferme || !(a.ferme || a.court || (a.stock !== null && a.stock < 0.5)))) return;
    if (!(a.ms > 0 && r.ms > 0)) return;
    (demandes[r.code] = demandes[r.code] || []).push({a: a, manque: manque, kg: manque * a.ms / r.ms});
  });
  R.lignes.forEach(l => {
    var d = demandes[l.code];
    if (!d) return;
    var r = ligne[l.code];
    if (!r) { r = ligne[l.code] = faire(l.code, 0, A.length); r.libre = true; A.push(r); }
    var voulu = somme(d, x => x.kg), prevu = kApp * r.cible, avant = r.aCharger;
    var nouveau = r.charge > 0 ? Math.max(0, M.arrondi(prevu + voulu - r.charge)) : M.arrondi(prevu) + M.arrondi(voulu), place = plafond - (total() - avant), coupe = false;   // ce qui remplace s'ajoute à ses kilos
    if (nouveau > place + EPS) { nouveau = Math.max(0, enDessous(place)); plafonne = coupe = true; }
    if (r.stock !== null && nouveau > r.stock + EPS) { nouveau = enDessous(r.stock); r.court = coupe = true; }
    r.aCharger = Math.max(avant, nouveau);
    r.coupe = coupe;
    if (r.aCharger > 0) r.libre = true;   // déjà pesé et fixe : il redevient à charger
    r.recu = coupe ? Math.min(voulu, Math.max(0, r.charge + r.aCharger - prevu)) : voulu;
    d.forEach(x => {
      var part = r.recu / voulu;
      x.a.rempl = r;
      x.a.donne = x.kg * part;
      x.a.resteManque = x.manque * (1 - part);
    });
  });
  A.sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0) || a.rang - b.rang);

  var totalKg = total(), vaches = totalKg / R.brutVache;
  var lignes = A.map(a => {
    var ecart = 0, etat = 'a_charger', voulu = kApp * a.cible;
    if (!a.libre) ecart = a.charge - voulu - a.recu;   // ce qu'il a en trop et qui remplace un autre n'est plus en trop
    else if (a.court || a.coupe) ecart = Math.min(0, a.charge + a.aCharger - voulu);
    if (Math.abs(ecart) < 1e-6) ecart = 0;
    if (!a.libre) etat = !trop(a, kApp, Math.abs(ecart)) ? 'negligeable' : ecart > 0 ? 'exces' : 'manque';
    else if ((a.court || a.coupe) && trop(a, kApp, -ecart)) etat = 'manque';
    if (a.donne > 0 && !trop(a, kApp, a.resteManque)) etat = 'compense';
    var x = {code: a.code, nom: a.nom, ordre: a.ordre, charge: a.charge, aCharger: a.aCharger,
      cibleNouvelle: a.libre ? (a.court || a.coupe ? a.charge + a.aCharger : voulu + a.recu) : a.charge,
      complement: a.libre && a.charge > 0 && a.aCharger > 0, ecartKg: ecart, ecartKgVache: vaches > 0 ? ecart / vaches : 0, etat: etat};
    x.texte = texteLigne(x, a, vaches);
    return x;
  });

  // alertes : chacune se lit seule
  var alertes = [], textes = l => l.map(x => x.texte).join(' ');
  var dire = (code, niveau, texte) => { if (texte) alertes.push(M.alerte(code, niveau, texte)); };
  dire('MINERAL', 'rouge', A.filter(a => a.categorie === 'mineral' && a.charge > kApp * a.cible * (1 + seuilMin / 100) + EPS).map(a => {
    var plus = a.charge - kApp * a.cible;
    return a.nom + ' : ' + kilos(plus) + ' de trop, plus de ' + virgule(seuilMin) + ' %. ' + parVache(vaches > 0 ? plus / vaches : 0) + '.';
  }).join(' '));
  var manques = lignes.filter(x => x.etat === 'manque');
  dire('FIBRE_MANQUE', 'orange', textes(manques.filter(x => categories[x.code] === 'fibre')));
  if (plafonne || chargeKg > plafond + EPS) {
    dire('PLAFOND_ATTEINT', 'orange', chargeKg > plafond + EPS ? 'Déjà ' + kilos(chargeKg) + ' dans la mélangeuse, plus que ' + kilos(plafond) + ' : ne charge plus rien.'
      : totalKg > chargeKg ? 'Mélangeuse limitée à ' + kilos(plafond) + ' : charge les nouveaux poids.'
      : 'Mélangeuse limitée à ' + kilos(plafond) + ' : ne charge plus rien.');
  }
  if (limitePar) {
    dire('CONTRAINTE', 'orange', limitePar.nom + (limitePar.ferme ? ' : on ne peut plus en rajouter.' : ' : il n\'y en a pas assez.') +
      ' Je m\'arrête à ' + milliers(Math.floor(totalKg + EPS)) + ' kg pour ' +
      (limitePar.categorie === 'fibre' ? 'garder la fibre.' : 'ne pas trop manquer ' + de(limitePar.nom) + '.'));
  }
  // maximum par vache : le total a pu baisser (un autre aliment court), la part de celui-ci monte
  dire('PLAFOND_ALIMENT', 'orange', A.map(a => {
    var max = M.nombre(parCode[a.code].maxBrut), x = lignes.find(l => l.code === a.code);
    var kgVache = vaches > 0 ? (x.charge + x.aCharger) / vaches : 0;
    return max > 0 && kgVache > max * (1 + seuil / 100) + EPS ? a.nom + ' : ' + virgule(kgVache) + ' kg par vache, ' + virgule(max) + ' au plus.' : '';
  }).filter(Boolean).join(' '));
  dire('EXCES_RESTANT', 'orange', textes(lignes.filter(x => x.etat === 'exces')));
  dire('MANQUE_RESTANT', 'orange', textes(manques));
  dire('COMPENSE', 'orange', textes(lignes.filter((x, i) => A[i].donne > 0)));
  var rajouts = lignes.filter(x => x.complement);
  if (rajouts.length) dire('COMPLEMENT_PROPOSE', 'orange', 'Rajoute ' + liste(rajouts.map(x => kilos(x.aCharger) + ' ' + de(x.nom))) + '.');

  return {ok: true, mode: 'M4', kBesoin: kBesoin, kApplique: kApp, limitePar: limitePar ? limitePar.code : null, chargeKg: chargeKg,
    total: totalKg, vachesJour: vaches, lignes: lignes, alertes: alertes};
}

M.compromis = compromis;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= calculs/moteur/partage.js (recopié tel quel) ======================= */
;
/* Arvorik – moteur de calcul, morceau « partage » : distribution nord / sud, minéral au plus, message au chauffeur.
   Fonctions pures, après base.js. Saisie fausse : {ok: false, code, message} (mineralMax rend null). */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var absent = v => v === undefined || v === null || v === '';
var lire = (v, defaut) => absent(v) ? defaut : M.nombre(v);

/* La mélangeuse complète avec ce qui reste à l'auge, les deux ensemble partagés nord / sud (35 % au nord par défaut).
   totalKg = la part des vaches seulement (box 3 déjà enlevée par l'appelant). Restes en kilos : l'appelant change les heures
   en kilos (heures × kg par heure ÷ 2 par couloir). */
function nordSud(o) {
  o = o || {};
  var total = lire(o.totalKg, null), rn = lire(o.resteNordKg, 0), rs = lire(o.resteSudKg, 0),
    part = lire(o.partNordPct, 35), pas = lire(o.pasKg, 50);
  if (total === null || !(total > 0)) return M.erreur('KG', 'Total de kilos illisible.');
  if (rn === null || rn < 0 || rs === null || rs < 0) return M.erreur('RESTE', 'Reste à l\'auge illisible.');
  if (part === null || part < 0 || part > 100) return M.erreur('PART', 'Part du nord illisible.');
  if (pas === null || !(pas > 0)) return M.erreur('PAS', 'Arrondi illisible.');
  var voulu = (total + rn + rs) * part / 100 - rn;   // ce qu'il faudrait mettre au nord, sans bornes
  var nord = Math.min(total, Math.max(0, Math.round(voulu / pas + 1e-9) * pas));
  var sud = Math.round((total - nord) * 100) / 100, alertes = [];
  if (voulu <= 1e-9) alertes.push(M.alerte('NORD_ASSEZ', 'orange', 'Il y en a déjà assez au nord : tout va au sud.'));
  else if (voulu >= total - 1e-9) alertes.push(M.alerte('SUD_ASSEZ', 'orange', 'Il y en a déjà assez au sud : tout va au nord.'));
  return {ok: true, nordKg: nord, sudKg: sud, nordTotalKg: nord + rn, sudTotalKg: sud + rs, alertes: alertes};
}

/* « pas plus de X kg » : la cible + 5 %, arrondie EN DESSOUS (5 kg dès 100, sinon 0,5) */
function mineralMax(cible, seuilPct) {
  var c = M.nombre(cible), s = lire(seuilPct, 5);
  if (c === null || c < 0 || s === null || s < 0) return null;
  var x = c * (100 + s) / 100, pas = x >= 100 - 1e-9 ? 5 : 0.5;
  return Math.floor(x / pas + 1e-9) * pas;
}

/* 8 000 kg (espace insécable) ; 9,5 kg sous 100 ; null si illisible */
function kgDit(v) {
  var x = M.nombre(v);
  if (x === null || x < 0) return null;
  if (x >= 100 || x % 1 === 0) return String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, '\u00a0') + ' kg';
  return String(Math.round(x * 10) / 10).replace('.', ',') + ' kg';
}

/* un lien personnel ne part jamais : aucun paramètre, ni clé ni démo */
var lienPersonnel = t => /\?|(cle|demo|jeton)\s*(=|%3d)/i.test(t);

/* {titre, total, lignes: [{nom, kg, deja?}], mineral?: {max}, nordKg?, sudKg?, tournee?: [{etape, nom?, kg}], lien?}
   Kilos nets seulement : jamais de cumul. Un chiffre illisible = aucun message. */
function message(o) {
  o = o || {};
  var illisible = () => M.erreur('MESSAGE', 'Message impossible : un chiffre ou un nom manque.');
  var lien = absent(o.lien) ? '' : String(o.lien).trim();
  if (lienPersonnel(lien) || /\s/.test(lien)) return M.erreur('LIEN', 'Ce lien ne doit pas être partagé.');
  var total = kgDit(o.total);
  if (absent(o.titre) || total === null || !Array.isArray(o.lignes) || !o.lignes.length) return illisible();
  var l = [o.titre + ' : ' + total, 'Kilos nets, dans cet ordre :'], n = 0, i, x, k;
  for (i = 0; i < o.lignes.length; i++) {
    x = o.lignes[i] || {};
    k = kgDit(x.kg);
    if (k === null || absent(x.nom)) return illisible();
    if (M.nombre(x.kg) === 0 && !x.deja) continue;   // rien à charger : pas de ligne « 0 kg »
    l.push(++n + '. ' + x.nom + ' : ' + k + (x.deja ? ' (déjà chargé)' : ''));
  }
  if (!n) return illisible();
  if (o.mineral) {
    k = kgDit(o.mineral.max);
    if (k === null) return illisible();
    l.push('Minéral : pas plus de ' + k + '.');
  }
  var couloirs = !absent(o.nordKg) || !absent(o.sudKg);
  if (couloirs) {
    var nord = kgDit(o.nordKg), sud = kgDit(o.sudKg);
    if (nord === null || sud === null) return illisible();
    l.push('Distribution : nord ' + nord + ', sud ' + sud + '.');
  }
  if (o.tournee && o.tournee.length) {
    var etapes = [];
    for (i = 0; i < o.tournee.length; i++) {
      x = o.tournee[i] || {};
      k = kgDit(x.kg);
      if (k === null || (x.etape !== 'paille' && absent(x.nom))) return illisible();
      etapes.push(x.etape === 'paille' ? 'recharge ' + k + ' de paille' : x.nom + ' ' + k);
    }
    l.push('Tournée : ' + etapes.join(', puis ') + '.');
  }
  l.push('Charge dans l\'appli, avec la photo de la balance.' + (lien ? ' ' + lien : ''),
    'Tu te trompes ? Arrête, et envoie ce que tu as chargé.',
    'À la fin, renvoie : kilos chargés, heure' + (couloirs ? ', kilos au nord' : '') + '.');
  var texte = l.join('\n');
  if (/(cle|jeton)\s*(=|%3d)/i.test(texte)) return M.erreur('LIEN', 'Ce lien ne doit pas être partagé.');
  return {ok: true, texte: texte};
}

Object.assign(M, {nordSud: nordSud, mineralMax: mineralMax, message: message});
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= calculs/moteur/lots.js (recopié tel quel) ======================= */
;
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

/* ======================= calculs/moteur/demande.js (recopié tel quel) ======================= */
;
/* Arvorik – moteur de calcul, morceau « demande » : comprendre une phrase dictée ou écrite, par règles.
   Fonction pure : sans réseau, sans horloge (« maintenant » est donné), aucun aliment ni kilo écrit en dur.
   Règle d'or : un chiffre pas sûr vaut null, avec le nom du champ dans « incertains ». Jamais deviné.
   Chaque nombre de la phrase doit trouver sa place ; un nombre resté sans place rend le champ voisin incertain.
   Aucun nom de personne n'est cherché. */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
var MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
var JOUR_RE = '(?:apres demain|demain|aujourd\'hui|ce soir|ce matin|cet apres midi|' + JOURS.join('|') + ')';
var ALIMENTS_COURANTS = ['foin', 'paille', 'herbe', 'soja', 'orge', 'farine', 'mineral', 'mineraux', 'mais', 'cartalim', 'zeobooster', 'zeo'];

/* minuscules, sans accents, mots mal dictés (journal A3) */
function normer(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`´]/g, '\'').replace(/[\u00a0\u202f\t\r\n]/g, ' ').replace(/½/g, ' et demi ')
    .replace(/[{}<>_#]/g, ' ')
    .replace(/([a-z])-(?=[a-z])/g, '$1 ')
    .replace(/\bsilo (cat|quatre|catre)\b/g, 'silo 4').replace(/\bsilo deux\b/g, 'silo 2')
    .replace(/\b(plemi|plein midi|plemis|plemie)\b/g, 'plemy')
    .replace(/\bprepa village\b/g, 'prepa velage')
    .replace(/\b(magello|magalo|magelo|maguello)\b/g, 'maguelo')
    .replace(/\b(gargenis|jaunisses?)\b/g, 'genisses')
    .replace(/\bachete (un|1) godet\b/g, 'jete un godet')
    .replace(/\s+/g, ' ').trim();
}

/* 0 → a, 1 → b … : les repères {a} et <a> ne contiennent aucun chiffre */
var cle = i => String(i).split('').map(c => 'abcdefghij'[+c]).join('');
var rang = k => +k.split('').map(c => 'abcdefghij'.indexOf(c)).join('');
var echappe = t => t.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

/* remplace les noms d'aliments par <x> ; « silo 4 » n'est ainsi jamais un nombre */
function reperer(s, aliments, A) {
  var noms = Object.create(null);
  (Array.isArray(aliments) ? aliments : []).forEach(a => {
    if (!a || !a.code) return;
    [a.nom].concat(Array.isArray(a.alias) ? a.alias : String(a.alias || '').split(';')).forEach(n => {
      var x = n ? normer(n) : '';
      if (x.length < 3) return;
      (noms[x] = noms[x] || []).indexOf(a.code) < 0 && noms[x].push(a.code);
    });
  });
  var poser = (texte, codes) => { A.push({texte: texte, codes: codes}); return '<' + cle(A.length - 1) + '>'; };
  Object.keys(noms).sort((x, y) => y.length - x.length).forEach(n => {
    s = s.replace(new RegExp('(^|[^a-z0-9<])(' + echappe(n) + 's?)(?![a-z0-9>])', 'g'), (m, av, t) => av + poser(t, noms[n]));
  });
  ALIMENTS_COURANTS.forEach(mot => {
    var codes = [];
    Object.keys(noms).forEach(n => { if ((' ' + n + ' ').indexOf(' ' + mot + ' ') >= 0) noms[n].forEach(c => codes.indexOf(c) < 0 && codes.push(c)); });
    /* « mais » veut aussi dire « cependant » : il faut « de », « du » ou « le » devant */
    var avant = mot === 'mais' ? '((?:\\bde |\\bdu |\\ble |\\ben ))' : '(^|[^a-z0-9<])';
    s = s.replace(new RegExp(avant + '(' + mot + 's?)(?![a-z0-9>])', 'g'), (m, av, t) => av + poser(t, codes));
  });
  return s;
}

/* nombres écrits en lettres → chiffres. « un » et « une » seuls restent des mots, sauf devant une unité. */
var UNITES = {zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16};
var DIZAINES = {vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60};
var MOT_NOMBRE = w => w in UNITES || w in DIZAINES || w === 'cent' || w === 'cents' || w === 'mille' || w === 'vingts';
function petit(m, i) {   // 1 à 99 → [valeur, fin] ou null
  var w = m[i];
  if (w === 'quatre' && /^vingts?$/.test(m[i + 1] || '')) {
    var r = petit(m, i + 2);
    return r && r[0] < 20 ? [80 + r[0], r[1]] : [80, i + 2];
  }
  if (w in DIZAINES) {
    var v = DIZAINES[w], j = m[i + 1] === 'et' && /^(un|une|onze)$/.test(m[i + 2] || '') ? i + 2 : i + 1;
    var u = m[j] in UNITES ? petit(m, j) : null;
    if (u && u[0] > 0 && (u[0] < 10 || (v === 60 && u[0] < 20))) return [v + u[0], u[1]];
    return [v, i + 1];
  }
  if (w === 'dix' && /^(sept|huit|neuf)$/.test(m[i + 1] || '')) return [10 + UNITES[m[i + 1]], i + 2];
  return w in UNITES ? [UNITES[w], i + 1] : null;
}
function centaines(m, i) {   // 1 à 999
  var p = petit(m, i), v = 0, j = i;
  if (m[i] === 'cent' || m[i] === 'cents') { v = 100; j = i + 1; }
  else if (p && p[0] < 10 && /^cents?$/.test(m[p[1]] || '')) { v = p[0] * 100; j = p[1] + 1; }
  else return p;
  var r = petit(m, j);
  return r ? [v + r[0], r[1]] : [v, j];
}
function lettresEnChiffres(s) {
  var m = s.split(/(?=[,.;:!?])|\s+/).filter(x => x !== ''), out = [], i = 0;
  while (i < m.length) {
    if (!MOT_NOMBRE(m[i]) || (/^une?$/.test(m[i]) && !/^(tonnes?|t|heures?|h|jours?|godets?|demie?|quart|mille|cents?|metres?|semaines?)$/.test(m[i + 1] || ''))) {
      out.push(m[i++]);
      continue;
    }
    var c = centaines(m, i), v = null, j = i;
    if (c) { v = c[0]; j = c[1]; }
    if (m[j] === 'mille') {
      v = (v === null ? 1 : v) * 1000;
      var r = centaines(m, j + 1);
      j++;
      if (r) { v += r[0]; j = r[1]; }
    }
    if (v === null) { out.push(m[i++]); continue; }
    out.push(String(v));
    i = j;
  }
  return out.join(' ').replace(/ ([,.;:!?])/g, '$1');
}

/* toutes les quantités deviennent {x} : {type: kg|h|j|n|date|autre, v, sur, lu, unite} */
function quantites(s, Q) {
  var poser = q => { q.lu = false; Q.push(q); return ' {' + cle(Q.length - 1) + '} '; };
  var num = t => Number(String(t).replace(',', '.'));
  var suite = t => !t ? 0 : /demi/.test(t) ? 0.5 : /moins/.test(t) ? -0.25 : /quart/.test(t) ? 0.25 : null;

  /* repères qui ne sont pas des quantités */
  s = s.replace(/\bbox(?:es)?\s*\d\b(?:\s*(?:et|,|\+)\s*(?:le\s+)?\d\b(?!\s*(?:h\b|heure|jour|j\b|t\b|tonne|kg|kilo|[.,]\d)))*/g, ' box ')
    .replace(/\b(silo|lot|couloir|robot)\s*\d+\b/g, ' $1 ')
    .replace(/\b1700 ?n\b/g, ' mineral ')
    .replace(/\bvitacarte((?: [a-z]+){0,2}) \d{3}\b/g, ' vitacarte$1 ')
    .replace(/\b\d+\s*(?:e|eme|ieme|nde?)\b/g, ' ');

  /* fractions d'heure et dates */
  s = s.replace(/\b(?:3\/4|trois quarts?) d'heure\b|\b3 quarts? d'heure\b/g, () => poser({type: 'h', v: 0.75, sur: true, duree: true}))
    .replace(/\b(?:1 |un )?quart d'heure\b/g, () => poser({type: 'h', v: 0.25, sur: true, duree: true}))
    .replace(/(?:\b(?:1|une) )?\bdemie? heure\b/g, () => poser({type: 'h', v: 0.5, sur: true, duree: true}))
    .replace(new RegExp('\\b(1er|\\d{1,2}) (' + MOIS.join('|') + ')(?: (\\d{4}))?\\b', 'g'),
      (m, j, mo, a) => poser({type: 'date', j: parseInt(j, 10), m: MOIS.indexOf(mo) + 1, a: a ? +a : null}))
    .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, (m, j, mo, a) => poser({type: 'date', j: +j, m: +mo, a: a ? +a : null}))
    .replace(/\ble (1er|[12]?\d|3[01])\b(?!\s*(?:h\b|heure|jour|j\b|t\b|tonne|kg|kilo|[.,]\d| \d{3}))/g, (m, j) => 'le ' + poser({type: 'date', j: parseInt(j, 10), m: null, a: null}));

  /* milliers */
  s = s.replace(/\b(\d{1,2}) mille(?: (\d{3}))?\b/g, (m, a, b) => String(a * 1000 + (+b || 0)))
    .replace(/\b(\d{1,2}) ?k\b/g, (m, a) => String(a * 1000))
    .replace(/\b(\d{1,3}(?: \d{3})+)\b(?![.,]\d)/g, m => m.replace(/ /g, ''))
    .replace(/\b([1-9]\d?)[.,](\d{3})\b(?!\s*(?:t\b|tonne))/g, '$1$2');

  var N = '(\\d+(?:[.,]\\d+)?)', PAS_UNITE = '(?!\\d|[.,]\\d| ?(?:h\\b|heure|jour|j\\b|t\\b|tonne|vache|genisse|melangeuse))';
  /* kg de matière sèche, effectifs, pourcentages… : lus à part, ne sont jamais des kilos à charger */
  s = s.replace(new RegExp(N + ' ?(?:kg|kilos?)(?: de)? (?:ms\\b|matiere seche)', 'g'), (m, a) => poser({type: 'autre', unite: 'kgMS', v: num(a)}))
    .replace(new RegExp(N + ' ?(%|pour ?cents?|vaches?|genisses?|taries?|betes?|tetes?|animaux|melangeuses?|godets?|m3\\b|metres?|couloirs?|semaines?|fois\\b|g\\b|grammes?|min\\b|minutes?)', 'g'),
      (m, a, u) => poser({type: 'autre', unite: u, v: num(a)}) + ' ' + u)
    /* tonnes : « 9 tonnes 5 », « 9 tonnes 500 », « dix tonnes et demie » */
    .replace(new RegExp(N + ' ?(?:tonnes?\\b|t\\b)(?:( et demie?\\b| et quart\\b)| (\\d{1,4})' + PAS_UNITE + '( ?(?:kg|kilos?)\\b)?)?', 'g'), (m, a, mot, reste) => {
      var t = num(a), sur = true, kg = t * 1000;
      if (mot) kg += suite(mot) * 1000;
      else if (reste) {
        if (t % 1) sur = false;
        else if (reste.length === 1) kg += reste * 100;
        else if (reste.length === 3) kg += +reste;
        else sur = false;
      }
      return poser({type: 'kg', v: Math.round(kg), sur: sur});
    })
    .replace(new RegExp(N + ' ?(?:kg|kgs|kilos?|kilogrammes?)\\b', 'g'), (m, a) => poser({type: 'kg', v: num(a), sur: true}))
    .replace(new RegExp(N + ' ?(?:h\\b|heures?\\b|h(?=\\d))(?:( et demie?\\b| et quart\\b| moins (?:le |1 |un )?quart\\b)| ?([0-5]\\d)(?!\\d|[.,]\\d| ?(?:kg|kilo|t\\b|tonne|jour|j\\b|h\\b|heure|vache))(?: ?(?:min|mn)\\b)?)?', 'g'),
      (m, a, mot, mn) => poser({type: 'h', v: num(a) + (mn ? mn / 60 : suite(mot)), sur: true}))
    .replace(/(^|[^a-z])(apres )?midi\b(?: (et demie?\b|et quart\b|moins (?:le |1 |un )?quart\b))?/g,
      (m, av, apres, mot) => apres ? m : av + poser({type: 'h', v: 12 + suite(mot), sur: true, horloge: true}))
    .replace(/\bminuit\b/g, () => poser({type: 'h', v: 0, sur: false, horloge: true}))
    .replace(new RegExp(N + ' ?(?:jours?|jrs?|j)\\b( et demie?\\b| et quart\\b)?', 'g'), (m, a, mot) => poser({type: 'j', v: num(a) + suite(mot), sur: true}))
    .replace(new RegExp(N, 'g'), (m, a) => poser({type: 'n', v: num(a), sur: true}));
  return s.replace(/\s+/g, ' ').trim();
}

/* ---------- dates (heure de la ferme, sans fuseau) ---------- */
var lireDate = t => {
  var m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(String(t || ''));
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[4] > 23 || +m[5] > 59) return null;
  var x = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return new Date(x).getUTCDate() === +m[3] ? {jour: x / 864e5, h: +m[4] + m[5] / 60, an: +m[1], mois: +m[2]} : null;
};
var iso = jour => new Date(jour * 864e5).toISOString().slice(0, 10);
var semaine = jour => new Date(jour * 864e5).getUTCDay();
var heure = h => {
  var mn = Math.round(h * 60);
  return String(Math.floor(mn / 60)).padStart(2, '0') + ':' + String(mn % 60).padStart(2, '0');
};

/* ---------- le résultat ---------- */
function vide(type) {
  return {ok: true, type: type, lot: null, mode: null, totalKg: null, cible: null, nordH: null, sudH: null,
    resteNordKg: null, resteSudKg: null, jours: null, stocks: [], du: null, au: null, incertains: []};
}
var douter = (r, champ) => {
  if (r.incertains.indexOf(champ) < 0) r.incertains.push(champ);
  if (champ !== 'stocks' && champ in r) r[champ] = null;
};
/* deux valeurs différentes pour le même champ : aucune */
var mettre = (r, champ, v, sur) => {
  if (sur === false || r.incertains.indexOf(champ) >= 0 || (r[champ] !== null && r[champ] !== v)) douter(r, champ);
  else r[champ] = v;
};

/* morceaux de phrase autour du repère {x} */
var autour = (s, i) => {
  var k = '{' + cle(i) + '}', p = s.indexOf(k);
  return {avant: s.slice(0, p).trim(), apres: s.slice(p + k.length).trim()};
};

var typeLie = (s, Q, i) => {
  var m = /^(?:ou|a) \{([a-j]+)\}/.exec(autour(s, i).apres);
  return m ? Q[rang(m[1])].type : null;
};

/* « 9 ou 10 », « pas 9 », « 9 de plus » : le chiffre n'est pas sûr */
function hesitations(s, Q) {
  Q.forEach((q, i) => {
    if (q.type === 'date') return;
    var c = autour(s, i);
    if (/(^| )(pas|non|moins de|plus de|au moins|au maximum|maximum|max|au plus|sauf|moitie de|double de|au lieu de|entre|ou)( de| d'| les| a| pour| jusqu'a| a)?$/.test(c.avant) ||
      /^(de plus|en plus|de moins|en moins|maximum|max\b|au maximum|au plus|au moins|ou\b|a \{|, ?non\b|non\b)/.test(c.apres) || /\{[a-j]+\} (ou|a)$/.test(c.avant)) q.sur = false;
  });
}

/* ---------- stocks : « il ne me reste que 1 125 kg de maïs », « soja limité à 600 kg » ---------- */
function lireStocks(r, s, Q, A) {
  var vus = Object.create(null);
  var noter = (q, a, sur) => {
    var x = A[a];
    q.lu = true;
    x.stock = true;
    if (x.codes.length !== 1 || !sur) return douter(r, 'stocks');
    var c = x.codes[0];
    if (c in vus && vus[c] !== q.v) { r.stocks = r.stocks.filter(y => y.code !== c); return douter(r, 'stocks'); }
    if (!(c in vus)) r.stocks.push({code: c, kg: q.v});
    vus[c] = q.v;
  };
  Q.forEach((q, i) => {
    if (q.type !== 'kg' && q.type !== 'n') return;
    var c = autour(s, i), m;
    var limite = /(reste(ra)?( plus)?( que)?|il (ne )?(me |nous )?(reste|restera)( plus)?( que)?( seulement)?|plus que|que|seulement|pas plus de|stock de|limite a|j'ai que)( environ)?$/;
    var sur = !/(^| )(environ|presque|a peu pres)$/.test(c.avant) && !/(^| )(ou|entre)$/.test(c.avant) && !/^(ou\b|de plus|en plus)/.test(c.apres);
    if ((m = /^(?:de |d'|du )?(?:la |le |l')?<([a-j]+)>/.exec(c.apres))) {
      var apres = c.apres.slice(m[0].length).trim();
      if (limite.test(c.avant) || /^(en stock|restants?|max|maximum|au maximum|au plus|disponibles?|qui restent?|seulement)\b/.test(apres)) noter(q, rang(m[1]), sur);
    }
    /* « silo 4 : il en reste 800 kg » ; mais « silo 4 il reste 700 kg au sud » parle de l'auge, pas du stock */
    else if ((m = /<([a-j]+)>(?: ?[:,])?( limite(e)? (a|de)| max| maximum| pas plus de| en stock| il (?:n'|ne |m'|me |nous )?(?:en )?(?:reste|restera)( plus)?( que)?( environ)?| plus que)$/.exec(c.avant) || /<([a-j]+)> :$/.exec(c.avant)) &&
      !/^(de ration\b|de reste\b|d'avance\b|(au |cote |a )?(nord|sud)\b|a l'auge\b)/.test(c.apres)) noter(q, rang(m[1]), sur);
  });
  /* « plus de soja », « soja limité » sans kilos : on ne devine pas */
  if (/(plus de|manque de|rupture de|pas de|pas assez de|peu de) <[a-j]+>/.test(s.replace(/\{[a-j]+\} de /g, ''))) douter(r, 'stocks');
}

/* ---------- heure à atteindre ---------- */
function lireCible(r, s, Q, now) {
  var vise = /(jusqu'(a|au)\b|jusque\b|tranquille|\btenir\b|\bassez\b)/.test(s), trouve = 0, douteux = false, inverse = false;
  if (/jusqu'a quand|jusque quand|combien de temps|ca (me )?(tient|fait) (jusqu|combien)|tient jusqu'ou|a quelle heure/.test(s)) inverse = true;
  Q.forEach((q, i) => {
    if (q.lu || q.type !== 'h' || q.duree) return;
    var c = autour(s, i), av = c.avant, ap = c.apres;
    if (/(reste|restait)( \{[a-j]+\})?( de ration)? a$/.test(av) || /(^| )(il est|je distribue a|distribution a|distribue a|je charge a|je pars a|depuis)( \{[a-j]+\})?$/.test(av)) { q.lu = true; return; }
    if (/(reste|restera|encore|il y a|y a|a peu pres)$/.test(av) || /^(de ration|de reste|d'avance|au nord|au sud|nord|sud|des deux|de chaque|partout)/.test(ap)) return;
    var cue = new RegExp('(jusqu\'(a|au)|jusque( a)?|(^| )a|vers|avant|pour|' + JOUR_RE + '|matin|soir|apres midi|tranquille)( a| vers| pour)?$');
    if (/\{[a-j]+\}$/.test(av) && Q[rang(/\{([a-j]+)\}$/.exec(av)[1])].type === 'date') cue = /./;
    if (!q.horloge && !cue.test(av)) return;
    var cueFort = /(jusqu'a|jusque a|jusque|vers|avant|(^| )a)$/.test(av) || new RegExp('(' + JOUR_RE + '|matin|soir|apres midi)( a| vers| pour)?$').test(av);
    if (q.v >= 24 || (/pour$/.test(av) && !cueFort && !q.horloge && q.v > 11)) return;   // « pour 48 h » : une durée
    q.lu = true;
    trouve++;
    var zone = av.slice(-45).split(/[,.;]|\{[a-j]+\}/).pop(), fin = ap.split(/[,.;]|\{[a-j]+\}/)[0].slice(0, 25);
    var h = q.v, jour = null, jm = zone.match(new RegExp(JOUR_RE, 'g'));
    if (/^ ?(du soir|de l'apres midi|ce soir)/.test(fin) || /(soir|apres midi)( a| vers)?$/.test(zone)) { if (h < 12) h += 12; }
    if (jm) {
      var mot = jm[jm.length - 1];
      if (jm.length > 1) q.sur = false;
      if (mot === 'demain') jour = now.jour + 1;
      else if (mot === 'apres demain') jour = now.jour + 2;
      else if (JOURS.indexOf(mot) >= 0) {
        var d = (JOURS.indexOf(mot) - semaine(now.jour) + 7) % 7;
        if (d === 0) q.sur = false;
        jour = now.jour + d;
      } else jour = now.jour;
    }
    var apresJour = /^ ?(demain)/.exec(fin);
    if (apresJour && jour === null) jour = now.jour + 1;
    Q.forEach((d, k) => {   // « samedi 2 janvier 8 h »
      if (d.type !== 'date' || d.lu) return;
      var x = dateDeQ(d, now, 1);
      d.lu = true;
      if (x === null || (jour !== null && JOURS.indexOf((jm || [])[0]) >= 0 && semaine(x) !== semaine(jour))) q.sur = false;
      else jour = x;
    });
    if (jour === null) jour = h > now.h ? now.jour : now.jour + 1;
    else if (jour === now.jour && h <= now.h) q.sur = false;
    if (!q.sur || h >= 24) douteux = true;
    else mettre(r, 'cible', iso(jour) + 'T' + heure(h));
  });
  if (trouve > 1 || douteux) douter(r, 'cible');
  if (!trouve && !inverse) {
    var sansHeure = new RegExp('(jusqu\'(a|au)|jusque|tranquille|tenir|assez)( jusqu\'(a|au))?( pour)? (' + JOUR_RE + '|ce soir|soir|matin|midi|\\{[a-j]+\\}(?! ?(?:kg|de )))|' +
      '(' + JOURS.join('|') + '|demain) (matin|soir|apres midi)|jusqu\'(a|au) ' + JOUR_RE).exec(s);
    var dedans = sansHeure && /\{([a-j]+)\}$/.exec(sansHeure[0]);
    if (dedans && Q[rang(dedans[1])].lu) sansHeure = null;
    if (sansHeure) {
      douter(r, 'cible');
      var n = /\{([a-j]+)\}$/.exec(sansHeure[0]);
      if (n && Q[rang(n[1])].type !== 'kg') Q[rang(n[1])].lu = true;
    } else if (vise && !r.incertains.length && /tranquille|jusqu/.test(s)) douter(r, 'cible');
  }
  return inverse;
}

/* « le 28 », « 2 janvier » ; sens +1 : à venir, -1 : passé */
function dateDeQ(q, now, sens) {
  var essai = (a, m) => {
    var x = Date.UTC(a, m - 1, q.j);
    return new Date(x).getUTCDate() === q.j && new Date(x).getUTCMonth() === m - 1 ? x / 864e5 : null;
  };
  if (q.a) return essai(q.a, q.m || now.mois);
  for (var k = 0; k < 13; k++) {
    var x = q.m ? essai(now.an + sens * k, q.m)
      : essai(new Date(Date.UTC(now.an, now.mois - 1 + sens * k, 1)).getUTCFullYear(), new Date(Date.UTC(now.an, now.mois - 1 + sens * k, 1)).getUTCMonth() + 1);
    if (x !== null && (x - now.jour) * sens >= 0) return x;
  }
  return null;
}

/* des kilos ne sont un reste que si la phrase le dit, sans un « mets », « fais » ou « dont » entre les deux */
function estUnReste(s, i) {
  var c = autour(s, i), dernier = (t, re) => { var p = -1, m; while ((m = re.exec(t))) p = m.index; return p; };
  var cue = dernier(c.avant, /\b(reste|restait|encore|il y a)\b/g), ordre = dernier(c.avant, /\b(mets?|mettre|mettra|fais|faire|distribue[rz]?|veux|voudrais|dont|envoie)\b/g);
  return cue > ordre || /^(de reste\b|[^,.]*\breste(nt)?\b)/.test(c.apres);
}

/* ---------- reste à l'auge ---------- */
function lireReste(r, s, Q) {
  var poser = (couloir, q) => {
    var champ = couloir === 'nord' ? (q.type === 'h' ? 'nordH' : 'resteNordKg') : (q.type === 'h' ? 'sudH' : 'resteSudKg');
    var sur = q.sur !== false;
    q.lu = true;
    if (!sur) { douter(r, champ); return; }
    mettre(r, champ, q.v, true);
  };
  var utile = q => q && !q.lu && (q.type === 'h' || q.type === 'kg' || q.type === 'n');
  var qDe = k => Q[rang(k)];
  var dit = {nord: false, sud: false}, nul = [];
  var deux = '(?:au nord et (?:au |le )?sud|nord et sud|des deux cotes|de chaque cote|partout|sur les deux couloirs|dans les deux couloirs|de chaque couloir)';

  /* auge vide */
  if (/auges? (est |sont )?vides?|(il )?(ne )?reste (plus )?rien\b(?! (au|cote|a) )|plus rien (a|dans) l'auge|couloirs? (sont )?vides?/.test(s)) nul = ['nord', 'sud'];
  ['nord', 'sud'].forEach(c => {
    if (new RegExp('(rien|vide) (au|cote|a) ' + c + '\\b|\\b' + c + ' (est |c\'est )?(presque )?(vide|rien)\\b(?! (demain|a \\{|\\{|' + JOURS.join('|') + '))').test(s)) {
      if (new RegExp('presque (vide|rien) (au )?' + c + '|' + c + ' (est )?presque').test(s)) { douter(r, c === 'nord' ? 'resteNordKg' : 'resteSudKg'); dit[c] = true; }
      else nul.push(c);
    }
  });

  var m, re = new RegExp('\\{([a-j]+)\\}(?: de ration| de reste| d\'avance)? ' + deux, 'g');
  while ((m = re.exec(s))) if (utile(qDe(m[1])) && qDe(m[1]).type !== 'n') { poser('nord', qDe(m[1])); poser('sud', qDe(m[1])); dit.nord = dit.sud = true; }
  re = new RegExp(deux + '(?: :| il (?:me )?reste| il y a)? \\{([a-j]+)\\}', 'g');
  while ((m = re.exec(s))) if (utile(qDe(m[1])) && qDe(m[1]).type !== 'n') { poser('nord', qDe(m[1])); poser('sud', qDe(m[1])); dit.nord = dit.sud = true; }

  /* le sens de la phrase (« 2 h au nord » ou « nord 2 h ») est donné par le premier couloir */
  var apres = '\\{([a-j]+)\\}(?: de ration| de reste| d\'avance)?(?: au| cote| a| sur le| dans le)?(?: couloir)? (nord|sud)\\b';
  var avant = '\\b(nord|sud)(?: il (?:me )?reste| il y a| c\'est| :|,| a| on a)?(?: encore| environ)? \\{([a-j]+)\\}';
  var sv = s.replace(/(rien|vide) (au|cote|a) (nord|sud)\b|\b(le )?(nord|sud) (est |c'est )?(presque )?(vide|rien)\b/g, x => x.replace(/./g, ' '));
  var p1 = new RegExp(apres).exec(sv), premier = /\b(nord|sud)\b/.exec(sv);
  var suffixe = !!(p1 && premier && p1.index + p1[0].length - p1[2].length === premier.index);
  re = new RegExp(suffixe ? apres : avant, 'g');
  while ((m = re.exec(sv))) {
    var q = qDe(suffixe ? m[1] : m[2]), c = suffixe ? m[2] : m[1];
    if (!utile(q)) continue;
    var enKilos = q.type === 'n' && q.v >= 50 && Q.some(x => x.type === 'kg' && x.lu && !x.stock) && /\{[a-j]+\} (au |cote |a )?(nord|sud)/.test(s);
    if (q.type === 'n' && !enKilos) { q.lu = true; douter(r, c === 'nord' ? 'resteNordKg' : 'resteSudKg'); }
    else if (q.type === 'kg' && !estUnReste(s, rang(suffixe ? m[1] : m[2]))) { q.lu = true; douter(r, c === 'nord' ? 'resteNordKg' : 'resteSudKg'); }   // « mets 2 500 au nord » n'est pas un reste
    else poser(c, q);
    dit[c] = true;
  }
  nul.forEach(c => {
    var autre = c === 'nord' ? 'sudH' : 'nordH', enH = r[autre] !== null && r[autre] > 0;
    mettre(r, c === 'nord' ? (enH ? 'nordH' : 'resteNordKg') : (enH ? 'sudH' : 'resteSudKg'), 0, true);
    dit[c] = true;
  });

  /* sans couloir : « il reste 2 h » = 2 h de chaque côté */
  Q.forEach((q, i) => {
    if (q.lu || (q.type !== 'h' && q.type !== 'kg' && q.type !== 'n')) return;
    var c = autour(s, i);
    var cue = /(reste|restera|encore|il y a|on a)( encore| environ| a peu pres| de)*$/.test(c.avant) || /^(de ration|de reste|d'avance)\b/.test(c.apres);
    if (!cue) return;
    q.lu = true;
    var sur = q.sur !== false && !dit.nord && !dit.sud && !/\b(nord|sud)\b/.test(sv);
    if (q.type === 'h' || (q.type === 'n' && (q.v < 50 || typeLie(s, Q, i) === 'h'))) { if (sur && q.type === 'h') { mettre(r, 'nordH', q.v); mettre(r, 'sudH', q.v); } else { douter(r, 'nordH'); douter(r, 'sudH'); } }
    else { douter(r, 'resteNordKg'); douter(r, 'resteSudKg'); }   // des kilos sans couloir : on ne partage pas au hasard
  });
  if (/(reste|restera)[^,.]*\b(godets?|m3|metres?)\b/.test(s)) { douter(r, 'nordH'); douter(r, 'sudH'); }

  /* un seul couloir dit : l'autre n'est pas connu */
  var aNord = r.nordH !== null || r.resteNordKg !== null, aSud = r.sudH !== null || r.resteSudKg !== null;
  var champs = x => r.incertains.some(c => c === x + 'H' || c === 'reste' + x.charAt(0).toUpperCase() + x.slice(1) + 'Kg');
  if (aNord && !aSud && !champs('sud')) douter(r, r.nordH !== null ? 'sudH' : 'resteSudKg');
  if (aSud && !aNord && !champs('nord')) douter(r, r.sudH !== null ? 'nordH' : 'resteNordKg');
}

/* ---------- lot ---------- */
function lireLot(r, s, A) {
  var plemy = /\bplemy\b/.test(s) || A.some((a, i) => !a.stock && /^plemys?$/.test(a.texte) && !new RegExp('(\\{[a-j]+\\} (de |d\')?|mais (de )?)<' + cle(i) + '>').test(s));
  var premix = /\bpre ?mix\b|maguelo|\btaries\b|\bhangar\b/.test(s) || (!plemy && /\bgenisses\b/.test(s));
  var vl = /\bvl\b|\bvaches\b|\blaitieres\b/.test(s);
  /* les box et Maguelo nommés dans une mélangeuse des vaches ne changent pas de lot */
  if (premix && !/\bpre ?mix\b|\bgenisses\b|\bhangar\b/.test(s) && vl) premix = false;
  if (plemy && premix) return douter(r, 'lot');
  if ((plemy || premix) && vl) return douter(r, 'lot');
  r.lot = plemy ? 'GEN_PLEMY' : premix ? 'PREMIX' : 'VL_BREHAND';
}

/* ---------- questions sur le passé ---------- */
function historique(s, Q, A, now) {
  var r = vide('historique'), jours = [];
  lireLot(r, s, A);
  var re = new RegExp('\\b(avant hier|hier|aujourd\'hui|ce matin|' + JOURS.join('|') + ')\\b( dernier)?', 'g'), m;
  while ((m = re.exec(s))) {
    var d = m[1] === 'hier' ? now.jour - 1 : m[1] === 'avant hier' ? now.jour - 2 : JOURS.indexOf(m[1]) < 0 ? now.jour
      : now.jour - (semaine(now.jour) - JOURS.indexOf(m[1]) + 7) % 7;
    jours.push(m[2] && d === now.jour ? null : d);   // « lundi dernier » dit un lundi : lequel ?
  }
  Q.forEach(q => { if (q.type === 'date') jours.push(dateDeQ(q, now, -1)); });
  var lundi = now.jour - (semaine(now.jour) + 6) % 7, du = null, au = null;
  if (/semaine (derniere|passee)/.test(s)) { du = lundi - 7; au = lundi - 1; }
  else if (/cette semaine/.test(s)) { du = lundi; au = now.jour; }
  else if (jours.length && jours.every(x => x !== null)) {
    var uns = jours.filter((x, i) => jours.indexOf(x) === i);
    if (/\bdepuis\b/.test(s) && uns.length === 1) { du = uns[0]; au = now.jour; }
    else if (uns.length === 1) du = au = uns[0];
    else if (uns.length === 2 && /(^| )(du|de|entre) /.test(s)) { du = Math.min(uns[0], uns[1]); au = Math.max(uns[0], uns[1]); }
  }
  if (du === null) { douter(r, 'du'); douter(r, 'au'); }
  else { r.du = iso(du); r.au = iso(au); }
  return r;
}

var POIDS = 'Un poids de la mélangeuse se prend en photo.';

function comprendre(texte, contexte) {
  var c = contexte || {}, now = lireDate(c.maintenant);
  if (typeof texte !== 'string' || !texte.trim()) return {ok: false, code: 'TEXTE', message: 'Je n\'ai rien reçu à comprendre.'};
  if (!now) return {ok: false, code: 'DATE', message: 'Date et heure du jour illisibles.'};
  var A = [], Q = [];
  var s = quantites(lettresEnChiffres(reperer(normer(texte.slice(0, 600)), c.aliments, A)), Q);
  if (!s) return vide('inconnu');

  /* 1. question sur le passé ; 2. poids déjà chargé ; 3. distribution racontée */
  var pese = Q.some(q => q.type === 'kg' || q.type === 'n');
  var question = /qu'est ce que? ?(j'ai|on a|t'as|tu as|il a|a ete)|qu'est ce qu'(on a|il a)|\b(j'ai|on a|ai je|a t on) (distribue|donne|fait|mis|charge)[^.]*\?|\bcombien\b[^.]*\b(j'ai|on a|ai je|a t on)\b|\bhistorique\b/.test(s) ||
    (/\bcombien\b|qu'est ce que/.test(s) && new RegExp('\\b(hier|' + JOURS.join('|') + ')\\b').test(s) && !/jusqu|pour (demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)|tenir|tranquille|il faut|je dois|je fais|on fait|faut il/.test(s));
  var charge = /\b(j'ai|j'en ai|on a|on en a|il a|elle a|je viens de|c'est)( \w+)? (mis|mettre|charge|chargee?s?|charger|rajoute|rajouter|ajoute|ajouter|verse)\b|\bj'en (suis|etais) a\b|\bbalance (affiche|marque|dit|indique)|\b(mis|chargee?s?|rajoutee?s?|ajoutee?s?) \{|\{[a-j]+\} (de |d')?<[a-j]+> (de )?(mis|charge|chargee?s?|rajoute|ajoute)\b|<[a-j]+> (charge|mis|chargee) \{|\{[a-j]+\} (de |d')?(charge|chargee?s?|mis)\b/.test(s);
  if (charge && !(question && !pese) && (pese || /<[a-j]+>/.test(s))) {
    var p = vide('poids_refuse');
    p.message = POIDS;
    return p;
  }
  if (question || /\b(j'ai|on a|il a) (bien |deja )?(distribue|donne)\b|qu'est ce (que|qu')(?!.*(il faut|je dois|je fais|on fait|on met|je mets))/.test(s)) return historique(s, Q, A, now);

  /* 4. demande de préparation */
  var r = vide('preparer');
  hesitations(s, Q);
  lireStocks(r, s, Q, A);
  Q.forEach((q, i) => {
    if (!q.lu && q.type === 'h' && q.v >= 24 && /(pour|pendant|tenir)$/.test(autour(s, i).avant)) {
      q.lu = true;
      if (q.v % 12) douter(r, 'jours'); else mettre(r, 'jours', q.v / 24, q.sur);
    }
  });
  var inverse = lireCible(r, s, Q, now);
  lireReste(r, s, Q);
  lireLot(r, s, A);
  if (/\bprepa\b/.test(s) && !/melangeuse|\bvl\b|tonne|pre ?mix|plemy/.test(s)) douter(r, 'lot');   // la prépa seule n'est pas un de ces lots

  /* durée en jours */
  Q.forEach((q, i) => {
    if (q.lu) return;
    if (q.type === 'j') { q.lu = true; mettre(r, 'jours', q.v, q.sur); }
    else if (q.type === 'h' && /(pour|pendant)$/.test(autour(s, i).avant) && q.v >= 12 && q.v % 12 === 0) { q.lu = true; mettre(r, 'jours', q.v / 24, q.sur); }
  });
  if (/\b(1|une|des|quelques|plusieurs) semaines?\b|\bweek end\b|\bplusieurs jours\b/.test(s) || Q.some(q => q.type === 'autre' && /semaine/.test(q.unite))) douter(r, 'jours');

  /* taille de la mélangeuse */
  var verbe = /melangeuse|\bfais\b|\bfait\b|\bfaire\b|prepare|\bavec\b|\bration\b|pre ?mix/.test(s);
  Q.forEach((q, i) => {
    if (q.lu || (q.type !== 'kg' && q.type !== 'n')) return;
    var x = autour(s, i);
    /* à côté d'un aliment : jamais la taille */
    if (/^(de |d'|du )?(la |le |l')?<[a-j]+>/.test(x.apres) || /<[a-j]+>( a| de| :)?$/.test(x.avant)) { q.lu = true; douter(r, 'stocks'); return; }
    if (q.type === 'n' && q.v < 1000) {
      if (/(melangeuse( de)?|\bfais|\bfaire|prepare|\bavec)$/.test(x.avant)) { q.lu = true; douter(r, 'totalKg'); }
      return;
    }
    q.lu = true;
    mettre(r, 'totalKg', q.v, q.sur !== false && q.v >= 500 && q.v <= 30000);
  });

  /* ce qui reste sans place */
  Q.forEach((q, i) => {
    if (q.lu || q.type === 'date') return;
    if (q.type === 'autre') {
      if (/melangeuse|fois/.test(q.unite)) { if (q.v !== 1) douter(r, 'totalKg'); }
      else if (/vache|genisse|tarie|bete|tete|animaux/.test(q.unite)) douter(r, 'effectifs');
      else if (/%|cent/.test(q.unite)) douter(r, 'partNord');
      else if (q.unite === 'kgMS') douter(r, 'kgMS');
      else if (/^(g|grammes?)$/.test(q.unite)) douter(r, 'mineral');
      else if (/min/.test(q.unite)) douter(r, r.cible !== null ? 'cible' : 'nordH');
      return;
    }
    if (q.type === 'n' && typeLie(s, Q, i) === 'j') { douter(r, 'jours'); return; }
    if (q.type === 'h') {
      var reste = r.nordH !== null || r.sudH !== null;
      if (r.cible === null && reste) { douter(r, 'nordH'); douter(r, 'sudH'); }
      else douter(r, 'cible');
    } else if (q.type === 'j') douter(r, 'jours');
    else if (r.mode === null && r.totalKg === null && r.jours !== null) douter(r, 'jours');
    else douter(r, 'totalKg');
  });

  /* mode */
  var doute = x => r.incertains.indexOf(x) >= 0;
  var aTotal = r.totalKg !== null || doute('totalKg'), aCible = r.cible !== null || doute('cible');
  var aJours = r.jours !== null || doute('jours');
  var aReste = ['nordH', 'sudH', 'resteNordKg', 'resteSudKg'].some(x => r[x] !== null || doute(x));
  var parle = /melangeuse|\bpre ?mix\b|\bration\b|\bprepare[rz]?\b|tranquille|\bfais\b/.test(s);
  if (inverse) { r.mode = 'inverse'; if (!aTotal) douter(r, 'totalKg'); }
  else if (aTotal && (!aJours || verbe)) r.mode = 'taille';
  else if (aCible) r.mode = 'jusqua';
  else if (aJours) r.mode = 'jours';
  else if (parle || aReste || r.stocks.length || doute('stocks')) {
    if (r.lot === 'PREMIX' || r.lot === 'GEN_PLEMY') { r.mode = 'jours'; douter(r, 'jours'); }
    else if (aReste) { r.mode = 'jusqua'; douter(r, 'cible'); }
    else { r.mode = 'taille'; douter(r, 'totalKg'); }
  } else return vide('inconnu');
  return r;
}

M.comprendre = comprendre;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= calculs/moteur/chargement.js (recopié tel quel) ======================= */
;
/* Arvorik – moteur de calcul, morceau « chargement » : consignes de mélange, écarts acceptés et suite du chargement (lot 1).
   Fonctions pures : aucune horloge, aucune page, aucune feuille, rien modifié dans les entrées. Se sert de base.js (nombre, arrondi, erreur). */
(function (g) {
'use strict';
var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};

var EPS = 1e-9;
var PAS_BALANCE = 5;
var absent = v => v === undefined || v === null || v === '';
var somme = (l, f) => l.reduce((a, x) => a + f(x), 0);
var enDessous = kg => { var pas = kg >= 100 ? 5 : 0.5; return Math.max(0, Math.floor(kg / pas + 1e-9) * pas); };

/* ---------- le réglage ---------- */
/* les valeurs de départ, à ce seul endroit */
var DEFAUT = {v: 1, retourKg: 50, partMaxPct: 20, baisseDansEcart: true, aliments: [
  {id: 'foin', nom: 'Foin broyé', consigne: 'Programme 1 · mélanger ON', moins: 15, plus: 25},
  {id: 'orge', nom: 'Orge-farine de maïs', consigne: 'Programme 2 · mélanger ON', moins: 20, plus: 20},
  {id: 'mineral', nom: 'Minéral', consigne: 'Mélanger OFF', moins: 20, plusPct: 2},
  {id: 'herbe', nom: 'Herbe silo 2', consigne: 'Programme 1 · mélanger ON', moins: 100, plus: 100},
  {id: 'soja', nom: 'Dual Soy', consigne: 'Programme 2 · mélanger ON', moins: 20, plus: 20},
  {id: 'mais', nom: 'Maïs (silo 4, Plémy)', consigne: 'Programme 1 · mélanger ON', moins: 150, plus: 150}]};
var BORNES = {moins: 2000, plus: 2000, plusPct: 20, partMaxPct: 100, retourKg: 1000};

var borne = (v, champ, defaut) => { var x = M.nombre(v); return x !== null && x >= 0 && x <= BORNES[champ] ? x : defaut; };

function reglesChargement(reglage) {
  var o = reglage;
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch (e) { o = null; } }
  if (!o || typeof o !== 'object') o = {};
  var lus = Array.isArray(o.aliments) ? o.aliments : [];
  return {v: 1, retourKg: borne(o.retourKg, 'retourKg', DEFAUT.retourKg), partMaxPct: borne(o.partMaxPct, 'partMaxPct', DEFAUT.partMaxPct),
    baisseDansEcart: typeof o.baisseDansEcart === 'boolean' ? o.baisseDansEcart : DEFAUT.baisseDansEcart,
    aliments: DEFAUT.aliments.map(d => {
      var l = lus.find(x => x && x.id === d.id) || {};
      var r = {id: d.id, nom: d.nom, consigne: typeof l.consigne === 'string' && l.consigne.length <= 80 ? l.consigne : d.consigne,
        moins: borne(l.moins, 'moins', d.moins)};
      if ('plusPct' in d) r.plusPct = borne(l.plusPct, 'plusPct', d.plusPct);
      else r.plus = borne(l.plus, 'plus', d.plus);
      r.codes = Array.isArray(l.codes) ? l.codes.map(c => String(c).trim().toUpperCase()).filter(Boolean) : [];
      return r;
    })};
}
var completes = regles => regles && Array.isArray(regles.aliments) && regles.aliments.length ? regles : reglesChargement(regles);

/* ---------- reconnaître un aliment ---------- */
var simple = t => String(absent(t) ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
var CODES = {A133: 'foin', A016: 'orge', A083: 'mineral', A027: 'soja'};

function regleAliment(l, o, regles) {
  if (!l || !absent(l.lot)) return null;
  var G = completes(regles), vaches = !!(o && o.vaches), code = String(absent(l.code) ? '' : l.code).trim(), nom = simple(l.nom || l.aliment);
  var ligne = id => {
    var r = G.aliments.find(a => a.id === id);
    if (!r) return null;
    return Object.assign({}, r, id === 'mineral' && vaches && /\bsacs?\b/.test(nom) ? {consigne: ''} : null);
  };
  var force = code && G.aliments.find(a => (a.codes || []).indexOf(code.toUpperCase()) >= 0);
  if (force) return ligne(force.id);
  if (/zeo|booster|kaolin|additif/.test(nom)) return null;
  if (CODES[code]) return ligne(CODES[code]);
  if (/\bminera/.test(nom) || simple(l.categorie) === 'mineral') return vaches || (/1[78]00/.test(nom) && !/\bsacs?\b/.test(nom)) ? ligne('mineral') : null;
  if (/\bfoin/.test(nom)) return ligne('foin');
  if (/\bpaille/.test(nom) || code === 'A011') return vaches ? ligne('foin') : null;
  if (/\borge|\bfarine/.test(nom)) return ligne('orge');
  if (/soja|\bsoy/.test(nom) || (vaches && /correcteur/.test(nom))) return ligne('soja');
  if (/\bherbe/.test(nom)) return ligne('herbe');
  if (/\bmais\b|plemy/.test(nom) && !/grain|\bepis?\b/.test(nom)) return ligne('mais');
  return null;
}

/* ---------- écarts ---------- */
function mineralPlus(cible, regles) {
  var c = M.nombre(cible);
  if (c === null || !(c > 0)) return null;
  var r = completes(regles).aliments.find(a => a.id === 'mineral'), x = c * (100 + r.plusPct) / 100;
  var pas = x >= 100 ? 1 : 0.5;
  return Math.floor(x / pas + 1e-9) * pas;
}

function ecartsAliment(regle, cible, regles) {
  var c = M.nombre(cible);
  if (!regle || c === null || !(c > 0)) return null;
  var G = completes(regles), max = c * G.partMaxPct / 100;
  return {moins: Math.min(regle.moins, max),
    plus: regle.id === 'mineral' ? Math.max(0, mineralPlus(c, {aliments: [regle]}) - c) : Math.min(regle.plus, max)};
}

function jugerPesee(o, regles) {
  if (!o || !o.regle) return null;
  var cible = M.nombre(o.cible), net = M.nombre(o.net), e = ecartsAliment(o.regle, cible, regles);
  if (!e || net === null || net < 0) return null;
  var d = net - cible, mineral = o.regle.id === 'mineral';
  var etat = d > e.plus + EPS ? 'trop' : -d > e.moins + EPS ? 'manque' : 'ok';
  return {etat: etat, kg: etat === 'ok' ? 0 : Math.round(Math.abs(d) * 100) / 100, retirer: etat === 'trop' && (!!o.premier || mineral),
    rouge: etat === 'trop' && mineral, moins: e.moins, plus: e.plus};
}

/* ---------- la suite du chargement ---------- */
function lireLignes(lignes) {
  var vus = Object.create(null), L = [], i, l, x;
  var illisible = nom => M.erreur('LIGNE', 'Chargement illisible : ' + nom + '.');
  for (i = 0; i < lignes.length; i++) {
    l = lignes[i];
    if (!l || typeof l !== 'object') return illisible('ligne ' + (i + 1));
    x = {rang: i, code: String(absent(l.code) ? '' : l.code), nom: String(l.nom || l.code || ''), regle: l.regle || null, compensePar: String(l.compensePar || ''),
      ferme: !!l.ferme, ms: M.nombre(l.ms), maxBrut: M.nombre(l.maxBrut)};
    if (!x.code || vus[x.code]) return illisible('aliment sans code, ou en double');
    vus[x.code] = true;
    var champs = {cible: 0, charge: null, montre: null, transfert: 0, moins: 0, plus: 0, stock: null};
    for (var c in champs) {
      x[c] = absent(l[c]) ? champs[c] : M.nombre(l[c]);
      if (!absent(l[c]) && (x[c] === null || (c !== 'transfert' && x[c] < 0))) return illisible(x.nom);
    }
    x.pese = x.charge !== null;
    if (x.montre === null) x.montre = x.cible;
    x.mineral = !!x.regle && x.regle.id === 'mineral';
    L.push(x);
  }
  return L;
}

/* o : voir le contrat du lot 1, § 3 */
function suivreChargement(o) {
  if (!o || !Array.isArray(o.lignes) || !o.lignes.length) return M.erreur('LIGNE', 'Rien à charger.');
  var lu = (v, d) => absent(v) ? d : M.nombre(v);
  var plafondMax = lu(o.plafondMax, 11000), plafond = lu(o.plafond, 10000), brutVache = lu(o.brutVache, 0);
  if (!(plafondMax > 0 && plafond > 0)) return M.erreur('PLAFOND', 'Le maximum de la mélangeuse est illisible.');
  if (brutVache === null || brutVache < 0) return M.erreur('RATION', 'Ration illisible.');
  plafond = Math.min(plafond, plafondMax);
  var L = lireLignes(o.lignes);
  if (!Array.isArray(L)) return L;
  /* toujours dans le même ordre : les kilos ne dépendent pas de l'ordre des lignes reçues */
  L.sort((a, b) => a.code < b.code ? -1 : 1);
  var G = completes(o.regles), parCode = Object.create(null);
  L.forEach(a => { parCode[a.code] = a; Object.assign(a, {aCharger: 0, base: 0, complement: false, donne: 0, manqueKg: 0, vers: ''}); });
  var peses = L.filter(a => a.pese), libres = L.filter(a => !a.pese);
  var chargeKg = somme(peses, a => a.charge);

  // 1. chaque pesée est jugée sur la cible qu'elle montrait
  peses.forEach(a => {
    var e = a.regle ? ecartsAliment(a.regle, a.montre, G) || {moins: 0, plus: 0} : {moins: a.moins, plus: a.plus};
    a.d = a.charge - a.montre;
    a.hors = a.d > e.plus + EPS;
    a.court = -a.d > e.moins + EPS;
    a.gros = a.court && -a.d >= G.retourKg - EPS;
  });

  // 2. rajouts proposés
  var rajouts = peses.filter(a => a.gros && !a.ferme && !o.sansComplement && a.charge > 0 && !(a.stock !== null && a.stock < 0.5));
  rajouts.forEach(a => {
    a.aCharger = M.arrondi(-a.d);
    if (a.stock !== null && a.aCharger > a.stock + EPS) a.aCharger = enDessous(a.stock);
  });
  var place = Math.max(0, plafondMax - chargeKg), voulu = somme(rajouts, a => a.aCharger);
  if (voulu > place + EPS) rajouts.forEach(a => { a.aCharger = enDessous(a.aCharger * place / voulu); });
  rajouts.forEach(a => { a.complement = a.aCharger > 0; });

  // 3. de combien le reste monte ou descend
  var compte = peses.filter(a => !a.mineral && !a.complement && !a.gros && a.charge > 0);
  var prevu = somme(compte, a => a.cible);
  var k = prevu > 0 ? Math.max(0, somme(compte, a => {
    var d = Math.abs(a.d) <= PAS_BALANCE + EPS || (!G.baisseDansEcart && a.d < 0 && !a.court) ? 0 : a.d;
    return a.montre - a.transfert + d;
  }) / prevu) : 1;

  // 4. ce qui reste à charger
  var erreur = peses.some(a => a.hors && !a.mineral);   // erreur de chargement : le reste peut dépasser 10 000 kg
  var fixe = chargeKg + somme(peses, a => a.aCharger), aPrevoir = somme(libres, a => a.cible);
  var c = k, limite = plafondMax, plafonne = false;
  if (aPrevoir > 0) {
    if (!erreur && c > 1) {
      var jusqua = Math.max(1, (plafond - fixe) / aPrevoir);
      if (jusqua < c) { c = jusqua; limite = plafond; }
    }
    var maxi = Math.max(0, (plafondMax - fixe) / aPrevoir);
    if (maxi < c - EPS) { c = maxi; plafonne = true; limite = plafondMax; }
  }
  var tel = Math.abs(c - 1) < EPS;
  libres.forEach(a => { a.base = a.aCharger = tel ? a.cible : a.mineral ? enDessous(c * a.cible) : M.arrondi(c * a.cible); });
  var total = () => chargeKg + somme(L, a => a.aCharger);
  var plafondArrondi = tel ? plafondMax : limite;   // les kilos du plan tels quels ne sont pas rognés pour 10 000 kg
  while (total() > plafondArrondi + EPS) {
    var gros = libres.reduce((m, a) => a.aCharger > (m ? m.aCharger : 0) ? a : m, null);
    if (!gros) break;
    gros.aCharger = gros.base = Math.max(0, gros.aCharger - 5);
  }

  // 5 et 6. stock trop court, manque qu'on ne peut plus compléter, limite brute par vache (dès qu'une pesée ou un stock est noté)
  var active = peses.length > 0 || L.some(a => a.stock !== null);
  var cap = a => active && a.maxBrut > 0 && brutVache > a.maxBrut ? a.maxBrut * (total() - a.aCharger - (a.pese ? a.charge : 0)) / (brutVache - a.maxBrut) : Infinity;
  var donner = (a, kg) => {   // kg de « a » qui manquent : le remplaçant en prend à matière sèche égale, le reste est noté en manque
    var r = parCode[a.compensePar], equivalent = 0;
    if (r && r !== a && !r.pese && !r.mineral && a.ms > 0 && r.ms > 0) {
      var maxi = Math.min(r.aCharger + Math.max(0, plafondMax - total()), r.stock === null ? Infinity : r.stock, cap(r));
      var nouveau = M.arrondi(r.aCharger + kg * a.ms / r.ms);
      if (nouveau > maxi + EPS) nouveau = enDessous(maxi);
      var ajout = nouveau - r.aCharger;
      if (ajout > EPS) {
        r.aCharger = nouveau;
        equivalent = Math.min(kg, ajout * r.ms / a.ms);
        a.vers = r.code;
      }
    }
    a.donne += equivalent;
    a.manqueKg += kg - equivalent;
  };
  var coupes = [];
  libres.forEach(a => {   // toutes les coupes d'abord : un aliment trop court ne reçoit rien
    if (a.stock !== null && a.aCharger > a.stock + EPS) {
      var reste = enDessous(a.stock);
      coupes.push([a, a.aCharger - reste]);
      a.aCharger = reste;
    }
  });
  coupes.forEach(x => donner(x[0], x[1]));
  peses.forEach(a => {
    if (!a.gros) return;
    var sans = !a.complement ? -a.d : a.stock !== null && a.stock < -a.d - EPS ? -a.d - a.aCharger : 0;
    if (sans > EPS) donner(a, sans);
  });
  libres.forEach(a => {
    var m = cap(a);
    if (!(a.aCharger > m * 1.01 + EPS)) return;
    var enTrop = a.aCharger - enDessous(m);
    a.aCharger -= enTrop;
    donner(a, enTrop);
  });
  rajouts.forEach(a => {
    var m = cap(a);
    if (!(a.charge + a.aCharger > m * 1.01 + EPS)) return;
    a.aCharger = enDessous(Math.max(0, m - a.charge));
    a.complement = a.aCharger > 0;
  });

  var totalKg = total(), vaches = brutVache > 0 ? totalKg / brutVache : 0;
  var lignes = L.slice().sort((a, b) => a.rang - b.rang).map(a => {
    var etat = 'a_charger', ecart = 0;
    var remplace = () => a.donne > EPS && a.manqueKg <= PAS_BALANCE + EPS;
    if (!a.pese) {
      if (remplace()) { etat = 'compense'; ecart = -a.manqueKg; }
      else if (a.manqueKg > PAS_BALANCE + EPS) { etat = 'manque'; ecart = -a.manqueKg; }
    } else {
      etat = 'bon';
      if (a.mineral) {   // jugé une fois, à sa pesée
        if (a.hors || a.court) { etat = a.hors ? 'exces' : 'manque'; ecart = a.d; }
      } else if (a.hors) {
        var trop = a.charge - a.transfert - c * a.cible;
        if (trop > PAS_BALANCE + EPS) { etat = 'exces'; ecart = trop; }
      } else if (a.gros) {
        etat = remplace() ? 'compense' : 'manque';
        ecart = Math.min(0, a.d + a.donne);
      }
    }
    return {code: a.code, nom: a.nom, charge: a.charge, aCharger: a.aCharger, complement: a.complement, etat: etat,
      ecartKg: ecart || 0, ecartKgVache: vaches > 0 && ecart ? ecart / vaches : 0, rouge: a.mineral && !!a.hors,
      transfert: a.pese ? a.transfert : a.aCharger - a.base, compensePar: a.vers};
  });
  return {ok: true, k: k, kApplique: c, erreur: erreur, plafonne: plafonne, chargeKg: chargeKg, total: totalKg, vachesJour: vaches, lignes: lignes};
}

Object.assign(M, {reglesChargement: reglesChargement, regleAliment: regleAliment, ecartsAliment: ecartsAliment, mineralPlus: mineralPlus,
  jugerPesee: jugerPesee, suivreChargement: suivreChargement});
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= fin : Node et navigateur ======================= */
;(function (g) {
  'use strict';
  var M = g.ARV_MOTEUR = g.ARV_MOTEUR || {};
  if (typeof window !== 'undefined') { var A = window.ARVORIK = window.ARVORIK || {}; (A.calculs = A.calculs || {}).moteur = M; }
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof globalThis !== 'undefined' ? globalThis : this);
