/* =====================================================================
   Module Veaux (v0.3, version simple) : naissances et buvées.
   - veaux.liste     → mod_veaux_liste_(u, p)     : naissances des 14 derniers jours, buvées du jour, vêlages attendus.
   - veaux.naissance → mod_veaux_naissance_(u, p) : une ligne dans l'onglet « Veaux – naissances ».
   - veaux.buvee     → mod_veaux_buvee_(u, p)     : une ligne dans l'onglet « Veaux – buvées ».
   Photos : dossier Drive « Arvorik – photos veaux » (jamais sur GitHub). Sans photo : la raison est notée.
   - veaux.lait      → mod_veaux_lait_(u, p)      : lait des veaux par jour (volumes seulement, jamais de prix).
   Lait des veaux (v0.4, L1) : le PC des robots dépose chaque jour l'export Horizon « Liste des dernières traites »
   (0 à 7 jours, ou 0 à 14) dans un dossier Drive ; veauxLaitImporter() (déclencheur quotidien) le lit, somme les
   litres par date et par destination (tank 1, tank 2 = veaux, M4Use, égout = lait jeté) et écrit l'onglet
   « Veaux – lait (Horizon) ». Consigne d'export : logiciel/deploiement/consigne_export_horizon_lait_veaux.md.
   Propriété de script facultative : VEAUX_LAIT_DOSSIER (sinon dossier « Horizon – Liste des dernières traites »).
   Réglage facultatif : veaux.lait_destinations = {"texte vu dans Horizon": "tank1|tank2|m4use|egout|autre"}.
   ===================================================================== */
var VEAUX_NAISSANCES = "Veaux – naissances";
var VEAUX_BUVEES = "Veaux – buvées";
var VEAUX_PHOTOS = "Arvorik – photos veaux";
var VEAUX_ENT_NAISSANCES = ["Horodatage", "Date", "Heure", "Prénom", "Mère", "Sexe", "Veau", "Boucle posée", "N° de boucle", "Poids bascule (kg)",
  "Brix colostrum (%)", "Colostrum bu (L)", "Heure colostrum", "Façon", "Photo boucle", "Photo bascule", "Photo Brix", "Chiffres lus sur les photos", "Remarque"];
var VEAUX_ENT_BUVEES = ["Horodatage", "Date", "Moment", "Prénom", "Tous ont bu", "Veaux qui n'ont pas bu", "Photo", "Remarque"];

function veauxTz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }
/* Une date écrite « AAAA-MM-JJ » peut être transformée en date par Sheets : on relit les deux formes. */
function veauxJour_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : String(v || ""); }
function veauxHeure_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, "HH:mm") : String(v || ""); }

function mod_veaux_liste_(u, p) {
  var ss = SpreadsheetApp.getActive(), tz = veauxTz_();
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var min = Utilities.formatDate(new Date(Date.now() - 14 * 864e5), tz, "yyyy-MM-dd");
  var out = { naissances: [], buvees: [], attendus: [] };
  var sh = ss.getSheetByName(VEAUX_NAISSANCES);
  if (sh && sh.getLastRow() > 1) {
    var n = Math.min(sh.getLastRow() - 1, 300);
    sh.getRange(sh.getLastRow() - n + 1, 1, n, VEAUX_ENT_NAISSANCES.length).getValues().forEach(function (r) {
      var d = veauxJour_(r[1], tz);
      if (d >= min) out.naissances.push({ date: d, heure: veauxHeure_(r[2], tz), par: String(r[3]), mere: String(r[4]), sexe: r[5], veau: String(r[8]), boucle: r[7], poids: r[9], brix: r[10], colostrumL: r[11], etatVeau: r[6] });
    });
    out.naissances.sort(function (a, b) { return (b.date + b.heure) < (a.date + a.heure) ? -1 : 1; });
  }
  var sb = ss.getSheetByName(VEAUX_BUVEES);
  if (sb && sb.getLastRow() > 1) {
    var m = Math.min(sb.getLastRow() - 1, 60);
    sb.getRange(sb.getLastRow() - m + 1, 1, m, VEAUX_ENT_BUVEES.length).getValues().forEach(function (r) {
      if (veauxJour_(r[1], tz) === auj) out.buvees.push({ moment: r[2], par: r[3], heure: Utilities.formatDate(r[0], tz, "HH:mm"), tous: r[4] });
    });
  }
  try { out.attendus = reproAttendus_(10); } catch (e) { out.attendusErreur = String(e.message || e); }
  return out;
}

function veauxPhoto_(ph, nom) {
  if (!ph) return "";
  if (ph.photo && ph.photo.base64) {
    var it = DriveApp.getFoldersByName(VEAUX_PHOTOS);
    var dossier = it.hasNext() ? it.next() : DriveApp.createFolder(VEAUX_PHOTOS);
    var type = ph.photo.type || "image/jpeg";
    var f = dossier.createFile(Utilities.newBlob(Utilities.base64Decode(ph.photo.base64), type, nom + (type === "image/png" ? ".png" : ".jpg")));
    return f.getUrl() + (ph.choixExemple ? " (ressemble à : " + ph.choixExemple + ")" : "");
  }
  return ph.raison ? "sans photo : " + String(ph.raison).slice(0, 200) : "";
}

function veauxNombre_(v, min, max, quoi) {
  if (v === "" || v === null || v === undefined) return "";
  var n = Number(String(v).replace(",", "."));
  if (isNaN(n) || n < min || n > max) throw new Error(quoi + " : un nombre entre " + min + " et " + max + ".");
  return n;
}

function mod_veaux_naissance_(u, p) {
  var mere = String(p.mere || "").trim();
  if (!mere) throw new Error("Le n° de la mère manque.");
  if (["Femelle", "Mâle"].indexOf(p.sexe) < 0) throw new Error("Choisis le sexe du veau.");
  var tz = veauxTz_();
  var date = /^\d{4}-\d{2}-\d{2}$/.test(p.date || "") ? p.date : Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var vivant = p.etatVeau !== "mort-né";
  var photos = p.photos || {}, base = date + "_mere" + mere.replace(/[^0-9A-Za-z]/g, "");
  var lus = [];
  ["boucle", "pesee", "brix"].forEach(function (k) { var x = photos[k]; if (x && x.chiffreLu) lus.push(k + " : " + (x.chiffreLu.texte || x.chiffreLu.nombre) + (x.chiffreLu.confiance ? " (" + Math.round(x.chiffreLu.confiance) + " %)" : "")); });
  var ligne = [new Date(), date, String(p.heure || ""), u.prenom, mere, p.sexe, vivant ? "vivant" : "mort-né",
    vivant ? (p.boucle === "oui" ? "oui" : "non") : "", String(p.numeroVeau || "").slice(0, 20),
    vivant ? veauxNombre_(p.poids, 10, 90, "Poids") : "", vivant ? veauxNombre_(p.brix, 5, 40, "Brix") : "",
    vivant ? veauxNombre_(p.colostrumL, 0, 8, "Colostrum") : "", String(p.colostrumHeure || ""), String(p.colostrumFacon || ""),
    veauxPhoto_(photos.boucle, base + "_boucle"), veauxPhoto_(photos.pesee, base + "_bascule"), veauxPhoto_(photos.brix, base + "_brix"),
    lus.join(" | "), String(p.remarque || "").slice(0, 500)];
  ongletApi_(VEAUX_NAISSANCES, VEAUX_ENT_NAISSANCES).appendRow(ligne);
  if (typeof journalApi_ === "function") journalApi_(u, "naissance", "mère " + mere + " · " + p.sexe + (ligne[9] !== "" ? " · " + ligne[9] + " kg" : "") + (ligne[10] !== "" ? " · Brix " + ligne[10] + " %" : ""));
  return mod_veaux_liste_(u, {});
}

function mod_veaux_buvee_(u, p) {
  if (["matin", "soir"].indexOf(p.moment) < 0) throw new Error("Matin ou soir ?");
  if (["oui", "non"].indexOf(p.tous) < 0) throw new Error("Dis si tous les veaux ont bu.");
  var tz = veauxTz_(), date = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  ongletApi_(VEAUX_BUVEES, VEAUX_ENT_BUVEES).appendRow([new Date(), date, p.moment, u.prenom, p.tous, String(p.pasBu || "").slice(0, 300),
    veauxPhoto_(p.photo, date + "_buvee_" + p.moment), String(p.remarque || "").slice(0, 500)]);
  if (typeof journalApi_ === "function") journalApi_(u, "buvée", p.moment + " · tous : " + p.tous + (p.pasBu ? " · pas bu : " + p.pasBu : ""));
  return mod_veaux_liste_(u, {});
}

/* =====================================================================
   Lait des veaux : import du rapport Horizon « Liste des dernières traites »
   Parseur tolérant : colonnes repérées par leur NOM (ordre libre, accents abîmés acceptés, lignes de titre
   au-dessus de l'en-tête, ligne « Total » ignorée), séparateur ; , ou tabulation, dates jj/mm/aaaa ou aaaa-mm-jj.
   Fonctions pures (testées par tests/veaux_lait_gs_test.js) : veauxLaitTable_, veauxLaitColonnes_, veauxLaitLire_,
   veauxLaitDestination_, veauxLaitAgreger_, veauxLaitFusionner_.
   ===================================================================== */
var VEAUX_LAIT = "Veaux – lait (Horizon)";
var VEAUX_LAIT_DOSSIER_NOM = "Horizon – Liste des dernières traites";
var VEAUX_LAIT_ENTETES = ["Date", "Tank 1", "Tank 2 (veaux)", "M4Use", "Égout (lait jeté)", "Autre", "Lait aux veaux (tank 2 + M4Use)", "Total",
  "Nb de traites", "Unité", "Jour complet", "Destinations non reconnues", "Fichier", "Importé le"];
var VEAUX_LAIT_DEST = ["tank1", "tank2", "m4use", "egout", "autre"];

function veauxLaitNorm_(x) {
  return String(x === null || x === undefined ? "" : x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
/* texte CSV → tableau (séparateur deviné sur les premières lignes, guillemets gérés) */
function veauxLaitTable_(texte) {
  var t = String(texte || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  var tete = t.split("\n").slice(0, 20).join("\n"), compte = function (c) { return tete.split(c).length; };
  var sep = [";", "\t", ","].sort(function (a, b) { return compte(b) - compte(a); })[0];
  var out = [], ligne = [], champ = "", q = false;
  for (var i = 0; i < t.length; i++) {
    var c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { champ += '"'; i++; } else q = false; } else champ += c; }
    else if (c === '"') q = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n") { ligne.push(champ); out.push(ligne); ligne = []; champ = ""; }
    else champ += c;
  }
  if (champ !== "" || ligne.length) { ligne.push(champ); out.push(ligne); }
  return out.filter(function (l) { return l.join("").trim() !== ""; });
}
/* repère les colonnes par leur nom ; renvoie null si l'en-tête n'est pas là */
function veauxLaitColonnes_(entetes) {
  var h = entetes.map(veauxLaitNorm_), c = { date: -1, heure: -1, quantite: -1, destination: -1, unite: "" };
  var PAS_DATE = /velage|naissance|insemin|tarissement|chaleur|sortie|entree|controle/;
  var rangDate = function (x) {
    if (PAS_DATE.test(x)) return 0;
    if (/\bdate\b/.test(x) && /trait/.test(x)) return 5;
    if (/^(date et heure|date heure|date)$/.test(x)) return 4;
    if (/\bdate\b/.test(x)) return 3;
    if (/\bdebut\b/.test(x)) return 2;
    if (/\bheure\b|\bmoment\b/.test(x)) return 1;              // souvent l'heure seule : vérifié sur les données
    return 0;
  };
  var PAS_QTE = /moyen|attendu|prevu|debit|vitesse|duree|conductiv|temperature|\bmg\b|\btb\b|\btp\b|graisse|proteine|cellul|intervalle|refus|concentr|aliment|couleur|sang|destin|separ|raison|quartier|\b(ag|ad|pg|pd|av|ar)\b|\bjour\b|24 ?h|lactation|poids|numero|robot|box|\bnom\b|\bn\b/;
  var rangQte = function (x) {
    if (PAS_QTE.test(x)) return 0;
    if (/production|rendement|lait trait|quantite de lait|volume de lait/.test(x)) return 4;
    if (/\blait\b/.test(x)) return 3;
    if (/quantit|volume|litre|\bkg\b|\bl\b/.test(x)) return 2;
    return 0;
  };
  var rangDest = function (x) {
    if (/destination/.test(x)) return 3;
    if (/vanne|\bsepar|\btank\b|envoi/.test(x)) return 1;
    return 0;
  };
  var meilleur = function (rang) { var k = -1, r = 0; h.forEach(function (x, i) { var v = rang(x); if (v > r) { r = v; k = i; } }); return k; };
  c.date = meilleur(rangDate); c.quantite = meilleur(rangQte); c.destination = meilleur(rangDest);
  /* colonnes de date possibles, de la plus probable à la moins probable (vérifiées ensuite sur les données) */
  c.datesPossibles = h.map(function (x, i) { return [rangDate(x), i]; }).filter(function (x) { return x[0] > 0; })
    .sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; }).map(function (x) { return x[1]; });
  if (c.date < 0 || c.quantite < 0 || c.destination < 0) return null;
  var hq = String(entetes[c.quantite]);
  c.unite = /\(\s*kg\s*\)|\bkg\b/i.test(hq) ? "kg" : /\(\s*l\s*\)|litre/i.test(hq) ? "L" : "";
  c.noms = { date: String(entetes[c.date]), quantite: hq, destination: String(entetes[c.destination]) };
  return c;
}
/* date d'une cellule → « aaaa-mm-jj » (Date de Sheets, jj/mm/aaaa [hh:mm], aaaa-mm-jj[Thh:mm]) ; "" sinon */
function veauxLaitDate_(v) {
  var deux = function (n) { return (n < 10 ? "0" : "") + n; };
  if (v instanceof Date || (v && typeof v.getFullYear === "function")) return isNaN(v.getTime()) ? "" : v.getFullYear() + "-" + deux(v.getMonth() + 1) + "-" + deux(v.getDate());
  var s = String(v || "").trim(), m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return m[1] + "-" + deux(+m[2]) + "-" + deux(+m[3]);
  if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(s))) {
    var a = +m[3]; if (a < 100) a += 2000;
    if (+m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return "";
    return a + "-" + deux(+m[2]) + "-" + deux(+m[1]);
  }
  return "";
}
function veauxLaitNombre_(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  var s = String(v || "").replace(/[\s ]/g, "").replace(/(kg|l)$/i, "");
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, "");
  s = s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}
/* destination Horizon → tank1 | tank2 | m4use | egout | autre ; « correspondances » (réglage de Kevin) passe avant */
function veauxLaitDestination_(texte, correspondances) {
  var x = veauxLaitNorm_(texte), corr = correspondances || {};
  for (var k in corr) if (veauxLaitNorm_(k) === x && VEAUX_LAIT_DEST.indexOf(String(corr[k])) >= 0) return String(corr[k]);
  if (/m ?4 ?use/.test(x)) return "m4use";
  if (/egout|drain|jete|rejet|poubelle|evacu/.test(x)) return "egout";
  if (/tank ?2|tank b\b/.test(x)) return "tank2";
  if (/tank ?1|tank a\b|^tank$|^tank principal$|^tank lait$/.test(x)) return "tank1";
  return "autre";
}
/* tableau complet → lignes {date, litres, dest} ; l'en-tête est cherché dans les 15 premières lignes */
function veauxLaitLire_(table, correspondances) {
  var c = null, i0 = -1;
  for (var i = 0; i < Math.min(table.length, 15) && !c; i++) { c = veauxLaitColonnes_(table[i] || []); if (c) i0 = i; }
  if (!c) throw new Error("Rapport Horizon pas reconnu : il faut les colonnes date de la traite, quantité de lait et destination du lait.");
  /* la colonne de date retenue est la 1re dont les cellules sont vraiment des dates (une colonne « Heure » seule est écartée) */
  var essai = table.slice(i0 + 1, i0 + 31);
  c.date = c.datesPossibles.filter(function (k) {
    var bons = essai.filter(function (r) { return veauxLaitDate_((r || [])[k]); }).length;
    return bons > 0 && bons >= essai.length / 2;
  })[0];
  if (c.date === undefined) throw new Error("Rapport Horizon : aucune colonne ne contient des dates (jj/mm/aaaa).");
  c.noms.date = String(table[i0][c.date]);
  var lignes = [], inconnues = {}, ignorees = 0;
  for (var j = i0 + 1; j < table.length; j++) {
    var r = table[j] || [], d = veauxLaitDate_(r[c.date]), q = veauxLaitNombre_(r[c.quantite]);
    if (!d || q === null || q < 0) { ignorees++; continue; }                      // ligne « Total », vide, ou traite sans chiffre
    var brut = String(r[c.destination] === undefined ? "" : r[c.destination]).trim(), dest = veauxLaitDestination_(brut, correspondances);
    if (dest === "autre") inconnues[brut || "(vide)"] = (inconnues[brut || "(vide)"] || 0) + 1;
    lignes.push({ date: d, litres: q, dest: dest });
  }
  return { lignes: lignes, unite: c.unite, colonnes: c.noms, ligneEntete: i0 + 1, ignorees: ignorees, inconnues: inconnues };
}
/* lignes → {aaaa-mm-jj: {tank1, tank2, m4use, egout, autre, n}} ; « complet » = jour entre le premier et le dernier jour du fichier */
function veauxLaitAgreger_(lignes) {
  var j = {}, dates = [];
  lignes.forEach(function (l) {
    if (!j[l.date]) { j[l.date] = { tank1: 0, tank2: 0, m4use: 0, egout: 0, autre: 0, n: 0 }; dates.push(l.date); }
    j[l.date][l.dest] += l.litres; j[l.date].n++;
  });
  dates.sort();
  dates.forEach(function (d, k) {
    VEAUX_LAIT_DEST.forEach(function (x) { j[d][x] = Math.round(j[d][x] * 10) / 10; });
    j[d].complet = k > 0 && k < dates.length - 1;      // 1er et dernier jour d'un export glissant : souvent coupés
  });
  return j;
}
/* fusion avec ce qui est déjà dans l'onglet : un jour est remplacé seulement si le nouveau fichier a au moins
   autant de traites (un jour coupé au bord d'un export n'écrase jamais un jour complet) */
function veauxLaitFusionner_(existant, nouveau) {
  var out = {}, k;
  for (k in existant) out[k] = existant[k];
  var bilan = { ajoutes: 0, remplaces: 0, gardes: 0 };
  for (k in nouveau) {
    var a = out[k], b = nouveau[k];
    if (!a) { out[k] = b; bilan.ajoutes++; }
    else if (b.n >= a.n) { b.complet = b.complet || (a.complet && b.n >= a.n); out[k] = b; bilan.remplaces++; }
    else bilan.gardes++;
  }
  return { jours: out, bilan: bilan };
}

/* ---------- Drive : dossier, lecture d'un fichier, onglet ---------- */
function veauxLaitDossier_() {
  var id = String(PropertiesService.getScriptProperties().getProperty("VEAUX_LAIT_DOSSIER") || "").trim();
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName(VEAUX_LAIT_DOSSIER_NOM);
  if (it.hasNext()) return it.next();
  throw new Error("Dossier des exports Horizon introuvable : créer « " + VEAUX_LAIT_DOSSIER_NOM + " » ou la propriété de script VEAUX_LAIT_DOSSIER.");
}
function veauxLaitTexte_(f) {
  var blob = f.getBlob(), b = blob.getBytes();
  if (b.length > 1 && (b[0] & 255) === 0xFF && (b[1] & 255) === 0xFE) return blob.getDataAsString("UTF-16LE");
  if (b.length > 1 && (b[0] & 255) === 0xFE && (b[1] & 255) === 0xFF) return blob.getDataAsString("UTF-16BE");
  var t = blob.getDataAsString("UTF-8");
  return t.indexOf("�") >= 0 ? blob.getDataAsString("windows-1252") : t;   // export Windows sans UTF-8
}
function veauxLaitTableFichier_(f) {
  var type = String(f.getMimeType() || ""), nom = String(f.getName() || "");
  if (type === MimeType.GOOGLE_SHEETS) return SpreadsheetApp.openById(f.getId()).getSheets()[0].getDataRange().getValues();
  if (/\.(csv|txt)$/i.test(nom) || /^text\//.test(type)) return veauxLaitTable_(veauxLaitTexte_(f));
  if (/\.xlsx?$/i.test(nom) || /excel|spreadsheetml/.test(type)) {
    if (typeof Drive === "undefined") throw new Error(nom + " : fichier Excel. Exporter en CSV (voir la consigne) ou activer le service avancé Drive.");
    var copie = Drive.Files.copy({ title: nom + " (lecture)", name: nom + " (lecture)", mimeType: MimeType.GOOGLE_SHEETS }, f.getId());
    try { return SpreadsheetApp.openById(copie.id).getSheets()[0].getDataRange().getValues(); }
    finally { DriveApp.getFileById(copie.id).setTrashed(true); }
  }
  return null;                                                                // autre fichier : ignoré
}
function veauxLaitLireOnglet_() {
  var sh = ongletApi_(VEAUX_LAIT, VEAUX_LAIT_ENTETES), tz = veauxTz_(), jours = {}, info = {};
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, VEAUX_LAIT_ENTETES.length).getValues().forEach(function (r) {
    var d = veauxJour_(r[0], tz); if (!d) return;
    jours[d] = { tank1: +r[1] || 0, tank2: +r[2] || 0, m4use: +r[3] || 0, egout: +r[4] || 0, autre: +r[5] || 0, n: +r[8] || 0, complet: r[10] === "oui" };
    info[d] = { unite: r[9], inconnues: r[11], fichier: r[12], importe: r[13] };
  });
  return { sh: sh, jours: jours, info: info };
}

/* Lancé chaque jour par un déclencheur (veauxLaitInstallerDeclencheur) ou à la main dans l'éditeur Apps Script.
   Les fichiers lus partent dans le sous-dossier « importés » (rien n'est effacé). */
function veauxLaitImporter() {
  var dossier = veauxLaitDossier_(), sousIt = dossier.getFoldersByName("importés");
  var faits = sousIt.hasNext() ? sousIt.next() : dossier.createFolder("importés");
  var corr = {};
  try { var r = typeof reglageApi_ === "function" ? reglageApi_("veaux.lait_destinations", "") : ""; if (r) corr = JSON.parse(r); } catch (e) { corr = {}; }
  var fichiers = [], it = dossier.getFiles();
  while (it.hasNext()) fichiers.push(it.next());
  fichiers.sort(function (a, b) { return a.getLastUpdated().getTime() - b.getLastUpdated().getTime(); });   // le plus ancien d'abord
  var bilan = { fichiers: 0, erreurs: [], ajoutes: 0, remplaces: 0, gardes: 0 };
  verrouApi_(function () {
    var O = veauxLaitLireOnglet_(), tz = veauxTz_(), maintenant = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd HH:mm");
    fichiers.forEach(function (f) {
      try {
        var table = veauxLaitTableFichier_(f); if (!table) return;
        var lu = veauxLaitLire_(table, corr), agr = veauxLaitAgreger_(lu.lignes), fu = veauxLaitFusionner_(O.jours, agr);
        O.jours = fu.jours;
        Object.keys(agr).forEach(function (d) {
          if (O.jours[d] !== agr[d]) return;                                          // jour gardé (fichier plus court)
          O.info[d] = { unite: lu.unite || "?", inconnues: Object.keys(lu.inconnues).join(" ; "), fichier: f.getName(), importe: maintenant };
        });
        ["ajoutes", "remplaces", "gardes"].forEach(function (k) { bilan[k] += fu.bilan[k]; });
        bilan.fichiers++;
        f.moveTo(faits);
      } catch (e) { bilan.erreurs.push(f.getName() + " : " + (e.message || e)); }
    });
    var dates = Object.keys(O.jours).sort(), lignes = dates.map(function (d) {
      var j = O.jours[d], i = O.info[d] || {};
      return [d, j.tank1, j.tank2, j.m4use, j.egout, j.autre, Math.round((j.tank2 + j.m4use) * 10) / 10,
        Math.round((j.tank1 + j.tank2 + j.m4use + j.egout + j.autre) * 10) / 10, j.n, i.unite || "", j.complet ? "oui" : "non", i.inconnues || "", i.fichier || "", i.importe || ""];
    });
    if (O.sh.getLastRow() > 1) O.sh.getRange(2, 1, O.sh.getLastRow() - 1, VEAUX_LAIT_ENTETES.length).clearContent();
    if (lignes.length) { O.sh.getRange(2, 1, lignes.length, VEAUX_LAIT_ENTETES.length).setNumberFormat("@").setValues(lignes); }
  });
  var msg = "Lait des veaux : " + bilan.fichiers + " fichier(s) lu(s), " + bilan.ajoutes + " jour(s) ajouté(s), " + bilan.remplaces + " remplacé(s), " +
    bilan.gardes + " gardé(s)" + (bilan.erreurs.length ? " ; ERREURS : " + bilan.erreurs.join(" | ") : "");
  Logger.log(msg);
  if (typeof journalApi_ === "function") journalApi_({ prenom: "Import Horizon", role: "" }, "lait des veaux", msg);
  return msg;
}
/* À lancer une fois (éditeur Apps Script) : import chaque jour vers 10 h (après l'export du PC des robots). */
function veauxLaitInstallerDeclencheur() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "veauxLaitImporter") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("veauxLaitImporter").timeBased().everyDays(1).atHour(10).create();
  return "Déclencheur installé : veauxLaitImporter chaque jour vers 10 h.";
}

/* veaux.lait : les 14 derniers jours (volumes seulement) */
function mod_veaux_lait_(u, p) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(VEAUX_LAIT), tz = veauxTz_();
  if (!sh || sh.getLastRow() < 2) return { jours: [], vide: true };
  var n = Math.min(sh.getLastRow() - 1, Math.max(1, Math.min(Number(p && p.jours) || 14, 60)));
  var jours = sh.getRange(sh.getLastRow() - n + 1, 1, n, VEAUX_LAIT_ENTETES.length).getValues().map(function (r) {
    return { date: veauxJour_(r[0], tz), tank1: +r[1] || 0, tank2: +r[2] || 0, m4use: +r[3] || 0, egout: +r[4] || 0, autre: +r[5] || 0,
      veaux: +r[6] || 0, total: +r[7] || 0, traites: +r[8] || 0, unite: String(r[9] || ""), complet: r[10] === "oui", inconnues: String(r[11] || ""), importe: String(r[13] || "") };
  }).reverse();
  return { jours: jours };
}

/* Rôles par défaut (mêmes que modules/veaux.js) : le socle (Api.gs) les applique ; une case cochée par Kevin passe avant. */
function mod_veaux_roles_() { return ["salarie", "kevin"]; }
