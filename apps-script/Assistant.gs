/* =====================================================================
   Module Assistant (v0.5) – côté base de la ferme. Aucun prix, aucune donnée de la ferme dans ce fichier.
   L'assistant (bouton micro) répond par RÈGLES, sans IA externe. Ce fichier lui donne en UN appel ce qu'il faut
   pour répondre, avec les MÊMES droits que les écrans (un salarié qui n'a pas les stocks ne les a pas par l'assistant) :
     assistant.contexte {quoi: stocks | planning | protocoles | revoir | tout, jour: AAAA-MM-JJ}
     assistant.noter    {phrase, intention}  phrase PAS COMPRISE → onglet « Assistant phrases » (pour améliorer les règles)
     assistant.phrases  {pasComprises}       Kevin seulement : 100 dernières lignes de l'onglet
   Les SAISIES (plein GNR, refus, consigne) ne passent PAS par ici : le téléphone appelle les actions des modules
   (gnr.plein, refus.enregistrer, consignes.creer ou messages.envoyer), qui font leurs contrôles elles-mêmes.
   Jamais de prix ni de MCA : aucun appel à la Partie Kevin ; tout champ ou texte qui parle d'argent est retiré.
   Fonctions lues si elles existent (autres fichiers .gs) : mel_chauffeurInfo_, mel_planningRoles_ (Melangeuse.gs),
   stocksEtat_ (Stocks.gs), santePropriete_, santeExclu_, mod_sante_jour_ (Sante.gs), santeApi_ (Api.gs, liste du matin),
   et les crochets v0.5 : sante_aRevoir_(u) (Santé : suivi après soin), journee_tachesPour_(u, jour) (socle : Ma journée).
   ===================================================================== */
var ASSISTANT_ONGLET = "Assistant phrases";
var ASSISTANT_ENTETES = ["Horodatage", "Prénom", "Rôle", "Phrase", "Intention"];
var ASSISTANT_PRIX = /€|\b(prix|mca|marges?|co[uû]ts?|montants?|tarifs?|euros?|factur\w*)\b/i;
var ASSISTANT_CLES_PRIX = /prix|cout|coût|montant|mca|marge|tarif|euro|factur/i;
var ASSISTANT_SANTE_FERMEE = "Le module santé n'est pas ouvert pour toi. Une vache malade : appelle Kevin.";

/* rôles par défaut (mêmes que modules/assistant.js) : pas les nutritionnistes */
function mod_assistant_roles_() { return ["salarie", "chauffeur", "kevin"]; }

/* ---------- assistant.contexte ---------- */
function mod_assistant_contexte_(u, p) {
  if (String(u.role) === "nutritionniste") throw new Error("L'assistant n'est pas ouvert pour les nutritionnistes.");
  p = p || {};
  var quoi = String(p.quoi || "tout"), auj = Utilities.formatDate(new Date(), assistantTz_(), "yyyy-MM-dd");
  var jour = /^\d{4}-\d{2}-\d{2}$/.test(String(p.jour || "")) ? String(p.jour) : auj;
  var tout = quoi === "tout", out = { quoi: quoi, aujourdhui: auj };
  if (tout || quoi === "planning") out.planning = assistantEssai_(function () { return assistantPlanning_(u, jour, auj); });
  if (tout || quoi === "stocks") out.stocks = assistantEssai_(function () { return assistantStocks_(u); });
  if (tout || quoi === "protocoles") out.protocoles = assistantEssai_(function () { return assistantProtocoles_(u); });
  if (tout || quoi === "revoir") out.revoir = assistantEssai_(function () { return assistantRevoir_(u); });
  return assistantSansPrix_(out);
}

/* ---------- assistant.noter : phrases pas comprises ---------- */
function mod_assistant_noter_(u, p) {
  var on = typeof reglageApi_ === "function" ? reglageApi_("assistant.noter_phrases", true) : true;
  if (on === false || /^(non|false|0)$/i.test(String(on))) return { note: false };
  var phrase = assistantTexte_(p && p.phrase, 300);
  if (!phrase) return { note: false };
  ongletApi_(ASSISTANT_ONGLET, ASSISTANT_ENTETES)
    .appendRow([new Date(), u.prenom, u.role, assistantCellule_(phrase), assistantCellule_(assistantTexte_(p.intention, 40))]);
  return { note: true };
}

/* ---------- assistant.phrases : Kevin seulement ---------- */
function mod_assistant_phrases_(u, p) {
  kevinSeulApi_(u);
  var sh = SpreadsheetApp.getActive().getSheetByName(ASSISTANT_ONGLET);
  if (!sh || sh.getLastRow() < 2) return { phrases: [] };
  var n = Math.min(sh.getLastRow() - 1, 100), tz = assistantTz_();
  var v = sh.getRange(sh.getLastRow() - n + 1, 1, n, ASSISTANT_ENTETES.length).getValues(), out = [];
  for (var i = v.length - 1; i >= 0; i--) {
    var r = v[i];
    if (p && p.pasComprises && String(r[4]) && String(r[4]) !== "inconnu") continue;
    out.push({ quand: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, "dd/MM HH:mm") : String(r[0]), prenom: String(r[1]), phrase: String(r[3]).replace(/^'/, ""), intention: String(r[4]) });
  }
  return { phrases: out };
}

/* ---------- sources ---------- */
function assistantPlanning_(u, jour, auj) {
  var res = { jour: jour, roles: {}, chauffeur: "", source: "" };
  if (jour === auj && typeof mel_chauffeurInfo_ === "function") {
    var ci = mel_chauffeurInfo_() || {};
    res.roles = ci.roles || {}; res.chauffeur = ci.prenom || ""; res.source = ci.rolesSource || ci.source || "";
    if (ci.planningErreur) res.erreur = ci.planningErreur;
  } else if (typeof mel_planningRoles_ === "function") {
    var pl = mel_planningRoles_(jour) || {};
    res.roles = pl.roles || {}; res.source = pl.source || "";
    if (pl.erreur) res.erreur = pl.erreur;
  } else res.erreur = "planning pas relié (Melangeuse.gs absent)";
  /* tâches de « Ma journée » (socle v0.5), si le socle les donne */
  if (typeof journee_tachesPour_ === "function") {
    try { res.taches = (journee_tachesPour_(u, jour) || []).map(function (t) { return { prenom: String(t.prenom || ""), texte: assistantTexte_(t.texte || t.titre, 160), fait: !!t.fait, reportee: !!t.reportee }; }); }
    catch (e) { /* Ma journée indisponible : les rôles suffisent */ }
  }
  return res;
}
function assistantStocks_(u) {
  if (!assistantDroit_(u, "stocks")) return { refuse: "Tu n'as pas accès aux stocks. Demande à Kevin." };
  if (typeof stocksEtat_ !== "function") return { refuse: "Le module Stocks n'est pas installé dans la base." };
  var e = stocksEtat_(u, {}) || {};
  var silo = function (s) {
    return { nom: String(s.nom || s.id || ""), lieu: String(s.lieu || ""), joursRestants: assistantNombre_(s.joursRestants), rupture: s.rupture || null,
      commanderAvant: s.commanderAvant || null, niveau: String(s.niveau || "inconnu"), delaiInconnu: !!s.delaiInconnu };
  };
  return {
    aujourdhui: e.aujourdhui || "",
    silos: (e.silos || []).map(silo),
    cellules: (e.cellules || []).map(silo),
    couloirs: (e.couloirs || []).map(function (c) { return { nom: String(c.nom || c.id || ""), joursRestants: assistantNombre_(c.joursRestants), mois: assistantNombre_(c.mois), ferme: !!c.ferme }; })
  };
}
function assistantProtocoles_(u) {
  if (!assistantDroit_(u, "sante")) return { refuse: ASSISTANT_SANTE_FERMEE };
  if (typeof santePropriete_ !== "function") return { refuse: "Le module Santé n'est pas installé dans la base." };
  var f = DriveApp.getFileById(santePropriete_("SANTE_BASE_FICHIER", true));
  var version = String(f.getLastUpdated().getTime()), cache = CacheService.getScriptCache(), k = "assistant_fiches_" + version, c = cache.get(k), out;
  if (c) out = JSON.parse(c);
  else {
    var b = JSON.parse(f.getBlob().getDataAsString("UTF-8"));
    var fiche = function (x) { return { id: String(x.id || ""), titre: assistantTexte_(x.titre, 160), statut: assistantTexte_(x.statut || "", 80), population: x.population || [] }; };
    out = {
      fiches: [].concat(b.protocoles_valides || [], b.protocoles_pr || []).map(fiche),
      signes: (b.signes || []).map(function (s) { return { id: String(s.id || ""), nom: assistantTexte_(s.nom, 160), population: s.population || [] }; }),
      exclus: (((b.reglages || {}).acces || {}).exclus || [])
    };
    try { cache.put(k, JSON.stringify(out), 3600); } catch (e) { /* trop gros pour le cache : tant pis */ }
  }
  if (typeof santeExclu_ === "function" && santeExclu_(u, { reglages: { acces: { exclus: out.exclus || [] } } })) return { refuse: ASSISTANT_SANTE_FERMEE };
  return { fiches: out.fiches, signes: out.signes };   // NOMS seulement : jamais de dose ni de produit
}
function assistantRevoir_(u) {
  if (!assistantDroit_(u, "sante")) return { refuse: ASSISTANT_SANTE_FERMEE };
  if (typeof santeExclu_ === "function" && santeExclu_(u, null)) return { refuse: ASSISTANT_SANTE_FERMEE };
  var liste = [], source = "";
  /* 1. suivi après soin (Santé v0.5) */
  if (typeof sante_aRevoir_ === "function") { liste = (sante_aRevoir_(u) || []).map(assistantAnimal_); source = "suivi après soin"; }
  else if (typeof mod_sante_a_revoir_ === "function") {
    var r = mod_sante_a_revoir_(u, {}) || {};
    liste = (r.liste || r.donnees || r.animaux || []).map(assistantAnimal_); source = "suivi après soin";
  }
  /* 2. animaux signalés aujourd'hui dans l'appli (orange, rouge, jaune) */
  if (!liste.length && typeof mod_sante_jour_ === "function") {
    ((mod_sante_jour_(u, {}) || {}).passages || []).forEach(function (x) {
      if (!/rouge|orange|jaune/.test(String(x.niveau || ""))) return;
      liste.push({ animal: String(x.animal || ""), type: /veau/i.test(String(x.signe || "")) ? "veau" : "vache", motif: assistantTexte_(x.signe, 120),
        niveau: String(x.niveau), quand: "signalé à " + String(x.heure || "") + (x.prenom ? " par " + x.prenom : "") });
    });
    if (liste.length) source = "signalés aujourd'hui dans l'appli";
  }
  /* 3. liste santé du matin (lecture des exports Horizon), si elle existe */
  if (!liste.length && typeof santeApi_ === "function" && typeof santeListeFichier_ === "function" && santeListeFichier_()) {
    var s = santeApi_() || {};
    if (!s.erreur) (s.vaches || []).slice(0, 30).forEach(function (v) {
      liste.push({ animal: String(v.numero || ""), type: "vache", motif: (v.pourquoi || []).slice(0, 2).join(", "),
        niveau: v.niveau >= 40 ? "rouge" : v.niveau >= 15 ? "orange" : "jaune", quand: "liste du matin" });
    });
    if (liste.length) source = "liste santé du matin";
  }
  return { liste: liste, source: source };
}

/* ---------- outils ---------- */
function assistantTz_() { try { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; } catch (e) { return "Europe/Paris"; } }
function assistantDroit_(u, mod) { return typeof droitModuleApi_ !== "function" || droitModuleApi_(u, mod); }
function assistantEssai_(f) { try { return f(); } catch (e) { return { refuse: "Pas disponible pour l'instant : " + String((e && e.message) || e).slice(0, 160) }; } }
function assistantTexte_(v, n) { return String(v === null || v === undefined ? "" : v).replace(/\s+/g, " ").trim().slice(0, n || 200); }
/* une phrase qui commence par = + - @ ne doit pas devenir une formule dans le tableur */
function assistantCellule_(s) { s = String(s || ""); return /^[=+\-@]/.test(s) ? "'" + s : s; }
function assistantNombre_(v) { if (v === null || v === undefined || v === "") return null; var n = Number(v); return isFinite(n) ? n : null; }
function assistantAnimal_(x) {
  x = x || {};
  return { animal: String(x.animal || x.numero || ""), type: /veau/i.test(String(x.type || x.population || "")) ? "veau" : "vache",
    motif: assistantTexte_(x.motif || x.signe || x.maladie || "", 140), niveau: String(x.niveau || "jaune"),
    quand: assistantTexte_(x.quand || x.date || "", 60), fiche: assistantTexte_(x.fiche || "", 60) };
}
/* garde-fou : retire tout champ « prix / coût / MCA… » et tout texte qui parle d'argent */
function assistantSansPrix_(o) {
  if (Object.prototype.toString.call(o) === "[object Array]") return o.map(assistantSansPrix_);
  if (o && typeof o === "object" && !(o instanceof Date)) {
    var r = {};
    for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && !ASSISTANT_CLES_PRIX.test(k)) r[k] = assistantSansPrix_(o[k]);
    return r;
  }
  if (typeof o === "string" && ASSISTANT_PRIX.test(o)) return "";
  return o;
}
