/* =====================================================================
   Ration de référence versionnée (refonte rations, lot 1) – onglet « Ration_reference » de la base.
   Aucune ration dans ce fichier : tout est dans la base. On n'efface ni ne réécrit jamais une ligne.
   Une version = toutes ses lignes, écrites d'un coup, avec un numéro = le plus grand + 1.
   Active à une date = le plus grand « du » qui n'est pas après cette date, puis le plus grand numéro.
   Fonctions pour les autres fichiers : rationref_active_, rationref_pourMoteur_, rationref_recettePrepa_.
   La mélangeuse des vaches lit TOUJOURS l'ancienne feuille (vague 1) : rien ici ne change ce qu'elle lit.
   ===================================================================== */
var RATIONREF_ONGLET = "Ration_reference";
var RATIONREF_ENT = ["version", "saisi_le", "du", "code_lot", "ordre", "code", "aliment", "type_valeur", "valeur", "max_brut_kg",
  "compense_par", "ou", "role", "motif", "auteur"];

function rationref_tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function rationref_aujourdhui_() { return Utilities.formatDate(new Date(), rationref_tz_(), "yyyy-MM-dd"); }
/* texte relu d'une case (sans l'apostrophe qui le garde en texte) */
function rationref_texte_(v) { return String(v === undefined || v === null ? "" : v).replace(/^'/, "").trim(); }
function rationref_dateStr_(v) { return v instanceof Date ? Utilities.formatDate(v, rationref_tz_(), "yyyy-MM-dd") : rationref_texte_(v); }
/* « 5,6 » ou 5.6 → 5.6 ; vide ou illisible → null */
function rationref_nombre_(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  var t = String(v === undefined || v === null ? "" : v).replace(/\s/g, "").replace(",", ".");
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  return Number(t);
}

/* toutes les lignes de l'onglet (lecture seule : l'onglet n'est pas créé ici) */
function rationref_lignes_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(RATIONREF_ONGLET);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), ent = v[0].map(String);
  return v.slice(1).map(function (r) {
    var o = {}; ent.forEach(function (e, i) { o[e] = r[i]; });
    var max = rationref_nombre_(o.max_brut_kg);
    return { version: Number(o.version) || 0, saisi_le: o.saisi_le, du: rationref_dateStr_(o.du), code_lot: rationref_texte_(o.code_lot),
      ordre: Number(o.ordre) || 0, code: rationref_texte_(o.code), aliment: rationref_texte_(o.aliment), type_valeur: rationref_texte_(o.type_valeur),
      valeur: rationref_nombre_(o.valeur), max_brut_kg: max === null ? "" : max, compense_par: rationref_texte_(o.compense_par),
      ou: rationref_texte_(o.ou) || "melangeuse", role: rationref_texte_(o.role), motif: rationref_texte_(o.motif), auteur: rationref_texte_(o.auteur) };
  }).filter(function (l) { return l.version > 0; });
}
/* les versions d'un lot, la plus ancienne d'abord (par numéro), lignes dans l'ordre de chargement */
function rationref_versions_(lot, lignes) {
  var par = {}, out = [];
  (lignes || rationref_lignes_()).forEach(function (l) {
    if (l.code_lot !== lot) return;
    var x = par[l.version];
    if (!x) {
      x = par[l.version] = { version: l.version, du: l.du, motif: l.motif, auteur: l.auteur,
        saisi_le: l.saisi_le instanceof Date ? Utilities.formatDate(l.saisi_le, rationref_tz_(), "yyyy-MM-dd HH:mm") : rationref_texte_(l.saisi_le), lignes: [] };
      out.push(x);
    }
    x.lignes.push({ ordre: l.ordre, code: l.code, aliment: l.aliment, type_valeur: l.type_valeur, valeur: l.valeur, max_brut_kg: l.max_brut_kg,
      compense_par: l.compense_par, ou: l.ou, role: l.role });
  });
  out.forEach(function (x) { x.lignes.sort(function (a, b) { return a.ordre - b.ordre; }); });
  return out.sort(function (a, b) { return a.version - b.version; });
}
function rationref_choisir_(versions, dateIso) {
  var a = null;
  versions.forEach(function (v) { if (v.du <= dateIso && (!a || v.du > a.du || (v.du === a.du && v.version > a.version))) a = v; });
  return a;
}
/* null, ou {version, du, lignes} */
function rationref_active_(lot, dateIso) {
  var a = rationref_choisir_(rationref_versions_(lot || "VL_BREHAND"), rationref_dateStr_(dateIso) || rationref_aujourdhui_());
  return a ? { version: a.version, du: a.du, lignes: a.lignes } : null;
}
function rationref_ms_(code, dateIso) {
  if (typeof aliments_ms_ !== "function") return null;
  var r = aliments_ms_(code, dateIso);
  return r ? rationref_nombre_(r.ms) : null;
}
/* lignes de la table → lignes de rationDuJour (ce qui passe par la mélangeuse seulement) */
function rationref_versMoteur_(lignes, dateIso) {
  return lignes.filter(function (l) { return l.ou === "melangeuse" && l.type_valeur !== "pct_ms"; }).map(function (l) {
    var ms = rationref_ms_(l.code, dateIso);
    var o = { code: l.code, nom: l.aliment, ordre: l.ordre, ms: ms,
      kgMS: l.type_valeur === "kg_brut_vache" ? (ms === null ? null : l.valeur * ms / 100) : l.valeur };
    if (l.max_brut_kg !== "") o.maxBrut = l.max_brut_kg;
    if (l.compense_par) o.compensePar = l.compense_par;
    return o;
  });
}
/* lignes de rationDuJour à la MS du jour demandé, ou null sans version */
function rationref_pourMoteur_(lot, dateIso) {
  var d = rationref_dateStr_(dateIso) || rationref_aujourdhui_(), a = rationref_active_(lot, d);
  return a ? rationref_versMoteur_(a.lignes, d) : null;
}
function rationref_recette_(lignes) {
  var r = {}, cles = { ration_vl: "rationVL", paille: "paille", zeo: "zeo" };
  (lignes || []).forEach(function (l) { if (Object.prototype.hasOwnProperty.call(cles, l.role) && l.valeur !== null) r[cles[l.role]] = l.valeur; });
  return r.rationVL === undefined || r.paille === undefined || r.zeo === undefined ? null : { rationVL: r.rationVL, paille: r.paille, zeo: r.zeo };
}
/* kg bruts par vache et par jour de la recette de la prépa, ou null (jamais un chiffre deviné) */
function rationref_recettePrepa_(dateIso) {
  var a = rationref_active_("PREPA", dateIso);
  return a ? rationref_recette_(a.lignes) : null;
}
