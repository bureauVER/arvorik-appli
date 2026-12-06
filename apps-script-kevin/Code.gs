/* =====================================================================
   API « Partie Kevin » – v0.4 (06/12/2026)
   ---------------------------------------------------------------------
   Projet Apps Script SÉPARÉ, sur le compte de Kevin (arvorik.bzh).
   Jamais dans la base de la ferme. Guide : docs/deploiement_partie_kevin.md.

   Ce fichier ne contient QUE du code :
   aucun chiffre, aucun prix, aucun jeton, aucun identifiant de fichier, aucun lien personnel.
   - Le dossier Drive est dans les propriétés du script (DOSSIER_ID),
     trouvé tout seul par « installer », ou écrit à la main par Kevin.
   - Les chiffres : le Google Sheet le PLUS RÉCENT du dossier nommé
     « AAAA-MM-JJ – Partie Kevin – vN » (il change à chaque version).
   - Les accès et le journal : un Sheet STABLE du même dossier,
     « Partie Kevin – Accès et journal », créé au premier lancement.
   - K4 : les clés d'accès de Kevin, de Claude Arvorik et de la base ferme peuvent être
     des PROPRIÉTÉS DU SCRIPT (PK_CLE_KEVIN, PK_CLE_CLAUDE, PK_CLE_FERME ; fonction « creerCles »).
     Le lien du tableau de bord privé : propriété PK_TABLEAU_URL.
   - GNR (G4) : les réceptions de gasoil, saisies par Claude Arvorik depuis les factures myKinexo,
     vont dans le Sheet STABLE « Partie Kevin – Saisies » (onglet Gnr_receptions, avec le prix).
     C'est la SEULE écriture de l'API. La base ferme n'en lit que les litres.

   Appel : POST (texte JSON) {action, jeton, ...} ou GET ?action=…&jeton=…
   Actions :
     moi, resume, mca, cout_lot, cout_propositions, prix, rations, analyses,
     alertes, journal (Kevin), mon_journal, choix_traitements,
     gnr_receptions, gnr_reception_ajouter.
   K1 : un nutritionniste ne reçoit JAMAIS de MCA, de prix ni de coût, même si une case est cochée :
     seulement rations (sans prix), analyses et lait. Tout champ qui parle d'argent est retiré de sa réponse.
   « choix_traitements » marche aussi avec le jeton de la BASE FERME
   (rôle « ferme ») : seulement l'onglet Choix_traitements, seulement
   valide_veto = oui, sans aucun montant.
   Rien n'est mis en cache (pas de CacheService) : chaque appel relit le Sheet.
   ===================================================================== */

var PK_VERSION = "0.4 (2026-12-06)";
var PK_TZ = "Europe/Paris";
var PK_NOM_ACCES = "Partie Kevin – Accès et journal";
var PK_ONGLET_ACCES = "Acces";
var PK_ONGLET_JOURNAL = "Journal";
var PK_JOURNAL_ENTETES = ["date_heure", "qui", "role", "action", "filtre", "nb_lignes", "resultat", "sheet_lu"];
var PK_DROITS = ["rations", "mca", "analyses", "lait", "prix"];   // cases cochées par Kevin (Kevin = tout)
var PK_ACCES_ENTETES = ["prenom", "role", "jeton", "actif", "date_fin"].concat(PK_DROITS).concat(["note"]);
var PK_ROLES = ["kevin", "nutritionniste", "ferme", "claude"];
var PK_DROITS_NUTRI = ["rations", "analyses", "lait"];   // K1 : jamais « mca » ni « prix » pour un nutritionniste
var PK_CLES_PROPRIETES = { PK_CLE_KEVIN: { prenom: "Kevin", role: "kevin" }, PK_CLE_CLAUDE: { prenom: "Claude Arvorik", role: "claude" },
  PK_CLE_FERME: { prenom: "Base ferme", role: "ferme" } };   // K4 : clés gardées dans les propriétés du script
var PK_ARGENT_CLE = /eur|prix|co[uû]t|mca|marge|montant|tarif|_ht$|ttc|tva|facture/i;   // K1 : champs retirés pour un nutritionniste
var PK_NOM_SAISIES = "Partie Kevin – Saisies";
var PK_GNR_ENTETES = ["id", "date", "produit", "fournisseur", "numero_bon", "numero_facture", "litres_livres", "prix_eur_1000l_ht", "montant_eur_ht",
  "source", "saisi_par", "date_maj", "statut", "remarque"];
var PK_GNR_FERME = ["id", "date", "produit", "fournisseur", "numero_bon", "litres_livres", "statut", "source"];   // ce que la base ferme peut lire
var PK_REFUS_MAX = 30;   // au plus 30 refus notés par tranche de 10 minutes

/* « 2026-12-06 – Partie Kevin – v2 » (tiret long, moyen ou court accepté). */
var PK_MOTIF = /^\s*(\d{4}-\d{2}-\d{2})\s*[–—-]\s*Partie Kevin\s*[–—-]\s*v(\d+)\s*$/i;

/* Ce que chaque case ouvre. « lait » seul : MCA_mois réduit aux colonnes sans euro. */
var PK_LAIT_COLONNES = ["mois", "site", "lait_livre_l", "nb_vl_moyen", "date_maj"];
var PK_CHOIX_COLONNES = ["protocole", "etape", "produit_retenu", "produit_secours", "raison_sans_montant", "valide_veto", "date"];
var PK_MONTANT = /€|\beuros?\b|\beur\b|\bprix\b|\bco[uû]ts?\b|\btarifs?\b|\bHT\b|\bTTC\b|\d+[.,]\d{2}\s*(€|e\b)/i;

/* Anciens noms de colonnes (format v1 du 05/12) encore acceptés. */
var PK_ALIAS = {
  mca_reelle_eur_vl_j: "mca_eur_vl_jour", vl_traites_moy: "nb_vl_moyen", cout_alim_vl_eur_1000l: "cout_alim_eur_1000l",
  code_lot: "lot", cout_eur_ht_animal_j: "cout_eur_ht_animal_jour", cout_eur_ht_lot_j: "cout_eur_ht_lot_jour",
  cout_ration_actuelle_eur_ht_animal_j: "cout_ration_actuelle_eur_ht_animal_jour",
  ecart_eur_ht_animal_j: "ecart_eur_ht_animal_jour", date_heure: "date", raison: "raison_sans_montant",
  id: "id_proposition"
};

/* Actions : qui peut les appeler. */
var PK_ACTIONS = {
  moi:               { roles: ["kevin", "nutritionniste", "ferme", "claude"], f: actionMoi_ },
  resume:            { roles: ["kevin", "nutritionniste"], f: actionResume_ },
  mca:               { roles: ["kevin", "nutritionniste"], f: actionMca_ },   // nutritionniste : lait seulement (K1)
  cout_lot:          { roles: ["kevin"], f: actionCoutLot_ },
  cout_propositions: { roles: ["kevin"], f: actionCoutPropositions_ },
  prix:              { roles: ["kevin"], f: actionPrix_ },
  pharmacie_prix:    { roles: ["kevin"], f: actionPharmaciePrix_ },   // v0.5 : coûts de la pharmacie, Kevin seul
  rations:           { roles: ["kevin", "nutritionniste"], f: actionRations_ },
  analyses:          { roles: ["kevin", "nutritionniste"], f: actionAnalyses_ },
  alertes:           { roles: ["kevin"], f: actionAlertes_ },
  journal:           { roles: ["kevin"], f: actionJournal_ },
  mon_journal:       { roles: ["kevin", "nutritionniste"], f: actionMonJournal_ },
  choix_traitements: { roles: ["kevin", "ferme"], f: actionChoixTraitements_ },
  gnr_receptions:    { roles: ["kevin", "claude", "ferme"], f: actionGnrReceptions_ },
  gnr_reception_ajouter: { roles: ["kevin", "claude"], f: actionGnrReceptionAjouter_ }
};

/* =====================================================================
   Entrées web
   ===================================================================== */
function doGet(e) { return repondre_(parametres_(e, null)); }
function doPost(e) {
  var corps = {};
  try { corps = JSON.parse((e && e.postData && e.postData.contents) || "{}") || {}; } catch (x) { corps = {}; }
  return repondre_(parametres_(e, corps));
}
function parametres_(e, corps) {
  var p = {}, k, q = (e && e.parameter) || {};
  for (k in q) p[k] = q[k];
  for (k in (corps || {})) p[k] = corps[k];
  return p;
}

/* Une réponse = une lecture fraîche. Rien n'est gardé d'un appel à l'autre. */
function repondre_(p) {
  var action = String(p.action || "resume").trim().toLowerCase();
  var ctx = { u: null, donnees: null };
  var out, nb = 0, resultat = "ok";
  try {
    ctx.u = utilisateur_(p.jeton);
    if (!ctx.u) {
      Utilities.sleep(500);   // ralentit les essais au hasard
      throw erreur_("jeton", "Jeton inconnu, désactivé ou expiré. Demande un nouveau jeton à Kevin.");
    }
    var A = PK_ACTIONS.hasOwnProperty(action) ? PK_ACTIONS[action] : null;
    if (!A) throw erreur_("action", "Action inconnue : " + action + ".");
    if (A.roles.indexOf(ctx.u.role) < 0) throw erreur_("droit", "Cette demande n'est pas ouverte pour ton accès.");
    out = A.f(ctx, p) || {};
    if (ctx.u.role === "nutritionniste") out = sansArgent_(out);   // K1 : filet de sécurité, quoi qu'il y ait dans le Sheet
    nb = out.nb_lignes || 0;
    out.ok = true;
  } catch (err) {
    out = { ok: false, code: (err && err.code) || "erreur", erreur: String((err && err.message) || err) };
    resultat = "refusé : " + out.erreur;
  }
  journal_(ctx, action, p, nb, resultat);
  out.action = action;
  out.version = PK_VERSION;
  out.lu_le = maintenant_();
  out.cache = "no-store";   // rappel pour l'appli : ne rien garder
  if (ctx.u) out.qui = { prenom: ctx.u.prenom, role: ctx.u.role };
  if (ctx.donnees) out.sheet_lu = ctx.donnees.nom;
  /* Apps Script ne permet pas d'écrire des en-têtes HTTP : Google sert déjà la réponse
     (script.googleusercontent.com) sans cache. L'appli demande en plus cache: "no-store". */
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* =====================================================================
   Où sont les fichiers
   ===================================================================== */
function proprietes_() { return PropertiesService.getScriptProperties(); }

function dossier_() {
  var id = String(proprietes_().getProperty("DOSSIER_ID") || "").trim();
  if (!id) throw erreur_("installation", "Dossier non réglé : Kevin doit lancer « installer » une fois.");
  return DriveApp.getFolderById(id);
}

/* Choisit le plus récent parmi [{nom, id, maj}] : date du nom, puis numéro de version, puis dernière modification.
   Les noms qui ne suivent pas « AAAA-MM-JJ – Partie Kevin – vN » sont ignorés. */
function choisirPlusRecent_(fichiers) {
  var bons = [];
  (fichiers || []).forEach(function (f) {
    var m = PK_MOTIF.exec(String(f.nom || ""));
    if (m) bons.push({ nom: f.nom, id: f.id, maj: Number(f.maj || 0), date: m[1], v: Number(m[2]) });
  });
  bons.sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.v !== b.v) return b.v - a.v;
    return b.maj - a.maj;
  });
  return bons.length ? bons[0] : null;
}

function listeSheets_(dossier) {
  var it = dossier.getFilesByType(MimeType.GOOGLE_SHEETS), out = [];
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed && f.isTrashed()) continue;
    out.push({ nom: f.getName(), id: f.getId(), maj: f.getLastUpdated ? f.getLastUpdated().getTime() : 0 });
  }
  return out;
}

/* Le Sheet de chiffres le plus récent, ouvert pour cet appel seulement. */
function donnees_(ctx) {
  if (ctx.donnees) return ctx.donnees;
  var choix = choisirPlusRecent_(listeSheets_(dossier_()));
  if (!choix) throw erreur_("absent", "Aucun Sheet « AAAA-MM-JJ – Partie Kevin – vN » dans le dossier.");
  ctx.donnees = { nom: choix.nom, ss: SpreadsheetApp.openById(choix.id), lus: {} };
  return ctx.donnees;
}

/* Le Sheet stable des accès et du journal. Créé s'il n'existe pas. */
function acces_() {
  var props = proprietes_();
  var id = String(props.getProperty("ACCES_ID") || "").trim();
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { /* supprimé : on le recherche */ } }
  var dossier = dossier_();
  var it = dossier.getFilesByName(PK_NOM_ACCES);
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed && f.isTrashed()) continue;
    props.setProperty("ACCES_ID", f.getId());
    return SpreadsheetApp.openById(f.getId());
  }
  return creerAcces_(dossier);
}

function creerAcces_(dossier) {
  var ss = SpreadsheetApp.create(PK_NOM_ACCES);
  DriveApp.getFileById(ss.getId()).moveTo(dossier);
  if (ss.setSpreadsheetTimeZone) ss.setSpreadsheetTimeZone(PK_TZ);
  var sh = ss.getSheets()[0];
  sh.setName(PK_ONGLET_ACCES);
  var n = PK_ACCES_ENTETES.length;
  var lignes = [
    ["Kevin", "kevin", "", "oui", ""].concat(PK_DROITS.map(function () { return true; })).concat(["voit tout, et le journal"]),
    ["Vitalac", "nutritionniste", "", "non", ""].concat(PK_DROITS.map(function () { return false; })).concat(["coche ce qu'il peut voir, puis actif = oui"]),
    ["Le Gouessant", "nutritionniste", "", "non", ""].concat(PK_DROITS.map(function () { return false; })).concat(["coche ce qu'il peut voir, puis actif = oui"]),
    ["Base ferme", "ferme", "", "oui", ""].concat(PK_DROITS.map(function () { return false; })).concat(["seulement Choix_traitements validés véto (sans montant)"])
  ];
  sh.getRange(1, 1, 1, n).setValues([PK_ACCES_ENTETES]).setFontWeight("bold");
  sh.getRange(2, 1, lignes.length, n).setValues(lignes);
  sh.setFrozenRows(1);
  try {
    var col = function (nom) { return PK_ACCES_ENTETES.indexOf(nom) + 1; };
    sh.getRange(2, col("role"), 50, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(PK_ROLES, true).build());
    sh.getRange(2, col("actif"), 50, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(["oui", "non"], true).build());
    sh.getRange(2, col(PK_DROITS[0]), 50, PK_DROITS.length).insertCheckboxes();
    sh.getRange(2, col("rations"), lignes.length, PK_DROITS.length).setValues(lignes.map(function (l) { return l.slice(5, 5 + PK_DROITS.length); }));
    sh.getRange(2, col("jeton"), 50, 1).setNumberFormat("@");
    sh.setColumnWidth(col("jeton"), 300);
  } catch (e) { /* mise en forme facultative */ }
  var j = ss.insertSheet(PK_ONGLET_JOURNAL);
  j.getRange(1, 1, 1, PK_JOURNAL_ENTETES.length).setValues([PK_JOURNAL_ENTETES]).setFontWeight("bold");
  j.setFrozenRows(1);
  proprietes_().setProperty("ACCES_ID", ss.getId());
  return ss;
}

/* =====================================================================
   Accès par jeton personnel
   ===================================================================== */
function utilisateur_(jeton) {
  jeton = String(jeton || "").trim();
  if (jeton.length < 20 || jeton.length > 100 || !/^[A-Za-z0-9_-]+$/.test(jeton)) return null;
  /* K4 : clé rangée dans une propriété du script (jamais dans un fichier ni dans un Sheet) */
  var props = proprietes_(), trouveProp = null;
  Object.keys(PK_CLES_PROPRIETES).forEach(function (nom) {
    var c = String(props.getProperty(nom) || "").trim();
    if (c && egalSur_(c, jeton)) trouveProp = PK_CLES_PROPRIETES[nom];
  });
  if (trouveProp) return { prenom: trouveProp.prenom, role: trouveProp.role, droits: trouveProp.role === "kevin" ? PK_DROITS.slice() : [] };
  var sh = acces_().getSheetByName(PK_ONGLET_ACCES);
  if (!sh || sh.getLastRow() < 2) return null;
  var v = sh.getDataRange().getValues();
  var idx = index_(v[0]);
  if (idx.jeton === undefined || idx.prenom === undefined || idx.role === undefined) return null;
  var trouve = null;
  for (var r = 1; r < v.length; r++) {   // on lit tout, sans s'arrêter au premier trouvé
    var j = String(v[r][idx.jeton] || "").trim();
    if (j && egalSur_(j, jeton)) trouve = v[r];
  }
  if (!trouve) return null;
  if (idx.actif !== undefined && !vrai_(trouve[idx.actif])) return null;
  if (idx.date_fin !== undefined && trouve[idx.date_fin] !== "" && trouve[idx.date_fin] !== null) {
    var fin = date_(trouve[idx.date_fin]).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fin) && fin < aujourdhui_()) return null;
  }
  var role = norm_(trouve[idx.role]);
  if (role === "admin") role = "kevin";
  if (PK_ROLES.indexOf(role) < 0) return null;
  var droits = [];
  if (role === "kevin") droits = PK_DROITS.slice();
  else if (role === "nutritionniste") PK_DROITS_NUTRI.forEach(function (d) { if (idx[d] !== undefined && vrai_(trouve[idx[d]])) droits.push(d); });
  return { prenom: String(trouve[idx.prenom] || "").trim() || "?", role: role, droits: droits };
}
function peut_(u, droit) {
  if (u.role === "kevin") return true;
  if (u.role === "nutritionniste" && PK_DROITS_NUTRI.indexOf(droit) < 0) return false;   // K1
  return u.droits.indexOf(droit) >= 0;
}
function exige_(u, droit) {
  if (!peut_(u, droit)) throw erreur_("droit", "Kevin n'a pas coché « " + droit + " » pour toi.");
}

/* =====================================================================
   Actions (lecture seule)
   ===================================================================== */
function actionMoi_(ctx) {
  var u = ctx.u;
  return { utilisateur: { prenom: u.prenom, role: u.role, droits: u.droits }, nb_lignes: 0 };
}

/* K1 : retire de la réponse tout champ qui parle d'argent (prix, coût, MCA, marge, €…) et tout texte qui contient un montant. */
function sansArgent_(o) {
  if (Array.isArray(o)) return o.map(sansArgent_);
  if (o && typeof o === "object") {
    var r = {};
    Object.keys(o).forEach(function (k) { if (!PK_ARGENT_CLE.test(k)) r[k] = sansArgent_(o[k]); });
    return r;
  }
  if (typeof o === "string" && /€|\d+[.,]\d{2}\s*(eur|e)\b/i.test(o)) return "(texte retiré : il contenait un montant)";
  return o;
}

/* Tout l'écran en un seul appel, selon les droits (jamais d'erreur pour une case non cochée). */
function actionResume_(ctx, p) {
  var u = ctx.u, out = { droits: u.droits, nb_lignes: 0 };
  function ajoute(cle, f) { out[cle] = f(ctx, p); out.nb_lignes += out[cle].nb_lignes || 0; }
  if (u.role === "kevin") ajoute("mca", actionMca_);
  else if (peut_(u, "lait")) ajoute("lait", actionMca_);   // K1 : nutritionniste = lait livré seulement (colonnes sans euro), jamais la MCA
  if (peut_(u, "rations")) ajoute("rations", actionRations_);
  if (u.role === "kevin") { ajoute("cout_lot", actionCoutLot_); ajoute("propositions", actionCoutPropositions_); }
  if (peut_(u, "analyses")) ajoute("analyses", actionAnalyses_);
  if (u.role === "kevin") {
    ajoute("alertes", actionAlertes_); out.journal = actionJournal_(ctx, { n: 15 });
    var lien = String(proprietes_().getProperty("PK_TABLEAU_URL") || "").trim();   // K4 : lien privé lu dans une propriété
    if (/^https:\/\//.test(lien)) out.liens = { tableau: lien };
  }
  else out.mon_journal = actionMonJournal_(ctx, { n: 15 });
  return out;
}

/* MCA par mois (12 derniers mois connus par défaut). Avec « lait » seul : colonnes sans euro. */
function actionMca_(ctx, p) {
  var u = ctx.u;
  if (!peut_(u, "mca") && !peut_(u, "lait")) exige_(u, "mca");
  var t = lire_(ctx, "MCA_mois");
  var L = t.lignes.filter(function (r) { return /^\d{4}-\d{2}$/.test(r.mois || ""); });
  if (p.site) L = L.filter(function (r) { return egalTexte_(r.site, p.site); });
  var mois = uniques_(L.map(function (r) { return r.mois; })).sort();
  var dernier = mois.length ? mois[mois.length - 1] : null;
  var depuis = p.depuis ? verifMois_(p.depuis, "depuis") : (dernier ? moisMoins_(dernier, 11) : null);
  var lignes = L.filter(function (r) { return !depuis || r.mois >= depuis; })
    .sort(function (a, b) { return cmp_(a.mois, b.mois) || cmp_(a.site, b.site); });
  var seulLait = !peut_(u, "mca");
  if (seulLait) lignes = lignes.map(function (r) { return garde_(r, PK_LAIT_COLONNES); });
  var sites = uniques_(lignes.map(function (r) { return r.site; })).sort(function (a, b) { return (a === "Ferme" ? -1 : 0) - (b === "Ferme" ? -1 : 0); });
  return { depuis: depuis, dernier_mois: dernier, seulement_lait: seulLait, site_defaut: "Ferme",   // K2 : toute la ferme par défaut
           sites: sites,
           lignes: lignes, nb_lignes: lignes.length, absent: t.absent };
}

/* Coût par lot : le jour demandé (aujourd'hui par défaut), sinon le dernier jour connu avant. */
function actionCoutLot_(ctx, p) {
  exige_(ctx.u, "rations");
  var t = lire_(ctx, "Cout_lot_jour");
  var jour = p.date ? verifDate_(p.date, "date") : aujourdhui_();
  var L = t.lignes.filter(function (r) { return /^\d{4}-\d{2}-\d{2}/.test(r.date || ""); });
  var avant = uniques_(L.map(function (r) { return r.date.slice(0, 10); }).filter(function (d) { return d <= jour; })).sort();
  var date = avant.length ? avant[avant.length - 1] : null;
  var lignes = date ? L.filter(function (r) { return r.date.slice(0, 10) === date; }) : [];
  lignes.sort(function (a, b) { return cmp_(a.site, b.site) || cmp_(a.lot, b.lot); });
  return { demande: jour, date: date, du_jour: date === jour, lignes: lignes, nb_lignes: lignes.length, absent: t.absent };
}

/* Coût des propositions des nutritionnistes : une (id) ou les 30 plus récentes. */
function actionCoutPropositions_(ctx, p) {
  exige_(ctx.u, "rations");
  var t = lire_(ctx, "Cout_propositions");
  var id = String(p.id || p.id_proposition || "").trim();
  var L = t.lignes.filter(function (r) { return r.id_proposition; });
  if (id) {
    if (!/^[A-Za-z0-9_.-]{1,40}$/.test(id)) throw erreur_("parametre", "id de proposition invalide.");
    L = L.filter(function (r) { return String(r.id_proposition) === id; });
  } else {
    L = L.sort(function (a, b) { return cmp_(b.id_proposition, a.id_proposition); }).slice(0, 30);
  }
  return { id: id || null, lignes: L, nb_lignes: L.length, absent: t.absent };
}

/* Prix des aliments : dernier prix de chaque code, ou l'historique d'un code (24 mois). */
function actionPrix_(ctx, p) {
  exige_(ctx.u, "prix");
  var t = lire_(ctx, "Prix_aliments");
  var code = String(p.code_ferme || "").trim().toUpperCase();
  var L = t.lignes.filter(function (r) { return r.code_ferme && /^\d{4}-\d{2}$/.test(r.mois || ""); });
  var lignes;
  if (code) {
    lignes = L.filter(function (r) { return String(r.code_ferme).toUpperCase() === code; })
      .sort(function (a, b) { return cmp_(b.mois, a.mois); }).slice(0, 24);
  } else {
    var der = {};
    L.forEach(function (r) { var c = String(r.code_ferme).toUpperCase(); if (!der[c] || r.mois >= der[c].mois) der[c] = r; });
    lignes = Object.keys(der).sort().map(function (c) { return der[c]; });
  }
  return { code_ferme: code || null, lignes: lignes, nb_lignes: lignes.length, absent: t.absent };
}

/* v0.5 : prix des produits de la pharmacie (onglet « Prix_pharmacie » : produit | unite | prix_eur_ht_unite | date | fournisseur | source),
   dernier prix de chaque produit. Kevin seul (jamais le jeton « ferme », jamais un nutritionniste) : le téléphone de Kevin calcule
   les coûts et ne les garde pas. */
function actionPharmaciePrix_(ctx, p) {
  if (ctx.u.role !== "kevin") throw erreur_("droit", "Réservé à Kevin.");
  var t = lire_(ctx, "Prix_pharmacie");
  var der = {};
  t.lignes.forEach(function (r) {
    if (!r.produit) return;
    var k = norm_(r.produit);
    if (!der[k] || cmp_(r.date, der[k].date) >= 0) der[k] = r;
  });
  var lignes = Object.keys(der).sort().map(function (k) {
    var r = der[k];
    return { produit: r.produit, unite: r.unite || "", prix_eur_ht_unite: r.prix_eur_ht_unite, date: r.date || "",
      fournisseur: r.fournisseur || "", source: r.source || "" };
  });
  return { lignes: lignes, nb_lignes: lignes.length, absent: t.absent };
}

/* K1 : rations distribuées (onglet « Rations », sans prix) : le jour demandé, sinon le dernier jour connu.
   Colonnes attendues : date, code_lot (ou lot), code_ferme, aliment, kg_brut_animal_j, kg_ms_animal_j, ms_pct (+ libres, sans euro). */
function actionRations_(ctx, p) {
  exige_(ctx.u, "rations");
  var t = lire_(ctx, "Rations");
  var jour = p.date ? verifDate_(p.date, "date") : aujourdhui_();
  var L = t.lignes.filter(function (r) { return /^\d{4}-\d{2}-\d{2}/.test(r.date || ""); });
  var avant = uniques_(L.map(function (r) { return r.date.slice(0, 10); }).filter(function (d) { return d <= jour; })).sort();
  var date = avant.length ? avant[avant.length - 1] : null;
  var lignes = (date ? L.filter(function (r) { return r.date.slice(0, 10) === date; }) : []).map(function (r) {
    var o = {}; Object.keys(r).forEach(function (k) { if (!PK_ARGENT_CLE.test(k)) o[k] = r[k]; }); return o;   // jamais de prix, même pour Kevin ici
  });
  lignes.sort(function (a, b) { return cmp_(a.lot || a.code_lot, b.lot || b.code_lot) || cmp_(a.code_ferme, b.code_ferme); });
  return { demande: jour, date: date, lignes: lignes, nb_lignes: lignes.length, absent: t.absent };
}

/* Analyses (fourrages) : onglet « Analyses » s'il existe, 50 lignes les plus récentes. */
function actionAnalyses_(ctx) {
  exige_(ctx.u, "analyses");
  var t = lire_(ctx, "Analyses");
  var lignes = t.lignes.slice().sort(function (a, b) { return cmp_(b.date || "", a.date || ""); }).slice(0, 50);
  return { lignes: lignes, nb_lignes: lignes.length, absent: t.absent };
}

/* K3 : alertes (Kevin) des 30 derniers jours (ou « jours » / « alertes_jours » de 1 à 365), 100 au plus. Une alerte sans date n'est pas montrée. */
function actionAlertes_(ctx, p) {
  var t = lire_(ctx, "Alertes");
  var n = Math.round(Number(p.alertes_jours || p.jours) || 30);
  if (!(n >= 1 && n <= 365)) n = 30;
  var depuis = p.depuis ? verifDate_(p.depuis, "depuis") : Utilities.formatDate(new Date(Date.now() - n * 864e5), PK_TZ, "yyyy-MM-dd");
  var lignes = t.lignes.filter(function (r) { return r.texte && /^\d{4}-\d{2}-\d{2}/.test(String(r.date || "")) && String(r.date).slice(0, 10) >= depuis; })
    .sort(function (a, b) { return cmp_(b.date || "", a.date || ""); }).slice(0, 100);
  return { depuis: depuis, jours: p.depuis ? null : n, lignes: lignes, nb_lignes: lignes.length, absent: t.absent };
}

/* =====================================================================
   GNR (G4) : réceptions de gasoil, saisies par Claude Arvorik depuis les factures myKinexo
   ===================================================================== */
function saisies_() {
  var props = proprietes_(), id = String(props.getProperty("SAISIES_ID") || "").trim();
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { /* supprimé : on le recherche */ } }
  var dossier = dossier_(), it = dossier.getFilesByName(PK_NOM_SAISIES);
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed && f.isTrashed()) continue;
    props.setProperty("SAISIES_ID", f.getId());
    return SpreadsheetApp.openById(f.getId());
  }
  var ss = SpreadsheetApp.create(PK_NOM_SAISIES);
  DriveApp.getFileById(ss.getId()).moveTo(dossier);
  if (ss.setSpreadsheetTimeZone) ss.setSpreadsheetTimeZone(PK_TZ);
  var sh = ss.getSheets()[0];
  sh.setName("Gnr_receptions");
  sh.getRange(1, 1, 1, PK_GNR_ENTETES.length).setValues([PK_GNR_ENTETES]).setFontWeight("bold");
  sh.setFrozenRows(1);
  props.setProperty("SAISIES_ID", ss.getId());
  return ss;
}
function lireGnr_() {
  var sh = saisies_().getSheetByName("Gnr_receptions");
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), idx = indexSimple_(v[0]), out = [];
  for (var r = 1; r < v.length; r++) {
    if (v[r].every(function (c) { return c === "" || c === null; })) continue;
    var o = {};
    PK_GNR_ENTETES.forEach(function (k) { o[k] = idx[k] === undefined ? null : valeur_(k, v[r][idx[k]]); });
    out.push(o);
  }
  return out;
}
/* Lecture : Kevin et Claude Arvorik voient tout (avec le prix) ; la base ferme seulement les litres. */
function actionGnrReceptions_(ctx, p) {
  var L = lireGnr_().sort(function (a, b) { return cmp_(a.date, b.date); });
  if (ctx.u.role === "ferme") L = L.map(function (r) { return garde_(r, PK_GNR_FERME); });
  return { lignes: L, nb_lignes: L.length };
}
/* Écriture (Claude Arvorik ou Kevin) : une réception = une ligne. Même id, ou même date + n° de bon + n° de facture : mise à jour. */
function actionGnrReceptionAjouter_(ctx, p) {
  var date = verifDate_(p.date, "date");
  var produit = /^adblue$/i.test(String(p.produit || "")) ? "AdBlue" : "GNR";
  var litres = nombreOuNull_(p.litres_livres);
  if (litres !== null && !(litres > 0 && litres <= 30000)) throw erreur_("parametre", "litres_livres : entre 1 et 30 000.");
  var prix = nombreOuNull_(p.prix_eur_1000l_ht), montant = nombreOuNull_(p.montant_eur_ht);
  if (prix !== null && !(prix > 0 && prix < 10000)) throw erreur_("parametre", "prix_eur_1000l_ht : prix hors taxe pour 1 000 L.");
  if (montant !== null && !(montant >= 0 && montant < 1000000)) throw erreur_("parametre", "montant_eur_ht impossible.");
  var ligne = {
    id: sur_(String(p.id || "").slice(0, 40)) || ("R-" + date + "-" + (String(p.numero_bon || p.numero_facture || "") || Utilities.getUuid().slice(0, 8))),
    date: date, produit: produit, fournisseur: sur_(String(p.fournisseur || "").slice(0, 80)), numero_bon: sur_(String(p.numero_bon || "").slice(0, 40)),
    numero_facture: sur_(String(p.numero_facture || "").slice(0, 40)), litres_livres: litres === null ? "" : litres,
    prix_eur_1000l_ht: prix === null ? "" : prix, montant_eur_ht: montant === null ? "" : montant,
    source: sur_(String(p.source || "facture myKinexo").slice(0, 80)), saisi_par: ctx.u.prenom, date_maj: maintenant_(),
    statut: litres === null || prix === null ? "à compléter" : "ok", remarque: sur_(String(p.remarque || "").slice(0, 300))
  };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw erreur_("occupe", "Une saisie est en cours, réessaie.");
  try {
    var sh = saisies_().getSheetByName("Gnr_receptions") || saisies_().insertSheet("Gnr_receptions");
    if (sh.getLastRow() < 1) sh.getRange(1, 1, 1, PK_GNR_ENTETES.length).setValues([PK_GNR_ENTETES]);
    var v = sh.getDataRange().getValues(), idx = indexSimple_(v[0]), rang = -1;
    for (var r = 1; r < v.length; r++) {
      var memeId = String(v[r][idx.id]) === ligne.id;
      var memeBon = ligne.numero_bon && date_(v[r][idx.date]).slice(0, 10) === date && String(v[r][idx.numero_bon]) === ligne.numero_bon && String(v[r][idx.numero_facture] || "") === ligne.numero_facture;
      if (memeId || memeBon) {   // mise à jour : une case laissée vide garde l'ancienne valeur
        rang = r + 1; ligne.id = String(v[r][idx.id]);
        PK_GNR_ENTETES.forEach(function (k) { if ((ligne[k] === "" || ligne[k] === null) && idx[k] !== undefined && v[r][idx[k]] !== "") ligne[k] = v[r][idx[k]]; });
        ligne.statut = ligne.litres_livres === "" || ligne.prix_eur_1000l_ht === "" ? "à compléter" : "ok";
        break;
      }
    }
    var valeurs = PK_GNR_ENTETES.map(function (k) { return ligne[k]; });
    if (rang > 0) sh.getRange(rang, 1, 1, valeurs.length).setValues([valeurs]);
    else sh.appendRow(valeurs);
  } finally { lock.releaseLock(); }
  return { reception: ligne, mise_a_jour: rang > 0, nb_lignes: 1 };
}
function indexSimple_(entetes) { var i = {}; entetes.forEach(function (h, n) { i[String(h).trim()] = n; }); return i; }
function nombreOuNull_(v) {
  if (v === null || v === undefined || v === "") return null;
  var n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return isFinite(n) ? n : null;
}

/* Choix des traitements : SEULEMENT valide_veto = oui, SEULEMENT les 7 colonnes sans montant.
   Kevin peut demander tous=oui pour voir aussi les lignes non validées. */
function actionChoixTraitements_(ctx, p) {
  var t = lire_(ctx, "Choix_traitements");
  var tous = ctx.u.role === "kevin" && vrai_(p.tous);
  var lignes = t.lignes.filter(function (r) { return r.protocole && (tous || vrai_(r.valide_veto)); }).map(function (r) {
    var o = {};
    PK_CHOIX_COLONNES.forEach(function (k) { o[k] = r[k] === undefined ? null : r[k]; });
    o.valide_veto = vrai_(o.valide_veto) ? "oui" : "non";
    ["protocole", "etape", "produit_retenu", "produit_secours", "raison_sans_montant"].forEach(function (k) {
      if (o[k] !== null && PK_MONTANT.test(String(o[k]))) o[k] = "(texte retiré : il contenait un montant)";
    });
    return o;
  }).sort(function (a, b) { return cmp_(a.protocole, b.protocole) || cmp_(String(a.etape), String(b.etape)); });
  return { lignes: lignes, nb_lignes: lignes.length, absent: t.absent, filtre: tous ? "tous" : "valide_veto = oui" };
}

/* Journal (Kevin) : les n dernières lignes et le compte par personne sur 30 jours. */
function actionJournal_(ctx, p) {
  var L = lireJournal_(500);
  if (p.qui) L = L.filter(function (r) { return egalTexte_(r.qui, p.qui); });
  var limite = Utilities.formatDate(new Date(Date.now() - 30 * 864e5), PK_TZ, "yyyy-MM-dd");
  var par = {};
  L.forEach(function (r) {
    if (String(r.date_heure).slice(0, 10) < limite || r.qui === "inconnu") return;
    var k = r.qui + "|" + r.role;
    if (!par[k]) par[k] = { qui: r.qui, role: r.role, consultations: 0, refus: 0, derniere: r.date_heure };
    par[k].consultations++;
    if (/^refus/.test(r.resultat)) par[k].refus++;
  });
  var n = Math.min(Number(p.n) || 100, 200);
  var lignes = L.slice(0, n);
  return { lignes: lignes, par_personne: Object.keys(par).map(function (k) { return par[k]; }), nb_lignes: lignes.length };
}

/* Mon journal : chacun voit ses propres consultations (qui, quoi, heure exacte). */
function actionMonJournal_(ctx, p) {
  var u = ctx.u;
  var n = Math.min(Number(p.n) || 30, 100);
  var lignes = lireJournal_(500).filter(function (r) { return r.qui === u.prenom && r.role === u.role; }).slice(0, n);
  return { lignes: lignes, nb_lignes: lignes.length };
}

function lireJournal_(max) {
  var sh = acces_().getSheetByName(PK_ONGLET_JOURNAL);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, max);
  var v = sh.getRange(sh.getLastRow() - n + 1, 1, n, PK_JOURNAL_ENTETES.length).getValues();
  return v.map(function (r) {
    var o = {};
    PK_JOURNAL_ENTETES.forEach(function (k, i) { o[k] = k === "date_heure" ? date_(r[i]) : (k === "nb_lignes" ? Number(r[i]) || 0 : String(r[i] === null || r[i] === undefined ? "" : r[i])); });
    return o;
  }).reverse();
}

/* =====================================================================
   Lecture d'un onglet du Sheet de chiffres (le plus récent)
   ===================================================================== */
function lire_(ctx, nom) {
  var d = donnees_(ctx);
  if (d.lus[nom]) return d.lus[nom];
  var res = { lignes: [], absent: false };
  var sh = d.ss.getSheetByName(nom);
  if (!sh) { res.absent = true; return (d.lus[nom] = res); }
  var v = sh.getDataRange().getValues();
  if (v.length < 2) return (d.lus[nom] = res);
  var entetes = v[0].map(function (h) { var k = norm_(h); return PK_ALIAS[k] || k; });
  for (var r = 1; r < v.length; r++) {
    var row = v[r];
    if (row.every(function (c) { return c === "" || c === null; })) continue;
    var o = {};
    entetes.forEach(function (k, i) { if (k && o[k] === undefined) o[k] = valeur_(k, row[i]); });
    res.lignes.push(o);
  }
  return (d.lus[nom] = res);
}

function index_(entetes) {
  var idx = {};
  entetes.forEach(function (h, i) { var k = norm_(h); k = PK_ALIAS[k] || k; if (k && idx[k] === undefined) idx[k] = i; });
  return idx;
}
/* « MCA réelle (€/1000 L) » → « mca_reelle_eur_1000_l » ; « mca_reelle_eur_1000L » → « mca_reelle_eur_1000l » */
function norm_(h) {
  return String(h === null || h === undefined ? "" : h).trim().toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/€/g, "eur").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
function valeur_(k, v) {
  if (v === "" || v === null || v === undefined) return null;
  if (k === "mois") return mois_(v);
  if (v instanceof Date) return date_(v);
  if (typeof v === "number") return isFinite(v) ? Math.round(v * 10000) / 10000 : null;
  if (typeof v === "boolean") return v;
  return String(v).trim();
}
function garde_(o, cles) { var r = {}; cles.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; }); return r; }

/* =====================================================================
   Journal : chaque appel (qui, quoi, heure exacte de Paris). Le jeton n'est JAMAIS noté.
   ===================================================================== */
function journal_(ctx, action, p, nb, resultat) {
  try {
    if (!ctx.u) {   // limite les refus notés (essais au hasard)
      var props = proprietes_(), cle = "refus_" + Math.floor(Date.now() / 6e5);
      var n = Number(props.getProperty(cle) || 0) + 1;
      props.setProperty(cle, String(n));
      if (n > PK_REFUS_MAX) return;
    }
    var sh = acces_().getSheetByName(PK_ONGLET_JOURNAL);
    if (!sh) { sh = acces_().insertSheet(PK_ONGLET_JOURNAL); sh.appendRow(PK_JOURNAL_ENTETES); }
    sh.appendRow([
      maintenant_(), sur_(ctx.u ? ctx.u.prenom : "inconnu"), ctx.u ? ctx.u.role : "", sur_(action),
      sur_(filtre_(p)), nb || 0, sur_(resultat), sur_(ctx.donnees ? ctx.donnees.nom : "")
    ]);
  } catch (e) { /* le journal ne bloque jamais la réponse */ }
}
function filtre_(p) {
  var morceaux = [];
  Object.keys(p || {}).sort().forEach(function (k) {
    if (k === "jeton" || k === "action" || k === "_") return;
    morceaux.push(k + "=" + String(p[k]).slice(0, 40));
  });
  return morceaux.join("; ").slice(0, 200);
}
function sur_(s) {   // pas de formule injectée dans une cellule
  s = String(s === null || s === undefined ? "" : s).slice(0, 300);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/* =====================================================================
   À lancer par Kevin dans l'éditeur (bouton Exécuter)
   ===================================================================== */

/* 1. installer : trouve le dossier, crée le Sheet « Accès et journal », donne les jetons manquants. */
function installer() {
  var props = proprietes_();
  var msg = [];
  if (!props.getProperty("DOSSIER_ID")) {
    var dossiers = {}, it = DriveApp.searchFiles("title contains 'Partie Kevin' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false");
    while (it.hasNext()) {
      var f = it.next();
      if (!PK_MOTIF.test(f.getName())) continue;
      var parents = f.getParents();
      while (parents.hasNext()) { var d = parents.next(); dossiers[d.getId()] = d.getName(); }
    }
    var ids = Object.keys(dossiers);
    if (ids.length !== 1) {
      dire_(ids.length ? "Plusieurs dossiers contiennent un Sheet « Partie Kevin » : " + ids.map(function (i) { return dossiers[i]; }).join(", ")
        + ". Écris l'identifiant du bon dossier dans Paramètres du projet › Propriétés du script › DOSSIER_ID, puis relance."
        : "Aucun Sheet « AAAA-MM-JJ – Partie Kevin – vN » trouvé. Écris DOSSIER_ID à la main (voir le guide), puis relance.");
      return;
    }
    props.setProperty("DOSSIER_ID", ids[0]);
    msg.push("Dossier trouvé : « " + dossiers[ids[0]] + " ».");
  }
  var acces = acces_();
  msg.push("Sheet des accès : « " + acces.getName() + " ».");
  msg.push(genererJetons_());
  var choix = choisirPlusRecent_(listeSheets_(dossier_()));
  msg.push(choix ? "Chiffres lus dans : « " + choix.nom + " »." : "Attention : aucun Sheet de chiffres trouvé dans le dossier.");
  msg.push("Étape suivante : Déployer › Nouveau déploiement › Application Web.");
  dire_(msg.join("\n"));
}

/* 2. genererJetons : un jeton pour chaque ligne qui a un prénom et pas de jeton. */
function genererJetons() { dire_(genererJetons_()); }
function genererJetons_() {
  var sh = acces_().getSheetByName(PK_ONGLET_ACCES);
  var v = sh.getDataRange().getValues(), idx = index_(v[0]), n = 0;
  var existants = v.slice(1).map(function (r) { return String(r[idx.jeton] || ""); });
  for (var r = 1; r < v.length; r++) {
    if (String(v[r][idx.prenom] || "").trim() && !String(v[r][idx.jeton] || "").trim()) {
      var j; do { j = nouveauJeton_(); } while (existants.indexOf(j) >= 0);
      existants.push(j);
      sh.getRange(r + 1, idx.jeton + 1).setNumberFormat("@").setValue(j);
      n++;
    }
  }
  return n + " jeton(s) créé(s) dans l'onglet Acces. Pour couper un accès : actif = non. Pour changer un jeton : efface-le et relance genererJetons.";
}

/* 2 bis. creerCles (K4) : crée les clés manquantes dans les PROPRIÉTÉS DU SCRIPT (PK_CLE_KEVIN, PK_CLE_CLAUDE, PK_CLE_FERME).
   Chaque clé est affichée UNE fois dans le journal d'exécution : Kevin la copie là où elle sert
   (PK_CLE_FERME → propriété PK_JETON_FERME du script de la base ; PK_CLE_CLAUDE → Claude Arvorik), puis efface le journal. */
function creerCles() {
  var props = proprietes_(), msg = [];
  Object.keys(PK_CLES_PROPRIETES).forEach(function (nom) {
    if (String(props.getProperty(nom) || "").trim()) { msg.push(nom + " : existe déjà (rien changé)."); return; }
    var c = nouveauJeton_();
    props.setProperty(nom, c);
    msg.push(nom + " (" + PK_CLES_PROPRIETES[nom].prenom + ") : " + c);
  });
  return dire_(msg.join("\n"));
}

/* 3. tester : un appel « resume » avec le jeton de Kevin, sans afficher de chiffre. */
function tester() {
  var sh = acces_().getSheetByName(PK_ONGLET_ACCES);
  var v = sh.getDataRange().getValues(), idx = index_(v[0]), jeton = "";
  for (var r = 1; r < v.length; r++) if (norm_(v[r][idx.role]) === "kevin" && v[r][idx.jeton]) { jeton = String(v[r][idx.jeton]); break; }
  if (!jeton) jeton = String(proprietes_().getProperty("PK_CLE_KEVIN") || "");
  if (!jeton) { dire_("Pas de jeton pour Kevin : lance « installer »."); return; }
  var j = JSON.parse(repondre_({ action: "resume", jeton: jeton, test: "oui" }).getContent());
  if (!j.ok) { dire_("Échec : " + j.erreur); return; }
  dire_("API OK (version " + j.version + "). Sheet lu : « " + j.sheet_lu + " ». "
    + "MCA : " + (j.mca ? j.mca.nb_lignes + " ligne(s)" : "—") + ". Coût par lot : " + (j.cout_lot ? j.cout_lot.nb_lignes + " ligne(s)" : "—")
    + ". Propositions : " + (j.propositions ? j.propositions.nb_lignes : 0) + ". Alertes : " + (j.alertes ? j.alertes.nb_lignes : 0) + ".");
}

/* =====================================================================
   Outils
   ===================================================================== */
function nouveauJeton_() {
  var brut = Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random();
  var b = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, brut, Utilities.Charset.UTF_8));
  return "pk" + b.replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
}
function egalSur_(a, b) {   // comparaison en temps constant
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function vrai_(v) { return v === true || /^(oui|o|x|1|vrai|true|yes)$/i.test(String(v === null || v === undefined ? "" : v).trim()); }
function egalTexte_(a, b) { return norm_(a) === norm_(b); }
function uniques_(t) { var vu = {}, out = []; t.forEach(function (x) { if (x !== null && x !== undefined && x !== "" && !vu[x]) { vu[x] = 1; out.push(x); } }); return out; }
function cmp_(a, b) { a = a === null || a === undefined ? "" : String(a); b = b === null || b === undefined ? "" : String(b); return a < b ? -1 : a > b ? 1 : 0; }
function maintenant_() { return Utilities.formatDate(new Date(), PK_TZ, "yyyy-MM-dd HH:mm:ss"); }
function aujourdhui_() { return Utilities.formatDate(new Date(), PK_TZ, "yyyy-MM-dd"); }
function mois_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, PK_TZ, "yyyy-MM");
  var s = String(v).trim(), m;
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})(?:[-\/.]\d{1,2})?/))) return m[1] + "-" + ("0" + m[2]).slice(-2);
  if ((m = s.match(/^(\d{1,2})[-\/.](\d{4})$/))) return m[2] + "-" + ("0" + m[1]).slice(-2);
  return s;
}
function date_(v) {
  if (v === "" || v === null || v === undefined) return "";
  if (v instanceof Date) {
    var h = Utilities.formatDate(v, PK_TZ, "HH:mm:ss");
    return Utilities.formatDate(v, PK_TZ, h === "00:00:00" ? "yyyy-MM-dd" : "yyyy-MM-dd HH:mm:ss");
  }
  var s = String(v).trim(), m;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  return s;
}
function moisMoins_(m, n) {
  var a = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7)) - 1 - n;
  a += Math.floor(mm / 12); mm = ((mm % 12) + 12) % 12;
  return a + "-" + ("0" + (mm + 1)).slice(-2);
}
function verifMois_(s, nom) {
  s = String(s).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw erreur_("parametre", nom + " : un mois au format AAAA-MM.");
  return s;
}
function verifDate_(s, nom) {
  s = String(s).trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)) throw erreur_("parametre", nom + " : une date au format AAAA-MM-JJ.");
  return s;
}
function erreur_(code, msg) { var e = new Error(msg); e.code = code; return e; }
function dire_(msg) { Logger.log(msg); return msg; }
