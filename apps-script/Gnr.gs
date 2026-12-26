/* =====================================================================
   Module GNR – API (Arvorik v0.4). Fichier « Gnr » du script de la BASE de la ferme.
   Actions appelées par le socle : gnr.<action> -> mod_gnr_<action>_(u, p)
     donnees, plein, plein_modifier (Kevin), listes (Kevin), controle (Kevin), reprise (Kevin)
   Onglets : Gnr_pleins, Gnr_machines (listes chauffeurs / machines / codes travaux / carnets).
   Réceptions (G4) : PAS saisies dans l'appli. Claude Arvorik les saisit dans la Partie Kevin (avec le prix)
     depuis les factures myKinexo. Pour Kevin, cette API relit les LITRES seulement dans la Partie Kevin
     (action « gnr_receptions », jeton de la base dans la propriété de script PK_JETON_FERME, adresse dans PK_API_URL).
     Rien n'est gardé dans la base.
   Alertes (G6) : écart index cuve / pleins, plein oublié, L/h anormal → message à Kevin (messageApi_ du socle).
   Photos : Drive, dossier « Arvorik – Photos GNR » (jamais sur GitHub).
   AUCUN prix ni montant ici. Aucune donnée réelle : heures et index de départ sont saisis par Kevin.
   Utilise ongletApi_(), journalApi_(), reglageApi_() et messageApi_() de Api.gs (s'ils existent).
   ===================================================================== */
var GNR_PLEINS = "Gnr_pleins";
var GNR_RECEPTIONS = "Gnr_receptions";
var GNR_MACHINES = "Gnr_machines";
var GNR_DOSSIER_PHOTOS = "Arvorik – Photos GNR";
var GNR_COL_PLEINS = ["id", "horodatage", "date", "chauffeur", "saisi_par", "machine", "machine_autre", "heures", "litres_gnr",
  "plein_complet", "adblue_l", "adblue_plein", "index_cuve_apres", "travail_avant", "travail_apres", "remarque",
  "photo_pompe", "photo_heures", "raison_sans_photo_pompe", "raison_sans_photo_heures", "lu_pompe", "lu_heures", "choix_exemple",
  "confirme", "alertes", "statut", "source", "modifie", "chiffres_corriges"];   // nouvelles colonnes : toujours à la fin
var GNR_COL_RECEPTIONS = ["id", "horodatage", "date", "produit", "fournisseur", "numero_bon", "litres_livres", "index_cuve_apres",
  "photo_bon", "raison_sans_photo", "saisi_par", "remarque", "statut"];
var GNR_COL_LISTES = ["liste", "code", "libelle", "nom", "immat", "reservoir_gnr", "reservoir_adblue", "heures_debut", "alias", "actif", "note",
  "du", "au", "index_debut"];
var GNR_TEXTE = ["id", "date", "chauffeur", "machine", "code", "numero_bon", "immat", "lu_pompe", "lu_heures"];   // colonnes gardées en texte
/* Seuils : réglages de Kevin (Administration › Réglages, clés gnr.gnr_*), sinon valeur proposée. */
function gnrReglage_(cle, defaut) { return typeof reglageApi_ === "function" ? reglageApi_("gnr." + cle, defaut) : defaut; }
function gnrSeuils_() {
  return { tolerance: gnrReglage_("gnr_tolerance_index", 5), seuil: gnrReglage_("gnr_seuil_conso", 40) / 100,
    saut: gnrReglage_("gnr_saut_heures", 300), alertes: String(gnrReglage_("gnr_alertes", "toutes")) };
}

/* Listes du carnet n°1 (18/10/2026). Kevin les change dans l'appli (onglet Réglages du module, G5).
   Immatriculations, noms de famille, heures et index de départ volontairement vides (dépôt public) :
   Kevin les saisit dans Réglages ou importe « gnr_reglages_initiaux.csv » (hors dépôt). */
var GNR_DEFAUT = {
  chauffeurs: [["KD", "Kevin"], ["KB", "Kerian"], ["GR", "Gilbert"], ["MG", "Mathéo", "Matteo"], ["NP", "Nathan"], ["AR", "Alexis"],
    ["ET", "Élise"], ["XD", "Xavier"], ["AD", "Alexandre"], ["JH", "Juliette"], ["BS", "Bérenger"], ["BC", "Baptiste"]],
  machines: [["6R1", "John Deere 6R250", "", 410, 25, ""], ["6R2", "John Deere 6R250", "", 410, 25, ""],
    ["6R3", "John Deere 6R250", "", 410, 25, ""], ["155", "John Deere 6155R", "", 270, 16, ""],
    ["120", "John Deere 6120R", "", 195, 13, ""], ["T7", "New Holland T7.190", "", 330, 48, ""],
    ["T6", "New Holland T6 (6 cyl.)", "", 227, 37, ""], ["T5", "New Holland T5.100", "", 174, "", ""],
    ["542", "JCB 542-70 (télescopique)", "", 169, 21, ""], ["525", "JCB 525-60 (télescopique)", "", 75, "", ""],
    ["845", "Case IH 845 XL", "", 106, "", ""], ["633", "International 633", "", 70, "", "", "réservoir 60-70 L"],
    ["FIAT", "Fiat 65-66", "", 73, "", ""], ["CVX", "Case IH Puma 160 CVX (Bérenger)", "", 330, 48, ""],
    ["TAT", "Mélangeuse automotrice Tatoma 22 m3", "", 250, "", ""], ["AUT", "Autre machine (écrire laquelle)", "", "", "", ""]],
  travaux: [["ENM", "Ensilage maïs"], ["ENH", "Ensilage herbe"], ["FAU", "Fauche"], ["FAN", "Fanage / andainage"], ["PRE", "Pressage"],
    ["PAI", "Paillage"], ["DIS", "Désilage / distribution"], ["RAC", "Raclage / curage"], ["LIS", "Épandage lisier"], ["DIG", "Épandage digestat"],
    ["FUM", "Fumier"], ["MET", "Chargement méthaniseur"], ["LAB", "Labour"], ["DEC", "Déchaumage / travail sol"], ["SEM", "Semis"],
    ["PUL", "Pulvérisation"], ["ENG", "Engrais"], ["TRA", "Transport / route"], ["MAN", "Manutention"], ["DIV", "Divers"]]
};

/* ---------- actions ---------- */
function mod_gnr_donnees_(u, p) {
  gnrAutorise_(u);
  var out = gnrListes_();
  out.pleins = gnrLire_(GNR_PLEINS, GNR_COL_PLEINS).map(gnrPleinSortie_);
  if (gnrEstKevin_(u)) { var rec = gnrReceptions_(); out.receptions = rec.lignes; if (rec.etat) out.receptionsEtat = rec.etat; }
  else out.receptions = [];
  return out;
}

function mod_gnr_plein_(u, p) {
  gnrAutorise_(u);
  return gnrVerrou_(function () {
    var sh = gnrOnglet_(GNR_PLEINS, GNR_COL_PLEINS);
    var tous = gnrLire_(GNR_PLEINS, GNR_COL_PLEINS);
    var id = String(p.id || "").slice(0, 40) || ("g" + new Date().getTime());
    var deja = tous.filter(function (x) { return String(x.id) === id; })[0];
    if (deja) return { plein: gnrPleinSortie_(deja), doublon: true };   // renvoi de la file hors réseau : pas de double
    var L = gnrListes_();
    var pl = gnrPleinEntree_(p);
    pl.id = id;
    pl.chauffeur = gnrCodeDe_(u.prenom, L.chauffeurs);   // v0.4 (G1) : plus de choix « chauffeur » : c'est la personne connectée ; Kevin corrige après (plein_modifier)
    var a = gnrAnalyse_(pl, tous.map(gnrPleinSortie_), L.machines, gnrIndexDebut_(L.carnets, pl.date));
    if (a.erreurs.length) throw new Error(a.erreurs.join(" "));
    var photoPompe = gnrPhoto_(p.photo_pompe, pl.date + " " + pl.machine + " pompe");
    var photoHeures = gnrPhoto_(p.photo_heures, pl.date + " " + pl.machine + " heures");
    var ligne = {
      id: id, horodatage: new Date(), date: pl.date, chauffeur: pl.chauffeur, saisi_par: u.prenom, machine: pl.machine, machine_autre: pl.machine_autre,
      heures: gnrVide_(pl.heures), litres_gnr: pl.litres_gnr, plein_complet: pl.plein_complet ? "oui" : "non", adblue_l: gnrVide_(pl.adblue_l),
      adblue_plein: pl.adblue_plein ? "oui" : "", index_cuve_apres: pl.index_cuve_apres, travail_avant: pl.travail_avant, travail_apres: pl.travail_apres,
      remarque: pl.remarque, photo_pompe: photoPompe, photo_heures: photoHeures,
      raison_sans_photo_pompe: photoPompe ? "" : gnrTexte_(p.raison_sans_photo_pompe, 200), raison_sans_photo_heures: photoHeures ? "" : gnrTexte_(p.raison_sans_photo_heures, 200),
      lu_pompe: gnrTexte_(p.lu_pompe, 100), lu_heures: gnrTexte_(p.lu_heures, 40), choix_exemple: gnrTexte_(p.choix_exemple, 200),
      confirme: gnrTexte_([].concat(p.confirme || []).join(" / "), 500), alertes: a.alertes.join(" / "), statut: a.alertes.length ? "alerte" : "ok",
      source: "appli", modifie: "", chiffres_corriges: gnrTexte_([].concat(p.chiffres_corriges || []).join(" / "), 200)
    };
    sh.appendRow(GNR_COL_PLEINS.map(function (k) { return ligne[k] === undefined ? "" : ligne[k]; }).map(caseApi_));
    gnrJournal_(u, "gnr.plein", pl.machine + " " + pl.litres_gnr + " L index " + pl.index_cuve_apres + (a.alertes.length ? " ALERTE" : ""));
    var prevenu = false;
    if (a.alertes.length && typeof messageApi_ === "function") {   // G6 : message à Kevin, une fois, au moment où le plein arrive
      try { messageApi_(u.prenom, "kevin", "GNR " + (pl.machine === "AUT" ? pl.machine_autre : pl.machine) + " le " + pl.date.slice(8, 10) + "/" + pl.date.slice(5, 7) + " (" + (pl.chauffeur || u.prenom) + ") : " + a.alertes.join(" / "), "gnr?onglet=controle", "gnr"); prevenu = true; } catch (e) { /* le plein est enregistré quand même */ }
    }
    return { plein: gnrPleinSortie_(ligne), alertes: a.alertes, kevinPrevenu: prevenu };
  });
}

function mod_gnr_plein_modifier_(u, p) {
  gnrKevin_(u);
  return gnrVerrou_(function () {
    var sh = gnrOnglet_(GNR_PLEINS, GNR_COL_PLEINS);
    var v = sh.getDataRange().getValues(), col = gnrColonnes_(v[0]);
    for (var r = 1; r < v.length; r++) {
      if (String(v[r][col.id]) !== String(p.id)) continue;
      var avant = {};
      GNR_COL_PLEINS.forEach(function (k) { if (col[k] != null) avant[k] = v[r][col[k]]; });
      var champs = ["date", "chauffeur", "machine", "machine_autre", "heures", "litres_gnr", "plein_complet", "adblue_l", "adblue_plein",
        "index_cuve_apres", "travail_avant", "travail_apres", "remarque", "statut"];
      var nouv = gnrPleinEntree_(Object.assign(gnrPleinSortie_(avant), p));
      if (p.statut === "annulé" || p.statut === "ok" || p.statut === "à vérifier") nouv.statut = p.statut;
      if (nouv.statut !== "annulé") {
        var L = gnrListes_();
        var autres = gnrLire_(GNR_PLEINS, GNR_COL_PLEINS).map(gnrPleinSortie_).filter(function (x) { return String(x.id) !== String(p.id); });
        var a = gnrAnalyse_(nouv, autres, L.machines, gnrIndexDebut_(L.carnets, nouv.date));
        if (a.erreurs.length) throw new Error(a.erreurs.join(" "));
      }
      champs.forEach(function (k) {
        if (p[k] === undefined || col[k] == null) return;
        var val = nouv[k];
        if (k === "plein_complet") val = val ? "oui" : "non";
        if (k === "adblue_plein") val = val ? "oui" : "";
        sh.getRange(r + 1, col[k] + 1).setValue(caseApi_(val == null ? "" : val));
      });
      var trace = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm") + " " + u.prenom;
      sh.getRange(r + 1, col.modifie + 1).setValue(caseApi_(String(avant.modifie || "") + (avant.modifie ? " | " : "") + trace));
      gnrJournal_(u, "gnr.plein_modifier", p.id + (p.statut ? " statut " + p.statut : ""));
      return { plein: gnrPleinSortie_(Object.assign(avant, nouv)) };
    }
    throw new Error("Ligne introuvable.");
  });
}

/* G4 : plus de saisie des réceptions dans la base de la ferme (ni par un salarié, ni par Kevin).
   Claude Arvorik les saisit dans la Partie Kevin (avec le prix), depuis les factures myKinexo. */
function mod_gnr_reception_(u, p) {
  throw new Error("Les réceptions de gasoil sont saisies par Claude Arvorik dans la Partie Kevin (factures myKinexo).");
}

/* Réceptions pour l'onglet de Kevin : relues à chaque appel dans la Partie Kevin, LITRES SEULEMENT.
   Rien n'est écrit dans la base. Toute autre colonne (prix, montant…) est jetée ici aussi, par sécurité. */
var GNR_REC_GARDE = ["id", "date", "produit", "fournisseur", "numero_bon", "litres_livres", "statut", "source"];
function gnrReceptions_() {
  var pr = PropertiesService.getScriptProperties();
  var url = String(pr.getProperty("PK_API_URL") || "").trim(), jeton = String(pr.getProperty("PK_JETON_FERME") || "").trim();
  var anciennes = SpreadsheetApp.getActive().getSheetByName(GNR_RECEPTIONS) ? gnrLire_(GNR_RECEPTIONS, GNR_COL_RECEPTIONS).map(function (r) {
    var o = gnrReceptionSortie_(r); o.source = "base (v0.3)"; return o; }) : [];
  if (!url || !jeton) return { lignes: anciennes.map(gnrRecPropre_), etat: "Partie Kevin pas branchée : mettre PK_API_URL et PK_JETON_FERME dans les propriétés du script de la base." };
  try {
    var r = UrlFetchApp.fetch(url, { method: "post", contentType: "text/plain;charset=utf-8", muteHttpExceptions: true, followRedirects: true,
      payload: JSON.stringify({ action: "gnr_receptions", jeton: jeton }) });
    var j = JSON.parse(r.getContentText());
    if (!j || !j.ok) return { lignes: anciennes.map(gnrRecPropre_), etat: "Partie Kevin : " + String((j && j.erreur) || "réponse illisible").slice(0, 200) };
    return { lignes: anciennes.concat(j.lignes || []).map(gnrRecPropre_) };
  } catch (e) {
    return { lignes: anciennes.map(gnrRecPropre_), etat: "Partie Kevin injoignable pour l'instant." };
  }
}
function gnrRecPropre_(r) {
  var o = {};
  GNR_REC_GARDE.forEach(function (k) { o[k] = r[k] === undefined || r[k] === null ? "" : r[k]; });
  o.date = gnrDate_(o.date); o.litres_livres = gnrNombre_(o.litres_livres);
  ["fournisseur", "numero_bon", "statut", "source", "produit"].forEach(function (k) { o[k] = gnrTexte_(o[k], 80).replace(/[0-9]+[.,][0-9]{2}\s*(\u20ac|eur)|\u20ac/gi, ""); });
  return o;
}

function mod_gnr_listes_(u, p) {
  gnrKevin_(u);
  return gnrVerrou_(function () {
    var lignes = [];
    (p.chauffeurs || []).forEach(function (c) { if (c.code) lignes.push(["chauffeur", gnrCode_(c.code), gnrTexte_(c.prenom, 40), gnrTexte_(c.nom, 60), "", "", "", "", gnrTexte_(c.alias, 80), c.actif === false ? "non" : "oui", "", "", "", ""]); });
    (p.machines || []).forEach(function (m) {
      if (m.code) lignes.push(["machine", gnrCode_(m.code), gnrTexte_(m.nom, 80), "", gnrTexte_(m.immat, 20), gnrVide_(gnrNombre_(m.resGnr)), gnrVide_(gnrNombre_(m.resAdblue)),
        gnrVide_(gnrNombre_(m.heuresDebut)), "", m.actif === false ? "non" : "oui", gnrTexte_(m.note, 80), "", "", ""]);
    });
    (p.travaux || []).forEach(function (t) { if (t.code) lignes.push(["travail", gnrCode_(t.code), gnrTexte_(t.nom, 60), "", "", "", "", "", "", t.actif === false ? "non" : "oui", "", "", "", ""]); });
    (p.carnets || []).forEach(function (c) {
      var du = gnrDate_(c.du), n = gnrNombre_(c.numero);
      if (!du || n == null) return;
      var idx = gnrNombre_(c.indexDebut);
      if (idx != null && (idx < 0 || idx > 99999999)) throw new Error("Index de départ du carnet n°" + n + " impossible.");
      lignes.push(["carnet", String(n), "Carnet n°" + n, "", "", "", "", "", "", "oui", "", du, gnrDate_(c.au), gnrVide_(idx)]);
    });
    if (!lignes.some(function (l) { return l[0] === "machine"; })) throw new Error("Il faut au moins une machine.");
    var sh = gnrOnglet_(GNR_MACHINES, GNR_COL_LISTES);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, GNR_COL_LISTES.length).clearContent();
    sh.getRange(2, 1, lignes.length, GNR_COL_LISTES.length).setValues(casesApi_(lignes));
    gnrJournal_(u, "gnr.listes", lignes.length + " lignes");
    return { n: lignes.length };
  });
}

/* Contrôle en fin de carnet : A = index fin − index début ; B = litres notés ; écart = A − B. */
function mod_gnr_controle_(u, p) {
  gnrKevin_(u);
  var du = gnrDate_(p.du) || "2000-01-01", au = gnrDate_(p.au) || gnrDate_(new Date());
  var pleins = gnrLire_(GNR_PLEINS, GNR_COL_PLEINS).map(gnrPleinSortie_).filter(function (x) { return x.statut !== "annulé"; });
  var debut = null, fin = null, B = 0, n = 0;
  pleins.forEach(function (x) {
    if (x.index_cuve_apres != null && x.date < du && (debut == null || x.index_cuve_apres > debut)) debut = x.index_cuve_apres;
    if (x.date >= du && x.date <= au) {
      n++; B += x.litres_gnr || 0;
      if (x.index_cuve_apres != null && (fin == null || x.index_cuve_apres > fin)) fin = x.index_cuve_apres;
    }
  });
  if (debut == null) debut = gnrNombre_(p.indexDebut) != null ? gnrNombre_(p.indexDebut) : gnrIndexDebut_(gnrListes_().carnets, du);
  if (fin == null) fin = debut;
  if (debut == null) return { du: du, au: au, indexDebut: null, indexFin: fin, A: null, B: B, ecart: null, n: n, manque: "Index de départ du carnet à saisir (Réglages)." };
  return { du: du, au: au, indexDebut: debut, indexFin: fin, A: fin - debut, B: B, ecart: fin - debut - B, n: n };
}

/* Reprise d'un carnet papier (lignes préparées par l'appli à partir du CSV). */
function mod_gnr_reprise_(u, p) {
  gnrKevin_(u);
  return gnrVerrou_(function () {
    var sh = gnrOnglet_(GNR_PLEINS, GNR_COL_PLEINS);
    var ids = Object.create(null);
    gnrLire_(GNR_PLEINS, GNR_COL_PLEINS).forEach(function (x) { ids[String(x.id)] = true; });
    var lignes = [];
    (p.pleins || []).slice(0, 500).forEach(function (x) {
      var id = String(x.id || "").slice(0, 40);
      if (!id || ids[id]) return;
      var pl = gnrPleinEntree_(x);
      if (!pl.date || !(pl.litres_gnr > 0)) return;
      ids[id] = true;
      var l = {
        id: id, horodatage: new Date(), date: pl.date, chauffeur: pl.chauffeur, saisi_par: "reprise " + u.prenom, machine: pl.machine, machine_autre: pl.machine_autre,
        heures: gnrVide_(pl.heures), litres_gnr: pl.litres_gnr, plein_complet: pl.plein_complet ? "oui" : "non", adblue_l: gnrVide_(pl.adblue_l), adblue_plein: pl.adblue_plein ? "oui" : "",
        index_cuve_apres: gnrVide_(pl.index_cuve_apres), travail_avant: pl.travail_avant, travail_apres: pl.travail_apres, remarque: pl.remarque,
        statut: x.statut === "à vérifier" ? "à vérifier" : "ok", source: gnrTexte_(p.source || "carnet papier", 40)
      };
      lignes.push(GNR_COL_PLEINS.map(function (k) { return l[k] === undefined ? "" : l[k]; }));
    });
    if (lignes.length) sh.getRange(sh.getLastRow() + 1, 1, lignes.length, GNR_COL_PLEINS.length).setValues(casesApi_(lignes));
    gnrJournal_(u, "gnr.reprise", lignes.length + " pleins");
    return { ajoutes: lignes.length };
  });
}

/* ---------- contrôles d'un plein (même logique que modules/gnr.js, en plus court) ---------- */
function gnrAnalyse_(p, autres, machines, indexDebut) {
  var err = [], al = [], S = gnrSeuils_();
  var GNR_TOLERANCE = S.tolerance, GNR_SEUIL_CONSO = S.seuil, GNR_SAUT_HEURES = S.saut;
  var m = machines.filter(function (x) { return x.code === p.machine; })[0];
  if (!p.date) err.push("Note la date.");
  if (!p.machine) err.push("Choisis la machine.");
  if (!(p.litres_gnr > 0) || p.litres_gnr > 2000) err.push("Litres GNR manquants ou impossibles.");
  if (m && m.resGnr && p.litres_gnr > m.resGnr) err.push("Un plein ne peut pas dépasser le réservoir : " + m.resGnr + " L pour " + m.code + ".");
  if (m && m.resAdblue && p.adblue_l > m.resAdblue) err.push("AdBlue : le réservoir fait " + m.resAdblue + " L.");
  if (p.index_cuve_apres == null) err.push("Index TOTAL de la cuve manquant.");
  var av = autres.filter(function (x) { return x.statut !== "annulé"; }).sort(gnrTri_);
  if (p.index_cuve_apres != null && p.litres_gnr > 0) {
    var prec = null, pos = -1, dernier = null;
    av.forEach(function (x, i) {
      if (x.index_cuve_apres == null) return;
      if (dernier == null || x.index_cuve_apres > dernier) dernier = x.index_cuve_apres;
      if (x.index_cuve_apres < p.index_cuve_apres && (prec == null || x.index_cuve_apres > prec)) { prec = x.index_cuve_apres; pos = i; }
    });
    if (prec == null && indexDebut != null && indexDebut < p.index_cuve_apres) prec = indexDebut;
    if (dernier != null && p.index_cuve_apres <= dernier) al.push("Index " + p.index_cuve_apres + " pas plus grand que le dernier noté (" + dernier + ").");
    else if (prec != null && S.alertes !== "aucune") {
      var sans = av.slice(pos + 1).filter(function (x) { return x.index_cuve_apres == null && x.date <= p.date; }).reduce(function (s, x) { return s + (x.litres_gnr || 0); }, 0);
      var ecart = (p.index_cuve_apres - prec) - (p.litres_gnr + sans);
      if (ecart > GNR_TOLERANCE) al.push("Plein oublié ? La cuve a donné " + ecart + " L de plus que les pleins notés.");
      else if (-ecart > GNR_TOLERANCE) al.push("Écart de cuve : " + (-ecart) + " L notés en trop par rapport à l'index.");
    }
  }
  var memesTous = av.filter(function (x) { return x.machine === p.machine && p.machine !== "AUT"; });
  var memes = memesTous.filter(function (x) { return x.heures != null; });
  var pm = memes.length ? memes[memes.length - 1] : null;
  if (p.heures != null && pm) {
    var dh = p.heures - pm.heures;
    var litres = p.litres_gnr + memesTous.slice(memesTous.indexOf(pm) + 1).reduce(function (s, x) { return s + (x.litres_gnr || 0); }, 0);
    if (dh < 0) al.push("Heures " + p.heures + " plus petites que le dernier plein de " + p.machine + " (" + pm.heures + " h).");
    else if (dh > GNR_SAUT_HEURES) al.push("Saut de " + dh + " h sur " + p.machine + ".");
    else if (S.alertes !== "toutes") { /* alertes de consommation coupées par Kevin */ }
    else if (dh < 1 && litres > 30) al.push("Seulement " + dh + " h depuis le dernier plein de " + p.machine + " pour " + litres + " L.");
    else if (dh >= 1 && pm.plein_complet && p.plein_complet) {
      var hist = [], prec2 = null, entre = 0;
      memesTous.forEach(function (x) {
        if (x.heures == null) { entre += x.litres_gnr || 0; return; }
        if (prec2 && prec2.plein_complet && x.plein_complet && x.heures - prec2.heures >= 1) hist.push((x.litres_gnr + entre) / (x.heures - prec2.heures));
        prec2 = x; entre = 0;
      });
      var lh = litres / dh;
      if (hist.length >= 2) {
        var moy = hist.reduce(function (s, v) { return s + v; }, 0) / hist.length;
        if (Math.abs(lh - moy) / moy > GNR_SEUIL_CONSO) al.push("Consommation anormale de " + p.machine + " : " + Math.round(lh * 10) / 10 + " L/h (moyenne " + Math.round(moy * 10) / 10 + ").");
      }
    }
  }
  return { erreurs: err, alertes: al };
}

/* ---------- lecture / écriture ---------- */
function gnrListes_() {
  var sh = gnrOnglet_(GNR_MACHINES, GNR_COL_LISTES);
  if (sh.getLastRow() < 2) {
    var l = [];
    GNR_DEFAUT.chauffeurs.forEach(function (c) { l.push(["chauffeur", c[0], c[1], "", "", "", "", "", c[2] || "", "oui", "", "", "", ""]); });
    GNR_DEFAUT.machines.forEach(function (m) { l.push(["machine", m[0], m[1], "", m[2], m[3], m[4], m[5], "", "oui", m[6] || "", "", "", ""]); });
    GNR_DEFAUT.travaux.forEach(function (t) { l.push(["travail", t[0], t[1], "", "", "", "", "", "", "oui", "", "", "", ""]); });
    sh.getRange(2, 1, l.length, GNR_COL_LISTES.length).setValues(l);
  }
  var out = { chauffeurs: [], machines: [], travaux: [], carnets: [] };
  gnrLire_(GNR_MACHINES, GNR_COL_LISTES).forEach(function (r) {
    var actif = String(r.actif).toLowerCase() !== "non";
    if (r.liste === "chauffeur") out.chauffeurs.push({ code: String(r.code), prenom: String(r.libelle), nom: String(r.nom || ""), alias: String(r.alias || ""), actif: actif });
    else if (r.liste === "machine") out.machines.push({ code: String(r.code), nom: String(r.libelle), immat: String(r.immat || ""), resGnr: gnrNombre_(r.reservoir_gnr),
      resAdblue: gnrNombre_(r.reservoir_adblue), heuresDebut: gnrNombre_(r.heures_debut), note: String(r.note || ""), sansCompteur: String(r.code) === "AUT", actif: actif });
    else if (r.liste === "travail") out.travaux.push({ code: String(r.code), nom: String(r.libelle), actif: actif });
    else if (r.liste === "carnet") out.carnets.push({ numero: gnrNombre_(r.code), du: gnrDate_(r.du), au: gnrDate_(r.au), indexDebut: gnrNombre_(r.index_debut) });
  });
  out.carnets.sort(function (a, b) { return (a.numero || 0) - (b.numero || 0); });
  return out;
}
/* Index TOTAL de la cuve au début du carnet qui contient cette date (sinon du dernier carnet commencé avant). */
function gnrIndexDebut_(carnets, date) {
  var c = (carnets || []).filter(function (x) { return x.du && x.du <= (date || "9999") && x.indexDebut != null; });
  return c.length ? c[c.length - 1].indexDebut : null;
}
function gnrOnglet_(nom, entetes) {
  var neuf = !SpreadsheetApp.getActive().getSheetByName(nom);
  var sh = ongletApi_(nom, entetes);
  if (!neuf) {   // onglet d'une version précédente : ajouter les colonnes nouvelles à la fin (les données suivent l'ordre d'entetes)
    var tete = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    entetes.forEach(function (k, i) { if (tete.indexOf(k) < 0 && (tete[i] === undefined || tete[i] === "")) sh.getRange(1, i + 1).setValue(k).setFontWeight("bold"); });
  }
  if (neuf) entetes.forEach(function (k, i) { if (GNR_TEXTE.indexOf(k) >= 0) sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setNumberFormat("@"); });
  return sh;
}
function gnrLire_(nom, entetes) {
  var sh = gnrOnglet_(nom, entetes);
  if (sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), col = gnrColonnes_(v[0]);
  return v.slice(1).filter(function (r) { return r.join("") !== ""; }).map(function (r) {
    var o = {};
    entetes.forEach(function (k) { o[k] = col[k] == null ? "" : r[col[k]]; });
    return o;
  });
}
/* code du carnet de la personne connectée (« Mathéo » = « Matteo », alias de la liste) ; sinon son prénom */
function gnrSimple_(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/h/g, "").replace(/(.)\1/g, "$1").trim(); }
function gnrCodeDe_(prenom, chauffeurs) {
  var p = gnrSimple_(prenom);
  if (!p) return "";
  var c = (chauffeurs || []).filter(function (x) {
    return gnrSimple_(x.prenom) === p || String(x.alias || "").split(/[,;]/).some(function (a) { return gnrSimple_(a) === p; });
  })[0];
  return c ? String(c.code) : gnrTexte_(prenom, 20);
}
function gnrColonnes_(entete) { var c = {}; entete.forEach(function (k, i) { c[String(k)] = i; }); return c; }
function gnrPleinEntree_(p) {
  return {
    date: gnrDate_(p.date), chauffeur: gnrCode_(p.chauffeur), machine: gnrCode_(p.machine), machine_autre: gnrTexte_(p.machine_autre, 60),
    heures: gnrNombre_(p.heures), litres_gnr: gnrNombre_(p.litres_gnr), plein_complet: gnrVrai_(p.plein_complet), adblue_l: gnrNombre_(p.adblue_l),
    adblue_plein: gnrVrai_(p.adblue_plein), index_cuve_apres: gnrNombre_(p.index_cuve_apres), travail_avant: gnrCode_(p.travail_avant),
    travail_apres: gnrCode_(p.travail_apres), remarque: gnrTexte_(p.remarque, 500), statut: p.statut || "ok"
  };
}
function gnrPleinSortie_(r) {
  var tz = Session.getScriptTimeZone();
  return {
    id: String(r.id), horodatage: r.horodatage instanceof Date ? Utilities.formatDate(r.horodatage, tz, "yyyy-MM-dd'T'HH:mm") : String(r.horodatage || ""),
    date: gnrDate_(r.date), chauffeur: String(r.chauffeur || ""), saisi_par: String(r.saisi_par || ""), machine: String(r.machine || ""),
    machine_autre: String(r.machine_autre || ""), heures: gnrNombre_(r.heures), litres_gnr: gnrNombre_(r.litres_gnr), plein_complet: gnrVrai_(r.plein_complet),
    adblue_l: gnrNombre_(r.adblue_l), adblue_plein: gnrVrai_(r.adblue_plein), index_cuve_apres: gnrNombre_(r.index_cuve_apres),
    travail_avant: String(r.travail_avant || ""), travail_apres: String(r.travail_apres || ""), remarque: String(r.remarque || ""),
    photo_pompe: String(r.photo_pompe || ""), photo_heures: String(r.photo_heures || ""), raison_sans_photo_pompe: String(r.raison_sans_photo_pompe || ""),
    raison_sans_photo_heures: String(r.raison_sans_photo_heures || ""), statut: String(r.statut || "ok"), source: String(r.source || "appli")
  };
}
function gnrReceptionSortie_(r) {
  return { id: String(r.id), date: gnrDate_(r.date), produit: String(r.produit || "GNR"), fournisseur: String(r.fournisseur || ""), numero_bon: String(r.numero_bon || ""),
    litres_livres: gnrNombre_(r.litres_livres), index_cuve_apres: gnrNombre_(r.index_cuve_apres), photo_bon: String(r.photo_bon || ""),
    raison_sans_photo: String(r.raison_sans_photo || ""), remarque: String(r.remarque || ""), statut: String(r.statut || "ok") };
}
function gnrPhoto_(ph, nom) {
  if (!ph || !ph.base64) return "";
  var b64 = String(ph.base64).replace(/^data:[^,]+,/, "");
  if (b64.length > 8000000) throw new Error("Photo trop lourde.");
  var type = /^image\/(jpeg|png|webp)$/.test(ph.type) ? ph.type : "image/jpeg";
  var blob = Utilities.newBlob(Utilities.base64Decode(b64), type, String(nom).replace(/[\\\/:*?"<>|]/g, "-") + (type === "image/png" ? ".png" : ".jpg"));
  return gnrDossier_().createFile(blob).getId();
}
function gnrDossier_() {
  var pr = PropertiesService.getScriptProperties(), id = pr.getProperty("GNR_DOSSIER_PHOTOS");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recréé plus bas */ } }
  var it = DriveApp.getFoldersByName(GNR_DOSSIER_PHOTOS);
  var d = it.hasNext() ? it.next() : DriveApp.createFolder(GNR_DOSSIER_PHOTOS);
  pr.setProperty("GNR_DOSSIER_PHOTOS", d.getId());
  return d;
}

/* ---------- petits outils ---------- */
function gnrAutorise_(u) { if (!u || u.role === "nutritionniste") throw new Error("Le carnet GNR n'est pas ouvert pour toi."); }
function gnrEstKevin_(u) { return !!u && (u.role === "kevin" || (Array.isArray(u.droits) && u.droits.indexOf("admin") >= 0)); }
function gnrKevin_(u) { if (!gnrEstKevin_(u)) throw new Error("Réservé à Kevin."); }
function gnrVerrou_(f) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw new Error("Quelqu'un enregistre en même temps : réessaie dans un instant.");
  try { return f(); } finally { l.releaseLock(); }
}
function gnrJournal_(u, action, detail) { if (typeof journalApi_ === "function") journalApi_(u, action, detail); }
function gnrNombre_(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  var n = parseFloat(String(v).replace(/[\s  ]/g, "").replace(",", "."));
  return isFinite(n) ? n : null;
}
function gnrVide_(n) { return n == null ? "" : n; }
function gnrVrai_(v) { return v === true || ["oui", "true", "TRUE", "1", "x", "X"].indexOf(String(v)) >= 0; }
function gnrTexte_(s, max) { return String(s == null ? "" : s).replace(/^[=+\-@]/, "'$&").slice(0, max || 200); }
function gnrCode_(s) { return String(s == null ? "" : s).trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); }
function gnrDate_(d) {
  if (d instanceof Date) return Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd");
  var s = String(d || ""), m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) return (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  return "";
}
function gnrTri_(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.index_cuve_apres != null && b.index_cuve_apres != null) return a.index_cuve_apres - b.index_cuve_apres;
  return String(a.horodatage) < String(b.horodatage) ? -1 : 1;
}

/* Rôles par défaut (mêmes que modules/gnr.js) : le socle (Api.gs) les applique ; une case cochée par Kevin passe avant. */
function mod_gnr_roles_() { return ["salarie", "chauffeur", "kevin"]; }
