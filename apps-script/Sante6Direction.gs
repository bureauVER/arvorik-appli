/* =====================================================================
   Sante6Direction.gs – « Santé · à régler » (v0.6.0, lot 9) : écran de Kevin et Xavier seulement.
   Ce que le serveur sert (jamais aux salariés) :
   - cartes encore « [À COMPLÉTER] » et ordonnances à photographier (bloc `direction` du paquet santé v6) ;
   - saisies Horizon à corriger (annexe E) avec la case « corrigé » ;
   - règles en attente QK-01 à QK-10 (réglages sante.v6.qk01…) et seuils manquants des fiches T (réglage troupeau.seuils) ;
   - relecture de la table des doses carte par carte (« relu » : Kevin seulement ; obligatoire avant d'ouvrir aux salariés).
   Actions : sante_direction.etat | .ordonnance | .corrige | .relu | .choisir  (.choisir est ajoutée par ce lot : voir le rapport).
   Aucune donnée de la ferme ici : tout vient du paquet (sante6Paquet_, Sante6.gs) et des réglages.
   Onglets (créés au premier usage) : Sante6_ordonnances (Id | Horodatage | Prénom | Carte | Question | Fichier (id) | Remarque | Statut)
   et Sante6_corrections (Ligne | Corrigé | Par | Le | Remarque). Dans Sante6_corrections, une ligne « relu:<carte> » note la relecture
   d'une carte ; pour une même « Ligne », la DERNIÈRE ligne fait foi.
   Propriété de script facultative : SANTE6_ORDONNANCES_DOSSIER (id du dossier Drive « Ordonnances »), sinon dossier des photos de l'appli.
   ===================================================================== */
var S6D_ONG_ORD = "Sante6_ordonnances";
var S6D_ENT_ORD = ["Id", "Horodatage", "Prénom", "Carte", "Question", "Fichier (id)", "Remarque", "Statut"];
var S6D_ONG_COR = "Sante6_corrections";
var S6D_ENT_COR = ["Ligne", "Corrigé", "Par", "Le", "Remarque"];

/* Qui : la direction seulement = Kevin + les prénoms du réglage sante.v6.direction (défaut Xavier), quel que soit leur rôle
   (salarié ou responsable). Le socle (Api.gs › droitModuleApi_) lit d'abord mod_sante_direction_ouvert_(u) : faux = refusé,
   Kevin compris quand la santé v6 est fermée (sante.v6.ouvert_pour = non). Les rôles ouvrent ensuite l'écran aux salariés…
   mais seuls ceux de la direction passent l'étape « ouvert ». Chaque action refait le contrôle (s6d_verifier_). */
function mod_sante_direction_roles_() { return ["salarie", "kevin"]; }
function mod_sante_direction_ouvert_(u) {
  if (!u) return false;
  if (typeof sante6Ouvert_ === "function") { try { if (!sante6Ouvert_(u)) return false; } catch (e) { return false; } }
  return s6d_direction_(u);
}

/* ---------- droits ---------- */
function s6d_direction_(u) {
  if (!u) return false;
  if (u.role === "kevin") return true;
  if (typeof sante6Direction_ === "function") return !!sante6Direction_(u);
  var liste = typeof listePrenomsApi_ === "function" ? listePrenomsApi_(reglageApi_("sante.v6.direction", "Xavier")) : [];
  return liste.some(function (x) { return typeof clePersApi_ === "function" ? clePersApi_(x) === clePersApi_(u.prenom) : x === u.prenom; });
}
function s6d_verifier_(u) { if (!s6d_direction_(u)) throw new Error("Réservé à Kevin et à la direction."); }
/* choisir une règle, relire une table de doses : décision de Kevin */
function s6d_decideur_(u) { if (!u || u.role !== "kevin") throw new Error("Seul Kevin décide d'une règle ou valide la relecture."); }

function s6d_paquet_() {
  var p = typeof sante6Paquet_ === "function" ? sante6Paquet_() : null;
  if (!p) throw new Error("Le paquet santé v6 n'est pas encore en place sur le serveur.");
  return p;
}
function s6d_texte_(v, n) { return typeof texteCourtApi_ === "function" ? texteCourtApi_(v, n) : String(v === null || v === undefined ? "" : v).slice(0, n || 500); }
function s6d_id_(v) { var s = String(v === null || v === undefined ? "" : v).trim(); return /^[A-Za-z0-9_.#:|-]{1,60}$/.test(s) ? s : ""; }

/* ---------- lecture des onglets ---------- */
function s6d_lignes_(nom, entetes, max) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, max || 3000), d0 = sh.getLastRow() - n + 1;
  return sh.getRange(d0, 1, n, entetes.length).getValues();
}
/* Ligne → dernière correction notée {corrige, par, le, remarque} */
function s6d_corrections_() {
  var o = {};
  s6d_lignes_(S6D_ONG_COR, S6D_ENT_COR).forEach(function (r) {
    var cle = String(r[0] || ""); if (!cle) return;
    o[cle] = { corrige: /^(oui|vrai|true|1|x)$/i.test(String(r[1])), par: String(r[2] || ""), le: r[3] instanceof Date ? s6d_date_(r[3]) : String(r[3] || ""), remarque: String(r[4] || "") };
  });
  return o;
}
function s6d_date_(d) { return d instanceof Date ? Utilities.formatDate(d, typeof tzApi_ === "function" ? tzApi_() : "Europe/Paris", "dd/MM HH:mm") : String(d || ""); }
/* carte (ou question) → nombre de photos reçues et dernière date */
function s6d_photosRecues_() {
  var o = Object.create(null);
  s6d_lignes_(S6D_ONG_ORD, S6D_ENT_ORD).forEach(function (r) {
    if (!r[5]) return;
    [String(r[3] || ""), String(r[4] || "")].forEach(function (cle) {
      if (!cle) return;
      var x = o[cle] || (o[cle] = { n: 0, le: "", par: "" });
      x.n++; x.le = r[1] instanceof Date ? s6d_date_(r[1]) : String(r[1] || ""); x.par = String(r[2] || "");
    });
  });
  return o;
}
function s6d_json_(s) { try { var v = JSON.parse(String(s || "")); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
function s6d_cleQk_(id) { var m = /^QK-(\d{1,2})$/.exec(String(id || "")); if (!m) return ""; var n = Number(m[1]); return n >= 1 && n <= 10 ? "sante.v6.qk" + (n < 10 ? "0" : "") + n : ""; }

/* ---------- état ---------- */
function s6d_etat_() {
  var paquet = s6d_paquet_(), dir = paquet.direction || {};
  var cor = s6d_corrections_(), photos = s6d_photosRecues_();
  var seuils = s6d_json_(reglageApi_("troupeau.seuils", ""));

  var a_completer = (dir.a_completer || []).map(function (x) {
    var ph = photos[x.carte] || null;
    return { carte: String(x.carte || ""), nom: x.nom || (paquet.cartes && paquet.cartes[x.carte] ? paquet.cartes[x.carte].nom : ""), manque: String(x.manque || x.quoi || ""),
      question: String(x.question || ""), appel: String(x.consigne_appel || x.appel || ""), photos: ph ? ph.n : 0, photo_le: ph ? ph.le : "" };
  });
  var ordonnances = (dir.ordonnances || []).map(function (x) {
    var ph = photos[x.id] || photos[x.carte] || null;
    return { id: String(x.id || ""), carte: String(x.carte || ""), produit: String(x.produit || ""), texte: String(x.texte || x.pourquoi || ""), photos: ph ? ph.n : 0, photo_le: ph ? ph.le : "" };
  });
  var annexe_e = (dir.annexe_e || []).map(function (x) {
    var c = cor[String(x.id)] || {};
    return { id: String(x.id || ""), produit: String(x.produit || ""), animal: String(x.animal || (x.animaux || []).join(", ")),
      saisie: String(x.saisie || x.saisi_horizon || ""), faux: String(x.ce_qui_est_faux || ""), a_corriger: String(x.a_corriger || x.correction || ""), note: String(x.note || ""),
      corrige: !!c.corrige, corrige_par: c.corrige ? c.par || "" : "", corrige_le: c.corrige ? c.le || "" : "", remarque: c.remarque || "" };
  });
  var reglages_qk = (paquet.reglages || []).filter(function (r) { return s6d_cleQk_(r.id); }).map(function (r) {
    var q = (dir.questions || []).filter(function (x) { return x.id === r.id; })[0] || {};
    var cle = s6d_cleQk_(r.id), choisi = String(reglageApi_(cle, "") || "");
    return { id: r.id, cle: cle, titre: String(r.titre || q.question || r.id), question: String(q.question || ""), en_vigueur: String(r.en_vigueur || ""),
      texte_en_vigueur: String(r.texte_en_vigueur || ""), en_attendant: String(q.en_attendant || ""),
      options: (r.options || []).map(function (o) { return { code: String(o.code), libelle: String(o.libelle || o.texte || "") }; }), choisi: choisi,
      /* règle déjà décidée par Kevin dans le paquet (trace « decide ») : montrée avec sa décision, plus comptée « à choisir » */
      decide: r.decide ? { le: String(r.decide.le || ""), texte: String(r.decide.texte || "") } : null };
  });
  /* questions de Kevin sans réglage (ex. QK-05 : ordonnance) : montrées pour mémoire, la réponse passe par l'ordonnance */
  var sans_reglage = (dir.questions || []).filter(function (q) {
    return !q.declencheur && !reglages_qk.some(function (r) { return r.id === q.id; }) && String(q.id || "").indexOf("QK-") === 0;
  }).map(function (q) { return { id: String(q.id), question: String(q.question || q.texte || ""), en_attendant: String(q.en_attendant || ""), proposition: String(q.proposition || ""), regle_en_vigueur: String(q.regle_en_vigueur || "") }; });
  /* seuils manquants : déclencheurs « sans_seuil » du paquet, avec la question de la fiche s'il y en a une */
  var seuils_manquants = (paquet.declencheurs || []).filter(function (d) { return d.etat === "sans_seuil"; }).map(function (d) {
    var q = (dir.questions || []).filter(function (x) { return x.declencheur === d.id; })[0] || {}, s = seuils[d.id] || null;
    return { id: String(d.id), fiche: String(d.fiche || ""), titre: String(d.titre || ""), question: String(q.question || ""),
      texte_source: String(d.texte_source || ""), page_pdf: d.page_pdf || 0,
      jours_demande: s6d_besoinJours_(d),
      options: (q.options || []).map(function (o, i) { return { code: String(o.code || i + 1), libelle: String(o.libelle || o.valeur || o.texte || ""), orange: o.orange === undefined ? null : o.orange, rouge: o.rouge === undefined ? null : o.rouge,
        jours: o.jours === undefined || o.jours === null ? null : o.jours }; }),
      choisi: s ? { choix: s.choix || "", orange: s.orange === undefined ? null : s.orange, rouge: s.rouge === undefined ? null : s.rouge, jours: s.jours === undefined ? null : s.jours } : null };
  });
  var relecture = (dir.relecture || []).map(function (x) {
    var c = cor["relu:" + x.carte] || {}, carte = paquet.cartes && paquet.cartes[x.carte] || {};
    return { carte: String(x.carte || ""), nom: String(x.nom || carte.nom || ""), lignes: Number(x.lignes) || (carte.lignes ? carte.lignes.length : 0),
      relu: !!c.corrige, relu_par: c.corrige ? c.par || "" : "", relu_le: c.corrige ? c.le || "" : "" };
  });
  var n_relues = relecture.filter(function (x) { return x.relu; }).length;
  return {
    a_completer: a_completer, ordonnances: ordonnances, annexe_e: annexe_e, reglages_qk: reglages_qk, questions: sans_reglage, seuils_manquants: seuils_manquants, relecture: relecture,
    resume: { a_completer: a_completer.length, ordonnances_sans_photo: ordonnances.filter(function (x) { return !x.photos; }).length,
      annexe_e_a_faire: annexe_e.filter(function (x) { return !x.corrige; }).length,
      regles_a_choisir: reglages_qk.filter(function (r) { return !r.choisi && !r.decide; }).length + seuils_manquants.filter(function (s) { return !s.choisi; }).length,
      relues: n_relues, a_relire: relecture.length - n_relues },
    ouverture_salaries_possible: relecture.length > 0 && n_relues === relecture.length,
    version_paquet: String(paquet.version || ""), depot_ordonnances: "Drive › Logiciel santé troupeau › Echanges_logiciel_ferme › 6_Reponse_veterinaire › Ordonnances"
  };
}
function mod_sante_direction_etat_(u, p) { s6d_verifier_(u); return s6d_etat_(); }

/* ---------- photo d'une ordonnance : {id, carte?, question?, photo: {base64, type}, remarque} ---------- */
function s6d_dossierOrdonnances_() {
  try {
    var id = PropertiesService.getScriptProperties().getProperty("SANTE6_ORDONNANCES_DOSSIER");
    if (id && typeof DriveApp.getFolderById === "function") return DriveApp.getFolderById(id);
  } catch (e) { /* dossier introuvable : on retombe sur le dossier des photos de l'appli */ }
  return null;
}
function mod_sante_direction_ordonnance_(u, p) {
  s6d_verifier_(u);
  var id = s6d_id_(p.id) || ("o_" + Utilities.getUuid().replace(/-/g, "").slice(0, 12));
  var carte = s6d_id_(p.carte), question = s6d_id_(p.question);
  if (!carte && !question) throw new Error("Dis pour quelle carte est cette ordonnance.");
  if (!p.photo || !p.photo.base64) throw new Error("Il manque la photo de l'ordonnance.");
  var sh = ongletApi_(S6D_ONG_ORD, S6D_ENT_ORD), n = sh.getLastRow();
  var deja = n > 1 ? sh.getRange(2, 1, n - 1, 6).getValues().filter(function (r) { return String(r[0]) === id; })[0] : null;
  if (deja) return { enregistre: true, fichier: String(deja[5] || ""), deja: true };   // envoi rejoué par la file hors réseau : pas de doublon
  var fichier = "", dossier = s6d_dossierOrdonnances_();
  if (dossier) {
    var bytes = Utilities.base64Decode(String(p.photo.base64));
    if (bytes.length > 8 * 1024 * 1024) throw new Error("Photo trop lourde.");
    var type = /^image\/(jpeg|png|webp)$/.test(p.photo.type) ? p.photo.type : "image/jpeg";
    var nom = Utilities.formatDate(new Date(), typeof tzApi_ === "function" ? tzApi_() : "Europe/Paris", "yyyy-MM-dd_HHmmss") + "_ordonnance_" + String(carte || question).replace(/[^\w-]/g, "").slice(0, 30) + (type === "image/png" ? ".png" : ".jpg");
    fichier = dossier.createFile(Utilities.newBlob(bytes, type, nom)).getId();
  } else {
    fichier = photoApi_(u, p.photo, "ordonnances", carte || question);
  }
  sh.appendRow([id, new Date(), u.prenom, carte, question, fichier, s6d_texte_(p.remarque, 300), "à vérifier"].map(caseApi_));
  journalApi_(u, "ordonnance", "photo pour " + (carte || question));
  return { enregistre: true, fichier: fichier };
}

/* ---------- saisie Horizon corrigée : {ligne, corrige: bool, remarque} ---------- */
function mod_sante_direction_corrige_(u, p) {
  s6d_verifier_(u);
  var ligne = s6d_id_(p.ligne);
  if (!ligne || ligne.indexOf("relu:") === 0) throw new Error("Ligne inconnue.");
  var ids = (s6d_paquet_().direction || {}).annexe_e || [];
  if (!ids.some(function (x) { return String(x.id) === ligne; })) throw new Error("Cette saisie n'est pas dans la liste à corriger.");
  ongletApi_(S6D_ONG_COR, S6D_ENT_COR).appendRow([ligne, p.corrige === false || p.corrige === "non" ? "non" : "oui", u.prenom, new Date(), s6d_texte_(p.remarque, 300)].map(caseApi_));
  journalApi_(u, "annexe_e", ligne + (p.corrige === false ? " : décochée" : " : corrigée dans Horizon"));
  return { enregistre: true };
}

/* ---------- relecture d'une carte : {carte, relu: bool} (Kevin seulement) ---------- */
function mod_sante_direction_relu_(u, p) {
  s6d_verifier_(u); s6d_decideur_(u);
  var carte = s6d_id_(p.carte);
  var liste = (s6d_paquet_().direction || {}).relecture || [];
  if (!carte || !liste.some(function (x) { return String(x.carte) === carte; })) throw new Error("Cette carte n'est pas dans la table à relire.");
  ongletApi_(S6D_ONG_COR, S6D_ENT_COR).appendRow(["relu:" + carte, p.relu === false || p.relu === "non" ? "non" : "oui", u.prenom, new Date(), ""].map(caseApi_));
  journalApi_(u, "relecture", carte + (p.relu === false ? " : décochée" : " : relue"));
  return { enregistre: true };
}

/* v0.6.0 (lot 7) : ce déclencheur compte des cas sur une durée (« 5 cas en 7 jours ») : l'écran demande aussi « en combien de jours ».
   Le calcul est connu de Sante6Troupeau.gs ; sans lui : les paramètres du déclencheur prévoient une durée (jours, fenetre_j). */
function s6d_besoinJours_(d) {
  if (typeof sante6TroupeauBesoinJours_ === "function") { try { return !!sante6TroupeauBesoinJours_(d); } catch (e) { /* repli ci-dessous */ } }
  var p = (d && (d.parametres || d.reglage_defaut)) || {};
  return Object.prototype.hasOwnProperty.call(p, "jours") || Object.prototype.hasOwnProperty.call(p, "fenetre_j");
}
/* ---------- choix de Kevin : écrit un réglage (Kevin seulement) ----------
   {qk: "QK-02", code: "A"}  → sante.v6.qk02 = "A" ; code "" = revenir à la règle en vigueur
   {declencheur: "T-7.1/D2", orange?: n, rouge?: n, jours?: n, choix?: "code"} → troupeau.seuils (JSON) ; tout vide = effacer.
   jours = « en combien de jours » (nombre entier de 1 à 366) pour un déclencheur qui compte des cas sur une durée. */
function mod_sante_direction_choisir_(u, p) {
  s6d_verifier_(u); s6d_decideur_(u);
  var paquet = s6d_paquet_();
  if (p.qk) {
    var cle = s6d_cleQk_(p.qk);
    var r = (paquet.reglages || []).filter(function (x) { return x.id === p.qk; })[0];
    if (!cle || !r) throw new Error("Question inconnue : " + s6d_texte_(p.qk, 12) + ".");
    var code = String(p.code === null || p.code === undefined ? "" : p.code).trim();
    if (code && !(r.options || []).some(function (o) { return String(o.code) === code; })) throw new Error("Choix inconnu pour " + p.qk + ".");
    ecrireReglageApi_(u, cle, code, "Choix de Kevin pour " + p.qk + " (écran Santé · à régler). Vide = règle en vigueur.", "sante");
    journalApi_(u, "regle", p.qk + " : " + (code || "règle en vigueur"));
    return { enregistre: true, cle: cle, valeur: code };
  }
  if (p.declencheur) {
    var id = String(p.declencheur);
    var d = (paquet.declencheurs || []).filter(function (x) { return String(x.id) === id; })[0];
    if (!d || d.etat !== "sans_seuil") throw new Error("Ce déclencheur a déjà un seuil écrit dans la fiche.");
    var nb = function (v) { if (v === null || v === undefined || v === "") return null; var x = Number(String(v).replace(",", ".").replace(/\s/g, "")); if (!isFinite(x) || x < 0) throw new Error("Chiffre pas possible : " + s6d_texte_(v, 20) + "."); return x; };
    var orange = nb(p.orange), rouge = nb(p.rouge), jours = nb(p.jours), choix = s6d_id_(p.choix);
    if (orange !== null && rouge !== null && rouge < orange) throw new Error("Le seuil rouge doit être au moins égal au seuil orange.");
    if (jours !== null && (jours !== Math.round(jours) || jours < 1 || jours > 366)) throw new Error("En combien de jours : un nombre entier de 1 à 366.");
    var tous = s6d_json_(reglageApi_("troupeau.seuils", ""));
    if (orange === null && rouge === null && jours === null && !choix) delete tous[id];
    else { tous[id] = {}; if (orange !== null) tous[id].orange = orange; if (rouge !== null) tous[id].rouge = rouge; if (jours !== null) tous[id].jours = jours; if (choix) tous[id].choix = choix; }
    ecrireReglageApi_(u, "troupeau.seuils", JSON.stringify(tous), "Seuils cochés par Kevin pour les fiches sans seuil écrit (écran Santé · à régler).", "troupeau", 45000);
    journalApi_(u, "regle", "seuil " + id + " : " + (tous[id] ? JSON.stringify(tous[id]) : "effacé"));
    return { enregistre: true, cle: "troupeau.seuils", valeur: tous[id] || null };
  }
  throw new Error("Rien à enregistrer.");
}
