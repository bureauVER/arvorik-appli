/* =====================================================================
   Module Mélangeuse (v0.4) – côté base de la ferme (aucun prix, aucune donnée de la ferme dans ce fichier :
   les vraies valeurs sont dans les réglages de la base et dans les propriétés du script).
   La ration vient du Sheet « Logiciel mélangeuse ARVORIK » en LECTURE SEULE :
   onglets Ration_100, Pesee_VL, Réglages génisses, Réglage Plémy (et, pour les heures,
   l'effectif et les MS : Réglage vache, Analyse MS). Ce fichier n'écrit JAMAIS dans ce Sheet :
   seulement getValues(), aucune écriture.
   Écrit dans la base de construction : Chargements, Consommations_jour, Plans validés,
   Chauffeur du jour, Bouses, MS_fourrages. Photos : Drive « Arvorik – photos appli / Mélangeuse ».
   Actions (socle : action « melangeuse.<action> ») :
     plan (v0.6.5 : + prete), valider, chauffeur, pesee, corriger (v0.6.4), fin, bouses, ms, semaine (v0.6.5 : Kevin, responsable)
   v0.4 : temps de chargement et de mélange de référence = médiane de l'historique sans les extrêmes (R3,
   alim_medianeTronquee_) ; validation au plus tard 8 h 30 (R8) ; chauffeur et rôles du jour lus dans le
   planning de Kevin, en LECTURE SEULE (R7, propriété de script PLANNING_URL) ; repli sur le choix manuel.
   v0.6.4 : une pesée se corrige ou s'annule (action corriger) : une ligne EN PLUS (type « correction » / « annulation »), la pesée
   d'origine reste telle quelle ; à la lecture, la plus grande version de chaque aliment compte seule (mel_vlFaitsJour_).
   ===================================================================== */
var MEL_VERSION = "0.7.3";   // rendue par l'API dans versions.melangeuse : vérifie que ce fichier-ci est bien celui en ligne
/* Identifiant du Sheet en service (lecture seule) : propriété de script MEL_SHEET_ID (jamais dans le code : dépôt public). */
var MEL_CHARG = "Chargements";
var MEL_CONSO = "Consommations_jour";
var MEL_PLANS = "Plans validés";
var MEL_CHAUF = "Chauffeur du jour";
var MEL_BOUSES = "Bouses";
var MEL_MS = "MS_fourrages";
var MEL_ENT_CHARG = ["horodatage", "date", "heure", "type", "id_chargement", "tournee", "chauffeur", "ordre", "code_ferme", "aliment", "code_lot",
  "cible_kg", "lu_photo_kg", "saisi_kg", "lecture", "pese_net_kg", "ecart_pct", "tolerance_pct", "hors_tolerance", "corrige", "photo", "raison_sans_photo",
  "exemple_choisi", "ration", "debut", "fin_chargement", "fin_distribution", "duree_chargement_min", "duree_melange_min", "duree_totale_min", "facteur_refus", "note_refus", "etapes", "animaux",
  "debut_distribution", "duree_distribution_min", "pause_min", "autre_lot", "autre_lot_kg",   // v0.5.9
  "marque", "origine", "auge_avant", "auge_chauffe",   // v0.6.4 : toujours à la fin
  "confiance", "cas", "lu_tel_kg",   // v0.6.7 : lecture de la photo : confiance du téléphone, cas A à D, chiffre lu par le téléphone (même pas montré)
  "nb_aliments",   // v0.6.7 : combien d'aliments en tout dans cette mélangeuse (pour dire « pas finie »)
  /* refonte rations, vague 2 (contrat V2 § a) : toujours à la fin, vides pour un téléphone d'avant */
  "mode_calcul", "total_demande_kg", "objectif_fin", "reste_nord_h", "reste_sud_h", "reste_confirme_kg", "plafond_prevu_kg", "plafond_max_kg", "kg_nord", "kg_sud",
  "origine_norme", "heure_estimee", "date_saisie_reelle", "cible_depart_kg", "ms_figee_pct", "version_ration", "source_ration", "auteur", "commande_id"];
var MEL_ENT_CONSO = ["date", "code_lot", "lot", "code_ferme", "aliment", "kg_brut_charge", "jours_couverts", "kg_brut_jour", "ms_pct", "kg_ms_jour",
  "animaux", "kg_brut_animal_j", "id_chargement", "tournee", "source", "date_maj"];
var MEL_ENT_PLANS = ["horodatage", "date", "heure", "prenom", "decision", "commentaire", "proposition", "plan_json"];
var MEL_ENT_CHAUF = ["horodatage", "date", "prenom", "choisi_par"];
var MEL_ENT_BOUSES = ["horodatage", "date", "heure", "prenom", "code_lot", "niveau", "photo", "raison_sans_photo", "exemple_choisi"];
var MEL_ENT_MS = ["horodatage", "date", "heure", "prenom", "code_ferme", "fourrage", "vide_g", "frais_g", "sec_g", "ms_pct", "ms_en_vigueur_pct",
  "ecart_points", "chiffre_lu", "photo", "raison_sans_photo"];
/* v0.6.5 : lecture stricte (seulement ces lots) */
var MEL_LOTS = Object.assign(Object.create(null), { VL_BREHAND: "Vaches laitières", PREPA: "Prépa vêlage", TAR_MAGUELO: "Maguelo taries", GEN_HANGAR: "Génisses hangar", GEN_PLEMY: "Génisses Plémy", BOX2: "Box 2", BOX3: "Box 3" });
/* codes de lot de la feuille « Réglages génisses » (colonnes K et L) → codes partagés */
var MEL_LOT_FEUILLE = { hangar: "GEN_HANGAR", maguelo: "TAR_MAGUELO", box2: "PREPA", box3: "PREPA", velage: "PREPA", prepa: "PREPA" };
/* Codes ferme de secours si la colonne Code du Sheet est vide : réglage « melangeuse.codes_secours »
   (JSON {"nom de l'aliment en minuscules": "A123"}), rempli dans la base ; rien ici (dépôt public). */
function mel_codesSecours_() {
  var v = mel_reglage_("melangeuse.codes_secours", "");
  if (v && typeof v === "object") return v;
  try { return JSON.parse(String(v || "{}")) || {}; } catch (e) { return {}; }
}
/* Personnes proposées comme chauffeur : celles du socle (onglet Personnes), sauf les nutritionnistes. */
function mel_personnes_() {
  if (typeof personnesApi_ !== "function") return [];
  try { return personnesApi_(false).filter(function (x) { return x.role !== "nutritionniste"; }).map(function (x) { return x.prenom; }); } catch (e) { return []; }
}

/* ---------- actions ---------- */
function mod_melangeuse_plan_(u, p) {
  var tz = mel_tz_(), now = new Date(), auj = Utilities.formatDate(now, tz, "yyyy-MM-dd");
  var code = null;   // v0.7.3 (CodeRation.gs) : le code de la ration, calculé AVANT de la lire
  if (typeof coderation_ === "function") try { code = coderation_(tz, auj).code; } catch (e) {}
  var f = mel_lireFeuille_(), planFeuille = mel_construirePlan_(f);
  var limite = String(mel_reglage_("melangeuse.heure_limite", "08:30")), sans = String(mel_reglage_("melangeuse.sans_validation", "veille"));
  var nowMin = Number(Utilities.formatDate(now, tz, "H")) * 60 + Number(Utilities.formatDate(now, tz, "m"));
  var lim = /^(\d{1,2}):(\d{2})$/.exec(limite), limMin = lim ? Number(lim[1]) * 60 + Number(lim[2]) : 510;

  var vals = mel_lignes_(MEL_PLANS, 200), duJour = null, derniereOk = null;
  vals.forEach(function (o) {
    var d = mel_dateStr_(o.date, tz);
    if (d === auj) duJour = o;
    if (String(o.decision) === "Validée" && d < auj) derniereOk = o;
  });
  var tournees = planFeuille.tournees, validation;
  if (duJour && String(duJour.decision) === "Validée") {
    validation = { etat: "validee", par: String(duJour.prenom), a: mel_heureStr_(duJour.heure, tz), compoChangee: mel_compoChangee_(duJour, f) };
    /* v0.5 : Kevin a validé la ration CALCULÉE (effectif Horizon, nouvelle MS) : on charge celle-là */
    try { var sj = JSON.parse(String(duJour.plan_json || "{}")); if (sj.choix === "calculee" && sj.tournees && sj.tournees.length) { tournees = sj.tournees; validation.choix = "calculee"; validation.changements = sj.changements || []; } } catch (e) {}
  } else if (duJour && nowMin < limMin) {
    validation = { etat: "refusee", par: String(duJour.prenom), a: mel_heureStr_(duJour.heure, tz), commentaire: String(duJour.commentaire || "") };
  } else if (nowMin < limMin) {
    validation = { etat: "attente" };
  } else if (sans === "attendre") {
    validation = { etat: "attendre" };
  } else if (derniereOk) {
    validation = { etat: "veille", dateRation: mel_dateStr_(derniereOk.date, tz) };
    tournees = mel_planVeille_(derniereOk, f, planFeuille);
  } else {
    validation = { etat: "aucune" };
  }
  if (duJour && String(duJour.decision) !== "Validée" && nowMin >= limMin) validation.refuseeCeMatin = String(duJour.decision);

  /* v0.5.6 : ration VL calculée par l'appli (base validée × refus), sans validation chaque jour */
  var refusJ = (typeof refus_duJour_ === "function") ? refus_duJour_(tz, false) : {}, vl = null, faits = mel_faitsDuJour_(tz);
  if (mel_vlActif_()) {
    try {
      var calc = mel_vlCalcul_(f, tz, refusJ);
      vl = calc.vl;
      tournees = calc.tournees.concat(planFeuille.tournees.filter(function (t) { return String(t.id).indexOf("VL") !== 0; }));
      validation = { etat: "auto" };
      calc.tournees.forEach(function (t) {
        if (!t.faitAilleurs) return;
        var app = faits[t.id] || (t.faitAilleurs.source === "appli" ? (faits.VL || faits.VL1 || faits.VL2) : null);
        faits[t.id] = app && t.faitAilleurs.source === "appli" ? app : { chauffeur: t.faitAilleurs.chauffeur || "?", fin: t.faitAilleurs.heure || "", duree: 0, hors: 0, source: t.faitAilleurs.source, total: t.faitAilleurs.total };
        faits[t.id].total = t.faitAilleurs.total; faits[t.id].source = t.faitAilleurs.source;
      });
      calc.tournees.forEach(function (t) { if (!t.faitAilleurs) delete faits[t.id]; });   // v0.7.3 : VL 2 faite avant VL 1 ne fait pas aussi VL 1
    } catch (e) { vl = { erreur: String(e.message || e).slice(0, 300) }; }
  }
  if (f.analysesErreur && vl && vl.avertissements) vl.avertissements.push("Onglet « Analyse MS » illisible : la ration garde ses matières sèches, les nouvelles mesures ne sont pas prises. Préviens Kevin.");   // v0.6.4
  if (vl && vl.prepa && typeof prepa_prevenir_ === "function") prepa_prevenir_(vl.prepa, auj);   // v0.6.8 : un box pas rempli ou compté il y a trop longtemps

  if (typeof lots_tournees_ === "function") tournees = lots_tournees_(tournees, tz, auj);   // refonte : le prémix et Plémy commandés
  tournees.forEach(function (t) { if (t.commandeLot) delete faits[t.id]; });   // un prémix fait ce matin ne cache pas la nouvelle commande
  mel_alertePrepaPremix_(f, tournees, auj);
  if (vl && vl.planningDit && mel_estKevin_(u || {})) Object.defineProperty(vl, "planningDit", { enumerable: true });   // Kevin seul
  if (vl && vl.avertissements && !mel_estKevin_(u || {})) vl.avertissements = vl.avertissements.filter(function (x) { return String(x).indexOf("avant ton changement") < 0; });
  mel_poserRemplacants_(f, tournees);
  if (f.sourceRation === "feuille" && vl && vl.avertissements) vl.avertissements.push("Ancienne feuille : la ration enregistrée dans l'appli n'est pas utilisée (" + String(f.pourquoiFeuille || "raison inconnue") + ").");
  var rv = f.reglageVache, ch = mel_chauffeurInfo_(), rj = null;
  if (u && (u.role === "kevin" || u.role === "admin")) { try { rj = mel_rationDuJour_(f, planFeuille, tz); } catch (e) { rj = { erreur: String(e.message || e).slice(0, 200) }; } }
  var prete = mel_prete_(tournees, faits, ch.prenom, refusJ, validation, vl);
  if (prete) prete = mel_enCours_(prete, tz, auj, vl && vl.pasFinies, "", mel_lignesDeTournee_(tournees, faits, prete.tournee, mel_lignes_(MEL_CHARG, 300)));
  var plan = {
    rationJour: rj,
    date: auj, heure: Utilities.formatDate(now, tz, "HH:mm"), source: "Logiciel mélangeuse ARVORIK (lecture seule)",
    validation: validation, tournees: tournees, ration: f.ration100,
    vaches: rv.vaches, pct: rv.pct, rumination: rv.rumination, bousesFeuille: rv.bouses,
    chauffeur: ch.prenom, chauffeurVeille: ch.veille, chauffeurSource: ch.source, roles: ch.roles, rolesSource: ch.rolesSource,
    personnes: mel_personnes_(), tempsRef: mel_tempsReference_(),
    refus: refusJ, vl: vl,
    faits: faits, bouses: mel_bousesDuJour_(tz),
    prete: prete,
    ms: { jours: String(mel_reglage_("melangeuse.ms_jours", "1,4")), fourrages: f.analyses, faites: mel_msDuJour_(tz) },
    ms_alerte: mel_msAlerte_(f)
  };
  var commencees = mel_commencees_(tournees, faits, tz, auj, vl && vl.pasFinies);   // même sans chauffeur du jour choisi
  if (Object.keys(commencees).length) plan.commencees = commencees;
  if (f.sourceRation) { plan.sourceRation = f.sourceRation; plan.versionRation = f.versionRation || ""; }
  if (code) plan.code = code;
  return plan;
}

/* v0.7.3 (B3) : le prémix de l'ancienne feuille porte encore une part box 2 ou 3, alors que ces vaches ont la ration des vaches. */
function mel_alertePrepaPremix_(f, tournees, auj) {
  try {
    if (typeof lots_modeBox3_ !== "function" || !lots_deux_(auj) || lots_modeBox3_(auj) !== "vl") return;
    if (!((f.premix || {}).lots || []).some(function (l) { return l.code === "PREPA" && Number(l.premix) > 0; })) return;
    var phrase = "Box 2 et 3 : ils ont déjà la ration des vaches. Ne leur donne pas de prémix. Préviens Kevin.";
    (tournees || []).forEach(function (t) { if (String(t.id) === "PREMIX" && !t.commandeLot) t.alerte = (t.alerte ? t.alerte + " " : "") + phrase; });
  } catch (e) {}   // jamais bloquant
}

/* v0.6.5 : « Ta mélangeuse est prête » : la prochaine mélangeuse des vaches laitières, pour le chauffeur du jour.
   sure = false (« provisoire ») tant que les refus des vaches laitières ne sont pas notés ou que la ration attend Kevin ;
   cause = "refus" | "validation" (les deux manquent : "refus", à faire en premier), null si sure.
   null : rien à charger, déjà faite, chauffeur inconnu, ration pas calculée, ou Kevin a demandé d'attendre. */
function mel_prete_(tournees, faits, chauffeur, refus, validation, vl) {
  var etat = (validation || {}).etat, t = null;
  if (!chauffeur || etat === "attendre" || etat === "refusee" || (vl && vl.erreur)) return null;
  (tournees || []).forEach(function (x) { if (!t && /^VL/.test(String(x.id)) && !x.faitAilleurs && !(faits || {})[x.id] && (x.lignes || []).length) t = x; });
  var cause = t && t.commande ? null : !(refus && refus.VL_BREHAND) ? "refus" : etat === "attente" ? "validation" : null;
  return t ? { pour: String(chauffeur), tournee: t.id, sure: !cause, cause: cause } : null;
}

/* v0.6.7 : la mélangeuse de la carte a déjà des pesées au serveur (autre téléphone, autre personne) : prete.commencee = {id, par, heure (1re pesée)}.
   Même règle que mel_vlFaitsJour_ : pas finie, dernière pesée de moins de 45 min. Pesées annulées : pas comptées. Le reste de prete ne change pas.
   Arrêtée depuis plus longtemps avec des aliments qui manquent (pasFinies) : prete.commencee = {id, par, heure, pasFinie: {n, sur, kg}}. */
function mel_enCours_(prete, tz, auj, pasFinies, qui, lignes) {
  if (!prete) return prete;
  var par = Object.create(null), fini = Object.create(null), now = mel_min_(Utilities.formatDate(new Date(), tz, "HH:mm")), der = null;
  mel_dernieresVersions_((lignes || mel_lignes_(MEL_CHARG, 300)).filter(function (o) { return mel_dateStr_(o.date, tz) === auj && (qui ? String(o.tournee) === qui : /^VL/.test(String(o.tournee))); })).forEach(function (o) {
    var id = String(o.id_chargement || "").replace(/^'/, "").split("#")[0], h = mel_heureStr_(o.heure, tz);
    if (String(o.type) === "fin") { fini[id] = true; return; }
    if (String(o.type) === "annulation" || mel_min_(h) === null) return;
    var x = par[id] || (par[id] = { id: id, par: String(o.chauffeur || ""), heure: h, dernier: h });
    if (h < x.heure) x.heure = h; if (h > x.dernier) x.dernier = h;
  });
  for (var k in par) if (!fini[k] && now - mel_min_(par[k].dernier) < 45 && (!der || par[k].dernier > der.dernier)) der = par[k];
  if (der) prete.commencee = { id: der.id, par: der.par, heure: der.heure };
  else if (pasFinies && pasFinies.length) { var y = pasFinies[pasFinies.length - 1]; prete.commencee = { id: y.id, par: y.par, heure: y.heure, pasFinie: { n: y.n, sur: y.sur, kg: y.kg } }; }
  return prete;
}

/* Deux téléphones sur la même mélangeuse : {tournee: commencee} pour chaque mélangeuse commencée et pas finie, chauffeur du jour choisi ou pas.
   Vaches : chaque mélangeuse à faire a les siennes (v0.7.3) ; les autres tournées : la leur. */
function mel_commencees_(tournees, faits, tz, auj, pasFinies) {
  var out = {}, lignes = mel_lignes_(MEL_CHARG, 300), vaches = false;
  (tournees || []).forEach(function (t) {
    var vl = /^VL/.test(String(t.id));
    if (t.faitAilleurs || (faits || {})[t.id]) return;
    var c = mel_enCours_({}, tz, auj, vl && !vaches ? pasFinies : null, vl ? "" : String(t.id), vl ? mel_lignesDeTournee_(tournees, faits, t.id, lignes) : lignes).commencee;
    if (vl) vaches = true;
    if (c) out[t.id] = c;
  });
  return out;
}
/* Les pesées des vaches qui reviennent à la mélangeuse « id » encore à faire : celle de sa commande, sinon celle de son nom de
   tournée, sinon la première à faire. Les lignes « fin » sont toutes gardées. */
function mel_lignesDeTournee_(tournees, faits, id, lignes) {
  var aFaire = (tournees || []).filter(function (t) { return /^VL/.test(String(t.id)) && !t.faitAilleurs && !(faits || {})[t.id]; });
  if (aFaire.length < 2) return lignes;
  var num = function (o) { return String(o.id_chargement || "").replace(/^'/, "").split("#")[0]; }, a = Object.create(null);
  lignes.forEach(function (o) {
    if (String(o.type) === "fin") return;
    var t = aFaire.filter(function (x) { return x.commande && x.commande.id === String(o.commande_id || ""); })[0] || aFaire.filter(function (x) { return x.id === String(o.tournee); })[0];
    if (t || !a[num(o)]) a[num(o)] = (t || aFaire[0]).id;
  });
  return lignes.filter(function (o) { return String(o.type) === "fin" || a[num(o)] === id; });
}

/* v0.6.5 : la semaine de Kevin : une étiquette par mélangeuse finie (ligne « fin » de Chargements, toutes tournées). Lecture seule. */
var MEL_SEMAINE_JOURS_MAX = 31;
function mod_melangeuse_semaine_(u, p) {
  if (!mel_peutChoisirMel2_(u)) throw new Error("Cet écran est pour Kevin et les responsables.");
  var tz = mel_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), iso = /^\d{4}-\d{2}-\d{2}$/;
  var bon = function (d) { return iso.test(String(d)) && !isNaN(Date.parse(d + "T12:00:00Z")); };
  var au = bon(p.au) ? String(p.au) : auj, du = bon(p.du) ? String(p.du) : mel_isoPlus_(au, -6);
  if (du > au) throw new Error("Dates à l'envers : du " + du + " au " + au + ".");
  if (mel_jours_(du, au) >= MEL_SEMAINE_JOURS_MAX) throw new Error(MEL_SEMAINE_JOURS_MAX + " jours au plus.");
  var lignes = mel_lignesDepuis_(MEL_CHARG, du, tz), parId = Object.create(null), vus = Object.create(null), parJour = {};
  mel_dernieresVersions_(lignes).forEach(function (o) {
    if (String(o.type) === "fin") return;
    var id = String(o.id_chargement || "").split("#")[0]; if (id) (parId[id] = parId[id] || []).push(o);
  });
  var compte = { total: 0, pesee: 0, declaree: 0, reprise: 0, autre: 0 }, cles = { "pesée": "pesee", "déclarée": "declaree", "reprise": "reprise" };
  lignes.forEach(function (o) {
    var d = mel_dateStr_(o.date, tz), ref = String(o.id_chargement || "");
    if (String(o.type) !== "fin" || d < du || d > au || (ref && vus[ref])) return;
    if (ref) vus[ref] = true;
    var al = parId[ref.split("#")[0]] || [], e = mel_etiquette_(o, al);
    var corr = al.filter(function (x) { return String(x.origine) === MEL_APRES_FIN; }).length, total = !corr && Number(o.pese_net_kg) || al.reduce(function (a, x) { return a + (Number(x.pese_net_kg) || 0); }, 0);
    (parJour[d] = parJour[d] || []).push({ tournee: String(o.tournee || ""), etiquette: e, par: String(o.chauffeur || ""),
      heure: mel_heureStr_(o.debut_distribution, tz) || mel_heureStr_(o.fin_distribution, tz) || mel_heureStr_(o.heure, tz),
      total: Math.round(total), tapes: e === "pesée" ? al.filter(mel_tape_).length : 0 });
    var nd = al.filter(function (x) { return String(x.type) !== "annulation" && Number(x.pese_net_kg) > 0 && String(x.marque) === "déclaré"; }), der = parJour[d][parJour[d].length - 1];
    if (nd.length) { der.id = ref.split("#")[0]; der.declare = nd.map(function (x) { return { ordre: Number(x.ordre), aliment: String(x.aliment), kg: Math.round(Number(x.pese_net_kg)), n: Number(String(x.id_chargement).split("#")[2] || 0) + 1 }; }); }   // lesquels ; n : la correction suivante
    if (corr) der.corriges = corr;
    if (e === "pesée" && nd.length) der.declares = nd.length;   // v0.6.7 : aliments déclarés dans une mélangeuse pesée
    compte.total++; compte[cles[e] || "autre"]++;
  });
  var jours = [];
  for (var j = du; j <= au && j <= auj; j = mel_isoPlus_(j, 1)) {   // les jours à venir ne sont pas rendus ; un jour sans mélangeuse : liste vide
    jours.push({ date: j, chargements: (parJour[j] || []).sort(function (a, b) { var x = mel_min_(a.heure), y = mel_min_(b.heure); return (x === null ? 9999 : x) - (y === null ? 9999 : y); }) });
  }
  return { du: du, au: au, jours: jours, compte: compte };
}
/* D'où viennent les kilos : « origine » si elle est remplie ; sinon des lignes d'aliments = pesée ; sinon « manuel » ou « repris par Claude »
   = reprise. Rien de tout ça : « à vérifier » (on ne devine pas). */
function mel_etiquette_(fin, aliments) {
  var o = mel_norm_(fin.origine);
  if (/^pes/.test(o)) return "pesée";
  if (/^declar/.test(o)) return "déclarée";
  if (/^repri/.test(o)) return "reprise";
  if (aliments.length) return "pesée";
  if (/^\s*manuel/i.test(String(fin.ration || ""))) return "reprise";
  for (var k in fin) if (typeof fin[k] === "string" && /repris(e|es)?\s+par\s+claude/i.test(fin[k])) return "reprise";
  return "à vérifier";
}
/* Poids tapé à la main (dernière version de l'aliment). Avant la v0.6.4, sans marque : rien n'a été lu sur la photo, ou le poids lu a été corrigé. */
function mel_tape_(o) {
  if (String(o.type) === "annulation" || !(Number(o.pese_net_kg) > 0) || String(o.origine) === MEL_APRES_FIN) return false;
  var m = mel_marque_({ marque: o.marque, exemple: o.exemple_choisi });
  if (m) return m !== "lu" && m !== "déclaré";
  return o.saisi_kg !== "" && o.saisi_kg !== undefined && (o.lu_photo_kg === "" || o.lu_photo_kg === undefined || String(o.corrige) === "oui");
}
/* Les lignes d'un onglet depuis une date : on lit la fin de l'onglet, de plus en plus loin, jusqu'à 20 lignes de suite plus vieilles que « du ». */
function mel_lignesDepuis_(nom, du, tz) {
  for (var n = 400; ; n *= 3) {
    var l = mel_lignes_(nom, n);
    if (l.length < n || l.slice(0, 20).every(function (o) { return mel_dateStr_(o.date, tz) < du; })) return l;
  }
}

function mod_melangeuse_valider_(u, p) {
  if (!(u.role === "kevin" || u.role === "admin")) throw new Error("Seul Kevin valide la ration.");
  var d = String(p.decision || "");
  if (["Validée", "À modifier", "Refusée"].indexOf(d) < 0) throw new Error("Décision inconnue.");
  var f = mel_lireFeuille_(true), plan = mel_construirePlan_(f), tz = mel_tz_(), m = new Date();
  /* v0.5 : Kevin choisit la ration de la feuille ou la ration CALCULÉE par l'appli (effectif Horizon, nouvelle MS) */
  var choix = p.choix === "calculee" ? "calculee" : "feuille", rj = choix === "calculee" ? mel_rationDuJour_(f, plan, tz) : null;
  if (rj && !rj.change) choix = "feuille";
  var instantane = JSON.stringify({ ration100: f.ration100, vaches: f.reglageVache.vaches, pct: f.reglageVache.pct, tournees: choix === "calculee" ? rj.tournees : plan.tournees,
    choix: choix, changements: rj ? rj.changements : [], ration100Calculee: rj ? rj.ration100 : null });
  mel_ajouter_(MEL_PLANS, MEL_ENT_PLANS, {
    horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(m, tz, "HH:mm"), prenom: u.prenom,
    decision: d, commentaire: String(p.commentaire || "").slice(0, 500), proposition: (String(p.proposition || "") + (choix === "calculee" ? " · ration calculée" : "")).slice(0, 500), plan_json: instantane.slice(0, 49000)
  });
  mel_journal_(u, "validation ration", d + (choix === "calculee" ? " (ration calculée)" : "") + (p.commentaire ? " : " + p.commentaire : ""));
  return mod_melangeuse_plan_(u, {});
}

function mod_melangeuse_chauffeur_(u, p) {
  var pr = String(p.prenom || "").trim();
  if (!pr || pr.length > 40) throw new Error("Prénom du chauffeur manquant.");
  if (pr !== u.prenom && !(u.role === "kevin" || u.role === "admin")) throw new Error("Seul Kevin choisit le chauffeur d'un autre.");
  var tz = mel_tz_(), m = new Date();
  mel_ajouter_(MEL_CHAUF, MEL_ENT_CHAUF, { horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), prenom: pr, choisi_par: u.prenom });
  mel_journal_(u, "chauffeur du jour", pr);
  return mod_melangeuse_plan_(u, {});
}

/* v0.6.4 : heure du geste. Une saisie gardée sur le téléphone et envoyée le lendemain compte pour le jour où elle a été faite.
   _cree = heure du geste, _envoi = heure de l'envoi (même horloge) : leur écart ne dépend pas d'un téléphone mal réglé.
   Écart négatif ou de plus de 30 jours : pas croyable, on prend l'heure du serveur. */
function mel_quandGeste_(p, m) {
  var c = Number(p && p._cree), e = Number(p && p._envoi), age = (e > 0 ? e : m.getTime()) - c;
  return c > 0 && age >= 0 && age < 30 * 864e5 ? new Date(m.getTime() - age) : m;
}
/* « lu », « tapé », « tapé, sans photo », ou « déclaré » (v0.6.7 : déjà dedans, pas pesé avec l'appli : kilos prévus, comptés). Téléphone resté en 0.6.3 : tirée de « exemple » (« poids lu »…). */
function mel_marque_(p) {
  var l = [p.marque, p.exemple];
  for (var i = 0; i < l.length; i++) { var x = String(l[i] || "").replace(/^poids /, ""); if (["lu", "tapé", "tapé, sans photo", "déclaré"].indexOf(x) >= 0) return x; }
  return "";
}
function mel_vide_(x) { return x === undefined || x === null || x === ""; }
/* refonte : les colonnes neuves, avec ce que le téléphone envoie (absent ou illisible = vide : jamais un poids perdu pour un champ en plus).
   auteur et date_saisie_reelle sont donnés par le serveur ; origine_norme est calculée ailleurs, jamais reçue. */
function mel_champsNeufs_(u, p, quand) {
  var nb = function (v) { var n = mel_vide_(v) || typeof v === "boolean" ? null : mel_num_(v); return n !== null && n >= 0 ? n : ""; };
  var txt = function (v, n) { return mel_vide_(v) ? "" : "'" + String(v).slice(0, n); };
  var he = p.heureEstimee, src = String(p.sourceRation || ""), cmd = String(p.commandeId || p.commande || "");
  return {
    mode_calcul: txt(p.modeCalcul || p.mode, 30), total_demande_kg: nb(p.totalDemande), objectif_fin: txt(p.objectifFin, 40),
    reste_nord_h: nb(p.resteNordH), reste_sud_h: nb(p.resteSudH), reste_confirme_kg: nb(p.resteConfirmeKg),
    plafond_prevu_kg: nb(p.plafondPrevu), plafond_max_kg: nb(p.plafondMax), kg_nord: nb(p.nordKg), kg_sud: nb(p.sudKg),
    heure_estimee: he === true || he === "true" || he === "oui" ? "oui" : he === false || he === "false" || he === "non" ? "non" : "",
    date_saisie_reelle: "'" + Utilities.formatDate(quand, mel_tz_(), "yyyy-MM-dd"), cible_depart_kg: nb(p.cibleDepart), ms_figee_pct: nb(p.ms) || "",
    version_ration: nb(p.versionRation), source_ration: src === "appli" || src === "feuille" ? src : "", auteur: u.prenom,
    commande_id: /^[\w.:-]{1,60}$/.test(cmd) ? cmd : ""
  };
}
/* pesé = photo lue ou chiffre tapé avec la photo ; confirmé = tapé sans photo ou corrigé ; estimé = déclaré (« comme prévu »). */
function mel_origineNorme_(marque, photo, corrige) {
  if (marque === "déclaré") return "estimé";
  if (corrige || marque === "tapé, sans photo") return "confirmé";
  return photo || marque === "lu" || marque === "tapé" ? "pesé" : "confirmé";
}
/* la ligne « fin » : la plus faible de ses aliments (dernière version de chacun ; un aliment annulé ne compte pas).
   Une ligne d'avant la refonte n'a pas la colonne : on la déduit de sa marque et de sa photo. */
var MEL_ORIGINE_FORCE = { "estimé": 1, "confirmé": 2, "pesé": 3 };
function mel_origineFin_(id, origine) {
  var faible = "";
  mel_dernieresVersions_(mel_lignes_(MEL_CHARG, 500).filter(function (o) { return String(o.id_chargement).indexOf(id + "#") === 0; })).forEach(function (o) {
    if (String(o.type) === "fin" || String(o.type) === "annulation" || !(Number(o.pese_net_kg) > 0)) return;
    var x = String(o.origine_norme || "");
    if (!MEL_ORIGINE_FORCE[x]) x = /^d[ée]clar/i.test(String(o.origine || "")) ? "estimé" : mel_origineNorme_(mel_marque_({ marque: o.marque, exemple: o.exemple_choisi }), o.photo, String(o.corrige) === "oui");
    if (!faible || MEL_ORIGINE_FORCE[x] < MEL_ORIGINE_FORCE[faible]) faible = x;
  });
  return faible || (/^d[ée]clar/i.test(String(origine || "")) ? "estimé" : "");
}
/* Les champs d'une ligne d'aliment, communs à la pesée et à sa correction. */
function mel_lignePesee_(u, p, o) {
  var tz = mel_tz_(), m = new Date(), quand = mel_quandGeste_(p, m);
  var photo = p.photo ? mel_photo_(p.photo, Utilities.formatDate(quand, tz, "yyyy-MM-dd_HHmm") + "_" + p.tournee + "_" + o.nomPhoto + "_" + u.prenom) : "";
  var ligne = {
    horodatage: m, date: "'" + Utilities.formatDate(quand, tz, "yyyy-MM-dd"), heure: "'" + String(p.heure || Utilities.formatDate(quand, tz, "HH:mm")).slice(0, 5),
    type: o.type, id_chargement: o.id, tournee: String(p.tournee || ""), chauffeur: u.prenom, ordre: o.ordre,
    code_ferme: mel_code_(p.code, p.aliment), aliment: String(p.aliment || "").slice(0, 80), code_lot: MEL_LOTS[p.lot] ? p.lot : "",
    cible_kg: o.cible, lu_photo_kg: p.lu === null || p.lu === undefined ? "" : Number(p.lu),
    saisi_kg: p.saisi === null || p.saisi === undefined ? "" : Number(p.saisi), lecture: p.lecture === "net" ? "net" : "total",
    pese_net_kg: o.net, ecart_pct: Number(p.ecart) || 0, tolerance_pct: Number(p.tolerance) || "", hors_tolerance: p.horsTolerance ? "oui" : "non",
    corrige: p.corrige ? "oui" : "non", photo: photo, raison_sans_photo: photo ? "" : String(p.raison || "non donnée").slice(0, 120),
    exemple_choisi: String(p.exemple || "").slice(0, 60), ration: String(p.ration || "").slice(0, 40), marque: mel_marque_(p),
    confiance: mel_vide_(p.confiance) ? "" : Number(p.confiance) || 0, cas: /^[ABCD]$/.test(String(p.cas)) ? String(p.cas) : "",
    lu_tel_kg: mel_vide_(p.luTel) || !isFinite(Number(p.luTel)) ? "" : Number(p.luTel),
    nb_aliments: Number(p.sur) >= 1 && Number(p.sur) <= 60 ? Math.round(Number(p.sur)) : ""
  };
  var neufs = mel_champsNeufs_(u, p, quand);
  for (var k in neufs) ligne[k] = neufs[k];
  ligne.origine_norme = o.type === "annulation" ? "" : mel_origineNorme_(ligne.marque, p.photo, ligne.corrige === "oui");
  return ligne;
}
/* Une pesée (un ingrédient) : écrite tout de suite, photo de l'écran comprise. */
function mod_melangeuse_pesee_(u, p) {
  var id = String(p.id || "").slice(0, 60), ordre = Number(p.ordre);
  if (!id || !(ordre >= 1 && ordre <= 60)) throw new Error("Pesée incomplète.");
  var net = mel_nombre_(p.net, 0, 20000, "Poids net");
  if (mel_existe_(MEL_CHARG, id + "#" + ordre)) return { recu: true, deja: true };
  var cible = mel_nombre_(p.cible, 0, 20000, "Cible");
  mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, mel_lignePesee_(u, p, { type: "aliment", id: id + "#" + ordre, nomPhoto: ordre, ordre: ordre, net: net, cible: cible }));
  return { recu: true };
}
/* v0.6.4 : corriger (ou annuler) une pesée. AJOUTE une ligne <chargement>#<ordre>#<n> ; la pesée n'est ni modifiée ni effacée.
   n = 1, 2, 3… pour cet aliment : la plus grande gagne à la lecture. Même n reçu deux fois = une seule ligne.
   Une correction arrivée avant sa pesée est acceptée (pesée encore dans la file du téléphone, ou refusée). */
function mod_melangeuse_corriger_(u, p) {
  var id = String(p.id || "").slice(0, 60), ordre = Number(p.ordre), n = Number(p.n), annule = p.annule === true || p.annule === "true";
  if (!id || !(ordre >= 1 && ordre <= 60) || !(n >= 1 && n <= 999) || n !== Math.floor(n)) throw new Error("Correction incomplète.");
  if (p.apresFin) return mel_corrigerApresFin_(u, p, id, ordre, n);
  var net = annule ? 0 : mel_nombre_(p.net, 0, 20000, "Poids net"), ref = id + "#" + ordre + "#" + n;
  if (mel_existe_(MEL_CHARG, ref)) return { recu: true, deja: true };
  var cible = p.cible === "" || p.cible === null || p.cible === undefined ? "" : mel_nombre_(p.cible, 0, 20000, "Cible");
  mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, mel_lignePesee_(u, p, { type: annule ? "annulation" : "correction", id: ref, nomPhoto: ordre + "_c" + n, ordre: ordre, net: net, cible: cible }));
  mel_journal_(u, annule ? "pesée annulée" : "pesée corrigée", String(p.aliment || "aliment " + ordre).slice(0, 80) + (annule ? "" : " : " + net + " kg"));
  return { recu: true };
}

/* v0.6.7 (C2) : après « Terminé », Kevin corrige un aliment « déclaré ». Une ligne <chargement>#<ordre>#<n> de plus (origine « après fin », à la date de la
   mélangeuse) et, dans Consommations_jour, l'écart (en plus ou en moins) en lignes neuves, partagé entre les lots comme l'aliment. Rien n'est changé ni effacé.
   Renvoyé après une coupure : l'écart est recompté depuis ce qui est écrit, jamais deux fois. */
var MEL_APRES_FIN = "après fin";
function mel_corrigerApresFin_(u, p, id, ordre, n) {
  if (!mel_estKevin_(u)) throw new Error("Après « Terminé », seul Kevin corrige.");
  var net = mel_nombre_(p.net, 0, 20000, "Poids"), tz = mel_tz_(), ref = id + "#" + ordre + "#" + n;
  var lire = function () { return mel_dernieresVersions_(mel_lignes_(MEL_CHARG, 4000).filter(function (o) { return String(o.id_chargement).indexOf(id + "#") === 0; })); };
  var L = lire(), fin = L.filter(function (o) { return String(o.type) === "fin"; })[0], a = L.filter(function (o) { return String(o.type) !== "fin" && Number(o.ordre) === ordre; })[0];
  if (!fin || !a) throw new Error("Mélangeuse pas retrouvée : rien n'est corrigé.");
  var deja = String(a.id_chargement) === ref, date = mel_dateStr_(fin.date, tz);
  if (!deja && Number(String(a.id_chargement).split("#")[2] || 0) >= n) throw new Error("Ce poids a déjà été corrigé. Regarde la semaine, puis recommence.");
  if (!deja) {
    var o = mel_lignePesee_(u, { tournee: String(fin.tournee), code: a.code_ferme, aliment: a.aliment, lot: a.code_lot, saisi: net, lecture: "net", marque: "tapé, sans photo", raison: "corrigé par Kevin après « Terminé »", corrige: true, heure: p.heure },
      { type: "correction", id: ref, ordre: ordre, net: net, cible: a.cible_kg });
    o.date = "'" + date; o.origine = MEL_APRES_FIN;
    ["cible_depart_kg", "ms_figee_pct", "version_ration", "source_ration", "commande_id"].forEach(function (c) { if (!mel_vide_(a[c])) o[c] = a[c]; });
    mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, o); L = lire();
  }
  var meme = function (x) { return String(x.code_ferme) === String(a.code_ferme) && String(x.aliment) === String(a.aliment); }, somme = function (l, c) { return l.reduce(function (s, x) { return s + (Number(x[c]) || 0); }, 0); };
  var conso = mel_lignes_(MEL_CONSO, 4000).filter(function (x) { return String(x.id_chargement) === id; }), siennes = conso.filter(meme), ecrit = somme(siennes, "kg_brut_charge");
  var ecart = somme(L.filter(function (x) { return String(x.type) !== "fin" && meme(x); }), "pese_net_kg") - ecrit, base = ecrit > 0 ? siennes : conso, tot = somme(base, "kg_brut_charge"), maj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd HH:mm:ss"), rows = [];
  if (Math.abs(ecart) >= 0.5 && tot > 0) for (var c in MEL_LOTS) {
    var r = base.filter(function (x) { return String(x.code_lot) === c; }), k = ecart * somme(r, "kg_brut_charge") / tot; if (!r.length || !k) continue;
    var j = Number(r[0].jours_couverts) || 1, ms = siennes.length ? Number(siennes[0].ms_pct) || "" : "", nb = Number(r[0].animaux) || "";
    rows.push(["'" + date, c, MEL_LOTS[c], String(a.code_ferme), String(a.aliment), Math.round(k * 10) / 10, j, Math.round(k / j * 10) / 10, ms, ms ? Math.round(k / j * ms) / 100 : "", nb, nb ? Math.round(k / j / nb * 1000) / 1000 : "", id, String(fin.tournee), "correction de Kevin", maj]);
  }
  if (rows.length) { var sh = ongletApi_(MEL_CONSO, MEL_ENT_CONSO); sh.getRange(sh.getLastRow() + 1, 1, rows.length, MEL_ENT_CONSO.length).setValues(casesApi_(rows)); }
  mel_journal_(u, "corrigé après fin", String(a.aliment).slice(0, 80) + " : " + net + " kg (" + id + ")");
  return { recu: true, deja: deja };
}

/* Fin du chargement : une ligne « fin » dans Chargements, et les quantités par lot dans Consommations_jour. */
function mod_melangeuse_fin_(u, p) {
  var id = String(p.id || "").slice(0, 60);
  if (!id) throw new Error("Chargement inconnu.");
  if (mel_existe_(MEL_CHARG, id + "#fin")) return mod_melangeuse_plan_(u, {});
  var tz = mel_tz_(), m = new Date(), date = /^\d{4}-\d{2}-\d{2}$/.test(String(p.date)) ? String(p.date) : Utilities.formatDate(mel_quandGeste_(p, m), tz, "yyyy-MM-dd");
  var lignes = (p.lignes || []).slice(0, 60), rep = p.repartition || {}, anim = p.animauxLots || {}, jours = Number(p.jours) > 0 ? Number(p.jours) : 1;
  var joursLots = p.joursLots || {}, totNet = lignes.reduce(function (a, l) { return a + (Number(l.net) || 0); }, 0);
  /* v0.5.9 : « X kg donnés à un autre lot » à la distribution (ex. la part de la prépa vêlage prise sur la mélangeuse VL) */
  var autre = p.autreLot && MEL_LOTS[p.autreLot.code] ? { code: p.autreLot.code, kg: Math.max(0, Number(p.autreLot.kg) || 0) } : null;
  if (autre && autre.kg > 0 && totNet > 0) {
    autre.kg = Math.min(autre.kg, totNet);
    var principal = Object.keys(rep).filter(function (c) { return c !== autre.code; })[0] || "VL_BREHAND";
    rep = {}; rep[principal] = (totNet - autre.kg) / totNet; rep[autre.code] = autre.kg / totNet;
  } else if (autre && autre.kg === 0 && Object.keys(rep).length > 1) {
    var pr = Object.keys(rep).filter(function (c) { return c !== autre.code; })[0] || "VL_BREHAND"; rep = {}; rep[pr] = 1;
  }
  var ligneFin = {
    horodatage: m, date: "'" + date, heure: "'" + Utilities.formatDate(m, tz, "HH:mm"), type: "fin", id_chargement: id + "#fin", tournee: String(p.tournee || ""),
    chauffeur: u.prenom, pese_net_kg: lignes.reduce(function (a, l) { return a + (Number(l.net) || 0); }, 0),
    hors_tolerance: String(Number(p.horsTolerance) || 0), ration: String(p.ration || "").slice(0, 40),
    debut: "'" + String(p.debut || ""), fin_chargement: "'" + String(p.finChargement || ""), fin_distribution: "'" + String(p.fin || ""),
    duree_chargement_min: Number(p.dureeChargementMin) || "",
    duree_melange_min: p.dureeMelangeMin === null || p.dureeMelangeMin === undefined || p.dureeMelangeMin === "" ? "" : Number(p.dureeMelangeMin), duree_totale_min: Number(p.dureeTotaleMin) || "",
    facteur_refus: Number(p.facteurRefus) || 1, note_refus: String(p.noteRefus || "").slice(0, 80),
    etapes: (p.etapes || []).map(function (e) { return String(e.heure || "") + " " + String(e.etape || ""); }).join(" | ").slice(0, 500),
    animaux: /^VL/.test(String(p.tournee || "")) ? (Number((p.animauxLots || {}).VL_BREHAND) || "") : "",
    debut_distribution: p.debutDistribution ? "'" + String(p.debutDistribution).slice(0, 5) : "", duree_distribution_min: Number(p.dureeDistributionMin) >= 0 && p.dureeDistributionMin !== "" && p.dureeDistributionMin !== null && p.dureeDistributionMin !== undefined ? Number(p.dureeDistributionMin) : "",
    pause_min: Number(p.pauseMin) > 0 ? Number(p.pauseMin) : "", autre_lot: autre && autre.kg > 0 ? autre.code : "", autre_lot_kg: autre && autre.kg > 0 ? Math.round(autre.kg) : "",
    /* v0.6.4 : d'où viennent les kilos (« pesée » par défaut) et l'état de l'auge juste avant de distribuer (noté seulement) */
    origine: String(p.origine || "pesée").slice(0, 30), auge_avant: ["vide", "un_peu", "beaucoup"].indexOf(p.augeAvant) >= 0 ? p.augeAvant : "",
    auge_chauffe: p.augeChauffe === true || p.augeChauffe === "oui" ? "oui" : p.augeChauffe === false || p.augeChauffe === "non" ? "non" : ""
  };
  var neufs = mel_champsNeufs_(u, p, mel_quandGeste_(p, m));
  neufs.ms_figee_pct = "";   // la MS est sur chaque ligne d'aliment
  for (var nk in neufs) ligneFin[nk] = neufs[nk];
  ligneFin.origine_norme = mel_origineFin_(id, ligneFin.origine);
  mel_ajouter_(MEL_CHARG, MEL_ENT_CHARG, ligneFin);
  /* répartition par lot : ligne avec un lot (additif) → ce lot ; sinon parts du prémix */
  var sh = ongletApi_(MEL_CONSO, MEL_ENT_CONSO), rows = [], maj = Utilities.formatDate(m, tz, "yyyy-MM-dd HH:mm:ss");
  lignes.forEach(function (l) {
    var net = Number(l.net) || 0; if (net <= 0) return;
    var parts = {}; if (MEL_LOTS[l.lot]) parts[l.lot] = 1; else parts = rep;
    for (var c in parts) {
      if (!MEL_LOTS[c] || !(Number(parts[c]) > 0)) continue;
      var jc = Number(joursLots[c]) > 0 ? Number(joursLots[c]) : jours;
      var kgc = net * Number(parts[c]), ms = Number(l.ms) || "", kj = kgc / jc, n = Number(anim[c]) || "";
      rows.push(["'" + date, c, MEL_LOTS[c], mel_code_(l.code, l.aliment), String(l.aliment || "").slice(0, 80), Math.round(kgc * 10) / 10, jc,
        Math.round(kj * 10) / 10, ms, ms ? Math.round(kj * ms / 100 * 100) / 100 : "", n, n ? Math.round(kj / n * 1000) / 1000 : "",
        id, String(p.tournee || ""), /^d[ée]clar/i.test(String(p.origine || "")) ? "appli mélangeuse (déclarée)" : "appli mélangeuse (pesées)", maj]);
    }
  });
  if (rows.length) {
    var ent = sh.getRange(1, 1, 1, MEL_ENT_CONSO.length).getValues()[0];
    if (ent.join("|") !== MEL_ENT_CONSO.join("|")) throw new Error("Onglet Consommations_jour : en-têtes inattendus, rien n'est écrit.");
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, MEL_ENT_CONSO.length).setValues(casesApi_(rows));
  }
  if (p.commande && typeof cmd_faite_ === "function") cmd_faite_(u, p.commande, id, totNet, date);   // v0.6.7 : la commande de Kevin qui vient d'être chargée
  mel_journal_(u, "chargement", String(p.tournee) + " fini, " + rows.length + " ligne(s) de consommation");
  return mod_melangeuse_plan_(u, {});
}

function mod_melangeuse_bouses_(u, p) {
  var n = String(p.niveau || "");
  if (["liquides", "normales", "dures"].indexOf(n) < 0) throw new Error("Choisis : liquides, normales ou dures.");
  var lot = MEL_LOTS[p.lot] ? p.lot : "VL_BREHAND", tz = mel_tz_(), m = new Date();
  var photo = p.photo ? mel_photo_(p.photo, Utilities.formatDate(m, tz, "yyyy-MM-dd_HHmm") + "_bouses_" + lot + "_" + u.prenom) : "";
  mel_ajouter_(MEL_BOUSES, MEL_ENT_BOUSES, {
    horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(m, tz, "HH:mm"), prenom: u.prenom,
    code_lot: lot, niveau: n, photo: photo, raison_sans_photo: photo ? "" : String(p.raison || "non donnée").slice(0, 120), exemple_choisi: String(p.exemple || "").slice(0, 60)
  });
  mel_journal_(u, "bouses", MEL_LOTS[lot] + " : " + n);
  return mod_melangeuse_plan_(u, {});
}

function mod_melangeuse_ms_(u, p) {
  var vide = mel_nombre_(p.vide || 0, 0, 100000, "Récipient vide"), frais = mel_nombre_(p.frais, 0, 100000, "Récipient + frais"), sec = mel_nombre_(p.sec, 0, 100000, "Récipient + sec");
  if (!(frais > vide && sec >= vide && sec <= frais)) throw new Error("Pesées incohérentes : vérifie les grammes.");
  var ms = Math.round((sec - vide) / (frais - vide) * 1000) / 10, vig = Number(p.msVigueur) || "";
  /* v0.5.6b (Kevin, 07/12) : plus de 2 points d'écart avec l'analyse officielle → 2e analyse obligatoire ; on garde la moyenne */
  var ms1 = ms, ms2 = "", seuil = Number(String(mel_reglage_("melangeuse.ms_ecart_2e_analyse", 2)).replace(",", ".")) || 2;
  if (vig && Math.abs(ms - vig) > seuil) {
    if (p.frais2 === undefined || p.frais2 === null || p.frais2 === "") throw new Error("Plus de " + seuil + " points d'écart avec l'analyse (" + vig + " %) : fais une 2e analyse pour valider.");
    var v2 = mel_nombre_(p.vide2 || 0, 0, 100000, "2e analyse : récipient vide"), f2 = mel_nombre_(p.frais2, 0, 100000, "2e analyse : récipient + frais"), s2 = mel_nombre_(p.sec2, 0, 100000, "2e analyse : récipient + sec");
    if (!(f2 > v2 && s2 >= v2 && s2 <= f2)) throw new Error("2e analyse : pesées incohérentes.");
    ms2 = Math.round((s2 - v2) / (f2 - v2) * 1000) / 10;
    ms = Math.round((ms1 + ms2) / 2 * 10) / 10;
  }
  var tz = mel_tz_(), m = new Date();
  var photo = p.photo ? mel_photo_(p.photo, Utilities.formatDate(m, tz, "yyyy-MM-dd_HHmm") + "_ms_" + String(p.code) + "_" + u.prenom) : "";
  mel_ajouter_(MEL_MS, MEL_ENT_MS.concat(["ms_analyse_1", "ms_analyse_2"]), {
    ms_analyse_1: ms2 === "" ? "" : ms1, ms_analyse_2: ms2,
    horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(m, tz, "HH:mm"), prenom: u.prenom,
    code_ferme: mel_code_(p.code, p.fourrage), fourrage: String(p.fourrage || "").slice(0, 80), vide_g: vide, frais_g: frais, sec_g: sec, ms_pct: ms,
    ms_en_vigueur_pct: vig, ecart_points: vig ? Math.round((ms - vig) * 10) / 10 : "", chiffre_lu: p.chiffreLu === null || p.chiffreLu === undefined ? "" : Number(p.chiffreLu),
    photo: photo, raison_sans_photo: photo ? "" : String(p.raison || "non donnée").slice(0, 120)
  });
  mel_journal_(u, "MS", String(p.fourrage) + " : " + ms + " %");
  return mod_melangeuse_plan_(u, {});
}

/* Chauffeur du jour, pour le socle : ctx.messages.envoyer({a:'chauffeur'}) part à cette personne.
   Ordre : choix fait AUJOURD'HUI dans l'appli (échange de dernière minute) → planning de Kevin (R7) → dernier choix (« comme hier »). */
function mel_chauffeurDuJour_() { return mel_chauffeurInfo_().prenom; }
function mel_chauffeurInfo_() {
  var tz = mel_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), l = mel_lignes_(MEL_CHAUF, 60);
  var pl = { roles: {}, source: "" };
  try { pl = mel_planningRoles_(auj); } catch (e) { pl = { roles: {}, source: "", erreur: e.message }; }
  var res = { prenom: "", veille: false, source: "", roles: pl.roles || {}, rolesSource: pl.source || "", planningErreur: pl.erreur || "" };
  var der = l.length ? l[l.length - 1] : null;
  if (der && mel_dateStr_(der.date, tz) === auj) { res.prenom = String(der.prenom || ""); res.source = "manuel"; return res; }
  var m = (pl.roles || {}).melangeuse;
  if (m && m.length) { res.prenom = m[0]; res.source = "planning"; return res; }
  if (der) { res.prenom = String(der.prenom || ""); res.veille = true; res.source = "veille"; }
  return res;
}

/* ---------- Temps de référence (R3) : médiane sans les extrêmes ---------- */
/* Médiane après avoir retiré pct (0,10 = 10 %) des valeurs en haut et en bas (arrondi à l'entier inférieur).
   Réutilisable : valeurs = tableau de nombres (les vides et non-nombres sont ignorés). null si aucune valeur. */
function alim_medianeTronquee_(valeurs, pct) {
  var v = (valeurs || []).filter(function (x) { return x !== "" && x !== null && x !== undefined && typeof x !== "boolean"; })
    .map(Number).filter(function (x) { return isFinite(x); }).sort(function (a, b) { return a - b; });
  if (!v.length) return null;
  var k = Math.floor(v.length * (pct === undefined ? 0.1 : Number(pct)));
  if (v.length - 2 * k > 0) v = v.slice(k, v.length - k);
  var m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/* Temps de chargement (1er → dernier aliment) et de mélange (dernier aliment → fin du mélange) par tournée :
   médiane tronquée de l'historique de la base (onglet Chargements, lignes « fin », jours récents), sinon le réglage
   « melangeuse.ref_chargement_<TOURNEE>_min » / « melangeuse.ref_melange_<TOURNEE>_min » (valeurs tirées de l'ancienne
   feuille, mises dans la base), sinon un défaut. → { VL: {chargement, melange, n, source}, PREMIX: …, PLEMY: … } */
function mel_tempsReference_() {
  var tz = mel_tz_(), jours = Number(mel_reglage_("melangeuse.ref_jours", 60)) || 60, mini = Number(mel_reglage_("melangeuse.ref_min_mesures", 8)) || 8;
  var pct = Number(String(mel_reglage_("melangeuse.ref_pct_retire", 10)).replace(",", ".")) / 100;
  var limite = Utilities.formatDate(new Date(new Date().getTime() - jours * 86400000), tz, "yyyy-MM-dd");
  var ch = {}, me = {}, out = {};
  mel_lignes_(MEL_CHARG, 1500).forEach(function (o) {
    if (String(o.type) !== "fin" || mel_dateStr_(o.date, tz) < limite) return;
    var t = String(o.tournee || "").replace(/\d+$/, ""), d = Number(o.duree_chargement_min), m = o.duree_melange_min;
    if (!t) return;
    if (d >= 2 && d <= 180) (ch[t] = ch[t] || []).push(d);
    if (m !== "" && m !== null && m !== undefined && Number(m) >= 0 && Number(m) <= 60) (me[t] = me[t] || []).push(Number(m));
  });
  var defMel = Number(mel_reglage_("melangeuse.temps_melange_min", 5)) || 5;
  ["VL", "PREMIX", "PLEMY"].concat(Object.keys(ch)).forEach(function (t) {
    if (out[t]) return;
    var rc = Number(mel_reglage_("melangeuse.ref_chargement_" + t.toLowerCase() + "_min", 0)) || 0, rm = Number(mel_reglage_("melangeuse.ref_melange_" + t.toLowerCase() + "_min", 0)) || 0;
    var nc = (ch[t] || []).length, nm = (me[t] || []).length, x = { n: nc };
    if (nc >= mini) { x.chargement = Math.round(alim_medianeTronquee_(ch[t], pct)); x.source = "médiane de " + nc + " chargements"; }
    else if (rc > 0) { x.chargement = rc; x.source = "réglage"; }
    else { x.chargement = 20; x.source = "défaut"; }
    if (nm >= mini) x.melange = Math.round(alim_medianeTronquee_(me[t], pct));
    else x.melange = rm > 0 ? rm : defMel;
    out[t] = x;
  });
  return out;
}

/* Ration du jour par lot (kg brut / jour) d'après le plan de la mélangeuse : sert aux refus (consommation = ration / 24). */
function mel_rationJourParLot_() {
  var plan = mel_construirePlan_(mel_lireFeuille_()), out = {};
  plan.tournees.forEach(function (t) {
    var j = Number(t.jours) > 0 ? Number(t.jours) : 1;
    t.lignes.forEach(function (l) {
      var parts = {}; if (MEL_LOTS[l.lot]) parts[l.lot] = 1; else parts = t.repartition || {};
      for (var c in parts) if (MEL_LOTS[c]) out[c] = (out[c] || 0) + (Number(l.cible) || 0) * Number(parts[c]) / j;
    });
  });
  for (var c in out) out[c] = Math.round(out[c]);
  return out;
}

/* ---------- Planning de Kevin (appli web hebdomadaire) : rôles du jour, en LECTURE SEULE (R7) ----------
   Propriété de script PLANNING_URL = adresse de l'appli planning (page HTML) OU d'un fichier JSON au format
   documenté dans docs/melangeuse.md (« roles.json »). Rien n'est jamais écrit dans le planning.
   Page HTML : on lit les constantes J14 (dates de la semaine), TACHES (familles de tâches par jour et par personne)
   et USAGES (engins par jour et par personne). La correspondance rôle → familles / mots / engins est le réglage
   « planning.roles » (JSON) ; les prénoms du planning sont rapprochés de ceux de l'appli (sans accents) ou par le
   réglage « planning.alias » (JSON {"Nom planning": "Prénom appli"}). En cache 10 min. */
var MEL_PLANNING_ROLES_DEFAUT = {
  melangeuse: { familles: ["melangeuse"], mots: ["melangeuse"], engins: [] },
  refus: { familles: ["refus"], mots: ["refus"], engins: [] },
  vaches: { familles: ["vaches", "traite", "astreinte"], mots: ["traite"], engins: [] }
};
/* v0.4.1 (Kevin, 06/12) : source préférée = fichier Drive « roles_planning.json » écrit par la conversation du planning
   à chaque modification (dossier « Planning hebdomadaire ») : aucune requête vers le site du planning.
   Ordre : propriété PLANNING_FICHIER (identifiant Drive) → fichier « roles_planning.json » trouvé par son nom → PLANNING_URL. */
var MEL_PLANNING_FICHIER_NOM = "roles_planning.json";
function mel_planningTexte_() {
  var props = PropertiesService.getScriptProperties();
  var id = String(props.getProperty("PLANNING_FICHIER") || "").trim();
  if (id) return { texte: DriveApp.getFileById(id).getBlob().getDataAsString("UTF-8"), source: "Drive" };
  var it = DriveApp.getFilesByName(MEL_PLANNING_FICHIER_NOM), recent = null;
  while (it.hasNext()) { var f = it.next(); if (!recent || f.getLastUpdated() > recent.getLastUpdated()) recent = f; }
  if (recent) return { texte: recent.getBlob().getDataAsString("UTF-8"), source: "Drive" };
  var url = String(props.getProperty("PLANNING_URL") || "").trim();
  if (!url) return null;
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { "Cache-Control": "no-cache" } });
  if (r.getResponseCode() !== 200) throw new Error("planning illisible (code " + r.getResponseCode() + ")");
  return { texte: r.getContentText("UTF-8"), source: "site" };
}
function mel_planningRoles_(dateIso) {
  var cache = CacheService.getScriptCache(), k = "mel_planning_" + dateIso, c = cache.get(k);
  if (c) { try { return JSON.parse(c); } catch (e) {} }
  var res;
  try {
    var t = mel_planningTexte_();
    if (!t) return { roles: {}, source: "", erreur: "planning pas relié (fichier « " + MEL_PLANNING_FICHIER_NOM + " » absent)" };
    var data = mel_planningExtraire_(t.texte);
    res = { roles: mel_planningRolesDuJour_(data, dateIso, mel_planningCarte_(), mel_planningNoms_()), source: "planning (" + data.format + ")" };
  } catch (e) { res = { roles: {}, source: "", erreur: String(e.message || e).slice(0, 200) }; }
  try { cache.put(k, JSON.stringify(res), res.erreur ? 120 : 600); } catch (e) {}
  return res;
}
function mel_planningCarte_() {
  var v = mel_reglage_("planning.roles", "");
  if (v && typeof v === "object") return v;
  try { var o = JSON.parse(String(v || "")); if (o && typeof o === "object") return o; } catch (e) {}
  return MEL_PLANNING_ROLES_DEFAUT;
}
/* fonction de rapprochement des prénoms : planning → appli */
function mel_planningNoms_() {
  var alias = mel_reglage_("planning.alias", "");
  if (!(alias && typeof alias === "object")) { try { alias = JSON.parse(String(alias || "{}")) || {}; } catch (e) { alias = {}; } }
  var appli = mel_personnes_(), parNorm = {};
  appli.forEach(function (p) { parNorm[mel_norm_(p)] = p; });
  return function (nom) {
    nom = String(nom || "").trim();
    if (alias[nom]) return String(alias[nom]);
    return parNorm[mel_norm_(nom)] || nom;
  };
}
function mel_norm_(s) {
  return String(s || "").toLowerCase().replace(/[àâä]/g, "a").replace(/[éèêë]/g, "e").replace(/[îï]/g, "i").replace(/[ôö]/g, "o")
    .replace(/[ùûü]/g, "u").replace(/ç/g, "c").replace(/[^a-z0-9]+/g, " ").trim();
}
/* Texte de l'appli planning → {format:'json', jours} ou {format:'html', j14, taches, usages}. */
function mel_planningExtraire_(texte) {
  texte = String(texte || "");
  var t0 = texte.replace(/^\s+/, "");
  if (t0.charAt(0) === "{" || t0.charAt(0) === "[") {
    var o = JSON.parse(t0), jours = mel_planningJoursJson_(o);
    if (!jours) throw new Error("JSON du planning sans « jours ».");
    return { format: "json", jours: jours };
  }
  var cst = function (nom) {
    var i = texte.indexOf("const " + nom + " = ");
    if (i < 0) return null;
    var deb = i + ("const " + nom + " = ").length, fin = texte.indexOf("\n", deb);
    var brut = texte.slice(deb, fin < 0 ? texte.length : fin).replace(/;\s*$/, "");
    try { return JSON.parse(brut); } catch (e) { return null; }
  };
  var j14 = cst("J14"), taches = cst("TACHES"), usages = cst("USAGES");
  if (!j14 || (!taches && !usages)) throw new Error("page du planning non reconnue (J14, TACHES ou USAGES absents).");
  return { format: "html", j14: j14, taches: taches || [], usages: usages || [] };
}
/* v0.5 : formats JSON acceptés (roles_planning.json écrit par la conversation du planning) :
   {jours: {"AAAA-MM-JJ": {role: [prénoms]}}} (documenté) ; {jours: [{date, role: [...]}]} ; {"AAAA-MM-JJ": {...}} à la racine ;
   [{date, ...}] ; un jour peut ranger ses rôles sous « roles ». → {"AAAA-MM-JJ": {...}} ou null. */
function mel_planningJoursJson_(o) {
  if (!o || typeof o !== "object") return null;
  var src = Array.isArray(o) ? o : (o.jours !== undefined ? o.jours : o), out = {}, n = 0;
  var dateDe = function (x) { var m = String(x || "").match(/(\d{4}-\d{2}-\d{2})|(\d{2})\/(\d{2})\/(\d{4})/); return m ? (m[1] || (m[4] + "-" + m[3] + "-" + m[2])) : ""; };
  var ranger = function (d, v) { if (!d || !v || typeof v !== "object") return; out[d] = v.roles && typeof v.roles === "object" ? v.roles : v; n++; };
  if (Array.isArray(src)) src.forEach(function (x) { if (x && typeof x === "object") ranger(dateDe(x.date || x.jour || x.iso), x); });
  else if (src && typeof src === "object") for (var k in src) if (dateDe(k)) ranger(dateDe(k), src[k]);
  return n || (o.jours && typeof o.jours === "object") ? out : null;
}
/* Prénoms d'un rôle : tableau, texte (« Kevin, Alexis », « Kevin + Alexis », « Kevin et Alexis ») ou objets {prenom}. */
function mel_planningPrenoms_(v) {
  var l = Array.isArray(v) ? v : [v], out = [];
  l.forEach(function (x) {
    if (x && typeof x === "object") x = x.prenom || x.nom || x.qui || "";
    String(x || "").split(/\s*(?:,|;|\/|\+|\bet\b)\s*/).forEach(function (p) { p = p.trim(); if (p) out.push(p); });
  });
  return out;
}
/* Rôles d'une date : {role: [prénoms, du plus cité au moins cité]}. */
function mel_planningRolesDuJour_(data, dateIso, carte, nomAppli) {
  nomAppli = nomAppli || function (x) { return x; };
  var out = {}, role;
  if (data.format === "json") {
    var j = data.jours[dateIso] || {};
    for (role in j) {
      if (/^(date|jour|iso|roles)$/i.test(role)) continue;
      var cle = mel_norm_(role).replace(/ /g, "_");   // « Mélangeuse » → melangeuse
      var noms = mel_planningPrenoms_(j[role]).map(function (x) { return nomAppli(x); });
      if (noms.length) out[cle] = (out[cle] || []).concat(noms.filter(function (x) { return (out[cle] || []).indexOf(x) < 0; }));
    }
    return out;
  }
  var d = -1;
  (data.j14 || []).forEach(function (x, i) { if (x.iso === dateIso && d < 0) d = i; });
  if (d < 0) return out;
  for (role in carte) {
    var c = carte[role] || {}, fam = c.familles || [], mots = (c.mots || []).map(mel_norm_), eng = c.engins || [], cpt = {}, ordre = [];
    var ajouter = function (qui) { if (!qui) return; qui = nomAppli(qui); if (!cpt[qui]) { cpt[qui] = 0; ordre.push(qui); } cpt[qui]++; };
    (data.taches || []).forEach(function (f) {
      (f.jours || []).forEach(function (e) {
        if (Number(e.d) !== d) return;
        var t = mel_norm_(e.t);
        if (fam.indexOf(f.k) >= 0 || mots.some(function (m) { return m && t.indexOf(m) >= 0; })) ajouter(e.qui);
      });
    });
    (data.usages || []).forEach(function (e) {
      if (Number(e.d) !== d) return;
      if (eng.indexOf(e.e) >= 0 || fam.indexOf(e.f) >= 0) ajouter(e.qui);
    });
    if (ordre.length) out[role] = ordre.sort(function (a, b) { return cpt[b] - cpt[a] || ordre.indexOf(a) - ordre.indexOf(b); });
  }
  return out;
}
/* À lancer par un déclencheur horaire (ex. chaque jour vers 5 h) : recopie le chauffeur du planning dans le réglage
   « messages.chauffeur_du_jour » du socle, pour que les messages « au chauffeur » lui arrivent. Ne touche pas au planning. */
function mel_planningSynchro() {
  var info = mel_chauffeurInfo_();
  if (!info.prenom || info.source !== "planning" || typeof ecrireReglageApi_ !== "function") return info;
  var actuel = typeof reglageApi_ === "function" ? String(reglageApi_("messages.chauffeur_du_jour", "") || "") : "";
  if (actuel !== info.prenom) ecrireReglageApi_({ prenom: "planning", role: "kevin" }, "messages.chauffeur_du_jour", info.prenom, "Chauffeur du jour (prénom) : reçoit les messages « au chauffeur »", "messages");
  return info;
}

/* ---------- lecture du Sheet « Logiciel mélangeuse ARVORIK » (LECTURE SEULE) ---------- */
function mel_lireFeuille_(sansCache) {
  var cache = CacheService.getScriptCache(), k = "mel_feuille_v059";
  if (!sansCache) {
    var c = cache.get(k);
    if (c) { var g = JSON.parse(c); if (typeof melsrc_appliquer_ === "function") g = mel_marquerAppli_(melsrc_appliquer_(g, mel_tz_())); return g; }
  }
  var id = String(PropertiesService.getScriptProperties().getProperty("MEL_SHEET_ID") || "").trim();
  if (!id) throw new Error("Mélangeuse pas encore reliée : Kevin doit créer la propriété de script MEL_SHEET_ID.");
  var ss = SpreadsheetApp.openById(id), tz = ss.getSpreadsheetTimeZone() || "Europe/Paris";
  var f = { reglageVache: mel_lireReglageVache_(ss, tz), ration100: mel_lireRation100_(ss), vl: mel_lirePeseeVL_(ss),
            premix: mel_lireGenisses_(ss), plemy: mel_lirePlemy_(ss), analyses: [] };
  /* v0.6.4 : « Analyse MS » abîmé ne bloque plus le chargement. La ration garde les MS de Ration_100 ; le plan dit ce qui manque. */
  f.analysesEtat = {};
  try { f.analyses = mel_lireAnalyses_(ss, tz, f.analysesEtat); } catch (e) { f.analysesErreur = String(e.message || e).slice(0, 120); }
  /* v0.5.6 : journées VL archivées et pesées des derniers jours (ration VL calculée par l'appli) */
  try { f.histoVL = mel_lireHistoVL_(ss, tz); } catch (e) { f.histoVL = []; }
  try { f.histoRations = mel_lireHistoRations_(ss, tz); } catch (e) { f.histoRations = []; }
  try { f.prepa = mel_lirePrepa_(ss); } catch (e) { f.prepa = null; }   // v0.5.9
  if (!f.analysesErreur) try { cache.put(k, JSON.stringify(f), 120); } catch (e) {}
  if (typeof melsrc_appliquer_ === "function") f = mel_marquerAppli_(melsrc_appliquer_(f, tz));
  return f;
}
/* lignes de la ration de l'appli marquées : le réglage des remplacements (fait pour l'ancienne feuille) ne les renomme pas */
function mel_marquerAppli_(f) {
  if (f && f.sourceRation === "appli") (f.ration100 || []).forEach(function (a) { a.source = "appli"; });
  return f;
}
/* la version de la ration de l'appli en service : {saisi_le, lignes} ou null */
function mel_rationVersion_(f) {
  if (f.sourceRation !== "appli" || typeof rationref_versions_ !== "function") return null;
  try { return rationref_versions_("VL_BREHAND").filter(function (v) { return String(v.version) === String(f.versionRation); })[0] || null; } catch (e) { return null; }
}
/* L'ordre de chargement des vaches → {enr: l'ordre tapé à la main qui sert (ou null), cles}. Avec la ration de l'appli : son ordre à elle,
   sauf un ordre changé à la main après l'enregistrement de cette version. */
function mel_vlOrdre_(f) {
  var enr = mel_vlOrdreEnregistre_();
  if (f.sourceRation !== "appli") return { enr: enr, cles: enr ? enr.ordre : null };
  var v = mel_rationVersion_(f);
  if (enr && (v && v.saisi_le && enr.quand ? enr.quand >= v.saisi_le : enr.date > String(f.duRation || ""))) return { enr: enr, cles: enr.ordre };
  var l = (f.ration100 || []).slice().sort(function (a, b) { return (a.ordre || 0) - (b.ordre || 0); });
  return { enr: null, cles: l.map(mel_cleAliment_) };
}
/* le remplaçant d'un aliment et son maximum brut par vache (ration de l'appli) sur les lignes des vaches : le téléphone s'en sert
   quand on en manque, et pour ne jamais dépasser le maximum. Avec l'ancienne feuille : ni l'un ni l'autre. */
function mel_poserRemplacants_(f, tournees) {
  var v = mel_rationVersion_(f); if (!v) return;
  var par = Object.create(null), max = Object.create(null);
  v.lignes.forEach(function (l) {
    var code = String(l.code).toUpperCase();
    if (l.compense_par) par[code] = String(l.compense_par);
    if (l.ou === "melangeuse" && Number(l.max_brut_kg) > 0) max[code] = Number(l.max_brut_kg);
  });
  (tournees || []).forEach(function (t) {
    if (String(t.id).indexOf("VL") !== 0) return;
    (t.lignes || []).forEach(function (l) {
      var code = String(l.code).toUpperCase();
      if (par[code]) l.compensePar = par[code];
      if (max[code]) l.maxBrut = max[code];
    });
  });
}
function mel_valeurs_(ss, nom, lignes, cols) {
  var sh = ss.getSheetByName(nom);
  if (!sh) return [];
  return sh.getRange(1, 1, Math.min(Math.max(sh.getLastRow(), 1), lignes), cols).getValues();   // lecture seule
}
function mel_lireReglageVache_(ss, tz) {
  var sh = ss.getSheetByName("Réglage vache"), m = {}, aff = {};
  if (sh) {
    var n = Math.min(Math.max(sh.getLastRow(), 1), 40), rg = sh.getRange(1, 1, n, 2), v = rg.getValues(), d = rg.getDisplayValues();   // lecture seule
    v.forEach(function (r, i) { if (r[0]) { m[String(r[0]).trim()] = r[1]; aff[String(r[0]).trim()] = d[i][1]; } });
  }
  /* heures : le texte affiché (« 11:30 ») évite le décalage des heures de 1899 lues comme dates */
  var h = function (x, k) { var t = String(aff[k] || ""); if (/^\d{1,2}:\d{2}/.test(t)) return t.replace(/^(\d):/, "0$1:").slice(0, 5); return x instanceof Date ? Utilities.formatDate(x, tz, "HH:mm") : ""; };
  var pct = Number(m["% retenu"]) || Number(m["% du jour calculé"]) || 0;
  return { vaches: Number(m["Vaches à la traite"]) || 0, pct: pct, augeVide: h(m["L'auge sera vide vers"], "L'auge sera vide vers"), distribution: h(m["On distribue aujourd'hui à"], "On distribue aujourd'hui à"),
           demain: h(m["Et demain à"], "Et demain à"), heuresACouvrir: Number(m["Heures à couvrir"]) || 0, bouses: String(m["État des bouses"] || ""),
           rumination: Number(m["Rumination min/VL/j"]) || "" };
}
/* v0.6.4 : tout ce qui sert SEULEMENT à l'écran « Tableau » (action jour). Lecture à part, cache à part : le plan de chargement, une
   pesée, une correction ou une fin n'appellent jamais cette fonction, donc rien ici ne peut les bloquer.
   Réglage vache : 60 lignes, comme l'ancien « jour ». manque = ce qu'on n'a pas pu lire, à dire à l'écran. */
function mel_tableau_() {
  var f = mel_lireFeuille_(), cache = CacheService.getScriptCache(), k = "mel_tableau_v064", c = cache.get(k), t = null;
  if (c) { try { t = JSON.parse(c); } catch (e) {} }
  if (!t) {
    var ss = SpreadsheetApp.openById(String(PropertiesService.getScriptProperties().getProperty("MEL_SHEET_ID") || "").trim()), sh = ss.getSheetByName("Réglage vache");
    t = { valeurs: {}, alertes: [], manque: [] };
    if (sh) sh.getRange(1, 1, Math.min(Math.max(sh.getLastRow(), 1), 60), 2).getDisplayValues().forEach(function (r) { var x = String(r[0]).trim(); if (x) t.valeurs[x] = r[1]; });   // lecture seule
    try { t.alertes = mel_lireAlertesMS_(ss); } catch (e) { t.manque.push("Onglet « Analyse MS » illisible : alertes de matière sèche indisponibles."); }
    if (!t.manque.length) { try { cache.put(k, JSON.stringify(t), 120); } catch (e) {} }
  }
  return { valeurs: t.valeurs, alertes: t.alertes, manque: t.manque, ms_alerte: mel_msAlerte_(f), ration: f.ration100 || [], date: mel_dateFeuille_(f, t.valeurs["Distribution précédente à"], mel_tz_()) };
}
/* Alertes du haut de l'onglet « Analyse MS », fourrages sans analyse compris. Onglet absent ou sans son tableau : erreur, dite par mel_tableau_. */
function mel_lireAlertesMS_(ss) {
  var sh = ss.getSheetByName("Analyse MS"), out = [], dans = false;
  if (!sh) throw new Error("onglet absent");
  var v = sh.getRange(1, 1, Math.min(Math.max(sh.getLastRow(), 1), 30), 6).getDisplayValues();   // lecture seule
  for (var i = 0; i < v.length; i++) {
    if (v[i][0] === "Fourrage") { dans = true; continue; }
    if (!dans) continue;
    if (!v[i][0] || v[i][0] === "Date") break;
    if (v[i][5]) out.push({ nom: v[i][0], alerte: v[i][5], date: v[i][2] });
  }
  if (!dans) throw new Error("tableau des fourrages introuvable");
  return out;
}
/* v0.6.4 : de quand datent VRAIMENT les chiffres de la feuille = dernière distribution qu'elle connaît (« AAAA-MM-JJ », "" si inconnue).
   Pas la case « Date » de Réglage vache : elle avance chaque matin même quand plus personne ne remplit la feuille
   (export du 25/12/2026 : case « Date » = 25/12, dernière distribution = 12/12). */
function mel_dateFeuille_(f, precedente, tz) {
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), der = "";
  var voir = function (d) { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= auj && d > der) der = d; };
  (f.histoVL || []).concat(f.histoRations || []).forEach(function (x) { voir(String(x.date || "")); });
  var t = String(precedente || ""), m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?:\D|$)/.exec(t);
  if (m) {   /* « 12/12 13:03 », sans l'année : la plus récente qui n'est pas dans le futur */
    var jm = "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2), a = Number(m[3] || auj.slice(0, 4));
    voir(!m[3] && a + jm > auj ? (a - 1) + jm : a + jm);
  }
  return der;
}
function mel_lireRation100_(ss) {
  var v = mel_valeurs_(ss, "Ration_100", 40, 11), out = [], dans = false;
  for (var i = 0; i < v.length; i++) {
    var a = String(v[i][0] || "").trim();
    if (a === "Aliment") { dans = true; continue; }
    if (!dans || !a) continue;
    if (/^TOTAL/i.test(a)) break;
    out.push({ aliment: a, code: mel_code_(v[i][10], a), ms: Math.round((Number(v[i][1]) || 0) * 1000) / 10, kgMS: Number(v[i][6]) || 0, kgBrut: Number(v[i][7]) || 0,
               vitalacMS: Number(v[i][2]) || 0 });   // v0.5.9 : colonne « VITALAC CONSEILLE » (kg MS), secours de la colonne Nutritionniste
  }
  return out;
}
function mel_lirePeseeVL_(ss) {
  var v = mel_valeurs_(ss, "Pesee_VL", 120, 11), out = [], cur = null;
  for (var i = 0; i < v.length; i++) {
    var a = String(v[i][0] || "").trim();
    if (/^MELANGEUSE \d+/i.test(a)) { cur = { titre: a, lignes: [] }; out.push(cur); continue; }
    if (!cur || !a || a === "Aliment") continue;
    if (/^TOTAL MELANGEUSE/i.test(a)) { cur = null; continue; }
    if (/^(Dernier ingredient|Distribution finie|CIBLE NET)/i.test(a)) continue;
    /* CIBLE NET (colonne B) = la part de CETTE mélangeuse. « Prévu total (technique) » (colonne K) est le total de
       toutes les mélangeuses de la journée : il ne sert qu'en secours, divisé par le nombre de mélangeuses (v0.4). */
    cur.lignes.push({ aliment: a, net: Number(v[i][1]) || 0, prevuTotal: Number(v[i][10]) || 0 });
  }
  var nb = out.length || 1;
  out.forEach(function (m) { m.lignes.forEach(function (l) { l.cible = l.net > 0 ? l.net : l.prevuTotal / nb; delete l.net; delete l.prevuTotal; }); });
  return out;
}
function mel_lireGenisses_(ss) {
  var v = mel_valeurs_(ss, "Réglages génisses", 60, 12), out = { jours: 1, lots: [], compo: [], additifs: [], ordre: [] }, zone = "";
  for (var i = 0; i < v.length; i++) {
    var a = String(v[i][0] || "").trim();
    if (/^Ration à distribuer pour/i.test(a)) { out.jours = Number(v[i][1]) || 1; continue; }
    if (a === "Lot") { zone = "lots"; continue; }
    if (/^PRÉMIX TOTAL/i.test(a)) { zone = ""; continue; }
    if (/^Composition du prémix/i.test(a)) { zone = "compo0"; continue; }
    if (zone === "compo0" && a === "Aliment") { zone = "compo"; continue; }
    if (a === "Additif") { zone = "additifs"; continue; }
    if (/^Ordre de la tournée/i.test(a)) {
      var mm = /prémix\s*\(([^)]*)\)/i.exec(a);
      if (mm) out.ordre = mm[1].split(/\s*→\s*/).map(function (x) { return x.trim().toLowerCase(); });
      continue;
    }
    if (zone === "lots" && a) out.lots.push({ nom: a, bovins: Number(v[i][1]) || 0, kgMS: Number(v[i][3]) || 0, refusH: Number(v[i][4]) || 0, premix: Number(v[i][5]) || 0, code: MEL_LOT_FEUILLE[String(v[i][10]).trim()] || "" });
    else if (zone === "compo") {
      if (/^TOTAL/i.test(a)) { zone = ""; continue; }
      if (a) out.compo.push({ aliment: a, code: mel_code_(v[i][10], a), ms: Math.round((Number(v[i][1]) || 0) * 1000) / 10, cible: Number(v[i][3]) || 0 });
    } else if (zone === "additifs") {
      if (!a) { zone = ""; continue; }
      out.additifs.push({ aliment: a, code: mel_code_(v[i][10], a), lotNom: String(v[i][1] || ""), kgAnimal: Number(v[i][2]) || 0, cible: Number(v[i][4]) || 0, lot: MEL_LOT_FEUILLE[String(v[i][11]).trim()] || "" });
    }
  }
  return out;
}
function mel_lirePlemy_(ss) {
  var v = mel_valeurs_(ss, "Réglage Plémy", 40, 11), out = { animaux: 0, jours: 1, lignes: [] }, dans = false;
  for (var i = 0; i < v.length; i++) {
    var a = String(v[i][0] || "").trim();
    if (/^Genisses gestantes/i.test(a)) out.animaux = Number(v[i][1]) || 0;
    else if (/^Jours couverts/i.test(a)) out.jours = Number(v[i][1]) || 1;
    else if (a === "Aliment" && !dans && !out.lignes.length) dans = true;
    else if (dans) {
      if (!a || /^TOTAL/i.test(a)) { dans = false; continue; }
      out.lignes.push({ aliment: a, code: mel_code_(v[i][10], a), ms: Math.round((Number(v[i][1]) || 0) * 1000) / 10, cible: Number(v[i][4]) || 0 });
    }
  }
  return out;
}
/* etat (v0.6.4, rempli ici) : cause = "absente" | "vide" | "erreurs" si des analyses manquent ; perdus = [{code, nom}] lignes dont la MS
   ou le code n'a pas pu être lu. Sert seulement à l'avertissement (mel_msAlerte_), jamais au calcul. */
function mel_lireAnalyses_(ss, tz, etat) {
  var v = mel_valeurs_(ss, "Analyse MS", 30, 16), out = [], dans = false, perdus = [], err = function (x) { return /^#[A-Z\/0]+[!?]?$/.test(String(x).trim()); };
  for (var i = 0; i < v.length; i++) {
    var a = String(v[i][0] || "").trim();
    if (a === "Fourrage") { dans = true; continue; }
    if (!dans) continue;
    if (!a || a === "Date") break;
    if (!v[i][2]) continue;   // fourrage sans analyse (ex. silo fini) : pas de MS à faire
    var x = { code: mel_code_(v[i][15], a), nom: a, ms: Math.round((Number(v[i][1]) || 0) * 1000) / 10,
              date: v[i][2] instanceof Date ? Utilities.formatDate(v[i][2], tz, "dd/MM/yyyy") : String(v[i][2] || ""), alerte: String(v[i][5] || "") };
    out.push(x);
    if (!(x.ms > 0) || (!x.code && (err(a) || err(v[i][15])))) perdus.push({ code: x.code, nom: err(a) ? "" : a });
  }
  if (etat) {
    etat.perdus = perdus;
    if (perdus.length) etat.cause = "erreurs";
    else if (!out.length) etat.cause = !ss.getSheetByName("Analyse MS") ? "absente" : v.some(function (l) { return l.some(err); }) ? "erreurs" : "vide";
  }
  return out;
}
/* v0.6.4 : des analyses n'ont pas été lues : la ration garde les MS de base et les mesures saisies dans l'appli ne servent pas. À DIRE
   à l'écran. null = tout va bien. aliments = ceux qui sont touchés, avec la MS vraiment utilisée ; vl = dans la ration des vaches.
   On ne sait plus quels fourrages étaient analysés : on prend ceux déjà mesurés dans l'appli, ou à moins de 60 % de MS. */
function mel_msAlerte_(f) {
  var e = f.analysesEtat || {}, lues = f.analyses || [], cause = f.analysesErreur ? "illisible" : e.cause || (lues.length ? "" : "vide");
  if (!cause) return null;
  var tous = [], vus = {}, lus = {}, mesures = {}, prendre = function (l, vl, origine) {
    (l || []).forEach(function (a) {
      var k = String(a.code || "").toUpperCase() || mel_norm_(a.aliment);
      if (vus[k] || !(a.ms > 0)) return;
      vus[k] = true; tous.push({ code: k, nom: a.aliment, feuille: a.alimentFeuille || a.aliment, ms: a.ms, vl: vl, origine: origine });
    });
  };
  try {
    prendre(mel_appliquerRemplacements_((f.ration100 || []).filter(function (a) { return a.kgBrut > 0.001; })), true, "Ration_100");
    prendre(((f.premix || {}).compo || []).filter(function (a) { return a.cible > 0; }), false, "Réglages génisses");
    prendre(((f.plemy || {}).lignes || []).filter(function (a) { return a.cible > 0; }), false, "Réglage Plémy");
    var perdus = e.perdus || [], touches = {}, connus = perdus.length > 0;
    perdus.forEach(function (p) {
      if (p.code) { touches[p.code] = true; return; }
      var t = p.nom ? tous.filter(function (a) { return mel_norm_(a.feuille) === mel_norm_(p.nom); }) : [];
      if (t.length) touches[t[0].code] = true; else connus = false;
    });
    var choix;
    if (connus) {
      choix = tous.filter(function (a) { return touches[a.code]; });
      if (!choix.length) return null;   // fourrage dans aucune ration : rien n'est calculé avec
    } else {
      lues.forEach(function (a) { if (a.code && a.ms > 0) lus[a.code] = true; });
      mel_lignes_(MEL_MS, 300).forEach(function (o) { mesures[String(o.code_ferme || "").toUpperCase()] = true; });
      choix = tous.filter(function (a) { return touches[a.code] || (!lus[a.code] && (mesures[a.code] || a.ms < 60)); });
      if (!choix.length) choix = tous;
    }
    return { cause: cause, aliments: choix.map(function (a) { return { nom: a.nom, ms_utilisee: a.ms, origine: a.origine, vl: a.vl }; }) };
  } catch (x) { return { cause: cause, aliments: [] }; }   // jamais bloquant ; l'avertissement reste
}

/* ---------- plan de chargement par tournée ---------- */
function mel_construirePlan_(f) {
  var t = [], rv = f.reglageVache, codes = {};
  (f.ration100Feuille || f.ration100).forEach(function (r) { codes[r.aliment.toLowerCase()] = r; });
  var nVL = f.vl.length;
  f.vl.forEach(function (m, k) {
    var lignes = m.lignes.filter(function (l) { return l.cible > 0.5; }).map(function (l) {
      var r = codes[l.aliment.toLowerCase()] || {};
      return { code: r.code || mel_code_("", l.aliment), aliment: l.aliment, cible: Math.round(l.cible), ms: r.ms || "" };
    });
    t.push({ id: nVL > 1 ? "VL" + (k + 1) : "VL", titre: "Vaches laitières" + (nVL > 1 ? " · mélangeuse " + (k + 1) + " sur " + nVL : ""), court: nVL > 1 ? "VL " + (k + 1) : "VL",
      lots: ["VL_BREHAND"], animaux: rv.vaches, pct: rv.pct, jours: 1, augeVide: rv.augeVide, distribution: rv.distribution, demain: rv.demain,
      heuresACouvrir: rv.heuresACouvrir, repartition: { VL_BREHAND: 1 }, animauxLots: { VL_BREHAND: rv.vaches },
      etapesFin: ["Distribuer aux VL"], lignes: lignes });
  });

  var g = f.premix;
  if (g.compo.length) {
    var parts = {}, anim = {}, tot = 0;
    g.lots.forEach(function (l) { if (!l.code || l.premix <= 0) return; parts[l.code] = (parts[l.code] || 0) + l.premix; anim[l.code] = (anim[l.code] || 0) + l.bovins; tot += l.premix; });
    for (var c in parts) parts[c] = tot ? Math.round(parts[c] / tot * 10000) / 10000 : 0;
    /* un nom court dans le texte de l'ordre = un nom plus long dans la composition : on compare le début des noms */
    var rang = function (x) {
      var n = x.aliment.toLowerCase();
      for (var i = 0; i < g.ordre.length; i++) if (g.ordre[i] && (n.indexOf(g.ordre[i]) === 0 || g.ordre[i].indexOf(n) === 0)) return i;
      return 99;
    };
    var compo = g.compo.filter(function (x) { return x.cible > 0.5; }).sort(function (a, b) { return rang(a) - rang(b); });
    var lignes = compo.map(function (x) { return { code: x.code, aliment: x.aliment, cible: Math.round(x.cible * 10) / 10, ms: x.ms }; });
    var kgLot = function (code) { var s = 0; g.lots.forEach(function (l) { if (l.code === code) s += l.premix; }); return Math.round(s); };
    var avant = [], fin = [];
    if (kgLot("GEN_HANGAR")) avant.push("au hangar génisses (" + kgLot("GEN_HANGAR") + " kg)");
    if (kgLot("TAR_MAGUELO")) avant.push("à Maguelo (" + kgLot("TAR_MAGUELO") + " kg)");
    var adds = g.additifs.filter(function (x) { return x.cible > 0.05 && x.lot; });
    adds.forEach(function (x, i) {
      lignes.push({ code: x.code, aliment: x.aliment, cible: Math.round(x.cible * 10) / 10, ms: "", lot: x.lot,
                    avant: i === 0 && avant.length ? "Distribue d'abord " + avant.join(", puis ") + "." : "" });
    });
    g.lots.forEach(function (l) { if (l.code === "PREPA" && l.premix > 0) fin.push("Distribuer " + l.nom + " (" + Math.round(l.premix) + " kg)"); });
    if (!adds.length) fin = avant.map(function (x) { return "Distribuer " + x; }).concat(fin);
    t.push({ id: "PREMIX", titre: "Prémix génisses et taries", court: "Prémix génisses-taries", lots: Object.keys(parts), jours: g.jours,
      repartition: parts, animauxLots: anim, melangeApres: compo.length - 1, etapesFin: fin.length ? fin : ["Distribuer"], lignes: lignes });
  }

  var p = f.plemy;
  if (p.lignes.length) t.push({ id: "PLEMY", titre: "Génisses Plémy", court: "Plémy", lots: ["GEN_PLEMY"], animaux: p.animaux, jours: p.jours,
    repartition: { GEN_PLEMY: 1 }, animauxLots: { GEN_PLEMY: p.animaux }, etapesFin: ["Distribuer aux génisses de Plémy"],
    lignes: p.lignes.filter(function (x) { return x.cible > 0.5; }).map(function (x) { return { code: x.code, aliment: x.aliment, cible: Math.round(x.cible), ms: x.ms }; }) });
  return { tournees: t };
}

/* Ration de la veille : composition validée la dernière fois, quantités VL recalculées avec l'effectif et le % du jour. */
function mel_planVeille_(ligne, f, planFeuille) {
  var s; try { s = JSON.parse(String(ligne.plan_json || "{}")); } catch (e) { return planFeuille.tournees; }
  if (!s.tournees) return planFeuille.tournees;
  var rv = f.reglageVache, fac = (s.vaches && s.pct && rv.vaches && rv.pct) ? (rv.vaches * rv.pct) / (s.vaches * s.pct) : 1;
  return s.tournees.map(function (t) {
    if (t.id.indexOf("VL") === 0 && fac !== 1) {
      t.lignes.forEach(function (l) { l.cible = Math.round(l.cible * fac); });
      t.animaux = rv.vaches; t.pct = rv.pct; t.augeVide = rv.augeVide; t.demain = rv.demain; t.heuresACouvrir = rv.heuresACouvrir;
    }
    t.titre += " (ration de la veille)";
    return t;
  });
}
function mel_compoChangee_(ligne, f) {
  try {
    var s = JSON.parse(String(ligne.plan_json || "{}")), a = {}, diff = false;
    (s.ration100 || []).forEach(function (r) { a[r.code + r.aliment] = r.kgBrut; });
    f.ration100.forEach(function (r) { if (Math.abs((a[r.code + r.aliment] || 0) - r.kgBrut) > 0.01) diff = true; });
    return diff;
  } catch (e) { return false; }
}

/* ---------- lectures du jour dans la base ---------- */
function mel_faitsDuJour_(tz) {
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), out = {};
  mel_lignes_(MEL_CHARG, 300).forEach(function (o) {
    if (String(o.type) !== "fin" || mel_dateStr_(o.date, tz) !== auj) return;
    out[String(o.tournee)] = { chauffeur: String(o.chauffeur), fin: mel_heureStr_(o.fin_distribution, tz), duree: Number(o.duree_chargement_min) || 0, hors: Number(o.hors_tolerance) || 0 };
  });
  return out;
}
function mel_bousesDuJour_(tz) {
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), out = {};
  mel_lignes_(MEL_BOUSES, 100).forEach(function (o) {
    if (mel_dateStr_(o.date, tz) === auj) out[String(o.code_lot)] = { niveau: String(o.niveau), prenom: String(o.prenom), heure: mel_heureStr_(o.heure, tz) };
  });
  return out;
}
function mel_msDuJour_(tz) {
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), out = {};
  mel_lignes_(MEL_MS, 100).forEach(function (o) {
    if (mel_dateStr_(o.date, tz) === auj) out[String(o.code_ferme)] = { ms: Number(o.ms_pct), prenom: String(o.prenom), heure: mel_heureStr_(o.heure, tz) };
  });
  return out;
}

/* =====================================================================
   v0.5 – Ration du jour automatique (effectif Horizon, MS, refus), ration validée pour les stocks,
   propositions des nutritionnistes. Quantités seulement : AUCUN prix, aucune MCA (la Partie Kevin les a).
   SEUL Kevin valide. La feuille mélangeuse reste en LECTURE SEULE : une proposition acceptée y est reportée par Kevin.
   ===================================================================== */
var MEL_PROPS = "Propositions_ration";
var MEL_ENT_PROPS = ["horodatage", "id", "date", "prenom", "role", "lot", "statut", "ration_json", "commentaire", "decide_par", "decide_le", "decision_commentaire"];

/* Tournées → par lot : animaux et kg brut par jour de chaque code ferme. */
function mel_lotsDeTournees_(tournees) {
  var lots = {};
  (tournees || []).forEach(function (t) {
    var j = Number(t.jours) > 0 ? Number(t.jours) : 1, al = t.animauxLots || {};
    (t.lignes || []).forEach(function (l) {
      var parts = {}; if (l.lot && MEL_LOTS[l.lot]) parts[l.lot] = 1; else parts = t.repartition || {};
      var code = String(l.code || "").toUpperCase();
      for (var c in parts) {
        if (!MEL_LOTS[c]) continue;
        var L = lots[c] || (lots[c] = { animaux: Number(al[c]) || ((t.lots || []).length === 1 ? Number(t.animaux) || null : null), aliments: {}, ms: {} });
        if (!code) continue;
        L.aliments[code] = Math.round(((L.aliments[code] || 0) + (Number(l.cible) || 0) * Number(parts[c]) / j) * 10) / 10;
        if (Number(l.ms) > 0) L.ms[code] = Number(l.ms);
      }
    });
  });
  return lots;
}
/* Pour les stocks : la dernière ration VALIDÉE par Kevin (photo plan_json), sinon la ration de la feuille. */
function mel_rationValidee_() {
  var tz = mel_tz_(), ok = null, tournees = null, date = "", source = "";
  mel_lignes_(MEL_PLANS, 200).forEach(function (o) { if (String(o.decision) === "Validée") ok = o; });
  if (ok) { try { var s = JSON.parse(String(ok.plan_json || "{}")); if (s.tournees && s.tournees.length) { tournees = s.tournees; date = mel_dateStr_(ok.date, tz); source = "ration validée par " + ok.prenom + " le " + date.slice(8, 10) + "/" + date.slice(5, 7) + (s.choix === "calculee" ? " (calculée)" : ""); } } catch (e) {} }
  if (!tournees) { tournees = mel_construirePlan_(mel_lireFeuille_()).tournees; date = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"); source = "ration de la mélangeuse (pas encore validée)"; }
  return { date: date, source: source, lots: mel_lotsDeTournees_(tournees) };
}
function mel_isoFr_(s) {
  var m = String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2);
  m = String(s || "").match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : "";
}
/* MS de chaque fourrage : celle de la feuille (analyse) et la dernière saisie dans l'appli (MS_fourrages).
   La saisie de l'appli s'applique si elle est plus récente que l'analyse, de moins de N jours, et différente d'au moins 0,5 point. */
function mel_msRecentes_(f, tz) {
  var out = {}, auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), jours = Number(mel_reglage_("melangeuse.ms_valide_jours", 14)) || 14;
  (f.analyses || []).forEach(function (a) { if (a.code) out[a.code] = { code: a.code, nom: a.nom, vigueur: a.ms || null, vigueurDate: mel_isoFr_(a.date) }; });
  mel_lignes_(MEL_MS, 300).forEach(function (o) {
    var c = String(o.code_ferme || "").toUpperCase(), d = mel_dateStr_(o.date, tz), ms = Number(o.ms_pct);
    if (!c || !(ms > 5 && ms < 100) || !d) return;
    var x = out[c] || (out[c] = { code: c, nom: String(o.fourrage || c), vigueur: null, vigueurDate: "" });
    if (!x.date || d >= x.date) { x.nouvelle = ms; x.date = d; x.par = String(o.prenom || ""); x.source = String(o.source || "pesée"); }
  });
  Object.keys(out).forEach(function (c) {
    var x = out[c], age = x.date ? (Date.parse(auj) - Date.parse(x.date)) / 864e5 : 999;
    x.applicable = !!(x.nouvelle && x.vigueur && x.date >= (x.vigueurDate || "") && age <= jours && Math.abs(x.nouvelle - x.vigueur) >= 0.5);
    x.aVerifier = !!(x.applicable && Math.abs(x.nouvelle - x.vigueur) > 5);
  });
  return out;
}
/* Ration du jour CALCULÉE : la feuille, puis effectif VL d'Horizon (export du jour, ≤ 3 jours) et MS récentes (kg MS gardés).
   Les refus ajustent ensuite la ration VL au chargement (R13). Rien n'est écrit dans la feuille. */
function mel_rationDuJour_(f, plan, tz) {
  var rv = f.reglageVache, out = { changements: [], effectif: null, ms: [], tournees: null, ration100: null, change: false };
  var tournees = JSON.parse(JSON.stringify(plan.tournees)), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var colonne = String(mel_reglage_("melangeuse.effectif_colonne", "Bréhand – Vache en lait")), eff = null, nH = null;
  try { if (typeof stocksEffectifsHorizon_ === "function") eff = stocksEffectifsHorizon_(); } catch (e) { eff = { erreur: e.message }; }
  if (eff && eff.date) for (var k in eff.valeurs) if (mel_norm_(k) === mel_norm_(colonne)) nH = Number(eff.valeurs[k]);
  var age = eff && eff.date ? (Date.parse(auj) - Date.parse(eff.date)) / 864e5 : null;
  out.effectif = { feuille: rv.vaches || null, horizon: nH, date: eff && eff.date || null, source: eff && eff.source || "", erreur: eff ? eff.erreur || "" : "export Horizon pas relié (Stocks.gs)", ancien: age !== null && age > 3 };
  if (nH > 0 && rv.vaches > 0 && age !== null && age <= 3 && Math.abs(nH - rv.vaches) >= 1) {
    var fac = nH / rv.vaches;
    out.effectif.facteur = Math.round(fac * 1000) / 1000;
    tournees.forEach(function (t) {
      if (String(t.id).indexOf("VL") !== 0) return;
      t.lignes.forEach(function (l) { l.cible = Math.round(l.cible * fac); });
      t.animaux = nH; t.animauxLots = { VL_BREHAND: nH };
    });
    out.changements.push({ type: "effectif", texte: "Vaches à la traite : " + nH + " dans Horizon (" + eff.date.slice(8, 10) + "/" + eff.date.slice(5, 7) + ") au lieu de " + rv.vaches + " dans la feuille : ration VL × " + String(out.effectif.facteur).replace(".", ",") + "." });
  }
  var M = mel_msRecentes_(f, tz);
  Object.keys(M).forEach(function (code) {
    var x = M[code]; out.ms.push(x);
    if (f.sourceRation === "appli") x.applicable = x.aVerifier = false;   // ration de l'appli : ces mesures ne la changent plus
    if (!x.applicable) return;
    var r = x.vigueur / x.nouvelle;   // même kg de MS : kg brut × MS ancienne ÷ MS nouvelle
    tournees.forEach(function (t) { t.lignes.forEach(function (l) { if (String(l.code).toUpperCase() === code) { l.cible = l.cible >= 100 ? Math.round(l.cible * r) : Math.round(l.cible * r * 10) / 10; l.ms = x.nouvelle; } }); });
    out.changements.push({ type: "ms", texte: x.nom + " : MS " + String(x.nouvelle).replace(".", ",") + " % (" + (x.par || "appli") + ", " + x.date.slice(8, 10) + "/" + x.date.slice(5, 7) + ") au lieu de " + String(x.vigueur).replace(".", ",") + " % : kg brut × " + String(Math.round(r * 1000) / 1000).replace(".", ",") + (x.aVerifier ? ". Gros écart : à vérifier." : ".") });
  });
  out.ration100 = (f.ration100 || []).map(function (a) {
    var x = M[a.code], ms = x && x.applicable ? x.nouvelle : a.ms;
    return { aliment: a.aliment, code: a.code, ms: ms, kgMS: a.kgMS, kgBrut: ms ? Math.round(a.kgMS / (ms / 100) * 100) / 100 : a.kgBrut, change: !!(x && x.applicable) };
  });
  out.tournees = tournees;
  out.change = out.changements.length > 0;
  out.totaux = tournees.map(function (t, i) { var a = 0, b = 0; t.lignes.forEach(function (l) { a += Number(l.cible) || 0; }); plan.tournees[i].lignes.forEach(function (l) { b += Number(l.cible) || 0; }); return { id: t.id, titre: t.titre, feuille: Math.round(b), calculee: Math.round(a) }; });
  return out;
}

/* ---------- module « ration » (ordinateur) : Kevin ; nutritionnistes seulement si Kevin les coche ---------- */
function mod_ration_roles_() { return ["kevin"]; }
function mel_estKevin_(u) { return u && (u.role === "kevin" || u.role === "admin"); }
/* Ration actuelle par animal et par lot (kg brut, kg MS) : VL = Ration_100 de la feuille ; autres lots = tournées du jour. */
function mel_rationsActuelles_(f, plan) {
  var out = { VL_BREHAND: (f.ration100 || []).filter(function (a) { return a.kgMS || a.kgBrut; }).map(function (a) { return { code: a.code, aliment: a.aliment, kgBrut: a.kgBrut, kgMS: a.kgMS, ms: a.ms }; }) };
  var lots = mel_lotsDeTournees_(plan.tournees), noms = {};
  plan.tournees.forEach(function (t) { t.lignes.forEach(function (l) { if (l.code) noms[String(l.code).toUpperCase()] = l.aliment; }); });
  Object.keys(lots).forEach(function (c) {
    if (c === "VL_BREHAND") return;
    var L = lots[c], n = Number(L.animaux) || 0;
    if (!n) return;
    out[c] = Object.keys(L.aliments).map(function (code) {
      var kb = L.aliments[code] / n, ms = L.ms[code] || null;
      return { code: code, aliment: noms[code] || code, kgBrut: Math.round(kb * 100) / 100, kgMS: ms ? Math.round(kb * ms / 100 * 100) / 100 : null, ms: ms };
    });
  });
  return out;
}
function mel_propositions_(u) {
  var tz = mel_tz_(), kev = mel_estKevin_(u);
  return mel_lignes_(MEL_PROPS, 200).filter(function (o) { return kev || mel_norm_(o.prenom) === mel_norm_(u.prenom); }).reverse().slice(0, 50).map(function (o) {
    var r = []; try { r = JSON.parse(String(o.ration_json || "[]")); } catch (e) {}
    return { id: String(o.id), date: mel_dateStr_(o.date, tz), prenom: String(o.prenom), lot: String(o.lot), statut: String(o.statut || "à étudier"), aliments: r,
             commentaire: String(o.commentaire || ""), decidePar: String(o.decide_par || ""), decideLe: mel_dateStr_(o.decide_le, tz), decisionCommentaire: String(o.decision_commentaire || "") };
  });
}
function mod_ration_etat_(u, p) {
  var tz = mel_tz_(), f = mel_lireFeuille_(), plan = mel_construirePlan_(f), kev = mel_estKevin_(u);
  var rj = mel_rationDuJour_(f, plan, tz);
  var out = { date: Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), kevin: kev, lots: MEL_LOTS, vaches: f.reglageVache.vaches, pct: f.reglageVache.pct,
    ration100: f.ration100, actuelles: mel_rationsActuelles_(f, plan), rationJour: { effectif: rj.effectif, ms: rj.ms, changements: rj.changements, ration100: rj.ration100, totaux: rj.totaux, change: rj.change },
    propositions: mel_propositions_(u), ms_alerte: mel_msAlerte_(f), source: "feuille mélangeuse (lecture seule) · quantités seulement" };
  if (kev) {
    var v = null; mel_lignes_(MEL_PLANS, 50).forEach(function (o) { if (mel_dateStr_(o.date, tz) === out.date) v = o; });
    out.validation = v ? { decision: String(v.decision), par: String(v.prenom), a: mel_heureStr_(v.heure, tz), calculee: /ration calculée/.test(String(v.proposition || "")) } : null;
    out.limite = String(mel_reglage_("melangeuse.heure_limite", "08:30"));
  }
  return out;
}
/* Proposition d'un nutritionniste (ou de Kevin) : kg MS par animal et par jour, aliment par aliment. */
function mod_ration_proposer_(u, p) {
  if (!(mel_estKevin_(u) || u.role === "nutritionniste")) throw new Error("Seuls Kevin et les nutritionnistes proposent une ration.");
  var lot = MEL_LOTS[p.lot] ? p.lot : "VL_BREHAND", al = (p.aliments || []).slice(0, 30).map(function (a) {
    return { code: String(a.code || "").toUpperCase().slice(0, 8), aliment: String(a.aliment || "").slice(0, 80), kgMS: mel_nombre_(a.kgMS, 0, 40, "kg MS de " + String(a.aliment || "l'aliment")) };
  }).filter(function (a) { return a.aliment; });
  if (!al.length) throw new Error("Aucun aliment dans la proposition.");
  var com = String(p.commentaire || "").slice(0, 800);
  if (/\u20ac|\beur(os)?\b|\bprix\b|\bco[uû]t\b|\bmca\b/i.test(com)) throw new Error("Pas de prix ni de coût ici : Kevin les voit dans sa partie.");
  var tz = mel_tz_(), m = new Date(), jour = Utilities.formatDate(m, tz, "yyyyMMdd");
  var ini = String(u.prenom || "XX").split(/[\s-]+/).filter(String), code = (ini.length > 1 ? ini[0][0] + ini[1][0] : String(ini[0] || "XX").slice(0, 2)).toUpperCase();
  code = mel_norm_(code).toUpperCase().replace(/[^A-Z]/g, "X").slice(0, 2) || "XX";
  var n = mel_lignes_(MEL_PROPS, 500).filter(function (o) { return String(o.id).indexOf("P-" + jour + "-" + code + "-") === 0; }).length + 1;
  var id = "P-" + jour + "-" + code + "-" + ("0" + n).slice(-2);
  mel_ajouter_(MEL_PROPS, MEL_ENT_PROPS, { horodatage: m, id: id, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), prenom: u.prenom, role: u.role, lot: lot,
    statut: "à étudier", ration_json: JSON.stringify(al).slice(0, 45000), commentaire: com });
  mel_journal_(u, "proposition de ration", id + " · " + MEL_LOTS[lot] + " · " + al.length + " aliments");
  if (!mel_estKevin_(u) && typeof messageApi_ === "function") { try { messageApi_(u.prenom, "kevin", "Nouvelle proposition de ration (" + MEL_LOTS[lot] + ") de " + u.prenom + " : " + id + ".", "ration?onglet=propositions", "ration"); } catch (e) {} }
  var r = mod_ration_etat_(u, {}); r.nouvelle = id; return r;
}
/* SEUL Kevin décide. Acceptée = à reporter par Kevin dans la feuille mélangeuse (l'appli ne l'écrit pas). */
function mod_ration_decider_(u, p) {
  if (!mel_estKevin_(u)) throw new Error("Seul Kevin valide une proposition.");
  var d = String(p.decision || "");
  if (["acceptée", "refusée", "à revoir"].indexOf(d) < 0) throw new Error("Décision inconnue.");
  var sh = SpreadsheetApp.getActive().getSheetByName(MEL_PROPS);
  if (!sh || sh.getLastRow() < 2) throw new Error("Proposition introuvable.");
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], ids = sh.getRange(2, ent.indexOf("id") + 1, sh.getLastRow() - 1, 1).getValues(), ligne = -1;
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(p.id)) ligne = i + 2;
  if (ligne < 0) throw new Error("Proposition introuvable.");
  var tz = mel_tz_(), m = new Date(), auteur = String(sh.getRange(ligne, ent.indexOf("prenom") + 1).getValue());
  var mettre = function (col, v) { var c = ent.indexOf(col); if (c >= 0) sh.getRange(ligne, c + 1).setValue(caseApi_(v)); };
  mettre("statut", d); mettre("decide_par", u.prenom); mettre("decide_le", "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd")); mettre("decision_commentaire", String(p.commentaire || "").slice(0, 500));
  mel_journal_(u, "décision proposition", p.id + " : " + d);
  if (auteur && mel_norm_(auteur) !== mel_norm_(u.prenom) && typeof messageApi_ === "function") { try { messageApi_(u.prenom, auteur, "Ta proposition " + p.id + " : " + d + " par Kevin." + (p.commentaire ? " « " + String(p.commentaire).slice(0, 200) + " »" : ""), "ration?onglet=propositions", "ration"); } catch (e) {} }
  return mod_ration_etat_(u, {});
}
/* Kevin saisit une MS (analyse du labo, estimation) : la ration du jour est recalculée tout de suite (à valider par lui). */
function mod_ration_ms_(u, p) {
  if (!mel_estKevin_(u)) throw new Error("Seul Kevin saisit une MS ici (les salariés la pèsent dans la mélangeuse).");
  var ms = mel_nombre_(p.ms, 5, 95, "MS (%)"), code = String(p.code || "").toUpperCase();
  if (!/^(A\d{3}|P\d{2})$/.test(code)) throw new Error("Choisis le fourrage.");
  var tz = mel_tz_(), m = new Date(), vig = Number(p.msVigueur) || "";
  /* v0.5.6b : plus de 2 points d'écart avec l'analyse officielle → 2e analyse obligatoire ; on garde la moyenne */
  var ms1 = ms, ms2 = "", seuil = Number(String(mel_reglage_("melangeuse.ms_ecart_2e_analyse", 2)).replace(",", ".")) || 2;
  if (vig && Math.abs(ms - vig) > seuil) {
    if (p.ms2 === undefined || p.ms2 === null || p.ms2 === "") throw new Error("Plus de " + seuil + " points d'écart avec l'analyse (" + vig + " %) : tape une 2e analyse pour valider.");
    ms2 = mel_nombre_(p.ms2, 5, 95, "2e analyse (%)"); ms = Math.round((ms1 + ms2) / 2 * 10) / 10;
  }
  mel_ajouter_(MEL_MS, MEL_ENT_MS.concat(["source", "ms_analyse_1", "ms_analyse_2"]), { ms_analyse_1: ms2 === "" ? "" : ms1, ms_analyse_2: ms2, horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), heure: "'" + Utilities.formatDate(m, tz, "HH:mm"), prenom: u.prenom,
    code_ferme: code, fourrage: String(p.fourrage || "").slice(0, 80), ms_pct: ms, ms_en_vigueur_pct: vig, ecart_points: vig ? Math.round((ms - vig) * 10) / 10 : "",
    raison_sans_photo: "saisie directe", source: String(p.source || "saisie de Kevin").slice(0, 60) });
  mel_journal_(u, "MS (saisie directe)", code + " : " + ms + " %");
  return mod_ration_etat_(u, {});
}

/* ---------- outils (préfixe mel_) ---------- */
function mel_tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function mel_dateStr_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : String(v || "").replace(/^'/, ""); }
function mel_heureStr_(v, tz) { return v instanceof Date ? Utilities.formatDate(v, tz, "HH:mm") : String(v || "").replace(/^'/, ""); }
function mel_code_(code, nom) {
  var c = String(code || "").trim();
  if (/^(A\d{3}|P\d{2})$/.test(c)) return c;
  var t = mel_codesSecours_(), k = String(nom || "").trim().toLowerCase();
  return (Object.prototype.hasOwnProperty.call(t, k) && t[k]) || "";
}
function mel_nombre_(v, min, max, quoi) {
  var n = Number(String(v).replace(",", ".").replace(/\s/g, ""));
  if (v === "" || v === null || v === undefined || isNaN(n) || n < min || n > max) throw new Error(quoi + " : un nombre entre " + min + " et " + max + ".");
  return n;
}
/* Réglages de Kevin : ceux du socle s'il les fournit (reglageApi_), sinon la propriété de script REGLAGES (JSON), sinon le défaut. */
function mel_reglage_(cle, defaut) {
  if (typeof reglageApi_ === "function") { try { var r = reglageApi_(cle, defaut); if (r !== undefined && r !== null && r !== "") return r; } catch (e) {} }
  try { var m = typeof reglagesProprietesApi_ === "function" ? reglagesProprietesApi_() : JSON.parse(PropertiesService.getScriptProperties().getProperty("REGLAGES") || "{}"); if (m[cle] !== undefined) return m[cle]; } catch (e) {}
  return defaut;
}
function mel_lignes_(nom, n) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return [];
  var ent = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var k = Math.min(sh.getLastRow() - 1, n), deb = sh.getLastRow() - k + 1;
  return sh.getRange(deb, 1, k, ent.length).getValues().map(function (r) { var o = {}; ent.forEach(function (e, i) { o[String(e)] = r[i]; }); return o; });
}
function mel_ajouter_(nom, entetes, o) {
  var sh = ongletApi_(nom, entetes), large = sh.getLastColumn();
  var ent = large > 0 ? sh.getRange(1, 1, 1, large).getValues()[0] : [];
  var manque = entetes.filter(function (e) { return ent.indexOf(e) < 0; });
  if (manque.length) {
    /* v0.6.4 : la feuille est agrandie AVANT d'écrire un en-tête au-delà de sa dernière colonne (Chargements : 39 sur 39) */
    try {
      mel_agrandir_(sh, large + manque.length);
      sh.getRange(1, large + 1, 1, manque.length).setValues([manque]).setFontWeight("bold");
      ent = ent.concat(manque);
    } catch (e) {
      /* un poids ne se perd jamais pour une colonne en plus : la ligne s'écrit dans les colonnes qui existent, et le journal le dit */
      if (nom !== MEL_CHARG || ent.indexOf("id_chargement") < 0) throw e;
      mel_journal_({ prenom: "serveur", role: "" }, "colonnes manquantes", nom + " : " + manque.join(", ") + " pas ajoutées (" + String(e.message || e).slice(0, 120) + ")");
    }
  }
  sh.appendRow(ent.map(function (e) { return o[e] === undefined ? "" : o[e]; }).map(caseApi_));
}
function mel_agrandir_(sh, colonnes) {
  if (typeof sh.getMaxColumns !== "function") return;
  var max = sh.getMaxColumns();
  if (max < colonnes) sh.insertColumnsAfter(max, colonnes - max);
}
function mel_existe_(nom, idChargement) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nom);
  if (!sh || sh.getLastRow() < 2) return false;
  var col = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf("id_chargement") + 1;
  if (col < 1) return false;
  var k = Math.min(sh.getLastRow() - 1, 500), v = sh.getRange(sh.getLastRow() - k + 1, col, k, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === idChargement) return true;
  return false;
}
function mel_dossier_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("MEL_DOSSIER");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName("Arvorik – photos appli");
  var racine = it.hasNext() ? it.next() : DriveApp.createFolder("Arvorik – photos appli");
  var it2 = racine.getFoldersByName("Mélangeuse");
  var d = it2.hasNext() ? it2.next() : racine.createFolder("Mélangeuse");
  props.setProperty("MEL_DOSSIER", d.getId());
  return d;
}
function mel_photo_(photo, nom) {
  var b64 = String((photo && photo.base64) || "").replace(/^data:[^,]*,/, "");
  if (!b64) return "";
  if (b64.length > 6000000) throw new Error("Photo trop lourde.");
  var type = /^image\/(jpeg|png|webp)$/.test(String(photo.type)) ? photo.type : "image/jpeg";
  return mel_dossier_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), type, nom + (type === "image/png" ? ".png" : ".jpg"))).getId();
}
function mel_journal_(u, action, detail) {
  if (typeof journalApi_ === "function") { try { journalApi_(u, action, detail); } catch (e) {} }
}

/* Rôles par défaut (mêmes que modules/melangeuse.js) : le socle (Api.gs) les applique ; une case cochée par Kevin passe avant. */
function mod_melangeuse_roles_() { return ["chauffeur", "salarie", "kevin"]; }

/* =====================================================================
   v0.5.6 (Kevin, 07/12/2026) – RATION VL CALCULÉE PAR L'APPLI, RECALCULÉE EN DIRECT
   - Ration de base = Ration_100 de la feuille (kg brut / VL à 100 %), validée par Kevin : il ne valide plus chaque
     jour, seulement quand il change la ration.
   - % du jour : même calcul que l'ancienne feuille (Réglage vache) : ce que les VL ont mangé depuis la distribution
     précédente (kg ÷ vaches ÷ heures jusqu'à « auge vide », heure donnée par les refus notés dans l'appli) × heures
     à couvrir jusqu'à la distribution de demain × (1 + marge de refus, 3 % : réglage melangeuse.vl_marge_refus_pct).
   - Rythme : jour du prémix génisses + Plémy (tous les N jours, N = « Ration à distribuer pour » de Réglages génisses)
     = 1 seule mélangeuse VL, au plus 10 000 kg (melangeuse.vl_max_kg ; v0.6.1, avant 10 500) ; les autres jours : 2 mélangeuses
     si le besoin dépasse 10 000 kg ; la veille d'un jour prémix, on charge en plus ce qui manquera le lendemain (anticipation).
   - Mélangeuse 2 = besoin du jour − ce que la mélangeuse 1 a vraiment chargé (appli OU ancienne feuille), aliment par aliment.
   - Ordre de chargement choisi sur le téléphone, repris le lendemain (onglet Ordre_chargement de la base).
   - Heures des mélangeuses et nombre de mélangeuses : donnés dans l'appli (onglet VL_jour de la base).
   La feuille mélangeuse reste en LECTURE SEULE (Historique, Historique rations lus seulement).
   ===================================================================== */
var MEL_VLJOUR = "VL_jour";
/* v0.6.1 : colonnes de la page « Avant la mélangeuse » (vaches, refus visés, prépa, heures de ration, jusqu'à quand) et de la
   mélangeuse de 10 t (dix_num = n° de la mélangeuse lancée à 10 t ; mel2_quand = 2e mélangeuse « matin » (à la suite) ou « soir » (= à l'heure choisie, mel2_heure), choix de Kevin) */
var MEL_ENT_VLJOUR = ["horodatage", "date", "prenom", "nb_melangeuses", "heure_mel1", "heure_mel2", "demain", "pct_force", "pct_veille", "debut_veille", "commentaire", "ajust_h",
  "vaches", "marge_pct", "prepa_vaches", "heures_ration", "jusqua", "mel2_quand", "dix_num", "mel2_heure",
  "auge_vide", "portee"];   // v0.6.7 : toujours à la fin
/* Kevin, 28/12/2026 : une mélangeuse se prépare à 10 000 kg au plus ; jusqu'à 11 000 kg seulement après une erreur de chargement
   (recalcul en direct sur le téléphone). Deux réglages, déclarés dans modules/melangeuse.js. */
var MEL_VL_CAP_DEFAUT = 10000, MEL_VL_CAP_ERREUR_DEFAUT = 11000;
function mel_vlCaps_() {
  var cap = mel_num_(mel_reglage_("melangeuse.vl_max_kg", MEL_VL_CAP_DEFAUT)) || MEL_VL_CAP_DEFAUT;
  var capMax = mel_num_(mel_reglage_("melangeuse.vl_max_ajuste_kg", MEL_VL_CAP_ERREUR_DEFAUT)) || MEL_VL_CAP_ERREUR_DEFAUT;
  var RG = typeof planning_regles_ === "function" ? planning_regles_() : null;   // Planning.gs : la taille visée de Kevin
  if (RG && RG.tailleMax) cap = RG.tailleMax;
  return { cap: cap, capMax: Math.max(cap, capMax) };
}
/* Kevin, Xavier (responsable) : choisissent quand faire la 2e mélangeuse */
function mel_peutChoisirMel2_(u) { return !!(u && (u.role === "kevin" || u.role === "admin" || u.responsable)); }
var MEL_ORDRE = "Ordre_chargement";
var MEL_ENT_ORDRE = ["horodatage", "date", "prenom", "tournee", "ordre"];
/* ordre de base (Kevin, consigne 15) : [mots-clés des noms d'aliments, rang]. La liste est lue de haut en bas, le premier mot trouvé compte
   (« mélange minéral » = minéral, « maïs Plémy » = Plémy) ; le rang, lui, donne l'ordre de chargement : foin ou paille, orge-farine,
   minéral, herbe, soja, maïs silo, maïs Plémy en dernier. */
var MEL_ORDRE_VL_DEFAUT = [["foin|paille", 0], ["mineral", 2], ["melange|orge|farine", 1], ["herbe", 3], ["soy|soja|correcteur", 4], ["plemy", 6], ["mais", 5]];

function mel_vlActif_() { return !/^(non|feuille|off|0)$/i.test(String(mel_reglage_("melangeuse.vl_calcul", "appli"))); }
function mel_min_(s) { var m = /^(\d{1,2})[:h](\d{2})/.exec(String(s || "").trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
function mel_hhmm_(min) { min = ((Math.round(min) % 1440) + 1440) % 1440; return ("0" + Math.floor(min / 60)).slice(-2) + ":" + ("0" + (min % 60)).slice(-2); }
function mel_num_(s) { var n = Number(String(s === null || s === undefined ? "" : s).replace(/[\s  ]/g, "").replace("%", "").replace(",", ".")); return isFinite(n) ? n : null; }
function mel_jours_(a, b) { return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5); }   // b − a en jours (dates AAAA-MM-JJ)
function mel_cleAliment_(a) { return String(a.code || "").toUpperCase() || mel_norm_(a.aliment); }

/* --- lectures de la feuille mélangeuse (LECTURE SEULE), mises dans mel_lireFeuille_ --- */
/* Historique : une ligne par jour et par lot (archivage). → [{date, lot, bovins, kgVL, distribution:"AAAA-MM-JJ HH:mm", pctReel}] */
function mel_lireHistoVL_(ss, tz) {
  var sh = ss.getSheetByName("Historique"); if (!sh || sh.getLastRow() < 3) return [];
  var n = sh.getLastRow(), k = Math.min(n - 2, 12), nc = Math.min(Math.max(sh.getLastColumn(), 20), 40);
  var ent = sh.getRange(2, 1, 1, nc).getValues()[0].map(function (x) { return mel_norm_(x); });
  var col = function (re) { for (var i = 0; i < ent.length; i++) if (re.test(ent[i])) return i; return -1; };
  var cD = col(/^date$/), cL = col(/^lot$/), cB = col(/^bovins$/), cK = col(/^kg brut vl$/), cDi = col(/^distribution$/), cP = col(/^reellement distribue$/);
  if (cD < 0 || cDi < 0) return [];
  return sh.getRange(n - k + 1, 1, k, nc).getValues().map(function (r) {
    var d = r[cD] instanceof Date ? Utilities.formatDate(r[cD], tz, "yyyy-MM-dd") : mel_isoFr_(r[cD]);
    var di = r[cDi] instanceof Date ? Utilities.formatDate(r[cDi], tz, "yyyy-MM-dd HH:mm") : "";
    return { date: d, lot: String(cL >= 0 ? r[cL] : ""), bovins: Number(cB >= 0 ? r[cB] : 0) || 0, kgVL: Number(cK >= 0 ? r[cK] : 0) || 0, distribution: di, pctReel: Number(cP >= 0 ? r[cP] : 0) || 0 };
  }).filter(function (x) { return x.date; });
}
/* Historique rations : une ligne par aliment pesé (écrite au fil des pesées) ; on garde les 4 derniers jours. */
function mel_lireHistoRations_(ss, tz) {
  var sh = ss.getSheetByName("Historique rations"); if (!sh || sh.getLastRow() < 2) return [];
  var n = sh.getLastRow(), k = Math.min(n - 1, 700), v = sh.getRange(n - k + 1, 1, k, 14).getDisplayValues();
  var lim = Utilities.formatDate(new Date(new Date().getTime() - 7 * 864e5), tz, "yyyy-MM-dd");
  var out = [];
  v.forEach(function (r) {
    var d = mel_isoFr_(r[0]); if (!d || d < lim) return;
    out.push({ date: d, heure: String(r[1] || "").slice(0, 5), lot: String(r[2] || ""), mel: String(r[3] || ""), type: String(r[4] || ""), aliment: String(r[5] || ""),
               prevu: mel_num_(r[6]), charge: mel_num_(r[7]), operateur: String(r[9] || ""), cle: String(r[12] || ""), heureSaisie: String(r[13] || "").slice(0, 5) });
  });
  return out;
}

/* --- réglages du jour donnés dans l'appli (onglet VL_jour) : la dernière valeur non vide de chaque champ, aujourd'hui --- */
function mel_vlParamsJour_(tz, auj) {
  var o = {}, hier = mel_isoPlus_(auj, -1), demainHier = "", toujours = 0, toujoursLe = "";
  mel_lignes_(MEL_VLJOUR, 1000).forEach(function (r) {
    var dr = mel_dateStr_(r.date, tz), dem = mel_heureStr_(r.demain, tz);
    if (String(r.portee || "") === "toujours" && String(r.nb_melangeuses || "") !== "") { toujours = Number(r.nb_melangeuses) || 0; toujoursLe = r.horodatage instanceof Date ? Utilities.formatDate(r.horodatage, tz, "yyyy-MM-dd HH:mm") : String(r.horodatage || "").replace(/^'/, "").slice(0, 16); }   // v0.6.7 : « tous les jours, jusqu'à ce que je change »
    if (dr === hier && dem !== "") demainHier = dem === "auto" ? "" : dem;
    if (dr !== auj) return;
    if (String(r.nb_melangeuses || "") !== "") { if (r.portee) o.nb_portee = String(r.portee); else delete o.nb_portee; }
    if (String(r.auge_vide || "") !== "") o.auge_vide_t = new Date(r.horodatage).getTime();   // quand la personne l'a dit
    MEL_ENT_VLJOUR.forEach(function (c) {
      if (c === "horodatage" || c === "date" || c === "portee") return;
      var x = r[c] instanceof Date ? Utilities.formatDate(r[c], tz, "HH:mm") : String(r[c] === undefined || r[c] === null ? "" : r[c]).replace(/^'/, "");
      if (x !== "") o[c] = x === "auto" ? "" : x;
    });
    if (String(r.portee || "") === "toujours") { delete o.nb_melangeuses; delete o.nb_portee; }   // « tous les jours » : même règle aujourd'hui que les autres jours (jour de Plémy : 1)
    o.par = String(r.prenom || "");
  });
  if (demainHier) o.demain_dit_hier = demainHier;
  if (toujours > 0) { o.nb_toujours = toujours; Object.defineProperty(o, "nb_toujours_le", { value: toujoursLe }); }
  return o;
}
function mod_melangeuse_vljour_(u, p) {
  var tz = mel_tz_(), m = new Date(), auj = Utilities.formatDate(m, tz, "yyyy-MM-dd"), o = { horodatage: m, date: "'" + auj, prenom: u.prenom }, n = 0;
  var h = function (k, champ) {
    if (p[k] === undefined || p[k] === null || p[k] === "") return;
    var s = String(p[k]).trim(); if (s === "auto") { o[champ] = "auto"; n++; return; }
    var x = mel_min_(s); if (x === null || x >= 1440) throw new Error("Heure invalide : " + s);
    o[champ] = "'" + mel_hhmm_(x); n++;
  };
  h("mel1", "heure_mel1"); h("mel2", "heure_mel2"); h("demain", "demain");
  h("augeVide", "auge_vide"); if (o.auge_vide) o.horodatage = mel_quandGeste_(p, m);   // v0.6.7 : l'heure où c'est dit compte
  if (p.nb !== undefined && p.nb !== null && p.nb !== "") {
    if (String(p.nb) === "auto") o.nb_melangeuses = "auto";
    else { var nb = Number(p.nb); if ([1, 2, 3].indexOf(nb) < 0) throw new Error("Nombre de mélangeuses : 1, 2 ou 3."); o.nb_melangeuses = nb; }
    n++;
  }
  if (p.portee !== undefined && p.portee !== null && p.portee !== "") {   // v0.6.7 : le nombre de mélangeuses vaut pour aujourd'hui, ou tous les jours
    if (["jour", "toujours"].indexOf(String(p.portee)) < 0) throw new Error("Pour aujourd'hui seulement, ou tous les jours ?");
    if (o.nb_melangeuses === undefined) throw new Error("Choisis d'abord 1 ou 2 distributions.");
    if (String(p.portee) === "toujours" && !mel_peutChoisirMel2_(u)) throw new Error("C'est Kevin qui choisit pour tous les jours.");
    o.portee = String(p.portee);
  }
  if (p.pctForce !== undefined && p.pctForce !== null && p.pctForce !== "") {
    if (!mel_estKevin_(u)) throw new Error("Seul Kevin change le % du jour.");
    if (String(p.pctForce) === "auto") o.pct_force = "auto";
    else { var pf = mel_num_(p.pctForce); if (!(pf >= 50 && pf <= 160)) throw new Error("% du jour entre 50 et 160."); o.pct_force = pf; }
    n++;
  }
  if (p.pctVeille !== undefined && p.pctVeille !== null && p.pctVeille !== "") {
    if (String(p.pctVeille) === "auto") o.pct_veille = "auto";
    else { var pv = mel_num_(p.pctVeille); if (!(pv >= 30 && pv <= 200)) throw new Error("% distribué la veille entre 30 et 200."); o.pct_veille = pv; }
    n++;
  }
  if (p.debutVeille) {
    var dv = String(p.debutVeille).trim();
    if (dv === "auto") o.debut_veille = "auto";
    else { if (mel_min_(dv) === null) throw new Error("Heure de la distribution d'hier invalide."); o.debut_veille = "'" + mel_hhmm_(mel_min_(dv)); }
    n++;
  }
  if (p.ajustH !== undefined && p.ajustH !== null && p.ajustH !== "") {   // v0.5.9 : ± heures sur les mélangeuses du jour
    if (String(p.ajustH) === "auto" || Number(p.ajustH) === 0) o.ajust_h = "auto";
    else { var ah = mel_num_(p.ajustH); if (!(ah >= -6 && ah <= 12)) throw new Error("Ajustement entre −6 h et +12 h."); o.ajust_h = ah; }
    n++;
    if (p.heures === undefined || p.heures === null || p.heures === "") o.heures_ration = "auto";   // ± heures après la page « Avant » : le dernier geste compte
  }
  /* v0.6.1 : page « Avant la mélangeuse » (tout modifiable à la main ; le téléphone calcule, la base garde le choix) */
  var nb2 = function (k, champ, min, max, quoi) {
    if (p[k] === undefined || p[k] === null || p[k] === "") return;
    if (String(p[k]) === "auto") { o[champ] = "auto"; n++; return; }
    var x = mel_num_(p[k]); if (x === null || x < min || x > max) throw new Error(quoi + " : entre " + min + " et " + max + ".");
    o[champ] = x; n++;
  };
  nb2("vaches", "vaches", 1, 2000, "Nombre de vaches");
  nb2("margePct", "marge_pct", 0, 20, "Refus visés (%)");
  nb2("prepaVaches", "prepa_vaches", 0, 200, "Vaches en prépa vêlage");
  nb2("heures", "heures_ration", 0, 96, "Heures de ration");
  if (o.heures_ration !== undefined && o.heures_ration !== "auto" && (p.ajustH === undefined || p.ajustH === null || p.ajustH === "")) o.ajust_h = "auto";   // les heures de la page remplacent les ± heures
  if (p.jusqua) {
    var jq = String(p.jusqua).trim();
    if (jq !== "auto" && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(jq)) throw new Error("Jusqu'à quand : AAAA-MM-JJ HH:MM.");
    o.jusqua = jq === "auto" ? "auto" : "'" + jq; n++;
  }
  if (p.mel2Quand !== undefined && p.mel2Quand !== null && p.mel2Quand !== "") {
    /* v0.6.1 (Kevin, 20/12 à 21 h) : 2e mélangeuse « à la suite » (matin) ou « à l'heure que je choisis » (soir + mel2Heure, n'importe
       quand dans la journée) : plus d'heure fixe le soir. Kevin choisit. */
    var q = String(p.mel2Quand);
    if (["matin", "soir", "auto"].indexOf(q) < 0) throw new Error("2e mélangeuse : « à la suite » ou « à l'heure choisie ».");
    if (!mel_peutChoisirMel2_(u)) throw new Error("C'est Kevin qui choisit quand faire la 2e mélangeuse.");
    if (q === "soir") {
      var hq = mel_min_(String(p.mel2Heure === undefined || p.mel2Heure === null ? "" : p.mel2Heure).trim());
      if (hq === null || hq >= 1440) throw new Error("2e mélangeuse : choisis l'heure.");
      o.mel2_heure = "'" + mel_hhmm_(hq);
    } else o.mel2_heure = "auto";
    o.mel2_quand = q; n++;
  }
  if (p.dixT !== undefined && p.dixT !== null && p.dixT !== "") {   // v0.6.1 : mélangeuse de 10 t lancée (n° de la mélangeuse du jour)
    if (String(p.dixT) === "auto") o.dix_num = "auto";
    else { var dn = Number(p.dixT); if ([1, 2, 3].indexOf(dn) < 0) throw new Error("Mélangeuse de 10 t : n° 1, 2 ou 3."); o.dix_num = dn; }
    n++;
  }
  if (p.commentaire) o.commentaire = String(p.commentaire).slice(0, 200);
  if (!n) throw new Error("Rien à changer.");
  /* saisie partie de la file hors réseau : elle compte pour le jour où elle a été faite */
  if (p._cree && Number(p._cree) > 0 && m.getTime() - Number(p._cree) < 36 * 36e5) o.date = "'" + Utilities.formatDate(new Date(Number(p._cree)), tz, "yyyy-MM-dd");
  mel_ajouter_(MEL_VLJOUR, MEL_ENT_VLJOUR, o);
  mel_journal_(u, "VL du jour", JSON.stringify(p).slice(0, 200));
  return p.sansPlan ? { recu: true } : mod_melangeuse_plan_(u, {});
}

/* --- ordre de chargement : le dernier choisi (n'importe quel jour) ; sinon l'ordre de base --- */
function mel_vlOrdreEnregistre_() {
  var l = mel_lignes_(MEL_ORDRE, 60).filter(function (r) { return String(r.tournee) === "VL"; });
  if (!l.length) return null;
  var r = l[l.length - 1];
  var quand = r.horodatage instanceof Date ? Utilities.formatDate(r.horodatage, mel_tz_(), "yyyy-MM-dd HH:mm") : "";
  try { var a = JSON.parse(String(r.ordre || "[]")); return Array.isArray(a) && a.length ? { ordre: a.map(String), par: String(r.prenom || ""), date: mel_dateStr_(r.date, mel_tz_()), quand: quand } : null; } catch (e) { return null; }
}
function mod_melangeuse_ordre_(u, p) {
  var a = (p.ordre || []).map(function (x) { return String(x).slice(0, 60); }).filter(String).slice(0, 30);
  if (!a.length) throw new Error("Ordre vide.");
  var tz = mel_tz_(), m = new Date();
  mel_ajouter_(MEL_ORDRE, MEL_ENT_ORDRE, { horodatage: m, date: "'" + Utilities.formatDate(m, tz, "yyyy-MM-dd"), prenom: u.prenom, tournee: "VL", ordre: JSON.stringify(a) });
  mel_journal_(u, "ordre de chargement VL", a.join(" → ").slice(0, 300));
  return p.sansPlan ? { recu: true } : mod_melangeuse_plan_(u, {});
}
function mel_rangOrdre_(lignes, enr) {
  var rangDefaut = function (l) {
    var n = mel_norm_(l.aliment);
    for (var i = 0; i < MEL_ORDRE_VL_DEFAUT.length; i++) {
      var mots = MEL_ORDRE_VL_DEFAUT[i][0].split("|");
      for (var j = 0; j < mots.length; j++) if ((" " + n + " ").indexOf(mots[j]) >= 0) return MEL_ORDRE_VL_DEFAUT[i][1];
    }
    return 99;
  };
  return lignes.map(function (l, k) {
    var c = mel_cleAliment_(l), i = enr ? enr.indexOf(c) : -1;
    if (i < 0 && enr) i = enr.indexOf(mel_norm_(l.aliment));
    return { l: l, r: i >= 0 ? i : 100 + rangDefaut(l), k: k };
  }).sort(function (a, b) { return a.r - b.r || a.k - b.k; }).map(function (x) { return x.l; });
}

/* --- distribution précédente : la dernière journée VL avant aujourd'hui (appli ou ancienne feuille) --- */
function mel_vlPrecedent_(f, tz, auj) {
  var app = {};
  mel_lignes_(MEL_CHARG, 800).forEach(function (o) {
    var d = mel_dateStr_(o.date, tz);
    if (String(o.type) !== "fin" || !/^VL/.test(String(o.tournee)) || !d || d >= auj) return;
    var x = app[d] || (app[d] = { date: d, kg: 0, debut: "", vaches: 0, source: "appli" });
    x.kg += Number(o.pese_net_kg) || 0;
    var h = mel_heureStr_(o.fin_distribution, tz);
    if (mel_min_(h) !== null && (!x.debut || mel_min_(h) < mel_min_(x.debut))) x.debut = h;
    x.vaches = Math.max(x.vaches, Number(o.animaux) || 0);
  });
  var feuille = {};
  (f.histoVL || []).forEach(function (h) {
    if (!/^v/i.test(h.lot) || !h.date || h.date >= auj || !(h.kgVL > 0) || !(h.bovins > 0)) return;
    feuille[h.date] = { date: h.date, kg: Math.round(h.kgVL * h.bovins), debut: h.distribution ? h.distribution.slice(11, 16) : "", debutDate: h.distribution ? h.distribution.slice(0, 10) : h.date, vaches: h.bovins, source: "feuille" };
  });
  var dates = Object.keys(app).concat(Object.keys(feuille)).filter(function (d) { return (app[d] && app[d].kg > 0) || (feuille[d] && feuille[d].kg > 0); }).sort();
  if (!dates.length) return null;
  var d = dates[dates.length - 1], a = app[d] && app[d].kg > 0 ? app[d] : null, fe = feuille[d] || null, p;
  if (a && fe) {   /* même jour dans l'appli ET dans l'ancienne feuille : une mélangeuse dans chacune → on additionne */
    p = { date: d, kg: a.kg + fe.kg, debut: mel_min_(a.debut) !== null && (mel_min_(fe.debut) === null || mel_min_(a.debut) < mel_min_(fe.debut)) ? a.debut : fe.debut, vaches: fe.vaches || a.vaches, source: "appli + ancienne feuille", deuxSources: true };
  } else p = a || fe;
  if (!p.vaches) p.vaches = f.reglageVache.vaches || 0;
  if (!p.debutDate) p.debutDate = p.date;
  /* refus de ce jour-là : si l'auge n'était pas encore vide à la distribution, la ration a commencé à être mangée plus tard */
  if (typeof refus_lignes_ === "function" && typeof REFUS_ONGLET !== "undefined") {
    try {
      var der = null;
      refus_lignes_(REFUS_ONGLET, 400).forEach(function (o) { if (String(o.code_lot) === "VL_BREHAND" && mel_dateStr_(o.date, tz) === p.debutDate) der = o; });
      if (der) {
        var fv = mel_heureStr_(der.heure_fin, tz);
        p.augeVeille = fv; p.refusJetesVeille = String(der.chauffe || "") === "oui";
      }
    } catch (e) {}
  }
  return p;
}

/* --- jour du prémix génisses + Plémy : la dernière date connue + tous les N jours --- */
function mel_vlRythme_(f, tz, auj) {
  var J = Math.max(1, Math.round(Number((f.premix || {}).jours) || 2)), der = "", src = "";
  mel_lignes_(MEL_CHARG, 800).forEach(function (o) {
    var d = mel_dateStr_(o.date, tz), t = String(o.tournee || "");
    if (String(o.type) === "fin" && (t === "PREMIX" || t === "PLEMY") && d && d <= auj && d > der) { der = d; src = "appli"; }
  });
  (f.histoRations || []).forEach(function (r) { if (/pr[eé]mix|pl[eé]my/i.test(r.lot) && r.date <= auj && r.date > der) { der = r.date; src = "feuille"; } });
  var ref = mel_isoFr_(String(mel_reglage_("melangeuse.premix_ref", "")).trim());
  if (/^\d{4}-\d{2}-\d{2}$/.test(ref) && ref <= auj && ref > der) { der = ref; src = "réglage"; }
  if (!der) return { connu: false, jours: J, jourPremix: false, demainPremix: false };
  var diff = mel_jours_(der, auj);
  var prochain = Utilities.formatDate(new Date(Date.parse(der + "T12:00:00Z") + (diff % J === 0 && diff > 0 ? diff : (Math.floor(diff / J) + 1) * J) * 864e5), "UTC", "yyyy-MM-dd");
  return { connu: true, jours: J, dernier: der, source: src, jourPremix: diff % J === 0, demainPremix: (diff + 1) % J === 0, prochain: diff % J === 0 ? auj : prochain };
}

/* v0.6.4 : lignes d'aliments de Chargements, une seule version par aliment d'un chargement : la pesée <id>#<ordre> (version 0), puis
   ses corrections et annulations <id>#<ordre>#<n>. La plus grande gagne, même arrivée avant la pesée ; annulation = 0 kg.
   Les autres lignes (« fin », lignes reprises à la main sans ce format) passent telles quelles. À utiliser partout où on additionne des aliments. */
function mel_dernieresVersions_(lignes) {
  var cle = function (o) { return String(o.type) === "fin" ? null : /^(.+?)#(\d+)(?:#(\d+))?$/.exec(String(o.id_chargement || "")); }, max = {};
  lignes.forEach(function (o) { var m = cle(o); if (m) { var k = m[1] + "#" + m[2]; max[k] = Math.max(max[k] || 0, Number(m[3] || 0)); } });
  return lignes.filter(function (o) { var m = cle(o); return !m || Number(m[3] || 0) === max[m[1] + "#" + m[2]]; });
}
/* --- ce qui est déjà chargé AUJOURD'HUI pour les VL : appli (pesées) + ancienne feuille (Historique rations) --- */
function mel_vlFaitsJour_(f, tz, auj, base) {
  var parNom = {}; base.forEach(function (b) { parNom[mel_norm_(b.aliment)] = b; });
  var cle = function (code, nom) { var c = String(code || "").toUpperCase(); if (c) for (var i = 0; i < base.length; i++) if (String(base[i].code).toUpperCase() === c) return mel_cleAliment_(base[i]); var b = parNom[mel_norm_(nom)]; return b ? mel_cleAliment_(b) : ""; };
  var charges = Object.create(null), finis = Object.create(null);
  var duJour = mel_lignes_(MEL_CHARG, 500).filter(function (o) { return mel_dateStr_(o.date, tz) === auj && /^VL/.test(String(o.tournee)); });
  mel_dernieresVersions_(duJour).forEach(function (o) {
    var id = String(o.id_chargement || "").split("#")[0];
    var x = charges[id] || (charges[id] = { id: id, tournee: String(o.tournee), source: "appli", kg: {}, total: 0, heure: "", chauffeur: String(o.chauffeur || ""), fini: false, n: 0, sur: 0 });
    if (String(o.type) === "fin") { x.fini = true; x.heure = mel_heureStr_(o.debut_distribution, tz) || mel_heureStr_(o.fin_distribution, tz) || mel_heureStr_(o.heure, tz); x.autreKg = Number(o.autre_lot_kg) || 0; x.totalFin = Number(o.pese_net_kg) || 0; finis[id] = true; return; }
    if (String(o.type) !== "annulation") x.n++; x.sur = Math.max(x.sur, Number(o.nb_aliments) || 0);
    var k = cle(o.code_ferme, o.aliment), net = Number(o.pese_net_kg) || 0;
    if (net > 0 && String(o.marque) === "déclaré") (x.declares = x.declares || []).push({ aliment: String(o.aliment), kg: Math.round(net) });
    x.total += net; if (k) x.kg[k] = (x.kg[k] || 0) + net;   // v0.6.7 : aliment hors de la ration (paille à la place du foin) : compté dans le total
    var hp = mel_heureStr_(o.heure, tz);
    if (!x.debut || hp < x.debut) x.debut = hp;
    if (!x.dernier || hp > x.dernier) x.dernier = hp;
  });
  var feuille = {};
  (f.histoRations || []).forEach(function (r) {
    if (r.date !== auj || !/vache/i.test(r.lot)) return;
    var id = "F" + (r.cle || r.mel || "1");
    var x = feuille[id] || (feuille[id] = { id: id, tournee: "feuille", source: "feuille", kg: {}, total: 0, heure: r.heure, chauffeur: r.operateur, fini: false });
    if (/^total/i.test(r.type)) { if (r.charge > 0) x.fini = true; return; }
    if (!/^aliment/i.test(r.type) || !(r.charge > 0)) return;
    var k = cle("", r.aliment); if (!k) return;
    x.kg[k] = (x.kg[k] || 0) + r.charge; x.total += r.charge;
  });
  var nowMin = mel_min_(Utilities.formatDate(new Date(), tz, "HH:mm"));
  var pasFinies = [], finies = Object.keys(charges).filter(function (k) { return charges[k].fini; });
  Object.keys(charges).forEach(function (k) {   /* chargement de l'appli pas fini : compté seulement si la dernière pesée date de 45 min (oubli de « fini ») */
    var x = charges[k]; if (x.fini) return;
    if (!(x.dernier && nowMin - mel_min_(x.dernier) >= 45)) { delete charges[k]; return; }
    if (!(x.sur && x.n < x.sur)) { x.pasFini = true; return; }
    /* v0.6.7 : des aliments manquent : elle n'est pas « faite » ; dite tant qu'aucune autre n'a été distribuée après */
    if (x.n && !finies.some(function (f2) { return charges[f2].heure > x.dernier; })) pasFinies.push({ id: x.id, par: x.chauffeur, heure: x.debut, n: x.n, sur: x.sur, kg: Math.round(x.total) });
    delete charges[k];
  });
  var l = Object.keys(charges).map(function (k) { return charges[k]; }).concat(Object.keys(feuille).map(function (k) { return feuille[k]; }))
    .filter(function (x) { return x.total > 0 || x.fini; });
  l.forEach(function (x) { if (!(x.total > 0) && x.totalFin > 0) x.total = x.totalFin; x.total = Math.round(x.total); for (var k in x.kg) x.kg[k] = Math.round(x.kg[k]); });
  l.sort(function (a, b) { return String(a.debut || a.heure) < String(b.debut || b.heure) ? -1 : 1; });
  l.pasFinies = pasFinies.sort(function (a, b) { return a.heure < b.heure ? -1 : 1; });
  return l;
}
function mel_vlPasFinies_(faits, avert) {   // v0.6.7 : dit à Kevin ; la carte de la suivante le dit aussi (mel_enCours_)
  faits.pasFinies.forEach(function (x) { avert.push("Mélangeuse de " + (x.par || "?") + ", commencée à " + x.heure.replace(/^0/, "").replace(":", " h ") + " : pas finie (" + x.n + " aliment" + (x.n > 1 ? "s" : "") + " sur " + x.sur + ", " + x.kg + " kg). Elle n'est pas comptée comme faite."); });
}

/* --- le calcul du jour --- */
function mel_vlCalcul_(f, tz, refus) {
  if (mel_vlMode_() === "semaine") return mel_vlCalculSemaine_(f, tz, refus);   // v0.5.9
  var now = new Date(), auj = Utilities.formatDate(now, tz, "yyyy-MM-dd"), nowMin = mel_min_(Utilities.formatDate(now, tz, "HH:mm"));
  var P = mel_vlParamsJour_(tz, auj), avert = [], r1 = function (x) { return Math.round(x); };
  var marge = (mel_num_(mel_reglage_("melangeuse.vl_marge_refus_pct", 3)) || 0) / 100;
  var CAPS = mel_vlCaps_(), cap = CAPS.cap, capMax = CAPS.capMax;   // v0.6.1 : capMax seulement après une erreur de chargement (téléphone)
  var base = (f.ration100 || []).filter(function (a) { return a.kgBrut > 0.001; });
  var baseTotal = base.reduce(function (s, a) { return s + a.kgBrut; }, 0);
  if (!(baseTotal > 0)) throw new Error("Ration de base VL illisible (onglet Ration_100).");

  var VV = mel_vlVaches_(f, auj), v = VV.v, vSrc = VV.source;
  if (!(v > 0)) throw new Error("Nombre de vaches inconnu.");

  /* refus VL d'aujourd'hui : heure où l'auge sera vide */
  var rv = refus && refus.VL_BREHAND, auge = rv && mel_min_(rv.fin) !== null ? mel_min_(rv.fin) : null;
  if (auge !== null && rv.heure && mel_min_(rv.heure) !== null && auge < mel_min_(rv.heure) - 60) auge += 1440;   // auge vide après minuit
  /* distribution précédente */
  var prec = mel_vlPrecedent_(f, tz, auj);
  if (prec && P.pct_veille) { prec.kg = Math.round(mel_num_(P.pct_veille) / 100 * baseTotal * prec.vaches); prec.corrige = true; }
  if (prec && P.debut_veille) { prec.debut = P.debut_veille; prec.corrige = true; }
  var decal = prec ? mel_jours_(prec.debutDate || prec.date, auj) * 1440 : 0;
  var precMin = prec && mel_min_(prec.debut) !== null ? mel_min_(prec.debut) - decal : null;
  /* la ration d'hier a commencé à être mangée quand l'auge d'hier a été vide (si c'était après la distribution) */
  if (precMin !== null && prec.augeVeille && !prec.refusJetesVeille && mel_min_(prec.augeVeille) !== null && mel_min_(prec.augeVeille) - decal > precMin && mel_min_(prec.augeVeille) - decal - precMin < 12 * 60) {
    precMin = mel_min_(prec.augeVeille) - decal; prec.debutMange = prec.augeVeille;
  }

  /* consommation par vache et par heure */
  var rho, rhoSrc, hc = null;
  if (prec && precMin !== null && auge !== null) {
    hc = (auge - precMin) / 60;
    if (hc >= 12 && hc <= 48) { rho = prec.kg / prec.vaches / hc; rhoSrc = "refus"; }
    else avert.push("Heures incohérentes : la distribution d'hier (" + prec.debut + ") et l'auge vide des refus (" + mel_hhmm_(auge) + ") font " + Math.round(hc) + " h. Vérifie les refus ou l'heure d'hier.");
  }
  if (!rho && prec) { rho = prec.kg / prec.vaches / 24; rhoSrc = auge === null ? "attente_refus" : "veille"; }
  if (!rho) { rho = baseTotal / 24; rhoSrc = "base"; avert.push("Pas de distribution précédente connue : ration à 100 %."); }

  /* heures */
  var faits = mel_vlFaitsJour_(f, tz, auj, base); mel_vlPasFinies_(faits, avert);
  var defM1 = mel_min_(mel_reglage_("melangeuse.vl_heure_mel1", "07:30")), defDem = mel_min_(mel_reglage_("melangeuse.vl_heure_demain", "07:30")), defM2 = mel_min_(mel_reglage_("melangeuse.vl_heure_mel2", "17:00"));
  var d1 = mel_min_(P.heure_mel1), d1Src = "donnée";
  if (d1 === null && faits.length && mel_min_(faits[0].heure || faits[0].debut) !== null) { d1 = mel_min_(faits[0].heure || faits[0].debut); d1Src = "faite"; }
  if (d1 === null) { d1 = defM1; d1Src = "habituelle"; }
  var d2 = mel_min_(P.heure_mel2); if (d2 === null) d2 = defM2;
  var dem = mel_min_(P.demain); if (dem === null) dem = defDem;
  /* la ration du jour commence à être mangée quand l'auge sera vide (refus pas jetés), sinon à la distribution */
  var jetes = !!(rv && String(rv.chauffe || "") === "oui"), debutMange = (auge !== null && !jetes && auge > d1 && auge < d1 + 12 * 60) ? auge : d1;
  var H = (dem + 1440 - debutMange) / 60;
  if (H < 12 || H > 36) avert.push("Heures à couvrir : " + Math.round(H) + " h (de " + mel_hhmm_(debutMange) + " à demain " + mel_hhmm_(dem) + ") : vérifie les heures.");

  /* besoin du jour */
  var pctCalc = rho * H * (1 + marge) / baseTotal, pctForce = mel_num_(P.pct_force), pct = pctForce > 0 ? pctForce / 100 : pctCalc;
  if (!(pctForce > 0) && (pct < 0.85 || pct > 1.3)) avert.push("% du jour inhabituel (" + Math.round(pct * 1000) / 10 + " %) : vérifie les refus (auge vide) et la distribution d'hier.");
  if (!(pctForce > 0)) { var borne = Math.min(1.5, Math.max(0.6, pct)); if (borne !== pct) { avert.push("% du jour ramené à " + Math.round(borne * 100) + " % (calcul hors limites)."); pct = borne; } }
  var besoin = pct * baseTotal * v;
  var R = mel_vlRythme_(f, tz, auj), anticipation = 0;
  if (!R.connu) avert.push("Jour du prémix génisses inconnu : réglage melangeuse.premix_ref (date AAAA-MM-JJ).");
  if (R.demainPremix && !R.jourPremix) anticipation = Math.max(0, rho * 24 * (1 + marge) * v - cap);
  var total = besoin + anticipation, manque = 0;
  var nbAuto = R.jourPremix ? 1 : (total > cap ? 2 : 1), nb = Number(P.nb_melangeuses) || nbAuto;
  if (total > nb * cap) { manque = total - nb * cap; total = nb * cap; }   // v0.6.1 : 10 000 kg au plus par mélangeuse (plus 10 500 ici)
  if (manque > 0) avert.push("Il manquerait " + r1(manque) + " kg (" + Math.round(manque / (rho * v)) + " h de ration) : " + (nb === 1 ? "une 2e mélangeuse ?" : "une mélangeuse de plus ?"));

  /* partage entre les mélangeuses */
  var parts = [];
  if (nb === 1) parts = [total];
  else {
    var q1 = total / nb, jusqua2 = rho * v * Math.max(0, (d2 - debutMange) / 60) * (1 + marge);
    if (nb === 2) {
      if (q1 < jusqua2) q1 = jusqua2;
      if (total - q1 > cap) q1 = total - cap;
      if (q1 > cap) q1 = cap;
      parts = [q1, total - q1];
    } else for (var i = 0; i < nb; i++) parts.push(total / nb);
  }
  var parAliment = function (q) { var o = {}; base.forEach(function (b) { o[mel_cleAliment_(b)] = q * b.kgBrut / baseTotal; }); return o; };
  var dejaTotal = 0;
  faits.forEach(function (x) { dejaTotal += x.total; });

  /* mélangeuses : faites, puis à faire */
  var OR = mel_vlOrdre_(f), enr = OR.enr, ordreCles = OR.cles;
  var mels = [], nFaits = faits.length, reste = Math.max(0, nb - nFaits);
  faits.forEach(function (x, i) { mels.push({ num: i + 1, fait: true, source: x.source, id: x.id, tournee: x.tournee, total: x.total, heure: x.heure || x.debut || "", chauffeur: x.chauffeur, fini: x.fini, kg: x.kg }); });
  for (var j = 0; j < reste; j++) {
    var num = nFaits + j + 1, q = parts[num - 1] !== undefined ? parts[num - 1] : total / nb;
    /* refonte : plus de report d'un aliment ; seul le total tient compte de ce qui est déjà distribué (la dernière prend ce qui reste) */
    if (j === reste - 1) q = Math.max(0, total - dejaTotal - mels.reduce(function (s, m) { return s + (m.fait ? 0 : m.total); }, 0));
    var cib = parAliment(q);
    var tot = 0; for (var c2 in cib) { cib[c2] = cib[c2] >= 100 ? Math.round(cib[c2]) : Math.round(cib[c2] * 10) / 10; tot += cib[c2]; }
    mels.push({ num: num, fait: false, cibles: cib, total: Math.round(tot), heure: num === 1 ? mel_hhmm_(d1) : num === 2 ? mel_hhmm_(d2) : "" });
  }
  var resteKg = Math.round(total - dejaTotal);
  if (!reste && resteKg > 0.05 * total) avert.push("Déjà chargé " + r1(dejaTotal) + " kg sur " + r1(total) + " kg : il manque " + resteKg + " kg (une mélangeuse de plus ?).");

  /* tournées pour l'écran du chauffeur */
  var nT = mels.length, tournees = mels.map(function (m) {
    var id = nT > 1 ? "VL" + m.num : "VL", lignes = [];
    if (!m.fait) {
      lignes = base.map(function (b) { return { code: b.code || "", aliment: b.aliment, cible: m.cibles[mel_cleAliment_(b)], ms: b.ms || "", cle: mel_cleAliment_(b) }; }).filter(function (l) { return l.cible > 0.5; });
      lignes = mel_rangOrdre_(lignes, ordreCles);
    }
    return { id: id, titre: "Vaches laitières" + (nT > 1 ? " · mélangeuse " + m.num + " sur " + nT : ""), court: nT > 1 ? "VL " + m.num : "VL",
      lots: ["VL_BREHAND"], animaux: v, pct: Math.round(pct * 1000) / 1000, jours: 1, repartition: { VL_BREHAND: 1 }, animauxLots: { VL_BREHAND: v },
      etapesFin: ["Distribuer aux VL"], lignes: lignes, calcul: "appli", heure: m.heure, plafond: cap, plafondMax: capMax, faitAilleurs: m.fait ? { source: m.source, total: m.total, heure: m.heure, chauffeur: m.chauffeur } : null };
  });
  var ordreActuel = mel_rangOrdre_(base.map(function (b) { return { aliment: b.aliment, code: b.code, cle: mel_cleAliment_(b) }; }), ordreCles).map(function (l) { return { cle: l.cle, aliment: l.aliment }; });
  return {
    tournees: tournees,
    vl: {
      date: auj, heure: mel_hhmm_(nowMin), vaches: v, vachesSource: vSrc, base: base.map(function (b) { return { cle: mel_cleAliment_(b), aliment: b.aliment, kgBrut: b.kgBrut, ms: b.ms }; }),
      baseTotal: Math.round(baseTotal * 100) / 100, marge: marge, cap: cap, capMax: capMax,
      refus: rv ? { prenom: rv.prenom, heure: rv.heure, augeVide: mel_hhmm_(auge), kgRestant: rv.kgRestant } : null,
      precedent: prec ? { date: prec.date, debut: prec.debut, debutMange: prec.debutMange || prec.debut, kg: Math.round(prec.kg), vaches: prec.vaches, pct: Math.round(prec.kg / (baseTotal * prec.vaches) * 1000) / 10, source: prec.source, corrige: !!prec.corrige, deuxSources: !!prec.deuxSources } : null,
      heuresCouvertes: hc === null ? null : Math.round(hc * 10) / 10, rhoSource: rhoSrc, consoVL24: Math.round(rho * 24 * 100) / 100,
      heures: { mel1: mel_hhmm_(d1), mel1Source: d1Src, mel2: mel_hhmm_(d2), demain: mel_hhmm_(dem), debutMange: mel_hhmm_(debutMange), aCouvrir: Math.round(H * 10) / 10, refusJetes: jetes },
      pctCalcule: Math.round(pctCalc * 1000) / 10, pctForce: pctForce > 0 ? pctForce : null, pct: Math.round(pct * 1000) / 10,
      besoin: r1(besoin), anticipation: r1(anticipation), total: r1(total), manque: r1(manque), dejaCharge: r1(dejaTotal), resteACharger: Math.max(0, resteKg),
      rythme: R, nb: nb, nbAuto: nbAuto, nbChoisi: !!Number(P.nb_melangeuses), melangeuses: mels.map(function (m) { return { num: m.num, fait: m.fait, source: m.source || "", total: m.total, heure: m.heure, chauffeur: m.chauffeur || "" }; }),
      ordre: ordreActuel, ordreEnregistre: enr ? { par: enr.par, date: enr.date } : null, params: P, avertissements: avert
    }
  };
}

/* =====================================================================
   v0.5.9 (Kevin, 12/12/2026) – PLANNING DES MÉLANGEUSES VL SUR LA SEMAINE, RECALCULÉ CHAQUE MATIN
   Règles de Kevin (dictée et formulaires du 12/12 au soir) :
   - mélangeuses chargées entre 9 h et 11 h, distribution entre 8 h 30 et 11 h 30 (heures proposées : réglages
     melangeuse.vl_heures_1 = « 09:30,10:30,11:30 » les jours à 1 mélangeuse, melangeuse.vl_heures_2 = « 09:30,10:30 »
     les jours à 2 : la 2e juste après la 1re, melangeuse.vl_ecart_2e_min = 45) ;
   - lundi, mercredi, vendredi (Plémy + prémix génisses) : une seule mélangeuse VL (melangeuse.jours_premix = « 1,3,5 ») ;
   - le MOINS de mélangeuses possible sur la semaine (il peut rester jusqu'à ~14 h de ration à l'auge le lendemain
     d'un jour à 2 mélangeuses) ; 10 000 kg au plus par mélangeuse (v0.6.1, avant 10 500 ; 10 500 seulement après une erreur
     de chargement) ; environ 3 % de refus ;
   - part des prépas vêlage prise sur la 1re mélangeuse, pour 2 jours : vaches en prépa × 10 kg MS de ration VL
     (Vitalac, rapport du 02/12) ; Kevin ajoute la paille broyée et le ZeoBooster ;
   - chaque matin, les refus (heures de ration qui restent, photos) recalculent tout le reste de la semaine, sans validation ;
   - v0.6.1 (Kevin, 20/12) : page « Avant la mélangeuse » (vaches, heure, jusqu'à quand, nombre, heures de ration, refus visés,
     prépa : le téléphone calcule, la base garde le choix dans VL_jour et le planning le reprend) ; mélangeuse de 10 t ; quand il
     faut une 2e mélangeuse : « à la suite » ou « à l'heure choisie » (VL_jour.mel2_quand et mel2_heure), Kevin choisit.
   Méthode : ration à l'auge comptée en heures ; appétit mesuré entre deux refus (kg distribués ÷ heures mangées) ;
   pour chaque jour 1 ou 2 mélangeuses et une heure de distribution ; on garde d'abord le moins de mélangeuses sur
   7 jours, puis le moins de vieille ration à l'auge. Réglage melangeuse.vl_planning = « jour » : retour au calcul v0.5.6.
   ===================================================================== */
function mel_vlMode_() { return /^jour$/i.test(String(mel_reglage_("melangeuse.vl_planning", "semaine")).trim()) ? "jour" : "semaine"; }
function mel_liste_(v, def) { return String(v === undefined || v === null || v === "" ? def : v).split(/[,;]\s*/).map(function (x) { return String(x).trim(); }).filter(String); }
function mel_json_(v, def) { if (v && typeof v === "object") return v; try { var o = JSON.parse(String(v || "")); return o && typeof o === "object" ? o : def; } catch (e) { return def; } }
function mel_isoPlus_(iso, n) { return Utilities.formatDate(new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5), "UTC", "yyyy-MM-dd"); }
function mel_jourSemaine_(iso) { return new Date(iso + "T12:00:00Z").getUTCDay(); }   // 0 = dimanche
var MEL_JOURS_FR = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

/* Remplacements dans la ration de base (réglage melangeuse.vl_remplacements, JSON {"A011": {"code": "A133", "aliment": "Foin broyé en big", "ms": 88}}) :
   le 12/12, le foin broyé est encore sur la ligne « Paille de blé » de Ration_100 (envoyée par le Rationneur). */
function mel_remplacements_() { return mel_json_(mel_reglage_("melangeuse.vl_remplacements", ""), {}); }
function mel_appliquerRemplacements_(base) {
  var R = mel_remplacements_();
  return base.map(function (a) {
    var r = a.source === "appli" ? null : R[String(a.code || "").toUpperCase()] || R[mel_norm_(a.aliment)];
    if (!r) return a;
    var b = {}; for (var k in a) b[k] = a[k];
    if (r.code) b.code = String(r.code).toUpperCase();
    if (r.aliment) { b.alimentFeuille = a.aliment; b.aliment = String(r.aliment); }
    return b;
  });
}
/* Alias des noms de l'ancienne feuille (Historique rations) → aliment de la base (réglage aliments.alias, JSON {"foin": {"code": "A133", "aliment": "Foin broyé en big", "ms": 88}}) */
var MEL_ALIAS_DEFAUT = { "foin": { code: "A133", aliment: "Foin broyé en big", ms: 88 } };
function mel_alias_() { var a = mel_json_(mel_reglage_("aliments.alias", ""), null); return a || MEL_ALIAS_DEFAUT; }

/* ---------- planificateur (fonction pure, testée dans tests/melangeuse_planning_test.js) ----------
   o = { t0: minute de référence (minutes depuis aujourd'hui 00:00), stock0: kg à l'auge à t0 (en kg « plan », marge comprise),
         C: kg/h (consommation + marge), cap: kg au plus par mélangeuse, compte: jours comptés (7),
         jours: [{ date, premix, maxMel, heures1: [min], heures2: [min], prepaKg, forceNb, forceHeure, deja: nb déjà faites (jour 0), ajoutKg,
                   soir: min (v0.6.1 : 2e mélangeuse le soir, choix de Kevin), kgFixes: [kg chargés par mélangeuse restante, prépa comprise]
                   (v0.6.1 : page « Avant la mélangeuse », mélangeuse de 10 t ; null = libre) }] }
   → { ok, jours: [{date, nb, heure (min), soir, kg (VL), prepaKg, total, mels: [kg], resteKg, resteH}], nbSemaine, avert } */
/* v0.7.3 (B1) : le calcul a une limite de temps (o.budgetMs ; sans elle, aucune) : on garde la meilleure solution trouvée.
   Les kilos imposés (commandes de Kevin) ne dépendent pas de la limite. */
var MEL_PLAN_MS = 1700, MEL_PLAN_AUX_MS = 400;   // tout l'appel ; les calculs d'aide (cmd_poser_)
function mel_chrono_() { return Date.now(); }
/* Tout le calcul du jour passe par ici : budget = {reste: ms} commun aux relances ; même entrées = même réponse pendant 5 min
   (deux téléphones voient la même chose, même quand la limite a coupé). */
function mel_planifierBorne_(o, budget, maxMs) {
  var cache = null, cle = "", v = null;
  try {
    cache = CacheService.getScriptCache();
    cle = "plan073|" + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(o), Utilities.Charset.UTF_8));
    v = cache.get(cle); if (v) return JSON.parse(v);
  } catch (e) {}
  var t = mel_chrono_(), q = {};
  for (var k in o) q[k] = o[k];
  q.budgetMs = Math.max(150, Math.min(maxMs || budget.reste, budget.reste));
  var r = mel_planifier_(q);
  budget.reste -= mel_chrono_() - t;
  if (cache && cle) try { cache.put(cle, JSON.stringify(r), 300); } catch (e) {}
  return r;
}
function mel_planifier_(o) {
  /* capMax (refonte) : des kg imposés (commande de Kevin) se gardent jusque-là ; sans kg imposés, jamais au-dessus de cap */
  var J = o.jours, D = J.length, C = o.C, cap = o.cap, capMax = Math.max(o.capMax || 0, cap), compte = Math.min(o.compte || 7, D), avert = [];
  /* v0.5.9b (Kevin, 13/12) : heures d'exception (ex. 08:30) seulement si le planning est impossible sans elles ;
     resteMaxH = vieille ration à l'auge au plus au moment de distribuer, pour économiser une mélangeuse (sauf si impossible autrement) */
  var avecExc = false, resteMax = o.resteMaxH > 0 ? o.resteMaxH * C : Infinity, options;
  var faireOptions = function () { return J.map(function (j, d) {
    var deja = j.deja || 0, l = [];
    var plus = function (hs) { return avecExc && j.heuresExc && j.heuresExc.length ? hs.concat(j.heuresExc.filter(function (h) { return hs.indexOf(h) < 0; })) : hs; };
    var nbs = j.forceNb ? [j.forceNb] : (j.nbs || (j.premix ? [1] : [1, 2])).filter(function (n) { return n <= (j.maxMel || 2); });
    nbs.forEach(function (n) {
      if (n < deja) return;
      if (n === deja) { if (deja > 0) l.push({ nb: n, reste: 0, heure: null }); return; }
      var hs = j.forceHeure !== undefined && j.forceHeure !== null ? [j.forceHeure] : plus(n - deja >= 2 ? j.heures2 : j.heures1);
      if (n - deja === 1 && deja > 0) hs = j.heuresSuite || hs;
      if (n - deja >= 2 && j.soir !== undefined && j.soir !== null) {   // v0.6.1 : la 2e le soir : la 1re aux heures d'une seule mélangeuse
        hs = j.forceHeure !== undefined && j.forceHeure !== null ? [j.forceHeure] : plus(j.heures1);
        hs.forEach(function (h) { if (h < j.soir) l.push({ nb: n, reste: n - deja, heure: h, soir: j.soir }); });
        return;
      }
      hs.forEach(function (h) { l.push({ nb: n, reste: n - deja, heure: h }); });
    });
    if (!l.length) l.push({ nb: Math.max(deja, 1), reste: deja ? 0 : 1, heure: deja ? null : (j.heures1[0] || 600) });
    return l;
  }); };
  options = faireOptions();
  /* chaque événement = une distribution (le jour d) avec sa capacité ; t en minutes depuis aujourd'hui 00:00 */
  /* v0.6.1 : kg fixés à la main (page « Avant la mélangeuse ») ou mélangeuse de 10 t : la distribution est imposée (force), ou au moins
     la 1re mélangeuse (min) ; la 2e le soir = une 2e distribution le même jour */
  var fixe = function (x) { return x !== undefined && x !== null && x !== "" && isFinite(Number(x)) && Number(x) >= 0; };
  var impose = function (x) { return Math.min(Number(x), capMax); };
  var evts = function (choix) {
    var e = [];
    choix.forEach(function (c, d) {
      if (!(c.reste > 0)) return;
      var p = J[d].prepaKg || 0, fx = J[d].kgFixes || null;
      if (c.soir !== undefined && c.soir !== null && c.reste >= 2) {
        var f1 = fx && fixe(fx[0]) ? Math.max(0, impose(fx[0]) - p) : null, f2 = fx && fixe(fx[1]) ? impose(fx[1]) : null;
        e.push({ d: d, t: d * 1440 + c.heure, cap: f1 !== null ? f1 : Math.max(0, cap - p), force: f1 !== null, trouOk: f1 !== null && !!J[d].trouOk, ajout: f1 !== null ? 0 : J[d].ajoutKg || 0 });
        e.push({ d: d, t: d * 1440 + c.soir, cap: f2 !== null ? f2 : (c.reste - 1) * cap, force: f2 !== null, trouOk: f2 !== null && !!J[d].trouOk, ajout: 0, soir: true });
        return;
      }
      var ev = { d: d, t: d * 1440 + c.heure, cap: Math.max(0, c.reste * cap - p), ajout: J[d].ajoutKg || 0 };
      if (fx && fx.length) {
        var tous = true, somme = 0;
        for (var q = 0; q < c.reste; q++) { if (fixe(fx[q])) somme += impose(fx[q]); else { tous = false; somme += cap; } }   // pas fixée : une mélangeuse pleine au plus
        ev.cap = Math.max(0, somme - p);   // v0.6.7 : une petite commande ne fait jamais passer la suivante au-dessus de 10 000 kg
        if (tous) { ev.force = true; ev.trouOk = !!J[d].trouOk; ev.ajout = 0; }
        else if (fixe(fx[0])) { ev.min = Math.min(ev.cap, Math.max(0, impose(fx[0]) - p)); ev.trouOk = !!J[d].trouOk; }
      }
      e.push(ev);
    });
    return e;
  };
  var fin = D * 1440 + (J[D - 1].heures1[J[D - 1].heures1.length - 1] || 690);
  /* faisable si, en remplissant chaque mélangeuse au plus, l'auge n'est jamais vide avant la distribution suivante */
  var stockA = function (s, t1, t2) { return s - C * (t2 - t1) / 60; };
  /* 1re distribution possible (heures d'exception comprises) : ce qui manque avant elle est inévitable */
  var tPremier = null;
  for (var dp = 0; dp < D && tPremier === null; dp++) {
    var jp = J[dp], hsP = [];
    if ((jp.deja || 0) < Math.min(jp.forceNb || (jp.nbs ? Math.max.apply(null, jp.nbs) : 2), jp.premix && !jp.nbs ? Math.max(1, jp.deja || 0) : 2, jp.maxMel || 2) || (!jp.deja)) hsP = (jp.heures1 || []).concat(jp.heures2 || [], jp.heuresExc || [], jp.heuresSuite || []);
    if (jp.forceHeure !== undefined && jp.forceHeure !== null) hsP = [jp.forceHeure];
    if (hsP.length) tPremier = dp * 1440 + Math.min.apply(null, hsP);
  }
  var manqueInevitable = tPremier === null ? 0 : Math.max(0, C * (tPremier - o.t0) / 60 - o.stock0);
  var meilleur = null, nbMin = null;
  var evaluer = function (choix) {
    var e = evts(choix), n = 0;
    choix.forEach(function (c, d) { if (d < compte) n += c.nb; });
    if (!e.length) return null;
    /* minimum à avoir à l'auge juste avant chaque distribution (en partant de la fin) */
    var R = new Array(e.length + 1); R[e.length] = 0;
    for (var k = e.length - 1; k >= 0; k--) {
      var t2 = k + 1 < e.length ? e[k + 1].t : fin;
      R[k] = e[k].trouOk ? 0 : Math.max(0, C * (t2 - e[k].t) / 60 + R[k + 1] - e[k].cap);   // kg ET nombre imposés à la main (page « Avant ») : un manque après eux est accepté (et dit)
    }
    var S = stockA(o.stock0, o.t0, e[0].t) + manqueInevitable;   // auge vide avant la 1re distribution possible (heures d'exception comprises) = on ne peut plus rien y faire
    if (S < R[0] - 1) return null;
    var res = [], maxR = 0, somR = 0, trous = [];
    for (var k2 = 0; k2 < e.length; k2++) {
      var t3 = k2 + 1 < e.length ? e[k2 + 1].t : fin, besoin = C * (t3 - e[k2].t) / 60 + R[k2 + 1];
      var A = e[k2].force ? e[k2].cap : Math.min(e[k2].cap, Math.max(e[k2].min || 0, Math.max(0, besoin - S) + (e[k2].ajout || 0)));   // ± heures données par Kevin ou le chauffeur
      if (k2 > 0 && e[k2].d < compte && S > resteMax + 1) return null;   // trop de vieille ration à l'auge (sur les jours comptés)
      res.push({ d: e[k2].d, avant: S, kg: A, capE: e[k2].cap, force: !!e[k2].force, soir: !!e[k2].soir });
      if (e[k2].d >= 1 && e[k2].d <= compte) { maxR = Math.max(maxR, S / C); somR += S / C; }
      var S0 = S;
      S = stockA(S + A, e[k2].t, t3);
      if (e[k2].trouOk) {   // kg ET nombre donnés à la main : on ne rattrape rien, on dit le manque (avant la distribution suivante, puis plus tard)
        if (S < -1) { trous.push({ vers: e[k2].t + Math.max(0, S0 + A) / C * 60, heures: -S / C }); S = 0; }
        if (k2 + 1 < e.length && S < R[k2 + 1] - 1) { trous.push({ apres: true, heures: (R[k2 + 1] - S) / C }); S = R[k2 + 1]; }
      } else if (S < -1) return null;   // ailleurs (et mélangeuse de 10 t seule) : pas d'auge vide ; si 10 t ne suffisent pas, il faut une 2e mélangeuse
    }
    return { n: n, nTout: choix.reduce(function (a, c) { return a + c.nb; }, 0), maxR: maxR, somR: somR, res: res, choix: choix.slice(), trous: trous,
             manque: trous.reduce(function (a, x) { return a + x.heures; }, 0) };
  };
  var mieux = function (a, b) {
    if (!b) return true;
    if (Math.abs((a.manque || 0) - (b.manque || 0)) > 0.25) return (a.manque || 0) < (b.manque || 0);   // v0.6.1 : après des kg donnés à la main, le moins d'heures sans ration d'abord
    if (a.n !== b.n) return a.n < b.n;
    if (Math.abs(a.maxR - b.maxR) > 0.25) return a.maxR < b.maxR;
    if (Math.abs(a.somR - b.somR) > 0.25) return a.somR < b.somR;
    return a.nTout < b.nTout;
  };
  /* recherche : jour par jour, en coupant dès que l'auge serait vide même avec des mélangeuses pleines, ou que le nombre dépasse le meilleur */
  var choix = [], limite = o.budgetMs > 0 ? mel_chrono_() + o.budgetMs : 0, finEssai = 0, coupe = false, nNoeuds = 0;
  /* libre : après un jour aux kg ET nombre donnés à la main (page « Avant »), un manque est accepté (il est dit, pas évité en coupant) */
  /* v0.6.7 (rapidité, mêmes résultats) : un jour aux kg imposés compte pour ses kg, pas pour une mélangeuse pleine ; trou = heures sans ration
     déjà certaines : si le chemin ne peut plus battre le meilleur (trou à 0,25 h près, plus de mélangeuses), on arrête là */
  var auPlus = function (d, n) {
    var p = J[d].prepaKg || 0, fx = J[d].kgFixes || null, plein = n * cap - p, x = 0;
    for (var q = 0; q < n; q++) { var k = fx && fixe(fx[q]) ? impose(fx[q]) : cap; x += q ? k : Math.max(0, k - p); plein += Math.max(0, k - cap); }
    plein = Math.max(0, plein);
    return Math.min(plein, x);
  };
  var explorer = function (d, sPlein, tPrec, nSoFar, dejaEvt, libre, trou, sMin) {
    if (finEssai && (coupe || ((++nNoeuds & 7) === 0 && (coupe = mel_chrono_() > finEssai)))) return;
    if (meilleur && nSoFar > meilleur.n && !((meilleur.manque || 0) - trou > 0.25)) return;
    if (d === D) { var r = evaluer(choix); if (r && mieux(r, meilleur)) meilleur = r; return; }
    for (var i = 0; i < options[d].length; i++) {
      var c = options[d][i], s = sPlein, t = tPrec, tr = trou, sm = sMin;
      if (c.reste > 0) {
        var tt = d * 1440 + c.heure;
        s = stockA(s, t, tt); sm = stockA(sm, t, tt);
        if (!dejaEvt) sm += manqueInevitable;
        if (dejaEvt && d < compte && sm > resteMax + 1) continue;
        if (!dejaEvt) s += manqueInevitable;
        if (s < -1) { if (libre) { tr -= s / C; s = 0; } else continue; }
        s += auPlus(d, c.reste); t = tt;
        var fq = J[d].kgFixes || null, tousF = !!fq, sf = 0; for (var qf = 0; tousF && qf < c.reste; qf++) { tousF = fixe(fq[qf]); if (tousF) sf += impose(fq[qf]); }
        if (tousF) sm += Math.max(0, sf - (J[d].prepaKg || 0));   // ce qui arrive à coup sûr aux vaches (comme evts)
      }
      choix[d] = c;
      explorer(d + 1, s, t, nSoFar + (d < compte ? c.nb : 0), dejaEvt || c.reste > 0, libre || (c.reste > 0 && !!J[d].trouOk), tr, sm);
    }
    choix.length = d;
  };
  /* essais dans l'ordre (Kevin, 13/12) : heures normales ; + heures d'exception (8 h 30) ; en mangeant la marge des refus (3 %) là où il le faut ;
     puis sans limite de vieille ration à l'auge. On garde le 1er qui marche. */
  var resteMax0 = resteMax, Corig = C, avecExc0 = J.some(function (j) { return j.heuresExc && j.heuresExc.length; }), margeMangee = false;
  var essais = [{ exc: false, max: true, m: false }, { exc: true, max: true, m: false }, { exc: true, max: true, m: true }, { exc: true, max: false, m: false }, { exc: true, max: false, m: true }];
  for (var ie = 0; ie < essais.length && !meilleur; ie++) {
    var es = essais[ie];
    if (es.exc && !avecExc0) continue;
    if (es.m && !(o.marge > 0)) continue;
    if (!es.max && resteMax0 === Infinity) continue;
    avecExc = es.exc; options = faireOptions(); resteMax = es.max ? resteMax0 : Infinity; C = es.m ? Corig / (1 + o.marge) : Corig;
    /* le temps qui reste, moins 60 ms gardées pour chaque essai suivant (moins strict, il trouve vite) */
    if (limite) { coupe = false; finEssai = mel_chrono_() + Math.max(60, limite - mel_chrono_() - 60 * (essais.length - 1 - ie)); }
    explorer(0, o.stock0, o.t0, 0, false, false, 0, o.stock0);
    if (meilleur && es.m) margeMangee = true;
  }
  C = Corig;
  if (meilleur && margeMangee) {
    meilleur.res.forEach(function (r) { if (!r.force) r.kg = Math.min(r.capE, r.kg * (1 + o.marge)); });
    avert.push("Ration juste : moins de " + Math.round(o.marge * 100) + " % de refus avant certaines distributions (les mélangeuses possibles ne suffisent pas pour plus).");
  }
  if (meilleur && avecExc && meilleur.choix.some(function (c, d) { return c.reste > 0 && J[d].heuresExc && J[d].heuresExc.indexOf(c.heure) >= 0; })) {
    meilleur.choix.forEach(function (c, d) { if (c.reste > 0 && J[d].heuresExc && J[d].heuresExc.indexOf(c.heure) >= 0) { var x = String(J[d].date || ""), nj = /^\d{4}-\d\d-\d\d$/.test(x) ? MEL_JOURS_FR[mel_jourSemaine_(x)] + " " + x.slice(8, 10) + "/" + x.slice(5, 7) : (x || "jour " + d); avert.push("Exception : distribution à " + ("0" + Math.floor(c.heure / 60)).slice(-2) + ":" + ("0" + c.heure % 60).slice(-2) + " le " + nj + " (sinon l'auge serait vide avant)."); } });
  }
  var sansSolution = !meilleur;
  if (!meilleur) {
    avert.push("Même avec 2 mélangeuses pleines chaque jour, l'auge serait vide avant une distribution : charge dès que possible.");
    var choixMax = options.map(function (l) { return l.reduce(function (a, c) { return !a || c.nb > a.nb || (c.nb === a.nb && c.heure < a.heure) ? c : a; }, null); });
    meilleur = evaluer(choixMax) || { n: 0, res: [], choix: choixMax, maxR: 0, somR: 0 };
    if (!meilleur.res.length) { /* faire au mieux : tout plein */
      var e2 = evts(choixMax); meilleur.res = e2.map(function (x) { return { d: x.d, avant: 0, kg: x.cap, capE: x.cap, force: !!x.force, soir: !!x.soir }; });
    }
  }
  var hhT = function (m) { m = Math.round(m); var dj = Math.floor(m / 1440), x = ((m % 1440) + 1440) % 1440; return (dj === 0 ? "" : dj === 1 ? "demain " : "dans " + dj + " jours ") + ("0" + Math.floor(x / 60)).slice(-2) + ":" + ("0" + (x % 60)).slice(-2); };
  (meilleur.trous || []).forEach(function (tr) {
    var h = (Math.round(tr.heures * 10) / 10).toString().replace(".", ",");
    avert.push(tr.apres ? "Avec les kg donnés à la main, il manquera encore ≈ " + h + " h de ration plus tard dans la semaine (les mélangeuses possibles ne rattrapent pas)."
      : "Avec les kg donnés à la main, l'auge sera vide vers " + hhT(tr.vers) + " (≈ " + h + " h sans ration avant la distribution suivante).");
  });
  var parJour = {}; meilleur.res.forEach(function (r) { (parJour[r.d] = parJour[r.d] || []).push(r); });
  var e0 = evts(meilleur.choix)[0];
  if (e0 && stockA(o.stock0, o.t0, e0.t) < -C / 4) {   // plus d'un quart d'heure sans ration avant la prochaine distribution
    var tv = o.t0 + Math.max(0, o.stock0) / C * 60, hh = function (m) { m = Math.round(m) % 1440; return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + (m % 60)).slice(-2); };
    var quand = function (m) { var dj = Math.floor(m / 1440); return dj === 0 ? "" : dj === 1 ? (m % 1440 < 360 ? " (cette nuit)" : " demain") : " dans " + dj + " jours"; };
    avert.push("Auge vide vers " + hh(tv) + quand(tv) + ", prochaine distribution prévue à " + hh(e0.t) + quand(e0.t) + ".");
  }
  var jours = J.map(function (j, d) {
    var c = meilleur.choix[d], rs = parJour[d] || [], r = rs[0], p = r && c.reste > 0 ? (j.prepaKg || 0) : 0, vlKg = rs.reduce(function (a, x) { return a + x.kg; }, 0), tot = vlKg + p, mels = [];
    var nR = c.reste, fx = j.kgFixes || null, soir = rs.length > 1 ? c.soir : null;
    if (rs.length > 1) mels = [Math.round(rs[0].kg + p)].concat(rs.slice(1).map(function (x) { return Math.round(x.kg); }));   // v0.6.1 : 2e mélangeuse le soir
    else for (var m = 0; m < nR; m++) { var q = m < nR - 1 ? Math.min(fx && fixe(fx[m]) ? Number(fx[m]) : cap, tot) : tot; mels.push(Math.round(q)); tot -= q; }
    if (j.partager && !fx && mels.length === 2 && mels[1] < 1) mels = [Math.ceil(mels[0] / 2), Math.floor(mels[0] / 2)];   // v0.6.7 : 2 distributions choisies et une seule mélangeuse suffirait : deux moitiés, jamais une mélangeuse de 0 kg
    /* Planning : deux mélangeuses sans kilos donnés = deux moitiés du jour ; la part de la prépa reste sur la première */
    if (j.moities && !fx && rs.length < 2 && mels.length === 2) {
      var deux = mels[0] + mels[1], un = Math.min(cap, Math.max(Math.ceil(deux / 2), Math.min(Math.round(p), deux)));
      mels = [un, deux - un];
    }
    return { date: j.date, nb: c.nb, deja: j.deja || 0, heure: c.heure, soir: soir === undefined ? null : soir, kg: Math.round(vlKg), prepaKg: Math.round(p), mels: mels,
             resteKg: r ? Math.max(0, Math.round(r.avant)) : null, resteH: r ? Math.max(0, Math.round(r.avant / C * 10) / 10) : null, premix: !!j.premix };
  });
  return { ok: !avert.length, sansSolution: sansSolution, jours: jours, nbSemaine: jours.slice(0, compte).reduce(function (a, j) { return a + j.nb; }, 0), avert: avert };
}

/* ---------- lectures pour le planning ---------- */
/* Distributions VL (kg pour les VL, heure) des derniers jours : appli (Chargements, lignes « fin ») + ancienne feuille (Historique rations) */
function mel_vlDistributions_(f, tz, jours) {
  var lim = Utilities.formatDate(new Date(new Date().getTime() - (jours || 6) * 864e5), tz, "yyyy-MM-dd"), out = [];
  mel_lignes_(MEL_CHARG, 800).forEach(function (o) {
    var d = mel_dateStr_(o.date, tz);
    if (String(o.type) !== "fin" || !/^VL/.test(String(o.tournee)) || !d || d < lim) return;
    var h = mel_heureStr_(o.debut_distribution, tz) || mel_heureStr_(o.fin_distribution, tz) || mel_heureStr_(o.heure, tz);
    var kg = (Number(o.pese_net_kg) || 0) - (Number(o.autre_lot_kg) || 0);
    if (kg > 0 && mel_min_(h) !== null) out.push({ date: d, heure: h, kg: kg, source: "appli", id: String(o.id_chargement || "").split("#")[0] });
  });
  var feuille = {};
  (f.histoRations || []).forEach(function (r) {
    if (!/vache/i.test(r.lot) || !r.date || r.date < lim) return;
    var k = r.cle || (r.date + "|" + r.mel), x = feuille[k] || (feuille[k] = { date: r.date, heure: r.heure, kg: 0, source: "feuille", id: k, fini: false });
    if (/^total/i.test(r.type)) { if (r.charge > 0) x.fini = true; return; }
    if (/^aliment/i.test(r.type) && r.charge > 0) x.kg += r.charge;
    if (r.heure && (!x.heure || mel_min_(r.heure) !== null)) x.heure = r.heure;
  });
  /* part gardée pour la prépa dans l'ancienne feuille : notée dans la base (Consommations_jour, lot PREPA, même clé) */
  var prepa = {};
  mel_lignes_(MEL_CONSO, 1500).forEach(function (o) { if (String(o.code_lot) === "PREPA" && o.id_chargement) prepa[String(o.id_chargement)] = (prepa[String(o.id_chargement)] || 0) + (Number(o.kg_brut_charge) || 0); });
  Object.keys(feuille).forEach(function (k) { var x = feuille[k]; x.kg -= prepa[k] || 0; if (x.kg > 0 && mel_min_(x.heure) !== null) out.push(x); });
  out.forEach(function (x) { x.t = Date.parse(x.date + "T" + mel_hhmm_(mel_min_(x.heure)) + ":00") ; });
  out.sort(function (a, b) { return a.t - b.t; });
  return out;
}
/* Refus VL notés (heures de ration qui restent) : {t, date, heure, resteMin, jetes} */
function mel_vlObservations_(tz, jours) {
  var lim = Utilities.formatDate(new Date(new Date().getTime() - (jours || 6) * 864e5), tz, "yyyy-MM-dd"), out = [];
  if (typeof refus_lignes_ !== "function" || typeof REFUS_ONGLET === "undefined") return out;
  refus_lignes_(REFUS_ONGLET, 500).forEach(function (o) {
    var d = mel_dateStr_(o.date, tz), h = mel_heureStr_(o.heure, tz);
    if (String(o.code_lot) !== "VL_BREHAND" || !d || d < lim || mel_min_(h) === null) return;
    var rm = o.reste_min === "" || o.reste_min === undefined ? null : Number(o.reste_min);
    if (rm === null || isNaN(rm)) return;
    out.push({ date: d, heure: h, t: Date.parse(d + "T" + mel_hhmm_(mel_min_(h)) + ":00"), resteMin: rm, jetes: String(o.chauffe || "") === "oui" || String(o.paille || "") === "oui" });
  });
  out.sort(function (a, b) { return a.t - b.t; });
  return out;
}
/* Appétit mesuré entre deux refus : kg distribués ÷ (heures entre les refus − ration qui restait au 1er + ration qui reste au 2e). */
function mel_vlAppetit_(obs, distribs, v, baseTotal) {
  var fen = [], D = 0, H = 0;
  for (var i = obs.length - 1; i > 0 && fen.length < 4; i--) {
    var a = obs[i - 1], b = obs[i], dt = (b.t - a.t) / 36e5;
    if (dt < 12 || dt > 60) continue;
    var kg = 0; distribs.forEach(function (x) { if (x.t > a.t && x.t <= b.t) kg += x.kg; });
    var h = dt - (a.jetes ? 0 : a.resteMin / 60) + b.resteMin / 60;
    if (!(kg > 0) || h < 6) continue;
    var parVache24 = kg / h * 24 / v;
    if (baseTotal > 0 && (parVache24 < 0.5 * baseTotal || parVache24 > 1.6 * baseTotal)) continue;   // fenêtre incohérente (oubli d'une mélangeuse ?)
    fen.push({ de: a.date + " " + a.heure, a: b.date + " " + b.heure, kg: Math.round(kg), heures: Math.round(h * 10) / 10 });
    D += kg; H += h;
  }
  if (!(H > 0)) return null;
  return { kgH: D / H, parVache24: D / H * 24 / v, fenetres: fen };
}
/* Ration qui reste à l'auge maintenant (kg « plan »), depuis le dernier refus noté, plus ce qui a été distribué depuis. */
function mel_vlStockMaintenant_(obs, distribs, C, nowMs) {
  var o = null; obs.forEach(function (x) { if (x.t <= nowMs) o = x; });
  if (o && (nowMs - o.t) / 36e5 <= 36) {
    var s = (o.jetes ? 0 : o.resteMin / 60) * C, t = o.t;
    distribs.forEach(function (x) { if (x.t > o.t && x.t <= nowMs) { s = Math.max(0, s - C * (x.t - t) / 36e5) + x.kg; t = x.t; } });
    s = Math.max(0, s - C * (nowMs - t) / 36e5);
    return { kg: s, source: "refus du " + o.date.slice(8, 10) + "/" + o.date.slice(5, 7) + " à " + o.heure + (o.jetes ? " (refus jetés)" : "") + (o.estime ? " (estimé à 6 h)" : ""), refus: o, estime: !!o.estime };
  }
  /* pas de refus récent : on part de l'auge vide juste avant la 1re distribution des 30 dernières heures (sinon la dernière) */
  var last = null; distribs.forEach(function (x) { if (x.t <= nowMs) last = x; });
  for (var i = 0; i < distribs.length; i++) if (distribs[i].t <= nowMs && (nowMs - distribs[i].t) / 36e5 <= 30) { last = distribs[i]; break; }
  if (last && (nowMs - last.t) / 36e5 <= 48) {
    var s2 = 0, t2 = last.t; distribs.forEach(function (x) { if (x.t >= last.t && x.t <= nowMs) { s2 = Math.max(0, s2 - C * (x.t - t2) / 36e5) + x.kg; t2 = x.t; } });
    return { kg: Math.max(0, s2 - C * (nowMs - t2) / 36e5), source: "estimé : pas de refus noté depuis 36 h", estime: true };
  }
  return { kg: 0, source: "inconnu : pas de refus ni de distribution récente", estime: true };
}
/* Feuille « Prepa » (lecture seule) : total des vaches en prépa */
function mel_lirePrepa_(ss) {
  var v = mel_valeurs_(ss, "Prepa", 20, 2), o = {};
  v.forEach(function (r) { var a = mel_norm_(r[0]); if (a) o[a] = r[1]; });
  return { vaches: Number(o["total vaches"]) || 0, jours: Number(o["jours couverts"]) || 0 };
}
/* Prépa vêlage : nombre de vaches (v0.6.8 : box 3 dans Prepa_box ; sans Prepa.gs, comme avant : Horizon, réglage, feuille), kg de ration VL, jours où la donner. */
function mel_vlPrepa_(f, tz, auj, base) {
  var kgMs = mel_num_(mel_reglage_("melangeuse.prepa_kg_ms_vache", 10)) || 10, J = Math.max(1, Math.round(mel_num_(mel_reglage_("melangeuse.prepa_jours", 2)) || 2));
  var n = 0, src = "";
  /* box 3 seulement, mode daté et recette de la base (Prepa.gs) ; sans Prepa.gs : comme avant */
  var bx = typeof prepa_pourPlan_ === "function" ? prepa_pourPlan_(auj) : null;
  if (bx) { n = bx.vaches; src = bx.source; J = bx.jours; }
  if (!bx) try {
    var eff = typeof stocksEffectifsHorizon_ === "function" ? stocksEffectifsHorizon_() : null;
    var cols = mel_liste_(mel_reglage_("melangeuse.prepa_colonnes", ""), "");
    if (eff && eff.date && cols.length && (Date.parse(auj) - Date.parse(eff.date)) / 864e5 <= 3) {
      for (var k in eff.valeurs) cols.forEach(function (c) { if (mel_norm_(k) === mel_norm_(c)) n += Number(eff.valeurs[k]) || 0; });
      if (n > 0) src = "Horizon (" + eff.date.slice(8, 10) + "/" + eff.date.slice(5, 7) + ")";
    }
  } catch (e) {}
  if (!bx && !(n > 0)) { var r = mel_num_(mel_reglage_("melangeuse.prepa_vaches", "")); if (r > 0) { n = r; src = "réglage"; } }
  if (!bx && !(n > 0) && f.prepa && f.prepa.vaches > 0) { n = f.prepa.vaches; src = "feuille mélangeuse (onglet Prepa)"; }
  var bM = 0, bB = 0; (base || []).forEach(function (a) { bB += a.kgBrut; bM += a.kgBrut * (a.ms || 0) / 100; });
  var msMel = bB > 0 && bM > 0 ? bM / bB : 0.4, kgBrutVache = kgMs / msMel;
  /* dernière part donnée : Consommations_jour (lot PREPA) ou Chargements (part gardée pour un autre lot) */
  var der = "", derJ = J;
  mel_lignes_(MEL_CONSO, 1500).forEach(function (o) { var d = mel_dateStr_(o.date, tz); if (String(o.code_lot) === "PREPA" && /^VL/.test(String(o.tournee)) && d && d <= auj && d > der) { der = d; derJ = Number(o.jours_couverts) > 0 ? Number(o.jours_couverts) : J; } });
  derJ = Math.max(1, Math.floor(derJ));   // 1,5 jour : le lendemain ; ½ : chaque jour
  var prochaine = der ? mel_isoPlus_(der, derJ) : auj;
  if (prochaine < auj) prochaine = auj;
  var res = { vaches: n, source: src || "inconnu", kgMsVache: kgMs, kgBrutVache: Math.round(kgBrutVache * 10) / 10, kgBrutVacheExact: kgBrutVache, jours: J, kg: n > 0 ? Math.round(n * kgBrutVache * J) : 0,
           derniere: der, prochaine: prochaine, donneeAujourdhui: der === auj };
  if (bx) prepa_completer_(res, bx, auj, der, derJ, base);
  else if (mel_prepaMode_() !== "vl") { res.mode = mel_prepaMode_(); res.vaches = 0; res.kg = 0; res.prochaine = ""; res.source = res.mode === "maguelo" ? "ration de Maguelo" : "prépa arrêtée"; }
  return res;
}

/* Sans Prepa.gs seulement (avec lui, c'est Lots_modes qui décide) : « vl » = part prise sur la mélangeuse des vaches ; absent ou inconnu = arret. */
function mel_prepaMode_() {
  var m = String(mel_reglage_("melangeuse.prepa_mode", "") || "").trim().toLowerCase();
  return m === "vl" || m === "maguelo" ? m : "arret";
}

/* Vaches à la traite : Horizon (export de moins de 3 jours), sinon la feuille. */
function mel_vlVaches_(f, auj) {
  if (typeof effectifs_lot_ === "function") try {   // refonte : l'effectif du jour (tapé à la main, sinon le passage du matin), source dite
    var e = effectifs_lot_("VL_BREHAND", auj);
    if (e && e.effectif > 0) {
      var j = e.le ? " du " + e.le.slice(8, 10) + "/" + e.le.slice(5, 7) : "";
      var dit = e.source === "main" ? "tapé à la main" + j + (e.par ? " (" + e.par + ")" : "") : e.source === "horizon" ? "Horizon" + j : e.source;
      return { v: e.effectif, source: dit + (e.ancien ? ", dernier nombre connu" : "") };
    }
  } catch (x) {}
  var v = f.reglageVache.vaches || 0, src = "feuille mélangeuse";
  try {
    var eff = typeof stocksEffectifsHorizon_ === "function" ? stocksEffectifsHorizon_() : null, colonne = String(mel_reglage_("melangeuse.effectif_colonne", "Bréhand – Vache en lait"));
    if (eff && eff.date && (Date.parse(auj) - Date.parse(eff.date)) / 864e5 <= 3) for (var k in eff.valeurs) if (mel_norm_(k) === mel_norm_(colonne) && Number(eff.valeurs[k]) > 0) { v = Number(eff.valeurs[k]); src = "Horizon (" + eff.date.slice(8, 10) + "/" + eff.date.slice(5, 7) + ")"; }
  } catch (e) {}
  return { v: v, source: src };
}

/* Fin de la phrase des heures enlevées. t en minutes depuis aujourd'hui 00:00. L'auge est suivie depuis maintenant : mélangeuses
   qui restent aujourd'hui (part prépa ôtée), puis la ration de demain (T1). On dit la première fois que l'auge sera vide. */
function mel_augeApres_(stockKg, C, nowMin, j0, mels, soir, ecart, T1) {
  if (T1 === null) return "l'auge sera vide plus tôt.";
  var t = nowMin, s = Math.max(0, stockKg), vide = null, suivante = null;
  var livraisons = mels.map(function (kg, m) {
    return { t: m >= 1 && soir !== null && soir !== undefined ? soir : j0.heure + m * ecart, kg: Math.max(0, kg - (m ? 0 : j0.prepaKg)) };
  }).concat([{ t: T1, kg: 0 }]);
  for (var i = 0; i < livraisons.length && vide === null; i++) {
    var l = livraisons[i], reste = s - C * Math.max(0, l.t - t) / 60;
    // avant la 1re mélangeuse du jour, enlever des heures ne change rien à l'auge : ce vide-là n'est pas compté
    if (i === livraisons.length - 1 && reste < C / 10) { vide = t + s / C * 60; suivante = l.t; }
    s = Math.max(0, reste) + l.kg; t = Math.max(t, l.t);
  }
  if (vide === null) return "il en restera moins à l'auge demain.";
  var quand = function (m) { var dj = Math.floor(m / 1440); return dj === 0 ? "aujourd'hui" : dj === 1 ? (m % 1440 < 360 ? "cette nuit" : "demain") : "dans " + dj + " jours"; };
  var txt = "l'auge sera vide " + quand(vide) + " vers " + mel_hhmm_(vide);
  return txt + (suivante - vide >= 6 ? ", avant la ration prévue " + (suivante >= 1440 ? "demain " : "") + "à " + mel_hhmm_(suivante) + "." : ".");
}

/* --- le calcul du jour, en mode « semaine » (v0.5.9) --- */
/* v0.7.3 : le numéro de chaque mélangeuse du jour (VL 1, VL 2…). Une mélangeuse faite garde le sien (VL 2 chargée avant VL 1
   reste VL 2) ; puis celle en cours, puis les commandes à leur rang ; les autres prennent les numéros libres. */
function mel_numeroter_(mels) {
  var pris = {}, n = mels.length;
  mels.forEach(function (x) { x.voulu = x.num; x.num = 0; });
  var mettre = function (x, v) { if (!x.num && v >= 1 && v <= n && !pris[v]) { x.num = v; pris[v] = true; } };
  var nom = function (t) { var m = /^VL(\d+)$/.exec(String(t || "")); return m ? Number(m[1]) : 0; };
  var libre = function (x) { for (var v = 1; v <= n && !x.num; v++) mettre(x, v); };
  mels.forEach(function (x) { if (x.fait) mettre(x, nom(x.tournee)); });
  mels.forEach(function (x) { if (x.fait) libre(x); });
  mels.forEach(function (x) { if (!x.fait) mettre(x, nom(x.tournee)); });
  var prec = 0;   // les commandes, dans leur ordre : à leur numéro, sinon le suivant de libre
  mels.forEach(function (x) { if (!x.commande) return; for (var v = Math.max(x.commande.numero, prec + 1); v <= n && !x.num; v++) mettre(x, v); libre(x); prec = x.num; });
  mels.forEach(libre);
  mels.forEach(function (x) { delete x.voulu; });
}
/* v0.7.3 : la part de la prépa (box 2 et 3) d'une mélangeuse. paille, zeo, parBox viennent de Prepa.gs ; sans parBox : comme avant.
   parBox = les kg à distribuer dans chaque box ; si la mélangeuse garde d'autres kg que le calcul, ils suivent (total juste au kg).
   B2 : paille, ZeoBooster et parBox au prorata des kg gardés sur CETTE mélangeuse / besoin total (totalParts : la somme des parts
   du jour, si elle dépasse le besoin) : la paille n'est jamais donnée deux fois. */
function mel_autrePrepa_(prepa, p, totalParts) {
  var a = { code: "PREPA", nom: "Prépa vêlage", kg: Math.round(p), vaches: prepa.vaches, jours: prepa.jours };
  var paille = Number(prepa.paille) || 0, zeo = Number(prepa.zeo) || 0, mm = mel_num_(mel_reglage_("melangeuse.prepa_melange_min", 3));
  var L = prepa.parBox;
  if (Object.prototype.toString.call(L) !== "[object Array]" || !L.length) return a;   // Prepa.gs d'avant : comme avant
  a.paille = paille; a.zeo = zeo; a.melangeMin = mm !== null && mm >= 0 ? mm : 3;
  var besoin = Number(prepa.kg) || 0, d = Math.max(besoin, Number(totalParts) || 0), autre = Math.abs(a.kg - besoin) > 1 || d - besoin > 1;
  if (autre && besoin > 0) { var fr = Math.min(1, a.kg / d); a.paille = paille = Math.round(paille * fr * 10) / 10; a.zeo = zeo = Math.round(zeo * fr * 10) / 10; }
  var tout = L.reduce(function (s, x) { return s + (Number(x.kg) || 0); }, 0), voulu = autre ? Math.round(a.kg + paille + zeo) : tout, reste = voulu;
  a.nom = "les box 2 et 3";
  var dernier = L.reduce(function (d, x, i) { return Number(x.kg) > 0 ? i : d; }, L.length - 1);
  a.parBox = L.map(function (x, i) {
    var kg = voulu === tout ? Number(x.kg) || 0 : i === dernier ? reste : Math.round((Number(x.kg) || 0) * voulu / (tout || 1));
    if (i !== dernier) reste -= kg;
    return { box: x.box, vaches: x.vaches, kg: kg };
  });
  return a;
}
function mel_vlCalculSemaine_(f, tz, refus) {
  var now = new Date(), nowMs = now.getTime(), auj = Utilities.formatDate(now, tz, "yyyy-MM-dd"), nowMin = mel_min_(Utilities.formatDate(now, tz, "HH:mm"));
  var P = mel_vlParamsJour_(tz, auj), avert = [], r1 = function (x) { return Math.round(x); };
  var marge = (mel_num_(mel_reglage_("melangeuse.vl_marge_refus_pct", 3)) || 0) / 100, marge0 = marge;
  var CAPS = mel_vlCaps_(), cap = CAPS.cap, capMax = CAPS.capMax;   // v0.6.1 : 10 000 kg dans les calculs ; 10 500 seulement après une erreur de chargement
  var base = mel_appliquerRemplacements_((f.ration100 || []).filter(function (a) { return a.kgBrut > 0.001; }));
  /* v0.5.11 : MS récente saisie (MS_fourrages, plus récente que l'analyse de la feuille, moins de 14 j) → mêmes kg MS, kg bruts recalculés */
  var MSr = {}; if (f.sourceRation !== "appli") try { MSr = mel_msRecentes_(f, tz) || {}; } catch (e) { MSr = {}; }   // ration de l'appli : sa MS retenue
  var msChangees = [];
  base = base.map(function (a) {
    var x = MSr[String(a.code || "").toUpperCase()];
    if (!(x && x.applicable && a.kgMS > 0)) return a;
    var b = {}; for (var k in a) b[k] = a[k];
    b.msFeuille = a.ms; b.ms = x.nouvelle; b.kgBrut = a.kgMS / (x.nouvelle / 100);
    msChangees.push(a.aliment + " : MS " + String(x.nouvelle).replace(".", ",") + " % (du " + String(x.date).slice(8, 10) + "/" + String(x.date).slice(5, 7) + ", au lieu de " + String(a.ms).replace(".", ",") + " %)");
    return b;
  });
  var avecCmd = typeof cmd_jour_ === "function", PL = avecCmd ? cmd_pluieAppliquer_(base, tz, auj, avert) : { base: base, liste: [] };   // v0.6.7 (Commande.gs) : baisse « pluie » d'un maïs, aujourd'hui seulement
  base = PL.base;
  var baseTotal = base.reduce(function (s, a) { return s + a.kgBrut; }, 0);
  if (!(baseTotal > 0)) throw new Error("Ration de base VL illisible (onglet Ration_100).");
  msChangees.forEach(function (t) { avert.push("MS prise en compte : " + t + " ; mêmes kg MS, kg bruts recalculés."); });
  var VV = mel_vlVaches_(f, auj), v = VV.v, v0 = v, vSrc = VV.source;
  /* v0.6.1 : page « Avant la mélangeuse » : nombre de vaches et refus visés donnés à la main (aujourd'hui seulement) */
  var vMain = mel_num_(P.vaches); if (vMain >= 1) { v = vMain; vSrc = "donné dans l'appli" + (v0 > 0 ? " (" + VV.source + " : " + v0 + ")" : ""); }
  var mMain = P.marge_pct === undefined || P.marge_pct === "" ? null : mel_num_(P.marge_pct); if (mMain !== null && mMain >= 0 && mMain <= 20) marge = mMain / 100;
  if (!(v0 > 0)) v0 = v;
  if (!(v > 0)) throw new Error("Nombre de vaches inconnu.");

  /* appétit : mesuré entre les refus ; sinon distribué sur 3 jours ; sinon ration de base */
  var distribs = mel_vlDistributions_(f, tz, 7), obs = mel_vlObservations_(tz, 7);
  if (avecCmd) { cmd_hier_(distribs, P, auj, avert); obs = cmd_augeVide_(obs, P, auj); }   // v0.6.7 : heures données par Kevin
  var app = mel_vlAppetit_(obs, distribs, v0, baseTotal), cv, cvSrc, fen = app ? app.fenetres : [];
  var CO = null; if (typeof conso_vl_ === "function") try { CO = conso_vl_(tz, auj); } catch (e) { CO = null; }   // Conso.gs : un seul chiffre pour tous les écrans
  var bMs = base.reduce(function (s, a) { return s + a.kgBrut * (a.ms || 0) / 100; }, 0), msMel = bMs > 0 ? bMs / baseTotal : 0.4;
  var appReg = mel_num_(mel_reglage_("melangeuse.vl_appetit_kg_ms", ""));   // kg MS mangés par VL et par jour (dernier bilan), tant que les refus ne le mesurent pas
  if (CO && CO.source === "mesure" && CO.kgVacheJour > 0) { cv = CO.kgVacheJour / 24; cvSrc = CO.texte; fen = CO.fenetres || []; }
  else if (app) { cv = app.parVache24 / 24; cvSrc = "mesuré entre les refus (" + app.fenetres.length + " jour" + (app.fenetres.length > 1 ? "s" : "") + ")"; }
  else if (appReg > 10 && appReg < 40) { cv = appReg / msMel / 24; cvSrc = "réglage : " + String(appReg).replace(".", ",") + " kg MS/VL/j (en attendant 2 refus notés)"; }
  else {
    var k3 = 0; distribs.forEach(function (x) { if (nowMs - x.t <= 72 * 36e5) k3 += x.kg; });
    if (k3 > 0 && k3 / 72 / v0 * 24 > 0.85 * baseTotal && k3 / 72 / v0 * 24 < 1.3 * baseTotal) { cv = k3 / 72 / v0; cvSrc = "distribué sur 3 jours (pas assez de refus notés)"; }
    else { cv = baseTotal / 24; cvSrc = "ration de base à 100 % (pas assez de données)"; avert.push("Appétit pas encore mesuré : ration de base à 100 %. Note les refus chaque matin pour que l'appli le mesure."); }
  }
  var pctForce = mel_num_(P.pct_force);
  if (pctForce > 0) { cv = pctForce / 100 * baseTotal / 24; cvSrc = "forcé par Kevin (" + pctForce + " % de la ration de base)"; }
  var C = cv * v * (1 + marge), C0 = cv * v0 * (1 + marge0);   // C0 : sans les chiffres donnés à la main (ration à l'auge en kg, la même pour le téléphone)

  /* ce qui reste à l'auge maintenant ; ce qui est déjà chargé aujourd'hui */
  var auge6 = typeof refus_augeObservation_ === "function" ? refus_augeObservation_(tz) : [];   // v0.6.8 : auge 6 h, estimée (vide si un vrai refus est noté) ; jamais dans l'appétit
  var stock = mel_vlStockMaintenant_(obs.concat(auge6), distribs, C0, nowMs);
  var faits = mel_vlFaitsJour_(f, tz, auj, base);
  faits.forEach(function (x) { if (x.pasFini && x.source === "appli") stock.kg += x.total; });   // chargement sans « fini » : compté à l'auge
  var prepa = mel_vlPrepa_(f, tz, auj, base);
  var pvMain = P.prepa_vaches === undefined || P.prepa_vaches === "" ? null : mel_num_(P.prepa_vaches);   // v0.6.1 : vaches en prépa données à la main
  if (prepa.box && prepa.alerte) avert.push(prepa.alerte);
  if (!prepa.box && !prepa.mode && pvMain !== null && pvMain >= 0) { prepa.vachesSource = prepa.source; prepa.vaches = pvMain; prepa.source = "donné dans l'appli"; prepa.kg = Math.round(pvMain * prepa.kgBrutVacheExact * prepa.jours); }

  /* jours du planning */
  var joursPremix = mel_liste_(mel_reglage_("melangeuse.jours_premix", ""), "1,3,5").map(Number);
  var h1 = mel_liste_(mel_reglage_("melangeuse.vl_heures_1", ""), "09:30,10:30,11:30").map(mel_min_).filter(function (x) { return x !== null; });
  var h2 = mel_liste_(mel_reglage_("melangeuse.vl_heures_2", ""), "09:30,10:30").map(mel_min_).filter(function (x) { return x !== null; });
  var ecart2 = mel_num_(mel_reglage_("melangeuse.vl_ecart_2e_min", 45)) || 45, D = 9, jours = [];
  var hExc = mel_liste_(mel_reglage_("melangeuse.vl_heures_exception", ""), "08:30").map(mel_min_).filter(function (x) { return x !== null; });   // Kevin 13/12 : dès 8 h 30 si besoin
  var resteMaxH = mel_num_(mel_reglage_("melangeuse.vl_reste_max_h", 14)) || 0;
  /* Planning allumé (Planning.gs) : les règles de Kevin remplacent les heures, l'exception de 8 h 30 et les heures de vieille ration */
  var RG = typeof planning_regles_ === "function" ? planning_regles_() : null, CHOIX = RG ? planning_choix_() : null;
  if (RG && RG.debut && RG.fin) { h1 = planning_heures_(RG); h2 = h1.slice(); hExc = []; }
  if (RG && RG.vieillePct !== null) resteMaxH = Math.max(0.01, RG.vieillePct / 100 * 24);   // 0 % : « presque rien », pas « sans limite »
  var tot = function (l) { return l.reduce(function (a, x) { return a + x; }, 0); };
  var dernierFait = faits.reduce(function (m, x) { var h = mel_min_(x.dernier || x.heure || x.debut); return h !== null && h > m ? h : m; }, -1);
  /* v0.6.1 (Kevin, 20/12) : quand il faut une 2e mélangeuse, l'appli propose « à la suite » ou « à l'heure que je choisis » ; Kevin
     choisit (gardé ici). « soir » = à l'heure choisie (hSoir, n'importe quand dans la journée) ; sans heure, pas de choix. */
  var hSoir = mel_min_(P.mel2_heure);
  var quand = /^(matin|soir)$/.test(String(P.mel2_quand || "")) ? String(P.mel2_quand) : "";
  if (quand === "soir" && hSoir === null) quand = "";
  var fixesInfo = null, nbTj = Number(P.nb_toujours) || 0;
  if (RG && nbTj && !planning_toujoursVaut_(P.nb_toujours_le, RG.depuis)) { nbTj = 0; delete P.nb_toujours; }   // donné avant les règles : elles passent devant
  var choixAuj = RG ? planning_jour_(auj, CHOIX) : null;
  if (nbTj && P.nb_melangeuses === undefined && !(choixAuj && choixAuj.nb) && !(nbTj > 1 && !(RG && RG.nb[mel_jourSemaine_(auj)]) && joursPremix.indexOf(mel_jourSemaine_(auj)) >= 0)) { P.nb_melangeuses = nbTj; P.nb_portee = "toujours"; }   // v0.6.7 : « tous les jours » ; jour de Plémy : 1 au plus
  for (var d = 0; d < D; d++) {
    var date = mel_isoPlus_(auj, d), js = mel_jourSemaine_(date), j = { date: date, premix: joursPremix.indexOf(js) >= 0, maxMel: 2, heures1: h1.slice(), heures2: h2.slice(), heuresExc: hExc.slice(), prepaKg: 0 };
    if (prepa.kg > 0 && date >= prepa.prochaine && mel_jours_(prepa.prochaine, date) % Math.max(1, Math.floor(prepa.jours)) === 0 && !(d === 0 && prepa.donneeAujourdhui)) j.prepaKg = prepa.kg;
    if (RG) {   // Planning : le nombre du jour de la semaine, puis le choix de Kevin pour cette date
      if (RG.nb[js]) { j.nbs = RG.nb[js] === "1+" ? [1, 2] : [Number(RG.nb[js])]; j.moities = true; }
      var CH = planning_jour_(date, CHOIX);
      if (CH) {
        if (CH.nb) { j.nbs = [CH.nb]; j.moities = true; j.planNb = true; }
        if (CH.heure !== null && (d > 0 || (mel_min_(CH.heure) >= nowMin && !faits.length))) { j.forceHeure = mel_min_(CH.heure); j.planHeure = true; }
        if (CH.kg) { j.kgFixes = [CH.kg, CH.kg]; j.planKg = true; }
      }
    }
    if (d > 0 && nbTj && !(nbTj > 1 && j.premix && !j.nbs) && !j.planNb) { j.forceNb = nbTj; j.partager = true; }
    if (d === 1 && mel_min_(P.demain) !== null && !j.planHeure) j.forceHeure = mel_min_(P.demain);   // v0.6.7 : « demain à … » agit sur la semaine
    if (d === 0) {
      var plusTot = nowMin + 20, soirH = hSoir === null ? null : Math.min(1439, Math.max(plusTot, hSoir));
      j.deja = faits.length;
      j.heures1 = h1.filter(function (h) { return h >= plusTot; }); if (!j.heures1.length) j.heures1 = [Math.min(plusTot, 1439)];
      j.heures2 = h2.filter(function (h) { return h >= plusTot; }); if (!j.heures2.length) j.heures2 = [Math.min(plusTot, 1439)];
      j.heuresExc = hExc.filter(function (h) { return h >= plusTot; });
      var finFen = Math.max.apply(null, h1.concat(h2).concat([690])) + 30;   // à la suite = encore le matin (fin des heures + 30 min ; Kevin 12/12 et 13/12)
      if (j.deja) {
        var suite = Math.min(1439, Math.max(plusTot, dernierFait + ecart2)), h2Main = mel_min_(P.heure_mel2);
        /* sans choix de Kevin : à la suite (proposé ; Kevin choisit « à la suite » ou son heure) */
        j.heuresSuite = quand === "soir" ? [soirH] : [suite];
        if (h2Main !== null && h2Main >= plusTot) j.heuresSuite = [h2Main];   // heure donnée sur la page « Avant la mélangeuse »
      }
      if (P.nb_portee) j.partager = true;
      if (Number(P.nb_melangeuses) > 0) j.forceNb = Math.max(Number(P.nb_melangeuses), j.deja);
      if (quand && j.deja <= 1) j.forceNb = Math.max(j.forceNb || 0, 2);
      var hf = mel_min_(P.heure_mel1 === undefined ? (j.planHeure ? "" : P.demain_dit_hier) : P.heure_mel1); if (hf !== null && hf >= nowMin && !j.deja) j.forceHeure = hf;
      /* heure choisie pour la 2e : elle compte si elle vient après la 1re (+ l'écart entre deux mélangeuses) ; sinon la 2e part à la suite */
      if (quand === "soir" && !j.deja) {
        var h1re = j.forceHeure !== undefined && j.forceHeure !== null ? j.forceHeure : Math.min.apply(null, j.heures1);
        if (soirH >= h1re + ecart2) j.soir = soirH;
      }
      j.ajoutKg = (mel_num_(P.ajust_h) || 0) * C;
      if (j.deja && j.premix && !quand && !j.nbs) j.maxMel = Math.max(1, j.deja);
      /* v0.6.1 : kg fixés à la main : heures de ration de la page « Avant la mélangeuse » (VL) + part prépa ; mélangeuse de 10 t lancée */
      var hMain = P.heures_ration === undefined || P.heures_ration === "" ? null : mel_num_(P.heures_ration), fx = null;
      if (hMain !== null && hMain >= 0) {
        var nbR = Math.max(1, (Number(P.nb_melangeuses) || (j.deja + 1)) - j.deja), totF = hMain * C + j.prepaKg;
        fx = []; for (var q = 0; q < nbR; q++) { var xq = Math.min(cap, totF); fx.push(Math.round(xq)); totF -= xq; }
        j.forceNb = Math.max(j.forceNb || 0, j.deja + nbR); j.trouOk = true;   // nombre et kg choisis sur la page : l'appli dit le manque, elle n'ajoute rien
        fixesInfo = { heures: hMain, kgVL: Math.round(hMain * C), manque: Math.max(0, Math.round(totF)) };
      }
      var dixN = Number(P.dix_num) || 0;
      if (dixN > j.deja && dixN - 1 === j.deja) {   // la mélangeuse de 10 t est la prochaine à faire (pas encore comptée)
        var totAll = fx ? fx.reduce(function (a, x) { return a + x; }, 0) + (fixesInfo ? fixesInfo.manque : 0) : null;
        fx = fx || []; fx[0] = cap;
        if (fx.length > 1 && totAll !== null) fx[1] = Math.max(0, Math.min(cap, Math.round(totAll - cap)));
      }
      if (fx) j.kgFixes = fx;
    }
    jours.push(j);
  }
  /* heures enlevées : le planning se fait sans elles (il refuse toute auge vide), puis on les retire des mélangeuses du jour, la dernière d'abord */
  var retire = Math.max(0, -(jours[0].ajoutKg || 0)); if (retire) jours[0].ajoutKg = 0;
  var budget = { reste: MEL_PLAN_MS };   // B1 : toutes les relances comprises
  var planifier = function (maxMs) {
    var o = { t0: nowMin, stock0: stock.kg, C: C, cap: cap, capMax: capMax, compte: 7, jours: jours, resteMaxH: resteMaxH, marge: marge };
    return RG ? planning_planifier_(o, budget, maxMs) : mel_planifierBorne_(o, budget, maxMs);
  };
  var choisi = !!(Number(P.nb_melangeuses) || quand || fixesInfo);   // Kevin a demandé lui-même un nombre de mélangeuses ou des heures
  var K = avecCmd ? cmd_jour_(tz, auj) : null, KS = K ? cmd_poser_(K, jours, function () { return planifier(MEL_PLAN_AUX_MS); }, prepa, base, avert, Math.round(stock.kg / 50) + "/" + Math.round(C) + (RG ? planning_signature_(RG, CHOIX) : ""), choisi) : null;   // v0.6.7 : les commandes de Kevin prennent leur place dans la semaine
  var plan = KS && KS.plan || planifier();
  if (nbTj === 1) plan.avert = plan.avert.map(function (a) { return a.replace("Même avec 2 mélangeuses pleines chaque jour", "Avec 1 seule mélangeuse par jour (ton choix)"); });
  var dit = RG ? RG.soucis.concat(plan.planningDit || []) : [];   // pour Kevin seul : le salarié ne lit aucun message de planning
  plan.avert.forEach(function (a) {
    if (RG && (/^(Même avec 2|Avec 1 seule mélangeuse par jour)/.test(a) || (/^Avec les kg donnés à la main/.test(a) && !fixesInfo && !(K && Object.keys(K.listes || {}).length)))) dit.push(a); else avert.push(a);
  });
  var j0 = plan.jours[0], cmd0 = KS && KS.cmd;   // cmd0 : il y a des commandes à charger aujourd'hui, aux places KS.rang … KS.rang + KS.n - 1
  if (cmd0) {
    var somme = function (l) { return l.reduce(function (a, x) { return a + x; }, 0); };
    var garde = KS.rang + KS.n, plus = j0.mels.slice(garde).filter(function (x) { return x >= 1; });
    /* pas de mélangeuse de quelques dizaines de kilos après celles de Kevin (le planning la créait pour gagner une heure). Moins
       de 100 kg : enlevée si les commandes couvrent le besoin du jour. Plus : enlevée aussi si elles le couvrent, sauf si Kevin
       a choisi lui-même 2 mélangeuses ou des heures. */
    var enTrop = somme(plus), couvre = somme(KS.fixes) - somme(KS.prepa) >= KS.besoin;
    if (enTrop > 0 && couvre && (enTrop < 100 || (KS.besoin > 0 && !choisi))) plus = [];
    var mels0 = KS.fixes.slice().concat(plus);   // les places des commandes gardent leurs kilos
    j0.kg += somme(mels0) - somme(j0.mels); j0.mels = mels0;
    var nb0 = j0.deja + j0.mels.length;   // le nombre du jour suit les mélangeuses gardées (une de 0 kg ne compte pas non plus)
    plan.nbSemaine -= j0.nb - nb0; j0.nb = nb0; if (j0.mels.length < 2) j0.soir = null;
  }
  if (retire && j0.mels.length && !cmd0) {
    var dem = retire, otes = 0;   // otes : kg des mélangeuses retirées, en plus de ce qui était demandé
    for (var ir = j0.mels.length - 1; ir >= (jours[0].kgFixes ? 1 : 0) && retire >= 1; ir--) {
      var qr = Math.round(Math.min(retire, Math.max(0, j0.mels[ir] - (ir ? 0 : j0.prepaKg)))); j0.mels[ir] -= qr; j0.kg -= qr; retire -= qr;
      if (j0.mels[ir] < 50 && (ir || !j0.prepaKg)) {   // jamais la mélangeuse qui porte la part de la prépa ; une mélangeuse retirée est dite
        var num0 = j0.deja + ir + 1, k0 = j0.mels.pop(); j0.kg -= k0; otes += k0; j0.nb--; plan.nbSemaine--; j0.soir = null;
        avert.push("La " + num0 + (num0 === 1 ? "re" : "e") + " mélangeuse" + (k0 >= 1 ? " (" + Math.round(k0) + " kg)" : "") + " est supprimée.");
      }
    }
    var hR = Math.round((dem - retire + otes) / C * 10) / 10;
    if (retire && !cmd0 && jours[0].kgFixes && !(hR > 0)) avert.push("Mélangeuse pleine choisie : − 1 h ne change rien.");
    if (hR > 0) {   // la suite de la phrase est calculée avec les kg d'avant et d'après : « il en restera moins » seulement s'il doit rester quelque chose
      var dem1 = plan.jours[1] || {}, T1 = dem1.heure === null || dem1.heure === undefined ? null : 1440 + dem1.heure;
      avert.push(String(hR).replace(".", ",") + " h de ration en moins aujourd'hui : " + mel_augeApres_(stock.kg, C, nowMin, j0, j0.mels, j0.soir, faits.length ? 0 : ecart2, T1));
    }
  }
  if (retire && cmd0) avert.push("Taille choisie par Kevin : − 1 h ne change rien.");
  if (fixesInfo && fixesInfo.manque > 0) avert.push("Trop pour les mélangeuses choisies (" + cap + " kg au plus chacune) : il manque " + fixesInfo.manque + " kg. Une mélangeuse de plus ?");

  /* mélangeuses du jour : faites, puis à faire */
  var dejaTotal = 0; faits.forEach(function (x) { dejaTotal += x.total - (x.autreKg || 0); });
  var resteVL = j0.kg, restePrepa = j0.prepaKg, totalJour = dejaTotal + resteVL + restePrepa;
  var parAliment = function (q) { var o = {}; base.forEach(function (b) { o[mel_cleAliment_(b)] = q * b.kgBrut / baseTotal; }); return o; };
  var OR = mel_vlOrdre_(f), enr = OR.enr, ordreCles = OR.cles, mels = [];
  faits.forEach(function (x, i) { mels.push({ num: i + 1, fait: true, source: x.source, id: x.id, tournee: x.tournee, total: x.total, heure: x.heure || x.debut || "", chauffeur: x.chauffeur, fini: x.fini, kg: x.kg }); });
  var nR = j0.mels.length;
  for (var m = 0; m < nR; m++) {
    var num = faits.length + m + 1, cib;
    var cmdM = (cmd0 && KS.cmds[m - KS.rang]) || null;
    var fige = cmdM ? cmdM.lignes : cmd0 && KS.rang === 1 && m === 0 ? K.avant.lignes || null : null;   // kilos déjà décidés : commande, ou mélangeuse en cours
    if (fige) { cib = {}; fige.forEach(function (l) { cib[l.cle] = l.kg; }); }
    else cib = parAliment(j0.mels[m]);   // refonte : plus de report, chaque mélangeuse a les proportions de la ration
    var t = 0; for (var c2 in cib) { if (!fige) cib[c2] = cib[c2] >= 100 ? Math.round(cib[c2]) : Math.round(cib[c2] * 10) / 10; t += cib[c2]; }
    if (!fige && t > j0.mels[m] + 0.05 && t > 0) {   // v0.6.1 : les arrondis ne font pas passer la mélangeuse au-dessus de ses kg (10 000 kg au plus)
      var gros = null; for (var c3 in cib) if (gros === null || cib[c3] > cib[gros]) gros = c3;
      var ex = Math.round((t - j0.mels[m]) * 10) / 10; cib[gros] = Math.round((cib[gros] - ex) * 10) / 10; t = Math.round((t - ex) * 10) / 10;
    }
    var hDist = j0.heure === null || j0.heure === undefined ? null : (m >= 1 && j0.soir !== null && j0.soir !== undefined ? j0.soir : j0.heure + (faits.length ? 0 : m * ecart2));
    mels.push({ num: num, fait: false, cibles: cib, total: Math.round(t), heure: hDist === null ? "" : mel_hhmm_(hDist), prepaKg: cmd0 ? KS.prepa[m] || 0 : m === 0 ? restePrepa : 0, commande: cmdM, fige: fige, tournee: cmd0 && KS.rang === 1 && m === 0 ? K.avant.tournee : "" });
  }
  mel_numeroter_(mels);
  var partsJour = mels.reduce(function (a, x) { return a + (x.fait ? 0 : Number(x.prepaKg) || 0); }, 0);
  var nT = mels.length, tournees = mels.map(function (x) {
    var id = nT > 1 ? "VL" + x.num : "VL", lignes = [];
    if (!x.fait) {
      lignes = x.fige ? x.fige.map(function (l) { return { code: l.code, aliment: l.aliment, cible: l.kg, ms: l.ms, cle: l.cle }; })
        : base.map(function (b) { return { code: b.code || "", aliment: b.aliment, cible: x.cibles[mel_cleAliment_(b)], ms: b.ms || "", cle: mel_cleAliment_(b) }; }).filter(function (l) { return l.cible > 0.5; });
      lignes = mel_rangOrdre_(lignes, ordreCles);
    }
    var p = x.prepaKg > 0 && x.total > 0 ? Math.min(x.prepaKg, x.total) : 0, rep = { VL_BREHAND: 1 }, anim = { VL_BREHAND: v }, etapes = ["Distribuer aux VL"];
    var autre = p ? mel_autrePrepa_(prepa, p, partsJour) : null, etPrepa = (prepa.etapes || []).slice();
    if (autre && etPrepa.length && autre.parBox && (autre.paille !== prepa.paille || autre.zeo !== prepa.zeo))
      etPrepa[0] = "Ajouter " + String(autre.paille).replace(".", ",") + " kg de paille" + (autre.zeo > 0 ? " et " + String(autre.zeo).replace(".", ",") + " kg de ZeoBooster" : " (pas de ZeoBooster)");
    if (p) { rep = { VL_BREHAND: Math.round((x.total - p) / x.total * 10000) / 10000, PREPA: Math.round(p / x.total * 10000) / 10000 }; anim.PREPA = prepa.vaches; etapes = ["Garder " + Math.round(p) + " kg pour " + (prepa.parBox ? "les box 2 et 3" : "la prépa vêlage"), "Distribuer le reste aux VL"].concat(etPrepa); }   // v0.6.8 : puis paille et ZeoBooster dans les box
    else if (prepa.note && !x.fait) etapes.push(prepa.note);   // jour 2, déjà faite, ou nombre pas rempli
    var tour = { id: id, titre: "Vaches laitières" + (nT > 1 ? " · mélangeuse " + x.num + " sur " + nT : ""), court: nT > 1 ? "VL " + x.num : "VL",
      lots: p ? ["VL_BREHAND", "PREPA"] : ["VL_BREHAND"], animaux: v, pct: Math.round((x.total - p) / (baseTotal * v) * 1000) / 1000, jours: 1, joursLots: p ? { PREPA: prepa.jours } : {},
      repartition: rep, animauxLots: anim, autreLot: autre,
      etapesFin: etapes, lignes: lignes, calcul: "appli", heure: x.heure, plafond: cap, plafondMax: capMax,
      faitAilleurs: x.fait ? { source: x.source, total: x.total, heure: x.heure, chauffeur: x.chauffeur } : null };
    if (x.commande) {
      tour.commande = { id: x.commande.id, numero: x.commande.numero, par: x.commande.par, heure: x.commande.heure }; (KS.tournees = KS.tournees || {})[x.commande.id] = id;
      ["nordKg", "sudKg", "demande"].forEach(function (k) { if (x.commande[k] !== undefined && x.commande[k] !== null && x.commande[k] !== "") tour.commande[k] = x.commande[k]; });
    }
    return tour;
  });
  tournees = tournees.map(function (t, i) { return { t: t, n: mels[i].num }; }).sort(function (a, b) { return a.n - b.n; }).map(function (x) { return x.t; });
  if (!nR && !faits.length) avert.push("Pas de mélangeuse VL prévue aujourd'hui.");

  /* semaine pour l'écran */
  var semaine = plan.jours.slice(0, 8).map(function (j, i) {
    var hh = j.heure === null || j.heure === undefined ? "" : mel_hhmm_(j.heure);
    return { date: j.date, jour: MEL_JOURS_FR[mel_jourSemaine_(j.date)], aujourdhui: i === 0, premix: j.premix, nb: j.nb, deja: j.deja, heure: hh,
             heure2: j.mels.length > 1 && j.heure !== null ? mel_hhmm_(j.soir !== null && j.soir !== undefined ? j.soir : j.heure + ecart2) : "", soir: j.soir !== null && j.soir !== undefined, mels: j.mels, kgVL: j.kg, prepaKg: j.prepaKg,
             resteH: j.resteH, resteKg: j.resteKg, compte: i < 7 };
  });
  var ordreActuel = mel_rangOrdre_(base.map(function (b) { return { aliment: b.aliment, code: b.code, cle: mel_cleAliment_(b) }; }), ordreCles).map(function (l) { return { cle: l.cle, aliment: l.aliment }; });
  var rv = refus && refus.VL_BREHAND, vlJour = dejaTotal + resteVL - (faits.length ? 0 : 0);
  /* v0.6.1 : 2e mélangeuse du jour : faut-il la faire, combien, quand (choix de Kevin : « matin » à la suite ou « soir ») */
  var aFaire = mels.filter(function (x) { return !x.fait; }), m2 = faits.length === 0 ? aFaire[1] : faits.length === 1 ? aFaire[0] : null;
  var heureSuite = j0.heure !== null && j0.heure !== undefined ? mel_hhmm_(faits.length ? j0.heure : j0.heure + ecart2) : "";
  var deuxieme = { faut: !!m2, kg: m2 ? m2.total : 0, heure: m2 ? m2.heure : "", quand: quand, soir: !!m2 && quand === "soir",
                   heureChoisie: quand === "soir" ? mel_hhmm_(hSoir) : "", heureSuite: quand === "soir" ? "" : heureSuite, deja: faits.length };
  var avant = { vaches: P.vaches || "", margePct: P.marge_pct === undefined ? "" : P.marge_pct, prepaVaches: P.prepa_vaches === undefined ? "" : P.prepa_vaches,
                heures: P.heures_ration === undefined ? "" : P.heures_ration, jusqua: P.jusqua || "", nb: P.nb_melangeuses || "", heure: P.heure_mel1 || "", heure2: P.heure_mel2 || "",
                dixNum: Number(P.dix_num) || 0, par: P.par || "", kgVL: fixesInfo ? fixesInfo.kgVL : null, manque: fixesInfo ? fixesInfo.manque : 0 };
  var res = {
    tournees: tournees,
    vl: {
      mode: "semaine", date: auj, heure: mel_hhmm_(nowMin), vaches: v, vachesSource: vSrc, vachesHorizon: v0, vachesHorizonSource: VV.source,
      base: base.map(function (b) { return { cle: mel_cleAliment_(b), aliment: b.aliment, code: b.code, kgBrut: b.kgBrut, ms: b.ms, kgMS: b.kgMS }; }),
      baseTotal: Math.round(baseTotal * 100) / 100, marge: marge, marge0: marge0, cap: cap, capMax: capMax,
      refus: rv ? { prenom: rv.prenom, heure: rv.heure, resteMin: rv.resteMin, finRation: rv.fin, chauffe: rv.chauffe, paille: rv.paille || "", kgRestant: rv.kgRestant } : null,
      appetit: { kgVacheJour: Math.round(cv * 24 * 10) / 10, kgVacheH: Math.round(cv * 1e5) / 1e5, pct: Math.round(cv * 24 / baseTotal * 1000) / 10, source: cvSrc, fenetres: fen },
      deuxieme: deuxieme, avant: avant, heureMin: String(mel_reglage_("melangeuse.vl_heure_min", "07:30")),
      C: Math.round(C * 10) / 10, consoVL24: Math.round(cv * 24 * 100) / 100,
      stock: { kg: Math.round(stock.kg), heures: Math.round(stock.kg / C * 10) / 10, jusqua: mel_hhmm_(nowMin + stock.kg / C * 60), joursPlus: Math.floor((nowMin + stock.kg / C * 60) / 1440), source: stock.source, estime: !!stock.estime },
      prepa: prepa, semaine: semaine, nbSemaine: plan.nbSemaine,
      total: r1(totalJour), totalVL: r1(dejaTotal + resteVL), prepaJour: r1(restePrepa), dejaCharge: r1(dejaTotal), resteACharger: r1(resteVL + restePrepa),
      pct: Math.round((dejaTotal + resteVL) / (baseTotal * v) * 1000) / 10, pctForce: pctForce > 0 ? pctForce : null,
      heuresAujourdhui: Math.round((dejaTotal + resteVL) / C * 10) / 10,
      nb: nT, nbAuto: j0.nb, nbChoisi: !!Number(P.nb_melangeuses),
      melangeuses: mels.map(function (x) { return { num: x.num, fait: x.fait, source: x.source || "", total: x.total, heure: x.heure, chauffeur: x.chauffeur || "", prepaKg: x.prepaKg || 0 }; }),
      heures: { mel1: mels[faits.length] ? mels[faits.length].heure : (mels[0] ? mels[0].heure : ""), mel2: mels[faits.length + 1] ? mels[faits.length + 1].heure : "" },
      ajustH: mel_num_(P.ajust_h) || 0,
      ordre: ordreActuel, ordreEnregistre: enr ? { par: enr.par, date: enr.date } : null, params: P, avertissements: avert,
      rythme: { connu: true, jourPremix: !!jours[0].premix && !jours[0].nbs, joursPremix: joursPremix }
    }
  };
  if (CO) res.vl.conso = { kgH: CO.kgH, jours: CO.jours, source: CO.source, texte: CO.texte };
  if (RG) {
    if (jours[0].moities) res.vl.moities = true;   // deux mélangeuses aujourd'hui = deux moitiés (pour la page « Avant » du téléphone)
    if (dit.length) Object.defineProperty(res.vl, "planningDit", { value: dit, configurable: true });   // pas envoyé, sauf à Kevin (mod_melangeuse_plan_)
    Object.defineProperty(res.vl, "planningEntree", { value: plan.planningEntree || null });   // pour « quelle règle gêne » : jamais envoyé
  }
  if (avecCmd) cmd_rendre_(res.vl, { K: K, KS: KS, pluie: PL.liste, P: P, distribs: distribs, auj: auj, semaine: semaine });   // v0.6.7 : vl.reperes, et (s'il y en a) vl.commande, vl.pluie
  faits.forEach(function (x, i) { if (x.fini && x.declares) res.vl.melangeuses[i].declares = x.declares; });   // v0.6.7 : Kevin les voit et les corrige dans « La semaine »
  mel_vlPasFinies_(faits, avert); if (faits.pasFinies.length) res.vl.pasFinies = faits.pasFinies;   // avert = vl.avertissements
  try { res.vl.tableau = mel_vlTableau_(f, tz, base, v, dejaTotal + resteVL, C, rv); } catch (e) { res.vl.tableau = { erreur: String(e.message || e).slice(0, 200) }; }
  return res;
}

/* --- tableau de décision (kg MS / VL) : nutritionniste, choix de Kevin, réel des 5 derniers jours, aujourd'hui, conseil --- */
var MEL_NUTRI = "Rations_nutritionniste";
var MEL_ENT_NUTRI = ["date", "nutritionniste", "lot", "code", "aliment", "kg_ms_vl", "kg_brut_vl", "source"];
function mel_vlNutritionniste_() {
  var l = mel_lignes_(MEL_NUTRI, 300), tz = mel_tz_(), der = "", out = [];
  l.forEach(function (o) { var d = mel_dateStr_(o.date, tz); if (String(o.lot || "VL_BREHAND") === "VL_BREHAND" && d > der) der = d; });
  l.forEach(function (o) { if (mel_dateStr_(o.date, tz) === der && String(o.lot || "VL_BREHAND") === "VL_BREHAND") out.push({ code: String(o.code || "").toUpperCase(), aliment: String(o.aliment || ""), kgMS: Number(o.kg_ms_vl) || 0, nutritionniste: String(o.nutritionniste || "") }); });
  return { date: der, lignes: out };
}
function mel_vlReel5_(f, tz, base) {
  var auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd"), de = mel_isoPlus_(auj, -5), parCode = {}, ids = {}, codes = {}, noms = {}, A = mel_alias_(), vaches = {};
  base.forEach(function (b) { codes[String(b.code).toUpperCase()] = b; noms[mel_norm_(b.aliment)] = b; if (b.alimentFeuille) noms[mel_norm_(b.alimentFeuille)] = b; });
  var cle = function (code, nom) {
    var c = String(code || "").toUpperCase(); if (c && codes[c]) return c;
    var b = noms[mel_norm_(nom)]; if (b) return String(b.code).toUpperCase();
    var a = A[mel_norm_(nom)]; if (a && a.code) return String(a.code).toUpperCase();
    return c || "";
  };
  mel_lignes_(MEL_CONSO, 2000).forEach(function (o) {
    var d = mel_dateStr_(o.date, tz), lot = String(o.code_lot);
    if (!(lot === "VL_BREHAND" || lot === "VL_FEUILLE") || !d || d < de || d >= auj) return;
    if (o.id_chargement) ids[String(o.id_chargement)] = true;
    var k = cle(o.code_ferme, o.aliment), ms = Number(o.ms_pct) || (codes[k] ? codes[k].ms : 0) || 0;
    if (!k) return;
    parCode[k] = (parCode[k] || 0) + (Number(o.kg_brut_charge) || 0) * ms / 100;
    if (Number(o.animaux) > 0) vaches[d] = Math.max(vaches[d] || 0, Number(o.animaux));
  });
  (f.histoRations || []).forEach(function (r) {
    if (!/vache/i.test(r.lot) || !/^aliment/i.test(r.type) || !(r.charge > 0) || r.date < de || r.date >= auj || ids[r.cle]) return;
    var k = cle("", r.aliment), a = A[mel_norm_(r.aliment)], ms = codes[k] ? codes[k].ms : (a && a.ms) || 0;
    if (!k) return;
    parCode[k] = (parCode[k] || 0) + r.charge * ms / 100;
  });
  var nv = Object.keys(vaches).length ? Object.keys(vaches).reduce(function (s, d) { return s + vaches[d]; }, 0) / Object.keys(vaches).length : 0;
  return { parCode: parCode, jours: 5, vaches: nv };
}
function mel_vlTableau_(f, tz, base, v, kgVLJour, C, rv) {
  var N = mel_vlNutritionniste_(), nutri = {}, extra = [];
  if (N.lignes.length) N.lignes.forEach(function (x) { if (x.code && base.some(function (b) { return String(b.code).toUpperCase() === x.code; })) nutri[x.code] = (nutri[x.code] || 0) + x.kgMS; else extra.push(x); });
  else base.forEach(function (b) { if (b.vitalacMS) nutri[String(b.code).toUpperCase()] = b.vitalacMS; });
  var R5 = mel_vlReel5_(f, tz, base), vR = R5.vaches || v, bT = base.reduce(function (s, b) { return s + b.kgBrut; }, 0);
  var lignes = base.map(function (b) {
    var c = String(b.code).toUpperCase(), ms = (b.ms || 0) / 100, kev = b.kgMS > 0 ? b.kgMS : b.kgBrut * ms;
    return { cle: mel_cleAliment_(b), code: c, aliment: b.aliment, ms: b.ms, nutri: nutri[c] !== undefined ? Math.round(nutri[c] * 100) / 100 : null, kevin: Math.round(kev * 100) / 100,
             reel5: R5.parCode[c] !== undefined ? Math.round(R5.parCode[c] / (vR * R5.jours) * 100) / 100 : 0,
             auj: Math.round(kgVLJour * b.kgBrut / bT / v * ms * 100) / 100, kgBrutVache: b.kgBrut };
  });
  extra.forEach(function (x) { lignes.push({ cle: x.code || mel_norm_(x.aliment), code: x.code, aliment: x.aliment + " (nutritionniste)", ms: null, nutri: x.kgMS, kevin: 0, reel5: 0, auj: 0, extra: true }); });
  var bouses = mel_bousesDuJour_(tz).VL_BREHAND, rum = f.reglageVache.rumination;
  var cons = mel_vlConseils_(lignes, rv, bouses ? bouses.niveau : "", rum);
  lignes.forEach(function (l) { l.conseil = cons.parCle[l.cle] || ""; });
  var somme = function (k) { return Math.round(lignes.reduce(function (s, l) { return s + (Number(l[k]) || 0); }, 0) * 100) / 100; };
  return { lignes: lignes, totaux: { nutri: somme("nutri"), kevin: somme("kevin"), reel5: somme("reel5"), auj: somme("auj") },
           nutritionniste: N.lignes.length ? (N.lignes[0].nutritionniste || "nutritionniste") + " (" + N.date.slice(8, 10) + "/" + N.date.slice(5, 7) + ")" : "Vitalac (colonne de la feuille)",
           heuresAuj: Math.round(kgVLJour / C * 10) / 10, conseils: cons.general, kgParHeure: Math.round(C), vaches: v };
}
/* Conseil d'après les refus (règles écrites par Claude, à affiner avec Kevin) */
function mel_vlConseils_(lignes, rv, bouses, rum) {
  var par = {}, gen = [], fibre = function (l) { return /paille|foin/i.test(l.aliment); }, ensilage = function (l) { return /ma[iï]s|herbe|ensil/i.test(l.aliment) && !/farine|orge|m[ée]lange/i.test(l.aliment); };
  var ajoute = function (l, t) { par[l.cle] = par[l.cle] ? par[l.cle] + " " + t : t; };
  if (rv && String(rv.paille || "") === "oui") { lignes.filter(fibre).forEach(function (l) { ajoute(l, "Trié (refus surtout de fibre) : broie plus fin ou baisse un peu."); }); gen.push("Refus surtout de la paille ou du foin : les vaches trient."); }
  if (rv && String(rv.chauffe || "") === "oui") { lignes.filter(ensilage).forEach(function (l) { ajoute(l, "Ça chauffe : avance plus vite au silo, front propre."); }); gen.push("Refus qui chauffent : moins d'avance à l'auge (−1 h)."); }
  if (bouses === "liquides" && Number(rum) > 0 && Number(rum) < 560) { lignes.filter(fibre).forEach(function (l) { ajoute(l, "Bouses liquides, rumination " + rum + " min : + fibre (100 g à 2 kg/VL)."); }); }
  if (Number(rum) > 580) lignes.filter(fibre).forEach(function (l) { ajoute(l, "Rumination " + rum + " min : −200 g de fibre si l'ingéré est sous 26,5 kg MS."); });
  lignes.forEach(function (l) {
    if (l.extra || !(l.kevin > 0.3) || !(l.reel5 > 0)) return;
    var e = (l.reel5 - l.kevin) / l.kevin * 100;
    if (Math.abs(e) >= 25) ajoute(l, "Réel des 5 jours " + (e > 0 ? "+" : "") + Math.round(e) + " % par rapport à ta ration (ration changée ? pesées à vérifier).");
  });
  if (!gen.length && rv) gen.push("Refus normaux : on garde le planning.");
  return { parCle: par, general: gen };
}

/* Consommation des VL (kg brut mangés par heure, tout le lot) : appétit mesuré entre les refus ; sert aux refus (heures ↔ kg). */
function mel_vlConsoHeure_() {
  var tz = mel_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  if (typeof conso_vl_ === "function") try { var CO = conso_vl_(tz, auj); if (CO && CO.kgH > 0) return CO.kgH; } catch (e) {}
  var f = mel_lireFeuille_();
  var base = (f.ration100 || []).filter(function (a) { return a.kgBrut > 0.001; }), bT = base.reduce(function (s, a) { return s + a.kgBrut; }, 0);
  var v = mel_vlVaches_(f, auj).v; if (!(v > 0) || !(bT > 0)) return null;
  var app = mel_vlAppetit_(mel_vlObservations_(tz, 7), mel_vlDistributions_(f, tz, 7), v, bT);
  return app ? app.kgH : bT * v / 24;
}

/* v0.5.9 : diagnostic à lancer depuis l'éditeur (lecture seule) : planning des mélangeuses VL et tableau de décision dans le journal */
function melDiagnosticPlanning() {
  CacheService.getScriptCache().remove("reglages_v03");
  var tz0 = mel_tz_(), f0 = mel_lireFeuille_(true);
  Logger.log("distributions : " + JSON.stringify(mel_vlDistributions_(f0, tz0, 4).map(function (x) { return x.date + " " + x.heure + " " + Math.round(x.kg) + " kg (" + x.source + ")"; })));
  Logger.log("refus VL : " + JSON.stringify(mel_vlObservations_(tz0, 4).map(function (x) { return x.date + " " + x.heure + " reste " + x.resteMin + " min" + (x.jetes ? " jetés" : ""); })));
  var tz = tz0, f = mel_lireFeuille_(true), c = mel_vlCalcul_(f, tz, (typeof refus_duJour_ === "function") ? refus_duJour_(tz, false) : {}), v = c.vl;
  Logger.log(JSON.stringify({ mode: v.mode, vaches: v.vaches, vachesSource: v.vachesSource, appetit: v.appetit, C: v.C, stock: v.stock, prepa: v.prepa, total: v.total, totalVL: v.totalVL, nb: v.nb, avert: v.avertissements }));
  (v.semaine || []).forEach(function (j) { Logger.log(j.jour + " " + j.date + " : " + j.nb + " mél. " + j.heure + " " + JSON.stringify(j.mels) + " prépa " + j.prepaKg + " · reste " + j.resteH + " h"); });
  Logger.log(JSON.stringify((v.tableau || {}).lignes || v.tableau));
  Logger.log(JSON.stringify(c.tournees.map(function (t) { return { id: t.id, heure: t.heure, total: t.lignes.reduce(function (a, l) { return a + l.cible; }, 0), autre: t.autreLot }; })));
}
