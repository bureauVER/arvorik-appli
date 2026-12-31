/* =====================================================================
   « Historique et rattrapage », côté serveur (refonte rations, vague 2 ; contrat V2 § a et c). Aucun chiffre de la ferme ici.
     historique.jour  {du, au, lot?}       → les mélangeuses finies, jour par jour (Kevin, responsables)
     historique.trous {jours?}             → ce qui manque ou reste « estimé » sur les derniers jours (Kevin)
     historique.rien  {id, date, lot, motif} → « rien ce jour-là » : une ligne dans Jours_sans (Kevin)
   LECTURE SEULE partout, sauf Jours_sans. Rien n'est confirmé tout seul. Ce qu'on ne sait pas reste vide ("" ou null).
   Chaque onglet est lu une seule fois par appel. Fonctions d'autres fichiers : mel_… (Melangeuse.gs), socle (Api.gs).
   ===================================================================== */
var HISTORIQUE_JOURS_SANS = "Jours_sans";
var HISTORIQUE_ENT_SANS = ["id", "saisi_le", "date", "lot", "motif", "auteur"];
var HISTORIQUE_JOURS_MAX = 31;
var HISTORIQUE_TROUS_JOURS = 14;
var HISTORIQUE_LOTS = [["VL_BREHAND", "vaches laitières"], ["PREMIX", "prémix génisses et taries"], ["GEN_PLEMY", "Plémy"]];
var HISTORIQUE_FORCE = { "estimé": 1, "confirmé": 2, "pesé": 3 };   // la plus faible l'emporte
var HISTORIQUE_SEMAINE = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

/* la porte du module ; le vrai droit est vérifié dans chaque action */
function mod_historique_roles_() { return ["kevin", "responsable", "salarie"]; }
function historique_kevin_(u) { if (!u || !(u.role === "kevin" || u.role === "admin")) throw new Error("Réservé à Kevin."); }
function historique_voir_(u) {
  var oui = !!u && (u.role === "kevin" || u.role === "admin" || (u.role !== "nutritionniste" && (typeof estResponsableApi_ === "function" ? estResponsableApi_(u) : u.role === "responsable")));
  if (!oui) throw new Error("Cet écran est pour Kevin et les responsables.");
}

/* ---------- outils ---------- */
function historique_vide_(x) { return x === undefined || x === null || x === ""; }
function historique_nombre_(v) {
  if (historique_vide_(v)) return null;
  var n = typeof v === "number" ? v : Number(String(v).replace(/['\s\u00a0\u202f]/g, "").replace(",", "."));
  return isFinite(n) ? n : null;
}
function historique_arrondi_(n, d) { var f = Math.pow(10, d || 0); return Math.round(n * f) / f; }
function historique_texte_(v) { return historique_vide_(v) ? "" : String(v).replace(/^'/, ""); }
function historique_base_(id) { return historique_texte_(id).split("#")[0]; }
function historique_dateOk_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !isNaN(Date.parse(s + "T12:00:00Z")) && mel_isoPlus_(String(s), 0) === String(s); }
function historique_nomLot_(code) { var l = HISTORIQUE_LOTS.filter(function (x) { return x[0] === code; })[0]; return l ? l[1] : code; }
/* tout l'onglet, en une lecture : les lignes reprises à la main ne sont pas dans l'ordre des dates */
function historique_lignes_(nom) { return mel_lignes_(nom, 1000000); }

/* VL_BREHAND, PREMIX ou GEN_PLEMY, d'après la tournée ; sinon d'après les lots servis */
function historique_lotMel_(tournee, codes) {
  var t = mel_norm_(tournee);
  if (/^vl/.test(t)) return "VL_BREHAND";
  if (/plemy/.test(t)) return "GEN_PLEMY";
  if (/premix|hangar|maguelo/.test(t)) return "PREMIX";
  if (codes.indexOf("VL_BREHAND") >= 0) return "VL_BREHAND";
  if (codes.length) return codes.every(function (c) { return c === "GEN_PLEMY"; }) ? "GEN_PLEMY" : "PREMIX";
  return "";
}

/* La note d'une vieille ligne : seulement ce qui est écrit en clair. « non confirmé » ne vaut pas « confirmé ». */
function historique_note_(texte) {
  var out = { origine: "", heureEstimee: null, nordKg: null, sudKg: null, auteur: "" }, brut = String(texte || "");
  if (!brut) return out;
  var a = /auteur\s*[:=]?\s*([A-Za-zÀ-ÿ-]{2,30})/i.exec(brut);
  if (a) out.auteur = a[1];
  var t = brut.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\u00a0\u202f]/g, " ");
  var heure = /heure[^,;.|()]{0,20}?(estim|suppos|approx)\w*|(estim|suppos|approx)\w*\s+(de l'|d')?heure/g;
  if (heure.test(t)) { out.heureEstimee = true; t = t.replace(heure, " "); }
  else if (/heure[^,;.|()]{0,20}?confirm/.test(t)) out.heureEstimee = false;
  var o = t.replace(/(non|pas)[\s-]+(encore\s+)?confirm\w*/g, " ");
  out.origine = /estim/.test(o) ? "estimé" : /confirm/.test(o) ? "confirmé" : "";
  var kg = "(\\d{1,3}(?: \\d{3})+|\\d{1,5})";
  t.split(/;|\||\n|\.\s|,\s/).forEach(function (c) {
    if (/reste|refus|jete|auge/.test(c)) return;   // un reste à l'auge n'est pas ce qui a été distribué
    var deux = new RegExp("nord\\s*/\\s*sud\\s*[:=]?\\s*" + kg + "\\s*(?:kg)?\\s*/\\s*" + kg).exec(c);
    if (deux) { out.nordKg = historique_nombre_(deux[1]); out.sudKg = historique_nombre_(deux[2]); return; }
    ["nord", "sud"].forEach(function (cote) {
      var m = new RegExp("\\b" + cote + "\\s*[:=]?\\s*" + kg + "\\s*kg").exec(c) || new RegExp("(?:^|[^\\d,])" + kg + "\\s*kg\\s+(?:au\\s+|cote\\s+)?" + cote + "\\b").exec(c);
      if (m) out[cote + "Kg"] = historique_nombre_(m[1]);
    });
  });
  return out;
}

/* la plus faible des origines écrites dans la colonne neuve ; sinon la note ; sinon l'ancienne colonne « origine » */
function historique_origine_(fin, aliments, note) {
  var neuve = [fin].concat(aliments).map(function (o) { return historique_texte_(o.origine_norme); }).filter(function (x) { return HISTORIQUE_FORCE[x]; });
  if (neuve.length) return neuve.sort(function (a, b) { return HISTORIQUE_FORCE[a] - HISTORIQUE_FORCE[b]; })[0];
  if (note.origine) return note.origine;
  var o = mel_norm_(fin.origine);
  if (/^(estim|declar)/.test(o)) return "estimé";   // déclaré : des kilos prévus, pas pesés
  if (/^confirm/.test(o)) return "confirmé";
  if (mel_etiquette_(fin, aliments) === "pesée") return aliments.some(mel_tape_) ? "confirmé" : "pesé";
  return "";
}

/* ---------- les mélangeuses finies : Chargements + Consommations_jour (l'ancienne feuille : historique_feuille_) ---------- */
function historique_base_lue_(tz) {
  var charg = historique_lignes_(MEL_CHARG), conso = historique_lignes_(MEL_CONSO);
  var consoPar = Object.create(null), alim = Object.create(null), corrige = Object.create(null), vus = Object.create(null), mels = [];
  conso.forEach(function (o) { var id = historique_base_(o.id_chargement); if (id) (consoPar[id] = consoPar[id] || []).push(o); });
  mel_dernieresVersions_(charg).forEach(function (o) {
    var id = historique_base_(o.id_chargement);
    if (!id || String(o.type) === "fin") return;
    (alim[id] = alim[id] || []).push(o);
    if (/#\d+#\d+$/.test(String(o.id_chargement))) corrige[id] = true;
  });
  charg.forEach(function (o) {
    if (String(o.type) !== "fin") return;
    var id = historique_base_(o.id_chargement), date = mel_dateStr_(o.date, tz);
    var cle = id || "";
    if (!date || (cle && vus[cle])) return;
    if (cle) vus[cle] = true;
    var al = (cle && alim[cle]) || [], co = ((cle && consoPar[cle]) || []).filter(function (c) { return mel_dateStr_(c.date, tz) === date; });
    var note = historique_note_([o.note].concat(al.length ? [] : [o.note_refus, o.raison_sans_photo]).filter(function (x) { return !historique_vide_(x); }).join(" ; "));
    var somme = al.reduce(function (s, x) { return s + (historique_nombre_(x.pese_net_kg) || 0); }, 0);
    var consoKg = co.reduce(function (s, x) { return s + (historique_nombre_(x.kg_brut_charge) || 0); }, 0);
    /* une pesée corrigée : le bon poids, une seule fois */
    var total = corrige[cle] ? somme : historique_nombre_(o.pese_net_kg) || somme || consoKg || null;
    var he = historique_texte_(o.heure_estimee);
    var m = {
      id: id, date: date, tournee: historique_texte_(o.tournee),
      lot: historique_lotMel_(o.tournee, co.map(function (c) { return String(c.code_lot); })),
      heure: mel_heureStr_(o.debut_distribution, tz) || mel_heureStr_(o.fin_distribution, tz) || mel_heureStr_(o.heure, tz),
      heureEstimee: he === "oui" ? true : he === "non" ? false : note.heureEstimee,
      total: total === null ? null : Math.round(total),
      nordKg: historique_nombre_(o.kg_nord), sudKg: historique_nombre_(o.kg_sud),
      lots: historique_lots_(co), jours: historique_jours_(co), aliments: historique_aliments_(al, co),
      origine: historique_origine_(o, al, note), chauffeur: historique_texte_(o.chauffeur), auteur: historique_texte_(o.auteur) || note.auteur,
      declaree: /^d[ée]clar/i.test(historique_texte_(o.ration)), source: "appli"
    };
    if (m.nordKg === null) m.nordKg = note.nordKg;
    if (m.sudKg === null) m.sudKg = note.sudKg;
    mels.push(m);
  });
  return { mels: mels, conso: conso, consoPar: consoPar, vus: vus };
}
function historique_jours_(conso) {
  var j = 0;
  conso.forEach(function (c) { if (String(c.code_lot) !== "PREPA") j = Math.max(j, historique_nombre_(c.jours_couverts) || 0); });
  return j || null;
}
/* parts par lot : kg chargés, têtes, kg par tête (toute la mélangeuse) et par tête et par jour */
function historique_lots_(conso) {
  var par = Object.create(null), ordre = [];
  conso.forEach(function (c) {
    var code = String(c.code_lot || ""); if (!code) return;
    var x = par[code];
    if (!x) { x = par[code] = { code: code, kg: 0, animaux: null, jours: null }; ordre.push(x); }
    x.kg += historique_nombre_(c.kg_brut_charge) || 0;
    if (x.animaux === null) x.animaux = historique_nombre_(c.animaux) || null;
    if (x.jours === null) x.jours = historique_nombre_(c.jours_couverts) || null;
  });
  return ordre.map(function (x) {
    return { code: x.code, kg: Math.round(x.kg), animaux: x.animaux, kgParTete: x.animaux ? historique_arrondi_(x.kg / x.animaux, 1) : null,
      kgParTeteJour: x.animaux && x.jours ? historique_arrondi_(x.kg / x.animaux / x.jours, 1) : null };
  });
}
/* les pesées (dernière version) ; une ligne « fin » seule (reprise à la main) : les aliments de Consommations_jour */
function historique_aliments_(pesees, conso) {
  var par = Object.create(null), ordre = [];
  var mettre = function (nom, kg, ms) {
    var k = mel_norm_(nom), x = par[k];
    if (!x) { x = par[k] = { nom: String(nom || ""), kg: 0, ms: null }; ordre.push(x); }
    x.kg += kg; if (x.ms === null && ms) x.ms = ms;
  };
  var msConso = Object.create(null);
  conso.forEach(function (c) { var v = historique_nombre_(c.ms_pct); if (v) msConso[mel_norm_(c.aliment)] = v; });
  if (pesees.length) pesees.slice().sort(function (a, b) { return (Number(a.ordre) || 0) - (Number(b.ordre) || 0); }).forEach(function (o) {
    if (String(o.type) === "annulation") return;
    mettre(o.aliment, historique_nombre_(o.pese_net_kg) || 0, historique_nombre_(o.ms_figee_pct) || msConso[mel_norm_(o.aliment)] || null);
  });
  else conso.forEach(function (c) { mettre(c.aliment, historique_nombre_(c.kg_brut_charge) || 0, historique_nombre_(c.ms_pct)); });
  return ordre.filter(function (x) { return x.kg > 0; }).map(function (x) { return { nom: x.nom, kg: historique_arrondi_(x.kg, 1), ms: x.ms }; });
}

/* L'ancienne feuille (« Historique rations », LECTURE SEULE) : les mélangeuses depuis « du » qui ne sont pas déjà dans la base.
   null si la feuille est illisible. */
function historique_feuille_(B, du, tz) {
  try {
    var idF = String(PropertiesService.getScriptProperties().getProperty("MEL_SHEET_ID") || "").trim();
    if (!idF) return [];
    var sh = SpreadsheetApp.openById(idF).getSheetByName("Historique rations");
    if (!sh || sh.getLastRow() < 2) return [];
    var n = sh.getLastRow(), k = Math.min(n - 1, 5000), par = Object.create(null), ordre = [];
    sh.getRange(n - k + 1, 1, k, 14).getDisplayValues().forEach(function (r) {
      var date = mel_isoFr_(r[0]); if (!date || date < du) return;
      var texte = mel_norm_(r[2]), lot = /vache/.test(texte) ? "VL_BREHAND" : /plemy/.test(texte) ? "GEN_PLEMY" : /premix|hangar|maguelo|genisse/.test(texte) ? "PREMIX" : "";
      if (!lot) return;
      var cle = String(r[12] || ""), g = cle || date + "|" + lot + "|" + r[3], x = par[g];
      if (!x) { x = par[g] = { cle: cle, date: date, lot: lot, heure: String(r[1] || "").slice(0, 5), chauffeur: String(r[9] || ""), aliments: [], total: 0 }; ordre.push(x); }
      var kg = mel_num_(r[7]);
      if (/^aliment/i.test(String(r[4])) && kg > 0) { x.aliments.push({ nom: String(r[5]), kg: historique_arrondi_(kg, 1), ms: null }); x.total += kg; }
    });
    return ordre.filter(function (x) {
      if (!(x.total > 0) || (x.cle && B.vus[x.cle])) return false;
      /* la même mélangeuse reprise à la main dans la base : même jour, même lot, même poids à 2 % près */
      return !B.mels.some(function (m) { return m.date === x.date && m.lot === x.lot && m.total && Math.abs(m.total - x.total) <= 0.02 * x.total; });
    }).map(function (x) {
      var co = ((x.cle && B.consoPar[x.cle]) || []).filter(function (c) { return mel_dateStr_(c.date, tz) === x.date; });
      return { id: x.cle, date: x.date, tournee: "feuille", lot: x.lot, heure: x.heure, heureEstimee: null, total: Math.round(x.total), nordKg: null, sudKg: null,
        lots: historique_lots_(co), jours: historique_jours_(co), aliments: x.aliments, origine: "", chauffeur: x.chauffeur, auteur: "", declaree: false, source: "feuille" };
    });
  } catch (e) { return null; }
}

/* ---------- jusqu'à quand une distribution tient (prémix, Plémy) ---------- */
/* le jour d est couvert s'il a sa distribution, ou si une d'avant tient encore à midi (heure inconnue : 8 h ; durée inconnue : 1 jour) */
function historique_couvre_(m, d) {
  if (m.date > d) return false;
  if (m.date === d) return true;
  if (m.lot === "VL_BREHAND") return false;
  var h = mel_min_(m.heure), fin = (h === null ? 480 : h) + (m.jours || 1) * 1440;   // en minutes depuis le jour de la distribution
  return fin > mel_jours_(m.date, d) * 1440 + 720;
}

/* ---------- historique.jour ---------- */
function mod_historique_jour_(u, p) {
  historique_voir_(u);
  var tz = mel_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var du = historique_vide_(p.du) ? (historique_vide_(p.au) ? auj : String(p.au)) : String(p.du), au = historique_vide_(p.au) ? du : String(p.au);
  if (!historique_dateOk_(du) || !historique_dateOk_(au)) throw new Error("Date illisible.");
  if (du > au) throw new Error("Dates à l'envers : du " + du + " au " + au + ".");
  if (mel_jours_(du, au) >= HISTORIQUE_JOURS_MAX) throw new Error(HISTORIQUE_JOURS_MAX + " jours au plus.");
  var lot = historique_vide_(p.lot) ? "" : String(p.lot).toUpperCase();
  if (lot === "VL") lot = "VL_BREHAND"; else if (lot === "PLEMY") lot = "GEN_PLEMY";
  var B = historique_base_lue_(tz), F = historique_feuille_(B, mel_isoPlus_(du, -7), tz);
  var mels = B.mels.concat(F || []).filter(function (m) {
    return !lot || m.lot === lot || m.lots.some(function (l) { return l.code === lot; });
  });
  var min = function (m) { var x = mel_min_(m.heure); return x === null ? 9999 : x; }, jours = [];
  var montrer = function (m) {
    return { id: m.id, lot: m.lot, heure: m.heure, heureEstimee: m.heureEstimee, total: m.total, nordKg: m.nordKg, sudKg: m.sudKg, lots: m.lots,
      aliments: m.aliments, origine: m.origine, chauffeur: m.chauffeur, auteur: m.auteur, jours: m.jours, source: m.source };
  };
  for (var d = du; d <= au && d <= auj; d = mel_isoPlus_(d, 1)) {
    jours.push({
      date: d,
      melangeuses: mels.filter(function (m) { return m.date === d; }).sort(function (a, b) { return min(a) - min(b); }).map(montrer),
      /* les distributions d'avant qui tenaient encore ce jour-là */
      couvert: mels.filter(function (m) { return m.date < d && historique_couvre_(m, d); }).map(function (m) { return { id: m.id, date: m.date, lot: m.lot, total: m.total, jours: m.jours }; })
    });
  }
  var out = { du: du, au: au, jours: jours };
  if (F === null) out.alertes = ["Ancienne feuille illisible : ses mélangeuses ne sont pas montrées."];
  return out;
}

/* ---------- historique.trous ---------- */
function historique_jourFr_(iso) { return HISTORIQUE_SEMAINE[mel_jourSemaine_(iso)] + " " + Number(iso.slice(8, 10)) + "/" + iso.slice(5, 7); }
/* « la commande de ce jour, sinon rien » : la dernière commande pas annulée. → {"lot|date": proposition} */
function historique_commandes_(onglet, lotFixe, tz) {
  var l = historique_lignes_(onglet), annulees = Object.create(null), par = {}, out = {};
  l.forEach(function (o) { if (String(o.type) === "annulée") annulees[String(o.id)] = true; });
  l.forEach(function (o) {
    if (String(o.type) !== "commande") return;
    par[(lotFixe || String(o.lot)) + "|" + mel_dateStr_(o.date, tz)] = o;
  });
  Object.keys(par).forEach(function (k) {
    var o = par[k], lignes = null;
    try { lignes = JSON.parse(String(o.lignes_json || "")); } catch (e) {}
    if (annulees[String(o.id)] || !Array.isArray(lignes) || !lignes.length) return;
    out[k] = { lignes: lignes, total: historique_nombre_(o.total_kg), source: "commande" };
    if (!historique_vide_(o.jours)) out[k].jours = historique_nombre_(o.jours);
    if (!historique_vide_(o.prepa_kg)) out[k].prepaKg = historique_nombre_(o.prepa_kg);
  });
  return out;
}
/* sans : les lignes de Jours_sans, déjà lues */
function historique_trous_(u, n, sans) {
  var tz = mel_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), du = mel_isoPlus_(auj, -n), rien = Object.create(null);
  sans.forEach(function (o) { rien[String(o.lot) + "|" + mel_dateStr_(o.date, tz)] = true; });
  var B = historique_base_lue_(tz), mels = B.mels;
  /* ce qui est noté dans Consommations_jour sans ligne « fin » compte aussi comme distribué (prémix, Plémy) : pas de question en double */
  var seules = B.conso.filter(function (c) {
    var id = historique_base_(c.id_chargement);
    return (!id || !B.vus[id]) && /^GEN_/.test(String(c.code_lot));
  }).map(function (c) {
    return { id: historique_base_(c.id_chargement), date: mel_dateStr_(c.date, tz), heure: "", lot: historique_lotMel_(c.tournee, [String(c.code_lot)]), jours: historique_nombre_(c.jours_couverts) };
  });
  var dist = mels.concat(seules);
  var chercher = function () {
    var out = [];
    HISTORIQUE_LOTS.forEach(function (x) {
      var lot = x[0], siennes = dist.filter(function (m) { return m.lot === lot; });
      if (!siennes.length) return;   // jamais distribué : on ne sait pas s'il faut demander
      var premier = siennes.reduce(function (a, m) { return m.date < a ? m.date : a; }, siennes[0].date);
      for (var d = du; d < auj; d = mel_isoPlus_(d, 1)) {
        if (d < premier || rien[lot + "|" + d] || siennes.some(function (m) { return historique_couvre_(m, d); })) continue;
        out.push({ date: d, lot: lot, type: "manque", question: historique_jourFr_(d) + ", " + x[1] + " : " + (lot === "VL_BREHAND" ? "aucune mélangeuse notée" : "rien ne couvre ce jour") + ". Qu'est-ce qui a été distribué ?", proposition: null });
      }
    });
    return out;
  };
  var trous = chercher();
  if (trous.length) {   // avant de demander : l'ancienne feuille l'a peut-être
    var F = historique_feuille_(B, mel_isoPlus_(du, -7), tz);
    if (F && F.length) { dist = dist.concat(F); trous = chercher(); }
  }
  /* « estimé » jamais confirmé. Pas redemandé : ce que Kevin a lui-même déclaré, ou un jour qu'il a déclaré depuis. */
  var deKevin = function (m) { return m.declaree && (m.auteur || m.chauffeur) === u.prenom; };
  mels.forEach(function (m) {
    if (m.origine !== "estimé" || !m.lot || m.date < du || m.date > auj || rien[m.lot + "|" + m.date] || deKevin(m)) return;
    if (mels.some(function (x) { return x !== m && x.date === m.date && x.lot === m.lot && deKevin(x); })) return;
    trous.push({ date: m.date, lot: m.lot, type: "estimé", id: m.id, proposition: null,
      question: historique_jourFr_(m.date) + ", " + historique_nomLot_(m.lot) + " : " + (m.total ? m.total + " kg notés" : "noté") + " « estimé », jamais confirmé. Quels sont les vrais kilos ?" });
  });
  var manque = trous.filter(function (t) { return t.type === "manque"; });
  if (manque.length) {
    var vl = manque.some(function (t) { return t.lot === "VL_BREHAND"; }) && typeof CMD_ONGLET !== "undefined" ? historique_commandes_(CMD_ONGLET, "VL_BREHAND", tz) : {};
    var lots = manque.some(function (t) { return t.lot !== "VL_BREHAND"; }) ? historique_commandes_(typeof LOTS_ONGLET !== "undefined" ? LOTS_ONGLET : "Commandes_lots", "", tz) : {};
    manque.forEach(function (t) { var k = t.lot + "|" + t.date; t.proposition = (t.lot === "VL_BREHAND" ? vl[k] : lots[k]) || null; });
  }
  var rang = function (lot) { return HISTORIQUE_LOTS.map(function (x) { return x[0]; }).indexOf(lot); };
  trous.sort(function (a, b) { return a.date > b.date ? -1 : a.date < b.date ? 1 : rang(a.lot) - rang(b.lot); });
  return { trous: trous };
}
function historique_nbJours_(v) {
  var n = historique_nombre_(v);
  return n === null || n < 1 ? HISTORIQUE_TROUS_JOURS : Math.min(Math.floor(n), HISTORIQUE_JOURS_MAX);
}
function mod_historique_trous_(u, p) {
  historique_kevin_(u);
  return historique_trous_(u, historique_nbJours_(p.jours), historique_lignes_(HISTORIQUE_JOURS_SANS));
}

/* ---------- historique.rien : la seule écriture ---------- */
function mod_historique_rien_(u, p) {
  historique_kevin_(u);
  if (!p._ecriture || typeof p.id !== "string" || !/^[A-Za-z0-9_-]{6,60}$/.test(p.id)) throw new Error("Saisie incomplète : recommence.");
  var tz = mel_tz_(), m = new Date(), date = String(p.date || ""), lot = String(p.lot || "");
  if (!historique_dateOk_(date)) throw new Error("Date illisible.");
  if (date > Utilities.formatDate(m, tz, "yyyy-MM-dd")) throw new Error("Date : pas une date à venir.");
  if (!HISTORIQUE_LOTS.some(function (x) { return x[0] === lot; })) throw new Error("Lot inconnu.");
  var sans = historique_lignes_(HISTORIQUE_JOURS_SANS);
  if (!sans.some(function (o) { return String(o.id) === p.id; })) {
    var motif = String(p.motif || "").slice(0, 200);
    var o = { id: p.id, saisi_le: m, date: "'" + date, lot: lot, motif: motif, auteur: u.prenom };
    mel_ajouter_(HISTORIQUE_JOURS_SANS, HISTORIQUE_ENT_SANS, o);
    sans.push(o);
    journalApi_(u, "historique.rien", "rien le " + date + ", " + historique_nomLot_(lot) + (motif ? " : " + motif : ""));
  }
  return historique_trous_(u, historique_nbJours_(p.jours), sans);
}
