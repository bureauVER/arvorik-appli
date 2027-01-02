/* =====================================================================
   Sante6Noyau.gs – FICHIER GÉNÉRÉ par outils/sante6_noyau_gs.js : NE PAS MODIFIER À LA MAIN.
   Noyau de la santé v6 (v0.6.0), le même code que sur le téléphone : constantes (S6.C), moteur d'arbre, Horizon,
   doses et délais, contrôles de sécurité S-01 à S-12, préparation et filtre du paquet. Le serveur (Sante6.gs) s'en sert pour
   refaire le calcul avant d'enregistrer un soin. Aucune donnée de la ferme ici (elles sont dans le paquet, dans Drive).
   Pour le mettre à jour après un changement de sante6/*.js : node outils/sante6_noyau_gs.js, puis recopier ce fichier dans
   l'éditeur Apps Script (fichier « Sante6Noyau »).
   Sources :
     sante6/contrat.js  sha256 48092d2348ac58dd
     sante6/moteur.js  sha256 da8c7a428e8223cc
     sante6/horizon.js  sha256 268be9f86e343c4b
     sante6/doses.js  sha256 6201812304f5746d
     sante6/controles.js  sha256 0edf87e57b024e9c
     sante6/choix.js  sha256 cd7ca00299b561f9
     sante6/paquet.js  sha256 dc823f1205422e15
   ===================================================================== */
/* ======================= sante6/contrat.js (recopié tel quel) ======================= */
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

/* ======================= sante6/moteur.js (recopié tel quel) ======================= */
/* Arvorik v0.6.0 – santé v6 – MOTEUR D'ARBRE (lot 1). JS pur : navigateur, Node (tests) et Apps Script V8.
   Joue un arbre A (diagnostic d'un animal) ou une fiche T (troupeau, lot, routine) case par case, sans aucun appel serveur.
   Contrat : docs/sante_v6.md § 5 (PLAN § D.4). Aucune donnée de la ferme ici : les arbres viennent du paquet santé v6.

   Fonctions (noms du contrat) :
     demarrer(paquet, {arbre, animal, mode: 'A'|'T', alerte?, maintenant?, prerempli?, id?, utilisateur?, reglages?}) → Session
     courant(paquet, session, contexte?) → {arbre, case, propose, peutRevenir, profondeur, + options, fin, indice, rang, mesures}
     repondre(paquet, session, {r, src?, v?, t?}) → session      r = libellé de la sortie ('' = « Continuer »)
     choisir(paquet, session, cible, {src?, t?}?) → session        cible = id de case ou d'arbre proposé par la case
     revenir(paquet, session, {t?}?) → session                    case précédente ; rien n'est effacé (étape « annule »)
     sauter(paquet, session, vers, {src, r?, dit?, t?}) → session   passer à une case sans répondre (ne sait pas, pause, vocal)
     fin(paquet, session) → null | {type: 'carte'|'fin'|'appel'|'renvoi_T', cartes, case, appel, suite, + arbres, feuilles}
     aller(paquet, session, vers, {dit, t}) · couchee(paquet, session, {animal, …}) · faits(paquet, session)   (25/12)
     verifier(paquet) → [erreurs]                                 intégrité : cibles, impasses, cases atteignables, boucles
     recalculer(paquet, session) → session                        refait l'état à partir de la trace (retour arrière, reprise)
   La session est modifiée sur place ET rendue. Elle est sérialisable en JSON (c'est aussi le brouillon de reprise).

   Règles du moteur (écrites ici pour qu'elles ne bougent pas) :
   1. Entrée : un diagnostic individuel (mode A) commence TOUJOURS par l'arbre d'entrée S6.C.ARBRE_ENTREE (A-0) : urgence
      d'abord, puis « plusieurs animaux ? », puis « quel animal ? » (ordre de la mission, porté par l'arbre lui-même).
      Une fiche T (mode T) commence à sa case de départ.
   2. Options d'une case : les sorties (réponses d'une question, ou suites sans question), les renvois (arbres, cases cibles),
      et la suite écrite dans le texte d'un renvoi (« Et chaque animal malade : case 5 ») quand elle n'est pas déjà une flèche.
      Une sortie vers un arbre entier mène à sa case de départ, SAUF si une suite de cet arbre est en attente (« puis T-11a » :
      on reprend T-11a là où on l'avait laissé).
   3. Mode A : une cible qui est une fiche T ne s'ouvre pas dans le diagnostic de l'animal : fin().type = 'renvoi_T' (la fiche
      s'ouvre à part) et la session de l'animal est gardée (« Et chaque animal malade : case 5 »).
   4. Une case à plusieurs suites sans question (« Soigner le malade selon la carte » → carte ; et → suite) : une suite qui est
      une feuille (carte sans suite, ou renvoi vers une fiche T en mode A) est montrée SUR la case (fin().cartes, fin().arbres) ;
      « Continuer » suit l'autre. S'il reste plusieurs suites qui avancent, la première proposée est le renvoi (« renvois
      d'abord ») ; celles qu'on ne prend pas sont mises en attente (session.reprises) : aucune n'est perdue. Au bout d'une
      branche, « Continuer » reprend la dernière suite en attente.
   5. Trace : une étape par case passée {case, r, src, v, t, vers, …} ; un retour arrière marque l'étape « annule » et l'état est
      recalculé depuis la trace (retour exact). « src » : salarie, horizon_confirme, horizon_corrige, mesure, auto, robot.
   6. Le robot répond (décision de Kevin du 20/12, choix G1) : si la donnée qui répond à la question a moins de 24 h (Horizon,
      ou mesure prise dans ce diagnostic) et que le réglage sante.v6.prerempli le permet (« sauter » : toutes ; « calendrier » :
      seulement jours de lait, lactation, gestation, âge ; « confirmer » : aucune), la case est passée toute seule et notée dans
      la trace (src « robot », valeur, heure de la donnée, phrase « dit »). Donnée plus vieille ou absente : la question est
      posée. Après un retour arrière, la case sautée est montrée (elle n'est pas resautée tant qu'on ne repart pas en avant).
   7. Le moteur ne lit aucun réglage lui-même : le mode « prerempli » est donné à demarrer (sinon S6.C.REGLAGES).
  10. Règle selon la personne (entrée « usage: regle » du pré-remplissage, S6.horizon.regle ; ex. Mastigram+ : seulement Xavier,
      décision de Kevin du 20/12) : demarrer reçoit {utilisateur: {prenom}, reglages} ; la session garde le prénom (personne) et la
      valeur des réglages lus par ces entrées (regles). Une personne hors de la liste ne voit jamais la question : elle est répondue
      d'office (trace src « regle », phrase « dit », réglage), quel que soit le mode « prerempli » ; après un retour arrière la case
      ne propose que cette réponse et repondre() refuse l'autre. Dans la liste, ou personne inconnue : la question est posée.
   8. Heure : donnée par l'appelant (maintenant, t). Sans heure donnée, l'heure de l'appareil sert seulement à dater la trace.
   9. Les mesures (températures…) sont notées dans session.mesures ; une valeur hors des bornes de saisie (S6.C.MESURES) est
      refusée ; une mesure attendue mais absente est notée dans l'étape (« mesures_manquantes ») : l'écran les demande. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var M = S6.moteur = {};
  function C() { return S6.C || {}; }
  function O() { return S6.outils || {}; }
  function entree() { return C().ARBRE_ENTREE || 'A-0'; }
  function SRC(k, d) { var s = C().SRC || {}; return s[k] || d; }

  /* ---------- petits outils ---------- */
  function liste(x) { return Array.isArray(x) ? x : []; }
  function norm(s) {
    if (O().norm) return O().norm(s);
    return String(s === null || s === undefined ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function pad2(n) { n = String(Number(n)); return n.length < 2 ? '0' + n : n; }
  function horloge(t) {
    if (t instanceof Date) return isFinite(t.getTime()) ? t.toISOString() : null;
    if (t) return String(t);
    return new Date().toISOString();                     // trace seulement (règle 8)
  }
  function copieTab(a) { return liste(a).slice(); }
  function ajouterUnique(l, x) { if (x !== null && x !== undefined && l.indexOf(x) < 0) l.push(x); }
  function estContinuer(r) { var n = norm(r); return n === '' || n === 'continuer' || n === 'suite' || n === "c'est fait" || n === 'cest fait'; }
  function estPuis(r) { var n = norm(r); return n === '' || n === 'puis'; }

  /* ---------- index du paquet (construit une fois par paquet, gardé à part : rien n'est ajouté au paquet) ---------- */
  var CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
  function index(P) {
    var ix = CACHE ? CACHE.get(P) : P.__s6moteur;
    if (ix) return ix;
    ix = {cases: {}, arbreDe: {}, numerotees: {}, pointeurs: {}, faits: null};
    Object.keys((P && P.arbres) || {}).forEach(function (a) {
      var cs = P.arbres[a].cases || {}, n = 0;
      Object.keys(cs).forEach(function (id) {
        ix.cases[id] = cs[id]; ix.arbreDe[id] = a;
        if (cs[id] && cs[id].n !== null && cs[id].n !== undefined && cs[id].n !== '') n++;
      });
      ix.numerotees[a] = n;
    });
    if (CACHE) CACHE.set(P, ix);
    else { try { Object.defineProperty(P, '__s6moteur', {value: ix, enumerable: false, configurable: true, writable: true}); } catch (e) { /* rien */ } }
    return ix;
  }
  function caseDe(P, id) { return index(P).cases[id] || null; }
  function arbreIdDe(P, id) { return index(P).arbreDe[id] || String(id || '').split('/')[0]; }
  function typeArbre(P, aid) { var a = P.arbres && P.arbres[aid]; return a ? a.type : null; }
  function numerotee(c) { return !!(c && c.n !== null && c.n !== undefined && c.n !== ''); }

  /* suites écrites dans le texte d'un renvoi (« Et chaque animal malade : case 5. », « A-2.4, case 5 ») : même lecture que
     l'outil du paquet ; seulement des cases qui existent ; le libellé est ce qui est écrit avant « : » */
  function pointeursEcrits(P, c) {
    if (!c || c.t !== 'renvoi') return [];
    var ix = index(P);
    if (ix.pointeurs[c.id]) return ix.pointeurs[c.id];
    var a = arbreIdDe(P, c.id), out = [];
    String(c.texte || '').split('\n').forEach(function (ligne) {
      var m, vers = null, lib = '', i = ligne.lastIndexOf(':');
      if (i > 0) lib = ligne.slice(0, i).replace(/^[\s•\-–]+/, '').trim();
      if ((m = /\b([AT]-\d+(?:\.\d+)?[a-z]?)\s*,\s*case\s+(\d+)/i.exec(ligne))) vers = m[1] + '/' + pad2(m[2]);
      else if ((m = /\bcase\s+(\d+)\b/i.exec(ligne))) vers = a + '/' + pad2(m[1]);
      if (vers && ix.cases[vers] && vers !== c.id) out.push({r: lib, vers: vers});
    });
    ix.pointeurs[c.id] = out;
    return out;
  }

  /* ---------- options d'une case ---------- */
  /* une case « à réponses » : une question, ou plusieurs sorties qui ont chacune un libellé différent (ex. « Sang » / « Pus ») */
  function aReponses(c) {
    var s = liste(c.sorties);
    if (c.t === 'question') return s.length > 0;
    if (s.length < 2) return false;
    var vus = {};
    for (var i = 0; i < s.length; i++) { var n = norm(s[i].r); if (estPuis(s[i].r) || vus[n]) return false; vus[n] = 1; }
    return true;
  }
  /* où mène une cible (id de case ou d'arbre) : {cas, arbre, type, reprise} ; arbre entier → reprise en attente dans cet arbre,
     sinon sa case de départ */
  function resoudre(P, s, vers) {
    var ix = index(P);
    if (P.arbres && P.arbres[vers]) {
      var ar = P.arbres[vers], rep = null, r = liste(s && s.reprises);
      for (var i = r.length - 1; i >= 0; i--) if (arbreIdDe(P, r[i]) === vers) { rep = r[i]; break; }
      return {cas: rep || ar.depart, arbre: vers, type: ar.type, reprise: !!rep};
    }
    if (!ix.cases[vers]) return null;
    var a = ix.arbreDe[vers];
    return {cas: vers, arbre: a, type: typeArbre(P, a), reprise: false};
  }
  function titreDe(P, o) {
    if (o.genre === 'reponse') return o.r;
    if (P.arbres[o.vers]) return P.arbres[o.vers].titre || o.vers;
    var c = caseDe(P, o.cas);
    return o.r || (c ? String(c.texte || '').split('\n')[0] : o.vers);
  }
  /* toutes les options de la case c dans la session s :
     {genre: reponse|suite|renvoi|fiche_T|reprise, r, vers, cas, arbre, type, action: repondre|choisir|ouvrir, titre, ecrit?, reprise?} */
  function options(P, s, c) {
    var out = [], vus = {}, ql = aReponses(c), mode = (s && s.mode) || 'A', typeIci = typeArbre(P, arbreIdDe(P, c.id));
    function ajoute(genre, r, vers, ecrit) {
      /* une réponse se reconnaît à son libellé (deux réponses peuvent mener à la même case : « Grade 1 » et « Grade 2 ») ;
         une suite ou un renvoi, à sa cible (un renvoi écrit dans le texte qui double une flèche n'est pas proposé deux fois) */
      var cle = genre === 'reponse' ? 'r|' + norm(r) : 'v|' + vers;
      if (vus[cle]) return;
      var d = resoudre(P, s, vers); if (!d) return;
      vus[cle] = 1;
      var o = {genre: genre, r: r || '', vers: vers, cas: d.cas, arbre: d.arbre, type: d.type, action: genre === 'reponse' ? 'repondre' : 'choisir'};
      if (d.reprise) o.reprise = true;
      if (ecrit) o.ecrit = true;
      if (mode === 'A' && d.type === 'T' && typeIci !== 'T') { o.genre = 'fiche_T'; o.action = 'ouvrir'; }
      o.titre = titreDe(P, o);
      out.push(o);
    }
    liste(c.sorties).forEach(function (x) { ajoute(ql ? 'reponse' : 'suite', x.r, x.vers); });
    liste(c.arbres).forEach(function (x) { ajoute('renvoi', '', x); });
    liste(c.cases_cibles).forEach(function (x) { ajoute('renvoi', '', x); });
    pointeursEcrits(P, c).forEach(function (p) { ajoute('suite', p.r, p.vers, true); });
    return out;
  }
  /* une feuille : carte sans suite dans ce mode, ou (mode A) renvoi qui ne mène qu'à des fiches T */
  function estFeuille(P, s, id) {
    var c = caseDe(P, id); if (!c) return false;
    if (c.t !== 'protocole' && !(c.t === 'renvoi' && s.mode === 'A')) return false;
    var o = options(P, s, c);
    if (c.t === 'renvoi' && !o.length) return false;
    for (var i = 0; i < o.length; i++) if (o[i].action !== 'ouvrir') return false;
    return true;
  }
  /* le plan d'une case : ce que l'écran propose et ce que « Continuer » fait */
  function plan(P, s, c) {
    var o = options(P, s, c), rep = [], suites = [], renv = [], ouv = [];
    o.forEach(function (x) {
      if (x.action === 'ouvrir') ouv.push(x);
      else if (x.genre === 'reponse') rep.push(x);
      else if (x.genre === 'suite') suites.push(x);
      else renv.push(x);
    });
    var feuilles = [];
    if (suites.length >= 2) {
      feuilles = suites.filter(function (x) { return estFeuille(P, s, x.cas); });
      if (feuilles.length === suites.length) feuilles = [];
      suites = suites.filter(function (x) { return feuilles.indexOf(x) < 0; });
    }
    /* renvois d'abord : une suite vers une case de renvoi ou de carte (sans numéro) ou vers un autre arbre passe devant */
    if (suites.length >= 2) {
      var avant = suites.filter(function (x) { var k = caseDe(P, x.cas); return !numerotee(k) || x.arbre !== arbreIdDe(P, c.id); });
      suites = avant.concat(suites.filter(function (x) { return avant.indexOf(x) < 0; }));
    }
    /* reprise : au bout d'une branche (plus de suite à soi), « Continuer » reprend la dernière suite en attente */
    var reprise = null, r = liste(s.reprises);
    if (r.length && !rep.length && !suites.length) {
      var top = r[r.length - 1];
      if (caseDe(P, top)) reprise = {genre: 'reprise', r: '', vers: top, cas: top, arbre: arbreIdDe(P, top), type: typeArbre(P, arbreIdDe(P, top)), action: 'choisir', reprise: true};
      if (reprise) reprise.titre = titreDe(P, reprise);
    }
    var mobiles = rep.concat(suites, renv, reprise ? [reprise] : []);
    return {options: rep.concat(suites, feuilles, renv, ouv, reprise ? [reprise] : []), rep: rep, suites: suites, feuilles: feuilles, renv: renv, ouv: ouv, reprise: reprise, mobiles: mobiles};
  }

  /* ---------- état (recalculable depuis la trace) ---------- */
  function caseCourante(P, s) { return s && s.case ? caseDe(P, s.case) : null; }
  /* cartes montrées en arrivant sur une case : la case de carte elle-même + ses feuilles (règle 4) */
  function cartesALArrivee(P, s, id) {
    var c = caseDe(P, id), out = [];
    if (!c) return out;
    if (c.t === 'protocole' || c.t === 'action') liste(c.cartes).forEach(function (k) { ajouterUnique(out, k); });
    plan(P, s, c).feuilles.forEach(function (f) { var fc = caseDe(P, f.cas); if (fc && fc.t === 'protocole') liste(fc.cartes).forEach(function (k) { ajouterUnique(out, k); }); });
    return out;
  }
  function majStatut(P, s) {
    if (s.statut === 'abandonne') return;
    var c = caseCourante(P, s);
    s.statut = c && plan(P, s, c).mobiles.length ? 'en_cours' : 'fini';
  }
  function departDe(P, s) {
    if (s.depart) return s.depart;
    var a = P.arbres && P.arbres[liste(s.pile)[0]];
    return a ? a.depart : null;
  }
  /* refait case, pile, reprises, cartes, mesures, fiches_T et statut depuis les étapes non annulées (retour exact) */
  function recalculer(P, s) {
    var dep = departDe(P, s);
    s.case = dep; s.pile = dep ? [arbreIdDe(P, dep)] : []; s.reprises = []; s.cartes = []; s.mesures = {}; s.mesures_le = {}; s.fiches_T = [];
    if (dep) { s.depart = dep; cartesALArrivee(P, s, dep).forEach(function (k) { ajouterUnique(s.cartes, k); }); }
    liste(s.etapes).forEach(function (e) { if (!e.annule) appliquer(P, s, e); });
    if (s.statut !== 'abandonne') s.statut = 'en_cours';
    majStatut(P, s);
    return s;
  }
  /* applique une étape déjà décidée (même code pour l'avance et pour le recalcul) */
  function appliquer(P, s, e) {
    if (e.vers && e.vers !== s.case) {
      s.case = e.vers;
      var a = arbreIdDe(P, e.vers);
      if (s.pile[s.pile.length - 1] !== a) s.pile.push(a);
    }
    s.reprises = copieTab(e.reprises);
    liste(e.cartes).forEach(function (k) { ajouterUnique(s.cartes, k); });
    if (e.mesures) Object.keys(e.mesures).forEach(function (k) { s.mesures[k] = e.mesures[k]; s.mesures_le[k] = e.t || null; });
    if (e.ouvre) ajouterUnique(s.fiches_T, e.ouvre);
  }
  /* décide et applique un pas : de la case c par l'option o (pousse en attente les autres suites), écrit l'étape */
  function avancer(P, s, c, o, pl, info) {
    var reprises = copieTab(s.reprises), e = {case: c.id, r: info.r === undefined ? (o.r || '') : info.r, src: info.src, v: info.v === undefined ? null : info.v, t: info.t};
    if (o.action === 'ouvrir') {
      e.vers = c.id; e.cible = o.vers; e.ouvre = o.arbre;
    } else {
      if (o.genre === 'reprise') reprises.pop();
      else if (o.genre === 'suite' || o.genre === 'renvoi') {
        /* les autres suites (pas les feuilles, déjà montrées) attendent : la première proposée sera reprise en premier */
        var autres = pl.suites.filter(function (x) { return x !== o; });
        for (var i = autres.length - 1; i >= 0; i--) if (reprises.indexOf(autres[i].cas) < 0 && autres[i].cas !== o.cas) reprises.push(autres[i].cas);
      }
      var k = reprises.indexOf(o.cas);
      while (k >= 0) { reprises.splice(k, 1); k = reprises.indexOf(o.cas); }
      e.vers = o.cas;
      if (o.vers !== o.cas || o.genre !== 'reponse') e.cible = o.vers;
      if (pl.feuilles.length) e.vus = pl.feuilles.map(function (f) { return f.cas; });
    }
    if (reprises.length) e.reprises = reprises;
    if (info.mesures) e.mesures = info.mesures;
    if (info.manquantes && info.manquantes.length) e.mesures_manquantes = info.manquantes;
    ['dit', 'donnee_le', 'origine', 'reglage'].forEach(function (k) { if (info[k] !== undefined && info[k] !== null) e[k] = info[k]; });
    /* cartes vues en arrivant (calculées avec les suites en attente de l'après) */
    if (e.vers !== c.id) {
      var apres = {mode: s.mode, reprises: reprises};
      var ks = cartesALArrivee(P, apres, e.vers).filter(function (x) { return s.cartes.indexOf(x) < 0; });
      if (ks.length) e.cartes = ks;
    }
    s.etapes.push(e);
    appliquer(P, s, e);
    if (info.t) s.maj = info.t;
    if (s.statut !== 'abandonne') s.statut = 'en_cours';
    majStatut(P, s);
    return e;
  }

  /* ---------- mesures saisies (températures…) ---------- */
  function lireMesures(c, v) {
    var attendues = liste(c.mesures), defs = C().MESURES || {}, out = {}, manq = [];
    if (!attendues.length && (!v || typeof v !== 'object')) return {mesures: null, manquantes: []};
    var src = v && typeof v === 'object' ? v : {};
    var cles = attendues.concat(Object.keys(src).filter(function (k) { return attendues.indexOf(k) < 0 && defs[k]; }));
    cles.forEach(function (k) {
      var n = O().num ? O().num(src[k]) : (src[k] === null || src[k] === undefined || src[k] === '' ? null : Number(src[k]));
      if (n === null || n === undefined || !isFinite(n)) { if (attendues.indexOf(k) >= 0) manq.push(k); return; }
      var d = defs[k];
      if (d && ((d.min !== undefined && n < d.min) || (d.max !== undefined && n > d.max))) {
        throw new Error((d.titre || k) + ' : ' + (O().fr ? O().fr(n) : n) + ' ' + (d.unite || '') + ' n\'est pas possible (de ' + d.min + ' à ' + d.max + '). Reprends la mesure.');
      }
      out[k] = n;
    });
    return {mesures: Object.keys(out).length ? out : null, manquantes: manq};
  }

  /* ---------- réponses proposées par les données (S6.horizon) ---------- */
  var MODES_PREREMPLI = {sauter: 1, confirmer: 1, calendrier: 1};
  function modePrerempli(v) {
    var m = norm(v === undefined || v === null || v === '' ? (C().REGLAGES || {})['sante.v6.prerempli'] : v);
    return MODES_PREREMPLI[m] ? m : 'confirmer';
  }
  /* faits « animal.* » lus par la table de pré-remplissage : on n'en garde que ceux-là dans la session (petite, sans détail inutile) */
  function faitsAnimal(P) {
    var ix = index(P);
    if (ix.faits) return ix.faits;
    var f = ['animal.categorie'];
    function voir(x) {
      if (Array.isArray(x)) { x.forEach(voir); return; }
      if (!x || typeof x !== 'object') return;
      var ch = x.fait || x.donnee;
      if (typeof ch === 'string' && /^animal\./.test(ch)) ajouterUnique(f, ch);
      Object.keys(x).forEach(function (k) { if (typeof x[k] === 'object') voir(x[k]); });
    }
    var pr = P.preremplissage || {};
    Object.keys(pr).forEach(function (k) { voir(pr[k]); });
    ix.faits = f;
    return f;
  }
  function instantane(P, animal) {
    var d = {};
    if (!animal) return d;
    faitsAnimal(P).forEach(function (ch) {
      var v = O().fait ? O().fait({animal: animal}, ch) : null;
      if (v !== null && v !== undefined) d[ch] = v;
    });
    return d;
  }
  /* contexte rebâti depuis la session (et complété par celui de l'écran s'il est donné) */
  function contexteDe(s, t, ctx) {
    var animal = {}, d = s.donnees || {};
    Object.keys(d).forEach(function (ch) {
      var parts = ch.split('.').slice(1), o = animal;
      for (var i = 0; i < parts.length - 1; i++) { o = o[parts[i]] = o[parts[i]] || {}; }
      o[parts[parts.length - 1]] = d[ch];
    });
    if (s.animal) { if (animal.numero === undefined) animal.numero = s.animal.numero; if (animal.categorie === undefined && s.animal.categorie) animal.categorie = s.animal.categorie; }
    animal.donnees_le = s.donnees_le || null;
    var etat = {};
    Object.keys(s.mesures || {}).forEach(function (k) { etat[k] = s.mesures[k]; });
    var out = {animal: animal, etat: etat, mesures_le: s.mesures_le || {}, maintenant: t || s.maj || null, reponses_securite: {}};
    if (ctx && typeof ctx === 'object') {
      if (ctx.animal) out.animal = ctx.animal;
      if (ctx.etat) Object.keys(ctx.etat).forEach(function (k) { if (ctx.etat[k] !== null && ctx.etat[k] !== undefined && out.etat[k] === undefined) out.etat[k] = ctx.etat[k]; });
      if (ctx.maintenant) out.maintenant = ctx.maintenant;
      if (ctx.utilisateur) out.utilisateur = ctx.utilisateur;
      if (ctx.reponses_securite) out.reponses_securite = ctx.reponses_securite;
    }
    return out;
  }
  /* ---------- règles selon la personne (règle 10) ---------- */
  function clesRegles(P) {
    var ix = index(P);
    if (ix.clesRegles) return ix.clesRegles;
    var out = [], pr = (P && P.preremplissage) || {};
    Object.keys(pr).forEach(function (k) { var e = pr[k]; if (e && e.usage === 'regle' && typeof e.reglage === 'string') ajouterUnique(out, e.reglage); });
    ix.clesRegles = out;
    return out;
  }
  /* réponse d'office de la case c pour la personne de la session (seulement d'après la session : même résultat sur le
     téléphone, à la reprise et sur le serveur) → {r, dit, reglage, liste, prenom} | null */
  function regleDe(P, s, c) {
    var H = S6.horizon;
    if (!c || !H || typeof H.regle !== 'function' || !aReponses(c)) return null;
    var g = null;
    try { g = H.regle(P, c.id, {utilisateur: s.personne ? {prenom: s.personne} : null, reglages: s.regles || {}}); } catch (e) { g = null; }
    if (!g || !g.r) return null;
    return liste(c.sorties).some(function (x) { return x.r === g.r; }) ? g : null;
  }
  function proposer(P, s, c, t, ctx) {
    var H = S6.horizon;
    if (!H || typeof H.propose !== 'function' || !aReponses(c)) return null;
    var p = null;
    try { p = H.propose(P, c.id, contexteDe(s, t, ctx)); } catch (e) { p = null; }
    if (!p || !p.r) return null;
    var lib = liste(c.sorties).map(function (x) { return x.r; });
    if (lib.indexOf(p.r) < 0) return null;
    var m = modePrerempli(s.prerempli);
    /* jamais seul sur une case d'urgence ou d'appel (filet de sécurité) ; les autres exceptions sont dans les données :
       usage « jamais », confirmer, robot_seul (le robot ne répond seul que dans le sens qui bloque) */
    p.sauter = !!(p.frais && !p.confirmer && !c.urgent && !c.appel && !liste(c.mesures).length &&
      (m === 'sauter' || (m === 'calendrier' && p.genre === 'calendrier')));
    return p;
  }
  /* G1 : tant que la case courante a une réponse sûre et fraîche, le robot répond (trace src « robot ») */
  function sauterRobot(P, s, t) {
    var deja = {};
    for (var n = 0; n < 60; n++) {
      var c = caseCourante(P, s);
      if (!c || deja[c.id]) return;
      deja[c.id] = 1;
      var pl = plan(P, s, c);
      if (!pl.rep.length) return;
      var g = regleDe(P, s, c);
      if (g) {                                               // règle 10 : réponse d'office, la personne ne voit pas la question
        var og = pl.rep.filter(function (x) { return x.r === g.r; })[0];
        if (!og) return;
        avancer(P, s, c, og, pl, {r: g.r, src: SRC('REGLE', 'regle'), v: null, t: t, dit: g.dit, origine: 'regle', reglage: g.reglage});
        continue;
      }
      var p = proposer(P, s, c, t);
      if (!p || !p.sauter) return;
      var o = pl.rep.filter(function (x) { return x.r === p.r; })[0];
      if (!o) return;
      avancer(P, s, c, o, pl, {r: p.r, src: SRC('ROBOT', 'robot'), v: p.valeur === undefined ? null : p.valeur, t: t, dit: p.dit, donnee_le: p.donnee_le, origine: p.origine || 'horizon'});
    }
  }

  /* ---------- API ---------- */
  M.demarrer = function (P, o) {
    o = o || {};
    if (!P || !P.arbres) throw new Error('Paquet santé absent.');
    var mode = o.mode === 'T' || o.mode === 'A' ? o.mode : (o.arbre && typeArbre(P, o.arbre) === 'T' ? 'T' : 'A');
    var aid = o.arbre || (mode === 'A' ? entree() : null);
    if (mode === 'A' && aid !== entree()) throw new Error('Un diagnostic individuel commence toujours par ' + entree() + ' (urgence d\'abord).');
    var ar = P.arbres[aid];
    if (!ar) throw new Error('Arbre ' + aid + ' absent du paquet.');
    if (mode === 'T' && ar.type !== 'T') throw new Error(aid + ' n\'est pas une fiche T.');
    if (!ar.cases || !ar.cases[ar.depart]) throw new Error(aid + ' : case de départ absente.');
    var t = horloge(o.maintenant), an = o.animal || null;
    var s = {id: o.id || (O().uid ? O().uid('d') : 'd_' + String(Math.random()).slice(2, 10)), v: 1, paquet: P.version || '', debut: t, maj: t, mode: mode,
      animal: an ? {numero: an.numero === undefined || an.numero === null ? '' : String(an.numero), categorie: an.categorie || null} : null,
      pile: [aid], case: ar.depart, depart: ar.depart, etapes: [], mesures: {}, mesures_le: {}, cartes: [], statut: 'en_cours',
      reprises: [], fiches_T: [], prerempli: modePrerempli(o.prerempli), donnees: instantane(P, an), donnees_le: (an && an.donnees_le) || null};
    if (o.alerte) s.alerte = o.alerte;
    var pers = o.utilisateur && o.utilisateur.prenom ? String(o.utilisateur.prenom) : null, cles = clesRegles(P);
    if (pers) s.personne = pers;
    if (cles.length) {
      var rg = {}, src = o.reglages && typeof o.reglages === 'object' ? o.reglages : {};
      cles.forEach(function (k) { if (Object.prototype.hasOwnProperty.call(src, k) && src[k] !== undefined) rg[k] = src[k]; });
      s.regles = rg;                                         // valeur vide ou absente → défaut du contrat (S6.C.pour)
    }
    cartesALArrivee(P, s, ar.depart).forEach(function (k) { ajouterUnique(s.cartes, k); });
    majStatut(P, s);
    sauterRobot(P, s, t);
    return s;
  };

  M.courant = function (P, s, ctx) {
    var c = caseCourante(P, s);
    if (!c) return null;
    var aid = arbreIdDe(P, c.id), pl = plan(P, s, c), t = (ctx && ctx.maintenant) || s.maj;
    var g = regleDe(P, s, c), p = g ? null : proposer(P, s, c, t, ctx), indice = null;
    if (S6.horizon && typeof S6.horizon.indice === 'function') { try { indice = S6.horizon.indice(P, c.id, contexteDe(s, t, ctx)); } catch (e) { indice = null; } }
    var defs = C().MESURES || {};
    var nonAnnulees = liste(s.etapes).filter(function (e) { return !e.annule; }).length;
    return {
      arbre: P.arbres[aid] || null, case: c,
      propose: p ? {r: p.r, dit: p.dit, origine: p.origine || 'horizon', frais: !!p.frais, donnee_le: p.donnee_le || null, valeur: p.valeur === undefined ? null : p.valeur} : null,
      peutRevenir: nonAnnulees > 0, profondeur: nonAnnulees,
      options: g ? pl.options.filter(function (o) { return o.genre !== 'reponse' || o.r === g.r; }) : pl.options, fin: M.fin(P, s), indice: indice,
      regle: g ? {r: g.r, dit: g.dit, reglage: g.reglage} : null,
      rang: {n: c.n === undefined ? null : c.n, sur: index(P).numerotees[aid] || 0},
      mesures: liste(c.mesures).map(function (k) { var d = defs[k] || {}; return {cle: k, titre: d.titre || k, unite: d.unite || '', min: d.min, max: d.max, valeur: s.mesures && s.mesures[k] !== undefined ? s.mesures[k] : null}; }),
      derniere: (s.dernieres && s.dernieres[c.id]) || null
    };
  };

  M.repondre = function (P, s, rep) {
    rep = rep || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    var r = rep.r === undefined || rep.r === null ? '' : String(rep.r), pl = plan(P, s, c), o = null;
    var trouve = function (l) {
      for (var i = 0; i < l.length; i++) if (l[i].r === r) return l[i];
      for (var j = 0; j < l.length; j++) if (norm(l[j].r) === norm(r)) return l[j];
      return null;
    };
    if (!estContinuer(r) || pl.rep.some(function (x) { return norm(x.r) === norm(r); })) {
      o = trouve(pl.rep) || trouve(pl.suites) || trouve(pl.feuilles);
      if (!o) throw new Error('Réponse « ' + r + ' » inconnue pour la case ' + c.id + (pl.rep.length ? ' (réponses : ' + pl.rep.map(function (x) { return x.r; }).join(' / ') + ')' : '') + '.');
    } else {
      if (pl.rep.length) throw new Error('Case ' + c.id + ' : il faut répondre (' + pl.rep.map(function (x) { return x.r; }).join(' / ') + ').');
      if (pl.suites.length) o = pl.suites[0];
      else if (pl.mobiles.length === 1) o = pl.mobiles[0];
      else if (pl.mobiles.length > 1) throw new Error('Case ' + c.id + ' : choisir une des suites proposées.');
      else throw new Error('Case ' + c.id + ' : le diagnostic est fini ici, il n\'y a pas de suite.');
    }
    var g = regleDe(P, s, c);
    if (g && o.genre === 'reponse' && o.r !== g.r) throw new Error((g.dit || 'Règle de Kevin') + ' : réponse « ' + g.r + ' » seulement.');
    var t = horloge(rep.t), lu = lireMesures(c, rep.v);
    var src = rep.src || (g ? SRC('REGLE', 'regle') : lu.mesures ? SRC('MESURE', 'mesure') : SRC('SALARIE', 'salarie'));
    avancer(P, s, c, o, pl, {r: o.r, src: src, v: rep.v === undefined ? null : rep.v, t: t, mesures: lu.mesures, manquantes: lu.manquantes});
    sauterRobot(P, s, t);
    return s;
  };

  M.choisir = function (P, s, cible, opt) {
    opt = opt || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    var pl = plan(P, s, c), o = null, toutes = pl.options;
    for (var i = 0; i < toutes.length && !o; i++) if (toutes[i].vers === cible) o = toutes[i];
    for (var j = 0; j < toutes.length && !o; j++) if (toutes[j].cas === cible && toutes[j].action !== 'ouvrir') o = toutes[j];
    if (!o) throw new Error('Case ' + c.id + ' : « ' + cible + ' » n\'est pas une des suites proposées.');
    var g = regleDe(P, s, c);
    if (g && o.genre === 'reponse' && o.r !== g.r) throw new Error((g.dit || 'Règle de Kevin') + ' : réponse « ' + g.r + ' » seulement.');
    var t = horloge(opt.t);
    avancer(P, s, c, o, pl, {r: o.genre === 'reponse' ? o.r : (o.r || ''), src: opt.src || SRC('SALARIE', 'salarie'), v: null, t: t});
    if (o.action !== 'ouvrir') sauterRobot(P, s, t);
    return s;
  };

  /* aller droit à une case (écran des hypothèses) : seulement APRÈS une urgence répondue « Non » ; une seule étape de trace
     (src « hypothese »), aucune autre suite mise en attente ; une fiche T s'ouvre à part et le diagnostic reste où il est */
  var CASES_URGENCE = ['A-0/02', 'A-0/07', 'A-0/08'];
  M.urgenceEcartee = function (s) {
    return liste(s && s.etapes).some(function (e) { return !e.annule && CASES_URGENCE.indexOf(e.case) >= 0 && norm(e.r) === 'non'; });
  };
  M.aller = function (P, s, vers, opt) {
    opt = opt || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    if (!M.urgenceEcartee(s)) throw new Error("D'abord l'urgence : réponds aux premières questions.");
    var d = resoudre(P, s, vers);
    if (!d || !caseDe(P, d.cas)) throw new Error('Case « ' + vers + ' » absente du paquet.');
    var t = horloge(opt.t), aPart = s.mode === 'A' && d.type === 'T';
    var o = {genre: 'reponse', r: '', vers: vers, cas: d.cas, arbre: d.arbre, type: d.type, action: aPart ? 'ouvrir' : 'repondre'};
    avancer(P, s, c, o, plan(P, s, c), {r: '', src: SRC('HYPOTHESE', 'hypothese'), v: null, t: t, dit: opt.dit});
    if (!aPart) sauterRobot(P, s, t);
    return s;
  };

  /* sauter la case courante (« je ne sais pas » avec une suite écrite, geste en pause, réponse vocale) : permis partout, une seule
     étape de trace (src « ne_sait_pas », « pause » ou « vocal ») ; les suites en attente restent, revenir() marche */
  M.sauter = function (P, s, vers, opt) {
    opt = opt || {};
    var c = caseCourante(P, s);
    if (!c) throw new Error('Aucune case en cours.');
    var d = resoudre(P, s, vers);
    if (!d || !caseDe(P, d.cas) || d.cas === c.id) throw new Error('Case « ' + vers + ' » absente du paquet.');
    var t = horloge(opt.t), aPart = s.mode === 'A' && d.type === 'T' && typeArbre(P, arbreIdDe(P, c.id)) !== 'T';
    var o = {genre: 'reponse', r: '', vers: vers, cas: d.cas, arbre: d.arbre, type: d.type, action: aPart ? 'ouvrir' : 'repondre'};
    avancer(P, s, c, o, plan(P, s, c), {r: opt.r === undefined ? '' : opt.r, src: opt.src || SRC('SALARIE', 'salarie'), v: null, t: t, dit: opt.dit});
    if (!aPart) sauterRobot(P, s, t);
    return s;
  };

  /* bouton « Elle est couchée » : le diagnostic en cours est fermé (trace gardée) et un nouveau va droit à la vache couchée ;
     le robot ne répond à rien tout seul (mode « confirmer »). Marche aussi avec un paquet d'avant le 25/12. */
  M.couchee = function (P, s, o) {
    o = o || {};
    var n = M.demarrer(P, {arbre: entree(), mode: 'A', animal: o.animal || (s && s.animal) || null, prerempli: 'confirmer',
      utilisateur: o.utilisateur, reglages: o.reglages, maintenant: o.maintenant});
    for (var i = 0; i < 12 && String(n.case).indexOf('A-0.2/') !== 0; i++) {
      var pl = plan(P, n, caseCourante(P, n));
      var vers = pl.options.filter(function (x) { return x.vers === 'A-0.2'; })[0];
      var par = function (r) { return pl.rep.filter(function (x) { return x.r === r; })[0]; };
      if (vers) M.choisir(P, n, 'A-0.2', {t: o.maintenant});
      else if (par('Vache')) M.repondre(P, n, {r: 'Vache', t: o.maintenant});
      else if (par('Oui')) M.repondre(P, n, {r: 'Oui', t: o.maintenant});
      else M.repondre(P, n, {r: pl.suites[0] ? pl.suites[0].r : '', t: o.maintenant});
    }
    if (String(n.case).indexOf('A-0.2/') !== 0) throw new Error('Vache couchée : ouvre la fiche A-0.2 et appelle.');
    if (s) { s.statut = 'abandonne'; s.remplacee_par = n.id; }
    return n;
  };

  /* faits donnés par les réponses du diagnostic (sortie « faits » du paquet, ex. résultat du laboratoire) */
  M.faits = function (P, s) {
    var out = {};
    liste(s && s.etapes).forEach(function (e) {
      if (e.annule) return;
      var c = caseDe(P, e.case);
      liste(c && c.sorties).forEach(function (x) { if (x.faits && x.r === e.r) Object.keys(x.faits).forEach(function (k) { out[k] = x.faits[k]; }); });
    });
    return out;
  };

  M.revenir = function (P, s, opt) {
    var e = null;
    for (var i = liste(s.etapes).length - 1; i >= 0; i--) if (!s.etapes[i].annule) { e = s.etapes[i]; break; }
    if (!e) return s;
    e.annule = true;
    s.dernieres = s.dernieres || {};
    s.dernieres[e.case] = {r: e.r, src: e.src, v: e.v === undefined ? null : e.v, cible: e.cible || null};
    if (s.statut === 'abandonne') s.statut = 'en_cours';
    recalculer(P, s);
    if (opt && opt.t) s.maj = horloge(opt.t);
    return s;
  };

  M.fin = function (P, s) {
    var c = caseCourante(P, s);
    if (!c) return null;
    var pl = plan(P, s, c), cartes = [], arbres = [], feuilles = [];
    /* une case « action » peut citer une carte par son code (ex. « traitement si positif (carte M-04) ») : la carte est montrée
       sur la case, avec « Continuer » (correction du paquet {case, champs: {cartes}}, 20/12) */
    if (c.t === 'protocole' || c.t === 'action') liste(c.cartes).forEach(function (k) { ajouterUnique(cartes, k); });
    pl.feuilles.forEach(function (f) {
      var fc = caseDe(P, f.cas); feuilles.push(f.cas);
      if (fc.t === 'protocole') liste(fc.cartes).forEach(function (k) { ajouterUnique(cartes, k); });
      plan(P, s, fc).ouv.forEach(function (x) { ajouterUnique(arbres, x.arbre); });
    });
    pl.ouv.forEach(function (x) { ajouterUnique(arbres, x.arbre); });
    var type = null;
    if (c.t === 'protocole') type = 'carte';
    else if (c.t === 'urgence') type = 'appel';
    else if (c.t === 'fin') type = 'fin';
    else if (arbres.length && (c.t === 'renvoi' || !cartes.length)) type = 'renvoi_T';
    else if (cartes.length) type = 'carte';
    if (!type) return null;
    var ap = c.appel || (type === 'appel' ? (C().APPEL || {}).FORMULE || 'formule' : null);
    return {type: type, cartes: cartes, case: c.id, appel: ap, suite: pl.mobiles.length > 0, arbres: arbres, feuilles: feuilles};
  };

  M.recalculer = function (P, s) { return recalculer(P, s); };
  /* ce que le robot a répondu (bouton « Revoir ce que le robot a répondu ») : étapes non annulées de src « robot » */
  M.robot = function (s) { return liste(s && s.etapes).filter(function (e) { return !e.annule && e.src === SRC('ROBOT', 'robot'); }); };

  /* ---------- vérification d'intégrité d'un paquet ---------- */
  M.verifier = function (P) {
    var E = [];
    if (!P || !P.arbres || typeof P.arbres !== 'object') return ['paquet sans arbres.'];
    var ix = index(P), types = C().TYPES_CASE || ['observation', 'question', 'action', 'urgence', 'protocole', 'renvoi', 'fin'];
    var ops = C().OPS || [], defs = C().MESURES || {};
    var ent = P.arbres[entree()];
    if (!ent) E.push('arbre d\'entrée ' + entree() + ' absent.');
    else if (ent.type !== 'A') E.push('arbre d\'entrée ' + entree() + ' : type « ' + ent.type + ' » (attendu A).');
    var existe = function (v) { return !!(ix.cases[v] || P.arbres[v]); };
    var aretes = {}, sTest = {mode: 'T', reprises: []};
    Object.keys(P.arbres).forEach(function (aid) {
      var ar = P.arbres[aid];
      if (ar.id !== undefined && ar.id !== aid) E.push(aid + ' : id « ' + ar.id + ' » différent de sa clé.');
      if (ar.type !== 'A' && ar.type !== 'T') E.push(aid + ' : type « ' + ar.type + ' » (A ou T).');
      if (!ar.cases || !ar.cases[ar.depart]) E.push(aid + ' : case de départ « ' + ar.depart + ' » absente.');
      Object.keys(ar.cases || {}).forEach(function (id) {
        var c = ar.cases[id];
        if (c.id !== id) E.push(id + ' : id « ' + c.id + ' » différent de sa clé.');
        if (String(id).split('/')[0] !== aid) E.push(id + ' : rangée dans ' + aid + '.');
        if (types.indexOf(c.t) < 0) E.push(id + ' : type « ' + c.t + ' » inconnu.');
        liste(c.sorties).forEach(function (x) { if (!existe(x.vers)) E.push(id + ' : sortie « ' + x.r + ' » vers ' + x.vers + ' inexistante.'); });
        liste(c.arbres).forEach(function (x) { if (!P.arbres[x]) E.push(id + ' : renvoi vers l\'arbre ' + x + ' inexistant.'); });
        liste(c.cases_cibles).forEach(function (x) { if (!ix.cases[x]) E.push(id + ' : renvoi vers la case ' + x + ' inexistante.'); });
        if (P.cartes) liste(c.cartes).forEach(function (k) { if (!P.cartes[k]) E.push(id + ' : carte ' + k + ' inexistante.'); });
        if (c.t === 'protocole' && !liste(c.cartes).length) E.push(id + ' : case de carte sans code de carte.');
        if (c.t === 'question') {
          var labs = liste(c.sorties).map(function (x) { return norm(x.r); });
          if (labs.length < 2) E.push(id + ' : question à moins de 2 réponses.');
          labs.forEach(function (l, i) { if (!l) E.push(id + ' : réponse vide dans une question.'); else if (labs.indexOf(l) !== i) E.push(id + ' : réponse « ' + l + ' » en double.'); });
        }
        liste(c.mesures).forEach(function (m) { if (!defs[m]) E.push(id + ' : mesure « ' + m + ' » inconnue.'); });
        if (c.appel !== null && c.appel !== undefined && c.appel !== 'formule' && c.appel !== 'direct') E.push(id + ' : appel « ' + c.appel + ' » inconnu.');
        var o = options(P, sTest, c);
        if (!o.length && ['fin', 'urgence', 'protocole'].indexOf(c.t) < 0) E.push(id + ' : impasse (' + c.t + ' sans suite).');
        aretes[id] = o.map(function (x) { return x.cas; }).filter(function (x) { return !!ix.cases[x]; });
      });
      /* chaque case atteignable depuis le départ de son arbre (par les liens qui restent dans l'arbre) */
      if (ar.cases && ar.cases[ar.depart]) {
        var vus = {}, pile = [ar.depart];
        while (pile.length) {
          var x = pile.pop();
          if (vus[x] || ix.arbreDe[x] !== aid) continue;
          vus[x] = 1;
          (aretes[x] || []).forEach(function (y) { if (!vus[y]) pile.push(y); });
        }
        Object.keys(ar.cases).forEach(function (id) { if (!vus[id]) E.push(id + ' : case inatteignable depuis le départ ' + ar.depart + '.'); });
      }
    });
    /* aucune boucle sans issue : de chaque case, on doit pouvoir arriver à une case sans suite (fin, carte, appel) */
    var inverse = {}, issue = {}, file = [];
    Object.keys(aretes).forEach(function (id) {
      if (!aretes[id].length) { issue[id] = 1; file.push(id); }
      aretes[id].forEach(function (y) { (inverse[y] = inverse[y] || []).push(id); });
    });
    while (file.length) { var z = file.pop(); (inverse[z] || []).forEach(function (w) { if (!issue[w]) { issue[w] = 1; file.push(w); } }); }
    Object.keys(aretes).forEach(function (id) { if (!issue[id]) E.push(id + ' : boucle sans issue (aucune fin atteignable).'); });
    /* table de pré-remplissage : cases, réponses et faits connus */
    var pr = P.preremplissage || {};
    Object.keys(pr).forEach(function (id) {
      var c = ix.cases[id], x = pr[id] || {};
      if (!c) { E.push('pré-remplissage : case ' + id + ' inexistante.'); return; }
      var labs = liste(c.sorties).map(function (y) { return y.r; });
      if (x.usage === 'jamais') return;                     // le robot ne répond jamais à cette case : rien d'autre à vérifier
      if (x.usage === 'regle') {                              // règle selon la personne : un réglage du contrat et une réponse d'office
        if (typeof x.reglage !== 'string' || !Object.prototype.hasOwnProperty.call(C().REGLAGES || {}, x.reglage)) E.push('pré-remplissage ' + id + ' : réglage « ' + x.reglage + ' » hors contrat.');
        if (labs.indexOf(x.non) < 0) E.push('pré-remplissage ' + id + ' : réponse d\'office « ' + x.non + ' » absente des sorties (' + labs.join(' / ') + ').');
        if (c.t !== 'question') E.push('pré-remplissage ' + id + ' : règle sur une case qui n\'est pas une question.');
        return;
      }
      var rs = [x.oui, x.non].concat(liste(x.cas).map(function (k) { return k && k.r; })).filter(function (y) { return y !== undefined && y !== null; });
      if (!rs.length) E.push('pré-remplissage ' + id + ' : aucune réponse (oui, non ou cas).');
      rs.forEach(function (r) { if (labs.indexOf(r) < 0) E.push('pré-remplissage ' + id + ' : réponse « ' + r + ' » absente des sorties (' + labs.join(' / ') + ').'); });
      (function voir(y) {
        if (Array.isArray(y)) { y.forEach(voir); return; }
        if (!y || typeof y !== 'object') return;
        var ch = y.fait || y.donnee;
        if (typeof ch === 'string') {
          if (!/^(animal|etat|utilisateur)\.[a-z_]+/.test(ch)) E.push('pré-remplissage ' + id + ' : fait « ' + ch + ' » hors contrat.');
          if (y.op && ops.length && ops.indexOf(y.op) < 0) E.push('pré-remplissage ' + id + ' : opérateur « ' + y.op + ' » inconnu.');
        }
        Object.keys(y).forEach(function (k) { if (k !== 'valeur' && typeof y[k] === 'object') voir(y[k]); });
      })(x);
    });
    return E;
  };

  /* pour les tests et les écrans : options et plan de la case courante (lecture seule) */
  M._plan = function (P, s) { var c = caseCourante(P, s); return c ? plan(P, s, c) : null; };
  M._index = index;

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= sante6/horizon.js (recopié tel quel) ======================= */
/* Arvorik v0.6.0 – santé v6 – HORIZON (lot 1) : l'animal lu dans la liste santé, les réponses que les données connaissent déjà
   (« Le robot dit… ») et la piste. JS pur : navigateur, Node (tests) et Apps Script V8. Contrat : docs/sante_v6.md § 4 et § 5.

     animal(ligne, extra?) → Animal         ligne de la liste santé (jour().sante.vaches, bloc « v6 » compris), bovin signalé,
                                             veau, ou Animal déjà fait ; extra = {categorie, source, maintenant, genere|donnees_le, age_j…}
     propose(paquet, idCase, contexte) → {r, dit, + origine, genre, frais, donnee_le, valeur, confirmer, robot_seul} | null
     indice(paquet, idCase, contexte) → {dit, origine, frais, donnee_le} | null   ce que le robot sait, sans répondre à la place
     regle(paquet, idCase, contexte) → {r, dit, origine: 'regle', reglage, liste, prenom} | null   réponse d'office selon la personne
     piste(paquet, animal, {maintenant}?) → {arbre, titre, dit: [..], case, depuis} | null
     evaluer(expression, contexte) → true | false | null           (null = inconnu)

   Règles (rien d'inventé) :
   - Une réponse n'est proposée que si la table de pré-remplissage du paquet (paquet.preremplissage, faite par le lot 1 à partir
     des seuils ÉCRITS dans le texte de la case) dit quelle donnée répond et avec quel seuil. Pas d'entrée → pas de proposition.
   - Un fait inconnu (null) ne propose rien. Deux températures qui ne disent pas la même chose (« accord ») : rien.
   - « frais » : la donnée a moins de 24 h (Horizon : heure de la liste santé, animal.donnees_le ; mesure : heure de la saisie).
     Le moteur s'en sert pour sauter la question (décision de Kevin du 20/12, réglage sante.v6.prerempli).
   - Exceptions écrites dans les DONNÉES (pas dans ce code) : « usage: jamais » (le robot ne répond jamais : urgence, températures),
     « confirmer: true » (proposé, jamais sauté), « robot_seul: [réponses] » (le robot ne répond seul que dans le sens qui bloque,
     ex. « pleine » ; l'autre sens est seulement proposé), « usage: piste » (sert à la piste et à l'indice, jamais de réponse),
     « usage: regle » (pas une donnée : réponse d'office selon la personne et un réglage, voir H.regle ; jamais proposée ici).
   Forme d'une entrée (paquet.preremplissage["A-0.1/03"]) :
     {donnee, op, valeur} ou {si: Expr}, {si_non: Expr}?, oui, non?, cas?: [{si: Expr, r, dit?, confirmer?}], dit, dit_oui?, dit_non?,
     origine: horizon|mesure|fiche, genre: calendrier|etat|categorie|historique|mesure, confirmer?, robot_seul?, usage?, texte_case,
     seuil_ecrit.  Expr = Fait {fait, op, valeur} | [Expr…] (toutes) | {tous: [..]} | {un: [..]} | {accord: [..]} (toutes vraies ou
     toutes fausses, sinon inconnu).
   « dit » : phrase courte lue après « Le robot dit : » ; {animal.x} ou {etat.x} = la valeur ; {v} = la 1re valeur ; {s} = pluriel. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var H = S6.horizon = {};
  function C() { return S6.C || {}; }
  function O() { return S6.outils || {}; }
  var JOUR_MS = 24 * 3600000;
  var QUARTIERS = {AVG: 'avant gauche', AVD: 'avant droit', ARG: 'arrière gauche', ARD: 'arrière droit'};

  function liste(x) { return Array.isArray(x) ? x : []; }
  function num(v) {
    if (O().num) return O().num(v);
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null;
  }
  function norm(s) { return O().norm ? O().norm(s) : String(s === null || s === undefined ? '' : s).toLowerCase().trim(); }
  function msDe(iso) { if (!iso) return null; var n = new Date(iso).getTime(); return isFinite(n) ? n : null; }
  function bool(v) {
    if (v === true || v === false) return v;
    var t = norm(v); return /^(oui|vrai|true|1)$/.test(t) ? true : /^(non|faux|false|0)$/.test(t) ? false : null;
  }
  function fait(ctx, ch) {
    if (O().fait) return O().fait(ctx, ch);
    var o = ctx, p = String(ch).split('.');
    for (var i = 0; i < p.length; i++) { if (o === null || o === undefined || typeof o !== 'object') return null; o = o[p[i]]; }
    return o === undefined ? null : o;
  }

  /* ---------- expressions à trois valeurs (vrai, faux, inconnu) ---------- */
  H.evaluer = function evaluer(x, ctx) {
    if (x === null || x === undefined) return null;
    if (Array.isArray(x)) return evaluer({tous: x}, ctx);
    if (x.tous || x.un || x.accord) {
      var l = liste(x.tous || x.un || x.accord).map(function (y) { return evaluer(y, ctx); });
      var vrai = 0, faux = 0;
      l.forEach(function (v) { if (v === true) vrai++; else if (v === false) faux++; });
      if (!l.length) return null;
      if (x.tous) return faux ? false : (vrai === l.length ? true : null);
      if (x.un) return vrai ? true : (faux === l.length ? false : null);
      return vrai === l.length ? true : (faux === l.length ? false : null);          // accord
    }
    var ch = x.fait || x.donnee;
    if (ch && O().condition) return O().condition(ctx, {fait: ch, op: x.op || '=', valeur: x.valeur});
    return null;
  };
  /* chemins des faits lus par une expression ou une entrée */
  function faitsDe(x, out) {
    out = out || [];
    if (Array.isArray(x)) { x.forEach(function (y) { faitsDe(y, out); }); return out; }
    if (!x || typeof x !== 'object') return out;
    var ch = x.fait || x.donnee;
    if (typeof ch === 'string' && out.indexOf(ch) < 0) out.push(ch);
    ['tous', 'un', 'accord', 'si', 'si_non'].forEach(function (k) { if (x[k]) faitsDe(x[k], out); });
    liste(x.cas).forEach(function (k) { if (k) faitsDe(k.si !== undefined ? k.si : exprDe(k), out); });
    return out;
  }
  function exprDe(e) { return e.si !== undefined ? e.si : (e.donnee || e.fait ? {fait: e.donnee || e.fait, op: e.op, valeur: e.valeur} : null); }

  /* ---------- « dit » : la phrase lue après « Le robot dit : » ---------- */
  function joli(ch, v) {
    if (v === null || v === undefined) return '?';
    if (typeof v === 'boolean') return v ? 'oui' : 'non';
    if (/quartier/.test(ch) && QUARTIERS[String(v).toUpperCase()]) return QUARTIERS[String(v).toUpperCase()];
    if (typeof v === 'number') {
      if (Math.abs(v) >= 10000 && Math.round(v) === v) return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      return O().fr ? O().fr(v) : String(v).replace('.', ',');
    }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    if (m) return m[3] + '/' + m[2];
    return String(v);
  }
  function remplir(modele, ctx, faits) {
    if (!modele) return '';
    var premier = faits.length ? fait(ctx, faits[0]) : null;
    return String(modele)
      .replace(/\{((?:animal|etat|utilisateur)(?:\.[a-z0-9_]+)+)\}/gi, function (m, ch) { return joli(ch, fait(ctx, ch)); })
      .replace(/\{v\}/g, function () { return joli(faits[0] || '', premier); })
      .replace(/\{s\}/g, function () { var n = num(premier); return n !== null && Math.abs(n) >= 2 ? 's' : ''; });
  }

  /* ---------- fraîcheur des données (moins de 24 h) ---------- */
  function fraicheur(ctx, faits) {
    var t = msDe(ctx && ctx.maintenant), frais = true, le = null, lus = 0;
    faits.forEach(function (ch) {
      var v = fait(ctx, ch);
      if (v === null || v === undefined) return;
      lus++;
      var quand;
      if (/^animal\./.test(ch)) quand = ctx.animal && ctx.animal.donnees_le;
      else if (/^etat\./.test(ch)) { var k = ch.split('.')[1]; quand = ctx.mesures_le && ctx.mesures_le[k] ? ctx.mesures_le[k] : (ctx.maintenant || null); }
      else quand = ctx.maintenant || null;
      var q = msDe(quand);
      /* moins de 24 h ; une heure de donnée plus de 2 h dans le futur (horloge fausse) n'est pas crue */
      if (t === null || q === null || t - q >= JOUR_MS || q - t > 2 * 3600000) frais = false;
      if (q !== null && (le === null || q > msDe(le))) le = quand;
    });
    return {frais: lus > 0 && frais, le: le};
  }

  /* ---------- la réponse d'une entrée ---------- */
  function reponseDe(e, ctx) {
    if (!e || typeof e !== 'object' || e.usage === 'jamais' || e.usage === 'regle') return null;
    var faits = faitsDe(e), r = null, dit = null, confirmer = !!e.confirmer;
    if (Array.isArray(e.cas)) {
      var bons = e.cas.filter(function (k) { return k && H.evaluer(k.si !== undefined ? k.si : exprDe(k), ctx) === true; });
      var rs = []; bons.forEach(function (k) { if (rs.indexOf(k.r) < 0) rs.push(k.r); });
      if (rs.length !== 1) return null;                       // aucune, ou plusieurs (limite écrite des deux côtés) : rien
      r = rs[0]; dit = bons[0].dit || e.dit; confirmer = confirmer || bons.some(function (k) { return !!k.confirmer; });
    } else {
      var v = H.evaluer(exprDe(e), ctx);
      if (v === true && e.oui) { r = e.oui; dit = e.dit_oui || e.dit; }
      else if (e.non && (e.si_non !== undefined ? H.evaluer(e.si_non, ctx) === true : v === false)) { r = e.non; dit = e.dit_non || e.dit; }
      else return null;
    }
    var connus = faits.filter(function (ch) { var w = fait(ctx, ch); return w !== null && w !== undefined; });
    var valeur = null;
    if (connus.length === 1) valeur = fait(ctx, connus[0]);
    else if (connus.length > 1) { valeur = {}; connus.forEach(function (ch) { valeur[ch] = fait(ctx, ch); }); }
    var f = fraicheur(ctx, connus);
    var seul = Array.isArray(e.robot_seul) ? e.robot_seul.slice() : null;
    return {r: r, dit: remplir(dit, ctx, connus), origine: e.origine || 'horizon', genre: e.genre || '',
      confirmer: confirmer || (seul !== null && seul.indexOf(r) < 0), robot_seul: seul,
      frais: f.frais, donnee_le: f.le, valeur: valeur, faits: connus};
  }
  function casePaquet(P, id) {
    var a = P && P.arbres && P.arbres[String(id).split('/')[0]];
    return a && a.cases ? a.cases[id] || null : null;
  }

  H.propose = function (P, id, ctx) {
    var e = P && P.preremplissage && P.preremplissage[id];
    if (!e || e.usage === 'piste' || e.usage === 'jamais' || e.usage === 'regle') return null;
    var p = reponseDe(e, ctx || {});
    if (!p) return null;
    var c = casePaquet(P, id);
    if (c && liste(c.sorties).map(function (s) { return s.r; }).indexOf(p.r) < 0) return null;
    return p;
  };
  /* réponse donnée d'office par une règle de Kevin selon la PERSONNE (pas une donnée du robot) : entrée « usage: regle »
       {usage: 'regle', reglage: <clé d'un réglage « prénoms »>, non: <réponse d'office>, dit: '… {liste} …', source}
     La personne (ctx.utilisateur.prenom) n'est pas dans la liste du réglage (ctx.reglages[reglage], vide → défaut du contrat,
     S6.C.pour) → {r, dit, origine: 'regle', reglage, liste, prenom}. Dans la liste, ou personne inconnue → null : la question
     est posée. Ex. Mastigram+ : seulement Xavier (décision de Kevin du 20/12, QK-09) → « Test possible ? » = « Non » (sans test). */
  H.regle = function (P, id, ctx) {
    var e = P && P.preremplissage && P.preremplissage[id], c = ctx || {};
    if (!e || e.usage !== 'regle' || typeof e.reglage !== 'string' || !e.reglage || e.non === undefined || e.non === null) return null;
    var regl = c.reglages && typeof c.reglages === 'object' ? c.reglages : {};
    var v = Object.prototype.hasOwnProperty.call(regl, e.reglage) ? regl[e.reglage] : undefined;
    var prenom = c.utilisateur && c.utilisateur.prenom ? String(c.utilisateur.prenom) : null;
    var dans = C().pour ? C().pour(v, prenom, e.reglage) : null;
    if (dans !== false) return null;
    var cs = casePaquet(P, id);
    if (cs && liste(cs.sorties).map(function (s) { return s.r; }).indexOf(e.non) < 0) return null;
    var brut = v === undefined || v === null || String(v).trim() === '' ? ((C().REGLAGES || {})[e.reglage] || '') : v;
    var noms = O().liste ? O().liste(brut) : String(brut).split(/\s*;\s*/);
    if (noms.length === 1 && /^(non|personne)$/i.test(noms[0])) noms = [];
    var lib = noms.length ? noms.join(' ou ') : 'personne';
    return {r: e.non, dit: String(e.dit || '').replace(/\{liste\}/g, lib), origine: 'regle', reglage: e.reglage, liste: lib, prenom: prenom};
  };
  H.indice = function (P, id, ctx) {
    var e = P && P.preremplissage && P.preremplissage[id];
    if (!e || e.usage !== 'piste') return null;
    var p = reponseDe(e, ctx || {});
    return p ? {dit: p.dit, origine: p.origine, frais: p.frais, donnee_le: p.donnee_le} : null;
  };

  /* ---------- la piste (« Piste : Mamelle (A-1.1) ») ----------
     On parcourt l'arbre d'entrée puis l'examen d'entrée de l'animal avec les seules réponses que les données connaissent ; une
     question sans réponse connue suit « Non » (on cherche plus loin, rien n'est conclu) ; la première réponse connue qui mène à
     un renvoi hors de l'arbre d'entrée donne la piste. Ce n'est qu'une piste : le diagnostic pose toutes ses questions. */
  function suivante(P, vers) {
    if (P.arbres[vers]) { var a = P.arbres[vers]; return a.cases[a.depart] || null; }
    return casePaquet(P, vers);
  }
  H.piste = function (P, animal, o) {
    if (!P || !P.arbres || !animal) return null;
    var ent = C().ARBRE_ENTREE || 'A-0', a0 = P.arbres[ent];
    if (!a0) return null;
    var ctx = {animal: animal, etat: {}, maintenant: (o && o.maintenant) || null, reponses_securite: {}};
    var c = a0.cases[a0.depart], via = null;
    for (var n = 0; n < 300 && c; n++) {
      var sorties = liste(c.sorties), arbreIci = String(c.id).split('/')[0];
      if (c.t === 'question') {
        var e = P.preremplissage && P.preremplissage[c.id], p = e ? reponseDe(e, ctx) : null;
        var s = p ? sorties.filter(function (x) { return x.r === p.r; })[0] : null;
        if (s) via = {case: c.id, dit: p.dit};
        else { s = sorties.filter(function (x) { return norm(x.r) === 'non'; })[0]; via = null; }
        if (!s) return null;
        c = suivante(P, s.vers);
      } else if (c.t === 'renvoi') {
        var cibles = liste(c.arbres).filter(function (x) { return P.arbres[x]; });
        /* sans réponse connue on s'arrête, sauf au passage « Quel animal ? » → examen d'entrée dans l'arbre d'entrée
           (depuis le 25/12, une vache va de « couchée ? » → « Non » au renvoi sans qu'une donnée ait répondu) */
        if (!cibles.length || (!via && arbreIci !== ent)) return null;
        if (arbreIci === ent) {                                  // « Quel animal ? » : on entre dans l'examen de l'animal
          if (cibles.length !== 1) return null;
          c = suivante(P, cibles[0]); via = null; continue;
        }
        var cible = P.arbres[cibles[0]];
        return {arbre: cible.id || cibles[0], titre: cible.titre || cibles[0], dit: via.dit ? [via.dit] : [], case: c.id, depuis: via.case};
      } else if ((c.t === 'observation' || c.t === 'action') && sorties.length) {
        c = suivante(P, sorties[sorties.length - 1].vers);
      } else return null;
    }
    return null;
  };

  /* ---------- l'animal ---------- */
  function categorieDe(texte, lactation) {
    var t = norm(texte);
    if (/veau|velle|taurillon/.test(t)) return 'veau';
    if (/genisse/.test(t)) return 'genisse';
    if (/vache|tarie|lactation|\bvl\b|primipare|multipare/.test(t)) return 'vache';
    if (!t && num(lactation) !== null && num(lactation) >= 1) return 'vache';
    return null;
  }
  /* quartier en alerte écrit dans un critère ou une raison Horizon : « Conductivité AvG », « conductivité avant gauche » */
  function quartiersDe(textes) {
    var out = [];
    liste(textes).forEach(function (x) {
      var t = norm(x);
      if (!/conductivit/.test(t)) return;
      var m = /\b(av|ar)\s*([gd])\b/.exec(t) || /\b(avant|arriere)\s+(gauche|droit)/.exec(t);
      if (!m) return;
      var code = (m[1].slice(0, 2) === 'av' ? 'AV' : 'AR') + (m[2].charAt(0) === 'g' ? 'G' : 'D');
      if (out.indexOf(code) < 0) out.push(code);
    });
    return out;
  }
  function baisse(d24, normale) {
    var a = num(d24), b = num(normale);
    if (a === null || b === null || !(b > 0)) return null;
    return Math.round((1 - a / b) * 100);
  }
  /* dernières 24 h en % de la normale (médiane J-14 à J-7 écrite chaque matin par le PC des robots) ; pas arrondie à l'entier
     (74,6 % reste sous 75 %) : seulement débarrassée du bruit des flottants */
  function pctNormale(d24, normale) {
    var a = num(d24), b = num(normale);
    if (a === null || b === null || !(b > 0) || a < 0) return null;
    return Math.round(a / b * 100 * 1e4) / 1e4;
  }
  var CHAMPS = ['numero', 'nom', 'sexe', 'age_j', 'lactation', 'jours_lactation', 'tarie', 'gestante', 'gestation_j', 'inseminee', 'poids_kg',
    'poids_source', 'poids_date', 'au_robot', 'propylene_robot', 'lot', 'cellules', 'quartier_alerte', 'quartiers', 'alertes_robot', 'mesures',
    'normale', 'source', 'donnees_le', 'mammites_lactation', 'derniere_mammite', 'activite', 'rumination_pct_normale', 'ingestion_pct_normale',
    'derniere_traite', 'traite_recente', 'resultat_labo', 'resultat_labo_recu', 'prelevement_le'];
  /* la dernière traite RÉELLE date de moins de n heures (réglage sante.v6.traite_recente_h) : elle était debout au robot.
     Jamais « faux » : une traite ancienne ou inconnue ne dit pas qu'elle est couchée ; une heure dans le futur n'est pas crue. */
  function traiteRecente(derniere, maintenant, heures) {
    var d = msDe(derniere), t = msDe(maintenant), n = num(heures);
    if (n === null) n = num((C().REGLAGES || {})['sante.v6.traite_recente_h']);
    if (d === null || t === null || n === null || d > t) return null;
    return t - d < n * 3600000 ? true : null;
  }
  H.animal = function (ligne, extra) {
    var L = ligne || {}, X = extra || {}, v6 = (L.v6 && typeof L.v6 === 'object') ? L.v6 : {};
    var g = function (k) { return v6[k] !== undefined && v6[k] !== null ? v6[k] : (L[k] !== undefined ? L[k] : null); };
    var lact = num(L.lactation), cat = categorieDe(L.categorie || L.cat || '', lact);
    var jours = num(L.jours_lactation !== undefined ? L.jours_lactation : L.jours);
    var catTexte = norm(L.categorie || '');
    var tarie = bool(g('tarie'));
    if (tarie === null && /tarie/.test(catTexte)) tarie = true;
    else if (tarie === null && /lactation/.test(catTexte)) tarie = false;
    /* quartiers : bloc v6 d'abord (alerte du robot), sinon critères et raisons d'Horizon */
    var q = v6.quartiers && typeof v6.quartiers === 'object' ? v6.quartiers : (L.quartiers && typeof L.quartiers === 'object' ? L.quartiers : null);
    var enAlerte = [];
    if (q) Object.keys(QUARTIERS).forEach(function (k) { var x = q[k]; if (x && (x.alerte === true || (typeof x.alerte === 'string' && x.alerte && bool(x.alerte) !== false))) enAlerte.push(k); });
    if (!enAlerte.length) enAlerte = quartiersDe(liste(L.criteres).concat(liste(L.pourquoi)));
    if (!enAlerte.length && L.quartier_alerte) enAlerte = [String(L.quartier_alerte).toUpperCase()];
    /* inséminée (décision de Kevin du 20/12 : inséminée = gestante possible) : bloc v6, sinon l'état de reproduction d'Horizon ;
       une vache confirmée gestante a été inséminée ; sinon inconnu (null) */
    var inseminee = bool(g('inseminee'));
    if (inseminee === null && /ins[eé]min/i.test(String(L.reproduction || ''))) inseminee = true;
    if (inseminee === null && bool(g('gestante')) === true) inseminee = true;
    var poids = num(g('poids_kg'));
    var m = L.mesures || null, nm = L.normale || null, d24 = (m && m.dernieres_24h) || {};
    var a = {
      numero: L.numero !== undefined && L.numero !== null ? String(L.numero) : (L.animal !== undefined && L.animal !== null ? String(L.animal) : ''),
      nom: L.nom || '', categorie: cat, sexe: L.sexe || null, age_j: num(L.age_j),
      lactation: lact, jours_lactation: jours, tarie: tarie,
      gestante: bool(g('gestante')), gestation_j: num(g('gestation_j')), inseminee: inseminee,
      poids_kg: poids, poids_source: poids !== null ? (L.poids_source || 'horizon') : null, poids_date: g('poids_date'),
      au_robot: bool(g('au_robot')), propylene_robot: g('propylene_robot'), lot: g('lot') || '', cellules: num(g('cellules')),
      quartier_alerte: enAlerte[0] || null, quartiers_alerte: enAlerte, quartiers: q || {},
      alertes_robot: liste(v6.alertes_robot || L.alertes_robot).slice(), criteres: liste(L.criteres).slice(),
      mesures: m, normale: nm, activite: g('activite'), mammites_lactation: num(g('mammites_lactation')), derniere_mammite: g('derniere_mammite'),
      rumination_baisse_pct: baisse(d24.rumination, nm && nm.rumination), lait_baisse_pct: baisse(d24.lait, nm && nm.lait),
      ingestion_baisse_pct: baisse(d24.ingestion, nm && nm.ingestion),
      rumination_pct_normale: pctNormale(d24.rumination, nm && nm.rumination), ingestion_pct_normale: pctNormale(d24.ingestion, nm && nm.ingestion),
      traitement: L.traitement || null, reproduction: L.reproduction || '',
      derniere_traite: g('derniere_traite'), traite_recente: null, resultat_labo: g('resultat_labo'), resultat_labo_recu: bool(g('resultat_labo_recu')),
      prelevement_le: g('prelevement_le'),
      source: X.source || L.source || (L.signale || L.motifs ? 'signale' : (L.v6 || L.mesures || L.criteres ? 'horizon' : 'manuel')),
      donnees_le: X.donnees_le || X.genere || L.donnees_le || L.genere || null
    };
    if (a.au_robot === null && L.robot !== undefined && L.robot !== null && String(L.robot).trim()) a.au_robot = true;
    /* âge d'un veau : donné, ou calculé depuis la naissance avec l'heure donnée (jamais l'horloge cachée) */
    var naissance = X.naissance || L.naissance || L.date_naissance || null, quand = msDe(X.maintenant);
    if (a.age_j === null && naissance && quand !== null && msDe(naissance) !== null) a.age_j = Math.floor((quand - msDe(naissance)) / JOUR_MS);
    /* ce que l'appelant sait mieux (fiche du veau, réponse de sante.v6_animal…) passe devant */
    Object.keys(X).forEach(function (k) { if (CHAMPS.indexOf(k) >= 0 && X[k] !== undefined) a[k] = X[k]; });
    if (X.categorie) a.categorie = categorieDe(X.categorie, a.lactation) || a.categorie;
    if (X.quartier_alerte && a.quartiers_alerte.indexOf(X.quartier_alerte) < 0) a.quartiers_alerte.unshift(X.quartier_alerte);
    if (a.au_robot === null && (a.categorie === 'veau' || a.categorie === 'genisse')) a.au_robot = false;
    a.traite_recente = a.categorie === 'vache' && a.tarie !== true ? traiteRecente(a.derniere_traite, X.maintenant, X.traite_recente_h) : null;
    return a;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= sante6/doses.js (recopié tel quel) ======================= */
/* Arvorik v0.6.0 – santé v6 – DOSES ET DÉLAIS : dose au poids, points d'injection, plan des administrations, dates de fin
   des délais lait et viande, quantité à sortir du stock.
   JS pur : navigateur, Node (tests) et Apps Script V8 (recopié dans apps-script/Sante6Noyau.gs par outils/sante6_noyau_gs.js).
   Contrat : docs/sante_v6.md § 6 (PLAN D.5). Fichier du lot 2. Il lit sante6/contrat.js (S6.outils), chargé avant lui.
   Ce fichier ne décide jamais d'un interdit (c'est S6.controles) et ne lit aucun réglage QK (déjà appliqués par S6.paquet.preparer).
   Aucune donnée de la ferme ici : les doses viennent du paquet (lignes vérifiées sur le PDF v6). Aucune date cachée : « maintenant »
   est toujours donné (contexte.maintenant, argument de delais).

   RÈGLES DE CALCUL (figées par le contrat ; ne pas les changer sans le chef d'orchestre)
   1. Dose au poids = mL/kg × poids (fourchette si ml_par_kg_max). Arrondi (S6.outils.arrondi) : au pas du réglage
      sante.v6.arrondi_ml (0,5 mL) à partir de 5 mL, au 0,05 mL en dessous (le PDF écrit « 1,25 mL pour 50 kg »). Au plus proche,
      moitié vers le haut ; vers le bas si la ligne porte arrondi: "bas" (produit à marge étroite, S-12 « jamais plus que la
      dose »). Jamais au-dessus d'un plafond écrit (dose_max_ml) : on descend au pas inférieur. Fourchette écrite (ml_par_kg +
      ml_par_kg_max) : « de … à … mL », l'appli ne choisit pas (quantité notée au moment du geste).
      Exemple du PDF (exemple : poids → dose) : la dose calculée pour ce poids, avec la règle d'arrondi du contrat (0,5 mL), doit
      être IDENTIQUE à celle du PDF. Sinon la ligne est douteuse : aucune dose, le texte du PDF à la place (etat « texte »).
   2. Points d'injection (seulement si un maximum par point est écrit) : n = plafond(dose / max) ; volumes égaux = dose / n,
      arrondi au 0,1 mL, jamais au-dessus du maximum. Pas de maximum écrit : pas de nombre de points (rien d'inventé : le PDF dit
      parfois « en plusieurs points » sans volume).
   3. Poids : la réponse de l'écran (reponses_securite « animal.poids_kg ») d'abord, sinon animal.poids_kg ; entre 20 et 1 200 kg
      (S6.C.MESURES.poids_kg) ; un poids Horizon daté (animal.poids_date) de plus de sante.v6.poids_age_max_j jours (60) ne compte
      pas. Sinon manque « poids » et aucune dose au poids.
   4. Lignes : catégorie de l'animal + condition.si (S6.outils.conditions). Fait inconnu → la ligne attend, manque reçoit le fait.
      2e choix seulement si demandé (options.choix). Lignes à compléter, non vérifiées, en mode texte ou illisibles : aucun chiffre.
      Qui : salarié formé (réglage sante.v6.formes, par geste), Kevin ou Xavier (direction), vétérinaire ; un geste réservé garde
      le produit et « Réservé à … » ; le salarié ne voit pas la dose (choix G3) sauf réglage sante.v6.dose_reservee_visible.
      Voies (« IV ou IM ou SC ») : le salarié n'a que les voies de voies_salarie (donnée du paquet) ; sans ce champ, toutes sauf
      la veine (décision de Kevin du 20/12 : aucune IV par un salarié) ; aucune voie permise → geste réservé.
   5. Délai retenu (règle fixe 4, S-03) = le plus long entre : h du paquet, minimum_h, ordonnance_h, et le minimum recalculé ici
      (notice ; hors notice : 1,5 × notice arrondi au jour supérieur comme le PDF, 7,5 → 8 j ; notice 0 → 24 h ; produit non
      autorisé (delai.non_autorise) : 7 j de lait, 28 j de viande). Jamais moins que la notice. Ordonnance plus courte que le
      minimum : on garde le minimum et on cite les deux.
   6. Fin d'un délai = DERNIÈRE administration de la ligne + délai, puis heure pleine suivante (inchangée si déjà pile).
      Aux changements d'heure, on garde le plus tard de deux calculs (heures réellement écoulées ; même heure au calendrier) :
      le délai n'est jamais raccourci, quelle que soit la façon de compter. Pour la carte : la fin la plus tardive des lignes
      retenues ; « interdit » → « jamais » ; « à compléter » → pas de date (seulement « au moins jusqu'au … » et la consigne
      d'appel) ; délai 0 partout → « aucun délai ». Avant la dernière administration, la fin est « prévue » sur le plan (une
      administration pas encore notée compte au plus tôt à « maintenant ») ; elle devient définitive quand toutes les
      administrations prévues sont notées (ou la ligne arrêtée). Heure d'une administration inconnue → pas de date inventée :
      « x j après la dernière administration » (+ « au moins jusqu'au … » si une partie est connue).
   7. Plusieurs lignes du même produit sans ordre écrit (debut_h / plan_h absents : « J1 » puis « J2 et J3 », ou deux lignes au
      choix) : seule la 1re garde des heures prévues ; les heures des suivantes ne sont pas devinées (fin non datée tant
      qu'elles ne sont pas notées) ; un avertissement le dit. Lignes « au choix » (même condition « A ou B », sans ordre) :
      avertissement, l'écran fait choisir (options.lignes).
   8. Jamais NaN, jamais un nombre négatif : une valeur illisible ne donne aucun nombre (texte du PDF ou « à compléter »).
   9. Dose fixe pour toute vache (ligne en mode « fixe » avec poids_notice_min_kg ; décision de Kevin du 20/12 : « aucune vache
      n'est plus légère, dose fixe ») : la dose reste celle écrite. Si le poids connu (règle 3) est SOUS poids_notice_min_kg, la
      dose dépasse la notice : délais « hors notice » (au moins 1,5 fois la notice, notice 0 → 1 j ; règle 5), sans alerte ni
      question pour le salarié (lignePrescrite.hors_notice_poids le garde pour Kevin). Poids inconnu ou au moins égal : la notice.
   Piqûres (règle 2) : texte « 4 piqûres de 5 mL » (mots de Kevin, QK-02), une ligne discrète sur la carte.

   Champs de ligne facultatifs lus ici (contrat § 6) : dose_max_ml (plafond écrit ; dose_max accepté en repli), debut_h (décalage
   du début de la ligne, ex. « J2 et J3 » = 24), plan_h (heures de chaque administration depuis le début de la ligne),
   delai.lait.depart / delai.viande.depart = « velage » (+ options.velage), arrondi: "bas", voies / voies_salarie / voie_texte.
   En plus du contrat (demandé au chef, rapport du lot 2) : delai.<sorte>.non_autorise (plancher S-03), kevin_seul, masquee
   (écrits par l'outil ou le filtre du paquet) ; poids_notice_min_kg (règle 9, contrat § 15). */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var H = 3600000;                       // une heure en ms
  var PAS_BAS = 0.05, SEUIL_PAS = 5;     // sous 5 mL : au 0,05 mL (contrat : S6.outils.arrondi)
  var PAS_DEFAUT = 0.5;                  // à partir de 5 mL (réglage sante.v6.arrondi_ml)
  var PAS_POINT = 0.1;                   // volume par point d'injection
  var PLANCHER_NOTICE_0 = 24;            // S-03 : notice 0, au-delà de la notice → au moins 1 j
  var PLANCHER_NON_AUTORISE = {lait: 168, viande: 672};   // S-03 : non autorisé vache laitière 7 j ; boucherie 28 j
  var JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var TYPES_DELAI = ['notice', 'hors_notice', 'ordonnance', 'sans_objet', 'interdit', 'a_completer'];
  var MODES = ['par_poids', 'fixe', 'par_quartier', 'par_onglon', 'texte'];
  var UNITES_INVARIABLES = ['ml', 'l', 'kg', 'g', 'mg', 'ui', 'bolus', 'cc'];
  var ETATS_DONNES = {ok: 1, texte: 1, reserve: 1, a_completer: 1};   // lignes retenues (pas « hors_condition »)
  /* bornes de lecture (au-delà : valeur illisible, jamais un calcul absurde) */
  var NB_MAX = 100, PLAN_MAX_H = 24 * 366, DELAI_MAX_H = 24 * 3660;

  function O() {
    if (!S6.outils || typeof S6.outils.conditions !== 'function') throw new Error('sante6/contrat.js doit être chargé avant sante6/doses.js');
    return S6.outils;
  }

  /* ---------- nombres ---------- */
  function num(v) { return O().num(v); }                                       // nombre fini ou null (« 12,5 » accepté)
  function pos(v) { var x = num(v); return x !== null && x > 0 ? x : null; }    // strictement positif
  function posOuZero(v) { var x = num(v); return x !== null && x >= 0 ? x : null; }
  function entierPos(v) { var x = num(v); return x !== null && x >= 1 && Math.floor(x) === x ? x : null; }
  function nbLisible(v) { var x = entierPos(v); return x !== null && x <= NB_MAX ? x : null; }        // nombre d'administrations
  function heures(v, max) { var x = posOuZero(v); return x !== null && x <= max ? x : null; }       // heures bornées
  function propre(x) { return Math.round(x * 1e6) / 1e6; }                      // enlève le bruit des flottants
  function egal(a, b) { return a !== null && b !== null && Math.abs(a - b) < 1e-9; }
  /* nombre à la française, sans zéro inutile : 17.5 → « 17,5 » ; 1.25 → « 1,25 » ; 70 → « 70 » ; jamais « NaN » */
  function fr(x, maxDec) {
    var n = num(x); if (n === null) return '';
    var d = maxDec === undefined ? 2 : maxDec, f = Math.pow(10, d);
    var s = (Math.round(n * f) / f).toFixed(d);
    if (d > 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('.', ',');
  }
  function chaine(v) { return typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : ''; }   // texte affichable
  function liste(v) { return Array.isArray(v) ? v.filter(function (x) { return x !== null && x !== undefined && x !== ''; }) : (v ? [v] : []); }
  function estML(u) { return typeof u === 'string' && O().norm(u) === 'ml'; }
  function uniteDe(u) { return typeof u === 'string' ? u : ''; }
  function unite(u, q) {   // « seringue » → « seringues » au pluriel ; mL, kg, bolus… invariables
    var s = String(u === null || u === undefined ? '' : u);
    if (!(q > 1) || !/^[a-zàâçéèêëîïôûùüÿœ]+$/i.test(s) || /[sx]$/i.test(s) || UNITES_INVARIABLES.indexOf(s.toLowerCase()) >= 0) return s;
    return s + 's';
  }
  function avecUnite(q, u) { var s = unite(u, q); return fr(q) + (s ? ' ' + s : ''); }
  function duree(h) {   // 120 → « 5 j » ; 108 → « 108 h » ; 36 → « 36 h »
    var x = num(h); if (x === null) return '';
    return x % 24 === 0 ? fr(x / 24) + ' j' : fr(x) + ' h';
  }
  function reglage(ctx, cle) {
    var r = ctx && ctx.reglages;
    return r && typeof r === 'object' && Object.prototype.hasOwnProperty.call(r, cle) ? r[cle] : undefined;
  }
  function vrai(v) { return v === true || v === 1 || /^(oui|vrai|true|1)$/i.test(String(v === undefined || v === null ? '' : v).trim()); }

  /* ---------- 1. arrondi d'une dose (mL) ---------- */
  /* même règle que S6.outils.arrondi (au pas à partir de 5 mL, au 0,05 mL en dessous, moitié vers le haut) ; en plus :
     plafond écrit jamais dépassé (on descend au pas inférieur) ; arrondi vers le bas si la ligne le demande.
     null si la valeur n'est pas un nombre positif ou nul. */
  function pasPour(x, pas) { return x < SEUIL_PAS ? PAS_BAS : (pos(pas) || PAS_DEFAUT); }
  /* bas = true (champ de ligne arrondi: "bas", produit à marge étroite, ex. S-12 « jamais plus que la dose ») : vers le bas */
  function arrondir(ml, pas, plafond, bas) {
    var x = num(ml); if (x === null || x < 0) return null;
    var p = pasPour(x, pas), r;
    if (bas === true) { var qb = Math.round(p * 1e6); r = Math.floor(Math.round(x * 1e6) / qb) * qb / 1e6; }
    else r = num(O().arrondi(x, p));
    if (r === null || r < 0) return null;
    var c = posOuZero(plafond);
    if (c !== null && r > c + 1e-9) {
      var q = Math.round(pasPour(c, pas) * 1e6);
      r = Math.floor(Math.round(c * 1e6) / q) * q / 1e6;
    }
    return propre(r);
  }

  /* ---------- 2. points d'injection ---------- */
  /* dose et maximum par point (mL) → {n, ml_par_point, max_ml, volumes, texte} ; sans maximum écrit : n = null (rien d'inventé) */
  function points(doseMl, maxMl) {
    var d = num(doseMl), m = pos(maxMl), vide = {n: null, ml_par_point: null, max_ml: m, volumes: [], texte: ''};
    if (d === null || d <= 0 || m === null) return vide;
    var c = Math.round(d * 100), cm = Math.round(m * 100);                      // centièmes de mL (entiers exacts)
    if (c <= 0 || cm <= 0) return vide;
    var n = Math.floor((c + cm - 1) / cm), v;                                   // n = plafond(dose / max)
    if (n === 1) v = c;                                                         // un seul point : la dose telle quelle
    else {
      v = Math.floor((2 * c + 10 * n) / (20 * n)) * 10;                         // dose / n au 0,1 mL, moitié vers le haut
      if (v > cm) v = Math.floor(cm / 10) * 10;                                 // jamais au-dessus du maximum
      if (v <= 0) return vide;
    }
    var vol = propre(v / 100), volumes = [];
    for (var k = 0; k < n; k++) volumes.push(vol);
    /* mots de Kevin (20/12) : « 4 piqûres de 5 mL » ; le maximum n'est rappelé que si les piqûres sont plus petites que lui */
    var texte = n === 1 ? '1 piqûre' : n + ' piqûres de ' + fr(vol) + ' mL' + (v === cm ? '' : ' (' + fr(m) + ' mL au plus par piqûre)');
    return {n: n, ml_par_point: vol, max_ml: m, volumes: volumes, texte: texte};
  }

  /* ---------- dates (heure locale de l'appareil ; Europe/Paris côté serveur) ---------- */
  function estDate(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
  function lireDate(v) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
    var d;
    if (estDate(v)) d = new Date(v.getTime());
    else if (typeof v === 'number') d = new Date(v);
    else {
      var s = String(v).trim(), m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/.exec(s);
      if (m) {                                                                  // sans décalage : heure locale
        d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
        if (d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3] || +(m[4] || 0) > 23 || +(m[5] || 0) > 59) return null;   // « 2026-13-45 »
      } else d = new Date(s);
    }
    return isNaN(d.getTime()) ? null : d;
  }
  function deux(n) { return (n < 10 ? '0' : '') + n; }
  /* instant → ISO avec le décalage local : « 2026-12-28T08:00:00+01:00 » */
  function iso(d) {
    if (!d) return null;
    var o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-'; o = Math.abs(o);
    return d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()) + 'T' + deux(d.getHours()) + ':' + deux(d.getMinutes()) + ':' +
      deux(d.getSeconds()) + s + deux(Math.floor(o / 60)) + ':' + deux(o % 60);
  }
  /* « mar. 29/12 à 8 h » ; l'année est ajoutée si elle n'est pas celle de la date de référence */
  function dateTexte(d, ref) {
    if (!d) return '';
    var s = JOURS[d.getDay()] + ' ' + deux(d.getDate()) + '/' + deux(d.getMonth() + 1);
    if (!ref || ref.getFullYear() !== d.getFullYear()) s += '/' + d.getFullYear();
    return s + ' à ' + d.getHours() + ' h' + (d.getMinutes() ? ' ' + deux(d.getMinutes()) : '');
  }
  /* heure pleine suivante (inchangée si déjà pile) ; jamais avant l'instant donné (heure en double du passage à l'heure d'hiver) */
  function heurePleine(d) {
    if (!d.getMinutes() && !d.getSeconds() && !d.getMilliseconds()) return d;
    var t = new Date(d.getTime()); t.setMinutes(0, 0, 0);
    t = new Date(t.getTime() + H);
    for (var i = 0; i < 3 && t.getTime() <= d.getTime(); i++) t = new Date(t.getTime() + H);
    return t;
  }
  /* instant + délai : le plus tard entre les heures réellement écoulées et la même heure au calendrier (changement d'heure) */
  function ajouterDelai(d, h) {
    var abs = d.getTime() + h * H, j = Math.floor(h / 24), reste = h - j * 24;
    var c = new Date(d.getTime()); c.setDate(c.getDate() + j);
    return new Date(Math.max(abs, c.getTime() + reste * H));
  }
  function finInstant(derniere, h) { return heurePleine(ajouterDelai(derniere, h)); }

  /* ---------- 5. délai retenu d'une ligne (lait ou viande) ---------- */
  /* → {h, type, notice_h, minimum_h, ordonnance_h, texte, cite, depart, ecart} ; h = null si sans objet, interdit ou à compléter
     horsNotice = true : la dose donnée dépasse la notice pour cet animal (dose fixe, poids sous poids_notice_min_kg, règle 9) :
     au moins 1,5 fois la notice (notice 0 → 24 h), quel que soit le type écrit dans le paquet ; notice inconnue → à compléter. */
  function delaiRetenu(d, departDefaut, sorte, horsNotice) {
    var r = {h: null, type: 'a_completer', notice_h: null, minimum_h: null, ordonnance_h: null, texte: '', cite: '',
      depart: departDefaut || 'derniere_administration', ecart: ''};
    if (!d || typeof d !== 'object') { r.ecart = 'aucun délai écrit'; return r; }      // jamais « 0 » par défaut
    r.texte = String(d.texte || ''); r.cite = String(d.cite || '');
    if (d.depart) r.depart = String(d.depart);
    r.type = TYPES_DELAI.indexOf(d.type) >= 0 ? d.type : 'a_completer';
    if (r.type === 'sans_objet' || r.type === 'interdit' || r.type === 'a_completer') {
      if (TYPES_DELAI.indexOf(d.type) < 0) r.ecart = chaine(d.type) ? 'type de délai inconnu : ' + chaine(d.type) : 'type de délai absent';
      return r;
    }
    /* deux départs (défaut P1) : « la plus tardive de X après le vêlage et Y après le traitement ». Illisible → à compléter,
       jamais une date trop courte */
    if (d.et !== undefined && d.et !== null) {
      var et = Array.isArray(d.et) && d.et.length === 2 ? d.et.map(function (e) {
        return e && (e.depart === 'velage' || e.depart === 'derniere_administration') && heures(e.h, DELAI_MAX_H) !== null
          ? {depart: e.depart, h: heures(e.h, DELAI_MAX_H)} : null;
      }) : [];
      if (et.length !== 2 || !et[0] || !et[1] || et[0].depart === et[1].depart) { r.type = 'a_completer'; r.ecart = 'délai à deux départs illisible'; return r; }
      if (horsNotice === true) et.forEach(function (e) { e.h = Math.max(e.h, e.h === 0 ? PLANCHER_NOTICE_0 : Math.ceil(1.5 * e.h / 24 - 1e-9) * 24); });
      r.et = et; r.regle = 'la_plus_tardive';
    }
    var h = heures(d.h, DELAI_MAX_H), notice = heures(d.notice_h, DELAI_MAX_H), mini = heures(d.minimum_h, DELAI_MAX_H), ord = heures(d.ordonnance_h, DELAI_MAX_H);
    if (horsNotice === true && notice === null && r.type === 'notice') notice = h;     // délai de type « notice » : h est la notice
    r.notice_h = notice; r.ordonnance_h = ord;
    if (h === null && notice === null && mini === null && ord === null) { r.type = 'a_completer'; r.ecart = 'délai sans nombre lisible'; return r; }
    /* 1,5 × la notice impossible à calculer : rien d'inventé ; un délai déjà « hors notice » dans le paquet (calculé par l'outil
       avec la règle de la mission) reste tel quel */
    if (horsNotice === true && notice === null && !(r.type === 'hors_notice' && h !== null)) {
      r.type = 'a_completer'; r.ecart = 'dose au-dessus de la notice pour ce poids, délai de la notice absent'; return r;
    }
    // minimum légal recalculé (S-03) : jamais moins que la notice ; hors notice 1,5 × notice au jour supérieur ; notice 0 → 24 h
    var plancher = 0, hn = r.type === 'hors_notice' || horsNotice === true;
    if (notice !== null) plancher = hn ? (notice === 0 ? PLANCHER_NOTICE_0 : Math.ceil(1.5 * notice / 24 - 1e-9) * 24) : notice;
    if (d.non_autorise === true && PLANCHER_NON_AUTORISE[sorte]) plancher = Math.max(plancher, PLANCHER_NON_AUTORISE[sorte]);
    if (mini !== null && mini > plancher) plancher = mini;
    r.minimum_h = plancher;
    var retenu = Math.max(h === null ? 0 : h, plancher, ord === null ? 0 : ord);
    if (horsNotice === true) {
      /* pas un écart du paquet : le paquet donne la notice, la règle 9 l'allonge pour cet animal (sans bruit pour le salarié) */
      if (r.type === 'notice') r.type = 'hors_notice';
      r.hors_notice_poids = true;
      if (r.type === 'hors_notice' && notice !== null)
        r.texte = duree(retenu) + ' (dose au-dessus de la notice pour ce poids : ' + (notice === 0 ? 'notice 0 j, au moins 1 j' : 'au moins 1,5 fois la notice de ' + duree(notice)) + ')';
    } else if (h === null || h < retenu) r.ecart = 'délai du paquet ' + (h === null ? 'absent' : duree(h)) + ' : retenu ' + duree(retenu) + ' (notice, minimum légal ou ordonnance)';
    r.h = retenu;
    if (ord !== null && ord < retenu && !r.cite) r.cite = "L'ordonnance dit " + duree(ord) + ' ; le minimum légal est ' + duree(retenu) + ' : on garde ' + duree(retenu) + '.';
    return r;
  }

  /* ---------- plan des administrations ---------- */
  function nombreAdministrations(l) {
    var a = nbLisible(l.nb_max), b = nbLisible(l.nb);
    return a !== null && (b === null || a >= b) ? a : b;
  }
  /* heures de chaque administration depuis la 1re de la ligne (null = heure pas écrite) ; null si le nombre est inconnu */
  function relatifs(l) {
    var N = nombreAdministrations(l); if (N === null) return null;
    var plan = Array.isArray(l.plan_h) && l.plan_h.length ? l.plan_h : null, iv = heures(l.intervalle_h, PLAN_MAX_H), out = [], k;
    if (iv === 0) iv = null;
    if (plan) {                                                                 // plan écrit : heures depuis le début de la ligne
      var p0 = heures(plan[0], PLAN_MAX_H), prec = -1;
      for (k = 0; k < N; k++) {
        var o = k < plan.length ? heures(plan[k], PLAN_MAX_H) : null;
        if (o !== null && (p0 === null || o < prec)) o = null;                  // plan illisible : heure inconnue
        if (o !== null) prec = o;
        out.push(o === null ? null : o - p0);
      }
      return out;
    }
    for (k = 0; k < N; k++) out.push(k === 0 ? 0 : iv !== null ? k * iv : null);   // rythme régulier, sinon heure pas écrite
    return out;
  }
  /* instant de la 1re administration de la ligne : début du traitement + debut_h (+ 1re heure du plan) ; null si inconnu */
  function debutLigne(l, debut) {
    if (!debut || l.plan_inconnu) return null;
    var d0 = heures(l.debut_h, PLAN_MAX_H), p0 = Array.isArray(l.plan_h) && l.plan_h.length ? heures(l.plan_h[0], PLAN_MAX_H) : 0;
    if (p0 === null || (d0 === null && l.debut_h !== null && l.debut_h !== undefined)) return null;
    d0 = d0 || 0;
    return new Date(debut.getTime() + (d0 + p0) * H);
  }
  /* S6.doses.planifier(lignePrescrite, debutISO) → [{n, prevu}] (prevu = null si l'heure n'est pas écrite) */
  function planifier(l, debutISO) {
    var rel = relatifs(l || {}), d1 = debutLigne(l || {}, lireDate(debutISO));
    if (!rel) return [];
    return rel.map(function (o, i) { return {n: i + 1, prevu: d1 && o !== null ? iso(new Date(d1.getTime() + o * H)) : null}; });
  }

  /* ---------- « Fait » touché trop tôt ----------
     S6.doses.tropTot(ligne, n, faites, quand) → null (on peut noter) | {motif: 'jour'|'double', prevu, texte, encore}
     Même règle au téléphone et au serveur, tirée du seul plan de la carte (ligne.administrations) :
       jour  : la prise n est prévue un autre jour, plus tard (jour du calendrier) ;
       double : la prise d'avant (même ligne) a été notée il y a moins de 2 minutes (DOUBLE_TOUCHER).
     Une prise en retard ou en avance le jour prévu passe sans question, même si celle d'avant, oubliée, vient d'être rattrapée. */
  var DOUBLE_TOUCHER = 2 * 60000;   // garde technique contre le doigt, pas un rythme de traitement
  function tropTot(l, n, faites, quand) {
    var t = lireDate(quand), plan = liste(l && l.administrations); n = Number(n);
    if (!t) return null;
    function prevue(k) { var a = plan.filter(function (x) { return Number(x.n) === k; })[0]; return a ? lireDate(a.prevu) : null; }
    var pv = prevue(n), jourDe = function (d) { return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
    if (pv && jourDe(pv) > jourDe(t)) return {motif: 'jour', prevu: iso(pv), texte: 'Trop tôt : cette prise est prévue ' + dateTexte(pv, t) + '.'};
    var avant = null;
    lireAdmins(faites).forEach(function (a) { if (a.ligne === String(l.ligne) && Number(a.n) !== n && a.t <= t && (!avant || a.t > avant)) avant = a.t; });
    if (!avant) return null;
    var encore = DOUBLE_TOUCHER - (t.getTime() - avant.getTime());   // ms avant de pouvoir noter
    if (encore <= 0) return null;
    return {motif: 'double', prevu: iso(pv), encore: encore, texte: 'Trop tôt : la prise d\'avant vient d\'être notée' + (pv && pv > t ? ', celle-ci est prévue ' + dateTexte(pv, t) : '. Attends 2 minutes pour noter celle-ci') + '.'};
  }

  /* ---------- fins de délai (prescription ou administrations notées) ---------- */
  function retenue(lp) { return !!lp && !!ETATS_DONNES[lp.etat]; }
  /* dernière administration d'une ligne : notée, ou prévue sur le plan (pas encore notée → au plus tôt maintenant)
     → {t, definitive, connue} | {rien: true} (ligne arrêtée sans rien de donné) */
  function derniere(lp, admins, debut, maintenant, arretee) {
    var faites = admins.filter(function (a) { return a.ligne === lp.ligne; }).map(function (a) { return a.t; }).sort(function (a, b) { return a - b; });
    var close = arretee || admins.some(function (a) { return a.ligne === lp.ligne && a.derniere; });
    var der = faites.length ? faites[faites.length - 1] : null, N = nombreAdministrations(lp);
    if (close) return der ? {t: der, definitive: true, connue: true} : {rien: true};
    if (N !== null && faites.length >= N) return {t: der, definitive: true, connue: true};
    var rel = relatifs(lp), d1 = debutLigne(lp, debut);
    if (!rel) return {t: der, definitive: false, connue: false};
    var prev = der;
    for (var k = faites.length; k < N; k++) {
      var t = null;
      if (d1 && rel[k] !== null) t = d1.getTime() + rel[k] * H;
      if (prev && k > 0 && rel[k] !== null && rel[k - 1] !== null) t = Math.max(t === null ? -Infinity : t, prev.getTime() + (rel[k] - rel[k - 1]) * H);
      if (t === null || !isFinite(t)) return {t: der, definitive: false, connue: false};
      if (maintenant && t < maintenant.getTime()) t = maintenant.getTime();      // pas encore faite : au plus tôt maintenant
      prev = new Date(t);
    }
    return {t: prev, definitive: false, connue: true};
  }
  function formuleAppel(p) {
    var f = String((p && p.formule_appel) || '').trim();
    return f ? ' ' + f.charAt(0).toUpperCase() + f.slice(1) + '.' : '';
  }
  /* fin pour « lait » ou « viande » sur toute la carte → Fin | null (sans objet) */
  function finCarte(P, sorte, admins, maintenant) {
    var debut = lireDate(P.debut), ref = lireDate(P.calcule_le) || debut || maintenant, velage = lireDate(P.velage);
    var fins = [], aCompleter = [], nonDatees = [], zero = [], interdit = null, toutesDefinitives = true, arretee = !!(P.arrete || P.arret);
    var attentes = [];   // délais à deux départs dont le vêlage n'est pas encore connu (P1)
    (P.lignes || []).forEach(function (lp) {
      if (!retenue(lp)) return;
      var R = lp.delai && lp.delai[sorte]; if (!R) R = {type: 'a_completer', h: null};
      if (R.type === 'sans_objet') return;
      if (R.type === 'interdit') { if (!interdit) interdit = lp; return; }
      var h = posOuZero(R.h);
      if (R.type === 'a_completer' || h === null || lp.etat === 'a_completer') { aCompleter.push(lp.ligne); return; }
      var der = derniere(lp, admins, debut, maintenant, arretee);
      if (der.rien) return;                                                       // arrêtée avant toute administration
      if (!der.definitive) toutesDefinitives = false;
      if (R.et) {                                                                 // P1 : deux dates, on garde la plus tardive
        var hv = R.et.filter(function (e) { return e.depart === 'velage'; })[0].h;
        var hTr = R.et.filter(function (e) { return e.depart !== 'velage'; })[0].h;
        var a = der.t ? finInstant(der.t, hTr) : null;
        if (velage && der.t && velage >= der.t) {
          var b = finInstant(velage, hv);
          fins.push({lp: lp, R: R, h: a > b ? hTr : hv, t: a > b ? a : b, definitive: der.definitive});
        } else attentes.push({lp: lp, R: R, t: a});
        return;
      }
      if (R.depart === 'velage') {                                                // délai compté depuis le vêlage (tarissement)
        if (velage && (!der.t || velage >= der.t)) fins.push({lp: lp, R: R, h: h, t: finInstant(velage, h), definitive: der.definitive});
        else nonDatees.push({lp: lp, R: R, h: h, apres: 'le vêlage'});
        return;
      }
      if (h === 0) { zero.push(lp); return; }                                     // délai 0 : rien à attendre après le geste
      if (!der.connue) {                                                          // dernière administration pas encore datable
        nonDatees.push({lp: lp, R: R, h: h, apres: 'la dernière administration'});
        if (der.t) fins.push({lp: lp, R: R, h: h, t: finInstant(der.t, h), definitive: false, partielle: true});
        return;
      }
      fins.push({lp: lp, R: R, h: h, t: finInstant(der.t, h), definitive: der.definitive});
    });
    if (interdit) return {h: null, ligne: interdit.ligne, prevue: null, texte: 'jamais', type: 'interdit', cite: '', definitive: true, au_moins: null,
      regle: (interdit.delai[sorte] || {}).texte || ''};
    if (attentes.length) {                                                        // aucune date de fin tant qu'elle n'a pas vêlé
      var plancher = null;
      attentes.concat(fins).forEach(function (f) { if (f.t && (!plancher || f.t > plancher)) plancher = f.t; });
      return {h: null, ligne: attentes[0].lp.ligne, type: aCompleter.length ? 'a_completer' : attentes[0].R.type, prevue: null, au_moins: null,
        attend: 'velage', plancher: iso(plancher), texte: attentes[0].R.texte, cite: attentes[0].R.cite || '', definitive: false};
    }
    if (!fins.length && !aCompleter.length && !nonDatees.length) {
      if (!zero.length) return null;
      return {h: 0, ligne: zero[0].ligne, prevue: null, texte: 'aucun délai', type: (zero[0].delai[sorte] || {}).type || 'notice', cite: '',
        definitive: toutesDefinitives, au_moins: null};
    }
    var max = null;
    fins.forEach(function (f) { if (!max || f.t > max.t) max = f; });
    if (aCompleter.length) return {h: null, ligne: aCompleter[0], prevue: null, type: 'a_completer', cite: '', definitive: false,
      au_moins: max ? iso(max.t) : null, lignes_a_completer: aCompleter,
      texte: '[À COMPLÉTER]' + (max ? ' : au moins jusqu\'au ' + dateTexte(max.t, ref) : '') + '.' + formuleAppel(P)};
    if (nonDatees.length) {
      var nd = nonDatees[0];
      nonDatees.forEach(function (x) { if (x.h > nd.h) nd = x; });
      return {h: nd.h, ligne: nd.lp.ligne, prevue: null, type: nd.R.type, cite: nd.R.cite || '', definitive: false,
        au_moins: max ? iso(max.t) : null, non_datees: nonDatees.map(function (x) { return x.lp.ligne; }),
        texte: (nd.h === 0 ? 'dès ' + nd.apres : duree(nd.h) + ' après ' + nd.apres) + (nd.lp.produit_nom ? ' (' + nd.lp.produit_nom + ')' : '') +
          (max ? ' ; au moins jusqu\'au ' + dateTexte(max.t, ref) : '')};
    }
    return {h: max.h, ligne: max.lp.ligne, prevue: iso(max.t), type: max.R.type, cite: max.R.cite || '',
      definitive: toutesDefinitives, au_moins: null, texte: dateTexte(max.t, ref)};
  }
  function lireAdmins(administrations) {
    return liste(administrations).map(function (a) {
      if (!a || typeof a !== 'object' || a.annule) return null;
      var t = lireDate(a.fait_le !== undefined && a.fait_le !== null ? a.fait_le : a.quand);
      return t && a.ligne !== undefined && a.ligne !== null ? {ligne: String(a.ligne), n: a.n, t: t, derniere: a.derniere === true} : null;
    }).filter(Boolean);
  }
  /* S6.doses.delais(prescription, administrations, maintenant) → {lait: Fin, viande: Fin}
     administrations : [{ligne, n, fait_le (ou quand), annule?, derniere?}] (derniere : la ligne s'arrête là) ;
     prescription.arrete (ou .arret) : tout s'arrête (seules les administrations notées comptent) */
  function delais(P, administrations, maintenant) {
    if (!P || !Array.isArray(P.lignes)) return {lait: null, viande: null};
    var a = lireAdmins(administrations), m = lireDate(maintenant);
    return {lait: finCarte(P, 'lait', a, m), viande: finCarte(P, 'viande', a, m)};
  }

  /* ---------- calcul de la dose d'une ligne ---------- */
  function lireExemple(l) {
    var e = l.exemple, p = null, d = null, dmax = null;
    if (e && typeof e === 'object') {
      p = pos(e.poids_kg);
      if (typeof e.dose_ml === 'number') d = pos(e.dose_ml);
      else if (typeof e.dose === 'number') d = pos(e.dose);
      if (typeof e.dose === 'string') {
        var m = /^\s*(\d+(?:[.,]\d+)?)(?:\s*(?:à|-|–)\s*(\d+(?:[.,]\d+)?))?/.exec(e.dose);
        if (m) { if (d === null) d = pos(m[1]); if (m[2]) dmax = pos(m[2]); }
      }
      if (e.dose_max !== undefined && e.dose_max !== null) dmax = pos(e.dose_max);
    }
    return p !== null && d !== null ? {poids: p, dose: d, dose_max: dmax} : null;
  }
  function plafondLigne(l) {
    var v = l.dose_max_ml !== undefined && l.dose_max_ml !== null ? l.dose_max_ml : (l.dose_max !== undefined && l.dose_max !== null ? l.dose_max : l.plafond_ml);
    return v === null || v === undefined ? null : posOuZero(v);
  }
  function nbUnites(v) {   // quartiers ou onglons : nombre, ou liste (['AVG', 'ARD'])
    if (Array.isArray(v)) return v.length ? v.length : null;
    return entierPos(v);
  }
  /* dose d'une ligne vérifiée → {etat, dose_ml, dose_ml_max, quantite, unite, dose_texte, detail, points, points_max, attend, anomalie, avert, …} */
  function calculerDose(l, poids, pas, opts) {
    var r = {etat: 'ok', dose_ml: null, dose_ml_max: null, quantite: null, unite: uniteDe(l.unite), dose_texte: '', detail: '',
      points: points(null, null), points_max: null, attend: [], anomalie: '', avert: '', par: null, quantite_par_unite: null, nb_unites: null};
    var mode = MODES.indexOf(l.mode) >= 0 ? l.mode : 'texte';
    function texte(anomalie) {
      /* dose_texte de la ligne (ex. « spray sur la plaie », décision de Kevin du 20/12) : montré tel quel, sans chiffre calculé ;
         le texte du PDF reste dans texte_source (« Voir le texte de la carte ») ; en cas d'anomalie, toujours le texte du PDF */
      r.etat = 'texte'; r.anomalie = anomalie || ''; r.dose_texte = !anomalie && chaine(l.dose_texte) ? chaine(l.dose_texte) : chaine(l.texte_source); r.unite = uniteDe(l.unite);
      r.dose_ml = null; r.dose_ml_max = null; r.quantite = null; r.points = points(null, null); r.points_max = null; r.detail = '';
      return r;
    }
    if (mode === 'texte') return texte(MODES.indexOf(l.mode) < 0 && l.mode ? 'mode de dose inconnu : ' + l.mode : '');
    var plaf = plafondLigne(l), maxPt = pos(l.max_par_point_ml);
    if (l.max_par_point_ml !== null && l.max_par_point_ml !== undefined && maxPt === null) return texte('maximum par point illisible');
    if (mode === 'par_poids') {
      var k = pos(l.ml_par_kg), hasMax = l.ml_par_kg_max !== null && l.ml_par_kg_max !== undefined, kmax = hasMax ? pos(l.ml_par_kg_max) : null;
      if (k === null) return texte('dose au kg absente ou illisible');
      if (hasMax && (kmax === null || kmax < k)) return texte('fourchette de dose au kg illisible');
      if (!estML(l.unite)) return texte('dose au poids dans une autre unité que le mL : ' + (uniteDe(l.unite) || '?'));
      // l'exemple du PDF doit être retrouvé à l'identique (règle d'arrondi du contrat, pas le réglage)
      var ex = lireExemple(l), bas = l.arrondi === 'bas';
      if (ex) {
        var exc = arrondir(plaf !== null ? Math.min(k * ex.poids, plaf) : k * ex.poids, PAS_DEFAUT, plaf, bas);
        if (!egal(exc, ex.dose)) return texte('exemple du PDF non retrouvé : ' + fr(k, 4) + ' mL/kg × ' + fr(ex.poids) + ' kg donne ' + fr(exc) + ' mL, le PDF dit ' + fr(ex.dose) + ' mL');
        if (kmax !== null && ex.dose_max !== null) {
          var excM = arrondir(plaf !== null ? Math.min(kmax * ex.poids, plaf) : kmax * ex.poids, PAS_DEFAUT, plaf, bas);
          if (!egal(excM, ex.dose_max)) return texte('exemple du PDF non retrouvé (haut de la fourchette) : ' + fr(excM) + ' mL, le PDF dit ' + fr(ex.dose_max) + ' mL');
        }
      }
      r.unite = 'mL';
      if (poids === null) { r.attend = ['poids']; r.dose_texte = 'poids à saisir'; return r; }
      var exact = k * poids, exactMax = kmax !== null ? kmax * poids : null, brut = exact, brutMax = exactMax;
      if (plaf !== null && exact > plaf) { r.avert = 'plafond écrit atteint : ' + fr(plaf) + ' mL au plus'; exact = plaf; }
      if (plaf !== null && exactMax !== null && exactMax > plaf) exactMax = plaf;
      r.dose_ml = arrondir(exact, pas, plaf, bas);
      if (r.dose_ml === null || !(r.dose_ml > 0)) return texte('dose calculée nulle ou illisible');
      if (exactMax !== null) { r.dose_ml_max = arrondir(exactMax, pas, plaf, bas); if (r.dose_ml_max === r.dose_ml) r.dose_ml_max = null; }
      // fourchette écrite : « de … à … mL », l'appli ne choisit pas à la place de Kevin ; la quantité donnée sera notée
      r.quantite = r.dose_ml_max === null ? r.dose_ml : null;
      r.dose_texte = r.dose_ml_max !== null ? 'de ' + fr(r.dose_ml) + ' à ' + fr(r.dose_ml_max) + ' mL' : fr(r.dose_ml) + ' mL';
      var arrondie = !egal(propre(brut), r.dose_ml) || (brutMax !== null && r.dose_ml_max !== null && !egal(propre(brutMax), r.dose_ml_max));
      r.detail = (kmax !== null ? 'de ' + fr(k, 4) + ' à ' + fr(kmax, 4) : fr(k, 4)) + ' mL/kg × ' + fr(poids, 1) + ' kg' +
        (arrondie ? ' = ' + (brutMax !== null ? fr(brut, 3) + ' à ' + fr(brutMax, 3) : fr(brut, 3)) + ' mL, arrondi' + (bas ? ' vers le bas' : '') + ' : ' + r.dose_texte
          : ' = ' + r.dose_texte) + (r.avert ? ' (' + r.avert + ')' : '');
      r.points = points(r.dose_ml, maxPt);
      if (r.dose_ml_max !== null) r.points_max = points(r.dose_ml_max, maxPt);
      return r;
    }
    var q = pos(l.dose_fixe);
    if (q === null) return texte('dose écrite absente ou illisible');
    if (plaf !== null && q > plaf + 1e-9) return texte('dose écrite au-dessus du plafond écrit');
    if (mode === 'fixe') {
      r.quantite = q; r.dose_ml = estML(l.unite) ? q : null;
      r.dose_texte = avecUnite(q, uniteDe(l.unite));
      r.points = r.dose_ml !== null ? points(r.dose_ml, maxPt) : points(null, null);
      return r;
    }
    // par quartier atteint ou par onglon : la quantité dépend du nombre de quartiers (onglons) donné par l'écran
    var parQ = mode === 'par_quartier', tous = parQ && l.quartiers_tous === true, n = tous ? 4 : nbUnites(parQ ? opts.quartiers : opts.onglons), mot = parQ ? 'quartier' : 'onglon';
    r.par = mot; r.quantite_par_unite = q; r.nb_unites = n;
    if (tous) {                                                                  // tarissement : toujours les 4 quartiers, sans question
      r.quantite = propre(q * 4); if (estML(l.unite)) r.dose_ml = r.quantite;
      r.dose_texte = avecUnite(r.quantite, uniteDe(l.unite)) + ' : ' + fr(q) + ' dans chacun des 4 quartiers';
      return r;
    }
    r.dose_texte = avecUnite(q, uniteDe(l.unite)) + ' par ' + mot + (parQ ? ' atteint' : '');
    if (n !== null) {
      r.quantite = propre(q * n); if (estML(l.unite)) r.dose_ml = r.quantite;
      r.dose_texte += ' (' + n + ' ' + mot + (n > 1 ? 's' : '') + ' : ' + avecUnite(r.quantite, uniteDe(l.unite)) + ')';
    }
    return r;
  }
  /* geste de la ligne (injection, intramammaire, voie_orale) ; voies multiples (« IM ou SC ») : le geste commun, sinon null */
  function gesteDe(vs) {
    var V = (S6.C && S6.C.VOIES) || {};
    if (!vs.length) return null;
    var g = vs.map(function (v) { v = S6.C.codeVoie(v); return Object.prototype.hasOwnProperty.call(V, v) ? V[v] : null; });
    return g.every(function (x) { return x && x === g[0]; }) ? g[0] : null;
  }
  function estVeine(v) { return S6.C.estVeine(v); }   // toutes les écritures : contrat.js
  /* voies de la ligne (« IV ou IM ou SC » → voies: [..]) et voies permises à cette personne : la direction toutes ;
     un salarié celles de voies_salarie (donnée du paquet), sinon toutes, et JAMAIS la veine, quel que soit le paquet
     (« aucune injection en veine par un salarié », Kevin, 20/12), ni une voie inconnue (S6.C.voiesSalarie). Aucune voie ouverte →
     interdite : la ligne est réservée. */
  function voiesDe(l, direction) {
    var toutes = (Array.isArray(l.voies) && l.voies.length ? l.voies : [l.voie]).filter(function (v) { return typeof v === 'string' && v && v !== 'autre'; });
    if (!toutes.length && typeof l.voie === 'string' && l.voie) toutes = [l.voie];
    if (direction) return {toutes: toutes, permises: toutes, interdite: false};
    var sal = S6.C.voiesSalarie(l), ouvertes = sal ? sal.ouvertes : toutes;
    if (sal && sal.toutes.length) toutes = sal.toutes;                         // voies écrites seulement en texte (« IV ou IM »)
    var ecrites = Array.isArray(l.voies_salarie) ? l.voies_salarie.filter(function (v) { return toutes.indexOf(v) >= 0; }) : null;
    /* voies_salarie ne contient que la veine : la donnée reste lisible (voies_permises), mais la ligne est réservée */
    return {toutes: toutes, permises: ouvertes.length || !ecrites ? ouvertes : ecrites, interdite: !!sal && !ouvertes.length};
  }
  function texteReserve(qui, kevinSeul, nonForme, voies) {
    if (voies && voies.interdite) return voies.toutes.some(estVeine) ? 'En veine : pas par un salarié' : voies.toutes.some(function (v) { return !S6.C.voiePermise(v); }) ? 'Voie pas claire sur la carte : appelle Xavier ou Kevin' : 'Voie réservée à Kevin ou Xavier';
    if (kevinSeul) return 'Réservé à Kevin';
    if (nonForme) return 'Geste réservé : salarié formé, Kevin ou Xavier';
    if (qui.indexOf('direction') >= 0 || !qui.length) return 'Réservé à Kevin ou Xavier';
    if (qui.indexOf('veterinaire') >= 0) return 'Geste du vétérinaire';
    return 'Réservé à Kevin ou Xavier';
  }

  /* règle 9 : une dose fixe (mode « fixe ») écrite pour toute vache (« aucune vache n'est plus légère », Kevin, 20/12) dépasse la
     notice chez un animal plus léger que poids_notice_min_kg (dose de la notice au kg × ce poids = la dose fixe). Poids connu
     (règle 3) et strictement sous le minimum → hors notice ; poids inconnu ou au moins égal → délais de la notice. La dose ne
     change jamais. Minimum écrit mais illisible → hors notice par prudence (et une anomalie pour Kevin). → {hors, min, illisible} */
  function horsNoticePoids(l, poids) {
    var brut = l.poids_notice_min_kg, r = {hors: false, min: null, illisible: false};
    if (brut === null || brut === undefined || brut === '' || l.mode !== 'fixe') return r;
    r.min = pos(brut);
    if (r.min === null) { r.illisible = true; r.hors = true; return r; }
    r.hors = poids !== null && poids < r.min;
    return r;
  }

  /* options rendues avec la prescription : le serveur refait le même calcul avec les mêmes options (choix, lignes, début) */
  function copieOptions(opts) {
    var c = {}, ch = {};
    if (opts.choix && typeof opts.choix === 'object') Object.keys(opts.choix).forEach(function (k) { var v = Number(opts.choix[k]); if (v === 1 || v === 2) ch[k] = v; });
    if (Object.keys(ch).length) c.choix = ch;
    if (Array.isArray(opts.lignes)) c.lignes = opts.lignes.map(chaine).filter(Boolean);
    ['debut', 'velage'].forEach(function (k) { var d = lireDate(opts[k]); if (d) c[k] = iso(d); });
    ['quartiers', 'onglons'].forEach(function (k) {
      var v = opts[k];
      if (Array.isArray(v)) { var a = v.map(chaine).filter(Boolean); if (a.length) c[k] = a; }
      else if (nbUnites(v) !== null) c[k] = nbUnites(v);
    });
    /* encyclopédie v7 : ce qui change le choix du produit (le stock, lui, n'est pas recopié) */
    if (Array.isArray(opts.passe)) {
      var passe = opts.passe.filter(function (x) { return x && x.produit; }).map(function (x) { return {produit: String(x.produit), raison: x.raison === 'perime' ? 'perime' : 'pas_trouve'}; });
      if (passe.length) c.passe = passe;
    }
    if (opts.force && typeof opts.force === 'object') {
      var fo = {}; Object.keys(opts.force).forEach(function (k) { var v = chaine(opts.force[k]); if (v) fo[k] = v; });
      if (Object.keys(fo).length) c.force = fo;
    }
    if (Array.isArray(opts.exclues)) { var ex = opts.exclues.map(chaine).filter(Boolean); if (ex.length) c.exclues = ex; }
    return c;
  }

  /* ligne incomplète lue par un salarié : rien de ce qui dit quoi donner, combien, quand, ni les délais (même chose que le filtre du
     paquet ; ici pour un paquet gardé sans filtre). « condition.si » reste : elle décide si la ligne concerne l'animal. */
  function sansTraitement(l) {
    var d = {h: 0, type: 'a_completer', texte: '[À COMPLÉTER]'};
    return {id: l.id, produit: l.produit, produit_nom: l.produit_nom, choix: l.choix, groupe: l.groupe, categorie: l.categorie, condition: {texte: '', si: (l.condition && l.condition.si) || []},
      voie: 'autre', mode: 'texte', unite: l.unite, qui: l.qui, qui_texte: l.qui_texte, kevin_seul: l.kevin_seul, masquee: l.masquee, page_pdf: l.page_pdf, verifie_pdf: l.verifie_pdf, a_completer: true,
      delai: {lait: d, viande: d}};
  }

  /* ---------- S6.doses.prescrire ---------- */
  /* options : {choix: {<produit ou id de ligne du 1er choix impossible, ou groupe>: 2}, lignes: [ids retenus à la main], debut: ISO,
                quartiers: n | ['AVG', …], onglons: n, velage: ISO (délais comptés depuis le vêlage)} */
  /* consignes de la carte ; salarié, carte incomplète : pas de phrase libre (S6.paquet.phrases) */
  function consignesDe(carte, ctx) {
    var u = ctx.utilisateur || {};
    return u.direction === true || u.role === 'kevin' || u.role === 'admin' || !(S6.paquet && S6.paquet.phrases) ? carte.consignes : S6.paquet.phrases(carte, false).consignes;
  }
  /* Carte avec des « besoins » (format 2) : un seul produit par besoin, choisi par S6.choix, même si l'appelant n'a rien choisi.
     options.lignes ne peut qu'enlever des lignes à ce choix, jamais en ajouter. */
  function prescrire(paquet, code, contexte, options) {
    var o = O(), ctx = o.contexteSur(contexte), opts = options && typeof options === 'object' ? options : {};
    var cartes = paquet && paquet.cartes ? paquet.cartes : {}, carte = Object.prototype.hasOwnProperty.call(cartes, code) ? cartes[code] : null;
    if (!carte || opts.brut || !Array.isArray(carte.besoins) || !carte.besoins.length) return calculer(paquet, code, ctx, opts);
    function base(extra) {                                                       // options du calcul des seules lignes choisies
      var b = {}; Object.keys(opts).forEach(function (k) { b[k] = opts[k]; });
      b.brut = true; b.lignes = extra; return b;
    }
    if (!S6.choix || typeof S6.choix.choisir !== 'function') {
      var vide = calculer(paquet, code, ctx, base([]));
      vide.erreur = 'noyau santé incomplet'; vide.complet = false; vide.lignes = []; delete vide.options.lignes;
      return vide;
    }
    var R = S6.choix.choisir(paquet, code, ctx, opts.stock || null, opts), ids = R.lignes;
    if (Array.isArray(opts.lignes) && opts.lignes.length) { var voulues = opts.lignes.map(String); ids = ids.filter(function (id) { return voulues.indexOf(id) >= 0; }); }
    if (Array.isArray(opts.exclues)) ids = ids.filter(function (id) { return opts.exclues.indexOf(id) < 0; });
    /* une liste à la main qui enlève l'antibiotique enlève aussi ce qui l'exige : jamais d'anti-inflammatoire seul */
    R.besoins.forEach(function (rb) {
      var b = carte.besoins.filter(function (x) { return x.id === rb.id; })[0];
      if (!b || !b.exige) return;
      var reste = R.besoins.some(function (x) { return x.id === b.exige && x.lignes.some(function (id) { return ids.indexOf(id) >= 0; }); });
      if (!reste) ids = ids.filter(function (id) { return rb.lignes.indexOf(id) < 0; });
    });
    var c2 = {}, k; for (k in ctx) if (Object.prototype.hasOwnProperty.call(ctx, k)) c2[k] = ctx[k];
    c2.reponses_securite = {}; for (k in ctx.reponses_securite) c2.reponses_securite[k] = ctx.reponses_securite[k];
    c2.etat = {}; for (k in ctx.etat || {}) c2.etat[k] = ctx.etat[k];
    for (k in R.faits) { c2.reponses_securite[k] = R.faits[k]; c2.etat[k.replace(/^etat\./, '')] = R.faits[k]; }
    var P = calculer(paquet, code, c2, base(ids));
    delete P.options.lignes;                                                     // le serveur refait le choix, il ne reprend pas la liste
    P.choix_v7 = R;
    R.a_demander.forEach(function (f) { var m = f === 'animal.poids_kg' ? 'poids' : f; if (P.manque.indexOf(m) < 0) P.manque.push(m); });
    if (R.questions.length) P.complet = false;
    return P;
  }
  function calculer(paquet, code, ctx, opts) {
    var o = O();
    var cartes = paquet && paquet.cartes ? paquet.cartes : {}, carte = Object.prototype.hasOwnProperty.call(cartes, code) ? cartes[code] : null;
    var maintenant = lireDate(ctx.maintenant), debut = lireDate(opts.debut) || maintenant;
    var P = {carte: code, nom: carte ? carte.nom || '' : '', statut_carte: carte ? carte.statut || '' : '', paquet: (paquet && paquet.version) || null,
      animal: o.fait(ctx, 'animal.numero'), categorie: o.fait(ctx, 'animal.categorie'), poids_kg: null, poids_source: null,
      calcule_le: iso(maintenant), debut: iso(debut), velage: iso(lireDate(opts.velage)), complet: false, manque: [], lignes: [],
      consignes: carte ? liste(consignesDe(carte, ctx)).slice() : [], fin: {lait: null, viande: null}, avertissements: [], anomalies: [],
      formule_appel: (paquet && paquet.formule_appel) || '', options: copieOptions(opts)};
    if (!carte) { P.erreur = 'carte inconnue : ' + code; return P; }
    if (!maintenant) P.avertissements.push({type: 'date', texte: 'date du calcul absente : pas de date de fin'});

    // réglages (typés ici : un réglage illisible garde le défaut du contrat)
    var pasR = num(reglage(ctx, 'sante.v6.arrondi_ml')), pas = pasR !== null && pasR >= 0.05 && pasR <= 1 ? pasR : PAS_DEFAUT;
    if (pasR !== null && pas !== pasR) P.avertissements.push({type: 'reglage', texte: 'réglage sante.v6.arrondi_ml hors bornes (' + fr(pasR) + ') : 0,5 mL'});
    var ageMax = pos(reglage(ctx, 'sante.v6.poids_age_max_j')) || 60;
    var visible = vrai(reglage(ctx, 'sante.v6.dose_reservee_visible'));
    var u = ctx.utilisateur || {}, kevin = u.role === 'kevin' || u.role === 'admin', direction = u.direction === true || kevin;
    var forme = u.forme && typeof u.forme === 'object' ? u.forme : {};

    // poids (règle 3)
    var bornes = (S6.C && S6.C.MESURES && S6.C.MESURES.poids_kg) || {min: 20, max: 1200};
    var rs = ctx.reponses_securite || {}, brutPoids = o.fait(ctx, 'animal.poids_kg'), pk = num(brutPoids);
    var repondu = rs['animal.poids_kg'] !== undefined && rs['animal.poids_kg'] !== null;
    var src = repondu && !rs['animal.poids_source'] ? 'estime' : (o.fait(ctx, 'animal.poids_source') || null);
    var pd = repondu ? null : lireDate(o.fait(ctx, 'animal.poids_date')), poids = null, avertPoids = null;
    if (pk !== null && pk >= bornes.min && pk <= bornes.max) {
      if (src === 'horizon' && pd && maintenant && maintenant.getTime() - pd.getTime() > ageMax * 24 * H)
        avertPoids = {type: 'poids', texte: 'poids Horizon du ' + dateTexte(pd, maintenant) + ' : plus de ' + fr(ageMax) + ' jours, à peser ou estimer'};
      else poids = pk;
    } else if (brutPoids !== null) avertPoids = {type: 'poids', texte: 'poids illisible ou hors des bornes (' + bornes.min + ' à ' + bornes.max + ' kg)'};
    P.poids_kg = poids; P.poids_source = poids !== null ? (src || 'inconnue') : null;

    // 2e choix demandé ? (clé = produit ou id de ligne du 1er choix impossible, ou groupe)
    var choix = opts.choix && typeof opts.choix === 'object' ? opts.choix : {};
    var deuxDemande = Object.keys(choix).some(function (k) { return Number(choix[k]) === 2; });
    function veut2(k) { return k !== undefined && k !== null && k !== '' && Object.prototype.hasOwnProperty.call(choix, k) && Number(choix[k]) === 2; }
    var aLaMain = Array.isArray(opts.lignes) && (opts.lignes.length || opts.brut) ? opts.lignes.map(String) : opts.brut ? [] : null;   // brut : liste vide = aucune ligne
    var acat = o.norm(o.fait(ctx, 'animal.categorie') || '');
    var sources = {};

    liste(carte.lignes).forEach(function (l, i) {
      if (!l || typeof l !== 'object') return;
      var inc = !direction && S6.C.ligneIncomplete(l, carte);                    // salarié : ligne à compléter, pas vérifiée, ou carte entière à compléter
      if (inc) l = sansTraitement(l);
      var id = String(l.id || code + '#' + (i + 1)), quiL = liste(l.qui).filter(function (x) { return typeof x === 'string'; });
      var qui = quiL.length ? quiL : liste(carte.qui).filter(function (x) { return typeof x === 'string'; });
      var ch = Number(l.choix) === 2 ? 2 : Number(l.choix) === 1 ? 1 : null;
      var lp = {ligne: id, produit: chaine(l.produit) || null, produit_nom: chaine(l.produit_nom), choix: ch, voie: chaine(l.voie), voie_texte: chaine(l.voie_texte),
        voies: [], voies_permises: [], categorie: chaine(l.categorie) || 'tous', condition: chaine(l.condition && l.condition.texte), etat: 'ok', raison: '',
        attend: [], reserve: false, dose_ml: null, dose_ml_max: null, dose_texte: '', unite: uniteDe(l.unite), quantite: null, par: null,
        quantite_par_unite: null, nb_unites: null, points: points(null, null), points_max: null, administrations: [], rythme_texte: chaine(l.rythme_texte),
        nb: nbLisible(l.nb), nb_max: nbLisible(l.nb_max), intervalle_h: heures(l.intervalle_h, PLAN_MAX_H) || null, duree_j: nbLisible(l.duree_j),
        debut_h: heures(l.debut_h, PLAN_MAX_H), plan_h: Array.isArray(l.plan_h) ? l.plan_h.map(function (x) { return heures(x, PLAN_MAX_H); }) : null, plan_inconnu: false,
        qui: qui, qui_texte: chaine(l.qui_texte), detail: '', texte_source: chaine(l.texte_source), page_pdf: posOuZero(l.page_pdf),
        mode: MODES.indexOf(l.mode) >= 0 ? l.mode : 'texte', delai: null};
      var dl = l.delai && typeof l.delai === 'object' ? l.delai : {}, dep = dl.depart || 'derniere_administration';
      // 9. dose fixe au-dessus de la notice pour un animal léger : délais hors notice, sans alerte (décision de Kevin du 20/12)
      var hn = horsNoticePoids(l, poids);
      if (hn.hors) lp.hors_notice_poids = {poids_kg: poids, poids_notice_min_kg: hn.min};
      lp.delai = {lait: delaiRetenu(dl.lait, dep, 'lait', hn.hors), viande: delaiRetenu(dl.viande, dep, 'viande', hn.hors)};
      P.lignes.push(lp);
      sources[id] = l;

      // 4. la ligne s'applique-t-elle ?
      function hors(raison) { lp.etat = 'hors_condition'; lp.raison = raison; }
      if (aLaMain) { if (aLaMain.indexOf(id) < 0) return hors('non retenue'); }
      else if (ch === 2 && !(l.groupe ? veut2(l.groupe) || veut2(id) : deuxDemande)) return hors('2e choix : seulement si le 1er est impossible');
      else if (ch === 1 && (veut2(l.produit) || veut2(id) || veut2(l.groupe))) return hors('remplacé par le 2e choix');
      var cat = o.norm(chaine(l.categorie) || 'tous');
      if (cat && cat !== 'tous') {
        if (!acat) lp.attend.push('animal.categorie');
        else if (cat !== acat) return hors('pas pour cette catégorie (' + l.categorie + ')');
      }
      var si = (l.condition && Array.isArray(l.condition.si)) ? l.condition.si.filter(function (f) { return f && typeof f === 'object' && f.fait; }) : [];
      var c = o.conditions(ctx, si);
      if (c === false) return hors('condition non remplie : ' + lp.condition);
      if (c === null) si.forEach(function (f) { if (o.condition(ctx, f) === null && lp.attend.indexOf(f.fait) < 0) lp.attend.push(f.fait); });
      if (lp.attend.length) { hors('à demander : ' + lp.attend.join(', ')); lp.attend.forEach(function (f) { if (P.manque.indexOf(f) < 0) P.manque.push(f); }); return; }

      ['lait', 'viande'].forEach(function (s) { if (lp.delai[s].ecart && !l.a_completer) P.anomalies.push({ligne: id, texte: s + ' : ' + lp.delai[s].ecart}); });
      if (hn.illisible) P.anomalies.push({ligne: id, texte: 'poids minimum de la notice illisible : délais hors notice par prudence'});

      // qui le fait ? (salarié formé pour ce geste et cette voie ; Kevin ou Xavier ; vétérinaire seulement ; personne d'écrit : direction)
      var vx = voiesDe(l, direction);
      lp.voies = vx.toutes.slice(); lp.voies_permises = vx.permises.slice();
      if (vx.permises.length === 1) lp.voie = vx.permises[0];
      else if (!direction && vx.permises.length && lp.voie && !S6.C.voiePermise(lp.voie)) lp.voie = 'autre';   // plusieurs voies permises : jamais la veine d'office
      if (!direction && vx.permises.length && vx.permises.length < vx.toutes.length) lp.voie_texte = vx.permises.join(' ou ');
      else if (!lp.voie_texte && vx.toutes.length > 1) lp.voie_texte = vx.toutes.join(' ou ');
      var geste = gesteDe(vx.permises.length ? vx.permises : vx.toutes), nonForme = !direction && qui.indexOf('salarie_forme') >= 0 && !!geste && forme[geste] === false;
      var permis = l.kevin_seul === true ? kevin : !qui.length ? direction
        : direction ? (qui.indexOf('direction') >= 0 || qui.indexOf('salarie_forme') >= 0)
        : (qui.indexOf('salarie_forme') >= 0 && !nonForme && !vx.interdite);
      lp.reserve = !permis || l.masquee === 'reserve';
      var txtReserve = texteReserve(qui, l.kevin_seul === true, nonForme, !direction && qui.indexOf('salarie_forme') >= 0 ? vx : null);

      // la dose
      /* salarié : une ligne pas vérifiée, ou d'une carte à compléter, vaut « à compléter » (comme dans le filtre du paquet) */
      if (l.a_completer || inc) { lp.etat = 'a_completer'; lp.raison = 'à compléter'; lp.dose_texte = '[À COMPLÉTER]'; }
      else if (l.verifie_pdf !== true) { lp.etat = 'texte'; lp.raison = 'ligne non vérifiée sur le PDF'; lp.dose_texte = lp.texte_source; }
      else {
        var r = calculerDose(l, poids, pas, opts);
        ['dose_ml', 'dose_ml_max', 'quantite', 'unite', 'dose_texte', 'detail', 'points', 'points_max', 'par', 'quantite_par_unite', 'nb_unites'].forEach(function (k) { lp[k] = r[k]; });
        lp.etat = r.etat;
        if (r.anomalie) { lp.raison = r.anomalie; P.anomalies.push({ligne: id, texte: r.anomalie}); }
        if (r.avert) P.avertissements.push({type: 'plafond', ligne: id, texte: r.avert});
        r.attend.forEach(function (f) { lp.attend.push(f); if (P.manque.indexOf(f) < 0) P.manque.push(f); });
      }
      if (lp.reserve && (lp.etat === 'ok' || lp.etat === 'texte')) {
        lp.etat = 'reserve'; lp.raison = txtReserve;
        if (!direction && !visible) {   // choix G3 : le salarié voit le produit et « Réservé à … », pas la dose
          lp.dose_ml = null; lp.dose_ml_max = null; lp.quantite = null; lp.points = points(null, null); lp.points_max = null; lp.detail = '';
          lp.dose_texte = txtReserve;
          var ip = lp.attend.indexOf('poids'); if (ip >= 0) lp.attend.splice(ip, 1);
        }
      }
    });
    // un « poids » demandé seulement par des lignes cachées au salarié ne se demande pas ; l'avertissement « poids » (trop vieux,
    // illisible) n'est dit que si une ligne a besoin du poids (une carte à dose fixe reste sans bruit : règle 9)
    if (P.manque.indexOf('poids') >= 0 && !P.lignes.some(function (lp) { return lp.attend.indexOf('poids') >= 0; })) P.manque.splice(P.manque.indexOf('poids'), 1);
    if (avertPoids && P.manque.indexOf('poids') >= 0)                          // même place qu'avant : après « date » et « reglage »
      P.avertissements.splice(P.avertissements.filter(function (a) { return a.type === 'date' || a.type === 'reglage'; }).length, 0, avertPoids);
    P.manque.sort(function (a, b) { return (a === 'poids' ? 0 : 1) - (b === 'poids' ? 0 : 1); });

    // 7. même produit sur plusieurs lignes retenues sans ordre écrit : heures des suivantes non devinées
    var parProduit = {}, ordre = [];
    P.lignes.forEach(function (lp) { if (retenue(lp) && lp.produit) { if (!parProduit[lp.produit]) { parProduit[lp.produit] = []; ordre.push(lp.produit); } parProduit[lp.produit].push(lp); } });
    ordre.forEach(function (p) {
      var ls = parProduit[p];
      if (ls.length < 2 || ls.some(function (x) { return x.debut_h || (x.plan_h && x.plan_h.length); })) return;
      ls.slice(1).forEach(function (x) { x.plan_inconnu = true; });
      P.avertissements.push({type: 'lignes_meme_produit', produit: p, lignes: ls.map(function (x) { return x.ligne; }),
        texte: (ls[0].produit_nom || p) + ' : ' + ls.length + ' lignes sur la carte (' + ls.map(function (x) { return x.condition || x.ligne; }).join(' ; ') +
          '). L\'heure des suivantes se note à chaque « Fait ».'});
    });
    // lignes « au choix » : même condition « A ou B », sans ordre écrit, produits différents → l'écran fait choisir (options.lignes)
    if (!aLaMain) {
      var parCond = {};
      P.lignes.forEach(function (lp) { if (retenue(lp) && lp.choix === null && / ou /.test(lp.condition)) (parCond[lp.condition] = parCond[lp.condition] || []).push(lp); });
      Object.keys(parCond).forEach(function (t) {
        var ls = parCond[t], prods = {};
        ls.forEach(function (x) { prods[x.produit || x.ligne] = 1; });
        if (ls.length > 1 && Object.keys(prods).length > 1) P.avertissements.push({type: 'lignes_a_choisir', lignes: ls.map(function (x) { return x.ligne; }),
          texte: 'Un seul produit : la carte dit « ' + t + ' ».'});
      });
    }

    // plan des administrations (règle 6)
    P.lignes.forEach(function (lp) { if (retenue(lp) && lp.etat !== 'a_completer') lp.administrations = planifier(lp, P.debut); });

    P.complet = P.manque.length === 0 && carte.statut !== 'a_completer' && !P.lignes.some(function (lp) { return retenue(lp) && lp.etat === 'a_completer'; });
    var f = delais(P, [], null);   // à la prescription : le plan seul (le retard ne compte qu'avec les administrations notées)
    P.fin = {lait: f.lait, viande: f.viande};
    return P;
  }

  /* ---------- quantité à sortir du stock (déstockage) ---------- */
  var VOLUME = {ml: 1, cc: 1, cl: 10, l: 1000, litre: 1000}, MASSE = {mg: 0.001, g: 1, gr: 1, kg: 1000};
  var PIECES = ['seringue', 'tube', 'injecteur', 'injection', 'applicateur'];
  function singulier(m) { m = O().norm(m).replace(/[^a-z0-9]/g, ''); return m.length > 3 ? m.replace(/(s|x)$/, '') : m; }
  function famille(u) { return VOLUME[u] ? 'volume' : MASSE[u] ? 'masse' : u ? 'compte' : ''; }
  function facteur(u) { return VOLUME[u] || MASSE[u] || 1; }
  function memeCompte(a, b) { return !!a && !!b && (a === b || (PIECES.indexOf(a) >= 0 && PIECES.indexOf(b) >= 0)); }
  /* S6.doses.quantiteStock(lignePrescrite, produit, extra?) → {quantite, unite, texte} | null (null = pas de décompte inventé)
     quantité d'UNE administration, dans l'unité de stock du produit (conditionnement.unite : « 17,5 mL = 0,07 flacon ») ;
     extra : nombre de quartiers (onglons), ou {unites, quantite, unite} (quantité réellement donnée) ; sinon lignePrescrite.quantite
     (calculée, ou notée par l'écran) ; une ligne à fourchette, en texte ou à compléter sans quantité notée : null. */
  function quantiteStock(lp, produit, extra) {
    if (!lp || typeof lp !== 'object' || !produit || typeof produit !== 'object' || lp.etat === 'hors_condition') return null;
    var ex = extra && typeof extra === 'object' ? extra : {unites: extra};
    var q = pos(ex.quantite), uLigne = q !== null && ex.unite ? ex.unite : lp.unite;
    if (q === null) q = pos(lp.quantite);
    if (q === null && lp.par && (lp.etat === 'ok' || lp.etat === 'reserve')) {
      var n = nbUnites(ex.unites) || entierPos(lp.nb_unites), qu = pos(lp.quantite_par_unite);
      q = n !== null && qu !== null ? qu * n : null;
    }
    if (q === null) return null;
    var c = produit.conditionnement || {}, u = singulier(uLigne), us = singulier(c.unite), uc = singulier(c.unite_contenance), cont = pos(c.contenance);
    var f = famille(u), fs = famille(us), fc = famille(uc), r = null;
    if (f === 'volume' || f === 'masse') {
      if (fs === f) r = q * facteur(u) / facteur(us);
      else if (fs === 'compte' && fc === f && cont !== null) r = q * facteur(u) / (cont * facteur(uc));
    } else if (f === 'compte') {
      if (memeCompte(u, us)) r = q;
      else if (fs === 'compte' && cont !== null && memeCompte(u, uc)) r = q / cont;
    }
    if (r === null || !(r > 0) || !isFinite(r)) return null;
    r = Math.round(r * 1000) / 1000;
    if (!(r > 0)) return null;
    return {quantite: r, unite: String(c.unite || ''), texte: avecUnite(q, uLigne) + ' = ' + fr(r, 3) + ' ' + String(c.unite || '') +
      (fs === 'compte' && cont !== null && c.unite_contenance ? ' de ' + fr(cont) + ' ' + c.unite_contenance : '')};
  }

  S6.doses = {
    prescrire: prescrire, delais: delais, planifier: planifier, tropTot: tropTot, quantiteStock: quantiteStock,
    /* outils exposés pour les écrans et les tests */
    arrondir: arrondir, points: points, delaiRetenu: delaiRetenu, dateTexte: dateTexte, iso: iso, lireDate: lireDate,
    estVeine: estVeine, ajouterDelai: ajouterDelai, finInstant: finInstant, heurePleine: heurePleine, duree: duree, fr: fr,
    PAS: {bas: PAS_BAS, seuil: SEUIL_PAS, defaut: PAS_DEFAUT, point: PAS_POINT}
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= sante6/controles.js (recopié tel quel) ======================= */
/* Arvorik v0.6.0 – santé v6 – CONTRÔLES DE SÉCURITÉ (règles S-01 à S-12 et interdits écrits) avant de valider un traitement.
   JS pur : navigateur, Node (tests) et Apps Script V8 (recopié dans apps-script/Sante6Noyau.gs par outils/sante6_noyau_gs.js).
   Contrat : docs/sante_v6.md § 7 (PLAN D.6 et D.7). Fichier du lot 3. Il lit sante6/contrat.js (S6.outils), chargé avant lui.

   L'évaluateur est GÉNÉRIQUE : aucun nom de produit, aucune dose, aucun seuil ici. Les règles sont des données du paquet
   (paquet.regles, construites depuis donnees/regles_S.json) et les classes des produits aussi (paquet.produits[id].classes).
   La date est toujours donnée (contexte.maintenant) : jamais d'heure lue en cachette.

   S6.controles.evaluer(paquet, prescription, contexte) → Verdict
     {ok, bloquants: [{regle, regle_id, ligne, produit, produit_nom, message, texte_regle, appel, appel_texte, levee}],
      avertissements: [{regle, regle_id, ligne?, produit?, message, levee?}], rappels: [{regle, regle_id, message}],
      ajuste: [{ligne, dose_ml, raison}], a_demander: [faits]}
     ok est faux tant qu'il reste un bloquant OU un fait à demander. Un fait inconnu n'est JAMAIS « ça passe » : il est demandé.
   S6.controles.questions(paquet, prescription, contexte) → [{fait, question, type: oui_non|nombre|choix, options?, regle, ligne?, propose?}]
     les questions de sécurité de CETTE prescription que les données ne savent pas (même liste que verdict.a_demander).

   COMMENT UNE RÈGLE JOUE (Regle du contrat D.7 ; champs facultatifs en plus marqués +)
   - quand {produits, classes, voies, cartes} : les lignes retenues qui correspondent (OU entre les listes non vides) ; tout vide =
     la règle regarde la prescription entière. Une ligne à plusieurs voies (« IV ou IM ou SC ») dont une voie seulement est visée
     n'est pas bloquée : le salarié lit + message_alternative (« en IM ou en SC seulement »).
   - si [Fait] : toutes vraies → la règle joue ; une fausse → non ; sinon le 1er fait inconnu est demandé (une question à la fois
     par règle : la réponse peut rendre les suivantes inutiles).
   - + sauf [Fait] : une condition vraie → la règle ne joue pas (ex. génisse connue « pas pleine »).
   - + reponse_obligatoire : les faits de si / si_levee / sauf sont lus SEULEMENT dans contexte.reponses_securite (réponses données
     à l'écran pour CE soin) : jamais déduits, jamais répondus par le robot ni par l'arbre (garde-fou de Kevin pour S-04).
   - + demander[].confirmer : une donnée du robot qui laisserait passer le produit (ex. « pas pleine », « 90 j de gestation ») doit
     être confirmée à l'écran (réponse du robot proposée, une touche) ; une donnée qui bloque compte toute seule. Décision de Kevin
     du 20/12 (10 h 15, n° 3) : « le robot ne répond jamais seul dans le sens qui débloque ». Réglage sante.v6.securite_robot :
     vide ou « confirmer » (défaut) ; « sauter » seulement si Kevin change d'avis (v7).
   - Gestation : « inséminée » (animal.inseminee, donnée du robot) = gestante possible → animal.gestante vaut vrai tant que
     toujours (décision de Kevin n° 3 : seul un nouveau constat dans Horizon la remet « vide ») ; des jours de gestation (> 0) aussi.
   - interdit, fenetre : bloquant (ou avertissement selon niveau).
   - reserve : comme interdit ; levee "direction" : Kevin ou Xavier passent si + si_levee est vrai (ex. calée sur le sternum ET avale),
     sinon bloqué pour eux aussi (+ message_refus). Pour eux, une règle levée devient un avertissement (+ message_direction).
   - association : la ligne d'un côté (quand) avec un produit de l'autre côté (avec {produits+, classes}) dans la même prescription,
     ou dans les traitements en cours (contexte.en_cours) donnés dans + avec.fenetre_h heures ou le même jour (avec.meme_jour).
     fenetre_h = heures GLISSANTES avant ou après « maintenant » (23 h 59 → compte, 24 h 01 → ne compte plus), quel que soit le jour
     du calendrier : « un seul anti-inflammatoire à la fois » est compté ainsi (décision de Kevin du 20/12 : sur 24 h).
     Les deux sens sont regardés. Sans en_cours (hors réseau), on demande + avec.faits (l'autre côté a-t-il été donné ?) et
     + avec.faits_quand (pour le sens inverse). Une réponse « oui » compte toujours, même en ligne.
   - ordonnance : produit de la ligne dont ordonnance.statut n'est pas dans + statuts_ok (défaut : recue, protocole_de_soins).
   - plafond {classe, max_ml_jour, si_robot_ml, reglage, + fait_robot, + fait_au_robot, + fait_deja} : total par jour (prescription
     + déjà donné aujourd'hui) ; vache qui reçoit l'additif du robot : max − (max_ml_jour − si_robot_ml) ; le réglage remplace
     max_ml_jour. Dépassement → bloquant + ajuste (dose ramenée). Le message peut citer {limite}, {deja}, {reste}.
   - rappel / niveau rappel : repris sur la fiche de soin quand la prescription a un médicament ; calcul : pas d'évaluation (S-03 est
     appliquée par le calcul des délais).
   - groupe (+) : le numéro affiché (ex. "S-05") quand une règle S est écrite en plusieurs morceaux (ids "S-05b"…).

   CONTRÔLES DE BASE (toujours, avant les règles du paquet ; ils ne dépendent d'aucun produit) :
   - PRODUIT : ligne dont le produit est absent du paquet, ou retiré (le remplaçant est dit) → bloquant.
   - A_COMPLETER : ligne retenue sans dose écrite ([À COMPLÉTER]) → bloquant + consigne d'appel ; levée par Kevin ou Xavier
     (ils notent la quantité donnée à l'administration).
   - QUI : ligne réservée (prescription.lignes[].reserve, calculé par S6.doses selon carte.qui) → bloquant ; un salarié : levée par la
     direction ; réservée au vétérinaire : personne de la ferme.
   Tout bloquant porte le pourquoi (message + texte de la règle) et la consigne d'appel exacte (appel + appel_texte du paquet). */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var H = 3600000;
  /* formule de la mission (règle fixe 3) : seulement si le paquet n'en donne pas (le paquet fait foi) */
  var FORMULE_SECOURS = "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone";
  var APPEL_DIRECT = 'appeler directement le vétérinaire';
  var STATUTS_OK = ['recue', 'protocole_de_soins'];
  var OPS_NOMBRE = ['<', '<=', '>', '>='];
  /* textes des questions de sécurité quand la règle n'en donne pas (faits du contrat D.3) : de l'écran, pas des données de la ferme */
  var QUESTIONS = {
    'animal.gestante': {question: 'Elle est pleine ?', type: 'oui_non'},
    'animal.gestation_j': {question: 'Combien de jours de gestation ? (0 si elle n\'est pas pleine)', type: 'nombre', unite: 'j'},
    'animal.age_j': {question: 'Quel âge a-t-il (en jours) ?', type: 'nombre', unite: 'j'},
    'animal.poids_kg': {question: 'Quel poids (kg) ?', type: 'nombre', unite: 'kg'},
    'animal.poids_source': {question: 'Le poids a été pesé ?', type: 'choix', options: [{v: 'pese', texte: 'Oui, pesé'}, {v: 'estime', texte: 'Non, estimé'}]},
    'animal.categorie': {question: "C'est quel animal ?", type: 'choix', options: [{v: 'vache', texte: 'Vache'}, {v: 'genisse', texte: 'Génisse'}, {v: 'veau', texte: 'Veau'}]},
    'animal.jours_lactation': {question: 'Vêlée depuis combien de jours ?', type: 'nombre', unite: 'j'},
    'animal.tarie': {question: 'Elle est tarie ?', type: 'oui_non'},
    'animal.au_robot': {question: 'Elle est traite au robot ?', type: 'oui_non'},
    'animal.propylene_robot': {question: 'Elle reçoit le propylène du robot ?', type: 'oui_non'},
    'etat.couchee': {question: 'Elle est couchée ?', type: 'oui_non'},
    'etat.debout_avale': {question: 'Elle est debout et elle avale bien ?', type: 'oui_non'},
    'etat.sur_sternum': {question: 'Elle est calée sur le sternum ?', type: 'oui_non'},
    'etat.avale': {question: 'Elle avale bien ?', type: 'oui_non'},
    'etat.deshydrate': {question: "L'animal est déshydraté ?", type: 'oui_non'},
    'etat.faible': {question: "L'animal est faible ?", type: 'oui_non'},
    'etat.a_jeun': {question: "L'animal est à jeun (pas encore mangé ou bu son repas) ?", type: 'oui_non'},
    'etat.diarrhee_depuis_h': {question: 'La diarrhée a commencé il y a combien d\'heures ?', type: 'nombre', unite: 'h'},
    'etat.choc': {question: 'Elle est en choc ?', type: 'oui_non'},
    'etat.ains_aujourdhui': {question: 'Elle a déjà reçu un anti-inflammatoire aujourd\'hui ou dans les dernières 24 h ?', type: 'oui_non'},
    'etat.corticoide_aujourdhui': {question: 'Elle a déjà reçu un corticoïde aujourd\'hui ou dans les dernières 24 h ?', type: 'oui_non'},
    'etat.mammite_tres_legere': {question: 'Lait peu modifié, quartier PAS gonflé, et vache qui mange et rumine bien ?', type: 'oui_non'},
    'etat.velage_plus_47j': {question: 'Le vêlage est prévu dans plus de 47 jours ?', type: 'oui_non'},
    'etat.mal_delivre': {question: 'Elle a mal délivré après ce vêlage ?', type: 'oui_non'},
    'etat.mammite_clinique': {question: 'Elle a une mammite en ce moment (lait anormal ou quartier malade) ?', type: 'oui_non'},
    'etat.velage_48h': {question: 'Le vêlage est prévu dans les 48 h ?', type: 'oui_non'},
    'etat.direction_absente': {question: 'Kevin et Xavier sont absents ?', type: 'oui_non'},
    'etat.bhb': {question: 'BHB mesuré (mmol/L) ?', type: 'nombre', unite: 'mmol/L'},
    'animal.resultat_labo': {question: 'Le laboratoire a trouvé un germe ?', type: 'oui_non'}
  };

  function O() {
    if (!S6.outils || typeof S6.outils.conditions !== 'function') throw new Error('sante6/contrat.js doit être chargé avant sante6/controles.js');
    return S6.outils;
  }
  function liste(v) { return Array.isArray(v) ? v.filter(function (x) { return x !== null && x !== undefined && x !== ''; }) : (v === null || v === undefined || v === '' ? [] : [v]); }
  function a(v, x) { return liste(v).indexOf(x) >= 0; }
  function croise(l1, l2) { var b = liste(l2); return liste(l1).some(function (x) { return b.indexOf(x) >= 0; }); }
  function propre(x) { return Math.round(x * 1e6) / 1e6; }
  function texte(v) { return v === null || v === undefined ? '' : String(v); }

  /* ---------- consigne d'appel ---------- */
  function formule(paquet) { var f = texte(paquet && paquet.formule_appel).trim(); return f || FORMULE_SECOURS; }
  function texteAppel(paquet, appel) { return appel === 'direct' ? APPEL_DIRECT : formule(paquet); }

  /* ---------- dates : « même jour » au fuseau donné par contexte.maintenant (identique sur le téléphone et le serveur) ---------- */
  function lireT(v) {
    if (v === null || v === undefined || v === '') return null;
    var t = Object.prototype.toString.call(v) === '[object Date]' ? v.getTime() : typeof v === 'number' ? v : new Date(String(v)).getTime();
    return isFinite(t) ? t : null;
  }
  function decalageMin(iso, t) {
    var m = /([+-])(\d{2}):?(\d{2})$/.exec(texte(iso).trim());
    if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
    if (/Z$/i.test(texte(iso).trim())) return 0;
    return t === null ? 0 : -new Date(t).getTimezoneOffset();            // pas de décalage écrit : heure de l'appareil
  }
  function cleJour(t, off) { if (t === null) return null; var d = new Date(t + off * 60000); return d.toISOString().slice(0, 10); }

  /* ---------- le contexte : faits sûrs déduits (jamais pour laisser passer : seulement des faits qui bloquent plus) ---------- */
  function contexteEvalue(ctx) {
    var o = O(), c = {}, k;
    for (k in ctx) if (Object.prototype.hasOwnProperty.call(ctx, k)) c[k] = ctx[k];
    c.animal = {}; var an = ctx.animal || {};
    for (k in an) if (Object.prototype.hasOwnProperty.call(an, k)) c.animal[k] = an[k];
    c.etat = ctx.etat || {}; c.reponses_securite = ctx.reponses_securite || {};
    /* des jours de gestation connus (plus de 0) disent qu'elle est pleine ; « inséminée » = gestante possible (décision de Kevin) :
       elle compte comme pleine, même si le robot ou une réponse dit « pas gestante » (les interdits de gestation s'appliquent) */
    var gj = o.num(o.fait(c, 'animal.gestation_j')), ins = o.fait(c, 'animal.inseminee');
    if (ins === true || ins === 'oui') {
      c.animal.gestante = true; c.reponses_securite = {};
      for (k in ctx.reponses_securite || {}) if (Object.prototype.hasOwnProperty.call(ctx.reponses_securite, k)) c.reponses_securite[k] = ctx.reponses_securite[k];
      c.reponses_securite['animal.gestante'] = true;
    } else if (o.fait(c, 'animal.gestante') === null && gj !== null && gj > 0) c.animal.gestante = true;
    return c;
  }
  function estDirection(ctx) {
    var u = (ctx && ctx.utilisateur) || {};
    return u.direction === true || u.role === 'kevin' || u.role === 'admin';
  }

  /* ---------- lignes, produits, voies ---------- */
  function retenue(lp) { return !!lp && lp.etat !== 'hors_condition'; }
  function enAttente(lp) { return !!lp && lp.etat === 'hors_condition' && liste(lp.attend).length > 0; }
  function produitDe(paquet, id) { var p = paquet && paquet.produits; return id && p && Object.prototype.hasOwnProperty.call(p, id) ? p[id] : null; }
  function classesDe(paquet, produit, extra) {
    var p = produitDe(paquet, produit), c = liste(p && p.classes).slice();
    liste(extra).forEach(function (x) { if (c.indexOf(x) < 0) c.push(x); });
    return c;
  }
  var VOIES_TEXTE = {im: 'IM', sc: 'SC', iv: 'IV', 'iv lente': 'IV', intramammaire: 'intramammaire', orale: 'orale', bolus: 'bolus', drench: 'drench'};
  function ligneSource(paquet, P, id) {
    var c = paquet && paquet.cartes && P && paquet.cartes[P.carte];
    return c ? liste(c.lignes).filter(function (l) { return l && l.id === id; })[0] || null : null;
  }
  /* voies possibles d'une ligne : la voie choisie à l'écran d'abord ; « IV ou IM ou SC » → ['IV', 'IM', 'SC'] */
  function voiesDe(paquet, P, lp) { return voiesBrutes(paquet, P, lp).map(function (v) { return S6.C.estVeine(v) ? 'IV' : v; }); }   // « I.V. », « IVL »… : la veine
  function voiesBrutes(paquet, P, lp) {
    if (lp.voie_choisie) return [lp.voie_choisie];
    if (lp.voie && lp.voie !== 'autre') return [lp.voie];
    var src = ligneSource(paquet, P, lp.ligne) || {};
    var vs = liste(lp.voies).length ? liste(lp.voies) : liste(src.voies);
    if (vs.length) return vs;
    var t = texte(lp.voie_texte || src.voie_texte);
    if (t) {
      var parts = t.split(/\s+ou\s+|\s*,\s*/).map(function (x) { return VOIES_TEXTE[O().norm(x)] || null; });
      if (parts.length && parts.every(Boolean)) return parts;
    }
    return lp.voie ? [lp.voie] : [];
  }
  /* un « élément » = ce qu'une règle regarde : une ligne de la prescription ou un traitement en cours */
  function elementLigne(paquet, P, lp) {
    return {ligne: lp.ligne, produit: lp.produit || null, classes: classesDe(paquet, lp.produit, lp.classes), voies: voiesDe(paquet, P, lp), lp: lp};
  }
  function vide(q) { return !q || (!liste(q.produits).length && !liste(q.classes).length && !liste(q.voies).length && !liste(q.cartes).length); }
  /* 'oui' | 'alternative' (une seule des voies possibles est visée) | 'non' */
  function correspond(q, el, carte) {
    if (!q) return 'non';
    if (el.produit && a(q.produits, el.produit)) return 'oui';
    if (croise(el.classes, q.classes)) return 'oui';
    if (carte && a(q.cartes, carte)) return 'oui';
    if (liste(q.voies).length && el.voies && el.voies.length) {
      var dans = el.voies.filter(function (v) { return a(q.voies, v); });
      if (dans.length === el.voies.length) return 'oui';
      if (dans.length) return 'alternative';
    }
    return 'non';
  }
  function correspondAvec(avec, el) { return !!avec && ((el.produit && a(avec.produits, el.produit)) || croise(el.classes, avec.classes)); }

  /* ---------- le verdict ---------- */
  function Verdict() { return {ok: false, bloquants: [], avertissements: [], rappels: [], ajuste: [], a_demander: []}; }

  function evaluerInterne(paquet, P, contexte) {
    var o = O(), V = Verdict(), ctx = contexteEvalue(o.contexteSur(contexte)), dir = estDirection(ctx);
    var vus = {}, origines = {}, rs = ctx.reponses_securite || {};
    var ctxR = {reponses_securite: rs, animal: {}, etat: {}, utilisateur: ctx.utilisateur || {}};   // réponses de l'écran seulement
    /* réglage absent ou vide (serveur compris) → défaut du contrat S6.C.REGLAGES (« confirmer ») */
    var regl = ctx.reglages || {}, cleSR = 'sante.v6.securite_robot';
    var vSR = Object.prototype.hasOwnProperty.call(regl, cleSR) && regl[cleSR] !== null && regl[cleSR] !== undefined && String(regl[cleSR]).trim() !== ''
      ? regl[cleSR] : ((S6.C && S6.C.REGLAGES && S6.C.REGLAGES[cleSR]) || 'confirmer');
    var confirmer = o.norm(vSR) !== 'sauter';
    function repondu(f) { return Object.prototype.hasOwnProperty.call(rs, f) && rs[f] !== null && rs[f] !== undefined; }
    function ctxRegle(r) { return r && r.reponse_obligatoire ? ctxR : ctx; }
    function aConfirmer(r, f) { return confirmer && !repondu(f) && liste(r.demander).some(function (d) { return d && d.fait === f && d.confirmer === true; }); }
    /* conditions d'une règle → {c: true | false | null, inconnu: 1re condition à demander} */
    function evalConds(r, conds) {
      var cx = ctxRegle(r), faux = false, premier = null;
      liste(conds).forEach(function (cond) {
        if (faux || !cond) return;
        var v = o.condition(cx, cond);
        if (v === false && aConfirmer(r, cond.fait)) v = null;                       // le robot ne débloque pas seul
        if (v === false) faux = true; else if (v === null && !premier) premier = cond;
      });
      return faux ? {c: false, inconnu: null} : premier ? {c: null, inconnu: premier} : {c: true, inconnu: null};
    }
    /* une exception connue (et vraie) écarte la règle */
    function excepte(r) {
      var cx = ctxRegle(r);
      return liste(r.sauf).some(function (cond) { return cond && o.condition(cx, cond) === true && !aConfirmer(r, cond.fait); });
    }
    var maintenant = lireT(ctx.maintenant), off = decalageMin(ctx.maintenant, maintenant), jour = cleJour(maintenant, off);
    var carte = P && P.carte;

    function demander(fait, regle, ligne, cond) {
      if (!fait) return;
      if (V.a_demander.indexOf(fait) < 0) V.a_demander.push(fait);
      if (!origines[fait]) origines[fait] = {regle: regle || null, ligne: ligne || null, cond: cond || null};
    }
    function nomRegle(r) { return r.groupe || r.id; }
    function bloquer(r, el, message, extra) {
      var cle = (r.id || '') + '|' + (el ? el.ligne : '') + '|' + (extra && extra.cle || '');
      if (vus[cle]) return; vus[cle] = 1;
      var p = el && el.produit ? produitDe(paquet, el.produit) : null;
      var levee = r.levee === 'direction' ? 'direction' : null;
      if (extra && extra.levee !== undefined) levee = extra.levee;
      if (levee === 'direction' && dir) {
        var sl = liste(r.si_levee);
        if (sl.length) {
          var ev = evalConds(r, sl);
          if (ev.c === null) { demander(ev.inconnu.fait, r.id, el && el.ligne, ev.inconnu); return; }
          if (ev.c === false) { levee = null; message = r.message_refus || message; }
        }
        if (levee) {
          if (r.avertir_direction === false) return;                                  // levée sans rien à lire (ex. voie IV pour la direction)
          V.avertissements.push({regle: nomRegle(r), regle_id: r.id, ligne: el ? el.ligne : null, produit: el ? el.produit : null,
            message: r.message_direction || message, levee: 'direction'});
          return;
        }
      }
      var appel = r.appel === 'direct' ? 'direct' : 'formule';
      V.bloquants.push({regle: nomRegle(r), regle_id: r.id, ligne: el ? el.ligne : null, produit: el ? el.produit : null,
        produit_nom: el && el.lp && el.lp.produit_nom || (p && p.nom) || '', message: message || r.message || r.texte || '',
        texte_regle: r.texte || r.message || '', appel: appel, appel_texte: texteAppel(paquet, appel), levee: levee});
    }
    function avertir(r, el, message) {
      var cle = 'a|' + r.id + '|' + (el ? el.ligne : '');
      if (vus[cle]) return; vus[cle] = 1;
      V.avertissements.push({regle: nomRegle(r), regle_id: r.id, ligne: el ? el.ligne : null, produit: el ? el.produit : null,
        message: message || r.message || r.texte || '', texte_regle: r.texte || ''});
    }

    if (!P || typeof P !== 'object') {
      bloquer({id: 'PRESCRIPTION', texte: 'Pas de prescription.', levee: null}, null, 'Pas de prescription à contrôler.');
      return {V: V, origines: origines};
    }
    if (P.erreur) bloquer({id: 'CARTE', texte: texte(P.erreur), levee: null}, null, 'Carte inconnue : ' + texte(P.carte) + '.');

    /* la source du poids est celle que le calcul a vraiment utilisée (un poids tapé à l'écran sans « pesé » = estimé) */
    if (P.poids_source && !repondu('animal.poids_source')) ctx.animal.poids_source = P.poids_source;
    var lignes = liste(P.lignes);
    var elements = lignes.filter(retenue).map(function (lp) { return elementLigne(paquet, P, lp); });
    var attente = lignes.filter(enAttente).map(function (lp) { return elementLigne(paquet, P, lp); });
    var medicament = elements.some(function (el) { return !!el.produit; });

    /* 0. ce que la prescription attend encore (poids, faits des conditions de lignes). Carte v7 : les questions du choix du
       produit gardent leur texte et leurs réponses possibles */
    var v7 = P.choix_v7;
    liste(v7 && v7.questions).forEach(function (q) {
      if (q.fait === 'animal.poids_kg' || !q.fait) return;
      if (V.a_demander.indexOf(q.fait) < 0) V.a_demander.push(q.fait);
      if (!origines[q.fait]) origines[q.fait] = {v7: q, regle: q.regle || null, ligne: q.ligne || null};
    });
    liste(P.manque).forEach(function (f) { demander(f === 'poids' ? 'animal.poids_kg' : f, null, null, null); });

    /* 1. contrôles de base */
    elements.forEach(function (el) {
      var lp = el.lp, p = el.produit ? produitDe(paquet, el.produit) : null;
      if (el.produit && !p) bloquer({id: 'PRODUIT', texte: 'Produit absent de la pharmacie de la ferme.', levee: null}, el,
        'Produit inconnu de la pharmacie : ' + (lp.produit_nom || el.produit) + '. Pas de traitement hors des cartes.');
      else if (p && p.statut === 'retire') {
        var par = p.remplace_par ? produitDe(paquet, p.remplace_par) : null;
        bloquer({id: 'PRODUIT', texte: 'Produit retiré de la pharmacie.', levee: null}, el,
          (p.nom || el.produit) + ' est retiré.' + (par ? ' À la place : ' + par.nom + '.' : p.remplace_texte ? ' À la place : ' + p.remplace_texte + '.' : ''));
      }
      if (lp.etat === 'a_completer') bloquer({id: 'A_COMPLETER', texte: '[À COMPLÉTER] : dose pas encore écrite (ordonnance à recopier).', levee: 'direction',
        message_direction: (lp.produit_nom || 'Produit') + ' : dose pas écrite dans l\'appli. Note la quantité donnée.'}, el,
        (lp.produit_nom || 'Produit') + ' : dose pas encore écrite [À COMPLÉTER].');
      if (lp.reserve === true || lp.etat === 'reserve') {
        var qui = liste(lp.qui), parFerme = a(qui, 'direction') || a(qui, 'salarie_forme');
        var qt = texte(lp.qui_texte).trim() || (parFerme ? 'Kevin ou Xavier' : 'le vétérinaire');
        bloquer({id: 'QUI', texte: 'Qui fait ce geste : ' + qt + '.', levee: null}, el, 'Geste réservé : ' + qt + '.', {levee: !dir && parFerme ? 'direction' : null});
      }
    });
    if (P.statut_carte === 'a_completer' && !elements.some(function (el) { return el.lp.etat === 'a_completer'; }))
      bloquer({id: 'A_COMPLETER', texte: '[À COMPLÉTER] : carte pas encore complète (ordonnance à recopier).', levee: 'direction',
        message_direction: 'Carte pas encore complète [À COMPLÉTER] : suivre les consignes, noter ce qui est donné.'}, null, 'Cette carte n\'est pas encore complète [À COMPLÉTER].');

    /* carte v7 : rien à donner et il faut appeler → on ne valide pas un soin vide */
    if (v7 && !elements.length && !V.a_demander.length) {
      var appels = liste(v7.besoins).filter(function (b) { return b.etat === 'appeler' || b.etat === 'appeler_avant' || (b.etat === 'attente' && v7.bloque); });
      if (appels.length || v7.bloque) {
        var tx = (v7.bloque && v7.bloque.texte) || (appels[0] && appels[0].appel && appels[0].appel.texte) || formule(paquet);
        bloquer({id: 'V7_APPEL', texte: tx, levee: null}, null, tx);
      }
    }

    /* 2. règles du paquet */
    liste(paquet && paquet.regles).forEach(function (r) {
      if (!r || !r.id || r.type === 'calcul') return;
      var niveau = r.niveau || (r.type === 'rappel' ? 'rappel' : 'bloquant');
      var q = r.quand || {}, global = vide(q);
      var concernes = global ? [] : elements.map(function (el) { return {el: el, m: correspond(q, el, carte)}; }).filter(function (x) { return x.m !== 'non'; });

      if (niveau === 'rappel' || r.type === 'rappel') {
        if ((global && medicament) || concernes.length) {
          if (o.conditions(ctx, r.si) !== false && !vus['r|' + r.id]) { vus['r|' + r.id] = 1; V.rappels.push({regle: nomRegle(r), regle_id: r.id, message: r.message || r.texte || ''}); }
        }
        return;
      }
      if (excepte(r)) return;
      if (r.type === 'plafond') return plafond(r, concernes.filter(function (x) { return x.m === 'oui'; }).map(function (x) { return x.el; }));
      if (r.type === 'association') return association(r, niveau);

      /* les faits d'une ligne qui attend une réponse (condition inconnue) sont demandés d'un coup avec ceux des règles */
      if (!global && niveau === 'bloquant') attente.forEach(function (el) {
        if (correspond(q, el, carte) !== 'oui') return;
        var ev = evalConds(r, r.si);
        if (ev.c === null) demander(ev.inconnu.fait, r.id, el.ligne, ev.inconnu);
      });

      var cibles = global ? [null] : concernes;
      cibles.forEach(function (x) {
        var el = x && x.el, m = x ? x.m : 'oui';
        if (r.type === 'ordonnance') {
          if (!el || !el.produit) return;
          var p = produitDe(paquet, el.produit); if (!p) return;                    // produit inconnu : contrôle de base
          var st = p.ordonnance && p.ordonnance.statut, okS = liste(r.statuts_ok).length ? liste(r.statuts_ok) : STATUTS_OK;
          if (evalConds(r, r.si).c === false) return;
          if (okS.indexOf(st) < 0) { if (niveau === 'avertissement') avertir(r, el); else bloquer(r, el, r.message); }
          return;
        }
        var ev = evalConds(r, r.si), c = ev.c;
        if (c === false) return;
        if (m === 'alternative') {                                                   // une autre voie reste possible : on prévient seulement
          if (c === true && !(r.levee === 'direction' && dir) && r.message_alternative) avertir(r, el, r.message_alternative);
          return;
        }
        if (niveau === 'avertissement') { avertir(r, el); return; }                 // à lire (connu ou pas)
        if (c === null) { demander(ev.inconnu.fait, r.id, el && el.ligne, ev.inconnu); return; }
        bloquer(r, el, r.message);
      });
    });

    /* association : quand ↔ avec, dans la prescription ou les traitements en cours */
    function association(r, niveau) {
      var q = r.quand || {}, avec = r.avec || {}, enCoursConnu = Array.isArray(ctx.en_cours);
      var fen = o.num(avec.fenetre_h), memeJour = avec.meme_jour === true;
      var soinCourant = P.soin || (ctx.soin || null);
      var cotes = function (el) { return {q: correspond(q, el, carte) === 'oui', a: correspondAvec(avec, el)}; };
      var enCours = enCoursConnu ? ctx.en_cours.filter(function (e) {
        if (!e || (soinCourant && e.soin === soinCourant)) return false;
        if (fen === null && !memeJour) return false;                                   // pas de durée écrite : la prescription seule
        var t = lireT(e.quand);
        if (t === null || maintenant === null) return true;                            // date inconnue : on le compte (prudence)
        return (fen !== null && Math.abs(t - maintenant) <= fen * H) || (memeJour && cleJour(t, off) === jour);
      }).map(function (e) { return {ligne: null, produit: e.produit || null, classes: classesDe(paquet, e.produit, e.classes), voies: []}; }) : [];
      function faits(liste_) {                                                        // réponses « déjà donné » : vrai, faux, ou inconnu
        var fs = liste(liste_), inconnu = null;
        for (var i = 0; i < fs.length; i++) {
          var v = o.fait(ctx, fs[i]);
          if (v === true || v === 'oui') return {vrai: true};
          if (v === null && !inconnu) inconnu = fs[i];
        }
        return {vrai: false, inconnu: enCoursConnu ? null : inconnu};
      }
      elements.forEach(function (el) {
        var c = cotes(el); if (!c.q && !c.a) return;
        if (evalConds(r, r.si).c === false) return;
        var trouve = elements.some(function (m) {
          if (m === el || (m.produit && m.produit === el.produit)) return false;
          var cm = cotes(m); return (c.q && cm.a) || (c.a && cm.q);
        }) || enCours.some(function (e) { return (c.q && correspondAvec(avec, e)) || (c.a && correspond(q, e, null) === 'oui'); });
        var inconnu = null;
        if (!trouve) {
          var f1 = c.q ? faits(avec.faits) : {vrai: false}, f2 = c.a ? faits(avec.faits_quand) : {vrai: false};
          trouve = f1.vrai || f2.vrai;
          inconnu = trouve ? null : (f1.inconnu || f2.inconnu || null);
        }
        if (trouve) { if (niveau === 'avertissement') avertir(r, el); else bloquer(r, el, r.message); }
        else if (inconnu && niveau === 'bloquant') demander(inconnu, r.id, el.ligne, null);
      });
    }

    /* plafond par jour (ex. propylène) */
    function plafond(r, els) {
      if (!els.length) return;
      var pf = r.plafond || {}, regl = ctx.reglages || {};
      var maxP = o.num(pf.max_ml_jour), maxR = pf.reglage && Object.prototype.hasOwnProperty.call(regl, pf.reglage) ? o.num(regl[pf.reglage]) : null;
      var max = maxR !== null && maxR > 0 ? maxR : maxP;
      if (max === null) { avertir(r, els[0], r.message_sans_chiffre || r.texte); return; }
      var siR = o.num(pf.si_robot_ml), partRobot = siR !== null && maxP !== null ? Math.max(0, maxP - siR) : null;
      var limiteRobot = partRobot === null ? max : Math.max(0, max - partRobot);
      /* quantités par jour de la prescription */
      var parJour = {}, inconnues = [], jourDe = function (iso) { var t = lireT(iso); return t === null ? jour : cleJour(t, off); };
      els.forEach(function (el) {
        var lp = el.lp, qml = mlDe(lp);
        if (qml === null) { var src = ligneSource(paquet, P, lp.ligne); if (src && src.mode === 'fixe' && src.verifie_pdf === true && !src.a_completer) qml = mlQuantite(src.dose_fixe, src.unite); }
        if (qml === null) { inconnues.push(el); return; }
        var adm = liste(lp.administrations).filter(function (x) { return x && x.prevu; });
        if (adm.length) adm.forEach(function (x) { var k = jourDe(x.prevu); (parJour[k] = parJour[k] || []).push({el: el, q: qml}); });
        else { var n = parJourMax(lp); for (var i = 0; i < n; i++) (parJour[jour] = parJour[jour] || []).push({el: el, q: qml}); }
      });
      inconnues.forEach(function (el) { avertir(r, el, r.message_sans_chiffre || r.texte); });
      var jours = Object.keys(parJour); if (!jours.length) return;
      /* déjà donné aujourd'hui (hors robot) : la réponse à la question d'abord (total du jour), sinon les traitements en cours */
      var fd = pf.fait_deja || 'etat.propylene_aujourdhui_ml', deja = 0, dejaInconnu = null, dv = o.num(o.fait(ctx, fd));
      if (dv !== null) deja = Math.max(0, dv);
      else if (Array.isArray(ctx.en_cours)) ctx.en_cours.forEach(function (e) {
        if (!e || !croise(classesDe(paquet, e.produit, e.classes), [pf.classe])) return;
        var t = lireT(e.quand); if (t !== null && maintenant !== null && cleJour(t, off) !== jour) return;
        var qe = mlQuantite(e.quantite, e.unite);
        if (qe === null) dejaInconnu = fd; else deja += qe;
      });
      else dejaInconnu = fd;
      var pire = 0;
      jours.forEach(function (k) { var s = parJour[k].reduce(function (t, x) { return t + x.q; }, 0) + (k === jour ? deja : 0); if (s > pire) pire = s; });
      if (dejaInconnu) demander(dejaInconnu, r.id, els[0].ligne, null);
      if (pire <= limiteRobot + 1e-9 && !dejaInconnu) return;                         // sous la limite la plus basse : rien à demander
      /* reçoit-elle l'additif du robot ? */
      var fr = pf.fait_robot || 'animal.propylene_robot', fa = pf.fait_au_robot || 'animal.au_robot';
      var vr = o.fait(ctx, fr), robot = vr === true || vr === 'oui' || (o.num(vr) !== null && o.num(vr) > 0) ? true
        : vr === false || vr === 'non' || o.num(vr) === 0 ? false : null;
      if (robot === null) { var va = o.fait(ctx, fa); if (va === false || va === 'non') robot = false; }
      if (robot === null) { if (pire > limiteRobot + 1e-9) demander(fr, r.id, els[0].ligne, null); return; }
      if (dejaInconnu) return;
      var limite = robot ? limiteRobot : max;
      jours.forEach(function (k) {
        var reste = Math.max(0, limite - (k === jour ? deja : 0)), items = parJour[k], total = items.reduce(function (t, x) { return t + x.q; }, 0);
        if (total <= reste + 1e-9) return;
        /* on garde les lignes dans l'ordre de la carte ; celle qui dépasse est ramenée au reste du jour */
        var parLigne = {}, ordre = [];
        items.forEach(function (x) { if (!parLigne[x.el.ligne]) { parLigne[x.el.ligne] = {el: x.el, q: x.q, n: 0}; ordre.push(x.el.ligne); } parLigne[x.el.ligne].n++; });
        var r0 = reste;
        ordre.forEach(function (id) {
          var it = parLigne[id], jourL = it.q * it.n;
          if (jourL <= r0 + 1e-9) { r0 -= jourL; return; }
          var dose = Math.max(0, Math.floor(propre(r0 / it.n)));                       // au mL entier, jamais au-dessus
          r0 = Math.max(0, r0 - dose * it.n);
          var msg = texte(r.message).replace(/\{limite\}/g, fmt(limite)).replace(/\{deja\}/g, fmt(k === jour ? deja : 0)).replace(/\{reste\}/g, fmt(dose * it.n));
          if (!V.ajuste.some(function (x) { return x.ligne === id; })) V.ajuste.push({ligne: id, dose_ml: dose, jour: k, raison: nomRegle(r) + ' : ' + msg});
          bloquer(r, it.el, msg, {cle: 'plafond'});
        });
      });
    }

    V.ok = V.bloquants.length === 0 && V.a_demander.length === 0;
    return {V: V, origines: origines};
  }
  function fmt(x) { return O().fr(x, Math.round(x) === x ? 0 : 1); }
  function mlQuantite(q, u) {
    var x = O().num(q); if (x === null || x < 0) return null;
    var n = O().norm(u || 'mL');
    return n === 'ml' ? x : n === 'l' || n === 'litre' || n === 'litres' ? x * 1000 : n === 'cl' ? x * 10 : null;
  }
  /* mL d'une administration (le haut d'une fourchette) ; null si aucun chiffre sûr */
  function mlDe(lp) {
    var o = O();
    if (o.num(lp.dose_ml_max) !== null) return o.num(lp.dose_ml_max);
    if (o.num(lp.dose_ml) !== null) return o.num(lp.dose_ml);
    return mlQuantite(lp.quantite, lp.unite);
  }
  /* nombre d'administrations au plus dans un même jour quand le plan n'est pas daté */
  function parJourMax(lp) {
    var o = O(), nb = o.num(lp.nb_max) || o.num(lp.nb), iv = o.num(lp.intervalle_h);
    if (nb === null || nb < 1) return 1;
    if (iv !== null && iv > 0) return Math.max(1, Math.min(nb, Math.ceil(24 / iv - 1e-9)));
    return nb;                                                                         // rythme non écrit : toutes le même jour (prudence)
  }

  /* ---------- API ---------- */
  function evaluer(paquet, prescription, contexte) { return evaluerInterne(paquet, prescription, contexte).V; }

  /* texte et forme de la question d'un fait : la règle qui le demande d'abord, puis le texte par défaut, puis la condition */
  function questionDe(paquet, fait, origine) {
    if (origine && origine.v7) { var cop = {}; Object.keys(origine.v7).forEach(function (k) { cop[k] = origine.v7[k]; }); return cop; }
    var regles = liste(paquet && paquet.regles), d = null;
    var r0 = origine && origine.regle ? regles.filter(function (r) { return r && r.id === origine.regle; })[0] : null;
    [r0].concat(regles).some(function (r) {
      if (!r) return false;
      d = liste(r.demander).filter(function (x) { return x && x.fait === fait; })[0] || null;
      return !!d;
    });
    var def = QUESTIONS[fait] || {}, cond = origine && origine.cond;
    var type = (d && d.type) || def.type || (cond && OPS_NOMBRE.indexOf(cond.op) >= 0 ? 'nombre' : cond && cond.op === 'dans' ? 'choix' : 'oui_non');
    var q = {fait: fait, question: (d && d.question) || def.question || ('Réponse pour « ' + fait + ' » ?'), type: type,
      regle: origine && origine.regle || null};
    var opts = (d && d.options) || def.options || (cond && cond.op === 'dans' ? liste(cond.valeur).map(function (v) { return {v: v, texte: String(v)}; }) : null);
    if (opts) q.options = opts;
    if ((d && d.unite) || def.unite) q.unite = (d && d.unite) || def.unite;
    if (origine && origine.ligne) q.ligne = origine.ligne;
    return q;
  }
  /* réponse proposée par les données déjà connues (une touche pour confirmer) */
  function propose(fait, contexte) {
    var o = O(), ctx = contexte || {}, an = ctx.animal || {};
    if (fait === 'animal.poids_kg') {
      var p = o.num(an.poids_kg);
      if (p !== null && p >= 20 && p <= 1200) return {v: p, dit: 'dernier poids connu : ' + o.fr(p) + ' kg' + (an.poids_date ? ' (' + String(an.poids_date).slice(0, 10) + ')' : '')};
      var regl = (ctx.reglages || {})['sante.v6.poids_defaut'], obj = null;
      if (regl && typeof regl === 'object') obj = regl; else if (regl) { try { obj = JSON.parse(String(regl)); } catch (e) { obj = null; } }
      var v = obj && an.categorie ? o.num(obj[an.categorie]) : null;
      if (v !== null) return {v: v, dit: 'poids habituel d\'un' + (an.categorie === 'genisse' ? 'e génisse' : an.categorie === 'veau' ? ' veau' : 'e vache') + ' (réglage)'};
    }
    if (fait === 'animal.categorie' && an.categorie) return {v: an.categorie, dit: 'fiche de l\'animal'};
    /* donnée du robot à confirmer (le robot ne débloque jamais seul) : « Le robot dit : … » */
    if (/^animal\./.test(fait)) {
      var sans = {}, k; for (k in ctx) if (k !== 'reponses_securite') sans[k] = ctx[k];
      var v0 = o.fait(sans, fait);
      if (v0 !== null && typeof v0 !== 'object') return {v: v0, dit: 'le robot dit : ' + (v0 === true ? 'oui' : v0 === false ? 'non' : String(v0))};
    }
    return null;
  }
  function questions(paquet, prescription, contexte) {
    var r = evaluerInterne(paquet, prescription, contexte), regles = liste(paquet && paquet.regles);
    return r.V.a_demander.map(function (f) {
      var org = r.origines[f], q = questionDe(paquet, f, org);
      var r0 = org && org.regle ? regles.filter(function (x) { return x && x.id === org.regle; })[0] : null;
      var p = r0 && r0.reponse_obligatoire ? null : propose(f, O().contexteSur(contexte));
      if (p) q.propose = p;
      return q;
    });
  }

  S6.controles = {
    evaluer: evaluer, questions: questions,
    /* outils pour les écrans, le serveur et les tests */
    formule: formule, texteAppel: texteAppel, voies: voiesDe, QUESTIONS: QUESTIONS, STATUTS_ORDONNANCE_OK: STATUTS_OK
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= sante6/choix.js (recopié tel quel) ======================= */
/* Arvorik – santé v7 – CHOIX DU PRODUIT : sur une carte avec des « besoins » (paquet format 2), UN SEUL produit par besoin :
   celui qui convient à l'animal, qui est en stock, dans l'ordre de Kevin, puis celui qui périme en premier.
   JS pur : navigateur, Node (tests) et Apps Script V8 (recopié dans apps-script/Sante6Noyau.gs par outils/sante6_noyau_gs.js).
   Contrat : docs/sante_v6.md, section « Format 2 (encyclopédie v7) ». Il lit contrat.js, puis (à l'appel) doses.js et controles.js.
   Aucun nom de produit, aucune carte, aucune dose ici : tout vient du paquet. Aucune date cachée : « aujourd'hui » vient de
   contexte.maintenant. Dans le doute : « appeler », jamais une dose. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6; else if (typeof window !== 'undefined') (window.ARVORIK = window.ARVORIK || {modules: {}}).sante6 = S6;

  var ANTIBIOTIQUE = 'antibiotique', PREVU = 'etat.antibiotique_prevu';
  var RETENUES = {ok: 1, texte: 1, reserve: 1, a_completer: 1};
  var RAISONS = {categorie: 'Pas pour cette catégorie.', condition: 'Ne convient pas à cet animal.', pas_trouve: 'Pas trouvé.', perime: 'Périmé.',
    zero: 'Plus en stock.', introuvable: 'Noté introuvable.', ouvert_vieux: 'Flacon ouvert depuis trop longtemps, pas de neuf.', incomplet: 'Pas de dose écrite pour ce produit.'};
  var UNITES_MESURE = {ml: 1, cc: 1, cl: 10, l: 1000, litre: 1000, litres: 1000, mg: 0.001, g: 1, gr: 1, kg: 1000};

  function O() { return S6.outils; }
  function liste(v) { return Array.isArray(v) ? v.filter(function (x) { return x !== null && x !== undefined; }) : []; }
  function copie(o) { var c = {}, k; for (k in o || {}) if (Object.prototype.hasOwnProperty.call(o, k)) c[k] = o[k]; return c; }
  function a(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function txt(v) { return v === null || v === undefined ? '' : String(v); }
  function oui(v) { return v === true || v === 'oui'; }
  function non(v) { return v === false || v === 'non'; }
  function carteDe(paquet, code) { return paquet && a(paquet.cartes, code) ? paquet.cartes[code] : null; }
  function besoinsDe(carte) { return carte ? liste(carte.besoins) : []; }
  function siDe(x) { return liste(x && x.condition && x.condition.si).filter(function (f) { return f && f.fait; }); }
  function formule(paquet) { var f = txt(paquet && paquet.formule_appel).trim() || "appeler Kevin ou Xavier ; s'ils sont absents, demander conseil au vétérinaire par téléphone"; return f.charAt(0).toUpperCase() + f.slice(1) + '.'; }
  function lignesDeCarte(carte) { var m = {}; liste(carte && carte.lignes).forEach(function (l) { m[l.id] = l; }); return m; }

  /* ---------- le contexte de travail : réponses évidentes, « inséminée » = pleine (comme les contrôles), personne connue ---------- */
  function contexteDeTravail(contexte) {
    var o = O(), c = o.contexteSur(contexte), u = copie(c.utilisateur);
    u.direction = u.direction === true || u.role === 'kevin' || u.role === 'admin';
    c.utilisateur = u; c.animal = copie(c.animal); c.etat = copie(c.etat);
    var ins = o.fait(c, 'animal.inseminee');
    if (oui(ins)) { c.animal.gestante = true; c.reponses_securite['animal.gestante'] = true; }
    else if (o.fait(c, 'animal.gestante') === null && o.num(o.fait(c, 'animal.gestation_j')) > 0) c.animal.gestante = true;
    return c;
  }
  function poserFait(c, fait, v) { c.reponses_securite[fait] = v; if (fait.indexOf('etat.') === 0) c.etat[fait.slice(5)] = v; }
  function jourDe(maintenant) {                                                // « aaaa-mm-jj » de contexte.maintenant
    var s = txt(maintenant);
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+[+-]\d{2}:?\d{2}$/.test(s) || /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(s)) return s.slice(0, 10);
    var d = S6.doses.lireDate(maintenant);
    return d ? S6.doses.iso(d).slice(0, 10) : '';
  }
  function plusJours(jour, n) { var d = new Date(jour + 'T00:00:00Z'); if (isNaN(d.getTime())) return ''; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

  /* ---------- questions ---------- */
  function demanderDePaquet(paquet, fait) {
    var d = null;
    liste(paquet && paquet.regles).some(function (r) { d = liste(r && r.demander).filter(function (x) { return x && x.fait === fait; })[0] || null; return !!d; });
    return d;
  }
  /* texte du paquet d'abord (celui du choix ou de la demande, puis d'une règle), celui du code ensuite */
  function question(paquet, fait, texte, cond, extra) {
    var d = demanderDePaquet(paquet, fait) || {}, def = (S6.controles && S6.controles.QUESTIONS && S6.controles.QUESTIONS[fait]) || {};
    var op = cond && cond.op, numerique = ['<', '<=', '>', '>='].indexOf(op) >= 0;
    var q = {fait: fait, question: texte || d.question || def.question || 'Réponse pour « ' + fait + ' » ?', type: d.type || def.type || (numerique ? 'nombre' : 'oui_non'), regle: null};
    var opts = d.options || def.options || null;
    if (cond && op === '=' && typeof cond.valeur === 'string' && !opts) { q.type = 'choix'; opts = [{v: cond.valeur, texte: 'Oui'}, {v: 'non', texte: 'Non'}]; }
    if (opts) q.options = opts;
    if (d.unite || def.unite) q.unite = d.unite || def.unite;
    Object.keys(extra || {}).forEach(function (k) { q[k] = extra[k]; });
    return q;
  }
  function inconnue(ctx, conds) { for (var i = 0; i < conds.length; i++) if (O().condition(ctx, conds[i]) === null) return conds[i]; return null; }

  /* ---------- ordre des choix : ordre de Kevin, puis stock à finir (péremption la plus proche), puis la liste v6 ---------- */
  function ordonner(choix, stock, force) {
    var o = O();
    function groupe(c) { return o.num(c.rang_kevin) !== null ? 0 : c.source === 'stock' ? 1 : 2; }
    function peremption(c) { var e = entree(stock, c.produit); return (e && e.perime_le) || '9999-99-99'; }
    function rang(c) { var r = o.num(c.rang); return r === null ? 999 : r; }
    var l = liste(choix).slice().sort(function (x, y) {
      var g = groupe(x) - groupe(y); if (g) return g;
      if (groupe(x) === 0) return (o.num(x.rang_kevin) - o.num(y.rang_kevin)) || (rang(x) - rang(y));
      if (groupe(x) === 1) { var px = peremption(x), py = peremption(y); if (px !== py) return px < py ? -1 : 1; }
      return rang(x) - rang(y);
    });
    if (force) l.sort(function (x, y) { return (x.id === force ? 0 : 1) - (y.id === force ? 0 : 1); });
    return l;
  }

  /* ---------- stock ---------- */
  function entree(stock, produit) { return stock && produit && a(stock.produits, produit) ? stock.produits[produit] : null; }
  function produitDe(paquet, id) { return paquet && id && a(paquet.produits, id) ? paquet.produits[id] : null; }
  /* reste-t-il un flacon entier (bon) à côté de celui qui est ouvert trop longtemps ? */
  function flaconNeuf(e) {
    var o = O(), reste = o.num(e.stock) - (o.num(e.stock_perime) || 0), f = UNITES_MESURE[o.norm(e.unite)];
    if (!f) return Math.floor(reste + 1e-9) >= 1;
    var cont = o.num(e.contenance), fc = UNITES_MESURE[o.norm(e.unite_contenance)];
    return cont > 0 && !!fc && Math.floor(reste * f / (cont * fc) + 1e-9) >= 1;
  }
  function ouvertTropVieux(e, produit, jour) {
    var j = O().num(produit && produit.conservation && produit.conservation.apres_ouverture_j);
    return !!(e && e.ouvert_le && j > 0 && jour && plusJours(String(e.ouvert_le).slice(0, 10), j) < jour) ? j : null;
  }
  function filtreStock(T, ch) {
    var o = O(), e = entree(T.stock, ch.produit);
    if (ch.suivi_stock === false || !e) return null;
    if (e.introuvable) return 'introuvable';
    var s = o.num(e.stock), perime = o.num(e.stock_perime) || 0;
    if (s !== null && s <= 0) return 'zero';
    if (s !== null && s - perime <= 0) return 'perime';
    if (e.perime_le && T.jour && String(e.perime_le).slice(0, 10) < T.jour) return 'perime';   // stock gardé trop longtemps : prudence
    if (s !== null && ouvertTropVieux(e, produitDe(T.paquet, ch.produit), T.jour) && !flaconNeuf(e)) return 'ouvert_vieux';
    return null;
  }

  /* ---------- plusieurs lignes dans un même choix ---------- */
  function signature(l) {
    var d = l.delai || {}, lait = d.lait || {}, viande = d.viande || {};
    return JSON.stringify([l.produit, l.mode, l.ml_par_kg, l.ml_par_kg_max, l.dose_fixe, l.unite, l.voie, l.voies || null, lait.et || null,
      lait.et ? null : [lait.h, lait.type, d.depart || 'derniere_administration'], viande.h, viande.type]);
  }
  function estSuite(ls) {
    var o = O(), premieres = ls.filter(function (l) { return !(o.num(l.debut_h) > 0); });
    return premieres.length === 1;
  }

  /* ---------- un choix : filtres 1 à 10 → {code, raison} | {question} | {avant} | {lignes} ---------- */
  function examiner(T, besoin, ch) {
    var o = O(), c = T.ctx, id = ch.id;
    function ecarte(code, raison) { return {code: code, raison: raison || RAISONS[code]}; }
    var ls = liste(ch.lignes).map(function (x) { return T.lignes[x]; }).filter(Boolean);
    if (ch.usage === 'appeler' || !ls.length) return ecarte('sans_dose', ch.appel_texte || 'Pas de dose écrite : appeler.');
    var cat = o.norm(o.fait(c, 'animal.categorie') || '');
    if (!cat && ls.some(function (l) { return l.categorie && o.norm(l.categorie) !== 'tous'; }))
      return {question: question(T.paquet, 'animal.categorie', '', null, {besoin: besoin.id, choix: id})};
    ls = ls.filter(function (l) { var k = o.norm(l.categorie || 'tous'); return k === 'tous' || k === cat; });
    if (!ls.length) return ecarte('categorie');
    ls = ls.filter(function (l) { return T.exclues.indexOf(l.id) < 0; });
    if (!ls.length) return ecarte('condition', 'Ligne écartée.');
    var condTexte = (ch.condition && ch.condition.texte) || '';
    if (o.conditions(c, siDe(ch)) === false) return ecarte('condition', condTexte);
    var restantes = ls.filter(function (l) { return o.conditions(c, siDe(l)) !== false; });
    if (!restantes.length) return ecarte('condition', (ls[0].condition && ls[0].condition.texte) || condTexte);
    ls = restantes;
    var passe = T.passe.filter(function (x) { return x && x.produit === ch.produit; })[0];
    if (passe) return ecarte(passe.raison === 'perime' ? 'perime' : 'pas_trouve');
    var st = filtreStock(T, ch);
    if (st) return ecarte(st);
    var duChoix = siDe(ch), cond = inconnue(c, duChoix);
    ls.forEach(function (l) { if (!cond) cond = inconnue(c, siDe(l)); });
    if (cond) {
      var memeFait = duChoix.some(function (x) { return x.fait === cond.fait; });
      return {question: question(T.paquet, cond.fait, memeFait ? ch.condition.question : '', cond, {besoin: besoin.id, choix: id})};
    }
    if (ch.demande && ch.demande.fait) {
      var rep = o.fait(c, ch.demande.fait);
      if (rep === null) return {question: question(T.paquet, ch.demande.fait, ch.demande.question, null, {besoin: besoin.id, choix: id})};
      if (!oui(rep)) return ecarte('condition', condTexte);
    }
    if (ch.appeler_avant && !T.direction && !oui(o.fait(c, 'etat.direction_absente'))) return {avant: ch.appeler_avant.texte || formule(T.paquet)};
    if (ls.length > 1 && !estSuite(ls)) {
      if (ls.every(function (l) { return signature(l) === signature(ls[0]); })) ls = [ls[0]];       // doublon : la première seule
      else {
        var fait = 'ligne.' + id, voulue = c.reponses_securite[fait];
        var prise = ls.filter(function (l) { return l.id === voulue; });
        if (!prise.length) return {question: {fait: fait, question: 'Laquelle de ces situations ?', type: 'choix', regle: null, besoin: besoin.id, choix: id,
          options: ls.map(function (l) { return {v: l.id, texte: (l.condition && l.condition.texte) || l.rythme_texte || l.id}; })}};
        ls = prise;
      }
    }
    ls = ls.filter(function (l) { return T.direction ? !l.a_completer : !S6.C.ligneIncomplete(l, T.carte); });
    if (!ls.length) return ecarte('incomplet');
    return {lignes: ls.map(function (l) { return l.id; })};
  }

  /* ---------- calcul et règles de sécurité sur une liste de lignes ---------- */
  function calcul(T, ids) {
    var o = T.options;
    return S6.doses.prescrire(T.paquet, T.code, T.ctx, {brut: true, lignes: ids, debut: o.debut, velage: o.velage, quartiers: o.quartiers, onglons: o.onglons});
  }
  var AILLEURS = {reserve: 1, plafond: 1, calcul: 1};     // gérées par l'écran comme aujourd'hui
  function regles(T, ids) {
    var P = calcul(T, ids), V = S6.controles.evaluer(T.paquet, P, T.ctx), types = {};
    liste(T.paquet.regles).forEach(function (r) { types[r.id] = r.type; });
    var bloquants = {};
    liste(V.bloquants).forEach(function (b) {
      if (b.regle_id === 'QUI' || b.regle_id === 'A_COMPLETER' || AILLEURS[types[b.regle_id]]) return;
      bloquants[b.regle_id + '|' + b.ligne] = b;
    });
    var questions = S6.controles.questions(T.paquet, P, T.ctx).filter(function (q) { return q.regle && !AILLEURS[types[q.regle]]; });
    return {P: P, bloquants: bloquants, questions: questions};
  }

  /* ---------- alertes du produit retenu ---------- */
  function alertes(T, ch, ids) {
    var o = O(), out = [], e = entree(T.stock, ch.produit), pr = produitDe(T.paquet, ch.produit), ps = (pr && pr.stock) || {};
    function dire(code, niveau, texte) { out.push({code: code, niveau: niveau, texte: texte}); }
    if (ch.ordonnance_statut === 'declaree_non_vue' && T.direction) dire('ordonnance_non_vue', 'info', 'Ordonnance déclarée, pas encore vue.');
    if (ch.suivi_stock === false) return out;
    var s = e ? o.num(e.stock) : null;
    if (s === null && !(e ? e.suppose_present : ps.suppose_present)) dire('jamais_compte', 'info', "Vérifie qu'il y en a.");
    var vieux = ouvertTropVieux(e, pr, T.jour);
    if (vieux) dire('ouvert_vieux', 'orange', 'Le flacon ouvert a plus de ' + vieux + ' jours : jette-le, prends-en un neuf.');
    else if (e && e.ouvert_le && !(o.num(pr && pr.conservation && pr.conservation.apres_ouverture_j) > 0)) dire('ouverture_inconnue', 'info', 'Durée après ouverture : inconnue.');
    if (s === null) return out;
    var cond = o.num(e.contenance) > 0 ? {unite: e.unite, contenance: e.contenance, unite_contenance: e.unite_contenance}
      : ps.meme_unite && pr.conditionnement ? pr.conditionnement : {unite: e.unite};
    var total = 0, calculable = true;
    calcul(T, ids).lignes.filter(function (lp) { return ids.indexOf(lp.ligne) >= 0; }).forEach(function (lp) {
      var q = S6.doses.quantiteStock(lp, {conditionnement: cond});
      if (!q || !lp.nb) calculable = false; else total += q.quantite * lp.nb;
    });
    if (!calculable) dire('cure_inconnue', 'info', 'Quantité pour tout le traitement : à vérifier.');
    else if (total > s - (o.num(e.stock_perime) || 0) + 1e-9) dire('cure_courte', 'orange', "Il n'y en a pas assez pour tout le traitement : en commander.");
    return out;
  }

  /* ---------- S6.choix.choisir ---------- */
  function choisir(paquet, code, contexte, stock, options) {
    var o = O(), carte = carteDe(paquet, code), besoins = besoinsDe(carte);
    if (!besoins.length) return {v7: false};
    var opts = options || {}, ctx = contexteDeTravail(contexte);
    var T = {paquet: paquet, code: code, carte: carte, lignes: lignesDeCarte(carte), ctx: ctx, stock: stock || null, options: opts,
      direction: ctx.utilisateur.direction, jour: jourDe(ctx.maintenant), passe: liste(opts.passe), exclues: liste(opts.exclues), force: opts.force || {}};
    poserFait(ctx, PREVU, false);
    /* un poids Horizon trop vieux ne décide d'aucun produit : il est redemandé (même règle que le calcul de la dose) */
    if (o.fait(ctx, 'animal.poids_kg') !== null && calcul(T, []).poids_kg === null) {
      ctx.animal.poids_kg = null; delete ctx.reponses_securite['animal.poids_kg'];
    }
    var questions = [], resultats = {}, retenues = [];
    function ajouterQuestion(q) { if (!questions.some(function (x) { return x.fait === q.fait; })) questions.push(q); }

    /* lignes hors besoin (aucun choix ne les cite) */
    var citees = {};
    besoins.forEach(function (b) { liste(b.choix).forEach(function (ch) { liste(ch.lignes).forEach(function (id) { citees[id] = 1; }); }); });
    function horsBesoin() {
      var ids = [], sans = [], qs = [], cat = o.norm(o.fait(ctx, 'animal.categorie') || '');
      liste(carte.lignes).forEach(function (l) {
        if (citees[l.id] || Number(l.choix) === 2 || T.exclues.indexOf(l.id) >= 0) return;
        var k = o.norm(l.categorie || 'tous');
        if (k !== 'tous' && cat && k !== cat) return;
        var c = o.conditions(ctx, siDe(l));
        if (c === false) return;
        var incomplete = T.direction ? !!l.a_completer : S6.C.ligneIncomplete(l, carte);
        if (k !== 'tous' && !cat) { if (!incomplete) qs.push(question(paquet, 'animal.categorie', '', null, {besoin: null})); return; }
        if (c === null) { if (!incomplete) { var x = inconnue(ctx, siDe(l)); qs.push(question(paquet, x.fait, '', x, {besoin: null, ligne: l.id})); } return; }
        if (incomplete) sans.push({ligne: l.id, produit_nom: l.produit_nom || ''}); else ids.push(l.id);
      });
      return {ids: ids, sans: sans, questions: qs};
    }
    var hors = horsBesoin();

    var exiges = {};
    besoins.forEach(function (b) { if (b.exige) exiges[b.exige] = 1; });
    var premiers = function (b) { return exiges[b.id] || b.id === ANTIBIOTIQUE; };
    var ordre = besoins.filter(premiers).concat(besoins.filter(function (b) { return !premiers(b); }));

    ordre.forEach(function (b) {
      var R = {id: b.id, titre: b.titre || '', etat: '', retenu: null, produit: null, produit_nom: '', pourquoi: '', lignes: [], ecartes: [], autres: [], alertes: [], appel: null};
      resultats[b.id] = R;
      var rien = b.si_rien || {type: 'appeler', texte: ''};
      function appeler(texte, cite) { R.etat = 'appeler'; R.appel = {texte: texte || formule(paquet), cite: cite || []}; }
      function enAttente(q) { R.etat = 'question'; ajouterQuestion(q); }

      if (b.exige) {
        var x = resultats[b.exige];
        if (x && (x.etat === 'question' || x.etat === 'attente' || x.etat === 'appeler_avant')) { R.etat = 'attente'; return; }
        if (x && x.etat === 'sans' && x.refus) { R.etat = 'sans'; return; }
        if (!x || x.etat !== 'retenu' || (b.exige === ANTIBIOTIQUE && !oui(o.fait(ctx, PREVU)))) { appeler(b.exige_texte); return; }
      }
      /* conditions sur « antibiotique prévu » : tant que l'antibiotique n'est pas décidé, on ne choisit rien d'autre à sa place */
      var ab = resultats[ANTIBIOTIQUE];
      var depend = liste(b.choix).some(function (ch) {
        return [ch].concat(liste(ch.lignes).map(function (id) { return T.lignes[id]; })).some(function (y) { return siDe(y).some(function (f) { return f.fait === PREVU; }); });
      });
      if (b.id !== ANTIBIOTIQUE && depend && ab && (ab.etat === 'question' || ab.etat === 'attente' || ab.etat === 'appeler_avant')) { R.etat = 'attente'; return; }

      if (b.demande && b.demande.fait) {
        var rep = o.fait(ctx, b.demande.fait);
        if (rep === null) { enAttente(question(paquet, b.demande.fait, b.demande.question, null, {besoin: b.id})); return; }
        if (!oui(rep)) { R.etat = 'sans'; R.refus = true; return; }
      }
      /* gravité (S6.C.FAITS_APPEL) : « non » ferme le besoin en entier, sans réponse on demande avant toute dose */
      var graves = [];
      liste(b.choix).forEach(function (ch) {
        [ch].concat(liste(ch.lignes).map(function (id) { return T.lignes[id]; })).forEach(function (y) {
          siDe(y).forEach(function (f) { if (liste(S6.C.FAITS_APPEL).indexOf(f.fait) >= 0) graves.push({cond: f, ch: ch}); });
        });
      });
      for (var g = 0; g < graves.length; g++) {
        var v = o.condition(ctx, graves[g].cond);
        if (v === false) { appeler(rien.texte); return; }
        if (v === null) { enAttente(question(paquet, graves[g].cond.fait, graves[g].ch.condition && graves[g].ch.condition.question, graves[g].cond, {besoin: b.id})); return; }
      }

      var choix = ordonner(b.choix, T.stock, T.force[b.id]), cite = [], avant = null, retenu = null;
      for (var i = 0; i < choix.length; i++) {
        var ch = choix[i], ex = examiner(T, b, ch);
        var ecarter = function (code2, raison) { R.ecartes.push({choix: ch.id, produit: ch.produit, produit_nom: ch.produit_nom || '', code: code2, raison: raison}); };
        if (ex.code) { ecarter(ex.code, ex.raison); if (ex.code === 'sans_dose' && ch.appel_texte) cite.push(ch.appel_texte); continue; }
        if (ex.question) { enAttente(ex.question); return; }
        if (ex.avant) { avant = ex.avant; retenu = ch; break; }
        var deja = hors.ids.concat(retenues), base = regles(T, deja), avec = regles(T, deja.concat(ex.lignes));
        var nouveau = Object.keys(avec.bloquants).filter(function (k) { return !base.bloquants[k]; })[0];
        if (nouveau) { ecarter('regle', avec.bloquants[nouveau].message); continue; }
        var connus = base.questions.map(function (q) { return q.fait; });
        var q = avec.questions.filter(function (y) { return connus.indexOf(y.fait) < 0; })[0];
        if (q) { q.besoin = b.id; q.choix = ch.id; enAttente(q); return; }
        retenu = ch; R.lignes = ex.lignes; break;
      }
      if (!retenu) {
        if (rien.type === 'sans') { R.etat = 'sans'; R.pourquoi = rien.texte || ''; } else appeler(rien.texte, cite);
        return;
      }
      R.retenu = retenu.id; R.produit = retenu.produit || null; R.produit_nom = retenu.produit_nom || ''; R.pourquoi = retenu.pourquoi || '';
      if (avant) { R.etat = 'appeler_avant'; R.appel = {texte: avant, cite: []}; }
      else {
        R.etat = 'retenu';
        retenues = retenues.concat(R.lignes);
        R.alertes = alertes(T, retenu, R.lignes);
      }
      /* les autres choix possibles sans nouvelle question (« Choisir un autre » ; la veine, pour Kevin et Xavier) */
      R.autres = choix.filter(function (ch2) {
        if (ch2.id === retenu.id || R.ecartes.some(function (e) { return e.choix === ch2.id; })) return false;
        var e2 = examiner(T, b, ch2);
        if (!e2.lignes) return false;
        return T.direction || calcul(T, e2.lignes).lignes.some(function (lp) { return e2.lignes.indexOf(lp.ligne) >= 0 && !lp.reserve; });
      }).map(function (ch2) { return {choix: ch2.id, produit: ch2.produit, produit_nom: ch2.produit_nom || '', texte: ch2.pourquoi || (ch2.condition && ch2.condition.texte) || ''}; });

      if (b.id === ANTIBIOTIQUE && R.etat === 'retenu') {
        var prevu = calcul(T, R.lignes).lignes.some(function (lp) { return R.lignes.indexOf(lp.ligne) >= 0 && !lp.reserve && lp.etat !== 'a_completer' && RETENUES[lp.etat]; });
        poserFait(ctx, PREVU, prevu);
      }
    });

    /* pas d'antibiotique possible : un salarié ne valide rien d'autre (ni anti-inflammatoire, ni bouchon seul) */
    var bloque = null, ab = resultats[ANTIBIOTIQUE];
    if (ab && !T.direction && (ab.etat === 'appeler' || ab.etat === 'appeler_avant' || ab.etat === 'question')) {
      if (ab.etat !== 'question') bloque = {besoin: ANTIBIOTIQUE, texte: (ab.appel && ab.appel.texte) || formule(paquet)};
      besoins.forEach(function (b) {
        var R = resultats[b.id];
        if (b.id !== ANTIBIOTIQUE && (R.etat === 'retenu' || (R.etat === 'question' && bloque))) {
          if (R.etat === 'question') questions = questions.filter(function (q) { return q.besoin !== b.id; });
          R.etat = 'attente'; R.retenu = null; R.produit = null; R.produit_nom = ''; R.pourquoi = ''; R.lignes = []; R.autres = []; R.alertes = [];
        }
      });
    }
    hors = horsBesoin();
    hors.questions.forEach(ajouterQuestion);
    var ids = hors.ids.slice();
    besoins.forEach(function (b) { delete resultats[b.id].refus; ids = ids.concat(resultats[b.id].lignes); });
    var faits = {}; faits[PREVU] = oui(o.fait(ctx, PREVU));
    return {v7: true, besoins: besoins.map(function (b) { return resultats[b.id]; }),
      lignes: liste(carte.lignes).map(function (l) { return l.id; }).filter(function (id) { return ids.indexOf(id) >= 0; }),
      a_demander: questions.map(function (q) { return q.fait; }), questions: questions, bloque: bloque, sans_dose: hors.sans, faits: faits};
  }

  /* ---------- S6.choix.choixDeLigne → {carte: code, besoin: objet, choix: objet} | null ---------- */
  function choixDeLigne(paquet, idLigne) {
    var codes = Object.keys((paquet && paquet.cartes) || {});
    for (var i = 0; i < codes.length; i++) {
      var bs = besoinsDe(paquet.cartes[codes[i]]);
      for (var j = 0; j < bs.length; j++) {
        var ch = liste(bs[j].choix).filter(function (c) { return liste(c.lignes).indexOf(idLigne) >= 0; })[0];
        if (ch) return {carte: codes[i], besoin: bs[j], choix: ch};
      }
    }
    return null;
  }

  /* ---------- S6.choix.verifier : ce qui est interdit dans une prescription déjà faite ---------- */
  function verifier(paquet, code, prescription, contexte, stock) {
    var o = O(), carte = carteDe(paquet, code), besoins = besoinsDe(carte), out = [];
    if (!besoins.length) return out;
    var ctx = contexteDeTravail(contexte), dir = ctx.utilisateur.direction, jour = jourDe(ctx.maintenant), src = lignesDeCarte(carte);
    var lignes = liste(prescription && prescription.lignes).filter(function (lp) { return RETENUES[lp.etat]; });
    var infos = lignes.map(function (lp) {
      var x = null;
      besoins.forEach(function (b) { liste(b.choix).forEach(function (ch) { if (!x && liste(ch.lignes).indexOf(lp.ligne) >= 0) x = {besoin: b, choix: ch}; }); });
      return {lp: lp, l: src[lp.ligne] || null, besoin: x && x.besoin, choix: x && x.choix};
    });
    function dire(codeE, i, message) { out.push({code: codeE, ligne: i.lp.ligne, produit: i.lp.produit || (i.choix && i.choix.produit) || null, message: message}); }
    function faisable(i) { return i.lp.etat === 'ok' || i.lp.etat === 'texte' || (dir && i.lp.etat === 'reserve'); }
    poserFait(ctx, PREVU, infos.some(function (i) { return i.besoin && i.besoin.id === ANTIBIOTIQUE && faisable(i); }));

    besoins.forEach(function (b) {
      var du = infos.filter(function (i) { return i.besoin === b; });
      if (!du.length) return;
      du.forEach(function (i) { if (i.choix !== du[0].choix) dire('DEUX_CHOIX', i, 'Deux produits pour un même besoin (' + (b.titre || b.id) + ') : un seul.'); });
      if (b.exige && !infos.some(function (i) { return i.besoin && i.besoin.id === b.exige && faisable(i); }))
        du.forEach(function (i) { dire('EXIGE', i, b.exige_texte || formule(paquet)); });
    });
    var premieres = {};
    infos.forEach(function (i) {
      var l = i.l, ch = i.choix, b = i.besoin, cibles = [l, ch].filter(Boolean);
      var faux = cibles.some(function (y) { return o.conditions(ctx, siDe(y)) === false; }) ||
        [ch && ch.demande, b && b.demande].some(function (d) { return d && d.fait && non(o.fait(ctx, d.fait)); });
      if (faux) dire('CONDITION', i, 'La condition de cette ligne n\'est pas remplie : ' + txt((l && l.condition && l.condition.texte) || (ch && ch.condition && ch.condition.texte)));
      if (!ch) return;
      var e = entree(stock, ch.produit);
      if (e) {
        var s = o.num(e.stock), perime = o.num(e.stock_perime) || 0;
        if ((perime > 0 && s !== null && s - perime <= 0) || (e.perime_le && jour && String(e.perime_le).slice(0, 10) < jour)) dire('PERIME', i, 'Produit périmé : ne pas l\'utiliser.');
      }
      if (l && !(o.num(l.debut_h) > 0)) {
        if (premieres[ch.id]) dire('PLUSIEURS_LIGNES', i, 'Deux lignes « au choix » du même produit : une seule.');
        premieres[ch.id] = 1;
      }
      if (ch.appeler_avant && !dir && !oui(o.fait(ctx, 'etat.direction_absente'))) dire('APPELER_AVANT', i, ch.appeler_avant.texte || formule(paquet));
    });
    return out;
  }

  S6.choix = {choisir: choisir, verifier: verifier, choixDeLigne: choixDeLigne};
  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ======================= sante6/paquet.js (recopié tel quel) ======================= */
/* Arvorik v0.6.0 – santé v6 – PAQUET : règles en attente (QK) appliquées, index, filtre par rôle, produit retiré → remplaçant,
   chargement et garde sur le téléphone. JS pur : navigateur, Node (tests) et Apps Script V8.
   Les fonctions pures (preparer, completer, compacter, index, filtrer, remplacant, cles, reglagesDe) sont recopiées dans
   apps-script/Sante6Noyau.gs :
   le serveur filtre et prépare avec le même code que le téléphone. charger / effacer ne servent que dans le navigateur
   (protégées par typeof indexedDB). Voir docs/sante_v6.md § 3 et § 12. Aucune donnée de la ferme ici. */
(function (racine) {
  'use strict';
  var S6 = racine.S6 = racine.S6 || {};
  if (racine.ARVORIK) racine.ARVORIK.sante6 = S6;
  else if (typeof window !== 'undefined') { window.ARVORIK = window.ARVORIK || {modules: {}}; window.ARVORIK.sante6 = S6; }

  var P = S6.paquet = S6.paquet || {};
  var FORMATS = ['arvorik-sante6-1', 'arvorik-sante6-2'];   // mêmes noms que S6.C.FORMATS_PAQUET

  /* ---------- petits outils (sans dépendre de l'ordre de chargement) ---------- */
  function norm(s) {
    if (S6.outils && S6.outils.norm) return S6.outils.norm(s);
    return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function copie(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
  function vrai(v) { return v === true || /^(oui|vrai|true|1|x|yes)$/i.test(String(v === null || v === undefined ? '' : v).trim()); }
  function cachee(o, cle, v) { try { Object.defineProperty(o, cle, {value: v, enumerable: false, configurable: true, writable: true}); } catch (e) { o[cle] = v; } }

  /* Toutes les clés de réglage dont le paquet dépend (QK + variantes des lignes) : le serveur et le téléphone lisent ces clés. */
  P.cles = function (paquet) {
    var vues = {}, out = [];
    function ajoute(c) { if (c && !vues[c]) { vues[c] = 1; out.push(c); } }
    ((paquet && paquet.reglages) || []).forEach(function (r) { ajoute(r.cle); ajoute(r.alias); });
    Object.keys((paquet && paquet.cartes) || {}).forEach(function (code) {
      (paquet.cartes[code].lignes || []).forEach(function (l) { (l.variantes || []).forEach(function (v) { ajoute(v.reglage); }); });
    });
    return out;
  };
  /* Réglages utiles lus par une fonction lire(cle, defaut) (ctx.reglage côté téléphone, reglageApi_ côté serveur). */
  P.reglagesDe = function (paquet, lire) {
    var o = {};
    P.cles(paquet).concat(['sante.v6.dose_reservee_visible']).forEach(function (c) {
      var v = null; try { v = lire(c, ''); } catch (e) { v = null; }
      if (v !== null && v !== undefined && v !== '') o[c] = v;
    });
    return o;
  };

  /* ---------- forme compacte (fichier du Drive, envoi au téléphone) ----------
     Pour tenir sous 600 ko, le fichier n'écrit pas les valeurs par défaut :
     - des cases : id (= sa clé), n (= le numéro de l'id, « A-1.2/04 » → « 4 », « …/S1 » → null), sorties [], cartes [],
       arbres [], cases_cibles [], appel null, urgent false, photo false, photos [] ;
     - des lignes de dose : les chiffres absents (null), variantes [], a_completer false ; dans delai.lait / delai.viande :
       notice_h null, ordonnance_h null, cite '' ; delai.depart 'derniere_administration'.
     completer() les remet (preparer le fait toujours en premier) : tout code qui lit un paquet préparé voit la forme entière du
     contrat. compacter() fait l'inverse (filtrer rend la forme compacte, prête à envoyer). Aucune valeur n'est perdue. */
  var DEFAUTS_CASE = {sorties: [], cartes: [], arbres: [], cases_cibles: [], appel: null, urgent: false, photo: false, photos: []};
  var DEFAUTS_LIGNE = {ml_par_kg: null, ml_par_kg_max: null, dose_fixe: null, dose_max_ml: null, unite: null, max_par_point_ml: null,
    nb: null, nb_max: null, intervalle_h: null, duree_j: null, duree_j_max: null, exemple: null, variantes: [], a_completer: false};
  var DEFAUTS_DELAI = {notice_h: null, ordonnance_h: null, cite: ''};
  function numeroDe(id) { var m = /\/(\d+)$/.exec(String(id)); return m ? String(Number(m[1])) : null; }
  function remettre(o, defauts) {
    Object.keys(defauts).forEach(function (k) { if (o[k] === undefined) { var d = defauts[k]; o[k] = Array.isArray(d) ? [] : d; } });
  }
  function enlever(o, defauts) {
    Object.keys(defauts).forEach(function (k) { var d = defauts[k], v = o[k]; if (Array.isArray(d) ? Array.isArray(v) && !v.length : v === d) delete o[k]; });
  }
  /* chaque ligne de chaque carte (fn(ligne)) */
  function chaqueLigne(paquet, fn) {
    Object.keys((paquet && paquet.cartes) || {}).forEach(function (code) { ((paquet.cartes[code] || {}).lignes || []).forEach(function (l) { if (l && typeof l === 'object') fn(l); }); });
  }
  P.completer = function (paquet) {
    if (!paquet || !paquet.arbres) return paquet;
    Object.keys(paquet.arbres).forEach(function (a) {
      var ar = paquet.arbres[a]; if (!ar || typeof ar !== 'object') return;
      if (!ar.id) ar.id = a;
      var cs = ar.cases || (ar.cases = {});
      Object.keys(cs).forEach(function (id) {
        var c = cs[id]; if (!c || typeof c !== 'object') return;
        if (!c.id) c.id = id;
        if (!('n' in c)) c.n = numeroDe(id);
        remettre(c, DEFAUTS_CASE);
      });
    });
    chaqueLigne(paquet, function (l) {
      remettre(l, DEFAUTS_LIGNE);
      if (l.delai && typeof l.delai === 'object') {
        if (l.delai.depart === undefined) l.delai.depart = 'derniere_administration';
        ['lait', 'viande'].forEach(function (k) { if (l.delai[k] && typeof l.delai[k] === 'object') remettre(l.delai[k], DEFAUTS_DELAI); });
      }
    });
    return paquet;
  };
  P.compacter = function (paquet) {
    if (!paquet) return paquet;
    var p = copie(paquet);
    Object.keys(p.arbres || {}).forEach(function (a) {
      var cs = (p.arbres[a] || {}).cases || {};
      Object.keys(cs).forEach(function (id) {
        var c = cs[id]; if (!c || typeof c !== 'object') return;
        if (c.id === id) delete c.id;
        if ('n' in c && c.n === numeroDe(id)) delete c.n;
        enlever(c, DEFAUTS_CASE);
      });
    });
    chaqueLigne(p, function (l) {
      enlever(l, DEFAUTS_LIGNE);
      if (l.delai && typeof l.delai === 'object') {
        if (l.delai.depart === 'derniere_administration') delete l.delai.depart;
        ['lait', 'viande'].forEach(function (k) { if (l.delai[k] && typeof l.delai[k] === 'object') enlever(l.delai[k], DEFAUTS_DELAI); });
      }
    });
    return p;
  };

  /* ---------- index (construit une fois, non énumérable : JSON.stringify ne le recopie pas) ---------- */
  P.index = function (paquet) {
    if (!paquet) return null;
    if (paquet._index) return paquet._index;
    var ix = {cases: {}, arbreDe: {}, lignes: {}, carteDe: {}, regles: {}, produitsNom: {}};
    Object.keys(paquet.arbres || {}).forEach(function (a) {
      var cs = paquet.arbres[a].cases || {};
      Object.keys(cs).forEach(function (id) { ix.cases[id] = cs[id]; ix.arbreDe[id] = a; });
    });
    Object.keys(paquet.cartes || {}).forEach(function (code) {
      (paquet.cartes[code].lignes || []).forEach(function (l) { ix.lignes[l.id] = l; ix.carteDe[l.id] = code; });
    });
    (paquet.regles || []).forEach(function (r) { ix.regles[r.id] = r; });
    Object.keys(paquet.produits || {}).forEach(function (id) {
      var p = paquet.produits[id];
      [p.nom, p.code].concat(p.noms_horizon || []).forEach(function (n) { var k = norm(n); if (k) ix.produitsNom[k] = id; });
    });
    cachee(paquet, '_index', ix);
    return ix;
  };

  /* cible d'un effet QK : {cible, id} → l'objet à modifier (ou null) */
  function cibleEffet(paquet, ix, e) {
    switch (e.cible) {
      case 'ligne': return ix.lignes[e.id] || null;
      case 'carte': return (paquet.cartes || {})[e.id] || null;
      case 'regle': return ix.regles[e.id] || null;
      case 'case': return ix.cases[e.id] || null;
      case 'produit': return (paquet.produits || {})[e.id] || null;
      default: return null;
    }
  }
  function appliquerChamps(obj, champs) { Object.keys(champs || {}).forEach(function (k) { obj[k] = copie(champs[k]); }); }

  /* Paquet prêt à l'emploi : copie, effets de l'option choisie pour chaque QK (aucun réglage = option en vigueur, dont les
     effets remettent les valeurs d'origine : le résultat ne dépend que des réglages, jamais d'une préparation d'avant),
     puis variantes des lignes ({reglage, valeur, remplace, base}). Ne modifie jamais le paquet reçu. */
  P.preparer = function (paquet, reglages) {
    if (!paquet) return null;
    var p = P.completer(copie(paquet)), r = reglages || {}, ix = P.index(p), trace = {qk: {}, ignores: []}, choisie = {};
    (p.reglages || []).forEach(function (q) {
      var voulu = r[q.cle];
      if ((voulu === undefined || voulu === null || voulu === '') && q.alias) voulu = r[q.alias];
      var code = voulu === undefined || voulu === null || voulu === '' ? q.en_vigueur : String(voulu).trim();
      /* le réglage peut porter le code de l'option ou sa lettre (A, B, C : celle du formulaire de Kevin), casse ignorée */
      var opt = (q.options || []).filter(function (o) { return String(o.code) === code; })[0] ||
        (q.options || []).filter(function (o) { return o.lettre && norm(o.lettre) === norm(code); })[0];
      if (opt) code = String(opt.code);
      if (!opt) { if (code !== q.en_vigueur) trace.ignores.push(q.id + ' : option « ' + code + ' » inconnue, règle en vigueur gardée'); code = q.en_vigueur; opt = (q.options || []).filter(function (o) { return String(o.code) === code; })[0]; }
      trace.qk[q.id] = code;
      if (!opt) return;
      choisie[q.cle] = opt;
      (opt.effets || []).forEach(function (e) {
        var o = cibleEffet(p, ix, e);
        if (!o) { trace.ignores.push(q.id + ' : cible absente ' + e.cible + ' ' + e.id); return; }
        if (o.masquee) return;                       // ligne masquée par le filtre (salarié) : jamais de chiffre remis
        appliquerChamps(o, e.champs);
      });
    });
    Object.keys(p.cartes || {}).forEach(function (code) {
      (p.cartes[code].lignes || []).forEach(function (l) {
        if (l.masquee || !(l.variantes || []).length) return;
        l.variantes.forEach(function (v) { if (v.base) appliquerChamps(l, v.base); });
        l.variantes.forEach(function (v) {
          /* une variante tenue par une règle QK suit l'option retenue (son code ou sa lettre) ; sinon la valeur brute du réglage */
          var o = choisie[v.reglage], brut = String(r[v.reglage] === undefined ? '' : r[v.reglage]);
          var vaut = o ? (String(o.code) === String(v.valeur) || (o.lettre && norm(o.lettre) === norm(v.valeur))) : brut === String(v.valeur);
          if (vaut) appliquerChamps(l, v.remplace);
        });
      });
    });
    cachee(p, '_prepare', trace);
    P.index(p);
    return p;
  };

  /* ---------- filtre par rôle (fait par le serveur ; pur) ----------
     direction : tout. salarié : pas de bloc direction, pas de bandeaux, pas de champs internes ; une ligne réservée (qui sans
     « salarie_forme ») garde le produit et « réservé à … » sans la dose (sauf réglage sante.v6.dose_reservee_visible) ;
     une ligne non vérifiée contre le PDF ou à compléter est servie « à compléter » (jamais de dose non vérifiée). */
  var CHAMPS_INTERNES = {decision: 1, en_attente: 1, fournisseur: 1, conso: 1, note_direction: 1, bandeaux: 1, statut_texte: 1};
  var CHIFFRES_LIGNE = ['ml_par_kg', 'ml_par_kg_max', 'dose_fixe', 'dose_max_ml', 'max_par_point_ml', 'exemple'];
  /* encyclopédie v7 : notes, sources et doutes que le salarié ne reçoit pas */
  var INTERNES_V7 = {v7: 1, note_dose: 1, mention: 1, exception_s03: 1, ordonnance_statut: 1, ouverte_par: 1, source_lien: 1, source_lu_le: 1, cas_douteux: 1};
  function nettoyer(o) {
    if (Array.isArray(o)) { o.forEach(nettoyer); return; }
    if (!o || typeof o !== 'object') return;
    Object.keys(o).forEach(function (k) { if (CHAMPS_INTERNES[k] || INTERNES_V7[k] || /^conso/.test(k)) delete o[k]; else nettoyer(o[k]); });
  }
  /* « Réservé à Kevin ou Xavier. », « Réservé au vétérinaire. »… d'après la liste qui (jamais un nom de vétérinaire) */
  function reserveA(l) {
    var q = l.qui || [], d = q.indexOf('direction') >= 0, v = q.indexOf('veterinaire') >= 0;
    var qui = d ? (l.kevin_seul ? 'Kevin' : 'Kevin ou Xavier') : '';
    var t = d && v ? 'Réservé à ' + qui + ', ou au vétérinaire.' : v ? 'Réservé au vétérinaire.' : 'Réservé à ' + (qui || 'Kevin ou Xavier') + '.';
    if (/avis du v[ée]t[ée]rinaire/i.test(String(l.qui_texte || ''))) t = t.replace(/\.$/, ' (sur avis du vétérinaire).');
    return t;
  }
  /* voies ouvertes au salarié (S6.C.voiesSalarie) : celles de voies_salarie (sinon toutes), jamais la veine ni une voie inconnue */
  function estVeine(v) { return S6.C.estVeine(v); }
  /* ---------- carte incomplète : ni dose, ni rythme, ni délai ----------
     Une carte est incomplète si son statut le dit ou si une de ses lignes est « à compléter » (pour un salarié : ou pas vérifiée).
     Pour un salarié, le statut de la carte vaut pour TOUTES ses lignes, marquées ou non (S6.C.ligneIncomplete).
     P.incomplete(carte, direction) → '' ou la phrase à montrer À LA PLACE du texte brut de la carte (qui mélange toutes les lignes :
     on ne peut pas en garder une partie). Les lignes complètes de la carte gardent leur dose calculée. */
  P.FILTRE = 5;   // à augmenter à CHAQUE changement de P.filtrer : il entre dans la version servie, tous les téléphones redemandent le paquet
  function aBesoins(c) { return !!(c && Array.isArray(c.besoins) && c.besoins.length); }
  /* Carte v7 (avec des besoins) et « complet » : jugée seulement sur les lignes retenues « ids » (défaut A5 : une ligne sans dose
     ne ferme pas toute la carte) ; sans ids : ''. */
  P.incomplete = function (carte, direction, ids) {
    var ls = (carte && carte.lignes) || [];
    if (aBesoins(carte) && carte.statut === 'complet') {
      if (!ids) return '';
      ls = ls.filter(function (l) { return l && ids.indexOf(l.id) >= 0; });
    }
    var inc = ls.filter(function (l) { return l && (direction ? l.a_completer : S6.C.ligneIncomplete(l, carte)); });
    if (!inc.length && !(carte && (carte.statut === 'a_completer' || (!direction && S6.C.carteIncomplete(carte))))) return '';
    var noms = [];
    if (inc.length && inc.length < ls.length) inc.forEach(function (l) { var n = String(l.produit_nom || '').replace(/^\s*\[À COMPLÉTER\]\s*/i, ''); if (n && noms.indexOf(n) < 0 && !P.chiffree(n)) noms.push(n); });
    return 'Carte incomplète : pas de dose' + (noms.length ? ' pour ' + noms.join(', ') : '') + '. Appelle ' + (direction ? '' : 'Xavier ou ') + 'le vétérinaire.';
  };
  /* Une phrase libre d'une carte incomplète peut-elle donner une dose, un rythme ou un délai ? Volontairement large (mieux vaut retirer
     trop) : tout chiffre, tout nombre en lettres (« un » et « une » compris), toute unité, tout mot de rythme, de durée ou de délai. */
  var MOTS_CHIFFRES = ('zero|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|' +
    'septante|huitante|octante|nonante|cents?|milles?|millions?|milliards?|[a-z]*(?:aine|ieme)s?|demie?s?|moities?|tiers|quarts?|doubles?|doubler|triples?|tripler|premiere?s?|seconde?s?|' +
    'ml|cl|dl|cc|cm3|mg|mcg|kg|ui|litres?|millilitres?|centilitres?|decilitres?|grammes?|milligrammes?|kilos?|kilogrammes?|unites?|seringues?|tubes?|injecteurs?|bolus|flacons?|doses?|doser|dosages?|' +
    'comprimes?|sachets?|ampoules?|injections?|piqures?|cachets?|pilules?|gouttes?|cuilleres?|cuillerees?|pots?|bouteilles?|poches?|implants?|oblets?|pulverisations?|gelules?|bouffees?|pressions?|volumes?|verres?|' +
    'fois|quotidien[a-z]*|journalier[a-z]*|hebdomadaire[a-z]*|mensuel[a-z]*|matins?|midis?|soirs?|nuits?|pendant|durant|renouvel[a-z]*|repet[a-z]*|redonner|reinjecter|recommencer|poursuivre|prolonger|chaque|' +
    'jours?|journees?|semaines?|mois|ans?|annees?|heures?|minutes?|lendemain|demain|surlendemain|traites?|laits?|laitiers?|laitieres?|viandes?|abattoirs?|abattages?|abattre|abattue?s?|delais?|attentes?|attendre|' +
    /* mots de l'autre filtre (ancienne base, bloc MASQUE de modules/sante.js) : tests/sante1_regle_forte_test.js vérifie que les deux en refusent autant */
    'quelques|plusieurs|quintuples?|mesures?|posologies?|capsules?|sprays?|microgrammes?|durees?|refaire|tous les|toutes les|inject[a-z]*|perfus[a-z]*|intramusculaires?|sous[- ]cutane[a-z]*|im|sc|i\\.m|s\\.c|i\\.v').split('|');
  var CHIFFREE = new RegExp('(^|[^a-z])(' + MOTS_CHIFFRES.join('|') + ')(?![a-z])|[0-9%\\u00b5\\u03bc\\u2030\\u00bc-\\u00be\\u00b2\\u00b3]|tou(?:te)?s les ');
  P.chiffree = function (t) {
    t = String(t || '').replace(/œ/g, 'oe').toLowerCase();
    if (/[\u00bc-\u00be\u2150-\u215e\u2160-\u2188\u2460-\u24ff]/.test(t)) return true;                  // ½, ⅓, Ⅳ, ②
    return CHIFFREE.test(t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  };
  /* consignes, interdits et autres textes libres d'une carte incomplète : sans les phrases chiffrées. D'une phrase d'interdit, le début sans
     chiffre est gardé (« … interdit chez la vache pleine (…) » → sans la parenthèse) : on ne tait pas un interdit qu'on peut dire. */
  P.sansChiffres = function (t) {
    return String(t || '').replace(/;|\n|\.\s/g, '$&\u0001').split('\u0001').map(function (x) {
      var non = /interdit|jamais|ne (pas|plus) /i;
      if (!P.chiffree(x) && (!estVeine(x) || non.test(x))) return x;            // « en veine lente » : retirée ; « jamais en veine » : gardée
      var debut = x.replace(/\s*[:(][\s\S]*$/, '');
      return debut !== x && non.test(debut) && !P.chiffree(debut) ? debut + ' ; ' : '';
    }).join('').replace(/[\s;]+$/, '');
  };
  /* phrases libres d'une carte, telles que la personne les lit → {consignes, interdits, retirees}
     Direction : la règle de P.sansChiffres sur une carte incomplète. Salarié, carte incomplète : AUCUNE phrase libre, car elle peut parler de
     la ligne à compléter. Seule exception : s'il reste une ligne complète à faire, ses interdictions (« interdit… », « jamais… », « ne pas… »),
     sans leur partie chiffrée : taire un interdit pendant qu'on montre une dose serait pire. */
  P.phrases = function (carte, direction, ids) {
    var c = carte || {}, cons = c.consignes || [], brut = String((c.texte || {}).interdits || ''), inc = P.incomplete(c, direction, ids), r = {consignes: cons, interdits: brut, retirees: false};
    if (!inc) return r;
    r.interdits = P.sansChiffres(brut);
    if (direction) r.consignes = cons.map(P.sansChiffres).filter(Boolean);
    else {
      var reste = (c.lignes || []).some(function (l) { return l && !S6.C.ligneIncomplete(l, c); });
      r.consignes = [];
      var non = /interdit|jamais|ne (pas|plus) /i;
      r.interdits = !reste ? '' : r.interdits.replace(/;|\n|\.\s/g, '$&\u0001').split('\u0001').map(function (x) {
        var debut = x.replace(/\s*[:(][\s\S]*$/, '');                             // ce qui suit « ( » ou « : » n'est jamais gardé, chiffré ou non
        return non.test(debut) ? debut : non.test(x) ? x.replace(/\s*\([\s\S]*$/, '') : '';
      }).map(function (x) { return x.replace(/[\s;.]+$/, '').trim(); }).filter(Boolean).join(' ; ');
    }
    r.retirees = !!c.phrases_retirees || r.interdits !== brut || r.consignes.join() !== cons.join();
    return r;
  };
  /* tous les textes libres d'un objet (détail, citation, ce qui manque…), sauf les champs « garde » */
  function sansChiffresPartout(o, garde) {
    Object.keys(o || {}).forEach(function (k) {
      if (garde[k] || o[k] === null) return;
      if (typeof o[k] === 'string') o[k] = P.sansChiffres(o[k]); else if (typeof o[k] === 'object') sansChiffresPartout(o[k], k === 'lait' || k === 'viande' || k === 'delai' ? GARDE_DELAI : GARDE_DEDANS);
    });
  }
  function champs(l) { var o = {}; l.split(' ').forEach(function (k) { o[k] = 1; }); return o; }
  var GARDE_LIGNE = champs('id produit produit_nom choix groupe condition categorie voie voie_texte voies voies_salarie mode unite qui qui_texte qui_pdf masquee arrondi rythme_texte dose_texte texte_source exemple variantes plan_h'),
    GARDE_DELAI = champs('texte type depart'), GARDE_DEDANS = champs('date'),
    /* ligne incomplète : ce qui reste (le reste des textes est vidé) */
    GARDE_MASQUEE = champs('id produit produit_nom choix groupe categorie voie mode unite qui qui_texte qui_pdf masquee texte_source condition delai'),
    GARDE_INCOMPLETE = champs('code nom appareil statut qui qui_texte qui_pdf ordonnance texte lignes consignes controles photos');
  function viderTextes(o, garde) {
    Object.keys(o || {}).forEach(function (k) { var v = o[k]; if (!garde[k] && v !== null) { if (typeof v === 'string') o[k] = ''; else if (Array.isArray(v)) o[k] = []; else if (typeof v === 'object') delete o[k]; } });
  }
  function masquer(l, raison, appel) {
    CHIFFRES_LIGNE.forEach(function (k) { l[k] = null; });
    if (l.dose_texte) l.dose_texte = '';
    l.variantes = [];
    l.masquee = raison;
    if (raison === 'reserve') {
      l.mode = 'texte';
      l.texte_source = reserveA(l);
    } else {
      l.a_completer = true; l.mode = 'texte';
      ['nb', 'nb_max', 'intervalle_h', 'duree_j', 'duree_j_max', 'debut_h', 'plan_h', 'poids_notice_min_kg'].forEach(function (k) { if (l[k] !== undefined) l[k] = null; });
      /* « sans objet » veut dire « aucun délai » : pas affirmé non plus */
      ['lait', 'viande'].forEach(function (k) { if (l.delai && l.delai[k]) l.delai[k] = {h: 0, type: 'a_completer', notice_h: null, minimum_h: null, ordonnance_h: null, texte: '[À COMPLÉTER]', cite: ''}; });
      /* la condition dit quand donner le produit : son texte n'est pas servi ; « si » reste (elle décide si la ligne concerne l'animal) */
      l.condition = {texte: '', si: (l.condition && l.condition.si) || []};
      l.voie = 'autre'; delete l.voies; delete l.voies_salarie; delete l.voie_texte;
      viderTextes(l, GARDE_MASQUEE);
      l.texte_source = '[À COMPLÉTER] : ' + (appel || '');
    }
  }
  P.filtrer = function (paquet, role, reglages) {
    if (!paquet) return null;
    var p = P.preparer(paquet, reglages);
    if (role === 'direction' || role === 'kevin') return P.compacter(p);
    var r = reglages || {}, voirReserve = vrai(r['sante.v6.dose_reservee_visible']);
    delete p.direction;
    nettoyer(p);
    var appel = p.formule_appel || '';
    Object.keys(p.cartes || {}).forEach(function (code) {
      var c = p.cartes[code], reserveMasquee = false;
      (c.lignes || []).forEach(function (l) {
        /* voie en veine fermée au salarié (« IV ou IM ou SC » → « IM ou SC ») : décision de Kevin du 20/12, même si le paquet
           oublie voies_salarie ou y laisse la veine ; aucune autre voie → geste réservé */
        var vs = S6.C.voiesSalarie(l), ouvertes = vs && vs.ouvertes, fermee = !!vs && !ouvertes.length;
        if (ouvertes && ouvertes.length && (Array.isArray(l.voies_salarie) || ouvertes.length < vs.toutes.length || [l.voie, l.voie_texte].concat(l.voies || []).some(estVeine))) {
          l.voies = ouvertes; l.voies_salarie = ouvertes.slice(); l.voie = ouvertes.length === 1 ? ouvertes[0] : 'autre';
          l.voie_texte = ouvertes.join(' ou ') + ' (jamais en veine)';
        }
        if (S6.C.ligneIncomplete(l, c)) { masquer(l, 'non_verifiee', appel); return; }
        var qui = l.qui || [];
        if ((qui.indexOf('salarie_forme') < 0 || fermee) && !voirReserve) { masquer(l, 'reserve'); reserveMasquee = true; }
      });
      /* carte incomplète : son texte brut (dose, rythme, délais) n'est pas servi, qu'elle ait ou non un geste réservé */
      var inc = P.incomplete(c, false);
      if (inc) {
        if (c.texte) Object.keys(c.texte).forEach(function (k) { if (k !== 'interdits' && c.texte[k]) c.texte[k] = inc; });
        /* phrases libres : P.phrases ; « phrases_retirees » : l'écran dit qu'il en manque */
        var ph = P.phrases(c, false);
        if (c.texte) c.texte.interdits = ph.interdits;
        c.consignes = ph.consignes;
        if (ph.retirees) c.phrases_retirees = true;
        viderTextes(c, GARDE_INCOMPLETE);
        if (S6.C.carteIncomplete(c)) (c.controles || []).forEach(function (x) { if (x && x.texte) x.texte = ''; });
        (c.lignes || []).forEach(function (l) { if (l.masquee !== 'non_verifiee') sansChiffresPartout(l, GARDE_LIGNE); });
        return;
      }
      /* le texte de la carte cite aussi la dose des gestes réservés : remplacé pour le salarié (choix G3) */
      /* carte v7 : le texte ne porte pas de dose (« Voir la ligne du produit choisi ») et il dit quand appeler : gardé */
      if (reserveMasquee && c.texte && !(aBesoins(c) && String(c.texte.dose_et_consigne || '').indexOf('Voir la ligne du produit choisi') >= 0)) c.texte.dose_et_consigne = 'Gestes réservés (Kevin ou Xavier, ou le vétérinaire) : la dose n\'est pas affichée ici.';
    });
    /* règles en attente : le salarié garde ce qu'il faut pour préparer (codes et effets), pas les textes de la direction */
    /* effets sur une ligne masquée ou une carte incomplète : pas servis (ils portent la dose ou le texte) ; ils sont déjà appliqués, et un
       réglage changé refait servir le paquet */
    var ix2 = P.index(p), servi = function (e) {
      return e.cible === 'ligne' ? !(ix2.lignes[e.id] || {}).masquee : e.cible === 'carte' ? !P.incomplete((p.cartes || {})[e.id], false) : true;
    };
    p.reglages = (p.reglages || []).map(function (q) {
      var x = {id: q.id, cle: q.cle, en_vigueur: q.en_vigueur, options: (q.options || []).map(function (o) { var y = {code: o.code, effets: (o.effets || []).filter(servi)}; if (o.lettre) y.lettre = o.lettre; return y; })};
      if (q.alias) x.alias = q.alias;
      return x;
    });
    /* forme compacte (cases sans leurs valeurs par défaut) : c'est ce que le serveur envoie ; le téléphone la repasse par
       preparer (S6.paquet.charger), qui remet la forme entière */
    return P.compacter(p);
  };

  /* ---------- produit retiré → remplaçant ----------
     texte : id (« P-087 »), nom, code ou nom Horizon. Rend {retire, par, texte} pour un produit retiré, null sinon. */
  P.remplacant = function (paquet, texte) {
    if (!paquet || !paquet.produits) return null;
    var q = norm(texte); if (!q) return null;
    var prods = paquet.produits, trouve = null;
    if (prods[String(texte).trim().toUpperCase()]) trouve = prods[String(texte).trim().toUpperCase()];
    if (!trouve) { var ix = P.index(paquet); if (ix.produitsNom[q]) trouve = prods[ix.produitsNom[q]]; }
    if (!trouve) {
      /* nom partiel, du plus sûr au moins sûr : nom entier (sans ce qui est entre parenthèses) contenu dans le texte, puis texte
         qui commence un nom (4 lettres au moins), puis premier mot du nom (5 lettres au moins) ; à égalité, le nom le plus long */
      var meilleur = 0;
      Object.keys(prods).forEach(function (id) {
        var p = prods[id];
        [p.nom, String(p.nom || '').replace(/\(.*?\)/g, ''), p.code].concat(p.noms_horizon || []).forEach(function (n) {
          var k = norm(n); if (k.length < 4) return;
          var mot = k.split(' ')[0], score = 0;
          if ((' ' + q + ' ').indexOf(' ' + k + ' ') >= 0 || q.indexOf(k) >= 0) score = 3000 + k.length;
          else if (q.length >= 4 && k.indexOf(q) === 0) score = 2000 + k.length;
          else if (mot.length >= 5 && (' ' + q + ' ').indexOf(' ' + mot + ' ') >= 0) score = 1000 + k.length;
          if (score > meilleur) { meilleur = score; trouve = p; }
        });
      });
    }
    if (!trouve || trouve.statut !== 'retire') return null;
    var par = trouve.remplace_par ? prods[trouve.remplace_par] || null : null, t;
    if (par && par.statut === 'retire') {
      t = trouve.nom + ' est retiré. Remplaçant écrit : ' + par.nom + ', lui-même retiré : à confirmer par Kevin.';
    } else if (par && (trouve.remplace_par_liste || []).length > 1) {
      t = trouve.nom + ' est retiré. À la place : ' + trouve.remplace_par_liste.map(function (id) { return prods[id] ? prods[id].nom : id; }).join(' ou ') + '.';
    } else if (par) {
      t = trouve.nom + ' est retiré. À la place : ' + par.nom + '.';
    } else {
      t = trouve.nom + ' est retiré. ' + (trouve.remplace_texte ? 'À la place : ' + trouve.remplace_texte + '.' : 'Pas de remplaçant écrit : ' + (paquet.formule_appel || 'appeler Kevin ou Xavier') + '.');
    }
    if (trouve.remplace_a_confirmer && t.indexOf('à confirmer') < 0) t += ' (à confirmer par Kevin)';
    return {retire: trouve, par: par, texte: t};
  };

  /* ---------- téléphone : IndexedDB « arvorik_sante6 › paquet » {prenom, version, role, recu, paquet} ---------- */
  var BASE = 'arvorik_sante6', MAGASIN = 'paquet';
  function idb() {
    return new Promise(function (res, rej) {
      if (typeof indexedDB === 'undefined' || !indexedDB) return rej(new Error('IndexedDB absent'));
      var r = indexedDB.open(BASE, 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains(MAGASIN)) r.result.createObjectStore(MAGASIN); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function idbFaire(mode, fn) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(MAGASIN, mode), req = fn(t.objectStore(MAGASIN)), out;
        if (req) req.onsuccess = function () { out = req.result; };
        t.oncomplete = function () { db.close(); res(out); };
        t.onerror = t.onabort = function () { db.close(); rej(t.error); };
      });
    });
  }
  P.lireStocke = function (prenom) {
    return idbFaire('readonly', function (s) { return s.get(String(prenom || '')); }).catch(function () { return null; });
  };
  function ecrireStocke(entree) {
    /* une seule entrée : celle de la personne connectée (les autres prénoms sont effacés) */
    return idbFaire('readwrite', function (s) { s.clear(); return s.put(entree, entree.prenom); }).catch(function () { return null; });
  }
  P.courant = null;
  P.effacer = function () {
    P.courant = null; P._entree = null; P._prenom = null;
    return new Promise(function (res) {
      if (typeof indexedDB === 'undefined' || !indexedDB) return res(false);
      try { var r = indexedDB.deleteDatabase(BASE); r.onsuccess = r.onerror = r.onblocked = function () { res(true); }; } catch (e) { res(false); }
    });
  };
  function valide(paquet) { return !!(paquet && FORMATS.indexOf(paquet.format) >= 0 && paquet.arbres && paquet.cartes); }

  /* charger(ctx, opts) → Promise<paquet préparé | null>.
     Paquet déjà gardé : rendu tout de suite (hors réseau, en moins de 0,2 s), puis la version est vérifiée en fond
     (sante.v6_paquet {version} → {inchange} ou le nouveau paquet ; opts.nouveau(paquet) est appelé s'il change).
     Rien de gardé : attend le serveur ; sans réseau → null (écran « il faut du réseau une première fois »). */
  P.charger = function (ctx, opts) {
    opts = opts || {};
    var u = (ctx && ctx.utilisateur) || {}, prenom = String(u.prenom || '');
    var lire = function (c, d) { return ctx && typeof ctx.reglage === 'function' ? ctx.reglage(c, d) : d; };
    function finir(entree) {
      if (!entree || !valide(entree.paquet)) return null;
      var pr = P.preparer(entree.paquet, P.reglagesDe(entree.paquet, lire));
      cachee(pr, '_recu', {version: entree.version, role: entree.role, recu: entree.recu});
      P.courant = pr; P._entree = entree; P._prenom = prenom;
      return pr;
    }
    function demander(stocke) {
      if (!ctx || typeof ctx.api !== 'function') return Promise.resolve(stocke ? finir(stocke) : null);
      return Promise.resolve().then(function () { return ctx.api('sante.v6_paquet', {version: stocke ? stocke.version : ''}); })
        .then(function (rep) {
          if (rep && rep.inchange && stocke) return {pr: finir(stocke), change: false};
          if (rep && valide(rep.paquet)) {
            /* paquet_version : la version servie (le socle remplace « version » par celle de l'API dans chaque réponse) ; sans elle,
               le paquet serait retéléchargé à chaque ouverture */
            var entree = {prenom: prenom, version: String(rep.paquet_version || (rep.paquet && rep.paquet.version) || rep.version || ''), role: rep.role || 'salarie', recu: new Date().toISOString(), paquet: rep.paquet};
            return ecrireStocke(entree).then(function () { return {pr: finir(entree), change: true}; });
          }
          return {pr: stocke ? finir(stocke) : null, change: false};
        }, function () { return {pr: stocke ? finir(stocke) : null, change: false}; });
    }
    /* déjà en mémoire pour cette personne : rendu tout de suite (réglages relus), vérification de la version en fond */
    if (P._entree && !opts.frais && P._prenom === prenom) {
      var pr0 = finir(P._entree);
      if (!opts.sansVerifier) demander(P._entree).then(function (x) { if (x && x.change && typeof opts.nouveau === 'function') opts.nouveau(x.pr); }).catch(function () {});
      return Promise.resolve(pr0);
    }
    return P.lireStocke(prenom).then(function (stocke) {
      if (stocke && stocke.prenom !== prenom) stocke = null;
      if (stocke && valide(stocke.paquet) && !opts.frais) {
        var pr = finir(stocke);
        demander(stocke).then(function (x) { if (x && x.change && typeof opts.nouveau === 'function') opts.nouveau(x.pr); }).catch(function () {});
        return pr;
      }
      return demander(stocke).then(function (x) { return x ? x.pr : null; });
    });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S6;
})(typeof globalThis !== 'undefined' ? globalThis : this);
