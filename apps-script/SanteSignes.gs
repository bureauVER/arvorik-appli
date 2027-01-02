/* =====================================================================
   Santé 2 (25/12/2026) – signes, deux niveaux, blocs, apprentissage du robot, liste périmée.
   À coller comme fichier « SanteSignes » dans le script de la BASE, avec SanteAttention.gs, SanteRegles.gs,
   SantePrelevements.gs et SanteRetours.gs. Rien à lancer à la main. Contrat : docs/sante2_alertes.md.

   - une cause expliquée n'enlève que SON motif ; un signe grave n'est jamais neutralisé (une seule exception :
     pendant une mammite soignée, ses cellules et son quartier) ;
   - deux niveaux : « à examiner » (2 signes, ou 1 signe grave) et « à surveiller » (aucune question) ;
   - vache qui apprend le robot : « à pousser » ;
   - liste trop vieille ou export manquant : plus de question automatique ni de message.
   Aucun traitement, aucune dose, aucun produit ici.
   ===================================================================== */
var SIGNES_REGLAGES = [
  { cle: "sante.signes.lait_pct", defaut: 85, titre: "Signe : lait des 24 h à ce % de sa normale ou moins" },
  { cle: "sante.signes.rumination_pct", defaut: 70, titre: "Signe : rumination à ce % de sa normale ou moins" },
  { cle: "sante.signes.ingestion_pct", defaut: 80, titre: "Signe : ingestion à ce % de sa normale ou moins" },
  { cle: "sante.signes.temp_lait_c", defaut: 1, titre: "Signe : T° du lait au moins ce nombre de °C au-dessus de sa normale" },
  { cle: "sante.signes.temp_lait_grave_c", defaut: 40, titre: "Signe grave : T° du lait à ce chiffre ou plus (°C)" },
  { cle: "sante.signes.horizon_grave", defaut: 80, titre: "Signe grave : niveau d'attention Horizon à ce chiffre ou plus" },
  { cle: "sante.signes.cellules_milliers", defaut: 1000, titre: "Signe grave : cellules au-dessus de ce nombre (en milliers) ; sans autre signe : prélever et attendre" },
  { cle: "sante.signes.revoir_baisse_pct", defaut: 20, titre: "À revoir : baisse d'au moins ce % (2 signes parmi rumination, ingestion, lait, contre les 4 jours d'avant)" },
  { cle: "sante.signes.traitee_j", defaut: 21, titre: "Vache « en traitement » : soin commencé depuis ce nombre de jours au plus" },
  { cle: "sante.signes.apprentissage_jours", defaut: 3, titre: "Apprentissage du robot fini : nombre de jours de suite" },
  { cle: "sante.signes.apprentissage_traites", defaut: 2, titre: "Apprentissage du robot fini : traites par jour hors des heures de pousse" },
  { cle: "sante.signes.heures_pousse", defaut: "05:30-08:00 ; 15:00-17:30", titre: "Heures de pousse (affichage ; le calcul est fait par le PC des robots)" },
  { cle: "sante.signes.fraiche_ingestion_pct", defaut: 80, titre: "Fraîche : signe si ingestion à ce % des fraîches saines ou moins (proposition à valider par Kevin)" },
  { cle: "sante.signes.fraiche_temp_lait_c", defaut: 39.5, titre: "Fraîche : signe si T° du lait à ce chiffre ou plus (proposition à valider par Kevin)" },
  { cle: "sante.signes.fraiche_inactivite", defaut: "oui", titre: "Fraîche : « inactivité aiguë » compte comme un signe, oui ou non (proposition à valider par Kevin)" },
  { cle: "sante.signes.retard_plus_h", defaut: 12, titre: "Après une note : un retard déjà connu revient s'il dépasse de ce nombre d'heures (proposition à valider par Kevin)" },
  { cle: "sante.signes.aggrave_ingestion_pct", defaut: 50, titre: "Signe grave, et retour après note : ingestion sous ce % de sa normale, ou des fraîches saines (proposition à valider par Kevin)" },
  { cle: "sante.signes.aggrave_fraiche_pct", defaut: 50, titre: "Signe grave, et retour après note, fraîche : rumination (ou ingestion, sans le % des fraîches) sous ce % de sa moyenne depuis le vêlage (proposition à valider par Kevin)" },
  { cle: "sante.signes.apres_soin_j", defaut: 3, titre: "Vache « en traitement » jusqu'à ce nombre de jours après la fin du soin (proposition à valider par Kevin)" },
  { cle: "sante.signes.sans_traite_h", defaut: 24, titre: "Au-delà de ce nombre d'heures sans traite : jamais replié ni « à surveiller » (proposition à valider par Kevin)" },
  { cle: "sante.signes.soin_sans_fin_j", defaut: 7, titre: "Soin sans date de fin (appli ou PC) : il est compté fini ce nombre de jours après son début (proposition à valider par Kevin)" },
  { cle: "sante.signes.note_robot_j", defaut: 21, titre: "Note « elle apprend le robot » sans règle de groupe : elle vaut ce nombre de jours (proposition à valider par Kevin)" },
  { cle: "sante.signes.mieux_pct", defaut: 5, titre: "Mammite en soin qui va mieux : lait, rumination ou ingestion en hausse d'au moins ce % sur les 4 jours d'avant, aucun en baisse du double (proposition à valider par Kevin)" },
  { cle: "sante.signes.groupes_pousses", defaut: "Traites matin/soir ; Traite bloqué", titre: "Groupes du robot où un retard est normal (proposition à valider par Kevin)" },
  { cle: "sante.signes.apprentissage_signaler_j", defaut: 30, titre: "Apprentissage : le signaler après ce nombre de jours (proposition à valider par Kevin)" },
  { cle: "sante.signes.prelevement_j", defaut: 30, titre: "Cellules : ne pas redemander de prélever pendant ce nombre de jours (proposition à valider par Kevin)" },
  { cle: "sante.regles.duree_j", defaut: 21, titre: "Règle de groupe : durée en jours (proposition à valider par Kevin)" },
  { cle: "sante.liste.perimee_h", defaut: 26, titre: "Liste santé trop vieille après ce nombre d'heures (proposition à valider par Kevin)" },
  { cle: "sante.liste.exports_obligatoires", defaut: "attentions_sante ; qualite_traite ; activite", titre: "Exports sans lesquels la liste est incomplète (proposition à valider par Kevin)" }
];
var SIGNES_BLOCS = { a_examiner: 0, a_prelever: 1, en_traitement: 2, a_pousser: 3, a_surveiller: 4 };
var SIGNES_EXPORTS = ["attentions_sante", "qualite_traite", "activite", "dernieres_traites", "cellules", "lots"];
/* clé courte : « sante.signes.x » → x ; « sante.regles.duree_j » → regles_duree_j ; « sante.liste.x » → liste_x */
function santeSignesReglages_() {
  var o = {};
  SIGNES_REGLAGES.forEach(function (r) {
    var c = r.cle.replace(/^sante\.signes\./, "").replace(/^sante\./, "").replace(/\./g, "_"), v = r.defaut;
    try { if (typeof reglageApi_ === "function") v = reglageApi_(r.cle, r.defaut); } catch (e) { v = r.defaut; }
    o[c] = v;
  });
  return o;
}
function santeSignesMaintenant_() { return new Date(); }
function santeSignesListe_(x) { return String(x || "").split(/\s*;\s*/).map(santeAttentionBas_).filter(String); }
function santeSignesJour_(x) { var m = /^(\d{4}-\d{2}-\d{2})/.exec(String(x === null || x === undefined ? "" : x)); return m ? m[1] : ""; }
function santeSignesPlus_(jour, n) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour); if (!m) return "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)).toISOString().slice(0, 10);
}
function santeSignesEcart_(a, b) {   // b − a en jours
  var x = Date.parse(a + "T00:00:00Z"), y = Date.parse(b + "T00:00:00Z");
  return isNaN(x) || isNaN(y) ? null : Math.round((y - x) / 864e5);
}
function santeSignesJjMm_(jour) { var m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(jour || "")); return m ? m[2] + "/" + m[1] : ""; }

/* ---------- 1. champs neufs du fichier du PC, recopiés et bornés (contrat 2.1) ---------- */
function santeSignesV6_(o) {
  var out = {};
  if (!o || typeof o !== "object") return out;
  var t = function (v, m) { return v === null || v === undefined || v === "" || typeof v === "object" ? null : String(v).slice(0, m); };
  var has = function (k) { return Object.prototype.hasOwnProperty.call(o, k); };
  [["derniere_traite", 25], ["origine", 20], ["date_arrivee", 10], ["groupe_robot", 40], ["apprentissage_debut", 10], ["apprentissage_fini_le", 10], ["aimant_le", 10]].forEach(function (c) { if (has(c[0])) out[c[0]] = t(o[c[0]], c[1]); });
  ["heures_sans_robot", "cellules_max_48h", "ingestion_pct_fraiches"].forEach(function (k) { if (has(k)) out[k] = santeAttentionNb_(o[k]); });
  if (has("apprend_robot")) out.apprend_robot = o.apprend_robot === true ? true : o.apprend_robot === false ? false : null;
  if (Object.prototype.toString.call(o.traites_3j) === "[object Array]") out.traites_3j = o.traites_3j.slice(-3).map(function (x) {
    x = x || {};
    return { jour: santeSignesJour_(x.jour), traites: santeAttentionNb_(x.traites), hors_pousse: santeAttentionNb_(x.hors_pousse), refus_hors_pousse: santeAttentionNb_(x.refus_hors_pousse) };
  });
  return out;
}
/* appelé par santeAttentionCalculer_ (liste gardée en cache) : champs neufs, exports, vaches « à pousser » hors liste */
function santeSignesRecopier_(out, L) {
  if (!out || !L) return out;
  var noms = function (l) { return (Array.isArray(l) ? l : []).slice(0, 10).map(function (x) { return String(x).slice(0, 30); }).filter(String); };
  if (Array.isArray(L.exports_manquants)) out.exports_manquants = noms(L.exports_manquants);
  if (Array.isArray(L.exports)) out.exports = L.exports.slice(0, 10).map(function (x) { x = x || {}; return { nom: String(x.nom || "").slice(0, 30), ok: x.ok === true ? true : x.ok === false ? false : null, date_heure: String(x.date_heure || "").slice(0, 25) }; });
  var brut = {};
  (L.vaches || []).forEach(function (x) { if (x) brut[santeAttentionCle_(x.numero)] = x; });
  var ajouter = function (v, b) {
    var s007 = santeAttentionNb_(b && b.valeurs && b.valeurs.S007);   // dernier comptage lu par le PC (sert si v6 n'a pas de chiffre)
    if (s007 !== null) v.cellules_s007 = santeSignesMilliersLus_(s007);
    var n = santeSignesV6_(b && b.v6);
    if (Object.keys(n).length) { v.v6 = v.v6 || {}; for (var k in n) v.v6[k] = n[k]; }
    ["cellules", "cellules_max_48h"].forEach(function (c) { if (v.v6 && santeAttentionNb_(v.v6[c]) !== null) v.v6[c] = santeSignesMilliersLus_(santeAttentionNb_(v.v6[c])); });
  };
  (out.vaches || []).forEach(function (v) { ajouter(v, brut[santeAttentionCle_(v.numero)]); });
  /* APPLI-18 : le suivi par Horizon a besoin de ces champs du PC (Api.gs ne passe que les mesures) */
  try {
    var bs = {}; (L.suivi || []).forEach(function (x) { if (x) bs[santeAttentionCle_(x.numero)] = x; });
    (out.suivi || []).forEach(function (s) {
      var x = bs[santeAttentionCle_(s.numero)]; if (!x) return;
      s.categorie = String(x.categorie || "").slice(0, 40);
      s.nom = typeof santePrediagNom_ === "function" ? santePrediagNom_(x.nom).nom : String(x.nom || "");
      s.jours = x.jours_lactation === undefined ? null : x.jours_lactation;
      s.criteres = (Array.isArray(x.criteres) ? x.criteres : []).slice(0, 8);
      var t = x.traitement || {};
      s.traitement = t.maladie || t.debut ? { maladie: String(t.maladie || "").slice(0, 80), debut: String(t.debut || "").slice(0, 16), fin: String(t.fin || "").slice(0, 16) } : null;
      var v6 = typeof santeV6Api_ === "function" ? santeV6Api_(x.v6) : null, n = santeSignesV6_(x.v6);
      if (Object.keys(n).length) { v6 = v6 || {}; for (var k in n) v6[k] = n[k]; }
      s.v6 = v6;
    });
  } catch (e) { /* suivi servi comme avant */ }
  if (Array.isArray(L.a_pousser)) {
    var deja = {}, R = santeAttentionReglages_(); (out.vaches || []).forEach(function (v) { deja[santeAttentionCle_(v.numero)] = 1; });
    out.a_pousser = L.a_pousser.slice(0, 60).filter(function (x) { return x && x.numero && !deja[santeAttentionCle_(x.numero)]; }).map(function (x) {
      var t = x.traitement || {};   // même forme qu'une vache de la liste (santeApi_) : ses mesures comptent
      var v = { numero: x.numero, nom: x.nom || "", lactation: x.lactation, jours: x.jours_lactation, robot: x.robot || "", niveau: x.niveau_attention || 0, changement: "",
        criteres: x.criteres || [], pourquoi: (x.pourquoi || []).slice(0, 6), reproduction: (x.reproduction || {}).etat || "", categorie: x.categorie || "", suspicions: [],
        mesures: typeof santeMesuresApi_ === "function" ? santeMesuresApi_(x.mesures) : x.mesures || null,
        normale: typeof santeNormaleApi_ === "function" ? santeNormaleApi_(x.normale) : x.normale || null,
        traitement: t.maladie || t.debut ? { maladie: String(t.maladie || "").slice(0, 80), debut: String(t.debut || "").slice(0, 16), fin: String(t.fin || "").slice(0, 16),
          quartiers: (Array.isArray(t.quartiers) ? t.quartiers : []).slice(0, 4) } : null,
        courbes: "", vueMatin: false, revoir: null, v6: typeof santeV6Api_ === "function" ? santeV6Api_(x.v6) : null };
      ajouter(v, x);
      santeAttentionLaitPrudent_(v, x);
      try { v.attention = santeAttentionCalcul_(v, x, R, out.genere); } catch (e) { v.attention = santeAttentionSecours_(); }
      return v;
    });
  }
  return out;
}

/* ---------- 2. liste périmée (A7) : calculée à chaque appel, hors cache ---------- */
function santeSignesPerime_(L, R) {
  R = R || santeSignesReglages_();
  var g = santeAttentionDate_(L && L.genere), seuil = Number(R.liste_perimee_h) || 26;
  var age = g ? santeAttentionArrondi_((santeSignesMaintenant_().getTime() - g.getTime()) / 3600000, 1) : null;
  var manquants = ((L && L.exports_manquants) || []).slice(), obli = santeSignesListe_(R.liste_exports_obligatoires);
  ((L && L.exports) || []).forEach(function (x) { if (x && x.ok === false && x.nom && manquants.indexOf(x.nom) < 0) manquants.push(x.nom); });
  var bloquants = manquants.filter(function (x) { return obli.indexOf(santeAttentionBas_(x)) >= 0; });
  var vieille = age === null || age > seuil, oui = vieille || bloquants.length > 0, txt = [];
  if (age === null) txt.push("Liste sans date lisible.");
  else if (vieille) txt.push("Liste trop vieille (" + Math.round(age) + " h).");
  if (manquants.length) txt.push((bloquants.length ? "Liste incomplète, il manque : " : "Il manque : ") + manquants.join(", ") + ".");
  if (oui) txt.push("Pas de question automatique : diagnostic à la main possible.");
  return { oui: oui, age_h: age, seuil_h: seuil, exports_manquants: manquants.slice(), texte: txt.join(" ") };
}
/* les heures de traite ne s'affichent pas si la liste est périmée ou sans l'export des dernières traites */
function santeSignesHeuresCachees_(perime) { return !!(perime && (perime.oui || perime.exports_manquants.indexOf("dernieres_traites") >= 0)); }

/* ---------- 3. les signes d'une vache (pur) ---------- */
var SIGNES_MOTIFS = { retard_robot: "retard_robot", lait: "lait", rumination: "rumination", ingestion: "ingestion", ingestion_fraiche: "ingestion",
  ingestion_50: "ingestion", rumination_50: "rumination", perf_fraiche: "perf_fraiche", inactivite_fraiche: "inactivite_fraiche", quartier: "quartier", cellules: "cellules", cellules_1m: "cellules_1m", mammite_conductivite: "mammite_conductivite" };
function santeSignesPct_(x, n) { return x !== null && n !== null && n > 0 ? santeAttentionArrondi_(x / n * 100) : null; }
function santeSignesLaitInconnu_(a) { return a && a.retard_h !== null && a.retard_h !== undefined && a.retard_h > 24; }
/* la liste compte en milliers ; au-dessus de 30 000 (30 millions : impossible), le chiffre a été écrit en unités */
var SIGNES_CELLULES_UNITES = 30000;
function santeSignesMilliersLus_(c) { return c !== null && c > SIGNES_CELLULES_UNITES ? Math.round(c / 1000) : c; }
function santeSignesCellules_(v) {
  var c = santeAttentionNb_(v.v6 && v.v6.cellules_max_48h);
  if (c === null) c = santeAttentionNb_(v.v6 && v.v6.cellules);
  if (c === null) c = santeAttentionNb_(v.cellules_s007);
  return santeSignesMilliersLus_(c);
}
function santeSignesAlerteQuartier_(v) {
  var q = (v.v6 && v.v6.quartiers) || {};
  return Object.keys(ATTENTION_QUARTIERS).some(function (k) { var x = q[k] && q[k].alerte; return x === true || (typeof x === "string" && x !== "" && !/^(non|faux|false|0)$/i.test(x)); });
}
/* a = bloc attention (retard_h, fraiche) ; o = {R: réglages signes, RA: réglages attention, couchee: texte ou "", genere, apprend} */
function santeSignesCalculer_(v, a, o) {
  var R = o.R, RA = o.RA, out = [], nb = santeAttentionNb_;
  var d = ((v.mesures || {}).dernieres_24h) || {}, no = v.normale || {}, fraiche = !!a.fraiche;
  var h = a.retard_h === undefined ? null : a.retard_h, retard = h !== null && h >= RA.retard_robot_h, inconnu = santeSignesLaitInconnu_(a);
  var moy4 = function (k) { return santeSignesMoyenne_(santeSignesSerie_(v, k, o.genere).slice(-4)); };
  /* la référence : sa normale ; sans normale (vache pas fraîche), la moyenne des 4 jours d'avant.
     Apprentissage du robot : le lait est comparé à ses 4 derniers jours, qui contiennent déjà ses retards. */
  var ref = function (k) {
    var n = nb(no[k]), m = k === "lait" && o.apprend ? moy4(k) : null;
    if (m !== null) return { n: m, de: "sa moyenne des 4 jours" };
    if (n !== null || fraiche) return { n: n, de: "sa normale" };
    return { n: moy4(k), de: "sa moyenne des 4 jours" };
  };
  var rl = ref("lait"), rr = ref("rumination"), ri = ref("ingestion"), explL = retard && !o.apprend;   // le retard n'explique pas le lait d'une apprentie
  var pl = inconnu ? null : santeSignesPct_(nb(d.lait), rl.n), pr = santeSignesPct_(nb(d.rumination), rr.n), pi = santeSignesPct_(nb(d.ingestion), ri.n);
  var t = nb(d.temp_lait_max), nt = fraiche ? nb(no.temp_lait_max) : ref("temp_lait_max").n, dt = t !== null && nt !== null ? santeAttentionArrondi_(t - nt, 2) : null;
  var crit = (v.criteres || []).map(santeAttentionBas_), alertes = crit.concat(((v.v6 && v.v6.alertes_robot) || []).map(santeAttentionBas_));
  var a1 = function (re) { return alertes.some(function (x) { return re.test(x); }); };
  var aj = function (code, txt, grave) { out.push({ code: code, txt: txt, grave: !!grave, neutralise: null }); };
  var aLait = function () {
    if (pl !== null && pl <= R.lait_pct) aj("lait", "lait à " + Math.round(pl) + " % de " + rl.de);
    if (pl !== null && !explL && pl <= RA.grave_lait_pct) aj("lait_50", "lait à " + Math.round(pl) + " % de " + rl.de, true);
  };
  if (!fraiche) {
    aLait();
    if (pr !== null && pr <= R.rumination_pct) aj("rumination", "rumination à " + Math.round(pr) + " % de " + rr.de);
    if (pi !== null && pi <= R.ingestion_pct) aj("ingestion", "ingestion à " + Math.round(pi) + " % de " + ri.de);
    if (pr !== null && pr <= RA.grave_rumination_pct) aj("rumination_65", "rumination effondrée (" + Math.round(pr) + " % de " + rr.de + ")", true);
    if (pi !== null && pi < R.aggrave_ingestion_pct) aj("ingestion_50", "ingestion effondrée (" + Math.round(pi) + " % de " + ri.de + ")", true);
  } else {
    var ing = nb(v.v6 && v.v6.ingestion_pct_fraiches); if (ing === null) ing = a.fraiche.ingestion_pct;
    if (ing !== null && ing !== undefined && ing <= R.fraiche_ingestion_pct) aj("ingestion_fraiche", "ingestion à " + Math.round(ing) + " % des fraîches saines");
    if (ing !== null && ing !== undefined && ing < R.aggrave_ingestion_pct) aj("ingestion_50", "ingestion effondrée (" + Math.round(ing) + " % des fraîches saines)", true);
    /* la fraîche comparée à elle-même depuis le vêlage (au moins 2 jours) */
    var depuis = function (k) { var m = moy4(k), c = nb(d[k]); return m > 0 && c !== null ? santeAttentionArrondi_(c / m * 100) : null; };
    var sr = depuis("rumination"), si = ing === null || ing === undefined ? depuis("ingestion") : null;
    if (sr !== null && sr < R.aggrave_fraiche_pct) aj("rumination_50", "rumination effondrée (" + Math.round(sr) + " % de sa moyenne depuis le vêlage)", true);
    if (si !== null && si < R.aggrave_fraiche_pct) aj("ingestion_50", "ingestion effondrée (" + Math.round(si) + " % de sa moyenne depuis le vêlage)", true);
    /* 0 d'ingestion ET 0 de rumination : grave sans comparaison, même sans le % du PC ni historique */
    if (nb(d.ingestion) === 0 && nb(d.rumination) === 0 && !out.some(function (s) { return s.code === "ingestion_50"; })) aj("ingestion_50", "ingestion et rumination à 0", true);
    if (o.apprend) { rl = { n: moy4("lait"), de: "sa moyenne depuis le vêlage" }; pl = inconnu ? null : santeSignesPct_(nb(d.lait), rl.n); explL = false; aLait(); }
    if (t !== null && t >= R.fraiche_temp_lait_c) aj("temp_lait_fraiche", "T° du lait " + santeAttentionFr_(t) + " °C");
    if (/^(oui|true|vrai|1)$/i.test(String(R.fraiche_inactivite)) && a1(/inactivite aigue/)) aj("inactivite_fraiche", "inactivité aiguë");
  }
  if (dt !== null && dt >= R.temp_lait_c) {
    aj("temp_lait", "T° du lait +" + santeAttentionFr_(dt) + " °C");
    if (!fraiche) aj("temp_lait_1", "T° du lait +" + santeAttentionFr_(dt) + " °C", true);
  }
  if (t !== null && t >= R.temp_lait_grave_c) aj("temp_lait_40", "T° du lait " + santeAttentionFr_(t) + " °C", true);
  var mam = a1(/mammite/), cond = a1(/conductivit/);
  if (santeSignesAlerteQuartier_(v) || mam || cond || a1(/couleur/)) aj("quartier", "alerte sur un quartier");
  if (mam && cond) aj("mammite_conductivite", "alertes « Mammite » et « Conductivité » du robot ensemble", true);
  if (crit.some(function (x) { return /cellules/.test(x); })) aj("cellules", "alerte cellules");
  var cel = santeSignesCellules_(v);
  if (cel !== null && cel > R.cellules_milliers) aj("cellules_1m", santeSignesMilliers_(cel) + " cellules", true);
  if (retard) aj("retard_robot", o.sansHeures ? "pas traite à l'heure" : "pas traite depuis " + Math.round(h) + " h");
  if (crit.some(function (x) { return /performance fraiche/.test(x); })) aj("perf_fraiche", "performance fraîche vêlée en baisse");
  if ((nb(v.niveau) || 0) >= R.horizon_grave) aj("horizon_80", "attention Horizon " + nb(v.niveau), true);
  if (o.couchee) aj("couchee", o.couchee, true);
  return out;
}
function santeSignesMilliers_(c) { return String(Math.round(c * 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }

/* ---------- 4. apprentissage du robot (A5) ---------- */
/* jours de suite (en finissant par le dernier) avec assez de traites hors des heures de pousse */
function santeSignesJoursOk_(l, R) {
  var n = 0, avant = "";
  for (var i = (l || []).length - 1; i >= 0; i--) {
    var x = l[i] || {};
    if (!x.jour || (avant && santeSignesEcart_(x.jour, avant) !== 1) || !(x.hors_pousse >= R.apprentissage_traites)) break;
    n++; avant = x.jour;
  }
  return n;
}
/* null = elle n'apprend pas (ou on ne sait pas) ; sinon {source: "liste"|"regle", jours_ok, depuis_j, regle} */
function santeSignesApprentissage_(v, R, regles, jour) {
  var x = v.v6 || {};
  var ok = santeSignesJoursOk_(x.traites_3j, R);
  if (x.apprentissage_fini_le || ok >= R.apprentissage_jours || x.apprend_robot === false) return null;
  var r = (regles || []).filter(function (g) { return g.critere === "apprentissage" && santeRegleConcerne_(g, v, null, jour); })[0];
  if (x.apprend_robot !== true && !r) return null;
  var depuis = x.apprentissage_debut ? santeSignesEcart_(santeSignesJour_(x.apprentissage_debut), jour) : null;
  return { source: x.apprend_robot === true ? "liste" : "regle", jours_ok: ok, depuis_j: depuis, regle: r || null };
}

/* ---------- 5. traitement en cours (≤ 21 j) : traitement de la liste, sinon soin noté dans l'appli ---------- */
var SIGNES_PAS_UN_SOIN = /vaccin|tarissement|cyclie|fertil|kyste|aimant|ovar|repro|parage|insemin|prophylaxie/;
function santeSignesSoins_() {
  var c = CacheService.getScriptCache(), s = c.get("sante_signes_soins");
  if (s) { try { return JSON.parse(s); } catch (e) { /* relu */ } }
  var out = {};
  try {
    if (typeof santeSoinsLire_ === "function") santeSoinsLire_(600).forEach(function (o) {
      if (/annul|arrêté|arrete/i.test(String(o.statut || "")) || !(o.produit_donne || o.v6)) return;
      var k = santeAttentionCle_(o.animal);
      (out[k] = out[k] || []).push({ debut: santeSignesJour_(o.date), maladie: String(o.probleme_nom || o.probleme || "").slice(0, 80), fin: santeSignesJour_(o.fin) });
    });
  } catch (e) { /* pas de soins lus */ }
  try { c.put("sante_signes_soins", JSON.stringify(out), 120); } catch (e) { /* rien */ }
  return out;
}
/* « en traitement » : pendant le soin et jusqu'à apres_soin_j jours après sa fin (fin écrite par le PC). Sans date de fin :
   en cours. Rend null, ou {maladie, debut, mammite}, ou {fini: jour de fin} quand le seul soin récent est fini depuis plus. */
function santeSignesTraitement_(v, soins, R, jour) {
  var l = [].concat((soins || {})[santeAttentionCle_(v.numero)] || []);
  if (v.traitement) l.push(v.traitement);
  l = l.filter(function (t) {
    var m = santeAttentionBas_(t.maladie), e = santeSignesEcart_(santeSignesJour_(t.debut), jour);
    return !SIGNES_PAS_UN_SOIN.test(m) && e !== null && e >= -1 && e <= R.traitee_j;
  });
  var apres = function (f) { return !!f && jour > santeSignesPlus_(f, Number(R.apres_soin_j)); };
  /* un soin sans date de fin (appli ou PC) est compté fini quelques jours après son début (fin « supposée », jamais écrite) */
  var supposee = function (t) { return !santeSignesJour_(t.fin) ? santeSignesPlus_(santeSignesJour_(t.debut), Number(R.soin_sans_fin_j)) : ""; };
  var passe = function (t) { return apres(santeSignesJour_(t.fin) || supposee(t)); };
  var finis = l.filter(function (t) { return apres(santeSignesJour_(t.fin)); }).map(function (t) { return santeSignesJour_(t.fin); }).sort(), fini = finis[finis.length - 1] || "";
  var sansFin = l.filter(function (t) { return !santeSignesJour_(t.fin) && passe(t); }).map(function (t) { return santeSignesJour_(t.debut); }).sort();
  /* un soin sans date de fin, commencé avant la fin connue, est le même soin : il est fini aussi */
  l = l.filter(function (t) { return !passe(t) && (!!santeSignesJour_(t.fin) || !fini || santeSignesJour_(t.debut) > fini); });
  if (!l.length) {
    var dernier = sansFin[sansFin.length - 1] || "";
    return dernier && dernier > fini ? { fini: "", sans_fin: dernier } : fini ? { fini: fini } : null;
  }
  var mam = l.filter(function (t) { return /mammite/.test(santeAttentionBas_(t.maladie)); });
  var x = (mam.length ? mam : l)[0];
  var quartiers = [];
  mam.forEach(function (t) { (Array.isArray(t.quartiers) ? t.quartiers : []).forEach(function (k) { quartiers.push(String(k).toUpperCase()); }); });
  return { maladie: x.maladie || "", debut: santeSignesJour_(x.debut), mammite: mam.length > 0, quartiers: quartiers };
}

/* ---------- 6. ce qui est expliqué (A1) puis les signes marqués ---------- */
/* o = {R, RA, regles, soins, couchee, perime, genere} → {signes, motifs, apprend, traitement, jour} */
function santeSignesExpliquer_(v, a, o) {
  var R = o.R, RA = o.RA, jour = santeSignesJour_(o.genere) || santeSignesMaintenant_().toISOString().slice(0, 10);
  var motifs = {}, poser = function (m, par, texte, id) { if (!motifs[m]) motifs[m] = { par: par, texte: texte, id: id || "" }; };
  var appr = santeSignesApprentissage_(v, R, o.regles, jour);
  if (appr) poser("retard_robot", "apprentissage", "elle apprend le robot", appr.regle ? appr.regle.id : "");
  var groupe = v.v6 && v.v6.groupe_robot;
  if (groupe && santeSignesListe_(R.groupes_pousses).indexOf(santeAttentionBas_(groupe)) >= 0) poser("retard_robot", "groupe_robot", "groupe « " + groupe + " »");
  (o.regles || []).forEach(function (r) {
    /* le texte de la note n'est pas réécrit ici : il est déjà montré avec la note */
    if (santeRegleConcerne_(r, v, appr, jour)) r.motifs.forEach(function (m) { poser(m, "regle", "règle de groupe en cours", r.id); });
  });
  var h = a.retard_h === undefined ? null : a.retard_h;
  /* elle apprend (liste, règle ou note) : son lait est toujours comparé à ses 4 jours, le retard ne l'explique pas */
  var apprLait = !!appr || !!o.note_apprend;
  if (h !== null && h >= RA.retard_robot_h && !apprLait) poser("lait", "retard", "la chute de lait vient du retard au robot");
  var soin = santeSignesTraitement_(v, o.soins, R, jour), tr = soin && !soin.fini && !soin.sans_fin ? soin : null;
  /* « Mammite » + « Conductivité » ensemble : jamais neutralisé (le PC n'écrit pas quel quartier est soigné) */
  if (tr && tr.mammite) ["quartier", "cellules", "cellules_1m"].forEach(function (m) { poser(m, "traitement", "mammite en traitement"); });
  var signes = santeSignesCalculer_(v, a, { R: R, RA: RA, couchee: o.couchee, genere: o.genere, apprend: apprLait, sansHeures: santeSignesHeuresCachees_(o.perime) });
  signes.forEach(function (s) {
    var e = motifs[SIGNES_MOTIFS[s.code]];
    /* un signe grave n'est neutralisé que par le traitement d'une mammite (ses cellules, son quartier) */
    if (e && (!s.grave || e.par === "traitement")) s.neutralise = e;
  });
  return { signes: signes, motifs: motifs, apprend: appr, note_apprend: !!o.note_apprend, traitement: tr, soin_fini: !tr && soin ? soin.fini : "", soin_sans_fin: !tr && soin ? soin.sans_fin || "" : "", jour: jour };
}
/* graves qui comptent (« cellules » seules = prélever, pas une carte grave) */
function santeSignesGraves_(expl) { return expl.signes.filter(function (s) { return s.grave && !s.neutralise; }); }
function santeSignesSimples_(expl) { return expl.signes.filter(function (s) { return !s.grave && !s.neutralise; }); }
function santeSignesCellulesSeules_(expl) {
  var g = santeSignesGraves_(expl);
  return g.length > 0 && g.every(function (s) { return s.code === "cellules_1m"; }) && santeSignesSimples_(expl).every(function (s) { return s.code === "cellules"; });
}
/* avant l'état de la note : un signe grave rend la carte grave (la note ne la sort pas) */
function santeSignesGraver_(a, expl) {
  if (santeSignesCellulesSeules_(expl)) return;
  var g = santeSignesGraves_(expl);
  if (!g.length) return;
  a.grave_si = a.grave_si || [];
  if (a.gravite !== "grave") g.forEach(function (s) { if (a.grave_si.indexOf(s.txt) < 0) a.grave_si.push(s.txt); });
  a.gravite = "grave";
}

/* ---------- 7. les 4 jours d'avant (règle du 16/11 et « s'aggrave ») ---------- */
/* valeurs des jours complets avant la liste ; fraîche : seulement après le jour du vêlage */
function santeSignesSerie_(v, cle, genere) {
  var m = v.mesures || {}, s = m[cle] || [], j = m.jours || [], jour = santeSignesJour_(genere), dim = santeAttentionNb_(v.jours);
  var fraiche = !!(v.attention && v.attention.fraiche), velage = fraiche && jour && dim !== null ? santeSignesPlus_(jour, -dim) : "";
  return s.filter(function (x, i) {
    if (santeAttentionNb_(x) === null) return false;
    var d = santeSignesJour_(j[i]);
    if (d && jour && d >= jour) return false;
    return !fraiche || (!!d && !!velage && d > velage);
  }).map(santeAttentionNb_);
}
function santeSignesMoyenne_(l) { return l.length >= 2 ? l.reduce(function (x, y) { return x + y; }, 0) / l.length : null; }
/* baisses d'au moins R.revoir_baisse_pct contre la moyenne des 4 jours d'avant → ["rumination −21 %", …] */
function santeSignesBaisses_(v, expl, R, genere) {
  var d = ((v.mesures || {}).dernieres_24h) || {}, out = [], motifs = (expl && expl.motifs) || {};
  ["rumination", "ingestion", "lait"].forEach(function (k) {
    if (motifs[k] || (k === "lait" && santeSignesLaitInconnu_(v.attention))) return;
    var moy = santeSignesMoyenne_(santeSignesSerie_(v, k, genere).slice(-4)), c = santeAttentionNb_(d[k]);
    if (moy === null || !(moy > 0) || c === null) return;
    var pct = santeAttentionArrondi_((c - moy) / moy * 100);
    if (pct <= -R.revoir_baisse_pct) out.push(k + " \u2212" + Math.round(-pct) + " %");
  });
  return out;
}

/* ---------- 8. bloc, niveau, ligne (contrat 2.2) ---------- */
/* quartiers que le robot signale : voyants, « Mammite AvG », « Conductivité ArD », « Couleur … » */
function santeSignesQuartiersAlerte_(v) {
  var q = (v.v6 && v.v6.quartiers) || {}, vu = {};
  Object.keys(ATTENTION_QUARTIERS).forEach(function (k) { var a = q[k] && q[k].alerte; if (a === true || (typeof a === "string" && a !== "" && !/^(non|faux|false|0)$/i.test(a))) vu[k] = 1; });
  (v.criteres || []).concat((v.v6 && v.v6.alertes_robot) || []).map(santeAttentionBas_).forEach(function (x) {
    if (!/mammite|conductivit|couleur|^alerte a[vr]/.test(x)) return;
    var m = /\b(avg|avd|arg|ard)\b/.exec(x); vu[m ? m[1].toUpperCase() : "?"] = 1;
  });
  return Object.keys(vu);
}
/* mammite en soin qui va mieux et garde ses deux alertes : à regarder, sans diagnostic obligatoire. Dans le doute : non.
   Il faut tout : le quartier soigné connu et seul signalé ; aucun autre signe grave ; ni T° du lait ; au moins 2 mesures
   comparables, une en hausse, aucune en baisse nette ; après une note, conductivité du quartier soigné pas en hausse. */
function santeSignesVaMieux_(v, a, o) {
  var tr = o.expl.traitement, R = o.R;
  if (!tr || !tr.mammite || !tr.quartiers.length || o.signale) return false;
  if (typeof santeRevenue_ === "function" && !santeRevenue_(v, a)) return false;   // jamais « va mieux » sous 90 % (ou inconnu)
  var graves = santeSignesGraves_(o.expl);
  if (graves.length !== 1 || graves[0].code !== "mammite_conductivite") return false;
  if (o.expl.signes.some(function (s) { return /^temp_lait/.test(s.code) && !s.neutralise; })) return false;
  if (santeSignesQuartiersAlerte_(v).some(function (k) { return tr.quartiers.indexOf(k) < 0; })) return false;
  var snap = (o.st.derniere && o.st.derniere.snap) || {}, c0 = snap.conductivite || {}, q = (v.v6 && v.v6.quartiers) || {};
  if (tr.quartiers.some(function (k) { var c = santeAttentionNb_(q[k] && q[k].conductivite), x = santeAttentionNb_(c0[k]); return c !== null && x > 0 && c > x; })) return false;
  /* le quartier écrit sur la carte (le plus haut en conductivité) doit être le quartier soigné */
  if (a.quartier && tr.quartiers.indexOf(a.quartier) < 0) return false;
  /* depuis la note : aucune hausse sur un autre quartier, cellules pas en hausse */
  if (Object.keys(ATTENTION_QUARTIERS).some(function (k) { var c = santeAttentionNb_(q[k] && q[k].conductivite), x = santeAttentionNb_(c0[k]); return tr.quartiers.indexOf(k) < 0 && c !== null && x > 0 && c > x; })) return false;
  var cel = santeSignesCellules_(v), cel0 = santeAttentionNb_(snap.cellules);
  if (cel !== null && cel0 !== null && cel > cel0) return false;
  var d = ((v.mesures || {}).dernieres_24h) || {}, pas = Number(R.mieux_pct) || 5, n = 0, hausse = false, baisse = false;
  ["lait", "rumination", "ingestion"].forEach(function (k) {
    if (k === "lait" && santeSignesLaitInconnu_(a)) return;
    var m = santeSignesMoyenne_(santeSignesSerie_(v, k, o.genere).slice(-4)), c = santeAttentionNb_(d[k]);
    if (!(m > 0) || c === null) return;
    var e = santeAttentionArrondi_((c - m) / m * 100); n++;
    if (e >= pas) hausse = true;
    if (e <= -2 * pas) baisse = true;
  });
  return n >= 2 && hausse && !baisse;
}
/* appelé par santeAttentionPour_ après l'état de la note. o = {st, expl, R, perime, preleve, direction, genere} */
function santeSignesAppliquer_(v, a, o) {
  var st = o.st, expl = o.expl, R = o.R, perime = o.perime, cache = santeSignesHeuresCachees_(perime);
  if (st.etat === "grave_note" && !expl.signes.some(function (s) { return s.code === "couchee"; })) expl.signes.push({ code: "couchee", txt: "note grave", grave: true, neutralise: null });
  var graves = santeSignesGraves_(expl), simples = santeSignesSimples_(expl), seules = santeSignesCellulesSeules_(expl);
  var appr = expl.apprend, tr = expl.traitement, revoir = false, preleve = null, bloc;
  var baisses = tr ? santeSignesBaisses_(v, expl, R, o.genere) : [];
  if (st.etat === "aggrave" || st.etat === "grave_note" || st.diagnostic_obligatoire) bloc = "a_examiner";
  else if (seules) {
    var p = o.preleve, e = p ? santeSignesEcart_(santeSignesJour_(p.fait_le), santeSignesMaintenant_().toISOString().slice(0, 10)) : null;
    if (p && e !== null && e < R.prelevement_j && p.resultat !== "contamine") { preleve = p; bloc = "a_surveiller"; }
    else bloc = "a_prelever";
  }
  else if (graves.length) bloc = "a_examiner";
  else if (tr) { revoir = baisses.length >= 2; bloc = revoir ? "a_examiner" : "en_traitement"; }
  else if (simples.length >= 2) bloc = "a_examiner";
  else if (appr) bloc = "a_pousser";
  else bloc = "a_surveiller";
  /* plus de 24 h sans traite : jamais replié ni « à surveiller » (sauf export des dernières traites manquant : heure fausse) */
  var hb = a.retard_h === undefined ? null : a.retard_h;
  var longue = hb !== null && hb > Number(R.sans_traite_h) && perime.exports_manquants.indexOf("dernieres_traites") < 0;
  var avantLongue = bloc;
  if (longue) bloc = "a_examiner";
  a.sans_traite_long = longue;
  var mieux = !longue && !perime.oui && !st.diagnostic_obligatoire && (st.etat === "liste" || st.etat === "vue") && santeSignesVaMieux_(v, a, o);
  if (mieux) { a.gravite = "legere"; a.grave_si = []; a.temperatures_obligatoires = false; a.diagnostic_obligatoire = false; a.note_possible = true; }
  a.va_mieux = mieux;

  a.signes = expl.signes;
  a.nb_signes = simples.length;
  a.nb_graves = graves.length;
  a.bloc = bloc;
  a.niveau_alerte = bloc === "a_examiner" || bloc === "a_prelever" ? "a_examiner" : "a_surveiller";
  a.tache = bloc === "a_prelever" || avantLongue === "a_prelever" ? "prelever" : null;
  var vus = {};
  a.explique = [];
  Object.keys(expl.motifs).forEach(function (m) {
    var x = expl.motifs[m], utile = expl.signes.some(function (s) { return s.neutralise && SIGNES_MOTIFS[s.code] === m; }) || x.par === "apprentissage";
    if (utile && !vus[m]) { vus[m] = 1; a.explique.push({ motif: m, par: x.par, texte: x.texte, id: x.id }); }
  });
  var h = a.retard_h === undefined || a.retard_h === null ? null : Math.round(a.retard_h);
  a.a_pousser = null;
  if (appr) {
    var long = o.direction && appr.depuis_j !== null && appr.depuis_j > R.apprentissage_signaler_j;
    a.a_pousser = { texte: "À pousser au robot" + (long ? " · apprend depuis plus de " + R.apprentissage_signaler_j + " jours" : ""), heures: cache ? null : h, jours_ok: appr.jours_ok, source: appr.source };
  }

  /* liste périmée : plus de question tirée de la liste ; la note grave et le bovin signalé gardent la leur */
  if (perime.oui) {
    a.temperatures_obligatoires = st.etat === "grave_note";
    a.diagnostic_obligatoire = st.etat === "grave_note" || !!st.diagnostic_obligatoire || !!o.signale;
    a.note_possible = !a.temperatures_obligatoires;
  }

  /* la ligne : un retard expliqué (ou des heures qu'on ne sait pas) ne s'écrit pas */
  var explique = expl.motifs.retard_robot;
  if (explique || cache) {
    if (a.fraiche) a.fraiche.retard_h = null;
    if (a.cause && a.cause.type === "retard_robot") {
      if (explique) a.cause = null;
      else a.cause.texte = a.cause.texte.replace(/ \(\d+ h\)/, "");
    }
  }
  var ligne;
  var sansTraite = !cache && h !== null ? "pas traite depuis " + h + " h" : "pas traite depuis plus de " + R.sans_traite_h + " h à l'heure de la liste";
  if (longue && avantLongue !== "a_examiner") {
    ligne = ["À examiner", sansTraite + " (plus de " + R.sans_traite_h + " h)"].concat(a.fraiche ? ["fraîche vêlée (" + a.fraiche.jours + " j)"] : [],
      simples.concat(graves).slice(0, 2).map(function (x) { return x.code === "retard_robot" ? null : x.txt; }).filter(Boolean), ["la ramener et la regarder"]).join(" · ");
  } else if (bloc === "a_pousser") {
    ligne = ["À pousser"].concat(!cache && h !== null ? ["pas traite depuis " + h + " h"] : [], a.fraiche ? ["fraîche vêlée (" + a.fraiche.jours + " j)"] : []).join(" · ");
    if (simples.length) ligne += " · " + simples[0].txt;
  } else if (bloc === "a_prelever") ligne = santeSignesMilliers_(santeSignesCellules_(v)) + " cellules, sans autre signe : prélever 2 pots et attendre";
  else if (preleve) ligne = santeSignesMilliers_(santeSignesCellules_(v)) + " cellules · prélevée le " + santeSignesJjMm_(preleve.fait_le) +
    (preleve.resultat ? preleve.resultat === "germe" ? ", germe trouvé : voir le prélèvement" : ", résultat reçu : voir le prélèvement" : ", résultat attendu");
  else {
    ligne = santeAttentionLigne_(a);
    /* la ligne dit le même niveau que le groupe ; « grave » tout seul dit pourquoi */
    if (bloc === "a_surveiller" || bloc === "en_traitement") ligne = ligne.replace(/^À examiner/, bloc === "a_surveiller" ? "À surveiller" : "En traitement");
    else if (ligne === "grave") ligne = ["À examiner"].concat((graves.length ? graves : simples).slice(0, 2).map(function (x) { return x.txt; }), "grave").join(" · ");
    if (revoir) ligne = "À revoir (" + baisses.join(", ") + ") · " + ligne;
    if (bloc === "a_surveiller" && a.fraiche && a.fraiche.retard_h && !explique) ligne += " · la ramener et la regarder";
    if (longue) ligne += " · " + sansTraite + " (plus de " + R.sans_traite_h + " h) : la ramener";
  }
  if (mieux) ligne += " · va mieux, soin en cours";
  if (expl.soin_fini) ligne += " · soin fini le " + santeSignesJjMm_(expl.soin_fini) + " (rechute possible)";
  if (expl.soin_sans_fin) ligne += " · soin du " + santeSignesJjMm_(expl.soin_sans_fin) + ", fin non notée (rechute possible)";
  if (/ne (pas|plus) inseminer/.test(santeAttentionBas_(v.reproduction))) ligne += " · réforme déjà décidée";
  a.ligne = ligne;
  /* APPLI-18 : le pré-diagnostic et les chiffres, refaits avec les signes (avant d'effacer les heures) */
  try {
    var comptent = expl.signes.filter(function (s) { return !s.neutralise; });
    a.prediag = santePrediag_(v, a, comptent);
    a.chiffres = santeAttentionChiffres_(v, a, cache);
  } catch (e) { /* ceux du premier calcul restent */ }
  if (cache) a.retard_h = null;
}
/* ordre à l'écran : aggravées et notes graves, puis par bloc ; graves, nombre de signes, niveau Horizon ; « à pousser » et
   « à surveiller » : heures sans traite */
function santeSignesOrdre_(x, y) {
  var a = x.attention, b = y.attention;
  var u = function (z) { return z.etat === "aggrave" || z.etat === "grave_note" ? 0 : 1; };
  var h = function (z) { return z.retard_h || (z.a_pousser && z.a_pousser.heures) || 0; };
  var lent = a.bloc === "a_pousser" || a.bloc === "a_surveiller";
  return u(a) - u(b) || SIGNES_BLOCS[a.bloc] - SIGNES_BLOCS[b.bloc] || (lent ? h(b) - h(a) : 0) || b.nb_graves - a.nb_graves || b.nb_signes - a.nb_signes ||
    (Number(y.niveau) || 0) - (Number(x.niveau) || 0);
}

/* ---------- 9. message de 13 h / 17 h (Sante.gs) : rien si la liste est périmée ; pas la vache dont le seul motif est expliqué ---------- */
function santeSignesPrevenirListe_(L) {
  if (!L || L.erreur) return L;
  var R = santeSignesReglages_();
  if (santeSignesPerime_(L, R).oui) return { erreur: "liste périmée" };
  var RA = santeAttentionReglages_(), regles = typeof santeReglesActives_ === "function" ? santeReglesActives_() : [], soins = santeSignesSoins_();
  var motif = function (t) {
    t = santeAttentionBas_(t);
    if (/temperature|t°|couch|conductivit|mammite/.test(t)) return "";
    if (/robot|venue|traite depuis/.test(t)) return "retard_robot";
    if (/lait/.test(t)) return "lait";
    if (/rumination/.test(t)) return "rumination";
    if (/ingestion/.test(t)) return "ingestion";
    return "";
  };
  var copie = {}; for (var k in L) copie[k] = L[k];
  copie.vaches = (L.vaches || []).filter(function (v) {
    var raisons = (v.revoir && v.revoir.raisons) || [];
    if (!raisons.length) return true;
    var a = v.attention || santeAttentionCalcul_(v, null, RA, L.genere);
    var expl = santeSignesExpliquer_(v, a, { R: R, RA: RA, regles: regles, soins: soins, genere: L.genere });
    if (santeSignesGraves_(expl).length) return true;
    return !raisons.every(function (t) { var m = motif(t); return m && expl.motifs[m]; });
  });
  return copie;
}
