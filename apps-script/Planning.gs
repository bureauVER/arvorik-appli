/* =====================================================================
   Planning.gs : « Planning mélangeuse » (Kevin seul). Aucun chiffre de la ferme ici : les règles sont des réglages de la base.
     planning.actif = oui  → les règles de Kevin commandent le planning des mélangeuses (Melangeuse.gs).
     planning.actif absent ou « non » → rien ne change.
   Actions : planning.etat, planning.regle, planning.jour, planning.essayer, planning.annuler.
   Onglet « Planning_jours » : on ajoute des lignes, on n'en efface aucune.
     - ligne d'un jour : date + choix complet (nb, kg, heure ; case vide = comme calculé) ; pour une date, la dernière gagne ;
     - ligne de règles : date vide, commentaire = {avant: {clé: valeur d'avant}} ;
     - annulation : annule = id de la ligne annulée.
   Voir docs/planning.md.
   ===================================================================== */
var PLANNING_ONGLET = "Planning_jours";
var PLANNING_ENT = ["id", "saisi_le", "date", "nb", "kg", "heure", "commentaire", "auteur", "annule"];
var PLANNING_CLES = ["planning.actif", "planning.nb_semaine", "planning.taille_max_kg", "planning.vieille_ration_pct", "planning.heure_debut", "planning.heure_fin"];
var PLANNING_NOMS = { "planning.actif": "Planning allumé", "planning.nb_semaine": "Nombre de mélangeuses par jour", "planning.taille_max_kg": "Taille visée d'une mélangeuse (kg)",
  "planning.vieille_ration_pct": "Ancienne ration à l'auge en distribuant (% d'une journée)", "planning.heure_debut": "Distribution des vaches à partir de", "planning.heure_fin": "Distribution des vaches jusqu'à" };
var PLANNING_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
var PLANNING_MS_BASE = 900, PLANNING_MS_ESSAI = 350, PLANNING_MS_GENE = 300;
var PLANNING_ESSAI = null;   // planning.essayer : {cles: {…}, jour: {…}} le temps d'un calcul, jamais écrit

function mod_planning_roles_() { return ["kevin"]; }

/* ---------- petites lectures ---------- */
function planning_lire_(cle) {
  if (PLANNING_ESSAI && PLANNING_ESSAI.cles && PLANNING_ESSAI.cles[cle] !== undefined) return PLANNING_ESSAI.cles[cle];
  return String(mel_reglage_(cle, "")).replace(/^'/, "").trim();
}
/* « AAAA-MM-JJ HH:MM », que Google l'ait gardé en texte ou rangé en date */
function planning_quand_(v) {
  var s = String(v || "").replace(/^'/, "").trim(), p = function (x) { return ("0" + x).slice(-2); };
  var m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  if (m) return m[1] + " " + p(m[2] || 0) + ":" + (m[3] || "00");
  var f = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s);
  return f ? f[3] + "-" + p(f[2]) + "-" + p(f[1]) + " " + p(f[4] || 0) + ":" + (f[5] || "00") : "";
}
function planning_heure_(v) { var m = mel_min_(String(v || "").replace(/^'/, "")); return m !== null && m >= 300 && m <= 1200 ? m : null; }
function planning_maintenant_(tz) { return Utilities.formatDate(new Date(), tz, "yyyy-MM-dd HH:mm"); }

/* ---------- les règles ---------- */
/* Les règles écrites, allumées ou pas. Une valeur absente ou illisible vaut null (la règle d'avant s'applique) et un souci est dit. */
function planning_valeurs_() {
  var soucis = [], R = { nb: {}, tailleMax: null, vieillePct: null, debut: null, fin: null, soucis: soucis };
  var souci = function (quoi) { soucis.push(quoi + " : réglage absent ou illisible, l'appli fait comme avant pour ce point."); };
  var nb = mel_json_(planning_lire_("planning.nb_semaine"), null), nbFaux = !nb;
  for (var d = 0; d < 7; d++) {
    var v = nb ? String(nb[d] === undefined ? "" : nb[d]).trim() : "";
    R.nb[d] = v === "1" || v === "2" || v === "1+" ? v : null;
    if (!R.nb[d]) nbFaux = true;
  }
  if (nbFaux) souci("Nombre de mélangeuses par jour");
  var t = mel_num_(planning_lire_("planning.taille_max_kg"));
  if (t !== null && t >= 3000 && t <= 11000) R.tailleMax = t; else souci("Taille visée");
  var brut = planning_lire_("planning.vieille_ration_pct"), pct = brut === "" ? null : mel_num_(brut);
  if (pct !== null && pct >= 0 && pct <= 50) R.vieillePct = pct; else souci("Ancienne ration à l'auge");
  var a = planning_heure_(planning_lire_("planning.heure_debut")), b = planning_heure_(planning_lire_("planning.heure_fin"));
  if (a !== null && b !== null && a < b) { R.debut = mel_hhmm_(a); R.fin = mel_hhmm_(b); } else souci("Heures de distribution");
  return R;
}
/* Les règles en service : null tant que le planning n'est pas allumé */
function planning_regles_() {
  if (!/^oui$/i.test(planning_lire_("planning.actif"))) return null;
  var R = planning_valeurs_();
  R.actif = true;
  R.depuis = planning_quand_(planning_lire_("planning.depuis"));
  if (!R.depuis && PLANNING_ESSAI) R.depuis = planning_maintenant_(mel_tz_());
  if (!R.depuis) R.soucis.push("Date d'allumage du planning inconnue : « tous les jours » de « Avant la mélangeuse » n'est pas repris.");
  return R;
}
/* trois heures : début, milieu (à 10 min près), fin */
function planning_heures_(R) {
  var a = mel_min_(R.debut), b = mel_min_(R.fin), m = Math.round((a + b) / 20) * 10;
  return [a, m, b].filter(function (x, i, l) { return l.indexOf(x) === i; });
}
/* « tous les jours » de VL_jour : seulement s'il a été dit après l'allumage */
function planning_toujoursVaut_(le, depuis) { return !!(le && depuis && le >= depuis); }

/* ---------- les jours choisis ---------- */
function planning_lignes_() { return mel_lignes_(PLANNING_ONGLET, 1000); }
function planning_annulees_(L) { var o = {}; L.forEach(function (r) { if (String(r.annule || "") !== "") o[String(r.annule)] = true; }); return o; }
/* → {date: {id, nb: 1|2|null, kg: kg|null, heure: "HH:MM"|null}} : pour une date, la dernière ligne pas annulée */
function planning_choix_() {
  var tz = mel_tz_(), L = planning_lignes_(), non = planning_annulees_(L), out = {};
  L.forEach(function (r) {
    if (String(r.annule || "") !== "" || non[String(r.id)]) return;
    var d = mel_dateStr_(r.date, tz); if (!d) return;
    var nb = Number(r.nb), kg = mel_num_(r.kg), h = planning_heure_(mel_heureStr_(r.heure, tz));
    out[d] = { id: String(r.id), nb: nb === 1 || nb === 2 ? nb : null, kg: kg > 0 ? kg : null, heure: h === null ? null : mel_hhmm_(h) };
  });
  var e = PLANNING_ESSAI && PLANNING_ESSAI.jour;
  if (e) out[e.date] = { id: "essai", nb: e.nb, kg: e.kg, heure: e.heure };
  return out;
}
function planning_jour_(date, tous) {
  var c = (tous || planning_choix_())[date];
  return c && (c.nb || c.kg || c.heure) ? c : null;
}
/* change dès qu'une règle ou un jour change : les calculs gardés en mémoire ne sont pas resservis */
function planning_signature_(R, choix) { return "/" + hacherApi_(JSON.stringify([R.nb, R.tailleMax, R.vieillePct, R.debut, R.fin, choix])).slice(0, 10); }
/* pour le code de la ration (CodeRation.gs) : les jours à venir changés ; [] quand le planning est éteint */
function planning_empreinte_(auj) {
  if (!planning_regles_()) return [];
  var c = planning_choix_();
  return Object.keys(c).filter(function (d) { return d >= auj && planning_jour_(d, c); }).sort()
    .map(function (d) { return [d, c[d].nb || "", c[d].kg || "", c[d].heure || ""]; });
}

/* ---------- quand les règles ne tiennent pas ---------- */
function planning_copie_(o) { return JSON.parse(JSON.stringify(o)); }
/* un jour que ni Kevin (Préparer, « Avant », Planning) ni une mélangeuse imposée n'a fixé */
function planning_libre_(j) { return !j.forceNb && !j.kgFixes && !j.planNb; }
function planning_nbMax_(j) { return j.forceNb || Math.max.apply(null, j.nbs || (j.premix ? [1] : [1, 2])); }
/* Le premier jour où l'auge serait vide même en chargeant au plus, en respectant la règle de vieille ration.
   → {d (le jour qui ne porte pas assez), vide (minutes depuis aujourd'hui 00:00)} ou null */
function planning_bloque_(o) {
  var S = o.stock0, t = o.t0, der = null, resteMax = o.resteMaxH > 0 ? o.resteMaxH * o.C : Infinity;
  for (var d = 0; d < o.jours.length && d < 8; d++) {
    var j = o.jours[d], n = planning_nbMax_(j) - (j.deja || 0);
    if (n <= 0) continue;
    var hs = j.forceHeure !== undefined && j.forceHeure !== null ? [j.forceHeure] : (n >= 2 ? j.heures2 : j.heures1), th = d * 1440 + Math.min.apply(null, hs);
    var avant = S - o.C * (th - t) / 60;
    if (avant < -1 && der !== null) return { d: der, vide: t + S / o.C * 60 };
    S = Math.max(0, avant); if (der !== null) S = Math.min(S, resteMax);
    var kg = 0; for (var q = 0; q < n; q++) kg += j.kgFixes && j.kgFixes[q] !== undefined && j.kgFixes[q] !== null ? j.kgFixes[q] : o.cap;
    S += Math.max(0, kg - (j.prepaKg || 0)); t = th; der = d;
  }
  return null;
}
/* les heures élargies d'une heure de chaque côté (toujours trois : le calcul reste rapide) */
function planning_elargir_(o) {
  var q = planning_copie_(o);
  q.jours.forEach(function (j, d) {
    if (j.forceHeure !== undefined && j.forceHeure !== null) return;
    ["heures1", "heures2"].forEach(function (k) {
      var l = j[k], a = Math.min.apply(null, l), b = Math.max.apply(null, l), h = [a - 60, Math.round((a + b) / 20) * 10, b + 60];
      if (d === 0) h = h.filter(function (x) { return x >= q.t0 + 20; });
      j[k] = h.length ? h : l;
    });
  });
  return q;
}
function planning_dateDite_(date) { return PLANNING_JOURS[mel_jourSemaine_(date)]; }
function planning_maj_(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function planning_kgDit_(n) { return String(Math.round(n / 10) * 10).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " kg"; }
function planning_hDit_(min) { var m = ((Math.round(min) % 1440) + 1440) % 1440; return Math.floor(m / 60) + " h" + (m % 60 ? " " + ("0" + (m % 60)).slice(-2) : ""); }
function planning_dureeDite_(h) { var m = Math.round(h * 60 / 5) * 5; return Math.floor(m / 60) + " h" + (m % 60 ? " " + ("0" + (m % 60)).slice(-2) : ""); }
function planning_kgH_(kg, C) { return planning_kgDit_(kg) + ", soit " + planning_dureeDite_(kg / C); }

/* ce que le plan de secours a changé par rapport aux règles : seulement ce qui se lit dans son résultat */
function planning_dire_(o, r) {
  var dit = [], regle = o.resteMaxH > 0 ? o.resteMaxH * o.C : Infinity, trop = [], pire = 0;
  r.jours.slice(0, 8).forEach(function (x, d) {
    var j = o.jours[d], jour = planning_maj_(planning_dateDite_(x.date)), n = planning_nbMax_(j);
    if (x.nb > n && x.nb > (j.deja || 0)) dit.push(jour + " : l'appli met " + x.nb + " mélangeuses au lieu de " + n + ".");
    if (d >= 1 && d < 7 && x.resteKg !== null && x.resteKg > regle + 50) { trop.push(planning_dateDite_(x.date)); pire = Math.max(pire, x.resteKg); }
    var hs = (j.heures1 || []).concat(j.heures2 || []);
    if (d >= 1 && x.heure !== null && x.heure !== undefined && (j.forceHeure === undefined || j.forceHeure === null) && (x.heure < Math.min.apply(null, hs) || x.heure > Math.max.apply(null, hs)))
      dit.push(jour + " : distribution à " + planning_hDit_(x.heure) + ", en dehors de tes heures.");
  });
  if (trop.length) dit.push("En attendant, " + trop.join(", ") + " : jusqu'à " + planning_kgH_(pire, o.C) + " de vieille ration (ta règle : " + planning_kgH_(regle, o.C) + ").");
  return dit;
}
/* La vieille ration au-dessus de la règle, le moins possible : un peu plus, puis davantage, puis sans limite.
   (Sans limite d'emblée, le planificateur enlèverait des mélangeuses et laisserait bien plus à l'auge qu'il ne faut.) */
function planning_plusDeReste_(q, essai) {
  if (!(q.resteMaxH > 0)) return false;
  var au = function (base, pas) { var c = planning_copie_(base); c.resteMaxH = base.resteMaxH * pas; return essai(c); };
  /* « 1, 2 si besoin » : on en a besoin. Ces jours-là à 2 d'abord : le calcul est bien plus court, il aboutit à coup sûr. */
  var deux = planning_copie_(q);
  deux.jours.forEach(function (j) { if (planning_libre_(j) && j.nbs && j.nbs.length > 1) j.nbs = [2]; });
  return au(deux, 1.5) || au(deux, 3) || au(q, 3) || au(q, 0);
}
/* Règles impossibles à tenir : a) plus de vieille ration ; b) une mélangeuse de plus le jour qui bloque, puis le suivant ;
   c) distribuer jusqu'à 1 h plus tôt ou plus tard ; puis sans le nombre de mélangeuses. Jamais plus lourd que la taille visée.
   Rien ne marche : le plan d'aujourd'hui (le planificateur charge au plus). */
function planning_secours_(o, r0, budget) {
  var trouve = null;
  var essai = function (q) { var r = mel_planifierBorne_(q, budget, PLANNING_MS_ESSAI); if (!r.sansSolution) trouve = r; return !!trouve; };
  var ouvrir = function (ds) {   // une 2e mélangeuse ces jours-là seulement ; null : rien à ouvrir
    var q = planning_copie_(o), n = 0;
    ds.forEach(function (d) { var j = q.jours[d]; if (j && planning_libre_(j) && planning_nbMax_(j) < 2) { j.nbs = [2]; n++; } });
    return n === ds.length ? q : null;
  };
  var sansNombre = function () {
    var q = planning_copie_(o); q.resteMaxH = 0;
    q.jours.forEach(function (j) { if (planning_libre_(j)) j.nbs = [1, 2]; });
    return q;
  };
  (function () {
    if (planning_plusDeReste_(o, essai)) return;
    var B = planning_bloque_(o);
    if (B) {
      var listes = [[B.d], [B.d + 1], [B.d, B.d + 1]];
      for (var i = 0; i < listes.length && budget.reste > 0; i++) {
        var q = ouvrir(listes[i]);
        if (q && (essai(q) || planning_plusDeReste_(q, essai))) return;
      }
    }
    if (budget.reste > 0) { var l = planning_elargir_(o); if (essai(l) || planning_plusDeReste_(l, essai)) return; }
    if (essai(sansNombre())) return;
    var t = sansNombre();   // dernier recours : les jours choisis dans le Planning peuvent laisser un manque, qui est dit
    t.jours.forEach(function (j) { if (j.planNb || j.planKg) j.trouOk = true; });
    essai(t);
  })();
  var r = trouve || r0;
  r.planningDit = trouve ? planning_dire_(o, trouve) : ["Tes règles ne tiennent pas et rien d'autre ne suffit : l'appli charge au plus. Regarde l'auge."];
  if (trouve) r.planningDit = r.planningDit.concat((trouve.avert || []).filter(function (a) { return /^Avec les kg/.test(a); }));
  return r;
}
/* Appelée par mel_vlCalculSemaine_ à la place du planificateur, planning allumé */
function planning_planifier_(o, budget, maxMs) {
  if (maxMs) return mel_planifierBorne_(o, budget, maxMs);   // calculs d'aide des commandes
  var entree = planning_copie_(o), r = mel_planifierBorne_(o, budget, PLANNING_MS_BASE);
  if (!r.sansSolution) { r.planningEntree = null; r.planningDit = []; return r; }
  r = planning_secours_(entree, r, budget);
  r.planningEntree = entree;
  return r;
}
/* Quelle règle gêne : on relance en lâchant UNE règle à la fois (300 ms au plus chacune). Jamais un conseil qui n'est pas calculé.
   Appelée par planning.etat et planning.essayer seulement. */
function planning_gene_(o) {
  if (!o) return [];
  var dit = [], conseils = [], B = planning_bloque_(o);
  var essai = function (q) { var r = mel_planifierBorne_(q, { reste: PLANNING_MS_GENE }, PLANNING_MS_GENE); return r.sansSolution ? null : r; };
  var dateDe = function (d) { return planning_dateDite_(o.jours[d].date); };
  var jourVide = function (m) { var d = Math.floor(m / 1440); return d === 0 ? "aujourd'hui" : o.jours[d] ? dateDe(d) : ""; };
  if (B) {
    var n = planning_nbMax_(o.jours[B.d]);
    dit.push(planning_maj_(dateDe(B.d)) + " : " + (n === 1 ? "avec 1 seule mélangeuse" : "même avec " + n + " mélangeuses") + ", l'auge serait vide vers " + planning_hDit_(B.vide) + " " + jourVide(B.vide) + ".");
  } else dit.push("Tes règles ne tiennent pas toutes ensemble cette semaine.");

  /* le nombre de mélangeuses */
  var jours = B ? [B.d, B.d + 1] : o.jours.map(function (j, d) { return d; }).slice(0, 7);
  for (var i = 0, faits = 0; i < jours.length && faits < 3; i++) {
    var j = o.jours[jours[i]];
    if (!j || planning_nbMax_(j) > 1 || (j.deja || 0) > 0) continue;
    var q = planning_copie_(o), x = q.jours[jours[i]]; x.nbs = [2]; delete x.forceNb; faits++;
    if (essai(q)) { conseils.push("Ça tient si tu mets 2 mélangeuses " + dateDe(jours[i]) + "."); break; }
  }
  /* la vieille ration */
  if (o.resteMaxH > 0) {
    var rv = planning_plusDeReste_(o, essai);
    if (rv) {
      var pire = null;
      rv.jours.slice(1, 7).forEach(function (y, d) { if (y.resteKg !== null && (!pire || y.resteKg > pire.kg)) pire = { kg: y.resteKg, d: d + 1 }; });
      if (pire && pire.kg > o.resteMaxH * o.C) conseils.push("Ça tient si tu acceptes " + planning_kgH_(pire.kg, o.C) + " de vieille ration " + dateDe(pire.d) + " (ta règle : " + planning_kgH_(o.resteMaxH * o.C, o.C) + ").");
    }
  }
  /* les heures */
  var l = planning_elargir_(o), rh = essai(l);
  if (rh) {
    for (var d = 0; d < 7; d++) {
      var h = rh.jours[d].heure, hs = (o.jours[d].heures1 || []).concat(o.jours[d].heures2 || []);
      if (h !== null && h !== undefined && (h < Math.min.apply(null, hs) || h > Math.max.apply(null, hs))) { conseils.push("Ça tient si tu distribues " + (d ? dateDe(d) : "aujourd'hui") + " à " + planning_hDit_(h) + "."); break; }
    }
  }
  /* la taille */
  var plus = [1.05, 1.1, 1.17, 1.25, 1.4];
  for (var k = 0; k < plus.length; k++) {
    var t = planning_copie_(o); t.cap = Math.round(o.cap * plus[k]); t.capMax = Math.max(t.capMax || 0, t.cap);
    var rt = essai(t);
    if (!rt) continue;
    var gros = 0; rt.jours.forEach(function (y) { y.mels.forEach(function (m) { gros = Math.max(gros, m); }); });
    if (gros > o.cap) { var manque = Math.ceil((gros - o.cap) / 10) * 10; conseils.push("Il manque " + planning_kgH_(manque, o.C) + " : ta taille visée est trop petite."); }
    break;
  }
  return dit.concat(conseils.length ? conseils : ["Aucune règle seule ne suffit."]);
}

/* ---------- l'état rendu à l'écran ---------- */
function planning_enService_() {
  var premix = mel_liste_(mel_reglage_("melangeuse.jours_premix", ""), "1,3,5").map(Number), nb = {};
  for (var d = 0; d < 7; d++) nb[d] = premix.indexOf(d) >= 0 ? "1" : "1+";
  var h = mel_liste_(mel_reglage_("melangeuse.vl_heures_1", ""), "09:30,10:30,11:30").concat(mel_liste_(mel_reglage_("melangeuse.vl_heures_2", ""), "09:30,10:30")).map(planning_heure_).filter(function (x) { return x !== null; });
  var reste = mel_num_(mel_reglage_("melangeuse.vl_reste_max_h", 14));
  var cap = mel_num_(mel_reglage_("melangeuse.vl_max_kg", MEL_VL_CAP_DEFAUT)) || MEL_VL_CAP_DEFAUT;
  return { nb: nb, tailleMax: Math.min(11000, Math.max(3000, cap)), vieillePct: Math.min(50, Math.max(0, Math.round((reste === null ? 14 : reste) / 24 * 100))),
    debut: mel_hhmm_(h.length ? Math.min.apply(null, h) : 570), fin: mel_hhmm_(h.length ? Math.max.apply(null, h) : 690) };
}
/* planning.depart (JSON) : les règles de départ, avec ou sans « planning. » devant les noms ; null : pas de bouton */
function planning_depart_() {
  var o = mel_json_(planning_lire_("planning.depart"), null), out = {};
  if (!o) return null;
  PLANNING_CLES.slice(1).forEach(function (c) {
    var v = o[c] !== undefined ? o[c] : o[c.slice(9)];
    if (v !== undefined) try { out[c] = planning_valider_(c, v); } catch (e) {}
  });
  return Object.keys(out).length === PLANNING_CLES.length - 1 ? out : null;
}
function planning_annulable_(auj) {
  var tz = mel_tz_(), L = planning_lignes_(), non = planning_annulees_(L);
  for (var i = L.length - 1; i >= 0; i--) {
    var r = L[i];
    if (String(r.annule || "") !== "" || non[String(r.id)]) continue;
    var d = mel_dateStr_(r.date, tz);
    if (d && d < auj) return null;
    return { id: String(r.id), quoi: d ? planning_dateDite_(d) + " " + Number(d.slice(8, 10)) : "les règles" };
  }
  return null;
}
function planning_etat_(u) {
  var tz = mel_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), RG = planning_regles_(), V = planning_valeurs_();
  var regles = { actif: !!RG, depuis: RG ? RG.depuis : planning_quand_(planning_lire_("planning.depuis")), nb: V.nb, tailleMax: V.tailleMax, vieillePct: V.vieillePct, debut: V.debut, fin: V.fin,
    enService: planning_enService_(), depart: planning_depart_() };
  var out = { date: auj, regles: regles, semaine: [], conso: null, dit: [], annulable: planning_annulable_(auj), jourKg: null };
  if (!mel_vlActif_() || mel_vlMode_() !== "semaine") { out.dit.push("Le planning de la semaine est coupé dans les réglages de la mélangeuse."); return out; }
  var f = mel_lireFeuille_(), refus = typeof refus_duJour_ === "function" ? refus_duJour_(tz, false) : {}, vl = mel_vlCalcul_(f, tz, refus).vl;
  var choix = planning_choix_(), K = typeof cmd_jour_ === "function" ? cmd_jour_(tz, auj) : null;
  out.semaine = (vl.semaine || []).map(function (j, i) {
    var mels = i ? j.mels.slice() : vl.melangeuses.map(function (m) { return m.total; }), c = RG ? planning_jour_(j.date, choix) : null;
    return { date: j.date, jour: j.jour, nb: j.nb, mels: mels, total: mels.reduce(function (a, x) { return a + x; }, 0), heure: j.heure, vieilleKg: j.resteKg, vieilleH: j.resteH, prepaKg: j.prepaKg,
      choisi: c ? { nb: c.nb, kg: c.kg, heure: c.heure } : null, faites: i ? 0 : j.deja, commande: !!(K && ((K.listes || {})[j.date] || (K.faites || {})[j.date])) };
  });
  out.conso = vl.conso ? { kgH: Math.round(vl.conso.kgH), jours: vl.conso.jours, texte: vl.conso.texte }
    : { kgH: Math.round(vl.appetit.kgVacheH * vl.vaches), jours: null, texte: vl.appetit.source };
  /* kilos d'une journée (marge comprise) : pour dire « 15 %, soit environ … kg ou … h » */
  out.jourKg = Math.round(vl.C * 24);
  var gene = RG ? planning_gene_(vl.planningEntree) : [];
  out.dit = gene.concat(vl.planningDit || (RG ? RG.soucis : []));
  var P = vl.params || {};
  if (RG && choix[auj] && planning_jour_(auj, choix) && (P.nb_melangeuses || P.heure_mel1 || P.heures_ration !== undefined))
    out.dit.push("Aujourd'hui, ce qui est choisi dans « Avant la mélangeuse » passe devant ton planning.");
  return out;
}

/* ---------- vérifier ce qui arrive ---------- */
function planning_valider_(cle, v) {
  var s = v !== null && typeof v === "object" ? "" : String(v === undefined || v === null ? "" : v).replace(/\u2060/g, "").replace(/^'/, "").trim();
  if (cle === "planning.actif") { if (s !== "oui" && s !== "non") throw new Error("Allumer le planning : oui ou non."); return s; }
  if (cle === "planning.nb_semaine") {
    var o = mel_json_(v, null), out = {};
    for (var d = 0; d < 7; d++) {
      var x = o ? String(o[d]).replace(/\u2060/g, "").replace(/^'/, "").trim() : "";
      if (x !== "1" && x !== "2" && x !== "1+") throw new Error(planning_maj_(PLANNING_JOURS[d]) + " : 1 mélangeuse, 2, ou 1 et 2 si besoin.");
      out[d] = x;
    }
    return JSON.stringify(out);
  }
  if (cle === "planning.taille_max_kg") return String(Math.round(mel_nombre_(s, 3000, 11000, "Taille visée")));
  if (cle === "planning.vieille_ration_pct") return String(mel_nombre_(s, 0, 50, "Ancienne ration à l'auge (%)"));
  if (cle === "planning.heure_debut" || cle === "planning.heure_fin") {
    var m = planning_heure_(s); if (m === null) throw new Error("Heure de distribution : entre 5 h et 20 h.");
    return mel_hhmm_(m);
  }
  throw new Error("Règle inconnue : " + cle);
}
function planning_regleRecue_(cles) {
  if (!cles || typeof cles !== "object") throw new Error("Rien à changer.");
  var out = {};
  Object.keys(cles).forEach(function (c) { out[c] = planning_valider_(c, cles[c]); });
  if (!Object.keys(out).length) throw new Error("Rien à changer.");
  var val = function (c) { return out[c] !== undefined ? out[c] : planning_lire_(c); };
  var a = planning_heure_(val("planning.heure_debut")), b = planning_heure_(val("planning.heure_fin"));
  if ((out["planning.heure_debut"] !== undefined || out["planning.heure_fin"] !== undefined) && a !== null && b !== null && a >= b) throw new Error("Le début de la distribution doit être avant la fin.");
  return out;
}
/* le choix complet d'un jour après ce changement ; ce qui n'est pas dit reste, « auto » enlève */
function planning_jourRecu_(p, tz) {
  var R = planning_regles_(); if (!R) throw new Error("Le planning n'est pas allumé : allume-le d'abord dans « Règles ».");
  var now = new Date(), auj = Utilities.formatDate(now, tz, "yyyy-MM-dd"), date = String(p.date || "").replace(/\u2060/g, "").replace(/^'/, "");
  if (!cmd_iso_(date) || date < auj || date > mel_isoPlus_(auj, 7)) throw new Error("Choisis un jour entre aujourd'hui et dans 7 jours.");
  var jour = planning_maj_(planning_dateDite_(date));
  var K = typeof cmd_jour_ === "function" ? cmd_jour_(tz, auj) : null;
  if (K && (K.listes || {})[date]) throw new Error(jour + " a déjà une commande : change-la dans Préparer.");
  if (date === auj && ((K && (K.faites || {})[date]) || mel_lignes_(MEL_CHARG, 500).some(function (o) { return mel_dateStr_(o.date, tz) === auj && /^VL/.test(String(o.tournee)) && String(o.type) !== "annulation"; })
    || (mel_lireFeuille_().histoRations || []).some(function (r) { return r.date === auj && /vache/i.test(r.lot) && r.charge > 0; })))
    throw new Error("Aujourd'hui est déjà chargé ou en cours de chargement : change un autre jour.");
  var c = planning_choix_()[date] || {}, out = { date: date, nb: c.nb || null, kg: c.kg || null, heure: c.heure || null }, n = 0;
  var dit = function (k) { return p[k] !== undefined && p[k] !== null && p[k] !== ""; };
  var texte = function (k) { return String(p[k]).replace(/\u2060/g, "").replace(/^'/, "").trim(); };
  if (dit("nb")) { n++; var nb = texte("nb"); if (nb !== "auto" && nb !== "1" && nb !== "2") throw new Error("1 ou 2 mélangeuses."); out.nb = nb === "auto" ? null : Number(nb); }
  if (dit("kg")) { n++; out.kg = texte("kg") === "auto" ? null : Math.round(mel_nombre_(texte("kg"), 1000, R.tailleMax || mel_vlCaps_().cap, "Kilos par mélangeuse (au plus ta taille visée)")); }
  if (dit("heure")) {
    n++;
    if (texte("heure") === "auto") out.heure = null;
    else {
      var m = planning_heure_(texte("heure")); if (m === null) throw new Error("Heure de distribution : entre 5 h et 20 h.");
      if (date === auj && m < mel_min_(Utilities.formatDate(now, tz, "HH:mm"))) throw new Error("Cette heure est déjà passée.");
      out.heure = mel_hhmm_(m);
    }
  }
  if (!n) throw new Error("Rien à changer.");
  return out;
}
function planning_id_(v) {
  var s = String(v || "").replace(/\u2060/g, "").replace(/^'/, "");
  if (!s) return Utilities.getUuid();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(s)) throw new Error("Numéro d'envoi illisible.");
  return s;
}
function planning_ajouter_(u, o) {
  var l = { saisi_le: new Date(), auteur: u.prenom };
  for (var k in o) l[k] = o[k];
  mel_ajouter_(PLANNING_ONGLET, PLANNING_ENT, l);
}
function planning_ecrire_(u, cle, valeur) { ecrireReglageApi_(u, cle, valeur, PLANNING_NOMS[cle] || "Planning mélangeuse", "planning"); }

/* ---------- actions (Kevin seul, revérifié à chaque fois) ---------- */
function mod_planning_etat_(u, p) { kevinSeulApi_(u); return planning_etat_(u); }
function mod_planning_regle_(u, p) {
  kevinSeulApi_(u);
  var id = planning_id_(p.id), tz = mel_tz_();
  if (planning_lignes_().some(function (r) { return String(r.id) === id; })) return planning_etat_(u);
  var cles = planning_regleRecue_(p.cles), avant = {};
  Object.keys(cles).forEach(function (c) { avant[c] = planning_lire_(c); if (avant[c] === cles[c]) delete avant[c]; });
  if (!Object.keys(avant).length) return planning_etat_(u);
  if (cles["planning.actif"] === "oui" && !planning_quand_(planning_lire_("planning.depuis"))) planning_ecrire_(u, "planning.depuis", planning_maintenant_(tz));
  planning_ajouter_(u, { id: id, commentaire: JSON.stringify({ avant: avant }) });
  Object.keys(avant).forEach(function (c) { planning_ecrire_(u, c, cles[c]); });
  mel_journal_(u, "règles du planning", Object.keys(avant).map(function (c) { return c.slice(9) + " : " + cles[c]; }).join(" ; ").slice(0, 300));
  return planning_etat_(u);
}
function mod_planning_jour_(u, p) {
  kevinSeulApi_(u);
  var id = planning_id_(p.id);
  if (planning_lignes_().some(function (r) { return String(r.id) === id; })) return planning_etat_(u);
  var c = planning_jourRecu_(p, mel_tz_());
  planning_ajouter_(u, { id: id, date: "'" + c.date, nb: c.nb || "", kg: c.kg || "", heure: c.heure ? "'" + c.heure : "" });
  mel_journal_(u, "planning du jour", c.date + " : " + (c.nb || "auto") + " mél., " + (c.kg || "auto") + " kg, " + (c.heure || "auto"));
  return planning_etat_(u);
}
/* la semaine telle qu'elle serait : rien n'est écrit */
function mod_planning_essayer_(u, p) {
  kevinSeulApi_(u);
  var essai = { cles: p.cles ? planning_regleRecue_(p.cles) : {} };
  try {
    PLANNING_ESSAI = essai;
    if (p.date) essai.jour = planning_jourRecu_(p, mel_tz_());
    var out = planning_etat_(u);
    out.annulable = null; out.essai = true;
    return out;
  } finally { PLANNING_ESSAI = null; }
}
function mod_planning_annuler_(u, p) {
  kevinSeulApi_(u);
  var id = planning_id_(p.id), tz = mel_tz_(), L = planning_lignes_(), non = planning_annulees_(L);
  if (non[id]) return planning_etat_(u);
  var l = L.filter(function (r) { return String(r.id) === id && String(r.annule || "") === ""; })[0];
  if (!l) throw new Error("Ce changement est introuvable.");
  var dernier = planning_annulable_(Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"));
  if (!dernier || dernier.id !== id) throw new Error("Un changement plus récent a été fait : annule d'abord celui-là.");
  planning_ajouter_(u, { id: "A-" + Utilities.getUuid(), annule: id });
  if (!mel_dateStr_(l.date, tz)) {
    var avant = (mel_json_(String(l.commentaire || "").replace(/^'/, ""), {}) || {}).avant || {};
    Object.keys(avant).forEach(function (c) { if (PLANNING_CLES.indexOf(c) >= 0) planning_ecrire_(u, c, avant[c]); });
  }
  mel_journal_(u, "planning : annulé", id);
  return planning_etat_(u);
}
