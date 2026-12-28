/* Module Stocks – appli Arvorik v0.3.
   Stock calculé = livraisons (fichier « Livraisons d'aliments (quantités) » de Claude Arvorik, dossier 04)
                   – consommations (onglet Consommations_jour, écrit par la mélangeuse).
   Relevé du mercredi (photo presque obligatoire), silos couloirs (deux calculs), bons de livraison photographiés.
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
    {id: 'silo9v2', nom: 'Silo 9 (vis 2) – ZeoBooster', codes: ['A123'], lieu: 'Bréhand', capacite_kg: null, mesure: 'kg', fournisseur: 'Vitalac', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'silo_prepa', nom: 'Silo paille côté prépa – orge / maïs', codes: ['A016'], lieu: 'Bréhand', capacite_kg: null, mesure: 'kg', fournisseur: 'Le Gouessant', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'silo_atelier', nom: 'Silo contre atelier – minéral', codes: ['A083'], lieu: 'Bréhand', capacite_kg: 3000, mesure: 'kg', fournisseur: 'Vitalac', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'silo_genisses', nom: 'Silo génisses – Cartalim génisse', codes: ['A115'], lieu: 'Bréhand', capacite_kg: 9000, mesure: 'kg', fournisseur: 'Le Gouessant', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'kaolin', nom: 'Kaolin', codes: ['A135'], lieu: 'Bréhand', capacite_kg: null, mesure: 'kg', fournisseur: '', delai_livraison_j: null, conso: 'melangeuse'},
    {id: 'robots', nom: 'Silos des robots – concentré VL', codes: ['A056', 'P02', 'P28', 'P39'], lieu: 'Bréhand', capacite_kg: null, mesure: 'kg', fournisseur: 'Le Gouessant', delai_livraison_j: null, conso: 'robot'}
  ],
  /* ferme : silo pas encore ouvert (rien de distribué). compter_report : false tant que le silo n'est pas confirmé.
     recolte_estimee_t_ms : capacité de conception du Sheet (dimensions × densité de conception), rien de pesé en 2026. */
  couloirs: [
    {id: 'silo4', nom: 'Silo n°4 – maïs 2026', codes: ['A130'], type: 'maïs', lieu: 'Bréhand', ferme: false, compter_report: true, ouverture: null,
     longueur_m: 44, largeur_m: 9, hauteur_m: null, densite_kg_ms_m3: 230, ms_pct: null, recolte_t_ms: null, recolte_estimee_t_ms: 292, analyse_date: null},
    {id: 'silo2', nom: 'Silo n°2 – herbe 2026', codes: ['A127'], type: 'herbe', lieu: 'Bréhand', ferme: false, compter_report: true, ouverture: null, saisie_kevin: true,
     longueur_m: null, largeur_m: null, hauteur_m: null, densite_kg_ms_m3: null, ms_pct: null, recolte_t_ms: null, recolte_estimee_t_ms: null, analyse_date: null},
    {id: 'plemy3', nom: 'Silo n°3 Plémy – maïs 2025', codes: ['A132'], type: 'maïs', lieu: 'Plémy', ferme: false, compter_report: true, ouverture: null, saisie_kevin: true,
     longueur_m: null, largeur_m: null, hauteur_m: null, densite_kg_ms_m3: null, ms_pct: null, recolte_t_ms: null, recolte_estimee_t_ms: null, analyse_date: null},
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
    return (liste && liste.length ? liste : defauts).map(function (x) {
      var d = defauts.filter(function (y) { return y.id === x.id; })[0], o = {}, j;
      if (d) for (j in d) o[j] = d[j];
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
        bons:[{date,id,code,kg}] (v0.5 : bons photographiés), prevision: résultat de stocksPrevoir_ (v0.5)}
   R : réglages (STOCKS_DEFAUTS si vide). auj : 'AAAA-MM-JJ'.
   v0.5 : stock = dernier relevé (photo de la jauge) + livraisons (fichier de Claude Arvorik ; à défaut le bon photographié)
          − consommation RÉELLE (pesées de la mélangeuse). Jours restants à la consommation PRÉVUE (ration validée × effectif Horizon). */
function stocksCalculer_(B, R, auj) {
  R = stocksFusionner_(R);
  var liv = (B.livraisons || []).slice(), cons = B.consommations || [], rel = (B.releves || []).slice().sort(stocksTri_), rc = (B.relevesCouloirs || []).slice().sort(stocksTri_);
  var P = B.prevision || null, parCodeSilo = {};
  R.silos.forEach(function (s) { (s.codes || []).forEach(function (c) { parCodeSilo[c] = s.codes; }); });
  /* bon photographié dont la livraison n'est pas encore dans le fichier du soir : compté en attendant (source « bon ») */
  (B.bons || []).forEach(function (b) {
    var codes = parCodeSilo[b.code] || (b.code ? [b.code] : []);
    if (!codes.length || !(Number(b.kg) > 0) || !b.date || b.date > auj) return;
    if (stocksComparerBon_(b, B.livraisons || [], codes, R).statut === 'inconnue') liv.push({date: b.date, code: b.code, kg: Number(b.kg), source: 'bon', bon: b.nBon || ''});
  });
  var demain = stocksJour_(auj, 1), mercredi = stocksMercredi_(auj), nj = stocksR_(R, 'conso_jours');
  var parJour = {}, jours = {};
  cons.forEach(function (c) { if (!c.code || !isFinite(c.kg)) return; parJour[c.code + '|' + c.date] = (parJour[c.code + '|' + c.date] || 0) + c.kg; jours[c.date] = true; });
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
             mesure: s.mesure || 'kg', poids_sac_kg: s.poids_sac_kg || null, conso: s.conso || 'melangeuse',
             fournisseur: s.fournisseur || '', delai_livraison_j: s.delai_livraison_j === null || s.delai_livraison_j === undefined || s.delai_livraison_j === '' || isNaN(Number(s.delai_livraison_j)) ? null : Number(s.delai_livraison_j),
             stockCalcule: null, consoJour: null, joursRestants: null, rupture: null, commanderAvant: null, niveau: 'inconnu', dernierReleve: null, releveSemaine: false};
    o.delaiSource = o.delai_livraison_j !== null ? 'silo' : null;
    if (o.delai_livraison_j === null && o.fournisseur && R.delais_fournisseurs[o.fournisseur] !== undefined) { o.delai_livraison_j = Number(R.delais_fournisseurs[o.fournisseur]); o.delaiSource = 'fournisseur'; }
    var rs = rel.filter(function (r) { return r.id === s.id && r.date <= auj && r.kg !== null && r.kg !== '' && !isNaN(Number(r.kg)); });
    var dernier = rs.length ? rs[rs.length - 1] : null;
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
      o.releveSemaine = dernier.date >= mercredi;
      if (avant && o.conso === 'melangeuse') {
        var calc = Number(avant.kg) + somme(liv, codes, avant.date, dernier.date) - somme(cons, codes, avant.date, dernier.date);
        o.dernierReleve.calculeKg = Math.round(calc);
        o.dernierReleve.ecartKg = Math.round(Number(dernier.kg) - calc);
        o.dernierReleve.ecartPct = calc > 0 ? stocksArr_((Number(dernier.kg) - calc) / calc * 100) : null;
        if (o.dernierReleve.ecartPct !== null && Math.abs(o.dernierReleve.ecartPct) > stocksR_(R, 'ecart_releve_pct'))
          alertes.push({id: 'releve-' + s.id + '-' + dernier.date, niveau: 'info', type: 'releve', objet: s.id,
            texte: s.nom + ' : relevé du ' + dernier.date.slice(8, 10) + '/' + dernier.date.slice(5, 7) + ' à ' + Math.round(dernier.kg) + ' kg, calculé ' + Math.round(calc) + ' kg (écart ' + o.dernierReleve.ecartPct + ' %). À vérifier.'});
      }
      if (o.conso === 'melangeuse') {
        o.stockCalcule = Math.round(Number(dernier.kg) + somme(liv, codes, dernier.date, demain) - somme(cons, codes, dernier.date, demain));
        o.livreParBon = Math.round(somme(liv.filter(function (l) { return l.source === 'bon'; }), codes, dernier.date, demain)) || 0;
      }
    }
    if (o.stockCalcule !== null && o.consoJour !== null) {
      if (o.consoJour > 0) {
        /* v0.5 (Kevin) : orange quand il reste « délai + 3 jours » de stock, rouge quand il reste « le délai ».
           dateLimite = rupture − délai (après : la livraison arrive trop tard) ; alerteDes = dateLimite − marge. */
        o.joursRestants = stocksArr_(Math.max(0, o.stockCalcule) / o.consoJour);
        o.rupture = stocksJour_(auj, Math.floor(o.joursRestants));
        o.delaiInconnu = o.delai_livraison_j === null;
        o.dateLimite = stocksJour_(o.rupture, -(o.delaiInconnu ? 0 : o.delai_livraison_j));
        o.alerteDes = stocksJour_(o.dateLimite, -stocksR_(R, 'marge_jours'));
        o.commanderAvant = o.delaiInconnu ? null : o.dateLimite;
        o.niveau = o.dateLimite <= auj ? 'urgent' : o.alerteDes <= auj ? 'a_commander' : 'ok';
      } else o.niveau = 'ok';
      var jj = function (d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }, nj0 = Math.floor(o.joursRestants || 0);
      var base0 = s.nom + ' : environ ' + nj0 + ' j de stock (' + Math.max(0, o.stockCalcule) + ' kg, ' + Math.round(o.consoJour || 0) + ' kg/j)';
      if ((o.niveau === 'urgent' || o.niveau === 'a_commander') && o.delaiInconnu)
        alertes.push({id: 'cmd-' + s.id + '-' + o.rupture + '-' + o.niveau, niveau: o.niveau === 'urgent' ? 'urgent' : 'attention', type: 'commande', objet: s.id,
          texte: base0 + ', vide vers le ' + jj(o.rupture) + '. Délai de livraison inconnu : à saisir dans Réglages.'});
      else if (o.niveau === 'urgent')
        alertes.push({id: 'cmd-' + s.id + '-' + o.dateLimite + '-urgent', niveau: 'urgent', type: 'commande', objet: s.id,
          texte: base0 + ', vide vers le ' + jj(o.rupture) + '. Livraison en ' + o.delai_livraison_j + ' j' + (o.fournisseur ? ' (' + o.fournisseur + ')' : '') + ' : commander tout de suite.'});
      else if (o.niveau === 'a_commander')
        alertes.push({id: 'cmd-' + s.id + '-' + o.dateLimite + '-attention', niveau: 'attention', type: 'commande', objet: s.id,
          texte: base0 + '. Commander avant le ' + jj(o.dateLimite) + ' (livraison en ' + o.delai_livraison_j + ' j' + (o.fournisseur ? ', ' + o.fournisseur : '') + ').'});
      if (o.stockCalcule < 0)
        alertes.push({id: 'neg-' + s.id + '-' + auj, niveau: 'info', type: 'releve', objet: s.id, texte: s.nom + ' : le stock calculé est négatif. Une livraison manque ou le relevé est à refaire.'});
    }
    if (o.capacite_kg && o.stockCalcule !== null) {
      o.pctPlein = Math.round(Math.max(0, o.stockCalcule) / o.capacite_kg * 100);
      if (o.stockCalcule > o.capacite_kg * 1.05)
        alertes.push({id: 'cap-' + s.id + '-' + auj, niveau: 'info', type: 'releve', objet: s.id, texte: s.nom + ' : le stock calculé dépasse la capacité du silo. Livraison rangée dans un autre silo ?'});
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
    if (r && c.largeur_m && dens && (Number(r.hauteurFront) || Number(c.hauteur_m))) {
      var h = Number(r.hauteurFront) || Number(c.hauteur_m) || 0, tR = Number(r.longueurRestante) * Number(c.largeur_m) * h * dens / 1000;
      o.releve = {date: r.date, heure: r.heure || '', longueurRestante: Number(r.longueurRestante), hauteurFront: h, par: r.par || '', photo: !!r.photo, raison: r.raison || '', tMs: stocksArr_(tR)};
      o.releveSemaine = r.date >= mercredi;
      o.calc1 = stocksArr_(tR - (distTms(r.date, demain) || 0));
      if (recolte !== null && c.ouverture && ms) {
        var c2r = recolte - distTms(c.ouverture, r.date);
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
          releveAFaire: silos.filter(function (s) { return !s.releveSemaine; }).length + couloirs.filter(function (c) { return c.largeur_m && c.densite && !c.ferme && !c.releveSemaine; }).length};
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
let enCours = null;
async function charger(ctx) {
  if (enCours) return enCours;
  enCours = (async () => {
    const r = await ctx.api('stocks.etat', {});
    if (r && r.silos) {
      cache.ecrire(r);
      (r.alertes || []).filter(a => a.nouvelle && a.niveau === 'urgent').forEach(a => {   // v0.5 : rouge = message, orange = liste seulement
        try { ctx.messages && ctx.messages.envoyer({a: 'kevin', texte: 'Stocks : ' + a.texte, lien: 'stocks'}); } catch (e) {}
      });
    }
    return r;
  })();
  try { return await enCours; } finally { enCours = null; }
}
async function ecrire(ctx, action, donnees) {
  const r = await ctx.api('stocks.' + action, Object.assign({}, donnees, {_ecriture: true}));
  if (r && r.silos) cache.ecrire(r);
  return r;
}
const enAttente = r => !r || r.enAttente || r.horsLigne || r.file;

/* ---------- vues ---------- */
const ONGLETS = [['stocks', 'Stocks'], ['releve', 'Relevé du mercredi'], ['couloirs', 'Silos couloirs'], ['bons', 'Bons de livraison']];

function rendre(el, ctx) {
  const esc = ctx.esc, fr = ctx.fr;
  const E0 = cache.lire(ctx);
  const etat = {onglet: (ctx.params && ctx.params.onglet) || (estMercredi(E0) && E0 && E0.releveAFaire ? 'releve' : 'stocks'), E: E0, msg: ''};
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
      const pt = k === 'releve' && E.releveAFaire && estMercredi(E) ? ` <span class="badge w">${E.releveAFaire}</span>` : '';
      return `<button class="chip" role="tab" data-o="${k}" aria-pressed="${k === etat.onglet}">${esc(t)}${pt}</button>`;
    }).join('');
  }
  $('.stk-onglets').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) { etat.onglet = b.dataset.o; etat.choisi = true; msg(); dessiner(); } });

  function dessiner() {
    onglets();
    const c = $('.stk-corps');
    if (!etat.E) { c.innerHTML = '<p class="mut">Chargement des stocks…</p>'; return; }
    if (etat.onglet === 'stocks') vueStocks(c);
    else if (etat.onglet === 'releve') vueReleve(c);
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
    c.innerHTML = (al.length ? `<div class="card"><h3>À regarder</h3>${al.map(a => `<div class="alert ${a.niveau === 'urgent' ? 'b' : a.niveau === 'attention' ? 'w' : 'i'}">${esc(a.texte)}</div>`).join('')}</div>` : '<div class="alert o">Rien à commander pour l\'instant.</div>')
      + silos.map(s => carteSilo(s, kev)).join('')
      + `<div class="card"><h3>Livraisons connues (7 derniers jours)</h3>${(E.livraisonsRecentes || []).map(l => `<div class="stk-ligne"><span>${esc(dateFr(l.date))} · ${esc(l.nom || l.code)}</span><b>${kg(l.kg)}</b></div>`).join('') || '<p class="mut">Aucune livraison connue.</p>'}</div>`
      + blocPrevision(E)
      + `<p class="mut stk-source">${esc(source(E))}</p>`;
  }
  /* v0.5 : d'où vient la consommation prévue (ration validée × effectif Horizon), lot par lot */
  function blocPrevision(E) {
    const P = E.prevision, lots = P && P.lots ? Object.keys(P.lots) : [];
    if (!P) return `<div class="card"><h3>Distribution prévue</h3><p class="mut">Pas de ration validée lue : jours restants à la distribution réelle (pesées de la mélangeuse).</p></div>`;
    const NOMS = {VL_BREHAND: 'VL Bréhand', PREPA: 'Prépa vêlage', TAR_MAGUELO: 'Maguelo taries', GEN_HANGAR: 'Génisses hangar', GEN_PLEMY: 'Génisses Plémy'};
    return `<div class="card stk-prev"><h3>Distribution prévue</h3><p class="mut stk-petit">${esc(P.rationSource || 'ration validée')} × ${esc(P.effectifsSource || 'effectif de la ration (pas d\'export Horizon)')}.</p>
      <table class="stk-tab"><thead><tr><th>Lot</th><th class="num">Ration</th><th class="num">Horizon</th><th class="num">×</th></tr></thead><tbody>
      ${lots.map(k => { const L = P.lots[k]; return `<tr class="${L.aVerifier ? 'stk-averif' : ''}"><td>${esc(NOMS[k] || k)}</td><td class="num">${L.animauxRation === null ? '—' : fr(L.animauxRation)}</td>
        <td class="num">${L.animauxHorizon === null ? '—' : fr(L.animauxHorizon)}</td><td class="num">${fr(L.facteur, 2)}</td></tr>`; }).join('')}</tbody></table>
      ${lots.some(k => P.lots[k].aVerifier) ? '<div class="alert w stk-petit">Gros écart entre la ration et Horizon pour un lot : vérifie la correspondance des lots (Réglages).</div>' : ''}</div>`;
  }
  function source(E) {
    const f = E.livraisonsFichier;
    return 'Livraisons : ' + (f ? '« ' + f.nom + ' »' + (f.maj ? ' (' + f.maj + ')' : '') : 'fichier du soir pas trouvé') + '. Distribué : pesées de la mélangeuse, ' + (E.joursConso || 0) + ' derniers jours. Calculé le ' + (E.maj || dateFr(E.aujourdhui)) + '.';
  }
  function carteSilo(s, kev) {
    const cls = s.niveau === 'urgent' ? 'alerte' : s.niveau === 'a_commander' ? 'a_faire' : '';
    const r = s.dernierReleve;
    let ligne2 = '';
    if (s.conso === 'robot') ligne2 = 'Consommation au robot pas encore lue : relevé seulement.';
    else if (!r) ligne2 = 'Pas encore de relevé : le stock sera calculé après le premier relevé du mercredi.';
    else if (s.joursRestants !== null) ligne2 = `Environ <b>${fr(Math.floor(s.joursRestants))} jours</b> · ${fr(Math.round(s.consoJour))} kg par jour ${s.consoSource === 'ration' ? '(ration validée × effectif)' : '(moyenne des pesées)'}`
      + (s.consoSource === 'ration' && s.consoReelle !== null && s.consoReelle !== undefined ? `<div class="mut stk-petit">Réel sur ${fr(etat.E.joursConso || 0)} j : ${fr(Math.round(s.consoReelle))} kg/j</div>` : '')
      + (s.livreParBon ? `<div class="mut stk-petit">Dont ${kg(s.livreParBon)} d'un bon photographié (pas encore dans le fichier du soir).</div>` : '');
    else if (s.consoJour === 0) ligne2 = 'Pas distribué ces derniers jours.';
    else ligne2 = 'Pas de distribution connue.';
    const cmd = kev && s.delaiInconnu ? `<div class="${s.niveau === 'ok' ? 'mut' : 'stk-cmd ' + (s.niveau === 'urgent' ? 'b' : 'w')}">Vide vers le ${esc(dateFr(s.rupture))} · délai de livraison inconnu (Réglages)</div>`
      : kev && s.commanderAvant && s.niveau !== 'ok' ? `<div class="stk-cmd ${s.niveau === 'urgent' ? 'b' : 'w'}">${s.niveau === 'urgent' ? 'À commander tout de suite : vide vers le ' + esc(dateFr(s.rupture)) : 'Commander avant le ' + esc(dateFr(s.commanderAvant))}</div>` : (kev && s.commanderAvant ? `<div class="mut">Commander avant le ${esc(dateFr(s.commanderAvant))}</div>` : '');
    const delai = kev && s.delai_livraison_j !== null && s.delai_livraison_j !== undefined ? `<div class="mut stk-petit">Délai de livraison : ${fr(s.delai_livraison_j)} j${s.delaiSource === 'fournisseur' ? ' (' + esc(s.fournisseur) + ')' : ''}</div>` : '';
    const jauge = s.capacite_kg && s.pctPlein !== undefined ? `<div class="stk-jauge" role="img" aria-label="Plein à ${s.pctPlein} %"><i style="width:${Math.min(100, s.pctPlein)}%" class="${s.niveau === 'urgent' ? 'b' : s.niveau === 'a_commander' ? 'w' : ''}"></i></div><div class="mut stk-petit">${s.pctPlein} % de ${fr(s.capacite_kg)} kg${s.capacite_a_confirmer ? ' (capacité à confirmer)' : ''}</div>` : '';
    const rel = r ? `<div class="mut stk-petit">Relevé ${esc(dateFr(r.date))} : ${kg(r.kg)}${r.par ? ' par ' + esc(r.par) : ''}${r.ecartPct !== undefined && r.ecartPct !== null ? ` · écart ${pct(r.ecartPct)} avec le calcul` : ''}${!r.photo ? ' · sans photo' + (r.raison ? ' (' + esc(r.raison) + ')' : '') : ''}</div>` : '';
    return `<div class="card stk-silo ${cls}"><div class="stk-tete"><div><b>${esc(s.nom)}</b><div class="mut stk-petit">${esc(s.lieu)} · ${esc(s.codes.join(', '))}</div></div>
      <div class="stk-gros">${s.stockCalcule !== null ? kg(Math.max(0, s.stockCalcule)) : '—'}</div></div>${jauge}<div>${ligne2}</div>${cmd}${delai}${rel}</div>`;
  }

  /* --- 2. Relevé du mercredi --- */
  function vueReleve(c) {
    const E = etat.E, merc = estMercredi(E);
    c.innerHTML = `<div class="card"><p>${merc ? 'C\'est mercredi : relève chaque silo.' : 'Le relevé se fait le mercredi. Tu peux corriger ou ajouter un relevé.'} Prends la photo de la jauge ou du silo, puis tape ce que tu lis.</p>
      <p class="mut">Semaine du ${esc(dateFr(E.mercredi))} : ${E.releveAFaire ? E.releveAFaire + ' relevé(s) à faire (silos couloirs compris).' : 'tout est relevé.'}</p></div>`
      + E.silos.map(s => `<div class="card stk-rel ${s.releveSemaine ? 'ok' : ''}" data-id="${esc(s.id)}"><div class="stk-tete"><b>${esc(s.nom)}</b>${s.releveSemaine ? '<span class="badge o">fait</span>' : '<span class="badge w">à faire</span>'}</div>
        ${s.releveSemaine ? `<div class="mut stk-petit">${kg(s.dernierReleve.kg)} le ${esc(dateFr(s.dernierReleve.date))}${s.dernierReleve.par ? ' par ' + esc(s.dernierReleve.par) : ''}. Tu peux le refaire.</div>` : ''}
        <button class="btn p stk-go" type="button">${s.releveSemaine ? 'Refaire le relevé' : 'Relever ce silo'}</button><div class="stk-zone"></div></div>`).join('');
    c.querySelectorAll('.stk-go').forEach(b => b.addEventListener('click', () => { const carte = b.closest('[data-id]'); b.classList.add('hide'); formReleve(carte, E.silos.find(s => s.id === carte.dataset.id)); }));
  }
  async function formReleve(carte, s) {
    const z = carte.querySelector('.stk-zone');
    z.innerHTML = '<div class="stk-photo"></div><div class="stk-saisie hide"></div>';
    const p = await photo(z.querySelector('.stk-photo'), {cle: 'stocks_releve_' + s.id, titre: 'Photo de la jauge – ' + s.nom,
      aide: s.mesure === 'sacs' ? 'Photo du tas de sacs, qu\'on puisse les compter.' : 'Photo de la jauge ou du niveau dans le silo.',
      exemples: 'stocks_jauges', obligatoire: await reglage(ctx, 'stocks.photo_releve', 'presque'), lireChiffre: s.mesure !== 'sacs'});
    const sa = z.querySelector('.stk-saisie'); sa.classList.remove('hide');
    const sacs = s.mesure === 'sacs' && s.poids_sac_kg;
    const unites = sacs ? [['sacs', 'sacs']] : [['kg', 'kg']].concat(s.capacite_kg ? [['pct', '% plein']] : []).concat([['t', 't']]);
    let unite = unites[0][0];
    sa.innerHTML = `<label>Ce que tu lis${sacs ? ' (nombre de sacs de ' + fr(s.poids_sac_kg) + ' kg)' : ''}</label>
      <input class="champ stk-val" inputmode="decimal" autocomplete="off" value="${p.chiffreLu !== null && p.chiffreLu !== undefined ? esc(String(p.chiffreLu).replace('.', ',')) : ''}" placeholder="0">
      ${p.chiffreLu !== null && p.chiffreLu !== undefined ? '<div class="mut stk-petit">Chiffre lu sur la photo : vérifie-le.</div>' : ''}
      ${unites.length > 1 ? `<div class="chips stk-unites">${unites.map(([k, t]) => `<button type="button" class="chip" data-u="${k}" aria-pressed="${k === unite}">${t}</button>`).join('')}</div>` : ''}
      <div class="btns"><button type="button" class="btn ok stk-ok">Enregistrer</button></div><div class="stk-res"></div>`;
    const u = sa.querySelector('.stk-unites');
    if (u) u.addEventListener('click', e => { const b = e.target.closest('[data-u]'); if (!b) return; unite = b.dataset.u; u.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b)); });
    sa.querySelector('.stk-ok').addEventListener('click', async () => {
      const v = ctx.num(sa.querySelector('.stk-val').value);
      const res = sa.querySelector('.stk-res');
      if (v === null || v < 0) { res.innerHTML = '<div class="alert b">Tape un nombre (0 si le silo est vide).</div>'; return; }
      const kgv = unite === 'sacs' ? v * s.poids_sac_kg : unite === 'pct' ? v / 100 * s.capacite_kg : unite === 't' ? v * 1000 : v;
      if (unite === 'pct' && v > 110) { res.innerHTML = '<div class="alert b">Un pourcentage entre 0 et 100.</div>'; return; }
      if (s.capacite_kg && kgv > s.capacite_kg * 1.2) { res.innerHTML = `<div class="alert b">${kg(kgv)} : plus que la capacité du silo (${kg(s.capacite_kg)}). Vérifie l'unité.</div>`; return; }
      sa.querySelector('.stk-ok').disabled = true;
      try {
        const r = await ecrire(ctx, 'releve', {id: s.id, valeur: v, unite, kg: Math.round(kgv), photo: p.photo || null, raison: p.raison || '', choixExemple: p.choixExemple || null, chiffreLu: p.chiffreLu ?? null});
        if (enAttente(r)) { res.innerHTML = '<div class="alert w">Gardé sur le téléphone. Envoi dès que le réseau revient.</div>'; return; }
        etat.E = r;
        const n = r.silos.find(x => x.id === s.id), d = n && n.dernierReleve;
        const ec = d && d.ecartPct !== undefined && d.ecartPct !== null ? ` Le calcul donnait ${kg(d.calculeKg)} (écart ${pct(d.ecartPct)}).` : '';
        msg(d && d.ecartPct !== null && Math.abs(d.ecartPct) > (r.reglages ? r.reglages.ecart_releve_pct : 10) ? 'w' : 'o', `${s.nom} : ${fr(Math.round(kgv))} kg enregistrés.${ec}`);
        dessiner();
      } catch (e) { res.innerHTML = `<div class="alert b">${esc(e.message)}</div>`; sa.querySelector('.stk-ok').disabled = false; }
    });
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
      else if (t.reportTms === null) txt = `${tms(t.restantTms)} en stock ; distribution ou date de récolte inconnue`;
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
          <div class="kv stk-kv"><span>Mesuré (relevé)</span><b>${k.calc1 !== null ? tms(k.calc1) : k.ferme ? 'fermé' : 'pas de relevé'}</b>
          <span>Récolté – distribué</span><b>${k.calc2 !== null ? tms(k.calc2) : 'à saisir'}</b>
          ${ec ? `<span>Écart au relevé</span><b class="${trop ? 'stk-rouge' : ''}">${fr(k.ecartPct, 0)} %</b>` : ''}
          <span>Reste</span><b>${k.joursRestants !== null ? fr(k.joursRestants) + ' jours (' + fr(k.mois, 1) + ' mois)' : '—'}</b>
          ${k.depuisAnalyseTms !== undefined ? `<span>Depuis l'analyse</span><b>${tms(k.depuisAnalyseTms)}</b>` : ''}</div>
          ${k.releve ? `<div class="mut stk-petit">Relevé ${esc(dateFr(k.releve.date))} : ${fr(k.releve.longueurRestante, 1)} m restants, front de ${fr(k.releve.hauteurFront, 1)} m${k.releve.par ? ' par ' + esc(k.releve.par) : ''}${k.releve.photo ? '' : ' · sans photo'}</div>` : ''}
          ${!k.recoltePesee && k.recolteTms !== null && kev ? `<div class="mut stk-petit">Récolte estimée : ${tms(k.recolteTms)} (capacité de conception, densité ${k.densite ? fr(k.densite) + ' kg MS/m³' : 'inconnue'} ; rien de pesé en 2026).</div>` : ''}
          ${k.manque && k.manque.some(m => m !== 'MS') && !k.ferme ? `<div class="alert i stk-petit">À saisir par Kevin dans Réglages : ${esc(k.manque.filter(m => m !== 'MS').join(', '))}.</div>` : ''}
          ${k.manque && k.manque.includes('MS') ? '<div class="alert i stk-petit stk-ms">Matière sèche à remplir (écran Ration).</div>' : ''}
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
        const r = await ecrire(ctx, 'couloir', {id: k.id, longueurRestante: l, hauteurFront: h, photo: p.photo || null, raison: p.raison || '', choixExemple: p.choixExemple || null});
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
    const sa = z.querySelector('.stk-saisie'); sa.classList.remove('hide');
    const choix = E.silos.map(s => [s.id, s.nom]).concat([['autre', 'Autre aliment']]);
    let unite = 'kg';
    sa.innerHTML = `<label>Aliment livré</label><select class="champ stk-prod"><option value="">Choisis…</option>${choix.map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join('')}</select>
      <input class="champ stk-autre hide" placeholder="Nom de l'aliment sur le bon" autocomplete="off">
      <label>Date du bon</label><input class="champ stk-date" type="date" value="${esc(E.aujourdhui || isoLocal())}">
      <label>Quantité livrée</label><input class="champ stk-q" inputmode="decimal" autocomplete="off" value="${p.chiffreLu !== null && p.chiffreLu !== undefined ? esc(String(p.chiffreLu).replace('.', ',')) : ''}" placeholder="0">
      ${p.chiffreLu !== null && p.chiffreLu !== undefined ? '<div class="mut stk-petit">Chiffre lu sur la photo : vérifie-le.</div>' : ''}
      <div class="chips stk-unites"><button type="button" class="chip" data-u="kg" aria-pressed="true">kg</button><button type="button" class="chip" data-u="t" aria-pressed="false">tonnes</button></div>
      <label>N° du bon (si tu le vois)</label><input class="champ stk-n" autocomplete="off">
      <div class="btns"><button type="button" class="btn ok stk-ok">Enregistrer et comparer</button></div><div class="stk-res"></div>`;
    const sel = sa.querySelector('.stk-prod');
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
        const r = await ecrire(ctx, 'bon', {id: sel.value, autre: sa.querySelector('.stk-autre').value.trim().slice(0, 80), date, valeur: q, unite, kg: Math.round(kgv),
          nBon: sa.querySelector('.stk-n').value.trim().slice(0, 40), photo: p.photo || null, raison: p.raison || '', choixExemple: p.choixExemple || null, chiffreLu: p.chiffreLu ?? null});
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
        <div class="stk-reg3">${CHAMPS_COULOIR.map(([f, t, ty]) => f === 'ms_pct'
          ? `<label>${esc(t)}<input class="champ stk-ms-lu" readonly placeholder="matière sèche à remplir" value="${esc(k.ms_pct === null || k.ms_pct === undefined ? '' : String(k.ms_pct).replace('.', ','))}"><small>Se change dans l'écran Ration</small></label>`
          : `<label>${esc(t)}<input class="champ" ${ty === 'date' ? 'type="date"' : 'inputmode="decimal"'} data-f="${f}" placeholder="à saisir" value="${esc(k[f] === null || k[f] === undefined ? '' : String(k[f]).replace(ty === 'date' ? '' : '.', ty === 'date' ? '' : ','))}"></label>`).join('')}</div></div>`;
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
        ${champ('ecart_releve_pct', 'Relevé : écart à vérifier', '%')}${champ('ecart_bon_pct', 'Bon : écart toléré', '%')}${champ('ecart_couloir_pct', 'Silos couloirs : écart d\'alerte', '%')}${champ('analyse_t_ms', 'Analyse de fourrage toutes les', 't MS')}</div>
      <div class="card"><h3>Lots et effectifs Horizon</h3><p class="mut stk-petit">Colonnes de l'export « Effectifs par catégorie et troupeau » pour chaque lot (séparées par « ; »). À confirmer : des lots qui ont les mêmes colonnes se partagent l'effectif au prorata de la ration.</p>
        ${Object.keys(R.effectifs_lots || {}).map(l => `<label class="stk-reg"><span>${esc(l)}</span><input class="champ" data-effl="${esc(l)}" value="${esc((R.effectifs_lots[l] || []).join(' ; '))}" placeholder="effectif de la ration"><small></small></label>`).join('')}</div>
      <div class="card"><h3>Silos d'aliment</h3>${(R.silos || []).map((s, i) => `<div class="stk-regsilo" data-i="${i}"><b>${esc(s.nom)}</b>
        <div class="stk-reg3"><label>Capacité (kg)<input class="champ" inputmode="numeric" data-f="capacite_kg" value="${s.capacite_kg ?? ''}" placeholder="à saisir"></label>
        <label>Fournisseur<input class="champ" data-f="fournisseur" list="stkFournisseurs" value="${esc(s.fournisseur || '')}" placeholder="à saisir"></label>
        <label>Délai propre au silo (j)<input class="champ" inputmode="numeric" data-f="delai_livraison_j" value="${s.delai_livraison_j ?? ''}" placeholder="${s.fournisseur && R.delais_fournisseurs[s.fournisseur] !== undefined ? 'fournisseur : ' + R.delais_fournisseurs[s.fournisseur] + ' j' : 'à saisir'}"></label>
        <label>Codes ferme<input class="champ" data-f="codes" value="${esc((s.codes || []).join(', '))}"></label></div></div>`).join('')}
        <datalist id="stkFournisseurs">${fournisseurs.map(f => `<option value="${esc(f)}">`).join('')}</datalist></div>
      <div class="card"><h3>Autres silos couloirs</h3><p class="mut stk-petit">Valeurs du Sheet « Silos couloirs – v1 ». Case vide = à saisir. Rien n'a été pesé en 2026 : la récolte estimée vient de la capacité de conception. Un tonnage pesé (t MS) la remplace.</p>
        ${couloirs.filter(([k]) => !k.saisie_kevin).map(([k, i]) => champsCouloir(k, i)).join('')}</div>
      <div class="btns"><button type="button" class="btn ok stk-sauver">Enregistrer les réglages</button></div>`;
    c.querySelector('.stk-sauver').addEventListener('click', async () => {
      const N = JSON.parse(JSON.stringify(R)), err = [];
      c.querySelectorAll('[data-k]').forEach(i => { const v = ctx.num(i.value); if (v === null || (v < 0 && i.dataset.k !== 'report_min_t_ms')) err.push(i.closest('label').querySelector('span').textContent); else N[i.dataset.k] = v; });
      c.querySelectorAll('[data-delai]').forEach(i => { const v = ctx.num(i.value); if (v === null || v < 0 || v > 60) err.push('délai ' + i.dataset.delai); else N.delais_fournisseurs[i.dataset.delai] = v; });
      const so = c.querySelector('[data-source]'); if (so) N.conso_source = so.value;
      N.effectifs_lots = N.effectifs_lots || {};
      c.querySelectorAll('[data-effl]').forEach(i => { N.effectifs_lots[i.dataset.effl] = i.value.split(/\s*;\s*/).map(x => x.trim()).filter(Boolean); });
      c.querySelectorAll('[data-recolte]').forEach(i => { const v = i.value.trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(v)) N.recoltes[i.dataset.recolte] = v.slice(5); else err.push('récolte ' + i.dataset.recolte); });
      c.querySelectorAll('[data-i]').forEach(d => { const s = N.silos[+d.dataset.i];
        d.querySelectorAll('[data-f]').forEach(i => { const f = i.dataset.f, v = i.value.trim();
          if (f === 'codes') s.codes = v.split(/[\s,;]+/).filter(Boolean).map(x => x.toUpperCase());
          else if (f === 'fournisseur') s.fournisseur = v;
          else s[f] = v === '' ? null : ctx.num(v); }); });
      c.querySelectorAll('[data-c]').forEach(d => { const k = N.couloirs[+d.dataset.c];
        d.querySelectorAll('[data-f]').forEach(i => { const f = i.dataset.f, v = i.value.trim(); k[f] = v === '' ? null : (i.type === 'date' ? v : ctx.num(v)); });
        if (k.saisie_kevin && k.longueur_m !== null && k.largeur_m !== null && (k.longueur_m > 300 || k.largeur_m > 60)) err.push(k.nom + ' : dimensions impossibles'); });
      if (err.length) { msg('b', 'À corriger : ' + err.join(', ') + '.'); return; }
      try { const r = await ecrire(ctx, 'reglages', {reglages: N}); if (r && r.silos) { etat.E = r; msg('o', 'Réglages enregistrés. Les calculs sont refaits.'); dessiner(); } else msg('w', 'Réglages gardés sur le téléphone, envoi dès que le réseau revient.'); }
      catch (e) { msg('b', e.message); }
    });
  }

  dessiner();
  charger(ctx).then(r => { if (r && r.silos) { etat.E = r; if (!etat.choisi && !(ctx.params && ctx.params.onglet)) etat.onglet = estMercredi(r) && r.releveAFaire ? 'releve' : 'stocks'; dessiner(); } else if (!etat.E) msg('b', 'Stocks pas disponibles pour l\'instant.'); })
    .catch(e => { if (!etat.E) $('.stk-corps').innerHTML = ''; msg(etat.E ? 'w' : 'b', (etat.E ? 'Pas de réseau : derniers chiffres gardés sur le téléphone. ' : '') + e.message); });
}

/* ---------- tuile d'accueil ---------- */
function tuile(ctx) {
  const E = cache.lire(ctx), merc = estMercredi(E), kev = estKevin(ctx);
  if (!E || (!E.demo && E.aujourdhui !== isoLocal())) charger(ctx).catch(() => {});
  if (!E) return {titre: 'Stocks', sous: merc ? 'Relevé du mercredi à faire' : 'Silos et livraisons', etat: merc ? 'a_faire' : 'ok', badge: ''};
  if (merc && E.releveAFaire) return {titre: 'Relevé des stocks', sous: E.releveAFaire + ' silo(s) à relever, avec photo', etat: 'a_faire', badge: String(E.releveAFaire)};
  const al = (E.alertes || []).filter(a => a.niveau !== 'info' && (kev || a.type !== 'commande'));
  if (al.length) return {titre: 'Stocks', sous: al[0].texte, etat: 'alerte', badge: String(al.length)};
  return {titre: 'Stocks', sous: 'Rien à commander', etat: 'ok', badge: ''};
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
  const NIV = {urgent: 'rouge', attention: 'orange', info: 'jaune'}, TITRE = {commande: 'Commande d\'aliment', releve: 'Stock à vérifier', couloir: 'Silo couloir', report: 'Stock de fourrage', analyse: 'Analyse de fourrage', livraison: 'Livraisons', prevision: 'Prévision des stocks'};
  if (kev) (E.alertes || []).forEach(a => out.push({id: 'stocks-' + a.id, module: 'stocks', niveau: NIV[a.niveau] || 'jaune', titre: TITRE[a.type] || 'Stocks', texte: a.texte, lien: 'stocks'}));
  if (E.releveAFaire) {
    if (merc) out.push({id: 'stocks-releve-' + E.mercredi, module: 'stocks', niveau: 'jaune', titre: 'Relevé des stocks', texte: E.releveAFaire + ' silo(s) à relever, avec la photo de la jauge.', lien: 'stocks?onglet=releve'});
    else if (kev) out.push({id: 'stocks-releve-retard-' + E.mercredi, module: 'stocks', niveau: 'orange', titre: 'Relevé des stocks', texte: 'Relevé du mercredi ' + E.mercredi.slice(8, 10) + '/' + E.mercredi.slice(5, 7) + ' pas fini : ' + E.releveAFaire + ' silo(s).', lien: 'stocks?onglet=releve'});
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
           R.couloirs.find(c => c.id === 'silo4').ouverture = '2026-10-26';
           const ms = {silo4: 35, silo2: 30, plemy3: 33};   // inventées
           R.couloirs.forEach(c => { if (ms[c.id]) c.ms_pct = ms[c.id]; });
           return R; })(),
         envoyees: {}};
  }
  const st = () => { if (!S) init(); return S; };
  const heure = () => new Date().toTimeString().slice(0, 5);
  function codesDe(id) { const s = st().R.silos.find(x => x.id === id); return s ? s.codes : []; }
  function etat() {
    const s = st(), E = stocksCalculer_({livraisons: s.liv, consommations: s.cons, releves: s.rel, relevesCouloirs: s.rc, bons: s.bons, prevision: stocksPrevoir_(s.ration, s.eff, s.R)}, s.R, s.auj);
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
    bon: d => {
      const s = st(), codes = codesDe(d.id), b = {date: d.date, id: d.id, code: codes[0] || '', autre: d.autre || '', kg: Number(d.kg), nBon: d.nBon || '', par: 'démo', heure: heure(), photo: !!d.photo};
      s.bons.push(b);
      const E = etat();
      E.bon = Object.assign({nom: b.autre || (s.R.silos.find(x => x.id === b.id) || {}).nom || 'Autre aliment'}, b, {comparaison: d.id === 'autre' ? {statut: 'inconnue', texte: 'Aliment hors liste : Kevin regardera.'} : stocksComparerBon_(b, s.liv, codes, s.R)});
      return E;
    },
    reglages: d => { const s = st(); if (d && d.reglages) s.R = d.reglages; return etat(); },
    _reinitialiser: () => { S = null; }
  };
})();
const demo = {};
Object.keys(DEMO).forEach(k => { demo[k] = DEMO[k]; demo['stocks.' + k] = DEMO[k]; });   // le socle peut appeler « etat » ou « stocks.etat »

ARVORIK.modules.stocks = {
  titre: 'Stocks', icone: ICONE, groupe: 'alim',
  roles: ['salarie', 'chauffeur', 'kevin'],
  tuile, rendre, demo, alertes,
  moteur: {prevoir: stocksPrevoir_, calculer: stocksCalculer_, comparerBon: stocksComparerBon_, defauts: STOCKS_DEFAUTS, jour: stocksJour_, mercredi: stocksMercredi_, prochaineRecolte: stocksProchaineRecolte_, fusionner: stocksFusionner_}
};
})();
