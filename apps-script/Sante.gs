/* =====================================================================
   Module Santé (appli Arvorik v0.5) – actions « sante.xxx » appelées par le socle (Api.gs) :
     mod_sante_<action>_(u, p)   u = {prenom, role, droits}   p = données envoyées par le téléphone
   Aucun identifiant de fichier ni de dossier dans ce code : tout est dans les propriétés du script
   (Fichier > Paramètres du projet > Propriétés du script), réglées une fois par Kevin :
     SANTE_BASE_FICHIER      id du fichier Drive base_sante_v3.json (la base santé ne va jamais sur GitHub)
     SANTE_PK_DOSSIER        id du dossier Drive où sont les classeurs « Partie Kevin – vN »
     SANTE_PHOTOS_DOSSIER    (facultatif) id du dossier des photos ; sinon dossier « Arvorik – photos santé » créé à la racine
     SANTE_ANIMAUX_FICHIER   (facultatif) id d'un JSON {animaux:[{numero, nom, categorie, lactation, jours, age_jours, gestante, lot}]}
     v0.5 :
     SANTE_HORIZON_TRAITEMENTS_DOSSIER  id du dossier Drive « Horizon – Traitements saisis » (export CSV quotidien de Horizon,
                             lecture seule) ; sans propriété, le dossier est cherché par son nom
     SANTE_RAPPORTS_DOSSIER  (facultatif) id du dossier des rapports mensuels pour le vétérinaire ; sinon « Arvorik – rapports santé » est créé
     PK_API_URL + PK_JETON_FERME (facultatif, posés pour la Partie Kevin) : Choix_traitements lu par l'API Partie Kevin
   De la Partie Kevin, on lit UNIQUEMENT l'onglet Choix_traitements, et seulement les colonnes connues
   (aucun montant n'en sort ; la raison n'est envoyée qu'à Kevin).
   ===================================================================== */
var SANTE_ONGLET_PASSAGES = "Sante_passages";
var SANTE_ONGLET_PHOTOS = "Sante_photos";
var SANTE_ONGLET_SUIVI = "Sante_suivi";
var SANTE_ENTETES_PASSAGES = ["Horodatage", "Date", "Heure (téléphone)", "Prénom", "Id passage", "Révision", "Animal", "Nom", "Catégorie",
  "Signes", "Fiches suivies", "Chemin", "Le plus probable", "Niveau", "Urgence", "Réponses", "Sources des réponses", "Pas mesuré",
  "Photos prises", "Sans photo (raison)", "Image choisie", "Chiffres lus sur photo", "Consigne donnée", "Traitement affiché",
  "Message à Kevin", "Version de la base", "Réponses (JSON)"];
var SANTE_ENTETES_PHOTOS = ["Horodatage", "Id passage", "Prénom", "Animal", "Étape", "Image choisie", "Fichier", "Lien", "Id fichier"];
var SANTE_COLONNES_CHOIX = ["protocole", "etape", "produit_retenu", "produit_secours", "raison_sans_montant", "valide_veto", "date"];
var SANTE_PRIX = /€|\bprix\b|montant|co[uû]t|\bcher\b|chère|tarif|factur|\bMCA\b/i;

function santeEstKevin_(u) { var r = String((u && u.role) || "").toLowerCase(); return r === "kevin" || r === "admin"; }
function santePropriete_(cle, obligatoire) {
  var v = PropertiesService.getScriptProperties().getProperty(cle) || "";
  if (!v && obligatoire) throw new Error("Réglage manquant dans les propriétés du script : " + cle + ". Kevin doit le renseigner.");
  return v;
}
function santeTexte_(v, max) { return String(v === undefined || v === null ? "" : v).slice(0, max || 500); }
function santeTz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }

/* ---------- F6 (santé 1, 25/12/2026) : interrupteur ----------
   true  : sante.base et sante.choix ne donnent plus, à PERSONNE (Kevin et le responsable compris : aucun écran ne les montre plus), ni dose, ni rythme,
           ni délai, ni produit de l'ancienne base. false : comme avant. (Interrupteur des écrans : modules/sante.js et modules/veaux.js.) */
var SANTE_MASQUER_ANCIENNE = true;
var SANTE_VERSION_MASQUE = "-m1";   // à changer si la règle change : tous les téléphones reçoivent alors la base refaite
/* MASQUE:DEBUT – ce bloc est le MÊME dans apps-script/Sante.gs et modules/sante.js (tests/sante1_veaux_f6_gs_test.js casse s'ils diffèrent).
   L'ancienne base santé n'a jamais été validée : ses doses, rythmes, délais et produits ne partent plus au téléphone.
   Règle d'une phrase libre : un nombre (en chiffres ou en lettres), une unité, un mot de rythme, de durée, de délai ou de piqûre, ou un
   produit de sa pharmacie → la phrase entière est retirée. Mieux vaut retirer trop. */
var MASQUE_MOTS = new RegExp("\\b(?:" + [
  "une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille|millions?|" +
  "zero|septante|octante|nonante|milliards?|demie?s?|moities?|tiers|quarts?|doubles?|doubler|triples?|tripler|quintuples?|(?:diz|douz|quinz|vingt|trent|quarant|cinquant|soixant|cent)aines?|" +
  "premiere?s?|seconde?s?|\\w+iemes?|quelques|plusieurs",
  "[mcd]l|cc|mg|kg|ui|litres?|(?:milli|centi|deci)litres?|(?:milli|micro|kilo)?grammes?|kilos?|unites?|comprimes?|cachets?|pilules?|bolus|gelules?|capsules?|" +
  "injecteurs?|seringues?|tubes?|flacons?|ampoules?|sachets?|bouteilles?|pots?|cuilleres?|cuillerees?|gouttes?|bouffees?|poches?|verres?|volumes?|pressions?|mcg|implants?|oblets?|sprays?|pulveris\\w*|mesures?|dos(?:e|es|age|ages|er)|posologies?",
  "fois|jours?|journees?|quotidien\\w*|heures?|semaines?|mois|matins?|soirs?|midi|nuits?|pendant|durant|durees?|duree|renouvel\\w*|repet\\w*|refaire|chaque|toute?s les|tous les|" +
  "(?:sur)?(?:len)?demain|minutes?|ans?|annees?|mensuel\\w*|hebdomadaire\\w*|journalier\\w*|recommencer|prolonger|poursuivre|redonner|" +
  "traites?|laits?|laitieres?|viandes?|abattoirs?|abattages?|abattre|delais?|attentes?|attendre",
  "veines?|\\w*veineu\\w*|perfus\\w*|i ?v|i ?m|s ?c|inject\\w*|piq\\w*|sous cutan\\w*|intramuscul\\w*"
].join("|") + ")\\b");
/* tournures sans danger, enlevées avant le contrôle */
var MASQUE_NEUTRES = /\bdans l heure\b|\bbilan du jour\b|\baujourd hui\b|\bpremiers? jets?\b/g;
/* questions dont l'aide est le mode d'emploi d'un examen (étapes photo) : une durée ou une goutte de réactif y reste permise */
var MASQUE_EXAMENS = ["TEMP", "TEMPV", "BHB", "CMT", "BOUSE", "SG09_GRAVE", "SV01_SANG", "SV01_OEIL", "SG13_ASPECT", "MAMELLE", "SG08_GRADE", "SG08_MASTI", "SG18_GROS",
  "BOITE", "SG05_APPUI", "SG05_PIED", "DEBOUT", "SG21_ASPECT", "SG17_TYPE", "SV03_CHAUD", "SG24_QUOI", "PHOTO"];
var MASQUE_SOIN = /\b(?:dos(?:e|es|age|er)|posologies?|delais?|laits? \w+ \d|viandes?|abattoirs?|renouvel\w*|donn\w*|administr\w*|bolus|drench\w*|veines?|\w*veineu\w*|perfus\w*|i ?v|i ?m|s ?c|inject\w*|piq\w*)\b/;
function masqueNorm_(texte) { return String(texte === undefined || texte === null ? "" : texte).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
function masqueMots_(texte) { return masqueNorm_(texte).replace(/[^a-z0-9]+/g, " ").trim(); }
/* noms à reconnaître : nom entier (4 lettres ou plus) et, s'il en a 5, son premier mot */
function masqueNoms_(b) {
  var o = {}, l = [];
  var ajoute = function (x) { var n = masqueMots_(x && typeof x === "object" ? x.nom || x.produit : x), m = n.split(" ")[0]; if (n.length > 3) o[n] = 1; if (m.length > 4 && m !== "produit") o[m] = 1; };
  for (var k in (b && b.pharmacie) || {}) ajoute(b.pharmacie[k]);
  [].concat((b && b.stock_ferme) || []).forEach(ajoute);
  for (var n in o) l.push(n);
  return l;
}
function masqueProduit_(noms, texte) { var t = " " + masqueMots_(texte) + " "; return noms.some(function (n) { return t.indexOf(" " + n + " ") >= 0; }); }
function masqueChiffree_(noms, texte) {
  var t = masqueMots_(texte);
  if (t === "separer le lait") return false;                              // protection, sans chiffre : elle reste
  t = t.replace(MASQUE_NEUTRES, " ");
  return /[0-9%\u00b5\u03bc\u00bc-\u00be\u00b2\u00b3\u00b9\u2150-\u218f\u2460-\u24ff]/.test(masqueNorm_(texte)) || MASQUE_MOTS.test(t) || masqueProduit_(noms, texte);
}
/* jours de contrôle lus dans une phrase de recontrôle (« dans 2 jours », « demain ») ; duree = durée de traitement comptée */
function masqueJours_(texte, duree) {
  var x = masqueNorm_(texte), j = {}, m, i, l = [];
  if ((m = x.match(/pendant (\d+) jours?/))) for (i = 1; i <= Math.min(+m[1], 10); i++) j[i] = 1;
  var re = /(\d+)(?:\s*(?:a|ou)\s*\d+)?\s*jours?( apres la fin du traitement)?/g;
  while ((m = re.exec(x))) { if (x.slice(Math.max(0, m.index - 9), m.index).indexOf("pendant") >= 0) continue; j[+m[1] + (m[2] ? (Number(duree) || 0) : 0)] = 1; }
  if (/semaine/.test(x)) j[7] = 1;
  if (/chaque jour/.test(x) && !/pendant/.test(x)) j[1] = j[2] = j[3] = 1;
  if (/demain|\d+\s*h\b|heure|traite|repas|matin|soir|passage|24 h|tout de suite/.test(x)) j[1] = 1;
  for (var k in j) if (+k > 0 && +k <= 60) l.push(+k);
  return l.sort(function (a, b) { return a - b; });
}
/* la base servie : seulement les champs connus ; rien d'autre ne passe. consigne = phrase qui remplace un traitement */
function masqueBase_(b, consigne, duree) {
  if (!b || b.masque) return b;
  var noms = masqueNoms_(b), libre = function (x) { return typeof x === "string" && !masqueChiffree_(noms, x) ? x : ""; };
  var lignes = function (l) { return [].concat(l || []).map(libre).filter(function (x) { return x !== ""; }); };
  var titre = function (x, secours) { return masqueProduit_(noms, x) || /\b(?:dos(?:e|es|age)|delais?|veines?)\b|\d\s*(?:ml|mg|cc|ui|l)\b/.test(masqueNorm_(x)) ? secours : x; };
  var prendre = function (o, cles) { var r = {}; cles.forEach(function (k) { if (o && o[k] !== undefined) r[k] = o[k]; }); return r; };
  var question = function (q) {
    var r = prendre(q, ["cle", "commune", "texte", "type", "options", "unite", "auto", "materiel", "info", "si", "actif_si", "valeur_si_inactif", "obligatoire"]);
    if (r.texte !== undefined) r.texte = titre(r.texte, r.texte ? "Question " + (r.cle || "") : r.texte);
    var examen = q.type === "nombre" || !!q.materiel || MASQUE_EXAMENS.indexOf(q.cle) >= 0;
    if (q.aide) r.aide = examen ? (MASQUE_SOIN.test(masqueMots_(q.aide)) || masqueProduit_(noms, q.aide) ? "" : q.aide) : libre(q.aide);
    return r;
  };
  var recursif = function (o) {                                           // réglages de la ferme : jamais une phrase de soin
    if (Array.isArray(o)) return o.map(recursif);
    if (o && typeof o === "object") { var r = {}; for (var k in o) r[k] = recursif(o[k]); return r; }
    return typeof o === "string" ? titre(o, "") : o;
  };
  var niveaux = {}, communes = {}, soins = {}, k;
  for (k in b.niveaux || {}) {
    niveaux[k] = prendre(b.niveaux[k], ["nom", "message_auto"]);
    ["appel", "texte", "recontrole"].forEach(function (c) { niveaux[k][c] = libre(b.niveaux[k][c]); });
  }
  for (k in b.questions_communes || {}) communes[k] = question(b.questions_communes[k]);
  for (k in b.soins_simples || {}) {
    var s = b.soins_simples[k], reserve = Array.isArray(s.autorises) || !!s.autorises_reglage, cache = !!(s.produit || s.dose || masqueChiffree_(noms, s.nom));
    soins[k] = prendre(s, ["autorises", "autorises_reglage"]);
    soins[k].nom = cache && (!reserve || masqueChiffree_(noms, s.nom)) ? consigne : s.nom;
    soins[k].texte = libre(s.texte); soins[k].statut = libre(s.statut); if (s.reserve) soins[k].reserve = libre(s.reserve);
    if (cache) soins[k].masque = true;
  }
  var fiche = function (p) {
    var r = prendre(p, ["id", "type", "population", "statut", "suivi_jours"]);
    r.titre = titre(p.titre, "Fiche " + p.id); r.validation = prendre(p.validation, ["statut", "par", "date"]); r.masque = true;
    r.sections = [{ titre: "Traitement", lignes: [consigne] }];
    return r;
  };
  var chemin = function (c) {
    var r = prendre(c, ["id", "si", "niveau", "renvoi", "pathologies", "soins", "suivi_jours"]), t = c.traitement, avant = [].concat(c.consigne || []);
    r.quand = titre(c.quand, ""); r.appel = libre(c.appel); r.recontrole = libre(c.recontrole); r.consigne = lignes(avant);
    if (r.consigne.length < avant.length) r.consigne.push(consigne);
    if (t) { r.traitement = prendre(t, ["type", "ref", "etapes", "mode"]); r.traitement.texte = t.type === "protocole_valide" ? consigne : libre(t.texte) || (t.texte ? consigne : ""); }
    if (c.variantes) r.variantes = c.variantes.map(function (v) { var x = prendre(v, ["id", "statut", "active", "a_valider_par"]); x.titre = libre(v.titre); x.consigne = lignes(v.consigne); return x; });
    /* la phrase part, les jours de contrôle restent : « mieux, pareil, pire » est toujours rappelé aux mêmes dates */
    if (!(c.suivi_jours && c.suivi_jours.length)) {
      var j = masqueJours_(c.recontrole, duree); if (!j.length && c.niveau !== "vert") j = masqueJours_(((b.niveaux || {})[c.niveau] || {}).recontrole, duree);
      if (j.length) { r.suivi_jours = j; r.suivi_lu = true; }
    }
    return r;
  };
  return { masque: true, meta: b.meta, niveaux: niveaux, questions_communes: communes, soins_simples: soins,
    boutons: (b.boutons || []).map(function (x) { return prendre(x, ["id", "titre", "signes", "veau", "ajout"]); }),
    signes: (b.signes || []).map(function (x) { var r = prendre(x, ["id", "nom", "population"]); r.a_savoir = lignes(x.a_savoir); r.questions = (x.questions || []).map(question); r.chemins = (x.chemins || []).map(chemin); return r; }),
    protocoles_valides: (b.protocoles_valides || []).map(fiche), protocoles_pr: (b.protocoles_pr || []).map(fiche),
    pharmacie: {}, pathologies: b.pathologies, reglages: recursif(b.reglages || {}), stock_ferme: [] };
}
/* MASQUE:FIN */

/* ---------- sante.base : la base santé, allégée pour le téléphone ---------- */
function mod_sante_base_(u, p) {
  var f = DriveApp.getFileById(santePropriete_("SANTE_BASE_FICHIER", true));
  var version = String(f.getLastUpdated().getTime()) + (SANTE_MASQUER_ANCIENNE ? SANTE_VERSION_MASQUE : "");
  if (p && p.version && String(p.version) === version) return { inchange: true, version: version };
  var b = JSON.parse(f.getBlob().getDataAsString("UTF-8"));
  try { CacheService.getScriptCache().put("sante_exclus", JSON.stringify(((b.reglages || {}).acces || {}).exclus || []), 21600); } catch (e) { /* cache plein */ }
  if (santeExclu_(u, b)) throw new Error("Le module santé n'est pas ouvert pour toi. Une vache malade : appelle Kevin.");
  var noms = {};
  var path = b.pathologies_v15 || {};
  for (var k in path) noms[k] = typeof path[k] === "string" ? path[k] : (path[k] && (path[k].nom || path[k].titre)) || "";
  var out = {
    meta: { nom: (b.meta || {}).nom, version: (b.meta || {}).version, date: (b.meta || {}).date, statut: (b.meta || {}).statut, moteur: (b.meta || {}).moteur },
    niveaux: b.niveaux, boutons: b.boutons, signes: b.signes, questions_communes: b.questions_communes,
    soins_simples: b.soins_simples, protocoles_valides: b.protocoles_valides, protocoles_pr: b.protocoles_pr,
    pharmacie: b.pharmacie, pathologies: noms,
    /* v3 : choix de la ferme (réponses de Kevin du 06/12/2026) lus par le module, et produits de soin en stock */
    reglages: b.reglages || {}, stock_ferme: b.stock_ferme || []
  };
  if (!SANTE_MASQUER_ANCIENNE) return { base: santeNettoyer_(out), version: version };
  var reg = function (c, d) { return typeof reglageApi_ === "function" ? reglageApi_(c, d) || d : d; };
  var qui = String(reg("sante.valideurs", "Xavier")).split(/\s*[;,]\s*/)[0] || "Kevin";
  return { base: masqueBase_(santeNettoyer_(out), "Pour le traitement : passe par Diagnostic (cartes validées) ou appelle " + qui + ".", Number(reg("sante.suivi.duree_traitement_j", 3)) || 0), version: version, masque: true };
}
/* SA3 : prénoms sans accès à la santé (réglage sante.acces.exclus de Kevin, sinon reglages.acces.exclus de la base).
   Le cache de la version n'est pas un contournement : sans base reçue une première fois, le téléphone n'a rien. */
function santeExclu_(u, b) {
  if (santeEstKevin_(u)) return false;
  var r = typeof reglageApi_ === "function" ? String(reglageApi_("sante.acces.exclus", "") || "") : "";
  var l = r ? r.split(/\s*[;,]\s*/) : b ? ((b.reglages || {}).acces || {}).exclus || [] : santeExclusCache_();
  var n = function (x) { return String(x || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); };
  return l.map(n).indexOf(n(u && u.prenom)) >= 0;
}
function santeExclusCache_() { try { return JSON.parse(CacheService.getScriptCache().get("sante_exclus") || "[]") || []; } catch (e) { return []; } }
/* retire les champs inutiles au téléphone et toute phrase qui parlerait d'argent */
function santeNettoyer_(o) {
  var RETIRER = { references_v15: 1, variable_v15: 1, retenu_regle: 1, facteurs_source: 1, remarques_veto: 1, contre_indications: 1, sources: 1 };
  if (Array.isArray(o)) return o.map(santeNettoyer_).filter(function (x) { return x !== ""; });
  if (o && typeof o === "object") {
    var r = {};
    for (var k in o) if (!RETIRER[k]) r[k] = santeNettoyer_(o[k]);
    return r;
  }
  if (typeof o === "string" && SANTE_PRIX.test(o)) return "";
  return o;
}

/* ---------- sante.choix : onglet Choix_traitements du plus récent « Partie Kevin – vN » ---------- */
function mod_sante_choix_(u, p) {
  if (SANTE_MASQUER_ANCIENNE) return { source: "", lignes: [], masque: true };   // F6 : demandé seulement par de vieux téléphones ; plus aucun produit
  var kevin = santeEstKevin_(u), cache = CacheService.getScriptCache(), cc = "sante_choix_" + (kevin ? "k" : "s");
  var c = cache.get(cc);
  if (c) return JSON.parse(c);
  var parApi = santeChoixParApiPK_();   // v0.5 : API Partie Kevin (jeton de la base ferme), si elle est réglée
  if (parApi) { cache.put(cc, JSON.stringify(parApi), 600); return parApi; }
  var dossier = DriveApp.getFolderById(santePropriete_("SANTE_PK_DOSSIER", true));
  var it = dossier.getFilesByType(MimeType.GOOGLE_SHEETS), meilleur = null, vMax = -1, dMax = 0;
  while (it.hasNext()) {
    var f = it.next(), m = String(f.getName()).match(/^Partie Kevin\s*[–—-]\s*v(\d+)\s*$/i);
    if (!m) continue;
    var v = Number(m[1]), d = f.getLastUpdated().getTime();
    if (v > vMax || (v === vMax && d > dMax)) { meilleur = f; vMax = v; dMax = d; }
  }
  if (!meilleur) throw new Error("Aucun classeur « Partie Kevin – vN » dans le dossier réglé.");
  var sh = SpreadsheetApp.openById(meilleur.getId()).getSheetByName("Choix_traitements");   // UNIQUEMENT cet onglet
  if (!sh) throw new Error("Onglet Choix_traitements absent de « " + meilleur.getName() + " ».");
  var t = sh.getDataRange().getDisplayValues();
  var h = (t[0] || []).map(function (x) { return String(x).trim().toLowerCase(); }), col = {};
  SANTE_COLONNES_CHOIX.forEach(function (n) { col[n] = h.indexOf(n); });
  if (col.protocole < 0 || col.valide_veto < 0) throw new Error("Colonnes protocole / valide_veto introuvables dans Choix_traitements.");
  var lignes = [];
  for (var i = 1; i < t.length; i++) {
    var r = {};
    SANTE_COLONNES_CHOIX.forEach(function (n) { r[n] = col[n] >= 0 ? santeTexte_(t[i][col[n]], 400).trim() : ""; });
    if (!r.protocole) continue;
    var oui = r.valide_veto.toLowerCase() === "oui";
    if (!kevin && !oui) continue;                                      // salariés : seulement ce que le vétérinaire a validé
    if (!kevin || SANTE_PRIX.test(r.raison_sans_montant) && /\d/.test(r.raison_sans_montant)) r.raison_sans_montant = kevin ? "(raison retirée : chiffre d'achat)" : "";
    ["produit_retenu", "produit_secours", "etape"].forEach(function (n) { if (SANTE_PRIX.test(r[n])) r[n] = ""; });
    lignes.push(r);
  }
  var out = { source: meilleur.getName(), lignes: lignes };
  cache.put(cc, JSON.stringify(out), 600);
  return out;
}

/* Choix_traitements par l'API Partie Kevin (docs/kevin.md : jeton « ferme » = lignes valide_veto = oui, 7 colonnes, aucun montant).
   null si PK_API_URL / PK_JETON_FERME ne sont pas réglés ou si l'API ne répond pas : on lit alors le classeur (SANTE_PK_DOSSIER). */
function santeChoixParApiPK_() {
  var url = santePropriete_("PK_API_URL", false), jeton = santePropriete_("PK_JETON_FERME", false);
  if (!url || !jeton) return null;
  try {
    var r = UrlFetchApp.fetch(url, { method: "post", contentType: "text/plain", payload: JSON.stringify({ action: "choix_traitements", jeton: jeton }),
      muteHttpExceptions: true, followRedirects: true });
    var j = JSON.parse(r.getContentText());
    if (!j || !j.ok || !j.lignes) return null;
    var lignes = j.lignes.filter(function (x) { return String(x.valide_veto || "").toLowerCase() === "oui"; }).map(function (x) {
      var o = {};
      SANTE_COLONNES_CHOIX.forEach(function (n) { o[n] = santeTexte_(x[n], 400).trim(); if (SANTE_PRIX.test(o[n])) o[n] = ""; });
      return o;
    });
    return { source: j.sheet_lu || "Partie Kevin (API)", lignes: lignes };
  } catch (e) { return null; }
}

/* ---------- sante.animal : ce qu'on sait de l'animal (liste santé de 5 h 30, fichier des animaux si réglé) ---------- */
function mod_sante_animal_(u, p) {
  var n = String((p && p.numero) || "").replace(/\s/g, "");
  if (!n) return { trouve: false };
  var a = null;
  var idA = santePropriete_("SANTE_ANIMAUX_FICHIER", false);
  if (idA) {
    try {
      var L = JSON.parse(DriveApp.getFileById(idA).getBlob().getDataAsString("UTF-8"));
      (L.animaux || L || []).forEach(function (x) { if (String(x.numero).replace(/\s/g, "") === n || String(x.numero).slice(-4) === n) a = a || x; });
    } catch (e) { /* fichier absent ou illisible : on continue avec la liste santé */ }
  }
  if (!a && typeof santeListeFichier_ === "function" && santeListeFichier_()) {
    try {
      var V = JSON.parse(DriveApp.getFileById(santeListeFichier_()).getBlob().getDataAsString("UTF-8"));
      (V.vaches || []).forEach(function (v) {
        if (String(v.numero) === n) a = { numero: v.numero, nom: v.nom || "", categorie: "vache", lactation: v.lactation, jours: v.jours_lactation, robot: v.robot || "",
          gestante: /gestante|pleine/i.test((v.reproduction || {}).etat || "") ? "oui" : "" };
      });
    } catch (e2) { /* liste santé illisible */ }
  }
  if (!a) return { trouve: false };
  return { trouve: true, animal: { numero: String(a.numero), nom: santeTexte_(a.nom, 40), categorie: a.categorie || "", lactation: a.lactation,
    jours: a.jours, age_jours: a.age_jours, gestante: a.gestante || "", robot: a.robot || "", lot: a.lot || "" } };
}

/* ---------- sante.passage : une ligne par passage (et par correction) ---------- */
function mod_sante_passage_(u, p) {
  if (!p || !p.id) throw new Error("Passage santé sans identifiant.");
  var tz = santeTz_(), now = new Date(), photos = p.photos || [], rep = p.reponses || {};
  var lisible = function (o) { var l = []; for (var k in o) l.push(k + " = " + (Array.isArray(o[k]) ? o[k].join(" + ") : o[k])); return l.join(" ; "); };
  var heureTel = p.heure_locale ? Utilities.formatDate(new Date(p.heure_locale), tz, "dd/MM/yyyy HH:mm") : "";
  var ligne = [now, Utilities.formatDate(now, tz, "dd/MM/yyyy"), heureTel, u.prenom, santeTexte_(p.id, 40), Number(p.revision) || 1,
    santeTexte_(p.animal, 20), santeTexte_(p.nom, 40), santeTexte_(p.categorie, 20), santeTexte_(p.signes, 100), santeTexte_(p.signe_noms, 300),
    santeTexte_(p.chemin, 20), santeTexte_(p.quand, 200), santeTexte_(p.niveau, 10), santeTexte_(p.urgence, 30),
    santeTexte_(lisible(rep), 3000), santeTexte_(lisible(p.sources || {}), 1000), santeTexte_((p.pas_mesure || []).join(", "), 200),
    photos.filter(function (x) { return x.photo; }).map(function (x) { return x.cle; }).join(", "),
    photos.filter(function (x) { return x.raison; }).map(function (x) { return x.cle + " : " + santeTexte_(x.raison, 120); }).join(" ; "),
    photos.filter(function (x) { return x.exemple; }).map(function (x) { return x.cle + " : " + x.exemple; }).join(" ; "),
    photos.filter(function (x) { return x.chiffre_lu; }).map(function (x) { return x.cle + " : " + x.chiffre_lu + (x.confirme ? " (vérifié)" : " (pas vérifié)"); }).join(" ; "),
    santeTexte_(p.consigne, 3000), santeTexte_(p.traitement, 500), santeTexte_(p.message, 30), santeTexte_(p.base_version, 40),
    santeTexte_(JSON.stringify({ reponses: rep, photos: photos }), 20000)];
  ongletApi_(SANTE_ONGLET_PASSAGES, SANTE_ENTETES_PASSAGES).appendRow(ligne.map(caseApi_));
  journalApi_(u, "santé", p.animal + " : " + p.signe_noms + " → " + p.niveau + (p.message ? " (message " + p.message + ")" : ""));
  return { enregistre: true, id: p.id };
}

/* ---------- sante.photo : photo dans Drive (jamais sur GitHub), lien dans Sante_photos ---------- */
function mod_sante_photo_(u, p) {
  var b64 = String((p && p.base64) || "").replace(/^data:[^,]*,/, "");
  if (!b64) throw new Error("Photo vide.");
  if (b64.length > 8 * 1024 * 1024) throw new Error("Photo trop lourde.");
  var tz = santeTz_(), now = new Date();
  var type = /^image\/(jpeg|png|webp)$/.test(String(p.type)) ? String(p.type) : "image/jpeg";
  var nom = Utilities.formatDate(now, tz, "yyyy-MM-dd_HHmm") + "_" + String(p.animal || "x").replace(/[^\w-]/g, "") + "_" +
    String(p.cle || "photo").replace(/[^\w-]/g, "") + "_" + String(p.id || "").replace(/[^\w-]/g, "") + (type === "image/png" ? ".png" : ".jpg");
  var f = santeDossierPhotos_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), type, nom));
  santeOnglet_(SANTE_ONGLET_PHOTOS, SANTE_ENTETES_PHOTOS)
    .appendRow([now, santeTexte_(p.id, 40), u.prenom, santeTexte_(p.animal, 20), santeTexte_(p.cle, 30), santeTexte_(p.exemple, 60), nom, santeUrl_(f), f.getId()].map(caseApi_));
  if (p.proposer) santeProposer_(u, { id_soin: p.id, etape: p.cle, animal: p.animal, categorie: p.proposer, fichier: f.getId() });
  return { enregistre: true, fichier: nom };
}
function santeDossierPhotos_() {
  var id = santePropriete_("SANTE_PHOTOS_DOSSIER", false);
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName("Arvorik – photos santé");
  if (it.hasNext()) return it.next();
  var d = DriveApp.createFolder("Arvorik – photos santé");
  PropertiesService.getScriptProperties().setProperty("SANTE_PHOTOS_DOSSIER", d.getId());
  return d;
}

/* ---------- sante.suivi : appels, « c'est fait », « Kevin a répondu » ---------- */
function mod_sante_suivi_(u, p) {
  p = p || {};
  if (!p.evenement && !p._ecriture && typeof santeSuiviAction_ === "function") return santeSuiviAction_(u, p);   // APPLI-18 : lecture du suivi par Horizon
  var tz = santeTz_();
  ongletApi_(SANTE_ONGLET_SUIVI, ["Horodatage", "Heure (téléphone)", "Prénom", "Id passage", "Animal", "Événement"])
    .appendRow([new Date(), p.heure_locale ? Utilities.formatDate(new Date(p.heure_locale), tz, "dd/MM/yyyy HH:mm") : "", u.prenom,
      santeTexte_(p.id, 40), santeTexte_(p.animal, 20), santeTexte_(p.evenement, 120)].map(caseApi_));
  return { enregistre: true };
}

/* ---------- sante.jour : passages du jour (Kevin : tous ; salarié : les siens) ---------- */
function mod_sante_jour_(u, p) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(SANTE_ONGLET_PASSAGES), tz = santeTz_();
  if (!sh || sh.getLastRow() < 2) return { passages: [] };
  var n = Math.min(sh.getLastRow() - 1, 400), d = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy");
  var t = sh.getRange(sh.getLastRow() - n + 1, 1, n, SANTE_ENTETES_PASSAGES.length).getValues();
  var liens = Object.create(null), ph = ss.getSheetByName(SANTE_ONGLET_PHOTOS);
  if (ph && ph.getLastRow() > 1 && santeEstKevin_(u)) {
    var m = Math.min(ph.getLastRow() - 1, 600);
    ph.getRange(ph.getLastRow() - m + 1, 1, m, 8).getValues().forEach(function (r) { (liens[r[1]] = liens[r[1]] || []).push(r[7]); });
  }
  var vus = Object.create(null), out = [];
  for (var i = t.length - 1; i >= 0; i--) {
    var r = t[i];
    if (String(r[1]) !== d && !(r[1] instanceof Date && Utilities.formatDate(r[1], tz, "dd/MM/yyyy") === d)) continue;
    if (!santeEstKevin_(u) && r[3] !== u.prenom) continue;
    if (vus[r[4]]) continue;                                   // dernière révision seulement
    vus[r[4]] = true;
    out.push({ heure: Utilities.formatDate(r[0], tz, "HH:mm"), prenom: r[3], id: r[4], animal: r[6], signe: r[10], chemin: r[12], niveau: r[13],
      photos: String(r[18] || "").split(",").filter(function (x) { return x.trim(); }).length,
      sansPhoto: String(r[19] || "").split(" ; ").filter(function (x) { return x.trim(); }), liens: liens[r[4]] || [] });
  }
  return { passages: out };
}

/* Rôles par défaut (mêmes que modules/sante.js) : le socle (Api.gs) les applique ; une case cochée par Kevin passe avant. */
function mod_sante_roles_() { return ["salarie", "kevin"]; }

/* =====================================================================
   v0.5 (demande de Kevin du 06/12/2026, 19 h 30) : soin guidé suivi dans le temps.
   - Sante_soins : un soin = une ligne (mise à jour sur place : « C'est saisi dans Horizon », vérification, contrôles, décision).
   - Sante_controles : « Mieux / Pareil / Pire » + photo aux jours fixés par la fiche ; « Pire » = message aux valideurs (Xavier).
   - Horizon_traitements : lignes relues dans l'export Horizon « Traitements saisis » (CSV déposé chaque jour dans Drive,
     lecture seule, en-têtes lus de façon tolérante). Le lendemain : chaque soin avec médicament est cherché ; s'il manque,
     message aux valideurs. Ces lignes servent aussi au décompte de la pharmacie (Pharmacie.gs).
   - Efficacité des protocoles (cas, « mieux » au 1er contrôle, pire, rechutes) et rapport mensuel pour le vétérinaire (onglet + CSV).
   - Photos d'une même vache dans le temps ; photos proposées pour la galerie de référence, validées par les valideurs.
   - Alertes pour « Ma journée » (mod_sante_alertes_).
   Droits : salariés = soins guidés, contrôles, observations ; valideurs (réglage sante.valideurs, par défaut Xavier) =
   décident et valident ; Kevin = tout. Aucun prix ici (les coûts restent dans la Partie Kevin).
   ===================================================================== */
var SANTE_ONGLET_SOINS = "Sante_soins";
var SANTE_ENTETES_SOINS = ["Id soin", "Créé le", "Date", "Prénom", "Animal", "Catégorie", "Problème", "Signes", "Hypothèse", "Niveau",
  "Fiche", "Étapes", "Produits proposés", "Produit donné", "Dose", "Délai lait", "Contrôles prévus", "Saisi dans Horizon", "Saisi le",
  "Vérif. Horizon", "Vérifié le", "Statut", "Décision", "Décidé par", "Mis à jour", "Données (JSON)"];
var SANTE_ONGLET_CONTROLES = "Sante_controles";
var SANTE_ENTETES_CONTROLES = ["Horodatage", "Id contrôle", "Id soin", "Animal", "Jour (J)", "Prévu le", "Fait le", "État", "Prénom", "Photo (id fichier)", "Raison sans photo", "Remarque", "Proposée pour la galerie"];
var SANTE_ONGLET_PROPOSITIONS = "Sante_propositions";
var SANTE_ENTETES_PROPOSITIONS = ["Id", "Horodatage", "Prénom", "Animal", "Id soin", "Étape", "Catégorie", "Fichier", "Statut", "Décidé par", "Décidé le", "Remarque"];
var SANTE_ONGLET_RAPPORT = "Sante_rapport_mensuel";
var SANTE_ENTETES_RAPPORT = ["Mois", "Version", "Généré le", "Par", "Protocole", "Titre", "Détail (étape, produit)", "Cas", "Contrôlés",
  "Mieux au 1er contrôle", "% mieux", "Pareil au 1er contrôle", "Pire (au moins une fois)", "Rechutes", "Sans contrôle", "Remarque"];
var SANTE_ONGLET_HORIZON = "Horizon_traitements";
var SANTE_ENTETES_HORIZON = ["Réf", "Date", "Heure", "Animal", "Maladie", "Produit", "Dose", "Délai lait", "Fichier", "Relu le"];
var SANTE_HORIZON_DOSSIER_NOM = "Horizon – Traitements saisis";
var SANTE_VALIDEURS_DEFAUT = "Xavier";   // réglage sante.valideurs (Kevin le change dans Administration › Réglages)

/* ---------- outils v0.5 (purs : testés dans node, tests/sante_gs_test.js) ---------- */
function santeNorm_(x) {
  return String(x === null || x === undefined ? "" : x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/n°|nº/g, "n ").replace(/[^a-z0-9]+/g, " ").trim();
}
function santeDeux_(n) { return (n < 10 ? "0" : "") + n; }
/* date → « AAAA-MM-JJ » (Date, « 06/12/2026 », « 06/12/26 14:30 », « 2026-12-06T… ») ; "" si illisible */
function santeJour_(v, tz) {
  if (v instanceof Date || (v && typeof v.getFullYear === "function")) {
    if (isNaN(v.getTime())) return "";
    return tz && typeof Utilities !== "undefined" ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : v.getFullYear() + "-" + santeDeux_(v.getMonth() + 1) + "-" + santeDeux_(v.getDate());
  }
  var s = String(v || "").trim().replace(/^'/, ""), m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return m[1] + "-" + santeDeux_(+m[2]) + "-" + santeDeux_(+m[3]);
  if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s))) {
    var a = +m[3]; if (a < 100) a += 2000;
    if (+m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return "";
    return a + "-" + santeDeux_(+m[2]) + "-" + santeDeux_(+m[1]);
  }
  return "";
}
function santeHeure_(v) { var m = /(\d{1,2})[:h](\d{2})/.exec(String(v || "")); return m ? santeDeux_(+m[1]) + ":" + m[2] : ""; }
function santeAjouterJours_(iso, n) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); if (!m) return "";
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + Number(n || 0)));
  return d.getUTCFullYear() + "-" + santeDeux_(d.getUTCMonth() + 1) + "-" + santeDeux_(d.getUTCDate());
}
function santeEcartJours_(a, b) {   // b − a en jours (dates « AAAA-MM-JJ »)
  var x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(a || "")), y = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(b || ""));
  if (!x || !y) return null;
  return Math.round((Date.UTC(+y[1], +y[2] - 1, +y[3]) - Date.UTC(+x[1], +x[2] - 1, +x[3])) / 864e5);
}
/* numéro d'animal : chiffres seulement ; un numéro national (8 chiffres et plus) est comparé par ses 4 derniers chiffres */
function santeNumAnimal_(x) { return String(x === null || x === undefined ? "" : x).replace(/[^0-9]/g, "").replace(/^0+(?=\d{4})/, ""); }
function santeMemeAnimal_(a, b) {
  var x = santeNumAnimal_(a), y = santeNumAnimal_(b);
  if (!x || !y) return false;
  if (x === y) return true;
  var court = x.length <= y.length ? x : y, long = x.length <= y.length ? y : x;
  return court.length >= 4 && long.length >= 8 && long.slice(-court.length) === court;
}
/* même produit : noms normalisés égaux, ou l'un commence par l'autre (« Mastijet » / « MASTIJET FORTE ») */
function santeMemeProduit_(a, b) {
  var x = santeNorm_(a).replace(/ /g, ""), y = santeNorm_(b).replace(/ /g, "");
  if (!x || !y) return false;
  if (x === y) return true;
  var c = x.length <= y.length ? x : y, l = x.length <= y.length ? y : x;
  return c.length >= 4 && l.indexOf(c) === 0;
}
function santeCsvTable_(texte) {
  var t = String(texte || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  var tete = t.split("\n").slice(0, 20).join("\n"), compte = function (c) { return tete.split(c).length; };
  var sep = [";", "\t", ","].sort(function (a, b) { return compte(b) - compte(a); })[0];
  var out = [], ligne = [], champ = "", q = false;
  for (var i = 0; i < t.length; i++) {
    var c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { champ += '"'; i++; } else q = false; } else champ += c; }
    else if (c === '"' && champ === "") q = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n") { ligne.push(champ); out.push(ligne); ligne = []; champ = ""; }
    else champ += c;
  }
  if (champ !== "" || ligne.length) { ligne.push(champ); out.push(ligne); }
  return out.filter(function (l) { return l.join("").trim() !== ""; });
}
/* ---------- en-têtes de l'export « Traitements saisis » : lecture tolérante ----------
   Les noms exacts d'Horizon ne sont pas connus d'avance : chaque colonne reçoit une note par champ, la meilleure gagne.
   date | vache | maladie | produit | dose | delai (délai d'attente lait) ; « heure » si une colonne la donne à part. */
function santeNoteColonne_(champ, h) {
  var a = " " + santeNorm_(h) + " ", has = function (r) { return r.test(a); };
  switch (champ) {
    case "delai":
      if (has(/ viande /)) return 0;
      if ((has(/ (delai|attente) /) && has(/ lait /)) || has(/ fin (d )?attente /)) return 6;
      if (has(/ (delai|attente) /)) return 4;
      return 0;
    case "date":
      if (has(/ (attente|naissance|velage|fin|delai|expiration|peremption) /)) return 0;
      if (a === " date " || has(/ date (du |de |d )?(application|traitement|soin|saisie|administration) /)) return 6;
      if (has(/ (plan|debut) /)) return 1;
      if (has(/ date /)) return 4;
      if (has(/ debut /)) return 2;
      if (a === " jour ") return 2;
      return 0;
    case "heure": return has(/ heure /) && !has(/ date /) ? 5 : 0;
    case "vache":
      if (has(/ nom /) && !has(/ (n|no|num|numero) /)) return 0;
      if (has(/ (vache|animal|bovin) /) && has(/ (n|no|num|numero|id|identifiant) /)) return 6;
      if (has(/ (n|no|num|numero) (de )?travail /) || has(/ travail /)) return 6;
      if (has(/ (vache|animal|bovin) /)) return 5;
      if (a === " n " || a === " no " || a === " numero " || a === " num ") return 4;
      if (has(/ (boucle|national|identifiant|ipe) /)) return 2;
      return 0;
    case "maladie":
      if (has(/ (maladie|diagnostic|pathologie|affection) /)) return 6;
      if (has(/ (motif|raison|indication|probleme) /)) return 4;
      if (a === " traitement " || a === " type de traitement " || a === " type " || has(/ evenement /)) return 2;
      return 0;
    case "produit":
      if (has(/ (categorie|famille|classe|type) /)) return 0;            // « Catégorie de produit » n'est pas le produit
      if (has(/ (produit|medicament|specialite|medication) /) && !has(/ (dose|quantite|delai) /)) return 6;
      if (has(/ (article|nom commercial|spec) /)) return 3;
      return 0;
    case "dose":
      if (has(/ (dose|dosage|posologie|quantite|qte|volume) /)) return 6;
      return 0;
    case "unite": return has(/ unite /) && !has(/ (dose|delai) /) ? 6 : 0;
    case "faite": return has(/ (application|traitement) faite? /) || a === " fait " || has(/ realise /) ? 6 : 0;
  }
  return 0;
}
function santeColonnesHorizon_(entetes) {
  var champs = ["delai", "date", "heure", "vache", "maladie", "produit", "dose", "unite", "faite"], notes = [];
  (entetes || []).forEach(function (h, i) { champs.forEach(function (c) { var n = santeNoteColonne_(c, h); if (n > 0) notes.push([n, c, i]); }); });
  notes.sort(function (x, y) { return y[0] - x[0] || x[2] - y[2]; });
  var col = {}, prises = {};
  notes.forEach(function (x) { if (col[x[1]] === undefined && !prises[x[2]]) { col[x[1]] = x[2]; prises[x[2]] = true; } });
  return col;
}
/* table (CSV lu ou feuille) → lignes de traitement ; la ligne d'en-tête est cherchée dans les 10 premières lignes */
function santeLireTraitements_(table, fichier) {
  var t = table || [], k = -1, col = {}, essentiels = ["date", "vache", "produit"];
  for (var i = 0; i < Math.min(t.length, 10); i++) {
    var c = santeColonnesHorizon_(t[i]), n = essentiels.filter(function (x) { return c[x] !== undefined; }).length;
    if (n >= 2 && (k < 0 || n > essentiels.filter(function (x) { return col[x] !== undefined; }).length)) { k = i; col = c; }
    if (n === 3) break;
  }
  var manquantes = ["date", "vache", "maladie", "produit", "dose", "delai"].filter(function (x) { return col[x] === undefined; });
  if (k < 0 || col.date === undefined || col.vache === undefined) k = -1;
  if (k < 0) return { lignes: [], colonnes: {}, manquantes: manquantes, entetes: (t[0] || []).map(String), erreur: "En-têtes non reconnus (date, n° vache, produit…)." };
  var val = function (r, c) { return col[c] === undefined ? "" : String(r[col[c]] === null || r[col[c]] === undefined ? "" : (r[col[c]] instanceof Date ? santeJour_(r[col[c]]) : r[col[c]])).trim(); };
  var lignes = [], planifiees = 0;
  for (var j = k + 1; j < t.length; j++) {
    var r = t[j] || [], brutDate = col.date !== undefined ? r[col.date] : "";
    var d = santeJour_(brutDate), vache = val(r, "vache");
    if (!d || !santeNumAnimal_(vache)) continue;                           // ligne de total, ligne vide, titre…
    /* export réel : « Application faite (x) » = x ou vide (application planifiée, pas encore faite) : seules les faites comptent */
    if (col.faite !== undefined && !/^\s*(x|oui|1|vrai|true)\s*$/i.test(val(r, "faite"))) { planifiees++; continue; }
    var dose = val(r, "dose"), unite = val(r, "unite");
    if (/^\d+\.\d+$/.test(dose)) dose = String(Number(dose)).replace(".", ",");   // « 5.00 » → « 5 », « 2.50 » → « 2,5 »
    lignes.push({ date: d, heure: val(r, "heure") ? santeHeure_(val(r, "heure")) : (brutDate instanceof Date ? "" : santeHeure_(String(brutDate).slice(8))),
      animal: santeNumAnimal_(vache), maladie: val(r, "maladie"), produit: val(r, "produit"), dose: unite && dose ? dose + " " + unite : dose,
      delai_lait: santeJour_(val(r, "delai")) ? "jusqu'au " + santeJour_(val(r, "delai")).split("-").reverse().join("/") : val(r, "delai"), fichier: fichier || "" });
  }
  var entetes = (t[k] || []).map(String), colonnes = {};
  Object.keys(col).forEach(function (x) { colonnes[x] = entetes[col[x]]; });
  var out = { lignes: lignes, colonnes: colonnes, manquantes: manquantes, entetes: entetes, planifiees: planifiees };
  if (col.produit === undefined) out.erreur = "Colonne « produit » introuvable dans l'export.";
  return out;
}
function santeLireTraitementsCsv_(texte, fichier) { return santeLireTraitements_(santeCsvTable_(texte), fichier); }
/* plusieurs exports (chacun couvre 7 jours, ils se recouvrent) → lignes uniques.
   Réf = date|heure|animal|produit|dose + n° d'ordre dans le fichier : deux piqûres identiques le même jour restent deux lignes,
   la même ligne vue dans deux exports n'en fait qu'une. */
function santeRefsFichier_(lignes) {
  var vus = {};
  return lignes.map(function (l) {
    var c = [l.date, l.heure, l.animal, santeNorm_(l.produit), santeNorm_(l.dose)].join("|");
    vus[c] = (vus[c] || 0) + 1;
    var o = {}; for (var k in l) o[k] = l[k]; o.ref = c + "#" + vus[c]; return o;
  });
}
function santeFusionnerExports_(listes) {
  var par = {}, ordre = [];
  (listes || []).forEach(function (l) { santeRefsFichier_(l || []).forEach(function (x) { if (!par[x.ref]) { par[x.ref] = x; ordre.push(x.ref); } }); });
  return ordre.map(function (r) { return par[r]; });
}
/* un soin (avec médicament) est-il dans les lignes Horizon ? même animal, date du soin −1 à +2 jours, même produit si connu */
function santeTrouverDansHorizon_(soin, lignes) {
  var prod = soin.produit_donne || "";
  return (lignes || []).filter(function (l) {
    var e = santeEcartJours_(soin.date, l.date);
    return e !== null && e >= -1 && e <= 2 && santeMemeAnimal_(soin.animal, l.animal) && (!prod || !l.produit || santeMemeProduit_(prod, l.produit));
  })[0] || null;
}
/* vérification du lendemain. Renvoie {vus, manquent, attente} ; « couvert » = dernier jour présent dans les exports relus. */
function santeVerifier_(soins, lignes, aujourdhui, couvertJusqua) {
  var out = { vus: [], manquent: [], attente: [] };
  (soins || []).forEach(function (s) {
    if (!s.produit_donne && s.saisi_horizon !== "oui") return;              // rien à saisir dans Horizon
    if (s.verif === "vu") return;
    var e = santeEcartJours_(s.date, aujourdhui);
    if (e === null || e < 1) return;                                        // vérifié le lendemain
    var l = santeTrouverDansHorizon_(s, lignes);
    if (l) out.vus.push({ soin: s, ligne: l });
    else if (couvertJusqua && santeEcartJours_(s.date, couvertJusqua) !== null && santeEcartJours_(s.date, couvertJusqua) >= 0) { if (s.verif !== "manque") out.manquent.push({ soin: s }); }
    else out.attente.push({ soin: s });
  });
  return out;
}
/* contrôles dus : chaque contrôle prévu (J, date) pas encore fait */
function santeControlesDus_(soins, controles, aujourdhui) {
  var faits = {};
  (controles || []).forEach(function (c) { faits[c.soin + "|" + c.j] = c; });
  var out = [];
  (soins || []).forEach(function (s) {
    if (/^(clos|gueri|guéri|annule|annulé)$/i.test(String(s.statut || ""))) return;
    (s.controles || []).forEach(function (c) {
      if (faits[s.id + "|" + c.j]) return;
      var e = santeEcartJours_(c.date, aujourdhui);
      if (e === null) return;
      out.push({ soin: s, j: c.j, date: c.date, retard: e, du: e >= 0 });
    });
  });
  out.sort(function (a, b) { return b.retard - a.retard || String(a.soin.animal).localeCompare(String(b.soin.animal)); });
  return out;
}
/* ---------- efficacité des protocoles ----------
   soins [{id, date, animal, fiche, fiche_titre, probleme, probleme_nom, etapes, produit_donne}], controles [{soin, j, etat}]
   opts {du, au, rechute_jours}. Rechute = nouveau soin du même animal pour la même fiche (ou le même problème sans fiche)
   dans les N jours qui suivent (compté sur le premier soin). */
function santeCleProtocole_(s) { return s.fiche ? String(s.fiche) : "Sans fiche · " + String(s.probleme || "?"); }
function santeEfficacite_(soins, controles, opts) {
  opts = opts || {};
  var N = Number(opts.rechute_jours) || 30, du = opts.du || "0000-00-00", au = opts.au || "9999-99-99";
  var parSoin = Object.create(null);
  (controles || []).forEach(function (c) { (parSoin[c.soin] = parSoin[c.soin] || []).push(c); });
  var tous = (soins || []).slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  var periode = tous.filter(function (s) { return s.date >= du && s.date <= au; });
  var groupes = Object.create(null), ordre = [];
  var ajouter = function (cle, titre, detail, s) {
    var g = groupes[cle];
    if (!g) { g = groupes[cle] = { protocole: cle.split("¦")[0], titre: titre, detail: detail, cas: 0, controles: 0, mieux: 0, pareil: 0, pire: 0, rechutes: 0, sans_controle: 0 }; ordre.push(cle); }
    var cs = (parSoin[s.id] || []).slice().sort(function (a, b) { return Number(a.j) - Number(b.j); });
    g.cas++;
    if (!cs.length) g.sans_controle++;
    else {
      g.controles++;
      if (cs[0].etat === "mieux") g.mieux++;
      if (cs[0].etat === "pareil") g.pareil++;
      if (cs.some(function (c) { return c.etat === "pire"; })) g.pire++;
    }
    var k = santeCleProtocole_(s);
    if (tous.some(function (x) { var e = santeEcartJours_(s.date, x.date); return x.id !== s.id && santeMemeAnimal_(x.animal, s.animal) && santeCleProtocole_(x) === k && e !== null && e > 0 && e <= N; })) g.rechutes++;
  };
  periode.forEach(function (s) {
    var cle = santeCleProtocole_(s), titre = s.fiche ? (s.fiche_titre || s.fiche) : (s.probleme_nom || s.probleme || "");
    ajouter(cle, titre, "", s);
    var det = [s.etapes ? "étape " + s.etapes : "", s.produit_donne || "sans médicament"].filter(String).join(" · ");
    ajouter(cle + "¦" + det, titre, det, s);
  });
  var lignes = ordre.map(function (k) { var g = groupes[k]; g.pct = g.controles ? Math.round(100 * g.mieux / g.controles) : null; return g; });
  var tri = function (a, b) { return a.protocole.localeCompare(b.protocole) || (a.detail ? 1 : 0) - (b.detail ? 1 : 0) || b.cas - a.cas; };
  lignes.sort(tri);
  return { du: du, au: au, rechute_jours: N, lignes: lignes, cas: periode.length };
}
function santeRapportCsv_(eff, mois, version) {
  var q = function (v) { var s = String(v === null || v === undefined ? "" : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var l = [["Rapport santé pour le vétérinaire", mois, "v" + version].join(";"),
    "Rechute = nouveau soin du même animal pour la même fiche dans les " + eff.rechute_jours + " jours (règle proposée, à valider par le vétérinaire)",
    ["Protocole", "Titre", "Détail (étape, produit)", "Cas", "Contrôlés", "Mieux au 1er contrôle", "% mieux", "Pareil au 1er contrôle", "Pire (au moins une fois)", "Rechutes", "Sans contrôle"].join(";")];
  eff.lignes.forEach(function (g) { l.push([g.protocole, g.titre, g.detail, g.cas, g.controles, g.mieux, g.pct === null ? "" : g.pct, g.pareil, g.pire, g.rechutes, g.sans_controle].map(q).join(";")); });
  return "﻿" + l.join("\r\n") + "\r\n";
}

/* ---------- droits v0.5 ---------- */
function santeValideurs_() {
  var r = typeof reglageApi_ === "function" ? String(reglageApi_("sante.valideurs", SANTE_VALIDEURS_DEFAUT) || "") : SANTE_VALIDEURS_DEFAUT;
  return r.split(/\s*[;,]\s*/).map(function (x) { return x.trim(); }).filter(String);
}
function santeValideur_(u) {
  if (santeEstKevin_(u)) return true;
  if (/^(chef|responsable)$/i.test(String((u && u.role) || ""))) return true;
  return santeValideurs_().map(santeNorm_).indexOf(santeNorm_(u && u.prenom)) >= 0;
}
function santeValideurSeul_(u) { if (!santeValideur_(u)) throw new Error("Réservé à " + santeValideurs_().concat(["Kevin"]).join(" ou ") + "."); }
/* message automatique aux valideurs (Xavier), Kevin en secours si le prénom n'est pas dans Personnes */
/* v0.6.1 : « de » = le prénom de la personne dont le geste envoie le message (contrôle « pire » ou « pas mieux », produit signalé) :
   « Messages » ne montre plus que les messages d'une personne et les alertes urgentes ; sans « de », le message reste automatique (caché). */
function santeMessageValideurs_(texte, lien, de) {
  var envoyes = [], auteur = String(de || "").trim() || "Appli santé";
  santeValideurs_().forEach(function (v) { try { messageApi_(auteur, v, texte, lien || "sante", "sante"); envoyes.push(v); } catch (e) { /* prénom inconnu */ } });
  if (!envoyes.length) { try { messageApi_(auteur, "kevin", texte, lien || "sante", "sante"); envoyes.push("kevin"); } catch (e2) { /* rien */ } }
  return envoyes;
}

/* ---------- onglets : création, en-têtes ajoutés si une version plus ancienne les a créés plus courts ---------- */
function santeOnglet_(nom, entetes) {
  var sh = ongletApi_(nom, entetes), n = sh.getLastColumn();
  if (n < entetes.length) {
    var h = sh.getRange(1, 1, 1, Math.max(n, 1)).getValues()[0];
    if (String(h[0] || "") === String(entetes[0])) sh.getRange(1, n + 1, 1, entetes.length - n).setValues([entetes.slice(n)]);
  }
  return sh;
}
function santeSansApostrophe_(v) { return String(v === null || v === undefined ? "" : v).replace(/^'/, ""); }
function santeUrl_(f) { try { return f.getUrl(); } catch (e) { return ""; } }
function santeIdFichier_(x) { var s = String(x || ""), m = /\/d\/([\w-]{20,})/.exec(s) || /[?&]id=([\w-]{20,})/.exec(s); return m ? m[1] : (/^[\w-]{20,}$/.test(s) ? s : ""); }

/* ---------- Sante_soins : lecture et mise à jour sur place ---------- */
function santeSoinsLire_(max) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_SOINS);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, max || 3000), d0 = sh.getLastRow() - n + 1, tz = santeTz_();
  var nc = SANTE_ENTETES_SOINS.length, t = sh.getRange(d0, 1, n, nc).getValues();
  return t.map(function (r, i) {
    var o = {};
    try { o = JSON.parse(String(r[nc - 1] || "{}")) || {}; } catch (e) { o = {}; }
    o.id = String(r[0] || o.id || ""); o.date = o.date || santeJour_(r[2], tz); o.prenom = o.prenom || String(r[3] || "");
    o.animal = o.animal || santeSansApostrophe_(r[4]); o._ligne = d0 + i;
    return o;
  }).filter(function (o) { return o.id; });
}
function santeSoinLigne_(o) {
  var ctl = (o.controles || []).map(function (c) { return "J" + c.j + " " + c.date; }).join(" ; ");
  var copie = {}; for (var k in o) if (k.charAt(0) !== "_") copie[k] = o[k];
  return [o.id, o.cree_le ? new Date(o.cree_le) : new Date(), "'" + o.date, o.prenom, "'" + santeTexte_(o.animal, 20), o.categorie || "", santeTexte_(o.probleme_nom || o.probleme, 120),
    santeTexte_(o.signes, 120), santeTexte_(o.hypothese, 200), o.niveau || "", o.fiche || "", santeTexte_(o.etapes, 40), santeTexte_((o.produits_proposes || []).join(" ; "), 300),
    santeTexte_(o.produit_donne, 120), santeTexte_(o.dose, 120), santeTexte_(o.delai_lait, 80), ctl, o.saisi_horizon || "non", o.saisi_le || "",
    o.verif || "", o.verif_le || "", o.statut || "en cours", santeTexte_(o.decision, 500), o.decide_par || "", new Date(), santeTexte_(JSON.stringify(copie), 20000)];
}
function santeSoinEcrire_(o) {
  var sh = santeOnglet_(SANTE_ONGLET_SOINS, SANTE_ENTETES_SOINS), l = santeSoinLigne_(o);
  if (o._ligne) sh.getRange(o._ligne, 1, 1, l.length).setValues(casesApi_([l]));
  else sh.appendRow(l.map(caseApi_));
}
function santeSoinTrouver_(id) { var l = santeSoinsLire_(4000); for (var i = l.length - 1; i >= 0; i--) if (l[i].id === String(id)) return l[i]; return null; }
function santeControlesLire_(max) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_CONTROLES);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, max || 6000), tz = santeTz_();
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, SANTE_ENTETES_CONTROLES.length).getValues().map(function (r) {
    return { quand: r[0], id: String(r[1]), soin: String(r[2]), animal: santeSansApostrophe_(r[3]), j: Number(r[4]), prevu: santeJour_(r[5], tz), fait: santeJour_(r[6], tz),
      etat: String(r[7]), prenom: String(r[8]), photo: String(r[9] || ""), raison: String(r[10] || ""), remarque: String(r[11] || "") };
  });
}
function santeAujourdhui_() { return Utilities.formatDate(new Date(), santeTz_(), "yyyy-MM-dd"); }
function santeDateFr_(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "")); return m ? m[3] + "/" + m[2] : String(iso || ""); }

/* ---------- sante.soin : le soin guidé (créé à « C'est fait », mis à jour à « C'est saisi dans Horizon ») ---------- */
function mod_sante_soin_(u, p) {
  if (!p || !p.id) throw new Error("Soin sans identifiant.");
  var ancien = santeSoinTrouver_(p.id);
  if (ancien && ancien.prenom !== u.prenom && !santeValideur_(u)) throw new Error("Ce soin a été noté par " + ancien.prenom + ".");
  var o = ancien || { id: santeTexte_(p.id, 40), cree_le: new Date().toISOString(), prenom: u.prenom, statut: "en cours" };
  var champs = ["date", "animal", "categorie", "probleme", "probleme_nom", "signes", "hypothese", "niveau", "fiche", "fiche_titre", "etapes", "produit_donne", "dose", "delai_lait", "chemin", "base_version"];
  champs.forEach(function (k) { if (p[k] !== undefined && p[k] !== null) o[k] = santeTexte_(p[k], 300); });
  if (!o.date) o.date = santeAujourdhui_();
  o.date = santeJour_(o.date) || santeAujourdhui_();
  if (Array.isArray(p.produits_proposes)) o.produits_proposes = p.produits_proposes.slice(0, 10).map(function (x) { return santeTexte_(x, 120); });
  if (Array.isArray(p.controles)) o.controles = p.controles.slice(0, 15).map(function (c) { return { j: Number(c.j) || 0, date: santeJour_(c.date) || santeAjouterJours_(o.date, c.j) }; })
    .filter(function (c) { return c.j > 0 && c.date; });
  if (p.saisi_horizon === true || p.saisi_horizon === "oui") { o.saisi_horizon = "oui"; o.saisi_le = Utilities.formatDate(new Date(), santeTz_(), "dd/MM/yyyy HH:mm"); o.saisi_par = u.prenom; }
  else if (!o.saisi_horizon) o.saisi_horizon = o.produit_donne ? "non" : "rien à saisir";
  santeSoinEcrire_(o);
  journalApi_(u, "santé", "soin " + o.animal + " : " + (o.probleme_nom || o.probleme) + (o.produit_donne ? " · " + o.produit_donne : "") + (o.saisi_horizon === "oui" ? " · saisi dans Horizon" : ""));
  return { enregistre: true, id: o.id, controles: o.controles || [], saisi_horizon: o.saisi_horizon };
}

/* ---------- sante.a_revoir : vaches soignées à revoir (contrôles dus) + soins récents ---------- */
function santeSoinPublic_(s, ctl) {
  var cs = (ctl || []).filter(function (c) { return c.soin === s.id; }).map(function (c) { return { j: c.j, fait: c.fait, etat: c.etat, prenom: c.prenom, photo: !!c.photo, remarque: c.remarque }; });
  return { id: s.id, date: s.date, prenom: s.prenom, animal: s.animal, categorie: s.categorie || "", probleme: s.probleme || "", probleme_nom: s.probleme_nom || "",
    hypothese: s.hypothese || "", niveau: s.niveau || "", fiche: s.fiche || "", fiche_titre: s.fiche_titre || "", produit_donne: s.produit_donne || "",
    saisi_horizon: s.saisi_horizon || "", verif: s.verif || "", statut: s.statut || "", decision: s.decision || "", decide_par: s.decide_par || "",
    controles: (s.controles || []).map(function (c) { var f = cs.filter(function (x) { return x.j === c.j; })[0]; return { j: c.j, date: c.date, fait: f ? f.fait : "", etat: f ? f.etat : "", prenom: f ? f.prenom : "" }; }) };
}
function mod_sante_a_revoir_(u, p) {
  var auj = santeJour_(p && p.aujourdhui) || santeAujourdhui_(), soins = santeSoinsLire_(2000), ctl = santeControlesLire_();
  var dus = santeControlesDus_(soins, ctl, auj).filter(function (x) { return x.du; }).map(function (x) {
    return { soin: santeSoinPublic_(x.soin, ctl), j: x.j, date: x.date, retard: x.retard };
  });
  var depuis = santeAjouterJours_(auj, -21);
  var recents = soins.filter(function (s) { return s.date >= depuis; }).reverse().slice(0, 60).map(function (s) { return santeSoinPublic_(s, ctl); });
  return { aujourdhui: auj, dus: dus, recents: recents, valideur: santeValideur_(u), liste: sante_aRevoir_(u, auj) };
}

/* ---------- v0.5.3 : bovins signalés par un salarié (« Bovins à consulter ») ----------
   sante.signaler (écriture) : un animal qui inquiète, pour plus tard ; sante.signales : ceux pas encore vus (3 jours) ;
   sante.signale_vu (écriture) : vu au diagnostic guidé. Onglet « Sante_signales ». */
var SANTE_ONGLET_SIGNALES = "Sante_signales";
var SANTE_ENTETES_SIGNALES = ["Id", "Horodatage", "Date", "Heure", "Prénom", "Animal", "Catégorie", "Motifs", "Motifs (texte)", "Remarque", "Vu par", "Vu le", "Résultat"];
function mod_sante_signaler_(u, p) {
  var animal = String((p && p.animal) || "").trim().slice(0, 20);
  if (!animal) throw new Error("Écris le numéro.");
  if (p._id && dejaFaitApi_(p._id)) return { enregistre: true, deja: true };
  var cat = ["vache", "génisse", "veau"].indexOf(String(p.categorie || "")) >= 0 ? String(p.categorie) : "vache";
  var id = "SG" + new Date().getTime().toString(36), maintenant = new Date(), tz = santeTz_();
  santeOnglet_(SANTE_ONGLET_SIGNALES, SANTE_ENTETES_SIGNALES).appendRow([id, maintenant, "'" + Utilities.formatDate(maintenant, tz, "yyyy-MM-dd"),
    "'" + String(p.heure || Utilities.formatDate(maintenant, tz, "HH:mm")).slice(0, 5), u.prenom, "'" + animal, cat,
    (Array.isArray(p.motifs) ? p.motifs : []).map(String).join(",").slice(0, 120), String(p.motifs_txt || "").slice(0, 200), String(p.remarque || "").slice(0, 200), "", "", ""].map(caseApi_));
  if (p._id) marquerFaitApi_(p._id);
  journalApi_(u, "santé", "bovin signalé : " + animal + (p.motifs_txt ? " (" + String(p.motifs_txt).slice(0, 80) + ")" : ""));
  return { enregistre: true, id: id };
}
function mod_sante_signales_(u, p) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_SIGNALES);
  if (!sh || sh.getLastRow() < 2) return { signales: [] };
  var auj = santeAujourdhui_(), depuis = santeAjouterJours_(auj, -3), n = Math.min(sh.getLastRow() - 1, 500);
  var v = sh.getRange(sh.getLastRow() - n + 1, 1, n, SANTE_ENTETES_SIGNALES.length).getValues(), vus = Object.create(null), out = [];
  for (var i = v.length - 1; i >= 0; i--) {
    var r = v[i], date = String(r[2]).replace(/^'/, ""), animal = String(r[5]).replace(/^'/, "");
    if (date < depuis || r[10] || vus[animal]) continue;
    vus[animal] = true;
    out.push({ id: String(r[0]), date: date, heure: String(r[3]).replace(/^'/, ""), prenom: String(r[4]), animal: animal, categorie: String(r[6] || "vache"),
      motifs: String(r[7] || "").split(",").filter(String), motifs_txt: String(r[8] || ""), remarque: String(r[9] || "") });
  }
  return { signales: out };
}
function mod_sante_signale_vu_(u, p) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_SIGNALES), id = String((p && p.id) || "");
  if (!sh || !id || sh.getLastRow() < 2) return { enregistre: false };
  var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === id) {
    sh.getRange(i + 2, 11, 1, 3).setValues(casesApi_([[u.prenom, new Date(), String(p.resultat || "").slice(0, 120)]]));
    return { enregistre: true };
  }
  return { enregistre: false };
}

/* ---------- v0.5.5 : passages santé de 13 h et 17 h (décisions de Kevin du 07/12/2026) ----------
   Une vache vue le matin n'est revue que si : lait de la dernière traite < 70 % de sa normale ou −20 % depuis le matin ;
   rumination < 50 % de sa normale sur 4 h ou encore en baisse ; T° du lait ≥ 39,5 °C, conductivité en hausse ou nouvelle
   alerte du robot ; pas venue au robot depuis 12 h. Normale = médiane de J-14 à J-7, recalculée chaque matin (PC des robots).
   La revisite est un CONTRÔLE COURT (on ne refait pas le matin : seulement ce qui n'a pas été fait + marche, température,
   appétit ; on creuse si ça ne va pas). Ensuite : « Penses-tu que c'était nécessaire de la revoir ? » (si non : pourquoi,
   écrit ou dicté). Onglet « Sante_revisites ». Quand une vache va moins bien à 13 h ou 17 h : message aux salariés (Xavier compris).
   « Vue le matin » (réponse de Kevin) = examinée dans l'appli aujourd'hui avant la liste ; sinon : diagnostic complet, pas de contrôle court. */
var SANTE_ONGLET_REVISITES = "Sante_revisites";
var SANTE_ENTETES_REVISITES = ["Id", "Horodatage", "Date", "Passage", "Prénom", "Animal", "Raisons", "Pas fait ce matin, fait maintenant", "Marche bien", "T° rectale",
  "Mange / rumine", "Résultat", "Nécessaire de la revoir", "Pourquoi (si non)", "Dicté"];
function mod_sante_revisite_(u, p) {
  p = p || {};
  var animal = String(p.animal || "").trim().slice(0, 20);
  if (!animal) throw new Error("Numéro de la vache manquant.");
  var on = function (v) { return v === "oui" || v === "non" ? v : ""; }, nec = on(p.necessaire);
  if (!nec) throw new Error("Réponds : c'était nécessaire de la revoir ?");
  var pq = santeTexte_(p.pourquoi, 500);
  if (nec === "non" && !pq) throw new Error("Dis pourquoi ce n'était pas nécessaire (écrit ou dicté).");
  if (p._id && dejaFaitApi_(p._id)) return { enregistre: true, deja: true };
  var t = p.temperature === "" || p.temperature === null || p.temperature === undefined ? "" : Number(String(p.temperature).replace(",", "."));
  if (t !== "" && (isNaN(t) || t < 35 || t > 43)) throw new Error("Température entre 35 et 43 °C.");
  var res = ["ok", "creuser"].indexOf(String(p.resultat || "")) >= 0 ? String(p.resultat) : "";
  var id = "RV" + new Date().getTime().toString(36), maintenant = new Date();
  santeOnglet_(SANTE_ONGLET_REVISITES, SANTE_ENTETES_REVISITES).appendRow([id, maintenant, "'" + santeAujourdhui_(), santeTexte_(p.passage, 10), u.prenom, "'" + animal,
    (Array.isArray(p.raisons) ? p.raisons : []).map(function (x) { return String(x).slice(0, 140); }).join(" ; ").slice(0, 600),
    (Array.isArray(p.faits) ? p.faits : []).map(function (x) { return String(x).slice(0, 100); }).join(" ; ").slice(0, 400),
    on(p.marche), t, on(p.mange), res, nec, pq, p.dicte ? "oui" : ""].map(caseApi_));
  if (p._id) marquerFaitApi_(p._id);
  journalApi_(u, "santé", "contrôle court " + animal + (res ? " : " + (res === "ok" ? "ça va" : "à creuser") : "") + " ; nécessaire : " + nec);
  return { enregistre: true, id: id };
}
/* v0.5.5 (réponse de Kevin du 07/12) : « vue le matin » = un salarié l'a vraiment examinée dans l'appli aujourd'hui, avant la
   liste de 13 h / 17 h (diagnostic, soin, contrôle ou bovin signalé vu). → [numéros] ; lecture seule, 400 dernières lignes. */
function santeExamineesDuJour_(avant) {
  var ss = SpreadsheetApp.getActive(), auj = santeAujourdhui_(), tz = santeTz_(), lim = avant instanceof Date && !isNaN(avant.getTime()) ? avant : new Date(), out = [];
  var lire = function (nom, colH, colA) {
    var sh = ss.getSheetByName(nom); if (!sh || sh.getLastRow() < 2) return;
    var n = Math.min(sh.getLastRow() - 1, 400), v = sh.getRange(sh.getLastRow() - n + 1, 1, n, Math.max(colH, colA)).getValues();
    v.forEach(function (r) {
      var h = r[colH - 1]; if (!(h instanceof Date) || isNaN(h.getTime()) || h > lim || Utilities.formatDate(h, tz, "yyyy-MM-dd") !== auj) return;
      var a = String(r[colA - 1] === undefined ? "" : r[colA - 1]).replace(/^'/, "").trim(); if (a) out.push(a);
    });
  };
  lire(SANTE_ONGLET_PASSAGES, 1, 7); lire(SANTE_ONGLET_SOINS, 2, 5); lire(SANTE_ONGLET_CONTROLES, 1, 4); lire(SANTE_ONGLET_SIGNALES, 12, 6);
  return out;
}
/* relevé de 10 min (Rapports.gs) : nouvelle liste de 13 h ou 17 h avec des vaches à revoir → message aux salariés, une fois par liste */
function santeRevoirPrevenir_(s) {
  s = s || {};
  if (typeof santeApi_ !== "function" || typeof santeListeFichier_ !== "function" || !santeListeFichier_()) return s;
  var L = santeApi_();
  if (typeof santeSignesPrevenirListe_ === "function") L = santeSignesPrevenirListe_(L);   // santé 2 : rien si liste périmée ; pas de motif expliqué
  if (!L || L.erreur || !L.genere || s.genere === L.genere) return s;
  /* v0.6.1 (lot b) : une vache réformée dont les alertes sont coupées (champ « assistant » posé par le lot e) n'est plus annoncée */
  var R = (L.vaches || []).filter(function (v) { return v.revoir && !(v.assistant && v.assistant.alertes_coupees); }), n = { genere: L.genere, passage: L.passage || "", vaches: R.length, quand: quandApi_(new Date()) };
  if (R.length && /^(13|17)/.test(String(L.passage || ""))) {
    var h = String(L.passage).replace(/^(\d+).*/, "$1 h");
    var vues = R.filter(function (v) { return v.vueMatin; }), pas = R.filter(function (v) { return !v.vueMatin; });
    var liste = function (l) { return l.slice(0, 6).map(function (v) { return v.numero + ((v.revoir.raisons || [])[0] ? " (" + v.revoir.raisons[0] + ")" : ""); }).join(" ; "); };
    messageApi_("Appli", "salarie", "URGENT : vache qui se dégrade. Passage santé de " + h + " : " +
      (vues.length ? (vues.length > 1 ? vues.length + " vaches examinées ce matin vont moins bien : " : "une vache examinée ce matin va moins bien : ") + liste(vues) + ", contrôle court. " : "") +
      (pas.length ? (pas.length > 1 ? pas.length + " vaches pas encore examinées vont moins bien : " : "une vache pas encore examinée va moins bien : ") + liste(pas) + ", diagnostic complet. " : "") +
      "Dans « Bovins à consulter ».", "vaches_voir", "sante");
    n.prevenu = true;
  }
  return n;
}

/* ---------- sante.controle : Mieux / Pareil / Pire + photo ---------- */
function mod_sante_controle_(u, p) {
  var etat = String((p && p.etat) || "").toLowerCase();
  if (["mieux", "pareil", "pire"].indexOf(etat) < 0) throw new Error("Choisis : mieux, pareil ou pire.");
  var s = santeSoinTrouver_(p.soin);
  if (!s) throw new Error("Soin introuvable : " + p.soin);
  var j = Number(p.j) || 0, prevu = ((s.controles || []).filter(function (c) { return c.j === j; })[0] || {}).date || "";
  var idPhoto = "";
  if (p.photo && p.photo.base64) {
    var r = mod_sante_photo_(u, { id: s.id, cle: "CONTROLE_J" + j, animal: s.animal, base64: p.photo.base64, type: p.photo.type, proposer: p.proposer || "" });
    var ph = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_PHOTOS);
    if (ph && r.enregistre) idPhoto = String(ph.getRange(ph.getLastRow(), 9).getValue() || "");
  }
  var id = santeTexte_(p.id || p._id || Utilities.getUuid(), 40), auj = santeAujourdhui_();
  santeOnglet_(SANTE_ONGLET_CONTROLES, SANTE_ENTETES_CONTROLES).appendRow([new Date(), id, s.id, "'" + s.animal, j, prevu ? "'" + prevu : "", "'" + auj, etat, u.prenom,
    idPhoto, santeTexte_(p.raison, 120), santeTexte_(p.remarque, 500), p.proposer ? santeTexte_(p.proposer, 60) : ""].map(caseApi_));
  var derniers = (s.controles || []).map(function (c) { return c.j; }), dernierJ = derniers.length ? Math.max.apply(null, derniers) : j;
  if (etat === "pire") s.statut = "pire";
  else if (etat === "mieux" && j >= dernierJ) s.statut = "guéri";
  else if (etat === "pareil" && j >= dernierJ) s.statut = "pas mieux";
  else s.statut = "en cours";
  santeSoinEcrire_(s);
  var envoyes = [];
  if (etat === "pire" || (etat === "pareil" && j >= dernierJ)) {
    envoyes = santeMessageValideurs_((etat === "pire" ? "PIRE au contrôle J" + j : "Pas mieux au dernier contrôle (J" + j + ")") + " – " + s.animal + " : " +
      (s.probleme_nom || s.probleme || "") + (s.fiche ? " (" + s.fiche + ")" : "") + ", soigné le " + santeDateFr_(s.date) + ". Vu par " + u.prenom +
      (p.remarque ? " : « " + santeTexte_(p.remarque, 200) + " »" : "") + ". À toi de décider de la suite.", "sante?onglet=revoir", u.prenom);
  }
  journalApi_(u, "santé", "contrôle J" + j + " " + s.animal + " : " + etat);
  return { enregistre: true, statut: s.statut, message: envoyes };
}

/* ---------- sante.decision : le valideur décide de la suite (vétérinaire, nouvelle fiche, clos…) ---------- */
function mod_sante_decision_(u, p) {
  santeValideurSeul_(u);
  var s = santeSoinTrouver_(p.soin);
  if (!s) throw new Error("Soin introuvable.");
  s.decision = santeTexte_(p.texte, 500); s.decide_par = u.prenom + " " + Utilities.formatDate(new Date(), santeTz_(), "dd/MM HH:mm");
  if (/^(clos|en cours|vétérinaire|veterinaire|guéri)$/i.test(String(p.statut || ""))) s.statut = String(p.statut);
  if (Array.isArray(p.controles)) s.controles = (s.controles || []).concat(p.controles.map(function (c) { return { j: Number(c.j), date: santeJour_(c.date) || santeAjouterJours_(s.date, c.j) }; }).filter(function (c) { return c.j > 0; }));
  santeSoinEcrire_(s);
  return { enregistre: true, statut: s.statut };
}

/* ---------- export Horizon « Traitements saisis » : lecture, fusion, onglet Horizon_traitements ---------- */
function santeHorizonDossier_() {
  var id = santePropriete_("SANTE_HORIZON_TRAITEMENTS_DOSSIER", false);
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName(SANTE_HORIZON_DOSSIER_NOM);
  if (it.hasNext()) return it.next();
  throw new Error("Dossier « " + SANTE_HORIZON_DOSSIER_NOM + " » introuvable (propriété SANTE_HORIZON_TRAITEMENTS_DOSSIER).");
}
function santeTexteFichier_(f) {
  var blob = f.getBlob(), b = blob.getBytes();
  if (b.length > 1 && (b[0] & 255) === 0xFF && (b[1] & 255) === 0xFE) return blob.getDataAsString("UTF-16LE");
  if (b.length > 1 && (b[0] & 255) === 0xFE && (b[1] & 255) === 0xFF) return blob.getDataAsString("UTF-16BE");
  var t = blob.getDataAsString("UTF-8");
  return t.indexOf("�") >= 0 ? blob.getDataAsString("windows-1252") : t;   // export Windows sans UTF-8
}
/* fichiers récents du dossier (date du nom « AAAA-MM-JJ – … », sinon date de modification), du plus ancien au plus récent */
function santeHorizonFichiers_(jours) {
  var d = santeHorizonDossier_(), it = d.getFiles(), auj = santeAujourdhui_(), out = [];
  while (it.hasNext()) {
    var f = it.next(), nom = String(f.getName() || ""), m = /^(\d{4}-\d{2}-\d{2})/.exec(nom);
    var jour = m ? m[1] : santeJour_(f.getLastUpdated(), santeTz_());
    var e = santeEcartJours_(jour, auj);
    if (e === null || e < 0 || e > jours) continue;
    out.push({ f: f, jour: jour, nom: nom });
  }
  /* plusieurs versions du même jour (v1, v2…) : seule la plus grande compte (une v2 corrige la v1) */
  var vN = function (x) { var m = /[–-]\s*v(\d+)\s*(\.\w+)?\s*$/i.exec(x.nom); return m ? Number(m[1]) : 0; }, garder = {};
  out.forEach(function (x) { if (!garder[x.jour] || vN(x) > vN(garder[x.jour]) || (vN(x) === vN(garder[x.jour]) && santeJour_(x.f.getLastUpdated(), santeTz_()) >= santeJour_(garder[x.jour].f.getLastUpdated(), santeTz_()))) garder[x.jour] = x; });
  out = Object.keys(garder).map(function (j) { return garder[j]; });
  out.sort(function (a, b) { return a.jour.localeCompare(b.jour) || a.nom.localeCompare(b.nom); });
  return out;
}
function santeTableFichier_(f) {
  var type = String(f.getMimeType() || ""), nom = String(f.getName() || "");
  if (typeof MimeType !== "undefined" && type === MimeType.GOOGLE_SHEETS) return SpreadsheetApp.openById(f.getId()).getSheets()[0].getDataRange().getValues();
  if (/\.(csv|txt)$/i.test(nom) || /^text\//.test(type) || /csv/.test(type)) return santeCsvTable_(santeTexteFichier_(f));
  return null;   // Excel : demander l'export en CSV (aucune copie, aucune suppression de fichier ici)
}
function santeHorizonLignesOnglet_(jours) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_HORIZON);
  if (!sh || sh.getLastRow() < 2) return [];
  var tz = santeTz_(), depuis = jours ? santeAjouterJours_(santeAujourdhui_(), -jours) : "";
  return sh.getRange(2, 1, sh.getLastRow() - 1, SANTE_ENTETES_HORIZON.length).getValues().map(function (r) {
    return { ref: String(r[0]), date: santeJour_(r[1], tz), heure: String(r[2] || ""), animal: santeSansApostrophe_(r[3]), maladie: String(r[4]), produit: String(r[5]), dose: String(r[6]), delai_lait: String(r[7]), fichier: String(r[8]) };
  }).filter(function (l) { return !depuis || l.date >= depuis; });
}
/* relit les exports des derniers jours, ajoute les lignes nouvelles à Horizon_traitements. */
function santeHorizonImporter_() {
  var jours = Number(typeof reglageApi_ === "function" ? reglageApi_("sante.horizon_jours_lus", 8) : 8) || 8;
  var fichiers = santeHorizonFichiers_(jours), listes = [], infos = [], couvert = "";
  fichiers.forEach(function (x) {
    var info = { fichier: x.nom, jour: x.jour };
    try {
      var t = santeTableFichier_(x.f);
      if (!t) { info.erreur = "pas un CSV (exporter en CSV)"; infos.push(info); return; }
      var r = santeLireTraitements_(t, x.nom);
      info.lignes = r.lignes.length; info.colonnes = r.colonnes; info.manquantes = r.manquantes; if (r.erreur) info.erreur = r.erreur;
      listes.push(r.lignes);
      if (!r.erreur && x.jour > couvert) couvert = x.jour;
    } catch (e) { info.erreur = String(e.message || e); }
    infos.push(info);
  });
  var lignes = santeFusionnerExports_(listes);
  var sh = santeOnglet_(SANTE_ONGLET_HORIZON, SANTE_ENTETES_HORIZON), deja = {};
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { deja[String(r[0])] = true; });
  var nouvelles = lignes.filter(function (l) { return !deja[l.ref]; });
  if (nouvelles.length) {
    var now = new Date();
    sh.getRange(sh.getLastRow() + 1, 1, nouvelles.length, SANTE_ENTETES_HORIZON.length).setValues(casesApi_(nouvelles.map(function (l) {
      return [l.ref, "'" + l.date, l.heure, "'" + l.animal, l.maladie, l.produit, l.dose, l.delai_lait, l.fichier, now];
    })));
  }
  /* « couvert » : l'export du jour J (fait vers 5 h) contient les saisies jusqu'à la veille au moins */
  return { fichiers: infos, lues: lignes.length, nouvelles: nouvelles.length, couvert: couvert ? santeAjouterJours_(couvert, -1) : "" };
}
/* vérification du lendemain : soins avec médicament cherchés dans les lignes relues ; un seul message groupé aux valideurs */
function santeHorizonVerifier_(imp) {
  var auj = santeAujourdhui_(), lignes = santeHorizonLignesOnglet_(40), soins = santeSoinsLire_(1500).filter(function (s) { return santeEcartJours_(s.date, auj) <= 20; });
  var v = santeVerifier_(soins, lignes, auj, imp && imp.couvert), quand = Utilities.formatDate(new Date(), santeTz_(), "dd/MM/yyyy HH:mm");
  v.vus.forEach(function (x) { x.soin.verif = "vu"; x.soin.verif_le = quand; x.soin.horizon = { date: x.ligne.date, produit: x.ligne.produit, dose: x.ligne.dose, delai_lait: x.ligne.delai_lait }; santeSoinEcrire_(x.soin); });
  v.manquent.forEach(function (x) { x.soin.verif = "manque"; x.soin.verif_le = quand; santeSoinEcrire_(x.soin); });
  if (v.manquent.length) {
    santeMessageValideurs_("Soin" + (v.manquent.length > 1 ? "s" : "") + " pas trouvé" + (v.manquent.length > 1 ? "s" : "") + " dans l'export Horizon « Traitements saisis » : " +
      v.manquent.map(function (x) { var s = x.soin; return s.animal + " (" + (s.probleme_nom || s.probleme || "?") + ", " + (s.produit_donne || "médicament") + ", " + santeDateFr_(s.date) + ", " + s.prenom + (s.saisi_horizon === "oui" ? ", noté saisi" : ", pas noté saisi") + ")"; }).join(" ; ") +
      ". Vérifie dans Horizon (l'appli ne saisit rien).", "sante?onglet=horizon");
  }
  return { vus: v.vus.length, manquent: v.manquent.map(function (x) { return x.soin.animal; }), attente: v.attente.length };
}
/* déclencheur quotidien (vers 7 h, après l'export de 5 h et son nouvel essai de 6 h) */
function santeHorizonQuotidien() {
  var imp = santeHorizonImporter_(), ver = santeHorizonVerifier_(imp), ph = null;
  if (typeof pharmacieDecompter_ === "function") { try { ph = pharmacieDecompter_(); } catch (e) { ph = { erreur: String(e.message || e) }; } }
  return { import: imp, verification: ver, pharmacie: ph };
}
function mod_sante_horizon_(u, p) {
  santeValideurSeul_(u);
  if (p && p.lancer) return santeHorizonQuotidien();
  var lignes = santeHorizonLignesOnglet_(Number(p && p.jours) || 14), soins = santeSoinsLire_(800);
  var aVoir = soins.filter(function (s) { return s.verif === "manque" || ((s.produit_donne || s.saisi_horizon === "oui") && s.verif !== "vu"); }).reverse().slice(0, 50)
    .map(function (s) { return santeSoinPublic_(s, []); });
  return { lignes: lignes.reverse().slice(0, 200), soins: aVoir };
}
function santeInstallerDeclencheurs() {
  var noms = { santeHorizonQuotidien: true, santeRapportMensuelAuto: true };
  ScriptApp.getProjectTriggers().forEach(function (t) { if (noms[t.getHandlerFunction()]) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("santeHorizonQuotidien").timeBased().everyDays(1).atHour(7).create();
  ScriptApp.newTrigger("santeRapportMensuelAuto").timeBased().onMonthDay(1).atHour(6).create();
  return "Déclencheurs santé posés : vérification Horizon chaque jour vers 7 h, rapport pour le vétérinaire le 1er du mois vers 6 h.";
}

/* ---------- efficacité, rapport mensuel pour le vétérinaire ---------- */
function santeMoisBornes_(mois) {
  var m = /^(\d{4})-(\d{2})$/.exec(String(mois || ""));
  if (!m) throw new Error("Mois attendu : AAAA-MM.");
  return { du: mois + "-01", au: santeAjouterJours_(santeAjouterJours_(mois + "-01", 32).slice(0, 8) + "01", -1) };
}
function santeEfficaciteCalcul_(du, au) {
  var soins = santeSoinsLire_(6000), ctl = santeControlesLire_(12000);
  var N = Number(typeof reglageApi_ === "function" ? reglageApi_("sante.rechute_jours", 30) : 30) || 30;
  return santeEfficacite_(soins, ctl, { du: du, au: au, rechute_jours: N });
}
function mod_sante_efficacite_(u, p) {
  santeValideurSeul_(u);
  var b = p && p.mois ? santeMoisBornes_(p.mois) : { du: santeJour_(p && p.du) || santeAjouterJours_(santeAujourdhui_(), -90), au: santeJour_(p && p.au) || santeAujourdhui_() };
  return santeEfficaciteCalcul_(b.du, b.au);
}
function santeDossierRapports_() {
  var id = santePropriete_("SANTE_RAPPORTS_DOSSIER", false);
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName("Arvorik – rapports santé");
  if (it.hasNext()) return it.next();
  var d = DriveApp.createFolder("Arvorik – rapports santé");
  PropertiesService.getScriptProperties().setProperty("SANTE_RAPPORTS_DOSSIER", d.getId());
  return d;
}
/* nouvelle version datée (v2, v3…) plutôt qu'écraser : onglet ET fichier CSV */
function santeRapportMensuel_(mois, par) {
  var b = santeMoisBornes_(mois), eff = santeEfficaciteCalcul_(b.du, b.au);
  var sh = santeOnglet_(SANTE_ONGLET_RAPPORT, SANTE_ENTETES_RAPPORT), version = 1;
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) { if (String(r[0]).replace(/^'/, "") === mois) version = Math.max(version, (Number(r[1]) || 0) + 1); });
  var now = new Date(), lignes = eff.lignes.map(function (g) {
    return ["'" + mois, version, now, par, g.protocole, g.titre, g.detail, g.cas, g.controles, g.mieux, g.pct === null ? "" : g.pct, g.pareil, g.pire, g.rechutes, g.sans_controle,
      g.detail ? "" : "rechute ≤ " + eff.rechute_jours + " j (à valider par le vétérinaire)"];
  });
  if (!lignes.length) lignes = [["'" + mois, version, now, par, "", "Aucun soin noté ce mois-ci", "", 0, 0, 0, "", 0, 0, 0, 0, ""]];
  var csv = santeRapportCsv_(eff, mois, version), nom = mois + " – Rapport santé pour le vétérinaire – v" + version + ".csv";
  var f = santeDossierRapports_().createFile(Utilities.newBlob(csv, "text/csv", nom));   // le fichier d'abord : pas de demi-rapport
  sh.getRange(sh.getLastRow() + 1, 1, lignes.length, SANTE_ENTETES_RAPPORT.length).setValues(casesApi_(lignes));
  return { mois: mois, rapport_version: version, fichier: nom, lien: santeUrl_(f), efficacite: eff, csv: csv };   // « version » est pris par l'API
}
function mod_sante_rapport_(u, p) {
  santeValideurSeul_(u);
  var r = santeRapportMensuel_(String(p.mois || ""), u.prenom);
  journalApi_(u, "santé", "rapport " + r.mois + " v" + r.rapport_version);
  return r;
}
function santeRapportMensuelAuto() {
  var mois = santeAjouterJours_(santeAujourdhui_().slice(0, 8) + "01", -1).slice(0, 7);
  var r = santeRapportMensuel_(mois, "automatique");
  var texte = "Rapport santé de " + mois + " prêt pour le vétérinaire (onglet « " + SANTE_ONGLET_RAPPORT + " », fichier « " + r.fichier + " »). Aucun mail n'est envoyé : à transmettre par Kevin.";
  santeMessageValideurs_(texte, "sante?onglet=efficacite");
  try { messageApi_("Appli santé", "kevin", texte, "sante?onglet=efficacite", "sante"); } catch (e) { /* rien */ }
  return r;
}

/* ---------- photos d'une même vache dans le temps ---------- */
function santeMiniature_(id) {
  if (!id) return "";
  var c = CacheService.getScriptCache(), k = "sante_mini_" + id, v = c.get(k);
  if (v) return v;
  try {
    var f = DriveApp.getFileById(id), b = f.getThumbnail() || f.getBlob();
    if (b.getBytes().length > 250 * 1024) return "";
    v = "data:" + (b.getContentType() || "image/jpeg") + ";base64," + Utilities.base64Encode(b.getBytes());
    if (v.length < 95000) c.put(k, v, 21600);
    return v;
  } catch (e) { return ""; }
}
function mod_sante_photos_animal_(u, p) {
  var n = String((p && p.numero) || "").trim();
  if (!santeNumAnimal_(n)) throw new Error("Numéro de l'animal ?");
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_PHOTOS), tz = santeTz_(), out = [];
  if (sh && sh.getLastRow() > 1) {
    var nc = Math.max(8, Math.min(sh.getLastColumn(), SANTE_ENTETES_PHOTOS.length)), m = Math.min(sh.getLastRow() - 1, 5000);
    sh.getRange(sh.getLastRow() - m + 1, 1, m, nc).getValues().forEach(function (r) {
      if (!santeMemeAnimal_(r[3], n) && santeNumAnimal_(r[3]) !== santeNumAnimal_(n)) return;
      var id = String(r[8] || "") || santeIdFichier_(r[7]);
      out.push({ quand: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, "yyyy-MM-dd HH:mm") : String(r[0]), soin: String(r[1]), prenom: String(r[2]), animal: santeSansApostrophe_(r[3]),
        etape: String(r[4]), exemple: String(r[5] || ""), id: id, lien: santeValideur_(u) ? String(r[7] || "") : "" });
    });
  }
  out.sort(function (a, b) { return String(b.quand).localeCompare(String(a.quand)); });
  var max = Math.min(Number(p.max) || 24, 40);
  out = out.slice(0, max);
  if (p.miniatures !== false) out.forEach(function (x) { x.url = santeMiniature_(x.id); });
  out.forEach(function (x) { if (!santeValideur_(u)) delete x.id; });
  return { numero: n, photos: out };
}

/* ---------- photos proposées pour la galerie de référence (validées par les valideurs) ---------- */
function santeProposer_(u, o) {
  var id = "P" + Utilities.getUuid().slice(0, 8).toUpperCase();
  santeOnglet_(SANTE_ONGLET_PROPOSITIONS, SANTE_ENTETES_PROPOSITIONS).appendRow([id, new Date(), u.prenom, "'" + santeTexte_(o.animal, 20), santeTexte_(o.id_soin, 40),
    santeTexte_(o.etape, 40), santeTexte_(o.categorie, 60).replace(/[^a-z0-9_]/g, ""), santeTexte_(o.fichier, 80), "proposée", "", "", santeTexte_(o.remarque, 300)].map(caseApi_));
  return id;
}
function mod_sante_proposer_(u, p) {
  if (!p || !p.categorie) throw new Error("Catégorie de la galerie ?");
  return { enregistre: true, id: santeProposer_(u, { id_soin: p.soin || p.id_soin, etape: p.etape, animal: p.animal, categorie: p.categorie, fichier: p.fichier || "", remarque: p.remarque }) };
}
/* fichier d'une proposition : donné, sinon la photo de la même étape du même passage (Sante_photos) */
function santeFichierProposition_(r) {
  if (r[7]) return String(r[7]);
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_PHOTOS);
  if (!sh || sh.getLastRow() < 2) return "";
  var nc = Math.max(8, Math.min(sh.getLastColumn(), 9)), t = sh.getRange(2, 1, sh.getLastRow() - 1, nc).getValues();
  for (var i = t.length - 1; i >= 0; i--) if (String(t[i][1]) === String(r[4]) && String(t[i][4]) === String(r[5])) return String(t[i][8] || "") || santeIdFichier_(t[i][7]);
  return "";
}
function mod_sante_propositions_(u, p) {
  santeValideurSeul_(u);
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_PROPOSITIONS), out = [];
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, SANTE_ENTETES_PROPOSITIONS.length).getValues().forEach(function (r) {
    if (String(r[8]) !== "proposée") return;
    var f = santeFichierProposition_(r);
    out.push({ id: String(r[0]), quand: r[1] instanceof Date ? Utilities.formatDate(r[1], santeTz_(), "dd/MM HH:mm") : String(r[1]), prenom: String(r[2]), animal: santeSansApostrophe_(r[3]),
      etape: String(r[5]), categorie: String(r[6]), remarque: String(r[11] || ""), url: santeMiniature_(f), pret: !!f });
  });
  return { propositions: out.slice(-40) };
}
function mod_sante_proposition_decider_(u, p) {
  santeValideurSeul_(u);
  var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_PROPOSITIONS);
  if (!sh || sh.getLastRow() < 2) throw new Error("Aucune proposition.");
  var t = sh.getRange(2, 1, sh.getLastRow() - 1, SANTE_ENTETES_PROPOSITIONS.length).getValues();
  for (var i = 0; i < t.length; i++) {
    if (String(t[i][0]) !== String(p.id)) continue;
    if (String(t[i][8]) !== "proposée") throw new Error("Déjà décidée : " + t[i][8] + ".");
    var oui = p.decision === "valider", cat = String(p.categorie || t[i][6] || "").replace(/[^a-z0-9_]/g, ""), quand = Utilities.formatDate(new Date(), santeTz_(), "dd/MM/yyyy");
    if (oui) {
      var f = santeFichierProposition_(t[i]);
      if (!f) throw new Error("La photo n'est pas encore arrivée dans Drive : réessaie plus tard.");
      if (!cat) throw new Error("Choisis la catégorie de la galerie.");
      var entetes = typeof IMAGES_ENTETES !== "undefined" ? IMAGES_ENTETES : ["Id", "Catégorie", "Titre", "Fichier Drive", "Source", "Actif", "Licence", "Valeur", "Légende", "Type", "bloque_accord_editeur"];
      var im = ongletApi_(typeof API_IMAGES !== "undefined" ? API_IMAGES : "Images", entetes);
      var tete = im.getRange(1, 1, 1, Math.max(im.getLastColumn(), entetes.length)).getValues()[0].map(santeNorm_), ligne = [];
      var val = { "id": "ferme_" + t[i][0], "categorie": cat, "titre": santeTexte_(p.titre || p.categorie_titre || cat, 80), "fichier drive": f,
        "source": "Photo de la ferme (" + t[i][2] + "), validée par " + u.prenom + " le " + quand, "actif": "oui", "licence": "photo de la ferme (usage interne)",
        "valeur": "", "legende": santeTexte_(p.legende || t[i][11], 200), "type": "photo de la ferme", "bloque accord editeur": "non" };
      tete.forEach(function (h) { ligne.push(val[h] !== undefined ? val[h] : ""); });
      im.appendRow(ligne.map(caseApi_));
    }
    sh.getRange(i + 2, 7, 1, 6).setValues(casesApi_([[cat, t[i][7] || "", oui ? "validée" : "refusée", u.prenom, quand, santeTexte_(p.remarque || t[i][11], 300)]]));
    return { enregistre: true, statut: oui ? "validée" : "refusée" };
  }
  throw new Error("Proposition introuvable.");
}

/* ---------- vaches à revoir aujourd'hui (pour « Ma journée » et l'assistant) ----------
   Liste [{animal, type, motif, niveau, quand, fiche, soin, j}] sans dose ni prix, du plus urgent au moins urgent :
   type « contrôle » (mieux / pareil / pire à faire : jaune aujourd'hui, orange en retard), « soin en cours » (pire ou pas mieux
   sans décision, soin rouge des dernières 24 h), « horizon » (traitement à saisir : jaune ; pas trouvé dans l'export : ROUGE, car
   sans la saisie Horizon le robot ne sépare pas le lait). Salarié : les contrôles, ses propres soins ; valideur et Kevin : tout. */
function santeARevoirListe_(u, soins, ctl, auj) {
  var out = [], val = santeValideur_(u), rang = { rouge: 0, orange: 1, jaune: 2, bleu: 3, vert: 4 };
  var nom = function (s) { return s.probleme_nom || s.probleme || ""; };
  santeControlesDus_(soins, ctl, auj).forEach(function (x) {
    if (!x.du) return;
    var s = x.soin;
    out.push({ animal: s.animal, type: "contrôle", motif: "J" + x.j + " : mieux, pareil ou pire ? · " + nom(s) + (x.retard > 0 ? " · en retard de " + x.retard + " j" : ""),
      niveau: x.retard > 0 ? "orange" : "jaune", quand: x.date, fiche: s.fiche || "", soin: s.id, j: x.j, retard: x.retard });
  });
  soins.forEach(function (s) {
    if (/^(clos|guéri|gueri|annulé)$/i.test(String(s.statut || ""))) return;
    var mien = s.prenom === u.prenom, e = santeEcartJours_(s.date, auj);
    if (val || mien) {
      if (s.statut === "pire" && !s.decision) out.push({ animal: s.animal, type: "soin en cours", motif: "PIRE au contrôle · " + nom(s) + " · décision à prendre", niveau: "rouge", quand: s.date, fiche: s.fiche || "", soin: s.id, message: true });
      else if (s.statut === "pas mieux" && !s.decision) out.push({ animal: s.animal, type: "soin en cours", motif: "pas mieux au dernier contrôle · " + nom(s) + " · décision à prendre", niveau: "orange", quand: s.date, fiche: s.fiche || "", soin: s.id, message: true });
      else if (s.niveau === "rouge" && e !== null && e <= 1 && !s.decision) out.push({ animal: s.animal, type: "soin en cours", motif: "soin urgent · " + nom(s), niveau: "rouge", quand: s.date, fiche: s.fiche || "", soin: s.id });
      if (s.verif === "manque") out.push({ animal: s.animal, type: "horizon", motif: "soin du " + santeDateFr_(s.date) + " pas trouvé dans l'export Horizon (" + (s.produit_donne || "médicament") + ", " + s.prenom + ") : le lait n'est peut-être pas séparé", niveau: "rouge", quand: s.date, fiche: s.fiche || "", soin: s.id, message: true });
      else if (mien && s.produit_donne && s.saisi_horizon !== "oui" && s.verif !== "vu" && e !== null && e <= 2) out.push({ animal: s.animal, type: "horizon", motif: "saisir le traitement dans Horizon (" + s.produit_donne + ")", niveau: "jaune", quand: s.date, fiche: s.fiche || "", soin: s.id });
    }
  });
  out.sort(function (a, b) { return rang[a.niveau] - rang[b.niveau] || (b.retard || 0) - (a.retard || 0); });
  return out;
}
/* Pour les autres fichiers .gs (assistant, « Ma journée ») : sante_aRevoir_(u) → la liste ci-dessus, droits de u respectés. */
function sante_aRevoir_(u, aujourdhui) {
  if (!u || santeExclu_(u, null)) return [];
  if (typeof droitModuleApi_ === "function" && !droitModuleApi_(u, "sante")) return [];
  var auj = santeJour_(aujourdhui) || santeAujourdhui_();
  var soins = santeSoinsLire_(1500).filter(function (s) { var e = santeEcartJours_(s.date, auj); return e !== null && e <= 60; });
  return santeARevoirListe_(u, soins, santeControlesLire_(4000), auj).map(function (x) {
    return { animal: x.animal, type: x.type, motif: x.motif, niveau: x.niveau, quand: x.quand, fiche: x.fiche, soin: x.soin, j: x.j || null };
  });
}
function santeAlertes_(u, soins, ctl, auj, propositions) {
  var out = santeARevoirListe_(u, soins, ctl, auj).map(function (x) {
    var lien = x.type === "horizon" && x.niveau === "rouge" ? "sante?onglet=horizon" : "sante?onglet=revoir&soin=" + encodeURIComponent(x.soin);
    var a = x.type === "contrôle" ? { id: "sante_ctl_" + x.soin + "_" + x.j, titre: x.animal + " à revoir (J" + x.j + ")", sous: x.motif.replace(/^J\d+ : /, "") }
      : x.type === "horizon" && x.niveau === "rouge" ? { id: "sante_manque_" + x.soin, titre: x.animal + " : soin pas trouvé dans Horizon", sous: x.motif }
      : x.type === "horizon" ? { id: "sante_hz_" + x.soin, titre: "Saisir le traitement de " + x.animal + " dans Horizon", sous: x.motif }
      : { id: "sante_suivi_" + x.soin, titre: x.animal + " : " + x.motif.split(" · ")[0], sous: x.motif.split(" · ").slice(1).join(" · ") };
    a.module = "sante"; a.niveau = x.niveau; a.lien = lien;
    if (x.message) a.messageEnvoye = true;    // le message aux valideurs est déjà parti : pas de 2e notification
    return a;
  });
  if (santeValideur_(u) && propositions) out.push({ id: "sante_propositions", module: "sante", niveau: "jaune", titre: propositions + " photo" + (propositions > 1 ? "s" : "") + " proposée" + (propositions > 1 ? "s" : "") + " pour la galerie", sous: "à valider", lien: "sante?onglet=valider" });
  return out;
}
function mod_sante_alertes_(u, p) {
  if (santeExclu_(u, null)) return { alertes: [] };
  var auj = santeAujourdhui_(), props = 0;
  if (santeValideur_(u)) {
    var sh = SpreadsheetApp.getActive().getSheetByName(SANTE_ONGLET_PROPOSITIONS);
    if (sh && sh.getLastRow() > 1) props = sh.getRange(2, 9, sh.getLastRow() - 1, 1).getValues().filter(function (r) { return String(r[0]) === "proposée"; }).length;
  }
  var soins = santeSoinsLire_(1500).filter(function (s) { return santeEcartJours_(s.date, auj) <= 60; });
  return { alertes: santeAlertes_(u, soins, santeControlesLire_(4000), auj, props) };
}
