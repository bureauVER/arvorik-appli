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
var API_VERSION = "0.1";
var API_JOURNAL = "Journal appli";
var API_OBS = "Observations 6h";
var API_VALID = "Rations validées";
var API_ACCES = "Accès appli";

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
  var res = { utilisateur: { prenom: u.prenom, role: u.role }, maj: Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm") };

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

/* ---------- outils ---------- */
function ongletApi_(nom, entetes) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(nom);
  if (!sh) { sh = ss.insertSheet(nom); sh.getRange(1, 1, 1, entetes.length).setValues([entetes]).setFontWeight("bold"); sh.setFrozenRows(1); }
  return sh;
}
function journalApi_(u, action, detail) {
  ongletApi_(API_JOURNAL, ["Horodatage", "Prénom", "Action", "Détail"]).appendRow([new Date(), u.prenom, action, detail]);
}
