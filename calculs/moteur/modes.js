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
