/* =====================================================================
   Module Pharmacie (appli Arvorik v0.5) – actions « pharmacie.xxx » appelées par le socle (Api.gs).
   Stock par produit, décompte automatique à partir des traitements relus dans l'export Horizon « Traitements saisis »
   (onglet Horizon_traitements, rempli par Sante.gs), seuil mini et alertes, inventaire mensuel par photo de l'armoire,
   liste de commande préparée. C'est le valideur (Xavier) qui commande à la clinique ; l'appli prépare seulement la liste.
   AUCUN PRIX ici : les coûts sont lus par le téléphone de Kevin dans la Partie Kevin (jamais gardés côté ferme).
   Horizon : lecture seule. Rien n'est supprimé : les mouvements s'ajoutent (inventaire = nouveau point de départ).
   Onglets créés au premier usage : Pharmacie_produits, Pharmacie_mouvements, Pharmacie_inventaires, Pharmacie_commandes.
   v0.6.0 (santé v6) : la liste des 48 produits gardés et des produits retirés vient du paquet santé v6 (pharmaV6Synchroniser_,
   action pharmacie.v6_synchroniser : jamais de donnée de la ferme dans le dépôt) ; « au besoin » = pas de stock permanent (jamais
   d'épuisé en rouge) ; un produit retiré saisi dans Horizon montre son remplaçant ; chaque administration notée dans l'appli sort
   du stock (pharmaSortieSoin_, rejouable) et la ligne Horizon correspondante n'est pas comptée une 2e fois ;
   alerte sous le stock minimum pour le réglage sante.v6.alerte_stock_pour (défaut : Xavier).
   Inventaire V1 « Rien de faux » (25/12/2026) : l'inventaire ne CRÉE plus jamais de produit et n'écrit plus de contenance ; un comptage
   n'entre dans le stock que si la personne a dit « Oui, c'est lui » (Id + confirme), sinon ligne « à vérifier » ; envoi médicament par
   médicament (format 2), « J'ai fini » clôt l'inventaire ; daté de l'heure du geste ; périmés à part ; gros écart → message au valideur.
   ===================================================================== */
var PHARMA_ONGLET_PRODUITS = "Pharmacie_produits";
/* v0.6.0 : 11 colonnes ajoutées à droite (une base v0.5 reçoit les en-têtes au premier usage : rien n'est déplacé) */
var PHARMA_ENTETES_PRODUITS = ["Id", "Produit", "Unité de stock", "Contenance", "Unité de contenance", "Seuil mini", "Stock visé", "Noms dans Horizon", "Actif", "Remarque", "Modifié par", "Modifié le",
  "Id v6", "Statut v6", "Au besoin", "Seuil à compléter", "Contenance à compléter", "Remplacé par", "Remplacé par (texte)", "Stock restant (texte)", "Conditionnement (texte)", "Stock minimum (texte)", "Synchro v6"];
var PHARMA_SYNCHRO = "sync v6";   // valeur de « Modifié par » d'une ligne écrite par la synchronisation (pas touchée à la main)
var PHARMA_ONGLET_MOUV = "Pharmacie_mouvements";
/* v0.6.0 : + Animal, Lié à (réf. de l'autre ligne quand une sortie de l'appli et une ligne Horizon sont la même administration), Id soin */
var PHARMA_ENTETES_MOUV = ["Horodatage", "Date", "Id produit", "Produit", "Type", "Quantité", "Unité", "Réf", "Source", "Prénom", "Remarque", "Animal", "Lié à", "Id soin",
  "Détail du comptage"];   // inventaire V1 : JSON (chaque groupe de flacons compté : nombre, entamé, périmé, ouvert, photo, source)
var PHARMA_TYPES_NEUTRES = ["à vérifier", "déjà compté (appli)", "déjà compté (Horizon)"];   // lignes de trace : jamais dans le stock
var PHARMA_ONGLET_INV = "Pharmacie_inventaires";
var PHARMA_ENTETES_INV = ["Horodatage", "Mois", "Prénom", "Photo armoire (id fichier)", "Raison sans photo", "Produits comptés", "Écarts", "Remarque"];
var PHARMA_ONGLET_CMD = "Pharmacie_commandes";
var PHARMA_ENTETES_CMD = ["Id", "Horodatage", "Prénom", "Id produit", "Produit", "Quantité", "Unité", "Statut", "Commandée le", "Reçue le", "Remarque"];
var PHARMA_COMPTES = ["flacon", "tube", "injecteur", "seringue", "bolus", "dose", "sachet", "comprime", "boite", "unite", "pot", "bidon", "tablette", "ampoule", "oblet", "pipette", "pilule", "applicateur",
  "seau", "fut", "poche", "aerosol", "dispositif", "bouteille", "kit", "ui"];   // v0.6.0 : seau, fût, poche, aérosol, dispositif, bouteille, kit, UI
/* « seringue », « tube », « injecteur », « injection » : le même objet pour un intramammaire (« 2 tubes » d'une boîte de 20 seringues) */
var PHARMA_PIECES = ["seringue", "tube", "injecteur", "injection", "applicateur"];
var PHARMA_VOLUME = Object.assign(Object.create(null), { ml: 1, cc: 1, millilitre: 1, cl: 10, l: 1000, litre: 1000 });   // Horizon écrit « cc »
var PHARMA_MASSE = Object.assign(Object.create(null), { mg: 0.001, g: 1, gr: 1, gramme: 1, kg: 1000 });

var PHARMA_COMPTEURS_DEFAUT = "Elise ; Kerian";   // réglage pharmacie.compteurs : qui fait l'inventaire, en plus du valideur et de Kevin (décision du 25/12/2026)
var PHARMA_GROS_ECART = 0.2;                       // gros écart = PLUS de 20 % ET au moins 1 unité entière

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
  if (PHARMA_VOLUME[u]) return u === "cc" ? { n: n, unite: "ml", cc: true } : { n: n * PHARMA_VOLUME[u], unite: "ml" };   // « cc » : lu comme des ml SEULEMENT pour un produit liquide (voir pharmaQuantite_)
  if (PHARMA_MASSE[u]) return { n: n * PHARMA_MASSE[u], unite: "g" };
  return { n: n, unite: "compte", mot: u };
}
function pharmaMemeCompte_(a, b) { return !!a && !!b && (a === b || (PHARMA_PIECES.indexOf(a) >= 0 && PHARMA_PIECES.indexOf(b) >= 0)); }
/* pourquoi une dose ne se décompte pas (texte affiché dans « Traitements Horizon pas décomptés ») */
function pharmaRaison_(doseTexte, produit) {
  var d = pharmaDose_(doseTexte), fs = pharmaFamille_(produit.unite), fc = pharmaFamille_(produit.unite_contenance), masse = fs === "masse" || fc === "masse", nom = " « " + produit.nom + " »";
  if (d.erreur === "dose par poids") return "dose par poids (rien n'est décompté) pour" + nom;
  if (masse && d.unite === "ml") return (d.cc ? "« cc » écrit pour" : "volume (ml) écrit pour") + nom + ", qui se compte en kg ou en g : la saisie Horizon est à corriger (en kg), rien n'est décompté";
  if (d.unite === "compte" && String(produit.unite_contenance || "") && Number(String(produit.contenance || "").replace(",", ".")) > 0) return "unité « " + d.mot + " » à vérifier pour" + nom + " (" + produit.unite + " de " + produit.contenance + " " + produit.unite_contenance + ")";
  if (produit.contenance_a_completer) return "contenance de" + nom + " à compléter (Kevin)";
  return "dose illisible pour" + nom + " (" + produit.unite + ")";
}
/* quantité dans l'unité de stock du produit, ou null si on ne sait pas convertir (ligne « à vérifier ») */
function pharmaQuantite_(doseTexte, produit) {
  var d = pharmaDose_(doseTexte);
  if (d.n === null || !(d.n > 0)) return null;
  var us = pharmaSingulier_(produit.unite), fs = pharmaFamille_(produit.unite), uc = pharmaSingulier_(produit.unite_contenance), fc = pharmaFamille_(produit.unite_contenance);
  var cont = Number(String(produit.contenance || "").replace(",", ".")) || 0, rond = function (x) { return Math.round(x * 1000) / 1000; };
  if (d.unite === "ml" || d.unite === "g") {
    var fam = d.unite === "ml" ? "volume" : "masse";
    if (d.cc && (fs === "masse" || fc === "masse")) return null;        // v0.6.0 : « 20 cc » pour un seau ou un fût en kg n'est PAS 20 ml : à corriger dans Horizon
    if (fs === fam) return rond(d.n / pharmaFacteur_(us));
    if (fs === "compte" && fc === fam && cont > 0) return rond(d.n / (cont * pharmaFacteur_(uc)));
    return null;
  }
  if (d.unite === "compte") {
    if (fs !== "compte") return null;
    if (pharmaMemeCompte_(d.mot, us)) return rond(d.n);
    if (uc && cont > 0 && pharmaMemeCompte_(d.mot, uc)) return rond(d.n / cont);
    if (uc && cont > 0) return null;                                    // v0.6.0 : « 1 dose » d'un flacon de 50 ml, « 2 tubes » d'une boîte de flacons… : on ne devine pas
    return rond(d.n);                                                   // « 1 injecteur » pour un produit compté en injecteurs ou en unités
  }
  return rond(d.n);                                                     // nombre seul : dans l'unité de stock
}
function pharmaTrouverProduit_(nom, produits) {
  return pharmaChercherNom_(nom, (produits || []).filter(function (p) { return p.actif !== false; }));
}
/* produit RETIRÉ (ligne inactive de la liste v6) retrouvé par son nom : sert à montrer son remplaçant */
function pharmaTrouverRetire_(nom, produits) {
  return pharmaChercherNom_(nom, (produits || []).filter(function (p) { return p.retire && p.actif === false; }));
}
function pharmaChercherNom_(nom, actifs) {
  var n = pharmaNorm_(nom).replace(/ /g, "");
  if (!n) return null;
  var noms = function (p) { return [p.nom].concat(String(p.alias || "").split(/\s*;\s*/)).map(function (x) { return pharmaNorm_(x).replace(/ /g, ""); }).filter(String); };
  var exact = actifs.filter(function (p) { return noms(p).indexOf(n) >= 0; });
  if (exact.length) return exact[0];
  var meilleur = null, lg = 0;
  /* début du nom commun, sur 5 lettres au moins (« pneumovac 100ml » = « Pneumovac » ; « pneu » ne suffit pas) */
  actifs.forEach(function (p) { noms(p).forEach(function (x) { if (Math.min(x.length, n.length) >= 5 && (n.indexOf(x) === 0 || x.indexOf(n) === 0) && x.length > lg) { meilleur = p; lg = x.length; } }); });
  return meilleur;
}
/* ---------- v0.6.0 : produit retiré → remplaçant ---------- */
/* Une ligne de la liste v6 retirée (p.retire) → {statut: "remplace" | "a_confirmer" | "aucun", par: [{id, nom}], texte}.
   Le remplaçant doit être un produit GARDÉ de la liste ; un remplaçant lui-même retiré n'est jamais
   montré comme produit à acheter : « à confirmer par Kevin ». Rien d'inventé : sans remplaçant écrit, on le dit. */
function pharmaRemplacement_(p, produits) {
  var ids = p.remplace_par || [], valides = [], autres = 0;
  ids.forEach(function (id) {
    var r = (produits || []).filter(function (x) { return x.id6 === id; })[0];
    if (r && !r.retire) valides.push({ id: r.id6, nom: r.nom }); else autres++;
  });
  var tete = "« " + p.nom + " » est retiré.";
  if (valides.length) return { statut: "remplace", par: valides, partiel: autres > 0, texte: tete + " À la place : " + valides.map(function (x) { return x.nom; }).join(" ou ") + (autres ? ". Pour le reste : à confirmer par Kevin." : ".") };
  if (ids.length) return { statut: "a_confirmer", par: [], partiel: false, texte: tete + " Le remplaçant écrit est lui aussi retiré : à confirmer par Kevin." };
  return { statut: "aucun", par: [], partiel: false, texte: tete + " Pas de remplaçant écrit : à voir avec Kevin." };
}
/* même chose à partir d'un nom saisi (Horizon, fiche de soin) ; null si ce n'est pas un produit retiré */
function pharmaRetireInfo_(nom, produits) {
  var p = pharmaTrouverRetire_(nom, produits) || (function () { var q = pharmaChercherNom_(nom, (produits || []).filter(function (x) { return x.retire; })); return q; })();
  if (!p) return null;
  var r = pharmaRemplacement_(p, produits);
  return { id: p.id6, nom: p.nom, statut: r.statut, par: r.par, texte: r.texte };
}
function pharmaJoursEntre_(a, b) {   // « AAAA-MM-JJ » → écart en jours (valeur absolue), 99 si illisible
  var x = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(a || "")), y = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(b || ""));
  if (!x || !y) return 99;
  return Math.abs(Math.round((Date.UTC(+x[1], +x[2] - 1, +x[3]) - Date.UTC(+y[1], +y[2] - 1, +y[3])) / 86400000));
}
function pharmaMemeAnimal_(a, b) {
  if (typeof santeMemeAnimal_ === "function") return santeMemeAnimal_(a, b);
  var x = String(a || "").replace(/\D/g, ""), y = String(b || "").replace(/\D/g, "");
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && x.slice(-4) === y.slice(-4)));
}
/* animal d'un mouvement : colonne « Animal » (v0.6), sinon lu dans la source d'une sortie Horizon « Horizon 2026-12-01 · 9901 · 20 ml » */
function pharmaAnimalMouv_(m) {
  if (m.animal) return m.animal;
  var r = /^Horizon \d{4}-\d{2}-\d{2} · ([^·]+) ·/.exec(String(m.source || ""));
  return r ? r[1].trim() : "";
}
/* sorties de l'appli (réf. « soin:… ») pas encore rapprochées d'une ligne Horizon : « pool » du rapprochement */
function pharmaPoolAppli_(mouv) {
  var liees = {};
  (mouv || []).forEach(function (m) { if (m.lie) liees[m.lie] = true; });
  return (mouv || []).filter(function (m) { return /^soin:/.test(m.ref) && (m.type === "sortie" || pharmaACompter_(m)) && m.quantite > 0 && !liees[m.ref]; })
    .map(function (m) { return { ref: m.ref, id: m.id, animal: m.animal, date: m.date }; });
}
/* lignes Horizon → sorties de stock. Une ligne déjà comptée (même réf) ou datée du jour d'un inventaire ou avant n'est pas recomptée.
   v0.6.0 : `appli` = pool des sorties de l'appli (pharmaPoolAppli_) : une ligne Horizon qui est la même administration
   (même produit, même animal, date à ± 1 jour) n'est PAS décomptée une 2e fois → out.lies (trace « déjà compté (appli) », quantité 0) ;
   un produit retiré va dans out.retires avec son remplaçant (et non dans « inconnus »). */
function pharmaDecompte_(lignes, produits, refsDeja, inventaires, depuis, appli) {
  var out = { sorties: [], inconnus: [], retires: [], lies: [] }, deja = refsDeja || {}, pool = (appli || []).slice();
  (lignes || []).forEach(function (l) {
    if (!l.produit || deja[l.ref]) return;
    if (depuis && l.date < depuis) return;
    var p = pharmaTrouverProduit_(l.produit, produits);
    if (!p) {
      var rt = pharmaTrouverRetire_(l.produit, produits);
      if (rt) { var rm = pharmaRemplacement_(rt, produits); out.retires.push({ ref: l.ref, date: l.date, animal: l.animal, produit: l.produit, dose: l.dose, retire: rt.nom, retire_id: rt.id6, statut: rm.statut, par: rm.par, texte: rm.texte, raison: "produit retiré" }); return; }
      out.inconnus.push({ ref: l.ref, date: l.date, animal: l.animal, produit: l.produit, dose: l.dose, raison: "produit pas dans la pharmacie" });
      return;
    }
    var inv = (inventaires || {})[p.id];
    if (inv && l.date <= inv) return;
    if (p.retire) { var rm2 = pharmaRemplacement_(p, produits); out.retires.push({ ref: l.ref, date: l.date, animal: l.animal, produit: l.produit, dose: l.dose, retire: p.nom, retire_id: p.id6, statut: rm2.statut, par: rm2.par, texte: rm2.texte, raison: "produit retiré (stock restant décompté)", decompte: true }); }
    for (var i = 0; i < pool.length; i++) {
      var a = pool[i];
      if (a.id === p.id && pharmaMemeAnimal_(a.animal, l.animal) && pharmaJoursEntre_(a.date, l.date) <= 1) {
        out.lies.push({ ref: l.ref, id: p.id, produit: p.nom, appli: a.ref, date: l.date, animal: l.animal, dose: l.dose });
        pool.splice(i, 1);
        return;
      }
    }
    var q = pharmaQuantite_(l.dose, p);
    if (q === null) { out.inconnus.push({ ref: l.ref, date: l.date, animal: l.animal, produit: l.produit, dose: l.dose, raison: pharmaRaison_(l.dose, p) }); return; }
    out.sorties.push({ id: p.id, produit: p.nom, quantite: q, unite: p.unite, ref: l.ref, date: l.date, animal: l.animal, source: "Horizon " + l.date + " · " + l.animal + " · " + l.dose });
  });
  return out;
}
/* santé v7 : sortie d'un soin dont on n'a pas su compter les flacons (la dose est gardée telle quelle : 50 mL). Elle compte dans le
   stock dès que la fiche du produit permet de la convertir : calcul à la lecture, rien n'est réécrit. */
var PHARMA_A_COMPTER = "contenance à compter";
function pharmaACompter_(m) { return m.type === "à vérifier" && /^soin:/.test(m.ref) && String(m.remarque || "").indexOf(PHARMA_A_COMPTER) === 0; }
function pharmaConverti_(m, p) {
  if (!pharmaACompter_(m) || !(m.quantite > 0) || !m.unite) return null;
  var q = pharmaQuantite_(String(m.quantite) + " " + m.unite, p);
  if (q === null || !(q > 0)) return null;
  var o = {}; for (var k in m) o[k] = m[k];
  o.type = "sortie"; o.quantite = q; o.unite = p.unite;
  return o;
}
function pharmaEffectifs_(p, mouvements) { return (mouvements || []).map(function (m) { return pharmaConverti_(m, p) || m; }); }
/* stock : dernier inventaire (point de départ) + entrées et corrections notées après lui − sorties datées après lui.
   Sortie Horizon : datée du JOUR (le jour de l'inventaire est déjà dans le comptage). Sortie de l'appli (réf. « soin:… ») : à l'heure
   exacte de l'administration, comparée à l'heure de l'inventaire. Les lignes de trace (à vérifier, déjà compté) ne comptent jamais.
   Sans inventaire ni entrée : stock inconnu (jamais un stock négatif inventé). */
function pharmaStock_(produits, mouvements) {
  var par = {};
  (mouvements || []).forEach(function (m) { (par[m.id] = par[m.id] || []).push(m); });
  return (produits || []).filter(function (p) { return p.actif !== false; }).map(function (p) {
    var ms = pharmaEffectifs_(p, par[p.id] || []).filter(function (m) { return PHARMA_TYPES_NEUTRES.indexOf(m.type) < 0; }).sort(function (a, b) { return String(a.quand).localeCompare(String(b.quand)); });
    var inv = null;
    ms.forEach(function (m) { if (m.type === "inventaire" && (!inv || m.date > inv.date || (m.date === inv.date && String(m.quand) >= String(inv.quand)))) inv = m; });
    var stock = inv ? Number(inv.quantite) : (ms.length ? 0 : null), entrees = 0, sorties = 0;
    ms.forEach(function (m) {
      if (m.type === "inventaire") return;
      var depuisInv = !inv || (m.type === "sortie" ? (/^soin:/.test(m.ref) ? String(m.quand) >= String(inv.quand) : m.date > inv.date) : String(m.quand) >= String(inv.quand));
      if (!depuisInv) return;
      var q = Number(m.quantite) || 0;
      if (m.type === "sortie") { sorties += q; stock -= q; } else { entrees += q; stock += q; }
    });
    if (!inv && !entrees) stock = null;   // des sorties sans point de départ : on ne sait pas (le décompte commence au 1er inventaire)
    if (stock !== null) stock = Math.round(stock * 1000) / 1000;
    var seuil = Number(p.seuil) || 0, statut;
    if (stock === null) statut = p.retire ? "retire" : p.au_besoin ? "au_besoin" : "inconnu";
    else if (stock <= 0) statut = p.retire ? "retire" : p.au_besoin ? "au_besoin" : p.seuil_a_completer ? "a_completer" : "rupture";   // « au besoin » : jamais d'épuisé en rouge
    else statut = stock <= seuil ? "sous_seuil" : "ok";
    return { id: p.id, id6: p.id6 || "", nom: p.nom, unite: p.unite, stock: stock, seuil: seuil, vise: Number(p.vise) || 0, inventaire: inv ? { date: inv.date, quantite: Number(inv.quantite), prenom: inv.prenom || "" } : null,
      entrees: Math.round(entrees * 1000) / 1000, sorties: Math.round(sorties * 1000) / 1000, statut: statut, inventorie: !!inv,
      au_besoin: !!p.au_besoin, seuil_a_completer: !!p.seuil_a_completer, retire: !!p.retire };
  });
}
/* gros écart entre le compté et le calculé (même règle dans modules/pharmacie.js). « 1 unité entière » d'un produit compté en ml = 1 flacon.
   Sans premier inventaire du produit (calcule = null) : jamais. */
function pharmaGrosEcart_(compte, calcule, produit) {
  if (calcule === null || calcule === undefined || isNaN(Number(calcule))) return false;
  var cont = Number(String((produit && produit.contenance) || "").replace(",", ".")) || 0;
  var fu = pharmaFamille_(produit && produit.unite), uc = (produit && produit.unite_contenance) || (produit && produit.unite);
  var entiere = (fu === "volume" || fu === "masse") && cont > 0 ? cont * (pharmaFamille_(uc) === fu ? pharmaFacteur_(uc) / pharmaFacteur_(produit.unite) : 1) : 1;
  var ecart = Math.round(Math.abs(Number(compte) - Number(calcule)) * 1000) / 1000;
  return ecart >= entiere && ecart > Math.round(Math.abs(Number(calcule)) * PHARMA_GROS_ECART * 1000) / 1000;
}
/* stock calculé d'UN produit au moment du geste, sans les lignes de l'inventaire en cours (sinon « Ajouter » se comparerait à son propre
   premier compte). null : pas de premier inventaire, ou produit retiré et inactif (ses sorties ne sont pas décomptées : pas de calcul fiable). */
function pharmaCalculeAu_(produit, mouvements, quand, jour, inventaire) {
  if (!produit || produit.actif === false) return null;
  var ms = (mouvements || []).filter(function (m) {
    if (m.id !== produit.id) return false;
    if (inventaire && m.date === jour && String(m.ref).indexOf("inv:" + inventaire + ":") === 0) return false;   // un comptage d'un AUTRE jour, lui, est un point de départ
    return m.type === "sortie" && !/^soin:/.test(m.ref) ? m.date <= jour : String(m.quand) <= quand;
  });
  var e = pharmaStock_([produit], ms)[0];
  return e && e.inventorie ? e.stock : null;
}
/* liste de commande préparée : produits en rupture ou sous le seuil, sans commande en cours ; quantité pour revenir au stock visé (sinon 2 × seuil) */
function pharmaCommande_(etat, enCours) {
  var c = enCours || {};
  return (etat || []).filter(function (e) { return (e.statut === "rupture" || e.statut === "sous_seuil") && !c[e.id]; }).map(function (e) {
    var cible = e.vise > 0 ? e.vise : 2 * e.seuil, q = Math.max(1, Math.ceil(cible - Math.max(e.stock || 0, 0)));
    return { id: e.id, produit: e.nom, stock: e.stock, seuil: e.seuil, quantite: q, unite: e.unite, statut: e.statut };
  }).sort(function (a, b) { return (a.statut === "rupture" ? 0 : 1) - (b.statut === "rupture" ? 0 : 1) || a.produit.localeCompare(b.produit); });
}
/* v0.6.0 : opts = {v6: bool (liste v6 en service), stock: bool (cette personne reçoit les alertes de stock), retires: n, a_completer: n, kevin: bool} */
function pharmaAlertes_(u, etat, enCours, inventaireMois, inconnus, valideur, opts) {
  opts = opts || {};
  var out = [], stockPour = !opts.v6 || opts.stock;   // sans liste v6 : comme avant (valideurs) ; avec : seulement les destinataires choisis (défaut Kevin)
  if (!valideur && !(opts.v6 && opts.stock)) return [];
  etat.forEach(function (e) {
    if (!stockPour) return;
    var cmd = enCours[e.id];
    if (e.statut === "rupture") out.push({ id: "pharma_rupture_" + e.id, module: "pharmacie", niveau: cmd ? "bleu" : "rouge", titre: "Pharmacie : " + e.nom + " épuisé", sous: cmd ? "commandé le " + cmd : "à commander à la clinique", lien: "pharmacie?onglet=commande" });
    else if (e.statut === "sous_seuil") out.push({ id: "pharma_seuil_" + e.id, module: "pharmacie", niveau: cmd ? "bleu" : "orange", titre: "Pharmacie : " + e.nom + " sous le stock minimum", sous: "stock " + e.stock + " " + e.unite + " / minimum " + e.seuil + (cmd ? " · commandé le " + cmd : ""), lien: "pharmacie?onglet=commande" });
  });
  if (!valideur) return out;
  if (!inventaireMois) out.push({ id: "pharma_inventaire", module: "pharmacie", niveau: "jaune", titre: "Inventaire de la pharmacie du mois", sous: "un médicament à la fois", lien: "pharmacie?onglet=inventaire" });
  if (inconnus) out.push({ id: "pharma_inconnus", module: "pharmacie", niveau: "jaune", titre: inconnus + " traitement" + (inconnus > 1 ? "s" : "") + " Horizon pas décompté" + (inconnus > 1 ? "s" : ""), sous: "produit ou dose à vérifier", lien: "pharmacie?onglet=produits" });
  if (opts.retires) out.push({ id: "pharma_retires", module: "pharmacie", niveau: "jaune", titre: opts.retires + " traitement" + (opts.retires > 1 ? "s" : "") + " Horizon avec un produit retiré", sous: "voir le produit de remplacement", lien: "pharmacie?onglet=produits" });
  if (opts.kevin && opts.a_completer) out.push({ id: "pharma_a_completer", module: "pharmacie", niveau: "jaune", titre: opts.a_completer + " produit" + (opts.a_completer > 1 ? "s" : "") + " à compléter (stock minimum ou conditionnement)", sous: "réservé à Kevin", lien: "pharmacie?onglet=produits" });
  return out;
}

/* santé v7 : le STOCK gardé 60 s par Sante6Stock.gs est refait après toute sortie, entrée, inventaire ou date */
function pharmaOublierStock_() { if (typeof sante6StockOublier_ === "function") sante6StockOublier_(); }
/* message à ceux qui tiennent la pharmacie (Xavier par défaut), jamais à soi-même → [prénoms prévenus] */
function pharmaMessageStock_(u, texte, lien) {
  var envoyes = [], moi = pharmaNorm_(u && u.prenom);
  if (typeof destinatairesApi_ !== "function" || typeof messageApi_ !== "function") return envoyes;
  destinatairesApi_(pharmaAlerteStockCible_()).forEach(function (q) {
    if (pharmaNorm_(q) === moi) return;
    try { messageApi_((u && u.prenom) || "Appli", q, texte, lien || "pharmacie?onglet=commande", "pharmacie", { heures: true }); envoyes.push(q); } catch (e) { /* prénom inconnu */ }
  });
  return envoyes;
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
/* qui fait l'inventaire : le valideur, Kevin, et les prénoms du réglage pharmacie.compteurs */
function pharmaCompteur_(u) {
  if (pharmaValideur_(u)) return true;
  var cle = function (x) { return typeof clePersApi_ === "function" ? clePersApi_(x) : pharmaNorm_(x); }, moi = cle(u && u.prenom);
  return !!moi && String(pharmaReglage_("pharmacie.compteurs", PHARMA_COMPTEURS_DEFAUT)).split(/\s*[;,]\s*/).map(cle).indexOf(moi) >= 0;
}
function pharmaCompteurSeul_(u) { if (!pharmaCompteur_(u)) throw new Error("L'inventaire est réservé à ceux qui comptent la pharmacie (réglage de Kevin)."); }
/* onglet créé au premier usage ; les en-têtes ajoutés en v0.6.0 sont écrits à droite d'une base plus ancienne */
function pharmaOnglet_(nom, entetes) {
  var sh = ongletApi_(nom, entetes), n = sh.getLastColumn();
  if (n < entetes.length) {
    var h = sh.getRange(1, 1, 1, Math.max(n, 1)).getValues()[0];
    if (String(h[0] || "") === String(entetes[0])) sh.getRange(1, n + 1, 1, entetes.length - n).setValues([entetes.slice(n)]);
  }
  return sh;
}
function pharmaLire_(nom, entetes) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var larg = entetes.length;
  if (typeof sh.getMaxColumns === "function") larg = Math.min(larg, sh.getMaxColumns());
  return sh.getRange(2, 1, sh.getLastRow() - 1, larg).getValues().map(function (r) { while (r.length < entetes.length) r.push(""); return r; });
}
function pharmaOui_(v) { return /^(oui|vrai|true|1|x)$/i.test(String(v === undefined || v === null ? "" : v).trim()); }
function pharmaProduits_() {
  return pharmaLire_(PHARMA_ONGLET_PRODUITS, PHARMA_ENTETES_PRODUITS).map(function (r, i) {
    var statut6 = pharmaNorm_(r[13]);
    return { id: String(r[0]), nom: String(r[1]), unite: String(r[2] || "unité"), contenance: r[3], unite_contenance: String(r[4] || ""), seuil: Number(r[5]) || 0,
      vise: Number(r[6]) || 0, alias: String(r[7] || ""), actif: !/^(non|faux|false|0)$/i.test(String(r[8]).trim()), remarque: String(r[9] || ""), modifie_par: String(r[10] || ""), _ligne: i + 2,
      id6: String(r[12] || ""), statut6: statut6, retire: statut6 === "retire", a_finir: statut6 === "a finir", au_besoin: pharmaOui_(r[14]), seuil_a_completer: pharmaOui_(r[15]), contenance_a_completer: pharmaOui_(r[16]),
      remplace_par: String(r[17] || "").split(/\s*[;,]\s*/).filter(String), remplace_texte: String(r[18] || ""), stock_restant: String(r[19] || ""), cond_texte: String(r[20] || ""), seuil_texte: String(r[21] || ""), synchro: r[22] ? pharmaQuand_(r[22]) : "" };
  }).filter(function (p) { return p.id && p.nom; });
}
function pharmaMouvements_() {
  return pharmaLire_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV).map(function (r) {
    return { quand: pharmaQuand_(r[0]), date: pharmaJour_(r[1]), id: String(r[2]), produit: String(r[3]), type: String(r[4]), quantite: Number(r[5]) || 0, unite: String(r[6]), ref: String(r[7] || ""), source: String(r[8] || ""), prenom: String(r[9] || ""),
      remarque: String(r[10] || ""), animal: String(r[11] || ""), lie: String(r[12] || ""), soin: String(r[13] || ""), detail: String(r[14] || "") };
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
  var d = pharmaDecompte_(pharmaLignesHorizon_(), pharmaProduits_(), refs, pharmaInventaires_(mouv), depuis, pharmaPoolAppli_(mouv));
  var lignes = d.sorties.map(function (s) {
    return [new Date(), "'" + s.date, s.id, s.produit, "sortie", s.quantite, s.unite, s.ref, s.source, "Horizon (décompte automatique)", "", s.animal || "", "", ""];
  }).concat(d.lies.map(function (l) {   // v0.6.0 : déjà sortie par l'appli → trace de quantité 0 (la ligne Horizon ne revient plus)
    return [new Date(), "'" + l.date, l.id, l.produit, "déjà compté (appli)", 0, "", l.ref, "Horizon " + l.date + " · " + l.animal + " · " + l.dose + " (déjà sorti par l'appli)", "Horizon (décompte automatique)", "", l.animal || "", l.appli, ""];
  }));
  if (lignes.length) {
    var sh = pharmaOnglet_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV);
    lignes.forEach(function (l) { while (l.length < PHARMA_ENTETES_MOUV.length) l.push(""); });
    sh.getRange(sh.getLastRow() + 1, 1, lignes.length, PHARMA_ENTETES_MOUV.length).setValues(casesApi_(lignes));
    pharmaOublierStock_();
  }
  return { sorties: d.sorties.length, inconnus: d.inconnus.length, retires: d.retires.length, deja_comptes_appli: d.lies.length, depuis: depuis };
}
/* ce qui reste « à vérifier » : lignes Horizon (produit inconnu, dose illisible), sorties de l'appli non convertibles, produits retirés saisis */
function pharmaRestes_(mouv, produits) {
  var depuis = pharmaDepuis_(mouv), inconnus = [], retires = [];
  if (depuis) {
    var refs = {}; mouv.forEach(function (m) { if (m.ref) refs[m.ref] = true; });
    var d = pharmaDecompte_(pharmaLignesHorizon_(), produits, refs, pharmaInventaires_(mouv), depuis, pharmaPoolAppli_(mouv));
    inconnus = d.inconnus; retires = d.retires;
  }
  var limite = pharmaDateDecalee_(-60);
  mouv.forEach(function (m) {
    var fiche = pharmaACompter_(m) ? (produits || []).filter(function (x) { return x.id === m.id; })[0] : null;
    if (fiche && pharmaConverti_(m, fiche)) return;                              // la fiche est complétée : comptée dans le stock
    if (m.type === "à vérifier" && !/^inv:/.test(m.ref) && m.date >= limite) inconnus.push({ ref: m.ref, date: m.date, animal: m.animal, produit: m.produit, dose: m.quantite ? m.quantite + " " + m.unite : "", raison: m.remarque || "quantité à vérifier" });
  });
  return { inconnus: inconnus, retires: retires };
}
/* inventaire : médicaments pas reconnus ou pas confirmés des 60 derniers jours (rien n'est compté ; la photo est dans « Photos ») */
function pharmaARanger_(mouv) {
  var limite = pharmaDateDecalee_(-60);
  return mouv.filter(function (m) { return m.type === "à vérifier" && /^inv:/.test(m.ref) && m.date >= limite; })
    .map(function (m) { return { date: m.date, prenom: m.prenom, produit: m.produit, quantite: m.quantite, unite: m.unite, raison: m.remarque }; });
}
function pharmaInconnus_(mouv, produits) { return pharmaRestes_(mouv, produits).inconnus; }
function pharmaDateDecalee_(jours) { var d = new Date(); d.setDate(d.getDate() + jours); return Utilities.formatDate(d, pharmaTz_(), "yyyy-MM-dd"); }

/* ---------- v0.6.0 : réglage « alerte sous le stock minimum » (sante.v6.alerte_stock_pour, défaut Xavier : décision de Kevin du 20/12) ---------- */
function pharmaAlerteStockListe_() {
  return String(pharmaReglage_("sante.v6.alerte_stock_pour", "Xavier") || "Xavier").split(/\s*[;,]\s*/).map(pharmaNorm_).filter(String);
}
function pharmaAlerteStockPour_(u) {
  var role = String((u && u.role) || ""), p = pharmaNorm_(u && u.prenom);
  return pharmaAlerteStockListe_().some(function (q) {
    if (q === "tous") return true;
    if (q === "kevin") return role === "kevin";
    if (q === "valideurs" || q === "valideur") return pharmaValideur_(u);
    if (q === "responsables" || q === "responsable") return role === "kevin" || role === "responsable" || (typeof estResponsableApi_ === "function" && estResponsableApi_(u));
    if (q === "salarie") return role === "salarie" || role === "responsable";
    return q === p;
  });
}
/* valeur « pour » de alerteApi_ : « valideurs » est remplacé par leurs prénoms */
function pharmaAlerteStockCible_() {
  var l = pharmaAlerteStockListe_(), out = [];
  l.forEach(function (q) {
    if ((q === "valideurs" || q === "valideur") && typeof santeValideurs_ === "function") santeValideurs_().forEach(function (v) { out.push(v); });
    else out.push(q);
  });
  return out.join(" ; ") || "xavier";
}
/* liste v6 en service : au moins une ligne synchronisée, et la santé v6 pas coupée (réglage sante.v6.ouvert_pour = non) */
function pharmaV6Actif_(produits) {
  if (/^non$/i.test(String(pharmaReglage_("sante.v6.ouvert_pour", "Kevin ; Xavier")).trim())) return false;
  return (produits || pharmaProduits_()).some(function (p) { return !!p.id6; });
}

/* ---------- v0.6.0 : sortie de stock d'une administration notée dans l'appli (appelée par Sante6.gs) ----------
   pharmaSortieSoin_(u, {ref, produit_id, produit_nom, quantite, unite, date, quand?, animal, soin}) → {ok, stock, sous_seuil, ...}
   - ref (« soin:<id>:<ligne>:<n> ») = clé : la même référence rejouée ne sort qu'UNE fois (file hors réseau, double touche) ;
   - quantité convertie dans l'unité de stock (mL → fraction de flacon…) ; pas convertible → ligne « à vérifier », rien n'est inventé
     (ok: true, decompte: false, a_verifier: true, raison) ;
   - déjà décompté par l'export Horizon (même produit, même animal, ± 1 jour) → ligne « déjà compté (Horizon) » de quantité 0 ;
   - passage sous le stock minimum (franchissement) → alerte orange à sante.v6.alerte_stock_pour, une seule tant qu'elle est ouverte. */
function pharmaSortieSoin_(u, o) {
  o = o || {};
  var ref = String(o.ref || "").slice(0, 120);
  if (!ref) throw new Error("Sortie de stock sans référence.");
  var produits = pharmaProduits_(), mouv = pharmaMouvements_();
  var chercher = function (id, nom) {
    var pr = id ? produits.filter(function (x) { return x.id6 === String(id) || x.id === String(id); })[0] : null;
    if (!pr && o.base_id) pr = produits.filter(function (x) { return x.id === String(o.base_id) && !x.id6; })[0];
    return pr || (nom ? pharmaTrouverProduit_(nom, produits) || pharmaChercherNom_(nom, produits.filter(function (x) { return x.retire; })) : null);
  };
  var pr = chercher(o.produit_id, o.produit_nom);
  var etatDe = function (m) { var e = pr ? pharmaStock_(produits.filter(function (x) { return x.id === pr.id; }), m)[0] : null; return e || null; };
  var deja = mouv.filter(function (m) { return m.ref === ref; })[0];
  if (deja) { var ed = etatDe(mouv); return { ok: true, deja: true, decompte: deja.type === "sortie" && deja.quantite > 0, a_verifier: deja.type === "à vérifier", stock: ed ? ed.stock : null, sous_seuil: !!ed && (ed.statut === "sous_seuil" || ed.statut === "rupture") }; }
  var jour = pharmaJour_(o.date) || pharmaAujourdhui_(), quand = new Date();
  if (o.quand) { var qd = new Date(o.quand); if (!isNaN(qd.getTime()) && qd.getTime() <= quand.getTime() + 300000) quand = qd; }
  var animal = String(o.animal || "").slice(0, 40), nom = String((pr && pr.nom) || o.produit_nom || o.produit_id || "").slice(0, 80);
  var source = "soin v6" + (animal ? " · " + animal : "") + (o.soin ? " · " + String(o.soin).slice(0, 40) : "");
  var sh = pharmaOnglet_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV), qte = Number(String(o.quantite === undefined || o.quantite === null ? "" : o.quantite).replace(",", ".")), unite = String(o.unite || "").trim();
  var ecrire = function (type, q, uniteStock, remarque, lie) { sh.appendRow([quand, "'" + jour, pr ? pr.id : String(o.produit_id || ""), nom, type, q, uniteStock, ref, source, (u && u.prenom) || "", remarque || "", animal, lie || "", String(o.soin || "").slice(0, 40)].map(caseApi_)); };
  var verifier = function (raison) {
    ecrire("à vérifier", qte > 0 ? qte : 0, unite, raison);
    pharmaOublierStock_();
    return { ok: true, decompte: false, a_verifier: true, raison: raison, stock: null, sous_seuil: false };
  };
  if (!pr) return verifier("produit pas dans la pharmacie (liste v6 à mettre à jour ?)");
  if (pr.actif === false && !(o.a_finir || pr.a_finir)) return verifier("produit retiré ou désactivé : sortie pas décomptée");
  /* déjà décompté par Horizon (le décompte est passé avant la remontée de l'appli) ? Cherché AVANT la conversion : une dose qu'on ne
     sait pas convertir ne doit pas non plus compter une 2e fois. Un produit à finir désactivé se compte quand même. */
  var liees = {}; mouv.forEach(function (m) { if (m.lie) liees[m.lie] = true; });
  var hz = mouv.filter(function (m) {
    return m.type === "sortie" && m.quantite > 0 && !/^soin:/.test(m.ref) && !liees[m.ref] && m.id === pr.id && pharmaJoursEntre_(m.date, jour) <= 1 && animal && pharmaMemeAnimal_(pharmaAnimalMouv_(m), animal);
  })[0];
  if (o.a_finir || pr.a_finir) pr.actif = true;
  var avant = etatDe(mouv);
  if (hz) {
    ecrire("déjà compté (Horizon)", 0, pr.unite, "déjà décompté par la ligne Horizon " + hz.ref, hz.ref);
    pharmaOublierStock_();
    return { ok: true, decompte: false, deja_horizon: true, stock: avant ? avant.stock : null, sous_seuil: !!avant && (avant.statut === "sous_seuil" || avant.statut === "rupture") };
  }
  if (!(qte > 0) || !unite) return verifier("quantité ou unité manquante");
  var dose = String(qte) + " " + unite, q = pharmaQuantite_(dose, pr);
  /* fiche de la base incomplète mais « 1 unité comptée = 1 flacon » : le conditionnement du paquet dit combien contient un flacon */
  if ((q === null || !(q > 0)) && o.meme_unite && o.conditionnement)
    q = pharmaQuantite_(dose, { nom: pr.nom, unite: o.conditionnement.unite || pr.unite, contenance: o.conditionnement.contenance, unite_contenance: o.conditionnement.unite_contenance });
  if (q === null || !(q > 0)) {
    var depuis = ""; mouv.forEach(function (m) { if (m.id === pr.id && (m.type === "inventaire" || m.type === "entrée") && String(m.quand) > depuis) depuis = String(m.quand); });
    var dejaDit = mouv.some(function (m) { return m.id === pr.id && pharmaACompter_(m) && String(m.quand) >= depuis; });
    var rep = verifier(PHARMA_A_COMPTER + " : " + pharmaRaison_(dose, pr));
    rep.contenance_a_compter = true;
    if (!dejaDit) pharmaMessageStock_(u, pr.nom + " : " + String(qte).replace(".", ",") + " " + unite + " sortis, contenance à compter.", "pharmacie?onglet=produits");
    return rep;
  }
  ecrire("sortie", q, pr.unite, "", "");
  mouv.push({ quand: pharmaQuand_(quand), date: jour, id: pr.id, produit: nom, type: "sortie", quantite: q, unite: pr.unite, ref: ref, source: source, prenom: "", remarque: "", animal: animal, lie: "", soin: "" });
  pharmaOublierStock_();
  var apres = etatDe(mouv), dessous = !!apres && (apres.statut === "sous_seuil" || apres.statut === "rupture"), alerte = false;
  if (dessous && !(avant && (avant.statut === "sous_seuil" || avant.statut === "rupture")) && typeof alerteApi_ === "function") {
    try {
      alerteApi_({ id: "pharma_seuil_v6_" + pr.id, niveau: "orange", pour: pharmaAlerteStockCible_(), module: "pharmacie", lien: "pharmacie?onglet=commande",
        texte: "Pharmacie : " + pr.nom + " sous le stock minimum (stock " + apres.stock + " " + pr.unite + ", minimum " + apres.seuil + ")" });
      /* v0.6.1 : l'alerte de stock sous le minimum arrive aussi dans « Messages » (urgente, pour Xavier) */
      destinatairesApi_(pharmaAlerteStockCible_()).forEach(function (q) {
        try { messageApi_("Appli", q, "URGENT : " + pr.nom + " sous le stock minimum (stock " + apres.stock + " " + pr.unite + ", minimum " + apres.seuil + ")", "pharmacie?onglet=commande", "pharmacie", { heures: true }); } catch (e3) { /* prénom inconnu */ }
      });
      alerte = true;
    } catch (e) { /* le stock est déjà à jour : l'alerte du matin (Ma journée) la montrera quand même */ }
  }
  return { ok: true, decompte: true, quantite: q, unite: pr.unite, stock: apres ? apres.stock : null, sous_seuil: dessous, alerte: alerte };
}

/* ---------- v0.6.0 : la liste des produits vient du paquet santé v6 ---------- */
/* mots de prix : jamais gardés (même règle que pharmacie.produit) ; une parenthèse « (facturé au mL) » est retirée du texte */
var PHARMA_MOTS_PRIX = /€|\bprix\b|co[uû]t|tarif|factur/i;
function pharmaSansPrix_(t) {
  var s = String(t === undefined || t === null ? "" : t).replace(/\s*\([^)]*(€|prix|co[uû]t|tarif|factur)[^)]*\)/ig, "").trim();
  return PHARMA_MOTS_PRIX.test(s) ? "" : s;
}
function pharmaUniteV6_(forme, texte) {
  var f = String(forme || "").trim(), t = pharmaNorm_(f);
  if (!t || /a completer/.test(t)) {
    var t2 = String(texte || "").trim(), m = /^([a-zà-ÿ]+)/i.exec(t2);
    if (!m || /^(a|à)$/i.test(m[1])) return "unité";
    f = m[1]; t = pharmaNorm_(f);
  }
  if (/dispositif/.test(t)) return "dispositif";
  if (/(^| )unite/.test(t)) return "unité";
  return f.toLowerCase().split(/[\s(]/)[0].replace(/s$/, "") || "unité";
}
function pharmaAliasDe_(nom) {
  var s = String(nom || "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim(), court = s.replace(/\s+\d[\d.,]*\s*(mg|g|ml|ui|%|µg).*$/i, "").trim(), out = [];
  [s, court].forEach(function (x) { if (x && pharmaNorm_(x) !== pharmaNorm_(nom) && out.indexOf(x) < 0) out.push(x); });
  return out;
}
/* un produit du paquet (forme du contrat D.2 : conditionnement {texte, unite, contenance, unite_contenance}, stock_minimum {texte, quantite})
   ou de pharmacie_48.json (conditionnement {texte, forme, nombre, unite}, stock_minimum {texte, nombre, au_besoin}) → ligne normalisée */
function pharmaV6Normaliser_(x) {
  x = x || {};
  var c = x.conditionnement || {}, sm = x.stock_minimum || {}, ancien = c.forme !== undefined || c.nombre !== undefined;
  var ctexte = pharmaSansPrix_(c.texte), stexte = pharmaSansPrix_(sm.texte);
  var forme = ancien ? c.forme : c.unite, cont = ancien ? c.nombre : c.contenance, uc = ancien ? c.unite : c.unite_contenance;
  var num = function (v) { var n = Number(String(v === undefined || v === null ? "" : v).replace(",", ".").replace(/\s/g, "")); return v === undefined || v === null || v === "" || isNaN(n) ? null : n; };
  var n = num(sm.quantite !== undefined ? sm.quantite : sm.nombre);
  var besoin = sm.au_besoin === true || /besoin/i.test(stexte);
  var retire = /^retir/.test(pharmaNorm_(x.statut)), aFinir = pharmaNorm_(x.statut) === "a finir";   // à finir : plus racheté, jamais rouge
  if (aFinir) { besoin = true; n = null; }
  var stk = x.stock || {};
  var remplace = x.remplace_par;
  if (typeof remplace === "string") remplace = [remplace]; else if (!Array.isArray(remplace)) remplace = [];
  remplace = remplace.map(function (r) { return typeof r === "string" ? r : (r && r.id) || ""; }).filter(String);
  var alias = [];
  (Array.isArray(x.noms_horizon) ? x.noms_horizon : String(x.noms_horizon || "").split(/\s*;\s*/)).concat(pharmaAliasDe_(x.nom), x.code ? [x.code] : []).forEach(function (a) { a = pharmaSansPrix_(a); if (a && alias.indexOf(a) < 0 && pharmaNorm_(a) !== pharmaNorm_(x.nom)) alias.push(a); });
  var aCompleterCond = /à compléter/i.test(String(c.texte || "")) || /\bou\b/.test(ctexte);   // « [À COMPLÉTER] » ou plusieurs tailles (plusieurs tailles de flacon)
  return { id6: String(x.id || ""), nom: pharmaSansPrix_(x.nom).slice(0, 80), retire: retire, unite: pharmaUniteV6_(forme, c.texte), contenance: num(cont), unite_contenance: String(uc || "").slice(0, 20),
    seuil: n === null ? 0 : n, au_besoin: besoin, seuil_a_completer: !retire && !besoin && n === null, contenance_a_completer: aCompleterCond && !retire && !aFinir,
    a_finir: aFinir, base_id: String(stk.base_id || ""), meme_unite: stk.meme_unite === true,
    alias: alias, remplace_par: remplace, remplace_texte: pharmaSansPrix_(x.remplace_texte || x.remplace_par_texte).slice(0, 300), stock_restant: pharmaSansPrix_(x.stock_restant_texte !== undefined ? x.stock_restant_texte : x.stock_restant).slice(0, 300),
    cond_texte: ctexte.slice(0, 200), seuil_texte: stexte.slice(0, 200) };
}
/* pharmaV6Synchroniser_(produits?) : les 48 produits gardés (conditionnement, stock minimum = seuil, « au besoin » = pas de stock permanent)
   et les retirés (« retiré → remplacé par ») entrent dans Pharmacie_produits. Sans argument : le paquet santé v6 du serveur.
   Rejouable : rien n'est supprimé ; le stock et les mouvements restent attachés à l'ancien Id ; l'unité d'un produit qui a déjà des
   mouvements ne change jamais (écart signalé) ; une ligne corrigée à la main après la dernière synchro garde ses valeurs. */
function pharmaV6Synchroniser_(produits, opts) {
  opts = opts || {};
  if (produits === undefined || produits === null) {
    if (typeof sante6Paquet_ !== "function") throw new Error("Paquet santé v6 absent : rien à synchroniser.");
    var paquet = sante6Paquet_();
    produits = paquet && paquet.produits;
  }
  var liste = Array.isArray(produits) ? produits : Object.keys(produits || {}).map(function (k) { var o = produits[k] || {}; if (!o.id) o.id = k; return o; });
  if (!liste.length) throw new Error("Aucun produit dans le paquet santé v6.");
  var sh = pharmaOnglet_(PHARMA_ONGLET_PRODUITS, PHARMA_ENTETES_PRODUITS), existants = pharmaProduits_(), mouv = pharmaMouvements_(), now = new Date();
  var avecMouv = {}; mouv.forEach(function (m) { if (PHARMA_TYPES_NEUTRES.indexOf(m.type) < 0) avecMouv[m.id] = true; });
  var stockPar = {}; pharmaStock_(existants, mouv).forEach(function (e) { stockPar[e.id] = e; });
  var rez = { ajoutes: 0, modifies: 0, retires: 0, inchanges: 0, total_gardes: 0, total_retires: 0, ecarts: [], conserves: [], retires_avec_stock: [], a_completer: { stock_minimum: [], conditionnement: [] } };
  var num = existants.reduce(function (m, x) { return Math.max(m, Number(String(x.id).replace(/\D/g, "")) || 0); }, 0), nouvelles = [], misesAJour = [], prises = {};
  liste.forEach(function (brut) {
    var n = pharmaV6Normaliser_(brut);
    if (!n.id6 || !n.nom) return;
    if (n.retire) rez.total_retires++; else rez.total_gardes++;
    var libre = function (x) { return !prises[x.id]; };
    var ex = existants.filter(function (x) { return x.id6 === n.id6; })[0]
      || (n.base_id ? existants.filter(function (x) { return libre(x) && !x.id6 && x.id === n.base_id; })[0] : null)
      || existants.filter(function (x) { return libre(x) && !x.id6 && (pharmaNorm_(x.nom) === pharmaNorm_(n.nom) || pharmaNorm_(x.nom).replace(/ /g, "") === pharmaNorm_(n.nom).replace(/ /g, "")); })[0];
    if (ex) prises[ex.id] = true;
    var statut6 = n.retire ? "retiré" : n.a_finir ? "à finir" : "gardé";
    if (!n.retire) {
      if (n.seuil_a_completer) rez.a_completer.stock_minimum.push(n.nom);
      if (n.contenance_a_completer || /à compléter/i.test(n.cond_texte)) rez.a_completer.conditionnement.push(n.nom);
    }
    if (!ex) {
      num++;
      var id = "PH" + ("00" + num).slice(-Math.max(3, String(num).length));
      nouvelles.push([id, n.nom, n.unite, n.contenance === null ? "" : n.contenance, n.unite_contenance, n.retire ? 0 : n.seuil, "", n.alias.join(" ; "), n.retire ? "non" : "oui", "", PHARMA_SYNCHRO, now,
        n.id6, statut6, n.au_besoin ? "oui" : "", n.seuil_a_completer ? "oui" : "", n.contenance_a_completer ? "oui" : "", n.remplace_par.join(" ; "), n.remplace_texte, n.stock_restant, n.cond_texte, n.seuil_texte, now]);
      rez.ajoutes++; if (n.retire) rez.retires++;
      return;
    }
    /* ligne existante : on garde l'Id, le stock visé, la remarque ; on corrige ce que le paquet dit */
    var l = [ex.id, ex.nom, ex.unite, ex.contenance, ex.unite_contenance, ex.seuil, ex.vise || "", ex.alias, ex.actif ? "oui" : "non", ex.remarque, ex.modifie_par, now,
      n.id6, statut6, n.au_besoin ? "oui" : "", n.seuil_a_completer ? "oui" : "", n.contenance_a_completer ? "oui" : "", n.remplace_par.join(" ; "), n.remplace_texte, n.stock_restant, n.cond_texte, n.seuil_texte, now];
    var avant = JSON.stringify([ex.id6, ex.statut6, ex.au_besoin, ex.seuil_a_completer, ex.contenance_a_completer, ex.remplace_par.join(" ; "), ex.remplace_texte, ex.stock_restant, ex.cond_texte, ex.seuil_texte, ex.actif, ex.unite, String(ex.contenance), ex.unite_contenance, ex.seuil, ex.alias]);
    var main = ex.id6 && ex.modifie_par && ex.modifie_par !== PHARMA_SYNCHRO && !opts.forcer;   // déjà synchronisée, puis corrigée à la main
    var stock = stockPar[ex.id];
    if (!n.retire) {
      if (main) rez.conserves.push(ex.nom);
      else {
        if (avecMouv[ex.id] && pharmaNorm_(ex.unite) !== pharmaNorm_(n.unite) && !n.meme_unite) rez.ecarts.push({ produit: ex.nom, champ: "unité de stock", garde: ex.unite, paquet: n.unite });   // l'historique du stock reste dans l'ancienne unité (et sa contenance)
        else { l[2] = n.unite; l[3] = n.contenance === null ? "" : n.contenance; l[4] = n.unite_contenance; }
        if (Number(ex.seuil) && Number(ex.seuil) !== n.seuil && ex.id6 === "") rez.ecarts.push({ produit: ex.nom, champ: "stock minimum", garde: ex.seuil, paquet: n.seuil });
        l[5] = n.seuil;
        if (n.alias.length) { var a0 = String(ex.alias || "").split(/\s*;\s*/).filter(String), tous = a0.slice(); n.alias.forEach(function (a) { if (!tous.some(function (y) { return pharmaNorm_(y) === pharmaNorm_(a); })) tous.push(a); }); l[7] = tous.join(" ; "); }
        if (ex.statut6 === "retire") l[8] = "oui";
        l[10] = PHARMA_SYNCHRO;
      }
      if (n.a_finir) l[8] = "oui";                                               // à finir : ses sorties doivent se compter
    } else {
      /* retiré : jamais supprimé. Désactivé, sauf s'il reste du stock compté (règle pour finir les stocks : réponse de Kevin à QK-03) */
      if (stock && stock.stock > 0) { rez.retires_avec_stock.push({ produit: ex.nom, stock: stock.stock, unite: ex.unite }); l[8] = "oui"; }
      else l[8] = "non";
      var aliasR = String(ex.alias || "").split(/\s*;\s*/).filter(String); n.alias.forEach(function (a) { if (!aliasR.some(function (y) { return pharmaNorm_(y) === pharmaNorm_(a); })) aliasR.push(a); }); l[7] = aliasR.join(" ; ");
      if (!ex.id6 || ex.statut6 !== "retire") rez.retires++;
    }
    var apres = JSON.stringify([l[12], pharmaNorm_(l[13]), l[14] === "oui", l[15] === "oui", l[16] === "oui", l[17], l[18], l[19], l[20], l[21], l[8] === "oui", l[2], String(l[3]), l[4], l[5], l[7]]);
    if (apres === avant) { rez.inchanges++; return; }
    rez.modifies++;
    misesAJour.push({ ligne: ex._ligne, valeurs: l });
  });
  misesAJour.forEach(function (m) { sh.getRange(m.ligne, 1, 1, m.valeurs.length).setValues(casesApi_([m.valeurs])); });
  if (nouvelles.length) sh.getRange(sh.getLastRow() + 1, 1, nouvelles.length, PHARMA_ENTETES_PRODUITS.length).setValues(casesApi_(nouvelles));
  pharmaOublierStock_();
  return rez;
}
function mod_pharmacie_v6_synchroniser_(u, p) {
  pharmaValideurSeul_(u);
  return pharmaV6Synchroniser_(null, { forcer: !!(p && p.forcer) && String(u.role) === "kevin" });
}

/* ---------- actions ---------- */
function pharmaNote_(e, pr, produits) {   // petite phrase sous le nom du produit
  if (pr && pr.retire) return pharmaRemplacement_(pr, produits).texte;
  if (pr && pr.a_finir) return "À finir, ne plus en racheter.";
  if (e.au_besoin) return "Pas de stock permanent : commandé au besoin.";
  if (e.seuil_a_completer) return "Stock minimum à compléter par Kevin.";
  return "";
}
function mod_pharmacie_etat_(u, p) {
  var produits = pharmaProduits_(), mouv = pharmaMouvements_(), etat = pharmaStock_(produits, mouv), val = pharmaValideur_(u), kevin = String(u.role) === "kevin";
  var par = {}; produits.forEach(function (x) { par[x.id] = x; });
  etat.forEach(function (e) { var note = pharmaNote_(e, par[e.id], produits); if (note) e.note = note; });
  var retiresListe = produits.filter(function (x) { return x.retire; }).map(function (x) {
    /* un retiré inactif n'est pas dans le stock : ce qu'il en reste = son dernier comptage, lu dans les mouvements */
    var r = pharmaRemplacement_(x, produits), st = pharmaStock_([{ id: x.id, nom: x.nom, unite: x.unite, retire: true }], mouv)[0];
    return { id: x.id, id6: x.id6, nom: x.nom, alias: x.alias, contenance: x.contenance, unite_contenance: x.unite_contenance, statut: r.statut, par: r.par, texte: r.texte, stock_restant: x.stock_restant,
      stock: st.stock, inventaire: st.inventaire, unite: x.unite };
  }).sort(function (a, b) { return a.nom.localeCompare(b.nom); });
  if (!val) {
    var compteur = pharmaCompteur_(u);
    var rep = { produits: etat.map(function (e) {
      var o = { id: e.id, nom: e.nom, unite: e.unite, stock: e.stock, seuil: e.seuil, statut: e.statut, au_besoin: e.au_besoin, retire: e.retire, note: e.note || "" }, pr = par[e.id];
      if (compteur && pr) { o.contenance = pr.contenance; o.unite_contenance = pr.unite_contenance; o.alias = pr.alias; o.cond_texte = pr.cond_texte; o.inventaire = e.inventaire; o.inventorie = e.inventorie; }
      return o;
    }), valideur: false };
    /* celui qui compte : ce qu'il faut pour compter (contenance, autres noms, retirés). Jamais les commandes ni les lignes à vérifier. */
    if (compteur) { rep.compteur = true; rep.inventaire_format = 2; rep.inventaire_mois = pharmaInventaireMois_();
      rep.retires = retiresListe.map(function (r) { return { id: r.id, nom: r.nom, alias: r.alias, contenance: r.contenance, unite_contenance: r.unite_contenance, unite: r.unite, texte: r.texte, inventaire: r.inventaire }; }); }
    return rep;
  }
  var cmds = pharmaCommandes_(), enCours = pharmaEnCours_(cmds);
  etat.forEach(function (e) {
    var pr = par[e.id]; if (!pr) return;
    e.contenance = pr.contenance; e.unite_contenance = pr.unite_contenance; e.alias = pr.alias; e.remarque = pr.remarque;
    e.cond_texte = pr.cond_texte; e.seuil_texte = pr.seuil_texte; e.contenance_a_completer = pr.contenance_a_completer;
  });
  var restes = pharmaRestes_(mouv, produits), v6 = produits.some(function (x) { return !!x.id6; });
  var aCompleter = produits.filter(function (x) { return !x.retire && x.id6 && (x.seuil_a_completer || x.contenance_a_completer); }).length;
  var synchro = ""; produits.forEach(function (x) { if (x.synchro > synchro) synchro = x.synchro; });
  return { produits: etat, valideur: true, compteur: true, inventaire_format: 2, a_ranger: pharmaARanger_(mouv).slice(-30), kevin: kevin, commande: pharmaCommande_(etat, enCours),
    commandes: cmds.filter(function (c) { return c.statut === "commandée"; }).map(function (c) { delete c._ligne; return c; }),
    inconnus: restes.inconnus.slice(-30), retires_horizon: restes.retires.slice(-30), retires: retiresListe,
    v6: { actif: v6, gardes: produits.filter(function (x) { return x.id6 && !x.retire; }).length, retires: retiresListe.length, a_completer: aCompleter, synchro: String(synchro).slice(0, 19) },
    inventaire_mois: pharmaInventaireMois_(), depuis: pharmaDepuis_(mouv),
    mouvements: mouv.slice(-40).reverse().map(function (m) { delete m.detail; return m; }), inactifs: produits.filter(function (x) { return !x.actif && !x.retire; }).map(function (x) { return { id: x.id, nom: x.nom }; }) };
}
function mod_pharmacie_produit_(u, p) {
  pharmaValideurSeul_(u);
  var nom = String(p.nom || "").trim().slice(0, 80);
  if (!nom) throw new Error("Nom du produit ?");
  if (/€|\bprix\b|co[uû]t|tarif/i.test(JSON.stringify(p))) throw new Error("Pas de prix dans la base de la ferme (Partie Kevin seulement).");
  var sh = pharmaOnglet_(PHARMA_ONGLET_PRODUITS, PHARMA_ENTETES_PRODUITS), produits = pharmaProduits_();
  var ex = produits.filter(function (x) { return x.id === String(p.id || "") || (!p.id && pharmaNorm_(x.nom) === pharmaNorm_(nom)); })[0];
  var suivant = produits.reduce(function (m, x) { var n = Number(String(x.id).replace(/\D/g, "")) || 0; return Math.max(m, n); }, 0) + 1;
  var id = ex ? ex.id : "PH" + ("00" + suivant).slice(-Math.max(3, String(suivant).length));
  var num = function (v) { var n = Number(String(v === undefined || v === null ? "" : v).replace(",", ".")); return isNaN(n) ? "" : n; };
  var ligne = [id, nom, String(p.unite || "flacon").slice(0, 20), num(p.contenance), String(p.unite_contenance || "").slice(0, 20), num(p.seuil), num(p.vise),
    String(p.alias || "").slice(0, 300), p.actif === false ? "non" : "oui", String(p.remarque || "").slice(0, 300), u.prenom, new Date()];
  /* v0.6.0 : « Au besoin » (pas de stock permanent) se règle à la main aussi ; les colonnes v6 ne sont pas touchées par ailleurs */
  var besoin = p.au_besoin === undefined ? (ex ? ex.au_besoin : false) : (p.au_besoin === true || /^(oui|vrai|true|1|on|x)$/i.test(String(p.au_besoin)));
  if (ex) { sh.getRange(ex._ligne, 1, 1, ligne.length).setValues(casesApi_([ligne])); sh.getRange(ex._ligne, 15, 1, 1).setValues(casesApi_([[besoin ? "oui" : ""]])); }
  else { sh.appendRow(ligne.concat(["", "", besoin ? "oui" : ""]).map(caseApi_)); }
  pharmaOublierStock_();
  return { enregistre: true, id: id };
}
/* ---------- inventaire V1 « Rien de faux » ----------
   pharmacie.inventaire {format: 2, inventaire, fini, comptes: [{id, nom, confirme, quantite, perimes, recompte, remarque, detail: [groupes],
     ajoute, compte_envoi, compte_le}]}   (ajoute : « Ajouter » à un comptage du même jour ; sinon refusé. Champ « ajoute » oublié mais
     compte_envoi, compte_le ou plusieurs groupes : même règle. « quantite » est toujours le total : le serveur n'additionne rien)
   → {enregistre, ecarts, gros_ecarts: [{id, produit, compte, calcule, unite}], prevenus: [prénoms], a_ranger: [noms], avertissements: [textes], crees: []}
   - confirme (« Oui, c'est lui », ou choisi dans la liste) + Id connu : ligne « inventaire » ; sinon ligne « à vérifier », jamais dans le stock ;
   - « quantite » ne contient PAS les périmés (« perimes », gardés dans le détail et la remarque) ;
   - fini : ligne dans Pharmacie_inventaires (l'inventaire du mois est fait) ; sans comptes : seulement cette ligne ;
   - même envoi reçu deux fois (Réf inv:<inventaire>:<produit>:<envoi>) : une seule ligne.
   Vieux téléphone (sans format) : comme avant, sauf les lignes venues d'une photo ou sans Id → « à vérifier » (le nom a pu être choisi tout seul). */
function pharmaTexte_(v, n) { return String(v === null || v === undefined ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/^[\s=+@-]+/, "").trim().slice(0, n); }
function pharmaCleEnvoi_(v) { return String(v || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 60); }
/* heure du geste : temps passé dans la file du téléphone (_envoi − _cree, même horloge) ; plus de 7 jours ou dans le futur → maintenant, « date à vérifier » */
function pharmaGeste_(p) {
  var c = Number(p && p._cree), e = Number(p && p._envoi), now = new Date();
  if (!(c > 0)) return { quand: now, douteux: false };
  var age = (e > 0 ? e : now.getTime()) - c;
  if (age < -300000 || age > 7 * 86400000) return { quand: now, douteux: true };
  return { quand: new Date(now.getTime() - Math.max(0, age)), douteux: false };
}
/* un vrai nombre, ou un texte qui n'est qu'un nombre (« 2,5 ») ; tableau, objet, vrai/faux, texte, vide → NaN (jamais 0) */
function pharmaNombre_(v) {
  if (typeof v === "number") return v;
  return typeof v === "string" && /^\s*\d+([.,]\d+)?\s*$/.test(v) ? Number(v.replace(",", ".")) : NaN;
}
/* pluriel à partir de 2 (même règle dans modules/pharmacie.js) ; ml, kg, UI… ne changent pas ; seau → seaux */
function pharmaPluriel_(u, n) {
  u = String(u || "");
  if (!(n >= 2) || /[sxz]$/.test(u) || /^(ml|cl|l|mg|g|kg|ui)$/i.test(u)) return u;
  return u + (/au$/.test(u) ? "x" : "s");
}
/* jour du comptage que « Ajouter » complète : la ligne déjà reçue (compte_envoi) ; sinon (encore en route) l'heure du téléphone
   (compte_le, même horloge que _cree) */
function pharmaJourBase_(c, p, mouv, inventaire, quand) {
  var fin = ":" + pharmaCleEnvoi_(c.compte_envoi), l = c.compte_envoi ? mouv.filter(function (m) { return m.type === "inventaire" && m.id === String(c.id) && m.ref === "inv:" + inventaire + ":" + c.id + fin; })[0] : null;
  if (l) return l.date;
  var age = Number(p._cree) - Number(c.compte_le);
  return Number(c.compte_le) > 0 && age >= 0 ? pharmaQuand_(new Date(quand.getTime() - age)).slice(0, 10) : "";
}
function pharmaDetail_(c, plus) {
  var date = function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? String(d) : ""; }, nb = function (v) { var x = pharmaNombre_(v); return isNaN(x) ? null : Math.round(x * 1000) / 1000; };
  var o = { flacons: (Array.isArray(c.detail) ? c.detail : []).slice(0, 40).map(function (g) {
    g = g || {};
    return { nb: nb(g.nb), entame: nb(g.entame), quantite: nb(g.quantite), perime_le: date(g.perime_le), perime: g.perime === true, ouvert_le: date(g.ouvert_le), photo: pharmaCleEnvoi_(g.photo).slice(0, 40), source: pharmaTexte_(g.source, 20) };
  }), perimes: nb(c.perimes) || 0 };
  for (var k in plus) o[k] = plus[k];
  return JSON.stringify(o);
}
function mod_pharmacie_inventaire_(u, p) {
  pharmaCompteurSeul_(u);
  var f2 = Number(p.format) >= 2, inventaire = pharmaCleEnvoi_(p.inventaire), envoi = pharmaCleEnvoi_(p._id) || Utilities.getUuid(), fini = f2 ? p.fini === true : true;
  var nombre = pharmaNombre_, vide = function (v) { return v === "" || v === null || v === undefined; };
  var bon = function (v) { var n = nombre(v); return n >= 0 && n <= 100000; };
  var comptes = (Array.isArray(p.comptes) ? p.comptes : []).filter(function (c) { return !!c; });
  comptes.forEach(function (c) { if ((vide(c.quantite) ? f2 && c.id && c.confirme === true : !bon(c.quantite)) || (!vide(c.perimes) && !bon(c.perimes))) throw new Error("Nombre illisible pour « " + (pharmaTexte_(c.nom, 80) || pharmaTexte_(c.id, 20) || "médicament pas reconnu") + " »."); });
  if (!f2) comptes = comptes.filter(function (c) { return (c.id || String(c.nom || "").trim()) && bon(c.quantite); });
  if (!comptes.length && !(f2 && fini)) throw new Error("Compte au moins un produit.");
  if (f2 && !inventaire) throw new Error("Inventaire sans numéro.");
  if (!f2 && !(p.photo && p.photo.base64) && !p.raison) throw new Error("Prends la photo de l'armoire, ou dis pourquoi tu ne peux pas.");
  if (!inventaire) inventaire = envoi;
  var produits = pharmaProduits_(), mouv = pharmaMouvements_(), g = pharmaGeste_(p), quand = pharmaQuand_(g.quand), jour = quand.slice(0, 10), douteux = g.douteux ? " · date à vérifier" : "";
  /* « Ajouter » ne complète qu'un comptage du MÊME jour : entre deux jours, des flacons ont pu servir (refusé avant d'écrire quoi que ce soit) */
  comptes.forEach(function (c) {
    var base;
    if (c.ajoute || (c.ajoute !== false && (c.compte_envoi || c.compte_le))) base = pharmaJourBase_(c, p, mouv, inventaire, g.quand);
    else {
      /* « ajoute » oublié : plusieurs groupes pour un produit déjà compté dans cet inventaire = un ajout */
      var avant = f2 && c.ajoute !== false && Array.isArray(c.detail) && c.detail.length > 1 ? mouv.filter(function (m) { return m.type === "inventaire" && m.id === String(c.id) && String(m.ref).indexOf("inv:" + inventaire + ":") === 0; }).pop() : null;
      if (!avant) return;
      base = avant.date;
    }
    if (base !== jour) throw new Error(base ? "Ce comptage date du " + base.slice(8, 10) + "/" + base.slice(5, 7) + ". Recompte tout ce produit." : "Je ne sais pas de quel jour date ce comptage. Recompte tout ce produit.");
  });
  var idPhoto = p.photo && p.photo.base64 && typeof photoApi_ === "function" ? photoApi_(u, p.photo, "pharmacie", "armoire") : "";
  var sh = comptes.length ? pharmaOnglet_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV) : null;
  var out = { enregistre: true, ecarts: [], gros_ecarts: [], prevenus: [], a_ranger: [], avertissements: [], photo: !!idPhoto, crees: [] };
  var ajouter = function (id, nom, type, q, unite, ref, source, remarque, detail) {
    sh.appendRow([g.quand, "'" + jour, id, nom, type, q, unite, ref, source, u.prenom, remarque, "", "", "", detail].map(caseApi_));
    mouv.push({ quand: quand, date: jour, id: id, produit: nom, type: type, quantite: q, unite: unite, ref: ref, source: source, prenom: u.prenom, remarque: remarque, animal: "", lie: "", soin: "", detail: detail });
  };
  var lignes = comptes.map(function (c) {
    var pr = c.id ? produits.filter(function (x) { return x.id === String(c.id); })[0] : null, remarque = pharmaTexte_(c.remarque, 500);
    return { c: c, pr: pr, remarque: remarque, raison: c.id && !pr ? "produit pas dans la liste de la pharmacie" : !pr ? "médicament pas reconnu" : (f2 ? c.confirme !== true : /\(photo\)\s*$/.test(remarque)) ? "nom pas confirmé par la personne" : "" };
  });
  lignes.forEach(function (l, i) {
    var c = l.c, pr = l.pr, remarque = l.remarque, raison = l.raison;
    /* le même produit deux fois dans un envoi : le dernier compte, et la réponse le dit */
    if (!raison && lignes.some(function (x, j) { return j > i && !x.raison && x.pr.id === pr.id; })) {
      var t = "compté deux fois : " + pr.nom + ", garde le dernier";
      if (out.avertissements.indexOf(t) < 0) out.avertissements.push(t);
      return;
    }
    var ref = "inv:" + inventaire + ":" + (raison ? "?" + (i + 1) : pr.id) + ":" + envoi;
    if (mouv.some(function (m) { return m.ref === ref; })) { out.deja = true; return; }   // même envoi déjà rangé (plus vieux que le cache de 6 h)
    if (raison) {
      var nomV = (pr && pr.nom) || pharmaTexte_(c.nom, 80);
      ajouter(pr ? pr.id : "", nomV, "à vérifier", bon(c.quantite) ? nombre(c.quantite) : 0, pr ? pr.unite : "", ref, "inventaire " + jour, raison + " : rien n'est compté" + (remarque ? " · " + remarque : "") + douteux, pharmaDetail_(c, {}));
      out.a_ranger.push(nomV || "médicament pas reconnu");
      return;
    }
    var q = Math.round(nombre(c.quantite) * 1000) / 1000, calcule = pharmaCalculeAu_(pr, mouv, quand, jour, inventaire), gros = pharmaGrosEcart_(q, calcule, pr);
    var avantGros = mouv.some(function (m) { return m.id === pr.id && m.type === "inventaire" && m.date === jour && String(m.ref).indexOf("inv:" + inventaire + ":") === 0 && /"gros_ecart":true/.test(m.detail); });
    ajouter(pr.id, pr.nom, "inventaire", q, pr.unite, ref, "inventaire " + jour + (idPhoto ? " (photo)" : ""), remarque + douteux, pharmaDetail_(c, { calcule: calcule, gros_ecart: gros, recompte: c.recompte === true }));
    if (calcule !== null && Math.abs(calcule - q) > 0.001) out.ecarts.push(pr.nom + " : compté " + q + ", calculé " + calcule);
    if (gros) out.gros_ecarts.push({ id: pr.id, produit: pr.nom, compte: q, calcule: calcule, unite: pr.unite });
    if (gros || avantGros) pharmaPrevenirEcart_(u, pr, q, calcule, c, gros, jour, quand).forEach(function (x) { if (out.prevenus.indexOf(x) < 0) out.prevenus.push(x); });
  });
  if (fini) pharmaClore_(u, p, inventaire, g.quand, jour, idPhoto, f2 ? null : { n: comptes.length - out.a_ranger.length, ecarts: out.ecarts }, mouv, douteux);
  out.fini = fini;
  pharmaOublierStock_();
  if (comptes.length) pharmaFermerAlertesStock_(u);
  return out;
}
/* gros écart : message dans l'appli au valideur, au nom de la personne qui a compté (sinon « Messages » le cache). Le valideur qui compte
   lui-même ne s'écrit pas. Un compte complété ensuite, qui n'est plus loin du calcul : message « finalement ». Jamais de mail. */
function pharmaPrevenirEcart_(u, pr, q, calcule, c, gros, jour, quand) {
  if (typeof santeMessageValideurs_ !== "function") return [];
  var v = typeof santeValideurs_ === "function" ? santeValideurs_().map(pharmaNorm_) : [];
  if (v.length && v.every(function (x) { return x === pharmaNorm_(u.prenom); })) return [];
  var fr = function (n) { return String(n).replace(".", ","); };
  var t = "Pharmacie, inventaire : " + pr.nom + ". Compté " + fr(q) + " " + pharmaPluriel_(pr.unite, q) + ", l'appli calculait " + fr(calcule) + "." + (Number(c.perimes) > 0 ? " En plus, périmé mis à part : " + fr(c.perimes) + "." : "") +
    (gros ? (c.recompte === true ? " Recompté : c'est bien ça." : " Pas recompté.") : " Ce n'est plus un gros écart (compte complété).") + " (" + u.prenom + ", le " + jour.split("-").reverse().join("/") + " à " + quand.slice(11, 16) + ")";
  try { return santeMessageValideurs_(t, "pharmacie?onglet=stock", u.prenom); } catch (e) { return []; }   // le comptage est déjà enregistré
}
/* « J'ai fini » : une ligne par inventaire (jamais deux pour le même numéro) */
function pharmaClore_(u, p, inventaire, quand, jour, idPhoto, ancien, mouv, douteux) {
  var marque = "inventaire " + inventaire, sh = ongletApi_(PHARMA_ONGLET_INV, PHARMA_ENTETES_INV);
  if (sh.getLastRow() > 1 && sh.getRange(2, 8, sh.getLastRow() - 1, 1).getValues().some(function (r) { return String(r[0]).split(" · ").indexOf(marque) >= 0; })) return;
  var n = ancien && ancien.n, ecarts = ancien && ancien.ecarts;
  if (!ancien) {
    var der = {}; mouv.forEach(function (m) { if (m.type === "inventaire" && String(m.ref).indexOf("inv:" + inventaire + ":") === 0) der[m.id] = m; });
    ecarts = []; n = Object.keys(der).length;
    Object.keys(der).forEach(function (k) { var d = {}; try { d = JSON.parse(der[k].detail || "{}"); } catch (e) { d = {}; } if (typeof d.calcule === "number" && Math.abs(d.calcule - der[k].quantite) > 0.001) ecarts.push(der[k].produit + " : compté " + der[k].quantite + ", calculé " + d.calcule); });
  }
  if (ancien && !n && !idPhoto) return;   // vieux téléphone, rien de sûr : l'inventaire du mois n'est pas fait
  sh.appendRow([quand, "'" + jour.slice(0, 7), u.prenom, idPhoto, pharmaTexte_(p.raison, 120), n, ecarts.join(" ; ").slice(0, 3000), marque + (p.remarque ? " · " + pharmaTexte_(p.remarque, 200) : "") + douteux].map(caseApi_));
}
/* le stock est remonté au-dessus du minimum (réception, inventaire) : l'alerte stockée « sous le stock minimum » est fermée */
function pharmaFermerAlertesStock_(u) {
  if (typeof alertesLignesApi_ !== "function" || typeof alerteFermerApi_ !== "function") return 0;
  var n = 0;
  try {
    var ouvertes = alertesLignesApi_().filter(function (a) { return a.statut === "ouverte" && /^pharma_seuil_v6_/.test(a.id); });
    if (!ouvertes.length) return 0;
    var etat = pharmaStock_(pharmaProduits_(), pharmaMouvements_()), sous = {};
    etat.forEach(function (e) { if (e.statut === "sous_seuil" || e.statut === "rupture") sous[e.id] = true; });
    ouvertes.forEach(function (a) { if (!sous[a.id.replace(/^pharma_seuil_v6_/, "")] && alerteFermerApi_(null, a.id)) n++; });
  } catch (e) { /* l'alerte restera ouverte : sans gravité */ }
  return n;
}
function mod_pharmacie_entree_(u, p) {
  pharmaValideurSeul_(u);
  var pr = pharmaProduits_().filter(function (x) { return x.id === String(p.id); })[0], q = Number(String(p.quantite || "").replace(",", "."));
  if (!pr) throw new Error("Produit inconnu.");
  if (!(q > 0) || q > 10000) throw new Error("Quantité reçue ?");
  pharmaOnglet_(PHARMA_ONGLET_MOUV, PHARMA_ENTETES_MOUV).appendRow([new Date(), "'" + pharmaAujourdhui_(), pr.id, pr.nom, p.type === "correction" ? "correction" : "entrée", p.type === "correction" ? Number(p.quantite) : q, pr.unite, "", String(p.source || "réception").slice(0, 120), u.prenom, String(p.remarque || "").slice(0, 200)].map(caseApi_));
  pharmaOublierStock_();
  pharmaFermerAlertesStock_(u);
  return { enregistre: true };
}
function mod_pharmacie_commander_(u, p) {
  pharmaValideurSeul_(u);
  var produits = pharmaProduits_(), sh = ongletApi_(PHARMA_ONGLET_CMD, PHARMA_ENTETES_CMD), auj = pharmaAujourdhui_(), lignes = [];
  (p.lignes || []).forEach(function (l) {
    var pr = produits.filter(function (x) { return x.id === String(l.id); })[0], q = Number(String(l.quantite || "").replace(",", "."));
    if (!pr || !(q > 0)) return;
    var id = "C" + Utilities.getUuid().slice(0, 8).toUpperCase();
    sh.appendRow([id, new Date(), u.prenom, pr.id, pr.nom, q, pr.unite, "commandée", "'" + auj, "", String(p.remarque || "").slice(0, 200)].map(caseApi_));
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
  var dest = typeof santeMessageValideurs_ === "function" ? santeMessageValideurs_("Pharmacie : " + nom + " – " + texte + " (signalé par " + u.prenom + ").", "pharmacie?onglet=commande", u.prenom) : [];   // v0.6.1 : au nom de la personne (visible dans Messages)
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
  if (!val && !(pharmaV6Actif_() && pharmaAlerteStockPour_(u))) return { alertes: [] };
  var produits = pharmaProduits_();
  if (!produits.length) return { alertes: [] };
  var mouv = pharmaMouvements_(), etat = pharmaStock_(produits, mouv), restes = pharmaRestes_(mouv, produits), v6 = pharmaV6Actif_(produits);
  var aCompleter = produits.filter(function (x) { return !x.retire && x.id6 && (x.seuil_a_completer || x.contenance_a_completer); }).length;
  var l = pharmaAlertes_(u, etat, pharmaEnCours_(pharmaCommandes_()), pharmaInventaireMois_(), restes.inconnus.length, val,
    { v6: v6, stock: pharmaAlerteStockPour_(u), retires: restes.retires.length, a_completer: aCompleter, kevin: String(u.role) === "kevin" });
  /* v0.6.0 : une alerte stockée (envoyée par pharmaSortieSoin_) déjà ouverte pour cette personne n'est pas montrée deux fois dans « Ma journée » */
  if (v6 && typeof alertesPourApi_ === "function") {
    var ouvertes = {}; try { alertesPourApi_(u).forEach(function (a) { ouvertes[a.id] = true; }); } catch (e) { /* rien */ }
    l = l.filter(function (a) { return !/^pharma_seuil_(?!v6_)/.test(a.id) || !ouvertes["pharma_seuil_v6_" + a.id.replace(/^pharma_seuil_/, "")]; });
  }
  return { alertes: l };
}
/* Rôles par défaut (mêmes que modules/pharmacie.js) : salariés (lecture du stock, signaler), Kevin. Une case cochée par Kevin passe avant. */
function mod_pharmacie_roles_() { return ["salarie", "kevin"]; }
