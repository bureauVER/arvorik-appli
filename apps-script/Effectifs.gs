/* =====================================================================
   Effectifs.gs – « Effectifs de chaque lot » (refonte, vague 2). Contrat V2 § (a) et (c), onglet « Effectifs_jour ».
   - Le passage du matin écrit les lignes DIRECTEMENT dans la feuille (source « horizon ») : date en texte ou en vraie date,
     nombre en texte, ligne sans id, lot en minuscules sont acceptés. Lot inconnu ou nombre illisible : ligne ignorée, dit à Kevin.
   - Effectif d'un jour = la dernière ligne « main » du jour ; sinon la PREMIÈRE ligne « horizon » du jour ; sinon la dernière
     connue de 3 jours au plus (ancien) ; sinon l'ancien chemin (box : case du passage du matin ; autres lots : export, feuille) ; sinon null. Jamais 0 à la place d'inconnu.
   - On ajoute des lignes, on n'en modifie et on n'en efface aucune. Aucun effectif écrit dans ce fichier.
   ===================================================================== */
var EFFECTIFS_ONGLET = "Effectifs_jour";
var EFFECTIFS_ENTETES = ["date", "code_lot", "effectif", "source", "saisi_le", "auteur", "id"];
var EFFECTIFS_LOTS = [["VL_BREHAND", "Vaches à la traite"], ["BOX2", "Box 2"], ["BOX3", "Box 3"], ["BOX_VELAGE", "Box vêlage"],
  ["TAR_MAGUELO", "Maguelo"], ["GEN_HANGAR", "Hangar génisses"], ["GEN_PLEMY", "Plémy"], ["PORCHERIE", "Porcherie"]];
var EFFECTIFS_MAX = 1000;
var EFFECTIFS_JOURS_ANCIEN = 3;   // au-delà, la dernière valeur connue ne compte plus

function mod_effectifs_roles_() { return ["salarie", "chauffeur", "kevin"]; }

/* ---------- lire une case ---------- */
function effectifs_nom_(code) { var l = EFFECTIFS_LOTS.filter(function (x) { return x[0] === code; })[0]; return l ? l[1] : ""; }
function effectifs_code_(v) {
  var s = String(v === null || v === undefined ? "" : v).replace(/[\u2060']/g, "").trim().toUpperCase().replace(/[\s-]+/g, "_").replace(/^BOX_(\d)$/, "BOX$1");   // « Box 3 » = BOX3
  return effectifs_nom_(s) ? s : "";
}
/* entier de 0 à 1 000, ou null */
function effectifs_nombre_(v) {
  if (typeof v !== "number") {
    var s = (typeof v === "string" ? v : "").replace(/[\s\u00a0\u202f\u2060']/g, "").replace(",", ".");
    if (!/^\d+(\.0+)?$/.test(s)) return null;
    v = Number(s);
  }
  return isFinite(v) && v % 1 === 0 && v >= 0 && v <= EFFECTIFS_MAX ? v : null;
}
function effectifs_estDate_(v) { return Object.prototype.toString.call(v) === "[object Date]" && !isNaN(v.getTime()); }
/* « AAAA-MM-JJ » (vraie date ou texte), ou "" */
function effectifs_jour_(v) {
  if (effectifs_estDate_(v)) return jourIsoApi_(v);
  var s = String(v === null || v === undefined ? "" : v).replace(/[\u2060']/g, "").trim().slice(0, 10).replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1"), d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T12:00:00Z") : null;
  return d && !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : "";
}
function effectifs_plus_(iso, n) { return new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
function effectifs_jj_(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
/* « Saisi le » → « saisi_le » : un onglet créé par le passage du matin peut avoir des titres écrits autrement */
function effectifs_entete_(v) { return String(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""); }

/* les lignes lisibles : [{date, code, effectif, source (main|horizon), t, i, auteur, id}] ; les autres sont dites à Kevin */
function effectifs_lignes_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(EFFECTIFS_ONGLET), out = [], rejets = [];
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), ent = v[0].map(effectifs_entete_);
  v.slice(1).forEach(function (r, i) {
    var o = {}; ent.forEach(function (e, j) { o[e] = r[j]; });
    var lot = String(o.code_lot === undefined ? "" : o.code_lot).trim(), brut = String(o.effectif === undefined ? "" : o.effectif).trim();
    if (!lot && !brut) return;
    var date = effectifs_jour_(o.date), code = effectifs_code_(lot), n = effectifs_nombre_(o.effectif);
    if (!date || !code || n === null) {
      if (brut || !code) rejets.push({ date: date, lot: lot, pourquoi: !code ? "lot inconnu" : !date ? "date illisible" : "nombre illisible" });
      return;   // case effectif vide d'un lot connu : pas lu par le passage, rien à dire
    }
    out.push({ date: date, code: code, effectif: n, source: String(o.source || "").trim().toLowerCase() === "main" ? "main" : "horizon",
      t: effectifs_estDate_(o.saisi_le) ? o.saisi_le.getTime() : 0, i: i, auteur: String(o.auteur || ""), id: String(o.id || "") });
  });
  effectifs_prevenir_(rejets);
  return out;
}
/* Kevin est prévenu une fois par lot et par jour écrit ; les vieilles lignes (plus de 3 jours) ne sont pas redites. Ne bloque jamais. */
function effectifs_prevenir_(rejets) {
  if (!rejets.length) return;
  try {
    var auj = jourIsoApi_(new Date()), limite = effectifs_plus_(auj, -EFFECTIFS_JOURS_ANCIEN), cache = CacheService.getScriptCache(), deja = null;
    rejets.forEach(function (x) {
      if (x.date && x.date < limite) return;
      var lot = x.lot.replace(/[^A-Za-z0-9À-ÿ _-]/g, "").slice(0, 30) || "(vide)";
      var id = ("effectifs_" + x.pourquoi.replace(/\s/g, "_") + "_" + lot.replace(/[^A-Za-z0-9_-]/g, "_") + "_" + (x.date || "sansdate")).slice(0, 80);
      if (cache.get(id)) return;
      cache.put(id, "1", 21600);
      deja = deja || alertesLignesApi_();
      if (deja.some(function (a) { return a.id === id; })) return;
      alerteApi_({ niveau: "orange", pour: "kevin", id: id, lien: "melangeuse", module: "melangeuse",
        texte: "Effectifs : une ligne du lot « " + lot + " »" + (x.date ? " du " + effectifs_jj_(x.date) : "") + " est ignorée (" + x.pourquoi + "). Regarde l'onglet Effectifs_jour." });
    });
  } catch (e) {}
}

/* ---------- l'effectif d'un lot ---------- */
/* la ligne qui compte ce jour-là : dernière « main », sinon première « horizon », sinon null */
function effectifs_duJour_(lignes, code, dateIso) {
  var L = lignes.filter(function (l) { return l.code === code && l.date === dateIso; });
  var main = L.filter(function (l) { return l.source === "main"; }).sort(function (a, b) { return a.t - b.t || a.i - b.i; });
  return main.length ? main[main.length - 1] : L[0] || null;
}
/* cases du classeur de l'appli remplies chaque matin par le passage (sans date) : la case, ou null si vide, pas un nombre, ou ligne d'un autre box */
var EFFECTIFS_CASES = { BOX2: ["Réglages génisses", 10], BOX3: ["Réglages génisses", 11], BOX_VELAGE: ["Réglages génisses", 12] };
function effectifs_caseBox_(code) {
  var c = EFFECTIFS_CASES[code], sh = SpreadsheetApp.getActive().getSheetByName(c[0]);
  if (!sh || sh.getLastRow() < c[1]) return null;
  var v = sh.getRange(c[1], 1, 1, 2).getValues()[0], dit = /(^|_)box_?(\d)/.exec(effectifs_entete_(v[0]));
  if (dit && "BOX" + dit[2] !== code) return null;   // la feuille a bougé : rien plutôt que le nombre d'un autre box
  return effectifs_nombre_(v[1]);
}
/* l'ancien chemin : box = case du passage du matin ; autres lots = export Horizon, feuille de la mélangeuse. {effectif, source, le, par} ou null */
function effectifs_ancienChemin_(code, dateIso) {
  var auj = jourIsoApi_(new Date());
  try {
    if (EFFECTIFS_CASES[code]) {
      var n = dateIso < auj ? null : effectifs_caseBox_(code);   // pas de date : ne dit rien d'un jour passé
      return n === null ? null : { effectif: n, source: "passage Horizon, date inconnue", le: "", par: "passage Horizon" };
    }
    if (code === "VL_BREHAND" && typeof stocksEffectifsHorizon_ === "function") {
      var eff = stocksEffectifsHorizon_(), col = String(typeof mel_reglage_ === "function" ? mel_reglage_("melangeuse.effectif_colonne", "Bréhand – Vache en lait") : "Bréhand – Vache en lait");
      var age = eff && eff.date ? (Date.parse(dateIso) - Date.parse(eff.date)) / 864e5 : null, x = null;
      if (age !== null && age >= 0 && age <= EFFECTIFS_JOURS_ANCIEN) Object.keys(eff.valeurs || {}).forEach(function (k) {
        if (stocksCleCol_(k) === stocksCleCol_(col) && Number(eff.valeurs[k]) > 0) x = Math.round(Number(eff.valeurs[k]));
      });
      if (x !== null) return { effectif: x, source: "Horizon du " + effectifs_jj_(eff.date), le: eff.date, par: "Horizon" };
    }
  } catch (err) {}
  /* la feuille n'a pas de date : elle ne dit rien d'un jour passé */
  if (dateIso < auj || typeof mel_lireFeuille_ !== "function") return null;
  try {
    var f = mel_lireFeuille_(), v = 0;
    if (code === "VL_BREHAND") v = Number(f.reglageVache && f.reglageVache.vaches) || 0;
    else if (code === "GEN_PLEMY") v = Number(f.plemy && f.plemy.animaux) || 0;
    else if (code === "TAR_MAGUELO" || code === "GEN_HANGAR") ((f.premix && f.premix.lots) || []).forEach(function (l) { if (l.code === code) v += Number(l.bovins) || 0; });
    return v > 0 ? { effectif: Math.round(v), source: "feuille mélangeuse", le: "", par: "" } : null;
  } catch (err2) { return null; }
}
/* {effectif, source, le, par, ancien} ou null. source d'une ligne de l'onglet : « horizon » ou « main » ; sinon l'ancien chemin, en clair.
   lignes : facultatif, pour ne lire l'onglet qu'une fois. */
function effectifs_lot_(code, dateIso, lignes) {
  var c = effectifs_code_(code), jour = effectifs_jour_(dateIso || new Date());
  if (!c || !jour) return null;
  var L = lignes || effectifs_lignes_();
  for (var i = 0; i <= EFFECTIFS_JOURS_ANCIEN; i++) {
    var d = effectifs_plus_(jour, -i), l = effectifs_duJour_(L, c, d);
    if (l) return { effectif: l.effectif, source: l.source, le: d, par: l.auteur, ancien: i > 0 };
  }
  var a = effectifs_ancienChemin_(c, jour);
  return a ? { effectif: a.effectif, source: a.source, le: a.le, par: a.par, ancien: a.le !== jour } : null;
}
function effectifs_etat_(jour, lignes) {
  var L = lignes || effectifs_lignes_();
  return { date: jour, lots: EFFECTIFS_LOTS.map(function (x) {
    var r = effectifs_lot_(x[0], jour, L);
    return { code: x[0], nom: x[1], effectif: r ? r.effectif : null, source: r ? r.source : "", le: r ? r.le : "", par: r ? r.par : "", ancien: r ? r.ancien : false };
  }) };
}

/* ---------- écrire ---------- */
/* lignes ajoutées à la fin, colonne par nom ; une colonne qui manque va au bout, la feuille agrandie AVANT son en-tête */
function effectifs_ajouter_(objets) {
  var sh = ongletApi_(EFFECTIFS_ONGLET, EFFECTIFS_ENTETES), large = sh.getLastColumn(), ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0].map(effectifs_entete_) : [];
  var manque = EFFECTIFS_ENTETES.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    if (typeof sh.getMaxColumns === "function" && sh.getMaxColumns() < large + manque.length) sh.insertColumnsAfter(sh.getMaxColumns(), large + manque.length - sh.getMaxColumns());
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  var L = objets.map(function (o) { return ent.map(function (e) { return o[e] === undefined ? "" : o[e]; }); }), fin = sh.getLastRow() + L.length;
  if (typeof sh.getMaxRows === "function" && typeof sh.insertRowsAfter === "function" && sh.getMaxRows() < fin) sh.insertRowsAfter(sh.getMaxRows(), fin - sh.getMaxRows());
  sh.getRange(sh.getLastRow() + 1, 1, L.length, ent.length).setValues(typeof casesApi_ === "function" ? casesApi_(L) :
    L.map(function (r) { return r.map(function (v) { return typeof celluleApi_ === "function" ? celluleApi_(v) : typeof v === "string" && /^[=+@-]/.test(v) ? "'" + v : v; }); }));
}
/* heure du geste (_cree / _envoi du téléphone) ; pas croyable : heure du serveur */
function effectifs_quand_(p, m) {
  var c = Number(p._cree), e = Number(p._envoi), age = (e > 0 ? e : m.getTime()) - c;
  return c > 0 && age >= 0 && age < 30 * 864e5 ? new Date(m.getTime() - age) : m;
}
function effectifs_ligne_(u, code, n, jour, quand, id) { return { date: "'" + jour, code_lot: code, effectif: n, source: "main", saisi_le: quand, auteur: u.prenom, id: id }; }
/* effectifs.jour {date?} → {date, lots: [{code, nom, effectif, source, le, par, ancien}]} */
function mod_effectifs_jour_(u, p) {
  var vide = p.date === undefined || p.date === null || p.date === "", jour = vide ? jourIsoApi_(new Date()) : effectifs_jour_(p.date);
  if (!jour) throw new Error("Date pas valable.");
  return effectifs_etat_(jour);
}
/* effectifs.ecrire {id, date?, lots: [{code, effectif}]} : une ligne « main » par lot CHANGÉ seulement. Date passée : Kevin seul.
   Un effectif vide ne change rien (jamais 0 à sa place). Tout est vérifié avant d'écrire. */
function mod_effectifs_ecrire_(u, p) {
  if (!p._ecriture || typeof p.id !== "string" || !/^[A-Za-z0-9_-]{6,60}$/.test(p.id)) throw new Error("Saisie incomplète : recommence.");
  var m = new Date(), quand = effectifs_quand_(p, m), geste = jourIsoApi_(quand), vide = p.date === undefined || p.date === null || p.date === "";
  var jour = vide ? geste : effectifs_jour_(p.date);
  if (!jour) throw new Error("Date pas valable.");
  if (jour > jourIsoApi_(m)) throw new Error("Date : pas une date à venir.");
  if (jour < geste && u.role !== "kevin") throw new Error("Une date passée : réservé à Kevin.");
  if (!Array.isArray(p.lots) || !p.lots.length || p.lots.length > 20) throw new Error("Rien à enregistrer.");
  var voulu = {};
  p.lots.forEach(function (x) {
    var code = effectifs_code_(x && x.code);
    if (!code) throw new Error("Lot inconnu.");
    if (x.effectif === undefined || x.effectif === null || x.effectif === "") return;
    var n = effectifs_nombre_(x.effectif);
    if (n === null) throw new Error(effectifs_nom_(code) + " : un nombre entier entre 0 et " + EFFECTIFS_MAX + ".");
    voulu[code] = n;
  });
  var L = effectifs_lignes_();
  if (L.some(function (l) { return l.id === p.id; })) return effectifs_etat_(jour, L);
  var lignes = [], dit = [];
  Object.keys(voulu).forEach(function (code) {
    var avant = effectifs_lot_(code, jour, L);
    if (avant && avant.effectif === voulu[code]) return;
    lignes.push(effectifs_ligne_(u, code, voulu[code], jour, quand, p.id));
    dit.push(effectifs_nom_(code) + " : " + (avant ? avant.effectif : "inconnu") + " → " + voulu[code]);
  });
  if (lignes.length) {
    effectifs_ajouter_(lignes);
    journalApi_(u, "effectifs du " + effectifs_jj_(jour), dit.join(" ; "));
  }
  return effectifs_etat_(jour);
}
