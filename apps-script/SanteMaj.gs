/* =====================================================================
   Santé 2 (25/12/2026) – « Relancer la mise à jour » (D), partie serveur. À coller comme fichier « SanteMaj ».
   Kevin et la direction seulement. Le serveur dépose une demande (demande_maj.json) et dit l'état VRAI, lu dans
   etat_maj.json écrit par le PC des robots. Il ne remplace pas l'accord « ordinateur » du PC.
   Propriétés du script : MAJ_DOSSIER (dossier Drive des demandes) ; MAJ_DECLENCHEUR_URL et MAJ_DECLENCHEUR_JETON,
   facultatives. Le jeton n'est JAMAIS écrit dans le dépôt, le journal, une réponse ni un message d'erreur.
   Onglet « Sante_maj », créé au 1er usage.
   ===================================================================== */
var MAJ_ONGLET = "Sante_maj";
var MAJ_ENTETES = ["Id", "Demandé le", "Par", "Déclencheur"];
var MAJ_REGLAGES = [
  { cle: "sante.maj.par_heure", defaut: 2, titre: "Relance de la mise à jour : nombre de demandes au plus par heure (proposition à valider par Kevin)" },
  { cle: "sante.maj.sans_reponse_min", defaut: 15, titre: "Relance : dire « le PC n'a pas répondu » après ce nombre de minutes (proposition à valider par Kevin)" }
];
var MAJ_PREPRISE_H = 3;   // au-delà de 3 h, le PC ignore la demande (consigne du passage) : elle ne bloque plus
/* en-têtes lus dans la doc des tâches Claude le 25/12 (préversion : à relire avant la mise en ligne) */
var MAJ_ENTETES_APPEL = { "anthropic-version": "2023-06-01", "anthropic-beta": "experimental-cc-routine-2026-04-01" };

function santeMajReglage_(i) {
  var r = MAJ_REGLAGES[i];
  try { var v = typeof reglageApi_ === "function" ? Number(reglageApi_(r.cle, r.defaut)) : r.defaut; return v > 0 ? v : r.defaut; } catch (e) { return r.defaut; }
}
function santeMajMaintenant_() { return typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date(); }
function santeMajSeul_(u) { if (!santeAttentionDirection_(u)) throw new Error("Réservé à Kevin et à la direction."); }
function santeMajDemandes_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(MAJ_ONGLET);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 50);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, MAJ_ENTETES.length).getValues().map(function (r) {
    var d = santeAttentionDate_(r[1]);
    return { id: String(r[0]), demande: d, demande_le: d ? santeMajIso_(d) : "", par: String(r[2]), declencheur: String(r[3]) };
  }).filter(function (x) { return x.id && x.demande; });
}
function santeMajIso_(d) {
  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone(), loc = Utilities.formatDate(d, tz, "yyyy-MM-dd HH:mm:ss");
  var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(loc);
  var dec = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - Math.floor(d.getTime() / 1000) * 1000) / 60000), a = Math.abs(dec);
  return loc.replace(" ", "T") + (dec < 0 ? "-" : "+") + ("0" + Math.floor(a / 60)).slice(-2) + ":" + ("0" + (a % 60)).slice(-2);
}
function santeMajDossier_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("MAJ_DOSSIER") || "").trim();
  if (!id) return null;
  try { return DriveApp.getFolderById(id); } catch (e) { return null; }
}
/* etat_maj.json écrit par le PC (le plus récent) ; c'est une donnée : on n'en lit que 4 champs */
function santeMajEtatPc_() {
  var d = santeMajDossier_(); if (!d) return null;
  try {
    var it = d.getFilesByName("etat_maj.json"), best = null, q = "";
    while (it.hasNext()) {
      var o = JSON.parse(it.next().getBlob().getDataAsString("UTF-8"));
      if (o && String(o.quand || "") >= q) { best = o; q = String(o.quand || ""); }
    }
    return best;
  } catch (e) { return null; }
}
function santeMajEtat_() {
  var l = santeMajDemandes_(), x = l[l.length - 1];
  if (!x) return { id: "", statut: "aucune", demande_le: "", par: "", declencheur: "", quand: "", message: "" };
  var o = { id: x.id, statut: "deposee", demande_le: x.demande_le, par: x.par, declencheur: x.declencheur, quand: x.demande_le, message: "" };
  var pc = santeMajEtatPc_(), age = (santeMajMaintenant_().getTime() - x.demande.getTime()) / 60000;
  if (pc && String(pc.id) === x.id && ["prise_en_charge", "terminee", "accord_expire", "echec"].indexOf(String(pc.statut)) >= 0) {
    o.statut = String(pc.statut); o.quand = String(pc.quand || "").slice(0, 25); o.message = String(pc.message || "").slice(0, 200);
    if (o.statut === "terminee") {
      /* « terminée » seulement si la liste servie est plus récente que la demande */
      var L = typeof santeApi_ === "function" ? santeApi_() : null, g = L && santeAttentionDate_(L.genere);
      if (!g || g.getTime() <= x.demande.getTime()) { o.statut = "prise_en_charge"; o.message = "Le PC dit avoir fini, mais la nouvelle liste n'est pas encore là."; }
    }
  } else if (age >= santeMajReglage_(1)) o.statut = "sans_reponse";
  return o;
}
function santeMajEnCours_(e) {
  if (e.statut !== "deposee" && e.statut !== "prise_en_charge") return false;
  var d = santeAttentionDate_(e.demande_le);
  return !!d && santeMajMaintenant_().getTime() - d.getTime() < MAJ_PREPRISE_H * 3600000;
}
/* un seul essai ; rend "non_regle", "accepte" ou "refuse" ; rien du jeton ni de la réponse n'est gardé */
function santeMajAppeler_(id) {
  var p = PropertiesService.getScriptProperties();
  var url = String(p.getProperty("MAJ_DECLENCHEUR_URL") || "").trim(), jeton = String(p.getProperty("MAJ_DECLENCHEUR_JETON") || "").trim();
  if (!url || !jeton) return "non_regle";
  if (url.indexOf("https://api.anthropic.com/") !== 0) return "refuse";   // le jeton ne part nulle part ailleurs
  var entetes = { Authorization: "Bearer " + jeton };
  for (var k in MAJ_ENTETES_APPEL) entetes[k] = MAJ_ENTETES_APPEL[k];
  try {
    var r = UrlFetchApp.fetch(url, { method: "post", contentType: "application/json", muteHttpExceptions: true, followRedirects: false,
      headers: entetes, payload: JSON.stringify({ text: "Demande de mise à jour " + id }) });
    var code = r.getResponseCode();
    return code >= 200 && code < 300 ? "accepte" : "refuse";
  } catch (e) { return "refuse"; }   // jamais le message d'erreur : il pourrait contenir l'adresse ou le jeton
}
/* Le routeur ne prend PAS le verrou pour cette action (Api.gs, ACTIONS_PARTICULIERES_API) : la demande est vérifiée et
   déposée sous le verrou d'écriture, puis le déclencheur est appelé verrou relâché (un web lent ne bloque personne). */
function mod_sante_maj_demander_(u, p) {
  santeMajSeul_(u);
  p = p || {};
  var cree = santeAttentionNb_(p._cree);
  if (cree && Date.now() - cree > 5 * 60000) throw new Error("Cette demande a attendu sans réseau : elle n'est pas envoyée. Réappuie si besoin.");
  var d = verrouApi_(function () { return santeMajDeposer_(u, p); });
  if (!d.id) return d.etat;   // double appui : la même demande, pas de 2e appel
  var decl = santeMajAppeler_(d.id);
  d.feuille.getRange(d.ligne, 4, 1, 1).setValue(caseApi_(decl));
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "relance de la mise à jour " + d.id + " (déclencheur : " + decl + ")"); } catch (x) { /* rien */ }
  return santeMajEtat_();
}
/* sous verrou : {etat} si rien à faire, sinon {id, feuille, ligne} de la demande déposée */
function santeMajDeposer_(u, p) {
  var maintenant = santeMajMaintenant_(), e = santeMajEtat_();
  if ((p._id && typeof dejaFaitApi_ === "function" && dejaFaitApi_(p._id)) || santeMajEnCours_(e)) return { etat: e };
  var max = santeMajReglage_(0), recentes = santeMajDemandes_().filter(function (x) { return maintenant.getTime() - x.demande.getTime() < 3600000; });
  if (recentes.length >= max) throw new Error("Déjà " + max + " demandes depuis une heure. Attends un peu.");
  var dossier = santeMajDossier_();
  if (!dossier) throw new Error("La relance n'est pas encore réglée (dossier des demandes). Lance le passage à la main.");
  var id = "maj_" + Utilities.formatDate(maintenant, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), "yyyyMMdd_HHmmss");
  var demande = JSON.stringify({ format: "arvorik-demande-maj-1", id: id, demande_le: santeMajIso_(maintenant), par: u.prenom });
  /* le dépôt d'abord (le PC doit trouver la demande quand le déclencheur répond), l'appel ensuite */
  var it = dossier.getFilesByName("demande_maj.json");
  if (it.hasNext()) it.next().setContent(demande); else dossier.createFile("demande_maj.json", demande, "application/json");
  var sh = santeOnglet_(MAJ_ONGLET, MAJ_ENTETES);
  sh.appendRow([id, maintenant, u.prenom, "non_regle"].map(caseApi_));
  if (p._id && typeof marquerFaitApi_ === "function") marquerFaitApi_(p._id);
  return { id: id, feuille: sh, ligne: sh.getLastRow() };
}
function mod_sante_maj_etat_(u, p) { santeMajSeul_(u); return santeMajEtat_(); }
