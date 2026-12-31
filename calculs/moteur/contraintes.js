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
