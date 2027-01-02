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
     refus.auge6h       → v0.6.8 : l'auge des vaches laitières vers 6 h (vide / un peu / beaucoup / plus, ça chauffe ?), sans les photos
     refus.auge_photo   → v0.6.8 : une des 4 photos de l'auge 6 h (une par une, après la saisie)
     refus.auge_vue     → v0.6.8 : Kevin a vu l'auge de ce matin (docs/auge.md)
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
  res.auges = refus_augesDuJour_(tz, refus_voitPhotos_(u));   // v0.6.8
  var duJour = refus_duJour_(tz, refus_estKevin_(u)), gr = refus_derniersGrattages_(tz);
  for (var code in REFUS_LOTS) res.lots[code] = { dernier: duJour[code] || null, grattage: gr[code] || null };
  if (typeof rauge_jour_ === "function") try { rauge_jour_(u, res, tz); } catch (e) { res.passagesErreur = String(e.message || e).slice(0, 200); }   // auge par auge (RefusAuges.gs)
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
  /* date et heure DU GESTE (saisie gardée sans réseau, envoyée plus tard) ; p.heure : l'heure donnée par la personne, si elle n'est pas après */
  var geste = auge_quand_(p, maintenant), hGeste = Utilities.formatDate(geste, tz, "HH:mm");
  var heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(p.heure || "")) && String(p.heure) <= hGeste ? String(p.heure) : hGeste;
  var base = Utilities.formatDate(geste, tz, "yyyy-MM-dd_HHmm") + "_" + code + "_" + u.prenom;
  var idE = ph.entree ? refus_photo_(ph.entree, base + "_entree") : "";
  var idF = ph.fond ? refus_photo_(ph.fond, base + "_fond") : "";
  var raisons = [], exemples = [];
  if (!idE) raisons.push("entrée : " + String(ra.entree || "non donnée").slice(0, 120));
  if (!idF) raisons.push("fond : " + String(ra.fond || "non donnée").slice(0, 120));
  if (ex.entree) exemples.push("entrée : " + String(ex.entree).slice(0, 60));
  if (ex.fond) exemples.push("fond : " + String(ex.fond).slice(0, 60));

  refus_ajouter_(sh, REFUS_ENTETES, {
    horodatage: maintenant, date: "'" + Utilities.formatDate(geste, tz, "yyyy-MM-dd"), heure: "'" + heure,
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
  if (!refus_voitPhotos_(u)) throw new Error("Photos réservées à Kevin.");
  var f = DriveApp.getFileById(String(p.id || ""));
  var dossier = refus_dossier_(), dedans = false, par = f.getParents();
  while (par.hasNext()) if (par.next().getId() === dossier.getId()) dedans = true;
  if (!dedans) throw new Error("Cette photo n'est pas une photo des refus.");
  var b = f.getBlob();
  return { base64: Utilities.base64Encode(b.getBytes()), type: b.getContentType() };
}

/* =====================================================================
   v0.6.8 : AUGE 6 H (vaches laitières). Une ligne de l'onglet « Refus » par passage, code_lot = AUGE_6H (pas un lot de REFUS_LOTS) :
   c'est une ESTIMATION à l'œil, donc ni l'appétit mesuré, ni les chiffres de Kevin, ni « refus notés » ne la comptent.
   6 colonnes ajoutées à la fin ; seules des cases vides sont remplies après coup (photos, « vu »).
   ===================================================================== */
var AUGE_CODE = "AUGE_6H";
var AUGE_ENTETES = REFUS_ENTETES.concat(["photo_3", "photo_4", "source", "vu_par_kevin", "reste_auge", "photos_notes"]);
var AUGE_RESTES = { vide: 0, peu: 60, beaucoup: 180, plus: 300 };   // minutes de ration, estimées (« un peu » = 1 h, « beaucoup » = 3 h, « plus » = 5 h)
var AUGE_COL_PHOTO = { "1": "photo_fond", "2": "photo_entree", "3": "photo_3", "4": "photo_4" };

function auge_id_(p) {
  var id = String(p.id || "");
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) throw new Error("Saisie de l'auge sans numéro.");
  return id;
}
/* heure du geste (saisie gardée sur le téléphone et envoyée plus tard) : même règle que la mélangeuse */
function auge_quand_(p, m) { return typeof mel_quandGeste_ === "function" ? mel_quandGeste_(p, m) : m; }
/* la ligne d'un passage : {numéro de ligne, entêtes, valeurs} ; créée si elle n'existe pas (une photo peut arriver la première) */
function auge_ligne_(u, p, id) {
  var sh = refus_onglet_(), n = refus_trouverLigne_(sh, "id", id), neuve = n < 0;
  if (neuve) {
    var tz = refus_tz_(), m = new Date(), q = auge_quand_(p, m);
    refus_ajouter_(sh, AUGE_ENTETES, { horodatage: m, date: "'" + Utilities.formatDate(q, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(q, tz, "HH:mm"),
      prenom: u.prenom, id: id, code_lot: AUGE_CODE, lot: "Vaches laitières (auge 6 h)", source: "auge6h" });
    n = refus_trouverLigne_(sh, "id", id);
  }
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], v = sh.getRange(n, 1, 1, ent.length).getValues()[0];
  if (String(v[ent.indexOf("code_lot")]) !== AUGE_CODE) throw new Error("Ce numéro est celui d'un autre refus.");
  return { neuve: neuve, lire: function (e) { var i = ent.indexOf(e); return i < 0 ? "" : v[i]; },
    ecrire: function (e, x) { var i = ent.indexOf(e); sh.getRange(n, i + 1).setValue(caseApi_(x)); v[i] = x; } };
}

function mod_refus_auge6h_(u, p) {
  var id = auge_id_(p), reste = String(p.reste || ""), ch = String(p.chauffe || "");
  if (!Object.prototype.hasOwnProperty.call(AUGE_RESTES, reste)) throw new Error("Dis ce qu'il reste : vide, un peu, beaucoup ou plus.");
  if (["oui", "non"].indexOf(ch) < 0) throw new Error("Réponds : ça chauffe ?");
  var l = auge_ligne_(u, p, id);
  if (String(l.lire("reste_auge")) === "") {   // déjà remplie : renvoi de la file, on ne touche à rien
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(p.heure || ""))) l.ecrire("heure", "'" + p.heure);
    l.ecrire("reste_min", AUGE_RESTES[reste]);
    l.ecrire("chauffe", ch);
    l.ecrire("consigne", String(p.consigne || "").slice(0, 200));
    l.ecrire("reste_auge", reste);             // en dernier : c'est elle qui dit « saisie complète »
    refus_journal_(u, "auge 6 h", reste + (ch === "oui" ? ", ça chauffe" : ", ne chauffe pas") + " – " + String(p.consigne || "").slice(0, 200));
  }
  return mod_refus_jour_(u, {});
}

function mod_refus_auge_photo_(u, p) {
  var id = auge_id_(p), cote = String(p.cote || "");
  if (!Object.prototype.hasOwnProperty.call(AUGE_COL_PHOTO, cote)) throw new Error("Repère de photo inconnu.");
  if (!p.photo || !p.photo.base64) throw new Error("Photo vide.");
  var l = auge_ligne_(u, p, id), col = AUGE_COL_PHOTO[cote];
  if (!l.lire(col)) {
    var nom = Utilities.formatDate(auge_quand_(p, new Date()), refus_tz_(), "yyyy-MM-dd_HHmm") + "_" + AUGE_CODE + "_" + u.prenom + "_" + cote;
    l.ecrire(col, refus_photo_(p.photo, nom));
    var notes = auge_notes_(l.lire("photos_notes"));
    notes[cote] = { repere: String(p.repere || "").slice(0, 40), prise_a: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(p.prise_a || "")) ? String(p.prise_a) : "", galerie: p.galerie === true };
    l.ecrire("photos_notes", JSON.stringify(notes));
  }
  return { recu: true, id: id, cote: cote };
}
function auge_notes_(v) { try { var o = JSON.parse(String(v || "{}")); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }

function mod_refus_auge_vue_(u, p) {
  if (!refus_estKevin_(u)) throw new Error("Réservé à Kevin.");
  var id = auge_id_(p), vu = typeof rauge_vue_ === "function" ? rauge_vue_(id) : null;
  if (vu) return vu;   // une saisie auge par auge
  if (refus_trouverLigne_(refus_onglet_(), "id", id) < 0) throw new Error("Cette auge n'est pas dans la base.");
  var l = auge_ligne_(u, p, id), tz = refus_tz_();
  if (!l.lire("vu_par_kevin")) l.ecrire("vu_par_kevin", "'" + Utilities.formatDate(new Date(), tz, "HH:mm"));
  return { vu_a: refus_heureStr_(l.lire("vu_par_kevin"), tz) };
}

/* Les passages « auge 6 h » d'aujourd'hui, dans l'ordre des heures (pas d'arrivée : une saisie gardée sans réseau peut arriver après une plus récente). Numéros Drive des photos : seulement pour qui a le droit de les voir. */
function refus_augesDuJour_(tz, avecPhotos) {
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  return refus_lignes_(REFUS_ONGLET, 400).filter(function (o) { return String(o.code_lot) === AUGE_CODE && refus_dateStr_(o.date, tz) === auj; }).map(function (o) {
    var notes = auge_notes_(o.photos_notes), photos = [];
    for (var c in AUGE_COL_PHOTO) if (o[AUGE_COL_PHOTO[c]]) {
      var n = notes[c] || {}, x = { cote: c, repere: String(n.repere || ""), prise_a: String(n.prise_a || ""), galerie: n.galerie === true };
      if (avecPhotos) x.id = String(o[AUGE_COL_PHOTO[c]]);
      photos.push(x);
    }
    return { id: String(o.id), prenom: String(o.prenom), heure: refus_heureStr_(o.heure, tz), reste: String(o.reste_auge || ""), resteMin: o.reste_min === "" ? "" : Number(o.reste_min), estime: true,
      chauffe: String(o.chauffe || ""), consigne: String(o.consigne || ""), photos: photos, vu_a: refus_heureStr_(o.vu_par_kevin, tz) };
  }).sort(function (a, b) { return a.heure < b.heure ? -1 : a.heure > b.heure ? 1 : 0; });
}
/* Pour le planning des mélangeuses : l'auge d'aujourd'hui comme une observation de refus, marquée « estime ».
   [] si rien n'est noté, ou si un vrai refus des vaches laitières est noté aujourd'hui (il compte plus). Jamais pour mesurer l'appétit. */
function refus_augeObservation_(tz) {
  if (refus_duJour_(tz, false).VL_BREHAND) return [];
  var l = refus_augesDuJour_(tz, false).filter(function (a) { return a.reste && /^\d{2}:\d{2}$/.test(a.heure); }), a = l[l.length - 1];
  if (!a) return [];
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  return [{ date: auj, heure: a.heure, t: Date.parse(auj + "T" + a.heure + ":00"), resteMin: a.resteMin, jetes: a.chauffe === "oui", estime: true }];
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
  /* la même consommation partout (Conso.gs), quand elle est là */
  if (typeof conso_vl_ === "function") { try { var tzc = refus_tz_(), cc = conso_vl_(tzc, Utilities.formatDate(new Date(), tzc, "yyyy-MM-dd")); if (cc && cc.kgH > 0) jour.VL_BREHAND = cc.kgH * 24; } catch (e) {} }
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
/* v0.6.8 : u.droits est un objet {écran: true} (Api.gs) ; lu comme une liste, il donnait une erreur technique au lieu de « réservé à Kevin » */
function refus_voitPhotos_(u) {
  var d = (u && u.droits) || {};
  return refus_estKevin_(u) || (typeof d.indexOf === "function" ? d.indexOf("refus_photos") >= 0 : Object.prototype.hasOwnProperty.call(d, "refus_photos") && d.refus_photos === true);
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
  var large = sh.getLastColumn(), ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0] : [];
  var manque = entetes.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    /* v0.6.8 : la feuille est agrandie AVANT d'écrire un en-tête au-delà de sa dernière colonne (comme mel_ajouter_) */
    var max = typeof sh.getMaxColumns === "function" ? sh.getMaxColumns() : 0;
    if (max && max < large + manque.length) sh.insertColumnsAfter(max, large + manque.length - max);
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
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
