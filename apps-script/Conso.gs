/* =====================================================================
   Ce que les vaches laitières mangent par heure (APPLI-18, tâche 10).
   LE SEUL calcul de ce chiffre : Refus, Mélangeuse, Planning, Prépa et Préparer le lisent ici.
   Lecture seule : rien n'est écrit. Aucune donnée de la ferme dans ce fichier. Règles détaillées : docs/conso.md.
     conso_vl_(tz, dateIso)              → la mesure sur plusieurs jours (ou le repli : réglage, puis ration prévue), ou null
     conso_kgHeure_(vaches, tz, dateIso) → kg bruts par heure pour ce nombre de vaches
     conso_appetitMs_(tz, dateIso)       → kg de MS par vache et par jour, seulement si c'est mesuré
     conso_controle_(tz)                 → contre-calcul par les kilos de l'heure où l'auge sera vide
   Sans marge : la marge des refus est ajoutée par ceux qui prévoient.
   Ne jamais appeler ici augev_taux_, refus_consoHoraire_ ni mel_vlConsoHeure_ : ils lisent ce fichier (boucle).
   ===================================================================== */
var CONSO_LOT = "VL_BREHAND";
var CONSO_MEME_MS = 15 * 60000;   // deux saisies à 15 min près = le même moment
var CONSO_MEMO = null;

function conso_vl_(tz, dateIso) {
  try {
    var m = conso_memoire_(tz), cle = String(dateIso || "");
    if (!m.res.hasOwnProperty(cle)) m.res[cle] = conso_calculer_(m, dateIso);
    return m.res[cle];
  } catch (e) { conso_dire_(e); return null; }
}

function conso_kgHeure_(vaches, tz, dateIso) {
  var v = Number(vaches), c = v > 0 ? conso_vl_(tz, dateIso) : null;
  return c ? c.kgVacheJour * v / 24 : null;
}

function conso_appetitMs_(tz, dateIso) {
  var c = conso_vl_(tz, dateIso);
  if (!c || c.source !== "mesure") return null;
  try {
    var R = conso_ration_(conso_memoire_(tz).f, dateIso || conso_jour_(new Date().getTime(), tz));
    return R && R.msPct > 0 ? c.kgVacheJour * R.msPct / 100 : null;
  } catch (e) { conso_dire_(e); return null; }
}

/* On part de l'avant-dernier reste noté (12 à 60 h avant le dernier), on ajoute le distribué, on enlève le jeté et ce qui a été mangé. */
function conso_controle_(tz) {
  try {
    var m = conso_memoire_(tz), obs = m.obs, b = obs[obs.length - 1], a = null;
    if (!b || new Date().getTime() - b.t > 36 * 36e5) return null;   // un vieux reste ne dit plus rien d'aujourd'hui
    for (var i = obs.length - 2; i >= 0 && !a; i--) {
      var dt = (b.t - obs[i].t) / 36e5;
      if (dt >= 12 && dt <= 60) a = obs[i];
    }
    if (!a) return null;
    var c = conso_vl_(tz, conso_jour_(new Date().getTime(), tz));
    if (!c || !(c.kgH > 0)) return null;
    var P = conso_periode_(m, a, b, conso_jetes_(m, obs), c.vaches);
    if (P.raison) return null;   // une mélangeuse manque
    var baseTotal = (conso_ration_(m.f, conso_jour_(b.t, tz)) || {}).brut || 0;
    if (baseTotal > 0 && P.distribue / (P.dt / 24) / P.vaches < 0.5 * baseTotal) return null;
    var stock = (a.jetes ? 0 : a.kg !== undefined ? a.kg : a.h * c.kgH) + P.distribue - P.jete - c.kgH * P.dt;
    var fin = Math.round((b.t + stock / c.kgH * 36e5) / 60000) * 60000, notee = b.t + (b.kg !== undefined ? b.kg / c.kgH : b.h) * 36e5;
    return { kg: Math.max(0, Math.round(stock)), fin: Utilities.formatDate(new Date(fin), tz, "HH:mm"), jour: conso_jour_(fin, tz),
             depuis: conso_quand_(a.t, tz), ecartMin: Math.round((fin - notee) / 60000) };
  } catch (e) { conso_dire_(e); return null; }
}

/* ---------- le calcul ---------- */
function conso_calculer_(m, dateIso) {
  var tz = m.tz, jour = dateIso || conso_jour_(new Date().getTime(), tz);
  var vaches = Number(mel_vlVaches_(m.f, jour).v);
  if (!(vaches > 0)) return null;
  var ration = conso_ration_(m.f, jour), baseTotal = ration ? ration.brut : 0;

  var lim = conso_jour_(new Date().getTime() - m.jours * 864e5, tz);
  var obs = m.obs.filter(function (o) { return conso_jour_(o.t, tz) >= lim; });
  /* les restes qui bornent les périodes : à 12 h au moins l'un de l'autre */
  var bornes = [], sautes = [];
  obs.forEach(function (o) {
    if (!bornes.length || (o.t - bornes[bornes.length - 1].t) / 36e5 >= 12) bornes.push(o);
    else sautes.push(o);
  });
  var jetes = conso_jetes_(m, bornes), fenetres = [], ecartees = [], KG = 0, H = 0, HV = 0, inconnu = false;
  for (var i = 1; i < bornes.length; i++) {
    var a = bornes[i - 1], b = bornes[i], P = conso_periode_(m, a, b, jetes, vaches);
    var de = conso_quand_(a.t, tz), au = conso_quand_(b.t, tz);
    var kg = P.distribue - P.jete + (a.jetes ? 0 : a.kg || 0) - (b.kg || 0);
    var h = P.dt - (a.jetes ? 0 : a.h || 0) + (b.h || 0);
    var parVache = h > 0 ? kg / h * 24 / P.vaches : 0;
    var raison = P.raison;
    if (!raison && !(h > 0 && kg > 0)) raison = "les restes notés et les mélangeuses ne collent pas";
    if (!raison && baseTotal > 0 && (parVache < 0.5 * baseTotal || parVache > 1.6 * baseTotal))
      raison = "résultat impossible : " + Math.round(parVache) + " kg par vache et par jour";
    if (raison) { ecartees.push({ de: de, a: au, raison: raison }); continue; }
    if (P.inconnu || sautes.some(function (s) { return s.jetes && s.t > a.t && s.t < b.t && !m.jete.some(function (x) { return Math.abs(x.t - s.t) <= CONSO_MEME_MS; }); })) inconnu = true;
    fenetres.push({ de: de, a: au, kg: Math.round(kg), jete: Math.round(P.jete), heures: Math.round(h * 10) / 10, vaches: Math.round(P.vaches), kgH: Math.round(kg / h * 10) / 10 });
    KG += kg; H += h; HV += h * P.vaches;
  }

  var res = { kgH: 0, kgVacheJour: 0, vaches: vaches, jours: 0, source: "", texte: "", fenetres: [], ecartees: ecartees, jeteInconnu: false };
  if (H >= 24) {
    var n = Math.max(1, Math.round(H / 24));
    res.kgVacheJour = KG / HV * 24;
    res.jours = Math.round(H / 24 * 10) / 10;
    res.source = "mesure";
    res.texte = "mesuré sur " + n + (n > 1 ? " jours" : " jour");
    res.fenetres = fenetres;
    res.jeteInconnu = inconnu;
  } else {
    var reg = mel_num_(mel_reglage_("melangeuse.vl_appetit_kg_ms", ""));
    if (reg > 10 && reg < 40 && ration && ration.msPct > 0) {
      res.kgVacheJour = reg / (ration.msPct / 100);
      res.source = "reglage";
      res.texte = "pas encore mesuré : ton réglage de " + String(reg).replace(".", ",") + " kg de MS par vache";
    } else if (baseTotal > 0) {
      res.kgVacheJour = baseTotal;
      res.source = "ration";
      res.texte = "pas encore mesuré : ration prévue";
    } else return null;
  }
  res.kgH = res.kgVacheJour * vaches / 24;
  return res;
}

/* Une période entre deux restes : ce qui a été distribué (>= début, < fin : un reste est noté AVANT de distribuer) et jeté. */
function conso_periode_(m, a, b, jetes, vachesDuJour) {
  var L = m.dist.filter(function (x) { return x.t >= a.t && x.t < b.t; });
  var points = [a.t].concat(L.map(function (x) { return x.t; }), [b.t]), trou = 0;
  for (var j = 1; j < points.length; j++) trou = Math.max(trou, (points[j] - points[j - 1]) / 36e5);
  var P = { dt: (b.t - a.t) / 36e5, distribue: 0, jete: 0, inconnu: false, vaches: 0, raison: "" };
  if (trou > 36) P.raison = Math.round(trou) + " h sans mélangeuse notée";
  else if (!L.length) P.raison = "aucune mélangeuse notée";
  L.forEach(function (x) { P.distribue += x.kg; P.vaches += x.vaches > 0 ? x.vaches : vachesDuJour; });
  P.vaches = L.length ? P.vaches / L.length : vachesDuJour;
  jetes.forEach(function (x) {
    if (x.t < a.t || x.t >= b.t) return;
    if (x.kg === "") P.inconnu = true; else P.jete += x.kg;
  });
  return P;
}

/* Où compter chaque « jeté ». L'écran note le reste BON (après avoir jeté) en même temps que le jeté : à 15 min d'un reste,
   le jeté appartient à la période qui FINIT là. Reste « tout jeté » : son chiffre contient déjà le jeté, on ne l'enlève pas deux fois. */
function conso_jetes_(m, bornes) {
  var out = [];
  m.jete.forEach(function (x) {
    var pres = null, avant = null;
    bornes.forEach(function (o) {
      if (Math.abs(o.t - x.t) <= CONSO_MEME_MS && (!pres || Math.abs(o.t - x.t) < Math.abs(pres.t - x.t))) pres = o;
      if (o.t <= x.t) avant = o;
    });
    if (pres) {
      if (pres.jetes && (pres.h > 0 || pres.kg > 0)) return;
      out.push({ t: pres.t - 1, kg: x.kg });
      return;
    }
    /* après un reste tout jeté et avant la mélangeuse suivante, il n'y a que ce vieux reste à l'auge */
    if (avant && avant.jetes && !m.dist.some(function (d) { return d.t >= avant.t && d.t <= x.t; })) return;
    out.push({ t: x.t, kg: x.kg });
  });
  return out;
}

/* ---------- lectures ---------- */
/* Une seule lecture par appel de l'appli ; refaite si Chargements, Refus ou Auge_evenements ont une ligne de plus. */
function conso_memoire_(tz) {
  var req = typeof REQ_API !== "undefined" ? REQ_API : null, n = "";
  if (req) ["Chargements", "Refus", "Auge_evenements"].forEach(function (nom) {
    var sh = SpreadsheetApp.getActive().getSheetByName(nom);
    n += (sh ? sh.getLastRow() : 0) + "/";
  });
  if (req && CONSO_MEMO && CONSO_MEMO.req === req && CONSO_MEMO.tz === tz && CONSO_MEMO.n === n) return CONSO_MEMO;
  var jours = Math.round(mel_num_(mel_reglage_("conso.jours", 10)) || 10);
  jours = Math.max(3, Math.min(30, jours));
  var f = null;
  try { f = mel_lireFeuille_(); } catch (e) {}
  if (!f) f = { histoRations: [], ration100: [], reglageVache: { vaches: 0 } };
  var lu = Math.max(5, jours);   // le contre-calcul remonte jusqu'à 4 jours
  var ev = conso_auge_(tz, lu + 1);
  var m = { req: req, tz: tz, n: n, jours: jours, f: f, res: {}, obs: conso_restes_(tz, lu, ev), dist: conso_distributions_(f, tz, lu + 1), jete: conso_jeteLu_(ev) };
  CONSO_MEMO = m;
  return m;
}

/* Les évènements de l'auge non annulés (lus une seule fois). */
function conso_auge_(tz, jours) {
  if (typeof augev_liste_ !== "function") return [];
  var now = new Date().getTime();
  return augev_liste_(conso_jour_(now - jours * 864e5, tz), conso_jour_(now, tz));
}

/* Les restes notés des vaches laitières : {t, h (heures qui restaient) ou kg, jetes}. Onglet Refus, puis auge nord + sud. */
function conso_restes_(tz, jours, ev) {
  var now = new Date().getTime() + 60000, lim = conso_jour_(now - jours * 864e5, tz), refus = [], auge = [];
  if (typeof refus_lignes_ === "function") refus_lignes_("Refus", 500).forEach(function (o) {
    if (String(o.code_lot) !== CONSO_LOT) return;
    var t = conso_instant_(mel_dateStr_(o.date, tz), mel_heureStr_(o.heure, tz));
    if (t === null || t > now || conso_jour_(t, tz) < lim) return;
    var x = { t: t, jetes: String(o.chauffe || "") === "oui" || String(o.paille || "") === "oui" };
    var min = String(o.reste_min) === "" || o.reste_min === undefined ? null : Number(o.reste_min);
    if (min !== null && isFinite(min)) x.h = min / 60;
    else if (Number(o.kg_restant) > 0) x.kg = Number(o.kg_restant);
    else return;
    /* une saisie refaite dans le quart d'heure remplace la première */
    for (var i = refus.length - 1; i >= 0; i--) if (Math.abs(refus[i].t - t) <= CONSO_MEME_MS) refus.splice(i, 1);
    refus.push(x);
  });
  var groupes = [];
  ev.forEach(function (e) {
    if (e.type !== "reste" || e.unite !== "heure" || e.valeur === "") return;
    var t = conso_instant_(e.date, e.heure);
    if (t === null || t > now || e.date < lim) return;
    var g = groupes[groupes.length - 1];
    if (!g || t - g.t > CONSO_MEME_MS) groupes.push(g = { t: t, c: {}, jetes: false });
    g.c[e.couloir] = Number(e.valeur);
    if (String(e.chauffe) === "oui") g.jetes = true;
  });
  groupes.forEach(function (g) {
    var h = g.c.nord !== undefined && g.c.sud !== undefined ? (g.c.nord + g.c.sud) / 2 : g.c.tout;
    if (h === undefined || refus.some(function (r) { return Math.abs(r.t - g.t) <= CONSO_MEME_MS; })) return;
    auge.push({ t: g.t, h: h, jetes: g.jetes });
  });
  return refus.concat(auge).sort(function (a, b) { return a.t - b.t; });
}

/* Le distribué aux vaches laitières (mel_vlDistributions_ enlève déjà la part de la prépa) et le nombre de vaches de la ligne « fin ». */
function conso_distributions_(f, tz, jours) {
  var animaux = {};
  mel_lignes_(MEL_CHARG, 1500).forEach(function (o) {
    if (String(o.type) === "fin" && Number(o.animaux) > 0) animaux[String(o.id_chargement || "").split("#")[0]] = Number(o.animaux);
  });
  return mel_vlDistributions_(f, tz, jours).map(function (x) {
    return { t: x.t, kg: x.kg, vaches: x.source === "appli" ? animaux[x.id] || 0 : 0 };
  });
}

/* Les « jeté » de l'auge, en kg ("" : pas pesé). */
function conso_jeteLu_(ev) {
  var now = new Date().getTime() + 60000, out = [];
  ev.forEach(function (e) {
    if (e.type !== "jete") return;
    var t = conso_instant_(e.date, e.heure || "12:00");
    if (t === null || t > now) return;
    out.push({ t: t, kg: e.kg === "" || !isFinite(Number(e.kg)) ? "" : Number(e.kg) });
  });
  return out;
}

/* La ration en service : kg bruts par vache et % de MS. Celle de l'appli, sinon celle de la feuille. */
function conso_ration_(f, jour) {
  try {
    if (typeof rationref_pourMoteur_ === "function" && typeof ARV_MOTEUR !== "undefined" && ARV_MOTEUR.rationDuJour) {
      var lignes = rationref_pourMoteur_(CONSO_LOT, jour);
      if (lignes && lignes.length) {
        var R = ARV_MOTEUR.rationDuJour(lignes);
        if (R && R.ok) return { brut: R.brutVache, msPct: R.msPct };
      }
    }
  } catch (e) {}
  var brut = 0, ms = 0;
  ((f && f.ration100) || []).forEach(function (a) {
    if (!(a.kgBrut > 0.001)) return;
    brut += Number(a.kgBrut);
    ms += Number(a.kgBrut) * (Number(a.ms) || 0) / 100;
  });
  return brut > 0 ? { brut: brut, msPct: ms / brut * 100 } : null;
}

/* ---------- outils ---------- */
function conso_instant_(date, heure) {
  var m = /^(\d{1,2}):(\d{2})/.exec(String(heure || ""));
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  var t = Date.parse(date + "T" + ("0" + m[1]).slice(-2) + ":" + m[2] + ":00");
  return isNaN(t) ? null : t;
}
function conso_jour_(t, tz) { return Utilities.formatDate(new Date(t), tz, "yyyy-MM-dd"); }
function conso_quand_(t, tz) { return Utilities.formatDate(new Date(t), tz, "yyyy-MM-dd HH:mm"); }
function conso_dire_(e) {
  if (typeof REQ_API !== "undefined" && REQ_API && REQ_API.details) REQ_API.details.push("conso : " + String(e && e.message || e).slice(0, 100));
}
