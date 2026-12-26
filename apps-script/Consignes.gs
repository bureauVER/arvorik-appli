/* =====================================================================
   Consignes.gs – module « Consignes » (v0.5, 06/12/2026).
   Une consigne = photo (facultative) + message (écrit ou dicté) + personne (ou « tous », « salarie » = salariés et
   chauffeurs, « chauffeur » = le chauffeur du jour) + jour.
   TOUT LE MONDE peut en créer (salariés, chauffeurs, Kevin ; pas les nutritionnistes).
   Elle apparaît dans « Ma journée » de la personne ce jour-là ; pas faite le soir → elle reste (orange, « du JJ/MM »)
   et le responsable (Xavier) est prévenu par le report du soir (Journee.gs).
   Urgente → alerte rouge = message à la personne (dans ses heures de travail).
   Photo : rangée dans Drive (photoApi_, dossier du réglage photos.dossier), jamais sur GitHub.
   Onglet « Consignes » : Id | Horodatage | De | Pour | Jour | Texte | Photo | Urgent | Statut | Fait par | Fait le | Remarque
   ===================================================================== */
var CS_ONGLET = "Consignes";
var CS_ENTETES = ["Id", "Horodatage", "De", "Pour", "Jour", "Texte", "Photo", "Urgent", "Statut", "Fait par", "Fait le", "Remarque"];

function mod_consignes_roles_() { return ["salarie", "chauffeur", "kevin"]; }

function cs_iso_(d) { return Utilities.formatDate(d, tzApi_(), "yyyy-MM-dd"); }
function cs_decaler_(iso, n) { var q = String(iso).split("-"), d = new Date(Number(q[0]), Number(q[1]) - 1, Number(q[2]) + n, 12, 0, 0); return cs_iso_(d); }
function cs_lignes_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(CS_ONGLET);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 2000), d0 = sh.getLastRow() - n + 1, v = sh.getRange(d0, 1, n, 12).getValues();
  return v.map(function (r, i) {
    var faitLe = r[10] instanceof Date ? r[10] : null;
    return { id: String(r[0]), quand: r[1], de: String(r[2]), pour: String(r[3]), jour: jourIsoApi_(r[4]), texte: String(r[5]), photo: String(r[6] || ""),
      urgent: /^(oui|vrai|true|1|x)$/i.test(String(r[7])), statut: String(r[8] || "à faire"), faitPar: String(r[9] || ""), faitLe: faitLe,
      faitHeure: faitLe ? Utilities.formatDate(faitLe, tzApi_(), "HH:mm") : "", fait: /^fait/.test(String(r[8] || "")), remarque: String(r[11] || ""), ligne: d0 + i };
  }).filter(function (x) { return x.id; });
}
/* consignes d'une personne pour un jour : celles du jour + celles d'avant pas encore faites (30 jours au plus) ;
   une consigne faite reste visible (en vert) le jour où elle a été faite. */
function cs_pourMoi_(x, prenom, role) {
  return x.pour === "tous" || (x.pour === "salarie" && (role === "salarie" || role === "chauffeur" || role === "responsable")) || clePersApi_(x.pour) === clePersApi_(prenom);
}
function cs_pourPersonne_(L, prenom, iso, role) {
  var limite = cs_decaler_(iso, -30);
  if (role === undefined) { var pp = personneApi_(prenom); role = pp ? pp.role : ""; }
  return (L || []).filter(function (x) {
    if (!cs_pourMoi_(x, prenom, role)) return false;
    if (x.statut === "annulée" || x.jour > iso || x.jour < limite) return false;
    if (x.fait) return x.faitLe && cs_iso_(x.faitLe) === iso;
    return true;
  });
}
function cs_public_(x, u) {
  return { id: x.id, quand: quandApi_(x.quand), de: x.de, pour: x.pour, jour: x.jour, texte: x.texte, photo: !!x.photo, urgent: x.urgent, statut: x.statut,
    fait: x.fait, faitPar: x.faitPar, faitHeure: x.faitHeure, remarque: x.remarque, moi: cs_pourMoi_(x, u.prenom, u.role), deMoi: clePersApi_(x.de) === clePersApi_(u.prenom) };
}
function cs_peutVoir_(x, u) {
  return estResponsableApi_(u) || cs_pourMoi_(x, u.prenom, u.role) || clePersApi_(x.de) === clePersApi_(u.prenom);
}

/* {pour (ou a) : prénom | "tous" | "salarie" | "chauffeur", jour: AAAA-MM-JJ, texte, photo?: {base64, type}, urgent?: bool,
    dicte?: bool, source?: "assistant"} ; par la file hors réseau (_ecriture, _id : pas de doublon) */
function mod_consignes_creer_(u, p) {
  var texte = texteCourtApi_(p.texte, 1000).trim();
  if (texte.length < 2) throw new Error("Écris (ou dicte) la consigne.");
  var pour = String(p.pour || p.a || "").trim();
  if (!pour) throw new Error("Choisis la personne (ou « Tout le monde »).");
  if (pour === "chauffeur") {   // chauffeur du jour : choix du jour → planning → réglage
    var cd = ""; try { cd = typeof mel_chauffeurDuJour_ === "function" ? mel_chauffeurDuJour_() : ""; } catch (x) { cd = ""; }
    pour = cd || String(reglageApi_("messages.chauffeur_du_jour", "") || "");
    if (!pour) throw new Error("Pas de chauffeur du jour connu : choisis la personne.");
  }
  if (pour !== "tous" && pour !== "salarie") {
    var pp = personneApi_(pour);
    if (!pp || !pp.actif || pp.role === "nutritionniste") throw new Error("Personne inconnue : " + texteCourtApi_(pour, 40) + ".");
    pour = pp.prenom;
  }
  var auj = cs_iso_(new Date()), jour = /^\d{4}-\d{2}-\d{2}$/.test(String(p.jour || "")) ? String(p.jour) : auj;
  if (jour < cs_decaler_(auj, -1) || jour > cs_decaler_(auj, 60)) throw new Error("Jour pas possible : entre hier et dans 2 mois.");
  var id = "c" + Utilities.getUuid().replace(/-/g, "").slice(0, 12);
  var photo = p.photo && p.photo.base64 ? photoApi_(u, p.photo, "consignes", "consigne_" + pour) : "";
  var rem = [p.source ? "par " + texteCourtApi_(String(p.source).replace(/[^\wÀ-ÿ -]/g, ""), 30) : "", p.dicte ? "dictée" : ""].filter(String).join(", ");
  ongletApi_(CS_ONGLET, CS_ENTETES).appendRow([id, new Date(), u.prenom, pour, jour, texte, photo, p.urgent ? "oui" : "", "à faire", "", "", rem].map(caseApi_));
  if (p.urgent) alerteApi_({ niveau: "rouge", pour: pour, texte: "Consigne urgente de " + u.prenom + " : " + texteCourtApi_(texte, 300), lien: "accueil", module: "consignes", id: "consigne_" + id });
  journalApi_(u, "consigne", "pour " + pour + " le " + jour + (photo ? ", avec photo" : "") + (p.urgent ? ", urgente" : ""));
  return { consigne: { id: id, de: u.prenom, pour: pour, jour: jour, texte: texte, photo: !!photo, urgent: !!p.urgent, statut: "à faire" } };
}
function mod_consignes_liste_(u, p) {
  var L = cs_lignes_(), auj = cs_iso_(new Date()), resp = estResponsableApi_(u), depuis = cs_decaler_(auj, -14);
  var pourMoi = cs_pourPersonne_(L, u.prenom, auj, u.role).map(function (x) { return cs_public_(x, u); });
  var aVenir = L.filter(function (x) { return x.jour > auj && x.statut !== "annulée" && cs_pourMoi_(x, u.prenom, u.role); }).map(function (x) { return cs_public_(x, u); });
  var parMoi = L.filter(function (x) { return clePersApi_(x.de) === clePersApi_(u.prenom) && x.jour >= depuis; }).reverse().slice(0, 60).map(function (x) { return cs_public_(x, u); });
  var toutes = resp ? L.filter(function (x) { return x.jour >= depuis; }).reverse().slice(0, 150).map(function (x) { return cs_public_(x, u); }) : [];
  var personnes = personnesApi_(false).filter(function (x) { return x.role !== "nutritionniste"; }).map(function (x) { return x.prenom; });
  return { aujourdhui: auj, pourMoi: pourMoi, aVenir: aVenir, parMoi: parMoi, toutes: toutes, responsable: resp, personnes: personnes };
}
/* utilisé aussi par Ma journée (journee.fait avec une tâche « c:<id> ») */
function cs_marquerFait_(u, id, fait) {
  var x = cs_lignes_().filter(function (l) { return l.id === String(id); })[0];
  if (!x) throw new Error("Consigne introuvable.");
  if (!cs_peutVoir_(x, u)) throw new Error("Cette consigne n'est pas pour toi.");
  if (x.statut === "annulée") throw new Error("Consigne annulée par " + (x.faitPar || "son auteur") + ".");
  var sh = SpreadsheetApp.getActive().getSheetByName(CS_ONGLET);
  sh.getRange(x.ligne, 9, 1, 3).setValues(casesApi_([fait === false ? ["à faire", "", ""] : ["fait", u.prenom, new Date()]]));
  if (fait !== false && x.urgent) { try { alerteFermerApi_(null, "consigne_" + x.id); } catch (e) {} }
  journalApi_(u, fait === false ? "consigne pas faite" : "consigne faite", "de " + x.de + " : " + texteCourtApi_(x.texte, 80));
  return { id: x.id, statut: fait === false ? "à faire" : "fait" };
}
function mod_consignes_fait_(u, p) { return cs_marquerFait_(u, p.id, p.fait !== false); }
/* l'auteur (ou un responsable) annule une consigne (la ligne reste : rien n'est effacé) */
function mod_consignes_annuler_(u, p) {
  var x = cs_lignes_().filter(function (l) { return l.id === String(p.id || ""); })[0];
  if (!x) throw new Error("Consigne introuvable.");
  if (!(estResponsableApi_(u) || clePersApi_(x.de) === clePersApi_(u.prenom))) throw new Error("Seul l'auteur (ou Xavier, Kevin) peut l'annuler.");
  SpreadsheetApp.getActive().getSheetByName(CS_ONGLET).getRange(x.ligne, 9, 1, 3).setValues(casesApi_([["annulée", u.prenom, new Date()]]));
  if (x.urgent) { try { alerteFermerApi_(null, "consigne_" + x.id); } catch (e) {} }
  journalApi_(u, "consigne annulée", texteCourtApi_(x.texte, 80));
  return { id: x.id, statut: "annulée" };
}
/* photo d'une consigne (aperçu) : pour la personne, l'auteur, les responsables */
function mod_consignes_photo_(u, p) {
  var x = cs_lignes_().filter(function (l) { return l.id === String(p.id || ""); })[0];
  if (!x || !x.photo) throw new Error("Pas de photo.");
  if (!cs_peutVoir_(x, u)) throw new Error("Cette consigne n'est pas pour toi.");
  var f = DriveApp.getFileById(idDriveApi_(x.photo) || x.photo), b = f.getBlob();
  if (b.getBytes().length > 400 * 1024) b = f.getThumbnail();
  return { url: "data:" + (b.getContentType() || "image/jpeg") + ";base64," + Utilities.base64Encode(b.getBytes()) };
}
/* alertes pour Ma journée : consignes urgentes pas faites que la personne a données (pour suivre) */
function mod_consignes_alertes_(u) {
  var auj = cs_iso_(new Date());
  return cs_lignes_().filter(function (x) { return x.urgent && !x.fait && x.statut !== "annulée" && clePersApi_(x.de) === clePersApi_(u.prenom) && x.jour <= auj; })
    .map(function (x) { return { niveau: "bleu", texte: "Ta consigne urgente pour " + x.pour + " n'est pas encore faite : " + texteCourtApi_(x.texte, 80), lien: "consignes", id: "suivi_" + x.id }; });
}
