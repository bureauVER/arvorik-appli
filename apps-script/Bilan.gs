/* =====================================================================
   Bilan.gs – « Bilan de la semaine », lundi → lundi (refonte rations, vague 2 ; contrat V2 § a et c). Aucun chiffre de la ferme ici.
     bilan.semaine {lundi?}  → la semaine calculée, ses trous (textes) ; N'ÉCRIT RIEN (Kevin, responsables)
     bilan.garder  {id, lundi} → comme bilan.semaine ; UNE LIGNE DE PLUS dans « Bilan_semaine » seulement si un chiffre a changé
   Bornes : augev_bornes_ (le nettoyage du lundi, sinon la 1re mélangeuse du lundi).
   Ingéré à l'auge = distribué aux vaches + reste du début − reste de la fin − jeté (refus à la MS de la ration distribuée).
   Efficacité = lait à 7 % (kg) ÷ (MS ingérée à l'auge + concentré réel du robot en MS).
   Ce qu'on ne sait pas reste vide (""), jamais 0. Un trou = chiffre « estimé ». Robot ou lait absent = pas d'efficacité.
   Fonctions d'autres fichiers, toujours gardées : augev_… (Auge.gs), mel_… (Melangeuse.gs), historique_… (Historique.gs),
   effectifs_… (Effectifs.gs), aliments_ms_ (Aliments.gs), kpi… (Kpi.gs). Préfixe réservé : bilan_.
   ===================================================================== */
var BILAN_ONGLET = "Bilan_semaine";
var BILAN_ENTETES = ["lundi", "debut", "fin", "distribue_kg", "reste_debut_kg", "reste_fin_kg", "jete_kg", "ms_ingeree_kg", "vaches_jours",
  "robot_kg_ms", "lait_7_kg", "efficacite", "complet", "trous", "calcule_le"];
/* ce qui, changé, fait une ligne de plus */
var BILAN_CHIFFRES = ["debut", "fin", "distribue_kg", "reste_debut_kg", "reste_fin_kg", "jete_kg", "ms_ingeree_kg", "vaches_jours", "robot_kg_ms", "lait_7_kg", "efficacite", "complet"];
var BILAN_LOT = "VL_BREHAND";
var BILAN_ROBOT_MS = 0.88;   // MS du concentré du robot (comme Kpi.gs)

function mod_bilan_roles_() { return ["kevin", "responsable", "salarie"]; }   // le vrai droit est vérifié dans chaque action
function bilan_voir_(u) {
  var oui = !!u && (u.role === "kevin" || u.role === "admin" || (u.role !== "nutritionniste" && (typeof estResponsableApi_ === "function" ? estResponsableApi_(u) : u.role === "responsable")));
  if (!oui) throw new Error("Cet écran est pour Kevin et les responsables.");
}

/* ---------- outils ---------- */
function bilan_tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function bilan_vide_(v) { return v === undefined || v === null || v === ""; }
function bilan_nombre_(v) {
  if (bilan_vide_(v)) return null;
  var n = typeof v === "number" ? v : Number(String(v).replace(/['\s\u00a0\u202f]/g, "").replace(",", "."));
  return isFinite(n) ? n : null;
}
function bilan_texte_(v) { return bilan_vide_(v) ? "" : String(v).replace(/^'/, "").replace(/\u2060/g, ""); }
function bilan_arrondi_(n, d) { if (n === null || !isFinite(n)) return ""; var f = Math.pow(10, d || 0); return Math.round(n * f) / f; }
function bilan_plus_(iso, n) { return new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
function bilan_date_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : bilan_texte_(v).slice(0, 10); }
function bilan_heure_(v, tz) {
  var s = v instanceof Date ? Utilities.formatDate(v, tz, "HH:mm") : bilan_texte_(v), m = /(?:^|[ T])(\d{1,2}):(\d{2})/.exec(s);
  return m ? ("0" + m[1]).slice(-2) + ":" + m[2] : "";
}
function bilan_fr_(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
function bilan_jours_(liste) { return liste.map(bilan_fr_).join(", "); }
function bilan_norm_(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim(); }
function bilan_eau_(nom) { return /^eau\b/.test(bilan_norm_(nom)); }
/* tout un onglet : [{entête: valeur}] ; onglet absent : [] */
function bilan_lignes_(nom) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues(), ent = v[0];
  return v.slice(1).map(function (r) { var o = {}; ent.forEach(function (e, i) { o[String(e)] = r[i]; }); return o; });
}
/* le lundi demandé ; sans rien : le lundi de la dernière semaine finie */
function bilan_lundi_(v, auj) {
  var jour = bilan_vide_(v) ? "" : String(v);
  if (jour && !(/^\d{4}-\d{2}-\d{2}$/.test(jour) && !isNaN(Date.parse(jour + "T12:00:00Z")) && bilan_plus_(jour, 0) === jour)) throw new Error("Date illisible.");
  var j = jour || bilan_plus_(auj, -7), lundi = bilan_plus_(j, -((new Date(j + "T12:00:00Z").getUTCDay() + 6) % 7));
  if (lundi > auj) throw new Error("Cette semaine n'est pas encore commencée.");
  return lundi;
}

/* ---------- les mélangeuses des vaches : [{id, date, heure, items: [{nom, code, kg, figee, notee}], feuille}] ---------- */
function bilan_melangeuses_(du, au, tz, trous) {
  var charg = bilan_lignes_(typeof MEL_CHARG !== "undefined" ? MEL_CHARG : "Chargements");
  var conso = bilan_lignes_(typeof MEL_CONSO !== "undefined" ? MEL_CONSO : "Consommations_jour");
  var dernieres = typeof mel_dernieresVersions_ === "function" ? mel_dernieresVersions_(charg) : charg;
  var par = Object.create(null), ordre = [];
  var mel = function (id) {
    if (!par[id]) { par[id] = { id: id, fin: null, pesees: [], conso: [] }; ordre.push(id); }
    return par[id];
  };
  dernieres.forEach(function (o) {
    var id = bilan_texte_(o.id_chargement).split("#")[0];
    if (!id) return;
    if (String(o.type) === "fin") { if (!mel(id).fin) mel(id).fin = o; } else if (String(o.type) !== "annulation") mel(id).pesees.push(o);
  });
  conso.forEach(function (o, i) {
    var id = bilan_texte_(o.id_chargement) || "sans-" + i + "-" + bilan_date_(o.date, tz);
    mel(id).conso.push(o);
  });
  var out = [], connues = Object.create(null);
  ordre.forEach(function (id) {
    var x = par[id], fin = x.fin, date = bilan_date_(fin ? fin.date : x.conso.length ? x.conso[0].date : x.pesees[0].date, tz);
    connues[id] = true;
    if (date < du || date > au) return;
    var tournee = bilan_norm_(fin ? fin.tournee : x.conso.length ? x.conso[0].tournee : x.pesees[0].tournee);
    var vl = x.conso.filter(function (c) { return String(c.code_lot) === BILAN_LOT || String(c.code_lot) === "VL_FEUILLE"; });
    if (!vl.length && (x.conso.length || !/^vl/.test(tournee))) return;   // un autre lot (prémix, Plémy)
    if (!vl.length && !fin) {
      if (date < au) trous.push({ texte: "Mélangeuse des vaches du " + bilan_fr_(date) + " pas terminée : elle n'est pas comptée.", ecran: "melangeuse" });
      return;
    }
    var figees = Object.create(null);
    x.pesees.forEach(function (p) {
      var ms = bilan_nombre_(p.ms_figee_pct);
      if (ms > 0) { if (bilan_texte_(p.code_ferme)) figees[bilan_texte_(p.code_ferme)] = ms; figees[bilan_norm_(p.aliment)] = ms; }
    });
    var item = function (nom, code, kg, notee) {
      code = bilan_texte_(code);
      return { nom: String(nom || ""), code: code, kg: kg, figee: (code && figees[code]) || figees[bilan_norm_(nom)] || null, notee: notee };
    };
    var items = vl.map(function (c) { return item(c.aliment, c.code_ferme, bilan_nombre_(c.kg_brut_charge) || 0, bilan_nombre_(c.ms_pct)); });
    if (!vl.length) {   // ligne « fin » seule : les pesées, moins la part donnée à un autre lot
      var total = bilan_nombre_(fin.pese_net_kg), autre = bilan_nombre_(fin.autre_lot_kg) || 0;
      var somme = x.pesees.reduce(function (s, p) { return s + (bilan_nombre_(p.pese_net_kg) || 0); }, 0);
      var part = somme > 0 ? Math.max(0, somme - autre) / somme : 0;
      items = x.pesees.map(function (p) { return item(p.aliment, p.code_ferme, (bilan_nombre_(p.pese_net_kg) || 0) * part, null); });
      if (!(somme > 0) && total > 0) items = [item("aliments non détaillés", "", Math.max(0, total - autre), null)];
      trous.push({ texte: "Mélangeuse du " + bilan_fr_(date) + " sans détail par lot : part des vaches supposée.", ecran: "historique" });
    }
    var heure = fin ? bilan_heure_(fin.debut_distribution, tz) || bilan_heure_(fin.fin_distribution, tz) || bilan_heure_(fin.heure, tz) : "";
    out.push({ id: id, date: date, heure: heure, items: items, feuille: false });
  });
  bilan_feuille_(du, au, tz, trous).forEach(function (m) { if (!m.id || !connues[m.id]) out.push(m); });
  return out;
}
/* l'ancienne feuille (en secours), sans ce qui est déjà dans la base : historique_feuille_ fait le tri */
function bilan_feuille_(du, au, tz, trous) {
  if (typeof historique_base_lue_ !== "function" || typeof historique_feuille_ !== "function") return [];
  var F = historique_feuille_(historique_base_lue_(tz), du, tz);
  if (F === null) { trous.push({ texte: "Ancienne feuille illisible : ses mélangeuses ne sont pas comptées.", ecran: "" }); return []; }
  return F.filter(function (m) { return m.lot === BILAN_LOT && m.date >= du && m.date <= au; }).map(function (m) {
    return { id: m.id, date: m.date, heure: bilan_heure_(m.heure, tz), feuille: true,
      items: m.aliments.map(function (a) { return { nom: a.nom, code: "", kg: a.kg, figee: null, notee: null }; }) };
  });
}
/* MS d'un aliment chargé : la MS figée ; sinon la MS retenue du jour ; sinon celle notée avec la consommation ; sinon null */
function bilan_ms_(item, date, memo) {
  if (bilan_eau_(item.nom)) return 0;
  if (item.figee > 0) return item.figee;
  if (item.code && typeof aliments_ms_ === "function") {
    try { var r = aliments_ms_(item.code, date); if (r && Number(r.ms) > 0) return Number(r.ms); } catch (e) {}
  }
  if (item.notee > 0) return item.notee;
  if (typeof kpiRationMs_ === "function" && typeof kpiCle_ === "function") {
    try { if (!memo.ration) memo.ration = kpiRationMs_().ms; var v = memo.ration[kpiCle_(item.nom)]; if (v > 0) return v; } catch (e2) {}
  }
  return null;
}

/* ---------- l'auge ---------- */
function bilan_borne_(lundi) {
  var b = typeof augev_bornes_ === "function" ? augev_bornes_(lundi) : null;
  return { t: b && b.t ? b.t : lundi + "T00:00", connue: !!(b && b.t), source: b ? b.source : "" };
}
function bilan_evenements_(du, au) { return typeof augev_liste_ === "function" ? augev_liste_(du, au) : []; }
/* le reste de ce lundi en kg (les deux couloirs), ou null. Deux nettoyages : le dernier. */
function bilan_reste_(lundi) {
  var ev = bilan_evenements_(lundi, lundi);
  var net = ev.filter(function (x) { return x.type === "nettoyage"; }).pop();
  var restes = ev.filter(function (x) { return x.type === "reste" && (net ? x.groupe === net.groupe : x.motif === "lundi"); });
  var dernier = {};
  restes.forEach(function (x) { if (x.couloir === "tout") dernier = { tout: x }; else { delete dernier.tout; dernier[x.couloir] = x; } });
  var lus = dernier.tout ? [dernier.tout] : dernier.nord && dernier.sud ? [dernier.nord, dernier.sud] : null;
  if (!lus || lus.some(function (x) { return x.kg === ""; })) return null;
  return lus.reduce(function (s, x) { return s + Number(x.kg); }, 0);
}

/* ---------- le calcul ---------- */
function bilan_calculer_(lundi) {
  var tz = bilan_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), suivant = bilan_plus_(lundi, 7), trous = [], memo = {};
  var finie = auj >= suivant, jours = [];
  for (var i = 0; i < 7; i++) jours.push(bilan_plus_(lundi, i));
  var passes = jours.filter(function (d) { return d < auj; });
  if (!finie) trous.push({ texte: "Semaine pas finie.", ecran: "" });

  /* bornes et nettoyages */
  var b0 = bilan_borne_(lundi), b1 = bilan_borne_(suivant);
  [[lundi, b0], [suivant, b1]].forEach(function (x) {
    if (x[0] > auj || x[1].source === "nettoyage") return;
    trous.push({ texte: "Nettoyage du lundi " + bilan_fr_(x[0]) + " non noté.", ecran: "auge_lundi" });
  });

  /* mélangeuses entre les deux bornes */
  var trousMel = [], toutes = bilan_melangeuses_(lundi, suivant, tz, trousMel), mels = toutes.filter(function (m) {
    if (!m.heure) return m.date >= lundi && m.date < suivant;
    var t = m.date + "T" + m.heure;
    return t >= b0.t && t < b1.t;
  });
  var sans = Object.create(null);
  bilan_lignes_("Jours_sans").forEach(function (o) { if (String(o.lot) === BILAN_LOT) sans[bilan_date_(o.date, tz)] = true; });
  var manquants = passes.filter(function (d) { return !sans[d] && !toutes.some(function (m) { return m.date === d; }); });
  if (manquants.length) trous.push({ texte: "Mélangeuse des vaches non notée : " + bilan_jours_(manquants) + ".", ecran: "historique" });
  trous = trous.concat(trousMel);
  var anciennes = mels.filter(function (m) { return m.feuille; }).map(function (m) { return m.date; });
  if (anciennes.length) trous.push({ texte: "Mélangeuses lues dans l'ancienne feuille : " + bilan_jours_(anciennes) + ".", ecran: "" });
  var distribue = null, msDist = 0, kgSansMs = Object.create(null);
  mels.forEach(function (m) {
    m.items.forEach(function (x) {
      if (!x.kg) return;
      distribue = (distribue || 0) + x.kg;
      var ms = bilan_ms_(x, m.date, memo);
      if (ms === null) kgSansMs[x.nom] = true; else msDist += x.kg * ms / 100;
    });
  });
  var msConnue = distribue > 0 && !Object.keys(kgSansMs).length;
  if (Object.keys(kgSansMs).length) trous.push({ texte: "MS inconnue : " + Object.keys(kgSansMs).join(", ") + ". MS ingérée pas calculée.", ecran: "" });

  /* restes et jeté */
  var resteDebut = bilan_reste_(lundi), resteFin = suivant > auj ? null : bilan_reste_(suivant);
  var sansReste = [];
  if (resteDebut === null) sansReste.push(lundi);
  if (resteFin === null && suivant <= auj) sansReste.push(suivant);
  if (sansReste.length) trous.push({ texte: "Reste à l'auge non noté le " + bilan_jours_(sansReste) + " : compté pareil au début et à la fin.", ecran: "auge_lundi" });
  var jete = 0, jeteConnu = false, aPreciser = [], nbJete = 0;
  bilan_evenements_(lundi, suivant).forEach(function (x) {
    var t = x.date + "T" + x.heure;
    if (x.type !== "jete" || !(t > b0.t && t <= b1.t)) return;
    nbJete++;
    if (x.kg === "") { if (aPreciser.indexOf(x.date) < 0) aPreciser.push(x.date); return; }
    jeteConnu = true; jete += Number(x.kg);
  });
  if (aPreciser.length) trous.push({ texte: "Jeté sans poids (godet à préciser) le " + bilan_jours_(aPreciser) + " : pas retiré.", ecran: "auge_jete" });
  if (nbJete && !jeteConnu) jete = null;

  var msIngeree = null;
  if (msConnue) {
    var ecart = resteDebut !== null && resteFin !== null ? resteDebut - resteFin : 0;
    msIngeree = msDist + (ecart - (jete || 0)) * msDist / distribue;
    if (!(msIngeree > 0)) { msIngeree = null; trous.push({ texte: "Restes et jeté plus grands que le distribué : à vérifier.", ecran: "auge_lundi" }); }
  }

  /* vaches-jours : l'effectif de chaque matin */
  var lignesEff = typeof effectifs_lignes_ === "function" ? effectifs_lignes_() : null, effectifs = {}, sansEff = [];
  var notes = Object.create(null);   // à défaut : les vaches notées avec la mélangeuse du jour
  bilan_lignes_(typeof MEL_CONSO !== "undefined" ? MEL_CONSO : "Consommations_jour").forEach(function (o) {
    var n = bilan_nombre_(o.animaux), d = bilan_date_(o.date, tz);
    if (String(o.code_lot) === BILAN_LOT && n > 0) notes[d] = n;
  });
  passes.forEach(function (d) {
    var e = typeof effectifs_lot_ === "function" ? effectifs_lot_(BILAN_LOT, d, lignesEff) : null;
    if (e && !e.ancien && (e.source === "main" || e.source === "horizon") && e.effectif > 0) { effectifs[d] = e.effectif; return; }
    sansEff.push(d);
    if (notes[d]) effectifs[d] = notes[d]; else if (e && e.effectif > 0) effectifs[d] = e.effectif;
  });
  if (sansEff.length) trous.push({ texte: "Effectif des vaches non noté le matin : " + bilan_jours_(sansEff) + ".", ecran: "" });
  var connus = Object.keys(effectifs), vachesJours = null;
  if (connus.length && passes.length) vachesJours = connus.reduce(function (s, d) { return s + effectifs[d]; }, 0) * passes.length / connus.length;

  /* robot réel et lait à 7 % : « KPI – jours » */
  var kpi = typeof kpiLireTable_ === "function" ? kpiLireTable_().jours : {};
  var densite = typeof kpiDensite_ === "function" ? kpiDensite_() : 1.03;
  var robot = 0, lait = 0, sansRobot = [], sansLait = [], laitEstime = [];
  jours.forEach(function (d) {
    var j = kpi[d] || {}, v = j.v || {};
    /* un export des traites où il manque trop de vaches ne compte pas */
    if (v.conc_100 > 0 && v._csv_lait_kg > 0 && v._csv_vaches > 0 && !(effectifs[d] && v._csv_vaches < 0.9 * effectifs[d])) robot += v.conc_100 / 100 * v._csv_lait_kg * BILAN_ROBOT_MS;
    else sansRobot.push(d);
    if (v.lait_l > 0 && v.mg > 0 && v.mp > 0) { lait += v.lait_l * densite * (v.mg + v.mp) / 7; if (j.statut === "estimé") laitEstime.push(d); }
    else sansLait.push(d);
  });
  if (sansRobot.length) trous.push({ texte: "Concentré du robot absent : " + bilan_jours_(sansRobot) + ". Efficacité pas affichée.", ecran: "" });
  if (sansLait.length) trous.push({ texte: "Lait ou taux absent : " + bilan_jours_(sansLait) + ". Efficacité pas affichée.", ecran: "" });
  if (laitEstime.length) trous.push({ texte: "Lait estimé : " + bilan_jours_(laitEstime) + ".", ecran: "" });
  var robotKg = sansRobot.length ? null : robot, lait7 = sansLait.length ? null : lait;
  var efficacite = finie && robotKg !== null && lait7 !== null && msIngeree !== null ? lait7 / (msIngeree + robotKg) : null;

  var o = {
    lundi: lundi, debut: b0.connue ? b0.t : "", fin: b1.connue ? b1.t : "",
    distribue_kg: bilan_arrondi_(distribue, 1), reste_debut_kg: bilan_arrondi_(resteDebut, 1), reste_fin_kg: bilan_arrondi_(resteFin, 1),
    jete_kg: bilan_arrondi_(jete, 1), ms_ingeree_kg: bilan_arrondi_(msIngeree, 1), vaches_jours: bilan_arrondi_(vachesJours, 0),
    robot_kg_ms: bilan_arrondi_(robotKg, 1), lait_7_kg: bilan_arrondi_(lait7, 1), efficacite: bilan_arrondi_(efficacite, 2),
    complet: trous.length ? "non" : "oui"
  };
  o.trous = trous.map(function (t) { return t.texte; });
  o.pistes = trous.map(function (t) { return t.ecran; });   // même ordre que « trous » : l'écran du rattrapage, ou ""
  o.ms_vache = o.ms_ingeree_kg !== "" && vachesJours > 0 ? bilan_arrondi_(msIngeree / vachesJours, 2) : "";
  o.robot_ms_vache = o.robot_kg_ms !== "" && vachesJours > 0 && passes.length === 7 ? bilan_arrondi_(robotKg / vachesJours, 2) : "";
  o.finie = finie;
  return o;
}

/* ---------- la base ---------- */
function bilan_derniere_(lundi) {
  var tz = bilan_tz_();
  return bilan_lignes_(BILAN_ONGLET).filter(function (o) { return bilan_date_(o.lundi, tz) === lundi; }).pop() || null;
}
function bilan_change_(avant, o) {
  if (!avant) return true;
  return BILAN_CHIFFRES.some(function (c) {
    var a = avant[c], b = o[c];
    if (typeof b === "number") return bilan_nombre_(a) === null || Math.abs(bilan_nombre_(a) - b) > 1e-6;
    return bilan_texte_(a) !== String(b);
  });
}
function bilan_ajouter_(o) {
  var sh = ongletApi_(BILAN_ONGLET, BILAN_ENTETES), large = sh.getLastColumn();
  var ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0].map(String) : [];
  var manque = BILAN_ENTETES.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    if (typeof sh.getMaxColumns === "function" && sh.getMaxColumns() < large + manque.length) sh.insertColumnsAfter(sh.getMaxColumns(), large + manque.length - sh.getMaxColumns());
    sh.getRange(1, large + 1, 1, manque.length).setValues(typeof casesApi_ === "function" ? casesApi_([manque]) : [manque]).setFontWeight("bold");
    ent = ent.concat(manque);
  }
  var ligne = ent.map(function (e) { return o[e] === undefined ? "" : o[e]; });
  sh.appendRow(typeof casesApi_ === "function" ? casesApi_([ligne])[0] : ligne);
}
/* la réponse : la semaine, et ce qui est déjà gardé */
function bilan_reponse_(o, avant) {
  var tz = bilan_tz_();
  o.garde = {
    le: avant ? (avant.calcule_le instanceof Date ? Utilities.formatDate(avant.calcule_le, tz, "yyyy-MM-dd HH:mm") : bilan_texte_(avant.calcule_le)) : "",
    change: o.finie && bilan_change_(avant, o)
  };
  return o;
}

/* ---------- actions ---------- */
function mod_bilan_semaine_(u, p) {
  bilan_voir_(u);
  var lundi = bilan_lundi_(p && p.lundi, Utilities.formatDate(new Date(), bilan_tz_(), "yyyy-MM-dd"));
  return bilan_reponse_(bilan_calculer_(lundi), bilan_derniere_(lundi));
}
function mod_bilan_garder_(u, p) {
  bilan_voir_(u);
  if (!p || !p._ecriture || typeof p.id !== "string" || !/^[A-Za-z0-9_-]{6,60}$/.test(p.id)) throw new Error("Saisie incomplète : recommence.");
  var m = new Date(), tz = bilan_tz_(), lundi = bilan_lundi_(p.lundi, Utilities.formatDate(m, tz, "yyyy-MM-dd"));
  var o = bilan_calculer_(lundi), avant = bilan_derniere_(lundi);
  if (o.finie && bilan_change_(avant, o)) {
    var ligne = {};
    BILAN_ENTETES.forEach(function (e) { ligne[e] = o[e]; });
    ligne.lundi = "'" + lundi;
    ligne.debut = o.debut ? "'" + o.debut : "";
    ligne.fin = o.fin ? "'" + o.fin : "";
    ligne.trous = o.trous.join(" | ").slice(0, 45000);
    ligne.calcule_le = m;
    bilan_ajouter_(ligne);
    if (typeof journalApi_ === "function") journalApi_(u, "bilan.garder", "semaine du " + lundi + " : MS ingérée " +
      (avant ? bilan_texte_(avant.ms_ingeree_kg) || "inconnue" : "rien") + " → " + (o.ms_ingeree_kg === "" ? "inconnue" : o.ms_ingeree_kg) + " kg");
    avant = ligne;
  }
  return bilan_reponse_(o, avant);
}
