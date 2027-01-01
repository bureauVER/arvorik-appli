/* =====================================================================
   Module Stocks – API v0.3 (Ferme d'Arvorik). Quantités seulement : AUCUN prix, aucun montant.
   Actions appelées par le socle (Api.gs) : stocks.etat, stocks.inventaire, stocks.releve, stocks.couloir, stocks.bon, stocks.reglages
     (releve et couloir restent pour les téléphones pas encore à jour)
     -> fonctions mod_stocks_<action>_(u, p).
   Sources :
   - Livraisons : le fichier le plus récent « Livraisons d'aliments (quantités) » du dossier 04 de Claude Arvorik
     (lecture seule). L'identifiant du dossier n'est PAS dans le code : propriété du script STOCKS_DOSSIER_LIVRAISONS
     (à défaut, recherche d'un dossier nommé « 04_Bons_de_livraison »). Les colonnes de prix éventuelles sont ignorées.
   - Consommations : onglet Consommations_jour de la base (écrit par le module mélangeuse) = consommation RÉELLE (pesées).
   - v0.5 : consommation PRÉVUE = ration validée (Melangeuse.gs › mel_rationValidee_) × effectif Horizon (dernier export
     « Effectifs par catégorie et troupeau, jour par jour » du dossier 08_Reproduction_renouvellement, ou à défaut l'inventaire),
     en LECTURE SEULE. Propriété facultative STOCKS_DOSSIER_EFFECTIFS (identifiant du dossier, jamais dans le code).
   - v0.5 : un bon photographié dont la livraison n'est pas encore dans le fichier du soir compte en attendant.
   Onglets écrits dans la base : Stocks_releves, Stocks_releves_couloirs, Bons_livraison_photos, Stocks_calcules, Stocks_alertes, Stocks_camions.
   Photos : Drive, dossier « Arvorik – Photos (privé) / Stocks », jamais sur GitHub. Seul l'identifiant est noté.
   Tableau vivant : on ajoute des lignes, on n'efface jamais.
   ===================================================================== */
var STOCKS_ONGLET_RELEVES = "Stocks_releves";
var STOCKS_ONGLET_COULOIRS = "Stocks_releves_couloirs";
var STOCKS_ONGLET_BONS = "Bons_livraison_photos";
var STOCKS_ONGLET_CALC = "Stocks_calcules";
var STOCKS_ONGLET_ALERTES = "Stocks_alertes";
var STOCKS_ONGLET_CAMIONS = "Stocks_camions";   // réponses à « Ce camion était-il déjà dans le silo quand tu as compté ? » (on ajoute, la dernière compte)
var STOCKS_ENTETES_CAMIONS = ["Horodatage", "Prénom", "id_stock", "camion", "comptage", "deja_dans_le_silo", "envoi"];
var STOCKS_ONGLET_CONSO = "Consommations_jour";
var STOCKS_DOSSIER_NOM = "04_Bons_de_livraison";
var STOCKS_DOSSIER_EFFECTIFS_NOM = "08_Reproduction_renouvellement";
var STOCKS_PHOTOS_RACINE = "Arvorik – Photos (privé)";
var STOCKS_ENTETES_CALC = ["date", "code_ferme", "id_stock", "stock_calcule_kg", "releve_kg", "ecart_kg", "jours_restants", "commander_avant_le", "date_maj"];

/* inventaire : 4 (silos, sacs) et 3 (couloirs) colonnes de plus, À DROITE des colonnes prévues au départ */
var STOCKS_ENTETES_RELEVES = ["Horodatage", "Date", "Prénom", "id_stock", "code_ferme", "valeur", "unite", "kg", "photo_id", "raison_sans_photo", "choix_exemple", "chiffre_lu", "entame", "source", "mots", "inventaire"];
var STOCKS_ENTETES_COULOIRS = ["Horodatage", "Date", "Prénom", "id_silo", "code_ferme", "longueur_restante_m", "hauteur_front_m", "photo_id", "raison_sans_photo", "choix_exemple", "source", "mots", "inventaire"];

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
    {id: 'silo_atelier', nom: 'Silo contre atelier – minéral', codes: ['A083'], lieu: 'Bréhand', capacite_kg: 3000, mesure: 'kg', fournisseur: 'Vitalac', delai_livraison_j: null, conso: 'melangeuse'},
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

/* ---------- actions ---------- */
function mod_stocks_etat_(u, p) { return stocksEtat_(u, {}); }

function mod_stocks_releve_(u, p) {
  var R = stocksReglages_(), s = (R.silos || []).filter(function (x) { return x.id === p.id; })[0];
  if (!s) throw new Error("Stock inconnu : " + p.id);
  var kg = stocksNombre_(p.kg, 0, 200000, "Quantité relevée (kg)");
  if (s.capacite_kg && kg > s.capacite_kg * 1.2) throw new Error(s.nom + " : " + kg + " kg, plus que la capacité. Vérifie l'unité.");
  var photoId = stocksPhoto_(p.photo, "Relevés", s.id), tz = stocksTz_();
  if (!photoId && !p.raison) throw new Error("Prends la photo, ou choisis pourquoi tu n'en prends pas.");
  var g = stocksGeste_(p, tz);
  if (!stocksDejaRecu_(stocksLireReleves_(tz), s.id, p)) stocksAvecVerrou_(function () {
    stocksAjouter_(STOCKS_ONGLET_RELEVES, STOCKS_ENTETES_RELEVES, [{ Horodatage: g.quand, Date: g.jour, "Prénom": u.prenom, id_stock: s.id, code_ferme: (s.codes || [])[0] || "", valeur: stocksTexte_(p.valeur, 20),
      unite: stocksTexte_(p.unite, 10), kg: kg, photo_id: photoId, raison_sans_photo: stocksTexte_(p.raison, 200), choix_exemple: stocksTexte_(stocksExemple_(p.choixExemple), 100), chiffre_lu: stocksChiffreLu_(p.chiffreLu),
      mots: stocksMotsJour_(g.remarque, stocksDonnees_(R, tz, null, g.jour).B, R, s, g, null, p) }]);
  });
  stocksJournal_(u, "stocks : relevé", s.nom + " : " + kg + " kg" + (photoId ? "" : " (sans photo : " + p.raison + ")"));
  return stocksEtat_(u, {ecrireIds: [s.id]});
}

function mod_stocks_couloir_(u, p) {
  var R = stocksReglages_(), c = (R.couloirs || []).filter(function (x) { return x.id === p.id; })[0];
  if (!c) throw new Error("Silo couloir inconnu : " + p.id);
  var l = stocksNombre_(p.longueurRestante, 0, 200, "Longueur restante (m)");
  var h = (p.hauteurFront === null || p.hauteurFront === undefined || p.hauteurFront === "") ? "" : stocksNombre_(p.hauteurFront, 0.1, 8, "Hauteur du front (m)");
  if (h === "" && !c.hauteur_m) throw new Error("Mesure la hauteur du front (m).");
  if (!c.largeur_m || !c.densite_kg_ms_m3) throw new Error(c.nom + " : largeur et densité à saisir par Kevin dans Réglages.");
  var photoId = stocksPhoto_(p.photo, "Fronts des silos", c.id), tz = stocksTz_();
  if (!photoId && !p.raison) throw new Error("Prends la photo, ou choisis pourquoi tu n'en prends pas.");
  var g = stocksGeste_(p, tz);
  if (!stocksDejaRecu_(stocksLireCouloirs_(tz), c.id, p)) stocksAvecVerrou_(function () {
    stocksAjouter_(STOCKS_ONGLET_COULOIRS, STOCKS_ENTETES_COULOIRS, [{ Horodatage: g.quand, Date: g.jour, "Prénom": u.prenom, id_silo: c.id, code_ferme: (c.codes || [])[0] || "", longueur_restante_m: l,
      hauteur_front_m: h, photo_id: photoId, raison_sans_photo: stocksTexte_(p.raison, 200), choix_exemple: stocksTexte_(stocksExemple_(p.choixExemple), 100),
      mots: stocksMotsJour_(g.remarque, stocksDonnees_(R, tz, null, g.jour).B, R, c, g, null, p) }]);
  });
  stocksJournal_(u, "stocks : front de silo", c.nom + " : " + l + " m restants" + (h !== "" ? ", front " + h + " m" : ""));
  return stocksEtat_(u, {ecrireIds: [c.id]});
}

/* Inventaire des aliments, à la main : une ou plusieurs lignes en un envoi, une par aliment.
   p : {inventaire: id, lignes: [{id, valeur, unite, hauteur, entame, recompte, source, mots, photo, avant}], fini, comptes, pas_comptes}
     avant : {melangeuse: oui | non, camion: oui | non} : ce qui était déjà fait au moment du comptage (réponses de la personne ;
       absent quand l'appli connaît l'heure). Gardé au bout de la colonne « mots », entre crochets : [jour mélangeuse=oui camion=non …].
     unite : kg, t, pct (% plein), sacs, bigbags, bottes ; « m » pour un silo couloir (hauteur = hauteur du front, facultative)
     photo : l'_id de la photo envoyée à part par photos.enregistrer (onglet Photos) ; facultative
     fini : true quand la personne touche « J'ai fini » (une ligne au journal, rien d'autre)
   Tout est vérifié AVANT d'écrire : une ligne fausse = rien d'écrit, la saisie reste « À corriger » sur le téléphone.
   Poids du sac inconnu : le nombre est gardé, kg reste vide. Silo sans largeur, densité ou hauteur : les mètres sont gardés.
   → l'état des stocks + ecarts: [{id, nom, attendu, compte, unite, pct, gros}] (gros écarts seulement) + sans_poids: [id] + prevenus: [prénoms]
   Gros écart : message dans l'appli au valideur (Xavier), au nom de la personne, comme pour la pharmacie. recompte = elle a recompté et confirmé. */
function mod_stocks_inventaire_(u, p) {
  var R = stocksReglages_(), tz = stocksTz_(), g = stocksGeste_(p, tz), inv = stocksTexte_(p.inventaire, 40).replace(/[^\w.-]/g, "");
  var L = Array.isArray(p.lignes) ? p.lignes : [], vus = {};
  if (!L.length && p.fini !== true) throw new Error("Inventaire vide : rien à enregistrer.");
  if (L.length > 60) throw new Error("Trop de lignes en un envoi (60 au plus).");
  var Q = L.map(function (x) {
    var id = String((x && x.id) || ""), s = (R.silos || []).filter(function (y) { return y.id === id; })[0], c = s ? null : (R.couloirs || []).filter(function (y) { return y.id === id; })[0];
    if (!s && !c) throw new Error("Aliment inconnu : " + stocksTexte_(id, 40));
    if (vus[id]) throw new Error((s || c).nom + " est deux fois dans le même envoi.");
    vus[id] = true;
    var q = { id: id, s: s, c: c, jour: g.jour, source: /^(tapé|dit|photo)$/.test(x.source) ? x.source : "tapé", mots: [stocksLitteral_(String(x.mots || "").replace(/[\[\]]/g, " "), 200), g.remarque].filter(String).join(" · "),
              entame: "", hauteur: "" };
    if (c) {
      q.unite = "m"; q.valeur = stocksNombre_(x.valeur, 0, 200, c.nom + ", longueur qui reste (m)");
      if (x.hauteur !== null && x.hauteur !== undefined && x.hauteur !== "") q.hauteur = stocksNombre_(x.hauteur, 0.1, 8, c.nom + ", hauteur du front (m)");
    } else {
      q.unite = String(x.unite || "");
      if (!STOCKS_UNITES[q.unite] || q.unite === "m") throw new Error(s.nom + " : unité inconnue.");
      if (q.unite === "pct" && !s.capacite_kg) throw new Error(s.nom + " : capacité du silo pas connue, le « % plein » ne marche pas.");
      q.valeur = stocksNombre_(x.valeur, 0, q.unite === "pct" ? 110 : q.unite === "t" ? 200 : q.unite === "kg" ? 200000 : 2000, s.nom);
      if (STOCKS_POIDS[q.unite] && x.entame) q.entame = stocksNombre_(x.entame, 0, 0.99, s.nom + ", part entamée");
      q.kg = stocksKg_(s, q.valeur, q.unite, q.entame);
      if (s.capacite_kg && q.kg !== null && q.kg > s.capacite_kg * 1.2) throw new Error(s.nom + " : " + q.kg + " kg, plus que la capacité. Vérifie l'unité.");
    }
    var av = x.avant || {};
    q.avant = { melangeuse: /^(oui|non)$/.test(av.melangeuse) ? av.melangeuse : "", camion: /^(oui|non)$/.test(av.camion) ? av.camion : "" };
    q.photo = x.photo; q.recompte = x.recompte === true;
    return q;
  });
  var D = stocksDonnees_(R, tz, null, g.jour);
  /* même envoi reçu une 2e fois, après l'oubli du cache de 6 h : rien de plus (ni ligne, ni message, ni photo) */
  Q = Q.filter(function (q) { return !stocksDejaRecu_(q.c ? D.B.relevesCouloirs : D.B.releves, q.id, p); });
  var ids = Q.map(function (q) { return q.id; }), ecarts = [], prevenus = [];
  if (Q.length) {
    /* ce que l'appli attendait à l'instant du comptage : stock calculé ce jour-là, moins ce qui suit le comptage */
    var E0 = stocksCalculer_(D.B, R, g.jour), entrees = stocksEntrees_(D.B, R, g.jour);
    var apres = function (codes, r) {
      var j = r.jour || {};
      var so = stocksApres_(D.B.consommations, codes, r, g.jour, j.melangeuse, j.sorti), li = stocksApres_(entrees, codes, r, g.jour, j.camion, j.livre);
      return { sortiApres: so.jour, livreApres: li.jour, doutes: stocksDoutes_(li, so, -1) };
    };
    Q.forEach(function (q) {
      var o = E0[q.c ? "couloirs" : "silos"].filter(function (x) { return x.id === q.id; })[0];
      q.marque = stocksMotsJour_(q.mots, D.B, R, q.s || q.c, g, q.avant, p);
      var ap = apres((q.s || q.c).codes || [], { date: g.jour, heure: Utilities.formatDate(g.quand, tz, "HH:mm:ss"), jour: stocksLireJour_(q.marque) });
      q.sortiApres = ap.sortiApres; q.livreApres = ap.livreApres; q.doutes = ap.doutes;
      var e = o ? stocksEcartInventaire_(o, q) : null;
      if (e && e.gros) { e.id = q.id; e.nom = o.nom; ecarts.push(e); }
      /* déjà compté ce jour-là : même compte renvoyé = pas de 2e message ; compte corrigé, plus loin du calcul = on le dit */
      var v = (q.c ? D.B.relevesCouloirs : D.B.releves).filter(function (r) { return r.id === q.id && r.date === g.jour; }).pop(), vr = v;
      if (v && q.c) v = { valeur: v.longueurRestante, hauteur: v.hauteurFront, unite: "m" };
      var av2 = v ? apres((q.s || q.c).codes || [], vr) : {};
      var ev = v && o ? stocksEcartInventaire_(o, { jour: g.jour, valeur: v.valeur, unite: v.unite, entame: v.entame, hauteur: v.hauteur, sortiApres: av2.sortiApres, livreApres: av2.livreApres, doutes: av2.doutes }) : null, avantGros = !!(ev && ev.gros);
      var memeCompte = !!v && v.unite === q.unite && Number(v.valeur) === q.valeur && (Number(v.entame) || 0) === (Number(q.entame) || 0) && (Number(v.hauteur) || 0) === (Number(q.hauteur) || 0);
      if (e && (e.gros || avantGros) && !(memeCompte && avantGros)) q.message = { nom: o.nom, e: e };
      q.photoId = stocksPhoto_(q.photo, "Inventaires", q.id);
    });
    var base = function (q) { return { Horodatage: g.quand, Date: g.jour, "Prénom": u.prenom, code_ferme: ((q.s || q.c).codes || [])[0] || "", photo_id: q.photoId, source: q.source, mots: q.marque, inventaire: inv }; };
    var lignesS = Q.filter(function (q) { return q.s; }).map(function (q) { var o = base(q); o.id_stock = q.id; o.valeur = q.valeur; o.unite = q.unite; o.kg = q.kg === null ? "" : q.kg; o.entame = q.entame; return o; });
    var lignesC = Q.filter(function (q) { return q.c; }).map(function (q) { var o = base(q); o.id_silo = q.id; o.longueur_restante_m = q.valeur; o.hauteur_front_m = q.hauteur; return o; });
    stocksAvecVerrou_(function () {
      if (lignesS.length) stocksAjouter_(STOCKS_ONGLET_RELEVES, STOCKS_ENTETES_RELEVES, lignesS);
      if (lignesC.length) stocksAjouter_(STOCKS_ONGLET_COULOIRS, STOCKS_ENTETES_COULOIRS, lignesC);
    });
    D.B.releves = stocksLireReleves_(tz); D.B.relevesCouloirs = stocksLireCouloirs_(tz);
    stocksJournal_(u, "stocks : inventaire", Q.map(function (q) { return (q.s || q.c).nom + " : " + stocksTexteCompte_(q.valeur, q.unite, q.entame); }).join(" ; ") + (g.remarque ? " (" + g.remarque + ")" : "")
      + (ecarts.length ? " ; gros écart : " + ecarts.map(function (e) { return e.nom + " (attendu " + e.attendu + ", compté " + e.compte + " " + e.unite + ")"; }).join(", ") : ""));
  }
  Q.forEach(function (q) { if (q.message) stocksPrevenirEcart_(u, q, g, tz).forEach(function (x) { if (prevenus.indexOf(x) < 0) prevenus.push(x); }); });
  if (p.fini === true) stocksJournal_(u, "stocks : inventaire fini", (stocksNombreOuVide_(p.comptes, 0, 200) || 0) + " aliment(s) compté(s), " + (stocksNombreOuVide_(p.pas_comptes, 0, 200) || 0) + " pas compté(s)");
  var E = stocksEtat_(u, { ecrireIds: ids.length ? ids : null, donnees: D });
  E.ecarts = ecarts; E.prevenus = prevenus;
  E.sans_poids = Q.filter(function (q) { return q.s && q.kg === null; }).map(function (q) { return q.id; });
  E.inventaire = inv;
  return E;
}

/* message dans l'appli au valideur (réglage sante.valideurs), au nom de la personne qui a compté (sinon « Messages » le cache) ; jamais de mail.
   Même mécanisme et mêmes mots que pharmaPrevenirEcart_ (Pharmacie.gs). Le valideur qui compte lui-même ne s'écrit pas. */
function stocksPrevenirEcart_(u, q, g, tz) {
  if (typeof santeMessageValideurs_ !== "function") return [];
  var moi = santeNorm_(u.prenom), v = santeValideurs_().map(santeNorm_), e = q.message.e, fr = function (n) { return String(n).replace(".", ","); };
  if (v.length && v.every(function (x) { return x === moi; })) return [];
  var t = "Stocks, inventaire : " + q.message.nom + ". Compté " + stocksTexteCompte_(q.valeur, q.unite, q.entame) + (q.unite === e.unite ? "" : " (" + fr(e.compte) + " " + e.unite + ")") + ", l'appli calculait " + fr(e.attendu) + " " + e.unite + "." +
    (e.gros ? (q.recompte ? " Recompté : c'est bien ça." : " Pas recompté.") : " Ce n'est plus un gros écart (compte corrigé).") + " (" + u.prenom + ", le " + Utilities.formatDate(g.quand, tz, "dd/MM/yyyy") + " à " + Utilities.formatDate(g.quand, tz, "HH:mm") + ")";
  try { return santeMessageValideurs_(t, "stocks", u.prenom); } catch (x) { return []; }   // le comptage est déjà enregistré
}

function mod_stocks_bon_(u, p) {
  var R = stocksReglages_(), tz = stocksTz_();
  var s = p.id === "autre" ? {id: "autre", nom: stocksTexte_(p.autre, 80) || "Autre aliment", codes: []} : (R.silos || []).filter(function (x) { return x.id === p.id; })[0];
  if (!s) throw new Error("Aliment inconnu : " + p.id);
  var kg = stocksNombre_(p.kg, 1, 40000, "Quantité du bon (kg)");
  var date = String(p.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Date du bon invalide.");
  var photoId = stocksPhoto_(p.photo, "Bons de livraison", date + " " + s.id);
  if (!photoId && !p.raison) throw new Error("Prends le bon en photo, ou choisis pourquoi tu n'en prends pas.");
  var L = stocksLivraisons_();
  var bon = {date: date, id: s.id, code: (s.codes || [])[0] || "", kg: kg, nBon: stocksTexte_(p.nBon, 40), par: u.prenom};
  var cp = s.id === "autre" ? {statut: "inconnue", texte: "Aliment hors liste : Kevin regardera."} : stocksComparerBon_(bon, L.lignes, s.codes || [], R);
  var g = stocksGeste_(p, tz);   // heure du geste : c'est elle qui dit si le camion est passé avant ou après un comptage du même jour
  var deja = stocksLignesBons_(tz).some(function (b) { return b.id === s.id && b.date === date && b.kg === kg && b.nBon === bon.nBon && b.quand && Math.abs(b.quand - g.quand) < 20000 && p._cree; });   // même envoi reçu deux fois : personne ne remplit deux bons en 20 secondes
  if (!deja) stocksAvecVerrou_(function () {
    stocksOnglet_(STOCKS_ONGLET_BONS, ["Horodatage", "date_bon", "Prénom", "id_stock", "code_ferme", "aliment_autre", "quantite_lue", "unite", "kg", "n_bon", "chiffre_lu", "photo_id", "raison_sans_photo", "statut_a_l_envoi", "livraison_connue_kg", "ecart_pct"])
      .appendRow([g.quand, date, u.prenom, s.id, bon.code, s.id === "autre" ? s.nom : "", stocksTexte_(p.valeur, 20), stocksTexte_(p.unite, 10), kg, bon.nBon,
                  stocksChiffreLu_(p.chiffreLu), photoId, stocksTexte_(p.raison, 200), cp.statut,
                  cp.livraison ? cp.livraison.kg : "", cp.ecartPct === null || cp.ecartPct === undefined ? "" : cp.ecartPct].map(caseApi_));
  });
  /* la personne a dit, sur le bon, si le camion était déjà dans le silo au dernier comptage */
  if (!deja && p.dejaCompte && s.id !== "autre") {
    var pareils = stocksLignesBons_(tz).filter(function (b) { return stocksCleCamion_("b", b) === stocksCleCamion_("b", bon); }).length;
    stocksNoterCamion_(u, s, stocksCleCamion_("b", bon) + (pareils > 1 ? "#" + pareils : ""), p.dejaCompte.reponse, p.dejaCompte.comptage, g, p);
  }
  stocksJournal_(u, "stocks : bon de livraison", s.nom + " : " + kg + " kg (" + cp.statut + ")");
  var E = stocksEtat_(u, {livraisons: L});
  E.bon = {nom: s.nom, date: date, id: s.id, kg: kg, nBon: bon.nBon, comparaison: cp};
  return E;
}

/* réponse à « Ce camion était-il déjà dans le silo quand tu as compté ? » : {id, cle, reponse: oui | non, comptage} → l'état des stocks */
function mod_stocks_camion_(u, p) {
  var R = stocksReglages_(), s = (R.silos || []).filter(function (x) { return x.id === p.id; })[0];
  if (!s) throw new Error("Aliment inconnu : " + stocksTexte_(p.id, 40));
  if (!stocksNoterCamion_(u, s, p.cle, p.reponse, p.comptage, stocksGeste_(p, stocksTz_()), p)) throw new Error("Réponse pas comprise : touche Oui ou Non.");
  stocksJournal_(u, "stocks : camion", s.nom + " : " + String(p.cle).slice(2, 100) + (p.reponse === "oui" ? " déjà dans le silo" : " pas encore dans le silo") + " au comptage du " + p.comptage);
  return stocksEtat_(u, {ecrireIds: [s.id]});
}
function stocksNoterCamion_(u, s, cle, reponse, comptage, g, p) {
  cle = String(cle || ""); comptage = String(comptage || "").trim();
  var code = cle.split("|")[1];
  if (!/^[bf]:\d{4}-\d{2}-\d{2}\|[A-Z0-9]*\|[\d.]+\|[A-Z0-9]*(#\d+)?$/.test(cle) || (s.codes || []).indexOf(code) < 0 || !/^(oui|non)$/.test(reponse) || !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(comptage)) return false;
  var envoi = stocksEnvoi_(p), T = stocksTable_(STOCKS_ONGLET_CAMIONS), i = T.h.indexOf("envoi");
  if (envoi && i >= 0 && T.v.some(function (r) { return String(r[i]) === envoi; })) return true;   // même envoi reçu deux fois
  /* « compté le … » : en texte, pour que Google n'en fasse pas une date */
  stocksAvecVerrou_(function () { stocksAjouter_(STOCKS_ONGLET_CAMIONS, STOCKS_ENTETES_CAMIONS, [{ Horodatage: g.quand, "Prénom": u.prenom, id_stock: s.id, camion: cle, comptage: "compté le " + comptage, deja_dans_le_silo: reponse, envoi: envoi }]); });
  return true;
}
function stocksLireCamions_(tz) {
  var T = stocksTable_(STOCKS_ONGLET_CAMIONS), i = function (n) { return T.h.indexOf(n); };
  return T.v.map(function (r) {
    var q = r[i("horodatage")], c = String(r[i("comptage")] || "").replace(/^compté le /, "");
    return { cle: String(r[i("camion")] || ""), reponse: String(r[i("deja_dans_le_silo")] || ""), comptage: c.length === 10 ? c + " " : c, quand: q instanceof Date ? Utilities.formatDate(q, tz, "yyyy-MM-dd HH:mm:ss") : "" };
  }).filter(function (x) { return x.cle && x.quand; });
}

function mod_stocks_reglages_(u, p) {
  if (!stocksEstKevin_(u)) throw new Error("Seul Kevin change les réglages des stocks.");
  var N = p.reglages || {}, D = STOCKS_DEFAUTS, out = {};
  ["marge_jours", "conso_jours", "ecart_releve_pct", "ecart_bon_pct", "ecart_couloir_pct", "analyse_t_ms"].forEach(function (k) {
    out[k] = stocksNombre_(N[k] === undefined ? D[k] : N[k], 0, 1000, k);
  });
  out.report_min_t_ms = stocksNombre_(N.report_min_t_ms === undefined ? D.report_min_t_ms : N.report_min_t_ms, -5000, 5000, "report_min_t_ms");
  out.delais_fournisseurs = {};   // S2 : délais par fournisseur (jours)
  var dl = N.delais_fournisseurs || D.delais_fournisseurs;
  Object.keys(dl).slice(0, 20).forEach(function (f) { var n = stocksNombreOuVide_(dl[f], 0, 60); if (f && n !== null) out.delais_fournisseurs[stocksTexte_(f, 40)] = n; });
  out.recoltes = {};   // S4 : prochaine récolte par fourrage (« MM-JJ » ou « AAAA-MM-JJ »)
  var rc = N.recoltes || D.recoltes;
  Object.keys(rc).slice(0, 10).forEach(function (f) { var v = String(rc[f] || "").trim(); if (/^(\d{4}-)?\d{2}-\d{2}$/.test(v)) out.recoltes[stocksTexte_(f, 20)] = v; });
  out.conso_jours = Math.max(1, Math.round(out.conso_jours));
  out.conso_source = N.conso_source === "reel" ? "reel" : "ration";   // v0.5
  out.fichier_date = N.fichier_date === "camion" ? "camion" : "inconnue";
  out.effectifs_lots = {};   // v0.5 : lot → colonnes de l'export Horizon des effectifs
  var el = N.effectifs_lots || D.effectifs_lots;
  Object.keys(el).slice(0, 20).forEach(function (lot) { if (/^[A-Z0-9_]{2,30}$/.test(lot)) out.effectifs_lots[lot] = (Array.isArray(el[lot]) ? el[lot] : String(el[lot] || "").split(/\s*[;+]\s*/)).map(function (x) { return stocksTexte_(x, 60).trim(); }).filter(String).slice(0, 6); });
  out.silos = (N.silos || D.silos).map(function (s) {
    return {id: stocksTexte_(s.id, 30), nom: stocksTexte_(s.nom, 80), codes: (s.codes || []).map(function (c) { return stocksTexte_(c, 8).toUpperCase(); }).filter(String),
            lieu: stocksTexte_(s.lieu, 30), capacite_kg: stocksNombreOuVide_(s.capacite_kg, 0, 100000),
            mesure: ["kg", "t", "pct", "sacs", "bigbags", "bottes", "choix"].indexOf(s.mesure) >= 0 ? s.mesure : "kg",
            poids_sac_kg: stocksNombreOuVide_(s.poids_sac_kg, 0.1, 100), poids_bigbag_kg: stocksNombreOuVide_(s.poids_bigbag_kg, 1, 3000), poids_botte_kg: stocksNombreOuVide_(s.poids_botte_kg, 1, 2000), fournisseur: stocksTexte_(s.fournisseur, 40),
            delai_livraison_j: stocksNombreOuVide_(s.delai_livraison_j, 0, 60), conso: s.conso === "robot" || s.conso === "aucune" ? s.conso : "melangeuse"};
  });
  /* La MS se change dans l'écran Ration : celle envoyée par l'écran Réglages est ignorée, l'enregistrée est gardée. */
  var anciens = stocksReglagesEnregistres_().couloirs || [];
  out.couloirs = (N.couloirs || D.couloirs).map(function (c) {
    var ancien = anciens.filter(function (x) { return x.id === c.id; })[0] || {}, m = stocksMs_(c);
    var dateOk = function (v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null; };
    return {id: stocksTexte_(c.id, 30), nom: stocksTexte_(c.nom, 80), codes: (c.codes || []).map(function (x) { return stocksTexte_(x, 8).toUpperCase(); }).filter(String),
            type: stocksTexte_(c.type, 20), lieu: stocksTexte_(c.lieu, 30), ferme: !!c.ferme, compter_report: c.compter_report !== false, ouverture: dateOk(c.ouverture), saisie_kevin: !!c.saisie_kevin,
            longueur_m: stocksNombreOuVide_(c.longueur_m, 0, 300), largeur_m: stocksNombreOuVide_(c.largeur_m, 0, 60), hauteur_m: stocksNombreOuVide_(c.hauteur_m, 0, 10),
            densite_kg_ms_m3: stocksNombreOuVide_(c.densite_kg_ms_m3, 0, 600), ms_pct: stocksNombreOuVide_(ancien.ms_pct, 0, 100),
            recolte_t_ms: stocksNombreOuVide_(c.recolte_t_ms, 0, 20000), recolte_estimee_t_ms: stocksNombreOuVide_(c.recolte_estimee_t_ms, 0, 20000), analyse_date: dateOk(m && m.date ? ancien.analyse_date : c.analyse_date)};
  });
  stocksEcrireReglages_(out);
  stocksJournal_(u, "stocks : réglages", "réglages des stocks modifiés");
  return stocksEtat_(u, {});
}

/* À déclencher chaque soir (déclencheur horaire installé par Kevin, après le dépôt du fichier de Claude Arvorik) :
   écrit Stocks_calcules pour le jour et note les nouvelles alertes (le message à Kevin part via le socle s'il le permet). */
function stocksQuotidien() {
  var E = stocksEtat_({prenom: "automatique", role: "systeme"}, {ecrireTout: true});
  if (typeof envoyerMessageApi_ === "function")
    (E.alertes || []).filter(function (a) { return a.nouvelle && a.niveau === "urgent"; }).forEach(function (a) {   // v0.5 : rouge = message, orange = liste
      envoyerMessageApi_({prenom: "Appli"}, {a: "kevin", texte: "Stocks : " + a.texte, lien: "stocks"});
    });
  return E.alertes.length + " alerte(s)";
}

/* ---------- calcul de l'état ---------- */
/* jour : jour du comptage qu'on est en train d'enregistrer (il peut arriver un autre jour) */
function stocksDonnees_(R, tz, livraisons, jour) {
  var L = livraisons || stocksLivraisons_(), PV = stocksPrevisionServeur_(R), S = stocksLireReleves_(tz), F = stocksLireCouloirs_(tz);
  var C = stocksConsommations_(tz, stocksJoursComptes_(R, S, F, [stocksAuj_(tz), jour]));
  return {L: L, PV: PV, B: {livraisons: L.lignes, consommations: C, enCours: C.enCours || [], releves: S, relevesCouloirs: F,
          bons: stocksBonsPourCalcul_(tz), prevision: PV.prevision}};
}
function stocksEtat_(u, opt) {
  opt = opt || {};
  var tz = stocksTz_(), auj = stocksAuj_(tz), R = stocksReglages_();
  var D = opt.donnees || stocksDonnees_(R, tz, opt.livraisons), L = D.L, PV = D.PV, B = D.B;
  var E = stocksCalculer_(B, R, auj);
  E.maj = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm");
  E.livraisonsFichier = L.fichier;
  E.effectifs = PV.effectifs ? {date: PV.effectifs.date, source: PV.effectifs.source, fichier: PV.effectifs.fichier} : null;
  if (L.erreur) E.alertes.push({id: "fichier-" + auj, niveau: "info", type: "livraison", texte: L.erreur});
  PV.erreurs.forEach(function (t, i) { E.alertes.push({id: "prevision-" + i + "-" + auj, niveau: "info", type: "prevision", texte: t}); });
  var noms = Object.create(null);
  (R.silos || []).forEach(function (s) { (s.codes || []).forEach(function (c) { noms[c] = s.nom; }); });
  var de7 = stocksJour_(auj, -7);
  E.livraisonsRecentes = L.lignes.filter(function (l) { return l.date >= de7 && l.date <= auj && noms[l.code]; })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 15)
    .map(function (l) { return {date: l.date, code: l.code, nom: noms[l.code], kg: l.kg, bon: l.bon, fournisseur: l.fournisseur}; });
  E.bons = stocksLireBons_(tz, R, L.lignes);
  E.reglages = stocksFusionner_(R);
  stocksMarquerAlertes_(E.alertes);
  if (opt.ecrireTout || opt.ecrireIds || stocksPremierCalculDuJour_(auj)) stocksEcrireCalcules_(E, auj, opt.ecrireTout || !opt.ecrireIds ? null : opt.ecrireIds, B.releves, B.relevesCouloirs, R);
  return E;
}

/* ---------- v0.5 : consommation prévue = ration validée × effectif Horizon ---------- */
function stocksPrevisionServeur_(R) {
  var out = {prevision: null, effectifs: null, erreurs: []}, ration = null;
  try { if (typeof mel_rationValidee_ === "function") ration = mel_rationValidee_(); }
  catch (e) { out.erreurs.push("Ration validée illisible (" + String(e.message || e).slice(0, 120) + ") : jours restants à la distribution réelle."); }
  out.effectifs = stocksEffectifsHorizon_();
  if (out.effectifs.erreur) out.erreurs.push(out.effectifs.erreur);
  if (ration) out.prevision = stocksPrevoir_(ration, out.effectifs.date ? out.effectifs : null, R);
  return out;
}
/* Dernier export Horizon « Effectifs par catégorie et troupeau, jour par jour » (colonnes « Troupeau – Catégorie »),
   sinon le dernier inventaire Horizon (Etat de production). LECTURE SEULE. → {date, source, fichier, valeurs, erreur} */
function stocksEffectifsHorizon_() {
  var c = CacheService.getScriptCache(), k = "stocks_effectifs_v1", s = c.get(k);
  if (s) { try { return JSON.parse(s); } catch (x) {} }
  var out = {date: null, source: "", fichier: null, valeurs: {}, erreur: ""}, tz = stocksTz_(), auj = stocksAuj_(tz);
  try {
    var dossier = null, id = PropertiesService.getScriptProperties().getProperty("STOCKS_DOSSIER_EFFECTIFS");
    if (id) dossier = DriveApp.getFolderById(id);
    else { var it = DriveApp.getFoldersByName(STOCKS_DOSSIER_EFFECTIFS_NOM); if (it.hasNext()) dossier = it.next(); }
    if (!dossier) throw new Error("dossier « " + STOCKS_DOSSIER_EFFECTIFS_NOM + " » introuvable (propriété STOCKS_DOSSIER_EFFECTIFS)");
    var eff = null, inv = null, files = dossier.getFiles();
    var plusRecent = function (a, b) { if (!a) return b; var da = (a.getName().match(/^\d{4}-\d{2}-\d{2}/) || [""])[0], db = (b.getName().match(/^\d{4}-\d{2}-\d{2}/) || [""])[0];
      return db > da || (db === da && b.getLastUpdated() > a.getLastUpdated()) ? b : a; };
    while (files.hasNext()) {
      var f = files.next(), n = stocksCle_(f.getName());
      if (n.indexOf("effectifs_par_categorie") >= 0) eff = plusRecent(eff, f);
      else if (n.indexOf("inventaire") >= 0) inv = plusRecent(inv, f);
    }
    if (eff) {
      var t = stocksTableFichier_(eff), h = null, der = null;
      for (var i = 0; i < t.length; i++) {
        if (!h) { if (stocksCle_(t[i][0]) === "date") h = t[i]; continue; }
        var d = stocksIso_(t[i][0], tz);
        if (d && d <= auj && (!der || d >= der.d)) der = {d: d, r: t[i]};
      }
      if (!h || !der) throw new Error("export « " + eff.getName() + " » sans colonne Date ou sans jour");
      h.forEach(function (x, j) { var v = stocksNum_(der.r[j]); if (j > 0 && x && v !== null) out.valeurs[String(x).trim()] = v; });
      out.date = der.d; out.fichier = eff.getName(); out.source = "Horizon, effectifs du " + der.d.slice(8, 10) + "/" + der.d.slice(5, 7);
    } else if (inv) {
      var T = stocksTableFichier_(inv), H = (T[0] || []).map(stocksCle_), ce = H.indexOf("etat_de_production");
      if (ce < 0) throw new Error("inventaire « " + inv.getName() + " » sans colonne « Etat de production »");
      var cat = {en_lactation: "Bréhand – Vache en lait", tarissement: "Bréhand – Tarie", genisses: "Bréhand – Génisse"};   // l'inventaire ne couvre que Bréhand
      for (var r = 1; r < T.length; r++) { var cc = cat[stocksCle_(T[r][ce])]; if (cc) out.valeurs[cc] = (out.valeurs[cc] || 0) + 1; }
      out.date = (inv.getName().match(/^\d{4}-\d{2}-\d{2}/) || [Utilities.formatDate(inv.getLastUpdated(), tz, "yyyy-MM-dd")])[0];
      out.fichier = inv.getName(); out.source = "inventaire Horizon du " + out.date.slice(8, 10) + "/" + out.date.slice(5, 7);
    } else throw new Error("aucun export « Effectifs par catégorie et troupeau » ni inventaire dans le dossier");
    if (stocksNbJours_(out.date, auj) > 7) out.erreur = "Effectifs Horizon du " + out.date.slice(8, 10) + "/" + out.date.slice(5, 7) + " (plus de 7 jours) : l'export du jour manque.";
  } catch (e) { out = {date: null, source: "", fichier: null, valeurs: {}, erreur: "Effectifs Horizon : " + e.message + ". Effectif de la ration utilisé."}; }
  try { c.put(k, JSON.stringify(out), 1800); } catch (x) {}
  return out;
}
/* Google Sheet (1er onglet) ou CSV (virgule ou point-virgule). LECTURE SEULE. */
function stocksTableFichier_(f) {
  var mime = f.getMimeType();
  if (mime === MimeType.GOOGLE_SHEETS) return SpreadsheetApp.openById(f.getId()).getSheets()[0].getDataRange().getValues();
  if (/csv|text\/plain/.test(mime)) {
    var txt = f.getBlob().getDataAsString("UTF-8").replace(/^\uFEFF/, ""), l1 = txt.split("\n")[0];
    return Utilities.parseCsv(txt, (l1.split(";").length > l1.split(",").length) ? ";" : ",");
  }
  throw new Error("format non lu (" + mime + ") : demander un Google Sheet ou un CSV");
}

/* ---------- lecture des livraisons (fichier de Claude Arvorik, lecture seule) ---------- */
function stocksLivraisons_() {
  var c = CacheService.getScriptCache(), k = "stocks_livraisons_v1", s = c.get(k);
  if (s) { try { return JSON.parse(s); } catch (x) {} }
  var out = {fichier: null, lignes: [], erreur: ""};
  try {
    var dossier = null, id = PropertiesService.getScriptProperties().getProperty("STOCKS_DOSSIER_LIVRAISONS");
    if (id) dossier = DriveApp.getFolderById(id);
    else { var it = DriveApp.getFoldersByName(STOCKS_DOSSIER_NOM); if (it.hasNext()) dossier = it.next(); }
    if (!dossier) throw new Error("dossier des livraisons introuvable (propriété STOCKS_DOSSIER_LIVRAISONS à remplir)");
    var f = null, files = dossier.getFiles();
    while (files.hasNext()) {
      var x = files.next(), n = stocksCle_(x.getName());
      if (n.indexOf("livraisons_d_aliments") < 0) continue;
      if (!f || x.getLastUpdated() > f.getLastUpdated()) f = x;
    }
    if (!f) throw new Error("aucun fichier « Livraisons d'aliments (quantités) » dans le dossier 04");
    out.fichier = {nom: f.getName(), maj: Utilities.formatDate(f.getLastUpdated(), stocksTz_(), "dd/MM/yyyy HH:mm")};
    var t, mime = f.getMimeType();
    if (mime === MimeType.GOOGLE_SHEETS) t = SpreadsheetApp.openById(f.getId()).getSheets()[0].getDataRange().getValues();
    else if (/csv|text\/plain/.test(mime)) t = Utilities.parseCsv(f.getBlob().getDataAsString("UTF-8"));
    else throw new Error("format du fichier des livraisons non lu (" + mime + ") : demander un Google Sheet ou un CSV");
    out.lignes = stocksLignesLivraisons_(t, stocksTz_());
  } catch (e) { out.erreur = "Livraisons : " + e.message + ". Stocks calculés sans les dernières livraisons."; }
  try { c.put(k, JSON.stringify(out), 1800); } catch (x) {}
  return out;
}
/* Lit les colonnes par leur nom. Toute colonne de prix ou de montant est ignorée (jamais lue). */
function stocksLignesLivraisons_(t, tz) {
  if (!t || t.length < 2) return [];
  var h = t[0].map(stocksCle_), interdit = /(^|_)(prix|montant|eur|euros|ht|ttc|tva|cout|couts|total_eur|remise)(_|$)/;
  var col = function (noms) { for (var i = 0; i < noms.length; i++) { var j = h.indexOf(noms[i]); if (j >= 0 && !interdit.test(h[j])) return j; } return -1; };
  var cDate = col(["date", "date_livraison", "date_de_livraison"]), cCode = col(["code_ferme", "code"]);
  var cKg = col(["quantite_kg", "kg", "quantite_livree_kg", "poids_kg"]), cT = col(["quantite_t", "tonnes", "quantite_livree_t"]);
  var cQ = col(["quantite_livree", "quantite", "qte"]), cU = col(["unite", "unite_quantite"]);
  var cBon = col(["n_bon", "no_bon", "numero_bon", "bon", "n_bon_de_livraison"]), cF = col(["fournisseur"]), cP = col(["produit", "aliment", "produit_facture"]);
  var texteLigne = function (r) { return r.filter(function (v, i) { return !interdit.test(h[i] || ""); }).join(" ").toLowerCase(); };
  var out = [];
  for (var r = 1; r < t.length; r++) {
    var L = t[r], code = cCode >= 0 ? String(L[cCode] || "").trim().toUpperCase() : "";
    if (!code || /belgique/.test(texteLigne(L))) continue;     // livraisons pour la ferme de Belgique : pas nos silos
    var kg = null;
    if (cKg >= 0 && L[cKg] !== "") kg = stocksNum_(L[cKg]);
    else if (cT >= 0 && L[cT] !== "") kg = stocksNum_(L[cT]) * 1000;
    else if (cQ >= 0) {
      var q = stocksNum_(L[cQ]), u = cU >= 0 ? String(L[cU] || "").toLowerCase().trim() : "kg";
      if (q !== null) kg = /^(t|tonnes?)$/.test(u) ? q * 1000 : /^kg$/.test(u) ? q : null;   // big bags, sacs… : pas convertis
    }
    var date = cDate >= 0 ? stocksIso_(L[cDate], tz) : "";
    if (kg === null || isNaN(kg) || !date) continue;
    out.push({date: date, code: code, kg: Math.round(kg), bon: cBon >= 0 ? String(L[cBon] || "") : "", fournisseur: cF >= 0 ? String(L[cF] || "") : "", produit: cP >= 0 ? String(L[cP] || "") : ""});
  }
  return out;
}

/* ---------- lecture des onglets de la base ---------- */
function stocksTable_(nom) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return {h: [], v: []};
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  return {h: v[0].map(stocksCle_), v: v.slice(1)};
}
/* Jours dont l'heure des pesées sert au calcul : pour chaque aliment, les 2 derniers jours comptés (et les 2 derniers comptés avec des kilos), plus les jours « refs ».
   → liste de jours. Un comptage vieux de plusieurs mois garde donc toujours l'heure de sa mélangeuse. */
function stocksJoursComptes_(R, releves, couloirs, refs) {
  var out = Object.create(null), par = Object.create(null), S = Object.create(null);   // clés venues de la base : sans propriétés héritées (« constructor »)
  refs = refs.filter(Boolean); refs.forEach(function (d) { out[d] = true; });
  (R.silos || []).forEach(function (s) { S[s.id] = s; });
  var noter = function (cle, d) { if ((par[cle] = par[cle] || []).indexOf(d) < 0) par[cle].push(d); };
  releves.forEach(function (r) {
    noter("s " + r.id, r.date);
    if (r.kg !== null || (S[r.id] && stocksKg_(S[r.id], r.valeur, r.unite, r.entame) !== null)) noter("k " + r.id, r.date);
  });
  couloirs.forEach(function (r) { noter("c " + r.id, r.date); });
  Object.keys(par).forEach(function (cle) { refs.forEach(function (ref) { par[cle].filter(function (d) { return d <= ref; }).sort().slice(-2).forEach(function (d) { out[d] = true; }); }); });
  return Object.keys(out);
}
/* jours : ceux de stocksJoursComptes_ ; absent (Kpi.gs) : calculés ici */
function stocksConsommations_(tz, jours) {
  var T = stocksTable_(STOCKS_ONGLET_CONSO), h = T.h;
  var j = function (n) { for (var i = 0; i < n.length; i++) if (h.indexOf(n[i]) >= 0) return h.indexOf(n[i]); return -1; };
  var cD = j(["date"]), cC = j(["code_ferme", "code"]), cK = j(["kg_brut", "kg_brut_distribue", "kg_distribue", "kg", "quantite_kg", "kg_brut_charge"]);
  if (cD < 0 || cC < 0 || cK < 0) return [];
  var out = [], ids = Object.create(null), cI = j(["id_chargement"]), cM = j(["date_maj"]), HC = cI >= 0 ? stocksHeuresChargements_(tz, jours || stocksJoursComptes_(stocksReglages_(), stocksLireReleves_(tz), stocksLireCouloirs_(tz), [stocksAuj_(tz)])) : Object.create(null);
  T.v.forEach(function (r) {
    var d = stocksIso_(r[cD], tz), k = stocksNum_(r[cK]), c = String(r[cC] || "").trim().toUpperCase();
    if (cI >= 0 && r[cI]) ids[String(r[cI])] = true;
    if (!(d && c && k !== null)) return;   // un écart peut être négatif : poids corrigé par Kevin après « Terminé »
    var ch = cI >= 0 ? HC[String(r[cI])] : null, maj = cM >= 0 ? r[cM] : "";
    out.push({date: d, code: c, kg: k, heure: ch ? stocksHeureDuJour_(ch.codes[c], d) || ch.fin || "" : "", maj: maj instanceof Date ? Utilities.formatDate(maj, tz, "yyyy-MM-dd HH:mm:ss") : String(maj || "")});
  });
  /* mélangeuse d'aujourd'hui commencée, pas finie : ses pesées sont sorties du silo, pas encore dans Consommations_jour */
  var auj = stocksAuj_(tz); out.enCours = [];
  Object.keys(HC).forEach(function (id) {
    if (!ids[id] && HC[id].date === auj && !HC[id].fin) Object.keys(HC[id].kg).forEach(function (c) { out.enCours.push({date: auj, code: c, kg: HC[id].kg[c]}); });
  });
  /* v0.5.9 : les mélangeuses faites dans l'ANCIENNE feuille (Historique rations, lecture seule) sortent aussi du stock,
     sauf celles déjà recopiées dans Consommations_jour (même clé) ; « FOIN » = foin broyé (réglage aliments.alias) */
  if (typeof mel_lireFeuille_ === "function") {
    try {
      var f = mel_lireFeuille_(), noms = Object.create(null), A = typeof mel_alias_ === "function" ? mel_alias_() : {}, nn = typeof mel_norm_ === "function" ? mel_norm_ : function (x) { return String(x || "").toLowerCase().trim(); };
      var vl = typeof mel_appliquerRemplacements_ === "function" ? mel_appliquerRemplacements_(f.ration100 || []) : (f.ration100 || []);
      vl.forEach(function (a) { if (a.code) { noms[nn(a.aliment)] = a.code; if (a.alimentFeuille) noms[nn(a.alimentFeuille)] = a.code; } });
      ((f.premix || {}).compo || []).concat((f.premix || {}).additifs || [], (f.plemy || {}).lignes || []).forEach(function (a) { if (a.code && !noms[nn(a.aliment)]) noms[nn(a.aliment)] = a.code; });
      Object.keys(A).forEach(function (k) { if (A[k] && A[k].code) noms[nn(k)] = String(A[k].code).toUpperCase(); });
      (f.histoRations || []).forEach(function (r) {
        if (!/^aliment/i.test(r.type) || !(r.charge > 0) || (r.cle && ids[r.cle])) return;
        var c = noms[nn(r.aliment)]; if (c) out.push({date: r.date, code: String(c).toUpperCase(), kg: r.charge, heure: stocksHeure_(r.heure, tz), source: "ancienne feuille"});
      });
    } catch (e) {}
  }
  return out;
}
/* onglet « Chargements » (écrit par la mélangeuse, lu seulement) : quand chaque aliment est sorti. Heure de sa pesée ; sinon fin du chargement.
   Lu : la colonne des dates, puis seulement les lignes des jours demandés et du lendemain (chargement qui passe minuit), colonnes utiles seulement.
   → {id_chargement: {date, codes: {A027: "2026-12-26 08:12"}, kg: {A027: 500}, fin: "08:40"}} */
function stocksHeuresChargements_(tz, jours) {
  var sh = SpreadsheetApp.getActive().getSheetByName("Chargements"), out = Object.create(null);
  if (!sh || sh.getLastRow() < 2) return out;
  var n = sh.getLastRow() - 1, h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(stocksCle_), i = function (x) { return h.indexOf(x) - c0; }, c0 = 0;
  if (i("id_chargement") < 0 || i("type") < 0 || i("date") < 0) return out;
  var utiles = ["date", "heure", "type", "id_chargement", "code_ferme", "pese_net_kg", "debut", "fin_chargement", "debut_distribution", "fin_distribution"].map(i).filter(function (x) { return x >= 0; });
  var cDate = i("date"), nc = Math.max.apply(null, utiles), veut = {}, iso = {}, blocs = [];
  c0 = Math.min.apply(null, utiles); nc = nc - c0 + 1;
  jours.forEach(function (d) { veut[d] = true; veut[stocksJour_(d, 1)] = true; });
  sh.getRange(2, cDate + 1, n, 1).getValues().forEach(function (r, k) {
    var v = r[0], cle = v instanceof Date ? "d" + v.getTime() : "t" + v, der = blocs[blocs.length - 1];
    if (iso[cle] === undefined) iso[cle] = stocksIso_(v, tz) || "";
    if (!veut[iso[cle]]) return;
    if (der && k - der[1] <= 400) der[1] = k; else blocs.push([k, k]);   // deux jours proches : une seule lecture
  });
  while (blocs.length > 4) {   // jamais plus de 4 lectures : les deux blocs les plus proches n'en font qu'un
    var m = 1; for (var b = 2; b < blocs.length; b++) if (blocs[b][0] - blocs[b - 1][1] < blocs[m][0] - blocs[m - 1][1]) m = b;
    blocs[m - 1][1] = blocs[m][1]; blocs.splice(m, 1);
  }
  blocs.forEach(function (l) { sh.getRange(l[0] + 2, c0 + 1, l[1] - l[0] + 1, nc).getValues().forEach(function (r) {
    var id = String(r[i("id_chargement")] || "").split("#")[0], t = String(r[i("type")]), x = id && (out[id] || (out[id] = {date: "", codes: Object.create(null), kg: Object.create(null), fin: ""})), jour = stocksIso_(r[i("date")], tz);
    if (!x) return;
    x.date = jour || x.date;
    if (t === "fin") {
      var deb = stocksHeure_(r[i("debut")], tz);
      x.fin = stocksHeure_(r[i("fin_chargement")], tz) || stocksHeure_(r[i("debut_distribution")], tz) || stocksHeure_(r[i("fin_distribution")], tz);
      if (x.fin && deb && x.fin < deb) x.fin = stocksPlus24_(x.fin);
    } else if (t === "aliment") {   // une correction porte l'heure de la correction : pas prise
      var c = String(r[i("code_ferme")] || "").toUpperCase(), q = stocksHeure_(r[i("heure")], tz); if (q) q = (jour || "0000-00-00") + " " + q;
      if (c && q && q > (x.codes[c] || "")) x.codes[c] = q;
      if (c && i("pese_net_kg") >= 0) x.kg[c] = (x.kg[c] || 0) + (stocksNum_(r[i("pese_net_kg")]) || 0);
    }
  }); });
  return out;
}
/* une mélangeuse garde la date de son DÉBUT : un aliment pesé après minuit porte « 24:05 », donc après tout comptage de la veille */
function stocksPlus24_(h) { return (Number(h.slice(0, 2)) + 24) + h.slice(2); }
function stocksHeureDuJour_(q, d) { return !q ? "" : q.slice(0, 10) > d ? stocksPlus24_(q.slice(11)) : q.slice(11); }
function stocksHeure_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, "HH:mm");
  var m = /^'?(\d{1,2})[:hH](\d{2})/.exec(String(v || "").trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? ("0" + m[1]).slice(-2) + ":" + m[2] : "";
}
/* ce qui accompagne un comptage, au bout de « mots » : [jour mélangeuse=oui camion=non sorti=500 livré=5000 envoi=abc]
   sorti, livré : kilos du jour déjà notés SANS heure au moment du comptage ; envoi : numéro de l'envoi (jamais deux fois la même ligne) */
function stocksMotsJour_(mots, B, R, x, g, avant, p) {
  var codes = x.codes || [], tz = stocksTz_(), quand = Utilities.formatDate(g.quand, tz, "yyyy-MM-dd HH:mm:ss"), a = avant || {}, l = [];
  var sorti = stocksSansHeure_(B.consommations.filter(function (c) { return !c.maj || c.maj <= quand; }), codes, g.jour);
  var livre = g.jour === stocksAuj_(tz) ? stocksSansHeure_(stocksEntrees_(B, R, g.jour), codes, g.jour) : 0;   // reçu un autre jour : le fichier du soir est passé entre-temps
  if (a.melangeuse) l.push("mélangeuse=" + a.melangeuse);
  if (a.camion) l.push("camion=" + a.camion);
  if (sorti) l.push("sorti=" + Math.round(sorti * 10) / 10);
  if (livre) l.push("livré=" + Math.round(livre * 10) / 10);
  if (stocksEnvoi_(p)) l.push("envoi=" + stocksEnvoi_(p));
  return [mots || "", l.length ? "[jour " + l.join(" ") + "]" : ""].filter(String).join(" · ");
}
function stocksLireJour_(mots) {
  var m = /\[jour ([^\]]*)\]\s*$/.exec(String(mots || "")), o = {};
  if (!m) return o;
  m[1].split(" ").forEach(function (x) { var i = x.indexOf("="); if (i > 0) o[{ "mélangeuse": "melangeuse", "livré": "livre" }[x.slice(0, i)] || x.slice(0, i)] = x.slice(i + 1); });
  return o;
}
function stocksEnvoi_(p) { return String((p && p._id) || "").replace(/[^\w.-]/g, "").slice(0, 40); }
function stocksDejaRecu_(releves, id, p) { var e = stocksEnvoi_(p); return !!e && releves.some(function (r) { return r.id === id && r.jour && r.jour.envoi === e; }); }
function stocksLireReleves_(tz) {
  var T = stocksTable_(STOCKS_ONGLET_RELEVES), h = T.h, i = function (n) { return h.indexOf(n); };
  return T.v.map(function (r) {
    return {id: String(r[i("id_stock")]), date: stocksIso_(r[i("date")], tz), heure: r[i("horodatage")] instanceof Date ? Utilities.formatDate(r[i("horodatage")], tz, "HH:mm:ss") : "",
            kg: stocksNum_(r[i("kg")]), valeur: stocksNum_(r[i("valeur")]), unite: String(r[i("unite")] || ""), entame: stocksNum_(r[i("entame")]),
            par: String(r[i("prenom")] || ""), photo: !!r[i("photo_id")], raison: String(r[i("raison_sans_photo")] || ""), jour: stocksLireJour_(r[i("mots")])};
  }).filter(function (r) { return r.date && (r.kg !== null || r.valeur !== null); });   // sans kg : un nombre de sacs dont le poids n'est pas connu
}
function stocksLireCouloirs_(tz) {
  var T = stocksTable_(STOCKS_ONGLET_COULOIRS), h = T.h, i = function (n) { return h.indexOf(n); };
  return T.v.map(function (r) {
    return {id: String(r[i("id_silo")]), date: stocksIso_(r[i("date")], tz), heure: r[i("horodatage")] instanceof Date ? Utilities.formatDate(r[i("horodatage")], tz, "HH:mm:ss") : "",
            longueurRestante: stocksNum_(r[i("longueur_restante_m")]), hauteurFront: stocksNum_(r[i("hauteur_front_m")]), par: String(r[i("prenom")] || ""),
            photo: !!r[i("photo_id")], raison: String(r[i("raison_sans_photo")] || ""), jour: stocksLireJour_(r[i("mots")])};
  }).filter(function (r) { return r.date && r.longueurRestante !== null; });
}
/* v0.5 : bons des 60 derniers jours pour le calcul (comptés seulement si la livraison manque dans le fichier du soir) */
function stocksBonsPourCalcul_(tz) {
  var de = stocksJour_(stocksAuj_(tz), -60);
  var l = stocksLignesBons_(tz).filter(function (b) { return b.date && b.date >= de && b.code && b.kg > 0; });
  l.reponses = stocksLireCamions_(tz);   // voyage avec les bons : Kpi.gs calcule ainsi avec les mêmes réponses, sans changer
  return l;
}
/* heure : celle du bon photographié, seulement s'il a été photographié le jour du bon */
function stocksLignesBons_(tz) {
  var T = stocksTable_(STOCKS_ONGLET_BONS), h = T.h, i = function (n) { return h.indexOf(n); };
  return T.v.map(function (r) {
    var q = r[i("horodatage")] instanceof Date ? r[i("horodatage")] : null, date = stocksIso_(r[i("date_bon")], tz);
    return {date: date, id: String(r[i("id_stock")]), code: String(r[i("code_ferme")] || "").toUpperCase(), kg: stocksNum_(r[i("kg")]), nBon: String(r[i("n_bon")] || ""), quand: q ? q.getTime() : 0, photoJour: q ? Utilities.formatDate(q, tz, "yyyy-MM-dd") : "",
            heure: q && Utilities.formatDate(q, tz, "yyyy-MM-dd") === date ? Utilities.formatDate(q, tz, "HH:mm") : ""};
  });
}
function stocksLireBons_(tz, R, livraisons) {
  var T = stocksTable_(STOCKS_ONGLET_BONS), h = T.h, i = function (n) { return h.indexOf(n); };
  return T.v.slice(-20).reverse().map(function (r) {
    var id = String(r[i("id_stock")]), s = (R.silos || []).filter(function (x) { return x.id === id; })[0];
    var b = {date: stocksIso_(r[i("date_bon")], tz), id: id, code: String(r[i("code_ferme")] || ""), kg: stocksNum_(r[i("kg")]), nBon: String(r[i("n_bon")] || ""),
             par: String(r[i("prenom")] || ""), nom: s ? s.nom : (String(r[i("aliment_autre")] || "") || "Autre aliment")};
    b.comparaison = s ? stocksComparerBon_(b, livraisons, s.codes || [], R) : {statut: "inconnue", texte: "Aliment hors liste : Kevin regardera."};
    return b;
  });
}

/* ---------- écritures : Stocks_calcules et alertes ---------- */
function stocksPremierCalculDuJour_(auj) {
  var P = PropertiesService.getScriptProperties();
  if (P.getProperty("STOCKS_CALC_JOUR") === auj) return false;
  P.setProperty("STOCKS_CALC_JOUR", auj);
  return true;
}
function stocksEcrireCalcules_(E, auj, ids, releves, relevesCouloirs, R) {
  var maj = Utilities.formatDate(new Date(), stocksTz_(), "yyyy-MM-dd HH:mm:ss"), lignes = [];
  var relJour = function (liste, id) { return liste.filter(function (r) { return r.id === id && r.date === auj; }).pop(); };
  E.silos.forEach(function (s) {
    if (ids && ids.indexOf(s.id) < 0) return;
    var r = relJour(releves, s.id), d = s.dernierReleve;
    if (r && r.kg === null) r = null;                         // compté en sacs, poids inconnu : pas de kilos à écrire
    if (s.stockCalcule === null && !r) return;                // rien à dire : pas de ligne vide (372 lignes sans un seul kg au 24/12/2026)
    lignes.push([auj, s.codes[0] || "", s.id, s.stockCalcule === null ? "" : s.stockCalcule, r ? r.kg : "",
                 r && d && d.ecartKg !== undefined ? d.ecartKg : "", s.joursRestants === null ? "" : s.joursRestants, s.commanderAvant || "", maj]);
  });
  E.couloirs.forEach(function (c) {
    if (ids && ids.indexOf(c.id) < 0) return;
    var ms = Number(c.ms_pct) / 100, brut = function (t) { return t === null || t === undefined || !ms ? "" : Math.round(t * 1000 / ms); };
    var r = relJour(relevesCouloirs, c.id);
    if (r && (!c.releve || c.releve.tMs === null)) r = null;   // mètres sans tonnes
    if (brut(c.calc2 !== null ? c.calc2 : c.restantTms) === "" && !r) return;
    lignes.push([auj, c.codes[0] || "", c.id, brut(c.calc2 !== null ? c.calc2 : c.restantTms), r && c.releve ? brut(c.releve.tMs) : "",
                 r && c.releve && c.calc2AuReleve !== undefined ? brut(c.releve.tMs - c.calc2AuReleve) : "", c.joursRestants === null ? "" : c.joursRestants, "", maj]);
  });
  stocksAvecVerrou_(function () {
    var sh = stocksOnglet_(STOCKS_ONGLET_CALC, STOCKS_ENTETES_CALC);
    if (!lignes.length) return;
    stocksPlace_(sh, lignes.length);
    sh.getRange(sh.getLastRow() + 1, 1, lignes.length, STOCKS_ENTETES_CALC.length).setValues(casesApi_(lignes));
  });
}
/* Marque « nouvelle » la première fois qu'une alerte apparaît (toutes les personnes, tous les téléphones) : le message à Kevin part une seule fois. */
function stocksMarquerAlertes_(alertes) {
  if (!alertes.length) return;
  stocksAvecVerrou_(function () {
    var sh = stocksOnglet_(STOCKS_ONGLET_ALERTES, ["date_heure", "id", "niveau", "type", "texte"]), vus = {};
    var n = Math.min(sh.getLastRow() - 1, 1000);
    if (n > 0) sh.getRange(sh.getLastRow() - n + 1, 2, n, 1).getValues().forEach(function (r) { vus[r[0]] = true; });
    var neuves = [];
    alertes.forEach(function (a) { a.nouvelle = !vus[a.id]; if (a.nouvelle) { vus[a.id] = true; neuves.push([new Date(), a.id, a.niveau, a.type, a.texte]); } });
    if (neuves.length) stocksPlace_(sh, neuves.length);
    if (neuves.length) sh.getRange(sh.getLastRow() + 1, 1, neuves.length, 5).setValues(casesApi_(neuves));
  });
}

/* ---------- réglages (modifiables par Kevin) ---------- */
function stocksReglages_() {
  var v = stocksReglagesEnregistres_();
  var R = JSON.parse(JSON.stringify(STOCKS_DEFAUTS));
  if (v && typeof v === "object") for (var k in v) if (v[k] !== null && v[k] !== undefined) R[k] = v[k];
  /* une liste enregistrée avant l'inventaire n'a pas les nouveaux aliments : ils s'ajoutent (même règle que le calcul) */
  var F = stocksFusionner_(R); R.silos = F.silos; R.couloirs = F.couloirs;
  /* L'ancien nom par défaut a pu être enregistré avec les réglages : le nom suit, le réglage enregistré n'est pas touché. */
  (R.silos || []).forEach(function (s) { if (s.nom === "Silo contre atelier – minéral VTLC 1800 Frafat") s.nom = "Silo contre atelier – minéral"; });
  /* La matière sèche retenue (écran Ration) passe avant la valeur enregistrée. Rien trouvé : la valeur enregistrée reste. */
  (R.couloirs || []).forEach(function (c) {
    var m = stocksMs_(c);
    if (!m) return;
    c.ms_pct = m.ms;
    if (m.date) c.analyse_date = m.date;
  });
  return R;
}
/* MS du jour d'un silo couloir selon Aliments.gs : {ms, date de l'analyse ou null}, ou null (fichier absent, code inconnu). */
function stocksMs_(c) {
  if (typeof aliments_ms_ !== "function") return null;
  var d = STOCKS_DEFAUTS.couloirs.filter(function (x) { return x.id === c.id; })[0];
  var code = (c.codes && c.codes[0]) || c.code || (d && d.codes[0]);
  if (!code) return null;
  try {
    var r = aliments_ms_(code, stocksAuj_(stocksTz_())), ms = r ? Number(r.ms) : NaN;
    if (!(ms > 0 && ms <= 100)) return null;
    var date = String(r.dateAnalyse || r.date_analyse || r.analyse_date || "");
    return {ms: ms, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null};
  } catch (e) { return null; }
}
/* Réglage enregistré tel quel (sans les valeurs par défaut ni la MS retenue). */
function stocksReglagesEnregistres_() {
  try {
    var v = typeof reglageApi_ === "function" ? reglageApi_("stocks.reglages", null) : null;
    if (!v) v = PropertiesService.getScriptProperties().getProperty("STOCKS_REGLAGES");
    return (typeof v === "string" ? JSON.parse(v) : v) || {};
  } catch (e) { return {}; }
}
function stocksEcrireReglages_(R) {
  if (typeof reglageEcrireApi_ === "function") reglageEcrireApi_("stocks.reglages", R);
  else PropertiesService.getScriptProperties().setProperty("STOCKS_REGLAGES", JSON.stringify(R));
}

/* ---------- photos : Drive privé de la ferme ---------- */
function stocksPhoto_(photo, sousDossier, nom) {
  if (!photo) return "";
  if (typeof photo === "string") return photo.length < 100 ? photo : "";            // déjà envoyée par le socle : identifiant Drive
  /* le téléphone met un « id » (à lui) sur chaque photo : ce n'est PAS un fichier Drive. L'image, quand elle est là, passe toujours avant. */
  if (!photo.base64) return photo.id ? String(photo.id).slice(0, 100) : "";
  if (typeof enregistrerPhotoApi_ === "function") return enregistrerPhotoApi_(photo, "Stocks/" + sousDossier, nom);
  var b64 = String(photo.base64).replace(/^data:[^,]*,/, "");
  var type = /^image\/(jpeg|png|webp)$/.test(photo.type) ? photo.type : "image/jpeg";
  var blob = Utilities.newBlob(Utilities.base64Decode(b64), type, Utilities.formatDate(new Date(), stocksTz_(), "yyyy-MM-dd HH-mm-ss") + " – " + String(nom).slice(0, 60) + ".jpg");
  return stocksDossier_([STOCKS_PHOTOS_RACINE, "Stocks", sousDossier]).createFile(blob).getId();
}
function stocksDossier_(chemin) {
  var d = DriveApp.getRootFolder();
  chemin.forEach(function (n) { var it = d.getFoldersByName(n); d = it.hasNext() ? it.next() : d.createFolder(n); });
  return d;
}

/* ---------- outils ---------- */
function stocksTz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function stocksAuj_(tz) { return Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"); }
function stocksEstKevin_(u) { return u && (u.role === "kevin" || u.role === "admin"); }
function stocksCle_(h) {
  return String(h || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "_").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
function stocksNum_(v) {
  if (v === null || v === undefined || typeof v === "object" || !String(v).trim()) return null;   // un tableau vide n'est pas 0
  if (typeof v === "number") return v;
  var n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return isNaN(n) ? null : n;
}
function stocksNombre_(v, min, max, quoi) {
  var n = stocksNum_(v);
  if (n === null || n < min || n > max) throw new Error(quoi + " : un nombre entre " + min + " et " + max + ".");
  return n;
}
function stocksNombreOuVide_(v, min, max) { var n = stocksNum_(v); return n === null || n < min || n > max ? null : n; }
/* chiffre lu par l'appareil sur la photo : un nombre, ou rien. Le socle envoie {nombre (dans la case), lu (par l'appareil), texte, confiance}. */
function stocksChiffreLu_(c) {
  var n = c && typeof c === "object" ? (c.lu !== undefined ? c.lu : c.nombre) : c;
  n = typeof n === "object" ? null : stocksNum_(n);
  return n === null ? "" : n;
}
/* texte d'une personne dans une case : jamais pris pour une formule */
function stocksLitteral_(v, n) { var t = stocksTexte_(v, n).replace(/\s+/g, " ").trim(); return /^[=+\-@]/.test(t) ? "'" + t : t; }
/* Jour et heure du GESTE, pas de la réception : une saisie peut attendre le réseau. _cree et _envoi viennent de la même horloge
   (celle du téléphone) : leur différence est le temps d'attente, même si cette horloge est fausse.
   Plus de 7 jours, ou dans le futur : date du jour, et « date à vérifier ». */
function stocksGeste_(p, tz) {
  var now = Date.now(), cree = Number(p && p._cree), envoi = Number(p && p._envoi);
  if (!cree) return { quand: new Date(now), jour: stocksAuj_(tz), remarque: "" };
  var t = envoi ? now - (envoi - cree) : cree;
  if (!(t > now - 7 * 864e5 && t < now + 5 * 60000)) return { quand: new Date(now), jour: stocksAuj_(tz), remarque: "date à vérifier" };
  t = Math.min(t, now);
  return { quand: new Date(t), jour: Utilities.formatDate(new Date(t), tz, "yyyy-MM-dd"), remarque: "" };
}
function stocksTexte_(v, n) { return v === null || v === undefined ? "" : String(v).slice(0, n); }
function stocksExemple_(c) { return c && typeof c === "object" ? (c.titre || c.id || "") : (c || ""); }
function stocksIso_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, "yyyy-MM-dd");
  var s = String(v || "").trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + "-" + m[2] + "-" + m[3];
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  return "";
}
function stocksOnglet_(nom, entetes) {
  if (typeof ongletApi_ === "function") return ongletApi_(nom, entetes);
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(nom);
  if (!sh) { sh = ss.insertSheet(nom); sh.getRange(1, 1, 1, entetes.length).setValues([entetes]).setFontWeight("bold"); sh.setFrozenRows(1); }
  return sh;
}
/* place pour n lignes de plus : un onglet a 1 000 lignes au départ, écrire au-delà avec getRange est une erreur */
function stocksPlace_(sh, n) {
  if (typeof sh.getMaxRows !== "function") return;
  var manque = sh.getLastRow() + n - sh.getMaxRows();
  if (manque > 0) sh.insertRowsAfter(sh.getMaxRows(), manque + 200);
}
/* Ajoute des lignes {en-tête: valeur}, rangées par NOM de colonne. Les en-têtes qui manquent à un onglet plus ancien se posent à droite ; rien ne bouge. */
function stocksAjouter_(nom, entetes, objets) {
  var sh = stocksOnglet_(nom, entetes), n = Math.max(sh.getLastColumn(), 1);
  var h = sh.getRange(1, 1, 1, n).getValues()[0].map(function (x) { return String(x); }), cles = h.map(stocksCle_);
  var neufs = entetes.filter(function (e) { return cles.indexOf(stocksCle_(e)) < 0; });
  if (neufs.length) {
    if (typeof sh.getMaxColumns === "function" && sh.getMaxColumns() < n + neufs.length) sh.insertColumnsAfter(sh.getMaxColumns(), n + neufs.length - sh.getMaxColumns());
    sh.getRange(1, n + 1, 1, neufs.length).setValues(casesApi_([neufs]));
    h = h.concat(neufs); cles = h.map(stocksCle_);
  }
  var lignes = objets.map(function (o) {
    var c = {}, k; for (k in o) c[stocksCle_(k)] = o[k];
    return cles.map(function (x) { return c[x] === undefined || c[x] === null ? "" : c[x]; });
  });
  stocksPlace_(sh, lignes.length);
  sh.getRange(sh.getLastRow() + 1, 1, lignes.length, cles.length).setValues(casesApi_(lignes));
}
function stocksJournal_(u, action, detail) { if (typeof journalApi_ === "function") journalApi_(u, action, detail); }
function stocksAvecVerrou_(f) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw new Error("Une autre opération est en cours. Réessaie dans un instant.");
  try { return f(); } finally { l.releaseLock(); }
}

/* Rôles par défaut (mêmes que modules/stocks.js) : le socle (Api.gs) les applique ; une case cochée par Kevin passe avant. */
function mod_stocks_roles_() { return ["salarie", "chauffeur", "kevin"]; }
