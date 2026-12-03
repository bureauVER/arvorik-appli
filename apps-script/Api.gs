/* =====================================================================
   API Arvorik v0.1 (03/12/2026) : l'appli téléphone lit et écrit la base.
   À ajouter comme fichier « Api » au script de la BASE (copie de la mélangeuse).
   Ne jamais l'installer dans la vraie mélangeuse pendant la phase d'essai.
   - Lecture  : GET  ?action=jour&cle=...
   - Écriture : POST (texte JSON) {cle, action:"pesee"|"temps"|"question6h"|"validation", ...}
   - Chaque saisie passe par surModification_() : mêmes règles que sur la feuille
     (heure notée, recalage, Historique rations).
   - Les liens personnels (clés) sont dans les propriétés du script, jamais dans le code.
   ===================================================================== */
var API_VERSION = "0.2";
var API_JOURNAL = "Journal appli";
var API_OBS = "Observations 6h";
var API_VALID = "Rations validées";
var API_ACCES = "Accès appli";
var API_REFUS = "Refus";
var API_TACHES = "Tâches faites";
var SANTE_FICHIER = "1T7JrnVsRovl89i3ffKvGf8r4bWfBJk1J";   // liste_vaches.json écrite par le passage santé de 5 h 30 (lecture seule)
var LOTS_REFUS = ["VL", "Maguelo", "Prépavélage", "Génisses Bréhand", "Génisses Plémy"];
var MELANGEUSE = ["Kevin", "Matteo", "Alexis"];
var TOUS = [0, 1, 2, 3, 4, 5, 6];   // jours de la semaine (0 = dimanche)
var TACHES = [
  { id: "refus", libelle: "Refus de tous les lots", detail: "avant de charger la mélangeuse", jours: TOUS, vue: "refus" },
  { id: "buvee_matin", libelle: "Buvées des veaux, matin", detail: "", jours: TOUS },
  { id: "bottes", libelle: "Bottes coupées", detail: "foin, paille : nombre et ration en remarque", jours: TOUS },
  { id: "aliments_sol", libelle: "Aliments stockés au sol", detail: "nettoyer, repousser, remettre en tas", jours: [1, 4, 6] },
  { id: "inventaire", libelle: "Inventaire du stock", detail: "le mercredi", jours: [3] },
  { id: "releve_silos", libelle: "Relevé du front des silos", detail: "trait sur le mur, mètres avancés", jours: [3] },
  { id: "buvee_soir", libelle: "Buvées des veaux, soir", detail: "", jours: TOUS }
];

function doGet(e) { return api_(e, null); }
function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (x) {}
  return api_(e, body);
}

function api_(e, body) {
  var p = {}, k, out;
  var q = (e && e.parameter) || {};
  for (k in q) p[k] = q[k];
  for (k in (body || {})) p[k] = body[k];
  try {
    var u = utilisateurApi_(p.cle);
    if (!u) throw new Error("Lien personnel inconnu ou désactivé. Demande ton lien à Kevin.");
    var a = p.action || "jour";
    if (a === "jour") out = jourApi_(u);
    else if (a === "pesee") out = avecVerrou_(function () { return peseeApi_(u, p); });
    else if (a === "temps") out = avecVerrou_(function () { return tempsApi_(u, p); });
    else if (a === "question6h") out = question6hApi_(u, p);
    else if (a === "validation") out = validationApi_(u, p);
    else if (a === "refus") out = refusApi_(u, p);
    else if (a === "tache") out = tacheApi_(u, p);
    else throw new Error("Action inconnue : " + a);
    if (typeof out === "string") throw new Error(out);   // verrou occupé : message de avecVerrou_
    out.ok = true;
  } catch (err) {
    out = { ok: false, erreur: String((err && err.message) || err) };
  }
  out.version = API_VERSION;
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- utilisateurs : clés personnelles ---------- */
function utilisateurApi_(cle) {
  if (!cle) return null;
  var m = {};
  try { m = JSON.parse(PropertiesService.getScriptProperties().getProperty("API_CLES") || "{}"); } catch (x) { m = {}; }
  var u = m[String(cle)];
  return (u && u.actif !== false) ? u : null;
}

/* À lancer une fois depuis l'éditeur (ou à relancer pour ajouter quelqu'un).
   Écrit les liens dans l'onglet « Accès appli ». Les clés existantes sont gardées. */
function apiCreerLiens() {
  var URL_APPLI = "https://bureauver.github.io/arvorik-appli/";
  var gens = [
    ["Kevin", "admin"], ["Matteo", "salarie"], ["Alexis", "salarie"], ["Kerian", "salarie"],
    ["Elise", "salarie"], ["Xavier", "salarie"]
  ];
  var props = PropertiesService.getScriptProperties();
  var m = {};
  try { m = JSON.parse(props.getProperty("API_CLES") || "{}"); } catch (x) { m = {}; }
  var parPrenom = {};
  for (var c in m) parPrenom[m[c].prenom] = c;
  gens.forEach(function (g) {
    if (!parPrenom[g[0]]) {
      var cle = Utilities.getUuid().replace(/-/g, "").slice(0, 20);
      m[cle] = { prenom: g[0], role: g[1], actif: true };
      parPrenom[g[0]] = cle;
    }
  });
  props.setProperty("API_CLES", JSON.stringify(m));
  var sh = ongletApi_(API_ACCES, ["Prénom", "Rôle", "Lien personnel (à envoyer à la personne, à ne pas partager)", "Actif"]);
  sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), 4).clearContent();
  var lignes = [];
  for (var cle2 in m) lignes.push([m[cle2].prenom, m[cle2].role, URL_APPLI + "?cle=" + cle2, m[cle2].actif !== false]);
  if (lignes.length) sh.getRange(2, 1, lignes.length, 4).setValues(lignes);
}

/* ---------- lecture de la journée ---------- */
function jourApi_(u) {
  var ss = SpreadsheetApp.getActive();
  var tz = ss.getSpreadsheetTimeZone();
  var res = { utilisateur: { prenom: u.prenom, role: u.role, melangeuse: u.role === "admin" || MELANGEUSE.indexOf(u.prenom) >= 0 },
              maj: Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm") };
  res.taches = tachesDuJourApi_(ss, tz);
  res.refus = refusDuJourApi_(ss, tz);
  res.sante = santeApi_();

  var rv = ss.getSheetByName("Réglage vache");
  var reg = {};
  if (rv) {
    var v = rv.getRange(1, 1, Math.min(rv.getLastRow(), 60), 2).getDisplayValues();
    for (var i = 0; i < v.length; i++) if (v[i][0]) reg[v[i][0]] = v[i][1];
  }
  res.reglage = {
    date: reg["Date"] || "", operateur: reg["Opérateur"] || "", vaches: reg["Vaches à la traite"] || "",
    distribPrecedente: reg["Distribution précédente à"] || "", augeVide: reg["L'auge sera vide vers"] || "",
    distribAujourdhui: reg["On distribue aujourd'hui à"] || "", pctCalcule: reg["% du jour calculé"] || "",
    pctRetenu: reg["% retenu"] || "", pctVeille: reg["% distribue la veille"] || "",
    bouses: reg["État des bouses"] || "", rumination: reg["Rumination min/VL/j"] || "",
    lait50200: reg["Lait 50-200 j kg/VL"] || "", concentreRobot: reg["Concentré robot kg/VL"] || ""
  };

  res.pesee = lirePeseeApi_(ss);

  var r100 = ss.getSheetByName("Ration_100");
  res.ration = [];
  if (r100) {
    var rv100 = r100.getRange(5, 1, 30, 8).getValues();
    for (var j = 0; j < rv100.length; j++) {
      var nom = String(rv100[j][0] || "");
      if (!nom) continue;
      if (/^TOTAL/i.test(nom)) break;
      var ms = Number(rv100[j][6]) || 0, brut = Number(rv100[j][7]) || 0;
      if (ms || brut) res.ration.push({ aliment: nom, kgMS: ms, kgBrut: brut });
    }
  }

  res.alertes = [];
  var an = ss.getSheetByName("Analyse MS");
  if (an) {
    var av = an.getRange(5, 1, 15, 6).getDisplayValues();
    for (var a = 0; a < av.length; a++) {
      if (!av[a][0] || av[a][0] === "Date") break;
      if (av[a][5]) res.alertes.push({ niveau: "w", texte: av[a][0] + " : " + av[a][5] + (av[a][2] ? " (analyse du " + av[a][2] + ")" : "") });
    }
  }
  return res;
}

function lirePeseeApi_(ss) {
  var sh = ss.getSheetByName("Pesee_VL");
  var out = { melangeuses: [], total: 0 };
  if (!sh) return out;
  var n = Math.min(sh.getLastRow(), 120);
  var vals = sh.getRange(1, 1, n, 11).getValues();
  var disp = sh.getRange(1, 1, n, 11).getDisplayValues();
  var cur = null;
  for (var r = 0; r < n; r++) {
    var a = String(vals[r][0] || "");
    if (/^MELANGEUSE \d+/i.test(a)) { cur = { titre: a, lignes: [], temps: {} }; out.melangeuses.push(cur); continue; }
    if (!cur) continue;
    if (a === "Aliment") continue;
    if (/^TOTAL MELANGEUSE/i.test(a)) { cur.total = Number(vals[r][1]) || 0; out.total += cur.total; continue; }
    if (a === LIB_TEMPS) { cur.temps.dernier = vals[r][1] === true; cur.temps.ligneDernier = r + 1; cur.temps.distribution = vals[r][4] === true; cur.temps.ligneDistribution = r + 1; continue; }
    if (a === LIB_FIN) { cur.temps.fin = vals[r][1] === true; cur.temps.ligneFin = r + 1; cur.temps.duree = disp[r][4] || ""; continue; }
    if (!a || /^CIBLE NET/i.test(a)) { if (!a && cur.lignes.length && cur.total) cur = null; continue; }
    var pese = vals[r][3];
    cur.lignes.push({
      ligne: r + 1, aliment: a,
      cibleNet: Number(vals[r][1]) || 0, cibleTotal: Number(vals[r][2]) || 0,
      peseNet: (pese === "" || pese === null) ? null : Number(pese),
      ecart: disp[r][6] || "", heure: disp[r][9] || "", prevu: Number(vals[r][10]) || 0
    });
  }
  return out;
}

/* ---------- écritures ---------- */
function evenementApi_(cell, ancien, nouveau, u) {
  return { range: cell, value: String(nouveau), oldValue: ancien, source: SpreadsheetApp.getActive(),
           user: { getEmail: function () { return u.prenom; } }, authMode: ScriptApp.AuthMode.FULL };
}

function peseeApi_(u, p) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName("Pesee_VL");
  var r = Number(p.ligne), net = String(p.net).replace(",", ".").replace(/\s/g, "");
  var ok = lirePeseeApi_(ss).melangeuses.some(function (m) { return m.lignes.some(function (l) { return l.ligne === r; }); });
  if (!ok) throw new Error("Ligne de pesée inconnue : " + p.ligne);
  if (net === "" || isNaN(Number(net)) || Number(net) < 0 || Number(net) > CAP_AJUST) throw new Error("Poids invalide : encode un nombre entre 0 et " + CAP_AJUST + " kg.");
  var cell = sh.getRange(r, 4), ancien = cell.getValue();
  cell.setValue(Number(net));
  surModification_(evenementApi_(cell, ancien, Number(net), u));
  SpreadsheetApp.flush();
  journalApi_(u, "pesée", sh.getRange(r, 1).getValue() + " : " + net + " kg net (avant : " + (ancien === "" ? "vide" : ancien) + ")");
  return jourApi_(u);
}

function tempsApi_(u, p) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName("Pesee_VL");
  var m = lirePeseeApi_(ss).melangeuses[Number(p.melangeuse) || 0];
  if (!m) throw new Error("Mélangeuse inconnue.");
  var manquantes = m.lignes.filter(function (l) { return l.peseNet === null && l.cibleNet > 0; }).map(function (l) { return l.aliment; });
  if (p.quoi === "distribution" && manquantes.length && !p.forcer) {
    var res = jourApi_(u); res.manquantes = manquantes; res.bloque = true; return res;
  }
  var cell;
  if (p.quoi === "dernier") cell = sh.getRange(m.temps.ligneDernier, 2);
  else if (p.quoi === "distribution") cell = sh.getRange(m.temps.ligneDistribution, 5);
  else if (p.quoi === "fin") cell = sh.getRange(m.temps.ligneFin, 2);
  else throw new Error("Action de temps inconnue.");
  var ancien = cell.getValue();
  cell.setValue(true);
  surModification_(evenementApi_(cell, ancien, true, u));
  SpreadsheetApp.flush();
  journalApi_(u, "temps", p.quoi + (manquantes.length ? " (non pesés : " + manquantes.join(", ") + ")" : ""));
  return jourApi_(u);
}

function question6hApi_(u, p) {
  var bouses = String(p.bouses || "");
  if (["liquides", "normales", "dures"].indexOf(bouses) < 0) throw new Error("Choisis l'état des bouses.");
  var sh = ongletApi_(API_OBS, ["Horodatage", "Prénom", "Bouses", "Auge vide depuis", "Restes", "Refus", "Remarque"]);
  sh.appendRow([new Date(), u.prenom, bouses, String(p.auge || ""), String(p.restes || ""), String(p.refus || ""), String(p.remarque || "")]);
  var rv = SpreadsheetApp.getActive().getSheetByName("Réglage vache");
  if (rv) {
    var col = rv.getRange(1, 1, 40, 1).getValues();
    for (var i = 0; i < col.length; i++) if (col[i][0] === "État des bouses") { rv.getRange(i + 1, 2).setValue(bouses); break; }
  }
  journalApi_(u, "question 6 h", bouses + " | auge " + (p.auge || "?") + " | restes " + (p.restes || "?") + " | refus " + (p.refus || "?"));
  return jourApi_(u);
}

function validationApi_(u, p) {
  if (u.role !== "admin") throw new Error("Seul Kevin valide la ration.");
  var d = String(p.decision || "");
  if (["Validée", "À modifier", "Refusée"].indexOf(d) < 0) throw new Error("Décision inconnue.");
  var sh = ongletApi_(API_VALID, ["Horodatage", "Prénom", "Décision", "Proposition", "Commentaire"]);
  sh.appendRow([new Date(), u.prenom, d, String(p.proposition || ""), String(p.commentaire || "")]);
  journalApi_(u, "validation", d);
  return jourApi_(u);
}

/* ---------- refus, tâches, santé (v0.2) ---------- */
function aujourdhuiApi_(tz) { return Utilities.formatDate(new Date(), tz, "dd/MM/yyyy"); }
function lignesDuJourApi_(ss, nom, tz) {
  var sh = ss.getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 300), d = aujourdhuiApi_(tz);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, sh.getLastColumn()).getValues()
    .filter(function (r) { return String(r[1]) === d || (r[1] instanceof Date && Utilities.formatDate(r[1], tz, "dd/MM/yyyy") === d); });
}
function tachesDuJourApi_(ss, tz) {
  var jour = Number(Utilities.formatDate(new Date(), tz, "u")) % 7;   // u : 1 = lundi … 7 = dimanche
  var faites = {};
  lignesDuJourApi_(ss, API_TACHES, tz).forEach(function (r) { faites[r[3]] = { par: r[2], a: Utilities.formatDate(r[0], tz, "HH:mm") }; });
  return TACHES.filter(function (t) { return t.jours.indexOf(jour) >= 0; }).map(function (t) {
    return { id: t.id, libelle: t.libelle, detail: t.detail, vue: t.vue || "", fait: faites[t.id] || null };
  });
}
function refusDuJourApi_(ss, tz) {
  var l = lignesDuJourApi_(ss, API_REFUS, tz);
  if (!l.length) return null;
  var r = l[l.length - 1], lots = {};
  LOTS_REFUS.forEach(function (nom, i) { lots[nom] = r[3 + i]; });
  return { par: r[2], a: Utilities.formatDate(r[0], tz, "HH:mm"), lots: lots, porcherie: r[3 + LOTS_REFUS.length] };
}
function nombreApi_(v, max, quoi) {
  if (v === "" || v === null || v === undefined) return "";
  var n = Number(String(v).replace(",", ".").replace(/\s/g, ""));
  if (isNaN(n) || n < 0 || n > max) throw new Error(quoi + " : un nombre entre 0 et " + max + ".");
  return n;
}
function refusApi_(u, p) {
  var ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), lots = p.lots || {};
  var ligne = [new Date(), aujourdhuiApi_(tz), u.prenom];
  LOTS_REFUS.forEach(function (nom) { ligne.push(nombreApi_(lots[nom], 5000, "Refus " + nom + " (kg)")); });
  ligne.push(nombreApi_(p.porcherie, 500, "Porcherie (heures)"));
  if (ligne.slice(3).every(function (x) { return x === ""; })) throw new Error("Rien à enregistrer : encode au moins un refus.");
  ongletApi_(API_REFUS, ["Horodatage", "Date", "Prénom"].concat(LOTS_REFUS.map(function (n) { return n + " (kg)"; })).concat(["Porcherie (heures restantes)"])).appendRow(ligne);
  journalApi_(u, "refus", ligne.slice(3).join(" | "));
  return jourApi_(u);
}
function tacheApi_(u, p) {
  var t = TACHES.filter(function (x) { return x.id === p.id; })[0];
  if (!t) throw new Error("Tâche inconnue.");
  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  ongletApi_(API_TACHES, ["Horodatage", "Date", "Prénom", "Tâche", "Libellé", "Remarque"])
    .appendRow([new Date(), aujourdhuiApi_(tz), u.prenom, t.id, t.libelle, String(p.remarque || "").slice(0, 300)]);
  journalApi_(u, "tâche", t.libelle + (p.remarque ? " : " + p.remarque : ""));
  return jourApi_(u);
}
/* Liste santé : lue dans Drive (fichier du passage de 5 h 30), gardée 10 min en cache. Lecture seule. */
function santeApi_() {
  var c = CacheService.getScriptCache(), k = "sante_v02", s = c.get(k);
  if (s) return JSON.parse(s);
  var out;
  try {
    var L = JSON.parse(DriveApp.getFileById(SANTE_FICHIER).getBlob().getDataAsString("UTF-8")), now = new Date();
    out = { genere: L.genere_le || "", probleme: String(L.probleme || "").slice(0, 400), rappels: L.rappels || [], vaches: [], laitSepare: [] };
    (L.vaches || []).forEach(function (v) {
      var t = v.traitement || {};
      out.vaches.push({ numero: v.numero, nom: v.nom || "", lactation: v.lactation, jours: v.jours_lactation, robot: v.robot || "",
        niveau: v.niveau_attention || 0, changement: v.changement_attention || "", criteres: v.criteres || [],
        pourquoi: (v.pourquoi || []).slice(0, 5), reproduction: (v.reproduction || {}).etat || "" });
      if (t.lait_separe_jusqu_au && new Date(t.lait_separe_jusqu_au) > now)
        out.laitSepare.push({ numero: v.numero, jusquau: t.lait_separe_jusqu_au, maladie: t.maladie || "" });
    });
    out.vaches.sort(function (a, b) { return b.niveau - a.niveau; });
    c.put(k, JSON.stringify(out), 600);
  } catch (e) { out = { erreur: "Liste santé illisible : " + e.message }; }
  return out;
}

/* ---------- outils ---------- */
function ongletApi_(nom, entetes) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(nom);
  if (!sh) { sh = ss.insertSheet(nom); sh.getRange(1, 1, 1, entetes.length).setValues([entetes]).setFontWeight("bold"); sh.setFrozenRows(1); }
  return sh;
}
function journalApi_(u, action, detail) {
  ongletApi_(API_JOURNAL, ["Horodatage", "Prénom", "Action", "Détail"]).appendRow([new Date(), u.prenom, action, detail]);
}
