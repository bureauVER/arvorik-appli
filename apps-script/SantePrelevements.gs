/* =====================================================================
   Santé 2 (25/12/2026) – prélèvements de lait (C5) : le salarié note ses 2 pots, l'appli rappelle de les envoyer, puis
   montre le résultat. À coller comme fichier « SantePrelevements ». Onglet « Sante_prelevements » : une ligne par
   quartier (chaque quartier a ses 2 pots), créé au 1er usage. L'appli n'écrit rien dans Horizon.
   La famille du germe est CHOISIE par la personne, jamais déduite du texte. Conduite : Kevin ou la direction.
   Aucun traitement, aucune dose ici.
   ===================================================================== */
var PRELEV_ONGLET = "Sante_prelevements";
var PRELEV_ENTETES = ["Id", "Groupe", "Horodatage", "Fait le", "Qui", "Animal", "Quartier", "Motif", "Gravité", "CMT AVG", "CMT AVD", "CMT ARG", "CMT ARD",
  "Lait", "T° rectale", "T° vaginale", "Traitement commencé", "Lequel, quand", "Pot 1", "Pot 2", "Où pot 1", "Où pot 2", "Pot 2 au congélateur le",
  "Envoyé le", "Envoyé par", "Statut", "Reçu le", "Résultat", "Famille", "Germes", "Antibiogramme", "Conduite", "Décidée par", "Décidée le", "Id diagnostic"];
/* nom court de chaque colonne, dans le même ordre */
var PRELEV_CHAMPS = ["id", "groupe", "horodatage", "fait_le", "qui", "animal", "quartier", "motif", "gravite", "cmt_avg", "cmt_avd", "cmt_arg", "cmt_ard",
  "lait", "t_rectale", "t_vaginale", "traitement_commence", "traitement_lequel", "pot_1", "pot_2", "ou_pot_1", "ou_pot_2", "pot_2_congele_le",
  "envoye_le", "envoye_par", "statut", "recu_le", "resultat", "famille", "germes", "antibiogramme", "conduite", "decidee_par", "decidee_le", "id_diagnostic"];
var PRELEV_REGLAGES = [
  { cle: "sante.prelevement.attente_j", defaut: 7, titre: "Prélèvement : rappeler « résultat pas arrivé » après ce nombre de jours (proposition à valider par Kevin)" },
  { cle: "sante.prelevement.resultat_j", defaut: 30, titre: "Prélèvement : le diagnostic tient compte d'un prélèvement de moins de ce nombre de jours (proposition à valider par Kevin)" }
];
var PRELEV_QUARTIERS = ["AVG", "AVD", "ARG", "ARD"];
var PRELEV_MOTIFS = { clinique: "clinique", cellules_1m: "cellules_1m", "cellules>1m": "cellules_1m", echec: "echec", rechute: "rechute", cas_grave: "cas_grave", "cas grave": "cas_grave" };
var PRELEV_GRAVITES = { "1": "1", "2": "2", "3": "3", sans_signe: "sans_signe", "sans signe": "sans_signe" };
var PRELEV_RESULTATS = ["germe", "pas_de_pousse", "contamine"];
var PRELEV_FAMILLES = ["staph_dore", "str_agalactiae", "environnement", "gram_plus", "gram_moins", "autre"];
var PRELEV_CACHE = "sante_prelevements";

function santePrelevReglage_(i) {
  var r = PRELEV_REGLAGES[i];
  try { return typeof reglageApi_ === "function" ? reglageApi_(r.cle, r.defaut) : r.defaut; } catch (e) { return r.defaut; }
}
function santePrelevTz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }
function santePrelevMaintenant_() { return typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date(); }
/* « AAAA-MM-JJTHH:mm » à l'heure de la ferme */
function santePrelevIso_(d) { return Utilities.formatDate(d, santePrelevTz_(), "yyyy-MM-dd HH:mm").replace(" ", "T"); }
/* date ou date-heure reçue du téléphone → texte « AAAA-MM-JJ[THH:mm] » ; "" sinon */
function santePrelevDate_(v) {
  if (v instanceof Date) return santePrelevIso_(v);
  var s = String(v === null || v === undefined ? "" : v).replace(/^'/, "").trim();
  var m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(s);
  if (!m) return "";
  return /(Z|[+-]\d{2}:?\d{2})$/.test(s) && m[2] ? santePrelevIso_(new Date(s)) : m[1] + (m[2] ? "T" + m[2] : "");
}
function santePrelevLire_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(PRELEV_ONGLET);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 1500), d0 = sh.getLastRow() - n + 1;
  return sh.getRange(d0, 1, n, PRELEV_ENTETES.length).getValues().map(function (r, i) {
    var o = { _ligne: d0 + i };
    PRELEV_CHAMPS.forEach(function (c, j) {
      var x = r[j];
      o[c] = x instanceof Date ? santePrelevIso_(x) : String(x === null || x === undefined ? "" : x).replace(/^'/, "");
    });
    return o;
  }).filter(function (o) { return o.id; });
}
function santePrelevPublic_(o) { var p = {}; PRELEV_CHAMPS.forEach(function (c) { p[c] = o[c] || ""; }); p.pot2_congele_le = p.pot_2_congele_le; return p; }   // 2e nom : celui que lit le téléphone
function santePrelevLigne_(o) {
  return PRELEV_CHAMPS.map(function (c) {
    var x = o[c]; if (x === undefined || x === null || x === "") return "";
    if (c === "horodatage") return santePrelevMaintenant_();
    return "'" + String(x).slice(0, c === "antibiogramme" || c === "conduite" ? 1000 : 300);   // texte : la feuille ne change ni n'exécute rien
  });
}
function santePrelevMeme_(a, b) { return typeof santeMemeAnimal_ === "function" ? santeMemeAnimal_(a, b) : String(a) === String(b); }
function santePrelevDirection_(u) { return santeAttentionDirection_(u); }
function santePrelevViderCache_() { CacheService.getScriptCache().remove(PRELEV_CACHE); }
function santePrelevJours_(depuis) {
  var t = Date.parse(String(depuis || "").slice(0, 10) + "T00:00:00Z"), a = Date.parse(Utilities.formatDate(santePrelevMaintenant_(), santePrelevTz_(), "yyyy-MM-dd") + "T00:00:00Z");
  return isNaN(t) ? null : Math.round((a - t) / 864e5);
}

/* ---------- rappels (purs) ---------- */
function santePrelevRappels_(liste) {
  var out = [], maintenant = santePrelevIso_(santePrelevMaintenant_()), attente = Number(santePrelevReglage_(0)) || 7;
  var heures = function (d) {   // heures écoulées depuis « AAAA-MM-JJ[THH:mm] » (heure de la ferme)
    var t = function (x) { return Date.parse((x.length > 10 ? x.slice(0, 16) : x.slice(0, 10) + "T00:00") + ":00Z"); };
    var a = t(String(d || "")); return isNaN(a) ? 0 : (t(maintenant) - a) / 3600000;
  };
  var ajouter = function (o, type, texte) { out.push({ id: o.id, animal: o.animal, quartier: o.quartier, type: type, texte: o.quartier + ", " + texte }); };   // le téléphone écrit le numéro devant
  liste.forEach(function (o) {
    if (o.statut === "clos") return;
    if (o.resultat === "contamine") {
      var refait = liste.some(function (x) { return x !== o && x.quartier === o.quartier && santePrelevMeme_(x.animal, o.animal) && x.fait_le > o.fait_le; });
      if (!refait) ajouter(o, "refaire", "résultat contaminé. Refaire 2 pots.");
      return;
    }
    if (o.statut === "resultat") return;
    var h = heures(o.fait_le), gele = function (x) { return /cong/i.test(x); };
    if (o.statut === "fait" && h >= 24 && !gele(o.ou_pot_1) && !/clinique/i.test(o.ou_pot_1)) ajouter(o, "pot_1", "porter le pot 1, ou le congeler.");
    if (!o.pot_2_congele_le && !gele(o.ou_pot_2) && h >= 24) ajouter(o, "pot_2", "mettre le pot 2 au congélateur.");
    if (h >= attente * 24) ajouter(o, "attente", "résultat pas arrivé.");
  });
  return out;
}
/* ---------- actions (droit « sante ») ---------- */
function mod_sante_prelevements_(u, p) {
  var l = santePrelevLire_(), animal = String((p && p.animal) || "").trim();
  if (animal) l = l.filter(function (o) { return santePrelevMeme_(o.animal, animal); });
  return { liste: l.slice(-200).reverse().map(santePrelevPublic_), rappels: santePrelevRappels_(l) };
}
/* bloc « sante.prelevements » de « jour » : ouverts, ou de moins de 30 jours */
function santePrelevementsJour_(u) {
  var c = CacheService.getScriptCache(), s = c.get(PRELEV_CACHE), l = null;
  if (s) { try { l = JSON.parse(s); } catch (e) { l = null; } }
  if (!l) {
    l = santePrelevLire_();
    try { var t = JSON.stringify(l); if (t.length < 90000) c.put(PRELEV_CACHE, t, 120); } catch (e) { /* pas gardé */ }
  }
  var vivants = l.filter(function (o) { var j = santePrelevJours_(o.fait_le); return o.statut !== "clos" && (o.statut !== "resultat" || (j !== null && j < 30)); });
  return { liste: vivants.slice(-80).reverse().map(santePrelevPublic_), rappels: santePrelevRappels_(l) };
}
/* dernier prélèvement de chaque vache → pour le bloc « à prélever » : {cle: {fait_le, resultat}} */
function santePrelevementsDerniers_() {
  var out = {};
  try {
    santePrelevLire_().forEach(function (o) {
      var k = santeAttentionCle_(o.animal), e = out[k], res = o.resultat;
      if (!e || o.fait_le > e.fait_le) out[k] = { fait_le: o.fait_le, resultat: res, groupe: o.groupe };
      else if (o.groupe === e.groupe) e.resultat = res === "germe" || e.resultat === "germe" ? "germe" : !res || !e.resultat ? "" : res === "contamine" || e.resultat === "contamine" ? "contamine" : "pas_de_pousse";
    });
  } catch (e) { /* onglet illisible : on redemandera de prélever */ }
  return out;
}
/* rejouable : même id = rien de plus */
function mod_sante_prelevement_noter_(u, p) {
  p = p || {};
  var groupe = String(p.id || p._id || "").replace(/^'/, "").trim().slice(0, 60);
  if (!groupe) throw new Error("Prélèvement sans identifiant.");
  var animal = String(p.animal || "").replace(/^'/, "").trim().slice(0, 20);
  if (!animal) throw new Error("Numéro de la vache manquant.");
  var tous = santePrelevLire_(), deja = tous.filter(function (o) { return o.groupe === groupe; });
  if (deja.length) return { enregistre: true, deja: true, ids: deja.map(function (o) { return o.id; }) };
  var quartiers = (Array.isArray(p.quartiers) ? p.quartiers : []).map(function (q) { return String(q).toUpperCase(); })
    .filter(function (q, i, l) { return PRELEV_QUARTIERS.indexOf(q) >= 0 && l.indexOf(q) === i; });
  if (!quartiers.length) throw new Error("Choisis le quartier prélevé.");
  var bas = function (x) { return santeAttentionBas_(x); };
  var motif = PRELEV_MOTIFS[bas(p.motif)], gravite = PRELEV_GRAVITES[bas(p.gravite)];
  if (!motif) throw new Error("Choisis le motif.");
  if (!gravite) throw new Error("Choisis la gravité.");
  var maintenant = santePrelevMaintenant_(), fait = santePrelevDate_(p.fait_le || p.date_heure) || santePrelevIso_(maintenant);
  var cmt = p.cmt || {}, pots = p.pots || {};
  var t = function (x) { return x === null || x === undefined ? "" : typeof x === "boolean" ? (x ? "oui" : "non") : String(x); };
  var premier = function () { for (var i = 0; i < arguments.length; i++) if (arguments[i] !== undefined && arguments[i] !== null && arguments[i] !== "") return t(arguments[i]); return ""; };
  var sh = santeOnglet_(PRELEV_ONGLET, PRELEV_ENTETES), ids = [];
  quartiers.forEach(function (q) {
    var deux = Array.isArray(pots[q]) ? pots[q] : [], id = groupe + "-" + q, k = q.toLowerCase();
    var o = { id: id, groupe: groupe, horodatage: "x", fait_le: fait, qui: u.prenom, animal: animal, quartier: q, motif: motif, gravite: gravite,
      cmt_avg: premier(cmt.AVG, p.cmt_avg), cmt_avd: premier(cmt.AVD, p.cmt_avd), cmt_arg: premier(cmt.ARG, p.cmt_arg), cmt_ard: premier(cmt.ARD, p.cmt_ard),
      lait: premier(p.lait), t_rectale: premier(p.t_rectale, p.temperature_rectale), t_vaginale: premier(p.t_vaginale, p.temperature_vaginale),
      traitement_commence: premier(p.traitement_commence), traitement_lequel: premier(p.traitement_lequel, p.lequel),
      pot_1: premier(deux[0], p["pot_1_" + k]), pot_2: premier(deux[1], p["pot_2_" + k]),
      ou_pot_1: premier(p.ou_pot_1, p.conservation_pot_1), ou_pot_2: premier(p.ou_pot_2, p.conservation_pot_2), statut: "fait", id_diagnostic: premier(p.id_diagnostic) };
    sh.appendRow(santePrelevLigne_(o).map(caseApi_));
    ids.push(id);
  });
  santePrelevViderCache_();
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "prélèvement " + animal + " : " + quartiers.join(", ")); } catch (e) { /* rien */ }
  return { enregistre: true, ids: ids };
}
/* id = une ligne (un quartier) ; envoyé, congelé et clos acceptent aussi l'id du prélèvement entier */
function mod_sante_prelevement_suivre_(u, p) {
  p = p || {};
  var id = String(p.id || "").replace(/^'/, ""), ev = String(p.evenement || "");
  if (["envoye", "congele", "resultat", "clos"].indexOf(ev) < 0) throw new Error("Événement inconnu : envoyé, congelé, résultat ou clos.");
  var tous = santePrelevLire_(), lignes = tous.filter(function (o) { return o.id === id; });
  if (!lignes.length && ev !== "resultat") lignes = tous.filter(function (o) { return o.groupe === id; });
  if (!lignes.length) throw new Error("Prélèvement introuvable.");
  if (p._id && typeof dejaFaitApi_ === "function" && dejaFaitApi_(p._id)) return { prelevement: santePrelevPublic_(lignes[0]), deja: true };
  var maintenant = santePrelevIso_(santePrelevMaintenant_()), sh = santeOnglet_(PRELEV_ONGLET, PRELEV_ENTETES), dir = santePrelevDirection_(u);
  if ((p.conduite || p.decidee_par) && !dir) throw new Error("La conduite est notée par Kevin ou la direction.");
  var resultat = "", famille = "";
  if (ev === "resultat") {
    resultat = String(p.resultat || (p.conduite ? lignes[0].resultat : ""));
    if (PRELEV_RESULTATS.indexOf(resultat) < 0) throw new Error("Résultat : germe, pas de pousse ou contaminé.");
    famille = resultat === "germe" ? String(p.famille || lignes[0].famille || "") : "";
    if (famille && PRELEV_FAMILLES.indexOf(famille) < 0) throw new Error("Famille de germe inconnue.");
  }
  lignes.forEach(function (o) {
    if (ev === "envoye") { o.envoye_le = santePrelevDate_(p.envoye_le || p.date) || maintenant; o.envoye_par = u.prenom; if (o.statut === "fait") o.statut = "envoye"; }
    else if (ev === "congele") {
      if (String(p.pot || "2") === "1") o.ou_pot_1 = "congélateur";
      else { o.pot_2_congele_le = santePrelevDate_(p.date) || maintenant; o.ou_pot_2 = "congélateur"; }
    } else if (ev === "resultat") {
      o.statut = "resultat"; o.resultat = resultat; o.famille = famille; o.recu_le = santePrelevDate_(p.recu_le) || o.recu_le || maintenant.slice(0, 10);
      if (p.germes !== undefined) o.germes = String(p.germes);
      if (p.antibiogramme !== undefined) o.antibiogramme = String(p.antibiogramme);
      if (p.conduite) { o.conduite = String(p.conduite); o.decidee_par = String(p.decidee_par || u.prenom); o.decidee_le = santePrelevDate_(p.decidee_le || p.date_decision) || maintenant.slice(0, 10); }
    } else o.statut = "clos";
    var ligne = santePrelevLigne_(o); ligne[2] = sh.getRange(o._ligne, 3, 1, 1).getValue();   // horodatage d'origine gardé
    sh.getRange(o._ligne, 1, 1, ligne.length).setValues(casesApi_([ligne]));
  });
  santePrelevViderCache_();
  if (p._id && typeof marquerFaitApi_ === "function") marquerFaitApi_(p._id);
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "prélèvement " + lignes[0].animal + " : " + ev + (resultat ? " (" + resultat + ")" : "")); } catch (e) { /* rien */ }
  return { prelevement: santePrelevPublic_(lignes[0]) };
}
/* ---------- pour le diagnostic (Sante6.gs, sante6Animal_) : 3 faits de l'animal ---------- */
function santePrelevementAnimal_(a) {
  if (!a) return a;
  try {
    var max = Number(santePrelevReglage_(1)) || 30, q = String(a.quartier || a.quartier_alerte || "").toUpperCase();
    var l = santePrelevLire_().filter(function (o) { var j = santePrelevJours_(o.fait_le); return santePrelevMeme_(o.animal, a.numero) && j !== null && j < max; });
    if (PRELEV_QUARTIERS.indexOf(q) >= 0 && l.some(function (o) { return o.quartier === q; })) l = l.filter(function (o) { return o.quartier === q; });
    l.sort(function (x, y) { return x.fait_le < y.fait_le ? -1 : x.fait_le > y.fait_le ? 1 : 0; });
    var dernier = l[l.length - 1], groupe = dernier ? l.filter(function (o) { return o.groupe === dernier.groupe; }) : [];
    var un = function (f) { return groupe.some(f); };
    a.resultat_labo = !dernier ? "aucun" : un(function (o) { return o.resultat === "germe"; }) ? "germe" : un(function (o) { return !o.resultat; }) ? "attente"
      : un(function (o) { return o.resultat === "contamine"; }) ? "contamine" : "pas_de_pousse";
    a.resultat_labo_recu = a.resultat_labo !== "aucun" && a.resultat_labo !== "attente";
    a.prelevement_le = dernier ? dernier.fait_le : null;
  } catch (e) { a.resultat_labo = null; a.resultat_labo_recu = null; a.prelevement_le = null; }   // illisible : la question est posée
  return a;
}
