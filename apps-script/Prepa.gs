/* =====================================================================
   Prepa.gs – « La prépa par box » (v0.6.8, écran 14). Mode d'emploi : docs/prepa.md.
   Les seuls chiffres utilisés sont ceux de Kevin (24, 25 et 26/12/2026) :
   - la prépa vêlage = le BOX 3 SEULEMENT. Par vache et par jour : 10 kg de MS de ration des vaches laitières, 2 kg brut de paille,
     1,6 kg de ZeoBooster ; faite pour 2 jours ;
   - la paille et le ZeoBooster vont dans la mélangeuse APRÈS la distribution aux vaches (la part de ration y est gardée) ;
   - le BOX 2 n'est pas de la prépa : ration de Maguelo, pas de ZeoBooster.
   Onglet « Prepa_box » : une ligne par changement, jamais modifiée ni effacée. Une case vide = pas changé par cette ligne.
   Le nombre de vaches du box 3 vient SEULEMENT de cet onglet (Kevin ou le responsable). Pas rempli : le plan ne garde rien, il le dit et
   Kevin est prévenu ; jamais un nombre pris ailleurs (la feuille compte aussi le box 2). Trop vieux : il compte encore, mais c'est dit.
   ===================================================================== */
var PREPA_ONGLET = "Prepa_box";
var PREPA_ENTETES = ["horodatage", "saisi_le", "prenom", "box", "vaches", "zeo_kg_vache", "zeo_depuis", "zeo_revoir"];
var PREPA_REGLES = { kgMs: 10, paille: 2, zeo: 1.6, jours: 2 };   // par vache et par jour ; jours = durée d'une prépa
var PREPA_ZEO_MAX = 5;   // garde contre une virgule oubliée (16 pour 1,6) ; pas une règle de ration

function mod_prepa_roles_() { return ["salarie", "chauffeur", "kevin"]; }   // voir ; pour changer : prepa_droits_
function prepa_droits_(u) { return { vaches: estResponsableApi_(u), zeo: !!u && u.role === "kevin" }; }

/* ---------- lecture de l'onglet ---------- */
function prepa_estDate_(v) { return Object.prototype.toString.call(v) === "[object Date]" && !isNaN(v.getTime()); }
function prepa_nombre_(v) {
  if (typeof v === "number") return isFinite(v) && v >= 0 ? v : null;
  var s = (typeof v === "string" ? v : "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
function prepa_jour_(v) { var s = prepa_estDate_(v) ? jourIsoApi_(v) : String(v || "").replace(/^'/, "").slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; }
/* L'état de chaque box : le geste le plus récent gagne (une saisie restée sans réseau ne passe pas devant une plus récente). */
function prepa_etat_() {
  var vide = function () { return { vaches: null, vuLe: "", vuPar: "", zeo: null, zeoDepuis: "", zeoRevoir: "", zeoPar: "" }; }, E = { "2": vide(), "3": vide() };
  var sh = SpreadsheetApp.getActive().getSheetByName(PREPA_ONGLET);
  if (!sh || sh.getLastRow() < 2) return E;
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var L = sh.getRange(2, 1, sh.getLastRow() - 1, ent.length).getValues().map(function (r, i) {
    var o = {}; ent.forEach(function (e, j) { o[e] = r[j]; });
    var t = prepa_estDate_(o.saisi_le) ? o.saisi_le : prepa_estDate_(o.horodatage) ? o.horodatage : null;
    return { o: o, i: i, t: t ? t.getTime() : 0, jour: t ? Utilities.formatDate(t, tzApi_(), "yyyy-MM-dd") : "" };
  }).sort(function (a, b) { return a.t - b.t || a.i - b.i; });
  L.forEach(function (x) {
    var e = propreApi_(E, String(x.o.box).trim()); if (!e) return;
    var n = prepa_nombre_(x.o.vaches), z = prepa_nombre_(x.o.zeo_kg_vache);
    if (n !== null && n % 1 === 0 && n <= 200) { e.vaches = n; e.vuLe = x.jour; e.vuPar = String(x.o.prenom || ""); }
    if (z !== null && z <= PREPA_ZEO_MAX) { e.zeo = z; e.zeoDepuis = prepa_jour_(x.o.zeo_depuis); e.zeoRevoir = prepa_jour_(x.o.zeo_revoir); e.zeoPar = String(x.o.prenom || ""); }
  });
  return E;
}

/* ---------- pour la mélangeuse (Melangeuse.gs, mel_vlPrepa_) ---------- */
function prepa_kg_(x) { return Math.round(x * 10) / 10; }
function prepa_txt_(x) { return String(prepa_kg_(x)).replace(".", ","); }
function prepa_jours_(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }   // de a à b, dates AAAA-MM-JJ
function prepa_jj_(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
function prepa_vaches_(n) { return n + " vache" + (n > 1 ? "s" : ""); }
/* Le box 3 passe avant tout, même à 0 vache. manque = nombre pas rempli : 0 kg, rien de deviné.
   vieux = compté il y a « jours » jours ou plus (une prépa entière) : à recompter avant la prochaine. */
function prepa_pourPlan_(auj) {
  auj = auj || jourIsoApi_(new Date());
  var e = prepa_etat_()["3"], R = PREPA_REGLES;
  if (e.vaches === null) return { box: 3, manque: true, vaches: 0, kgMs: R.kgMs, jours: R.jours, paille: 0, zeo: 0, age: null, vieux: false, source: "box 3 : nombre de vaches à remplir", etapes: [] };
  var z = e.zeo === null ? R.zeo : e.zeo, paille = prepa_kg_(e.vaches * R.paille * R.jours), zeo = prepa_kg_(e.vaches * z * R.jours), age = e.vuLe ? Math.max(0, prepa_jours_(e.vuLe, auj)) : null;
  return { box: 3, manque: false, vaches: e.vaches, kgMs: R.kgMs, jours: R.jours, paille: paille, zeo: zeo, age: age, vieux: age !== null && age >= R.jours,
    source: "box 3, compté le " + prepa_jj_(e.vuLe) + (e.vuPar ? " par " + e.vuPar : ""),
    etapes: ["Ajouter " + prepa_txt_(paille) + " kg de paille" + (zeo > 0 ? " et " + prepa_txt_(zeo) + " kg de ZeoBooster" : " (pas de ZeoBooster)"), "Mélanger, puis distribuer au box 3"] };
}
/* aliments de la ration sans matière sèche : les 10 kg de MS ne peuvent pas être calculés (jamais une valeur par défaut) */
function prepa_sansMs_(base) {
  var L = (base || []).filter(function (a) { return Number(a.kgBrut) > 0; });
  return L.length ? L.filter(function (a) { return !(Number(a.ms) > 0); }).map(function (a) { return String(a.aliment || a.code || "?"); }) : ["toute la ration"];
}
/* Complète la prépa du plan (mel_vlPrepa_) avec ce que le chauffeur lit ce jour-là :
   note = l'étape à la place de « Garder … » quand il n'y a rien à garder (jour 2, déjà faite, nombre pas rempli) ; alerte = à dire avant de charger. */
function prepa_completer_(r, x, auj, der, derJ, base) {
  var sansMs = x.vaches > 0 ? prepa_sansMs_(base) : [];
  if (sansMs.length) { r.kg = 0; r.kgBrutVache = 0; r.kgBrutVacheExact = 0; }
  r.sansMs = sansMs.length > 0;
  r.box = 3; r.manque = x.manque; r.paille = x.paille; r.zeo = x.zeo; r.etapes = x.etapes; r.age = x.age; r.vieux = x.vieux; r.note = ""; r.alerte = "";
  var k = der ? prepa_jours_(der, auj) + 1 : 0, tient = k >= 1 && k <= derJ;
  r.jour = tient ? k : 0; r.jourSur = tient ? derJ : 0; r.aFaire = !tient;   // jour 1 = celui de la prépa ; 0 = une prépa est à faire
  if (tient) r.note = "Box 3 : rien à garder, " + (k === 1 ? "la prépa d'aujourd'hui est faite" : "jour " + k + " sur " + derJ + " de la prépa du " + prepa_jj_(der)) + ". Prochaine le " + prepa_jj_(r.prochaine) + ".";
  if (x.manque) {
    r.alerte = "Box 3 : nombre de vaches pas rempli. L'appli ne garde rien pour le box 3. Avant de charger, Kevin ou Xavier le tape sur la carte « Box 3 » (0 si le box est vide).";
    if (!tient) r.note = "Box 3 : nombre de vaches pas rempli. Appelle Kevin.";
  } else if (sansMs.length) {
    r.alerte = "Box 3 : matière sèche pas connue (" + sansMs.slice(0, 3).join(", ") + "). Les kilos de ration à garder ne sont pas calculés. Préviens Kevin avant de charger.";
    if (!tient) r.note = "Box 3 : ration à garder pas calculée. Appelle Kevin.";
  } else if (x.vieux && !tient) r.alerte = "Box 3 : " + prepa_vaches_(x.vaches) + ", compté il y a " + x.age + " jours. Recompte avant de charger.";
  return r;
}
/* Kevin est prévenu une fois par jour, au premier plan lu : nombre pas rempli, matière sèche inconnue, ou nombre trop vieux le jour d'une prépa. Ne bloque jamais le plan. */
function prepa_prevenir_(r, auj) {
  try {
    if (!r || !r.alerte || (!r.manque && !(r.vaches > 0))) return false;
    var id = "prepa_box3_" + (r.manque ? "vide_" : r.sansMs ? "ms_" : "vieux_") + auj, cache = CacheService.getScriptCache();
    if (cache.get(id)) return false;
    cache.put(id, "1", 21600);
    if (alertesLignesApi_().some(function (a) { return a.id === id; })) return false;   // déjà dit aujourd'hui, même si c'est lu
    alerteApi_({ niveau: "orange", pour: "kevin", texte: r.alerte, lien: "melangeuse", module: "melangeuse", id: id });
    messageApi_("Appli", "kevin", "URGENT : " + r.alerte, "melangeuse", "melangeuse", { heures: true });
    return true;
  } catch (e) { return false; }
}

/* ---------- ce que la carte montre en plus ---------- */
/* dernière prépa : même lecture que mel_vlPrepa_ (Consommations_jour, lot PREPA) */
function prepa_derniere_(tz, auj) {
  if (typeof mel_lignes_ !== "function") return null;
  var x = null;
  mel_lignes_(MEL_CONSO, 1500).forEach(function (o) {
    var d = mel_dateStr_(o.date, tz); if (String(o.code_lot) !== "PREPA" || !d || d > auj) return;
    if (!x || d > x.date) x = { date: d, jours: Number(o.jours_couverts) > 0 ? Number(o.jours_couverts) : PREPA_REGLES.jours, kg: 0, vaches: null };
    if (d === x.date) { x.kg += Number(o.kg_brut_charge) || 0; if (x.vaches === null && Number(o.animaux) > 0) x.vaches = Number(o.animaux); }
  });
  if (x) { x.kg = Math.round(x.kg); x.jusqua = mel_isoPlus_(x.date, x.jours); }
  return x;
}
/* nombre de vaches des box dans l'export Horizon, s'il les donne (3 jours au plus, comme mel_vlPrepa_) : montré, jamais compté */
function prepa_horizon_(auj) {
  var out = {}, eff = null;
  try { eff = typeof stocksEffectifsHorizon_ === "function" ? stocksEffectifsHorizon_() : null; } catch (e) { eff = null; }
  if (!eff || !eff.date || (Date.parse(auj) - Date.parse(eff.date)) / 864e5 > 3) return out;
  Object.keys(eff.valeurs || {}).forEach(function (k) {
    var s = k.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), n = Number(eff.valeurs[k]);
    var b = /\bbox\s*2\b/.test(s) ? "2" : /\bbox\s*3\b/.test(s) ? "3" : /\bbox\s+(de\s+)?velage\b/.test(s) ? "velage" : "";
    if (b && isFinite(n)) out[b] = { nom: k, vaches: n, date: eff.date };
  });
  return out;
}
/* poids d'un sac de ZeoBooster (code A123), s'il est rempli dans les stocks ; sinon null : jamais deviné */
function prepa_sacZeo_() {
  try {
    var s = stocksFusionner_(stocksReglages_()).silos.filter(function (x) { return (x.codes || [x.code]).indexOf("A123") >= 0; })[0], n = s ? Number(s.poids_sac_kg) : 0;
    return n > 0 ? n : null;
  } catch (e) { return null; }
}
function prepa_cartes_(u) {
  var tz = tzApi_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), E = prepa_etat_(), H = prepa_horizon_(auj), R = PREPA_REGLES, b2 = E["2"], b3 = E["3"], der = null;
  try { der = prepa_derniere_(tz, auj); } catch (e) { der = null; }
  var cartes = [
    { box: "2", nom: "Box 2", ration: "maguelo", vaches: b2.vaches, vuLe: b2.vuLe, vuPar: b2.vuPar, horizon: H["2"] || null },
    { box: "3", nom: "Box 3", ration: "vl", vaches: b3.vaches, vuLe: b3.vuLe, vuPar: b3.vuPar, horizon: H["3"] || null,
      zeo: { kg: b3.zeo === null ? R.zeo : b3.zeo, depuis: b3.zeoDepuis, revoir: b3.zeoRevoir, par: b3.zeoPar } }
  ];
  if (H.velage) cartes.push({ box: "velage", nom: "Box vêlage", ration: "", vaches: H.velage.vaches, vuLe: H.velage.date, vuPar: "Horizon", horizon: H.velage });
  return { date: auj, cartes: cartes, vide: b3.vaches === null, regles: { kgMs: R.kgMs, paille: R.paille, zeo: R.zeo, jours: R.jours }, sacZeoKg: prepa_sacZeo_(), derniere: der, droits: prepa_droits_(u) };
}

/* ---------- l'action ---------- */
/* heure du geste (_cree / _envoi du téléphone, même horloge) ; pas croyable (futur, plus de 30 jours) : heure du serveur */
function prepa_quand_(p, m) {
  var c = Number(p._cree), e = Number(p._envoi), age = (e > 0 ? e : m.getTime()) - c;
  return c > 0 && age >= 0 && age < 30 * 864e5 ? new Date(m.getTime() - age) : m;
}
function prepa_donne_(v) { return v !== undefined && v !== null && v !== ""; }
function prepa_date_(v, quoi) {
  if (!prepa_donne_(v)) return "";
  var s = typeof v === "string" ? v : "", d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T12:00:00Z") : null;
  if (!d || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new Error(quoi + " : date pas valable.");
  return s;
}
/* prepa.box {} → les cartes. {box, vaches} : Kevin et le responsable. {box: 3, zeo (kg par vache et par jour, 0 = arrêté), depuis, revoir} : Kevin seul. */
function mod_prepa_box_(u, p) {
  if (!prepa_donne_(p.box)) return prepa_cartes_(u);
  if (!p._ecriture) throw new Error("Saisie incomplète : recommence.");   // sans _ecriture : pas de verrou ni d'anti-doublon
  var box = typeof p.box === "string" || typeof p.box === "number" ? String(p.box).trim() : "", D = prepa_droits_(u);
  if (box !== "2" && box !== "3") throw new Error("Box inconnu : box 2 ou box 3.");
  var aZeo = prepa_donne_(p.zeo) || prepa_donne_(p.depuis) || prepa_donne_(p.revoir), aVaches = prepa_donne_(p.vaches);
  if (aZeo && !D.zeo) throw new Error("Seul Kevin change le ZeoBooster.");
  if (!D.vaches) throw new Error("Seuls Kevin et le responsable changent le nombre de vaches.");
  if (!aZeo && !aVaches) throw new Error("Rien à enregistrer.");
  if (aZeo && box === "2") throw new Error("Pas de ZeoBooster au box 2 : il mange la ration de Maguelo.");
  var m = new Date(), quand = prepa_quand_(p, m), jour = jourIsoApi_(quand), avant = prepa_etat_()[box], n = "", z = "", depuis = "", revoir = "", dit = [];
  if (aVaches) {
    n = prepa_nombre_(p.vaches);
    if (n === null || n % 1 !== 0 || n > 200) throw new Error("Nombre de vaches : un nombre entier entre 0 et 200.");
    dit.push(n + " vaches (avant : " + (avant.vaches === null ? "rien" : avant.vaches) + ")");
  }
  if (aZeo) {
    if (!aVaches && avant.vaches === null) throw new Error("Dis d'abord combien de vaches il y a au box 3.");
    z = prepa_nombre_(p.zeo);
    if (z === null || z > PREPA_ZEO_MAX) throw new Error("ZeoBooster : entre 0 et " + PREPA_ZEO_MAX + " kg par vache et par jour. Vérifie la virgule.");
    depuis = prepa_date_(p.depuis, "Depuis le") || jour; revoir = prepa_date_(p.revoir, "À revoir le");
    if (depuis > jourIsoApi_(m)) throw new Error("Depuis le : pas une date à venir.");
    if (revoir && z > 0) throw new Error("« À revoir le » sert quand le ZeoBooster est arrêté.");
    if (revoir && revoir < depuis) throw new Error("À revoir le : après la date d'arrêt.");
    dit.push("ZeoBooster " + (z > 0 ? prepa_txt_(z) + " kg" : "arrêté" + (revoir ? ", à revoir le " + revoir : "")) + " (avant : " + prepa_txt_(avant.zeo === null ? PREPA_REGLES.zeo : avant.zeo) + " kg)");
  }
  var sh = ongletApi_(PREPA_ONGLET, PREPA_ENTETES), ent = sh.getRange(1, 1, 1, PREPA_ENTETES.length).getValues()[0];
  if (ent.join("|") !== PREPA_ENTETES.join("|")) throw new Error("Onglet Prepa_box : en-têtes inattendus, rien n'est écrit. Préviens Kevin.");
  sh.appendRow([m, quand, u.prenom, box, n, z, depuis ? "'" + depuis : "", revoir ? "'" + revoir : ""].map(caseApi_));
  journalApi_(u, "prépa, box " + box, dit.join(" ; "));
  return prepa_cartes_(u);
}
