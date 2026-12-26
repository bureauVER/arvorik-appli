/* Module Stocks – appli Arvorik v0.3.
   Stock calculé = livraisons (fichier « Livraisons d'aliments (quantités) » de Claude Arvorik, dossier 04)
                   – consommations (onglet Consommations_jour, écrit par la mélangeuse).
   Inventaire à la main (tous les aliments en une liste, photo facultative), silos couloirs (deux calculs), bons de livraison photographiés.
   Quantités seulement : aucun prix, aucun montant. */
window.ARVORIK = window.ARVORIK || {modules: {}};
ARVORIK.modules = ARVORIK.modules || {};
(function () {
'use strict';

/* MOTEUR-DEBUT : calcul des stocks. Ce bloc est copié tel quel dans apps-script/Stocks.gs (tests/stocks_test.js vérifie). */
var STOCKS_DEFAUTS = {
  marge_jours: 3,          // v0.5 : orange quand il reste délai + 3 jours, rouge quand il reste le délai (décision de Kevin)
  preavis_jours: 2,        // plus utilisé depuis la v0.5 (gardé pour les anciens réglages)
  conso_jours: 7,          // moyenne de consommation RÉELLE (pesées) sur les 7 derniers jours connus (proposé)
  /* v0.5 : consommation prévue = ration validée × effectif Horizon. 'ration' : on prend la prévision quand elle existe,
     sinon la moyenne réelle ; 'reel' : toujours la moyenne réelle des pesées. */
  conso_source: 'ration',
  /* date écrite dans le fichier du soir : 'inconnue' (camion, bon ou facture : on ne sait pas, donc on demande) ou 'camion' (Kevin a vérifié : c'est le jour du camion) */
  fichier_date: 'inconnue',
  /* v0.5 : lots de la ration → colonnes de l'export Horizon « Effectifs par catégorie et troupeau, jour par jour ».
     Des lots qui ont les mêmes colonnes se partagent l'effectif Horizon au prorata de leurs animaux dans la ration.
     Proposé, À CONFIRMER PAR KEVIN (Réglages). Un lot absent = effectif de la ration (feuille mélangeuse). */
  effectifs_lots: {VL_BREHAND: ['Bréhand – Vache en lait'], PREPA: ['Bréhand – Tarie'], TAR_MAGUELO: ['Bréhand – Tarie'],
    GEN_HANGAR: ['Bréhand – Génisse', 'Plémy – Génisse'], GEN_PLEMY: ['Bréhand – Génisse', 'Plémy – Génisse']},
  ecart_releve_pct: 10,    // relevé du mercredi : écart à vérifier au-delà de 10 % (proposé)
  ecart_bon_pct: 2,        // bon de livraison : écart toléré avec la livraison connue (proposé)
  ecart_couloir_pct: 20,   // silos couloirs : alerte au-delà de 20 % entre les deux calculs (décision de Kevin)
  report_min_t_ms: 0,      // S4 : stock de report = ce qui restera à la prochaine récolte ; alerte s'il passe sous ce seuil (0 = il en manque)
  analyse_t_ms: 60,        // analyse de fourrage toutes les 60 t de MS (cahier des charges)
  /* S4 : prochaine récolte de chaque fourrage, « MM-JJ » (chaque année) ou « AAAA-MM-JJ ». Proposé, réglable par Kevin. */
  recoltes: {'maïs': '09-25', 'herbe': '05-01'},
  /* S2 : délai de livraison par fournisseur (jours), décision de Kevin du 06/12 ; un délai saisi sur un silo passe avant. */
  delais_fournisseurs: {'Le Gouessant': 2, 'Vitalac': 4},
  /* Données de la ferme : seulement des valeurs sourcées. Vide (null) = « à saisir par Kevin dans Réglages ».
     Capacités : cahier des charges v2 (silo génisses 9 000 kg, silo minéral 3 000 kg) ; S1 : le « silo VL 9 500 kg » = silo 8 (Dual Soy).
     Fournisseurs : référentiel v2 (factures), à confirmer par Kevin. Silos couloirs : Sheet « 2026-12-05 – Silos couloirs – v1 »
     et « Historique MS ferme – v1 » (Claude Arvorik) ; S3 : silos n°2 et n°3 (Plémy) mesurés et saisis par Kevin (saisie_kevin). */
  silos: [
    {id: 'silo8', nom: 'Silo 8 (vis 1) – Dual Soy (silo VL)', codes: ['A027'], lieu: 'Bréhand', capacite_kg: 9500, mesure: 'kg', fournisseur: 'Le Gouessant', delai_livraison_j: null, conso: 'melangeuse'},
    /* inventaire : le ZeoBooster est EN SACS (Kevin, 24/12/2026), pas dans un silo ; l'id reste le même. Poids d'un sac : pas connu. */
    {id: 'silo9v2', nom: 'ZeoBooster (en sacs)', ancien_nom: 'Silo 9 (vis 2) – ZeoBooster', codes: ['A123'], lieu: 'Bréhand', capacite_kg: null, mesure: 'sacs', poids_sac_kg: null, fournisseur: 'Vitalac', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'silo_prepa', nom: 'Silo paille côté prépa – orge / maïs', codes: ['A016'], lieu: 'Bréhand', capacite_kg: null, mesure: 'kg', fournisseur: 'Le Gouessant', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'silo_atelier', nom: 'Silo contre atelier – minéral VTLC 1800 Frafat', codes: ['A083'], lieu: 'Bréhand', capacite_kg: 3000, mesure: 'kg', fournisseur: 'Vitalac', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'silo_genisses', nom: 'Silo génisses – Cartalim génisse', codes: ['A115'], lieu: 'Bréhand', capacite_kg: 9000, mesure: 'kg', fournisseur: 'Le Gouessant', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'kaolin', nom: 'Kaolin', codes: ['A135'], lieu: 'Bréhand', capacite_kg: null, mesure: 'kg', fournisseur: '', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'robots', nom: 'Silos des robots – concentré VL', codes: ['A056', 'P02', 'P28', 'P39'], lieu: 'Bréhand', capacite_kg: null, mesure: 'kg', fournisseur: 'Le Gouessant', delai_livraison_j: null, conso: 'robot'},
    /* inventaire : aliments distribués mais jamais suivis (codes lus dans Consommations_jour). mesure 'choix' = la personne
       choisit l'unité ; on ne sait pas encore comment ils se comptent, ni combien pèse une botte ou un big bag. */
    {id: 'paille_broyee', nom: 'Paille broyée', codes: ['A134'], lieu: '', capacite_kg: null, mesure: 'choix', fournisseur: '', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'foin_broye', nom: 'Foin broyé', codes: ['A133'], lieu: '', capacite_kg: null, mesure: 'choix', fournisseur: '', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'foin_rgi', nom: 'Foin de RGI (Plémy)', codes: ['A129'], lieu: 'Plémy', capacite_kg: null, mesure: 'choix', fournisseur: '', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'vitacarte_taries', nom: 'Vitacarte Taries', codes: ['A117'], lieu: '', capacite_kg: null, mesure: 'choix', fournisseur: '', delai_livraison_j: null, conso: 'melangeuse'}
  ],
  /* ferme : silo pas encore ouvert (rien de distribué). compter_report : false tant que le silo n'est pas confirmé.
     recolte_estimee_t_ms : capacité de conception du Sheet (dimensions × densité de conception), rien de pesé en 2026. */
  couloirs: [
    {id: 'silo4', nom: 'Silo n°4 – maïs 2026', codes: ['A130'], type: 'maïs', lieu: 'Bréhand', ferme: false, compter_report: true, ouverture: null,
     longueur_m: 44, largeur_m: 9, hauteur_m: null, densite_kg_ms_m3: 230, ms_pct: 39.6, recolte_t_ms: null, recolte_estimee_t_ms: 292, analyse_date: '2026-11-20'},
    {id: 'silo2', nom: 'Silo n°2 – herbe 2026', codes: ['A127'], type: 'herbe', lieu: 'Bréhand', ferme: false, compter_report: true, ouverture: null, saisie_kevin: true,
     longueur_m: null, largeur_m: null, hauteur_m: null, densite_kg_ms_m3: null, ms_pct: 20, recolte_t_ms: null, recolte_estimee_t_ms: null, analyse_date: '2026-10-12'},
    {id: 'plemy3', nom: 'Silo n°3 Plémy – maïs 2025', codes: ['A132'], type: 'maïs', lieu: 'Plémy', ferme: false, compter_report: true, ouverture: null, saisie_kevin: true,
     longueur_m: null, largeur_m: null, hauteur_m: null, densite_kg_ms_m3: null, ms_pct: 35.8, recolte_t_ms: null, recolte_estimee_t_ms: null, analyse_date: '2026-11-04'},
    {id: 'silo3', nom: 'Silo n°3 – maïs 2026 (fermé)', codes: [], type: 'maïs', lieu: 'Bréhand', ferme: true, compter_report: true, ouverture: null,
     longueur_m: 43, largeur_m: 15, hauteur_m: null, densite_kg_ms_m3: 230, ms_pct: null, recolte_t_ms: null, recolte_estimee_t_ms: 522, analyse_date: null},
    {id: 'silo1', nom: 'Silo n°1 – maïs 2026 (ensilage à confirmer)', codes: [], type: 'maïs', lieu: 'Bréhand', ferme: true, compter_report: false, ouverture: null,
     longueur_m: 40, largeur_m: 8.25, hauteur_m: null, densite_kg_ms_m3: 230, ms_pct: null, recolte_t_ms: null, recolte_estimee_t_ms: 237, analyse_date: null}
  ]
};

function stocksJour_(iso, n) { var d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function stocksNbJours_(de, a) { return Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / 864e5); }
function stocksMercredi_(iso) { var j = new Date(iso + 'T12:00:00Z').getUTCDay(); return stocksJour_(iso, -((j - 3 + 7) % 7)); }
function stocksR_(R, k) { var v = R ? R[k] : undefined; return (v === undefined || v === null || v === '' || isNaN(Number(v))) ? STOCKS_DEFAUTS[k] : Number(v); }
function stocksArr_(x) { return Math.round(x * 10) / 10; }
/* S4 : prochaine récolte après auj (« MM-JJ » chaque année, ou date ; une date passée revient l'année suivante). */
function stocksProchaineRecolte_(v, auj) {
  var s = String(v || '').trim(), m = s.match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/);
  if (!m) return null;
  var an = Number(m[1] || auj.slice(0, 4)), d = an + '-' + m[2] + '-' + m[3];
  while (d <= auj) { an++; d = an + '-' + m[2] + '-' + m[3]; }
  return d;
}
/* Réglages enregistrés + valeurs par défaut : une case vide d'un silo connu reprend la valeur par défaut (ex. S1, fournisseur). */
function stocksFusionner_(R) {
  R = R || {};
  var out = {}, k;
  for (k in STOCKS_DEFAUTS) out[k] = STOCKS_DEFAUTS[k];
  for (k in R) if (R[k] !== null && R[k] !== undefined && R[k] !== '') out[k] = R[k];
  var fus = function (liste, defauts) {
    liste = liste && liste.length ? liste : defauts;
    /* un aliment ajouté plus tard dans la liste par défaut se voit aussi quand une ancienne liste est enregistrée */
    var manquants = defauts.filter(function (d) { return !liste.some(function (x) { return x.id === d.id; }); });
    return liste.concat(manquants).map(function (x) {
      var d = defauts.filter(function (y) { return y.id === x.id; })[0], o = {}, j;
      if (d) for (j in d) o[j] = d[j];
      if (d && d.ancien_nom && x.nom === d.ancien_nom) { var y = {}; for (j in x) if (j !== 'nom' && j !== 'mesure') y[j] = x[j]; x = y; }   // ancienne liste : ancien nom et ancienne unité
      for (j in x) if (!(d && (x[j] === null || x[j] === undefined || x[j] === '') && d[j] !== null && d[j] !== undefined && d[j] !== '')) o[j] = x[j];
      return o;
    });
  };
  out.silos = fus(R.silos, STOCKS_DEFAUTS.silos);
  out.couloirs = fus(R.couloirs, STOCKS_DEFAUTS.couloirs);
  var dl = {}; for (k in STOCKS_DEFAUTS.delais_fournisseurs) dl[k] = STOCKS_DEFAUTS.delais_fournisseurs[k];
  for (k in (R.delais_fournisseurs || {})) if (R.delais_fournisseurs[k] !== null && R.delais_fournisseurs[k] !== '' && !isNaN(Number(R.delais_fournisseurs[k]))) dl[k] = Number(R.delais_fournisseurs[k]);
  out.delais_fournisseurs = dl;
  var rc = {}; for (k in STOCKS_DEFAUTS.recoltes) rc[k] = STOCKS_DEFAUTS.recoltes[k];
  for (k in (R.recoltes || {})) if (R.recoltes[k]) rc[k] = R.recoltes[k];
  out.recoltes = rc;
  var el = {}; for (k in STOCKS_DEFAUTS.effectifs_lots) el[k] = STOCKS_DEFAUTS.effectifs_lots[k].slice();
  for (k in (R.effectifs_lots || {})) if (Array.isArray(R.effectifs_lots[k])) el[k] = R.effectifs_lots[k].filter(function (x) { return x; });
  out.effectifs_lots = el;
  return out;
}
/* ---------- inventaire : unités, poids, écarts ---------- */
var STOCKS_UNITES = {kg: ['kg', 'kg'], t: ['tonne', 'tonnes'], pct: ['% plein', '% plein'], sacs: ['sac', 'sacs'], bigbags: ['big bag', 'big bags'], bottes: ['botte', 'bottes'], m: ['mètre', 'mètres']};
var STOCKS_POIDS = {sacs: 'poids_sac_kg', bigbags: 'poids_bigbag_kg', bottes: 'poids_botte_kg'};
/* unités proposées pour un aliment ; la première = celle de l'aliment, sauf mesure « choix » : rien n'est choisi d'avance */
function stocksUnites_(s) {
  var m = s.mesure || 'kg';
  if (m === 'choix') return ['bottes', 'bigbags', 'sacs', 't', 'kg'];
  if (STOCKS_POIDS[m]) return [m, 'kg', 't'];
  var l = ['kg', 't']; if (s.capacite_kg) l.push('pct');
  return m === 't' || (m === 'pct' && s.capacite_kg) ? [m].concat(l.filter(function (x) { return x !== m; })) : l;
}
/* kilos d'un comptage, ou null quand on ne sait pas (poids du sac inconnu) : jamais un poids inventé */
function stocksKg_(s, valeur, unite, entame) {
  if (valeur === null || valeur === undefined || valeur === '' || isNaN(Number(valeur))) return null;
  var v = Number(valeur), p = STOCKS_POIDS[unite];
  if (p) { var n = v + (Number(entame) || 0); return n === 0 ? 0 : Number(s[p]) > 0 ? Math.round(n * Number(s[p])) : null; }
  if (unite === 'pct') return s.capacite_kg ? Math.round(v / 100 * s.capacite_kg) : null;
  return unite === 't' ? Math.round(v * 1000) : unite === 'kg' || !unite ? Math.round(v) : null;
}
/* t MS d'un silo couloir mesuré en mètres, ou null (largeur, densité ou hauteur du front inconnue) */
function stocksTmsFront_(c, longueur, hauteur) {
  var h = Number(hauteur) || Number(c.hauteur_m) || 0, d = Number(c.densite_kg_ms_m3 || c.densite) || 0;
  return Number(c.largeur_m) && d && h ? Number(longueur) * Number(c.largeur_m) * h * d / 1000 : null;
}
/* « 4 sacs, plus un entamé (1/2) » */
function stocksTexteCompte_(valeur, unite, entame) {
  var u = STOCKS_UNITES[unite] || [unite || '', unite || ''], v = Number(valeur), e = Number(entame) || 0;
  return String(v).replace('.', ',') + ' ' + u[Math.abs(v) >= 2 ? 1 : 0] + (e ? ', plus un' + (unite === 'bottes' ? 'e' : '') + ' entamé' + (unite === 'bottes' ? 'e' : '') + ' (' + (e === 0.25 ? '1/4' : e === 0.5 ? '1/2' : e === 0.75 ? '3/4' : String(e).replace('.', ',')) + ')' : '');
}
/* Gros écart (décision du 25/12/2026) : plus de 20 % ET au moins 1 unité entière. Rien au premier inventaire.
   o : silo ou couloir calculé par stocksCalculer_ AVANT ce comptage ; q : {jour, valeur, unite, entame, hauteur}.
   → {attendu, compte, unite: 'kg' | 't MS', pct, gros} ou null quand rien n'est comparable. */
function stocksEcartInventaire_(o, q) {
  var attendu, compte, pas, u = 'kg';
  if (q.unite === 'm') {
    if (o.attenduJourTms !== undefined) {
      if (o.attenduJourTms === null) return null;
      attendu = Math.max(0, o.attenduJourTms + (Number(q.sortiApres) || 0) * (Number(o.ms_pct) || 0) / 1e5);
    } else {
      if (!o.releve || o.releve.date === q.jour || o.releve.tMs === null || o.calc1 === null || o.calc1 === undefined) return null;
      attendu = Math.max(0, o.calc1);
    }
    compte = stocksTmsFront_(o, q.valeur, q.hauteur); pas = stocksTmsFront_(o, 1, q.hauteur); u = 't MS';
  } else {
    var r = o.dernierReleve;
    /* attenduJour = stock calculé fin de journée, sans les comptages du jour ; on enlève ce qui bouge APRÈS ce comptage */
    attendu = o.attenduJour !== undefined ? o.attenduJour : !r ? null : r.date === q.jour ? r.calculeKg : o.stockCalcule;   // (2e forme : serveur pas à jour)
    if (attendu === null || attendu === undefined) return null;
    if (o.attenduJour !== undefined) attendu += (Number(q.sortiApres) || 0) - (Number(q.livreApres) || 0);
    attendu = Math.max(0, attendu); compte = stocksKg_(o, q.valeur, q.unite, q.entame); pas = Number(o[STOCKS_POIDS[q.unite] || STOCKS_POIDS[o.mesure]]) || 1;   // compté en kg, mais l'aliment est en sacs : 1 unité = 1 sac
  }
  if (compte === null) return null;
  var rendre = function (a) { var d = Math.abs(compte - a); return {attendu: stocksArr_(a), compte: stocksArr_(compte), unite: u, pct: a > 0 ? stocksArr_((compte - a) / a * 100) : null, gros: d >= pas && d > a * 0.2}; };
  /* une mélangeuse ou un camion dont l'heure n'est pas sûre : peut-être déjà dans le nombre compté, peut-être pas. Gros écart seulement si c'est loin dans TOUS les cas. */
  var e = rendre(attendu), enTms = q.unite === 'm' ? (Number(o.ms_pct) || 0) / 1e5 : 1;
  if (e.gros) {
    var juste = stocksCasPossibles_(attendu, (o.doutes || []).concat(q.doutes || []).map(function (d) { return d * enTms; })).map(rendre).filter(function (x) { return !x.gros; })[0];
    if (juste) return juste;
  }
  return e;
}
/* tous les stocks possibles, chaque doute (en plus ou en moins) étant vrai ou faux */
function stocksCasPossibles_(attendu, doutes) {
  return doutes.reduce(function (l, d) { return d ? l.concat(l.map(function (a) { return a + d; })) : l; }, [attendu]).map(function (a) { return Math.max(0, a); });
}
/* ---------- un comptage vaut pour l'INSTANT où il est fait ----------
   Entrées (livraisons du fichier + bons pas encore dans le fichier), avec leur heure quand un bon photographié la donne.
   Un camion peut être dans le fichier ET sur un bon photographié, avec deux dates différentes (camion, bon, facture) : on le reconnaît, il n'entre qu'une fois,
   à la date la plus ancienne. dateSure : la personne a choisi elle-même la date du bon (la date proposée, aujourd'hui, a pu rester par erreur). */
function stocksNumBon_(n) { return String(n || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, ''); }
function stocksCleCamion_(type, x) { return type + ':' + x.date + '|' + String(x.code || '').toUpperCase() + '|' + (Number(x.kg) || 0) + '|' + stocksNumBon_(type === 'b' ? x.nBon : x.bon).slice(0, 30); }
function stocksEntrees_(B, R, auj) {
  var liv = [], bons = B.bons || [], parCode = {}, reps = B.camions || bons.reponses || [], tol = stocksR_(R, 'ecart_bon_pct'), vues = {}, paires = [], prisB = {}, prisL = {};
  R.silos.forEach(function (s) { (s.codes || []).forEach(function (c) { parCode[c] = s.codes; }); });
  var cle = function (t, x) { var k = stocksCleCamion_(t, x), n = vues[k] = (vues[k] || 0) + 1; return n > 1 ? k + '#' + n : k; };
  var L = (B.livraisons || []).map(function (l) { var o = {}, j; for (j in l) o[j] = l[j]; o.cles = [cle('f', l)]; o.dateSure = R.fichier_date === 'camion'; return o; });
  var P = bons.map(function (b) { var jour = b.photoJour || (b.heure ? b.date : ''); return {b: b, date: jour && b.date > jour ? jour : b.date, sure: !!jour && b.date < jour, codes: parCode[b.code] || (b.code ? [b.code] : []), cle: cle('b', b)}; });
  /* même camion : même numéro de bon ; sinon même poids à 3 jours près ; sinon même poids, et le fichier est daté jusqu'à un mois APRÈS le bon (facture) */
  P.forEach(function (p, i) { L.forEach(function (l, k) {
    if (!p.date || !l.date || p.codes.indexOf(l.code) < 0) return;
    var n1 = stocksNumBon_(p.b.nBon), n2 = stocksNumBon_(l.bon), e = stocksNbJours_(p.date, l.date), ec = Math.abs(e), poids = Math.abs(p.b.kg - l.kg) <= l.kg * tol / 100;
    if (n1.length >= 4 && n1 === n2 && ec <= 60) paires.push([ec / 100, i, k]);
    else if (poids && ec <= 3) paires.push([1 + ec, i, k]);
    else if (poids && e > 0 && e <= 31 && !(n1.length >= 4 && n2.length >= 4)) paires.push([10 + ec, i, k]);
  }); });
  paires.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (q) {
    if (prisB[q[1]] || prisL[q[2]]) return;
    var p = P[q[1]], o = L[q[2]]; prisB[q[1]] = prisL[q[2]] = true; o.cles.push(p.cle);
    if (p.date !== o.date) o.dates = 'fichier du ' + stocksJJ_(o.date) + ', bon du ' + stocksJJ_(p.date);
    if (R.fichier_date === 'camion') { if (p.date === o.date) o.heure = o.heure || p.b.heure || ''; }
    else if (p.date <= o.date) { o.date = p.date; o.heure = o.heure || p.b.heure || ''; o.dateSure = p.sure; }
  });
  L.forEach(function (o) { liv.push(o); });
  /* bon photographié dont la livraison n'est pas encore dans le fichier du soir : compté en attendant (source « bon ») */
  P.forEach(function (p, i) {
    var b = p.b;
    if (prisB[i] || !p.codes.length || !(Number(b.kg) > 0) || !p.date || p.date > auj) return;
    if (stocksComparerBon_(b, B.livraisons || [], p.codes, R).statut === 'inconnue') liv.push({date: p.date, code: b.code, kg: Number(b.kg), heure: b.heure || '', source: 'bon', bon: b.nBon || '', cles: [p.cle], dateSure: p.sure});
  });
  /* réponses à « Ce camion était-il déjà dans le silo quand tu as compté ? », la plus récente d'abord */
  if (reps.length) liv.forEach(function (o) { o.reponses = reps.filter(function (x) { return o.cles.indexOf(x.cle) >= 0; }).reverse().sort(function (x, y) { return x.quand < y.quand ? 1 : x.quand > y.quand ? -1 : 0; }); });   // même seconde : la dernière écrite gagne
  return liv;
}
function stocksJJ_(d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }
function stocksInstant_(r) { return r.date + ' ' + (r.heure || ''); }
/* ce que les réponses disent d'un camion pour CE comptage : 'avant' (déjà compté), 'apres' (à ajouter) ou '' (on ne sait pas) */
function stocksCamionDit_(x, r) {
  var c = stocksInstant_(r), l = x.reponses || [];
  for (var i = 0; i < l.length; i++) {
    if (l[i].reponse === 'oui' && l[i].comptage <= c) return 'avant';
    if (l[i].reponse === 'non' && c <= l[i].comptage) return 'apres';
    if (l[i].quand <= c) return 'avant';   // réponse donnée avant ce comptage : le camion était arrivé
  }
  return '';
}
/* Ce qui est entré ou sorti APRÈS le comptage r = {date, heure 'HH:mm[:ss]'}, jusqu'au soir de « auj ».
   Même jour : heure connue des deux côtés → on compare. Heure inconnue → ce qui était déjà noté au moment du comptage (deja, en kg), avec la réponse de la personne :
     'oui' (déjà fait) ou pas de réponse → déjà dans le nombre compté ;
     'non' (pas fait) → après ; compté le lendemain seulement (pas encore fait) ;
     noté plus tard, sans heure → après (comme avant), mais pas sûr.
   → {kg, attente : noté mais pas encore fait, jour : tout ce qui suit le comptage ce jour-là,
      sansHeure : part de « jour » pas sûre, doute : part prise comme déjà comptée, pas sûre non plus,
      pasSurs : camions ajoutés dont on ne sait pas s'ils étaient déjà dans le nombre compté [{x, flou}], photoApres : kilos des bons du jour photographiés après} */
function stocksApres_(liste, codes, r, auj, reponse, deja) {
  var plusTard = 0, sur = 0, flou = 0, photoApres = 0, pasSurs = [], flous = [], dit, h = String(r.heure || '').slice(0, 5), kg, apresFlou, dejaNote;
  (liste || []).forEach(function (x) {
    if (codes.indexOf(x.code) < 0 || x.date > auj) return;
    kg = Number(x.kg) || 0; dit = x.cles ? stocksCamionDit_(x, r) : '';
    if (dit === 'avant') return;
    if (dit === 'apres') { if (x.date > r.date) plusTard += kg; else sur += kg; return; }
    if (x.date < r.date) return;
    if (x.date > r.date) { plusTard += kg; if (x.cles && !x.dateSure) pasSurs.push({x: x}); }
    else if (h && x.heure) { if (String(x.heure).slice(0, 5) > h) { sur += kg; if (x.cles) { photoApres += kg; pasSurs.push({x: x}); } } }
    else { flou += kg; if (x.cles) flous.push(x); }
  });
  dejaNote = Math.min(flou, Math.max(0, Number(deja) || 0));
  apresFlou = reponse === 'non' ? flou : reponse === 'oui' && !dejaNote ? 0 : flou - dejaNote;
  if (reponse !== 'non' && apresFlou > 0) { var reste = dejaNote; flous.forEach(function (x) { if (reste >= Number(x.kg)) reste -= Number(x.kg); else pasSurs.push({x: x, flou: true}); }); }
  var attente = reponse === 'non' && auj === r.date ? dejaNote : 0;
  return {kg: plusTard + sur + apresFlou - attente, attente: attente, jour: sur + apresFlou, sansHeure: reponse === 'non' ? 0 : apresFlou, doute: reponse ? 0 : dejaNote, pasSurs: pasSurs, photoApres: photoApres};
}
/* ce que les heures pas sûres peuvent changer au stock attendu APRÈS le comptage (à l'envers, x -1, pour le stock attendu AU comptage) */
function stocksDoutes_(livre, sorti, sens) { return [sorti.sansHeure, -sorti.doute, -livre.sansHeure, livre.doute, -livre.photoApres].map(function (x) { return x * sens || 0; }); }
/* kilos du jour « auj » dont l'heure n'est pas connue (l'écran pose la question) */
function stocksSansHeure_(liste, codes, auj) {
  return (liste || []).reduce(function (s, x) { return codes.indexOf(x.code) >= 0 && x.date === auj && !x.heure ? s + (Number(x.kg) || 0) : s; }, 0);
}
function stocksCleCol_(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); }

/* v0.5 : consommation PRÉVUE par jour et par code ferme = ration validée × effectif Horizon.
   ration : {date, source, lots: {LOT: {animaux, aliments: {CODE: kg brut par jour pour le lot}}}} (mélangeuse) ;
   eff : {date, source, valeurs: {'Bréhand – Vache en lait': 208, …}} (dernier export Horizon ou inventaire).
   Pour chaque lot : kg × (effectif Horizon ÷ animaux de la ration). → {parCode, lots, …} ou null sans ration. */
function stocksPrevoir_(ration, eff, R) {
  R = stocksFusionner_(R);
  if (!ration || !ration.lots) return null;
  var V = {}, k;
  if (eff && eff.valeurs) for (k in eff.valeurs) { var n = Number(eff.valeurs[k]); if (!isNaN(n)) V[stocksCleCol_(k)] = n; }
  var lots = {}, groupes = {}, parCode = {};
  Object.keys(ration.lots).forEach(function (lot) {
    var cols = (R.effectifs_lots[lot] || []).map(stocksCleCol_).filter(function (c) { return V[c] !== undefined; });
    var g = cols.length ? cols.slice().sort().join('+') : '', an = Number(ration.lots[lot].animaux) || null;
    lots[lot] = {animauxRation: an, colonnes: cols, groupe: g};
    if (g) {
      if (!groupes[g]) groupes[g] = {horizon: cols.reduce(function (s, c) { return s + V[c]; }, 0), ration: 0};
      groupes[g].ration += an || 0;
    }
  });
  Object.keys(lots).forEach(function (lot) {
    var L = lots[lot], G = L.groupe ? groupes[L.groupe] : null, ok = !!(G && G.ration > 0 && L.animauxRation), f = ok ? G.horizon / G.ration : 1;
    L.animauxHorizon = ok ? Math.round(L.animauxRation * f) : null;
    L.source = L.animauxHorizon !== null ? 'horizon' : 'ration';
    L.facteur = Math.round(f * 1000) / 1000;
    L.aVerifier = L.source === 'horizon' && (f < 0.8 || f > 1.25);   // gros écart : correspondance des lots à vérifier
    var al = ration.lots[lot].aliments || {};
    for (var c in al) parCode[c] = (parCode[c] || 0) + Number(al[c]) * f;
    delete L.groupe;
  });
  for (k in parCode) parCode[k] = Math.round(parCode[k]);
  return {parCode: parCode, lots: lots, rationDate: ration.date || null, rationSource: ration.source || '',
          effectifsDate: eff ? eff.date || null : null, effectifsSource: eff ? eff.source || '' : ''};
}
function stocksTri_(a, b) { var x = a.date + ' ' + (a.heure || ''), y = b.date + ' ' + (b.heure || ''); return x < y ? -1 : x > y ? 1 : 0; }

/* Compare la quantité lue sur un bon aux livraisons connues (même aliment, à 3 jours près). */
function stocksComparerBon_(bon, livraisons, codes, R) {
  var tol = stocksR_(R, 'ecart_bon_pct'), meilleur = null;
  (livraisons || []).forEach(function (l) {
    if (codes.indexOf(l.code) < 0 || Math.abs(stocksNbJours_(l.date, bon.date)) > 3) return;
    var d = Math.abs(l.kg - bon.kg);
    if (!meilleur || d < meilleur.d) meilleur = {d: d, l: l};
  });
  if (!meilleur) return {statut: 'inconnue', texte: 'Livraison pas encore connue. On recompare quand le fichier du soir l\'aura.'};
  var l = meilleur.l, pct = l.kg ? (bon.kg - l.kg) / l.kg * 100 : null;
  return {statut: pct !== null && Math.abs(pct) <= tol ? 'conforme' : 'ecart', livraison: l, ecartKg: Math.round(bon.kg - l.kg), ecartPct: pct === null ? null : stocksArr_(pct)};
}

/* B : {livraisons:[{date,code,kg,bon,fournisseur}], consommations:[{date,code,kg}], releves:[{id,date,heure,kg,par,photo,raison}],
        relevesCouloirs:[{id,date,heure,longueurRestante,hauteurFront,par,photo,raison}],
        bons:[{date,id,code,kg,heure}] (v0.5 : bons photographiés), prevision: résultat de stocksPrevoir_ (v0.5),
        camions:[{cle,reponse:'oui'|'non',comptage,quand}] (réponses « ce camion était-il déjà dans le silo ? » ; à défaut bons.reponses),
        enCours:[{date,code,kg}] (pesées d'une mélangeuse d'aujourd'hui pas finie : sorties du silo, pas encore dans consommations ; sert seulement à ne pas crier au gros écart)}
   R : réglages (STOCKS_DEFAUTS si vide). auj : 'AAAA-MM-JJ'.
   v0.5 : stock = dernier relevé (photo de la jauge) + livraisons (fichier de Claude Arvorik ; à défaut le bon photographié)
          − consommation RÉELLE (pesées de la mélangeuse). Jours restants à la consommation PRÉVUE (ration validée × effectif Horizon). */
function stocksCalculer_(B, R, auj) {
  R = stocksFusionner_(R);
  var liv = stocksEntrees_(B, R, auj), cons = B.consommations || [], rel = (B.releves || []).slice().sort(stocksTri_), rc = (B.relevesCouloirs || []).slice().sort(stocksTri_);
  var P = B.prevision || null;
  /* après un comptage : r.jour = {melangeuse, camion, sorti, livre} noté avec lui (réponses, et kilos déjà notés sans heure) */
  function sortiApres(codes, r, a) { var j = r.jour || {}; return stocksApres_(cons, codes, r, a, j.melangeuse, j.sorti); }
  function enCours(codes) { return (B.enCours || []).reduce(function (t, x) { return x.date === auj && codes.indexOf(x.code) >= 0 ? t + (Number(x.kg) || 0) : t; }, 0); }
  function livreApres(codes, r, a) { var j = r.jour || {}; return stocksApres_(liv, codes, r, a, j.camion, j.livre); }
  var demain = stocksJour_(auj, 1), mercredi = stocksMercredi_(auj), nj = stocksR_(R, 'conso_jours');
  var parJour = {}, jours = {};
  cons.forEach(function (c) { if (!c.code || !(c.kg >= 0)) return; parJour[c.code + '|' + c.date] = (parJour[c.code + '|' + c.date] || 0) + c.kg; jours[c.date] = true; });
  var joursConnus = Object.keys(jours).sort().filter(function (d) { return d < auj; }).slice(-nj);
  function somme(liste, codes, de, a) { var s = 0; liste.forEach(function (x) { if (codes.indexOf(x.code) >= 0 && x.date >= de && x.date < a) s += Number(x.kg) || 0; }); return s; }
  function consoMoy(codes) {
    if (!joursConnus.length) return null;
    var s = 0; joursConnus.forEach(function (d) { codes.forEach(function (c) { s += parJour[c + '|' + d] || 0; }); });
    return s / joursConnus.length;
  }
  function consoPrevue(codes) {
    if (!P || !P.parCode || !codes.some(function (c) { return P.parCode[c] !== undefined; })) return null;
    return codes.reduce(function (s, c) { return s + (P.parCode[c] || 0); }, 0);
  }
  var parRation = R.conso_source !== 'reel';
  var alertes = [];
  var silos = R.silos.map(function (s) {
    var codes = s.codes && s.codes.length ? s.codes : [s.code];
    var o = {id: s.id, nom: s.nom, codes: codes, lieu: s.lieu || '', capacite_kg: s.capacite_kg || null, capacite_a_confirmer: !!s.capacite_a_confirmer,
             mesure: s.mesure || 'kg', poids_sac_kg: s.poids_sac_kg || null, poids_bigbag_kg: s.poids_bigbag_kg || null, poids_botte_kg: s.poids_botte_kg || null, dernierCompte: null, conso: s.conso || 'melangeuse',
             fournisseur: s.fournisseur || '', delai_livraison_j: s.delai_livraison_j === null || s.delai_livraison_j === undefined || s.delai_livraison_j === '' || isNaN(Number(s.delai_livraison_j)) ? null : Number(s.delai_livraison_j),
             stockCalcule: null, consoJour: null, joursRestants: null, rupture: null, commanderAvant: null, niveau: 'inconnu', dernierReleve: null, releveSemaine: false, compteSemaine: false};
    o.delaiSource = o.delai_livraison_j !== null ? 'silo' : null;
    if (o.delai_livraison_j === null && o.fournisseur && R.delais_fournisseurs[o.fournisseur] !== undefined) { o.delai_livraison_j = Number(R.delais_fournisseurs[o.fournisseur]); o.delaiSource = 'fournisseur'; }
    /* comptage en sacs sans poids connu : kg vide. Il sera converti le jour où Kevin saisit le poids. */
    var tous = rel.filter(function (r) { return r.id === s.id && r.date <= auj; }).map(function (r) {
      if (r.kg !== null && r.kg !== undefined && r.kg !== '') return r;
      var c = {}, j; for (j in r) c[j] = r[j];
      c.kg = stocksKg_(s, r.valeur, r.unite, r.entame); return c;
    });
    var rs = tous.filter(function (r) { return r.kg !== null && !isNaN(Number(r.kg)); });
    var vu = tous.length ? tous[tous.length - 1] : null;
    if (vu) {
      var brut = vu.valeur !== null && vu.valeur !== undefined && vu.valeur !== '' && vu.unite;
      o.dernierCompte = {date: vu.date, heure: vu.heure || '', valeur: brut ? Number(vu.valeur) : Number(vu.kg), unite: brut ? vu.unite : 'kg', entame: Number(vu.entame) || 0,
                         kg: vu.kg === null ? null : Number(vu.kg), par: vu.par || '', photo: !!vu.photo};
      o.compteSemaine = vu.date >= mercredi;
    }
    /* le dernier comptage n'a pas de kilos : l'ancien relevé en kilos ne vaut plus rien, on ne calcule pas */
    var dernier = rs.length && rs[rs.length - 1] === vu ? vu : null;
    o.releveSemaine = o.compteSemaine && !!dernier;   // lu par les téléphones pas à jour, qui tombent en erreur si « relevé » n'a pas de kilos
    /* sert au « gros écart » : stock calculé ce soir, sans tenir compte des comptages d'aujourd'hui */
    var veille = tous.filter(function (r) { return r.date < auj; }).pop();
    o.attenduJour = null;
    if (veille && veille.kg !== null && !isNaN(Number(veille.kg)) && (s.conso || 'melangeuse') === 'melangeuse') {
      var lv = livreApres(codes, veille, auj), sv = sortiApres(codes, veille, auj);
      o.attenduJour = Math.round(Number(veille.kg) + lv.kg - sv.kg);
      o.doutes = stocksDoutes_(lv, sv, 1).concat(-enCours(codes)).filter(Boolean);
    }
    o.sansHeure = {sorti: Math.round(stocksSansHeure_(cons, codes, auj)), livre: Math.round(stocksSansHeure_(liv, codes, auj))};
    var avant = dernier ? rs.filter(function (r) { return r.date < dernier.date; }).pop() : null;
    o.livraisons7j = somme(liv, codes, stocksJour_(auj, -7), demain);
    o.consoSource = null;
    if (o.conso === 'melangeuse') {
      o.consoReelle = consoMoy(codes); o.consoPrevue = consoPrevue(codes);
      if (parRation && o.consoPrevue !== null) { o.consoJour = o.consoPrevue; o.consoSource = 'ration'; }
      else if (o.consoReelle !== null) { o.consoJour = o.consoReelle; o.consoSource = 'reel'; }
    }
    if (dernier) {
      o.dernierReleve = {date: dernier.date, heure: dernier.heure || '', kg: Number(dernier.kg), par: dernier.par || '', photo: !!dernier.photo, raison: dernier.raison || ''};
      if (avant && o.conso === 'melangeuse') {
        /* ce que l'appli attendait à l'instant du comptage : tout ce qui a bougé depuis le comptage d'avant, moins ce qui suit celui-ci.
           Heures pas sûres : on garde le cas possible le plus proche du nombre compté (pas de faux écart) */
        var l1 = livreApres(codes, avant, dernier.date), s1 = sortiApres(codes, avant, dernier.date), l2 = livreApres(codes, dernier, dernier.date), s2 = sortiApres(codes, dernier, dernier.date);
        var calc = Number(avant.kg) + l1.kg - l2.jour - s1.kg + s2.jour, loin = function (a) { return Math.abs(Number(dernier.kg) - a); };
        var doutes = stocksDoutes_(l1, s1, 1).concat(stocksDoutes_(l2, s2, -1)).filter(Boolean);
        if (doutes.length) calc = stocksCasPossibles_(calc, doutes).reduce(function (m, a) { return loin(a) < loin(m) ? a : m; });
        o.dernierReleve.calculeKg = Math.round(calc);
        o.dernierReleve.ecartKg = Math.round(Number(dernier.kg) - calc);
        o.dernierReleve.ecartPct = calc > 0 ? stocksArr_((Number(dernier.kg) - calc) / calc * 100) : null;
        if (o.dernierReleve.ecartPct !== null && Math.abs(o.dernierReleve.ecartPct) > stocksR_(R, 'ecart_releve_pct'))
          alertes.push({id: 'releve-' + s.id + '-' + dernier.date, niveau: 'info', type: 'releve', objet: s.id,
            texte: s.nom + ' : relevé du ' + dernier.date.slice(8, 10) + '/' + dernier.date.slice(5, 7) + ' à ' + Math.round(dernier.kg) + ' kg, calculé ' + Math.round(calc) + ' kg (écart ' + o.dernierReleve.ecartPct + ' %). À vérifier.'});
      }
      if (o.conso === 'melangeuse') {
        var la = livreApres(codes, dernier, auj), so = sortiApres(codes, dernier, auj);
        /* camion du jour du comptage, noté ensuite sans son heure : après, il ne rentrerait pas dans le silo → il était déjà vidé */
        var dejaVide = la.sansHeure > 0 && s.capacite_kg > 0 && Number(dernier.kg) + la.sansHeure - so.jour - so.doute > s.capacite_kg * 1.05;
        if (dejaVide) la.kg -= la.sansHeure;
        var stock = Math.round(Number(dernier.kg) + la.kg - so.kg);
        if (stock < 0) o.aRecompter = 'il est sorti plus que ce qui était compté';
        else if (dejaVide) o.aRecompter = 'le camion du jour du comptage n\'est pas ajouté (il ne rentrerait pas dans le silo)';
        else if (la.sansHeure > 0) o.aRecompter = 'le camion du jour du comptage est ajouté. S\'il était déjà vidé quand tu as compté, le stock est trop haut';
        /* l'heure d'un bon est celle de sa PHOTO : photographié après le comptage, le camion était peut-être déjà vidé */
        else if (la.photoApres > 0)
          o.aRecompter = 'le bon du camion a été photographié après ce comptage. Si le camion était déjà vidé quand tu as compté, le stock est trop haut';
        o.stockCalcule = Math.max(0, stock); o.stockBrut = stock;
        /* camions dont on ne sait pas s'ils étaient déjà comptés : le stock le plus BAS sert aux jours restants et aux commandes, et la question est posée.
           Un cas où il serait sorti bien plus que ce qu'il y avait est impossible : il est écarté tout seul. */
        var douteux = la.pasSurs.filter(function (d) { return !(d.flou && dejaVide); }).map(function (d) { return d.x; });
        var bas = douteux.reduce(function (l, x) { return l.concat(l.map(function (a) { return a - (Number(x.kg) || 0); })); }, [stock]).filter(function (a) { return a >= -Math.max(100, so.kg * 0.05); });
        bas = bas.length ? Math.max(0, Math.min.apply(null, bas)) : o.stockCalcule;
        if (bas < o.stockCalcule) o.stockBas = bas; else douteux = [];
        var instant = stocksInstant_(dernier), fiche = function (x, etat) { return {cle: x.cles[0], date: x.date, kg: Number(x.kg) || 0, bon: x.bon || '', source: x.source === 'bon' ? 'bon' : x.cles.length > 1 ? 'bon et fichier' : 'fichier', dates: x.dates || '', comptage: instant, etat: etat}; };
        o.camions = douteux.map(function (x) { return fiche(x, 'doute'); }).concat(liv.filter(function (x) { return codes.indexOf(x.code) >= 0 && x.date <= auj && x.reponses && x.reponses.some(function (y) { return y.comptage === instant; }); })
          .map(function (x) { return fiche(x, stocksCamionDit_(x, dernier) === 'avant' ? 'oui' : 'non'); }));
        douteux.forEach(function (x) { alertes.push({id: 'camion-' + s.id + '-' + x.cles[x.cles.length - 1] + '-' + dernier.date, niveau: 'info', type: 'camion', objet: s.id,
          texte: s.nom + ' : le camion de ' + (Number(x.kg) || 0) + ' kg (' + (x.source === 'bon' ? 'bon' : 'livraison') + ' du ' + stocksJJ_(x.date) + ') était-il déjà dans le silo au comptage du ' + stocksJJ_(dernier.date) + ' ? Réponds dans Stocks. En attendant, les commandes se calculent sans lui.'}); });
        if (la.attente || so.attente) o.attenteJour = {livre: Math.round(la.attente), sorti: Math.round(so.attente)};
        o.livreParBon = dejaVide ? 0 : Math.round(la.kg && stocksApres_(liv.filter(function (l) { return l.source === 'bon'; }), codes, dernier, auj, (dernier.jour || {}).camion, (dernier.jour || {}).livre).kg) || 0;
      }
    }
    if (o.stockCalcule !== null && o.consoJour !== null) {
      if (o.consoJour > 0) {
        /* v0.5 (Kevin) : orange quand il reste « délai + 3 jours » de stock, rouge quand il reste « le délai ».
           dateLimite = rupture − délai (après : la livraison arrive trop tard) ; alerteDes = dateLimite − marge. */
        var utile = o.stockBas !== undefined ? o.stockBas : Math.max(0, o.stockCalcule);
        o.joursRestants = stocksArr_(utile / o.consoJour);
        o.rupture = stocksJour_(auj, Math.floor(o.joursRestants));
        o.delaiInconnu = o.delai_livraison_j === null;
        o.dateLimite = stocksJour_(o.rupture, -(o.delaiInconnu ? 0 : o.delai_livraison_j));
        o.alerteDes = stocksJour_(o.dateLimite, -stocksR_(R, 'marge_jours'));
        o.commanderAvant = o.delaiInconnu ? null : o.dateLimite;
        o.niveau = o.dateLimite <= auj ? 'urgent' : o.alerteDes <= auj ? 'a_commander' : 'ok';
      } else o.niveau = 'ok';
      var jj = function (d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }, nj0 = Math.floor(o.joursRestants || 0);
      var base0 = s.nom + ' : environ ' + nj0 + ' j de stock (' + (o.stockBas !== undefined ? o.stockBas : Math.max(0, o.stockCalcule)) + ' kg' + (o.stockBas !== undefined ? ' sans un camion pas confirmé' : '') + ', ' + Math.round(o.consoJour || 0) + ' kg/j)';
      if ((o.niveau === 'urgent' || o.niveau === 'a_commander') && o.delaiInconnu)
        alertes.push({id: 'cmd-' + s.id + '-' + o.rupture + '-' + o.niveau, niveau: o.niveau === 'urgent' ? 'urgent' : 'attention', type: 'commande', objet: s.id,
          texte: base0 + ', vide vers le ' + jj(o.rupture) + '. Délai de livraison inconnu : à saisir dans Réglages.'});
      else if (o.niveau === 'urgent')
        alertes.push({id: 'cmd-' + s.id + '-' + o.dateLimite + '-urgent', niveau: 'urgent', type: 'commande', objet: s.id,
          texte: base0 + ', vide vers le ' + jj(o.rupture) + '. Livraison en ' + o.delai_livraison_j + ' j' + (o.fournisseur ? ' (' + o.fournisseur + ')' : '') + ' : commander tout de suite.'});
      else if (o.niveau === 'a_commander')
        alertes.push({id: 'cmd-' + s.id + '-' + o.dateLimite + '-attention', niveau: 'attention', type: 'commande', objet: s.id,
          texte: base0 + '. Commander avant le ' + jj(o.dateLimite) + ' (livraison en ' + o.delai_livraison_j + ' j' + (o.fournisseur ? ', ' + o.fournisseur : '') + ').'});
      if (o.stockBrut < 0)
        alertes.push({id: 'neg-' + s.id + '-' + auj, niveau: 'info', type: 'releve', objet: s.id, texte: s.nom + ' : à recompter. Il est sorti plus que ce qui était compté (une livraison manque ?).'});
    }
    if (o.capacite_kg && o.stockCalcule !== null) {
      o.pctPlein = Math.round(Math.max(0, o.stockCalcule) / o.capacite_kg * 100);
      if (o.stockCalcule > o.capacite_kg * 1.05) {
        o.aRecompter = o.aRecompter || 'plus que ce que le silo peut contenir';
        alertes.push({id: 'cap-' + s.id + '-' + auj, niveau: 'info', type: 'releve', objet: s.id, texte: s.nom + ' : le stock calculé dépasse la capacité du silo. Livraison rangée dans un autre silo ?'});
      }
    }
    return o;
  });

  var couloirs = R.couloirs.map(function (c) {
    var codes = c.codes && c.codes.length ? c.codes : [c.code], ms = Number(c.ms_pct) / 100, dens = Number(c.densite_kg_ms_m3) || 0;
    var distTms = function (de, a) { return ms ? somme(cons, codes, de, a) * ms / 1000 : null; };
    var recolte = c.recolte_t_ms ? Number(c.recolte_t_ms) : c.recolte_estimee_t_ms ? Number(c.recolte_estimee_t_ms)
      : (c.longueur_m && c.largeur_m && c.hauteur_m && dens ? c.longueur_m * c.largeur_m * c.hauteur_m * dens / 1000 : null);
    var o = {id: c.id, nom: c.nom, codes: codes, type: c.type || '', lieu: c.lieu || '', ouverture: c.ouverture || null, ms_pct: c.ms_pct || null,
             largeur_m: c.largeur_m || null, hauteur_m: c.hauteur_m || null, densite: dens || null, ferme: !!c.ferme, compterReport: c.compter_report !== false,
             recolteTms: recolte === null ? null : stocksArr_(recolte), recoltePesee: !!c.recolte_t_ms, manque: [], saisieKevin: !!c.saisie_kevin,
             distribueTms: null, calc1: null, calc2: null, ecartPct: null, releve: null, consoJourTms: null, joursRestants: null, mois: null, releveSemaine: false};
    if (c.ferme) o.distribueTms = 0;
    else if (c.ouverture && ms) o.distribueTms = stocksArr_(distTms(c.ouverture, demain));
    if (recolte === null) o.manque.push('dimensions ou tonnage');
    if (!c.ferme && !c.ouverture) o.manque.push('date d\'ouverture');
    if (!ms && !c.ferme) o.manque.push('MS');
    if (!c.largeur_m || !dens) o.manque.push('largeur et densité (pour le relevé)');
    if (recolte !== null && o.distribueTms !== null) o.calc2 = stocksArr_(recolte - o.distribueTms);
    var r = rc.filter(function (x) { return x.id === c.id && x.date <= auj && Number(x.longueurRestante) >= 0; }).pop();
    var rv = rc.filter(function (x) { return x.id === c.id && x.date < auj && Number(x.longueurRestante) >= 0; }).pop(), tv = rv ? stocksTmsFront_(c, rv.longueurRestante, rv.hauteurFront) : null;
    var svc = tv === null ? null : sortiApres(codes, rv, auj);
    o.attenduJourTms = tv === null ? null : tv - (ms ? svc.kg * ms / 1000 : 0);
    if (svc) o.doutes = [svc.sansHeure, -svc.doute, -enCours(codes)].filter(Boolean);
    o.sansHeure = {sorti: Math.round(stocksSansHeure_(cons, codes, auj)), livre: 0};
    var h = r ? Number(r.hauteurFront) || Number(c.hauteur_m) || 0 : 0, tR = r ? stocksTmsFront_(c, r.longueurRestante, r.hauteurFront) : null;
    if (r) {   // sans hauteur, largeur ou densité : les mètres sont gardés, et l'écran dit ce qui manque pour avoir les tonnes
      o.releve = {date: r.date, heure: r.heure || '', longueurRestante: Number(r.longueurRestante), hauteurFront: h || null, par: r.par || '', photo: !!r.photo, raison: r.raison || '', tMs: tR === null ? null : stocksArr_(tR),
                  manque: [h ? '' : 'hauteur du front', c.largeur_m ? '' : 'largeur', dens ? '' : 'densité'].filter(function (x) { return x; })};
      o.releveSemaine = r.date >= mercredi;
    }
    if (tR !== null) {
      var sc = sortiApres(codes, r, auj);
      o.calc1 = Math.max(0, stocksArr_(tR - (ms ? sc.kg * ms / 1000 : 0)));
      if (tR - (ms ? sc.kg * ms / 1000 : 0) < -0.05) o.aRecompter = 'il est sorti plus que ce qui était compté';
      if (sc.attente) o.attenteJour = {livre: 0, sorti: Math.round(sc.attente)};
      if (recolte !== null && c.ouverture && ms) {
        var c2r = recolte - (r.date < c.ouverture ? 0 : distTms(c.ouverture, stocksJour_(r.date, 1)) - sortiApres(codes, r, r.date).jour * ms / 1000);   // distribué jusqu'à l'instant du relevé
        o.calc2AuReleve = stocksArr_(c2r);
        if (c2r > 0) o.ecartPct = stocksArr_(Math.abs(tR - c2r) / c2r * 100);
        if (o.ecartPct !== null && o.ecartPct > stocksR_(R, 'ecart_couloir_pct'))
          alertes.push({id: 'couloir-' + c.id + '-' + r.date, niveau: 'attention', type: 'couloir', objet: c.id,
            texte: c.nom + ' : les deux calculs diffèrent de ' + Math.round(o.ecartPct) + ' % (mesuré ' + Math.round(tR) + ' t MS, récolté – distribué ' + Math.round(c2r) + ' t MS). Densité ou relevé à vérifier.'});
      }
    }
    var cjP = parRation ? consoPrevue(codes) : null, cj = cjP !== null ? cjP : consoMoy(codes);
    o.consoSource = cj === null ? null : cjP !== null ? 'ration' : 'reel';
    if (cj !== null && ms) o.consoJourTms = Math.round(cj * ms / 10) / 100;
    var reste = o.calc1 !== null ? o.calc1 : o.calc2;
    o.restantTms = reste;
    if (reste !== null && o.consoJourTms) { o.joursRestants = Math.round(Math.max(0, reste) / o.consoJourTms); o.mois = stocksArr_(o.joursRestants / 30.4); }
    if (c.analyse_date && ms) {
      o.depuisAnalyseTms = stocksArr_(distTms(c.analyse_date, demain));
      if (o.depuisAnalyseTms >= stocksR_(R, 'analyse_t_ms'))
        alertes.push({id: 'analyse-' + c.id + '-' + c.analyse_date, niveau: 'info', type: 'analyse', objet: c.id,
          texte: c.nom + ' : ' + Math.round(o.depuisAnalyseTms) + ' t MS distribuées depuis l\'analyse du ' + c.analyse_date.slice(8, 10) + '/' + c.analyse_date.slice(5, 7) + '. Analyse à refaire.'});
    }
    return o;
  });

  var report = [], types = {};
  couloirs.forEach(function (c) {
    if (!c.type || !c.compterReport) return;
    var t = types[c.type] || (types[c.type] = {type: c.type, restantTms: 0, consoJourTms: 0, complet: true, comptes: 0});
    if (c.restantTms === null) { if (c.consoJourTms) t.complet = false; return; }
    t.restantTms += Math.max(0, c.restantTms); t.consoJourTms += c.consoJourTms || 0; t.comptes++;
  });
  /* S4 : stock de report = ce qui restera à la prochaine récolte de ce fourrage (pas un nombre de mois). */
  Object.keys(types).forEach(function (k) {
    var t = types[k];
    t.restantTms = t.comptes ? stocksArr_(t.restantTms) : null; delete t.comptes; t.consoJourTms = Math.round(t.consoJourTms * 100) / 100;
    t.prochaineRecolte = stocksProchaineRecolte_(R.recoltes[k], auj);
    t.joursAvantRecolte = t.prochaineRecolte ? stocksNbJours_(auj, t.prochaineRecolte) : null;
    t.besoinTms = t.joursAvantRecolte !== null && t.consoJourTms > 0 ? stocksArr_(t.consoJourTms * t.joursAvantRecolte) : null;
    t.reportTms = t.restantTms !== null && t.besoinTms !== null ? stocksArr_(t.restantTms - t.besoinTms) : null;
    t.videLe = t.reportTms !== null && t.reportTms < 0 ? stocksJour_(auj, Math.floor(t.restantTms / t.consoJourTms)) : null;
    t.alerte = t.reportTms !== null && t.reportTms < stocksR_(R, 'report_min_t_ms');
    var nom = (/^[aeiouyhéè]/i.test(k) ? 'd\'' : 'de ') + k, rec = t.prochaineRecolte ? t.prochaineRecolte.slice(8, 10) + '/' + t.prochaineRecolte.slice(5, 7) + '/' + t.prochaineRecolte.slice(0, 4) : '';
    if (t.alerte) alertes.push({id: 'report-' + k + '-' + auj.slice(0, 7), niveau: t.reportTms < 0 ? 'urgent' : 'attention', type: 'report', objet: k,
      texte: 'Stock ' + nom + ' : ' + (t.reportTms < 0 ? 'il manquera environ ' + Math.round(-t.reportTms) + ' t MS avant la récolte du ' + rec + ' (vide vers le ' + t.videLe.slice(8, 10) + '/' + t.videLe.slice(5, 7) + ')'
        : 'il restera seulement ' + Math.round(t.reportTms) + ' t MS à la récolte du ' + rec + ' (seuil ' + stocksR_(R, 'report_min_t_ms') + ' t MS)') + ' au rythme actuel.' + (t.complet ? '' : ' Un silo n\'est pas compté (dimensions manquantes).')});
    report.push(t);
  });

  return {aujourdhui: auj, mercredi: mercredi, joursConso: joursConnus.length, silos: silos, couloirs: couloirs, report: report, alertes: alertes, prevision: P,
          releveAFaire: silos.filter(function (s) { return !s.compteSemaine; }).length + couloirs.filter(function (c) { return !c.ferme && !c.releveSemaine; }).length};
}
/* MOTEUR-FIN */

/* ---------- outils d'affichage ---------- */
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const isoLocal = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const estMercredi = E => (E && E.aujourdhui ? new Date(E.aujourdhui + 'T12:00:00') : new Date()).getDay() === 3;
const dateFr = iso => { if (!iso) return '—'; const d = new Date(iso + 'T12:00:00'); return JOURS[d.getDay()] + ' ' + iso.slice(8, 10) + '/' + iso.slice(5, 7); };
const CLE_CACHE = 'arvorik_stocks_etat';
const cache = {
  lire(ctx) { let v = null; try { v = JSON.parse(localStorage.getItem(CLE_CACHE) || 'null'); } catch (e) {} return v && ctx && !!v.demo !== !!ctx.demo ? null : v; },
  ecrire(v) { try { localStorage.setItem(CLE_CACHE, JSON.stringify(v)); } catch (e) {} }
};
const estKevin = ctx => { const r = (ctx.utilisateur || {}).role; return r === 'kevin' || r === 'admin'; };
async function reglage(ctx, k, d) {
  if (typeof ctx.reglage !== 'function') return d;
  try { const v = ctx.reglage(k, d); const w = v && typeof v.then === 'function' ? await v : v; return w === undefined || w === null ? d : w; } catch (e) { return d; }
}
const ICONE = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v4l-2 3v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9L6 7z"/><path d="M8 13h8"/></svg>';

/* ---------- échanges avec l'API ---------- */
/* état reçu : gardé sur le téléphone ; une alerte rouge vue pour la première fois part en message à Kevin (v0.5 : orange = liste seulement).
   Le serveur ne dit « nouvelle » qu'une fois : toute réponse passe donc par ici, celles de la file d'attente aussi. */
function garderEtat(ctx, r) {
  cache.ecrire(r);
  (r.alertes || []).filter(a => a.nouvelle && a.niveau === 'urgent').forEach(a => {
    try { const p = ctx && ctx.messages && ctx.messages.envoyer({a: 'kevin', texte: 'Stocks : ' + a.texte, lien: 'stocks'}); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  });
}
let enCours = null;
async function charger(ctx) {
  if (enCours) return enCours;
  enCours = (async () => {
    const r = await ctx.api('stocks.etat', {});
    if (r && r.silos) {
      garderEtat(ctx, r);
    }
    return r;
  })();
  try { return await enCours; } finally { enCours = null; }
}
async function ecrire(ctx, action, donnees) {
  const r = await ctx.api('stocks.' + action, Object.assign({}, donnees, {_ecriture: true}));
  if (r && r.silos) garderEtat(ctx, r);
  return r;
}
const enAttente = r => !r || r.enAttente || r.horsLigne || r.file;
/* la photo part SANS l'« id » que le socle lui met : un serveur pas encore à jour le prenait pour un fichier Drive et perdait l'image */
const photoAEnvoyer = p => p && p.base64 ? {base64: p.base64, type: p.type || 'image/jpeg', largeur: p.largeur, hauteur: p.hauteur} : null;
/* chiffre d'une étape photo : le socle rend {nombre (dans la case), lu (par l'appareil), …} ; jamais « [object Object] » dans une case */
function chiffrePhoto(c) {
  const n = x => x === null || x === undefined || x === '' || typeof x === 'object' || isNaN(Number(x)) ? null : Number(x);
  if (c && typeof c === 'object') return {nombre: n(c.nombre), lu: 'lu' in c ? n(c.lu) : n(c.nombre)};
  return {nombre: n(c), lu: n(c)};
}

/* ---------- brouillon de l'inventaire : sur le téléphone, par personne ; survit à la fermeture de la page ----------
   {id, debut, lignes: {idAliment: {v, u, e, h, photo, nPhotos, recompte, dit: {sig, mots, source}, env: {_id, sig, etat, msg}}}, fini: {_id, etat, quand},
    dit: « Dis ou écris » : {texte, jour, n, msg: [niveau, texte], reste, lignes: null | [{k, mots, id, v, u, e, h, v0, etat, code, raison, choix, coche, vu, msg}]}}
   etat : 'envoi' (en train d'être gardé), 'garde' (dans la file du téléphone), 'parti' (reçu par le serveur), 'refuse' (« À corriger »). */
const PREFIXE_INV = 'arvorik_stocks_inv_';
const MEM_INV = {};            // secours si le téléphone ne peut plus écrire
const uidInv = () => (self.crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, '') : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
const neufInv = () => ({id: 'inv' + uidInv().slice(0, 20), debut: Date.now(), lignes: {}, fini: null});
const cleInv = ctx => PREFIXE_INV + (ctx.demo ? 'demo_' : '') + String((ctx.utilisateur || {}).prenom || '');
const brouillon = {
  lire(cle) { if (MEM_INV[cle]) return MEM_INV[cle]; let b = null; try { b = JSON.parse(localStorage.getItem(cle) || 'null'); } catch (e) {} return (MEM_INV[cle] = b && b.id && b.lignes ? b : neufInv()); },
  garder(cle, touche) { if (touche) MEM_INV[cle].quand = Date.now(); try { localStorage.setItem(cle, JSON.stringify(MEM_INV[cle])); return true; } catch (e) { return false; } },
  neuf(cle, avecDit) { const d = avecDit && (MEM_INV[cle] || {}).dit; MEM_INV[cle] = neufInv(); if (d && texteDit(d)) MEM_INV[cle].dit = d; this.garder(cle); return MEM_INV[cle]; },
  cles() { const l = new Set(Object.keys(MEM_INV)); try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIXE_INV)) l.add(k); } } catch (e) {} return [...l]; }
};
const sigInv = l => JSON.stringify([String(l.v ?? '').trim(), l.u || '', Number(l.e) || 0, String(l.h ?? '').trim()]);
/* Rien touché depuis 3 jours (« J'ai fini » oublié, ou inventaire fini) : on repart à neuf, comme pour les médicaments. Ce qui est coché est
   déjà dans la base ou dans la file ; ce qui était tapé sans être coché n'est plus vrai : on le dit, on ne l'envoie pas.
   → {jour, tapes: [ids]} si un inventaire pas fini vient d'être fermé, sinon null */
function repartirANeuf(cle) {
  const b = brouillon.lire(cle), quand = b.quand || (b.fini && b.fini.quand) || b.debut;
  if (!Object.keys(b.lignes).length || Date.now() - quand <= 3 * 864e5) return null;
  const tapes = Object.keys(b.lignes).filter(k => ['a_cocher', 'modifie', 'refuse'].includes(etatLigne(b.lignes[k]))), r = b.fini && !tapes.length ? null : {jour: isoLocal(new Date(quand)), tapes};
  brouillon.neuf(cle, true); return r;   // ce qui était dicté et pas enregistré reste, en texte
}
/* ---------- « Dis ou écris » (V2) : le texte dicté devient une liste à cocher ----------
   Le serveur (Lecture.gs) propose ; la personne relit ; « Enregistrer » passe par la même ligne et la même file que le comptage à la main. */
const ATTENTE_DIT_MS = 15000;    // après 15 s sans réponse : la liste à la main ; une réponse en retard est ignorée
const SECOURS_DIT = 'Coche à la main dans la liste. Ton texte est gardé.';
const ATTENTES_DIT = {};         // brouillon → numéro de la lecture en cours
let nLectures = 0;
const ditNeuf = () => ({texte: '', jour: '', n: 0, msg: null, reste: '', lignes: null});
/* ce qui n'est pas encore enregistré, en texte */
const texteDit = d => !d ? '' : d.lignes ? d.lignes.map(p => p.mots).concat(d.reste ? [d.reste] : []).join(', ') : String(d.texte || '').trim();
/* dicté un autre jour : ces nombres ne sont plus sûrs, on revient au texte et on le dit */
function vieillirDit(d) {
  if (!d || !texteDit(d) || !d.jour || d.jour === isoLocal()) return false;
  d.texte = texteDit(d); d.lignes = null; d.reste = ''; d.msg = ['w', 'Dicté ' + dateFr(d.jour) + ', pas enregistré. Vérifie les nombres avant de continuer.']; d.jour = isoLocal(); d.n++; return true;
}
/* réponse du serveur → lignes à relire. Un aliment que ce téléphone ne connaît pas = pas compris, jamais remplacé */
function lignesDites(r, objets) {
  const connu = id => objets.some(x => x.id === id), t = v => v === null || v === undefined ? '' : String(v).replace('.', ',');
  return (Array.isArray(r && r.lignes) ? r.lignes : []).map((y, k) => {
    const id = y.id && connu(y.id) && y.etat !== 'pas_compris' ? y.id : '', choix = (y.choix || []).filter(connu), perdu = y.etat !== 'pas_compris' && !id && !choix.length;
    const p = {k, mots: String(y.mots || ''), id: '', v: t(y.nombre), u: y.unite || '', e: Number(y.entame) || 0, h: t(y.hauteur), v0: t(y.nombre), etat: perdu ? 'pas_compris' : y.etat, code: y.code || '', aussi: y.aussi || '',
      raison: perdu ? 'Pas compris : quel aliment ?' : String(y.raison || ''), choix, lectures: y.etat === 'a_completer' && Array.isArray(y.lectures) ? y.lectures.map(Number).filter(n => n >= 0).slice(0, 3) : [], coche: false, vu: '', msg: ''};
    if (id) { poserAliment(p, objets.find(x => x.id === id)); p.coche = y.etat === 'ok' && y.coche === true; }
    return p;
  });
}
/* l'aliment est connu : une unité qui ne va pas avec lui efface le nombre (« silo 3, douze tonnes » : ce silo se compte en mètres) */
function poserAliment(p, x) {
  p.id = x.id; p.sansUnite = !!p.sansUnite || !p.u; p.unitePasBonne = '';
  if (p.u && !x.unites.includes(p.u)) { p.unitePasBonne = x.unites.length === 1 ? 'Ici on compte en ' + STOCKS_UNITES[x.unites[0]][1] + ' : tape le nombre.' : 'Cet aliment ne se compte pas comme ça : tape le nombre et choisis l\'unité.'; p.v = ''; p.v0 = ''; p.u = ''; }
  if (!p.u && x.unites.length === 1) p.u = x.unites[0];
  if (!STOCKS_POIDS[p.u]) p.e = 0;
  if (!x.m) p.h = '';
}
/* une ligne relue par le téléphone → {x, err (ne peut pas partir), alertes (à confirmer d'un toucher), pret} */
function controlerDit(p, P, objets, B, E, auj, J) {
  const x = objets.find(y => y.id === p.id), alertes = [];
  if (!x) return {x: null, err: p.raison || 'Quel aliment ?', alertes, pret: false};
  const vide = String(p.v).trim() === '', k = !vide && !p.u ? {err: 'En quoi ? Choisis l\'unité.'} : controlerLigne(x, {v: p.v, u: p.u, e: p.e, h: p.h}, E, auj, {melangeuse: J.m, camion: J.c[x.id]});
  if (k.err) return {x, err: p.unitePasBonne || (vide && p.code !== 'lequel' && p.raison) || k.err, alertes, pret: false};
  const change = p.v !== p.v0;
  if (!change && p.sansUnite) alertes.push(x.unites.length === 1 ? 'Tu n\'as pas dit l\'unité. Ici on compte en ' + STOCKS_UNITES[x.unites[0]][1] + ' : vérifie.' : 'Tu n\'as pas dit l\'unité : vérifie.');
  else if (p.etat === 'a_verifier' && p.code !== 'double' || p.aussi) alertes.push(p.raison.replace(/^Lequel \?[^.]*\.\s*/, ''));
  if (k.ecart && k.ecart.gros) alertes.push('Loin du dernier inventaire : recompte, et vérifie l\'unité.');
  if (P.some(y => y !== p && y.id === p.id)) alertes.push('Compté deux fois : garde une seule ligne.');
  const l = B.lignes[p.id], et = etatLigne(l);
  if (l && !['vide', 'ancien'].includes(et) && sigInv(l) !== sigInv(p)) alertes.push((['a_cocher', 'modifie', 'refuse'].includes(et) ? 'Déjà tapé' : 'Déjà compté') + ' dans la liste : ' + String(l.v).trim() + ' ' + (STOCKS_UNITES[l.u || x.defaut] || ['', ''])[1] + '. Cette ligne le remplace.');
  return {x, err: '', alertes, pret: p.coche && (!alertes.length || p.vu === sigInv(p))};
}
/* pourquoi il n'y a pas de liste : phrase pour la personne, avec quoi faire */
function messageDit(r, e) {
  if (e) {
    const rep = e.reponse;
    if (!rep) return ['w', 'Pas de réseau. ' + SECOURS_DIT];
    return ['w', (rep.actionAbsente ? 'La lecture n\'est pas encore prête.' : String(e.message || '')) + ' ' + SECOURS_DIT];
  }
  const c = String((r && r.raison) || '');
  if (c === 'delai') return ['w', 'Pas de réponse. ' + SECOURS_DIT];
  if (/^(reseau|claude|pause|cle|credit|reponse)$/.test(c) || !(r && r.message)) return ['w', (c === 'reponse' ? 'Pas compris. Recommence, ou coche' : 'La lecture ne marche pas pour l\'instant. Coche') + ' à la main dans la liste. Ton texte est gardé.'];
  return [c === 'melangeuse' ? 'b' : 'w', String(r.message)];
}
/* un comptage vaut pour son jour : le même nombre un autre jour est un nouveau comptage */
/* vide | a_cocher | ancien (coché un autre jour) | modifie (corrigé après envoi) | envoi | garde | parti | refuse */
const etatLigne = l => !l ? 'vide' : l.env && l.env.sig === sigInv(l) ? (l.env.etat !== 'refuse' && l.env.jour !== isoLocal() ? 'ancien' : l.env.etat) : String(l.v ?? '').trim() === '' ? 'vide' : l.env ? 'modifie' : 'a_cocher';
const OUVERTS = new Set();   // envois faits depuis l'ouverture de la page (pas encore rangés dans la file)
const REPONSES_CAMION = {};     // réponses « camion » gardées dans la file, pas encore parties
let VUE = null;                // écran Stocks ouvert : {maj(), recu(E)}
/* le serveur a trouvé un gros écart : qui est prévenu */
function noterEcart(env, id, r) { if (r && (r.ecarts || []).some(e => e.id === id)) { env.gros = true; env.prevenus = (r.prevenus || []).join(', '); } }
/* la file du téléphone dit ce que devient chaque envoi, même quand l'écran Stocks est fermé */
function suiviFile(type, d) {
  if (!d || !/^stocks\./.test(String(d.action || ''))) return;
  brouillon.cles().forEach(cle => {
    const b = brouillon.lire(cle); let touche = false;
    const suivre = (porteur, champ) => {
      const x = porteur[champ]; if (!x || x._id !== d._id) return;
      touche = true;
      if (type === 'arvorik:abandon') { porteur[champ] = null; return; }
      x.etat = type === 'arvorik:envoye' ? 'parti' : type === 'arvorik:refuse' ? 'refuse' : 'garde';
      x.msg = type === 'arvorik:refuse' ? String(d.erreur || '') : '';
    };
    Object.keys(b.lignes).forEach(k => { suivre(b.lignes[k], 'env'); if (type === 'arvorik:envoye' && b.lignes[k].env && b.lignes[k].env._id === d._id) noterEcart(b.lignes[k].env, k, d.reponse); });
    suivre(b, 'fini');
    if (touche) brouillon.garder(cle);
  });
  if (d.action === 'stocks.camion' || d.action === 'stocks.bon') Object.keys(REPONSES_CAMION).forEach(k => delete REPONSES_CAMION[k]);
  const r = d.reponse;
  if (type === 'arvorik:envoye' && r && r.silos) {
    let c = null; try { c = ARVORIK.socle && ARVORIK.socle.ctx ? ARVORIK.socle.ctx('stocks') : null; } catch (e) {}
    garderEtat(c, r);
    if (VUE) VUE.recu(r);
  }
  if (VUE) VUE.maj();
}
if (typeof document !== 'undefined' && document.addEventListener) ['arvorik:envoye', 'arvorik:refuse', 'arvorik:reessai', 'arvorik:abandon'].forEach(n => document.addEventListener(n, e => suiviFile(n, e.detail)));

/* ce qu'on compte : les fourrages en mètres d'abord, puis le reste ; les silos fermés à part */
function objetsInventaire(E) {
  /* serveur pas encore à jour (pas de « dernierCompte ») : il croit le ZeoBooster en kg dans un silo. On prend la liste de l'appli, en sacs
     SEULEMENT : 4 sacs ne doivent jamais partir comme 4 kg. Ces lignes attendent dans la file jusqu'à la mise à jour du serveur. */
  if ((E.silos || []).some(s => !('dernierCompte' in s)))
    E = Object.assign({}, E, {silos: stocksFusionner_({silos: E.silos}).silos.map(s => s.id === 'silo9v2' && s.mesure === 'sacs' ? Object.assign({}, s, {sacsSeulement: true}) : s)});
  return (E.couloirs || []).map(c => ({id: c.id, nom: c.nom, o: c, m: true, ferme: !!c.ferme, unites: ['m'], defaut: 'm'}))
    .concat((E.silos || []).map(s => { const un = s.sacsSeulement ? ['sacs'] : stocksUnites_(s), d = s.dernierCompte; return {id: s.id, nom: s.nom, o: s, m: false, ferme: false, unites: un, defaut: s.mesure !== 'choix' ? un[0] : d && un.includes(d.unite) ? d.unite : ''}; }));
}
/* ce qu'il faut demander avant de compter : seulement une mélangeuse ou un camion d'aujourd'hui noté SANS son heure. Cas normal : rien.
   → {melangeuse: [ids concernés], camions: [{id, nom}]} */
function questionsJour(E, objets, auj) {
  const O = E.demo || E.aujourdhui === auj ? objets.filter(x => !x.ferme && x.o.sansHeure) : [];   // état d'hier ou serveur pas à jour : rien à demander, le serveur s'en charge
  return {melangeuse: O.filter(x => x.o.sansHeure.sorti > 0).map(x => x.id), camions: O.filter(x => x.o.sansHeure.livre > 0).map(x => ({id: x.id, nom: x.nom}))};
}
/* contrôle d'une ligne : {err} ou {q (ce qui part), ecart} */
function controlerLigne(x, l, E, auj, avant) {
  const nb = t => { t = String(t ?? '').replace(/\s/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
  const v = nb(l.v), u = x.unites.includes(l.u) ? l.u : x.defaut, s = x.o;
  if (v === null) return {err: 'Tape un nombre, en chiffres (0 s\'il n\'y a plus rien).'};
  if (!u) return {err: 'Choisis l\'unité.'};
  const q = {id: x.id, valeur: v, unite: u, hauteur: null, entame: 0, source: l.dit && l.dit.sig === sigInv(l) ? l.dit.source : 'tapé', mots: l.dit && l.dit.sig === sigInv(l) ? l.dit.mots : '', photo: l.photo || '', recompte: !!l.recompte && l.recompte === sigInv(l)};
  if (u === 'm') {
    if (v > 200) return {err: 'Plus de 200 mètres : vérifie.'};
    if (String(l.h ?? '').trim() !== '') { q.hauteur = nb(l.h); if (q.hauteur === null || q.hauteur < 0.1 || q.hauteur > 8) return {err: 'Hauteur du front : un nombre de mètres, 8 au plus.'}; }
  } else {
    if (STOCKS_POIDS[u]) { if (v % 1) return {err: 'Compte ce qui est plein, sans virgule. Ce qui est entamé se dit en dessous.'}; q.entame = Number(l.e) || 0; }
    if (u === 'pct' && v > 100) return {err: 'Un pourcentage entre 0 et 100.'};
    if (v > (u === 't' ? 200 : u === 'kg' ? 200000 : 2000)) return {err: 'Ce nombre est trop grand : vérifie l\'unité.'};
    const k = stocksKg_(s, v, u, q.entame);
    if (s.capacite_kg && k !== null && k > s.capacite_kg * 1.2) return {err: 'Plus que ce que le silo peut contenir (' + s.capacite_kg.toLocaleString('fr-FR') + ' kg) : vérifie l\'unité.'};
  }
  /* l'état gardé sur le téléphone est trop vieux : pas de comparaison, le serveur la fera */
  const age = E.demo ? 0 : E.aujourdhui ? stocksNbJours_(E.aujourdhui, auj) : 99;
  const du = !E.demo && E.aujourdhui !== auj ? Object.assign({}, s, {attenduJour: undefined, attenduJourTms: undefined, doutes: [-(Number(s.consoJour) || 0)]}) : s;   // état d'hier : le stock d'hier soir, la mélangeuse d'aujourd'hui peut-être sortie
  avant = avant || {}; q.avant = {melangeuse: avant.melangeuse || '', camion: avant.camion || ''};
  const sh = s.sansHeure || {}, ecart = age >= 0 && age <= 1 ? stocksEcartInventaire_(du, {sortiApres: avant.melangeuse === 'non' ? sh.sorti : 0, livreApres: avant.camion === 'non' ? sh.livre : 0, jour: E.demo ? E.aujourdhui : auj, valeur: v, unite: u, entame: q.entame, hauteur: q.hauteur}) : null;
  return {q, ecart};
}
/* « 12 mètres : sans la largeur, les tonnes ne se calculent pas » : ce qui manque pour avoir des kilos */
function manquePourKilos(x, q) {
  if (x.m) {
    const f = [q.hauteur || x.o.hauteur_m ? '' : 'la hauteur du front', x.o.largeur_m ? '' : 'la largeur du silo', x.o.densite ? '' : 'la densité'].filter(Boolean);
    return f.length ? 'Les mètres sont gardés. Pour avoir les tonnes, il manque ' + f.join(' et ') + '.' : '';
  }
  return stocksKg_(x.o, q.valeur, q.unite, q.entame) === null ? 'Le nombre est gardé. Poids d\'' + (q.unite === 'sacs' ? 'un sac' : q.unite === 'bigbags' ? 'un big bag' : 'une botte') + ' pas connu : pas de kilos, pas de jours de stock.' : '';
}

/* ---------- vues ---------- */
const ONGLETS = [['stocks', 'Stocks'], ['inventaire', 'Inventaire'], ['couloirs', 'Silos couloirs'], ['bons', 'Bons de livraison']];

function rendre(el, ctx) {
  const esc = ctx.esc, fr = ctx.fr;
  const E0 = cache.lire(ctx);
  const CLE_INV = cleInv(ctx);
  const demande = ctx.params && ctx.params.onglet ? (ctx.params.onglet === 'releve' ? 'inventaire' : ctx.params.onglet) : '';   // « releve » : anciens liens (Ma journée)
  const invCommence = () => { const b = brouillon.lire(CLE_INV); return !b.fini && (Object.keys(b.lignes).length > 0 || !!texteDit(b.dit)) && Date.now() - (b.quand || b.debut) < 864e5; };
  const ongletDe = E => (E && estMercredi(E) && E.releveAFaire) || invCommence() ? 'inventaire' : 'stocks';
  const ferme = repartirANeuf(CLE_INV);
  const etat = {onglet: demande || ongletDe(E0), E: E0, msg: ''};
  el.classList.add('stocks');
  el.innerHTML = `<h2>Stocks</h2><div class="chips stk-onglets" role="tablist"></div><div class="stk-msg" aria-live="polite"></div><div class="stk-corps"></div>`;
  const $ = s => el.querySelector(s);
  const kg = n => n === null || n === undefined ? '—' : fr(Math.round(n)) + ' kg';
  const tms = n => n === null || n === undefined ? '—' : fr(n, n < 100 ? 1 : 0) + ' t MS';
  const pct = n => (n > 0 ? '+' : '') + fr(n, 1) + ' %';
  const msg = (cls, t) => { $('.stk-msg').innerHTML = t ? `<div class="alert ${cls}">${esc(t)}</div>` : ''; };

  function onglets() {
    const tabs = ONGLETS.concat(estKevin(ctx) ? [['reglages', 'Réglages']] : []);
    const E = etat.E || {};
    $('.stk-onglets').innerHTML = tabs.map(([k, t]) => {
      const pt = k === 'inventaire' && E.releveAFaire && estMercredi(E) ? ` <span class="badge w">${E.releveAFaire}</span>` : '';
      return `<button class="chip" role="tab" data-o="${k}" aria-pressed="${k === etat.onglet}">${esc(t)}${pt}</button>`;
    }).join('');
  }
  $('.stk-onglets').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) { etat.onglet = b.dataset.o; etat.choisi = true; msg(); dessiner(); } });

  $('.stk-corps').addEventListener('input', () => { etat.touche = true; });
  function dessiner() {
    etat.touche = false; onglets();
    const c = $('.stk-corps');
    if (!etat.E) { c.innerHTML = '<p class="mut">Chargement des stocks…</p>'; return; }
    if (etat.onglet === 'stocks') vueStocks(c);
    else if (etat.onglet === 'inventaire') vueInventaire(c);
    else if (etat.onglet === 'couloirs') vueCouloirs(c);
    else if (etat.onglet === 'bons') vueBons(c);
    else if (etat.onglet === 'reglages') vueReglages(c);
  }

  /* --- 1. Stocks calculés --- */
  function vueStocks(c) {
    const E = etat.E, kev = estKevin(ctx);
    const al = (E.alertes || []).filter(a => kev || a.type !== 'commande');
    const ordre = {urgent: 0, a_commander: 1, ok: 2, inconnu: 3};
    const silos = E.silos.slice().sort((a, b) => (ordre[a.niveau] ?? 4) - (ordre[b.niveau] ?? 4));
    const comptes = E.silos.filter(s => s.dernierCompte || s.dernierReleve).length, reste = E.silos.length - comptes;
    const inconnu = !comptes ? '<div class="alert i">Aucun inventaire encore : l\'appli ne connaît pas les stocks. Elle ne peut pas dire quoi commander.</div>'
      : reste ? `<div class="alert i">${reste} aliment${reste > 1 ? 's' : ''} jamais compté${reste > 1 ? 's' : ''} : on ne sait pas ce qu\'il en reste.</div>` : '';
    const rien = comptes ? `<div class="alert o">Rien à commander pour l\'instant${reste ? ', parmi les aliments déjà comptés' : ''}.</div>` : '';
    c.innerHTML = (!comptes ? '<button type="button" class="btn p stk-aller-inv">Faire l\'inventaire</button>' : '') + inconnu
      + (al.length ? `<div class="card"><h3>À regarder</h3>${al.map(a => `<div class="alert ${a.niveau === 'urgent' ? 'b' : a.niveau === 'attention' ? 'w' : 'i'}">${esc(a.texte)}</div>`).join('')}</div>` : rien)
      + silos.map(s => carteSilo(s, kev)).join('')
      + `<div class="card"><h3>Livraisons connues (7 derniers jours)</h3>${(E.livraisonsRecentes || []).map(l => `<div class="stk-ligne"><span>${esc(dateFr(l.date))} · ${esc(l.nom || l.code)}</span><b>${kg(l.kg)}</b></div>`).join('') || '<p class="mut">Aucune livraison connue.</p>'}</div>`
      + blocPrevision(E)
      + `<p class="mut stk-source">${esc(source(E))}</p>`;
    c.querySelectorAll('[data-camion]').forEach(x => x.addEventListener('click', () => repondreCamion(x)));
    const b = c.querySelector('.stk-aller-inv'); if (b) b.addEventListener('click', () => { etat.onglet = 'inventaire'; etat.choisi = true; msg(); dessiner(); });
  }
  /* v0.5 : d'où vient la consommation prévue (ration validée × effectif Horizon), lot par lot */
  function blocPrevision(E) {
    const P = E.prevision, lots = P && P.lots ? Object.keys(P.lots) : [];
    if (!P) return `<div class="card"><h3>Consommation prévue</h3><p class="mut">Pas de ration validée lue : jours restants à la consommation réelle (pesées de la mélangeuse).</p></div>`;
    const NOMS = {VL_BREHAND: 'VL Bréhand', PREPA: 'Prépa vêlage', TAR_MAGUELO: 'Maguelo taries', GEN_HANGAR: 'Génisses hangar', GEN_PLEMY: 'Génisses Plémy'};
    return `<div class="card stk-prev"><h3>Consommation prévue</h3><p class="mut stk-petit">${esc(P.rationSource || 'ration validée')} × ${esc(P.effectifsSource || 'effectif de la ration (pas d\'export Horizon)')}.</p>
      <table class="stk-tab"><thead><tr><th>Lot</th><th class="num">Ration</th><th class="num">Horizon</th><th class="num">×</th></tr></thead><tbody>
      ${lots.map(k => { const L = P.lots[k]; return `<tr class="${L.aVerifier ? 'stk-averif' : ''}"><td>${esc(NOMS[k] || k)}</td><td class="num">${L.animauxRation === null ? '—' : fr(L.animauxRation)}</td>
        <td class="num">${L.animauxHorizon === null ? '—' : fr(L.animauxHorizon)}</td><td class="num">${fr(L.facteur, 2)}</td></tr>`; }).join('')}</tbody></table>
      ${lots.some(k => P.lots[k].aVerifier) ? '<div class="alert w stk-petit">Gros écart entre la ration et Horizon pour un lot : vérifie la correspondance des lots (Réglages).</div>' : ''}</div>`;
  }
  function source(E) {
    const f = E.livraisonsFichier;
    return 'Livraisons : ' + (f ? '« ' + f.nom + ' »' + (f.maj ? ' (' + f.maj + ')' : '') : 'fichier du soir pas trouvé') + '. Consommations : mélangeuse, ' + (E.joursConso || 0) + ' derniers jours. Calculé le ' + (E.maj || dateFr(E.aujourdhui)) + '.';
  }
  /* « non » répondu au comptage alors que c'était déjà noté : pas encore bougé, compté demain */
  function attente(s) {
    const a = s.attenteJour; if (!a) return '';
    return `<div class="mut stk-petit">${[a.sorti ? kg(a.sorti) + ' de la mélangeuse du jour, pas encore retirés' : '', a.livre ? kg(a.livre) + ' du camion du jour, pas encore ajoutés' : ''].filter(Boolean).join(' ; ')} : pas faits au moment du comptage. Compté demain.</div>`;
  }
  /* camion peut-être déjà dans le nombre compté : l'appli ne devine pas, elle demande */
  const phraseCamion = dc => 'Ce camion était-il déjà dans le silo quand ' + (dc && dc.par && dc.par !== (ctx.utilisateur || {}).prenom ? dc.par + ' a' : 'tu as') + ' compté ?';
  const quandCompte = dc => dc ? 'Compté ' + dateFr(dc.date) + (dc.heure ? ' à ' + String(dc.heure).slice(0, 5) : '') : '';
  function questionCamion(s, k) {
    const quoi = `${kg(k.kg)}, ${k.source === 'bon' ? 'bon' : 'livraison'} du ${dateFr(k.date)}${k.dates ? ' (' + k.dates + ')' : ''}`, garde = REPONSES_CAMION[s.id + k.cle + k.comptage];
    if (garde) return `<div class="alert i stk-petit">Camion de ${esc(quoi)} : réponse « ${garde} » gardée sur le téléphone. Elle part dès que le réseau revient.</div>`;
    if (k.etat !== 'doute') return `<div class="stk-camion-dit stk-petit"><span class="mut">Camion de ${esc(quoi)} : ${k.etat === 'oui' ? 'déjà dans le nombre compté' : 'arrivé après, ajouté'}.</span><button type="button" class="btn petit" data-camion="${esc(k.cle)}" data-r="${k.etat === 'oui' ? 'non' : 'oui'}">C'est l'inverse</button></div>`;
    return `<div class="alert w stk-camion"><b>${esc(phraseCamion(s.dernierCompte))}</b><br>${esc(quoi)}. ${esc(quandCompte(s.dernierCompte))}.
      <div class="stk-gros-choix"><button type="button" class="btn" data-camion="${esc(k.cle)}" data-r="oui">Oui</button><button type="button" class="btn" data-camion="${esc(k.cle)}" data-r="non">Non</button></div><span class="stk-petit">Sans réponse, les commandes se calculent sans ce camion.</span></div>`;
  }
  async function repondreCamion(b) {
    const s = etat.E.silos.find(x => x.id === b.closest('[data-id]').dataset.id), k = s.camions.find(x => x.cle === b.dataset.camion), cle = s.id + k.cle + k.comptage;
    b.closest('.stk-silo').querySelectorAll('[data-camion]').forEach(x => { x.disabled = true; });
    try {
      const r = await ecrire(ctx, 'camion', {id: s.id, cle: k.cle, reponse: b.dataset.r, comptage: k.comptage});
      if (enAttente(r)) REPONSES_CAMION[cle] = b.dataset.r; else { delete REPONSES_CAMION[cle]; etat.E = r; msg('o', 'Réponse enregistrée. Le stock est recalculé.'); }
    } catch (e) { msg('b', 'Pas enregistré : ' + e.message); }
    dessiner();
  }
  function carteSilo(s, kev) {
    const cls = s.niveau === 'urgent' ? 'alerte' : s.niveau === 'a_commander' ? 'a_faire' : '';
    const r = s.dernierReleve, dc = s.dernierCompte, sansKg = !!dc && dc.kg === null;
    let ligne2 = '';
    if (sansKg) ligne2 = `Compté ${esc(dateFr(dc.date))}${dc.par ? ' par ' + esc(dc.par) : ''}. Poids ${dc.unite === 'bottes' ? 'd\'une botte' : dc.unite === 'bigbags' ? 'd\'un big bag' : 'd\'un sac'} pas connu : pas de kilos, pas de jours de stock.`;
    else if (s.conso === 'robot') ligne2 = 'Consommation au robot pas encore lue : relevé seulement.';
    else if (!r) ligne2 = 'Jamais compté : le stock sera calculé après le premier inventaire.';
    else if (s.joursRestants !== null) ligne2 = `Environ <b>${fr(Math.floor(s.joursRestants))} jours</b> · ${fr(Math.round(s.consoJour))} kg par jour ${s.consoSource === 'ration' ? '(ration validée × effectif)' : '(moyenne des pesées)'}`
      + (s.consoSource === 'ration' && s.consoReelle !== null && s.consoReelle !== undefined ? `<div class="mut stk-petit">Réel sur ${fr(etat.E.joursConso || 0)} j : ${fr(Math.round(s.consoReelle))} kg/j</div>` : '')
      + (s.livreParBon ? `<div class="mut stk-petit">Dont ${kg(s.livreParBon)} d'un bon photographié (pas encore dans le fichier du soir).</div>` : '');
    else if (s.consoJour === 0) ligne2 = 'Pas consommé ces derniers jours.';
    else ligne2 = 'Pas de consommation connue.';
    const cmd = kev && s.delaiInconnu ? `<div class="${s.niveau === 'ok' ? 'mut' : 'stk-cmd ' + (s.niveau === 'urgent' ? 'b' : 'w')}">Vide vers le ${esc(dateFr(s.rupture))} · délai de livraison inconnu (Réglages)</div>`
      : kev && s.commanderAvant && s.niveau !== 'ok' ? `<div class="stk-cmd ${s.niveau === 'urgent' ? 'b' : 'w'}">${s.niveau === 'urgent' ? 'À commander tout de suite : vide vers le ' + esc(dateFr(s.rupture)) : 'Commander avant le ' + esc(dateFr(s.commanderAvant))}</div>` : (kev && s.commanderAvant ? `<div class="mut">Commander avant le ${esc(dateFr(s.commanderAvant))}</div>` : '');
    const delai = kev && s.delai_livraison_j !== null && s.delai_livraison_j !== undefined ? `<div class="mut stk-petit">Délai de livraison : ${fr(s.delai_livraison_j)} j${s.delaiSource === 'fournisseur' ? ' (' + esc(s.fournisseur) + ')' : ''}</div>` : '';
    const jauge = s.capacite_kg && s.pctPlein !== undefined ? `<div class="stk-jauge" role="img" aria-label="Plein à ${s.pctPlein} %"><i style="width:${Math.min(100, s.pctPlein)}%" class="${s.niveau === 'urgent' ? 'b' : s.niveau === 'a_commander' ? 'w' : ''}"></i></div><div class="mut stk-petit">${s.pctPlein} % de ${fr(s.capacite_kg)} kg${s.capacite_a_confirmer ? ' (capacité à confirmer)' : ''}</div>` : '';
    const rel = r ? `<div class="mut stk-petit">Relevé ${esc(dateFr(r.date))} : ${kg(r.kg)}${r.par ? ' par ' + esc(r.par) : ''}${r.ecartPct !== undefined && r.ecartPct !== null ? ` · écart ${pct(r.ecartPct)} avec le calcul` : ''}${!r.photo ? ' · sans photo' + (r.raison ? ' (' + esc(r.raison) + ')' : '') : ''}</div>` : '';
    const bas = s.stockBas !== undefined && s.stockBas !== null, grosKg = bas ? fr(Math.round(s.stockBas)) + ' ou ' + kg(Math.max(0, s.stockCalcule)) : s.stockCalcule !== null ? kg(Math.max(0, s.stockCalcule)) : '';
    if (bas && s.joursRestants !== null) ligne2 = ligne2.replace('Environ <b>', 'Au moins <b>');
    return `<div class="card stk-silo ${cls}" data-id="${esc(s.id)}"><div class="stk-tete"><div><b>${esc(s.nom)}</b><div class="mut stk-petit">${esc([s.lieu, s.codes.join(', ')].filter(Boolean).join(' · '))}</div></div>
      <div class="stk-gros${bas ? ' stk-deux' : ''}">${s.stockCalcule !== null ? grosKg : dc && (sansKg || s.conso === 'robot') ? esc(sansKg ? stocksTexteCompte_(dc.valeur, dc.unite, 0) : kg(dc.kg)) : '—'}</div></div>${sansKg && dc.entame ? `<div>${esc(stocksTexteCompte_(dc.valeur, dc.unite, dc.entame))}</div>` : ''}${jauge}${s.aRecompter ? `<div class="alert w stk-petit"><b>À recompter</b> : ${esc(s.aRecompter)}.</div>` : ''}<div>${ligne2}</div>${(s.camions || []).map(k => questionCamion(s, k)).join('')}${attente(s)}${cmd}${delai}${rel}</div>`;
  }

  /* --- 2. Inventaire : tous les aliments en une liste, à la main ---
     Chaque ligne cochée part tout de suite par la file du téléphone (rien n'attend le réseau pour être gardé) ; « J'ai fini » clôt.
     La liste n'est JAMAIS redessinée par une réponse du serveur : seuls les états des lignes changent. */
  const BADGE = {envoi: ['w', 'Je garde…'], garde: ['w', 'En attente : gardé sur le téléphone'], parti: ['o', 'Parti'], refuse: ['b', 'À corriger'], modifie: ['w', 'Changé : à cocher']};
  let majDit = () => {};
  function vueInventaire(c) {
    const E = etat.E, B = brouillon.lire(CLE_INV), objets = objetsInventaire(E), ids = objets.map(x => x.id).join();
    if (B.fini) return vueInvFini(c, B, objets);
    const deja = c.querySelector('.stk-inv-liste');
    if (deja && deja.dataset.ids === ids && deja.dataset.inv === B.id) { majInventaire(); return; }   // déjà à l'écran : on ne touche pas à ce que la personne tape
    const nomDe = id => (objets.find(x => x.id === id) || {}).nom || id;
    const jour0 = isoLocal(new Date(B.debut)), vieux = Object.keys(B.lignes).length && jour0 !== isoLocal();
    c.innerHTML = `<div class="card stk-inv-intro"><p><b>Compte, tape le nombre, coche.</b> Chaque ligne cochée est gardée tout de suite. Ce que tu ne comptes pas garde son ancien chiffre.</p>
        ${vieux ? `<div class="alert w">Inventaire commencé ${esc(dateFr(jour0))}. Ce qui est coché garde son jour. Tu peux recompter aujourd'hui.</div>` : ''}
        ${ferme ? `<div class="alert i">L'inventaire du ${esc(dateFr(ferme.jour))} n'était pas fini. Ce qui était coché est gardé. On repart à neuf.${ferme.tapes.length ? ' Pas enregistré, à recompter : ' + esc(ferme.tapes.map(nomDe).join(', ')) + '.' : ''}</div>` : ''}
        <p class="stk-inv-avance" aria-live="polite"></p>${Object.keys(B.lignes).length ? '<button type="button" class="btn stk-inv-zero">Recommencer à zéro</button>' : ''}</div>
      <div class="stk-inv-jour" aria-live="polite"></div>
      <div class="stk-dit"></div>
      <div class="stk-inv-liste" data-ids="${esc(ids)}" data-inv="${esc(B.id)}">
        <h3>Fourrages : mètres qui restent</h3>${objets.filter(x => x.m && !x.ferme).map(ligneInv).join('')}
        <h3>Silos, sacs, bottes</h3>${objets.filter(x => !x.m).map(ligneInv).join('')}
        ${objets.some(x => x.ferme) ? `<details class="stk-inv-fermes"><summary>Silos fermés (${objets.filter(x => x.ferme).length})</summary>${objets.filter(x => x.ferme).map(ligneInv).join('')}</details>` : ''}
      </div>
      <div class="stk-inv-fin" aria-live="polite"></div><button type="button" class="btn p stk-fini">J'ai fini</button>`;
    const parId = id => objets.find(x => x.id === id), ligneDe = id => B.lignes[id] || (B.lignes[id] = {v: '', u: '', e: 0, h: ''});
    const garder = () => { if (!brouillon.garder(CLE_INV, true)) msg('w', 'Ce téléphone ne garde plus le brouillon (mémoire pleine) : coche chaque ligne tout de suite.'); };
    c.querySelector('.stk-inv-jour').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const J = jourInv();
      if (b.dataset.changer !== undefined) { J.m = ''; J.c = {}; } else if (b.dataset.m) J.m = b.dataset.m; else if (b.dataset.c) J.c[b.dataset.c] = b.dataset.r;
      garder(); majJour();
    });
    const liste = c.querySelector('.stk-inv-liste');
    liste.addEventListener('focusin', e => { const r = e.target.closest('.stk-inv'); if (r) r.classList.add('ouvert'); });
    liste.addEventListener('input', e => {
      const r = e.target.closest('.stk-inv'), f = e.target.dataset.f; if (!r || !f) return;
      const x = parId(r.dataset.id), l = ligneDe(x.id);
      l[f] = e.target.value; if (!l.u && f !== 'u') l.u = x.defaut;
      if (f === 'u' && !STOCKS_POIDS[l.u]) l.e = 0;
      r.querySelector('.stk-inv-info').innerHTML = '';
      garder(); majInventaire();
    });
    liste.addEventListener('click', e => {
      const r = e.target.closest('.stk-inv'); if (!r) return;
      const x = parId(r.dataset.id), b = e.target.closest('button'); if (!b) return;
      if (b.dataset.e !== undefined) { ligneDe(x.id).e = Number(b.dataset.e); garder(); majInventaire(); }
      else if (b.classList.contains('stk-coche')) cocher(x);
      else if (b.classList.contains('stk-recompte')) { const l = ligneDe(x.id); l.recompte = sigInv(l); garder(); cocher(x); }
      else if (b.classList.contains('stk-corrige')) { r.querySelector('.stk-inv-info').innerHTML = ''; const i = r.querySelector('[data-f="v"]'); i.focus(); i.select(); }
      else if (b.classList.contains('stk-inv-photo')) photoInv(x, r, b);
    });
    const z = c.querySelector('.stk-inv-zero');
    if (z) z.addEventListener('click', () => {
      const perdus = objets.filter(x => ['a_cocher', 'modifie'].includes(etatLigne(B.lignes[x.id]))).length, dicte = texteDit(B.dit);
      if ((perdus || dicte) && !confirm((perdus ? perdus + ' ligne(s) tapée(s) mais pas cochée(s) seront effacées.' : '') + (dicte ? ' Ce qui est dicté et pas enregistré sera effacé.' : '') + ' Ce qui est coché reste enregistré. Recommencer ?')) return;
      brouillon.neuf(CLE_INV); c.innerHTML = ''; vueInventaire(c);
    });
    c.querySelector('.stk-fini').addEventListener('click', () => finir(false));

    /* coche une ligne : contrôle, « Recompte » si gros écart, puis la file du téléphone. → vrai si la ligne est gardée */
    async function cocher(x) {
      const r = liste.querySelector(`.stk-inv[data-id="${x.id}"]`), info = r.querySelector('.stk-inv-info'), l = ligneDe(x.id), et = etatLigne(l), J = jourInv();
      r.classList.add('ouvert');
      if (['envoi', 'garde', 'parti'].includes(et)) return true;
      if (!l.u) l.u = x.defaut;
      const k = controlerLigne(x, l, etat.E, isoLocal(), {melangeuse: J.m, camion: J.c[x.id]});
      if (k.err) { info.innerHTML = `<div class="alert b">${esc(k.err)}</div>`; return false; }
      if (manqueReponse(x)) {
        info.innerHTML = '<div class="alert w">Réponds d\'abord à la question du haut.</div>'; const z = c.querySelector('.stk-inv-jour'); z.classList.add('stk-appel'); z.scrollIntoView({block: 'center'}); return false;
      }
      const sig = sigInv(l);
      if (k.ecart && k.ecart.gros && l.recompte !== sig) {
        /* comme pour les médicaments : le chiffre attendu n'est pas montré (on recompte, on ne recopie pas) */
        const u = k.ecart.unite;
        info.innerHTML = `<div class="alert w"><b>Recompte.</b> C'est loin du stock calculé. Tu en comptes ${esc(fr(k.ecart.compte, u === 'kg' ? 0 : 1))} ${u} : regarde aussi dans les autres endroits, et l'unité.</div>
          <div class="btns deux"><button type="button" class="btn ok stk-recompte">J'ai recompté, c'est juste</button><button type="button" class="btn stk-corrige">Je corrige</button></div>`;
        return false;
      }
      info.innerHTML = '';
      const _id = uidInv(); OUVERTS.add(_id);
      l.env = {_id, sig, etat: 'envoi', jour: isoLocal(), msg: ''}; garder(); majInventaire();
      try {
        const rep = await ctx.api('stocks.inventaire', {_ecriture: true, _file: true, _id, inventaire: B.id, lignes: [k.q]});
        if (l.env && l.env._id === _id && l.env.etat === 'envoi') { l.env.etat = enAttente(rep) ? 'garde' : 'parti'; noterEcart(l.env, x.id, rep); }
        if (rep && rep.silos) { garderEtat(ctx, rep); etat.E = rep; }
        garder(); majInventaire(); return true;
      } catch (e) {
        if (l.env && l.env._id === _id) l.env = null;
        garder(); majInventaire(); info.innerHTML = `<div class="alert b">Pas enregistré : ${esc(e.message)}</div>`; return false;
      }
    }
    /* la photo part à part, tout de suite ; l'inventaire ne l'attend pas */
    async function photoInv(x, r, b) {
      const info = r.querySelector('.stk-inv-info');
      if (typeof ctx.photo !== 'function') { info.innerHTML = '<div class="alert w">Photo pas possible sur cet appareil.</div>'; return; }
      b.disabled = true;
      try {
        const p = photoAEnvoyer(await ctx.photo());
        if (!p) return;
        const _id = uidInv(); OUVERTS.add(_id);
        await ctx.api('photos.enregistrer', {_ecriture: true, _file: true, _id, module: 'stocks', cle: 'stocks_inventaire', ref: (x.id + ' ' + B.id).slice(0, 60), photo: p, raison: '', exemple: ''});
        const l = ligneDe(x.id); l.photo = _id; l.nPhotos = (l.nPhotos || 0) + 1; garder(); majInventaire();
      } catch (e) { info.innerHTML = `<div class="alert b">Photo pas gardée : ${esc(e.message)}</div>`; }
      finally { b.disabled = false; }
    }
    async function finir(quandMeme) {
      const fin = c.querySelector('.stk-inv-fin'), bouton = c.querySelector('.stk-fini'); fin.innerHTML = '';
      const actifs = objets.filter(x => etatLigne(B.lignes[x.id]) !== 'vide'), aRevoir = [];
      bouton.disabled = true;
      try { for (const x of actifs) if (etatLigne(B.lignes[x.id]) !== 'ancien' && !await cocher(x)) aRevoir.push(x); } finally { bouton.disabled = false; }
      if (aRevoir.length) {
        fin.innerHTML = `<div class="alert w">À finir avant : ${esc(aRevoir.map(x => x.nom).join(', '))}.</div>`;
        const r = liste.querySelector(`.stk-inv[data-id="${aRevoir[0].id}"]`), d = r.closest('details'); if (d) d.open = true; r.scrollIntoView({block: 'center'}); return;
      }
      const dicte = texteDit(B.dit);   // dicté, relu ou non, mais pas enregistré : on ne finit pas sans le dire
      if (!actifs.length) { fin.innerHTML = `<div class="alert w">${dicte ? 'Ce que tu as dicté n\'est pas enregistré. Remonte en haut de la liste.' : 'Rien n\'est compté. Tape au moins un nombre.'}</div>`; return; }
      const manquent = objets.filter(x => !x.ferme && !actifs.includes(x));
      if ((manquent.length || dicte) && !quandMeme) {
        fin.innerHTML = `${dicte ? `<div class="alert w stk-fin-dit"><b>Dicté, pas enregistré :</b> « ${esc(dicte.slice(0, 200))} ».</div>` : ''}<div class="alert w"${manquent.length ? '' : ' hidden'}><b>Pas compté (${manquent.length}) :</b> ${esc(manquent.map(x => x.nom).join(', '))}. Ils gardent leur ancien chiffre.</div>
          <div class="btns deux"><button type="button" class="btn ok stk-fini-oui">Finir quand même</button><button type="button" class="btn stk-fini-non">Continuer à compter</button></div>`;
        fin.querySelector('.stk-fini-oui').addEventListener('click', () => finir(true));
        fin.querySelector('.stk-fini-non').addEventListener('click', () => { fin.innerHTML = ''; });
        fin.scrollIntoView({block: 'nearest'}); return;
      }
      const _id = uidInv(); OUVERTS.add(_id);
      B.fini = {_id, etat: 'envoi', quand: Date.now(), msg: ''}; garder();
      try {
        const rep = await ctx.api('stocks.inventaire', {_ecriture: true, _file: true, _id, inventaire: B.id, lignes: [], fini: true, comptes: actifs.length, pas_comptes: manquent.length});
        if (B.fini && B.fini.etat === 'envoi') B.fini.etat = enAttente(rep) ? 'garde' : 'parti';
        if (rep && rep.silos) { garderEtat(ctx, rep); etat.E = rep; }
      } catch (e) { B.fini = null; garder(); fin.innerHTML = `<div class="alert b">Pas enregistré : ${esc(e.message)}</div>`; return; }
      garder(); msg(); dessiner(); scrollTo(0, 0);
    }

    /* --- « Dis ou écris » --- */
    const zd = c.querySelector('.stk-dit'), D = () => { const b = brouillon.lire(CLE_INV); return b.dit || (b.dit = ditNeuf()); };
    const lectureOuverte = () => { try { const v = ctx.reglage ? ctx.reglage('lecture.active', 'oui') : 'oui'; return !/^(non|false|0)$/i.test(String(v).trim()); } catch (e) { return true; } };
    const enLecture = () => !!ATTENTES_DIT[CLE_INV], verif = p => controlerDit(p, D().lignes, objetsInventaire(etat.E), brouillon.lire(CLE_INV), etat.E, isoLocal(), jourInv());
    const nomChoix = x => x.nom + (x.o.lieu && !x.nom.includes(x.o.lieu) ? ' · ' + x.o.lieu : '');
    function ligneDite(p) {
      const x = parId(p.id), autres = `<select class="champ stk-dl-al" aria-label="Choisir l'aliment"><option value="">${p.choix.length ? 'Un autre…' : 'Quel aliment ?'}</option>${objets.map(y => `<option value="${esc(y.id)}">${esc(nomChoix(y))}</option>`).join('')}</select>`;
      if (!x) return `<div class="stk-dl" data-k="${p.k}"><p>Entendu : « ${esc(p.mots)} »</p><div class="alert ${p.etat === 'pas_compris' ? 'b' : 'w'}">${p.code === 'lequel' ? '<b>Lequel ?</b> Touche le bon.' : esc(/^Pas compris/.test(p.raison) || p.etat !== 'pas_compris' ? p.raison : 'Pas compris. ' + p.raison) + ' Ou laisse la ligne de côté.'}</div>
        ${p.choix.length ? `<div class="stk-dl-choix">${p.choix.map(id => `<button type="button" class="btn" data-al="${esc(id)}">${esc(nomChoix(parId(id)))}</button>`).join('')}</div>` : ''}${autres}</div>`;
      return `<div class="stk-dl" data-k="${p.k}"><p>Entendu : « ${esc(p.mots)} »</p><div class="stk-dl-nom"><b>${esc(nomChoix(x))}</b><button type="button" class="btn petit stk-dl-changer" aria-label="Changer l'aliment : ${esc(x.nom)}">Changer</button></div>
        <div class="stk-dl-l"><input class="champ" data-d="v" inputmode="decimal" autocomplete="off" aria-label="${esc(x.nom)}, nombre" value="${esc(p.v)}">
          ${x.unites.length > 1 ? `<select class="champ" data-d="u" aria-label="${esc(x.nom)}, unité">${p.u ? '' : '<option value="">Unité ?</option>'}${x.unites.map(k => `<option value="${k}"${k === p.u ? ' selected' : ''}>${esc(STOCKS_UNITES[k][1])}</option>`).join('')}</select>` : `<span>${esc(STOCKS_UNITES[x.unites[0]][1])}</span>`}
          <button type="button" class="btn stk-dl-ok"></button></div>
        ${(p.lectures || []).length && String(p.v).trim() === '' ? `<div class="stk-dl-deux">${p.lectures.map(n => `<button type="button" class="btn" data-lu="${n}">${esc(fr(n, n % 1 ? 2 : 0))}${p.u ? ' ' + esc(STOCKS_UNITES[p.u][1]) : ''}</button>`).join('')}</div>` : ''}
        ${x.m && (p.h || p.code === 'hauteur') ? `<label>Hauteur du front (m)<input class="champ" data-d="h" inputmode="decimal" autocomplete="off" value="${esc(p.h)}"></label>` : ''}
        ${p.e || p.code === 'entame' ? `<div class="stk-dl-e"><b class="stk-petit">Un entamé, en plus ?</b><div class="chips">${[[0, 'Non'], [0.25, '1/4'], [0.5, '1/2'], [0.75, '3/4']].map(([v, t]) => `<button type="button" class="chip" data-de="${v}">${t}</button>`).join('')}</div></div>` : ''}
        <div class="stk-dl-info" aria-live="polite"></div></div>`;
    }
    function dessinerDit() {
      const d = D(), att = enLecture(), ouvert = lectureOuverte() || !!texteDit(d);
      zd.dataset.n = d.n + (att ? 'a' : '');
      if (!ouvert) { zd.innerHTML = ''; return; }
      const m = d.msg ? `<div class="alert ${d.msg[0]} stk-dit-msg">${esc(d.msg[1])}</div>` : '';
      zd.innerHTML = d.lignes ? `<div class="card"><h3>Voilà ce que j'ai compris</h3>${m}${d.lignes.map(ligneDite).join('')}
          ${d.reste ? `<div class="alert i">Pas utilisé : « ${esc(d.reste)} ».</div>` : ''}
          <div class="stk-dit-res" aria-live="polite"></div><button type="button" class="btn p stk-dit-enr"></button><button type="button" class="btn stk-dit-redire">Redire</button></div>`
        : `<div class="card"><label for="stkDit">Dis ou écris</label><textarea id="stkDit" class="champ" rows="3" autocomplete="off" placeholder="maïs silo 4 douze mètres, soja trois tonnes, ZeoBooster quatre sacs">${esc(d.texte)}</textarea>
          <p class="mut stk-petit">Micro du clavier pour parler. Une virgule entre deux.</p>
          <div class="stk-dit-res" aria-live="polite">${m}</div><button type="button" class="btn p stk-dit-voir"${att ? ' disabled' : ''}>${att ? 'Je lis… Tu peux compter à la main.' : 'Voir ce que j\'ai compris'}</button></div>`;
    }
    /* la carte grandit au-dessus de la liste : si la personne est dans la liste (elle tape, ou la carte n'est plus à l'écran), rien ne bouge sous son doigt */
    function redessinerDit() {
      const a = document.activeElement, haut = z => z.getBoundingClientRect().top;
      const repere = a && liste.contains(a) ? a : zd.getBoundingClientRect().bottom < 0 ? [...liste.querySelectorAll('.stk-inv')].find(z => haut(z) >= 0) : null, y = repere ? haut(repere) : 0;
      dessinerDit(); etatsDits();
      if (repere) scrollBy(0, haut(repere) - y); else if (D().lignes) zd.scrollIntoView({block: 'start'});
    }
    function etatsDits() {
      const d = D(); if (!d.lignes) return; let n = 0;
      zd.querySelectorAll('.stk-dl').forEach(z => {
        const p = d.lignes.find(y => String(y.k) === z.dataset.k); if (!p) return; const k = verif(p); if (k.pret) n++;
        z.dataset.etat = k.pret ? 'pret' : !k.x ? (p.etat === 'pas_compris' ? 'rouge' : 'orange') : k.err || k.alertes.length || p.etat !== 'ok' && !p.vu ? 'orange' : 'cote';
        const b = z.querySelector('.stk-dl-ok'); if (!b) return;
        b.textContent = k.pret ? '✓ Juste' : 'C\'est juste'; b.setAttribute('aria-pressed', k.pret); b.classList.toggle('ok', k.pret);
        z.querySelectorAll('[data-de]').forEach(y => y.setAttribute('aria-pressed', Number(y.dataset.de) === p.e));
        const t = (p.msg ? `<div class="alert b">${esc(p.msg)}</div>` : '') + (k.err ? `<div class="alert w">${esc(k.err)}</div>` : k.alertes.length ? `<div class="${k.pret ? 'mut stk-petit' : 'alert w'}">${k.alertes.map(esc).join('<br>')}</div>` : '');
        const i = z.querySelector('.stk-dl-info'); if (i.dataset.t !== t) { i.innerHTML = t; i.dataset.t = t; }
      });
      const e = zd.querySelector('.stk-dit-enr'); if (!e) return;
      e.disabled = !n || !!e.dataset.enCours; e.textContent = n ? 'Enregistrer ' + n + ' ligne' + (n > 1 ? 's' : '') : 'Aucune ligne cochée';
    }
    majDit = () => { const d = D(); if (!zd.isConnected) return; if (zd.dataset.n !== d.n + (enLecture() ? 'a' : '')) redessinerDit(); else etatsDits(); };
    zd.addEventListener('input', e => {
      const d = D();
      if (e.target.id === 'stkDit') { d.texte = e.target.value; d.jour = isoLocal(); garder(); return; }
      const z = e.target.closest('.stk-dl'), f = e.target.dataset.d; if (!z || !f) return;
      const p = d.lignes.find(y => String(y.k) === z.dataset.k); p[f] = e.target.value; p.msg = '';
      if (f === 'u') { p.sansUnite = false; if (!STOCKS_POIDS[p.u]) p.e = 0; }
      garder(); etatsDits();
    });
    const choisir = (p, id) => {
      const avant = p.v; poserAliment(p, parId(id)); p.msg = '';
      /* « lequel ? » : tout le reste était clair, un seul toucher suffit. Sinon la personne coche elle-même. */
      p.coche = p.code === 'lequel' && !p.aussi && !p.sansUnite && avant !== '' && p.v === avant; D().n++; garder();
      const y = scrollY; dessinerDit(); etatsDits(); scrollTo(0, y);
    };
    zd.addEventListener('change', e => { if (e.target.classList.contains('stk-dl-al') && e.target.value) choisir(D().lignes.find(y => String(y.k) === e.target.closest('.stk-dl').dataset.k), e.target.value); });
    zd.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const d = D();
      if (b.classList.contains('stk-dit-voir')) return void lireDit();
      if (b.classList.contains('stk-dit-enr')) return void enregistrerDit(b);
      if (b.classList.contains('stk-dit-redire')) { d.texte = d.entier || texteDit(d); d.lignes = null; d.reste = ''; d.msg = null; d.n++; garder(); dessinerDit(); const t = zd.querySelector('textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); return; }
      const z = b.closest('.stk-dl'), p = z && d.lignes && d.lignes.find(y => String(y.k) === z.dataset.k); if (!p) return;
      if (b.dataset.al) return choisir(p, b.dataset.al);
      /* « quatre mille cinq » : la personne touche la bonne lecture ; c'est elle qui choisit, la ligne est donc cochée (sauf autre doute) */
      if (b.dataset.lu !== undefined) { p.v = p.v0 = String(b.dataset.lu).replace('.', ','); p.coche = true; p.msg = ''; d.n++; garder(); const y = scrollY; dessinerDit(); etatsDits(); scrollTo(0, y); return; }
      if (b.classList.contains('stk-dl-changer')) { p.id = ''; p.coche = false; p.vu = ''; p.code = ''; p.etat = 'a_completer'; p.raison = 'Quel aliment ? Choisis dans la liste.'; d.n++; garder(); const y = scrollY; dessinerDit(); etatsDits(); scrollTo(0, y); return; }
      if (b.dataset.de !== undefined) { p.e = Number(b.dataset.de); garder(); etatsDits(); return; }
      if (b.classList.contains('stk-dl-ok')) {
        const k = verif(p); p.msg = '';
        if (k.pret) p.coche = false;
        else if (k.err) { const i = z.querySelector(String(p.v).trim() === '' || p.u ? '[data-d="v"]' : '[data-d="u"]'); if (i) i.focus(); return; }
        else { p.coche = true; p.vu = sigInv(p); d.lignes.forEach(y => { if (y !== p && y.id === p.id) y.coche = false; }); }
        garder(); etatsDits();
      }
    });
    /* le texte part au serveur ; pendant ce temps la liste à la main marche ; quoi qu'il arrive, le texte reste */
    async function lireDit() {
      const t = zd.querySelector('textarea'); if (!t || enLecture()) return;
      const jeton = ATTENTES_DIT[CLE_INV] = ++nLectures;
      const finDe = m => { if (ATTENTES_DIT[CLE_INV] !== jeton) return; delete ATTENTES_DIT[CLE_INV]; const d = D(); d.msg = m; d.n++; brouillon.garder(CLE_INV); if (VUE) VUE.maj(); else majDit(); };
      t.blur(); await new Promise(r => setTimeout(r, 300));   // la dictée du clavier écrit son dernier mot quand on quitte la case
      const d = D(); d.texte = t.value; d.jour = isoLocal(); garder();
      const texte = d.texte.trim();
      if (!texte) return finDe(['w', 'Dis ou écris d\'abord ce que tu as compté.']);
      if (texte.length > 1000) return finDe(['w', 'C\'est trop long. Envoie-le en deux fois.']);
      if (!ctx.demo && navigator.onLine === false) return finDe(messageDit(null, {}));
      d.msg = null; d.n++; dessinerDit();
      let r = null, err = null, minuterie;
      try { r = await Promise.race([ctx.api('lecture.texte', {quoi: 'aliments', texte}), new Promise(f => { minuterie = setTimeout(() => f({lignes: [], raison: 'delai'}), ATTENTE_DIT_MS); })]); }
      catch (e) { err = e || {}; } finally { clearTimeout(minuterie); }
      if (ATTENTES_DIT[CLE_INV] !== jeton) return;
      const d2 = D(); if (d2 !== d) { delete ATTENTES_DIT[CLE_INV]; if (VUE) VUE.maj(); return; }   // inventaire recommencé entre-temps
      const L = err ? [] : lignesDites(r, objetsInventaire(etat.E));
      if (!L.length) return finDe(messageDit(r, err));
      if (d.texte.trim() !== texte) return finDe(['w', 'Tu as changé le texte pendant la lecture. Touche encore « Voir ce que j\'ai compris ».']);
      d.entier = texte; d.lignes = L; d.reste = String(r.reste || ''); finDe(r.incomplet ? ['w', 'Il manque peut-être une ligne : relis bien.'] : null);
    }
    /* les lignes cochées entrent dans la liste à la main, puis partent par le même chemin (cocher), une par une */
    async function enregistrerDit(b) {
      const d = D(); if (b.dataset.enCours) return;
      if (vieillirDit(d)) { garder(); redessinerDit(); return; }
      const prets = d.lignes.filter(p => verif(p).pret), res = zd.querySelector('.stk-dit-res'), sansReponse = prets.map(p => parId(p.id)).filter(manqueReponse);
      if (sansReponse.length) { res.innerHTML = '<div class="alert w">Réponds d\'abord à la question du haut.</div>'; const z = c.querySelector('.stk-inv-jour'); z.classList.add('stk-appel'); z.scrollIntoView({block: 'center'}); return; }
      b.dataset.enCours = '1'; b.disabled = true; let faits = 0;
      for (const p of prets) {
        const x = parId(p.id), l = ligneDe(x.id), sig = sigInv(p), r = liste.querySelector(`.stk-inv[data-id="${x.id}"]`);
        l.v = p.v; l.u = p.u; l.e = p.e; l.h = p.h; l.dit = {sig, mots: p.mots, source: p.v0 !== '' && p.v === p.v0 ? 'dit' : 'tapé'}; if (p.vu === sig) l.recompte = sig;
        ['v', 'u', 'h'].forEach(f => { const i = r.querySelector(`[data-f="${f}"]`); if (i) i.value = l[f]; });
        if (await cocher(x)) { faits++; d.lignes = d.lignes.filter(y => y !== p); d.entier = ''; } else p.msg = r.querySelector('.stk-inv-info').textContent.trim() || 'Pas enregistré.';
      }
      const ok = faits > 1 ? faits + ' lignes enregistrées, cochées dans la liste.' : faits ? '1 ligne enregistrée, cochée dans la liste.' : '', reste = d.lignes.length;
      if (!reste) { d.lignes = null; d.texte = d.reste; d.reste = ''; }
      d.msg = ok ? ['o', ok + (reste ? ' Il en reste ' + reste + ' à regarder.' : '')] : null; d.n++; garder();
      redessinerDit(); if (faits) zd.scrollIntoView({block: 'start'});
    }
    if (vieillirDit(B.dit)) brouillon.garder(CLE_INV);
    dessinerDit();
    majInventaire();
  }
  /* réponses du jour : redemandées chaque jour, gardées avec le brouillon */
  function jourInv() { const B = brouillon.lire(CLE_INV), j = isoLocal(); if (!B.jour || B.jour.date !== j) B.jour = {date: j, m: '', c: {}}; return B.jour; }
  function manqueReponse(x) { const J = jourInv(), q = questionsJour(etat.E, objetsInventaire(etat.E), isoLocal()); return (q.melangeuse.includes(x.id) && !J.m) || (q.camions.some(k => k.id === x.id) && !J.c[x.id]); }
  function majJour() {
    const z = el.querySelector('.stk-inv-jour'); if (!z) return;
    const J = jourInv(), q = questionsJour(etat.E, objetsInventaire(etat.E), isoLocal()), dit = [];
    let h = '';
    if (q.melangeuse.length && !J.m) h += `<h3>La mélangeuse d'aujourd'hui est déjà partie ?</h3><div class="stk-gros-choix"><button type="button" class="btn" data-m="oui">Oui</button><button type="button" class="btn" data-m="non">Non</button></div>`;
    else if (J.m) dit.push('Mélangeuse d\'aujourd\'hui : ' + (J.m === 'oui' ? 'déjà partie' : 'pas encore partie'));
    q.camions.forEach(k => {
      if (!J.c[k.id]) h += `<h3>Le camion d'aujourd'hui est déjà vidé ? <span class="mut">${esc(k.nom)}</span></h3><div class="stk-gros-choix"><button type="button" class="btn" data-c="${esc(k.id)}" data-r="oui">Oui</button><button type="button" class="btn" data-c="${esc(k.id)}" data-r="non">Non</button></div>`;
      else dit.push('Camion de ' + k.nom + ' : ' + (J.c[k.id] === 'oui' ? 'déjà vidé' : 'pas encore vidé'));
    });
    const t = h ? `<div class="card stk-question">${h}</div>` : dit.length ? `<div class="card"><p>${dit.map(esc).join('<br>')}</p><button type="button" class="btn" data-changer>Ça a changé</button></div>` : '';
    if (z.dataset.t !== t) { z.innerHTML = t; z.dataset.t = t; z.classList.remove('stk-appel'); }
  }
  function ligneInv(x) {
    const l = brouillon.lire(CLE_INV).lignes[x.id] || {}, s = x.o, u = x.unites.includes(l.u) ? l.u : x.defaut, d = s.dernierCompte, rl = s.releve, nomU = k => STOCKS_UNITES[k][1];
    const avant = x.m ? (rl ? `${fr(rl.longueurRestante, rl.longueurRestante % 1 ? 1 : 0)} m, ${dateFr(rl.date)}` : '') : d ? `${stocksTexteCompte_(d.valeur, d.unite, d.entame)}, ${dateFr(d.date)}` : '';
    return `<div class="card stk-inv${l.v || l.h || l.nPhotos ? ' ouvert' : ''}" data-id="${esc(x.id)}">
      <div class="stk-inv-l"><div><b>${esc(x.nom)}</b><div class="mut stk-petit">${avant ? 'Avant : ' + esc(avant) : 'Jamais compté'}</div></div>
        <input class="champ" data-f="v" inputmode="decimal" autocomplete="off" aria-label="${esc(x.nom)}, nombre" value="${esc(l.v || '')}">
        ${x.unites.length > 1 ? `<select class="champ" data-f="u" aria-label="${esc(x.nom)}, unité">${u ? '' : '<option value="">Unité ?</option>'}${x.unites.map(k => `<option value="${k}"${k === u ? ' selected' : ''}>${esc(nomU(k))}</option>`).join('')}</select>` : `<span>${esc(nomU(x.unites[0]))}</span>`}</div>
      <div class="stk-inv-etat"></div>
      <div class="stk-inv-plus">
        ${x.m ? `<label>Hauteur du front, si tu l'as mesurée (m)<input class="champ" data-f="h" inputmode="decimal" autocomplete="off" value="${esc(l.h || '')}" placeholder="${s.hauteur_m ? esc(String(s.hauteur_m).replace('.', ',')) : ''}"></label>`
          : `<div class="stk-entame hide"><div class="stk-petit"><b>Un entamé, en plus ?</b></div><div class="chips">${[[0, 'Non'], [0.25, '1/4'], [0.5, '1/2'], [0.75, '3/4']].map(([v, t]) => `<button type="button" class="chip" data-e="${v}">${t}</button>`).join('')}</div></div>`}
        <div class="btns deux"><button type="button" class="btn ok stk-coche">C'est compté</button><button type="button" class="btn stk-inv-photo">Photo (si tu veux)</button></div>
      </div><div class="stk-inv-info" aria-live="polite"></div></div>`;
  }
  /* met à jour les états sans toucher aux cases */
  function majInventaire() {
    const liste = el.querySelector('.stk-inv-liste'); if (!liste) return;
    majJour(); majDit();
    const B = brouillon.lire(CLE_INV), objets = objetsInventaire(etat.E); let faits = 0, attente = 0;
    liste.querySelectorAll('.stk-inv').forEach(r => {
      const x = objets.find(y => y.id === r.dataset.id), l = B.lignes[r.dataset.id], et = etatLigne(l); if (!x) return;
      const vrai = et === 'ancien' ? l.env.etat : et;   // coché un autre jour : compté, mais on peut recompter
      if (['envoi', 'garde', 'parti'].includes(vrai)) faits++; if (vrai === 'garde' || vrai === 'envoi') attente++;
      r.dataset.etat = et; if (l && (l.v || l.nPhotos)) r.classList.add('ouvert');
      const b = et === 'ancien' ? [BADGE[vrai][0], 'Compté ' + (l.env.jour ? dateFr(l.env.jour) : 'un autre jour') + (vrai === 'parti' ? '' : ', en attente')] : BADGE[et], fait = ['envoi', 'garde', 'parti'].includes(et), k = fait ? controlerLigne(x, l, etat.E, isoLocal()) : null, m = k && k.q ? manquePourKilos(x, k.q) : '';
      r.querySelector('.stk-inv-etat').innerHTML = (b ? `<span class="badge ${b[0]}">${esc(b[1])}</span> ` : '') + (l && l.nPhotos ? `<span class="badge i">${l.nPhotos > 1 ? l.nPhotos + ' photos gardées' : 'Photo gardée'}</span>` : '')
        + (et === 'refuse' ? `<div class="alert b">Le serveur a répondu : ${esc(l.env.msg)} Corrige la ligne, puis coche encore.</div>` : '') + (m ? `<div class="mut stk-petit">${esc(m)}</div>` : '')
        + (et === 'parti' && l.env.gros ? `<div class="mut stk-petit">Loin du stock calculé${l.env.prevenus ? ' : ' + esc(l.env.prevenus) + ' est prévenu' : ''}.</div>` : '');
      const en = r.querySelector('.stk-entame'), u = (l && l.u) || x.defaut;
      if (en) { en.classList.toggle('hide', !STOCKS_POIDS[u]); en.querySelectorAll('[data-e]').forEach(z => z.setAttribute('aria-pressed', Number(z.dataset.e) === (Number(l && l.e) || 0))); }
      const co = r.querySelector('.stk-coche'); co.textContent = fait ? '✓ Compté' : et === 'ancien' ? 'Recompté aujourd\'hui' : et === 'modifie' ? 'Enregistrer la correction' : 'C\'est compté'; co.setAttribute('aria-pressed', fait);
    });
    const a = el.querySelector('.stk-inv-avance');
    if (a) a.innerHTML = `<b>${faits} compté${faits > 1 ? 's' : ''}</b> sur ${objets.filter(x => !x.ferme).length}${attente ? ` · <span class="badge w">${attente} en attente</span>` : ''}`;
  }
  function vueInvFini(c, B, objets) {
    const L = objets.filter(x => etatLigne(B.lignes[x.id]) !== 'vide'), et = {envoi: 0, garde: 0, parti: 0, refuse: 0};
    const vraiDe = x => { const l = B.lignes[x.id], e = etatLigne(l); return e === 'ancien' ? l.env.etat : e; };
    L.forEach(x => { const e = vraiDe(x); et[e] = (et[e] || 0) + 1; });
    const attente = et.envoi + et.garde;
    c.innerHTML = `<div class="card stk-inv-fini"><h3>Inventaire fini</h3>
        ${et.refuse ? `<div class="alert b">${et.refuse} ligne(s) à corriger, pas dans la base : touche « J'ai oublié quelque chose » pour corriger.</div>` : attente ? `<div class="alert w">${attente} ligne(s) en attente : gardées sur le téléphone, elles partent dès que le réseau revient.</div>` : '<div class="alert o">Tout est parti. Merci.</div>'}
        ${L.map(x => { const l = B.lignes[x.id], b = BADGE[vraiDe(x)] || ['i', '']; return `<div class="stk-ligne"><span>${esc(x.nom)}</span><span><b>${esc(stocksTexteCompte_(String(l.v).replace(/\s/g, '').replace(',', '.'), l.u || x.defaut, l.e))}</b> <span class="badge ${b[0]}">${esc(b[1])}</span></span></div>`; }).join('')}
        <div class="btns"><button type="button" class="btn p stk-voir">Voir les stocks</button><button type="button" class="btn stk-oubli">J'ai oublié quelque chose</button><button type="button" class="btn stk-neuf">Nouvel inventaire</button></div></div>`;
    c.querySelector('.stk-voir').addEventListener('click', () => { etat.onglet = 'stocks'; etat.choisi = true; dessiner(); });
    c.querySelector('.stk-oubli').addEventListener('click', () => { B.fini = null; brouillon.garder(CLE_INV); dessiner(); });
    c.querySelector('.stk-neuf').addEventListener('click', () => { brouillon.neuf(CLE_INV, true); dessiner(); });
  }
  async function photo(zone, opts) {
    if (typeof ctx.photoEtape === 'function') {
      try { return (await ctx.photoEtape(zone, Object.assign({envoyer: false}, opts))) || {}; } catch (e) { return {photo: null, raison: 'erreur appareil : ' + e.message}; }   // le module garde la photo
    }
    zone.innerHTML = '<div class="alert i">Photo pas disponible sur cette version de l\'appli.</div>';
    return {photo: null, raison: 'photo indisponible (appli)'};
  }

  /* --- 3. Silos couloirs --- */
  function vueCouloirs(c) {
    const E = etat.E, kev = estKevin(ctx);
    c.innerHTML = (E.report || []).map(t => {   // S4 : ce qui restera à la prochaine récolte
      const nom = (/^[aeiouyhéè]/i.test(t.type) ? 'd\'' : 'de ') + t.type, rec = t.prochaineRecolte ? dateFr(t.prochaineRecolte) + ' ' + t.prochaineRecolte.slice(0, 4) : 'date de récolte à régler';
      let txt;
      if (t.restantTms === null) txt = 'pas calculable : silos à renseigner par Kevin dans Réglages';
      else if (t.reportTms === null) txt = `${tms(t.restantTms)} en stock ; consommation ou date de récolte inconnue`;
      else if (t.reportTms < 0) txt = `il manquera environ <b>${tms(-t.reportTms)}</b> avant la récolte du ${esc(rec)} (vide vers le ${esc(dateFr(t.videLe))})`;
      else txt = `il restera environ <b>${tms(t.reportTms)}</b> à la récolte du ${esc(rec)}`;
      const det = t.reportTms === null ? '' : ` <span class="stk-petit">(${tms(t.restantTms)} en stock − ${fr(t.consoJourTms, 1)} t MS/j × ${fr(t.joursAvantRecolte)} j)</span>`;
      return `<div class="alert ${t.reportTms !== null && t.reportTms < 0 ? 'b' : t.alerte ? 'w' : 'o'} stk-report"><b>Stock de report ${esc(nom)}</b> : ${txt}.${det}${t.complet || t.restantTms === null ? '' : ' Un silo n\'est pas compté (à renseigner dans Réglages).'}</div>`;
    }).join('')
      + E.couloirs.map(k => {
        const ec = k.ecartPct !== null && k.ecartPct !== undefined;
        const trop = ec && k.ecartPct > (E.reglages ? E.reglages.ecart_couloir_pct : 20);
        return `<div class="card stk-couloir ${trop ? 'a_faire' : ''}" data-id="${esc(k.id)}"><div class="stk-tete"><div><b>${esc(k.nom)}</b><div class="mut stk-petit">${esc([k.lieu, k.codes.join(', ')].filter(Boolean).join(' · '))}${k.ms_pct ? ' · MS ' + fr(k.ms_pct, 1) + ' %' : ''}</div></div>
          <div class="stk-gros">${k.restantTms !== null ? tms(k.restantTms) : '—'}</div></div>
          <div class="kv stk-kv"><span>Mesuré (relevé)</span><b>${k.calc1 !== null ? tms(k.calc1) : k.releve ? fr(k.releve.longueurRestante, 1) + ' m' : k.ferme ? 'fermé' : 'pas de relevé'}</b>
          <span>Récolté – distribué</span><b>${k.calc2 !== null ? tms(k.calc2) : 'à saisir'}</b>
          ${ec ? `<span>Écart au relevé</span><b class="${trop ? 'stk-rouge' : ''}">${fr(k.ecartPct, 0)} %</b>` : ''}
          <span>Reste</span><b>${k.joursRestants !== null ? fr(k.joursRestants) + ' jours (' + fr(k.mois, 1) + ' mois)' : '—'}</b>
          ${k.depuisAnalyseTms !== undefined ? `<span>Depuis l'analyse</span><b>${tms(k.depuisAnalyseTms)}</b>` : ''}</div>
          ${k.aRecompter ? `<div class="alert w stk-petit"><b>À recompter</b> : ${esc(k.aRecompter)}.</div>` : ''}${attente(k)}
          ${k.releve ? `<div class="mut stk-petit">Relevé ${esc(dateFr(k.releve.date))} : ${fr(k.releve.longueurRestante, 1)} m restants${k.releve.hauteurFront ? ', front de ' + fr(k.releve.hauteurFront, 1) + ' m' : ''}${k.releve.par ? ' par ' + esc(k.releve.par) : ''}${k.releve.photo ? '' : ' · sans photo'}</div>${k.releve.manque && k.releve.manque.length && k.releve.tMs === null ? `<div class="alert i stk-petit">Pour avoir les tonnes, il manque : ${esc(k.releve.manque.join(', '))}.</div>` : ''}` : ''}
          ${!k.recoltePesee && k.recolteTms !== null && kev ? `<div class="mut stk-petit">Récolte estimée : ${tms(k.recolteTms)} (capacité de conception, densité ${k.densite ? fr(k.densite) + ' kg MS/m³' : 'inconnue'} ; rien de pesé en 2026).</div>` : ''}
          ${k.manque && k.manque.length && !k.ferme ? `<div class="alert i stk-petit">À saisir par Kevin dans Réglages : ${esc(k.manque.join(', '))}.</div>` : ''}
          ${k.ferme ? `<div class="mut stk-petit">${k.compterReport ? 'Silo fermé : compté dans le stock de report avec sa récolte estimée.' : 'Pas compté dans le stock de report tant que Kevin n\'a pas confirmé l\'ensilage (Réglages).'}</div>` : ''}
          ${k.largeur_m && k.densite && !k.ferme ? `<button class="btn p stk-go" type="button">${k.releveSemaine ? 'Refaire le relevé du front' : 'Relever le front du silo'}</button>` : ''}<div class="stk-zone"></div></div>`;
      }).join('');
    c.querySelectorAll('.stk-go').forEach(b => b.addEventListener('click', () => { const carte = b.closest('[data-id]'); b.classList.add('hide'); formCouloir(carte, E.couloirs.find(x => x.id === carte.dataset.id)); }));
  }
  async function formCouloir(carte, k) {
    const z = carte.querySelector('.stk-zone');
    z.innerHTML = '<div class="stk-photo"></div><div class="stk-saisie hide"></div>';
    const p = await photo(z.querySelector('.stk-photo'), {cle: 'stocks_front_' + k.id, titre: 'Photo du front – ' + k.nom, aide: 'Photo du front d\'attaque avec le trait sur le mur.',
      exemples: 'stocks_front_silo', obligatoire: await reglage(ctx, 'stocks.photo_releve', 'presque'), lireChiffre: false});
    const sa = z.querySelector('.stk-saisie'); sa.classList.remove('hide');
    sa.innerHTML = `<label>Longueur de silo qui reste (m)</label><input class="champ stk-l" inputmode="decimal" placeholder="m">
      <label>Hauteur du front (m)</label><input class="champ stk-h" inputmode="decimal" placeholder="${k.hauteur_m ? String(k.hauteur_m).replace('.', ',') : 'm'}">
      <div class="mut stk-petit">${k.hauteur_m ? 'Si tu ne mesures pas la hauteur, on prend ' + fr(k.hauteur_m, 1) + ' m.' : 'Hauteur obligatoire : mesure-la au front.'}</div>
      <div class="btns"><button type="button" class="btn ok stk-ok">Enregistrer</button></div><div class="stk-res"></div>`;
    sa.querySelector('.stk-ok').addEventListener('click', async () => {
      const l = ctx.num(sa.querySelector('.stk-l').value), hs = sa.querySelector('.stk-h').value.trim(), h = hs === '' ? null : ctx.num(hs);
      const res = sa.querySelector('.stk-res');
      if (l === null || l < 0 || l > 200) { res.innerHTML = '<div class="alert b">Longueur restante : un nombre de mètres (0 si le silo est fini).</div>'; return; }
      if (hs === '' && !k.hauteur_m) { res.innerHTML = '<div class="alert b">Mesure la hauteur du front (m).</div>'; return; }
      if (hs !== '' && (h === null || h <= 0 || h > 8)) { res.innerHTML = '<div class="alert b">Hauteur : un nombre de mètres entre 0 et 8.</div>'; return; }
      sa.querySelector('.stk-ok').disabled = true;
      try {
        const r = await ecrire(ctx, 'couloir', {id: k.id, longueurRestante: l, hauteurFront: h, photo: photoAEnvoyer(p.photo), raison: p.raison || '', choixExemple: p.choixExemple || null});
        if (enAttente(r)) { res.innerHTML = '<div class="alert w">Gardé sur le téléphone. Envoi dès que le réseau revient.</div>'; return; }
        etat.E = r;
        const n = r.couloirs.find(x => x.id === k.id);
        msg(n && n.ecartPct > (r.reglages ? r.reglages.ecart_couloir_pct : 20) ? 'w' : 'o', `${k.nom} : relevé enregistré.` + (n && n.ecartPct !== null && n.ecartPct !== undefined ? ` Écart avec « récolté – distribué » : ${fr(n.ecartPct, 0)} %.` : ''));
        dessiner();
      } catch (e) { res.innerHTML = `<div class="alert b">${esc(e.message)}</div>`; sa.querySelector('.stk-ok').disabled = false; }
    });
  }

  /* --- 4. Bons de livraison --- */
  function vueBons(c) {
    const E = etat.E;
    const st = {conforme: ['o', 'Conforme'], ecart: ['w', 'Écart'], inconnue: ['i', 'Pas encore connue']};
    c.innerHTML = `<div class="card"><p>Tu as trouvé un bon de livraison ? Prends-le en photo : l'appli lit la quantité et la compare à la livraison connue.</p>
      <button type="button" class="btn p stk-nouveau">J'ai trouvé un bon</button><div class="stk-zone"></div></div>
      <div class="card"><h3>Bons photographiés</h3>${(E.bons || []).map(b => {
        const s = st[(b.comparaison || {}).statut] || st.inconnue, cp = b.comparaison || {};
        return `<div class="stk-bon"><div class="stk-tete"><span><b>${esc(b.nom || b.code)}</b><br><span class="mut stk-petit">${esc(dateFr(b.date))}${b.nBon ? ' · bon ' + esc(b.nBon) : ''}${b.par ? ' · ' + esc(b.par) : ''}</span></span><span class="badge ${s[0]}">${s[1]}</span></div>
          <div class="stk-petit">Sur le bon : <b>${kg(b.kg)}</b>${cp.livraison ? ` · connu : ${kg(cp.livraison.kg)} le ${esc(dateFr(cp.livraison.date))}${cp.ecartPct !== null ? ' (' + pct(cp.ecartPct) + ')' : ''}` : ''}</div></div>`;
      }).join('') || '<p class="mut">Aucun bon photographié.</p>'}</div>`;
    c.querySelector('.stk-nouveau').addEventListener('click', e => { e.target.classList.add('hide'); formBon(c.querySelector('.stk-zone')); });
  }
  async function formBon(z) {
    const E = etat.E;
    z.innerHTML = '<div class="stk-photo"></div><div class="stk-saisie hide"></div>';
    const p = await photo(z.querySelector('.stk-photo'), {cle: 'stocks_bon', titre: 'Photo du bon de livraison', aide: 'Tout le bon, à plat, bien lisible : produit, quantité, date.',
      exemples: 'bons_livraison', obligatoire: await reglage(ctx, 'stocks.photo_bon', 'presque'), lireChiffre: true});
    const ch = chiffrePhoto(p.chiffreLu), lu = ch.nombre !== null && ch.lu === ch.nombre;
    const sa = z.querySelector('.stk-saisie'); sa.classList.remove('hide');
    const choix = E.silos.map(s => [s.id, s.nom]).concat([['autre', 'Autre aliment']]);
    let unite = 'kg';
    sa.innerHTML = `<label>Aliment livré</label><select class="champ stk-prod"><option value="">Choisis…</option>${choix.map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join('')}</select>
      <input class="champ stk-autre hide" placeholder="Nom de l'aliment sur le bon" autocomplete="off">
      <label>Date du bon</label><input class="champ stk-date" type="date" value="${esc(E.aujourdhui || isoLocal())}">
      <div class="stk-bon-camion"></div>
      <label>Quantité livrée</label><input class="champ stk-q" inputmode="decimal" autocomplete="off" value="${ch.nombre !== null ? esc(String(ch.nombre).replace('.', ',')) : ''}" placeholder="0">
      ${lu ? '<div class="mut stk-petit">Chiffre lu sur la photo : vérifie-le.</div>' : ''}
      <div class="chips stk-unites"><button type="button" class="chip" data-u="kg" aria-pressed="true">kg</button><button type="button" class="chip" data-u="t" aria-pressed="false">tonnes</button></div>
      <label>N° du bon (si tu le vois)</label><input class="champ stk-n" autocomplete="off">
      <div class="btns"><button type="button" class="btn ok stk-ok">Enregistrer et comparer</button></div><div class="stk-res"></div>`;
    const sel = sa.querySelector('.stk-prod'), zc = sa.querySelector('.stk-bon-camion'), dt = sa.querySelector('.stk-date');
    /* seulement si l'aliment a été compté et que l'appli ne peut pas savoir : bon du jour du comptage, ou date laissée à aujourd'hui */
    let camion = null;
    const demander = () => {
      const s = E.silos.find(x => x.id === sel.value), dc = s && s.dernierCompte, d = dt.value, utile = dc && s.conso !== 'robot' && d >= dc.date && (d === dc.date || d === (E.aujourdhui || isoLocal())), com = utile ? dc.date + ' ' + (dc.heure || '') : '';
      if (!utile) { camion = null; zc.innerHTML = ''; return; }
      if (camion && camion.comptage === com && camion.id === s.id) return;
      camion = {id: s.id, comptage: com, reponse: ''};
      zc.innerHTML = `<label>${esc(phraseCamion(dc))}</label><div class="mut stk-petit">${esc(quandCompte(dc))}.</div><div class="chips"><button type="button" class="chip" data-rc="oui" aria-pressed="false">Oui</button><button type="button" class="chip" data-rc="non" aria-pressed="false">Non</button></div>`;
    };
    sel.addEventListener('change', demander); dt.addEventListener('input', demander);
    zc.addEventListener('click', e => { const b = e.target.closest('[data-rc]'); if (!b) return; camion.reponse = b.dataset.rc; zc.querySelectorAll('[data-rc]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
    sel.addEventListener('change', () => sa.querySelector('.stk-autre').classList.toggle('hide', sel.value !== 'autre'));
    const u = sa.querySelector('.stk-unites');
    u.addEventListener('click', e => { const b = e.target.closest('[data-u]'); if (!b) return; unite = b.dataset.u; u.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b)); });
    sa.querySelector('.stk-ok').addEventListener('click', async () => {
      const res = sa.querySelector('.stk-res'), q = ctx.num(sa.querySelector('.stk-q').value), date = sa.querySelector('.stk-date').value;
      if (!sel.value) { res.innerHTML = '<div class="alert b">Choisis l\'aliment livré.</div>'; return; }
      if (q === null || q <= 0) { res.innerHTML = '<div class="alert b">Tape la quantité écrite sur le bon.</div>'; return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { res.innerHTML = '<div class="alert b">Choisis la date du bon.</div>'; return; }
      const kgv = unite === 't' ? q * 1000 : q;
      if (kgv > 40000) { res.innerHTML = '<div class="alert b">Plus de 40 t : vérifie l\'unité (kg ou tonnes).</div>'; return; }
      sa.querySelector('.stk-ok').disabled = true;
      try {
        const r = await ecrire(ctx, 'bon', {dejaCompte: camion && camion.reponse ? {reponse: camion.reponse, comptage: camion.comptage} : null, id: sel.value, autre: sa.querySelector('.stk-autre').value.trim().slice(0, 80), date, valeur: q, unite, kg: Math.round(kgv),
          nBon: sa.querySelector('.stk-n').value.trim().slice(0, 40), photo: photoAEnvoyer(p.photo), raison: p.raison || '', choixExemple: p.choixExemple || null, chiffreLu: ch.lu});
        if (enAttente(r)) { res.innerHTML = '<div class="alert w">Gardé sur le téléphone. Envoi et comparaison dès que le réseau revient.</div>'; return; }
        etat.E = r;
        const cp = (r.bon && r.bon.comparaison) || {};
        if (cp.statut === 'conforme') msg('o', `Bon enregistré : ${kg(kgv)}, conforme à la livraison connue du ${dateFr(cp.livraison.date)}. Merci.`);
        else if (cp.statut === 'ecart') msg('w', `Bon enregistré : ${kg(kgv)}, mais la livraison connue du ${dateFr(cp.livraison.date)} fait ${kg(cp.livraison.kg)} (${pct(cp.ecartPct)}). Kevin est prévenu.`);
        else msg('i', `Bon enregistré : ${kg(kgv)}. ${cp.texte || 'Livraison pas encore connue.'}`);
        if (cp.statut === 'ecart' && ctx.messages) { try { ctx.messages.envoyer({a: 'kevin', texte: `Bon de livraison : ${r.bon.nom} ${fr(Math.round(kgv))} kg sur le bon, ${fr(Math.round(cp.livraison.kg))} kg connus (${pct(cp.ecartPct)}).`, lien: 'stocks'}); } catch (e) {} }
        dessiner();
      } catch (e) { res.innerHTML = `<div class="alert b">${esc(e.message)}</div>`; sa.querySelector('.stk-ok').disabled = false; }
    });
  }

  /* --- 5. Réglages (Kevin) --- */
  const CHAMPS_COULOIR = [['ouverture', 'Ouvert le', 'date'], ['longueur_m', 'Longueur (m)'], ['largeur_m', 'Largeur (m)'], ['hauteur_m', 'Hauteur (m)'], ['densite_kg_ms_m3', 'Densité (kg MS/m³)'],
    ['ms_pct', 'MS (%)'], ['recolte_t_ms', 'Récolte pesée (t MS)'], ['recolte_estimee_t_ms', 'Récolte estimée (t MS)'], ['analyse_date', 'Dernière analyse', 'date']];
  function vueReglages(c) {
    const R = etat.E.reglages || stocksFusionner_({});
    const champ = (k, t, u) => `<label class="stk-reg"><span>${esc(t)}</span><input class="champ" inputmode="decimal" data-k="${k}" value="${esc(String(R[k] ?? STOCKS_DEFAUTS[k]).replace('.', ','))}"><small>${esc(u)}</small></label>`;
    const champsCouloir = (k, i) => `<div class="stk-regsilo${k.saisie_kevin ? ' stk-a-saisir' : ''}" data-c="${i}"><b>${esc(k.nom)}</b>
        <div class="stk-reg3">${CHAMPS_COULOIR.map(([f, t, ty]) => `<label>${esc(t)}<input class="champ" ${ty === 'date' ? 'type="date"' : 'inputmode="decimal"'} data-f="${f}" placeholder="à saisir" value="${esc(k[f] === null || k[f] === undefined ? '' : String(k[f]).replace(ty === 'date' ? '' : '.', ty === 'date' ? '' : ','))}"></label>`).join('')}</div></div>`;
    const couloirs = (R.couloirs || []).map((k, i) => [k, i]);
    const fournisseurs = Object.keys(R.delais_fournisseurs || {});
    const recDate = f => { const d = stocksProchaineRecolte_((R.recoltes || {})[f], etat.E.aujourdhui || isoLocal()); return d || ''; };
    c.innerHTML = `<div class="card stk-a-saisir"><h3>À saisir par toi : silos couloirs n°2 et n°3</h3>
        <p class="mut stk-petit">Mesure-les et écris dimensions et date d'ouverture. Cases vides tant que ce n'est pas fait : le calcul de ces silos attend.</p>
        ${couloirs.filter(([k]) => k.saisie_kevin).map(([k, i]) => champsCouloir(k, i)).join('') || '<p class="mut">Rien à saisir.</p>'}</div>
      <div class="card"><h3>Stock de report</h3><p class="mut stk-petit">Ce qui restera dans les silos le jour de la prochaine récolte, au rythme actuel.</p>
        ${Object.keys(R.recoltes || {}).map(f => `<label class="stk-reg"><span>Prochaine récolte : ${esc(f)}</span><input class="champ" type="date" data-recolte="${esc(f)}" value="${esc(recDate(f))}"><small>chaque année</small></label>`).join('')}
        ${champ('report_min_t_ms', 'Alerte si le report passe sous', 't MS')}</div>
      <div class="card"><h3>Délais de livraison par fournisseur</h3><p class="mut stk-petit">Un délai saisi sur un silo passe avant celui du fournisseur.</p>
        ${fournisseurs.map(f => `<label class="stk-reg"><span>${esc(f)}</span><input class="champ" inputmode="numeric" data-delai="${esc(f)}" value="${esc(String(R.delais_fournisseurs[f]))}"><small>jours</small></label>`).join('')}</div>
      <div class="card"><h3>Alertes</h3><p class="mut stk-petit">Rouge quand il reste le délai de livraison ; orange quand il reste le délai + la marge.</p>${champ('marge_jours', 'Marge (orange avant le rouge)', 'jours')}${champ('conso_jours', 'Moyenne réelle sur', 'jours')}
        <label class="stk-reg"><span>Jours restants calculés avec</span><select class="champ" data-source><option value="ration"${R.conso_source !== 'reel' ? ' selected' : ''}>la ration validée × effectif Horizon</option><option value="reel"${R.conso_source === 'reel' ? ' selected' : ''}>la moyenne des pesées</option></select><small></small></label>
        <label class="stk-reg"><span>Date écrite dans le fichier des livraisons</span><select class="champ" data-fichier><option value="inconnue"${R.fichier_date !== 'camion' ? ' selected' : ''}>pas sûre : demander pour chaque camion</option><option value="camion"${R.fichier_date === 'camion' ? ' selected' : ''}>c'est le jour du camion (vérifié)</option></select><small></small></label>
        ${champ('ecart_releve_pct', 'Relevé : écart à vérifier', '%')}${champ('ecart_bon_pct', 'Bon : écart toléré', '%')}${champ('ecart_couloir_pct', 'Silos couloirs : écart d\'alerte', '%')}${champ('analyse_t_ms', 'Analyse de fourrage toutes les', 't MS')}</div>
      <div class="card"><h3>Lots et effectifs Horizon</h3><p class="mut stk-petit">Colonnes de l'export « Effectifs par catégorie et troupeau » pour chaque lot (séparées par « ; »). À confirmer : des lots qui ont les mêmes colonnes se partagent l'effectif au prorata de la ration.</p>
        ${Object.keys(R.effectifs_lots || {}).map(l => `<label class="stk-reg"><span>${esc(l)}</span><input class="champ" data-effl="${esc(l)}" value="${esc((R.effectifs_lots[l] || []).join(' ; '))}" placeholder="effectif de la ration"><small></small></label>`).join('')}</div>
      <div class="card"><h3>Silos d'aliment</h3>${(R.silos || []).map((s, i) => `<div class="stk-regsilo" data-i="${i}"><b>${esc(s.nom)}</b>
        <div class="stk-reg3"><label>Capacité (kg)<input class="champ" inputmode="numeric" data-f="capacite_kg" value="${s.capacite_kg ?? ''}" placeholder="à saisir"></label>
        <label>Fournisseur<input class="champ" data-f="fournisseur" list="stkFournisseurs" value="${esc(s.fournisseur || '')}" placeholder="à saisir"></label>
        <label>Délai propre au silo (j)<input class="champ" inputmode="numeric" data-f="delai_livraison_j" value="${s.delai_livraison_j ?? ''}" placeholder="${s.fournisseur && R.delais_fournisseurs[s.fournisseur] !== undefined ? 'fournisseur : ' + R.delais_fournisseurs[s.fournisseur] + ' j' : 'à saisir'}"></label>
        <label>Codes ferme<input class="champ" data-f="codes" value="${esc((s.codes || []).join(', '))}"></label>
        <label>Se compte en<select class="champ" data-f="mesure">${[['choix', 'au choix'], ['kg', 'kg'], ['t', 'tonnes'], ['pct', '% plein'], ['sacs', 'sacs'], ['bigbags', 'big bags'], ['bottes', 'bottes']].map(([k, t]) => `<option value="${k}"${k === (s.mesure || 'kg') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        ${[['sacs', 'poids_sac_kg', 'Poids d\'un sac (kg)'], ['bigbags', 'poids_bigbag_kg', 'Poids d\'un big bag (kg)'], ['bottes', 'poids_botte_kg', 'Poids d\'une botte (kg)']].map(([m, f, t]) => `<label class="stk-poids${s.mesure === m || s.mesure === 'choix' ? '' : ' hide'}" data-m="${m}">${t}<input class="champ" inputmode="decimal" data-f="${f}" value="${s[f] ? esc(String(s[f]).replace('.', ',')) : ''}" placeholder="à peser"></label>`).join('')}</div></div>`).join('')}
        <datalist id="stkFournisseurs">${fournisseurs.map(f => `<option value="${esc(f)}">`).join('')}</datalist></div>
      <div class="card"><h3>Autres silos couloirs</h3><p class="mut stk-petit">Valeurs du Sheet « Silos couloirs – v1 ». Case vide = à saisir. Rien n'a été pesé en 2026 : la récolte estimée vient de la capacité de conception. Un tonnage pesé (t MS) la remplace.</p>
        ${couloirs.filter(([k]) => !k.saisie_kevin).map(([k, i]) => champsCouloir(k, i)).join('')}</div>
      <div class="btns"><button type="button" class="btn ok stk-sauver">Enregistrer les réglages</button></div>`;
    c.querySelectorAll('[data-f="mesure"]').forEach(i => i.addEventListener('change', () => i.closest('[data-i]').querySelectorAll('.stk-poids').forEach(x => x.classList.toggle('hide', i.value !== 'choix' && i.value !== x.dataset.m))));
    c.querySelector('.stk-sauver').addEventListener('click', async () => {
      const N = JSON.parse(JSON.stringify(R)), err = [];
      c.querySelectorAll('[data-k]').forEach(i => { const v = ctx.num(i.value); if (v === null || (v < 0 && i.dataset.k !== 'report_min_t_ms')) err.push(i.closest('label').querySelector('span').textContent); else N[i.dataset.k] = v; });
      c.querySelectorAll('[data-delai]').forEach(i => { const v = ctx.num(i.value); if (v === null || v < 0 || v > 60) err.push('délai ' + i.dataset.delai); else N.delais_fournisseurs[i.dataset.delai] = v; });
      const so = c.querySelector('[data-source]'); if (so) N.conso_source = so.value;
      const fd = c.querySelector('[data-fichier]'); if (fd) N.fichier_date = fd.value;
      N.effectifs_lots = N.effectifs_lots || {};
      c.querySelectorAll('[data-effl]').forEach(i => { N.effectifs_lots[i.dataset.effl] = i.value.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean); });
      c.querySelectorAll('[data-recolte]').forEach(i => { const v = i.value.trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(v)) N.recoltes[i.dataset.recolte] = v.slice(5); else err.push('récolte ' + i.dataset.recolte); });
      c.querySelectorAll('[data-i]').forEach(d => { const s = N.silos[+d.dataset.i];
        d.querySelectorAll('[data-f]').forEach(i => { const f = i.dataset.f, v = i.value.trim();
          if (f === 'codes') s.codes = v.split(/[\s,;]+/).filter(Boolean).map(x => x.toUpperCase());
          else if (f === 'fournisseur' || f === 'mesure') s[f] = v;
          else if (/^poids_/.test(f)) { const n = v === '' ? null : ctx.num(v), mx = {poids_sac_kg: 100, poids_bigbag_kg: 3000, poids_botte_kg: 2000}[f]; if (v !== '' && !(n > 0 && n <= mx)) err.push(s.nom + ' : poids impossible'); else s[f] = n; }
          else s[f] = v === '' ? null : ctx.num(v); }); });
      c.querySelectorAll('[data-c]').forEach(d => { const k = N.couloirs[+d.dataset.c];
        d.querySelectorAll('[data-f]').forEach(i => { const f = i.dataset.f, v = i.value.trim(); k[f] = v === '' ? null : (i.type === 'date' ? v : ctx.num(v)); });
        if (k.saisie_kevin && k.longueur_m !== null && k.largeur_m !== null && (k.longueur_m > 300 || k.largeur_m > 60)) err.push(k.nom + ' : dimensions impossibles'); });
      if (err.length) { msg('b', 'À corriger : ' + err.join(', ') + '.'); return; }
      try { const r = await ecrire(ctx, 'reglages', {reglages: N}); if (r && r.silos) { etat.E = r; msg('o', 'Réglages enregistrés. Les calculs sont refaits.'); dessiner(); } else msg('w', 'Réglages gardés sur le téléphone, envoi dès que le réseau revient.'); }
      catch (e) { msg('b', e.message); }
    });
  }

  VUE = {maj() { if (!el.isConnected) { VUE = null; return; } if (etat.onglet !== 'inventaire' || !etat.E) return; brouillon.lire(CLE_INV).fini ? dessiner() : majInventaire(); },
    recu(E) { if (!el.isConnected) { VUE = null; return; } etat.E = E; onglets(); if (etat.onglet === 'stocks') dessiner(); }};
  /* un formulaire est ouvert (bon, front du silo, réglages) : une réponse du serveur ne doit pas l'effacer */
  const occupe = () => !!etat.touche || !!el.querySelector('.stk-zone:not(:empty)');
  /* page rouverte : l'état vrai de chaque envoi se lit dans la file du téléphone */
  (async () => {
    if (typeof ctx.saisiesGardees !== 'function') return;
    let F; try { F = await ctx.saisiesGardees(); } catch (e) { return; }
    const B = brouillon.lire(CLE_INV), voir = (p, k) => {
      const x = p[k]; if (!x) return; const f = F.find(y => y._id === x._id);
      if (f) { x.etat = f.refus ? 'refuse' : 'garde'; x.msg = f.refus || ''; }
      else if (x.etat === 'envoi') { if (!OUVERTS.has(x._id)) p[k] = null; }   // page fermée avant d'être gardé : à cocher encore
      else if (x.etat === 'garde') x.etat = 'parti';
      else if (x.etat === 'refuse') p[k] = null;
    };
    Object.keys(B.lignes).forEach(k => voir(B.lignes[k], 'env')); voir(B, 'fini');
    brouillon.garder(CLE_INV); if (VUE) VUE.maj();
  })();
  dessiner();
  charger(ctx).then(r => { if (r && r.silos) { etat.E = r; if (!etat.choisi && !demande && !invCommence()) etat.onglet = ongletDe(r); if (occupe()) onglets(); else dessiner(); } else if (!etat.E) msg('b', 'Stocks pas disponibles pour l\'instant.'); })
    .catch(e => {
      if (!etat.E && !(e && e.reponse)) {   // pas de réseau et rien de gardé : la liste de base suffit pour compter
        const R = stocksFusionner_({}); etat.E = Object.assign(stocksCalculer_({}, R, isoLocal()), {alertes: [], reglages: R, sansReseau: true}); etat.onglet = 'inventaire';
        dessiner(); msg('w', 'Pas de réseau : tu peux compter. Les stocks calculés viendront avec le réseau.'); return;
      }
      if (!etat.E) $('.stk-corps').innerHTML = ''; msg(etat.E ? 'w' : 'b', (etat.E ? 'Pas de réseau : derniers chiffres gardés sur le téléphone. ' : '') + e.message);
    });
}

/* ---------- tuile d'accueil ---------- */
function tuile(ctx) {
  const E = cache.lire(ctx), merc = estMercredi(E), kev = estKevin(ctx);
  if (!E || (!E.demo && E.aujourdhui !== isoLocal())) charger(ctx).catch(() => {});
  if (!E) return {titre: 'Stocks', sous: merc ? 'Inventaire du mercredi à faire' : 'Silos et livraisons', etat: merc ? 'a_faire' : 'ok', badge: ''};
  if (merc && E.releveAFaire) return {titre: 'Relevé des stocks', sous: E.releveAFaire + ' aliment(s) à compter', etat: 'a_faire', badge: String(E.releveAFaire)};
  const al = (E.alertes || []).filter(a => a.niveau !== 'info' && (kev || a.type !== 'commande'));
  if (al.length) return {titre: 'Stocks', sous: al[0].texte, etat: 'alerte', badge: String(al.length)};
  const inconnus = (E.silos || []).filter(s => !s.dernierCompte && !s.dernierReleve).length;   // jamais compté : on ne dit pas « rien à commander »
  if (inconnus === (E.silos || []).length) return {titre: 'Stocks', sous: 'Aucun inventaire encore', etat: 'a_faire', badge: ''};
  return {titre: 'Stocks', sous: inconnus ? inconnus + ' aliment(s) jamais compté(s)' : 'Rien à commander', etat: 'ok', badge: ''};
}

/* ---------- v0.5 : alertes pour « Ma journée » (socle) ----------
   Promise [{id, module, niveau: 'rouge'|'orange'|'jaune', titre, texte, lien}] ; jamais de prix.
   Kevin : commandes (rouge = commander tout de suite, orange = avant la date), relevés à vérifier, report de fourrage.
   Tout le monde (rôles du module) : relevé du mercredi à faire (jaune), pas fait la veille ou avant (orange, Kevin). */
async function alertes(ctx) {
  let E = cache.lire(ctx);
  if (!E || (!E.demo && E.aujourdhui !== isoLocal())) { try { const r = await charger(ctx); if (r && r.silos) E = r; } catch (e) { /* hors réseau : dernier état gardé */ } }
  if (!E || !E.silos) return [];
  const kev = estKevin(ctx), out = [], merc = estMercredi(E);
  const NIV = {urgent: 'rouge', attention: 'orange', info: 'jaune'}, TITRE = {commande: 'Commande d\'aliment', camion: 'Camion à confirmer', releve: 'Stock à vérifier', couloir: 'Silo couloir', report: 'Stock de fourrage', analyse: 'Analyse de fourrage', livraison: 'Livraisons', prevision: 'Prévision des stocks'};
  if (kev) (E.alertes || []).forEach(a => out.push({id: 'stocks-' + a.id, module: 'stocks', niveau: NIV[a.niveau] || 'jaune', titre: TITRE[a.type] || 'Stocks', texte: a.texte, lien: 'stocks'}));
  if (E.releveAFaire) {
    if (merc) out.push({id: 'stocks-releve-' + E.mercredi, module: 'stocks', niveau: 'jaune', titre: 'Relevé des stocks', texte: E.releveAFaire + ' aliment(s) à compter.', lien: 'stocks?onglet=inventaire'});
    else if (kev) out.push({id: 'stocks-releve-retard-' + E.mercredi, module: 'stocks', niveau: 'orange', titre: 'Relevé des stocks', texte: 'Relevé du mercredi ' + E.mercredi.slice(8, 10) + '/' + E.mercredi.slice(5, 7) + ' pas fini : ' + E.releveAFaire + ' aliment(s).', lien: 'stocks?onglet=inventaire'});
  }
  const ordre = {rouge: 0, orange: 1, jaune: 2};
  return out.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]);
}

/* ---------- mode démo : données réalistes, calculées par le même moteur ---------- */
const DEMO = (() => {
  let S = null;
  const NOMS = {A027: 'Dual Soy', A123: 'ZeoBooster', A016: 'Mélange orge / maïs', A083: 'Minéral VTLC 1800', A115: 'Cartalim génisse', A135: 'Kaolin', A056: 'Concentré robot VL'};
  const AUJ = '2026-12-09';   // démo figée : mercredi 09/12/2026 vers 7 h 30, premier mercredi après la mise en service
  function init() {
    const auj = AUJ, J = n => stocksJour_(auj, n);
    // consommations quotidiennes de la mélangeuse (kg brut) du 31/08 au 08/12, petites variations régulières
    const base = {A027: 760, A123: 37, A016: 205, A083: 200, A115: 150, A135: 41, A130: 4100, A127: 3900, A132: 2600};
    const cons = [];
    for (let n = -100; n <= -1; n++) Object.keys(base).forEach((c, i) => cons.push({date: J(n), code: c, kg: Math.round(base[c] * (1 + 0.04 * Math.sin(n * 1.3 + i)))}));
    // livraisons du fichier de Claude Arvorik (quantités seulement)
    const liv = [
      {date: '2026-11-27', code: 'A027', kg: 8900, bon: '46310112', fournisseur: 'Le Gouessant'}, {date: '2026-12-07', code: 'A027', kg: 8000, bon: '46310455', fournisseur: 'Le Gouessant'},
      {date: '2026-11-28', code: 'A016', kg: 3000, bon: '46310301', fournisseur: 'Le Gouessant'},
      {date: '2026-12-01', code: 'A083', kg: 2950, bon: 'V-2612-01', fournisseur: 'Vitalac'},
      {date: '2026-12-04', code: 'A115', kg: 5000, bon: '46310502', fournisseur: 'Le Gouessant'},
      {date: '2026-12-03', code: 'A056', kg: 4650, bon: '46310433', fournisseur: 'Le Gouessant'}
    ];
    // relevés des mercredis 25/11 et 02/12 (le 02/12 = stock réel, avec le biais de pesée de chaque aliment)
    const m0 = '2026-11-25', m1 = '2026-12-02', releves = [];
    [['silo8', 1500, 1.0, 'Matteo'], ['silo9v2', 1150, 1.0, 'Matteo'], ['silo_prepa', 400, 1.0, 'Alexis'], ['silo_atelier', 1500, 1.06, 'Alexis'],
     ['silo_genisses', 3900, 1.0, 'Kerian'], ['kaolin', 1200, 1.0, 'Kerian']].forEach(([id, kg0, biais, par]) => {
      const s = STOCKS_DEFAUTS.silos.find(x => x.id === id), pas = 10;
      let k = kg0;
      liv.forEach(l => { if (s.codes.includes(l.code) && l.date >= m0 && l.date < m1) k += l.kg; });
      cons.forEach(c => { if (s.codes.includes(c.code) && c.date >= m0 && c.date < m1) k -= c.kg * biais; });
      releves.push({id, date: m0, heure: '07:35', kg: kg0, par, photo: true});
      releves.push({id, date: m1, heure: '07:45', kg: Math.round(k / pas) * pas, par, photo: id !== 'silo_atelier', raison: id === 'silo_atelier' ? 'appareil en panne' : ''});
    });
    releves.push({id: 'robots', date: m1, heure: '07:50', kg: 2800, par: 'Matteo', photo: true});
    const rc = [{id: 'silo4', date: m1, heure: '08:10', longueurRestante: 26, hauteurFront: 3.2, par: 'Alexis', photo: true}];
    /* v0.5 : ration validée de démo (kg brut par jour et par lot, FICTIFS) et effectifs Horizon de démo (inventés) */
    const ration = {date: '2026-12-08', source: 'ration validée par Kevin le 08/12 (démo)', lots: {
      VL_BREHAND: {animaux: 200, aliments: {A027: 640, A123: 34, A083: 150, A135: 40, A130: 3900, A127: 3700}},
      PREPA: {animaux: 18, aliments: {A016: 90, A083: 12}}, TAR_MAGUELO: {animaux: 22, aliments: {A016: 100, A083: 14, A132: 900}},
      GEN_HANGAR: {animaux: 120, aliments: {A115: 150, A083: 20, A132: 1600}}, GEN_PLEMY: {animaux: 60, aliments: {A083: 6}}}};
    const eff = {date: '2026-12-08', source: 'Horizon, effectifs du 08/12 (démo)', valeurs: {'Bréhand – Vache en lait': 212, 'Bréhand – Tarie': 40, 'Bréhand – Génisse': 175, 'Plémy – Génisse': 0, 'Plessala – Vache en lait': 25}};
    S = {auj, liv, cons, rel: releves, rc, ration, eff, bons: [{date: '2026-12-07', id: 'silo8', code: 'A027', kg: 8000, nBon: '46310455', par: 'Matteo', heure: '14:05'}],
         R: (() => { const R = JSON.parse(JSON.stringify(STOCKS_DEFAUTS));   // démo seulement : réglages supposés saisis par Kevin
           R.couloirs.find(c => c.id === 'silo4').ouverture = '2026-10-26'; R.fichier_date = 'camion'; return R; })(),
         camions: [], envoyees: {}};
  }
  const st = () => { if (!S) init(); return S; };
  const heure = () => new Date().toTimeString().slice(0, 5);
  function codesDe(id) { const s = st().R.silos.find(x => x.id === id); return s ? s.codes : []; }
  function etat() {
    const s = st(), E = stocksCalculer_({livraisons: s.liv, consommations: s.cons, releves: s.rel, relevesCouloirs: s.rc, bons: s.bons, camions: s.camions, prevision: stocksPrevoir_(s.ration, s.eff, s.R)}, s.R, s.auj);
    E.maj = dateFr(s.auj) + ' 07:30 (démo)';
    E.livraisonsFichier = {nom: stocksJour_(s.auj, -1) + " – Livraisons d'aliments (quantités) – v1", maj: 'déposé le 08/12 à 21 h (démo ; ouverture du silo 4 supposée saisie)'};
    E.livraisonsRecentes = s.liv.filter(l => l.date >= stocksJour_(s.auj, -7)).sort((a, b) => a.date < b.date ? 1 : -1).map(l => Object.assign({nom: NOMS[l.code] || l.code}, l));
    E.bons = s.bons.slice().reverse().map(b => Object.assign({nom: b.autre || NOMS[b.code] || (s.R.silos.find(x => x.id === b.id) || {}).nom || b.id}, b, {comparaison: b.id === 'autre' ? {statut: 'inconnue', texte: 'Aliment hors liste : Kevin regardera.'} : stocksComparerBon_(b, s.liv, codesDe(b.id), s.R)}));
    E.alertes.forEach(a => { a.nouvelle = !s.envoyees[a.id]; s.envoyees[a.id] = true; });
    E.reglages = stocksFusionner_(s.R); E.demo = true;
    return E;
  }
  return {
    etat: () => etat(),
    releve: d => { const s = st(); s.rel.push({id: d.id, date: s.auj, heure: heure(), kg: Number(d.kg), par: 'démo', photo: !!d.photo, raison: d.raison || ''}); return etat(); },
    couloir: d => { const s = st(); s.rc.push({id: d.id, date: s.auj, heure: heure(), longueurRestante: Number(d.longueurRestante), hauteurFront: d.hauteurFront, par: 'démo', photo: !!d.photo, raison: d.raison || ''}); return etat(); },
    inventaire: d => {
      const s = st(), R = stocksFusionner_(s.R), E0 = etat(), ecarts = [], sans = [];
      (d.lignes || []).forEach(q => {
        const c = R.couloirs.find(x => x.id === q.id), a = R.silos.find(x => x.id === q.id), o = E0[c ? 'couloirs' : 'silos'].find(x => x.id === q.id);
        const e = stocksEcartInventaire_(o, Object.assign({jour: s.auj}, q)); if (e && e.gros) ecarts.push(Object.assign(e, {id: q.id, nom: o.nom}));
        if (c) { s.rc.push({id: q.id, date: s.auj, heure: heure(), longueurRestante: Number(q.valeur), hauteurFront: q.hauteur, par: 'démo', photo: !!q.photo, raison: '', jour: q.avant || {}}); return; }
        const k = stocksKg_(a, q.valeur, q.unite, q.entame); if (k === null) sans.push(q.id);
        s.rel.push({id: q.id, date: s.auj, heure: heure(), kg: k, valeur: q.valeur, unite: q.unite, entame: q.entame, par: 'démo', photo: !!q.photo, raison: '', jour: q.avant || {}});
      });
      return Object.assign(etat(), {ecarts, sans_poids: sans, inventaire: d.inventaire || ''});
    },
    bon: d => {
      const s = st(), codes = codesDe(d.id), b = {date: d.date, id: d.id, code: codes[0] || '', autre: d.autre || '', kg: Number(d.kg), nBon: d.nBon || '', par: 'démo', heure: heure(), photo: !!d.photo};
      s.bons.push(b); if (d.dejaCompte && d.dejaCompte.reponse) s.camions.push({cle: stocksCleCamion_('b', b), reponse: d.dejaCompte.reponse, comptage: d.dejaCompte.comptage, quand: '9'});
      const E = etat();
      E.bon = Object.assign({nom: b.autre || (s.R.silos.find(x => x.id === b.id) || {}).nom || 'Autre aliment'}, b, {comparaison: d.id === 'autre' ? {statut: 'inconnue', texte: 'Aliment hors liste : Kevin regardera.'} : stocksComparerBon_(b, s.liv, codes, s.R)});
      return E;
    },
    camion: d => { st().camions.push({cle: d.cle, reponse: d.reponse, comptage: d.comptage, quand: '9'}); return etat(); },
    /* « Dis ou écris » en démo : seulement les mots de l'exemple, sans Claude */
    dire: d => {
      const t = String((d && d.texte) || ''), NB = {un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12, quinze: 15, vingt: 20, trente: 30}, U = [[/m[eè]tres?/i, 'm'], [/tonnes?/i, 't'], [/sacs?/i, 'sacs'], [/kilos?|kg/i, 'kg']];
      if (/m[eé]langeu/i.test(t)) return {lignes: [], reste: t, raison: 'melangeuse', message: 'Un poids de la mélangeuse se prend en photo, pas ici. Enlève cette phrase et recommence.'};
      return {reste: '', message: '', lignes: t.split(/[,\n]/).map(x => x.trim()).filter(Boolean).map(mots => {
        const id = /silo (4|quatre)/i.test(mots) ? 'silo4' : /soja|dual/i.test(mots) ? 'silo8' : /z[eé]o/i.test(mots) ? 'silo9v2' : /orge/i.test(mots) ? 'silo_prepa' : '', deux = /silo (3|trois)/i.test(mots);
        const q = mots.replace(/silo \S+/i, '').split(/\s+/).map(w => /^\d+([.,]\d+)?$/.test(w) ? Number(w.replace(',', '.')) : NB[w.toLowerCase()]).filter(v => v !== undefined), u = (U.find(k => k[0].test(mots)) || [])[1] || '', sur = q.length === 1 && !!u;
        const o = {mots, id: id || null, nombre: sur && (id || deux) ? q[0] : null, unite: sur && (id || deux) ? u : null, entame: null, hauteur: null, etat: 'ok', coche: false, raison: '', code: ''};
        if (deux && !id) return Object.assign(o, {etat: 'a_completer', code: 'lequel', raison: 'Lequel ? Choisis dans la liste.', choix: ['plemy3', 'silo3']});
        if (!id) return Object.assign(o, {etat: 'pas_compris', code: 'aliment', raison: 'Pas compris : quel aliment ?'});
        return sur ? Object.assign(o, {coche: true}) : Object.assign(o, {etat: 'a_completer', code: 'nombre', raison: 'Combien ? Tape le nombre.'});
      })};
    },
    reglages: d => { const s = st(); if (d && d.reglages) s.R = d.reglages; return etat(); },
    _reinitialiser: () => { S = null; }
  };
})();
const demo = {};
Object.keys(DEMO).forEach(k => { demo[k] = DEMO[k]; demo['stocks.' + k] = DEMO[k]; });
demo['lecture.texte'] = DEMO.dire;
demo['lecture.cout'] = () => ({sortes: {aliments: {appels: 2, dollars: 0.0004, texte: 'moins de 0,01 $'}}, dollars: 0.0004, plafond_dollars: 20, plafond: false, active: true, texte: 'Dictées et photos lues ce mois-ci : moins de 0,01 $ (arrêt à 20 $)'});   // le socle peut appeler « etat » ou « stocks.etat »

ARVORIK.modules.stocks = {
  titre: 'Stocks', icone: ICONE, groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  tuile, rendre, demo, alertes,
  /* « À corriger » (écran Cette appli) : ce que dit la saisie gardée */
  decrireSaisie(action, d) {
    if (action === 'stocks.camion') return 'Camion ' + (d.reponse === 'oui' ? 'déjà compté' : 'pas encore compté') + ' : ' + String(d.cle || '').split('|')[2] + ' kg';
    if (action !== 'stocks.inventaire') return '';
    if (d.fini) return 'Fin de l\'inventaire des aliments';
    const E = cache.lire(null) || {}, noms = {}; STOCKS_DEFAUTS.silos.concat(STOCKS_DEFAUTS.couloirs, E.silos || [], E.couloirs || []).forEach(x => { noms[x.id] = x.nom; });
    return 'Inventaire : ' + (d.lignes || []).map(q => (noms[q.id] || q.id) + ' · ' + stocksTexteCompte_(q.valeur, q.unite, q.entame)).join(', ');
  },
  moteur: {prevoir: stocksPrevoir_, calculer: stocksCalculer_, comparerBon: stocksComparerBon_, defauts: STOCKS_DEFAUTS, jour: stocksJour_, mercredi: stocksMercredi_, prochaineRecolte: stocksProchaineRecolte_, fusionner: stocksFusionner_,
    unites: stocksUnites_, kg: stocksKg_, ecartInventaire: stocksEcartInventaire_, texteCompte: stocksTexteCompte_, chiffrePhoto, photoAEnvoyer, controlerLigne, objetsInventaire, questionsJour, etatLigne, lignesDites, controlerDit, messageDit, apres: stocksApres_}
};
})();
