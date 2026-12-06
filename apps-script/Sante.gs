/* =====================================================================
   Module Santé (appli Arvorik v0.3) – actions « sante.xxx » appelées par le socle (Api.gs) :
     mod_sante_<action>_(u, p)   u = {prenom, role, droits}   p = données envoyées par le téléphone
   Aucun identifiant de fichier ni de dossier dans ce code : tout est dans les propriétés du script
   (Fichier > Paramètres du projet > Propriétés du script), réglées une fois par Kevin :
     SANTE_BASE_FICHIER      id du fichier Drive base_sante_v3.json (la base santé ne va jamais sur GitHub)
     SANTE_PK_DOSSIER        id du dossier Drive où sont les classeurs « Partie Kevin – vN »
     SANTE_PHOTOS_DOSSIER    (facultatif) id du dossier des photos ; sinon dossier « Arvorik – photos santé » créé à la racine
     SANTE_ANIMAUX_FICHIER   (facultatif) id d'un JSON {animaux:[{numero, nom, categorie, lactation, jours, age_jours, gestante, lot}]}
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

/* ---------- sante.base : la base santé, allégée pour le téléphone ---------- */
function mod_sante_base_(u, p) {
  var f = DriveApp.getFileById(santePropriete_("SANTE_BASE_FICHIER", true));
  var version = String(f.getLastUpdated().getTime());
  if (p && p.version && String(p.version) === version) return { inchange: true, version: version };
  var b = JSON.parse(f.getBlob().getDataAsString("UTF-8"));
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
  return { base: santeNettoyer_(out), version: version };
}
/* SA3 : prénoms sans accès à la santé (réglage sante.acces.exclus de Kevin, sinon reglages.acces.exclus de la base).
   Le cache de la version n'est pas un contournement : sans base reçue une première fois, le téléphone n'a rien. */
function santeExclu_(u, b) {
  if (santeEstKevin_(u)) return false;
  var r = typeof reglageApi_ === "function" ? String(reglageApi_("sante.acces.exclus", "") || "") : "";
  var l = r ? r.split(/\s*[;,]\s*/) : (((b && b.reglages) || {}).acces || {}).exclus || [];
  var n = function (x) { return String(x || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); };
  return l.map(n).indexOf(n(u && u.prenom)) >= 0;
}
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
  var kevin = santeEstKevin_(u), cache = CacheService.getScriptCache(), cc = "sante_choix_" + (kevin ? "k" : "s");
  var c = cache.get(cc);
  if (c) return JSON.parse(c);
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
  ongletApi_(SANTE_ONGLET_PASSAGES, SANTE_ENTETES_PASSAGES).appendRow(ligne);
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
  ongletApi_(SANTE_ONGLET_PHOTOS, ["Horodatage", "Id passage", "Prénom", "Animal", "Étape", "Image choisie", "Fichier", "Lien"])
    .appendRow([now, santeTexte_(p.id, 40), u.prenom, santeTexte_(p.animal, 20), santeTexte_(p.cle, 30), santeTexte_(p.exemple, 60), nom, f.getUrl()]);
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
  var tz = santeTz_();
  ongletApi_(SANTE_ONGLET_SUIVI, ["Horodatage", "Heure (téléphone)", "Prénom", "Id passage", "Animal", "Événement"])
    .appendRow([new Date(), p.heure_locale ? Utilities.formatDate(new Date(p.heure_locale), tz, "dd/MM/yyyy HH:mm") : "", u.prenom,
      santeTexte_(p.id, 40), santeTexte_(p.animal, 20), santeTexte_(p.evenement, 120)]);
  return { enregistre: true };
}

/* ---------- sante.jour : passages du jour (Kevin : tous ; salarié : les siens) ---------- */
function mod_sante_jour_(u, p) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(SANTE_ONGLET_PASSAGES), tz = santeTz_();
  if (!sh || sh.getLastRow() < 2) return { passages: [] };
  var n = Math.min(sh.getLastRow() - 1, 400), d = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy");
  var t = sh.getRange(sh.getLastRow() - n + 1, 1, n, SANTE_ENTETES_PASSAGES.length).getValues();
  var liens = {}, ph = ss.getSheetByName(SANTE_ONGLET_PHOTOS);
  if (ph && ph.getLastRow() > 1 && santeEstKevin_(u)) {
    var m = Math.min(ph.getLastRow() - 1, 600);
    ph.getRange(ph.getLastRow() - m + 1, 1, m, 8).getValues().forEach(function (r) { (liens[r[1]] = liens[r[1]] || []).push(r[7]); });
  }
  var vus = {}, out = [];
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
