/* =====================================================================
   Santé 2 (25/12/2026) – retour à J+3 (C6) : « trois jours après, une question, un clic : guérie, pas guérie, autre
   chose ». À coller comme fichier « SanteRetours ». Onglet « Sante_retours », créé au 1er usage.
   Ne lance aucun traitement. Ferme le contrôle J3 du même soin s'il est dû (guérie → mieux, pas guérie → pareil).
   ===================================================================== */
var RETOURS_ONGLET = "Sante_retours";
var RETOURS_ENTETES = ["Id", "Horodatage", "Animal", "Source", "Id source", "Carte", "Jour", "Réponse", "Texte", "Par"];
var RETOURS_REGLAGES = [
  { cle: "sante.retour.jour", defaut: 3, titre: "Retour après un soin : demander à partir de ce nombre de jours" },
  { cle: "sante.retour.fin_j", defaut: 7, titre: "Retour après un soin : ne plus demander après ce nombre de jours (proposition à valider par Kevin)" }
];
var RETOURS_REPONSES = ["guerie", "pas_guerie", "autre"];
var RETOURS_CACHE = "sante_retours_dus";

function santeRetourReglage_(i) {
  var r = RETOURS_REGLAGES[i];
  try { var v = typeof reglageApi_ === "function" ? Number(reglageApi_(r.cle, r.defaut)) : r.defaut; return v > 0 ? v : r.defaut; } catch (e) { return r.defaut; }
}
function santeRetourTz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }
function santeRetourJour_(d) { return Utilities.formatDate(d, santeRetourTz_(), "yyyy-MM-dd"); }
function santeRetourLignes_(nom, nc, max) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, max);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, nc).getValues();
}
var RETOURS_PAR_JOUR = 3;
/* questions à poser aujourd'hui : 3 au plus par jour (celles déjà répondues comptent), les plus anciennes d'abord. Pas de
   « guérie ? » quand le suivi par Horizon répond déjà (guérie), ni quand la vache est de toute façon à voir (APPLI-18). */
function santeRetoursCalculer_() {
  var l = santeRetoursCandidats_();
  if (typeof santeSuiviPour_ !== "function") return l;
  var sait = {};
  try {
    var s = santeSuiviPour_(null);
    [].concat((s.suivies || []).filter(function (x) { return x.etat === "guerie"; }), s.a_revoir || [], s.degradees || []).forEach(function (x) { sait[santeAttentionCle_(x.animal)] = 1; });
  } catch (e) { sait = {}; }
  var auj = santeRetourJour_(typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date());
  var faites = santeRetourLignes_(RETOURS_ONGLET, RETOURS_ENTETES.length, 1500).filter(function (r) { return r[1] && typeof r[1].getTime === "function" && santeRetourJour_(r[1]) === auj; }).length;
  return l.filter(function (x) { return !sait[santeAttentionCle_(x.animal)]; })
    .sort(function (a, b) { return a.depuis.localeCompare(b.depuis); }).slice(0, Math.max(0, RETOURS_PAR_JOUR - faites));
}
/* toutes les questions possibles : [{id, animal, source, id_source, titre, depuis}] */
function santeRetoursCandidats_() {
  var t = function (x) { return String(x === null || x === undefined ? "" : x).replace(/^'/, ""); };
  var jourDe = function (x) { if (x instanceof Date) return santeRetourJour_(x); var m = /^(\d{4}-\d{2}-\d{2})/.exec(t(x)); return m ? m[1] : ""; };
  var auj = santeRetourJour_(typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date());
  var j0 = santeRetourReglage_(0), j1 = santeRetourReglage_(1);
  var age = function (d) { var a = Date.parse(d + "T00:00:00Z"), b = Date.parse(auj + "T00:00:00Z"); return isNaN(a) ? -1 : Math.round((b - a) / 864e5); };
  var repondus = {};
  santeRetourLignes_(RETOURS_ONGLET, RETOURS_ENTETES.length, 1500).forEach(function (r) { repondus[t(r[0])] = 1; });
  var noms = {};
  try { if (typeof santeSoinsLire_ === "function") santeSoinsLire_(600).forEach(function (s) { noms[s.id] = String(s.probleme_nom || s.probleme || ""); }); } catch (e) { /* code de la carte */ }
  var out = [], avecSoin = {};
  var ajouter = function (source, idSource, animal, carte, jour, titre) {
    var id = "r_" + source + "_" + idSource, a = age(jour);
    if (!animal || repondus[id] || a < j0 || a > j1) return;
    out.push({ id: id, animal: animal, source: source, id_source: idSource, titre: titre, depuis: jour });
  };
  var jj = function (d) { return d.slice(8, 10) + "/" + d.slice(5, 7); };
  /* Sante6_soins : colonnes légères (Id soin, Créé le, Prénom, Animal, Catégorie, Carte, Id diagnostic, …, Statut en 10e) */
  santeRetourLignes_("Sante6_soins", 10, 800).forEach(function (r) {
    var id = t(r[0]), diag = t(r[6]), statut = t(r[9]);
    if (diag) avecSoin[diag] = 1;
    if (!id || /annul|arrêt|arret/i.test(statut)) return;
    var jour = jourDe(r[1]), animal = t(r[3]);
    ajouter("soin", id, animal, t(r[5]), jour, animal + " · " + (noms[id] || t(r[5]) || "soin") + ", soignée le " + jj(jour));
  });
  /* Sante6_traces : la dernière ligne d'un diagnostic fait foi ; fini et sans soin */
  var traces = {};
  santeRetourLignes_("Sante6_traces", 11, 1200).forEach(function (r) { var id = t(r[1]); if (id) traces[id] = r; });
  Object.keys(traces).forEach(function (id) {
    var r = traces[id];
    if (t(r[6]) !== "fini" || avecSoin[id] || t(r[5]) === "T") return;
    var jour = jourDe(r[0]), animal = t(r[3]);
    ajouter("diagnostic", id, animal, t(r[10]), jour, animal + " · diagnostic du " + jj(jour));
  });
  return out;
}
function santeRetoursDus_() {
  var c = CacheService.getScriptCache(), s = c.get(RETOURS_CACHE);
  if (s) { try { return JSON.parse(s); } catch (e) { /* relu */ } }
  var out = santeRetoursCalculer_();
  try { c.put(RETOURS_CACHE, JSON.stringify(out), 120); } catch (e) { /* pas gardé */ }
  return out;
}
function mod_sante_retours_(u, p) { return { dus: santeRetoursCalculer_() }; }
function mod_sante_retour_noter_(u, p) {
  p = p || {};
  var id = String(p.id || ""), rep = String(p.reponse || "");
  if (RETOURS_REPONSES.indexOf(rep) < 0) throw new Error("Choisis : guérie, pas guérie ou autre chose.");
  var deja = santeRetourLignes_(RETOURS_ONGLET, RETOURS_ENTETES.length, 1500).some(function (r) { return String(r[0]) === id; });
  if (deja) return { enregistre: true, deja: true };
  var m = /^r_(soin|diagnostic)_(.+)$/.exec(id);
  if (!m) throw new Error("Question introuvable.");
  /* la question peut arriver après le 7e jour (téléphone resté hors réseau) : la réponse est quand même gardée */
  var du = santeRetoursCandidats_().filter(function (x) { return x.id === id; })[0] || null, animal = du ? du.animal : "", carte = "";
  var soin = m[1] === "soin" && typeof santeSoinTrouver_ === "function" ? santeSoinTrouver_(m[2]) : null;
  if (soin) { animal = animal || soin.animal; carte = soin.fiche || ""; }
  if (!animal) santeRetourLignes_(m[1] === "soin" ? "Sante6_soins" : "Sante6_traces", 4, 1200).forEach(function (r) {
    if (String(r[m[1] === "soin" ? 0 : 1]) === m[2]) animal = String(r[3]).replace(/^'/, "");
  });
  if (!animal) throw new Error("Question introuvable.");
  var maintenant = typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date();
  var age = du ? Math.round((Date.parse(santeRetourJour_(maintenant) + "T00:00:00Z") - Date.parse(du.depuis + "T00:00:00Z")) / 864e5) : "";
  var texte = String(p.texte === undefined || p.texte === null ? "" : p.texte).slice(0, 500);
  santeOnglet_(RETOURS_ONGLET, RETOURS_ENTETES).appendRow([id, maintenant, "'" + animal, m[1], "'" + m[2], carte, age, rep, texte ? "'" + texte : "", u.prenom].map(caseApi_));
  CacheService.getScriptCache().remove(RETOURS_CACHE);
  /* le contrôle J3 du même soin, s'il est dû : pas de double question */
  if (soin && rep !== "autre" && typeof mod_sante_controle_ === "function") {
    try {
      var j = santeRetourReglage_(0), auj = santeRetourJour_(maintenant);
      var prevu = (soin.controles || []).filter(function (c) { return c.j === j && c.date <= auj; })[0];
      var fait = santeControlesLire_().some(function (c) { return c.soin === soin.id && c.j === j; });
      if (prevu && !fait) mod_sante_controle_(u, { soin: soin.id, j: j, etat: rep === "guerie" ? "mieux" : "pareil", remarque: texte });
    } catch (e) { try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "contrôle J3 non fermé " + animal); } catch (x) { /* rien */ } }
  }
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "retour après soin " + animal + " : " + rep); } catch (e) { /* rien */ }
  return { enregistre: true };
}
