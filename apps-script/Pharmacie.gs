/* =====================================================================
   Module Pharmacie (appli Arvorik v0.5) – actions « pharmacie.xxx » appelées par le socle (Api.gs).
   Stock par produit, décompte automatique à partir des traitements relus dans l'export Horizon « Traitements saisis »
   (onglet Horizon_traitements, rempli par Sante.gs), seuil mini et alertes, inventaire mensuel par photo de l'armoire,
   liste de commande préparée. C'est le valideur (Xavier) qui commande à la clinique ; l'appli prépare seulement la liste.
   AUCUN PRIX ici : les coûts sont lus par le téléphone de Kevin dans la Partie Kevin (jamais gardés côté ferme).
   Horizon : lecture seule. Rien n'est supprimé : les mouvements s'ajoutent (inventaire = nouveau point de départ).
   Onglets créés au premier usage : Pharmacie_produits, Pharmacie_mouvements, Pharmacie_inventaires, Pharmacie_commandes.
   ===================================================================== */
var PHARMA_ONGLET_PRODUITS = "Pharmacie_produits";
var PHARMA_ENTETES_PRODUITS = ["Id", "Produit", "Unité de stock", "Contenance", "Unité de contenance", "Seuil mini", "Stock visé", "Noms dans Horizon", "Actif", "Remarque", "Modifié par", "Modifié le"];
var PHARMA_ONGLET_MOUV = "Pharmacie_mouvements";
var PHARMA_ENTETES_MOUV = ["Horodatage", "Date", "Id produit", "Produit", "Type", "Quantité", "Unité", "Réf", "Source", "Prénom", "Remarque"];
var PHARMA_ONGLET_INV = "Pharmacie_inventaires";
var PHARMA_ENTETES_INV = ["Horodatage", "Mois", "Prénom", "Photo armoire (id fichier)", "Raison sans photo", "Produits comptés", "Écarts", "Remarque"];
var PHARMA_ONGLET_CMD = "Pharmacie_commandes";
var PHARMA_ENTETES_CMD = ["Id", "Horodatage", "Prénom", "Id produit", "Produit", "Quantité", "Unité", "Statut", "Commandée le", "Reçue le", "Remarque"];
var PHARMA_COMPTES = ["flacon", "tube", "injecteur", "seringue", "bolus", "dose", "sachet", "comprime", "boite", "unite", "pot", "bidon", "tablette", "ampoule", "oblet", "pipette", "pilule", "applicateur"];
var PHARMA_VOLUME = { ml: 1, cc: 1, millilitre: 1, cl: 10, l: 1000, litre: 1000 };   // Horizon écrit « cc »
var PHARMA_MASSE = { mg: 0.001, g: 1, gr: 1, gramme: 1, kg: 1000 };

/* ---------- outils purs (testés dans node : tests/sante_gs_test.js) ---------- */
function pharmaNorm_(x) { return String(x === null || x === undefined ? "" : x).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
function pharmaSingulier_(m) { m = pharmaNorm_(m).replace(/ /g, ""); return m.length > 3 ? m.replace(/(s|x)$/, "") : m; }
function pharmaFamille_(u) { u = pharmaSingulier_(u); return PHARMA_VOLUME[u] ? "volume" : PHARMA_MASSE[u] ? "masse" : u ? "compte" : ""; }
function pharmaFacteur_(u) { u = pharmaSingulier_(u); return PHARMA_VOLUME[u] || PHARMA_MASSE[u] || 1; }
/* « 20 ml », « 2 x 10 mL », « 1 tube », « 4 injecteurs », « 1,5 », « 10 ml/100 kg » (par poids : illisible) */
function pharmaDose_(texte) {
  var s = pharmaNorm_(String(texte || "").replace(/(\d),(\d)/g, "$1.$2")).replace(/(\d) \. (\d)/g, "$1.$2");
  var brut = String(texte || "").replace(/(\d),(\d)/g, "$1.$2").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!/\d/.test(brut)) return { n: null, unite: "", erreur: "pas de quantité" };
  if (/\/\s*\d*\s*(kg|100 ?kg)|par \d* ?kg|\/ ?kg/.test(brut)) return { n: null, unite: "", erreur: "dose par poids" };
  var m = /(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*([a-z]*)/.exec(brut);
  if (m) return pharmaDoseUnite_(Number(m[1]) * Number(m[2]), m[3]);
  m = /(\d+(?:\.\d+)?)\s*([a-z]*)/.exec(brut);
  return pharmaDoseUnite_(Number(m[1]), m[2]);
}
function pharmaDoseUnite_(n, mot) {
  var u = pharmaSingulier_(mot);
  if (!u) return { n: n, unite: "" };
  if (PHARMA_VOLUME[u]) return { n: n * PHARMA_VOLUME[u], unite: "ml" };
  if (PHARMA_MASSE[u]) return { n: n * PHARMA_MASSE[u], unite: "g" };
  return { n: n, unite: "compte", mot: u };
}
/* quantité dans l'unité de stock du produit, ou null si on ne sait pas convertir (ligne « à vérifier ») */
function pharmaQuantite_(doseTexte, produit) {
  var d = pharmaDose_(doseTexte);
  if (d.n === null || !(d.n > 0)) return null;
  var us = pharmaSingulier_(produit.unite), fs = pharmaFamille_(produit.unite), uc = pharmaSingulier_(produit.unite_contenance), fc = pharmaFamille_(produit.unite_contenance);
  var cont = Number(String(produit.contenance || "").replace(",", ".")) || 0, rond = function (x) { return Math.round(x * 1000) / 1000; };
  if (d.unite === "ml" || d.unite === "g") {
    var fam = d.unite === "ml" ? "volume" : "masse";
    if (fs === fam) return rond(d.n / pharmaFacteur_(us));
    if (fs === "compte" && fc === fam && cont > 0) return rond(d.n / (cont * pharmaFacteur_(uc)));
    return null;
  }
  if (d.unite === "compte") {
    if (fs !== "compte") return null;
    if (d.mot === us) return rond(d.n);
    if (uc && d.mot === uc && cont > 0) return rond(d.n / cont);
    return rond(d.n);                                                   // « 1 injecteur » pour un produit compté en injecteurs ou en unités
  }
  return rond(d.n);                                                     // nombre seul : dans l'unité de stock
}
function pharmaTrouverProduit_(nom, produits) {
  var n = pharmaNorm_(nom).replace(/ /g, "");
  if (!n) return null;
  var noms = function (p) { return [p.nom].concat(String(p.alias || "").split(/\s*;\s*/)).map(function (x) { return pharmaNorm_(x).replace(/ /g, ""); }).filter(String); };
  var actifs = (produits || []).filter(function (p) { return p.actif !== false; });
  var exact = actifs.filter(function (p) { return noms(p).indexOf(n) >= 0; });
  if (exact.length) return exact[0];
  var meilleur = null, lg = 0;
  /* début du nom commun, sur 5 lettres au moins (« pneumovac 100ml » = « Pneumovac » ; « pneu » ne suffit pas) */
  actifs.forEach(function (p) { noms(p).forEach(function (x) { if (Math.min(x.length, n.length) >= 5 && (n.indexOf(x) === 0 || x.indexOf(n) === 0) && x.length > lg) { meilleur = p; lg = x.length; } }); });
  return meilleur;
}
/* lignes Horizon → sorties de stock. Une ligne déjà comptée (même réf) ou datée du jour d'un inventaire ou avant n'est pas recomptée. */
function pharmaDecompte_(lignes, produits, refsDeja, inventaires, depuis) {
  var out = { sorties: [], inconnus: [] }, deja = refsDeja || {};
  (lignes || []).forEach(function (l) {
    if (!l.produit || deja[l.ref]) return;
    if (depuis && l.date < depuis) return;
    var p = pharmaTrouverProduit_(l.produit, produits);
    if (!p) { out.inconnus.push({ ref: l.ref, date: l.date, animal: l.animal, produit: l.produit, dose: l.dose, raison: "produit pas dans la pharmacie" }); return; }
    var inv = (inventaires || {})[p.id];
    if (inv && l.date <= inv) return;
    var q = pharmaQuantite_(l.dose, p);
    if (q === null) { out.inconnus.push({ ref: l.ref, date: l.date, animal: l.animal, produit: l.produit, dose: l.dose, raison: "dose illisible pour « " + p.nom + " » (" + p.unite + ")" }); return; }
    out.sorties.push({ id: p.id, produit: p.nom, quantite: q, unite: p.unite, ref: l.ref, date: l.date, source: "Horizon " + l.date + " · " + l.animal + " · " + l.dose });
  });
  return out;
}
/* stock : dernier inventaire (point de départ) + entrées et corrections notées après lui − sorties Horizon datées après lui */
function pharmaStock_(produits, mouvements) {
  var par = {};
  (mouvements || []).forEach(function (m) { (par[m.id] = par[m.id] || []).push(m); });
  return (produits || []).filter(function (p) { return p.actif !== false; }).map(function (p) {
    var ms = (par[p.id] || []).slice().sort(function (a, b) { return String(a.quand).localeCompare(String(b.quand)); });
    var inv = null;
    ms.forEach(function (m) { if (m.type === "inventaire" && (!inv || m.date > inv.date || (m.date === inv.date && String(m.quand) >= String(inv.quand)))) inv = m; });
    var stock = inv ? Number(inv.quantite) : (ms.length ? 0 : null), entrees = 0, sorties = 0;
    ms.forEach(function (m) {
      if (m.type === "inventaire") return;
      var apres = !inv || (m.type === "sortie" ? m.date > inv.date : String(m.quand) >= String(inv.quand));
      if (!apres) return;
      var q = Number(m.quantite) || 0;
      if (m.type === "sortie") { sorties += q; stock -= q; } else { entrees += q; stock += q; }
    });
    if (stock !== null) stock = Math.round(stock * 1000) / 1000;
    var seuil = Number(p.seuil) || 0, statut = stock === null ? "inconnu" : stock <= 0 ? "rupture" : stock <= seuil ? "sous_seuil" : "ok";
    return { id: p.id, nom: p.nom, unite: p.unite, stock: stock, seuil: seuil, vise: Number(p.vise) || 0, inventaire: inv ? { date: inv.date, quantite: Number(inv.quantite) } : null,
      entrees: Math.round(entrees * 1000) / 1000, sorties: Math.round(sorties * 1000) / 1000, statut: statut, inventorie: !!inv };
  });
}
/* liste de commande préparée : produits en rupture ou sous le seuil, sans commande en cours ; quantité pour revenir au stock visé (sinon 2 × seuil) */
function pharmaCommande_(etat, enCours) {
  var c = enCours || {};
  return (etat || []).filter(function (e) { return (e.statut === "rupture" || e.statut === "sous_seuil") && !c[e.id]; }).map(function (e) {
    var cible = e.vise > 0 ? e.vise : 2 * e.seuil, q = Math.max(1, Math.ceil(cible - Math.max(e.stock || 0, 0)));
    return { id: e.id, produit: e.nom, stock: e.stock, seuil: e.seuil, quantite: q, unite: e.unite, statut: e.statut };
  }).sort(function (a, b) { return (a.statut === "rupture" ? 0 : 1) - (b.statut === "rupture" ? 0 : 1) || a.produit.localeCompare(b.produit); });
}
function pharmaAlertes_(u, etat, enCours, inventaireMois, inconnus, valideur) {
  if (!valideur) return [];
  var out = [];
  etat.forEach(function (e) {
    var cmd = enCours[e.id];
    if (e.statut === "rupture") out.push({ id: "pharma_rupture_" + e.id, module: "pharmacie", niveau: cmd ? "bleu" : "rouge", titre: "Pharmacie : " + e.nom + " épuisé", sous: cmd ? "commandé le " + cmd : "à commander à la clinique", lien: "pharmacie?onglet=commande" });
    else if (e.statut === "sous_seuil") out.push({ id: "pharma_seuil_" + e.id, module: "pharmacie", niveau: cmd ? "bleu" : "orange", titre: "Pharmacie : " + e.nom + " sous le seuil", sous: "stock " + e.stock + " " + e.unite + " / seuil " + e.seuil + (cmd ? " · commandé le " + cmd : ""), lien: "pharmacie?onglet=commande" });
  });
  if (!inventaireMois) out.push({ id: "pharma_inventaire", module: "pharmacie", niveau: "jaune", titre: "Inventaire de la pharmacie du mois", sous: "photo de l'armoire + comptage", lien: "pharmacie?onglet=inventaire" });
  if (inconnus) out.push({ id: "pharma_inconnus", module: "pharmacie", niveau: "jaune", titre: inconnus + " traitement" + (inconnus > 1 ? "s" : "") + " Horizon pas décompté" + (inconnus > 1 ? "s" : ""), sous: "produit ou dose à vérifier", lien: "pharmacie?onglet=produits" });
  return out;
}

/* ---------- lecture des onglets ---------- */
function pharmaTz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }
function pharmaAujourdhui_() { return Utilities.formatDate(new Date(), pharmaTz_(), "yyyy-MM-dd"); }
function pharmaJour_(v) {
  if (v instanceof Date || (v && typeof v.getFullYear === "function")) return Utilities.formatDate(v, pharmaTz_(), "yyyy-MM-dd");
  var s = String(v || "").replace(/^'/, ""), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) || null;
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  return m ? m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2) : "";
}
function pharmaQuand_(v) { return v instanceof Date ? Utilities.formatDate(v, pharmaTz_(), "yyyy-MM-dd HH:mm:ss") : String(v || ""); }
function pharmaReglage_(cle, defaut) { return typeof reglageApi_ === "function" ? reglageApi_(cle, defaut) : defaut; }
function pharmaValideur_(u) {
  if (typeof santeValideur_ === "function") return santeValideur_(u);
  if (String((u && u.role) || "") === "kevin") return true;
  return String(pharmaReglage_("sante.valideurs", "Xavier")).split(/\s*[;,]\s*/).map(pharmaNorm_).indexOf(pharmaNorm_(u && u.prenom)) >= 0;
}
function pharmaValideurSeul_(u) { if (!pharmaValideur_(u)) throw new Error("Réservé à celui qui commande la pharmacie (et à Kevin)."); }
function pharmaProduits_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(PHARMA_ONGLET_PRODUITS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, PHARMA_ENTETES_PRODUITS.length).getValues().map(function (r, i) {
    return { id: String(r[0]), nom: String(r[1]), unite: String(r[2] || "unité"), contenance: r[3], unite_contenance: String(r[4] || ""), seuil: Number(r[5]) || 0,
      vise: Number(r[6]) || 0, alias: String(r[7] || ""), actif: !/^(non|faux|false|0)$/i.test(String(r[8]).trim()), remarque: String(r[9] || ""), _ligne: i + 2 };
  }).filter(function (p) { return p.id && p.nom; });
}
function pharmaMouvements_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(PHARMA_ONGLET_MOUV);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, PHARMA_ENTETES_MOUV.length).getValues().map(function (r) {
    return { quand: pharmaQuand_(r[0]), date: pharmaJour_(r[1]), id: String(r[2]), produit: String(r[3]), type: String(r[4]), quantite: Number(r[5]) || 0, unite: String(r[6]), ref: String(r[7] || ""), source: String(r[8] || ""), prenom: String(r[9] || "") };
  });
}
function pharmaCommandes_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(PHARMA_ONGLET_CMD);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, PHARMA_ENTETES_CMD.length).getValues().map(function (r, i) {
    return { id: String(r[0]), quand: pharmaQuand_(r[1]), prenom: String(r[2]), produit_id: String(r[3]), produit: String(r[4]), quantite: Number(r[5]) || 0, unite: String(r[6]),
      statut: String(r[7]), commandee: pharmaJour_(r[8]), recue: pharmaJour_(r[9]), remarque: String(r[10] || ""), _ligne: i + 2 };
  });
}
function pharmaEnCours_(cmds) { var o = {}; cmds.forEach(function (c) { if (c.statut === "commandée") o[c.produit_id] = c.commandee || c.quand.slice(0, 10); }); return o; }
function pharmaInventaireMois_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(PHARMA_ONGLET_INV), mois = pharmaAujourdhui_().slice(0, 7);
  if (!sh || sh.getLastRow() < 2) return false;
  return sh.getRange(2, 2, sh.getLastRow() - 1, 1).getValues().some(function (r) { return String(r[0]).replace(/^'/, "") === mois; });
}
function pharmaInventaires_(mouv) { var o = {}; mouv.forEach(function (m) { if (m.type === "inventaire" && (!o[m.id] || m.date > o[m.id])) o[m.id] = m.date; }); return o; }
function pharmaDepuis_(mouv) {
  var r = pharmaJour_(pharmaReglage_("pharmacie.depuis", ""));
  if (r) return r;
  var d = ""; mouv.forEach(function (m) { if (m.type === "inventaire" && (!d || m.date < d)) d = m.date; });
  return d;
}
function pharmaLignesHorizon_() { return typeof santeHorizonLignesOnglet_ === "function" ? santeHorizonLignesOnglet_(0) : []; }

/* ---------- décompte automatique (appelé par santeHorizonQuotidien, ou par le bouton du valideur) ---------- */
function pharmacieDecompter_() {
  var mouv = pharmaMouvements_(), depuis = pharmaDepuis_(mouv);
  if (!depuis) return { attente: "Pas encore d'inventaire : le décompte commence après le premier inventaire de l'armoire.", sorties: 0 };
  var refs = {}; mouv.forEach(function (m) { if (m.ref) refs[m.ref] = true; });
  var d = pharmaDecompte_(pharmaLignesHorizon_(), pharmaProduits_(), refs, pharmaInventaires_(mouv), depuis);
  if (d.sorties.length) {
    var sh = ongletApi_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV), now = new Date();
    sh.getRange(sh.getLastRow() + 1, 1, d.sorties.length, PHARMA_ENTETES_MOUV.length).setValues(d.sorties.map(function (s) {
      return [now, "'" + s.date, s.id, s.produit, "sortie", s.quantite, s.unite, s.ref, s.source, "Horizon (décompte automatique)", ""];
    }));
  }
  return { sorties: d.sorties.length, inconnus: d.inconnus.length, depuis: depuis };
}
function pharmaInconnus_(mouv, produits) {
  var depuis = pharmaDepuis_(mouv); if (!depuis) return [];
  var refs = {}; mouv.forEach(function (m) { if (m.ref) refs[m.ref] = true; });
  return pharmaDecompte_(pharmaLignesHorizon_(), produits, refs, pharmaInventaires_(mouv), depuis).inconnus;
}

/* ---------- actions ---------- */
function mod_pharmacie_etat_(u, p) {
  var produits = pharmaProduits_(), mouv = pharmaMouvements_(), etat = pharmaStock_(produits, mouv), val = pharmaValideur_(u);
  if (!val) return { produits: etat.map(function (e) { return { id: e.id, nom: e.nom, unite: e.unite, stock: e.stock, seuil: e.seuil, statut: e.statut }; }), valideur: false };
  var cmds = pharmaCommandes_(), enCours = pharmaEnCours_(cmds);
  produits.forEach(function (p, i) { var e = etat.filter(function (x) { return x.id === p.id; })[0]; if (e) { e.contenance = p.contenance; e.unite_contenance = p.unite_contenance; e.alias = p.alias; e.remarque = p.remarque; } });
  return { produits: etat, valideur: true, kevin: String(u.role) === "kevin", commande: pharmaCommande_(etat, enCours),
    commandes: cmds.filter(function (c) { return c.statut === "commandée"; }).map(function (c) { delete c._ligne; return c; }),
    inconnus: pharmaInconnus_(mouv, produits).slice(-30), inventaire_mois: pharmaInventaireMois_(), depuis: pharmaDepuis_(mouv),
    mouvements: mouv.slice(-40).reverse(), inactifs: produits.filter(function (x) { return !x.actif; }).map(function (x) { return { id: x.id, nom: x.nom }; }) };
}
function mod_pharmacie_produit_(u, p) {
  pharmaValideurSeul_(u);
  var nom = String(p.nom || "").trim().slice(0, 80);
  if (!nom) throw new Error("Nom du produit ?");
  if (/€|\bprix\b|co[uû]t|tarif/i.test(JSON.stringify(p))) throw new Error("Pas de prix dans la base de la ferme (Partie Kevin seulement).");
  var sh = ongletApi_(PHARMA_ONGLET_PRODUITS, PHARMA_ENTETES_PRODUITS), produits = pharmaProduits_();
  var ex = produits.filter(function (x) { return x.id === String(p.id || "") || (!p.id && pharmaNorm_(x.nom) === pharmaNorm_(nom)); })[0];
  var id = ex ? ex.id : "PH" + ("00" + (produits.reduce(function (m, x) { var n = Number(String(x.id).replace(/\D/g, "")) || 0; return Math.max(m, n); }, 0) + 1)).slice(-3);
  var num = function (v) { var n = Number(String(v === undefined || v === null ? "" : v).replace(",", ".")); return isNaN(n) ? "" : n; };
  var ligne = [id, nom, String(p.unite || "flacon").slice(0, 20), num(p.contenance), String(p.unite_contenance || "").slice(0, 20), num(p.seuil), num(p.vise),
    String(p.alias || "").slice(0, 300), p.actif === false ? "non" : "oui", String(p.remarque || "").slice(0, 300), u.prenom, new Date()];
  if (ex) sh.getRange(ex._ligne, 1, 1, ligne.length).setValues([ligne]); else sh.appendRow(ligne);
  return { enregistre: true, id: id };
}
function mod_pharmacie_inventaire_(u, p) {
  pharmaValideurSeul_(u);
  var comptes = (p.comptes || []).filter(function (c) { return c && (c.id || String(c.nom || "").trim()) && c.quantite !== "" && c.quantite !== null && c.quantite !== undefined && !isNaN(Number(c.quantite)) && Number(c.quantite) >= 0; });
  if (!comptes.length) throw new Error("Compte au moins un produit.");
  if (!(p.photo && p.photo.base64) && !p.raison) throw new Error("Prends la photo de l'armoire, ou dis pourquoi tu ne peux pas.");
  var idPhoto = p.photo && p.photo.base64 && typeof photoApi_ === "function" ? photoApi_(u, p.photo, "pharmacie", "armoire") : "";
  var crees = pharmaInventaireProduits_(u, comptes);
  var produits = pharmaProduits_(), etat = pharmaStock_(produits, pharmaMouvements_()), auj = pharmaAujourdhui_(), now = new Date();
  var sh = ongletApi_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV), ecarts = [];
  comptes.forEach(function (c) {
    var pr = produits.filter(function (x) { return x.id === String(c.id); })[0]; if (!pr) return;
    var e = etat.filter(function (x) { return x.id === pr.id; })[0], q = Math.round(Number(c.quantite) * 1000) / 1000;
    if (e && e.stock !== null && Math.abs(e.stock - q) > 0.001) ecarts.push(pr.nom + " : compté " + q + ", calculé " + e.stock);
    sh.appendRow([now, "'" + auj, pr.id, pr.nom, "inventaire", q, pr.unite, "", "inventaire " + auj + (idPhoto ? " (photo)" : ""), u.prenom, String(c.remarque || "").slice(0, 200)]);
  });
  ongletApi_(PHARMA_ONGLET_INV, PHARMA_ENTETES_INV).appendRow([now, "'" + auj.slice(0, 7), u.prenom, idPhoto, String(p.raison || "").slice(0, 120), comptes.length, ecarts.join(" ; ").slice(0, 3000), String(p.remarque || "").slice(0, 300)]);
  return { enregistre: true, ecarts: ecarts, photo: !!idPhoto, crees: crees };
}
/* v0.5.6e – inventaire en photos : un médicament photographié qui n'est pas encore dans la liste est AJOUTÉ (unité flacon,
   seuil à régler ensuite dans « Produits ») ; la contenance lue sur la photo est gardée si le produit n'en avait pas.
   Retrouvé par son nom ou un de ses « noms dans Horizon ». Renvoie les noms créés. */
function pharmaInventaireProduits_(u, comptes) {
  var produits = pharmaProduits_(), crees = [], sh = null;
  var trouver = function (nom) {
    var k = pharmaNorm_(nom).replace(/ ?demo$/, "");
    return produits.filter(function (x) {
      return pharmaNorm_(x.nom).replace(/ ?demo$/, "") === k || String(x.alias || "").split(/\s*;\s*/).some(function (a) { return a && pharmaNorm_(a) === k; });
    })[0];
  };
  var num = function (v) { var n = Number(String(v === undefined || v === null ? "" : v).replace(",", ".")); return isNaN(n) || n <= 0 || n > 100000 ? "" : n; };
  comptes.forEach(function (c) {
    var pr = c.id ? produits.filter(function (x) { return x.id === String(c.id); })[0] : trouver(c.nom);
    var cont = num(c.contenance), uc = String(c.unite_contenance || (cont ? "ml" : "")).slice(0, 20);
    if (!pr && !c.id) {
      var r = mod_pharmacie_produit_(u, { nom: String(c.nom).trim().slice(0, 80), unite: "flacon", contenance: cont, unite_contenance: cont ? uc : "", seuil: "", vise: "", alias: "", remarque: "ajouté par l'inventaire en photos" });
      c.id = r.id; crees.push(String(c.nom).trim()); produits = pharmaProduits_(); return;
    }
    if (!pr) return;
    c.id = pr.id;
    if (cont && !num(pr.contenance) && /^(flacon|ml)$/.test(pharmaSingulier_(pr.unite))) {
      sh = sh || SpreadsheetApp.getActive().getSheetByName(PHARMA_ONGLET_PRODUITS);
      sh.getRange(pr._ligne, 4, 1, 2).setValues([[cont, uc]]); pr.contenance = cont; pr.unite_contenance = uc;
    }
  });
  return crees;
}
function mod_pharmacie_entree_(u, p) {
  pharmaValideurSeul_(u);
  var pr = pharmaProduits_().filter(function (x) { return x.id === String(p.id); })[0], q = Number(String(p.quantite || "").replace(",", "."));
  if (!pr) throw new Error("Produit inconnu.");
  if (!(q > 0) || q > 10000) throw new Error("Quantité reçue ?");
  ongletApi_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV).appendRow([new Date(), "'" + pharmaAujourdhui_(), pr.id, pr.nom, p.type === "correction" ? "correction" : "entrée", p.type === "correction" ? Number(p.quantite) : q, pr.unite, "", String(p.source || "réception").slice(0, 120), u.prenom, String(p.remarque || "").slice(0, 200)]);
  return { enregistre: true };
}
function mod_pharmacie_commander_(u, p) {
  pharmaValideurSeul_(u);
  var produits = pharmaProduits_(), sh = ongletApi_(PHARMA_ONGLET_CMD, PHARMA_ENTETES_CMD), auj = pharmaAujourdhui_(), lignes = [];
  (p.lignes || []).forEach(function (l) {
    var pr = produits.filter(function (x) { return x.id === String(l.id); })[0], q = Number(String(l.quantite || "").replace(",", "."));
    if (!pr || !(q > 0)) return;
    var id = "C" + Utilities.getUuid().slice(0, 8).toUpperCase();
    sh.appendRow([id, new Date(), u.prenom, pr.id, pr.nom, q, pr.unite, "commandée", "'" + auj, "", String(p.remarque || "").slice(0, 200)]);
    lignes.push(pr.nom + " : " + q + " " + pr.unite);
  });
  if (!lignes.length) throw new Error("Rien à commander.");
  return { enregistre: true, texte: "Commande pharmacie (" + auj.split("-").reverse().join("/") + ") :\n" + lignes.join("\n") };
}
function mod_pharmacie_recu_(u, p) {
  pharmaValideurSeul_(u);
  var c = pharmaCommandes_().filter(function (x) { return x.id === String(p.commande); })[0];
  if (!c) throw new Error("Commande introuvable.");
  if (c.statut !== "commandée") throw new Error("Déjà " + c.statut + ".");
  var q = p.quantite !== undefined && p.quantite !== "" ? Number(String(p.quantite).replace(",", ".")) : c.quantite;
  mod_pharmacie_entree_(u, { id: c.produit_id, quantite: q, source: "commande " + c.id, remarque: p.remarque });
  SpreadsheetApp.getActive().getSheetByName(PHARMA_ONGLET_CMD).getRange(c._ligne, 8, 1, 3).setValues([["reçue", "'" + c.commandee, "'" + pharmaAujourdhui_()]]);
  return { enregistre: true };
}
function mod_pharmacie_signaler_(u, p) {
  var nom = String(p.produit || "").slice(0, 80), texte = String(p.texte || "presque vide").slice(0, 300);
  if (!nom) throw new Error("Quel produit ?");
  var dest = typeof santeMessageValideurs_ === "function" ? santeMessageValideurs_("Pharmacie : " + nom + " – " + texte + " (signalé par " + u.prenom + ").", "pharmacie?onglet=commande") : [];
  return { enregistre: true, a: dest };
}
function mod_pharmacie_decompter_(u, p) {
  pharmaValideurSeul_(u);
  var imp = typeof santeHorizonImporter_ === "function" ? santeHorizonImporter_() : null;
  return { import: imp, decompte: pharmacieDecompter_() };
}
/* quantités sorties par mois et par produit (pour les coûts calculés sur le téléphone de Kevin, avec les prix de la Partie Kevin) */
function mod_pharmacie_consommation_(u, p) {
  pharmaValideurSeul_(u);
  var du = pharmaJour_(p.du) || pharmaAujourdhui_().slice(0, 8) + "01", au = pharmaJour_(p.au) || pharmaAujourdhui_(), t = {};
  pharmaMouvements_().forEach(function (m) {
    if (m.type !== "sortie" || m.date < du || m.date > au) return;
    var k = m.date.slice(0, 7) + "|" + m.id;
    t[k] = t[k] || { mois: m.date.slice(0, 7), id: m.id, produit: m.produit, unite: m.unite, quantite: 0, traitements: 0 };
    t[k].quantite = Math.round((t[k].quantite + m.quantite) * 1000) / 1000; t[k].traitements++;
  });
  return { du: du, au: au, lignes: Object.keys(t).sort().map(function (k) { return t[k]; }) };
}
function mod_pharmacie_alertes_(u, p) {
  var val = pharmaValideur_(u);
  if (!val) return { alertes: [] };
  var produits = pharmaProduits_();
  if (!produits.length) return { alertes: [] };
  var mouv = pharmaMouvements_(), etat = pharmaStock_(produits, mouv);
  return { alertes: pharmaAlertes_(u, etat, pharmaEnCours_(pharmaCommandes_()), pharmaInventaireMois_(), pharmaInconnus_(mouv, produits).length, val) };
}
/* Rôles par défaut (mêmes que modules/pharmacie.js) : salariés (lecture du stock, signaler), Kevin. Une case cochée par Kevin passe avant. */
function mod_pharmacie_roles_() { return ["salarie", "kevin"]; }
