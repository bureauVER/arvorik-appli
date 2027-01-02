/* =====================================================================
   Sante6Stock.gs – le STOCK des médicaments pour la santé v7 (tâches 20 et 30). Contrat : docs/sante_v6.md, « Format 2 ».
   Actions : sante.v6_stock (STOCK + listes « à recompter » et « à commander »), sante.v6_date_produit (date de péremption,
   date illisible, « pas trouvé dans l'armoire », flacon ouvert ou fini), sante.v6_velage (vrai vêlage donné à la main).
   STOCK (le même objet que lit S6.choix.choisir, au téléphone et ici) : fabriqué à partir de la pharmacie (Pharmacie.gs) et de
   l'onglet Pharmacie_dates. Rien n'est effacé : on ajoute des lignes. Aucun nom de produit ni dose ici : tout vient du paquet.
   ===================================================================== */
var PHARMA_ONGLET_DATES = "Pharmacie_dates";
var PHARMA_ENTETES_DATES = ["Horodatage", "Id produit", "Type", "Date", "Prénom", "Id soin", "Réf", "Remarque"];
var SANTE6_STOCK_TYPES = { peremption: "péremption", illisible: "illisible", pas_trouve: "pas trouvé", ouverture: "ouverture", fini: "fini" };
var SANTE6_STOCK_CACHE = "s6_stock";
var SANTE6_VELAGE_MAX_J = 330;          // un vêlage au plus 330 jours après le tarissement
var SANTE6_ATTENTE_MAX_J = 400;         // un soin qui attend le vêlage reste utile jusque-là

/* appelé par toute sortie, entrée, inventaire ou date : le STOCK est refait au prochain appel */
function sante6StockOublier_() { try { CacheService.getScriptCache().remove(SANTE6_STOCK_CACHE); } catch (e) { /* rien */ } }

function sante6StockDates_() {
  return pharmaLire_(PHARMA_ONGLET_DATES, PHARMA_ENTETES_DATES).map(function (r) {
    return { quand: pharmaQuand_(r[0]), id: String(r[1] || ""), type: String(r[2] || ""), date: pharmaJour_(r[3]), prenom: String(r[4] || ""),
      soin: String(r[5] || ""), ref: sante6SansApo_(r[6]), remarque: String(r[7] || "") };
  });
}
/* ligne de la pharmacie d'un produit du paquet : par son id v6, sinon par l'id de la base écrit dans le paquet */
function sante6StockLigne_(pid, prod, lignes) {
  var base = prod && prod.stock && prod.stock.base_id;
  return lignes.filter(function (x) { return x.id6 === pid; })[0] || (base ? lignes.filter(function (x) { return x.id === String(base) && !x.id6; })[0] : null) || null;
}
/* les identifiants sous lesquels les dates de ce produit peuvent être écrites */
function sante6StockIds_(pid, prod, ligne) { var o = {}; o[pid] = true; if (ligne) o[ligne.id] = true; if (prod && prod.stock && prod.stock.base_id) o[String(prod.stock.base_id)] = true; return o; }
function sante6StockDernier_(liste, filtre) {
  var d = null;
  liste.forEach(function (x) { if ((!filtre || filtre(x)) && (!d || String(x.quand) >= String(d.quand))) d = x; });
  return d;
}
function sante6StockInventaire_(mouv) {
  var inv = null;
  mouv.forEach(function (m) { if (m.type === "inventaire" && (!inv || m.date > inv.date || (m.date === inv.date && String(m.quand) >= String(inv.quand)))) inv = m; });
  return inv;
}
/* taille d'un flacon dans l'unité de stock (1 pour un produit compté à la pièce) ; null : on ne sait pas */
function sante6StockFlacon_(ligne) {
  var f = pharmaFamille_(ligne.unite);
  if (f !== "volume" && f !== "masse") return 1;
  var c = Number(String(ligne.contenance || "").replace(",", ".")) || 0, uc = ligne.unite_contenance;
  return c > 0 && pharmaFamille_(uc) === f ? c * pharmaFacteur_(uc) / pharmaFacteur_(ligne.unite) : null;
}
/* flacon ouvert : la plus récente entre la ligne « ouverture », la date notée à l'inventaire et l'ouverture calculée
   en suivant les sorties des soins ; une ligne « fini » plus récente, ou plus rien d'entamé : null */
function sante6StockOuvert_(ligne, mouv, inv, dates, detail) {
  var taille = sante6StockFlacon_(ligne), rond = function (x) { return Math.round(x * 1000) / 1000; };
  var entier = function (x) { return Math.abs(x / taille - Math.round(x / taille)) < 1e-6; };
  var cand = null, calc = null, ferme = "";
  if (inv) {
    var entames = (detail.flacons || []).filter(function (g) { return g && g.entame !== null && g.entame !== undefined && !g.perime; });
    var avant = sante6StockDernier_(dates, function (x) { return x.type === "ouverture" && String(x.quand) <= String(inv.quand); });
    var defaut = (avant && (avant.date || String(avant.quand).slice(0, 10))) || pharmaJour_(sante6Reglage_("sante.v7.ouverts_depuis")) || "";
    var quand = entames.map(function (g) { return g.ouvert_le || defaut; });
    if (!entames.length && taille && !entier(Number(inv.quantite))) quand = [defaut];
    quand = quand.filter(String).sort();
    if (quand.length) cand = { date: quand[quand.length - 1], quand: inv.quand };
  }
  if (inv && taille) {
    var s = Number(inv.quantite) || 0;
    mouv.filter(function (m) { return m.type !== "inventaire" && PHARMA_TYPES_NEUTRES.indexOf(m.type) < 0 && (!inv || (m.type === "sortie" && !/^soin:/.test(m.ref) ? m.date > inv.date : String(m.quand) >= String(inv.quand))); })
      .sort(function (a, b) { return String(a.quand).localeCompare(String(b.quand)); }).forEach(function (m) {
        var q = Number(m.quantite) || 0, avantS = s;
        s = rond(m.type === "sortie" ? s - q : s + q);
        if (m.type !== "sortie" || !/^soin:/.test(m.ref)) return;
        if (entier(s)) { calc = null; cand = null; ferme = m.quand; }
        else if (entier(avantS) || Math.floor(s / taille) < Math.floor(avantS / taille)) calc = { date: m.date, quand: m.quand };
      });
  }
  var liste = [cand, calc].filter(Boolean);
  dates.forEach(function (x) {
    if (x.type === "ouverture" && (!inv || String(x.quand) > String(inv.quand)) && String(x.quand) > String(ferme)) liste.push({ date: x.date || String(x.quand).slice(0, 10), quand: x.quand });
  });
  var fini = sante6StockDernier_(dates, function (x) { return x.type === "fini"; });
  if (fini) liste = liste.filter(function (x) { return String(x.quand) > String(fini.quand); });
  var max = null;
  liste.forEach(function (x) { if (!max || x.date > max) max = x.date; });
  return max;
}
/* l'entrée STOCK d'un produit */
function sante6StockEntree_(pid, prod, ligne, mouvProduit, dates, aujourdhui) {
  var ps = (prod && prod.stock) || {}, cond = (prod && prod.conditionnement) || {};
  var e = { base_id: ligne ? ligne.id : (ps.base_id || null), nom: (ligne && ligne.nom) || (prod && prod.nom) || pid, stock: null,
    unite: (ligne && ligne.unite) || cond.unite || "unité", contenance: sante6Num_(ligne ? ligne.contenance : cond.contenance),
    unite_contenance: (ligne ? ligne.unite_contenance : cond.unite_contenance) || "", suppose_present: ps.suppose_present === true,
    perime_le: null, stock_perime: 0, ouvert_le: null, introuvable: null, non_converti: [] };
  var lignePourCalcul = ligne ? { id: ligne.id, nom: ligne.nom, unite: ligne.unite, contenance: ligne.contenance, unite_contenance: ligne.unite_contenance,
    seuil: ligne.seuil, actif: ligne.a_finir ? true : ligne.actif, au_besoin: ligne.au_besoin, retire: ligne.retire } : null;
  var mouv = mouvProduit || [];
  if (lignePourCalcul && lignePourCalcul.actif !== false) {
    var etat = pharmaStock_([lignePourCalcul], mouv)[0];
    e.stock = etat ? etat.stock : null;
  }
  var effectifs = ligne ? pharmaEffectifs_(ligne, mouv) : mouv;
  var inv = sante6StockInventaire_(mouv), detail = inv ? (sante6Json_(inv.detail, {}) || {}) : {};
  var entree = sante6StockDernier_(mouv, function (m) { return m.type === "entrée" || (m.type === "correction" && m.quantite > 0); });
  var apresInv = function (x) { return !inv || String(x.quand) > String(inv.quand); };
  /* péremption : la dernière date notée après l'inventaire, sinon celles des flacons comptés */
  var note = sante6StockDernier_(dates, function (x) { return x.type === "péremption" && x.date && apresInv(x); });
  if (note) {
    e.perime_le = note.date;
    if (note.date < aujourdhui && e.stock !== null && e.stock > 0) e.stock_perime = e.stock;
  } else if (inv) {
    var bons = [], passes = [], qte = 0, sansDate = false;
    (detail.flacons || []).forEach(function (g) {
      if (!g || g.perime === true) return;                                       // déjà pas comptés à l'inventaire
      if (!g.perime_le) sansDate = true;
      else if (g.perime_le < aujourdhui) { passes.push(g.perime_le); qte += Number(g.quantite !== null && g.quantite !== undefined ? g.quantite : g.nb) || 0; }
      else bons.push(g.perime_le);
    });
    bons.sort(); passes.sort();
    if (e.stock !== null) e.stock_perime = Math.max(0, Math.min(Math.round(qte * 1000) / 1000, e.stock));
    if (bons.length) e.perime_le = bons[0];
    if (passes.length && e.stock !== null && e.stock > 0 && e.stock_perime >= e.stock && !sansDate) e.perime_le = passes[passes.length - 1];
  }
  e.ouvert_le = ligne ? sante6StockOuvert_(ligne, effectifs, inv, dates, detail) : (function () {
    var o = sante6StockDernier_(dates, function (x) { return x.type === "ouverture"; }), f = sante6StockDernier_(dates, function (x) { return x.type === "fini"; });
    return o && !(f && String(f.quand) > String(o.quand)) ? o.date || String(o.quand).slice(0, 10) : null;
  })();
  var perdu = sante6StockDernier_(dates, function (x) { return x.type === "pas trouvé" && apresInv(x) && (!entree || String(x.quand) > String(entree.quand)); });
  if (perdu) e.introuvable = { le: perdu.date || String(perdu.quand).slice(0, 10), par: perdu.prenom };
  var somme = {};
  mouv.forEach(function (m) {
    if (!pharmaACompter_(m) || !(m.quantite > 0) || (inv && String(m.quand) < String(inv.quand))) return;
    if (ligne && pharmaConverti_(m, ligne)) return;                              // la fiche permet de convertir : déjà dans le stock
    somme[m.unite] = Math.round(((somme[m.unite] || 0) + m.quantite) * 1000) / 1000;
  });
  e.non_converti = Object.keys(somme).map(function (u) { return { quantite: somme[u], unite: u }; });
  return e;
}
/* lecture unique de chaque onglet, regroupée par produit de la base */
function sante6StockLire_() {
  var lignes = pharmaProduits_(), mouv = pharmaMouvements_(), dates = sante6StockDates_(), parId = {};
  mouv.forEach(function (m) { (parId[m.id] = parId[m.id] || []).push(m); });
  return { lignes: lignes, mouv: mouv, dates: dates, parId: parId };
}
function sante6StockCalculer_(L) {
  var produits = sante6Produits_(), m = sante6PaquetMeta_(), auj = pharmaAujourdhui_(), out = { calcule_le: sante6Iso_(new Date()), paquet: m.paquet, produits: {} };
  Object.keys(produits).forEach(function (pid) {
    var prod = produits[pid], ligne = sante6StockLigne_(pid, prod, L.lignes), ids = sante6StockIds_(pid, prod, ligne);
    var dates = L.dates.filter(function (x) { return ids[x.id]; });
    out.produits[pid] = sante6StockEntree_(pid, prod, ligne, ligne ? L.parId[ligne.id] || [] : [], dates, auj);
  });
  return out;
}
/* STOCK, gardé 60 s */
function sante6Stock_() {
  var c = CacheService.getScriptCache(), m = sante6PaquetMeta_(), garde = sante6Json_(c.get(SANTE6_STOCK_CACHE), null);
  if (garde && garde.paquet === m.paquet && String(garde.calcule_le).slice(0, 10) === sante6Jour_(new Date())) return garde;
  var s = sante6StockCalculer_(sante6StockLire_()), t = JSON.stringify(s);
  if (t.length < 95000) { try { c.put(SANTE6_STOCK_CACHE, t, 60); } catch (e) { /* rien */ } }
  return s;
}

/* la pharmacie suit la liste du paquet format 2 : une synchro par version de paquet */
function sante6StockSynchro_() {
  var props = PropertiesService.getScriptProperties(), m = sante6PaquetMeta_();
  if (props.getProperty("SANTE6_SYNCHRO_PAQUET") === m.paquet) return { faite: false };
  var P = sante6Paquet_();
  if (!P || P.format !== "arvorik-sante6-2") return { faite: false };
  var l = LockService.getScriptLock();
  if (!l.tryLock(5000)) return { faite: false, occupe: true };
  try {
    if (props.getProperty("SANTE6_SYNCHRO_PAQUET") === m.paquet) return { faite: false };
    var r = pharmaV6Synchroniser_();
    props.setProperty("SANTE6_SYNCHRO_PAQUET", m.paquet);
    sante6StockOublier_();
    return { faite: true, resultat: r };
  } finally { l.releaseLock(); }
}

/* ---------- listes pour Xavier ---------- */
function sante6StockListes_(stock, L) {
  var P = sante6Paquet_(), cites = {}, v6 = {};
  Object.keys(P.cartes || {}).forEach(function (code) {
    (P.cartes[code].besoins || []).forEach(function (b) {
      (b.choix || []).forEach(function (ch) {
        if (!ch.produit || ch.suivi_stock === false) return;
        cites[ch.produit] = true;
        if (ch.source === "v6") { (v6[ch.produit] = v6[ch.produit] || {})[code] = true; }
      });
    });
  });
  var illisible = function (pid) {
    var ids = sante6StockIds_(pid, (P.produits || {})[pid], sante6StockLigne_(pid, (P.produits || {})[pid], L.lignes));
    var x = sante6StockDernier_(L.dates, function (d) { return ids[d.id] && (d.type === "illisible" || d.type === "péremption"); });
    if (!x || x.type !== "illisible") return false;
    var ligne = sante6StockLigne_(pid, (P.produits || {})[pid], L.lignes), inv = ligne ? sante6StockInventaire_(L.parId[ligne.id] || []) : null;
    return !inv || String(x.quand) > String(inv.quand);
  };
  var fr = function (x) { return String(x).replace(".", ","); }, jj = function (d) { return String(d).slice(8, 10) + "/" + String(d).slice(5, 7); };
  var recompter = [];
  Object.keys(cites).forEach(function (pid) {
    var e = stock.produits[pid];
    if (!e) return;
    var raisons = [];
    if (e.introuvable) raisons.push("Pas trouvé dans l'armoire (" + e.introuvable.par + ", le " + jj(e.introuvable.le) + ").");
    if (illisible(pid)) raisons.push("Date illisible sur le flacon.");
    if (e.stock !== null && e.stock < 0) raisons.push("Stock négatif (" + fr(e.stock) + " " + e.unite + ").");
    if (e.stock === null) raisons.push("Jamais compté.");
    (e.non_converti || []).forEach(function (n) { raisons.push(fr(n.quantite) + " " + n.unite + " sortis, contenance à compter."); });
    if (raisons.length) recompter.push({ produit: pid, base_id: e.base_id, nom: e.nom, raisons: raisons, introuvable: !!e.introuvable });
  });
  recompter.sort(function (a, b) { return (b.introuvable ? 1 : 0) - (a.introuvable ? 1 : 0) || String(a.nom).localeCompare(String(b.nom)); });
  recompter.forEach(function (r) { delete r.introuvable; });

  var enCours = pharmaEnCours_(pharmaCommandes_()), parBase = {}, vus = {}, commander = [];
  Object.keys(stock.produits).forEach(function (pid) { var b = stock.produits[pid].base_id; if (b) parBase[b] = pid; });
  var aFinir = function (pid) { return !!((P.produits || {})[pid] || {}).statut && (P.produits[pid].statut === "a_finir"); };
  var ajouter = function (pid, base, nom, qte, unite) {
    if ((pid && aFinir(pid)) || vus[base || pid]) return;
    vus[base || pid] = true;
    commander.push({ produit: pid || "", base_id: base || null, nom: nom, stock: qte, unite: unite, cartes: pid && v6[pid] ? Object.keys(v6[pid]).sort() : [], commandee_le: (base && enCours[base]) || "" });
  };
  pharmaCommande_(pharmaStock_(L.lignes, L.mouv), {}).forEach(function (c) {
    var ligne = L.lignes.filter(function (x) { return x.id === c.id; })[0];
    if (ligne && ligne.a_finir) return;
    ajouter(parBase[c.id] || (ligne && ligne.id6) || "", c.id, c.produit, c.stock, c.unite);
  });
  Object.keys(v6).forEach(function (pid) {
    var e = stock.produits[pid];
    if (e && e.stock !== null && e.stock <= 0) ajouter(pid, e.base_id, e.nom, e.stock, e.unite);
  });
  return { recompter: recompter, commander: commander };
}
function mod_sante_v6_stock_(u, p) {
  sante6Verifier_(u);
  try { sante6StockSynchro_(); } catch (e) { sante6Journal_(u, "santé v6", "synchro de la pharmacie impossible : " + sante6Txt_(e.message || e, 200)); }
  var stock = sante6Stock_();
  return { stock: stock, listes: sante6Direction_(u) || pharmaValideur_(u) ? sante6StockListes_(stock, sante6StockLire_()) : null };
}

/* ---------- date, « pas trouvé », ouverture, fini ---------- */
function mod_sante_v6_date_produit_(u, p) {
  sante6Verifier_(u);
  p = p || {};
  var produits = sante6Produits_(), pid = String(p.produit || ""), prod = Object.prototype.hasOwnProperty.call(produits, pid) ? produits[pid] : null;
  if (!prod) throw new Error("Produit inconnu : " + sante6Txt_(pid, 20) + ".");
  var type = Object.prototype.hasOwnProperty.call(SANTE6_STOCK_TYPES, String(p.type)) ? SANTE6_STOCK_TYPES[String(p.type)] : null;
  if (!type) throw new Error("Type de note inconnu.");
  var ref = sante6Id_(p.id);
  if (!ref) throw new Error("Saisie sans identifiant.");
  var maint = new Date(), quand = sante6Date_(p.fait_le) || maint;
  if (quand.getTime() > maint.getTime() || quand.getTime() < maint.getTime() - 7 * 864e5) quand = maint;
  var auj = sante6Jour_(maint), date = String(p.date || "").trim();
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || sante6PlusJours_(date, 0) !== date)) throw new Error("Date impossible : " + sante6Txt_(date, 20) + ".");
  if (type === "péremption" && !date) throw new Error("Écris la date de péremption.");
  if (type === "péremption" && (date < "2015-01-01" || date > "2045-12-31")) throw new Error("Date de péremption impossible : " + date + ".");
  if (type === "ouverture" && date > auj) throw new Error("Un flacon ne peut pas avoir été ouvert dans le futur.");
  if ((type === "ouverture" || type === "fini") && !date) date = sante6Jour_(quand);
  if (type === "pas trouvé") date = sante6Jour_(quand);
  if (type === "illisible") date = "";
  var L = sante6StockLire_(), ligne = sante6StockLigne_(pid, prod, L.lignes), ids = sante6StockIds_(pid, prod, ligne);
  var miennes = L.dates.filter(function (x) { return ids[x.id]; }), perime = type === "péremption" && date < auj;
  var reponse = function (x) { sante6StockOublier_(); x.perime = perime; x.produit = sante6Stock_().produits[pid]; return x; };
  if (L.dates.some(function (x) { return x.ref === ref; })) return reponse({ enregistre: true, deja: true, previens: [] });

  pharmaOnglet_(PHARMA_ONGLET_DATES, PHARMA_ENTETES_DATES).appendRow([quand, ligne ? ligne.id : ((prod.stock && prod.stock.base_id) || pid), type, date ? "'" + date : "", u.prenom,
    sante6Txt_(p.soin, 80), ref, sante6Txt_([p.remarque, p.animal, p.carte].filter(Boolean).join(" · "), 300)].map(caseApi_));

  var previens = [];
  if (type === "pas trouvé" || type === "illisible" || perime) {
    var depuis = "";                                                             // dernier inventaire ou dernière entrée du produit
    ((ligne && L.parId[ligne.id]) || []).forEach(function (m) { if ((m.type === "inventaire" || m.type === "entrée") && String(m.quand) > depuis) depuis = String(m.quand); });
    var dejaDit = miennes.some(function (x) {
      return x.type === type && String(x.quand) > depuis && (type !== "péremption" || x.date < String(x.quand).slice(0, 10));
    });
    if (!dejaDit) {
      var nom = (ligne && ligne.nom) || prod.nom || pid, fr = date ? date.split("-").reverse().join("/") : "";
      var texte = type === "pas trouvé" ? nom + " : pas trouvé dans l'armoire par " + u.prenom + ". À recompter."
        : type === "illisible" ? nom + " : date illisible, signalé par " + u.prenom + ". À vérifier."
          : nom + " : périmé le " + fr + " (noté par " + u.prenom + ").";
      previens = pharmaMessageStock_(u, texte, "sante");
    }
  }
  sante6Journal_(u, "santé v6", "pharmacie " + type + " : " + sante6Txt_((ligne && ligne.nom) || prod.nom, 60));
  return reponse({ enregistre: true, previens: previens });
}

/* ---------- vrai vêlage (P1) ---------- */
/* ce soin a-t-il un délai qui se compte depuis le vêlage ? */
function sante6VelageAttendu_(s) {
  return (((s.P || {}).prescription || {}).lignes || []).some(function (l) {
    return SANTE6_ACTIFS[l.etat] && ["lait", "viande"].some(function (k) { var d = l.delai && l.delai[k]; return !!d && (!!d.et || d.depart === "velage"); });
  });
}
function sante6DerniereAdmin_(s) {
  var t = null;
  (s.adm || []).forEach(function (a) { var d = sante6Date_(a.fait_le); if (!a.annule && d && (!t || d > t)) t = d; });
  return t;
}
/* date lue dans la liste Horizon (date de la liste − jours de lactation) ; null si elle ne prouve rien */
function sante6VelageHorizon_(s) {
  var der = sante6DerniereAdmin_(s);
  if (!der) return null;
  var L = null;
  try { L = santeApi_(); } catch (e) { return null; }
  var v = ((L && L.vaches) || []).filter(function (x) { return sante6MemeAnimal_(x.numero, s.animal); })[0], genere = sante6Date_(L && L.genere);
  if (!v || !genere || (v.v6 && sante6OuiNon_(v.v6.tarie) === true)) return null;
  var j = sante6Num_(v.jours);
  if (j === null || j < 0 || j !== Math.floor(j)) return null;
  var jour = sante6PlusJours_(sante6Jour_(genere), -j);
  return jour > sante6Jour_(der) && jour <= sante6Jour_(new Date()) ? jour : null;
}
/* une date sans heure compte à 23 h 59 (la plus prudente) */
function sante6VelageIso_(jour) { return sante6Iso_(sante6DateLocale_(jour, "23:59")); }
/* cherche le vêlage d'un soin (et signale un écart avec une date donnée à la main) → true si s a changé */
function sante6Velage_(s) {
  if (!sante6VelageAttendu_(s)) return false;
  var jour = sante6VelageHorizon_(s);
  if (!jour) return false;
  var v = s.P.velage;
  if (!v) { s.P.velage = { date: jour, source: "horizon", le: sante6Iso_(new Date()), par: "" }; return true; }
  if (v.source !== "main" || v.ecart_alerte) return false;
  if (Math.abs(sante6DateLocale_(jour, "12:00") - sante6DateLocale_(v.date, "12:00")) <= 2 * 864e5) return false;
  v.ecart_alerte = jour;
  try {
    alerteApi_({ niveau: "orange", pour: sante6PourDirection_(), module: "sante", id: "s6_velage_ecart_" + s.id, lien: "sante?soin6=" + s.id,
      texte: s.animal + " : vêlage noté le " + v.date.split("-").reverse().join("/") + ", Horizon dit le " + jour.split("-").reverse().join("/") + ". Vérifier (le lait jeté se compte depuis le vêlage)." });
  } catch (e) { /* rien */ }
  return true;
}
/* les personnes qui ont l'écran Santé */
function sante6GensSante_() {
  var noms = [];
  try {
    personnesApi_(false).forEach(function (x) {
      var u = { prenom: x.prenom, role: x.role };
      if (x.role !== "nutritionniste" && droitModuleApi_(u, "sante") && !(typeof santeExclu_ === "function" && santeExclu_(u, null))) noms.push(x.prenom);
    });
  } catch (e) { /* liste illisible : la direction au moins */ }
  return noms.length ? noms.join(" ; ") : sante6PourDirection_();
}
/* recalcule les fins avec le vêlage, écrit le soin, prévient une seule fois (par date) */
function sante6VelageAppliquer_(s) {
  s.P.fin = sante6Fins_(s, new Date());
  var f = (s.P.fin || {}).lait, v = s.P.velage;
  var dire = !!(v && f && !f.attend && v.alerte !== v.date);
  if (dire) v.alerte = v.date;
  sante6SoinEcrire_(s);
  sante6SoinV05Maj_(s.id, { delai_lait: sante6FinTexte_(f) });
  if (dire) {
    try {
      alerteApi_({ niveau: "orange", pour: sante6GensSante_(), module: "sante", id: "s6_velage_" + s.id + "_" + v.date, lien: "sante?soin6=" + s.id,
        texte: s.animal + " a vêlé : lait jeté " + (f.type === "interdit" ? "toujours" : f.prevue ? "jusqu'au " + sante6FinTexte_(f) : ": " + sante6FinTexte_(f)) + "." });
    } catch (e) { /* rien */ }
  }
}
/* pendant une lecture (sans verrou) : écrit sous tryLock ; sans verrou, la date est montrée quand même, écrite plus tard */
function sante6VelageLecture_(s) {
  var avant = s.P.velage ? JSON.stringify(s.P.velage) : "";
  if (!sante6Velage_(s)) return;
  var l = LockService.getScriptLock();
  var montrer = function () { s.fin_lait = sante6SansApo_(sante6FinCellule_((s.P.fin || {}).lait)); s.fin_viande = sante6SansApo_(sante6FinCellule_((s.P.fin || {}).viande)); };
  if (!l.tryLock(1000)) { s.P.fin = sante6Fins_(s, new Date()); montrer(); return; }
  try {
    var frais = sante6SoinTrouver_(s.id);
    if (!frais || (frais.P.velage ? JSON.stringify(frais.P.velage) : "") !== avant) { if (frais) { s.P = frais.P; montrer(); } return; }
    frais.P.velage = s.P.velage;
    sante6VelageAppliquer_(frais);
    s.P = frais.P; montrer();
  } finally { l.releaseLock(); }
}
function mod_sante_v6_velage_(u, p) {
  sante6Verifier_(u);
  sante6Noyau_(["doses"]);
  p = p || {};
  var s = sante6SoinTrouver_(p.soin);
  if (!s) throw new Error("Soin introuvable : " + sante6Txt_(p.soin, 40) + ".");
  if (!sante6VelageAttendu_(s)) throw new Error("Ce soin n'attend pas de vêlage.");
  var date = String(p.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || sante6PlusJours_(date, 0) !== date) throw new Error("Date du vêlage ?");
  var ref = sante6DerniereAdmin_(s) || sante6Date_(s.cree_le) || new Date(), jourRef = sante6Jour_(ref);
  if (date > sante6Jour_(new Date())) throw new Error("La date du vêlage est dans le futur.");
  if (date < jourRef) throw new Error("La date du vêlage est avant le traitement (" + jourRef.split("-").reverse().join("/") + ").");
  if (date > sante6PlusJours_(jourRef, SANTE6_VELAGE_MAX_J)) throw new Error("La date du vêlage est trop loin du traitement.");
  if (s.P.velage && s.P.velage.date === date && s.P.velage.source === "main") return { enregistre: true, deja: true, fin: sante6FinReponse_(s, u) };
  if (s.P.velage) (s.P.velages_avant = s.P.velages_avant || []).push(s.P.velage);
  s.P.velage = { date: date, source: "main", par: u.prenom, le: sante6Iso_(new Date()) };
  sante6Velage_(s);                                                              // écart avec Horizon
  sante6VelageAppliquer_(s);
  sante6Journal_(u, "santé v6", "vêlage " + s.animal + " le " + date);
  return { enregistre: true, fin: sante6FinReponse_(s, u) };
}
