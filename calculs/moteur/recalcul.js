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
