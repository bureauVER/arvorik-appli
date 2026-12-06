/* =====================================================================
   Module Repro (v0.3) : sert à l'appli les exports Horizon du dossier
   « 08_Reproduction_renouvellement ». Le calcul (prévisionnel 36 mois,
   IVV, IVIA1, réussite IA1, TG21) se fait dans l'appli (modules/repro.js).
   - Action repro.donnees → mod_repro_donnees_(u, p) ; p.forcer = relire sans cache.
   - Pour chaque export, on prend le plus récent d'après son titre
     (« AAAA-MM-JJ – Sujet – vN »), puis la date de modification.
   - Le dossier est cherché par son nom. Si plusieurs dossiers portent ce nom,
     mettre l'identifiant dans la propriété du script REPRO_DOSSIER_ID
     (Projet > Paramètres > Propriétés du script) : jamais dans le code.
   - Lecture seule. Aucun prix dans ces exports.
   ===================================================================== */
var REPRO_DOSSIER_NOM = "08_Reproduction_renouvellement";
var REPRO_EXPORTS = [
  { cle: "vaches", titre: /Vaches\s*[–-]\s*état repro/i },
  { cle: "genisses", titre: /Génisses et veaux\s*[–-]\s*état repro/i },
  { cle: "ia", titre: /Inséminations sur 24 mois/i },
  { cle: "velages", titre: /Historique des vêlages/i },
  { cle: "sorties", titre: /Sorties détaillées/i },
  { cle: "effectifs", titre: /Effectifs par catégorie et troupeau, jour par jour/i, derniereLigne: true }
];
var REPRO_COLS = ["n", "id", "cat", "nais", "arr", "site", "lieu", "lot", "rang", "dv", "prod", "repro", "dia", "gest", "vp", "npi"];

function mod_repro_donnees_(u, p) {
  return { donnees: reproDonnees_(!!(p && p.forcer)) };
}

/* ---------- fichiers ---------- */
function reproDossier_() {
  var id = PropertiesService.getScriptProperties().getProperty("REPRO_DOSSIER_ID");
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName(REPRO_DOSSIER_NOM);
  if (!it.hasNext()) throw new Error("Dossier « " + REPRO_DOSSIER_NOM + " » introuvable dans le Drive.");
  return it.next();
}

/* Le plus récent : date du titre, puis numéro de version (– vN), puis date de modification. */
function reproDernier_(fichiers, re) {
  var best = null, bestCle = "";
  fichiers.forEach(function (f) {
    var t = f.getName();
    if (!re.test(t)) return;
    var d = (t.match(/^(\d{4}-\d{2}-\d{2})/) || [, "0000-00-00"])[1];
    var v = Number((t.match(/[–-]\s*v(\d+)\s*$/) || [, 0])[1]);
    var cle = d + "|" + ("000" + v).slice(-4) + "|" + Utilities.formatDate(f.getLastUpdated(), "UTC", "yyyyMMddHHmmss");
    if (cle > bestCle) { best = f; bestCle = cle; }
  });
  return best;
}

function reproCellule_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, "yyyy-MM-dd");
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

/* Tableau [entêtes, lignes...] : Google Sheets ou CSV. */
function reproTableau_(f, derniereLigne) {
  var tz = Session.getScriptTimeZone(), mime = f.getMimeType();
  if (mime === MimeType.GOOGLE_SHEETS) {
    var sh = SpreadsheetApp.openById(f.getId()).getSheets()[0];
    var nc = sh.getLastColumn(), nl = sh.getLastRow();
    var ent = sh.getRange(1, 1, 1, nc).getValues()[0];
    var corps = derniereLigne ? sh.getRange(nl, 1, 1, nc).getValues() : (nl > 1 ? sh.getRange(2, 1, nl - 1, nc).getValues() : []);
    return [ent].concat(corps).map(function (r) { return r.map(function (v) { return reproCellule_(v, tz); }); });
  }
  if (mime === MimeType.CSV || mime === "text/plain" || /\.csv$/i.test(f.getName())) {
    var t = Utilities.parseCsv(f.getBlob().getDataAsString("UTF-8").replace(/^﻿/, ""));
    return derniereLigne ? [t[0], t[t.length - 1]] : t;
  }
  throw new Error("Format non lu : " + f.getName() + " (" + mime + ")");
}

function reproObjets_(t) {
  var ent = (t[0] || []).map(function (x) { return String(x).trim(); });
  return t.slice(1).filter(function (r) { return r.join("") !== ""; }).map(function (r) {
    var o = {};
    ent.forEach(function (e, i) { o[e] = r[i] === undefined ? "" : String(r[i]).trim(); });
    return o;
  });
}

/* ---------- conversion au format de l'appli (même format que tests/repro_demo_fabriquer.py) ---------- */
function reproDate_(s) {
  s = String(s || "").trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m) return m[3] + "-" + m[2] + "-" + m[1];
  return "";
}
function reproNum_(s) { var n = Number(String(s || "").replace(",", ".")); return isNaN(n) ? 0 : n; }
function reproSite_(t) {
  t = String(t || "").toLowerCase();
  if (t.indexOf("plessala") >= 0) return "S";
  if (t.indexOf("plémy") >= 0 || t.indexOf("plemy") >= 0) return "P";
  if (t.indexOf("maguelo") >= 0) return "M";
  return "B";
}
function reproGest_(s) { return s === "oui" ? "oui" : (s === "non" ? "non" : "?"); }

/* RP2 : lait du jour de chaque vache (L/j), si l'export « Vaches – état repro » a une de ces colonnes (facultatif). */
var REPRO_COLS_LAIT = ["Lait moyen 7 j (L)", "Lait moyen 7 jours (L/j)", "Production moyenne 7 j (L/j)", "Lait du jour (L)", "Lait (L/j)"];
function reproConstruire_(T, sources) {
  var animaux = [], lait = {};
  reproObjets_(T.vaches).forEach(function (r) {
    animaux.push([r["N° animal"], r["N° national"], "V", reproDate_(r["Date de naissance"]), reproDate_(r["Date d'arrivée"]),
      reproSite_(r["Site"]), String(r["Site"] || "").replace("Bréhand (La Ville es Renault) – ", "Bréhand – "), r["Lot (groupe Horizon)"] || "",
      reproNum_(r["Rang de lactation"]), reproDate_(r["Dernier vêlage"]), r["État de production"] === "Tarissement" ? "T" : "L",
      r["État repro (Horizon)"] || "", reproDate_(r["Dernière IA (date)"]), reproGest_(r["Gestante"]), reproDate_(r["Vêlage prévu"]),
      (r["Ne pas inséminer (= réforme décidée)"] === "oui" || r["État repro (Horizon)"] === "Ne pas inséminer") ? 1 : 0]);
    for (var k = 0; k < REPRO_COLS_LAIT.length; k++) {
      var v = r[REPRO_COLS_LAIT[k]];
      if (v !== undefined && v !== "" && !isNaN(Number(String(v).replace(",", ".")))) { lait[r["N° animal"]] = Math.round(Number(String(v).replace(",", ".")) * 10) / 10; break; }
    }
  });
  reproObjets_(T.genisses).forEach(function (r) {
    if (r["Sexe"] !== "Femelle") return;
    animaux.push([r["N° animal"], r["N° national"], "G", reproDate_(r["Date de naissance"]), reproDate_(r["Date d'arrivée"]),
      reproSite_(r["Site"]), String(r["Site"] || "").replace("Bréhand (La Ville es Renault) – ", "Bréhand – "), r["Lot (groupe Horizon)"] || "",
      0, "", "", r["État repro (Horizon)"] || "", reproDate_(r["Dernière IA (date)"]), reproGest_(r["Gestante"]), reproDate_(r["Vêlage prévu"]),
      r["État repro (Horizon)"] === "Ne pas inséminer" ? 1 : 0]);
  });
  var velages = reproObjets_(T.velages).map(function (r) {
    return [reproDate_(r["Date"]), r["N° d'identification"], reproNum_(r["Rang de lactation"]), r["Événement"] === "Avortement" ? "A" : "V",
      reproNum_(r["Veaux femelles"]), r["N° d'animal"]];
  }).filter(function (v) { return v[0] && v[1]; });
  var ia = reproObjets_(T.ia).map(function (r) {
    var jl = r["Jours de lactation"];
    return [reproDate_(r["Date"]), r["N° d'identification"], r["Catégorie"] === "Génisse" ? "G" : "V", reproNum_(r["Rang de lactation"]),
      jl === "" ? null : reproNum_(jl), reproNum_(r["Rang de l'IA (depuis le dernier vêlage ou la naissance)"]), r["Taureau"] || "",
      /^implant/i.test(r["Type (Horizon)"] || "") ? "E" : "I", r["N° d'animal"]];
  }).filter(function (x) { return x[0] && x[1]; });
  var sorties = reproObjets_(T.sorties).map(function (r) {
    return [reproDate_(r["Date"]), r["N° d'identification"], r["Catégorie"], r["Type de sortie"], r["Sexe"]];
  }).filter(function (s) { return s[0] && s[1]; });
  var e = reproObjets_(T.effectifs)[0] || {};
  var effectifs = { date: reproDate_(e["Date"]), B_lait: reproNum_(e["Bréhand – Vache en lait"]), B_tarie: reproNum_(e["Bréhand – Tarie"]),
    S_lait: reproNum_(e["Plessala – Vache en lait"]), S_tarie: reproNum_(e["Plessala – Tarie"]), P_genisse: reproNum_(e["Plémy – Génisse"]) };
  /* date de l'inventaire : écrite dans les colonnes « au AAAA-MM-JJ » de l'état repro */
  var entV = (T.vaches[0] || []).join(" ");
  var dInv = (entV.match(/au (\d{4}-\d{2}-\d{2})/) || [, ""])[1];
  var dExp = sources.map(function (s) { return s.titre.slice(0, 10); }).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).sort().pop() || dInv;
  return { version: 1, colsAnimaux: REPRO_COLS, dateInventaire: dInv, dateExport: dExp, animaux: animaux, velages: velages, ia: ia,
    sorties: sorties, effectifs: effectifs, sources: sources, lait: lait };
}

/* ---------- lecture avec cache (6 h, découpé en morceaux de 90 ko) ---------- */
function reproDonnees_(forcer) {
  var dossier = reproDossier_(), tous = [], it = dossier.getFiles();
  while (it.hasNext()) tous.push(it.next());
  var choisis = {}, sources = [], sig = [];
  REPRO_EXPORTS.forEach(function (x) {
    var f = reproDernier_(tous, x.titre);
    if (!f) throw new Error("Export Horizon manquant dans le dossier 08 : " + x.titre.source);
    choisis[x.cle] = f;
    sources.push({ quoi: x.cle, titre: f.getName(), maj: Utilities.formatDate(f.getLastUpdated(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm") });
    sig.push(f.getId() + "@" + f.getLastUpdated().getTime());
  });
  var cache = CacheService.getScriptCache();
  var cle = "repro1_" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, sig.join("|"))).slice(0, 16);
  if (!forcer) {
    var tete = cache.get(cle);
    if (tete) {
      var n = Number(tete), noms = [];
      for (var i = 0; i < n; i++) noms.push(cle + "_" + i);
      var morceaux = cache.getAll(noms);
      if (noms.every(function (k) { return morceaux[k] !== undefined && morceaux[k] !== null; })) {
        try { return JSON.parse(noms.map(function (k) { return morceaux[k]; }).join("")); } catch (e) {}
      }
    }
  }
  var T = {};
  REPRO_EXPORTS.forEach(function (x) { T[x.cle] = reproTableau_(choisis[x.cle], !!x.derniereLigne); });
  var D = reproConstruire_(T, sources);
  var s = JSON.stringify(D), taille = 90000, parts = {}, k = 0;
  for (var p = 0; p < s.length; p += taille) parts[cle + "_" + (k++)] = s.slice(p, p + taille);
  try { cache.putAll(parts, 21600); cache.put(cle, String(k), 21600); } catch (e) {}
  return D;
}

/* Vêlages attendus (pour le module Veaux) : gestantes dont le vêlage prévu est entre J-5 et J+jours. */
function reproAttendus_(jours) {
  var D = reproDonnees_(false), tz = Session.getScriptTimeZone();
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var min = Utilities.formatDate(new Date(Date.now() - 5 * 864e5), tz, "yyyy-MM-dd");
  var max = Utilities.formatDate(new Date(Date.now() + (jours || 10) * 864e5), tz, "yyyy-MM-dd");
  var c = {}; D.colsAnimaux.forEach(function (n, i) { c[n] = i; });
  var deja = {};
  D.velages.forEach(function (v) { if (v[0] >= min) deja[v[1]] = true; });
  return D.animaux.filter(function (a) { return a[c.gest] === "oui" && a[c.vp] && a[c.vp] >= min && a[c.vp] <= max && !deja[a[c.id]]; })
    .map(function (a) { return { n: a[c.n], vp: a[c.vp], cat: a[c.cat], lieu: a[c.lieu], depasse: a[c.vp] < auj }; })
    .sort(function (x, y) { return x.vp < y.vp ? -1 : 1; });
}

/* Rôles par défaut (mêmes que modules/repro.js) : le socle (Api.gs) les applique ; une case cochée par Kevin passe avant. */
function mod_repro_roles_() { return ["kevin"]; }
