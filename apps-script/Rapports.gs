/* =====================================================================
   Rapports.gs – module « Rapports » (v0.5.1, 07/12/2026) : comptes rendus des passages de Claude sur le PC des robots.
   À coller dans le script de la BASE avec Api.gs (et Sante.gs, Pharmacie.gs, Repro.gs pour « données plus tôt »).
   - Le Claude du PC dépose UN fichier JSON par passage (export Horizon de 5 h, relance de 6 h, passage santé…) dans le
     dossier Drive « Rapports Claude » (Logiciel santé troupeau › donnees). Plusieurs dossiers de ce nom : mettre son
     identifiant dans la propriété du script RAPPORTS_DOSSIER_ID (jamais dans le code). Format : docs/rapports.md.
   - rapports.liste : comptes rendus des 30 derniers jours + état des données de l'appli (Kevin ; d'autres si Kevin coche).
   - rapports.veille : Kevin relance le relevé tout de suite (bouton « Relire maintenant »).
   - Alertes : chaque alerte d'un compte rendu (et un passage en échec ou « à regarder » sans alerte écrite) va UNE fois
     dans l'onglet Alertes (alerteApi_) : elle apparaît dans « Ma journée » ; rouge = message aussi (dans les heures de travail).
   - Données plus tôt (rapportsVeille, déclencheur toutes les 10 min) :
       nouveaux comptes rendus → alertes ;
       nouvel export « Traitements saisis » → santeHorizonQuotidien() tout de suite (relecture, vérification des soins,
         décompte pharmacie ; relancer ne double rien), au plus tard vers 7 h comme avant s'il n'y a pas d'export du jour ;
       nouveaux exports du dossier 08 → données Repro préparées (cache de Repro.gs) ;
       v0.5.2 : à 7 h 15 (réglage rapports.heure_controle), aucun compte rendu d'export Horizon du jour → alerte orange à Kevin ;
       v0.6.0 : déclencheurs des fiches troupeau (sante6TroupeauVeille_, Sante6Troupeau.gs) : recalculés seulement quand la liste
         santé, les soins, les KPI ou le passage (5 h, 13 h, 17 h) ont changé ; une alerte rouge = un message par jour au plus.
   - rapportsInstallerDeclencheur() : à lancer UNE fois par Kevin depuis l'éditeur. Il REMPLACE le déclencheur de 7 h de
     santeHorizonQuotidien (le relevé le fait, plus tôt) ; le rapport mensuel de la santé ne change pas.
   Lecture seule des fichiers (rien n'est effacé ni modifié dans Drive). Aucun prix : un montant écrit dans un compte rendu
   est remplacé par « [montant retiré] ».
   ===================================================================== */
var RAPPORTS_DOSSIER_NOM = "Rapports Claude";
var RAPPORTS_JOURS = 30;
var RAPPORTS_ALERTER_JOURS = 2;            // au premier passage, seuls les comptes rendus d'hier et d'aujourd'hui donnent des alertes
var RAPPORTS_PRIX = /(\d[\d\s.,]*\s*(€|euros?\b|eur\b))|(€\s*\d[\d\s.,]*)/gi;
var RAPPORTS_STATUTS = { ok: "ok", "réussi": "ok", attention: "attention", "à regarder": "attention", avertissement: "attention",
  echec: "echec", "échec": "echec", erreur: "echec" };

function mod_rapports_roles_() { return ["kevin"]; }

/* ---------- outils ---------- */
function rapportsSansPrix_(t) { return String(t === null || t === undefined ? "" : t).replace(RAPPORTS_PRIX, "[montant retiré]").replace(/\s+/g, " ").trim(); }
function rapportsTexte_(t, n) { return rapportsSansPrix_(t).slice(0, n || 500); }
function rapportsHeure_(h) {
  var m = /^(\d{1,2})\s*[:hH]\s*(\d{2})$/.exec(String(h || "").trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? ("0" + m[1]).slice(-2) + ":" + m[2] : "";
}
function rapportsListeTextes_(v, max, n) {
  if (v === null || v === undefined || v === "") return [];
  var l = Object.prototype.toString.call(v) === "[object Array]" ? v : [v];
  return l.map(function (x) {
    if (x && typeof x === "object") return [x.titre || x.texte || x.nom || "", x.ou ? "(" + x.ou + ")" : ""].join(" ");
    return x;
  }).map(function (x) { return rapportsTexte_(x, n || 400); }).filter(function (x) { return x; }).slice(0, max);
}
function rapportsJour_(d) { return Utilities.formatDate(d, tzApi_(), "yyyy-MM-dd"); }

/* ---------- dossier et fichiers ---------- */
function rapportsDossier_() {
  var id = PropertiesService.getScriptProperties().getProperty("RAPPORTS_DOSSIER_ID");
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getFoldersByName(RAPPORTS_DOSSIER_NOM);
  return it.hasNext() ? it.next() : null;
}

/* un compte rendu lisible par l'appli, quoi qu'il y ait dans le fichier */
function rapportsNormaliser_(o, f) {
  var nom = String(f.getName() || ""), maj = f.getLastUpdated();
  var dNom = (/^(\d{4}-\d{2}-\d{2})/.exec(nom) || [])[1] || "";
  var hNom = (/^\d{4}-\d{2}-\d{2}[ _T]?(\d{2})h?(\d{2})/.exec(nom) || []);
  o = o && typeof o === "object" ? o : {};
  var date = /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || "")) ? String(o.date) : (dNom || rapportsJour_(maj));
  var heure = rapportsHeure_(o.heure) || (hNom[1] ? hNom[1] + ":" + hNom[2] : Utilities.formatDate(maj, tzApi_(), "HH:mm"));
  var statut = RAPPORTS_STATUTS[String(o.statut || "ok").toLowerCase().trim()] || "attention";
  var alertes = (Object.prototype.toString.call(o.alertes) === "[object Array]" ? o.alertes : []).slice(0, 10).map(function (a) {
    if (typeof a === "string") a = { texte: a };
    a = a || {};
    return { niveau: niveauApi_(a.niveau || a.couleur || (statut === "echec" ? "orange" : "jaune")), texte: rapportsTexte_(a.texte || a.titre, 400),
      pour: String(a.pour || "kevin").replace(/[^\wÀ-ÿ ;'-]/g, "").slice(0, 80) || "kevin" };
  }).filter(function (a) { return a.texte; });
  return { id: String(f.getId()), fichier: nom, maj: String(maj.getTime()), recu: quandApi_(maj), date: date, heure: heure,
    passage: rapportsTexte_(o.passage || o.tache || "Passage de Claude", 80), auteur: rapportsTexte_(o.auteur || "Claude du PC des robots", 60),
    statut: statut, titre: rapportsTexte_(o.titre || "", 160), resume: rapportsTexte_(o.resume || o["résumé"] || "", 1200),
    points: rapportsListeTextes_(o.points || o.details, 40, 400), alertes: alertes, fichiers: rapportsListeTextes_(o.fichiers, 30, 200) };
}
function rapportsLireFichier_(f) {
  var cache = CacheService.getScriptCache(), cle = "rap1_" + f.getId() + "_" + f.getLastUpdated().getTime();
  var c = cache.get(cle);
  if (c) { try { return JSON.parse(c); } catch (e) {} }
  var r;
  try {
    var t = f.getBlob().getDataAsString("UTF-8").replace(/^﻿/, "");
    r = rapportsNormaliser_(JSON.parse(t), f);
  } catch (e) {
    r = rapportsNormaliser_({ statut: "attention", titre: "Compte rendu illisible",
      resume: "Le fichier « " + f.getName() + " » n'est pas un compte rendu lisible (JSON attendu, voir docs/rapports.md)." }, f);
  }
  try { cache.put(cle, JSON.stringify(r), 21600); } catch (e) { /* trop gros pour le cache : relu la prochaine fois */ }
  return r;
}
/* comptes rendus des N derniers jours, du plus récent au plus ancien */
function rapportsListe_(jours) {
  var d = rapportsDossier_();
  if (!d) return { dossier: false, rapports: [] };
  var depuis = rapportsJour_(new Date(Date.now() - (jours || RAPPORTS_JOURS) * 864e5)), out = [], it = d.getFiles();
  while (it.hasNext()) {
    var f = it.next(), nom = String(f.getName() || "");
    if (!/\.json$/i.test(nom)) continue;
    var dn = (/^(\d{4}-\d{2}-\d{2})/.exec(nom) || [])[1] || rapportsJour_(f.getLastUpdated());
    if (dn < depuis) continue;
    out.push(rapportsLireFichier_(f));
  }
  out.sort(function (a, b) { return (b.date + b.heure + b.fichier).localeCompare(a.date + a.heure + a.fichier); });
  return { dossier: true, rapports: out.slice(0, 200) };
}

/* ---------- alertes (une fois par compte rendu) ---------- */
function rapportsAlertesDe_(r) {
  var quand = r.date.slice(8, 10) + "/" + r.date.slice(5, 7) + " " + r.heure, lien = "rapports?id=" + r.id.replace(/[^\w-]/g, "");
  var l = r.alertes.slice();
  if (!l.length && r.statut !== "ok") l.push({ niveau: r.statut === "echec" ? "orange" : "jaune", texte: r.titre || (r.statut === "echec" ? "échec" : "à regarder"), pour: "kevin" });
  return l.map(function (a, i) {
    return { niveau: a.niveau, pour: a.pour, lien: lien, module: "rapports", id: ("rap_" + r.id.slice(-24) + "_" + r.maj.slice(-6) + "_" + i).slice(0, 80),
      texte: r.passage + " (" + quand + ") : " + a.texte };
  });
}
function rapportsTraiter_(liste) {
  var props = PropertiesService.getScriptProperties(), vus = {}, garder = {}, nouveaux = 0, alertes = 0;
  try { vus = JSON.parse(props.getProperty("RAPPORTS_TRAITES") || "{}") || {}; } catch (e) { vus = {}; }
  var limite = rapportsJour_(new Date(Date.now() - (RAPPORTS_ALERTER_JOURS - 1) * 864e5));
  (liste || []).slice(0, 120).forEach(function (r) {
    garder[r.id] = r.maj;
    if (vus[r.id] === r.maj) return;
    nouveaux++;
    if (r.date < limite) return;                     // vieux compte rendu découvert après coup : liste seulement
    rapportsAlertesDe_(r).forEach(function (a) { var x = alerteApi_(a); if (x && !x.doublon) alertes++; });
  });
  props.setProperty("RAPPORTS_TRAITES", JSON.stringify(garder));
  return { nouveaux: nouveaux, alertes: alertes };
}

/* ---------- état des données de l'appli (relevé automatique) ---------- */
function rapportsEtat_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("RAPPORTS_ETAT") || "{}") || {}; } catch (e) { return {}; }
}
function rapportsEtatEcrire_(e) { PropertiesService.getScriptProperties().setProperty("RAPPORTS_ETAT", JSON.stringify(e).slice(0, 8000)); }
function rapportsSignature_(t) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t)).slice(0, 16); }

/* Santé : nouvel export « Traitements saisis » → relecture tout de suite ; sinon, une fois par jour à partir de 7 h (comme avant). */
function rapportsVeilleSante_(s) {
  if (typeof santeHorizonFichiers_ !== "function" || typeof santeHorizonQuotidien !== "function") return { absent: true };
  s = s || {};
  var jours = Number(reglageApi_("sante.horizon_jours_lus", 8)) || 8, fichiers = santeHorizonFichiers_(jours);
  var sig = rapportsSignature_(fichiers.map(function (x) { return x.f.getId() + "@" + x.f.getLastUpdated().getTime(); }).join("|"));
  var auj = rapportsJour_(new Date()), h = Number(Utilities.formatDate(new Date(), tzApi_(), "H"));
  if (sig === s.sig && (s.jour === auj || h < 7)) return s;
  var dernier = fichiers.length ? fichiers[fichiers.length - 1] : null, n = { sig: sig, jour: auj, quand: quandApi_(new Date()),
    raison: sig !== s.sig ? "nouvel export" : "relecture de 7 h", fichier: dernier ? dernier.nom : "" };
  try {
    var r = santeHorizonQuotidien();
    n.lues = r.import.lues; n.nouvelles = r.import.nouvelles; n.couvert = r.import.couvert;
    n.vus = r.verification.vus; n.manquent = (r.verification.manquent || []).length;
  } catch (e) { n.erreur = texteCourtApi_((e && e.message) || e, 200); }
  return n;
}
/* Repro : nouveaux fichiers dans le dossier 08 → données préparées (le téléphone les reçoit sans attendre) */
function rapportsVeilleRepro_(s) {
  if (typeof reproDossier_ !== "function" || typeof reproDonnees_ !== "function") return { absent: true };
  s = s || {};
  var it = reproDossier_().getFiles(), n = 0, max = 0;
  while (it.hasNext()) { var t = it.next().getLastUpdated().getTime(); n++; if (t > max) max = t; }
  var sig = n + "@" + max;
  if (sig === s.sig) return s;
  var e = { sig: sig, quand: quandApi_(new Date()) };
  try { var D = reproDonnees_(false); e.dateExport = D.dateExport; e.dateInventaire = D.dateInventaire; }
  catch (x) { e.erreur = texteCourtApi_((x && x.message) || x, 200); }
  return e;
}

/* Surveillance du matin (v0.5.2) : à l'heure de contrôle (réglage rapports.heure_controle, défaut 07:15), s'il n'y a AUCUN
   compte rendu d'export Horizon daté du jour (ni 5 h ni relance), alerte orange à Kevin, une fois par jour : le PC est peut-être
   éteint, l'appli Claude fermée, Horizon déconnecté ou un passage bloqué. Personne n'a besoin de le vérifier à la main. */
function rapportsVeilleMatin_(rapports, sante, m, maintenant) {
  var auj = rapportsJour_(new Date()), limite = String(reglageApi_("rapports.heure_controle", "07:15") || "07:15");
  if (!/^\d{2}:\d{2}$/.test(limite)) limite = "07:15";
  m = m && m.date === auj ? m : { date: auj };
  var ex = (rapports || []).filter(function (r) { return r.date === auj && /export/i.test(r.passage); });
  m.controle = limite;
  m.recu = ex.length > 0;
  m.dernier = ex.length ? { heure: ex[0].heure, passage: ex[0].passage, statut: ex[0].statut } : null;
  m.santeDuJour = !!(sante && String(sante.fichier || "").slice(0, 10) === auj);
  if (!m.recu && !m.alerte && String(maintenant || Utilities.formatDate(new Date(), tzApi_(), "HH:mm")) >= limite) {
    alerteApi_({ niveau: "orange", pour: "kevin", lien: "rapports", module: "rapports", id: "rap_manque_" + auj,
      texte: "Exports Horizon du matin : aucun compte rendu à " + limite + " (ni 5 h ni relance de 6 h). Le PC des robots est peut-être éteint, " +
        "l'appli Claude fermée, Horizon déconnecté ou un passage bloqué." + (m.santeDuJour ? "" : " L'export « Traitements saisis » du jour manque aussi : la Santé garde celui d'hier.") });
    m.alerte = quandApi_(new Date());
  }
  return m;
}

/* déclencheur (toutes les 10 min) */
function rapportsVeille() {
  /* v0.5.8 (rapidité) : la veille ne bloque plus le verrou des écritures de l'appli pendant tout son travail (10 s à 5 min) :
     un repère dans le cache empêche seulement deux veilles en même temps. */
  var cv = CacheService.getScriptCache();
  if (cv.get("veille_en_cours")) return { occupe: true };
  cv.put("veille_en_cours", "1", 360);
  try { if (typeof journalTamponViderApi_ === "function") journalTamponViderApi_(); } catch (x) { /* réessayé à la prochaine veille */ }
  try {
    var e = rapportsEtat_();
    try { if (typeof push_verifier_ === "function") e.push = push_verifier_(); } catch (x) {}   // v0.7.3 : ration changée à la main dans la feuille
    try {
      var L = rapportsListe_(RAPPORTS_JOURS), t = L.dossier ? rapportsTraiter_(L.rapports) : null;
      e.rapports = { quand: quandApi_(new Date()), dossier: L.dossier, nombre: L.rapports.length, nouveaux: t ? t.nouveaux : 0, alertes: t ? t.alertes : 0 };
    } catch (x) { e.rapports = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    try { e.sante = rapportsVeilleSante_(e.sante); } catch (x) { e.sante = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    /* v0.5.5 : passages santé de 13 h / 17 h : une vache vue ce matin va moins bien → message aux salariés (Xavier compris) */
    try { if (typeof santeRevoirPrevenir_ === "function") e.revoir = santeRevoirPrevenir_(e.revoir); } catch (x) { e.revoir = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    /* v0.6.1 (lot b) : une vache vue avec une note qui s'aggrave → « URGENT : vache qui se dégrade… » aux salariés (Xavier compris) */
    try { if (typeof santeAttentionPrevenir_ === "function") e.attention = santeAttentionPrevenir_(e.attention); } catch (x) { e.attention = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    /* APPLI-18 : vaches soignées suivies avec les mesures d'Horizon, puis un cas gardé par vache à voir */
    try { if (typeof santeSuiviVeille_ === "function") e.suivi = santeSuiviVeille_(e.suivi); } catch (x) { e.suivi = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    try { if (typeof santeCasVeille_ === "function") e.cas = santeCasVeille_(e.cas); } catch (x) { e.cas = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    try { e.repro = rapportsVeilleRepro_(e.repro); } catch (x) { e.repro = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    try { if (L && L.dossier) e.matin = rapportsVeilleMatin_(L.rapports, e.sante, e.matin); } catch (x) { e.matin = { erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    /* v0.5.4 : KPI de l'« Accueil Arvorik » (travail lourd seulement si un fichier a changé, sinon une fois par heure) */
    try { if (typeof kpiVeille_ === "function") { var k = kpiVeille_(false); if (!k.rien) e.kpi = { quand: quandApi_(new Date()), lignes: k.lignes || 0, changes: (k.etat && k.etat.changes) || [] }; } }
    catch (x) { e.kpi = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    /* v0.6.0 : « Santé du troupeau » : déclencheurs des fiches T, après la liste santé, la santé et les KPI (qu'ils relisent) */
    try { if (typeof sante6TroupeauVeille_ === "function") e.troupeau = sante6TroupeauVeille_(e.troupeau); } catch (x) { e.troupeau = { quand: quandApi_(new Date()), erreur: texteCourtApi_((x && x.message) || x, 200) }; }
    e.veille = quandApi_(new Date());
    rapportsEtatEcrire_(e);
    return e;
  } finally { cv.remove("veille_en_cours"); }
}
function rapportsVeilleInstallee_() {
  try { return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "rapportsVeille"; }); } catch (e) { return null; }
}
/* À lancer UNE fois par Kevin (éditeur Apps Script › choisir la fonction › Exécuter). Remplace le déclencheur de 7 h de la santé. */
function rapportsInstallerDeclencheur() {
  var noms = { rapportsVeille: true, santeHorizonQuotidien: true };
  ScriptApp.getProjectTriggers().forEach(function (t) { if (noms[t.getHandlerFunction()]) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("rapportsVeille").timeBased().everyMinutes(10).create();
  var e = rapportsVeille();
  return "Relevé posé : toutes les 10 minutes (comptes rendus du PC, export « Traitements saisis » relu dès qu'il arrive, données Repro préparées). " +
    "Le déclencheur de 7 h de la santé est remplacé. Premier relevé : " + (e && e.rapports && e.rapports.dossier === false ? "dossier « " + RAPPORTS_DOSSIER_NOM + " » pas trouvé." : "fait.");
}

/* ---------- actions de l'appli ---------- */
function rapportsPublic_(r) {
  return { id: r.id, fichier: r.fichier, recu: r.recu, date: r.date, heure: r.heure, passage: r.passage, auteur: r.auteur, statut: r.statut,
    titre: r.titre, resume: r.resume, points: r.points, alertes: r.alertes, fichiers: r.fichiers };
}
/* {jours} → {dossier, rapports, etat, veilleInstallee} */
function mod_rapports_liste_(u, p) {
  var jours = Math.min(Math.max(Number(p && p.jours) || RAPPORTS_JOURS, 1), 90), L = rapportsListe_(jours);
  if (L.dossier) {
    var l = LockService.getScriptLock();
    if (l.tryLock(3000)) { try { rapportsTraiter_(L.rapports); } catch (e) { /* le relevé refera */ } finally { l.releaseLock(); } }
  }
  return { dossier: L.dossier, dossierNom: RAPPORTS_DOSSIER_NOM, rapports: L.rapports.map(rapportsPublic_), etat: rapportsEtat_(),
    veilleInstallee: rapportsVeilleInstallee_(), kevin: u.role === "kevin" };
}
function mod_rapports_veille_(u, p) {
  kevinSeulApi_(u);
  var e = rapportsVeille();
  if (e && e.occupe) throw new Error("Un relevé est déjà en cours, réessaie dans une minute.");
  return { etat: e };
}
