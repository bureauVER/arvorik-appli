/* =====================================================================
   Images de comparaison (v0.3, 06/12/2026) – fonction d'ADMINISTRATION, à lancer par Kevin
   depuis l'éditeur Apps Script de la base (menu « Exécuter » › imagesImporter).
   Remplit l'onglet « Images » à partir d'un dossier Drive PRIVÉ (jamais GitHub) :
     - dossier : propriété de script IMAGES_DOSSIER_ID (sinon un dossier nommé « Arvorik – images de comparaison ») ;
     - un sous-dossier par catégorie (bouses, cmt, lait_premiers_jets, refus_auge…) = colonne « Catégorie » ;
     - à la racine du dossier : images_catalogue.csv (id, categorie, titre, fichier, source, licence, type, valeur, legende)
       → titre, source, licence, valeur (réponse proposée), légende. Sans ligne dans le CSV : titre = nom du fichier ;
     - facultatif : a_telecharger.csv (images libres en ligne, Wikimedia) : lien https gardé tel quel,
       actif seulement si licence_verifiee = oui.
   Les images du livre « Le bovin malade » portent bloque_accord_editeur = oui : l'API ne les sert pas
   tant que Kevin n'a pas mis le réglage images.bovin_malade_autorise à « oui » (accord écrit de l'éditeur).
   Rien n'est effacé : une ligne dont le fichier a disparu passe à Actif = « non (fichier absent) ».
   La colonne Actif choisie par Kevin (« non ») est gardée d'une importation à l'autre.
   Aucun prix, aucun identifiant dans ce fichier.
   ===================================================================== */
var IMAGES_DOSSIER_NOM = "Arvorik – images de comparaison";
/* image tirée du livre (licence « usage interne Bovin malade… », ou source qui commence par « Le bovin malade ») ;
   un schéma dessiné « d'après » le livre n'est pas bloqué. */
var IMAGES_BLOQUE_LICENCE = /bovin malade|accord (écrit|ecrit) attendu/i, IMAGES_BLOQUE_SOURCE = /^\s*le bovin malade\b/i;

/* Lancer à la main (éditeur Apps Script). Renvoie et note dans les journaux un petit bilan. */
function imagesImporter() {
  var dossier = imagesDossier_();
  var catalogue = imagesLireCsv_(dossier, "images_catalogue.csv");
  var parFichier = {};
  catalogue.forEach(function (l) { if (l.fichier) parFichier[imagesCleFichier_(l.fichier)] = l; });

  /* 1. fichiers des sous-dossiers */
  var trouvees = [];
  var sous = dossier.getFolders();
  while (sous.hasNext()) {
    var sd = sous.next(), cat = imagesCat_(sd.getName());
    if (!cat) continue;
    var fs = sd.getFiles();
    while (fs.hasNext()) {
      var f = fs.next();
      if (!/^image\//.test(f.getMimeType())) continue;
      var l = parFichier[imagesCleFichier_(sd.getName() + "/" + f.getName())] || {};
      var id = String(l.id || (cat + "_" + f.getName().replace(/\.[a-z0-9]+$/i, ""))).trim();
      var source = String(l.source || "Photo de la ferme (" + sd.getName() + ")"), licence = String(l.licence || "");
      trouvees.push({ id: id, categorie: cat, titre: String(l.titre || f.getName().replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ")),
        fichier: f.getId(), source: source, licence: licence, valeur: String(l.valeur || ""), legende: String(l.legende || ""), type: String(l.type || "comparaison"),
        bloque: imagesBloquee_(l, source, licence) });
    }
  }
  /* 2. images libres en ligne (lien https), si le fichier est là */
  imagesLireCsv_(dossier, "a_telecharger.csv").forEach(function (l, k) {
    var url = String(l.url_fichier || "").trim(), cat = imagesCat_(l.categorie);
    if (!/^https:\/\//.test(url) || !cat) return;
    var verifiee = /^(oui|vrai|true|1)$/i.test(String(l.licence_verifiee || "").trim());
    trouvees.push({ id: "libre_" + cat + "_" + (k + 1), categorie: cat, titre: String(l.titre || ""), fichier: url,
      source: String(l.auteur || "") + (l.page_source ? " – " + l.page_source : ""), licence: String(l.licence || ""), valeur: String(l.valeur || ""),
      legende: "", type: "comparaison", bloque: false, actif: verifiee ? "" : "non (licence à vérifier)" });
  });

  /* 3. écriture dans l'onglet Images (mise à jour par Id, rien d'effacé) */
  var bilan = verrouApi_(function () { return imagesEcrire_(trouvees); });
  var autorise = imagesBovinMaladeAutorise_();
  var msg = "Images : " + bilan.ajoutees + " ajoutée(s), " + bilan.mises_a_jour + " mise(s) à jour, " + bilan.absentes + " fichier(s) absent(s) ; " +
    bilan.bloquees + " image(s) du « Bovin malade » " + (autorise ? "SERVIES (images.bovin_malade_autorise = oui : accord écrit de l'éditeur reçu)"
      : "bloquée(s) tant que images.bovin_malade_autorise ≠ oui") + ". Par catégorie : " +
    Object.keys(bilan.parCategorie).sort().map(function (c) { return c + " " + bilan.parCategorie[c]; }).join(", ");
  Logger.log(msg);
  return msg;
}

/* ---------- outils ---------- */
/* réglage images.bovin_malade_autorise (onglet Reglages de la base ; « oui » posé au déploiement : accord écrit de l'éditeur reçu, I1).
   Même lecture que l'API (Api.gs › imagesBloqueesAutoriseesApi_) ; l'importation ne change rien aux images, seul l'API filtre. */
function imagesBovinMaladeAutorise_() {
  if (typeof imagesBloqueesAutoriseesApi_ === "function") return imagesBloqueesAutoriseesApi_();
  return typeof reglageApi_ === "function" && /^(oui|vrai|true|1)$/i.test(String(reglageApi_("images.bovin_malade_autorise", "non")).trim());
}
function imagesDossier_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("IMAGES_DOSSIER_ID") || "").trim();
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName(IMAGES_DOSSIER_NOM);
  if (it.hasNext()) return it.next();
  throw new Error("Dossier des images introuvable : créer la propriété de script IMAGES_DOSSIER_ID ou un dossier « " + IMAGES_DOSSIER_NOM + " ».");
}
function imagesCat_(nom) { return String(nom || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, ""); }
function imagesCleFichier_(chemin) { return String(chemin || "").trim().toLowerCase().replace(/\\/g, "/"); }
function imagesBloquee_(l, source, licence) {
  var x = String(l.bloque_accord_editeur || "").trim();
  if (x) return /^(oui|vrai|true|1|x)$/i.test(x);
  return IMAGES_BLOQUE_LICENCE.test(licence) || IMAGES_BLOQUE_SOURCE.test(source);
}
/* CSV à la racine du dossier → [{colonne: valeur}] (en-têtes en minuscules) ; [] si absent */
function imagesLireCsv_(dossier, nom) {
  var it = dossier.getFilesByName(nom);
  if (!it.hasNext()) return [];
  var t = it.next().getBlob().getDataAsString("UTF-8").replace(/^﻿/, "");
  var v = Utilities.parseCsv(t);
  if (!v.length) return [];
  var tete = v[0].map(function (h) { return String(h).trim().toLowerCase(); });
  return v.slice(1).filter(function (r) { return r.join("").trim(); }).map(function (r) {
    var o = {}; tete.forEach(function (h, k) { o[h] = r[k] === undefined ? "" : String(r[k]); }); return o;
  });
}
/* met l'en-tête de l'onglet au format v0.3 (colonnes manquantes ajoutées à droite, rien de déplacé) */
function imagesOnglet_() {
  var sh = ongletApi_(API_IMAGES, IMAGES_ENTETES);
  var n = Math.max(sh.getLastColumn(), 1), tete = sh.getRange(1, 1, 1, n).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  IMAGES_ENTETES.forEach(function (h) {
    if (tete.indexOf(h) < 0) { tete.push(h); sh.getRange(1, tete.length).setValue(h).setFontWeight("bold"); }
  });
  return { sh: sh, tete: tete };
}
function imagesEcrire_(trouvees) {
  var o = imagesOnglet_(), sh = o.sh, tete = o.tete, c = {};
  tete.forEach(function (h, k) { c[h] = k; });
  var nl = sh.getLastRow(), lignes = nl > 1 ? sh.getRange(2, 1, nl - 1, tete.length).getValues() : [];
  var parId = {}; lignes.forEach(function (r, k) { if (r[c["Id"]]) parId[String(r[c["Id"]])] = k; });
  var bilan = { ajoutees: 0, mises_a_jour: 0, absentes: 0, bloquees: 0, parCategorie: {} }, vus = {};
  trouvees.forEach(function (x) {
    vus[x.id] = 1;
    bilan.parCategorie[x.categorie] = (bilan.parCategorie[x.categorie] || 0) + 1;
    if (x.bloque) bilan.bloquees++;
    var k = parId[x.id], r;
    if (k === undefined) { r = tete.map(function () { return ""; }); lignes.push(r); parId[x.id] = lignes.length - 1; bilan.ajoutees++; }
    else { r = lignes[k]; bilan.mises_a_jour++; }
    r[c["Id"]] = x.id; r[c["Catégorie"]] = x.categorie; r[c["Titre"]] = x.titre; r[c["Fichier Drive"]] = x.fichier; r[c["Source"]] = x.source;
    r[c["Licence"]] = x.licence; r[c["Valeur"]] = x.valeur; r[c["Légende"]] = x.legende; r[c["Type"]] = x.type;
    r[c["bloque_accord_editeur"]] = x.bloque ? "oui" : "non";
    var actif = String(r[c["Actif"]] || "").trim();
    if (x.actif) r[c["Actif"]] = x.actif;                                   // licence pas vérifiée
    else if (!actif || /fichier absent|licence à vérifier/.test(actif)) r[c["Actif"]] = "oui";   // le « non » de Kevin est gardé
  });
  lignes.forEach(function (r) {
    var id = String(r[c["Id"]] || ""), f = String(r[c["Fichier Drive"]] || "");
    if (id && !vus[id] && idDriveApi_(f)) { r[c["Actif"]] = "non (fichier absent)"; bilan.absentes++; }
  });
  if (lignes.length) sh.getRange(2, 1, lignes.length, tete.length).setValues(casesApi_(lignes));
  return bilan;
}
