/* =====================================================================
   Module Veaux (v0.3, version simple) : naissances et buvées.
   - veaux.liste     → mod_veaux_liste_(u, p)     : naissances des 14 derniers jours, buvées du jour, vêlages attendus.
   - veaux.naissance → mod_veaux_naissance_(u, p) : une ligne dans l'onglet « Veaux – naissances ».
   - veaux.buvee     → mod_veaux_buvee_(u, p)     : une ligne dans l'onglet « Veaux – buvées » (tous = a_bu : « Il a bu », un veau, noté dans la remarque).
   - veaux.malade_note → mod_veaux_malade_note_(u, p) : un veau noté malade, dans la liste ou non (historique seulement si absent).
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
  out.buvees = veauxBuveesDuJour_(auj, tz);
  out.buveesHier = veauxBuveesDuJour_(veauxPlusJours_(auj, -1), tz);       // « n'a pas bu » reste affiché jusqu'à la buvée suivante
  out.aBuPossible = true;
  try { out.attendus = reproAttendus_(10); } catch (e) { out.attendusErreur = String(e.message || e); }
  return out;
}

/* buvées d'un jour, avec les n° des veaux qui n'ont pas bu (SD-12) et la date (une réponse gardée de la veille ne compte pas pour aujourd'hui) */
function veauxBuveesDuJour_(auj, tz) {
  var sb = SpreadsheetApp.getActive().getSheetByName(VEAUX_BUVEES), out = [];
  if (!sb || sb.getLastRow() < 2) return out;
  var m = Math.min(sb.getLastRow() - 1, 120);
  sb.getRange(sb.getLastRow() - m + 1, 1, m, VEAUX_ENT_BUVEES.length).getValues().forEach(function (r) {
    if (veauxJour_(r[1], tz) !== auj) return;
    var x = { date: auj, moment: r[2], par: r[3], heure: Utilities.formatDate(r[0], tz, "HH:mm"), tous: r[4], pasBu: String(r[5] === null || r[5] === undefined ? "" : r[5]).trim() };
    if (r[4] === "a_bu") x.aBu = String(r[7] || "").replace(/^'?a bu : /, "").trim();       // « a bu : 99001 » dans la remarque
    out.push(x);
  });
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
  ongletApi_(VEAUX_NAISSANCES, VEAUX_ENT_NAISSANCES).appendRow(ligne.map(caseApi_));
  if (vivant) veauxFicheDepuisNaissance_(u, p, date);                      // v0.5 : la fiche du veau (à placer dans une niche)
  if (typeof journalApi_ === "function") journalApi_(u, "naissance", "mère " + mere + " · " + p.sexe + (ligne[9] !== "" ? " · " + ligne[9] + " kg" : "") + (ligne[10] !== "" ? " · Brix " + ligne[10] + " %" : ""));
  return mod_veaux_liste_(u, {});
}

function mod_veaux_buvee_(u, p) {
  if (["matin", "soir"].indexOf(p.moment) < 0) throw new Error("Matin ou soir ?");
  if (["oui", "non", "a_bu"].indexOf(p.tous) < 0) throw new Error("Dis si tous les veaux ont bu.");
  var aBu = p.tous === "a_bu" ? veauxTexte_(p.aBu, 20) : "";
  if (p.tous === "a_bu" && !aBu) throw new Error("Quel veau a bu ?");
  var tz = veauxTz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  /* saisie gardée sans réseau : le jour où elle a été notée (7 jours au plus), pas celui de l'envoi */
  var date = veauxDateOk_(p.date) && p.date < auj && veauxEcart_(p.date, auj) <= 7 ? p.date : auj;
  /* « ; » entre les n° : « 5210,5214 » serait lu par Sheets comme un nombre à virgule */
  ongletApi_(VEAUX_BUVEES, VEAUX_ENT_BUVEES).appendRow([new Date(), date, p.moment, u.prenom, p.tous, String(p.pasBu || "").replace(/\s*[,;]\s*/g, " ; ").slice(0, 300),
    veauxPhoto_(p.photo, date + "_buvee_" + p.moment), aBu ? "a bu : " + aBu : String(p.remarque || "").slice(0, 500)].map(caseApi_));
  if (typeof journalApi_ === "function") journalApi_(u, "buvée", p.moment + (aBu ? " · a bu : " + aBu : " · tous : " + p.tous + (p.pasBu ? " · pas bu : " + p.pasBu : "")));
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
    if (lignes.length) { O.sh.getRange(2, 1, lignes.length, VEAUX_LAIT_ENTETES.length).setNumberFormat("@").setValues(casesApi_(lignes)); }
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

/* =====================================================================
   v0.5 : NICHES DES VEAUX (copie de l'onglet « Niches » de l'Excel « Veaux & cuve »)
   Onglets de la base (créés au premier enregistrement, jamais effacés) :
   - « Veaux – allée »      : Ordre | Type (niche | case | repere) | Nom | Remarque. Ordre de l'allée d'OUEST en EST (niche 1 à l'ouest).
   - « Veaux – fiche »      : un veau par ligne (colonnes lues par leur NOM : on peut en ajouter à la main).
   - « Veaux – historique » : une ligne par geste (ajouts seulement) : fiche, vaccin, écornage, malade (photo), suivi, fin…
   Actions : veaux.niches, veaux.veau, veaux.veau_ecrire, veaux.soin, veaux.malade, veaux.suivi, veaux.traitement_fin,
   veaux.rehydratant, veaux.plan_ecrire (Kevin), veaux.consigne_valider (Kevin), veaux.allee_ecrire (Kevin).
   Réglages (onglet Reglages) : veaux.plan_lacte (JSON, Kevin), veaux.consignes_excel (JSON : consignes de soins lues dans
   l'Excel, « à valider » tant que le vétérinaire ne les a pas validées ; jamais envoyées aux salariés avant), veaux.responsables (Xavier).
   Import initial (lancé par Kevin dans l'éditeur Apps Script) : veauxImporterNiches() ; l'Excel est lu en LECTURE SEULE.
   Propriétés de script : VEAUX_EXCEL_FICHIER (id du classeur « Veaux & cuve », jamais dans le code), VEAUX_EXCEL_ONGLET (« Niches »).
   ===================================================================== */
var VEAUX_ALLEE = "Veaux – allée";
var VEAUX_FICHE = "Veaux – fiche";
var VEAUX_HISTO = "Veaux – historique";
var VEAUX_ENT_ALLEE = ["Ordre", "Type", "Nom", "Remarque"];
var VEAUX_COLS = [
  ["numero", "N° veau"], ["emplacement", "Emplacement (niche ou case)"], ["naissance", "Date de naissance"], ["sexe", "Sexe"], ["race", "Race"],
  ["robe", "Couleur de robe"], ["mere", "Mère"], ["decalage", "Décalage plan lacté (jours)"], ["attention", "Attention (surveiller, apprend à boire)"],
  ["colInitiales", "1re buvée : initiales"], ["colBrix", "1re buvée : Brix"], ["colLitres", "1re buvée : litres"], ["colVaccine", "1re buvée : vacciné"],
  ["rispoval", "Rispoval"], ["ecornage", "Écornage"], ["ecornageRmq", "Remarque écornage"], ["bovigrip", "Bovigrip"], ["rappel", "Rappel Bovigrip"],
  ["baycox", "Baycox"], ["sevrage", "Sevrage"], ["statut", "Statut"], ["maladeDepuis", "Malade depuis"], ["signes", "Signes"], ["ficheSoin", "Fiche suivie"],
  ["traitDebut", "Traitement début"], ["traitFin", "Traitement fin"], ["rehydDebut", "Réhydratant début"], ["rehydFin", "Réhydratant fin"],
  ["revoirLe", "À revoir le"], ["dernierSuivi", "Dernier suivi"], ["remarque", "Remarque"],
  ["creePar", "Créé par"], ["creeLe", "Créé le"], ["modifiePar", "Modifié par"], ["modifieLe", "Modifié le"], ["listeLe", "Liste modifiée le"]];
var VEAUX_ENT_FICHE = VEAUX_COLS.map(function (c) { return c[1]; });
var VEAUX_ENT_HISTO = ["Horodatage", "Date", "Prénom", "N° veau", "Emplacement", "Évènement", "Détail", "Photo", "Photo prise par", "Photo prise le", "Id"];
var VEAUX_DATES = { naissance: 1, rispoval: 1, ecornage: 1, bovigrip: 1, rappel: 1, baycox: 1, sevrage: 1, maladeDepuis: 1, traitDebut: 1, traitFin: 1, rehydDebut: 1, rehydFin: 1, revoirLe: 1 };
var VEAUX_SOINS = Object.assign(Object.create(null), { rispoval: "Rispoval", ecornage: "Écornage", bovigrip: "Bovigrip", rappel: "Rappel Bovigrip", baycox: "Baycox", sevrage: "Sevrage", sortie: "Sortie" });   // v0.6.5 : lecture stricte
var VEAUX_REHYD_MAX = 3;                        // réhydratant : 3 jours au plus (demande de Kevin du 06/12/2026)
/* Consigne tirée d'une FORMULE de l'Excel (pas d'un texte) : la case « Réhydratant » à X met le lait du veau à 0.
   C'est une consigne de soin : elle ne s'applique qu'une fois validée par le vétérinaire (enregistrée par Kevin). */
var VEAUX_CONSIGNE_REHYD = { id: "rehydratant_sans_lait", texte: "Pendant le réhydratant, le veau n'a pas de lait au taxi (calcul de l'Excel : la case « Réhydratant » à X met le lait à 0).", cellule: "formules des colonnes de litrage" };

function veauxAujourdhui_() { return Utilities.formatDate(new Date(), veauxTz_(), "yyyy-MM-dd"); }
function veauxMaintenant_() { return Utilities.formatDate(new Date(), veauxTz_(), "yyyy-MM-dd HH:mm"); }
function veauxDateOk_(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return false; var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]; }
function veauxPlusJours_(iso, n) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)); return d.toISOString().slice(0, 10); }
function veauxEcart_(a, b) { var f = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5; }; return Math.round(f(b) - f(a)); }
function veauxTexte_(v, max) { return String(v === undefined || v === null ? "" : v).replace(/[\r\n\t]+/g, " ").trim().slice(0, max || 200); }
function veauxEstKevin_(u) { var r = String((u && u.role) || "").toLowerCase(); return r === "kevin" || r === "admin"; }
function veauxNormPrenom_(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/h/g, "").replace(/(.)\1+/g, "$1").trim(); }
/* Xavier « décide et valide » : Kevin, ou un prénom du réglage veaux.responsables (défaut : Xavier). */
function veauxResponsable_(u) {
  if (veauxEstKevin_(u)) return true;
  var l = String((typeof reglageApi_ === "function" ? reglageApi_("veaux.responsables", "") : "") || "Xavier").split(/\s*[;,]\s*/);
  return l.map(veauxNormPrenom_).indexOf(veauxNormPrenom_(u && u.prenom)) >= 0;
}
function veauxDateChamp_(v, quoi, obligatoire) {
  if (v === undefined || v === null || v === "") { if (obligatoire) throw new Error(quoi + " : la date manque."); return ""; }
  if (!veauxDateOk_(v)) throw new Error(quoi + " : date pas comprise (" + veauxTexte_(v, 20) + ").");
  if (veauxEcart_(veauxAujourdhui_(), v) > 1) throw new Error(quoi + " : la date est dans le futur.");
  return v;
}

/* ---------- lecture / écriture des onglets ---------- */
function veauxAlleeLire_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(VEAUX_ALLEE), out = [];
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
    var t = String(r[1] || "").trim().toLowerCase(), nom = String(r[2] === null ? "" : r[2]).trim();
    if (!nom || ["niche", "case", "repere"].indexOf(t) < 0) return;
    out.push({ ordre: Number(r[0]) || out.length + 1, type: t, nom: nom, remarque: String(r[3] || "") });
  });
  out.sort(function (a, b) { return a.ordre - b.ordre; });
  return out;
}
function veauxFicheOnglet_() {
  var sh = ongletApi_(VEAUX_FICHE, VEAUX_ENT_FICHE);
  var h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  var manque = VEAUX_ENT_FICHE.filter(function (x) { return h.indexOf(x) < 0; });
  if (manque.length) { sh.getRange(1, h.length + 1, 1, manque.length).setValues([manque]).setFontWeight("bold"); h = h.concat(manque); }
  return { sh: sh, h: h };
}
function veauxFicheLire_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(VEAUX_FICHE), tz = veauxTz_(), out = [];
  if (!sh || sh.getLastRow() < 2) return out;
  var nc = sh.getLastColumn(), h = sh.getRange(1, 1, 1, nc).getValues()[0].map(String);
  var idx = VEAUX_COLS.map(function (c) { return h.indexOf(c[1]); });
  sh.getRange(2, 1, sh.getLastRow() - 1, nc).getValues().forEach(function (r, i) {
    var o = { _ligne: i + 2 };
    VEAUX_COLS.forEach(function (c, k) {
      var v = idx[k] >= 0 ? r[idx[k]] : "";
      o[c[0]] = VEAUX_DATES[c[0]] ? veauxJour_(v, tz) : (v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd HH:mm") : String(v === null || v === undefined ? "" : v).trim());
    });
    if (o.numero) out.push(o);
  });
  return out;
}
function veauxFicheEcrire_(o) {
  var F = veauxFicheOnglet_(), sh = F.sh, h = F.h, row;
  if (o._ligne) row = sh.getRange(o._ligne, 1, 1, h.length).getValues()[0];
  else { row = h.map(function () { return ""; }); o._ligne = sh.getLastRow() + 1; }
  VEAUX_COLS.forEach(function (c) { var k = h.indexOf(c[1]); if (k >= 0 && o[c[0]] !== undefined) row[k] = String(o[c[0]] === null ? "" : o[c[0]]); });
  sh.getRange(o._ligne, 1, 1, h.length).setNumberFormat("@").setValues(casesApi_([row]));
}
function veauxHisto_(u, v, evenement, detail, photo, photoPar, photoLe, id) {
  ongletApi_(VEAUX_HISTO, VEAUX_ENT_HISTO).appendRow([new Date(), veauxAujourdhui_(), u.prenom, String(v.numero || ""), String(v.emplacement || ""),
    evenement, veauxTexte_(detail, 1000), photo || "", photoPar || "", photoLe || "", String(id || "")].map(caseApi_));
}
function veauxTrouver_(liste, numero) {
  var n = String(numero || "").trim();
  if (!n) throw new Error("Le n° du veau manque.");
  for (var i = 0; i < liste.length; i++) if (liste[i].numero === n) return liste[i];
  return null;
}
function veauxLieu_(allee, nom) {
  if (!nom) return "à placer";
  for (var i = 0; i < allee.length; i++) if (allee[i].nom === nom && allee[i].type !== "repere") return (allee[i].type === "niche" ? "niche " : "") + nom;
  return nom;
}
/* sante = note de maladie : la fiche change, mais la LISTE (« Liste modifiée le ») ne rajeunit pas : le bandeau « liste pas à jour » reste */
function veauxTouche_(u, v, sante) {
  if (sante) v.listeLe = v.listeLe || v.modifieLe || "";
  v.modifiePar = u.prenom; v.modifieLe = veauxMaintenant_(); if (!v.creePar) { v.creePar = u.prenom; v.creeLe = v.modifieLe; }
  if (!sante) v.listeLe = v.modifieLe;
}
/* un veau par niche ; une case (box, appentis) en prend plusieurs */
function veauxVerifierPlace_(allee, veaux, v, emplacement) {
  if (!emplacement) return;
  var e = allee.filter(function (x) { return x.nom === emplacement && x.type !== "repere"; })[0];
  if (!e) throw new Error("« " + emplacement + " » n'est pas dans l'allée des niches.");
  if (e.type !== "niche") return;
  var autre = veaux.filter(function (x) { return x !== v && x.numero !== v.numero && x.emplacement === emplacement && x.statut !== "sorti" && x.statut !== "sevré"; })[0];
  if (autre) throw new Error("La niche " + emplacement + " a déjà le veau " + autre.numero + " : un veau par niche. Sors-le d'abord ou choisis une autre niche.");
}
function veauxConsignes_() {
  var l = [];
  try { l = JSON.parse(String((typeof reglageApi_ === "function" ? reglageApi_("veaux.consignes_excel", "") : "") || "[]")); } catch (e) { l = []; }
  return Array.isArray(l) ? l : [];
}
function veauxPlan_() {
  try { var t = typeof reglageApi_ === "function" ? reglageApi_("veaux.plan_lacte", "") : ""; return t ? JSON.parse(t) : null; } catch (e) { return null; }
}

/* ---------- veaux.niches : allée, veaux présents (et sevrés depuis 15 jours), plan lacté, consignes ---------- */
function mod_veaux_niches_(u, p) {
  var auj = veauxAujourdhui_(), lim = veauxPlusJours_(auj, -15), toutes = veauxFicheLire_();
  /* SD-11 : jour de la dernière fiche modifiée, veaux sortis compris (bandeau « Veaux pas à jour depuis le … ») */
  var majLe = toutes.reduce(function (m, v) { var j = String(v.listeLe || v.modifieLe || "").slice(0, 10); return veauxDateOk_(j) && j > m ? j : m; }, "");
  var veaux = toutes.filter(function (v) {
    if (v.statut === "sorti") return false;
    return v.statut !== "sevré" || !v.sevrage || v.sevrage >= lim;
  }).map(function (v) { delete v._ligne; return v; });
  var resp = veauxResponsable_(u);
  /* consignes de l'Excel : les salariés ne reçoivent QUE celles validées par le vétérinaire (texte jamais envoyé avant) */
  var consignes = veauxConsignes_().filter(function (c) { return resp || c.statut === "validée"; });
  return { aujourdhui: auj, majLe: majLe, buvees: veauxBuveesDuJour_(auj, veauxTz_()), buveesHier: veauxBuveesDuJour_(veauxPlusJours_(auj, -1), veauxTz_()), aBuPossible: true, allee: veauxAlleeLire_(), veaux: veaux, plan: veauxPlan_(), consignes: consignes, responsable: resp, kevin: veauxEstKevin_(u) };
}

/* ---------- veaux.veau : fiche + historique complet d'un veau ---------- */
function mod_veaux_veau_(u, p) {
  var v = veauxTrouver_(veauxFicheLire_(), p.numero);
  if (!v) throw new Error("Veau " + veauxTexte_(p.numero, 20) + " pas trouvé.");
  delete v._ligne;
  var sh = SpreadsheetApp.getActive().getSheetByName(VEAUX_HISTO), tz = veauxTz_(), h = [];
  if (sh && sh.getLastRow() > 1) {
    var n = sh.getLastRow() - 1, nums = sh.getRange(2, 4, n, 1).getDisplayValues();
    var lignes = [];
    for (var i = 0; i < n; i++) if (String(nums[i][0]).trim() === v.numero) lignes.push(i + 2);
    lignes.slice(-300).forEach(function (l) {
      var r = sh.getRange(l, 1, 1, VEAUX_ENT_HISTO.length).getValues()[0];
      h.push({ quand: r[0] instanceof Date ? Utilities.formatDate(r[0], tz, "yyyy-MM-dd HH:mm") : String(r[0]), prenom: String(r[2]), emplacement: String(r[4]),
        evenement: String(r[5]), detail: String(r[6]), photo: String(r[7] || ""), photoPar: String(r[8] || ""), photoLe: r[9] instanceof Date ? Utilities.formatDate(r[9], tz, "yyyy-MM-dd HH:mm") : String(r[9] || "") });
    });
  }
  return { veau: v, historique: h.reverse() };
}

/* ---------- veaux.veau_ecrire : créer ou modifier la fiche (n°, niche, naissance, sexe, race, robe, 1re buvée…) ---------- */
function mod_veaux_veau_ecrire_(u, p) {
  var numero = veauxTexte_(p.numero, 20);
  if (!/^[0-9A-Za-z][0-9A-Za-z .\-]{0,19}$/.test(numero)) throw new Error("N° du veau : des chiffres (ou lettres), 20 au plus.");
  var veaux = veauxFicheLire_(), allee = veauxAlleeLire_();
  var v = veauxTrouver_(veaux, p.ancien || numero), nouveau = !v;
  if (nouveau) v = { numero: numero, statut: "présent" };
  if (p.ancien && p.ancien !== numero && veauxTrouver_(veaux, numero)) throw new Error("Le veau " + numero + " existe déjà.");
  var c = p.champs || {}, avant = JSON.parse(JSON.stringify(v)), lu = {};
  if (c.emplacement !== undefined) lu.emplacement = veauxTexte_(c.emplacement, 30);
  if (c.naissance !== undefined) lu.naissance = veauxDateChamp_(c.naissance, "Date de naissance", false);
  if (c.sexe !== undefined) { if (["", "Femelle", "Mâle"].indexOf(c.sexe) < 0) throw new Error("Sexe : Femelle ou Mâle."); lu.sexe = c.sexe; }
  ["race", "robe", "mere", "remarque", "attention", "colInitiales"].forEach(function (k) { if (c[k] !== undefined) lu[k] = veauxTexte_(c[k], k === "remarque" ? 300 : 40); });
  if (c.colBrix !== undefined) lu.colBrix = veauxNombre_(c.colBrix, 5, 40, "Brix");
  if (c.colLitres !== undefined) lu.colLitres = veauxNombre_(c.colLitres, 0, 8, "Litres de colostrum");
  if (c.colVaccine !== undefined) { if (["", "oui", "non"].indexOf(c.colVaccine) < 0) throw new Error("Vacciné : oui ou non."); lu.colVaccine = c.colVaccine; }
  if (c.decalage !== undefined && String(c.decalage) !== String(v.decalage || "")) {
    if (!veauxResponsable_(u)) throw new Error("Le décalage du plan lacté est réglé par Kevin ou Xavier.");
    lu.decalage = veauxNombre_(c.decalage, -30, 30, "Décalage du plan");
  }
  for (var k in lu) v[k] = lu[k];
  v.numero = numero;
  if (c.emplacement !== undefined) { veauxVerifierPlace_(allee, veaux, v, v.emplacement); if (v.emplacement && v.statut !== "présent") v.statut = "présent"; }
  veauxTouche_(u, v);
  veauxFicheEcrire_(v);
  var ch = VEAUX_COLS.filter(function (x) { return lu[x[0]] !== undefined && String(avant[x[0]] || "") !== String(v[x[0]] || ""); })
    .map(function (x) { return x[1] + " : " + (String(avant[x[0]] || "") ? avant[x[0]] + " → " : "") + (v[x[0]] === "" ? "(vide)" : v[x[0]]); });
  if (p.ancien && p.ancien !== numero) ch.unshift("n° " + p.ancien + " → " + numero);
  veauxHisto_(u, v, nouveau ? "nouveau veau" : (lu.emplacement !== undefined && lu.emplacement !== avant.emplacement ? "changement de place" : "fiche"),
    (nouveau ? veauxLieu_(allee, v.emplacement) + " · " : "") + ch.join(" ; "), "", "", "", p._id);
  if (typeof journalApi_ === "function") journalApi_(u, "veau", numero + (nouveau ? " créé" : " modifié"));
  delete v._ligne;
  return { veau: v };
}

/* ---------- veaux.soin : Rispoval, écornage, Bovigrip, rappel, Baycox, sevrage, sortie ---------- */
function mod_veaux_soin_(u, p) {
  var type = String(p.type || "");
  if (!VEAUX_SOINS[type]) throw new Error("Soin inconnu : " + veauxTexte_(type, 30));
  var veaux = veauxFicheLire_(), v = veauxTrouver_(veaux, p.numero);
  if (!v) throw new Error("Veau " + veauxTexte_(p.numero, 20) + " pas trouvé.");
  var date = veauxDateChamp_(p.date || veauxAujourdhui_(), VEAUX_SOINS[type], true), rq = veauxTexte_(p.remarque, 200), detail = "";
  if (type === "sortie") {
    var motif = veauxTexte_(p.motif, 40);
    if (!motif) throw new Error("Dis pourquoi le veau sort (vendu, mort, parti en génisses…).");
    detail = motif + " le " + date + (rq ? " · " + rq : "") + " (était : " + veauxLieu_(veauxAlleeLire_(), v.emplacement) + ")";
    v.statut = "sorti"; v.emplacement = "";
  } else if (type === "ecornage") {
    if (p.sansCorne) { v.ecornageRmq = "sans corne" + (rq ? " · " + rq : ""); detail = "sans corne"; }
    else { v.ecornage = date; v.ecornageRmq = rq; detail = "fait le " + date + (rq ? " · " + rq : ""); }
  } else {
    v[type] = date; detail = "fait le " + date + (rq ? " · " + rq : "");
    if (type === "sevrage") { v.statut = "sevré"; if (p.liberer) { detail += " · place libérée (" + veauxLieu_(veauxAlleeLire_(), v.emplacement) + ")"; v.emplacement = ""; } }
  }
  veauxTouche_(u, v);
  veauxFicheEcrire_(v);
  veauxHisto_(u, v, VEAUX_SOINS[type], detail, "", "", "", p._id);
  delete v._ligne;
  return { veau: v };
}

/* SD-15 : réhydratant daté du jour où on le note (jamais du début du traitement) ; déjà en cours : il continue, 3 jours au plus en tout */
function veauxPoserRehyd_(v, d, nj) {
  var suite = v.rehydDebut && v.rehydFin && v.rehydFin >= d;
  if (suite && veauxEcart_(v.rehydDebut, veauxPlusJours_(d, nj - 1)) + 1 > VEAUX_REHYD_MAX)
    throw new Error("Réhydratant : " + VEAUX_REHYD_MAX + " jours maximum (déjà commencé le " + v.rehydDebut + ").");
  if (!suite) v.rehydDebut = d;
  v.rehydFin = veauxPlusJours_(d, nj - 1);
}

/* ---------- veaux.malade : photo possible, jamais obligatoire (qui l'a prise et quand), signes, fiche suivie, traitement, réhydratant ---------- */
function mod_veaux_malade_(u, p) {
  var veaux = veauxFicheLire_(), v = veauxTrouver_(veaux, p.numero);
  if (!v) throw new Error("Veau " + veauxTexte_(p.numero, 20) + " pas trouvé.");
  var signes = (Array.isArray(p.signes) ? p.signes : []).map(function (s) { return veauxTexte_(s, 40); }).filter(String).slice(0, 10);
  if (!signes.length) throw new Error("Choisis au moins un signe.");
  var auj = veauxAujourdhui_();
  var debut = p.traitDebut ? veauxDateChamp_(p.traitDebut, "Début du traitement", true) : "";
  var fin = p.traitFin ? (veauxDateOk_(p.traitFin) ? p.traitFin : veauxDateChamp_(p.traitFin, "Fin du traitement", true)) : "";
  if (fin && !debut) throw new Error("Début du traitement : la date manque.");
  if (fin && veauxEcart_(debut, fin) < 0) throw new Error("La fin du traitement est avant le début.");
  if (fin && veauxEcart_(debut, fin) > 30) throw new Error("Traitement de plus de 30 jours : vérifie les dates.");
  var revoir = p.revoirLe ? (veauxDateOk_(p.revoirLe) ? p.revoirLe : "") : veauxPlusJours_(auj, 1);
  var ph = veauxPhotoMalade_(u, p, v.numero, auj), photoPar = ph.par, photoLe = ph.le, url = ph.url;
  var fiche = veauxTexte_(p.fiche, 120);
  v.maladeDepuis = v.maladeDepuis || auj; v.signes = signes.join(", "); v.ficheSoin = fiche;
  if (debut) { v.traitDebut = debut; v.traitFin = fin; }
  if (p.rehydratant) {
    var rd = p.rehydDebut && veauxDateOk_(p.rehydDebut) ? p.rehydDebut : auj, nj = Math.round(Number(p.rehydJours) || VEAUX_REHYD_MAX);
    if (nj < 1 || nj > VEAUX_REHYD_MAX) throw new Error("Réhydratant : " + VEAUX_REHYD_MAX + " jours maximum.");
    veauxPoserRehyd_(v, rd, nj);
  }
  v.revoirLe = revoir; v.dernierSuivi = "";
  veauxTouche_(u, v, true);
  veauxFicheEcrire_(v);
  var obs = veauxTexte_(p.observations, 500);
  veauxHisto_(u, v, "malade", "signes : " + v.signes + (obs ? " · " + obs : "") + (fiche ? " · fiche suivie : " + fiche : " · pas de fiche choisie") +
    (debut ? " · traitement du " + debut + (fin ? " au " + fin : "") : "") + (p.rehydratant ? " · réhydratant du " + v.rehydDebut + " au " + v.rehydFin : "") +
    (revoir ? " · à revoir le " + revoir : ""), url, photoPar, photoLe, p._id);
  if (typeof journalApi_ === "function") journalApi_(u, "veau malade", v.numero + " · " + v.signes);
  delete v._ligne;
  return { veau: v, photo: url ? { par: photoPar, le: photoLe } : null };
}
function veauxPhotoMalade_(u, p, numero, auj) {
  if (!p.photo || !p.photo.base64) return { url: "", par: "", le: "" };
  var le = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(String(p.photoLe || "")) ? String(p.photoLe).slice(0, 16).replace("T", " ") : veauxMaintenant_();
  return { par: u.prenom, le: le, url: veauxPhoto_({ photo: p.photo, choixExemple: p.choixExemple ? veauxTexte_(p.choixExemple, 60) : "" },
    auj + "_veau" + String(numero).replace(/[^0-9A-Za-z]/g, "") + "_malade_" + veauxNormPrenom_(u.prenom)) };
}

/* ---------- veaux.malade_note : un veau noté malade, dans la liste ou non. Absent : l'historique seulement, AUCUNE fiche créée ---------- */
function mod_veaux_malade_note_(u, p) {
  var id = veauxTexte_(p.id || p._id, 60), numero = veauxTexte_(p.numero, 20);
  if (!/^(\d{3,6}|mère \d{3,6})$/.test(numero) && !/^[0-9A-Za-z][0-9A-Za-z .\-]{0,19}$/.test(numero)) throw new Error("N° du veau : 3 à 6 chiffres, ou « mère » puis le n° de la mère.");
  var signes = (Array.isArray(p.signes) ? p.signes : []).map(function (s) { return veauxTexte_(s, 40); }).filter(String).slice(0, 10);
  var obs = veauxTexte_(p.observations, 500);
  if (!signes.length && !obs) throw new Error("Choisis au moins un signe, ou écris ce que tu vois.");
  var veaux = veauxFicheLire_(), v = veaux.filter(function (x) { return x.numero === numero && x.statut !== "sorti"; })[0];
  if (id && veauxHistoDeja_(id)) return { enregistre: true, dans_la_liste: !!v };
  var auj = veauxAujourdhui_(), ph = veauxPhotoMalade_(u, p, numero, auj);
  var age = p.age_j === null || p.age_j === undefined || p.age_j === "" ? "" : veauxNombre_(p.age_j, 0, 999, "Âge en jours");
  var detail = (v ? "" : "Veau pas dans la liste · ") + "signes : " + signes.join(", ") + (obs ? " · " + obs : "") + (age !== "" ? " · âge : " + age + " j" : "");
  if (v) {
    v.maladeDepuis = v.maladeDepuis || auj; v.signes = signes.join(", ") || v.signes; v.revoirLe = veauxPlusJours_(auj, 1); v.dernierSuivi = "";
    veauxTouche_(u, v, true);
    veauxFicheEcrire_(v);
  }
  veauxHisto_(u, { numero: "'" + numero, emplacement: v ? v.emplacement : "" }, "malade", detail, ph.url, ph.par, ph.le, id);
  if (typeof journalApi_ === "function") journalApi_(u, "veau malade", numero + (v ? "" : " (pas dans la liste)") + " · " + signes.join(", "));
  if (v) delete v._ligne;
  return { enregistre: true, dans_la_liste: !!v, veau: v };
}
/* le même id déjà écrit (renvoi du téléphone) : une seule ligne */
function veauxHistoDeja_(id) {
  var sh = SpreadsheetApp.getActive().getSheetByName(VEAUX_HISTO);
  if (!sh || sh.getLastRow() < 2) return false;
  var n = Math.min(sh.getLastRow() - 1, 500);
  return sh.getRange(sh.getLastRow() - n + 1, VEAUX_ENT_HISTO.length, n, 1).getDisplayValues().some(function (r) { return String(r[0]).replace(/^'/, "") === id; });
}

/* ---------- veaux.suivi : mieux / pareil / pire (+ photo presque obligatoire) ---------- */
function mod_veaux_suivi_(u, p) {
  var r = String(p.resultat || "");
  if (["mieux", "pareil", "pire"].indexOf(r) < 0) throw new Error("Mieux, pareil ou pire ?");
  var v = veauxTrouver_(veauxFicheLire_(), p.numero);
  if (!v) throw new Error("Veau " + veauxTexte_(p.numero, 20) + " pas trouvé.");
  var auj = veauxAujourdhui_(), url = "", par = "", le = "";
  if (p.photo && p.photo.base64) { url = veauxPhoto_({ photo: p.photo }, auj + "_veau" + v.numero.replace(/[^0-9A-Za-z]/g, "") + "_suivi_" + r); par = u.prenom; le = veauxMaintenant_(); }
  else if (p.raison) url = "sans photo : " + veauxTexte_(p.raison, 200);
  v.dernierSuivi = r + " le " + auj + " (" + u.prenom + ")";
  v.revoirLe = p.revoirLe && veauxDateOk_(p.revoirLe) ? p.revoirLe : (r === "mieux" ? "" : veauxPlusJours_(auj, 1));
  veauxTouche_(u, v, true);
  veauxFicheEcrire_(v);
  veauxHisto_(u, v, "suivi : " + r, veauxTexte_(p.remarque, 300) + (v.revoirLe ? " · à revoir le " + v.revoirLe : ""), url, par, le, p._id);
  delete v._ligne;
  return { veau: v };
}

/* ---------- veaux.traitement_fin : le veau n'est plus malade (l'historique garde tout) ---------- */
function mod_veaux_traitement_fin_(u, p) {
  var v = veauxTrouver_(veauxFicheLire_(), p.numero);
  if (!v) throw new Error("Veau " + veauxTexte_(p.numero, 20) + " pas trouvé.");
  var gueri = p.gueri === "non" ? "non" : "oui";
  var resume = "malade depuis " + (v.maladeDepuis || "?") + " · " + (v.signes || "") + (v.ficheSoin ? " · fiche " + v.ficheSoin : "") +
    (v.traitDebut ? " · traitement du " + v.traitDebut + " au " + (v.traitFin || "?") : "");
  ["maladeDepuis", "signes", "ficheSoin", "traitDebut", "traitFin", "rehydDebut", "rehydFin", "revoirLe", "dernierSuivi"].forEach(function (k) { v[k] = ""; });
  veauxTouche_(u, v, true);
  veauxFicheEcrire_(v);
  veauxHisto_(u, v, "fin du traitement", (gueri === "oui" ? "guéri" : "PAS guéri") + " · " + resume + (p.remarque ? " · " + veauxTexte_(p.remarque, 300) : ""), "", "", "", p._id);
  delete v._ligne;
  return { veau: v };
}

/* ---------- veaux.rehydratant : début + nombre de jours (3 au plus), ou arrêt ---------- */
function mod_veaux_rehydratant_(u, p) {
  var v = veauxTrouver_(veauxFicheLire_(), p.numero);
  if (!v) throw new Error("Veau " + veauxTexte_(p.numero, 20) + " pas trouvé.");
  var auj = veauxAujourdhui_(), detail;
  if (p.arreter) { detail = "arrêté le " + auj + " (prévu du " + (v.rehydDebut || "?") + " au " + (v.rehydFin || "?") + ")"; v.rehydFin = v.rehydDebut ? veauxPlusJours_(auj, -1) : ""; if (v.rehydFin && v.rehydFin < v.rehydDebut) { v.rehydDebut = ""; v.rehydFin = ""; } }
  else {
    var d = veauxDateChamp_(p.debut || auj, "Début du réhydratant", true), nj = Math.round(Number(p.jours) || VEAUX_REHYD_MAX);
    if (nj < 1 || nj > VEAUX_REHYD_MAX) throw new Error("Réhydratant : " + VEAUX_REHYD_MAX + " jours maximum.");
    veauxPoserRehyd_(v, d, nj);
    detail = "du " + v.rehydDebut + " au " + v.rehydFin;
  }
  veauxTouche_(u, v, true);
  veauxFicheEcrire_(v);
  veauxHisto_(u, v, "réhydratant", detail, "", "", "", p._id);
  delete v._ligne;
  return { veau: v };
}

/* ---------- Kevin : plan lacté, validation des consignes (par le vétérinaire), allée ---------- */
function mod_veaux_plan_ecrire_(u, p) {
  kevinSeulApi_(u);
  var pl = p.plan || {}, types = ["colostrum", "ple", "entier", "appentis", "sevre"], moments = ["matin_soir", "matin", "soir", "jour", "aucun"];
  if (!Array.isArray(pl.paliers) || !pl.paliers.length || pl.paliers.length > 40) throw new Error("Plan lacté : de 1 à 40 lignes.");
  var paliers = pl.paliers.map(function (x, i) {
    var de = Math.round(Number(x.de)), a = x.a === null || x.a === "" || x.a === undefined ? null : Math.round(Number(x.a)), l = Number(String(x.litres).replace(",", "."));
    if (!(de >= 1 && de <= 400)) throw new Error("Plan lacté, ligne " + (i + 1) + " : jour de début entre 1 et 400.");
    if (a !== null && !(a >= de && a <= 400)) throw new Error("Plan lacté, ligne " + (i + 1) + " : jour de fin avant le début.");
    if (types.indexOf(x.type) < 0 || moments.indexOf(x.moment) < 0) throw new Error("Plan lacté, ligne " + (i + 1) + " : type ou moment inconnu.");
    if (!(l >= 0 && l <= 20)) throw new Error("Plan lacté, ligne " + (i + 1) + " : litres entre 0 et 20.");
    return { de: de, a: a, type: x.type, litres: l, moment: x.moment, texte: veauxTexte_(x.texte, 120) };
  });
  var plan = { paliers: paliers, calendrier: pl.calendrier && typeof pl.calendrier === "object" ? pl.calendrier : {}, additifs_g_par_litre: pl.additifs_g_par_litre === null || pl.additifs_g_par_litre === "" || pl.additifs_g_par_litre === undefined ? null : Number(pl.additifs_g_par_litre),
    modifie_par: u.prenom, modifie_le: veauxMaintenant_() };
  var t = JSON.stringify(plan);
  if (/€|prix|montant|co[uû]t/i.test(t)) throw new Error("Pas de prix dans le plan lacté.");
  reglageEcrireApi_("veaux.plan_lacte", plan);
  if (typeof journalApi_ === "function") journalApi_(u, "plan lacté", t.slice(0, 900));
  return { plan: plan };
}
function mod_veaux_consigne_valider_(u, p) {
  kevinSeulApi_(u);
  var l = veauxConsignes_(), c = l.filter(function (x) { return x.id === p.id; })[0];
  if (!c) throw new Error("Consigne inconnue.");
  var st = String(p.statut || "");
  if (["validée", "à valider", "pas une consigne"].indexOf(st) < 0) throw new Error("Statut : validée, à valider ou pas une consigne.");
  c.statut = st;
  if (st === "validée") { c.par = "le vétérinaire"; c.le = veauxDateOk_(p.le) ? p.le : veauxAujourdhui_(); c.enregistrePar = u.prenom; if (p.texteValide) c.texteValide = veauxTexte_(p.texteValide, 500); }
  else { delete c.par; delete c.le; delete c.texteValide; c.enregistrePar = u.prenom; }
  reglageEcrireApi_("veaux.consignes_excel", l);
  if (typeof journalApi_ === "function") journalApi_(u, "consigne veaux", c.id + " : " + st + (c.par ? " par " + c.par + " le " + c.le : ""));
  return { consignes: l };
}
function mod_veaux_allee_ecrire_(u, p) {
  kevinSeulApi_(u);
  var l = Array.isArray(p.allee) ? p.allee : [], vus = Object.create(null);
  if (!l.length || l.length > 300) throw new Error("Allée : de 1 à 300 lignes.");
  var allee = l.map(function (x, i) {
    var t = String(x.type || ""), nom = veauxTexte_(x.nom, 30);
    if (["niche", "case", "repere"].indexOf(t) < 0 || !nom) throw new Error("Allée, ligne " + (i + 1) + " : type ou nom manquant.");
    if (t !== "repere") { if (vus[nom]) throw new Error("Allée : « " + nom + " » en double."); vus[nom] = 1; }
    return { ordre: i + 1, type: t, nom: nom, remarque: veauxTexte_(x.remarque, 100) };
  });
  veauxFicheLire_().forEach(function (v) {
    if (v.emplacement && v.statut !== "sorti" && v.statut !== "sevré" && !vus[v.emplacement]) throw new Error("« " + v.emplacement + " » a encore le veau " + v.numero + " : déplace-le d'abord.");
  });
  var ancienne = veauxAlleeLire_();
  var sh = ongletApi_(VEAUX_ALLEE, VEAUX_ENT_ALLEE);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).clearContent();
  sh.getRange(2, 1, allee.length, 4).setNumberFormat("@").setValues(casesApi_(allee.map(function (x) { return [String(x.ordre), x.type, x.nom, x.remarque]; })));
  if (typeof journalApi_ === "function") journalApi_(u, "allée des veaux", "avant : " + ancienne.map(function (x) { return x.type + ":" + x.nom; }).join(" | ").slice(0, 900));
  return { allee: allee };
}

/* Une naissance avec un n° de boucle crée aussi la fiche du veau (« à placer » : sans niche). Ne bloque jamais la naissance. */
function veauxFicheDepuisNaissance_(u, p, date) {
  try {
    var n = veauxTexte_(p.numeroVeau, 20);
    if (!n || p.etatVeau === "mort-né" || !/^[0-9A-Za-z][0-9A-Za-z .\-]{0,19}$/.test(n)) return;
    if (veauxTrouver_(veauxFicheLire_(), n)) return;
    var v = { numero: n, statut: "présent", emplacement: "", naissance: date, sexe: p.sexe || "", mere: veauxTexte_(p.mere, 20),
      colInitiales: String(u.prenom || "").slice(0, 1).toUpperCase(), colBrix: p.brix === null || p.brix === undefined ? "" : p.brix, colLitres: p.colostrumL === null || p.colostrumL === undefined ? "" : p.colostrumL };
    veauxTouche_(u, v); veauxFicheEcrire_(v);
    veauxHisto_(u, v, "nouveau veau", "naissance notée dans l'appli · à placer dans une niche", "", "", "", "");
  } catch (e) { if (typeof journalApi_ === "function") journalApi_(u, "veau (fiche)", "pas créée : " + (e.message || e)); }
}

/* =====================================================================
   IMPORT INITIAL des niches depuis l'Excel « Veaux & cuve », onglet « Niches » (LECTURE SEULE)
   Kevin le lance UNE fois dans l'éditeur Apps Script : veauxImporterNiches().
   - Propriété de script VEAUX_EXCEL_FICHIER = id du classeur (jamais dans le code), VEAUX_EXCEL_ONGLET (défaut « Niches »).
   - Refuse si les onglets « Veaux – allée » / « Veaux – fiche » ont déjà des lignes. veauxImporterNichesRemplacer() :
     copie d'abord les deux onglets (« … (avant import AAAA-MM-JJ HHhMM) »), puis les remplace. Rien n'est effacé.
   - Lit : n° de niche (colonne « Numéro »), repères (SILO, FUMIERE…), cases (BOX 1…, les veaux en dessous jusqu'à la ligne vide),
     n° du veau, date de naissance, race, sexe, Rispoval, écornage (+ remarque), Bovigrip, rappel, Baycox, sevrage, 1re buvée,
     notes (historique maladie, traitements en cours, réhydratant, colonne sans titre) → historique « import Excel ».
   - Les veaux de plus de veaux.age_max_import jours (120) ou « sevrée » ne sont pas repris (comptés dans le rapport).
   - Consignes de soins écrites en haut de l'onglet (diarrhée, Parofor, Parfor, propylène, réhydratant) → réglage
     veaux.consignes_excel, statut « à valider » : JAMAIS montrées aux salariés avant la validation du vétérinaire.
   - Le plan lacté n'est pas importé : l'appli part des valeurs de la demande de Kevin (réglable par Kevin).
   Fonction pure testée : veauxNichesLire_(valeurs, formules, aujourdhui, ageMax).
   ===================================================================== */
function veauxImporterNiches() { return veauxImporterNiches_(false); }
function veauxImporterNichesRemplacer() { return veauxImporterNiches_(true); }

function veauxImporterNiches_(remplacer) {
  var props = PropertiesService.getScriptProperties(), id = String(props.getProperty("VEAUX_EXCEL_FICHIER") || "").trim();
  if (!id) throw new Error("Propriété de script VEAUX_EXCEL_FICHIER manquante : y mettre l'id du classeur « Veaux & cuve » (Fichier › Paramètres du projet).");
  var nomOnglet = String(props.getProperty("VEAUX_EXCEL_ONGLET") || "Niches");
  var src = SpreadsheetApp.openById(id).getSheetByName(nomOnglet);                 // lecture seule : aucune écriture dans l'Excel
  if (!src) throw new Error("Onglet « " + nomOnglet + " » introuvable dans l'Excel.");
  var plage = src.getDataRange(), valeurs = plage.getValues(), formules = plage.getFormulas(), fonds = plage.getBackgrounds();
  var ageMax = Number(typeof reglageApi_ === "function" ? reglageApi_("veaux.age_max_import", 120) : 120) || 120;
  var auj = veauxAujourdhui_(), L = veauxNichesLire_(valeurs, formules, auj, ageMax, fonds);
  var u = { prenom: "Import Excel", role: "kevin" }, rapport = L.rapport.slice();
  var ss = SpreadsheetApp.getActive();
  verrouApi_(function () {
    var shA = ss.getSheetByName(VEAUX_ALLEE), shF = ss.getSheetByName(VEAUX_FICHE);
    var plein = (shA && shA.getLastRow() > 1) || (shF && shF.getLastRow() > 1);
    if (plein && !remplacer) throw new Error("Les niches sont déjà dans la base (onglets « " + VEAUX_ALLEE + " » et « " + VEAUX_FICHE + " »). Pour tout remplacer : veauxImporterNichesRemplacer() (une copie datée est gardée).");
    var tag = Utilities.formatDate(new Date(), veauxTz_(), "yyyy-MM-dd HH'h'mm");
    [shA, shF].forEach(function (sh) {
      if (sh && sh.getLastRow() > 1) { sh.copyTo(ss).setName(sh.getName() + " (avant import " + tag + ")"); sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent(); rapport.push("Copie gardée : « " + sh.getName() + " (avant import " + tag + ") »."); }
    });
    var A = ongletApi_(VEAUX_ALLEE, VEAUX_ENT_ALLEE);
    if (L.allee.length) A.getRange(2, 1, L.allee.length, 4).setNumberFormat("@").setValues(casesApi_(L.allee.map(function (x, i) { return [String(i + 1), x.type, x.nom, x.remarque || ""]; })));
    L.veaux.forEach(function (v) {
      var notes = v._notes; delete v._notes; delete v._ligneExcel;
      v.statut = "présent"; veauxTouche_(u, v); veauxFicheEcrire_(v);
      veauxHisto_(u, v, "import Excel", "repris de l'onglet « " + nomOnglet + " »" + (notes ? " · notes de l'Excel : " + notes : ""), "", "", "", "");
    });
    /* consignes : on garde le statut de celles déjà connues (même texte) */
    var deja = veauxConsignes_(), parTexte = {};
    deja.forEach(function (c) { parTexte[veauxLaitNorm_(c.texte)] = c; });
    var liste = L.consignes.map(function (c) { return parTexte[veauxLaitNorm_(c.texte)] || c; });
    deja.forEach(function (c) { if (liste.indexOf(c) < 0) liste.push(c); });
    reglageEcrireApi_("veaux.consignes_excel", liste);
  });
  var msg = "Import des niches : " + L.allee.filter(function (x) { return x.type === "niche"; }).length + " niches, " +
    L.allee.filter(function (x) { return x.type === "case"; }).length + " cases, " + L.veaux.length + " veaux, " + L.consignes.length +
    " consigne(s) à valider par le vétérinaire.\n" + rapport.join("\n");
  Logger.log(msg);
  if (typeof journalApi_ === "function") journalApi_(u, "import niches", msg.slice(0, 1500));
  return msg;
}

/* cellule de l'Excel → date « aaaa-mm-jj », « fait » (fait sans date), ou {texte} ; jamais devinée au-delà de l'année */
function veauxDateCellule_(v, auj) {
  var deux = function (n) { return (n < 10 ? "0" : "") + n; };
  if (v instanceof Date || (v && typeof v.getFullYear === "function")) return isNaN(v.getTime()) ? "" : v.getFullYear() + "-" + deux(v.getMonth() + 1) + "-" + deux(v.getDate());
  var s = String(v === null || v === undefined ? "" : v).trim();
  if (!s || /^[\/\-.x ]+$/i.test(s)) return "";
  var m = /(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,5}))?/.exec(s);
  if (m) {
    var j = +m[1], mo = +m[2], a = m[3] ? +m[3] : null, douteux = false;
    if (a !== null && a < 100) a += 2000;
    if (a !== null && (a < 2000 || a > 2100)) { a = null; douteux = true; }
    if (a === null) { a = +auj.slice(0, 4); if (a + "-" + deux(mo) + "-" + deux(j) > veauxPlusJours_(auj, 1)) a--; }
    var iso = a + "-" + deux(mo) + "-" + deux(j);
    if (!veauxDateOk_(iso)) return { texte: s };
    return douteux ? { date: iso, texte: s } : iso;
  }
  if (/^fait\b/i.test(s)) return "fait";
  return { texte: s };
}

/* fonds = couleurs des cellules (légende de l'Excel : jaune « Surveiller », rouge « Traitements », magenta « A apprendre à boire »),
   lues sur la case du n° du veau ; facultatif */
function veauxNichesLire_(valeurs, formules, auj, ageMax, fonds) {
  var N = veauxLaitNorm_, rapport = [], allee = [], veaux = [], consignes = [], vus = {};
  ageMax = ageMax || 120;
  /* 1. ligne d'en-tête : « Numéro », « Veau », « Date de naissance » */
  var h = -1, H = null;
  for (var i = 0; i < Math.min(valeurs.length, 80) && h < 0; i++) {
    var t = (valeurs[i] || []).map(N);
    if (t.indexOf("numero") >= 0 && t.indexOf("veau") >= 0 && t.some(function (x) { return /date de naissance/.test(x); })) { h = i; H = t; }
  }
  if (h < 0) throw new Error("Onglet des niches pas reconnu : il faut les colonnes « Numéro », « Veau » et « Date de naissance ».");
  var col = function (re, sauf) { for (var k = 0; k < H.length; k++) if (re.test(H[k]) && !(sauf && sauf.test(H[k]))) return k; return -1; };
  var C = { numero: H.indexOf("numero"), veau: H.indexOf("veau"), naissance: col(/date de naissance/), race: col(/^race$/), sexe: col(/^sexe$/),
    robe: col(/robe|couleur/), rispoval: col(/rispoval/), ecornage: col(/ecornage/, /rmq|remarque/), ecornageRmq: col(/(rmq|remarque).*ecornage/),
    bovigrip: col(/bovigrip/, /rappel/), rappel: col(/rappel/), baycox: col(/baycox/), sevrage: col(/sevrage/), buvee: col(/buvee/),
    histo: col(/historique/), trait: col(/traitement/), rehyd: col(/rehydratant/), jours: col(/jours de vie/) };
  var cRq = C.numero > 0 && !H[C.numero - 1] ? C.numero - 1 : -1;               // colonne sans titre à gauche de « Numéro » : remarques
  var nomCol = function (k) { var s = "", n = k + 1; while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  /* 2. consignes de soins écrites au-dessus de l'en-tête */
  var MOTS = /diar|parofor|parfor|propyl|rehydrat/;
  for (var r = 0; r < h; r++) for (var k = 0; k < (valeurs[r] || []).length; k++) {
    var s = String(valeurs[r][k] === null || valeurs[r][k] === undefined ? "" : valeurs[r][k]).trim();
    if (!s || !MOTS.test(N(s)) || /^ligne pour/.test(N(s))) continue;
    var texte = s;
    if (/:\s*$/.test(s) && r + 1 < h && String((valeurs[r + 1] || [])[k] || "").trim()) texte = s + " " + String(valeurs[r + 1][k]).trim();
    if (consignes.some(function (c) { return c.texte.indexOf(s) >= 0; })) continue;
    consignes.push({ id: "excel_" + nomCol(k) + (r + 1), texte: texte, cellule: nomCol(k) + (r + 1), statut: "à valider" });
  }
  consignes.push({ id: VEAUX_CONSIGNE_REHYD.id, texte: VEAUX_CONSIGNE_REHYD.texte, cellule: VEAUX_CONSIGNE_REHYD.cellule, statut: "à valider" });
  /* 3. lignes de l'allée */
  var cell = function (row, k) { return k >= 0 ? row[k] : ""; }, txt = function (x) { return String(x === null || x === undefined ? "" : x).trim(); };
  var groupe = null, vides = 0, ignores = 0, anon = null, nAnon = 0;
  var ajouterPlace = function (type, nom) { var x = { type: type, nom: nom }; allee.push(x); if (type !== "repere") vus[nom] = x; return x; };
  /* veaux sans niche ni case, les uns sous les autres (ex. sous les box, sans nom dans l'Excel) : 2 ou plus = une case « Sans nom k » */
  var finAnon = function () {
    if (!anon) return;
    if (anon.veaux.length >= 2) {
      nAnon++; var nom = "Sans nom " + nAnon, x = { type: "case", nom: nom };
      allee.splice(anon.pos, 0, x); vus[nom] = x;
      anon.veaux.forEach(function (v) { v.emplacement = nom; });
      rapport.push("Lignes " + anon.de + " à " + anon.a + " : " + anon.veaux.length + " veaux groupés sans nom de case dans l'Excel → case « " + nom + " » (à renommer dans l'allée).");
    } else anon.veaux.forEach(function (v) { rapport.push("Veau " + v.numero + " (ligne " + v._ligneExcel + ") : ni niche ni case dans l'Excel → « à placer »."); });
    anon = null;
  };
  for (var l = h + 1; l < valeurs.length; l++) {
    var row = valeurs[l] || [], num = txt(cell(row, C.numero)), veau = txt(cell(row, C.veau));
    if (veau && !/^[0-9A-Za-z][0-9A-Za-z .\-]{0,19}$/.test(veau)) { rapport.push("Ligne " + (l + 1) + " : n° de veau pas compris (« " + veau + " ») : ignoré."); veau = ""; }
    if (!num && !veau) { vides++; groupe = null; finAnon(); if (vides >= 15) break; continue; }
    vides = 0;
    if (num) finAnon();
    var place = "";
    if (num && /^\d+$/.test(num.replace(/\.0+$/, ""))) {
      num = num.replace(/\.0+$/, ""); groupe = null;
      if (!vus[num]) { ajouterPlace("niche", num); place = num; }
      else if (!vus[num].veau) { place = num; if (veau) rapport.push("Niche " + num + " : deux lignes dans l'Excel, la ligne vide est ignorée."); }
      else if (veau) { place = num + " bis"; ajouterPlace("niche", place); rapport.push("Niche " + num + " : deux veaux dans l'Excel (" + vus[num].veau + " et " + veau + ") : le 2e va dans la niche « " + place + " » (à vérifier)."); }
    } else if (num && /box|case|cage|parc|appentis|igloo/i.test(num)) {
      var nomCase = num.replace(/\s+/g, " ").replace(/^box\b/i, "Box").replace(/^case\b/i, "Case");
      if (vus[nomCase]) nomCase += " (2)";
      ajouterPlace("case", nomCase); groupe = nomCase; place = nomCase;
    } else if (num) {
      var rep = num.charAt(0).toUpperCase() + num.slice(1).toLowerCase();
      allee.push({ type: "repere", nom: rep }); groupe = null;
      if (veau) rapport.push("Ligne " + (l + 1) + " : veau " + veau + " sur la ligne du repère « " + rep + " » : à placer.");
    } else place = groupe || "";
    if (!veau) continue;
    /* le veau */
    var nais = veauxDateCellule_(cell(row, C.naissance), auj), naissance = typeof nais === "string" && nais !== "fait" ? nais : (nais && nais.date) || "";
    var jv = naissance ? veauxEcart_(naissance, auj) + 1 : null;
    var texteLait = N(row.map(txt).join(" "));
    if ((jv !== null && jv > ageMax) || /\bsevre/.test(texteLait)) { ignores++; continue; }
    if (!naissance) rapport.push("Veau " + veau + " (ligne " + (l + 1) + ") : date de naissance pas lue.");
    var v = { numero: veau, emplacement: place, naissance: naissance, _ligneExcel: l + 1 }, notes = [];
    if (!place && !num) { if (!anon) anon = { pos: allee.length, veaux: [], de: l + 1 }; anon.veaux.push(v); anon.a = l + 1; }
    if (place && vus[place]) vus[place].veau = vus[place].veau || veau;
    var sx = N(txt(cell(row, C.sexe)));
    v.sexe = /^(f|femelle)$/.test(sx) ? "Femelle" : /^(m|male)$/.test(sx) ? "Mâle" : "";
    if (sx && !v.sexe) notes.push("sexe : " + txt(cell(row, C.sexe)));
    v.race = txt(cell(row, C.race)).slice(0, 40); v.robe = txt(cell(row, C.robe)).slice(0, 40);
    ["rispoval", "ecornage", "bovigrip", "rappel", "baycox", "sevrage"].forEach(function (k) {
      if (C[k] < 0) return;
      var x = veauxDateCellule_(cell(row, C[k]), auj);
      if (typeof x === "string") { v[k] = x; return; }
      if (x.date) { v[k] = x.date; rapport.push("Veau " + veau + " : " + k + " « " + x.texte + " » lu " + x.date + " (année devinée, à vérifier)."); return; }
      if (k === "ecornage" && /corne/i.test(x.texte)) { v.ecornageRmq = x.texte; return; }
      notes.push(k + " : " + x.texte);
    });
    var rq = txt(cell(row, C.ecornageRmq)); if (rq) v.ecornageRmq = (v.ecornageRmq ? v.ecornageRmq + " · " : "") + rq;
    /* décalage du plan lacté (cases : « =…+2 » dans la formule des jours de vie) */
    var f = formules && C.jours >= 0 ? String((formules[l] || [])[C.jours] || "") : "", md = /\)\s*([+-])\s*(\d{1,2})\s*$/.exec(f);
    if (md) v.decalage = String((md[1] === "-" ? -1 : 1) * +md[2]);
    /* 1re buvée : « initiales + Brix + litrage + vacciné ou pas » écrit à la main */
    var b = txt(cell(row, C.buvee));
    if (b) {
      notes.push("1re buvée : " + b);
      var mi = /^([A-Za-zÀ-ÿ]{1,4})\b/.exec(b), mb = /(\d{1,2}(?:[.,]\d)?)\s*(?:°|%|brix|bx)/i.exec(b), ml = /(\d(?:[.,]\d)?)\s*(?:l|litres?)\b/i.exec(b);
      if (mi) v.colInitiales = mi[1].toUpperCase();
      if (mb) v.colBrix = mb[1].replace(",", ".");
      if (ml) v.colLitres = ml[1].replace(",", ".");
      if (/non vac|pas vac|nv\b/i.test(b)) v.colVaccine = "non"; else if (/vacc/i.test(b)) v.colVaccine = "oui";
    }
    var fond = String(fonds && fonds[l] ? fonds[l][C.veau] || "" : "").toLowerCase();
    if (fond === "#ff00ff") v.attention = "apprend à boire";
    else if (fond === "#ffff00") v.attention = "à surveiller";
    else if (fond === "#ff0000") { notes.push("case rouge dans l'Excel (traitement)"); rapport.push("Veau " + veau + " : case rouge (traitement) dans l'Excel : noter le traitement dans l'appli s'il est en cours."); }
    var hm = txt(cell(row, C.histo)), tr = txt(cell(row, C.trait)), rh = txt(cell(row, C.rehyd)), rr = cRq >= 0 ? txt(cell(row, cRq)) : "";
    if (hm) notes.push("historique maladie : " + hm);
    if (tr) notes.push("traitements en cours : " + tr);
    if (rh) { notes.push("réhydratant : " + rh); if (/^x$/i.test(rh)) rapport.push("Veau " + veau + " : réhydratant coché (X) dans l'Excel : le noter dans l'appli s'il est toujours en cours."); }
    if (rr && !/^\d+([.,]\d+)?$/.test(rr)) notes.push("remarque : " + rr);
    var rem = [rh && !/^x$/i.test(rh) ? rh : "", rr && !/^\d+([.,]\d+)?$/.test(rr) ? rr : ""].filter(String).join(" · ");
    if (rem) v.remarque = rem.slice(0, 300);
    v._notes = notes.join(" ; ");
    veaux.push(v);
  }
  finAnon();
  if (ignores) rapport.push(ignores + " veau(x) de plus de " + ageMax + " jours ou « sevrée » pas repris.");
  allee.forEach(function (x) { delete x.veau; });
  return { allee: allee, veaux: veaux, consignes: consignes, rapport: rapport, ignores: ignores, colonnes: C };
}
