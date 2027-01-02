/* =====================================================================
   Lots.gs – le prémix commun et Plémy, côté serveur (refonte rations, vague 2). Contrat V2 § (a), (b) M8, (c).
   Aucune recette, aucun gramme, aucun effectif ici : la recette est dans « Ration_reference » (lots GEN_HANGAR et GEN_PLEMY :
   pct_ms pour les aliments, kg_brut_vache pour les minéraux), les cibles dans « Lots_cibles », les commandes dans « Commandes_lots ».
     lots.etat      → tout ce que l'écran demande (Kevin, responsable) ; n'écrit rien
     lots.regler    → une cible datée par lot (Kevin)
     lots.commander → la mélangeuse voulue par Kevin, ou son annulation (Kevin)
     lots_tournees_ → pour Melangeuse.gs : la commande remplace la tournée PREMIX ou PLEMY de l'ancienne feuille
   On ajoute des lignes, on n'en change ni n'en efface aucune. Rien n'est écrit dans « Commandes_melangeuse ».
   Le calcul (M8) est fait par le moteur (calculs/moteur/lots.js) : ici on vérifie et on range.
   ===================================================================== */
var LOTS_CMD = "Commandes_lots", LOTS_CIBLES = "Lots_cibles";
var LOTS_CMD_ENT = ["id", "saisi_le", "date", "heure", "auteur", "type", "lot", "jours", "entree_json", "lignes_json", "tournee_json", "total_kg"];
var LOTS_CIBLES_ENT = ["id", "saisi_le", "du", "code_lot", "kg_ms_tete", "paille_kg_brut", "paille_comprise", "auteur"];
/* les lots de chaque mélangeuse, dans l'ordre de la tournée ; « a » : comment on le dit dans une consigne */
var LOTS_NOMS = { GEN_HANGAR: { nom: "Génisses hangar", a: "au hangar" }, BOX2: { nom: "Box 2", a: "au box 2" }, BOX3: { nom: "Box 3", a: "au box 3" },
  TAR_MAGUELO: { nom: "Maguelo taries", a: "à Maguelo" }, GEN_PLEMY: { nom: "Génisses Plémy", a: "aux génisses de Plémy" } };
var LOTS_GROUPES = {
  PREMIX: { tournee: "PREMIX", recette: "GEN_HANGAR", lots: ["GEN_HANGAR", "BOX2", "BOX3", "TAR_MAGUELO"], duree: "lots.duree_max_premix", dureeDefaut: 2.5,
    nom: "prémix", titre: "Prémix génisses et taries", court: "Prémix génisses-taries" },
  GEN_PLEMY: { tournee: "PLEMY", recette: "GEN_PLEMY", lots: ["GEN_PLEMY"], duree: "lots.duree_max_plemy", dureeDefaut: 3,
    nom: "mélange de Plémy", titre: "Génisses Plémy", court: "Plémy" }
};
var LOTS_BOX = { BOX2: "box2", BOX3: "box3" };
var LOTS_MODES_JOURS = 15;          // modes du box 3 envoyés au téléphone, pour qu'il sache sans réseau
var LOTS_JOURS_DEFAUT = 2;          // durée proposée quand rien n'a encore été fait
var LOTS_PAILLE_MS = 88;            // contrat V2 (réglage lots.paille_ms_pct)
var LOTS_JSON_MAX = 45000;          // au-delà, une case ne tient pas

function mod_lots_roles_() { return ["kevin", "responsable", "salarie"]; }   // le vrai droit est vérifié dans chaque action
function lots_voir_(u) {
  var oui = !!u && (u.role === "kevin" || u.role === "admin" || (u.role !== "nutritionniste" && (typeof estResponsableApi_ === "function" ? estResponsableApi_(u) : u.role === "responsable")));
  if (!oui) throw new Error("Réservé à Kevin et au responsable d'équipe.");
}
function lots_kevin_(u) { if (!u || (u.role !== "kevin" && u.role !== "admin")) throw new Error("Réservé à Kevin."); }

/* ---------- outils ---------- */
function lots_tz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone() || "Europe/Paris"; }
function lots_essai_(f, defaut) { try { return f(); } catch (e) { return defaut; } }
function lots_reglage_(cle, defaut) {
  return lots_essai_(function () {
    return typeof mel_reglage_ === "function" ? mel_reglage_(cle, defaut) : typeof reglageApi_ === "function" ? reglageApi_(cle, defaut) : defaut;
  }, defaut);
}
function lots_vide_(v) { return v === undefined || v === null || v === ""; }
function lots_texte_(v) { return String(lots_vide_(v) ? "" : v).replace(/^'/, "").replace(/\u2060/g, "").trim(); }
function lots_nombre_(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  var s = lots_texte_(v).replace(/\s/g, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
/* un nombre entre min et max, sinon refus en français */
function lots_borne_(v, min, max, quoi) {
  var n = lots_nombre_(v);
  if (n === null || n < min || n > max) throw new Error(quoi + " : un nombre entre " + min + " et " + max + ".");
  return n;
}
function lots_date_(v) {
  var s = v instanceof Date ? Utilities.formatDate(v, lots_tz_(), "yyyy-MM-dd") : lots_texte_(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T12:00:00Z")) && lots_plus_(s, 0) === s ? s : "";
}
function lots_plus_(iso, n) { return new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
function lots_heure_(v) {
  var s = v instanceof Date ? Utilities.formatDate(v, lots_tz_(), "HH:mm") : lots_texte_(v), m = /^(\d{1,2}):(\d{2})/.exec(s);
  return m ? ("0" + m[1]).slice(-2) + ":" + m[2] : "";
}
function lots_json_(s, defaut) { try { var o = JSON.parse(String(s || "")); return o === null ? defaut : o; } catch (e) { return defaut; } }
function lots_kg_(x) { return Math.round(x * 10) / 10; }
function lots_fr_(x) { return String(lots_kg_(x)).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " "); }
function lots_arrondi_(kg) {
  if (typeof ARV_MOTEUR !== "undefined" && ARV_MOTEUR && typeof ARV_MOTEUR.arrondi === "function") return ARV_MOTEUR.arrondi(kg);
  return Math.abs(kg) >= 100 ? Math.round(kg / 5) * 5 : Math.round(kg * 2) / 2;
}
function lots_id_(v) {
  var id = lots_texte_(v);
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) throw new Error("Numéro de saisie manquant : recommence.");
  return id;
}
function lots_groupe_(v) {
  var g = lots_texte_(v);
  if (!Object.prototype.hasOwnProperty.call(LOTS_GROUPES, g)) throw new Error("Lot inconnu : choisis le prémix ou Plémy.");
  return g;
}
function lots_lignes_(nom, n) { return typeof mel_lignes_ === "function" ? mel_lignes_(nom, n) : []; }
function lots_ajouter_(nom, entetes, o) {
  if (typeof mel_ajouter_ !== "function") throw new Error("Mélangeuse pas installée : rien n'est enregistré.");
  mel_ajouter_(nom, entetes, o);
}
function lots_quand_(p, m) { return typeof mel_quandGeste_ === "function" ? mel_quandGeste_(p, m) : m; }
function lots_journal_(u, action, detail) { if (typeof journalApi_ === "function") lots_essai_(function () { journalApi_(u, action, detail); }, null); }
function lots_plafonds_() {
  var c = typeof mel_vlCaps_ === "function" ? lots_essai_(function () { return mel_vlCaps_(); }, null) : null;
  if (c) return { prevu: c.cap, max: c.capMax };
  var prevu = lots_nombre_(lots_reglage_("melangeuse.vl_max_kg", 10000)) || 10000;
  return { prevu: prevu, max: Math.max(prevu, lots_nombre_(lots_reglage_("melangeuse.vl_max_ajuste_kg", 11000)) || 11000) };
}
function lots_dureeMax_(G) { var n = lots_nombre_(lots_reglage_(G.duree, G.dureeDefaut)); return n !== null && n > 0 ? n : G.dureeDefaut; }
function lots_fiche_(code) { return typeof aliments_fiche_ === "function" ? lots_essai_(function () { return aliments_fiche_(code); }, null) : null; }
function lots_ms_(code, date) {
  if (typeof aliments_ms_ !== "function") return null;
  var r = lots_essai_(function () { return aliments_ms_(code, date); }, null), ms = r ? lots_nombre_(r.ms) : null;
  return ms !== null && ms > 0 ? ms : null;
}

function lots_codePaille_() { return lots_texte_(lots_reglage_("lots.code_paille", "A011")); }
/* la MS de la paille : le réglage lots.paille_ms_pct s'il est rempli, sinon la MS retenue de la paille, sinon celle du contrat */
function lots_pailleMs_(date) {
  var n = lots_nombre_(lots_reglage_("lots.paille_ms_pct", ""));
  if (n !== null && n > 0 && n <= 100) return n;
  return lots_ms_(lots_codePaille_(), date) || LOTS_PAILLE_MS;
}

/* ---------- la recette ---------- */
/* {active, version, du, recette, mineraux, manque: [textes]} ; active = false : rien d'enregistré, l'ancienne feuille reste */
function lots_recette_(groupe, date) {
  var G = LOTS_GROUPES[groupe], out = { active: false, version: null, du: "", recette: [], mineraux: [], manque: [] };
  var a = typeof rationref_active_ === "function" ? lots_essai_(function () { return rationref_active_(G.recette, date); }, null) : null;
  if (!a) { out.manque.push("Recette du " + G.nom + " pas enregistrée : l'ancienne feuille reste."); return out; }
  out.version = a.version; out.du = a.du;
  a.lignes.forEach(function (l) {
    if (l.ou !== "melangeuse") return;
    var nom = l.aliment || l.code, ms = lots_ms_(l.code, date), v = lots_nombre_(l.valeur);
    if (v === null || (l.type_valeur !== "pct_ms" && l.type_valeur !== "kg_brut_vache")) { out.manque.push(nom + " : ligne de recette illisible."); return; }
    if (ms === null) out.manque.push(nom + " : matière sèche inconnue. Remplis sa fiche dans Aliments.");
    if (l.type_valeur === "pct_ms") {
      var x = { code: l.code, nom: nom, pctMS: v, ms: ms, ordre: l.ordre };
      if (l.compense_par) x.compensePar = l.compense_par;
      out.recette.push(x);
    } else out.mineraux.push({ code: l.code, nom: nom, ms: ms, gTete: Math.round(v * 1e6) / 1000, ordre: l.ordre });
  });
  if (!out.recette.length) out.manque.push("Recette du " + G.nom + " sans aliment : l'ancienne feuille reste.");
  out.active = out.recette.length > 0;
  return out;
}

/* ---------- les cibles datées ---------- */
/* par lot : la ligne au plus grand « du » ≤ date ; à la même date, la dernière écrite */
function lots_cibles_(date) {
  var out = {};
  lots_lignes_(LOTS_CIBLES, 2000).forEach(function (o) {
    var code = lots_texte_(o.code_lot), du = lots_date_(o.du), kg = lots_nombre_(o.kg_ms_tete);
    if (!du || du > date || kg === null || (out[code] && du < out[code].du)) return;
    out[code] = { du: du, kgMS: kg, pailleKg: lots_nombre_(o.paille_kg_brut) || 0, pailleComprise: lots_texte_(o.paille_comprise).toLowerCase() !== "non" };
  });
  return out;
}

/* ---------- les commandes ---------- */
function lots_messages_(entree) {
  if (!entree || typeof ARV_MOTEUR === "undefined" || !ARV_MOTEUR || typeof ARV_MOTEUR.premix !== "function") return [];
  var r = lots_essai_(function () { return ARV_MOTEUR.premix(entree); }, null);
  return r && r.ok && r.messages ? r.messages : [];
}
/* le moment où une ligne « fin » a commencé à charger : « AAAA-MM-JJ HH:mm » */
function lots_debutFin_(o, tz) {
  var d = lots_date_(o.date), h = lots_heure_(o.debut);
  if (d && h) return d + " " + h;
  return o.horodatage instanceof Date ? Utilities.formatDate(o.horodatage, tz, "yyyy-MM-dd HH:mm") : d ? d + " 00:00" : "";
}
/* La commande qui attend : la dernière écrite pour ce lot, datée d'aujourd'hui ou d'hier, pas annulée et pas encore chargée
   (une mélangeuse finie, commencée après elle, avec au moins la moitié de ses kilos). Sinon null : on ne revient pas à une plus ancienne. */
function lots_commande_(groupe, tz, auj, commandes) {
  var L = commandes || lots_lignes_(LOTS_CMD, 500), hier = lots_plus_(auj, -1), annulees = Object.create(null), c = null;
  L.forEach(function (o) {
    var type = lots_texte_(o.type), date = lots_date_(o.date);
    if (type === "annulée") annulees[lots_texte_(o.id)] = true;
    else if (type === "commande" && lots_texte_(o.lot) === groupe && date >= hier && date <= auj) c = o;
  });
  if (!c || annulees[lots_texte_(c.id)]) return null;
  var date = lots_date_(c.date), heure = lots_heure_(c.heure), total = lots_nombre_(c.total_kg) || 0, id = LOTS_GROUPES[groupe].tournee;
  var faite = lots_lignes_(typeof MEL_CHARG !== "undefined" ? MEL_CHARG : "Chargements", 600).some(function (o) {
    if (lots_texte_(o.type) !== "fin" || lots_texte_(o.tournee) !== id) return false;
    var kg = lots_nombre_(o.pese_net_kg) || 0;
    return lots_debutFin_(o, tz) >= date + " " + heure && kg >= 1 && kg * 2 >= total;
  });
  if (faite) return null;
  return { id: lots_texte_(c.id), date: date, heure: heure, par: lots_texte_(c.auteur), jours: lots_nombre_(c.jours), total: total,
    lignes: lots_json_(c.lignes_json, []), tournee: lots_json_(c.tournee_json, []), entree: lots_json_(c.entree_json, null) };
}
/* Ce que la tournée dit, lot par lot : {ok, lots: [{code, effectif, kgPremix, kgPaille, jours}], paille, pailleDabord} ou {ok: false, message}.
   Les kilos font foi (ce que Kevin a vu) ; l'entrée donne les effectifs, et comment la paille se partage entre les lots. */
function lots_repartir_(groupe, jours, entree, tournee) {
  var G = LOTS_GROUPES[groupe], non = function (m) { return { ok: false, message: m }; };
  if (!entree || !Array.isArray(entree.lots)) return non("Les lots manquent.");
  if (!Array.isArray(tournee) || !tournee.length || tournee.length > 12) return non("La tournée manque.");
  var paille = 0, pailleDabord = false, lots = [], vus = {};
  for (var i = 0; i < tournee.length; i++) {
    var e = tournee[i] || {}, kg = lots_nombre_(e.kg);
    if (kg === null || kg < 0 || kg > 20000) return non("Tournée : kilos illisibles.");
    if (e.etape === "paille") { paille += kg; if (!lots.length) pailleDabord = true; continue; }
    var code = lots_texte_(e.lot);
    if (e.etape !== "distribuer" || G.lots.indexOf(code) < 0 || vus[code]) return non("Tournée : lot inconnu ou en double (" + (code || "?") + ").");
    var x = entree.lots.filter(function (l) { return l && lots_texte_(l.code) === code; })[0];
    var n = x ? lots_nombre_(x.effectif) : null;
    if (n === null || n < 0 || n > 1000 || n % 1 !== 0) return non(LOTS_NOMS[code].nom + " : combien d'animaux ?");
    var j = jours - (lots_nombre_(x.resteH) || 0) / 24, marge = (lots_nombre_(entree.margePct) || 0) / 100;
    vus[code] = true;
    lots.push({ code: code, effectif: n, total: kg, kgPaille: 0, voulue: n * (lots_nombre_(x.pailleKg) || 0) * Math.max(0, j) * (1 + marge),
      jours: j > 0 ? Math.round(j * 100) / 100 : jours });
  }
  if (!lots.length) return non("La tournée ne sert aucun lot.");
  var voulue = lots.reduce(function (s, l) { return s + l.voulue; }, 0), arrondie = lots.reduce(function (s, l) { return s + (l.voulue > 0 ? lots_arrondi_(l.voulue) : 0); }, 0);
  if (paille > 0 && !(voulue > 0)) return non("De la paille dans la tournée, mais aucun lot n'en a.");
  lots.forEach(function (l) {
    if (paille > 0 && l.voulue > 0) l.kgPaille = Math.abs(arrondie - paille) <= 1 ? lots_arrondi_(l.voulue) : lots_kg_(paille * l.voulue / voulue);
    l.kgPremix = lots_kg_(l.total - l.kgPaille);
  });
  if (lots.some(function (l) { return l.kgPremix < -5; })) return non("La tournée ne va pas avec la paille.");
  return { ok: true, lots: lots, paille: paille, pailleDabord: pailleDabord };
}

/* ---------- les box de la prépa ne mangent jamais deux fois ----------
   En prépa vêlage ils ont leur part de la mélangeuse des vaches : le prémix ne les compte que les jours où leur mode est « maguelo ».
   À partir du 02/01/2027 : le box 2 avec le box 3, toujours (même mode). */
/* le mode du box 3 ce jour-là : maguelo, vl, arret ; "" = pas connu */
function lots_modeBox3_(date, lignes) {
  if (typeof prepa_mode_ !== "function") return "";
  var m = lots_essai_(function () { return prepa_mode_("box3", date, lignes); }, null);
  return m && m.source !== "moteur absent" ? m.mode : "";
}
/* Les jours que le prémix peut lui donner, entre « debut » et « jours » comptés depuis « date » : rien s'il n'est pas en « maguelo »
   le jour même (la mélangeuse est distribuée ce jour-là). {jours, sortie: premier jour hors « maguelo », mode: le sien} */
function lots_joursBox3_(date, jours, debut) {
  var L = typeof prepa_modes_ === "function" ? lots_essai_(function () { return prepa_modes_(); }, undefined) : undefined;
  var out = { jours: 0, sortie: "", mode: "" }, premier = lots_modeBox3_(date, L);
  if (premier !== "maguelo") return { jours: 0, sortie: date, mode: premier };
  for (var i = Math.max(0, Math.floor(debut)); i < jours - 1e-9; i++) {
    var d = lots_plus_(date, i), m = lots_modeBox3_(d, L);
    if (m === "maguelo") out.jours += Math.min(i + 1, jours) - Math.max(i, debut);
    else if (!out.sortie) { out.sortie = d; out.mode = m; }
  }
  return out;
}
function lots_deux_(date) { return typeof prepa_ensemble_ === "function" && prepa_ensemble_(date); }
/* ce lot suit-il la prépa ce jour-là ? */
function lots_boxPrepa_(code, date) { return code === "BOX3" || (code === "BOX2" && lots_deux_(date)); }
var LOTS_PHRASE_PREPA = "Box 2 et 3 en prépa vêlage : rien pour eux dans le prémix.";
function lots_jj_(iso) { return iso.slice(8, 10) + "/" + iso.slice(5, 7); }
/* un box de la prépa qui a des animaux aujourd'hui, mais que la commande ne connaissait pas du tout (ni entrée, ni tournée) */
function lots_boxOublies_(c, auj) {
  if (!c.entree || !Array.isArray(c.entree.lots) || !Array.isArray(c.tournee) || typeof effectifs_lot_ !== "function") return false;
  /* seulement le prémix (Plémy n'a pas ces box) */
  if (!c.tournee.some(function (e) { return e && LOTS_GROUPES.PREMIX.lots.indexOf(lots_texte_(e.lot)) >= 0; })) return false;
  return ["BOX2", "BOX3"].some(function (code) {
    if (!lots_boxPrepa_(code, auj)) return false;
    var connu = c.entree.lots.concat(c.tournee).some(function (x) { return x && lots_texte_(x.code || x.lot) === code; });
    var e = connu ? null : lots_essai_(function () { return effectifs_lot_(code, auj); }, null);
    return !!e && e.effectif > 0;
  });
}
/* La commande telle qu'on peut la charger aujourd'hui : les box de la prépa enlevés s'ils ne sont plus en « maguelo », avec la phrase pour le chauffeur.
   null : il n'y reste rien de sûr à charger. */
function lots_commandeDuJour_(c, auj) {
  var sert = Array.isArray(c.tournee) && c.tournee.some(function (e) { return e && lots_boxPrepa_(e.lot, auj) && lots_nombre_(e.kg) > 0; });
  var mode;
  if (!sert) {
    /* commandé quand les box étaient en prépa ou à l'arrêt, repassés en « maguelo » avant le chargement : le dire */
    if (lots_modeBox3_(auj) !== "maguelo" || !lots_boxOublies_(c, auj)) return c;
    var copie = {};
    Object.keys(c).forEach(function (k) { copie[k] = c[k]; });
    copie.alerte = lots_deux_(auj) ? "Box 2 et 3 ne sont pas comptés dans ce prémix : Kevin doit le refaire."
      : "Box 3 n'est pas compté dans ce prémix : Kevin doit le refaire.";
    return copie;
  }
  mode = lots_modeBox3_(auj);
  if (mode === "maguelo") return c;
  if (!c.entree || !Array.isArray(c.entree.lots) || typeof ARV_MOTEUR === "undefined" || !ARV_MOTEUR || typeof ARV_MOTEUR.premix !== "function") return null;
  var entree = {};
  Object.keys(c.entree).forEach(function (k) { entree[k] = c.entree[k]; });
  entree.lots = c.entree.lots.filter(function (l) { return l && !lots_boxPrepa_(lots_texte_(l.code), auj); });
  var r = lots_essai_(function () { return ARV_MOTEUR.premix(entree); }, null);
  if (!r || !r.ok) return null;
  var ms = {}, out = {};
  (c.lignes || []).forEach(function (l) { ms[l.code] = l.ms; });
  Object.keys(c).forEach(function (k) { out[k] = c[k]; });
  out.entree = entree; out.total = r.total; out.tournee = r.tournee;
  out.lignes = r.lignes.map(function (l) { return { code: l.code, nom: l.nom, kg: l.kg, ms: ms[l.code] || "" }; });
  var deux = lots_deux_(auj);
  out.alerte = deux ? (mode === "vl" ? LOTS_PHRASE_PREPA : mode ? "Box 2 et 3 à l'arrêt : rien pour eux dans le prémix."
    : "Mode des box 2 et 3 pas connu : rien pour eux dans le prémix, vérifie avant de distribuer.") + " Leur part est enlevée"
    : (mode === "vl" ? "Box 3 en prépa vêlage : rien pour lui dans le prémix." : mode ? "Box 3 à l'arrêt : rien pour lui dans le prémix."
    : "Mode du box 3 pas connu : rien pour lui dans le prémix, vérifie avant de distribuer.") + " Sa part est enlevée";
  /* les deux chiffres comptent les mêmes aliments que le total de « Je charge » : la paille rechargée en route aussi, et c'est dit */
  var ap = lots_ecran_(out), av = lots_ecran_(c);
  out.alerte += ap && av ? " : " + lots_fr_(ap.kg) + " kg au lieu de " + lots_fr_(av.kg) + " kg" + (ap.paille || av.paille ? ", paille comprise." : ".") : ".";
  return out;
}
/* le total que « Je charge » affiche pour cette commande du prémix (toutes les lignes de sa tournée) ; null si elle n'est pas lisible */
function lots_ecran_(c) {
  var t = lots_essai_(function () { return lots_tournee_("PREMIX", c); }, null);
  return t ? { kg: lots_kg_(t.lignes.reduce(function (s, l) { return s + l.cible; }, 0)), paille: t.lignes.some(function (l) { return !!l.lot; }) } : null;
}

/* ---------- la tournée pour la mélangeuse ---------- */
function lots_paille_(date) {
  var code = lots_codePaille_(), f = lots_fiche_(code);
  return { code: code, nom: f && f.nom ? String(f.nom) : "Paille", ms: lots_pailleMs_(date) };
}
/* une commande → la tournée PREMIX ou PLEMY, au format de mel_construirePlan_ ; null si elle n'est pas lisible */
function lots_tournee_(groupe, c) {
  var G = LOTS_GROUPES[groupe], R = lots_repartir_(groupe, c.jours, c.entree, c.tournee);
  if (!R.ok || !Array.isArray(c.lignes)) return null;
  var lignes = c.lignes.filter(function (l) { return l && lots_nombre_(l.kg) > 0.5; }).map(function (l) {
    return { code: String(l.code), aliment: String(l.nom), cible: lots_kg_(Number(l.kg)), ms: l.ms || "" };
  });
  if (!lignes.length) return null;
  var servis = R.lots.filter(function (l) { return l.total > 0; }), premix = servis.reduce(function (s, l) { return s + Math.max(0, l.kgPremix); }, 0);
  var repartition = {}, animaux = {}, joursLots = {};
  servis.forEach(function (l) {
    repartition[l.code] = premix > 0 ? Math.round(Math.max(0, l.kgPremix) / premix * 10000) / 10000 : 0;
    animaux[l.code] = l.effectif;
    joursLots[l.code] = l.jours;
  });
  var dire = function (l) { return LOTS_NOMS[l.code].a + " (" + lots_fr_(l.total) + " kg)"; };
  var melange = lignes.length - 1, apres = servis;
  if (R.paille > 0) {
    var P = lots_paille_(c.date);
    /* la paille se recharge après le premier lot : sa consigne dit quoi distribuer avant */
    var avant = R.pailleDabord || servis.length < 2 ? [] : servis.slice(0, 1);
    apres = servis.slice(avant.length);
    servis.filter(function (l) { return l.kgPaille > 0; }).forEach(function (l, i) {
      var x = { code: P.code, aliment: P.nom, cible: lots_kg_(l.kgPaille), ms: P.ms, lot: l.code };
      if (i === 0 && avant.length) x.avant = "Distribue d'abord " + avant.map(dire).join(", puis ") + ".";
      lignes.push(x);
    });
    if (!avant.length) melange = lignes.length - 1;
  }
  var t = { id: G.tournee, titre: G.titre, court: G.court, lots: servis.map(function (l) { return l.code; }), jours: c.jours, repartition: repartition,
    animauxLots: animaux, joursLots: joursLots, etapesFin: apres.map(function (l) { return "Distribuer " + dire(l); }), lignes: lignes,
    /* pas « commande » : ce nom est celui de la mélangeuse des vaches (Commande.gs) */
    commandeLot: { id: c.id, date: c.date, heure: c.heure, par: c.par, total: c.total, messages: lots_messages_(c.entree) } };
  if (c.alerte) t.alerte = c.alerte;
  if (groupe === "PREMIX") t.melangeApres = melange;
  else t.animaux = servis.length ? servis[0].effectif : 0;
  return t;
}
/* Les tournées de l'ancienne feuille, avec le prémix et Plémy commandés à leur place. Jamais bloquant : une erreur rend l'entrée. */
function lots_tournees_(tournees, tz, auj) {
  var out = (tournees || []).slice();
  try {
    tz = tz || lots_tz_();
    auj = auj || Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
    var commandes = lots_lignes_(LOTS_CMD, 500);
    if (!commandes.length) return out;
    Object.keys(LOTS_GROUPES).forEach(function (groupe) {
      lots_essai_(function () {
        var c = lots_commande_(groupe, tz, auj, commandes), du = c ? lots_commandeDuJour_(c, auj) : null, t = du ? lots_tournee_(groupe, du) : null;
        /* rien de sûr à charger sans le box 3 : la tournée est retirée plutôt que servie avec lui */
        if (c && !du) out = out.filter(function (x) { return x.id !== LOTS_GROUPES[groupe].tournee; });
        if (!t) return;
        for (var i = 0; i < out.length; i++) if (out[i].id === t.id) { out[i] = t; return; }
        out.push(t);
      }, null);
    });
  } catch (e) {}
  return out;
}

/* ---------- lots.etat ---------- */
/* la dernière mélangeuse finie de cette tournée : {date, heure, jours, total} ou null */
function lots_distribution_(groupe, tz) {
  var fin = null, id = LOTS_GROUPES[groupe].tournee;
  lots_lignes_(typeof MEL_CHARG !== "undefined" ? MEL_CHARG : "Chargements", 3000).forEach(function (o) {
    if (lots_texte_(o.type) !== "fin" || lots_texte_(o.tournee) !== id) return;
    var x = { date: lots_date_(o.date), heure: lots_heure_(o.fin_distribution) || lots_heure_(o.debut_distribution) || lots_heure_(o.heure),
      total: lots_nombre_(o.pese_net_kg) || 0, ref: lots_texte_(o.id_chargement).split("#")[0] };
    if (x.date && (!fin || x.date + x.heure >= fin.date + fin.heure)) fin = x;
  });
  if (!fin) return null;
  var jours = 0;
  lots_lignes_(typeof MEL_CONSO !== "undefined" ? MEL_CONSO : "Consommations_jour", 3000).forEach(function (o) {
    if (lots_texte_(o.id_chargement) === fin.ref) jours = Math.max(jours, lots_nombre_(o.jours_couverts) || 0);
  });
  return { date: fin.date, heure: fin.heure, jours: jours || null, total: fin.total };
}
function lots_tient_(d) {
  if (!d || !d.jours || !d.heure) return { fin: "" };
  return { fin: new Date(Date.parse(d.date + "T" + d.heure + ":00Z") + d.jours * 864e5).toISOString().slice(0, 16) };
}
/* un minéral que le stock calculé ne connaît pas, ou à zéro : on le dit, sans bloquer */
function lots_stockMineraux_(mineraux) {
  var stock = {}, n = 0;
  lots_lignes_(typeof STOCKS_ONGLET_CALC !== "undefined" ? STOCKS_ONGLET_CALC : "Stocks_calcules", 400).forEach(function (o) {
    var code = lots_texte_(o.code_ferme).toUpperCase();
    if (code) { stock[code] = lots_nombre_(o.stock_calcule_kg); n++; }
  });
  if (!n) return [];
  return mineraux.filter(function (m) { var s = stock[m.code]; return s === undefined || (s !== null && s <= 0); }).map(function (m) {
    return { code: "MINERAL_STOCK", niveau: "orange", texte: m.nom + " : pas vu dans le stock. Vérifie qu'il y en a." };
  });
}
function lots_etat_(groupe, date) {
  var G = LOTS_GROUPES[groupe], tz = lots_tz_(), auj = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  var R = lots_recette_(groupe, date), manque = R.manque, alertes = [], cibles = lots_cibles_(date), lots = [];
  G.lots.forEach(function (code) {
    var nom = LOTS_NOMS[code].nom, box = LOTS_BOX[code];
    if (box) {
      if (typeof prepa_mode_ !== "function") { manque.push(nom + " : son mode est inconnu, pas compté."); return; }
      var m = lots_essai_(function () { return prepa_mode_(box, date); }, null);
      if (!m) { manque.push(nom + " : son mode est illisible, pas compté."); return; }
      if (m.mode !== "maguelo") {
        if (m.source === "defaut") alertes.push({ code: "BOX_SANS_MODE", niveau: "orange", texte: nom + " : aucun mode enregistré, pas compté." });
        return;
      }
    }
    var e = typeof effectifs_lot_ === "function" ? lots_essai_(function () { return effectifs_lot_(code, date); }, null) : null;
    if (box && e && e.effectif > (typeof PREPA_BOX_MAX === "number" ? PREPA_BOX_MAX : 60)) e = null;   // plus de 60 dans un box : ligne d'un autre lot, pas crue
    var c = cibles[code] || null;
    if (!e) manque.push(nom + " : nombre d'animaux inconnu.");
    if (!c) manque.push(nom + " : kg de MS par tête pas réglés.");
    var modes = null;
    if (lots_boxPrepa_(code, date)) {
      modes = {};
      for (var i = 0; i < LOTS_MODES_JOURS; i++) { var jour = lots_plus_(date, i), md = lots_modeBox3_(jour); if (md) modes[jour] = md; }
    }
    lots.push({ code: code, modes: modes, nom: nom, effectif: e ? e.effectif : null, source: e ? e.source : "", le: e ? e.le : "", par: e ? e.par || "" : "", ancien: !!(e && e.ancien),
      kgMS: c ? c.kgMS : null, pailleKg: c ? c.pailleKg : 0, pailleComprise: c ? c.pailleComprise : code === "TAR_MAGUELO", du: c ? c.du : "" });
  });
  if (G.lots.indexOf("BOX3") >= 0 && lots_deux_(date) && lots_modeBox3_(date) === "vl") alertes.push({ code: "BOX_PREPA", niveau: "info", texte: LOTS_PHRASE_PREPA });
  var c0 = lots_commande_(groupe, tz, date === auj ? auj : date), commande = null;
  if (c0) commande = { id: c0.id, date: c0.date, heure: c0.heure, par: c0.par, jours: c0.jours, total: c0.total, lignes: c0.lignes, tournee: c0.tournee,
    entree: c0.entree, messages: lots_messages_(c0.entree) };
  var d = lots_distribution_(groupe, tz);
  return { lot: groupe, date: date, lots: lots, recette: R.recette, mineraux: R.mineraux, versionRation: R.version, pailleMs: lots_pailleMs_(date),
    dureeMax: lots_dureeMax_(G), plafonds: lots_plafonds_(), jours: (commande && commande.jours) || (d && d.jours) || Math.min(LOTS_JOURS_DEFAUT, lots_dureeMax_(G)),
    distribution: d, tient: lots_tient_(d), commande: commande, manque: manque,
    alertes: alertes.concat(lots_essai_(function () { return lots_stockMineraux_(R.mineraux); }, [])) };
}
function mod_lots_etat_(u, p) {
  lots_voir_(u);
  var auj = Utilities.formatDate(new Date(), lots_tz_(), "yyyy-MM-dd");
  var date = lots_vide_(p && p.date) ? auj : lots_date_(p.date);
  if (!date) throw new Error("Date illisible.");
  return lots_etat_(lots_groupe_((p && p.lot) || "PREMIX"), date);
}

/* ---------- lots.regler {id, codeLot, kgMS, pailleKg, pailleComprise, du} ---------- */
function mod_lots_regler_(u, p) {
  lots_kevin_(u);
  if (!p._ecriture) throw new Error("Enregistrement refusé : ce n'est pas une écriture.");
  var id = lots_id_(p.id), code = lots_texte_(p.codeLot);
  if (!Object.prototype.hasOwnProperty.call(LOTS_NOMS, code)) throw new Error("Lot inconnu.");
  var m = new Date(), quand = lots_quand_(p, m), auj = Utilities.formatDate(m, lots_tz_(), "yyyy-MM-dd");
  var groupe = code === "GEN_PLEMY" ? "GEN_PLEMY" : "PREMIX";
  if (lots_lignes_(LOTS_CIBLES, 2000).some(function (o) { return lots_texte_(o.id) === id; })) return lots_etat_(groupe, auj);
  var du = lots_vide_(p.du) ? Utilities.formatDate(quand, lots_tz_(), "yyyy-MM-dd") : lots_date_(p.du);
  if (!du) throw new Error("Date de début illisible.");
  var nom = LOTS_NOMS[code].nom;
  var kgMS = lots_borne_(p.kgMS, 0, 30, nom + ", kg de MS par tête");
  var paille = lots_vide_(p.pailleKg) ? 0 : lots_borne_(p.pailleKg, 0, 20, nom + ", kg de paille par tête");
  var comprise = lots_vide_(p.pailleComprise) ? code === "TAR_MAGUELO" : !(p.pailleComprise === false || lots_texte_(p.pailleComprise).toLowerCase() === "non");
  if (comprise && paille * lots_pailleMs_(du) / 100 > kgMS) throw new Error(nom + " : la paille dépasse déjà les kilos de matière sèche demandés.");
  var avant = lots_cibles_(du)[code];
  lots_ajouter_(LOTS_CIBLES, LOTS_CIBLES_ENT, { id: id, saisi_le: quand, du: "'" + du, code_lot: code, kg_ms_tete: kgMS, paille_kg_brut: paille,
    paille_comprise: comprise ? "oui" : "non", auteur: u.prenom });
  var dit = function (k, pk, c) { return String(k).replace(".", ",") + " kg MS" + (pk ? ", paille " + String(pk).replace(".", ",") + " kg " + (c ? "comprise" : "en plus") : ""); };
  lots_journal_(u, "cible d'un lot", nom + " à partir du " + du + " : " + (avant ? dit(avant.kgMS, avant.pailleKg, avant.pailleComprise) : "rien") + " → " + dit(kgMS, paille, comprise));
  return lots_etat_(groupe, auj);
}

/* ---------- lots.commander {id, lot, jours, entree, lignes, tournee, total} | {id, annule} ---------- */
function lots_reponse_(u, p, deja) {
  if (p.sansPlan || typeof mod_melangeuse_plan_ !== "function") return { recu: true, deja: !!deja };
  var r = mod_melangeuse_plan_(u, {});
  r.recu = true; r.deja = !!deja;
  return r;
}
/* les lignes reçues, vérifiées : aliments de la recette ou fiches connues ; la MS est notée au jour de la commande */
function lots_lignesRecues_(recues, R, date) {
  if (!Array.isArray(recues) || !recues.length || recues.length > 30) throw new Error("Aucun aliment, ou trop d'aliments.");
  var connus = Object.create(null), vus = Object.create(null);
  R.recette.concat(R.mineraux).forEach(function (a) { connus[a.code] = a; });
  var out = recues.map(function (l, i) {
    l = l || {};
    var code = lots_texte_(l.code).toUpperCase(), a = connus[code], f = a ? null : lots_fiche_(code);
    if (!code || (!a && !f)) throw new Error("Aliment inconnu : " + (lots_texte_(l.nom).slice(0, 80) || code || "ligne " + (i + 1)) + ".");
    if (vus[code]) throw new Error("Aliment donné deux fois : " + (a ? a.nom : f.nom) + ".");
    vus[code] = true;
    var nom = String(a ? a.nom : f.nom || code);
    return { code: code, nom: nom, kg: lots_kg_(lots_borne_(l.kg, 0, 20000, nom + " (kg)")), ms: a ? a.ms || "" : lots_ms_(code, date) || "",
      ordre: lots_nombre_(l.ordre) === null ? (a && a.ordre !== undefined ? a.ordre : i + 1) : lots_nombre_(l.ordre) };
  }).filter(function (l) { return l.kg > 0; });
  if (!out.length) throw new Error("Aucun aliment avec un poids.");
  return out;   // dans l'ordre reçu : c'est l'ordre de chargement que Kevin a vu
}
function mod_lots_commander_(u, p) {
  lots_kevin_(u);
  if (!p._ecriture) throw new Error("Enregistrement refusé : ce n'est pas une écriture.");
  var tz = lots_tz_(), m = new Date(), quand = lots_quand_(p, m), id = lots_id_(p.id);
  var annule = p.annule === true || p.annule === "true", type = annule ? "annulée" : "commande";
  var L = lots_lignes_(LOTS_CMD, 2000);
  if (L.some(function (o) { return lots_texte_(o.id) === id && lots_texte_(o.type) === type; })) return lots_reponse_(u, p, true);
  var date = Utilities.formatDate(quand, tz, "yyyy-MM-dd");
  var o = { id: id, saisi_le: quand, date: "'" + date, heure: "'" + Utilities.formatDate(quand, tz, "HH:mm"), auteur: u.prenom, type: type };
  if (annule) {
    var c = L.filter(function (x) { return lots_texte_(x.id) === id; })[0];
    o.lot = c ? lots_texte_(c.lot) : lots_texte_(p.lot);
    lots_ajouter_(LOTS_CMD, LOTS_CMD_ENT, o);
    lots_journal_(u, "mélange de lots annulé", id);
    return lots_reponse_(u, p, false);
  }
  var groupe = lots_groupe_(p.lot), G = LOTS_GROUPES[groupe], R = lots_recette_(groupe, date);
  if (!R.active) throw new Error("Recette du " + G.nom + " pas enregistrée : l'ancienne feuille reste.");
  var jours = lots_nombre_(p.jours), dureeMax = lots_dureeMax_(G);
  if (!(jours > 0)) throw new Error("Pour combien de jours ?");
  if (jours > dureeMax + 1e-9) throw new Error(String(jours).replace(".", ",") + " jours : " + String(dureeMax).replace(".", ",") + " jours au plus avec de la fibre.");
  var lignes = lots_lignesRecues_(p.lignes, R, date);
  var total = lots_kg_(lignes.reduce(function (s, l) { return s + l.kg; }, 0)), dit = lots_borne_(p.total, 0, 100000, "Total");
  if (Math.abs(dit - total) > 1) throw new Error("Le total ne va pas : " + lots_fr_(dit) + " kg annoncés, " + lots_fr_(total) + " kg en additionnant les aliments. Rien n'est enregistré.");
  var rep = lots_repartir_(groupe, jours, p.entree, p.tournee);
  if (!rep.ok) throw new Error(rep.message);
  rep.lots.forEach(function (l) {
    if (!lots_boxPrepa_(l.code, date) || !(l.total > 0)) return;
    var x = p.entree.lots.filter(function (y) { return y && lots_texte_(y.code) === l.code; })[0];
    /* resteH : les jours qu'on ne lui compte pas (reste à l'auge et prépa) ; resteReelH : le reste à l'auge seul, tapé à l'écran */
    var compte = jours - (lots_nombre_(x.resteH) || 0) / 24, reel = lots_nombre_(x.resteReelH);
    var K = lots_joursBox3_(date, jours, (reel === null ? lots_nombre_(x.resteH) || 0 : reel) / 24);
    if (K.jours > 0 && compte <= K.jours + 0.01) return;
    var deux = lots_deux_(date);
    throw new Error((!K.mode ? "Mode " + (deux ? "des box 2 et 3" : "du box 3") + " pas connu." : (deux ? "Box 2 et 3 " : "Box 3 ") + (K.mode === "vl" ? "en prépa vêlage" : "à l'arrêt") + " le " + lots_jj_(K.sortie)
      + (deux ? " : rien pour eux dans le prémix ce jour-là." : " : il ne mange pas le prémix ce jour-là."))
      + " Rien n'est enregistré : rouvre « Préparer » et renvoie.");
  });
  var servi = rep.lots.reduce(function (s, l) { return s + l.total; }, 0);
  if (Math.abs(servi - total - rep.paille) > Math.max(15, total / 100)) throw new Error("La tournée (" + lots_fr_(servi) + " kg) ne va pas avec la mélangeuse (" + lots_fr_(total + rep.paille) + " kg). Recalcule.");
  /* la paille rechargée après le premier lot prend sa place ; chargée avant, elle s'ajoute */
  var poids = total + (rep.pailleDabord ? rep.paille : 0), max = lots_plafonds_().max;
  if (poids > max) throw new Error("Trop lourd : " + lots_fr_(poids) + " kg. " + lots_fr_(max) + " kg au plus par mélangeuse.");
  o.lot = groupe; o.jours = jours; o.total_kg = total;
  o.entree_json = JSON.stringify(p.entree); o.lignes_json = JSON.stringify(lignes); o.tournee_json = JSON.stringify(p.tournee);
  if (o.entree_json.length > LOTS_JSON_MAX) throw new Error("Demande trop grosse : rien n'est enregistré.");
  lots_ajouter_(LOTS_CMD, LOTS_CMD_ENT, o);
  lots_journal_(u, "mélange de lots préparé", G.nom + " : " + lots_fr_(total) + " kg, " + String(jours).replace(".", ",") + " j (" + id + ")");
  return lots_reponse_(u, p, false);
}
