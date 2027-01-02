/* =====================================================================
   Santé 2 (25/12/2026) – règles de groupe (A6) : « tu l'expliques une fois, l'appli propose de l'appliquer aux
   autres, tu valides en 1 clic ». À coller comme fichier « SanteRegles » (avec SanteAttention.gs et SanteSignes.gs).
   Onglet « Sante_regles », créé au 1er usage. Une règle n'enlève que ses motifs, jamais un signe grave, et elle a
   toujours une date de fin. Valider, refuser, annuler : Kevin ou la direction, contrôlé ici.
   ===================================================================== */
var REGLES_ONGLET = "Sante_regles";
var REGLES_ENTETES = ["Id", "Créée le", "Id note", "Proposée d'après", "Texte", "Critère", "Animaux", "Motifs", "Début", "Fin",
  "Condition de fin", "Statut", "Décidée par", "Décidée le", "Annulée par", "Annulée le", "Origine", "Exclus"];
var REGLES_MOTIFS = ["retard_robot", "lait", "rumination", "ingestion", "perf_fraiche", "inactivite_fraiche"];
var REGLES_CACHE = "sante_regles";
var REGLES_MAX_J = 60;

function santeReglesLire_() {
  var c = CacheService.getScriptCache(), s = c.get(REGLES_CACHE);
  if (s) { try { return JSON.parse(s); } catch (e) { /* relu */ } }
  var sh = SpreadsheetApp.getActive().getSheetByName(REGLES_ONGLET), out = [];
  if (sh && sh.getLastRow() > 1) {
    var t = function (x) { return String(x === null || x === undefined ? "" : x).replace(/^'/, ""); };
    var jour = function (x) { return x instanceof Date ? Utilities.formatDate(x, santeAttentionTz_(), "yyyy-MM-dd") : santeSignesJour_(t(x)); };
    var liste = function (x) { return t(x).split(",").filter(String); };
    var n = Math.min(sh.getLastRow() - 1, 500), d0 = sh.getLastRow() - n + 1;
    sh.getRange(d0, 1, n, REGLES_ENTETES.length).getValues().forEach(function (r, i) {
      if (!r[0]) return;
      out.push({ _ligne: d0 + i, id: t(r[0]), id_note: t(r[2]), dapres: t(r[3]), texte: t(r[4]), critere: t(r[5]), animaux: liste(r[6]), motifs: liste(r[7]),
        debut: jour(r[8]), fin: jour(r[9]), condition_fin: t(r[10]), statut: t(r[11]), decidee_par: t(r[12]), annulee_par: t(r[14]), origine: t(r[16]), exclus: liste(r[17]) });
    });
  }
  try { c.put(REGLES_CACHE, JSON.stringify(out), 120); } catch (e) { /* pas gardé */ }
  return out;
}
function santeAttentionTz_() { try { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); } catch (e) { return "Europe/Paris"; } }
function santeReglesAujourdhui_() { return Utilities.formatDate(santeSignesMaintenant_(), santeAttentionTz_(), "yyyy-MM-dd"); }
/* active et pas dépassée (dépassée = « finie ») */
function santeRegleStatut_(r) { return r.statut === "active" && r.fin && r.fin < santeReglesAujourdhui_() ? "finie" : r.statut; }
function santeReglesActives_() { return santeReglesLire_().filter(function (r) { return santeRegleStatut_(r) === "active" && !!r.fin; }); }
function santeReglePublique_(r) {
  return { id: r.id, texte: r.texte, critere: r.critere, animaux: r.animaux, motifs: r.motifs, debut: r.debut, fin: r.fin, condition_fin: r.condition_fin,
    statut: santeRegleStatut_(r), dapres: r.dapres, origine: r.origine, decidee_par: r.decidee_par, annulee_par: r.annulee_par };
}
/* la règle (active) vaut-elle pour cette vache ? */
function santeRegleConcerne_(r, v, appr, jour) {
  if (r.debut && jour && jour < santeSignesPlus_(r.debut, -1)) return false;   // liste d'avant la règle (au plus la veille)
  var k = santeAttentionCle_(v.numero), a = function (l) { return (l || []).some(function (n) { return santeAttentionCle_(n) === k; }); };
  if (a(r.exclus)) return false;
  if (r.critere !== "apprentissage") return a(r.animaux);
  var x = v.v6 || {};
  if (x.apprend_robot === false || x.apprentissage_fini_le) return false;                       // s'éteint vache par vache
  if (santeSignesJoursOk_(x.traites_3j, santeSignesReglages_()) >= santeSignesReglages_().apprentissage_jours) return false;
  if (x.apprend_robot !== true) return a(r.animaux);
  return a(r.animaux) || (!!r.origine && santeAttentionBas_(x.origine) === santeAttentionBas_(r.origine));
}

/* ---------- proposer, d'après une note comprise qui parle de plusieurs vaches ---------- */
function santeRegleMots_(texte) {
  var t = santeAttentionBas_(texte), motifs = [];
  if (!/\b(les vaches|ces vaches|les autres|les genisses|les primipares|primipares|toutes|tous|lot|groupe|plessala)\b/.test(t)) return null;
  if (/robot|venir|vient pas|viennent pas|venue|pousser/.test(t)) motifs = ["retard_robot"];
  else if (/ration|silo|ensilage/.test(t)) motifs = ["lait", "rumination", "ingestion"];
  if (!motifs.length) return null;
  return { motifs: motifs, apprentissage: motifs[0] === "retard_robot" && /plessala|apprend|apprentissage|connaissent pas|connait pas|decouvr|primipare/.test(t),
    origine: /plessala/.test(t) ? "plessala" : "" };
}
/* appelé à la fin de santeAttentionNote_ ; pose rep.regle_proposee (Kevin et la direction seulement) */
function santeRegleProposer_(u, p, rep) {
  if (!rep || rep.statut !== "compris" || /grave|reforme_depart/.test(String(rep.categorie || "")) || (rep.actions || []).indexOf("couper_alertes") >= 0) return null;
  var texte = String(rep.texte_propre || p.texte || "").slice(0, 300), m = santeRegleMots_(texte + " " + String(p.texte || ""));
  if (!m) return null;
  var animal = santeAttentionCle_(p.animal || rep.animal), id_note = String(rep.note_id || "").slice(0, 80), toutes = santeReglesLire_();
  var L = santeAttentionListe_(), vaches = [].concat((L && L.vaches) || [], (L && L.a_pousser) || []);
  var moi = vaches.filter(function (v) { return santeAttentionCle_(v.numero) === animal; })[0] || { numero: animal };
  var origine = m.origine || String((moi.v6 && moi.v6.origine) || ""), critere = m.apprentissage ? "apprentissage" : "animaux";
  var meme = toutes.filter(function (r) {
    return (id_note && r.id_note === id_note) || (["proposee", "active"].indexOf(santeRegleStatut_(r)) >= 0 && r.motifs.join() === m.motifs.join() && r.critere === critere && r.origine === (critere === "apprentissage" ? origine : ""));
  })[0];
  if (meme) return null;
  var animaux = vaches.filter(function (v) {
    var x = v.v6 || {};
    if (critere !== "apprentissage") return !!(moi.v6 && moi.v6.lot && x.lot === moi.v6.lot);
    if (x.apprend_robot === true) return !origine || santeAttentionBas_(x.origine) === santeAttentionBas_(origine);
    if (x.apprend_robot === false) return false;
    return (v.pourquoi || []).some(function (t) { return /plessala/.test(santeAttentionBas_(t)); });
  }).map(function (v) { return santeAttentionCle_(v.numero); });
  if (animaux.indexOf(animal) < 0 && !(critere === "apprentissage" && moi.v6 && moi.v6.apprend_robot === false)) animaux.unshift(animal);   // la vache de la note est toujours cochée
  var debut = santeReglesAujourdhui_(), R = santeSignesReglages_();
  var r = { id: "rg_" + santeSignesMaintenant_().getTime().toString(36) + toutes.length, id_note: id_note, dapres: animal, texte: texte, critere: critere, animaux: animaux,
    motifs: m.motifs, debut: debut, fin: santeSignesPlus_(debut, Math.min(REGLES_MAX_J, Number(R.regles_duree_j) || 21)),
    condition_fin: critere === "apprentissage" ? "fin_apprentissage" : "date", statut: "proposee", origine: critere === "apprentissage" ? origine : "", exclus: [] };
  santeReglesEcrire_(r);
  if (santeAttentionDirection_(u)) rep.regle_proposee = santeReglePublique_(r);
  return r;
}
function santeReglesEcrire_(r) {
  var sh = typeof santeOnglet_ === "function" ? santeOnglet_(REGLES_ONGLET, REGLES_ENTETES) : ongletApi_(REGLES_ONGLET, REGLES_ENTETES);
  var t = function (x) { return x ? "'" + x : ""; };
  var l = [r.id, r._cree || new Date(), t(r.id_note), t(r.dapres), r.texte, r.critere, t(r.animaux.join(",")), r.motifs.join(","), t(r.debut), t(r.fin),
    r.condition_fin, r.statut, r.decidee_par || "", r.decidee_le || "", r.annulee_par || "", r.annulee_le || "", r.origine || "", t((r.exclus || []).join(","))];
  if (r._ligne) {   // on garde la date de création
    l[1] = sh.getRange(r._ligne, 2, 1, 1).getValue();
    sh.getRange(r._ligne, 1, 1, l.length).setValues(casesApi_([l]));
  } else sh.appendRow(l.map(caseApi_));
  CacheService.getScriptCache().remove(REGLES_CACHE);
}

/* ---------- actions (droit « sante ») ---------- */
function mod_sante_regles_(u, p) {
  if (!santeAttentionDirection_(u)) throw new Error("Réservé à Kevin et à la direction.");
  var l = santeReglesLire_().map(santeReglePublique_);
  return { regles: l.filter(function (r) { return r.statut !== "proposee"; }).reverse(), proposees: l.filter(function (r) { return r.statut === "proposee"; }) };
}
function mod_sante_regle_decider_(u, p) {
  if (!santeAttentionDirection_(u)) throw new Error("Réservé à Kevin et à la direction.");
  p = p || {};
  var r = santeReglesLire_().filter(function (x) { return x.id === String(p.id || ""); })[0], d = String(p.decision || "");
  if (!r) throw new Error("Règle introuvable.");
  if (["valider", "refuser", "annuler"].indexOf(d) < 0) throw new Error("Choisis : valider, refuser ou annuler.");
  if (p._id && typeof dejaFaitApi_ === "function" && dejaFaitApi_(p._id)) return { regle: santeReglePublique_(r), deja: true };
  if (d === "annuler" ? r.statut !== "active" : r.statut !== "proposee") throw new Error("Cette règle est déjà " + santeRegleStatut_(r) + ".");
  var maintenant = santeSignesMaintenant_(), aujourdhui = santeReglesAujourdhui_();
  if (d === "annuler") { r.statut = "annulee"; r.annulee_par = u.prenom; r.annulee_le = maintenant; }
  else {
    r.decidee_par = u.prenom; r.decidee_le = maintenant;
    if (d === "refuser") r.statut = "refusee";
    else {
      if (Array.isArray(p.animaux)) {
        var choisis = p.animaux.slice(0, 200).map(santeAttentionCle_).filter(String);
        r.exclus = r.animaux.filter(function (n) { return choisis.indexOf(santeAttentionCle_(n)) < 0; });
        r.animaux = choisis;
      }
      if (r.critere === "animaux" && !r.animaux.length) throw new Error("Coche au moins une vache.");
      var duree = Number(santeSignesReglages_().regles_duree_j) || 21;
      var fin = p.fin ? santeSignesJour_(p.fin) : santeSignesPlus_(aujourdhui, Math.min(REGLES_MAX_J, duree));
      if (!fin || fin < aujourdhui) throw new Error("Il faut une date de fin, à partir d'aujourd'hui.");
      if (fin > santeSignesPlus_(aujourdhui, REGLES_MAX_J)) throw new Error("Date de fin trop loin : " + REGLES_MAX_J + " jours au plus.");
      r.statut = "active"; r.debut = aujourdhui; r.fin = fin;
    }
  }
  santeReglesEcrire_(r);
  if (p._id && typeof marquerFaitApi_ === "function") marquerFaitApi_(p._id);
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "règle de groupe " + r.id + " : " + r.statut); } catch (e) { /* rien */ }
  return { regle: santeReglePublique_(r) };
}
