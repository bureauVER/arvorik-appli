/* =====================================================================
   CodeRation.gs (v0.7.3) : le code à 4 signes de la ration en service, et le « pouls » du téléphone.
   Aucune ration ni aucun effectif dans ce fichier : tout est lu dans la base et dans la feuille (lecture seule).
     coderation_(tz, auj, frais) → {code: "K7M4", decision: "<empreinte courte>"}
     melangeuse.pouls {code}     → {code, pareil: true} ou {code, pareil: false, plan}
   Même contenu en service = même code sur tous les téléphones. L'auteur, l'heure d'une saisie, les numéros de ligne et les
   identifiants ne comptent pas ; ni les pesées, « fin », « faite », les refus, l'auge, le stock.
   « decision » = la partie qui prévient les téléphones : commandes, rations, VL_jour, ordre, matière sèche (ni effectifs, ni date).
   Une partie illisible compte comme « absente » : elle ne casse jamais le code.
   Les lectures sont celles des modules (mel_, cmd_, lots_, rationref_, prepa_, effectifs_, aliments_).
   ===================================================================== */
var CODERATION_CACHE = "coderation_v1", CODERATION_TOUR = "coderation_tour_v1";
var CODERATION_SECONDES = 60, CODERATION_SECONDES_ILLISIBLE = 8;
var CODERATION_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 32 signes : ni O, ni 0, ni I, ni 1
var CODERATION_MOTS = ["CUL", "PUT", "MERD", "FUC", "FUK", "SEX", "NAZ", "PED", "CACA", "KKK", "SUCE", "PENE", "ANUS", "ASS", "SALE", "TEUB", "ZEUB"];
/* les réglages qui changent des kilos ou des heures (pas ceux de la lecture des photos ni des temps de référence) */
var CODERATION_REGLAGES = ["melangeuse.vl_calcul", "melangeuse.vl_planning", "melangeuse.vl_max_kg", "melangeuse.vl_max_ajuste_kg",
  "melangeuse.vl_marge_refus_pct", "melangeuse.vl_appetit_kg_ms", "melangeuse.vl_remplacements", "melangeuse.vl_ecart_2e_min",
  "melangeuse.vl_heures_1", "melangeuse.vl_heures_2", "melangeuse.vl_heures_exception", "melangeuse.vl_reste_max_h",
  "melangeuse.vl_heure_mel1", "melangeuse.vl_heure_mel2", "melangeuse.vl_heure_demain", "melangeuse.vl_heure_min",
  "melangeuse.jours_premix", "melangeuse.prepa_jours", "melangeuse.prepa_kg_ms_vache", "melangeuse.prepa_mode",
  "melangeuse.prepa_vaches", "melangeuse.prepa_colonnes", "melangeuse.prepa_melange_min", "melangeuse.effectif_colonne",
  "melangeuse.codes_secours", "melangeuse.ms_valide_jours", "melangeuse.pas_balance_kg", "melangeuse.heure_limite",
  "melangeuse.sans_validation", "lots.code_paille", "lots.paille_ms_pct", "lots.duree_max_premix", "lots.duree_max_plemy",
  "aliments.alias",
  "planning.actif", "planning.depuis", "planning.nb_semaine", "planning.taille_max_kg", "planning.vieille_ration_pct", "planning.heure_debut", "planning.heure_fin",
  "conso.jours"];

/* Une case lue en nombre ou en texte donne la même chose. Les champs vides sont enlevés, les clés triées. */
function coderation_norm_(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (typeof v === "number") return isFinite(v) ? String(Math.round(v * 1000) / 1000) : "";
  if (v instanceof Date) return Utilities.formatDate(v, mel_tz_(), "yyyy-MM-dd HH:mm");
  if (typeof v === "string") {
    var s = v.replace(/\u2060/g, "").replace(/^'/, "").trim(), n = s.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
    return /^-?(\d+(\.\d*)?|\.\d+)$/.test(n) ? coderation_norm_(Number(n)) : s;
  }
  if (Object.prototype.toString.call(v) === "[object Array]") return v.map(coderation_norm_);
  var o = {};
  Object.keys(v).sort().forEach(function (k) { var x = coderation_norm_(v[k]); if (x !== "") o[k] = x; });
  return o;
}
function coderation_partie_(f) { try { return coderation_norm_(f()); } catch (e) { return "absente"; } }
function coderation_trier_(l) { return l.map(function (x) { return JSON.stringify(coderation_norm_(x)); }).sort().map(function (s) { return JSON.parse(s); }); }

/* Commandes des vaches d'aujourd'hui et à venir, faites ou pas. Pour un jour et un numéro : la dernière ligne gagne ;
   annulée = ce rang n'a plus de commande. Ligne sans numéro : la dernière du jour. */
function coderation_commandes_(tz, auj) {
  var l = mel_lignesDepuis_(CMD_ONGLET, mel_isoPlus_(auj, -7), tz), annulees = Object.create(null), rangs = Object.create(null);
  l.forEach(function (o) { if (String(o.type) === "annulée") annulees[String(o.id)] = true; });
  l.forEach(function (o) {
    var d = mel_dateStr_(o.date, tz);
    if (String(o.type) === "commande" && d >= auj) rangs[d + "|" + coderation_norm_(o.numero)] = o;
  });
  var out = [];
  Object.keys(rangs).forEach(function (k) {
    var o = rangs[k];
    if (annulees[String(o.id)]) return;
    var lignes = cmd_lire_(o.lignes_json, []);
    if (!Array.isArray(lignes)) lignes = [];
    out.push({ date: mel_dateStr_(o.date, tz), numero: o.numero, prepa: o.prepa_kg, nord: o.nord_kg, sud: o.sud_kg,
      lignes: coderation_trier_(lignes.map(function (x) { return { a: x.cle || x.code || x.aliment, kg: x.kg }; })) });
  });
  return coderation_trier_(out);
}
/* prémix et Plémy commandés (aujourd'hui ou hier, comme lots_commande_, mais chargés ou pas) */
function coderation_lots_(auj) {
  var L = lots_lignes_(LOTS_CMD, 500), hier = lots_plus_(auj, -1), annulees = Object.create(null), out = {};
  L.forEach(function (o) {
    var type = lots_texte_(o.type), date = lots_date_(o.date);
    if (type === "annulée") annulees[lots_texte_(o.id)] = true;
    else if (type === "commande" && date >= hier && date <= auj) out[lots_texte_(o.lot)] = o;
  });
  Object.keys(out).forEach(function (g) {
    var c = out[g];
    if (annulees[lots_texte_(c.id)]) { delete out[g]; return; }
    out[g] = { date: lots_date_(c.date), jours: c.jours,
      lignes: lots_json_(c.lignes_json, []).map(function (x) { return { a: x.code, kg: x.kg }; }),
      tournee: lots_json_(c.tournee_json, []).map(function (x) { return { etape: x.etape, lot: x.lot, kg: x.kg }; }) };
  });
  return out;
}
/* la version en service de chaque lot de Ration_reference, recette de la prépa comprise */
function coderation_rations_(auj, codes) {
  var lignes = rationref_lignes_(), lots = {}, out = {};
  lignes.forEach(function (l) { lots[l.code_lot] = true; });
  Object.keys(lots).forEach(function (lot) {
    var a = rationref_choisir_(rationref_versions_(lot, lignes), auj);
    if (!a) return;
    out[lot] = a.lignes.map(function (l) {
      if (l.code) codes[String(l.code).toUpperCase()] = true;
      return { ordre: l.ordre, code: l.code, type: l.type_valeur, valeur: l.valeur, max: l.max_brut_kg, par: l.compense_par, ou: l.ou, role: l.role };
    });
  });
  return out;
}
/* ce que la mélangeuse lit encore dans l'ancienne feuille : ration à 100 %, prémix, Plémy */
function coderation_feuille_(f, codes) {
  var l = function (t, champ) {
    return (t || []).map(function (x) {
      if (x.code) codes[String(x.code).toUpperCase()] = true;
      var kg = Number(x[champ]);
      return { a: x.code || x.aliment, kg: isFinite(kg) ? Math.round(kg * 10) / 10 : x[champ], lot: x.lot };
    });
  };
  var g = f.premix || {}, p = f.plemy || {};
  return { ration: l(f.ration100, "kgBrut"), premix: { jours: g.jours, lignes: l(g.compo, "cible"), additifs: l(g.additifs, "cible"),
    lots: (g.lots || []).map(function (x) { return { code: x.code, kg: isFinite(Number(x.premix)) ? Math.round(Number(x.premix)) : x.premix }; }) },
    plemy: { jours: p.jours, lignes: l(p.lignes, "cible") } };
}
function coderation_vljour_(tz, auj) {
  var P = mel_vlParamsJour_(tz, auj), o = {};
  Object.keys(P).forEach(function (k) { if (["par", "prenom", "commentaire", "auge_vide", "auge_vide_t"].indexOf(k) < 0) o[k] = P[k]; });
  return o;
}
function coderation_ms_(tz, auj, f, codes) {
  var retenue = {}, recentes = {};
  Object.keys(codes).sort().forEach(function (c) {
    var r = aliments_ms_(c, auj);
    if (r && r.ms !== null) retenue[c] = r.ms;
  });
  if (f) { var M = mel_msRecentes_(f, tz); Object.keys(M).forEach(function (c) { if (M[c].applicable) recentes[c] = M[c].nouvelle; }); }
  return { retenue: retenue, recentes: recentes };
}
function coderation_prepa_(auj) {
  var e = prepa_etat_()["3"];
  return { jours: e.jours, zeo: e.zeo, recette: prepa_recetteDuBox_(e, auj) };
}

function coderation_calculer_(tz, auj) {
  var codes = Object.create(null), f = null;
  try { f = mel_lireFeuille_(); } catch (e) { f = null; }
  var d = {
    commandes: coderation_partie_(function () { return coderation_commandes_(tz, auj); }),
    lots: coderation_partie_(function () { return coderation_lots_(auj); }),
    rations: coderation_partie_(function () { return coderation_rations_(auj, codes); }),
    prepa: coderation_partie_(function () { return coderation_prepa_(auj); }),
    feuille: coderation_partie_(function () { if (!f) throw new Error("feuille"); return coderation_feuille_(f, codes); }),
    vljour: coderation_partie_(function () { return coderation_vljour_(tz, auj); }),
    ordre: coderation_partie_(function () { if (!f) throw new Error("feuille"); return mel_vlOrdre_(f).cles || []; }),
    pluie: coderation_partie_(function () { var B = cmd_pluieJour_(tz, auj), o = {}; Object.keys(B).forEach(function (k) { o[k] = B[k].baisse; }); return o; })
  };
  try { d.commandes.forEach(function (c) { (c.lignes || []).forEach(function (x) { if (/^(A\d{3}|P\d{2})$/.test(x.a)) codes[x.a] = true; }); }); } catch (e) {}
  d.ms = coderation_partie_(function () { return coderation_ms_(tz, auj, f, codes); });
  if (typeof planning_empreinte_ === "function") {   // les jours changés par Kevin ; rien : l'empreinte ne bouge pas
    var pl = coderation_partie_(function () { return planning_empreinte_(auj); });
    if (pl === "absente" || pl.length) d.planning = pl;
  }
  /* une partie illisible : pas de « decision » (aucune notification ; push_verifier_ attend le relevé suivant) */
  var illisible = Object.keys(d).some(function (k) { return d[k] === "absente"; });
  var decision = illisible ? "" : hacherApi_(JSON.stringify(d)).slice(0, 16);
  var tout = {
    date: auj, decision: d,
    effectifs: coderation_partie_(function () {
      var L = effectifs_lignes_(), o = {};
      EFFECTIFS_LOTS.forEach(function (x) { var r = effectifs_lot_(x[0], auj, L); o[x[0]] = r ? r.effectif : null; });
      return o;
    }),
    modes: coderation_partie_(function () { var L = prepa_modes_(); return { box2: prepa_mode_("box2", auj, L).mode, box3: prepa_mode_("box3", auj, L).mode }; }),
    reglages: coderation_partie_(function () { var o = {}; CODERATION_REGLAGES.forEach(function (c) { o[c] = mel_reglage_(c, ""); }); return o; })
  };
  return { code: coderation_signes_(JSON.stringify(tout)), decision: decision, illisible: illisible };
}
/* 4 signes tirés de l'empreinte SHA-256 ; ni 4 fois le même, ni gros mot : on retire alors, toujours de la même façon */
function coderation_signes_(texte) {
  for (var essai = 0; ; essai++) {
    var h = hacherApi_(essai ? texte + "#" + essai : texte), c = "";
    for (var i = 0; i < 4; i++) c += CODERATION_ALPHABET.charAt(parseInt(h.substr(i * 2, 2), 16) % 32);
    if (!coderation_refuse_(c)) return c;
  }
}
function coderation_refuse_(c) {
  return /^(.)\1{3}$/.test(c) || CODERATION_MOTS.some(function (m) { return c.indexOf(m) >= 0; });
}

/* Gardé 60 s pour tout le monde (8 s si une partie est illisible), effacé après chaque écriture réussie (une retouche à la main dans
   la feuille se voit donc en 1 min au plus). Un calcul commencé avant une écriture n'est pas resservi (« tour »). Pendant une écriture (le plan rendu par « commander », par exemple) : toujours recalculé, pas gardé.
   frais = true : recalculé. */
function coderation_(tz, auj, frais) {
  tz = tz || mel_tz_();
  auj = auj || Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var ecriture = typeof REQ_API !== "undefined" && !!(REQ_API && REQ_API.ecriture);
  var cache = CacheService.getScriptCache(), tour = "";
  try { tour = cache.get(CODERATION_TOUR) || ""; } catch (e) {}
  if (!frais && !ecriture) {
    try { var g = JSON.parse(cache.get(CODERATION_CACHE) || "null"); if (g && g.auj === auj && g.tour === tour) return { code: g.code, decision: g.decision }; } catch (e) {}
  }
  var r = propUneFoisApi_(function () { return coderation_calculer_(tz, auj); });   // REGLAGES lu une fois, même sans appel (relevé)
  if (!ecriture) { try { cache.put(CODERATION_CACHE, JSON.stringify({ auj: auj, tour: tour, code: r.code, decision: r.decision }), r.illisible ? CODERATION_SECONDES_ILLISIBLE : CODERATION_SECONDES); } catch (e) {} }
  return r;
}
function coderation_effacer_() {
  try { var c = CacheService.getScriptCache(); c.put(CODERATION_TOUR, Utilities.getUuid(), 21600); c.remove(CODERATION_CACHE); } catch (e) {}
}

/* melangeuse.pouls {code} : lecture seule. Le code est calculé AVANT le plan : un changement entre les deux se voit au pouls suivant. */
function mod_melangeuse_pouls_(u, p) {
  var tz = mel_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var vu = String((p && p.code) || "").trim().toUpperCase(), code = coderation_(tz, auj).code;
  if (vu && vu === code) return { code: code, pareil: true };
  code = coderation_(tz, auj, true).code;   // différent : on ne renvoie pas un code gardé avec des chiffres neufs
  if (vu && vu === code) return { code: code, pareil: true };
  var plan = mod_melangeuse_plan_(u, {});
  plan.code = code;
  return { code: code, pareil: false, plan: plan };
}
