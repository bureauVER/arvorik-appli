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
      r.codes = Array.isArray(l.codes) ? l.codes.map(c => String(c).trim()).filter(Boolean) : [];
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
  var force = code && G.aliments.find(a => (a.codes || []).indexOf(code) >= 0);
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
  L.forEach(a => { parCode[a.code] = a; Object.assign(a, {aCharger: 0, base: 0, complement: false, donne: 0, manqueKg: 0, recu: [], vers: ''}); });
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
  var horsMineral = peses.some(a => a.hors && !a.mineral);
  var erreur = peses.some(a => (a.hors || a.court) && !a.mineral);
  var fixe = chargeKg + somme(peses, a => a.aCharger), aPrevoir = somme(libres, a => a.cible);
  var c = k, limite = plafondMax, plafonne = false;
  if (aPrevoir > 0) {
    if (!horsMineral && c > 1) {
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

  // 5 et 6. ce qui ne peut pas venir est remplacé à matière sèche égale, dans la place qui reste
  var donner = (a, kg) => {   // kg de « a » qui manquent : ce que le remplaçant prend ; le reste est noté en manque
    var r = parCode[a.compensePar], ajout = 0, equivalent = 0;
    if (r && r !== a && !r.pese && !r.mineral && a.ms > 0 && r.ms > 0) {
      var libre = plafondMax - total();
      if (r.stock !== null) libre = Math.min(libre, r.stock - r.aCharger);
      ajout = M.arrondi(kg * a.ms / r.ms);
      if (ajout > libre + EPS) ajout = enDessous(Math.max(0, libre));
      if (ajout > 0) {
        r.aCharger += ajout;
        equivalent = Math.min(kg, ajout * r.ms / a.ms);
        r.recu.push({de: a, kg: ajout});
        a.vers = r.code;
      }
    }
    a.donne += equivalent;
    a.manqueKg += kg - equivalent;
  };
  var coupes = [];
  libres.forEach(a => {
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

  // 6. limite brute par vache (dès qu'une pesée ou un stock est noté)
  var cap = a => a.maxBrut > 0 && brutVache > a.maxBrut ? a.maxBrut * (total() - a.aCharger - (a.pese ? a.charge : 0)) / (brutVache - a.maxBrut) : null;
  if (peses.length || L.some(a => a.stock !== null)) {
    libres.forEach(a => {
      var m = cap(a);
      if (m === null || !(a.aCharger > m * 1.01 + EPS)) return;
      var enTrop = a.aCharger - enDessous(m);
      a.aCharger -= enTrop;
      a.recu.forEach(x => {   // d'abord ce qu'il devait prendre pour un autre : c'est l'autre qui manque
        var rendu = Math.min(enTrop, x.kg), equivalent = Math.min(x.de.donne, rendu * a.ms / x.de.ms);
        x.kg -= rendu;
        enTrop -= rendu;
        x.de.donne -= equivalent;
        x.de.manqueKg += equivalent;
      });
      if (enTrop > EPS) donner(a, enTrop);
    });
    rajouts.forEach(a => {
      var m = cap(a);
      if (m === null || !(a.charge + a.aCharger > m * 1.01 + EPS)) return;
      a.aCharger = enDessous(Math.max(0, m - a.charge));
      a.complement = a.aCharger > 0;
    });
  }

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
