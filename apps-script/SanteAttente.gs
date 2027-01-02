/* =====================================================================
   APPLI-18 (H-3, tâche 24) – ATTENDRE : la vache mise en attente revient toute seule le bon jour, avec le geste à faire.
   À coller comme fichier « SanteAttente » dans le script de la BASE. Onglet « Sante_attentes », créé au 1er usage.
   Une ligne par changement ; la DERNIÈRE ligne d'un même Id fait foi. On n'efface rien.
   Aucune dose écrite ici : la quantité de propylène est comparée à la carte C-03 du paquet santé.
   ===================================================================== */
var ATTENTE_ONGLET = "Sante_attentes";
var ATTENTE_ENTETES = ["Id", "Horodatage", "Fait le", "Par", "Animal", "Catégorie", "Pourquoi", "Revoir le", "Geste", "Test", "Signes", "Case",
  "Id diagnostic", "Produit (id)", "Produit", "Quantité", "Unité", "Voie", "Statut", "Valeur", "Texte"];
var ATTENTE_TESTS = ["bhb", "cmt", "temperature"];
var ATTENTE_JOURS_MAX = 30;
var ATTENTE_HEURE_MATIN = "06:00";

function santeAttenteMaintenant_() { return typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date(); }
/* case d'une feuille → texte, sans l'apostrophe ni la marque d'un texte reçu */
function santeAttenteTexte_(x) { return String(x === null || x === undefined ? "" : x).replace(/\u2060/g, "").replace(/^'/, ""); }
/* Date, nombre (ms), « AAAA-MM-JJ[THH:mm] » (heure du lieu ; sans heure : « heure » ou midi) ou ISO avec fuseau → Date, sinon null */
function santeAttenteDate_(x, heure) {
  if (x === null || x === undefined || x === "") return null;
  if (typeof x === "number" || typeof x.getTime === "function") { var n = new Date(typeof x === "number" ? x : x.getTime()); return isNaN(n.getTime()) ? null : n; }
  var s = santeAttenteTexte_(x).trim(), m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/.exec(s);
  if (m) {
    var h = m[4] === undefined ? String(heure || "12:00").split(":") : [m[4], m[5]];
    return new Date(+m[1], +m[2] - 1, +m[3], +h[0], +h[1]);
  }
  var d = new Date(s); return isNaN(d.getTime()) ? null : d;
}
function santeAttenteIso_(d) {
  var p = function (n) { return (n < 10 ? "0" : "") + n; };
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
}
function santeAttenteJour_(d) { return santeAttenteIso_(d).slice(0, 10); }
function santeAttenteDemain_(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 6, 0); return x; }
function santeAttenteAnimal_(a) {
  var s = santeAttenteTexte_(a).trim();
  return typeof santeNumAnimal_ === "function" ? santeNumAnimal_(s) || s : s;
}
function santeAttenteLignes_(nom, nc, max) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, max);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, nc).getValues();
}

/* toutes les attentes, dans leur dernier état : [{id, …, ligne (brute, pour la recopier)}] */
function santeAttentesLire_() {
  var par = {}, ordre = [];
  santeAttenteLignes_(ATTENTE_ONGLET, ATTENTE_ENTETES.length, 2000).forEach(function (r) {
    var id = santeAttenteTexte_(r[0]); if (!id) return;
    if (!par[id]) ordre.push(id);
    par[id] = r;
  });
  return ordre.map(function (id) {
    var r = par[id], t = santeAttenteTexte_, fait = santeAttenteDate_(r[2]), revoir = santeAttenteDate_(r[7], ATTENTE_HEURE_MATIN);
    return { id: id, ligne: r, par: t(r[3]), animal: t(r[4]), categorie: t(r[5]), pourquoi: t(r[6]), revoir: revoir, fait: fait,
      geste: t(r[8]), test: t(r[9]), signes: t(r[10]), "case": t(r[11]), diagnostic: t(r[12]), produit_id: t(r[13]), produit: t(r[14]),
      statut: t(r[18]), valeur: t(r[19]), texte: t(r[20]) };
  });
}
function santeAttentePublique_(x) {
  return { id: x.id, animal: x.animal, categorie: x.categorie, pourquoi: x.pourquoi, revoir_le: x.revoir ? santeAttenteIso_(x.revoir) : "",
    geste: x.geste, test: x.test, signes: x.signes, par: x.par, fait_le: x.fait ? santeAttenteIso_(x.fait) : "", statut: x.statut, propylene_fait: !!(x.produit || x.produit_id) };
}
/* ce qui est arrivé à chaque animal après une mise en attente : soin, appel, diagnostic fini, autre attente */
function santeAttenteSuites_(attentes) {
  var out = {}, t = santeAttenteTexte_;
  var aj = function (animal, quand, diag) {
    var k = santeAttenteAnimal_(animal), d = santeAttenteDate_(quand);
    if (k && d) (out[k] = out[k] || []).push({ quand: d.getTime(), diag: diag || "" });
  };
  var annule = /annul|arrêt|arret/i;
  santeAttenteLignes_("Sante6_soins", 10, 800).forEach(function (r) { if (!annule.test(t(r[9]))) aj(r[3], r[1], t(r[6])); });
  santeAttenteLignes_("Sante_soins", 5, 600).forEach(function (r) { aj(r[4], r[1], ""); });
  santeAttenteLignes_("Sante_appels", 5, 800).forEach(function (r) { aj(r[4], r[2] || r[1], ""); });
  santeAttenteLignes_("Sante6_traces", 7, 1200).forEach(function (r) { if (t(r[6]) === "fini") aj(r[3], r[0], t(r[1])); });
  attentes.forEach(function (x) { aj(x.animal, x.fait, ""); });
  return out;
}
/* close toute seule ? Le test BHB ou CMT reste dû tant qu'il n'est pas fait. Le diagnostic qui a conclu « attendre » ne compte pas. */
function santeAttenteClose_(x, suites) {
  if (x.test === "bhb" || x.test === "cmt" || !x.fait) return false;
  var apres = x.fait.getTime() + 60000;
  return (suites[santeAttenteAnimal_(x.animal)] || []).some(function (s) { return s.quand > apres && !(x.diagnostic && s.diag === x.diagnostic); });
}
/* les attentes encore ouvertes ; un même test demandé deux fois pour un animal : le plus récent seulement */
function santeAttentesOuvertes_() {
  var toutes = santeAttentesLire_(), suites = santeAttenteSuites_(toutes), vu = {};
  return toutes.filter(function (x) { return x.statut === "prévue"; }).reverse().filter(function (x) {
    if (santeAttenteClose_(x, suites)) return false;
    if (x.test !== "bhb" && x.test !== "cmt") return true;
    var k = santeAttenteAnimal_(x.animal) + "|" + x.test;
    if (vu[k]) return false;
    vu[k] = 1; return true;
  }).reverse();
}
/* due : un jour passé ; le jour même, dès le matin si elle a été écrite avant ce jour, sinon à l'heure dite */
function santeAttenteDue_(x, maintenant) {
  if (!x.revoir) return true;
  var j = santeAttenteJour_(x.revoir), auj = santeAttenteJour_(maintenant);
  if (j !== auj) return j < auj;
  return !x.fait || santeAttenteJour_(x.fait) < auj || x.revoir.getTime() <= maintenant.getTime();
}
function santeAttentesDues_() {
  var m = santeAttenteMaintenant_();
  return santeAttentesOuvertes_().filter(function (x) { return santeAttenteDue_(x, m); }).map(santeAttentePublique_);
}
function santeAttentesJour_() {
  var auj = santeAttenteJour_(santeAttenteMaintenant_());
  return santeAttentesLire_().filter(function (x) { return x.fait && santeAttenteJour_(x.fait) === auj; }).map(santeAttentePublique_);
}
function mod_sante_attentes_(u, p) {
  var m = santeAttenteMaintenant_(), k = p && p.animal ? santeAttenteAnimal_(p.animal) : "", dues = [], prevues = [];
  santeAttentesOuvertes_().forEach(function (x) {
    if (k && santeAttenteAnimal_(x.animal) !== k) return;
    (santeAttenteDue_(x, m) ? dues : prevues).push(santeAttentePublique_(x));
  });
  return { dues: dues, prevues: prevues };
}

/* la quantité donnée est-elle exactement une dose fixe d'une ligne C-03 du même produit ? Dans le doute : non. */
function santeAttenteQuantiteOk_(pr) {
  try {
    var P = sante6PaquetPrepare_(), c = P.cartes["C-03"], qte = Number(String(pr.quantite === undefined || pr.quantite === null ? "" : pr.quantite).replace(",", "."));
    var n = function (x) { return santeAttenteTexte_(x).toLowerCase().replace(/\s+/g, ""); }, id = santeAttenteTexte_(pr.produit), nom = n(pr.produit_nom);
    if (!(qte > 0)) return false;
    return (c.lignes || []).some(function (l) {
      var meme = id ? l.produit === id : !!nom && n(l.produit_nom) === nom;
      return meme && l.dose_fixe !== null && l.dose_fixe !== undefined && Number(l.dose_fixe) === qte && n(l.unite) === n(pr.unite);
    });
  } catch (e) { return false; }
}

function mod_sante_attendre_(u, p) {
  p = p || {};
  var id = String(p.id || p._id || "").slice(0, 60), animal = santeAttenteTexte_(p.animal).trim().slice(0, 20);
  if (!animal) throw new Error("Numéro de l'animal manquant.");
  if (!id) id = "AT" + santeAttenteMaintenant_().getTime().toString(36);
  var deja = santeAttentesLire_().some(function (x) { return x.id === santeAttenteTexte_(id); });
  if (deja) return { enregistre: true, deja: true, id: id };
  var maintenant = santeAttenteMaintenant_();
  var fait = santeAttenteDate_(typeof p._cree === "number" && p._cree > 0 ? p._cree : null);
  if (!fait || fait.getTime() > maintenant.getTime() + 300000) fait = maintenant;
  /* entre le moment du geste (un téléphone sans réseau envoie plus tard) et + 30 jours ; sinon le lendemain matin */
  var revoir = santeAttenteDate_(p.revoir_le, ATTENTE_HEURE_MATIN);
  if (!revoir || revoir.getTime() < fait.getTime() || revoir.getTime() > fait.getTime() + ATTENTE_JOURS_MAX * 864e5) revoir = santeAttenteDemain_(fait);
  var test = String(p.test || "").toLowerCase(); if (ATTENTE_TESTS.indexOf(test) < 0) test = "";
  var cat = ["vache", "genisse", "génisse", "veau"].indexOf(String(p.categorie || "")) >= 0 ? String(p.categorie) : "vache";
  var signes = (Array.isArray(p.signes) ? p.signes : [p.signes || ""]).map(String).filter(String).join(" ; ").slice(0, 500);
  var pr = p.propylene && typeof p.propylene === "object" ? p.propylene : null;
  var ok = pr ? santeAttenteQuantiteOk_(pr) : true;
  var court = function (x, n) { return String(x === null || x === undefined ? "" : x).slice(0, n); };
  santeOnglet_(ATTENTE_ONGLET, ATTENTE_ENTETES).appendRow([id, maintenant, fait, u.prenom, "'" + animal, cat, court(p.pourquoi, 300), "'" + santeAttenteIso_(revoir),
    court(p.geste, 300), test, signes, court(p["case"], 40), court(p.diagnostic, 60),
    pr ? court(pr.produit, 40) : "", pr ? court(pr.produit_nom, 80) : "", pr ? court(pr.quantite, 12) : "", pr ? court(pr.unite, 12) : "", pr ? court(pr.voie, 20) : "",
    "prévue", "", ok ? "" : "quantité à vérifier"].map(caseApi_));
  var stock = null;
  if (pr) {
    var quand = santeAttenteDate_(pr.fait_le) || fait;
    try {
      stock = pharmaSortieSoin_(u, { ref: "soin:" + id + ":propylene:1", produit_id: pr.produit, produit_nom: pr.produit_nom, quantite: pr.quantite, unite: pr.unite,
        date: santeAttenteJour_(quand), animal: animal, soin: id });
    } catch (e) { stock = null; }   // le stock en panne n'empêche pas l'enregistrement
    if (!ok) {
      try {
        alerteApi_({ id: "attente_qte_" + id, niveau: "orange", pour: typeof sante6PourDirection_ === "function" ? sante6PourDirection_() : "kevin", module: "sante", lien: "sante",
          texte: animal + " : propylène noté « " + court(pr.quantite, 12) + " " + court(pr.unite, 12) + " » par " + u.prenom + ", pas une quantité de la fiche cétose. À vérifier." });
      } catch (e2) { /* l'attente est gardée */ }
    }
  }
  santeAttenteOublier_();
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "en attente " + animal + ", à revoir le " + santeAttenteIso_(revoir).replace("T", " ")); } catch (e3) { /* rien */ }
  return { enregistre: true, id: id, stock: stock };
}
/* le suivi et les retours gardent leur calcul 2 minutes : à refaire après une écriture */
function santeAttenteOublier_() {
  try { var c = CacheService.getScriptCache(); c.remove("sante_suivi_h"); c.remove("sante_retours_dus"); } catch (e) { /* rien */ }
}

function mod_sante_attente_faite_(u, p) {
  p = p || {};
  var id = santeAttenteTexte_(p.id), res = String(p.resultat || "");
  if (res !== "fait" && res !== "impossible") throw new Error("Choisis : fait ou impossible.");
  var x = santeAttentesLire_().filter(function (a) { return a.id === id; })[0];
  if (!x) throw new Error("Attente introuvable.");
  var m = santeAttenteMaintenant_(), auj = santeAttenteJour_(m);
  if (x.statut === "faite") return { enregistre: true, deja: true };
  var fois = String(p._id || "");
  /* le même envoi reçu deux fois : une seule ligne */
  if (fois && x.valeur.indexOf("#" + fois) >= 0) return { enregistre: true, deja: true };
  var r = x.ligne.slice(0, ATTENTE_ENTETES.length);
  r[1] = m;
  if (res === "impossible") {
    r[7] = "'" + santeAttenteIso_(santeAttenteDemain_(m));
    r[18] = "prévue";
    r[19] = "impossible le " + auj + (fois ? " #" + fois : "");
  } else {
    r[18] = "faite";
    r[19] = String(p.valeur === undefined || p.valeur === null ? "" : p.valeur).slice(0, 120) + (fois ? " #" + fois : "");
  }
  var texte = String(p.texte === undefined || p.texte === null ? "" : p.texte).slice(0, 500);
  r[20] = [x.texte, texte, "par " + u.prenom].filter(String).join(" · ").slice(0, 900);
  /* les cases relues redeviennent du texte (apostrophe perdue à la relecture) */
  r[4] = "'" + x.animal;
  santeOnglet_(ATTENTE_ONGLET, ATTENTE_ENTETES).appendRow(r.map(caseApi_));
  santeAttenteOublier_();
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "attente " + x.animal + " : " + res); } catch (e) { /* rien */ }
  return { enregistre: true };
}
