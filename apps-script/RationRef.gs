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
  /* une recette en % de MS n'est pas calculable ici (lot 2) : rien plutôt qu'une ration à trous */
  return a && !a.lignes.some(function (l) { return l.ou === "melangeuse" && l.type_valeur === "pct_ms"; }) ? rationref_versMoteur_(a.lignes, d) : null;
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

/* ---------- actions (Kevin seul) ----------
   La liste des versions part sous « historique » (la plus récente d'abord) : « versions » est pris par Api.gs, qui l'écrase
   dans chaque réponse par les numéros de version de l'appli. */
function mod_rationref_roles_() { return ["kevin"]; }
function rationref_kevin_(u) {
  if (typeof kevinSeulApi_ === "function") return kevinSeulApi_(u);
  if (!u || u.role !== "kevin") throw new Error("Réservé à Kevin.");
}
function rationref_lot_(v) {
  var lot = rationref_texte_(v) || "VL_BREHAND";
  var lots = typeof MEL_LOTS !== "undefined" ? Object.keys(MEL_LOTS) : ["VL_BREHAND", "PREPA", "TAR_MAGUELO", "GEN_HANGAR", "GEN_PLEMY"];
  if (lots.indexOf(lot) < 0) throw new Error("Lot inconnu : " + lot + ".");
  return lot;
}
function rationref_fr_(n) { return String(n).replace(".", ","); }
/* lignes envoyées par le téléphone → lignes de la table, contrôlées ; la première faute arrête tout */
function rationref_controler_(lot, recues) {
  if (!Array.isArray(recues) || !recues.length) throw new Error("La ration est vide.");
  if (recues.length > 40) throw new Error("Trop de lignes : 40 au plus.");
  var vus = {}, roles = {};
  var out = recues.map(function (x, i) {
    x = x || {};
    var choix = function () { for (var k = 0; k < arguments.length; k++) { var v = x[arguments[k]]; if (v !== undefined && v !== null) return v; } return ""; };
    var role = rationref_texte_(x.role), code = rationref_texte_(x.code).toUpperCase();
    var nom = rationref_texte_(choix("aliment", "nom")).slice(0, 80), quoi = nom || code || "ligne " + (i + 1);
    if (["", "ration_vl", "paille", "zeo"].indexOf(role) < 0) throw new Error(quoi + " : rôle inconnu.");
    var type = rationref_texte_(choix("type_valeur", "typeValeur")) || (lot === "PREPA" ? "kg_brut_vache" : "kg_ms_vache");
    if (["kg_ms_vache", "pct_ms", "kg_brut_vache"].indexOf(type) < 0) throw new Error(quoi + " : type de valeur inconnu.");
    var ou = rationref_texte_(x.ou) || "melangeuse";
    if (["melangeuse", "hors_melangeuse", "robot"].indexOf(ou) < 0) throw new Error(quoi + " : endroit inconnu.");
    if (lot === "VL_BREHAND" && ou === "melangeuse" && type !== "kg_ms_vache") throw new Error(quoi + " : la ration des vaches se donne en kg de MS par vache.");
    if (lot === "PREPA" && role && type !== "kg_brut_vache") throw new Error(quoi + " : la recette de la prépa se donne en kg bruts par vache.");
    /* la part « ration VL » de la prépa n'est pas un aliment : son code peut rester vide */
    if (!(role === "ration_vl" && !code)) {
      var fiche = typeof aliments_fiche_ === "function" ? aliments_fiche_(code) : null;
      var connu = typeof aliments_fiche_ === "function" ? !!fiche : /^(A\d{3}|P\d{2})$/.test(code);
      if (!code || !connu) throw new Error(quoi + " : code inconnu (" + (code || "vide") + ").");
      if (!nom && fiche) nom = rationref_texte_(fiche.nom);
      if (vus[code]) throw new Error("Code en double : " + code + ".");
      vus[code] = true;
    }
    var max100 = type === "pct_ms" ? 100 : 40, valeur = rationref_nombre_(choix("valeur", "kgMS"));
    if (valeur === null || valeur < 0 || valeur > max100) throw new Error(quoi + " : un nombre entre 0 et " + max100 + ".");
    var brut = choix("max_brut_kg", "maxBrut"), max = "";
    if (rationref_texte_(brut) !== "") {
      max = rationref_nombre_(brut);
      if (max === null || max < 0 || max > 40) throw new Error(quoi + " : le maximum est un nombre de kg entre 0 et 40.");
    }
    if (role) { if (roles[role]) throw new Error("Rôle en double : " + role + "."); roles[role] = true; }
    return { ordre: rationref_nombre_(x.ordre) || i + 1, code: code, aliment: nom || (role === "ration_vl" ? "Ration VL" : code), type_valeur: type,
      valeur: valeur, max_brut_kg: max, compense_par: rationref_texte_(choix("compense_par", "compensePar")).toUpperCase(), ou: ou, role: role };
  });
  out.forEach(function (l) {
    if (l.compense_par && (l.compense_par === l.code || !out.some(function (a) { return a.code === l.compense_par && a.ou === l.ou; })))
      throw new Error(l.aliment + " : le remplaçant " + l.compense_par + " doit être un autre aliment de cette ration.");
  });
  if (lot === "PREPA" && !rationref_recette_(out)) throw new Error("La recette de la prépa a 3 lignes : la ration VL, la paille et le ZeoBooster.");
  return out.sort(function (a, b) { return a.ordre - b.ordre; });
}
/* les aliments ajoutés, retirés ou changés (l'ordre et le nom ne comptent pas) */
function rationref_changements_(avant, apres) {
  var cle = function (l) { return l.code || l.role; };
  var sig = function (l) { return [l.type_valeur, l.valeur, l.max_brut_kg, l.compense_par, l.ou, l.role].join("|"); };
  var a = {}, b = {}, out = [];
  avant.forEach(function (l) { a[cle(l)] = l; });
  apres.forEach(function (l) { b[cle(l)] = l; });
  apres.forEach(function (l) { var x = a[cle(l)]; if (!x || sig(x) !== sig(l)) out.push({ code: cle(l), avant: x || null, apres: l }); });
  avant.forEach(function (l) { if (!b[cle(l)]) out.push({ code: cle(l), avant: l, apres: null }); });
  return out;
}
/* le nom seul pour le refus à l'écran ; « code nom » pour le journal */
function rationref_texteChangement_(c, avecCode) {
  var nom = (c.apres || c.avant).aliment || c.code;
  var v = function (l) { return l ? rationref_fr_(l.valeur) + (l.max_brut_kg === "" ? "" : " (max " + rationref_fr_(l.max_brut_kg) + ")") : "absent"; };
  var t = (avecCode && nom !== c.code ? c.code + " " : "") + nom + " " + v(c.avant) + " → " + v(c.apres);
  return c.avant && c.apres && v(c.avant) === v(c.apres) ? t + " (réglage changé)" : t;
}
function rationref_moteur_(entree) {
  if (typeof ARV_MOTEUR === "undefined" || typeof ARV_MOTEUR.rationDuJour !== "function")
    return { ok: false, code: "MOTEUR", message: "Calcul pas disponible : le fichier « Moteur » manque." };
  return ARV_MOTEUR.rationDuJour(entree);
}
/* kg bruts du jour d'une version ; pour la prépa, les kg de la recette sont déjà bruts */
function rationref_calcul_(lot, lignes, dateIso) {
  if (lot !== "PREPA") return rationref_moteur_(rationref_versMoteur_(lignes, dateIso));
  var total = 0;
  var l = lignes.map(function (x) { total += x.valeur; return { code: x.code, nom: x.aliment, ordre: x.ordre, brut: x.valeur }; });
  return { ok: true, lignes: l, brutVache: Math.round(total * 100) / 100, alertes: [] };
}
/* une ration des vaches que le moteur ne sait pas calculer ne s'enregistre pas, même confirmée ; sans moteur, on n'empêche pas */
function rationref_calculable_(lignes, dateIso) {
  var entree = rationref_versMoteur_(lignes, dateIso), r = rationref_moteur_(entree);
  if (r.ok || r.code === "MOTEUR") return;
  var sans = entree.filter(function (l) { return !(l.ms > 0); })[0];
  throw new Error(sans ? sans.nom + " : matière sèche inconnue. Remplis d'abord sa fiche dans Aliments." : r.message);
}
/* la version de départ de l'écran n'est plus l'active : quelqu'un d'autre a changé la ration */
function rationref_perime_(a) {
  var m = a ? /^\d{4}-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(a.saisi_le) : null;
  var qui = a ? " (version " + a.version + (a.auteur ? ", " + a.auteur : "") + (m ? ", le " + m[2] + "/" + m[1] + " à " + m[3] : "") + ")" : "";
  var err = new Error("La ration a changé depuis" + qui + ". Regarde la nouvelle avant d'enregistrer.");
  err.donnees = { perime: true, version: a ? a.version : 0 };
  return err;
}
/* la ration de l'ancienne feuille (vaches seulement), lue, jamais écrite ; source = ce que la mélangeuse charge aujourd'hui */
function rationref_feuille_() {
  if (typeof mel_lireFeuille_ !== "function") return { lignes: [], erreur: "Ancienne feuille pas reliée." };
  try {
    /* ration100Feuille : la vraie feuille quand MelSource.gs a mis la ration de l'appli dans ration100 */
    var f = mel_lireFeuille_();
    return { lignes: (f.ration100Feuille || f.ration100 || []).filter(function (a) { return a.kgMS || a.kgBrut; })
      .map(function (a) { return { code: a.code, aliment: a.aliment, kgMS: a.kgMS, kgBrut: a.kgBrut, ms: a.ms }; }), erreur: "",
      source: f.sourceRation === "appli" ? "appli" : "feuille" };
  } catch (e) { return { lignes: [], erreur: String(e.message || e).slice(0, 200) }; }
}
function mod_rationref_etat_(u, p) {
  rationref_kevin_(u);
  var lot = rationref_lot_(p && p.lot), date = rationref_aujourdhui_(), versions = rationref_versions_(lot);
  var a = rationref_choisir_(versions, date), f = lot === "VL_BREHAND" ? rationref_feuille_() : { lignes: [], erreur: "" };
  var calcul = null;
  if (a) calcul = rationref_calcul_(lot, a.lignes, date);
  else if (f.lignes.length) calcul = rationref_moteur_(f.lignes.map(function (l, i) { return { code: l.code, nom: l.aliment, ordre: i + 1, kgMS: l.kgMS, ms: l.ms }; }));
  var out = { lot: lot, date: date, active: a ? { version: a.version, du: a.du, lignes: a.lignes } : null, historique: versions.slice().reverse(),
    source: a ? "appli" : "feuille", feuille: f.lignes, calcul: calcul };
  if (f.erreur) out.feuilleErreur = f.erreur;
  if (f.source) out.mel_source = f.source;
  return out;
}
/* « AAAA-MM-JJ » d'un jour qui existe, sinon refus */
function rationref_du_(v) {
  var du = rationref_texte_(v), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(du);
  var jour = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!jour || jour.toISOString().slice(0, 10) !== du) throw new Error("Date de début illisible.");
  return du;
}
/* « Voir ce que ça change » : n'écrit rien. Comparé à la version active à « du », avec les MS du jour. */
function mod_rationref_essayer_(u, p) {
  rationref_kevin_(u);
  var lot = rationref_lot_(p.lot), date = rationref_aujourdhui_(), lignes = rationref_controler_(lot, p.lignes);
  var du = rationref_texte_(p.du) ? rationref_du_(p.du) : date;
  var a = rationref_choisir_(rationref_versions_(lot), du), avant = null;
  if (a) avant = rationref_calcul_(lot, a.lignes, date);
  else if (lot === "VL_BREHAND") {
    var f = rationref_feuille_().lignes;
    if (f.length) avant = rationref_moteur_(f.map(function (l, i) { return { code: l.code, nom: l.aliment, ordre: i + 1, kgMS: l.kgMS, ms: l.ms }; }));
  }
  return { calcul: rationref_calcul_(lot, lignes, date), avant: avant, base: a ? { version: a.version, du: a.du, lignes: a.lignes } : null,
    changements: a ? rationref_changements_(a.lignes, lignes).map(function (c) { return c.code; }) : [] };
}
/* feuille agrandie AVANT d'écrire au-delà de sa dernière colonne ou de sa dernière ligne */
function rationref_ecrire_(lignes) {
  var sh = ongletApi_(RATIONREF_ONGLET, RATIONREF_ENT), large = sh.getLastColumn();
  var ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0].map(String) : [];
  var manque = RATIONREF_ENT.filter(function (e) { return ent.indexOf(e) < 0; });
  var agrandirColonnes = function (n) {
    if (typeof sh.getMaxColumns === "function" && sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
  };
  if (manque.length) {
    agrandirColonnes(large + manque.length);
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  var fin = sh.getLastRow() + lignes.length;
  if (typeof sh.getMaxRows === "function" && typeof sh.insertRowsAfter === "function" && sh.getMaxRows() < fin) sh.insertRowsAfter(sh.getMaxRows(), fin - sh.getMaxRows());
  var cellule = typeof caseApi_ === "function" ? caseApi_ : function (v) { return v; };
  sh.getRange(sh.getLastRow() + 1, 1, lignes.length, ent.length).setValues(lignes.map(function (o) {
    return ent.map(function (e) { return cellule(o[e] === undefined ? "" : o[e]); });
  }));
}
function mod_rationref_enregistrer_(u, p) {
  rationref_kevin_(u);
  if (!p._ecriture) throw new Error("Enregistrement refusé : ce n'est pas une écriture.");
  var id = String(p.id || "");
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) throw new Error("Numéro de saisie manquant.");
  var lot = rationref_lot_(p.lot);
  /* la table n'a pas de colonne « id » : les numéros déjà reçus sont gardés dans les propriétés du script */
  var props = PropertiesService.getScriptProperties(), cle = "RATIONREF_ID_" + id;
  if (props.getProperty(cle)) return mod_rationref_etat_(u, { lot: lot });
  var du = rationref_du_(p.du);
  var lignes = rationref_controler_(lot, p.lignes), versions = rationref_versions_(lot);
  var a = rationref_choisir_(versions, du), changes = a ? rationref_changements_(a.lignes, lignes) : [];
  /* après le contrôle du même « id » : un renvoi réseau reste accepté */
  if (rationref_texte_(p.versionLue) !== "" && Number(p.versionLue) !== (a ? a.version : 0)) throw rationref_perime_(a);
  /* MS à la date de début (aujourd'hui si elle est passée) */
  var auj = rationref_aujourdhui_();
  if (lot === "VL_BREHAND") rationref_calculable_(lignes, du > auj ? du : auj);
  var plusRecentes = versions.filter(function (v) { return v.du > du; });
  if (p.confirme !== true && p.confirme !== "oui") {
    var pourquoi = [];
    if (changes.length > 1) pourquoi.push(changes.length + " aliments changent (un seul à la fois) : " + changes.map(function (c) { return rationref_texteChangement_(c); }).join(" ; "));
    if (plusRecentes.length) pourquoi.push("une version plus récente existe déjà (à partir du " + plusRecentes.map(function (v) { return v.du; }).sort().join(", ") + ") : elle repassera devant à sa date");
    if (pourquoi.length) {
      var err = new Error("Rien n'est enregistré : " + pourquoi.join(". ") + ". Confirme pour enregistrer quand même.");
      err.donnees = { confirmer: true, changements: changes.map(function (c) { return c.code; }) };
      throw err;
    }
  }
  var numero = rationref_lignes_().reduce(function (n, l) { return Math.max(n, l.version); }, 0) + 1;
  var motif = String(p.motif || "").slice(0, 300), maintenant = new Date();
  rationref_ecrire_(lignes.map(function (l) {
    var o = { version: numero, saisi_le: maintenant, du: "'" + du, code_lot: lot, motif: motif, auteur: u.prenom };
    Object.keys(l).forEach(function (k) { o[k] = l[k]; });
    return o;
  }));
  props.setProperty(cle, String(numero));
  if (typeof journalApi_ === "function") {
    journalApi_(u, "ration de référence", lot + " version " + numero + " à partir du " + du + " : "
      + (a ? changes.map(function (c) { return rationref_texteChangement_(c, true); }).join(" ; ") || "aucun aliment changé" : "aucune version → première version, " + lignes.length + " lignes"));
  }
  return mod_rationref_etat_(u, { lot: lot });
}
