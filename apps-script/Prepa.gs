/* =====================================================================
   Prepa.gs – « La prépa par box ». Onglets : Lots_modes, Effectifs_jour, Ration_reference (lot PREPA), Prepa_box, Ajouts_hors_melangeuse.
   - Chaque box a un MODE daté (« Lots_modes », Kevin seul) : vl (prise sur la mélangeuse des vaches), maguelo (ration de Maguelo),
     arret. Aucune ligne = arret. Seul le box 3 peut être en prépa ; le box 2 jamais, et jamais de ZeoBooster au box 2.
   - La recette (kg bruts par vache et par jour) est une donnée datée de la base (« Ration_reference ») : aucun chiffre de recette ici.
     Recette, nombre de vaches ou moteur de calcul absent : 0 kg et une alerte, jamais un chiffre deviné, jamais une erreur qui casse le plan.
   - Vaches de chaque box (« Effectifs_jour ») : la dernière ligne « main » du jour ; sinon la PREMIÈRE ligne du passage du matin ce jour-là ;
     sinon le dernier jour connu, 3 jours au plus ; sinon la case que le passage remplit déjà (PREPA_CASES), sans date ; sinon rien.
   - La paille et le ZeoBooster vont dans la mélangeuse APRÈS la distribution aux vaches (la part de ration y est gardée).
   Aucune ligne n'est modifiée ni effacée. Prepa_box : une case vide = pas changé par cette ligne (jours jamais rempli : 2).
   ===================================================================== */
var PREPA_ONGLET = "Prepa_box";
var PREPA_ENTETES = ["horodatage", "saisi_le", "prenom", "box", "zeo_kg_vache", "zeo_depuis", "zeo_revoir", "jours"];
var PREPA_EFFECTIFS_ONGLET = "Effectifs_jour";
var PREPA_EFFECTIFS_ENTETES = ["date", "code_lot", "effectif", "source", "saisi_le", "auteur", "id"];
var PREPA_LOTS = ["VL_BREHAND", "BOX2", "BOX3", "BOX_VELAGE", "TAR_MAGUELO", "GEN_HANGAR", "GEN_PLEMY", "PORCHERIE"];
var PREPA_EFFECTIF_JOURS = 3;   // un nombre plus vieux ne compte plus
/* cases du classeur de l'appli remplies chaque matin par le passage sur Horizon (sans date) ; la porcherie n'en a pas */
var PREPA_CASES = { VL_BREHAND: ["Réglage vache", 6], GEN_HANGAR: ["Réglages génisses", 8], TAR_MAGUELO: ["Réglages génisses", 9], BOX2: ["Réglages génisses", 10],
  BOX3: ["Réglages génisses", 11], BOX_VELAGE: ["Réglages génisses", 12], GEN_PLEMY: ["Réglage Plémy", 5] };
var PREPA_RECETTE_ONGLET = "Ration_reference";
var PREPA_RECETTE_ENTETES = ["version", "saisi_le", "du", "code_lot", "ordre", "code", "aliment", "type_valeur", "valeur", "max_brut_kg",
  "compense_par", "ou", "role", "motif", "auteur"];
var PREPA_ROLES_RECETTE = { ration_vl: "rationVL", paille: "paille", zeo: "zeo" };
var PREPA_MODES_ONGLET = "Lots_modes";
var PREPA_MODES_ENTETES = ["id", "saisi_le", "box", "mode", "du", "motif", "auteur"];
var PREPA_AJOUTS_ONGLET = "Ajouts_hors_melangeuse";
var PREPA_AJOUTS_ENTETES = ["id", "saisi_le", "date", "heure", "box", "code_lot", "code", "aliment", "kg", "jours", "vaches", "origine", "id_chargement", "auteur"];
var PREPA_DUREES = [0.5, 1, 1.5, 2];
var PREPA_JOURS = 2;     // durée pré-réglée d'une prépa
var PREPA_ZEO_MAX = 5;   // garde contre une virgule oubliée (16 pour 1,6) ; pas une règle de ration

function mod_prepa_roles_() { return ["salarie", "chauffeur", "kevin"]; }   // voir ; pour changer : prepa_droits_
/* nombre de vaches : tous ceux qui voient l'écran (qui fait la ration compte les vaches) ; durée : Kevin et le responsable ; le reste : Kevin */
function prepa_droits_(u) { var k = !!u && u.role === "kevin"; return { vaches: true, jours: estResponsableApi_(u), zeo: k, mode: k }; }

/* ---------- lecture de l'onglet ---------- */
function prepa_estDate_(v) { return Object.prototype.toString.call(v) === "[object Date]" && !isNaN(v.getTime()); }
function prepa_nombre_(v) {
  if (typeof v === "number") return isFinite(v) && v >= 0 ? v : null;
  var s = (typeof v === "string" ? v : "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
/* date d'une case → AAAA-MM-JJ (« 02/01/2027 » accepté), sinon "" */
function prepa_jour_(v) {
  var s = prepa_estDate_(v) ? jourIsoApi_(v) : String(v || "").replace(/^'/, "").trim().slice(0, 10), m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m) s = m[3] + "-" + m[2] + "-" + m[1];
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}
function prepa_texte_(v) { return String(v === undefined || v === null ? "" : v).replace(/^'/, "").trim(); }
/* « Saisi le » → « saisi_le » : un onglet créé par le passage du matin peut avoir des titres écrits autrement */
function prepa_cle_(v) { return prepa_texte_(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""); }
function prepa_lire_(nom) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(prepa_cle_);
  return sh.getRange(2, 1, sh.getLastRow() - 1, ent.length).getValues().map(function (r) { var o = {}; ent.forEach(function (e, j) { o[e] = r[j]; }); return o; });
}
function prepa_duree_(v) { var n = prepa_nombre_(v); return n !== null && PREPA_DUREES.indexOf(n) >= 0 ? n : null; }
/* Durée et ZeoBooster : le geste le plus récent gagne (une saisie restée sans réseau ne passe pas devant une plus récente). */
function prepa_etat_() {
  var vide = function () { return { zeo: null, zeoLe: "", zeoDepuis: "", zeoRevoir: "", zeoPar: "", jours: null }; }, E = { "2": vide(), "3": vide() };
  var L = prepa_lire_(PREPA_ONGLET).map(function (o, i) {
    var t = prepa_estDate_(o.saisi_le) ? o.saisi_le : prepa_estDate_(o.horodatage) ? o.horodatage : null;
    return { o: o, i: i, t: t ? t.getTime() : 0, jour: t ? Utilities.formatDate(t, tzApi_(), "yyyy-MM-dd") : "" };
  }).sort(function (a, b) { return a.t - b.t || a.i - b.i; });
  L.forEach(function (x) {
    var e = propreApi_(E, String(x.o.box).trim()); if (!e) return;
    var z = prepa_nombre_(x.o.zeo_kg_vache), j = prepa_duree_(x.o.jours);
    if (z !== null && z <= PREPA_ZEO_MAX) { e.zeo = z; e.zeoLe = x.jour; e.zeoDepuis = prepa_jour_(x.o.zeo_depuis); e.zeoRevoir = prepa_jour_(x.o.zeo_revoir); e.zeoPar = String(x.o.prenom || ""); }
    if (j !== null) e.jours = j;
  });
  return E;
}

/* ---------- le nombre de vaches de chaque lot ---------- */
/* « Box 3 », « box3 », « BOX3 » → BOX3 ; lot inconnu → "" */
function prepa_lot_(v) { var k = prepa_cle_(v).toUpperCase().replace(/^BOX_(\d)$/, "BOX$1"); return PREPA_LOTS.indexOf(k) >= 0 ? k : ""; }
function prepa_entier_(v) { var n = typeof v === "string" ? prepa_nombre_(v.replace(/^'/, "")) : prepa_nombre_(v); return n !== null && n % 1 === 0 && n <= 2000 ? n : null; }
function prepa_effectifs_() {
  return prepa_lire_(PREPA_EFFECTIFS_ONGLET).map(function (o, i) {
    var source = prepa_texte_(o.source);
    return { lot: prepa_lot_(o.code_lot), date: prepa_jour_(o.date), vaches: prepa_entier_(o.effectif), source: source, main: prepa_cle_(source) === "main", auteur: prepa_texte_(o.auteur) };
  }).filter(function (x) { return x.lot && x.date && x.vaches !== null; });
}
/* la case remplie par le passage du matin ; vide, pas un nombre, ou ligne d'un autre box : null */
function prepa_caseEffectif_(lot) {
  var c = PREPA_CASES[lot], sh = c ? SpreadsheetApp.getActive().getSheetByName(c[0]) : null;
  if (!sh || sh.getLastRow() < c[1]) return null;
  var v = sh.getRange(c[1], 1, 1, 2).getValues()[0], dit = /\bbox_(\d)/.exec(prepa_cle_(v[0]).replace(/box(\d)/, "box_$1"));
  if (dit && "BOX" + dit[1] !== lot) return null;   // la feuille a bougé : rien plutôt que le nombre d'un autre box
  return prepa_entier_(v[1]);
}
/* {vaches (null = pas connu), le, par, source, main, ancien, horizon} ; horizon = ce que disait le passage quand un nombre tapé à la main passe devant */
function prepa_compte_(lot, auj, lignes) {
  var L = (lignes || prepa_effectifs_()).filter(function (x) { return x.lot === lot && x.date <= auj && prepa_jours_(x.date, auj) <= PREPA_EFFECTIF_JOURS; });
  var jour = L.reduce(function (j, x) { return x.date > j ? x.date : j; }, "");
  L = L.filter(function (x) { return x.date === jour; });
  var h = L.filter(function (x) { return !x.main; })[0] || null, m = L.filter(function (x) { return x.main; }).pop() || null, x = m || h;
  if (!x) {
    var n = null; try { n = prepa_caseEffectif_(lot); } catch (e) { n = null; }
    return n === null ? { vaches: null, le: "", par: "", source: "nombre de vaches à remplir", main: false, ancien: false, horizon: null }
      : { vaches: n, le: "", par: "passage Horizon", source: "passage Horizon, date inconnue", main: false, ancien: false, horizon: null };
  }
  var nom = function (y) { return prepa_cle_(y.source) === "horizon" ? "Horizon" : y.source || "source pas dite"; };
  return { vaches: x.vaches, le: jour, par: m ? "à la main" + (m.auteur ? ", " + m.auteur : "") : nom(h),
    source: m ? "à la main le " + prepa_jj_(jour) + (m.auteur ? " par " + m.auteur : "") : nom(h) + " du " + prepa_jj_(jour),
    main: !!m, ancien: jour < auj, horizon: m && h ? { nom: nom(h), vaches: h.vaches, date: jour } : null };
}

/* ---------- le mode de chaque box ---------- */
function prepa_box_(v) { var s = typeof v === "string" || typeof v === "number" ? String(v).trim() : ""; return /^(box)?[23]$/.test(s) ? "box" + s.slice(-1) : ""; }
function prepa_moteur_() { return typeof ARV_MOTEUR !== "undefined" && ARV_MOTEUR && typeof ARV_MOTEUR.modeDuLot === "function" && typeof ARV_MOTEUR.prepaVitalac === "function" ? ARV_MOTEUR : null; }
function prepa_modes_() {
  return prepa_lire_(PREPA_MODES_ONGLET).map(function (o) { return { box: prepa_box_(o.box), mode: String(o.mode || "").trim(), du: prepa_jour_(o.du) }; })
    .filter(function (l) { return l.box && l.du && /^(vl|maguelo|arret)$/.test(l.mode) && !(l.box === "box2" && l.mode === "vl"); });
}
/* {mode, du, source} du box à la date ; sans le moteur : arret */
function prepa_mode_(box, dateIso, lignes) {
  var M = prepa_moteur_();
  if (!M) return { mode: "arret", du: "", source: "moteur absent" };
  var r = M.modeDuLot(lignes || prepa_modes_(), prepa_box_(box), dateIso || jourIsoApi_(new Date()));
  return r && r.mode ? { mode: r.mode, du: r.du || "", source: r.source || "" } : { mode: "arret", du: "", source: "defaut" };
}
/* le prochain changement de mode déjà prévu : {mode, du} ou null */
function prepa_prochain_(box, auj, lignes) {
  var actuel = prepa_mode_(box, auj, lignes).mode;
  var dates = lignes.filter(function (l) { return l.box === prepa_box_(box) && l.du > auj; }).map(function (l) { return l.du; }).sort();
  for (var i = 0; i < dates.length; i++) { var m = prepa_mode_(box, dates[i], lignes).mode; if (m !== actuel) return { mode: m, du: dates[i] }; }
  return null;
}

/* ---------- la recette ---------- */
/* Une version = ses 3 lignes (rôles ration_vl, paille, zeo), en kg bruts par vache et par jour. Active à une date : le plus grand « du » déjà
   commencé, puis le plus grand numéro. Même onglet et mêmes colonnes que la future ration de référence. */
function prepa_versions_() {
  var par = {}, out = [];
  prepa_lire_(PREPA_RECETTE_ONGLET).forEach(function (o) {
    var n = Number(o.version) || 0, role = prepa_texte_(o.role), cle = propreApi_(PREPA_ROLES_RECETTE, role), kg = prepa_nombre_(typeof o.valeur === "string" ? o.valeur.replace(/^'/, "") : o.valeur);
    if (!(n > 0) || prepa_texte_(o.code_lot) !== "PREPA") return;
    var v = par[n]; if (!v) { v = par[n] = { version: n, du: prepa_jour_(o.du), kg: {}, lignes: [] }; out.push(v); }
    v.lignes.push({ role: role, code: prepa_texte_(o.code), aliment: prepa_texte_(o.aliment) });
    if (cle && kg !== null && prepa_texte_(o.type_valeur) === "kg_brut_vache") v.kg[cle] = kg;
  });
  return out;
}
function prepa_version_(dateIso) {
  try {
    return prepa_versions_().reduce(function (a, v) { return v.du && v.du <= dateIso && (!a || v.du > a.du || (v.du === a.du && v.version > a.version)) ? v : a; }, null);
  } catch (e) { return null; }
}
/* {rationVL, paille, zeo} de la base à la date, ou null (incomplète : null, l'ancienne version ne revient pas toute seule) */
function prepa_recette_(dateIso) {
  var v = prepa_version_(dateIso), k = v && v.kg;
  return k && k.rationVL > 0 && k.paille !== undefined && k.zeo !== undefined ? { rationVL: k.rationVL, paille: k.paille, zeo: k.zeo } : null;
}
/* La recette avec la dose de ZeoBooster de Kevin : arrêté (0) reste arrêté ; une dose tapée avant la recette en cours ne compte plus. */
function prepa_recetteDuBox_(e, dateIso) {
  var r = prepa_recette_(dateIso); if (!r) return null;
  if (e.zeo === null) return r;
  var v = e.zeo > 0 ? prepa_version_(dateIso) : null, du = v ? prepa_jour_(v.du) : "";
  if (!(du && (e.zeoDepuis || e.zeoLe) < du)) r.zeo = e.zeo;
  return r;
}
/* ---------- pour la mélangeuse (Melangeuse.gs, mel_vlPrepa_) ---------- */
function prepa_kg_(x) { return Math.round(x * 10) / 10; }
function prepa_txt_(x) { return String(prepa_kg_(x)).replace(".", ","); }
function prepa_jours_(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }   // de a à b, dates AAAA-MM-JJ
function prepa_jj_(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
function prepa_vaches_(n) { return n + " vache" + (n > 1 ? "s" : ""); }
/* Le box 3 passe avant tout, même à 0 vache. manque = nombre de vaches, recette ou calcul absent (pourquoi) : 0 kg, rien de deviné.
   Box 3 en ration de Maguelo ou arrêté : 0 vache, 0 kg, aucune alerte. vieux = compté il y a une prépa entière (2 jours au moins). */
function prepa_pourPlan_(auj) {
  auj = auj || jourIsoApi_(new Date());
  var e = prepa_etat_()["3"], jours = e.jours || PREPA_JOURS;
  var x = { box: 3, mode: "arret", manque: false, pourquoi: "", vaches: 0, jours: jours, kg: 0, kgBrutVache: 0, paille: 0, zeo: 0, age: null, vieux: false, source: "", etapes: [] };
  var M = prepa_moteur_();
  if (!M) { x.manque = true; x.pourquoi = "moteur"; x.source = "box 3 : calcul de la prépa pas installé"; return x; }
  var L = prepa_modes_(), mo = prepa_mode_("box3", auj, L), pro = prepa_prochain_("box3", auj, L);
  x.mode = mo.mode; x.sansMode = mo.source === "defaut";
  if (x.mode !== "vl") {
    x.source = "box 3 : " + (x.mode === "maguelo" ? "ration de Maguelo" : x.sansMode ? "aucun mode enregistré, prépa arrêtée" : "prépa arrêtée");
    x.reprise = pro && pro.mode === "vl" ? pro.du : "";
    return x;
  }
  var c = prepa_compte_("BOX3", auj), recette = prepa_recetteDuBox_(e, auj);
  if (c.vaches > 60) c.vaches = null;
  x.source = "box 3, " + c.source;
  if (c.vaches === 0) return x;
  if (c.vaches !== null) { x.vaches = c.vaches; x.age = c.le ? Math.max(0, prepa_jours_(c.le, auj)) : null; x.vieux = x.age !== null && x.age >= Math.max(PREPA_JOURS, jours); }
  var k = null;
  if (recette && c.vaches !== null) k = M.prepaVitalac({ vaches: c.vaches, jours: jours, recette: recette });
  if (!recette) { x.manque = true; x.pourquoi = "recette"; }
  else if (c.vaches === null) { x.manque = true; x.pourquoi = "vaches"; }
  else if (!k || !k.ok) { x.manque = true; x.pourquoi = "moteur"; }
  if (x.manque) return x;
  x.kg = Math.round(k.rationKg); x.kgBrutVache = recette.rationVL; x.paille = prepa_kg_(k.pailleKg); x.zeo = prepa_kg_(k.zeoKg);
  x.etapes = ["Ajouter " + prepa_txt_(x.paille) + " kg de paille" + (x.zeo > 0 ? " et " + prepa_txt_(x.zeo) + " kg de ZeoBooster" : " (pas de ZeoBooster)"), "Mélanger, puis distribuer au box 3"];
  return x;
}
/* Complète la prépa du plan (mel_vlPrepa_) avec ce que le chauffeur lit ce jour-là :
   note = l'étape à la place de « Garder … » quand il n'y a rien à garder (jour 2, déjà faite, pas de prépa, rien de rempli) ; alerte = à dire avant de charger. */
function prepa_completer_(r, x, auj, der, derJ, base) {
  r.box = 3; r.mode = x.mode; r.manque = x.manque; r.pourquoi = x.pourquoi; r.vaches = x.vaches; r.jours = x.jours;
  r.kg = x.kg; r.kgBrutVache = prepa_kg_(x.kgBrutVache); r.kgBrutVacheExact = x.kgBrutVache; r.kgMsVache = null;
  r.paille = x.paille; r.zeo = x.zeo; r.etapes = x.etapes; r.age = x.age; r.vieux = x.vieux; r.note = ""; r.alerte = ""; r.jour = 0; r.jourSur = 0; r.aFaire = false;
  if (x.pourquoi !== "moteur" && x.mode !== "vl") { r.note = "Box 3 : " + (x.mode === "maguelo" ? "ration de Maguelo, pas de prépa." : x.sansMode ? "aucun mode enregistré, donc pas de prépa (0 kg)." : "pas de prépa (arrêtée).") + (x.reprise ? " Reprend le " + prepa_jj_(x.reprise) + "." : ""); return r; }
  var sur = Math.max(1, Math.floor(derJ)), k = der ? prepa_jours_(der, auj) + 1 : 0, tient = k >= 1 && k <= sur;
  r.jour = tient ? k : 0; r.jourSur = tient ? sur : 0; r.aFaire = !tient;   // jour 1 = celui de la prépa ; 0 = une prépa est à faire
  if (tient) r.note = "Box 3 : rien à garder, " + (k === 1 ? "la prépa d'aujourd'hui est faite" : "jour " + k + " sur " + sur + " de la prépa du " + prepa_jj_(der)) + ". Prochaine le " + prepa_jj_(r.prochaine) + ".";
  if (x.pourquoi === "recette") {
    r.alerte = "Recette de la prépa pas enregistrée : l'appli ne garde rien pour le box 3. Préviens Kevin avant de charger.";
    if (!tient) r.note = "Box 3 : recette de la prépa pas enregistrée. Appelle Kevin.";
  } else if (x.pourquoi === "vaches") {
    r.alerte = "Box 3 : nombre de vaches pas rempli. L'appli ne garde rien pour le box 3 (0 kg). Avant de charger, tape-le dans « Avant la mélangeuse » (0 si le box est vide).";
    if (!tient) r.note = "Box 3 : nombre de vaches pas rempli, 0 kg gardé. Tape-le dans « Avant la mélangeuse ».";
  } else if (x.pourquoi) {
    r.alerte = "Box 3 : la prépa n'est pas calculée (une partie de l'appli manque). L'appli ne garde rien. Préviens Kevin avant de charger.";
    if (!tient) r.note = "Box 3 : prépa pas calculée. Appelle Kevin.";
  } else if (x.vieux && !tient) r.alerte = "Box 3 : " + prepa_vaches_(x.vaches) + ", compté il y a " + x.age + " jours. Recompte avant de charger.";
  return r;
}
/* Kevin est prévenu une fois par jour, au premier plan lu : nombre pas rempli, recette ou calcul absent, ou nombre trop vieux le jour d'une prépa. Ne bloque jamais le plan. */
function prepa_prevenir_(r, auj) {
  try {
    if (!r || !r.alerte || (!r.manque && !(r.vaches > 0))) return false;
    var id = "prepa_box3_" + (r.pourquoi === "vaches" ? "vide" : r.pourquoi || "vieux") + "_" + auj, cache = CacheService.getScriptCache();
    if (cache.get(id)) return false;
    cache.put(id, "1", 21600);
    if (alertesLignesApi_().some(function (a) { return a.id === id; })) return false;   // déjà dit aujourd'hui, même si c'est lu
    alerteApi_({ niveau: "orange", pour: "kevin", texte: r.alerte, lien: "melangeuse", module: "melangeuse", id: id });
    messageApi_("Appli", "kevin", "URGENT : " + r.alerte, "melangeuse", "melangeuse", { heures: true });
    return true;
  } catch (e) { return false; }
}

/* ---------- ce que la carte montre en plus ---------- */
/* dernière prépa : Consommations_jour, lot PREPA, tournées VL seulement (un prémix donné aux box n'en est pas une) */
function prepa_derniere_(tz, auj) {
  if (typeof mel_lignes_ !== "function") return null;
  var x = null;
  mel_lignes_(MEL_CONSO, 1500).forEach(function (o) {
    var d = mel_dateStr_(o.date, tz); if (String(o.code_lot) !== "PREPA" || !/^VL/.test(String(o.tournee)) || !d || d > auj) return;
    if (!x || d > x.date) x = { date: d, jours: Number(o.jours_couverts) > 0 ? Number(o.jours_couverts) : PREPA_JOURS, kg: 0, vaches: null };
    if (d === x.date) { x.kg += Number(o.kg_brut_charge) || 0; if (x.vaches === null && Number(o.animaux) > 0) x.vaches = Number(o.animaux); }
  });
  if (x) { x.kg = Math.round(x.kg); x.jusqua = mel_isoPlus_(x.date, Math.max(1, Math.floor(x.jours))); }
  return x;
}
/* poids d'un sac de ZeoBooster (code A123), s'il est rempli dans les stocks ; sinon null : jamais deviné */
function prepa_sacZeo_() {
  try {
    var s = stocksFusionner_(stocksReglages_()).silos.filter(function (x) { return (x.codes || [x.code]).indexOf("A123") >= 0; })[0], n = s ? Number(s.poids_sac_kg) : 0;
    return n > 0 ? n : null;
  } catch (e) { return null; }
}
/* kg bruts que les vaches laitières mangent par heure (ancienne ration, marge de refus comprise) : pour « −45 min » ; inconnu = undefined */
function prepa_consoHeure_(auj) {
  try {
    var f = mel_lireFeuille_(), kg = (f.ration100 || []).reduce(function (s, a) { return s + (Number(a.kgBrut) > 0 ? Number(a.kgBrut) : 0); }, 0);
    var v = mel_vlVaches_(f, auj).v, marge = mel_num_(mel_reglage_("melangeuse.vl_marge_refus_pct", 3)) || 0, c = v * kg * (1 + marge / 100) / 24;
    return c > 0 ? c : undefined;
  } catch (e) { return undefined; }
}
/* « C'est donné » déjà noté ce jour-là, par n'importe quel téléphone : la dernière saisie, ou null */
function prepa_donneeDuJour_(auj) {
  var l = prepa_lire_(PREPA_AJOUTS_ONGLET).filter(function (o) { return prepa_box_(o.box) === "box3" && prepa_jour_(o.date) === auj; }).pop();
  return l ? { date: auj, heure: prepa_estDate_(l.heure) ? Utilities.formatDate(l.heure, tzApi_(), "HH:mm") : String(l.heure || "").replace(/^'/, "").slice(0, 5), vaches: Number(l.vaches) || 0, jours: Number(l.jours) || 0, par: String(l.auteur || "") } : null;
}
function prepa_cartes_(u) {
  var tz = tzApi_(), m = new Date(), auj = Utilities.formatDate(m, tz, "yyyy-MM-dd"), E = prepa_etat_(), F = prepa_effectifs_(), M = prepa_moteur_(), L = prepa_modes_(), der = null;
  try { der = prepa_derniere_(tz, auj); } catch (e) { der = null; }
  var carte = function (n) {
    var c = prepa_compte_("BOX" + n, auj, F), mo = prepa_mode_(n, auj, L);
    return { box: n, nom: "Box " + n, ration: "maguelo", mode: mo.mode, du: mo.du, prochain: prepa_prochain_(n, auj, L), vaches: c.vaches, vuLe: c.le, vuPar: c.par, source: c.source, main: c.main, ancien: c.ancien, horizon: c.horizon };
  };
  var b2 = carte("2"), b3 = carte("3"), e3 = E["3"], jours = e3.jours || PREPA_JOURS, recette = prepa_recetteDuBox_(e3, auj), calcul = null;
  if (M && b3.mode === "vl" && recette && b3.vaches !== null)
    calcul = M.prepaVitalac({ vaches: b3.vaches, jours: jours, recette: recette, consoHeure: prepa_consoHeure_(auj), depuis: auj + "T" + Utilities.formatDate(m, tz, "HH:mm") });
  b3.ration = b3.mode === "arret" ? "" : b3.mode;
  b3.zeo = { kg: recette ? recette.zeo : e3.zeo, depuis: e3.zeoDepuis, revoir: e3.zeoRevoir, par: e3.zeoPar };
  b3.jours = jours; b3.recette = recette; b3.calcul = calcul;
  var cartes = [b2, b3], v = prepa_compte_("BOX_VELAGE", auj, F);
  if (v.vaches !== null) cartes.push({ box: "velage", nom: "Box vêlage", ration: "", vaches: v.vaches, vuLe: v.le, vuPar: v.par, source: v.source, main: v.main, ancien: v.ancien, horizon: v.horizon });
  var D = prepa_droits_(u);
  return { date: auj, cartes: cartes, vide: b3.vaches === null, mode: b3.mode, jours: jours, recette: recette, calcul: calcul, moteur: !!M, sacZeoKg: prepa_sacZeo_(), derniere: der, donnee: prepa_donneeDuJour_(auj), droits: D };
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
/* ---------- écrire ---------- */
/* un texte qui commence comme une formule, même après un blanc ou un caractère invisible, reste un texte ; caseApi_ (Api.gs 0.6.7) couvre les autres invisibles */
function prepa_case_(v) {
  if (typeof v === "string" && /^[\s\u00a0\u200b-\u200f\u2060\ufeff]*[=+\-@]/.test(v)) return "'" + v;
  return typeof caseApi_ === "function" ? caseApi_(v) : v;
}
/* lignes ajoutées à la fin, colonne par nom ; une colonne neuve va au bout, la feuille agrandie AVANT son en-tête */
function prepa_ajouter_(nom, entetes, objets) {
  var sh = ongletApi_(nom, entetes), large = sh.getLastColumn(), ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0].map(prepa_cle_) : [];
  var manque = entetes.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    if (typeof sh.getMaxColumns === "function" && sh.getMaxColumns() < large + manque.length) sh.insertColumnsAfter(sh.getMaxColumns(), large + manque.length - sh.getMaxColumns());
    sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  var L = objets.map(function (o) { return ent.map(function (e) { return o[e] === undefined ? "" : o[e]; }); }), fin = sh.getLastRow() + L.length;
  if (typeof sh.getMaxRows === "function" && typeof sh.insertRowsAfter === "function" && sh.getMaxRows() < fin) sh.insertRowsAfter(sh.getMaxRows(), fin - sh.getMaxRows());
  sh.getRange(sh.getLastRow() + 1, 1, L.length, ent.length).setValues(L.map(function (r) { return r.map(prepa_case_); }));
}
function prepa_id_(v) {
  var s = typeof v === "string" ? v : "";
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(s)) throw new Error("Saisie incomplète : recommence.");
  return s;
}
function prepa_dejaEcrit_(onglet, id) { return prepa_lire_(onglet).some(function (o) { return String(o.id) === id; }); }

/* prepa.mode {id, box, mode, du, motif} : Kevin seul ; la date peut être à venir. */
function mod_prepa_mode_(u, p) {
  if (!u || u.role !== "kevin") throw new Error("Réservé à Kevin.");
  if (!p._ecriture) throw new Error("Saisie incomplète : recommence.");
  var id = prepa_id_(p.id), box = prepa_box_(p.box), mode = typeof p.mode === "string" ? p.mode : "";
  if (!box) throw new Error("Box inconnu : box 2 ou box 3.");
  if (!/^(vl|maguelo|arret)$/.test(mode)) throw new Error("Mode inconnu.");
  if (box === "box2" && mode === "vl") throw new Error("Le box 2 n'est jamais de la prépa : ration de Maguelo ou arrêt.");
  var du = prepa_date_(p.du, "À partir du");
  if (!du) throw new Error("Dis à partir de quelle date.");
  if (prepa_dejaEcrit_(PREPA_MODES_ONGLET, id)) return prepa_cartes_(u);
  var avant = prepa_mode_(box, du).mode, motif = String(p.motif === undefined || p.motif === null ? "" : p.motif).slice(0, 200);
  prepa_ajouter_(PREPA_MODES_ONGLET, PREPA_MODES_ENTETES, [{ id: id, saisi_le: new Date(), box: box, mode: mode, du: "'" + du, motif: motif, auteur: u.prenom }]);
  journalApi_(u, "prépa, mode du " + box.replace("box", "box "), avant + " → " + mode + " à partir du " + du);
  return prepa_cartes_(u);
}

/* prepa.recette {du, ration_vl, paille, zeo, code_paille, code_zeo, motif} : Kevin seul ; une nouvelle version de la recette (kg bruts par vache et
   par jour), à partir de « du » (peut être à venir). La même recette à la même date : rien n'est écrit. */
function mod_prepa_recette_(u, p) {
  if (!u || u.role !== "kevin") throw new Error("Réservé à Kevin.");
  if (!p._ecriture) throw new Error("Saisie incomplète : recommence.");
  var du = prepa_date_(p.du, "À partir du");
  if (!du) throw new Error("Dis à partir de quelle date.");
  var motif = String(p.motif === undefined || p.motif === null ? "" : p.motif).slice(0, 200), k = {}, m = new Date();
  var lignes = [["ration_vl", "Ration VL", "", "melangeuse"], ["paille", "Paille", p.code_paille, "hors_melangeuse"], ["zeo", "ZeoBooster", p.code_zeo, "hors_melangeuse"]].map(function (a, i) {
    var kg = prepa_nombre_(p[a[0]]), code = prepa_texte_(a[2]).toUpperCase();
    if (kg === null || kg > 40 || (i === 0 && !(kg > 0))) throw new Error(a[1] + " : des kilos par vache et par jour, entre 0 et 40.");
    if (i === 2 && kg > PREPA_ZEO_MAX) throw new Error("ZeoBooster : entre 0 et " + PREPA_ZEO_MAX + " kg par vache et par jour. Vérifie la virgule.");
    if (code && !/^(A\d{3}|P\d{2})$/.test(code)) throw new Error(a[1] + " : code inconnu.");
    k[PREPA_ROLES_RECETTE[a[0]]] = kg;
    return { saisi_le: m, du: "'" + du, code_lot: "PREPA", ordre: i + 1, code: code, aliment: a[1], type_valeur: "kg_brut_vache", valeur: kg, ou: a[3], role: a[0], motif: motif, auteur: u.prenom };
  });
  var dit = function (r) { return r ? ["rationVL", "paille", "zeo"].map(function (c) { return String(r[c]).replace(".", ","); }).join(" + ") : "aucune"; };
  var actuelle = prepa_version_(du), avant = prepa_recette_(du);
  if (!(actuelle && actuelle.du === du && avant && dit(avant) === dit(k))) {
    var n = prepa_lire_(PREPA_RECETTE_ONGLET).reduce(function (x, o) { return Math.max(x, Number(o.version) || 0); }, 0) + 1;
    lignes.forEach(function (l) { l.version = n; });
    prepa_ajouter_(PREPA_RECETTE_ONGLET, PREPA_RECETTE_ENTETES, lignes);
    journalApi_(u, "prépa, recette", "version " + n + " à partir du " + du + " : " + dit(avant) + " → " + dit(k) + " (ration + paille + ZeoBooster, kg par vache et par jour)");
  }
  var out = prepa_cartes_(u); out.recettes = prepa_versions_(); return out;
}

/* prepa.donnee {id, box, date, heure, vaches, jours, paille, zeo} : la paille et le ZeoBooster donnés, hors mélangeuse.
   paille et zeo = kg de toute la prépa. Pas envoyés : calculés avec la recette (origine « estimé »). */
function mod_prepa_donnee_(u, p) {
  if (!p._ecriture) throw new Error("Saisie incomplète : recommence.");
  var id = prepa_id_(p.id), box = prepa_box_(p.box), m = new Date(), tz = tzApi_(), auj = Utilities.formatDate(m, tz, "yyyy-MM-dd");
  if (!box) throw new Error("Box inconnu : box 3.");
  if (box === "box2") throw new Error("Le box 2 n'est pas de la prépa : ni paille de prépa, ni ZeoBooster.");
  var date = prepa_date_(p.date, "Date") || auj, heure = prepa_donne_(p.heure) ? String(p.heure) : Utilities.formatDate(m, tz, "HH:mm");
  if (date > auj) throw new Error("Date : pas une date à venir.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) throw new Error("Heure pas valable.");
  var n = prepa_nombre_(p.vaches), jours = prepa_duree_(p.jours);
  if (n === null || n % 1 !== 0 || n < 1 || n > 200) throw new Error("Nombre de vaches : un nombre entier entre 1 et 200.");
  if (jours === null) throw new Error("Durée : ½, 1, 1,5 ou 2 jours.");
  if (prepa_dejaEcrit_(PREPA_AJOUTS_ONGLET, id)) return prepa_cartes_(u);
  var M = prepa_moteur_(), recette = prepa_recetteDuBox_(prepa_etat_()["3"], date), k = M && recette ? M.prepaVitalac({ vaches: n, jours: jours, recette: recette }) : null;
  var version = prepa_version_(date), lignes = [];
  [["paille", "Paille", p.paille, "pailleKg"], ["zeo", "ZeoBooster", p.zeo, "zeoKg"]].forEach(function (a) {
    var donne = prepa_donne_(a[2]), kg = donne ? prepa_nombre_(a[2]) : k && k.ok ? prepa_kg_(k[a[3]]) : null;
    if (kg === null && !donne) throw new Error("Recette de la prépa pas enregistrée : dis les kilos de paille et de ZeoBooster.");
    if (kg === null || kg > 5000) throw new Error(a[1] + " : des kilos, entre 0 et 5000.");
    if (!(kg > 0)) return;
    var ref = ((version && version.lignes) || []).filter(function (l) { return l.role === a[0]; })[0] || {};
    lignes.push({ id: id, saisi_le: m, date: "'" + date, heure: "'" + heure, box: box, code_lot: "PREPA", code: String(ref.code || ""), aliment: String(ref.aliment || a[1]),
      kg: kg, jours: jours, vaches: n, origine: donne ? "confirmé" : "estimé", id_chargement: "", auteur: u.prenom });
  });
  if (!lignes.length) throw new Error("Rien à enregistrer.");
  prepa_ajouter_(PREPA_AJOUTS_ONGLET, PREPA_AJOUTS_ENTETES, lignes);
  journalApi_(u, "prépa donnée, box 3", lignes.map(function (l) { return l.aliment + " " + prepa_txt_(l.kg) + " kg"; }).join(", ") + " ; " + n + " vaches, " + prepa_txt_(jours) + " j, le " + date);
  return prepa_cartes_(u);
}

/* prepa.box {} → les cartes. {box: 2, 3 ou velage, vaches} : tout le monde (une ligne « main » dans Effectifs_jour). {box: 3, jours} : Kevin et le
   responsable. {box: 3, zeo (kg par vache et par jour, 0 = arrêté), depuis, revoir} : Kevin seul. */
function mod_prepa_box_(u, p) {
  if (!prepa_donne_(p.box)) return prepa_cartes_(u);
  if (!p._ecriture) throw new Error("Saisie incomplète : recommence.");   // sans _ecriture : pas de verrou ni d'anti-doublon
  var box = typeof p.box === "string" || typeof p.box === "number" ? String(p.box).trim() : "", D = prepa_droits_(u), lot = box === "velage" ? "BOX_VELAGE" : "BOX" + box;
  if (box !== "2" && box !== "3" && box !== "velage") throw new Error("Box inconnu : box 2, box 3 ou box vêlage.");
  var aZeo = prepa_donne_(p.zeo) || prepa_donne_(p.depuis) || prepa_donne_(p.revoir), aVaches = prepa_donne_(p.vaches), aJours = prepa_donne_(p.jours);
  if (aZeo && !D.zeo) throw new Error("Seul Kevin change le ZeoBooster.");
  if (aJours && !D.jours) throw new Error("Seuls Kevin et le responsable changent la durée.");
  if (!aZeo && !aVaches && !aJours) throw new Error("Rien à enregistrer.");
  if (aZeo && box !== "3") throw new Error("Pas de ZeoBooster au box 2 ni au box vêlage : seul le box 3 est de la prépa.");
  if (aJours && box !== "3") throw new Error("Seul le box 3 est de la prépa.");
  var m = new Date(), quand = prepa_quand_(p, m), jour = jourIsoApi_(quand), auj = jourIsoApi_(m), avant = prepa_etat_()["3"], n = "", z = "", depuis = "", revoir = "", jours = "", dit = [];
  if (aVaches || aZeo) {
    var compte = prepa_compte_(lot, auj);
    if (aVaches) {
      n = prepa_nombre_(p.vaches);
      if (n === null || n % 1 !== 0 || n > 200) throw new Error("Nombre de vaches : un nombre entier entre 0 et 200.");
      dit.push(n + " vaches (avant : " + (compte.vaches === null ? "rien" : compte.vaches + ", " + compte.source) + ")");
    } else if (compte.vaches === null) throw new Error("Dis d'abord combien de vaches il y a au box 3.");
  }
  if (aJours) {
    jours = prepa_duree_(p.jours);
    if (jours === null) throw new Error("Durée : ½, 1, 1,5 ou 2 jours.");
    dit.push("durée " + prepa_txt_(jours) + " j (avant : " + prepa_txt_(avant.jours || PREPA_JOURS) + " j)");
  }
  if (aZeo) {
    z = prepa_nombre_(p.zeo);
    if (z === null || z > PREPA_ZEO_MAX) throw new Error("ZeoBooster : entre 0 et " + PREPA_ZEO_MAX + " kg par vache et par jour. Vérifie la virgule.");
    depuis = prepa_date_(p.depuis, "Depuis le") || jour; revoir = prepa_date_(p.revoir, "À revoir le");
    if (depuis > auj) throw new Error("Depuis le : pas une date à venir.");
    if (revoir && z > 0) throw new Error("« À revoir le » sert quand le ZeoBooster est arrêté.");
    if (revoir && revoir < depuis) throw new Error("À revoir le : après la date d'arrêt.");
    dit.push("ZeoBooster " + (z > 0 ? prepa_txt_(z) + " kg" : "arrêté" + (revoir ? ", à revoir le " + revoir : "")) + " (avant : " + (avant.zeo === null ? "la recette" : prepa_txt_(avant.zeo) + " kg") + ")");
  }
  if (aVaches) prepa_ajouter_(PREPA_EFFECTIFS_ONGLET, PREPA_EFFECTIFS_ENTETES, [{ date: "'" + jour, code_lot: lot, effectif: n, source: "main", saisi_le: quand, auteur: u.prenom, id: String(p._id || "").slice(0, 60) }]);
  if (aJours || aZeo) prepa_ajouter_(PREPA_ONGLET, PREPA_ENTETES, [{ horodatage: m, saisi_le: quand, prenom: u.prenom, box: box, zeo_kg_vache: z, zeo_depuis: depuis ? "'" + depuis : "", zeo_revoir: revoir ? "'" + revoir : "", jours: jours }]);
  journalApi_(u, "prépa, box " + box.replace("velage", "vêlage"), dit.join(" ; "));
  return prepa_cartes_(u);
}
