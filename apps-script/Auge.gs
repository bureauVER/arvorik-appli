/* =====================================================================
   Évènements de l'auge (refonte rations, lot 1) – côté base de la ferme. Aucune donnée de la ferme dans ce fichier.
   Actions (module « auge ») :
     auge.etat        → évènements des N derniers jours (kg recalculés à la lecture), conversions, taux « 1 h = … kg », lundi
     auge.evenement   → refus jetés, reste, repoussé, ration par-dessus
     auge.nettoyage   → nettoyage du lundi : 1 ligne « nettoyage », 2 « jete », 2 « reste », même groupe
     auge.annuler     → la ligne reste, elle n'est plus comptée
     auge.conversion  → poids du godet ou du m³ (Kevin), daté
   Onglets : « Auge_evenements », « Conversions ». On n'efface rien.
   Vague 1 : ces évènements ne changent PAS le plan des mélangeuses (effetPlan: false dans chaque réponse).
   Préfixe augev_ (« auge_ » est pris par Refus.gs).
   ===================================================================== */
var AUGEV_ONGLET = "Auge_evenements";
var AUGEV_CONV = "Conversions";
var AUGEV_ENTETES = ["id", "groupe", "saisi_le", "date", "heure", "heure_estimee", "code_lot", "couloir", "type", "valeur", "unite",
  "kg_convertis", "kg_confirme", "kg_heure", "vaches", "age_ration_j", "chauffe", "motif", "source", "auteur", "annule_le", "annule_par"];
var AUGEV_CONV_ENTETES = ["id", "saisi_le", "unite", "kg_par_unite", "du", "methode", "auteur"];
var AUGEV_LOT = "VL_BREHAND";
var AUGEV_UNITES = { heure: 48, m3: 100, godet: 100, kg: 50000 };   // plus grande valeur croyable
var AUGEV_M3_DEPART = { id: "conv-m3-depart", saisi_le: "", unite: "m3", kg_par_unite: 350, du: "2026-01-01", methode: "valeur de départ", auteur: "appli" };

function mod_auge_roles_() { return ["salarie", "chauffeur", "kevin"]; }

/* ---------- actions ---------- */
function mod_auge_etat_(u, p) {
  p = p || {};
  var tz = augev_tz_(), auj = augev_jour_(new Date(), tz);
  var n = Math.floor(Number(p.jours)); if (!(n >= 1 && n <= 400)) n = 14;
  var lundi = augev_isoPlus_(auj, -((new Date(auj + "T12:00:00Z").getUTCDay() + 6) % 7));
  var b = augev_bornes_(lundi), t = augev_taux_(auj);
  return {
    evenements: augev_liste_(augev_isoPlus_(auj, 1 - n), auj),
    conversions: augev_conversions_(),
    tauxHeure: { kg: t.kg === "" ? "" : augev_arrondi_(t.kg), vaches: t.vaches, source: t.source },
    lundi: { date: lundi, fait: b.source === "nettoyage", demanderReste: b.demanderReste, borne: { t: b.t, source: b.source } },
    droits: { passe: augev_estKevin_(u) },
    rev: augev_lignes_(AUGEV_ONGLET).reduce(function (n, o) { return n + (augev_annulee_(o) ? 2 : 1); }, 0),   // monte à chaque ligne ou annulation : le téléphone sait si sa lecture est vieille
    effetPlan: false
  };
}

function mod_auge_evenement_(u, p) {
  augev_ecriture_(p);
  var id = augev_id_(p.id);
  if (augev_connu_(id)) return mod_auge_etat_(u, {});   // renvoi de la file hors réseau

  var type = String(p.type || ""), couloir = String(p.couloir || ""), unite = String(p.unite || ""), motif = String(p.motif || "");
  if (["reste", "jete", "repousse", "par_dessus"].indexOf(type) < 0) throw new Error("Choisis : reste, jeté, repoussé ou par-dessus.");
  if (["nord", "sud", "tout"].indexOf(couloir) < 0) throw new Error("Choisis le couloir : nord ou sud.");
  if (motif && ["chauffe", "refuse", "lundi", "autre"].indexOf(motif) < 0) throw new Error("Raison inconnue.");
  var valeur = "";
  if (augev_vide_(p.valeur)) {
    if (type === "jete" || type === "reste") throw new Error("Donne la quantité.");
    unite = "";
  } else {
    if (!augev_uniteOk_(unite)) throw new Error("Choisis l'unité : godets, m³, heures ou kg.");
    valeur = augev_nombre_(p.valeur, 0, AUGEV_UNITES[unite], "La quantité");
    if (type === "jete" && !(valeur > 0)) throw new Error("La quantité jetée doit être plus grande que 0.");
  }
  var q = augev_quand_(u, p), t = augev_taux_(q.date, p.vaches);
  var o = augev_ligne_(u, q, t, { id: id, groupe: "", couloir: couloir, type: type, valeur: valeur, unite: unite, motif: motif,
    chauffe: p.chauffe === true || p.chauffe === "oui" || motif === "chauffe" ? "oui" : "non" });
  /* reste : les heures sont gardées dans « valeur », le poids que la personne a confirmé ou corrigé à part */
  if (type === "reste" && !augev_vide_(p.kgConfirme)) o.kg_confirme = augev_nombre_(p.kgConfirme, 0, 50000, "Poids du reste");
  augev_ajouter_(AUGEV_ONGLET, AUGEV_ENTETES, o);
  augev_semerConversions_();
  augev_journal_(u, "auge.evenement", "rien → " + type + " " + couloir + " " + (valeur === "" ? "" : valeur + " " + unite) + (o.kg_confirme === "" ? "" : " (" + o.kg_confirme + " kg confirmés)") + " le " + q.date + (q.heure ? " à " + q.heure : ", heure non notée"));
  return mod_auge_etat_(u, {});
}

function mod_auge_nettoyage_(u, p) {
  augev_ecriture_(p);
  var id = augev_id_(p.id);
  if (augev_connu_(id)) return mod_auge_etat_(u, {});

  var jete = p.jete || {}, resteH = p.resteH || {}, lignes = {};
  ["nord", "sud"].forEach(function (c) {
    var j = jete[c] || {}, v = augev_vide_(j.valeur) ? 0 : augev_nombre_(j.valeur, 0, 50000, "Jeté au " + c);
    var unite = String(j.unite || "") || (v === 0 ? "kg" : "");
    if (!augev_uniteOk_(unite)) throw new Error("Jeté au " + c + " : choisis l'unité.");
    if (v > AUGEV_UNITES[unite]) throw new Error("Jeté au " + c + " : quantité trop grande.");
    lignes[c] = { jete: v, unite: unite, reste: augev_nombre_(resteH[c], 0, 48, "Reste au " + c + " (en heures)") };
  });
  var confirme = augev_vide_(p.resteConfirmeKg) ? "" : augev_nombre_(p.resteConfirmeKg, 0, 50000, "Poids du reste");
  var part = { nord: "", sud: "" };
  if (confirme !== "") {
    var h = lignes.nord.reste + lignes.sud.reste;
    part.nord = augev_arrondi_(h > 0 ? confirme * lignes.nord.reste / h : confirme / 2);
    part.sud = augev_arrondi_(confirme - part.nord);
  }
  var q = augev_quand_(u, p), t = augev_taux_(q.date);
  if (!q.heure) throw new Error("Donne l'heure du nettoyage.");   // la semaine commence à cette heure-là
  var commun = function (suffixe, couloir, type, valeur, unite) {
    return augev_ligne_(u, q, t, { id: id + suffixe, groupe: id, couloir: couloir, type: type, valeur: valeur, unite: unite, motif: "lundi", chauffe: "non" });
  };
  var rows = [commun("", "tout", "nettoyage", "", "")];
  rows.push(commun("-jn", "nord", "jete", lignes.nord.jete, lignes.nord.unite));
  rows.push(commun("-js", "sud", "jete", lignes.sud.jete, lignes.sud.unite));
  ["nord", "sud"].forEach(function (c) {
    var o = commun(c === "nord" ? "-rn" : "-rs", c, "reste", lignes[c].reste, "heure");
    o.kg_confirme = part[c];
    rows.push(o);
  });
  augev_ajouter_(AUGEV_ONGLET, AUGEV_ENTETES, rows);
  augev_semerConversions_();
  augev_journal_(u, "auge.nettoyage", "rien → nettoyage du " + q.date + " à " + q.heure + ", reste " + lignes.nord.reste + " h nord et " +
    lignes.sud.reste + " h sud" + (confirme === "" ? "" : ", " + confirme + " kg confirmés"));
  return mod_auge_etat_(u, {});
}

function mod_auge_annuler_(u, p) {
  augev_ecriture_(p);
  var id = String(p.id || ""), tz = augev_tz_(), m = new Date();
  var rows = augev_lignes_(AUGEV_ONGLET);
  var vise = rows.filter(function (o) { return String(o.id) === id; })[0];
  if (!id || !vise) throw new Error("Saisie introuvable.");
  var groupe = String(vise.groupe || "");   // un nettoyage s'annule en entier
  var concernees = rows.filter(function (o) { return (groupe ? String(o.groupe) === groupe : String(o.id) === id) && !augev_annulee_(o); });
  if (!concernees.length) return mod_auge_etat_(u, {});
  if (!augev_estKevin_(u) && !(String(vise.auteur) === String(u.prenom) && augev_saisiLe_(vise.saisi_le, tz).slice(0, 10) === augev_jour_(m, tz)))
    throw new Error("Tu peux annuler seulement ta saisie du jour. Demande à Kevin.");
  var sh = SpreadsheetApp.getActive().getSheetByName(AUGEV_ONGLET), ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var cLe = ent.indexOf("annule_le") + 1, cPar = ent.indexOf("annule_par") + 1;
  concernees.forEach(function (o) {
    sh.getRange(o._ligne, cLe).setValue("'" + augev_jour_(m, tz) + " " + Utilities.formatDate(m, tz, "HH:mm"));
    sh.getRange(o._ligne, cPar).setValue(augev_case_(u.prenom));
  });
  augev_journal_(u, "auge.annuler", String(vise.type) + " " + String(vise.couloir) + " du " + augev_date_(vise.date, tz) + " → annulé");
  return mod_auge_etat_(u, {});
}

function mod_auge_conversion_(u, p) {
  augev_ecriture_(p);
  if (!augev_estKevin_(u)) throw new Error("Réservé à Kevin.");
  var id = augev_id_(p.id), unite = String(p.unite || "");
  if (augev_lignes_(AUGEV_CONV).some(function (o) { return String(o.id) === id; })) return mod_auge_etat_(u, {});
  if (unite !== "m3" && unite !== "godet") throw new Error("Choisis : godet ou m³.");
  var kg = augev_nombre_(p.kgParUnite, 1, 5000, "Le poids"), du = String(p.du || "");
  if (!augev_dateOk_(du)) throw new Error("Depuis quelle date ?");
  var avant = augev_kgParUnite_(augev_conversions_(), unite, du);
  augev_semerConversions_();
  augev_ajouter_(AUGEV_CONV, AUGEV_CONV_ENTETES, { id: augev_case_(id), saisi_le: new Date(), unite: unite, kg_par_unite: kg,
    du: "'" + du, methode: augev_case_(String(p.methode || "").slice(0, 120)), auteur: augev_case_(u.prenom) });
  augev_remplirVides_(unite);
  augev_journal_(u, "auge.conversion", unite + " : " + (avant === "" ? "inconnu" : avant + " kg") + " → " + kg + " kg depuis le " + du);
  return mod_auge_etat_(u, {});
}

/* ---------- lecture, partagée avec les autres fichiers ---------- */
/* Évènements non annulés du « du » au « au » (AAAA-MM-JJ), kg convertis. kg et kg_convertis = "" : poids à préciser, jamais 0. */
function augev_liste_(du, au) {
  var tz = augev_tz_(), conv = augev_conversions_(), out = [];
  augev_lignes_(AUGEV_ONGLET).forEach(function (o) {
    var date = augev_date_(o.date, tz);
    if (augev_annulee_(o) || (du && date < du) || (au && date > au)) return;
    var x = {};
    AUGEV_ENTETES.forEach(function (e) { if (e !== "annule_le" && e !== "annule_par") x[e] = augev_vide_(o[e]) ? "" : o[e]; });
    x.id = String(x.id); x.groupe = String(x.groupe); x.date = date; x.heure = augev_heure_(o.heure, tz); x.saisi_le = augev_saisiLe_(o.saisi_le, tz);
    var calc = augev_calcul_(x, conv);
    x.kg_convertis = calc;
    x.kg = augev_vide_(x.kg_confirme) ? calc : Number(x.kg_confirme);
    x.a_preciser = x.kg === "" && x.valeur !== "";
    out.push(x);
  });
  return out.sort(function (a, b) { var i = a.date + a.heure, j = b.date + b.heure; return i < j ? -1 : i > j ? 1 : 0; });
}

/* Début de la semaine de calcul : le nettoyage du lundi, sinon la 1re mélangeuse VL de ce lundi. */
function augev_bornes_(lundiIso) {
  var lundi = String(lundiIso || ""), ev = augev_liste_(lundi, lundi);
  var net = ev.filter(function (x) { return x.type === "nettoyage"; }).pop();
  if (net) return { t: lundi + "T" + net.heure, source: "nettoyage", demanderReste: false };
  /* le reste d'avant la 1re mélangeuse, donné après coup (motif « lundi »), suffit */
  var dit = ev.filter(function (x) { return x.type === "reste" && x.motif === "lundi"; }).map(function (x) { return x.couloir; });
  var repondu = dit.indexOf("tout") >= 0 || (dit.indexOf("nord") >= 0 && dit.indexOf("sud") >= 0);   // un seul couloir ne suffit pas
  var h = augev_distributions_(lundi, lundi).map(function (d) { return d.heure; }).filter(function (x) { return x; }).sort()[0];
  return { t: h ? lundi + "T" + h : "", source: h ? "melangeuse" : "", demanderReste: !repondu };
}

/* ---------- outils ---------- */
function augev_tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function augev_jour_(d, tz) { return Utilities.formatDate(d, tz, "yyyy-MM-dd"); }
function augev_date_(v, tz) { return v instanceof Date ? augev_jour_(v, tz) : String(v || "").replace(/^'/, ""); }
function augev_heure_(v, tz) {
  var s = v instanceof Date ? Utilities.formatDate(v, tz, "HH:mm") : String(v || "").replace(/^'/, "");
  var m = /(?:^|[ T])(\d{1,2}):(\d{2})/.exec(s);
  return m ? ("0" + m[1]).slice(-2) + ":" + m[2] : "";
}
function augev_saisiLe_(v, tz) { return v instanceof Date ? augev_jour_(v, tz) + " " + Utilities.formatDate(v, tz, "HH:mm") : String(v || "").replace(/^'/, ""); }
function augev_isoPlus_(iso, n) { return new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
function augev_dateOk_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T12:00:00Z")) && augev_isoPlus_(s, 0) === s; }
function augev_vide_(v) { return v === undefined || v === null || v === ""; }
function augev_uniteOk_(u) { return Object.prototype.hasOwnProperty.call(AUGEV_UNITES, u); }
function augev_arrondi_(kg) { return Math.round(kg * 100) / 100; }
function augev_nombre_(v, min, max, quoi) {
  var n = augev_vide_(v) ? NaN : Number(String(v).replace(",", ".").replace(/\s/g, ""));
  if (!(n >= min && n <= max)) throw new Error(quoi + " : un nombre entre " + min + " et " + max + ".");
  return n;
}
function augev_estKevin_(u) { return !!u && (u.role === "kevin" || u.role === "admin"); }
function augev_ecriture_(p) { if (!p || !p._ecriture) throw new Error("Cette action doit être envoyée comme une saisie."); }
function augev_id_(v) {
  var id = String(v || "");
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) throw new Error("Saisie sans numéro : mets l'appli à jour.");
  return id;
}
/* un texte reste un texte dans la feuille, avec l'Api.gs d'aujourd'hui comme avec celui de la 0.6.4 */
function augev_case_(v) {
  if (typeof caseApi_ === "function") return caseApi_(v);
  return typeof v === "string" && /^[\s\u200b-\u200f\u2060\ufeff]*[=+\-@]/.test(v) ? "'" + v : v;
}
function augev_journal_(u, action, detail) {
  if (typeof journalApi_ === "function") { try { journalApi_(u, action, detail); } catch (e) {} }
}

/* Toutes les lignes d'un onglet, avec leur numéro (_ligne). Ne crée rien. */
function augev_lignes_(nom) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), ent = v[0];
  return v.slice(1).map(function (r, i) { var o = { _ligne: i + 2 }; ent.forEach(function (e, j) { o[String(e)] = r[j]; }); return o; });
}
/* La feuille est agrandie AVANT d'écrire un en-tête au-delà de sa dernière colonne. Plusieurs lignes : écrites d'un seul coup, toutes ou aucune. */
function augev_ajouter_(nom, entetes, o) {
  var sh = ongletApi_(nom, entetes), large = sh.getLastColumn();
  var ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0] : [];
  var manque = entetes.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    if (typeof sh.getMaxColumns === "function" && sh.getMaxColumns() < large + manque.length) sh.insertColumnsAfter(sh.getMaxColumns(), large + manque.length - sh.getMaxColumns());
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  var rows = [].concat(o).map(function (x) { return ent.map(function (e) { return x[e] === undefined ? "" : x[e]; }); }), deb = sh.getLastRow() + 1;
  if (rows.length === 1) { sh.appendRow(rows[0]); return; }
  if (typeof sh.insertRowsAfter === "function" && sh.getMaxRows() < deb + rows.length - 1) sh.insertRowsAfter(sh.getMaxRows(), rows.length);
  sh.getRange(deb, 1, rows.length, ent.length).setValues(rows);
}
function augev_connu_(id) { return augev_lignes_(AUGEV_ONGLET).some(function (o) { return String(o.id) === id || String(o.groupe) === id; }); }
function augev_annulee_(o) { return !augev_vide_(o.annule_le); }

/* Date et heure du geste. p.date / p.heure = données par la personne ; sinon l'heure où la saisie a été faite sur le téléphone. */
function augev_quand_(u, p) {
  var tz = augev_tz_(), m = new Date(), geste = typeof mel_quandGeste_ === "function" ? mel_quandGeste_(p, m) : m;
  var auj = augev_jour_(m, tz), jourGeste = augev_jour_(geste, tz), date = String(p.date || "") || jourGeste, heure = "";
  if (!augev_dateOk_(date)) throw new Error("Date illisible.");
  if (date > auj) throw new Error("Cette date n'est pas encore arrivée.");
  var passe = date < jourGeste;   // saisie partie en retard : pas une date passée
  if (passe && !augev_estKevin_(u)) throw new Error("Seul Kevin peut noter un jour passé.");
  if (!augev_vide_(p.heure)) {
    heure = augev_heure_(p.heure, tz);
    if (!heure || heure > "23:59" || heure.slice(3) > "59") throw new Error("Heure illisible.");
    /* 10 minutes de marge : l'horloge du téléphone et celle du serveur ne sont pas à la seconde */
    if (date === auj && date === augev_jour_(new Date(m.getTime() + 6e5), tz) && heure > Utilities.formatDate(new Date(m.getTime() + 6e5), tz, "HH:mm")) throw new Error("Cette heure n'est pas encore passée.");
  }
  return { date: date, heure: heure || (passe ? "" : Utilities.formatDate(geste, tz, "HH:mm")), estimee: heure ? "non" : "oui", source: passe ? "rattrapage" : "appli", saisi: m };
}

/* « 1 h de ration » de tout le troupeau = vaches × kg brut par vache ÷ 24, sans marge. kg = "" si on ne sait pas. */
function augev_taux_(dateIso, vachesSaisies) {
  var res = { kg: "", vaches: "", source: "" }, f = null, brut = 0, source = "";
  var feuille = function () {
    if (!f && typeof mel_lireFeuille_ === "function") { try { f = mel_lireFeuille_(); } catch (e) {} }
    return f;
  };
  var v = Number(vachesSaisies);
  /* la même consommation partout (Conso.gs), quand elle est là ; le réglage de Kevin passe devant */
  if (typeof conso_vl_ === "function") {
    try {
      var c = conso_vl_(augev_tz_(), dateIso);
      if (c && c.kgH > 0) {
        var saisies = v > 0 && v <= 2000, r = typeof refus_reglage_ === "function" ? Number(String(refus_reglage_("refus.conso_kg_h_vl_brehand", 0)).replace(",", ".")) : 0;
        if (saisies) return { kg: Math.round(c.kgVacheJour * v / 24 * 10000) / 10000, vaches: v, source: c.source };
        if (r > 0) return { kg: r, vaches: c.vaches, source: "reglage" };
        return { kg: c.kgH, vaches: c.vaches, source: c.source };
      }
    } catch (e) {}
  }
  if (!(v > 0 && v <= 2000)) {
    v = 0;
    if (typeof mel_vlVaches_ === "function") {
      try { v = Number(mel_vlVaches_(feuille() || { reglageVache: { vaches: 0 } }, augev_jour_(new Date(), augev_tz_())).v) || 0; } catch (e) {}
    }
  }
  if (v > 0) res.vaches = v;
  if (typeof rationref_pourMoteur_ === "function") {
    try {
      var lignes = rationref_pourMoteur_(AUGEV_LOT, dateIso);
      if (lignes && lignes.length) {
        if (typeof ARV_MOTEUR !== "undefined" && ARV_MOTEUR.rationDuJour) {
          var R = ARV_MOTEUR.rationDuJour(lignes);
          if (R && R.ok) brut = Number(R.brutVache) || 0;
        } else {
          brut = lignes.reduce(function (s, l) { return s + Number(l.kgMS) / (Number(l.ms) / 100); }, 0);
        }
        if (brut > 0 && isFinite(brut)) source = "appli"; else brut = 0;
      }
    } catch (e) { brut = 0; }
  }
  if (!brut && feuille()) {
    brut = (f.ration100 || []).reduce(function (s, a) { return s + (a.kgBrut > 0.001 ? Number(a.kgBrut) : 0); }, 0);
    if (brut > 0) source = "feuille";
  }
  res.source = source;
  if (v > 0 && brut > 0) res.kg = Math.round(v * brut / 24 * 10000) / 10000;
  return res;
}

/* Distributions VL connues entre deux dates : l'appli (Chargements) et l'ancienne feuille. heure = "" si inconnue. */
function augev_distributions_(du, au) {
  var tz = augev_tz_(), par = {}, out = [];
  augev_lignes_("Chargements").forEach(function (o) {
    var date = augev_date_(o.date, tz);
    if (date < du || date > au || !/^VL/.test(String(o.tournee))) return;
    var cle = date + "|" + String(o.id_chargement || "").split("#")[0], x = par[cle] || (par[cle] = { date: date, fin: "", premiere: "" });
    if (String(o.type) === "fin") x.fin = augev_heure_(o.debut_distribution, tz) || augev_heure_(o.fin_distribution, tz) || augev_heure_(o.heure, tz);
    else { var h = augev_heure_(o.heure, tz); if (h && (!x.premiere || h < x.premiere)) x.premiere = h; }
  });
  for (var k in par) out.push({ date: par[k].date, heure: par[k].fin || par[k].premiere });
  if (typeof mel_lireFeuille_ === "function") {
    try {
      (mel_lireFeuille_().histoVL || []).forEach(function (h) {
        var date = String(h.distribution || "").slice(0, 10) || String(h.date || "");
        if (/^v/i.test(h.lot) && h.kgVL > 0 && date >= du && date <= au) out.push({ date: date, heure: augev_heure_(h.distribution, tz) });
      });
    } catch (e) {}
  }
  return out;
}
/* Jours depuis la dernière distribution VL connue avant le geste ; "" si aucune dans les 30 jours. */
function augev_age_(date, heure) {
  var avant = augev_distributions_(augev_isoPlus_(date, -30), date).filter(function (d) { return d.date < date || (d.heure && d.heure <= heure); });
  if (!avant.length) return "";
  var der = avant.map(function (d) { return d.date; }).sort().pop();
  return Math.round((Date.parse(date + "T12:00:00Z") - Date.parse(der + "T12:00:00Z")) / 864e5);
}

/* Les lignes de « Conversions » ; le m³ de départ y est, même avant la première écriture. */
function augev_conversions_() {
  var tz = augev_tz_(), l = augev_lignes_(AUGEV_CONV);
  if (!l.length) return [AUGEV_M3_DEPART];
  return l.map(function (o) {
    return { id: String(o.id), saisi_le: augev_saisiLe_(o.saisi_le, tz), unite: String(o.unite), kg_par_unite: Number(o.kg_par_unite),
      du: augev_date_(o.du, tz), methode: String(o.methode || ""), auteur: String(o.auteur || "") };
  });
}
function augev_semerConversions_() {
  if (augev_lignes_(AUGEV_CONV).length) return;
  var o = {}; for (var k in AUGEV_M3_DEPART) o[k] = AUGEV_M3_DEPART[k];
  o.saisi_le = new Date(); o.du = "'" + o.du;
  augev_ajouter_(AUGEV_CONV, AUGEV_CONV_ENTETES, o);
}
/* Poids valable à la date (la dernière écrite gagne) ; sinon le premier connu après ; "" si jamais pesé. */
function augev_kgParUnite_(conv, unite, date) {
  var avant = null, apres = null;
  conv.forEach(function (c) {
    if (c.unite !== unite || !(c.kg_par_unite > 0)) return;
    if (c.du <= date) { if (!avant || c.du >= avant.du) avant = c; }
    else if (!apres || c.du <= apres.du) apres = c;
  });
  return avant ? avant.kg_par_unite : apres ? apres.kg_par_unite : "";
}
/* Valeur convertie en kg (sans le poids confirmé). Heure : taux du jour du geste ; un seul couloir = la moitié. */
function augev_calcul_(x, conv) {
  if (augev_vide_(x.valeur) || !x.unite) return "";
  var v = Number(x.valeur);
  if (v === 0) return 0;
  if (x.unite === "kg") return v;
  if (x.unite === "heure") {
    var t = Number(x.kg_heure);
    return t > 0 ? augev_arrondi_(v * t / (x.couloir === "tout" ? 1 : 2)) : "";
  }
  var k = augev_kgParUnite_(conv, x.unite, x.date);
  return k === "" ? "" : augev_arrondi_(v * k);
}

function augev_ligne_(u, q, t, e) {
  var o = {
    id: augev_case_(e.id), groupe: augev_case_(e.groupe), saisi_le: q.saisi, date: "'" + q.date, heure: q.heure ? "'" + q.heure : "", heure_estimee: q.estimee,
    code_lot: AUGEV_LOT, couloir: e.couloir, type: e.type, valeur: e.valeur, unite: e.unite, kg_confirme: "", kg_heure: t.kg, vaches: t.vaches,
    age_ration_j: q.age === undefined ? (q.age = augev_age_(q.date, q.heure)) : q.age, chauffe: e.chauffe, motif: e.motif, source: q.source, auteur: augev_case_(u.prenom), annule_le: "", annule_par: ""
  };
  o.kg_convertis = augev_calcul_({ valeur: e.valeur, unite: e.unite, couloir: e.couloir, date: q.date, kg_heure: t.kg }, augev_conversions_());
  return o;
}

/* Après un nouveau poids : les cases « kg_convertis » VIDES de cette unité sont remplies. Une case remplie n'est jamais changée. */
function augev_remplirVides_(unite) {
  var tz = augev_tz_(), conv = augev_conversions_(), rows = augev_lignes_(AUGEV_ONGLET);
  if (!rows.length) return;
  var sh = SpreadsheetApp.getActive().getSheetByName(AUGEV_ONGLET);
  var col = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf("kg_convertis") + 1;
  rows.forEach(function (o) {
    if (String(o.unite) !== unite || !augev_vide_(o.kg_convertis) || augev_vide_(o.valeur)) return;
    var kg = augev_calcul_({ valeur: o.valeur, unite: unite, couloir: String(o.couloir), date: augev_date_(o.date, tz), kg_heure: o.kg_heure }, conv);
    if (kg !== "") sh.getRange(o._ligne, col).setValue(kg);
  });
}
