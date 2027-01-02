/* Arvorik v0.6.0 – santé v6 – CONTRAT : constantes et petits outils communs à tous les fichiers de la santé v6.
   JS pur : navigateur, Node (tests) et Apps Script V8 (recopié dans apps-script/Sante6Noyau.gs par outils/sante6_noyau_gs.js).
   Ce fichier est la source unique des noms (actions de l'API, clés de réglages, onglets, types). Voir docs/sante_v6.md.
   Il appartient au chef d'orchestre : un lot qui a besoin d'un changement le demande dans son rapport, il ne le fait pas.
   Aucune donnée de la ferme ici (ni produit, ni dose, ni seuil) : elles viennent du « paquet santé v6 » servi par l'API. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6;
  else if (typeof window !== 'undefined') { window.ARVORIK = window.ARVORIK || {modules: {}}; window.ARVORIK.sante6 = S6; }

  var C = S6.C = {
    VERSION_APPLI: '0.6.1',
    FORMAT_PAQUET: 'arvorik-sante6-1',
    FORMAT_PAQUET_2: 'arvorik-sante6-2',                          // encyclopédie v7 : cartes avec « besoins » (docs § Format 2)
    FORMATS_PAQUET: ['arvorik-sante6-1', 'arvorik-sante6-2'],
    /* faits « de gravité » : le besoin qui en dépend n'est servi que si la réponse est oui ; « non » → appeler, aucune dose
       d'aucun produit du besoin ; sans réponse → la question, aucune dose (défaut P6) */
    FAITS_APPEL: ['etat.mammite_tres_legere'],
    ARBRE_ENTREE: 'A-0',

    /* types de case (paquet.arbres[id].cases[id].t) */
    TYPES_CASE: ['observation', 'question', 'action', 'urgence', 'protocole', 'renvoi', 'fin'],
    /* source d'une réponse dans la trace (Etape.src) */
    SRC: {SALARIE: 'salarie', HORIZON_CONFIRME: 'horizon_confirme', HORIZON_CORRIGE: 'horizon_corrige', MESURE: 'mesure', AUTO: 'auto',
      ROBOT: 'robot',    // robot : case sautée, répondue par une donnée du robot de moins de 24 h (décision G1 de Kevin, 20/12)
      REGLE: 'regle',
      HYPOTHESE: 'hypothese'},   // hypothese : on va droit à la case donnée par l'examen qui tranche (25/12)   // regle : case répondue d'office par une règle de Kevin selon la personne (ex. Mastigram+ : seulement Xavier, 20/12)
    /* valeurs à saisir sur une case (Case.mesures) : clé → {unite, min, max} (bornes de saisie seulement, pas des seuils médicaux) */
    MESURES: {
      temperature_rectale: {titre: 'Température rectale', unite: '°C', min: 30, max: 44},
      temperature_vaginale: {titre: 'Température vaginale', unite: '°C', min: 30, max: 44},
      bhb: {titre: 'BHB', unite: 'mmol/L', min: 0, max: 10},
      poids_kg: {titre: 'Poids', unite: 'kg', min: 20, max: 1200}
    },
    CATEGORIES: ['vache', 'genisse', 'veau'],
    /* qui peut faire un geste (Carte.qui, Ligne.qui) */
    QUI: {SALARIE_FORME: 'salarie_forme', DIRECTION: 'direction', VETERINAIRE: 'veterinaire'},
    /* gestes pour lesquels un salarié est « formé » (réglage sante.v6.formes) et voies qui s'y rattachent */
    GESTES: ['injection', 'intramammaire', 'voie_orale'],
    VOIES: {IM: 'injection', SC: 'injection', IV: 'injection', intramammaire: 'intramammaire', orale: 'voie_orale', bolus: 'voie_orale', drench: 'voie_orale',
      locale: null, intra_uterine: null, pansement: null, autre: null},
    MODES_DOSE: ['par_poids', 'fixe', 'par_quartier', 'par_onglon', 'texte'],
    ETATS_LIGNE: ['ok', 'texte', 'a_completer', 'reserve', 'hors_condition'],
    TYPES_DELAI: ['notice', 'hors_notice', 'ordonnance', 'sans_objet', 'interdit', 'a_completer'],
    STATUTS_CARTE: ['complet', 'a_completer', 'appel_seul'],
    STATUTS_ORDONNANCE: ['recue', 'protocole_de_soins', 'sans_objet', 'a_photographier', 'declaree'],
    STATUTS_PRODUIT: ['garde', 'retire', 'a_finir'],
    /* classes de produit utilisées par les règles S (paquet.produits[id].classes) */
    CLASSES: ['antibiotique', 'ains', 'corticoide', 'sulfamide_tmp', 'diuretique', 'propylene', 'calcium', 'bolus', 'drench', 'sedatif', 'intramammaire', 'antiparasitaire', 'vaccin', 'aliment'],
    TYPES_REGLE: ['interdit', 'association', 'plafond', 'reserve', 'ordonnance', 'fenetre', 'rappel', 'calcul'],
    NIVEAUX_REGLE: ['bloquant', 'avertissement', 'rappel'],
    OPS: ['=', '!=', '<', '<=', '>', '>=', 'vrai', 'faux', 'dans', 'connu', 'inconnu'],
    APPEL: {FORMULE: 'formule', DIRECT: 'direct'},
    ETATS_DECLENCHEUR: ['actif', 'sans_seuil', 'sans_donnee', 'manuel'],

    /* actions de l'API (noms exacts, voir docs/sante_v6.md § API) */
    ACTIONS: {
      PAQUET: 'sante.v6_paquet', COMPLEMENTS: 'sante.v6_complements', ANIMAL: 'sante.v6_animal', TRACE: 'sante.v6_trace', VALIDER: 'sante.v6_valider',
      ADMINISTRATION: 'sante.v6_administration', ARRETER: 'sante.v6_arreter', EN_COURS: 'sante.v6_en_cours',
      REGISTRE: 'sante.v6_registre', ALERTES: 'sante.v6_alertes',
      TROUPEAU_ETAT: 'troupeau.etat', TROUPEAU_SUIVI: 'troupeau.suivi', TROUPEAU_ALERTES: 'troupeau.alertes',
      DIRECTION_ETAT: 'sante_direction.etat', DIRECTION_ORDONNANCE: 'sante_direction.ordonnance',
      DIRECTION_CORRIGE: 'sante_direction.corrige', DIRECTION_RELU: 'sante_direction.relu',
      DIRECTION_CHOISIR: 'sante_direction.choisir',
      PHARMACIE_SYNCHRONISER: 'pharmacie.v6_synchroniser',
      STOCK: 'sante.v6_stock', DATE_PRODUIT: 'sante.v6_date_produit', VELAGE: 'sante.v6_velage'
    },
    /* clés de réglages et leur défaut (Kevin les change dans Administration › Réglages) */
    REGLAGES: {
      'sante.v6.ouvert_pour': 'Kevin ; Xavier',
      'sante.v6.direction': 'Xavier',
      'sante.v6.formes': '',
      'sante.v6.dose_reservee_visible': false,
      'sante.v6.arrondi_ml': 0.5,
      'sante.v6.poids_age_max_j': 60,
      'sante.v6.poids_defaut': '',
      'sante.v6.propylene_max_ml': '',
      'sante.v6.alerte_stock_pour': 'Xavier',          // décision de Kevin du 20/12 (G4) : Xavier seulement
      'sante.v6.reprise_h': 24,
      'sante.v6.prerempli': 'sauter',                 // décision de Kevin du 20/12 (G1) : sauter | confirmer | calendrier
      'sante.v6.securite_robot': 'confirmer',         // questions de SÉCURITÉ : le robot bloque seul, ne débloque jamais seul (Kevin, 20/12) ; « sauter » possible
      'sante.v6.mastigram_pour': 'Xavier',             // plus utilisée depuis le 25/12 (test retiré) ; gardée pour les paquets d'avant
      'sante.v6.traite_recente_h': 12,                 // traite au robot depuis moins de n heures : « est-elle couchée ? » déjà répondue
      'sante.v7.ouverts_depuis': '2027-01-01',          // flacon déjà ouvert sans date connue : compté ouvert depuis ce jour
      'troupeau.passages': '05:00 ; 13:00 ; 17:00',
      'troupeau.seuils': ''
    },
    CLE_QK: function (n) { return 'sante.v6.qk' + (n < 10 ? '0' : '') + n; },   // QK-01 … QK-10 → sante.v6.qk01 … qk10
    /* onglets de la base (créés au premier usage) et propriétés de script */
    ONGLETS: {TRACES: 'Sante6_traces', SOINS: 'Sante6_soins', REGISTRE: 'Sante6_registre', ORDONNANCES: 'Sante6_ordonnances',
      TROUPEAU: 'Sante6_troupeau', CORRECTIONS: 'Sante6_corrections',
      DATES_PRODUITS: 'Pharmacie_dates'},
    PROPRIETES: {PAQUET: 'SANTE6_PAQUET_FICHIER', ORDONNANCES: 'SANTE6_ORDONNANCES_DOSSIER', COMPLEMENTS: 'SANTE6_COMPLEMENTS_FICHIER'},
    /* stockage sur le téléphone */
    STOCKAGE: {BASE_IDB: 'arvorik_sante6', MAGASIN: 'paquet', SESSION: 'arvorik_s6_session_', SOINS: 'arvorik_s6_soins', STOCK: 'arvorik_s6_stock'},
    CACHE_MORCEAU: 90000
  };

  /* ---------- outils purs ---------- */
  var O = S6.outils = S6.outils || {};
  /* « 12,5 » → 12.5 ; null si ce n'est pas un nombre */
  O.num = function (v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
    return isFinite(n) ? n : null;
  };
  /* sans accents, minuscules, espaces simples */
  O.norm = function (s) {
    return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  };
  /* liste « a ; b » (ou tableau) → ['a', 'b'] */
  O.liste = function (v) {
    if (Array.isArray(v)) return v.map(function (x) { return String(x).trim(); }).filter(Boolean);
    return String(v === null || v === undefined ? '' : v).split(/\s*[;,]\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
  };
  /* arrondi d'une dose : au pas (0,5 mL par défaut) à partir de 5 mL, au 0,05 mL en dessous (le PDF écrit « 1,25 mL pour
     50 kg » : un pas de 0,1 mL ne le retrouverait pas) ; au plus proche, moitié vers le haut ; calcul en entiers (pas de bruit
     de flottant) ; jamais NaN. Même règle que S6.doses (qui gère en plus le plafond écrit). */
  O.arrondi = function (ml, pas) {
    var x = O.num(ml); if (x === null) return null;
    var p = x < 5 ? 0.05 : (O.num(pas) > 0 ? O.num(pas) : 0.5);
    var u = Math.round(x * 1e6), q = Math.round(p * 1e6);
    return Math.round(Math.floor((u + q / 2) / q) * q) / 1e6;
  };
  /* nombre à la française, sans zéro inutile : 17.5 → « 17,5 » ; 1.25 → « 1,25 » ; 70 → « 70 ».
     dec donné : nombre exact de décimales (2.5, 2 → « 2,50 »). */
  O.fr = function (n, dec) {
    var x = O.num(n); if (x === null) return '';
    if (dec !== undefined) return x.toFixed(dec).replace('.', ',');
    return (Math.round(x * 100) / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
  };
  /* instant ISO + des heures → instant (objet Date) ; arrondi à l'heure pleine suivante si demandé */
  O.ajouterHeures = function (iso, h, heurePleine) {
    var d = new Date(new Date(iso).getTime() + Number(h) * 3600000);
    if (heurePleine && (d.getMinutes() || d.getSeconds() || d.getMilliseconds())) { d.setMinutes(0, 0, 0); d = new Date(d.getTime() + 3600000); }
    return d;
  };
  /* identifiant créé par le téléphone (écritures rejouables) : s_…, d_…, a_… */
  O.uid = function (prefixe) {
    return (prefixe || 'x') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };
  /* lit un fait dans le contexte : « animal.gestation_j », « etat.couchee », « utilisateur.direction » ;
     les réponses aux questions de sécurité (contexte.reponses_securite) passent avant ; undefined → null (inconnu) */
  O.fait = function (contexte, chemin) {
    var rs = (contexte && contexte.reponses_securite) || {};
    if (Object.prototype.hasOwnProperty.call(rs, chemin) && rs[chemin] !== null && rs[chemin] !== undefined) return rs[chemin];
    /* « reglage_pour.<clé d'un réglage de prénoms> » : la personne est-elle dans la liste de ce réglage ? (true, false, ou null si le
       prénom est inconnu) ; ex. reglage_pour.sante.v6.mastigram_pour (décision de Kevin du 20/12 : le test seulement par Xavier) */
    if (String(chemin).indexOf('reglage_pour.') === 0) {
      var cle = String(chemin).slice(13), regl = (contexte && contexte.reglages) || {}, u = (contexte && contexte.utilisateur) || {};
      return C.pour(Object.prototype.hasOwnProperty.call(regl, cle) ? regl[cle] : undefined, u.prenom, cle);
    }
    var o = contexte, parts = String(chemin).split('.');
    for (var i = 0; i < parts.length; i++) { if (o === null || o === undefined || typeof o !== 'object') { o = null; break; } o = o[parts[i]]; }
    /* une vache dont on sait qu'elle n'est pas pleine a 0 jour de gestation (sert aux lignes « non gestante ou moins de n jours ») */
    if ((o === undefined || o === null) && chemin === 'animal.gestation_j' && O.fait(contexte, 'animal.gestante') === false) return 0;
    return o === undefined ? null : o;
  };
  /* copie du contexte où les réponses évidentes sont déjà données dans reponses_securite (sinon le contrôle « confirmer » les
     redemande) : un veau n'est ni pleine ni en lactation, une génisse n'a jamais vêlé (9999 j). N'écrase jamais une réponse déjà
     donnée ; le faire deux fois ne change rien. */
  O.contexteSur = function (contexte) {
    var c = {}, rs = {}, k;
    for (k in contexte || {}) if (Object.prototype.hasOwnProperty.call(contexte, k)) c[k] = contexte[k];
    for (k in c.reponses_securite || {}) if (Object.prototype.hasOwnProperty.call(c.reponses_securite, k)) rs[k] = c.reponses_securite[k];
    var cat = O.norm(O.fait(c, 'animal.categorie') || '');
    var evidences = cat === 'veau' ? {'animal.gestante': false, 'animal.gestation_j': 0, 'animal.jours_lactation': 9999}
      : cat === 'genisse' ? {'animal.jours_lactation': 9999} : {};
    Object.keys(evidences).forEach(function (f) { if (rs[f] === null || rs[f] === undefined) rs[f] = evidences[f]; });
    c.reponses_securite = rs;
    return c;
  };
  /* évalue une condition {fait, op, valeur} : true, false, ou null si le fait est inconnu */
  O.condition = function (contexte, c) {
    var v = O.fait(contexte, c.fait), op = c.op || '=', w = c.valeur;
    if (op === 'connu') return v !== null;
    if (op === 'inconnu') return v === null;
    if (v === null) return null;
    if (op === 'vrai') return v === true || v === 'oui';
    if (op === 'faux') return v === false || v === 'non';
    if (op === 'dans') return Array.isArray(w) && w.indexOf(v) >= 0;
    if (op === '=') return v === w || (O.num(v) !== null && O.num(v) === O.num(w));
    if (op === '!=') return !(v === w || (O.num(v) !== null && O.num(v) === O.num(w)));
    var a = O.num(v), b = O.num(w); if (a === null || b === null) return null;
    return op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : op === '>=' ? a >= b : null;
  };
  /* toutes les conditions : true si toutes vraies, false si une est fausse, null si aucune n'est fausse mais une est inconnue */
  O.conditions = function (contexte, liste) {
    var inconnu = false;
    for (var i = 0; i < (liste || []).length; i++) { var r = O.condition(contexte, liste[i]); if (r === false) return false; if (r === null) inconnu = true; }
    return inconnu ? null : true;
  };
  /* la santé v6 est-elle ouverte pour cette personne ? valeur = réglage sante.v6.ouvert_pour (texte) ; même règle des deux côtés.
     « non » : personne (retour arrière, Kevin compris) ; « tous » : tout le monde ; sinon liste de prénoms (Kevin toujours). */
  C.ouvert = function (valeur, prenom, role) {
    var v = valeur === undefined || valeur === null || valeur === '' ? C.REGLAGES['sante.v6.ouvert_pour'] : valeur;
    var l = O.liste(v).map(O.norm);
    if (l.length === 1 && (l[0] === 'non' || l[0] === 'personne')) return false;
    if (l.length === 1 && (l[0] === 'tous' || l[0] === 'oui')) return true;
    if (role === 'kevin' || role === 'admin') return true;
    return l.indexOf(O.norm(prenom)) >= 0;
  };
  /* Kevin, ou un prénom du réglage sante.v6.direction : voit tout, peut faire les gestes réservés */
  C.direction = function (valeur, prenom, role) {
    if (role === 'kevin' || role === 'admin') return true;
    var v = valeur === undefined || valeur === null || valeur === '' ? C.REGLAGES['sante.v6.direction'] : valeur;
    return O.liste(v).map(O.norm).indexOf(O.norm(prenom)) >= 0;
  };

  /* la personne est-elle dans la liste d'un réglage « prénoms » (ex. sante.v6.mastigram_pour) ? valeur vide → défaut du contrat
     (S6.C.REGLAGES[cle]) ; « tous » : tout le monde ; « non » ou « personne » : personne ; sinon liste de prénoms. Pas de place
     d'office pour Kevin (à la différence de C.ouvert) : la liste dit exactement qui. Prénom inconnu → null (on ne sait pas). */
  C.pour = function (valeur, prenom, cle) {
    var v = valeur === undefined || valeur === null || String(valeur).trim() === '' ? (cle ? C.REGLAGES[cle] : '') : valeur;
    var l = O.liste(v).map(O.norm);
    if (l.length === 1 && (l[0] === 'tous' || l[0] === 'oui')) return true;
    if (!l.length || (l.length === 1 && (l[0] === 'non' || l[0] === 'personne'))) return false;
    if (prenom === undefined || prenom === null || String(prenom).trim() === '') return null;
    return l.indexOf(O.norm(prenom)) >= 0;
  };

  /* ---------- voies d'injection et cartes incomplètes : UNE règle, lue par le calcul, le filtre du paquet, l'écran et le serveur ----------
     Décision de Kevin du 20/12 : jamais la veine par un salarié. */
  /* texte d'une voie, prêt à comparer : sans accents, sans majuscules, sans signes invisibles */
  function voieNorm(v) { return String(v === null || v === undefined ? '' : v).normalize('NFKD').replace(/[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  /* la veine, quelle que soit l'écriture : « IV », « I.V. », « i. v. lente », « IVL », « intra-veineuse », « jugulaire », « perfusion »…
     Au moindre doute c'est la veine : « I–V », « I·V », « IVR », « IV x2 », « intra-V », « intravasculaire », « goutte à goutte », « cathéter », « caudale »… */
  C.estVeine = function (v) {
    return /(^|[^a-z0-9])i[^a-z0-9]{0,3}v([^a-z0-9]{0,3}[a-z])?\d*(?![a-z0-9])|(^|[^a-z0-9])i[^a-z0-9]{0,3}v[^a-z0-9]|intra[^a-z0-9]*v(as|$|[^a-z])|vein|venou|jugul|(^|[^a-z])jug(?![a-z])|(^|[^a-z])perf(?![a-z])|perfus|goutte[^a-z0-9]*a[^a-z0-9]*goutte|cathet|caudal/.test(voieNorm(v));
  };
  /* voies connues → leur code (clés de C.VOIES) ; seulement les écritures de l'outil du paquet et les mots de l'écran. Le reste → null */
  var VOIES_ECRITES = {im: 'IM', 'dans le muscle': 'IM', sc: 'SC', 'sous la peau': 'SC', iv: 'IV', intramammaire: 'intramammaire', orale: 'orale', 'par la bouche': 'orale', bolus: 'bolus',
    drench: 'drench', locale: 'locale', cutanee: 'locale', 'sur place': 'locale', 'intra uterine': 'intra_uterine', pansement: 'pansement', autre: 'autre',
    intramusculaire: 'IM', 'intra musculaire': 'IM', 'sous cutanee': 'SC', 'sous cutane': 'SC', 'intra mammaire': 'intramammaire'};
  C.codeVoie = function (v) {
    if (C.estVeine(v)) return 'IV';
    var n = voieNorm(v).replace(/\./g, '').replace(/[\-_]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^[a-z] [a-z]$/.test(n)) n = n.replace(' ', '');                       // « I. M. »
    return Object.prototype.hasOwnProperty.call(VOIES_ECRITES, n) ? VOIES_ECRITES[n] : null;
  };
  /* voie ouverte à un salarié : connue, et pas la veine */
  C.voiePermise = function (v) { var c = C.codeVoie(v); return c !== null && c !== 'IV'; };
  /* voies d'une ligne pour un salarié → {toutes, ouvertes} ; ouvertes vide = aucune voie pour lui : « Appelle Xavier ou Kevin ».
     null : aucune voie écrite sur la ligne (rien à choisir). Une voie inconnue n'est jamais ouverte. */
  C.voiesSalarie = function (l) {
    l = l || {};
    var texte = String(l.voie_texte === null || l.voie_texte === undefined ? '' : l.voie_texte).replace(/\(?\s*jamais (en veine|dans la veine|en iv|iv)\s*\)?/ig, '').trim();
    var ecrite = function (v) { return v !== null && v !== undefined && voieNorm(v) !== '' && voieNorm(v) !== 'autre'; };
    var toutes = (Array.isArray(l.voies) && l.voies.length ? l.voies : [l.voie]).filter(ecrite).map(function (v) { return typeof v === 'string' ? v : '?'; });
    var dites = texte ? texte.split(/\s+ou\s+|\s*,\s*/i).map(function (v) { return v.trim(); }).filter(ecrite) : [], parCode = toutes.length > 0;
    if (!parCode) toutes = dites;
    var liste = Array.isArray(l.voies_salarie) ? l.voies_salarie : null;
    if (!toutes.length) return liste && !liste.length ? {toutes: [], ouvertes: []} : null;
    /* liste fermée : chaque voie dite dans le texte doit être connue ET, s'il y a un code, être l'une des voies du code. Sinon on ne sait pas
       laquelle est juste (« 1V », « E.V. », « dans le sang », autre langue, ou « SC » à côté du code IM) : fermée en entier */
    var codes = toutes.map(C.codeVoie);
    if (dites.some(function (v) { var c = C.codeVoie(v); return c === null || (parCode && codes.indexOf(c) < 0); })) return {toutes: toutes, ouvertes: []};
    /* la dose, le rythme ou le détail de la ligne propose la veine, et aucun code ne la dit : même doute */
    if (codes.indexOf('IV') < 0 && [l.dose_texte, l.rythme_texte, l.detail].some(C.proposeVeine)) return {toutes: toutes, ouvertes: []};
    toutes = toutes.filter(function (v, i) { return toutes.indexOf(v) === i; });
    return {toutes: toutes, ouvertes: (liste ? liste.filter(function (v) { return toutes.indexOf(v) >= 0; }) : toutes).filter(C.voiePermise)};
  };
  /* une phrase qui parle de la veine la PROPOSE, sauf si elle l'interdit ou la réserve (« jamais en veine », « en veine : Kevin ou Xavier »,
     « le vétérinaire seulement ») : décision de la direction du 26/12, ces phrases-là restent affichées */
  C.proposeVeine = function (t) {
    return typeof t === 'string' && t.split(/[;|\n]|\.\s/).some(function (x) { return C.estVeine(x) && !/jamais|interdit|ne pas |pas (d.|en|dans|par) |kevin|xavier|veterinaire/.test(voieNorm(x)); });
  };
  /* pour un salarié, une carte dont le statut n'est ni « complet » ni « appel_seul » (ou n'est pas écrit) est incomplète EN ENTIER, même si
     aucune de ses lignes n'est marquée ; une ligne l'est si sa carte l'est, si elle est « à compléter », si elle n'est pas vérifiée, ou s'il
     lui manque son produit, sa dose, sa voie ou un délai. Règle : complet = écrit et vérifiable ; tout le reste est incomplet. */
  C.carteIncomplete = function (carte) { return !!carte && carte.statut !== 'complet' && carte.statut !== 'appel_seul'; };
  C.ligneIncomplete = function (l, carte) {
    return !!l && (C.carteIncomplete(carte) || !!l.a_completer || l.verifie_pdf !== true || (l.masquee !== 'reserve' && C.trous(l).length > 0));   // geste réservé déjà masqué : ses vides sont voulus
  };
  /* ce qui manque à une ligne, même pas marquée → ['produit', 'dose', 'voie', 'délai lait', 'délai viande'] ([] : rien) */
  function troue(t) { return /a[ _\-]*completer/.test(voieNorm(t)); }
  function vide(t) { return typeof t !== 'string' || !/[a-z0-9]/.test(voieNorm(t)) || troue(t); }
  function positif(n) { return typeof n === 'number' && isFinite(n) && n > 0; }
  C.trous = function (l) {
    var r = [], m = l.mode;
    if (vide(l.produit) || vide(l.produit_nom)) r.push('produit');
    /* « à compléter » dans le texte de la carte : levé seulement par une décision de Kevin écrite sur la ligne */
    if ((m === 'par_poids' ? !positif(l.ml_par_kg) : m === 'texte' ? vide(l.dose_texte || l.texte_source) : ['fixe', 'par_quartier', 'par_onglon'].indexOf(m) < 0 || !positif(l.dose_fixe))
      || (m !== 'texte' && vide(l.unite)) || [l.dose_texte, l.rythme_texte, l.detail].some(troue) || (troue(l.texte_source) && vide(l.decision_kevin))) r.push('dose');
    /* « autre » sans rien de plus : un geste (test, pédiluve, talonnette), jamais une quantité à injecter */
    if (vide(l.voie) || troue(l.voie_texte) || (l.voies || []).some(troue) || (l.voie === 'autre' && !(l.voies || []).length && !l.voie_texte && m !== 'texte' && m !== 'par_onglon')) r.push('voie');
    ['lait', 'viande'].forEach(function (k) {
      var d = (l.delai || {})[k], t = d && d.type;
      if (!d || troue(d.texte) || !(t === 'sans_objet' || t === 'interdit' || (['notice', 'hors_notice', 'ordonnance'].indexOf(t) >= 0 && typeof d.h === 'number' && d.h >= 0 && isFinite(d.h)))) r.push('délai ' + k);
    });
    return r;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
