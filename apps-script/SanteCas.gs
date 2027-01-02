/* =====================================================================
   APPLI-18 (H-9, tâche 29) – Un cas = une ligne qui se remplit toute seule ; la page de la semaine pour Kevin.
   À coller comme fichier « SanteCas » dans le script de la BASE. Rien à lancer à la main. Onglets créés au 1er usage :
     Sante_cas           une ligne par cas. Une case vide (ou « pas noté ») se remplit ; une case remplie ne change JAMAIS
                         toute seule : la nouvelle valeur va au journal. « Horizon à l'ouverture » est écrit une seule fois.
     Sante_cas_journal   toutes les valeurs, dans l'ordre (horizon, salarie, appli, veterinaire, kevin, suite).
     Sante_changements   les changements d'arbre proposés ; la DERNIÈRE ligne d'un même Id fait foi.
   Aucun arbre ne change tout seul : un « oui » est seulement écrit ; la surcouche est faite et essayée à part.
   Aucune dose, aucun délai, aucun produit écrit ici : tout vient des onglets. On ajoute, on n'efface rien.
   ===================================================================== */
var CAS_ONGLET = "Sante_cas";
var CAS_ENTETES = ["Id cas", "Ouvert le", "Animal", "Catégorie", "Jours de lait", "Gestation", "Horizon à l'ouverture (JSON)", "L'appli pensait",
  "Autres pistes", "Version des arbres", "Vu le", "Vu par", "Vu par le salarié", "Cases suivies", "Réponse de l'appli", "Avis du vétérinaire",
  "Décision de Kevin", "Traitement fait", "Suite J+3", "Suite J+30", "Diagnostic final", "Preuve", "L'appli avait raison",
  "Signe qui aurait dû alerter", "Confirmé", "État", "Clos le"];
var CAS_JOURNAL_ONGLET = "Sante_cas_journal";
var CAS_JOURNAL_ENTETES = ["Horodatage", "Id cas", "Animal", "Évènement", "Colonne", "Valeur", "Source", "Par"];
var CAS_CHANG_ONGLET = "Sante_changements";
var CAS_CHANG_ENTETES = ["Id", "Horodatage", "Arbre", "Changement proposé", "Cas (ids)", "Nombre de cas", "Touche un médicament", "Danger",
  "Statut", "Décidé par", "Décidé le", "Accord du vétérinaire", "Version qui l'applique"];
var CAS_PAS_NOTE = "pas noté";
var CAS_PAS_ENCORE = "on ne sait pas encore";
var CAS_SEMBLABLES = 5;               // règle de Kevin : 5 cas semblables avant un oui (sauf danger)
var CAS_DUREE_MAX_MS = 20000;
var CAS_BLOQUE_J = 30;                // un cas resté ouvert plus longtemps n'empêche plus d'en ouvrir un autre pour le même animal
var CAS_SUIVI_J = 75;                 // au-delà, un cas clos n'est plus relu
var CAS_CHOIX = {
  "Suite J+3": ["mieux", "pareil", "pire", "morte", "réformée"],
  "Suite J+30": ["guérie", "rechute", "réformée", "morte"],
  "Preuve": ["analyse", "examen du vétérinaire", "réponse au traitement", "jamais confirmé"],
  "L'appli avait raison": ["oui", "en partie", "non", "on ne saura pas"]
};
var CAS_COL_TOUS = ["Vu le", "Vu par", "Vu par le salarié", "Suite J+3", "Suite J+30"];
var CAS_COL_DIRECTION = ["Diagnostic final", "Preuve", "L'appli avait raison", "Signe qui aurait dû alerter", "Décision de Kevin"];

/* ---------- petits outils ---------- */
function santeCasMaintenant_() { return typeof santeSignesMaintenant_ === "function" ? santeSignesMaintenant_() : new Date(); }
function santeCasFormat_(d, f) { return Utilities.formatDate(d, tzApi_(), f); }
function santeCasJour_(d) { return santeCasFormat_(d, "yyyy-MM-dd"); }
/* valeur de case → texte (apostrophe enlevée ; une date relue par Google redevient un texte) */
function santeCasTxt_(x) {
  if (x === null || x === undefined) return "";
  if (Object.prototype.toString.call(x) === "[object Date]") {
    var j = santeCasFormat_(x, "yyyy-MM-dd"), h = santeCasFormat_(x, "HH:mm");
    return h === "00:00" ? j : j + " " + h;
  }
  return String(x).replace(/^'/, "").replace(/^\u2060/, "");
}
function santeCasDateDe_(x) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(santeCasTxt_(x)); return m ? m[1] : ""; }
function santeCasNb_(jour) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; }
function santeCasAge_(depuis, jusque) { var a = santeCasNb_(depuis), b = santeCasNb_(jusque); return isNaN(a) || isNaN(b) ? 0 : b - a; }
function santeCasPlus_(jour, n) { return new Date((santeCasNb_(jour) + n) * 864e5).toISOString().slice(0, 10); }
function santeCasFr_(jour) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(jour || "")); return m ? m[3] + "/" + m[2] : ""; }
function santeCasCle_(n) { return typeof santeAttentionCle_ === "function" ? santeAttentionCle_(santeCasTxt_(n)) : santeCasTxt_(n).replace(/\s/g, ""); }
function santeCasBas_(s) { return String(s === null || s === undefined ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
function santeCasVide_(col, v) {
  var s = santeCasTxt_(v).trim();
  return s === "" || s === CAS_PAS_NOTE || (col === "L'appli avait raison" && s === CAS_PAS_ENCORE);
}
function santeCasNote_(v) { var s = v === null || v === undefined ? "" : String(v).trim(); return s === "" ? CAS_PAS_NOTE : s; }
function santeCasCellule_(v) {
  if (typeof v === "number") return v;
  var s = String(v === null || v === undefined ? "" : v).slice(0, 45000);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? "'" + s : caseApi_(s);
}
function santeCasDirection_(u) { return santeAttentionDirection_(u); }
/* famille d'une maladie, d'un pré-diagnostic ou d'un code de carte : sert seulement à PROPOSER */
function santeCasFamilles_(texte) {
  var t = santeCasBas_(texte), f = [];
  [["mammite", /mammite|\bm-\d/], ["boiterie", /boit|panaris|dermatite|phlegmon|\bpied|fourbure|arthrite|\bpi-\d/],
    ["pneumonie", /pneumonie|poumon|respir|toux|bronch|\br-\d/], ["métrite", /metrite|matrice|delivrance|\bv-\d/],
    ["cétose", /cetose|aceton|\bc-03/], ["digestif", /caillette|corps etranger|panse|diarrhee|digesti|acidose|\bd-\d/]
  ].forEach(function (x) { if (x[1].test(t)) f.push(x[0]); });
  return f;
}

/* ---------- lecture et écriture des trois onglets ---------- */
/* les n dernières lignes d'un onglet : [[valeurs]] ; onglet absent = [] */
function santeCasLignes_(nom, nc, max) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, max);
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, nc).getValues();
}
function santeCasLire_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(CAS_ONGLET);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 3000), d0 = sh.getLastRow() - n + 1;
  return sh.getRange(d0, 1, n, CAS_ENTETES.length).getValues().map(function (r, i) {
    var o = { _ligne: d0 + i };
    CAS_ENTETES.forEach(function (c, k) { o[c] = c === "Jours de lait" && typeof r[k] === "number" ? r[k] : santeCasTxt_(r[k]); });
    o["Ouvert le"] = santeCasDateDe_(o["Ouvert le"]) || o["Ouvert le"];
    return o;
  }).filter(function (o) { return o["Id cas"]; });
}
/* journal : {lignes: {idCas: [..]}, vus: {clé: 1}} */
function santeCasJournalLire_() {
  var J = { lignes: {}, vus: {} };
  santeCasLignes_(CAS_JOURNAL_ONGLET, CAS_JOURNAL_ENTETES.length, 12000).forEach(function (r) {
    var e = { quand: santeCasTxt_(r[0]), cas: santeCasTxt_(r[1]), animal: santeCasTxt_(r[2]), evenement: santeCasTxt_(r[3]), colonne: santeCasTxt_(r[4]),
      valeur: santeCasTxt_(r[5]), source: santeCasTxt_(r[6]), par: santeCasTxt_(r[7]) };
    if (!e.cas) return;
    (J.lignes[e.cas] = J.lignes[e.cas] || []).push(e);
    J.vus[santeCasCleJournal_(e.cas, e.evenement, e.colonne, e.valeur, e.source)] = 1;
  });
  return J;
}
function santeCasCleJournal_(cas, ev, col, val, src) { return [cas, ev, col, String(val).slice(0, 1000), src].join("\u0001"); }
/* toujours=true : la saisie d'une personne est toujours gardée ; sinon la même valeur n'est écrite qu'une fois */
function santeCasJournaliser_(J, c, evenement, colonne, valeur, source, par, toujours) {
  var id = c["Id cas"], val = String(valeur).slice(0, 45000), k = santeCasCleJournal_(id, evenement, colonne, val, source);
  if (!toujours && J.vus[k]) return false;
  J.vus[k] = 1;
  var quand = santeCasFormat_(santeCasMaintenant_(), "yyyy-MM-dd HH:mm");
  santeOnglet_(CAS_JOURNAL_ONGLET, CAS_JOURNAL_ENTETES).appendRow(["'" + quand, "'" + id, "'" + c.Animal, evenement, colonne, santeCasCellule_(val), source, par || ""].map(caseApi_));
  (J.lignes[id] = J.lignes[id] || []).push({ quand: quand, cas: id, animal: c.Animal, evenement: evenement, colonne: colonne, valeur: val, source: source, par: par || "" });
  return true;
}
function santeCasEcrireCase_(c, colonne, valeur) {
  santeOnglet_(CAS_ONGLET, CAS_ENTETES).getRange(c._ligne, CAS_ENTETES.indexOf(colonne) + 1).setValue(santeCasCellule_(valeur));
  c[colonne] = valeur;
}
/* la règle : la valeur va au journal ; la case ne se remplit que si elle est vide. Rend true si la case a été remplie. */
function santeCasPoser_(J, c, colonne, valeur, evenement, source, par, toujours) {
  if (valeur === null || valeur === undefined || santeCasVide_(colonne, valeur)) return false;
  var v = String(valeur).slice(0, 45000);
  santeCasJournaliser_(J, c, evenement, colonne, v, source, par, toujours);
  if (!santeCasVide_(colonne, c[colonne])) return false;
  santeCasEcrireCase_(c, colonne, v);
  return true;
}

/* ---------- 1. ouverture ---------- */
function santeCasAVoir_(v) {
  var a = (v && v.attention) || {};
  if (a.rang) return a.rang === "urgence" || a.rang === "voir";
  /* serveur sans les rangs (avant H-1) : à examiner, grave ou qui s'aggrave */
  return a.bloc === "a_examiner" || a.gravite === "grave" || a.etat === "aggrave" || a.etat === "grave_note";
}
function santeCasGestation_(v6) {
  v6 = v6 || {};
  if (v6.gestante === false) return "non gestante";
  if (v6.gestation_j > 0) return "pleine de " + v6.gestation_j + " jours";
  if (v6.gestante === true) return "pleine";
  if (v6.inseminee === true && v6.date_insemination) return "inséminée le " + santeCasFr_(v6.date_insemination);
  return CAS_PAS_NOTE;
}
function santeCasVersion_() {
  try { if (typeof sante6PaquetMeta_ === "function") return String(sante6PaquetMeta_().version || "") || CAS_PAS_NOTE; } catch (e) { /* paquet illisible */ }
  return CAS_PAS_NOTE;
}
function santeCasOuvrir_(J, v, genere, id, jour, version) {
  var a = v.attention || {}, pr = a.prediag || {}, m = v.mesures || {};
  var autres = (pr.autres || []).map(function (x) { return typeof x === "string" ? x : (x && (x.texte || x.nom)) || ""; }).filter(String).join(" ; ");
  var pensait = santeCasNote_(pr.texte || a.ligne);
  var instantane = JSON.stringify({ liste_du: genere || "", mesures_24h: m.dernieres_24h || null, normale: v.normale || null,
    quartiers: (v.v6 && v.v6.quartiers) || null, cellules: v.v6 && v.v6.cellules !== undefined ? v.v6.cellules : null,
    traitement: v.traitement || null, pre_diagnostic: pr.texte || null, autres: pr.autres || [] });
  var o = {};
  CAS_ENTETES.forEach(function (c) { o[c] = CAS_PAS_NOTE; });
  o["Id cas"] = id; o["Ouvert le"] = jour; o.Animal = santeCasTxt_(v.numero);
  o["Catégorie"] = santeCasNote_(v.categorie);
  o["Jours de lait"] = typeof v.jours === "number" ? v.jours : santeCasNote_(v.jours);
  o.Gestation = santeCasGestation_(v.v6);
  o["Horizon à l'ouverture (JSON)"] = instantane.slice(0, 45000);
  o["L'appli pensait"] = pensait; o["Autres pistes"] = santeCasNote_(autres); o["Version des arbres"] = version;
  o["État"] = "ouvert"; o["Clos le"] = "";
  var sh = santeOnglet_(CAS_ONGLET, CAS_ENTETES);
  sh.appendRow(CAS_ENTETES.map(function (c) { return c === "Animal" || c === "Id cas" ? "'" + o[c] : santeCasCellule_(o[c]); }));
  o._ligne = sh.getLastRow();
  santeCasJournaliser_(J, o, "ouverture", "Horizon à l'ouverture (JSON)", o["Horizon à l'ouverture (JSON)"], "horizon", "appli");
  santeCasJournaliser_(J, o, "ouverture", "L'appli pensait", pensait, "appli", "appli");
  return o;
}
function santeCasOuvertures_(J, cas, L, jour) {
  if (!L || L.erreur || !L.genere || (L.perime && L.perime.oui)) return 0;     // liste périmée : rien ne s'ouvre
  var numero = 0, pris = {};
  cas.forEach(function (c) {
    var m = /^(\d{4}-\d{2}-\d{2})-(\d+)$/.exec(c["Id cas"]);
    if (m && m[1] === jour) numero = Math.max(numero, Number(m[2]));
    var k = santeCasCle_(c.Animal);
    if (c["État"] !== "clos" && santeCasAge_(c["Ouvert le"], jour) <= CAS_BLOQUE_J) pris[k] = 1;
    if (c["État"] === "clos" && santeCasDateDe_(c["Clos le"]) && santeCasAge_(santeCasDateDe_(c["Clos le"]), jour) < 3) pris[k] = 1;
  });
  var version = null, n = 0;
  (L.vaches || []).forEach(function (v) {
    var k = santeCasCle_(v.numero);
    if (!k || pris[k] || !santeCasAVoir_(v)) return;
    if (version === null) version = santeCasVersion_();
    cas.push(santeCasOuvrir_(J, v, L.genere, jour + "-" + (++numero), jour, version));
    pris[k] = 1; n++;
  });
  return n;
}

/* ---------- 2. les sources, lues une fois chacune ---------- */
function santeCasGrouper_(liste, animal) {
  var o = {};
  liste.forEach(function (x) { var k = santeCasCle_(animal(x)); if (k) (o[k] = o[k] || []).push(x); });
  return o;
}
function santeCasSources_() {
  var S = { illisible: [] };
  var lire = function (nom, f, vide) { try { S[nom] = f(); } catch (e) { S[nom] = vide === undefined ? {} : vide; S.illisible.push(nom); } };
  var onglet = function (nom, nc, max, animal) { return santeCasGrouper_(santeCasLignes_(nom, nc, max), function (r) { return r[animal]; }); };
  lire("diagnostics", function () {   // la dernière ligne d'un diagnostic fait foi ; les JSON ne sont lus que pour les cas utiles
    var sh = SpreadsheetApp.getActive().getSheetByName("Sante6_traces");
    if (!sh || sh.getLastRow() < 2) return {};
    var n = Math.min(sh.getLastRow() - 1, 1500), d0 = sh.getLastRow() - n + 1, par = {};
    sh.getRange(d0, 1, n, 13).getValues().forEach(function (r, i) { var id = santeCasTxt_(r[1]); if (id) par[id] = { r: r, ligne: d0 + i, sh: sh }; });
    var finis = Object.keys(par).map(function (id) { return par[id]; }).filter(function (x) { return santeCasTxt_(x.r[6]) === "fini"; });
    finis.sort(function (a, b) { return a.ligne - b.ligne; });
    return santeCasGrouper_(finis, function (x) { return x.r[3]; });
  });
  lire("notes", function () { return onglet("Sante_attention", 10, 600, 2); });
  lire("appels", function () { return onglet("Sante_appels", 17, 3000, 4); });
  lire("attentes", function () { return onglet("Sante_attentes", 21, 2000, 4); });
  lire("registre", function () { return onglet("Sante6_registre", 22, 2000, 3); });
  lire("horizon", function () { return onglet("Horizon_traitements", 8, 2000, 3); });
  lire("soins", function () { return onglet("Sante6_soins", 10, 1200, 3); });
  lire("retours", function () { return onglet("Sante_retours", 10, 1500, 2); });
  lire("suivi", function () {   // les lignes du suivi d'Horizon ont un Id « sv_ » ; les autres sont des gestes du passage
    return santeCasGrouper_(santeCasLignes_("Sante_suivi", 12, 4000).filter(function (r) { return santeCasTxt_(r[0]).indexOf("sv_") === 0; }), function (r) { return r[2]; });
  });
  lire("reformes", function () {
    var der = {};
    santeCasLignes_("Réformes", 9, 1000).forEach(function (r) { var k = santeCasCle_(r[0]); if (k) der[k] = santeCasTxt_(r[8]); });
    var o = {};
    Object.keys(der).forEach(function (k) { if (der[k] === "réformée") o[k] = 1; });
    return o;
  });
  lire("animaux", function () { return typeof sante6AnimauxIndex_ === "function" ? sante6AnimauxIndex_() : null; }, null);
  return S;
}

/* ---------- 3. ce que chaque source apporte à un cas ---------- */
function santeCasAvisTexte_(avis, manque) {
  var n = function (x, suite) { return x === null || x === undefined || x === "" ? CAS_PAS_NOTE : x + (suite || ""); };
  var par = avis.par === "veterinaire" || !avis.par ? "Vétérinaire" : "Noté par " + avis.par;
  var l = (avis.lignes || []).map(function (x) {
    return n(x.produit) + " : dose " + n(x.dose, x.unite ? " " + x.unite : "") + ", voie " + n(x.voie) + ", jours " + n(x.jours) +
      ", prochaine " + n(santeCasFr_(x.prochaine)) + ", délai lait " + (x.sans_lait ? "pas de lait" : n(x.delai_lait_j, " j")) + ", délai viande " + n(x.delai_viande_j, " j");
  });
  if (!l.length) l.push(avis.sans_produit ? "aucun produit" : "produit " + CAS_PAS_NOTE);
  return par + " : " + l.join(" ; ") + (avis.consigne ? " ; consigne : " + avis.consigne : "") + (avis.revoir_le ? " ; revoir le " + santeCasFr_(avis.revoir_le) : "") +
    (manque && manque.length ? " ; il manque : " + manque.length : "");
}
function santeCasDiagnostic_(J, c, x) {
  var r = x.r, par = santeCasTxt_(r[2]);
  var j = x.sh.getRange(x.ligne, 14, 1, 2).getValues()[0], etapes = [], mesures = {};
  try { etapes = JSON.parse(santeCasTxt_(j[0]) || "[]") || []; } catch (e) { etapes = []; }
  try { mesures = JSON.parse(santeCasTxt_(j[1]) || "{}") || {}; } catch (e) { mesures = {}; }
  var reponses = [], cases = [];
  etapes.forEach(function (e) {
    if (!e || e.annule || !e.case) return;
    var rep = e.r === undefined || e.r === null || e.r === "" ? "" : String(e.r);
    cases.push(e.case + (rep ? " : " + rep : ""));
    if (rep && !e.robot && !/robot/i.test(String(e.par || ""))) reponses.push(rep);
  });
  var m = Object.keys(mesures).filter(function (k) { var y = mesures[k]; return y !== null && y !== "" && typeof y !== "object"; })
    .map(function (k) { return k.replace(/_/g, " ") + " " + mesures[k]; });
  var vu = m.concat(cases.length ? ["réponses : " + cases.join(" ; ")] : []).join(" ; ");
  santeCasPoser_(J, c, "Vu le", santeCasDateDe_(r[0]), "visite", "salarie", par);
  santeCasPoser_(J, c, "Vu par", par, "visite", "salarie", par);
  santeCasPoser_(J, c, "Vu par le salarié", vu, "visite", "salarie", par);
  santeCasPoser_(J, c, "Cases suivies", cases.join(" ; "), "visite", "salarie", par);
  var cartes = santeCasTxt_(r[10]);
  return cartes ? "carte " + cartes : santeCasTxt_(r[9]) ? "fin du diagnostic : " + santeCasTxt_(r[9]) : "";
}
/* lait et rumination revenus à 90 % de leur normale, d'après la liste du jour ; null = pas mesuré */
function santeCasRevenu_(v) {
  var d = v && v.mesures && v.mesures.dernieres_24h, n = v && v.normale;
  if (!d || !n) return null;
  var l = santeAttentionNb_(d.lait), nl = santeAttentionNb_(n.lait), r = santeAttentionNb_(d.rumination), nr = santeAttentionNb_(n.rumination);
  if (l === null || r === null || !(nl > 0) || !(nr > 0)) return null;
  var pct = Number(typeof reglageApi_ === "function" ? reglageApi_("sante.suivi.retour_pct", 90) : 90) || 90;
  return l / nl * 100 >= pct && r / nr * 100 >= pct;
}
/* règle de Kevin : pas de retraitement dans les 30 jours, présente à 60 jours, lait à 90 % en 7 jours, rumination normale (pur) */
function santeCasReussite_(d) {
  if (!d.traite) return "pas de soin noté";
  if (d.retraitement) return "raté : retraitée dans les 30 jours";
  if (d.sortie) return "raté : réformée ou morte avant 60 jours";
  if (d.lait7 === false) return "raté : lait ou rumination pas revenus en 7 jours";
  if (d.age >= 60 && d.presente60 === true && d.lait7 === true) return "réussi";
  return CAS_PAS_ENCORE;
}
function santeCasCompleterAuto_(J, c, S, vaches, jour) {
  var k = santeCasCle_(c.Animal), ouvert = c["Ouvert le"], age = santeCasAge_(ouvert, jour);
  var dans = function (d) { return d && d >= ouvert && santeCasAge_(ouvert, d) <= CAS_BLOQUE_J; };
  S.illisible.forEach(function (nom) { santeCasJournaliser_(J, c, "source illisible", "", nom + " illisible : le cas reste ouvert", "appli", "appli"); });

  /* visite : le dernier diagnostic fini depuis l'ouverture, sinon une note du salarié */
  var reponseDiag = "";
  var diags = (S.diagnostics[k] || []).filter(function (x) { return dans(santeCasDateDe_(x.r[0])); });
  if (diags.length) reponseDiag = santeCasDiagnostic_(J, c, diags[diags.length - 1]);
  (S.notes[k] || []).forEach(function (r) {
    var d = santeCasDateDe_(r[0]), par = santeCasTxt_(r[3]), texte = santeCasTxt_(r[7]) || santeCasTxt_(r[6]);
    if (!dans(d) || !texte) return;
    if (santeCasBas_(par) === "kevin") { santeCasPoser_(J, c, "Décision de Kevin", texte, "décision", "kevin", par); return; }
    santeCasPoser_(J, c, "Vu le", d, "visite", "salarie", par);
    santeCasPoser_(J, c, "Vu par", par, "visite", "salarie", par);
    santeCasPoser_(J, c, "Vu par le salarié", texte, "visite", "salarie", par);
  });

  /* appel : avis du vétérinaire, décision de Kevin */
  var appel = "";
  (S.appels[k] || []).forEach(function (r) {
    if (!dans(santeCasDateDe_(r[1]) || santeCasDateDe_(r[2]))) return;
    var ev = santeCasTxt_(r[6]), par = santeCasTxt_(r[3]);
    if (ev === "ouvert") appel = "APPELER" + (santeCasTxt_(r[7]) ? " : " + santeCasTxt_(r[7]) : "");
    else if (ev === "avis") {
      var avis = null, manque = [];
      try { avis = JSON.parse(santeCasTxt_(r[15])); } catch (e) { avis = null; }
      try { manque = JSON.parse(santeCasTxt_(r[16]) || "[]"); } catch (e) { manque = []; }
      if (avis) santeCasPoser_(J, c, "Avis du vétérinaire", santeCasAvisTexte_(avis, manque), "avis", avis.par === "veterinaire" || !avis.par ? "veterinaire" : "kevin", par);
    } else if (ev === "reponse") {
      var qui = santeCasTxt_(r[7]) || par, txt = santeCasTxt_(r[13]) + (santeCasTxt_(r[14]) ? " : " + santeCasTxt_(r[14]) : "");
      if (santeCasBas_(qui) === "kevin") santeCasPoser_(J, c, "Décision de Kevin", txt, "décision", "kevin", qui);
      else if (txt) santeCasJournaliser_(J, c, "réponse de " + qui, "", txt, "kevin", qui);
    }
  });

  /* ce que l'appli a répondu (APPELER, ATTENDRE, sinon la carte du diagnostic) */
  var attente = "";
  (S.attentes[k] || []).forEach(function (r) { if (dans(santeCasDateDe_(r[1]))) attente = "ATTENDRE" + (santeCasTxt_(r[6]) ? " : " + santeCasTxt_(r[6]) : ""); });
  var soins = (S.soins[k] || []).filter(function (r) {
    return dans(santeCasDateDe_(r[1])) && !/annul|arrêt|arret/i.test(santeCasTxt_(r[9])) && !/^(C-02|C-04|C-05|M-05|RE-|AU-03|VE-08)/.test(santeCasTxt_(r[5]));
  });
  var reponse = appel || (soins.length ? "TRAITER : carte " + santeCasTxt_(soins[0][5]) : "") || attente || reponseDiag;
  santeCasPoser_(J, c, "Réponse de l'appli", reponse, "réponse", "appli", "appli");

  /* traitement fait : le registre de l'appli, sinon les traitements saisis dans Horizon */
  var faits = [], parQui = "", source = "salarie";
  (S.registre[k] || []).forEach(function (r) {
    var d = santeCasDateDe_(r[1]);
    if (!dans(d)) return;
    parQui = santeCasTxt_(r[16]);
    faits.push([santeCasTxt_(r[8]), santeCasTxt_(r[9]), santeCasTxt_(r[10]), santeCasTxt_(r[11])].filter(String).join(" ") + " (" + santeCasFr_(d) + ")");
  });
  if (!faits.length) {
    source = "horizon"; parQui = "Horizon";
    (S.horizon[k] || []).forEach(function (r) {
      var d = santeCasDateDe_(r[1]);
      if (dans(d)) faits.push([santeCasTxt_(r[5]), santeCasTxt_(r[6])].filter(String).join(" ") + " (" + santeCasFr_(d) + ", Horizon)");
    });
  }
  santeCasPoser_(J, c, "Traitement fait", faits.join(" ; "), "traitement", source, parQui);

  /* suites : la réponse à la question de J+3, sinon le suivi par Horizon */
  var reforme = !!S.reformes[k];
  if (age >= 3) (S.retours[k] || []).forEach(function (r) {
    var d = santeCasDateDe_(r[1]);
    if (!dans(d) || santeCasAge_(ouvert, d) < 2) return;
    var rep = santeCasTxt_(r[7]), t = santeCasTxt_(r[8]);
    santeCasPoser_(J, c, "Suite J+3", rep === "guerie" ? "guérie (réponse à la question)" : rep === "pas_guerie" ? "pas guérie" : "autre" + (t ? " : " + t : ""),
      "suite J+3", "suite", santeCasTxt_(r[9]));
  });
  var suivi = (S.suivi[k] || []).filter(function (r) { return santeCasDateDe_(r[1]) >= ouvert; });
  var etat = suivi.length ? santeCasTxt_(suivi[suivi.length - 1][7]) : "";
  if (age >= 3) {
    var j3 = { degradee: "pire (d'après Horizon)", guerie: "mieux : revenue à la normale (d'après Horizon)", a_revoir: "pas revenue à la normale (d'après Horizon)",
      rechute: "pire : rechute (d'après Horizon)", morte: "morte", reformee: "réformée" }[etat];
    if (j3) santeCasPoser_(J, c, "Suite J+3", j3, "suite J+3", "suite", "appli");
  }
  var fin = etat === "reformee" || reforme ? "réformée" : etat === "morte" ? "morte" : etat === "rechute" && age >= 30 ? "rechute" : etat === "guerie" && age >= 30 ? "guérie" : "";
  if (fin) santeCasPoser_(J, c, "Suite J+30", fin, "suite J+30", "suite", "appli");

  /* réussite du soin */
  var lignes = J.lignes[c["Id cas"]] || [], dernier = function (ev) { for (var i = lignes.length - 1; i >= 0; i--) if (lignes[i].evenement === ev) return lignes[i].valeur; return ""; };
  if (age >= 1 && age <= 8 && dernier("lait et rumination") !== "revenus") {
    var rv = santeCasRevenu_(vaches[k]);
    if (rv === true && age <= 7) santeCasJournaliser_(J, c, "lait et rumination", "", "revenus", "horizon", "appli");
    else if (rv === false && age >= 7) santeCasJournaliser_(J, c, "lait et rumination", "", "pas revenus à 7 jours", "horizon", "appli");
  }
  if (suivi.some(function (r) { var d = santeCasDateDe_(r[1]); return santeCasTxt_(r[7]) === "guerie" && santeCasAge_(ouvert, d) <= 7; }))
    santeCasJournaliser_(J, c, "lait et rumination", "", "revenus", "horizon", "appli");
  if (age >= 60 && S.animaux && S.animaux[santeCasTxt_(c.Animal)] && !reforme) santeCasJournaliser_(J, c, "présente", "", "oui à 60 jours", "horizon", "appli");
  var tous = (S.soins[k] || []).filter(function (r) { var d = santeCasDateDe_(r[1]); return dans(d) && !/annul|arrêt|arret/i.test(santeCasTxt_(r[9])); });
  var retraitement = etat === "rechute" || c["Suite J+30"] === "rechute" ||
    tous.some(function (r) { return soins.length && soins.indexOf(r) > 0 && santeCasAge_(santeCasDateDe_(soins[0][1]), santeCasDateDe_(r[1])) >= 2; });
  var lait = dernier("lait et rumination");
  var reussite = santeCasReussite_({ age: age, traite: !santeCasVide_("Traitement fait", c["Traitement fait"]) || soins.length > 0, retraitement: retraitement,
    sortie: (c["Suite J+30"] === "morte" || c["Suite J+30"] === "réformée" || reforme) && age < 60,
    lait7: lait === "revenus" ? true : lait ? false : null, presente60: dernier("présente") ? true : null });
  if (reussite !== CAS_PAS_ENCORE && reussite !== "pas de soin noté") santeCasJournaliser_(J, c, "réussite", "", reussite, "suite", "appli");

  /* « L'appli avait raison ? » : seulement une PROPOSITION ; une personne confirme dans l'écran */
  if (santeCasVide_("L'appli avait raison", c["L'appli avait raison"])) {
    var prop = santeCasProposer_(c, soins.length ? santeCasTxt_(soins[0][5]) : "");
    if (prop) santeCasJournaliser_(J, c, "proposition", "", prop, "appli", "appli");
  }
  santeCasClore_(J, c, jour, "appli");
}
/* même famille entre ce que l'appli pensait et la carte suivie (ou le diagnostic final) → proposition, jamais écrite dans la case */
function santeCasProposer_(c, carte) {
  var a = santeCasFamilles_(c["L'appli pensait"]);
  var diag = santeCasVide_("Diagnostic final", c["Diagnostic final"]) ? "" : c["Diagnostic final"];
  var b = santeCasFamilles_(diag || carte || (/carte ([A-Z]+-\w+)/.exec(c["Réponse de l'appli"] || "") || [])[1] || "");
  if (!a.length || !b.length) return "";
  var communs = a.filter(function (x) { return b.indexOf(x) >= 0; }).length;
  return communs === 0 ? "non" : communs === b.length && communs === a.length ? "oui" : "en partie";
}
function santeCasClore_(J, c, jour, par) {
  if (c["État"] === "clos" || santeCasVide_("Suite J+30", c["Suite J+30"])) return;
  santeCasEcrireCase_(c, "État", "clos");
  santeCasEcrireCase_(c, "Clos le", jour);
  santeCasJournaliser_(J, c, "clôture", "État", "clos le " + jour, "suite", par);
}

/* ---------- le relevé de 10 min (Rapports.gs) : au plus une fois par liste ou par heure, 20 s au plus ---------- */
function santeCasVeille_(s) {
  s = s || {};
  if (typeof santeApi_ !== "function" || typeof santeListeFichier_ !== "function" || !santeListeFichier_()) return s;
  var L = santeApi_(), genere = L && !L.erreur ? String(L.genere || "") : "", maintenant = santeCasMaintenant_(), t = maintenant.getTime();
  if (!s.reste && s.genere === genere && s.t && t - s.t < 3600000) return s;
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(5000)) return s;                                          // l'appli écrit : au prochain relevé
  var debut = Date.now(), r = { genere: genere, t: t, quand: quandApi_(new Date()), nouveaux: 0, suivis: 0, reste: false, depuis: 0 };
  try {
    var servie = null, illisible = [];
    try { servie = typeof santeAttentionPour_ === "function" ? santeAttentionPour_(santeApi_(), { prenom: "Appli", role: "salarie" }) : L; }
    catch (e) { illisible.push("liste à voir"); }
    var jour = santeCasJour_(maintenant), J = santeCasJournalLire_(), cas = santeCasLire_();
    r.nouveaux = santeCasOuvertures_(J, cas, servie, jour);
    var utiles = cas.filter(function (c) { return c["État"] !== "clos" || santeCasAge_(c["Ouvert le"], jour) <= CAS_SUIVI_J; });
    if (utiles.length) {
      var S = santeCasSources_(), vaches = {};
      S.illisible = S.illisible.concat(illisible);
      if (servie && !servie.erreur && !(servie.perime && servie.perime.oui))
        [].concat((L && L.vaches) || [], (L && L.suivi) || []).forEach(function (v) { var k = santeCasCle_(v.numero); if (k && !vaches[k]) vaches[k] = v; });
      var i0 = (Number(s.depuis) || 0) % utiles.length;
      for (var n = 0; n < utiles.length; n++) {
        if (Date.now() - debut > CAS_DUREE_MAX_MS) { r.reste = true; r.depuis = (i0 + n) % utiles.length; break; }
        var c = utiles[(i0 + n) % utiles.length];
        try { santeCasCompleterAuto_(J, c, S, vaches, jour); r.suivis++; }
        catch (e) { santeCasJournaliser_(J, c, "erreur", "", "calcul impossible : " + texteCourtApi_(e && e.message, 150), "appli", "appli"); }
      }
      r.illisible = S.illisible;
    }
    santeCasChangementsAuto_(cas);
  } finally { verrou.releaseLock(); }
  return r;
}

/* ---------- les changements proposés ---------- */
function santeCasChangements_() {
  var par = {}, ordre = [];
  santeCasLignes_(CAS_CHANG_ONGLET, CAS_CHANG_ENTETES.length, 2000).forEach(function (r) {
    var o = {};
    CAS_CHANG_ENTETES.forEach(function (c, i) { o[c] = santeCasTxt_(r[i]); });
    if (!o.Id) return;
    if (!par[o.Id]) ordre.push(o.Id);
    par[o.Id] = o;
  });
  return ordre.map(function (id) { return par[id]; });
}
function santeCasIds_(texte) {
  var vus = {};
  return String(texte || "").split(/\s*[;,]\s*/).filter(function (x) { if (!x || x === CAS_PAS_NOTE || vus[x]) return false; vus[x] = 1; return true; });
}
function santeCasChangPublic_(o) {
  var ids = santeCasIds_(o["Cas (ids)"]), med = o["Touche un médicament"] === "oui", danger = o.Danger === "oui";
  return { id: o.Id, arbre: o.Arbre, texte: o["Changement proposé"], cas: ids, nb: ids.length, medicament: med, danger: danger, statut: o.Statut || "a_surveiller",
    decide_par: santeCasVide_("", o["Décidé par"]) ? "" : o["Décidé par"], decide_le: santeCasVide_("", o["Décidé le"]) ? "" : o["Décidé le"],
    accord_veterinaire: o["Accord du vétérinaire"] === "oui", version: o["Version qui l'applique"],
    peu: ids.length < CAS_SEMBLABLES };
}
function santeCasChangEcrire_(o) {
  santeOnglet_(CAS_CHANG_ONGLET, CAS_CHANG_ENTETES).appendRow(CAS_CHANG_ENTETES.map(function (c) {
    return c === "Nombre de cas" ? Number(o[c]) || 0 : c === "Id" || c === "Cas (ids)" ? "'" + o[c] : santeCasCellule_(o[c]);
  }));
}
/* des erreurs confirmées par une personne et semblables (pensait X, c'était Y) : une idée « à surveiller » qui grossit */
function santeCasChangementsAuto_(cas) {
  var groupes = {};
  cas.forEach(function (c) {
    var r = c["L'appli avait raison"];
    if ((r !== "non" && r !== "en partie") || santeCasVide_("Diagnostic final", c["Diagnostic final"])) return;
    var a = santeCasFamilles_(c["L'appli pensait"])[0], b = santeCasFamilles_(c["Diagnostic final"])[0];
    if (!a || !b || a === b) return;
    (groupes["CH-" + santeCasBas_(a) + "-" + santeCasBas_(b)] = groupes["CH-" + santeCasBas_(a) + "-" + santeCasBas_(b)] || { a: a, b: b, ids: [] }).ids.push(c["Id cas"]);
  });
  if (!Object.keys(groupes).length) return;
  var actuels = {};
  santeCasChangements_().forEach(function (o) { actuels[o.Id] = o; });
  Object.keys(groupes).forEach(function (id) {
    var g = groupes[id], o = actuels[id], avant = o ? santeCasIds_(o["Cas (ids)"]) : [];
    var tous = santeCasIds_(avant.concat(g.ids).join(";"));
    if (o && tous.length === avant.length) return;
    if (!o) {
      o = {}; CAS_CHANG_ENTETES.forEach(function (c) { o[c] = CAS_PAS_NOTE; });
      o.Id = id; o.Arbre = g.a; o["Changement proposé"] = "L'appli pensait « " + g.a + " », c'était « " + g.b + " » : revoir les questions de cet arbre.";
      o["Touche un médicament"] = "non"; o.Danger = "non"; o.Statut = "a_surveiller";
    }
    o.Horodatage = santeCasFormat_(santeCasMaintenant_(), "yyyy-MM-dd HH:mm");
    o["Cas (ids)"] = tous.join(" ; "); o["Nombre de cas"] = tous.length;
    santeCasChangEcrire_(o);
  });
}

/* ---------- actions (droit « sante ») ---------- */
function santeCasTrouver_(cas, id) {
  var c = cas.filter(function (x) { return x["Id cas"] === String(id || ""); })[0];
  if (!c) throw new Error("Cas introuvable.");
  return c;
}
/* ce qui manque à un cas pour être complet, à la date du jour */
function santeCasManque_(c, jour) {
  var m = [], age = santeCasAge_(c["Ouvert le"], jour), vide = function (x) { return santeCasVide_(x, c[x]); };
  if (vide("Vu par le salarié") || c["Vu par le salarié"] === "Pas vue") m.push("pas vue");
  if (age >= 3 && vide("Suite J+3")) m.push("suite à 3 jours");
  if (age >= 30 && vide("Suite J+30")) m.push("suite à 30 jours");
  if (vide("Diagnostic final")) m.push("diagnostic final");
  if (vide("L'appli avait raison")) m.push("l'appli avait-elle raison ?");
  return m;
}
function santeCasDernier_(lignes, ev) {
  for (var i = (lignes || []).length - 1; i >= 0; i--) if (lignes[i].evenement === ev) return lignes[i].valeur;
  return "";
}
function santeCasCourt_(c, J, jour) {
  var l = J.lignes[c["Id cas"]];
  return { id: c["Id cas"], ouvert_le: c["Ouvert le"], animal: c.Animal, categorie: c["Catégorie"], pensait: c["L'appli pensait"], vu: c["Vu par le salarié"],
    etat: c["État"], clos_le: c["Clos le"], raison: santeCasVide_("L'appli avait raison", c["L'appli avait raison"]) ? CAS_PAS_ENCORE : c["L'appli avait raison"],
    signe: c["Signe qui aurait dû alerter"], diagnostic: c["Diagnostic final"], manque: santeCasManque_(c, jour),
    proposition: santeCasVide_("L'appli avait raison", c["L'appli avait raison"]) ? santeCasDernier_(l, "proposition") : "",
    reussite: santeCasDernier_(l, "réussite") || CAS_PAS_ENCORE };
}
function mod_sante_cas_liste_(u, p) {
  p = p || {};
  var J = santeCasJournalLire_(), jour = santeCasJour_(santeCasMaintenant_()), k = p.animal ? santeCasCle_(p.animal) : "";
  var l = santeCasLire_().filter(function (c) { return (!p.etat || c["État"] === String(p.etat)) && (!k || santeCasCle_(c.Animal) === k); });
  return { cas: l.slice(-300).reverse().map(function (c) { return santeCasCourt_(c, J, jour); }) };
}
function mod_sante_cas_(u, p) {
  var c = santeCasTrouver_(santeCasLire_(), p && p.id), J = santeCasJournalLire_(), jour = santeCasJour_(santeCasMaintenant_()), photos = [];
  var ligne = {};
  CAS_ENTETES.forEach(function (x) { ligne[x] = c[x]; });
  try {
    if (typeof mod_sante_photos_animal_ === "function")
      photos = mod_sante_photos_animal_(u, { numero: c.Animal, max: 12 }).photos.filter(function (f) { return String(f.quand).slice(0, 10) >= c["Ouvert le"]; });
  } catch (e) { photos = []; }
  return { cas: ligne, court: santeCasCourt_(c, J, jour), journal: J.lignes[c["Id cas"]] || [], photos: photos, direction: santeCasDirection_(u) };
}
function mod_sante_cas_completer_(u, p) {
  p = p || {};
  var colonne = String(p.colonne || ""), valeur = String(p.valeur === undefined || p.valeur === null ? "" : p.valeur).replace(/^'?\u2060/, "").trim().slice(0, 1000);
  var dir = santeCasDirection_(u);
  if (CAS_COL_TOUS.indexOf(colonne) < 0 && CAS_COL_DIRECTION.indexOf(colonne) < 0) throw new Error("Cette case ne se remplit pas à la main.");
  if (CAS_COL_DIRECTION.indexOf(colonne) >= 0 && !dir) throw new Error("Réservé à Kevin et à la direction.");
  if (!valeur) throw new Error("Rien à enregistrer.");
  if (CAS_CHOIX[colonne] && CAS_CHOIX[colonne].indexOf(valeur) < 0) throw new Error("Choisis : " + CAS_CHOIX[colonne].join(", ") + ".");
  var cas = santeCasLire_(), c = santeCasTrouver_(cas, p.cas), J = santeCasJournalLire_(), jour = santeCasJour_(santeCasMaintenant_());
  var source = colonne.indexOf("Suite") === 0 ? "suite" : CAS_COL_DIRECTION.indexOf(colonne) >= 0 ? "kevin" : "salarie";
  var ecrit = santeCasPoser_(J, c, colonne, valeur, "saisie", source, u.prenom, true);
  /* la direction peut corriger un jugement ; l'ancienne valeur reste au journal. Un salarié ne remplace jamais. */
  if (!ecrit && dir) { santeCasEcrireCase_(c, colonne, valeur); ecrit = true; }
  if (colonne === "Vu par le salarié" && ecrit) {
    santeCasPoser_(J, c, "Vu le", jour, "saisie", "salarie", u.prenom);
    santeCasPoser_(J, c, "Vu par", u.prenom, "saisie", "salarie", u.prenom);
  }
  if ((colonne === "Preuve" || colonne === "Diagnostic final") && !santeCasVide_("Preuve", c.Preuve)) {
    var conf = c.Preuve !== "jamais confirmé" && !santeCasVide_("Diagnostic final", c["Diagnostic final"]) ? "oui" : "non";
    if (c["Confirmé"] !== conf) { santeCasEcrireCase_(c, "Confirmé", conf); santeCasJournaliser_(J, c, "confirmation", "Confirmé", conf, "kevin", u.prenom, true); }
  }
  santeCasClore_(J, c, jour, u.prenom);
  santeCasChangementsAuto_(cas);
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "cas " + c["Id cas"] + " : " + colonne); } catch (e) { /* rien */ }
  return { enregistre: true, ecrit: ecrit, cas: santeCasCourt_(c, J, jour) };
}
function santeCasLundi_(jour) { var j = new Date(santeCasNb_(jour) * 864e5).getUTCDay(); return santeCasPlus_(jour, -((j + 6) % 7)); }
function mod_sante_cas_semaine_(u, p) {
  if (!santeCasDirection_(u)) throw new Error("Réservé à Kevin et à la direction.");
  p = p || {};
  var cas = santeCasLire_(), J = santeCasJournalLire_(), jour = santeCasJour_(santeCasMaintenant_());
  var lundi = santeCasDateDe_(p.lundi);
  if (!lundi) {   // sans demande : la dernière semaine où il s'est passé quelque chose
    var dernier = cas.reduce(function (m, c) { var d = santeCasDateDe_(c["Clos le"]) || c["Ouvert le"]; return d > m && d <= jour ? d : m; }, "");
    lundi = dernier || jour;
  }
  lundi = santeCasLundi_(lundi);
  var dim = santeCasPlus_(lundi, 6), dans = function (d) { return d >= lundi && d <= dim; };
  var semaine = cas.filter(function (c) { return dans(c["Ouvert le"]) || dans(santeCasDateDe_(c["Clos le"])); }).map(function (c) { return santeCasCourt_(c, J, jour); });
  var raison = { "oui": 0, "en partie": 0, "non": 0, "on ne saura pas": 0, "on ne sait pas encore": 0 };
  semaine.forEach(function (c) { raison[raison[c.raison] === undefined ? CAS_PAS_ENCORE : c.raison]++; });
  return { lundi: lundi, dimanche: dim, cette_semaine: santeCasLundi_(jour), nb: semaine.length, clos: semaine.filter(function (c) { return c.etat === "clos"; }).length,
    peu: semaine.length < CAS_SEMBLABLES, raison: raison, cas: semaine,
    erreurs: semaine.filter(function (c) { return c.raison === "non" || c.raison === "en partie"; }),
    mal_remplis: cas.filter(function (c) { return c["État"] !== "clos" && c["Ouvert le"] <= dim; }).map(function (c) { return santeCasCourt_(c, J, jour); })
      .filter(function (c) { return c.manque.length; }),
    changements: santeCasChangements_().map(santeCasChangPublic_), semblables: CAS_SEMBLABLES, decide: santeEstKevin_(u) };
}
function mod_sante_cas_changement_(u, p) {
  if (!santeEstKevin_(u)) throw new Error("Réservé à Kevin.");
  p = p || {};
  var statut = String(p.statut || ""), accord = p.accord_veterinaire === true || p.accord_veterinaire === "oui";
  if (["oui", "non", "plus_tard"].indexOf(statut) < 0) throw new Error("Choisis : oui, non ou plus tard.");
  var o = santeCasChangements_().filter(function (x) { return x.Id === String(p.id || ""); })[0];
  if (!o) throw new Error("Changement introuvable.");
  var pub = santeCasChangPublic_(o);
  if (o.Statut === statut && (!accord || pub.accord_veterinaire)) return { enregistre: true, deja: true, changement: pub };
  if (statut === "oui") {
    if (pub.nb < CAS_SEMBLABLES && !pub.danger) throw new Error("Pas encore : " + pub.nb + " cas. Il faut " + CAS_SEMBLABLES + " cas semblables, sauf danger.");
    if (pub.medicament && !accord && !pub.accord_veterinaire) throw new Error("Ça touche un médicament, une dose ou un délai : il faut l'accord du vétérinaire.");
  }
  var maintenant = santeCasFormat_(santeCasMaintenant_(), "yyyy-MM-dd HH:mm");
  o.Horodatage = maintenant; o.Statut = statut; o["Décidé par"] = u.prenom; o["Décidé le"] = maintenant;
  if (accord) o["Accord du vétérinaire"] = "oui";
  santeCasChangEcrire_(o);
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "changement d'arbre " + o.Id + " : " + statut); } catch (e) { /* rien */ }
  return { enregistre: true, changement: santeCasChangPublic_(o) };
}
