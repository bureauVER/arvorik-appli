/* =====================================================================
   Module Aliments : le référentiel des aliments et la matière sèche (MS) retenue par Kevin.
   Actions : aliments.etat (Kevin, salarié, chauffeur), aliments.ecrire et aliments.ms (Kevin seul).
   Fonctions partagées : aliments_categorie_(code, nom), aliments_fiche_(code), aliments_ms_(code, dateIso).
   Onglets de la base : Referentiel_aliments (la DERNIÈRE ligne d'un code est la bonne) et MS_retenue.
   On n'efface ni ne réécrit jamais une ligne : on en ajoute. La feuille mélangeuse est seulement LUE.
   Ce fichier ne contient aucun kg et aucune MS : tout vient de la base ou de la feuille.
   ===================================================================== */
var ALIMENTS_ONGLET = "Referentiel_aliments";
var ALIMENTS_ENTETES = ["saisi_le", "code", "nom", "nom_court", "categorie", "emplacement", "ms_defaut_pct", "du", "au", "code_rationneur", "alias",
  "ufl_kgms", "mat_pct", "amidon_pct", "ndf_pct", "mg_pct", "auteur"];
var ALIMENTS_ONGLET_MS = "MS_retenue";
var ALIMENTS_ENTETES_MS = ["id", "saisi_le", "code", "du", "type", "ms_analyse_pct", "date_analyse", "correction_pts", "ms_retenue_pct",
  "correction_jour_pts", "motif", "auteur"];
var ALIMENTS_CATEGORIES = ["fourrage", "concentre", "mineral", "additif", "eau"];
var ALIMENTS_MS_MIN = 5, ALIMENTS_MS_MAX = 95, ALIMENTS_CORRECTION_MAX = 15;
/* valeurs alimentaires : nom envoyé par l'écran → colonne, maximum */
var ALIMENTS_VALEURS = [["ufl", "ufl_kgms", 3], ["mat", "mat_pct", 100], ["amidon", "amidon_pct", 100], ["ndf", "ndf_pct", 100], ["mg", "mg_pct", 100]];
/* Départ : [code, nom, catégorie, emplacement, alias]. L'onglet Referentiel_aliments passe devant. */
var ALIMENTS_DEFAUT = [
  ["A130", "Maïs 2026", "fourrage", "Silo couloir n°4", ""],
  ["A127", "Herbe 2026", "fourrage", "Silo couloir n°2", ""],
  ["A132", "Maïs 2025 Plémy", "fourrage", "Silo couloir n°3 Plémy", ""],
  ["A133", "Foin broyé en big", "fourrage", "", "Foin"],
  ["A011", "Paille", "fourrage", "", "Paille de blé"],
  ["A027", "Dual Soy", "concentre", "Silo 8 (vis 1)", ""],
  ["A115", "Cartalim génisse", "concentre", "Silo génisses", ""],
  ["A056", "Concentré VL", "concentre", "Silos des robots", ""],
  ["P02", "Concentré VL", "concentre", "Silos des robots", ""],
  ["P28", "Concentré VL", "concentre", "Silos des robots", ""],
  ["P39", "Concentré VL", "concentre", "Silos des robots", ""],
  ["A016", "2/3 orge + 1/3 farine de maïs", "concentre", "Silo paille côté prépa", "Mélange orge / maïs"],
  ["A083", "Minéral VTLC 1800 Frafat", "mineral", "Silo contre atelier", ""],
  ["A123", "ZeoBooster", "additif", "Silo 9 (vis 2)", ""],
  ["A135", "Kaolin", "additif", "Kaolin", ""]
];

function mod_aliments_roles_() { return ["salarie", "chauffeur", "kevin"]; }

/* ---------- petits outils ---------- */
function aliments_tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function aliments_aujourdhui_() { return Utilities.formatDate(new Date(), aliments_tz_(), "yyyy-MM-dd"); }
function aliments_norm_(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
function aliments_texte_(v, n) { return String(v === null || v === undefined ? "" : v).replace(/^'/, "").trim().slice(0, n || 120); }
function aliments_arrondi_(x) { return Math.round(x * 100) / 100; }
/* Case ou saisie → nombre, ou null si vide ou illisible. */
function aliments_nombre_(v) {
  if (v === null || v === undefined) return null;
  var s = String(v).replace(/[\s'\u2060]/g, "").replace(",", ".").replace("\u2212", "-");
  if (s === "" || isNaN(Number(s))) return null;
  return Number(s);
}
/* Date d'une case ou de la feuille (Date, « AAAA-MM-JJ » ou « JJ/MM/AAAA ») → « AAAA-MM-JJ », ou "". */
function aliments_date_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, aliments_tz_(), "yyyy-MM-dd");
  var s = String(v || "").replace(/^'/, "").trim(), m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  m = /^\d{4}-\d{2}-\d{2}/.exec(s);
  return m ? m[0] : "";
}
/* Date envoyée par l'écran : vide → defaut ; fausse → refus. */
function aliments_dateSaisie_(v, defaut) {
  var s = aliments_texte_(v, 30);
  if (!s) return defaut;
  var d = new Date(s + "T12:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new Error("Date illisible : " + s + ". Il faut une date comme 2027-03-01.");
  return s;
}
function aliments_code_(v) {
  var c = aliments_texte_(v, 10).toUpperCase();
  if (!/^(A\d{3}|P\d{2})$/.test(c)) throw new Error("Code refusé : il faut A et 3 chiffres, ou P et 2 chiffres.");
  return c;
}
/* Toutes les lignes d'un onglet, en objets {entête: valeur} : lu une seule fois par appel (hors appel, pas de mémoire). */
var ALIMENTS_LIGNES = null;
function aliments_lignes_(nom) {
  var req = typeof REQ_API !== "undefined" ? REQ_API : null;
  if (!req) return aliments_lire_(nom);
  if (!ALIMENTS_LIGNES || ALIMENTS_LIGNES.req !== req) ALIMENTS_LIGNES = { req: req, onglets: {} };
  return ALIMENTS_LIGNES.onglets[nom] || (ALIMENTS_LIGNES.onglets[nom] = aliments_lire_(nom));
}
function aliments_lire_(nom) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  return sh.getRange(2, 1, sh.getLastRow() - 1, ent.length).getValues().map(function (r) {
    var o = {}; ent.forEach(function (e, i) { o[String(e)] = r[i]; }); return o;
  });
}
function aliments_ajouter_(nom, entetes, o) {
  var sh = ongletApi_(nom, entetes), large = sh.getLastColumn();
  var ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0] : [];
  var manque = entetes.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    /* la feuille est agrandie AVANT d'écrire un en-tête au-delà de sa dernière colonne */
    var max = typeof sh.getMaxColumns === "function" ? sh.getMaxColumns() : 0;
    if (max && max < large + manque.length) sh.insertColumnsAfter(max, large + manque.length - max);
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  sh.appendRow(ent.map(function (e) { return o[e] === undefined || o[e] === null ? "" : o[e]; })
    .map(function (v) { return typeof caseApi_ === "function" ? caseApi_(v) : v; }));
  ALIMENTS_LIGNES = null;   // la prochaine lecture voit la ligne ajoutée
}

/* ---------- la feuille mélangeuse : lue une seule fois par appel ---------- */
var ALIMENTS_MEMO = null;
function aliments_feuille_() {
  var req = typeof REQ_API !== "undefined" ? REQ_API : null;
  if (req && ALIMENTS_MEMO && ALIMENTS_MEMO.req === req) return ALIMENTS_MEMO.feuille;
  var out = { lue: false, analyses: {}, avertissement: "" };
  try {
    var f = mel_lireFeuille_();
    if (f.analysesErreur) throw new Error(f.analysesErreur);
    (f.analyses || []).forEach(function (a) {
      var code = String(a.code || "").toUpperCase(), ms = Number(a.ms), date = aliments_date_(a.date);
      if (!code || !date || !(ms > ALIMENTS_MS_MIN && ms < ALIMENTS_MS_MAX)) return;
      if (!out.analyses[code] || date > out.analyses[code].date) out.analyses[code] = { ms: ms, date: date, nom: String(a.nom || "") };
    });
    out.lue = true;
    var perdus = (f.analysesEtat && f.analysesEtat.perdus) || [];
    if (perdus.length) out.avertissement = "Des analyses de la feuille mélangeuse sont illisibles : vérifie la matière sèche.";
  } catch (e) {
    out.avertissement = "La feuille mélangeuse est illisible : les analyses récentes ne sont pas prises en compte.";
  }
  if (req) ALIMENTS_MEMO = { req: req, feuille: out };
  return out;
}

/* ---------- le référentiel ---------- */
function aliments_referentiel_() {
  var tous = {}, ordre = [];
  ALIMENTS_DEFAUT.forEach(function (d) {
    ordre.push(d[0]);
    tous[d[0]] = { code: d[0], nom: d[1], nomCourt: "", categorie: d[2], emplacement: d[3], msDefaut: null, du: "", au: "", codeRationneur: "",
      alias: d[4], valeurs: {} };
  });
  aliments_lignes_(ALIMENTS_ONGLET).forEach(function (o) {
    var code = aliments_texte_(o.code, 10).toUpperCase();
    if (!code) return;
    if (!tous[code]) ordre.push(code);
    var avant = tous[code] || {}, valeurs = {};
    ALIMENTS_VALEURS.forEach(function (v) { var n = aliments_nombre_(o[v[1]]); if (n !== null) valeurs[v[0]] = n; });
    tous[code] = { code: code, nom: aliments_texte_(o.nom) || avant.nom || "", nomCourt: aliments_texte_(o.nom_court, 40),
      categorie: aliments_texte_(o.categorie, 20) || avant.categorie || "", emplacement: aliments_texte_(o.emplacement),
      msDefaut: aliments_nombre_(o.ms_defaut_pct), du: aliments_date_(o.du), au: aliments_date_(o.au),
      codeRationneur: aliments_texte_(o.code_rationneur, 40), alias: aliments_texte_(o.alias, 500), valeurs: valeurs };
  });
  return { ordre: ordre, tous: tous };
}
function aliments_fiche_(code) {
  var t = aliments_referentiel_().tous, c = String(code || "").trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(t, c) ? t[c] : null;
}
/* Par le code ; sans code, par le nom exact ou un alias (accents et majuscules ignorés) ; sinon "". */
function aliments_categorie_(code, nom) {
  if (String(code || "").trim()) { var f = aliments_fiche_(code); return f ? f.categorie : ""; }
  var cle = aliments_norm_(nom), R = aliments_referentiel_(), trouve = {};
  if (!cle) return "";
  R.ordre.forEach(function (c) {
    var x = R.tous[c], noms = [x.nom].concat(x.alias.split(";"));
    if (noms.some(function (n) { return aliments_norm_(n) === cle; })) trouve[x.categorie] = true;
  });
  var cats = Object.keys(trouve);
  return cats.length === 1 ? cats[0] : "";   // deux catégories pour le même nom : on ne devine pas
}

/* ---------- la MS d'un aliment à une date ---------- */
/* ctx = {fiche, lignes (MS_retenue de ce code, dans l'ordre d'écriture), analyse (feuille) ou null}
   1. ligne « retenue » au plus grand du ≤ date ; une analyse de la feuille plus récente la remplace, avec la MÊME correction ;
   2. sans ligne : analyse de la feuille, puis MS de départ de la fiche ;
   3. ligne « jour » : seulement ce jour-là, en plus. Aucune expiration. */
function aliments_calculMs_(ctx, date) {
  var retenue = null, jour = null;
  ctx.lignes.forEach(function (o) {
    var du = aliments_date_(o.du);
    if (!du) return;
    /* la plus récente par sa date « du » ; à la même date, la dernière écrite (même règle que la ration et les box) */
    if (String(o.type) === "retenue" && du <= date && (!retenue || du >= aliments_date_(retenue.du))) retenue = o;
    if (String(o.type) === "jour" && du === date) jour = o;
  });
  var a = ctx.analyse && ctx.analyse.date <= date ? ctx.analyse : null;
  var r = { ms: null, source: "", analyse: null, dateAnalyse: "", correction: 0, correctionJour: 0, du: "" };
  var base = null;
  if (retenue) {
    r.du = aliments_date_(retenue.du);
    r.correction = aliments_nombre_(retenue.correction_pts) || 0;
    var dl = aliments_date_(retenue.date_analyse), ml = aliments_nombre_(retenue.ms_analyse_pct);
    /* même date mais autre valeur : l'analyse a été corrigée dans la feuille, on la suit aussi */
    if (a && (a.date > dl || (a.date === dl && a.ms !== ml))) { base = a.ms; r.dateAnalyse = a.date; r.source = "nouvelle_analyse"; }
    /* une ligne notée toute seule à l'arrivée d'une analyse se dit toujours « nouvelle analyse » */
    else { base = ml; r.dateAnalyse = dl; r.source = String(retenue.motif) === "nouvelle analyse" && String(retenue.auteur) === "feuille" ? "nouvelle_analyse" : "retenue"; }
  } else if (a) { base = a.ms; r.dateAnalyse = a.date; r.source = "analyse"; }
  else if (ctx.fiche && ctx.fiche.msDefaut !== null) { base = ctx.fiche.msDefaut; r.source = "defaut"; }
  if (base === null) { r.source = ""; return r; }
  r.analyse = base;
  r.correctionJour = jour ? aliments_nombre_(jour.correction_jour_pts) || 0 : 0;
  r.ms = aliments_arrondi_(base + r.correction + r.correctionJour);
  return r;
}
function aliments_lignesMs_(lignes, code) {
  return lignes.filter(function (o) { return aliments_texte_(o.code, 10).toUpperCase() === code; });
}
function aliments_ms_(code, dateIso) {
  var c = String(code || "").trim().toUpperCase(), feuille = aliments_feuille_();
  var r = aliments_calculMs_({ fiche: aliments_fiche_(c), lignes: aliments_lignesMs_(aliments_lignes_(ALIMENTS_ONGLET_MS), c),
    analyse: feuille.analyses[c] || null }, aliments_date_(dateIso) || aliments_aujourdhui_());
  if (feuille.avertissement) r.avertissement = feuille.avertissement;
  return r;
}

/* ---------- garder chaque analyse ---------- */
/* La feuille ne garde que la DERNIÈRE analyse d'un fourrage : on la note dans MS_retenue (même correction), sinon la MS
   des jours passés change à l'analyse suivante. Toujours sous verrou (écriture ou tâche de nuit), jamais dans une lecture.
   L'id vient du code, de la date et de la valeur : deux passages n'ajoutent qu'une ligne. */
function aliments_noterAnalyses_() {
  var feuille = aliments_feuille_();
  if (!feuille.lue) return;
  var auj = aliments_aujourdhui_(), R = aliments_referentiel_(), lignes = aliments_lignes_(ALIMENTS_ONGLET_MS), ids = {};
  lignes.forEach(function (o) { ids[String(o.id)] = true; });
  R.ordre.forEach(function (code) {
    var a = feuille.analyses[code];
    if (R.tous[code].categorie !== "fourrage" || !a) return;
    var r = aliments_calculMs_({ fiche: R.tous[code], lignes: aliments_lignesMs_(lignes, code), analyse: a }, auj);
    if (r.source !== "nouvelle_analyse" && r.source !== "analyse") return;
    var id = "AN-" + code + "-" + a.date.replace(/-/g, "") + "-" + Math.round(a.ms * 100);
    var retenue = aliments_arrondi_(r.analyse + r.correction);
    if (ids[id] || retenue < ALIMENTS_MS_MIN || retenue > ALIMENTS_MS_MAX) return;
    var du = r.du > a.date ? r.du : a.date;   // jamais avant le « du » de la ligne en cours
    var avant = aliments_calculMs_({ fiche: R.tous[code], lignes: aliments_lignesMs_(lignes, code), analyse: null }, du);
    aliments_ajouter_(ALIMENTS_ONGLET_MS, ALIMENTS_ENTETES_MS, { id: id, saisi_le: new Date(), code: code, du: "'" + du, type: "retenue",
      ms_analyse_pct: a.ms, date_analyse: "'" + a.date, correction_pts: r.correction, ms_retenue_pct: retenue,
      correction_jour_pts: "", motif: "nouvelle analyse", auteur: "feuille" });
    /* la correction d'un seul jour n'entre pas dans l'avant → après */
    journalApi_({ prenom: "feuille", role: "kevin" }, "aliments.ms", code + " à partir du " + du + " : " +
      (avant.ms === null ? "rien" : aliments_arrondi_(avant.analyse + avant.correction) + " %") + " → " + retenue + " % (nouvelle analyse)");
  });
}

/* ---------- actions ---------- */
function mod_aliments_etat_(u, p) {
  var date = aliments_dateSaisie_(p && p.date, aliments_aujourdhui_());
  var feuille = aliments_feuille_(), R = aliments_referentiel_(), lignes = aliments_lignes_(ALIMENTS_ONGLET_MS);
  var codes = R.ordre.slice();
  /* une MS saisie sur un code sans fiche reste visible */
  lignes.forEach(function (o) { var c = aliments_texte_(o.code, 10).toUpperCase(); if (c && codes.indexOf(c) < 0) codes.push(c); });
  var aliments = codes.map(function (c) {
    var fiche = R.tous[c] || { code: c, nom: (feuille.analyses[c] && feuille.analyses[c].nom) || c, nomCourt: "", categorie: "", emplacement: "",
      msDefaut: null, du: "", au: "", codeRationneur: "", alias: "", valeurs: {} };
    var x = {}; Object.keys(fiche).forEach(function (k) { x[k] = fiche[k]; });
    x.ms = aliments_calculMs_({ fiche: fiche, lignes: aliments_lignesMs_(lignes, c), analyse: feuille.analyses[c] || null }, date);
    return x;
  });
  var out = { date: date, aliments: aliments };
  if (feuille.avertissement) out.avertissement = feuille.avertissement;
  return out;
}
function aliments_controlerEcriture_(u, p) {
  if (u.role !== "kevin") throw new Error("Réservé à Kevin.");
  if (!p._ecriture) throw new Error("Saisie incomplète : recommence.");   // sans _ecriture : pas de verrou ni d'anti-doublon
}
function aliments_resume_(f) {
  if (!f) return "rien";
  return [f.nom, f.categorie, f.emplacement, f.msDefaut === null ? "" : "MS " + f.msDefaut + " %", f.du ? "du " + f.du : "", f.au ? "au " + f.au : ""]
    .filter(String).join(", ");
}
/* Crée ou change une fiche : un champ pas envoyé garde sa valeur, un champ envoyé vide est vidé. */
function mod_aliments_ecrire_(u, p) {
  aliments_controlerEcriture_(u, p);
  aliments_noterAnalyses_();
  var code = aliments_code_(p.code), avant = aliments_fiche_(code), a = avant || {};
  var champ = function (k, n) { return p[k] === undefined || p[k] === null ? a[k] || "" : aliments_texte_(p[k], n); };
  var nom = champ("nom", 120), categorie = champ("categorie", 20);
  if (!nom) throw new Error("Donne le nom de l'aliment.");
  if (ALIMENTS_CATEGORIES.indexOf(categorie) < 0) throw new Error("Choisis la catégorie : fourrage, concentré, minéral, additif ou eau.");
  var ms = a.msDefaut === undefined ? null : a.msDefaut;
  if (p.msDefaut !== undefined && p.msDefaut !== null) {
    ms = aliments_nombre_(p.msDefaut);
    if (String(p.msDefaut).trim() !== "" && (ms === null || ms < ALIMENTS_MS_MIN || ms > ALIMENTS_MS_MAX))
      throw new Error("Matière sèche refusée : il faut un nombre entre " + ALIMENTS_MS_MIN + " et " + ALIMENTS_MS_MAX + " %.");
  }
  var du = p.du === undefined || p.du === null ? a.du || "" : aliments_dateSaisie_(p.du, "");
  var au = p.au === undefined || p.au === null ? a.au || "" : aliments_dateSaisie_(p.au, "");
  if (du && au && au < du) throw new Error("La date de fin est avant la date de début.");
  var alias = Object.prototype.toString.call(p.alias) === "[object Array]" ? p.alias.map(function (x) { return aliments_texte_(x); }).join(";") : champ("alias", 500);
  var o = { saisi_le: new Date(), code: code, nom: nom, nom_court: champ("nomCourt", 40), categorie: categorie, emplacement: champ("emplacement", 120),
    ms_defaut_pct: ms, du: du ? "'" + du : "", au: au ? "'" + au : "", code_rationneur: champ("codeRationneur", 40), alias: alias, auteur: u.prenom };
  if (o.code_rationneur) o.code_rationneur = "'" + o.code_rationneur;
  var envoyees = p.valeurs && typeof p.valeurs === "object" ? p.valeurs : {};
  ALIMENTS_VALEURS.forEach(function (v) {
    var x = envoyees[v[0]], n = a.valeurs && a.valeurs[v[0]] !== undefined ? a.valeurs[v[0]] : null;
    if (x !== undefined && x !== null) {
      n = aliments_nombre_(x);
      if (String(x).trim() !== "" && (n === null || n < 0 || n > v[2])) throw new Error("Valeur « " + v[0] + " » refusée : il faut un nombre entre 0 et " + v[2] + ".");
    }
    o[v[1]] = n;
  });
  aliments_ajouter_(ALIMENTS_ONGLET, ALIMENTS_ENTETES, o);
  journalApi_(u, "aliments.ecrire", code + " : " + aliments_resume_(avant) + " → " + aliments_resume_(aliments_fiche_(code)));
  return mod_aliments_etat_(u, {});
}
/* MS retenue (correction durable, en points) ou correction d'un seul jour. */
function mod_aliments_ms_(u, p) {
  aliments_controlerEcriture_(u, p);
  aliments_noterAnalyses_();
  var id = aliments_texte_(p.id, 80);
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) throw new Error("Saisie incomplète : recommence.");
  var lignes = aliments_lignes_(ALIMENTS_ONGLET_MS);
  if (lignes.some(function (o) { return String(o.id) === id; })) return mod_aliments_etat_(u, {});   // déjà enregistrée
  var code = aliments_code_(p.code), du = aliments_dateSaisie_(p.du, aliments_aujourdhui_()), type = aliments_texte_(p.type, 20);
  if (type !== "retenue" && type !== "jour") throw new Error("Choisis : correction durable, ou seulement ce jour-là.");
  var points = aliments_nombre_(type === "jour" ? p.correctionJour : p.correction);
  if (points === null) throw new Error("Tape la correction en points (par exemple -2, ou 0 pour l'enlever).");
  if (Math.abs(points) > ALIMENTS_CORRECTION_MAX) throw new Error("Correction refusée : " + ALIMENTS_CORRECTION_MAX + " points au plus.");
  var feuille = aliments_feuille_(), fiche = aliments_fiche_(code);
  var avant = aliments_calculMs_({ fiche: fiche, lignes: aliments_lignesMs_(lignes, code), analyse: feuille.analyses[code] || null }, du);
  if (avant.ms === null) throw new Error("Pas d'analyse ni de matière sèche de départ pour " + code + " : remplis d'abord sa fiche.");
  var correction = type === "retenue" ? points : avant.correction, correctionJour = type === "jour" ? points : avant.correctionJour;
  var retenue = aliments_arrondi_(avant.analyse + correction), apres = aliments_arrondi_(retenue + correctionJour);
  [retenue, apres].forEach(function (ms) {
    if (ms < ALIMENTS_MS_MIN || ms > ALIMENTS_MS_MAX) throw new Error("Matière sèche refusée : " + ms + " % sort de " + ALIMENTS_MS_MIN + " à " + ALIMENTS_MS_MAX + " %.");
  });
  var motif = aliments_texte_(p.motif, 200);
  aliments_ajouter_(ALIMENTS_ONGLET_MS, ALIMENTS_ENTETES_MS, { id: id, saisi_le: new Date(), code: code, du: "'" + du, type: type,
    ms_analyse_pct: avant.analyse, date_analyse: avant.dateAnalyse ? "'" + avant.dateAnalyse : "", correction_pts: correction, ms_retenue_pct: retenue,
    correction_jour_pts: type === "jour" ? points : "", motif: motif, auteur: u.prenom });
  journalApi_(u, "aliments.ms", code + (type === "jour" ? " le " : " à partir du ") + du + " : " + avant.ms + " % → " + (type === "jour" ? apres : retenue) + " %" +
    (motif ? " (" + motif + ")" : ""));
  return mod_aliments_etat_(u, {});
}
