/* =====================================================================
   APPLI-18 (H-3, tâche 26) – Suivi d'une vache soignée par les chiffres d'Horizon.
   À coller comme fichier « SanteSuivi » dans le script de la BASE. Rien à lancer à la main.
   RÈGLE (erreur du 02/01/2027) : « guérie sans visite » seulement si TOUT est revenu (lait, ingestion, rumination, T° du lait,
   conductivité, plus d'alerte), 48 h après le début du soin, avec une liste fraîche et complète. Une mesure absente = pas
   revenue. Une seule chose qui manque à 48 h : elle revient dans la liste.
   Onglet « Sante_suivi » : il sert déjà aux gestes du passage (« appelé », « c'est fait ») ; les lignes du suivi ont un Id qui
   commence par « sv_ », les autres sont ignorées. Une ligne seulement quand l'état CHANGE, écrite par le relevé de 10 min
   (santeSuiviVeille_), jamais pendant une lecture de la liste. On n'efface rien. Horizon reste en lecture seule.
   ===================================================================== */
var SUIVIH_ONGLET = "Sante_suivi";
var SUIVIH_ENTETES = ["Id", "Horodatage", "Animal", "Catégorie", "Id soin", "Maladie", "Depuis", "État", "Manque", "Mesures (JSON)", "Liste du", "Par"];
var SUIVIH_REGLAGES = [
  { cle: "sante.suivi.retour_pct", defaut: 90, titre: "Guérie sans visite : lait, rumination et ingestion revenus à ce % de sa normale au moins" },
  { cle: "sante.suivi.revoir_h", defaut: 48, titre: "Vache soignée : heures avant de la remettre dans la liste s'il manque quelque chose" },
  { cle: "sante.suivi.cloture_j", defaut: 30, titre: "Vache guérie : surveillée pendant ce nombre de jours" }
];
var SUIVIH_ETATS_CLOS = ["guerie", "rechute", "reformee", "morte"];
var SUIVIH_CACHE = "sante_suivi_h";
var SUIVIH_GESTE_MAMMITE = "température, premiers jets, quartier";
/* cartes v6 de prévention ou de reproduction : pas un soin à suivre */
var SUIVIH_CARTES_SANS_SUIVI = /^(C-02|C-04|C-05|M-05|RE-|AU-03|VE-08)/;

function santeSuiviReglages_() {
  var o = {};
  SUIVIH_REGLAGES.forEach(function (r) {
    var v = r.defaut;
    try { if (typeof reglageApi_ === "function") v = reglageApi_(r.cle, r.defaut); } catch (e) { v = r.defaut; }
    o[r.cle.replace("sante.suivi.", "")] = Number(v) > 0 ? Number(v) : r.defaut;
  });
  o.A = santeAttentionReglages_();
  var S = typeof santeSignesReglages_ === "function" ? santeSignesReglages_() : {};
  o.temp_lait_c = Number(S.temp_lait_c) > 0 ? Number(S.temp_lait_c) : 1;
  return o;
}
function santeSuiviFamille_(m) {
  var t = santeAttentionBas_(m);
  if (/mammite/.test(t)) return "mammite";
  if (/boit|panaris|dermatite|phlegmon|pied|fourbure|arthrite/.test(t)) return "boiterie";
  if (/metrite|delivrance|velage/.test(t)) return "métrite";
  if (/cetose|acetone/.test(t)) return "cétose";
  return t;
}
function santeSuiviEstVeauOuGenisse_(cat) { return /veau|genisse/.test(santeAttentionBas_(cat)); }
/* sans collier : ni rumination ni ingestion, ni dans les jours ni dans les 24 h */
function santeSuiviSansCollier_(v) {
  var m = v && v.mesures; if (!m) return false;
  return ["rumination", "ingestion"].every(function (k) {
    return santeAttentionNb_((m.dernieres_24h || {})[k]) === null && !(m[k] || []).some(function (x) { return santeAttentionNb_(x) !== null; });
  });
}

/* ---------- ce qui est revenu, ce qui manque (pur) ---------- */
function santeSuiviRevenu_(v, mammite, R) {
  var manque = [], revenu = [], nb = santeAttentionNb_, pct = R.retour_pct, fr = santeAttentionFr_;
  var d = ((v.mesures || {}).dernieres_24h) || {}, no = v.normale || {};
  var jours = nb(v.jours), fraiche = jours !== null && jours >= 0 && jours <= R.A.fraiche_j, h = v.retard_h === undefined ? null : v.retard_h;
  [["lait", "lait"], ["ingestion", "ingestion"], ["rumination", "rumination"]].forEach(function (c) {
    var x = nb(d[c[0]]), n = nb(no[c[0]]);
    if (c[0] === "lait" && h !== null && h > 24) manque.push("lait : pas de mesure (pas traite depuis " + Math.round(h) + " h)");
    else if (x === null) manque.push(c[1] + " : pas de mesure");
    else if (fraiche || !(n > 0)) manque.push(c[1] + " : pas de normale" + (fraiche ? " (fraîche vêlée)" : ""));
    else if (santeAttentionArrondi_(x / n * 100) < pct) manque.push(c[1] + " à " + Math.floor(x / n * 100) + " % de sa normale");
    else revenu.push(c[1]);
  });
  var t = nb(d.temp_lait_max), nt = nb(no.temp_lait_max), max = nb(R.A.aggrave_temp_lait_c);
  if (t === null) manque.push("T° du lait : pas de mesure");
  else if (max !== null && t >= max) manque.push("T° du lait " + fr(t) + " °C");
  else if (fraiche || nt === null) manque.push("T° du lait : pas de normale" + (fraiche ? " (fraîche vêlée)" : ""));
  else if (santeAttentionArrondi_(t - nt, 2) >= R.temp_lait_c) manque.push("T° du lait +" + fr(santeAttentionArrondi_(t - nt, 2)) + " °C");
  else revenu.push("T° du lait");
  var q = v.v6 && v.v6.quartiers, normales = v.cond_normales || {}, cpct = nb(R.A.aggrave_conductivite_pct), avant = manque.length;
  if (cpct === null || cpct < 0) cpct = 10;
  if (!q) manque.push("conductivité : pas de mesure");
  else Object.keys(ATTENTION_QUARTIERS).forEach(function (k) {
    var x = q[k], nom = ATTENTION_QUARTIERS[k];
    if (!x) { manque.push("conductivité " + nom + " : pas de mesure"); return; }
    var al = x.alerte;
    if (al === true || (typeof al === "string" && al !== "" && !/^(non|faux|false|0)$/i.test(al))) { manque.push("conductivité " + nom + " en alerte"); return; }
    var c = nb(x.conductivite), n = nb(normales[k]);
    if (!(n > 0)) { if (mammite) manque.push("conductivité " + nom + " : pas de normale"); }
    else if (c === null) manque.push("conductivité " + nom + " : pas de mesure");
    else if (santeAttentionArrondi_(c) >= santeAttentionArrondi_(n * (1 + cpct / 100))) manque.push("conductivité " + nom + " haute");
  });
  if (manque.length === avant) revenu.push("conductivité");
  var al = santeAttentionAlertes_(v), niveau = v.dans_liste ? nb(v.niveau) : null;
  if (al.length) manque.push("alerte : " + al.slice(0, 2).join(", "));
  else if (niveau !== null && niveau > 0) manque.push("encore dans les Attentions Santé");
  else revenu.push("alertes");
  return { manque: manque, revenu: revenu };
}
/* règles de « s'aggrave » contre l'instantané ; sans instantané, seuls les signes qui ne se comparent à rien comptent */
function santeSuiviAggrave_(v, snap, R, genere) {
  var a = { retard_h: v.retard_h === undefined ? null : v.retard_h, fraiche: null }, j = santeAttentionNb_(v.jours);
  if (j !== null && j >= 0 && j <= R.A.fraiche_j) a.fraiche = { jours: j };
  var vv = {}; for (var k in v) vv[k] = v[k];
  vv.attention = a;
  var s = {}, base = snap || santeAttentionInstantane_(vv, genere);
  for (var c in base) s[c] = base[c];
  s.genere_liste = String(genere || "");
  return santeAttentionAggrave_(vv, s, R.A, null);
}
/* v = les mesures de l'animal (null : absent de la liste). suivi = {categorie, maladie, depuis (Date), mammite, etatAvant,
   snap (instantané de comparaison), visite: {quand (Date), mauvaise}, perime: {oui, exports_manquants}, controles, genere}.
   → {etat: suivie|a_revoir|degradee|guerie|controle_main, manque: [], revenu: [], geste} */
function santeSuiviJuger_(v, suivi, R, maintenant) {
  var out = { etat: "suivie", manque: [], revenu: [], geste: suivi.mammite ? SUIVIH_GESTE_MAMMITE : "" };
  var cat = suivi.categorie || (v && v.categorie) || "";
  if (santeSuiviEstVeauOuGenisse_(cat) || (suivi.controles && v && santeSuiviSansCollier_(v))) { out.etat = "controle_main"; return out; }
  if (v) { var r = santeSuiviRevenu_(v, suivi.mammite, R); out.manque = r.manque; out.revenu = r.revenu; }
  else out.manque = ["pas dans la liste d'Horizon : aucune mesure"];
  var pire = v ? santeSuiviAggrave_(v, suivi.snap, R, suivi.genere) : [];
  if (pire.length) {
    out.etat = "degradee";
    out.manque = pire.concat(out.manque.filter(function (m) { return pire.indexOf(m) < 0; }));
    return out;
  }
  if (suivi.etatAvant === "guerie") { out.etat = "guerie"; return out; }   // surveillée : seul un nouveau soin ou une dégradation la remonte
  var t0 = suivi.depuis.getTime(), du = R.revoir_h * 3600000, now = maintenant.getTime();
  if (now < t0 + du) return out;
  var P = suivi.perime, vieille = !P || P.oui || (P.exports_manquants || []).length > 0;
  if (vieille) out.manque = out.manque.concat(["liste trop vieille ou incomplète : on ne sait pas"]);
  if (!out.manque.length) { out.etat = "guerie"; return out; }
  var vis = suivi.visite;
  if (vis && !vis.mauvaise && vis.quand.getTime() >= t0 && now < vis.quand.getTime() + du) return out;   // visite notée : 48 h plus tard
  out.etat = "a_revoir";
  return out;
}

/* ---------- lectures ---------- */
/* champs du fichier du PC que la liste servie ne porte pas (normale de conductivité, vaches suivies sans détail) */
function santeSuiviBrut_(genere) {
  var c = CacheService.getScriptCache(), cle = "sante_suivi_brut_" + String(genere || ""), s = c.get(cle);
  if (s) { try { return JSON.parse(s); } catch (e) { /* relu */ } }
  var out = {};
  try {
    var L = JSON.parse(DriveApp.getFileById(santeListeFichier_()).getBlob().getDataAsString("UTF-8"));
    [].concat(L.suivi || [], L.a_pousser || [], L.vaches || []).forEach(function (x) {
      if (!x || !x.numero) return;
      var q = (x.v6 && x.v6.quartiers) || {}, n = {};
      Object.keys(ATTENTION_QUARTIERS).forEach(function (k) { var y = santeAttentionNb_(q[k] && q[k].conductivite_normale); if (y !== null) n[k] = y; });
      out[santeAttentionCle_(x.numero)] = { categorie: x.categorie || "", jours: x.jours_lactation === undefined ? null : x.jours_lactation, criteres: (x.criteres || []).slice(0, 8),
        s057: x.valeurs ? x.valeurs.S057 : null, v6: x.v6 || null, cond: n, traitement: x.traitement ? { maladie: x.traitement.maladie || "", debut: x.traitement.debut || "" } : null };
    });
  } catch (e) { return {}; }
  try { c.put(cle, JSON.stringify(out), 600); } catch (e2) { /* trop gros : relu la prochaine fois */ }
  return out;
}
/* {clé animal: mesures} : la liste entière du PC (avant le tri par personne), puis ce qui a été servi */
function santeSuiviVaches_(out) {
  var L = null;
  try { if (typeof santeApi_ === "function") L = santeApi_(); } catch (e) { L = null; }
  if (!L || L.erreur) L = out && !out.erreur ? out : null;
  if (!L) return { vaches: {}, L: null };
  var brut = santeSuiviBrut_(L.genere), vaches = {};
  var prendre = function (l, dansListe) {
    (l || []).forEach(function (x) {
      if (!x || !x.numero) return;
      var k = santeAttentionCle_(x.numero);
      if (vaches[k] || !x.mesures) return;
      var v = {}; for (var c in x) v[c] = x[c];
      var b = brut[k] || {};
      if (!v.categorie) v.categorie = b.categorie || "";
      if (v.jours === undefined || v.jours === null) v.jours = b.jours;
      if (!v.criteres || !v.criteres.length) v.criteres = b.criteres || [];
      if (!v.v6 && b.v6 && typeof santeV6Api_ === "function") {
        v.v6 = santeV6Api_(b.v6);
        if (v.v6 && typeof santeSignesV6_ === "function") { var n = santeSignesV6_(b.v6); for (var z in n) v.v6[z] = n[z]; }
      }
      v.mesures = JSON.parse(JSON.stringify(v.mesures));   // le lait prudent ne modifie pas la liste servie
      santeAttentionLaitPrudent_(v, { valeurs: { S057: b.s057 } });
      v.cond_normales = b.cond || {};
      v.traitement = v.traitement || b.traitement || null;
      v.retard_h = santeAttentionRetardH_(v, b.v6 || null, L.genere);
      v.dans_liste = dansListe;
      vaches[k] = v;
    });
  };
  prendre(L.vaches, true); prendre(L.a_pousser, false); prendre(L.suivi, false);
  if (out && out !== L) { prendre(out.vaches, true); prendre(out.a_pousser, false); prendre(out.suivi, false); }
  return { vaches: vaches, L: L };
}
/* {clé: [{id, debut (Date), maladie, animal, categorie, controles}]} du plus ancien au plus récent */
function santeSuiviSoins_(vaches) {
  var out = {}, t = santeAttenteTexte_, annule = /annul|arrêté|arrete/i;
  var pasSoin = typeof SIGNES_PAS_UN_SOIN !== "undefined" ? SIGNES_PAS_UN_SOIN : /vaccin|tarissement|cyclie|fertil|kyste|aimant|ovar|repro|parage|insemin|prophylaxie/;
  var aj = function (animal, o) {
    var k = santeAttentionCle_(animal);
    if (!k || !o.debut || pasSoin.test(santeAttentionBas_(o.maladie))) return;
    o.animal = t(animal);
    (out[k] = out[k] || []).push(o);
  };
  try {
    if (typeof santeSoinsLire_ === "function") santeSoinsLire_(600).forEach(function (s) {
      if (annule.test(String(s.statut || "")) || !(s.produit_donne || s.v6)) return;
      aj(s.animal, { id: s.id, debut: santeAttenteDate_(s.cree_le) || santeAttenteDate_(s.date), maladie: String(s.probleme_nom || s.probleme || "").slice(0, 80),
        categorie: s.categorie || "", controles: (s.controles || []).length > 0 });
    });
  } catch (e) { /* pas de soins lus */ }
  var noms = { M: "mammite", V: "vêlage", C: "métabolisme", PI: "boiterie", R: "pneumonie", D: "digestif", VE: "veau", AU: "autre" };
  santeAttenteLignes_("Sante6_soins", 19, 600).forEach(function (r) {
    var carte = t(r[5]);
    if (!r[0] || annule.test(t(r[9])) || SUIVIH_CARTES_SANS_SUIVI.test(carte)) return;
    var premier = null, adm = [];
    try { adm = JSON.parse(t(r[18]) || "[]") || []; } catch (e) { adm = []; }
    (Array.isArray(adm) ? adm : []).forEach(function (a) { var d = a && !a.annule ? santeAttenteDate_(a.fait_le) : null; if (d && (!premier || d < premier)) premier = d; });
    aj(r[3], { id: t(r[0]), debut: premier || santeAttenteDate_(r[1]), maladie: noms[carte.split("-")[0]] || carte, categorie: t(r[4]), controles: true });
  });
  Object.keys(vaches).forEach(function (k) {
    var v = vaches[k], tr = v.traitement, debut = tr && santeAttenteDate_(tr.debut);
    if (debut) aj(v.numero, { id: "hz_" + k + "_" + santeAttenteJour_(debut), debut: debut, maladie: String(tr.maladie || "").slice(0, 80), categorie: v.categorie || "", controles: false });
  });
  Object.keys(out).forEach(function (k) { out[k].sort(function (a, b) { return a.debut - b.debut; }); });
  return out;
}
/* la dernière ligne du suivi de chaque animal */
function santeSuiviJournal_() {
  var out = {}, t = santeAttenteTexte_;
  santeAttenteLignes_(SUIVIH_ONGLET, SUIVIH_ENTETES.length, 4000).forEach(function (r) {
    var id = t(r[0]);
    if (id.indexOf("sv_") !== 0) return;   // les autres lignes de l'onglet : les gestes du passage
    var m = {}; try { m = JSON.parse(t(r[9]) || "{}") || {}; } catch (e) { m = {}; }
    out[santeAttentionCle_(t(r[2]))] = { id: id, quand: santeAttenteDate_(r[1]), animal: t(r[2]), categorie: t(r[3]), soin: t(r[4]), maladie: t(r[5]),
      depuis: santeAttenteDate_(r[6]), etat: t(r[7]), clos: /^clos/.test(t(r[8])), snapDebut: m.debut || null, snap: m.mesures || null };
  });
  return out;
}
/* la dernière visite notée de chaque animal : {quand, mauvaise} */
function santeSuiviVisites_() {
  var out = {}, t = santeAttenteTexte_;
  var aj = function (animal, quand, mauvaise) {
    var k = santeAttentionCle_(t(animal)), d = santeAttenteDate_(quand);
    if (k && d && (!out[k] || d >= out[k].quand)) out[k] = { quand: d, mauvaise: !!mauvaise };
  };
  santeAttenteLignes_("Sante_controles", 8, 1500).forEach(function (r) { aj(r[3], r[0], t(r[7]) !== "mieux"); });
  santeAttenteLignes_("Sante_retours", 8, 800).forEach(function (r) { aj(r[2], r[1], t(r[7]) !== "guerie"); });
  santeAttenteLignes_("Sante_revisites", 12, 600).forEach(function (r) { aj(r[5], r[1], t(r[11]) === "creuser"); });
  santeAttenteLignes_("Sante_passages", 7, 400).forEach(function (r) { aj(r[6], r[0], false); });
  santeAttenteLignes_("Sante_signales", 12, 500).forEach(function (r) { if (r[11]) aj(r[5], r[11], false); });
  santeAttenteLignes_("Sante6_traces", 7, 800).forEach(function (r) { if (t(r[6]) === "fini") aj(r[3], r[0], false); });
  santeAttenteLignes_("Sante_attention", 9, 600).forEach(function (r) { aj(r[2], r[0], t(r[8]) === "grave"); });
  return out;
}
/* animaux réformés d'après l'onglet « Réformes » (dernière ligne de l'animal) */
function santeSuiviReformes_() {
  var t = santeAttenteTexte_, der = {}, out = {};
  santeAttenteLignes_("Réformes", 9, 1000).forEach(function (r) { var k = santeAttentionCle_(t(r[0])); if (k) der[k] = t(r[8]); });
  Object.keys(der).forEach(function (k) { if (der[k] === "réformée") out[k] = 1; });
  return out;
}

/* ---------- l'épisode suivi de chaque animal ---------- */
function santeSuiviEpisode_(soins, rec, maintenant, R) {
  soins = soins || [];
  if (rec && rec.clos) { var fin = rec.quand; soins = soins.filter(function (s) { return s.debut > fin; }); rec = null; }
  var ep = null, rechute = null;
  if (rec && rec.depuis) {
    ep = { id: rec.id, soin: rec.soin, maladie: rec.maladie, depuis: rec.depuis, categorie: rec.categorie, etatAvant: rec.etat, snapDebut: rec.snapDebut, snap: rec.etat === "guerie" ? rec.snap : rec.snapDebut };
    if (rec.etat === "guerie") {
      var neuf = soins.filter(function (s) { return s.id !== rec.soin && s.debut > rec.quand; })[0];
      if (neuf) {
        if (santeSuiviFamille_(neuf.maladie) === santeSuiviFamille_(rec.maladie)) rechute = rec;
        ep = { id: "sv_" + neuf.id, soin: neuf.id, maladie: neuf.maladie, depuis: neuf.debut, categorie: neuf.categorie, etatAvant: "", snapDebut: null, snap: null };
      }
    }
  } else {
    var recents = soins.filter(function (s) { return maintenant - s.debut < R.cloture_j * 864e5; });
    if (!recents.length) return null;
    ep = { id: "sv_" + recents[0].id, soin: recents[0].id, maladie: recents[recents.length - 1].maladie, depuis: recents[0].debut,
      categorie: recents[0].categorie, etatAvant: "", snapDebut: null, snap: null };
  }
  var depuis = ep.depuis, encours = soins.filter(function (s) { return s.debut >= depuis; });
  ep.mammite = /mammite/.test(santeAttentionBas_(ep.maladie)) || encours.some(function (s) { return /mammite/.test(santeAttentionBas_(s.maladie)); });
  ep.controles = encours.some(function (s) { return s.controles; });
  ep.rechute = rechute;
  return ep;
}
/* tout le calcul, sans rien écrire : {genere, perime, items: [{cle, v, ep, rec, etat, manque, revenu, geste, clore}]} */
function santeSuiviCalculer_(out) {
  var R = santeSuiviReglages_(), maintenant = santeAttenteMaintenant_(), d = santeSuiviVaches_(out), L = d.L, vaches = d.vaches;
  var soins = santeSuiviSoins_(vaches), journal = santeSuiviJournal_(), visites = santeSuiviVisites_(), reformes = santeSuiviReformes_();
  var genere = L ? L.genere : "", perime = null;
  try { if (L && typeof santeSignesPerime_ === "function") perime = santeSignesPerime_(L, santeSignesReglages_()); } catch (e) { perime = null; }
  var cles = {}, items = [];
  Object.keys(soins).forEach(function (k) { cles[k] = 1; });
  Object.keys(journal).forEach(function (k) { if (!journal[k].clos) cles[k] = 1; });
  Object.keys(cles).forEach(function (k) {
    try {
      var rec = journal[k] || null, ep = santeSuiviEpisode_(soins[k], rec, maintenant, R);
      if (!ep) return;
      var v = vaches[k] || null, cat = ep.categorie || (v && v.categorie) || "vache";
      if (v && santeSuiviEstVeauOuGenisse_(v.categorie)) cat = v.categorie;
      var vieux = maintenant - ep.depuis >= R.cloture_j * 864e5;
      var it = { cle: k, v: v, ep: ep, rec: rec, categorie: cat, animal: (v && String(v.numero)) || (soins[k] && soins[k][0].animal) || (rec && rec.animal) || k, clore: "" };
      if (reformes[k]) { it.clore = "reformee"; items.push(it); return; }
      var j = santeSuiviJuger_(v, { categorie: cat, maladie: ep.maladie, depuis: ep.depuis, mammite: ep.mammite, etatAvant: ep.etatAvant, snap: ep.snap,
        visite: visites[k] || null, perime: perime, controles: ep.controles, genere: genere }, R, maintenant);
      it.etat = j.etat; it.manque = j.manque; it.revenu = j.revenu; it.geste = j.geste;
      /* guérie et toujours là à 30 jours : on arrête de la surveiller. Pas guérie : elle reste, on ne la perd pas. */
      if (vieux && (ep.etatAvant === "guerie" || j.etat === "guerie")) it.clore = "guerie";
      else if (vieux && j.etat === "controle_main") return;
      if (ep.etatAvant === "guerie" && j.etat === "degradee" && !it.clore) ep.rechute = rec;
      items.push(it);
    } catch (e) {   // une panne sur un animal ne le fait pas passer pour guéri
      items.push({ cle: k, v: null, ep: { id: "", soin: "", maladie: "", depuis: maintenant }, rec: null, categorie: "vache", animal: k, clore: "",
        etat: "a_revoir", manque: ["calcul impossible : à voir"], revenu: [], geste: "" });
    }
  });
  return { genere: genere, perime: perime, items: items };
}
function santeSuiviPublic_(it, genere) {
  return { animal: it.animal, categorie: it.categorie, soin: it.ep.soin, maladie: it.ep.maladie, depuis: santeAttenteIso_(it.ep.depuis), etat: it.etat,
    manque: it.manque, revenu: it.revenu, geste: it.geste, rechute: !!it.ep.rechute, lu_le: String(genere || "") };
}
/* contrat K6 : {suivies, a_revoir, degradees}. Lecture seule ; gardé 2 minutes. */
function santeSuiviPour_(out) {
  var c = CacheService.getScriptCache(), s = c.get(SUIVIH_CACHE);
  if (s) { try { return JSON.parse(s); } catch (e) { /* refait */ } }
  var calc = santeSuiviCalculer_(out), res = { suivies: [], a_revoir: [], degradees: [] };
  calc.items.forEach(function (it) {
    if (it.clore) return;
    (it.etat === "a_revoir" ? res.a_revoir : it.etat === "degradee" ? res.degradees : res.suivies).push(santeSuiviPublic_(it, calc.genere));
  });
  try { c.put(SUIVIH_CACHE, JSON.stringify(res), 120); } catch (e2) { /* pas gardé */ }
  return res;
}
/* l'action « sante.suivi » sans événement (voir la ligne à ajouter dans Sante.gs) */
function santeSuiviAction_(u, p) { return santeSuiviPour_(null); }

function santeSuiviEcrire_(it, etat, manque, genere, par) {
  var ep = it.ep, snap = null;
  try { if (it.v && typeof santeAttentionInstantane_ === "function") snap = santeAttentionInstantane_(it.v, genere); } catch (e) { snap = null; }
  santeOnglet_(SUIVIH_ONGLET, SUIVIH_ENTETES).appendRow([ep.id, santeAttenteMaintenant_(), "'" + it.animal, it.categorie || "", "'" + ep.soin, ep.maladie || "",
    "'" + santeAttenteIso_(ep.depuis), etat, String(manque || "").slice(0, 900), JSON.stringify({ debut: ep.snapDebut || snap, mesures: snap }).slice(0, 20000),
    "'" + String(genere || ""), par || "appli"].map(caseApi_));
}
/* relevé de 10 min (Rapports.gs) : écrit les changements d'état, puis un message « URGENT » par vache qui se dégrade, une fois par liste */
function santeSuiviVeille_(s) {
  s = s || {};
  if (typeof santeApi_ !== "function" || typeof santeListeFichier_ !== "function" || !santeListeFichier_()) return s;
  var L = santeApi_();
  if (!L || L.erreur || !L.genere) return s;
  CacheService.getScriptCache().remove(SUIVIH_CACHE);
  var calc = santeSuiviCalculer_(L), degradees = [];
  calc.items.forEach(function (it) {
    if (!it.ep.id) return;
    if (it.clore) { santeSuiviEcrire_(it, it.clore, "clos : " + it.clore, calc.genere); return; }
    if (it.ep.rechute) {
      var ancien = { ep: { id: it.ep.rechute.id, soin: it.ep.rechute.soin, maladie: it.ep.rechute.maladie, depuis: it.ep.rechute.depuis, snapDebut: it.ep.rechute.snapDebut },
        animal: it.animal, categorie: it.categorie, v: it.v };
      santeSuiviEcrire_(ancien, "rechute", "rechute après guérison", calc.genere);
    }
    if (it.ep.rechute || !it.rec || it.rec.clos || it.rec.id !== it.ep.id || it.rec.etat !== it.etat) santeSuiviEcrire_(it, it.etat, it.manque.join(" ; "), calc.genere);
    if (it.etat === "degradee") degradees.push(it);
  });
  CacheService.getScriptCache().remove(SUIVIH_CACHE);
  CacheService.getScriptCache().remove("sante_retours_dus");
  var deja = s.genere === calc.genere ? (s.prevenues || []) : [];
  if (!calc.perime || calc.perime.oui) return { genere: calc.genere, prevenues: deja };
  /* la vache vue avec une note qui s'aggrave a déjà son message (santeAttentionPrevenir_) */
  var autres = {};
  try {
    if (typeof santeAttentionPour_ === "function") (santeAttentionPour_(santeApi_(), { prenom: "Appli", role: "salarie" }).vaches || []).forEach(function (v) {
      if (v.attention && v.attention.etat === "aggrave") autres[santeAttentionCle_(v.numero)] = 1;
    });
  } catch (e) { autres = {}; }
  var nouv = degradees.filter(function (it) { return !autres[it.cle] && deja.indexOf(it.cle) < 0; });
  if (nouv.length && typeof messageApi_ === "function") {
    messageApi_("Appli", "salarie", "URGENT : vache qui se dégrade après un soin. " + nouv.slice(0, 6).map(function (it) {
      return it.animal + " (" + it.manque.slice(0, 2).join(", ") + ")";
    }).join(" ; ") + (nouv.length > 6 ? " et " + (nouv.length - 6) + " autres" : "") + ". Dans « Bovins à consulter ».", "vaches_voir", "sante");
  }
  return { genere: calc.genere, prevenues: deja.concat(nouv.map(function (it) { return it.cle; })), quand: typeof quandApi_ === "function" ? quandApi_(new Date()) : "" };
}

function mod_sante_suivi_clore_(u, p) {
  p = p || {};
  var animal = santeAttenteTexte_(p.animal).trim().slice(0, 20), etat = String(p.etat || "");
  if (!animal) throw new Error("Numéro de l'animal manquant.");
  if (SUIVIH_ETATS_CLOS.indexOf(etat) < 0) throw new Error("Choisis : guérie, rechute, réformée ou morte.");
  var k = santeAttentionCle_(animal), rec = santeSuiviJournal_()[k] || null;
  if (rec && rec.clos && rec.etat === etat) return { enregistre: true, deja: true };
  var soin = santeAttenteTexte_(p.soin).slice(0, 60) || (rec && rec.soin) || "", maintenant = santeAttenteMaintenant_();
  var ep = rec && !rec.clos ? { id: rec.id, soin: rec.soin, maladie: rec.maladie, depuis: rec.depuis, snapDebut: rec.snapDebut }
    : { id: "sv_" + (soin || k), soin: soin, maladie: "", depuis: maintenant, snapDebut: null };
  santeSuiviEcrire_({ ep: ep, animal: animal, categorie: rec ? rec.categorie : "", v: null }, etat, "clos : " + etat, "", u.prenom);
  CacheService.getScriptCache().remove(SUIVIH_CACHE);
  CacheService.getScriptCache().remove("sante_retours_dus");
  try { if (typeof journalApi_ === "function") journalApi_(u, "santé", "suivi clos " + animal + " : " + etat); } catch (e) { /* rien */ }
  return { enregistre: true };
}
