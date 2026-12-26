/* =====================================================================
   Module Refus (v0.4) – côté base de la ferme (aucun prix, aucune donnée de la ferme dans ce fichier).
   Actions (appelées par le socle : action « refus.<action> ») :
     refus.jour         → l'état du matin : dernier refus de chaque lot, grattages (et nombre sur 7 jours),
                          consommation horaire de chaque lot (ration du jour / 24), temps de chargement et de mélange
                          de référence (médianes, R3), chauffeur et rôles du jour (planning, R7)
     refus.enregistrer  → kg brut restants, heures de ration, consigne (R5), message au chauffeur, 2 photos (Drive)
     refus.fait         → « C'est fait » sur la consigne (et grattage si la consigne le demandait)
     refus.grattage     → auge grattée (onglet Grattage)
     refus.photo        → une photo des refus (Kevin seulement)
     refus.ajuster      → v0.5.9 : ± heures sur les mélangeuses VL du jour (tableau de décision)
   Onglets écrits dans la base : « Refus », « Grattage ». L'ancien onglet « Refus » de la v0.2 (kg par lot)
   est renommé « Refus v0.2 (kg) » au premier passage : rien n'est effacé.
   Photos : Drive « Arvorik – photos appli / Refus », jamais sur GitHub.
   ===================================================================== */
var REFUS_ONGLET = "Refus";
var REFUS_GRATT = "Grattage";
var REFUS_ENTETES = ["horodatage", "date", "heure", "prenom", "id", "code_lot", "lot", "kg_restant", "conso_kg_h", "reste_min", "heure_fin",
  "chauffe", "cas", "consigne", "consigne_imposee", "message_chauffeur", "type_message", "ne_pas_charger_avant", "gratte",
  "photo_entree", "photo_fond", "raison_sans_photo", "exemple_choisi", "consigne_faite_a", "paille", "mangeable"];   // v0.5.9 : « surtout de la paille ? » à part
var GRATT_ENTETES = ["horodatage", "date", "heure", "prenom", "code_lot", "lot", "source", "id_refus"];
var REFUS_LOTS = Object.assign(Object.create(null), {   // v0.6.5 : lecture stricte (seulement ces lots)
  VL_BREHAND: { nom: "Vaches laitières", tournee: "VL" },
  PREPA: { nom: "Prépa vêlage", tournee: "PREMIX" },
  TAR_MAGUELO: { nom: "Maguelo taries", tournee: "PREMIX" },
  GEN_HANGAR: { nom: "Génisses hangar", tournee: "PREMIX" },
  GEN_PLEMY: { nom: "Génisses Plémy", tournee: "PLEMY" }
});

/* ---------- actions ---------- */
function mod_refus_jour_(u, p) {
  var tz = refus_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var res = { date: auj, lots: {}, consoH: refus_consoHoraire_(), tempsRef: {}, chauffeur: "", chauffeurSource: "", roles: {}, rolesSource: "" };
  if (typeof mel_tempsReference_ === "function") { try { res.tempsRef = mel_tempsReference_(); } catch (e) {} }
  if (typeof mel_chauffeurInfo_ === "function") {
    try { var ch = mel_chauffeurInfo_(); res.chauffeur = ch.prenom; res.chauffeurSource = ch.source; res.roles = ch.roles || {}; res.rolesSource = ch.rolesSource || ""; } catch (e) {}
  }
  var duJour = refus_duJour_(tz, refus_estKevin_(u)), gr = refus_derniersGrattages_(tz);
  for (var code in REFUS_LOTS) res.lots[code] = { dernier: duJour[code] || null, grattage: gr[code] || null };
  if (p && p.avecVL) res.vl = refus_vl_();
  return res;
}

function mod_refus_enregistrer_(u, p) {
  var code = String(p.lot || "");
  if (!REFUS_LOTS[code]) throw new Error("Lot inconnu : " + code);
  var kg = Number(String(p.kgRestant === undefined ? "" : p.kgRestant).replace(",", "."));
  if (p.kgRestant === "" || p.kgRestant === null || p.kgRestant === undefined || isNaN(kg) || kg < 0 || kg > 50000) throw new Error("Donne les kg brut qui restent dans l'auge.");
  var ch = String(p.chauffe || ""), gratte = String(p.gratte || ""), pa = String(p.paille || "");
  if (["oui", "non"].indexOf(ch) < 0) throw new Error("Réponds : ça chauffe ?");
  if (pa && ["oui", "non"].indexOf(pa) < 0) throw new Error("Réponds : c'est surtout de la paille ?");
  var cas = Number(p.cas);
  if (!(cas >= 1 && cas <= 3)) throw new Error("Cas de décision inconnu.");
  var fin = String(p.fin || "");
  var id = String(p.id || "").slice(0, 60) || ("R" + new Date().getTime());
  var sh = refus_onglet_(), tz = refus_tz_();
  if (refus_trouverLigne_(sh, "id", id) > 0) return mod_refus_jour_(u, {});   // déjà reçu (renvoi de la file hors réseau)

  var ph = p.photos || {}, ra = p.raisons || {}, ex = p.exemples || {}, maintenant = new Date();
  var base = Utilities.formatDate(maintenant, tz, "yyyy-MM-dd_HHmm") + "_" + code + "_" + u.prenom;
  var idE = ph.entree ? refus_photo_(ph.entree, base + "_entree") : "";
  var idF = ph.fond ? refus_photo_(ph.fond, base + "_fond") : "";
  var raisons = [], exemples = [];
  if (!idE) raisons.push("entrée : " + String(ra.entree || "non donnée").slice(0, 120));
  if (!idF) raisons.push("fond : " + String(ra.fond || "non donnée").slice(0, 120));
  if (ex.entree) exemples.push("entrée : " + String(ex.entree).slice(0, 60));
  if (ex.fond) exemples.push("fond : " + String(ex.fond).slice(0, 60));

  refus_ajouter_(sh, REFUS_ENTETES, {
    horodatage: maintenant, date: "'" + Utilities.formatDate(maintenant, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(maintenant, tz, "HH:mm"),
    prenom: u.prenom, id: id, code_lot: code, lot: REFUS_LOTS[code].nom, kg_restant: Math.round(kg), conso_kg_h: Number(p.consoKgH) || "",
    reste_min: Number(p.resteMin) || 0, heure_fin: /^\d{1,2}:\d{2}$/.test(fin) ? "'" + fin : "", chauffe: ch, cas: cas,
    consigne: String(p.consigne || "").slice(0, 200), consigne_imposee: p.impose ? "oui" : "non (on note seulement)", message_chauffeur: String(p.message || "").slice(0, 300),
    type_message: String(p.typeChauffeur || ""), ne_pas_charger_avant: /^\d{1,2}:\d{2}$/.test(String(p.pasAvant || "")) ? "'" + p.pasAvant : "",
    gratte: gratte, photo_entree: idE, photo_fond: idF, raison_sans_photo: raisons.join(" | "), exemple_choisi: exemples.join(" | "), consigne_faite_a: "",
    paille: pa, mangeable: ["oui", "non"].indexOf(String(p.mangeable || "")) >= 0 ? String(p.mangeable) : ""
  });
  if (gratte === "oui") refus_noterGrattage_(u, code, "question du matin", id);
  refus_journal_(u, "refus", REFUS_LOTS[code].nom + " : " + Math.round(kg) + " kg, cas " + cas + " – " + p.consigne);
  return mod_refus_jour_(u, { avecVL: code === "VL_BREHAND" });   // v0.5.9 : les refus VL recalculent le planning des mélangeuses
}

/* v0.5.9 : ± heures sur les mélangeuses VL du jour, depuis l'écran des refus (tableau de décision) */
function mod_refus_ajuster_(u, p) {
  if (typeof mod_melangeuse_vljour_ !== "function") throw new Error("Mélangeuse pas installée.");
  mod_melangeuse_vljour_(u, { ajustH: p.ajustH === undefined ? "auto" : p.ajustH });
  return mod_refus_jour_(u, { avecVL: true });
}
/* Planning des mélangeuses VL (semaine) et tableau de décision, pour l'écran des refus */
function refus_vl_() {
  if (typeof mel_vlCalcul_ !== "function" || typeof mel_lireFeuille_ !== "function") return null;
  try { var tz = refus_tz_(), c = mel_vlCalcul_(mel_lireFeuille_(), tz, refus_duJour_(tz, false)); return c.vl; } catch (e) { return { erreur: String(e.message || e).slice(0, 200) }; }
}

function mod_refus_fait_(u, p) {
  var sh = refus_onglet_(), r = refus_trouverLigne_(sh, "id", String(p.id || ""));
  if (r > 0) {
    var col = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf("consigne_faite_a") + 1;
    if (col > 0 && !sh.getRange(r, col).getValue()) sh.getRange(r, col).setValue("'" + Utilities.formatDate(new Date(), refus_tz_(), "HH:mm") + " (" + u.prenom + ")");
  }
  if (p.grattage && REFUS_LOTS[String(p.lot || "")]) refus_noterGrattage_(u, String(p.lot), "consigne du matin", String(p.id || ""));
  return mod_refus_jour_(u, {});
}

function mod_refus_grattage_(u, p) {
  var code = String(p.lot || "");
  if (!REFUS_LOTS[code]) throw new Error("Lot inconnu : " + code);
  refus_noterGrattage_(u, code, "écran Grattage", "");
  return mod_refus_jour_(u, {});
}

/* Une photo des refus, pour Kevin (et pour qui a le droit « refus_photos », coché par Kevin). */
function mod_refus_photo_(u, p) {
  if (!refus_estKevin_(u) && (u.droits || []).indexOf("refus_photos") < 0) throw new Error("Photos réservées à Kevin.");
  var f = DriveApp.getFileById(String(p.id || ""));
  var dossier = refus_dossier_(), dedans = false, par = f.getParents();
  while (par.hasNext()) if (par.next().getId() === dossier.getId()) dedans = true;
  if (!dedans) throw new Error("Cette photo n'est pas une photo des refus.");
  var b = f.getBlob();
  return { base64: Utilities.base64Encode(b.getBytes()), type: b.getContentType() };
}

/* ---------- lecture pour l'écran et pour la mélangeuse ---------- */
/* Dernier refus du jour de chaque lot : { code_lot: {...} } (fin = heure où le lot n'a plus de ration : sert à la mélangeuse, R13) */
function refus_duJour_(tz, avecPhotos) {
  tz = tz || refus_tz_();
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), out = {};
  refus_lignes_(REFUS_ONGLET, 400).forEach(function (o) {
    if (refus_dateStr_(o.date, tz) !== auj || !REFUS_LOTS[o.code_lot]) return;
    var ids = [o.photo_entree, o.photo_fond].filter(function (x) { return x; });
    out[o.code_lot] = {
      id: String(o.id), prenom: String(o.prenom), heure: refus_heureStr_(o.heure, tz), kgRestant: Number(o.kg_restant) || 0,
      resteMin: o.reste_min === "" || o.reste_min === undefined ? "" : Number(o.reste_min), chauffe: String(o.chauffe || ""), paille: String(o.paille || ""), mangeable: String(o.mangeable || ""),
      fin: refus_heureStr_(o.heure_fin, tz), cas: Number(o.cas) || 0, consigne: String(o.consigne), message: String(o.message_chauffeur),
      typeChauffeur: String(o.type_message), pasAvant: refus_heureStr_(o.ne_pas_charger_avant, tz), impose: /^oui/.test(String(o.consigne_imposee)),
      photos: ids.length, raisons: String(o.raison_sans_photo || ""), fait: String(o.consigne_faite_a || ""), photoIds: avecPhotos ? ids : []
    };
  });
  return out;
}

/* Dernier grattage de chaque lot et nombre de grattages (jours différents) sur les 7 derniers jours (R4 : 2 par semaine). */
function refus_derniersGrattages_(tz) {
  var out = {}, auj = refus_minuit_(new Date(), tz), vus = {};
  refus_lignes_(REFUS_GRATT, 600).forEach(function (o) {
    if (!REFUS_LOTS[o.code_lot]) return;
    var ds = refus_dateStr_(o.date, tz);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ds)) return;
    var d = new Date(ds + "T12:00:00"), jours = Math.max(0, Math.round((auj - refus_minuit_(d, tz)) / 86400000));
    var x = out[o.code_lot] = out[o.code_lot] || { date: "", jours: null, prenom: "", sur7: 0 };
    if (jours < 7 && !vus[o.code_lot + ds]) { vus[o.code_lot + ds] = true; x.sur7++; }
    if (x.jours === null || jours <= x.jours) { x.date = ds.slice(8, 10) + "/" + ds.slice(5, 7); x.jours = jours; x.prenom = String(o.prenom || ""); }
  });
  return out;
}

/* Consommation horaire de chaque lot, en kg brut / heure : réglage de Kevin « refus.conso_kg_h_<lot> » s'il existe,
   sinon ration du jour / 24 (plan de la mélangeuse), sinon dernier jour de Consommations_jour / 24. */
function refus_consoHoraire_() {
  var out = {}, jour = {};
  if (typeof mel_rationJourParLot_ === "function") { try { jour = mel_rationJourParLot_() || {}; } catch (e) { jour = {}; } }
  if (!Object.keys(jour).length) {
    var der = {};
    refus_lignes_("Consommations_jour", 800).forEach(function (o) {
      var c = String(o.code_lot || ""), d = refus_dateStr_(o.date, refus_tz_());
      if (!REFUS_LOTS[c] || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      if (!der[c] || d > der[c]) { der[c] = d; jour[c] = 0; }
      if (d === der[c]) jour[c] += Number(o.kg_brut_jour) || 0;
    });
  }
  /* v0.5.9 : VL = appétit mesuré entre les refus (la mélangeuse peut charger pour plus d'un jour) */
  if (typeof mel_vlConsoHeure_ === "function") { try { var cv = mel_vlConsoHeure_(); if (cv > 0) jour.VL_BREHAND = cv * 24; } catch (e) {} }
  for (var code in REFUS_LOTS) {
    var r = Number(String(refus_reglage_("refus.conso_kg_h_" + code.toLowerCase(), 0)).replace(",", "."));
    if (r > 0) out[code] = r;
    else if (jour[code] > 0) out[code] = Math.round(jour[code] / 24 * 10) / 10;
  }
  return out;
}

/* ---------- outils (préfixe refus_ : les fichiers .gs partagent le même espace de noms) ---------- */
function refus_tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function refus_minuit_(d, tz) { var s = Utilities.formatDate(d, tz, "yyyy-MM-dd"); return new Date(s + "T00:00:00").getTime(); }
function refus_dateStr_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : String(v || "").replace(/^'/, ""); }
function refus_heureStr_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, "HH:mm") : String(v || "").replace(/^'/, ""); }
function refus_reglage_(cle, defaut) {
  if (typeof mel_reglage_ === "function") return mel_reglage_(cle, defaut);
  if (typeof reglageApi_ === "function") { try { var r = reglageApi_(cle, defaut); if (r !== undefined && r !== null && r !== "") return r; } catch (e) {} }
  return defaut;
}
function refus_estKevin_(u) { return u && (u.role === "kevin" || u.role === "admin"); }

function refus_onglet_() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(REFUS_ONGLET);
  if (sh && sh.getLastColumn() > 0 && sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf("code_lot") < 0) {
    var nom = "Refus v0.2 (kg)", n = 2;
    while (ss.getSheetByName(nom)) nom = "Refus v0.2 (kg) " + (n++);
    sh.setName(nom);   // l'ancien format (kg par lot) est gardé tel quel, sous un autre nom
  }
  return ongletApi_(REFUS_ONGLET, REFUS_ENTETES);
}

/* Lignes d'un onglet en objets {entête: valeur}, les n dernières. */
function refus_lignes_(nom, n) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var k = Math.min(sh.getLastRow() - 1, n), deb = sh.getLastRow() - k + 1;
  return sh.getRange(deb, 1, k, ent.length).getValues().map(function (r) {
    var o = {}; ent.forEach(function (e, i) { o[String(e)] = r[i]; }); return o;
  });
}

function refus_ajouter_(sh, entetes, o) {
  var ent = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), entetes.length)).getValues()[0];
  entetes.forEach(function (e) { if (ent.indexOf(e) < 0) { ent.push(e); sh.getRange(1, ent.length).setValue(e).setFontWeight("bold"); } });
  sh.appendRow(ent.map(function (e) { return o[e] === undefined ? "" : o[e]; }).map(caseApi_));
}

function refus_trouverLigne_(sh, entete, valeur) {
  if (!valeur || sh.getLastRow() < 2) return -1;
  var col = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf(entete) + 1;
  if (col < 1) return -1;
  var k = Math.min(sh.getLastRow() - 1, 400), deb = sh.getLastRow() - k + 1;
  var v = sh.getRange(deb, col, k, 1).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]) === valeur) return deb + i;
  return -1;
}

function refus_noterGrattage_(u, code, source, idRefus) {
  var tz = refus_tz_(), m = new Date();
  refus_ajouter_(ongletApi_(REFUS_GRATT, GRATT_ENTETES), GRATT_ENTETES, {
    horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(m, tz, "HH:mm"),
    prenom: u.prenom, code_lot: code, lot: REFUS_LOTS[code].nom, source: source, id_refus: idRefus || ""
  });
  refus_journal_(u, "grattage", REFUS_LOTS[code].nom + " (" + source + ")");
}

function refus_dossier_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("REFUS_DOSSIER");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName("Arvorik – photos appli");
  var racine = it.hasNext() ? it.next() : DriveApp.createFolder("Arvorik – photos appli");
  var it2 = racine.getFoldersByName("Refus");
  var d = it2.hasNext() ? it2.next() : racine.createFolder("Refus");
  props.setProperty("REFUS_DOSSIER", d.getId());
  return d;
}

/* photo = {base64, type} renvoyé par ctx.photo / ctx.photoEtape (JPEG ≤ 1600 px). */
function refus_photo_(photo, nom) {
  var b64 = String((photo && photo.base64) || "").replace(/^data:[^,]*,/, "");
  if (!b64) return "";
  if (b64.length > 6000000) throw new Error("Photo trop lourde.");
  var type = /^image\/(jpeg|png|webp)$/.test(String(photo.type)) ? photo.type : "image/jpeg";
  var blob = Utilities.newBlob(Utilities.base64Decode(b64), type, nom + (type === "image/png" ? ".png" : ".jpg"));
  return refus_dossier_().createFile(blob).getId();
}

function refus_journal_(u, action, detail) {
  if (typeof journalApi_ === "function") { try { journalApi_(u, action, detail); } catch (e) {} }
}

/* Rôles par défaut (mêmes que modules/refus.js) : le socle (Api.gs) les applique ; une case cochée par Kevin passe avant. */
function mod_refus_roles_() { return ["salarie", "chauffeur", "kevin"]; }
